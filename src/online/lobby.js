/**
 * QUALI STANZE SI VEDONO NELLA SALA
 *
 * Tutto quello che arriva da Firestore l'ha scritto un'altra persona:
 * qui si decide cosa merita di comparire nella sala, e in che forma.
 *
 * - Le stanze private non si mostrano a nessuno, tranne a chi le ha
 *   create: ci si entra solo con il codice o con il link d'invito.
 * - Una stanza vecchia, o con una data nel futuro, non resta in cima
 *   alla lista per sempre.
 * - Il nome e il codice si ripuliscono: sono testo altrui.
 *
 * Nessun accesso alla pagina e nessuna rete: si prova con `npm test`.
 */
import { nomeOffensivo, NOME_NASCOSTO } from './nomi.js';

/** Dopo mezz'ora una stanza in attesa non si mostra piu'. */
export const LOBBY_ROOM_MAX_AGE_MS = 30 * 60 * 1000;

/** Tolleranza per gli orologi dei dispositivi che vanno avanti. */
const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;

/** Lunghezza massima di un nome mostrato (la stessa del campo del nome). */
export const MAX_DISPLAY_NAME_LENGTH = 22;

/** Un codice stanza fatto come li fa generateRoomCode(): lettere e cifre. */
const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,8}$/;

/** Vero se il codice ha la forma di un codice stanza. */
export function isValidRoomCode(code) {
    return typeof code === 'string' && ROOM_CODE_PATTERN.test(code);
}

/**
 * Un nome altrui reso mostrabile: testo semplice, senza caratteri di
 * controllo, non piu' lungo del campo del nome. Mai vuoto. Un nome
 * offensivo (online/nomi.js) diventa «Giocatore»: lo controlla anche la
 * parte che verrebbe tagliata, perche' l'avversario non legga mezzo insulto.
 *
 * @param {unknown} name
 * @param {string} [fallback]
 * @returns {string}
 */
export function displayName(name, fallback = 'Scacchista') {
    if (typeof name !== 'string') return fallback;
    const pulito = name.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!pulito) return fallback;
    const corto = pulito.length > MAX_DISPLAY_NAME_LENGTH
        ? pulito.slice(0, MAX_DISPLAY_NAME_LENGTH)
        : pulito;
    return nomeOffensivo(pulito) || nomeOffensivo(corto) ? NOME_NASCOSTO : corto;
}

/**
 * Le stanze da mostrare nella sala, dalla piu' recente.
 *
 * @param {Array<object>} rooms  Documenti letti da Firestore, con `id`.
 * @param {string|null} myUid    Chi sta guardando la sala.
 * @param {number} now           Date.now() di chi guarda.
 * @returns {Array<object>} copie ripulite, mai gli oggetti ricevuti.
 */
export function visibleLobbyRooms(rooms, myUid, now) {
    if (!Array.isArray(rooms)) return [];

    return rooms
        .filter((room) => {
            if (!room || room.status !== 'waiting') return false;
            if (!isValidRoomCode(room.id)) return false;
            if (typeof room.whiteUid !== 'string' || !room.whiteUid) return false;

            const createdAt = room.createdAt;
            if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return false;
            if (now - createdAt >= LOBBY_ROOM_MAX_AGE_MS) return false;
            if (createdAt - now > CLOCK_SKEW_TOLERANCE_MS) return false;

            // Privata: la vede solo chi l'ha creata
            if (room.isPrivate === true && room.whiteUid !== myUid) return false;

            return true;
        })
        .map((room) => ({
            id: room.id,
            whiteUid: room.whiteUid,
            whiteName: displayName(room.whiteName),
            isPrivate: room.isPrivate === true,
            createdAt: room.createdAt,
            // Ultimo segno di vita di chi aspetta: senza, vale la data di creazione
            updatedAt: Number.isFinite(room.updatedAt) ? room.updatedAt : room.createdAt
        }))
        .sort((a, b) => b.createdAt - a.createdAt);
}

/* ------------------------------------------------------------------ */
/* Giocare con il mondo: in quale stanza entrare                       */
/* ------------------------------------------------------------------ */

/** Ogni quanto chi aspetta nella sala da' un segno di vita. */
export const MATCH_HEARTBEAT_MS = 20 * 1000;

/**
 * Oltre questo silenzio una stanza in attesa si considera abbandonata:
 * chi ha chiuso il telefono senza annullare non deve far aspettare
 * nessuno. Tre segni di vita mancati, piu' un margine.
 */
export const MATCH_ALIVE_MS = 75 * 1000;

/**
 * La stanza pubblica in cui entrare per giocare con una persona.
 *
 * Funzione pura: riceve la sala gia' ripulita da visibleLobbyRooms() e
 * restituisce la stanza scelta, oppure null.
 *
 * - Mai una stanza privata e mai la propria.
 * - Solo stanze vive: l'ultimo segno di vita (updatedAt) e' recente.
 *   «visto» porta, per ogni stanza, l'ora (del NOSTRO orologio) in cui
 *   abbiamo visto cambiare il suo updatedAt: copre chi ha l'orologio del
 *   telefono indietro, che altrimenti sembrerebbe sempre vecchio.
 * - Fra le vive, chi aspetta da piu' tempo.
 * - Se chi cerca ha gia' aperto una stanza sua (due persone che cercano
 *   nello stesso momento ne aprono due), entra solo in una stanza nata
 *   PRIMA della sua. Tutti e due guardano gli stessi due numeri, quindi
 *   decidono la stessa cosa: entra chi e' arrivato dopo, e si incontrano.
 *
 * @param {Array} rooms        stanze da visibleLobbyRooms()
 * @param {string|null} myUid
 * @param {number} now         Date.now()
 * @param {{myRoom?: {id: string, createdAt: number}|null, visto?: Object}} [opzioni]
 * @returns {object|null}
 */
export function pickRoomToJoin(rooms, myUid, now, { myRoom = null, visto = {} } = {}) {
    if (!Array.isArray(rooms)) return null;

    const viva = (room) => {
        const ultimo = Math.max(
            Number.isFinite(room.updatedAt) ? room.updatedAt : 0,
            Number.isFinite(room.createdAt) ? room.createdAt : 0,
            Number.isFinite(visto[room.id]) ? visto[room.id] : 0
        );
        return now - ultimo <= MATCH_ALIVE_MS;
    };

    const nataPrima = (room) => {
        if (!myRoom) return true;
        if (room.id === myRoom.id) return false;
        if (room.createdAt !== myRoom.createdAt) return room.createdAt < myRoom.createdAt;
        return room.id < myRoom.id;
    };

    const candidate = rooms.filter((room) =>
        room
        && room.isPrivate !== true
        && room.whiteUid !== myUid
        && isValidRoomCode(room.id)
        && viva(room)
        && nataPrima(room));

    candidate.sort((a, b) => (a.createdAt - b.createdAt) || (a.id < b.id ? -1 : 1));
    return candidate[0] || null;
}

/**
 * MULTIPLAYER IN TEMPO REALE (FIREBASE FIRESTORE)
 *
 * Connessione, autenticazione anonima, sala, stanze, mosse.
 *
 * Due modi di giocare con una persona:
 * - con un amico: una stanza PRIVATA e un link da mandargli
 *   (createOnlineRoom(true), poi ui/attesa.js mostra l'invito);
 * - con il mondo: findOrCreateWorldMatch(). Se qualcuno aspetta gia' nella
 *   sala si entra nella sua stanza; se no se ne apre una PUBBLICA e si
 *   aspetta, dando un segno di vita ogni venti secondi. Fino al 1.12.2026
 *   la stanza pubblica non nasceva mai, e chi sceglieva «il mondo» finiva
 *   sempre contro il computer: adesso due persone che cercano si trovano.
 *
 * Senza configurazione Firebase (firebase.config.js nella radice, tenuto
 * fuori da git) questo modulo non si connette e il gioco resta locale.
 */

import { ZeroUnoChessEngine } from '../engine/chess-engine.js';
import { APP_ID, loadFirebaseConfig, LOBBY_MAX_ROOMS } from '../config/app.config.js';
import { chess, state } from '../core/state.js';
import { playChessSound } from '../core/sound.js';
import { showToast, getPlayerNickname } from '../core/utils.js';
import { renderBoard } from '../ui/board.js';
import { updatePlayerCardsUI, startMatchTimers, applyClockIncrement } from '../ui/panels.js';
import { checkAndHandleGameOver, concludiPartita } from '../ui/gameover.js';
import { mostraInvito, mostraRicerca, nascondiAttesa } from '../ui/attesa.js';
import { chiudiSostegno } from '../ui/sostegno.js';
import { exitReview } from '../ui/review.js';
import { vaiAllaPartita } from '../ui/schermi.js';
import { visibleLobbyRooms, displayName, isValidRoomCode, pickRoomToJoin, MATCH_HEARTBEAT_MS } from './lobby.js';
import { nomeAutomatico, NOME_NASCOSTO } from './nomi.js';
import { apriMessaggi, chiudiMessaggi } from '../ui/messaggi.js';
import { cassetteAperte, segnaAperta, segnaChiusa } from './messaggi.js';
import { findMoveToFen } from './sync.js';
import { vincitoreDaTitolo, MOTIVI } from '../game/esito.js';

/*
 * REGOLA DI QUESTO MODULO: tutto cio' che arriva da Firestore o
 * dall'indirizzo della pagina l'ha scritto qualcun altro. Si mostra
 * sempre come testo (textContent), mai come HTML, e i nomi passano da
 * displayName(). Un test in tests/online.test.mjs lo controlla.
 */

/*
 * FIREBASE ARRIVA DOPO, E NESSUNO LO ASPETTA (10.12.2026)
 *
 * Fino alla v40 i suoi tre pezzi erano import in cima a questo file. Un
 * import fisso ferma tutta la catena: col server di Google muto, o chiuso
 * da un filtro, il gioco non partiva nemmeno contro il computer. Adesso li
 * chiede caricaFirebase(), a gioco gia' avviato.
 *
 * Finche' non arrivano, onlinePronto() e' falso: nessuna funzione di questo
 * modulo usa i nomi qui sotto prima di averlo controllato.
 */
const FIREBASE = 'https://www.gstatic.com/firebasejs/11.6.1/';

let initializeApp, getAuth, signInAnonymously, onAuthStateChanged;
let doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, getFirestore, query, where, orderBy, limit;

async function caricaFirebase() {
    const [app, auth, firestore] = await Promise.all([
        import(FIREBASE + 'firebase-app.js'),
        import(FIREBASE + 'firebase-auth.js'),
        import(FIREBASE + 'firebase-firestore.js')
    ]);
    ({ initializeApp } = app);
    ({ getAuth, signInAnonymously, onAuthStateChanged } = auth);
    ({ doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, getFirestore, query, where, orderBy, limit } = firestore);
}

/**
 * Perche' e' finita, detto dall'altra parte. Si mostrano solo i nostri motivi:
 * con un gioco modificato li' ci si poteva scrivere quello che si voleva, anche
 * a uno sconosciuto (19.12.2026).
 */
const motivoNostro = (scritto) => (Object.values(MOTIVI).includes(scritto) ? scritto : 'Partita finita');

/**
 * Una partita con una persona parte da una scacchiera pulita: via la mossa che
 * si stava rivedendo, il pezzo gia' scelto e l'ultima mossa. Un invito puo'
 * arrivare mentre si gioca contro il computer (10.12.2026).
 */
function scacchieraPulita() {
    exitReview();
    chess.reset();
    state.selectedSquare = null;
    state.legalMovesForSelected = [];
    state.lastMoveSquares = { from: null, to: null };
}

/** Il percorso di una stanza nel database, o di qualcosa che sta dentro la stanza. */
function stanzaRef(code, ...dentro) {
    return doc(state.db, 'artifacts', APP_ID, 'public', 'data', 'chess_matches', code, ...dentro);
}

/**
 * La posta fra i due giocatori di una stanza (19.12.2026). Cosa si scrive lo
 * decide messaggi.js, che spiega anche le cassette; chi puo' scriverlo, le
 * regole del database. Ogni scrittura e' la cassetta intera: cosi' svuotandola
 * le parole spariscono dal database.
 */
function postaFra(code, lui, privata) {
    const io = state.currentUser.uid;
    const mia = stanzaRef(code, 'messaggi', io);
    const sua = stanzaRef(code, 'messaggi', lui);
    const ascolta = (cassetta) => (fn, guasto) => onSnapshot(cassetta, (letta) => fn(letta.exists() ? letta.data() : null), guasto);
    return {
        ascoltaMia: ascolta(mia),
        ascoltaSua: ascolta(sua),
        apri: () => {
            // Anche prima: se il telefono si spegne senza la conferma, la cassetta puo' esserci lo stesso
            segnaAperta(code);
            return setDoc(mia, { da: lui, privata, n: 0 }).then(() => segnaAperta(code));
        },
        prendi: (n) => setDoc(mia, { da: lui, privata, n }),
        metti: (n, messaggio) => setDoc(sua, { da: io, privata, n, ...messaggio }),
        riprendi: (n) => setDoc(sua, { da: io, privata, n }),
        chiudi: () => deleteDoc(mia).then(() => segnaChiusa(code))
    };
}

/** Le cassette rimaste aperte da partite di prima (telefono spento di colpo) si tolgono. */
function togliCassetteDimenticate(tranne) {
    for (const code of cassetteAperte()) {
        if (code === tranne || code === state.currentMatchId) continue;
        deleteDoc(stanzaRef(code, 'messaggi', state.currentUser.uid)).then(() => segnaChiusa(code), () => {});
    }
}

const TESTI_RETE = {
    online: 'Con una persona collegata adesso',
    locale: 'Serve la connessione a internet',
    errore: 'Adesso non raggiungibile: riprova tra poco'
};

/** Cosa dice il menu adesso; null finche' non si sa. */
let rete = null;

/**
 * Lo stato della rete, scritto dentro la scelta «Online con il mondo»:
 * si legge proprio dove serve saperlo.
 *
 * @param {'online'|'locale'|'errore'} mode
 */
function setNetworkStatus(mode) {
    rete = mode;
    const netDot = document.getElementById('networkDot');
    const netText = document.getElementById('networkText');
    if (!netDot || !netText) return;

    netDot.dataset.mode = mode;
    netText.textContent = TESTI_RETE[mode] || TESTI_RETE.locale;
}

/**
 * Dopo quanto silenzio il menu dice che l'online non c'e'. Di solito bastano
 * uno o due secondi; se Firebase arriva dopo, la scritta torna quella giusta.
 */
const SILENZIO_MASSIMO_MS = 10 * 1000;

/** Vero quando si puo' giocare online. */
export function onlinePronto() {
    return Boolean(state.currentUser && state.db);
}

/**
 * L'online non c'e': si dice perche', e si riprova.
 *
 * Senza la seconda parte «riprova tra poco» era una bugia: un collegamento
 * fallito all'apertura restava fallito fino alla ricarica della pagina, e ogni
 * tocco dava solo l'avviso (revisione del 10.12.2026). Adesso, se Firebase nel
 * frattempo e' tornato, si accende, e al tocco dopo si gioca. Provato in
 * Chrome: un browser che si ricorda il primo fallimento (Firefox prima della
 * 155) ha ancora bisogno della ricarica.
 *
 * @param {string} senzaRete   l'avviso quando manca internet
 * @param {string} senzaGoogle l'avviso quando internet c'e' e l'online no
 */
function nonPronto(senzaRete, senzaGoogle) {
    showToast(rete === 'locale' ? senzaRete : senzaGoogle);
    initFirebase();
    return false;
}

/** Vero mentre si prova: piu' tocchi insieme non fanno partire piu' prove. */
let inAvvio = false;

/**
 * I messaggi sono un di piu': se li' si rompe qualcosa, la partita va avanti.
 * Con un errore nell'avvio restava «In attesa del tuo amico» con l'amico gia' seduto.
 */
function senzaFermare(fai) {
    try {
        fai();
    } catch (err) {
        console.error('Errore nei messaggi:', err);
    }
}

/** Chi chiude la pagina smette di ricevere; se aspettava, toglie la sua stanza dalla sala. */
function quandoSiChiude() {
    senzaFermare(chiudiMessaggi);
    if (state.currentMatchId && !state.matchEnded) cleanupActiveOnlineMatch();
}

/**
 * Avvia Firebase, se il progetto e' configurato. Si puo' richiamare: se la
 * prima volta e' andata male ci riprova.
 *
 * Senza configurazione il gioco resta giocabile in locale e lo dice nella
 * scelta «Online con il mondo» invece di fingere una sala che non esiste.
 */
export async function initFirebase() {
    if (inAvvio) return;
    inAvvio = true;

    /*
     * Un server che tace non da' errore: senza questo il menu prometterebbe
     * l'online per minuti. Parte per prima, perche' anche la configurazione
     * passa dalla rete.
     */
    const silenzio = setTimeout(() => setNetworkStatus('errore'), SILENZIO_MASSIMO_MS);

    try {
        const firebaseConfig = await loadFirebaseConfig();
        if (!firebaseConfig) {
            setNetworkStatus('locale');
            return;
        }

        await caricaFirebase();

        const app = initializeApp(firebaseConfig);
        state.auth = getAuth(app);
        state.db = getFirestore(app);

        // L'autenticazione precede qualsiasi operazione su Firestore
        await signInAnonymously(state.auth);

        onAuthStateChanged(state.auth, (user) => {
            state.currentUser = user;
            if (user) {
                setNetworkStatus('online');
                subscribeToGlobalLobby();
                // Chi riapre l'invito torna nella stessa stanza: quella cassetta serve ancora
                togliCassetteDimenticate(joinRoomFromInviteLink());
            }
        });
    } catch (err) {
        console.error('Errore inizializzazione Firebase:', err);
        setNetworkStatus('errore');
    } finally {
        clearTimeout(silenzio);
        inAvvio = false;
    }

    // Sempre la stessa funzione: riprovando, il browser non la aggiunge due volte
    window.addEventListener('pagehide', quandoSiChiude);
}

/*
 * L'invito: ?stanza=CODICE.
 *
 * Chi riceve il link non deve scrivere niente. Il parametro si toglie
 * dall'indirizzo subito, cosi' una ricarica non riprova a entrare in una
 * stanza ormai finita. Prima di entrare, chi gioca vede il foglio del
 * sostegno (lo decide main.js con setAlInvito): poi entra.
 */
let inviteConsumed = false;
let alInvito = null;

/** main.js decide cosa fare prima di entrare dall'invito. */
export function setAlInvito(fn) {
    alInvito = typeof fn === 'function' ? fn : null;
}

/** @returns {string|undefined} il codice dell'invito, se c'e' ed e' buono */
function joinRoomFromInviteLink() {
    if (inviteConsumed) return;
    inviteConsumed = true;

    let code = null;
    try {
        const params = new URLSearchParams(window.location.search);
        code = (params.get('stanza') || '').trim().toUpperCase();
        if (code) {
            params.delete('stanza');
            const resto = params.toString();
            window.history.replaceState({}, '', window.location.pathname + (resto ? '?' + resto : ''));
        }
    } catch (err) {
        return;
    }

    if (!code) return;

    // Il codice viene dall'indirizzo: se non ha la forma di un codice
    // stanza non si usa e non si ripete a schermo.
    if (!isValidRoomCode(code)) {
        showToast("Link d'invito non valido: chiedine un altro a chi te l'ha mandato.");
        return;
    }

    const entra = () => joinOnlineMatchById(code);
    if (alInvito) alInvito(entra);
    else entra();
    return code;
}

/* ------------------------------------------------------------------ */
/* La sala                                                              */
/* ------------------------------------------------------------------ */

/**
 * Per ogni stanza: l'ultimo updatedAt visto, e quando (col NOSTRO
 * orologio) lo abbiamo visto cambiare. Serve a riconoscere chi da' segni
 * di vita anche se l'orologio del suo telefono e' indietro.
 */
const ultimoValore = new Map();
const visto = {};

export function subscribeToGlobalLobby() {
    if (!onlinePronto()) return;
    if (state.lobbyUnsubscribe) state.lobbyUnsubscribe();

    const matchesColRef = collection(state.db, 'artifacts', APP_ID, 'public', 'data', 'chess_matches');

    /*
     * Ogni documento consegnato dall'ascolto costa una lettura a ogni
     * persona collegata. Il limite tiene i consumi dentro il piano
     * gratuito di Firestore. Lo stato della stanza si filtra poi in memoria.
     *
     * Le stanze private non si chiedono nemmeno (19.12.2026). Prima
     * arrivavano a tutti col loro codice, e le nascondeva solo il gioco: chi
     * l'avesse modificato poteva sedersi al posto dell'amico invitato, e
     * adesso anche scrivergli. Le regole del database rifiutano la domanda
     * senza questo filtro; serve l'indice in firebase/firestore.indexes.json.
     */
    const lobbyQuery = query(matchesColRef, where('isPrivate', '==', false), orderBy('createdAt', 'desc'), limit(LOBBY_MAX_ROOMS));

    state.lobbyUnsubscribe = onSnapshot(
        lobbyQuery,
        (snapshot) => {
            const received = [];
            snapshot.forEach((docSnap) => {
                const data = docSnap.data();
                if (data) received.push({ ...data, id: docSnap.id });
            });

            const adesso = Date.now();
            for (const room of received) {
                const prima = ultimoValore.get(room.id);
                if (prima !== undefined && prima !== room.updatedAt) visto[room.id] = adesso;
                ultimoValore.set(room.id, room.updatedAt);
            }

            const myUid = state.currentUser ? state.currentUser.uid : null;
            state.availableWaitingRooms = visibleLobbyRooms(received, myUid, adesso);

            // Chi sta cercando prova subito: magari e' appena arrivato qualcuno
            if (ricerca) tentaAbbinamento();
        },
        (err) => {
            console.error('Errore lettura sala:', err);
        }
    );
}

/* ------------------------------------------------------------------ */
/* Giocare con il mondo                                                 */
/* ------------------------------------------------------------------ */

/**
 * La ricerca in corso, o null.
 * { stanza: {id, createdAt} | null, battito, occupato }
 */
let ricerca = null;

function fermaBattito() {
    if (ricerca && ricerca.battito) clearInterval(ricerca.battito);
    if (ricerca) ricerca.battito = null;
}

/** Ferma la ricerca senza toccare la stanza (ci pensa chi chiama). */
function fermaRicerca() {
    fermaBattito();
    ricerca = null;
}

/** Il segno di vita: cambia updatedAt, cosi' chi guarda la sala sa che ci sei. */
async function batti(code) {
    if (!ricerca || !ricerca.stanza || ricerca.stanza.id !== code) return;
    try {
        await updateDoc(stanzaRef(code), { updatedAt: Date.now() });
    } catch (err) {
        // Se la stanza non c'e' piu' (qualcuno e' entrato e l'ha chiusa) va bene cosi'
    }
}

/** Se nella sala c'e' qualcuno che aspetta, ci si entra. */
async function tentaAbbinamento() {
    if (!ricerca || ricerca.occupato || !onlinePronto()) return false;

    const room = pickRoomToJoin(state.availableWaitingRooms, state.currentUser.uid, Date.now(), {
        myRoom: ricerca.stanza,
        visto
    });
    if (!room) return false;

    ricerca.occupato = true;
    const entrato = await joinOnlineMatchById(room.id, { soloSeLibera: true, dalMondo: true });
    if (entrato) return true;

    // Qualcuno e' entrato prima di noi: se la ricerca continua, si riapre una stanza nostra
    if (ricerca) {
        ricerca.occupato = false;
        if (!ricerca.stanza) await apriStanzaPubblica();
        // Provando a entrare il riquadro era gia' sparito
        if (ricerca) mostraRicerca();
    }
    return false;
}

async function apriStanzaPubblica() {
    /*
     * Intanto non si entra nella stanza di un altro. Se la sala arrivava proprio
     * adesso si facevano tutte e due le cose: lui ci vedeva seduti al suo tavolo,
     * noi eravamo al nostro, e aspettavano tutti e due (20.12.2026). La sala si
     * riguarda appena la stanza e' aperta.
     */
    const mia = ricerca;
    mia.occupato = true;
    const creata = await apriStanza(false);
    mia.occupato = false;
    if (!creata || !ricerca) return false;
    ricerca.stanza = creata;
    fermaBattito();
    ricerca.battito = setInterval(() => batti(creata.id), MATCH_HEARTBEAT_MS);
    return true;
}

/**
 * «Online con il mondo».
 *
 * @returns {Promise<'trovato'|'attesa'|false>} trovato: si gioca subito;
 *          attesa: la nostra stanza e' nella sala; false: niente rete.
 */
export async function findOrCreateWorldMatch() {
    if (!onlinePronto()) {
        return nonPronto(
            'Per giocare online serve la connessione a internet. Intanto puoi giocare contro il computer.',
            'Adesso non riesco a cercare un avversario. Riprova tra poco.'
        );
    }

    await cleanupActiveOnlineMatch();
    ricerca = { stanza: null, battito: null, occupato: false };
    state.onlinePrivata = false;
    vaiAllaPartita();
    mostraRicerca();

    if (await tentaAbbinamento()) return 'trovato';
    if (!ricerca) return false;

    // Dopo un ingresso rifiutato la nostra stanza c'e' gia': una seconda resterebbe nella sala senza nessuno
    if (!ricerca.stanza && !(await apriStanzaPubblica())) {
        fermaRicerca();
        nascondiAttesa();
        showToast('Adesso non riesco a cercare un avversario. Riprova tra poco.');
        return false;
    }

    // Un'altra occhiata: qualcuno potrebbe aver aperto nello stesso istante
    tentaAbbinamento();
    return 'attesa';
}

/* ------------------------------------------------------------------ */
/* Le stanze                                                            */
/* ------------------------------------------------------------------ */

export function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'ZU';
    for (let i = 0; i < 4; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

/**
 * Apre una stanza in attesa, a nome di chi gioca (col Bianco).
 * @returns {Promise<{id: string, createdAt: number}|null>}
 */
async function apriStanza(isPrivate) {
    if (!onlinePronto()) return null;

    const roomCode = generateRoomCode();
    const adesso = Date.now();
    const initialData = {
        status: 'waiting',
        isPrivate: isPrivate,
        fen: new ZeroUnoChessEngine().fen(),
        pgn: '',
        lastFrom: null,
        lastTo: null,
        whiteUid: state.currentUser.uid,
        whiteName: displayName(getPlayerNickname()),
        blackUid: null,
        // Corto: i nomi a schermo si fermano a 22 caratteri, e questo si legge nella fascia
        blackName: 'In attesa…',
        winnerTitle: null,
        winnerSubtitle: null,
        createdAt: adesso,
        updatedAt: adesso
    };

    try {
        await setDoc(stanzaRef(roomCode), initialData);
    } catch (e) {
        console.error('Errore creazione stanza:', e);
        return null;
    }

    scacchieraPulita();
    state.currentMatchId = roomCode;
    state.gameMode = 'online';
    state.spectator = false;
    state.playerColor = 'w';
    state.boardOrientation = 'w';
    state.matchEnded = false;
    state.allenatoreAttende = false; // una pausa dell'allenatore non passa in una partita online
    startMatchTimers();
    renderBoard();

    document.getElementById('gameModePill').textContent = isPrivate ? `Stanza #${roomCode}` : 'Online';
    listenToActiveMatch(roomCode);
    return { id: roomCode, createdAt: adesso };
}

/** «Invita con un link»: una stanza privata e il riquadro dell'invito. */
export async function createOnlineRoom(isPrivate = true) {
    if (!onlinePronto()) {
        return nonPronto('Per invitare un amico serve la connessione a internet.', 'Adesso non riesco ad aprire la stanza. Riprova tra poco.');
    }

    await cleanupActiveOnlineMatch();
    state.onlinePrivata = Boolean(isPrivate);
    vaiAllaPartita();
    const creata = await apriStanza(Boolean(isPrivate));
    if (!creata) {
        showToast('Adesso non riesco ad aprire la stanza. Riprova tra poco.');
        return false;
    }
    if (isPrivate) mostraInvito(creata.id);
    return true;
}

/**
 * Entra in una stanza col suo codice.
 *
 * @param {string} roomCodeInput
 * @param {object} [opzioni]
 * @param {boolean} [opzioni.soloSeLibera]  se la stanza e' gia' piena non si guarda: si rinuncia
 * @param {boolean} [opzioni.dalMondo]      arriva dalla ricerca nel mondo (niente avvisi superflui)
 * @returns {Promise<boolean>} vero se si e' dentro
 */
export async function joinOnlineMatchById(roomCodeInput, { soloSeLibera = false, dalMondo = false } = {}) {
    if (!onlinePronto()) {
        return nonPronto('Per entrare in una partita online serve la connessione a internet.', TESTI_RETE.errore);
    }

    const code = String(roomCodeInput || '').trim().toUpperCase();
    if (!isValidRoomCode(code)) {
        showToast('Questo codice non va: controlla le lettere e riprova.');
        return false;
    }

    // Rientrare nella stanza in cui si e' gia' la farebbe cancellare
    if (code === state.currentMatchId) {
        showToast(`Sei già nella stanza #${code}`);
        return true;
    }

    try {
        const matchDocRef = stanzaRef(code);
        const snap = await getDoc(matchDocRef);

        if (!snap.exists()) {
            if (!dalMondo) showToast(`La partita #${code} non c'è più: chiedi un invito nuovo.`);
            return false;
        }

        const data = snap.data();
        const libera = !data.blackUid || data.blackUid === state.currentUser.uid;
        if (soloSeLibera && (data.status !== 'waiting' || !libera)) return false;

        const myName = displayName(getPlayerNickname());

        await cleanupActiveOnlineMatch({ tieniRicerca: dalMondo });
        state.currentMatchId = code;
        state.gameMode = 'online';
        state.spectator = false;
        state.onlinePrivata = data.isPrivate === true;

        if (data.whiteUid === state.currentUser.uid) {
            state.playerColor = 'w';
            state.boardOrientation = 'w';
        } else if (libera) {
            state.playerColor = 'b';
            state.boardOrientation = 'b';
            await updateDoc(matchDocRef, {
                blackUid: state.currentUser.uid,
                // Chi rientra tiene il nome con cui si e' seduto: a partita cominciata non si cambia
                ...(!data.blackUid && { blackName: myName }),
                status: 'active',
                /*
                 * Chi cerca nel mondo si siede solo a un tavolo pubblico. Fra
                 * quando lo si vede nella sala e adesso, chi l'ha aperto puo'
                 * averlo rifatto privato con lo stesso codice, per scrivere a
                 * uno sconosciuto quello che vuole. Dirlo qui basta: se non e'
                 * piu' vero le regole rifiutano l'ingresso, nello stesso istante.
                 */
                ...(dalMondo && { isPrivate: false }),
                updatedAt: Date.now()
            });
        } else {
            // La stanza ha gia' due giocatori: si guarda, non si muove
            state.spectator = true;
            state.playerColor = 'w';
            state.boardOrientation = 'w';
            showToast(`Stai guardando la partita #${code}`);
        }

        /*
         * Chi entra parte da uno stato PULITO. Senza questo reset si
         * ereditavano matchEnded e orologi della partita precedente.
         */
        scacchieraPulita();
        state.matchEnded = false;
        state.allenatoreAttende = false; // una pausa dell'allenatore non passa in una partita online
        startMatchTimers();

        // Dentro: la ricerca nel mondo e' finita
        fermaRicerca();
        nascondiAttesa();
        chiudiSostegno();

        document.getElementById('gameModePill').textContent = `Online #${code}`;
        vaiAllaPartita();
        listenToActiveMatch(code);
        return true;
    } catch (e) {
        console.error('Errore ingresso stanza:', e);
        if (!dalMondo) showToast('Non riesco a entrare in questa partita: forse è già cominciata.');
        return false;
    }
}

export function listenToActiveMatch(roomCode) {
    if (!onlinePronto()) return;
    if (state.activeMatchUnsubscribe) state.activeMatchUnsubscribe();

    const matchDocRef = stanzaRef(roomCode);
    let iniziata = false;

    state.activeMatchUnsubscribe = onSnapshot(
        matchDocRef,
        (docSnap) => {
            if (!docSnap.exists()) return;
            const data = docSnap.data();

            // I nomi li ha scritti qualcun altro: si ripuliscono prima di mostrarli
            const whiteName = displayName(data.whiteName, 'Bianco');
            const blackName = displayName(data.blackName, 'In attesa…');

            // E' arrivato l'avversario: via il riquadro d'attesa, si gioca
            if (data.status === 'active' && !iniziata) {
                iniziata = true;
                const aspettavoIo = state.playerColor === 'w' && !state.spectator;
                fermaRicerca();
                nascondiAttesa();
                chiudiSostegno();
                if (aspettavoIo) {
                    state.matchEnded = false;
                    state.allenatoreAttende = false; // una pausa dell'allenatore non passa in una partita online
                    startMatchTimers();
                    // Un nome fermato dal filtro si legge «un giocatore», non «Giocatore» senza articolo
                    const chi = blackName === NOME_NASCOSTO ? 'un giocatore' : blackName;
                    showToast(`È arrivato ${chi}: tocca a te, hai il Bianco.`, 'gold');
                }
                // I due al tavolo si possono scrivere; chi guarda no
                const hoIlBianco = state.playerColor === 'w';
                const lui = hoIlBianco ? data.blackUid : data.whiteUid;
                if (!state.spectator && typeof lui === 'string' && lui) {
                    const privata = data.isPrivate === true;
                    senzaFermare(() => apriMessaggi({ privata, nome: hoIlBianco ? blackName : whiteName, posta: postaFra(roomCode, lui, privata) }));
                }
            }

            const io = state.currentUser ? state.currentUser.uid : null;
            /*
             * Il proprio nome, com'e' scritto nella stanza: lo stesso che
             * legge l'avversario. Quello automatico («Giocatore_UTEN»), un
             * nome da macchina che nessuno ha scelto, diventa «Tu»
             * (master-designer, 1.12.2026). Il 2.12 il nome si prende dalla
             * stanza e non dalla memoria: anche quello scritto solo nelle
             * impostazioni compare uguale ai due lati del tavolo.
             */
            const tu = (nome, uid) => {
                if (!uid || uid !== io || state.spectator) return nome;
                return nomeAutomatico(nome) ? 'Tu' : `${nome} (Tu)`;
            };
            updatePlayerCardsUI(tu(whiteName, data.whiteUid), tu(blackName, data.blackUid));

            // Sincronizza la posizione sulla scacchiera tramite FEN
            if (typeof data.fen === 'string' && data.fen && data.fen !== chess.fen()) {
                /*
                 * Prima si cerca la MOSSA che porta alla posizione ricevuta e
                 * la si gioca: cosi' restano la lista delle mosse, i pezzi
                 * catturati, la patta per ripetizione e l'orologio. Si carica
                 * la posizione nuda solo se nessuna mossa ci arriva.
                 */
                const opponentMove = findMoveToFen(chess.fen(), data.fen);
                const played = opponentMove ? chess.move(opponentMove) : null;

                if (played) {
                    state.lastMoveSquares = { from: played.from, to: played.to };
                    // Anche l'orologio dell'avversario si riprende l'incremento
                    applyClockIncrement(played.color);
                } else {
                    chess.load(data.fen);
                    state.lastMoveSquares = {
                        from: typeof data.lastFrom === 'string' ? data.lastFrom : null,
                        to: typeof data.lastTo === 'string' ? data.lastTo : null
                    };
                }

                state.selectedSquare = null;
                state.legalMovesForSelected = [];
                playChessSound('move');
                renderBoard();
                checkAndHandleGameOver();
            } else if (chess.history().length === 0 && data.fen) {
                renderBoard();
            }

            // Partita chiusa dall'altra parte (abbandono, patta d'accordo)
            if (data.status === 'finished' && !state.matchEnded) {
                concludiPartita({
                    vincitore: vincitoreDaTitolo(data.winnerTitle),
                    motivo: motivoNostro(data.winnerSubtitle)
                });
            }
        },
        (err) => {
            console.error('Errore sincronizzazione partita:', err);
        }
    );
}

/**
 * Dichiara finita la partita online sul documento condiviso, cosi'
 * anche l'avversario vede il risultato. Fuori dall'online non fa nulla.
 */
export async function finishOnlineMatch(title, subtitle) {
    if (!(state.gameMode === 'online' && state.currentMatchId && onlinePronto())) return;
    // Chi guarda non chiude la partita di altri
    if (state.spectator) return;
    try {
        await updateDoc(stanzaRef(state.currentMatchId), {
            status: 'finished',
            winnerTitle: title,
            winnerSubtitle: subtitle,
            updatedAt: Date.now()
        });
    } catch (e) {
        console.error('Errore chiusura partita online:', e);
    }
}

/** Vero durante una partita online con un'altra persona gia' seduta. */
export function partitaOnlineInCorso() {
    const attesa = document.getElementById('matchmakingOverlay');
    const aspetta = Boolean(attesa && !attesa.classList.contains('hidden'));
    return state.gameMode === 'online' && Boolean(state.currentMatchId) && !state.matchEnded && !state.spectator && !aspetta;
}

export async function syncOnlineMove(moveObj) {
    if (!onlinePronto() || !state.currentMatchId) return;
    try {
        await updateDoc(stanzaRef(state.currentMatchId), {
            fen: chess.fen(),
            pgn: chess.pgn(),
            lastFrom: moveObj.from,
            lastTo: moveObj.to,
            updatedAt: Date.now()
        });
    } catch (e) {
        console.error('Errore invio mossa:', e);
        /*
         * Qui non si arriva quando manca la rete (Firestore tiene la mossa
         * da parte e la manda al ritorno della linea). Si arriva quando il
         * server la rifiuta: stanza cancellata, partita gia' chiusa.
         */
        showToast('Mossa non arrivata all\'avversario: la partita si è interrotta.');
    }
}

/**
 * Lascia la stanza attuale: smette di ascoltarla e, se era nostra e
 * ancora in attesa, la toglie dalla sala.
 *
 * @param {object} [opzioni]
 * @param {boolean} [opzioni.tieniRicerca]  chi sta entrando in un'altra stanza dalla ricerca
 */
export async function cleanupActiveOnlineMatch({ tieniRicerca = false } = {}) {
    senzaFermare(chiudiMessaggi);
    nascondiAttesa();
    if (!tieniRicerca) fermaRicerca();
    else fermaBattito();

    if (state.activeMatchUnsubscribe) {
        state.activeMatchUnsubscribe();
        state.activeMatchUnsubscribe = null;
    }

    /*
     * La stanza vecchia si dimentica SUBITO, prima di ogni attesa di
     * rete. Chi chiama questa funzione puo' impostare subito la stanza
     * nuova: azzerando lo stato alla fine, dopo le attese, si cancellava
     * il codice della stanza NUOVA, e le mosse non partivano piu'.
     */
    const previousMatchId = state.currentMatchId;
    state.currentMatchId = null;
    state.spectator = false;
    if (ricerca) ricerca.stanza = null;

    if (previousMatchId && onlinePronto()) {
        try {
            const matchDocRef = stanzaRef(previousMatchId);
            const snap = await getDoc(matchDocRef);
            if (snap.exists() && snap.data().status === 'waiting' && snap.data().whiteUid === state.currentUser.uid) {
                await deleteDoc(matchDocRef);
            }
        } catch (e) {
            // Ignora errori di pulizia
        }
    }
}

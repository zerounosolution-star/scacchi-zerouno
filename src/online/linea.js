/**
 * LA LINEA FRA I DUE GIOCATORI (22.12.2026)
 *
 * «Lui ha mosso e mi dice di muovere a me, e anch'io gli dico di muovere lui»
 * (il titolare, giocando con un amico). Rifatto con due browser sul sito vero, i
 * motivi erano due:
 *
 * - chi lasciava la pagina e ci tornava (per aprire WhatsApp, per esempio) non
 *   era piu' nella stanza: la sua mossa restava sul suo schermo, senza un avviso;
 * - un telefono che ha dormito tiene collegamenti che sembrano aperti e non
 *   portano piu' niente: Firebase se ne accorge da solo, ma in 54 secondi.
 *
 * Qui sta quello che serve a tutti e due: ricordarsi il tavolo, insistere finche'
 * una mossa non c'e', e rifare il collegamento quando tace.
 *
 * INSISTERE PUO' FARE DANNI. Provato lo stesso giorno: una mossa rispedita dopo
 * la risposta dell'altro la cancellava, e il suo pezzo tornava indietro. Per questo
 * consegna() vuole una prova che prima di scrivere guarda nella stanza (scriviSe, in
 * firestore.js): si puo' ripetere quante volte si vuole.
 *
 * Nessun accesso alla pagina e nessuna rete: quello che tocca Firebase lo passa
 * firestore.js, e tutto si prova con `npm test`.
 */

import { isValidRoomCode } from './lobby.js';

/** Dopo quanto una mossa senza risposta si riprova, e si rifa' il collegamento. */
export const ATTESA_MOSSA_MS = 4000;
/** Quante prove della stessa mossa possono essere in viaggio insieme; quelle perse da mezzo minuto non contano. */
const IN_VIAGGIO_AL_MASSIMO = 3;
/**
 * Mentre si aspetta l'altro: ogni quanto si guarda com'e' davvero la stanza.
 * Costa una lettura del database per volta.
 */
export const POLSO_MS = 10 * 1000;
export const ATTESA_POLSO_MS = 4500;
/**
 * Dieci minuti di sguardi senza novita', e si smette finche' non arriva qualcosa o non
 * si torna sulla pagina: una scheda dimenticata aperta ad aspettare un amico, in un
 * giorno, consumerebbe da sola un sesto delle letture gratuite. L'ascolto resta.
 */
export const SGUARDI_A_VUOTO = 60;
/**
 * Una linea lenta non e' una linea muta. Se si rifacesse il collegamento sempre dopo
 * quattro secondi, chi ce l'ha lenta non arriverebbe mai in fondo: finche' non
 * risponde nessuno ogni volta si aspetta il doppio, fino a qui.
 */
export const ATTESA_MASSIMA_MS = 30 * 1000;
/** Meno di cosi' e' uno sguardo altrove: il collegamento e' ancora quello. */
export const ASSENZA_BREVE_MS = 3000;
/** Due rifacimenti insieme si disturbano. */
const RIPOSO_MS = 3000;
/** Dopo un errore passeggero, quanto si aspetta la prima volta; poi il doppio. */
const RESPIRO_MS = 250;
const RESPIRO_MASSIMO_MS = 4000;

/** Gli errori che passano. Tutti gli altri sono un «no», e insistere non serve. */
const PASSEGGERI = new Set([
    'unavailable', 'deadline-exceeded', 'aborted', 'failed-precondition', 'cancelled',
    'internal', 'unknown', 'resource-exhausted', 'unauthenticated'
]);

/** La prima promessa che finisce, o null se non ne finisce nessuna entro il tempo dato. */
function laPrima(promesse, ms) {
    return new Promise((ok, male) => {
        const sveglia = setTimeout(() => ok(null), ms);
        Promise.race(promesse).then(ok, male).finally(() => clearTimeout(sveglia));
    });
}

/**
 * @param {object} p
 * @param {() => Promise<any>} p.riapri      chiude i collegamenti e li riapre
 * @param {() => Promise<boolean>} p.guarda  chiede al server com'e' la stanza e rimedia; vero se mancava qualcosa
 * @param {() => boolean} p.alTavolo         c'e' una partita online in corso qui?
 * @param {() => boolean} p.siAspetta        si aspetta l'altro?
 * @param {() => boolean} [p.siVede]         la pagina e' in primo piano?
 * @param {() => void} [p.avvisa]            la mossa tarda: lo si dice, una volta per mossa
 */
export function creaLinea({ riapri, guarda, alTavolo, siAspetta, siVede = () => true, avvisa = () => {} }) {
    let inCorso = null;
    let ultima = -Infinity;
    let polso = null;
    let guardando = false;
    let nascostaDa = null;
    /** Quanti collegamenti si sono rifatti di fila senza che rispondesse nessuno. */
    let aVuoto = 0;
    /** Quanti sguardi di fila nella stanza senza trovare niente di nuovo. */
    let sguardi = 0;
    /** Quanto ci ha messo la linea a rispondere, l'ultima volta. */
    let passo = 0;

    const pazienza = (ms) => Math.min(Math.max(ms, passo * 2), ATTESA_MASSIMA_MS);

    /** Una domanda al server. Una risposta vale anche in ritardo: la linea e' lenta, non muta. */
    function chiedi(domanda) {
        const da = Date.now();
        return Promise.resolve().then(domanda).then((dato) => {
            const durata = Date.now() - da;
            if (durata < ATTESA_MASSIMA_MS) passo = durata; // di piu' non e' la linea: il telefono dormiva
            aVuoto = 0;
            return { dato };
        }, (errore) => ({ errore }));
    }

    /** Rifa' il collegamento. */
    function rifai() {
        if (inCorso) return inCorso;
        if (Date.now() - ultima < RIPOSO_MS) return Promise.resolve(false);
        inCorso = Promise.resolve().then(riapri).then(() => true, () => false).finally(() => {
            ultima = Date.now();
            inCorso = null;
        });
        return inCorso;
    }

    const riattacca = () => (alTavolo() ? rifai() : Promise.resolve(false));

    /** Non ha risposto nessuno. */
    function silenzio() {
        if (Date.now() - ultima < Math.min(ATTESA_MOSSA_MS * 2 ** aVuoto, ATTESA_MASSIMA_MS)) return Promise.resolve(false);
        aVuoto++;
        return rifai();
    }

    /** Si torna, o torna la rete: si rifa' il collegamento e si guarda subito com'e' la stanza. */
    async function risveglia() {
        sguardi = 0;
        const rifatto = await riattacca();
        if (rifatto) sentiIlPolso();
        return rifatto;
    }

    /**
     * Consegna qualcosa al server, e insiste finche' non c'e'.
     *
     * @param {() => Promise<any>} prova  si deve poter ripetere senza danni: prima di scrivere guarda
     * @param {object} [come]
     * @param {() => boolean} [come.finche]  falso quando non serve piu'
     * @param {boolean} [come.zitta]         non si dice niente a chi gioca
     * @returns {Promise<any>} quello che torna la prova riuscita, undefined se non serviva piu'; se il server dice di no, il suo errore
     */
    async function consegna(prova, { finche = alTavolo, zitta = false } = {}) {
        // Una prova lasciata indietro puo' ancora arrivare: si ascoltano tutte
        const inViaggio = new Map(); // la prova, e quando e' partita
        const tarda = zitta ? null : setTimeout(() => { if (finche()) avvisa(); }, ATTESA_MOSSA_MS);
        let respiro = RESPIRO_MS;
        try {
            while (finche()) {
                const adesso = Date.now();
                if ([...inViaggio.values()].filter((da) => adesso - da < ATTESA_MASSIMA_MS).length < IN_VIAGGIO_AL_MASSIMO) {
                    const questa = chiedi(prova).then((esito) => ({ questa, ...esito }));
                    inViaggio.set(questa, adesso);
                }
                const esito = await laPrima(inViaggio.keys(), pazienza(ATTESA_MOSSA_MS));
                if (!esito) {
                    if (finche()) await silenzio();
                    continue;
                }
                inViaggio.delete(esito.questa);
                if (!esito.errore) return esito.dato;
                if (!PASSEGGERI.has(esito.errore.code)) throw esito.errore;
                await new Promise((ok) => { setTimeout(ok, respiro); });
                respiro = Math.min(respiro * 2, RESPIRO_MASSIMO_MS);
            }
        } finally {
            clearTimeout(tarda);
        }
        return undefined;
    }

    /**
     * Mentre si aspetta l'altro si guarda com'e' la stanza. Se non risponde nessuno la
     * linea e' muta; se c'era qualcosa che l'ascolto non ha detto, e' muto lui. In tutti
     * e due i casi si rifa' il collegamento. Un «no» del server e' una risposta.
     */
    async function sentiIlPolso() {
        if (inCorso || guardando || !alTavolo() || !siVede() || !siAspetta() || sguardi >= SGUARDI_A_VUOTO) return;
        sguardi++;
        guardando = true;
        const esito = await laPrima([chiedi(guarda)], pazienza(ATTESA_POLSO_MS));
        guardando = false;
        if (!alTavolo()) return;
        if (!esito) await silenzio();
        else if (esito.dato) await rifai();
    }

    return {
        riattacca,
        risveglia,
        consegna,
        sentiIlPolso,
        /** E' arrivato qualcosa: la linea porta. */
        porta() {
            aVuoto = sguardi = 0;
        },
        accendi() {
            sguardi = 0;
            if (!polso) polso = setInterval(sentiIlPolso, POLSO_MS);
        },
        spegni() {
            clearInterval(polso);
            polso = null;
        },
        nascosta() {
            nascostaDa = Date.now();
        },
        /** La pagina torna davanti. @returns {Promise<boolean>} vero se il collegamento e' stato rifatto */
        tornata() {
            const via = nascostaDa === null ? 0 : Date.now() - nascostaDa;
            nascostaDa = null;
            return via >= ASSENZA_BREVE_MS ? risveglia() : Promise.resolve(false);
        }
    };
}

/* ------------------------------------------------------------------ */
/* Il tavolo a cui si e' seduti                                         */
/* ------------------------------------------------------------------ */

/*
 * Il telefono puo' buttare via la pagina mentre si e' su WhatsApp: tornando, si
 * ricarica da zero. Il codice della stanza sta nella memoria della SCHEDA
 * (sessionStorage): resta se la pagina si ricarica, sparisce se la scheda si chiude.
 */
const TAVOLO = 'zerouno_tavolo';
const TAVOLO_VALIDO_MS = 3 * 60 * 60 * 1000;

/**
 * @param {object} tavolo
 * @param {string} tavolo.codice
 * @param {number} tavolo.bianco   i secondi dei due orologi
 * @param {number} tavolo.nero
 * @param {'w'|'b'|null} tavolo.tocca  quale dei due sta correndo; null prima della prima mossa
 */
export function ricordaTavolo({ codice, bianco, nero, tocca = null }) {
    try {
        sessionStorage.setItem(TAVOLO, JSON.stringify({ codice, bianco, nero, tocca, quando: Date.now() }));
    } catch (err) {
        // Senza questa memoria si rientra dal link d'invito, come prima
    }
}

export function dimenticaTavolo() {
    try {
        sessionStorage.removeItem(TAVOLO);
    } catch (err) {
        // Niente memoria, niente da togliere
    }
}

/** @returns {{codice: string, bianco: ?number, nero: ?number, tocca: ?string, passati: number}|null}  passati: da quanti secondi */
export function tavoloRicordato() {
    try {
        const t = JSON.parse(sessionStorage.getItem(TAVOLO));
        if (!t || !isValidRoomCode(t.codice) || !(Date.now() - t.quando < TAVOLO_VALIDO_MS)) return null;
        const secondi = (v) => (Number.isFinite(v) ? Math.max(0, Math.floor(v)) : null);
        return {
            codice: t.codice, bianco: secondi(t.bianco), nero: secondi(t.nero),
            tocca: t.tocca === 'w' || t.tocca === 'b' ? t.tocca : null,
            passati: Math.max(0, Math.round((Date.now() - t.quando) / 1000))
        };
    } catch (err) {
        return null;
    }
}

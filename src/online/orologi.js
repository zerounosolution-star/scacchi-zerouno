/**
 * I DUE OROLOGI, UGUALI SUI DUE SCHERMI (22.12.2026)
 *
 * Ogni schermo conta da solo l'orologio di tutti e due. Un telefono che dorme
 * ferma la pagina, non il tempo dell'altro: al ritorno i due schermi dicevano
 * tempi diversi, e a tempo scaduto la partita finiva su uno solo. L'altro restava
 * ad aspettare una mossa che non sarebbe arrivata.
 *
 * - Il proprio orologio lo sa chi gioca: muovendo li scrive tutti e due in coda
 *   all'elenco delle mosse, in una nota fra graffe come nei PGN, e l'altro schermo
 *   prende per buono il suo. Un gioco non aggiornato non la scrive e non la guarda.
 * - Il tempo passato via dalla scacchiera si conta al ritorno, a chi spetta.
 *
 * Nessun accesso alla pagina e nessuna rete: si prova con `npm test`.
 */

/** Un battito cosi' lungo non e' un ritardo: qui la pagina dormiva. */
const SALTO = 5;

/** Fin dove si e' contato. */
let battito = 0;
/** I secondi contati all'altro mentre qui si dormiva: forse aveva gia' mosso. */
let assente = 0;

/** Si conta da adesso. `via`: i secondi appena contati all'altro senza averlo visto. */
export function contaDaAdesso(via = 0) {
    battito = Date.now();
    assente = via;
}

/** I secondi passati davvero dall'ultimo battito, da togliere a chi deve muovere. */
export function secondiPassati(toccaAMe) {
    // Chi rimette l'ora indietro non ferma la partita
    battito = Math.min(battito, Date.now());
    const passati = Math.round((Date.now() - battito) / 1000);
    battito += passati * 1000;
    if (passati >= SALTO && !toccaAMe) assente += passati;
    return passati;
}

/**
 * L'altro ha mosso: il suo orologio diventa quello che ha scritto lui. Quello che
 * gli si era contato in piu' e' il viaggio della mossa, che non e' colpa di
 * nessuno; ma se qui si dormiva e' tempo di chi dormiva.
 *
 * @param {number} suo       il suo orologio, come si vede qui
 * @param {?number} scritto  il suo orologio, come l'ha scritto muovendo
 * @returns {{suo: number, inMeno: number}}  inMeno: i secondi da togliere al proprio
 */
export function dopoLaSuaMossa(suo, scritto) {
    const via = assente;
    contaDaAdesso();
    if (scritto === null) return { suo: suo + via, inMeno: 0 };
    return { suo: scritto, inMeno: Math.max(0, Math.min(via, scritto - suo)) };
}

/** L'elenco delle mosse, con in coda i secondi del Bianco e del Nero. */
export function conOrologi(pgn, bianco, nero) {
    const secondi = (v) => Math.max(0, Math.floor(v));
    return `${pgn} {orologi ${secondi(bianco)} ${secondi(nero)}}`;
}

/**
 * I due orologi in coda all'elenco. Li ha scritti qualcun altro: piu' del tempo di
 * partenza non ne puo' avere nessuno.
 *
 * @returns {{w: ?number, b: ?number}} null dove non c'e'
 */
export function orologiScritti(pgn, massimo) {
    const m = /\{orologi (\d{1,5}) (\d{1,5})\}$/.exec(typeof pgn === 'string' ? pgn : '');
    return m ? { w: Math.min(massimo, +m[1]), b: Math.min(massimo, +m[2]) } : { w: null, b: null };
}

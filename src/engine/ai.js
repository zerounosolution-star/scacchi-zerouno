/**
 * AVVERSARIO ARTIFICIALE
 *
 * Questo modulo fa da ponte fra la partita e la ricerca:
 * decide quando l'AI deve muovere, chiede la mossa e la applica.
 *
 * La ricerca vera e' in search.js e gira in un Web Worker
 * (ai.worker.js): mentre l'AI pensa, la pagina resta viva.
 * Se il browser non concede i worker, la ricerca viene eseguita nel
 * thread principale, con un tetto di tempo piu' basso per non bloccare
 * l'interfaccia troppo a lungo.
 */

import { chess, state } from '../core/state.js';
import { timeControlById } from '../config/app.config.js';
import { executeMove } from '../ui/input.js';
import { chooseMove, LEVELS } from './search.js';

/**
 * Quanto guarda avanti il computer in ogni caso, anche se il tempo e' gia' passato:
 * tre semimosse il Medio, quattro il Difficile. Di solito gli bastano pochi millesimi
 * di secondo; ma se il telefono e' occupato in altro il tempo finisce prima che abbia
 * pensato, e lasciava dare matto in una mossa (23.12.2026). Il Facile resta com'e'.
 */
const ALMENO = { 2: 3, 3: 4 };

/** Tetto di tempo di sicurezza quando si cerca senza worker. */
const FALLBACK_TIME_BUDGET_MS = 400;

/** Secondi che l'AI non tocca mai: servono a non cadere sul filo. */
const CLOCK_SAFETY_SECONDS = 1;

/** Su quante mosse ancora da giocare si spalma il tempo rimasto. */
const MOVES_AHEAD = 20;

/** Sotto questo tempo non si cerca: si muove e basta. */
const MIN_BUDGET_MS = 80;

/**
 * Quanto tempo puo' prendersi l'AI per questa mossa.
 *
 * Il tetto del livello e' un massimo, non un diritto. L'AI ha un
 * orologio come chiunque altro: se le resta poco tempo deve muovere
 * subito, altrimenti perde per il tempo una partita che sta vincendo.
 *
 * Il tempo rimasto si spalma su una ventina di mosse, piu' quasi tutto
 * l'incremento, che tanto torna indietro a ogni mossa.
 *
 * @param {number} level
 * @returns {number} millisecondi.
 */
function thinkingBudgetMs(level) {
    const settings = LEVELS[level] || LEVELS[2];
    const remaining = chess.turn() === 'w' ? state.whiteTimeSeconds : state.blackTimeSeconds;

    if (!Number.isFinite(remaining)) return settings.timeBudgetMs;

    const control = timeControlById(state.timeControlId);
    const spendable = Math.max(0, remaining - CLOCK_SAFETY_SECONDS) * 1000 / MOVES_AHEAD;
    const fromIncrement = (control.incrementSeconds || 0) * 1000 * 0.8;

    return Math.max(MIN_BUDGET_MS, Math.min(settings.timeBudgetMs, spendable + fromIncrement));
}

let lastRequestToken = 0;

/*
 * DUE LAVORATORI, LO STESSO FILE (4 dicembre 2026)
 *
 * Uno cerca le mosse del computer. L'altro e' dell'allenatore: chiede la
 * mossa migliore mentre tocca a chi impara, e dopo ogni sua mossa. Con un
 * lavoratore solo quelle ricerche farebbero la fila davanti a quella del
 * computer, che muoverebbe in ritardo. Ogni «canale» ha il suo
 * lavoratore, le sue richieste in sospeso e il suo piano B.
 */
function nuovoCanale(nome) {
    return { nome, worker: null, nonDisponibile: false, contatore: 0, inAttesa: new Map() };
}

const canaleComputer = nuovoCanale('computer');
const canaleAllenatore = nuovoCanale('allenatore');

/**
 * Restituisce il lavoratore del canale, creandolo alla prima richiesta.
 * @returns {Worker|null} null se i worker non sono disponibili.
 */
function lavoratore(canale) {
    if (canale.worker || canale.nonDisponibile) return canale.worker;

    if (typeof Worker === 'undefined') {
        canale.nonDisponibile = true;
        return null;
    }

    try {
        const nuovo = new Worker(new URL('./ai.worker.js', import.meta.url), { type: 'module' });

        nuovo.addEventListener('message', (event) => {
            const { id, move, error } = event.data || {};
            const pending = canale.inAttesa.get(id);
            if (!pending) return;
            canale.inAttesa.delete(id);
            if (error) pending.reject(new Error(error));
            else pending.resolve(move);
        });

        nuovo.addEventListener('error', (event) => {
            console.error(`Worker AI (${canale.nome}) non disponibile, si continua nel thread principale:`, event.message);
            canale.nonDisponibile = true;
            canale.worker = null;
            // Chi stava aspettando riceve un errore e passa al piano B
            for (const [, pending] of canale.inAttesa) {
                pending.reject(new Error('worker non disponibile'));
            }
            canale.inAttesa.clear();
        });

        canale.worker = nuovo;
    } catch (err) {
        console.error(`Creazione del worker AI (${canale.nome}) fallita:`, err);
        canale.nonDisponibile = true;
        canale.worker = null;
    }

    return canale.worker;
}

/**
 * Quanto si aspetta un lavoratore muto prima di farne a meno: la ricerca piu' lunga
 * e' quattro volte il suo tempo, piu' un margine per un telefono lento.
 */
const SILENZIO_MS = 4000;

/** Una ricerca su un canale: nel suo lavoratore, o nel thread principale se non c'e'. */
async function cerca(canale, fen, level, positionHistory, timeBudgetMs, minDepth = 0) {
    const activeWorker = lavoratore(canale);

    if (activeWorker) {
        const id = ++canale.contatore;
        let sveglia = null;
        try {
            return await new Promise((resolve, reject) => {
                canale.inAttesa.set(id, { resolve, reject });
                activeWorker.postMessage({ id, fen, level, positionHistory, timeBudgetMs, minDepth });
                /*
                 * Un telefono puo' chiudere il lavoratore mentre la pagina dorme, e senza
                 * dirlo a nessuno: il computer non muoveva piu' (23.12.2026). Se tace
                 * troppo se ne fa uno nuovo, e questa mossa la trova il piano B.
                 */
                sveglia = setTimeout(() => {
                    if (canale.worker === activeWorker) {
                        activeWorker.terminate();
                        canale.worker = null;
                    }
                    reject(new Error('il lavoratore non risponde'));
                }, 4 * (timeBudgetMs || LEVELS[2].timeBudgetMs) + SILENZIO_MS);
            });
        } catch (err) {
            // Il worker ha fallito: si prosegue nel thread principale
            console.warn('Ricerca nel worker fallita, uso il thread principale:', err.message);
        } finally {
            clearTimeout(sveglia);
            canale.inAttesa.delete(id);
        }
    }

    // Senza worker la ricerca blocca la pagina: tetto piu' basso, e niente
    // profondita' minima, che potrebbe sforarlo
    const fallbackBudget = Math.min(FALLBACK_TIME_BUDGET_MS, timeBudgetMs || FALLBACK_TIME_BUDGET_MS);
    return chooseMove(fen, level, { timeBudgetMs: fallbackBudget, positionHistory });
}

/**
 * Chiede la mossa migliore per una posizione.
 *
 * @param {string} fen
 * @param {number} level  1, 2 o 3.
 * @param {Array<[number, number]>|null} positionHistory  Posizioni gia' viste.
 * @param {number|null} timeBudgetMs  Tetto di tempo per questa mossa.
 * @returns {Promise<{from: string, to: string, promotion: string}|null>}
 */
export async function requestBestMove(fen, level, positionHistory = null, timeBudgetMs = null) {
    return cerca(canaleComputer, fen, level, positionHistory, timeBudgetMs, ALMENO[level] || 0);
}

/** Livello con cui l'allenatore guarda la posizione: quello del computer Medio. */
const LIVELLO_ALLENATORE = 2;

/**
 * La mossa migliore secondo il motore, per l'allenatore, nel suo
 * lavoratore: non rallenta mai il computer.
 *
 * Il livello e' sempre Medio, anche quando il computer gioca Facile:
 * l'allenatore deve vedere giusto, e il Facile sbaglia apposta.
 *
 * @param {string} fen
 * @param {object} [opzioni]
 * @param {Array<[number, number]>|null} [opzioni.positionHistory]
 * @param {number} [opzioni.timeBudgetMs]
 * @param {number} [opzioni.livello]  di solito Medio; Difficile quando la
 *        ricerca dopo la mossa vede un matto che quella di prima non vedeva
 *        e la posizione di prima va guardata piu' a fondo (revisione 4.12.2026)
 * @param {number} [opzioni.minDepth]  la ricerca arriva almeno a questa
 *        profondita', anche oltre il tempo (fino a quattro volte); solo nel
 *        lavoratore, non nel piano B
 * @returns {Promise<{from: string, to: string, promotion: string, score: number, depth: number}|null>}
 *          score in centesimi di pedone, positivo se sta meglio il Bianco.
 */
export async function analizzaPosizione(fen, { positionHistory = null, timeBudgetMs = 700, livello = LIVELLO_ALLENATORE, minDepth = 0 } = {}) {
    return cerca(canaleAllenatore, fen, livello, positionHistory, timeBudgetMs, minDepth);
}

/** Tocca al computer, in una partita contro di lui? */
function toccaAlComputer() {
    const controIlComputer = state.gameMode === 'ai' || state.gameMode === 'world-challenger';
    return controIlComputer && !state.matchEnded && chess.turn() !== state.playerColor;
}

/** La mossa del computer per la posizione di adesso. */
function cercaLaMossa(fen, level) {
    // Una mossa sola: non c'e' niente da pensare
    const mosse = chess.moves();
    if (mosse.length === 1) return Promise.resolve(mosse[0]);
    return requestBestMove(fen, level, chess.positionCountEntries(), thinkingBudgetMs(level));
}

/** La ricerca cominciata prima che al computer toccasse muovere. */
let anticipo = null;

/**
 * Il computer comincia a pensare subito, appena chi gioca ha mosso (23.12.2026).
 *
 * Il pezzo deve avere il tempo di arrivare, e l'allenatore quello di guardare la
 * mossa: fino ad allora il computer non muove. Prima, pero', cominciava a pensare
 * solo dopo, e le due attese si sommavano. Se la posizione cambia (Riprova,
 * Annulla, partita nuova) quello che ha pensato non serve e si butta.
 */
export function pensaIntanto() {
    anticipo = null;
    if (!toccaAlComputer() || chess.game_over()) return;
    // Senza lavoratore si pensa nella pagina, e la si fermerebbe mentre il pezzo sta ancora arrivando
    if (!lavoratore(canaleComputer)) return;
    const fen = chess.fen();
    const level = LEVELS[state.aiDifficulty] ? state.aiDifficulty : 2;
    const ricerca = cercaLaMossa(fen, level);
    ricerca.catch(() => {}); // l'errore lo racconta makeAiMove, se la mossa serve ancora
    anticipo = { fen, level, partita: state.partita, ricerca };
}

/**
 * Fa muovere l'AI, se tocca a lei.
 * Si puo' chiamare senza attendere: applica la mossa quando e' pronta.
 *
 * @param {number} [partita]  la partita in cui la mossa e' stata chiesta
 *                            (state.partita): chi la chiede con un timer la
 *                            passa, perche' intanto ne puo' partire un'altra
 * @returns {Promise<void>}
 */
export async function makeAiMove(partita = state.partita) {
    if (state.matchEnded || chess.game_over()) return;
    // Un timer della partita di prima non muove nella partita nuova
    // (revisione 4.12.2026)
    if (partita !== state.partita) return;
    /*
     * Il computer muove solo i suoi pezzi, e solo contro chi gioca con lui:
     * un timer partito prima di un cambio (allenatore spento, partita nuova,
     * mossa annullata) non deve mai muovere per chi gioca (revisione 4.12.2026).
     */
    const controIlComputer = state.gameMode === 'ai' || state.gameMode === 'world-challenger';
    if (!controIlComputer || chess.turn() === state.playerColor) return;

    const fen = chess.fen();
    const level = LEVELS[state.aiDifficulty] ? state.aiDifficulty : 2;

    /*
     * Ogni richiesta ha il suo numero. Se nel frattempo ne parte
     * un'altra (nuova partita, mossa annullata), la risposta vecchia
     * arriva fuori tempo massimo e va buttata: non si blocca la nuova.
     */
    const token = ++lastRequestToken;
    state.aiThinking = true;
    // La posizione su cui pensa: una ricerca vecchia non conta (ui/allenatore.js)
    state.aiThinkingFen = fen;

    const gia = anticipo;
    anticipo = null;

    let move = null;
    try {
        move = await (gia && gia.fen === fen && gia.level === level && gia.partita === partita
            ? gia.ricerca
            : cercaLaMossa(fen, level));
    } catch (err) {
        console.error('Errore nella ricerca della mossa:', err);
    } finally {
        if (token === lastRequestToken) {
            state.aiThinking = false;
            state.aiThinkingFen = null;
        }
    }

    if (token !== lastRequestToken || !move) return;

    /*
     * Mentre l'AI pensava la partita puo' essere cambiata: nuova partita,
     * mossa annullata, abbandono. La mossa vale solo se la posizione e'
     * ancora quella su cui e' stata calcolata.
     */
    if (state.matchEnded || chess.fen() !== fen) return;

    /*
     * Anche dopo la ricerca il computer muove solo i suoi pezzi, e solo
     * nella partita in cui ha pensato. Mentre pensava, puo' essere partita
     * una partita nuova dalla stessa posizione, anche in due; oppure, dopo
     * «Riprendi la partita», l'allenatore si e' fermato di nuovo su un
     * errore e aspetta la scelta (revisione 4.12.2026).
     */
    const ancoraControIlComputer = state.gameMode === 'ai' || state.gameMode === 'world-challenger';
    if (!ancoraControIlComputer || chess.turn() === state.playerColor) return;
    if (state.allenatoreAttende || state.partita !== partita) return;

    executeMove(move.from, move.to, move.promotion || 'q');
}

export { chooseMove, LEVELS };

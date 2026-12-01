/**
 * MODALITA' DI GIOCO
 *
 * Avvio di una nuova partita contro il computer o in due sullo stesso
 * dispositivo, e ripresa di quella lasciata a meta'. Le partite con una
 * persona lontana nascono in online/firestore.js.
 *
 * Il livello e il colore non si leggono piu' da menu a tendina: li
 * sceglie il menu (ui/schermi.js) e arrivano in state.aiDifficulty e
 * state.aiColorChoice.
 */

import { chess, state } from '../core/state.js';
import { showToast, getStoredNickname } from '../core/utils.js';
import { renderBoard } from '../ui/board.js';
import { makeAiMove } from '../engine/ai.js';
import { updatePlayerCardsUI, startMatchTimers, renderTimersUI, syncTimeControlSelects } from '../ui/panels.js';
import { timeControlById } from '../config/app.config.js';
import { cleanupActiveOnlineMatch } from '../online/firestore.js';
import { readSavedMatch, replayMoves, clearSavedMatch } from '../core/persistence.js';
import { exitReview } from '../ui/review.js';
import { orientationForLocalTurn } from './autoflip.js';

/** I tre livelli del computer, come li legge chi gioca. */
export const LEVEL_NAMES = Object.freeze({ 1: 'Facile', 2: 'Medio', 3: 'Difficile' });

/** Il livello come numero valido: 1, 2 o 3 (2 se arriva altro). */
export function livelloValido(valore) {
    const n = Number(valore);
    return n === 1 || n === 2 || n === 3 ? n : 2;
}

/** Il nome di chi gioca su questo schermo: «Tu», o il nome scelto. */
function etichettaTu() {
    const nome = getStoredNickname();
    return nome ? `${nome} (Tu)` : 'Tu';
}

function etichettaComputer(livello) {
    return `Computer · ${LEVEL_NAMES[livello] || LEVEL_NAMES[2]}`;
}

/** Tutto pulito per una partita nuova sullo stesso dispositivo. */
function nuovaScacchiera(gameMode) {
    cleanupActiveOnlineMatch();
    clearSavedMatch();
    state.gameMode = gameMode;
    state.matchEnded = false;
    exitReview();
    chess.reset();
    state.selectedSquare = null;
    state.legalMovesForSelected = [];
    state.lastMoveSquares = { from: null, to: null };
}

/** Se tocca al computer, muove. Lo chiama chi chiude il foglio del sostegno. */
export function faiMuovereIlComputerSeTocca(ritardo = 350) {
    const controIlComputer = state.gameMode === 'ai' || state.gameMode === 'world-challenger';
    if (!controIlComputer || state.matchEnded) return;
    if (chess.turn() === state.playerColor) return;
    setTimeout(() => makeAiMove(), ritardo);
}

/**
 * Partita nuova contro il computer.
 *
 * @param {object} [opzioni]
 * @param {boolean} [opzioni.aspetta]  se il computer ha il Bianco non muove
 *        subito: aspetta faiMuovereIlComputerSeTocca() (il foglio del
 *        sostegno e' ancora aperto e il suo orologio non deve correre)
 */
export function startNewAiGame({ aspetta = false } = {}) {
    nuovaScacchiera('ai');

    state.aiDifficulty = livelloValido(state.aiDifficulty);
    const colore = state.aiColorChoice;
    if (colore === 'random') state.playerColor = Math.random() < 0.5 ? 'w' : 'b';
    else state.playerColor = colore === 'b' ? 'b' : 'w';
    state.boardOrientation = state.playerColor;

    const computer = etichettaComputer(state.aiDifficulty);
    if (state.playerColor === 'w') updatePlayerCardsUI(etichettaTu(), computer);
    else updatePlayerCardsUI(computer, etichettaTu());

    document.getElementById('gameModePill').textContent = `Contro il computer · ${LEVEL_NAMES[state.aiDifficulty]}`;
    startMatchTimers();
    renderBoard();

    if (!aspetta) faiMuovereIlComputerSeTocca(500);
}

/** Partita nuova in due sullo stesso dispositivo. */
export function startNewLocalGame() {
    nuovaScacchiera('local');
    state.playerColor = 'w';
    state.boardOrientation = 'w';

    // Il colore lo dice gia' l'etichetta sotto il nome: qui basta chi e'
    updatePlayerCardsUI('Giocatore 1', 'Giocatore 2');
    document.getElementById('gameModePill').textContent = 'In due';
    startMatchTimers();
    renderBoard();
}

/**
 * Riprende la partita lasciata a meta' (contro il computer o in due).
 *
 * @returns {boolean} false se non c'era niente da riprendere, o se il
 *                    salvataggio non tornava.
 */
export function resumeSavedMatch() {
    const snapshot = readSavedMatch();
    if (!snapshot) return false;

    if (!replayMoves(snapshot)) {
        clearSavedMatch();
        return false;
    }

    cleanupActiveOnlineMatch();

    /*
     * Le partite contro gli «sfidanti internazionali» (tolti il 1.12.2026)
     * erano partite contro il computer con un nome: si riprendono come tali.
     */
    state.gameMode = snapshot.gameMode === 'local' ? 'local' : 'ai';
    state.matchEnded = false;
    state.playerColor = snapshot.playerColor === 'b' ? 'b' : 'w';
    state.boardOrientation = snapshot.boardOrientation || state.playerColor;
    state.aiDifficulty = livelloValido(snapshot.aiDifficulty);
    // Il tempo di gioco fa parte della partita: ripartire con un altro
    // cambierebbe le regole a meta'.
    state.timeControlId = timeControlById(snapshot.timeControlId).id;
    syncTimeControlSelects();
    state.selectedSquare = null;
    state.legalMovesForSelected = [];

    const history = chess.history({ verbose: true });
    const last = history[history.length - 1];
    state.lastMoveSquares = last ? { from: last.from, to: last.to } : { from: null, to: null };

    if (state.gameMode === 'local') {
        /*
         * In due la scacchiera guarda chi deve muovere, se la spunta e'
         * accesa. Il lato salvato e' quello di chi aveva appena mosso: la
         * partita si salva prima che la scacchiera si giri.
         */
        const versoChiMuove = orientationForLocalTurn({
            gameMode: 'local',
            autoFlip: state.localAutoFlip,
            turn: chess.turn(),
            matchEnded: false
        });
        if (versoChiMuove) state.boardOrientation = versoChiMuove;

        updatePlayerCardsUI('Giocatore 1', 'Giocatore 2');
        document.getElementById('gameModePill').textContent = 'In due';
    } else {
        const computer = etichettaComputer(state.aiDifficulty);
        if (state.playerColor === 'w') updatePlayerCardsUI(etichettaTu(), computer);
        else updatePlayerCardsUI(computer, etichettaTu());
        document.getElementById('gameModePill').textContent = `Contro il computer · ${LEVEL_NAMES[state.aiDifficulty]}`;
    }

    startMatchTimers();

    // Gli orologi ripartono dai secondi salvati, non da capo
    if (Number.isFinite(snapshot.whiteTimeSeconds)) state.whiteTimeSeconds = snapshot.whiteTimeSeconds;
    if (Number.isFinite(snapshot.blackTimeSeconds)) state.blackTimeSeconds = snapshot.blackTimeSeconds;
    renderTimersUI();

    renderBoard();
    showToast('Partita ripresa da dove l\'avevi lasciata', 'gold');

    // Se tocca al computer, muove lui
    faiMuovereIlComputerSeTocca(600);
    return true;
}

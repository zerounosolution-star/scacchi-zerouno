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
import { makeAiMove, pensaIntanto } from '../engine/ai.js';
import { updatePlayerCardsUI, startMatchTimers, renderTimersUI, syncTimeControlSelects } from '../ui/panels.js';
import { timeControlById } from '../config/app.config.js';
import { cleanupActiveOnlineMatch } from '../online/firestore.js';
import { readSavedMatch, replayMoves, clearSavedMatch } from '../core/persistence.js';
import { checkAndHandleGameOver } from '../ui/gameover.js';
import { exitReview } from '../ui/review.js';
import { apriMessaggi } from '../ui/messaggi.js';
import { orientationForLocalTurn } from './autoflip.js';
import { postaDelComputer } from './risposte.js';
import { traduci } from '../lingue/lingua.js';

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
    return nome ? traduci('{nome} (Tu)', { nome }) : traduci('Tu');
}

const nomeLivello = (livello) => traduci(LEVEL_NAMES[livello] || LEVEL_NAMES[2]);

function etichettaComputer(livello) {
    return `${traduci('Computer')} · ${nomeLivello(livello)}`;
}

/** La scritta della modalita' contro il computer, con l'allenatore se c'e'. */
function pillComputer() {
    return `${traduci(state.allenatore ? 'Con l\'allenatore' : 'Contro il computer')} · ${nomeLivello(state.aiDifficulty)}`;
}

/** La scritta della partita in due. */
function pillInDue() {
    return traduci(state.facciaAFaccia ? 'In due · uno di fronte all\'altro' : 'In due');
}

/**
 * Riscrive la scritta della modalita' della partita in corso. Serve quando
 * l'allenatore si accende o si spegne a partita iniziata: la scritta deve
 * dire «Contro il computer» appena e' spento (Revisore, 4.12.2026).
 */
export function aggiornaScrittaModo() {
    const scritta = document.getElementById('gameModePill');
    if (!scritta) return;
    if (state.gameMode === 'local') scritta.textContent = pillInDue();
    else if (state.gameMode === 'ai' || state.gameMode === 'world-challenger') scritta.textContent = pillComputer();
}

/** Tutto pulito per una partita nuova sullo stesso dispositivo. */
function nuovaScacchiera(gameMode) {
    cleanupActiveOnlineMatch();
    clearSavedMatch();
    state.gameMode = gameMode;
    // Una partita nuova: le mosse del computer chieste prima non valgono piu'
    state.partita++;
    state.matchEnded = false;
    exitReview();
    chess.reset();
    state.selectedSquare = null;
    state.legalMovesForSelected = [];
    state.lastMoveSquares = { from: null, to: null };
    state.allenatoreAttende = false;
    state.segniAllenatore = { aiuto: [], pericolo: [] };
}

/** Sul telefono si scrive anche al computer, e lui risponde (24.12.2026). La conversazione di prima l'ha gia' chiusa cleanupActiveOnlineMatch(). */
function siParlaColComputer() {
    apriMessaggi({ nome: 'Computer', posta: postaDelComputer(() => !state.matchEnded && chess.turn() !== state.playerColor), computer: true });
}

/** Se tocca al computer, muove. Lo chiama chi chiude il foglio del sostegno. */
export function faiMuovereIlComputerSeTocca(ritardo = 350) {
    const controIlComputer = state.gameMode === 'ai' || state.gameMode === 'world-challenger';
    if (!controIlComputer || state.matchEnded) return;
    if (chess.turn() === state.playerColor) return;
    pensaIntanto();
    const partita = state.partita;
    setTimeout(() => makeAiMove(partita), ritardo);
}

/**
 * Partita nuova contro il computer.
 *
 * @param {object} [opzioni]
 * @param {boolean} [opzioni.aspetta]  se il computer ha il Bianco non muove
 *        subito: aspetta faiMuovereIlComputerSeTocca() (il foglio del
 *        sostegno e' ancora aperto e il suo orologio non deve correre)
 * @param {boolean} [opzioni.allenatore]     con i consigli dell'allenatore
 * @param {boolean} [opzioni.senzaOrologio]  senza tempo (le partite per imparare)
 */
export function startNewAiGame({ aspetta = false, allenatore = false, senzaOrologio = false } = {}) {
    nuovaScacchiera('ai');
    state.allenatore = Boolean(allenatore);
    state.senzaOrologio = Boolean(senzaOrologio);

    state.aiDifficulty = livelloValido(state.aiDifficulty);
    const colore = state.aiColorChoice;
    if (colore === 'random') state.playerColor = Math.random() < 0.5 ? 'w' : 'b';
    else state.playerColor = colore === 'b' ? 'b' : 'w';
    state.boardOrientation = state.playerColor;

    const computer = etichettaComputer(state.aiDifficulty);
    if (state.playerColor === 'w') updatePlayerCardsUI(etichettaTu(), computer);
    else updatePlayerCardsUI(computer, etichettaTu());

    document.getElementById('gameModePill').textContent = pillComputer();
    siParlaColComputer();
    startMatchTimers();
    renderBoard();

    if (!aspetta) faiMuovereIlComputerSeTocca(500);
}

/**
 * Partita nuova in due sullo stesso dispositivo.
 *
 * @param {object} [opzioni]
 * @param {boolean} [opzioni.faccia]  uno di fronte all'altro: il telefono
 *        sta fermo, i pezzi di chi siede in alto sono girati verso di lui.
 *        Senza, seduti vicini: la scacchiera si gira verso chi deve muovere.
 */
export function startNewLocalGame({ faccia = false } = {}) {
    nuovaScacchiera('local');
    state.facciaAFaccia = Boolean(faccia);
    state.localAutoFlip = !state.facciaAFaccia;
    state.playerColor = 'w';
    state.boardOrientation = 'w';

    // Il colore lo dice gia' l'etichetta sotto il nome: qui basta chi e'
    updatePlayerCardsUI(traduci('Giocatore 1'), traduci('Giocatore 2'));
    document.getElementById('gameModePill').textContent = pillInDue();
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
    // Anche la ripresa conta come partita nuova per le mosse chieste prima
    state.partita++;
    state.matchEnded = false;
    state.allenatoreAttende = false;
    state.segniAllenatore = { aiuto: [], pericolo: [] };
    // Le partite salvate prima del 4.12.2026 non hanno questi tre campi
    state.facciaAFaccia = state.gameMode === 'local' && snapshot.facciaAFaccia === true;
    // Prima c'era la spunta «La scacchiera si gira da sola»: chi l'aveva
    // spenta teneva il telefono fermo, e la sua partita resta ferma
    if (state.gameMode === 'local' && snapshot.facciaAFaccia === undefined && vecchiaSpuntaSpenta()) {
        state.facciaAFaccia = true;
    }
    state.localAutoFlip = !state.facciaAFaccia;
    state.allenatore = state.gameMode === 'ai' && snapshot.allenatore === true;
    state.senzaOrologio = state.gameMode === 'ai' && snapshot.senzaOrologio === true;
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

        updatePlayerCardsUI(traduci('Giocatore 1'), traduci('Giocatore 2'));
        document.getElementById('gameModePill').textContent = pillInDue();
    } else {
        const computer = etichettaComputer(state.aiDifficulty);
        if (state.playerColor === 'w') updatePlayerCardsUI(etichettaTu(), computer);
        else updatePlayerCardsUI(computer, etichettaTu());
        document.getElementById('gameModePill').textContent = pillComputer();
        siParlaColComputer();
    }

    startMatchTimers();

    // Gli orologi ripartono dai secondi salvati, non da capo
    if (Number.isFinite(snapshot.whiteTimeSeconds)) state.whiteTimeSeconds = snapshot.whiteTimeSeconds;
    if (Number.isFinite(snapshot.blackTimeSeconds)) state.blackTimeSeconds = snapshot.blackTimeSeconds;
    renderTimersUI();

    renderBoard();
    // Una partita salvata prima di una regola nuova puo' essere gia' finita
    // (dal 4.12.2026 i soli alfieri sullo stesso colore sono patta): si chiude
    // subito, invece di aspettare una mossa che il computer non fara' mai
    if (checkAndHandleGameOver()) return true;
    showToast('Partita ripresa da dove l\'avevi lasciata', 'gold');

    // Se tocca al computer, muove lui. Con l'allenatore decide l'allenatore
    // (avviaAllenatore con la ripresa): se l'ultima mossa era un errore, il
    // computer aspetta di nuovo «Riprova» o «Gioca così».
    if (!state.allenatore) faiMuovereIlComputerSeTocca(600);
    return true;
}

/** La vecchia spunta «La scacchiera si gira da sola» (tolta il 4.12.2026) era spenta? */
function vecchiaSpuntaSpenta() {
    try {
        return localStorage.getItem('zerouno_gira_da_sola') === '0';
    } catch {
        return false;
    }
}

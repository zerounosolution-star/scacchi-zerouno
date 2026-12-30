/**
 * COSTRUZIONE E DISEGNO DELLA SCACCHIERA
 *
 * Le 64 caselle si creano una volta sola (initPersistentBoardDOM) e
 * poi si aggiornano soltanto i contenuti (renderBoard).
 */

import { FILES, RANKS } from '../engine/chess-engine.js';
import { PIECE_SVGS } from '../data/pieces.js';
import { chess, squareElementsMap, dragState, state } from '../core/state.js';
import { canHumanControlCurrentTurn } from '../core/utils.js';
import { setupDesktopMouseAndTouchHandlers } from './input.js';
import { setupKeyboardPlay } from './keyboard.js';
import { updateStatusAndHistoryUI, updateCapturedMaterialUI } from './panels.js';
import { traduci } from '../lingue/lingua.js';

export function initPersistentBoardDOM() {
    const boardEl = document.getElementById('chessboard');
    boardEl.innerHTML = '';
    squareElementsMap.clear();

    for (let visualRow = 0; visualRow < 8; visualRow++) {
        for (let visualCol = 0; visualCol < 8; visualCol++) {
            const sqDiv = document.createElement('div');
            sqDiv.className = 'square';
            sqDiv.dataset.vrow = visualRow;
            sqDiv.dataset.vcol = visualCol;

            // Accessibilita': ogni casella e' una cella raggiungibile da
            // tastiera e annunciata dai lettori di schermo. Una sola
            // casella per volta entra nel giro di Tab (roving tabindex).
            sqDiv.setAttribute('role', 'gridcell');
            sqDiv.tabIndex = -1;

            sqDiv.innerHTML = `
                <span class="coord-rank"></span>
                <span class="coord-file"></span>
                <div class="piece-layer"></div>
                <div class="move-dot"></div>
                <div class="capture-ring"></div>
            `;

            boardEl.appendChild(sqDiv);
            squareElementsMap.set(`${visualRow}-${visualCol}`, sqDiv);
        }
    }

    boardEl.setAttribute('role', 'grid');
    boardEl.setAttribute('aria-label', traduci('Scacchiera. Usa le frecce per spostarti, Invio per selezionare e muovere.'));

    setupDesktopMouseAndTouchHandlers();
    setupKeyboardPlay();
}

/** Nomi dei pezzi per i lettori di schermo. */
const PIECE_NAMES = {
    w: { p: 'pedone bianco', n: 'cavallo bianco', b: 'alfiere bianco', r: 'torre bianca', q: 'donna bianca', k: 're bianco' },
    b: { p: 'pedone nero', n: 'cavallo nero', b: 'alfiere nero', r: 'torre nera', q: 'donna nera', k: 're nero' }
};

/**
 * Descrizione parlata di una casella, per esempio
 * "e4, pedone bianco" oppure "d5, vuota, mossa possibile".
 */
function describeSquare(squareName, piece, isLegalTarget) {
    const parts = [squareName.toUpperCase()];

    if (piece) {
        parts.push(traduci(PIECE_NAMES[piece.color][piece.type]));
    } else {
        parts.push(traduci('vuota'));
    }

    if (isLegalTarget) parts.push(traduci(piece ? 'cattura possibile' : 'mossa possibile'));

    return parts.join(', ');
}

/**
 * Con la scacchiera in 3D la casa sotto il dito non si calcola piu' con la griglia: la
 * prospettiva la cambia. La dice la scena (src/tre/avvio.js, 22.12.2026).
 *
 * @type {null | ((x: number, y: number) => ?string)}
 */
let occhio = null;
export function setOcchio(fn) { occhio = typeof fn === 'function' ? fn : null; }
/** Vero quando la casa sotto il dito la dice la scena in 3D. */
export function conOcchio() { return Boolean(occhio); }

/* Calcola la casella (es. 'e4') direttamente dalle coordinate geometriche (clientX, clientY) */
export function getSquareFromClientCoords(clientX, clientY) {
    if (occhio) return occhio(clientX, clientY);
    const boardEl = document.getElementById('chessboard');
    if (!boardEl) return null;
    const rect = boardEl.getBoundingClientRect();
    if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
    ) {
        return null;
    }

    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    const vCol = Math.min(7, Math.max(0, Math.floor((relX / rect.width) * 8)));
    const vRow = Math.min(7, Math.max(0, Math.floor((relY / rect.height) * 8)));

    const isFlipped = state.boardOrientation === 'b';
    const displayRanks = isFlipped ? [...RANKS].reverse() : RANKS;
    const displayFiles = isFlipped ? [...FILES].reverse() : FILES;

    return `${displayFiles[vCol]}${displayRanks[vRow]}`;
}

/**
 * La scelta fra Donna, Torre, Alfiere e Cavallo vale solo per la posizione in
 * cui si e' aperta. Se intanto la partita finisce, ne comincia un'altra, si
 * annulla una mossa o si torna al menu, la domanda se ne va: restava aperta
 * sopra il menu e sopra la partita nuova (23.12.2026).
 */
export function chiudiSceltaVecchia() {
    const scelta = state.pendingPromotionMove;
    if (!scelta || (scelta.fen === chess.fen() && state.vista !== 'menu' && !state.matchEnded)) return;
    state.pendingPromotionMove = null;
    document.getElementById('promotionOverlay').classList.add('hidden');
}

export function renderBoard() {
    chiudiSceltaVecchia();
    /*
     * Mentre si rivede una mossa passata la scacchiera legge il motore
     * della revisione. La partita vera continua per conto suo: gli
     * orologi scorrono e l'AI puo' muovere.
     */
    const review = state.review;
    const source = review ? review.game : chess;

    const boardState = source.board();
    const isFlipped = state.boardOrientation === 'b';
    const displayRanks = isFlipped ? [...RANKS].reverse() : RANKS;
    const displayFiles = isFlipped ? [...FILES].reverse() : FILES;

    const inCheck = source.in_check();
    const turnColor = source.turn();
    const humanCanMove = !review && canHumanControlCurrentTurn();
    const selectedSquare = review ? null : state.selectedSquare;
    const legalMoves = review ? [] : state.legalMovesForSelected;
    const lastFrom = review ? review.from : state.lastMoveSquares.from;
    const lastTo = review ? review.to : state.lastMoveSquares.to;

    /*
     * Uno di fronte all'altro (4.12.2026): i pezzi di chi siede in alto
     * sono girati verso di lui. Chi siede in alto ha il colore che non sta
     * in basso: vale anche dopo «Gira».
     */
    const capovolti = state.gameMode === 'local' && state.facciaAFaccia;

    // Le case indicate dall'allenatore: solo nella partita vera, contro il computer
    const controIlComputer = state.gameMode === 'ai' || state.gameMode === 'world-challenger';
    const segni = !review && state.allenatore && controIlComputer ? state.segniAllenatore : null;
    const aiuto = segni ? segni.aiuto : [];
    const pericolo = segni ? segni.pericolo : [];

    for (let vRow = 0; vRow < 8; vRow++) {
        for (let vCol = 0; vCol < 8; vCol++) {
            const sqDiv = squareElementsMap.get(`${vRow}-${vCol}`);
            if (!sqDiv) continue;

            const rankChar = displayRanks[vRow];
            const fileChar = displayFiles[vCol];
            const squareName = `${fileChar}${rankChar}`;
            sqDiv.dataset.square = squareName;

            const boardRow = 8 - parseInt(rankChar, 10);
            const boardCol = FILES.indexOf(fileChar);
            const piece = boardState[boardRow][boardCol];

            const isLight = (boardRow + boardCol) % 2 === 0;

            // Costruisci le classi senza mai distruggere il nodo DOM
            const classList = ['square', isLight ? 'light' : 'dark'];

            if (selectedSquare === squareName) {
                classList.push('selected');
            } else if (lastFrom === squareName || lastTo === squareName) {
                classList.push('last-move');
            }

            if (inCheck && piece && piece.type === 'k' && piece.color === turnColor) {
                classList.push('in-check');
            }

            if (humanCanMove && piece && piece.color === turnColor) {
                classList.push('playable-piece');
            }

            if (dragState.isDraggingVisual && dragState.sourceSq === squareName) {
                classList.push('dragging-source');
            }

            if (dragState.isDraggingVisual && dragState.hoveredSq === squareName) {
                classList.push('drag-hover');
            }

            const legalMove = legalMoves.find(m => m.to === squareName);
            if (legalMove) {
                if (piece || legalMove.flags === 'e') {
                    classList.push('valid-capture');
                } else {
                    classList.push('valid-move');
                }
            }

            if (aiuto.includes(squareName)) classList.push('segno-aiuto');
            if (pericolo.includes(squareName)) classList.push('segno-pericolo');

            // Il fuoco della tastiera non si perde quando la scacchiera si ridisegna
            if (sqDiv.classList.contains('keyboard-focus')) classList.push('keyboard-focus');

            sqDiv.className = classList.join(' ');

            sqDiv.setAttribute('aria-label', describeSquare(squareName, piece, Boolean(legalMove)));
            sqDiv.setAttribute('aria-selected', selectedSquare === squareName ? 'true' : 'false');

            // Aggiorna coordinate solo sui bordi
            const rankSpan = sqDiv.querySelector('.coord-rank');
            const fileSpan = sqDiv.querySelector('.coord-file');
            rankSpan.textContent = vCol === 0 ? rankChar : '';
            fileSpan.textContent = vRow === 7 ? fileChar : '';

            // Aggiorna SVG pezzo solo se cambiato
            const pieceLayer = sqDiv.querySelector('.piece-layer');
            const newPieceKey = piece ? `${piece.color}${piece.type.toUpperCase()}` : '';
            if (pieceLayer.dataset.pieceKey !== newPieceKey) {
                pieceLayer.dataset.pieceKey = newPieceKey;
                pieceLayer.innerHTML = newPieceKey ? (PIECE_SVGS[newPieceKey] || '') : '';
            }
            const capovolto = capovolti && piece && piece.color !== state.boardOrientation ? '1' : '';
            if (pieceLayer.dataset.capovolto !== capovolto) pieceLayer.dataset.capovolto = capovolto;
        }
    }

    updateStatusAndHistoryUI();
    updateCapturedMaterialUI();
}

/**
 * Dopo aver scelto come giocare, la scacchiera torna in vista.
 *
 * Sul telefono la sala sta sotto la scacchiera: senza questo, chi avvia
 * una partita resta a guardare il bottone appena premuto. Dove il tavolo
 * e' gia' in vista (schermi larghi) non succede niente.
 */
export function scrollBoardIntoView() {
    const tavolo = document.querySelector('.zu-tavolo');
    if (tavolo === null) return;
    if (tavolo.getBoundingClientRect().top >= 0) return;

    const calmo = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    window.scrollTo({ top: 0, behavior: calmo ? 'auto' : 'smooth' });
}

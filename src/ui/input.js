/**
 * INTERAZIONE: CLICK, TRASCINAMENTO E TOCCO
 *
 * Gestisce la selezione dei pezzi, il drag & drop con il mouse su
 * desktop, il tocco su mobile, la finestra di promozione e
 * l'esecuzione effettiva di una mossa.
 */

import { PIECE_SVGS } from '../data/pieces.js';
import { chess, dragState, state } from '../core/state.js';
import { playChessSound } from '../core/sound.js';
import { showToast, canHumanControlCurrentTurn } from '../core/utils.js';
import { conOcchio, getSquareFromClientCoords, renderBoard } from './board.js';
import { applyClockIncrement } from './panels.js';
import { makeAiMove, pensaIntanto } from '../engine/ai.js';
import { saveMatch } from '../core/persistence.js';
import { checkAndHandleGameOver } from './gameover.js';
import { syncOnlineMove } from '../online/firestore.js';
import { scheduleLocalAutoFlip } from './orientation.js';
import { chiudiSponsor, sponsorAperto } from './cartello.js';
import { traduci } from '../lingue/lingua.js';

/**
 * Uno di fronte all'altro: il pezzo in mano, e la scelta della
 * promozione, si girano verso chi siede in alto (4.12.2026).
 */
function capovoltoPer(colore) {
    return state.gameMode === 'local' && state.facciaAFaccia && colore !== state.boardOrientation ? '1' : '';
}

/**
 * Chi guarda le mosse della partita contro il computer: l'allenatore.
 *
 * Si chiama dopo ogni mossa giocata (non dopo la fine della partita),
 * con la mossa e la posizione di prima. Se restituisce true, la mossa
 * del computer la fa partire lui: l'allenatore vuole prima dire la sua
 * sulla mossa appena giocata, e se e' un errore lasciar riprovare.
 *
 * @type {null | ((mossa: object, fenPrima: string) => boolean)}
 */
let osservatoreMosse = null;

/** Lo registra ui/allenatore.js. */
export function setOsservatoreMosse(fn) {
    osservatoreMosse = typeof fn === 'function' ? fn : null;
}

/** Quello che sta sopra la scena e ha un tocco suo: li' non si muovono i pezzi. */
const COMANDI_SOPRA = 'button, a, input, select, label, .zu-menu, .zu-partita, .zu-piede, #promotionOverlay, #matchmakingOverlay, #cartelloDentro';

/**
 * Il tocco e' per la scacchiera?
 *
 * In 3D la scena e' piu' grande della griglia piatta che riceve i tocchi: i
 * pezzi dell'ultima fila si vedono sotto la riga col nome e l'orologio, e da
 * vicino anche fuori dal riquadro. Li' il clic si perdeva (titolare,
 * 22.12.2026: «perche' non mi lascia prendere la torre»). Dove un pezzo si
 * vede, si prende.
 */
function perLaScacchiera(e, boardEl) {
    if (boardEl.contains(e.target)) return true;
    if (!conOcchio() || state.vista === 'menu' || state.matchEnded) return false;
    return !e.target.closest(COMANDI_SOPRA);
}

export function setupDesktopMouseAndTouchHandlers() {
    const boardEl = document.getElementById('chessboard');
    const stanza = boardEl.closest('.zu-app') || boardEl;
    const floatingEl = document.getElementById('floatingDragPiece');

    // MOUSE DOWN SU DESKTOP
    stanza.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return; // Solo tasto sinistro del mouse
        if (!perLaScacchiera(e, boardEl)) return;

        const sq = getSquareFromClientCoords(e.clientX, e.clientY);
        if (sq || boardEl.contains(e.target)) e.preventDefault(); // Impedisce selezione testo o drag nativo del browser
        if (!sq) return;

        handlePointerDownOnSquare(sq, e.clientX, e.clientY);
    });

    // MOUSE MOVE GLOBALE (per Drag & Drop fluido)
    window.addEventListener('mousemove', (e) => {
        if (!dragState.active) return;

        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        const dist = Math.hypot(dx, dy);

        if (!dragState.isDraggingVisual && dist > 4) {
            dragState.isDraggingVisual = true;
            floatingEl.innerHTML = PIECE_SVGS[dragState.pieceKey] || '';
            floatingEl.dataset.capovolto = capovoltoPer(dragState.pieceKey[0]);
            floatingEl.style.display = 'block';
            renderBoard();
        }

        if (dragState.isDraggingVisual) {
            floatingEl.style.left = `${e.clientX}px`;
            floatingEl.style.top = `${e.clientY}px`;

            const overSq = getSquareFromClientCoords(e.clientX, e.clientY);
            if (overSq !== dragState.hoveredSq) {
                dragState.hoveredSq = overSq;
                renderBoard();
            }
        }
    });

    // MOUSE UP GLOBALE (completa il Drag & Drop o mantiene la selezione per il Click-to-Move)
    window.addEventListener('mouseup', (e) => {
        if (!dragState.active) return;

        const targetSq = getSquareFromClientCoords(e.clientX, e.clientY);
        const wasDragging = dragState.isDraggingVisual;
        const sourceSq = dragState.sourceSq;

        // Reset stato drag visivo
        dragState.active = false;
        dragState.isDraggingVisual = false;
        dragState.sourceSq = null;
        dragState.pieceKey = null;
        dragState.hoveredSq = null;
        floatingEl.style.display = 'none';
        floatingEl.innerHTML = '';

        if (wasDragging && targetSq && targetSq !== sourceSq) {
            const moveCandidate = state.legalMovesForSelected.find(m => m.to === targetSq);
            if (moveCandidate) {
                triggerMoveOrPromotion(sourceSq, targetSq, moveCandidate);
                return;
            }
        }

        renderBoard();
    });

    // SUPPORTO TOUCH PER TABLET & MOBILE
    stanza.addEventListener('touchstart', (e) => {
        if (!e.touches || e.touches.length === 0 || !perLaScacchiera(e, boardEl)) return;
        const touch = e.touches[0];
        const sq = getSquareFromClientCoords(touch.clientX, touch.clientY);
        if (!sq) return;
        e.preventDefault();
        handlePointerDownOnSquare(sq, touch.clientX, touch.clientY);
    }, { passive: false });

    stanza.addEventListener('touchmove', (e) => {
        if (!dragState.active || !e.touches || e.touches.length === 0) return;
        const touch = e.touches[0];
        const dx = touch.clientX - dragState.startX;
        const dy = touch.clientY - dragState.startY;
        if (!dragState.isDraggingVisual && Math.hypot(dx, dy) > 6) {
            dragState.isDraggingVisual = true;
            floatingEl.innerHTML = PIECE_SVGS[dragState.pieceKey] || '';
            floatingEl.dataset.capovolto = capovoltoPer(dragState.pieceKey[0]);
            floatingEl.style.display = 'block';
        }
        if (dragState.isDraggingVisual) {
            floatingEl.style.left = `${touch.clientX}px`;
            floatingEl.style.top = `${touch.clientY}px`;
            const overSq = getSquareFromClientCoords(touch.clientX, touch.clientY);
            if (overSq !== dragState.hoveredSq) {
                dragState.hoveredSq = overSq;
                renderBoard();
            }
        }
    }, { passive: true });

    stanza.addEventListener('touchend', (e) => {
        if (!dragState.active) return;
        const touch = e.changedTouches && e.changedTouches[0];
        const targetSq = touch ? getSquareFromClientCoords(touch.clientX, touch.clientY) : null;
        const wasDragging = dragState.isDraggingVisual;
        const sourceSq = dragState.sourceSq;

        dragState.active = false;
        dragState.isDraggingVisual = false;
        dragState.sourceSq = null;
        dragState.pieceKey = null;
        dragState.hoveredSq = null;
        floatingEl.style.display = 'none';
        floatingEl.innerHTML = '';

        if (wasDragging && targetSq && targetSq !== sourceSq) {
            const moveCandidate = state.legalMovesForSelected.find(m => m.to === targetSq);
            if (moveCandidate) {
                triggerMoveOrPromotion(sourceSq, targetSq, moveCandidate);
                return;
            }
        }
        renderBoard();
    });
}

/**
 * Il pezzo toccato non ha nessuna mossa: si dice perche'. Prima non succedeva
 * niente, e sotto scacco sembrava un guasto (titolare, 22.12.2026: «tocca a
 * me ma non muove nulla»).
 */
function spiegaPercheFermo(pezzo) {
    if (state.legalMovesForSelected.length) return;
    if (!chess.in_check()) showToast('Questo pezzo adesso non può muoversi.');
    else if (pezzo === 'k') showToast('Il tuo re è sotto scacco e non può spostarsi. Muovi un altro pezzo.');
    else showToast('Il tuo re è sotto scacco: questo pezzo non può aiutarlo. Muovine un altro.');
}

export function handlePointerDownOnSquare(squareName, clientX, clientY) {
    // Nel menu risponde gia' ui/schermi.js, che dice di scegliere come giocare: un avviso solo
    if (state.vista === 'menu') return;

    // Il cartello dello sponsor: per tre secondi si legge. Poi chi tocca la scacchiera lo toglie, e gioca
    const cartello = sponsorAperto();
    if (!chiudiSponsor()) return;

    if (state.review) {
        showToast('Stai rivedendo una mossa precedente. Torna alla partita per muovere.');
        return;
    }

    if (state.matchEnded) {
        showToast("La partita è conclusa. Clicca 'Nuova Partita' per giocare ancora.");
        return;
    }

    if (state.allenatoreAttende && (state.gameMode === 'ai' || state.gameMode === 'world-challenger')) {
        showToast('Prima scegli: «Riprova» o «Gioca così».');
        return;
    }

    if (!canHumanControlCurrentTurn()) {
        // Col Nero chi tocca per togliere il cartello non voleva muovere
        if (!cartello) showToast("Attendi la mossa dell'avversario...");
        return;
    }

    const currentTurn = chess.turn();

    // 1. Se c'è già un pezzo selezionato e l'utente clicca su una casella di destinazione valida -> Muovi subito!
    if (state.selectedSquare) {
        const targetMove = state.legalMovesForSelected.find(m => m.to === squareName);
        if (targetMove) {
            triggerMoveOrPromotion(state.selectedSquare, squareName, targetMove);
            return;
        }
    }

    // 2. Se l'utente clicca su un proprio pezzo -> Selezionalo, mostra le mosse valide e prepara eventuale Drag & Drop
    const pieceOnSquare = chess.get(squareName);
    if (pieceOnSquare && pieceOnSquare.color === currentTurn) {
        state.selectedSquare = squareName;
        state.legalMovesForSelected = chess.moves({ square: squareName, verbose: true });
        spiegaPercheFermo(pieceOnSquare.type);

        dragState.active = true;
        dragState.isDraggingVisual = false;
        dragState.sourceSq = squareName;
        dragState.pieceKey = `${pieceOnSquare.color}${pieceOnSquare.type.toUpperCase()}`;
        dragState.startX = clientX;
        dragState.startY = clientY;
        dragState.hoveredSq = squareName;

        renderBoard();
    } else {
        // Clic su una casella vuota non valida o pezzo avversario non catturabile
        state.selectedSquare = null;
        state.legalMovesForSelected = [];
        renderBoard();
    }
}

export function triggerMoveOrPromotion(fromSq, toSq, moveObj) {
    if (moveObj.flags && moveObj.flags.includes('p')) {
        openPromotionModal(fromSq, toSq, chess.turn());
        return;
    }
    executeMove(fromSq, toSq, 'q');
}

export function openPromotionModal(fromSq, toSq, color) {
    state.pendingPromotionMove = { from: fromSq, to: toSq, fen: chess.fen() };
    const overlay = document.getElementById('promotionOverlay');
    const choicesContainer = document.getElementById('promotionChoices');
    choicesContainer.innerHTML = '';
    overlay.dataset.capovolto = capovoltoPer(color);

    const pieces = [
        { code: 'q', name: 'Donna' },
        { code: 'r', name: 'Torre' },
        { code: 'b', name: 'Alfiere' },
        { code: 'n', name: 'Cavallo' }
    ];

    pieces.forEach(p => {
        const svgKey = `${color}${p.code.toUpperCase()}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'zu-promo-btn';
        btn.innerHTML = `
            <span class="zu-promo-piece">${PIECE_SVGS[svgKey]}</span>
            <span class="zu-promo-label">${traduci(p.name)}</span>
        `;
        btn.addEventListener('click', () => {
            overlay.classList.add('hidden');
            if (state.pendingPromotionMove) {
                executeMove(state.pendingPromotionMove.from, state.pendingPromotionMove.to, p.code);
                state.pendingPromotionMove = null;
            }
        });
        choicesContainer.appendChild(btn);
    });

    overlay.classList.remove('hidden');
}

export async function executeMove(fromSq, toSq, promotionPiece = 'q') {
    // Una partita online senza la sua stanza: la mossa resterebbe solo qui, e l'altro aspetterebbe (22.12.2026)
    if (state.gameMode === 'online' && !state.currentMatchId) {
        showToast(state.onlinePrivata
            ? 'Questa partita si è interrotta. Riapri il link dell\'invito per continuare.'
            : 'Questa partita si è interrotta. Torna al menu e cercane un\'altra.', 'errore');
        return;
    }

    const fenPrima = chess.fen();
    const moveObj = chess.move({
        from: fromSq,
        to: toSq,
        promotion: promotionPiece
    });

    if (!moveObj) return;

    state.selectedSquare = null;
    state.legalMovesForSelected = [];
    state.lastMoveSquares = { from: moveObj.from, to: moveObj.to };

    // Incremento Fischer, se il tempo di gioco scelto ne prevede uno
    applyClockIncrement(moveObj.color);

    if (chess.in_check()) {
        playChessSound('check');
    } else if (moveObj.captured) {
        playChessSound('capture');
    } else {
        playChessSound('move');
    }

    renderBoard();

    // Online la mossa parte da sola: con la linea lenta lo scacco matto non deve aspettare la rete (22.12.2026)
    if (state.gameMode === 'online' && state.currentMatchId && state.currentUser && state.db) {
        syncOnlineMove(moveObj, fenPrima);
    }

    // Controllo fine partita (Scacco Matto, Stallo, Patta)
    if (checkAndHandleGameOver()) {
        return;
    }

    // La partita in corso resta nella memoria del browser
    saveMatch();

    // In due sullo stesso schermo la scacchiera si gira verso chi deve muovere
    scheduleLocalAutoFlip();

    const controIlComputer = state.gameMode === 'ai' || state.gameMode === 'world-challenger';
    if (!controIlComputer || state.matchEnded) return;

    // Il computer comincia a pensare adesso: muovera' quando il pezzo e' arrivato
    pensaIntanto();

    // L'allenatore guarda la mossa; se tocca al computer, decide lui quando farlo muovere
    if (osservatoreMosse) {
        try {
            if (osservatoreMosse(moveObj, fenPrima)) return;
        } catch (err) {
            console.error('Allenatore:', err);
        }
    }

    // Se siamo contro AI o contro uno Sfidante Internazionale simulato ed è il suo turno
    if (chess.turn() !== state.playerColor) {
        const partita = state.partita;
        setTimeout(() => makeAiMove(partita), 380);
    }
}

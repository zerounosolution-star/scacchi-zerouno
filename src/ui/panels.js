/**
 * PANNELLI DELL'INTERFACCIA
 *
 * Turno, notazione algebrica, materiale catturato, schede dei
 * giocatori e orologi.
 */

import { PIECE_SVGS } from '../data/pieces.js';
import { TIME_CONTROLS, DEFAULT_TIME_CONTROL_ID, timeControlById } from '../config/app.config.js';
import { chess, state } from '../core/state.js';
import { canHumanControlCurrentTurn } from '../core/utils.js';
import { concludiPartita } from './gameover.js';
import { MOTIVI } from '../game/esito.js';
import { enterReview } from './review.js';
import { refreshNamePencils } from './nameedit.js';
import { refreshBoardControls } from './comandi.js';
import { seguiLaPartita } from './messaggi.js';
import { contaDaAdesso, secondiPassati } from '../online/orologi.js';
import { traduci } from '../lingue/lingua.js';

/**
 * Scrive un testo solo se e' davvero cambiato.
 *
 * #gameStatusHeadline e' una regione aria-live: riscriverlo identico a
 * ogni ridisegno (anche a ogni casella sorvolata durante un
 * trascinamento) farebbe ripetere l'annuncio al lettore di schermo.
 *
 * @param {HTMLElement|null} el
 * @param {string} text       in italiano: qui diventa della lingua di chi gioca
 * @param {object} [valori]   quello che va al posto di {casa}, {n}…
 */
function setText(el, text, valori) {
    const frase = traduci(text, valori);
    if (el && el.textContent !== frase) el.textContent = frase;
}

/**
 * Vero dove si gioca col dito. Li' «clicca», «trascina» e «frecce e
 * Invio» sono parole sbagliate: si tocca.
 */
function usesTouch() {
    return Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}

/**
 * Un clic sulla notazione riporta la scacchiera a quella mossa.
 * L'ascoltatore sta sul corpo della tabella e non sulle singole righe:
 * le righe si rifanno a ogni mossa, il corpo no.
 */
function bindMoveHistoryClicks(tbody) {
    if (!tbody || tbody.dataset.bound === '1') return;
    tbody.dataset.bound = '1';
    tbody.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-ply]');
        if (!button) return;
        enterReview(Number(button.dataset.ply));
    });
}

/** Una casella della notazione: la mossa e' un bottone, quindi raggiungibile da tastiera. */
function moveCellHtml(san, ply, side, lastPly, reviewPly) {
    if (!san) return '<td class="zu-move-cell"></td>';

    const classes = ['zu-move'];
    if (ply === lastPly) classes.push('is-last');
    if (ply === reviewPly) classes.push('is-reviewing');

    const etichetta = traduci(side === 'w'
        ? 'Mossa {numero} del Bianco: {san}. Rivedi questa posizione'
        : 'Mossa {numero} del Nero: {san}. Rivedi questa posizione', { numero: Math.ceil(ply / 2), san });

    return `<td class="zu-move-cell"><button type="button" class="${classes.join(' ')}" `
        + `data-ply="${ply}" data-side="${side}" `
        + `aria-label="${etichetta}">${san}</button></td>`;
}

export function updateStatusAndHistoryUI() {
    const headline = document.getElementById('gameStatusHeadline');
    const banner = document.getElementById('mouseInstructionBanner');
    const dot = document.getElementById('turnIndicatorDot');
    const selBadge = document.getElementById('selectedSquareIndicator');

    const turn = chess.turn();
    const humanTurn = canHumanControlCurrentTurn();

    if (state.selectedSquare) {
        selBadge.textContent = traduci('Selezionato: {casa} ({n} mosse)', { casa: state.selectedSquare.toUpperCase(), n: state.legalMovesForSelected.length });
    } else {
        selBadge.textContent = '';
    }

    // Mentre si aspetta un avversario il titolo lo scrive ui/attesa.js
    const inAttesa = Boolean(document.body && document.body.dataset.attesa);

    if (inAttesa) {
        dot.dataset.state = 'waiting';
    } else if (!state.matchEnded) {
        /*
         * «Tocca a te», non «Turno del Bianco»: chi gioca non deve ricordarsi
         * il suo colore. Il colore resta dove le persone sono due allo
         * stesso schermo, o per chi guarda. (master-designer, 1.12.2026)
         */
        const controIlComputer = state.gameMode === 'ai' || state.gameMode === 'world-challenger';
        let chiTocca = turn === 'w' ? 'Tocca al Bianco' : 'Tocca al Nero';
        if ((controIlComputer || state.gameMode === 'online') && !state.spectator) {
            if (turn === state.playerColor) chiTocca = 'Tocca a te';
            else chiTocca = controIlComputer ? 'Tocca al computer' : 'Tocca all\'avversario';
        }
        // Dopo un errore l'allenatore ferma il computer: tocca a chi impara
        // scegliere, e uno scacco dato da una mossa forse tolta non si annuncia
        // (master-designer, 4.12.2026). E si dice cosa scegliere: con «Tocca a te» si
        // toccavano i pezzi, che stanno fermi (titolare, 22.12.2026)
        const pausaAllenatore = Boolean(state.allenatoreAttende) && controIlComputer;
        if (pausaAllenatore) chiTocca = 'Scegli: «Riprova» o «Gioca così»';
        if (chess.in_check() && !pausaAllenatore) {
            setText(headline, 'Scacco! {chi}', { chi: traduci(chiTocca) });
            headline.dataset.state = 'check';
        } else {
            setText(headline, chiTocca);
            headline.dataset.state = 'turn';
        }

        if (state.review) {
            dot.dataset.state = 'review';
            setText(banner, 'Stai rivedendo la mossa {n} — premi Esc o "Torna alla partita" per continuare', { n: Math.ceil(state.review.ply / 2) });
        } else if (humanTurn) {
            dot.dataset.state = 'you';
            // Il titolo qui sopra dice gia' di chi e' il turno: qui solo l'istruzione
            const casa = state.selectedSquare ? state.selectedSquare.toUpperCase() : '';
            if (usesTouch()) {
                // La casa scelta la dice gia' l'etichetta a destra: qui solo cosa fare
                setText(banner, casa
                    ? 'Scegli una casa evidenziata'
                    : 'Scegli un pezzo, poi la casa dove va');
            } else {
                setText(banner, casa
                    ? 'Casa {casa} selezionata — Clicca sulla casella evidenziata per muovere'
                    : 'Clicca o trascina un pezzo, oppure usa le frecce e Invio', { casa });
            }
        } else if (state.allenatoreAttende && controIlComputer) {
            // Il computer non pensa: aspetta che chi impara scelga cosa fare
            dot.dataset.state = 'you';
            setText(banner, 'Il computer aspetta la tua scelta');
        } else {
            dot.dataset.state = 'waiting';
            setText(banner, controIlComputer ? 'Il computer sta pensando…' : 'Aspetta la sua mossa');
        }
    } else {
        dot.dataset.state = 'over';
        setText(banner, 'Partita finita');
    }

    // Cronologia mosse in notazione algebrica
    const history = chess.history();
    const countBadge = document.getElementById('moveCounterBadge');
    const emptyState = document.getElementById('moveHistoryEmpty');
    const table = document.getElementById('moveHistoryTable');
    const tbody = document.getElementById('moveHistoryBody');
    const container = document.getElementById('moveHistoryContainer');

    // Lo zero ha la sua frase: in francese vuole il singolare
    const quante = history.length;
    countBadge.textContent = traduci(quante === 1 ? '1 mossa' : quante ? '{n} mosse' : '0 mosse', { n: quante });

    // Copia PGN e' spento finche' non c'e' niente da copiare (C5)
    const copyPgn = document.getElementById('copyPgnBtn');
    if (copyPgn) copyPgn.setAttribute('aria-disabled', history.length === 0 ? 'true' : 'false');

    if (history.length === 0) {
        emptyState.classList.remove('hidden');
        table.classList.add('hidden');
        tbody.innerHTML = '';
    } else {
        emptyState.classList.add('hidden');
        table.classList.remove('hidden');
        tbody.innerHTML = '';
        bindMoveHistoryClicks(tbody);

        const lastPly = history.length;
        const reviewPly = state.review ? state.review.ply : null;

        for (let i = 0; i < history.length; i += 2) {
            const moveNum = Math.floor(i / 2) + 1;

            const tr = document.createElement('tr');
            tr.className = 'zu-move-row';
            tr.innerHTML = `<td class="zu-move-number">${moveNum}.</td>`
                + moveCellHtml(history[i], i + 1, 'w', lastPly, reviewPly)
                + moveCellHtml(history[i + 1], i + 2, 'b', lastPly, reviewPly);
            tbody.appendChild(tr);
        }

        /*
         * Durante la revisione la lista non scorre da sola: si resta
         * dove si sta guardando.
         */
        if (!state.review) container.scrollTop = container.scrollHeight;
    }

    const exitReviewBtn = document.getElementById('exitReviewBtn');
    if (exitReviewBtn) exitReviewBtn.classList.toggle('hidden', !state.review);

    // L'orologio in corsa cambia a ogni mossa, non solo allo scoccare del secondo
    renderTimersUI();

    // E online, andando avanti, cambiano le frasi da mandare
    seguiLaPartita();
}

export function updateCapturedMaterialUI() {
    const historyVerbose = chess.history({ verbose: true });
    const capturedByWhite = []; // pezzi neri catturati dal bianco
    const capturedByBlack = []; // pezzi bianchi catturati dal nero

    historyVerbose.forEach(m => {
        if (m.captured) {
            if (m.color === 'w') capturedByWhite.push(m.captured);
            else capturedByBlack.push(m.captured);
        }
    });

    // Calcolo vantaggio materiale
    const vals = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    let whiteScore = 0;
    let blackScore = 0;
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p) {
                if (p.color === 'w') whiteScore += vals[p.type] || 0;
                else blackScore += vals[p.type] || 0;
            }
        }
    }

    const bottomIsWhite = state.boardOrientation === 'w';
    const bottomCaptures = bottomIsWhite ? capturedByWhite : capturedByBlack;
    const topCaptures = bottomIsWhite ? capturedByBlack : capturedByWhite;
    const bottomPiecePrefix = bottomIsWhite ? 'b' : 'w';
    const topPiecePrefix = bottomIsWhite ? 'w' : 'b';

    const renderMiniPieces = (arr, prefix) =>
        arr.map(t => `<span>${PIECE_SVGS[prefix + t.toUpperCase()] || ''}</span>`).join('');

    /*
     * La fila dice di che colore sono i suoi pezzi: i neri, scuri sul
     * fondo scuro, non si vedevano (titolare, 9.12.2026). Il fondo
     * giusto lo mette il foglio di stile.
     */
    const bottomRow = document.getElementById('bottomCapturedPieces');
    const topRow = document.getElementById('topCapturedPieces');
    bottomRow.innerHTML = renderMiniPieces(bottomCaptures, bottomPiecePrefix);
    topRow.innerHTML = renderMiniPieces(topCaptures, topPiecePrefix);
    bottomRow.dataset.colore = bottomPiecePrefix;
    topRow.dataset.colore = topPiecePrefix;

    const diff = whiteScore - blackScore;
    const bottomDiffEl = document.getElementById('bottomMaterialDiff');
    const topDiffEl = document.getElementById('topMaterialDiff');

    bottomDiffEl.textContent = '';
    topDiffEl.textContent = '';

    if (diff > 0) {
        if (bottomIsWhite) bottomDiffEl.textContent = `+${diff}`;
        else topDiffEl.textContent = `+${diff}`;
    } else if (diff < 0) {
        if (bottomIsWhite) topDiffEl.textContent = `+${Math.abs(diff)}`;
        else bottomDiffEl.textContent = `+${Math.abs(diff)}`;
    }
}

export function updatePlayerCardsUI(whiteName, blackName) {
    const bottomIsWhite = state.boardOrientation === 'w';

    const topAvatar = document.getElementById('topPlayerAvatar');
    const topName = document.getElementById('topPlayerName');
    const topBadge = document.getElementById('topPlayerBadge');

    const bottomAvatar = document.getElementById('bottomPlayerAvatar');
    const bottomName = document.getElementById('bottomPlayerName');
    const bottomBadge = document.getElementById('bottomPlayerBadge');

    if (bottomIsWhite) {
        bottomName.textContent = whiteName;
        bottomBadge.textContent = traduci('Bianco');
        bottomAvatar.textContent = traduci('B');
        bottomAvatar.dataset.color = 'w';

        topName.textContent = blackName;
        topBadge.textContent = traduci('Nero');
        topAvatar.textContent = traduci('N');
        topAvatar.dataset.color = 'b';
    } else {
        bottomName.textContent = blackName;
        bottomBadge.textContent = traduci('Nero');
        bottomAvatar.textContent = traduci('N');
        bottomAvatar.dataset.color = 'b';

        topName.textContent = whiteName;
        topBadge.textContent = traduci('Bianco');
        topAvatar.textContent = traduci('B');
        topAvatar.dataset.color = 'w';
    }

    refreshNamePencils();
    refreshBoardControls();
}

export function formatSeconds(sec) {
    const m = Math.floor(Math.max(0, sec) / 60);
    const s = Math.max(0, sec) % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Vero se questa partita gioca senza orologio: solo contro il computer,
 * con l'allenatore. Con una persona l'orologio c'e' sempre, anche se la
 * partita prima era senza.
 */
export function orologioSpento() {
    const controIlComputer = state.gameMode === 'ai' || state.gameMode === 'world-challenger';
    return Boolean(state.senzaOrologio && controIlComputer);
}

/**
 * Il tempo di gioco di questa partita. Online e' sempre quello solito: ognuno
 * portava quello scelto l'ultima volta sul suo telefono, e i due orologi
 * partivano diversi (22.12.2026).
 */
export function activeTimeControl() {
    return timeControlById(state.gameMode === 'online' ? DEFAULT_TIME_CONTROL_ID : state.timeControlId);
}

/**
 * Incremento Fischer: chi ha appena mosso si riprende i secondi previsti.
 *
 * @param {string} colorThatMoved  'w' oppure 'b'.
 */
export function applyClockIncrement(colorThatMoved) {
    const increment = activeTimeControl().incrementSeconds;
    if (!increment || state.matchEnded || orologioSpento()) return;

    if (colorThatMoved === 'w') state.whiteTimeSeconds += increment;
    else state.blackTimeSeconds += increment;

    renderTimersUI();
}

/**
 * Riempie i menu del tempo di gioco e li tiene allineati fra loro.
 * Le voci nascono da TIME_CONTROLS: l'elenco sta in un posto solo.
 */
export function setupTimeControlSelects() {
    const selects = [...document.querySelectorAll('[data-time-control]')];

    selects.forEach((select) => {
        select.innerHTML = TIME_CONTROLS
            .map((c) => `<option value="${c.id}">${traduci(c.label)}</option>`)
            .join('');

        select.addEventListener('change', () => {
            state.timeControlId = select.value;
            syncTimeControlSelects();
        });
    });

    syncTimeControlSelects();
}

/** Riporta i menu sul tempo di gioco scelto (sono piu' di uno). */
export function syncTimeControlSelects() {
    document.querySelectorAll('[data-time-control]').forEach((select) => {
        select.value = state.timeControlId;
    });
}

/** A quel colore e' rimasto solo il re? */
export function soloIlRe(colore) {
    return !chess.board().some((riga) => riga.some((p) => p && p.color === colore && p.type !== 'k'));
}

/** Online il tempo scaduto vale per tutti e due gli schermi: lo decide online/firestore.js, che si registra qui. */
let arbitroDelTempo = null;
export function setArbitroDelTempo(fn) {
    arbitroDelTempo = typeof fn === 'function' ? fn : null;
}

export function startMatchTimers() {
    if (state.timerInterval) clearInterval(state.timerInterval);
    state.timerInterval = null;
    state.orologioFermo = false;
    const control = activeTimeControl();
    state.whiteTimeSeconds = control.seconds;
    state.blackTimeSeconds = control.seconds;
    contaDaAdesso();
    renderTimersUI();

    // Con l'allenatore si impara con calma: niente orologio
    if (orologioSpento()) return;

    state.timerInterval = setInterval(() => {
        if (state.matchEnded || state.orologioFermo) return;
        if (chess.history().length === 0) { contaDaAdesso(); return; } // Il timer parte dopo la prima mossa

        const online = state.gameMode === 'online';
        const tocca = chess.turn();
        const altro = tocca === 'w' ? 'b' : 'w';
        const orologio = tocca === 'w' ? 'whiteTimeSeconds' : 'blackTimeSeconds';
        // Online il tempo passa anche a pagina addormentata: dall'altra parte c'e' una persona
        state[orologio] -= online ? secondiPassati(!state.spectator && tocca === state.playerColor) : 1;

        // Chi finisce il tempo perde; ma se all'altro e' rimasto solo il re,
        // il matto non lo puo' dare, ed e' patta (revisione 4.12.2026)
        if (state[orologio] <= 0) {
            const esito = { vincitore: soloIlRe(altro) ? null : altro, motivo: MOTIVI.tempo };
            if (online && arbitroDelTempo) arbitroDelTempo(tocca, esito);
            else concludiPartita(esito);
        }
        renderTimersUI();
    }, 1000);
}

/** Sotto questa soglia l'orologio segnala che il tempo sta finendo. */
const LOW_TIME_SECONDS = 30;

export function renderTimersUI() {
    const bottomIsWhite = state.boardOrientation === 'w';
    const bottomTimerEl = document.getElementById('bottomTimerBox');
    const topTimerEl = document.getElementById('topTimerBox');
    if (!bottomTimerEl || !topTimerEl) return;

    const bottomSeconds = bottomIsWhite ? state.whiteTimeSeconds : state.blackTimeSeconds;
    const topSeconds = bottomIsWhite ? state.blackTimeSeconds : state.whiteTimeSeconds;

    bottomTimerEl.textContent = formatSeconds(bottomSeconds);
    topTimerEl.textContent = formatSeconds(topSeconds);

    /*
     * Quale dei due orologi sta scorrendo: senza questo i due riquadri
     * sono identici ed e' l'unico dato della partita che non si legge a
     * colpo d'occhio. Il disegno dei due stati sta in styles.css.
     */
    const bottomColor = bottomIsWhite ? 'w' : 'b';
    const bottomIsRunning = !state.matchEnded && chess.turn() === bottomColor;

    bottomTimerEl.dataset.active = bottomIsRunning ? '1' : '';
    topTimerEl.dataset.active = (!state.matchEnded && !bottomIsRunning) ? '1' : '';

    bottomTimerEl.dataset.low = bottomSeconds <= LOW_TIME_SECONDS ? '1' : '';
    topTimerEl.dataset.low = topSeconds <= LOW_TIME_SECONDS ? '1' : '';

    // Senza orologio i due riquadri del tempo non servono
    const spento = orologioSpento();
    bottomTimerEl.classList.toggle('hidden', spento);
    topTimerEl.classList.toggle('hidden', spento);

    /*
     * Di chi e' il turno, scritto sul posto di ognuno: uno di fronte
     * all'altro chi siede in alto non legge il titolo sotto la scacchiera
     * (styles.css mostra «Tocca a te» solo in quella partita).
     */
    const postoBasso = document.querySelector('.zu-posto--basso');
    const postoAlto = document.querySelector('.zu-posto--alto');
    if (postoBasso) postoBasso.dataset.turno = bottomIsRunning ? '1' : '';
    if (postoAlto) postoAlto.dataset.turno = (!state.matchEnded && !bottomIsRunning) ? '1' : '';
}

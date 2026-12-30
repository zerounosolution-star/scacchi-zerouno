/**
 * PUNTO DI INGRESSO DELL'APPLICAZIONE
 *
 * Collega il menu, la partita, i fogli e la rete. Il percorso di chi
 * gioca, dal 1 dicembre 2026:
 *
 *   Menu «Come vuoi giocare?»
 *     ├─ Contro il computer → colore, tempo, livello → si gioca
 *     ├─ Con un amico       → invito con un link, o sullo stesso telefono
 *     └─ Online con il mondo → si cerca una persona; dopo 30 secondi senza
 *                              nessuno si propone il computer
 *
 * A ogni partita compare il foglio del sostegno (ui/sostegno.js), e quando
 * comincia il cartello dello sponsor (ui/cartello.js); a fine partita il
 * foglio dell'esito, con «Gioca ancora».
 *
 * Dal 4 dicembre 2026, sotto le tre scelte, «Per imparare»: una partita
 * con l'allenatore (ui/allenatore.js) e le regole (ui/regole.js). E in due
 * sullo stesso telefono si sceglie fra «Uno di fronte all'altro» e
 * «Seduti vicini».
 */

import { SITE_URL } from './config/app.config.js';
import { chess, state } from './core/state.js';
import { saveMatch } from './core/persistence.js';
import { showToast, copyTextToClipboard } from './core/utils.js';
import { initPersistentBoardDOM, renderBoard } from './ui/board.js';
import { setupTimeControlSelects } from './ui/panels.js';
import { flipBoard, alignLocalBoardNow } from './ui/orientation.js';
import { setupReviewControls, exitReview } from './ui/review.js';
import { setupNotationInput } from './ui/moveinput.js';
import { setupNameEditing } from './ui/nameedit.js';
import { registerServiceWorker } from './core/update.js';
import { setupFullscreen } from './ui/fullscreen.js';
import { setupInstall } from './ui/install.js';
import { setupImpostazioni } from './ui/impostazioni.js';
import { refreshBoardControls } from './ui/comandi.js';
import { initAnalytics } from './core/analytics.js';
import { setupFogli, apriFoglio, chiudiFoglio } from './ui/fogli.js';
import * as fogli from './ui/fogli.js';
import { setupSostegno, chiediSostegno } from './ui/sostegno.js';
import { setupSponsor, mostraSponsor, sponsorAperto, chiudiSponsor } from './ui/cartello.js';
import { setupCondividi, apriCondividi } from './ui/condividi.js';
import { continuaRicerca, modoAttesa } from './ui/attesa.js';
import { setupSchermi, vaiAlMenu, vaiAllaPartita } from './ui/schermi.js';
import { setupAllenatore, avviaAllenatore } from './ui/allenatore.js';
import { setupRegole } from './ui/regole.js';
import { setupMessaggi, chiudiMessaggi } from './ui/messaggi.js';
import { prossimoVideo, loadZeroUnoVideoInModal, concludiPartita, closeGameOverModal } from './ui/gameover.js';
import { startNewAiGame, startNewLocalGame, resumeSavedMatch, faiMuovereIlComputerSeTocca, livelloValido } from './game/modes.js';
import { titoloNeutro, MOTIVI } from './game/esito.js';
import { linguaPronta, traduci } from './lingue/lingua.js';
import {
    initFirebase, setAlInvito, findOrCreateWorldMatch, createOnlineRoom, joinOnlineMatchById,
    cleanupActiveOnlineMatch, finishOnlineMatch, partitaOnlineInCorso
} from './online/firestore.js';

/* ------------------------------------------------------------------ */
/* Le partite                                                           */
/* ------------------------------------------------------------------ */

/**
 * Prima di giocare: il foglio del sostegno, poi il cartello dello sponsor. Online il cartello
 * lo mostra online/firestore.js, quando i due sono al tavolo.
 *
 * @param {() => void} [poi]  cosa fare quando si comincia davvero
 */
function siComincia(poi = null) {
    chiediSostegno({ poi: () => mostraSponsor({ poi }) });
}

/**
 * Contro il computer: il sostegno e lo sponsor prima, poi il computer muove se tocca a lui.
 *
 * @param {number} livello
 * @param {string} colore  'w', 'b' o 'random'
 * @param {object} [opzioni]
 * @param {boolean} [opzioni.allenatore]     con i consigli dell'allenatore
 * @param {boolean} [opzioni.senzaOrologio]  senza tempo
 */
function giocaControIlComputer(livello, colore, { allenatore = false, senzaOrologio = false } = {}) {
    state.aiDifficulty = livelloValido(livello);
    state.aiColorChoice = ['w', 'b', 'random'].includes(colore) ? colore : 'w';
    startNewAiGame({ aspetta: true, allenatore, senzaOrologio });
    vaiAllaPartita();
    avviaAllenatore();
    siComincia(() => faiMuovereIlComputerSeTocca());
}

/** Per imparare: col Bianco, contro il computer Facile, senza orologio, con l'allenatore. */
function giocaConAllenatore() {
    giocaControIlComputer(1, 'w', { allenatore: true, senzaOrologio: true });
}

/**
 * In due sullo stesso telefono.
 * @param {boolean} [faccia]  uno di fronte all'altro; altrimenti seduti vicini
 */
function giocaInDue(faccia = false) {
    startNewLocalGame({ faccia });
    vaiAllaPartita();
    avviaAllenatore();
    siComincia();
}

/** Online con il mondo: mentre si cerca, il sostegno; si chiude da solo quando arriva qualcuno. */
async function giocaConIlMondo() {
    const esito = await findOrCreateWorldMatch();
    if (esito === 'attesa') chiediSostegno({ etichetta: 'Continua' });
}

/** Con un amico lontano: una stanza privata e il riquadro dell'invito. */
async function invitaUnAmico() {
    await createOnlineRoom(true);
}

/**
 * Chi ha appena mandato l'invito aspetta l'amico: e' il momento del
 * sostegno. Una volta per invito, e solo se l'amico non e' gia' arrivato.
 */
let sostegnoDopoInvito = null;
function dopoAverMandatoInvito() {
    if (modoAttesa() !== 'invito') return;
    if (sostegnoDopoInvito === state.currentMatchId) return;
    sostegnoDopoInvito = state.currentMatchId;
    chiediSostegno({ etichetta: 'Continua' });
}

/** «Gioca ancora» e «Nuova partita»: un'altra partita come quella appena finita. */
function giocaAncora() {
    closeGameOverModal();
    if (state.gameMode === 'local') giocaInDue(state.facciaAFaccia);
    else if (state.gameMode === 'online') {
        if (state.onlinePrivata) invitaUnAmico();
        else giocaConIlMondo();
    } else {
        // La stessa partita: con l'allenatore e senza orologio, se era cosi'
        giocaControIlComputer(state.aiDifficulty, state.aiColorChoice, {
            allenatore: state.allenatore,
            senzaOrologio: state.senzaOrologio
        });
    }
}

/** Torna al menu. Contro una persona chiede prima: per lei vale come abbandono. */
function tornaAlMenu() {
    if (partitaOnlineInCorso()) {
        apriFoglio('leaveSheet', { fuoco: 'leaveCancelBtn' });
        return;
    }
    if (state.gameMode === 'online') cleanupActiveOnlineMatch();
    // Col computer si riparla quando si riprende la partita
    chiudiMessaggi();

    // La partita contro il computer o in due resta salvata: l'orologio si ferma
    if (state.timerInterval) clearInterval(state.timerInterval);
    state.timerInterval = null;
    if (!state.matchEnded) saveMatch();
    exitReview();
    vaiAlMenu();
}

/** Chi guarda una partita altrui non puo' ne' arrendersi ne' proporre la patta. */
function isWatchingOnly() {
    if (state.gameMode === 'online' && state.spectator) {
        showToast('Stai solo guardando: questo tasto è per chi gioca.');
        return true;
    }
    return false;
}

/** Abbandona: in due abbandona chi deve muovere, altrimenti chi sta su questo schermo. */
function abbandona() {
    if (isWatchingOnly() || state.matchEnded) return;
    const chiLascia = state.gameMode === 'local' ? chess.turn() : state.playerColor;
    const vincitore = chiLascia === 'w' ? 'b' : 'w';
    // Parte e non si aspetta: con la linea muta il tasto sembrava rotto (22.12.2026)
    finishOnlineMatch(titoloNeutro(vincitore), MOTIVI.abbandono);
    concludiPartita({ vincitore, motivo: MOTIVI.abbandono });
}

/** Cosa succede se si dice di si' nel foglio «Abbandoni la partita?». */
let daFinire = null;

function chiediSeFinire({ titolo, testo, si, fai }) {
    daFinire = fai;
    document.getElementById('endTitle').textContent = traduci(titolo);
    document.getElementById('endText').textContent = traduci(testo);
    document.getElementById('endConfirmBtn').textContent = traduci(si);
    apriFoglio('endSheet', { fuoco: 'endCancelBtn', alChiudere: () => { daFinire = null; } });
}

/* ------------------------------------------------------------------ */
/* I comandi                                                            */
/* ------------------------------------------------------------------ */

function su(id, fn) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', fn);
}

export function setupEventListeners() {
    // Colori della scacchiera
    document.getElementById('boardThemeSelect').addEventListener('change', (e) => {
        const val = e.target.value;
        if (val === 'classic') document.documentElement.removeAttribute('data-board-theme');
        else document.documentElement.setAttribute('data-board-theme', val);
    });

    /*
     * La voce dice com'e' adesso, non cosa fa il tocco: a 16 px lo
     * scambio fra l'altoparlante e l'altoparlante sbarrato non lo vede
     * nessuno, tanto meno chi ha sessant'anni e il telefono in mano.
     */
    function disegnaSuoni() {
        const btn = document.getElementById('soundToggleBtn');
        document.getElementById('soundOnIcon').classList.toggle('hidden', !state.soundEnabled);
        document.getElementById('soundOffIcon').classList.toggle('hidden', state.soundEnabled);
        const etichetta = document.getElementById('soundToggleLabel');
        if (etichetta) etichetta.textContent = traduci(state.soundEnabled ? 'Suoni accesi' : 'Suoni spenti');
        btn.setAttribute('aria-pressed', state.soundEnabled ? 'true' : 'false');
    }
    su('soundToggleBtn', () => {
        state.soundEnabled = !state.soundEnabled;
        disegnaSuoni();
    });
    disegnaSuoni();

    // Le scelte del menu
    su('startFacciaMatchBtn', () => giocaInDue(true));
    su('startLocalMatchBtn', () => giocaInDue(false));
    su('coachGameBtn', giocaConAllenatore);
    su('createPrivateRoomBtn', invitaUnAmico);
    su('findWorldMatchBtn', giocaConIlMondo);
    su('joinRoomByCodeBtn', () => {
        const code = document.getElementById('joinRoomCodeInput').value;
        chiediSostegno({ titolo: 'Ti hanno invitato a una partita', etichetta: 'Entra in partita', poi: () => joinOnlineMatchById(code) });
    });
    const campoCodice = document.getElementById('joinRoomCodeInput');
    if (campoCodice) {
        campoCodice.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') document.getElementById('joinRoomByCodeBtn').click();
        });
    }

    // In alto, durante la partita. Sul telefono in piedi e' «Home», nella barra in basso
    su('menuBtn', tornaAlMenu);
    su('comandoHomeBtn', tornaAlMenu);

    // Sotto la scacchiera. Girarla sta in un posto solo: src/ui/orientation.js
    su('flipBoardBtn', flipBoard);
    // Sul telefono sta accanto ad «Annulla»: un dito fuori posto buttava via la partita, e anche quella salvata (24.12.2026)
    su('newGameQuickBtn', () => {
        // Col cartello dello sponsor la partita deve ancora cominciare: finiti i tre secondi lo si toglie, e basta.
        // Qui cade anche il secondo tocco di chi ne fa due su «Inizia la partita»: il foglio dei social tornava su
        if (sponsorAperto()) {
            chiudiSponsor();
            return;
        }
        if (state.matchEnded || chess.history().length === 0) {
            giocaAncora();
            return;
        }
        chiediSeFinire({ titolo: 'Ricominci da capo?', testo: 'La partita di adesso si cancella.', si: 'Ricomincia', fai: giocaAncora });
    });

    su('undoMoveBtn', () => {
        if (state.gameMode === 'online') {
            showToast('In una partita online le mosse non si annullano.');
            return;
        }
        if (chess.history().length === 0) return;

        if (state.gameMode === 'ai' || state.gameMode === 'world-challenger') {
            // Annulla sia la mossa del computer sia quella di chi gioca
            chess.undo();
            if (chess.turn() !== state.playerColor) chess.undo();
        } else {
            chess.undo();
        }
        state.matchEnded = false;
        state.selectedSquare = null;
        state.legalMovesForSelected = [];
        // La mossa che si stava rivedendo potrebbe non esistere piu'
        exitReview();
        const hist = chess.history({ verbose: true });
        const last = hist[hist.length - 1];
        state.lastMoveSquares = last ? { from: last.from, to: last.to } : { from: null, to: null };
        // Se la partita era finita, si gioca di nuovo: Patta e Abbandona tornano
        refreshBoardControls();
        renderBoard();
        // In due sullo stesso schermo tocca di nuovo a chi aveva mosso: la scacchiera lo segue
        alignLocalBoardNow();
        saveMatch();
        // L'allenatore riparte dalla posizione di adesso (e smette di aspettare)
        avviaAllenatore();
        // Annullata la prima mossa del computer (chi gioca ha il Nero): tocca
        // di nuovo a lui, e senza questo la partita restava ferma
        faiMuovereIlComputerSeTocca();
        showToast('Mossa annullata');
    });

    /*
     * Tutti e due chiudono la partita: un dito fuori posto non basta piu'
     * (22.12.2026). Patta solo sullo stesso telefono, dove ci si parla: online
     * chi stava perdendo poteva prendersela da solo, e l'altro leggeva
     * «D'accordo fra i giocatori».
     */
    su('drawGameBtn', () => {
        if (state.gameMode !== 'local' || state.matchEnded) return;
        chiediSeFinire({
            titolo: 'Finite in parità?', testo: 'Se siete d\'accordo, la partita si chiude qui, senza vincitore.', si: 'Sì, patta',
            fai: () => { if (!state.matchEnded) concludiPartita({ vincitore: null, motivo: MOTIVI.accordo }); }
        });
    });
    su('resignGameBtn', () => {
        if (isWatchingOnly() || state.matchEnded) return;
        const inDue = chess.turn() === 'b' ? 'Tocca al Nero: se abbandona, vince il Bianco.' : 'Tocca al Bianco: se abbandona, vince il Nero.';
        chiediSeFinire({
            titolo: 'Abbandoni la partita?',
            testo: state.gameMode === 'local' ? inDue : 'Se abbandoni, vince l\'altra persona.',
            si: 'Abbandona', fai: abbandona
        });
    });
    su('endCancelBtn', () => chiudiFoglio('endSheet'));
    su('endConfirmBtn', () => { const fai = daFinire; chiudiFoglio('endSheet'); if (fai) fai(); });

    su('copyPgnBtn', () => {
        // A zero mosse non c'e' niente da copiare: il bottone e' spento
        if (chess.history().length === 0) return;
        const pgn = `${chess.pgn()}\n\n{${traduci('Giocata su Scacchi ZeroUno: {sito}', { sito: SITE_URL })}}`;
        copyTextToClipboard(pgn, 'Mosse copiate negli appunti');
    });

    // Il riquadro d'attesa
    su('cancelMatchmakingBtn', () => {
        cleanupActiveOnlineMatch();
        // Chi annulla cercava un modo di giocare: torna li', non alla home
        vaiAlMenu('gioca');
    });
    su('playAiInsteadBtn', () => {
        cleanupActiveOnlineMatch();
        giocaControIlComputer(2, 'w');
    });
    su('keepSearchingBtn', continuaRicerca);

    // Fine partita
    su('modalPlayAgainBtn', giocaAncora);
    su('modalMenuBtn', () => {
        closeGameOverModal();
        tornaAlMenu();
    });
    su('modalReviewBoardBtn', closeGameOverModal);
    su('challengeFriendBtn', () => {
        closeGameOverModal();
        apriCondividi();
    });
    su('nextRandomVideoBtn', () => loadZeroUnoVideoInModal(prossimoVideo()));

    // Uscire da una partita con una persona
    su('leaveCancelBtn', () => chiudiFoglio('leaveSheet'));
    su('leaveConfirmBtn', () => {
        chiudiFoglio('leaveSheet');
        abbandona();
        closeGameOverModal();
        cleanupActiveOnlineMatch();
        vaiAlMenu();
    });
}

/* ------------------------------------------------------------------ */
/* Avvio                                                                */
/* ------------------------------------------------------------------ */

/*
 * Subito dopo una pubblicazione il browser puo' avere ancora il fogli.js di
 * prima, che chiudiFogli non ce l'ha. Chiesta per nome nell'import, fermerebbe
 * tutto il gioco: cosi' manca solo lei.
 */
const chiudiFogli = () => fogli.chiudiFogli?.();

window.onload = async function () {
    // Prima la lingua: da qui in poi ogni parola si scrive gia' tradotta
    await linguaPronta;

    initPersistentBoardDOM();
    setupEventListeners();
    setupFogli();
    setupSostegno();
    setupSponsor();
    setupCondividi({ invitaPartita: invitaUnAmico, dopoAverMandato: dopoAverMandatoInvito });
    setupSchermi({
        computer: giocaControIlComputer,
        riprendi: () => {
            if (resumeSavedMatch()) {
                vaiAllaPartita();
                avviaAllenatore({ ripresa: true });
            } else vaiAlMenu();
        },
        // Facile e coi Bianchi: chi arriva per la prima volta deve poter cominciare con un tocco
        subito: () => giocaControIlComputer(1, 'w')
    });

    setupReviewControls();
    setupTimeControlSelects();
    setupNotationInput();
    setupNameEditing();
    setupFullscreen();
    setupInstall();
    setupImpostazioni();
    // Dopo le impostazioni: la voce «Le regole» prima chiude la finestrella, poi apre il foglio
    setupRegole();
    setupAllenatore();
    setupMessaggi();
    initAnalytics();

    // All'apertura: la scacchiera ferma, e la domanda «Come vuoi giocare?»
    chess.reset();
    renderBoard();
    refreshBoardControls();
    vaiAlMenu();

    /*
     * Chi arriva da un invito vede prima il sostegno, poi entra. L'online puo'
     * arrivare tardi: intanto si possono aprire le regole, o finire una partita
     * col computer, e quel foglio coprirebbe l'invito. Prima si chiude.
     */
    setAlInvito((entra) => {
        chiudiFogli();
        chiediSostegno({
            titolo: 'Ti hanno invitato a una partita',
            etichetta: 'Entra in partita',
            poi: entra
        });
    });

    /*
     * La scacchiera in 3D (22.12.2026) arriva per ultima e per conto suo: se un file
     * manca o la scheda video non c'e', il gioco e' gia' in piedi e resta com'era.
     */
    import('./tre/avvio.js').then((tre) => tre.setupTre()).catch((err) => {
        console.warn('3D:', err.message);
        // La pagina e' nata col posto della scena (la testa di index.html): torna la scacchiera piatta
        for (const segno of ['tre', 'arriva']) delete document.documentElement.dataset[segno];
    });

    registerServiceWorker();
    await initFirebase();
};

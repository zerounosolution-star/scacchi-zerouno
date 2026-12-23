/**
 * FINE PARTITA E VIDEO DEL CANALE
 *
 * Riconosce matto, stallo, patta e tempo scaduto, poi apre il foglio di
 * fine partita: la frase grande detta a chi ha giocato («Hai vinto!»,
 * «Hai perso», «Patta», oppure «Vince il Bianco» in due sullo stesso
 * schermo: vedi game/esito.js), il perche', «Gioca ancora» e un video del
 * canale ZeroUno.
 */

import { ZEROUNO_VIDEOS, CHANNELS } from '../data/videos.js';
import { chess, state } from '../core/state.js';
import { clearSavedMatch } from '../core/persistence.js';
import { playChessSound } from '../core/sound.js';
import { titoloEsito, tonoEsito, MOTIVI } from '../game/esito.js';
import { apriFoglio, chiudiFoglio } from './fogli.js';
import { refreshBoardControls } from './comandi.js';
import { chiudiSceltaVecchia } from './board.js';

/**
 * Con la scacchiera in 3D il re cade prima che si apra il foglio (src/tre/avvio.js,
 * 22.12.2026). Se risponde vero, il foglio lo apre la scena chiamando `apri`.
 *
 * @type {null | ((esito: {vincitore: ?string, tono: string}, apri: () => void) => boolean)}
 */
let finaleDiScena = null, dopoIlFoglio = null;
export function setFinaleDiScena(fn, dopo = null) { finaleDiScena = typeof fn === 'function' ? fn : null; dopoIlFoglio = finaleDiScena ? dopo : null; }

export function checkAndHandleGameOver() {
    if (!chess.game_over()) return false;

    let vincitore = null;
    let motivo = MOTIVI.patta;

    if (chess.in_checkmate()) {
        vincitore = chess.turn() === 'w' ? 'b' : 'w';
        motivo = MOTIVI.matto;
    } else if (chess.in_stalemate()) {
        motivo = MOTIVI.stallo;
    } else if (chess.insufficient_material()) {
        motivo = MOTIVI.materiale;
    } else if (chess.in_threefold_repetition()) {
        motivo = MOTIVI.ripetizione;
    } else if (chess.halfMoves >= 100) {
        motivo = MOTIVI.cinquanta;
    }

    concludiPartita({ vincitore, motivo });
    return true;
}

export function pickRandomZeroUnoVideo() {
    if (ZEROUNO_VIDEOS.length === 0) return null;
    if (ZEROUNO_VIDEOS.length === 1) return ZEROUNO_VIDEOS[0];

    const candidates = ZEROUNO_VIDEOS.filter(v => v.id !== state.lastPlayedVideoId);
    const selected = candidates[Math.floor(Math.random() * candidates.length)] || ZEROUNO_VIDEOS[0];
    state.lastPlayedVideoId = selected.id;
    return selected;
}

export function loadZeroUnoVideoInModal(videoObj) {
    if (!videoObj) return;
    const iframe = document.getElementById('zeroUnoYoutubeIframe');
    const titleEl = document.getElementById('currentZeroUnoVideoTitle');
    const directLink = document.getElementById('directVideoYoutubeLink');

    /*
     * Tollerante: se un pezzo della carta manca, gli altri si aggiornano
     * lo stesso. Un null qui una volta ha rotto l'intera fine partita.
     */
    if (titleEl) titleEl.textContent = videoObj.title;
    /*
     * Il video parte da solo ma MUTO: il proprietario vuole il video
     * subito in moto a fine partita, e nessuno vuole l'audio a
     * sorpresa (i browser peraltro bloccano l'autoplay sonoro). Chi
     * vuole il suono tocca l'altoparlante del player.
     */
    if (iframe) iframe.src = `https://www.youtube.com/embed/${videoObj.id}?autoplay=1&mute=1&rel=0&playsinline=1&modestbranding=1`;
    const canale = CHANNELS[videoObj.channel] || CHANNELS.zerouno;
    const subscribe = document.getElementById('subscribeChannelBtn');
    if (subscribe) subscribe.href = `${canale.url}?sub_confirmation=1`;
    if (directLink) directLink.href = `https://www.youtube.com/watch?v=${videoObj.id}`;
}

/** Chiudendo il foglio il video si ferma, audio compreso. */
function fermaVideo() {
    const iframe = document.getElementById('zeroUnoYoutubeIframe');
    if (iframe) iframe.src = '';
}

/**
 * La partita e' finita.
 *
 * @param {object} esito
 * @param {'w'|'b'|null} esito.vincitore  null per la patta
 * @param {string} esito.motivo            il perche', in parole di chi gioca (MOTIVI)
 */
export function concludiPartita({ vincitore = null, motivo = MOTIVI.patta } = {}) {
    // Partita finita: non c'e' piu' niente da riprendere
    clearSavedMatch();

    state.matchEnded = true;
    // Il tempo puo' finire mentre si sceglie fra Donna e Torre: a partita finita non si promuove piu'
    chiudiSceltaVecchia();
    // Una domanda rimasta aperta («Abbandoni?») non vale piu', e i suoi due bottoni se ne vanno
    for (const id of ['endSheet', 'leaveSheet']) chiudiFoglio(id);
    refreshBoardControls();
    if (state.timerInterval) clearInterval(state.timerInterval);
    // Uno di fronte all'altro: a partita finita non tocca piu' a nessuno
    // (la scritta «Tocca a te» restava sulla fascia; revisione 4.12.2026)
    document.querySelectorAll('.zu-posto').forEach((posto) => { posto.dataset.turno = ''; });
    // Lo stesso per l'orologio che correva e per la riga sotto il titolo:
    // l'ultima mossa li aveva disegnati a partita ancora in corso
    for (const id of ['bottomTimerBox', 'topTimerBox']) {
        const orologio = document.getElementById(id);
        if (orologio) orologio.dataset.active = '';
    }
    const puntino = document.getElementById('turnIndicatorDot');
    if (puntino) puntino.dataset.state = 'over';
    const riga = document.getElementById('mouseInstructionBanner');
    if (riga) riga.textContent = 'Partita finita';
    playChessSound('end');

    const chi = { gameMode: state.gameMode, playerColor: state.playerColor, spectator: state.spectator, vincitore };
    const titolo = titoloEsito(chi);

    const headline = document.getElementById('gameStatusHeadline');
    if (headline) {
        headline.textContent = titolo;
        headline.dataset.state = 'over';
    }

    const titoloEl = document.getElementById('modalOutcomeTitle');
    titoloEl.textContent = titolo;
    titoloEl.dataset.esito = tonoEsito(chi);
    document.getElementById('modalOutcomeSubtitle').textContent = motivo;

    // Chi sta scegliendo una frase coi tasti non deve far partire un'altra partita con lo spazio
    const messaggi = document.getElementById('messaggi');
    const scrive = Boolean(messaggi && messaggi.contains(document.activeElement));

    /*
     * La fascia dell'installazione aspetta qui: chi ha appena giocato
     * una partita ha un motivo per tenersi il gioco, chi e' appena
     * arrivato no. Vedi ui/install.js.
     */
    window.dispatchEvent(new CustomEvent('zu:partita-finita', { detail: { vincitore, motivo } }));

    // Per ultimo: il pannello dei messaggi si e' gia' chiuso, e chiudendo il foglio il fuoco torna su qualcosa che si vede
    const partita = state.partita;
    const apri = () => {
        // Mentre il re cadeva si puo' essere annullata la mossa, o cominciata un'altra partita
        if (!state.matchEnded || state.partita !== partita || state.vista !== 'partita') return;
        // Il video si carica adesso e non prima: mentre il re cade farebbe scattare la scena, e se si annulla resterebbe acceso di nascosto
        loadZeroUnoVideoInModal(pickRandomZeroUnoVideo());
        apriFoglio('gameOverModal', { fuoco: scrive ? 'modalOutcomeTitle' : 'modalPlayAgainBtn', alChiudere: () => { fermaVideo(); if (dopoIlFoglio) dopoIlFoglio(); } });
    };
    if (!(finaleDiScena && finaleDiScena({ vincitore, tono: tonoEsito(chi) }, apri))) apri();
}

export function closeGameOverModal() {
    chiudiFoglio('gameOverModal');
}

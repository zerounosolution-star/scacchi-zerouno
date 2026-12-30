/**
 * FINE PARTITA E VIDEO DEL CANALE
 *
 * Riconosce matto, stallo, patta e tempo scaduto, poi apre la pagina di
 * fine partita: la frase grande detta a chi ha giocato («Hai vinto!»,
 * «Hai perso», «Patta», oppure «Vince il Bianco» in due sullo stesso
 * schermo: vedi game/esito.js), il perche', «Gioca ancora» e un video del
 * canale ZeroUno.
 *
 * Per il resto del gioco e' un foglio come gli altri (ui/fogli.js). Da vedere e'
 * una pagina come la home: la scacchiera resta in vista (sezione 16 di styles.css).
 */

import { ZEROUNO_VIDEOS, CHANNELS } from '../data/videos.js';
import { chess, state } from '../core/state.js';
import { clearSavedMatch } from '../core/persistence.js';
import { playChessSound } from '../core/sound.js';
import { titoloEsito, tonoEsito, MOTIVI } from '../game/esito.js';
import { apriFoglio, chiudiFoglio } from './fogli.js';
import { refreshBoardControls } from './comandi.js';
import { chiudiSceltaVecchia } from './board.js';
import { togliSponsor } from './cartello.js';
import { traduci } from '../lingue/lingua.js';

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

/** I video gia' visti su questo telefono, dal piu' lontano nel tempo. Senza memoria del browser valgono finche' si gioca. */
const CHIAVE_VISTI = 'scacchi-zerouno:video-visti';
let visti = null;

function leggiVisti() {
    if (visti) return visti;
    try { visti = JSON.parse(localStorage.getItem(CHIAVE_VISTI)); } catch { /* illeggibile: si ricomincia */ }
    if (!Array.isArray(visti)) visti = [];
    return visti;
}

/** Il piu' nuovo fra quelli mai visti; visti tutti, quello che non si vede da piu' tempo. */
export function scegliVideo(elenco, giaVisti) {
    const presenti = giaVisti.filter((id) => elenco.some((v) => v.id === id));
    return elenco.find((v) => !presenti.includes(v.id)) || elenco.find((v) => v.id === presenti[0]) || null;
}

/** Il video per questa partita, o per «Un altro video». */
export function prossimoVideo(elenco = ZEROUNO_VIDEOS) {
    const video = scegliVideo(elenco, leggiVisti());
    if (!video) return null;
    // Chi non e' piu' nell'elenco si dimentica: la lista non cresce mai
    visti = [...visti.filter((id) => id !== video.id && elenco.some((v) => v.id === id)), video.id];
    try { localStorage.setItem(CHIAVE_VISTI, JSON.stringify(visti)); } catch { /* memoria piena o spenta */ }
    return video;
}

/**
 * Il lettore arriva quando la pagina e' gia' al suo posto: caricarlo mentre tutto entra la fa
 * andare a scatti. Intanto nel riquadro si legge il cartello col titolo del video.
 */
const PRIMA_DEL_VIDEO_MS = 800;
/** «Un altro video»: il tempo di far tornare il cartello, col titolo nuovo. */
const CAMBIO_VIDEO_MS = 350;
/** Se il lettore non dice mai di aver finito (un pezzo fermo per strada), lo si mostra lo stesso. */
const AL_PIU_TARDI_MS = 6000;
/** Chiudendo, il film si spegne con la pagina che si dissolve (styles.css), non un attimo prima. */
const SI_DISSOLVE_MS = 260;
let attesaVideo = 0, giroVideo = 0;

/** Il film e' arrivato: il cartello gli lascia il posto (styles.css). */
function segnaPronto(si) {
    const video = document.querySelector('.zu-video');
    if (video) video.dataset.pronto = si;
}

/**
 * Un lettore nuovo ogni volta, non un altro indirizzo in quello di prima: cosi' nella cronologia
 * restava una pagina in piu' per ogni video, e «Indietro» sul telefono tornava al video.
 */
function cambiaLettore(indirizzo) {
    const vecchio = document.getElementById('zeroUnoYoutubeIframe');
    if (!vecchio) return;
    const nuovo = vecchio.cloneNode(false), mio = giroVideo;
    if (indirizzo) {
        // Chi finisce di caricare quando si e' gia' scelto un altro video non conta piu'
        const arrivato = () => { if (mio === giroVideo) segnaPronto('1'); };
        nuovo.src = indirizzo;
        nuovo.addEventListener('load', arrivato, { once: true });
        attesaVideo = setTimeout(arrivato, AL_PIU_TARDI_MS);
    } else nuovo.removeAttribute('src');
    vecchio.replaceWith(nuovo);
}

export function loadZeroUnoVideoInModal(videoObj, fra = CAMBIO_VIDEO_MS) {
    if (!videoObj) return;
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
    segnaPronto('');
    clearTimeout(attesaVideo);
    giroVideo++;
    attesaVideo = setTimeout(() => {
        // Dove il posto e' poco il video non c'e' (styles.css), e senza rete resta il cartello
        const schermo = document.querySelector('.zu-video__schermo');
        if (!schermo || !schermo.getClientRects().length || globalThis.navigator?.onLine === false) return;
        const iframe = document.getElementById('zeroUnoYoutubeIframe');
        if (iframe) iframe.title = `${traduci('Video')}: ${videoObj.title}`;
        cambiaLettore(`https://www.youtube.com/embed/${videoObj.id}?autoplay=1&mute=1&rel=0&playsinline=1&modestbranding=1`);
    }, fra);
    const canale = CHANNELS[videoObj.channel] || CHANNELS.zerouno;
    const subscribe = document.getElementById('subscribeChannelBtn');
    if (subscribe) subscribe.href = `${canale.url}?sub_confirmation=1`;
    if (directLink) directLink.href = `https://www.youtube.com/watch?v=${videoObj.id}`;
}

/** Chiudendo la pagina il video si ferma, audio compreso. */
function fermaVideo() {
    clearTimeout(attesaVideo);
    giroVideo++;
    const lettore = document.getElementById('zeroUnoYoutubeIframe');
    if (lettore) attesaVideo = setTimeout(() => { cambiaLettore(''); segnaPronto(''); }, SI_DISSOLVE_MS);
}

/** Cosa fa ripartire «Gioca ancora»: le parole che si leggevano durante la partita, o quelle del menu. */
function cheSiRigioca() {
    if (state.gameMode === 'online') return traduci(state.onlinePrivata ? 'Invita con un link' : 'Online con il mondo');
    const modo = document.getElementById('gameModePill');
    return modo ? modo.textContent : '';
}

/**
 * Quanto e' larga la barra di scorrimento del browser (sul telefono zero). Con la pagina aperta sparisce, perche'
 * la partita sotto non deve scorrere, e il suo posto resta vuoto: sezione 16 di styles.css.
 */
function misuraLaBarra() {
    const radice = document.documentElement;
    if (radice && radice.clientWidth) radice.style.setProperty('--barra-scorre', `${Math.max(0, window.innerWidth - radice.clientWidth)}px`);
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
    // Online l'altro puo' andarsene mentre qui si legge ancora il cartello dello sponsor
    togliSponsor();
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
    if (riga) riga.textContent = traduci('Partita finita');
    playChessSound('end');
    // Chi era sceso a leggere le mosse deve vedere la scacchiera: li' cade il re, e li' si apre la pagina
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' });

    const chi = { gameMode: state.gameMode, playerColor: state.playerColor, spectator: state.spectator, vincitore };
    const titolo = traduci(titoloEsito(chi));

    const headline = document.getElementById('gameStatusHeadline');
    if (headline) {
        headline.textContent = titolo;
        headline.dataset.state = 'over';
    }

    const titoloEl = document.getElementById('modalOutcomeTitle');
    titoloEl.textContent = titolo;
    titoloEl.dataset.esito = tonoEsito(chi);
    document.getElementById('modalOutcomeSubtitle').textContent = traduci(motivo);
    const ancora = document.getElementById('modalPlayAgainInfo');
    if (ancora) ancora.textContent = cheSiRigioca();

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
        loadZeroUnoVideoInModal(prossimoVideo(), PRIMA_DEL_VIDEO_MS);
        // Sul telefono la scacchiera piatta sale in cima: quanto, lo dice dove sta adesso
        const tavola = document.getElementById('boardWrapper');
        if (tavola && tavola.getBoundingClientRect) document.body.style.setProperty('--cima-tavola', `${Math.round(tavola.getBoundingClientRect().top + (window.scrollY || 0))}px`);
        misuraLaBarra();
        // Lo leggono il foglio di stile, che spegne nomi e comandi, e la scena in 3D, che mette il re nel posto libero
        document.body.dataset.fine = '1';
        apriFoglio('gameOverModal', { fuoco: scrive ? 'modalOutcomeTitle' : 'modalPlayAgainBtn', alChiudere: () => { delete document.body.dataset.fine; fermaVideo(); if (dopoIlFoglio) dopoIlFoglio(); } });
    };
    // Gia' adesso: la scena misura la pagina prima che si apra, per sapere dove mettere il re
    misuraLaBarra();
    if (!(finaleDiScena && finaleDiScena({ vincitore, tono: tonoEsito(chi) }, apri))) apri();
}

export function closeGameOverModal() {
    chiudiFoglio('gameOverModal');
}

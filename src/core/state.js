/**
 * STATO CONDIVISO DELL'APPLICAZIONE
 *
 * Nella versione monolitica queste erano variabili globali dentro un
 * unico `<script>`. Qui vivono in un solo oggetto `state`, importabile
 * da ogni modulo: i moduli ES esportano riferimenti in sola lettura,
 * quindi lo stato che cambia deve stare dentro un oggetto condiviso.
 *
 * Regola del progetto: si legge e si scrive sempre `state.campo`,
 * mai una copia locale del valore.
 */

import { ZeroUnoChessEngine } from '../engine/chess-engine.js';
import { DEFAULT_TIME_CONTROL_ID, timeControlById } from '../config/app.config.js';

/** Istanza unica del motore scacchistico per la partita in corso. */
export const chess = new ZeroUnoChessEngine();

/**
 * Mappa persistente delle 64 caselle del DOM.
 * Le caselle si costruiscono una volta sola e non si distruggono mai:
 * ricrearle durante un click interromperebbe il trascinamento.
 */
export const squareElementsMap = new Map();

/** Stato del trascinamento di un pezzo con il mouse. */
export const dragState = {
    active: false,
    isDraggingVisual: false,
    sourceSq: null,
    pieceKey: null,
    startX: 0,
    startY: 0,
    hoveredSq: null
};

/** Stato mutevole della partita, dell'interfaccia e della rete. */
export const state = {
    // --- Partita ---
    /** 'ai' | 'online' | 'local' | 'world-challenger' */
    gameMode: 'ai',
    /** Colore controllato da chi gioca su questo dispositivo: 'w' | 'b' */
    playerColor: 'w',
    /** Colore mostrato in basso sulla scacchiera: 'w' | 'b' */
    boardOrientation: 'w',
    /**
     * In due sullo stesso schermo la scacchiera si gira da sola verso chi
     * deve muovere. Spenta uno di fronte all'altro (startNewLocalGame).
     */
    localAutoFlip: true,
    /**
     * In due uno di fronte all'altro (4.12.2026): il telefono sta fermo sul
     * tavolo, i pezzi e la fascia di chi siede in alto sono girati verso di
     * lui. Nessuno gira il telefono e la scacchiera non si gira da sola.
     */
    facciaAFaccia: false,
    /** Livello del computer: 1 = facile, 2 = medio, 3 = difficile */
    aiDifficulty: 2,
    /** Il colore scelto contro il computer: 'w' | 'b' | 'random' */
    aiColorChoice: 'w',
    /**
     * L'allenatore (4.12.2026): contro il computer, consigli a ogni mossa,
     * il giudizio sulla mossa appena fatta e l'aiuto a richiesta.
     * Lo comanda ui/allenatore.js.
     */
    allenatore: false,
    /** Vero mentre l'allenatore aspetta «Riprova» o «Gioca così»: il computer non muove. */
    allenatoreAttende: false,
    /**
     * Le case che l'allenatore indica sulla scacchiera:
     * { aiuto: ['g1', 'f3'], pericolo: ['d5'] }.
     */
    segniAllenatore: { aiuto: [], pericolo: [] },
    /**
     * La veduta della pagina: 'menu' (si sceglie come giocare) o
     * 'partita'. Nel menu la scacchiera e' ferma: nessuno muove.
     * Parte da 'partita' perche' le prove fuori dal browser non hanno
     * menu; il gioco vero la porta a 'menu' all'apertura (main.js).
     */
    vista: 'partita',
    /** L'ultima partita online era su invito (stanza privata)? Serve a «Gioca ancora». */
    onlinePrivata: false,
    /** Vero mentre l'AI sta cercando la mossa: impedisce ricerche sovrapposte. */
    aiThinking: false,
    /** La posizione su cui l'AI sta pensando (FEN), o null. */
    aiThinkingFen: null,
    /**
     * Il numero della partita: cresce a ogni partita nuova e a ogni ripresa.
     * Una mossa del computer chiesta in una partita non vale nella partita
     * dopo, anche se comincia dalla stessa posizione (engine/ai.js,
     * revisione 4.12.2026).
     */
    partita: 0,
    matchEnded: false,

    // --- Interazione con la scacchiera ---
    selectedSquare: null,
    legalMovesForSelected: [],
    lastMoveSquares: { from: null, to: null },
    pendingPromotionMove: null,
    /**
     * Revisione di una mossa passata: { ply, game, from, to }.
     * null quando si guarda la partita vera. Il motore della revisione
     * e' separato: la partita non si tocca mai.
     */
    review: null,

    // --- Orologi ---
    /** Tempo di gioco scelto: vedi TIME_CONTROLS in config/app.config.js */
    timeControlId: DEFAULT_TIME_CONTROL_ID,
    whiteTimeSeconds: timeControlById(DEFAULT_TIME_CONTROL_ID).seconds,
    blackTimeSeconds: timeControlById(DEFAULT_TIME_CONTROL_ID).seconds,
    timerInterval: null,
    /** Partita senza orologio: quelle con l'allenatore, dove si impara con calma. */
    senzaOrologio: false,
    /** Orologio fermo per un momento: mentre l'allenatore aspetta una scelta. */
    orologioFermo: false,

    // --- Audio ---
    soundEnabled: true,
    moveSynth: null,

    // --- Video del canale ---
    lastPlayedVideoId: null,

    // --- Firebase e multiplayer ---
    db: null,
    auth: null,
    currentUser: null,
    currentMatchId: null,
    /** Vero mentre si entra in una stanza col suo codice: intanto il gioco non si ricarica da solo (core/update.js). */
    staEntrando: false,
    /**
     * Vero quando si e' entrati in una stanza che aveva gia' due
     * giocatori: si guarda la partita, non si muove niente.
     */
    spectator: false,
    activeMatchUnsubscribe: null,
    lobbyUnsubscribe: null,
    availableWaitingRooms: []
};

/**
 * RICERCA DELLA MOSSA MIGLIORE
 *
 * Modulo puro: non tocca il DOM e non conosce lo stato dell'applicazione.
 * Per questo gira sia nel thread principale sia dentro un Web Worker
 * (src/engine/ai.worker.js) e si puo' provare con `npm test`.
 *
 * Tecniche usate:
 * - minimax con potatura alfa-beta
 * - ordinamento delle mosse MVV-LVA (prima le catture che rendono di piu')
 * - ricerca di quiescenza: dopo l'ultimo livello continua solo sulle
 *   catture, cosi' l'AI non si ferma a meta' di uno scambio credendo di
 *   aver guadagnato un pezzo
 * - approfondimento progressivo con tetto di tempo: la ricerca scende di
 *   un livello alla volta e si ferma quando il tempo e' finito, tenendo
 *   la mossa migliore trovata fino a quel momento
 * - tavola di trasposizione: la stessa posizione raggiunta per strade
 *   diverse non si ricalcola, e la mossa che era risultata migliore si
 *   riprova per prima
 * - mosse killer e tabella della storia: una mossa tranquilla che ha
 *   gia' fatto saltare altri rami si riprova presto, anche dove non e'
 *   una cattura
 */

import { ZeroUnoChessEngine } from './chess-engine.js';
import { ScacchieraVeloce, riga, colonna, PEDONE, ALFIERE, TORRE, RE, NERO } from './scacchiera-veloce.js';

/** Valore dei pezzi in centesimi di pedone. */
export const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

/** Punteggio di uno scacco matto. Si riduce con la distanza, per preferire i matti brevi. */
export const MATE_SCORE = 99999;

/*
 * Tabelle posizionali, dal punto di vista del Bianco.
 * La prima riga e' la traversa 8, come l'indice di riga della scacchiera.
 * Per il Nero si specchiano in verticale.
 */
const PST = {
    p: [
        [0, 0, 0, 0, 0, 0, 0, 0],
        [50, 50, 50, 50, 50, 50, 50, 50],
        [10, 10, 20, 30, 30, 20, 10, 10],
        [5, 5, 10, 25, 25, 10, 5, 5],
        [0, 0, 0, 20, 20, 0, 0, 0],
        [5, -5, -10, 0, 0, -10, -5, 5],
        [5, 10, 10, -20, -20, 10, 10, 5],
        [0, 0, 0, 0, 0, 0, 0, 0]
    ],
    n: [
        [-50, -40, -30, -30, -30, -30, -40, -50],
        [-40, -20, 0, 0, 0, 0, -20, -40],
        [-30, 0, 10, 15, 15, 10, 0, -30],
        [-30, 5, 15, 20, 20, 15, 5, -30],
        [-30, 0, 15, 20, 20, 15, 0, -30],
        [-30, 5, 10, 15, 15, 10, 5, -30],
        [-40, -20, 0, 5, 5, 0, -20, -40],
        [-50, -40, -30, -30, -30, -30, -40, -50]
    ],
    b: [
        [-20, -10, -10, -10, -10, -10, -10, -20],
        [-10, 0, 0, 0, 0, 0, 0, -10],
        [-10, 0, 5, 10, 10, 5, 0, -10],
        [-10, 5, 5, 10, 10, 5, 5, -10],
        [-10, 0, 10, 10, 10, 10, 0, -10],
        [-10, 10, 10, 10, 10, 10, 10, -10],
        [-10, 5, 0, 0, 0, 0, 5, -10],
        [-20, -10, -10, -10, -10, -10, -10, -20]
    ],
    r: [
        [0, 0, 0, 0, 0, 0, 0, 0],
        [5, 10, 10, 10, 10, 10, 10, 5],
        [-5, 0, 0, 0, 0, 0, 0, -5],
        [-5, 0, 0, 0, 0, 0, 0, -5],
        [-5, 0, 0, 0, 0, 0, 0, -5],
        [-5, 0, 0, 0, 0, 0, 0, -5],
        [-5, 0, 0, 0, 0, 0, 0, -5],
        [0, 0, 0, 5, 5, 0, 0, 0]
    ],
    q: [
        [-20, -10, -10, -5, -5, -10, -10, -20],
        [-10, 0, 0, 0, 0, 0, 0, -10],
        [-10, 0, 5, 5, 5, 5, 0, -10],
        [-5, 0, 5, 5, 5, 5, 0, -5],
        [0, 0, 5, 5, 5, 5, 0, -5],
        [-10, 5, 5, 5, 5, 5, 0, -10],
        [-10, 0, 5, 0, 0, 0, 0, -10],
        [-20, -10, -10, -5, -5, -10, -10, -20]
    ],
    kMiddle: [
        [-30, -40, -40, -50, -50, -40, -40, -30],
        [-30, -40, -40, -50, -50, -40, -40, -30],
        [-30, -40, -40, -50, -50, -40, -40, -30],
        [-30, -40, -40, -50, -50, -40, -40, -30],
        [-20, -30, -30, -40, -40, -30, -30, -20],
        [-10, -20, -20, -20, -20, -20, -20, -10],
        [20, 20, 0, 0, 0, 0, 20, 20],
        [20, 30, 10, 0, 0, 10, 30, 20]
    ],
    kEnd: [
        [-50, -40, -30, -20, -20, -30, -40, -50],
        [-30, -20, -10, 0, 0, -10, -20, -30],
        [-30, -10, 20, 30, 30, 20, -10, -30],
        [-30, -10, 30, 40, 40, 30, -10, -30],
        [-30, -10, 30, 40, 40, 30, -10, -30],
        [-30, -10, 20, 30, 30, 20, -10, -30],
        [-30, -30, 0, 0, 0, 0, -30, -30],
        [-50, -30, -30, -30, -30, -30, -30, -50]
    ]
};

/*
 * TAVOLA DI TRASPOSIZIONE
 *
 * La stessa posizione si raggiunge per ordini di mosse diversi. Senza
 * memoria, la ricerca la ricalcola ogni volta da capo.
 *
 * Di ogni posizione si tiene: a che profondita' era stata cercata, il
 * punteggio, che genere di punteggio e' (esatto o solo un limite) e la
 * mossa che era risultata migliore.
 */
const TT_EXACT = 0;
const TT_LOWER = 1;  // il punteggio vero e' almeno questo
const TT_UPPER = 2;  // il punteggio vero e' al massimo questo

/** Oltre questo numero di posizioni in memoria la tavola riparte da zero. */
const TT_MAX_ENTRIES = 300000;

/*
 * Mezza ampiezza della finestra di sondaggio alla radice.
 *
 * I punteggi della valutazione sono tutti interi: la finestra
 * (metro - 1, metro + 1) contiene il solo punteggio del migliore.
 * Basta a distinguere peggiore (limite), pari esatto e forse
 * migliore, senza mai produrre un punteggio ambiguo.
 */
const ROOT_SCOUT_MARGIN = 1;

/*
 * ORDINE DI PROVA DELLE MOSSE
 *
 * La potatura alfa-beta rende quanto prima si prova la mossa giusta.
 * Le fasce sono distanti fra loro perche' il confronto resti leggibile:
 * nessun punteggio di una fascia puo' scavalcare quella sopra.
 */
const ORDER_TT_MOVE = 1000000;     // la mossa che la tavola ricorda
const ORDER_CAPTURE = 500000;      // catture, poi MVV-LVA fra loro
const ORDER_PROMOTION = 400000;    // promozioni
const ORDER_KILLER_FIRST = 300000; // mossa tranquilla che ha gia' tagliato qui
const ORDER_KILLER_SECOND = 290000;
const ORDER_HISTORY_MAX = 200000;  // tetto della tabella della storia

/** Quante mosse killer si ricordano per ogni livello di profondita'. */
const KILLERS_PER_PLY = 2;

/*
 * POTATURA DEL TRATTO NULLO
 *
 * Se in una posizione posso passare il tratto e una ricerca ridotta
 * dice che resto comunque fuori dalla finestra, una mossa vera lo
 * farebbe a maggior ragione: il ramo si taglia senza generare le mosse.
 * E' l'unico taglio del motore che rinuncia alla certezza: si paga nei
 * casi rari di zugzwang (dove muovere fa perdere), si guadagna un
 * fattore di ramificazione molto piu' basso, cioe' piu' profondita'
 * nello stesso tempo.
 */
const NULL_MOVE_REDUCTION = 2;  // R: livelli in meno nella ricerca di verifica
const NULL_MOVE_MIN_DEPTH = 3;  // sotto, il taglio rende poco e rischia troppo
// Sopra questa soglia il punteggio parla di matto: un matto non si
// dichiara ne' si nasconde con un tratto passato.
const NULL_MATE_BOUND = MATE_SCORE - 1000;

/**
 * Ricorda una mossa tranquilla che ha fatto saltare questo nodo.
 *
 * Una mossa che taglia in un ramo taglia spesso anche nei rami vicini,
 * alla stessa profondita': provarla subito fa risparmiare molto.
 */
function rememberKiller(ctx, ply, move) {
    const killers = ctx.killers;
    const slot = KILLERS_PER_PLY * ply;
    if (!killers || killers[slot] === pair(move)) return;
    killers[slot + 1] = killers[slot];
    killers[slot] = pair(move);
}

/**
 * Alza il punteggio di una mossa tranquilla che ha tagliato.
 *
 * Il peso cresce con il quadrato della profondita': un taglio trovato a
 * profondita' alta vale piu' di uno trovato vicino alle foglie.
 */
function bumpHistory(ctx, move, depth) {
    if (ctx.history) ctx.history[pair(move)] += depth * depth;
}

/*
 * I punteggi di matto contengono la distanza dalla radice. La stessa
 * posizione, raggiunta a profondita' diversa, ha distanze diverse:
 * in tavola il punteggio si salva contato dal nodo, non dalla radice.
 */
function scoreToTT(score, ply) {
    if (score >= MATE_SCORE - 1000) return score + ply;
    if (score <= -(MATE_SCORE - 1000)) return score - ply;
    return score;
}

function scoreFromTT(score, ply) {
    if (score >= MATE_SCORE - 1000) return score - ply;
    if (score <= -(MATE_SCORE - 1000)) return score + ply;
    return score;
}

/** Salva una posizione, senza scalzare un risultato piu' profondo. */
function storeTT(ctx, key, depth, flag, score, move) {
    const tt = ctx.tt;
    const previous = tt.get(key);

    if (previous && previous.depth > depth) return;
    if (!previous && tt.size >= TT_MAX_ENTRIES) tt.clear();

    tt.set(key, {
        depth,
        flag,
        score: scoreToTT(score, ctx.ply),
        move: move ? pair(move) : (previous ? previous.move : 0)
    });
}

/*
 * TERMINI POSIZIONALI OLTRE AI PEZZI
 *
 * Le tabelle PST dicono dove sta bene un pezzo da solo. Non dicono
 * niente su come i pezzi stanno insieme: un pedone isolato, una torre su
 * colonna aperta, il re scoperto. Sono i valori che un giocatore di club
 * guarda per primi.
 *
 * I pesi sono in centesimi di pedone e volutamente prudenti: un termine
 * posizionale troppo pesante fa giocare l'AI per la forma invece che per
 * la sostanza.
 */
const DOUBLED_PAWN = -12;      // per ogni pedone in piu' sulla stessa colonna
const ISOLATED_PAWN = -14;     // nessun pedone amico sulle colonne vicine
const ROOK_OPEN_FILE = 18;     // colonna senza pedoni
const ROOK_SEMI_OPEN_FILE = 9; // colonna senza pedoni propri
const BISHOP_PAIR = 32;        // i due alfieri che si coprono i colori
const KING_SHIELD_MISSING = -14; // colonna sguarnita davanti al re
const CONNECTED_PAWN = 7;      // pedone amico di fianco o a sostegno in diagonale

/** Pedone passato: vale secondo quanto e' avanzato (0 = casa di partenza). */
const PASSED_PAWN = [0, 12, 22, 40, 70, 110];

/*
 * FINALI CON PEDONI PASSATI
 *
 * Le partite che muoiono al limite delle 200 semimosse sono finali con
 * pezzi ancora in gioco che nessuno converte. A queste profondita' i
 * piani "porta il re sul pedone" e "cambia i pezzi e corri" non entrano
 * nell'orizzonte: serve un gradiente statico che li suggerisca alle
 * foglie, dove il motore arriva gia'.
 *
 * Tutti i termini dipendono solo da pezzi e tratto, che stanno entrambi
 * nell'impronta Zobrist: niente ply ne' contatore delle 50 mosse, cosi'
 * la tavola di trasposizione resta onesta.
 */
const PASSED_ENDGAME_SCALE = 0.5;    // a finale pieno il passato vale il 50% in piu'
const PASSED_OWN_KING = 4;           // per passo del proprio re dalla casa davanti al passato, per avanzata
const PASSED_ENEMY_KING = 4;         // lo stesso per il re avversario, in positivo quando sta lontano
const ROOK_BEHIND_PASSED = 14;       // torre propria dietro il passato; quella avversaria vale lo stesso in negativo
const PASSED_UNSTOPPABLE_BASE = 400; // regola del quadrato: il re avversario non lo prende piu'
const PASSED_UNSTOPPABLE_STEP = 30;  // in piu' per ogni passo gia' fatto: fra due corse vince la piu' corta

/*
 * FASE DELLA PARTITA
 *
 * Il re sta al riparo a medio gioco e al centro nel finale: due tabelle
 * opposte. Scegliere di colpo l'una o l'altra mette un gradino nella
 * valutazione, e una cattura sola puo' far saltare il punteggio del re
 * di quasi un pedone senza che sulla scacchiera sia cambiato niente per
 * il re. Fra le due tabelle si passa invece per gradi, in proporzione al
 * materiale pesante ancora in gioco.
 */
const PHASE_MIDDLEGAME = 3200; // materiale pesante delle due parti: medio gioco pieno
const PHASE_ENDGAME = 1300;    // sotto questa soglia il finale e' pieno

/*
 * SPINTA AL MATTO
 *
 * Con un re nudo davanti, materiale e tabelle non bastano: dicono che si
 * sta vincendo, non come si vince. Il motore vaga, arriva alla regola
 * delle 50 mosse e lì ogni mossa vale zero, compreso buttare la torre.
 *
 * Questi due termini danno alla ricerca una direzione da seguire anche
 * quando il matto e' fuori dal suo orizzonte: il re perdente verso il
 * bordo, il re vincente addosso. Valgono solo dove sono veri, cioe'
 * quando una parte e' avanti di almeno una torre e l'altra non ha
 * pedoni: con i pedoni in gioco spingere il re al bordo e' un consiglio
 * sbagliato.
 */
const MATE_DRIVE_EDGE = 12;  // per ogni passo del re perdente lontano dal centro
const MATE_DRIVE_CLOSE = 5;  // per ogni passo guadagnato dal re vincente

/*
 * Spazio di lavoro riusato a ogni valutazione.
 *
 * La valutazione gira a ogni foglia della ricerca: allocare sei array
 * per chiamata costerebbe piu' del calcolo. Il modulo non e' rientrante
 * e gira in un thread solo, quindi si possono riusare.
 *
 * Le colonne sono dieci, non otto: una in piu' per lato, sempre vuota, cosi'
 * chi guarda le colonne vicine non deve chiedersi se esistono.
 */
const whitePawnFiles = new Int8Array(10);
const blackPawnFiles = new Int8Array(10);
const whitePawnMaxRow = new Int8Array(10);  // pedone bianco piu' arretrato
const blackPawnMinRow = new Int8Array(10);  // pedone nero piu' arretrato
const occupied = new Uint8Array(64);        // le case con un pezzo, trovate al primo giro

/** Valore dei pezzi per codice (scacchiera-veloce.js): 1 pedone … 6 re. */
const VALUE = new Int32Array([
    0, PIECE_VALUES.p, PIECE_VALUES.n, PIECE_VALUES.b, PIECE_VALUES.r, PIECE_VALUES.q, PIECE_VALUES.k, 0
]);

/** Valore piu' tabella posizionale, gia' sommati, per pezzo e casa. Il re si calcola a parte. */
const PLACED = new Int32Array(16 * 192);
/** Le due tabelle del re, lette dal punto di vista di chi lo possiede. */
const KING_MIDDLE = new Int32Array(16 * 192);
const KING_END = new Int32Array(16 * 192);
for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
        const square = (r + 2) * 16 + c + 4;
        for (const color of [0, NERO]) {
            // Il Nero legge le stesse tabelle specchiate in verticale
            const row = color ? 7 - r : r;
            ['p', 'n', 'b', 'r', 'q'].forEach((type, i) => {
                PLACED[((i + 1) | color) * 192 + square] = PIECE_VALUES[type] + PST[type][row][c];
            });
            KING_MIDDLE[(RE | color) * 192 + square] = PST.kMiddle[row][c];
            KING_END[(RE | color) * 192 + square] = PST.kEnd[row][c];
        }
    }
}

/** Distanza fra due case in mosse di re. */
function kingDistance(r1, c1, r2, c2) {
    const dr = Math.abs(r1 - r2);
    const dc = Math.abs(c1 - c2);
    return dr > dc ? dr : dc;
}

/**
 * Prima torre sulla colonna dietro un pedone passato: +1 se propria,
 * -1 se avversaria, 0 se non c'e' o se un altro pezzo sta in mezzo.
 *
 * Regola di Tarrasch: la torre dietro il passato lo spinge senza
 * intralciarlo e guadagna case mentre avanza; davanti fa il contrario.
 */
function rookBehindPasser(g, color, square) {
    const step = color ? -16 : 16; // dietro un pedone bianco = verso la riga 7
    let s = square + step;
    while (g[s] === 0) s += step;
    if (g[s] === (TORRE | color)) return 1;
    return g[s] === (TORRE | (color ^ NERO)) ? -1 : 0;
}

/**
 * Quanto il re perdente e' lontano dal centro: 1 al centro, 7 sul bordo.
 * Sul bordo ha meno case per scappare, e lungo il bordo si da' matto.
 *
 * Si prende la maggiore delle due distanze, non la somma. La somma
 * distinguerebbe l'angolo dal bordo, e con i due alfieri il matto si da'
 * solo in un angolo: sembra la cosa giusta, ma misurata va peggio.
 * Portare il re verso l'angolo allunga la strada e con la donna fa
 * sfiorare lo stallo. Chi ci riprova lo misuri su tutte le famiglie di
 * matto, non solo sugli alfieri.
 */
function distanceFromCentre(r, c) {
    return Math.max(Math.abs(2 * r - 7), Math.abs(2 * c - 7));
}

/**
 * Riparo del re: quante delle tre colonne intorno al re hanno ancora un
 * pedone amico subito davanti. Conta solo a medio gioco: nel finale il
 * re deve uscire, non nascondersi.
 */
function kingShieldPenalty(g, color, square) {
    const ahead = color ? 16 : -16;
    const pawn = PEDONE | color;
    let missing = 0;

    for (let s = square - 1; s <= square + 1; s++) {
        if (((s & 15) - 4) >>> 0 > 7) continue; // fuori dalla scacchiera, di lato
        if (g[s + ahead] !== pawn && g[s + 2 * ahead] !== pawn) missing++;
    }

    return missing * KING_SHIELD_MISSING;
}

/**
 * Valuta la posizione dal punto di vista del Bianco.
 * Positivo: sta meglio il Bianco. Negativo: sta meglio il Nero.
 *
 * Qui non si controlla il matto: per riconoscerlo bisogna generare tutte
 * le mosse, e questa funzione viene chiamata a ogni foglia della ricerca.
 * Matto e stallo li riconosce minimax, che la lista ce l'ha gia' in mano.
 *
 * @param {ScacchieraVeloce} b
 * @returns {number}
 */
function evaluateBoard(b) {
    const g = b.g;

    /*
     * Un giro solo per tutto quello che serve prima di valutare i pezzi
     * uno per uno: la fase della partita, chi e' avanti, chi ha pedoni, dove
     * stanno e quali case sono occupate.
     */
    let whiteMaterial = 0;
    let blackMaterial = 0;
    let whitePieces = 0; // pezzi non pedone per colore: serve alla regola del quadrato
    let blackPieces = 0;
    let whitePawns = 0;
    let blackPawns = 0;
    let count = 0;

    for (let f = 0; f < 10; f++) {
        whitePawnFiles[f] = 0;
        blackPawnFiles[f] = 0;
        whitePawnMaxRow[f] = -1;
        blackPawnMinRow[f] = 8;
    }

    for (let r = 0, start = 36; r < 8; r++, start += 16) {
        for (let c = 0; c < 8; c++) {
            const p = g[start + c];
            if (p === 0) continue;
            occupied[count++] = start + c;

            const type = p & 7;
            if (type === RE) continue;

            if (type === PEDONE) {
                if (p & NERO) {
                    blackPawns++;
                    blackPawnFiles[c + 1]++;
                    if (r < blackPawnMinRow[c + 1]) blackPawnMinRow[c + 1] = r;
                } else {
                    whitePawns++;
                    whitePawnFiles[c + 1]++;
                    if (r > whitePawnMaxRow[c + 1]) whitePawnMaxRow[c + 1] = r;
                }
            } else if (p & NERO) {
                blackPieces += VALUE[type];
            } else {
                whitePieces += VALUE[type];
            }
        }
    }
    whiteMaterial = whitePieces + whitePawns * PIECE_VALUES.p;
    blackMaterial = blackPieces + blackPawns * PIECE_VALUES.p;

    // 1 = medio gioco pieno, 0 = finale pieno, in mezzo si passa per gradi
    const phase = Math.max(0, Math.min(1,
        (whitePieces + blackPieces - PHASE_ENDGAME) / (PHASE_MIDDLEGAME - PHASE_ENDGAME)));

    // 1 = finale pieno: i termini dei passati pesano in proporzione
    const endgame = 1 - phase;

    const whiteKingRow = riga(b.reBianco), whiteKingCol = colonna(b.reBianco);
    const blackKingRow = riga(b.reNero), blackKingCol = colonna(b.reNero);

    let score = 0;
    let whiteBishops = 0;
    let blackBishops = 0;

    for (let i = 0; i < count; i++) {
        const square = occupied[i];
        const p = g[square];
        const type = p & 7;
        const color = p & NERO;
        const isWhite = color === 0;
        let value;

        if (type === RE) {
            // Fra riparo e centro si passa per gradi, non di colpo
            value = PIECE_VALUES.k + Math.round(
                KING_MIDDLE[p * 192 + square] * phase + KING_END[p * 192 + square] * (1 - phase));
            // Il riparo conta quanto la partita e' ancora di medio gioco
            if (phase > 0) value += Math.round(kingShieldPenalty(g, color, square) * phase);
        } else {
            value = PLACED[p * 192 + square];
        }

        if (type === PEDONE) {
            const r = riga(square), c = colonna(square), f = c + 1;
            const own = isWhite ? whitePawnFiles : blackPawnFiles;

            if (own[f] > 1) value += DOUBLED_PAWN;

            if (own[f - 1] === 0 && own[f + 1] === 0) {
                value += ISOLATED_PAWN;
            } else {
                /*
                 * Un pedone e' collegato quando ha un pedone amico di fianco o a
                 * sostegno in diagonale dietro. Due pedoni collegati si difendono
                 * fra loro e avanzano insieme; un pedone solo va difeso con i pezzi.
                 * E' il rovescio del pedone isolato: qui si premia la catena.
                 */
                const behind = square + (isWhite ? 16 : -16);
                if (g[square - 1] === p || g[square + 1] === p || g[behind - 1] === p || g[behind + 1] === p) {
                    value += CONNECTED_PAWN;
                }
            }

            /*
             * Un pedone e' passato quando nessun pedone avversario puo' piu'
             * fermarlo: ne' sulla sua colonna ne' sulle due vicine.
             */
            const passed = isWhite
                ? blackPawnMinRow[f - 1] >= r && blackPawnMinRow[f] >= r && blackPawnMinRow[f + 1] >= r
                : whitePawnMaxRow[f - 1] <= r && whitePawnMaxRow[f] <= r && whitePawnMaxRow[f + 1] <= r;

            if (passed) {
                // Quante traverse ha gia' percorso, dalla sua casa di partenza
                const advance = isWhite ? 6 - r : r - 1;
                const ownKingRow = isWhite ? whiteKingRow : blackKingRow;
                const ownKingCol = isWhite ? whiteKingCol : blackKingCol;
                const enemyKingRow = isWhite ? blackKingRow : whiteKingRow;
                const enemyKingCol = isWhite ? blackKingCol : whiteKingCol;

                if (advance > 0 && advance < PASSED_PAWN.length) {
                    // A medio gioco un passato e' una promessa, nel finale
                    // e' il piano della partita: il valore sale con endgame.
                    let passer = PASSED_PAWN[advance] * (1 + PASSED_ENDGAME_SCALE * endgame);

                    /*
                     * La corsa si gioca sulla casa davanti al pedone: il
                     * proprio re vicino lo scorta, quello avversario
                     * vicino lo blocca. Pesa con l'avanzata, perche' la
                     * scorta di un passato arretrato non vale il viaggio
                     * del re, e con endgame: a medio gioco quasi niente.
                     */
                    const frontRow = isWhite ? r - 1 : r + 1;
                    passer += endgame * advance * (
                        PASSED_ENEMY_KING * kingDistance(enemyKingRow, enemyKingCol, frontRow, c)
                        - PASSED_OWN_KING * kingDistance(ownKingRow, ownKingCol, frontRow, c));

                    // Arrotondamento su valori identici allo specchio: i due
                    // colori si annullano esatti e il totale resta intero.
                    value += Math.round(passer);

                    value += ROOK_BEHIND_PASSED * rookBehindPasser(g, color, square);
                }

                /*
                 * Regola del quadrato: se l'avversario non ha pezzi e il
                 * suo re, contando chi muove, non raggiunge piu' la casa
                 * di promozione, il pedone promuove da solo. Il premio
                 * sta sotto donna meno pedone (800), cosi' promuovere
                 * davvero conviene sempre; e sotto i due passi dalla
                 * promozione non entra: li' la variante concreta la vede
                 * la ricerca, e il premio farebbe preferire la promessa
                 * alla promozione (il test della sottopromozione a
                 * stallo sorveglia proprio questo).
                 */
                if ((isWhite ? blackPieces : whitePieces) === 0) {
                    const promoRow = isWhite ? 0 : 7;
                    // Dalla casa di partenza il pedone parte col doppio passo
                    const steps = isWhite ? (r === 6 ? 5 : r) : (r === 1 ? 5 : 7 - r);
                    if (steps >= 2) {
                        // Chi muove guadagna un tempo nella corsa
                        const tempo = b.turno === color ? 1 : 0;
                        const chase = kingDistance(enemyKingRow, enemyKingCol, promoRow, c);
                        if (chase > steps - tempo) {
                            value += PASSED_UNSTOPPABLE_BASE
                                + PASSED_UNSTOPPABLE_STEP * (5 - steps);
                        }
                    }
                }
            }
        } else if (type === TORRE) {
            const f = colonna(square) + 1;
            if ((isWhite ? whitePawnFiles : blackPawnFiles)[f] === 0) {
                value += (isWhite ? blackPawnFiles : whitePawnFiles)[f] === 0 ? ROOK_OPEN_FILE : ROOK_SEMI_OPEN_FILE;
            }
        } else if (type === ALFIERE) {
            if (isWhite) whiteBishops++;
            else blackBishops++;
        }

        score += isWhite ? value : -value;
    }

    if (whiteBishops >= 2) score += BISHOP_PAIR;
    if (blackBishops >= 2) score -= BISHOP_PAIR;

    /*
     * Spinta al matto: vale solo quando una parte e' avanti di almeno una
     * torre e la parte debole non ha pedoni. Sono le posizioni dove il
     * materiale ha gia' deciso la partita e manca solo la tecnica.
     */
    const edge = whiteMaterial - blackMaterial;
    if (Math.abs(edge) >= PIECE_VALUES.r && (edge > 0 ? blackPawns : whitePawns) === 0) {
        // Distanza fra i re: da 14 (lontanissimi) a 2 (addosso)
        const between = Math.abs(whiteKingRow - blackKingRow) + Math.abs(whiteKingCol - blackKingCol);
        const drive = (edge > 0
            ? distanceFromCentre(blackKingRow, blackKingCol)
            : distanceFromCentre(whiteKingRow, whiteKingCol)) * MATE_DRIVE_EDGE
            + (14 - between) * MATE_DRIVE_CLOSE;

        score += edge > 0 ? drive : -drive;
    }

    return score;
}

/** La scacchiera su cui si pensa: quella ricevuta, o la copia veloce di una partita. */
const veloce = (game) => (game instanceof ScacchieraVeloce ? game : ScacchieraVeloce.da(game));

/**
 * Valuta la posizione di una partita dal punto di vista del Bianco.
 * @param {ZeroUnoChessEngine|ScacchieraVeloce} game
 * @returns {number}
 */
export function evaluatePosition(game) {
    return evaluateBoard(veloce(game));
}

/**
 * Patta riconoscibile senza generare le mosse: materiale insufficiente,
 * regola delle 50 mosse, ripetizione.
 *
 * Lo stallo non e' qui: per riconoscerlo serve la lista delle mosse,
 * che chi chiama genera comunque. E il matto dato con la centesima semimossa
 * resta matto (23.12.2026).
 *
 * @param {ScacchieraVeloce} b
 * @returns {boolean}
 */
function isDrawByRule(b) {
    if (b.materialeInsufficiente() || b.ripetuta()) return true;
    return b.mezze >= 100 && !(b.scacco() && b.genera(moveLists[b.n]) === 0);
}

/**
 * Dice se in questa posizione il tratto nullo si puo' tentare.
 *
 * Due esclusioni, tutte e due per lo zugzwang:
 * - il lato al tratto ha solo re e pedoni, o un pezzo solo in piu':
 *   li' l'obbligo di muovere decide le partite, e passare il tratto
 *   "gratis" fa sembrare tenibili posizioni perse. Con un pezzo solo si
 *   controlla dal 23.12.2026: prima il Medio non vedeva un matto in due
 *   mosse. Costa il 5% di nodi in piu', il 13% nei finali;
 * - la posizione e' quella della spinta al matto (una parte avanti di
 *   almeno una torre, l'altra senza pedoni, stessa condizione di
 *   evaluateBoard): li' la valutazione e' gonfiata apposta per dare
 *   una direzione, e i finali senza pedoni sono la casa di zugzwang e
 *   stallo. Cosi' i due meccanismi non si pestano i piedi.
 */
function nullMovePruningAllowed(b) {
    const g = b.g;
    let sidePieces = 0;     // pezzi non pedone del lato al tratto
    let edge = 0;           // materiale del Bianco meno quello del Nero
    let whitePawns = 0;
    let blackPawns = 0;

    for (let r = 0, start = 36; r < 8; r++, start += 16) {
        for (let s = start; s < start + 8; s++) {
            const p = g[s];
            const type = p & 7;
            if (p === 0 || type === RE) continue;

            if (type === PEDONE) {
                if (p & NERO) blackPawns++;
                else whitePawns++;
            } else if ((p & NERO) === b.turno) {
                sidePieces++;
            }
            edge += p & NERO ? -VALUE[type] : VALUE[type];
        }
    }

    if (sidePieces <= 1) return false;

    // Il gate della spinta al matto, identico a quello della valutazione
    return Math.abs(edge) < PIECE_VALUES.r || (edge > 0 ? blackPawns : whitePawns) !== 0;
}

/*
 * Un elenco di mosse e di punteggi per ogni livello, creati una volta sola: mentre
 * scende, la ricerca non lascia dietro di se' niente da buttare.
 */
const moveLists = Array.from({ length: 128 }, () => new Int32Array(256));
const moveScores = Array.from({ length: 128 }, () => new Int32Array(256));

/** Partenza e arrivo di una mossa, senza il resto: cosi' le ricordano tavola, killer e storia. */
const pair = (m) => m & 0xFFFF;

/**
 * Da' un punteggio alle mosse per far scattare prima la potatura.
 * MVV-LVA: cattura il pezzo piu' prezioso con il pezzo meno prezioso.
 *
 * @param {Int32Array} g        la scacchiera
 * @param {Int32Array} moves
 * @param {Int32Array} scores   dove scrivere i punteggi
 * @param {number} count
 * @param {number} ttMove       mossa ricordata dalla tavola, 0 se non c'e'
 * @param {object|null} ctx     Serve per killer e storia: senza, si ordina
 *                              solo per tavola, catture e promozioni.
 * @param {number} ply          Profondita' del nodo, per le mosse killer.
 */
function scoreMoves(g, moves, scores, count, ttMove = 0, ctx = null, ply = 0) {
    const killers = (ctx && ctx.killers) || null;
    const history = (ctx && ctx.history) || null;

    for (let i = 0; i < count; i++) {
        const m = moves[i];
        const key = pair(m);
        let priority = 0;

        if (key === ttMove) {
            priority = ORDER_TT_MOVE;
        } else {
            const captured = (m >> 16) & 7;
            if (captured) priority += ORDER_CAPTURE + VALUE[captured] - VALUE[g[m & 255] & 7];
            if ((m >> 20) & 7) priority += ORDER_PROMOTION;

            // Mossa tranquilla: valgono i ricordi delle ricerche precedenti
            if (priority === 0 && killers) {
                if (killers[2 * ply] === key) priority = ORDER_KILLER_FIRST;
                else if (killers[2 * ply + 1] === key) priority = ORDER_KILLER_SECOND;
            }
            if (priority === 0 && history) priority = Math.min(history[key], ORDER_HISTORY_MAX);
        }
        scores[i] = priority;
    }
}

/**
 * Porta al posto i la mossa migliore fra quelle che restano; a pari punteggio
 * vale l'ordine di partenza. Quasi sempre bastano le prime: ordinarle tutte
 * prima di cominciare era lavoro buttato.
 */
function nextMove(moves, scores, i, count) {
    let best = i;
    for (let k = i + 1; k < count; k++) if (scores[k] > scores[best]) best = k;
    const move = moves[best];
    const score = scores[best];
    for (let k = best; k > i; k--) {
        moves[k] = moves[k - 1];
        scores[k] = scores[k - 1];
    }
    moves[i] = move;
    scores[i] = score;
    return move;
}

/**
 * Ricerca di quiescenza: prosegue solo sulle catture, per non valutare
 * una posizione a meta' di uno scambio.
 */
function quiescence(b, alpha, beta, pliesLeft, ctx) {
    ctx.nodes++;

    const standPat = evaluateBoard(b);
    if (pliesLeft <= 0) return standPat;

    if (ctx.deadline && (ctx.nodes & 255) === 0 && Date.now() > ctx.deadline) {
        ctx.timedOut = true;
        return standPat;
    }

    const isMaximizing = b.turno === 0;
    if (isMaximizing) {
        if (standPat >= beta) return beta;
        if (standPat > alpha) alpha = standPat;
    } else {
        if (standPat <= alpha) return alpha;
        if (standPat < beta) beta = standPat;
    }

    const moves = moveLists[b.n];
    const scores = moveScores[b.n];
    const count = b.genera(moves, true);
    scoreMoves(b.g, moves, scores, count);

    for (let i = 0; i < count; i++) {
        const m = nextMove(moves, scores, i, count);
        b.muovi(m);
        const value = quiescence(b, alpha, beta, pliesLeft - 1, ctx);
        b.togli(m);

        if (isMaximizing) {
            if (value > alpha) alpha = value;
        } else if (value < beta) {
            beta = value;
        }
        if (beta <= alpha) break;
    }

    return isMaximizing ? alpha : beta;
}

/**
 * Minimax con potatura alfa-beta.
 *
 * @param {ZeroUnoChessEngine|ScacchieraVeloce} game
 * @param {number} depth            Livelli ancora da esplorare.
 * @param {number} alpha
 * @param {number} beta
 * @param {boolean} isMaximizing    true quando tocca al Bianco.
 * @param {object} ctx              { deadline, quiescencePlies, ply, nodes, exact }
 * @returns {number}
 */
export function minimax(game, depth, alpha, beta, isMaximizing, ctx) {
    return search(veloce(game), depth, alpha, beta, ctx);
}

function search(b, depth, alpha, beta, ctx) {
    ctx.nodes++;

    /*
     * Patte che non dipendono dalle mosse disponibili: costano poco.
     * Vanno controllate prima della tavola, perche' la patta per
     * ripetizione dipende dalla partita giocata, non dalla sola
     * posizione.
     */
    if (isDrawByRule(b)) return 0;

    const isMaximizing = b.turno === 0;
    const alphaOriginal = alpha;
    const betaOriginal = beta;
    const key = b.impronta();
    let ttMove = 0;

    const entry = ctx.tt.get(key);
    if (entry) {
        ttMove = entry.move;
        if (entry.depth >= depth) {
            const score = scoreFromTT(entry.score, ctx.ply);
            if (entry.flag === TT_EXACT) return score;
            if (entry.flag === TT_LOWER && score >= beta) return score;
            if (entry.flag === TT_UPPER && score <= alpha) return score;
        }
    }

    if (depth === 0) return quiescence(b, alpha, beta, ctx.quiescencePlies, ctx);

    // Ogni tanto controlla il tempo: fermarsi e' meglio che far aspettare.
    if (ctx.deadline && (ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) {
        ctx.timedOut = true;
        return evaluateBoard(b);
    }

    const moves = moveLists[b.n];
    const scores = moveScores[b.n];
    const count = b.genera(moves);
    const inCheck = b.inScacco;

    /*
     * Niente mosse legali: o e' matto, o e' stallo. Si riconosce qui,
     * dove la lista delle mosse e' gia' pronta, invece di far
     * rigenerare tutto da capo.
     */
    if (count === 0) {
        if (!inCheck) return 0;
        return isMaximizing ? -(MATE_SCORE - ctx.ply) : (MATE_SCORE - ctx.ply);
    }

    /*
     * TRATTO NULLO. Sta DOPO il controllo "niente mosse legali" per una
     * ragione di correttezza trovata in revisione: in uno stallo il
     * nullo inventerebbe un tempo che non esiste, e la ricerca ridotta,
     * cieca allo stallo alle sue spalle, certificherebbe come decisa
     * una posizione che vale 0. Da qui in giu' il lato al tratto ha
     * almeno una mossa vera.
     * La radice non e' toccata: al primo livello sotto chooseMove la
     * finestra e' piena, |limite| e' infinito e il tentativo non parte
     * nemmeno, quindi ogni mossa di radice resta cercata a finestra
     * piena come prima.
     * Le guardie stanno in ordine di costo, dalla piu' economica.
     */
    if (depth >= NULL_MOVE_MIN_DEPTH && ctx.nullBanPly !== ctx.ply && !ctx.exact) {
        // Il taglio restituisce il limite della finestra: se quel
        // limite e' infinito o parla di matto, niente tratto nullo.
        const cutLimit = isMaximizing ? beta : alpha;

        if (Math.abs(cutLimit) < NULL_MATE_BOUND && !inCheck && nullMovePruningAllowed(b)) {
            /*
             * Il tentativo ha senso solo se la valutazione ferma sta
             * gia' oltre la finestra: altrimenti la ricerca ridotta
             * sarebbe tempo perso quasi certo.
             */
            const standPat = evaluateBoard(b);
            const alreadyOutside = isMaximizing ? standPat >= beta : standPat <= alpha;

            if (alreadyOutside) {
                b.passa();
                const previousBan = ctx.nullBanPly;
                ctx.ply++;
                // Il figlio diretto non puo' rispondere con un altro
                // nullo: due tratti passati di fila non provano niente.
                ctx.nullBanPly = ctx.ply;
                const value = isMaximizing
                    ? search(b, depth - 1 - NULL_MOVE_REDUCTION, beta - 1, beta, ctx)
                    : search(b, depth - 1 - NULL_MOVE_REDUCTION, alpha, alpha + 1, ctx);
                ctx.nullBanPly = previousBan;
                ctx.ply--;
                b.riprendi();

                /*
                 * Fail-hard: si restituisce il limite della finestra,
                 * mai il punteggio della ricerca ridotta. Cosi' nessun
                 * numero nato da un tratto passato circola nel motore
                 * ne' finisce in tavola (il ritorno salta lo storeTT
                 * di questo nodo). Su timeout il valore e' spazzatura
                 * e si butta: la funzione prosegue per la via normale.
                 */
                if (!ctx.timedOut) {
                    if (isMaximizing && value >= beta) return beta;
                    if (!isMaximizing && value <= alpha) return alpha;
                }
            }
        }
    }

    scoreMoves(b.g, moves, scores, count, ttMove, ctx, ctx.ply);

    let best = isMaximizing ? -Infinity : Infinity;
    let bestMoveHere = 0;

    for (let i = 0; i < count; i++) {
        const m = nextMove(moves, scores, i, count);
        b.muovi(m);
        ctx.ply++;
        const value = search(b, depth - 1, alpha, beta, ctx);
        ctx.ply--;
        b.togli(m);

        if (isMaximizing) {
            if (value > best) { best = value; bestMoveHere = m; }
            if (value > alpha) alpha = value;
        } else {
            if (value < best) { best = value; bestMoveHere = m; }
            if (value < beta) beta = value;
        }
        if (beta <= alpha) {
            /*
             * Una cattura che taglia si ritrova da sola nell'ordinamento:
             * si ricordano solo le mosse tranquille, che altrimenti
             * finirebbero in fondo alla lista.
             */
            if (!((m >> 16) & 15)) {
                rememberKiller(ctx, ctx.ply, m);
                bumpHistory(ctx, m, depth);
            }
            break;
        }
        if (ctx.timedOut) break;
    }

    /*
     * Un giro interrotto dal tempo non si salva: il punteggio non e'
     * stato cercato fino in fondo e inquinerebbe le ricerche successive.
     */
    if (!ctx.timedOut) {
        let flag = TT_EXACT;
        if (best <= alphaOriginal) flag = TT_UPPER;
        else if (best >= betaOriginal) flag = TT_LOWER;
        storeTT(ctx, key, depth, flag, best, bestMoveHere);
    }

    return best;
}

/** Impostazioni di ricerca per ciascun livello di difficolta'. */
export const LEVELS = {
    1: { label: 'Principiante', maxDepth: 1, quiescencePlies: 0, timeBudgetMs: 150, blunderChance: 0.35 },
    /*
     * Fino al 23.12.2026 i tetti erano 900 e 2200 ms. Sulla scacchiera veloce il Medio
     * finisce quasi sempre in meno di 100, e al Difficile ne bastano 800 per guardare
     * piu' lontano di prima.
     *
     * exact: niente tratto nullo, le quattro semimosse si guardano tutte. A questa
     * profondita' il taglio finiva dritto nelle catture, e un matto in due mosse
     * restava nascosto a chi stava gia' stravincendo. Con questo livello guarda anche
     * l'allenatore: se dice che il matto c'era, deve averlo visto.
     */
    2: { label: 'Club', maxDepth: 4, quiescencePlies: 2, timeBudgetMs: 500, blunderChance: 0, exact: true },
    3: { label: 'Maestro', maxDepth: 8, quiescencePlies: 2, timeBudgetMs: 800, blunderChance: 0 }
};

/**
 * Un giro interrotto dal tempo si butta: tutto quello che ha speso e' solo attesa.
 * Se l'ultimo giro e' costato x, il prossimo costa almeno una volta e mezza tanto
 * (di solito il triplo): se non ci sta, si risponde subito, con la stessa mossa.
 */
const NEXT_ROUND_COST = 1.5;

/**
 * Sceglie la mossa per la posizione data.
 *
 * @param {string} fen              Posizione di partenza.
 * @param {number} level            1, 2 o 3.
 * @param {object} [options]        { timeBudgetMs, positionHistory }.
 *                                  positionHistory e' il conteggio delle
 *                                  posizioni gia' viste nella partita:
 *                                  senza, l'AI non sa di stare ripetendo.
 * @returns {{from: string, to: string, promotion: string, score: number, depth: number, nodes: number, elapsedMs: number}|null}
 */
export function chooseMove(fen, level = 2, options = {}) {
    const settings = LEVELS[level] || LEVELS[2];
    const timeBudgetMs = options.timeBudgetMs ?? settings.timeBudgetMs;

    // La posizione la legge il motore delle regole: se per lui non sta in piedi, non si pensa
    const game = new ZeroUnoChessEngine();
    if (!game.load(fen)) return null;

    // La partita giocata finora: cosi' la ripetizione vale come patta
    if (options.positionHistory) game.seedPositionCounts(options.positionHistory);

    const b = ScacchieraVeloce.da(game);
    const legalMoves = new Int32Array(256);
    const legalScores = new Int32Array(256);
    const legalCount = b.genera(legalMoves);
    if (legalCount === 0) return null;

    const startedAt = Date.now();
    const deadline = startedAt + timeBudgetMs;
    /*
     * Profondita' minima (la chiede engine/ai.js): i giri fino a li' hanno
     * fino a quattro volte il tempo. Per l'allenatore, perche' una ricerca
     * «piu' a fondo» che si ferma alla profondita' di prima non vede niente
     * di nuovo (revisione 4.12.2026). Per il computer, perche' su un telefono
     * occupato in altro il tempo passa anche senza pensare, e uscivano mosse
     * giocate alla cieca (23.12.2026).
     */
    const minDepth = Math.min(options.minDepth || 0, settings.maxDepth);
    const isMaximizing = b.turno === 0;

    const answer = (move, score, depth, nodes) => {
        let { from, to, promotion } = ScacchieraVeloce.scrivi(move);
        // L'ultima parola e' del motore delle regole: una mossa che lui rifiutasse
        // lascerebbe la partita ferma, con il computer che non muove piu'
        const permesse = game.moves();
        if (!permesse.some((m) => m.from === from && m.to === to && m.promotion === promotion)) ({ from, to, promotion } = permesse[0]);
        return { from, to, promotion: promotion || 'q', score, depth, nodes, elapsedMs: Date.now() - startedAt };
    };

    // Livello 1: gioca d'istinto, e ogni tanto sbaglia apposta.
    if (level === 1 && Math.random() < settings.blunderChance) {
        return answer(legalMoves[Math.floor(Math.random() * legalCount)], 0, 0, 0);
    }

    let bestMove = legalMoves[0];
    let bestScore = isMaximizing ? -Infinity : Infinity;

    // Prima le catture che rendono di piu' e le promozioni, poi le altre
    scoreMoves(b.g, legalMoves, legalScores, legalCount);
    const ordered = [];
    for (let i = 0; i < legalCount; i++) ordered.push(nextMove(legalMoves, legalScores, i, legalCount));

    /*
     * Tavola, killer e storia vivono per tutta la scelta della mossa: il
     * giro a profondita' 4 riusa quello che ha imparato il giro a
     * profondita' 3.
     */
    const tt = new Map();
    const killers = new Int32Array(KILLERS_PER_PLY * moveLists.length);
    const history = new Int32Array(65536);
    let reachedDepth = 0;
    let totalNodes = 0;

    // Approfondimento progressivo: ogni giro scende di un livello.
    for (let depth = 1; depth <= settings.maxDepth; depth++) {
        const roundStartedAt = Date.now();
        const ctx = {
            deadline: depth <= minDepth ? startedAt + 4 * timeBudgetMs : deadline,
            quiescencePlies: settings.quiescencePlies,
            exact: Boolean(settings.exact),
            ply: 0,
            nodes: 0,
            timedOut: false,
            nullBanPly: -1, // ply dove il tratto nullo e' vietato (risposta a un nullo)
            tt,
            killers,
            history
        };

        let roundBest = 0;
        let roundScore = isMaximizing ? -Infinity : Infinity;
        const equallyGood = [];

        // La mossa migliore del giro precedente si prova per prima.
        const first = ordered.findIndex((m) => pair(m) === pair(bestMove));
        const thisRound = first > 0 ? [ordered[first], ...ordered.slice(0, first), ...ordered.slice(first + 1)] : ordered;

        /*
         * Alla radice nessun limite deve mai passare per un punteggio:
         * un ramo potato restituisce un limite, e un limite scambiato
         * per il punteggio della mossa fa giocare una mossa qualunque
         * con il punteggio del matto trovato da un'altra (e' gia'
         * successo in questo progetto).
         *
         * Percio' la prima mossa del giro si cerca a finestra piena e
         * stabilisce il metro. Le altre passano prima da una finestra
         * di tre punti attorno al metro, che puo' solo dire: peggiore
         * (limite, si scarta senza usarlo), pari esatto (entra fra le
         * mosse di pari punteggio), o forse migliore. Solo in questo
         * ultimo caso la mossa si ricerca a finestra piena, e nel
         * confronto entra soltanto quel punteggio pieno. Ogni numero
         * che tocca roundScore o equallyGood resta cosi' un punteggio
         * vero, come prima: cambia solo quanto costa scartare le
         * mosse peggiori.
         */
        for (const m of thisRound) {
            b.muovi(m);
            ctx.ply++;
            let score;
            if (roundBest === 0) {
                // La prima mossa del giro: finestra piena, punteggio esatto.
                score = search(b, depth - 1, -Infinity, Infinity, ctx);
            } else {
                score = search(b, depth - 1, roundScore - ROOT_SCOUT_MARGIN, roundScore + ROOT_SCOUT_MARGIN, ctx);
                // Il sondaggio dice "forse migliore": solo il punteggio
                // pieno puo' entrare nel confronto. Col tempo scaduto il
                // giro verra' comunque buttato: inutile ricercare.
                const maybeBetter = isMaximizing ? score > roundScore : score < roundScore;
                if (maybeBetter && !ctx.timedOut) {
                    score = search(b, depth - 1, -Infinity, Infinity, ctx);
                }
            }
            ctx.ply--;
            b.togli(m);

            if (ctx.timedOut) break;

            const better = isMaximizing ? score > roundScore : score < roundScore;
            if (better) {
                roundScore = score;
                roundBest = m;
                equallyGood.length = 0;
                equallyGood.push(m);
            } else if (score === roundScore) {
                equallyGood.push(m);
            }
        }

        totalNodes += ctx.nodes;

        // Un giro interrotto a meta' non e' affidabile: tengo il precedente.
        if (ctx.timedOut && reachedDepth > 0) break;

        if (roundBest) {
            // Fra mosse di pari punteggio ne prendo una a caso: partite meno uguali.
            bestMove = equallyGood.length > 1
                ? equallyGood[Math.floor(Math.random() * equallyGood.length)]
                : roundBest;
            bestScore = roundScore;
            reachedDepth = depth;
        }

        if (ctx.timedOut || (Date.now() > deadline && depth >= minDepth)) break;

        // Matto trovato: inutile cercare oltre.
        if (Math.abs(bestScore) >= MATE_SCORE - 100) break;

        // Il giro dopo non farebbe in tempo a finire: inutile cominciarlo.
        const now = Date.now();
        if (depth >= minDepth && now + NEXT_ROUND_COST * (now - roundStartedAt) > deadline) break;
    }

    return answer(bestMove, bestScore, reachedDepth, totalNodes);
}

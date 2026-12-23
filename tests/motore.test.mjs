/**
 * TEST DEL MOTORE: NESSUNA FALLA, NESSUN RITARDO (23.12.2026)
 *
 *   npm test
 *
 * Il titolare: «il motore del gioco non deve avere nessuna falla e nessun ritardo».
 *
 * Le mosse si contano: da queste posizioni il numero giusto si conosce, e' quello che
 * usano tutti i motori di scacchi. Una mossa in piu' o in meno, e il conto non torna.
 * Poi si gioca a caso su due scacchiere insieme, quella delle regole e quella su cui
 * pensa il computer: devono dire sempre la stessa cosa.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ZeroUnoChessEngine } from '../src/engine/chess-engine.js';
import { ScacchieraVeloce } from '../src/engine/scacchiera-veloce.js';
import { chooseMove, evaluatePosition, LEVELS, MATE_SCORE } from '../src/engine/search.js';

const leggi = (file) => readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const carica = (fen) => { const g = new ZeroUnoChessEngine(); assert.ok(g.load(fen), `non si carica: ${fen}`); return g; };

/** Un caso sempre uguale: una prova che cade si puo' rifare. */
function caso(seme) {
    let s = seme;
    return (n) => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return Math.floor(s / 0x80000000 * n); };
}

/* ------------------------------------------------------------------ */
/* Le regole                                                            */
/* ------------------------------------------------------------------ */

function conta(b, profondita, livello = 0) {
    const mosse = b.elenco[livello] || (b.elenco[livello] = new Int32Array(256));
    const n = b.genera(mosse);
    if (profondita === 1) return n;
    let tutte = 0;
    for (let i = 0; i < n; i++) {
        b.muovi(mosse[i]);
        tutte += conta(b, profondita - 1, livello + 1);
        b.togli(mosse[i]);
    }
    return tutte;
}

function contaConLeRegole(g, profondita) {
    const mosse = g.moves();
    if (profondita === 1) return mosse.length;
    let tutte = 0;
    for (const m of mosse) { g.move(m, { fast: true }); tutte += contaConLeRegole(g, profondita - 1); g.undo(); }
    return tutte;
}

test('regole: il numero delle mosse torna, fino all\'ultima', () => {
    const CONTI = [
        ['la partenza', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4, 197281],
        ['arrocchi, prese al varco, inchiodature', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
        ['finale con la presa al varco che scopre il re', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624],
        ['promozioni con presa', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9467],
        ['promozione che da\' scacco', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
        ['una partita vera', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 3, 89890],
        ['l\'arrocco perso con la torre presa', 'r3k2r/8/8/8/8/8/8/1R2K2R w Kkq - 0 1', 4, 328965],
        ['promozioni da tutte e due le parti', 'n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1', 4, 182838]
    ];
    for (const [nome, fen, profondita, quante] of CONTI) {
        const b = ScacchieraVeloce.da(carica(fen));
        b.elenco = [];
        const impronta = b.impronta();
        assert.equal(conta(b, profondita), quante, nome);
        assert.equal(b.impronta(), impronta, `${nome}: tornando indietro la posizione non e' piu' quella`);
        // Il motore delle regole e' piu' lento: gli basta una mossa in meno
        assert.equal(contaConLeRegole(carica(fen), profondita - 2), (() => { b.elenco = []; return conta(b, profondita - 2); })(), nome);
    }
});

test('regole: la scacchiera su cui pensa il computer dice sempre quello che dicono le regole', () => {
    const PARTENZE = [
        null,
        'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
        '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
        'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
        '8/k7/8/2b5/4B3/8/K7/2n5 w - - 90 80',
        '4k3/8/8/8/3b4/8/2K1p3/8 w - - 0 1',
        '8/8/4k3/8/3b1B2/8/2K5/8 w - - 0 1',
        '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1'
    ];
    const tira = caso(23122026);
    let viste = 0, ripetute = 0, cinquanta = 0, povere = 0;
    for (let partita = 0; partita < 32; partita++) {
        const g = new ZeroUnoChessEngine();
        if (PARTENZE[partita % PARTENZE.length]) g.load(PARTENZE[partita % PARTENZE.length]);
        const b = ScacchieraVeloce.da(g), elenco = new Int32Array(256);
        for (let k = 0; k < 80; k++) {
            const dove = `partita ${partita}, ${g.fen()}`;
            const loro = g.moves(), n = b.genera(elenco);
            const mie = [...elenco.subarray(0, n)].map((m) => ScacchieraVeloce.scrivi(m));
            assert.deepEqual(mie.map((m) => `${m.from}${m.to}${m.promotion || ''}`), loro.map((m) => `${m.from}${m.to}${m.promotion || ''}`), `mosse: ${dove}`);
            assert.equal(b.genera(new Int32Array(256), true), loro.filter((m) => m.captured).length, `prese: ${dove}`);
            assert.equal(b.impronta(), g.positionKey(), `impronta: ${dove}`);
            assert.equal(b.scacco(), g.in_check(), `scacco: ${dove}`);
            assert.equal(b.materialeInsufficiente(), g.insufficient_material(), `materiale: ${dove}`);
            assert.equal(b.ripetuta(), g.in_threefold_repetition(), `ripetizione: ${dove}`);
            assert.equal(b.mezze, g.halfMoves, `cinquanta mosse: ${dove}`);
            assert.equal(evaluatePosition(b), evaluatePosition(g), `valutazione: ${dove}`);
            viste++;
            if (b.ripetuta()) ripetute++;
            if (b.mezze >= 100) cinquanta++;
            if (b.materialeInsufficiente()) povere++;
            if (!n) break;
            // Ogni tanto si torna sui propri passi: cosi' le posizioni si ripetono davvero
            const storia = g.history({ verbose: true }), mia = storia[storia.length - 2];
            const indietro = mia && tira(3) ? loro.findIndex((m) => m.from === mia.to && m.to === mia.from && !m.captured) : -1;
            const i = indietro >= 0 ? indietro : tira(n);
            // Una mossa fatta e tolta non lascia tracce
            b.muovi(elenco[i]); b.togli(elenco[i]);
            assert.equal(b.impronta(), g.positionKey(), `mossa tolta: ${dove}`);
            b.muovi(elenco[i]);
            g.move(loro[i]);
        }
    }
    assert.ok(viste > 1800 && ripetute > 20 && cinquanta > 20 && povere > 20, `troppo poco visto: ${viste} ${ripetute} ${cinquanta} ${povere}`);
});

test('regole: la posizione si ripete anche dopo un pedone di due passi', () => {
    // Per le regole conta quello che si puo' giocare: se nessuno puo' prendere al varco, la
    // posizione e' la stessa. Prima la patta arrivava una volta in ritardo (23.12.2026)
    const g = carica('4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1');
    g.move({ from: 'a2', to: 'a4' });
    for (const [da, a] of [['e8', 'd8'], ['e1', 'd1'], ['d8', 'e8'], ['d1', 'e1'], ['e8', 'd8'], ['e1', 'd1'], ['d8', 'e8']]) {
        assert.equal(g.in_threefold_repetition(), false);
        assert.ok(g.move({ from: da, to: a }));
    }
    assert.equal(g.in_threefold_repetition(), false);
    g.move({ from: 'd1', to: 'e1' });
    assert.equal(g.in_threefold_repetition(), true, 'terza volta: la prima era subito dopo a4');

    // Se invece la presa si puo' fare, la posizione subito dopo i due passi e' un'altra
    const v = carica('4k3/8/8/8/1p6/8/P7/4K3 w - - 0 1');
    v.move({ from: 'a2', to: 'a4' });
    const conLaPresa = v.positionKey();
    for (const [da, a] of [['e8', 'd8'], ['e1', 'd1'], ['d8', 'e8'], ['d1', 'e1']]) v.move({ from: da, to: a });
    assert.notEqual(v.positionKey(), conLaPresa);

    // E se il pedone che prenderebbe e' inchiodato, la presa non esiste
    const f = carica('8/8/8/8/k1p4R/8/3P4/4K3 w - - 0 1');
    f.move({ from: 'd2', to: 'd4' });
    assert.equal(f.moves().some((m) => m.flags === 'e'), false);
    const senza = f.positionKey();
    for (const [da, a] of [['a4', 'a5'], ['e1', 'e2'], ['a5', 'a4'], ['e2', 'e1']]) f.move({ from: da, to: a });
    assert.equal(f.positionKey(), senza);
});

test('regole: il matto dato con la centesima semimossa e\' matto, non patta', () => {
    const g = carica('7k/8/6K1/8/8/8/8/R7 w - - 99 120');
    g.move({ from: 'a1', to: 'a8' });
    assert.equal(g.halfMoves, 100);
    assert.equal(g.in_checkmate(), true);
    assert.equal(g.in_draw(), false);
    // E il computer lo sa: con una mossa sola a disposizione prima della patta, da' matto
    const m = chooseMove('7k/8/6K1/8/8/8/8/R7 w - - 99 120', 3);
    assert.equal(`${m.from}${m.to}`, 'a1a8');
    assert.ok(m.score > MATE_SCORE - 100);
});

test('regole: un pedone non diventa re, e una posizione scritta male non si carica', () => {
    const g = carica('8/P6k/8/8/8/8/8/K7 w - - 0 1');
    for (const strano of ['k', 'p', 'x', 'Q', '__proto__']) assert.equal(g.move({ from: 'a7', to: 'a8', promotion: strano }), null, strano);
    assert.equal(g.fen(), '8/P6k/8/8/8/8/8/K7 w - - 0 1');
    assert.equal(g.move({ from: 'a7', to: 'a8' }).promotion, 'q');

    for (const storta of ['', '8/8/8/8/8/8/8/8 w - - 0 1', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN w KQkq - 0 1',
        'rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQQBNR w KQkq - 0 1',
        'Pnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'rnbqkbnr/ppppxppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1']) {
        const prima = new ZeroUnoChessEngine();
        assert.equal(prima.load(storta), false, storta);
        assert.equal(prima.moves().length, 20, 'una posizione rifiutata non deve toccare la scacchiera');
    }
});

/* ------------------------------------------------------------------ */
/* Il computer                                                          */
/* ------------------------------------------------------------------ */

test('computer: vede i matti vicini, e non butta la partita vinta con lo stallo', () => {
    const MATTI = [
        ['6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', 1],
        ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 1],
        ['7k/R7/5N1K/8/8/8/8/8 w - - 0 1', 1],
        ['kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1', 2],
        ['r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1', 3]
    ];
    for (const [fen, mosse] of MATTI) {
        for (const livello of [2, 3]) {
            // Il Medio vede quattro semimosse: i matti in tre li chiediamo solo al Difficile
            if (livello === 2 && mosse > 2) continue;
            const m = chooseMove(fen, livello, { timeBudgetMs: 20000 });
            assert.equal(Math.abs(m.score), MATE_SCORE - (2 * mosse - 1), `livello ${livello}, matto in ${mosse}: ${fen}`);
        }
    }
    // Donna contro re solo: la mossa che toglie ogni casa senza dare scacco e' stallo
    const g = carica('7k/5K2/8/6Q1/8/8/8/8 w - - 0 1');
    const m = chooseMove(g.fen(), 2);
    g.move(m);
    assert.equal(g.in_stalemate(), false);
    assert.equal(g.in_checkmate(), true);
});

test('computer: con una mossa sola, o con il giro dopo che non ci sta, non fa aspettare', () => {
    const ai = leggi('../src/engine/ai.js');
    assert.match(ai, /if \(mosse\.length === 1\) return Promise\.resolve\(mosse\[0\]\);/);
    // Il tempo si guarda con un orologio finto: ogni occhiata costa cinque millisecondi
    const vero = Date.now;
    let adesso = 0;
    Date.now = () => (adesso += 5);
    try {
        const m = chooseMove('r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 3, { timeBudgetMs: 2000 });
        assert.ok(m.depth >= 3, `si e' fermato troppo presto: ${m.depth}`);
        // Se il giro dopo non puo' finire non lo comincia: il tempo speso resta sotto il tetto
        assert.ok(m.elapsedMs < 2000, `ha aspettato fino in fondo per niente: ${m.elapsedMs}`);
    } finally {
        Date.now = vero;
    }
    // Il livello piu' forte risponde in meno di un secondo
    for (const livello of [1, 2, 3]) assert.ok(LEVELS[livello].timeBudgetMs <= 800);
});

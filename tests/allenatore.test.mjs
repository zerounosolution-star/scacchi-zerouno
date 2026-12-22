/**
 * L'ALLENATORE (4 dicembre 2026)
 *
 *   npm test
 *
 * Richiesta del titolare: «una sezione che ti insegna a giocare con
 * trucchi e consigli mentre giochi, tipo allenatore». Qui si prova il
 * mestiere dell'allenatore, fuori dal browser: cosa vede sulla
 * scacchiera, cosa dice, come giudica una mossa e come aiuta.
 *
 * Un allenatore che sbaglia una regola, o che chiama errore una mossa
 * buona, fa piu' danno di nessun allenatore: per questo le posizioni qui
 * sotto sono vere, e il motore e' quello del gioco.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    VALORE, TESTI, SOGLIA_ERRORE, CONSIGLI_SUPERABILI,
    ilPezzo, tuoPezzo, unPezzo, casa,
    attaccanti, pezziInPericolo, mattoInUno, minacciaDiMatto, pezziFermi, eFinale,
    casaPresa, pezziDaSalvare, vieDiScampo, mattoNonVisto,
    consiglioDellaPosizione, consiglioDallAnalisi, giudicaMossa, motivo, aiuto, parolaDiFine
} from '../src/game/allenatore.js';
import { ZeroUnoChessEngine } from '../src/engine/chess-engine.js';
import { chooseMove, MATE_SCORE } from '../src/engine/search.js';

const leggi = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const scacchiera = (fen) => {
    const g = new ZeroUnoChessEngine();
    assert.ok(g.load(fen), `FEN non valida: ${fen}`);
    return g.board();
};

const INIZIO = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/* ------------------------------------------------------------------ */
/* Le parole                                                            */
/* ------------------------------------------------------------------ */

test('allenatore: i pezzi si nominano con l\'articolo giusto', () => {
    assert.equal(ilPezzo('n'), 'il cavallo');
    assert.equal(ilPezzo('b'), 'l\'alfiere');
    assert.equal(ilPezzo('q'), 'la donna');
    assert.equal(ilPezzo('r'), 'la torre');
    assert.equal(ilPezzo('k'), 'il re');
    assert.equal(tuoPezzo('q'), 'la tua donna');
    assert.equal(tuoPezzo('p'), 'il tuo pedone');
    assert.equal(unPezzo('r'), 'una torre');
    assert.equal(unPezzo('b'), 'un alfiere');
    assert.equal(casa('e4'), 'E4');
});

test('allenatore: i valori sono quelli che si insegnano', () => {
    assert.deepEqual({ ...VALORE }, { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 });
});

test('allenatore: parla sempre del computer, mai di un avversario qualsiasi', () => {
    // L'allenatore c'e' solo contro il computer: le frasi lo dicono
    // Le frasi con un pezzo dentro ricevono un tipo vero ('n') in ogni posto
    const tutte = JSON.stringify(TESTI, (k, v) => (typeof v === 'function' ? v('n', 'n', 'n', 'n') : v));
    assert.ok(!/avversari/i.test(tutte), 'una frase parla di «avversario»');
    assert.match(TESTI.presa, /computer/);
});

/* ------------------------------------------------------------------ */
/* Guardare la scacchiera                                               */
/* ------------------------------------------------------------------ */

test('allenatore: chi attacca una casa, anche chi la difende', () => {
    const board = scacchiera('4k3/8/8/8/6b1/5N2/6P1/4K3 w - - 0 1');
    assert.deepEqual(attaccanti(board, 'f3', 'b'), ['g4']);
    assert.deepEqual(attaccanti(board, 'f3', 'w'), ['g2']);
});

test('allenatore: un pezzo e\' in pericolo se nessuno lo difende o se lo attacca uno che vale meno', () => {
    // Cavallo attaccato dall'alfiere e difeso da nessuno
    assert.deepEqual(pezziInPericolo(scacchiera('4k3/8/8/8/6b1/5N2/8/4K3 w - - 0 1'), 'w'),
        [{ casa: 'f3', tipo: 'n', attaccante: 'g4', tipoAttaccante: 'b', scoperto: true }]);
    // Lo stesso cavallo difeso da un pedone: lo scambio e' pari, nessun pericolo
    assert.deepEqual(pezziInPericolo(scacchiera('4k3/8/8/8/6b1/5N2/6P1/4K3 w - - 0 1'), 'w'), []);
    // La donna attaccata da un pedone: in pericolo anche se difesa
    const donna = pezziInPericolo(scacchiera('4k3/8/8/4p3/3Q4/2P5/8/4K3 w - - 0 1'), 'w');
    assert.equal(donna.length, 1);
    assert.equal(donna[0].casa, 'd4');
    assert.equal(donna[0].scoperto, false);
});

test('allenatore: il re prende solo quello che nessuno difende', () => {
    assert.deepEqual(pezziInPericolo(scacchiera('3k4/R3R3/8/8/8/8/8/6K1 w - - 0 1'), 'w'), [],
        'la torre in E7 e\' difesa dall\'altra torre: il re non la puo\' prendere');
    const sola = pezziInPericolo(scacchiera('3k4/4R3/8/8/8/8/8/6K1 w - - 0 1'), 'w');
    assert.equal(sola.length, 1);
    assert.equal(sola[0].casa, 'e7');
});

test('allenatore: trova il matto in una e la minaccia di matto', () => {
    assert.deepEqual(mattoInUno('6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1'), { from: 'e1', to: 'e8', promotion: null });
    assert.equal(mattoInUno(INIZIO), null);
    // Il matto del barbiere: donna in H5 e alfiere in C4 puntano F7
    const barbiere = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
    assert.deepEqual(minacciaDiMatto(barbiere), { from: 'h5', to: 'f7' });
    assert.equal(minacciaDiMatto(INIZIO), null);
});

test('allenatore: pezzi fermi e finale', () => {
    assert.deepEqual(pezziFermi(scacchiera(INIZIO), 'w'), ['b1', 'g1', 'c1', 'f1']);
    assert.equal(eFinale(scacchiera(INIZIO)), false);
    assert.equal(eFinale(scacchiera('4k3/pp3r2/8/8/8/8/PP3R2/4K3 w - - 0 40')), true);
});

/* ------------------------------------------------------------------ */
/* Il consiglio quando tocca a chi impara                               */
/* ------------------------------------------------------------------ */

test('allenatore: prima di tutto lo scacco', () => {
    const c = consiglioDellaPosizione({ fen: 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3' });
    // E' il matto dell'imbecille: il Bianco e' gia' matto, ma la funzione deve comunque dire scacco
    assert.equal(c.tipo, 'scacco');
    assert.equal(c.testo, TESTI.scacco);
});

test('allenatore: un matto da dare viene prima del resto', () => {
    const c = consiglioDellaPosizione({ fen: '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 30' });
    assert.equal(c.tipo, 'matto');
});

test('allenatore: la minaccia di matto si vede, con la casa', () => {
    const c = consiglioDellaPosizione({ fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3' });
    assert.equal(c.tipo, 'minaccia');
    assert.equal(c.casa, 'f7');
    assert.equal(c.testo, 'Attenzione: il computer minaccia scacco matto in F7. Difenditi!');
});

test('allenatore: il pezzo in pericolo, detto con il suo nome e la sua casa', () => {
    const c = consiglioDellaPosizione({ fen: '4k3/8/8/8/6b1/5N2/8/4K3 w - - 0 20' });
    assert.equal(c.tipo, 'pericolo');
    assert.equal(c.casa, 'f3');
    assert.equal(c.testo, 'Attenzione: il tuo cavallo in F3 è attaccato e nessuno lo difende.');
    const torre = consiglioDellaPosizione({ fen: '4k3/8/8/8/8/2n5/R7/4K3 w - - 0 20' });
    assert.equal(torre.testo, 'Attenzione: la tua torre in A2 è attaccata e nessuno la difende.');
});

test('allenatore: in apertura il centro, poi lo sviluppo, senza ripetersi', () => {
    assert.equal(consiglioDellaPosizione({ fen: INIZIO }).tipo, 'centro');
    const dopoE4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    assert.equal(consiglioDellaPosizione({ fen: dopoE4E5 }).tipo, 'sviluppo');
    // Detto una volta, la volta dopo arriva un trucco del mestiere
    const dopo = consiglioDellaPosizione({ fen: dopoE4E5, ultimo: 'sviluppo', giro: 2 });
    assert.equal(dopo.tipo, 'trucco');
    assert.equal(dopo.testo, TESTI.trucchi[2]);
});

test('allenatore: quando si puo\' arroccare lo dice', () => {
    const c = consiglioDellaPosizione({ fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 5' });
    assert.equal(c.tipo, 'arrocco');
});

test('allenatore: nel finale i trucchi del finale', () => {
    const c = consiglioDellaPosizione({ fen: '4k3/pp6/8/8/8/8/PP6/4K3 w - - 0 40', giro: 0 });
    assert.equal(c.tipo, 'trucco');
    assert.equal(c.testo, TESTI.trucchiFinale[0]);
});

test('allenatore: il motore migliora il consiglio solo quando vede un guadagno vero', () => {
    // La donna del computer e' da prendere
    const presa = '4k3/8/8/3q4/8/8/8/3QK3 w - - 0 20';
    const c1 = consiglioDallAnalisi({ fen: presa, analisi: chooseMove(presa, 2, { timeBudgetMs: 5000 }) });
    assert.deepEqual(c1, { tipo: 'presa', testo: TESTI.presa });

    // La forchetta di cavallo al re e alla torre (con i pedoni la torre vale davvero)
    const forchetta = 'r3k3/pp6/8/1N6/8/8/PP6/4K3 w - - 0 20';
    const c2 = consiglioDallAnalisi({ fen: forchetta, analisi: chooseMove(forchetta, 2, { timeBudgetMs: 5000 }) });
    assert.deepEqual(c2, { tipo: 'forchetta', testo: TESTI.forchetta });

    // Niente da guadagnare: niente consiglio del motore
    assert.equal(consiglioDallAnalisi({ fen: INIZIO, analisi: chooseMove(INIZIO, 2, { timeBudgetMs: 400 }) }), null);

    // Un matto in vista che non e' in una mossa
    const lontano = consiglioDallAnalisi({ fen: INIZIO, analisi: { from: 'e2', to: 'e4', score: MATE_SCORE - 3 } });
    assert.equal(lontano.tipo, 'mattoVicino');

    // Sotto scacco resta il consiglio dello scacco
    assert.equal(consiglioDallAnalisi({
        fen: 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3',
        analisi: { from: 'e1', to: 'f2', score: -MATE_SCORE }
    }), null);

    // Solo i consigli generici si possono superare: lo scacco e il matto no
    assert.ok(!CONSIGLI_SUPERABILI.includes('scacco'));
    assert.ok(!CONSIGLI_SUPERABILI.includes('matto'));
    assert.ok(!CONSIGLI_SUPERABILI.includes('minaccia'));
});

/* ------------------------------------------------------------------ */
/* Il giudizio sulla mossa                                              */
/* ------------------------------------------------------------------ */

test('allenatore: la donna lasciata al cavallo e\' un errore, con il perche\' e la casa', () => {
    const fenPrima = '4k3/8/5n2/8/8/8/8/3QK3 w - - 0 30';
    const prima = chooseMove(fenPrima, 2, { timeBudgetMs: 5000 });
    const g = new ZeroUnoChessEngine();
    g.load(fenPrima);
    g.move({ from: 'd1', to: 'd5' });
    const dopo = chooseMove(g.fen(), 2, { timeBudgetMs: 5000 });
    const voto = giudicaMossa({ fenPrima, mossa: { from: 'd1', to: 'd5' }, prima, dopo });
    assert.equal(voto.voto, 'errore');
    assert.equal(voto.testo, 'Attenzione: così il computer può prendere la tua donna in D5.');
    assert.equal(voto.casa, 'd5');
    assert.equal(voto.riprova, true);
});

test('allenatore: la mossa del motore e\' sempre giusta, anche se i conti hanno rumore', () => {
    const voto = giudicaMossa({
        fenPrima: INIZIO,
        mossa: { from: 'e2', to: 'e4' },
        prima: { from: 'e2', to: 'e4', promotion: 'q', score: 40 },
        dopo: { from: 'e7', to: 'e5', score: 40 - SOGLIA_ERRORE - 50 }
    });
    assert.equal(voto.voto, 'ottima');
    assert.equal(voto.testo, TESTI.ottima);
});

test('allenatore: imprecisa, matto perso, matto subito', () => {
    const imprecisa = giudicaMossa({
        fenPrima: INIZIO,
        mossa: { from: 'a2', to: 'a3' },
        prima: { from: 'e2', to: 'e4', score: 50 },
        dopo: { from: 'e7', to: 'e5', score: -100 }
    });
    assert.equal(imprecisa.voto, 'imprecisa');
    assert.equal(imprecisa.testo, TESTI.imprecisa);

    const mattoPerso = giudicaMossa({
        fenPrima: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 30',
        mossa: { from: 'g2', to: 'g3' },
        prima: { from: 'e1', to: 'e8', score: MATE_SCORE - 1 },
        dopo: { from: 'g8', to: 'f8', score: 500 }
    });
    assert.equal(mattoPerso.testo, TESTI.mattoPerso);

    const mattoSubito = giudicaMossa({
        fenPrima: INIZIO,
        mossa: { from: 'f2', to: 'f3' },
        prima: { from: 'e2', to: 'e4', score: 30 },
        dopo: { from: 'e7', to: 'e5', score: -(MATE_SCORE - 3) }
    });
    assert.equal(mattoSubito.voto, 'errore');
    assert.equal(mattoSubito.testo, TESTI.erroreMatto);
    assert.equal(mattoSubito.riprova, true);
});

test('allenatore: la mossa buona ha la sua lode', () => {
    const lode = (fenPrima, mossa) => giudicaMossa({ fenPrima, mossa }).testo;
    assert.equal(lode(INIZIO, { from: 'e2', to: 'e4' }), TESTI.bravoCentro);
    assert.equal(lode(INIZIO, { from: 'e2', to: 'e3' }), TESTI.buona, 'E3 non e\' una casa del centro');
    assert.equal(lode(INIZIO, { from: 'g1', to: 'f3' }), 'Bene: hai portato fuori il cavallo.');
    assert.equal(lode('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 5', { from: 'e1', to: 'g1' }), TESTI.bravoArrocco);
    assert.equal(lode('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 30', { from: 'd1', to: 'd5' }), 'Bene: hai preso un cavallo.');
    assert.equal(lode('4k3/8/8/8/8/8/8/R3K3 w - - 0 30', { from: 'a1', to: 'a8' }), TESTI.bravoScacco);
    // La donna fuori alla seconda mossa, con tutti i pezzi ancora a casa
    assert.equal(lode('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', { from: 'd1', to: 'h5' }), TESTI.donnaPresto);
    // Una mossa che non c'e' non rompe niente
    assert.equal(giudicaMossa({ fenPrima: INIZIO, mossa: { from: 'e2', to: 'e5' } }).voto, 'buona');
});

test('allenatore: un pedone fuori posto nelle prime mosse non e\' una buona mossa', () => {
    const voto = (fenPrima, mossa) => giudicaMossa({ fenPrima, mossa, prima: { from: 'e2', to: 'e4', score: 30 }, dopo: { from: 'e7', to: 'e5', score: -20 } });
    for (const [from, to, testo] of [['f2', 'f3', 'pedoneDelRe'], ['g2', 'g4', 'pedoneDelRe'], ['a2', 'a3', 'pedoneDiLato'], ['h2', 'h4', 'pedoneDiLato']]) {
        assert.deepEqual(voto(INIZIO, { from, to }), { voto: 'imprecisa', testo: TESTI[testo] }, from + to);
        assert.equal(giudicaMossa({ fenPrima: INIZIO, mossa: { from, to } }).testo, TESTI[testo], 'anche senza conti: ' + from + to);
    }
    assert.equal(voto(INIZIO, { from: 'g2', to: 'g3' }).voto, 'buona', 'G3 prepara l\'alfiere');
    // La mossa del motore e' sempre giusta, e A6 contro l'alfiere in B5 ha il suo perche'
    assert.equal(giudicaMossa({ fenPrima: INIZIO, mossa: { from: 'a2', to: 'a3' }, prima: { from: 'a2', to: 'a3', score: 30 }, dopo: { from: 'e7', to: 'e5', score: 20 } }).voto, 'ottima');
    const spagnola = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    assert.equal(giudicaMossa({ fenPrima: spagnola, mossa: { from: 'a7', to: 'a6' } }).voto, 'buona');
    assert.equal(giudicaMossa({ fenPrima: spagnola, mossa: { from: 'f7', to: 'f6' } }).testo, TESTI.pedoneDelRe, 'vale anche per il Nero');
    // Dopo le prime mosse un pedone ai lati e' una mossa come le altre
    assert.equal(giudicaMossa({ fenPrima: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 6', mossa: { from: 'h2', to: 'h3' } }).voto, 'buona');
});

/* ------------------------------------------------------------------ */
/* Le correzioni della revisione del 4.12.2026                          */
/* ------------------------------------------------------------------ */

/** La posizione dopo queste mosse (da-a, come «e2e4»), a partire dall'inizio. */
const dopoLeMosse = (...mosse) => {
    const g = new ZeroUnoChessEngine();
    for (const m of mosse) assert.ok(g.move({ from: m.slice(0, 2), to: m.slice(2, 4) }), `mossa non valida: ${m}`);
    return g.fen();
};

test('revisione: il cavallo lasciato al pedone e\' un errore anche se il motore conta meno di 250', () => {
    // 1.e4 h6 2.Nf3 a6 3.Ng5?? hxg5: il motore vedeva una perdita di 231
    const voto = giudicaMossa({
        fenPrima: dopoLeMosse('e2e4', 'h7h6', 'g1f3', 'a7a6'),
        mossa: { from: 'f3', to: 'g5' },
        prima: { from: 'b1', to: 'c3', score: 40 },
        dopo: { from: 'h6', to: 'g5', score: -190 }
    });
    assert.equal(voto.voto, 'errore');
    assert.equal(voto.testo, 'Attenzione: così il computer può prendere il tuo cavallo in G5.');
    assert.equal(voto.casa, 'g5');
    assert.equal(voto.riprova, true);
});

test('revisione: un pedone lasciato da prendere non riceve lodi, e il gambetto resta una buona mossa', () => {
    // 1.d4 d5 2.Nf3 Nf6 3.e4: il pedone al centro, ma dxe4 lo prende gratis
    const centro = giudicaMossa({
        fenPrima: dopoLeMosse('d2d4', 'd7d5', 'g1f3', 'g8f6'),
        mossa: { from: 'e2', to: 'e4' },
        prima: { from: 'c2', to: 'c4', score: 40 },
        dopo: { from: 'd5', to: 'e4', score: -10 }
    });
    assert.equal(centro.voto, 'buona');
    assert.equal(centro.testo, TESTI.buona, 'niente «Bene: un pedone al centro» per un pedone regalato');
    // Se il pedone costa di piu', la mossa e' imprecisa
    const caro = giudicaMossa({
        fenPrima: dopoLeMosse('d2d4', 'd7d5', 'g1f3', 'g8f6'),
        mossa: { from: 'e2', to: 'e4' },
        prima: { from: 'c2', to: 'c4', score: 40 },
        dopo: { from: 'd5', to: 'e4', score: -40 }
    });
    assert.equal(caro.voto, 'imprecisa');
    // Lo stesso pedone, se il computer non lo prende, ha la sua lode
    const lodata = giudicaMossa({
        fenPrima: dopoLeMosse('d2d4', 'd7d5', 'g1f3', 'g8f6'),
        mossa: { from: 'e2', to: 'e4' },
        prima: { from: 'c2', to: 'c4', score: 40 },
        dopo: { from: 'c7', to: 'c5', score: 30 }
    });
    assert.equal(lodata.voto, 'buona');
    assert.equal(lodata.testo, TESTI.bravoCentro);
});

test('revisione: la presa al varco si indica sulla casa del pedone preso', () => {
    assert.equal(casaPresa({ from: 'd4', to: 'e3', captured: 'p', flags: 'e' }), 'e4');
    assert.equal(casaPresa({ from: 'd4', to: 'e3', captured: 'n', flags: 'c' }), 'e3');
    assert.equal(casaPresa({ from: 'd4', to: 'd3', flags: 'n' }), null);
    // e2-e4?? e il pedone nero prende al varco: poi forchetta torre e cavallo
    const voto = giudicaMossa({
        fenPrima: '6k1/8/8/8/3p4/8/3RPN2/6K1 w - - 0 30',
        mossa: { from: 'e2', to: 'e4' },
        prima: { from: 'd2', to: 'd4', score: 600 },
        dopo: { from: 'd4', to: 'e3', score: 250 }
    });
    assert.equal(voto.voto, 'errore');
    assert.equal(voto.testo, 'Attenzione: così il computer può prendere il tuo pedone in E4.');
    assert.equal(voto.casa, 'e4');
});

test('revisione: un errore grosso senza pezzi da prendere lo dice senza inventare una presa', () => {
    // Il re si allontana e il pedone nero va a donna: non c'e' niente da prendere
    const voto = giudicaMossa({
        fenPrima: '7k/8/8/8/p7/3K4/7P/8 w - - 0 1',
        mossa: { from: 'd3', to: 'e3' },
        prima: { from: 'd3', to: 'c3', score: 200 },
        dopo: { from: 'a4', to: 'a3', score: -800 }
    });
    assert.equal(voto.voto, 'errore');
    assert.equal(voto.testo, TESTI.erroreGrave);
    assert.equal(voto.casa, undefined);
    assert.equal(voto.riprova, true);
});

test('revisione: un pezzo inchiodato non prende, e il pezzo che attacca non e\' in pericolo', () => {
    // Il cavallo nero in C6 e' inchiodato dall'alfiere al suo re: non puo' prendere in D4
    const inchiodato = '4k3/1p6/2n5/1B6/3N4/8/6PP/6K1 w - - 0 20';
    const g = new ZeroUnoChessEngine();
    g.load(inchiodato);
    assert.deepEqual(pezziDaSalvare(g, 'w'), []);
    assert.notEqual(consiglioDellaPosizione({ fen: inchiodato }).tipo, 'pericolo');
    // Il pedone F7 inchiodato dall'alfiere C4 non prende il cavallo in G6
    assert.notEqual(consiglioDellaPosizione({ fen: 'r4rk1/pp3p2/6N1/8/2B5/8/PPP2PPP/R5K1 w - - 0 20' }).tipo, 'pericolo');
    // Il pericolo vero resta
    const vero = consiglioDellaPosizione({ fen: '4k3/8/8/8/6b1/5N2/8/4K3 w - - 0 20' });
    assert.equal(vero.tipo, 'pericolo');
    assert.equal(vero.casa, 'f3');
});

test('revisione: sotto scacco l\'allenatore dice solo le strade che ci sono', () => {
    const vie = (fen) => {
        const g = new ZeroUnoChessEngine();
        g.load(fen);
        return vieDiScampo(g);
    };
    // Il cavallo da' scacco e il re e' chiuso: si puo' solo prendere
    const presa = 'rnbqkb1r/pppppppp/8/8/8/3n4/PPPPPPPP/RNBQKBNR w KQkq - 0 3';
    assert.deepEqual(vie(presa), ['prendi']);
    assert.equal(consiglioDellaPosizione({ fen: presa }).testo, 'Sei sotto scacco: salva il re. Puoi solo prendere il pezzo che dà scacco.');
    // La torre da' scacco da lontano e nessuno si puo' mettere in mezzo
    const sposta = '4r1k1/8/8/8/1b6/8/3P1P2/R3K3 w - - 0 1';
    assert.deepEqual(vie(sposta), ['sposta']);
    assert.equal(consiglioDellaPosizione({ fen: sposta }).testo, 'Sei sotto scacco: salva il re. Puoi solo spostarlo.');
    // L'alfiere da' scacco: il re si sposta, o il cavallo si mette in mezzo
    const dueVie = '4k3/8/8/b7/8/8/5P2/1N2K2R w - - 0 1';
    assert.deepEqual(vie(dueVie), ['sposta', 'blocca']);
    assert.equal(consiglioDellaPosizione({ fen: dueVie }).testo, 'Sei sotto scacco: salva il re. Puoi spostarlo o mettere un pezzo in mezzo.');
    // Senza scacco non ci sono strade da dire
    assert.deepEqual(vie(INIZIO), []);
});

test('revisione: il matto visto solo dopo la mossa fa guardare piu\' a fondo', () => {
    const matto = MATE_SCORE - 3;
    assert.equal(mattoNonVisto('w', { score: 300 }, { score: -matto }), true);
    assert.equal(mattoNonVisto('b', { score: -300 }, { score: matto }), true);
    // Il matto si vedeva gia' prima: niente da rifare
    assert.equal(mattoNonVisto('w', { score: -(MATE_SCORE - 5) }, { score: -matto }), false);
    assert.equal(mattoNonVisto('w', { score: 300 }, { score: 250 }), false);
    assert.equal(mattoNonVisto('w', null, { score: -matto }), false);
    // Anche la mossa del motore, se porta al matto, si dice: ma «Riprova» non serve
    const delMotore = giudicaMossa({
        fenPrima: INIZIO,
        mossa: { from: 'e2', to: 'e4' },
        prima: { from: 'e2', to: 'e4', score: 30 },
        dopo: { from: 'e7', to: 'e5', score: -matto }
    });
    assert.equal(delMotore.voto, 'errore');
    assert.equal(delMotore.testo, TESTI.erroreMatto);
    assert.equal(delMotore.riprova, false);
});

test('revisione: in una partita gia\' persa niente «Riprova»', () => {
    // Il matto contro c'era gia' prima della mossa: ogni mossa perde
    const voto = giudicaMossa({
        fenPrima: '8/8/3k2P1/8/3Pr3/7q/K7/8 w - - 0 40',
        mossa: { from: 'a2', to: 'b2' },
        prima: { from: 'a2', to: 'b1', score: -(MATE_SCORE - 6) },
        dopo: { from: 'h3', to: 'h2', score: -(MATE_SCORE - 4) }
    });
    assert.notEqual(voto.voto, 'errore');
    assert.ok(!voto.riprova);
});

test('revisione: la donna appena promossa e ripresa subito non e\' un regalo (revisione 4.12.2026)', () => {
    // b8=D, la torre nera la prende e il re bianco riprende la torre: un
    // pedone dato per una torre. Il motore Medio contava una perdita di 209,
    // e l'allenatore fermava la partita per «la tua donna in B8»
    const conti = { prima: { from: 'h3', to: 'g3', score: 381 }, dopo: { from: 'b1', to: 'b8', score: 172 } };
    const promozione = { from: 'b7', to: 'b8', promotion: 'q' };
    const ripresa = giudicaMossa({ fenPrima: 'K7/1P6/8/8/8/6pR/2k5/1r6 w - - 0 50', mossa: promozione, ...conti });
    assert.notEqual(ripresa.voto, 'errore');
    assert.ok(!ripresa.riprova);
    // Senza il re vicino la donna e' persa davvero: errore, con la casa
    const persa = giudicaMossa({ fenPrima: '7K/1P6/8/8/8/6pR/2k5/1r6 w - - 0 50', mossa: promozione, ...conti });
    assert.equal(persa.voto, 'errore');
    assert.equal(persa.testo, 'Attenzione: così il computer può prendere la tua donna in B8.');
    assert.equal(persa.riprova, true);
    // Il re accanto non basta se il cavallo difende la torre che prende:
    // il re non la puo' riprendere
    const difesa = giudicaMossa({ fenPrima: 'K7/1P1n4/8/8/8/6pR/2k5/1r6 w - - 0 50', mossa: promozione, ...conti });
    assert.equal(difesa.voto, 'errore');
    assert.equal(difesa.casa, 'b8');
    assert.equal(difesa.riprova, true);
});

test('revisione: la patta per ripetizione da una partita persa non e\' un\'occasione', () => {
    // Il Bianco ha la torre contro la donna: Ra1 ripete la posizione per la terza volta
    const g = new ZeroUnoChessEngine();
    g.load('6k1/5pp1/7p/8/2q5/7P/6P1/R6K b - - 0 30');
    for (const [da, a] of [['g8', 'h7'], ['a1', 'b1'], ['h7', 'g8'], ['b1', 'a1'], ['g8', 'h7'], ['a1', 'b1'], ['h7', 'g8']]) {
        assert.ok(g.move({ from: da, to: a }));
    }
    assert.equal(consiglioDallAnalisi({ fen: g.fen(), analisi: { from: 'b1', to: 'a1', promotion: 'q', score: 0 } }), null);
});

/* ------------------------------------------------------------------ */
/* L'aiuto                                                              */
/* ------------------------------------------------------------------ */

test('allenatore: l\'aiuto in due passi, prima il pezzo poi la mossa con il perche\'', () => {
    assert.deepEqual(aiuto(INIZIO, { from: 'g1', to: 'f3' }), {
        pezzo: 'Guarda il tuo cavallo in G1.',
        mossa: 'Muovi il cavallo da G1 a F3: porti fuori un pezzo che era fermo.',
        da: 'g1',
        a: 'f3'
    });
    assert.equal(aiuto('6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1', { from: 'e1', to: 'e8' }).mossa,
        'Muovi la torre da E1 a E8: è scacco matto!');
    assert.equal(aiuto('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 5', { from: 'e1', to: 'g1' }).mossa,
        'Arrocca: porta il re da E1 a G1, la torre si sposta da sola.');
    assert.equal(aiuto(INIZIO, { from: 'e2', to: 'e5' }), null, 'una mossa impossibile non diventa un aiuto');
});

test('allenatore: il perche\' della mossa, in parole semplici', () => {
    assert.equal(motivo('4k3/8/8/3q4/8/8/8/3QK3 w - - 0 20', { from: 'd1', to: 'd5' }), 'prendi la donna del computer.');
    assert.equal(motivo('4k3/P7/8/8/8/8/8/4K3 w - - 0 40', { from: 'a7', to: 'a8', promotion: 'q' }), 'il pedone diventa una donna.');
    assert.equal(motivo('r3k3/pp6/8/1N6/8/8/PP6/4K3 w - - 0 20', { from: 'b5', to: 'c7' }), 'attacchi due pezzi insieme, è una forchetta.');
    assert.equal(motivo('4k3/8/8/8/6b1/5N2/8/4K3 w - - 0 20', { from: 'f3', to: 'd4' }), 'metti in salvo il tuo cavallo, che era attaccato.');
    assert.equal(motivo(INIZIO, { from: 'd2', to: 'd4' }), 'prendi il centro.');
});

test('allenatore: l\'ultima parola a fine partita', () => {
    assert.equal(parolaDiFine('w', 'w'), TESTI.fineVinta);
    assert.equal(parolaDiFine('b', 'w'), TESTI.finePersa);
    assert.equal(parolaDiFine(null, 'w'), TESTI.finePari);
});

/* ------------------------------------------------------------------ */
/* Dove vive nel gioco                                                  */
/* ------------------------------------------------------------------ */

test('allenatore: ha un lavoratore suo, e il computer non aspetta mai le sue ricerche', () => {
    const ai = leggi('../src/engine/ai.js');
    assert.match(ai, /const canaleComputer = nuovoCanale\('computer'\)/);
    assert.match(ai, /const canaleAllenatore = nuovoCanale\('allenatore'\)/);
    assert.match(ai, /requestBestMove[\s\S]{0,200}cerca\(canaleComputer,/);
    assert.match(ai, /analizzaPosizione[\s\S]{0,200}cerca\(canaleAllenatore,/);
});

test('allenatore: guarda le mosse dopo la fine partita e prima che il computer risponda', () => {
    const input = leggi('../src/ui/input.js');
    const fine = input.indexOf('if (checkAndHandleGameOver())');
    const guarda = input.indexOf('osservatoreMosse(moveObj, fenPrima)');
    const risponde = input.indexOf('setTimeout(() => makeAiMove(partita), 380)');
    assert.ok(fine > 0 && guarda > fine && risponde > guarda, 'l ordine fine partita, allenatore, computer e cambiato');
    // Se l'allenatore si rompe, il computer risponde lo stesso
    assert.match(input, /try \{\s*if \(osservatoreMosse\(moveObj, fenPrima\)\) return;\s*\} catch/);
});

test('allenatore: mentre aspetta una scelta il computer non muove e l\'orologio si ferma', () => {
    const schermo = leggi('../src/ui/allenatore.js');
    assert.match(schermo, /state\.allenatoreAttende = true;\s*state\.orologioFermo = true;/);
    const pannelli = leggi('../src/ui/panels.js');
    assert.match(pannelli, /if \(state\.matchEnded \|\| state\.orologioFermo\) return;/);
    // La pausa ferma solo le partite contro il computer: online non passa (revisione 4.12.2026)
    const fermaSoloContro = /if \(state\.allenatoreAttende && \(state\.gameMode === 'ai' \|\| state\.gameMode === 'world-challenger'\)\) \{/;
    assert.match(leggi('../src/ui/input.js'), fermaSoloContro);
    assert.match(leggi('../src/ui/moveinput.js'), fermaSoloContro);
    const online = leggi('../src/online/firestore.js');
    assert.equal((online.match(/state\.matchEnded = false;\s*state\.allenatoreAttende = false;/g) || []).length, 3);
});

test('computer: muove solo i suoi pezzi, anche quando un timer parte tardi', () => {
    // Con l'allenatore spento al momento sbagliato il computer muoveva per chi gioca (revisione 4.12.2026)
    const ai = leggi('../src/engine/ai.js');
    assert.match(ai, /export async function makeAiMove\(partita = state\.partita\) \{\s*if \(state\.matchEnded \|\| chess\.game_over\(\)\) return;[\s\S]{0,800}if \(!controIlComputer \|\| chess\.turn\(\) === state\.playerColor\) return;/);
    assert.match(ai, /state\.aiThinkingFen = fen;/);
    // ... e anche quando la sua ricerca finisce dopo un cambio: partita in due,
    // partita nuova dalla stessa posizione, pausa tornata con la ripresa
    assert.match(ai, /if \(state\.matchEnded \|\| chess\.fen\(\) !== fen\) return;[\s\S]{0,700}const ancoraControIlComputer = state\.gameMode === 'ai' \|\| state\.gameMode === 'world-challenger';\s*if \(!ancoraControIlComputer \|\| chess\.turn\(\) === state\.playerColor\) return;\s*if \(state\.allenatoreAttende \|\| state\.partita !== partita\) return;\s*executeMove\(/);
});

test('computer: una mossa chiesta in una partita non vale nella partita dopo (revisione 4.12.2026)', () => {
    // Prima la ricerca o il timer della partita vecchia muoveva nella nuova:
    // la prima mossa di chi gioca, o la mossa del computer col foglio aperto
    assert.match(leggi('../src/core/state.js'), /\n {4}partita: 0,\n/);
    const modi = leggi('../src/game/modes.js');
    assert.match(modi, /function nuovaScacchiera\(gameMode\) \{[\s\S]{0,200}state\.gameMode = gameMode;\s*(\/\/[^\n]*\n\s*)*state\.partita\+\+;/);
    assert.match(modi, /state\.gameMode = snapshot\.gameMode === 'local' \? 'local' : 'ai';\s*(\/\/[^\n]*\n\s*)*state\.partita\+\+;/);
    const ai = leggi('../src/engine/ai.js');
    assert.match(ai, /if \(partita !== state\.partita\) return;/);
    // Ogni timer che fa muovere il computer dice in che partita e' nato
    const timer = /const partita = state\.partita;\s*setTimeout\(\(\) => (\{[\s\S]{0,250})?makeAiMove\(partita\)/;
    assert.match(modi, timer);
    assert.match(leggi('../src/ui/input.js'), timer);
    assert.match(leggi('../src/ui/allenatore.js'), timer);
    for (const file of ['../src/game/modes.js', '../src/ui/input.js', '../src/ui/allenatore.js', '../src/main.js']) {
        assert.doesNotMatch(leggi(file), /setTimeout\(\(\) => makeAiMove\(\)/, `${file}: un timer senza la partita`);
    }
    // Spento l'allenatore, il computer risponde se pensa su una posizione vecchia
    const schermo = leggi('../src/ui/allenatore.js');
    assert.match(schermo, /if \(state\.aiThinking && state\.aiThinkingFen === chess\.fen\(\) && !aspettava\) return;/);
});

test('allenatore: il matto visto solo dopo la mossa si controlla con una ricerca piu\' a fondo', () => {
    const ai = leggi('../src/engine/ai.js');
    assert.match(ai, /livello = LIVELLO_ALLENATORE, minDepth = 0 \} = \{\}\) \{\s*return cerca\(canaleAllenatore, fen, livello, positionHistory, timeBudgetMs, minDepth\);/);
    const schermo = leggi('../src/ui/allenatore.js');
    // Almeno un passo piu' a fondo della ricerca di prima, e da li' vale per
    // quella posizione: dopo «Riprova» l'aiuto non propone di nuovo la mossa
    // appena fermata (revisione 4.12.2026)
    assert.match(schermo, /if \(mattoNonVisto\(mossa\.color, prima, dopo\)\) \{[\s\S]{0,120}const piuAFondo = prima && prima\.depth \? prima\.depth \+ 1 : 0;\s*primaVera = \(await cerca\(fenPrima, PENSA_A_FONDO_MS, null, LIVELLO_A_FONDO, piuAFondo\)\) \|\| prima;[\s\S]{0,300}if \(primaVera !== prima\) \{\s*ricerche\.set\(fenPrima, Promise\.resolve\(primaVera\)\);\s*pronte\.set\(fenPrima, primaVera\);\s*\}\s*if \(mio !== giro\) return;/);
    assert.match(schermo, /if \(profonditaMinima\) opzioni\.minDepth = profonditaMinima;/);
    assert.match(schermo, /prima: primaVera,/);
    // La ricerca a fondo ha il suo posto: non prende quello della ricerca normale
    assert.match(schermo, /const chiave = livello \? `\$\{fen\}\|\$\{livello\}` : fen;/);
});

test('motore: la profondita\' minima arriva fin li\' anche oltre il tempo, ma con un tetto (revisione 4.12.2026)', () => {
    const motore = leggi('../src/engine/search.js');
    assert.match(motore, /const minDepth = Math\.min\(options\.minDepth \|\| 0, settings\.maxDepth\);/);
    // I giri fino alla profondita' minima hanno al massimo quattro volte il tempo
    assert.match(motore, /deadline: depth <= minDepth \? startedAt \+ 4 \* timeBudgetMs : deadline,/);
    assert.match(motore, /if \(ctx\.timedOut \|\| \(Date\.now\(\) > deadline && depth >= minDepth\)\) break;/);
    // Il lavoratore la passa al motore; il piano B senza lavoratore no
    assert.match(leggi('../src/engine/ai.worker.js'), /if \(minDepth\) options\.minDepth = minDepth;/);
    assert.match(leggi('../src/engine/ai.js'), /return chooseMove\(fen, level, \{ timeBudgetMs: fallbackBudget, positionHistory \}\);/);
    /*
     * Prova vera, con un orologio finto: parte da zero e alla seconda occhiata
     * sono gia' passati tot millisecondi. Con quello vero la prova cadeva a caso
     * su un computer carico (10.12.2026).
     */
    const adesso = Date.now;
    const arrivaA = (passati, minDepth) => {
        let occhiate = 0;
        Date.now = () => (occhiate++ ? passati : 0);
        try {
            return chooseMove('8/8/8/4k3/8/8/8/R3K3 w - - 0 1', 3, { timeBudgetMs: 50, minDepth }).depth;
        } finally {
            Date.now = adesso;
        }
    };
    assert.equal(arrivaA(60, 0), 1, 'a tempo finito ci si ferma subito');
    assert.equal(arrivaA(60, 3), 3, 'a tempo finito la profondita\' minima si raggiunge lo stesso');
    assert.equal(arrivaA(250, 3), 2, 'oltre quattro volte il tempo ci si ferma comunque');
});

test('allenatore: la partita ripresa dopo un errore aspetta di nuovo la scelta', () => {
    // Prima la pausa si perdeva e il computer prendeva il pezzo (revisione 4.12.2026)
    assert.match(leggi('../src/main.js'), /if \(resumeSavedMatch\(\)\) \{\s*vaiAllaPartita\(\);\s*avviaAllenatore\(\{ ripresa: true \}\);/);
    assert.match(leggi('../src/game/modes.js'), /if \(!state\.allenatore\) faiMuovereIlComputerSeTocca\(600\);/);
    const schermo = leggi('../src/ui/allenatore.js');
    assert.match(schermo, /if \(ripresa && ultima && ultima\.color === state\.playerColor\) \{[\s\S]{0,400}chess\.undo\(\);\s*const fenPrima = chess\.fen\(\);[\s\S]{0,200}chess\.move\(\{ from: ultima\.from, to: ultima\.to, promotion: ultima\.promotion \}\);[\s\S]{0,200}giudica\(ultima, fenPrima\);\s*return;/);
    assert.match(schermo, /if \(aspettava \|\| ripresa\) rispondiDopo\(0, giro\);/);
});

test('allenatore: il giudizio di prima non resta su una partita nuova', () => {
    const schermo = leggi('../src/ui/allenatore.js');
    // L'azzeramento viene prima del controllo «acceso»: vale anche ad allenatore spento
    assert.match(schermo, /if \(chess\.history\(\)\.length === 0\) \{\s*ultimoGiudizio = null;\s*consigliDati = 0;\s*ultimoTipo = null;\s*\}\s*if \(!attivo\(\)\) \{/);
    assert.match(schermo, /if \(state\.allenatore\) \{[^}]*ultimoGiudizio = null;\s*avviaAllenatore\(\);/);
});

test('computer: annullata la sua prima mossa, rigioca (prima la partita restava ferma)', () => {
    const principale = leggi('../src/main.js');
    assert.match(principale, /avviaAllenatore\(\);[\s\S]{0,250}faiMuovereIlComputerSeTocca\(\);\s*showToast\('Mossa annullata'\);/);
});

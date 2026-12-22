/**
 * LA LINEA FRA I DUE GIOCATORI (22.12.2026)
 *
 * Il titolare giocava con un amico: uno muoveva, e tutti e due leggevano «Tocca
 * all'avversario». Chi lasciava la pagina un momento usciva dalla stanza senza
 * saperlo; e un collegamento muto si rifaceva solo dopo un minuto. Qui si prova
 * src/online/linea.js, che di suo non tocca ne' la pagina ne' la rete.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { contaDaAdesso, secondiPassati, dopoLaSuaMossa, conOrologi, orologiScritti } from '../src/online/orologi.js';
import { creaLinea, ricordaTavolo, dimenticaTavolo, tavoloRicordato, ATTESA_MOSSA_MS, ATTESA_MASSIMA_MS, POLSO_MS, ATTESA_POLSO_MS, SGUARDI_A_VUOTO, ASSENZA_BREVE_MS } from '../src/online/linea.js';
import { mosseFinoA } from '../src/online/sync.js';
import { ZeroUnoChessEngine } from '../src/engine/chess-engine.js';

/** Lascia finire le promesse in coda, a orologio fermo. */
const giro = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

/** Una linea finta: si conta quante volte si rifa', e si decide se il server risponde. */
function banco(t, cambia = {}) {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
    const conto = { rifatta: 0, domande: 0, avvisi: 0, risponde: true, mancava: false, alTavolo: true, siAspetta: true, siVede: true, ...cambia };
    const linea = creaLinea({
        riapri: async () => { conto.rifatta++; if (conto.rotta) throw new Error('rotta'); },
        guarda: () => { conto.domande++; return conto.risponde ? (conto.dice ? Promise.reject(new Error(conto.dice)) : Promise.resolve(conto.mancava)) : new Promise(() => {}); },
        alTavolo: () => conto.alTavolo, siAspetta: () => conto.siAspetta, siVede: () => conto.siVede,
        avvisa: () => { conto.avvisi++; }
    });
    const passa = async (ms) => { for (let da = 0; da < ms; da += 50) { t.mock.timers.tick(50); await giro(); } };
    return { linea, conto, passa };
}

/** Le prove di una consegna: si contano, e si decide a mano come vanno a finire. */
function prove() {
    const fatte = [];
    const prova = () => new Promise((ok, no) => { fatte.push({ quando: Date.now(), ok, no: (code) => no(Object.assign(new Error(code || 'rotto'), code && { code })) }); });
    return { fatte, prova };
}

test('linea: una mossa che arriva subito parte una volta sola, e non dice niente', async (t) => {
    const { linea, conto, passa } = banco(t);
    const { fatte, prova } = prove();
    const consegna = linea.consegna(prova);
    await passa(ATTESA_MOSSA_MS - 200);
    fatte[0].ok('arrivata');
    assert.equal(await consegna, 'arrivata');
    await passa(60_000);
    assert.deepEqual([fatte.length, conto.rifatta, conto.avvisi], [1, 0, 0]);
});

test('linea: se nessuno risponde si rifa\' il collegamento e si riprova, e lo si dice una volta sola', async (t) => {
    const { linea, conto, passa } = banco(t);
    const { fatte, prova } = prove();
    const consegna = linea.consegna(prova);
    await passa(ATTESA_MOSSA_MS + 200);
    assert.deepEqual([fatte.length, conto.rifatta, conto.avvisi], [2, 1, 1]);
    await passa(ATTESA_MOSSA_MS * 2);
    assert.deepEqual([fatte.length, conto.rifatta, conto.avvisi], [3, 2, 1]);
    await passa(ATTESA_MOSSA_MS);
    assert.equal(fatte.length, 3, 'piu\' di tre insieme non aiutano');
    await passa(ATTESA_MASSIMA_MS);
    assert.ok(fatte.length > 3 && fatte.length <= 6, `quelle perse da mezzo minuto non tengono il posto: ${fatte.length}`);
    const allora = [fatte.length, conto.rifatta, 1];
    // Vale anche la prima, se arriva in ritardo
    fatte[0].ok('arrivata');
    assert.equal(await consegna, 'arrivata');
    await passa(120_000);
    assert.deepEqual([fatte.length, conto.rifatta, conto.avvisi], allora, 'arrivata la mossa, basta');
});

test('linea: finche\' non risponde nessuno il collegamento si rifa\' sempre piu\' di rado', async (t) => {
    const quando = [];
    const { linea, conto, passa } = banco(t);
    linea.consegna(prove().prova);
    for (let i = 0; i < 120; i++) { const { rifatta } = conto; await passa(1000); if (conto.rifatta > rifatta) quando.push(i + 1); }
    const attese = quando.slice(1).map((q, i) => q - quando[i]);
    assert.equal(quando[0], ATTESA_MOSSA_MS / 1000);
    assert.deepEqual(attese.slice(0, 2), [8, 16]);
    for (const a of attese.slice(2)) assert.ok(a * 1000 >= ATTESA_MASSIMA_MS && a * 1000 <= ATTESA_MASSIMA_MS + ATTESA_MOSSA_MS, `${a} secondi`);
});

test('linea: una linea lenta non e\' una linea muta', async (t) => {
    // Ogni risposta ci mette sette secondi. Rifacendo sempre il collegamento non arriverebbe mai niente
    const { linea, conto, passa } = banco(t);
    const lenta = () => new Promise((ok) => { setTimeout(() => ok('arrivata'), 7000); });
    const primo = linea.consegna(lenta);
    await passa(7_200);
    assert.equal(await primo, 'arrivata');
    assert.deepEqual([conto.rifatta, conto.avvisi], [1, 1]);
    // Dalla volta dopo lo si sa, e si aspetta
    const secondo = linea.consegna(lenta);
    await passa(7_200);
    assert.equal(await secondo, 'arrivata');
    assert.equal(conto.rifatta, 1);
    // Una risposta di dieci minuti fa non dice niente della linea: il telefono dormiva
    const terzo = linea.consegna(() => new Promise((ok) => { setTimeout(() => ok('sveglia'), 600_000); }));
    await passa(600_200);
    assert.equal(await terzo, 'sveglia');
    const { rifatta } = conto;
    linea.consegna(prove().prova);
    await passa(14_400);
    assert.equal(conto.rifatta, rifatta + 1, 'si aspetta come prima, il doppio di sette secondi');
});

test('linea: se il server dice di no non si insiste, e un errore nostro non si nasconde', async (t) => {
    const { linea, conto, passa } = banco(t);
    for (const code of ['permission-denied', 'not-found', undefined]) {
        const { fatte, prova } = prove();
        const consegna = linea.consegna(prova);
        consegna.catch(() => {});
        await passa(100);
        fatte[0].no(code);
        await assert.rejects(consegna);
        await passa(30_000);
        assert.equal(fatte.length, 1, String(code));
    }
    assert.deepEqual([conto.rifatta, conto.avvisi], [0, 0]);
});

test('linea: un errore che passa si riprova da se\', un po\' meno in fretta ogni volta', async (t) => {
    const { linea, conto, passa } = banco(t);
    const { fatte, prova } = prove();
    const consegna = linea.consegna(prova);
    for (let i = 0; i < 6; i++) {
        for (let da = 0; fatte.length <= i && da < 5000; da += 50) await passa(50);
        fatte[i].no(i % 2 ? 'unavailable' : 'aborted');
        await passa(50);
    }
    const attese = fatte.slice(1).map((f, i) => Math.round((f.quando - fatte[i].quando) / 250) * 250);
    assert.deepEqual(attese, [250, 500, 1000, 2000, 4000]);
    await passa(4_100);
    fatte.at(-1).ok('eccola');
    assert.equal(await consegna, 'eccola');
    assert.deepEqual([conto.rifatta, conto.avvisi], [0, 1], 'ci mette tanto: lo si dice');
});

test('linea: chi lascia il tavolo smette di rincorrere la mossa', async (t) => {
    const { linea, conto, passa } = banco(t);
    const { fatte, prova } = prove();
    const consegna = linea.consegna(prova);
    await passa(1000);
    conto.alTavolo = false;
    await passa(60_000);
    assert.equal(await consegna, undefined);
    assert.deepEqual([fatte.length, conto.rifatta, conto.avvisi], [1, 0, 0]);
});

test('linea: la fine della partita si consegna anche dal menu, in silenzio, ma non per sempre', async (t) => {
    // Chi usciva con la linea muta lasciava l'altro ad aspettare: nessuno rifaceva piu' il collegamento
    const { linea, conto, passa } = banco(t, { alTavolo: false });
    const { fatte, prova } = prove();
    const basta = Date.now() + 100_000;
    const consegna = linea.consegna(prova, { finche: () => Date.now() < basta, zitta: true });
    await passa(ATTESA_MOSSA_MS * 3 + 600);
    assert.deepEqual([fatte.length, conto.rifatta, conto.avvisi], [3, 2, 0]);
    await passa(200_000);
    assert.equal(await consegna, undefined);
    const allora = fatte.length;
    await passa(60_000);
    assert.equal(fatte.length, allora, 'non deve insistere per sempre');
});

test('linea: se rifare il collegamento da\' errore si riprova, e nessuna promessa resta persa', async (t) => {
    const { linea, conto, passa } = banco(t, { rotta: true });
    linea.consegna(prove().prova);
    await passa(ATTESA_MOSSA_MS * 3 + 600);
    assert.equal(conto.rifatta, 2);
    await passa(ATTESA_MOSSA_MS);
    assert.equal(await linea.riattacca(), false);
});

test('linea: mentre si aspetta l\'altro si guarda la stanza, e una linea muta si rifa\'', async (t) => {
    const { linea, conto, passa } = banco(t);
    linea.accendi();
    linea.accendi(); // due volte: il polso resta uno
    await passa(POLSO_MS * 3 + 200);
    assert.deepEqual([conto.domande, conto.rifatta], [3, 0]);
    conto.dice = 'permission-denied'; // anche un no e' una risposta
    await passa(POLSO_MS);
    assert.deepEqual([conto.domande, conto.rifatta], [4, 0]);
    conto.risponde = false;
    await passa(POLSO_MS + ATTESA_POLSO_MS);
    assert.deepEqual([conto.domande, conto.rifatta], [5, 1]);
    linea.spegni();
    await passa(POLSO_MS * 5);
    assert.equal(conto.domande, 5, 'spento, non si chiede piu\' niente');
});

test('linea: se l\'ascolto si era perso qualcosa lo si rifa\', anche se la linea risponde', async (t) => {
    // Visto nelle prove: la mossa era al server da quaranta secondi, e il collegamento sembrava buono
    const { linea, conto, passa } = banco(t, { mancava: true });
    linea.accendi();
    await passa(POLSO_MS + 200);
    assert.deepEqual([conto.domande, conto.rifatta], [1, 1]);
    conto.mancava = false;
    await passa(POLSO_MS * 2);
    assert.deepEqual([conto.domande, conto.rifatta], [3, 1]);
    linea.spegni();
});

test('linea: con la linea muta anche il polso si calma, e quello che arriva lo rimette svelto', async (t) => {
    const { linea, conto, passa } = banco(t, { risponde: false });
    linea.accendi();
    await passa(POLSO_MS * 12 + ATTESA_POLSO_MS + 200);
    const { rifatta } = conto;
    assert.ok(rifatta >= 3 && rifatta <= 5, `rifatta ${rifatta} volte in due minuti`);
    linea.porta();
    await passa(POLSO_MS);
    assert.equal(conto.rifatta, rifatta + 1);
    linea.spegni();
});

test('linea: una scheda dimenticata aperta non guarda nella stanza per sempre', async (t) => {
    const { linea, conto, passa } = banco(t);
    linea.accendi();
    await passa(POLSO_MS * (SGUARDI_A_VUOTO + 40));
    assert.equal(conto.domande, SGUARDI_A_VUOTO);
    // Arriva qualcosa, o si torna: si ricomincia
    linea.porta();
    await passa(POLSO_MS * 2 + 200);
    assert.equal(conto.domande, SGUARDI_A_VUOTO + 2);
    await passa(POLSO_MS * SGUARDI_A_VUOTO);
    assert.equal(conto.domande, SGUARDI_A_VUOTO * 2);
    linea.nascosta();
    await passa(ASSENZA_BREVE_MS + 500);
    await linea.tornata();
    await passa(POLSO_MS + 200);
    assert.ok(conto.domande > SGUARDI_A_VUOTO * 2);
    linea.spegni();
});

test('linea: il polso costa una lettura, e non si sente quando non serve', async (t) => {
    for (const fermo of ['alTavolo', 'siAspetta', 'siVede']) {
        const { linea, conto, passa } = banco(t, { [fermo]: false });
        linea.accendi();
        await passa(POLSO_MS * 4);
        assert.deepEqual([conto.domande, conto.rifatta], [0, 0], fermo);
        linea.spegni();
        t.mock.timers.reset();
    }
});

test('linea: chi torna dopo un\'assenza rifa\' il collegamento, chi ha solo guardato altrove no', async (t) => {
    const { linea, conto, passa } = banco(t);
    await linea.tornata(); // la prima volta non era mai stata nascosta
    linea.nascosta();
    await passa(ASSENZA_BREVE_MS - 500);
    assert.equal(await linea.tornata(), false);
    assert.equal(conto.rifatta, 0);
    linea.nascosta();
    await passa(ASSENZA_BREVE_MS + 500);
    assert.equal(conto.domande, 0);
    assert.equal(await linea.tornata(), true);
    assert.deepEqual([conto.rifatta, conto.domande], [1, 1], 'e guarda subito cosa si e\' perso');
    // Il telefono dice le due cose insieme (pagina ridata e pagina in vista): una volta basta
    await Promise.all([linea.riattacca(), linea.riattacca()]);
    assert.equal(conto.rifatta, 1);
});

test('linea: fuori da una partita non si tocca la rete', async (t) => {
    const { linea, conto, passa } = banco(t, { alTavolo: false });
    linea.nascosta();
    await passa(60_000);
    assert.equal(await linea.tornata(), false);
    assert.equal(await linea.riattacca(), false);
    assert.equal(conto.rifatta, 0);
});

/* ------------------------------------------------------------------ */
/* Il tavolo ricordato                                                  */
/* ------------------------------------------------------------------ */

function conMemoria(fn) {
    const c = new Map(), prima = globalThis.sessionStorage;
    globalThis.sessionStorage = { getItem: (k) => c.get(k) ?? null, setItem: (k, v) => { c.set(k, String(v)); }, removeItem: (k) => { c.delete(k); } };
    try { return fn(c); } finally { if (prima === undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage = prima; }
}

test('tavolo: chi ricarica ritrova la stanza e i due orologi, e chi esce no', () => conMemoria(() => {
    assert.equal(tavoloRicordato(), null);
    ricordaTavolo({ codice: 'ZUABCD', bianco: 540, nero: 312, tocca: 'b' });
    assert.deepEqual(tavoloRicordato(), { codice: 'ZUABCD', bianco: 540, nero: 312, tocca: 'b', passati: 0 });
    dimenticaTavolo();
    assert.equal(tavoloRicordato(), null);
}));

test('tavolo: una memoria vecchia, storta o scritta a mano non porta da nessuna parte', () => conMemoria((c) => {
    const metti = (v) => c.set('zerouno_tavolo', typeof v === 'string' ? v : JSON.stringify(v));
    const adesso = Date.now();
    for (const storta of ['', '{', 'null', '42', { codice: '../altro', quando: adesso }, { codice: 'ZUABCD' }, { codice: 'ZUABCD', quando: adesso - 4 * 3600_000 }]) {
        metti(storta);
        assert.equal(tavoloRicordato(), null, JSON.stringify(storta));
    }
    metti({ codice: 'ZUABCD', bianco: 'mille', nero: -4, tocca: 'x', quando: adesso + 5000 });
    assert.deepEqual(tavoloRicordato(), { codice: 'ZUABCD', bianco: null, nero: 0, tocca: null, passati: 0 });
}));

test('tavolo: senza memoria della scheda non si rompe niente', () => {
    const prima = globalThis.sessionStorage;
    globalThis.sessionStorage = { getItem() { throw new Error('vietata'); }, setItem() { throw new Error('vietata'); }, removeItem() { throw new Error('vietata'); } };
    try {
        ricordaTavolo({ codice: 'ZUABCD', bianco: 1, nero: 1 });
        dimenticaTavolo();
        assert.equal(tavoloRicordato(), null);
    } finally { if (prima === undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage = prima; }
});

/* ------------------------------------------------------------------ */
/* Le mosse di prima, per chi rientra                                   */
/* ------------------------------------------------------------------ */

/** Gioca queste case e rende l'elenco e la posizione, come li scrive il gioco nella stanza. */
function gioca(...case_) {
    const g = new ZeroUnoChessEngine();
    for (const c of case_) assert.ok(g.move({ from: c.slice(0, 2), to: c.slice(2, 4), promotion: c[4] }), c);
    return { pgn: g.pgn(), fen: g.fen(), mosse: g.history() };
}

test('rientro: dall\'elenco scritto nella stanza tornano tutte le mosse, arrocco e promozione compresi', () => {
    for (const partita of [
        gioca('e2e4'),
        gioca('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1', 'g8f6', 'd2d3', 'e8g8'),
        gioca('a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'b8c6', 'b7a8n'),
        gioca('e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6')
    ]) {
        const g = new ZeroUnoChessEngine();
        const mosse = mosseFinoA(partita.pgn, partita.fen);
        assert.ok(mosse, partita.pgn);
        for (const m of mosse) assert.ok(g.move(m));
        assert.equal(g.fen(), partita.fen);
        assert.deepEqual(g.history(), partita.mosse);
    }
});

test('rientro: gli orologi in coda all\'elenco non lo rovinano', () => {
    const { pgn, fen } = gioca('e2e4', 'e7e5', 'g1f3');
    assert.equal(mosseFinoA(conOrologi(pgn, 590, 12), fen).length, 3);
});

test('rientro: un elenco che non porta a quella posizione non vale', () => {
    const { pgn, fen } = gioca('e2e4', 'e7e5');
    assert.equal(mosseFinoA(pgn, new ZeroUnoChessEngine().fen()), null);
    assert.equal(mosseFinoA('1. e4', fen), null);
    assert.equal(mosseFinoA('1. e4 e9', fen), null);
    assert.equal(mosseFinoA('', fen), null);
    assert.equal(mosseFinoA(undefined, fen), null);
    assert.equal(mosseFinoA(42, fen), null);
    // L'ha scritto qualcun altro: uno lunghissimo non deve fermare il telefono
    const inizio = Date.now();
    assert.equal(mosseFinoA('Nf3 Nf6 Ng1 Ng8 '.repeat(1200), fen), null);
    assert.ok(Date.now() - inizio < 200);
});

/* ------------------------------------------------------------------ */
/* I due orologi                                                        */
/* ------------------------------------------------------------------ */

test('orologi: si contano i secondi passati davvero, anche se i battiti arrivano storti', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 5_000_000 });
    contaDaAdesso();
    let contati = 0;
    for (const ms of [999, 1001, 1400, 700, 1000, 1000, 1900, 100]) { t.mock.timers.tick(ms); contati += secondiPassati(true); }
    assert.equal(contati, 8); // 8100 millisecondi
    t.mock.timers.tick(60_000);
    assert.equal(secondiPassati(true), 60);
    // L'ora del telefono rimessa indietro non ferma la partita e non regala tempo
    t.mock.timers.setTime(4_000_000);
    assert.equal(secondiPassati(true), 0);
    t.mock.timers.tick(1000);
    assert.equal(secondiPassati(true), 1);
});

test('orologi: il tempo in cui si dormiva si divide fra chi aveva gia\' mosso e chi no', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 5_000_000 });
    const via = (secondi, toccaAMe = false) => { t.mock.timers.tick(secondi * 1000); return secondiPassati(toccaAMe); };
    // Sveglio: la mossa ha viaggiato mezzo minuto, e non lo paga nessuno
    contaDaAdesso();
    let suo = 600;
    for (let i = 0; i < 35; i++) suo -= via(1);
    assert.deepEqual(dopoLaSuaMossa(suo, 595), { suo: 595, inMeno: 0 });
    // Addormentato cento secondi: lui ne ha usati dieci, gli altri novanta sono miei
    assert.deepEqual(dopoLaSuaMossa(595 - via(100), 585), { suo: 585, inMeno: 90 });
    // Lui li ha usati tutti: niente da togliermi
    assert.deepEqual(dopoLaSuaMossa(585 - via(100), 485), { suo: 485, inMeno: 0 });
    // Un gioco vecchio non scrive gli orologi: a lui si rende quello che non si e' visto
    assert.deepEqual(dopoLaSuaMossa(485 - via(100), null), { suo: 485, inMeno: 0 });
    // Toccava a me: e' tutto tempo mio, e la mossa dopo non c'entra
    via(100, true);
    assert.deepEqual(dopoLaSuaMossa(480, 482), { suo: 482, inMeno: 0 });
});

test('orologi: in coda all\'elenco si leggono i nostri, e niente altro', () => {
    assert.equal(conOrologi('1. e4', 599.7, -3), '1. e4 {orologi 599 0}');
    assert.deepEqual(orologiScritti('1. e4 {orologi 599 0}', 600), { w: 599, b: 0 });
    // Li ha scritti un altro: piu' tempo di quello di partenza non ne ha nessuno
    assert.deepEqual(orologiScritti('1. e4 {orologi 99999 600}', 600), { w: 600, b: 600 });
    for (const storto of ['1. e4', '', null, undefined, 42, '1. e4 {orologi -5 3}', '1. e4 {orologi 5}', '{orologi 1 2} 1. e4', '1. e4 {orologi 123456 1}']) {
        assert.deepEqual(orologiScritti(storto, 600), { w: null, b: null }, String(storto));
    }
});

/* ------------------------------------------------------------------ */
/* Tutto insieme: il vero modulo online, con un Firebase finto          */
/* ------------------------------------------------------------------ */

let giocata = null;
function partita() {
    if (!giocata) {
        const giro = spawnSync(process.execPath, [fileURLToPath(new URL('./aiuti/online-senza-rete.mjs', import.meta.url)), 'linea'], { encoding: 'utf8', timeout: 30000 });
        assert.equal(giro.status, 0, giro.stderr);
        giocata = JSON.parse(giro.stdout);
        assert.deepEqual(giocata.guasti, []);
    }
    return giocata.passi;
}

test('partita: chi lascia la pagina un momento resta al tavolo, e al ritorno il collegamento si rifa\'', () => {
    // Prima usciva dalla stanza senza saperlo, e i due aspettavano tutti e due
    const p = partita();
    assert.deepEqual(p.messaDaParte, { tavolo: true, ascolti: 1 });
    assert.deepEqual(p.ridata, ['disableNetwork', 'enableNetwork']);
});

test('partita: chi ricarica la pagina ritrova il suo posto, le mosse e gli orologi', () => {
    const p = partita();
    assert.deepEqual(p.chiusa, { tavolo: null, ricorda: true });
    assert.deepEqual(p.riaperta, {
        tavolo: true, vista: 'partita', mosse: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'Nf6'], avvisi: ['Rieccoti: la partita continua.'],
        // Trenta secondi fuori: lui ne ha usati dieci, gli altri venti sono di chi e' uscito
        orologi: [430, 577], ultima: { from: 'g8', to: 'f6' }
    });
    assert.deepEqual(p.toccavaAMe, [405, 577]);
    assert.equal(p.dopoIlMenu, null, 'chi e\' tornato al menu non va rimesso al tavolo');
});

test('partita: riaprendo il link dell\'invito gli orologi sono quelli della stanza', () => {
    assert.deepEqual(partita().uscito, { ricorda: false, entra: true, orologi: [450, 587] });
});

test('partita: un tavolo che non c\'e\' piu\', finito, o di altri, si dimentica in silenzio', () => {
    const p = partita();
    assert.deepEqual(p.persa, Array(4).fill([false, false, 'menu']));
    assert.deepEqual(p.persaAvvisi, []);
});

test('partita: una mossa che tarda si dice, si rimanda, e il viaggio non lo paga l\'altro', () => {
    const p = partita();
    assert.equal(p.mossaFerma.fatta, 'd3', 'la mossa si vede subito, anche se non e\' ancora arrivata');
    assert.deepEqual(p.mossaLenta.avvisi, ['La tua mossa non è ancora arrivata. Aspetta, la rimando io.']);
    assert.deepEqual(p.mossaLenta.rifatto, ['disableNetwork', 'enableNetwork']);
    assert.ok(p.mossaLenta.suoi >= 40);
    assert.equal(p.mossaLenta.arrivata, 0);
});

test('partita: una mossa cancellata da una vecchia dell\'altro si riconsegna, e qui non si torna indietro', () => {
    // Provato con due browser: la mossa rispedita in ritardo cancellava la risposta, e il pezzo tornava al suo posto
    assert.deepEqual(partita().cancellata, { mosse: 'd3', riscritta: [true], stanza: true, avvisi: [] });
});

test('partita: quello che si e\' letto prima della risposta dell\'altro non riporta indietro la scacchiera', () => {
    const p = partita();
    assert.deepEqual(p.lettaPrima, { mossa: ['Nc3', 'd6'], scritture: 1, orologi: [450, 560] }, 'la mossa si scrive una volta sola');
    assert.deepEqual(p.sguardoPrima, { mossa: ['Bg5', 'h6'], rifatto: [] });
});

test('partita: se l\'ascolto e\' fermo a prima, guardando nella stanza la mossa dell\'altro si trova lo stesso', () => {
    const p = partita();
    assert.deepEqual(p.ascoltoFermo.inPari.filter((c) => c !== 'doc'), ['runTransaction 1'], 'quando e\' tutto in pari si guarda e basta');
    assert.deepEqual([p.ascoltoFermo.mosse, p.ascoltoFermo.orologi], [['Nc3', 'd6'], [450, 560]]);
    assert.deepEqual(p.ascoltoFermo.rifatto, ['disableNetwork', 'enableNetwork']);
    assert.deepEqual(p.arrivoPerso, { avvisi: ['È arrivato Luca: tocca a te, hai il Bianco.'], aspetta: false });
});

test('partita: se l\'ascolto cade si rifa\', senza ridire che l\'amico e\' arrivato', () => {
    assert.deepEqual(partita().ascoltoCaduto, [0, 1, 0]);
});

test('partita: i due orologi partono uguali, e restano pari anche se una pagina dorme', () => {
    const p = partita();
    assert.deepEqual(p.partenza, [600, 600], 'online ognuno partiva col tempo scelto contro il computer');
    assert.deepEqual(p.primaDellaPrimaMossa, [600, 600]);
    assert.match(p.primaMossa[0].pgn, /^1\. e4 \{orologi 600 600\}$/);
    assert.deepEqual([p.luiPensa, p.luiHaMosso], [[600, 595], [600, 597]]);
    assert.deepEqual(p.dormoIoToccaAMe, [540, 597]);
    assert.deepEqual(p.dormoIoToccaALui, [450, 587]);
    assert.deepEqual(p.giocoVecchio, [450, 587]);
});

test('partita: il tempo scaduto vale per tutti e due gli schermi, e prima si guarda nella stanza', () => {
    const { tempo } = partita();
    const finita = (vince) => ({ domande: 1, scritto: [['finished', vince, 'Tempo scaduto']], finita: true });
    const niente = { domande: 0, scritto: [], finita: false };
    assert.deepEqual(tempo.mio, finita('Vince il Nero'));
    assert.deepEqual(tempo.controSoloIlRe, finita('Patta'));
    assert.deepEqual(tempo.mioMaAndataAvanti, { ...niente, domande: 1 }, 'la partita era andata avanti in un\'altra scheda');
    assert.deepEqual(tempo.suoSubito, niente, 'sul suo schermo puo\' averne ancora');
    assert.deepEqual(tempo.suoDopoMezzoMinuto, finita('Vince il Bianco'));
    assert.deepEqual(tempo.chiGuarda, niente);
});

test('partita: matto, abbandono e uscita non aspettano la rete', () => {
    assert.deepEqual(partita().matto, [true, 'Scacco matto']);
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    assert.ok(!/await (abbandona|cleanupActiveOnlineMatch|finishOnlineMatch)\(/.test(main), 'con la linea muta il tasto sembrerebbe rotto');
});

test('partita: senza la sua stanza la mossa non si fa, e si dice come continuare', () => {
    assert.deepEqual(partita().staccata, [
        [0, ['Questa partita si è interrotta. Riapri il link dell\'invito per continuare.']],
        [0, ['Questa partita si è interrotta. Torna al menu e cercane un\'altra.']]
    ]);
});

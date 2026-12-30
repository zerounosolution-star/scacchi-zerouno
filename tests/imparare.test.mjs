/**
 * PER IMPARARE E PER GIOCARE DI FRONTE (4 dicembre 2026)
 *
 *   npm test
 *
 * Due richieste del titolare:
 *   «deve essere anche una sezione con le regole e una che ti insegna a
 *    giocare con trucchi e consigli mentre giochi, tipo allenatore»
 *   «se si gioca in due sarebbe molto piu pratico e comodo poterlo fare
 *    uno di fronte all'altro senza dover girare il telefono»
 *
 * Qui si prova che le tre cose ci sono e sono collegate: il gruppo «Per
 * imparare» nel menu, il foglio delle regole con disegni che dicono il
 * vero, il pannello dell'allenatore, la partita di fronte con i pezzi di
 * chi sta in alto girati verso di lui, e il salvataggio che si ricorda
 * come si giocava.
 *
 * La logica dell'allenatore ha il suo file: tests/allenatore.test.mjs.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SCHEMI, disegnaSchema } from '../src/ui/regole.js';
import { ZeroUnoChessEngine } from '../src/engine/chess-engine.js';
import { traduci } from '../src/lingue/lingua.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');
const pagina = leggi('index.html');
const stile = leggi('src/css/styles.css');

/** Il pezzo di pagina fra due segni. */
function pezzo(da, a) {
    const inizio = pagina.indexOf(da);
    assert.ok(inizio >= 0, `manca ${da}`);
    const fine = pagina.indexOf(a, inizio);
    assert.ok(fine > inizio, `manca ${a} dopo ${da}`);
    return pagina.slice(inizio, fine);
}

const COLONNE = 'abcdefgh';

/** Le case di uno schema, dentro la sua griglia. */
function caseDelloSchema(schema) {
    const tutte = [];
    for (let riga = 1; riga <= schema.righe; riga++) {
        for (let c = 0; c < schema.colonne; c++) tutte.push(`${COLONNE[c]}${riga}`);
    }
    return tutte;
}

/** Le mosse vere di un pezzo, dal motore del gioco, solo dentro la griglia. */
function mosseVere(fen, da, schema) {
    const g = new ZeroUnoChessEngine();
    assert.ok(g.load(fen), `FEN non valida: ${fen}`);
    const dentro = new Set(caseDelloSchema(schema));
    const mosse = g.moves({ square: da, verbose: true }).filter((m) => dentro.has(m.to));
    return {
        punti: mosse.filter((m) => !m.captured).map((m) => m.to).sort(),
        prese: mosse.filter((m) => m.captured).map((m) => m.to).sort()
    };
}

/* ------------------------------------------------------------------ */
/* Il menu                                                              */
/* ------------------------------------------------------------------ */

test('menu: la pagina Impara ha l\'allenatore, e dentro le regole', () => {
    // Il titolare, 22.12.2026: «terzo: gioca con l'allenatore, e all'interno le regole degli scacchi»
    const impara = pezzo('data-pagina="impara"', 'data-pagina="info"');
    const allenatore = impara.indexOf('id="coachGameBtn"');
    const regole = impara.indexOf('id="rulesBtn"');
    assert.ok(allenatore > 0 && allenatore < regole, 'prima l\'allenatore, poi le regole');
    assert.match(impara, />Gioca con l'allenatore</);
    assert.match(impara, />Consigli e trucchi mentre giochi</);
    assert.match(impara, />Tutte le regole degli scacchi</);
});

test('menu: i sei pezzi della pagina Impara prendono disegno e parole dal foglio delle regole', () => {
    const impara = pezzo('data-pagina="impara"', 'data-pagina="info"');
    const pezzi = [...impara.matchAll(/data-pezzo="([a-z]+)" aria-pressed="(true|false)"[^>]*aria-label="([^"]+)"/g)];
    assert.deepEqual(pezzi.map(([, nome]) => nome), ['re', 'donna', 'torre', 'alfiere', 'cavallo', 'pedone']);
    assert.deepEqual(pezzi.filter(([, , acceso]) => acceso === 'true').map(([, nome]) => nome), ['cavallo']);
    const modulo = leggi('src/ui/regole.js');
    assert.match(modulo, /mostraPezzo\('cavallo'\);/, 'la scheda aperta non e\' quella del pezzo acceso');
    const disegni = modulo.match(/const PEZZO_DI = \{([^}]+)\}/)[1];
    for (const [, nome, , detto] of pezzi) {
        assert.ok(disegni.includes(`${nome}: 'w`), `${nome}: tasto vuoto`);
        // Nel foglio il disegno sta in un blocco col suo titolo e le sue parole: e' quello che si copia
        const blocco = pagina.match(new RegExp(`<div class="zu-pezzo-regola">\\s*<div[^>]*data-schema="${nome}"[\\s\\S]*?</div>\\s*</div>`));
        assert.ok(blocco && /<h4 class="zu-regola__nome">[^<]+<\/h4>/.test(blocco[0]) && /<p>/.test(blocco[0]), `${nome}: scheda vuota`);
        assert.ok(blocco[0].includes(`>${detto}<`), `${nome}: il tasto e la scheda lo chiamano in due modi`);
    }
    assert.match(impara, /<div id="pezzoScheda"[^>]*aria-live="polite"><\/div>/, 'parole scritte due volte: la prossima correzione ne tocca una sola');
});

test('menu: la partita con l\'allenatore e\' Facile, col Bianco e senza orologio', () => {
    const main = leggi('src/main.js');
    assert.match(main, /su\('coachGameBtn', giocaConAllenatore\)/);
    assert.match(main, /function giocaConAllenatore\(\) \{\s*giocaControIlComputer\(1, 'w', \{ allenatore: true, senzaOrologio: true \}\);/);
    // Il Facile e' davvero il livello 1
    const ricerca = leggi('src/engine/search.js');
    assert.match(ricerca, /1: \{ label: 'Principiante', maxDepth: 1,/);
});

test('menu: le regole si aprono da tre posti', () => {
    const regole = leggi('src/ui/regole.js');
    assert.match(regole, /for \(const id of \['rulesBtn', 'coachRulesBtn', 'rulesMenuBtn'\]\)/);
    for (const id of ['rulesBtn', 'coachRulesBtn', 'rulesMenuBtn']) {
        assert.match(pagina, new RegExp(`id="${id}"[^>]*aria-haspopup="dialog"`), `${id} senza aria-haspopup`);
    }
    const main = leggi('src/main.js');
    assert.ok(main.indexOf('setupRegole()') > 0 && main.indexOf('setupAllenatore()') > 0);
});

/* ------------------------------------------------------------------ */
/* Il foglio delle regole                                               */
/* ------------------------------------------------------------------ */

const foglio = pezzo('<div id="rulesSheet"', '<!-- Notifiche -->');

test('regole: e\' una finestra vera, con il titolo, la chiusura e «Ho capito»', () => {
    assert.match(foglio, /class="zu-velo hidden"/);
    assert.match(foglio, /role="dialog" aria-modal="true" aria-labelledby="rulesTitle"/);
    assert.match(foglio, /id="rulesCloseBtn"[^>]*data-chiudi[^>]*aria-label="Chiudi le regole"/);
    assert.match(foglio, /<h2 id="rulesTitle"[^>]*>Le regole degli scacchi<\/h2>/);
    assert.match(foglio, /data-chiudi>Ho capito<\/button>/);
});

test('regole: ci sono tutte le parti, nell\'ordine in cui si imparano', () => {
    const titoli = [...foglio.matchAll(/<h3 id="[^"]+" class="zu-regola__titolo">([^<]+)<\/h3>/g)].map((m) => m[1]);
    assert.deepEqual(titoli, [
        'Come si vince',
        'Come si muovono i pezzi',
        'Tre mosse speciali',
        'Scacco, matto e patta',
        'Quanto valgono i pezzi',
        'Il tempo',
        'Come si gioca qui',
        'I messaggi'
    ]);
    const nomi = [...foglio.matchAll(/<h4 class="zu-regola__nome">([^<]+)<\/h4>/g)].map((m) => m[1]);
    assert.deepEqual(nomi, ['Il re', 'La donna', 'La torre', 'L\'alfiere', 'Il cavallo', 'Il pedone',
        'L\'arrocco', 'La promozione', 'La presa al varco']);
    // Ogni sezione ha il suo titolo collegato
    for (const m of foglio.matchAll(/<section class="zu-regola" aria-labelledby="([^"]+)">/g)) {
        assert.match(foglio, new RegExp(`<h3 id="${m[1]}"`), `sezione senza titolo: ${m[1]}`);
    }
});

test('regole: i numeri e i casi detti sono quelli del gioco', () => {
    // I valori sono gli stessi dell'allenatore
    assert.match(foglio, /Pedone 1, cavallo 3, alfiere 3, torre 5, donna 9\./);
    // Le quattro patte che il gioco riconosce da solo
    assert.match(foglio, /si chiama stallo/);
    // «compare tre volte», non «torna»: il motore da' patta alla terza comparsa (Revisore)
    assert.match(foglio, /la stessa posizione compare tre volte/);
    assert.match(foglio, /cinquanta mosse a testa senza prese e senza mosse di pedone/);
    assert.match(foglio, /troppo pochi pezzi per dare matto/);
    assert.match(foglio, /I primi quattro casi il gioco li riconosce da solo\./);
    const motore = leggi('src/engine/chess-engine.js');
    assert.match(motore, /halfMoves >= 100/);
    // Senza orologio e' la partita «Gioca con l'allenatore», non ogni partita con
    // l'allenatore acceso: col bottone l'orologio resta (Revisore, 4.12.2026)
    assert.match(foglio, /La partita «Gioca con l'allenatore» è senza orologio\./);
    assert.doesNotMatch(foglio, /Con l'allenatore si gioca senza orologio/);
});

test('regole: l\'arrocco non dice che la torre scavalca (lo fa solo il cavallo)', () => {
    const arrocco = foglio.slice(foglio.indexOf('>L\'arrocco<'), foglio.indexOf('>La promozione<'));
    assert.doesNotMatch(arrocco, /scavalc/);
    assert.match(foglio, /È l'unico pezzo che scavalca gli altri\./);
});

test('regole: ogni disegno della pagina esiste, e ogni disegno e\' usato', () => {
    const usati = [...foglio.matchAll(/data-schema="([^"]+)"/g)].map((m) => m[1]).sort();
    assert.deepEqual(usati, Object.keys(SCHEMI).sort());
    // I disegni sono decorazione: il testo accanto dice gia' tutto
    for (const nome of usati) {
        const riga = foglio.split('\n').find((r) => r.includes(`data-schema="${nome}"`));
        const nascosto = /aria-hidden="true"/.test(riga)
            || /zu-schema-coppia" aria-hidden="true"/.test(foglio) && nome.startsWith('arrocco');
        assert.ok(nascosto, `il disegno ${nome} non e' nascosto ai lettori di schermo`);
    }
});

test('regole: le case dei disegni hanno i colori veri (a1 scura)', () => {
    const html = disegnaSchema({ colonne: 8, righe: 1, pezzi: {} });
    const colori = [...html.matchAll(/zu-schema__casa (light|dark)/g)].map((m) => m[1]);
    assert.deepEqual(colori, ['dark', 'light', 'dark', 'light', 'dark', 'light', 'dark', 'light']);
    // In una griglia 5x5 la prima casa disegnata e' a5, in alto a sinistra
    const griglia = disegnaSchema(SCHEMI.re);
    assert.match(griglia, /^<div class="zu-schema__griglia" style="--colonne:5">/);
    const tutte = [...griglia.matchAll(/class="zu-schema__casa (light|dark)/g)].map((m) => m[1]);
    assert.equal(tutte.length, 25);
    assert.equal(tutte[0], 'dark', 'a5 e\' scura, come a1 e a3');
    assert.equal(tutte[1], 'light', 'b5 e\' chiara');
    assert.equal(tutte[20], 'dark', 'a1 e\' scura');
    assert.equal(tutte[24], 'dark', 'e1 e\' scura');
});

test('regole: ogni disegno mostra un pezzo, dei punti e delle prese', () => {
    for (const [nome, schema] of Object.entries(SCHEMI)) {
        const html = disegnaSchema(schema);
        const pezzi = (html.match(/<svg/g) || []).length;
        assert.equal(pezzi, Object.keys(schema.pezzi).length, `${nome}: pezzi disegnati`);
        assert.equal((html.match(/zu-schema__casa--punto/g) || []).length, (schema.punti || []).length, `${nome}: punti`);
        assert.equal((html.match(/zu-schema__casa--presa/g) || []).length, (schema.prese || []).length, `${nome}: prese`);
        for (const casa of [...(schema.punti || []), ...(schema.prese || []), ...Object.keys(schema.pezzi)]) {
            assert.ok(caseDelloSchema(schema).includes(casa), `${nome}: ${casa} fuori dalla griglia`);
        }
    }
});

test('regole: i punti dei disegni sono tondi (li disegna lo sfondo, non un ::after)', () => {
    // Fatti con ::after, metà dei punti uscivano ovali (master-designer, 4.12.2026)
    assert.match(stile, /\.zu-schema__casa\.zu-schema__casa--punto \{\s*background-image: radial-gradient\(circle closest-side, var\(--mark\)/);
    assert.doesNotMatch(stile, /\.zu-schema__casa--punto::after/);
});

test('regole: i disegni dei pezzi dicono il vero, secondo il motore del gioco', () => {
    // I re stanno sulla colonna h: fuori dalla griglia a1-e5, e nessuno e' sotto scacco
    const casi = {
        re: '8/7k/8/8/8/2K5/8/8 w - - 0 1',
        donna: '8/7k/8/8/8/2Q5/8/7K w - - 0 1',
        torre: '8/7k/8/8/8/2R5/8/7K w - - 0 1',
        alfiere: '8/7k/8/8/8/2B5/8/7K w - - 0 1',
        cavallo: '8/7k/8/8/2P5/1PNP4/2P5/7K w - - 0 1',
        pedone: '8/7k/8/8/8/1n1p4/2P5/7K w - - 0 1'
    };
    const da = { re: 'c3', donna: 'c3', torre: 'c3', alfiere: 'c3', cavallo: 'c3', pedone: 'c2' };
    for (const [nome, fen] of Object.entries(casi)) {
        const schema = SCHEMI[nome];
        const vere = mosseVere(fen, da[nome], schema);
        assert.deepEqual([...(schema.punti || [])].sort(), vere.punti, `${nome}: dove puo' andare`);
        assert.deepEqual([...(schema.prese || [])].sort(), vere.prese, `${nome}: cosa puo' prendere`);
        // E il disegno ha i pezzi dove li ha la posizione
        const g = new ZeroUnoChessEngine();
        g.load(fen);
        for (const [casa, codice] of Object.entries(schema.pezzi)) {
            const vero = g.get(casa);
            assert.ok(vero, `${nome}: in ${casa} non c'e' niente`);
            assert.equal(`${vero.color}${vero.type.toUpperCase()}`, codice, `${nome}: pezzo in ${casa}`);
        }
    }
});

test('regole: l\'arrocco del disegno e\' quello vero', () => {
    const g = new ZeroUnoChessEngine();
    assert.ok(g.load('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1'));
    const arrocco = g.moves({ square: 'e1', verbose: true }).find((m) => m.to === 'g1');
    assert.ok(arrocco && arrocco.flags.includes('k'), 'il re in G1 e\' un arrocco');
    assert.deepEqual(SCHEMI.arroccoPrima.punti, ['g1']);
    for (const [casa, codice] of Object.entries(SCHEMI.arroccoPrima.pezzi)) {
        const vero = g.get(casa);
        assert.equal(`${vero.color}${vero.type.toUpperCase()}`, codice);
    }
    g.move({ from: 'e1', to: 'g1' });
    const dopo = {};
    for (const c of COLONNE) {
        const vero = g.get(`${c}1`);
        if (vero) dopo[`${c}1`] = `${vero.color}${vero.type.toUpperCase()}`;
    }
    assert.deepEqual(dopo, { ...SCHEMI.arroccoDopo.pezzi });
});

test('regole: la presa al varco del disegno e\' quella vera', () => {
    // Il disegno e' una striscia di tre righe: la riga 2 e' la quinta della scacchiera vera
    const g = new ZeroUnoChessEngine();
    assert.ok(g.load('7k/1p6/8/2P5/8/8/8/7K b - - 0 1'));
    g.move({ from: 'b7', to: 'b5' });
    const varco = g.moves({ square: 'c5', verbose: true }).find((m) => m.flags.includes('e'));
    assert.ok(varco, 'la presa al varco non c\'e\'');
    assert.equal(varco.to, 'b6');
    const giu = (casa) => `${casa[0]}${Number(casa[1]) - 3}`;
    assert.deepEqual(SCHEMI.varco.punti, [giu(varco.to)]);
    assert.deepEqual(SCHEMI.varco.prese, [giu('b5')]);
    assert.deepEqual({ ...SCHEMI.varco.pezzi }, { [giu('c5')]: 'wP', [giu('b5')]: 'bP' });
    // Se aspetti, non puoi piu': dopo una mossa a testa la presa sparisce
    g.move({ from: 'h1', to: 'g1' });
    g.move({ from: 'h8', to: 'g8' });
    assert.ok(!g.moves({ square: 'c5', verbose: true }).some((m) => m.flags.includes('e')));
});

test('regole: i disegni si fanno la prima volta che si apre il foglio, non all\'avvio', () => {
    const regole = leggi('src/ui/regole.js');
    assert.match(regole, /export function apriRegole\(\) \{\s*disegnaTutti\(\);/);
    assert.match(regole, /apriFoglio\('rulesSheet', \{ fuoco: 'rulesCloseBtn' \}\)/);
});

/* ------------------------------------------------------------------ */
/* Il pannello dell'allenatore                                          */
/* ------------------------------------------------------------------ */

const pannello = pezzo('<section id="coachPanel"', '</section>');

test('allenatore: il pannello parla piano a chi usa un lettore di schermo', () => {
    assert.match(pannello, /class="zu-allenatore" data-tono="consiglio" aria-labelledby="coachTitle"/);
    assert.match(pannello, /<h2 id="coachTitle"[^>]*>Allenatore<\/h2>/);
    // Sta prima dello stato della partita: sui telefoni piccoli i bottoni restano vicini alla scacchiera
    assert.ok(pagina.indexOf('id="coachPanel"') < pagina.indexOf('<div class="zu-stato">'), 'il pannello non e\' prima dello stato');
    assert.match(pannello, /id="coachText"[^>]*aria-live="polite"/);
    assert.match(pannello, /id="coachVerdict"[^>]*hidden/);
});

test('allenatore: i bottoni, e quelli della scelta nascosti finche\' non servono', () => {
    assert.match(pannello, /id="coachHelpBtn"[^>]*><span>Aiutami<\/span><\/button>/);
    assert.match(pannello, /id="coachRetryBtn"[^>]*hidden">Riprova<\/button>/);
    assert.match(pannello, /id="coachPlayOnBtn"[^>]*hidden">Gioca così<\/button>/);
    assert.match(pagina, /id="coachToggleBtn" type="button" class="zu-comando hidden" aria-pressed="false"/);
});

test('allenatore: si vede solo quando e\' acceso, e il segno del pericolo non e\' solo un colore', () => {
    assert.match(stile, /\.zu-allenatore \{[^}]*display: none/);
    assert.match(stile, /body\[data-allenatore="1"\] \.zu-allenatore \{ display: block; \}/);
    // Il pericolo si riconosce anche senza vedere i colori: e' tratteggiato
    assert.match(stile, /\.square\.segno-pericolo \{ outline: 3px dashed/);
    const comandi = leggi('src/ui/comandi.js');
    assert.match(comandi, /document\.body\.dataset\.allenatore = controIlComputer && state\.allenatore \? '1' : '';/);
});

test('allenatore: mentre aspetta la scelta, il titolo dice cosa scegliere e non annuncia lo scacco', () => {
    // Il titolo diceva «Tocca al computer» e sotto «Il computer aspetta la tua scelta» (master-designer, 4.12.2026)
    const pannelli = leggi('src/ui/panels.js');
    assert.match(pannelli, /const pausaAllenatore = Boolean\(state\.allenatoreAttende\) && controIlComputer;\s*if \(pausaAllenatore\) chiTocca = 'Scegli: «Riprova» o «Gioca così»';\s*if \(chess\.in_check\(\) && !pausaAllenatore\) \{/);
    assert.match(pannelli, /setText\(banner, 'Il computer aspetta la tua scelta'\);/);
});

/* ------------------------------------------------------------------ */
/* Uno di fronte all'altro                                              */
/* ------------------------------------------------------------------ */

test('di fronte: la carta di chi sta in alto e i suoi pezzi sono girati verso di lui', () => {
    assert.match(stile, /body\[data-faccia="1"\] \.zu-posto--alto \{ transform: rotate\(180deg\); \}/);
    // Si gira il disegno, non lo strato: lo strato ha la transizione, e il
    // pezzo farebbe mezzo giro a ogni arrivo e a ogni presa (revisione 4.12.2026)
    assert.match(stile, /\.piece-layer\[data-capovolto="1"\] > \.chess-piece \{ transform: rotate\(180deg\); \}/);
    assert.doesNotMatch(stile, /\.piece-layer\[data-capovolto="1"\] \{[^}]*rotate/);
    assert.doesNotMatch(stile, /\.chess-piece \{[^}]*transition/);
    // Sotto il puntatore il pezzo girato si alza lontano da chi siede in alto
    assert.match(stile, /\.square\.playable-piece:hover \.piece-layer\[data-capovolto="1"\] \{ transform: translateY\(2px\) scale\(1\.04\); \}/);
    // Anche il pezzo trascinato e la scelta della promozione
    assert.match(stile, /#floatingDragPiece\[data-capovolto="1"\] \{ transform: translate\(-50%, -50%\) rotate\(180deg\); \}/);
    assert.match(stile, /#promotionOverlay\[data-capovolto="1"\] \.zu-promo-scheda \{ transform: rotate\(180deg\); \}/);
});

test('di fronte: si girano solo i pezzi di chi sta in alto, e solo in due sullo stesso telefono', () => {
    const input = leggi('src/ui/input.js');
    assert.match(input, /function capovoltoPer\(colore\) \{\s*return state\.gameMode === 'local' && state\.facciaAFaccia && colore !== state\.boardOrientation \? '1' : '';/);
    const comandi = leggi('src/ui/comandi.js');
    assert.match(comandi, /document\.body\.dataset\.faccia = inDue && state\.facciaAFaccia \? '1' : '';/);
    // La scacchiera resta ferma: e' il punto di tutta la richiesta
    const modi = leggi('src/game/modes.js');
    assert.match(modi, /state\.facciaAFaccia = Boolean\(faccia\);\s*state\.localAutoFlip = !state\.facciaAFaccia;/);
});

test('di fronte: «Tocca a te» c\'e\' su tutte e due le carte, e si vede solo di fronte', () => {
    assert.equal((pagina.match(/<span class="zu-posto__tocca" aria-hidden="true">Tocca a te<\/span>/g) || []).length, 2);
    assert.match(stile, /\.zu-posto__tocca \{ display: none; \}/);
    assert.match(stile, /body\[data-faccia="1"\] \.zu-posto\[data-turno="1"\] \.zu-posto__tocca \{/);
});

test('di fronte: la pastiglia non copre i pezzi presi', () => {
    // Con cinque pezzi presi la pastiglia copriva due pezzi e il «+8» (master-designer, 4.12.2026)
    assert.match(stile, /body\[data-faccia="1"\] #topPlayerBadge,\s*body\[data-faccia="1"\] #bottomPlayerBadge \{ display: none; \}/);
    // La fila dei pezzi si stringe invece di passarle sotto: dal 9.12.2026 in
    // tutti i modi, non solo di fronte (tests/pezzi-presi.test.mjs)
    assert.match(stile, /#topCapturedPieces, #bottomCapturedPieces \{ display: flex; align-items: center; min-width: 0; overflow: hidden; padding-right: 3px; \}/);
});

/* ------------------------------------------------------------------ */
/* Il salvataggio si ricorda come si giocava                            */
/* ------------------------------------------------------------------ */

test('salvataggio: i tre modi nuovi si salvano e si riprendono, e i vecchi salvataggi restano validi', () => {
    const salva = leggi('src/core/persistence.js');
    assert.match(salva, /facciaAFaccia: state\.facciaAFaccia === true,/);
    assert.match(salva, /allenatore: state\.allenatore === true,/);
    assert.match(salva, /senzaOrologio: state\.senzaOrologio === true,/);
    const modi = leggi('src/game/modes.js');
    assert.match(modi, /state\.facciaAFaccia = state\.gameMode === 'local' && snapshot\.facciaAFaccia === true;/);
    // Chi aveva spento la vecchia spunta «La scacchiera si gira da sola»
    // ritrova la sua partita ferma (revisione 4.12.2026)
    assert.match(modi, /snapshot\.facciaAFaccia === undefined && vecchiaSpuntaSpenta\(\)\) \{\s*state\.facciaAFaccia = true;\s*\}\s*state\.localAutoFlip = !state\.facciaAFaccia;/);
    assert.match(modi, /return localStorage\.getItem\('zerouno_gira_da_sola'\) === '0';/);
    assert.match(modi, /state\.allenatore = state\.gameMode === 'ai' && snapshot\.allenatore === true;/);
    assert.match(modi, /state\.senzaOrologio = state\.gameMode === 'ai' && snapshot\.senzaOrologio === true;/);
});

test('salvataggio: una partita salvata che con le regole nuove e\' gia\' finita si chiude alla ripresa (revisione 4.12.2026)', () => {
    // Prima restava «Il computer sta pensando…» per sempre
    const modi = leggi('src/game/modes.js');
    assert.match(modi, /import \{ checkAndHandleGameOver \} from '\.\.\/ui\/gameover\.js';/);
    assert.match(modi, /renderBoard\(\);\s*(\/\/[^\n]*\n\s*)*if \(checkAndHandleGameOver\(\)\) return true;\s*showToast\('Partita ripresa/);
});

test('salvataggio: «Riprendi la partita» dice come si giocava', () => {
    // La funzione e' pura, ma il suo modulo carica Firebase: la si prende dal testo
    const schermi = leggi('src/ui/schermi.js');
    const nomi = schermi.match(/const NOMI_MODO = \{[\s\S]*?\n\};/);
    const funzione = schermi.match(/export function descriviSalvataggio\(snapshot\) \{[\s\S]*?\n\}/);
    assert.ok(nomi && funzione, 'non trovo descriviSalvataggio');
    const descrivi = new Function('traduci', `${nomi[0]}\n${funzione[0].replace('export ', '')}\nreturn descriviSalvataggio;`)(traduci);

    assert.equal(descrivi({ gameMode: 'ai', allenatore: true, moves: [1, 2, 3] }), 'Con l\'allenatore · mossa 2');
    assert.equal(descrivi({ gameMode: 'ai', moves: [] }), 'Contro il computer');
    assert.equal(descrivi({ gameMode: 'local', facciaAFaccia: true, moves: [1] }), 'Uno di fronte all\'altro · mossa 1');
    assert.equal(descrivi({ gameMode: 'local', moves: [] }), 'Sullo stesso telefono');
    // Un salvataggio vecchio, senza i campi nuovi
    assert.equal(descrivi({ gameMode: 'local', moves: [1, 2] }), 'Sullo stesso telefono · mossa 2');
    // Un campo strano non diventa vero
    assert.equal(descrivi({ gameMode: 'ai', allenatore: 'si', moves: [] }), 'Contro il computer');
});

test('orologio: senza orologio vale solo contro il computer', () => {
    const pannelli = leggi('src/ui/panels.js');
    assert.match(pannelli, /export function orologioSpento\(\) \{\s*const controIlComputer = state\.gameMode === 'ai' \|\| state\.gameMode === 'world-challenger';\s*return Boolean\(state\.senzaOrologio && controIlComputer\);/);
});

test('orologio: chi finisce il tempo perde, ma contro il solo re e\' patta (revisione 4.12.2026)', () => {
    const pannelli = leggi('src/ui/panels.js');
    assert.match(pannelli, /export function soloIlRe\(colore\) \{\s*return !chess\.board\(\)\.some\(\(riga\) => riga\.some\(\(p\) => p && p\.color === colore && p\.type !== 'k'\)\);/);
    assert.match(pannelli, /const altro = tocca === 'w' \? 'b' : 'w';/);
    assert.match(pannelli, /if \(state\[orologio\] <= 0\) \{\s*const esito = \{ vincitore: soloIlRe\(altro\) \? null : altro, motivo: MOTIVI\.tempo \};/);
    // E il foglio delle regole lo dice
    assert.match(foglio, /Chi finisce il tempo perde\. Se però all'avversario è rimasto solo il re, è patta: con il re da solo non si può dare matto\./);
});

/* ------------------------------------------------------------------ */
/* Prove vere, con una pagina finta                                     */
/* ------------------------------------------------------------------ */

/**
 * Mette una pagina finta al posto di document e window per la durata di
 * una prova, e alla fine rimette tutto com'era. I moduli del gioco toccano
 * la pagina solo quando si chiamano, non quando si caricano.
 */
async function conPaginaFinta(finta, prova) {
    const vecchi = {};
    for (const nome of Object.keys(finta)) {
        vecchi[nome] = Object.getOwnPropertyDescriptor(globalThis, nome);
        Object.defineProperty(globalThis, nome, { value: finta[nome], configurable: true, writable: true });
    }
    try {
        await prova();
    } finally {
        for (const [nome, descrittore] of Object.entries(vecchi)) {
            if (descrittore) Object.defineProperty(globalThis, nome, descrittore);
            else delete globalThis[nome];
        }
    }
}

function elementoFinto(classi = []) {
    const insieme = new Set(classi);
    return {
        dataset: {},
        textContent: '',
        classList: { add: (c) => insieme.add(c), remove: (c) => insieme.delete(c), contains: (c) => insieme.has(c) },
        hasAttribute: () => true,
        setAttribute() {},
        querySelector: () => null,
        querySelectorAll: () => [],
        focus() {}
    };
}

test('regole: il foglio si riapre dall\'inizio, anche se era stato fatto scorrere (revisione 4.12.2026)', async () => {
    const velo = elementoFinto(['zu-velo', 'hidden']);
    let scorrimento = 0;
    const foglio = {
        ...elementoFinto(),
        get scrollTop() { return scorrimento; },
        // Come nel browser: su un foglio ancora nascosto lo scorrimento non cambia
        set scrollTop(valore) { if (!velo.classList.contains('hidden')) scorrimento = valore; }
    };
    velo.querySelector = () => foglio;
    const elementi = { rulesSheet: velo, rulesCloseBtn: elementoFinto() };
    await conPaginaFinta({
        document: {
            activeElement: null,
            getElementById: (id) => elementi[id] || null,
            querySelector: (selettore) => (selettore === '#rulesSheet .zu-foglio' ? foglio : null),
            querySelectorAll: () => [],
            contains: () => true
        },
        requestAnimationFrame: (fn) => fn()
    }, async () => {
        const { apriRegole } = await import('../src/ui/regole.js');
        const { chiudiFoglio } = await import('../src/ui/fogli.js');
        apriRegole();
        scorrimento = 900;              // chi legge scorre fino a «Come si gioca qui»
        chiudiFoglio('rulesSheet');
        apriRegole();
        assert.equal(foglio.scrollTop, 0);
        chiudiFoglio('rulesSheet');
    });
});

test('fine partita: non tocca piu\' a nessuno, nessun orologio corre e la riga lo dice (revisione 4.12.2026)', async () => {
    const elementi = {};
    for (const id of ['gameStatusHeadline', 'modalOutcomeTitle', 'modalOutcomeSubtitle', 'modalPlayAgainBtn',
        'bottomTimerBox', 'topTimerBox', 'turnIndicatorDot', 'mouseInstructionBanner']) {
        elementi[id] = elementoFinto();
    }
    elementi.gameOverModal = elementoFinto(['zu-velo', 'hidden']);
    // Come li aveva disegnati l'ultima mossa, a partita ancora in corso
    elementi.bottomTimerBox.dataset.active = '1';
    elementi.turnIndicatorDot.dataset.state = 'you';
    elementi.mouseInstructionBanner.textContent = 'Clicca o trascina un pezzo, oppure usa le frecce e Invio';
    const posti = [elementoFinto(), elementoFinto()];
    posti[0].dataset.turno = '1';
    await conPaginaFinta({
        document: {
            activeElement: null,
            body: elementoFinto(),
            getElementById: (id) => elementi[id] || null,
            querySelector: () => null,
            querySelectorAll: (selettore) => (selettore === '.zu-posto' ? posti : []),
            contains: () => true
        },
        window: { dispatchEvent() {} },
        requestAnimationFrame: (fn) => fn()
    }, async () => {
        const { concludiPartita } = await import('../src/ui/gameover.js');
        const { chiudiFoglio } = await import('../src/ui/fogli.js');
        const { state } = await import('../src/core/state.js');
        const prima = { matchEnded: state.matchEnded, timerInterval: state.timerInterval, gameMode: state.gameMode };
        try {
            state.gameMode = 'local';
            state.timerInterval = null;
            concludiPartita({ vincitore: 'b', motivo: 'Scacco matto' });
            assert.deepEqual(posti.map((posto) => posto.dataset.turno), ['', '']);
            assert.equal(elementi.bottomTimerBox.dataset.active, '');
            assert.equal(elementi.topTimerBox.dataset.active, '');
            assert.equal(elementi.turnIndicatorDot.dataset.state, 'over');
            assert.equal(elementi.mouseInstructionBanner.textContent, 'Partita finita');
            assert.equal(elementi.gameStatusHeadline.textContent, 'Vince il Nero');
            chiudiFoglio('gameOverModal');
        } finally {
            Object.assign(state, prima);
        }
    });
});

/* ------------------------------------------------------------------ */
/* Senza rete                                                           */
/* ------------------------------------------------------------------ */

test('i tre file nuovi sono nella cache e nel precaricamento', () => {
    const sw = leggi('sw.js');
    for (const file of ['src/game/allenatore.js', 'src/ui/allenatore.js', 'src/ui/regole.js']) {
        assert.ok(sw.includes(`'./${file}'`), `${file} non e' nella cache`);
        assert.ok(pagina.includes(`<link rel="modulepreload" href="${file}">`), `${file} non e' precaricato`);
    }
});

test('pulito e semplice (titolare, 4.12.2026): sotto la scacchiera una riga, i comandi e le mosse', () => {
    const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
    const pagina = readFileSync(join(radice, 'index.html'), 'utf8');
    const stile = readFileSync(join(radice, 'src/css/styles.css'), 'utf8');
    const comandi = readFileSync(join(radice, 'src/ui/comandi.js'), 'utf8');
    const allenatore = readFileSync(join(radice, 'src/ui/allenatore.js'), 'utf8');

    const mosse = pagina.slice(pagina.indexOf('id="pannelloMosse"'));
    const campo = mosse.indexOf('id="notationMoveInput"');
    assert.ok(campo > 0 && campo < mosse.indexOf('</details>'), 'la mossa scritta non sta dentro Mosse');
    assert.equal(pagina.split('id="notationMoveInput"').length, 2, 'la mossa scritta compare due volte');

    assert.doesNotMatch(stile, /#gameModePill \{ display: inline-block/, 'la pastiglia torna sul computer');
    const titolo = stile.match(/#gameStatusHeadline \{[^}]*\}/)[0];
    assert.doesNotMatch(titolo, /Cormorant/, 'lo stato e\' ancora un titolo');
    assert.match(stile, /#turnIndicatorDot\[data-state="review"\] \+ \.zu-stato__testi #mouseInstructionBanner/,
        'nella revisione non si vede come tornare alla partita');

    assert.match(stile, /body\[data-faccia="1"\] \.zu-stato:not\(:has\(#turnIndicatorDot:is\(\[data-state="review"\], \[data-state="over"\]\)\)\) \{ display: none; \}/,
        'uno di fronte all\'altro la riga sotto la scacchiera resta');
    assert.match(comandi, /mostra\('flipBoardBtn', inDue && !state\.facciaAFaccia\)/, '«Gira» resta uno di fronte all\'altro');

    assert.doesNotMatch(allenatore, /rigaGiudizio\(\{ voto: 'consiglio', testo: TESTI\.benvenuto \}\)/, 'il saluto sopra il consiglio e\' tornato');
});

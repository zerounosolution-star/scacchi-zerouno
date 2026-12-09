/**
 * I PEZZI PRESI SI VEDONO (9 dicembre 2026)
 *
 *   npm test
 *
 * Richiesta del titolare:
 *   «nella scacchiera quando gioco e prendo le pedine nere del avversario
 *    non si vedono sotto perche il sfondo e nero»
 *
 * I pezzi neri sono disegnati scuri (#23211E) e la pagina e' scura
 * (#11100E): 1,18:1, cioe' invisibili. Adesso la fila dei pezzi neri presi
 * si posa su una casa chiara della scacchiera, come in partita, e quando i
 * pezzi sono tanti la fila si stringe invece di passare sotto l'orologio.
 * La soluzione l'hanno scelta tre giudici indipendenti, master-designer
 * compreso, fra cinque disegnate col foglio vero.
 *
 * Qui si prova che:
 *   - la fila dice di che colore sono i suoi pezzi, sopra e sotto, anche
 *     con la scacchiera girata (la funzione vera, su una pagina finta);
 *   - il foglio di stile mette la casa chiara solo sotto i neri, e solo se
 *     c'e' almeno un pezzo;
 *   - in tutti e tre i temi della scacchiera il nero sulla casa chiara si
 *     legge, misurato sui colori veri dei file.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PIECE_SVGS } from '../src/data/pieces.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');
// Senza i commenti: una regola chiusa in un commento non vale, e la prova
// non deve contarla (revisione del codice, 9.12.2026)
const stile = leggi('src/css/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

/*
 * La fila dei pezzi presi la scrive ui/panels.js, che per la strada carica
 * anche il gioco online, e quello prende Firebase dalla rete (https://).
 * Le prove girano senza rete: al posto di Firebase entra un modulo vuoto
 * con gli stessi nomi, letti dai file veri. Vale solo per questo file.
 */
const nomiDiFirebase = new Set();
for (const nomeFile of readdirSync(join(radice, 'src/online'))) {
    if (!nomeFile.endsWith('.js')) continue;
    const testo = leggi(`src/online/${nomeFile}`);
    for (const [, nomi] of testo.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']https:/g)) {
        for (const nome of nomi.split(',')) {
            const esportato = nome.trim().split(/\s+as\s+/)[0];
            if (esportato) nomiDiFirebase.add(esportato);
        }
    }
}
const moduloVuoto = [...nomiDiFirebase].map((nome) => `export function ${nome}() {}`).join('\n');
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
    if (specifier.startsWith('https:')) return { url: specifier, shortCircuit: true };
    return next(specifier, context);
}
export async function load(url, context, next) {
    if (url.startsWith('https:')) return { format: 'module', source: ${JSON.stringify(moduloVuoto)}, shortCircuit: true };
    return next(url, context);
}`));

/* ------------------------------------------------------------------ */
/* Contrasto WCAG 2.x                                                   */
/* ------------------------------------------------------------------ */

function luminanza(hex) {
    const h = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4]
        .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrasto(a, b) {
    const [chiaro, scuro] = [luminanza(a), luminanza(b)].sort((x, y) => y - x);
    return (chiaro + 0.05) / (scuro + 0.05);
}

/** I colori pieni dei pezzi neri, presi dai disegni veri. */
function riempimentiScuriDeiNeri() {
    const colori = new Set();
    for (const [chiave, svg] of Object.entries(PIECE_SVGS)) {
        if (!chiave.startsWith('b')) continue;
        for (const [, hex] of svg.matchAll(/fill="(#[0-9A-Fa-f]{6})"/g)) {
            // L'occhio del cavallo e le righe dei dettagli sono chiari: contano i corpi scuri
            if (luminanza(hex) < 0.1) colori.add(hex.toUpperCase());
        }
    }
    return [...colori];
}

/* ------------------------------------------------------------------ */
/* Il foglio di stile                                                   */
/* ------------------------------------------------------------------ */

test('foglio: sotto i pezzi neri presi c\'e\' una casa chiara, solo se ci sono pezzi', () => {
    assert.match(stile,
        /#topCapturedPieces\[data-colore="b"\]:not\(:empty\),\s*#bottomCapturedPieces\[data-colore="b"\]:not\(:empty\) \{[^}]*background: var\(--sq-light\);[^}]*\}/,
        'manca la casa chiara sotto le file dei neri');
    // Mai una casa sotto i bianchi: sono gia' chiari, sarebbe un elemento in piu'
    assert.doesNotMatch(stile, /CapturedPieces\[data-colore="w"\]/, 'una casa anche sotto i bianchi');
    // L'ombra dei pezzi grandi sporca la casa e faceva passare i pezzi sopra l'orologio
    assert.match(stile, /#topCapturedPieces \.chess-piece, #bottomCapturedPieces \.chess-piece \{ filter: none; \}/);
});

test('foglio: la fila dei pezzi presi si stringe invece di passare sotto l\'orologio, in tutti i modi', () => {
    assert.match(stile,
        /#topCapturedPieces, #bottomCapturedPieces \{ display: flex; align-items: center; min-width: 0; overflow: hidden; padding-right: 3px; \}/);
    // La vecchia regola valeva solo uno di fronte all'altro: ora e' quella di tutti
    assert.doesNotMatch(stile, /body\[data-faccia="1"\] #topCapturedPieces/);
});

test('contrasto: il nero dei pezzi si legge sulla casa chiara di tutti e tre i temi', () => {
    const neri = riempimentiScuriDeiNeri();
    assert.ok(neri.length > 0, 'nessun pezzo nero trovato nei disegni');

    const caseChiare = [...stile.matchAll(/--sq-light: (#[0-9A-Fa-f]{6});/g)].map((m) => m[1]);
    assert.equal(caseChiare.length, 3, `temi trovati: ${caseChiare.join(', ')}`);

    const fondo = stile.match(/--bg: (#[0-9A-Fa-f]{6});/)[1];
    for (const casa of caseChiare) {
        for (const nero of neri) {
            const c = contrasto(nero, casa);
            assert.ok(c >= 4.5, `${nero} su ${casa}: ${c.toFixed(2)}:1, serve almeno 4,5:1`);
        }
        // La casa stessa si stacca dal fondo della pagina (oggetto grafico, almeno 3:1)
        const c = contrasto(casa, fondo);
        assert.ok(c >= 3, `${casa} su ${fondo}: ${c.toFixed(2)}:1`);
    }
});

/* ------------------------------------------------------------------ */
/* La funzione vera, su una pagina finta                                */
/* ------------------------------------------------------------------ */

/**
 * Mette una pagina finta al posto di document per la durata di una prova,
 * e alla fine rimette tutto com'era (come in tests/imparare.test.mjs).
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

// Il Bianco prende pedone, donna, alfiere, cavallo e torre neri; il Nero tre pedoni e la donna bianchi
const PARTITA = ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5g2', 'f1g2', 'c8h3', 'g2h3', 'b8c6',
    'd2d4', 'c6d4', 'd1d4', 'a8d8', 'd4d8', 'e8d8'];

const quanti = (html) => (html.match(/<span>/g) || []).length;

test('fila: dice di che colore sono i suoi pezzi, sopra e sotto, anche con la scacchiera girata', async () => {
    const elementi = {
        bottomCapturedPieces: { innerHTML: '', dataset: {} },
        topCapturedPieces: { innerHTML: '', dataset: {} },
        bottomMaterialDiff: { textContent: '' },
        topMaterialDiff: { textContent: '' }
    };
    await conPaginaFinta({
        document: { getElementById: (id) => elementi[id] || null }
    }, async () => {
        const { updateCapturedMaterialUI } = await import('../src/ui/panels.js');
        const { chess, state } = await import('../src/core/state.js');
        const prima = { orientamento: state.boardOrientation, fen: chess.fen() };
        const sotto = elementi.bottomCapturedPieces;
        const sopra = elementi.topCapturedPieces;
        try {
            // A partita appena iniziata le file sono vuote: niente casa chiara (:empty)
            chess.reset();
            state.boardOrientation = 'w';
            updateCapturedMaterialUI();
            assert.equal(sotto.innerHTML, '');
            assert.equal(sopra.innerHTML, '');

            for (const m of PARTITA) {
                assert.ok(chess.move({ from: m.slice(0, 2), to: m.slice(2, 4) }), `mossa rifiutata: ${m}`);
            }

            // Chi gioca col Bianco sta sotto: sotto i neri presi, sopra i bianchi
            updateCapturedMaterialUI();
            assert.equal(sotto.dataset.colore, 'b');
            assert.equal(sopra.dataset.colore, 'w');
            assert.equal(quanti(sotto.innerHTML), 5);
            assert.equal(quanti(sopra.innerHTML), 4);
            assert.ok(sotto.innerHTML.includes('fill="#23211E"'), 'sotto non ci sono i disegni dei neri');
            assert.ok(!sopra.innerHTML.includes('fill="#23211E"'), 'sopra c\'e\' un pezzo nero');
            assert.equal(elementi.bottomMaterialDiff.textContent, '+9');

            // Scacchiera girata, chi gioca col Nero sta sotto: la casa chiara passa sopra
            state.boardOrientation = 'b';
            updateCapturedMaterialUI();
            assert.equal(sotto.dataset.colore, 'w');
            assert.equal(sopra.dataset.colore, 'b');
            assert.equal(quanti(sotto.innerHTML), 4);
            assert.equal(quanti(sopra.innerHTML), 5);
            assert.equal(elementi.topMaterialDiff.textContent, '+9');
        } finally {
            state.boardOrientation = prima.orientamento;
            chess.load(prima.fen);
        }
    });
});

/**
 * TEST DELLO SCHERMO INTERO (23.12.2026)
 *
 *   npm test
 *
 * Il titolare: «voglio la possibilita' quando faccio schermo intero che occupa
 * tutto lo schermo del gioco». Qui si prova quando comincia e quando finisce, con
 * una pagina finta. Come viene davvero si guarda in Chrome.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Elemento, montaPagina } from './aiuti/pagina-finta.mjs';
import { setupFullscreen } from '../src/ui/fullscreen.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');
const respira = () => new Promise((fatto) => setImmediate(fatto));

/**
 * Una pagina con il suo browser.
 * @param {'sa'|'rifiuta'|'non sa'} browser  se sa mettere una pagina a schermo intero
 */
function apri(browser = 'sa', { f11 = false } = {}) {
    const pagina = montaPagina({ largo: 1536 }), { documento, finestra, elementi } = pagina, html = documento.documentElement;
    const vista = new Elemento('meta', { content: '' }), chieste = [], annunci = [], modo = { matches: f11, ascolta: [], addEventListener: (tipo, fn) => modo.ascolta.push(fn) };
    documento.querySelector = (q) => (q === 'meta[name="viewport"]' ? vista : null);
    documento.fullscreenElement = null;
    const diventa = (chi) => { documento.fullscreenElement = chi; documento.succede('fullscreenchange'); };
    documento.exitFullscreen = async () => diventa(null);
    if (browser !== 'non sa') html.requestFullscreen = async (come) => { chieste.push(come); if (browser === 'rifiuta') throw new TypeError('no'); diventa(html); };
    const normale = finestra.matchMedia;
    finestra.matchMedia = (domanda) => (domanda === '(display-mode: fullscreen)' ? modo : normale(domanda));
    finestra.addEventListener('zu:schermo-intero', () => annunci.push(html.dataset.intero === '1'));
    setupFullscreen();
    const el = (id) => elementi.get(id);
    return {
        ...pagina, html, vista, chieste, annunci, el, diventa,
        intero: () => html.dataset.intero === '1',
        async preme(id) { el(id).succede('click'); await respira(); },
        f11(si) { modo.matches = si; modo.ascolta.forEach((fn) => fn()); }
    };
}

test('schermo intero: il tasto fa entrare e uscire, e dice sempre cosa fara\'', async () => {
    const p = apri();
    assert.deepEqual([p.intero(), p.el('fullscreenLabel').textContent, p.annunci], [false, 'Schermo intero', []]);
    await p.preme('fullscreenBtn');
    assert.deepEqual(p.chieste, [{ navigationUI: 'hide' }], 'su Android resterebbe la barra del browser');
    assert.deepEqual([p.intero(), p.el('fullscreenLabel').textContent], [true, 'Esci dallo schermo intero']);
    assert.match(p.vista.getAttribute('content'), /viewport-fit=cover/, 'accanto al foro della fotocamera resta una fascia');
    await p.preme('fullscreenBtn');
    assert.deepEqual([p.intero(), p.el('fullscreenLabel').textContent], [false, 'Schermo intero']);
    assert.doesNotMatch(p.vista.getAttribute('content'), /viewport-fit/);
    assert.deepEqual(p.annunci, [true, false], 'chi si sposta a schermo intero lo sa una volta sola per cambio');
});

test('schermo intero: Esc e il tasto indietro del telefono riportano tutto com\'era', async () => {
    const p = apri();
    await p.preme('fullscreenBtn');
    // Lo fa il browser da solo: la pagina riceve solo l'evento
    p.diventa(null);
    assert.equal(p.intero(), false);
});

test('schermo intero: «Riduci» esce, e la tastiera riparte dal tasto accanto', async () => {
    const p = apri();
    await p.preme('fullscreenBtn');
    await p.preme('riduciBtn');
    assert.deepEqual([p.intero(), p.documento.fullscreenElement, p.documento.activeElement.id], [false, null, 'settingsBtn']);
});

for (const browser of ['non sa', 'rifiuta']) {
    test(`schermo intero: se il browser ${browser === 'non sa' ? 'non lo sa fare' : 'si rifiuta'}, il gioco si prende tutta la pagina`, async () => {
        // Safari su iPhone, e le app che aprono i link dentro di se'
        const p = apri(browser);
        await p.preme('fullscreenBtn');
        assert.equal(p.intero(), true);
        await p.preme('riduciBtn');
        assert.equal(p.intero(), false);
        await p.preme('fullscreenBtn');
        assert.equal(p.intero(), true, 'la seconda volta non riparte');
    });
}

test('schermo intero: con F11 e\' lo stesso, e «Riduci» rimette la pagina di sempre', async () => {
    const p = apri();
    p.f11(true);
    assert.equal(p.intero(), true, 'F11 non manda un evento alla pagina: lo dice solo display-mode');
    // Da F11 esce solo chi gioca: qui torna almeno l'impaginazione
    await p.preme('riduciBtn');
    assert.deepEqual([p.intero(), p.chieste.length], [false, 0]);
    await p.preme('fullscreenBtn');
    assert.deepEqual([p.intero(), p.chieste.length], [true, 0]);
    await p.preme('riduciBtn');
    p.f11(false);
    p.f11(true);
    assert.equal(p.intero(), true, 'chi rientra con F11 lo ritrova');
    assert.equal(apri('sa', { f11: true }).intero(), true, 'chi apre il gioco gia\' con F11');
});

test('schermo intero: un video a schermo intero non sposta il gioco che c\'e\' sotto', async () => {
    const p = apri();
    p.diventa(p.el('zerounoVideoFrame') || new Elemento('iframe'));
    assert.equal(p.intero(), false);
    p.diventa(null);
    await p.preme('fullscreenBtn');
    p.diventa(new Elemento('iframe'));
    assert.equal(p.intero(), true);
});

test('schermo intero: in partita spariscono testata, condividi e piede, e si torna indietro', () => {
    const stile = leggi('src/css/styles.css'), sezione = stile.slice(stile.indexOf('15. SCHERMO INTERO'), stile.indexOf('16. LA FINE DELLA PARTITA')), pagina = leggi('index.html');
    assert.match(pagina, /<button id="riduciBtn"[^>]*aria-label="Schermo normale: esci dallo schermo intero"/, 'il nome letto deve cominciare con le parole che si vedono');
    assert.match(pagina, /<span class="zu-tasto__etichetta">Schermo normale<\/span>/);
    assert.match(sezione, /\.zu-solo-intero \{ display: none; \}\n\[data-intero="1"\] \.zu-solo-intero \{ display: inline-flex; \}/);
    for (const cosa of ['#shareAppBtn', '.zu-piede', 'body[data-vista="partita"] .zu-marchio']) assert.ok(sezione.includes(`[data-intero="1"] ${cosa}`), `${cosa} resta in mezzo`);
    // Solo qui: senza <html data-intero="1"> non deve cambiare niente
    const senzaCommenti = sezione.slice(sezione.indexOf('*/') + 2).replace(/\/\*[\s\S]*?\*\//g, '');
    const regole = [...senzaCommenti.matchAll(/(?:^|[{}])\s*([^{}@]+?)\s*\{/g)].map((m) => m[1]).filter((r) => r !== '.zu-solo-intero');
    assert.ok(regole.length > 50, 'la lettura delle regole non funziona piu\'');
    // Le virgole dentro le parentesi non dividono due regole
    const divise = (regola) => { let dentro = 0; return [...regola].map((c) => { dentro += (c === '(') - (c === ')'); return c === ',' && !dentro ? '\n' : c; }).join('').split('\n').map((x) => x.trim()).filter(Boolean); };
    for (const regola of regole.flatMap(divise)) assert.match(regola, /^\[data-intero="1"\]/, `vale anche fuori dallo schermo intero: ${regola}`);
});

test('schermo intero: l\'orologio non si sposta, e sul tablet in piedi i comandi riempiono la riga', () => {
    const stile = leggi('src/css/styles.css'), sezione = stile.slice(stile.indexOf('15. SCHERMO INTERO'), stile.indexOf('16. LA FINE DELLA PARTITA'));
    const blocco = (inizio) => { const da = sezione.indexOf(inizio); assert.ok(da >= 0, `manca ${inizio}`); return sezione.slice(da, sezione.indexOf('\n}\n', da)); };
    // I pezzi presi sotto il nome lo allungavano, e l'orologio scendeva: stanno oltre l'orologio, e in 3D solo accanto alla scacchiera
    const largo = blocco('@media (orientation: landscape) {');
    assert.match(largo, /:is\(#topCapturedPieces, #bottomCapturedPieces\) \{ position: absolute;/);
    assert.match(largo, /\[data-intero="1"\]\[data-tre="1"\] body\[data-vista="partita"\] :is\(#topCapturedPieces, #bottomCapturedPieces\) \{ display: none; \}/);
    assert.match(largo, /\.zu-posto:not\(\[data-turno="1"\]\) \.zu-posto__tocca \{ visibility: hidden; \}/, 'uno di fronte all\'altro gli orologi saltano a ogni mossa');
    // Da 900 punti in su .zu-app e' una griglia con align-items: start, che qui stringerebbe i comandi in un angolo
    assert.match(blocco('@media (orientation: portrait) {'), /\.zu-app \{[^}]*flex-direction: column; align-items: stretch; gap: 0;/);
});

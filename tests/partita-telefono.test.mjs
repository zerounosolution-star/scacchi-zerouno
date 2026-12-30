/**
 * TEST DELLA PARTITA SUL TELEFONO (24.12.2026)
 *
 *   npm test
 *
 * Il titolare, dal suo telefono: «Versione mobile non hai aggiustato per niente il
 * menu' e i messaggi non ci sono piu'». Il menu e la fine della partita erano gia'
 * rifatti, la partita in mezzo no, e nessun controllo lo diceva.
 *
 * Qui si tiene fermo quello che si legge senza browser: i comandi della partita
 * stanno nella barra in basso, ogni misura di schermo ha una sola impaginazione, e il
 * resto del gioco non cambia. Come viene davvero si guarda in Chrome. I messaggi con
 * il computer sono in messaggi-schermo.test.mjs.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Elemento, montaPagina } from './aiuti/pagina-finta.mjs';
import { setupFullscreen, DI_LATO } from '../src/ui/fullscreen.js';
import { setupReviewControls } from '../src/ui/review.js';
import { state } from '../src/core/state.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');
const dopo = () => new Promise((fatto) => setTimeout(fatto, 5));

const stile = leggi('src/css/styles.css');
/** La sezione della partita sul telefono, senza i commenti. */
const inizia = (titolo) => stile.lastIndexOf('/* ====', stile.indexOf(titolo));
const sezione = stile.slice(inizia('17. LA PARTITA SUL TELEFONO'), inizia('18. LO SPONSOR')).replace(/\/\*[\s\S]*?\*\//g, '');

/* ------------------------------------------------------------------ */
/* I comandi nella barra                                                */
/* ------------------------------------------------------------------ */

test('la barra della partita comincia con «Home», che porta al menu come «Menu» in alto', () => {
    const pagina = leggi('index.html').replace(/<!--[\s\S]*?-->/g, ''), main = leggi('src/main.js');
    const comandi = pagina.slice(pagina.indexOf('class="zu-comandi"'), pagina.indexOf('<section id="messaggi"'));
    const tasti = [...comandi.matchAll(/<button id="(\w+)"/g)].map(([, id]) => id);
    assert.deepEqual(tasti, ['comandoHomeBtn', 'flipBoardBtn', 'undoMoveBtn', 'newGameQuickBtn', 'coachToggleBtn', 'messaggiBtn', 'drawGameBtn', 'resignGameBtn']);
    for (const tasto of ['menuBtn', 'comandoHomeBtn']) assert.ok(main.includes(`su('${tasto}', tornaAlMenu);`), tasto);

    // Fuori dal telefono in piedi «Home» non c'e': c'e' «Menu». Sul telefono il contrario, tranne mentre si aspetta l'amico
    assert.match(stile, /\n\.zu-comando-casa,\n\.zu-corta \{ display: none; \}/);
    assert.match(sezione, /:root body\[data-vista="partita"\] \.zu-comando-casa \{ display: flex; \}/);
    assert.match(sezione, /:root body\[data-vista="partita"\]:not\(\[data-attesa\]\) #menuBtn,[^{}]*\{ display: none; \}/);
});

test('la barra della partita sta ferma in basso, alla stessa altezza di quella del menu', () => {
    const barra = sezione.match(/\.zu-comandi \{([^}]*)\}/)[1];
    for (const pezzo of ['position: fixed;', 'bottom: calc(var(--barra-stacco) + env(safe-area-inset-bottom));', 'height: var(--barra);']) assert.ok(barra.includes(pezzo), pezzo);
    // Quello che ci sta sopra le lascia il posto: era il guasto, i comandi finivano sotto il bordo
    assert.match(sezione, /\.zu-partita \{[^}]*padding: 0 12px calc\(var\(--barra-cima\) \+ 8px\);/);
});

test('i comandi accorciati si sentono interi con un lettore di schermo', () => {
    const pagina = leggi('index.html');
    assert.ok(pagina.includes('<span>Annulla<span class="zu-lunga"> mossa</span></span>'));
    // Quello che si legge sta anche nel nome che si sente: «Ricomincia» sul telefono, «Nuova partita» altrove
    assert.match(pagina, /<button id="newGameQuickBtn"[^>]*aria-label="Ricomincia: nuova partita">[\s\S]*?<span><span class="zu-corta">Ricomincia<\/span><span class="zu-lunga">Nuova partita<\/span><\/span>/);
    assert.match(stile, /\n\.zu-corta \{ display: none; \}/);
    assert.match(sezione, /\.zu-corta \{ display: inline; \}/);
    const avvio = leggi('src/tre/avvio.js');
    assert.match(avvio, /'Raddrizza\| la scacchiera' : 'Vedi tutta\| la scacchiera'/);
    assert.match(avvio, /const \[parole, coda\] = traduci\(frase\)\.split\('\|'\);[\s\S]*resto\.className = 'zu-lunga'; resto\.textContent = coda;/);
    // Nascosta agli occhi, non a chi ascolta
    const lunga = sezione.match(/\.zu-lunga \{([^}]*)\}/)[1];
    assert.match(lunga, /clip-path: inset\(50%\)/);
    assert.doesNotMatch(lunga, /display: none|visibility: hidden/);
});

/* ------------------------------------------------------------------ */
/* Ogni misura ha una sola impaginazione                                */
/* ------------------------------------------------------------------ */

/** Cosa risponderebbe il browser a queste domande, con una finestra larga e alta cosi'. */
function risponde(domande, larga, alta) {
    const vale = (domanda) => domanda.trim().split(' and ').every((pezzo) => {
        const [, cosa, valore] = pezzo.match(/^\((orientation|(?:min|max)-(?:width|height|aspect-ratio)): ([^)]+)\)$/) || assert.fail(`domanda nuova: ${pezzo}`);
        if (cosa === 'orientation') return (alta >= larga ? 'portrait' : 'landscape') === valore;
        const misura = cosa.endsWith('width') ? larga : cosa.endsWith('height') ? alta : larga / alta;
        const [sopra, sotto = 1] = valore.split('/').map(parseFloat);
        return cosa.startsWith('min') ? misura >= sopra / sotto : misura <= sopra / sotto;
    });
    return domande.split(',').some(vale);
}

const IN_PIEDI = sezione.match(/@media ([^{]+) \{/)[1];

test('ogni telefono ha la barra in basso o le tre colonne: mai tutte e due, mai nessuna', () => {
    const doppie = [], scoperte = [];
    for (let larga = 280; larga < 1400; larga += 7) {
        for (let alta = 200; alta < 1400; alta += 9) {
            const inPiedi = risponde(IN_PIEDI, larga, alta), diLato = risponde(DI_LATO, larga, alta);
            if (inPiedi && diLato) doppie.push(`${larga}x${alta}`);
            // Sotto i 900 non resta la pagina di prima, coi comandi sotto il bordo
            if (larga < 900 && !inPiedi && !diLato) scoperte.push(`${larga}x${alta}`);
            if (larga >= 960) assert.ok(!inPiedi && !diLato, `il computer non c'entra: ${larga}x${alta}`);
        }
    }
    assert.deepEqual([doppie.slice(0, 5), scoperte.slice(0, 5)], [[], []]);
});

test('i telefoni veri, con le barre del browser: come li vede chi gioca', () => {
    for (const [chi, larga, alta] of [['quello del titolare', 411, 687], ['iPhone 15', 390, 664], ['iPhone SE', 375, 548], ['pieghevole chiuso', 344, 882], ['tavoletta', 820, 1180], ['schermo diviso in due', 411, 380]]) {
        assert.deepEqual([risponde(IN_PIEDI, larga, alta), risponde(DI_LATO, larga, alta)], [true, false], chi);
    }
    for (const [chi, larga, alta] of [['quello del titolare', 891, 331], ['iPhone 15', 844, 390], ['iPhone SE', 667, 331], ['il piu\' grande', 932, 430], ['pieghevole aperto', 841, 590]]) {
        assert.deepEqual([risponde(IN_PIEDI, larga, alta), risponde(DI_LATO, larga, alta)], [false, true], `${chi}, di lato`);
    }
    for (const [larga, alta] of [[1440, 900], [1280, 640], [900, 760]]) assert.deepEqual([risponde(IN_PIEDI, larga, alta), risponde(DI_LATO, larga, alta)], [false, false], `${larga}x${alta}`);
});

test('la sezione del telefono tocca solo la partita, e solo sotto i 900 punti (o col telefono grande di lato)', () => {
    const [fuori, ...blocchi] = sezione.split(/^@media /m);
    assert.equal(fuori.trim(), '', 'una regola fuori dalle @media cambierebbe anche il computer');
    for (const blocco of blocchi) {
        const domanda = blocco.slice(0, blocco.indexOf(' {')), regole = blocco.slice(blocco.indexOf('{') + 1, blocco.lastIndexOf('}'));
        if (!domanda.startsWith('(prefers-')) for (const una of domanda.split(',')) assert.ok(una.trim() === '(orientation: landscape) and (max-width: 959.98px) and (max-height: 520px)' || Number((una.match(/max-width: ([\d.]+)px/) || [])[1]) < 900, `@media ${una}`);
        for (const [, scelti] of regole.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
            // Una virgola fuori dalle parentesi separa due scelte
            for (const uno of scelti.trim().split(/,(?![^(]*\))/)) assert.match(uno.trim(), /^:root(?:\[[^\]]+\]|:not\([^)]*\))*(?::has\(body\[data-vista="partita"\]\)| body\[data-(?:vista="partita"|allenatore="1")\])/, uno);
        }
    }
});

/* ------------------------------------------------------------------ */
/* Il telefono di lato                                                  */
/* ------------------------------------------------------------------ */

/** Un telefono che si gira. */
function telefono() {
    const pagina = montaPagina({ largo: 411 }), { documento, finestra, elementi, corpo } = pagina, html = documento.documentElement;
    const vista = new Elemento('meta', { content: 'width=device-width, initial-scale=1.0' }), annunci = [], guarda = [];
    documento.querySelector = (q) => (q === 'meta[name="viewport"]' ? vista : null);
    documento.fullscreenElement = null;
    html.requestFullscreen = async () => { documento.fullscreenElement = html; documento.succede('fullscreenchange'); };
    documento.exitFullscreen = async () => { documento.fullscreenElement = null; documento.succede('fullscreenchange'); };
    const lato = { matches: false, ascolta: [], addEventListener: (tipo, fn) => lato.ascolta.push(fn) };
    finestra.matchMedia = (domanda) => (domanda === DI_LATO ? lato : { matches: false, addEventListener() {} });
    globalThis.MutationObserver = finestra.MutationObserver = class { constructor(fn) { guarda.push(fn); } observe() {} };
    finestra.addEventListener('zu:schermo-intero', () => annunci.push(html.dataset.intero === '1'));
    setupFullscreen();
    delete globalThis.MutationObserver;
    return {
        ...pagina, vista, annunci, el: (id) => elementi.get(id),
        gira(si) { lato.matches = si; lato.ascolta.forEach((fn) => fn()); },
        va(dove) { corpo.dataset.vista = dove; guarda.forEach((fn) => fn()); },
        com: () => [html.dataset.intero === '1', html.dataset.diLato === '1']
    };
}

test('il telefono di lato, mentre si gioca, prende le tre colonne. Nel menu no', () => {
    const t = telefono();
    t.va('menu');
    t.gira(true);
    assert.deepEqual(t.com(), [false, false], 'il menu di lato ci sta gia\'');
    t.va('partita');
    assert.deepEqual(t.com(), [true, true], 'la partita comincia col telefono gia\' di lato');
    t.gira(false);
    assert.deepEqual(t.com(), [false, false]);
    t.gira(true);
    t.va('menu');
    assert.deepEqual(t.com(), [false, false]);
    assert.deepEqual(t.annunci, [true, false, true, false], 'chi ridisegna lo sa una volta sola per cambio');
});

test('di lato non e\' «schermo intero»: il tasto lo dice ancora, e non c\'e\' niente da cui uscire', async () => {
    const t = telefono(), prima = t.vista.getAttribute('content');
    t.va('partita');
    t.gira(true);
    const dice = () => [t.el('fullscreenLabel').textContent, t.el('riduciBtn').hidden];
    assert.deepEqual([...dice(), t.vista.getAttribute('content')], ['Schermo intero', true, prima]);
    // Chi lo tocca toglie anche le barre del browser. Uscendo resta di lato
    t.el('fullscreenBtn').succede('click');
    await dopo();
    assert.deepEqual([...dice(), ...t.com()], ['Esci dallo schermo intero', false, true, true]);
    t.el('riduciBtn').succede('click');
    await dopo();
    assert.deepEqual([...dice(), ...t.com()], ['Schermo intero', true, true, true]);
});

test('la tastiera che schiaccia la pagina non la gira: chi scrive il nome resta dov\'e\'', async () => {
    const t = telefono();
    t.va('partita');
    t.documento.activeElement = new Elemento('input');
    t.gira(true);
    assert.deepEqual(t.com(), [false, false], 'il campo sparirebbe sotto le dita');
    // Finito di scrivere, se e' davvero di lato lo diventa
    t.documento.activeElement = t.corpo;
    t.documento.succede('focusout');
    await dopo();
    assert.deepEqual(t.com(), [true, true]);
});

test('sugli schermi bassi le impostazioni scorrono da sole: la testata sta ferma, e le ultime voci non si raggiungevano', () => {
    const [, domanda, regola] = stile.match(/@media ([^{]+) \{\n    \.zu-pop \{([^}]*)\}/);
    for (const [larga, alta] of [[891, 331], [844, 390], [411, 380], [1280, 540]]) assert.ok(risponde(domanda, larga, alta), `${larga}x${alta}`);
    assert.ok(!risponde(domanda, 1440, 900));
    assert.match(regola, /max-height: calc\(100dvh - var\(--testata\) - 16px\); overflow: hidden auto;/);
});

/* ------------------------------------------------------------------ */
/* Le mosse                                                             */
/* ------------------------------------------------------------------ */

test('sul telefono chi chiude «Mosse» torna alla partita: «Torna alla partita» e\' li\' dentro', () => {
    for (const [largo, torna] of [[411, true], [1280, false]]) {
        const { elementi, finestra } = montaPagina({ largo }), mosse = elementi.get('pannelloMosse'), elenco = elementi.get('moveHistoryContainer');
        finestra.matchMedia = (domanda) => ({ matches: domanda === '(max-width: 899.98px)' && largo < 900 });
        // Tornando alla partita si ridisegna tutto: qui basta che non si fermi
        for (const id of ['moveHistoryBody', 'topCapturedPieces', 'bottomCapturedPieces']) Object.defineProperty(elementi.get(id), 'innerHTML', { set() {} });
        setupReviewControls();
        Object.defineProperty(elenco, 'scrollHeight', { value: 900 });

        // Si aprono sulle ultime mosse
        mosse.open = true;
        mosse.succede('toggle');
        assert.equal(elenco.scrollTop, 900);

        // Rivedendone una l'elenco non scappa via
        state.review = { ply: 1, game: null, from: 'e2', to: 'e4' };
        elenco.scrollTop = 40;
        mosse.succede('toggle');
        assert.deepEqual([elenco.scrollTop, state.review.ply], [40, 1]);

        mosse.open = false;
        mosse.succede('toggle');
        assert.equal(state.review === null, torna, `largo ${largo}`);
        state.review = null;
    }
});

/* ------------------------------------------------------------------ */
/* I ritocchi della revisione                                           */
/* ------------------------------------------------------------------ */

test('«Ricomincia» chiede prima, se c\'e\' qualcosa da perdere: sta accanto ad «Annulla», e un tocco cancellava anche la partita salvata', () => {
    const main = leggi('src/main.js');
    const tasto = main.slice(main.indexOf("su('newGameQuickBtn'"), main.indexOf("su('undoMoveBtn'"));
    // Senza mosse, o a partita finita, non c'e' niente da perdere: «Continua a giocare» sarebbe falso
    assert.match(tasto, /if \(state\.matchEnded \|\| chess\.history\(\)\.length === 0\) \{\s*giocaAncora\(\);\s*return;/);
    assert.match(tasto, /chiediSeFinire\(\{ titolo: 'Ricominci da capo\?', testo: 'La partita di adesso si cancella\.', si: 'Ricomincia', fai: giocaAncora \}\);/);
});

test('gli avvisi non arrivano alla scacchiera: coprivano il pezzo appena mosso', () => {
    // Il riquadro dell'allenatore finisce 246 punti sopra la barra: un avviso di due righe (56) deve starci dentro
    const alti = [...sezione.matchAll(/--avvisi: (\d+)px/g)].map((m) => Number(m[1]));
    assert.equal(alti.length, 3);
    for (const alto of alti) assert.ok(alto <= 130, `--avvisi: ${alto}px`);
    assert.match(sezione, /#toastContainer \{ bottom: calc\(var\(--barra-cima\) \+ var\(--avvisi, 7px\)\); \}/);
    assert.match(sezione, /:has\(\.zu-mosse\[open\]\) \{ --avvisi: calc\(12px - var\(--barra-cima\)\); \}/);
});

test('dietro ai nomi non c\'e\' un riquadro: sullo schermo corto tagliava la corona della donna', () => {
    assert.match(sezione, /:root\[data-tre="1"\] body\[data-vista="partita"\] \.zu-posto__nomi \{ background: none; \}/);
});

test('quando l\'allenatore chiede «Vuoi riprovare?» ci sono due risposte, non tre', () => {
    const corto = stile.slice(stile.indexOf('@media (max-width: 520px) and (max-height: 760px)'), stile.indexOf('@media (max-width: 520px) and (max-height: 600px)'));
    assert.match(corto, /:has\(#coachRetryBtn:not\(\.hidden\)\) \.zu-mosse:not\(\[open\]\) \{ display: none; \}/);
});

test('di lato «Mosse» c\'e\' sempre, sta nello schermo, e «Gira» le sta accanto', () => {
    assert.match(stile, /\[data-intero="1"\]:not\(\[data-di-lato="1"\]\) body\[data-vista="partita"\] \.zu-partita:not\(:has\(#turnIndicatorDot\[data-state="review"\]\)\) \.zu-mosse \{ display: none; \}/);
    const [, stretta, dentro] = stile.match(/@media ([^{]+) \{\n(    \[data-intero="1"\] body\[data-vista="partita"\] :is\(#moveCounterBadge[\s\S]*?)\n\}/);
    const [, unaRiga] = stile.match(/@media ([^{]+) \{\n    :root body\[data-vista="partita"\] \.zu-mossa-scritta \{ display: none; \}/);
    // Ovunque il telefono e' di lato valgono tutte e due: a 932 per 430 le mosse uscivano dalla colonna
    for (const [larga, alta] of [[891, 331], [844, 390], [667, 331], [932, 430], [959, 520], [880, 700]]) {
        for (const domanda of [DI_LATO, stretta, unaRiga]) assert.ok(risponde(domanda, larga, alta), `${larga}x${alta} ${domanda}`);
    }
    for (const domanda of [stretta, unaRiga]) assert.ok(!risponde(domanda, 1280, 500), domanda);
    assert.match(dentro, /#flipBoardBtn \{\n\s*position: absolute;/);
    assert.match(stile, /#moveHistoryContainer \{ max-height: min\(220px, 100dvh - 2 \* var\(--bordo\) - 160px\); \}/);
});

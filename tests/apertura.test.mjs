/**
 * TEST DELL'APERTURA
 *
 *   npm test
 *
 * Il titolare, il 23.12.2026: «perché appena apro esce la foto della vecchia
 * scacchiera». Finche' la scena in 3D non e' pronta si vede una sua foto, presa
 * dalla stessa parte e messa nello stesso punto. Qui si prova che la foto cada
 * proprio sulla scacchiera, che la pagina sappia da sola se il 3D ci sara', e che
 * l'attesa finisca sempre. Il resto (cosa si vede, quando) si guarda in un browser
 * vero, col banco di prova.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { FOTO, GRADI, fotoPer, primaPosa, riquadroIn, sovrapponi } from '../src/ui/posa.js';
import { creaRegia } from '../src/tre/regia.js';
import * as THREE from '../assets/vendor/three-0.169.0.module.min.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const testo = (f) => readFileSync(join(radice, f), 'utf8');
const pagina = testo('index.html');

/** La home su diciotto schermi, misurata in un browser vero: la scena, e dove comincia e finisce lo spazio per la scacchiera. */
const SCHERMI = [
    [412, 832, 412, 1, 558.5], [412, 672, 412, 1, 398.5], [360, 500, 360, 1, 226.5], [390, 784, 390, 1, 510.5], [360, 580, 360, 1, 306.5], [375, 607, 375, 1, 333.5],
    [320, 508, 320, 1, 221.3], [430, 872, 430, 1, 598.5], [344, 822, 344, 1, 535.3], [820, 1120, 820, 1, 846.5], [892, 352, 450, 1, 288], [932, 361, 524, 0, 269],
    [667, 315, 337.5, 1, 251], [1180, 751, 772, 0, 659], [1440, 831, 1032, 0, 739], [1366, 581, 958, 0, 489], [1536, 795, 1128, 0, 703], [1920, 1011, 1512, 0, 919]
].map(([width, height, right, top, bottom]) => ({ tela: { left: 0, top: 0, width, height }, posto: { left: 0, right, top, bottom } }));

/**
 * Ogni foto, con la camera che l'ha scattata: da dove, quanto in alto, quanto lontana, quanto spostata. Se cambia la
 * prima ripresa del menu la foto non cade piu' sulla scacchiera, e i conti qui sotto da soli non se ne accorgono.
 */
const SCATTATE = {
    'assets/apertura/alta.webp': ['9c7e73ec7b20', -0.419, 1.082, 48.489, -0.022, 0.366],
    'assets/apertura/media.webp': ['c25fbf880644', -0.419, 0.962, 39.161, -0.034, 0.464],
    'assets/apertura/larga.webp': ['4d2c1ed65afd', -0.419, 0.873, 22.272, -0.240, 0.271]
};

/** La camera della scena com'e' nel primo istante, e dove cadono sulla tela gli angoli della scacchiera. */
function angoli({ tela, posto }, largo = tela.width, alto = tela.height) {
    const camera = new THREE.PerspectiveCamera(), regia = creaRegia({ camera, calmo: () => false });
    regia.misura(riquadroIn(tela, posto), tela.width / tela.height); regia.passo(0, 0);
    return [[-4.5, -4.5], [4.5, -4.5], [4.5, 4.5], [-4.5, 4.5], [0, 0], [1.5, -2.5]].map(([x, z]) => { const v = new THREE.Vector3(x, 0, z).project(camera); return [(v.x + 1) / 2 * largo, (1 - v.y) / 2 * alto]; });
}

test('Apertura: la foto cade sulla scacchiera vera, su diciotto schermi', () => {
    for (const s of SCHERMI) {
        const posa = primaPosa(s.tela, s.posto), foto = fotoPer(posa), nome = `${s.tela.width}x${s.tela.height}`;
        assert.ok(posa.intera, nome + ': la home comincia con la scacchiera intera');
        assert.ok(Math.abs(primaPosa(foto.tela, foto.posto).el - posa.el) < 4 * GRADI, nome + ': la foto e\' presa quasi dalla stessa altezza, o i pezzi cambierebbero lunghezza');
        const come = sovrapponi(foto, posa, s.tela), m = come.transform.match(/matrix3d\((.*)\)/)[1].split(', ').map(Number);
        const vera = angoli(s);
        angoli(foto, parseFloat(come.width), parseFloat(come.height)).forEach(([x, y], i) => {
            const w = m[3] * x + m[7] * y + m[15], qui = [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w];
            assert.ok(Math.hypot(qui[0] - vera[i][0], qui[1] - vera[i][1]) < 0.2, `${nome}, punto ${i}: ${qui.map(Math.round)} invece di ${vera[i].map(Math.round)}`);
        });
        assert.ok(parseFloat(come.width) * parseFloat(come.height) < 2.6e6, nome + ': la foto non occupa piu\' memoria della scena');
    }
});

test('Apertura: le foto ci sono, leggere, e scattate da dove si crede', () => {
    for (const f of FOTO) {
        const d = readFileSync(join(radice, f.file)), k = primaPosa(f.tela, f.posto);
        assert.deepEqual([createHash('md5').update(d).digest('hex').slice(0, 12), ...['az', 'el', 'dist', 'sx', 'sy'].map((c) => Number(k[c].toFixed(3)))], SCATTATE[f.file],
            f.file + ': la prima ripresa o la foto sono cambiate. Si rifanno le foto (docs/ARCHITETTURA.md, «La foto dell\'apertura») e poi si aggiornano questi numeri');
        assert.equal(d.toString('latin1', 8, 16), 'WEBPVP8 ', f.file);
        const largo = d.readUInt16LE(26) & 0x3fff, alto = d.readUInt16LE(28) & 0x3fff;
        assert.ok(Math.abs(largo / alto / (f.tela.width / f.tela.height) - 1) < 0.004, `${f.file}: ${largo}x${alto} non ha le proporzioni di posa.js`);
        assert.ok(largo >= 1000, f.file + ': su un telefono di oggi sarebbe sgranata');
        assert.ok(statSync(join(radice, f.file)).size < 120_000, f.file + ' e\' troppo pesante');
        // Ognuno ne usa una sola: nella dispensa della prima visita sarebbero trecento chilobyte per niente
        assert.ok(!testo('sw.js').includes(f.file), f.file + ' non va in APP_SHELL');
    }
});

test('Apertura: la pagina nasce col posto della scena solo se il 3D ci sara\'', async () => {
    globalThis.window ??= {}; window.matchMedia ??= () => ({ matches: false });
    globalThis.document ??= { getElementById: () => null, querySelector: () => null, addEventListener() {}, body: { dataset: {} }, documentElement: { dataset: {} } };
    globalThis.localStorage ??= { getItem: () => null, setItem() {} };
    globalThis.navigator ??= {}; // Node 20, quello di GitHub, non ce l'ha: i browser si'
    const { vuoleIl3D } = await import('../src/tre/avvio.js');
    const script = pagina.match(/<script>\s*([\s\S]*?)<\/script>/);
    assert.ok(script && script.index < pagina.indexOf('rel="stylesheet"'), 'le righe che decidono stanno prima del foglio di stile: dopo, la scacchiera piatta si vedrebbe per un momento');
    const chiusa = { getItem() { throw new Error('chiusa'); } };
    for (const scelto of [null, '0', '1', chiusa]) for (const rete of [undefined, { saveData: false }, { saveData: true }]) for (const webgl of [true, false]) for (const senza of [null, '1']) {
        const memoria = scelto === chiusa ? chiusa : { getItem: (k) => (k === 'zerouno_3d' ? scelto : k === 'zerouno_3d_senza' ? senza : null) }, dataset = {};
        vm.runInNewContext(script[1], { document: { documentElement: { dataset } }, navigator: { connection: rete }, localStorage: memoria, window: webgl ? { WebGL2RenderingContext: class {} } : {} });
        const atteso = webgl && !(senza && scelto !== chiusa) && vuoleIl3D(memoria, rete);
        assert.deepEqual({ ...dataset }, atteso ? { tre: '1', arriva: '1' } : {}, JSON.stringify({ scelto: scelto === chiusa ? 'memoria chiusa' : scelto, rete, webgl, senza }));
    }
});

test('Apertura: chi torna ritrova la foto insieme alla pagina, e solo se va bene per questo schermo', async () => {
    const script = pagina.match(/<div id="treFoto" aria-hidden="true"><\/div>\s*<script>\s*([\s\S]*?)<\/script>/);
    assert.ok(script, 'sta subito dopo il posto della foto: piu\' in la\' arriverebbe tardi');
    const giusta = { schermo: '412x892', file: FOTO[0].file, come: 'width: 440px; height: 832px;' };
    async function apri(ricordo, { arriva = '1', esito = 200, dopo = arriva } = {}) {
        const messe = [], chieste = [], dataset = { arriva }, finestra = {};
        vm.runInNewContext(script[1], {
            document: { documentElement: { dataset }, getElementById: () => ({ append: (f) => messe.push(f) }) }, window: finestra, innerWidth: 412, innerHeight: 892, JSON, Promise,
            localStorage: { getItem() { if (ricordo === 'chiusa') throw new Error('chiusa'); return ricordo; } }, URL: { createObjectURL: () => 'blob:foto' }, Image: class { style = {}; },
            fetch: async (f) => { chieste.push(f); dataset.arriva = dopo; return { ok: esito === 200, status: esito, blob: async () => ({}) }; }
        });
        await new Promise((si) => setTimeout(si, 5));
        return { messe, chieste, sua: finestra.__foto };
    }
    const bene = await apri(JSON.stringify(giusta));
    assert.deepEqual(bene.chieste, [giusta.file]);
    assert.equal(bene.messe.length, 1); assert.equal(bene.messe[0].src, 'blob:foto'); assert.equal(bene.messe[0].style.cssText, giusta.come);
    assert.equal(bene.sua[0], giusta.file); assert.equal(await bene.sua[1], bene.messe[0], 'foto.js prende quella, non ne chiede un\'altra');
    for (const [nome, ricordo, come] of [
        ['prima visita', null], ['memoria chiusa', 'chiusa'], ['memoria illeggibile', '{'], ['altro schermo, o telefono girato', JSON.stringify({ ...giusta, schermo: '892x412' })], ['senza 3D', JSON.stringify(giusta), { arriva: '' }]
    ]) { const x = await apri(ricordo, come); assert.deepEqual([x.messe.length, x.chieste.length, x.sua], [0, 0, undefined], nome); }
    // La foto non c'e' piu', o intanto e' tornata la piatta: niente immagini rotte, e niente errori nella pagina
    assert.equal((await apri(JSON.stringify(giusta), { esito: 404 })).messe.length, 0);
    assert.equal((await apri(JSON.stringify(giusta), { dopo: '' })).messe.length, 0);
    // Quello che la pagina legge lo scrive foto.js, con gli stessi nomi, e solo da un'inquadratura misurata davvero
    const foto = testo('src/ui/foto.js');
    assert.match(foto, /const CHIAVE = 'zerouno_3d_foto';/);
    assert.match(foto, /JSON\.stringify\(\{ schermo: innerWidth \+ 'x' \+ innerHeight, file: quale\.file, come: figura\.style\.cssText \}\)/);
    assert.match(foto, /getComputedStyle\(strato\)\.position !== 'absolute' \|\|/);
});

test('Apertura: la scena entra da ferma, dalla posizione della foto', () => {
    for (const calmo of [false, true]) {
        const camera = new THREE.PerspectiveCamera(), regia = creaRegia({ camera, calmo: () => calmo }), s = SCHERMI[0];
        regia.misura(riquadroIn(s.tela, s.posto), s.tela.width / s.tela.height); regia.passo(0, 0);
        const da = camera.position.clone(); let t = 0;
        assert.equal(regia.taglio, 1, 'all\'inizio si vede solo la foto');
        while (regia.taglio > 0) { regia.passo(1 / 60, t += 1 / 60); assert.ok(camera.position.distanceTo(da) < 0.02, 'mentre entra sopra la foto la camera non si muove: si vedrebbe doppio'); assert.ok(t < 1, 'e in meno di un secondo e\' entrata'); }
        for (let i = 0; i < 180; i++) regia.passo(1 / 60, t += 1 / 60);
        assert.equal(camera.position.distanceTo(da) > 0.02, !calmo, 'poi la ripresa parte, a chi non ha chiesto meno movimento');
    }
    const avvio = testo('src/tre/avvio.js');
    assert.match(avvio, /sfilata\.n = 0;/, 'nella foto i pezzi sono tutti al loro posto: la partita del menu comincia da li\'');
    assert.match(testo('src/tre/scena.js'), /let gioco = 1;/, 'i colori della foto sono quelli del menu, dal primo quadro');
});

test('Apertura: chi gioca subito non resta con la scena trasparente', () => {
    // Fino alla correzione la scena si metteva a riposo prima di essersi schiarita: restava a un quarto
    const camera = new THREE.PerspectiveCamera(), regia = creaRegia({ camera, calmo: () => false }), s = SCHERMI[0];
    regia.misura(riquadroIn(s.tela, s.posto), s.tela.width / s.tela.height); regia.partita(); regia.passo(1 / 60, 0);
    for (let i = 0; i < 120; i++) { assert.ok(!regia.fermo || regia.taglio === 0, 'ferma, ma ancora mezza trasparente'); regia.passo(1 / 60, i / 60); }
    assert.equal(regia.taglio, 0);
});

test('Apertura: l\'attesa finisce sempre, con la scena o con la scacchiera piatta', () => {
    const avvio = testo('src/tre/avvio.js'), foto = testo('src/ui/foto.js'), principale = testo('src/main.js');
    assert.match(avvio, /!window\.WebGL2RenderingContext\) \{ tornaPiatta\(\); return; \}/);
    assert.match(avvio, /if \(vuoleIl3D\(\)\) accendi\(\); else tornaPiatta\(\);/);
    assert.match(avvio.slice(avvio.indexOf('function spegni()')), /delete document\.documentElement\.dataset\.tre; togliFoto\(\);/);
    // Il timer di chi gioca subito si ferma appena la scena e' pronta: se scattasse durante la dissolvenza tornerebbe la piatta
    assert.match(avvio, /tela\.dataset\.pronta = '1';\n\s+smettiDiAspettare\(\);/);
    assert.match(principale.slice(principale.indexOf("import('./tre/avvio.js')")), /^[^\n]+\.catch\(\(err\) => \{[\s\S]{0,300}\['tre', 'arriva'\]\) delete document\.documentElement\.dataset/);
    // La foto non e' un'immagine della pagina: farebbe aspettare window.onload, cioe' il gioco
    assert.match(pagina, /<section class="zu-tavolo"[^>]*>\s*(<!--[^>]*-->\s*)?<div id="treFoto" aria-hidden="true"><\/div>/);
    assert.match(foto, /await fetch\(file\)/);
    // Parte appena c'e' quello che le serve per trovare il suo posto, prima che il gioco occupi il telefono; ma non prima
    const parte = pagina.indexOf('<script type="module" src="src/ui/foto.js" async></script>');
    for (const serve of ['id="treFoto"', 'id="vistaMenu"', 'id="barraMenu"', 'class="zu-testata"']) assert.ok(pagina.indexOf(serve) > 0 && pagina.indexOf(serve) < parte, serve + ' viene dopo foto.js, che non lo troverebbe');
    assert.ok(parte < pagina.indexOf('src="src/main.js"'));
    for (const modulo of ['posa', 'foto']) assert.ok(pagina.indexOf(`<link rel="modulepreload" href="src/ui/${modulo}.js">`) < pagina.indexOf('</head>'), modulo + '.js si chiede dalla testa');
    // Solo nella home, e solo mentre si aspetta
    const stile = testo('src/css/styles.css');
    assert.match(stile, /#treFoto \{ display: none; \}\n\[data-arriva="1"\] body\[data-vista="menu"\]\[data-pagina="home"\] #treFoto \{/);
    // Niente dissolvenza: mentre la scena si prepara lo schermo non si ridisegna, e la foto restava a meta', scura
    assert.doesNotMatch(stile.match(/\n#treFoto img \{[^}]*\}/)[0], /animation|transition|opacity/);
});

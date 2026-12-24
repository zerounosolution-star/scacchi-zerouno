/**
 * TEST DELLA SCACCHIERA IN 3D
 *
 *   npm test
 *
 * Qui si prova quello che si puo' provare senza scheda video: quale pezzo di
 * legno va in quale casa, l'inquadratura, la partita del menu, i file che
 * devono finire sul sito. Il resto (immagine, tocchi, velocita') si guarda in un
 * browser vero.
 *
 * La regola che conta: dopo ogni mossa, anche annullata o riguardata, i pezzi
 * di legno stanno esattamente dove dice la partita. Uno di troppo o uno in
 * meno, e chi gioca vede una partita che non esiste.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { ZeroUnoChessEngine } from '../src/engine/chess-engine.js';
import { assegna, centro, casaIn, postoPreso } from '../src/tre/mosse.js';
import { preparaImmortale, finaleZeroAUno } from '../src/tre/immortale.js';
import { inquadra } from '../src/ui/posa.js';
import { creaRegia } from '../src/tre/regia.js';
import * as THREE from '../assets/vendor/three-0.169.0.module.min.js';
import { preparaSito } from '../strumenti/prepara-sito.mjs';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const testo = (f) => readFileSync(join(radice, f), 'utf8');

/** La posizione di una partita: { e4: 'wP', ... } */
function posizione(g) {
    const p = {};
    g.board().forEach((fila, r) => fila.forEach((x, c) => { if (x) p['abcdefgh'[c] + (8 - r)] = x.color + x.type.toUpperCase(); }));
    return p;
}

/** Una scatola di pezzi di legno che ubbidisce ad assegna(), come fa src/tre/scena.js. */
function scatola(inizio) {
    let id = 1; const pezzi = Object.entries(inizio).map(([casa, chiave]) => ({ id: id++, chiave, casa }));
    return {
        pezzi,
        porta(dopo, ultima) {
            const cosa = assegna(pezzi, dopo, ultima), quale = (i) => pezzi.find((p) => p.id === i);
            for (const s of cosa.presi) quale(s.id).casa = null;
            for (const s of cosa.spostati) quale(s.id).casa = s.a;
            for (const s of cosa.tornati) quale(s.id).casa = s.a;
            for (const s of cosa.nati) { if (s.alPosto) pezzi.splice(pezzi.findIndex((p) => p.id === s.alPosto), 1); pezzi.push({ id: id++, chiave: s.chiave, casa: s.a }); }
            return cosa;
        },
        vista() { const v = {}; for (const p of pezzi) if (p.casa) { assert.ok(!v[p.casa], 'due pezzi in ' + p.casa); v[p.casa] = p.chiave; } return v; }
    };
}

function gioca(mosse) {
    const g = new ZeroUnoChessEngine(), s = scatola(posizione(g)); let cosa = null;
    for (const m of mosse.split(' ')) { const f = g.move({ from: m.slice(0, 2), to: m.slice(2), promotion: 'q' }); assert.ok(f, 'mossa sbagliata nella prova: ' + m); cosa = s.porta(posizione(g), f); }
    return { g, s, cosa };
}

test('3D: le case e i loro centri si corrispondono', () => {
    for (const c of 'abcdefgh') for (let r = 1; r <= 8; r++) { const q = centro(c + r); assert.equal(casaIn(q.x, q.z), c + r); }
    assert.deepEqual(centro('a1'), { x: -3.5, z: 3.5 });
    assert.equal(casaIn(4.2, 0), null);
    assert.equal(casaIn(0, -4.2), null);
});

test('3D: una mossa sposta un pezzo solo, e proprio quello', () => {
    const { cosa } = gioca('e2e4');
    assert.deepEqual(cosa.spostati.map((s) => [s.da, s.a]), [['e2', 'e4']]);
    assert.equal(cosa.presi.length + cosa.tornati.length + cosa.nati.length, 0);
    // Due cavalli possono andare nella stessa casa: vale quello della mossa vera
    const due = gioca('g1f3 a7a6 f3d4 a6a5 b1c3 a5a4 c3b5');
    assert.deepEqual(due.cosa.spostati.map((s) => [s.da, s.a]), [['c3', 'b5']]);
});

test("3D: presa, presa al varco, arrocco e promozione", () => {
    const presa = gioca('e2e4 d7d5 e4d5').cosa;
    assert.deepEqual([presa.spostati.length, presa.presi.map((p) => p.da)], [1, ['d5']]);
    const varco = gioca('e2e4 a7a6 e4e5 d7d5 e5d6').cosa;
    assert.deepEqual([varco.spostati.map((s) => s.a), varco.presi.map((p) => p.da)], [['d6'], ['d5']]);
    const arrocco = gioca('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1').cosa;
    assert.deepEqual(arrocco.spostati.map((s) => s.da + s.a).sort(), ['e1g1', 'h1f1']);
    const { cosa } = gioca('a2a4 b7b5 a4b5 a7a6 b5a6 b8c6 a6a7 c6b8 a7b8');
    assert.equal(cosa.nati.length, 1);
    assert.equal(cosa.nati[0].chiave, 'wQ');
    assert.ok(cosa.nati[0].alPosto, 'il pedone promosso non sparisce');
    assert.deepEqual(cosa.presi.map((p) => p.da), ['b8']);
});

test('3D: annullare una promozione non lascia una donna di troppo', () => {
    const { g, s } = gioca('a2a4 b7b5 a4b5 a7a6 b5a6 b8c6 a6a7 c6b8 a7b8');
    g.undo();
    s.porta(posizione(g), { from: 'c6', to: 'b8' });
    assert.deepEqual(s.vista(), posizione(g));
    assert.equal(s.pezzi.filter((p) => p.chiave === 'wQ').length, 1, 'la donna nata dal pedone e rimasta sul tavolo');
    assert.equal(s.pezzi.length, 32);
});

test('3D: cinquanta partite a caso, con mosse annullate e salti, e i pezzi stanno sempre al posto giusto', () => {
    let seme = 20261222; const caso = (n) => { seme = (seme * 16807) % 2147483647; return seme % n; };
    let promozioni = 0;
    for (let partita = 0; partita < 50; partita++) {
        const g = new ZeroUnoChessEngine(), s = scatola(posizione(g));
        for (let i = 0; i < 90 && !g.game_over(); i++) {
            const mosse = g.moves({ verbose: true }), scelte = mosse.filter((m) => m.captured || m.promotion || m.piece === 'p');
            const m = scelte.length && caso(3) ? scelte[caso(scelte.length)] : mosse[caso(mosse.length)];
            const f = g.move({ from: m.from, to: m.to, promotion: m.promotion || 'q' }); if (f.promotion) promozioni++;
            s.porta(posizione(g), f);
            assert.deepEqual(s.vista(), posizione(g));
            if (caso(9) === 0) { const quante = 1 + caso(4); for (let k = 0; k < quante; k++) g.undo(); s.porta(posizione(g), {}); assert.deepEqual(s.vista(), posizione(g)); }
        }
        const nuova = new ZeroUnoChessEngine(); s.porta(posizione(nuova), {});
        assert.deepEqual(s.vista(), posizione(nuova), 'partita nuova');
    }
    assert.ok(promozioni > 10, 'troppo poche promozioni per provare qualcosa: ' + promozioni);
});

test('3D: i pezzi presi hanno un posto ciascuno, fuori dalla scacchiera', () => {
    const visti = new Set();
    for (const colore of ['w', 'b']) for (let i = 0; i < 16; i++) {
        const p = postoPreso(colore, i); assert.ok(Math.abs(p.x) > 4.8, 'un pezzo preso sta sulla scacchiera');
        visti.add(p.x.toFixed(2) + ',' + p.z.toFixed(2));
    }
    assert.equal(visti.size, 32);
});

test("3D: a schermo intero i pezzi presi lasciano libero l'angolo dei comandi", () => {
    // Chi guarda ha il suo lato in basso: a destra e vicino a lui ci sono i comandi, a sinistra nome e orologio
    for (const colore of ['w', 'b']) {
        const verso = colore === 'b' ? 1 : -1, posti = Array.from({ length: 16 }, (_, i) => postoPreso(colore, i, false, true));
        assert.equal(new Set(posti.map((p) => p.x.toFixed(2) + ',' + p.z.toFixed(2))).size, 16, 'due pezzi presi nello stesso posto');
        for (const p of posti) {
            assert.ok(p.x * verso > 4.8, 'un pezzo preso sta sulla scacchiera, o dal lato sbagliato');
            assert.ok(p.z * verso < 1, 'un pezzo preso finisce sotto i comandi: ' + JSON.stringify(p));
        }
        assert.ok(posti[0].z * verso < posti[5].z * verso, 'si comincia dal lato lontano');
    }
});

test("3D: la partita del menu e' L'Immortale, e finisce col matto", () => {
    const q = preparaImmortale();
    assert.equal(q.length, 46);
    assert.equal(q[45].matto, true);
    assert.equal(q[45].ultima.to, 'e7');
    assert.equal(q[45].posizione.e7, 'wB');
    assert.equal(q[45].scacco, 'd8');
});

test('3D: nella pagina Info la partita e\' finita, e ha vinto il Nero: 0–1', () => {
    const q = finaleZeroAUno();
    assert.deepEqual([q.matto, q.turno, q.scacco], [true, 'w', 'c1'], 'la pagina dice 0–1: il re bianco deve essere in matto');
    assert.equal(q.posizione.c1, 'wK');
    assert.deepEqual(q.ultima, { from: 'a2', to: 'c2' });
    // Sotto c'e' scritto di chi e' la partita: si tolga l'una, si toglie l'altra
    assert.match(testo('index.html'), /Byrne contro Fischer, New York, 1956/);
    const stile = testo('src/css/styles.css'), senza = 'senza il 3D quella partita non si vede: la riga parlerebbe di niente';
    assert.ok(/\n\.zu-info__partita \{ display: none;/.test(stile) && stile.includes('[data-tre="1"] .zu-info__partita { display: block; }'), senza);
});

test('3D: in ogni pagina del menu, su ogni schermo, la camera resta dentro la scena', () => {
    /*
     * Sui telefoni piccoli la pagina Impara lascia libera una striscia sottile. Per farci stare la
     * scacchiera intera la camera andava oltre la fine della scena, e si vedeva solo nero (22.12.2026).
     */
    const riga = (alto, da, a) => ({ y1: 1 - 2 * da / alto, y0: 1 - 2 * a / alto });
    const SCHERMI = {
        'telefono piccolo': [360 / 640, { x0: -1, x1: 1, ...riga(640, 58, 140) }],
        'telefono': [390 / 844, { x0: -1, x1: 1, ...riga(844, 58, 400) }],
        'telefono di lato': [844 / 390, { x0: -1, x1: 0, ...riga(390, 50, 320) }],
        'computer': [1440 / 900, { x0: -1, x1: 0.36, ...riga(900, 60, 800) }]
    };
    for (const [nome, [aspetto, posto]] of Object.entries(SCHERMI)) for (const fermo of [false, true]) {
        const camera = new THREE.PerspectiveCamera(), regia = creaRegia({ camera, calmo: () => fermo });
        regia.misura({ x0: -1, x1: 1, y0: -1, y1: 1, ...posto }, aspetto);
        let t = 0, prima = null;
        for (const pagina of [null, 1, 2, 4, 2, null]) {
            regia.pagina(pagina);
            for (let i = 0; i < 24 * 30; i++) {
                regia.passo(1 / 30, t += 1 / 30);
                const lontana = camera.position.length();
                assert.ok(lontana < camera.far - 6, `${nome}, pagina ${pagina}: la camera e' a ${lontana.toFixed(0)}, la scena finisce a ${camera.far}`);
                // Fra una pagina e l'altra si viaggia, non si salta: il salto c'e' solo al buio, nella home
                if (prima && !fermo && regia.taglio < 0.5) assert.ok(camera.position.distanceTo(prima) < 3.5, `${nome}, pagina ${pagina}: la camera salta`);
                prima = camera.position.clone();
            }
        }
    }
});

test('3D: la scacchiera sta tutta nel suo riquadro, su ogni misura di schermo', () => {
    const G = Math.PI / 180;
    for (const [nome, aspetto, s, el] of [
        ['computer', 1430 / 792, { x0: -0.95, x1: 0.38, y0: -0.93, y1: 0.93 }, 50],
        ['telefono', 390 / 502, { x0: -0.99, x1: 0.99, y0: -0.7, y1: 0.75 }, 61],
        ['telefono di lato', 844 / 330, { x0: -0.95, x1: 0.2, y0: -0.8, y1: 0.8 }, 48]
    ]) for (const az of [0, Math.PI]) {
        const k = inquadra(az, el * G, 30, aspetto, s), t = Math.tan(15 * G), ce = Math.cos(el * G), se = Math.sin(el * G);
        for (const x of [-4.5, 4.5]) for (const z of [-4.5, 4.5]) {
            const X = x * Math.cos(az) - z * Math.sin(az), Z = x * Math.sin(az) + z * Math.cos(az);
            const prof = k.dist - (-0.2 * se + Z * ce), u = X / (prof * t * aspetto) + k.sx, v = (-0.2 * ce - Z * se) / (prof * t) + k.sy;
            assert.ok(u > s.x0 - 0.02 && u < s.x1 + 0.02 && v > s.y0 - 0.02 && v < s.y1 + 0.02, `${nome}: l'angolo ${x},${z} esce (${u.toFixed(2)}, ${v.toFixed(2)})`);
        }
        assert.ok(k.dist > 8 && k.dist < 60, nome + ': distanza ' + k.dist);
    }
});

test('3D: chi gioca decide, e la scelta resta', async () => {
    globalThis.window ??= {}; window.matchMedia ??= () => ({ matches: false });
    globalThis.document ??= { getElementById: () => null, querySelector: () => null, addEventListener() {}, body: { dataset: {} }, documentElement: { dataset: {} } };
    globalThis.localStorage ??= { getItem: () => null, setItem() {} };
    globalThis.navigator ??= {}; // Node 20, quello di GitHub, non ce l'ha: i browser si'
    const { vuoleIl3D } = await import('../src/tre/avvio.js');
    const memoria = (v) => ({ getItem: () => v });
    assert.equal(vuoleIl3D(memoria(null), undefined), true);
    assert.equal(vuoleIl3D(memoria('0'), undefined), false);
    assert.equal(vuoleIl3D(memoria('1'), { saveData: true }), true, 'la scelta di chi gioca vale piu del risparmio dati');
    assert.equal(vuoleIl3D(memoria(null), { saveData: true }), false, 'chi risparmia dati non scarica il 3D');
    assert.equal(vuoleIl3D({ getItem() { throw new Error('chiusa'); } }, undefined), true);
});

test('3D: i segni che la scena legge esistono davvero sulla scacchiera', () => {
    const scritti = testo('src/tre/avvio.js').match(/const SEGNI = \{([^}]+)\}/)[1];
    const classi = [...scritti.matchAll(/\.([a-z-]+)/g)].map((m) => m[1]);
    assert.ok(classi.length >= 9);
    const casa = readdirSync(join(radice, 'src/ui')).filter((f) => f.endsWith('.js')).map((f) => testo('src/ui/' + f)).join('\n');
    for (const c of classi) assert.ok(casa.includes(`'${c}'`) || casa.includes(`"${c}"`) || casa.includes(`\`${c}`), 'nessuno mette piu la classe ' + c);
});

test('3D: la punta di legno opposto cade dove finisce il pezzo, e solo sui pezzi che ce l\'hanno', () => {
    // Le quote stanno in due posti: strumenti/tre/pezzi.py fa la forma, src/tre/pezzi.js la colora
    const forme = JSON.parse(testo('assets/tre/pezzi.json')), righe = testo('src/tre/pezzi.js').match(/export const PUNTA = \{([^;]*)\};/)[1];
    const punta = Object.fromEntries([...righe.matchAll(/([KQBRNP]): \[([^\]]*)\]/g)].map((m) => [m[1], m[2].split(',').map(Number)]));
    const alto = (t) => forme[t.toLowerCase()].max[1];
    for (const [t, quanta] of [['K', 0.30], ['B', 0.08]]) {
        const spunta = alto(t) - punta[t][0];
        assert.ok(spunta > quanta && spunta < quanta + 0.09, `${t}: la punta e' alta ${spunta.toFixed(3)}`);
    }
    // Un segno per pezzo: la pallina e' dell'alfiere, la donna ha solo la corona. Dall'alto si confondevano
    assert.ok(punta.Q[0] > alto('Q') && punta.Q[3] < alto('Q') - 0.20 && punta.Q[3] > alto('Q') - 0.30, 'la corona della donna');
    assert.ok(punta.R[0] < punta.R[1] && punta.R[1] < alto('R'), 'il fondo della torre sta sotto i merli');
    for (const t of 'NP') assert.ok(punta[t][0] > alto(t), `${t} non ha la punta`);
});

test('3D: mentre si gioca e\' tutto a fuoco, e chi si muove ha il filo d\'oro', () => {
    // Il titolare, 22.12.2026: «proprio pulito e chiaro cosa stai muovendo»
    const regia = testo('src/tre/regia.js'), scena = testo('src/tre/scena.js');
    const posto = regia.slice(regia.indexOf('function posto()'), regia.indexOf('function calcola('));
    assert.match(posto, /apertura: 0 \}/, 'sfocare le file lontane e\' bello in un film, non quando si gioca');
    assert.doesNotMatch(regia, /posa\.apertura \+=/, 'nemmeno quando la camera si avvicina a una presa');
    assert.match(scena, /const inMano = trascinato \|\| /);
    assert.match(scena, /if \(pMossa && una && !l\.rivedi\) cerchia\(pMossa, 1\.5\);/, 'anche la mossa dell\'altro si deve vedere');
    assert.match(testo('src/tre/avvio.js'), /chess\.moves\(\{ square: casa \}\)\.length \? 1 : 0\.5;/, 'il re che non si puo\' muovere copre il pedone davanti');
});

test('3D: cambiare misura non fa un lampo nero, e il filo d\'oro resta sul bordo di fuori', () => {
    const scena = testo('src/tre/scena.js');
    // Rimisurare la tela la svuota: senza ridisegnare subito, chi guarda vede nero per un quadro
    assert.match(scena, /applicaMisura\(\); svuotata = quadri > 0; \}/);
    assert.match(scena, /if \(svuotata && !spenta\) \{ svuotata = false; passo\(0\); disegna\(\); \}/);
    const prima = Number(scena.match(/sagoma\.renderOrder = (\d+)/)[1]), dopo = Number(scena.match(/filoOro\.renderOrder = (\d+)/)[1]);
    assert.ok(prima < dopo, 'la sagoma chiude l\'interno prima che passi il filo');
});

test('3D: three.js e la copia ufficiale, con la sua licenza', () => {
    // Impronta pubblicata da jsDelivr per three@0.169.0 /build/three.module.min.js, letta il 22.12.2026
    const mia = createHash('sha256').update(readFileSync(join(radice, 'assets/vendor/three-0.169.0.module.min.js'))).digest('base64');
    assert.equal(mia, '987jx1M0SaFQXMEstRKLiePU/T1+pisF+fVGSiF0cu4=');
    assert.match(testo('assets/vendor/three-0.169.0.LICENSE.txt'), /MIT License/);
});

test('3D: sul sito arrivano tutti i file della scena, e gli attrezzi restano a casa', () => {
    const uscita = mkdtempSync(join(tmpdir(), 'sito-tre-'));
    try {
        preparaSito(uscita);
        const servono = [...readdirSync(join(radice, 'src/tre')).map((f) => 'src/tre/' + f), ...readdirSync(join(radice, 'assets/tre')).map((f) => 'assets/tre/' + f), 'assets/vendor/three-0.169.0.module.min.js', 'assets/vendor/three-0.169.0.LICENSE.txt'];
        for (const f of servono) assert.ok(existsSync(join(uscita, f)), 'manca sul sito: ' + f);
        assert.ok(!existsSync(join(uscita, 'strumenti')), 'gli attrezzi sono finiti sul sito');
        // Tutto il 3D insieme: se un giorno cresce, chi apre dal telefono aspetta
        const peso = servono.reduce((n, f) => n + statSync(join(radice, f)).size, 0);
        assert.ok(peso < 2.3e6, `il 3D pesa ${(peso / 1e6).toFixed(2)} MB prima della compressione`);
    } finally { rmSync(uscita, { recursive: true, force: true }); }
});

test('3D: il gioco non lo aspetta mai', () => {
    const principale = testo('src/main.js');
    assert.ok(!/^import .*tre\//m.test(principale), 'main.js carica il 3D insieme al gioco');
    assert.match(principale, /import\('\.\/tre\/avvio\.js'\)[\s\S]{0,80}\.catch\(/);
    const avvio = testo('src/tre/avvio.js');
    assert.ok(!/^import .*(three|scena\.js)/m.test(avvio), 'il file di aggancio si porta dietro three.js anche col 3D spento');
    const dispensa = testo('sw.js').match(/const APP_SHELL = \[([\s\S]*?)\];/)[1];
    assert.ok(!/three|assets\/tre/.test(dispensa), 'il 3D pesante si scarica anche a chi lo tiene spento');
});

test('3D: un rallentamento solo non lo spegne per sempre, il secondo si\'', async () => {
    const { lentoDiNuovo } = await import('../src/tre/avvio.js');
    const dentro = {}, memoria = { getItem: (k) => dentro[k] ?? null, setItem: (k, v) => { dentro[k] = v; } };
    assert.equal(lentoDiNuovo(memoria), false, 'la prima volta si riprova alla prossima visita');
    assert.equal(dentro.zerouno_3d, undefined, 'la scelta di chi gioca non si tocca');
    assert.equal(lentoDiNuovo(memoria), true, 'la seconda resta la scacchiera piatta');
    assert.equal(lentoDiNuovo({ getItem() { throw new Error('chiusa'); } }), false);
});

test('3D: la profondita\' si rifa\' quando la tela cambia misura', () => {
    const lente = readFileSync(join(radice, 'src/tre/lente.js'), 'utf8');
    assert.match(lente, /grande\.depthTexture\.dispose\(\)[^\n]*fondo\(w, h\)/, 'three.js non sa ingrandire quella vecchia');
});

test('3D: il pezzo cerchiato d\'oro non finisce fuori fuoco', () => {
    const lente = readFileSync(join(radice, 'src/tre/lente.js'), 'utf8'), scena = readFileSync(join(radice, 'src/tre/scena.js'), 'utf8');
    const soglia = Number(lente.match(/d < ([\d.]+) \? 0\.0/)[1]), sagoma = Number(scena.match(/gl_Position\.z = (-[\d.]+) \* gl_Position\.w/)[1]);
    assert.ok((sagoma + 1) / 2 < soglia, 'la lente deve riconoscere la sagoma');
    assert.match(scena, /const resta = regia\.modo === 'partita'/, 'nel menu e nel finale niente filo d\'oro');
});

test('3D: da fermi la scacchiera e\' alla misura dello schermo, nel menu e\' tutta a fuoco', () => {
    const scena = readFileSync(join(radice, 'src/tre/scena.js'), 'utf8'), posa = readFileSync(join(radice, 'src/ui/posa.js'), 'utf8');
    assert.match(scena, /k = nitida \|\| !lente \? 1 :/, 'da fermi si disegna per intero, non in piccolo');
    assert.match(scena, /if \(nitida\) \{ passata = 0; stampa\(ora\); return; \}/, 'e piu\' volte, per i bordi');
    assert.match(scena, /if \(nitida && gira\) \{ cancelAnimationFrame/, 'un tocco durante il fermo immagine non si perde');
    const riprese = posa.slice(posa.indexOf('const RIPRESE'), posa.indexOf('const LARGHE'));
    const aperture = [...riprese.matchAll(/apertura: ([\d.]+)/g)].map((m) => Number(m[1])), alzate = [...riprese.matchAll(/el: \((\d+)/g)].map((m) => Number(m[1]));
    assert.deepEqual(aperture, [0, 0, 0, 0, 0], 'nessuna vista del menu e\' sfocata');
    assert.ok(alzate.length === 5 && alzate.every((e) => e >= 30), 'e nessuna e\' rasoterra');
});

test('3D: il fermo immagine non cambia la luce della scacchiera', () => {
    const lente = readFileSync(join(radice, 'src/tre/lente.js'), 'utf8');
    assert.match(lente, /aggiungi\.blending = i === 0 \? THREE\.NoBlending : THREE\.CustomBlending/, 'il primo disegno copre: contare sulla tela pulita la scuriva');
});

test('3D: chiuso il foglio del matto, la scacchiera torna chiara e da sopra', () => {
    const scena = testo('src/tre/scena.js'), guarda = scena.slice(scena.indexOf('function guarda()'), scena.indexOf('/** Il faro del finale'));
    for (const cosa of ['luci.buio(0)', 'luci.spegni()', 'regia.partita()', 'finita.guardata = true']) assert.ok(guarda.includes(cosa), 'manca ' + cosa);
    assert.match(testo('src/tre/avvio.js'), /setFinaleDiScena\(finale, \(\) => \{ if \(scena\) scena\.guarda\(\); \}\)/);
    assert.match(testo('src/ui/gameover.js'), /alChiudere: \(\) => \{ delete document\.body\.dataset\.fine; fermaVideo\(\); if \(dopoIlFoglio\) dopoIlFoglio\(\); \}/);
});

test('3D: guardata da basso, la scacchiera resta intera, calda e senza velo', () => {
    const tavolo = testo('src/tre/tavolo.js'), regia = testo('src/tre/regia.js'), scena = testo('src/tre/scena.js');
    assert.match(tavolo, /reflectedLight\.indirectSpecular \*= velo; reflectedLight\.directSpecular \*= velo;/, 'la stanza riflessa non copre le case');
    assert.match(tavolo, /clearcoatSpecularIndirect \*= velo \* 0\.25/, 'nemmeno sulle schede forti, che hanno la vernice');
    assert.match(regia, /const k = inquadra\(posa\.az, posa\.el, posa\.fov, aspetto, riquadro\)/, 'girata a mano si rifa\' l\'inquadratura');
    assert.match(scena, /uPunti\.value = 1 - gioco/, 'le luci tonde del finale non macchiano la partita');
    assert.match(scena, /legno\(grana, \{\}, livello >= 1\)/, 'pezzi verniciati anche sulle schede medie');
});

test('3D: dove un pezzo si vede si prende, anche sotto la riga del nome e con la pagina scorsa', () => {
    const input = testo('src/ui/input.js'), scena = testo('src/tre/scena.js'), stile = testo('src/css/styles.css');
    // I tocchi li riceve tutta la stanza, non solo la griglia piatta: l'ultima fila sta sotto nome e orologio
    for (const tipo of ['mousedown', 'touchstart', 'touchmove', 'touchend']) assert.ok(input.includes(`stanza.addEventListener('${tipo}'`), tipo + ' solo sulla griglia');
    const chi = input.slice(input.indexOf('const COMANDI_SOPRA'), input.indexOf('export function setupDesktopMouseAndTouchHandlers'));
    for (const cosa of ['button', 'input', '.zu-partita', '.zu-menu', '#promotionOverlay', '#matchmakingOverlay']) assert.ok(chi.includes(cosa), cosa + ' deve restare un comando');
    assert.ok(!chi.includes('.zu-posto'), 'la riga del nome lascia passare il tocco');
    assert.match(chi, /!conOcchio\(\) \|\| state\.vista === 'menu' \|\| state\.matchEnded/, 'con la scacchiera piatta, nel menu e a partita finita non cambia niente');
    // Sul telefono la tela scorre con la pagina: dove sta si chiede a ogni tocco
    const mira = scena.slice(scena.indexOf('function mira('), scena.indexOf('function casaSotto('));
    assert.match(mira, /renderer\.domElement\.getBoundingClientRect\(\)/);
    assert.ok(!scena.includes('riquadroTela'), 'la misura vecchia sbaglia casa appena si scorre');
    assert.match(stile, /\[data-vista="partita"\] \.zu-app \{ cursor: var\(--tre-cursore/);
});

test('3D: sul computer il piede non sale sulla scacchiera', () => {
    const intero = testo('src/css/styles.css'), stile = intero.slice(0, intero.indexOf('15. SCHERMO INTERO')), largo = stile.slice(stile.lastIndexOf('@media (min-width: 900px)'));
    assert.ok(!/\[data-tre="1"\] #tre \{[^}]*position: fixed/.test(stile), 'una scena ferma sullo schermo si fa coprire da quello che scorre');
    assert.match(largo, /\[data-tre="1"\] #tre \{ inset: 0; height: 100%; \}/);
    assert.match(largo, /\.zu-app \{ position: relative;/, 'la scena sta dentro la pagina, e scorre con lei');
    assert.match(largo, /body\[data-vista="partita"\] \.zu-piede \{ display: none; \}/, 'in partita la pagina sta ferma');
    assert.match(largo, /\.zu-partita \{ max-height: [^}]*overflow-y: auto;/, 'un pannello lungo scorre da solo');
    // Nel menu il piede non c'e' piu' (v49): l'autore dei disegni sta nella pagina Info (tests/indue.test.mjs)
    assert.match(stile, /body\[data-vista="menu"\] \.zu-piede \{ display: none; \}/);
});

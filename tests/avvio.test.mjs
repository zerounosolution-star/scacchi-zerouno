/**
 * TEST DI QUANTO CI METTE AD APRIRSI
 *
 *   npm test
 *
 * 27 novembre 2026, il titolare: «perche quando apro la scacchiera ha
 * molta latenza».
 *
 * Misurato sul sito vero, con schermo e processore da telefono e rete 4G,
 * prima visita (niente in cache), sei giri:
 *
 *   com'era   mediana 6107 ms  (da 2571 a 12720)
 *   com'e'    mediana 2360 ms  (da 1592 a  4152)
 *
 * La causa non era il peso: 203 KB in tutto. Erano i viaggi di rete. I 36
 * moduli del gioco si importano a catena, profonda dodici livelli, e il
 * browser li scopriva uno dopo l'altro: dodici viaggi in fila. Dichiarati
 * tutti con `modulepreload` partono insieme.
 *
 * Il guasto da evitare e' il disallineamento: si aggiunge un modulo, si
 * mette nella dispensa del service worker e ci si dimentica dell'elenco
 * qui. Quel modulo torna in fondo alla catena e nessuno se ne accorge.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');

const pagina = leggi('index.html');
const sw = leggi('sw.js');

/** Tutto cio' che la testa della pagina dichiara come modulo. */
const tuttiIDichiarati = [...pagina.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]);
/** Solo i moduli di casa. */
const dichiarati = tuttiIDichiarati.filter((f) => !f.startsWith('http'));
/** Quelli di un'altra origine: oggi i tre di Firebase. */
const dichiaratiFuori = tuttiIDichiarati.filter((f) => f.startsWith('http'));

/**
 * I moduli del gioco che il service worker tiene in dispensa (niente worker: non si importa;
 * niente src/tre/: la scacchiera in 3D arriva quando il gioco e' gia' in piedi, 22.12.2026;
 * niente dizionari: ne serve uno solo, e lo chiede la testa della pagina, 30.12.2026).
 */
const inDispensa = [...sw.matchAll(/'\.\/(src\/[^']+\.js)'/g)]
    .map((m) => m[1])
    .filter((f) => !f.endsWith('.worker.js') && !f.startsWith('src/tre/') && !/^src\/lingue\/..\.js$/.test(f));

test("avvio: ogni modulo del gioco e' dichiarato nella testa della pagina", () => {
    const persi = inDispensa.filter((f) => !dichiarati.includes(f));
    assert.deepEqual(persi, [], 'moduli senza modulepreload (tornano in fondo alla catena): ' + persi.join(', '));
});

test("avvio: nella testa non si dichiara niente che non esista", () => {
    const fantasmi = dichiarati.filter((f) => !existsSync(join(radice, f)));
    assert.deepEqual(fantasmi, [], 'dichiarati ma non presenti nel progetto: ' + fantasmi.join(', '));
    const intrusi = dichiarati.filter((f) => !inDispensa.includes(f));
    assert.deepEqual(intrusi, [], 'dichiarati ma fuori dalla dispensa del service worker: ' + intrusi.join(', '));
});

test("avvio: i moduli dichiarati sono tanti quanti quelli veri", () => {
    assert.ok(dichiarati.length >= 30, 'troppo pochi moduli dichiarati: ' + dichiarati.length);
    assert.equal(new Set(dichiarati).size, dichiarati.length, 'ci sono dichiarazioni doppie');
    assert.equal(dichiarati.length, inDispensa.length, 'gli elenchi non combaciano piu');
});

test("avvio: la scacchiera in 3D non toglie banda all'apertura del gioco", () => {
    assert.deepEqual(tuttiIDichiarati.filter((f) => /src\/tre\/|three/.test(f)), [], 'il 3D si scarica insieme al gioco');
});

test("avvio: i moduli si dichiarano prima di main.js, o non servono a niente", () => {
    const ultimoPreload = pagina.lastIndexOf('rel="modulepreload"');
    const main = pagina.indexOf('<script type="module" src="src/main.js">');
    assert.ok(main > 0, 'la riga di main.js non c e piu');
    assert.ok(ultimoPreload > 0 && ultimoPreload < main, 'i modulepreload devono stare prima di main.js');
});

test("avvio: Tone.js non blocca piu la lettura della pagina", () => {
    /*
     * 81 KB compressi, in cima alla testa e senza defer: il browser si
     * fermava li' prima di vedere il resto. Il suono serve al primo
     * tocco, non al primo pixel.
     */
    const riga = pagina.match(/<script src="assets\/vendor\/tone-[^"]+"[^>]*>/);
    assert.ok(riga, 'la riga di Tone.js non si trova');
    assert.match(riga[0], /\sdefer\b/, 'Tone.js e tornato bloccante: manca defer');
});

test("avvio: la porta verso gstatic si apre subito", () => {
    /*
     * Firebase, per il gioco online, arriva da www.gstatic.com: senza
     * preconnect, DNS e TLS si pagano quando ormai e' tardi.
     */
    assert.match(
        pagina,
        /<link rel="preconnect" href="https:\/\/www\.gstatic\.com" crossorigin>/,
        'manca il preconnect a gstatic'
    );
});

test("avvio: i tre pezzi di Firebase partono con la pagina, e sono proprio quelli che il gioco chiede", () => {
    /*
     * Dal 10.12.2026 il gioco non li aspetta piu' (tests/senza-google.test.mjs):
     * li chiede caricaFirebase() a gioco avviato. Dichiararli nella pagina li
     * fa partire prima. Misurato quel giorno su un telefono lento simulato,
     * alla prima visita: cosi' l'online e' pronto 0,6 secondi prima, e il gioco
     * contro il computer 0,6 secondi dopo.
     *
     * crossorigin non e' un dettaglio: senza, il browser scarica due volte.
     */
    const firestore = leggi('src/online/firestore.js');
    const base = (firestore.match(/^const FIREBASE = '([^']+)';$/m) || [])[1];
    assert.match(String(base), /^https:\/\/www\.gstatic\.com\/firebasejs\/\d+\.\d+\.\d+\/$/);

    const chiesti = [...firestore.matchAll(/import\(FIREBASE \+ '([^']+)'\)/g)].map((m) => base + m[1]);
    assert.deepEqual(chiesti.map((u) => u.split('/').pop()), ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js']);
    assert.deepEqual(dichiaratiFuori, chiesti, 'la pagina ne fa partire altri, o di un\'altra versione: roba scaricata per niente');

    for (const url of chiesti) {
        const riga = pagina.slice(pagina.indexOf(url)).split('\n')[0];
        assert.match(riga, /\scrossorigin\b/, 'manca crossorigin su ' + url);
    }
});

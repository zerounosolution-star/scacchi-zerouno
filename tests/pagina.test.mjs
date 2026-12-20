/**
 * TEST DELLA PAGINA
 *
 *   npm test
 *
 * La pagina non carica programmi da siti esterni (dal 20 novembre 2026):
 * Tone.js e' una copia tenuta in casa, e dal 1 dicembre 2026 il foglio
 * di stile e' uno solo, scritto a mano. Queste prove tengono ferme tre
 * cose: nessun programma esterno rientra per sbaglio, la copia di
 * Tone.js e' quella ufficiale, e l'anteprima del link resta giusta.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';


const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso));
const pagina = leggi('index.html').toString('utf8');

test('pagina: un solo foglio di stile, del progetto', () => {
    /*
     * Fino al 30.11.2026 c'erano due fogli: quello del progetto e quello
     * costruito da Tailwind, scaricato da npm a ogni rilascio. Dal
     * 1.12.2026 il foglio e' uno, scritto a mano: niente da costruire. Dal
     * 10.12.2026 non c'e' piu' nemmeno quello dei caratteri di Google: un
     * foglio di stile ferma il disegno della pagina finche' non arriva.
     */
    const fogli = [...pagina.matchAll(/<link\b[^>]*\brel\s*=\s*["']?stylesheet[^>]*>/gi)]
        .map((m) => (m[0].match(/\bhref\s*=\s*["']([^"']+)/i) || [])[1]);
    assert.deepEqual(fogli, ['src/css/styles.css']);
    assert.ok(!/class="[^"]*\b(sm|md|lg|xl):[a-z]/.test(pagina), 'nella pagina sono tornate classi di Tailwind');
});

test('pagina: nessun programma arriva da un sito esterno', () => {
    const programmi = [...pagina.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
    assert.ok(programmi.length >= 2, 'nessun <script src> trovato: il test non sta guardando niente');

    const esterni = programmi.filter((src) => /^(https?:)?\/\//i.test(src));
    assert.deepEqual(esterni, [], `programmi presi da fuori: ${esterni.join(', ')}`);
});

test('pagina: la copia di Tone.js e\' il file ufficiale, non ritoccato', () => {
    /*
     * L'impronta e' quella pubblicata da cdnjs per tone 14.8.49 / Tone.js.
     * Se il file cambia anche di un carattere, questa prova fallisce: chi
     * aggiorna Tone.js aggiorna anche l'impronta, sapendo di farlo.
     */
    const UFFICIALE = 'jduERlz7En1IUZR54bqzpNI64AbffZWR//KJgF71SJ8D8/liKFZ+s1RxmUmB+bhCnIfzebdZsULwOrbVB5f3nQ==';
    const impronta = createHash('sha512').update(leggi('assets/vendor/tone-14.8.49.js')).digest('base64');
    assert.equal(impronta, UFFICIALE);
});





/* ------------------------------------------------------------------ */
/* L'anteprima del link (quella che si vede su WhatsApp)                */
/* ------------------------------------------------------------------ */

/** Il valore di un meta della pagina, per proprieta' (og:...) o per nome (twitter:...). */
function meta(chiave) {
    const trovato = pagina.match(new RegExp(`<meta (?:property|name)="${chiave}" content="([^"]*)">`));
    return trovato ? trovato[1] : null;
}

/** Larghezza e altezza scritte dentro un file JPEG. */
function misureJpeg(dati) {
    let i = 2;
    while (i < dati.length) {
        if (dati[i] !== 0xFF) { i++; continue; }
        const segno = dati[i + 1];
        if (segno >= 0xC0 && segno <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(segno)) {
            return { altezza: dati.readUInt16BE(i + 5), larghezza: dati.readUInt16BE(i + 7) };
        }
        i += 2 + dati.readUInt16BE(i + 2);
    }
    return null;
}

test('anteprima: l\'immagine del link esiste, e\' quella dichiarata e pesa poco', () => {
    /*
     * Se il file viene spostato o rifatto con altre misure, l'anteprima
     * su WhatsApp sparisce o si deforma, e nessuno se ne accorge finche'
     * non manda il link a qualcuno.
     */
    const SITO = 'https://scacchi.zerounosolution.com/';
    const indirizzo = meta('og:image');
    assert.ok(indirizzo && indirizzo.startsWith(SITO), `og:image deve stare sul sito del gioco: ${indirizzo}`);
    assert.equal(meta('twitter:image'), indirizzo, 'twitter:image e og:image devono essere la stessa immagine');
    assert.equal(meta('twitter:card'), 'summary_large_image');

    const file = leggi(indirizzo.slice(SITO.length));
    assert.ok(file[0] === 0xFF && file[1] === 0xD8, 'il file non e\' un JPEG');
    assert.equal(meta('og:image:type'), 'image/jpeg');
    assert.ok(file.length < 300 * 1024, `immagine troppo pesante per WhatsApp: ${file.length} byte`);

    const misure = misureJpeg(file);
    assert.ok(misure, 'misure non trovate nel file');
    assert.equal(String(misure.larghezza), meta('og:image:width'), 'larghezza dichiarata diversa da quella vera');
    assert.equal(String(misure.altezza), meta('og:image:height'), 'altezza dichiarata diversa da quella vera');
    assert.deepEqual(misure, { altezza: 630, larghezza: 1200 });
});

test('anteprima: titolo e descrizione uguali ovunque, e della lunghezza giusta', () => {
    const titolo = meta('og:title');
    const descrizione = meta('og:description');
    assert.ok(titolo && descrizione, 'titolo o descrizione dell\'anteprima mancanti');
    assert.equal(meta('twitter:title'), titolo);
    assert.equal(meta('twitter:description'), descrizione);
    assert.equal(meta('twitter:image:alt'), meta('og:image:alt'));
    assert.ok(meta('og:image:alt'), 'manca la descrizione dell\'immagine per chi non la vede');
    // WhatsApp taglia: il titolo su due righe, la descrizione dopo circa 80 caratteri
    assert.ok(titolo.length <= 60, `titolo lungo ${titolo.length} caratteri`);
    assert.ok(descrizione.length <= 80, `descrizione lunga ${descrizione.length} caratteri`);
});

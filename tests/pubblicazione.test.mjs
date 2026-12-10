/**
 * TEST DI QUELLO CHE FINISCE SUL SITO
 *
 *   npm test
 *
 * Due guasti da evitare, trovati il 27 novembre 2026 quando il gioco
 * e' passato sul nostro dominio.
 *
 * 1. Sul sito rispondevano 200 anche README.md, le note di sicurezza,
 *    package.json, le regole di Firestore e la cartella delle prove.
 *    Roba di casa, sotto il nostro nome, che il noindex non copre.
 * 2. Il contrario: a forza di togliere, un giorno manca un file che il
 *    service worker promette di tenere in dispensa, e senza rete il
 *    gioco si apre a meta'.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { preparaSito, MAI_IN_PUBBLICO } from '../strumenti/prepara-sito.mjs';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Tutti i file di una cartella, come percorsi relativi. */
function tuttiIFile(cartella, base = cartella) {
    const risultati = [];
    for (const voce of readdirSync(cartella, { withFileTypes: true })) {
        const percorso = join(cartella, voce.name);
        if (voce.isDirectory()) risultati.push(...tuttiIFile(percorso, base));
        else risultati.push(relative(base, percorso));
    }
    return risultati;
}

const uscita = mkdtempSync(join(tmpdir(), 'sito-scacchi-'));
preparaSito(uscita);
const dentro = tuttiIFile(uscita);

test("pubblicazione: nel pacchetto non entra niente di casa", () => {
    const intrusi = dentro.filter((f) => MAI_IN_PUBBLICO.some((regola) => regola.test(f)));
    assert.deepEqual(intrusi, [], 'file di casa dentro il pacchetto: ' + intrusi.join(', '));
});

test("pubblicazione: niente note, niente prove, niente package.json", () => {
    for (const vietato of ['README.md', 'package.json', join('tests', 'schermo.test.mjs'), join('firebase', 'firestore.rules')]) {
        assert.ok(!existsSync(join(uscita, vietato)), 'e finito nel pacchetto: ' + vietato);
    }
    assert.ok(!dentro.some((f) => f.toLowerCase().endsWith('.md')), 'ci sono ancora note nel pacchetto');
});

test("pubblicazione: i file per Google escono davvero sul sito", () => {
    /*
     * Difetto vero del 10.12.2026: robots.txt e sitemap.xml erano nel
     * repository, le prove li vedevano, ma non erano nella lista di quello
     * che si pubblica. Sul sito rispondevano 404. La prova guarda il
     * pacchetto, non il repository.
     */
    assert.ok(existsSync(join(uscita, 'robots.txt')), 'manca robots.txt dal pacchetto');
    assert.ok(existsSync(join(uscita, 'sitemap.xml')), 'manca sitemap.xml dal pacchetto');
    const robots = readFileSync(join(uscita, 'robots.txt'), 'utf8');
    assert.ok(!robots.includes('Disallow'), 'nessun Disallow: Google deve poter leggere la pagina');
    assert.ok(robots.includes('Sitemap: https://scacchi.zerounosolution.com/sitemap.xml'),
        'robots.txt deve indicare la mappa');
    assert.ok(readFileSync(join(uscita, 'sitemap.xml'), 'utf8')
        .includes('<loc>https://scacchi.zerounosolution.com/</loc>'), 'la mappa deve contenere la radice');
});

test("pubblicazione: c'e' tutto quello che serve a giocare", () => {
    for (const serve of ['index.html', 'manifest.webmanifest', 'sw.js', 'CNAME',
        join('src', 'main.js'), join('src', 'css', 'styles.css'),
        join('assets', 'icons', 'icon-192.png'), join('assets', 'vendor', 'tone-14.8.49.js')]) {
        assert.ok(existsSync(join(uscita, serve)), 'manca dal pacchetto: ' + serve);
    }
});

test("pubblicazione: ogni file promesso dalla dispensa e' nel pacchetto", () => {
    const sw = readFileSync(join(radice, 'sw.js'), 'utf8');
    const promessi = [...new Set([...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]).filter(Boolean))];
    assert.ok(promessi.length > 30, 'pochi file trovati: la prova non sta guardando niente');
    const persi = promessi.filter((f) => !existsSync(join(uscita, f.split('/').join(sep))));
    assert.deepEqual(persi, [], 'promessi dalla dispensa ma non nel pacchetto: ' + persi.join(', '));
});

test("pubblicazione: il flusso usa la cartella pulita, non tutto il progetto", () => {
    const flusso = readFileSync(join(radice, '.github', 'workflows', 'pubblica-il-sito.yml'), 'utf8');
    assert.match(flusso, /prepara-sito\.mjs/, 'il flusso non prepara la cartella pulita');
    assert.ok(!/path:\s*\.\s*$/m.test(flusso), 'il flusso carica ancora tutto il progetto');
});

test("ponte: chi aveva gia' giocato viene riportato sul dominio nuovo", () => {
    /*
     * Chi ha giocato prima del 27.11.2026 ha in casa la dispensa della
     * v26, che serve la pagina senza mai passare dalla rete: non vede
     * il 301 e non si aggiorna piu'. L'unico file che quella dispensa
     * lascia sempre passare e' firebase.config.js, che il flusso
     * scrive al momento della pubblicazione: il ponte sta li' dentro.
     */
    const flusso = readFileSync(join(radice, '.github', 'workflows', 'pubblica-il-sito.yml'), 'utf8');
    assert.match(flusso, /zerounosolution-star\.github\.io/, 'il ponte non riconosce il vecchio indirizzo');
    assert.match(flusso, /location\.replace/, 'il ponte non porta da nessuna parte');
    assert.match(flusso, /unregister\(\)/, 'il ponte non toglie la dispensa vecchia');
    assert.match(flusso, /location\.search/, 'il ponte perde il codice d\'invito');
});

process.on('exit', () => {
    try { rmSync(uscita, { recursive: true, force: true }); } catch { /* pazienza */ }
});

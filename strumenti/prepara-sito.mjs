/**
 * PREPARA LA CARTELLA DA PUBBLICARE
 *
 *   node strumenti/prepara-sito.mjs <cartella di uscita>
 *
 * Fino al 27 novembre 2026 la pubblicazione mandava su GitHub Pages
 * tutto il repository (`path: .`). Risultato: sul sito rispondevano
 * 200 anche README.md, le note di sicurezza, package.json, le regole
 * di Firestore e la cartella delle prove. Erano in chiaro anche prima,
 * sul vecchio indirizzo, ma adesso stanno sotto il nostro dominio e
 * il `noindex` non li puo' coprire: vale solo per le pagine HTML.
 *
 * Qui si copia SOLO quello che serve a giocare. La lista e' esplicita:
 * se un giorno serve un file nuovo, si aggiunge qui e la prova in
 * tests/pubblicazione.test.mjs dice subito se manca qualcosa.
 *
 * `firebase.config.js` non lo copia nessuno: lo scrive il flusso di
 * pubblicazione dentro la cartella, con la chiave presa dai Secrets.
 */

import { cpSync, mkdirSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Quello che finisce sul sito, e niente altro. */
export const DA_PUBBLICARE = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'CNAME',
    'robots.txt',
    'sitemap.xml',
    'assets',
    'src'
];

/** Roba di casa che non deve mai uscire. */
export const MAI_IN_PUBBLICO = [
    /\.md$/i,
    /^tests[\\/]/,
    /^tailwind[\\/]/,
    /^firebase[\\/]/,
    /^strumenti[\\/]/,
    /^anteprime[\\/]/,
    /^package(-lock)?\.json$/,
    /^\.github[\\/]/,
    /\.test\.mjs$/,
    /firestore-debug\.log$/
];

export function preparaSito(uscita) {
    if (existsSync(uscita)) rmSync(uscita, { recursive: true, force: true });
    mkdirSync(uscita, { recursive: true });

    const mancanti = [];
    for (const voce of DA_PUBBLICARE) {
        const origine = join(RADICE, voce);
        if (!existsSync(origine)) { mancanti.push(voce); continue; }
        cpSync(origine, join(uscita, voce), { recursive: true });
    }
    if (mancanti.length) {
        throw new Error('mancano dal progetto: ' + mancanti.join(', '));
    }

    /*
     * Controllo di sicurezza: ogni file che il service worker promette
     * di tenere in dispensa deve essere davvero nella cartella. Senza
     * questo, un giorno si pubblica un gioco che senza rete si apre a
     * meta' e ce ne accorgiamo in aereo.
     */
    const sw = readFileSync(join(RADICE, 'sw.js'), 'utf8');
    const promessi = [...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]).filter(Boolean);
    const persi = [...new Set(promessi)].filter((f) => !existsSync(join(uscita, f)));
    if (persi.length) {
        throw new Error('il service worker promette file che non sono nel pacchetto: ' + persi.join(', '));
    }

    return uscita;
}

// Lanciato dalla riga di comando
if (process.argv[1] && process.argv[1].endsWith('prepara-sito.mjs')) {
    const uscita = process.argv[2];
    if (!uscita) throw new Error('serve la cartella di uscita');
    preparaSito(uscita);
    console.log('Cartella pronta:', uscita);
}

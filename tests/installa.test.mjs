/**
 * TEST DELLA FASCIA «INSTALLA» E DEI VIDEO DI CASA
 *
 *   npm test
 *
 * I guasti da evitare, tutti gia' visti il 27 novembre 2026.
 *
 * - La fascia nasce aperta e propone un'installazione che il browser
 *   non sa fare. Deve nascere chiusa.
 * - La finestra di installazione chiamata all'apertura: il browser la
 *   blocca e l'invito, che vale una volta sola, e' bruciato.
 * - La fascia che compare a pagina aperta e sposta la scacchiera di
 *   126 px mentre il dito sta andando su una casella. Deve aspettare
 *   la fine della partita.
 * - Un titolo in piu' sopra la scacchiera, che diventa il primo titolo
 *   del documento.
 * - Torna dentro un video che non e' di ZeroUno Solution.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');

const pagina = leggi('index.html');
const main = leggi('src/main.js');
const modulo = leggi('src/ui/install.js');
const gameover = leggi('src/ui/gameover.js');

const inizioFascia = pagina.indexOf('<aside id="installBar"');
const fascia = inizioFascia < 0
    ? ''
    : pagina.slice(inizioFascia, pagina.indexOf('</aside>', inizioFascia));

test("installa: la fascia e i suoi pezzi stanno nella pagina", () => {
    for (const id of ['installBar', 'installBtn', 'installDismiss', 'installText']) {
        assert.match(pagina, new RegExp(`id="${id}"`), `manca nella pagina: ${id}`);
    }
});

test("installa: la fascia nasce chiusa", () => {
    const apertura = pagina.match(/<aside id="installBar"[\s\S]*?>/);
    assert.ok(apertura, 'fascia non trovata');
    const classe = apertura[0].match(/class="([^"]*)"/);
    assert.ok(classe, 'la fascia non ha una classe');
    assert.ok(
        classe[1].split(/\s+/).includes('hidden'),
        'la fascia deve nascere chiusa'
    );
});

test("installa: niente bottone nella testa della pagina", () => {
    /*
     * Misurato il 27 novembre 2026 su un telefono da 375 px: un bottone
     * in piu' lassu' porta il nome del gioco da 108 a 66 px, cioe'
     * «Scacchi ZeroUno» diventa «Scacchi ...».
     */
    const testa = pagina.slice(pagina.indexOf('<header'), pagina.indexOf('</header>'));
    assert.ok(!testa.includes('installBtn'), 'il bottone Installa e tornato nella testa');
});

test("installa: la fascia non porta titoli nella pagina", () => {
    assert.ok(inizioFascia > 0, 'la fascia non e un aside');
    assert.ok(!/<h[1-6]/.test(fascia), 'dentro la fascia c e ancora un titolo');
    assert.match(fascia.slice(0, 220), /aria-label="[^"]+"/, 'la fascia non ha un nome');
});

test("installa: la riga di testo ha una larghezza massima", () => {
    /*
     * Senza limite la riga arrivava a 164 caratteri su uno schermo
     * largo; la regola di mestiere e 45-75. La classe zu-note ferma a
     * 56ch. zu-block, invece, da sola non applica nessuno stile.
     */
    const stile = readFileSync(join(radice, 'src/css/styles.css'), 'utf8');
    const regola = stile.slice(stile.indexOf('#installText {'), stile.indexOf('}', stile.indexOf('#installText {')));
    const misura = regola.match(/max-width: (\d+)ch/);
    assert.ok(misura, 'il testo della fascia non ha una larghezza massima');
    assert.ok(Number(misura[1]) >= 45 && Number(misura[1]) <= 75, 'larghezza fuori dalla misura di mestiere (45-75 caratteri)');
    assert.ok(!/zu-block/.test(fascia), 'zu-block da sola non applica nessuno stile');
});

test("installa: la fascia mostra la vera icona dell applicazione", () => {
    assert.match(fascia, /src="assets\/icons\/icon-192\.png"/, 'manca la icona dell applicazione');
    assert.match(fascia, /alt=""/, 'la icona e decorativa: alt vuoto');
});

test("installa: il modulo e collegato al gioco", () => {
    assert.match(main, /import \{ setupInstall \} from '\.\/ui\/install\.js';/, 'manca la import in main.js');
    assert.match(main, /\n\s*setupInstall\(\);/, 'setupInstall non viene mai chiamata');
});

test("installa: la finestra parte solo da un gesto della persona", () => {
    const dentroClic = modulo.split("btn.addEventListener('click'")[1] || '';
    assert.match(dentroClic, /richiesta\.prompt\(\)/, 'prompt() non e nel clic');
    const fuoriClic = modulo.split("btn.addEventListener('click'")[0];
    assert.ok(!/\.prompt\(\)/.test(fuoriClic), 'prompt() chiamata fuori dal clic');
    assert.match(modulo, /evento\.preventDefault\(\)/, 'levento del browser non viene fermato');
});

test("installa: la fascia aspetta la fine della partita", () => {
    assert.match(
        modulo,
        /window\.addEventListener\('zu:partita-finita', mostra\)/,
        'la fascia non aspetta la fine della partita'
    );
    assert.match(
        gameover,
        // Dal 4.12.2026 l'avviso porta anche chi ha vinto: lo legge l'allenatore
        /dispatchEvent\(new (?:Custom)?Event\('zu:partita-finita'/,
        'la fine partita non avvisa la fascia'
    );
    const dopoMostra = modulo.split('function mostra()')[1] || '';
    const primaDegliAscolti = dopoMostra.split('window.addEventListener')[0];
    assert.ok(!/\bmostra\(\);/.test(primaDegliAscolti), 'mostra() parte da sola allavvio');
});

test("installa: le parole cambiano con il dispositivo", () => {
    assert.match(modulo, /Tieni il gioco sulla schermata Home\./, 'manca la frase del telefono');
    assert.match(modulo, /Tieni il gioco fra le tue applicazioni\./, 'manca la frase del computer');
    assert.match(modulo, /Tocca Condividi, poi «Aggiungi a Home»\./, 'mancano i due passi di iPhone');
    assert.ok(!/senza barre/.test(modulo + pagina), 'senza barre non lo capisce chi non e del mestiere');
});

test("installa: il Non ora viene ricordato", () => {
    assert.match(modulo, /localStorage\.setItem\(CHIAVE_RINVIO/, 'il rinvio non viene salvato');
    assert.match(modulo, /localStorage\.getItem\(CHIAVE_RINVIO\)/, 'il rinvio non viene riletto');
    assert.match(modulo, /GIORNI_DI_PACE = 14/, 'la pausa non e di due settimane');
});

/* ------------------------------------------------------------------ */
/* I video di fine partita                                             */
/* ------------------------------------------------------------------ */

const { CHANNELS, ZEROUNO_VIDEOS } = await import(
    new URL('../src/data/videos.js', import.meta.url)
);

test("video: nel gioco gira solo ZeroUno Solution", () => {
    assert.deepEqual(Object.keys(CHANNELS), ['zerouno'], 'nei canali c e qualcosa che non e di casa');
    assert.ok(ZEROUNO_VIDEOS.length > 0, 'nessun video: la carta di fine partita resterebbe vuota');
    const estranei = ZEROUNO_VIDEOS.filter((v) => v.channel !== 'zerouno');
    assert.deepEqual(estranei, [], 'video di un altro canale nella lista');
});

test("video: ogni voce ha identificativo, titolo e canale conosciuto", () => {
    for (const video of ZEROUNO_VIDEOS) {
        assert.match(video.id, /^[A-Za-z0-9_-]{11}$/, `identificativo YouTube strano: ${video.id}`);
        assert.ok(video.title && video.title.trim().length > 3, `titolo vuoto: ${video.id}`);
        assert.ok(CHANNELS[video.channel], `canale sconosciuto: ${video.channel}`);
    }
});

test("video: in cima il piu' nuovo, e titoli puliti", () => {
    const date = ZEROUNO_VIDEOS.map((v) => v.uscito);
    for (const d of date) assert.match(d, /^20\d\d-\d\d-\d\d$/, 'senza la data non si sa quale passa davanti');
    assert.deepEqual(date, [...date].sort().reverse(), 'uno Short nuovo va in cima, se no resta dietro ai vecchi');
    for (const { title } of ZEROUNO_VIDEOS) assert.ok(!/#|\p{Extended_Pictographic}|\s{2}|^\s|\s$/u.test(title), `titolo da pulire: ${title}`);
});

test("video: nessun doppione", () => {
    const visti = ZEROUNO_VIDEOS.map((v) => v.id);
    assert.equal(new Set(visti).size, visti.length, 'lo stesso video compare due volte');
});

test("video: la pagina non nomina piu laltro canale", () => {
    assert.ok(!/okazione/i.test(pagina), 'nella pagina c e ancora Agjensi Okazione');
    assert.ok(!/canali di casa/i.test(pagina), 'la pagina parla ancora di piu canali');
});

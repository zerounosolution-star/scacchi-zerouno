/**
 * TEST DELLA TESTATA E DEI LINK AL CANALE
 *
 *   npm test
 *
 * 28 novembre 2026. Sotto il titolo c'erano due cose non vere: un
 * «Atelier Scacchistico Internazionale» che non esiste, e una targhetta
 * «World Edition» per un gioco che ha una sola edizione. Al posto di chi
 * ha fatto il gioco c'era il nome del canale YouTube, e il sito di casa
 * non era linkato da nessuna parte.
 *
 * Testi approvati dal Revisore (VERDE) e dal titolare il 28.11.2026.
 *
 * I link al canale portavano attaccato «?si=lG3MRDl_C2orWerj», il codice
 * che YouTube aggiunge quando si condivide dal telefono: era in tre
 * punti. Ed erano scritti in due forme diverse, con e senza www.
 * Decisione di SEO: una forma sola, con www e tutto minuscolo, come nel
 * `sameAs` della home, perche Google leghi il canale all'azienda.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (p) => readFileSync(join(radice, p), 'utf8');

const pagina = leggi('index.html');
const config = leggi('src/config/app.config.js');
const video = leggi('src/data/videos.js');
const testata = pagina.slice(pagina.indexOf('<header'), pagina.indexOf('</header>'));

test("testata: niente edizioni inventate", () => {
    assert.ok(!/World Edition/i.test(pagina), 'e tornata la targhetta «World Edition»');
    assert.ok(!/Atelier Scacchistico/i.test(pagina), 'e tornato l «Atelier Scacchistico Internazionale»');
});

test("testata: dice cos'e il gioco e di chi e", () => {
    assert.match(testata, /Scacchi contro il computer o in due/, 'manca la riga che dice cos e il gioco');
    assert.match(testata, /un progetto di/, 'manca «un progetto di»');
});

test("testata: il nome dell'azienda e un link al sito, anche dal telefono", () => {
    const riga = testata.slice(testata.indexOf('un progetto di'));
    const link = riga.slice(0, 400);
    assert.match(link, /href="https:\/\/zerounosolution\.com\/"/, 'il nome non porta al sito');
    assert.match(link, />ZeroUno Solution</, 'il testo del link non e «ZeroUno Solution»');

    /*
     * 28.11.2026, master-designer. Il bronzo contro il grigio del testo
     * accanto fa 1,39:1: sotto il 3:1 che la tecnica WCAG G183 chiede
     * quando il colore e' l'unico segno che quello e' un link. Sul
     * telefono l'hover non esiste, quindi la sottolineatura deve essere
     * sempre accesa, non solo al passaggio del mouse.
     */
    assert.match(link, /\bunderline\b/, 'il link non e piu sottolineato: sul telefono non si capisce che e un link');
    assert.ok(!/hover:underline/.test(link), 'la sottolineatura non puo dipendere dall hover');

    /* Il nome dell'azienda non si spezza in due righe. */
    assert.match(link, /whitespace-nowrap/, 'il nome dell azienda puo spezzarsi a meta');
    assert.ok(!/nofollow/.test(link), 'il link al sito di casa non deve avere nofollow');

    /*
     * Il link apre una scheda nuova apposta: aprendolo qui, la partita
     * in corso andrebbe persa.
     */
    assert.match(link, /target="_blank"/, 'il link deve aprire una scheda nuova');
    assert.match(link, /rel="noopener"/, 'manca rel=noopener');

    /*
     * Il guasto da evitare: la riga torna nascosta sotto i 1280 px, come
     * era prima, e dal telefono il link sparisce.
     */
    const inizio = testata.lastIndexOf('<p', testata.indexOf('un progetto di'));
    const tagP = testata.slice(inizio, testata.indexOf('>', inizio));
    assert.ok(!/\bhidden\b/.test(tagP), 'la riga col link e di nuovo nascosta sul telefono: ' + tagP);

    /*
     * Dentro la riga una parte puo' restare nascosta sul telefono (la
     * frase lunga), ma il link no: deve stare nel pezzo sempre visibile,
     * cioe' dopo la chiusura di quello span.
     */
    const dopoSpan = testata.slice(testata.indexOf('</span>', inizio));
    assert.match(dopoSpan.slice(0, 300), /zerounosolution\.com/, 'il link sta nella parte che sul telefono sparisce');
});

test("canale: nessun codice di condivisione negli indirizzi", () => {
    for (const [nome, testo] of [['index.html', pagina], ['app.config.js', config], ['videos.js', video]]) {
        assert.ok(!/[?&]si=/.test(testo), 'codice di condivisione «?si=» rimasto in ' + nome);
    }
});

test("canale: un solo modo di scrivere l'indirizzo, con www e minuscolo", () => {
    const tutti = [pagina, config, video].join('\n').match(/https:\/\/[a-z.]*youtube\.com\/@[A-Za-z]+/g) || [];
    assert.ok(tutti.length >= 8, 'troppo pochi link al canale: la prova non sta guardando niente');
    const sbagliati = [...new Set(tutti)].filter((u) => u !== 'https://www.youtube.com/@zerounosolution');
    assert.deepEqual(sbagliati, [], 'indirizzi scritti in un altro modo: ' + sbagliati.join(', '));
});

test("canale: «?sub_confirmation=1» solo dove serve a iscriversi", () => {
    const iscriviti = ([pagina, config].join('\n').match(/\?sub_confirmation=1/g) || []).length;
    assert.equal(iscriviti, 3, 'i link per iscriversi non sono piu tre: sono ' + iscriviti);
});

test("testata: la riga non taglia mai il nome dell'azienda", () => {
    /*
     * 28.11.2026. Primo tentativo: frase lunga da `sm` (640 px) e
     * `truncate` sempre. Misurato su browser vero, il paragrafo veniva
     * tagliato di 340 px a 640, di 212 a 768 e di 20 a 960: fra 640 e
     * 1000 px il link «ZeroUno Solution» spariva del tutto. A 320 px si
     * leggeva «ZeroUno S...».
     *
     * Perche' non me ne ero accorto: getBoundingClientRect restituisce
     * il riquadro del link anche quando il genitore ha overflow:hidden
     * e lo nasconde. Il controllo giusto e' scrollWidth meno clientWidth.
     *
     * Due regole che tengono in piedi la correzione:
     * - la frase lunga si accende solo a `xl` (servono ~985 px);
     * - `truncate` vale solo da `xl`: sotto, la riga va a capo.
     */
    const riga = testata.slice(testata.indexOf('un progetto di') - 1200, testata.indexOf('un progetto di'));
    assert.match(riga, /class="hidden xl:inline"/, 'la frase lunga si accende troppo presto: sotto gli 985 px taglia il link');

    const inizio = testata.lastIndexOf('<p', testata.indexOf('un progetto di'));
    const tagP = testata.slice(inizio, testata.indexOf('>', inizio));
    assert.ok(!/(^|\s)truncate/.test(tagP), 'truncate sempre acceso: sui telefoni stretti taglia il nome invece di andare a capo');
    assert.match(tagP, /xl:truncate/, 'manca xl:truncate');
});

test("testata: il link si puo' toccare col dito", () => {
    /*
     * Il testo e' alto 15 px. SC 2.5.8 esenta i link dentro una frase,
     * ma con `inline-block py-[5px] -my-[5px]` l'area toccabile sale a
     * circa 27 px senza spostare niente: misurato, il paragrafo resta
     * alto 16,8 px.
     */
    const link = testata.slice(testata.indexOf('un progetto di')).slice(0, 500);
    assert.match(link, /inline-block/, 'senza inline-block il riempimento verticale non allarga niente');
    assert.match(link, /py-\[5px\]/, 'manca il riempimento che allarga il bersaglio');
    assert.match(link, /-my-\[5px\]/, 'senza il margine negativo la testata si alza');
});

test("testata: chi usa un lettore di schermo sa che si apre una scheda nuova", () => {
    const link = testata.slice(testata.indexOf('un progetto di')).slice(0, 500);
    assert.match(link, /zu-sr[^>]*> \(si apre in una scheda nuova\)/, 'manca l avviso per i lettori di schermo');
});

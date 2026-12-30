/**
 * TEST DELLO SCHERMO SEMPLIFICATO
 *
 *   npm test
 *
 * 27 novembre 2026, ordine del titolare: «ci sono tanti bottoni che ti
 * distraggono, dobbiamo semplificare lo schermo». Contati sul telefono,
 * sulla prima schermata c'erano dieci comandi.
 *
 * Queste prove tengono fermo il taglio deciso quel giorno:
 *
 * - nel capo della pagina restano due soli bottoni, l'ingranaggio e
 *   «Video ZeroUno»;
 * - tema, suoni e schermo intero stanno dentro la finestrella;
 * - sotto la scacchiera, contro il computer, restano «Annulla» e
 *   «Nuova partita»: «Patta» e «Abbandona» solo contro una persona,
 *   «Ruota» solo in due sullo stesso dispositivo.
 *
 * Il guasto da evitare e' il ritorno silenzioso di un bottone nel capo
 * della pagina, una riga alla volta.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');
const esiste = (percorso) => existsSync(join(radice, percorso));

const pagina = leggi('index.html');
const comandi = leggi('src/ui/comandi.js');
const impostazioni = leggi('src/ui/impostazioni.js');
const panels = leggi('src/ui/panels.js');
const stile = leggi('src/css/styles.css');
const main = leggi('src/main.js');

const testa = pagina.slice(pagina.indexOf('<header'), pagina.indexOf('</header>'));
const inizioPannello = pagina.indexOf('<div id="settingsPanel"');
const pannello = inizioPannello < 0
    ? ''
    : pagina.slice(inizioPannello, pagina.indexOf('</header>', inizioPannello));

test("schermo: nel capo della pagina restano tre tasti, e uno solo durante la partita", () => {
    /*
     * 27.11.2026: impostazioni e video. 1.12.2026: il video sta a fine
     * partita, in alto arrivano «Condividi» (in ogni schermata) e «Menu»
     * (solo durante la partita, per tornare alle scelte).
     */
    const bottoni = [...testa.matchAll(/<button\b[^>]*id="([^"]+)"/g)].map((m) => m[1]);
    // Le voci della finestrella (dal 4.12.2026 anche «Le regole», dal 19.12 i messaggi, dal 22.12 il 3D) non contano
    const fuoriDalPannello = bottoni.filter((id) => !['soundToggleBtn', 'messagesToggleBtn', 'fullscreenBtn', 'rulesMenuBtn', 'treToggleBtn'].includes(id));
    // «Riduci» (23.12.2026) c'e' solo a schermo intero, dove «Condividi» se ne va: i tasti restano tre
    assert.deepEqual(fuoriDalPannello.sort(), ['menuBtn', 'riduciBtn', 'settingsBtn', 'shareAppBtn'], 'nel capo della pagina e cambiato un bottone');
    assert.match(testa, /id="riduciBtn"[^>]*class="[^"]*zu-solo-intero/, '«Riduci» deve esserci solo a schermo intero');
    assert.match(testa, /id="menuBtn"[^>]*class="[^"]*zu-solo-partita/, 'il tasto Menu deve esserci solo durante la partita');
});

test("schermo: in alto nessun bottone pieno ruba la scena alla scacchiera", () => {
    /*
     * Scelta del titolare, 27.11.2026: in alto niente bottoni pieni, che
     * sul telefono sembravano il tasto per iniziare la partita.
     */
    assert.ok(!/zu-btn--primario|zu-btn--primary|zu-btn--accent/.test(testa), 'in alto e tornato un bottone pieno');
});

test("schermo: tema, suoni e schermo intero stanno nella finestrella", () => {
    assert.ok(inizioPannello > 0, 'la finestrella non esiste');
    for (const id of ['boardThemeSelect', 'soundToggleBtn', 'fullscreenBtn', 'linguaSelect']) {
        assert.ok(pannello.includes(`id="${id}"`), `fuori dalla finestrella: ${id}`);
    }
});

test("schermo: la finestrella nasce chiusa e si apre con il bottone", () => {
    const apertura = pagina.match(/<div id="settingsPanel"[^>]*class="([^"]*)"/);
    assert.ok(apertura, 'finestrella non trovata');
    assert.ok(apertura[1].split(/\s+/).includes('hidden'), 'la finestrella nasce aperta');
    assert.match(testa, /id="settingsBtn"[\s\S]*?aria-expanded="false"/, 'manca aria-expanded sul bottone');
    assert.match(testa, /aria-controls="settingsPanel"/, 'il bottone non dice quale pannello apre');
    assert.match(impostazioni, /key === 'Escape'/, 'la finestrella non si chiude con Esc');
});

test("schermo: ordine della finestrella, prima quello che serve subito", () => {
    /*
     * Il tema si sceglie una volta nella vita e occupava il 44% del
     * pannello, in cima, dove arriva il dito. Lo schermo intero, che
     * sul telefono ingrandisce la scacchiera, stava per ultimo.
     */
    const posto = (ago) => pannello.indexOf(ago);
    assert.ok(posto('id="fullscreenBtn"') > 0, 'schermo intero non trovato');
    assert.ok(posto('id="fullscreenBtn"') < posto('id="soundToggleBtn"'), 'lo schermo intero deve venire per primo');
    assert.ok(posto('id="soundToggleBtn"') < posto('id="boardThemeSelect"'), 'il tema deve stare in fondo');
    assert.match(pannello, /zu-pop-riga--stacco/, 'manca il filetto di stacco prima del tema');
    const regola = stile.slice(stile.indexOf('.zu-pop-riga--stacco'));
    assert.ok(
        regola.slice(0, regola.indexOf('}')).includes('border-top'),
        'il filetto di stacco non ha una regola'
    );
});

test("schermo: le voci dicono come stanno, non cosa fanno", () => {
    assert.match(pagina, /id="soundToggleLabel"/, 'la voce dei suoni non ha un nome');
    assert.match(pagina, /id="fullscreenLabel"/, 'la voce dello schermo intero non ha un nome');
    assert.match(main, /Suoni accesi.*Suoni spenti/, 'i suoni non dicono se sono accesi');
    assert.match(main, /aria-pressed/, 'il bottone dei suoni non dice il suo stato');
    const fullscreen = leggi('src/ui/fullscreen.js');
    assert.match(fullscreen, /Esci dallo schermo intero/, 'lo schermo intero non dice come si esce');
});

test("schermo: i colori del pallino della rete stanno nella palette", () => {
    /*
     * Il verde di prima (#10B981) faceva 2,16:1 sulla carta: sotto il
     * minimo di 3:1. I token di casa fanno 4,66:1 e 6,39:1.
     */
    assert.ok(
        stile.includes('.zu-net-dot[data-mode="online"] { display: none; }'),
        'il pallino verde e\' tornato: sembra dire che c\'e\' qualcuno che aspetta (22.12.2026)'
    );
    assert.ok(
        stile.includes('.zu-net-dot[data-mode="errore"] { background: var(--alert); }'),
        'il rosso non viene dalla palette'
    );
    /*
     * Solo le righe del pallino della rete: lo stesso verde sul tavolo
     * scuro (#turnIndicatorDot) fa 6,79:1 e li va bene.
     */
    const righeDelPallino = stile.split('\n').filter((r) => r.includes('.zu-net-dot[data-mode='));
    assert.equal(righeDelPallino.length, 2, 'le righe del pallino non sono due');
    assert.ok(
        righeDelPallino.every((r) => !/#[0-9A-Fa-f]{6}/.test(r)),
        'il pallino usa ancora un colore scritto a mano invece di un token'
    );
});

test("schermo: chiudendo la finestrella il fuoco non si perde", () => {
    assert.ok(
        impostazioni.includes('pannello.contains(document.activeElement)'),
        'il fuoco puo finire sul body quando la finestrella si chiude'
    );
});

test("schermo: la scacchiera non porta piu il bottone dello schermo intero", () => {
    assert.ok(!/zu-fs-board/.test(pagina), 'il bottone sulla scacchiera e tornato');
});

test("schermo: Patta e Abbandona solo contro una persona", () => {
    assert.match(comandi, /const inDue = state\.gameMode === 'local'/, 'manca la regola del due giocatori');
    assert.match(
        comandi,
        /const controUnaPersona = inDue \|\| state\.gameMode === 'online'/,
        'manca la regola della partita contro una persona'
    );
    assert.match(comandi, /const siGioca = controUnaPersona && !state\.matchEnded/, 'a partita finita Patta e Abbandona restano');
    assert.match(comandi, /mostra\('comandiPersona', siGioca\)/, 'Patta e Abbandona non seguono la regola');
    assert.match(comandi, /mostra\('drawGameBtn', siGioca && inDue\)/, 'online la patta si prende da soli');
    assert.match(comandi, /mostra\('flipBoardBtn', inDue && !state\.facciaAFaccia\)/, 'Ruota non segue la regola');
    assert.match(pagina, /id="comandiPersona"/, 'la riga di Patta e Abbandona non ha un identificativo');
});

test("schermo: Patta e Abbandona chiedono prima, e online la patta non si prende da soli", () => {
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    const patta = main.slice(main.indexOf("su('drawGameBtn'"), main.indexOf("su('resignGameBtn'"));
    const abbandono = main.slice(main.indexOf("su('resignGameBtn'"), main.indexOf("su('endCancelBtn'"));
    assert.match(patta, /state\.gameMode !== 'local'[^\n]*return/, 'online si puo prendere la patta senza chiedere');
    assert.ok(!/finishOnlineMatch/.test(patta), 'la patta chiude ancora la stanza online');
    assert.match(patta, /chiediSeFinire\(/); assert.match(abbandono, /chiediSeFinire\(/);
    assert.match(pagina, /id="endSheet"[\s\S]{0,120}role="alertdialog"/);
});

test("schermo: un pezzo toccato che non puo' muoversi lo dice, e sotto scacco dice perche'", () => {
    const input = readFileSync(new URL('../src/ui/input.js', import.meta.url), 'utf8');
    assert.match(input, /verbose: true \}\);\s+spiegaPercheFermo\(pieceOnSquare\.type\);/, 'il tocco su un pezzo fermo resta muto');
    const spiega = input.slice(input.indexOf('function spiegaPercheFermo'), input.indexOf('export function handlePointerDownOnSquare'));
    assert.match(spiega, /chess\.in_check\(\)/); assert.match(spiega, /pezzo === 'k'/, 'al re si dice che questo pezzo non puo\' aiutare il re'); assert.match(spiega, /sotto scacco/); assert.match(spiega, /showToast\(/);
});

test("schermo: Annulla e Nuova partita si nascondono solo online", () => {
    /*
     * 1.12.2026: con un'altra persona una mossa non si ritira e una
     * partita nuova non si apre a meta'. Contro il computer e in due
     * restano sempre.
     */
    assert.match(comandi, /mostra\('undoMoveBtn', !online\)/, 'Annulla si nasconde anche fuori dall online');
    assert.match(comandi, /mostra\('newGameQuickBtn', !online\)/, 'Nuova partita si nasconde anche fuori dall online');
    assert.match(comandi, /const online = state\.gameMode === 'online';/);
});

test("schermo: i comandi si rinfrescano a ogni cambio di partita", () => {
    assert.match(panels, /import \{ refreshBoardControls \} from '\.\/comandi\.js';/, 'panels non conosce i comandi');
    assert.match(panels, /\n\s*refreshBoardControls\(\);/, 'i comandi non si rinfrescano con i posti al tavolo');
    assert.match(main, /\n\s*setupImpostazioni\(\);/, 'la finestrella non viene accesa');
    assert.match(main, /\n\s*refreshBoardControls\(\);/, 'i comandi non partono gia sistemati');
});

/* ------------------------------------------------------------------ */
/* L'indirizzo di casa                                                 */
/* ------------------------------------------------------------------ */

test("dominio: il gioco sta sul sottodominio di ZeroUno", () => {
    /*
     * 27 novembre 2026. Chi installa il gioco se lo porta a casa con
     * l'indirizzo di quel momento, e la sua copia resta attaccata a
     * quello: il dominio va messo a posto PRIMA della pubblicazione
     * con il bottone «Installa», non dopo.
     *
     * Il file CNAME tiene scritto l'indirizzo dentro il progetto.
     * Attenzione a non fidarsene: con la pubblicazione da GitHub
     * Actions (upload-pages-artifact piu' deploy-pages, il nostro
     * caso) la guida di GitHub dice che il file viene ignorato e non
     * serve. Quello che vale davvero e' il dominio salvato in
     * Settings > Pages, e quello resta da un rilascio all'altro.
     * Letto da SEO sulla guida di GitHub il 27.11.2026.
     */
    const cname = leggi('CNAME').trim();
    assert.equal(cname, 'scacchi.zerounosolution.com', 'il CNAME non punta al sottodominio');

    const config = leggi('src/config/app.config.js');
    assert.ok(
        config.includes("SITE_URL = 'https://scacchi.zerounosolution.com/'"),
        'SITE_URL non e il sottodominio'
    );

    assert.ok(!pagina.includes('zerounosolution-star.github.io'), 'nella pagina c e ancora il vecchio indirizzo');
    assert.ok(pagina.includes('<link rel="canonical" href="https://scacchi.zerounosolution.com/">'), 'manca indirizzo ufficiale');

    /*
     * Dal 10 dicembre 2026 il gioco sta dentro l'indice, col si' del
     * titolare: niente piu' riga che lo tiene fuori, e robots.txt e
     * sitemap.xml devono esserci e dire la stessa cosa. Il canonical
     * vale dal primo giorno.
     */
    assert.ok(!pagina.includes('content="noindex"'), 'la riga che tiene fuori dall indice non deve piu esserci');
    assert.ok(esiste('robots.txt'), 'manca robots.txt');
    assert.ok(!leggi('robots.txt').includes('Disallow'), 'nessun Disallow: Google deve poter leggere la pagina');
    assert.ok(leggi('robots.txt').includes('Sitemap: https://scacchi.zerounosolution.com/sitemap.xml'),
        'robots.txt deve indicare la mappa');
    assert.ok(esiste('sitemap.xml'), 'manca sitemap.xml');
    assert.ok(leggi('sitemap.xml').includes('<loc>https://scacchi.zerounosolution.com/</loc>'),
        'la mappa deve contenere la radice del sottodominio');

    /* La scheda per i motori di ricerca deve essere leggibile davvero. */
    const scheda = pagina.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(scheda, 'manca la scheda per i motori di ricerca');
    const datiScheda = JSON.parse(scheda[1]);
    assert.strictEqual(datiScheda['@type'], 'WebApplication', 'la scheda deve essere di tipo WebApplication');
    assert.strictEqual(datiScheda.name, 'Scacchi ZeroUno', 'nome sbagliato nella scheda');
});

/**
 * TEST DEL MENU NUOVO, DEL SOSTEGNO E DELLA CONDIVISIONE
 *
 *   npm test
 *
 * 1 dicembre 2026, richiesta del titolare: «tutti si lamentano che l'app
 * non e' per niente intuitiva: non riescono a condividere il gioco, il
 * menu non si capisce. Devono poter condividere la partita con gli amici
 * o giocare online contro l'AI e contro il resto del mondo. Ad ogni
 * partita, un messaggio chiaro: l'app e' gratuita, aiutateci seguendo i
 * social di ZeroUno Solution, ognuno sceglie il suo. Poi si gioca.»
 *
 * Queste prove tengono ferme le scelte che rendono il gioco semplice:
 * tre risposte grandi alla domanda «Come vuoi giocare?», la frase di fine
 * partita detta a chi ha giocato, la ricerca di una persona nel mondo che
 * funziona davvero, WhatsApp come prima strada per invitare, e i quattro
 * social veri nel foglio del sostegno.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { titoloEsito, tonoEsito, titoloNeutro, vincitoreDaTitolo, MOTIVI } from '../src/game/esito.js';
import { pickRoomToJoin, MATCH_ALIVE_MS, visibleLobbyRooms } from '../src/online/lobby.js';
import { whatsappLink, gameShareMessage } from '../src/online/invite.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');
const pagina = leggi('index.html');
const stile = leggi('src/css/styles.css');

/** Il pezzo di pagina fra due segnaposto. */
function pezzo(da, a) {
    const inizio = pagina.indexOf(da);
    const fine = pagina.indexOf(a, inizio + da.length);
    assert.ok(inizio > 0 && fine > inizio, `segnaposto non trovati: ${da} ... ${a}`);
    return pagina.slice(inizio, fine);
}

/* ------------------------------------------------------------------ */
/* La frase di fine partita                                             */
/* ------------------------------------------------------------------ */

test('esito: a chi gioca si dice «Hai vinto!» o «Hai perso», non il colore', () => {
    assert.equal(titoloEsito({ gameMode: 'ai', playerColor: 'w', vincitore: 'w' }), 'Hai vinto!');
    assert.equal(titoloEsito({ gameMode: 'ai', playerColor: 'w', vincitore: 'b' }), 'Hai perso');
    assert.equal(titoloEsito({ gameMode: 'online', playerColor: 'b', vincitore: 'b' }), 'Hai vinto!');
    assert.equal(titoloEsito({ gameMode: 'online', playerColor: 'b', vincitore: null }), 'Patta');
});

test('esito: in due sullo stesso schermo, e a chi guarda, si dice il colore', () => {
    assert.equal(titoloEsito({ gameMode: 'local', playerColor: 'w', vincitore: 'b' }), 'Vince il Nero');
    assert.equal(titoloEsito({ gameMode: 'online', playerColor: 'w', spectator: true, vincitore: 'w' }), 'Vince il Bianco');
    assert.equal(tonoEsito({ gameMode: 'ai', playerColor: 'w', vincitore: 'b' }), 'perso');
    assert.equal(tonoEsito({ gameMode: 'ai', playerColor: 'w', vincitore: null }), 'pari');
});

test('esito: la frase scritta nella stanza online si rilegge dall\'altra parte', () => {
    for (const vincitore of ['w', 'b', null]) {
        assert.equal(vincitoreDaTitolo(titoloNeutro(vincitore)), vincitore);
    }
    // Le frasi delle versioni di prima, che chi non ha aggiornato scrive ancora
    assert.equal(vincitoreDaTitolo('Vittoria del Nero per Abbandono'), 'b');
    assert.equal(vincitoreDaTitolo('Tempo Scaduto — Vittoria del Bianco'), 'w');
    assert.equal(vincitoreDaTitolo('Partita Patta per Accordo'), null);
    // Quello che non si capisce resta patta: mai una vittoria inventata
    assert.equal(vincitoreDaTitolo('Bianco e Nero, che vittoria'), null);
    assert.equal(vincitoreDaTitolo(42), null);
    assert.ok(Object.values(MOTIVI).every((m) => typeof m === 'string' && m.length <= 80), 'un motivo supera gli 80 caratteri ammessi dalle regole');
});

/* ------------------------------------------------------------------ */
/* Online con il mondo                                                  */
/* ------------------------------------------------------------------ */

const ADESSO = 1_800_000_000_000;
const stanza = (id, uid, eta, extra = {}) => ({
    id, whiteUid: uid, isPrivate: false, createdAt: ADESSO - eta, updatedAt: ADESSO - eta, ...extra
});

test('mondo: si entra nella stanza di chi aspetta da piu\' tempo', () => {
    const sala = [stanza('ZUAAA2', 'anna', 10_000), stanza('ZUBBB2', 'bruno', 40_000)];
    assert.equal(pickRoomToJoin(sala, 'io', ADESSO).id, 'ZUBBB2');
});

test('mondo: mai la propria stanza, mai una privata, mai una abbandonata', () => {
    const sala = [
        stanza('ZUMIA2', 'io', 5_000),
        stanza('ZUPRV2', 'anna', 5_000, { isPrivate: true }),
        stanza('ZUVEC2', 'bruno', MATCH_ALIVE_MS + 5_000)
    ];
    assert.equal(pickRoomToJoin(sala, 'io', ADESSO), null);
});

test('mondo: chi ha l\'orologio indietro non sembra sparito, se lo si e\' visto battere', () => {
    const indietro = stanza('ZUORO2', 'carla', 10 * 60_000); // il suo telefono e' 10 minuti indietro
    assert.equal(pickRoomToJoin([indietro], 'io', ADESSO), null, 'senza segni di vita visti, la stanza sembra vecchia');
    const visto = { ZUORO2: ADESSO - 15_000 };
    assert.equal(pickRoomToJoin([indietro], 'io', ADESSO, { visto }).id, 'ZUORO2');
});

test('mondo: due che cercano insieme si incontrano, perche\' entra chi e\' arrivato dopo', () => {
    const primo = stanza('ZUPRI2', 'anna', 8_000);
    const secondo = stanza('ZUSEC2', 'bruno', 3_000);
    const sala = [primo, secondo];
    // Bruno (arrivato dopo) entra da Anna; Anna resta ad aspettare
    assert.equal(pickRoomToJoin(sala, 'bruno', ADESSO, { myRoom: secondo }).id, 'ZUPRI2');
    assert.equal(pickRoomToJoin(sala, 'anna', ADESSO, { myRoom: primo }), null);
    // Stesso istante: decide il codice, uguale per tutti e due
    const a = stanza('ZUAAA3', 'anna', 5_000);
    const b = stanza('ZUBBB3', 'bruno', 5_000);
    assert.equal(pickRoomToJoin([a, b], 'bruno', ADESSO, { myRoom: b }).id, 'ZUAAA3');
    assert.equal(pickRoomToJoin([a, b], 'anna', ADESSO, { myRoom: a }), null);
});

test('mondo: la sala porta con se\' l\'ultimo segno di vita', () => {
    const [vista] = visibleLobbyRooms([{ id: 'ZUVIT2', status: 'waiting', whiteUid: 'x', whiteName: 'X', createdAt: ADESSO - 9_000, updatedAt: ADESSO - 1_000 }], 'io', ADESSO);
    assert.equal(vista.updatedAt, ADESSO - 1_000);
});

/* ------------------------------------------------------------------ */
/* Il menu                                                              */
/* ------------------------------------------------------------------ */

/*
 * 22 dicembre 2026, il titolare: «voglio [una] barra sotto per il menu degli scacchi, perche' adesso e'
 * troppo noioso e ti stanca. Primo tasto homepage, secondo come vuoi giocare, terzo gioca con
 * l'allenatore e all'interno le regole, quarto info: dove, come e' stato realizzato, da chi».
 */
const BARRA = [['home', 'Home'], ['gioca', 'Gioca'], ['impara', 'Impara'], ['info', 'Info']];

test('barra: quattro tasti, nell\'ordine chiesto, e ognuno apre una pagina che c\'e\'', () => {
    const barra = pezzo('<nav id="barraMenu"', '</nav>');
    const tasti = [...barra.matchAll(/data-vai="([a-z]+)"([^>]*)>[\s\S]*?<span>([^<]+)<\/span><\/button>/g)];
    assert.deepEqual(tasti.map(([, vai, , nome]) => [vai, nome]), BARRA);
    assert.deepEqual(tasti.map(([, , resto]) => resto.includes('aria-current="page"')), [true, false, false, false], 'si parte dalla home');
    assert.match(pagina, /<body data-vista="menu" data-pagina="home">/, 'chi non ha ancora il programma vede gia\' la home');
    const pagine = [...pagina.matchAll(/<div class="zu-menu__pagina[^"]*" data-pagina="([a-z]+)"( hidden)?>/g)];
    assert.deepEqual(pagine.map(([, nome, nascosta]) => [nome, Boolean(nascosta)]), [['home', false], ['gioca', true], ['computer', true], ['amico', true], ['impara', true], ['info', true]]);
    // Ogni pagina ha il suo tasto acceso, e la sua inquadratura
    const schermi = leggi('src/ui/schermi.js');
    const tasto = JSON.parse(schermi.match(/const TASTO = (\{[^}]+\});/)[1].replace(/(\w+):/g, '"$1":').replaceAll('\'', '"'));
    assert.deepEqual(Object.keys(tasto).sort(), pagine.map(([, nome]) => nome).sort());
    assert.deepEqual(JSON.parse(schermi.match(/const BARRA = (\[[^\]]+\]);/)[1].replaceAll('\'', '"')), BARRA.map(([vai]) => vai), 'la luce andrebbe sul tasto sbagliato');
    for (const [, acceso] of Object.entries(tasto)) assert.ok(BARRA.some(([vai]) => vai === acceso), acceso);
    const riprese = leggi('src/tre/avvio.js').match(/const RIPRESA_DI = (\{[^}]+\});/)[1];
    for (const [, nome] of pagine) assert.ok(new RegExp(`\\b${nome}:`).test(riprese), `${nome}: in 3D non sa da dove guardare`);
});

test('barra: c\'e\' solo nel menu, e il pannello le sta sopra', () => {
    assert.match(stile, /body\[data-vista="partita"\] \.zu-barra \{ display: none; \}/, 'mentre si gioca la barra starebbe sui comandi');
    assert.match(stile, /\.zu-barra__luce \{[^}]*translateX\(calc\(var\(--posto, 0\) \* 100%\)\)/, 'la luce non si sposta');
    assert.match(stile, /body\[data-vista="menu"\] #toastContainer \{ bottom: calc\(var\(--barra-cima\) \+ 12px\); \}/, 'gli avvisi finirebbero sotto la barra');
    // Le due fasce, viste nelle foto del 22.12.2026: una copriva «Gioca subito», l'altra finiva sotto il pannello e allungava la pagina
    assert.match(stile, /body\[data-vista="menu"\] \.zu-update-banner \{ top: [^}]*bottom: auto; \}/, '«Ricarica» copre «Gioca subito»');
    assert.match(stile, /body\[data-vista="menu"\]:not\(\[data-pagina="home"\]\) \.zu-installa \{ display: none; \}/, '«Installa» finisce sotto il pannello');
    assert.match(stile, /body\[data-vista="menu"\] \.zu-installa \{\s*position: fixed;/, '«Installa» sposta la pagina');
    assert.match(stile, /body\[data-vista="menu"\]:has\(\.zu-update-banner\) \.zu-installa \{ display: none; \}/, 'sul telefono le due fasce si coprono');
    // I tocchi sulla barra non sono tocchi sulla scacchiera che le sta dietro
    assert.match(leggi('src/ui/input.js'), /if \(!conOcchio\(\) \|\| state\.vista === 'menu' \|\| state\.matchEnded\) return false;/);
});

test('home: un tasto solo, che sia «Gioca subito» o «Riprendi»', () => {
    const home = pezzo('class="zu-menu__pagina zu-home"', 'data-pagina="gioca"');
    assert.equal([...home.matchAll(/<button/g)].length, 2);
    assert.match(home, /id="resumeBtn"[^>]*class="[^"]*\bhidden\b/, '«Riprendi» deve nascere nascosto');
    assert.doesNotMatch(home, /id="quickGameBtn"[^>]*\bhidden\b/);
    const schermi = leggi('src/ui/schermi.js');
    assert.match(schermi, /riprendi\.classList\.toggle\('hidden', !testo\)/);
    assert.match(schermi, /subito\.classList\.toggle\('hidden', Boolean\(testo\)\)/, 'due tasti d\'oro nella stessa pagina');
    // Quello che promette: contro il computer, Facile
    assert.match(home, /Contro il computer, livello Facile/);
    assert.match(leggi('src/main.js'), /subito: \(\) => giocaControIlComputer\(1, 'w'\)/);
});

test('bottoni: ogni veste che il codice da\' a un bottone c\'e\' nel foglio di stile', () => {
    // «Ricarica» e «Non ora», quando esce una versione nuova, erano due tasti grigi: le loro vesti non c'erano piu' (22.12.2026)
    const usate = new Set([pagina, leggi('src/core/update.js'), ...readdirSync(join(radice, 'src/ui')).map((f) => leggi(`src/ui/${f}`))].join('\n').match(/zu-btn--[a-zA-Z]+/g));
    assert.ok(usate.size > 3);
    for (const veste of usate) assert.ok(stile.includes(`.${veste} {`), veste);
});

test('info: chi, dove, come; il nostro sito, i social, e la versione vera', () => {
    const info = pezzo('data-pagina="info"', '</section>');
    for (const cosa of ['<dt>Chi</dt>', '<dt>Dove</dt>', '<dt>Come</dt>', 'ZeroUno Solution', 'href="https://zerounosolution.com/"']) assert.ok(info.includes(cosa), cosa);
    // Chi non gioca non sa che 0–1 si legge ZeroUno. E «Chiasso» senza il verbo sembra l'indirizzo di un ufficio (il Revisore, 22.12.2026)
    assert.match(info, /è il nostro nome: ZeroUno\. Negli scacchi vuol dire che ha vinto il Nero\./);
    assert.match(info, /<dd>Fatto a Chiasso, in Ticino, nel 2026\.<\/dd>/);
    assert.doesNotMatch(info, /in sede|ufficio/i, 'non abbiamo un ufficio');
    for (const social of ['instagram.com/zerounosolution', 'facebook.com/zerounosolution', 'youtube.com/@zerounosolution', 'tiktok.com/@zerounosolution']) assert.ok(info.includes(social), social);
    const versione = leggi('sw.js').match(/CACHE_VERSION = 'v(\d+)'/)[1];
    assert.equal(info.match(/Versione <span>(\d+)<\/span>\./)[1], versione, 'la pagina Info dice una versione che non e\' questa');
});

test('menu: tre risposte grandi alla domanda «Come vuoi giocare?»', () => {
    const principale = pezzo('data-pagina="gioca"', 'data-pagina="computer"');
    assert.match(principale, /Come vuoi giocare\?/);
    for (const nome of ['Contro il computer', 'Con un amico', 'Online con il mondo']) {
        assert.ok(principale.includes(`>${nome}<`), `manca la scelta «${nome}»`);
    }
    assert.equal([...principale.matchAll(/class="zu-scelta[ "]/g)].length, 3);
});

test('menu: contro il computer bastano due tocchi, e il livello avvia la partita', () => {
    const computer = pezzo('data-pagina="computer"', 'data-pagina="amico"');
    assert.equal([...computer.matchAll(/data-livello="[123]"/g)].length, 3, 'i livelli non sono tre');
    for (const livello of ['Facile', 'Medio', 'Difficile']) assert.ok(computer.includes(`<strong>${livello}</strong>`));
    assert.match(computer, /name="aiColor" value="w" checked/, 'di partenza si gioca col Bianco');
});

test('menu: sul telefono il pannello sta sopra la scacchiera e sopra la barra, e un pezzo di scacchiera resta in vista', () => {
    const telefono = stile.slice(stile.indexOf('@media (max-width: 899.98px)'));
    const regola = telefono.slice(telefono.indexOf('body[data-vista="menu"] .zu-menu {'), telefono.indexOf('}', telefono.indexOf('body[data-vista="menu"] .zu-menu {')));
    assert.match(regola, /position: fixed/, 'il menu del telefono non sta piu sopra la scacchiera');
    assert.match(regola, /bottom: calc\(var\(--barra-cima\) \+ 10px\)/);
    assert.match(regola, /max-height: calc\(100dvh - var\(--testata\) - var\(--barra-cima\) - 120px\)/);
});

test('menu: un pannello che continua sotto lo dice, e sugli schermi bassi sale', () => {
    // A 360×640 «Tutte le regole degli scacchi» e i tre livelli restavano sotto un taglio netto, e sul telefono la barra di scorrimento non si vede
    assert.match(stile, /\.zu-menu\[data-sotto="1"\]::after \{ opacity: 1; \}/);
    assert.match(stile, /\(max-height: 700px\) \{\s*body\[data-vista="menu"\]:not\(\[data-pagina="home"\]\) \.zu-menu \{ max-height: calc\(100dvh - var\(--testata\) - var\(--barra-cima\) - 64px\); \}/);
    const schermi = leggi('src/ui/schermi.js');
    assert.match(schermi, /menu\.dataset\.sotto = menu\.scrollTop \+ menu\.clientHeight < menu\.scrollHeight - 8 \? '1' : '';/);
    assert.match(schermi, /if \(menu\) segnaIlSeguito\(menu\);/);
});

test('home senza 3D: la scacchiera piatta non passa sotto «Tocca a te.»', () => {
    const regole = [...stile.matchAll(/html:not\(\[data-tre="1"\]\) body\[data-vista="menu"\] \.zu-tavolo \{[^}]*max-width/g)];
    assert.equal(regole.length, 2, 'una per il telefono in piedi e una di lato');
});

test('con un amico: prima l\'invito, poi il tempo, poi i due bottoni che fanno gia\' partire', () => {
    const amico = pezzo('data-pagina="amico"', 'data-pagina="impara"');
    const posti = ['id="createPrivateRoomBtn"', 'id="stessoTelefonoTitolo"', 'id="localTimeControlSelect"', 'id="startFacciaMatchBtn"', 'id="startLocalMatchBtn"'].map((id) => amico.indexOf(id));
    assert.ok(posti.every((p) => p > 0), posti.join(' '));
    assert.deepEqual(posti, [...posti].sort((a, b) => a - b), 'chi tocca «Seduti vicini» parte senza aver visto il tempo');
});

test('menu: nel menu la scacchiera e\' ferma', () => {
    const utils = leggi('src/core/utils.js');
    assert.match(utils, /if \(state\.vista === 'menu'\) return false;/, 'nel menu si potrebbero muovere i pezzi');
});

/* ------------------------------------------------------------------ */
/* Il sostegno                                                          */
/* ------------------------------------------------------------------ */

const SOCIAL_UFFICIALI = [
    'https://www.instagram.com/zerounosolution/',
    'https://www.facebook.com/zerounosolution',
    'https://www.youtube.com/@zerounosolution?sub_confirmation=1',
    'https://www.tiktok.com/@zerounosolution'
];

test('sostegno: il foglio dice che il gioco e\' gratis e chiede un gesto semplice', () => {
    const foglio = pezzo('id="supportSheet"', 'id="shareSheet"');
    assert.match(foglio, /Scacchi ZeroUno è gratis/);
    assert.match(foglio, /segui ZeroUno Solution sul social che preferisci/);
    assert.match(foglio, /role="dialog" aria-modal="true"/);
    assert.match(foglio, /id="supportPlayBtn"/, 'manca il bottone per andare avanti');
});

test('sostegno: i quattro social sono quelli del sito, e si aprono in una scheda nuova', () => {
    const foglio = pezzo('id="supportSheet"', 'id="shareSheet"');
    const link = [...foglio.matchAll(/<a class="zu-social[^"]*"[^>]*href="([^"]+)"[^>]*>/g)];
    assert.deepEqual(link.map((m) => m[1]), SOCIAL_UFFICIALI);
    for (const [tag] of link) {
        assert.match(tag, /target="_blank"/, 'un social apre al posto della partita');
        assert.match(tag, /rel="noopener"/);
    }
    // X e' stato tolto dal titolare il 28.10.2026
    assert.ok(!/x\.com|twitter\.com/i.test(pagina), 'e tornato X');
});

test('sostegno: compare a ogni partita, e il computer aspetta che si chiuda', () => {
    const main = leggi('src/main.js');
    const computer = main.slice(main.indexOf('function giocaControIlComputer'), main.indexOf('function giocaInDue'));
    assert.match(computer, /startNewAiGame\(\{ aspetta: true\b/, 'il computer muove prima che si chiuda il foglio');
    assert.match(computer, /siComincia\(\(\) => faiMuovereIlComputerSeTocca\(\)\)/);
    // Il foglio, poi il cartello dello sponsor, poi si comincia (tests/sponsor.test.mjs)
    assert.match(main, /function siComincia\(poi = null\) \{\n\s+chiediSostegno\(\{ poi: \(\) => mostraSponsor\(\{ poi \}\) \}\);\n\}/);
    const inDue = main.slice(main.indexOf('function giocaInDue'), main.indexOf('async function giocaConIlMondo'));
    assert.match(inDue, /siComincia\(\)/, 'in due il foglio non compare');
    const mondo = main.slice(main.indexOf('async function giocaConIlMondo'), main.indexOf('async function invitaUnAmico'));
    assert.match(mondo, /chiediSostegno\(/, 'nella ricerca nel mondo il foglio non compare');
    // Chi arriva da un invito lo vede prima di entrare
    assert.match(main, /setAlInvito\(\(entra\) => \{\s*chiudiFogli\(\);\s*chiediSostegno\(/);
});

/* ------------------------------------------------------------------ */
/* Condividere                                                          */
/* ------------------------------------------------------------------ */

test('condividi: il link di WhatsApp porta il messaggio gia\' scritto', () => {
    const link = whatsappLink(gameShareMessage('https://esempio.test/'));
    assert.ok(link.startsWith('https://wa.me/?text='));
    assert.equal(decodeURIComponent(link.slice('https://wa.me/?text='.length)), gameShareMessage('https://esempio.test/'));
    assert.equal(whatsappLink('a & b?'), 'https://wa.me/?text=a%20%26%20b%3F');
});

test('condividi: «Condividi» sta in alto in ogni schermata, e propone prima una partita', () => {
    const testa = pagina.slice(pagina.indexOf('<header'), pagina.indexOf('</header>'));
    assert.match(testa, /id="shareAppBtn"/, 'il tasto Condividi non e in alto');
    assert.ok(!/id="shareAppBtn"[^>]*zu-solo-partita/.test(testa), 'Condividi deve esserci anche nel menu');
    const foglio = pezzo('id="shareSheet"', 'id="gameOverModal"');
    assert.ok(foglio.indexOf('id="shareInviteMatchBtn"') < foglio.indexOf('id="shareWhatsappLink"'), 'prima la partita con un amico, poi l indirizzo');
});

test('condividi: nell\'invito WhatsApp viene per primo', () => {
    const invito = pezzo('class="zu-attesa__azioni zu-solo-invito"', '</div>');
    assert.ok(invito.indexOf('id="inviteWhatsappLink"') < invito.indexOf('id="shareInviteBtn"'));
    assert.match(invito, /target="_blank"/);
});

/* ------------------------------------------------------------------ */
/* Piccole cose che confondevano                                        */
/* ------------------------------------------------------------------ */

test('versione: alla prima visita non compare «Nuova versione disponibile»', () => {
    const update = leggi('src/core/update.js');
    assert.match(update, /const controllataAllApertura = /, 'manca il ricordo di com era la pagina all apertura');
    assert.match(update, /nuovo\.state === 'activated' && controllataAllApertura/, 'la fascia compare anche a chi entra per la prima volta');
});

test('comandi: online niente «Annulla mossa» e niente «Nuova partita» a meta\'', () => {
    const comandi = leggi('src/ui/comandi.js');
    assert.match(comandi, /mostra\('undoMoveBtn', !online\)/);
    assert.match(comandi, /mostra\('newGameQuickBtn', !online\)/);
});

test('uscire: da una partita con una persona si esce solo dopo averlo chiesto', () => {
    const main = leggi('src/main.js');
    const menu = main.slice(main.indexOf('function tornaAlMenu'), main.indexOf('function isWatchingOnly'));
    assert.match(menu, /partitaOnlineInCorso\(\)/);
    assert.match(menu, /apriFoglio\('leaveSheet'/);
    assert.match(pagina, /id="leaveSheet"[\s\S]{0,200}role="alertdialog"/);
});

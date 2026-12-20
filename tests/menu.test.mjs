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
import { readFileSync } from 'node:fs';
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

test('menu: tre risposte grandi alla domanda «Come vuoi giocare?»', () => {
    const principale = pezzo('data-pagina="principale"', 'data-pagina="computer"');
    assert.match(principale, /Come vuoi giocare\?/);
    for (const nome of ['Contro il computer', 'Con un amico', 'Online con il mondo']) {
        assert.ok(principale.includes(`>${nome}<`), `manca la scelta «${nome}»`);
    }
    // Tre scelte piu' «Riprendi», che compare solo se c'e' una partita a meta'
    assert.equal([...principale.matchAll(/class="zu-scelta[ "]/g)].length, 4);
    assert.match(principale, /id="resumeBtn"[^>]*class="[^"]*\bhidden\b/, '«Riprendi» deve nascere nascosto');
});

test('menu: contro il computer bastano due tocchi, e il livello avvia la partita', () => {
    const computer = pezzo('data-pagina="computer"', 'data-pagina="amico"');
    assert.equal([...computer.matchAll(/data-livello="[123]"/g)].length, 3, 'i livelli non sono tre');
    for (const livello of ['Facile', 'Medio', 'Difficile']) assert.ok(computer.includes(`<strong>${livello}</strong>`));
    assert.match(computer, /name="aiColor" value="w" checked/, 'di partenza si gioca col Bianco');
});

test('menu: sul telefono il menu e\' un foglio sopra la scacchiera, non sotto', () => {
    const telefono = stile.slice(stile.indexOf('@media (max-width: 899.98px)'));
    const regola = telefono.slice(telefono.indexOf('body[data-vista="menu"] .zu-menu {'), telefono.indexOf('}', telefono.indexOf('body[data-vista="menu"] .zu-menu {')));
    assert.match(regola, /position: fixed/, 'il menu del telefono non sta piu sopra la scacchiera');
    assert.match(regola, /bottom: 0/);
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
    assert.match(computer, /chiediSostegno\(\{ poi: \(\) => faiMuovereIlComputerSeTocca\(\) \}\)/);
    const inDue = main.slice(main.indexOf('function giocaInDue'), main.indexOf('async function giocaConIlMondo'));
    assert.match(inDue, /chiediSostegno\(\)/, 'in due il foglio non compare');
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

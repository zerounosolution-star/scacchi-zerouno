/**
 * TEST DEL GIOCO IN DUE
 *
 *   npm test
 *
 * Dal 20 novembre 2026 giocare con una persona che si conosce sta tutto
 * in una linguetta: sullo stesso schermo (con la scacchiera che si gira
 * da sola verso chi deve muovere) oppure a distanza con un link. Queste
 * prove tengono ferme le tre cose che lo rendono semplice: la rotazione
 * automatica, l'invito, e la pagina che non rimette in mezzo quello che
 * e' stato tolto.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { orientationForLocalTurn } from '../src/game/autoflip.js';
import { inviteLink, inviteMessage, INVITE_TEXT } from '../src/online/invite.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');
const pagina = leggi('index.html');

/** Il pezzo di pagina fra due segnaposto: una linguetta, il riquadro d'attesa, il piede. */
function pezzo(da, a) {
    const inizio = pagina.indexOf(da);
    const fine = pagina.indexOf(a, inizio + da.length);
    assert.ok(inizio > 0 && fine > inizio, `segnaposto non trovati: ${da} ... ${a}`);
    return pagina.slice(inizio, fine);
}

/* ------------------------------------------------------------------ */
/* La scacchiera che si gira da sola                                    */
/* ------------------------------------------------------------------ */

const inDue = { gameMode: 'local', autoFlip: true, matchEnded: false };

test('in due: la scacchiera guarda chi deve muovere', () => {
    assert.equal(orientationForLocalTurn({ ...inDue, turn: 'w' }), 'w');
    assert.equal(orientationForLocalTurn({ ...inDue, turn: 'b' }), 'b');
});

test('in due: con la spunta spenta la scacchiera resta ferma', () => {
    assert.equal(orientationForLocalTurn({ ...inDue, autoFlip: false, turn: 'b' }), null);
});

test('in due: contro l\'AI e online la scacchiera non si gira mai da sola', () => {
    for (const gameMode of ['ai', 'world-challenger', 'online']) {
        assert.equal(orientationForLocalTurn({ ...inDue, gameMode, turn: 'b' }), null, gameMode);
    }
});

test('in due: a partita finita resta dal lato di chi ha chiuso', () => {
    assert.equal(orientationForLocalTurn({ ...inDue, matchEnded: true, turn: 'b' }), null);
});

test('in due: non si gira sotto il dito di chi sta gia\' muovendo', () => {
    assert.equal(orientationForLocalTurn({ ...inDue, turn: 'b', busy: true }), null);
});

test('in due: un turno che non esiste non gira niente', () => {
    assert.equal(orientationForLocalTurn({ ...inDue, turn: undefined }), null);
    assert.equal(orientationForLocalTurn({ ...inDue, turn: 'x' }), null);
});

test('in due: la mossa mette in coda la rotazione, e l\'annulla la rimette a posto', () => {
    /*
     * Se una di queste due chiamate sparisce, la partita in due torna
     * com'era prima: «Ruota» a mano a ogni mossa.
     */
    const mossa = leggi('src/ui/input.js');
    const salva = mossa.indexOf('saveMatch();');
    const gira = mossa.indexOf('scheduleLocalAutoFlip();');
    assert.ok(salva > 0 && gira > salva, 'dopo la mossa la rotazione va messa in coda, dopo il salvataggio');

    const avvio = leggi('src/main.js');
    const annulla = avvio.slice(avvio.indexOf("su('undoMoveBtn'"), avvio.indexOf("su('drawGameBtn'"));
    assert.ok(annulla.includes('alignLocalBoardNow();'), 'dopo «Annulla» la scacchiera deve tornare da chi muove');
});

/* ------------------------------------------------------------------ */
/* L'invito a distanza                                                  */
/* ------------------------------------------------------------------ */

const SITO = 'https://esempio.test/scacchi/';

test('invito: il link porta dentro la stanza', () => {
    assert.equal(inviteLink(SITO, 'ZUAB12'), 'https://esempio.test/scacchi/?stanza=ZUAB12');
    // Scritto in minuscolo o con spazi attorno, e' lo stesso codice
    assert.equal(inviteLink(SITO, '  zuab12 '), 'https://esempio.test/scacchi/?stanza=ZUAB12');
});

test('invito: senza un codice vero non nasce nessun link', () => {
    // «------» e' quello che la pagina mostra finche' la stanza non esiste
    for (const finto of ['------', '', null, undefined, 'AB', 'TROPPOLUNGO1', 'ZU<b>1', 'ZU 12 3']) {
        assert.equal(inviteLink(SITO, finto), null, String(finto));
    }
});

test('invito: il messaggio e\' la frase piu\' il link, e niente altro', () => {
    const link = inviteLink(SITO, 'ZUAB12');
    assert.equal(inviteMessage(link), `${INVITE_TEXT} ${link}`);
    assert.ok(INVITE_TEXT.endsWith(':'), 'la frase introduce il link');
});

/* ------------------------------------------------------------------ */
/* La pagina: una linguetta per giocare in due                          */
/* ------------------------------------------------------------------ */

const paginaAmico = pezzo('data-pagina="amico"', '<!-- ================= LA PARTITA');
const attesa = pezzo('id="matchmakingOverlay"', '<!-- Chi siede in basso -->');

test('pagina: giocare con un amico sta tutto in una pagina del menu', () => {
    for (const id of ['startFacciaMatchBtn', 'startLocalMatchBtn', 'localTimeControlSelect',
        'createPrivateRoomBtn', 'joinRoomCodeInput', 'joinRoomByCodeBtn']) {
        assert.ok(paginaAmico.includes(`id="${id}"`), `${id} deve stare nella pagina «Con un amico»`);
    }
    // L'invito con un link viene prima: e' la strada che si cercava e non si trovava
    assert.ok(paginaAmico.indexOf('id="createPrivateRoomBtn"') < paginaAmico.indexOf('id="startFacciaMatchBtn"'));
});

test('pagina: sullo stesso telefono due modi, e prima quello di fronte (4.12.2026)', () => {
    /*
     * «Se si gioca in due sarebbe molto piu' pratico e comodo poterlo fare
     * uno di fronte all'altro senza dover girare il telefono» (il titolare).
     * La spunta «Gira la scacchiera a ogni mossa» e' diventata due bottoni.
     */
    assert.ok(!paginaAmico.includes('localAutoFlipToggle'), 'e tornata la spunta');
    const faccia = paginaAmico.indexOf('id="startFacciaMatchBtn"');
    const vicini = paginaAmico.indexOf('id="startLocalMatchBtn"');
    assert.ok(faccia > 0 && faccia < vicini, 'prima «Uno di fronte all altro», poi «Seduti vicini»');
    assert.match(paginaAmico.slice(faccia, vicini), />Uno di fronte all'altro</);
    assert.match(paginaAmico.slice(vicini), />Seduti vicini</);
    const avvio = leggi('src/main.js');
    assert.match(avvio, /su\('startFacciaMatchBtn', \(\) => giocaInDue\(true\)\)/);
    assert.match(avvio, /su\('startLocalMatchBtn', \(\) => giocaInDue\(false\)\)/);
});

test('pagina: chi aspetta l\'amico ha una cosa sola da fare, mandargli il link', () => {
    const inizio = attesa.indexOf('zu-attesa__azioni zu-solo-invito');
    const invito = attesa.slice(inizio, attesa.indexOf('<p class="zu-attesa__codice', inizio));
    assert.match(invito, /id="inviteWhatsappLink"/, 'manca WhatsApp');
    assert.match(invito, /id="shareInviteBtn"/, 'manca la seconda strada (altre app)');
    /*
     * Dal 9.12.2026 non solo WhatsApp (il titolare: «uno che usa altre app
     * non riesce invitare»). Dove il telefono non ha il suo foglio di
     * condivisione, al posto di «Altre app» compare una riga con le altre
     * strade. Mai tutte e due: in vista restano WhatsApp e una seconda
     * strada (chi decide quale: tests/invito.test.mjs).
     */
    const riga = invito.slice(invito.indexOf('id="inviteAltreStrade"'), invito.indexOf('</div>', invito.indexOf('id="inviteAltreStrade"')));
    assert.match(invito, /id="inviteAltreStrade" class="zu-attesa__strade hidden"/, 'la riga delle altre strade nasce chiusa');
    assert.equal([...riga.matchAll(/<(a|button)\b/g)].length, 4, 'nella riga: copia, Telegram, SMS, email');
    assert.equal([...invito.matchAll(/<(a|button)\b/g)].length, 6, 'nell invito: WhatsApp, Altre app e la riga, niente altro');
    assert.ok(attesa.includes('id="waitingRoomCodeDisplay"'), 'il codice resta leggibile per chi lo detta a voce');
    assert.ok(attesa.includes('id="cancelMatchmakingBtn"'));
});

test('pagina: tolto quello che non serviva a nessuno', () => {
    for (const id of ['userIdDisplay', 'copyUserIdBtn', 'copyWaitingCodeBtn', 'instantWorldOpponentBtn',
        'tabPanelAi', 'tabPanelLocal', 'tabPanelOnline', 'openRoomsList', 'promoOverlay', 'collapseSalaBtn', 'openVideoPreviewBtn']) {
        assert.ok(!pagina.includes(`id="${id}"`), `${id} e' tornato nella pagina`);
    }
});

test('pagina: sul telefono la mossa scritta non occupa una riga', () => {
    const stile = leggi('src/css/styles.css');
    assert.match(pagina, /<div class="zu-mossa-scritta">[\s\S]{0,400}id="notationMoveInput"/, 'il campo non sta nel suo contenitore');
    assert.match(stile, /\.zu-mossa-scritta \{ display: none;/, 'sul telefono il campo si vede');
    const largo = stile.slice(stile.indexOf('@media (min-width: 900px)'));
    assert.match(largo, /\.zu-mossa-scritta \{ display: block; \}/, 'sul computer il campo non compare');
});

/* ------------------------------------------------------------------ */
/* Il codice non cerca pezzi di pagina che non esistono                 */
/* ------------------------------------------------------------------ */

/** Tutti i file .js sotto una cartella. */
function moduli(cartella) {
    const trovati = [];
    for (const nome of readdirSync(join(radice, cartella))) {
        const relativo = `${cartella}/${nome}`;
        if (statSync(join(radice, relativo)).isDirectory()) trovati.push(...moduli(relativo));
        else if (nome.endsWith('.js')) trovati.push(relativo);
    }
    return trovati;
}

test('pagina: ogni elemento che il codice va a prendere esiste davvero', () => {
    /*
     * Un getElementById su un pezzo tolto dalla pagina da' null, e il
     * primo .addEventListener ferma tutto l'avvio: il gioco resta una
     * scacchiera muta. Chi toglie un bottone dalla pagina deve togliere
     * anche chi lo cerca.
     */
    // Nati dal codice, non scritti nella pagina
    const CREATI_DAL_CODICE = new Set(['updateBanner']);

    const nellaPagina = new Set([...pagina.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    const orfani = [];
    let cercati = 0;

    for (const file of moduli('src')) {
        for (const [, id] of leggi(file).matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)) {
            cercati++;
            if (!nellaPagina.has(id) && !CREATI_DAL_CODICE.has(id)) orfani.push(`${file}: ${id}`);
        }
    }

    assert.ok(cercati > 60, `pochi getElementById trovati (${cercati}): il test non sta guardando niente`);
    assert.deepEqual(orfani, [], `elementi cercati ma assenti nella pagina:\n${orfani.join('\n')}`);
});

/* ------------------------------------------------------------------ */
/* I disegni dei pezzi hanno un autore                                  */
/* ------------------------------------------------------------------ */

test('crediti: la pagina nomina l\'autore dei pezzi e la sua licenza', () => {
    /*
     * I 12 pezzi sono i disegni di Cburnett su Wikimedia Commons, con i
     * colori cambiati. La licenza CC BY-SA 3.0 chiede autore, licenza e
     * modifiche dichiarate: senza questa riga il gioco la viola.
     */
    // In partita col telefono sta nel piede; nel menu, dal 22.12.2026, nella pagina Info
    for (const [dove, testo] of [['il piede', pezzo('<footer', '</footer>')], ['la pagina Info', pezzo('data-pagina="info"', '</section>')]]) {
        assert.match(testo, /Cburnett/, dove);
        assert.match(testo, /Wikimedia Commons/, dove);
        assert.match(testo, /CC BY-SA 3\.0/, dove);
        assert.match(testo, /href="https:\/\/creativecommons\.org\/licenses\/by-sa\/3\.0\//, `${dove}: serve il collegamento alla licenza`);
        assert.match(testo, /adattati/, `${dove}: le modifiche vanno dichiarate`);
    }
    assert.ok(!/pezzi originali/i.test(pagina), 'la pagina non puo\' dire che i pezzi sono originali');
});

test('crediti: anche il README dice di chi sono i pezzi', () => {
    const readme = leggi('README.md');
    assert.match(readme, /Cburnett/);
    assert.ok(!/grafica dei\s+pezzi sono originali/i.test(readme), 'il README dice ancora che i pezzi sono originali');
});

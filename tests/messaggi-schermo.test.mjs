/**
 * TEST DEI MESSAGGI SULLO SCHERMO (19.12.2026)
 *
 *   npm test
 *
 * Si prova src/ui/messaggi.js con una pagina finta, fatta con gli elementi
 * veri di index.html, e con una posta finta: e' la prova che muove le due
 * cassette. Come viaggiano i messaggi lo prova tests/messaggi.test.mjs; il
 * filo fra le due parti, con il vero modulo online, e' in fondo a questo file.
 */

import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { montaPagina } from './aiuti/pagina-finta.mjs';
import { FRASI, FRASI_DEL_MOMENTO, FRASI_DEL_TURNO, EMOJI, creaConversazione } from '../src/online/messaggi.js';
import { RISPOSTE, LEGGE_MS, RISPONDE_MS, postaDelComputer } from '../src/game/risposte.js';
import { chess, state } from '../src/core/state.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');

/* ------------------------------------------------------------------ */
/* Il tempo e i suoni, finti                                            */
/* ------------------------------------------------------------------ */

let ora = 0;
let sveglie = [];
globalThis.setTimeout = (fn, ms = 0) => { const s = { quando: ora + ms, fn }; sveglie.push(s); return s; };
globalThis.clearTimeout = (s) => { sveglie = sveglie.filter((x) => x !== s); };
Object.defineProperty(performance, 'now', { value: () => ora, configurable: true });
const respira = () => new Promise((fatto) => setImmediate(fatto));

async function passano(ms) {
    const fine = ora + ms;
    await respira();
    for (;;) {
        const prossima = sveglie.filter((s) => s.quando <= fine).sort((a, b) => a.quando - b.quando)[0];
        if (!prossima) break;
        sveglie = sveglie.filter((s) => s !== prossima);
        ora = Math.max(ora, prossima.quando);
        prossima.fn();
        await respira();
    }
    ora = fine;
}

/** Ogni colpo del suono «messaggio» sono due note: qui si contano i colpi. */
let colpi = 0;
globalThis.Tone = {
    context: { state: 'running' }, now: () => 0,
    MembraneSynth: class { constructor() { this.volume = {}; } toDestination() { return this; } triggerAttackRelease(nota) { if (nota === 'A4') colpi += 0.5; } }
};

/* ------------------------------------------------------------------ */
/* Una pagina, un tavolo                                                */
/* ------------------------------------------------------------------ */

const DENTRO = { messaggi: ['messaggiElenco', 'messaggiNota', 'messaggiChiudi', 'messaggiFrasi'], messaggiBtn: ['messaggiBtnTesto', 'messaggiNuovi'], messaggioArrivato: ['messaggioArrivatoTesto'], gameOverModal: ['modalOutcomeTitle', 'modalMessaggio', 'modalPlayAgainBtn', 'modalMenuBtn', 'challengeFriendBtn', 'modalScriviBtn'] };

let pagina;
let schermo;
let giro = 0;
const el = (id) => pagina.elementi.get(id);
const visibile = (id) => !el(id).classList.contains('hidden');
const stato = () => pagina.corpo.dataset.messaggi || '';
const righe = () => el('messaggiElenco').children.map((r) => r.children.map((f) => f.textContent).join('|'));
const avvisi = () => el('toastContainer').children.map((a) => a.textContent);

/** La partita e' alla mossa numero tot. */
const allaMossa = (n) => chess.load(`rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 ${n}`);

/** Una pagina nuova con il modulo appena partito, all'inizio di una partita: ogni prova comincia da capo. */
async function apri(come = {}) {
    allaMossa(1);
    state.matchEnded = false;
    state.playerColor = 'w';
    pagina = montaPagina({ dentro: DENTRO, ...come });
    if (come.spenti) pagina.memoria.set('zerouno_messaggi', 'spenti');
    schermo = await import(`../src/ui/messaggi.js?giro=${++giro}`);
    schermo.setupMessaggi();
}

/**
 * Ci si siede con qualcuno. Torna le leve: quello che succede dalla sua parte.
 * L'altro prende i messaggi da solo, finche' non gli si dice di no.
 */
async function siede({ nome = 'Luca', riceve = true } = {}) {
    const privata = true;
    const lui = { n: 0, miei: [], chiusa: 0, prende: true, guasto: false };
    let dallaMia = () => {};
    let dallaSua = () => {};
    const vuota = (n) => ({ da: 'io', privata, n });
    const posta = {
        ascoltaMia: (fn) => { dallaMia = fn; return () => { dallaMia = () => {}; }; },
        ascoltaSua: (fn) => { dallaSua = fn; return () => { dallaSua = () => {}; }; },
        apri: async () => { dallaMia({ da: 'lui', privata, n: 0 }); },
        prendi: async () => {},
        metti: async (n, messaggio) => {
            if (lui.guasto) throw new Error('permission-denied');
            lui.miei.push(messaggio);
            lui.suoN = n;
            dallaSua({ ...vuota(n), ...messaggio });
            if (lui.prende) setTimeout(() => dallaSua(vuota(n)), 40);
        },
        riprendi: async () => {},
        chiudi: async () => { lui.chiusa++; }
    };
    schermo.apriMessaggi({ nome, posta });
    /** Il messaggio e' appena arrivato: da quel momento non e' ancora passato niente. */
    const manda = (frase) => { dallaMia({ da: 'lui', privata, n: ++lui.n, frase }); dallaMia({ da: 'lui', privata, n: lui.n }); };
    Object.assign(lui, {
        manda,
        scrive: async (codice) => { assert.ok(FRASI[codice], codice); manda(codice); await passano(1001); },
        esce: () => dallaSua(null),
        apre: () => dallaSua(vuota(0))
    });
    dallaMia(null);
    dallaSua(riceve ? vuota(0) : null);
    await respira();
    return lui;
}

const tocca = (id, tipo = 'click') => el(id).succede(tipo);
/** Un dito, o il mouse: il suo clic ha un colpo. Quello fatto con un tasto no (`detail` e' zero). */
const dito = (pezzo) => pezzo.succede('click', { detail: 1 });
/** I bottoni stanno in tre file: gli emoji, le frasi del momento, quelle di chi deve muovere. Qui prima le frasi, poi gli emoji. */
const bottoni = () => { const [emoji, momento, turno] = el('messaggiFrasi').children; return [momento, turno, emoji].flatMap((fila) => fila.children); };
const frase = (quale) => bottoni()[quale];
const scritte = () => bottoni().map((f) => f.textContent);
/** Tocca la frase con quel codice: ci deve essere, adesso. */
async function manda(codice) { const quale = scritte().indexOf(FRASI[codice]); assert.ok(quale >= 0, `«${FRASI[codice]}» adesso non c'e'`); frase(quale).succede('click'); await passano(100); }
/** Muove uno dei due, e la pagina lo sa. */
const muove = (da, a) => { assert.ok(chess.move({ from: da, to: a }), da + a); schermo.seguiLaPartita(); };
/** Come fa concludiPartita: prima lo dice a tutti, poi apre il foglio dell'esito. */
const finita = () => { state.matchEnded = true; pagina.finestra.succede('zu:partita-finita'); el('gameOverModal').classList.remove('hidden'); };

beforeEach(() => { sveglie = []; colpi = 0; ora += 60_000; });

/* ------------------------------------------------------------------ */
/* Quando si vedono                                                     */
/* ------------------------------------------------------------------ */

test('schermo messaggi: fuori da una partita non c\'e\' niente', async () => {
    await apri();
    assert.equal(stato(), '');
    assert.equal(visibile('modalScriviBtn'), false, '«Saluta» alla fine di una partita contro il computer');
    schermo.chiudiMessaggi();
    tocca('messaggiBtn');
    assert.equal(stato(), '');
});

test('schermo messaggi: il bottone compare solo quando l\'altro puo\' ricevere', async () => {
    await apri();
    // «hidden» serve a chi ha la pagina nuova e il foglio di stile di prima: senza, vedrebbe un riquadro nudo
    const nascosti = () => [el('messaggi').hidden, el('messaggiBtn').hidden];
    assert.deepEqual(nascosti(), [true, true]);
    const lui = await siede({ riceve: false });
    assert.equal(stato(), '', 'con un amico che ha la versione di prima non si promette niente');
    assert.deepEqual(nascosti(), [true, true]);
    lui.apre();
    assert.equal(stato(), 'si');
    assert.deepEqual(nascosti(), [false, false]);
    assert.equal(el('messaggiTitolo').textContent, 'Messaggi con Luca');
    lui.esce();
    assert.equal(stato(), '', 'uscito senza che ci si sia scritti: non resta niente da guardare');
    assert.deepEqual(nascosti(), [true, true]);
});

test('schermo messaggi: a partita finita si saluta l\'altro per nome, se ne ha scelto uno', async () => {
    for (const [nome, scritta] of [['Luca', 'Saluta Luca'], ['Giocatore_AB12', 'Saluta l\'avversario']]) {
        await apri();
        await siede({ nome });
        finita();
        assert.deepEqual([visibile('modalScriviBtn'), el('modalScriviBtn').getAttribute('aria-label'), visibile('challengeFriendBtn')], [true, scritta, false]);
    }
});

test('schermo messaggi: un nome scelto dalla macchina non si legge', async () => {
    for (const nome of ['Giocatore_UTEN', 'Giocatore', '']) {
        await apri();
        await siede({ nome });
        assert.equal(el('messaggiTitolo').textContent, 'Messaggi con l\'avversario', nome);
    }
});

test('schermo messaggi: solo frasi pronte, quelle del momento', async () => {
    // Tocca sempre al Bianco, cioe' a chi guarda: la seconda fila e' la sua. Finita la partita non tocca a nessuno
    const attese = (quando) => [...FRASI_DEL_MOMENTO[quando], ...(quando === 'fine' ? [] : FRASI_DEL_TURNO.mio), ...Object.keys(EMOJI)].map((c) => FRASI[c]);
    await apri();
    const lui = await siede();
    assert.deepEqual(scritte(), attese('inizio'));
    assert.equal(el('messaggiNota').textContent, 'Scegli una frase: parte subito.');
    await manda('ciao');
    assert.deepEqual([lui.miei, righe()], [[{ frase: 'ciao' }], ['Tu: |Ciao!|']], 'viaggia il codice, non le parole');
    // Va avanti la partita, e le frasi con lei
    allaMossa(4);
    schermo.seguiLaPartita();
    assert.deepEqual(scritte(), attese('partita'));
    const bottone = frase(0);
    allaMossa(20);
    schermo.seguiLaPartita();
    assert.equal(frase(0), bottone, 'rifatti senza motivo: chi li sta usando coi tasti perde il posto');
    finita();
    assert.deepEqual(scritte(), attese('fine'));
    // La partita dopo ricomincia dai saluti, e chi rientra a meta' trova le frasi di meta'
    allaMossa(1);
    state.matchEnded = false;
    await siede({ nome: 'Sara' });
    assert.deepEqual(scritte(), attese('inizio'));
    await apri();
    allaMossa(12);
    await siede();
    assert.deepEqual(scritte(), attese('partita'));
});

test('schermo messaggi: «Fai la mossa!» c\'e\' quando tocca all\'altro, e «Sto pensando» quando tocca a me', async () => {
    const [mie, sue] = [FRASI_DEL_TURNO.mio, FRASI_DEL_TURNO.suo].map((codici) => codici.map((c) => FRASI[c]));
    const delTurno = () => el('messaggiFrasi').children[2].children.map((f) => f.textContent);
    assert.ok(sue.includes('Fai la mossa!'));
    for (const colore of ['w', 'b']) {
        chess.reset();
        await apri();
        state.playerColor = colore;
        const lui = await siede();
        await passano(1000);
        assert.deepEqual(delTurno(), colore === 'w' ? mie : sue, colore);
        const [saluto, pollice] = [frase(0), bottoni().at(-6)];
        saluto.focus();
        muove('e2', 'e4');
        assert.deepEqual(delTurno(), colore === 'w' ? sue : mie, colore);
        // Le altre due file non si toccano: chi ci sta sopra, col dito o coi tasti, resta dov'e'
        assert.deepEqual([frase(0) === saluto, bottoni().at(-6) === pollice, pagina.documento.activeElement === saluto], [true, true, true]);
        dito(bottoni()[3]);
        assert.deepEqual(lui.miei, [], 'e\' appena comparsa sotto il dito: non l\'ha scelta nessuno');
        dito(pollice);
        await passano(100);
        assert.deepEqual(lui.miei, [{ frase: 'pollice' }], 'gli emoji non si sono mossi: si fermano per niente');
        await passano(500);
        dito(bottoni()[3]);
        await passano(100);
        assert.deepEqual(lui.miei.at(-1), { frase: colore === 'w' ? 'failamossa' : 'cipenso' });
        chess.reset();
    }
});

test('schermo messaggi: un emoji si vede grande, e chi non vede lo schermo ne sente il nome', async () => {
    await apri();
    const lui = await siede();
    for (const [codice, nome] of Object.entries(EMOJI)) {
        const bottone = bottoni().find((b) => b.dataset.frase === codice);
        assert.deepEqual([bottone.textContent, bottone.getAttribute('aria-label'), bottone.dataset.emoji], [FRASI[codice], nome, '1']);
    }
    assert.deepEqual([frase(0).getAttribute('aria-label'), frase(0).dataset.emoji], [null, undefined], 'una frase si legge da sola');
    // La fila degli emoji divide la riga con la X, sopra le frasi: con i tasti si va nell'ordine in cui si vedono
    assert.deepEqual(el('messaggiFrasi').children.map((fila) => fila.dataset.fila), ['emoji', 'momento', 'turno']);
    await lui.scrive('pollice');
    assert.deepEqual([el('messaggioArrivatoTesto').textContent, el('messaggioArrivato').dataset.emoji], [FRASI.pollice, '1']);
    await lui.scrive('ciao');
    assert.deepEqual([el('messaggioArrivatoTesto').textContent, el('messaggioArrivato').dataset.emoji], ['Ciao!', '']);
    assert.deepEqual(el('messaggiElenco').children.map((r) => r.dataset.emoji), ['1', '']);
});

test('sul telefono: il pannello ripete solo quello che non si e\' ancora letto', async () => {
    await apri();
    const lui = await siede();
    const letti = () => el('messaggi').dataset.letti;
    tocca('messaggiBtn');
    assert.deepEqual([letti(), el('messaggiNota').textContent], ['1', 'Scegli una frase: parte subito.'], 'la prima volta si dice come funziona');
    await lui.scrive('ciao');
    assert.equal(letti(), '1', 'arrivato mentre il pannello e\' aperto: si vede li\'');
    await passano(600);
    tocca('messaggiChiudi');
    tocca('messaggiBtn');
    assert.equal(letti(), '', 'gia\' letto: alzerebbe il pannello sulla prima fila della scacchiera');
    await passano(600);
    tocca('messaggiChiudi');
    await lui.scrive('pollice');
    tocca('messaggiBtn');
    assert.equal(letti(), '1', 'questo no, non l\'ha ancora letto');
    const stile = readFileSync(join(radice, 'src', 'css', 'styles.css'), 'utf8');
    assert.match(stile, /\.zu-messaggi:not\(\[data-letti="1"\]\) \.zu-messaggi__letti \{ display: none; \}/);
});

test('schermo messaggi: le frasi cambiano sotto il dito, e quella che ci compare al posto dell\'altra non parte', async () => {
    await apri({ largo: 1280 });
    const lui = await siede();
    await passano(1000);
    frase(0).focus();
    allaMossa(4);
    schermo.seguiLaPartita();
    dito(frase(0));
    assert.deepEqual(lui.miei, []);
    assert.equal(pagina.documento.activeElement.id, 'messaggi', 'il fuoco era su un bottone che non c\'e\' piu\'');
    await passano(500);
    dito(frase(0));
    await passano(100);
    assert.deepEqual(lui.miei, [{ frase: 'bellamossa' }]);
    // Senza nessuno dall'altra parte non succede niente
    schermo.chiudiMessaggi();
    allaMossa(1);
    schermo.seguiLaPartita();
    assert.equal(stato(), '');
});

test('schermo messaggi: le mosse arrivano fin qui', () => {
    assert.match(leggi('src/ui/panels.js'), /renderTimersUI\(\);[\s\S]{0,160}seguiLaPartita\(\);\n\}/);
});

test('schermo messaggi: la versione di prima della pagina non ha il posto, e si gioca lo stesso', async () => {
    // Subito dopo un aggiornamento il browser puo' avere il codice nuovo e la pagina vecchia
    const soloNostri = [...leggi('index.html').matchAll(/id="((?:messag|modalMessag|modalScrivi)[^"]*)"/g)].map((m) => m[1]);
    assert.ok(soloNostri.length >= 12, 'pochi elementi trovati: la prova non sta guardando niente');
    await apri({ senza: soloNostri });
    schermo.apriMessaggi({ nome: 'Luca', posta: {} });
    schermo.seguiLaPartita();
    schermo.chiudiMessaggi();
    assert.equal(stato(), '');
});

/* ------------------------------------------------------------------ */
/* Sul telefono                                                         */
/* ------------------------------------------------------------------ */

test('telefono: quello che arriva si vede nel fumetto, e aprendo il pannello il conto torna a zero', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('ciao');
    assert.deepEqual([visibile('messaggioArrivato'), el('messaggioArrivatoTesto').textContent], [true, 'Ciao!']);
    assert.deepEqual([visibile('messaggiNuovi'), el('messaggiNuovi').textContent], [true, '1']);
    assert.equal(el('messaggiBtn').getAttribute('aria-label'), 'Messaggi, da leggere: 1');
    assert.equal(el('messaggiAnnuncio').textContent, 'Luca scrive: Ciao!');
    assert.equal(el('messaggiAnnuncio').getAttribute('aria-live'), 'polite', 'chi non vede lo schermo non lo sente');
    await passano(10_000);
    assert.equal(visibile('messaggioArrivato'), false, 'il fumetto se ne va da solo');
    assert.equal(visibile('messaggiNuovi'), true, 'il numero no');

    pagina.finestra.scrollY = 70;
    tocca('messaggiBtn');
    assert.deepEqual([stato(), pagina.documento.activeElement.id, pagina.finestra.scrollY], ['aperti', 'messaggi', 70], 'il pannello sta in basso: la pagina non si muove');
    assert.equal(visibile('messaggiNuovi'), false);
    assert.equal(el('messaggiBtn').getAttribute('aria-expanded'), 'true');
    await lui.scrive('cipenso');
    assert.deepEqual([visibile('messaggioArrivato'), visibile('messaggiNuovi')], [false, false], 'col pannello aperto si legge li\'');
    assert.deepEqual(righe(), ['Luca: |Ciao!|', 'Luca: |Sto pensando|']);
    el('messaggi').succede('keydown', { key: 'Escape' });
    assert.deepEqual([stato(), pagina.documento.activeElement.id, pagina.finestra.scrollY], ['si', 'messaggiBtn', 70]);
});

test('telefono: toccando il fumetto si aprono i messaggi, e la crocetta li chiude', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('ciao');
    tocca('messaggioArrivato');
    assert.deepEqual([stato(), visibile('messaggioArrivato')], ['aperti', false]);
    tocca('messaggiChiudi');
    assert.equal(stato(), 'si');
});

test('telefono: chi scrive troppo non disturba: dopo tre fumetti cresce solo il numero', async () => {
    await apri();
    const lui = await siede();
    for (const c of ['ciao', 'buonapartita', 'cipenso', 'grazie', 'ciao']) await lui.scrive(c);
    assert.deepEqual([el('messaggioArrivatoTesto').textContent, el('messaggiNuovi').textContent], ['Sto pensando', '5']);
    assert.equal(colpi, 1, 'un suono ogni dieci secondi, non uno per messaggio');
    for (let i = 0; i < 6; i++) await lui.scrive('bellamossa');
    assert.equal(el('messaggiNuovi').textContent, '9+');
    assert.equal(colpi, 1);
});

test('telefono: si apre sul primo messaggio non letto, e poi si segue l\'ultimo', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('ciao');
    tocca('messaggiBtn');
    el('messaggi').succede('keydown', { key: 'Escape' });
    for (const c of ['buonapartita', 'cipenso']) await lui.scrive(c);
    tocca('messaggiBtn');
    const elenco = el('messaggiElenco');
    assert.deepEqual([elenco.scrollTop, elenco.stile['--da-leggere']], [40, '80px']);
    await lui.scrive('grazie');
    assert.deepEqual([elenco.scrollTop, elenco.stile['--da-leggere']], [120, '40px']);
});

test('telefono: il tempo del fumetto non corre mentre la pagina non si vede', async () => {
    await apri();
    const lui = await siede();
    pagina.documento.hidden = true;
    await lui.scrive('tornosubito');
    await passano(60_000);
    assert.equal(visibile('messaggioArrivato'), true);
    pagina.documento.hidden = false;
    pagina.documento.succede('visibilitychange');
    await passano(9_000);
    assert.equal(visibile('messaggioArrivato'), true);
    await passano(1_001);
    assert.equal(visibile('messaggioArrivato'), false);
});

test('telefono: un fumetto nuovo resta i suoi dieci secondi, non quelli che restavano al primo', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('ciao');
    await passano(7_000);
    await lui.scrive('buonapartita');
    await passano(5_000);
    assert.equal(visibile('messaggioArrivato'), true);
});

test('telefono: mandato il messaggio si torna a giocare, e «Inviato» si dice solo quando e\' vero', async () => {
    await apri();
    const lui = await siede();
    lui.prende = false;
    tocca('messaggiBtn');
    await manda('buonapartita');
    assert.deepEqual(lui.miei, [{ frase: 'buonapartita' }]);
    assert.deepEqual([stato(), el('messaggiBtnTesto').textContent], ['si', 'Messaggi'], 'lui non l\'ha ancora preso');
    assert.deepEqual(righe(), ['Tu: |Buona partita!|'], 'quello che si e\' mandato si rilegge subito');
    lui.prende = true;
    await passano(10_000);
    assert.deepEqual(avvisi(), ['Il tuo messaggio non è ancora arrivato.']);
    assert.deepEqual(righe(), ['Tu: |Buona partita!|Non ancora arrivato']);

    await apri();
    await siede();
    tocca('messaggiBtn');
    await manda('ciao');
    assert.equal(el('messaggiBtnTesto').textContent, 'Inviato');
    assert.equal(el('messaggiAnnuncio').textContent, 'Messaggio inviato');
    await passano(2_000);
    assert.equal(el('messaggiBtnTesto').textContent, 'Messaggi');
    assert.deepEqual(avvisi(), []);
});

test('telefono: un messaggio rifiutato si dice', async () => {
    await apri();
    const lui = await siede();
    tocca('messaggiBtn');
    lui.guasto = true;
    await manda('ciao');
    assert.deepEqual([avvisi(), righe()], [[], ['Tu: |Ciao!|']], 'un «no» puo\' essere il doppione di un messaggio arrivato: prima si guarda');
    await passano(3_000);
    assert.deepEqual(avvisi(), ['Messaggio non inviato. Riprova.']);
    assert.deepEqual(righe(), ['Tu: |Ciao!|Non inviato']);
});

test('telefono: se l\'altro se ne va prima di prendere il messaggio, l\'avviso dice perche\'', async () => {
    for (const [nome, chi] of [['Luca', 'Luca'], ['Giocatore_AB12', 'L\'avversario']]) {
        await apri();
        const lui = await siede({ nome });
        lui.prende = false;
        tocca('messaggiBtn');
        await manda('ciao');
        lui.esce();
        assert.deepEqual(avvisi(), [`Forse il tuo messaggio non è arrivato. ${chi} non riceve più messaggi.`]);
        assert.deepEqual(righe(), ['Tu: |Ciao!|Forse non arrivato']);
        await passano(5_000);
        assert.equal(avvisi().length, 1, 'un avviso lungo sparisce prima che si finisca di leggerlo');
        await passano(1_000);
        assert.equal(avvisi().length, 0);
    }
    // Mai partito: lo stesso avviso, ma certo
    await apri();
    const lui = await siede();
    lui.prende = false;
    for (const c of ['ciao', 'grazie']) { tocca('messaggiBtn'); await manda(c); }
    lui.esce();
    assert.deepEqual(avvisi(), ['Messaggio non inviato. Luca non riceve più messaggi.']);
    assert.deepEqual(righe(), ['Tu: |Ciao!|Forse non arrivato', 'Tu: |Grazie!|Non inviato']);
    // Ha ricaricato la pagina, ed e' di nuovo li'
    await apri();
    const altro = await siede();
    altro.prende = false;
    tocca('messaggiBtn');
    await manda('ciao');
    altro.apre();
    assert.deepEqual([avvisi(), righe()], [['Forse il tuo messaggio non è arrivato.'], ['Tu: |Ciao!|Forse non arrivato']]);
});

test('telefono: mandato col dito il bottone non resta col bordo acceso, con la tastiera si\'', async () => {
    await apri();
    await siede();
    for (const [detail, bordo] of [[1, false], [0, undefined]]) {
        el('messaggiBtn').succede('click', { detail });
        frase(0).focus();
        await manda(detail ? 'ciao' : 'grazie');
        assert.equal(pagina.documento.activeElement.id, 'messaggiBtn');
        assert.deepEqual(el('messaggiBtn').comeIlFuoco, { preventScroll: true, ...(bordo === false && { focusVisible: false }) });
    }
});

test('telefono: un altro tocco sul bottone richiude il pannello', async () => {
    await apri();
    await siede();
    tocca('messaggiBtn');
    tocca('messaggiBtn');
    assert.deepEqual([stato(), el('messaggiBtn').getAttribute('aria-expanded')], ['si', 'false']);
});

test('telefono: toccando la scacchiera il pannello si chiude, e il tocco vale', async () => {
    for (const tipo of ['touchstart', 'mousedown']) {
        await apri();
        await siede();
        tocca('messaggiBtn');
        const tocco = tocca('boardWrapper', tipo);
        assert.deepEqual([tocco.fermato, tocco.sparito, stato()], [false, false, 'si'], 'per muovere ci vogliono due tocchi');
    }
    await apri({ largo: 1280 });
    await siede();
    tocca('boardWrapper', 'mousedown');
    assert.equal(stato(), 'si', 'sul computer resta dov\'e\'');
});

test('telefono: quando torna la barra degli indirizzi l\'elenco non si muove, girando lo schermo si\'', async () => {
    await apri();
    const lui = await siede();
    for (const c of ['ciao', 'buonapartita', 'grazie']) await lui.scrive(c);
    tocca('messaggiBtn');
    const elenco = el('messaggiElenco');
    assert.equal(elenco.scrollTop, 0, 'si parte dal primo non letto');
    pagina.finestra.succede('resize');
    assert.equal(elenco.scrollTop, 0, 'cambia solo l\'altezza: i messaggi da leggere non devono sparire');
    pagina.finestra.innerWidth = 800;
    pagina.finestra.succede('resize');
    assert.equal(elenco.scrollTop, 80);
});

test('telefono: con la pagina ingrandita con due dita si viene portati davanti al pannello', async () => {
    await apri();
    await siede();
    for (const scale of [2, 1]) {
        pagina.finestra.visualViewport = { scale };
        tocca('messaggiBtn');
        assert.deepEqual(el('messaggi').comeIlFuoco, { preventScroll: scale === 1 }, `ingrandita ${scale}`);
        tocca('messaggiChiudi');
    }
});

test('la stessa frase due volte: l\'annuncio cambia, o certi lettori di schermo non la ridicono', async () => {
    await apri();
    const lui = await siede();
    const detti = [];
    for (let i = 0; i < 3; i++) { await lui.scrive('bellamossa'); detti.push(el('messaggiAnnuncio').textContent); }
    assert.deepEqual(detti.map((d) => d.trim()), Array(3).fill('Luca scrive: Bella mossa!'));
    assert.ok(detti[0] !== detti[1] && detti[1] !== detti[2]);
});

/* ------------------------------------------------------------------ */
/* Un dito gia' partito non tocca quello che gli compare sotto          */
/* ------------------------------------------------------------------ */

test('tocchi svelti: due sul fumetto aprono i messaggi, e non mandano la frase che ci compare sotto', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('ciao');
    dito(el('messaggioArrivato'));
    await passano(300);
    dito(frase(0));
    dito(el('messaggiBtn'));
    assert.deepEqual([lui.miei, stato()], [[], 'aperti'], 'anche due tocchi svelti sul bottone aprono, e basta');
    // Un tasto non punta da nessuna parte: vale subito
    frase(1).succede('click', { detail: 0 });
    await passano(1000);
    assert.deepEqual([lui.miei, stato()], [[{ frase: 'buonapartita' }], 'si']);
    // Passato mezzo secondo, un tocco e' un tocco
    dito(el('messaggiBtn'));
    await passano(500);
    dito(frase(0));
    await passano(100);
    assert.deepEqual(lui.miei.slice(1), [{ frase: 'ciao' }]);
    // E cosi' a ogni apertura, anche se intanto non e' cambiato niente
    for (let i = 0; i < 2; i++) {
        dito(el('messaggiBtn'));
        dito(frase(0));
        assert.deepEqual([lui.miei.length, stato()], [2, 'aperti']);
        await passano(1000);
        tocca('messaggiChiudi');
    }
});

test('tocchi svelti: un messaggio che arriva mentre si sceglie non fa perdere il tocco', async () => {
    await apri();
    const lui = await siede();
    // Il pannello si apre salendo di 12 punti: la prima misura la prende li'. Fino alla v48 il primo messaggio arrivato dopo sembrava uno spostamento
    const pannello = el('messaggi');
    const fermo = pannello.getBoundingClientRect.bind(pannello);
    let sale = 12;
    pannello.getBoundingClientRect = () => { const { top, bottom } = fermo(); return { top: top + sale, bottom: bottom + sale }; };
    dito(el('messaggiBtn'));
    await passano(600);
    sale = 0;
    lui.manda('ciao');
    dito(frase(0));
    await passano(100);
    assert.deepEqual(lui.miei, [{ frase: 'ciao' }], 'toccato, e non e\' partito niente');
});

test('tocchi svelti: una fila che va a capo sposta le altre, e quello che si tocca in quel momento non parte', async () => {
    await apri();
    const lui = await siede();
    const turno = el('messaggiFrasi').children[2];
    dito(el('messaggiBtn'));
    await passano(600);
    // Col testo ingrandito le tre di chi aspetta stanno su due righe: le file di sopra salgono
    Object.defineProperty(turno, 'alto', { value: 80 });
    muove('e2', 'e4');
    dito(frase(2));
    assert.deepEqual(lui.miei, [], 'e\' partita una frase che non stava li\'');
    await passano(500);
    dito(frase(2));
    await passano(100);
    assert.deepEqual(lui.miei, [{ frase: 'grazie' }]);
});

test('tocchi svelti: un messaggio a partita finita non sposta i bottoni, e il tocco vale', async () => {
    // Il messaggio sta fuori dalla fila, sopra il titolo: sotto il dito non si muove niente
    assert.match(leggi('src/css/styles.css'), /\.zu-fine__messaggio \{\s*position: absolute;[^}]*bottom: calc\(100% \+ 12px\);/);
    for (const largo of [390, 1280]) {
        await apri({ largo });
        const lui = await siede();
        finita();
        await passano(500);
        lui.manda('bengiocato');
        assert.deepEqual([visibile('modalMessaggio'), el('gameOverModal').scrollTop], [true, 0], `largo ${largo}`);
        assert.equal(dito(el('modalMenuBtn')).sparito, false);
    }
});

test('tocchi svelti: a chi sta scegliendo una frase compare «Gioca ancora» sotto le dita, e non deve partire', async () => {
    for (const [come, scrive, vale] of [['dal telefono', () => tocca('messaggiBtn'), false], ['dal computer', () => frase(0).focus(), false], ['chi non sceglieva', () => {}, true]]) {
        await apri({ largo: come === 'dal computer' ? 1280 : 390 });
        await siede();
        scrive();
        await passano(1000);
        finita();
        assert.equal(dito(el('modalPlayAgainBtn')).sparito, !vale, come);
        await passano(500);
        assert.equal(dito(el('modalPlayAgainBtn')).sparito, false, come);
    }
});

/* ------------------------------------------------------------------ */
/* Sul computer, le impostazioni, la fine della partita                 */
/* ------------------------------------------------------------------ */

test('computer: si legge subito nell\'elenco, e mandata una frase il pannello resta', async () => {
    await apri({ largo: 1280 });
    const lui = await siede();
    await lui.scrive('ciao');
    assert.deepEqual([visibile('messaggioArrivato'), visibile('messaggiNuovi')], [false, false]);
    assert.equal(colpi, 1);
    frase(0).focus();
    await manda('grazie');
    assert.deepEqual([stato(), pagina.documento.activeElement === frase(0), el('messaggiBtnTesto').textContent], ['si', true, 'Messaggi']);
    assert.deepEqual(righe(), ['Luca: |Ciao!|', 'Tu: |Grazie!|']);
    assert.deepEqual(el('messaggiElenco').children.map((r) => r.dataset.mio), ['', '1'], 'non si distingue chi ha mandato cosa');
});

test('computer: «Non ancora arrivato» e la nota di chi se n\'e\' andato non coprono l\'ultimo messaggio', async () => {
    // Sul computer non c'e' l'avviso: se l'elenco non scorre, chi scrive crede che sia arrivato
    await apri({ largo: 1280 });
    const lui = await siede();
    const scorre = async (cosa) => { el('messaggiElenco').scrollTop = 'ferma'; await cosa(); return el('messaggiElenco').scrollTop !== 'ferma'; };
    lui.prende = false;
    await manda('grazie');
    assert.deepEqual([await scorre(() => passano(10_000)), righe()], [true, ['Tu: |Grazie!|Non ancora arrivato']]);
    assert.equal(el('messaggiAnnuncio').textContent, 'Non ancora arrivato: Grazie!', 'chi non vede lo schermo crede che sia arrivato');

    await apri({ largo: 1280 });
    const altro = await siede();
    await altro.scrive('tornosubito');
    assert.deepEqual([await scorre(() => altro.esce()), el('messaggiNota').textContent], [true, 'Luca non riceve più messaggi.']);
    // Se non c'e' niente di nuovo da leggere non si muove: chi rilegge resta dov'e'
    assert.equal(await scorre(() => altro.apre()), false);
});

test('computer: con quattro messaggi in attesa le frasi si spengono', async () => {
    await apri({ largo: 1280 });
    const lui = await siede();
    lui.prende = false;
    for (const c of ['ciao', 'buonapartita', 'grazie', 'pollice']) await manda(c);
    assert.ok(bottoni().every((f) => f.disabled));
    // Anche quelle nuove, se intanto la partita va avanti
    allaMossa(4);
    schermo.seguiLaPartita();
    assert.deepEqual([bottoni().length, bottoni().every((f) => f.disabled)], [11, true]);
});

/** Si entra o si esce dallo schermo intero, come fa src/ui/fullscreen.js. */
function schermoIntero(si) {
    const { dataset } = pagina.documento.documentElement;
    if (si) dataset.intero = '1'; else delete dataset.intero;
    pagina.finestra.succede('zu:schermo-intero');
}

test('schermo intero sul computer: i messaggi stanno dietro il tasto, e mandata una frase si richiudono', async () => {
    await apri({ largo: 1536 });
    const lui = await siede();
    await lui.scrive('ciao');
    schermoIntero(true);
    assert.deepEqual([stato(), visibile('messaggioArrivato')], ['si', false], 'quello gia\' letto non torna come nuovo');
    await lui.scrive('buonapartita');
    assert.deepEqual([visibile('messaggioArrivato'), el('messaggiNuovi').textContent], [true, '1'], 'a schermo intero l\'elenco non si vede: chi gioca non saprebbe che gli hanno scritto');
    dito(el('messaggiBtn'));
    assert.deepEqual([stato(), visibile('messaggioArrivato'), visibile('messaggiNuovi')], ['aperti', false, false]);
    assert.deepEqual(righe(), ['Luca: |Ciao!|', 'Luca: |Buona partita!|']);
    await passano(1000);
    await manda('grazie');
    assert.deepEqual([stato(), el('messaggiBtnTesto').textContent, lui.miei.length], ['si', 'Inviato', 1], 'il pannello aperto copre i comandi');
});

test('schermo intero sul computer: entrando e uscendo il pannello non resta a meta\'', async () => {
    await apri({ largo: 1536 });
    await siede();
    schermoIntero(true);
    dito(el('messaggiBtn'));
    assert.equal(stato(), 'aperti');
    schermoIntero(false);
    // Nella finestra il pannello e' sempre in vista: «aperti» e' solo il modo del telefono
    assert.deepEqual([stato(), el('messaggiBtn').getAttribute('aria-expanded')], ['si', 'false']);
    await manda('grazie');
    assert.equal(el('messaggiBtnTesto').textContent, 'Messaggi');
    // Fuori da una partita con una persona non c'e' niente da spostare
    await apri({ largo: 1536 });
    schermoIntero(true);
    assert.equal(stato(), '');
});

test('messaggi spenti: vale subito e per le prossime partite, e l\'altro lo vede', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('ciao');
    tocca('messagesToggleBtn');
    assert.deepEqual([stato(), righe(), lui.chiusa], ['', [], 1]);
    assert.deepEqual([el('messagesToggleLabel').textContent, el('messagesToggleBtn').getAttribute('aria-pressed')], ['Messaggi spenti', 'false']);
    assert.equal(pagina.memoria.get('zerouno_messaggi'), 'spenti');
    const lei = await siede();
    assert.equal(stato(), '', 'la partita dopo restano spenti');
    tocca('messagesToggleBtn');
    await respira();
    assert.deepEqual([el('messagesToggleLabel').textContent, pagina.memoria.has('zerouno_messaggi')], ['Messaggi accesi', false]);
    lei.apre();
    await lei.scrive('ciao');
    assert.equal(stato(), 'si', 'riaccesi a meta\' partita, ci si scrive subito');
});

test('telefono: spegnere i messaggi col pannello aperto lo chiude davvero', async () => {
    await apri();
    await siede();
    tocca('messaggiBtn');
    tocca('messagesToggleBtn');
    assert.deepEqual([stato(), el('messaggiBtn').getAttribute('aria-expanded')], ['', 'false']);
});

test('messaggi spenti: ricaricata la pagina lo restano, e l\'impostazione lo dice', async () => {
    await apri({ spenti: true });
    assert.equal(el('messagesToggleLabel').textContent, 'Messaggi spenti');
    await siede();
    assert.equal(stato(), '', 'si sono riaccesi da soli');
});

test('se l\'altro non riceve piu\' lo si legge, e non si scrive a vuoto', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('allaprossima');
    lui.esce();
    assert.equal(stato(), 'si', 'c\'e\' ancora un messaggio da leggere');
    tocca('messaggiBtn');
    assert.equal(el('messaggiNota').textContent, 'Luca non riceve più messaggi.');
    assert.ok(bottoni().every((f) => f.disabled));
    assert.equal(pagina.documento.activeElement.id, 'messaggi');
    assert.equal(el('messaggi').getAttribute('tabindex'), '-1', 'senza, il browser non gli da\' il fuoco');
});

test('se l\'altro smette mentre si sceglie la prima frase, il pannello resta e dice perche\'', async () => {
    // Succede quando ricarica la pagina: il pannello spariva da sotto il dito
    await apri();
    const lui = await siede();
    tocca('messaggiBtn');
    lui.esce();
    assert.deepEqual([stato(), el('messaggiNota').textContent, frase(0).disabled], ['aperti', 'Luca non riceve più messaggi.', true]);
    lui.apre();
    assert.deepEqual([stato(), frase(0).disabled], ['aperti', false]);
});

test('fine partita: un saluto arrivato un attimo prima si legge nel foglio, che copre tutto il resto', async () => {
    for (const largo of [390, 1280]) {
        await apri({ largo });
        const lui = await siede();
        await lui.scrive('allaprossima');
        finita();
        assert.deepEqual([visibile('modalMessaggio'), el('modalMessaggio').textContent, visibile('messaggioArrivato')], [true, 'Luca: Alla prossima!', false], `largo ${largo}`);
        // La partita dopo il foglio e' pulito
        await siede({ nome: 'Sara' });
        finita();
        assert.equal(visibile('modalMessaggio'), false);
    }
    // Quello di prima si e' gia' letto
    await apri();
    const lui = await siede();
    await lui.scrive('ciao');
    await passano(10_000);
    finita();
    assert.equal(visibile('modalMessaggio'), false);
    // Il fumetto e' ancora li' perche' la pagina non si vedeva: allora non l'ha letto nessuno
    await apri();
    const altro = await siede();
    pagina.documento.hidden = true;
    await altro.scrive('allaprossima');
    await passano(60_000);
    finita();
    assert.equal(visibile('modalMessaggio'), true);
    // «Hai vinto!» e sotto «Torno subito» non vuol dire niente
    for (const frase of ['tornosubito', 'cipenso', 'sonofregato', 'failamossa', 'cosaaspetti', 'seiancorali']) {
        await apri();
        await (await siede()).scrive(frase);
        finita();
        assert.equal(visibile('modalMessaggio'), false, frase);
    }
});

test('la stessa frase non parte due volte di fila: torna quando qualcuno muove', async () => {
    for (const largo of [390, 1280]) {
        chess.reset();
        await apri({ largo });
        const lui = await siede();
        const spente = () => bottoni().filter((b) => b.disabled).map((b) => b.dataset.frase);
        if (largo < 900) tocca('messaggiBtn');
        await passano(1000);
        await manda('ciao');
        assert.deepEqual([lui.miei.length, spente()], [1, ['ciao']], `largo ${largo}`);
        await manda('ciao');
        assert.equal(lui.miei.length, 1, 'nemmeno se il bottone si lasciasse toccare');
        // Nemmeno alternandola con un'altra: «Fai la mossa!», un pollice, «Fai la mossa!»…
        await manda('pollice');
        assert.deepEqual(spente(), ['ciao', 'pollice']);
        await manda('ciao');
        assert.equal(lui.miei.length, 2);
        chess.move({ from: 'e2', to: 'e4' });
        schermo.seguiLaPartita();
        assert.deepEqual(spente(), [], 'mossa fatta: si puo\' ridire');
        chess.reset();
    }
});

test('chi aspetta sollecita una volta per mossa: mandata una delle tre, si spengono tutte e tre', async () => {
    const spente = () => bottoni().filter((b) => b.disabled).map((b) => b.dataset.frase);
    const tre = [...FRASI_DEL_TURNO.suo];
    await apri();
    state.playerColor = 'b'; // muove il Bianco: io aspetto
    const lui = await siede();
    tocca('messaggiBtn');
    await passano(1000);
    await manda('cosaaspetti');
    assert.deepEqual([lui.miei, spente()], [[{ frase: 'cosaaspetti' }], tre], 'tre di fila a uno sconosciuto sono un assillo');
    await manda('failamossa');
    assert.equal(lui.miei.length, 1, 'nemmeno se il bottone si lasciasse toccare');
    await manda('pollice');
    await manda('grazie');
    assert.equal(lui.miei.length, 3, 'le altre partono');
    muove('e2', 'e4');
    muove('e7', 'e5');
    assert.deepEqual(spente(), [], 'tocca di nuovo a lui: si ricomincia');
    await manda('seiancorali');
    assert.deepEqual([lui.miei.length, spente()], [4, tre]);
    // Quella non arrivata non conta: si riprova, anche con un'altra
    await apri();
    state.playerColor = 'b';
    const altro = await siede();
    altro.guasto = true;
    tocca('messaggiBtn');
    await passano(1000);
    await manda('failamossa');
    assert.deepEqual(spente(), tre);
    await passano(3_000);
    assert.deepEqual([righe(), spente()], [['Tu: |Fai la mossa!|Non inviato'], []]);
});

test('fine partita: i messaggi continuano, e il foglio dell\'esito li mostra', async () => {
    await apri();
    const lui = await siede();
    tocca('messaggiBtn');
    finita();
    assert.equal(stato(), 'si');
    assert.deepEqual([visibile('modalScriviBtn'), el('modalScriviBtn').getAttribute('aria-label'), visibile('challengeFriendBtn')], [true, 'Saluta Luca', false]);
    await lui.scrive('bengiocato');
    assert.deepEqual([visibile('modalMessaggio'), el('modalMessaggio').textContent], [true, 'Luca: Ben giocato!']);
    assert.equal(visibile('messaggioArrivato'), false, 'il fumetto sta sotto il foglio');
    tocca('modalScriviBtn');
    assert.deepEqual([visibile('gameOverModal'), stato(), pagina.documento.activeElement.id], [false, 'aperti', 'messaggi']);
    await manda('bengiocato');
    assert.deepEqual(lui.miei, [{ frase: 'bengiocato' }]);
    schermo.chiudiMessaggi();
    assert.deepEqual([stato(), visibile('modalScriviBtn'), visibile('challengeFriendBtn'), lui.chiusa], ['', false, true, 1]);
});

test('fine partita: chi sceglie una frase coi tasti non fa partire un\'altra partita con lo spazio', async () => {
    const { concludiPartita } = await import('../src/ui/gameover.js');
    const { chiudiFoglio } = await import('../src/ui/fogli.js');
    await apri();
    await siede();
    pagina.finestra.dispatchEvent = (evento) => pagina.finestra.succede(evento.type, { detail: evento.detail });
    tocca('messaggiBtn');
    frase(0).focus();
    concludiPartita();
    assert.equal(pagina.documento.activeElement.id, 'modalOutcomeTitle');
    assert.equal(el('modalOutcomeTitle').getAttribute('tabindex'), '-1', 'senza, il browser non gli da\' il fuoco');
    // Chiuso il foglio, il fuoco torna su qualcosa che si vede: il pannello si e' chiuso
    chiudiFoglio('gameOverModal');
    assert.equal(pagina.documento.activeElement.id, 'messaggiBtn');
});

test('fine partita: se l\'altro se n\'e\' andato torna «Sfida un amico»', async () => {
    await apri();
    const lui = await siede();
    finita();
    lui.esce();
    assert.deepEqual([visibile('modalScriviBtn'), visibile('challengeFriendBtn')], [false, true]);
});

test('la partita dopo comincia pulita: niente della conversazione di prima', async () => {
    await apri();
    const primo = await siede({ nome: 'Luca' });
    await primo.scrive('ciao');
    const secondo = await siede({ nome: 'Sara' });
    assert.equal(primo.chiusa, 1);
    assert.deepEqual([righe(), visibile('messaggiNuovi'), visibile('messaggioArrivato'), el('messaggiTitolo').textContent], [[], false, false, 'Messaggi con Sara']);
    await primo.scrive('cipenso');
    assert.deepEqual(righe(), [], 'chi si e\' lasciato non arriva piu\'');
    await secondo.scrive('ciao');
    assert.deepEqual(righe(), ['Sara: |Ciao!|']);
});

test('i caratteri di comando nel nome restano testo', async () => {
    assert.match(leggi('src/css/styles.css'), /\.zu-messaggio \{[^}]*overflow-wrap: anywhere;/);
    // La pagina finta si ferma da sola se qualcuno usa innerHTML
    await apri();
    const lui = await siede({ nome: '<img src=x onerror=alert(1)>' });
    await lui.scrive('ciao');
    assert.deepEqual(righe(), ['<img src=x onerror=alert(1)>: |Ciao!|']);
    finita();
    assert.equal(el('modalMessaggio').textContent, '<img src=x onerror=alert(1)>: Ciao!');
});

test('messaggi: la pagina li accende, e il foglio di stile li mostra quando lo dice il modulo', () => {
    assert.match(leggi('src/main.js'), /\n\s*setupMessaggi\(\);/);
    assert.ok(leggi('src/ui/messaggi.js').includes("'(min-width: 900px)'"), 'per il modulo e per il foglio di stile «computer» non e\' lo stesso schermo');
    const stile = leggi('src/css/styles.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
    const ONLINE = 'body:is([data-messaggi="si"], [data-messaggi="aperti"])';
    for (const pezzo of [
        '.zu-messaggi, .zu-messaggi-btn, .zu-fumetto { display: none; }',
        `${ONLINE} .zu-messaggi-btn { display: inline-flex;`,
        'body[data-messaggi="aperti"] .zu-messaggi { position: fixed; inset: auto 0 0; z-index: 45; display: grid;',
        `@media (min-width: 900px) { ${ONLINE} .zu-messaggi { display: block;`
    ]) assert.ok(stile.includes(pezzo), `i messaggi non si vedono piu\' come devono: ${pezzo}`);
    // Col testo ingrandito le frasi vanno a capo: prima uscivano dai bordi
    for (const pezzo of ['.zu-messaggi__fila { display: flex; flex-wrap: wrap;', '.zu-frase { flex: 1 1 auto;']) assert.ok(stile.includes(pezzo), `testo ingrandito: ${pezzo}`);
    assert.match(stile, /\.zu-frase \{[^}]*white-space: nowrap;/);
});

test('online i comandi tengono il posto del bottone: quando compare, «Abbandona» non si sposta sotto il dito', () => {
    assert.match(leggi('src/ui/comandi.js'), /document\.body\.dataset\.online = online \? '1' : '';/);
    assert.match(leggi('src/css/styles.css'), /body\[data-online="1"\] \.zu-messaggi-btn \{ display: inline-flex; visibility: hidden; \}/);
});

/* ------------------------------------------------------------------ */
/* Contro il computer, sul telefono (24.12.2026)                        */
/* ------------------------------------------------------------------ */

/** Ci si siede col computer, con la sua posta vera. */
async function colComputer() {
    const lui = { pensa: false };
    schermo.apriMessaggi({ nome: 'Computer', posta: postaDelComputer(() => lui.pensa), computer: true });
    await respira();
    return lui;
}

test('il computer sa rispondere a ogni frase e a ogni emoji, con una delle nostre', () => {
    assert.deepEqual(Object.keys(RISPOSTE).sort(), Object.keys(FRASI).sort());
    for (const [detto, risposta] of Object.entries(RISPOSTE)) assert.ok(FRASI[risposta], `a «${FRASI[detto]}» risponde ${risposta}`);
    // Nel fumetto l'emoji e' grande: a chi sta perdendo il computer non ride in faccia
    for (const detto of ['sonofregato', 'stupore']) assert.ok(!['sorriso', 'ops'].includes(RISPOSTE[detto]), `a «${FRASI[detto]}» risponde ridendo`);
});

test('il computer legge, ci pensa un momento e risponde; non comincia mai lui', async () => {
    const lui = { pensa: false }, arrivati = [], c = creaConversazione({ posta: postaDelComputer(() => lui.pensa), suArrivo: (testo) => arrivati.push(testo) });
    await passano(60_000);
    assert.deepEqual([c.pronta(), arrivati], [true, []]);
    assert.ok(c.manda('ciao'));
    await passano(LEGGE_MS + RISPONDE_MS - 1);
    assert.deepEqual([c.messaggi[0].stato, arrivati], ['arrivato', []], 'subito sembrerebbe un\'eco');
    await passano(1);
    assert.deepEqual(arrivati, ['Ciao!']);
    // «Sto pensando» solo se e' vero: la domanda puo' arrivare un attimo prima che muova
    for (const [pensa, risposta] of [[true, FRASI.cipenso], [false, FRASI.pollice]]) {
        lui.pensa = pensa;
        assert.ok(c.manda('failamossa'));
        await passano(LEGGE_MS + RISPONDE_MS);
        assert.equal(arrivati.at(-1), risposta);
    }
    // Una dietro l'altra: ognuna ha la sua risposta, nell'ordine
    arrivati.length = 0;
    for (const codice of ['bellamossa', 'mano']) assert.ok(c.manda(codice));
    await passano(10_000);
    assert.deepEqual(arrivati, [FRASI.grazie, FRASI.mano]);
    // Chi torna al menu non sente piu' niente
    c.manda('ciao');
    c.chiudi();
    await passano(10_000);
    assert.equal(arrivati.length, 2);
});

test('schermo messaggi: contro il computer, sul telefono, il bottone c\'e\' e lui risponde', async () => {
    await apri();
    await colComputer();
    assert.deepEqual([stato(), el('messaggiBtn').hidden, el('messaggiTitolo').textContent], ['si', false, 'Messaggi con il computer']);
    await manda('ciao');
    await passano(LEGGE_MS + RISPONDE_MS);
    assert.deepEqual(righe().map((r) => r.split('|').slice(0, 2).join('')), ['Tu: Ciao!', 'Il computer: Ciao!']);
    assert.deepEqual([visibile('messaggioArrivato'), el('messaggiNuovi').textContent], [true, '1']);
    // Alla fine si invita un amico, come prima: il computer non ci resta male
    finita();
    assert.deepEqual([visibile('modalScriviBtn'), visibile('challengeFriendBtn')], [false, true]);
});

test('schermo messaggi: contro il computer, sullo schermo largo, resta tutto com\'era', async () => {
    await apri({ largo: 1280 });
    await colComputer();
    const niente = ['', true, true], guarda = () => [stato(), el('messaggi').hidden, el('messaggiBtn').hidden];
    assert.deepEqual(guarda(), niente, 'sarebbe un riquadro in piu\', sempre aperto');
    const largo = (quanto, diLato) => { pagina.finestra.innerWidth = quanto; if (diLato) pagina.documento.documentElement.dataset.diLato = '1'; else delete pagina.documento.documentElement.dataset.diLato; pagina.finestra.succede('resize'); };
    largo(411);
    assert.deepEqual(guarda(), ['si', false, false], 'il telefono, girato in piedi');
    largo(932, true);
    assert.deepEqual(guarda(), ['si', false, false], 'il telefono grande, di lato (ui/fullscreen.js)');
    largo(1280);
    assert.deepEqual(guarda(), niente);
    // Con una persona invece ci sono sempre
    await siede();
    assert.equal(stato(), 'si');
});

test('schermo messaggi: spenti nelle impostazioni, non si parla neanche col computer', async () => {
    await apri({ spenti: true });
    await colComputer();
    assert.equal(stato(), '');
});

test('contro il computer si parla in ogni partita, anche ripresa, e non piu\' tornando al menu', () => {
    assert.equal(leggi('src/game/modes.js').match(/\n\s+siParlaColComputer\(\);/g).length, 2, 'una partita nuova, e una ripresa');
    assert.match(leggi('src/main.js'), /function tornaAlMenu\(\) \{[\s\S]*?\n\s+chiudiMessaggi\(\);[\s\S]*?\n\}/);
});

/* ------------------------------------------------------------------ */
/* Il filo con il database: il vero modulo online                       */
/* ------------------------------------------------------------------ */

test('online: le cassette si aprono quando arriva l\'avversario e si chiudono uscendo; chi guarda non ne ha', () => {
    const giro = spawnSync(process.execPath, [join(radice, 'tests', 'aiuti', 'online-senza-rete.mjs'), 'messaggi'], { encoding: 'utf8', timeout: 30_000 });
    assert.equal(giro.status, 0, giro.stderr);
    const { passi, guasti, posti } = JSON.parse(giro.stdout);
    assert.deepEqual(guasti, []);

    const PARTITA = ['CODICE'];
    const TUTTO = ['CODICE', 'CODICE/messaggi/io', 'CODICE/messaggi/lui'];
    assert.deepEqual(passi.allAvvio, ['deleteDoc ZUVECC/messaggi/io'], 'si toglie la dimenticata, non quella in cui si sta tornando');
    assert.equal(passi.ricordate, '["ZUABCD","CODICE"]', 'se il telefono si spegne nessuno sa piu\' quale togliere');
    assert.equal(passi.ricordateSubito, passi.ricordate, 'se si spegne prima della conferma, la cassetta puo\' esserci lo stesso');
    assert.deepEqual(passi.inAttesa, { ascolti: PARTITA, scritture: [] }, 'finche\' si aspetta, niente messaggi');
    assert.deepEqual(passi.arrivato, { ascolti: TUTTO, scritture: [] });
    assert.deepEqual(passi.aperta, { ascolti: TUTTO, scritture: [['setDoc', 'CODICE/messaggi/io', { da: 'lui', privata: true, n: 0 }]] });
    assert.deepEqual(passi.letto, { ascolti: TUTTO, scritture: [['setDoc', 'CODICE/messaggi/io', { da: 'lui', privata: true, n: 1 }]] }, 'letto e svuotato, e una mossa non riapre niente');
    assert.equal(passi.fumetto, 'Ciao!');
    assert.deepEqual(passi.mandato.scritture, [['setDoc', 'CODICE/messaggi/lui', { da: 'io', privata: true, n: 1, frase: 'ciao' }]], 'non parte, o le regole lo rifiutano');
    assert.deepEqual(passi.uscita, { ascolti: [], scritture: [['setDoc', 'CODICE/messaggi/lui', { da: 'io', privata: true, n: 1 }], ['deleteDoc', 'CODICE/messaggi/io', null]] });
    assert.deepEqual(passi.colNero, { titolo: 'Messaggi con Luca', scritture: [['setDoc', 'CODICE/messaggi/io', { da: 'lui', privata: false, n: 0 }]] });
    assert.deepEqual(passi.paginaChiusa, [['deleteDoc', 'CODICE/messaggi/io', null]], 'pagina chiusa a partita finita: l\'altro scrive ancora a nessuno');
    assert.deepEqual(passi.guarda, { spettatore: true, ascolti: PARTITA, scritture: [] }, 'chi guarda la partita di altri due non legge e non scrive');
    assert.deepEqual(passi.postoStrano, { ascolti: PARTITA, scritture: [] });
    // Un guasto nei messaggi si scrive nella console, e si gioca lo stesso
    assert.deepEqual(passi.rotti, { mosse: ['e4'], avversario: 'Luca', errori: ['Errore intorno alla partita: rotto', 'Errore intorno alla partita: rotto'], uscita: [] });

    // Da uno sconosciuto arrivano solo frasi nostre: si entra solo in un tavolo
    // pubblico, i nomi non cambiano a partita cominciata, e nemmeno il motivo della fine
    const { blackName, ...invito } = passi.invito;
    assert.deepEqual(invito, { blackUid: 'io', status: 'active' }, 'con un invito non si dice che tavolo e\'');
    assert.ok(blackName, 'chi si siede dice come si chiama');
    assert.deepEqual(passi.dalMondo, { blackUid: 'io', blackName, status: 'active', isPrivate: false });
    assert.deepEqual(passi.rientro, { blackUid: 'io', status: 'active' }, 'chi rientra tiene il nome di prima');
    // Rifiutato l'ingresso si cerca ancora, si vede, e nella sala c'e' una stanza nostra sola
    assert.deepEqual([passi.siCerca, passi.rifiutato], [true, { esito: 'attesa', provati: 1, stanze: 1, siCerca: true }]);
    // Due che si cercano nello stesso momento: o si sta al proprio tavolo o a quello dell'altro, mai a tutti e due
    assert.deepEqual(passi.insieme, { tavolo: 'ZUABCK', colore: 'b', ascolta: PARTITA, siCerca: false, scritto: 'Online #ZUABCK' });
    assert.deepEqual(passi.fine, { 'Per abbandono': 'Per abbandono', 'Scrivimi su Telegram': 'Partita finita', 42: 'Partita finita' });

    // Il posto e' quello che le regole del database conoscono
    const regole = leggi('firebase/firestore.rules');
    const [, partita] = regole.match(/match \/(artifacts\/\S+\/)\{matchId\}/);
    assert.match(regole, /match \/messaggi\/\{chi\}/);
    assert.deepEqual(posti.filter((p) => p.includes('messaggi')).sort(), [`${partita}/messaggi/io`, `${partita}/messaggi/lui`]);
});

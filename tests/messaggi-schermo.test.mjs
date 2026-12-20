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

const DENTRO = { messaggi: ['messaggiElenco', 'messaggiNota', 'messaggiChiudi', 'messaggiForm', 'messaggiFrasi'], messaggiForm: ['messaggioInput', 'messaggiInvia'], messaggiBtn: ['messaggiBtnTesto', 'messaggiNuovi'], messaggioArrivato: ['messaggioArrivatoTesto'], gameOverModal: ['modalOutcomeTitle', 'modalMessaggio', 'modalPlayAgainBtn', 'modalMenuBtn', 'challengeFriendBtn', 'modalScriviBtn'] };

let pagina;
let schermo;
let giro = 0;
const el = (id) => pagina.elementi.get(id);
const visibile = (id) => !el(id).classList.contains('hidden');
const stato = () => pagina.corpo.dataset.messaggi || '';
const righe = () => el('messaggiElenco').children.map((r) => r.children.map((f) => f.textContent).join('|'));
const avvisi = () => el('toastContainer').children.map((a) => a.textContent);

/** Una pagina nuova con il modulo appena partito: ogni prova comincia da capo. */
async function apri(come = {}) {
    pagina = montaPagina({ dentro: DENTRO, ...come });
    if (come.spenti) pagina.memoria.set('zerouno_messaggi', 'spenti');
    schermo = await import(`../src/ui/messaggi.js?giro=${++giro}`);
    schermo.setupMessaggi();
}

/**
 * Ci si siede con qualcuno. Torna le leve: quello che succede dalla sua parte.
 * L'altro prende i messaggi da solo, finche' non gli si dice di no.
 */
async function siede({ privata = true, nome = 'Luca', riceve = true } = {}) {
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
    schermo.apriMessaggi({ privata, nome, posta });
    /** Il messaggio e' appena arrivato: da quel momento non e' ancora passato niente. */
    const manda = (testo) => { dallaMia({ da: 'lui', privata, n: ++lui.n, ...(testo.frase ? testo : { testo }) }); dallaMia({ da: 'lui', privata, n: lui.n }); };
    Object.assign(lui, {
        manda,
        scrive: async (testo) => { manda(testo); await passano(1001); },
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
const frase = (quale) => el('messaggiFrasi').children[quale];
async function manda(testo) { el('messaggioInput').value = testo; assert.ok(tocca('messaggiForm', 'submit').fermato, 'il browser ricarica la pagina, e la partita e\' persa'); await passano(100); }
/** Come fa concludiPartita: prima lo dice a tutti, poi apre il foglio dell'esito. */
const finita = () => { pagina.finestra.succede('zu:partita-finita'); el('gameOverModal').classList.remove('hidden'); };

beforeEach(() => { sveglie = []; colpi = 0; ora += 60_000; });

/* ------------------------------------------------------------------ */
/* Quando si vedono                                                     */
/* ------------------------------------------------------------------ */

test('schermo messaggi: fuori da una partita non c\'e\' niente', async () => {
    await apri();
    assert.equal(stato(), '');
    assert.equal(visibile('modalScriviBtn'), false, '«Scrivi un messaggio» alla fine di una partita contro il computer');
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
    assert.equal(el('messaggioInput').placeholder, 'Scrivi a Luca');
    lui.esce();
    assert.equal(stato(), '', 'uscito senza che ci si sia scritti: non resta niente da guardare');
    assert.deepEqual(nascosti(), [true, true]);
});

test('schermo messaggi: «Scrivi a Luca», ma «Scrivi ad Anna»', async () => {
    for (const [nome, scritta] of [['Luca', 'Scrivi a Luca'], ['Anna', 'Scrivi ad Anna'], ['andrea', 'Scrivi ad andrea']]) {
        await apri();
        await siede({ nome });
        finita();
        assert.deepEqual([el('messaggioInput').placeholder, el('modalScriviBtn').textContent], [scritta, scritta]);
    }
});

test('schermo messaggi: un nome scelto dalla macchina non si legge', async () => {
    for (const nome of ['Giocatore_UTEN', 'Giocatore', '']) {
        await apri();
        await siede({ nome });
        assert.equal(el('messaggiTitolo').textContent, 'Messaggi con l\'avversario', nome);
        assert.equal(el('messaggioInput').placeholder, 'Scrivi un messaggio');
    }
});

test('schermo messaggi: con un amico c\'e\' il campo, con uno sconosciuto solo le frasi', async () => {
    await apri();
    await siede();
    assert.equal(visibile('messaggiForm'), true);
    assert.equal(el('messaggiInvia').getAttribute('type'), 'submit', 'toccando «Invia» non parte niente');
    assert.equal(el('messaggiFrasi').children.length, 3);
    assert.equal(el('messaggiNota').textContent, 'Mai scrivere password o codici.');
    await apri();
    const lui = await siede({ privata: false });
    assert.equal(visibile('messaggiForm'), false);
    assert.equal(el('messaggiFrasi').children.length, 6);
    assert.equal(el('messaggiNota').textContent, 'Con chi non conosci, solo frasi pronte.');
    await manda('un testo mio');
    assert.deepEqual([lui.miei, righe()], [[], []], 'il modulo nascosto non deve mandare niente');
    el('messaggiFrasi').children[0].succede('click');
    await passano(100);
    assert.deepEqual(lui.miei, [{ frase: 'ciao' }]);
});

test('schermo messaggi: la versione di prima della pagina non ha il posto, e si gioca lo stesso', async () => {
    // Subito dopo un aggiornamento il browser puo' avere il codice nuovo e la pagina vecchia
    const soloNostri = [...leggi('index.html').matchAll(/id="((?:messag|modalMessag|modalScrivi)[^"]*)"/g)].map((m) => m[1]);
    assert.ok(soloNostri.length >= 15, 'pochi elementi trovati: la prova non sta guardando niente');
    await apri({ senza: soloNostri });
    schermo.apriMessaggi({ privata: true, nome: 'Luca', posta: {} });
    schermo.chiudiMessaggi();
    assert.equal(stato(), '');
});

/* ------------------------------------------------------------------ */
/* Sul telefono                                                         */
/* ------------------------------------------------------------------ */

test('telefono: quello che arriva si vede nel fumetto, e aprendo il pannello il conto torna a zero', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('Ciao Anna');
    assert.deepEqual([visibile('messaggioArrivato'), el('messaggioArrivatoTesto').textContent], [true, 'Ciao Anna']);
    assert.deepEqual([visibile('messaggiNuovi'), el('messaggiNuovi').textContent], [true, '1']);
    assert.equal(el('messaggiBtn').getAttribute('aria-label'), 'Messaggi, da leggere: 1');
    assert.equal(el('messaggiAnnuncio').textContent, 'Luca scrive: Ciao Anna');
    assert.equal(el('messaggiAnnuncio').getAttribute('aria-live'), 'polite', 'chi non vede lo schermo non lo sente');
    await passano(10_000);
    assert.equal(visibile('messaggioArrivato'), false, 'il fumetto se ne va da solo');
    assert.equal(visibile('messaggiNuovi'), true, 'il numero no');

    pagina.finestra.scrollY = 70;
    tocca('messaggiBtn');
    assert.deepEqual([stato(), pagina.documento.activeElement.id, pagina.finestra.scrollY], ['aperti', 'messaggioInput', 0]);
    assert.equal(visibile('messaggiNuovi'), false);
    assert.equal(el('messaggiBtn').getAttribute('aria-expanded'), 'true');
    await lui.scrive('Ci sei?');
    assert.deepEqual([visibile('messaggioArrivato'), visibile('messaggiNuovi')], [false, false], 'col pannello aperto si legge li\'');
    assert.deepEqual(righe(), ['Luca: |Ciao Anna|', 'Luca: |Ci sei?|']);
    el('messaggi').succede('keydown', { key: 'Escape' });
    assert.deepEqual([stato(), pagina.documento.activeElement.id, pagina.finestra.scrollY], ['si', 'messaggiBtn', 70]);
});

test('telefono: toccando il fumetto si aprono i messaggi, e la crocetta li chiude', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('Ciao');
    tocca('messaggioArrivato');
    assert.deepEqual([stato(), visibile('messaggioArrivato')], ['aperti', false]);
    tocca('messaggiChiudi');
    assert.equal(stato(), 'si');
});

test('telefono: chi scrive troppo non disturba: dopo tre fumetti cresce solo il numero', async () => {
    await apri();
    const lui = await siede();
    for (const t of ['uno', 'due', 'tre', 'quattro', 'cinque']) await lui.scrive(t);
    assert.deepEqual([el('messaggioArrivatoTesto').textContent, el('messaggiNuovi').textContent], ['tre', '5']);
    assert.equal(colpi, 1, 'un suono ogni dieci secondi, non uno per messaggio');
    for (let i = 0; i < 6; i++) await lui.scrive('ancora');
    assert.equal(el('messaggiNuovi').textContent, '9+');
    assert.equal(colpi, 1);
});

test('telefono: si apre sul primo messaggio non letto, e poi si segue l\'ultimo', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('gia\' letto');
    tocca('messaggiBtn');
    el('messaggi').succede('keydown', { key: 'Escape' });
    for (const t of ['uno', 'due']) await lui.scrive(t);
    tocca('messaggiBtn');
    const elenco = el('messaggiElenco');
    assert.deepEqual([elenco.scrollTop, elenco.stile['--da-leggere']], [40, '80px']);
    await lui.scrive('tre');
    assert.deepEqual([elenco.scrollTop, elenco.stile['--da-leggere']], [120, '40px']);
});

test('telefono: il tempo del fumetto non corre mentre la pagina non si vede', async () => {
    await apri();
    const lui = await siede();
    pagina.documento.hidden = true;
    await lui.scrive('Torno subito');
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
    await lui.scrive('uno');
    await passano(7_000);
    await lui.scrive('due');
    await passano(5_000);
    assert.equal(visibile('messaggioArrivato'), true);
});

test('telefono: mandato il messaggio si torna a giocare, e «Inviato» si dice solo quando e\' vero', async () => {
    await apri();
    const lui = await siede();
    lui.prende = false;
    tocca('messaggiBtn');
    await manda('  Bella   partita ');
    assert.deepEqual(lui.miei, [{ testo: 'Bella partita' }]);
    assert.deepEqual([stato(), el('messaggioInput').value, el('messaggiBtnTesto').textContent], ['si', '', 'Messaggi'], 'lui non l\'ha ancora preso');
    assert.deepEqual(righe(), ['Tu: |Bella partita|'], 'quello che si e\' scritto si rilegge subito');
    lui.prende = true;
    await passano(10_000);
    assert.deepEqual(avvisi(), ['Il tuo messaggio non è ancora arrivato.']);
    assert.deepEqual(righe(), ['Tu: |Bella partita|Non ancora arrivato']);

    await apri();
    await siede();
    tocca('messaggiBtn');
    await manda('Ciao');
    assert.equal(el('messaggiBtnTesto').textContent, 'Inviato');
    assert.equal(el('messaggiAnnuncio').textContent, 'Messaggio inviato');
    await passano(2_000);
    assert.equal(el('messaggiBtnTesto').textContent, 'Messaggi');
    assert.deepEqual(avvisi(), []);
});

test('telefono: un messaggio rifiutato si dice, e un campo vuoto non fa niente', async () => {
    await apri();
    const lui = await siede();
    tocca('messaggiBtn');
    await manda('   ');
    assert.deepEqual([stato(), righe()], ['aperti', []]);
    lui.guasto = true;
    await manda('Ciao');
    assert.deepEqual([avvisi(), righe()], [[], ['Tu: |Ciao|']], 'un «no» puo\' essere il doppione di un messaggio arrivato: prima si guarda');
    await passano(3_000);
    assert.deepEqual(avvisi(), ['Messaggio non inviato. Riprova.']);
    assert.deepEqual(righe(), ['Tu: |Ciao|Non inviato']);
});

test('telefono: se l\'altro se ne va prima di prendere il messaggio, l\'avviso dice perche\'', async () => {
    for (const [nome, chi] of [['Luca', 'Luca'], ['Giocatore_AB12', 'L\'avversario']]) {
        await apri();
        const lui = await siede({ nome });
        lui.prende = false;
        tocca('messaggiBtn');
        await manda('Ciao');
        lui.esce();
        assert.deepEqual(avvisi(), [`Forse il tuo messaggio non è arrivato. ${chi} non riceve più messaggi.`]);
        assert.deepEqual(righe(), ['Tu: |Ciao|Forse non arrivato']);
        await passano(5_000);
        assert.equal(avvisi().length, 1, 'un avviso lungo sparisce prima che si finisca di leggerlo');
        await passano(1_000);
        assert.equal(avvisi().length, 0);
    }
    // Mai partito: lo stesso avviso, ma certo
    await apri();
    const lui = await siede();
    lui.prende = false;
    for (const t of ['uno', 'due']) { tocca('messaggiBtn'); await manda(t); }
    lui.esce();
    assert.deepEqual(avvisi(), ['Messaggio non inviato. Luca non riceve più messaggi.']);
    assert.deepEqual(righe(), ['Tu: |uno|Forse non arrivato', 'Tu: |due|Non inviato']);
    // Ha ricaricato la pagina, ed e' di nuovo li'
    await apri();
    const altro = await siede();
    altro.prende = false;
    tocca('messaggiBtn');
    await manda('Ciao');
    altro.apre();
    assert.deepEqual([avvisi(), righe()], [['Forse il tuo messaggio non è arrivato.'], ['Tu: |Ciao|Forse non arrivato']]);
});

test('telefono: mandato col dito il bottone non resta col bordo acceso, con la tastiera si\'', async () => {
    await apri();
    await siede();
    for (const [detail, bordo] of [[1, false], [0, undefined]]) {
        el('messaggiBtn').succede('click', { detail });
        el('messaggioInput').focus();
        await manda('Ciao');
        assert.equal(pagina.documento.activeElement.id, 'messaggiBtn');
        assert.deepEqual(el('messaggiBtn').comeIlFuoco, { preventScroll: true, ...(bordo === false && { focusVisible: false }) });
    }
});

test('telefono: un altro tocco sul bottone richiude il pannello, e quello che si scriveva resta', async () => {
    await apri();
    await siede();
    pagina.finestra.scrollY = 70;
    tocca('messaggiBtn');
    el('messaggioInput').value = 'mezza fra';
    tocca('messaggiBtn');
    assert.deepEqual([stato(), el('messaggiBtn').getAttribute('aria-expanded'), pagina.finestra.scrollY, el('messaggioInput').value], ['si', 'false', 70, 'mezza fra']);
});

test('telefono: toccando la scacchiera mentre si scrive ci si ferma li\', senza muovere pezzi', async () => {
    await apri();
    await siede();
    pagina.finestra.scrollY = 70;
    tocca('messaggiBtn');
    el('messaggioInput').value = 'mezza fra';
    let tocco = tocca('boardWrapper', 'touchstart');
    assert.deepEqual([tocco.fermato, tocco.sparito, stato(), el('messaggioInput').value], [true, true, 'si', 'mezza fra']);
    assert.equal(pagina.finestra.scrollY, 0, 'la pagina non si muove: sotto il dito resta la stessa casa');
    // Pannello chiuso, o aperto senza scrivere: il tocco arriva alla scacchiera
    tocco = tocca('boardWrapper', 'touchstart');
    assert.deepEqual([tocco.fermato, tocco.sparito], [false, false]);
    tocca('messaggiBtn');
    el('messaggi').focus();
    tocco = tocca('boardWrapper', 'mousedown');
    assert.deepEqual([tocco.fermato, tocco.sparito, stato()], [false, false, 'si']);
    // La scacchiera sta dentro boardWrapper: senza capture il tocco arriva prima a lei, e la mossa parte
    assert.match(leggi('src/ui/messaggi.js'), /el\('boardWrapper'\)\.addEventListener\([\s\S]+?\}, \{ capture: true, passive: false \}\);/);
});

test('telefono: quando torna la barra degli indirizzi l\'elenco non si muove, girando lo schermo si\'', async () => {
    await apri();
    const lui = await siede();
    for (const t of ['uno', 'due', 'tre']) await lui.scrive(t);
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
        assert.deepEqual(el('messaggioInput').comeIlFuoco, { preventScroll: scale === 1 }, `ingrandita ${scale}`);
        tocca('messaggiChiudi');
    }
});

test('la stessa frase due volte: l\'annuncio cambia, o certi lettori di schermo non la ridicono', async () => {
    await apri();
    const lui = await siede();
    const detti = [];
    for (let i = 0; i < 3; i++) { await lui.scrive('Bella mossa!'); detti.push(el('messaggiAnnuncio').textContent); }
    assert.deepEqual(detti.map((d) => d.trim()), Array(3).fill('Luca scrive: Bella mossa!'));
    assert.ok(detti[0] !== detti[1] && detti[1] !== detti[2]);
});

/* ------------------------------------------------------------------ */
/* Un dito gia' partito non tocca quello che gli compare sotto          */
/* ------------------------------------------------------------------ */

test('tocchi svelti: due sul fumetto aprono i messaggi, e non mandano la frase che ci compare sotto', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('Ciao');
    dito(el('messaggioArrivato'));
    await passano(300);
    dito(frase(0));
    assert.equal(dito(el('messaggiInvia')).fermato, true, '«Invia» non deve far partire quello che si stava scrivendo');
    dito(el('messaggiBtn'));
    assert.deepEqual([lui.miei, stato()], [[], 'aperti'], 'anche due tocchi svelti sul bottone aprono, e basta');
    // Un tasto non punta da nessuna parte: vale subito
    frase(1).succede('click', { detail: 0 });
    await passano(1000);
    assert.deepEqual([lui.miei, stato()], [[{ frase: 'cipenso' }], 'si']);
    // Passato mezzo secondo, un tocco e' un tocco
    dito(el('messaggiBtn'));
    await passano(500);
    dito(frase(0));
    await passano(100);
    assert.deepEqual(lui.miei.slice(1), [{ frase: 'bellamossa' }]);
    // E cosi' a ogni apertura, anche se intanto non e' cambiato niente
    for (let i = 0; i < 2; i++) {
        dito(el('messaggiBtn'));
        dito(frase(0));
        assert.deepEqual([lui.miei.length, stato()], [2, 'aperti']);
        await passano(1000);
        tocca('messaggiChiudi');
    }
});

test('tocchi svelti: un tocco che non vale non toglie il fuoco al campo, o la tastiera del telefono si chiude', async () => {
    await apri();
    await siede();
    dito(el('messaggiBtn'));
    for (const pezzo of [el('messaggiInvia'), frase(0)]) {
        assert.equal(pezzo.succede('mousedown', { detail: 1 }).fermato, true);
    }
    await passano(500);
    assert.equal(el('messaggiInvia').succede('mousedown', { detail: 1 }).fermato, false);
});

test('tocchi svelti: un messaggio che arriva sposta le frasi, e quello che si tocca in quel momento non parte', async () => {
    await apri();
    const lui = await siede();
    el('messaggiElenco').massimo = 80; // due righe, poi scorre
    tocca('messaggiBtn');
    await lui.scrive('uno');
    lui.manda('due');
    dito(frase(0));
    assert.deepEqual(lui.miei, []);
    await passano(1001);
    // L'elenco e' pieno: scorre lui, le frasi restano dove sono. Chi scrive tanto non ci deve fermare
    lui.manda('tre');
    dito(frase(0));
    await passano(100);
    assert.deepEqual(lui.miei, [{ frase: 'bellamossa' }]);
});

test('tocchi svelti: un messaggio nel foglio dell\'esito non sposta i bottoni, e se li sposta il tocco non vale', async () => {
    await apri();
    const lui = await siede();
    finita();
    const dove = () => el('modalMenuBtn').getBoundingClientRect().top;
    const prima = dove();
    lui.manda('Bella partita!');
    assert.deepEqual([dove(), el('gameOverModal').scrollTop], [prima, 40], '«Torna al menu» diventa «Gioca ancora» sotto il dito');
    assert.equal(dito(el('modalMenuBtn')).fermato, false, 'non si e\' mosso niente: il tocco vale');

    // Sul computer un foglio corto sta al centro e non ha niente da scorrere
    await apri({ largo: 1280 });
    const altro = await siede();
    finita();
    Object.defineProperty(el('gameOverModal'), 'scrollTop', { get: () => 0, set() {} });
    altro.manda('Bella partita!');
    assert.equal(dito(el('modalMenuBtn')).sparito, true);
    assert.equal(el('modalMenuBtn').succede('click', { detail: 0 }).sparito, false, 'un tasto vale sempre');
    await passano(500);
    assert.equal(dito(el('modalMenuBtn')).sparito, false);
});

test('tocchi svelti: a chi sta scrivendo compare «Gioca ancora» sotto le dita, e non deve partire', async () => {
    for (const [come, scrive, vale] of [['dal telefono', () => tocca('messaggiBtn'), false], ['dal computer', () => el('messaggioInput').focus(), false], ['chi non scriveva', () => {}, true]]) {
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

test('tavoletta di traverso: toccando la scacchiera si toglie la tastiera, e il pezzo non si muove', async () => {
    await apri({ largo: 1180, dita: true });
    await siede();
    el('messaggioInput').focus();
    const tocchi = ['touchstart', 'touchstart'].map((tipo) => { const t = tocca('boardWrapper', tipo); return [t.fermato, t.sparito, pagina.documento.activeElement.tagName]; });
    assert.deepEqual(tocchi, [[true, true, 'BODY'], [false, false, 'BODY']], 'il tocco dopo muove');
    // Un computer ha la tastiera vera, anche quando lo schermo si tocca: il primo tocco muove
    await apri({ largo: 1280 });
    await siede();
    el('messaggioInput').focus();
    for (const tipo of ['touchstart', 'mousedown']) assert.equal(tocca('boardWrapper', tipo).sparito, false, tipo);
    assert.equal(pagina.documento.activeElement.id, 'messaggioInput');
});

/* ------------------------------------------------------------------ */
/* Sul computer, le impostazioni, la fine della partita                 */
/* ------------------------------------------------------------------ */

test('computer: si legge subito nell\'elenco, e mentre si scrive il fuoco resta nel campo', async () => {
    await apri({ largo: 1280 });
    const lui = await siede();
    await lui.scrive('Ciao');
    assert.deepEqual([visibile('messaggioArrivato'), visibile('messaggiNuovi')], [false, false]);
    assert.equal(colpi, 1);
    el('messaggioInput').focus();
    await manda('Ciao a te');
    assert.deepEqual([stato(), pagina.documento.activeElement.id, el('messaggiBtnTesto').textContent], ['si', 'messaggioInput', 'Messaggi']);
    assert.deepEqual(righe(), ['Luca: |Ciao|', 'Tu: |Ciao a te|']);
    assert.deepEqual(el('messaggiElenco').children.map((r) => r.dataset.mio), ['', '1'], 'non si distingue chi ha scritto cosa');
});

test('computer: «Non ancora arrivato» e la nota di chi se n\'e\' andato non coprono l\'ultimo messaggio', async () => {
    // Sul computer non c'e' l'avviso: se l'elenco non scorre, chi scrive crede che sia arrivato
    await apri({ largo: 1280 });
    const lui = await siede();
    const scorre = async (cosa) => { el('messaggiElenco').scrollTop = 'ferma'; await cosa(); return el('messaggiElenco').scrollTop !== 'ferma'; };
    lui.prende = false;
    await manda('Ci sei?');
    assert.deepEqual([await scorre(() => passano(10_000)), righe()], [true, ['Tu: |Ci sei?|Non ancora arrivato']]);
    assert.equal(el('messaggiAnnuncio').textContent, 'Non ancora arrivato: Ci sei?', 'chi non vede lo schermo crede che sia arrivato');

    await apri({ largo: 1280 });
    const altro = await siede();
    await altro.scrive('Devo scappare, ciao!');
    assert.deepEqual([await scorre(() => altro.esce()), el('messaggiNota').textContent], [true, 'Luca non riceve più messaggi.']);
    // Se non c'e' niente di nuovo da leggere non si muove: chi rilegge resta dov'e'
    assert.equal(await scorre(() => altro.apre()), false);
});

test('computer: con quattro messaggi in attesa «Invia» si spegne', async () => {
    await apri({ largo: 1280 });
    const lui = await siede();
    lui.prende = false;
    for (const t of ['uno', 'due', 'tre', 'quattro']) await manda(t);
    assert.equal(el('messaggiInvia').disabled, true);
});

test('messaggi spenti: vale subito e per le prossime partite, e l\'altro lo vede', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('brutta parola');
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
    await lei.scrive('eccoti');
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
    await lui.scrive('Devo andare');
    lui.esce();
    assert.equal(stato(), 'si', 'c\'e\' ancora un messaggio da leggere');
    tocca('messaggiBtn');
    assert.equal(el('messaggiNota').textContent, 'Luca non riceve più messaggi.');
    assert.equal(el('messaggiInvia').disabled, true);
    assert.ok(el('messaggiFrasi').children.every((f) => f.disabled));
    assert.equal(pagina.documento.activeElement.id, 'messaggi', 'la tastiera non si apre per un campo che non manda');
    assert.equal(el('messaggi').getAttribute('tabindex'), '-1', 'senza, il browser non gli da\' il fuoco');
});

test('se l\'altro smette mentre gli si scrive il primo messaggio, il pannello resta e dice perche\'', async () => {
    // Succede quando ricarica la pagina: pannello e tastiera sparivano a meta' di una parola
    await apri();
    const lui = await siede();
    tocca('messaggiBtn');
    el('messaggioInput').value = 'Ciao Luca, come st';
    lui.esce();
    assert.deepEqual([stato(), el('messaggiNota').textContent, el('messaggioInput').value, el('messaggiInvia').disabled], ['aperti', 'Luca non riceve più messaggi.', 'Ciao Luca, come st', true]);
    tocca('messaggiChiudi');
    lui.apre();
    lui.esce();
    assert.equal(stato(), 'si', 'col pannello chiuso quello che si scriveva si ritrova');
    lui.apre();
    assert.deepEqual([stato(), el('messaggiInvia').disabled], ['si', false]);
});

test('fine partita: un saluto arrivato un attimo prima si legge nel foglio, che copre tutto il resto', async () => {
    for (const largo of [390, 1280]) {
        await apri({ largo });
        const lui = await siede();
        await lui.scrive('Devo andare, scusa!');
        finita();
        assert.deepEqual([visibile('modalMessaggio'), el('modalMessaggio').textContent, visibile('messaggioArrivato')], [true, 'Luca: Devo andare, scusa!', false], `largo ${largo}`);
        // La partita dopo il foglio e' pulito
        await siede({ nome: 'Sara' });
        finita();
        assert.equal(visibile('modalMessaggio'), false);
    }
    // Quello di prima si e' gia' letto
    await apri();
    const lui = await siede();
    await lui.scrive('Ciao');
    await passano(10_000);
    finita();
    assert.equal(visibile('modalMessaggio'), false);
    // Il fumetto e' ancora li' perche' la pagina non si vedeva: allora non l'ha letto nessuno
    await apri();
    const altro = await siede();
    pagina.documento.hidden = true;
    await altro.scrive('Torno subito');
    await passano(60_000);
    finita();
    assert.equal(visibile('modalMessaggio'), true);
});

test('fine partita: i messaggi continuano, e il foglio dell\'esito li mostra', async () => {
    await apri();
    const lui = await siede();
    tocca('messaggiBtn');
    el('messaggioInput').value = 'stavo scriv';
    finita();
    assert.deepEqual([stato(), el('messaggioInput').value], ['si', 'stavo scriv']);
    assert.deepEqual([visibile('modalScriviBtn'), el('modalScriviBtn').textContent, visibile('challengeFriendBtn')], [true, 'Scrivi a Luca', false]);
    await lui.scrive('Bella partita!');
    assert.deepEqual([visibile('modalMessaggio'), el('modalMessaggio').textContent], [true, 'Luca: Bella partita!']);
    assert.equal(visibile('messaggioArrivato'), false, 'il fumetto sta sotto il foglio');
    tocca('modalScriviBtn');
    assert.deepEqual([visibile('gameOverModal'), stato(), pagina.documento.activeElement.id], [false, 'aperti', 'messaggioInput']);
    schermo.chiudiMessaggi();
    assert.deepEqual([stato(), visibile('modalScriviBtn'), visibile('challengeFriendBtn'), el('messaggioInput').value, lui.chiusa], ['', false, true, '', 1]);
});

test('fine partita: chi sta scrivendo non fa partire un\'altra partita con lo spazio', async () => {
    const { concludiPartita } = await import('../src/ui/gameover.js');
    const { chiudiFoglio } = await import('../src/ui/fogli.js');
    await apri();
    await siede();
    pagina.finestra.dispatchEvent = (evento) => pagina.finestra.succede(evento.type, { detail: evento.detail });
    tocca('messaggiBtn'); // il fuoco e' nel campo
    concludiPartita();
    assert.equal(pagina.documento.activeElement.id, 'modalOutcomeTitle');
    assert.equal(el('modalOutcomeTitle').getAttribute('tabindex'), '-1', 'senza, il browser non gli da\' il fuoco');
    // Chiuso il foglio, il fuoco torna su qualcosa che si vede: il campo sta nel pannello, e il pannello si e' chiuso
    chiudiFoglio('gameOverModal');
    assert.equal(pagina.documento.activeElement.id, 'messaggiBtn');
});

test('fine partita: con uno sconosciuto resta «Sfida un amico»', async () => {
    await apri();
    const lui = await siede({ privata: false, nome: 'Giocatore_AB12' });
    finita();
    assert.deepEqual([visibile('modalScriviBtn'), visibile('challengeFriendBtn')], [false, true]);
    await lui.scrive({ frase: 'bengiocato' });
    assert.equal(el('modalMessaggio').textContent, 'L\'avversario: Ben giocato!');
});

test('la partita dopo comincia pulita: niente della conversazione di prima', async () => {
    await apri();
    const primo = await siede({ nome: 'Luca' });
    await primo.scrive('segreto fra noi');
    const secondo = await siede({ nome: 'Sara' });
    assert.equal(primo.chiusa, 1);
    assert.deepEqual([righe(), visibile('messaggiNuovi'), visibile('messaggioArrivato'), el('messaggiTitolo').textContent], [[], false, false, 'Messaggi con Sara']);
    await primo.scrive('ci sei ancora?');
    assert.deepEqual(righe(), [], 'chi si e\' lasciato non arriva piu\'');
    await secondo.scrive('Ciao!');
    assert.deepEqual(righe(), ['Sara: |Ciao!|']);
});

test('i caratteri di comando nel testo restano testo', async () => {
    // Una parola lunga va a capo: l'elenco nasconde quello che esce di lato
    assert.match(leggi('src/css/styles.css'), /\.zu-messaggio__testo \{[^}]*overflow-wrap: anywhere;/);
    // La pagina finta si ferma da sola se qualcuno usa innerHTML
    await apri();
    const lui = await siede({ nome: '<b>Zoe</b>' });
    await lui.scrive('<img src=x onerror=alert(1)>');
    assert.deepEqual(righe(), ['<b>Zoe</b>: |<img src=x onerror=alert(1)>|']);
    assert.equal(el('messaggioArrivatoTesto').textContent, '<img src=x onerror=alert(1)>');
});

test('chi scrive in arabo o in ebraico si legge da destra: nell\'elenco, nel fumetto, nel campo e nel foglio dell\'esito', async () => {
    await apri();
    const lui = await siede();
    await lui.scrive('أهلا Luca كيف حالك؟');
    assert.equal(el('messaggiElenco').children[0].children[1].dir, 'auto');
    assert.deepEqual(['messaggioArrivatoTesto', 'messaggioInput'].map((id) => el(id).getAttribute('dir')), ['auto', 'auto']);
    // Nel foglio c'e' anche il nome: le parole stanno in un pezzo loro, o il browser mescola i due versi
    finita();
    assert.deepEqual(el('modalMessaggio').children.map((f) => [f.tagName, f.textContent]), [['#TESTO', 'Luca: '], ['BDI', 'أهلا Luca كيف حالك؟']]);
});

test('messaggi: la pagina li accende, e il foglio di stile li mostra quando lo dice il modulo', () => {
    assert.match(leggi('src/main.js'), /\n\s*setupMessaggi\(\);/);
    assert.ok(leggi('src/ui/messaggi.js').includes("'(min-width: 900px)'"), 'per il modulo e per il foglio di stile «computer» non e\' lo stesso schermo');
    const stile = leggi('src/css/styles.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
    const ONLINE = 'body:is([data-messaggi="si"], [data-messaggi="aperti"])';
    for (const pezzo of [
        '.zu-messaggi, .zu-messaggi-btn, .zu-fumetto { display: none; }',
        `${ONLINE} .zu-messaggi-btn { display: inline-flex;`,
        'body[data-messaggi="aperti"] .zu-messaggi { position: fixed; inset: 0 0 auto; z-index: 45; display: grid;',
        `@media (min-width: 900px) { ${ONLINE} .zu-messaggi { display: block;`
    ]) assert.ok(stile.includes(pezzo), `i messaggi non si vedono piu\' come devono: ${pezzo}`);
    // Col testo ingrandito le frasi vanno a capo, e il bottone va sotto «Tocca a te»: prima uscivano dai bordi
    for (const pezzo of ['.zu-messaggi__frasi { display: flex; flex-wrap: wrap;', '.zu-frase { flex: 1 1 30%;', 'body[data-online="1"] .zu-stato__testi { min-width: min-content; }']) assert.ok(stile.includes(pezzo), `testo ingrandito: ${pezzo}`);
    assert.match(stile, /\.zu-frase \{[^}]*white-space: nowrap;/);
    // I bottoni del foglio li tiene fermi il modulo: se lo fa anche il browser si muovono due volte
    assert.match(stile, /\.zu-esito \{[^}]*overflow-anchor: none;/);
});

test('online la riga tiene il posto del bottone: quando compare, «Abbandona» non si sposta sotto il dito', () => {
    assert.match(leggi('src/ui/comandi.js'), /document\.body\.dataset\.online = online \? '1' : '';/);
    assert.match(leggi('src/css/styles.css'), /body\[data-online="1"\] \.zu-stato \{[^}]*min-height: 48px;/);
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
    assert.equal(passi.fumetto, 'Ciao Anna');
    assert.deepEqual(passi.mandato.scritture, [['setDoc', 'CODICE/messaggi/lui', { da: 'io', privata: true, n: 1, testo: 'Ciao Luca' }]], 'non parte, o le regole lo rifiutano');
    assert.deepEqual(passi.uscita, { ascolti: [], scritture: [['setDoc', 'CODICE/messaggi/lui', { da: 'io', privata: true, n: 1 }], ['deleteDoc', 'CODICE/messaggi/io', null]] });
    assert.deepEqual(passi.colNero, { titolo: 'Messaggi con Luca', scritture: [['setDoc', 'CODICE/messaggi/io', { da: 'lui', privata: false, n: 0 }]] });
    assert.deepEqual(passi.paginaChiusa, [['deleteDoc', 'CODICE/messaggi/io', null]], 'pagina chiusa a partita finita: l\'altro scrive ancora a nessuno');
    assert.deepEqual(passi.guarda, { spettatore: true, ascolti: PARTITA, scritture: [] }, 'chi guarda la partita di altri due non legge e non scrive');
    assert.deepEqual(passi.postoStrano, { ascolti: PARTITA, scritture: [] });
    // Un guasto nei messaggi si scrive nella console, e si gioca lo stesso
    assert.deepEqual(passi.rotti, { mosse: ['e4'], avversario: 'Luca', errori: ['Errore nei messaggi: rotto', 'Errore nei messaggi: rotto'], uscita: [] });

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

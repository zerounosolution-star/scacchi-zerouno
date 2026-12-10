/**
 * L'INVITO CON TUTTE LE APP (9 e 10 dicembre 2026)
 *
 *   npm test
 *
 * Richiesta del titolare:
 *   «codivisione della partita soltanto tramite whatsapp, un che usa altri
 *    app non riesce invitare»
 *
 * Cosa succedeva, provato nel banco con Chrome:
 *   - sul telefono, nel browser normale, «Altre app» apriva il foglio di
 *     condivisione e funzionava;
 *   - dove quel foglio non c'e' (certe app, il computer) restavano WhatsApp
 *     e «Copia il link»;
 *   - e la copia diceva «copiato» anche quando non riusciva.
 *
 * Adesso:
 *   - col foglio del telefono resta «Altre app», con la sua icona;
 *   - senza, o dentro Facebook e Instagram su Android (il foglio puo' essere
 *     quello di Meta), una riga con le altre strade: copia, Telegram, SMS
 *     (solo sul telefono) ed email, ognuna col messaggio gia' scritto;
 *   - la copia dice la verita', e se non riesce mostra il link intero, gia'
 *     selezionato, con l'istruzione attaccata.
 *
 * Qui si prova la funzione vera su una pagina finta: niente browser. Le
 * misure del riquadro (altezza, scritte nei bottoni) le fa il banco.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');
const pagina = leggi('index.html');
// Senza i commenti: una regola chiusa in un commento non vale
const stile = leggi('src/css/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

/* ------------------------------------------------------------------ */
/* Una pagina finta, con solo quello che il codice tocca               */
/* ------------------------------------------------------------------ */

/** Chi ascolta gli eventi (la pagina e la finestra), con gli eventi mandati a mano. */
function ascoltatore() {
    const chi = {};
    return {
        addEventListener: (tipo, fn) => { (chi[tipo] ||= new Set()).add(fn); },
        removeEventListener: (tipo, fn) => { chi[tipo]?.delete(fn); },
        manda(tipo) { for (const fn of [...(chi[tipo] || [])]) fn({ type: tipo }); },
        quanti: (tipo) => chi[tipo]?.size ?? 0
    };
}

class Finto {
    constructor(id = '', tag = 'div') {
        this.id = id;
        this.tagName = tag.toUpperCase();
        this.classi = new Set();
        this.ascolti = {};
        this.href = '';
        this.value = '';
        this.testo = '';
        this.scritture = 0;
        this.style = {};
        this.dataset = {};
        this.figli = [];
        this.attributi = {};
        this.fuoco = 0;
        this.selezione = null;
    }
    get classList() {
        const c = this.classi;
        return {
            add: (...nomi) => nomi.forEach((n) => c.add(n)),
            remove: (...nomi) => nomi.forEach((n) => c.delete(n)),
            contains: (n) => c.has(n),
            toggle: (n, forza) => {
                const vuole = forza === undefined ? !c.has(n) : Boolean(forza);
                if (vuole) c.add(n); else c.delete(n);
                return vuole;
            }
        };
    }
    get textContent() { return this.testo; }
    set textContent(v) { this.testo = String(v); this.scritture++; }
    addEventListener(tipo, fn) { (this.ascolti[tipo] ||= []).push(fn); }
    async clic() { for (const fn of this.ascolti.click || []) await fn({ preventDefault() {} }); }
    focus() { this.fuoco++; globalThis.document.activeElement = this; }
    select() { this.selezione = [0, this.value.length]; }
    setSelectionRange(da, a) { this.selezione = [da, a]; }
    setAttribute(k, v) { this.attributi[k] = v; }
    removeAttribute(k) { delete this.attributi[k]; }
    append(...f) { this.figli.push(...f); }
    appendChild(f) { this.figli.push(f); return f; }
    removeChild(f) { this.figli = this.figli.filter((x) => x !== f); return f; }
    remove() {}
}

const ID_INVITO = ['matchmakingOverlay', 'inviteWhatsappLink', 'shareInviteBtn', 'inviteAltreStrade', 'inviteCopyBtn',
    'inviteTelegramLink', 'inviteSmsLink', 'inviteEmailLink', 'inviteLinkAiuto', 'inviteLinkField',
    'waitingRoomCodeDisplay', 'toastContainer', 'shareLinkText', 'shareCopyBtn', 'shareNativeBtn', 'shareWhatsappLink'];

const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const FACEBOOK_ANDROID = `${CHROME_ANDROID} [FB_IAB/FB4A;FBAV/541.0.0.0.1;]`;
const INSTAGRAM_ANDROID = `${CHROME_ANDROID} Instagram 410.0.0.0.10 Android (34/14; 420dpi; 1080x2340; samsung; SM-S911B)`;
const MESSENGER_ANDROID = `${CHROME_ANDROID} [FBAN/MESSENGER;FBAV/520.0.0.0.1;]`;
const INSTAGRAM_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 410.0.0.10 (iPhone15,2; iOS 18_6)';
const COMPUTER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

let el;          // gli elementi della pagina finta, per id
let scelta;      // la selezione del testo
let appunti;     // cosa c'e' negli appunti
let comportamento;

/**
 * Prepara la pagina finta.
 * @param {object} o
 * @param {boolean} o.dito          lo schermo si tocca col dito
 * @param {'si'|'no'|'rifiuta'|'annulla'|'occupato'} o.foglio  il foglio di condivisione del telefono
 * @param {'si'|'no'|'manca'} o.appuntiNuovi  navigator.clipboard
 * @param {'si'|'no'|'errore'|'boh'} o.copiaVecchia document.execCommand('copy'); «boh» risponde undefined
 * @param {string} o.piattaforma   navigator.platform
 * @param {string} o.agente        navigator.userAgent
 */
function ambiente({
    dito = true, foglio = 'no', appuntiNuovi = 'si', copiaVecchia = 'no',
    piattaforma = 'Win32', agente = dito ? CHROME_ANDROID : COMPUTER
} = {}) {
    comportamento = { condivisi: [], scritti: [], comandi: [], casella: null };
    appunti = null;
    el = new Map(ID_INVITO.map((id) => [id, new Finto(id)]));
    for (const id of ['inviteAltreStrade', 'inviteLinkAiuto', 'inviteLinkField']) el.get(id).classList.add('hidden');
    el.get('waitingRoomCodeDisplay').textContent = 'ZUAB12';
    scelta = { pezzi: [], removeAllRanges() { this.pezzi = []; }, addRange(r) { this.pezzi.push(r); } };
    const corpo = new Finto('body');
    globalThis.document = {
        ...ascoltatore(),
        body: corpo,
        activeElement: null,
        visibilityState: 'visible',
        getElementById: (id) => el.get(id) ?? null,
        createElement: (tag) => new Finto('', tag),
        createRange: () => ({ el: null, selectNodeContents(nodo) { this.el = nodo; } }),
        execCommand(comando) {
            comportamento.comandi.push(comando);
            comportamento.casella = corpo.figli.at(-1) ?? null;
            if (copiaVecchia === 'errore') throw new Error('niente');
            if (copiaVecchia === 'boh') return undefined;
            if (copiaVecchia !== 'si') return false;
            // Come il browser: copia solo il testo selezionato di chi ha il fuoco
            const a = globalThis.document.activeElement;
            const tutto = a && a.selezione && a.selezione[0] === 0 && a.selezione[1] === a.value.length;
            if (!tutto) return false;
            appunti = a.value;
            return true;
        }
    };
    globalThis.window = {
        ...ascoltatore(),
        matchMedia: (q) => ({ matches: q === '(pointer: coarse)' ? dito : false }),
        getSelection: () => scelta
    };
    const nav = { platform: piattaforma, userAgent: agente };
    if (foglio !== 'no') {
        nav.share = async (dati) => {
            comportamento.condivisi.push(dati);
            if (foglio === 'rifiuta') throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
            if (foglio === 'annulla') throw Object.assign(new Error('chiuso'), { name: 'AbortError' });
            if (foglio === 'occupato') throw Object.assign(new Error('gia aperto'), { name: 'InvalidStateError' });
        };
    }
    if (appuntiNuovi !== 'manca') {
        nav.clipboard = {
            async writeText(t) {
                comportamento.scritti.push(t);
                if (appuntiNuovi === 'no') throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
                appunti = t;
            }
        };
    }
    // Da Node 21 navigator esiste gia', e si sostituisce cosi'
    Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });
}

/**
 * Il tempo finto: setTimeout, clearTimeout e Date.now si fanno avanzare a
 * mano. Una volta sola per prova: alla fine torna l'orologio vero.
 */
function tempoFinto(t) {
    const veri = [globalThis.setTimeout, globalThis.clearTimeout, Date.now];
    let ora = 0;
    let n = 0;
    const coda = new Map();
    globalThis.setTimeout = (fn, ms = 0) => { coda.set(++n, { fn, quando: ora + ms }); return n; };
    globalThis.clearTimeout = (id) => { coda.delete(id); };
    Date.now = () => 1_800_000_000_000 + ora;
    t.after(() => { [globalThis.setTimeout, globalThis.clearTimeout, Date.now] = veri; });
    const avanza = (ms) => {
        const fine = ora + ms;
        for (;;) {
            const pronti = [...coda].filter(([, c]) => c.quando <= fine).sort((a, b) => a[1].quando - b[1].quando);
            if (!pronti.length) break;
            const [id, c] = pronti[0];
            coda.delete(id);
            ora = c.quando;
            c.fn();
        }
        ora = fine;
    };
    /** Il telefono con un'altra app davanti: l'orologio va, i timer stanno fermi. */
    avanza.dorme = (ms) => { ora += ms; };
    return avanza;
}

const toast = () => el.get('toastContainer').figli;
const avvisi = () => toast().map((t) => t.figli[1].textContent);

// I moduli si caricano dopo la pagina finta
ambiente();
const { SITE_URL } = await import('../src/config/app.config.js');
const { copiaTesto, copyTextToClipboard } = await import('../src/core/utils.js');
const invito = await import('../src/online/invite.js');
const { preparaInvito, setupCondividi, puoCondividere, apriCondividi } = await import('../src/ui/condividi.js');
const { inviteLink, inviteMessage, INVITE_TEXT, INVITE_SUBJECT, whatsappLink, telegramLink, smsLink, emailLink } = invito;

/* ------------------------------------------------------------------ */
/* I link delle altre app                                               */
/* ------------------------------------------------------------------ */

const LINK = 'https://scacchi.zerounosolution.com/?stanza=ZUAB12';
const MESSAGGIO = inviteMessage(LINK);

test('telegram: il link della stanza e la frase, ognuno al suo posto', () => {
    const t = telegramLink(LINK);
    assert.ok(t.startsWith('https://t.me/share/url?'), t);
    const parti = new URL(t).searchParams;
    assert.equal(parti.get('url'), LINK);
    // Telegram mette il link sopra la frase: i due punti finali diventano un punto
    assert.equal(parti.get('text'), INVITE_TEXT.replace(/:\s*$/, '.'));
    assert.ok(!parti.get('text').endsWith(':'));
});

test('sms: il messaggio intero, nella forma che capiscono iPhone e Android', () => {
    const s = smsLink(MESSAGGIO);
    assert.ok(s.startsWith('sms:?&body='), s);
    assert.equal(new URL(s).searchParams.get('body'), MESSAGGIO);
    assert.equal(smsLink('a & b?'), 'sms:?&body=a%20%26%20b%3F', 'scritto in codice, non com e');
});

test('email: oggetto e messaggio, gli spazi come %20 e non come +', () => {
    const m = emailLink(INVITE_SUBJECT, MESSAGGIO);
    assert.ok(m.startsWith('mailto:?subject='), m);
    const parti = new URLSearchParams(m.slice('mailto:?'.length));
    assert.equal(parti.get('subject'), 'Ti sfido a scacchi');
    assert.equal(parti.get('body'), MESSAGGIO);
    // Nei programmi di posta il + resta un +: gli spazi vanno scritti %20 (RFC 6068)
    assert.ok(!m.includes('+'), m);
});

test('link: i caratteri speciali non rompono il messaggio', () => {
    const strano = 'a & b ? c # d = e : f';
    assert.equal(new URL(smsLink(strano)).searchParams.get('body'), strano);
    assert.equal(new URLSearchParams(emailLink(strano, strano).slice('mailto:?'.length)).get('body'), strano);
    assert.equal(new URL(telegramLink(strano, strano)).searchParams.get('url'), strano);
    for (const vuoto of [undefined, null, '']) {
        assert.doesNotThrow(() => { telegramLink(vuoto); smsLink(vuoto); emailLink(vuoto, vuoto); });
    }
});

/* ------------------------------------------------------------------ */
/* La copia dice la verita'                                             */
/* ------------------------------------------------------------------ */

test('copia: con gli appunti di oggi riesce, e non serve la strada vecchia', async () => {
    ambiente({ appuntiNuovi: 'si' });
    assert.equal(await copiaTesto('ciao'), true);
    assert.equal(appunti, 'ciao');
    assert.deepEqual(comportamento.comandi, []);
});

test('copia: se gli appunti di oggi rifiutano, prova quella vecchia', async () => {
    ambiente({ appuntiNuovi: 'no', copiaVecchia: 'si' });
    assert.equal(await copiaTesto('ciao'), true);
    assert.equal(appunti, 'ciao');
    assert.deepEqual(comportamento.comandi, ['copy']);
    // La casella nascosta: niente tastiera che sale, niente ingrandimento su iPhone, e poi sparisce
    assert.equal(comportamento.casella.attributi.readonly, '');
    assert.equal(comportamento.casella.style.fontSize, '16px');
    assert.equal(document.body.figli.length, 0, 'la casella nascosta deve sparire');
});

test('copia: se non riesce nessuna delle due, lo dice', async () => {
    for (const caso of [
        { appuntiNuovi: 'no', copiaVecchia: 'no' },
        { appuntiNuovi: 'manca', copiaVecchia: 'no' },
        { appuntiNuovi: 'manca', copiaVecchia: 'errore' },
        { appuntiNuovi: 'manca', copiaVecchia: 'boh' }
    ]) {
        ambiente(caso);
        assert.equal(await copiaTesto('ciao'), false, JSON.stringify(caso));
        assert.equal(appunti, null);
        assert.equal(document.body.figli.length, 0, 'la casella nascosta deve sparire');
    }
});

test('copia: fuori da https gli appunti di oggi non si usano', async () => {
    ambiente({ appuntiNuovi: 'si', copiaVecchia: 'si' });
    globalThis.isSecureContext = false;
    try {
        assert.equal(await copiaTesto('ciao'), true);
        assert.deepEqual(comportamento.scritti, []);
        assert.deepEqual(comportamento.comandi, ['copy']);
    } finally {
        delete globalThis.isSecureContext;
    }
});

test('copia: l avviso dice «copiato» solo quando e vero, e si distingue', async () => {
    ambiente({ appuntiNuovi: 'si' });
    assert.equal(await copyTextToClipboard('x', 'Fatto', 'Non riuscita'), true);
    assert.deepEqual(avvisi(), ['Fatto']);
    assert.equal(toast()[0].dataset.tone, 'gold');
    ambiente({ appuntiNuovi: 'no', copiaVecchia: 'no' });
    assert.equal(await copyTextToClipboard('x', 'Fatto', 'Non riuscita'), false);
    assert.deepEqual(avvisi(), ['Non riuscita']);
    assert.equal(toast()[0].dataset.tone, 'errore');
});

/* ------------------------------------------------------------------ */
/* Il riquadro dell'invito, nei diversi ambienti                        */
/* ------------------------------------------------------------------ */

const vista = (id) => !el.get(id).classList.contains('hidden');

test('invito: sul telefono col foglio di condivisione, «Altre app»', () => {
    for (const agente of [CHROME_ANDROID, INSTAGRAM_IPHONE]) {
        ambiente({ dito: true, foglio: 'si', agente });
        assert.equal(puoCondividere(), true, agente);
        preparaInvito('ZUAB12');
        assert.equal(vista('shareInviteBtn'), true, agente);
        assert.equal(vista('inviteAltreStrade'), false, agente);
        // Il bottone tiene la sua icona: il codice non gli riscrive il testo
        assert.equal(el.get('shareInviteBtn').scritture, 0);
    }
});

test('invito: dentro Facebook, Instagram e Messenger su Android, le altre strade', () => {
    // Li' il foglio puo' esserci ma essere quello di Meta: chi vuole Telegram non lo trova
    for (const agente of [FACEBOOK_ANDROID, INSTAGRAM_ANDROID, MESSENGER_ANDROID]) {
        ambiente({ dito: true, foglio: 'si', agente });
        assert.equal(puoCondividere(), false, agente);
        preparaInvito('ZUAB12');
        assert.equal(vista('shareInviteBtn'), false, agente);
        assert.equal(vista('inviteAltreStrade'), true, agente);
    }
});

test('condividi: nel foglio del gioco «Altre app» c e ovunque ci sia un foglio', () => {
    // Li' si aggiunge a WhatsApp e alla copia: anche dentro Facebook e' una strada in piu'
    for (const [o, atteso] of [
        [{ dito: true, foglio: 'si' }, true],
        [{ dito: true, foglio: 'si', agente: FACEBOOK_ANDROID }, true],
        [{ dito: true, foglio: 'no' }, false],
        [{ dito: false, foglio: 'si' }, false]
    ]) {
        ambiente(o);
        apriCondividi();
        assert.equal(vista('shareNativeBtn'), atteso, JSON.stringify(o));
        assert.equal(el.get('shareLinkText').textContent, SITE_URL);
    }
});

test('invito: dove il foglio non c e, le altre strade con l SMS', () => {
    ambiente({ dito: true, foglio: 'no' });
    assert.equal(puoCondividere(), false);
    preparaInvito('ZUAB12');
    assert.equal(vista('shareInviteBtn'), false);
    assert.equal(vista('inviteAltreStrade'), true);
    assert.equal(vista('inviteSmsLink'), true);
});

test('invito: sul computer le altre strade, senza l SMS', () => {
    // Chrome sul computer ha navigator.share, ma il foglio e' quello di Windows: non conta
    ambiente({ dito: false, foglio: 'si' });
    assert.equal(puoCondividere(), false);
    preparaInvito('ZUAB12');
    assert.equal(vista('shareInviteBtn'), false);
    assert.equal(vista('inviteAltreStrade'), true);
    assert.equal(vista('inviteSmsLink'), false);
});

test('invito: ogni strada porta il messaggio con il link della stanza', () => {
    ambiente({ dito: true, foglio: 'no' });
    const link = preparaInvito('ZUAB12');
    assert.equal(link, inviteLink(SITE_URL, 'ZUAB12'));
    const messaggio = inviteMessage(link);
    assert.equal(el.get('inviteWhatsappLink').href, whatsappLink(messaggio));
    assert.equal(el.get('inviteTelegramLink').href, telegramLink(link));
    assert.equal(el.get('inviteSmsLink').href, smsLink(messaggio));
    assert.equal(el.get('inviteEmailLink').href, emailLink(INVITE_SUBJECT, messaggio));
});

test('invito: con un codice sbagliato nessun link viene scritto', () => {
    ambiente({ dito: true, foglio: 'no' });
    assert.ok(!preparaInvito('no!'));
    for (const id of ['inviteWhatsappLink', 'inviteTelegramLink', 'inviteSmsLink', 'inviteEmailLink']) {
        assert.equal(el.get(id).href, '', id);
    }
});

test('invito: una stanza nuova non si porta dietro la copia a mano di quella prima', async () => {
    ambiente({ dito: true, foglio: 'no', appuntiNuovi: 'no', copiaVecchia: 'no' });
    preparaInvito('ZUAB12');
    avvia();
    await el.get('inviteCopyBtn').clic();
    assert.equal(vista('inviteLinkField'), true);
    preparaInvito('ZUCD34');
    assert.equal(vista('inviteLinkField'), false);
    assert.equal(vista('inviteLinkAiuto'), false);
    assert.equal(el.get('inviteLinkField').textContent, '');
    assert.equal(el.get('matchmakingOverlay').dataset.copia, undefined, 'il sottotitolo torna');
});

/* ------------------------------------------------------------------ */
/* I tocchi                                                             */
/* ------------------------------------------------------------------ */

function avvia() {
    const mandati = [];
    setupCondividi({ invitaPartita() {}, dopoAverMandato: () => mandati.push(1) });
    return mandati;
}

test('tocco: «Copia link» riuscito, poi il resto come dopo WhatsApp', async () => {
    ambiente({ dito: true, foglio: 'no', appuntiNuovi: 'si' });
    preparaInvito('ZUAB12');
    const mandati = avvia();
    await el.get('inviteCopyBtn').clic();
    assert.equal(appunti, inviteMessage(inviteLink(SITE_URL, 'ZUAB12')));
    assert.deepEqual(avvisi(), ['Invito copiato: incollalo al tuo amico']);
    assert.equal(mandati.length, 1);
    assert.equal(vista('inviteLinkField'), false);
    assert.equal(vista('inviteLinkAiuto'), false);
});

test('tocco: «Copia link» non riuscito, il link intero in vista e come si copia', async () => {
    for (const dito of [true, false]) {
        ambiente({ dito, foglio: 'no', appuntiNuovi: 'no', copiaVecchia: 'no' });
        preparaInvito('ZUAB12');
        const mandati = avvia();
        await el.get('inviteCopyBtn').clic();
        const campo = el.get('inviteLinkField');
        assert.equal(vista('inviteLinkField'), true);
        assert.equal(campo.textContent, inviteLink(SITE_URL, 'ZUAB12'));
        assert.equal(campo.fuoco, 1, 'il link prende il fuoco');
        assert.equal(scelta.pezzi.length, 1);
        assert.equal(scelta.pezzi[0].el, campo, 'selezionato tutto il link');
        // L'istruzione resta attaccata al link, non solo nell'avviso che sparisce
        const aiuto = el.get('inviteLinkAiuto');
        assert.equal(vista('inviteLinkAiuto'), true);
        assert.equal(aiuto.textContent, dito ? 'Tieni premuto qui sotto e scegli «Copia»' : 'Il link qui sotto è selezionato: premi Ctrl+C');
        assert.equal(el.get('matchmakingOverlay').dataset.copia, 'a-mano');
        assert.equal(mandati.length, 0, 'non ha mandato niente: niente passo dopo');
        assert.deepEqual(avvisi(), [dito
            ? 'Copia non riuscita: tieni premuto il link e scegli «Copia»'
            : 'Copia non riuscita: il link è già selezionato, premi Ctrl+C per copiarlo']);
        assert.equal(toast()[0].dataset.tone, 'errore');
    }
});

test('tocco: sul computer il tasto giusto, anche sul Mac', async () => {
    for (const [piattaforma, tasto] of [['Win32', 'Ctrl+C'], ['Linux x86_64', 'Ctrl+C'], ['MacIntel', '⌘C']]) {
        ambiente({ dito: false, foglio: 'no', appuntiNuovi: 'no', copiaVecchia: 'no', piattaforma });
        preparaInvito('ZUAB12');
        avvia();
        await el.get('inviteCopyBtn').clic();
        assert.deepEqual(avvisi(), [`Copia non riuscita: il link è già selezionato, premi ${tasto} per copiarlo`], piattaforma);
        assert.equal(el.get('inviteLinkAiuto').textContent, `Il link qui sotto è selezionato: premi ${tasto}`, piattaforma);
    }
});

test('tocco: «Altre app» col foglio, mandato o chiuso', async () => {
    ambiente({ dito: true, foglio: 'si' });
    preparaInvito('ZUAB12');
    let mandati = avvia();
    await el.get('shareInviteBtn').clic();
    assert.equal(comportamento.condivisi.length, 1);
    assert.equal(comportamento.condivisi[0].url, inviteLink(SITE_URL, 'ZUAB12'));
    assert.equal(mandati.length, 1);

    ambiente({ dito: true, foglio: 'annulla' });
    preparaInvito('ZUAB12');
    mandati = avvia();
    await el.get('shareInviteBtn').clic();
    assert.equal(mandati.length, 0, 'chi chiude il foglio non ha mandato');
    assert.deepEqual(avvisi(), []);
    assert.equal(vista('inviteAltreStrade'), false);
});

test('tocco: «Altre app» toccato due volte, il secondo tocco non e un guasto', async () => {
    // Il primo foglio si sta ancora aprendo: il browser risponde InvalidStateError
    for (const appuntiNuovi of ['si', 'no']) {
        ambiente({ dito: true, foglio: 'occupato', appuntiNuovi });
        preparaInvito('ZUAB12');
        const mandati = avvia();
        await el.get('shareInviteBtn').clic();
        assert.deepEqual(avvisi(), []);
        assert.equal(vista('inviteLinkField'), false);
        assert.equal(vista('inviteAltreStrade'), false);
        assert.equal(mandati.length, 0);
    }
});

test('tocco: «Altre app» col foglio che si rifiuta ma la copia riesce, restano le altre strade', async () => {
    ambiente({ dito: true, foglio: 'rifiuta', appuntiNuovi: 'si' });
    preparaInvito('ZUAB12');
    const mandati = avvia();
    await el.get('shareInviteBtn').clic();
    assert.deepEqual(avvisi(), ['Invito copiato: incollalo al tuo amico']);
    assert.equal(vista('inviteAltreStrade'), true, 'chi torna trova anche Telegram, SMS ed email');
    assert.equal(vista('inviteLinkField'), false);
    assert.equal(mandati.length, 1);
});

test('tocco: la copia riesce al secondo tentativo, l istruzione a mano sparisce', async () => {
    ambiente({ dito: true, foglio: 'no', appuntiNuovi: 'no', copiaVecchia: 'no' });
    preparaInvito('ZUAB12');
    const mandati = avvia();
    await el.get('inviteCopyBtn').clic();
    assert.equal(vista('inviteLinkAiuto'), true);
    globalThis.navigator.clipboard.writeText = async (testo) => { appunti = testo; };
    await el.get('inviteCopyBtn').clic();
    assert.equal(appunti, inviteMessage(inviteLink(SITE_URL, 'ZUAB12')));
    assert.equal(vista('inviteLinkAiuto'), false);
    assert.equal(vista('inviteLinkField'), false);
    assert.equal(el.get('matchmakingOverlay').dataset.copia, undefined);
    assert.equal(mandati.length, 1);
});

test('tocco: «Altre app» col foglio che si rifiuta, e neanche la copia riesce', async () => {
    ambiente({ dito: true, foglio: 'rifiuta', appuntiNuovi: 'no', copiaVecchia: 'no' });
    preparaInvito('ZUAB12');
    const mandati = avvia();
    await el.get('shareInviteBtn').clic();
    assert.equal(vista('inviteAltreStrade'), true, 'WhatsApp, e le altre strade una per una');
    assert.equal(vista('inviteLinkField'), true);
    assert.equal(el.get('inviteLinkField').textContent, inviteLink(SITE_URL, 'ZUAB12'));
    assert.equal(mandati.length, 0);
});

test('tocco: WhatsApp, e dopo 600 millesimi il passo dopo', async (t) => {
    ambiente({ dito: true, foglio: 'no' });
    const avanza = tempoFinto(t);
    preparaInvito('ZUAB12');
    const mandati = avvia();
    await el.get('inviteWhatsappLink').clic();
    avanza(599);
    assert.equal(mandati.length, 0);
    avanza(1);
    assert.equal(mandati.length, 1);
});

/** Cosa puo' succedere alla pagina dopo il tocco, e quante volte deve arrivare il passo dopo. */
const DOPO_IL_TOCCO = {
    'la pagina va sotto': [1, () => {
        document.visibilityState = 'hidden';
        document.manda('visibilitychange');
    }],
    'la finestra perde il fuoco': [1, () => {
        window.manda('blur');
        window.manda('blur');
    }],
    'scheda nuova: perde il fuoco e va sotto': [1, () => {
        window.manda('blur');
        document.visibilityState = 'hidden';
        document.manda('visibilitychange');
    }],
    'la pagina resta in vista': [0, () => document.manda('visibilitychange')],
    'niente': [0, () => {}],
    // Chrome sul computer, senza programma di posta: una scheda vuota che si richiude da sola
    'una scheda vuota aperta e richiusa': [0, (avanza) => {
        window.manda('blur');
        document.visibilityState = 'hidden';
        document.manda('visibilitychange');
        avanza(16);
        document.visibilityState = 'visible';
        document.manda('visibilitychange');
        window.manda('focus');
    }],
    'la scheda vuota, e poi l app vera': [1, (avanza) => {
        DOPO_IL_TOCCO['una scheda vuota aperta e richiusa'][1](avanza);
        avanza(400);
        window.manda('blur');
    }],
    // Sul telefono, con l'altra app davanti, i timer stanno fermi: al ritorno conta l'orologio
    'sul telefono, e si torna dopo venti secondi': [1, (avanza) => {
        document.visibilityState = 'hidden';
        document.manda('visibilitychange');
        avanza.dorme(20000);
        document.visibilityState = 'visible';
        document.manda('visibilitychange');
        window.manda('focus');
    }, 'subito']
};

test('tocco: Telegram, SMS ed email, il passo dopo solo se l app si apre', async (t) => {
    const avanza = tempoFinto(t);
    for (const id of ['inviteTelegramLink', 'inviteSmsLink', 'inviteEmailLink']) {
        for (const [caso, [atteso, succede, quando]] of Object.entries(DOPO_IL_TOCCO)) {
            ambiente({ dito: true, foglio: 'no' });
            preparaInvito('ZUAB12');
            const mandati = avvia();
            await el.get(id).clic();
            avanza(300);
            succede(avanza);
            assert.equal(mandati.length, 0, `${id}, ${caso}: troppo presto`);
            avanza(599);
            assert.equal(mandati.length, quando === 'subito' ? 1 : 0, `${id}, ${caso}: dopo 599 millesimi`);
            avanza(1);
            assert.equal(mandati.length, atteso, `${id}, ${caso}`);
            // Passati cinque secondi non si ascolta piu': chi cambia app dopo non c'entra con l'invito
            avanza(5000);
            window.manda('blur');
            avanza(1000);
            assert.equal(mandati.length, atteso, `${id}, ${caso}: una volta sola`);
            assert.equal(document.quanti('visibilitychange') + window.quanti('blur') + window.quanti('focus'), 0, 'nessuno resta in ascolto');
        }
    }
});

test('tocco: passati cinque secondi, cambiare app non conta piu', async (t) => {
    const avanza = tempoFinto(t);
    ambiente({ dito: true, foglio: 'no' });
    preparaInvito('ZUAB12');
    const mandati = avvia();
    await el.get('inviteSmsLink').clic();
    avanza(5001);
    window.manda('blur');
    avanza(1000);
    assert.equal(mandati.length, 0);
});

test('tocco: nel foglio «Condividi», se la copia non riesce si seleziona l indirizzo', async () => {
    ambiente({ dito: false, appuntiNuovi: 'no', copiaVecchia: 'no' });
    avvia();
    await el.get('shareCopyBtn').clic();
    assert.equal(scelta.pezzi.length, 1);
    assert.equal(scelta.pezzi[0].el, el.get('shareLinkText'));
    assert.deepEqual(avvisi(), ['Copia non riuscita: il link è già selezionato, premi Ctrl+C per copiarlo']);

    ambiente({ dito: false, appuntiNuovi: 'si' });
    avvia();
    await el.get('shareCopyBtn').clic();
    assert.equal(scelta.pezzi.length, 0, 'la copia e riuscita: non serve selezionare');
    assert.deepEqual(avvisi(), ['Link copiato: incollalo dove vuoi']);
});

/* ------------------------------------------------------------------ */
/* La pagina e il foglio di stile                                       */
/* ------------------------------------------------------------------ */

const inizioInvito = pagina.indexOf('zu-attesa__azioni zu-solo-invito');
const bloccoInvito = pagina.slice(inizioInvito, pagina.indexOf('<p class="zu-attesa__codice', inizioInvito));
/** Il tag con l'id dato, dalla pagina vera. */
const tag = (id) => bloccoInvito.slice(bloccoInvito.lastIndexOf('<', bloccoInvito.indexOf(`id="${id}"`)), bloccoInvito.indexOf('>', bloccoInvito.indexOf(`id="${id}"`)) + 1);
const dentro = (id, chiusura) => bloccoInvito.slice(bloccoInvito.indexOf(`id="${id}"`), bloccoInvito.indexOf(chiusura, bloccoInvito.indexOf(`id="${id}"`)));

test('pagina: nell invito WhatsApp, «Altre app», poi la riga delle altre strade', () => {
    const posto = (id) => bloccoInvito.indexOf(`id="${id}"`);
    const ordine = ['inviteWhatsappLink', 'shareInviteBtn', 'inviteAltreStrade', 'inviteCopyBtn',
        'inviteTelegramLink', 'inviteSmsLink', 'inviteEmailLink', 'inviteLinkAiuto', 'inviteLinkField'];
    for (const id of ordine) assert.ok(posto(id) > 0, `manca ${id}`);
    for (let i = 1; i < ordine.length; i++) assert.ok(posto(ordine[i - 1]) < posto(ordine[i]), `${ordine[i - 1]} prima di ${ordine[i]}`);
    // «Altre app» ha la sua icona
    assert.match(dentro('shareInviteBtn', '</button>'), /<svg[\s\S]*Altre app/);
    // La riga, l'istruzione e il link di riserva nascono chiusi
    for (const id of ['inviteAltreStrade', 'inviteLinkAiuto', 'inviteLinkField']) assert.match(tag(id), /class="[^"]*\bhidden\b[^"]*"/, id);
});

test('invito: sul computer la posta si apre a parte, la partita resta qui', () => {
    /*
     * Chi legge la posta nel browser (Gmail in Chrome) la vedrebbe al posto
     * della partita, e l'amico entrerebbe in una stanza dove non lo aspetta
     * piu' nessuno (revisione del codice, 9.12.2026). Sul telefono si apre l'app.
     */
    ambiente({ dito: false });
    preparaInvito('ZUAB12');
    assert.equal(el.get('inviteEmailLink').target, '_blank');
    ambiente({ dito: true });
    preparaInvito('ZUAB12');
    assert.equal(el.get('inviteEmailLink').target, '');
});

test('pagina: Telegram si apre a parte, e chi ascolta sa dove finisce', () => {
    assert.match(tag('inviteTelegramLink'), /target="_blank"/);
    for (const id of ['inviteTelegramLink', 'inviteEmailLink']) assert.match(tag(id), /rel="noopener"/, id);
    assert.match(dentro('inviteTelegramLink', '</a>'), /scheda nuova/);
    assert.match(dentro('inviteEmailLink', '</a>'), /tua posta/);
});

test('pagina: il link da copiare a mano prende il fuoco e non fa rileggere il riquadro', () => {
    assert.match(tag('inviteLinkField'), /^<p /);
    assert.match(tag('inviteLinkField'), /tabindex="-1"/);
    for (const id of ['inviteLinkAiuto', 'inviteLinkField']) assert.match(tag(id), /aria-live="off"/, id);
});

test('pagina: il menu non dice piu solo WhatsApp', () => {
    const scelta = pagina.slice(pagina.indexOf('id="createPrivateRoomBtn"'), pagina.indexOf('</button>', pagina.indexOf('id="createPrivateRoomBtn"')));
    assert.match(scelta, /WhatsApp o con un'altra app/);
});

/** Il corpo della prima regola con questo selettore esatto. */
const regola = (selettore) => {
    const trovata = stile.match(new RegExp(`(?:^|[}\\s])${selettore.replace(/[.[\]*+?^${}()|\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
    assert.ok(trovata, `manca la regola ${selettore}`);
    return trovata[1];
};

test('stile: i bottoni delle altre strade non escono mai dal bordo', () => {
    assert.match(regola('.zu-attesa__strade'), /flex-wrap:\s*wrap/);
    const bottone = regola('.zu-attesa__strade .zu-btn');
    assert.match(bottone, /flex:\s*1 0 auto/, 'un bottone non si stringe sotto la sua scritta');
    assert.match(bottone, /min-width:\s*var\(--tap\)/);
    assert.match(bottone, /min-height:\s*var\(--tap\)/);
});

test('stile: l invito parte dall alto quando non ci sta, e il link si prende tutto', () => {
    assert.match(regola('.zu-attesa[data-modo="invito"]'), /justify-content:\s*flex-start/);
    assert.match(regola('.zu-attesa[data-modo="invito"] .zu-attesa__titolo'), /margin-top:\s*auto/);
    assert.match(regola('.zu-attesa[data-modo="invito"] #cancelMatchmakingBtn'), /margin-bottom:\s*auto/);
    assert.match(regola('.zu-attesa[data-modo="invito"][data-copia="a-mano"] .zu-attesa__testo'), /display:\s*none/);
    // Due classi: .zu-link-pronto sta piu' sotto nel foglio, e con una sola vincerebbe il suo margine
    assert.match(regola('.zu-attesa__link.zu-link-pronto'), /margin-top:\s*0/);
    const casella = regola('.zu-link-pronto');
    assert.match(casella, /(?:^|[;\s])user-select:\s*all/);
    assert.match(casella, /-webkit-user-select:\s*all/);
    assert.match(regola('.zu-toast[data-tone="errore"] .zu-toast-dot'), /var\(--danger\)/);
});

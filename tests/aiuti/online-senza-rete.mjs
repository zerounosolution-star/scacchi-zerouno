/**
 * Avvia il vero src/online/firestore.js in un processo suo, con un Firebase
 * finto che si comporta come si vuole, tocca le tre scelte online e stampa
 * cosa e' successo.
 *
 *   node tests/aiuti/online-senza-rete.mjs <caso>
 *
 * - risponde     Firebase arriva e funziona
 * - rifiuta      ogni domanda a Google fallisce (nome inesistente, filtro di rete)
 * - tace         Google accetta la domanda e tace: arriva solo dopo i dieci secondi
 * - tace-tutto   come sopra, e tace anche il nostro sito (la configurazione)
 * - accesso-tace Firebase arriva, ma chi deve far entrare accetta e tace
 * - torna        all'apertura Google rifiuta, dal primo tocco in poi risponde
 * - rete-torna   all'apertura manca internet (la configurazione non arriva), poi c'e'
 * - accesso-torna  Firebase arriva, ma la prima volta Google non fa entrare
 *
 * La pagina e' aperta da un link d'invito, come fa chi riceve un messaggio.
 *
 * Lo usa tests/senza-google.test.mjs. Un processo per caso, perche' i moduli
 * gia' arrivati restano in memoria: il secondo caso vedrebbe il primo.
 * La configurazione vera con la chiave non si apre mai: ne entra una finta.
 */

import { register } from 'node:module';

const caso = process.argv[2];

const FINTI = {
    'firebase-app.js': `
        export const initializeApp = (c) => { globalThis.__chiamate.push('initializeApp ' + c.projectId); return { app: true }; };`,
    'firebase-auth.js': `
        export const getAuth = (app) => { globalThis.__chiamate.push('getAuth ' + app.app); return { auth: true }; };
        export const signInAnonymously = async () => { globalThis.__chiamate.push('signInAnonymously'); await globalThis.__accesso; if (globalThis.__nonSiEntra) throw new Error('non si entra'); };
        export const onAuthStateChanged = (auth, fn) => { globalThis.__chiamate.push('onAuthStateChanged'); fn({ uid: 'io' }); };`,
    'firebase-firestore.js': `
        const annota = (nome) => (...dati) => { globalThis.__chiamate.push(nome); return { nome, dati }; };
        // Il posto nel database: deve essere quello delle regole. Il codice della stanza e' a caso, e si toglie
        const annotaPosto = (nome) => (db, ...posto) => { globalThis.__posti.add(posto.join('/').replace(/ZU[A-Z0-9]{4}$/, '')); return annota(nome)(); };
        export const getFirestore = annota('getFirestore');
        export const doc = annotaPosto('doc');
        export const getDoc = async () => { globalThis.__chiamate.push('getDoc'); return { exists: () => Boolean(globalThis.__stanza), data: () => globalThis.__stanza }; };
        export const setDoc = async () => { globalThis.__chiamate.push('setDoc'); };
        export const updateDoc = async (posto, campi) => { globalThis.__chiamate.push('updateDoc ' + Object.keys(campi)); };
        export const deleteDoc = async () => { globalThis.__chiamate.push('deleteDoc'); };
        export const onSnapshot = (...dati) => { globalThis.__chiamate.push('onSnapshot'); return () => {}; };
        export const collection = annotaPosto('collection');
        export const query = annota('query');
        export const orderBy = (campo) => { globalThis.__chiamate.push('orderBy ' + campo); return {}; };
        export const limit = (n) => { globalThis.__chiamate.push('limit ' + n); return {}; };`
};

/*
 * Chi tace lo fa con un await in cima al modulo finto: finche' __arriva non si
 * apre, import() non finisce. Ogni richiesta prende un numero nell'indirizzo:
 * Node ricorda anche i moduli falliti, mentre il browser li richiede. E' quello
 * che dice lo standard, ed e' quello che fa Chrome (provato il 10.12.2026).
 */
register('data:text/javascript,' + encodeURIComponent(`
const caso = ${JSON.stringify(caso)};
const finti = ${JSON.stringify(FINTI)};
const configurazione = ${JSON.stringify(new URL('../../firebase.config.js', import.meta.url).href)};
const volte = {};
export async function resolve(specifier, context, next) {
    // Solo al suo posto, nella radice: da un'altra cartella non arriverebbe nemmeno sul sito
    const nome = specifier.startsWith('https:') || (specifier.startsWith('.') && new URL(specifier, context.parentURL).href === configurazione) ? specifier.split('/').pop() : null;
    if (!nome) return next(specifier, context);
    volte[nome] = (volte[nome] || 0) + 1;
    return { url: 'prova:' + nome + '?' + volte[nome], shortCircuit: true };
}
export async function load(url, context, next) {
    if (!url.startsWith('prova:')) return next(url, context);
    const [nome, volta] = url.slice('prova:'.length).split('?');
    const modulo = (source) => ({ format: 'module', shortCircuit: true, source });
    if (nome === 'firebase.config.js') {
        if (caso === 'rete-torna' && volta === '1') throw new Error('manca internet');
        return modulo((caso === 'tace-tutto' ? 'await globalThis.__arriva;' : '') + 'export const FIREBASE_CONFIG = { apiKey: "FINTA", projectId: "prova" };');
    }
    if (!finti[nome]) throw new Error('modulo non previsto: ' + nome);
    if (caso === 'rifiuta' || (caso === 'torna' && volta === '1')) throw new Error('il server non si trova: ' + nome);
    return modulo('await globalThis.__arriva;' + finti[nome]);
}`));

/* ------------------------------------------------------------------ */
/* Una pagina finta, quel tanto che basta                               */
/* ------------------------------------------------------------------ */

globalThis.__chiamate = [];
globalThis.__posti = new Set();
globalThis.__nonSiEntra = caso === 'accesso-torna';
let arriva = () => {};
if (caso.startsWith('tace')) globalThis.__arriva = new Promise((r) => { arriva = r; });
if (caso === 'accesso-tace') globalThis.__accesso = new Promise((r) => { arriva = r; });
const avvisi = [];
const elementi = new Map();
const allaChiusura = new Set(); // come il browser: la stessa funzione non si aggiunge due volte

function elemento(id = '') {
    const classi = new Set();
    return {
        id, dataset: {}, textContent: '', style: { setProperty() {} }, children: [], hidden: false, value: '',
        classList: {
            add: (...c) => c.forEach((x) => classi.add(x)), remove: (...c) => c.forEach((x) => classi.delete(x)),
            toggle: (c, v) => (v ? classi.add(c) : classi.delete(c)), contains: (c) => classi.has(c)
        },
        append(...figli) { this.children.push(...figli); },
        // Un avviso e' cio' che entra nel riquadro degli avvisi
        appendChild(figlio) { if (id === 'toastContainer') avvisi.push(figlio.children.map((f) => f.textContent).join('')); },
        innerHTML: '', prepend() {}, remove() {}, focus() {}, setAttribute() {}, removeAttribute() {},
        addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => []
    };
}

globalThis.document = {
    getElementById: (id) => { if (!elementi.has(id)) elementi.set(id, elemento(id)); return elementi.get(id); },
    createElement: () => elemento(), querySelector: () => null, querySelectorAll: () => [],
    body: elemento('body'), documentElement: elemento('html'), addEventListener() {}, visibilityState: 'visible'
};
globalThis.window = { addEventListener(tipo, fn) { if (tipo === 'pagehide') allaChiusura.add(fn); }, location: { search: '?stanza=ZUABCD', pathname: '/' }, history: { replaceState() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
// Gli errori annunciati dal gioco non sono un guasto della prova
console.error = () => {};

/* Le sveglie lunghe non si aspettano: si segnano, e si fanno suonare a mano */
const sveglie = new Map();
const { setTimeout: aspettaDavvero, clearTimeout: smettiDavvero } = globalThis;
globalThis.setTimeout = (fn, ms, ...resto) => {
    if (!(ms >= 5000)) return aspettaDavvero(fn, ms, ...resto);
    const chiave = { ms };
    sveglie.set(chiave, fn);
    return chiave;
};
globalThis.clearTimeout = (chiave) => { if (!sveglie.delete(chiave)) smettiDavvero(chiave); };

/* ------------------------------------------------------------------ */
/* Si prova                                                             */
/* ------------------------------------------------------------------ */

const guasti = [];
process.on('unhandledRejection', (e) => guasti.push('promessa persa: ' + (e && e.message)));

const online = await import('../../src/online/firestore.js');
const importato = true; // se siamo qui il modulo e' partito senza chiedere niente a Google

// Come main.js: quando l'online e' pronto l'invito si mostra, e si entra col bottone
let entraDallInvito = () => {};
online.setAlInvito((entra) => { globalThis.__chiamate.push('invito'); entraDallInvito = entra; });

let finito = false;
online.initFirebase().then(() => { finito = true; }, (e) => { finito = true; guasti.push('initFirebase: ' + e.message); });

/** Aspetta che succeda, e non un tempo fisso: il computer che pubblica puo' essere lento. */
async function finche(cosa, massimo = 6000) {
    for (let passati = 0; passati < massimo && !cosa(); passati += 20) await new Promise((r) => setTimeout(r, 20));
}
// Chi tace non finisce: gli si lascia solo il tempo di chiedere
const tace = caso.includes('tace');
await finche(() => finito, tace ? 400 : undefined);

/** Cosa si vede nel menu, e quante volte si e' provato ad accendere l'online. */
const adesso = () => ({
    finito,
    pronto: online.onlinePronto(),
    rete: elementi.get('networkDot')?.dataset.mode ?? null,
    scritta: elementi.get('networkText')?.textContent ?? null,
    accensioni: globalThis.__chiamate.filter((c) => c.startsWith('initializeApp')).length
});
const subito = { ...adesso(), sveglie: [...sveglie.keys()].map((s) => s.ms) };

// Si toccano le scelte online, una dietro l'altra, finche' l'online non c'e'
globalThis.__nonSiEntra = false;
const risposte = {};
if (!online.onlinePronto()) {
    const scelte = {
        findOrCreateWorldMatch: () => online.findOrCreateWorldMatch(),
        createOnlineRoom: () => online.createOnlineRoom(true),
        joinOnlineMatchById: () => online.joinOnlineMatchById('ZUABCD'),
        listenToActiveMatch: () => online.listenToActiveMatch('ZUABCD'),
        subscribeToGlobalLobby: () => online.subscribeToGlobalLobby(),
        syncOnlineMove: () => online.syncOnlineMove({ from: 'e2', to: 'e4' }),
        finishOnlineMatch: () => online.finishOnlineMatch('Vince il Bianco', 'Prova'),
        cleanupActiveOnlineMatch: () => online.cleanupActiveOnlineMatch(),
        partitaOnlineInCorso: () => online.partitaOnlineInCorso()
    };
    const toccate = Object.entries(scelte).map(async ([nome, chiama]) => {
        try { risposte[nome] = (await chiama()) ?? null; } catch (e) { guasti.push(`${nome}: ${e.message}`); }
    });
    await Promise.all(toccate);
    await finche(online.onlinePronto, caso.endsWith('torna') ? undefined : 400);
}
const dopoITocchi = adesso();

// Passano i dieci secondi
for (const suona of sveglie.values()) suona();
const dopoDieciSecondi = adesso();

// E chi taceva arriva lo stesso, in ritardo
arriva();
if (tace) await finche(() => finito && online.onlinePronto());
const allaFine = adesso();

// Se l'online c'e', si apre una stanza, si manda una mossa, e si entra dall'invito nella stanza di un altro
const { state, chess } = await import('../../src/core/state.js');
const partenze = {};

/** Com'e' la scacchiera di chi gioca contro il computer: una mossa, un pezzo scelto, una mossa rivista. */
function nelMezzoDiUnaPartita(verso) {
    chess.reset();
    chess.move({ from: 'e2', to: 'e4' });
    if (chess.history().length !== 1) guasti.push('la mossa di prima non e\' stata giocata: la prova non guarda niente');
    Object.assign(state, {
        gameMode: 'ai', boardOrientation: verso, selectedSquare: 'd2', legalMovesForSelected: [{ to: 'd4' }],
        lastMoveSquares: { from: 'e2', to: 'e4' }, matchEnded: true, review: { game: chess, from: 'e2', to: 'e4' }
    });
}
const comeParte = () => ({
    modo: state.gameMode, verso: state.boardOrientation, colore: state.playerColor,
    mosse: chess.history().length, scelto: state.selectedSquare, possibili: state.legalMovesForSelected.length,
    ultima: state.lastMoveSquares.from, finita: state.matchEnded, rivede: state.review
});

if (online.onlinePronto()) {
    nelMezzoDiUnaPartita('b');
    globalThis.__chiamate.push('--- stanza');
    await online.createOnlineRoom(true);
    partenze.stanza = comeParte();
    globalThis.__chiamate.push('--- mossa');
    await online.syncOnlineMove({ from: 'e2', to: 'e4' });
    nelMezzoDiUnaPartita('w');
    globalThis.__stanza = { status: 'waiting', whiteUid: 'un altro', whiteName: 'Anna', isPrivate: true };
    globalThis.__chiamate.push('--- ingresso');
    await entraDallInvito();
    partenze.ingresso = comeParte();
    // E chi chiude la pagina mentre aspetta toglie la sua stanza
    globalThis.__stanza = { status: 'waiting', whiteUid: 'io' };
    globalThis.__chiamate.push('--- chiusura');
    for (const chiude of allaChiusura) chiude();
    await finche(() => globalThis.__chiamate.at(-1) === 'deleteDoc');
}

console.log(JSON.stringify({
    importato, risposte, avvisi, guasti, subito, dopoITocchi, dopoDieciSecondi, allaFine, partenze,
    chiamate: globalThis.__chiamate, posti: [...globalThis.__posti], allaChiusura: allaChiusura.size
}));
process.exit(0);

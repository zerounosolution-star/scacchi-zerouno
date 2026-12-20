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
 * - messaggi     Firebase funziona, e il database risponde: due al tavolo si
 *                scrivono, poi uno esce, poi si guarda la partita di altri due
 *
 * La pagina e' aperta da un link d'invito, come fa chi riceve un messaggio.
 *
 * Lo usano tests/senza-google.test.mjs e tests/messaggi-schermo.test.mjs.
 * Un processo per caso, perche' i moduli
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
        const annotaPosto = (nome) => (db, ...posto) => { globalThis.__posti.add(posto.join('/').replace(/ZU[A-Z0-9]{4}(?=$|\\/)/, '')); return { ...annota(nome)(), posto: posto.join('/') }; };
        const scrittura = (nome) => async (dove, dati) => { globalThis.__chiamate.push(nome); globalThis.__scritture.push({ nome, posto: dove.posto, dati }); await globalThis.__mentre?.(nome); };
        export const getFirestore = annota('getFirestore');
        export const doc = annotaPosto('doc');
        export const getDoc = async () => { globalThis.__chiamate.push('getDoc'); return { exists: () => Boolean(globalThis.__stanza), data: () => globalThis.__stanza }; };
        export const setDoc = scrittura('setDoc');
        export const updateDoc = async (dove, campi) => {
            globalThis.__chiamate.push('updateDoc ' + Object.keys(campi));
            globalThis.__ingressi.push(campi);
            if (globalThis.__rifiuta) { globalThis.__rifiuta(); throw new Error('permission-denied'); }
        };
        export const deleteDoc = scrittura('deleteDoc');
        export const onSnapshot = (dove, fn, guasto) => {
            const ascolto = { posto: dove.posto, fn, guasto };
            globalThis.__chiamate.push('onSnapshot');
            globalThis.__ascolti.add(ascolto);
            return () => globalThis.__ascolti.delete(ascolto);
        };
        export const collection = annotaPosto('collection');
        export const query = annota('query');
        export const where = (...filtro) => { globalThis.__chiamate.push('where ' + filtro.join(' ')); return {}; };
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
globalThis.__scritture = [];
globalThis.__ingressi = [];
globalThis.__ascolti = new Set();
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
        replaceChildren(...figli) { this.children = figli; },
        // Un avviso e' cio' che entra nel riquadro degli avvisi
        appendChild(figlio) { if (id === 'toastContainer') avvisi.push(figlio.children.map((f) => f.textContent).join('')); },
        innerHTML: '', prepend() {}, remove() {}, focus() {}, setAttribute() {}, removeAttribute() {},
        ascolti: {}, addEventListener(tipo, fn) { this.ascolti[tipo] = fn; }, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => []
    };
}

globalThis.document = {
    getElementById: (id) => { if (!elementi.has(id)) elementi.set(id, elemento(id)); return elementi.get(id); },
    createElement: () => elemento(), querySelector: () => null, querySelectorAll: () => [],
    body: elemento('body'), documentElement: elemento('html'), addEventListener() {}, visibilityState: 'visible'
};
globalThis.window = { addEventListener(tipo, fn) { if (tipo === 'pagehide') allaChiusura.add(fn); }, location: { search: '?stanza=ZUABCD', pathname: '/' }, history: { replaceState() {} }, dispatchEvent() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
// Nel caso «messaggi» il telefono ricorda due cassette: una dimenticata, e quella della stanza dell'invito
const memoria = new Map(caso === 'messaggi' ? [['zerouno_cassette', '["ZUVECC","ZUABCD"]']] : []);
globalThis.localStorage = { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => { memoria.set(k, v); }, removeItem: (k) => { memoria.delete(k); } };
globalThis.requestAnimationFrame = (fn) => fn();
// Gli errori annunciati dal gioco non sono un guasto della prova
const errori = [];
console.error = (...dati) => { errori.push(dati.map((d) => (d && d.message) || d).join(' ')); };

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

if (online.onlinePronto() && caso !== 'messaggi') {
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

/* Due al tavolo che si scrivono, e poi chi guarda la partita di altri due */
const passi = {};
if (caso === 'messaggi') {
    const { setupMessaggi } = await import('../../src/ui/messaggi.js');
    document.getElementById('gameOverModal').classList.add('hidden'); // com'e' nella pagina: la partita non e' finita
    setupMessaggi();
    const TAVOLO = 'artifacts/scacchi-zerouno-world/public/data/chess_matches/';
    /** Il database manda a chi ascolta quello che c'e' in un posto (null: non c'e'). */
    const consegna = (posto, dati) => {
        for (const a of [...globalThis.__ascolti]) if (a.posto === posto) a.fn({ exists: () => dati !== null, data: () => dati });
    };
    /** Cosa si ascolta e cosa si e' scritto da prima, senza il codice a caso. */
    const daAllora = () => {
        const senza = (posto) => posto.replace(TAVOLO, '').replace(state.currentMatchId || codice, 'CODICE');
        return {
            ascolti: [...globalThis.__ascolti].filter((a) => a.posto).map((a) => senza(a.posto)).sort(),
            scritture: globalThis.__scritture.splice(0).map(({ nome, posto, dati }) => [nome, senza(posto), dati ?? null])
        };
    };
    const partita = { status: 'active', isPrivate: true, whiteUid: 'io', whiteName: 'Anna', blackUid: 'lui', blackName: 'Luca', fen: chess.fen(), pgn: '' };
    let codice = '';

    passi.allAvvio = globalThis.__scritture.map(({ nome, posto }) => `${nome} ${posto.replace(TAVOLO, '')}`);
    await online.createOnlineRoom(true);
    codice = state.currentMatchId;
    globalThis.__scritture.length = 0;
    passi.inAttesa = daAllora();
    consegna(TAVOLO + codice, partita);
    passi.arrivato = daAllora();
    consegna(`${TAVOLO}${codice}/messaggi/io`, null);
    passi.ricordateSubito = memoria.get('zerouno_cassette').replace(codice, 'CODICE');
    consegna(`${TAVOLO}${codice}/messaggi/lui`, { da: 'io', privata: true, n: 0 });
    consegna(`${TAVOLO}${codice}/messaggi/io`, { da: 'lui', privata: true, n: 0 });
    await finche(() => false, 40);
    passi.aperta = daAllora();
    passi.ricordate = memoria.get('zerouno_cassette').replace(codice, 'CODICE');
    // Ogni mossa riporta il documento della partita: la conversazione resta quella
    consegna(TAVOLO + codice, { ...partita, updatedAt: 2 });
    consegna(`${TAVOLO}${codice}/messaggi/io`, { da: 'lui', privata: true, n: 1, testo: 'Ciao Anna' });
    await finche(() => false, 40);
    passi.letto = daAllora();
    passi.fumetto = elementi.get('messaggioArrivatoTesto').textContent;
    // Si risponde col modulo vero; l'altro non lo prende, passano dieci secondi, e si esce
    document.getElementById('messaggioInput').value = 'Ciao Luca';
    document.getElementById('messaggiForm').ascolti.submit({ preventDefault() {} });
    await finche(() => false, 40);
    passi.mandato = daAllora();
    for (const suona of sveglie.values()) suona();
    await online.cleanupActiveOnlineMatch();
    await finche(() => false, 40);
    passi.uscita = daAllora();

    // Col Nero, contro uno sconosciuto; poi la partita finisce e si chiude la pagina
    const colMondo = { ...partita, isPrivate: false, whiteUid: 'lui', whiteName: 'Luca', blackUid: 'io', blackName: 'Anna' };
    globalThis.__stanza = { ...colMondo, status: 'waiting', blackUid: null };
    await online.joinOnlineMatchById('ZUABCF');
    globalThis.__scritture.length = 0;
    consegna(TAVOLO + 'ZUABCF', colMondo);
    consegna(`${TAVOLO}ZUABCF/messaggi/io`, null);
    consegna(`${TAVOLO}ZUABCF/messaggi/io`, { da: 'lui', privata: false, n: 0 });
    await finche(() => false, 40);
    passi.colNero = { titolo: elementi.get('messaggiTitolo').textContent, scritture: daAllora().scritture };
    state.matchEnded = true;
    for (const chiude of allaChiusura) chiude();
    passi.paginaChiusa = daAllora().scritture;

    // Chi guarda: stessa partita, ma i due posti sono di altri
    globalThis.__stanza = { ...partita, whiteUid: 'uno', blackUid: 'due' };
    await online.joinOnlineMatchById('ZUABCD');
    globalThis.__scritture.length = 0;
    consegna(TAVOLO + 'ZUABCD', globalThis.__stanza);
    await finche(() => false, 40);
    passi.guarda = { spettatore: state.spectator, ...daAllora() };
    await online.cleanupActiveOnlineMatch();

    // Come ci si siede: con un invito, dal mondo, e quando si rientra nella propria partita
    const siSiede = async (code, stanza, come) => {
        globalThis.__stanza = { ...partita, whiteUid: 'lui', blackUid: null, status: 'waiting', ...stanza };
        globalThis.__ingressi.length = 0;
        await online.joinOnlineMatchById(code, come);
        const [{ updatedAt, ...campi } = {}] = globalThis.__ingressi;
        return campi;
    };
    passi.invito = await siSiede('ZUABCF', {});
    passi.dalMondo = await siSiede('ZUABCG', { isPrivate: false }, { soloSeLibera: true, dalMondo: true });
    passi.rientro = await siSiede('ZUABCH', { blackUid: 'io', blackName: 'Il nome di prima', status: 'active' });

    // E il perche' della fine: solo le nostre frasi, non quello che scrive l'altro
    passi.fine = {};
    for (const scritto of ['Per abbandono', 'Scrivimi su Telegram', 42]) {
        state.matchEnded = false;
        consegna(TAVOLO + 'ZUABCH', { ...partita, whiteUid: 'lui', blackUid: 'io', status: 'finished', winnerTitle: 'Vince il Nero', winnerSubtitle: scritto });
        passi.fine[scritto] = elementi.get('modalOutcomeSubtitle').textContent;
    }

    // Un posto vuoto o scritto male non deve fermare la partita
    globalThis.__stanza = { ...partita, whiteUid: 'lui', blackUid: null, status: 'waiting' };
    await online.joinOnlineMatchById('ZUABCE');
    globalThis.__scritture.length = 0;
    consegna(TAVOLO + 'ZUABCE', { ...partita, whiteUid: 42, blackUid: 'io' });
    passi.postoStrano = daAllora();

    // Nel mondo l'ingresso e' rifiutato: si sta ancora cercando, e si deve vedere
    const { mostraRicerca } = await import('../../src/ui/attesa.js');
    const riquadro = document.getElementById('matchmakingOverlay');
    mostraRicerca();
    passi.siCerca = !riquadro.classList.contains('hidden');
    globalThis.__rifiuta = () => { state.availableWaitingRooms = []; }; // qualcun altro si e' seduto prima di noi: la stanza sparisce dalla sala
    globalThis.__stanza = { ...partita, isPrivate: false, whiteUid: 'lui', blackUid: null, status: 'waiting' };
    state.availableWaitingRooms = [{ id: 'ZUABCJ', ...globalThis.__stanza, createdAt: Date.now(), updatedAt: Date.now() }];
    globalThis.__ingressi.length = 0;
    globalThis.__scritture.length = 0;
    passi.rifiutato = {
        esito: await online.findOrCreateWorldMatch(), provati: globalThis.__ingressi.length, stanze: globalThis.__scritture.filter((s) => s.nome === 'setDoc').length,
        siCerca: !riquadro.classList.contains('hidden')
    };
    globalThis.__rifiuta = null;
    await online.cleanupActiveOnlineMatch();

    // Due che si cercano nello stesso momento: la stanza dell'altro compare mentre si apre la propria
    const sala = [...globalThis.__ascolti].find((a) => !a.posto);
    globalThis.__stanza = { ...partita, isPrivate: false, whiteUid: 'lui', blackUid: null, status: 'waiting', createdAt: Date.now() - 5000, updatedAt: Date.now() };
    state.availableWaitingRooms = [];
    globalThis.__scritture.length = 0;
    globalThis.__mentre = async (nome) => {
        if (nome !== 'setDoc') return;
        globalThis.__mentre = null;
        sala.fn([{ id: 'ZUABCK', data: () => globalThis.__stanza }]);
        await finche(() => false, 60);
    };
    await online.findOrCreateWorldMatch();
    await finche(() => false, 60);
    passi.insieme = {
        tavolo: state.currentMatchId, colore: state.playerColor, ascolta: daAllora().ascolti,
        siCerca: !riquadro.classList.contains('hidden'), scritto: elementi.get('gameModePill').textContent
    };
    await online.cleanupActiveOnlineMatch();

    // I messaggi si rompono: la partita comincia lo stesso, la mossa dell'altro arriva, e uscendo non si ascolta piu' niente
    globalThis.__stanza = { ...partita, whiteUid: 'lui', whiteName: 'Luca', blackUid: null, status: 'waiting' };
    await online.joinOnlineMatchById('ZUABCI');
    chess.move({ from: 'e2', to: 'e4' });
    const dopoE4 = chess.fen();
    chess.reset();
    for (const id of ['messaggiTitolo', 'messaggiBtnTesto']) elementi.set(id, Object.defineProperty({}, 'textContent', { set() { throw new Error('rotto'); } }));
    errori.length = 0;
    consegna(TAVOLO + 'ZUABCI', { ...partita, whiteUid: 'lui', whiteName: 'Luca', blackUid: 'io', blackName: 'Anna', fen: dopoE4 });
    passi.rotti = { mosse: chess.history(), avversario: elementi.get('topPlayerName').textContent, errori };
    await online.cleanupActiveOnlineMatch();
    passi.rotti.uscita = daAllora().ascolti;
}

console.log(JSON.stringify({
    passi, importato, risposte, avvisi, guasti, subito, dopoITocchi, dopoDieciSecondi, allaFine, partenze,
    chiamate: globalThis.__chiamate, posti: [...globalThis.__posti], allaChiusura: allaChiusura.size
}));
process.exit(0);

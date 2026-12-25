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
 * - linea        Firebase funziona: una partita con un amico, chi lascia la pagina e
 *                ci torna, chi la ricarica, i due orologi, il tempo che scade
 *
 * La pagina e' aperta da un link d'invito, come fa chi riceve un messaggio.
 *
 * Lo usano tests/senza-google.test.mjs, tests/messaggi-schermo.test.mjs e
 * tests/linea.test.mjs.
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
        export const onAuthStateChanged = (auth, fn) => { globalThis.__chiamate.push('onAuthStateChanged'); globalThis.__riapri = () => fn({ uid: 'io' }); fn({ uid: 'io' }); };`,
    'firebase-firestore.js': `
        const annota = (nome) => (...dati) => { globalThis.__chiamate.push(nome); return { nome, dati }; };
        // Il posto nel database: deve essere quello delle regole. Il codice della stanza e' a caso, e si toglie
        const annotaPosto = (nome) => (db, ...posto) => { globalThis.__posti.add(posto.join('/').replace(/ZU[A-Z0-9]{4}(?=$|\\/)/, '')); return { ...annota(nome)(), posto: posto.join('/') }; };
        const scrittura = (nome) => async (dove, dati) => { globalThis.__chiamate.push(nome); globalThis.__scritture.push({ nome, posto: dove.posto, dati }); await globalThis.__mentre?.(nome); };
        export const getFirestore = annota('getFirestore');
        export const doc = annotaPosto('doc');
        export const getDoc = async () => { globalThis.__chiamate.push('getDoc'); return { exists: () => Boolean(globalThis.__stanza), data: () => globalThis.__stanza }; };
        // Guarda e scrive in un colpo solo, sulla stanza com'e' in quel momento
        export const runTransaction = async (db, fn, { maxAttempts } = {}) => {
            await globalThis.__viaggio;
            globalThis.__chiamate.push('runTransaction ' + maxAttempts);
            // La risposta puo' tardare anche quando il server ha gia' fatto
            const scritte = [], stanza = globalThis.__stanza, ritorno = globalThis.__ritorni.shift();
            try {
                await fn({
                    get: async (dove) => { globalThis.__domande.push(dove.posto); return { exists: () => Boolean(stanza), data: () => stanza }; },
                    update: (dove, campi) => { scritte.push(campi); }
                });
                if (globalThis.__stanza !== stanza) throw Object.assign(new Error('cambiata intanto'), { code: 'aborted' });
                for (const campi of scritte) {
                    globalThis.__chiamate.push('scrive ' + Object.keys(campi));
                    globalThis.__ingressi.push(campi);
                    globalThis.__stanza = { ...globalThis.__stanza, ...campi };
                }
            } finally { await ritorno; }
        };
        export const disableNetwork = async () => { globalThis.__chiamate.push('disableNetwork'); };
        export const enableNetwork = async () => { globalThis.__chiamate.push('enableNetwork'); };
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
globalThis.__ritorni = [];
globalThis.__domande = [];
globalThis.__ascolti = new Set();
globalThis.__nonSiEntra = caso === 'accesso-torna';
let arriva = () => {};
if (caso.startsWith('tace')) globalThis.__arriva = new Promise((r) => { arriva = r; });
if (caso === 'accesso-tace') globalThis.__accesso = new Promise((r) => { arriva = r; });
const avvisi = [];
const elementi = new Map();
const finestra = {}; // come il browser: la stessa funzione non si aggiunge due volte
const ascolta = (tipo, fn) => { (finestra[tipo] ||= new Set()).add(fn); };
const succede = (tipo, dati = {}) => { for (const fn of finestra[tipo] || []) fn({ type: tipo, ...dati }); };

function elemento(id = '') {
    const classi = new Set();
    return {
        id, dataset: {}, textContent: '', style: { setProperty() {} }, children: [], hidden: false, value: '',
        classList: {
            add: (...c) => c.forEach((x) => classi.add(x)), remove: (...c) => c.forEach((x) => classi.delete(x)),
            toggle: (c, v) => (v ? classi.add(c) : classi.delete(c)), contains: (c) => classi.has(c)
        },
        append(...figli) { this.children.push(...figli); },
        contains: () => false, replaceChildren(...figli) { this.children = figli; },
        // Un avviso e' cio' che entra nel riquadro degli avvisi
        appendChild(figlio) { if (id === 'toastContainer') avvisi.push(figlio.children.map((f) => f.textContent).join('')); },
        getClientRects: () => (classi.has('hidden') ? [] : [{}]),
        innerHTML: '', prepend() {}, remove() {}, focus() {}, setAttribute() {}, removeAttribute() {},
        ascolti: {}, addEventListener(tipo, fn) { this.ascolti[tipo] = fn; }, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => []
    };
}

globalThis.document = {
    getElementById: (id) => { if (!elementi.has(id)) elementi.set(id, elemento(id)); return elementi.get(id); },
    createElement: () => elemento(), querySelector: () => null, querySelectorAll: () => [],
    body: elemento('body'), documentElement: elemento('html'), addEventListener: ascolta, removeEventListener: (tipo, fn) => finestra[tipo]?.delete(fn), visibilityState: 'visible'
};
globalThis.window = { addEventListener: ascolta, location: { search: caso === 'linea' ? '' : '?stanza=ZUABCD', pathname: '/' }, history: { replaceState() {} }, dispatchEvent(e) { succede(e.type, { detail: e.detail }); }, matchMedia: () => ({ matches: false, addEventListener() {} }) };
// Nel caso «messaggi» il telefono ricorda due cassette: una dimenticata, e quella della stanza dell'invito
const memoria = new Map(caso === 'messaggi' ? [['zerouno_cassette', '["ZUVECC","ZUABCD"]']] : []);
globalThis.localStorage = { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => { memoria.set(k, v); }, removeItem: (k) => { memoria.delete(k); } };
// La memoria della scheda: resta se la pagina si ricarica
const scheda = new Map();
globalThis.sessionStorage = { getItem: (k) => scheda.get(k) ?? null, setItem: (k, v) => { scheda.set(k, v); }, removeItem: (k) => { scheda.delete(k); } };
globalThis.requestAnimationFrame = (fn) => fn();
// Gli errori annunciati dal gioco non sono un guasto della prova
const errori = [];
console.error = (...dati) => { errori.push(dati.map((d) => (d && d.message) || d).join(' ')); };

/* Per «linea» il tempo e l'orologio della partita vanno a mano */
const battiti = [];
const polsi = [];
let scarto = 0;
if (caso === 'linea') {
    const oraVera = Date.now;
    Date.now = () => oraVera() + scarto;
    globalThis.setInterval = (fn, ms) => { if (ms === 1000) battiti.push(fn); if (ms === 10000) polsi.push(fn); return battiti.length + polsi.length; };
    globalThis.clearInterval = () => {};
}

/* Le sveglie lunghe non si aspettano: si segnano, e si fanno suonare a mano */
const sveglie = new Map();
const { setTimeout: aspettaDavvero, clearTimeout: smettiDavvero } = globalThis;
globalThis.setTimeout = (fn, ms, ...resto) => {
    // Per «linea» anche i secondi del cartello dello sponsor (ui/cartello.js) passano a mano
    if (!(ms >= (caso === 'linea' ? 3500 : 5000) || (caso === 'linea' && ms === 1000))) return aspettaDavvero(fn, ms, ...resto);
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
        syncOnlineMove: () => online.syncOnlineMove({ from: 'e2', to: 'e4' }, ''),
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

if (online.onlinePronto() && caso !== 'messaggi' && caso !== 'linea') {
    nelMezzoDiUnaPartita('b');
    globalThis.__chiamate.push('--- stanza');
    await online.createOnlineRoom(true);
    partenze.stanza = comeParte();
    globalThis.__chiamate.push('--- mossa');
    const prima = chess.fen();
    globalThis.__stanza = { status: 'active', fen: prima };
    chess.move({ from: 'e2', to: 'e4' });
    await online.syncOnlineMove({ from: 'e2', to: 'e4' }, prima);
    nelMezzoDiUnaPartita('w');
    globalThis.__stanza = { status: 'waiting', whiteUid: 'un altro', whiteName: 'Anna', isPrivate: true };
    globalThis.__chiamate.push('--- ingresso');
    await entraDallInvito();
    partenze.ingresso = comeParte();
    // E chi chiude la pagina mentre aspetta toglie la sua stanza
    globalThis.__stanza = { status: 'waiting', whiteUid: 'io' };
    globalThis.__chiamate.push('--- chiusura');
    succede('pagehide');
    await finche(() => globalThis.__chiamate.at(-1) === 'deleteDoc');
}

/* Due al tavolo che si scrivono, e poi chi guarda la partita di altri due */
const passi = {};
if (caso === 'messaggi') {
    const { setupMessaggi } = await import('../../src/ui/messaggi.js');
    document.getElementById('gameOverModal').classList.add('hidden'); // com'e' nella pagina: la partita non e' finita
    setupMessaggi();
    const TAVOLO = 'artifacts/scacchi-zerouno-world/public/data/chess_matches/';
    // Il cartello dello sponsor: chi lo vede, e quando
    const sponsor = document.getElementById('cartello').classList;
    sponsor.add('hidden'); // com'e' nella pagina
    const cartello = () => !sponsor.contains('hidden');
    passi.sponsor = {};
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
    passi.sponsor.inAttesa = cartello();
    consegna(TAVOLO + codice, partita);
    passi.arrivato = daAllora();
    passi.sponsor.arrivato = cartello();
    consegna(`${TAVOLO}${codice}/messaggi/io`, null);
    passi.ricordateSubito = memoria.get('zerouno_cassette').replace(codice, 'CODICE');
    consegna(`${TAVOLO}${codice}/messaggi/lui`, { da: 'io', privata: true, n: 0 });
    consegna(`${TAVOLO}${codice}/messaggi/io`, { da: 'lui', privata: true, n: 0 });
    await finche(() => false, 40);
    passi.aperta = daAllora();
    passi.ricordate = memoria.get('zerouno_cassette').replace(codice, 'CODICE');
    // Ogni mossa riporta il documento della partita: la conversazione resta quella
    consegna(TAVOLO + codice, { ...partita, updatedAt: 2 });
    consegna(`${TAVOLO}${codice}/messaggi/io`, { da: 'lui', privata: true, n: 1, frase: 'ciao' });
    await finche(() => false, 40);
    passi.letto = daAllora();
    passi.fumetto = elementi.get('messaggioArrivatoTesto').textContent;
    // Si risponde col modulo vero; l'altro non lo prende, passano dieci secondi, e si esce
    document.getElementById('messaggiFrasi').children[1].children[0].ascolti.click({}); // la prima fila sono gli emoji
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
    succede('pagehide');
    passi.paginaChiusa = daAllora().scritture;

    // Chi guarda: stessa partita, ma i due posti sono di altri
    globalThis.__stanza = { ...partita, whiteUid: 'uno', blackUid: 'due' };
    await online.joinOnlineMatchById('ZUABCD');
    globalThis.__scritture.length = 0;
    consegna(TAVOLO + 'ZUABCD', globalThis.__stanza);
    await finche(() => false, 40);
    passi.guarda = { spettatore: state.spectator, ...daAllora() };
    passi.sponsor.guarda = cartello();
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

/* Una partita con un amico: chi lascia la pagina e ci torna, i due orologi, il tempo che scade */
if (caso === 'linea') {
    const { ZeroUnoChessEngine } = await import('../../src/engine/chess-engine.js');
    const { conOrologi } = await import('../../src/online/orologi.js');
    const { executeMove } = await import('../../src/ui/input.js');
    const STANZE = 'artifacts/scacchi-zerouno-world/public/data/chess_matches/';
    const respiro = () => finche(() => false, 40);
    const orologi = () => [state.whiteTimeSeconds, state.blackTimeSeconds];
    /** Un battito dell'orologio, dopo tot secondi: piu' di uno vuol dire che la pagina dormiva. */
    const batte = (secondi) => { scarto += secondi * 1000; battiti.at(-1)(); };
    const suona = (ms) => { for (const [chiave, fn] of [...sveglie]) if (chiave.ms === ms) { sveglie.delete(chiave); fn(); } };
    const daAllora = (lista) => lista.splice(0).map(({ updatedAt, ...resto }) => resto);
    const ingressi = globalThis.__ingressi;

    // Contro il computer si era scelto un altro tempo: online vale quello solito, uguale per tutti e due
    state.timeControlId = 'blitz-3-2';
    await online.createOnlineRoom(true);
    const codice = state.currentMatchId;
    let stanza = { status: 'waiting', isPrivate: true, whiteUid: 'io', whiteName: 'Anna', blackUid: null, fen: chess.fen(), pgn: '' };
    /** Cambia la stanza, e la manda a chi l'ascolta come fa il database. */
    const arriva2 = (campi = {}) => {
        stanza = globalThis.__stanza = { ...stanza, ...campi };
        for (const a of [...globalThis.__ascolti]) if (a.posto === STANZE + codice) a.fn({ exists: () => true, data: () => stanza });
    };
    /** La mossa dell'altro, con gli orologi che ha scritto lui (un gioco vecchio non li scrive). */
    const luiMuove = (from, to, bianco, nero) => {
        const g = new ZeroUnoChessEngine();
        for (const m of chess.history({ verbose: true })) g.move({ from: m.from, to: m.to, promotion: m.promotion });
        g.move({ from, to, promotion: 'q' });
        return { fen: g.fen(), pgn: bianco === undefined ? g.pgn() : conOrologi(g.pgn(), bianco, nero), lastFrom: from, lastTo: to };
    };
    const ioMuovo = async (from, to) => { await executeMove(from, to); await respiro(); const scritto = daAllora(ingressi); stanza = globalThis.__stanza = { ...stanza, ...scritto.at(-1) }; return scritto; };
    const asciolti = () => [...globalThis.__ascolti].filter((a) => a.posto === STANZE + codice).length;

    const sponsor = document.getElementById('cartello').classList;
    sponsor.add('hidden'); // com'e' nella pagina
    const cartello = () => !sponsor.contains('hidden');
    arriva2({ status: 'active', blackUid: 'lui', blackName: 'Luca' });
    passi.sponsor = { comincia: cartello() };
    avvisi.length = 0;
    passi.partenza = orologi();
    batte(90);
    passi.primaDellaPrimaMossa = orologi();
    passi.primaMossa = await ioMuovo('e2', 'e4');
    for (let i = 0; i < 5; i++) batte(1);
    passi.luiPensa = orologi();
    suona(1000);
    arriva2(luiMuove('e7', 'e5', 600, 597));
    // Lui ha mosso dopo un secondo: il cartello resta i suoi tre, e poi se ne va da solo
    passi.sponsor.luiHaMosso = [cartello()];
    for (let i = 0; i < 2; i++) { suona(1000); passi.sponsor.luiHaMosso.push(cartello()); }
    passi.luiHaMosso = orologi();
    batte(60);
    passi.dormoIoToccaAMe = orologi();
    await ioMuovo('g1', 'f3');
    batte(100);
    arriva2(luiMuove('b8', 'c6', 540, 587));
    passi.dormoIoToccaALui = orologi();
    await ioMuovo('f1', 'c4');
    batte(50);
    arriva2(luiMuove('f8', 'c5'));
    passi.giocoVecchio = orologi();

    // Si lascia la pagina un momento, e il browser la ridà com'era: si e' ancora al tavolo
    globalThis.__chiamate.length = 0;
    succede('pagehide', { persisted: true });
    passi.messaDaParte = { tavolo: state.currentMatchId === codice, ascolti: asciolti() };
    succede('pageshow', { persisted: true });
    await respiro();
    passi.ridata = globalThis.__chiamate.splice(0);

    // La mossa viaggia per quaranta secondi: si dice, si rifa' il collegamento, e a lui non si contano
    let sblocca;
    globalThis.__viaggio = new Promise((ok) => { sblocca = ok; });
    scarto += 10000;
    const prima = orologi();
    const primaDellaMia = { fen: stanza.fen, pgn: stanza.pgn, lastFrom: stanza.lastFrom, lastTo: stanza.lastTo };
    const mossa = executeMove('d2', 'd3');
    await respiro();
    passi.mossaFerma = { fatta: chess.history().at(-1), avvisi: [...avvisi] };
    for (let i = 0; i < 40; i++) batte(1);
    const inViaggio = orologi();
    suona(4000);
    await respiro();
    passi.mossaLenta = { avvisi: avvisi.splice(0), rifatto: globalThis.__chiamate.filter((c) => c.endsWith('Network')), suoi: prima[1] - inViaggio[1] };
    sblocca();
    globalThis.__viaggio = null;
    await mossa;
    await respiro();
    passi.mossaLenta.arrivata = prima[1] - orologi()[1];
    stanza = globalThis.__stanza = { ...stanza, ...daAllora(ingressi).at(-1) };

    // Un gioco non aggiornato rispedisce in ritardo la sua mossa e cancella la mia: qui non si torna indietro, si riconsegna
    const conLaMia = stanza.fen;
    arriva2(primaDellaMia);
    await respiro();
    passi.cancellata = { mosse: chess.history().at(-1), riscritta: daAllora(ingressi).map((c) => c.fen === conLaMia), stanza: globalThis.__stanza.fen === conLaMia, avvisi: avvisi.splice(0) };
    stanza = globalThis.__stanza;

    // L'ascolto cade: dopo un respiro si rifa', e la partita e' sempre quella
    for (const a of [...globalThis.__ascolti]) if (a.posto === STANZE + codice) { globalThis.__ascolti.delete(a); a.guasto(new Error('caduto')); }
    passi.ascoltoCaduto = [asciolti()];
    suona(4000);
    passi.ascoltoCaduto.push(asciolti());
    arriva2();
    passi.ascoltoCaduto.push(avvisi.length);

    // Si riapre il link dell'invito: gli orologi sono quelli scritti nella stanza
    online.cleanupActiveOnlineMatch();
    passi.uscito = { ricorda: scheda.has('zerouno_tavolo'), entra: await online.joinOnlineMatchById(codice), orologi: orologi() };

    // La pagina si chiude mentre tocca a lui, e si riapre mezzo minuto dopo: lui ha mosso in dieci secondi
    const mossaMentreNonCiSono = luiMuove('g8', 'f6', 450, 577);
    succede('pagehide', { persisted: false });
    passi.chiusa = { tavolo: state.currentMatchId, ricorda: scheda.has('zerouno_tavolo') };
    stanza = globalThis.__stanza = { ...stanza, ...mossaMentreNonCiSono };
    scarto += 30000;
    state.vista = 'menu';
    chess.reset();
    avvisi.length = 0;
    globalThis.__riapri();
    await respiro();
    passi.riaperta = { tavolo: state.currentMatchId === codice, vista: state.vista, mosse: chess.history(), avvisi: avvisi.splice(0), orologi: orologi(), ultima: state.lastMoveSquares };
    // La stanza dice com'e' la partita: e' gia' cominciata, il cartello non torna
    arriva2({});
    passi.sponsor.riaperta = [cartello(), state.vista];
    // E se intanto toccava ancora a chi e' uscito, il tempo e' tutto suo
    const { tavoloRicordato } = await import('../../src/online/linea.js');
    const rientro = async (secondi) => {
        scarto += secondi * 1000;
        const ritorno = tavoloRicordato();
        await online.cleanupActiveOnlineMatch();
        state.vista = 'menu';
        await online.joinOnlineMatchById(codice, { ritorno });
        avvisi.length = 0;
        return orologi();
    };
    passi.toccavaAMe = await rientro(25);
    // Una volta sola: chi poi torna al menu non viene rimesso al tavolo
    online.cleanupActiveOnlineMatch();
    state.vista = 'menu';
    globalThis.__riapri();
    await respiro();
    passi.dopoIlMenu = state.currentMatchId;

    // Il tavolo ricordato non c'e' piu', o non e' piu' nostro: si resta nel menu, senza avvisi
    const buona = stanza;
    passi.persa = [];
    for (const come of [null, { ...buona, status: 'finished' }, { ...buona, whiteUid: 'uno', blackUid: 'due' }, { ...buona, whiteUid: 'uno', blackUid: null, status: 'waiting' }]) {
        globalThis.__stanza = come;
        scheda.set('zerouno_tavolo', '{}');
        passi.persa.push([await online.joinOnlineMatchById(codice, { ritorno: { bianco: 1, nero: 1, tocca: 'w', passati: 1 } }), scheda.has('zerouno_tavolo'), state.vista]);
    }
    passi.persaAvvisi = avvisi.splice(0);

    // L'ascolto e' fermo a prima, e la linea risponde: guardando nella stanza la mossa dell'altro si trova lo stesso
    globalThis.__stanza = stanza = buona;
    await online.joinOnlineMatchById(codice);
    arriva2();
    await ioMuovo('b1', 'c3');
    globalThis.__chiamate.length = 0;
    await polsi.at(-1)();
    const inPari = [...globalThis.__chiamate];
    globalThis.__stanza = { ...globalThis.__stanza, ...luiMuove('d7', 'd6', 400, 560) };
    await polsi.at(-1)();
    passi.ascoltoFermo = { inPari, mosse: chess.history().slice(-2), orologi: orologi(), rifatto: globalThis.__chiamate.filter((c) => c.endsWith('Network')) };
    // Chi aspetta l'amico guarda anche lui: l'ascolto poteva essersi perso il suo arrivo
    await online.createOnlineRoom(true);
    globalThis.__stanza = { ...stanza, status: 'active', blackUid: 'lui', blackName: 'Luca', fen: chess.fen(), pgn: '' };
    avvisi.length = 0;
    await polsi.at(-1)();
    passi.arrivoPerso = { avvisi: avvisi.splice(0), aspetta: !document.getElementById('matchmakingOverlay').classList.contains('hidden') };
    ingressi.length = 0;

    // La conferma si perde e si riprova; intanto dall'ascolto arriva la risposta dell'altro: quello che la prova ha letto e' piu' vecchio
    globalThis.__stanza = stanza = buona;
    await online.joinOnlineMatchById(codice);
    arriva2();
    let torna;
    globalThis.__ritorni.push(new Promise(() => {}), new Promise((ok) => { torna = ok; }));
    const persa = executeMove('b1', 'c3');
    await respiro();
    suona(4000);
    await respiro();
    stanza = globalThis.__stanza;
    arriva2(luiMuove('d7', 'd6', 400, 560));
    torna();
    await persa;
    await respiro();
    passi.lettaPrima = { mossa: chess.history().slice(-2), scritture: daAllora(ingressi).length, orologi: orologi() };
    // E lo stesso guardando nella stanza mentre si aspetta
    await ioMuovo('c1', 'g5');
    globalThis.__ritorni.push(new Promise((ok) => { torna = ok; }));
    globalThis.__chiamate.length = 0;
    const sguardo = polsi.at(-1)();
    await respiro();
    arriva2(luiMuove('h7', 'h6', 390, 550));
    torna();
    await sguardo;
    passi.sguardoPrima = { mossa: chess.history().slice(-2), rifatto: globalThis.__chiamate.filter((c) => c.endsWith('Network')) };
    ingressi.length = avvisi.length = 0;

    // Il tempo che scade
    globalThis.__stanza = stanza = buona;
    const scade = async (colore, secondi, { stanzaAltrove = false, fen = null, guarda = false, attese = 1 } = {}) => {
        await online.cleanupActiveOnlineMatch();
        globalThis.__stanza = stanza = buona;
        await online.joinOnlineMatchById(codice);
        if (fen) { chess.load(fen); chess.move(chess.moves({ verbose: true })[0]); if (chess.turn() !== colore) chess.move(chess.moves({ verbose: true })[0]); }
        else if (chess.turn() !== colore) chess.move(chess.moves({ verbose: true })[0]);
        globalThis.__stanza = { ...buona, fen: stanzaAltrove ? 'un\'altra' : chess.fen() };
        state.matchEnded = false;
        state.spectator = guarda;
        ingressi.length = 0;
        globalThis.__domande.length = 0;
        state[colore === 'w' ? 'whiteTimeSeconds' : 'blackTimeSeconds'] = 1;
        for (let i = 0; i < attese; i++) { batte(secondi); await respiro(); }
        return { domande: globalThis.__domande.length, scritto: daAllora(ingressi).map((c) => [c.status, c.winnerTitle, c.winnerSubtitle]), finita: state.matchEnded };
    };
    passi.tempo = {
        mio: await scade('w', 1),
        mioMaAndataAvanti: await scade('w', 1, { stanzaAltrove: true }),
        suoSubito: await scade('b', 1),
        suoDopoMezzoMinuto: await scade('b', 16, { attese: 3 }),
        chiGuarda: await scade('w', 16, { attese: 3, guarda: true }),
        controSoloIlRe: await scade('w', 1, { fen: '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1' })
    };

    // Scacco matto con la linea muta: la fine si vede subito, senza aspettare la rete
    await scade('w', 0, { attese: 0 });
    chess.load('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1');
    globalThis.__viaggio = new Promise(() => {});
    await executeMove('a1', 'a8');
    passi.matto = [state.matchEnded, elementi.get('modalOutcomeSubtitle').textContent];

    // Senza la sua stanza la mossa resterebbe solo qui: non si fa, e si dice cosa fare
    passi.staccata = [];
    avvisi.length = 0;
    for (const privata of [true, false]) {
        chess.reset();
        Object.assign(state, { currentMatchId: null, matchEnded: false, onlinePrivata: privata });
        await executeMove('e2', 'e4');
        passi.staccata.push([chess.history().length, avvisi.splice(0)]);
    }
}

console.log(JSON.stringify({
    passi, importato, risposte, avvisi, guasti, subito, dopoITocchi, dopoDieciSecondi, allaFine, partenze,
    chiamate: globalThis.__chiamate, posti: [...globalThis.__posti], allaChiusura: finestra.pagehide?.size ?? 0
}));
process.exit(0);

/**
 * MULTIPLAYER IN TEMPO REALE (FIREBASE FIRESTORE)
 *
 * Connessione, autenticazione anonima, sala, stanze, mosse.
 *
 * Due modi di giocare con una persona:
 * - con un amico: una stanza PRIVATA e un link da mandargli
 *   (createOnlineRoom(true), poi ui/attesa.js mostra l'invito);
 * - con il mondo: findOrCreateWorldMatch(). Se qualcuno aspetta gia' nella
 *   sala si entra nella sua stanza; se no se ne apre una PUBBLICA e si
 *   aspetta, dando un segno di vita ogni venti secondi. Fino al 1.12.2026
 *   la stanza pubblica non nasceva mai, e chi sceglieva «il mondo» finiva
 *   sempre contro il computer: adesso due persone che cercano si trovano.
 *
 * Senza configurazione Firebase (firebase.config.js nella radice, tenuto
 * fuori da git) questo modulo non si connette e il gioco resta locale.
 */

import { ZeroUnoChessEngine } from '../engine/chess-engine.js';
import { APP_ID, loadFirebaseConfig, LOBBY_MAX_ROOMS } from '../config/app.config.js';
import { chess, state } from '../core/state.js';
import { playChessSound } from '../core/sound.js';
import { showToast, getPlayerNickname } from '../core/utils.js';
import { renderBoard } from '../ui/board.js';
import { updatePlayerCardsUI, startMatchTimers, activeTimeControl, renderTimersUI, setArbitroDelTempo } from '../ui/panels.js';
import { checkAndHandleGameOver, concludiPartita } from '../ui/gameover.js';
import { mostraInvito, mostraRicerca, nascondiAttesa } from '../ui/attesa.js';
import { chiudiSostegno } from '../ui/sostegno.js';
import { mostraSponsor, chiudiSponsorAppenaSiPuo } from '../ui/cartello.js';
import { exitReview } from '../ui/review.js';
import { vaiAllaPartita } from '../ui/schermi.js';
import { visibleLobbyRooms, displayName, isValidRoomCode, pickRoomToJoin, MATCH_HEARTBEAT_MS } from './lobby.js';
import { nomeAutomatico, NOME_NASCOSTO } from './nomi.js';
import { apriMessaggi, chiudiMessaggi } from '../ui/messaggi.js';
import { cassetteAperte, segnaAperta, segnaChiusa } from './messaggi.js';
import { findMoveToFen, mosseFinoA } from './sync.js';
import { creaLinea, ricordaTavolo, dimenticaTavolo, tavoloRicordato, ATTESA_MOSSA_MS } from './linea.js';
import { contaDaAdesso, dopoLaSuaMossa, conOrologi, orologiScritti } from './orologi.js';
import { vincitoreDaTitolo, titoloNeutro, MOTIVI } from '../game/esito.js';
import { traduci, nomeMostrato } from '../lingue/lingua.js';

/*
 * REGOLA DI QUESTO MODULO: tutto cio' che arriva da Firestore o
 * dall'indirizzo della pagina l'ha scritto qualcun altro. Si mostra
 * sempre come testo (textContent), mai come HTML, e i nomi passano da
 * displayName(). Un test in tests/online.test.mjs lo controlla.
 */

/*
 * FIREBASE ARRIVA DOPO, E NESSUNO LO ASPETTA (10.12.2026)
 *
 * Fino alla v40 i suoi tre pezzi erano import in cima a questo file. Un
 * import fisso ferma tutta la catena: col server di Google muto, o chiuso
 * da un filtro, il gioco non partiva nemmeno contro il computer. Adesso li
 * chiede caricaFirebase(), a gioco gia' avviato.
 *
 * Finche' non arrivano, onlinePronto() e' falso: nessuna funzione di questo
 * modulo usa i nomi qui sotto prima di averlo controllato.
 */
const FIREBASE = 'https://www.gstatic.com/firebasejs/11.6.1/';

let initializeApp, getAuth, signInAnonymously, onAuthStateChanged;
let doc, getDoc, setDoc, updateDoc, deleteDoc, runTransaction, onSnapshot, collection, getFirestore, query, where, orderBy, limit, disableNetwork, enableNetwork;

async function caricaFirebase() {
    const [app, auth, firestore] = await Promise.all([
        import(FIREBASE + 'firebase-app.js'),
        import(FIREBASE + 'firebase-auth.js'),
        import(FIREBASE + 'firebase-firestore.js')
    ]);
    ({ initializeApp } = app);
    ({ getAuth, signInAnonymously, onAuthStateChanged } = auth);
    ({ doc, getDoc, setDoc, updateDoc, deleteDoc, runTransaction, onSnapshot, collection, getFirestore, query, where, orderBy, limit, disableNetwork, enableNetwork } = firestore);
}

/**
 * Perche' e' finita, detto dall'altra parte. Si mostrano solo i nostri motivi:
 * con un gioco modificato li' ci si poteva scrivere quello che si voleva, anche
 * a uno sconosciuto (19.12.2026).
 */
const motivoNostro = (scritto) => (Object.values(MOTIVI).includes(scritto) ? scritto : 'Partita finita');

/**
 * Una partita con una persona parte da una scacchiera pulita: via la mossa che
 * si stava rivedendo, il pezzo gia' scelto e l'ultima mossa. Un invito puo'
 * arrivare mentre si gioca contro il computer (10.12.2026).
 */
function scacchieraPulita() {
    exitReview();
    chess.reset();
    state.selectedSquare = null;
    state.legalMovesForSelected = [];
    state.lastMoveSquares = { from: null, to: null };
}

/** Il percorso di una stanza nel database, o di qualcosa che sta dentro la stanza. */
function stanzaRef(code, ...dentro) {
    return doc(state.db, 'artifacts', APP_ID, 'public', 'data', 'chess_matches', code, ...dentro);
}

/**
 * La posta fra i due giocatori di una stanza (19.12.2026). Cosa si scrive lo
 * decide messaggi.js, che spiega anche le cassette; chi puo' scriverlo, le
 * regole del database. Ogni scrittura e' la cassetta intera: cosi' svuotandola
 * le parole spariscono dal database.
 */
function postaFra(code, lui, privata) {
    const io = state.currentUser.uid;
    const mia = stanzaRef(code, 'messaggi', io);
    const sua = stanzaRef(code, 'messaggi', lui);
    const ascolta = (cassetta) => (fn, guasto) => onSnapshot(cassetta, (letta) => fn(letta.exists() ? letta.data() : null), guasto);
    return {
        ascoltaMia: ascolta(mia),
        ascoltaSua: ascolta(sua),
        apri: () => {
            // Anche prima: se il telefono si spegne senza la conferma, la cassetta puo' esserci lo stesso
            segnaAperta(code);
            return setDoc(mia, { da: lui, privata, n: 0 }).then(() => segnaAperta(code));
        },
        prendi: (n) => setDoc(mia, { da: lui, privata, n }),
        metti: (n, messaggio) => setDoc(sua, { da: io, privata, n, ...messaggio }),
        riprendi: (n) => setDoc(sua, { da: io, privata, n }),
        chiudi: () => deleteDoc(mia).then(() => segnaChiusa(code))
    };
}

/** Le cassette rimaste aperte da partite di prima (telefono spento di colpo) si tolgono. */
function togliCassetteDimenticate(tranne) {
    for (const code of cassetteAperte()) {
        if (code === tranne || code === state.currentMatchId) continue;
        deleteDoc(stanzaRef(code, 'messaggi', state.currentUser.uid)).then(() => segnaChiusa(code), () => {});
    }
}

const TESTI_RETE = {
    online: 'Con chi cerca una partita adesso',
    locale: 'Serve la connessione a internet',
    errore: 'Adesso non raggiungibile: riprova tra poco'
};

/** Cosa dice il menu adesso; null finche' non si sa. */
let rete = null;

/**
 * Lo stato della rete, scritto dentro la scelta «Online con il mondo»:
 * si legge proprio dove serve saperlo.
 *
 * @param {'online'|'locale'|'errore'} mode
 */
function setNetworkStatus(mode) {
    rete = mode;
    const netDot = document.getElementById('networkDot');
    const netText = document.getElementById('networkText');
    if (!netDot || !netText) return;

    netDot.dataset.mode = mode;
    netText.textContent = traduci(TESTI_RETE[mode] || TESTI_RETE.locale);
}

/**
 * Dopo quanto silenzio il menu dice che l'online non c'e'. Di solito bastano
 * uno o due secondi; se Firebase arriva dopo, la scritta torna quella giusta.
 */
const SILENZIO_MASSIMO_MS = 10 * 1000;

/** Vero quando si puo' giocare online. */
export function onlinePronto() {
    return Boolean(state.currentUser && state.db);
}

/**
 * L'online non c'e': si dice perche', e si riprova.
 *
 * Senza la seconda parte «riprova tra poco» era una bugia: un collegamento
 * fallito all'apertura restava fallito fino alla ricarica della pagina, e ogni
 * tocco dava solo l'avviso (revisione del 10.12.2026). Adesso, se Firebase nel
 * frattempo e' tornato, si accende, e al tocco dopo si gioca. Provato in
 * Chrome: un browser che si ricorda il primo fallimento (Firefox prima della
 * 155) ha ancora bisogno della ricarica.
 *
 * @param {string} senzaRete   l'avviso quando manca internet
 * @param {string} senzaGoogle l'avviso quando internet c'e' e l'online no
 */
function nonPronto(senzaRete, senzaGoogle) {
    showToast(rete === 'locale' ? senzaRete : senzaGoogle);
    initFirebase();
    return false;
}

/** Vero mentre si prova: piu' tocchi insieme non fanno partire piu' prove. */
let inAvvio = false;

/**
 * I messaggi e il cartello dello sponsor sono un di piu': se li' si rompe qualcosa, la partita va avanti.
 * Con un errore nell'avvio restava «In attesa del tuo amico» con l'amico gia' seduto.
 */
function senzaFermare(fai) {
    try {
        fai();
    } catch (err) {
        console.error('Errore intorno alla partita:', err);
    }
}

const SOLO_GUARDATA = new Error('niente da scrivere nella stanza');

/**
 * Scrive nella stanza solo se serve ancora: guarda com'e' sul server e scrive nello
 * stesso colpo (una transazione). Cosi' si puo' riprovare senza paura: una mossa gia'
 * arrivata non si riscrive, e una rispedita in ritardo non cancella la risposta
 * dell'altro (22.12.2026).
 *
 * @param {string} stanza
 * @param {(d: object) => boolean} serve   guarda la stanza e dice se c'e' da scrivere
 * @param {(d: object) => object} [campi]  cosa scrivere
 * @returns {Promise<object|null>} null se ha scritto; se no la stanza, com'e' sul server
 */
async function scriviSe(stanza, serve, campi) {
    const dove = stanzaRef(stanza);
    let trovata = null;
    try {
        await runTransaction(state.db, async (t) => {
            const letta = await t.get(dove);
            if (!letta.exists()) throw Object.assign(new Error('la stanza non c\'è più'), { code: 'not-found' });
            trovata = letta.data();
            if (!serve(trovata)) throw SOLO_GUARDATA;
            t.update(dove, { ...campi(trovata), updatedAt: Date.now() });
        }, { maxAttempts: 1 }); // a riprovare ci pensa linea.js
        return null;
    } catch (err) {
        if (err === SOLO_GUARDATA) return trovata;
        throw err;
    }
}

/** Mette in pari la scacchiera con la stanza; c'e' mentre si sta a un tavolo (listenToActiveMatch). */
let mettiInPari = null;

/**
 * Guarda com'e' davvero la stanza, senza passare dall'ascolto: quello puo' essere muto,
 * o fermo a prima.
 * @returns {Promise<boolean>} vero se l'ascolto si era perso qualcosa
 */
async function guardaLaStanza() {
    const stanza = state.currentMatchId, fen = chess.fen();
    const trovata = await scriviSe(stanza, () => false);
    // Intanto e' arrivato da se', o si e' usciti
    if (state.currentMatchId !== stanza || chess.fen() !== fen || state.matchEnded || !mettiInPari) return false;
    return mettiInPari(trovata);
}

/** Si aspetta che qualcuno si sieda al proprio tavolo. */
function siAspettaQualcuno() {
    const riquadro = document.getElementById('matchmakingOverlay');
    return Boolean(riquadro && !riquadro.classList.contains('hidden'));
}

/** Il collegamento con l'altro giocatore (linea.js). Chiudere e riaprire la rete di Firestore butta via i collegamenti muti. */
const linea = creaLinea({
    riapri: async () => {
        await disableNetwork(state.db);
        await enableNetwork(state.db);
    },
    guarda: guardaLaStanza,
    alTavolo: () => state.gameMode === 'online' && Boolean(state.currentMatchId) && onlinePronto(),
    siAspetta: () => siAspettaQualcuno() || (partitaOnlineInCorso() && chess.turn() !== state.playerColor),
    siVede: () => document.visibilityState !== 'hidden',
    avvisa: () => showToast('La tua mossa non è ancora arrivata. Aspetta, la rimando io.')
});

/* I due orologi (orologi.js) */

const orologioDi = (colore) => (colore === 'w' ? 'whiteTimeSeconds' : 'blackTimeSeconds');
const altroColore = (colore) => (colore === 'w' ? 'b' : 'w');

const scritti = (pgn) => orologiScritti(pgn, activeTimeControl().seconds);

/** L'altro ha mosso: il suo orologio e' quello che ha scritto lui, e il nostro si mette in pari. */
function prendiOrologio(pgn) {
    const mio = chess.turn(), suo = altroColore(mio);
    const dopo = dopoLaSuaMossa(state[orologioDi(suo)], scritti(pgn)[suo]);
    state[orologioDi(suo)] = dopo.suo;
    state[orologioDi(mio)] -= dopo.inMeno;
    renderTimersUI();
}

/**
 * Chi entra a partita cominciata ritrova gli orologi: quelli che ricordava, meno il
 * tempo passato fuori; se non ricorda niente (ha riaperto l'invito), quelli scritti
 * nella stanza.
 */
function rimettiOrologi(ritorno, pgn) {
    const ricorda = ritorno && ritorno.bianco !== null && ritorno.nero !== null;
    const { w, b } = ricorda ? { w: ritorno.bianco, b: ritorno.nero } : scritti(pgn);
    if (w === null) return;
    state.whiteTimeSeconds = w;
    state.blackTimeSeconds = b;
    if (ricorda && ritorno.tocca) {
        state[orologioDi(ritorno.tocca)] -= ritorno.passati;
        contaDaAdesso(ritorno.tocca === state.playerColor ? 0 : ritorno.passati);
        // Intanto l'altro ha mosso
        if (chess.turn() !== ritorno.tocca) prendiOrologio(pgn);
    }
    renderTimersUI();
}

/** Come si scrive nella stanza che la partita e' finita. */
const finita = (titolo, motivo) => ({ status: 'finished', winnerTitle: titolo, winnerSubtitle: motivo });

/** Quanto si aspetta l'orologio a zero dell'altro: con la linea lenta il suo schermo puo' averne ancora. */
const GRAZIA_MS = 30 * 1000;
let aZero = { dove: '' };

/**
 * Un orologio e' arrivato a zero. Prima ogni schermo finiva per conto suo, e se i
 * due non andavano pari uno restava ad aspettare chi aveva gia' chiuso. Adesso la
 * fine si scrive nella stanza e vale per tutti e due (22.12.2026).
 *
 * Il proprio orologio e' quello buono. Per l'altro si aspetta che lo dica il suo
 * schermo: se tace, ha chiuso la pagina. Si finisce solo se nella stanza nessuno ha
 * mosso: questa pagina puo' essersi appena svegliata, e la partita essere andata
 * avanti in un'altra scheda. Chi guarda non decide niente.
 */
function tempoScaduto(colore, esito) {
    const stanza = state.currentMatchId, fen = chess.fen();
    if (state.spectator || !stanza) return;
    if (aZero.dove !== stanza + fen) aZero = { dove: stanza + fen, da: Date.now(), chiede: false };
    const questo = aZero;
    if (questo.chiede || Date.now() - questo.da < (colore === state.playerColor ? 0 : GRAZIA_MS)) return;
    questo.chiede = true;
    const serveAncora = () => state.currentMatchId === stanza && !state.matchEnded && chess.fen() === fen;
    linea.consegna(
        () => scriviSe(stanza, (d) => d.status === 'active' && d.fen === fen, () => finita(titoloNeutro(esito.vincitore), esito.motivo)),
        { finche: serveAncora, zitta: true }
    ).then((trovata) => {
        if (trovata === undefined || !serveAncora()) return;
        if (!trovata) concludiPartita(esito);
        else if (mettiInPari) mettiInPari(trovata);
    }).catch(() => {}).finally(() => {
        questo.da = Date.now();
        questo.chiede = false;
    });
}

/**
 * Chi chiude la pagina smette di ricevere; se aspettava, toglie la sua stanza dalla sala.
 *
 * Ma chi la lascia un momento no (22.12.2026). Il browser puo' tenerla da parte e
 * ridarla com'era: qui si usciva dalla stanza lo stesso, e al ritorno la scacchiera
 * sembrava viva. Ogni mossa restava su quello schermo, e i due leggevano tutti e
 * due «Tocca all'avversario».
 */
function quandoSiChiude(evento) {
    if (evento && evento.persisted) return;
    senzaFermare(chiudiMessaggi);
    if (state.currentMatchId && !state.matchEnded) cleanupActiveOnlineMatch({ siRicarica: true });
}

/** La pagina che era stata tenuta da parte torna: i suoi collegamenti il browser li ha chiusi. */
function quandoSiTorna(evento) {
    if (evento && evento.persisted) linea.risveglia();
}

function quandoSiVede() {
    if (document.visibilityState === 'hidden') linea.nascosta();
    else linea.tornata();
}

/**
 * Avvia Firebase, se il progetto e' configurato. Si puo' richiamare: se la
 * prima volta e' andata male ci riprova.
 *
 * Senza configurazione il gioco resta giocabile in locale e lo dice nella
 * scelta «Online con il mondo» invece di fingere una sala che non esiste.
 */
export async function initFirebase() {
    if (inAvvio) return;
    inAvvio = true;

    /*
     * Un server che tace non da' errore: senza questo il menu prometterebbe
     * l'online per minuti. Parte per prima, perche' anche la configurazione
     * passa dalla rete.
     */
    const silenzio = setTimeout(() => setNetworkStatus('errore'), SILENZIO_MASSIMO_MS);

    try {
        const firebaseConfig = await loadFirebaseConfig();
        if (!firebaseConfig) {
            setNetworkStatus('locale');
            return;
        }

        await caricaFirebase();

        const app = initializeApp(firebaseConfig);
        state.auth = getAuth(app);
        state.db = getFirestore(app);

        // L'autenticazione precede qualsiasi operazione su Firestore
        await signInAnonymously(state.auth);

        onAuthStateChanged(state.auth, (user) => {
            state.currentUser = user;
            if (user) {
                setNetworkStatus('online');
                subscribeToGlobalLobby();
                // Chi riapre l'invito torna nella stessa stanza: quella cassetta serve ancora
                const invito = joinRoomFromInviteLink();
                const tavolo = invito ? null : tavoloRicordato();
                togliCassetteDimenticate(invito || (tavolo && tavolo.codice));
                if (tavolo) rientraAlTavolo(tavolo);
            }
        });
    } catch (err) {
        console.error('Errore inizializzazione Firebase:', err);
        setNetworkStatus('errore');
    } finally {
        clearTimeout(silenzio);
        inAvvio = false;
    }

    // Sempre le stesse funzioni: riprovando, il browser non le aggiunge due volte
    window.addEventListener('pagehide', quandoSiChiude);
    window.addEventListener('pageshow', quandoSiTorna);
    window.addEventListener('online', linea.risveglia);
    window.addEventListener('zu:partita-finita', dimenticaTavolo);
    setArbitroDelTempo(tempoScaduto);
    document.addEventListener('visibilitychange', quandoSiVede);
}

/**
 * La pagina si e' ricaricata a partita in corso: il telefono l'aveva buttata via
 * mentre si era su WhatsApp, o si e' toccato «Ricarica». Si torna a quel tavolo, se
 * c'e' ancora e se intanto non si e' cominciato altro. Una volta sola per apertura.
 */
let rientrato = false;
async function rientraAlTavolo(tavolo) {
    if (rientrato || state.vista !== 'menu') return;
    rientrato = true;
    await joinOnlineMatchById(tavolo.codice, { ritorno: tavolo });
}

/*
 * L'invito: ?stanza=CODICE.
 *
 * Chi riceve il link non deve scrivere niente. Il parametro si toglie
 * dall'indirizzo subito, cosi' una ricarica non riprova a entrare in una
 * stanza ormai finita. Prima di entrare, chi gioca vede il foglio del
 * sostegno (lo decide main.js con setAlInvito): poi entra.
 */
let inviteConsumed = false;
let alInvito = null;

/** main.js decide cosa fare prima di entrare dall'invito. */
export function setAlInvito(fn) {
    alInvito = typeof fn === 'function' ? fn : null;
}

/** @returns {string|undefined} il codice dell'invito, se c'e' ed e' buono */
function joinRoomFromInviteLink() {
    if (inviteConsumed) return;
    inviteConsumed = true;

    let code = null;
    try {
        const params = new URLSearchParams(window.location.search);
        code = (params.get('stanza') || '').trim().toUpperCase();
        if (code) {
            params.delete('stanza');
            const resto = params.toString();
            window.history.replaceState({}, '', window.location.pathname + (resto ? '?' + resto : ''));
        }
    } catch (err) {
        return;
    }

    if (!code) return;

    // Il codice viene dall'indirizzo: se non ha la forma di un codice
    // stanza non si usa e non si ripete a schermo.
    if (!isValidRoomCode(code)) {
        showToast("Link d'invito non valido: chiedine un altro a chi te l'ha mandato.");
        return;
    }

    const entra = () => joinOnlineMatchById(code);
    if (alInvito) alInvito(entra);
    else entra();
    return code;
}

/* ------------------------------------------------------------------ */
/* La sala                                                              */
/* ------------------------------------------------------------------ */

/**
 * Per ogni stanza: l'ultimo updatedAt visto, e quando (col NOSTRO
 * orologio) lo abbiamo visto cambiare. Serve a riconoscere chi da' segni
 * di vita anche se l'orologio del suo telefono e' indietro.
 */
const ultimoValore = new Map();
const visto = {};

export function subscribeToGlobalLobby() {
    if (!onlinePronto()) return;
    if (state.lobbyUnsubscribe) state.lobbyUnsubscribe();

    const matchesColRef = collection(state.db, 'artifacts', APP_ID, 'public', 'data', 'chess_matches');

    /*
     * Ogni documento consegnato dall'ascolto costa una lettura a ogni
     * persona collegata. Il limite tiene i consumi dentro il piano
     * gratuito di Firestore. Lo stato della stanza si filtra poi in memoria.
     *
     * Le stanze private non si chiedono nemmeno (19.12.2026). Prima
     * arrivavano a tutti col loro codice, e le nascondeva solo il gioco: chi
     * l'avesse modificato poteva sedersi al posto dell'amico invitato, e
     * adesso anche scrivergli. Le regole del database rifiutano la domanda
     * senza questo filtro; serve l'indice in firebase/firestore.indexes.json.
     */
    const lobbyQuery = query(matchesColRef, where('isPrivate', '==', false), orderBy('createdAt', 'desc'), limit(LOBBY_MAX_ROOMS));

    state.lobbyUnsubscribe = onSnapshot(
        lobbyQuery,
        (snapshot) => {
            const received = [];
            snapshot.forEach((docSnap) => {
                const data = docSnap.data();
                if (data) received.push({ ...data, id: docSnap.id });
            });

            const adesso = Date.now();
            for (const room of received) {
                const prima = ultimoValore.get(room.id);
                if (prima !== undefined && prima !== room.updatedAt) visto[room.id] = adesso;
                ultimoValore.set(room.id, room.updatedAt);
            }

            const myUid = state.currentUser ? state.currentUser.uid : null;
            state.availableWaitingRooms = visibleLobbyRooms(received, myUid, adesso);

            // Chi sta cercando prova subito: magari e' appena arrivato qualcuno
            if (ricerca) tentaAbbinamento();
        },
        (err) => {
            console.error('Errore lettura sala:', err);
        }
    );
}

/* ------------------------------------------------------------------ */
/* Giocare con il mondo                                                 */
/* ------------------------------------------------------------------ */

/**
 * La ricerca in corso, o null.
 * { stanza: {id, createdAt} | null, battito, occupato }
 */
let ricerca = null;

function fermaBattito() {
    if (ricerca && ricerca.battito) clearInterval(ricerca.battito);
    if (ricerca) ricerca.battito = null;
}

/** Ferma la ricerca senza toccare la stanza (ci pensa chi chiama). */
function fermaRicerca() {
    fermaBattito();
    ricerca = null;
}

/** Il segno di vita: cambia updatedAt, cosi' chi guarda la sala sa che ci sei. */
async function batti(code) {
    if (!ricerca || !ricerca.stanza || ricerca.stanza.id !== code) return;
    try {
        await updateDoc(stanzaRef(code), { updatedAt: Date.now() });
    } catch (err) {
        // Se la stanza non c'e' piu' (qualcuno e' entrato e l'ha chiusa) va bene cosi'
    }
}

/** Se nella sala c'e' qualcuno che aspetta, ci si entra. */
async function tentaAbbinamento() {
    if (!ricerca || ricerca.occupato || !onlinePronto()) return false;

    const room = pickRoomToJoin(state.availableWaitingRooms, state.currentUser.uid, Date.now(), {
        myRoom: ricerca.stanza,
        visto
    });
    if (!room) return false;

    ricerca.occupato = true;
    const entrato = await joinOnlineMatchById(room.id, { soloSeLibera: true, dalMondo: true });
    if (entrato) return true;

    // Qualcuno e' entrato prima di noi: se la ricerca continua, si riapre una stanza nostra
    if (ricerca) {
        ricerca.occupato = false;
        if (!ricerca.stanza) await apriStanzaPubblica();
        // Provando a entrare il riquadro era gia' sparito
        if (ricerca) mostraRicerca();
    }
    return false;
}

async function apriStanzaPubblica() {
    /*
     * Intanto non si entra nella stanza di un altro. Se la sala arrivava proprio
     * adesso si facevano tutte e due le cose: lui ci vedeva seduti al suo tavolo,
     * noi eravamo al nostro, e aspettavano tutti e due (20.12.2026). La sala si
     * riguarda appena la stanza e' aperta.
     */
    const mia = ricerca;
    mia.occupato = true;
    const creata = await apriStanza(false);
    mia.occupato = false;
    if (!creata || !ricerca) return false;
    ricerca.stanza = creata;
    fermaBattito();
    ricerca.battito = setInterval(() => batti(creata.id), MATCH_HEARTBEAT_MS);
    return true;
}

/**
 * «Online con il mondo».
 *
 * @returns {Promise<'trovato'|'attesa'|false>} trovato: si gioca subito;
 *          attesa: la nostra stanza e' nella sala; false: niente rete.
 */
export async function findOrCreateWorldMatch() {
    if (!onlinePronto()) {
        return nonPronto(
            'Per giocare online serve la connessione a internet. Intanto puoi giocare contro il computer.',
            'Adesso non riesco a cercare un avversario. Riprova tra poco.'
        );
    }

    await cleanupActiveOnlineMatch();
    ricerca = { stanza: null, battito: null, occupato: false };
    state.onlinePrivata = false;
    vaiAllaPartita();
    mostraRicerca();

    if (await tentaAbbinamento()) return 'trovato';
    if (!ricerca) return false;

    // Dopo un ingresso rifiutato la nostra stanza c'e' gia': una seconda resterebbe nella sala senza nessuno
    if (!ricerca.stanza && !(await apriStanzaPubblica())) {
        fermaRicerca();
        nascondiAttesa();
        showToast('Adesso non riesco a cercare un avversario. Riprova tra poco.');
        return false;
    }

    // Un'altra occhiata: qualcuno potrebbe aver aperto nello stesso istante
    tentaAbbinamento();
    return 'attesa';
}

/* ------------------------------------------------------------------ */
/* Le stanze                                                            */
/* ------------------------------------------------------------------ */

export function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'ZU';
    for (let i = 0; i < 4; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

/**
 * Apre una stanza in attesa, a nome di chi gioca (col Bianco).
 * @returns {Promise<{id: string, createdAt: number}|null>}
 */
async function apriStanza(isPrivate) {
    if (!onlinePronto()) return null;

    const roomCode = generateRoomCode();
    const adesso = Date.now();
    const initialData = {
        status: 'waiting',
        isPrivate: isPrivate,
        fen: new ZeroUnoChessEngine().fen(),
        pgn: '',
        lastFrom: null,
        lastTo: null,
        whiteUid: state.currentUser.uid,
        whiteName: displayName(getPlayerNickname()),
        blackUid: null,
        // Corto: i nomi a schermo si fermano a 22 caratteri, e questo si legge nella fascia
        blackName: 'In attesa…',
        winnerTitle: null,
        winnerSubtitle: null,
        createdAt: adesso,
        updatedAt: adesso
    };

    try {
        await setDoc(stanzaRef(roomCode), initialData);
    } catch (e) {
        console.error('Errore creazione stanza:', e);
        return null;
    }

    scacchieraPulita();
    state.currentMatchId = roomCode;
    state.gameMode = 'online';
    state.spectator = false;
    state.playerColor = 'w';
    state.boardOrientation = 'w';
    state.matchEnded = false;
    state.allenatoreAttende = false; // una pausa dell'allenatore non passa in una partita online
    startMatchTimers();
    renderBoard();

    document.getElementById('gameModePill').textContent = isPrivate ? traduci('Stanza #{codice}', { codice: roomCode }) : traduci('Online');
    if (isPrivate) segnaIlTavolo();
    listenToActiveMatch(roomCode, { inAttesa: true });
    return { id: roomCode, createdAt: adesso };
}

/** «Invita con un link»: una stanza privata e il riquadro dell'invito. */
export async function createOnlineRoom(isPrivate = true) {
    if (!onlinePronto()) {
        return nonPronto('Per invitare un amico serve la connessione a internet.', 'Adesso non riesco ad aprire la stanza. Riprova tra poco.');
    }

    await cleanupActiveOnlineMatch();
    state.onlinePrivata = Boolean(isPrivate);
    vaiAllaPartita();
    const creata = await apriStanza(Boolean(isPrivate));
    if (!creata) {
        showToast('Adesso non riesco ad aprire la stanza. Riprova tra poco.');
        return false;
    }
    if (isPrivate) mostraInvito(creata.id);
    return true;
}

/**
 * Entra in una stanza col suo codice.
 *
 * @param {string} roomCodeInput
 * @param {object} [opzioni]
 * @param {boolean} [opzioni.soloSeLibera]  se la stanza e' gia' piena non si guarda: si rinuncia
 * @param {boolean} [opzioni.dalMondo]      arriva dalla ricerca nel mondo (niente avvisi superflui)
 * @param {object} [opzioni.ritorno]  la pagina si e' ricaricata: si rientra da soli al proprio posto, o in silenzio si rinuncia
 * @returns {Promise<boolean>} vero se si e' dentro
 */
export async function joinOnlineMatchById(roomCodeInput, { soloSeLibera = false, dalMondo = false, ritorno = null } = {}) {
    if (!onlinePronto()) {
        return nonPronto('Per entrare in una partita online serve la connessione a internet.', TESTI_RETE.errore);
    }

    const code = String(roomCodeInput || '').trim().toUpperCase();
    if (!isValidRoomCode(code)) {
        showToast('Questo codice non va: controlla le lettere e riprova.');
        return false;
    }

    // Rientrare nella stanza in cui si e' gia' la farebbe cancellare
    if (code === state.currentMatchId) {
        showToast(traduci('Sei già nella stanza #{codice}', { codice: code }));
        return true;
    }

    state.staEntrando = true;
    try {
        const matchDocRef = stanzaRef(code);
        const snap = await getDoc(matchDocRef);

        if (ritorno) {
            const d = snap.exists() ? snap.data() : null;
            const io = state.currentUser.uid;
            const mia = Boolean(d) && d.status !== 'finished' && (d.whiteUid === io || (d.blackUid === io && d.status === 'active'));
            if (!mia) dimenticaTavolo();
            // Intanto si e' scelto altro dal menu: vale quello
            if (!mia || state.vista !== 'menu') return false;
        }

        if (!snap.exists()) {
            if (!dalMondo) showToast(traduci('La partita #{codice} non c\'è più: chiedi un invito nuovo.', { codice: code }));
            return false;
        }

        const data = snap.data();
        const libera = !data.blackUid || data.blackUid === state.currentUser.uid;
        if (soloSeLibera && (data.status !== 'waiting' || !libera)) return false;

        const myName = displayName(getPlayerNickname());

        await cleanupActiveOnlineMatch({ tieniRicerca: dalMondo });
        state.currentMatchId = code;
        state.gameMode = 'online';
        state.spectator = false;
        state.onlinePrivata = data.isPrivate === true;

        if (data.whiteUid === state.currentUser.uid) {
            state.playerColor = 'w';
            state.boardOrientation = 'w';
        } else if (libera) {
            state.playerColor = 'b';
            state.boardOrientation = 'b';
            await updateDoc(matchDocRef, {
                blackUid: state.currentUser.uid,
                // Chi rientra tiene il nome con cui si e' seduto: a partita cominciata non si cambia
                ...(!data.blackUid && { blackName: myName }),
                status: 'active',
                /*
                 * Chi cerca nel mondo si siede solo a un tavolo pubblico. Fra
                 * quando lo si vede nella sala e adesso, chi l'ha aperto puo'
                 * averlo rifatto privato con lo stesso codice: aspettava un
                 * amico, non uno sconosciuto. Dirlo qui basta: se non e' piu'
                 * vero le regole rifiutano l'ingresso, nello stesso istante.
                 */
                ...(dalMondo && { isPrivate: false }),
                updatedAt: Date.now()
            });
        } else {
            // La stanza ha gia' due giocatori: si guarda, non si muove
            state.spectator = true;
            state.playerColor = 'w';
            state.boardOrientation = 'w';
            showToast(traduci('Stai guardando la partita #{codice}', { codice: code }));
        }

        /*
         * Chi entra parte da uno stato PULITO. Senza questo reset si
         * ereditavano matchEnded e orologi della partita precedente.
         */
        scacchieraPulita();
        state.matchEnded = false;
        state.allenatoreAttende = false; // una pausa dell'allenatore non passa in una partita online
        startMatchTimers();
        // Chi rientra ritrova anche le mosse e i pezzi presi, non la sola posizione
        if (typeof data.fen === 'string' && data.fen !== chess.fen()) rigioca(data);
        rimettiOrologi(ritorno, data.pgn);

        // Dentro: la ricerca nel mondo e' finita
        fermaRicerca();
        nascondiAttesa();
        chiudiSostegno();

        document.getElementById('gameModePill').textContent = `${traduci('Online')} #${code}`;
        vaiAllaPartita();
        renderBoard();
        // L'amico non e' ancora arrivato: chi ha aperto la stanza ritrova l'invito
        const inAttesa = data.status === 'waiting' && state.playerColor === 'w' && !state.spectator;
        if (inAttesa && state.onlinePrivata) mostraInvito(code);
        else if (ritorno) showToast('Rieccoti: la partita continua.', 'gold');
        segnaIlTavolo();
        listenToActiveMatch(code, { inAttesa });
        return true;
    } catch (e) {
        console.error('Errore ingresso stanza:', e);
        if (!dalMondo) showToast('Non riesco a entrare in questa partita: forse è già cominciata.');
        return false;
    } finally {
        state.staEntrando = false;
    }
}

/** Il tavolo e gli orologi, per chi dovesse ricaricare la pagina. Chi guarda non ha un posto da ritrovare. */
function segnaIlTavolo() {
    if (!state.currentMatchId || state.spectator || state.matchEnded) return;
    ricordaTavolo({
        codice: state.currentMatchId, bianco: state.whiteTimeSeconds, nero: state.blackTimeSeconds,
        tocca: chess.history().length ? chess.turn() : null
    });
}

/**
 * La partita com'e' nella stanza. Se l'elenco delle mosse porta davvero li' si
 * rigioca: restano la lista, i pezzi presi e la patta per ripetizione, che
 * altrimenti vedrebbe un solo schermo. Se no, la sola posizione.
 */
function rigioca(data) {
    const mosse = mosseFinoA(data.pgn, data.fen);
    if (mosse) {
        chess.reset();
        for (const mossa of mosse) chess.move(mossa);
    } else {
        chess.load(data.fen);
    }
    state.lastMoveSquares = {
        from: typeof data.lastFrom === 'string' ? data.lastFrom : null,
        to: typeof data.lastTo === 'string' ? data.lastTo : null
    };
}

/**
 * @param {string} roomCode
 * @param {object} [opzioni]
 * @param {boolean} [opzioni.inAttesa]  la stanza e' nostra e l'altro deve ancora arrivare
 * @param {boolean} [opzioni.iniziata]  si riprende un ascolto caduto: la partita era gia' cominciata
 */
export function listenToActiveMatch(roomCode, { inAttesa = false, iniziata = false } = {}) {
    if (!onlinePronto()) return;
    if (state.activeMatchUnsubscribe) state.activeMatchUnsubscribe();
    linea.accendi();

    /** Mette in pari questo schermo con la stanza. @returns {boolean} vero se c'era qualcosa di nuovo */
    const ricevi = (data) => {
        let cambiata = false;

        // I nomi li ha scritti qualcun altro: si ripuliscono prima di mostrarli
        const whiteName = displayName(data.whiteName, traduci('Bianco'));
        const blackName = displayName(data.blackName, 'In attesa…');

        // E' arrivato l'avversario: via il riquadro d'attesa, si gioca
        if (data.status === 'active' && !iniziata) {
            iniziata = cambiata = true;
            // Chi rientra a partita cominciata non aspettava: il suo orologio non riparte
            const aspettavoIo = inAttesa && state.playerColor === 'w' && !state.spectator;
            fermaRicerca();
            nascondiAttesa();
            chiudiSostegno();
            if (aspettavoIo) {
                state.matchEnded = false;
                state.allenatoreAttende = false; // una pausa dell'allenatore non passa in una partita online
                startMatchTimers();
                // Un nome fermato dal filtro si legge «un giocatore», non «Giocatore» senza articolo
                const nome = blackName === NOME_NASCOSTO ? traduci('un giocatore') : nomeMostrato(blackName);
                showToast(traduci('È arrivato {nome}: tocca a te, hai il Bianco.', { nome }), 'gold');
            }
            // I due al tavolo si possono scrivere; chi guarda no
            const hoIlBianco = state.playerColor === 'w';
            const lui = hoIlBianco ? data.blackUid : data.whiteUid;
            if (!state.spectator && typeof lui === 'string' && lui) {
                const privata = data.isPrivate === true;
                senzaFermare(() => apriMessaggi({ nome: hoIlBianco ? blackName : whiteName, posta: postaFra(roomCode, lui, privata) }));
            }
            // La partita comincia adesso: chi guarda, e chi rientra dopo la prima mossa, il cartello non lo vede
            if (!state.spectator && !data.lastFrom) senzaFermare(() => mostraSponsor());
        }

        const io = state.currentUser ? state.currentUser.uid : null;
        /*
         * Il proprio nome, com'e' scritto nella stanza: lo stesso che
         * legge l'avversario. Quello automatico («Giocatore_UTEN»), un
         * nome da macchina che nessuno ha scelto, diventa «Tu»
         * (master-designer, 1.12.2026). Il 2.12 il nome si prende dalla
         * stanza e non dalla memoria: anche quello scritto solo nelle
         * impostazioni compare uguale ai due lati del tavolo.
         */
        const tu = (nome, uid) => {
            if (!uid || uid !== io || state.spectator) return nomeMostrato(nome);
            return nomeAutomatico(nome) ? traduci('Tu') : traduci('{nome} (Tu)', { nome });
        };
        updatePlayerCardsUI(tu(whiteName, data.whiteUid), tu(blackName, data.blackUid));

        // Sincronizza la posizione sulla scacchiera tramite FEN
        if (mancaLaMia(data)) {
            // Qui la partita e' piu' avanti che nella stanza: non si torna indietro, si riconsegna
            consegnaLaMia();
        } else if (typeof data.fen === 'string' && data.fen && data.fen !== chess.fen()) {
            cambiata = true;
            // L'altro ha mosso e il mio orologio corre: il cartello dello sponsor non deve coprirmi la scacchiera
            senzaFermare(chiudiSponsorAppenaSiPuo);
            /*
             * Prima si cerca la MOSSA che porta alla posizione ricevuta e
             * la si gioca: cosi' restano la lista delle mosse, i pezzi
             * catturati, la patta per ripetizione e l'orologio. Se nessuna
             * mossa ci arriva, si riprende la partita dalla stanza.
             */
            const opponentMove = findMoveToFen(chess.fen(), data.fen);
            const played = opponentMove ? chess.move(opponentMove) : null;

            if (played) state.lastMoveSquares = { from: played.from, to: played.to };
            else rigioca(data);
            prendiOrologio(data.pgn);

            state.selectedSquare = null;
            state.legalMovesForSelected = [];
            playChessSound('move');
            renderBoard();
            segnaIlTavolo();
            checkAndHandleGameOver();
        } else if (chess.history().length === 0 && data.fen) {
            renderBoard();
        }

        // Partita chiusa dall'altra parte (abbandono, patta d'accordo)
        if (data.status === 'finished' && !state.matchEnded) {
            cambiata = true;
            concludiPartita({
                vincitore: vincitoreDaTitolo(data.winnerTitle),
                motivo: motivoNostro(data.winnerSubtitle)
            });
        }
        return cambiata;
    };
    mettiInPari = ricevi;

    state.activeMatchUnsubscribe = onSnapshot(
        stanzaRef(roomCode),
        (docSnap) => {
            if (!docSnap.exists()) return;
            if (!(docSnap.metadata && docSnap.metadata.fromCache)) linea.porta();
            ricevi(docSnap.data());
        },
        (err) => {
            console.error('Errore sincronizzazione partita:', err);
            // Dopo un errore Firestore non manda piu' niente: l'ascolto si rifa' (22.12.2026)
            setTimeout(() => {
                if (state.currentMatchId === roomCode && !state.matchEnded) listenToActiveMatch(roomCode, { inAttesa, iniziata });
            }, ASCOLTO_CADUTO_MS);
        }
    );
}

/**
 * Dichiara finita la partita online sul documento condiviso, cosi'
 * anche l'avversario vede il risultato. Fuori dall'online non fa nulla.
 */
export async function finishOnlineMatch(title, subtitle) {
    if (!(state.gameMode === 'online' && state.currentMatchId && onlinePronto())) return;
    // Chi guarda non chiude la partita di altri
    if (state.spectator) return;
    const stanza = state.currentMatchId, basta = Date.now() + INSISTE_MS;
    const ultima = mia && mia.stanza === stanza ? mia : null;
    try {
        // Anche dal menu, e in silenzio: chi e' uscito non aspetta piu', ma l'altro si'
        await linea.consegna(
            () => scriviSe(stanza, (d) => d.status !== 'finished', (d) => ({
                // La mia ultima mossa, se non era ancora arrivata, viaggia con la fine
                ...(ultima && d.fen === ultima.prima && ultima.campi),
                ...finita(title, subtitle)
            })),
            { finche: () => Date.now() < basta, zitta: true }
        );
    } catch (e) {
        console.error('Errore chiusura partita online:', e);
    }
}

/** Per quanto si insiste a dire all'altro che la partita e' finita, dopo che qui si e' usciti. */
const INSISTE_MS = 10 * 60 * 1000;

/** Un ascolto caduto si rifa' dopo un respiro: se il server dice di no, non glielo si chiede a raffica. */
const ASCOLTO_CADUTO_MS = 4000;

/** Vero durante una partita online con un'altra persona gia' seduta. */
export function partitaOnlineInCorso() {
    return state.gameMode === 'online' && Boolean(state.currentMatchId) && !state.matchEnded && !state.spectator && !siAspettaQualcuno();
}

/**
 * La mia ultima mossa: com'era la partita prima, e cosa scrivere nella stanza. Finche'
 * l'altro non risponde si puo' riconsegnare.
 */
let mia = null;

/** Un gioco modificato puo' rimettere la stanza com'era quante volte vuole: a un certo punto si smette. */
const RICONSEGNE_MASSIME = 20;

/** Vero se nella stanza c'e' ancora la partita di prima della mia ultima mossa. */
const mancaLaMia = (d) => Boolean(mia) && mia.stanza === state.currentMatchId && mia.campi.fen === chess.fen()
    && d.fen === mia.prima && d.status !== 'finished' && mia.volte < RICONSEGNE_MASSIME;

/**
 * Manda all'altro la mossa appena fatta qui.
 * @param {object} moveObj
 * @param {string} prima  la posizione da cui e' partita: la mossa si scrive solo li' sopra
 */
export async function syncOnlineMove(moveObj, prima) {
    if (!onlinePronto() || !state.currentMatchId) return;
    segnaIlTavolo();
    const suo = orologioDi(chess.turn());
    mia = {
        stanza: state.currentMatchId, prima, suo, suoiSecondi: state[suo], inViaggio: false, volte: 0,
        // La mossa che chiude la partita si consegna anche se intanto si torna al menu
        insiste: chess.game_over() ? Date.now() + INSISTE_MS : 0,
        campi: {
            fen: chess.fen(),
            pgn: conOrologi(chess.pgn(), state.whiteTimeSeconds, state.blackTimeSeconds),
            lastFrom: moveObj.from,
            lastTo: moveObj.to
        }
    };
    await consegnaLaMia();
}

/**
 * Porta la mia ultima mossa nella stanza. Si richiama se nella stanza non c'e' piu':
 * un gioco non aggiornato puo' rispedire in ritardo la sua, e cancellarla.
 */
async function consegnaLaMia() {
    const m = mia, via = Date.now();
    if (m.inViaggio) return;
    m.inViaggio = true;
    m.volte++;
    const ancoraQui = () => mia === m && state.currentMatchId === m.stanza;
    let trovata;
    try {
        trovata = await linea.consegna(
            () => scriviSe(m.stanza, (d) => d.status !== 'finished' && d.fen === m.prima, () => m.campi),
            { finche: () => ancoraQui() || Date.now() < m.insiste }
        );
    } catch (e) {
        console.error('Errore invio mossa:', e);
        /*
         * Qui non si arriva quando manca la rete: linea.js insiste finche' non
         * torna. Si arriva quando il server la rifiuta: stanza cancellata, partita
         * di altri.
         */
        if (ancoraQui()) {
            mia = null;
            showToast('Mossa non arrivata all\'avversario: la partita si è interrotta.');
        }
        return;
    } finally {
        m.inViaggio = false;
    }
    // La risposta dell'altro e' gia' arrivata dall'ascolto: quello che si e' letto e' piu' vecchio
    if (!ancoraQui() || chess.fen() !== m.campi.fen) return;
    // Arrivata tardi: il tempo del viaggio non e' dell'altro, che la vede solo adesso
    if (Date.now() - via > ATTESA_MOSSA_MS) {
        state[m.suo] = m.suoiSecondi;
        contaDaAdesso();
    }
    // Non c'era da scrivere: era gia' arrivata, e forse c'e' anche la risposta
    if (trovata && mettiInPari) mettiInPari(trovata);
}

/**
 * Lascia la stanza attuale: smette di ascoltarla e, se era nostra e
 * ancora in attesa, la toglie dalla sala.
 *
 * @param {object} [opzioni]
 * @param {boolean} [opzioni.tieniRicerca]  chi sta entrando in un'altra stanza dalla ricerca
 * @param {boolean} [opzioni.siRicarica]    la pagina si chiude: se si ricarica, il tavolo si ritrova
 */
export async function cleanupActiveOnlineMatch({ tieniRicerca = false, siRicarica = false } = {}) {
    senzaFermare(chiudiMessaggi);
    linea.spegni();
    if (!siRicarica) dimenticaTavolo();
    nascondiAttesa();
    if (!tieniRicerca) fermaRicerca();
    else fermaBattito();

    if (state.activeMatchUnsubscribe) {
        state.activeMatchUnsubscribe();
        state.activeMatchUnsubscribe = null;
    }
    mettiInPari = null;
    mia = null;

    /*
     * La stanza vecchia si dimentica SUBITO, prima di ogni attesa di
     * rete. Chi chiama questa funzione puo' impostare subito la stanza
     * nuova: azzerando lo stato alla fine, dopo le attese, si cancellava
     * il codice della stanza NUOVA, e le mosse non partivano piu'.
     */
    const previousMatchId = state.currentMatchId;
    state.currentMatchId = null;
    state.spectator = false;
    if (ricerca) ricerca.stanza = null;

    if (previousMatchId && onlinePronto()) {
        try {
            const matchDocRef = stanzaRef(previousMatchId);
            const snap = await getDoc(matchDocRef);
            if (snap.exists() && snap.data().status === 'waiting' && snap.data().whiteUid === state.currentUser.uid) {
                await deleteDoc(matchDocRef);
            }
        } catch (e) {
            // Ignora errori di pulizia
        }
    }
}

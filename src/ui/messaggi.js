/**
 * I MESSAGGI, SULLO SCHERMO
 *
 * Come viaggiano lo decide online/messaggi.js; qui si vedono e si mandano.
 * Solo frasi pronte, tre o quattro alla volta, quelle del momento (22.12.2026).
 * Un pezzo di pagina solo (#messaggi), in due posti:
 *
 * - sul computer sta a destra, sopra «Mosse», sempre aperto;
 * - sul telefono resta chiuso. Accanto a «Tocca a te» c'e' il bottone
 *   «Messaggi», e il pannello si apre IN BASSO, dove sta il pollice, senza
 *   coprire la scacchiera. Toccata una frase si chiude da solo, e si torna a
 *   giocare.
 *
 * Quello che arriva compare in un fumetto accanto a chi l'ha scritto, per
 * qualche secondo, senza coprire un pezzo e senza spostare il fuoco.
 *
 * Il bottone c'e' solo quando serve: online, con i messaggi accesi da tutte e
 * due le parti («ci sono tanti bottoni che ti distraggono», il titolare,
 * 27.11.2026). Chi guarda una partita altrui non lo vede.
 *
 * Le parole sono sempre nostre; il nome no, l'ha scelto un'altra persona: si
 * mostra come testo, mai come HTML.
 */

import { chess, state } from '../core/state.js';
import { playChessSound } from '../core/sound.js';
import { showToast } from '../core/utils.js';
import { nomeAutomatico, NOME_NASCOSTO } from '../online/nomi.js';
import { creaConversazione, frasePronta, momento, FRASI_DEL_MOMENTO } from '../online/messaggi.js';
import { chiudiFoglio, foglioAperto } from './fogli.js';

/** Quanto resta il fumetto: il tempo di alzare gli occhi e leggere due righe. */
const FUMETTO_MS = 10 * 1000;

/** Dopo tanti messaggi non aperti cresce solo il numero: nessuno deve poter disturbare. */
const FUMETTI_DI_FILA = 3;

/** Fra un suono e l'altro. */
const SILENZIO_MS = 10 * 1000;

/** Quanto il bottone dice «Inviato». */
const CONFERMA_MS = 2 * 1000;

/** Quanto ci mette ad arrivare un dito gia' partito. */
const DITO_MS = 500;

const CHIAVE_SPENTI = 'zerouno_messaggi';

/** Vero quando la pagina ha il posto per i messaggi: subito dopo un aggiornamento puo' essere quella di prima. */
let pagina = false;

/** Con chi si gioca adesso: { posta, nome }, o null. */
let tavolo = null;
let conversazione = null;

/** Arrivati e non ancora visti. */
let daLeggere = 0;
let ultimoSuono = -Infinity;
let svegliaFumetto = null;
let svegliaConferma = null;

/** L'ultimo arrivato, { testo, quando }: se la partita finisce subito dopo, il foglio dell'esito lo copre e lo ripete. */
let ultimo = null;

/** L'ultimo mandato dal telefono: il pannello e' chiuso, e com'e' andata lo dice il bottone. */
let seguito = null;

/**
 * L'ultima frase mandata, { codice, posizione, messaggio }: finche' nessuno muove, la stessa
 * non riparte. Dieci «Bella mossa!» di fila sono una presa in giro (Revisore, 22.12.2026).
 */
let detta = null;

/** Queste valgono mentre si gioca: nel foglio dell'esito, sotto «Hai vinto!», non hanno senso. */
const DI_PASSAGGIO = ['cipenso', 'tornosubito'].map(frasePronta);

/** Vero se il pannello l'ha aperto un dito (o il mouse), falso se un tasto. */
let colDito = false;

/**
 * Quando e' cambiato quello che sta sotto il dito: il pannello che si apre, una
 * riga in piu', un messaggio nel foglio dell'esito. Chi in quel momento stava
 * gia' toccando puntava a quello di prima: due tocchi svelti sul fumetto
 * mandavano una frase mai scelta, e «Torna al menu» diventava «Gioca ancora».
 */
let spostato = -Infinity;

/** Quando le frasi sono diventate altre, o si sono mosse: vale solo per loro. */
let cambiate = -Infinity;

/** Dove stanno le frasi nel pannello aperto, per accorgersi quando si spostano. */
let dove = null;

/** Vero per un tocco partito prima. Un tasto non punta da nessuna parte: il suo `detail` e' zero, e passa sempre. */
const troppoPresto = (evento, da = spostato) => evento.detail > 0 && performance.now() - da < DITO_MS;

const el = (id) => document.getElementById(id);
const sulComputer = () => Boolean(window.matchMedia && window.matchMedia('(min-width: 900px)').matches);
const aperto = () => document.body.dataset.messaggi === 'aperti';

/** Vero se l'elenco si vede: quello che arriva si legge gia' li'. */
const siLegge = () => (aperto() || sulComputer()) && !foglioAperto('gameOverModal');

function mostra(id, visibile) {
    const pezzo = el(id);
    if (pezzo) pezzo.classList.toggle('hidden', !visibile);
}

/* ------------------------------------------------------------------ */
/* Accesi o spenti                                                      */
/* ------------------------------------------------------------------ */

let accesi = true;

function leggiScelta() {
    try {
        accesi = localStorage.getItem(CHIAVE_SPENTI) !== 'spenti';
    } catch (err) {
        // Senza memoria locale la scelta vale per questa visita
    }
}

function disegnaScelta() {
    const bottone = el('messagesToggleBtn');
    if (!bottone) return;
    mostra('messagesOnIcon', accesi);
    mostra('messagesOffIcon', !accesi);
    el('messagesToggleLabel').textContent = accesi ? 'Messaggi accesi' : 'Messaggi spenti';
    bottone.setAttribute('aria-pressed', String(accesi));
}

function cambiaScelta() {
    accesi = !accesi;
    try {
        if (accesi) localStorage.removeItem(CHIAVE_SPENTI);
        else localStorage.setItem(CHIAVE_SPENTI, 'spenti');
    } catch (err) {
        // Come sopra
    }
    disegnaScelta();
    // Vale subito, anche a meta' partita
    if (accesi) avvia();
    else ferma();
}

/* ------------------------------------------------------------------ */
/* Le parole che cambiano                                               */
/* ------------------------------------------------------------------ */

/** Il nome dell'altro, o null se non ne ha scelto uno («Giocatore_UTEN»). */
function nomeScelto() {
    const nome = tavolo && tavolo.nome;
    return !nome || nome === NOME_NASCOSTO || nomeAutomatico(nome) ? null : nome;
}

const chiScrive = () => nomeScelto() || 'L\'avversario';

/** Le scritte della conversazione che comincia. */
function preparaPannello() {
    el('messaggiTitolo').textContent = `Messaggi con ${nomeScelto() || 'l\'avversario'}`;
    el('messaggiElenco').replaceChildren();
}

function bottoneFrase(codice) {
    const bottone = document.createElement('button');
    bottone.type = 'button';
    bottone.className = 'zu-frase';
    bottone.dataset.frase = codice;
    bottone.textContent = frasePronta(codice);
    bottone.addEventListener('click', () => {
        if (!conversazione || giaDetta(codice) || !conversazione.manda(codice)) return;
        detta = { codice, posizione: chess.fen(), messaggio: conversazione.messaggi[conversazione.messaggi.length - 1] };
        mandato();
        accendiFrasi();
    });
    return bottone;
}

const giaDetta = (codice) => Boolean(detta) && detta.codice === codice && detta.posizione === chess.fen()
    && !['perso', 'chissa'].includes(detta.messaggio.stato);

/** Quali si possono toccare adesso. */
function accendiFrasi() {
    // Quando non riceve piu', o ne ha gia' troppi da prendere, non si manda
    const fermo = !conversazione || !conversazione.pronta() || conversazione.piena();
    for (const bottone of el('messaggiFrasi').children) {
        const spento = fermo || giaDetta(bottone.dataset.frase);
        // Un bottone che si spegne perde il fuoco: chi usa i tasti ripartirebbe da capo pagina
        if (spento && bottone === document.activeElement) el('messaggi').focus({ preventScroll: true });
        bottone.disabled = spento;
    }
}

/** Le frasi di questo momento della partita. Vero se sono cambiate. */
function mettiFrasi() {
    const frasi = el('messaggiFrasi');
    // Dalla posizione, non dalla storia: chi rientra a meta' partita la storia non ce l'ha
    const adesso = momento(Number(chess.fen().split(' ')[5]), state.matchEnded);
    if (frasi.dataset.momento === adesso) return false;
    const cEraIlFuoco = frasi.contains(document.activeElement);
    frasi.dataset.momento = adesso;
    frasi.replaceChildren(...FRASI_DEL_MOMENTO[adesso].map(bottoneFrase));
    // Chi stava toccando «Bella mossa!» non deve mandare quella che ci compare al posto suo
    cambiate = performance.now();
    if (cEraIlFuoco) el('messaggi').focus({ preventScroll: true });
    return true;
}

/** La partita e' andata avanti (ui/panels.js): forse le frasi sono altre. */
export function seguiLaPartita() {
    if (!conversazione) return;
    if (mettiFrasi()) disegna();
    else accendiFrasi();
}

const STATI = { fermo: 'Non ancora arrivato', perso: 'Non inviato', chissa: 'Forse non arrivato' };

function nuovaRiga({ mio, testo }) {
    const riga = document.createElement('p');
    riga.className = 'zu-messaggio';
    riga.dataset.mio = mio ? '1' : '';
    const chi = document.createElement('span');
    chi.className = 'zu-messaggio__chi';
    chi.textContent = `${mio ? 'Tu' : chiScrive()}: `;
    const parole = document.createElement('span');
    parole.className = 'zu-messaggio__testo';
    parole.textContent = testo;
    const stato = document.createElement('span');
    stato.className = 'zu-messaggio__stato';
    riga.append(chi, parole, stato);
    return riga;
}

/** Porta in vista gli ultimi messaggi, dall'inizio del primo. */
function scorriAgliUltimi(quanti = 1) {
    const elenco = el('messaggiElenco');
    const riga = elenco.children[elenco.children.length - Math.max(1, quanti)];
    if (riga) {
        // Sul telefono l'elenco e' alto due righe: cresce solo se quello che c'e' da leggere non ci sta
        elenco.style.setProperty('--da-leggere', `${elenco.scrollHeight - riga.offsetTop}px`);
        elenco.scrollTop = riga.offsetTop;
    }
    // Il pannello sta in fondo: di solito cresce verso l'alto e le frasi restano ferme. Se si muovono, si aspetta
    const adesso = aperto() ? el('messaggiFrasi').getBoundingClientRect().top : null;
    if (adesso !== dove) cambiate = performance.now();
    dove = adesso;
}

/** Tutto quello che si vede, da com'e' la conversazione adesso. */
function disegna() {
    const messaggi = conversazione ? conversazione.messaggi : [];
    const pronta = Boolean(conversazione && conversazione.pronta());

    // Si vede finche' si puo' scrivere, o finche' c'e' qualcosa da rileggere. E se l'altro smette
    // mentre si sceglie una frase: sparire senza una parola sembrerebbe un guasto
    const smesso = Boolean(conversazione && conversazione.smesso());
    const serve = pronta || messaggi.length > 0 || (smesso && aperto());
    if (!serve) chiudiPannello();
    document.body.dataset.messaggi = serve ? (aperto() ? 'aperti' : 'si') : '';
    // Lo fa gia' il foglio di stile. Questo e' per chi, subito dopo una pubblicazione, ha ancora quello di prima
    el('messaggi').hidden = el('messaggiBtn').hidden = !serve;

    const elenco = el('messaggiElenco');
    let spinge = messaggi.length > elenco.children.length;
    for (let i = elenco.children.length; i < messaggi.length; i++) elenco.append(nuovaRiga(messaggi[i]));
    messaggi.forEach((messaggio, i) => {
        const stato = elenco.children[i].children[2];
        const parole = STATI[messaggio.stato] || '';
        if (stato.textContent === parole) return;
        stato.textContent = parole;
        spinge = true;
        // Sul telefono lo dice l'avviso (dilloSulBottone)
        if (parole && sulComputer()) annuncia(`${parole}: ${messaggio.testo}`);
    });
    mostra('messaggiElenco', messaggi.length > 0);
    if (siLegge()) daLeggere = 0;

    let nota = '';
    if (smesso) nota = `${chiScrive()} non riceve più messaggi.`;
    else if (!messaggi.length && tavolo) nota = 'Scegli una frase: parte subito.';
    el('messaggiNota').textContent = nota;
    if (nota && sulComputer() && el('messaggiNota').classList.contains('hidden')) spinge = true;
    mostra('messaggiNota', Boolean(nota));
    // Un messaggio nuovo, «Non ancora arrivato» e la nota spingono giu' l'elenco: l'ultimo resta in vista
    if (spinge) scorriAgliUltimi();

    mettiFrasi();
    accendiFrasi();

    const numero = el('messaggiNuovi');
    numero.textContent = daLeggere > 9 ? '9+' : String(daLeggere || '');
    mostra('messaggiNuovi', daLeggere > 0);
    el('messaggiBtn').setAttribute('aria-label', daLeggere ? `Messaggi, da leggere: ${daLeggere}` : 'Messaggi');

    // A partita finita con l'altro ancora li': salutarlo, invece di invitare un amico
    mostra('modalScriviBtn', pronta);
    mostra('challengeFriendBtn', !pronta);
    if (pronta) el('modalScriviBtn').textContent = `Saluta ${nomeScelto() || 'l\'avversario'}`;

    dilloSulBottone();
}

/* ------------------------------------------------------------------ */
/* Quello che arriva                                                    */
/* ------------------------------------------------------------------ */

function annuncia(parole) {
    const riga = el('messaggiAnnuncio');
    // Lo stesso identico testo certi lettori di schermo non lo rileggono: una volta si' e una no ha uno spazio in fondo
    riga.textContent = parole && riga.textContent === parole ? `${parole}\u00A0` : parole;
}

function nascondiFumetto() {
    clearTimeout(svegliaFumetto);
    mostra('messaggioArrivato', false);
}

/** Il tempo del fumetto corre solo mentre la pagina si vede. */
function contaIlFumetto() {
    clearTimeout(svegliaFumetto);
    if (!document.hidden) svegliaFumetto = setTimeout(nascondiFumetto, FUMETTO_MS);
}

/** A partita finita il foglio copre tutto: quello che l'altro scrive si legge li'. */
function scriviNelFoglio(testo) {
    const riga = el('modalMessaggio');
    const bottoni = () => el('modalPlayAgainBtn').getBoundingClientRect().top;
    const prima = bottoni();
    riga.textContent = `${chiScrive()}: ${testo}`;
    mostra('modalMessaggio', true);
    // Una riga in piu' spinge giu' i bottoni: scorre il foglio, e loro restano sotto il dito
    riga.parentElement.scrollTop += bottoni() - prima;
    // Sul computer un foglio corto sta in mezzo allo schermo e non ha niente da scorrere
    if (Math.abs(bottoni() - prima) > 1) spostato = performance.now();
}

function arrivato(testo) {
    ultimo = { testo, quando: performance.now() };
    const nelFoglio = foglioAperto('gameOverModal');
    if (nelFoglio) scriviNelFoglio(testo);
    if (!siLegge()) {
        daLeggere++;
        disegna();
        if (daLeggere > FUMETTI_DI_FILA) return;
        if (!nelFoglio) {
            el('messaggioArrivatoTesto').textContent = testo;
            mostra('messaggioArrivato', true);
            contaIlFumetto();
        }
    }
    annuncia(`${chiScrive()} scrive: ${testo}`);
    if (performance.now() - ultimoSuono < SILENZIO_MS) return;
    ultimoSuono = performance.now();
    playChessSound('messaggio');
}

/* ------------------------------------------------------------------ */
/* Quello che si manda                                                  */
/* ------------------------------------------------------------------ */

function mandato() {
    if (sulComputer()) return;
    const { messaggi } = conversazione;
    seguito = messaggi[messaggi.length - 1];
    chiudiPannello();
    dilloSulBottone();
}

/** Sul telefono il pannello si e' chiuso: com'e' andata lo dice il bottone, solo quando si sa. */
function dilloSulBottone() {
    if (!seguito || seguito.stato === 'viaggia') return;
    const { stato } = seguito;
    seguito = null;
    if (stato !== 'arrivato') {
        const uscito = conversazione.smesso() && `${chiScrive()} non riceve più messaggi.`;
        showToast({
            fermo: ['Il tuo messaggio non è ancora arrivato.'],
            chissa: ['Forse il tuo messaggio non è arrivato.', uscito],
            perso: ['Messaggio non inviato.', uscito || 'Riprova.']
        }[stato].filter(Boolean).join(' '));
        return;
    }
    el('messaggiBtnTesto').textContent = 'Inviato';
    annuncia('Messaggio inviato');
    clearTimeout(svegliaConferma);
    svegliaConferma = setTimeout(() => { el('messaggiBtnTesto').textContent = 'Messaggi'; }, CONFERMA_MS);
}

/* ------------------------------------------------------------------ */
/* Aprire e chiudere                                                    */
/* ------------------------------------------------------------------ */

function apriPannello(evento) {
    if (!conversazione) return;
    // Un altro tocco sul bottone lo richiude, ma non il secondo di due tocchi svelti
    if (aperto()) {
        if (!troppoPresto(evento)) chiudiPannello();
        return;
    }
    nascondiFumetto();
    // Un clic fatto da tastiera non ha colpi: il suo `detail` e' zero
    colDito = evento.detail > 0;
    if (!sulComputer()) {
        document.body.dataset.messaggi = 'aperti';
        el('messaggiBtn').setAttribute('aria-expanded', 'true');
        spostato = performance.now();
    }
    const nuovi = daLeggere;
    disegna();
    scorriAgliUltimi(nuovi);
    // Con la pagina ingrandita con due dita il pannello puo' aprirsi fuori da quello che si vede: allora si lascia scorrere
    const ingrandita = Boolean(window.visualViewport && window.visualViewport.scale > 1);
    el('messaggi').focus({ preventScroll: !ingrandita });
}

function chiudiPannello() {
    if (!aperto()) return;
    const cEraIlFuoco = el('messaggi').contains(document.activeElement);
    document.body.dataset.messaggi = 'si';
    dove = null;
    el('messaggiBtn').setAttribute('aria-expanded', 'false');
    /*
     * Il fuoco torna al bottone. Il bordo che dice dov'e' il fuoco serve a chi
     * usa i tasti: chi ha toccato lo vedrebbe restare acceso, come se ci fosse
     * qualcosa da fare.
     */
    if (cEraIlFuoco) el('messaggiBtn').focus(colDito ? { preventScroll: true, focusVisible: false } : { preventScroll: true });
}

/** Comincia la conversazione con chi siede dall'altra parte, se i messaggi sono accesi. */
function avvia() {
    if (!tavolo || !accesi) return;
    preparaPannello();
    conversazione = creaConversazione({ posta: tavolo.posta, suCambio: disegna, suArrivo: arrivato });
    disegna();
}

/** Non si scrive e non si riceve piu'; chi gioca con noi lo vede. */
function ferma() {
    if (conversazione) conversazione.chiudi();
    conversazione = null;
    seguito = null;
    ultimo = null;
    detta = null;
    daLeggere = 0;
    clearTimeout(svegliaConferma);
    el('messaggiBtnTesto').textContent = 'Messaggi';
    el('messaggiElenco').replaceChildren();
    annuncia('');
    nascondiFumetto();
    mostra('modalMessaggio', false);
    disegna();
}

/**
 * Due persone al tavolo: da qui si possono scrivere. Lo chiama
 * online/firestore.js quando l'avversario c'e'.
 *
 * @param {object} nuovo
 * @param {string} nuovo.nome   il nome dell'altro, gia' ripulito
 * @param {object} nuovo.posta  chi porta i messaggi (vedi creaConversazione)
 */
export function apriMessaggi(nuovo) {
    if (!pagina) return;
    chiudiMessaggi();
    tavolo = nuovo;
    avvia();
}

/** Si lascia il tavolo. */
export function chiudiMessaggi() {
    if (!tavolo) return;
    ferma();
    tavolo = null;
}

export function setupMessaggi() {
    if (!el('messaggi')) return;
    pagina = true;
    leggiScelta();
    disegnaScelta();

    el('messagesToggleBtn').addEventListener('click', cambiaScelta);
    el('messaggiBtn').addEventListener('click', apriPannello);
    el('messaggioArrivato').addEventListener('click', apriPannello);
    el('messaggiChiudi').addEventListener('click', chiudiPannello);

    for (const [id, da] of [['messaggiFrasi', () => Math.max(spostato, cambiate)], ['gameOverModal', () => spostato]]) {
        el(id).addEventListener('click', (evento) => {
            if (!troppoPresto(evento, da())) return;
            evento.preventDefault();
            evento.stopPropagation();
        }, true);
    }

    el('messaggi').addEventListener('keydown', (evento) => {
        if (evento.key === 'Escape' && aperto()) chiudiPannello();
    });

    // Sul telefono, toccando la scacchiera il pannello si chiude, e il tocco vale: si torna a giocare con un gesto solo
    for (const tipo of ['touchstart', 'mousedown']) {
        el('boardWrapper').addEventListener(tipo, chiudiPannello, { capture: true, passive: true });
    }

    document.addEventListener('visibilitychange', () => {
        if (!el('messaggioArrivato').classList.contains('hidden')) contaIlFumetto();
    });
    /*
     * Finestra allargata, telefono girato: in vista resta l'ultimo messaggio.
     * L'altezza invece sul telefono cambia da sola, quando torna la barra degli
     * indirizzi: a muovere l'elenco sparirebbero quelli non ancora letti.
     */
    let largo = window.innerWidth;
    window.addEventListener('resize', () => {
        if (window.innerWidth === largo) return;
        largo = window.innerWidth;
        scorriAgliUltimi();
    });

    // La partita e' finita, e subito dopo si apre il foglio dell'esito: copre tutto, i messaggi continuano
    window.addEventListener('zu:partita-finita', () => {
        // Chi sta scegliendo una frase ha il dito in movimento, e sotto gli compare «Gioca ancora»
        const sceglieva = aperto() || el('messaggi').contains(document.activeElement);
        // Un saluto mandato un attimo prima di abbandonare passa nel foglio, o non lo legge nessuno
        const inVista = !el('messaggioArrivato').classList.contains('hidden');
        if (ultimo && !DI_PASSAGGIO.includes(ultimo.testo) && (inVista || performance.now() - ultimo.quando < FUMETTO_MS)) scriviNelFoglio(ultimo.testo);
        else mostra('modalMessaggio', false);
        nascondiFumetto();
        chiudiPannello();
        seguiLaPartita(); // le frasi dei saluti
        if (sceglieva) spostato = performance.now();
    });
    el('modalScriviBtn').addEventListener('click', (evento) => {
        chiudiFoglio('gameOverModal');
        apriPannello(evento);
    });
}

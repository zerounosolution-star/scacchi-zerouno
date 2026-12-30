/**
 * L'ALLENATORE SULLO SCHERMO
 *
 * Richiesta del titolare, 4 dicembre 2026: «una sezione che ti insegna a
 * giocare con trucchi e consigli mentre giochi, tipo allenatore».
 *
 * Il mestiere (cosa guardare, cosa dire) sta in game/allenatore.js e si
 * prova fuori dal browser. Qui ci sono il riquadro sotto lo stato della
 * partita, i suoi bottoni e il giro di ogni mossa:
 *
 * 1. Tocca a chi impara: subito un consiglio, da quello che si vede.
 *    Intanto il motore cerca la mossa migliore nel suo lavoratore
 *    (engine/ai.js, analizzaPosizione): se vede di piu' (un pezzo da
 *    prendere, una forchetta, un matto vicino) il consiglio diventa quello.
 * 2. Chi impara muove: il motore guarda la posizione di prima e quella di
 *    dopo, e l'allenatore da' il giudizio. Se la mossa regala un pezzo o
 *    il matto, il computer aspetta: «Riprova» toglie la mossa, «Gioca
 *    cosi'» la lascia.
 * 3. «Aiutami»: prima il pezzo da guardare, poi la mossa con il perche'.
 *
 * L'allenatore c'e' solo contro il computer. Le partite che nascono con
 * lui («Gioca con l'allenatore» nel menu) sono senza orologio; nelle
 * altre lo si accende dal bottone «Allenatore», e mentre aspetta una
 * scelta l'orologio si ferma.
 */

import { chess, state } from '../core/state.js';
import { saveMatch } from '../core/persistence.js';
import { analizzaPosizione, makeAiMove } from '../engine/ai.js';
import { setOsservatoreMosse } from './input.js';
import { renderBoard } from './board.js';
import { refreshBoardControls } from './comandi.js';
import { exitReview } from './review.js';
import { aggiornaScrittaModo } from '../game/modes.js';
import {
    TESTI, CONSIGLI_SUPERABILI, consiglioDellaPosizione, consiglioDallAnalisi,
    giudicaMossa, mattoNonVisto, aiuto, parolaDiFine
} from '../game/allenatore.js';
import { allenatoreIn, traduci } from '../lingue/lingua.js';

/** Quanto pensa il motore dell'allenatore su una posizione (millisecondi). */
const PENSA_PRIMA_MS = 700;
const PENSA_DOPO_MS = 600;

/**
 * Quando la ricerca dopo la mossa vede un matto che quella di prima non
 * vedeva, la posizione di prima si guarda di nuovo, piu' a fondo, prima di
 * dare il giudizio: succede di rado, e vale l'attesa (revisione 4.12.2026).
 */
const PENSA_A_FONDO_MS = 800;
const LIVELLO_A_FONDO = 3;

/** Dopo la mossa, il computer non risponde prima di cosi': il pezzo deve arrivare. */
const RISPOSTA_MINIMA_MS = 380;

/** Le ricerche gia' chieste, per posizione: servono al consiglio, al giudizio e all'aiuto. */
const ricerche = new Map();
const pronte = new Map();
/** Le posizioni gia' viste prima di ogni posizione cercata: servono alla ricerca a fondo. */
const storie = new Map();
const MAX_RICERCHE = 8;

/*
 * Il «giro» cresce a ogni posizione nuova, a ogni annulla, a ogni
 * partita: le risposte del motore arrivano in ritardo, e quelle di un
 * giro passato si buttano.
 */
let giro = 0;
let consigliDati = 0;
let ultimoTipo = null;
let consiglio = null;
let ultimoGiudizio = null;
let passoAiuto = 0;
let datiAiuto = null;

const el = (id) => document.getElementById(id);

/** Le frasi dell'allenatore, nella lingua di chi gioca. */
const frasi = () => allenatoreIn(TESTI);

function controIlComputer() {
    return state.gameMode === 'ai' || state.gameMode === 'world-challenger';
}

/** L'allenatore lavora: acceso, e contro il computer. */
function attivo() {
    return Boolean(state.allenatore && controIlComputer());
}

/**
 * La ricerca del motore per una posizione: la stessa promessa per chi la
 * chiede due volte. La ricerca a fondo (livello) ha un posto suo.
 */
function cerca(fen, tempo, storia = null, livello = null, profonditaMinima = 0) {
    const chiave = livello ? `${fen}|${livello}` : fen;
    if (ricerche.has(chiave)) return ricerche.get(chiave);
    if (storia) storie.set(fen, storia);
    const opzioni = { positionHistory: storia || storie.get(fen) || null, timeBudgetMs: tempo };
    if (livello) opzioni.livello = livello;
    if (profonditaMinima) opzioni.minDepth = profonditaMinima;
    const promessa = analizzaPosizione(fen, opzioni)
        .then((risultato) => {
            pronte.set(chiave, risultato);
            return risultato;
        })
        .catch((err) => {
            console.warn('Allenatore: ricerca non riuscita', err);
            return null;
        });
    ricerche.set(chiave, promessa);
    while (ricerche.size > MAX_RICERCHE) {
        const vecchia = ricerche.keys().next().value;
        ricerche.delete(vecchia);
        pronte.delete(vecchia);
    }
    while (storie.size > MAX_RICERCHE) storie.delete(storie.keys().next().value);
    return promessa;
}

/* ------------------------------------------------------------------ */
/* Il riquadro                                                          */
/* ------------------------------------------------------------------ */

/**
 * La frase grande. Il tono colora il riquadro:
 * 'consiglio', 'occasione', 'aiuto', 'errore', oppure il voto della mossa.
 */
function frase(testo, tono = 'consiglio') {
    const p = el('coachText');
    const pannello = el('coachPanel');
    if (p && p.textContent !== testo) p.textContent = testo;
    if (pannello) pannello.dataset.tono = tono;
}

/** La riga piccola sopra: com'era andata la mossa di prima. */
function rigaGiudizio(giudizio) {
    const riga = el('coachVerdict');
    if (!riga) return;
    if (!giudizio) {
        riga.classList.add('hidden');
        riga.textContent = '';
        riga.dataset.voto = '';
        return;
    }
    riga.textContent = giudizio.testo;
    riga.dataset.voto = giudizio.voto;
    riga.classList.remove('hidden');
}

/**
 * I bottoni del riquadro:
 * 'aiuto'  tocca a chi impara: «Aiutami» (poi «Dimmi la mossa»)
 * 'attesa' tocca al computer: «Aiutami» spento
 * 'scelta' dopo un errore: «Riprova» e «Gioca così»
 * 'fine'   a partita finita: niente
 */
function bottoni(modo) {
    const aiutami = el('coachHelpBtn');
    const riprova = el('coachRetryBtn');
    const avanti = el('coachPlayOnBtn');
    if (!aiutami || !riprova || !avanti) return;

    aiutami.classList.toggle('hidden', modo === 'scelta' || modo === 'fine');
    riprova.classList.toggle('hidden', modo !== 'scelta');
    avanti.classList.toggle('hidden', modo !== 'scelta');

    const spento = modo !== 'aiuto' || passoAiuto >= 2;
    aiutami.disabled = spento;
    aiutami.setAttribute('aria-disabled', spento ? 'true' : 'false');
    const etichetta = aiutami.querySelector('span') || aiutami;
    etichetta.textContent = traduci(passoAiuto === 1 ? 'Dimmi la mossa' : 'Aiutami');
}

function segni(aiutoCase = [], pericoloCase = []) {
    state.segniAllenatore = { aiuto: aiutoCase, pericolo: pericoloCase };
}

/* ------------------------------------------------------------------ */
/* Il giro di ogni mossa                                                */
/* ------------------------------------------------------------------ */

/** Tocca a chi impara: il consiglio subito, poi quello del motore se vede di piu'. */
function consigliaOra() {
    const mio = ++giro;
    passoAiuto = 0;
    datiAiuto = null;

    const fen = chess.fen();
    const c = consiglioDellaPosizione({ fen, giro: consigliDati, ultimo: ultimoTipo });
    consigliDati++;
    ultimoTipo = c.tipo;
    consiglio = c;

    const avviso = c.casa && (c.tipo === 'pericolo' || c.tipo === 'minaccia') ? [c.casa] : [];
    segni([], avviso);
    frase(c.testo, c.tipo === 'scacco' || c.tipo === 'minaccia' || c.tipo === 'pericolo' ? 'attenzione' : 'consiglio');
    rigaGiudizio(ultimoGiudizio);
    bottoni('aiuto');
    renderBoard();

    cerca(fen, PENSA_PRIMA_MS, chess.positionCountEntries()).then((risultato) => {
        if (mio !== giro || !attivo() || chess.fen() !== fen) return;
        if (!CONSIGLI_SUPERABILI.includes(c.tipo)) return;
        const meglio = consiglioDallAnalisi({ fen, analisi: risultato });
        if (!meglio) return;
        consiglio = meglio;
        ultimoTipo = meglio.tipo;
        // Prima l'occasione: il pezzo attaccato, se c'era, lo dice il motore nella sua mossa
        if (passoAiuto === 0) {
            segni([], []);
            frase(meglio.testo, 'occasione');
            renderBoard();
        }
    });
}

/** Aspetta quel tanto che basta perche' il pezzo appena mosso si veda arrivare. */
function rispondiDopo(inizio, mio) {
    const attesa = Math.max(0, RISPOSTA_MINIMA_MS - (Date.now() - inizio));
    const partita = state.partita;
    setTimeout(() => {
        if (mio !== giro || state.matchEnded || !controIlComputer()) return;
        if (chess.turn() === state.playerColor) return;
        makeAiMove(partita);
    }, attesa);
}

/** Chi impara ha mosso: il giudizio, poi (se non e' un errore) la risposta del computer. */
async function giudica(mossa, fenPrima) {
    const mio = ++giro;
    const inizio = Date.now();
    passoAiuto = 0;
    datiAiuto = null;
    segni();
    bottoni('attesa');
    renderBoard();

    const fenDopo = chess.fen();
    let voto = null;
    try {
        const prima = await cerca(fenPrima, PENSA_PRIMA_MS);
        if (mio !== giro) return;
        const dopo = await cerca(fenDopo, PENSA_DOPO_MS, chess.positionCountEntries());
        if (mio !== giro) return;
        // Dopo la mossa si vede un matto che prima non si vedeva: la mossa ci
        // porta dentro, o il matto c'era gia' e la prima ricerca non ci
        // arrivava. Lo dice la posizione di prima, guardata piu' a fondo.
        let primaVera = prima;
        if (mattoNonVisto(mossa.color, prima, dopo)) {
            // Almeno un passo piu' a fondo di prima, anche su un telefono lento
            const piuAFondo = prima && prima.depth ? prima.depth + 1 : 0;
            primaVera = (await cerca(fenPrima, PENSA_A_FONDO_MS, null, LIVELLO_A_FONDO, piuAFondo)) || prima;
            // Da qui in poi per quella posizione vale la ricerca a fondo: dopo
            // «Riprova» il consiglio e «Aiutami» non propongono di nuovo la
            // mossa appena fermata (revisione 4.12.2026)
            if (primaVera !== prima) {
                ricerche.set(fenPrima, Promise.resolve(primaVera));
                pronte.set(fenPrima, primaVera);
            }
            if (mio !== giro) return;
        }
        voto = giudicaMossa({
            fenPrima,
            mossa: { from: mossa.from, to: mossa.to, promotion: mossa.promotion },
            prima: primaVera,
            dopo
        });
    } catch (err) {
        console.error('Allenatore: giudizio non riuscito', err);
    }

    // Nel frattempo e' cambiato tutto (annulla, partita nuova, allenatore spento)
    if (mio !== giro) return;
    if (!attivo() || state.matchEnded || chess.fen() !== fenDopo) {
        rispondiDopo(inizio, mio);
        return;
    }

    if (voto && voto.voto === 'errore' && voto.riprova) {
        // Il computer aspetta, e il suo orologio con lui
        state.allenatoreAttende = true;
        state.orologioFermo = true;
        segni([], voto.casa ? [voto.casa] : []);
        ultimoGiudizio = voto;
        rigaGiudizio(null);
        frase(`${voto.testo} ${frasi().riprova}`, 'errore');
        bottoni('scelta');
        renderBoard();
        // Sui telefoni piccoli «Riprova» e «Gioca così» possono stare sotto il
        // bordo: la pagina scorre quel tanto che basta, e solo se serve
        const pannello = el('coachPanel');
        if (pannello && typeof pannello.scrollIntoView === 'function') {
            pannello.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
        return;
    }

    if (voto) {
        ultimoGiudizio = voto;
        rigaGiudizio(null);
        frase(voto.testo, voto.voto);
    }
    rispondiDopo(inizio, mio);
}

/**
 * L'osservatore delle mosse (ui/input.js). Restituisce true quando la
 * risposta del computer la fa partire l'allenatore.
 */
function suMossa(mossa, fenPrima) {
    if (!attivo()) return false;

    if (mossa.color !== state.playerColor) {
        // Ha mosso il computer: tocca a chi impara
        if (!state.matchEnded && chess.turn() === state.playerColor) consigliaOra();
        return false;
    }

    giudica(mossa, fenPrima);
    return true;
}

/* ------------------------------------------------------------------ */
/* I bottoni                                                            */
/* ------------------------------------------------------------------ */

/** «Aiutami»: prima il pezzo, poi la mossa. */
async function chiediAiuto() {
    if (!attivo() || state.matchEnded || state.allenatoreAttende) return;
    if (chess.turn() !== state.playerColor || passoAiuto >= 2 || passoAiuto === 0.5) return;

    if (passoAiuto === 1 && datiAiuto) {
        passoAiuto = 2;
        segni([datiAiuto.da, datiAiuto.a], []);
        frase(datiAiuto.mossa, 'aiuto');
        bottoni('aiuto');
        renderBoard();
        return;
    }

    const mio = giro;
    const fen = chess.fen();
    // Mezzo passo: l'aiuto e' chiesto, il consiglio del motore non lo copre piu'
    passoAiuto = 0.5;
    if (!pronte.has(fen)) {
        frase(frasi().pensa, 'aiuto');
        bottoni('attesa');
    }
    const migliore = await cerca(fen, PENSA_PRIMA_MS, chess.positionCountEntries());
    if (mio !== giro || !attivo() || chess.fen() !== fen) return;

    const suggerimento = migliore ? aiuto(fen, migliore) : null;
    if (!suggerimento) {
        passoAiuto = 0;
        frase(consiglio ? consiglio.testo : frasi().trucchi[1], 'consiglio');
        bottoni('aiuto');
        return;
    }
    datiAiuto = suggerimento;
    passoAiuto = 1;
    segni([suggerimento.da], []);
    frase(suggerimento.pezzo, 'aiuto');
    bottoni('aiuto');
    renderBoard();
}

/** «Riprova»: si toglie la mossa sbagliata (il computer non ha ancora risposto). */
function riprova() {
    if (!state.allenatoreAttende) return;
    state.allenatoreAttende = false;
    state.orologioFermo = false;

    chess.undo();
    exitReview();
    const storia = chess.history({ verbose: true });
    const ultima = storia[storia.length - 1];
    state.lastMoveSquares = ultima ? { from: ultima.from, to: ultima.to } : { from: null, to: null };
    state.selectedSquare = null;
    state.legalMovesForSelected = [];
    saveMatch();

    giro++;
    passoAiuto = 0;
    datiAiuto = null;
    segni();
    rigaGiudizio(ultimoGiudizio);
    frase(frasi().riprovaDopo, 'consiglio');
    bottoni('aiuto');
    renderBoard();
}

/** «Gioca così»: la mossa resta, il computer risponde. */
function giocaCosi() {
    if (!state.allenatoreAttende) return;
    state.allenatoreAttende = false;
    state.orologioFermo = false;
    const mio = ++giro;
    segni();
    if (ultimoGiudizio) frase(ultimoGiudizio.testo, 'errore');
    bottoni('attesa');
    renderBoard();
    rispondiDopo(0, mio);
}

/** Il bottone «Allenatore» sotto la scacchiera: acceso o spento. */
function accendiSpegni() {
    if (!controIlComputer() || state.matchEnded) return;
    state.allenatore = !state.allenatore;
    refreshBoardControls();
    aggiornaScrittaModo();
    saveMatch();
    if (state.allenatore) {
        // Il giudizio di una mossa di prima (magari di un'altra partita) non vale piu'
        ultimoGiudizio = null;
        avviaAllenatore();
    } else fermaAllenatore();
}

/* ------------------------------------------------------------------ */
/* Per il resto del gioco                                               */
/* ------------------------------------------------------------------ */

/**
 * Riparte da capo sulla posizione di adesso: partita nuova, partita
 * ripresa, mossa annullata, allenatore acceso. Se l'allenatore e' spento
 * pulisce e basta.
 *
 * @param {object} [opzioni]
 * @param {boolean} [opzioni.ripresa]  la partita salvata e' appena ripresa:
 *        se tocca al computer, risponde. Se l'ultima mossa era di chi impara,
 *        prima la si giudica di nuovo: se era un errore, il computer aspetta
 *        ancora «Riprova» o «Gioca così» (revisione 4.12.2026).
 */
export function avviaAllenatore({ ripresa = false } = {}) {
    giro++;
    const aspettava = state.allenatoreAttende;
    state.allenatoreAttende = false;
    state.orologioFermo = false;
    passoAiuto = 0;
    datiAiuto = null;
    segni();

    // Partita nuova: il giudizio e i consigli di prima non valgono piu',
    // anche se l'allenatore e' spento (si puo' accendere dopo)
    if (chess.history().length === 0) {
        ultimoGiudizio = null;
        consigliDati = 0;
        ultimoTipo = null;
    }

    if (!attivo()) {
        renderBoard();
        return;
    }

    if (state.matchEnded) {
        rigaGiudizio(null);
        frase(frasi().benvenuto, 'consiglio');
        bottoni('fine');
    } else if (chess.turn() === state.playerColor) {
        consigliaOra();
        // Alla prima mossa niente saluto sopra il consiglio: basta il consiglio
        // (titolare, 4.12.2026: «pulito e semplice»)
        if (chess.history().length < 2 && !ultimoGiudizio) rigaGiudizio(null);
    } else {
        const storia = chess.history({ verbose: true });
        const ultima = storia[storia.length - 1];
        if (ripresa && ultima && ultima.color === state.playerColor) {
            // La mossa di chi impara e' gia' sulla scacchiera: la posizione di
            // prima si ritrova togliendola e rimettendola
            chess.undo();
            const fenPrima = chess.fen();
            storie.set(fenPrima, chess.positionCountEntries());
            chess.move({ from: ultima.from, to: ultima.to, promotion: ultima.promotion });
            rigaGiudizio(null);
            frase(frasi().benvenuto, 'consiglio');
            giudica(ultima, fenPrima);
            return;
        }
        rigaGiudizio(ultimoGiudizio);
        frase(frasi().benvenuto, 'consiglio');
        bottoni('attesa');
        // Se il computer aspettava l'allenatore, o la partita e' appena ripresa, adesso risponde
        if (aspettava || ripresa) rispondiDopo(0, giro);
    }
    renderBoard();
}

/** L'allenatore si spegne: le case tornano pulite e il computer, se aspettava, muove. */
export function fermaAllenatore() {
    const mio = ++giro;
    const aspettava = state.allenatoreAttende;
    state.allenatoreAttende = false;
    state.orologioFermo = false;
    passoAiuto = 0;
    datiAiuto = null;
    segni();
    renderBoard();

    if (!controIlComputer() || state.matchEnded) return;
    if (chess.turn() === state.playerColor) return;
    // Il computer sta gia' pensando su questa posizione: non serve. Una
    // ricerca su una posizione vecchia non conta, la sua mossa si butta.
    if (state.aiThinking && state.aiThinkingFen === chess.fen() && !aspettava) return;
    rispondiDopo(0, mio);
}

export function setupAllenatore() {
    setOsservatoreMosse(suMossa);

    const su = (id, fn) => {
        const bottone = el(id);
        if (bottone) bottone.addEventListener('click', fn);
    };
    su('coachHelpBtn', chiediAiuto);
    su('coachRetryBtn', riprova);
    su('coachPlayOnBtn', giocaCosi);
    su('coachToggleBtn', accendiSpegni);

    // A fine partita l'allenatore dice l'ultima parola
    window.addEventListener('zu:partita-finita', (evento) => {
        giro++;
        state.allenatoreAttende = false;
        state.orologioFermo = false;
        passoAiuto = 0;
        datiAiuto = null;
        segni();
        if (!attivo()) return;
        const vincitore = evento.detail ? evento.detail.vincitore : null;
        rigaGiudizio(null);
        frase(parolaDiFine(vincitore, state.playerColor), 'fine');
        bottoni('fine');
        renderBoard();
    });
}

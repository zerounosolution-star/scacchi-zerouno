/**
 * L'ALLENATORE: COSA GUARDA E COSA DICE
 *
 * Richiesta del titolare, 4 dicembre 2026: «una sezione che ti insegna a
 * giocare con trucchi e consigli mentre giochi, tipo allenatore».
 *
 * Qui c'e' il mestiere dell'allenatore, senza pagina e senza rete: guarda
 * la posizione e sceglie la frase. Funzioni pure, provate in
 * tests/allenatore.test.mjs. Il riquadro, i bottoni e le case illuminate
 * stanno in ui/allenatore.js; la mossa migliore la cerca il motore del
 * computer, in un lavoratore tutto suo (engine/ai.js, analizzaPosizione).
 *
 * Tre momenti:
 * - quando tocca a chi impara: un consiglio per la posizione (scacco, un
 *   matto da dare o da evitare, un pezzo in pericolo, un pezzo da
 *   prendere, le idee dell'apertura, un trucco del mestiere);
 * - dopo la sua mossa: il giudizio, con il perche' quando la mossa perde
 *   qualcosa, e la possibilita' di riprovare;
 * - quando chiede aiuto: prima il pezzo da guardare, poi la mossa, con il
 *   motivo detto in parole semplici.
 *
 * L'allenatore parla solo nelle partite contro il computer: l'avversario
 * nelle frasi e' sempre «il computer».
 */

import { ZeroUnoChessEngine, sqToCoords, coordsToSq, inBounds } from '../engine/chess-engine.js';
import { evaluatePosition, MATE_SCORE } from '../engine/search.js';
import { allenatoreIn } from '../lingue/lingua.js';

/** Quanto vale un pezzo, come lo si impara: pedone 1, cavallo e alfiere 3, torre 5, donna 9. */
export const VALORE = Object.freeze({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 });

/** Punteggi del motore, in centesimi di pedone. Oltre questa soglia c'e' un matto in vista. */
const MATTO_IN_VISTA = MATE_SCORE - 500;

/** Una mossa che perde almeno tanto e' un errore; almeno tanto, un'imprecisione. */
export const SOGLIA_ERRORE = 250;
export const SOGLIA_IMPRECISA = 120;

/**
 * Un pezzo lasciato da prendere pesa meno di quanto vale nei conti del
 * motore (la posizione compensa): un cavallo regalato puo' perdere solo 150.
 * Per questo un regalo e' un errore gia' da SOGLIA_IMPRECISA se e' un pezzo,
 * e un'imprecisione da qui se e' un pedone (revisione 4.12.2026).
 */
export const SOGLIA_REGALO = 60;

/** Il guadagno che l'allenatore segnala come occasione: due pedoni abbondanti. */
export const SOGLIA_OCCASIONE = 200;

/** Fino a quale mossa valgono i consigli dell'apertura. */
const FINE_APERTURA = 10;

/** Le quattro case del centro. */
const CENTRO = Object.freeze(['d4', 'e4', 'd5', 'e5']);

/* ------------------------------------------------------------------ */
/* Le frasi                                                             */
/* ------------------------------------------------------------------ */

const PEZZI = Object.freeze({
    p: { nome: 'pedone', f: false },
    n: { nome: 'cavallo', f: false },
    b: { nome: 'alfiere', f: false },
    r: { nome: 'torre', f: true },
    q: { nome: 'donna', f: true },
    k: { nome: 're', f: false }
});

/** «il cavallo», «l'alfiere», «la torre». */
export function ilPezzo(tipo) {
    const { nome, f } = PEZZI[tipo];
    if (f) return `la ${nome}`;
    return /^[aeiou]/.test(nome) ? `l'${nome}` : `il ${nome}`;
}

/** «il tuo cavallo», «la tua donna». */
export function tuoPezzo(tipo) {
    const { nome, f } = PEZZI[tipo];
    return `${f ? 'la tua' : 'il tuo'} ${nome}`;
}

/** «un cavallo», «una torre». */
export function unPezzo(tipo) {
    const { nome, f } = PEZZI[tipo];
    return `${f ? 'una' : 'un'} ${nome}`;
}

/** «attaccato» o «attaccata», secondo il pezzo. */
const attaccato = (tipo) => (PEZZI[tipo].f ? 'attaccata' : 'attaccato');

/** La casa come la scrive il gioco: «E4». */
export const casa = (sq) => String(sq).toUpperCase();

/**
 * Tutte le frasi dell'allenatore, in un posto solo: le ha lette il
 * Revisore Social prima della pubblicazione. Chi ne cambia una la fa
 * rileggere, e la cambia anche nelle altre lingue (src/lingue): la' ci sono
 * le stesse voci. Le frasi con dentro un pezzo ricevono il tipo ('n'), non
 * «il cavallo»: articoli e generi li conosce solo chi scrive quella lingua.
 */
export const TESTI = Object.freeze({
    benvenuto: 'Ciao! A ogni mossa ti do un consiglio.',

    // Quando tocca a chi impara
    scacco: 'Sei sotto scacco: salva il re. Puoi spostarlo, mettere un pezzo in mezzo o prendere il pezzo che dà scacco.',
    // Quando non ci sono tutte e tre le strade, solo quelle vere (revisione 4.12.2026)
    scaccoVie: (vie) => (vie.length === 1
        ? `Sei sotto scacco: salva il re. Puoi solo ${vie[0]}.`
        : `Sei sotto scacco: salva il re. Puoi ${vie[0]} o ${vie[1]}.`),
    vieDelRe: Object.freeze({ sposta: 'spostarlo', blocca: 'mettere un pezzo in mezzo', prendi: 'prendere il pezzo che dà scacco' }),
    matto: 'C\'è uno scacco matto in una mossa. Riesci a trovarlo?',
    mattoVicino: 'Puoi dare scacco matto in poche mosse. Guarda per prime le mosse che danno scacco.',
    minaccia: (dove) => `Attenzione: il computer minaccia scacco matto in ${dove}. Difenditi!`,
    pericoloScoperto: (tipo, dove) => `Attenzione: ${tuoPezzo(tipo)} in ${dove} è ${attaccato(tipo)} e nessuno ${PEZZI[tipo].f ? 'la' : 'lo'} difende.`,
    pericoloMeno: (tipo, dove, chi) => `Attenzione: ${tuoPezzo(tipo)} in ${dove} è ${attaccato(tipo)} da ${unPezzo(chi)}, che vale meno.`,
    presa: 'C\'è un pezzo del computer da prendere. Lo vedi?',
    forchetta: 'Con una mossa sola puoi attaccare due pezzi del computer: è una forchetta. La trovi?',
    tattica: 'C\'è una mossa che ti fa guadagnare un pezzo. Cercala tra le mosse che danno scacco o attaccano un pezzo.',
    arrocco: 'Puoi arroccare: il re va al sicuro e la torre entra in gioco.',
    centro: 'Per cominciare prendi il centro: muovi di due case il pedone davanti al re o alla donna.',
    sviluppo: 'Porta fuori cavalli e alfieri: sulle case di partenza non fanno niente.',

    // I trucchi del mestiere, quando la posizione non chiede altro
    trucchi: Object.freeze([
        'Prima di muovere, guarda l\'ultima mossa del computer: cosa vuole fare?',
        'Cerca prima le mosse che danno scacco, poi le prese, poi gli attacchi: le mosse forti stanno quasi sempre lì.',
        'Prima di lasciare un pezzo su una casa, conta chi lo attacca e chi lo difende.',
        'Un cavallo al centro controlla otto case; sul bordo ne controlla al massimo quattro.',
        'Le torri sono forti sulle colonne senza pedoni.',
        'La forchetta: un pezzo solo che attacca due pezzi insieme. Il cavallo è il re delle forchette.',
        'L\'inchiodatura: un pezzo attaccato non può o non deve muoversi, perché dietro c\'è il re o un pezzo che vale di più.',
        'Se sei in vantaggio, fai degli scambi: con meno pezzi in gioco il vantaggio pesa di più.',
        'Un pezzo che non fa niente è come un pezzo in meno: trovagli una casa dove lavora.'
    ]),
    trucchiFinale: Object.freeze([
        'Nel finale il re diventa un pezzo forte: portalo verso il centro.',
        'Un pedone che nessun pedone del computer può fermare si chiama passato: spingilo verso la promozione.',
        'Per dare scacco matto spingi il re del computer verso il bordo della scacchiera.',
        'Prima di muovere, guarda l\'ultima mossa del computer: cosa vuole fare?'
    ]),

    // Dopo la mossa
    ottima: 'Ottima mossa: è quella che avrei scelto io.',
    buona: 'Buona mossa.',
    bravoArrocco: 'Bene l\'arrocco: il re è al sicuro.',
    bravoScacco: 'Scacco! Adesso il computer deve salvare il re.',
    bravoPresa: (tipo) => `Bene: hai preso ${unPezzo(tipo)}.`,
    bravoSviluppo: (tipo) => `Bene: hai portato fuori ${ilPezzo(tipo)}.`,
    bravoCentro: 'Bene: un pedone al centro.',
    donnaPresto: 'La donna fuori così presto diventa un bersaglio: meglio prima cavalli e alfieri.',
    imprecisa: 'Si può fare, ma c\'era una mossa migliore.',
    // Le prime mosse di pedone che non aiutano (22.12.2026): prima erano tutte «Buona mossa»
    pedoneDelRe: 'Quel pedone protegge il re: all\'inizio è meglio lasciarlo fermo e pensare al centro.',
    pedoneDiLato: 'Si può fare, ma all\'inizio conta di più il centro.',
    mattoPerso: 'C\'era uno scacco matto! La prossima volta guarda prima le mosse che danno scacco.',
    errorePresa: (tipo, dove) => `Attenzione: così il computer può prendere ${tuoPezzo(tipo)} in ${dove}.`,
    erroreMatto: 'Attenzione: così il computer può darti scacco matto.',
    erroreMateriale: 'Attenzione: così perdi un pezzo. Guarda bene cosa può fare il computer.',
    // Una mossa che perde molto senza lasciare un pezzo: la patta regalata, il pedone che va a promozione
    erroreGrave: 'Attenzione: c\'era una mossa molto migliore.',
    riprova: 'Vuoi riprovare?',
    riprovaDopo: 'Mossa tolta. Cercane una migliore, oppure tocca «Aiutami».',

    // L'aiuto
    pensa: 'Ci penso un momento…',
    aiutoPezzo: (tipo, dove) => `Guarda ${tuoPezzo(tipo)} in ${dove}.`,
    aiutoMossa: (tipo, da, a, perche) => `Muovi ${ilPezzo(tipo)} da ${da} a ${a}: ${perche}`,
    aiutoArrocco: (da, a) => `Arrocca: porta il re da ${da} a ${a}, la torre si sposta da sola.`,
    motivi: Object.freeze({
        matto: 'è scacco matto!',
        promozione: (tipo) => `il pedone diventa ${unPezzo(tipo)}.`,
        presa: (tipo) => `prendi ${ilPezzo(tipo)} del computer.`,
        forchetta: 'attacchi due pezzi insieme, è una forchetta.',
        scacco: 'dai scacco al re.',
        difesaMatto: 'fermi la minaccia di scacco matto.',
        salva: (tipo) => `metti in salvo ${tuoPezzo(tipo)}, che era ${attaccato(tipo)}.`,
        difendi: (tipo) => `difendi ${tuoPezzo(tipo)}, che era ${attaccato(tipo)}.`,
        sviluppo: 'porti fuori un pezzo che era fermo.',
        centro: 'prendi il centro.',
        altro: 'è la mossa che migliora di più la tua posizione.'
    }),

    // Alla fine
    fineVinta: 'Complimenti, hai vinto!',
    finePersa: 'Questa l\'ha vinta il computer, ma si impara proprio così. Gioca ancora!',
    finePari: 'Patta: nessuno vince. Gioca ancora!'
});

/** Le stesse frasi, nella lingua di chi gioca. */
const frasi = () => allenatoreIn(TESTI);

/* ------------------------------------------------------------------ */
/* Guardare la scacchiera                                               */
/* ------------------------------------------------------------------ */

const SALTI = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const DRITTE = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const STORTE = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const INTORNO = [...DRITTE, ...STORTE];

const altro = (colore) => (colore === 'w' ? 'b' : 'w');

function cella(board, r, c) {
    return inBounds(r, c) ? board[r][c] : null;
}

function pezzoIn(board, sq) {
    const { r, c } = sqToCoords(sq);
    return cella(board, r, c);
}

/** Un motore nuovo sulla posizione, per provare mosse senza toccare la partita. */
function motore(fen) {
    const g = new ZeroUnoChessEngine();
    return g.load(fen) ? g : null;
}

/** Quante mosse ha gia' fatto chi deve muovere (dal numero della mossa nella FEN). */
function mosseGiaFatte(fen) {
    const n = Number(String(fen).split(' ')[5]);
    return Number.isFinite(n) && n > 0 ? n - 1 : 0;
}

/**
 * I pezzi di un colore che attaccano una casa: quelli che, se toccasse a
 * loro, potrebbero andarci a prendere. Vale anche per chi difende: un
 * pezzo «attacca» le case dei suoi compagni che protegge.
 *
 * Non tiene conto delle inchiodature: all'allenatore basta.
 *
 * @param {Array<Array<object|null>>} board  chess.board()
 * @param {string} sq      la casa, per esempio 'e4'
 * @param {'w'|'b'} colore
 * @returns {string[]}     le case dei pezzi che attaccano
 */
export function attaccanti(board, sq, colore) {
    const { r, c } = sqToCoords(sq);
    const trovati = [];
    const guarda = (rr, cc, tipi) => {
        const p = cella(board, rr, cc);
        if (p && p.color === colore && tipi.includes(p.type)) trovati.push(coordsToSq(rr, cc));
    };

    // Il pedone bianco prende verso l'alto: chi attacca sta una riga sotto
    const rigaPedone = colore === 'w' ? r + 1 : r - 1;
    guarda(rigaPedone, c - 1, 'p');
    guarda(rigaPedone, c + 1, 'p');
    for (const [dr, dc] of SALTI) guarda(r + dr, c + dc, 'n');
    for (const [dr, dc] of INTORNO) guarda(r + dr, c + dc, 'k');

    const scorri = (direzioni, tipi) => {
        for (const [dr, dc] of direzioni) {
            let rr = r + dr;
            let cc = c + dc;
            while (inBounds(rr, cc)) {
                const p = board[rr][cc];
                if (p) {
                    if (p.color === colore && tipi.includes(p.type)) trovati.push(coordsToSq(rr, cc));
                    break;
                }
                rr += dr;
                cc += dc;
            }
        }
    };
    scorri(DRITTE, 'rq');
    scorri(STORTE, 'bq');
    return trovati;
}

/**
 * I pezzi di un colore che rischiano di essere presi: attaccati e
 * difesi da nessuno, oppure attaccati da un pezzo che vale meno. Il
 * piu' prezioso per primo. Il re no: per lui c'e' lo scacco.
 *
 * @returns {Array<{casa: string, tipo: string, attaccante: string, tipoAttaccante: string, scoperto: boolean}>}
 */
export function pezziInPericolo(board, colore) {
    const nemico = altro(colore);
    const lista = [];

    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (!p || p.color !== colore || p.type === 'k') continue;

            const sq = coordsToSq(r, c);
            const difensori = attaccanti(board, sq, colore);
            // Il re prende solo quello che nessuno difende
            const contro = attaccanti(board, sq, nemico)
                .filter((a) => pezzoIn(board, a).type !== 'k' || difensori.length === 0);
            if (contro.length === 0) continue;

            const piuDebole = contro.reduce((a, b) => (VALORE[pezzoIn(board, a).type] <= VALORE[pezzoIn(board, b).type] ? a : b));
            const tipoAttaccante = pezzoIn(board, piuDebole).type;
            const scoperto = difensori.length === 0;

            if (scoperto || VALORE[tipoAttaccante] < VALORE[p.type]) {
                lista.push({ casa: sq, tipo: p.type, attaccante: piuDebole, tipoAttaccante, scoperto });
            }
        }
    }

    return lista.sort((a, b) => VALORE[b.tipo] - VALORE[a.tipo]);
}

/** La casa del pezzo che una mossa prende: nella presa al varco non e' quella d'arrivo. */
export function casaPresa(m) {
    if (!m || !m.captured) return null;
    return String(m.flags || '').includes('e') ? m.to[0] + m.from[1] : m.to;
}

/**
 * Come pezziInPericolo, ma solo i pezzi che l'avversario puo' davvero
 * prendere adesso: un pezzo inchiodato attacca la casa, ma non puo'
 * prenderci (revisione 4.12.2026). Se il colore e' sotto scacco non si
 * puo' guardare con la mossa nulla, e la lista resta com'e'.
 *
 * @param {ZeroUnoChessEngine} g  la posizione (non viene cambiata)
 * @param {'w'|'b'} colore
 */
export function pezziDaSalvare(g, colore) {
    const lista = pezziInPericolo(g.board(), colore);
    if (lista.length === 0) return lista;

    let mosse;
    if (g.turn() === colore) {
        if (g.in_check()) return lista;
        const passo = g.makeNullMove();
        mosse = g.moves({ verbose: true });
        g.undoNullMove(passo);
    } else {
        mosse = g.moves({ verbose: true });
    }
    const prendibili = new Set(mosse.map(casaPresa).filter(Boolean));
    return lista.filter((p) => prendibili.has(p.casa));
}

/**
 * Le strade per salvare il re dallo scacco, tra quelle legali:
 * 'sposta' (il re va su un'altra casa), 'blocca' (un pezzo in mezzo),
 * 'prendi' (si prende il pezzo che da' scacco), nell'ordine della frase.
 */
export function vieDiScampo(g) {
    if (!g.in_check()) return [];
    const colore = g.turn();
    const re = g.findKingSquare(colore);
    if (!re) return [];
    const scaccanti = new Set(attaccanti(g.board(), coordsToSq(re.r, re.c), altro(colore)));
    const vie = new Set();
    for (const m of g.moves({ verbose: true })) {
        const preso = casaPresa(m);
        if (preso && scaccanti.has(preso)) vie.add('prendi');
        else if (m.piece === 'k') vie.add('sposta');
        else vie.add('blocca');
    }
    return ['sposta', 'blocca', 'prendi'].filter((via) => vie.has(via));
}

/** Lo scacco matto in una mossa per chi deve muovere, se c'e'. */
export function mattoInUno(fen) {
    const g = motore(fen);
    if (!g) return null;
    for (const m of g.moves({ verbose: true })) {
        g.move(m, { fast: true });
        const matto = g.in_checkmate();
        g.undo();
        if (matto) return { from: m.from, to: m.to, promotion: m.promotion || null };
    }
    return null;
}

/**
 * Il matto che l'avversario darebbe se chi deve muovere stesse fermo:
 * la minaccia da vedere prima di tutto (il matto del barbiere comincia
 * cosi').
 */
export function minacciaDiMatto(fen) {
    const g = motore(fen);
    if (!g || g.in_check()) return null;
    const passo = g.makeNullMove();
    let minaccia = null;
    for (const m of g.moves({ verbose: true })) {
        g.move(m, { fast: true });
        const matto = g.in_checkmate();
        g.undo();
        if (matto) {
            minaccia = { from: m.from, to: m.to };
            break;
        }
    }
    g.undoNullMove(passo);
    return minaccia;
}

const PARTENZA = Object.freeze({
    w: { n: ['b1', 'g1'], b: ['c1', 'f1'] },
    b: { n: ['b8', 'g8'], b: ['c8', 'f8'] }
});

/** Cavalli e alfieri ancora sulle case di partenza. */
export function pezziFermi(board, colore) {
    const fermi = [];
    for (const tipo of ['n', 'b']) {
        for (const sq of PARTENZA[colore][tipo]) {
            const p = pezzoIn(board, sq);
            if (p && p.color === colore && p.type === tipo) fermi.push(sq);
        }
    }
    return fermi;
}

function puoArroccare(g) {
    const re = g.findKingSquare(g.turn());
    if (!re) return false;
    return g.moves({ square: coordsToSq(re.r, re.c), verbose: true }).some((m) => m.flags === 'k' || m.flags === 'q');
}

/** I due pedoni del centro (colonne d ed e) ancora sulla casa di partenza. */
function centroFermo(board, colore) {
    const riga = colore === 'w' ? '2' : '7';
    return ['d', 'e'].every((colonna) => {
        const p = pezzoIn(board, colonna + riga);
        return Boolean(p && p.color === colore && p.type === 'p');
    });
}

/** Il finale: oltre a re e pedoni restano pochi pezzi. */
export function eFinale(board) {
    let somma = 0;
    for (const riga of board) {
        for (const p of riga) {
            if (p && p.type !== 'p' && p.type !== 'k') somma += VALORE[p.type];
        }
    }
    return somma <= 26;
}

/** La mossa legale che corrisponde a { from, to, promotion }, o null. */
function mossaLegale(g, mossa) {
    if (!mossa) return null;
    const trovata = g.moves({ square: mossa.from, verbose: true }).find((m) => (
        m.to === mossa.to && (!m.promotion || m.promotion === (mossa.promotion || 'q'))
    ));
    return trovata || null;
}

const stessaMossa = (a, b) => Boolean(a && b && a.from === b.from && a.to === b.to
    && (a.promotion || 'q') === (b.promotion || 'q'));

/**
 * Vero se la mossa porta un pezzo ad attaccare insieme due pezzi
 * avversari che valgono (o il re e un altro pezzo).
 */
export function forchetta(g, m) {
    const colore = g.turn();
    g.move(m, { fast: true });
    const board = g.board();
    let bersagli = 0;
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (!p || p.color === colore || p.type === 'p') continue;
            if (attaccanti(board, coordsToSq(r, c), colore).includes(m.to)) bersagli++;
        }
    }
    g.undo();
    return bersagli >= 2;
}

/* ------------------------------------------------------------------ */
/* Quando tocca a chi impara                                            */
/* ------------------------------------------------------------------ */

/**
 * Il consiglio per la posizione, da quello che si vede sulla scacchiera.
 * Il motore puo' aggiungerne uno piu' preciso dopo (consiglioDallAnalisi).
 *
 * @param {object} p
 * @param {string} p.fen
 * @param {number} [p.giro]        quanti consigli sono gia' stati dati: sceglie il trucco
 * @param {string|null} [p.ultimo] il tipo dell'ultimo consiglio: quelli dell'apertura non si ripetono di fila
 * @returns {{tipo: string, testo: string, casa?: string}}
 */
export function consiglioDellaPosizione({ fen, giro = 0, ultimo = null }) {
    const g = motore(fen);
    if (!g) return { tipo: 'trucco', testo: frasi().trucchi[0] };
    const colore = g.turn();
    const board = g.board();

    if (g.in_check()) {
        // Solo le strade che ci sono davvero: contro il cavallo non si mette niente in mezzo
        const vie = vieDiScampo(g);
        const testo = vie.length === 0 || vie.length === 3
            ? frasi().scacco
            : frasi().scaccoVie(vie.map((via) => frasi().vieDelRe[via]));
        return { tipo: 'scacco', testo };
    }
    if (mattoInUno(fen)) return { tipo: 'matto', testo: frasi().matto };

    const minaccia = minacciaDiMatto(fen);
    if (minaccia) return { tipo: 'minaccia', testo: frasi().minaccia(casa(minaccia.to)), casa: minaccia.to };

    const pericolo = pezziDaSalvare(g, colore)[0];
    if (pericolo) {
        const testo = pericolo.scoperto
            ? frasi().pericoloScoperto(pericolo.tipo, casa(pericolo.casa))
            : frasi().pericoloMeno(pericolo.tipo, casa(pericolo.casa), pericolo.tipoAttaccante);
        return { tipo: 'pericolo', testo, casa: pericolo.casa };
    }

    const fatte = mosseGiaFatte(fen);
    if (fatte < FINE_APERTURA) {
        const candidati = [];
        if (puoArroccare(g)) candidati.push('arrocco');
        if (fatte === 0 && centroFermo(board, colore)) candidati.push('centro');
        if (fatte >= 1 && pezziFermi(board, colore).length >= 2) candidati.push('sviluppo');
        const scelto = candidati.find((tipo) => tipo !== ultimo);
        if (scelto) return { tipo: scelto, testo: frasi()[scelto] };
    }

    const elenco = eFinale(board) ? frasi().trucchiFinale : frasi().trucchi;
    return { tipo: 'trucco', testo: elenco[Math.abs(giro) % elenco.length] };
}

/** I consigli che il motore puo' superare: quelli generici. */
export const CONSIGLI_SUPERABILI = Object.freeze(['pericolo', 'arrocco', 'centro', 'sviluppo', 'trucco']);

/**
 * Quello che il motore vede in piu': un pezzo da prendere, una
 * forchetta, un matto in poche mosse. Solo se il guadagno e' vero.
 *
 * @param {object} p
 * @param {string} p.fen
 * @param {{from: string, to: string, promotion?: string, score: number}|null} p.analisi
 *        la mossa migliore e il punteggio (positivo se sta meglio il Bianco)
 * @returns {{tipo: string, testo: string}|null}
 */
export function consiglioDallAnalisi({ fen, analisi }) {
    if (!analisi || !Number.isFinite(analisi.score)) return null;
    const g = motore(fen);
    if (!g || g.in_check()) return null;
    const segno = g.turn() === 'w' ? 1 : -1;
    const punti = segno * analisi.score;

    if (punti >= MATTO_IN_VISTA) {
        // Il matto in una lo dice gia' il consiglio della posizione
        return mattoInUno(fen) ? null : { tipo: 'mattoVicino', testo: frasi().mattoVicino };
    }

    const ora = segno * evaluatePosition(g);
    if (punti - ora < SOGLIA_OCCASIONE) return null;
    // Zero tondo da una posizione persa e' una patta (ripetizione, stallo,
    // cinquanta mosse): non si guadagna nessun pezzo (revisione 4.12.2026)
    if (analisi.score === 0 && ora <= -SOGLIA_OCCASIONE) return null;

    const mossa = mossaLegale(g, analisi);
    if (!mossa) return null;
    if (forchetta(g, mossa)) return { tipo: 'forchetta', testo: frasi().forchetta };
    if (mossa.captured) return { tipo: 'presa', testo: frasi().presa };
    return { tipo: 'tattica', testo: frasi().tattica };
}

/* ------------------------------------------------------------------ */
/* Dopo la mossa                                                        */
/* ------------------------------------------------------------------ */

/** La lode giusta per una mossa che va bene. */
function lode(gPrima, mossa) {
    const colore = mossa.color;
    const fatte = mosseGiaFatte(gPrima.fen());
    const fermiPrima = pezziFermi(gPrima.board(), colore).length;

    if (mossa.flags === 'k' || mossa.flags === 'q') return frasi().bravoArrocco;

    gPrima.move(mossa, { fast: true });
    const scacco = gPrima.in_check();
    gPrima.undo();
    if (scacco) return frasi().bravoScacco;

    if (mossa.captured) return frasi().bravoPresa(mossa.captured);

    if (fatte < FINE_APERTURA) {
        if ((mossa.piece === 'n' || mossa.piece === 'b') && PARTENZA[colore][mossa.piece].includes(mossa.from)) {
            return frasi().bravoSviluppo(mossa.piece);
        }
        if (mossa.piece === 'p' && fatte < 3 && CENTRO.includes(mossa.to)) return frasi().bravoCentro;
        if (mossa.piece === 'q' && fatte < 4 && fermiPrima >= 3) return frasi().donnaPresto;
    }
    return frasi().buona;
}

/**
 * Le prime tre mosse: un pedone che scopre il re, o uno ai lati che non fa
 * niente. Il motore li conta poco (meno di un pedone), ma chi impara deve
 * saperlo: a F3 e G4 il gioco rispondeva «Buona mossa». Se il pedone attacca
 * un pezzo (A6 contro l'alfiere in B5) ha il suo perche', e non si dice niente.
 */
function pedoneFuoriPosto(gPrima, mossa) {
    if (mossa.piece !== 'p' || mossa.captured || mosseGiaFatte(gPrima.fen()) >= 3) return null;
    const bianco = mossa.color === 'w', colonna = mossa.from[0], fila = Number(mossa.to[1]);
    const davanti = String(fila + (bianco ? 1 : -1));
    const attacca = [-1, 1].some((d) => {
        const c = String.fromCharCode(colonna.charCodeAt(0) + d);
        const pezzo = c >= 'a' && c <= 'h' && gPrima.get(c + davanti);
        return pezzo && pezzo.color !== mossa.color;
    });
    if (attacca) return null;
    if (mossa.to === (bianco ? 'f3' : 'f6') || mossa.to === (bianco ? 'g4' : 'g5')) return frasi().pedoneDelRe;
    return colonna === 'a' || colonna === 'h' ? frasi().pedoneDiLato : null;
}

/**
 * Il giudizio sulla mossa appena giocata.
 *
 * I punteggi vengono da due ricerche del motore: la posizione prima della
 * mossa (con la mossa migliore) e quella dopo (con la risposta migliore
 * del computer). La differenza e' quanto la mossa ha perso.
 *
 * @param {object} p
 * @param {string} p.fenPrima    la posizione prima della mossa
 * @param {{from: string, to: string, promotion?: string}} p.mossa  la mossa giocata
 * @param {{from: string, to: string, promotion?: string, score: number}|null} p.prima
 * @param {{from: string, to: string, promotion?: string, score: number}|null} p.dopo
 * @returns {{voto: 'ottima'|'buona'|'imprecisa'|'errore', testo: string, casa?: string, riprova?: boolean}}
 */
export function giudicaMossa({ fenPrima, mossa, prima = null, dopo = null }) {
    const gPrima = motore(fenPrima);
    const giocata = gPrima && mossaLegale(gPrima, mossa);
    if (!giocata) return { voto: 'buona', testo: frasi().buona };

    const segno = giocata.color === 'w' ? 1 : -1;
    const conti = prima && dopo && Number.isFinite(prima.score) && Number.isFinite(dopo.score);
    const fuoriPosto = pedoneFuoriPosto(gPrima, giocata);
    if (!conti) return fuoriPosto ? { voto: 'imprecisa', testo: fuoriPosto } : { voto: 'buona', testo: lode(gPrima, giocata) };

    const valPrima = segno * prima.score;
    const valDopo = segno * dopo.score;
    const delMotore = stessaMossa(giocata, prima);

    const gDopo = motore(fenPrima);
    gDopo.move(giocata, { fast: true });
    const risposta = mossaLegale(gDopo, dopo);

    // Un matto contro chi impara che prima non c'era. Viene prima della mossa
    // del motore: la ricerca «dopo» vede una mossa piu' in la', e se la mossa
    // e' proprio quella del motore lo si dice, ma «Riprova» non servirebbe
    // (l'aiuto proporrebbe di nuovo quella). Revisione 4.12.2026.
    if (valDopo <= -MATTO_IN_VISTA && valPrima > -MATTO_IN_VISTA) {
        return { voto: 'errore', testo: frasi().erroreMatto, casa: risposta ? risposta.from : undefined, riprova: !delMotore };
    }

    // La mossa che avrebbe scelto il motore e' sempre giusta: i conti qui
    // sotto hanno un po' di rumore, e non devono mai darle torto.
    if (delMotore) return { voto: 'ottima', testo: frasi().ottima };

    if (valPrima >= MATTO_IN_VISTA && valDopo < MATTO_IN_VISTA) {
        return { voto: 'imprecisa', testo: frasi().mattoPerso };
    }

    const perdita = valPrima - valDopo;
    const presoIn = casaPresa(risposta);
    // Un pezzo lasciato da prendere: il computer lo prende, vale piu' di
    // quello che la mossa ha preso, e nessuno lo difendeva abbastanza
    const regalo = Boolean(presoIn)
        && VALORE[risposta.captured] > (giocata.captured ? VALORE[giocata.captured] : 0)
        && pezziDaSalvare(gDopo, giocata.color).some((p) => p.casa === presoIn);
    /*
     * Il pezzo appena promosso, se chi impara puo' riprendere subito chi lo
     * prende, non e' un regalo: ha dato un pedone e ripreso un pezzo. Lo si
     * prova con le mosse legali, non con le case attaccate: il re non puo'
     * riprendere un pezzo difeso. Decide la perdita vera (revisione 4.12.2026).
     */
    let promossoDifeso = false;
    if (presoIn && presoIn === giocata.to && String(giocata.flags).includes('p')) {
        const gPresa = motore(gDopo.fen());
        if (gPresa && gPresa.move(risposta, { fast: true })) {
            promossoDifeso = gPresa.moves({ verbose: true }).some((m) => m.to === presoIn);
        }
    }

    if (perdita >= SOGLIA_ERRORE || (regalo && !promossoDifeso && VALORE[risposta.captured] >= 3 && perdita >= SOGLIA_IMPRECISA)) {
        if (presoIn) {
            return { voto: 'errore', testo: frasi().errorePresa(risposta.captured, casa(presoIn)), casa: presoIn, riprova: true };
        }
        // Il computer non prende subito: «perdi un pezzo» solo se dopo la sua
        // risposta un pezzo resta davvero da salvare (forchetta, inchiodatura)
        const gRisposta = motore(gDopo.fen());
        if (gRisposta && risposta) gRisposta.move(risposta, { fast: true });
        const daSalvare = gRisposta && risposta
            ? pezziDaSalvare(gRisposta, giocata.color).find((p) => VALORE[p.tipo] >= 3)
            : null;
        if (daSalvare) return { voto: 'errore', testo: frasi().erroreMateriale, casa: daSalvare.casa, riprova: true };
        return { voto: 'errore', testo: frasi().erroreGrave, riprova: true };
    }
    if (perdita >= SOGLIA_IMPRECISA || (regalo && perdita >= SOGLIA_REGALO)) {
        return { voto: 'imprecisa', testo: frasi().imprecisa };
    }
    if (fuoriPosto) return { voto: 'imprecisa', testo: fuoriPosto };
    // Niente lodi per una mossa che lascia un pedone da prendere
    if (regalo) return { voto: 'buona', testo: frasi().buona };
    return { voto: 'buona', testo: lode(gPrima, giocata) };
}

/**
 * Vero se la ricerca dopo la mossa vede un matto contro chi ha mosso, e
 * quella di prima no: la ricerca di prima va rifatta piu' a fondo, prima
 * di dare il giudizio (ui/allenatore.js). Revisione 4.12.2026.
 */
export function mattoNonVisto(colore, prima, dopo) {
    if (!prima || !dopo || !Number.isFinite(prima.score) || !Number.isFinite(dopo.score)) return false;
    const segno = colore === 'w' ? 1 : -1;
    return segno * dopo.score <= -MATTO_IN_VISTA && segno * prima.score > -MATTO_IN_VISTA;
}

/* ------------------------------------------------------------------ */
/* L'aiuto                                                              */
/* ------------------------------------------------------------------ */

/** Il perche' di una mossa, in parole semplici (comincia minuscolo: segue i due punti). */
export function motivo(fen, mossa) {
    const g = motore(fen);
    const m = g && mossaLegale(g, mossa);
    if (!m) return frasi().motivi.altro;

    const colore = g.turn();
    const fatte = mosseGiaFatte(fen);
    const inPericoloPrima = pezziDaSalvare(g, colore);
    const minacciaPrima = minacciaDiMatto(fen);

    const dopo = motore(fen);
    dopo.move(m, { fast: true });

    if (dopo.in_checkmate()) return frasi().motivi.matto;
    if (m.flags.includes('p')) return frasi().motivi.promozione(m.promotion || 'q');
    if (m.captured) return frasi().motivi.presa(m.captured);
    if (forchetta(g, m)) return frasi().motivi.forchetta;
    if (dopo.in_check()) return frasi().motivi.scacco;
    if (minacciaPrima && !mattoInUno(dopo.fen())) return frasi().motivi.difesaMatto;

    const salvato = inPericoloPrima.find((p) => p.casa === m.from);
    if (salvato) return frasi().motivi.salva(salvato.tipo);

    const ancoraInPericolo = new Set(pezziDaSalvare(dopo, colore).map((p) => p.casa));
    const difeso = inPericoloPrima.find((p) => !ancoraInPericolo.has(p.casa));
    if (difeso) return frasi().motivi.difendi(difeso.tipo);

    if (fatte < FINE_APERTURA && (m.piece === 'n' || m.piece === 'b') && PARTENZA[colore][m.piece].includes(m.from)) {
        return frasi().motivi.sviluppo;
    }
    if (fatte < 4 && m.piece === 'p' && CENTRO.includes(m.to)) return frasi().motivi.centro;
    return frasi().motivi.altro;
}

/**
 * L'aiuto in due passi: prima il pezzo da guardare, poi la mossa con il
 * perche'. Chi impara prova a trovarla da solo, e se non la vede la chiede.
 *
 * @param {string} fen
 * @param {{from: string, to: string, promotion?: string}} migliore  la mossa del motore
 * @returns {{pezzo: string, mossa: string, da: string, a: string}|null}
 */
export function aiuto(fen, migliore) {
    const g = motore(fen);
    const m = g && mossaLegale(g, migliore);
    if (!m) return null;

    const arrocco = m.flags === 'k' || m.flags === 'q';
    return {
        pezzo: frasi().aiutoPezzo(m.piece, casa(m.from)),
        mossa: arrocco
            ? frasi().aiutoArrocco(casa(m.from), casa(m.to))
            : frasi().aiutoMossa(m.piece, casa(m.from), casa(m.to), motivo(fen, m)),
        da: m.from,
        a: m.to
    };
}

/** La frase dell'allenatore a partita finita, dal punto di vista di chi impara. */
export function parolaDiFine(vincitore, colore) {
    if (vincitore !== 'w' && vincitore !== 'b') return frasi().finePari;
    return vincitore === colore ? frasi().fineVinta : frasi().finePersa;
}

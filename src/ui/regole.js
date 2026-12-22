/**
 * LE REGOLE DEGLI SCACCHI
 *
 * Richiesta del titolare, 4 dicembre 2026: «deve essere anche una sezione
 * con le regole».
 *
 * Il testo sta nella pagina (index.html, foglio «rulesSheet»): lo legge
 * chiunque, anche il Revisore, senza aprire il codice. Qui nascono i
 * disegni, piccole scacchiere con il pezzo, i punti dove puo' andare e gli
 * anelli dove puo' prendere, come sulla scacchiera vera.
 *
 * Il foglio si apre da tre posti: il menu («Per imparare»), il riquadro
 * dell'allenatore e la finestrella delle impostazioni.
 */

import { PIECE_SVGS } from '../data/pieces.js';
import { apriFoglio } from './fogli.js';

const COLONNE = 'abcdefgh';

/**
 * I disegni. Le case si contano come sulla scacchiera, ma su una griglia
 * piccola: colonne da «a», righe da 1 (in basso).
 */
export const SCHEMI = Object.freeze({
    re: {
        colonne: 5, righe: 5,
        pezzi: { c3: 'wK' },
        punti: ['b2', 'c2', 'd2', 'b3', 'd3', 'b4', 'c4', 'd4']
    },
    donna: {
        colonne: 5, righe: 5,
        pezzi: { c3: 'wQ' },
        punti: ['a1', 'b2', 'd4', 'e5', 'a5', 'b4', 'd2', 'e1', 'c1', 'c2', 'c4', 'c5', 'a3', 'b3', 'd3', 'e3']
    },
    torre: {
        colonne: 5, righe: 5,
        pezzi: { c3: 'wR' },
        punti: ['c1', 'c2', 'c4', 'c5', 'a3', 'b3', 'd3', 'e3']
    },
    alfiere: {
        colonne: 5, righe: 5,
        pezzi: { c3: 'wB' },
        punti: ['a1', 'b2', 'd4', 'e5', 'a5', 'b4', 'd2', 'e1']
    },
    cavallo: {
        colonne: 5, righe: 5,
        // I pedoni intorno: il cavallo li scavalca
        pezzi: { c3: 'wN', b3: 'wP', c2: 'wP', c4: 'wP', d3: 'wP' },
        punti: ['a2', 'a4', 'b1', 'b5', 'd1', 'd5', 'e2', 'e4']
    },
    pedone: {
        colonne: 5, righe: 5,
        pezzi: { c2: 'wP', b3: 'bN', d3: 'bP' },
        punti: ['c3', 'c4'],
        prese: ['b3', 'd3']
    },
    arroccoPrima: {
        colonne: 8, righe: 1,
        pezzi: { a1: 'wR', e1: 'wK', h1: 'wR' },
        punti: ['g1']
    },
    arroccoDopo: {
        colonne: 8, righe: 1,
        pezzi: { a1: 'wR', f1: 'wR', g1: 'wK' }
    },
    varco: {
        colonne: 5, righe: 3,
        // Il pedone nero e' appena arrivato accanto a quello bianco, di due case
        pezzi: { c2: 'wP', b2: 'bP' },
        punti: ['b3'],
        prese: ['b2']
    }
});

/**
 * Il disegno come HTML. Le case chiare e scure seguono la scacchiera
 * vera (a1 scura), cosi' i colori del tema valgono anche qui.
 *
 * @param {object} schema  una voce di SCHEMI
 * @returns {string}
 */
export function disegnaSchema(schema) {
    const { colonne, righe, pezzi = {}, punti = [], prese = [] } = schema;
    const case_ = [];
    for (let riga = righe; riga >= 1; riga--) {
        for (let c = 0; c < colonne; c++) {
            const nome = `${COLONNE[c]}${riga}`;
            const scura = (c + riga) % 2 === 1;
            const classi = ['zu-schema__casa', scura ? 'dark' : 'light'];
            if (punti.includes(nome)) classi.push('zu-schema__casa--punto');
            if (prese.includes(nome)) classi.push('zu-schema__casa--presa');
            const pezzo = pezzi[nome] ? (PIECE_SVGS[pezzi[nome]] || '') : '';
            case_.push(`<span class="${classi.join(' ')}">${pezzo}</span>`);
        }
    }
    return `<div class="zu-schema__griglia" style="--colonne:${colonne}">${case_.join('')}</div>`;
}

let disegnati = false;

/** I disegni nascono la prima volta che si apre il foglio: all'avvio non servono. */
function disegnaTutti() {
    if (disegnati) return;
    document.querySelectorAll('#rulesSheet [data-schema]').forEach((posto) => {
        const schema = SCHEMI[posto.dataset.schema];
        if (schema) posto.innerHTML = disegnaSchema(schema);
    });
    disegnati = true;
}

/**
 * La pagina «Impara» (22.12.2026): sei pezzi, se ne tocca uno e si vede come si muove.
 * Disegno e parole sono quelli del foglio delle regole, presi da li': scritti una volta sola.
 */
const PEZZO_DI = { re: 'wK', donna: 'wQ', torre: 'wR', alfiere: 'wB', cavallo: 'wN', pedone: 'wP' };

function mostraPezzo(nome) {
    const scheda = document.getElementById('pezzoScheda');
    const originale = document.querySelector(`#rulesSheet [data-schema="${nome}"]`);
    if (!scheda || !originale) return;
    const copia = originale.parentElement.cloneNode(true);
    copia.querySelector('[data-schema]').innerHTML = disegnaSchema(SCHEMI[nome]);
    scheda.replaceChildren(copia);
    document.querySelectorAll('#vistaMenu [data-pezzo]').forEach((tasto) => {
        tasto.setAttribute('aria-pressed', String(tasto.dataset.pezzo === nome));
    });
}

function setupPezzi() {
    document.querySelectorAll('#vistaMenu [data-pezzo]').forEach((tasto) => {
        tasto.innerHTML = PIECE_SVGS[PEZZO_DI[tasto.dataset.pezzo]] || '';
        tasto.addEventListener('click', () => mostraPezzo(tasto.dataset.pezzo));
    });
    // Si parte dal cavallo: e' quello che si dimentica piu' spesso
    mostraPezzo('cavallo');
}

/** Apre il foglio delle regole, dall'inizio. */
export function apriRegole() {
    disegnaTutti();
    apriFoglio('rulesSheet', { fuoco: 'rulesCloseBtn' });
    // Solo adesso: su un foglio ancora nascosto lo scorrimento non si azzera,
    // e il browser rimette quello di prima (revisione 4.12.2026)
    const foglio = document.querySelector('#rulesSheet .zu-foglio');
    if (foglio) foglio.scrollTop = 0;
}

export function setupRegole() {
    for (const id of ['rulesBtn', 'coachRulesBtn', 'rulesMenuBtn']) {
        const bottone = document.getElementById(id);
        if (bottone) bottone.addEventListener('click', apriRegole);
    }
    setupPezzi();
}

/**
 * LE DUE VEDUTE: IL MENU E LA PARTITA
 *
 * La pagina ha due vedute, scritte in <body data-vista>:
 *
 * - «menu»: quattro pagine e una barra in basso;
 * - «partita»: la scacchiera, i due giocatori, i comandi. In alto
 *   compare «Menu» per tornare alle scelte.
 *
 * LE QUATTRO PAGINE (22.12.2026). Il titolare, del menu di prima (cinque righe
 * uguali, una sotto l'altra): «e' troppo noioso e ti stanca». E ha chiesto una
 * barra in basso, con la luce che si sposta, e quattro tasti: la home; come vuoi
 * giocare; l'allenatore, con dentro le regole; chi ha fatto il gioco.
 * Quale si vede sta in <body data-pagina>. «computer» e «amico» sono dentro
 * Gioca, e hanno la freccia per tornare indietro.
 *
 * La scacchiera non si sposta: cambia cio' che le sta intorno. In 3D ogni pagina
 * ha la sua inquadratura (tre/avvio.js guarda data-pagina).
 */

import { state } from '../core/state.js';
import { readSavedMatch } from '../core/persistence.js';
import { showToast } from '../core/utils.js';
import { renderBoard } from './board.js';
import { togliSponsor } from './cartello.js';
import { traduci } from '../lingue/lingua.js';

const NOMI_MODO = {
    ai: 'Contro il computer',
    'world-challenger': 'Contro il computer',
    local: 'Sullo stesso telefono'
};

/**
 * Il testo della riga «Riprendi la partita», dalla partita salvata.
 * Funzione pura: la prova tests/menu.test.mjs.
 *
 * @param {object|null} snapshot  quello che legge readSavedMatch()
 * @returns {string|null}
 */
export function descriviSalvataggio(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return null;
    let modo = NOMI_MODO[snapshot.gameMode];
    if (!modo) return null;
    // Dal 4.12.2026 il salvataggio dice anche come si giocava
    if (snapshot.gameMode === 'ai' && snapshot.allenatore === true) modo = "Con l'allenatore";
    if (snapshot.gameMode === 'local' && snapshot.facciaAFaccia === true) modo = "Uno di fronte all'altro";
    const mosse = Array.isArray(snapshot.moves) ? snapshot.moves.length : 0;
    if (!mosse) return traduci(modo);
    // La mossa che si sta per giocare, contata come la contano i giocatori
    return traduci('{modo} · mossa {n}', { modo: traduci(modo), n: Math.floor(mosse / 2) + 1 });
}

export function vistaAttuale() {
    return document.body.dataset.vista;
}

/** Ogni pagina del menu, e il tasto della barra che le resta acceso. */
const TASTO = { home: 'home', gioca: 'gioca', computer: 'gioca', amico: 'gioca', impara: 'impara', info: 'info' };
const BARRA = ['home', 'gioca', 'impara', 'info'];

export function vaiAllaPartita() {
    // Il cartello della partita di prima non passa in questa
    togliSponsor();
    document.body.dataset.vista = 'partita';
    state.vista = 'partita';
    // Le scritte sotto la scacchiera dipendono dalla veduta: si ridisegnano
    renderBoard();
}

/** Torna alle scelte. La partita salvata (se c'e') diventa «Riprendi la partita». */
export function vaiAlMenu(pagina = 'home') {
    togliSponsor();
    document.body.dataset.vista = 'menu';
    state.vista = 'menu';
    mostraPagina(pagina, { fuoco: false });
    aggiornaRiprendi();
    renderBoard();
}

/** Mostra una pagina del menu: 'home', 'gioca', 'computer', 'amico', 'impara' o 'info'. */
export function mostraPagina(nome, { fuoco = true } = {}) {
    if (!TASTO[nome]) return;
    let scelta = null;
    document.querySelectorAll('#vistaMenu [data-pagina]').forEach((pagina) => {
        const questa = pagina.dataset.pagina === nome;
        pagina.hidden = !questa;
        if (questa) scelta = pagina;
    });
    if (!scelta) return;

    accendiTasto(nome);
    const menu = document.getElementById('vistaMenu');
    if (menu) menu.scrollTop = 0;

    if (fuoco) {
        const titolo = scelta.querySelector('h2');
        if (titolo) {
            titolo.setAttribute('tabindex', '-1');
            titolo.focus({ preventScroll: true });
        }
    }
}

/** Porta la luce della barra sul tasto di quella pagina, e dice da che parte entra la pagina. */
function accendiTasto(nome) {
    const { body } = document;
    const prima = BARRA.indexOf(TASTO[body.dataset.pagina]);
    const adesso = BARRA.indexOf(TASTO[nome]);
    // Dentro «Gioca» si va avanti in un dettaglio, e indietro quando se ne esce
    const verso = Math.sign(adesso - prima) || (nome === 'gioca' ? -1 : 1);
    body.dataset.pagina = nome;
    body.style.setProperty('--verso', String(verso));

    const barra = document.getElementById('barraMenu');
    if (!barra) return;
    barra.style.setProperty('--posto', String(adesso));
    barra.querySelectorAll('[data-vai]').forEach((tasto) => {
        if (tasto.dataset.vai === BARRA[adesso]) tasto.setAttribute('aria-current', 'page');
        else tasto.removeAttribute('aria-current');
    });
    // Mentre si sposta la luce si stringe e si riapre. Le due mosse identiche servono a farla ripartire ogni volta
    if (adesso !== prima) barra.dataset.mossa = barra.dataset.mossa === 'a' ? 'b' : 'a';
}

/** Nella home un tasto solo: si riprende la partita lasciata a meta', o se ne comincia una. */
export function aggiornaRiprendi() {
    const riprendi = document.getElementById('resumeBtn');
    const subito = document.getElementById('quickGameBtn');
    const info = document.getElementById('resumeInfo');
    const testo = descriviSalvataggio(readSavedMatch());
    if (riprendi) riprendi.classList.toggle('hidden', !testo);
    if (subito) subito.classList.toggle('hidden', Boolean(testo));
    if (info && testo) info.textContent = testo;
}

/**
 * Il pannello continua sotto? Lo si scrive in `data-sotto`, e il foglio di stile sfuma il fondo: sul telefono
 * la barra di scorrimento non si vede finche' non si scorre, e un taglio netto sembra la fine.
 */
function segnaIlSeguito(menu) {
    const segna = () => { menu.dataset.sotto = menu.scrollTop + menu.clientHeight < menu.scrollHeight - 8 ? '1' : ''; };
    menu.addEventListener('scroll', segna, { passive: true });
    if (!window.ResizeObserver) return;
    const occhio = new ResizeObserver(segna);
    for (const pezzo of [menu, ...menu.querySelectorAll('[data-pagina]')]) occhio.observe(pezzo);
}

/**
 * @param {object} azioni
 * @param {(livello: number, colore: string) => void} azioni.computer
 * @param {() => void} azioni.riprendi
 * @param {() => void} azioni.subito  «Gioca subito», dalla home
 */
export function setupSchermi({ computer, riprendi, subito }) {
    document.querySelectorAll('#barraMenu [data-vai]').forEach((tasto) => {
        tasto.addEventListener('click', () => mostraPagina(tasto.dataset.vai));
    });
    document.querySelectorAll('#vistaMenu [data-apri]').forEach((bottone) => {
        bottone.addEventListener('click', () => mostraPagina(bottone.dataset.apri));
    });
    document.querySelectorAll('#vistaMenu [data-torna]').forEach((bottone) => {
        bottone.addEventListener('click', () => mostraPagina('gioca'));
    });
    document.querySelectorAll('#vistaMenu [data-livello]').forEach((bottone) => {
        bottone.addEventListener('click', () => {
            const colore = document.querySelector('#vistaMenu input[name="aiColor"]:checked');
            computer(Number(bottone.dataset.livello), colore ? colore.value : 'w');
        });
    });

    const menu = document.getElementById('vistaMenu');
    if (menu) segnaIlSeguito(menu);

    const riprendiBtn = document.getElementById('resumeBtn');
    if (riprendiBtn) riprendiBtn.addEventListener('click', riprendi);
    const subitoBtn = document.getElementById('quickGameBtn');
    if (subitoBtn) subitoBtn.addEventListener('click', subito);

    /*
     * Nel menu la scacchiera e' ferma. Chi la tocca vuole giocare: si apre
     * «Come vuoi giocare?», e se e' gia' aperta gli si dice dov'e'.
     */
    const tavolo = document.querySelector('.zu-tavolo');
    if (tavolo) {
        tavolo.addEventListener('click', () => {
            if (vistaAttuale() !== 'menu') return;
            if (TASTO[document.body.dataset.pagina] !== 'gioca') {
                mostraPagina('gioca');
                return;
            }
            const largo = window.matchMedia && window.matchMedia('(min-width: 900px)').matches;
            showToast(largo ? 'Scegli a destra come vuoi giocare.' : 'Scegli qui sotto come vuoi giocare.');
        });
    }
}

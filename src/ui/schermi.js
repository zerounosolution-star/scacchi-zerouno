/**
 * LE DUE VEDUTE: IL MENU E LA PARTITA
 *
 * «Il menu del gioco non si capisce» (il titolare, 1.12.2026). Prima le
 * scelte stavano in tre linguette sotto la scacchiera: sul telefono non
 * si vedevano nemmeno, bisognava scorrere.
 *
 * Ora la pagina ha due vedute, scritte in <body data-vista>:
 *
 * - «menu»: la domanda «Come vuoi giocare?» e tre risposte grandi.
 *   Sul telefono e' un foglio che sale sopra la scacchiera; sul computer
 *   sta a destra. Dentro, due pagine di dettaglio (computer, amico) con
 *   la freccia per tornare indietro.
 * - «partita»: la scacchiera, i due giocatori, i comandi. In alto
 *   compare «Menu» per tornare alle scelte.
 *
 * La scacchiera non si sposta mai: cambia cio' che le sta intorno.
 */

import { state } from '../core/state.js';
import { readSavedMatch } from '../core/persistence.js';
import { showToast } from '../core/utils.js';
import { renderBoard } from './board.js';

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
    if (!mosse) return modo;
    // La mossa che si sta per giocare, contata come la contano i giocatori
    return `${modo} · mossa ${Math.floor(mosse / 2) + 1}`;
}

export function vistaAttuale() {
    return document.body.dataset.vista;
}

export function vaiAllaPartita() {
    document.body.dataset.vista = 'partita';
    state.vista = 'partita';
    // Le scritte sotto la scacchiera dipendono dalla veduta: si ridisegnano
    renderBoard();
}

/** Torna alle scelte. La partita salvata (se c'e') diventa «Riprendi la partita». */
export function vaiAlMenu(pagina = 'principale') {
    document.body.dataset.vista = 'menu';
    state.vista = 'menu';
    mostraPagina(pagina, { fuoco: false });
    aggiornaRiprendi();
    renderBoard();
}

/** Mostra una pagina del menu: 'principale', 'computer' o 'amico'. */
export function mostraPagina(nome, { fuoco = true } = {}) {
    let scelta = null;
    document.querySelectorAll('#vistaMenu [data-pagina]').forEach((pagina) => {
        const questa = pagina.dataset.pagina === nome;
        pagina.hidden = !questa;
        if (questa) scelta = pagina;
    });
    if (!scelta) return;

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

export function aggiornaRiprendi() {
    const bottone = document.getElementById('resumeBtn');
    const info = document.getElementById('resumeInfo');
    const testo = descriviSalvataggio(readSavedMatch());
    if (bottone) bottone.classList.toggle('hidden', !testo);
    if (info && testo) info.textContent = testo;
}

/**
 * @param {object} azioni
 * @param {(livello: number, colore: string) => void} azioni.computer
 * @param {() => void} azioni.riprendi
 */
export function setupSchermi({ computer, riprendi }) {
    document.querySelectorAll('#vistaMenu [data-apri]').forEach((bottone) => {
        bottone.addEventListener('click', () => mostraPagina(bottone.dataset.apri));
    });
    document.querySelectorAll('#vistaMenu [data-torna]').forEach((bottone) => {
        bottone.addEventListener('click', () => mostraPagina('principale'));
    });
    document.querySelectorAll('#vistaMenu [data-livello]').forEach((bottone) => {
        bottone.addEventListener('click', () => {
            const colore = document.querySelector('#vistaMenu input[name="aiColor"]:checked');
            computer(Number(bottone.dataset.livello), colore ? colore.value : 'w');
        });
    });

    const riprendiBtn = document.getElementById('resumeBtn');
    if (riprendiBtn) riprendiBtn.addEventListener('click', riprendi);

    /*
     * Nel menu la scacchiera e' ferma. Chi la tocca per giocare subito
     * trova la risposta dove sta: le scelte sono li' accanto.
     */
    const tavolo = document.getElementById('boardWrapper');
    if (tavolo) {
        tavolo.addEventListener('pointerdown', () => {
            if (vistaAttuale() !== 'menu') return;
            const largo = window.matchMedia && window.matchMedia('(min-width: 900px)').matches;
            showToast(largo ? 'Scegli a destra come vuoi giocare.' : 'Scegli qui sotto come vuoi giocare.');
        });
    }
}

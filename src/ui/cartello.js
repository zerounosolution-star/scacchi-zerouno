/**
 * IL CARTELLO DELLO SPONSOR, ALL'INIZIO DI OGNI PARTITA
 *
 * Richiesta del titolare, 25 dicembre 2026: «vorrei che ad ogni inizio
 * partita parta un banner della durata di 3 secondi che dice questa partita
 * e' sponsorizzata da, nome dell'azienda con il servizio, bottone sito web.
 * Dopo 3 secondi esce la possibilita' di eliminare il banner con una X in
 * alto a destra».
 *
 * Il cartello sta sulla scacchiera, fra i due schieramenti: i nomi, gli
 * orologi e i comandi restano in vista. Per tre secondi si legge e non si
 * muove. Poi nell'angolo, al posto del conto, c'e' la X. Lo toglie anche chi
 * tocca un pezzo per giocare, e il tasto Esc.
 *
 * Non fa perdere tempo a nessuno: gli orologi partono con la prima mossa, e
 * se comincia il computer aspetta che il cartello se ne vada. Online, se
 * l'altro muove mentre lo si sta leggendo, finiti i tre secondi va via da solo.
 *
 * Lo fanno comparire main.js (contro il computer e in due) e
 * online/firestore.js (quando i due sono al tavolo). Non c'e' per chi riprende
 * una partita, per chi rientra a meta' e per chi guarda.
 * Chi e' lo sponsor lo dice data/cartello.js.
 *
 * I nomi dei file, degli elementi e delle classi dicono «cartello» e non
 * «sponsor»: chi ha un blocca-pubblicita' si troverebbe il file fermato, e senza
 * un file il gioco non parte. Se il cartello viene nascosto lo stesso, si gioca.
 */

import { SPONSOR } from '../data/cartello.js';
import { lingua } from '../lingue/lingua.js';

const SECONDI = 3;

/** null se non c'e'; altrimenti { poi, libero, basta }. */
let aperto = null;
let orologio = 0;

const el = (id) => document.getElementById(id);

export const sponsorAperto = () => aperto !== null;

/**
 * Mostra il cartello. Se non c'e' uno sponsor si passa subito a quello che viene dopo.
 *
 * @param {object} [opzioni]
 * @param {() => void} [opzioni.poi]  cosa fare quando chi gioca l'ha tolto
 * @param {{ nome: string, servizio: string, servizioIn?: object, sito: string } | null} [opzioni.chi]
 */
export function mostraSponsor({ poi = null, chi = SPONSOR } = {}) {
    togliSponsor();
    const strato = el('cartello'), siGioca = () => { if (poi) poi(); };
    if (!chi || !strato) return siGioca();

    el('cartelloNome').textContent = chi.nome;
    el('cartelloServizio').textContent = (chi.servizioIn && chi.servizioIn[lingua()]) || chi.servizio;
    el('cartelloSito').href = chi.sito;
    el('cartelloConto').textContent = String(SECONDI);
    el('cartelloChiudi').hidden = true;

    aperto = { poi, libero: false, basta: false };
    strato.classList.remove('hidden');
    // Nascosto da un blocca-pubblicita': chi non lo vede non saprebbe che cosa aspettare
    if (!el('cartelloDentro').getClientRects().length) {
        togliSponsor();
        return siGioca();
    }
    // Con un foglio aperto sopra (il link per l'amico, le regole) la tastiera resta li'
    if (!document.querySelector('.zu-velo:not(.hidden)')) el('cartelloDentro').focus({ preventScroll: true });
    parti();
}

/** Il conto comincia quando si vede: chi ha invitato un amico di solito e' ancora dentro WhatsApp. */
function parti() {
    if (document.hidden) {
        document.addEventListener('visibilitychange', parti, { once: true });
        return;
    }
    el('cartello').dataset.conta = '1';
    conta(SECONDI);
}

function conta(restano) {
    if (restano > 0) {
        el('cartelloConto').textContent = String(restano);
        orologio = setTimeout(() => conta(restano - 1), 1000);
        return;
    }
    orologio = 0;
    aperto.libero = true;
    if (aperto.basta) {
        chiudiSponsor();
        return;
    }
    delete el('cartello').dataset.conta;
    const tasto = el('cartelloChiudi');
    tasto.hidden = false;
    // Chi usa la tastiera ce l'ha sotto le dita; chi intanto e' andato altrove ci resta
    const fuoco = document.activeElement;
    if (!fuoco || fuoco === document.body || fuoco === el('cartelloDentro')) tasto.focus({ preventScroll: true });
}

/**
 * Chi gioca vuole togliere il cartello.
 *
 * @returns {boolean} vero se si puo' giocare: il cartello non c'era, o se n'e' andato adesso
 */
export function chiudiSponsor() {
    if (!aperto) return true;
    if (!aperto.libero) return false;
    const { poi } = aperto;
    togliSponsor();
    if (poi) poi();
    return true;
}

/** Online l'altro ha mosso, e il tempo corre: il cartello se ne va appena i tre secondi sono passati. */
export function chiudiSponsorAppenaSiPuo() {
    if (aperto) aperto.basta = true;
    chiudiSponsor();
}

/** Via il cartello, e quello che doveva venire dopo non serve piu': si torna al menu, comincia un'altra partita, o questa e' finita. */
export function togliSponsor() {
    if (!aperto) return;
    aperto = null;
    clearTimeout(orologio);
    orologio = 0;
    document.removeEventListener('visibilitychange', parti);
    const strato = el('cartello');
    strato.classList.add('hidden');
    delete strato.dataset.conta;
}

export function setupSponsor() {
    const tasto = el('cartelloChiudi');
    if (tasto) tasto.addEventListener('click', chiudiSponsor);
    document.addEventListener('keydown', (evento) => {
        // Un foglio aperto sopra (le regole, «Lasci la partita?») si prende il suo Esc
        if (evento.key === 'Escape' && !evento.defaultPrevented) chiudiSponsor();
    });
}

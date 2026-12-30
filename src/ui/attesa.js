/**
 * IL RIQUADRO D'ATTESA SULLA SCACCHIERA
 *
 * Due modi, un riquadro solo (#matchmakingOverlay):
 *
 * - «invito»: si aspetta l'amico a cui si e' mandato il link. Una cosa
 *   sola da fare: mandarglielo. Il codice resta scritto per chi lo detta
 *   a voce.
 * - «cerca»: si aspetta una persona qualunque nel mondo. Si vede da quanto
 *   tempo si cerca; dopo trenta secondi senza nessuno compare la scelta
 *   onesta: giocare contro il computer, o aspettare ancora.
 *
 * Qui si disegna e basta: chi apre e chiude le stanze e' online/firestore.js.
 */

import { preparaInvito } from './condividi.js';
import { traduci } from '../lingue/lingua.js';

/** Dopo quanto senza avversario si propone il computer. */
export const ATTESA_PRIMA_DI_PROPORRE_MS = 30 * 1000;

const TESTO_RICERCA = 'Cerco nel mondo qualcuno che vuole giocare adesso.';
const TESTO_NESSUNO = 'Per ora non c\'è nessuno libero. Puoi giocare contro il computer, oppure aspettare ancora.';

let orologio = null;
let inizio = 0;
let scadenza = 0;

const el = (id) => document.getElementById(id);

function mostra(modo, { titolo, testo, annulla }) {
    const riquadro = el('matchmakingOverlay');
    if (!riquadro) return;
    riquadro.dataset.modo = modo;
    el('attesaTitolo').textContent = traduci(titolo);
    el('matchmakingSubtext').textContent = traduci(testo);
    el('cancelMatchmakingBtn').textContent = traduci(annulla);
    el('attesaScaduta').classList.add('hidden');
    delete riquadro.dataset.scaduta;
    riquadro.classList.remove('hidden');
    // Sotto la scacchiera i comandi spariscono e il titolo dice cosa succede
    document.body.dataset.attesa = modo;
    const intestazione = el('gameStatusHeadline');
    if (intestazione) intestazione.textContent = traduci(modo === 'invito' ? 'In attesa del tuo amico' : 'Cerco un avversario');
}

function fermaOrologio() {
    if (orologio) clearInterval(orologio);
    orologio = null;
}

function aggiornaTempo() {
    const secondi = Math.floor((Date.now() - inizio) / 1000);
    const tempo = el('attesaTempo');
    if (tempo) tempo.textContent = `${Math.floor(secondi / 60)}:${String(secondi % 60).padStart(2, '0')}`;

    const scaduta = el('attesaScaduta');
    if (scaduta && scaduta.classList.contains('hidden') && Date.now() >= scadenza) {
        scaduta.classList.remove('hidden');
        el('matchmakingOverlay').dataset.scaduta = '1';
        el('matchmakingSubtext').textContent = traduci(TESTO_NESSUNO);
    }
}

/** L'attesa dell'amico invitato, per la stanza col codice dato. */
export function mostraInvito(code) {
    fermaOrologio();
    el('waitingRoomCodeDisplay').textContent = code;
    preparaInvito(code);
    mostra('invito', {
        titolo: 'Invita il tuo amico',
        testo: 'Mandagli il link: lo apre ed è subito in partita con te.',
        annulla: 'Annulla invito'
    });
}

/** La ricerca di una persona nel mondo. */
export function mostraRicerca() {
    mostra('cerca', {
        titolo: 'Cerco un avversario',
        testo: TESTO_RICERCA,
        annulla: 'Smetti di cercare'
    });
    inizio = Date.now();
    scadenza = inizio + ATTESA_PRIMA_DI_PROPORRE_MS;
    fermaOrologio();
    aggiornaTempo();
    orologio = setInterval(aggiornaTempo, 1000);
}

/** «Continua a cercare»: altri trenta secondi prima di riproporre il computer. */
export function continuaRicerca() {
    el('attesaScaduta').classList.add('hidden');
    delete el('matchmakingOverlay').dataset.scaduta;
    el('matchmakingSubtext').textContent = traduci(TESTO_RICERCA);
    scadenza = Date.now() + ATTESA_PRIMA_DI_PROPORRE_MS;
}

export function nascondiAttesa() {
    fermaOrologio();
    const riquadro = el('matchmakingOverlay');
    if (riquadro) riquadro.classList.add('hidden');
    delete document.body.dataset.attesa;
}

export function attesaVisibile() {
    const riquadro = el('matchmakingOverlay');
    return Boolean(riquadro && !riquadro.classList.contains('hidden'));
}

/** In che modo e' il riquadro: 'invito' o 'cerca' (o null se e' chiuso). */
export function modoAttesa() {
    return attesaVisibile() ? el('matchmakingOverlay').dataset.modo : null;
}

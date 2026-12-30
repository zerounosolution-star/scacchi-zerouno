/**
 * UTILITA' CONDIVISE
 *
 * Notifiche a comparsa, copia negli appunti, nome del giocatore e
 * controllo su chi puo' muovere in questo momento.
 */

import { chess, state } from './state.js';
import { nomeOffensivo } from '../online/nomi.js';
import { traduci } from '../lingue/lingua.js';

/**
 * Notifica a comparsa.
 *
 * Il messaggio e' SEMPRE testo, mai HTML: dentro ci finiscono il nome
 * dell'avversario e il codice letto dal link d'invito, cioe' parole
 * scritte da altri. Scritto come HTML, un nome fatto apposta
 * eseguirebbe codice nella pagina di chi lo legge.
 *
 * Una frase fissa si passa in italiano: la traduce qui. Una con dentro un
 * nome o un codice arriva gia' composta con traduci().
 *
 * @param {string} message
 * @param {'info'|'gold'|'errore'} [type]
 */
export function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'zu-toast';
    toast.dataset.tone = type;

    const dot = document.createElement('span');
    dot.className = 'zu-toast-dot';
    const text = document.createElement('span');
    text.textContent = traduci(String(message));
    toast.append(dot, text);

    container.appendChild(toast);
    // Uno lungo resta di piu', il tempo di leggerlo con calma. Non copre niente: i tocchi gli passano attraverso
    const resta = Math.max(3200, text.textContent.length * 75);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(6px)';
        setTimeout(() => toast.remove(), 300);
    }, resta);
}

/**
 * Copia un testo negli appunti e dice la verita' su com'e' andata.
 *
 * Fino al 9.12.2026 la copia diceva sempre «copiato», anche quando non
 * riusciva: execCommand non lancia errori, risponde false. Nel banco con
 * Chrome succedeva, e chi poi incollava l'invito in un'altra app non trovava
 * niente (il titolare: «uno che usa altre app non riesce invitare»).
 *
 * Prima la strada di oggi (navigator.clipboard: serve https e un tocco),
 * poi quella vecchia, che vale ancora in molti browser dentro le app.
 *
 * @param {string} text
 * @returns {Promise<boolean>} true solo se il testo e' davvero negli appunti
 */
export async function copiaTesto(text) {
    const testo = String(text ?? '');
    const appunti = typeof navigator !== 'undefined' ? navigator.clipboard : null;
    if (appunti && typeof appunti.writeText === 'function' && globalThis.isSecureContext !== false) {
        try {
            await appunti.writeText(testo);
            return true;
        } catch (err) {
            // Permesso negato o strada spenta: si prova quella vecchia
        }
    }
    const area = document.createElement('textarea');
    area.value = testo;
    area.setAttribute('readonly', '');
    // Dentro lo schermo e a 16 px: fuori schermo l'iPhone non seleziona,
    // sotto i 16 px ingrandisce la pagina
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '0';
    area.style.fontSize = '16px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    let copiato = false;
    try {
        area.focus();
        area.select();
        area.setSelectionRange(0, testo.length);
        copiato = document.execCommand('copy') === true;
    } catch (err) {
        copiato = false;
    }
    document.body.removeChild(area);
    return copiato;
}

/**
 * Copia e lo dice con una notifica: quella di conferma solo se e' vero.
 *
 * @param {string} text
 * @param {string} [confirmMessage]  se la copia e' riuscita
 * @param {string} [failMessage]     se non e' riuscita
 * @returns {Promise<boolean>}
 */
export async function copyTextToClipboard(text, confirmMessage = "Copiato negli appunti", failMessage = "Impossibile copiare automaticamente") {
    const copiato = await copiaTesto(text);
    if (copiato) showToast(confirmMessage, 'gold');
    else showToast(failMessage, 'errore');
    return copiato;
}

/** Chiave del nome scelto, ricordato tra una visita e l'altra. */
const NICKNAME_KEY = 'zerouno_nome_giocatore';

/**
 * Il nome che parte verso l'avversario. Un nome offensivo (online/nomi.js)
 * non parte mai: si passa al ripiego successivo, fino al nome automatico.
 */
export function getPlayerNickname() {
    const input = document.getElementById('playerNicknameInput');
    const val = input ? input.value.trim() : '';
    if (val && !nomeOffensivo(val)) return val;
    try {
        const saved = localStorage.getItem(NICKNAME_KEY);
        if (saved && !nomeOffensivo(saved)) return saved;
    } catch (err) {
        // Senza memoria locale si va avanti coi ripieghi qui sotto
    }
    if (state.currentUser && state.currentUser.uid) {
        return `Giocatore_${state.currentUser.uid.substring(0, 4).toUpperCase()}`;
    }
    return 'Scacchista_01';
}

/** Il nome salvato, o stringa vuota (anche se quello salvato e' offensivo). */
export function getStoredNickname() {
    try {
        const saved = localStorage.getItem(NICKNAME_KEY) || '';
        return nomeOffensivo(saved) ? '' : saved;
    } catch (err) {
        return '';
    }
}

/** Ricorda il nome scelto; vuoto = torna al nome automatico. */
export function savePlayerNickname(name) {
    const pulito = (name || '').trim();
    try {
        if (pulito) localStorage.setItem(NICKNAME_KEY, pulito);
        else localStorage.removeItem(NICKNAME_KEY);
    } catch (err) {
        // Senza memoria locale il nome vale solo per questa visita
    }
}

export function canHumanControlCurrentTurn() {
    if (state.matchEnded) return false;
    // Nel menu la scacchiera e' ferma: prima si sceglie come giocare
    if (state.vista === 'menu') return false;
    // Chi guarda una partita altrui non muove i pezzi di nessuno
    if (state.gameMode === 'online' && state.spectator) return false;
    const currentTurn = chess.turn();
    if (state.gameMode === 'local') return true;
    return currentTurn === state.playerColor;
}

/**
 * CONDIVIDERE IL GIOCO E LE PARTITE
 *
 * «Non riescono a condividere il gioco con altri» (il titolare, 1.12.2026).
 * Prima l'unica strada era nascosta in una linguetta sotto la scacchiera.
 * Ora ci sono due porte, tutte e due in vista:
 *
 * - «Condividi», in alto in ogni schermata: un foglio che propone per
 *   prima cosa una partita con un amico, e sotto l'indirizzo del gioco
 *   da mandare su WhatsApp o da copiare;
 * - il riquadro dell'invito sulla scacchiera, quando si e' aperta una
 *   stanza: «Invia su WhatsApp» in verde, e accanto «Altre app» sul
 *   telefono o «Copia il link» sul computer.
 *
 * WhatsApp prima di tutto: e' dove le persone si scrivono, in Ticino come
 * altrove. Il link wa.me apre WhatsApp con il messaggio gia' scritto.
 */

import { SITE_URL } from '../config/app.config.js';
import { copyTextToClipboard } from '../core/utils.js';
import { apriFoglio, chiudiFoglio } from './fogli.js';
import { inviteLink, inviteMessage, INVITE_TEXT, gameShareMessage, GAME_SHARE_TEXT, whatsappLink } from '../online/invite.js';

/** Vero dove c'e' il foglio di condivisione del telefono. */
export function puoCondividere() {
    return typeof navigator.share === 'function'
        && Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}

/**
 * Condivide con il foglio del telefono; dove non c'e', copia.
 * @returns {Promise<'condiviso'|'annullato'|'copiato'>}
 */
async function condividi(dati, testoDaCopiare, conferma) {
    if (puoCondividere()) {
        try {
            await navigator.share(dati);
            return 'condiviso';
        } catch (err) {
            // Chi chiude il foglio senza mandare non vuole altro
            if (err && err.name === 'AbortError') return 'annullato';
            // Qualsiasi altro intoppo: si ripiega sugli appunti
        }
    }
    copyTextToClipboard(testoDaCopiare, conferma);
    return 'copiato';
}

/** Prepara il riquadro dell'invito per la stanza col codice dato. */
export function preparaInvito(code) {
    const link = inviteLink(SITE_URL, code);
    const wa = document.getElementById('inviteWhatsappLink');
    const altro = document.getElementById('shareInviteBtn');
    if (wa && link) wa.href = whatsappLink(inviteMessage(link));
    if (altro) altro.textContent = puoCondividere() ? 'Altre app' : 'Copia il link';
    return link;
}

/** Il foglio «Condividi»: prima una partita con un amico, poi l'indirizzo del gioco. */
export function apriCondividi() {
    const wa = document.getElementById('shareWhatsappLink');
    const nativo = document.getElementById('shareNativeBtn');
    const testo = document.getElementById('shareLinkText');
    if (wa) wa.href = whatsappLink(gameShareMessage(SITE_URL));
    if (testo) testo.textContent = SITE_URL;
    if (nativo) nativo.classList.toggle('hidden', !puoCondividere());
    apriFoglio('shareSheet', { fuoco: 'shareInviteMatchBtn' });
}

/**
 * @param {object} azioni
 * @param {() => void} azioni.invitaPartita    apre una stanza privata e mostra l'invito
 * @param {() => void} azioni.dopoAverMandato  chi ha appena mandato l'invito
 */
export function setupCondividi({ invitaPartita, dopoAverMandato }) {
    const su = (id, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', fn);
    };

    su('shareAppBtn', apriCondividi);
    su('shareInviteMatchBtn', () => {
        chiudiFoglio('shareSheet');
        invitaPartita();
    });
    su('shareCopyBtn', () => copyTextToClipboard(gameShareMessage(SITE_URL), 'Link copiato: incollalo dove vuoi'));
    su('shareNativeBtn', async () => {
        try {
            await navigator.share({ title: 'Scacchi ZeroUno', text: GAME_SHARE_TEXT, url: SITE_URL });
        } catch (err) {
            // Chiuso senza mandare: va bene cosi'
        }
    });

    // L'invito a una partita, nel riquadro sulla scacchiera
    const codice = () => document.getElementById('waitingRoomCodeDisplay').textContent;
    su('inviteWhatsappLink', () => setTimeout(dopoAverMandato, 600));
    su('shareInviteBtn', async () => {
        const link = inviteLink(SITE_URL, codice());
        if (!link) return;
        const esito = await condividi(
            { title: 'Scacchi ZeroUno', text: INVITE_TEXT, url: link },
            inviteMessage(link),
            'Invito copiato: incollalo al tuo amico'
        );
        if (esito !== 'annullato') dopoAverMandato();
    });
}

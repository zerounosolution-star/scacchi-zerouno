/**
 * L'INVITO A UN AMICO
 *
 * Giocare a distanza con una persona che si conosce passa da un link:
 * chi lo apre entra nella stanza senza scrivere niente. Qui si costruiscono
 * il link e la frase che lo accompagna. Niente pagina e niente rete: si
 * prova fuori dal browser (tests/indue.test.mjs).
 */

import { isValidRoomCode } from './lobby.js';
import { traduci } from '../lingue/lingua.js';

/** La frase che accompagna il link: la stessa per chi condivide e per chi copia. Parte nella lingua di chi invita. */
export const INVITE_TEXT = 'Ti sfido a scacchi! Apri questo link ed entri subito nella mia stanza:';

/**
 * Il link che porta l'amico dentro la stanza.
 *
 * @param {string} siteUrl  indirizzo del gioco, con la barra finale
 * @param {string} code     codice della stanza
 * @returns {string|null} null se il codice non ha la forma di un codice
 *                        stanza: meglio nessun link che un link rotto.
 */
export function inviteLink(siteUrl, code) {
    const pulito = String(code || '').trim().toUpperCase();
    if (!isValidRoomCode(pulito)) return null;
    return `${siteUrl}?stanza=${pulito}`;
}

/** L'invito intero, pronto da incollare in un messaggio. */
export function inviteMessage(link) {
    return `${traduci(INVITE_TEXT)} ${link}`;
}

/* ------------------------------------------------------------------ */
/* Far conoscere il gioco, e WhatsApp                                   */
/* ------------------------------------------------------------------ */

/** La frase per far conoscere il gioco, senza una partita da aprire. */
export const GAME_SHARE_TEXT = 'Gioca a scacchi con me su Scacchi ZeroUno: è gratis e non serve registrarsi.';

/** Il messaggio per far conoscere il gioco: la frase piu' l'indirizzo. */
export function gameShareMessage(siteUrl) {
    return `${traduci(GAME_SHARE_TEXT)} ${siteUrl}`;
}

/**
 * Il link che apre WhatsApp con il messaggio gia' scritto: chi lo tocca
 * sceglie solo a chi mandarlo. Funziona dal telefono e da WhatsApp Web.
 */
export function whatsappLink(testo) {
    return `https://wa.me/?text=${encodeURIComponent(String(testo ?? ''))}`;
}

/* ------------------------------------------------------------------ */
/* Le altre app, una per una                                            */
/* ------------------------------------------------------------------ */
/*
 * Per chi non ha il foglio di condivisione del telefono, o ne ha uno che non
 * e' il suo: certe app, e il computer. Prima restava solo WhatsApp, piu' un
 * «Copia il link» che diceva «copiato» anche quando non copiava (il titolare,
 * 9.12.2026: «uno che usa altre app non riesce invitare»).
 */

/** L'oggetto dell'email d'invito. */
export const INVITE_SUBJECT = 'Ti sfido a scacchi';

/**
 * Telegram mette il link sopra e la frase sotto: i due punti finali
 * dell'invito, li', resterebbero appesi, e diventano un punto.
 */
export function telegramLink(link, testo = traduci(INVITE_TEXT)) {
    // In francese prima dei due punti c'e' uno spazio
    const frase = String(testo ?? '').replace(/\s*:\s*$/, '.');
    return `https://t.me/share/url?url=${encodeURIComponent(String(link ?? ''))}&text=${encodeURIComponent(frase)}`;
}

/** L'SMS col messaggio gia' scritto: «sms:?&body=» lo capiscono iPhone e Android. */
export function smsLink(testo) {
    return `sms:?&body=${encodeURIComponent(String(testo ?? ''))}`;
}

/** L'email con oggetto e messaggio gia' scritti. */
export function emailLink(oggetto, testo) {
    return `mailto:?subject=${encodeURIComponent(String(oggetto ?? ''))}&body=${encodeURIComponent(String(testo ?? ''))}`;
}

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
 *   stanza: «Invia su WhatsApp» in verde, e sotto le altre app.
 *
 * WhatsApp prima di tutto: e' dove le persone si scrivono, in Ticino come
 * altrove. Il link wa.me apre WhatsApp con il messaggio gia' scritto.
 *
 * Ma non solo WhatsApp (il titolare, 9.12.2026: «uno che usa altre app
 * non riesce invitare»). Sul telefono, dove c'e' il suo foglio di
 * condivisione, «Altre app» lo apre e dentro ci sono tutte. Dove non c'e',
 * o non e' il suo (certe app, Facebook e Instagram su Android, il computer),
 * l'invito mostra le strade una per una: copia il link, Telegram, SMS (solo
 * sul telefono) ed email. E se la copia non riesce lo dice, e mostra il
 * link da copiare a mano.
 */

import { SITE_URL } from '../config/app.config.js';
import { copyTextToClipboard } from '../core/utils.js';
import { apriFoglio, chiudiFoglio } from './fogli.js';
import {
    inviteLink, inviteMessage, INVITE_TEXT, INVITE_SUBJECT, gameShareMessage, GAME_SHARE_TEXT,
    whatsappLink, telegramLink, smsLink, emailLink
} from '../online/invite.js';
import { traduci } from '../lingue/lingua.js';

/** Vero dove si tocca lo schermo col dito: l'SMS ha senso solo li'. */
function conIlDito() {
    return Boolean(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}

/**
 * Vero dentro Facebook, Instagram e Messenger su Android. Li' Meta usa un
 * browser suo, e il foglio di condivisione, quando c'e', puo' essere il suo:
 * «integrate that API with the native Facebook sharing experience» (Meta,
 * documento per l'autorita' britannica CMA, 2.8.2024). Chi vuole Telegram o
 * un SMS non lo troverebbe. Su iPhone il foglio e' quello di iOS, e resta.
 */
function dentroMetaAndroid() {
    const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
    return /android/i.test(ua) && /FBAN|FBAV|FB_IAB|Instagram/i.test(ua);
}

/** Vero dove il telefono ha un foglio di condivisione, suo o dell'app. */
function haUnFoglio() {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function' && conIlDito();
}

/** Vero dove il foglio di condivisione e' quello del telefono, con tutte le app. */
export function puoCondividere() {
    return haUnFoglio() && !dentroMetaAndroid();
}

/** Il tasto per copiare sul computer: ⌘C sul Mac, Ctrl+C sugli altri. */
function tastoCopia() {
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    const piattaforma = String((nav.userAgentData && nav.userAgentData.platform) || nav.platform || '');
    return /mac/i.test(piattaforma) ? '⌘C' : 'Ctrl+C';
}

/**
 * Quando la copia non riesce: il link resta in vista, selezionato.
 * Sul computer si dice il tasto (Revisore Social, 9.12.2026: «copialo tu»
 * suonava come «arrangiati», e non tutti sanno come si copia).
 */
function copiaAMano() {
    return conIlDito()
        ? 'Copia non riuscita: tieni premuto il link e scegli «Copia»'
        : traduci('Copia non riuscita: il link è già selezionato, premi {tasto} per copiarlo', { tasto: tastoCopia() });
}

/**
 * Condivide con il foglio del telefono; dove non c'e', copia.
 * @returns {Promise<'condiviso'|'annullato'|'copiato'|'non copiato'>}
 */
async function condividi(dati, testoDaCopiare, conferma) {
    if (puoCondividere()) {
        try {
            await navigator.share(dati);
            return 'condiviso';
        } catch (err) {
            // Chi chiude il foglio senza mandare non vuole altro. E un secondo
            // tocco mentre il foglio si apre (InvalidStateError) non e' un
            // guasto: ci pensa il primo
            if (err && (err.name === 'AbortError' || err.name === 'InvalidStateError')) return 'annullato';
            // Qualsiasi altro intoppo: si ripiega sugli appunti
        }
    }
    const copiato = await copyTextToClipboard(testoDaCopiare, conferma, copiaAMano());
    return copiato ? 'copiato' : 'non copiato';
}

/** Seleziona tutto il testo di un elemento: l'indirizzo da copiare a mano. */
function selezionaTesto(el) {
    if (!el || typeof window === 'undefined' || !window.getSelection) return;
    const scelta = window.getSelection();
    const pezzo = document.createRange();
    pezzo.selectNodeContents(el);
    scelta.removeAllRanges();
    scelta.addRange(pezzo);
}

/** Come si copia a mano, scritto attaccato alla casella del link. */
function istruzioneAMano() {
    return traduci(conIlDito()
        ? 'Tieni premuto qui sotto e scegli «Copia»'
        : 'Il link qui sotto è selezionato: premi {tasto}', { tasto: tastoCopia() });
}

/**
 * Il link dell'invito in chiaro, intero e gia' selezionato. Non e' un campo
 * di testo: li' un tocco lungo prende una parola sola, e chi sceglie «Copia»
 * manda all'amico un pezzo di link. Qui la casella prende tutto.
 * L'istruzione sta sopra la casella e resta li': l'avviso in fondo allo
 * schermo dura tre secondi. Prende il posto del sottotitolo (data-copia).
 */
function mostraCampoLink(link) {
    const campo = document.getElementById('inviteLinkField');
    if (!campo || !link) return;
    const aiuto = document.getElementById('inviteLinkAiuto');
    if (aiuto) {
        aiuto.textContent = istruzioneAMano();
        aiuto.classList.remove('hidden');
    }
    const riquadro = document.getElementById('matchmakingOverlay');
    if (riquadro) riquadro.dataset.copia = 'a-mano';
    campo.textContent = link;
    campo.classList.remove('hidden');
    campo.focus();
    selezionaTesto(campo);
}

function nascondiCampoLink() {
    const riquadro = document.getElementById('matchmakingOverlay');
    if (riquadro) delete riquadro.dataset.copia;
    for (const id of ['inviteLinkAiuto', 'inviteLinkField']) {
        const el = document.getElementById(id);
        if (!el) continue;
        el.textContent = '';
        el.classList.add('hidden');
    }
}

/**
 * Dopo un tocco che apre un'altra app (Telegram, SMS, email) il passo dopo
 * arriva solo se l'altra app si e' aperta davvero: la pagina va in secondo
 * piano o perde il fuoco. Dentro certe app il tocco non fa niente, e il
 * foglio del sostegno coprirebbe un invito mai mandato.
 *
 * Un'uscita che finisce subito non conta: senza un programma di posta, Chrome
 * apre una scheda vuota e la richiude in pochi millesimi (misurato il
 * 10.12.2026). Si guarda l'orologio e non il timer, perche' il telefono ferma
 * i timer mentre si e' nell'altra app.
 */
function seSiApreUnAltraApp(fn) {
    let uscita = 0;
    let dopo = 0;
    const guarda = (e) => {
        const fuori = e.type === 'blur' || (e.type === 'visibilitychange' && document.visibilityState === 'hidden');
        if (fuori && !dopo) {
            uscita = Date.now();
            dopo = setTimeout(fn, 600);
        } else if (!fuori && dopo && Date.now() - uscita < 300) {
            clearTimeout(dopo);
            dopo = 0;
        }
    };
    const ascolti = [[document, 'visibilitychange'], [window, 'blur'], [window, 'focus']];
    const basta = () => { for (const [chi, cosa] of ascolti) chi.removeEventListener(cosa, guarda); };
    for (const [chi, cosa] of ascolti) chi.addEventListener(cosa, guarda);
    setTimeout(basta, 5000);
}

/** Prepara il riquadro dell'invito per la stanza col codice dato. */
export function preparaInvito(code) {
    const link = inviteLink(SITE_URL, code);
    const messaggio = link ? inviteMessage(link) : '';
    const metti = (id, href) => {
        const el = document.getElementById(id);
        if (el && link) el.href = href;
    };
    metti('inviteWhatsappLink', whatsappLink(messaggio));
    metti('inviteTelegramLink', telegramLink(link));
    metti('inviteSmsLink', smsLink(messaggio));
    metti('inviteEmailLink', emailLink(traduci(INVITE_SUBJECT), messaggio));

    // Col foglio del telefono basta «Altre app»; senza, le strade una per una
    const foglio = puoCondividere();
    const altre = document.getElementById('shareInviteBtn');
    const strade = document.getElementById('inviteAltreStrade');
    const sms = document.getElementById('inviteSmsLink');
    const email = document.getElementById('inviteEmailLink');
    if (altre) altre.classList.toggle('hidden', !foglio);
    if (strade) strade.classList.toggle('hidden', foglio);
    if (sms) sms.classList.toggle('hidden', !conIlDito());
    // Sul computer la posta puo' essere una pagina (Gmail in Chrome): in
    // questa scheda prenderebbe il posto della partita, e l'amico entrerebbe
    // in una stanza dove non lo aspetta piu' nessuno. Sul telefono si apre l'app
    if (email) email.target = conIlDito() ? '' : '_blank';
    nascondiCampoLink();
    return link;
}

/** Il foglio «Condividi»: prima una partita con un amico, poi l'indirizzo del gioco. */
export function apriCondividi() {
    const wa = document.getElementById('shareWhatsappLink');
    const nativo = document.getElementById('shareNativeBtn');
    const testo = document.getElementById('shareLinkText');
    if (wa) wa.href = whatsappLink(gameShareMessage(SITE_URL));
    if (testo) testo.textContent = SITE_URL;
    // Qui il bottone si aggiunge e non toglie niente: basta che un foglio ci sia
    if (nativo) nativo.classList.toggle('hidden', !haUnFoglio());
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
    su('shareCopyBtn', async () => {
        const copiato = await copyTextToClipboard(gameShareMessage(SITE_URL), 'Link copiato: incollalo dove vuoi', copiaAMano());
        if (!copiato) selezionaTesto(document.getElementById('shareLinkText'));
    });
    su('shareNativeBtn', async () => {
        try {
            await navigator.share({ title: 'Scacchi ZeroUno', text: traduci(GAME_SHARE_TEXT), url: SITE_URL });
        } catch (err) {
            // Chiuso senza mandare: va bene cosi'
        }
    });

    // L'invito a una partita, nel riquadro sulla scacchiera
    const codice = () => document.getElementById('waitingRoomCodeDisplay').textContent;
    // WhatsApp apre la sua app: chi torna ha mandato
    su('inviteWhatsappLink', () => setTimeout(dopoAverMandato, 600));
    for (const id of ['inviteTelegramLink', 'inviteSmsLink', 'inviteEmailLink']) {
        su(id, () => seSiApreUnAltraApp(dopoAverMandato));
    }
    su('shareInviteBtn', async () => {
        const link = inviteLink(SITE_URL, codice());
        if (!link) return;
        const esito = await condividi(
            { title: 'Scacchi ZeroUno', text: traduci(INVITE_TEXT), url: link },
            inviteMessage(link),
            'Invito copiato: incollalo al tuo amico'
        );
        // Il foglio del telefono non va: si offrono anche le altre strade
        if (esito === 'copiato' || esito === 'non copiato') {
            const strade = document.getElementById('inviteAltreStrade');
            if (strade) strade.classList.remove('hidden');
        }
        if (esito === 'non copiato') mostraCampoLink(link);
        else if (esito !== 'annullato') {
            nascondiCampoLink();
            dopoAverMandato();
        }
    });
    su('inviteCopyBtn', async () => {
        const link = inviteLink(SITE_URL, codice());
        if (!link) return;
        const copiato = await copyTextToClipboard(inviteMessage(link), 'Invito copiato: incollalo al tuo amico', copiaAMano());
        if (!copiato) {
            mostraCampoLink(link);
            return;
        }
        // Riuscita al secondo tentativo: la copia a mano non serve piu'
        nascondiCampoLink();
        dopoAverMandato();
    });
}

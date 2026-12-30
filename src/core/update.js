/**
 * AVVISO DI NUOVA VERSIONE
 *
 * Il service worker rende il gioco usabile senza rete, ma ha un
 * rovescio: chi tiene il sito aperto continua a girare con i moduli
 * vecchi anche dopo una pubblicazione, e se ne accorge solo da
 * comportamenti strani. Qui, quando un service worker nuovo prende il
 * controllo della pagina, si fanno due cose diverse.
 *
 * - Chi sta giocando, o ha qualcosa di aperto, vede una fascia
 *   discreta: «Nuova versione disponibile - Ricarica». Una partita in
 *   corso non si butta via per un aggiornamento: la scelta resta a lui.
 *
 * - Chi e' fermo nella pagina di casa non deve toccare niente
 *   (23.12.2026): il gioco si ricarica da solo. Lo stesso quando chi
 *   giocava torna al menu. Prima serviva «Ricarica», e chi non la
 *   toccava restava alla versione di prima fino alla visita dopo.
 */

import { state } from './state.js';
import { traduci } from '../lingue/lingua.js';

/** Fermo da cosi' tanto, il gioco si puo' ricaricare: chi sta per toccare un tasto non se lo vede sparire. */
const FERMO_DA = 2_500;
/** Dopo una partita con una persona si aspetta di piu': l'abbandono puo' essere ancora in viaggio. */
const FERMO_DOPO_ONLINE = 20_000;
/**
 * Da solo, una volta ogni dieci minuti. Subito dopo una pubblicazione i server possono dare un po' la
 * versione nuova e un po' quella di prima: senza questo limite la pagina girerebbe in tondo.
 */
const UNA_VOLTA_OGNI = 10 * 60 * 1000;
const RICORDO = 'scacchi-zerouno:ricaricato-da-solo';

/** Vero se la pagina era gia' controllata da un service worker. */
let eraControllata = false;

/*
 * Com'era la pagina APPENA aperta. Alla primissima visita non c'e' un
 * service worker: quello che si installa e' il primo, non una versione
 * nuova. Fino al 1.12.2026 la fascia compariva lo stesso, a chi entrava
 * per la prima volta: «Nuova versione disponibile», a qualcuno che non
 * aveva mai visto quella vecchia.
 */
const controllataAllApertura = 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);

/*
 * L'ascolto parte QUI, all'importazione del modulo, non dentro la
 * registrazione: il service worker nuovo puo' prendere il controllo
 * prima di window.onload, e un ascoltatore attaccato tardi perde
 * l'evento. E' gia' successo.
 */
if ('serviceWorker' in navigator) {
    eraControllata = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (eraControllata) versioneNuova();
        eraControllata = true;
    });
}

/** Quando la persona ha toccato lo schermo o la tastiera l'ultima volta. */
let ultimoTocco = 0;
let aspetta = null;

/**
 * Nella pagina di casa, senza niente aperto sopra e senza una partita: ricaricare non toglie niente a
 * nessuno. Chi ha toccato «Entra in partita» sta ancora qui mentre la rete risponde, e il codice
 * dell'invito non e' piu' nell'indirizzo: ricaricando lo perderebbe. Un avviso si lascia leggere.
 */
function aCasa() {
    const { vista, pagina } = document.body.dataset;
    return vista === 'menu' && pagina === 'home' && !state.currentMatchId && !state.staEntrando
        && !document.querySelector('.zu-velo:not(.hidden), .zu-pop:not(.hidden), .zu-attesa:not(.hidden), .zu-toast')
        && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName);
}

function fermo() {
    return Date.now() - ultimoTocco >= (state.gameMode === 'online' ? FERMO_DOPO_ONLINE : FERMO_DA);
}

/** Si e' gia' ricaricato da poco? Se non lo si puo' ricordare si dice di si': meglio la fascia di un giro senza fine. */
function daPoco() {
    try {
        return Date.now() - Number(sessionStorage.getItem(RICORDO)) < UNA_VOLTA_OGNI;
    } catch (err) {
        return true;
    }
}

function ricaricaDaSolo() {
    clearInterval(aspetta);
    aspetta = null;
    try {
        sessionStorage.setItem(RICORDO, String(Date.now()));
    } catch (err) {
        showUpdateBanner();
        return;
    }
    window.location.reload();
}

/** La versione nuova e' pronta: chi e' fermo a casa la riceve subito, gli altri quando ci tornano. */
function versioneNuova() {
    if (daPoco()) {
        showUpdateBanner();
        return;
    }
    if (!aCasa()) showUpdateBanner();
    if (!aspetta) aspetta = setInterval(() => { if (aCasa() && fermo()) ricaricaDaSolo(); }, 500);
}

function showUpdateBanner() {
    if (document.getElementById('updateBanner')) return;

    const banner = document.createElement('div');
    banner.id = 'updateBanner';
    banner.className = 'zu-update-banner';
    banner.setAttribute('role', 'status');

    const testo = document.createElement('span');
    testo.textContent = traduci('Nuova versione disponibile');

    const bottone = document.createElement('button');
    bottone.type = 'button';
    bottone.className = 'zu-btn zu-btn--primario';
    bottone.textContent = traduci('Ricarica');
    bottone.addEventListener('click', () => window.location.reload());

    const dopo = document.createElement('button');
    dopo.type = 'button';
    dopo.className = 'zu-btn zu-btn--quieto';
    dopo.textContent = traduci('Non ora');
    dopo.addEventListener('click', () => banner.remove());

    banner.append(testo, bottone, dopo);
    document.body.appendChild(banner);
}

/**
 * Registra il service worker e tiene d'occhio gli aggiornamenti.
 *
 * Funziona solo su HTTPS o su localhost: aperta da file:// la
 * registrazione viene saltata senza disturbare nessuno.
 */
export function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    for (const gesto of ['pointerdown', 'keydown']) {
        document.addEventListener(gesto, () => { ultimoTocco = Date.now(); }, { capture: true, passive: true });
    }

    navigator.serviceWorker
        .register('sw.js')
        .then((reg) => {
            /*
             * Seconda via d'avviso: la registrazione vede l'arrivo di
             * un worker nuovo. Quando finisce di installarsi su una
             * pagina gia' controllata, la versione nuova e' pronta.
             */
            reg.addEventListener('updatefound', () => {
                const nuovo = reg.installing;
                if (!nuovo) return;
                nuovo.addEventListener('statechange', () => {
                    if (nuovo.state === 'activated' && controllataAllApertura && navigator.serviceWorker.controller) {
                        versioneNuova();
                    }
                });
            });

            /*
             * Il browser controlla sw.js a ogni navigazione, ma chi
             * tiene il gioco aperto per ore non naviga: si controlla
             * da soli, a ogni ritorno sulla scheda e ogni quarto d'ora.
             * register() rende la registrazione che c'e' gia'. Se la prima
             * installazione non e' riuscita il browser l'ha buttata: qui si
             * rifa', e da li' in poi si controlla quella.
             */
            const ricontrolla = () => navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') ricontrolla();
            });
            setInterval(ricontrolla, 15 * 60 * 1000);
        })
        .catch((err) => console.warn('Service worker non registrato:', err.message));
}

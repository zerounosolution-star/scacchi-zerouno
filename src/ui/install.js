/**
 * INSTALLAZIONE DEL GIOCO
 *
 * Scacchi ZeroUno e' installabile dal primo giorno: manifesto, icone e
 * service worker ci sono gia'. Mancava la cosa piu' semplice, cioe'
 * dirlo a chi gioca. Questo modulo accende una fascia sotto
 * l'intestazione, con l'icona vera dell'applicazione e il bottone
 * «Installa».
 *
 * TRE DECISIONI, TUTTE MISURATE (27 novembre 2026)
 *
 * 1. Fascia, non bottone nell'intestazione. Su un telefono da 375 px un
 *    bottone in piu' lassu' porta il nome del gioco da 108 a 66 px:
 *    «Scacchi ZeroUno» diventa «Scacchi ...».
 *
 * 2. Si fa viva a partita finita, non al caricamento. Comparendo a
 *    pagina aperta spostava la scacchiera di 126 px mentre il dito
 *    andava su una casella, e sul telefono mangiava il primo schermo
 *    (l'ottava traversa usciva). Chi ha appena giocato ha un motivo per
 *    tenersi il gioco; chi e' appena arrivato no.
 *
 * 3. Le parole cambiano con il dispositivo. Su un computer la
 *    «schermata Home» non esiste: il gioco finisce fra le applicazioni.
 *
 * DUE STRADE, perche' i browser non si comportano allo stesso modo:
 *
 * - Chrome, Edge e i browser Android mandano l'evento
 *   `beforeinstallprompt`. Lo fermiamo, lo teniamo da parte e lo
 *   facciamo partire quando la persona tocca «Installa»: la finestra
 *   arriva dopo un gesto suo. L'invito del browser vale una volta sola.
 *
 * - Safari su iPhone e iPad quell'evento non ce l'ha, e nessuna riga di
 *   codice puo' installare al posto della persona. Li' la fascia non
 *   finge: niente bottone, ma i due passi veri.
 *
 * «Non ora» mette via la fascia per due settimane. Se il gioco gira
 * gia' come applicazione, la fascia non nasce nemmeno.
 */

import { showToast } from '../core/utils.js';
import { traduci } from '../lingue/lingua.js';

const CHIAVE_RINVIO = 'scacchi-zerouno:installa-rimandata';
const GIORNI_DI_PACE = 14;

/** Ultima spiaggia: la voce c'e' nel menu di ogni browser che installa. */
const VIA_MENU = 'Per installarlo apri il menu del browser e scegli la voce di installazione';

/** Vero quando la pagina gira gia' come applicazione installata. */
function giaInstallata() {
    const standalone = window.matchMedia
        && window.matchMedia('(display-mode: standalone)').matches;
    // Safari su iPhone non conosce display-mode: usa una sua bandierina
    return Boolean(standalone || window.navigator.standalone === true);
}

/** Vero su iPhone e iPad, dove l'installazione si fa a mano da Safari. */
function sistemaApple() {
    const ua = String(window.navigator.userAgent || '');
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    // iPad recente: si presenta come un Mac, ma ha il tocco
    return /Macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1;
}

/** Vero su telefoni e tavolette, dove esiste la schermata Home. */
function schermoDaDito() {
    return Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}

/** Vero se «Non ora» e' stato toccato da meno di due settimane. */
function rimandataDaPoco() {
    try {
        const quando = Number(localStorage.getItem(CHIAVE_RINVIO));
        if (!quando) return false;
        return (Date.now() - quando) < GIORNI_DI_PACE * 24 * 60 * 60 * 1000;
    } catch (err) {
        return false;   // memoria chiusa: si mostra, non e' un danno
    }
}

function segnaRinvio() {
    try {
        localStorage.setItem(CHIAVE_RINVIO, String(Date.now()));
    } catch (err) {
        // Memoria piena o chiusa: pazienza, la fascia tornera'
    }
}

export function setupInstall() {
    const fascia = document.getElementById('installBar');
    if (!fascia) return;

    const btn = document.getElementById('installBtn');
    const rinvia = document.getElementById('installDismiss');
    const testo = document.getElementById('installText');

    if (giaInstallata()) {
        fascia.remove();
        return;
    }

    let invito = null;      // l'invito del browser, quando arriva
    let aMano = false;      // iPhone e iPad: si installa a mano

    /** La fascia dice al computer «applicazioni», al telefono «schermata Home». */
    function scriviTesto() {
        if (!testo) return;
        const forte = document.createElement('strong');
        if (aMano) {
            testo.textContent = '';
            forte.textContent = traduci('Tocca Condividi, poi «Aggiungi a Home».');
            testo.append(forte, ` ${traduci('Si apre a tutto schermo, anche senza rete.')}`);
            return;
        }
        testo.textContent = '';
        forte.textContent = traduci(schermoDaDito()
            ? 'Tieni il gioco sulla schermata Home.'
            : 'Tieni il gioco fra le tue applicazioni.');
        testo.append(forte, ` ${traduci('Si apre a tutto schermo e funziona anche senza rete.')}`);
    }

    function mostra() {
        if (!invito && !aMano) return;      // non c'e' niente da offrire
        if (rimandataDaPoco()) return;
        scriviTesto();
        fascia.classList.remove('hidden');
    }

    window.addEventListener('beforeinstallprompt', (evento) => {
        evento.preventDefault();
        invito = evento;
    });

    /*
     * Su iPhone l'evento non arrivera' mai: niente bottone, che li' non
     * installerebbe nulla, e la fascia porta i due passi veri. Fuori da
     * Apple, se l'evento non arriva la fascia non si apre: vuol dire
     * che il browser non sa installare.
     */
    if (!('onbeforeinstallprompt' in window) && sistemaApple()) {
        aMano = true;
        if (btn) btn.remove();
    }

    // La fascia aspetta la fine della partita (vedi ui/gameover.js)
    window.addEventListener('zu:partita-finita', mostra);

    if (btn) {
        btn.addEventListener('click', async () => {
            if (!invito) {
                showToast(VIA_MENU, 'info');
                return;
            }
            const richiesta = invito;
            invito = null;              // si puo' usare una volta sola
            btn.disabled = true;
            try {
                richiesta.prompt();
                const scelta = await richiesta.userChoice;
                // Accettata o rifiutata, la fascia ha finito il suo lavoro
                if (!scelta || scelta.outcome !== 'accepted') segnaRinvio();
                fascia.classList.add('hidden');
            } catch (err) {
                showToast(VIA_MENU, 'info');
            } finally {
                btn.disabled = false;
            }
        });
    }

    if (rinvia) {
        rinvia.addEventListener('click', () => {
            segnaRinvio();
            fascia.classList.add('hidden');
        });
    }

    window.addEventListener('appinstalled', () => {
        fascia.classList.add('hidden');
        showToast('Gioco installato: lo trovi fra le tue applicazioni', 'success');
    });
}

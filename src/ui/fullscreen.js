/**
 * SCHERMO INTERO
 *
 * Il titolare, 23.12.2026: «voglio la possibilita' quando faccio schermo intero che
 * occupa tutto lo schermo del gioco». Fino alla v49 sparivano solo le barre del browser:
 * restavano la testata e il pannello, e la scacchiera cresceva di poco.
 *
 * Adesso lo schermo intero ha la sua impaginazione. Qui si scrive <html data-intero="1">,
 * e styles.css (sezione 15) fa il resto: la scacchiera al centro, grande quanto lo
 * schermo, i nomi e gli orologi da una parte, i comandi dall'altra.
 *
 * Ci si arriva in tre modi, e per il gioco sono uguali:
 * - il tasto nelle impostazioni, dove il browser lo sa fare (computer, Android);
 * - F11 sul computer: la pagina non riceve un evento suo, lo dice display-mode;
 * - lo stesso tasto dove il browser non lo sa fare (Safari su iPhone, le app che aprono i
 *   link dentro di se'): il gioco si prende tutta la pagina. Prima li' il tasto spariva.
 *
 * Il telefono di lato (24.12.2026). Con le barre del browser restano 330 punti in altezza:
 * si vedeva mezza scacchiera, coi comandi sotto il bordo. Mentre si gioca prende da solo la
 * stessa impaginazione. Il tasto pero' dice ancora «Schermo intero»: le barre ci sono.
 */

import { traduci } from '../lingue/lingua.js';

const PAGINA = 'width=device-width, initial-scale=1.0';

/**
 * Il telefono, o una finestra stretta, piu' largo che alto. Fa a meta' con la sezione 17 di
 * styles.css, che e' «in piedi»: nessuna misura sta in tutte e due, o la pagina si mescola.
 */
export const DI_LATO = [
    '(orientation: landscape) and (min-width: 560px) and (max-width: 899.98px)',
    '(orientation: landscape) and (min-width: 560px) and (max-width: 959.98px) and (max-height: 520px)',
    '(max-width: 559.98px) and (min-aspect-ratio: 3001/2000)'
].join(', ');

export function setupFullscreen() {
    const btn = document.getElementById('fullscreenBtn');
    const riduci = document.getElementById('riduciBtn');
    if (!btn) return;

    const radice = document.documentElement;
    const finestra = window.matchMedia ? window.matchMedia('(display-mode: fullscreen)') : null;
    const lato = window.matchMedia ? window.matchMedia(DI_LATO) : null;
    // Com'era l'ultima volta, senza contare il telefono di lato
    let vero = false;
    // Senza l'aiuto del browser
    let aMano = false;
    // Da F11 esce solo chi gioca: qui si puo' solo tornare all'impaginazione di sempre
    let lasciato = false;

    function intero() {
        const chi = document.fullscreenElement;
        // Un video a schermo intero (il foglio di fine partita) non cambia quello che c'e' sotto
        if (chi && chi !== radice) return vero;
        return Boolean(chi) || aMano || Boolean(finestra && finestra.matches && !lasciato);
    }

    /** Solo mentre si gioca: il menu di lato ci sta. */
    function diLato() {
        if (!lato || document.body.dataset.vista !== 'partita') return false;
        // La tastiera del telefono puo' schiacciare la pagina finche' sembra di lato: chi sta scrivendo resta dov'e'
        const scrive = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
        return scrive ? radice.dataset.diLato === '1' : lato.matches;
    }

    function aggiorna() {
        vero = intero();
        const giaCosi = radice.dataset.intero === '1', girato = diLato(), attivo = vero || girato;
        if (attivo) radice.dataset.intero = '1';
        else delete radice.dataset.intero;
        if (girato) radice.dataset.diLato = '1';
        else delete radice.dataset.diLato;
        // Dove c'e' il foro della fotocamera lo schermo e' intero solo se la pagina ci passa sotto
        const vista = document.querySelector('meta[name="viewport"]'), pagina = vero ? `${PAGINA}, viewport-fit=cover` : PAGINA;
        if (vista && vista.getAttribute('content') !== pagina) vista.setAttribute('content', pagina);

        // Cambia la voce, quindi niente aria-pressed: «Esci dallo schermo intero, premuto» si contraddice
        const voce = traduci(vero ? 'Esci dallo schermo intero' : 'Schermo intero');
        btn.title = voce;
        const etichetta = document.getElementById('fullscreenLabel');
        if (etichetta) etichetta.textContent = voce;
        const entra = document.getElementById('fullscreenEnterIcon');
        const esci = document.getElementById('fullscreenExitIcon');
        if (entra) entra.classList.toggle('hidden', vero);
        if (esci) esci.classList.toggle('hidden', !vero);
        // Di lato non c'e' niente da cui uscire
        if (riduci) riduci.hidden = !vero;
        if (attivo !== giaCosi) window.dispatchEvent(new CustomEvent('zu:schermo-intero'));
    }

    function daSoli() {
        aMano = true;
        aggiorna();
    }

    function entra() {
        lasciato = false;
        if (finestra && finestra.matches) aggiorna();
        else if (!radice.requestFullscreen) daSoli();
        // Certe app che aprono i link dentro di se' dicono di saperlo fare, e poi si rifiutano
        else Promise.resolve(radice.requestFullscreen({ navigationUI: 'hide' })).catch(daSoli);
    }

    function esci() {
        aMano = false;
        lasciato = Boolean(finestra && finestra.matches);
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        aggiorna();
    }

    btn.addEventListener('click', () => (intero() ? esci() : entra()));
    if (riduci) {
        riduci.addEventListener('click', () => {
            esci();
            // Il tasto sparisce: chi usa la tastiera riparte da quello accanto, non da capo pagina
            const vicino = document.getElementById('settingsBtn');
            if (vicino) vicino.focus({ preventScroll: true });
        });
    }

    document.addEventListener('fullscreenchange', aggiorna);
    if (finestra && finestra.addEventListener) {
        finestra.addEventListener('change', () => {
            if (!finestra.matches) lasciato = false;
            aggiorna();
        });
    }
    if (lato && lato.addEventListener) {
        lato.addEventListener('change', aggiorna);
        document.addEventListener('focusout', () => { if (lato.matches !== (radice.dataset.diLato === '1')) setTimeout(aggiorna, 0); });
        // Dal menu alla partita, e ritorno (ui/schermi.js)
        if (window.MutationObserver) new MutationObserver(aggiorna).observe(document.body, { attributes: true, attributeFilter: ['data-vista'] });
    }
    aggiorna();
}

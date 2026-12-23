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
 */

const PAGINA = 'width=device-width, initial-scale=1.0';

export function setupFullscreen() {
    const btn = document.getElementById('fullscreenBtn');
    const riduci = document.getElementById('riduciBtn');
    if (!btn) return;

    const radice = document.documentElement;
    const finestra = window.matchMedia ? window.matchMedia('(display-mode: fullscreen)') : null;
    // Senza l'aiuto del browser
    let aMano = false;
    // Da F11 esce solo chi gioca: qui si puo' solo tornare all'impaginazione di sempre
    let lasciato = false;

    function intero() {
        const chi = document.fullscreenElement;
        // Un video a schermo intero (il foglio di fine partita) non cambia quello che c'e' sotto
        if (chi && chi !== radice) return radice.dataset.intero === '1';
        return Boolean(chi) || aMano || Boolean(finestra && finestra.matches && !lasciato);
    }

    function aggiorna() {
        const attivo = intero(), cambiato = attivo !== (radice.dataset.intero === '1');
        if (attivo) radice.dataset.intero = '1';
        else delete radice.dataset.intero;
        // Dove c'e' il foro della fotocamera lo schermo e' intero solo se la pagina ci passa sotto
        const vista = document.querySelector('meta[name="viewport"]');
        if (vista) vista.setAttribute('content', attivo ? `${PAGINA}, viewport-fit=cover` : PAGINA);

        // Cambia la voce, quindi niente aria-pressed: «Esci dallo schermo intero, premuto» si contraddice
        btn.title = attivo ? 'Esci dallo schermo intero' : 'Schermo intero';
        const etichetta = document.getElementById('fullscreenLabel');
        if (etichetta) etichetta.textContent = attivo ? 'Esci dallo schermo intero' : 'Schermo intero';
        const entra = document.getElementById('fullscreenEnterIcon');
        const esci = document.getElementById('fullscreenExitIcon');
        if (entra) entra.classList.toggle('hidden', attivo);
        if (esci) esci.classList.toggle('hidden', !attivo);
        if (cambiato) window.dispatchEvent(new CustomEvent('zu:schermo-intero'));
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
    aggiorna();
}

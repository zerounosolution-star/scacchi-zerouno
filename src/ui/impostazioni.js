/**
 * LA FINESTRELLA DELLE IMPOSTAZIONI
 *
 * 27 novembre 2026, ordine del titolare: «ci sono tanti bottoni che ti
 * distraggono, dobbiamo semplificare lo schermo». Contati sul telefono,
 * sulla prima schermata c'erano dieci comandi.
 *
 * Tema della scacchiera, suoni e schermo intero non servono mentre si
 * gioca: si scelgono una volta. Stanno qui dentro, dietro un solo
 * bottone a forma di ingranaggio. Nel capo della pagina restano
 * l'ingranaggio e «Video ZeroUno».
 *
 * I comandi sono gli stessi di prima, con gli stessi identificativi:
 * ui/fullscreen.js e il resto del gioco continuano a trovarli dove li
 * cercavano. Qui si gestisce solo l'apertura e la chiusura.
 *
 * Si chiude con Esc, con un clic fuori, e quando si tocca una voce che
 * cambia schermo (lo schermo intero). Il tema e i suoni la lasciano
 * aperta: chi prova un tema di solito ne prova due.
 */

export function setupImpostazioni() {
    const btn = document.getElementById('settingsBtn');
    const pannello = document.getElementById('settingsPanel');
    if (!btn || !pannello) return;

    function aperto() {
        return !pannello.classList.contains('hidden');
    }

    function chiudi(tornaAlBottone = false) {
        if (!aperto()) return;
        /*
         * Se il fuoco era dentro la finestrella, nasconderla lo
         * butterebbe sul <body> e il Tab dopo ripartirebbe dall'inizio
         * della pagina. Torna al bottone.
         */
        if (pannello.contains(document.activeElement)) tornaAlBottone = true;
        pannello.classList.add('hidden');
        btn.setAttribute('aria-expanded', 'false');
        if (tornaAlBottone) btn.focus();
    }

    function apri() {
        pannello.classList.remove('hidden');
        btn.setAttribute('aria-expanded', 'true');
    }

    btn.addEventListener('click', (evento) => {
        evento.stopPropagation();
        if (aperto()) chiudi();
        else apri();
    });

    // Un clic fuori chiude: dentro no, altrimenti si chiude da sola
    pannello.addEventListener('click', (evento) => evento.stopPropagation());
    document.addEventListener('click', () => chiudi());

    document.addEventListener('keydown', (evento) => {
        if (evento.key === 'Escape') chiudi(true);
    });

    /*
     * Lo schermo intero cambia tutta la pagina: tenere aperta la
     * finestrella sopra la scacchiera a tutto schermo non ha senso.
     */
    const schermoIntero = document.getElementById('fullscreenBtn');
    if (schermoIntero) schermoIntero.addEventListener('click', () => chiudi());

    // Le regole si aprono in un foglio: la finestrella si chiude prima (4.12.2026)
    const regole = document.getElementById('rulesMenuBtn');
    if (regole) regole.addEventListener('click', () => chiudi(true));
}

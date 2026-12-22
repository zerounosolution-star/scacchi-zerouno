/**
 * I COMANDI SOTTO LA SCACCHIERA, SOLO QUELLI CHE SERVONO
 *
 * 27 novembre 2026, ordine del titolare: «ci sono tanti bottoni che ti
 * distraggono, dobbiamo semplificare lo schermo».
 *
 * Sotto la scacchiera ce n'erano cinque in ogni partita: Ruota,
 * Annulla, Nuova partita, Patta, Abbandona. Due non hanno senso contro
 * il computer: la «Patta» andrebbe chiesta a qualcuno, e il computer
 * non e' qualcuno; «Abbandona» e' la stessa cosa di «Nuova partita»,
 * con una parola piu' pesante. «Ruota» serve solo quando si gioca in
 * due sullo stesso telefono, e li' la scacchiera si gira gia' da sola:
 * resta per chi la vuole ferma.
 *
 * Quindi:
 * - Annulla e Nuova partita: sempre, tranne online (dal 1.12.2026).
 * - Patta e Abbandona: solo quando dall'altra parte c'e' una persona
 *   (in due sullo stesso dispositivo, oppure online).
 * - Ruota: solo in due sullo stesso dispositivo.
 *
 * Questa funzione la chiama ui/panels.js ogni volta che cambiano i
 * posti al tavolo, cioe' a ogni cambio di partita o di modalita'.
 */

import { state } from '../core/state.js';

/** Mostra o nasconde un elemento per identificativo. */
function mostra(id, visibile) {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !visibile);
}

export function refreshBoardControls() {
    const inDue = state.gameMode === 'local';
    const controUnaPersona = inDue || state.gameMode === 'online';
    const controIlComputer = state.gameMode === 'ai' || state.gameMode === 'world-challenger';

    // Uno di fronte all'altro la scacchiera sta ferma: «Gira» non serve
    // (titolare, 4.12.2026)
    mostra('flipBoardBtn', inDue && !state.facciaAFaccia);

    /*
     * 4.12.2026. L'allenatore si accende e si spegne solo contro il
     * computer. Uno di fronte all'altro gira la fascia di chi siede in
     * alto: lo dice <body data-faccia>, e styles.css fa il resto. Si
     * scrivono qui perche' qui passa ogni cambio di partita, anche online.
     */
    mostra('coachToggleBtn', controIlComputer);
    const coach = document.getElementById('coachToggleBtn');
    if (coach) coach.setAttribute('aria-pressed', controIlComputer && state.allenatore ? 'true' : 'false');
    document.body.dataset.allenatore = controIlComputer && state.allenatore ? '1' : '';
    document.body.dataset.faccia = inDue && state.facciaAFaccia ? '1' : '';

    /*
     * Online (1.12.2026): una mossa non si ritira e una partita nuova non
     * si apre a meta' di quella con un'altra persona. Resta Abbandona;
     * per uscire c'e' «Menu». Tutti e due chiedono prima.
     */
    const online = state.gameMode === 'online';
    document.body.dataset.online = online ? '1' : '';
    mostra('undoMoveBtn', !online);
    mostra('newGameQuickBtn', !online);

    /*
     * Si nascondono i due bottoni E la riga che li contiene.
     * Perche' tutti e tre: sul computer la riga diventa
     * `display: contents` (styles.css, comandi su due colonne), e
     * quella regola e' piu' forte di `.hidden`: nascondere solo la
     * riga lasciava Patta e Abbandona in mezzo allo schermo largo.
     * Visto nella foto del 27 novembre 2026, non immaginato.
     */
    // A partita finita non servono piu'. E online la patta non si prende da soli (22.12.2026)
    const siGioca = controUnaPersona && !state.matchEnded;
    mostra('drawGameBtn', siGioca && inDue);
    mostra('resignGameBtn', siGioca);
    mostra('comandiPersona', siGioca);
}

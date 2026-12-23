/**
 * WORKER DELL'AI
 *
 * Esegue la ricerca della mossa in un thread separato, cosi' la pagina
 * resta reattiva mentre l'AI pensa: la scacchiera si ridisegna, gli
 * orologi scorrono, i bottoni rispondono.
 *
 * Riceve { id, fen, level, timeBudgetMs, positionHistory, minDepth } e
 * risponde con { id, move } oppure { id, error }. minDepth e' quanto guardare
 * avanti in ogni caso, anche a tempo finito.
 */

import { chooseMove } from './search.js';

self.addEventListener('message', (event) => {
    const { id, fen, level, timeBudgetMs, positionHistory, minDepth } = event.data || {};

    try {
        const options = { positionHistory };
        if (timeBudgetMs) options.timeBudgetMs = timeBudgetMs;
        if (minDepth) options.minDepth = minDepth;
        const move = chooseMove(fen, level, options);
        self.postMessage({ id, move });
    } catch (error) {
        self.postMessage({ id, error: error && error.message ? error.message : String(error) });
    }
});

/**
 * TEST DELLA SCELTA DEL PEZZO (23.12.2026)
 *
 *   npm test
 *
 * Il pedone arriva in fondo e si apre la domanda: Donna, Torre, Alfiere o
 * Cavallo? Vale solo per quella posizione. Restava aperta sopra il menu, e
 * sopra la partita cominciata dopo.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { montaPagina } from './aiuti/pagina-finta.mjs';
import { chess, state } from '../src/core/state.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');
const PRONTO = '7k/P7/8/8/8/8/8/K7 w - - 0 1';

montaPagina({ largo: 1536 });
const { chiudiSceltaVecchia } = await import('../src/ui/board.js');

/** La domanda e' aperta, com'e' dopo openPromotionModal. Torna: si vede ancora? */
function domanda() {
    const { elementi } = montaPagina({ largo: 1536 });
    chess.load(PRONTO);
    Object.assign(state, { vista: 'partita', matchEnded: false, pendingPromotionMove: { from: 'a7', to: 'a8', fen: chess.fen() } });
    const foglio = elementi.get('promotionOverlay');
    foglio.classList.remove('hidden');
    return () => { chiudiSceltaVecchia(); return !foglio.classList.contains('hidden') && Boolean(state.pendingPromotionMove); };
}

test('promozione: mentre si sceglie la domanda resta, anche se la scacchiera si ridisegna', () => {
    const siVede = domanda();
    assert.deepEqual([siVede(), siVede()], [true, true]);
});

test('promozione: tornati al menu, a partita finita o su un\'altra posizione la domanda se ne va', () => {
    for (const [cosa, succede] of [
        ['menu', () => { state.vista = 'menu'; }],
        ['tempo scaduto', () => { state.matchEnded = true; }],
        ['partita nuova', () => chess.reset()],
        ['mossa annullata, o arrivata dall\'altro', () => chess.load('7k/8/P7/8/8/8/8/K7 w - - 0 1')]
    ]) {
        const siVede = domanda();
        succede();
        assert.equal(siVede(), false, cosa);
        assert.equal(state.pendingPromotionMove, null, cosa);
    }
});

test('promozione: chi ridisegna la scacchiera e chi chiude la partita lo chiedono sempre', () => {
    assert.match(leggi('src/ui/board.js'), /export function renderBoard\(\) \{\n {4}chiudiSceltaVecchia\(\);/);
    const fine = leggi('src/ui/gameover.js');
    assert.match(fine.slice(fine.indexOf('export function concludiPartita')), /state\.matchEnded = true;[\s\S]{0,140}chiudiSceltaVecchia\(\);/);
    assert.match(leggi('src/ui/input.js'), /state\.pendingPromotionMove = \{ from: fromSq, to: toSq, fen: chess\.fen\(\) \};/, 'senza la posizione la domanda si chiuderebbe subito');
});

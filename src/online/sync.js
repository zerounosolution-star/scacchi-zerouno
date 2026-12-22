/**
 * LA MOSSA DELL'AVVERSARIO, RICOSTRUITA DALLA POSIZIONE
 *
 * Su Firestore viaggia la posizione (FEN), non la mossa. Caricare la
 * FEN cosi' com'e' fa ripartire il motore da zero: si perdono la lista
 * delle mosse, i pezzi catturati, la patta per ripetizione, e
 * l'orologio — che parte "dopo la prima mossa" — resta fermo.
 *
 * Qui si cerca invece la mossa legale che porta dalla posizione che
 * abbiamo sulla scacchiera a quella ricevuta. Se c'e', chi chiama la
 * gioca sul motore vero e la storia della partita resta intera.
 *
 * Nessun accesso alla pagina e nessuna rete: si prova con `npm test`.
 */

import { ZeroUnoChessEngine } from '../engine/chess-engine.js';
import { findMoveFromNotation } from '../engine/notation.js';

const PROMOTION_PIECES = ['q', 'r', 'b', 'n'];

/**
 * La mossa legale che trasforma `currentFen` in `targetFen`.
 *
 * @param {string} currentFen  La posizione che abbiamo adesso.
 * @param {string} targetFen   La posizione arrivata dalla rete.
 * @returns {{from: string, to: string, promotion?: string}|null}
 *          null se nessuna mossa singola ci arriva: in quel caso chi
 *          chiama carica la posizione cosi' com'e' (ingresso a partita
 *          iniziata, o scacchiere davvero disallineate).
 */
export function findMoveToFen(currentFen, targetFen) {
    if (!currentFen || !targetFen || currentFen === targetFen) return null;

    // Motore di servizio: quello della partita non si tocca mai qui
    const probe = new ZeroUnoChessEngine();
    if (!probe.load(currentFen)) return null;

    for (const candidate of probe.moves({ verbose: true })) {
        const isPromotion = Boolean(candidate.flags && candidate.flags.includes('p'));
        const choices = isPromotion ? PROMOTION_PIECES : [undefined];

        for (const promotion of choices) {
            const input = { from: candidate.from, to: candidate.to };
            if (promotion) input.promotion = promotion;

            if (!probe.move(input)) continue;
            const reached = probe.fen();
            probe.undo();

            if (reached === targetFen) return input;
        }
    }

    return null;
}

/** Piu' lunga di cosi' non e' una partita: l'elenco l'ha scritto qualcun altro. */
const MOSSE_MASSIME = 600;

/**
 * Le mosse di una partita gia' cominciata, per chi rientra al tavolo (22.12.2026).
 *
 * Con la sola posizione chi ricaricava la pagina perdeva l'elenco delle mosse e i
 * pezzi presi. Nella stanza c'e' anche l'elenco: si rigioca, e vale solo se porta
 * davvero alla posizione scritta accanto.
 *
 * @param {string} pgn  L'elenco delle mosse, com'e' nella stanza.
 * @param {string} fen  La posizione, com'e' nella stanza.
 * @returns {Array<{from: string, to: string, promotion?: string}>|null}
 */
export function mosseFinoA(pgn, fen) {
    // Fra graffe ci sono le annotazioni: l'orologio di chi ha mosso (orologi.js)
    const scritte = String(pgn || '').replace(/\{[^}]*\}/g, ' ').split(/\s+/).filter((parola) => parola && !/^\d+\.$/.test(parola));
    if (!scritte.length || scritte.length > MOSSE_MASSIME) return null;

    const probe = new ZeroUnoChessEngine();
    const mosse = [];
    for (const scritta of scritte) {
        const trovata = findMoveFromNotation(probe, scritta);
        if (!trovata.move) return null;
        const mossa = { from: trovata.move.from, to: trovata.move.to };
        if (trovata.promotion) mossa.promotion = trovata.promotion;
        if (!probe.move(mossa)) return null;
        mosse.push(mossa);
    }
    return probe.fen() === fen ? mosse : null;
}

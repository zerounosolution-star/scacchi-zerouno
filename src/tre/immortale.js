/**
 * LA PARTITA CHE SI GIOCA DA SOLA NEL MENU
 *
 * «L'Immortale»: Anderssen contro Kieseritzky, Londra, 21 giugno 1851. Il Bianco da'
 * via l'alfiere, le due torri e la donna, e da' matto con i pezzi piu' piccoli. E'
 * la partita piu' raccontata degli scacchi: mentre chi arriva sceglie come giocare,
 * dietro va in scena lei.
 */

import { ZeroUnoChessEngine } from '../engine/chess-engine.js';

/** Le mosse, casa per casa: cosi' non dipendono da come si scrive una mossa. */
const MOSSE = `e2e4 e7e5 f2f4 e5f4 f1c4 d8h4 e1f1 b7b5 c4b5 g8f6 g1f3 h4h6 d2d3 f6h5 f3h4 h6g5 h4f5 c7c6 g2g4 h5f6 h1g1 c6b5
    h2h4 g5g6 h4h5 g6g5 d1f3 f6g8 c1f4 g5f6 b1c3 f8c5 c3d5 f6b2 f4d6 c5g1 e4e5 b2a1 f1e2 b8a6 f5g7 e8d8 f3f6 g8f6 d6e7`.trim().split(/\s+/);

/** Tutte le posizioni, dalla partenza al matto. */
export function preparaImmortale() {
    const g = new ZeroUnoChessEngine(), quadri = [];
    const guarda = (ultima) => {
        const posizione = {}; let re = null;
        g.board().forEach((fila, r) => fila.forEach((p, c) => {
            if (!p) return;
            const casa = 'abcdefgh'[c] + (8 - r); posizione[casa] = p.color + p.type.toUpperCase();
            if (p.type === 'k' && p.color === g.turn() && g.in_check()) re = casa;
        }));
        quadri.push({ posizione, ultima, turno: g.turn(), scacco: re, matto: g.in_checkmate() });
    };
    guarda({ from: null, to: null });
    for (const m of MOSSE) {
        const da = m.slice(0, 2), a = m.slice(2, 4);
        if (!g.move({ from: da, to: a, promotion: 'q' })) throw new Error('Immortale: mossa sbagliata ' + m);
        guarda({ from: da, to: a });
    }
    return quadri;
}

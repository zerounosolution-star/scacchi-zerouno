/**
 * LE PARTITE DEL MENU
 *
 * «L'Immortale»: Anderssen contro Kieseritzky, Londra, 21 giugno 1851. Il Bianco da'
 * via l'alfiere, le due torri e la donna, e da' matto con i pezzi piu' piccoli. E'
 * la partita piu' raccontata degli scacchi: mentre chi arriva sceglie come giocare,
 * dietro va in scena lei.
 *
 * Nella pagina Info c'e' un'altra partita, ferma sull'ultima mossa: Donald Byrne contro
 * Bobby Fischer, New York, 17 ottobre 1956. Vinse il Nero, che aveva tredici anni: negli
 * scacchi si scrive 0–1, e 0–1 e' il nome di ZeroUno.
 */

import { ZeroUnoChessEngine } from '../engine/chess-engine.js';

/** Le mosse, casa per casa: cosi' non dipendono da come si scrive una mossa. */
const IMMORTALE = `e2e4 e7e5 f2f4 e5f4 f1c4 d8h4 e1f1 b7b5 c4b5 g8f6 g1f3 h4h6 d2d3 f6h5 f3h4 h6g5 h4f5 c7c6 g2g4 h5f6 h1g1 c6b5
    h2h4 g5g6 h4h5 g6g5 d1f3 f6g8 c1f4 g5f6 b1c3 f8c5 c3d5 f6b2 f4d6 c5g1 e4e5 b2a1 f1e2 b8a6 f5g7 e8d8 f3f6 g8f6 d6e7`.trim().split(/\s+/);

const ZERO_A_UNO = `g1f3 g8f6 c2c4 g7g6 b1c3 f8g7 d2d4 e8g8 c1f4 d7d5 d1b3 d5c4 b3c4 c7c6 e2e4 b8d7 a1d1 d7b6 c4c5 c8g4
    f4g5 b6a4 c5a3 a4c3 b2c3 f6e4 g5e7 d8b6 f1c4 e4c3 e7c5 f8e8 e1f1 g4e6 c5b6 e6c4 f1g1 c3e2 g1f1 e2d4 f1g1 d4e2 g1f1 e2c3 f1g1
    a7b6 a3b4 a8a4 b4b6 c3d1 h2h3 a4a2 g1h2 d1f2 h1e1 e8e1 b6d8 g7f8 f3e1 c4d5 e1f3 f2e4 d8b8 b7b5 h3h4 h7h5 f3e5 g8g7 h2g1 f8c5
    g1f1 e4g3 f1e1 c5b4 e1d1 d5b3 d1c1 g3e2 c1b1 e2c3 b1c1 a2c2`.trim().split(/\s+/);

/** Tutte le posizioni di una partita, dalla partenza al matto. */
function percorri(mosse) {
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
    for (const m of mosse) {
        const da = m.slice(0, 2), a = m.slice(2, 4);
        if (!g.move({ from: da, to: a, promotion: 'q' })) throw new Error('Partita del menu: mossa sbagliata ' + m);
        guarda({ from: da, to: a });
    }
    return quadri;
}

export const preparaImmortale = () => percorri(IMMORTALE);

/** L'ultima posizione della partita della pagina Info: ha vinto il Nero. */
export const finaleZeroAUno = () => percorri(ZERO_A_UNO).pop();

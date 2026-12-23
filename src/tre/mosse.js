/**
 * CHI SI MUOVE, E DOVE (22.12.2026)
 *
 * La scacchiera in 3D non sa giocare a scacchi. Guarda due posizioni, quella di
 * prima e quella di adesso, e decide quale pezzo di legno va in quale casa: una
 * mossa, una presa, l'arrocco, la promozione, una mossa annullata, una partita
 * nuova. Funzioni pure: le prova tests/tre.test.mjs.
 *
 * Il mondo: 1 = una casa. x va da sinistra (colonna a) a destra (h), z verso il
 * Bianco: a1 sta a (-3.5, 3.5), h8 a (3.5, -3.5).
 */

const COLONNE = 'abcdefgh';

/** Il centro di una casa: 'e4' diventa { x: 0.5, z: 0.5 }. */
export function centro(casa) {
    return { x: COLONNE.indexOf(casa[0]) - 3.5, z: 4.5 - Number(casa[1]) };
}

/** La casa sotto un punto del piano, o null se il punto e' fuori. */
export function casaIn(x, z) {
    const c = Math.floor(x + 4), r = Math.floor(4 - z);
    return c < 0 || c > 7 || r < 0 || r > 7 ? null : `${COLONNE[c]}${r + 1}`;
}

const lontano = (a, b) => {
    const p = centro(a), q = centro(b);
    return Math.hypot(p.x - q.x, p.z - q.z);
};

/**
 * @param {Array<{id: number, chiave: string, casa: string|null}>} pezzi
 *        i pezzi che esistono; casa null = gia' preso, a lato della scacchiera
 * @param {Object<string, string>} dopo       la posizione da raggiungere: { e4: 'wP', ... }
 * @param {{from: ?string, to: ?string}} [ultima]  l'ultima mossa, se si sa
 * @returns {{
 *   spostati: Array<{id: number, da: string, a: string}>,
 *   presi: Array<{id: number, da: string}>,
 *   tornati: Array<{id: number, a: string}>,
 *   nati: Array<{chiave: string, a: string, alPosto: ?number}>
 * }}  «nati»: pezzi che non esistevano (promozione, o promozione annullata);
 *     alPosto = il pezzo che sparisce
 */
export function assegna(pezzi, dopo, ultima = {}) {
    const daRiempire = new Set(Object.keys(dopo));
    const liberi = [];
    const lato = pezzi.filter((p) => p.casa === null);

    for (const p of pezzi) {
        if (p.casa === null) continue;
        if (dopo[p.casa] === p.chiave) daRiempire.delete(p.casa);
        else liberi.push(p);
    }

    const spostati = [];
    const sposta = (p, a) => {
        spostati.push({ id: p.id, da: p.casa, a });
        liberi.splice(liberi.indexOf(p), 1);
        daRiempire.delete(a);
    };

    // Prima l'ultima mossa (o la stessa al contrario, quando si annulla): e' l'unica certa
    for (const [da, a] of [[ultima.from, ultima.to], [ultima.to, ultima.from]]) {
        if (!da || !a || !daRiempire.has(a)) continue;
        const p = liberi.find((q) => q.casa === da && q.chiave === dopo[a]);
        if (p) sposta(p, a);
    }

    // Poi il pezzo uguale piu' vicino
    for (;;) {
        let scelto = null;
        for (const a of daRiempire) {
            for (const p of liberi) {
                if (p.chiave !== dopo[a]) continue;
                const d = lontano(p.casa, a);
                if (!scelto || d < scelto.d) scelto = { p, a, d };
            }
        }
        if (!scelto) break;
        sposta(scelto.p, scelto.a);
    }

    // Chi manca ancora torna dal lato (mossa annullata, partita nuova), o nasce (promozione)
    const tornati = [], nati = [];
    for (const a of [...daRiempire]) {
        const i = lato.findIndex((p) => p.chiave === dopo[a]);
        if (i >= 0) { tornati.push({ id: lato[i].id, a }); lato.splice(i, 1); continue; }
        /*
         * Una promozione: un pedone dello stesso colore non serve piu' da nessuna
         * parte. Se e' quello dell'ultima mossa, il pezzo nuovo nasce al suo posto.
         */
        const pedone = liberi.find((p) => p.chiave === `${dopo[a][0]}P` && (p.casa === ultima.from || lontano(p.casa, a) < 1.5))
            // La promozione annullata: torna il pedone, e se ne va il pezzo che era nato in fondo alla scacchiera
            || (dopo[a][1] === 'P' ? liberi.find((p) => p.chiave[0] === dopo[a][0] && p.casa[1] === (dopo[a][0] === 'w' ? '8' : '1')) : undefined);
        if (pedone) liberi.splice(liberi.indexOf(pedone), 1);
        nati.push({ chiave: dopo[a], a, alPosto: pedone ? pedone.id : null });
    }

    return { spostati, presi: liberi.map((p) => ({ id: p.id, da: p.casa })), tornati, nati };
}

/**
 * I posti a lato per i pezzi presi: due file, a destra di chi li ha presi.
 * @param {boolean} [stretto]  sul telefono in piedi il bordo dello schermo li taglierebbe
 *        a meta': si posano piu' in la'. L'elenco dei presi sta gia' accanto al nome.
 * @param {boolean} [dalFondo]  a schermo intero, vicino a chi guarda e alla sua destra ci sono i
 *        comandi: le file cominciano dal lato lontano, vengono avanti e sono piu' corte
 */
export function postoPreso(colore, n, stretto = false, dalFondo = false) {
    // I neri presi stanno dalla parte del Bianco (a destra, vicino a lui), e viceversa
    const verso = colore === 'b' ? 1 : -1;
    const lunga = dalFondo ? 6 : 8, fila = Math.floor(n / lunga), i = n % lunga;
    return { x: verso * (5.12 + (stretto ? 1.5 : 0) + fila * 0.72), z: verso * (dalFondo ? i * 0.70 - 2.75 : 2.75 - i * 0.70) };
}

/** Quanto vale un pezzo: decide quanto cinema merita la sua presa. */
export const VALORE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 10 };

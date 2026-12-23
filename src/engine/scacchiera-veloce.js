/**
 * LA SCACCHIERA SU CUI PENSA IL COMPUTER (23.12.2026)
 *
 * Il titolare: «il motore del gioco non deve avere nessuna falla e nessun ritardo».
 *
 * Le regole restano in chess-engine.js: e' lui che decide se una mossa si puo'
 * fare, e lo decide anche per il computer. Ma e' fatto per essere letto: ogni
 * pezzo e' un oggetto, ogni casa una parola. Per pensare servono centinaia di
 * migliaia di mosse al secondo, e li' tutto quel lavoro diventa attesa.
 *
 * Qui la stessa partita sta in una fila di numeri. Le mosse escono nello stesso
 * ordine e con la stessa impronta del motore delle regole: lo prova
 * tests/motore.test.mjs, contando le mosse e giocando partite a caso su tutti e due.
 *
 * COME E' SCRITTA
 * - Pezzi: 1 pedone, 2 cavallo, 3 alfiere, 4 torre, 5 donna, 6 re; +8 se e' nero.
 *   0 e' una casa vuota, 7 e' il muro intorno alla scacchiera.
 * - Case: (riga + 2) * 16 + colonna + 4, con la riga 0 in ottava traversa. Il muro
 *   evita di chiedere a ogni passo se si e' ancora dentro.
 * - Mosse: un numero solo. Da 8 bit la partenza, 8 l'arrivo, 4 il pezzo preso,
 *   3 la promozione, 2 per le mosse speciali.
 *
 * Nessun accesso alla pagina: gira nel lavoratore e si prova con `npm test`.
 */

import { ZOBRIST, ZOBRIST_TURN, ZOBRIST_CASTLING, ZOBRIST_EP } from './chess-engine.js';

export const PEDONE = 1, CAVALLO = 2, ALFIERE = 3, TORRE = 4, DONNA = 5, RE = 6;
const MURO = 7;
export const NERO = 8;

const LETTERE = ['', 'p', 'n', 'b', 'r', 'q', 'k'];
const NUMERI = { p: PEDONE, n: CAVALLO, b: ALFIERE, r: TORRE, q: DONNA, k: RE };

/** Le mosse speciali, nei due bit in cima. */
const AL_VARCO = 1, ARROCCO = 2, DOPPIO_PASSO = 3;

const casa = (r, c) => (r + 2) * 16 + c + 4;
export const riga = (s) => (s >> 4) - 2;
export const colonna = (s) => (s & 15) - 4;
const nome = (s) => 'abcdefgh'[colonna(s)] + (8 - riga(s));
const leggiCasa = (sq) => casa(8 - Number(sq[1]), sq.charCodeAt(0) - 97);

/* Le direzioni, nello stesso ordine del motore delle regole: stesso ordine, stesse mosse, stessa partita. */
const SALTI = [-33, -31, -18, -14, 14, 18, 31, 33];
const DIAGONALI = [-17, -15, 15, 17];
const DRITTE = [-16, 16, -1, 1];
const DONNA_VA = [...DIAGONALI, ...DRITTE];
const RE_VA = [-17, -16, -15, -1, 1, 15, 16, 17];
const PROMOZIONI = [DONNA, TORRE, ALFIERE, CAVALLO];

/** Da un re verso una casa: la direzione se sono in linea, 0 se no. Indice: casa - re + 128. */
const DIREZIONE = new Int8Array(256);
for (const d of DONNA_VA) for (let k = 1; k < 8; k++) DIREZIONE[128 + d * k] = d;

/** I diritti di arrocco: 1 e 2 il Bianco (corto, lungo), 4 e 8 il Nero. Chi tocca un angolo li perde. */
const RESTANO = new Uint8Array(192).fill(15);
RESTANO[casa(7, 7)] = 15 - 1;
RESTANO[casa(7, 0)] = 15 - 2;
RESTANO[casa(0, 7)] = 15 - 4;
RESTANO[casa(0, 0)] = 15 - 8;

/* I numeri dell'impronta, gli stessi del motore delle regole, messi in fila per pezzo e per casa. */
const Z_ALTI = new Int32Array(16 * 192), Z_BASSI = new Int32Array(16 * 192);
for (let p = PEDONE; p <= RE; p++) {
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const s = casa(r, c), bianco = (p - 1) * 64 + r * 8 + c, nero = bianco + 6 * 64;
            Z_ALTI[p * 192 + s] = ZOBRIST.hi[bianco];
            Z_BASSI[p * 192 + s] = ZOBRIST.lo[bianco];
            Z_ALTI[(p | NERO) * 192 + s] = ZOBRIST.hi[nero];
            Z_BASSI[(p | NERO) * 192 + s] = ZOBRIST.lo[nero];
        }
    }
}
const ARROCCHI_ALTI = new Int32Array(16), ARROCCHI_BASSI = new Int32Array(16);
for (let d = 0; d < 16; d++) {
    for (let i = 0; i < 4; i++) {
        if (!(d & (1 << i))) continue;
        ARROCCHI_ALTI[d] ^= ZOBRIST.hi[ZOBRIST_CASTLING + i];
        ARROCCHI_BASSI[d] ^= ZOBRIST.lo[ZOBRIST_CASTLING + i];
    }
}
const TURNO_ALTO = ZOBRIST.hi[ZOBRIST_TURN], TURNO_BASSO = ZOBRIST.lo[ZOBRIST_TURN];

/** Quante mosse una dentro l'altra puo' tenere a mente. La ricerca scende di una dozzina. */
const PROFONDITA_MASSIMA = 128;

export class ScacchieraVeloce {
    constructor() {
        this.g = new Int8Array(192).fill(MURO);
        this.turno = 0;          // 0 il Bianco, NERO il Nero
        this.diritti = 0;
        this.varco = 0;          // la casa della presa al varco, 0 se non c'e'
        this.mezze = 0;          // semimosse senza prese ne' pedoni
        this.alto = 0;           // l'impronta, in due meta'
        this.basso = 0;
        this.reBianco = 0;
        this.reNero = 0;
        this.decisivi = 0;       // pedoni, torri e donne: finche' ce n'e' uno il materiale basta
        this.inScacco = false;   // lo sa genera(), per la posizione che ha appena guardato

        // Quello che serve per tornare indietro
        this.n = 0;
        this.dirittiPrima = new Uint8Array(PROFONDITA_MASSIMA);
        this.varcoPrima = new Uint8Array(PROFONDITA_MASSIMA);
        this.mezzePrima = new Int32Array(PROFONDITA_MASSIMA);
        this.altoPrima = new Int32Array(PROFONDITA_MASSIMA);
        this.bassoPrima = new Int32Array(PROFONDITA_MASSIMA);
        /** Le impronte dalla radice in poi; un tratto passato lascia -1, che non e' di nessuna posizione. */
        this.strada = new Float64Array(PROFONDITA_MASSIMA + 1).fill(-1);
        /** Quante volte ogni posizione era gia' comparsa nella partita. */
        this.partita = new Map();
    }

    /**
     * La stessa posizione del motore delle regole, con la sua storia.
     * @param {import('./chess-engine.js').ZeroUnoChessEngine} gioco
     */
    static da(gioco) {
        const b = new ScacchieraVeloce(), griglia = gioco.board();
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const p = griglia[r][c];
                const codice = p ? NUMERI[p.type] | (p.color === 'w' ? 0 : NERO) : 0;
                b.g[casa(r, c)] = codice;
                if (codice === RE) b.reBianco = casa(r, c);
                else if (codice === (RE | NERO)) b.reNero = casa(r, c);
                else if (codice && decisivo(codice)) b.decisivi++;
            }
        }
        b.turno = gioco.turn() === 'w' ? 0 : NERO;
        const a = gioco.castling;
        b.diritti = (a.wK ? 1 : 0) | (a.wQ ? 2 : 0) | (a.bK ? 4 : 0) | (a.bQ ? 8 : 0);
        b.varco = gioco.enPassantSq ? leggiCasa(gioco.enPassantSq) : 0;
        b.mezze = gioco.halfMoves;
        const impronta = gioco.positionKey();
        b.alto = Math.floor(impronta / 4294967296) | 0;
        b.basso = (impronta % 4294967296) | 0;
        b.partita = new Map(gioco.positionCountEntries());
        return b;
    }

    /** L'impronta della posizione: lo stesso numero di positionKey() nel motore delle regole. */
    impronta() {
        return (this.alto & 0x1FFFFF) * 4294967296 + (this.basso >>> 0);
    }

    /** Questa casa e' attaccata da qualcuno di quel colore? */
    attaccata(s, da) {
        const g = this.g;
        const pedone = PEDONE | da, sotto = da ? s - 16 : s + 16;
        if (g[sotto - 1] === pedone || g[sotto + 1] === pedone) return true;

        const cavallo = CAVALLO | da, re = RE | da, donna = DONNA | da;
        for (let i = 0; i < 8; i++) {
            if (g[s + SALTI[i]] === cavallo || g[s + RE_VA[i]] === re) return true;
        }
        const alfiere = ALFIERE | da;
        for (let i = 0; i < 4; i++) {
            const d = DIAGONALI[i];
            let t = s + d;
            while (g[t] === 0) t += d;
            if (g[t] === alfiere || g[t] === donna) return true;
        }
        const torre = TORRE | da;
        for (let i = 0; i < 4; i++) {
            const d = DRITTE[i];
            let t = s + d;
            while (g[t] === 0) t += d;
            if (g[t] === torre || g[t] === donna) return true;
        }
        return false;
    }

    /** Il re di chi muove e' sotto scacco? */
    scacco() {
        return this.attaccata(this.turno ? this.reNero : this.reBianco, this.turno ^ NERO);
    }

    /**
     * Le mosse permesse, nell'ordine del motore delle regole: casa per casa, da a8 a h1.
     *
     * Un pezzo che non sta fra il suo re e una torre, un alfiere o una donna si muove
     * senza controlli; uno inchiodato solo lungo la sua linea. Sotto scacco si prova
     * la mossa e si guarda il re: capita di rado, e cosi' non si sbaglia.
     *
     * @param {Int32Array} mosse      dove scriverle: 256 posti bastano sempre, piu' di 218 non sono mai
     * @param {boolean} [soloPrese]
     * @returns {number} quante sono
     */
    genera(mosse, soloPrese = false) {
        const g = this.g, io = this.turno, lui = io ^ NERO;
        const mioRe = io ? this.reNero : this.reBianco;
        const scacco = this.inScacco = this.attaccata(mioRe, lui);
        let n = 0;

        // Chi e' inchiodato: il primo pezzo mio partendo dal re, con dietro chi attacca su quella linea
        const donna = DONNA | lui;
        let inchiodati = 0;
        for (let i = 0; i < 8; i++) {
            const d = DONNA_VA[i];
            let t = mioRe + d;
            while (g[t] === 0) t += d;
            const p = g[t];
            if (p === MURO || (p & NERO) !== io) continue;
            let u = t + d;
            while (g[u] === 0) u += d;
            const q = g[u];
            if (q === donna || q === ((i < 4 ? ALFIERE : TORRE) | lui)) {
                INCHIODATO[t] = d;
                LISTA_INCHIODATI[inchiodati++] = t;
            }
        }

        for (let r = 0, inizio = casa(0, 0); r < 8; r++, inizio += 16) {
            for (let s = inizio, fine = inizio + 8; s < fine; s++) {
                const p = g[s];
                if (p === 0 || (p & NERO) !== io) continue;
                const tipo = p & 7, filo = INCHIODATO[s], prima = n;

                if (tipo === PEDONE) {
                    const avanti = io ? 16 : -16, a = s + avanti;
                    const inFondo = r === (io ? 6 : 1);
                    if (!soloPrese && g[a] === 0) {
                        if (inFondo) {
                            for (let k = 0; k < 4; k++) mosse[n++] = s | (a << 8) | (PROMOZIONI[k] << 20);
                        } else {
                            mosse[n++] = s | (a << 8);
                            if (r === (io ? 1 : 6) && g[a + avanti] === 0) mosse[n++] = s | ((a + avanti) << 8) | (DOPPIO_PASSO << 23);
                        }
                    }
                    for (let t = a - 1; t <= a + 1; t += 2) {
                        const q = g[t];
                        if (q !== 0) {
                            if (q === MURO || (q & NERO) === io) continue;
                            const presa = s | (t << 8) | (q << 16);
                            if (inFondo) for (let k = 0; k < 4; k++) mosse[n++] = presa | (PROMOZIONI[k] << 20);
                            else mosse[n++] = presa;
                        } else if (t === this.varco && this.varco) {
                            // Spariscono due pedoni insieme: si prova sempre
                            if (!this.alVarcoSiPuo(s, t)) continue;
                            mosse[n++] = s | (t << 8) | ((PEDONE | lui) << 16) | (AL_VARCO << 23);
                        }
                    }
                } else if (tipo === CAVALLO) {
                    if (filo) continue;
                    for (let i = 0; i < 8; i++) {
                        const t = s + SALTI[i], q = g[t];
                        if (q === 0 ? soloPrese : q === MURO || (q & NERO) === io) continue;
                        mosse[n++] = s | (t << 8) | (q << 16);
                    }
                } else if (tipo === RE) {
                    g[s] = 0; // il re non si fa ombra da solo
                    for (let i = 0; i < 8; i++) {
                        const t = s + RE_VA[i], q = g[t];
                        if (q === 0 ? soloPrese : q === MURO || (q & NERO) === io) continue;
                        if (!this.attaccata(t, lui)) mosse[n++] = s | (t << 8) | (q << 16);
                    }
                    g[s] = p;
                    const traversa = io ? 0 : 7;
                    if (!soloPrese && !scacco && s === casa(traversa, 4)) {
                        const miei = io ? this.diritti >> 2 : this.diritti, torre = TORRE | io;
                        if ((miei & 1) && g[s + 1] === 0 && g[s + 2] === 0 && g[s + 3] === torre
                            && !this.attaccata(s + 1, lui) && !this.attaccata(s + 2, lui)) {
                            mosse[n++] = s | ((s + 2) << 8) | (ARROCCO << 23);
                        }
                        if ((miei & 2) && g[s - 1] === 0 && g[s - 2] === 0 && g[s - 3] === 0 && g[s - 4] === torre
                            && !this.attaccata(s - 1, lui) && !this.attaccata(s - 2, lui)) {
                            mosse[n++] = s | ((s - 2) << 8) | (ARROCCO << 23);
                        }
                    }
                    continue; // le sue mosse sono gia' controllate
                } else {
                    for (let i = tipo === TORRE ? 4 : 0, ultima = tipo === ALFIERE ? 4 : 8; i < ultima; i++) {
                        const d = DONNA_VA[i];
                        let t = s + d;
                        while (g[t] === 0) {
                            if (!soloPrese) mosse[n++] = s | (t << 8);
                            t += d;
                        }
                        const q = g[t];
                        if (q !== MURO && (q & NERO) !== io) mosse[n++] = s | (t << 8) | (q << 16);
                    }
                }

                if (!filo && !scacco) continue;
                // Restano solo le mosse che lasciano il re al sicuro
                let buone = prima;
                for (let i = prima; i < n; i++) {
                    const m = mosse[i], a = (m >> 8) & 255;
                    let va;
                    if ((m >> 23) === AL_VARCO) va = true; // gia' provata
                    else if (scacco) {
                        const sotto = g[a];
                        g[s] = 0;
                        g[a] = p;
                        va = !this.attaccata(mioRe, lui);
                        g[a] = sotto;
                        g[s] = p;
                    } else va = DIREZIONE[a - mioRe + 128] === filo;
                    if (va) mosse[buone++] = m;
                }
                n = buone;
            }
        }

        while (inchiodati) INCHIODATO[LISTA_INCHIODATI[--inchiodati]] = 0;
        return n;
    }

    /** La presa al varco lascia il re al sicuro? Tocca a chi prende, dalla casa s alla casa t. */
    alVarcoSiPuo(s, t) {
        const g = this.g, io = this.turno, preso = io ? t - 16 : t + 16, pedone = g[s], suo = g[preso];
        g[s] = 0;
        g[preso] = 0;
        g[t] = pedone;
        const va = !this.attaccata(io ? this.reNero : this.reBianco, io ^ NERO);
        g[t] = 0;
        g[preso] = suo;
        g[s] = pedone;
        return va;
    }

    /** La casa del varco entra nell'impronta solo se la presa si puo' fare davvero, come nel motore delle regole. */
    varcoVale() {
        const s = this.varco;
        if (!s) return false;
        const pedone = PEDONE | this.turno, accanto = this.turno ? s - 16 : s + 16;
        return (this.g[accanto - 1] === pedone && this.alVarcoSiPuo(accanto - 1, s))
            || (this.g[accanto + 1] === pedone && this.alVarcoSiPuo(accanto + 1, s));
    }

    /** Fa una mossa uscita da genera() su questa stessa posizione. */
    muovi(m) {
        const g = this.g, n = this.n, io = this.turno;
        const da = m & 255, a = (m >> 8) & 255, preso = (m >> 16) & 15, promossa = (m >> 20) & 7, speciale = m >> 23;
        const p = g[da], tipo = p & 7;

        this.dirittiPrima[n] = this.diritti;
        this.varcoPrima[n] = this.varco;
        this.mezzePrima[n] = this.mezze;
        let alto = this.altoPrima[n] = this.alto, basso = this.bassoPrima[n] = this.basso;
        if (this.varco && this.varcoVale()) {
            alto ^= ZOBRIST.hi[ZOBRIST_EP + colonna(this.varco)];
            basso ^= ZOBRIST.lo[ZOBRIST_EP + colonna(this.varco)];
        }

        const arriva = promossa ? promossa | io : p;
        g[da] = 0;
        if (preso) {
            const dove = speciale === AL_VARCO ? (io ? a - 16 : a + 16) : a;
            g[dove] = 0;
            alto ^= Z_ALTI[preso * 192 + dove];
            basso ^= Z_BASSI[preso * 192 + dove];
            if (decisivo(preso)) this.decisivi--;
        }
        g[a] = arriva;
        alto ^= Z_ALTI[p * 192 + da] ^ Z_ALTI[arriva * 192 + a] ^ TURNO_ALTO;
        basso ^= Z_BASSI[p * 192 + da] ^ Z_BASSI[arriva * 192 + a] ^ TURNO_BASSO;
        if (promossa && !decisivo(promossa)) this.decisivi--;

        let diritti = this.diritti;
        if (tipo === RE) {
            if (io) this.reNero = a; else this.reBianco = a;
            diritti &= io ? 3 : 12;
            if (speciale === ARROCCO) {
                const torre = TORRE | io, era = a > da ? a + 1 : a - 2, va = a > da ? a - 1 : a + 1;
                g[era] = 0;
                g[va] = torre;
                alto ^= Z_ALTI[torre * 192 + era] ^ Z_ALTI[torre * 192 + va];
                basso ^= Z_BASSI[torre * 192 + era] ^ Z_BASSI[torre * 192 + va];
            }
        }
        diritti &= RESTANO[da] & RESTANO[a];
        if (diritti !== this.diritti) {
            alto ^= ARROCCHI_ALTI[this.diritti] ^ ARROCCHI_ALTI[diritti];
            basso ^= ARROCCHI_BASSI[this.diritti] ^ ARROCCHI_BASSI[diritti];
            this.diritti = diritti;
        }

        this.mezze = tipo === PEDONE || preso ? 0 : this.mezze + 1;
        this.turno = io ^ NERO;
        this.varco = 0;
        if (speciale === DOPPIO_PASSO) {
            this.varco = (da + a) >> 1;
            if (this.varcoVale()) {
                alto ^= ZOBRIST.hi[ZOBRIST_EP + colonna(a)];
                basso ^= ZOBRIST.lo[ZOBRIST_EP + colonna(a)];
            }
        }
        this.alto = alto;
        this.basso = basso;
        this.n = n + 1;
        this.strada[n + 1] = this.impronta();
    }

    /** Toglie la mossa appena fatta. */
    togli(m) {
        const g = this.g, n = --this.n, io = this.turno ^= NERO;
        const da = m & 255, a = (m >> 8) & 255, preso = (m >> 16) & 15, promossa = (m >> 20) & 7, speciale = m >> 23;
        const p = promossa ? PEDONE | io : g[a];

        g[a] = 0;
        g[da] = p;
        if (preso) {
            g[speciale === AL_VARCO ? (io ? a - 16 : a + 16) : a] = preso;
            if (decisivo(preso)) this.decisivi++;
        }
        if (promossa && !decisivo(promossa)) this.decisivi++;
        if ((p & 7) === RE) {
            if (io) this.reNero = da; else this.reBianco = da;
            if (speciale === ARROCCO) {
                g[a > da ? a - 1 : a + 1] = 0;
                g[a > da ? a + 1 : a - 2] = TORRE | io;
            }
        }
        this.diritti = this.dirittiPrima[n];
        this.varco = this.varcoPrima[n];
        this.mezze = this.mezzePrima[n];
        this.alto = this.altoPrima[n];
        this.basso = this.bassoPrima[n];
    }

    /** Passa il tratto senza muovere: solo per la potatura del tratto nullo, e mai sotto scacco. */
    passa() {
        const n = this.n;
        this.varcoPrima[n] = this.varco;
        this.mezzePrima[n] = this.mezze;
        this.altoPrima[n] = this.alto;
        this.bassoPrima[n] = this.basso;
        if (this.varco && this.varcoVale()) {
            this.alto ^= ZOBRIST.hi[ZOBRIST_EP + colonna(this.varco)];
            this.basso ^= ZOBRIST.lo[ZOBRIST_EP + colonna(this.varco)];
        }
        this.alto ^= TURNO_ALTO;
        this.basso ^= TURNO_BASSO;
        this.turno ^= NERO;
        this.varco = 0;
        this.mezze++;
        this.n = n + 1;
        this.strada[n + 1] = -1; // non e' una posizione della partita
    }

    riprendi() {
        const n = --this.n;
        this.turno ^= NERO;
        this.varco = this.varcoPrima[n];
        this.mezze = this.mezzePrima[n];
        this.alto = this.altoPrima[n];
        this.basso = this.bassoPrima[n];
    }

    /** La posizione e' alla terza volta, contando la partita giocata e la strada fatta fin qui? */
    ripetuta() {
        // Per rivedere una posizione servono almeno quattro semimosse senza prese ne' pedoni
        if (this.mezze < 4) return false;
        const io = this.impronta();
        let volte = this.partita.get(io) || 0;
        for (let i = this.n, fine = Math.max(1, this.n - this.mezze); i >= fine; i -= 2) if (this.strada[i] === io) volte++;
        return volte >= 3;
    }

    /** Nessuno puo' piu' dare matto: la stessa regola di insufficient_material(). */
    materialeInsufficiente() {
        if (this.decisivi) return false;
        let cavalli = 0, alfieri = 0, colori = 0;
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const tipo = this.g[casa(r, c)] & 7;
                if (tipo === CAVALLO) cavalli++;
                else if (tipo === ALFIERE) { alfieri++; colori |= 1 << ((r + c) & 1); }
            }
        }
        return cavalli ? cavalli === 1 && !alfieri : colori !== 3;
    }

    /** Una mossa come la vuole il resto del gioco. */
    static scrivi(m) {
        const promossa = (m >> 20) & 7;
        return { from: nome(m & 255), to: nome((m >> 8) & 255), promotion: promossa ? LETTERE[promossa] : undefined };
    }
}

/** Con uno di questi in gioco si puo' ancora dare matto: pedone, torre, donna. */
function decisivo(p) {
    const tipo = p & 7;
    return tipo === PEDONE || tipo === TORRE || tipo === DONNA;
}

/* I pezzi inchiodati della posizione che si sta guardando: si riempie e si svuota dentro genera(). */
const INCHIODATO = new Int8Array(192);
const LISTA_INCHIODATI = new Uint8Array(8);

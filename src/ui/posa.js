/**
 * DOVE STA LA CAMERA, SENZA LA SCENA (23.12.2026)
 *
 * Il conto delle inquadrature del menu, da solo. Lo usa il regista (tre/regia.js) quando la scena in 3D
 * c'e', e la foto dell'apertura (ui/foto.js) quando sta ancora arrivando: la foto deve cadere proprio dove
 * poi compare la scacchiera, quindi il conto e' uno solo. Qui three.js non entra: la foto non lo aspetta.
 */

export const GRADI = Math.PI / 180;

/** Porta un numero da un intervallo a un altro, senza uscirne. */
function porta(v, da, a, sotto, sopra) {
    return sotto + Math.max(0, Math.min(1, (v - da) / (a - da))) * (sopra - sotto);
}

/**
 * La distanza e lo spostamento che fanno stare la scacchiera dentro un riquadro.
 *
 * @param {number} az  da dove si guarda, in radianti (0 = dal Bianco)
 * @param {number} el  quanto si sta in alto
 * @param {number} fov  apertura verticale, in gradi
 * @param {number} aspetto  larghezza / altezza della tela
 * @param {{x0:number,x1:number,y0:number,y1:number}} s  il riquadro, da -1 a 1
 */
export function inquadra(az, el, fov, aspetto, s) {
    const t = Math.tan(fov * GRADI / 2), ce = Math.cos(el), se = Math.sin(el), ca = Math.cos(az), sa = Math.sin(az);
    const verso = [sa * ce, se, ca * ce], destra = [ca, 0, -sa], su = [-sa * se, ce, -ca * se];
    const punti = [];
    for (const x of [-4.58, 4.58]) for (const z of [-4.58, 4.58]) punti.push([x, -0.1, z]);
    for (const x of [-3.8, 3.8]) for (const z of [-3.7, 3.7]) punti.push([x, 1.35, z]);
    let dist = 18, r = null;
    for (let i = 0; i < 9; i++) {
        let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
        for (const p of punti) {
            const z = dist - (p[0] * verso[0] + (p[1] - 0.2) * verso[1] + p[2] * verso[2]);
            const x = (p[0] * destra[0] + p[2] * destra[2]) / (z * t * aspetto);
            const y = (p[0] * su[0] + (p[1] - 0.2) * su[1] + p[2] * su[2]) / (z * t);
            x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        r = { dist, sx: (s.x0 + s.x1) / 2 - (x0 + x1) / 2, sy: (s.y0 + s.y1) / 2 - (y0 + y1) / 2 };
        const k = Math.max((x1 - x0) / (s.x1 - s.x0), (y1 - y0) / (s.y1 - s.y0));
        if (Math.abs(k - 1) < 0.002) break;
        dist *= 1 + (k - 1) * 0.92;
    }
    return r;
}

/**
 * Le inquadrature del menu, sempre in movimento lento. u va da 0 a 1.
 * Tutte da sopra e tutte a fuoco: il titolare, 22.12.2026, sulla versione bassa e sfocata:
 * «non e' per niente chiaro qua». Il fuori fuoco resta solo sul re che cade.
 */
export const RIPRESE = [
    // Il campo largo, da sopra: si legge tutta la partita. Il suo primo istante e' la foto dell'apertura (foto.js)
    { dura: 11, posa: (u) => ({ az: (-24 + 20 * u) * GRADI, el: (50 + 5 * u) * GRADI, dist: 17.6 - 1.0 * u, tx: 0, ty: 0.2, tz: 0, fov: 30, fuoco: 0, apertura: 0 }) },
    // Il re e la donna del Bianco, da vicino
    { dura: 9, posa: (u) => ({ az: (30 - 14 * u) * GRADI, el: (34 + 4 * u) * GRADI, dist: 10.2 - 0.8 * u, tx: 0.3 - 0.4 * u, ty: 0.5, tz: 2.3, fov: 28, fuoco: 0, apertura: 0 }) },
    // Dall'alto, a piombo, che gira piano: il disegno della partita
    { dura: 9, posa: (u) => ({ az: (8 + 18 * u) * GRADI, el: (74 - 6 * u) * GRADI, dist: 17 - 1.0 * u, tx: 0, ty: 0, tz: 0, fov: 30, fuoco: 0, apertura: 0 }) },
    // Il re nero, da vicino
    { dura: 9, posa: (u) => ({ az: (16 - 26 * u) * GRADI, el: (36 + 3 * u) * GRADI, dist: 10.0 - 0.9 * u, tx: 0.3, ty: 0.5, tz: -2.0, fov: 28, fuoco: 0, apertura: 0 }) },
    // La pagina Info: il re bianco in c1, e i pezzi neri che l'hanno chiuso
    { dura: 12, posa: (u) => ({ az: (-34 + 18 * u) * GRADI, el: (38 + 4 * u) * GRADI, dist: 10.2 - 0.7 * u, tx: -1.2, ty: 0.4, tz: 2.1, fov: 28, fuoco: 0, apertura: 0 }) }
];
/** Quelle larghe tengono la scacchiera intera; le altre guardano da vicino. */
const LARGHE = [0, 2];
/** Da vicino si vedono almeno tante case, in largo e in alto: nel posto stretto di un telefono i pezzi riempivano tutto. */
const DA_VICINO = { larga: 5.2, alta: 4.3 };
/** Oltre questa distanza la scacchiera intera e' un francobollo, e poco piu' in la' finisce la scena (camera.far) e resta il nero. */
const TROPPO_LONTANA = 68;

/**
 * Dove sta la camera in una ripresa del menu, su uno schermo qualunque.
 *
 * @param {number} quale  la ripresa
 * @param {number} u  a che punto e', da 0 a 1
 * @param {number} aspetto  larghezza / altezza della tela
 * @param {{x0:number,x1:number,y0:number,y1:number}} s  il posto della scacchiera, da -1 a 1
 * @returns {object} la posa. `intera` dice se ci sta tutta la scacchiera
 */
export function posaDelMenu(quale, u, aspetto, s) {
    let posa = RIPRESE[quale].posa(u);
    const larga = (s.x1 - s.x0) * aspetto, alta = s.y1 - s.y0;
    if (LARGHE.includes(quale)) {
        // Intera nel suo posto, su qualunque schermo. Dove il posto e' alto si guarda piu' dall'alto, e lo riempie
        if (quale === 0) posa.el += porta(larga / alta, 1.25, 0.75, 0, 12) * GRADI;
        const k = inquadra(posa.az, posa.el, posa.fov, aspetto, s);
        if (k.dist < TROPPO_LONTANA) return { ...posa, dist: k.dist * (1.07 - 0.05 * u), sx: k.sx, sy: k.sy, intera: true };
        // Sui telefoni piccoli resta una striscia sottile: li' si guardano re e donna da vicino
        posa = RIPRESE[1].posa(u);
    }
    const t = Math.tan(posa.fov * GRADI / 2) * posa.dist;
    posa.dist *= Math.max(1, DA_VICINO.larga / (larga * t), DA_VICINO.alta / (alta * t));
    return { ...posa, sx: (s.x0 + s.x1) / 2, sy: (s.y0 + s.y1) / 2, intera: false };
}

/** Dove sta un rettangolo della pagina dentro un altro, da -1 a 1 (y1 e' in alto). */
export function riquadroIn(r, s) {
    return { x0: (s.left - r.left) / r.width * 2 - 1, x1: (s.right - r.left) / r.width * 2 - 1, y0: 1 - (s.bottom - r.top) / r.height * 2, y1: 1 - (s.top - r.top) / r.height * 2 };
}

/**
 * Le foto dell'apertura: il primo istante della home, su tre schermi di riferimento. `tela` e' la scena, `posto`
 * lo spazio che le parole lasciano alla scacchiera. Le fa uno script del banco di prova, con la scena vera: se
 * cambiano la prima ripresa, i pezzi, il tavolo o le luci, vanno rifatte (docs/ARCHITETTURA.md).
 */
export const FOTO = [
    // Il telefono in piedi, a tutto schermo
    { file: 'assets/apertura/alta.webp', tela: { left: 0, top: 0, width: 440, height: 832 }, posto: { left: 14, right: 426, top: 1, bottom: 558.5 } },
    // Il telefono con le barre del browser, e il tablet in piedi
    { file: 'assets/apertura/media.webp', tela: { left: 0, top: 0, width: 440, height: 672 }, posto: { left: 14, right: 426, top: 1, bottom: 398.5 } },
    // Il computer, e il telefono di lato
    { file: 'assets/apertura/larga.webp', tela: { left: 0, top: 0, width: 1800, height: 831 }, posto: { left: 200, right: 1232, top: 0, bottom: 739 } }
];

/** Dov'e' la camera nel primo istante della home. */
export const primaPosa = (tela, posto) => posaDelMenu(0, 0, tela.width / tela.height, riquadroIn(tela, posto));

/** La foto presa piu' o meno dalla stessa altezza: di sotto o di sopra, i pezzi sembrerebbero piu' lunghi o piu' corti. */
export function fotoPer(posa) {
    const quanto = (f) => Math.abs(primaPosa(f.tela, f.posto).el - posa.el);
    return FOTO.reduce((a, b) => (quanto(b) < quanto(a) ? b : a));
}

/**
 * Il piano del tavolo visto da una posa: la matrice (tre righe da tre) che porta il punto (x, z) del tavolo
 * sulla tela, in punti dall'angolo in alto a sinistra. E' lo stesso conto che la regia fa fare alla camera.
 */
export function pianoDelTavolo({ az, el, dist, tx, ty, tz, fov, sx, sy }, largo, alto) {
    const t = Math.tan(fov * GRADI / 2), a = largo / alto, ce = Math.cos(el), se = Math.sin(el), ca = Math.cos(az), sa = Math.sin(az);
    const riga = (d) => [d[0], d[2], -(tx * d[0] + ty * d[1] + tz * d[2])];
    const destra = riga([ca, 0, -sa]), su = riga([-sa * se, ce, -ca * se]), verso = riga([sa * ce, se, ca * ce]);
    const lontano = [-verso[0], -verso[1], dist - verso[2]];
    return [
        ...lontano.map((v, i) => largo / 2 * (destra[i] / (t * a) + (1 + sx) * v)),
        ...lontano.map((v, i) => alto / 2 * ((1 - sy) * v - su[i] / t)),
        ...lontano
    ];
}

/**
 * Come si mette una foto perche' il suo tavolo cada su quello della scena: tre righe per il foglio di stile.
 * Le misure sono quelle con cui si vedra': se a rimpicciolirla fosse la matrice, i bordi verrebbero a scalini
 * e su un telefono la foto larga occuperebbe cinquanta megabyte.
 */
export function sovrapponi(foto, posa, tela) {
    const sua = primaPosa(foto.tela, foto.posto), alto = tela.height / posa.dist * sua.dist, largo = alto * foto.tela.width / foto.tela.height;
    const [a, b, c, d, e, f, g, h, i] = pianoDelTavolo(sua, largo, alto);
    const indietro = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
    const qui = pianoDelTavolo(posa, tela.width, tela.height), m = [];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) m.push(qui[r * 3] * indietro[k] + qui[r * 3 + 1] * indietro[3 + k] + qui[r * 3 + 2] * indietro[6 + k]);
    const [n11, n12, n13, n21, n22, n23, n31, n32, n33] = m.map((v) => v / m[8]);
    return { width: largo + 'px', height: alto + 'px', transform: `matrix3d(${[n11, n21, 0, n31, n12, n22, 0, n32, 0, 0, 1, 0, n13, n23, 0, n33].join(', ')})` };
}

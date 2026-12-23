/**
 * IL REGISTA
 *
 * Decide dove sta la camera, dove guarda e cosa e' a fuoco. Tre regole:
 *
 * 1. Quando tocca a chi gioca la camera sta ferma: si pensa, non si guarda un film.
 * 2. Quando muove l'altro la camera accompagna il pezzo e poi torna al suo posto.
 * 3. Il cinema vero sta dove non disturba: nel menu, sulle prese importanti, sul matto.
 *
 * Chi ha chiesto al telefono «meno movimento» ha una camera ferma, sempre.
 */

import * as THREE from '../../assets/vendor/three-0.169.0.module.min.js';

const GRADI = Math.PI / 180;
const CAMPI = ['az', 'el', 'dist', 'tx', 'ty', 'tz', 'fov', 'sx', 'sy', 'fuoco', 'apertura'];

/** Una molla senza rimbalzo: parte piano, arriva piano. */
function molla(m, meta, tempo, dt) {
    const w = 2 / Math.max(0.0001, tempo), x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const d = m.v - meta, t = (m.vel + w * d) * dt;
    m.vel = (m.vel - w * t) * e;
    m.v = meta + (d + t) * e;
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
const RIPRESE = [
    // Il campo largo, da sopra: si legge tutta la partita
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
/** Le prime quattro girano nella home; le altre pagine ne hanno una, e restano su quella. */
const GIRO = 4;
/** Quelle larghe tengono la scacchiera intera; le altre guardano da vicino. */
const LARGHE = [0, 2];
/** Da vicino si vedono almeno tante case, in largo e in alto: nel posto stretto di un telefono i pezzi riempivano tutto. */
const DA_VICINO = { larga: 5.2, alta: 4.3 };
/** Lo stesso per il re a terra, nella pagina della fine: lui, e chi gli sta vicino. */
const RE_A_TERRA = { larga: 4.2, alta: 3.3 };
/** Oltre questa distanza la scacchiera intera e' un francobollo, e poco piu' in la' finisce la scena (camera.far) e resta il nero. */
const TROPPO_LONTANA = 68;

export function creaRegia({ camera, calmo }) {
    const m = {}; for (const c of CAMPI) m[c] = { v: 0, vel: 0 };
    const posa = { az: 0, el: 50 * GRADI, dist: 18, tx: 0, ty: 0.2, tz: 0, fov: 30, sx: 0, sy: 0, fuoco: 0, apertura: 0 };
    let riquadro = { x0: -0.9, x1: 0.9, y0: -0.9, y1: 0.9 }, aspetto = 1.6, stretto = false;
    let modo = 'menu', lato = 0, tempoMolla = 0.55, ripresa = 0, oraRipresa = 0, pronto = false, taglio = 0, apre = true;
    let ferma = null;                                // la ripresa della pagina aperta; null nella home, dove girano tutte
    let spinta = null;                               // { x, z, quanto, resta, giu }
    const mano = { az: 0, el: 0, zoom: 1 };          // quello che ha girato chi gioca
    let scossa = 0, quadro = null;
    let pagina = false, arrivata = null;             // la pagina della fine: il re va nel posto che lascia. E da quando

    /** Il posto di chi gioca: alto quanto basta per leggere tutte le case. */
    function posto() {
        const larga = (riquadro.x1 - riquadro.x0) * aspetto / (riquadro.y1 - riquadro.y0);
        const el = THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(larga, 0.85, 1.6, 67, 60), 60, 67) * GRADI;   // piu' in basso il re copre il pedone che ha dietro
        const k = inquadra(lato * Math.PI, el, 30, aspetto, riquadro);
        return { az: lato * Math.PI, el, dist: k.dist, tx: 0, ty: 0.2, tz: 0, fov: 30, sx: k.sx, sy: k.sy, fuoco: 0, apertura: 0 };   // tutto a fuoco: si deve leggere
    }

    function calcola(tempo, dt) {
        if (modo === 'menu') {
            const quale = calmo() ? ferma || 0 : ripresa, r = RIPRESE[quale];
            // Dove l'inquadratura non cambia, va e torna piano; nella home si va fino in fondo e si taglia
            const u = calmo() ? 0.6 : ferma === null ? Math.min(1, oraRipresa / r.dura) : 0.5 - 0.5 * Math.cos(Math.PI * oraRipresa / r.dura);
            Object.assign(posa, r.posa(u));
            posa.sx = (riquadro.x0 + riquadro.x1) / 2; posa.sy = (riquadro.y0 + riquadro.y1) / 2;
            const larga = (riquadro.x1 - riquadro.x0) * aspetto, alta = riquadro.y1 - riquadro.y0;
            if (LARGHE.includes(quale)) {
                // Intera nel suo posto, su qualunque schermo. Dove il posto e' alto si guarda piu' dall'alto, e lo riempie
                if (quale === 0) posa.el += THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(larga / alta, 1.25, 0.75, 0, 12), 0, 12) * GRADI;
                const k = inquadra(posa.az, posa.el, posa.fov, aspetto, riquadro);
                if (k.dist < TROPPO_LONTANA) { posa.dist = k.dist * (1.07 - 0.05 * u); posa.sx = k.sx; posa.sy = k.sy; return; }
                // Sui telefoni piccoli resta una striscia sottile: li' si guardano re e donna da vicino
                Object.assign(posa, RIPRESE[1].posa(u));
            }
            const t = Math.tan(posa.fov * GRADI / 2) * posa.dist;
            posa.dist *= Math.max(1, DA_VICINO.larga / (larga * t), DA_VICINO.alta / (alta * t));
            return;
        }
        quadro = quadro || posto();
        Object.assign(posa, quadro);
        if (modo === 'fine' && finale) {
            // Fatto posto alla pagina la camera non gira piu': li' si legge, e accanto va un video
            if (pagina && arrivata === null) { arrivata = tempo; tempoMolla = 0.42; }
            const f = finale(pagina ? arrivata : tempo); Object.assign(posa, f);
            if (!pagina) return;
            // Nella patta non cade nessuno: si vede la scacchiera, tutta, anche girata di fianco
            if (f.ampia) { const k = inquadra(posa.az, posa.el, posa.fov, aspetto, riquadro); posa.dist = k.dist * 1.02; posa.sx = k.sx; posa.sy = k.sy; return; }
            posa.sx = (riquadro.x0 + riquadro.x1) / 2; posa.sy = (riquadro.y0 + riquadro.y1) / 2;
            const t = Math.tan(posa.fov * GRADI / 2) * posa.dist;
            posa.dist *= Math.max(1, RE_A_TERRA.larga / ((riquadro.x1 - riquadro.x0) * aspetto * t), RE_A_TERRA.alta / ((riquadro.y1 - riquadro.y0) * t));
            return;
        }
        posa.az += mano.az;
        posa.el = THREE.MathUtils.clamp(posa.el + mano.el, 14 * GRADI, 88 * GRADI);
        // Girata a mano, la scacchiera resta tutta nel suo posto: prima, da basso, usciva di lato
        if (Math.abs(mano.az) > 0.02 || Math.abs(mano.el) > 0.02) {
            const k = inquadra(posa.az, posa.el, posa.fov, aspetto, riquadro), quanto = THREE.MathUtils.smoothstep(Math.max(Math.abs(mano.az), Math.abs(mano.el)), 0.02, 0.30);
            posa.dist += (Math.min(k.dist, quadro.dist * 1.3) - posa.dist) * quanto; posa.sx += (k.sx - posa.sx) * quanto; posa.sy += (k.sy - posa.sy) * quanto;
        }
        posa.dist *= mano.zoom;
        if (spinta && !calmo()) {
            const k = spinta.quanto;
            posa.tx += spinta.x * k * 1.5; posa.tz += spinta.z * k * 1.5; posa.dist *= 1 - k;
            posa.el -= k * 0.35;
            if (tempo > spinta.fino) spinta = null;
        }
    }
    let finale = null;

    /**
     * Il lato da cui il re che cade non sta dietro a un altro pezzo. Si parte da quello piu'
     * bello (poco di lato, bassa) e ci si allontana solo se qualcuno copre.
     */
    function latoLibero(x, z, da, verso, vicini) {
        let meglio = null;
        for (const alza of [21, 28, 36]) for (let giro = -1.9; giro <= 1.9; giro += 0.12) {
            const az = da + verso * (giro + 0.06), s = Math.sin(az), c = Math.cos(az), sale = Math.tan(alza * GRADI);
            let costo = Math.abs(giro - 0.42) * 0.30 + (alza - 21) * 0.022;
            for (const v of vicini) {
                const dx = v.x - x, dz = v.z - z, davanti = dx * s + dz * c, fianco = Math.abs(dx * c - dz * s);
                if (davanti < 0.2 || davanti > 7) continue;
                const copre = Math.min(1, Math.max(0, v.raggio + 0.85 - fianco) / 0.85), spunta = Math.min(1, Math.max(0, v.alto - 0.05 - davanti * sale) / 0.8);
                costo += copre * spunta * 1.6;
            }
            if (!meglio || costo < meglio.costo) meglio = { giro, alza, costo };
        }
        return meglio;
    }

    const asse = new THREE.Vector3();
    return {
        get modo() { return modo; },
        /** Dove deve stare la scacchiera, da -1 a 1, e la forma della tela. */
        misura(s, a, fine = false) { riquadro = s; aspetto = a; stretto = a < 1; quadro = null; pagina = fine; if (!fine) arrivata = null; },
        /** @param {0|1} v  0 = si guarda dal Bianco, 1 = dal Nero */
        lato(v) { if (v === lato) return; lato = v; quadro = null; mano.az = 0; mano.el = 0; tempoMolla = 0.62; },
        menu() { if (modo === 'menu') return; modo = 'menu'; ripresa = ferma === null ? 0 : ferma; oraRipresa = 0; apre = false; finale = null; spinta = null; mano.az = mano.el = 0; mano.zoom = 1; tempoMolla = 1.1; },
        /**
         * Una pagina del menu e' stata aperta: la camera ci va, con un movimento solo.
         * @param {number|null} quale  la sua ripresa; null nella home, dove girano una dopo l'altra
         */
        pagina(quale) {
            if (quale === ferma) return;
            ferma = quale; ripresa = quale === null ? 0 : quale; oraRipresa = 0; apre = false; tempoMolla = 0.7;
        },
        partita() { if (modo === 'partita') return; const dalMenu = modo === 'menu'; modo = 'partita'; finale = null; quadro = null; tempoMolla = dalMenu ? 0.85 : 0.6; },
        /**
         * Il finale: la camera scende sul re caduto e gli gira intorno, dal lato da cui si vede.
         * @param {{x: number, z: number, raggio: number, alto: number}[]} [vicini]  chi e' ancora in piedi
         * @returns {number} da che parte guardera' la camera
         */
        fine(x, z, tempo, ampia, vicini = []) {
            modo = 'fine'; tempoMolla = 1.0; spinta = null;
            const da = m.az.v, verso = Math.abs(x) < 0.6 ? 1 : -Math.sign(x) * (Math.cos(da) > 0 ? 1 : -1);
            if (calmo()) { finale = null; modo = 'partita'; return da; }
            const scelta = ampia ? { giro: 0.42, alza: 21 } : latoLibero(x, z, da, verso, vicini);
            finale = (t) => {
                const u = t - tempo;
                return {
                    az: da + verso * (scelta.giro + Math.min(u, 60) * 0.028), el: (ampia ? 40 : scelta.alza) * GRADI, dist: ampia ? quadro.dist * 0.92 : (stretto ? 11 : 8.4) - Math.min(u, 6) * 0.12,
                    tx: ampia ? 0 : x * 0.94, ty: ampia ? 0.2 : 0.42, tz: ampia ? 0 : z * 0.94, fov: 28, fuoco: 0, apertura: ampia ? 0.6 : 3.4, ampia
                };
            };
            return da + verso * (scelta.giro + 0.06);
        },
        /** La camera va un poco verso una casa e poi torna. */
        spingi(x, z, quanto, tempo, dura) { if (modo !== 'partita') return; spinta = { x: x / 4.5, z: z / 4.5, quanto, fino: tempo + dura }; tempoMolla = Math.max(tempoMolla, 0.34); },
        scuoti(v) { if (!calmo()) scossa = Math.max(scossa, v); },
        gira(dx, dy) { mano.az -= dx; mano.el = THREE.MathUtils.clamp(mano.el + dy, -40 * GRADI, 40 * GRADI); tempoMolla = 0.12; },
        zoom(k) { mano.zoom = THREE.MathUtils.clamp(mano.zoom * k, 0.45, 1); tempoMolla = 0.16; },
        rimetti() { mano.az = mano.el = 0; mano.zoom = 1; tempoMolla = 0.45; },
        get girata() { return Math.abs(mano.az) > 0.02 || Math.abs(mano.el) > 0.02 || Math.abs(mano.zoom - 1) > 0.02; },
        /** Girata davvero, non solo ingrandita. */
        get storta() { return Math.abs(mano.az) > 0.02 || Math.abs(mano.el) > 0.02; },
        /** Per le prove: va a una ripresa del menu. */
        __salta(i) { ferma = null; ripresa = i % GIRO; oraRipresa = 0; pronto = 'taglia'; apre = true; },
        /** Durante una partita: quanto e' buio fra un'inquadratura e l'altra del menu (0..1). */
        get taglio() { return taglio; },
        passo(dt, tempo) {
            if (modo === 'menu' && !calmo()) {
                oraRipresa += dt;
                const dura = RIPRESE[ripresa].dura;
                // Il buio fra una ripresa e l'altra c'e' solo dove si gira da soli: nelle altre pagine la camera viaggia, e si vede
                taglio = Math.max(ferma === null ? THREE.MathUtils.smoothstep(oraRipresa, dura - 0.7, dura) : 0, apre ? 1 - THREE.MathUtils.smoothstep(oraRipresa, 0, 0.8) : 0, apre ? 0 : taglio - dt * 2.5);
                if (ferma === null && oraRipresa >= dura) { ripresa = (ripresa + 1) % GIRO; oraRipresa = 0; pronto = 'taglia'; apre = true; }
            } else taglio = Math.max(0, taglio - dt * 2.5);
            calcola(tempo, dt);
            // Si gira sempre per la strada piu' corta
            if (pronto === true && modo !== 'fine') { const giro = Math.round((m.az.v - posa.az) / (2 * Math.PI)); posa.az += giro * 2 * Math.PI; }
            for (const c of CAMPI) {
                if (pronto !== true || calmo()) { m[c].v = posa[c]; m[c].vel = 0; continue; }
                molla(m[c], posa[c], modo === 'menu' ? THREE.MathUtils.lerp(tempoMolla, 0.25, THREE.MathUtils.smoothstep(oraRipresa, 1.2, 3)) : tempoMolla, dt);
            }
            pronto = true;
            if (modo === 'partita' && !spinta) tempoMolla += (0.42 - tempoMolla) * Math.min(1, dt * 0.8);

            scossa *= Math.exp(-dt * 7);
            const e = m.el.v + Math.sin(tempo * 61) * scossa * 0.010, a = m.az.v + Math.sin(tempo * 47 + 1) * scossa * 0.008;
            camera.fov = m.fov.v; camera.near = Math.max(0.3, m.dist.v * 0.12); camera.far = 80; camera.aspect = aspetto;
            asse.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
            camera.position.set(m.tx.v, m.ty.v, m.tz.v).addScaledVector(asse, m.dist.v);
            camera.up.set(-Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e));
            camera.lookAt(m.tx.v, m.ty.v, m.tz.v);
            camera.updateProjectionMatrix();
            // Lo spostamento del quadro, come una lente decentrabile: la prospettiva non si storce
            camera.projectionMatrix.elements[8] = -m.sx.v; camera.projectionMatrix.elements[9] = -m.sy.v;
            camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
            camera.updateMatrixWorld();
        },
        get fermo() { return CAMPI.every((c) => Math.abs(m[c].vel) < (arrivata === null ? 0.010 : 0.035)) && scossa < 0.01; },
        get fuoco() { return m.dist.v + m.fuoco.v; },
        get apertura() { return m.apertura.v; },
        get centro() { return { x: (riquadro.x0 + riquadro.x1) / 4 + 0.5, y: (riquadro.y0 + riquadro.y1) / 4 + 0.5 }; }
    };
}

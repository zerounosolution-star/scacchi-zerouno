/**
 * LA SCENA
 *
 * Tiene insieme tutto: disegna, muove i pezzi, chiama il regista, le luci e i suoni.
 * Non conosce le regole degli scacchi e non tocca la partita: riceve una «lettura»
 * della scacchiera vera (la fa src/tre/avvio.js) e la mette in scena.
 */

import * as THREE from '../../assets/vendor/three-0.169.0.module.min.js';
import { assegna, centro, casaIn, postoPreso, VALORE } from './mosse.js';
import { SERIE, PUNTA, caricaForme, caricaImmagine, legno } from './pezzi.js';
import { creaTavolo } from './tavolo.js';
import { creaLuci } from './luci.js';
import { creaRegia } from './regia.js';
import { creaLente, PASSATE } from './lente.js';
import { creaSuono } from './suono.js';

const RAGGIO = { P: 0.27, N: 0.33, B: 0.31, R: 0.33, Q: 0.36, K: 0.37 };
const PEZZI_MASSIMI = 40;

const dolce = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const caso = (() => { let s = 20261222; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

/**
 * Che cosa puo' permettersi questo dispositivo: 0 = il minimo, 2 = tutto. -1 = niente 3D.
 * Non si indovina per sempre: scena.js misura e, se serve, cala da sola.
 */
export function quantoPuo(renderer) {
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const scheda = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (/swiftshader|llvmpipe|software|basic render/i.test(scheda)) return { livello: -1, scheda };
    if (/nvidia|geforce|radeon|\bamd\b|intel.*(iris|arc)|apple/i.test(scheda)) return { livello: 2, scheda };
    return { livello: 1, scheda };
}

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.tela
 * @param {() => boolean} o.suoniAccesi
 * @param {() => boolean} o.calmo       vero se la persona vuole meno movimento
 * @param {number} [o.livello]          forzato, per le prove
 * @param {number} [o.campioni]         quanto si lisciano i bordi, per le prove
 * @param {() => void} [o.troppoLento]  il dispositivo non ce la fa
 */
export async function creaScena({ tela, suoniAccesi, calmo, livello: voluto, campioni = 4, provaLente = {}, troppoLento = () => {} }) {
    const renderer = new THREE.WebGLRenderer({ canvas: tela, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    const { livello: capace, scheda } = quantoPuo(renderer);
    const livello = voluto ?? capace;
    if (livello < 0) { renderer.dispose(); throw new Error('niente scheda video: ' + scheda); }
    const fine = livello === 2;

    renderer.setClearColor(0x0a0705, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    renderer.info.autoReset = false;

    const scena = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1.6, 1, 80);
    const [forme, grana] = await Promise.all([caricaForme(), caricaImmagine('grana.png', { colore: false, ripeti: true })]);
    const tavolo = creaTavolo(scena, { fine, pezziMassimi: PEZZI_MASSIMI });
    const luci = creaLuci(scena, renderer, { ombra: livello >= 1 ? 2048 : 1024 });
    const regia = creaRegia({ camera, calmo });
    const suono = creaSuono({ acceso: suoniAccesi });
    const lente = livello >= 1 ? creaLente(renderer, { campioni, profondo: true, ...provaLente }) : null;

    /* ---------------------------------------------------------------- */
    /* I pezzi                                                            */
    /* ---------------------------------------------------------------- */

    const pezzi = [];           // tutti quelli che esistono, anche quelli presi
    let temaOra = 'classic', prossimoId = 1, tempo = 0, ritmo = 1, ritmoMeta = 1;

    function vesti(p) {
        const s = SERIE[temaOra], u = p.mesh.material.userData.u, [a, b] = s[p.colore];
        u.uChiaro.value.set(a); u.uScuro.value.set(b); u.uAnelli.value = s.anelli * (p.colore === 'b' ? 0.75 : 1);
        u.uPunta.value.set(...PUNTA[p.tipo]); u.uTinta.value.set(s.punta[p.colore]); u.uChiari.value = p.colore === 'w' ? 1 : 0;
        p.mesh.material.roughness = s.ruvido[p.colore] + (livello >= 1 ? 0.08 : 0);
        p.mesh.material.clearcoat = s.vernice[p.colore];
        p.mesh.material.clearcoatRoughness = p.colore === 'w' ? 0.40 : 0.16;
    }

    function nasci(chiave, casa) {
        const [colore, tipo] = chiave, mat = legno(grana, {}, livello >= 1), mesh = new THREE.Mesh(forme[tipo], mat);
        mat.userData.u.uSeme.value.set(caso(), caso(), caso(), caso() * 6.28);
        mesh.castShadow = mesh.receiveShadow = true;
        const p = { id: prossimoId++, chiave, colore, tipo, casa, mesh, raggio: RAGGIO[tipo], suolo: 0, inPiedi: true, anima: null, su: 0, suMeta: 0, giro: 0, storto: { x: (caso() - 0.5) * 0.035, z: (caso() - 0.5) * 0.035 }, acceso: 0, accesoMeta: 0 };
        // I cavalli guardano verso il centro e un po' avanti, gli alfieri tengono la tacca di fianco:
        // di profilo si riconoscono subito, dal posto del Bianco e da quello del Nero
        const avanti = colore === 'w' ? Math.PI : 0;
        p.versoCasa = (c) => avanti + (tipo === 'N' ? (centro(c).x < 0 ? -1 : 1) * (colore === 'w' ? 1 : -1) * 1.12 : tipo === 'B' ? (centro(c).x < 0 ? 1 : -1) * (colore === 'w' ? 1 : -1) * 1.22 : 0) + (caso() - 0.5) * (tipo === 'N' || tipo === 'B' ? 0.16 : tipo === 'P' ? 6 : 0.5);
        p.giro = casa ? p.versoCasa(casa) : 0;
        vesti(p); scena.add(mesh); pezzi.push(p);
        if (casa) appoggia(p, casa);
        return p;
    }
    function dove(p, casa) { const c = centro(casa); return { x: c.x + p.storto.x, z: c.z + p.storto.z }; }
    function appoggia(p, casa) { const d = dove(p, casa); p.mesh.position.set(d.x, 0, d.z); p.mesh.rotation.set(0, p.giro, 0); p.suolo = 0; p.inPiedi = true; p.mesh.scale.setScalar(1); p.mesh.visible = true; }
    /**
     * Il filo d'oro intorno al pezzo che si sta muovendo, chiunque lo muova: e' lo stesso pezzo
     * disegnato un poco piu' grande, da dietro. Largo uguale a ogni distanza. Prima passa una
     * sagoma che non si vede e chiude tutto l'interno: resta solo il bordo di fuori, e il filo
     * non entra nella criniera del cavallo o fra gli anelli della base. La sagoma sta attaccata
     * all'occhio: la lente lo sa, e non la prende per una cosa fuori fuoco.
     */
    const sagoma = new THREE.Mesh(forme.P, new THREE.ShaderMaterial({
        transparent: true, colorWrite: false, depthFunc: THREE.AlwaysDepth,
        vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = -0.9999 * gl_Position.w; }',
        fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }'
    }));
    sagoma.frustumCulled = false; sagoma.renderOrder = 90;
    const filoOro = new THREE.Mesh(forme.P, new THREE.ShaderMaterial({
        side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uLargo: { value: 0 }, uSchermo: { value: new THREE.Vector2(1, 1) } },
        vertexShader: `uniform float uLargo; uniform vec2 uSchermo; void main() {
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal);
            p.xy += normalize(n.xy + 1e-5) * uLargo * 2.0 / uSchermo * p.w; gl_Position = p; }`,
        fragmentShader: 'void main() { gl_FragColor = vec4(1.9, 0.62, 0.03, 1.0); }'
    }));
    filoOro.frustumCulled = false; filoOro.renderOrder = 91; sagoma.add(filoOro); sagoma.visible = false;
    let cerchiato = null, cerchiatoFino = 0, larghezzaFilo = 0;
    /** @param {number} [secondi]  per quanto resta; senza, finche' non lo si toglie */
    function cerchia(p, secondi = Infinity) {
        if (p && p !== cerchiato) { cerchiato = p; sagoma.geometry = filoOro.geometry = p.mesh.geometry; p.mesh.add(sagoma); larghezzaFilo = 0; }
        cerchiatoFino = p ? tempo + secondi : 0;
    }

    const vivo = (id) => pezzi.find((p) => p.id === id);
    /** Da che orecchio si sente: dove sta il punto sullo schermo. */
    const panDi = (x, z) => { v3.set(x, 0, z).project(camera); return Math.max(-0.7, Math.min(0.7, v3.x * 0.8)); };
    const v3 = new THREE.Vector3(), asseMossa = new THREE.Vector3(), quat = new THREE.Quaternion(), quatGiro = new THREE.Quaternion(), SU = new THREE.Vector3(0, 1, 0);

    /**
     * Un movimento: dalla posizione di adesso a un'altra, con l'arco di una mano che
     * alza, porta e posa. `eventi` e' una lista di [quando (0..1), cosa fare].
     */
    function muovi(p, { x, y = 0, z }, { dura, arco = 0.3, ritardo = 0, eventi = [], giro = p.giro, tuffo = 1, poi = null }) {
        const da = p.mesh.position.clone(), giroDa = p.giroOra ?? p.giro, dist = Math.hypot(x - da.x, z - da.z);
        asseMossa.set(z - da.z, 0, -(x - da.x)); if (dist > 0.001) asseMossa.divideScalar(dist);
        const asse = asseMossa.clone(), fatti = new Set(), inclina = Math.min(0.16, 0.05 + dist * 0.018) * tuffo;
        let giroMeta = giro; giroMeta += Math.round((giroDa - giro) / (2 * Math.PI)) * 2 * Math.PI;
        p.su = 0; p.suolo = Math.min(da.y, y);
        p.anima = {
            t: -ritardo, dura,
            passo(k) {
                // Si alza nel primo quarto, si posa negli ultimi due decimi: il mezzo e' il viaggio
                const via = dolce(THREE.MathUtils.clamp((k - 0.06) / 0.84, 0, 1));
                const alza = THREE.MathUtils.smoothstep(k, 0, 0.30) * (1 - Math.pow(THREE.MathUtils.clamp((k - 0.66) / 0.34, 0, 1), 1.7));
                p.mesh.position.set(da.x + (x - da.x) * via, Math.max(0, da.y + (y - da.y) * via + arco * alza), da.z + (z - da.z) * via);
                p.suolo = k > 0.5 ? y : Math.min(da.y, 0) || p.suolo;
                const piega = inclina * Math.sin(Math.PI * Math.min(1, k * 1.05)) * Math.sign(0.62 - k) * Math.min(1, Math.abs(0.62 - k) * 4);
                p.giroOra = giroDa + (giroMeta - giroDa) * via;
                quat.setFromAxisAngle(asse, piega); quatGiro.setFromAxisAngle(SU, p.giroOra); p.mesh.quaternion.copy(quat.multiply(quatGiro));
                for (const [quando, cosa] of eventi) if (k >= quando && !fatti.has(cosa)) { fatti.add(cosa); cosa(); }
            },
            fine() { p.giro = giro; p.giroOra = undefined; p.suolo = y; p.mesh.position.set(x, y, z); p.mesh.rotation.set(0, giro, 0); if (poi) poi(); }
        };
    }

    /** Il posto di un pezzo preso. A schermo intero quelli presi da chi guarda partono dal lato lontano, lontano dai comandi. */
    const posaDi = (p) => postoPreso(p.colore, p.lato, stretto, intero && p.colore === (daNero ? 'w' : 'b'));
    function rimettiALato(quali = pezzi) {
        for (const p of quali) if (p.lato !== undefined && !p.anima) { const d = posaDi(p); p.mesh.position.x = d.x; p.mesh.position.z = d.z; }
        tavolo.contatti.aggiorna(pezzi); renderer.shadowMap.needsUpdate = true;
    }

    /** Il pezzo preso va a lato, al suo posto nella fila. */
    function mettiALato(p, { ritardo = 0, dura = 0.85, suona = true, colpo = null } = {}) {
        const n = pezzi.filter((q) => q !== p && q.casa === null && q.colore === p.colore && q.lato !== undefined).map((q) => q.lato);
        let i = 0; while (n.includes(i)) i++;
        p.casa = null; p.lato = i; p.suMeta = 0; p.accesoMeta = 0;
        const d = posaDi(p);
        muovi(p, { x: d.x, y: tavolo.suolo, z: d.z }, {
            // Se intanto lo schermo e' cambiato, si posa dov'e' il suo posto adesso
            dura, ritardo, arco: 1.15, tuffo: 2.2, giro: p.giro + (p.colore === 'w' ? 1.4 : -1.4), poi: () => rimettiALato([p]),
            eventi: [...(colpo ? [[0, colpo]] : []), [0.97, () => { if (suona) suono.suona('aLato', { tipo: p.tipo, pan: panDi(d.x, d.z) }); }]]
        });
    }

    /* ---------------------------------------------------------------- */
    /* La lettura: cosa dice la scacchiera vera                            */
    /* ---------------------------------------------------------------- */

    let letta = null, trascinato = null, finita = null, daNero = false, intero = false;

    /**
     * @param {object} l
     * @param {Object<string,string>} l.posizione   { e4: 'wP', ... }
     * @param {{from:?string,to:?string}} l.ultima
     * @param {Object<string,string[]>} l.segni     nome del segno -> case
     * @param {'w'|'b'} l.basso      il colore in basso
     * @param {'w'|'b'} l.turno
     * @param {number} l.mosse       quante mosse si sono fatte
     * @param {'menu'|'partita'} l.vista
     * @param {string} l.tema
     * @param {boolean} l.mia        vero se l'ultima mossa l'ha fatta chi sta qui
     * @param {boolean} l.rivedi     vero mentre si riguarda una mossa passata
     */
    function aggiorna(l) {
        const prima = letta; letta = l; chiamata = true;   // chi tocca vede subito la risposta, anche se si stava riposando
        if (l.tema !== temaOra) { temaOra = l.tema; pezzi.forEach(vesti); tavolo.tema(l.tema).then(sveglia).catch(() => {}); }
        const nuova = !prima || (l.mosse === 0 && prima.mosse > 0) || prima.vista !== l.vista && l.vista === 'partita' && l.mosse === 0;
        if (nuova || (finita && l.mosse !== finita.mosse)) rialza();

        const cosa = assegna(pezzi.filter((p) => p.casa !== null || p.lato !== undefined), l.posizione, l.ultima);
        const quante = cosa.spostati.length + cosa.presi.length + cosa.tornati.length + cosa.nati.length;
        if (!prima) { metti(l.posizione); } else if (quante) metteInScena(cosa, l, quante);

        segna(l);
        const scelta = l.segni.scelto && l.segni.scelto[0];
        for (const p of pezzi) { p.suMeta = p.casa && p.casa === scelta && p !== trascinato ? 0.30 : 0; p.accesoMeta = p.casa && p.casa === scelta ? (p.colore === 'w' ? 0.04 : 0.5) : 0; }
        const inMano = trascinato || (scelta && pezzi.find((p) => p.casa === scelta));
        if (inMano) cerchia(inMano); else if (cerchiatoFino === Infinity) cerchia(null);

        // La luce: che ora e', e da che parte pende
        const nelMenu = l.vista === 'menu';
        if (!finita) { luci.ora(nelMenu ? 0.08 : Math.min(1, l.mosse / 64), prima ? 2.6 : 0.01); luci.turno(nelMenu ? 0 : l.turno === 'w' ? 1 : -1); luci.buio(0); }
        const re = l.segni.scacco && l.segni.scacco[0];
        if (re && !finita) { const c = centro(re); luci.accendi(c.x, c.z, 1); } else if (!finita) luci.spegni();

        luci.finestra(nelMenu ? 0.2 : 0.12); luci.gioco(1);   // anche nel menu: niente ombre a macchie sui pezzi
        if (nelMenu) regia.menu(); else if (!finita) { if (regia.modo === 'menu') suono.suona('sipario'); regia.partita(); }
        const nero = l.basso === 'b' && !nelMenu;
        if (nero !== daNero) { daNero = nero; if (intero) rimettiALato(); }
        regia.lato(nero ? 1 : 0);
        if (!prima) luci.subito();
        sveglia();
    }

    function segna(l) {
        const casi = Object.fromEntries(Object.entries(l.segni).map(([k, v]) => [k, new Set(v)]));
        // A partita finita il rosso dello scacco se ne va: accanto al re caduto sembrerebbe altro
        if (finita) delete casi.scacco;
        tavolo.segni.imposta((c, nome) => casi[nome] ? casi[nome].has('abcdefgh'[c & 7] + ((c >> 3) + 1)) : false);
    }

    function metti(posizione) { for (const [casa, chiave] of Object.entries(posizione)) nasci(chiave, casa); }

    function metteInScena(cosa, l, quante) {
        const una = quante <= 3 && cosa.spostati.length >= 1 && cosa.spostati.length <= 2;
        const veloce = !una || l.rivedi, daMano = trascinato;
        trascinato = null;

        const [mossa] = [...cosa.spostati].sort((a, b) => (l.ultima && a.a === l.ultima.to ? -1 : 0) - (l.ultima && b.a === l.ultima.to ? -1 : 0));
        const pMossa = mossa && vivo(mossa.id), aMano = pMossa && pMossa === daMano;
        // Chi si muove resta cerchiato fino a quando e' posato, e un attimo ancora
        if (pMossa && una && !l.rivedi) cerchia(pMossa, 1.5);
        const presa = una && cosa.presi.length === 1 ? vivo(cosa.presi[0].id) : null;
        const grossa = presa && VALORE[presa.tipo] >= 5;
        const scacco = Boolean(l.segni.scacco && l.segni.scacco.length);
        const altrui = una && !l.mia && !l.rivedi;

        for (const s of cosa.spostati) {
            const p = vivo(s.id), c = dove(p, s.a), arrocco = una && cosa.spostati.length === 2 && p.tipo === 'R';
            const dist = Math.hypot(c.x - p.mesh.position.x, c.z - p.mesh.position.z);
            p.casa = s.a; p.lato = undefined;
            const questo = p === pMossa;
            const dura = veloce ? 0.34 + dist * 0.02 : aMano && questo ? 0.16 : Math.min(0.95, 0.42 + dist * 0.045 + (altrui ? 0.14 : 0));
            const arco = aMano && questo ? 0.02 : arrocco ? 1.75 : p.tipo === 'N' ? 1.15 : presa && questo ? 0.62 : 0.26 + dist * 0.02;
            const suona = () => {
                if (veloce && !questo) return;
                const o = { tipo: p.tipo, pan: panDi(c.x, c.z), forza: veloce ? 0.4 : altrui ? 0.78 : 0.7 };
                if (presa && questo) return;
                suono.suona('posa', o);
            };
            muovi(p, { x: c.x, z: c.z }, { dura, arco, ritardo: arrocco ? 0.30 : 0, eventi: [[0.965, suona]], poi: questo ? () => arrivo(p, l, scacco && una) : null });
            if (questo && una && !aMano) suono.suona(['B', 'R', 'Q'].includes(p.tipo) && dist > 2 ? 'striscia' : 'alza', { pan: panDi(p.mesh.position.x, p.mesh.position.z), dura: dura * 0.5 });
        }

        for (const s of cosa.presi) {
            const p = vivo(s.id);
            if (!una) { mettiALato(p, { ritardo: caso() * 0.2, dura: 0.6, suona: false }); continue; }
            // Quando arriva chi prende, chi e' preso parte: i due legni si toccano in quel momento
            const quando = aMano ? 0.02 : pMossa ? pMossa.anima.dura * 0.70 : 0;
            const c = centro(s.da);
            mettiALato(p, {
                ritardo: quando, dura: grossa ? 1.05 : 0.85,
                colpo: () => {
                    suono.suona('presa', { tipo: pMossa ? pMossa.tipo : 'P', presa: p.tipo, pan: panDi(c.x, c.z) });
                    if (!l.rivedi) { regia.scuoti(0.25 + VALORE[p.tipo] * 0.09); if (grossa && !calmo()) { ritmo = 0.30; ritmoMeta = 1; } }
                }
            });
        }

        cosa.tornati.forEach((s, i) => {
            const p = vivo(s.id), c = centro(s.a); p.casa = s.a; p.lato = undefined;
            const molti = cosa.tornati.length > 3;
            muovi(p, { x: c.x + p.storto.x, z: c.z + p.storto.z }, { dura: molti ? 0.75 : 0.5, arco: 1.1, ritardo: molti ? i * 0.028 : 0, giro: p.versoCasa(s.a), eventi: [[0.965, () => suono.suona('posa', { tipo: p.tipo, pan: panDi(c.x, c.z), forza: molti ? 0.22 : 0.5 })]] });
        });

        for (const s of cosa.nati) {
            const vecchio = s.alPosto && vivo(s.alPosto), p = nasci(s.chiave, s.a), c = dove(p, s.a);
            p.mesh.visible = false;
            const spunta = () => {
                if (vecchio) togli(vecchio);
                p.mesh.visible = true;
                if (p.tipo !== 'P') { p.acceso = 2.2; suono.suona('promozione', { pan: panDi(c.x, c.z) }); }
                p.anima = { t: 0, dura: 0.7, passo(k) { const e = 1 - Math.pow(1 - k, 3); p.mesh.scale.set(0.55 + 0.45 * e, e * (1 + 0.10 * Math.sin(k * Math.PI)), 0.55 + 0.45 * e); }, fine() { p.mesh.scale.setScalar(1); suono.suona('posa', { tipo: p.tipo, pan: panDi(c.x, c.z) }); arrivo(p, l, scacco); } };
            };
            if (vecchio && una !== false && !l.rivedi) { vecchio.casa = null; muovi(vecchio, { x: c.x, z: c.z }, { dura: 0.42, arco: 0.3, poi: spunta }); } else spunta();
        }

        // La camera accompagna la mossa dell'altro, e si avvicina alle prese che contano
        if (una && mossa && !l.rivedi) {
            const c = centro(mossa.a);
            if (grossa) regia.spingi(c.x, c.z, 0.14, tempo, 1.35);
            else if (scacco) regia.spingi(c.x, c.z, 0.09, tempo, 1.3);
            else if (altrui) regia.spingi(c.x, c.z, presa ? 0.10 : 0.055, tempo, 1.0);
        }
    }

    function togli(p) { if (p === cerchiato) { p.mesh.remove(sagoma); cerchiato = null; }
        scena.remove(p.mesh); p.mesh.material.dispose(); pezzi.splice(pezzi.indexOf(p), 1); }

    /** Il pezzo e' arrivato: se da' scacco, la stanza lo dice. */
    function arrivo(p, l, scacco) {
        if (!scacco || finita || letta !== l && !(letta.segni.scacco || []).length) return;
        const c = centro(l.segni.scacco[0]);
        suono.suona('scacco', { pan: panDi(c.x, c.z) }); regia.scuoti(0.35);
    }

    /* ---------------------------------------------------------------- */
    /* Il finale                                                           */
    /* ---------------------------------------------------------------- */

    /**
     * La partita e' finita.
     * @param {{ vincitore: 'w'|'b'|null, esito: 'vinta'|'persa'|'pari' }} e
     * @returns {number} quanti millisecondi serve guardare prima del foglio
     */
    function fine_({ vincitore, esito }) {
        if (!letta) return 0;
        const perde = vincitore === 'w' ? 'b' : vincitore === 'b' ? 'w' : null;
        const re = perde && pezzi.find((p) => p.chiave === `${perde}K` && p.casa);
        finita = { mosse: letta.mosse, re };
        const aspetta = pezzi.some((p) => p.anima) ? 0.75 : 0.15;
        fra(aspetta, () => {
            if (!finita) return;
            suono.suona('finale', { esito }); segna(letta);
            if (!re) { luci.buio(0.35); luci.spegni(); regia.fine(0, 0, tempo, true); return; }
            const inPiedi = pezzi.filter((q) => q !== re && q.casa).map((q) => ({ x: q.mesh.position.x, z: q.mesh.position.z, raggio: q.raggio, alto: altezza(q) }));
            const daDove = regia.fine(re.mesh.position.x, re.mesh.position.z, tempo, false, inPiedi);
            luci.buio(1); illumina(re.mesh.position.x, re.mesh.position.z, daDove);
            if (livello >= 1) luci.ombraAccento(true);
            fra(0.75, () => { if (finita) abbatti(re, daDove); });
        });
        sveglia();
        return calmo() ? 1300 : re ? 4000 : 2200;
    }

    /**
     * Chiuso il foglio, la partita finita si guarda: camera al suo posto, luce piena, tutto a fuoco.
     * Il re resta a terra. Prima «Guarda la scacchiera» lasciava la scena scura e sfocata (22.12.2026).
     */
    function guarda() {
        if (!finita || !letta || letta.vista === 'menu') return;
        finita.guardata = true;
        luci.buio(0); luci.spegni(); luci.ombraAccento(false);
        regia.partita(); sveglia();
    }

    /** Il faro del finale: alto, di fianco a chi guarda e un poco davanti, cosi' le ombre si vedono. */
    function illumina(x, z, az) {
        const s = Math.sin(az), c = Math.cos(az);
        luci.accendi(x, z, 1.3, 0xffc27a, [x + c * 2.2 + s * 1.6, 6.6, z - s * 2.2 + c * 1.6]);
    }

    const altezza = (p) => { const g = p.mesh.geometry; if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox.max.y * p.mesh.scale.y; };

    /** Il re cade dalla parte dove c'e' piu' posto, di fianco a chi guarda. */
    function abbatti(p, versoCamera) {
        const c = centro(p.casa);
        let migliore = null;
        for (let i = 0; i < 16; i++) {
            const a = i * Math.PI / 8;
            let costo = Math.abs(Math.cos(a - versoCamera)) * 0.35 + (Math.cos(a - versoCamera) < 0 ? 0.15 : 0), appoggio = 84.5 * Math.PI / 180;
            for (const q of pezzi) { if (q === p || !q.casa) continue; const dx = q.mesh.position.x - c.x, dz = q.mesh.position.z - c.z, lungo = dx * Math.sin(a) + dz * Math.cos(a), largo = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)); if (lungo > 0 && lungo < 2.0 && largo < q.raggio + 0.24) { costo += 3 - lungo; appoggio = Math.min(appoggio, Math.atan(Math.max(0.2, lungo - p.raggio - 0.30) / altezza(q))); } }
            // Oltre il bordo no: resterebbe in bilico sul nulla
            if (Math.max(Math.abs(c.x + Math.sin(a) * 1.75), Math.abs(c.z + Math.cos(a) * 1.75)) > 5.0) costo += 1.9;
            if (!migliore || costo < migliore.costo) migliore = { a, costo, appoggio };
        }
        const { a, appoggio: angolo } = migliore, asse = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), r = p.raggio * 0.98, giro = p.giro, da = p.mesh.position.clone();
        // Sdraiato appoggia la base e la croce: poco meno di un angolo retto. Se c'e' folla si ferma contro il vicino
        let suonata = false; p.inPiedi = false;
        const meta = Math.sin(angolo) * 0.85; illumina(da.x + Math.sin(a) * meta, da.z + Math.cos(a) * meta, versoCamera);
        p.anima = {
            t: 0, dura: 1.9,
            passo(k) {
                const t = k * 1.9; let g;
                if (t < 0.80) g = angolo * Math.pow(t / 0.80, 2.7);
                else { if (!suonata) { suonata = true; suono.suona('caduta', { pan: panDi(da.x, da.z) }); regia.scuoti(0.9); } const u = t - 0.80; g = angolo * (1 - 0.085 * Math.abs(Math.sin(u * 14)) * Math.exp(-u * 6.5)); }
                const rotola = t > 0.95 ? 0.42 * (1 - Math.exp(-(t - 0.95) * 3)) : 0;
                quat.setFromAxisAngle(asse, g); quatGiro.setFromAxisAngle(SU, giro + rotola);
                p.mesh.quaternion.copy(quat).multiply(quatGiro);
                // Il perno e' il bordo della base, dalla parte dove cade
                const px = Math.sin(a) * r, pz = Math.cos(a) * r;
                v3.set(-px, 0, -pz).applyQuaternion(quat);
                p.mesh.position.set(da.x + px + v3.x, v3.y, da.z + pz + v3.z);
            },
            fine() {}
        };
        sveglia();
    }

    function rialza() {
        finita = null; attese.length = 0; luci.buio(0); luci.spegni(); luci.ombraAccento(false); ritmo = ritmoMeta = 1;
        for (const p of pezzi) if (!p.inPiedi) { p.inPiedi = true; const d = p.casa ? dove(p, p.casa) : null; if (d) muovi(p, { x: d.x, z: d.z }, { dura: 0.5, arco: 0.4, tuffo: 0 }); }
    }

    /* ---------------------------------------------------------------- */
    /* Chi gioca: il dito, il mouse                                        */
    /* ---------------------------------------------------------------- */

    const raggio = new THREE.Raycaster(), punto = new THREE.Vector2(), piano = new THREE.Plane(SU, 0), colpito = new THREE.Vector3();
    /**
     * Dove sta la tela si chiede ogni volta: sul telefono scorre con la pagina, e con la misura
     * presa all'inizio bastava scorrere un dito perche' ogni tocco cadesse su un'altra casa.
     * @returns {boolean} falso se il punto e' fuori dalla tela, dove la scacchiera non si vede
     */
    function mira(cx, cy) {
        const r = renderer.domElement.getBoundingClientRect();
        punto.set((cx - r.left) / Math.max(1, r.width) * 2 - 1, 1 - (cy - r.top) / Math.max(1, r.height) * 2);
        raggio.setFromCamera(punto, camera);
        return Math.abs(punto.x) <= 1 && Math.abs(punto.y) <= 1;
    }
    /**
     * La casa che la persona sta indicando. Un pezzo alto copre la casa dietro: se si
     * tocca il pezzo vale lui, a meno che la mossa possibile sia proprio la casa dietro.
     * @param {(casa: string) => number} [quanto]  quanto una casa ha senso adesso (0..2)
     */
    function casaSotto(cx, cy, quanto = () => 0) {
        const dentro = mira(cx, cy);
        if (!dentro && !trascinato) return null;
        const suPiano = raggio.ray.intersectPlane(piano, colpito) ? casaIn(colpito.x, colpito.z) : null;
        if (trascinato) return suPiano;
        const toccati = raggio.intersectObjects(pezzi.filter((p) => p.casa && p.mesh.visible).map((p) => p.mesh), false);
        const sulPezzo = toccati.length ? pezzi.find((p) => p.mesh === toccati[0].object).casa : null;
        if (!sulPezzo || sulPezzo === suPiano) return suPiano || sulPezzo;
        return suPiano && quanto(suPiano) > quanto(sulPezzo) ? suPiano : sulPezzo;
    }

    /** Il pezzo in mano segue il dito, un poco sollevato. */
    function trascina(casa, cx, cy) {
        if (casa === null) { if (trascinato) { const p = trascinato; trascinato = null; if (!p.anima && p.casa) { const d = dove(p, p.casa); muovi(p, { x: d.x, z: d.z }, { dura: 0.26, arco: 0.05, eventi: [[0.96, () => suono.suona('posa', { tipo: p.tipo, pan: panDi(d.x, d.z), forza: 0.35 })]] }); } sveglia(); } return; }
        if (!trascinato) { trascinato = pezzi.find((p) => p.casa === casa) || null; if (!trascinato) return; trascinato.anima = null; suono.suona('alza', { pan: panDi(trascinato.mesh.position.x, trascinato.mesh.position.z) }); }
        mira(cx, cy);
        piano.constant = -0.42; if (raggio.ray.intersectPlane(piano, colpito)) { trascinato.meta = { x: THREE.MathUtils.clamp(colpito.x, -5.2, 5.2), z: THREE.MathUtils.clamp(colpito.z, -5.2, 5.2) }; }
        piano.constant = 0; sveglia();
    }

    /* ---------------------------------------------------------------- */
    /* Il tempo                                                            */
    /* ---------------------------------------------------------------- */

    const attese = [];
    let gioco = 0;                                   // 1 mentre si gioca: immagine pulita. 0 nel menu e nel finale: cinema
    const fra = (secondi, cosa) => attese.push({ quando: tempo + secondi, cosa });
    let gira = 0, inCorso = false, ultimo = 0, sveglioFino = 0, scala = 1, lenti = 0, conto = 0, somma = 0, vista = true, spenta = false, quadri = 0, ultimaMisura = 60, veloci = 0, tetto = 2, provaDopo = 0;
    const esposizione = { get value() { return renderer.toneMappingExposure; }, set value(v) { renderer.toneMappingExposure = v; } };
    /**
     * Rimette in moto i quadri. Da dentro un quadro non ne chiede un altro, perche' lo fa lui quando ha finito:
     * i giri diventavano due, e da quando il re cadeva ogni quadro si disegnava due volte (23.12.2026).
     */
    const sveglia = () => { sveglioFino = tempo + 6; if (inCorso) { chiamata = true; return; } if (nitida && gira) { cancelAnimationFrame(gira); gira = 0; } if (!gira && vista && !spenta) { ultimo = 0; gira = requestAnimationFrame(quadro); } };

    function passo(dt) {
        ritmo += (ritmoMeta - ritmo) * (1 - Math.exp(-dt * 5.5));
        const d = dt * ritmo; tempo += d;
        for (let i = attese.length - 1; i >= 0; i--) if (tempo >= attese[i].quando) attese.splice(i, 1)[0].cosa();
        let mossi = false, filoMosso = false;
        for (const p of [...pezzi]) {
            if (p.anima) {
                const a = p.anima; a.t += d; mossi = true;
                if (a.t >= 0) { const k = Math.min(1, a.t / a.dura); a.passo(k); if (k >= 1 && p.anima === a) { p.anima = null; a.fine(); } }
            } else if (p === trascinato && p.meta) {
                const m = p.mesh.position, k = 1 - Math.exp(-d * 26), vx = (p.meta.x - m.x) * k, vz = (p.meta.z - m.z) * k;
                m.x += vx; m.z += vz; m.y += (0.42 - m.y) * (1 - Math.exp(-d * 16));
                p.mesh.rotation.set(THREE.MathUtils.clamp(vz * 1.5, -0.3, 0.3), p.giro, THREE.MathUtils.clamp(-vx * 1.5, -0.3, 0.3)); mossi = true;
            } else if (p.inPiedi && p.casa && Math.abs(p.suMeta - p.su) > 0.001) {
                p.su += (p.suMeta - p.su) * (1 - Math.exp(-d * 15)); p.mesh.position.y = p.su; mossi = true;
            }
            if (p.acceso !== p.accesoMeta) { p.acceso += (p.accesoMeta - p.acceso) * (1 - Math.exp(-d * (p.acceso > 1 ? 2.6 : 9))); if (Math.abs(p.acceso - p.accesoMeta) < 0.002) p.acceso = p.accesoMeta; p.mesh.material.userData.u.uAcceso.value = p.acceso; mossi = true; }
        }
        if (cerchiato) {
            // Solo mentre si gioca: nel menu e nel finale a dire chi conta e' la messa a fuoco
            const resta = regia.modo === 'partita' && tempo < cerchiatoFino && !finita && cerchiato.casa !== null;
            const largo = larghezzaFilo + ((resta ? 1 : 0) - larghezzaFilo) * (1 - Math.exp(-d * (resta ? 18 : 7)));
            filoMosso = Math.abs(largo - larghezzaFilo) > 0.002; larghezzaFilo = largo;
            sagoma.visible = larghezzaFilo > 0.03;
            if (!sagoma.visible && !resta) { cerchiato.mesh.remove(sagoma); cerchiato = null; }
        }
        gioco += ((regia.modo === 'fine' ? 0 : 1) - gioco) * (1 - Math.exp(-dt * 3));
        regia.passo(d, tempo);
        const luceMossa = luci.passo(d, tempo, camera, esposizione);
        const segniMossi = tavolo.segni.passo(d, tempo);
        if (mossi) tavolo.contatti.aggiorna(pezzi);
        if (mossi || luceMossa) renderer.shadowMap.needsUpdate = true;
        tavolo.stanza.materiale.uniforms.uForza.value = luci.vero.fuori * 0.55 * (1 - luci.vero.buio * 0.8); tavolo.stanza.materiale.uniforms.uTempo.value = tempo;
        tavolo.stanza.materiale.uniforms.uPunti.value = 1 - gioco;   // le luci tonde sono del finale: mentre si gioca sembrano macchie
        tavolo.polvere.materiale.uniforms.uTempo.value = tempo; tavolo.polvere.materiale.uniforms.uForza.value = calmo() ? 0 : (regia.modo === 'partita' ? 0.16 : 0.55) * (1 - luci.vero.buio * 0.5);
        return mossi || filoMosso || segniMossi || !regia.fermo;
    }

    /** Quello che la lente e il filo d'oro devono sapere di questo momento. */
    function prepara() {
        renderer.info.reset();
        // Tre punti sul telefono di oggi, due sul computer: si vede, e non diventa un'etichetta
        filoOro.material.uniforms.uLargo.value = larghezzaFilo * Math.max(2, disegnoAlto / altoTela * 2.1);
        filoOro.material.uniforms.uSchermo.value.set(disegnoLargo, disegnoAlto);
        if (lente) {
            const f = lente.finale; f.uFuoco.value = regia.fuoco; f.uApertura.value = regia.apertura; f.uForma.value = camera.aspect; f.uBuio.value = luci.vero.buio; f.uGioco.value = gioco;
            const c = regia.centro; f.uCentro.value.set(c.x, c.y);
        }
        tela.style.opacity = String(Math.round((1 - regia.taglio) * 100) / 100);
    }
    function disegna() {
        prepara(); quadri++;
        if (lente) lente.disegna(scena, camera, tempo); else { renderer.setRenderTarget(null); renderer.render(scena, camera); }
    }

    function quadro(ora) {
        gira = 0;
        if (!vista || spenta) return;
        if (ora < zittaFino) { ultimo = 0; gira = requestAnimationFrame(quadro); return; }
        const riposo = tempo > sveglioFino && regia.modo === 'partita';
        // A riposo bastano meno quadri: la luce si muove piano. Dopo un po' che nessuno tocca, ci si ferma: e' batteria
        if (riposo && !chiamata && ultimo && ora - ultimo < 48) { gira = requestAnimationFrame(quadro); return; }
        chiamata = false;
        const dt = ultimo ? Math.min(0.05, (ora - ultimo) / 1000) : 1 / 60;
        if (ultimo && !riposo) misuraLentezza(ora - ultimo);
        ultimo = ora;
        let mosso; inCorso = true; try { mosso = passo(dt); } finally { inCorso = false; }
        if (mosso) sveglioFino = Math.max(sveglioFino, tempo + 1.5);
        // Dove si disegna in piccolo per stare al passo, appena tutto e' fermo si torna alla misura piena:
        // mentre si pensa la scacchiera e' sempre nitida
        // E nella pagina della fine, dove accanto va un video
        fermoDa = mosso || !(paginaAperta || regia.modo === 'partita' && (!finita || finita.guardata)) ? 0 : fermoDa + dt;
        const piena = Boolean(lente) && fermoDa > 0.08 && !attese.length;
        if (piena !== nitida) { nitida = piena; lente.finale.uNetto.value = nitida ? 0.34 : 0.22; misuraDisegno(); }
        if (nitida) { passata = 0; stampa(ora); return; }
        disegna();
        if (paginaAperta && fermoDa > 0.3 && !attese.length && !chiamata) return;
        if (regia.modo !== 'menu' && (!finita || finita.guardata) && tempo > sveglioFino + 40) return;
        gira = requestAnimationFrame(quadro);
    }

    /**
     * Tutto e' fermo: la scacchiera si disegna alla misura vera dello schermo, piu' volte, e poi non
     * si tocca piu'. Chi pensa ha davanti l'immagine migliore, e la batteria riposa. Riparte sveglia().
     */
    function stampa(ora) {
        gira = 0;
        if (!vista || spenta) return;
        if (ora < zittaFino) { gira = requestAnimationFrame(stampa); return; }
        if (chiamata) { ultimo = 0; gira = requestAnimationFrame(quadro); return; }
        prepara(); lente.raffina(scena, camera, tempo, passata); quadri++;
        if (++passata < PASSATE) gira = requestAnimationFrame(stampa);
    }

    /** Se i quadri arrivano tardi si disegna piu' in piccolo; se non basta, lo si dice. */
    function misuraLentezza(ms) {
        // Nel finale non si cambia misura: rifare la tela a meta' caduta si vedrebbe
        if (ms > 400 || finita) return;
        somma += ms; conto++;
        if (conto < 40) return;
        const media = somma / conto; somma = 0; conto = 0; ultimaMisura = 1000 / media;
        if (media > 34 && scala > minima + 0.01) { tetto = scala; provaDopo = tempo + 45; scala = Math.max(minima, scala * (media > 60 ? 0.72 : 0.85)); cambiaScala(); lenti = veloci = 0; }
        else if (media > 62) { if (++lenti >= 3 && document.hasFocus()) troppoLento(); }   // se si guarda altrove il browser rallenta da solo
        else {
            lenti = 0;
            // Un rallentamento puo' venire da fuori (un altro programma): quando c'e' respiro si risale, con calma
            veloci = media < 18.5 ? veloci + 1 : 0;
            const su = Math.min(1, scala / 0.85);
            if (scala < 1 && veloci >= 5 && (su < tetto - 0.01 || tempo > provaDopo)) { scala = su; cambiaScala(); veloci = 0; }
        }
    }

    let paginaAperta = false, zittaFino = 0;
    /**
     * La pagina della fine si apre o si chiude. Mentre si muove lei la scena aspetta: tutte e due insieme,
     * sulle schede video deboli, andavano a scatti (misurato il 23.12.2026: un quadro ogni 60 ms). Se il re
     * sta ancora cadendo no, resterebbe a mezz'aria.
     */
    function sipario(aperta) {
        paginaAperta = aperta;
        zittaFino = calmo() || attese.length || pezzi.some((p) => p.anima) ? 0 : performance.now() + (aperta ? 800 : 200);
        sveglia();
    }
    let largo = 0, altoTela = 0, stretto = false, fitto = 1, minima = 0.55, disegnoLargo = 1, disegnoAlto = 1, nitida = false, passata = 0, fermoDa = 0, chiamata = false, svuotata = false;
    function applicaMisura() {
        // Il conto e' in punti da disegnare, non in densita': sul telefono la tela e' piccola e puo' essere nitida
        const punti = [0.7, 1.25, 2.9][livello] * 1e6, tutti = [0.7, 2.6, 8.3][livello] * 1e6;
        // La tela e' quella vera dello schermo, fino al 4K. In movimento ci si disegna dentro piu' piccolo, da fermi per intero
        const pieno = Math.min(window.devicePixelRatio || 1, 2.5, Math.max(0.75, Math.sqrt(tutti / (largo * altoTela))));
        // Dove lo schermo ha un punto solo si disegna piu' fitto e si riduce: i bordi non fanno gli scalini.
        // E in movimento non si scende troppo: meglio qualche quadro in meno che pezzi a quadretti
        fitto = lente ? Math.max(1, Math.min(1.5, Math.sqrt(punti / (largo * altoTela))) / pieno) : 1;
        minima = Math.min(1, Math.max(0.5, Math.min(1, Math.sqrt(punti * 0.62 / (largo * altoTela))) / (pieno * fitto)));
        scala = Math.max(scala, minima);
        // Con la lente la tela resta alla misura piena, e si rimpicciolisce solo il disegno che ci passa dentro
        renderer.setPixelRatio(lente ? pieno : pieno * scala); renderer.setSize(largo, altoTela, false);
        cambiaScala(false);
    }
    /** La tela non si tocca, se c'e' la lente: rimisurarla la svuota, e per un attimo si vedrebbe nero. */
    function cambiaScala(tela = !lente) { if (tela) { applicaMisura(); return; } misuraDisegno(); }
    function misuraDisegno() {
        const tw = renderer.domElement.width, th = renderer.domElement.height, k = nitida || !lente ? 1 : scala * fitto;
        const w = disegnoLargo = Math.max(2, Math.floor(tw * k)), h = disegnoAlto = Math.max(2, Math.floor(th * k));
        if (lente) lente.misura(w, h, tw, th);
        tavolo.stanza.materiale.uniforms.uAlto.value = h; tavolo.polvere.materiale.uniforms.uAlto.value = h;
    }
    /**
     * @param {DOMRect} r  dove sta la tela
     * @param {DOMRect} s  dove deve stare la scacchiera
     * @param {boolean} [tutto]  a schermo intero, con i comandi alla destra della scacchiera
     * @param {boolean} [pagina]  c'e', o sta per arrivare, la pagina della fine: `s` e' il posto che lascia
     */
    function misura(r, s, tutto = false, pagina = false) {
        if (r.width < 2 || r.height < 2) return;
        if (stretto !== r.width < r.height || intero !== tutto) { stretto = r.width < r.height; intero = tutto; rimettiALato(); }
        if (Math.abs(r.width - largo) > 0.5 || Math.abs(r.height - altoTela) > 0.5) { largo = r.width; altoTela = r.height; applicaMisura(); svuotata = quadri > 0; }
        regia.misura({ x0: (s.left - r.left) / r.width * 2 - 1, x1: (s.right - r.left) / r.width * 2 - 1, y0: 1 - (s.bottom - r.top) / r.height * 2, y1: 1 - (s.top - r.top) / r.height * 2 }, r.width / r.height, pagina);
        // Cambiare misura svuota la tela, e chi ci guarda vedrebbe un lampo nero: si ridisegna prima che lo schermo si aggiorni
        if (svuotata && !spenta) { svuotata = false; passo(0); disegna(); }
        sveglia();
    }

    await tavolo.tema(temaOra);
    return {
        renderer, camera, regia, luci, suono, pezzi, scheda, livello,
        aggiorna, misura, casaSotto, trascina, fine: fine_, guarda, sipario, sveglia,
        /** Disegna una volta tutto, cosi' il primo quadro vero non inciampa. */
        async scalda() { tavolo.contatti.aggiorna(pezzi); passo(1 / 60); await renderer.compileAsync(scena, camera); renderer.shadowMap.needsUpdate = true; disegna(); if (lente) { luci.ombraAccento(true); lente.prepara(scena, camera); luci.ombraAccento(false); } },
        mostra(si) { vista = si; if (si) sveglia(); else suono.dormi(); },
        /** Per le prove: va avanti di tanti secondi e disegna, senza aspettare l'orologio. */
        avanti(secondi, passi = Math.ceil(secondi * 60)) { for (let i = 0; i < passi; i++) passo(secondi / passi); tavolo.contatti.aggiorna(pezzi); renderer.shadowMap.needsUpdate = true; disegna(); },
        get numeri() { return { quadri, alSecondo: Math.round(ultimaMisura), scala, triangoli: renderer.info.render.triangles, chiamate: renderer.info.render.calls, largo: disegnoLargo, alto: disegnoAlto, nitida, passata, livello, scheda }; },
        spegni() { spenta = true; if (gira) cancelAnimationFrame(gira); gira = 0; suono.dormi(); if (lente) lente.butta(); scena.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); }); renderer.dispose(); }
    };
}

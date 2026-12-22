/**
 * LA LUCE CHE SI MUOVE
 *
 * Una partita dura un giorno: comincia col sole del pomeriggio che entra dalla
 * finestra, e a ogni mossa il sole scende. A meta' partita e' il tramonto, nel
 * finale resta la lampada. E la luce sta sempre un po' di piu' dalla parte di chi
 * deve muovere: si capisce a chi tocca senza leggere niente.
 */

import * as THREE from '../../assets/vendor/three-0.169.0.module.min.js';

/** I momenti della giornata. az: da dove arriva (0 = dal Bianco), el: quanto e' alto il sole. */
const GIORNO = [
    // Pomeriggio: la finestra si stampa sulla scacchiera
    { t: 0.00, az: -1.05, el: 0.82, tinta: [1.00, 0.91, 0.77], forza: 4.0, grata: 1.00, cono: 0.46, lampada: 0.12, stanza: 0.56, riflesso: 0.00, freddo: 0.15, filo: 0.45, fuori: 0.20, esp: 1.00 },
    // L'ora d'oro: il sole e' basso, le ombre si allungano
    { t: 0.34, az: -1.30, el: 0.54, tinta: [1.00, 0.69, 0.38], forza: 5.0, grata: 1.00, cono: 0.46, lampada: 0.25, stanza: 0.44, riflesso: 0.35, freddo: 0.10, filo: 0.50, fuori: 0.50, esp: 1.02 },
    // Il tramonto: la luce e' rossa, dall'altra parte entra l'azzurro della sera
    { t: 0.60, az: -1.50, el: 0.46, tinta: [1.00, 0.45, 0.20], forza: 3.4, grata: 0.75, cono: 0.46, lampada: 0.70, stanza: 0.40, riflesso: 0.70, freddo: 1.00, filo: 0.85, fuori: 0.85, esp: 1.08 },
    // Notte: resta la lampada, calda e bassa, un cerchio di luce con la scacchiera in mezzo
    { t: 1.00, az: -0.60, el: 0.98, tinta: [1.00, 0.48, 0.18], forza: 3.2, grata: 0.00, cono: 0.355, lampada: 0.42, stanza: 0.20, riflesso: 1.10, freddo: 0.50, filo: 0.60, fuori: 1.10, esp: 1.06 }
];
const LONTANO = 17;

function giorno(t) {
    let i = 0;
    while (i < GIORNO.length - 2 && t > GIORNO[i + 1].t) i++;
    const a = GIORNO[i], b = GIORNO[i + 1], k = THREE.MathUtils.smoothstep(t, a.t, b.t), o = {};
    for (const c of Object.keys(a)) o[c] = Array.isArray(a[c]) ? a[c].map((v, j) => v + (b[c][j] - v) * k) : a[c] + (b[c] - a[c]) * k;
    return o;
}

/** La stanza che si specchia nella vernice: finestra alta, lampada, e il buio intorno. */
function specchio(renderer) {
    const s = new THREE.Scene();
    const buio = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 vP; void main() {
            vec3 c = mix(vec3(0.050, 0.034, 0.024), vec3(0.150, 0.112, 0.080), smoothstep(-0.2, 0.9, vP.y));
            c = mix(c, vec3(0.115, 0.066, 0.036), smoothstep(0.0, -0.5, vP.y));
            gl_FragColor = vec4(c, 1.0); }`
    }));
    s.add(buio);
    const pannello = (w, h, az, el, r, tinta, forza) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...tinta).multiplyScalar(forza), side: THREE.DoubleSide }));
        m.position.setFromSphericalCoords(r, Math.PI / 2 - el, az); m.lookAt(0, 0, 0); s.add(m);
    };
    // La finestra: quattro vetri
    for (const dx of [-0.17, 0.17]) for (const dy of [-0.20, 0.20]) pannello(3.2, 4.0, -1.05 + dx, 0.62 + dy, 12, [1, 0.90, 0.76], 9.5);
    // La lampada sopra, larga e calda
    pannello(6.0, 3.0, 0.9, 1.25, 11, [1, 0.72, 0.42], 5.0);
    // Una lama di luce dietro l'avversario e una dietro chi gioca: staccano i pezzi scuri dal fondo
    pannello(15, 1.1, Math.PI, 0.42, 14, [1, 0.82, 0.62], 3.6);
    pannello(12, 0.8, 0.35, 0.34, 14, [0.86, 0.90, 1.0], 1.7);
    pannello(2.0, 5.5, 1.75, 0.45, 13, [1, 0.70, 0.45], 2.6);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const fuori = pmrem.fromScene(s, 0.012).texture;
    pmrem.dispose();
    s.traverse((o) => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } });
    return fuori;
}

export function creaLuci(scena, renderer, { ombra }) {
    scena.environment = specchio(renderer);

    // La luce che fa le ombre: di giorno e' il sole, di sera la lampada
    const sole = new THREE.SpotLight(0xffffff, 1, 0, 0.44, 0.85, 0);
    sole.castShadow = true;
    sole.shadow.mapSize.set(ombra, ombra);
    sole.shadow.camera.near = 6; sole.shadow.camera.far = 30;
    sole.shadow.bias = -0.0006; sole.shadow.normalBias = 0.018; sole.shadow.radius = 2.2;
    scena.add(sole, sole.target);

    // La grata della finestra proiettata sul tavolo, che scivola mentre il sole scende
    const tela = document.createElement('canvas'); tela.width = tela.height = 256;
    const c = tela.getContext('2d');
    const grata = new THREE.CanvasTexture(tela); grata.colorSpace = THREE.NoColorSpace;
    sole.map = grata;
    let grataFatta = -1;
    function disegnaGrata(k) {
        k = Math.round(k * 24) / 24;
        if (k === grataFatta) return;
        grataFatta = k;
        c.globalAlpha = 1; c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 256);
        if (k > 0) {
            // I listelli della finestra, con i bordi morbidi: tratti sempre piu' stretti, uno sull'altro
            c.strokeStyle = '#000'; c.globalAlpha = 0.30 * k;
            for (const w of [15, 12.5, 10, 7.5]) {
                c.lineWidth = w; c.beginPath();
                for (const x of [48, 101, 154, 207]) { c.moveTo(x - 10, -20); c.lineTo(x + 10, 276); }
                c.stroke(); c.beginPath();
                for (const y of [70, 128, 186]) { c.moveTo(-20, y); c.lineTo(276, y); }
                c.stroke();
            }
            c.globalAlpha = 1;
        }
        grata.needsUpdate = true;
    }

    // La lampada: scalda dall'altro lato, senza ombre
    const lampada = new THREE.PointLight(0xffb066, 1, 26, 1.4); lampada.position.set(5.2, 5.4, -3.4); scena.add(lampada);
    // Il controluce: un filo sul bordo dei pezzi, sempre dalla parte opposta alla camera
    const filo = new THREE.DirectionalLight(0xfff0dc, 0.5); scena.add(filo, filo.target);
    // L'accento: si accende solo sullo scacco e sul matto
    const accento = new THREE.SpotLight(0xff5a30, 0, 14, 0.24, 0.9, 0.8); accento.position.set(0, 7, 0); scena.add(accento, accento.target);
    // Fa ombra solo nel finale: senza, il re caduto sembra sospeso
    accento.shadow.mapSize.set(1024, 1024); accento.shadow.camera.near = 2; accento.shadow.camera.far = 12;
    accento.shadow.bias = -0.0008; accento.shadow.normalBias = 0.02; accento.shadow.radius = 3;

    const vero = { ...giorno(0), turno: 0, buio: 0, accento: 0, vetri: 1, gioco: 0 }, meta = { ...vero, tinta: [...vero.tinta] };
    vero.tinta = [...vero.tinta];
    let calma = 1, ultimaOmbra = [0, 0, 0, 0], punta = [0, 0.4, 0, 0, 7, 0], puntaMeta = punta;

    return {
        sole, accento, vero, meta,
        /** Che ora e', da 0 (pomeriggio) a 1 (notte), e quanto ci si mette ad arrivarci. */
        ora(t, lentezza = 2.6) { Object.assign(meta, giorno(THREE.MathUtils.clamp(t, 0, 1))); calma = lentezza; },
        /** Da che parte sta la luce: +1 Bianco, -1 Nero, 0 in mezzo. */
        turno(v) { meta.turno = v; },
        /** Spegne la stanza (0..1) e accende l'accento su una casa. */
        buio(v) { meta.buio = v; },
        accendi(x, z, forza, colore = 0xff5a30, da = [x * 0.8, 7.2, z * 0.8 + 0.6]) {
            puntaMeta = [x, 0.4, z, ...da];
            if (vero.accento < 0.05) punta = [...puntaMeta];
            accento.color.set(colore); meta.accento = forza;
        },
        spegni() { meta.accento = 0; },
        /** L'accento fa ombra? Solo nel finale, e al posto del sole (quasi spento), che tiene l'ultima fatta. */
        ombraAccento(si) { accento.castShadow = si; sole.shadow.autoUpdate = !si; },
        /** Quanto si stampa la finestra sul legno: piena nel menu, leggera quando si gioca, o sporca le case. */
        finestra(v) { meta.vetri = v; },
        /** Si gioca (1) o si guarda (0): giocando il sole sta piu' alto, le ombre sono corte e leggere, le case pulite. */
        gioco(v) { meta.gioco = v; },
        subito() { Object.assign(vero, meta, { tinta: [...meta.tinta] }); },
        /** @returns {boolean} vero se le ombre vanno ridisegnate */
        passo(dt, tempo, camera, esposizione) {
            const lento = 1 - Math.exp(-dt * 3 / calma), svelto = 1 - Math.exp(-dt * 4.2);
            for (const k of ['az', 'el', 'forza', 'grata', 'cono', 'lampada', 'stanza', 'riflesso', 'freddo', 'filo', 'fuori', 'esp']) vero[k] += (meta[k] - vero[k]) * lento;
            for (let j = 0; j < 3; j++) vero.tinta[j] += (meta.tinta[j] - vero.tinta[j]) * lento;
            vero.turno += (meta.turno - vero.turno) * (1 - Math.exp(-dt * 2.4));
            vero.buio += (meta.buio - vero.buio) * svelto; vero.accento += (meta.accento - vero.accento) * svelto;

            // Il respiro: la luce di una stanza vera non sta mai del tutto ferma
            const az = vero.az + Math.sin(tempo * 0.11) * 0.022, el = vero.el + Math.max(0, 1.02 - vero.el) * vero.gioco + Math.sin(tempo * 0.083 + 1) * 0.010;
            const luce = 1 - vero.buio * 0.86;
            sole.position.setFromSphericalCoords(LONTANO, Math.PI / 2 - el, az);
            sole.target.position.set(0, 0, vero.turno * 0.9); sole.position.z += vero.turno * 0.9;
            // Mentre si gioca la sera resta calda ma non arancione: i pezzi chiari non si confondono con le case (22.12.2026)
            const bianca = 0.55 * vero.gioco * (1 - vero.buio), [tr, tv, tb] = vero.tinta;
            sole.color.setRGB(tr, tv + Math.max(0, 0.84 - tv) * bianca, tb + Math.max(0, 0.62 - tb) * bianca); sole.intensity = vero.forza * luce; sole.angle = vero.cono;
            vero.gioco += (meta.gioco - vero.gioco) * (1 - Math.exp(-dt * 1.6)); sole.shadow.intensity = 1 - 0.42 * vero.gioco * (1 - vero.buio);
            vero.vetri += (meta.vetri - vero.vetri) * (1 - Math.exp(-dt * 1.6));
            disegnaGrata(vero.grata * vero.vetri);
            const mira = 1 - Math.exp(-dt * 3.2); let puntaMossa = false;
            punta = punta.map((v, i) => { const d = puntaMeta[i] - v; if (Math.abs(d) < 0.004) return puntaMeta[i]; puntaMossa = true; return v + d * mira; });
            accento.target.position.set(punta[0], punta[1], punta[2]); accento.position.set(punta[3], punta[4], punta[5]);
            lampada.intensity = vero.lampada * 26 * luce * (1 + 0.015 * Math.sin(tempo * 7.3) * Math.sin(tempo * 3.1));
            lampada.position.z = -3.4 + vero.turno * 1.6;
            scena.environmentIntensity = vero.stanza * (1 - vero.buio * 0.80);
            scena.environmentRotation.y = -vero.riflesso - Math.sin(tempo * 0.11) * 0.05;
            accento.intensity = vero.accento * 44;
            filo.position.set(-camera.position.x * 0.7, 5.5, -camera.position.z * 0.7).normalize().multiplyScalar(12);
            filo.intensity = vero.filo * (1 - vero.buio * 0.5);
            filo.color.setRGB(1 - 0.55 * vero.freddo, 0.94 - 0.24 * vero.freddo, 0.86 + 0.14 * vero.freddo);
            esposizione.value = vero.esp;

            const o = [sole.position.x, sole.position.y, sole.position.z, vero.turno + vero.cono * 10];
            const spostata = o.some((v, i) => Math.abs(v - ultimaOmbra[i]) > 0.012);
            if (spostata) ultimaOmbra = o;
            return spostata || (puntaMossa && accento.castShadow);
        }
    };
}

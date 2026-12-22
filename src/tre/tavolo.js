/**
 * IL TAVOLO: la scacchiera, il piano, i segni sulle case, la stanza sfocata
 */

import * as THREE from '../../assets/vendor/three-0.169.0.module.min.js';
import { caricaImmagine } from './pezzi.js';

const ALTEZZA = 0.34;   // spessore della tavola
const LARGO = 9.0;      // 8 case piu' mezza di bordo per parte

/** La tavola: il piano di gioco e il bordo smussato, dello stesso legno. */
function tavola(fine) {
    const m = fine
        ? new THREE.MeshPhysicalMaterial({ roughness: 0.46, clearcoat: 0.42, clearcoatRoughness: 0.20 })
        : new THREE.MeshStandardMaterial({ roughness: 0.42 });
    const gruppo = new THREE.Group();
    const meta = LARGO / 2;

    const piano = new THREE.PlaneGeometry(LARGO, LARGO);
    piano.rotateX(-Math.PI / 2);
    const sopra = new THREE.Mesh(piano, m);
    sopra.receiveShadow = true;
    gruppo.add(sopra);

    // Il fianco: un profilo con lo smusso e una gola, tirato lungo i quattro lati
    const profilo = [[0, 0], [0.035, -0.012], [0.060, -0.040], [0.072, -0.085], [0.072, -0.150], [0.052, -0.166], [0.052, -0.190], [0.110, -0.232], [0.128, -0.262], [0.128, -ALTEZZA]];
    const pos = [], uv = [], idx = [];
    for (let lato = 0; lato < 4; lato++) {
        const c = Math.cos(lato * Math.PI / 2), s = Math.sin(lato * Math.PI / 2);
        const base = pos.length / 3;
        profilo.forEach(([f, y]) => {
            for (const v of [-1, 1]) {
                const x = v * (meta + f), z = meta + f;
                pos.push(c * x + s * z, y, -s * x + c * z);
                // Il legno del bordo si prende dalla striscia piu' esterna dell'immagine
                const u = 0.5 + v * 0.5, w = 0.001 + Math.min(0.0085, (f - y) * 0.02);
                const [a, b] = [[u, w], [1 - w, u], [1 - u, 1 - w], [w, 1 - u]][lato];
                uv.push(a, b);
            }
        });
        for (let i = 0; i < profilo.length - 1; i++) {
            const a = base + i * 2;
            idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const fianco = new THREE.Mesh(g, m);
    fianco.castShadow = fianco.receiveShadow = true;
    gruppo.add(fianco);

    // Le vene piu' scure sono meno lucide: la vernice le riempie peggio
    // E le case chiare sono color miele: i pezzi chiari, piu' bianchi, ci si vedono sopra
    const tinte = { uNoce: { value: new THREE.Color(1, 1, 1) }, uMiele: { value: new THREE.Color(1, 1, 1) } };
    m.userData.tinte = tinte;
    m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, tinte);
        // La vena si legge un gradino piu' fitta di quanto farebbe la scheda video: da basso il legno non si impasta
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
            #ifdef USE_MAP
                diffuseColor *= texture2D(map, vMapUv, -0.8);
            #endif
            float chiara = smoothstep(0.22, 0.55, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));
            // Il verde da torneo resta un verde sobrio, e la cornice resta di legno
            float verde = smoothstep(0.0, 0.03, diffuseColor.g - diffuseColor.r);
            diffuseColor.rgb *= mix(mix(uNoce, vec3(0.78, 0.60, 0.62), verde), uMiele, chiara);`)
            .replace('#include <common>', '#include <common>\nuniform vec3 uNoce, uMiele;')
            // Guardata da basso la vernice specchia la stanza, e sulle case scure era un velo grigio-rosa (titolare, 22.12.2026)
            .replace('#include <aomap_fragment>', `
                float radente = 1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0);
                float velo = mix(0.75, 0.22, smoothstep(0.25, 0.70, radente));
                reflectedLight.indirectSpecular *= velo; reflectedLight.directSpecular *= velo;
                #ifdef USE_CLEARCOAT
                    clearcoatSpecularIndirect *= velo * 0.25; clearcoatSpecularDirect *= velo * 0.25;   // la finestra riflessa copriva le case
                #endif`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            roughnessFactor = clamp(roughnessFactor + 0.10 - 0.16 * dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), 0.05, 1.0);`);
    };
    return { gruppo, materiale: m };
}

/** I segni sulle case: un velo solo, disegnato da una formula. Nitidi a ogni distanza. */
function segni() {
    const dati = new Uint8Array(8 * 16 * 4);
    const t = new THREE.DataTexture(dati, 8, 16, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
    const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        uniforms: { uSegni: { value: t }, uTempo: { value: 0 }, uLuce: { value: 1 } },
        vertexShader: `varying vec2 vC; void main() { vC = vec2(position.x + 4.0, 4.0 - position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
            uniform sampler2D uSegni; uniform float uTempo, uLuce; varying vec2 vC;
            float bordo(float d, float w) { return 1.0 - smoothstep(-w, w, d); }
            void main() {
                vec2 casa = clamp(floor(vC), 0.0, 7.0), p = vC - casa - 0.5;
                // Prima riga di dati: scelto, ultima mossa, dove si puo' andare, dove si puo' prendere
                vec4 a = texture2D(uSegni, (casa + 0.5) / vec2(8.0, 16.0));
                vec4 b = texture2D(uSegni, (casa + vec2(0.5, 8.5)) / vec2(8.0, 16.0));
                float w = max(fwidth(vC.x), fwidth(vC.y)) * 0.75;
                bool scura = mod(casa.x + casa.y, 2.0) < 0.5;
                vec3 inchiostro = scura ? vec3(1.0, 0.66, 0.26) : vec3(0.020, 0.009, 0.004);
                vec3 oro = vec3(1.0, 0.44, 0.04), rosso = vec3(0.90, 0.075, 0.03), verde = vec3(0.10, 0.50, 0.22);
                float r = length(p), q = max(abs(p.x), abs(p.y));
                vec4 o = vec4(0.0);
                #define SOPRA(c, k) o = vec4(mix(o.rgb * o.a, (c), (k)) , 1.0) * vec4(1.0, 1.0, 1.0, 0.0) + vec4(0.0, 0.0, 0.0, o.a + (k) * (1.0 - o.a)); o.rgb = o.a > 0.0 ? o.rgb / max(o.a, 1e-4) : o.rgb;
                float angoli = bordo(q - 0.472, w) * (1.0 - bordo(q - 0.408, w)) * bordo(0.220 - min(abs(p.x), abs(p.y)), w);
                float cornice = bordo(q - 0.482, w) * (1.0 - bordo(q - 0.436, w));
                float disco = bordo(r - 0.135, w);
                float anello = bordo(r - 0.468, w) * (1.0 - bordo(r - 0.405, w));
                float alone = exp(-r * r * 7.0);
                float k;
                // L'ultima mossa sono solo gli angoli: l'oro pieno e' di chi si sta muovendo adesso
                k = a.g * angoli * 0.92; SOPRA(inchiostro, k)
                k = b.r * clamp(alone * (0.86 + 0.14 * sin(uTempo * 3.4)), 0.0, 1.0); SOPRA(rosso, k)
                k = a.r * 0.80; SOPRA(oro, k)
                k = a.r * cornice; SOPRA(vec3(1.35, 0.62, 0.08), k)
                k = b.g * (0.30 + 0.55 * cornice); SOPRA(verde, k)
                k = b.b * (0.18 + 0.72 * cornice); SOPRA(rosso, k)
                k = a.b * disco * 0.92; SOPRA(inchiostro, k)
                k = a.a * anello * 0.95; SOPRA(scura ? vec3(1.0, 0.62, 0.42) : vec3(0.42, 0.018, 0.010), k)
                k = b.a * cornice; SOPRA(vec3(1.0, 0.92, 0.70), k)
                if (o.a < 0.003) discard;
                gl_FragColor = vec4(o.rgb * uLuce, o.a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            }`
    });
    const g = new THREE.PlaneGeometry(8, 8); g.rotateX(-Math.PI / 2);
    const velo = new THREE.Mesh(g, m); velo.position.y = 0.0015; velo.renderOrder = 1;

    const NOMI = ['scelto', 'ultima', 'mossa', 'presa', 'scacco', 'aiuto', 'pericolo', 'fuoco'];
    const ora = new Float32Array(64 * 8), meta = new Float32Array(64 * 8);
    return {
        velo,
        /** @param {(casa: number, nome: string) => boolean} acceso  casa = colonna + 8 * traversa (da 0) */
        imposta(acceso) {
            for (let c = 0; c < 64; c++) for (let n = 0; n < 8; n++) meta[c * 8 + n] = acceso(c, NOMI[n]) ? 1 : 0;
        },
        /** Torna vero se qualcosa sta ancora cambiando. */
        passo(dt, tempo) {
            m.uniforms.uTempo.value = tempo;
            let muove = false;
            const su = 1 - Math.exp(-dt * 22), giu = 1 - Math.exp(-dt * 11);
            for (let i = 0; i < ora.length; i++) {
                const d = meta[i] - ora[i];
                if (d === 0) continue;
                ora[i] = Math.abs(d) < 0.01 ? meta[i] : ora[i] + d * (d > 0 ? su : giu);
                const casa = i >> 3, n = i & 7;
                dati[((n >> 2) * 64 + casa) * 4 + (n & 3)] = Math.round(ora[i] * 255);
                muove = true;
            }
            if (muove) t.needsUpdate = true;
            return muove;
        },
        materiale: m
    };
}

/** L'ombra morbida dove il pezzo tocca il legno: senza, i pezzi sembrano galleggiare. */
function contatti(quanti) {
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
        vertexShader: `attribute float forza; varying vec2 vP; varying float vF; void main() { vP = position.xz * 2.0; vF = forza; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 vP; varying float vF; void main() { float r = length(vP); float a = (1.0 - smoothstep(0.42, 1.0, r)); gl_FragColor = vec4(0.03, 0.015, 0.008, a * a * vF); }`
    });
    const mesh = new THREE.InstancedMesh(g, m, quanti);
    const forza = new THREE.InstancedBufferAttribute(new Float32Array(quanti), 1);
    g.setAttribute('forza', forza);
    mesh.frustumCulled = false; mesh.renderOrder = 2;
    const mat = new THREE.Matrix4();
    return {
        mesh,
        aggiorna(pezzi) {
            for (let i = 0; i < quanti; i++) {
                const p = pezzi[i];
                if (!p || !p.mesh.visible) { forza.array[i] = 0; continue; }
                const alto = Math.max(0, p.mesh.position.y - p.suolo);
                const r = p.raggio * 2 * (1.36 + alto * 0.9);
                mat.makeScale(r, 1, r); mat.setPosition(p.mesh.position.x, p.suolo + 0.002, p.mesh.position.z);
                mesh.setMatrixAt(i, mat);
                forza.array[i] = 0.62 * Math.exp(-alto * 3.2) * (p.inPiedi === false ? 0.4 : 1);
            }
            forza.needsUpdate = true; mesh.instanceMatrix.needsUpdate = true;
        }
    };
}

/** Le luci della stanza, fuori fuoco: si vedono solo quando la camera si abbassa. */
function stanza() {
    const n = 74, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), dim = new Float32Array(n);
    let s = 7; const caso = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const tinte = [[1, 0.62, 0.26], [1, 0.74, 0.42], [1, 0.48, 0.18], [0.95, 0.84, 0.66]];
    for (let i = 0; i < n; i++) {
        const a = caso() * Math.PI * 2, r = 19 + caso() * 9;
        pos.set([Math.sin(a) * r, 0.2 + Math.pow(caso(), 1.5) * 8.5, Math.cos(a) * r], i * 3);
        const t = tinte[Math.floor(caso() * tinte.length)], f = 0.25 + caso() * 0.75;
        col.set(t.map((v) => v * f), i * 3); dim[i] = 0.5 + caso() * 1.2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('tinta', new THREE.BufferAttribute(col, 3));
    g.setAttribute('dim', new THREE.BufferAttribute(dim, 1));
    const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uForza: { value: 0.5 }, uAlto: { value: 800 }, uTempo: { value: 0 }, uPunti: { value: 0 } },
        vertexShader: `attribute vec3 tinta; attribute float dim; uniform float uAlto, uTempo; varying vec3 vT;
            void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = dim * uAlto * projectionMatrix[1][1] / -p.z * 0.62;
            vT = tinta * (0.88 + 0.12 * sin(uTempo * (0.3 + dim) + position.x)); }`,
        fragmentShader: `uniform float uForza, uPunti; varying vec3 vT; void main() { if (uPunti < 0.01) discard; float r = length(gl_PointCoord - 0.5) * 2.0; float w = fwidth(r) * 1.5;
            float a = (1.0 - smoothstep(0.93 - w, 0.97, r)) * (0.55 + 0.45 * smoothstep(0.55, 0.95, r)); gl_FragColor = vec4(vT * a * uForza * uPunti, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
}`
    });
    const punti = new THREE.Points(g, m); punti.frustumCulled = false;
    // Il fondo: non nero pieno, ma una stanza al buio con un chiarore caldo all'altezza degli occhi
    const fondo = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, uniforms: { uForza: m.uniforms.uForza },
        vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uForza; varying vec3 vP; void main() {
            float h = exp(-pow((vP.y - 0.06) / 0.20, 2.0)), l = 0.55 + 0.45 * sin(atan(vP.z, vP.x) * 2.0 + 0.8);
            gl_FragColor = vec4(vec3(0.0035, 0.0024, 0.0018) + vec3(0.060, 0.030, 0.014) * h * l * (0.35 + uForza), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }`
    }));
    fondo.renderOrder = -1; punti.add(fondo);
    return { punti, materiale: m };
}

/** Il pulviscolo nel raggio della lampada. */
function polvere(quanta) {
    const pos = new Float32Array(quanta * 3), fase = new Float32Array(quanta);
    let s = 99; const caso = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < quanta; i++) { pos.set([(caso() - 0.5) * 11, 0.3 + caso() * 5, (caso() - 0.5) * 11], i * 3); fase[i] = caso() * 6.28; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('fase', new THREE.BufferAttribute(fase, 1));
    const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTempo: { value: 0 }, uForza: { value: 0 }, uAlto: { value: 800 }, uTinta: { value: new THREE.Color(1, 0.8, 0.5) } },
        vertexShader: `attribute float fase; uniform float uTempo, uAlto; varying float vA;
            void main() { vec3 q = position; float t = uTempo * 0.12;
            q += vec3(sin(t * 1.7 + fase), sin(t * 1.1 + fase * 2.0) * 0.6, cos(t * 1.3 + fase * 1.5)) * 0.55;
            vec4 p = modelViewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * p;
            gl_PointSize = clamp(uAlto * 0.030 / -p.z, 1.0, 14.0); vA = (0.35 + 0.65 * sin(uTempo * 0.6 + fase * 5.0) * sin(uTempo * 0.37 + fase)) * smoothstep(0.8, 2.6, -p.z); }`,
        fragmentShader: `uniform float uForza; uniform vec3 uTinta; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uTinta * max(vA, 0.0) * uForza * exp(-r * r * 3.5), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
}`
    });
    const punti = new THREE.Points(g, m); punti.frustumCulled = false;
    return { punti, materiale: m };
}

export function creaTavolo(scena, { fine, pezziMassimi }) {
    const t = tavola(fine), s = segni(), c = contatti(pezziMassimi), st = stanza(), po = polvere(fine ? 110 : 50);
    scena.add(t.gruppo, s.velo, c.mesh, st.punti, po.punti);

    // Il piano del tavolo: sfuma nella stanza, cosi' non ha un bordo
    const g = new THREE.CircleGeometry(34, 48); g.rotateX(-Math.PI / 2);
    const pianoMat = new THREE.MeshStandardMaterial({ roughness: 0.85, color: 0xa38a74 });
    pianoMat.onBeforeCompile = (sh) => {
        sh.uniforms.uStanza = st.materiale.uniforms.uForza;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMondo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMondo = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMondo; uniform float uStanza;')
            .replace('#include <opaque_fragment>', `
                float r = length(vMondo.xz);
                // L'ombra larga che la tavola lascia sul piano
                vec2 q = max(abs(vMondo.xz) - 4.6, 0.0);
                outgoingLight *= 1.0 - 0.72 * exp(-length(q) * 2.6);
                // Lontano prende il colore del muro: fra piano e stanza non resta una riga
                vec3 muro = vec3(0.0035, 0.0024, 0.0018) + vec3(0.055, 0.0275, 0.0128) * (0.55 + 0.45 * sin(atan(vMondo.z, vMondo.x) * 2.0 + 0.8)) * (0.35 + uStanza);
                outgoingLight = mix(outgoingLight, muro, smoothstep(9.0, 26.0, r));
                #include <opaque_fragment>`);
    };
    const piano = new THREE.Mesh(g, pianoMat);
    piano.position.y = -ALTEZZA; piano.receiveShadow = true;
    scena.add(piano);
    caricaImmagine('tavolo.webp', { ripeti: true }).then((im) => { im.repeat.set(5.2, 5.2); pianoMat.map = im; pianoMat.needsUpdate = true; }).catch(() => {});

    const immagini = new Map();
    return {
        segni: s, contatti: c, stanza: st, polvere: po, suolo: -ALTEZZA,
        /** Cambia il legno della scacchiera. La prima volta che serve, si scarica. */
        async tema(nome) {
            if (!immagini.has(nome)) immagini.set(nome, caricaImmagine(`scacchiera-${nome}.webp`));
            const im = await immagini.get(nome);
            t.materiale.map = im; t.materiale.needsUpdate = true;
            const pietra = nome === 'onyx', { uNoce, uMiele } = t.materiale.userData.tinte;
            // Noce piu' calda e miele piu' pieno: i pezzi chiari, piu' bianchi, ci si vedono sopra
            if (pietra) { uNoce.value.setRGB(1, 1, 1); uMiele.value.setRGB(0.80, 0.76, 0.70); } else { uNoce.value.setRGB(0.92, 0.77, 0.63); uMiele.value.setRGB(0.80, 0.665, 0.485); }
            t.materiale.roughness = pietra ? 0.26 : (fine ? 0.46 : 0.42);
        }
    };
}

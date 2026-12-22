/**
 * L'OBIETTIVO
 *
 * La scena non va dritta sullo schermo: passa da una lente, come al cinema. La
 * luce forte sbava un poco, cio' che e' lontano dal fuoco si ammorbidisce, i
 * bordi scendono nel buio, la pellicola ha la sua grana.
 *
 * Su un computer lento la lente non si usa: scena.js disegna diretto.
 */

import * as THREE from '../../assets/vendor/three-0.169.0.module.min.js';

const VERTICE = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Quanti disegni fanno un fermo immagine. */
export const PASSATE = 16;
/** Punti sparsi bene fra 0 e 1 (Halton). */
function sparso(i, base) { let f = 1, r = 0; while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r; }

export function creaLente(renderer, { campioni, profondo, compatto = true }) {
    const tela = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    tela.frustumCulled = false;
    const scena = new THREE.Scene(); scena.add(tela);
    const occhio = new THREE.Camera();

    // Undici bit per colore invece di sedici: a occhio e' uguale, e la memoria da spostare e' la meta'
    const formato = { type: THREE.HalfFloatType, format: compatto ? THREE.RGBFormat : THREE.RGBAFormat, internalFormat: compatto ? 'R11F_G11F_B10F' : null, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    const grande = new THREE.WebGLRenderTarget(4, 4, { ...formato, depthBuffer: true, samples: campioni });
    const fondo = (w, h) => new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    if (profondo) grande.depthTexture = fondo(4, 4);
    const giu = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, formato));
    const su = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, formato));
    // Il fermo immagine: qui si sommano i disegni, qui sta il risultato. Nascono solo se servono
    let somma = null, pulita = null;

    const scendi = new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false, uniforms: { t: { value: null }, uP: { value: new THREE.Vector2() }, uPrimo: { value: 0 } },
        vertexShader: VERTICE,
        fragmentShader: `uniform sampler2D t; uniform vec2 uP; uniform float uPrimo; varying vec2 vUv;
            vec3 c(vec2 d) { vec3 v = texture2D(t, vUv + d * uP).rgb; return uPrimo > 0.5 ? min(v, vec3(6.0)) : v; }
            void main() { gl_FragColor = vec4(c(vec2(0.0)) * 0.5 + (c(vec2(1.0)) + c(vec2(-1.0)) + c(vec2(1.0, -1.0)) + c(vec2(-1.0, 1.0))) * 0.125, 1.0); }`
    });
    const sali = new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false, uniforms: { t: { value: null }, tSopra: { value: null }, uP: { value: new THREE.Vector2() }, uQuanto: { value: 0.6 } },
        vertexShader: VERTICE,
        fragmentShader: `uniform sampler2D t, tSopra; uniform vec2 uP; uniform float uQuanto; varying vec2 vUv;
            void main() { vec3 s = vec3(0.0);
                s += texture2D(t, vUv + vec2(-2.0, 0.0) * uP).rgb + texture2D(t, vUv + vec2(2.0, 0.0) * uP).rgb + texture2D(t, vUv + vec2(0.0, 2.0) * uP).rgb + texture2D(t, vUv + vec2(0.0, -2.0) * uP).rgb;
                s += 2.0 * (texture2D(t, vUv + uP).rgb + texture2D(t, vUv - uP).rgb + texture2D(t, vUv + vec2(uP.x, -uP.y)).rgb + texture2D(t, vUv + vec2(-uP.x, uP.y)).rgb);
                gl_FragColor = vec4(mix(texture2D(tSopra, vUv).rgb, s / 12.0, uQuanto), 1.0); }`
    });
    // Chi e' molto chiaro pesa meno: senza, il bordo fra un pezzo bianco e il legno scuro fa gli scalini
    const aggiungi = new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        uniforms: { t: { value: grande.texture } }, vertexShader: VERTICE,
        fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main() { vec3 a = texture2D(t, vUv).rgb; gl_FragColor = vec4(a / (1.0 + max(a.r, max(a.g, a.b))), 1.0); }'
    });
    const dividi = new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: VERTICE,
        fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main() { vec4 s = texture2D(t, vUv); s.rgb /= s.a; gl_FragColor = vec4(s.rgb / max(0.02, 1.0 - max(s.r, max(s.g, s.b))), 1.0); }'
    });
    const finale = new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false, toneMapped: true,
        defines: profondo ? { PROFONDO: 1 } : {},
        uniforms: {
            t: { value: grande.texture }, tMezzo: { value: giu[0].texture }, tMorbido: { value: su[0].texture }, tAlone: { value: su[1].texture }, tFondo: { value: grande.depthTexture || null },
            uTempo: { value: 0 }, uFuoco: { value: 12 }, uApertura: { value: 0 }, uVicino: { value: 0.1 }, uLontano: { value: 80 },
            uCentro: { value: new THREE.Vector2(0.5, 0.5) }, uForma: { value: 1.6 }, uBuio: { value: 0 }, uLato: { value: new THREE.Vector2(1, 1) }, uPasso: { value: new THREE.Vector2(1, 1) }, uNetto: { value: 0.22 }, uGioco: { value: 0 }
        },
        vertexShader: VERTICE,
        fragmentShader: `
            uniform sampler2D t, tMezzo, tMorbido, tAlone, tFondo; uniform float uTempo, uFuoco, uApertura, uVicino, uLontano, uForma, uBuio, uGioco, uNetto; uniform vec2 uCentro, uLato, uPasso; varying vec2 vUv;
            float caso(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
            // Dove si disegna piu' fitto dello schermo: quattro assaggi dentro ogni punto
            vec3 peso(vec2 p) { vec3 a = texture2D(t, p).rgb; return a / (1.0 + max(a.r, max(a.g, a.b))); }
            vec3 lisci(vec2 p) { if (uPasso.x * uLato.x > 0.98) return texture2D(t, p).rgb; vec2 d = 1.0 / uLato; vec3 s = peso(p + d * vec2(0.125, 0.375)) + peso(p + d * vec2(-0.375, 0.125)) + peso(p + d * vec2(-0.125, -0.375)) + peso(p + d * vec2(0.375, -0.125)); s *= 0.25; return s / max(0.02, 1.0 - max(s.r, max(s.g, s.b))); }
            void main() {
                vec3 c = lisci(vUv);
                // Mentre si gioca si deve leggere: i contorni si ravvivano un poco, senza aloni
                if (uGioco > 0.01) {
                    vec3 n = texture2D(t, vUv + vec2(0.0, uPasso.y)).rgb, s = texture2D(t, vUv - vec2(0.0, uPasso.y)).rgb, e = texture2D(t, vUv + vec2(uPasso.x, 0.0)).rgb, o = texture2D(t, vUv - vec2(uPasso.x, 0.0)).rgb;
                    c = clamp(c + (c * 4.0 - n - s - e - o) * uNetto * uGioco, min(c, min(min(n, s), min(e, o))), max(c, max(max(n, s), max(e, o))));
                }
                #ifdef PROFONDO
                if (uApertura > 0.001) {
                    float d = texture2D(tFondo, vUv).x;
                    float z = uVicino * uLontano / (uLontano - d * (uLontano - uVicino));
                    // Quasi zero e' la sagoma del pezzo cerchiato d'oro (scena.js), non una cosa vicina: resta a fuoco
                    float k = d < 0.0002 ? 0.0 : clamp((abs(z - uFuoco) / z - 0.045) * uApertura, 0.0, 1.0);
                    c = mix(c, texture2D(tMezzo, vUv).rgb, smoothstep(0.0, 0.30, k));
                    c = mix(c, texture2D(tMorbido, vUv).rgb, smoothstep(0.22, 0.85, k));
                }
                #endif
                vec3 alone = texture2D(tAlone, vUv).rgb;
                c = mix(c, alone, 0.055 * (1.0 - uGioco)) + max(alone - 0.55, 0.0) * mix(0.16, 0.06, uGioco);
                vec2 q = (vUv - uCentro) * vec2(uForma, 1.0);
                float v = smoothstep(mix(0.42, 0.62, uGioco), mix(1.18, 1.35, uGioco), length(q));
                c *= mix(1.0, 0.30, v * (0.82 + 0.18 * uBuio));
                gl_FragColor = vec4(max(c, 0.0), 1.0);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                // La pellicola (ACES) spegne i colori: mentre si gioca si ridanno, e il legno torna legno
                vec3 k = gl_FragColor.rgb; float gr = dot(k, vec3(0.299, 0.587, 0.114));
                k = mix(vec3(gr), k, 1.09); k = mix(k, k * k * (3.0 - 2.0 * k), 0.16);
                gl_FragColor.rgb = mix(gl_FragColor.rgb, clamp(k, 0.0, 1.0), uGioco);
                // Le ombre appena fredde, le luci appena calde; poi la grana, piu' forte nei mezzi toni
                float l = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
                gl_FragColor.rgb += (vec3(0.012, 0.004, -0.010) * l + vec3(-0.004, 0.0, 0.006) * (1.0 - l)) * smoothstep(0.0, 0.2, l);
                float g = caso(floor(vUv * uLato) + fract(uTempo * 7.13) * 311.0) - 0.5;
                gl_FragColor.rgb += g * mix(0.018, 0.034, 4.0 * l * (1.0 - l)) * (1.0 - 0.72 * uGioco);
            }`
    });

    function passa(materiale, meta) { tela.material = materiale; renderer.setRenderTarget(meta); renderer.render(scena, occhio); }

    /** Dal disegno allo schermo: l'alone, il fuori fuoco, i colori. */
    function sviluppa(da, camera, tempo) {
        finale.uniforms.t.value = da.texture;
        giu.forEach((r, i) => {
            scendi.uniforms.t.value = da.texture; scendi.uniforms.uP.value.set(1 / da.width, 1 / da.height); scendi.uniforms.uPrimo.value = i === 0 ? 1 : 0;
            passa(scendi, r); da = r;
        });
        const alza = (basso, sopra, meta, quanto) => {
            sali.uniforms.t.value = basso.texture; sali.uniforms.tSopra.value = sopra.texture; sali.uniforms.uP.value.set(0.75 / basso.width, 0.75 / basso.height); sali.uniforms.uQuanto.value = quanto;
            passa(sali, meta);
        };
        alza(giu[2], giu[1], su[0], 0.62);   // il fuori fuoco
        alza(giu[3], su[0], su[1], 0.72);    // l'alone, piu' largo
        finale.uniforms.uTempo.value = tempo;
        finale.uniforms.uVicino.value = camera.near; finale.uniforms.uLontano.value = camera.far;
        passa(finale, null);
    }

    return {
        finale: finale.uniforms,
        /** Quanto e' grande il disegno (w, h) e quanto lo schermo su cui finisce. */
        misura(w, h, schermoW = w, schermoH = h) {
            // three.js non sa ingrandire la profondita' di prima: la scheda video la rifiuta e resta quella vecchia. Se ne fa una nuova
            if (profondo && (w !== grande.width || h !== grande.height)) { grande.depthTexture.dispose(); grande.depthTexture = finale.uniforms.tFondo.value = fondo(w, h); }
            grande.setSize(w, h);
            giu.forEach((r, i) => r.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
            su[0].setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)); su[1].setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
            finale.uniforms.uLato.value.set(schermoW, schermoH); finale.uniforms.uPasso.value.set(1 / w, 1 / h);
        },
        /** Fa preparare alla scheda video quello che servira' dopo, senza fermare il gioco. */
        prepara(mondo, camera) { renderer.setRenderTarget(grande); renderer.compile(mondo, camera); renderer.setRenderTarget(null); },
        disegna(mondo, camera, tempo) { renderer.setRenderTarget(grande); renderer.render(mondo, camera); sviluppa(grande, camera, tempo); },
        /**
         * Il fermo immagine: la stessa scena disegnata tante volte, ogni volta spostata di meno di
         * un punto, e sommata. Alla fine i bordi sono quelli di una stampa, senza una tela enorme.
         * @param {number} i  quale disegno e', da 0 a PASSATE - 1
         */
        raffina(mondo, camera, tempo, i) {
            const w = grande.width, h = grande.height, e = camera.projectionMatrix.elements, x = e[8], y = e[9], prima = renderer.autoClear;
            if (!somma) { somma = new THREE.WebGLRenderTarget(w, h, { ...formato, format: THREE.RGBAFormat, internalFormat: null }); pulita = new THREE.WebGLRenderTarget(w, h, formato); }
            if (somma.width !== w || somma.height !== h) { somma.setSize(w, h); pulita.setSize(w, h); }
            e[8] += (sparso(i + 1, 2) * 2 - 1) / w; e[9] += (sparso(i + 1, 3) * 2 - 1) / h;
            renderer.setRenderTarget(grande); renderer.render(mondo, camera);
            e[8] = x; e[9] = y;
            // Il primo copre, gli altri si sommano. Pulire la tela non basta: lascia opacita' uno, e il conto torna piu' scuro
            aggiungi.blending = i === 0 ? THREE.NoBlending : THREE.CustomBlending;
            renderer.autoClear = false; passa(aggiungi, somma); renderer.autoClear = prima;
            // Si fa vedere solo ogni tanto: portarlo sullo schermo costa quanto disegnarlo
            if (i === 0 || i === 3 || i === PASSATE - 1) { dividi.uniforms.t.value = somma.texture; passa(dividi, pulita); sviluppa(pulita, camera, tempo); }
        },
        butta() { [grande, ...giu, ...su, somma, pulita].forEach((r) => r && r.dispose()); [scendi, sali, aggiungi, dividi, finale].forEach((m) => m.dispose()); tela.geometry.dispose(); }
    };
}

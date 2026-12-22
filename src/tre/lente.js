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
    const finale = new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false, toneMapped: true,
        defines: profondo ? { PROFONDO: 1 } : {},
        uniforms: {
            t: { value: grande.texture }, tMezzo: { value: giu[0].texture }, tMorbido: { value: su[0].texture }, tAlone: { value: su[1].texture }, tFondo: { value: grande.depthTexture || null },
            uTempo: { value: 0 }, uFuoco: { value: 12 }, uApertura: { value: 0 }, uVicino: { value: 0.1 }, uLontano: { value: 80 },
            uCentro: { value: new THREE.Vector2(0.5, 0.5) }, uForma: { value: 1.6 }, uBuio: { value: 0 }, uLato: { value: new THREE.Vector2(1, 1) }, uPasso: { value: new THREE.Vector2(1, 1) }, uGioco: { value: 0 }
        },
        vertexShader: VERTICE,
        fragmentShader: `
            uniform sampler2D t, tMezzo, tMorbido, tAlone, tFondo; uniform float uTempo, uFuoco, uApertura, uVicino, uLontano, uForma, uBuio, uGioco; uniform vec2 uCentro, uLato, uPasso; varying vec2 vUv;
            float caso(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
            void main() {
                vec3 c = texture2D(t, vUv).rgb;
                // Mentre si gioca si deve leggere: i contorni si ravvivano un poco, senza aloni
                if (uGioco > 0.01) {
                    vec3 n = texture2D(t, vUv + vec2(0.0, uPasso.y)).rgb, s = texture2D(t, vUv - vec2(0.0, uPasso.y)).rgb, e = texture2D(t, vUv + vec2(uPasso.x, 0.0)).rgb, o = texture2D(t, vUv - vec2(uPasso.x, 0.0)).rgb;
                    c = clamp(c + (c * 4.0 - n - s - e - o) * 0.16 * uGioco, min(c, min(min(n, s), min(e, o))), max(c, max(max(n, s), max(e, o))));
                }
                #ifdef PROFONDO
                    float d = texture2D(tFondo, vUv).x;
                    float z = uVicino * uLontano / (uLontano - d * (uLontano - uVicino));
                    // Quasi zero e' la sagoma del pezzo cerchiato d'oro (scena.js), non una cosa vicina: resta a fuoco
                    float k = d < 0.0002 ? 0.0 : clamp((abs(z - uFuoco) / z - 0.045) * uApertura, 0.0, 1.0);
                    c = mix(c, texture2D(tMezzo, vUv).rgb, smoothstep(0.0, 0.30, k));
                    c = mix(c, texture2D(tMorbido, vUv).rgb, smoothstep(0.22, 0.85, k));
                #endif
                vec3 alone = texture2D(tAlone, vUv).rgb;
                c = mix(c, alone, 0.055 * (1.0 - uGioco)) + max(alone - 0.55, 0.0) * mix(0.16, 0.06, uGioco);
                vec2 q = (vUv - uCentro) * vec2(uForma, 1.0);
                float v = smoothstep(mix(0.42, 0.62, uGioco), mix(1.18, 1.35, uGioco), length(q));
                c *= mix(1.0, 0.30, v * (0.82 + 0.18 * uBuio));
                gl_FragColor = vec4(max(c, 0.0), 1.0);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                // Le ombre appena fredde, le luci appena calde; poi la grana, piu' forte nei mezzi toni
                float l = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
                gl_FragColor.rgb += (vec3(0.012, 0.004, -0.010) * l + vec3(-0.004, 0.0, 0.006) * (1.0 - l)) * smoothstep(0.0, 0.2, l);
                float g = caso(floor(vUv * uLato) + fract(uTempo * 7.13) * 311.0) - 0.5;
                gl_FragColor.rgb += g * mix(0.018, 0.034, 4.0 * l * (1.0 - l)) * (1.0 - 0.72 * uGioco);
            }`
    });

    function passa(materiale, meta) { tela.material = materiale; renderer.setRenderTarget(meta); renderer.render(scena, occhio); }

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
        disegna(mondo, camera, tempo) {
            renderer.setRenderTarget(grande); renderer.render(mondo, camera);
            let da = grande;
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
        },
        butta() { [grande, ...giu, ...su].forEach((r) => r.dispose()); [scendi, sali, finale].forEach((m) => m.dispose()); tela.geometry.dispose(); }
    };
}

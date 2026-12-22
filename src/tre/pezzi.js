/**
 * I PEZZI DI LEGNO
 *
 * Le forme arrivano da assets/tre/pezzi.bin (le costruisce strumenti/tre/pezzi.py):
 * posizioni, normali e, per ogni punto, quanta luce gli arriva. Il legno invece non
 * e' una foto incollata sopra: ogni pezzo e' tagliato da un tronco, con gli anelli
 * che lo attraversano, e nessuno e' uguale all'altro.
 */

import * as THREE from '../../assets/vendor/three-0.169.0.module.min.js';

const DOVE = new URL('../../assets/tre/', import.meta.url);

/**
 * Le due serie, per ciascun tema della scacchiera: [chiaro, scuro] della venatura, quanto
 * e' ruvido il legno e quanta vernice ha sopra.
 *
 * I chiari sono quasi opachi (titolare, 22.12.2026: «riflette un po' la luce, soprattutto
 * nei bianchi»): col sole in faccia le teste e le basi diventavano macchie bianche, e la
 * venatura spariva. Avorio e non crema: il giallo e' delle case chiare, e ci si confondevano.
 */
const LEGNI = { w: ['#E6D7BA', '#B28A5C'], b: ['#452013', '#140906'], anelli: 0.50, ruvido: { w: 0.52, b: 0.34 }, vernice: { w: 0.12, b: 0.55 }, punta: { w: '#3E2114', b: '#F2CE8A' } };
export const SERIE = {
    classic: LEGNI,
    onyx: { w: ['#D3CCBC', '#B3AA96'], b: ['#2A2C2F', '#121417'], anelli: 0.25, ruvido: { w: 0.54, b: 0.20 }, vernice: { w: 0.05, b: 0.55 }, punta: { w: '#23262A', b: '#E9DDBF' } },
    club: LEGNI
};

/**
 * La punta di legno opposto, come nelle vecchie serie da torneo: scura sui pezzi chiari,
 * chiara su quelli scuri. Dall'alto e' la prima cosa che si vede, e dice chi e' il pezzo:
 * la croce del re, la corona e la pallina della donna, la pallina dell'alfiere, il fondo della torre.
 * [da che altezza, fino a che altezza, quanto larga, da che altezza le punte della corona]. Le quote stanno in strumenti/tre/pezzi.py.
 */
export const PUNTA = { K: [1.462, 9, 9, 9], Q: [9, 9, 0, 1.262], B: [1.137, 9, 9, 9], R: [0.80, 0.876, 0.1715, 9], N: [9, 9, 0, 9], P: [9, 9, 0, 9] };

export async function caricaForme() {
    const [indice, blob] = await Promise.all([
        fetch(new URL('pezzi.json', DOVE)).then((r) => { if (!r.ok) throw new Error('forme: ' + r.status); return r.json(); }),
        fetch(new URL('pezzi.bin', DOVE)).then((r) => { if (!r.ok) throw new Error('forme: ' + r.status); return r.arrayBuffer(); })
    ]);
    const forme = {};
    for (const [tipo, v] of Object.entries(indice)) {
        const q = new Uint16Array(blob, v.pos, v.vertici * 4);
        const pos = new Float32Array(v.vertici * 3);
        for (let i = 0; i < v.vertici; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = v.min[k] + (q[i * 4 + k] / 65535) * (v.max[k] - v.min[k]);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const no = new THREE.InterleavedBuffer(new Int8Array(blob, v.nor, v.vertici * 4), 4);
        g.setAttribute('normal', new THREE.InterleavedBufferAttribute(no, 3, 0, true));
        g.setAttribute('ombra', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Uint8Array(blob, v.nor, v.vertici * 4), 4), 1, 3, true));
        g.setIndex(new THREE.BufferAttribute(new Uint16Array(blob, v.tri, v.triangoli * 3), 1));
        g.computeBoundingSphere(); g.computeBoundingBox();
        forme[tipo.toUpperCase()] = g;
    }
    return forme;
}

export async function caricaImmagine(nome, { colore = true, ripeti = false } = {}) {
    const t = await new THREE.TextureLoader().loadAsync(new URL(nome, DOVE).href);
    if (colore) t.colorSpace = THREE.SRGBColorSpace;
    if (ripeti) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
}

/** Il legno: un materiale solo, con un seme diverso per ogni pezzo. */
export function legno(grana, uniformiComuni, fine) {
    const m = fine
        ? new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.16 })
        : new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0 });
    const u = { uChiaro: { value: new THREE.Color() }, uScuro: { value: new THREE.Color() }, uSeme: { value: new THREE.Vector4() }, uAnelli: { value: 1 }, uAcceso: { value: 0 }, uPunta: { value: new THREE.Vector4(9, 9, 0, 9) }, uTinta: { value: new THREE.Color() }, uChiari: { value: 0 } };
    m.userData.u = u;
    m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, u, uniformiComuni, { uGrana: { value: grana } });
        s.vertexShader = s.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float ombra; varying float vOmbra; varying vec3 vPunto;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOmbra = ombra; vPunto = position;');
        s.fragmentShader = s.fragmentShader
            .replace('#include <common>', `#include <common>
                uniform sampler2D uGrana; uniform vec3 uChiaro, uScuro; uniform vec4 uSeme; uniform float uAnelli, uAcceso; uniform vec3 uTinta; uniform vec4 uPunta; uniform float uChiari;
                varying float vOmbra; varying vec3 vPunto;
                float gLegno, gPunta;`)
            .replace('#include <color_fragment>', `#include <color_fragment>
                {
                    float c = cos(uSeme.w), s = sin(uSeme.w);
                    vec3 p = vec3(c * vPunto.x - s * vPunto.z, vPunto.y, s * vPunto.x + c * vPunto.z);
                    float nube = texture2D(uGrana, vec2(p.x + p.z * 0.7, p.y * 0.55) * 0.55 + uSeme.xy).r - 0.5;
                    float d = length(p.xz + vec2(0.62, 0.30) + uSeme.xy * 0.25 + nube * 0.16) * 13.0 + p.y * 0.55;
                    float f = fract(d);
                    float anello = smoothstep(0.0, 0.82, f) * (1.0 - smoothstep(0.86, 1.0, f));
                    float fibra = texture2D(uGrana, vec2(atan(p.z, p.x) * 0.477465 + d * 0.013, p.y * 0.42 + uSeme.z)).g - 0.5;
                    // I pori: trattini scuri lungo il tronco. Da lontano sarebbero sfarfallio, e si sciolgono
                    float vicino = 1.0 - smoothstep(0.006, 0.022, fwidth(vPunto.y) + fwidth(vPunto.x) + fwidth(vPunto.z));
                    float poro = smoothstep(0.60, 0.86, texture2D(uGrana, vec2(atan(p.z, p.x) * 2.6 + d * 0.05, p.y * 1.7 + uSeme.z)).g) * vicino;
                    float t = 0.22 + uAnelli * (0.52 * anello + 0.95 * fibra + 0.30 * poro) + 0.60 * nube;
                    gLegno = clamp(t, 0.0, 1.0);
                    diffuseColor.rgb = mix(uChiaro, uScuro, gLegno);
                    float fy = fwidth(vPunto.y) + 1e-5, lr = length(vPunto.xz), fr = fwidth(lr) + 1e-5;
                    float punta = smoothstep(-fy, fy, vPunto.y - uPunta.x) * smoothstep(-fy, fy, uPunta.y - vPunto.y) * smoothstep(-fr, fr, uPunta.z - lr);
                    punta = max(punta, smoothstep(-fy, fy, vPunto.y - uPunta.w) * smoothstep(-fr, fr, lr - 0.220)); gPunta = punta;
                    diffuseColor.rgb = mix(diffuseColor.rgb, uTinta, punta);
                }`)
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
                roughnessFactor = clamp(roughnessFactor + (gLegno - 0.4) * 0.16, 0.05, 1.0);`)
            // L'ombra propria pesa sulla luce diffusa della stanza, poco su quella diretta
            .replace('#include <aomap_fragment>', `
                {
                    float o = vOmbra, os = clamp(o * o * 1.25, 0.0, 1.0);
                    reflectedLight.indirectDiffuse *= o;
                    reflectedLight.indirectSpecular *= os;
                    reflectedLight.directDiffuse *= mix(0.62, 1.0, o);
                    #ifdef USE_CLEARCOAT
                        clearcoatSpecularIndirect *= os;
                    #endif
                    // Il contorno: i pezzi chiari hanno il bordo scuro, quelli scuri un filo di luce. Cosi' si staccano dalla casa
                    float orlo = pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), 2.4);
                    float chiaro = mix(uChiari, 1.0 - uChiari, gPunta);   // la punta e' del legno opposto, e anche il suo bordo
                    // Il bordo dei chiari scende nel bruno, non nel grigio: e' legno, non porcellana
                    vec3 bruno = mix(vec3(1.0), vec3(0.50, 0.34, 0.20), chiaro * orlo);
                    reflectedLight.directDiffuse *= bruno; reflectedLight.indirectDiffuse *= bruno;
                    totalEmissiveRadiance += diffuseColor.rgb * uAcceso + vec3(1.0, 0.70, 0.44) * 0.30 * (1.0 - chiaro) * orlo * (0.35 + 0.65 * o);
                }`);
    };
    m.customProgramCacheKey = () => 'legno' + (fine ? 1 : 0);
    return m;
}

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

/** Le due serie, per ciascun tema della scacchiera: [chiaro, scuro] della venatura. */
export const SERIE = {
    classic: { w: ['#F0DCB2', '#CFA768'], b: ['#3A2318', '#160C08'], anelli: 1, lucido: 0.30 },
    onyx: { w: ['#ECE7DB', '#C2B9A6'], b: ['#2A2C2F', '#0D0E10'], anelli: 0.35, lucido: 0.20 },
    club: { w: ['#F0DCB2', '#CFA768'], b: ['#3A2318', '#160C08'], anelli: 1, lucido: 0.30 }
};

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
    const u = { uChiaro: { value: new THREE.Color() }, uScuro: { value: new THREE.Color() }, uSeme: { value: new THREE.Vector4() }, uAnelli: { value: 1 }, uAcceso: { value: 0 } };
    m.userData.u = u;
    m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, u, uniformiComuni, { uGrana: { value: grana } });
        s.vertexShader = s.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float ombra; varying float vOmbra; varying vec3 vPunto;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOmbra = ombra; vPunto = position;');
        s.fragmentShader = s.fragmentShader
            .replace('#include <common>', `#include <common>
                uniform sampler2D uGrana; uniform vec3 uChiaro, uScuro; uniform vec4 uSeme; uniform float uAnelli, uAcceso;
                varying float vOmbra; varying vec3 vPunto;
                float gLegno;`)
            .replace('#include <color_fragment>', `#include <color_fragment>
                {
                    float c = cos(uSeme.w), s = sin(uSeme.w);
                    vec3 p = vec3(c * vPunto.x - s * vPunto.z, vPunto.y, s * vPunto.x + c * vPunto.z);
                    float nube = texture2D(uGrana, vec2(p.x + p.z * 0.7, p.y * 0.55) * 0.55 + uSeme.xy).r - 0.5;
                    float d = length(p.xz + vec2(0.62, 0.30) + uSeme.xy * 0.25 + nube * 0.16) * 13.0 + p.y * 0.55;
                    float f = fract(d);
                    float anello = smoothstep(0.0, 0.82, f) * (1.0 - smoothstep(0.86, 1.0, f));
                    float fibra = texture2D(uGrana, vec2(atan(p.z, p.x) * 0.477465 + d * 0.013, p.y * 0.42 + uSeme.z)).g - 0.5;
                    float t = 0.30 + uAnelli * (0.34 * anello + 0.62 * fibra) + 0.55 * nube;
                    gLegno = clamp(t, 0.0, 1.0);
                    diffuseColor.rgb = mix(uChiaro, uScuro, gLegno);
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
                    totalEmissiveRadiance += diffuseColor.rgb * uAcceso;
                }`);
    };
    m.customProgramCacheKey = () => 'legno' + (fine ? 1 : 0);
    return m;
}

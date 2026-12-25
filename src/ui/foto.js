/**
 * LA FOTO DELL'APERTURA (23.12.2026)
 *
 * Il titolare: «perché appena apro esce la foto della vecchia scacchiera». Era quella piatta: la scena in 3D
 * arriva qualche secondo dopo il gioco, e nell'attesa si vedeva lei.
 *
 * Adesso la pagina nasce gia' col posto della scena: le righe in testa a index.html scrivono data-tre e
 * data-arriva su <html>. In quel posto va una foto della scacchiera vera, presa dalla stessa parte e messa
 * nello stesso punto (il conto e' in posa.js). Quando la scena e' pronta le entra sopra, e la partita parte.
 *
 * Se la scena non viene, tornaPiatta() rimette la scacchiera di sempre: il gioco non aspetta mai il 3D. Nemmeno
 * chi comincia subito una partita: oltre ATTESA_MS gioca su quella piatta, e la scena entra quando puo'.
 */

import { fotoPer, primaPosa, sovrapponi } from './posa.js';

const ATTESA_MS = 1500;
/** Quale foto serve a questo schermo, e dove va. Chi torna la trova gia' li': la mette index.html, appena nasce. */
const CHIAVE = 'zerouno_3d_foto';

const pagina = document.documentElement;
const inAttesa = () => pagina.dataset.arriva === '1';
const prese = new Map(window.__foto ? [window.__foto] : []);     // le foto gia' chieste, per nome
let figura = null, quale, orologio = 0, guardia = null, righello = null;     // `quale`: null se qui la scacchiera intera non ci sta

/**
 * Il posto della scacchiera nel menu: accanto al pannello, o sopra. E sempre sopra la barra.
 * @param {DOMRect} r  dove sta la scena
 */
export function postoNelMenu(r) {
    const misure = (q) => document.querySelector(q).getBoundingClientRect();
    const pannello = misure('#vistaMenu'), aperta = misure('#vistaMenu [data-pagina]:not([hidden])'), fondo = Math.min(r.bottom, misure('#barraMenu').top - 4);
    // A schermo intero la scena passa anche sotto la testata, la scacchiera no
    const cima = Math.max(r.top, misure('.zu-testata').bottom);
    return pannello.left > r.left + r.width * 0.3 ? { left: r.left, right: pannello.left, top: cima, bottom: fondo }
        // Nella home il pannello comincia piu' in su delle parole: e' il velo che le fa leggere
        : { left: r.left, right: r.right, top: cima, bottom: Math.max(cima + 80, Math.min(fondo, Math.max(pannello.top, aperta.top))) };
}

/** Mette la foto dove sta per comparire la scacchiera. Si rifa' a ogni cambio di misura. */
function colloca() {
    const strato = document.getElementById('treFoto'), r = strato.getBoundingClientRect();
    // Il foglio di stile non c'e' ancora, o si e' su un'altra pagina: le misure sarebbero sbagliate, e resterebbero nella memoria
    if (!inAttesa() || getComputedStyle(strato).position !== 'absolute' || r.width < 2 || r.height < 2) return;
    const posa = primaPosa(r, postoNelMenu(r)), scelta = posa.intera ? fotoPer(posa) : null;
    if (scelta !== quale) {
        quale = scelta; figura = null;
        if (scelta) carica(scelta).catch(() => { /* resta il buio, poi la scena */ }); else strato.replaceChildren();
    }
    if (!figura) return;
    Object.assign(figura.style, sovrapponi(quale, posa, r));
    if (strato.firstChild !== figura) strato.replaceChildren(figura);
    const cosa = JSON.stringify({ schermo: innerWidth + 'x' + innerHeight, file: quale.file, come: figura.style.cssText });
    try { if (localStorage.getItem(CHIAVE) !== cosa) localStorage.setItem(CHIAVE, cosa); } catch { /* memoria chiusa: la volta dopo si aspetta un attimo */ }
}

/** Con `fetch`, non con un'immagine: quella farebbe aspettare window.onload, cioe' il gioco. */
async function prendi(file) {
    const risposta = await fetch(file);
    if (!risposta.ok) throw new Error('foto: ' + risposta.status);
    const nuova = new Image();
    nuova.decoding = 'sync'; nuova.src = URL.createObjectURL(await risposta.blob());
    return nuova;
}

async function carica(foto) {
    if (!prese.has(foto.file)) prese.set(foto.file, prendi(foto.file));
    const nuova = await prese.get(foto.file);
    if (foto !== quale || !inAttesa()) return;
    figura = nuova;
    colloca();
}

/** La scena e' pronta: d'ora in poi decide lei. La foto resta sotto, finche' non l'ha coperta. */
export function smettiDiAspettare() {
    clearTimeout(orologio); orologio = 0;
    if (guardia) guardia.disconnect();
    guardia = null;
}

/** La scena e' in vista, o non verra' piu': la foto non serve. */
export function togliFoto() {
    smettiDiAspettare();
    delete pagina.dataset.arriva;
    if (righello) righello.disconnect();
    righello = null; window.removeEventListener('resize', colloca);
    if (figura) URL.revokeObjectURL(figura.src);
    quale = figura = null; prese.clear();
    const strato = document.getElementById('treFoto');
    if (strato) strato.replaceChildren();
}

/** La scena non viene, o non si puo' piu' aspettare: ecco la scacchiera piatta. */
export function tornaPiatta() {
    if (!inAttesa()) return;
    delete pagina.dataset.tre;
    togliFoto();
}

/** Una partita e' cominciata prima della scena: si aspetta un attimo, non di piu'. */
function badaAllaPartita() {
    const { vista, faccia } = document.body.dataset, gioca = vista === 'partita';
    const sopra = ['supportSheet', 'cartello'].map((id) => document.getElementById(id)).filter(Boolean);
    // Uno di fronte all'altro la scacchiera e' piatta comunque
    if (gioca && faccia === '1') return tornaPiatta();
    // Col foglio dei social o col cartello dello sponsor non si gioca ancora: il tempo parte quando se ne vanno
    if (gioca) for (const foglio of sopra) guardia.observe(foglio, { attributes: true, attributeFilter: ['class'] });
    if (!gioca || sopra.some((foglio) => !foglio.classList.contains('hidden'))) { clearTimeout(orologio); orologio = 0; }
    else if (!orologio) orologio = setTimeout(tornaPiatta, ATTESA_MS);
}

if (inAttesa()) {
    guardia = new MutationObserver(badaAllaPartita); righello = new ResizeObserver(colloca);
    guardia.observe(document.body, { attributes: true, attributeFilter: ['data-vista', 'data-faccia'] });
    for (const q of ['#treFoto', '#vistaMenu', '.zu-testata']) righello.observe(document.querySelector(q));
    window.addEventListener('resize', colloca);
    // Subito, se il foglio di stile c'e' gia'
    colloca(); badaAllaPartita();
}

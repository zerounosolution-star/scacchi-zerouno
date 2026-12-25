/**
 * Una pagina finta, quel tanto che basta per provare un modulo dello schermo
 * senza browser. Gli elementi con un id sono quelli veri di index.html, con le
 * classi e gli attributi che hanno li': un id sbagliato da' null, come nel
 * browser. Le misure sono alla buona: ogni pezzo e' alto 40, uno sotto l'altro.
 * Quelle vere, il disegno e la tastiera del telefono si provano in Chrome.
 */

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');

export class Elemento {
    constructor(tag = 'div', attributi = {}) {
        this.tagName = tag.toUpperCase();
        this.attributi = attributi;
        this.id = attributi.id || '';
        this.children = [];
        this.parentNode = null;
        this.dataset = {};
        this.value = '';
        this.placeholder = attributi.placeholder || '';
        this.disabled = 'disabled' in attributi;
        this.hidden = 'hidden' in attributi;
        this.ascolti = {};
        this.scrollTop = 0;
        this.testo = '';
        this.stile = {};
        this.style = { setProperty: (nome, valore) => { this.stile[nome] = valore; } };
        const classi = new Set((attributi.class || '').split(/\s+/).filter(Boolean));
        this.classList = {
            add: (...c) => c.forEach((x) => classi.add(x)),
            remove: (...c) => c.forEach((x) => classi.delete(x)),
            contains: (c) => classi.has(c),
            toggle: (c, v = !classi.has(c)) => { if (v) classi.add(c); else classi.delete(c); return v; }
        };
    }
    get className() { return ''; }
    set className(valore) { this.classList.add(...valore.split(/\s+/).filter(Boolean)); }
    /** Come nel browser: il testo di un elemento comprende quello dei figli. */
    get textContent() { return this.children.length ? this.children.map((f) => f.textContent).join('') : this.testo; }
    set textContent(valore) { this.children = []; this.testo = String(valore); }
    set innerHTML(valore) { throw new Error(`testo scritto come HTML: ${valore}`); }
    append(...figli) {
        for (let f of figli) {
            if (typeof f === 'string') { const testo = f; f = new Elemento('#testo'); f.textContent = testo; }
            this.children.push(f);
            f.parentNode = this;
        }
    }
    appendChild(figlio) { this.append(figlio); return figlio; }
    replaceChildren(...figli) { this.children = []; this.testo = ''; this.append(...figli); }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((f) => f !== this); }
    setAttribute(nome, valore) { this.attributi[nome] = String(valore); }
    getAttribute(nome) { return this.attributi[nome] ?? null; }
    hasAttribute(nome) { return nome in this.attributi; }
    removeAttribute(nome) { delete this.attributi[nome]; }
    cloneNode() { return new Elemento(this.tagName, { ...this.attributi }); }
    /** Chi ha un id si ritrova anche dopo: getElementById da' quello nuovo. */
    replaceWith(altro) {
        const p = this.parentNode;
        if (p) { p.children[p.children.indexOf(this)] = altro; altro.parentNode = p; }
        if (this.quandoCambia) { altro.quandoCambia = this.quandoCambia; this.quandoCambia(altro); }
    }
    contains(altro) { for (let e = altro; e; e = e.parentNode) if (e === this) return true; return false; }
    addEventListener(tipo, fn, come) { (this.ascolti[tipo] ||= []).push({ fn, prima: come === true || Boolean(come && come.capture), una: Boolean(come && come.once) }); }
    removeEventListener(tipo, fn) { this.ascolti[tipo] = (this.ascolti[tipo] || []).filter((a) => a.fn !== fn); }
    /** Succede qualcosa su questo elemento. Prima lo sa chi lo contiene, se l'ha chiesto (capture). Torna cosa ne hanno fatto. */
    succede(tipo, dati = {}) {
        const evento = { type: tipo, target: this, fermato: false, sparito: false, preventDefault() { this.fermato = true; }, stopPropagation() { this.sparito = true; }, ...dati };
        const strada = [];
        for (let e = this; e; e = e.parentNode) strada.unshift(e);
        for (const e of strada) {
            if (evento.sparito) break;
            for (const ascolta of [...e.ascolti[tipo] || []]) if (e === this || ascolta.prima) {
                if (ascolta.una) e.removeEventListener(tipo, ascolta.fn);
                ascolta.fn(evento);
            }
        }
        return evento;
    }
    focus(come) { document.activeElement = this; this.comeIlFuoco = come; }
    blur() { document.activeElement = document.body; }
    /** Vero se ne' lui ne' chi lo contiene e' nascosto. */
    get siVede() { for (let e = this; e; e = e.parentNode) if (e.classList.contains('hidden')) return false; return true; }
    getClientRects() { return this.siVede ? [this.getBoundingClientRect()] : []; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    get parentElement() { return this.parentNode; }

    /* Le misure. Chi ha un id e contiene altri e' alto quanto loro, fino a `massimo`: poi scorre */
    get scrollHeight() { return this.children.reduce((somma, figlio) => somma + figlio.alto, 0); }
    get alto() {
        if (this.classList.contains('hidden')) return 0;
        const inRiga = this.children.every((f) => ['#TESTO', 'BDI'].includes(f.tagName));
        return this.id && !inRiga ? Math.min(this.scrollHeight, this.massimo ?? Infinity) : 40;
    }
    get offsetTop() {
        const fratelli = this.parentNode ? this.parentNode.children : [];
        return fratelli.slice(0, Math.max(0, fratelli.indexOf(this))).reduce((somma, figlio) => somma + figlio.alto, 0);
    }
    getBoundingClientRect() {
        const padre = this.parentNode;
        const top = padre && this.siVede ? padre.getBoundingClientRect().top + this.offsetTop - padre.scrollTop : 0;
        return { top, bottom: top + (this.siVede ? this.alto : 0) };
    }
}

/**
 * Mette al suo posto la pagina, la finestra e la memoria locale.
 * @param {{ largo?: number, dita?: boolean, dentro?: Record<string, string[]>, senza?: string[] }} [come]
 *   largo: quanto e' largo lo schermo; dita: si usa con le dita (telefono, tavoletta);
 *   dentro: quali id stanno dentro quali; senza: id che questa pagina non ha (la versione di prima)
 */
export function montaPagina({ largo = 390, dita = largo < 900, dentro = {}, senza = [] } = {}) {
    const elementi = new Map();
    for (const [, tag, dentroAlTag, testo, chiude] of html.matchAll(/<([a-z0-9]+)\b((?:\s+[a-zA-Z:-]+(?:="[^"]*")?)*)\s*\/?>([^<]*)(<\/)?/g)) {
        const attributi = Object.fromEntries([...dentroAlTag.matchAll(/([a-zA-Z:-]+)(?:="([^"]*)")?/g)].map(([, k, v]) => [k, v ?? '']));
        if (!attributi.id || senza.includes(attributi.id)) continue;
        const elemento = new Elemento(tag, attributi);
        if (chiude) elemento.textContent = testo.trim();
        elemento.quandoCambia = (nuovo) => elementi.set(attributi.id, nuovo);
        elementi.set(attributi.id, elemento);
    }
    for (const [padre, figli] of Object.entries(dentro)) elementi.get(padre)?.append(...figli.map((id) => elementi.get(id)).filter(Boolean));

    const corpo = new Elemento('body');
    const finestra = new Elemento('window');
    const memoria = new Map();
    const documento = new Elemento('document');
    Object.assign(documento, {
        body: corpo, documentElement: new Elemento('html'), activeElement: corpo, hidden: false,
        getElementById: (id) => elementi.get(id) ?? null,
        contains: (e) => elementi.has(e.id),
        createElement: (tag) => new Elemento(tag)
    });
    Object.assign(finestra, {
        innerWidth: largo, scrollY: 0,
        scrollTo: (x, y) => { finestra.scrollY = y; },
        dispatchEvent: (evento) => finestra.succede(evento.type, { detail: evento.detail }),
        matchMedia: (domanda) => ({ matches: domanda === '(pointer: coarse)' ? dita : finestra.innerWidth >= Number((domanda.match(/min-width:\s*(\d+)px/) || [])[1]) })
    });
    globalThis.document = documento;
    globalThis.window = finestra;
    globalThis.requestAnimationFrame = (fn) => fn();
    globalThis.localStorage = {
        getItem: (k) => (memoria.has(k) ? memoria.get(k) : null),
        setItem: (k, v) => { memoria.set(k, String(v)); },
        removeItem: (k) => { memoria.delete(k); }
    };
    return { elementi, memoria, finestra, documento, corpo };
}

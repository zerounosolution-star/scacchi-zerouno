/**
 * I FOGLI
 *
 * Le finestre del gioco (sostegno, condivisione, fine partita, uscita da
 * una partita online) sono «fogli»: sul telefono salgono dal basso, sul
 * computer stanno al centro. Il disegno sta in styles.css; qui c'e' il
 * comportamento, uguale per tutti (la fine partita e' una pagina intera,
 * ma si apre e si chiude allo stesso modo):
 *
 * - si aprono con il fuoco dentro, sul primo comando (o su quello chiesto);
 * - il Tab gira dentro il foglio e non scappa nella pagina sotto;
 * - Esc, un tocco fuori o un tasto [data-chiudi] li chiudono;
 * - chiudendo, il fuoco torna dov'era prima.
 *
 * Sopra un foglio se ne puo' aprire un altro: si chiudono in ordine.
 */

const pila = [];

const FOCALIZZABILI = 'button:not([disabled]):not(.hidden), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function visibile(el) {
    return Boolean(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
}

/** Vero se il foglio con quell'identificativo e' aperto. */
export function foglioAperto(id) {
    const velo = document.getElementById(id);
    return Boolean(velo && !velo.classList.contains('hidden'));
}

/**
 * Apre un foglio.
 *
 * @param {string} id  identificativo del velo (.zu-velo)
 * @param {object} [opzioni]
 * @param {string} [opzioni.fuoco]  identificativo del comando da cui partire
 * @param {(motivo: string) => void} [opzioni.alChiudere]  chiamata una volta, alla chiusura
 */
export function apriFoglio(id, { fuoco = null, alChiudere = null } = {}) {
    const velo = document.getElementById(id);
    if (!velo || foglioAperto(id)) return;

    velo.classList.remove('hidden');
    pila.push({ id, prima: document.activeElement, alChiudere });

    // La fine partita non ha un foglio, ha una pagina: il resto e' uguale
    const foglio = velo.querySelector('.zu-foglio, .zu-fine__corpo');
    if (foglio && !foglio.hasAttribute('tabindex')) foglio.setAttribute('tabindex', '-1');

    const scelto = fuoco ? document.getElementById(fuoco) : null;
    const primo = scelto || (foglio && [...foglio.querySelectorAll(FOCALIZZABILI)].find(visibile));
    requestAnimationFrame(() => (primo || foglio || velo).focus({ preventScroll: true }));
}

/**
 * Chiude un foglio, se e' aperto.
 *
 * @param {string} id
 * @param {string} [motivo]  'scelta' (un comando del foglio), 'esc', 'fuori', 'codice'
 */
export function chiudiFoglio(id, motivo = 'scelta') {
    const velo = document.getElementById(id);
    if (!velo || !foglioAperto(id)) return;

    velo.classList.add('hidden');

    const i = pila.findIndex((voce) => voce.id === id);
    const voce = i >= 0 ? pila.splice(i, 1)[0] : null;
    if (!voce) return;

    if (voce.prima && document.contains(voce.prima) && typeof voce.prima.focus === 'function' && visibile(voce.prima)) {
        voce.prima.focus({ preventScroll: true });
    }
    if (voce.alChiudere) voce.alChiudere(motivo);
}

/** Chiude tutti i fogli aperti, dall'ultimo al primo. */
export function chiudiFogli() {
    for (const { id } of [...pila].reverse()) chiudiFoglio(id, 'codice');
}

/** Collega Esc, il tocco fuori e i tasti [data-chiudi] di tutti i fogli della pagina. */
export function setupFogli() {
    document.querySelectorAll('.zu-velo').forEach((velo) => {
        velo.addEventListener('click', (evento) => {
            if (evento.target === velo) chiudiFoglio(velo.id, 'fuori');
        });
        velo.querySelectorAll('[data-chiudi]').forEach((tasto) => {
            tasto.addEventListener('click', () => chiudiFoglio(velo.id, 'scelta'));
        });
    });

    document.addEventListener('keydown', (evento) => {
        if (!pila.length) return;
        const cima = document.getElementById(pila[pila.length - 1].id);
        if (!cima) return;

        if (evento.key === 'Escape') {
            evento.preventDefault();
            chiudiFoglio(cima.id, 'esc');
            return;
        }

        if (evento.key !== 'Tab') return;
        const comandi = [...cima.querySelectorAll(FOCALIZZABILI)].filter(visibile);
        if (!comandi.length) return;
        const primo = comandi[0];
        const ultimo = comandi[comandi.length - 1];
        if (evento.shiftKey && (document.activeElement === primo || !cima.contains(document.activeElement))) {
            evento.preventDefault();
            ultimo.focus();
        } else if (!evento.shiftKey && (document.activeElement === ultimo || !cima.contains(document.activeElement))) {
            evento.preventDefault();
            primo.focus();
        }
    });
}

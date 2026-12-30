/**
 * LE LINGUE DEL GIOCO
 *
 * Richiesta del titolare, 30 dicembre 2026: «mettiamo anche la lingua en,
 * fr, de, sp».
 *
 * Il gioco e' scritto in italiano, e l'italiano resta dov'e': nella pagina e
 * nel codice. Ogni altra lingua e' un dizionario (en.js, fr.js, de.js, es.js):
 * a sinistra la frase italiana, a destra la sua. Una frase che manca esce in
 * italiano e il gioco va avanti lo stesso; ma prima la trova
 * tests/lingue.test.mjs.
 *
 * La lingua la decide la testa di index.html, prima che la pagina si veda:
 * quella scelta nelle impostazioni, o quella del browser, o l'inglese. Qui si
 * prende il dizionario, si traduce la pagina e la si mostra.
 *
 * Nel database le parole restano italiane (chi ha vinto e perche', i nomi che
 * da' il gioco): l'altro giocatore puo' avere un'altra lingua, o la versione di
 * prima. Si traducono quando si mostrano.
 */

const DIZIONARI = {
    en: () => import('./en.js'),
    fr: () => import('./fr.js'),
    de: () => import('./de.js'),
    es: () => import('./es.js')
};

/** Dove resta la scelta fatta nelle impostazioni. La legge la testa di index.html. */
const CHIAVE = 'zerouno_lingua';

/** Quanto si aspetta il dizionario. Oltre, per questa volta si gioca in italiano. */
const ATTESA_MS = 8 * 1000;

let codice = 'it';
let frasi = new Map();
let allenatore = null;

/** La lingua in cui si gioca adesso: 'it', 'en', 'fr', 'de' o 'es'. */
export const lingua = () => codice;

/**
 * La frase nella lingua di chi gioca.
 *
 * @param {string} testo      la frase italiana, com'e' nel dizionario
 * @param {object} [valori]   quello che va al posto di {nome}, {casa}…
 * @returns {string}
 */
export function traduci(testo, valori) {
    const frase = frasi.get(testo) ?? testo;
    return valori ? frase.replace(/\{(\w+)\}/g, (segno, nome) => (nome in valori ? valori[nome] : segno)) : frase;
}

/** Le frasi dell'allenatore (game/allenatore.js, TESTI) nella lingua di chi gioca. */
export const allenatoreIn = (italiano) => allenatore || italiano;

/**
 * Il nome di un giocatore, da mostrare. Quelli che da' il gioco si leggono nella
 * propria lingua; quelli scelti dalle persone restano come sono: il signor Bianco
 * non diventa Mr White.
 */
export const nomeMostrato = (nome) => String(nome).replace(/^(Giocatore|Scacchista|In attesa…)(?=_|$)/, (parola) => traduci(parola));

/** Da qui in poi si parla cosi'. Senza dizionario si torna all'italiano. */
export function usaLingua(nuova, dizionario = null) {
    codice = dizionario ? nuova : 'it';
    frasi = new Map(Object.entries(dizionario ? dizionario.frasi : {}));
    allenatore = dizionario ? dizionario.allenatore : null;
}

/** Una frase della pagina, com'e' nel dizionario: gli a capo e i rientri del file non contano. */
const inFila = (testo) => testo.replace(/\s+/g, ' ').trim();

/** Le parole della pagina che non sono testo: quelle dei lettori di schermo, i suggerimenti, e la licenza dei pezzi nella sua lingua. */
const ATTRIBUTI = ['aria-label', 'title', 'placeholder', 'alt', 'href'];

function traduciPagina() {
    const giro = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    while (giro.nextNode()) {
        const nodo = giro.currentNode, frase = frasi.get(inFila(nodo.data));
        // Gli spazi intorno restano quelli della pagina: tengono la frase staccata dal grassetto che segue
        if (frase !== undefined) nodo.data = nodo.data.replace(/\S(?:[\s\S]*\S)?/, () => frase);
    }
    for (const el of document.querySelectorAll(ATTRIBUTI.map((nome) => `[${nome}]`).join())) {
        for (const nome of ATTRIBUTI) {
            const frase = frasi.get(inFila(el.getAttribute(nome) || ''));
            if (frase) el.setAttribute(nome, frase);
        }
    }
}

async function prendiDizionario(quale) {
    if (!DIZIONARI[quale]) return null;
    let sveglia = 0;
    const tardi = new Promise((bene, male) => { sveglia = setTimeout(() => male(new Error('il dizionario non arriva')), ATTESA_MS); });
    try {
        return (await Promise.race([DIZIONARI[quale](), tardi])).default;
    } catch (err) {
        console.warn('Lingua:', err.message);
        return null;
    } finally {
        clearTimeout(sveglia);
    }
}

/** Il testo della pagina c'e' tutto: ci si puo' scrivere, senza aspettare le immagini e i suoni. */
const paginaArrivata = () => new Promise((fatto) => {
    if (document.readyState !== 'loading') fatto();
    else document.addEventListener('readystatechange', fatto, { once: true });
});

/** «Lingua», nelle impostazioni. La pagina si ricarica: una partita a meta' e' salvata, e la home la propone con «Riprendi». */
function preparaScelta() {
    const scelta = document.getElementById('linguaSelect');
    // Subito dopo una pubblicazione la pagina puo' essere ancora quella di prima
    if (!scelta) return;
    scelta.value = codice;
    const cambia = () => {
        if (scelta.value === codice) return;
        try {
            localStorage.setItem(CHIAVE, scelta.value);
        } catch (err) {
            // Memoria chiusa: ricaricata, la pagina tornerebbe com'era
            scelta.value = codice;
            return;
        }
        location.reload();
    };
    // Con la tastiera, a elenco chiuso, ogni freccia e' gia' una scelta: la pagina
    // si ricaricherebbe alla prima. Vale la lingua su cui ci si ferma: Invio, o si esce dal campo
    let scorre = false;
    scelta.addEventListener('keydown', (e) => {
        scorre = !e.altKey && (/^(Arrow|Page|Home|End)/.test(e.key) || /^\S$/.test(e.key));
        if (e.key === 'Enter') cambia();
    });
    scelta.addEventListener('pointerdown', () => { scorre = false; });
    scelta.addEventListener('change', () => { if (!scorre) cambia(); });
    scelta.addEventListener('blur', cambia);
}

async function prepara() {
    // Nelle prove (Node) non c'e' una pagina
    if (typeof document === 'undefined' || !document.documentElement) return;
    const pagina = document.documentElement;
    const dizionario = await prendiDizionario(pagina.lang);
    await paginaArrivata();
    if (dizionario) {
        usaLingua(pagina.lang, dizionario);
        traduciPagina();
    } else pagina.lang = 'it';
    delete pagina.dataset.traduce;
    preparaScelta();
}

/** Finita quando la pagina parla la lingua di chi gioca. La aspetta main.js, prima di preparare il gioco. */
export const linguaPronta = prepara();

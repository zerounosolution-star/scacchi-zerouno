/**
 * LE PAROLE CHE IL CODICE SCRIVE SULLO SCHERMO
 *
 * Le usa tests/lingue.test.mjs, per accorgersi di una frase nuova scritta solo
 * in italiano. Il codice si legge pezzo per pezzo: i commenti non contano, le
 * stringhe si'.
 */

/** Un pezzo di codice: commento, stringa, espressione regolare, o un segno qualsiasi. */
const PEZZI = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|(?<=[(,=:[!&|?{};]\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n])+\/[a-z]*|[\s\S]/g;

const nuda = (stringa) => stringa.slice(1, -1).replace(/\\u([0-9A-Fa-f]{4})/g, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/\\(.)/g, '$1');

/** Chi le riceve le traduce: traduci() e gli avvisi. E le voci dei fogli, che si traducono dove si scrivono. */
const LE_TRADUCE = /\b(?:traduci|showToast|setText|copyTextToClipboard)\($/;
const VOCE = /\b(?:titolo|testo|etichetta|annulla|si|name|label|[pnbrqk]): $/;
/** Non si leggono: il tipo dell'avviso, il nome di un elemento della pagina, un colore, i segni e basta. */
const NON_SI_LEGGE = /^(?:info|gold|success|errore)$|^[a-z]+[A-Z]|^#|^[^\p{L}]*$/u;

/**
 * @param {string} codice
 * @returns {{ passate: string[], frasi: string[] }}
 *   passate: quelle date a chi le traduce, anche dentro una scelta (a ? 'x' : 'y');
 *   frasi:   quelle che sembrano una frase da leggere, dovunque siano
 */
export function testiDelCodice(codice) {
    const passate = new Set(), frasi = new Set();
    let prima = '', dentro = 0;
    for (const [pezzo] of codice.matchAll(PEZZI)) {
        if (/^\/[/*]/.test(pezzo)) continue;
        if (/^['"`]/.test(pezzo)) {
            const testo = nuda(pezzo);
            const confronto = /[!=]==?\s*$/.test(prima);
            if (!confronto && !testo.includes('${') && !NON_SI_LEGGE.test(testo) && (dentro || VOCE.test(prima))) passate.add(testo);
            // Dentro una frase composta ce ne possono essere altre: `${traduci('Computer')} · …`
            if (pezzo[0] === '`') for (const [, dentroA] of pezzo.matchAll(/\$\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
                const sue = testiDelCodice(dentroA);
                for (const t of sue.passate) passate.add(t);
                for (const t of sue.frasi) frasi.add(t);
            }
            // Una frase: almeno due parole, e comincia come cominciano le frasi
            const riga = prima.slice(prima.lastIndexOf('\n') + 1);
            if (/^\s?[A-ZÈ«][^=<]*[a-zà-ù,.:!?»#]\s\S/.test(testo) && !/console\.|new Error\($/.test(riga)) frasi.add(testo);
        } else if (pezzo === '(') {
            if (dentro) dentro++;
            else if (LE_TRADUCE.test(`${prima}(`)) dentro = 1;
        } else if (pezzo === ')' && dentro) dentro--;
        prima = (prima + pezzo).slice(-200);
    }
    return { passate: [...passate], frasi: [...frasi] };
}

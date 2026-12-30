/**
 * LE PAROLE DELLA PAGINA, SENZA BROWSER
 *
 * Le stesse che src/lingue/lingua.js trova in un browser vero: ogni pezzo di
 * testo fra un segno e l'altro, e gli attributi che qualcuno legge o ascolta.
 * Le usa tests/lingue.test.mjs per vedere se hanno una traduzione.
 */

const SEGNI = { amp: '&', nbsp: '\u00A0', middot: '·', mdash: '—', ndash: '–' };

const inFila = (testo) => testo
    .replace(/&([a-z]+);/g, (tutto, nome) => SEGNI[nome] ?? tutto)
    .replace(/\s+/g, ' ')
    .trim();

/**
 * @param {string} html
 * @returns {{ testi: string[], attributi: string[] }}  senza doppioni, nell'ordine della pagina
 */
export function testiDellaPagina(html) {
    const testi = new Set(), attributi = new Set();
    for (const [pezzo] of html.matchAll(/<!--[\s\S]*?-->|<(script|style|noscript)\b[\s\S]*?<\/\1>|<[^>]+>|[^<]+/g)) {
        if (!pezzo.startsWith('<')) testi.add(inFila(pezzo));
        else if (!/^<(!|script|style|noscript|meta|link)/.test(pezzo)) {
            for (const m of pezzo.matchAll(/\s(?:aria-label|title|placeholder|alt)="([^"]*)"/g)) attributi.add(inFila(m[1]));
        }
    }
    testi.delete('');
    attributi.delete('');
    return { testi: [...testi], attributi: [...attributi] };
}

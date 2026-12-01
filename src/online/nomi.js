/**
 * I NOMI CHE NON SI MOSTRANO
 *
 * Dal 2 dicembre 2026 «Online con il mondo» mette a tavola due persone che
 * non si conoscono, e ognuna vede il nome scelto dall'altra. Il titolare ha
 * chiesto un filtro: insulti, bestemmie, parole sessuali, odio.
 *
 * Il filtro lavora in due punti:
 * - quando una persona sceglie il suo nome (impostazioni o matita): un nome
 *   offensivo non si salva e non parte verso l'avversario;
 * - quando arriva il nome dell'avversario (lobby.js, displayName): un nome
 *   offensivo scritto da una versione vecchia del gioco, o da chi ha
 *   modificato il gioco, al posto suo compare «Giocatore».
 *
 * Cosa sa riconoscere: maiuscole, accenti, lettere allungate («caaazzo»),
 * numeri e simboli al posto delle lettere («c4zz0», «c@zzo»), lettere
 * separate («c.a.z.z.o», «c a z z o»), parole attaccate («porcodio»),
 * lettere larghe e alcune lettere cirilliche e greche che sembrano latine.
 *
 * Due elenchi, per non fermare nomi veri:
 * - RADICI: pezzi che non stanno dentro nomi di persona; si cercano anche
 *   dentro una parola («stronzo99», «vaffanculooo»).
 * - PAROLE: parole corte, o che stanno dentro cognomi veri («cazzo» sta in
 *   «Cazzola», «negro» in «Negroni», «nazi» in «Nazario», «troia» in
 *   «Troiano»): contano solo intere.
 * Le doppie contano: «nigger» non ferma «Nigeria», «connard» non ferma il
 * cognome «Conard», «mignotta» non ferma «Mignot».
 *
 * Nessun filtro e' completo: questo ferma i casi comuni. Le prove sono in
 * tests/nomi.test.mjs, con i nomi veri che devono passare.
 *
 * Funzioni pure: niente pagina, niente rete.
 */

/** Cosa compare al posto di un nome fermato. */
export const NOME_NASCOSTO = 'Giocatore';

/** Cosa legge chi sceglie un nome fermato. */
export const NOME_RIFIUTATO = 'Questo nome non si può usare: scegline un altro.';

/** Numeri e simboli usati al posto delle lettere. Niente 8 e 9: stanno negli anni («Luca88»). */
const AL_POSTO_DI = {
    '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't',
    '@': 'a', '$': 's', '€': 'e', '!': 'i', '|': 'i'
};

/** Lettere cirilliche e greche che sembrano latine. */
const SOSIA = {
    'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x',
    'і': 'i', 'ј': 'j', 'ѕ': 's', 'к': 'k', 'м': 'm', 'т': 't', 'в': 'b', 'н': 'h',
    'α': 'a', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x'
};

/** Pezzi che non stanno dentro nomi di persona: si cercano ovunque. */
const RADICI = [
    // Italiano
    'vaffanculo', 'fanculo', 'stronz', 'putan', 'coglion', 'minchia', 'minchion', 'mignott',
    'bastard', 'froci', 'ricchion', 'culatton', 'arrapat', 'pompin', 'sborr',
    'testadicazz', 'pezzodimerd', 'mortacci', 'stupro', 'stuprat', 'pedofil',
    'handicappat', 'mongoloid',
    // Bestemmie, anche staccate («dio cane» diventa «diocane»)
    'porcodio', 'porcadio', 'porcamadonn', 'diocan', 'dioporc', 'dioboia', 'diomaial',
    'diobestia', 'diomerd', 'madonnaputt', 'madonnatroi',
    // Odio
    'hitler', 'mussolini', 'naziskin', 'siegheil', 'sporcoebre', 'sporchiebre', 'judenraus',
    'gasthejew', 'whitepower',
    // Inglese
    'fuck', 'motherf', 'bitch', 'asshole', 'dickhead', 'faggot', 'nigger', 'nigga', 'whore',
    'retard', 'pedophil', 'paedophil', 'cocksuck', 'blowjob', 'wanker', 'bullshit', 'dildo',
    'porno', 'pornhub', 'xvideos',
    // Tedesco
    'arschloch', 'wichser', 'hurensohn', 'fotze', 'scheisse', 'schlampe', 'missgeburt',
    'schwuchtel',
    // Francese
    'connard', 'connass', 'salope', 'encule', 'putain', 'niquetamer', 'tafiole', 'batard',
    // Spagnolo
    'hijodeputa', 'cabron', 'maricon', 'gilipoll', 'pendejo'
];

/** Parole che contano solo intere: da sole stanno dentro nomi veri. */
const PAROLE = [
    // Italiano
    'cazzo', 'cazzi', 'cazzone', 'cazzona', 'cazzoni', 'cazzata', 'cazzate', 'cazzaro',
    'culo', 'culi', 'culona', 'culone', 'fica', 'figa', 'fighe', 'pene',
    'cornuto', 'cornuta', 'cornuti', 'cornute', 'cornutone',
    'troia', 'troie', 'troione', 'zoccola', 'zoccole', 'merda', 'merde', 'merdoso', 'merdosa', 'merdaccia',
    // Niente «negri» e «negretti»: Negri e Negretti sono cognomi, Negri tra i
    // piu' diffusi in Lombardia e in Ticino (Revisore Social, 2.12.2026)
    'negro', 'negra', 'negre', 'negretto', 'finocchio', 'terrone', 'terroni',
    'pirla', 'pirlone', 'mongolo', 'mongola', 'mongoli', 'vaffa', 'merdone', 'merdoni',
    'zingaro', 'zingara', 'zingari', 'zingare', 'ritardato', 'ritardata',
    'nazi', 'nazista', 'naziste', 'nazisti', 'duce',
    // Inglese
    'cunt', 'fag', 'fags', 'slut', 'sluts', 'twat', 'rape', 'rapist', 'kkk', 'jizz', 'tits',
    'shit', 'shitty', 'shithead', 'penis', 'pussy', 'cock', 'spastic',
    // Tedesco («Fickert» e «Fickenscher» sono cognomi)
    'fick', 'ficken', 'ficker', 'spast', 'spasti', 'kanake', 'neger',
    // Francese e spagnolo
    'nique', 'niquer', 'pute', 'putes', 'fdp', 'puta', 'putas'
];

/** Parole vere che le lettere allungate farebbero scambiare («penne» non e' «pene»). */
const PAROLE_BUONE = new Set(['penne', 'cornutti']);

/**
 * Il modello di una parola con le lettere allungabili: «cazzo» diventa
 * c+a+z{2,}o+, cosi' «caaazzzo» si ferma e «cazo» no. Gli elenchi sono
 * fatti solo di lettere minuscole: niente da proteggere nell'espressione.
 */
function modello(parola) {
    return parola.replace(/(.)\1*/g, (gruppo, lettera) => (gruppo.length > 1 ? `${lettera}{${gruppo.length},}` : `${lettera}+`));
}

const RADICI_RE = new RegExp(RADICI.map(modello).join('|'));
const PAROLE_RE = new RegExp(`^(?:${PAROLE.map(modello).join('|')})$`);

/**
 * Le parole del nome, scritte semplici: minuscole, senza accenti, con le
 * lettere al posto di numeri, simboli e sosia. Le lettere rimaste da sole
 * («c.a.z.z.o») si riattaccano.
 */
function parole(testo) {
    const semplice = testo
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/ß/g, 'ss')
        .replace(/[Ͱ-ϿЀ-ӿ]/g, (c) => SOSIA[c] || c)
        .replace(/[013457@$€!|]/g, (c) => AL_POSTO_DI[c]);
    const pezzi = semplice.split(/[^a-z]+/).filter(Boolean);
    const unite = [];
    let sciolte = '';
    for (const p of pezzi) {
        if (p.length === 1) { sciolte += p; continue; }
        if (sciolte) { unite.push(sciolte); sciolte = ''; }
        unite.push(p);
    }
    if (sciolte) unite.push(sciolte);
    return unite;
}

const parolaCattiva = (p) => !PAROLE_BUONE.has(p) && PAROLE_RE.test(p);

/**
 * Vero se il nome non si deve mostrare a un'altra persona.
 *
 * @param {unknown} nome
 * @returns {boolean}
 */
export function nomeOffensivo(nome) {
    if (typeof nome !== 'string' || !nome.trim()) return false;
    // «14 88»: un codice dei neonazisti, scritto con le cifre
    if (/(^|\D)14\s*88(\D|$)/.test(nome)) return true;
    const elenco = parole(nome);
    if (!elenco.length) return false;
    const tutto = elenco.join('');
    if (RADICI_RE.test(tutto)) return true;
    return parolaCattiva(tutto) || elenco.some(parolaCattiva);
}

/**
 * Il nome che il gioco da' da solo a chi non ne sceglie uno
 * («Giocatore_» e quattro lettere o cifre, vedi getPlayerNickname in
 * core/utils.js). Chi lo porta, sul suo schermo legge «Tu».
 */
export function nomeAutomatico(nome) {
    return typeof nome === 'string' && (/^Giocatore_[A-Z0-9]{4}$/.test(nome) || nome === 'Scacchista_01');
}

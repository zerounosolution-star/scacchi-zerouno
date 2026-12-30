/**
 * IL GIOCO SI APRE ANCHE SE GOOGLE NON RISPONDE (10 dicembre 2026)
 *
 *   npm test
 *
 * Il titolare, alla domanda «Sistemo il gioco che resta vuoto quando i
 * caratteri di Google non rispondono?»: «Sì, sistemalo».
 *
 * Misurato quel giorno con Chrome, alla prima visita, con un server che
 * accetta il collegamento e poi tace:
 *   - il foglio dei caratteri (fonts.googleapis.com): pagina vuota per mezzo
 *     minuto, finche' il browser non rinuncia;
 *   - i file dei caratteri (fonts.gstatic.com): la pagina si vede, ma per
 *     mezzo minuto nessun bottone funziona: il browser aspetta i caratteri
 *     prima di dire «pagina caricata», e il gioco parte da li';
 *   - il programma di Firebase (www.gstatic.com): il gioco non partiva mai,
 *     nemmeno se il server rispondeva subito di no. Erano tre import in cima
 *     a firestore.js, e un import che manca ferma tutti i moduli.
 * Chi tornava lo stesso giorno giocava: il browser aveva ancora le copie. Il
 * foglio dei caratteri pero' vale un giorno. Dopo, con Google muto, il primo
 * ritorno andava ancora bene (Google permette di mostrare la copia vecchia una
 * volta, per una settimana) e il secondo no: pagina vuota per mezzo minuto.
 * Senza rete del tutto si giocava sempre: li' la risposta «no» e' immediata.
 *
 * Non era teoria: dalla nostra linea, quel mattino, il server dei caratteri
 * accettava 7 collegamenti su 24.
 *
 * La regola che queste prove tengono ferma: per aprirsi e giocare contro il
 * computer, o in due, il gioco non aspetta NESSUN altro sito. E se l'online
 * manca, «riprova tra poco» vuol dire che un tocco riprova davvero.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');

// Senza i commenti: raccontano com'era prima, e nominano i server di Google
const pagina = leggi('index.html').replace(/<!--[\s\S]*?-->/g, '');
const foglio = leggi('src/css/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
const sw = leggi('sw.js').replace(/^\s*\/\/.*$/gm, ''); // una riga commentata non vale

/** Un indirizzo di un altro sito. */
const diFuori = (indirizzo) => /^(https?:)?\/\//i.test(indirizzo.trim());

/** I tag di un tipo, ognuno coi suoi attributi (l'ordine non conta). */
function tag(nome) {
    return [...pagina.matchAll(new RegExp(`<${nome}\\b([^>]*)>`, 'gi'))].map(([, dentro]) =>
        Object.fromEntries([...dentro.matchAll(/([a-z-]+)(?:\s*=\s*"([^"]*)")?/gi)].map(([, k, v]) => [k.toLowerCase(), v ?? ''])));
}

/** Tutti i moduli sotto src/. */
function moduli(cartella = 'src') {
    return readdirSync(join(radice, cartella), { withFileTypes: true }).flatMap((voce) => {
        const percorso = `${cartella}/${voce.name}`;
        return voce.isDirectory() ? moduli(percorso) : voce.name.endsWith('.js') ? [percorso] : [];
    });
}
const senzaCommenti = (codice) => codice.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/* ------------------------------------------------------------------ */
/* La pagina                                                            */
/* ------------------------------------------------------------------ */

test('senza Google: aprendosi la pagina non aspetta nessun altro sito', () => {
    const collegamenti = tag('link');
    assert.ok(collegamenti.length > 30, 'pochi <link> trovati: la prova non sta guardando niente');

    /*
     * canonical e' solo un nome. preconnect e modulepreload per lo standard
     * HTML non fermano mai la pagina: provato in Chrome con un server muto, e
     * letto nel codice di Safari e Firefox. Ogni altro collegamento la ferma.
     */
    const innocui = ['canonical', 'preconnect', 'modulepreload'];
    const chieste = [
        ...collegamenti.filter((l) => !innocui.includes(l.rel)).map((l) => l.href),
        ...['script', 'img', 'iframe', 'source', 'video', 'audio', 'embed'].flatMap((t) => tag(t).map((x) => x.src)),
        ...tag('object').map((x) => x.data)
    ].filter(Boolean);
    assert.ok(chieste.length >= 8, 'poche richieste trovate: la prova non sta guardando niente');
    assert.deepEqual(chieste.filter(diFuori), [], 'la pagina aspetta un altro sito');

    /*
     * E niente di nascosto in uno script scritto qui, in uno stile o in un
     * altro attributo. I <link> sono gia' guardati; <a>, <meta> e i dati per
     * i motori di ricerca non chiedono niente.
     */
    const resto = pagina.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>|<(?:a|link|meta)\b[^>]*>/gi, '');
    assert.doesNotMatch(resto, /\/\/(?!scacchi\.zerounosolution\.com\/|www\.w3\.org\/)[\w-]+\.\w/, 'nella pagina c\'e\' l\'indirizzo di un altro sito');
});

test('senza Google: l\'unica cosa di fuori che parte con la pagina e\' Firebase', () => {
    const partono = tag('link').filter((l) => l.rel !== 'canonical' && diFuori(l.href || '')).map((l) => l.href);
    assert.deepEqual([...new Set(partono.map((u) => new URL(u).host))], ['www.gstatic.com']);
});

test('senza Google: resta una porta sola aperta prima, quella di Firebase', () => {
    const porte = tag('link').filter((l) => ['preconnect', 'dns-prefetch'].includes(l.rel)).map((l) => l.href);
    assert.deepEqual(porte, ['https://www.gstatic.com']);
});

test('senza Google: il foglio di stile non prende niente da fuori', () => {
    const indirizzi = [...foglio.matchAll(/url\(\s*['"]?([^'")]+)/g)].map((m) => m[1]);
    assert.ok(indirizzi.length >= 3, 'nessun indirizzo trovato nel foglio: la prova non sta guardando niente');
    assert.deepEqual(indirizzi.filter(diFuori), []);
    assert.doesNotMatch(foglio, /@import/, 'un @import mette in fila un altro viaggio di rete');
});

/* ------------------------------------------------------------------ */
/* I caratteri                                                          */
/* ------------------------------------------------------------------ */

const CARATTERI = 'assets/caratteri';

/** Le dichiarazioni @font-face del foglio. */
const dichiarati = [...foglio.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, corpo]) => {
    const di = (nome) => (corpo.match(new RegExp(`${nome}:\\s*([^;]+);`)) || [])[1];
    return {
        famiglia: di('font-family').replace(/['"]/g, ''),
        peso: di('font-weight'),
        stile: di('font-style'),
        mostra: di('font-display'),
        alfabeto: di('unicode-range'),
        file: posix.normalize(posix.join('src/css', corpo.match(/url\('([^']+)'\)/)[1]))
    };
});

/**
 * I file ufficiali di Google Fonts del 10.12.2026 (Inter v21, Cormorant
 * Garamond v21, JetBrains Mono v24), senza ritocchi. Chi aggiorna un
 * carattere aggiorna anche l'impronta, sapendo di farlo.
 */
const IMPRONTE = {
    'inter-latin.woff2': '7607354f1c7c3affaa83d5efbc70b35528d5f4a9d2976f5537c21a5ffc9caa90',
    'inter-latin-ext.woff2': '8bfb02595f5ea5b0869793008207c2b3cd9f8bebb4760c53f761c23c5d80b110',
    'cormorant-garamond-latin.woff2': 'd80df8ff5aecd299a61549f9e29ab1ed0b9b05f4ea71d50fe978e07d5240b235',
    'cormorant-garamond-latin-ext.woff2': 'cfa9a397d86f66c5c51775a2500a712d5f632a04f0c5eca6930dfaf612d4566d',
    'jetbrains-mono-latin.woff2': '83c005d49d8a6a50474c73a5a36ac0468076e9c4a29da7bdb14995d80560a5be',
    'jetbrains-mono-latin-ext.woff2': 'db5ff4db83e580426280e9337a58dc57d3a83784a1b03ad80914651594441d52'
};

test('caratteri: i file sono in casa, interi e uguali agli ufficiali', () => {
    const presenti = readdirSync(join(radice, CARATTERI)).filter((f) => f.endsWith('.woff2')).sort();
    assert.deepEqual(presenti, Object.keys(IMPRONTE).sort());
    for (const [file, attesa] of Object.entries(IMPRONTE)) {
        const dati = readFileSync(join(radice, CARATTERI, file));
        assert.equal(dati.subarray(0, 4).toString('latin1'), 'wOF2', `${file} non e' un carattere`);
        assert.equal(createHash('sha256').update(dati).digest('hex'), attesa, `${file} non e' quello ufficiale`);
    }
});

test('caratteri: ogni file e\' dichiarato una volta sola, e ogni dichiarazione ha il suo file', () => {
    assert.deepEqual(dichiarati.map((d) => d.file).sort(), Object.keys(IMPRONTE).map((f) => `${CARATTERI}/${f}`).sort());
    /*
     * Un refuso (un punto e virgola, il nome del formato, un @media intorno) e
     * il browser scarta la dichiarazione senza dirlo: si vedrebbe solo un
     * carattere diverso. Stanno in cima al foglio, e sono scritte cosi'.
     */
    assert.match(foglio, /^\s*(?:@font-face\s*\{(?:\s*[a-z-]+:[^:;{}]+;)+\s*\}\s*){6}/, 'una dichiarazione e\' scritta male');
    assert.equal(foglio.split(".woff2') format('woff2');").length - 1, 6);
    for (const d of dichiarati) {
        assert.equal(d.mostra, 'swap', `${d.file}: senza swap il testo resta invisibile finche' il carattere non arriva`);
        assert.equal(d.stile, 'normal');
    }
});

test('caratteri: gli stessi pesi di prima, cosi\' niente cambia aspetto', () => {
    // I limiti sono quelli che si chiedevano a Google: un peso piu' alto prendeva il massimo, e lo prende ancora
    const attesi = { Inter: '300 600', 'Cormorant Garamond': '500 700', 'JetBrains Mono': '400 500' };
    for (const d of dichiarati) assert.equal(d.peso, attesi[d.famiglia], `${d.file}: pesi cambiati`);
    assert.deepEqual([...new Set(dichiarati.map((d) => d.famiglia))].sort(), Object.keys(attesi).sort());
});

test('caratteri: ogni famiglia che il foglio usa e\' dichiarata, e nessuno usa il corsivo', () => {
    const senzaDichiarazioni = foglio.replace(/@font-face\s*\{[^}]*\}/g, '');
    const usate = new Set([...senzaDichiarazioni.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]));
    assert.ok(usate.size >= 3, 'poche famiglie trovate: la prova non sta guardando niente');
    const dichiarate = new Set(dichiarati.map((d) => d.famiglia));
    assert.deepEqual([...usate].filter((f) => !dichiarate.has(f)), []);
    // Il corsivo di Cormorant non e' in casa: non lo usava nessuno
    assert.doesNotMatch(senzaDichiarazioni, /font-style:\s*(italic|oblique)/, 'serve il corsivo: va portato in casa anche quello');
});

test('caratteri: l\'alfabeto esteso si scarica solo se serve, e le lettere italiane stanno in quello normale', () => {
    const contiene = (alfabeto, lettera) => {
        const punto = lettera.codePointAt(0);
        return alfabeto.split(',').some((pezzo) => {
            const [da, a = da] = pezzo.trim().replace(/^U\+/i, '').split('-').map((x) => parseInt(x, 16));
            return punto >= da && punto <= a;
        });
    };
    for (const d of dichiarati) {
        const esteso = d.file.includes('-latin-ext');
        for (const lettera of 'aZ09àèéìòùÈ«»…·’–€') assert.equal(contiene(d.alfabeto, lettera), !esteso, `${d.file}: «${lettera}»`);
        // Un nome come «Šarić» prende l'altro file
        for (const lettera of 'Šćłő') assert.equal(contiene(d.alfabeto, lettera), esteso, `${d.file}: «${lettera}»`);
    }
});

test('caratteri: ogni famiglia porta con se\' la sua licenza', () => {
    for (const [file, autori] of Object.entries({
        'OFL-inter.txt': 'The Inter Project Authors',
        'OFL-cormorant-garamond.txt': 'the Cormorant Project Authors',
        'OFL-jetbrains-mono.txt': 'The JetBrains Mono Project Authors'
    })) {
        const testo = leggi(`${CARATTERI}/${file}`);
        assert.ok(testo.split('\n')[0].includes(autori), `${file}: manca chi l'ha disegnato`);
        assert.match(testo, /SIL OPEN FONT LICENSE Version 1\.1/i);
    }
});

test('caratteri: senza rete ci sono, perche\' stanno nella dispensa', () => {
    for (const file of Object.keys(IMPRONTE)) {
        // L'alfabeto esteso no: entra da solo la prima volta che serve
        assert.equal(sw.includes(`'./${CARATTERI}/${file}'`), !file.includes('-latin-ext'), file);
    }
});

/* ------------------------------------------------------------------ */
/* I moduli                                                             */
/* ------------------------------------------------------------------ */

test('senza Google: la catena di import del gioco sta tutta in casa', () => {
    const visti = new Set();
    const strada = ['src/main.js', 'src/engine/ai.worker.js'];
    while (strada.length) {
        const file = strada.pop();
        if (visti.has(file)) continue;
        visti.add(file);
        assert.ok(existsSync(join(radice, file)), `import di un file che non c'e': ${file}`);
        const codice = senzaCommenti(leggi(file));
        for (const [, da] of codice.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s*['"]([^'"]+)['"]/gms)) {
            assert.ok(da.startsWith('.'), `${file} non parte senza ${da}`);
            strada.push(posix.normalize(posix.join(posix.dirname(file), da)));
        }
        for (const [, da] of codice.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)) assert.ok(da.startsWith('.'), `${file} non parte senza ${da}`);
        assert.doesNotMatch(codice, /^(?!.*\basync\b)\S.*\bawait\b/m, `${file}: un await in cima al file ferma tutti i moduli`);
    }
    assert.ok(visti.size >= 35, `visti solo ${visti.size} moduli: la prova non sta guardando niente`);
    assert.ok(visti.has('src/online/firestore.js'), 'il gioco online non e\' piu\' nella catena');
});

test('senza Google: solo il gioco online chiama Firebase, e lo fa in un punto solo', () => {
    for (const file of moduli()) {
        const codice = senzaCommenti(leggi(file));
        const nomina = /gstatic\.com|googleapis\.com/.test(codice);
        assert.equal(nomina, file === 'src/online/firestore.js', `${file}: ${nomina ? 'nomina' : 'non nomina piu\''} un server di Google`);
    }
    const online = senzaCommenti(leggi('src/online/firestore.js'));
    assert.equal(online.split('https://www.gstatic.com/firebasejs/').length - 1, 1, 'la versione di Firebase va scritta una volta sola');
    const carica = online.slice(online.indexOf('async function caricaFirebase'), online.indexOf('export async function initFirebase'));
    assert.equal(carica.split('import(').length - 1, 3, 'i tre pezzi di Firebase si chiedono in caricaFirebase');
    assert.equal(online.split('import(').length - 1, 3, 'qualcuno carica altro, altrove');
});

test('senza Google: nessun nome di Firebase resta senza il suo pezzo', () => {
    // Un nome dichiarato e mai riempito si scoprirebbe solo giocando: la mossa non partirebbe
    const online = senzaCommenti(leggi('src/online/firestore.js'));
    const elenco = (nomi) => nomi.split(',').map((n) => n.trim());
    const daRiempire = [...online.slice(0, online.indexOf('async function caricaFirebase')).matchAll(/^let ([^;=]+);$/gm)].flatMap(([, nomi]) => elenco(nomi));
    const riempiti = [...online.matchAll(/\(\{([^}]+)\} = (?:app|auth|firestore)\);/g)].flatMap(([, nomi]) => elenco(nomi));
    assert.ok(riempiti.length >= 15, 'pochi nomi trovati: la prova non sta guardando niente');
    assert.deepEqual(riempiti.sort(), daRiempire.sort());
});

test('senza Google: Firebase e\' l\'ultima cosa dell\'avvio', () => {
    const main = senzaCommenti(leggi('src/main.js'));
    const avvio = main.slice(main.indexOf('window.onload'));
    assert.match(avvio.trim(), /registerServiceWorker\(\);\s*await initFirebase\(\);\s*\};$/, 'dopo initFirebase non deve restare niente da fare');
    // Prima di tutto si aspetta la lingua: e' un file del gioco, e dopo otto secondi si va avanti in italiano (30.12.2026)
    assert.deepEqual(avvio.match(/\bawait [^;]+/g), ['await linguaPronta', 'await initFirebase()'], 'l\'avvio aspetta qualcos\'altro prima del menu');
    for (const prima of ['initPersistentBoardDOM()', 'setupEventListeners()', 'setupSchermi(', 'vaiAlMenu()', 'setAlInvito(']) {
        assert.ok(avvio.indexOf(prima) >= 0 && avvio.indexOf(prima) < avvio.indexOf('initFirebase()'), `${prima} aspetta Firebase`);
    }
});

/* ------------------------------------------------------------------ */
/* L'online, quando Google c'e', non c'e', arriva tardi o ritorna       */
/* ------------------------------------------------------------------ */

/** Il vero modulo online, con un Firebase finto, in un processo suo. */
const giri = new Map();
function online(caso) {
    if (!giri.has(caso)) {
        const giro = spawnSync(process.execPath, [join(radice, 'tests', 'aiuti', 'online-senza-rete.mjs'), caso], { encoding: 'utf8', timeout: 30000 });
        assert.equal(giro.status, 0, `${caso}: ${giro.stderr}`);
        giri.set(caso, JSON.parse(giro.stdout));
    }
    const r = giri.get(caso);
    assert.equal(r.importato, true);
    assert.deepEqual(r.guasti, [], caso);
    return r;
}

const ACCESO = { finito: true, pronto: true, rete: 'online', scritta: 'Con chi cerca una partita adesso' };
const NON_ORA = { finito: true, pronto: false, rete: 'errore', scritta: 'Adesso non raggiungibile: riprova tra poco' };

/** Firebase acceso una volta, l'invito che compare, una stanza, una mossa, e l'ingresso dall'invito: cosa succede, in ordine. */
const TUTTO_ACCESO = [
    'initializeApp prova', 'getAuth true', 'getFirestore', 'signInAnonymously', 'onAuthStateChanged',
    'collection', 'where isPrivate == false', 'orderBy createdAt', 'limit 25', 'query', 'onSnapshot', 'invito',
    '--- stanza', 'doc', 'setDoc', 'doc', 'onSnapshot',
    '--- mossa', 'doc', 'runTransaction 1', 'scrive fen,pgn,lastFrom,lastTo,updatedAt',
    '--- ingresso', 'doc', 'getDoc', 'doc', 'getDoc', 'updateDoc blackUid,blackName,status,updatedAt', 'doc', 'onSnapshot',
    '--- chiusura', 'doc', 'getDoc', 'deleteDoc'
];

test('online: quando Firebase arriva si accende tutto come prima, e si gioca', () => {
    const r = online('risponde');
    assert.deepEqual(r.subito, { ...ACCESO, accensioni: 1, sveglie: [] });
    assert.deepEqual(r.avvisi, []);
    assert.deepEqual(r.chiamate, TUTTO_ACCESO);
    // Le partite si scrivono e si leggono dove le regole del database lo permettono, e da nessun'altra parte
    const [, permesso] = leggi('firebase/firestore.rules').match(/match \/(artifacts\/\S+\/)\{matchId\}/);
    assert.deepEqual(r.posti.sort(), [permesso.slice(0, -1), permesso]);
});

test('online: se il server di Google tace, il gioco e\' gia\' partito e le scelte online lo dicono', () => {
    const r = online('tace');
    assert.equal(r.subito.finito, false, 'qui initFirebase deve restare ad aspettare: se no la prova non prova niente');
    assert.equal(r.subito.pronto, false);
    assert.equal(r.risposte.findOrCreateWorldMatch, false);
    assert.equal(r.risposte.createOnlineRoom, false);
    assert.equal(r.risposte.joinOnlineMatchById, false);
    assert.equal(r.risposte.partitaOnlineInCorso, false);
    // Internet c'e': dire che manca manderebbe a controllare il Wi-Fi per niente
    assert.deepEqual(r.avvisi, [
        'Adesso non riesco a cercare un avversario. Riprova tra poco.',
        'Adesso non riesco ad aprire la stanza. Riprova tra poco.',
        'Adesso non raggiungibile: riprova tra poco'
    ]);
});

test('online: un server che tace non da\' errore, ma dopo dieci secondi il menu lo dice', () => {
    // Anche quando tace il nostro sito (la configurazione passa dalla stessa rete) o chi deve far entrare
    for (const [caso, accensioni] of [['tace', 0], ['tace-tutto', 0], ['accesso-tace', 1]]) {
        const r = online(caso);
        assert.equal(r.subito.rete, null, `${caso}: subito non si dice niente, di solito la rete arriva in un secondo o due`);
        assert.deepEqual(r.subito.sveglie, [10000], caso);
        assert.deepEqual(r.dopoDieciSecondi, { ...NON_ORA, finito: false, accensioni }, caso);
    }
    // Chi si collega, o riceve subito un no, non deve ritrovarsi la scritta cambiata dieci secondi dopo
    for (const caso of ['risponde', 'rifiuta']) assert.deepEqual(online(caso).subito.sveglie, [], `${caso}: la sveglia e' rimasta accesa`);
});

test('online: se Firebase arriva in ritardo si accende da solo, una volta sola, e l\'invito compare', () => {
    for (const caso of ['tace', 'tace-tutto', 'accesso-tace']) {
        const r = online(caso);
        // Chi ha toccato tre volte mentre si aspettava non ha fatto partire altre prove
        assert.deepEqual(r.allaFine, { ...ACCESO, accensioni: 1 }, caso);
        assert.deepEqual(r.chiamate, TUTTO_ACCESO, caso);
    }
});

test('online: se il server di Google rifiuta, il gioco parte e il menu dice che l\'online non c\'e\'', () => {
    const r = online('rifiuta');
    assert.deepEqual(r.subito, { ...NON_ORA, accensioni: 0, sveglie: [] });
    assert.equal(r.risposte.createOnlineRoom, false);
    // Si e' riprovato a ogni tocco, ed e' andata male di nuovo: si dice ancora, e niente si rompe
    assert.deepEqual(r.allaFine, { ...NON_ORA, accensioni: 0 });
});

test('online: «riprova tra poco» e\' vero: un tocco riprova, senza ricaricare la pagina', () => {
    /*
     * Nella prima versione di questa correzione non lo era: un collegamento
     * fallito all'apertura restava fallito, e ogni tocco dava solo l'avviso.
     */
    for (const caso of ['torna', 'rete-torna', 'accesso-torna']) {
        const r = online(caso);
        assert.equal(r.subito.pronto, false, `${caso}: la prima volta deve andare male, se no la prova non prova niente`);
        assert.equal(r.avvisi.length, 3, `${caso}: ogni tocco dice qualcosa`);
        // Tre tocchi, una prova sola: 'accesso-torna' aveva gia' acceso Firebase la prima volta
        assert.deepEqual(r.dopoITocchi, { ...ACCESO, accensioni: caso === 'accesso-torna' ? 2 : 1 }, caso);
        assert.deepEqual(r.chiamate.slice(-TUTTO_ACCESO.length), TUTTO_ACCESO, caso);
        assert.equal(r.allaChiusura, 1, `${caso}: chi chiude la pagina toglierebbe la stanza piu' volte`);
    }
    // Qui sopra i tre tocchi partono insieme, e ne basta uno che riprova: che lo facciano tutti lo dice il codice
    assert.equal(senzaCommenti(leggi('src/online/firestore.js')).split('return nonPronto(').length - 1, 3, 'una scelta online da\' solo l\'avviso, e non riprova');
});

test('online: se a mancare e\' Google non si dice che manca internet', () => {
    const senzaInternet = online('rete-torna');
    assert.equal(senzaInternet.subito.scritta, 'Serve la connessione a internet');
    assert.deepEqual(senzaInternet.avvisi, [
        'Per giocare online serve la connessione a internet. Intanto puoi giocare contro il computer.',
        'Per invitare un amico serve la connessione a internet.',
        'Per entrare in una partita online serve la connessione a internet.'
    ]);
    for (const caso of ['tace', 'rifiuta', 'torna', 'accesso-torna']) {
        assert.doesNotMatch(online(caso).avvisi.join(' '), /serve la connessione/, caso);
    }
});

test('online: una partita con una persona parte da una scacchiera pulita', () => {
    /*
     * Un invito puo' arrivare mentre si gioca contro il computer. Senza pulire
     * restavano la mossa che si stava rivedendo (e quella dell'avversario non si
     * vedeva) e il pezzo gia' scelto: chi entrava col Nero trovava segnato un
     * pedone bianco.
     */
    const pulita = { modo: 'online', mosse: 0, scelto: null, possibili: 0, ultima: null, finita: false, rivede: null };
    assert.deepEqual(online('risponde').partenze, {
        stanza: { ...pulita, colore: 'w', verso: 'w' },
        ingresso: { ...pulita, colore: 'b', verso: 'b' }
    });
});

/*
 * L'online puo' arrivare quando si sta gia' facendo altro. I fogli hanno tutti
 * la stessa altezza: vince l'ultimo scritto nella pagina, e le regole aperte
 * coprivano l'invito. Prima si chiudono (che main.js lo faccia davvero lo
 * controlla tests/menu.test.mjs).
 */
test('fogli: chiudiFogli li chiude tutti, dall\'ultimo al primo, e nessun seguito si perde', async () => {
    const prima = { document: globalThis.document, requestAnimationFrame: globalThis.requestAnimationFrame };
    const veli = Object.fromEntries(['uno', 'due', 'tre'].map((id) => {
        const classi = new Set(['hidden']);
        return [id, { id, classList: { add: (c) => classi.add(c), remove: (c) => classi.delete(c), contains: (c) => classi.has(c) }, querySelector: () => null, focus() {} }];
    }));
    globalThis.document = { getElementById: (id) => veli[id] || null, activeElement: null, contains: () => false };
    globalThis.requestAnimationFrame = () => 0;
    try {
        const { apriFoglio, chiudiFogli, foglioAperto } = await import('../src/ui/fogli.js');
        const chiusi = [];
        for (const id of ['uno', 'due', 'tre']) apriFoglio(id, { alChiudere: (motivo) => chiusi.push(`${id} ${motivo}`) });
        chiudiFogli();
        assert.deepEqual(chiusi, ['tre codice', 'due codice', 'uno codice']);
        for (const id of ['uno', 'due', 'tre']) assert.equal(foglioAperto(id), false, id);
        chiudiFogli(); // senza fogli aperti non succede niente
        assert.equal(chiusi.length, 3);
    } finally {
        Object.assign(globalThis, prima);
    }
});

test('fogli: chi ha ancora il fogli.js di prima, senza chiudiFogli, gioca lo stesso', () => {
    // Un nome che manca in un import ferma tutto il gioco, anche contro il computer
    const main = leggi('src/main.js');
    for (const [, nomi] of main.matchAll(/import \{([^}]*)\} from '\.\/ui\/fogli\.js'/g)) assert.doesNotMatch(nomi, /\bchiudiFogli\b/);
    assert.match(main, /const chiudiFogli = \(\) => fogli\.chiudiFogli\?\.\(\);/);
});

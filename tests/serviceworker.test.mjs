/**
 * TEST DEL SERVICE WORKER
 *
 *   npm test
 *
 * Il guasto da evitare e' sempre lo stesso: si aggiunge un modulo, ci si
 * dimentica di metterlo nella lista di sw.js, e senza rete l'applicazione
 * si apre a meta'. Un errore che si vede solo in aereo.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const serviceWorker = readFileSync(join(radice, 'sw.js'), 'utf8').replace(/^\s*\/\/.*$/gm, ''); // una riga commentata non vale

/** Tutti i file di codice sotto src/, come percorsi del sito. */
function moduliDelProgetto(cartella = 'src') {
    const risultati = [];
    for (const voce of readdirSync(join(radice, cartella), { withFileTypes: true })) {
        const percorso = `${cartella}/${voce.name}`;
        if (voce.isDirectory()) risultati.push(...moduliDelProgetto(percorso));
        else if (['.js', '.css'].includes(extname(voce.name))) risultati.push(`./${percorso}`);
    }
    return risultati;
}

test('service worker: ogni modulo del progetto e\' in cache', () => {
    const moduli = moduliDelProgetto();
    assert.ok(moduli.length > 10, 'nessun modulo trovato: il test non sta guardando niente');

    const mancanti = moduli.filter((m) => !serviceWorker.includes(`'${m}'`));
    assert.deepEqual(mancanti, [], `moduli non elencati in sw.js: ${mancanti.join(', ')}`);
});

test('service worker: ci sono anche pagina, manifesto e icone', () => {
    for (const file of ['./index.html', './manifest.webmanifest', './assets/icons/icon-192.png', './assets/icons/icon-512.png']) {
        assert.ok(serviceWorker.includes(`'${file}'`), `manca in sw.js: ${file}`);
    }
});

test('service worker: Tone.js sta nella dispensa, e Tailwind non c\'e\' piu\'', () => {
    /*
     * Tone.js e' un file del progetto: senza nella lista, senza rete il
     * gioco perde i suoni. Tailwind e' stato tolto il 1.12.2026: il
     * foglio di stile e' uno solo, scritto a mano.
     */
    assert.ok(serviceWorker.includes("'./assets/vendor/tone-14.8.49.js'"), 'manca la copia di Tone.js');
    assert.ok(serviceWorker.includes("'./src/css/styles.css'"), 'manca il foglio di stile');
    assert.ok(!/tailwind/i.test(serviceWorker.replace(/Tailwind non c'e' piu'/g, '')), 'sw.js nomina ancora Tailwind');
    assert.ok(!/cdn\.tailwindcss\.com|cdnjs\.cloudflare\.com/.test(serviceWorker), 'sw.js nomina ancora un sito esterno');
});

test('service worker: la versione della cache e\' dichiarata', () => {
    const match = serviceWorker.match(/const CACHE_VERSION = '([^']+)'/);
    assert.ok(match, 'CACHE_VERSION non trovata');
    assert.match(match[1], /^v\d+$/, `versione fuori formato: ${match[1]}`);
});

/* ------------------------------------------------------------------ */
/* Il service worker messo in moto davvero, con un browser finto        */
/* ------------------------------------------------------------------ */

import vm from 'node:vm';
import { existsSync } from 'node:fs';

const ORIGINE = 'https://sito.test';

/**
 * Esegue sw.js dentro un ambiente che imita quello del browser e
 * restituisce gli ascoltatori che ha registrato, la lista dei file e il
 * diario di cio' che ha fatto.
 *
 * @param {object} [opzioni]
 * @param {string} [opzioni.perso]  un file che dalla rete non arriva
 * @param {number} [opzioni.volte]  quante volte non arriva; di solito mai
 * @param {(url: string) => number} [opzioni.data]  quando il sito dice che un file e' cambiato; di solito non lo dice
 */
function avviaServiceWorker({ perso = null, volte = Infinity, data = null } = {}) {
    const ascolti = {};
    const chiesti = [];
    const fatti = [];
    let persi = 0;
    // Come nel browser: ci mette un attimo, e se un file non arriva non entra niente
    const addAll = async (richieste) => {
        await new Promise((r) => setTimeout(r, 5));
        if (perso && richieste.some((r) => r.url.endsWith(perso)) && persi++ < volte) throw new TypeError('Failed to fetch');
        chiesti.push(...richieste);
    };
    const match = async (url) => new Response('dalla dispensa', { headers: data ? { 'Last-Modified': new Date(data(url)).toUTCString() } : {} });
    const dispensa = { match, put: async () => {}, add: (cosa) => addAll([cosa]), addAll };
    // Nel browser gli indirizzi partono da quello di sw.js: in Node bisogna dirglielo
    const Request = class extends globalThis.Request {
        constructor(url, opzioni) { super(new URL(url, `${ORIGINE}/sw.js`), opzioni); }
    };
    const contesto = vm.createContext({
        self: {
            addEventListener: (tipo, fn) => { ascolti[tipo] = fn; },
            location: { origin: ORIGINE },
            skipWaiting: async () => { fatti.push(`subentra con ${chiesti.length} file`); },
            clients: { claim: async () => {} }
        },
        caches: {
            open: async (nome) => { fatti.push(`apre ${nome}`); return dispensa; },
            keys: async () => ['scacchi-zerouno-v1', contesto.__NOME, 'di un altro sito'],
            delete: async (nome) => { fatti.push(`butta ${nome}`); }
        },
        fetch: async () => new Response('dalla rete'),
        URL, Request, Response, Promise, console
    });
    vm.runInContext(`${serviceWorker}\n;globalThis.__APP_SHELL = APP_SHELL; globalThis.__NOME = CACHE_NAME;`, contesto);
    // Copia: la lista nasce in un altro ambiente e il confronto stretto la rifiuterebbe
    return { ascolti, chiesti, fatti, nome: contesto.__NOME, appShell: Array.from(contesto.__APP_SHELL) };
}

/** Fa succedere 'install' o 'activate' e aspetta, come il browser, cio' che il service worker chiede di aspettare. */
async function succede(ascolti, tipo) {
    let fatto;
    ascolti[tipo]({ waitUntil: (promessa) => { fatto = promessa; } });
    await fatto;
}

/** Manda una richiesta al service worker e dice se l'ha presa in carico lui. */
function presaInCarico(ascolti, url, extra = {}) {
    let risposto = false;
    ascolti.fetch({
        request: { method: 'GET', mode: 'cors', url, ...extra },
        respondWith: (promessa) => { risposto = true; Promise.resolve(promessa).catch(() => {}); }
    });
    return risposto;
}

test('service worker: ogni file della dispensa esiste davvero', () => {
    /*
     * Se un file manca l'installazione si ferma, e chi gioca resta alla
     * versione di prima: con un nome scritto male la versione nuova non
     * arriverebbe mai a nessuno.
     */
    const { appShell } = avviaServiceWorker();
    assert.ok(appShell.length > 20, 'lista della dispensa vuota: il test non sta guardando niente');

    const mancanti = appShell
        .filter((voce) => voce !== './')
        .filter((voce) => !existsSync(join(radice, voce)));
    assert.deepEqual(mancanti, [], `in sw.js ma non sul disco: ${mancanti.join(', ')}`);
});

test('service worker: la versione nuova si riempie con i file del sito, non con le copie del browser', async () => {
    /*
     * GitHub Pages dice al browser di tenere ogni file dieci minuti. Con la
     * richiesta normale chi aveva appena aperto il gioco si ritrovava la
     * versione nuova piena di file vecchi, fino a quella dopo: il 10.12.2026,
     * in laboratorio, la pagina restava quella con i caratteri di Google.
     */
    const { ascolti, chiesti, appShell } = avviaServiceWorker();
    await succede(ascolti, 'install');

    assert.deepEqual(chiesti.map((r) => r.url).sort(), appShell.map((voce) => new URL(voce, `${ORIGINE}/`).href).sort());
    // 'reload' riscaricherebbe tutto a ogni prima visita: si chiede solo se e' cambiato
    assert.deepEqual([...new Set(chiesti.map((r) => r.cache))], ['no-cache']);
});

test('service worker: la versione nuova subentra quando ha tutti i file, e butta solo le vecchie', async () => {
    const { ascolti, fatti, nome, appShell } = avviaServiceWorker();
    await succede(ascolti, 'install');
    await succede(ascolti, 'activate');
    assert.deepEqual(fatti, [`apre ${nome}`, `subentra con ${appShell.length} file`, 'butta scacchi-zerouno-v1']);
    for (const [file, mode] of [['', 'navigate'], ['src/main.js', 'cors'], ['assets/caratteri/inter-latin.woff2', 'cors']]) {
        const risposta = await new Promise((r) => { ascolti.fetch({ request: { method: 'GET', mode, url: `${ORIGINE}/${file}` }, respondWith: r }); });
        assert.equal(await risposta.text(), 'dalla dispensa', file || 'la pagina');
    }
});

test('service worker: se la rete cade a meta\', resta la versione di prima, intera', async () => {
    /*
     * Fino alla v40 i file che non arrivavano si ignoravano, e la dispensa
     * vecchia si buttava lo stesso. Con una rete che va e viene, chi aveva
     * il gioco completo si ritrovava quello nuovo a pezzi: senza rete non
     * si apriva piu'. Adesso l'installazione fallisce e il browser ci
     * riprova alla visita dopo.
     */
    const { appShell } = avviaServiceWorker();
    const servono = appShell.filter((voce) => voce === './index.html' || voce.startsWith('./src/'));
    assert.ok(servono.length > 20, 'nessun file da provare: il test non sta guardando niente');
    for (const voce of servono) {
        const { ascolti, fatti, nome } = avviaServiceWorker({ perso: voce.slice(1) });
        await assert.rejects(succede(ascolti, 'install'), /Failed to fetch/, voce);
        assert.deepEqual(fatti, [`apre ${nome}`], `${voce}: la versione a pezzi ha preso il posto di quella buona`);
    }
});

test('service worker: un file perso una volta si richiede, e la versione nuova arriva intera', async () => {
    /*
     * Con tutto o niente, alla prima visita bastava un file perso su
     * cinquantacinque e il gioco senza rete non si apriva piu', nemmeno col
     * resto a posto (trovato dal controllo del 10.12.2026).
     */
    for (const perso of ['/index.html', '/src/main.js', '/assets/icons/icon-512.png']) {
        const { ascolti, chiesti, fatti, nome, appShell } = avviaServiceWorker({ perso, volte: 1 });
        await succede(ascolti, 'install');
        assert.equal(new Set(chiesti.map((r) => r.url)).size, appShell.length, perso);
        assert.deepEqual([...new Set(chiesti.map((r) => r.cache))], ['no-cache'], perso);
        assert.deepEqual(fatti, [`apre ${nome}`, `subentra con ${appShell.length} file`], perso);
    }
});

test('service worker: senza un\'icona, un suono o un carattere la versione nuova subentra lo stesso', async () => {
    const { appShell } = avviaServiceWorker();
    const ornamenti = appShell.filter((voce) => voce.startsWith('./assets/') || voce === './manifest.webmanifest');
    assert.ok(ornamenti.length >= 8, `ornamenti trovati: ${ornamenti.length}`);
    for (const voce of ornamenti) {
        const { ascolti, fatti, nome } = avviaServiceWorker({ perso: voce.slice(1) });
        await succede(ascolti, 'install');
        assert.deepEqual(fatti, [`apre ${nome}`, `subentra con ${appShell.length - 1} file`], voce);
    }
});

test('service worker: una pubblicazione arrivata a meta\' non si mette via, e non blocca mai per sempre', async () => {
    /*
     * GitHub Pages da' a tutti i file la stessa data (52 su 52, letti sul sito
     * vero il 20.12.2026). Nei primi minuti qualcuno puo' arrivare ancora da
     * una copia di prima: la versione nuova si riempiva di file mischiati, e
     * restava cosi' fino alla pubblicazione dopo.
     */
    const MINUTO = 60_000;
    const adesso = Date.now();
    const subentra = async (data) => {
        const { ascolti, fatti, nome, appShell } = avviaServiceWorker({ data });
        const guasto = await succede(ascolti, 'install').then(() => null, (e) => e.message);
        assert.deepEqual(fatti, guasto ? [`apre ${nome}`] : [`apre ${nome}`, `subentra con ${appShell.length} file`]);
        return guasto;
    };
    const tranne = (file, vecchia, nuova) => (url) => (url === file ? vecchia : nuova);
    for (const file of ['./', './src/main.js', './src/online/sync.js']) {
        assert.match(await subentra(tranne(file, adesso - 9 * 24 * 60 * MINUTO, adesso - MINUTO)), /a meta/, file);
        // Passata mezz'ora le copie di prima non ci sono piu': due date diverse vogliono dire altro
        assert.equal(await subentra(tranne(file, adesso - 9 * 24 * 60 * MINUTO, adesso - 31 * MINUTO)), null, file);
    }
    assert.equal(await subentra(() => adesso - MINUTO), null, 'appena pubblicata, e intera');
    // 22.12.2026: la pubblicazione vera aveva due date, a due secondi l'una dall'altra. E' la stessa versione
    assert.equal(await subentra(tranne('./src/main.js', adesso - MINUTO - 2000, adesso - MINUTO)), null, 'due secondi di differenza');
    assert.match(await subentra(tranne('./src/main.js', adesso - 5 * MINUTO, adesso - MINUTO)), /a meta/, 'quattro minuti sono un\'altra versione');
});

test('service worker: se la prima installazione non riesce, tornando sulla scheda si riprova', async () => {
    // Come fa il browser: register() rende la registrazione che c'e', o ne fa una nuova se quella di prima e' stata buttata
    let viva = null;
    let fatte = 0;
    let controllate = [];
    const register = async (file) => {
        assert.equal(file, 'sw.js');
        if (!viva) {
            const numero = ++fatte;
            viva = {
                addEventListener() {},
                async update() {
                    if (viva !== this) throw new TypeError('la registrazione non c\'e\' piu\'');
                    controllate.push(numero);
                }
            };
        }
        return viva;
    };
    const tornaSullaScheda = [];
    const ogniTanto = [];
    const finti = {
        navigator: { serviceWorker: { controller: null, addEventListener() {}, register } },
        document: { visibilityState: 'visible', addEventListener: (tipo, fn) => { if (tipo === 'visibilitychange') tornaSullaScheda.push(fn); } },
        setInterval: (fn, ms) => { ogniTanto.push({ fn, ms }); return 0; }
    };
    const veri = Object.keys(finti).map((nome) => [nome, Object.getOwnPropertyDescriptor(globalThis, nome)]);
    for (const [nome, value] of Object.entries(finti)) Object.defineProperty(globalThis, nome, { value, configurable: true, writable: true });
    const dopo = async (chi) => { controllate = []; chi.forEach((fn) => fn()); await new Promise((r) => setTimeout(r, 5)); return { fatte, controllate }; };
    try {
        const { registerServiceWorker } = await import('../src/core/update.js');
        assert.deepEqual(await dopo([registerServiceWorker]), { fatte: 1, controllate: [] });
        assert.deepEqual(ogniTanto.map(({ ms }) => ms), [15 * 60 * 1000]);

        // Se e' andata bene, tornando sulla scheda si guarda solo se c'e' una versione nuova
        assert.deepEqual(await dopo(tornaSullaScheda), { fatte: 1, controllate: [1] });

        // L'installazione non e' riuscita, e il browser ha buttato la registrazione
        viva = null;
        assert.equal((await dopo(tornaSullaScheda)).fatte, 2);

        // Chi tiene la pagina aperta per ore vede lo stesso le versioni dopo
        assert.deepEqual(await dopo(tornaSullaScheda), { fatte: 2, controllate: [2] });
        assert.deepEqual(await dopo(ogniTanto.map(({ fn }) => fn)), { fatte: 2, controllate: [2] });
    } finally {
        for (const [nome, vero] of veri) {
            if (vero) Object.defineProperty(globalThis, nome, vero); else delete globalThis[nome];
        }
    }
});

test('service worker: la configurazione con la chiave passa sempre dalla rete', () => {
    const { ascolti } = avviaServiceWorker();

    // Non la prende in carico: la richiesta va alla rete, e non finisce in dispensa
    assert.equal(presaInCarico(ascolti, `${ORIGINE}/scacchi-zerouno/firebase.config.js`), false);
    assert.equal(presaInCarico(ascolti, `${ORIGINE}/firebase.config.js`), false);

    // I file del gioco invece li serve lui
    assert.equal(presaInCarico(ascolti, `${ORIGINE}/scacchi-zerouno/src/main.js`), true);
    assert.equal(presaInCarico(ascolti, `${ORIGINE}/scacchi-zerouno/`, { mode: 'navigate' }), true);

    // Un file con lo stesso nome su un altro sito non e' la nostra configurazione
    assert.equal(presaInCarico(ascolti, 'https://altro.test/firebase.config.js'), true);

    // Come prima: le partite online e le scritture non passano dalla dispensa
    assert.equal(presaInCarico(ascolti, 'https://firestore.googleapis.com/v1/x'), false);
    assert.equal(presaInCarico(ascolti, `${ORIGINE}/scacchi-zerouno/src/main.js`, { method: 'POST' }), false);
});

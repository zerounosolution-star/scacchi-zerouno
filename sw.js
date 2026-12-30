/**
 * SERVICE WORKER DI SCACCHI ZEROUNO
 *
 * Fa funzionare l'applicazione anche senza rete: le partite contro l'AI
 * e in due sullo stesso dispositivo non hanno bisogno di internet, e
 * dopo la prima visita non devono piu' scaricare nulla.
 *
 * Strategie:
 * - pagina e file del gioco: si servono dalla dispensa della versione
 *   corrente, tutti della stessa generazione. La versione nuova arriva
 *   quando il service worker nuovo si installa, e una fascia propone
 *   la ricarica.
 * - tutto il resto (il programma di Firebase, l'alfabeto esteso dei
 *   caratteri, le anteprime dei video): rete, con copia in dispensa per
 *   l'uso senza rete.
 * - partite online, statistiche e configurazione con la chiave: sempre
 *   dalla rete, mai dalla dispensa.
 *
 * Tone.js e, dal 10.12.2026, i caratteri sono file del progetto come gli
 * altri e stanno nella lista qui sotto. Tailwind non c'e' piu' dal
 * 1.12.2026: il foglio di stile e' scritto a mano.
 *
 * ATTENZIONE: dopo aver modificato i file del progetto, alzare
 * CACHE_VERSION, altrimenti i visitatori abituali continuano a vedere
 * la versione vecchia fino alla scadenza della cache del browser.
 */

const CACHE_VERSION = 'v56';
const CACHE_NAME = `scacchi-zerouno-${CACHE_VERSION}`;

/** File indispensabili per giocare senza rete. */
const APP_SHELL = [
    './',
    './index.html',
    './manifest.webmanifest',
    './assets/icons/favicon.svg',
    './assets/icons/icon-192.png',
    './assets/icons/icon-512.png',
    './assets/vendor/tone-14.8.49.js',
    './assets/caratteri/inter-latin.woff2',
    './assets/caratteri/cormorant-garamond-latin.woff2',
    './assets/caratteri/jetbrains-mono-latin.woff2',
    './src/main.js',
    './src/config/app.config.js',
    './src/css/styles.css',
    './src/core/state.js',
    './src/core/sound.js',
    './src/core/utils.js',
    './src/core/update.js',
    './src/core/analytics.js',
    './src/core/persistence.js',
    './src/data/pieces.js',
    './src/data/videos.js',
    './src/data/cartello.js',
    './src/lingue/lingua.js',
    './src/lingue/en.js',
    './src/lingue/fr.js',
    './src/lingue/de.js',
    './src/lingue/es.js',
    './src/engine/chess-engine.js',
    './src/engine/scacchiera-veloce.js',
    './src/engine/search.js',
    './src/engine/ai.js',
    './src/engine/ai.worker.js',
    './src/engine/notation.js',
    './src/ui/board.js',
    './src/ui/input.js',
    './src/ui/keyboard.js',
    './src/ui/moveinput.js',
    './src/ui/nameedit.js',
    './src/ui/fullscreen.js',
    './src/ui/install.js',
    './src/ui/impostazioni.js',
    './src/ui/comandi.js',
    './src/ui/orientation.js',
    './src/ui/review.js',
    './src/ui/panels.js',
    './src/ui/gameover.js',
    './src/game/modes.js',
    './src/game/esito.js',
    './src/game/risposte.js',
    './src/ui/fogli.js',
    './src/ui/sostegno.js',
    './src/ui/cartello.js',
    './src/ui/condividi.js',
    './src/ui/attesa.js',
    './src/ui/schermi.js',
    './src/ui/posa.js',
    './src/ui/foto.js',
    './src/game/autoflip.js',
    './src/game/allenatore.js',
    './src/ui/allenatore.js',
    './src/ui/regole.js',
    './src/ui/messaggi.js',
    './src/tre/avvio.js',
    './src/tre/immortale.js',
    './src/tre/lente.js',
    './src/tre/luci.js',
    './src/tre/mosse.js',
    './src/tre/pezzi.js',
    './src/tre/regia.js',
    './src/tre/scena.js',
    './src/tre/suono.js',
    './src/tre/tavolo.js',
    './src/online/firestore.js',
    './src/online/invite.js',
    './src/online/linea.js',
    './src/online/lobby.js',
    './src/online/messaggi.js',
    './src/online/nomi.js',
    './src/online/orologi.js',
    './src/online/sync.js'
];

/** Icone, suoni e caratteri: se uno manca, il gioco si apre lo stesso. */
const SI_GIOCA_SENZA = /^\.\/(assets\/|manifest)/;

/** Oltre questo tempo una pubblicazione e' arrivata dappertutto: GitHub Pages tiene le sue copie dieci minuti. */
const A_META_MS = 30 * 60 * 1000;

/** Una pubblicazione sola puo' avere date vicine: il 22.12.2026 erano due, a due secondi, e la versione nuova non entrava. */
const STESSA_MS = 60 * 1000;

/**
 * Vero se i file appena messi via non sono tutti della stessa pubblicazione.
 * GitHub Pages da' a tutti la stessa data, ma nei primi minuti qualcuno puo'
 * arrivare ancora da una copia di prima. Mischiati resterebbero cosi' fino alla
 * versione dopo (provato il 20.12.2026 con un sito finto). Passata mezz'ora, due
 * date diverse vogliono dire altro: non si ferma nessuno.
 */
async function aMeta(cache) {
    const date = new Set();
    for (const url of APP_SHELL) {
        const copia = await cache.match(url);
        const data = copia ? Date.parse(copia.headers.get('last-modified')) : NaN;
        if (data) date.add(data);
    }
    const ultima = Math.max(...date);
    return date.size > 1 && ultima - Math.min(...date) > STESSA_MS && Date.now() - ultima < A_META_MS;
}

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        /*
         * CIO' CHE SERVE PER GIOCARE, TUTTO O NIENTE. Un file perso per strada
         * si richiede una volta. Se non arriva nemmeno allora, e' la rete che e'
         * caduta: l'installazione fallisce, resta la versione di prima, intera,
         * e il browser ci riprova alla visita dopo. Fino alla v40 i file persi
         * si ignoravano e la dispensa vecchia si buttava lo stesso: chi giocava
         * senza rete restava senza gioco (provato il 10.12.2026). Senza un'icona,
         * un suono o un carattere invece si gioca: quelli non fermano niente.
         *
         * E CON 'no-cache': si chiede sempre al sito se la copia del browser e'
         * ancora buona. GitHub Pages dice di tenerla dieci minuti, e chi aveva
         * appena aperto il gioco riempiva la dispensa NUOVA con i file VECCHI.
         * Alla prima visita il sito risponde «uguale» e si riscarica solo la
         * pagina (14 KB). A ogni pubblicazione invece GitHub Pages cambia
         * l'impronta di tutti i file, e la dispensa nuova si riscarica intera:
         * circa 400 KB.
         */
        await Promise.all(APP_SHELL.map(async (url) => {
            const chiedi = () => cache.add(new Request(url, { cache: 'no-cache' }));
            try {
                await chiedi().catch(chiedi);
            } catch (err) {
                if (!SI_GIOCA_SENZA.test(url)) throw err;
            }
        }));
        if (await aMeta(cache)) throw new Error('pubblicazione a meta\', si riprova alla visita dopo');
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(
            names
                .filter((name) => name.startsWith('scacchi-zerouno-') && name !== CACHE_NAME)
                .map((name) => caches.delete(name))
        );
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);

    // Le partite online devono sempre passare dalla rete
    // Anche i conteggi delle statistiche: mai dalla cache, mai in cache
    if (url.hostname.endsWith('goatcounter.com') || url.hostname === 'gc.zgo.at') {
        return;
    }

    if (url.hostname.endsWith('googleapis.com') || url.hostname.endsWith('firebaseio.com')) {
        return;
    }

    /*
     * La configurazione Firebase (con la chiave) non entra in dispensa:
     * passa sempre dalla rete. Se la chiave viene cambiata, chi torna sul
     * sito deve ricevere quella nuova subito, non restare con la vecchia
     * fino alla versione successiva. Senza rete il file non arriva, e il
     * menu dice che per l'online serve la connessione: e' la verita'.
     */
    if (url.origin === self.location.origin && url.pathname.endsWith('/firebase.config.js')) {
        return;
    }

    /*
     * PAGINA E MODULI VIAGGIANO INSIEME, DALLA STESSA GENERAZIONE.
     *
     * Prima la pagina arrivava dalla rete e i moduli dalla cache: nella
     * finestra di un aggiornamento il browser mischiava HTML nuovo e
     * JavaScript vecchio, e ogni volta qualcosa si rompeva in modo
     * strano (e' successo tre volte in un giorno). Ora tutto cio' che
     * sta nella dispensa della versione corrente si serve DALLA
     * dispensa: una versione intera e coerente. La versione nuova
     * arriva solo quando il service worker nuovo si installa, e la
     * fascia "Nuova versione disponibile" propone la ricarica: il
     * passaggio e' atomico.
     */
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);

        // La navigazione si serve dalla copia della pagina in dispensa
        if (request.mode === 'navigate') {
            const cached = await cache.match('./index.html');
            if (cached) return cached;
            try {
                return await fetch(request);
            } catch (err) {
                return Response.error();
            }
        }

        const cached = await cache.match(request, { ignoreSearch: false });
        if (cached) return cached;

        /*
         * Fuori dispensa (per esempio le anteprime dei video): rete,
         * con copia in cache per l'uso senza rete.
         */
        try {
            const response = await fetch(request);
            if (response && (response.ok || response.type === 'opaque')) {
                cache.put(request, response.clone());
            }
            return response;
        } catch (err) {
            return Response.error();
        }
    })());
});

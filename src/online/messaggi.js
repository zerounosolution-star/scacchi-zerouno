/**
 * I MESSAGGI FRA I DUE GIOCATORI
 *
 * Richiesta del titolare (19.12.2026): «deve essere la possibilita di
 * scrivere messaggi live quando si gioca». Solo online, solo fra le due
 * persone al tavolo.
 *
 * UNA CASSETTA A TESTA. Nel database ogni giocatore ha una cassetta:
 * chess_matches/{codice}/messaggi/{il suo uid}. La apre lui, l'altro ci mette
 * un messaggio alla volta, lui lo prende e la svuota. Da qui viene il resto:
 * - se la cassetta dell'altro non c'e', lui non riceve: ha la versione vecchia
 *   del gioco, ha spento i messaggi, o e' uscito. Allora non si scrive a vuoto;
 * - quando si svuota, il messaggio e' arrivato davvero: solo allora lo si dice;
 * - il prossimo parte dopo che l'altro ha preso quello prima. Il passo lo
 *   decide chi riceve, e lo impongono le regole del database;
 * - una conversazione non resta scritta da nessuna parte. Nel database c'e' al
 *   massimo l'ultimo messaggio non ancora preso.
 *
 * CON CHI. Dove si entra con un invito si scrive quello che si vuole; in
 * «Online con il mondo» si mandano solo le frasi pronte: dall'altra parte puo'
 * esserci un bambino, e nessuno controlla. Viaggia il codice della frase, non
 * le parole, e un testo libero lo rifiutano anche le regole del database
 * (firebase/firestore.rules), non solo lo schermo.
 *
 * Qui non c'e' ne' la pagina ne' Firebase: la posta la porta
 * online/firestore.js, il disegno e' di ui/messaggi.js. Cosi' tutto si prova
 * con `npm test` (tests/messaggi.test.mjs).
 */

/**
 * Le frasi pronte, per codice. Una frase nuova non tocca le regole; chi ha
 * ancora la versione di prima non la vede, ma non vede nemmeno niente di rotto.
 * Un codice gia' pubblicato non si toglie e non cambia senso.
 *
 * «Ben giocato!» e non «Complimenti!»: a chi ha appena perso, detto da chi ha
 * vinto, «Complimenti!» sembra una presa in giro (il Revisore, 19.12.2026).
 */
export const FRASI = Object.freeze({
    ciao: 'Ciao!',
    buonapartita: 'Buona partita!',
    bellamossa: 'Bella mossa!',
    cipenso: 'Sto pensando',
    bengiocato: 'Ben giocato!',
    grazie: 'Grazie!'
});

/** Quali si offrono: con un amico c'e' gia' il campo per scrivere, ne bastano tre. */
export const FRASI_FRA_AMICI = Object.freeze(['bellamossa', 'cipenso', 'bengiocato']);
export const FRASI_COL_MONDO = Object.freeze(Object.keys(FRASI));

/** Quanti caratteri al massimo, qui e nelle regole. */
export const LUNGHEZZA_MASSIMA = 140;

/** Dopo quanto un messaggio non preso si dice «non ancora arrivato». */
export const ATTESA_MS = 10 * 1000;

/** Chi riceve prende un messaggio al secondo, non di piu'. */
export const PASSO_MS = 1000;

/** Dopo un «no» del database, quanto si aspetta prima di guardare la cassetta. */
const RIGUARDA_MS = 3 * 1000;

/** Quanti miei possono aspettare, contando quello in viaggio. */
export const IN_ATTESA_AL_MASSIMO = 4;

/** Quante volte si apre la propria cassetta in una partita. */
const APERTURE_MASSIME = 3;

/**
 * Un testo scritto da una persona, pronto da mostrare a un'altra: una riga
 * sola, senza caratteri di comando e senza quelli che girano il verso della
 * scrittura (con quelli una frase si legge diversa da com'e' scritta).
 *
 * @param {unknown} valore
 * @returns {string} vuota se non c'e' niente da leggere
 */
export function pulisciTesto(valore) {
    if (typeof valore !== 'string') return '';
    const pulito = valore
        .replace(/[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/g, '')
        .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    // Si taglia per caratteri interi: meta' di una faccina diventa un quadratino
    let corto = '';
    for (const lettera of pulito) {
        if (corto.length + lettera.length > LUNGHEZZA_MASSIMA) break;
        corto += lettera;
    }
    return corto.trim();
}

/** La frase pronta con quel codice, o stringa vuota se non la si conosce. */
export function frasePronta(codice) {
    // Object.hasOwn e' piu' corto, ma manca sugli iPhone fermi a iOS 15.3 e nei Chrome fino al 92
    return typeof codice === 'string' && Object.prototype.hasOwnProperty.call(FRASI, codice) ? FRASI[codice] : '';
}

/**
 * Cosa si legge di un messaggio arrivato, o stringa vuota se non si mostra.
 * Fra sconosciuti il testo libero non si guarda nemmeno: le regole non lo
 * lasciano passare, e se passasse si ferma qui.
 */
export function leggiMessaggio(contenuto, privata) {
    if (!contenuto || typeof contenuto !== 'object') return '';
    return frasePronta(contenuto.frase) || (privata ? pulisciTesto(contenuto.testo) : '');
}

/** Vero se nella cassetta c'e' un messaggio. */
const piena = (cassetta) => cassetta.frase !== undefined || cassetta.testo !== undefined;

/**
 * Una conversazione, dall'arrivo dell'avversario all'uscita dalla partita.
 *
 * @param {object} p
 * @param {boolean} p.privata     con un amico (testo libero) o con uno sconosciuto
 * @param {object} p.posta        chi porta i messaggi (online/firestore.js):
 *   ascoltaMia(fn, guasto), ascoltaSua(fn, guasto)
 *                          chiamano fn(cassetta|null) a ogni cambio, guasto() se
 *                          il database non lo permette; tornano come si smette
 *   apri()                 crea la mia, vuota
 *   prendi(n)              svuota la mia dopo aver letto il messaggio n
 *   metti(n, messaggio)    mette il messaggio n nella sua
 *   riprendi(n)            toglie dalla sua il mio messaggio n, non ancora preso
 *   chiudi()               toglie la mia
 *   Le ultime cinque sono promesse: il database l'ha fatto, o ha detto di no.
 * @param {() => void} [p.suCambio]               qualcosa e' cambiato: ridisegna
 * @param {(testo: string) => void} [p.suArrivo]  e' arrivato un messaggio da mostrare
 */
export function creaConversazione({ privata, posta, suCambio = () => {}, suArrivo = () => {} }) {
    /**
     * Quello che si vede, dal piu' vecchio: { mio, testo, stato }.
     * Lo stato di un mio messaggio: 'viaggia', poi 'arrivato'; 'fermo' se dopo
     * dieci secondi l'altro non l'ha ancora preso; 'perso' se non arrivera' piu';
     * 'chissa' se l'altro se n'e' andato, e non si sa se prima l'ha letto.
     */
    const messaggi = [];
    const sveglie = new Set();
    let chiusa = false;

    function fra(ms, fn) {
        const sveglia = setTimeout(() => {
            sveglie.delete(sveglia);
            fn();
        }, ms);
        sveglie.add(sveglia);
    }

    /* --- la mia cassetta: quello che mi scrive lui --------------------- */

    let mia = null;
    let ricevo = false;
    let inApertura = false;
    let aperture = 0;
    /** Il numero dell'ultimo preso: dopo una caduta di rete puo' ricomparire. */
    let ultimoPreso = null;
    let ultimaPresa = -Infinity;

    function dallaMia(cassetta) {
        if (chiusa) return;
        mia = cassetta;
        if (inApertura) return;
        if (!mia) {
            ricevo = false;
            ultimoPreso = null;
            /*
             * Non c'e': la apro. Se sparisce dopo, e' stato il gioco aperto in
             * un'altra scheda, che partendo fa pulizia: la riapro, ma non
             * all'infinito.
             */
            if (aperture < APERTURE_MASSIME) apri();
            suCambio();
            return;
        }
        if (!ricevo) {
            ricevo = true;
            suCambio();
        }
        if (piena(mia)) prendi();
    }

    function apri() {
        aperture++;
        inApertura = true;
        posta.apri().then(
            () => {
                inApertura = false;
                dallaMia(mia);
            },
            () => {
                // Il database ha detto di no: regole non ancora pubblicate, o
                // messaggi spenti per tutti. Se invece c'era gia', lo dice l'ascolto
                inApertura = false;
                aperture = APERTURE_MASSIME;
            }
        );
    }

    function prendi() {
        if (mia.n === ultimoPreso) return;
        const manca = ultimaPresa + PASSO_MS - performance.now();
        if (manca > 0) {
            fra(manca, () => dallaMia(mia));
            return;
        }
        ultimoPreso = mia.n;
        ultimaPresa = performance.now();
        const testo = leggiMessaggio(mia, privata);
        posta.prendi(mia.n).catch(() => {});
        if (!testo) return;
        messaggi.push({ mio: false, testo, stato: 'arrivato' });
        suCambio();
        suArrivo(testo);
    }

    /* --- la sua: quello che gli scrivo io ------------------------------ */

    let sua = null;
    let cEraLaSua = false;
    /** I miei che aspettano il loro turno. */
    const fila = [];
    /** Il mio che sta nella sua cassetta adesso. */
    let inViaggio = null;

    function dallaSua(cassetta) {
        if (chiusa) return;
        const prima = Boolean(sua);
        sua = cassetta;
        if (!sua) {
            // E' uscito, o ha spento: quello che non ha preso non gli arriva piu'
            for (const messaggio of fila) messaggio.stato = 'perso';
            // Quello partito puo' averlo letto prima di uscire, mentre questo telefono dormiva o era senza rete
            if (inViaggio) inViaggio.stato = 'chissa';
            inViaggio = null;
            fila.length = 0;
            if (prima) suCambio();
            return;
        }
        cEraLaSua = true;
        if (!prima) suCambio();
        if (inViaggio && piena(sua) && sua.n === inViaggio.n) inViaggio.visto = true;
        guardaInViaggio();
        spedisci();
    }

    /**
     * Che fine ha fatto il mio. Si sa quando il database l'ha accettato, l'ho
     * visto nella cassetta, e la cassetta e' di nuovo vuota: con lo stesso
     * numero, l'altro l'ha preso. Con un altro numero la cassetta e' nuova (lui
     * ha ricaricato la pagina): se prima ha letto il mio, non si puo' sapere.
     * Accettato e visto arrivano in un ordine qualunque.
     */
    function guardaInViaggio() {
        if (!inViaggio || !inViaggio.accettato || !inViaggio.visto || !sua || piena(sua)) return;
        inViaggio.stato = sua.n === inViaggio.n ? 'arrivato' : 'chissa';
        inViaggio = null;
        suCambio();
    }

    /** Se la sua cassetta e' vuota e c'e' qualcosa in fila, parte il prossimo. */
    function spedisci() {
        if (chiusa || inViaggio || !fila.length || !sua || piena(sua)) return;
        const messaggio = fila.shift();
        inViaggio = messaggio;
        messaggio.n = sua.n + 1;
        posta.metti(messaggio.n, messaggio.contenuto).then(
            () => {
                messaggio.accettato = true;
                if (chiusa) return;
                guardaInViaggio();
                spedisci();
            },
            () => {
                /*
                 * Un «no» non vuol dire perso. Se la rete cade prima della conferma,
                 * Firebase lo rimanda da solo, e le regole rifiutano il doppione di un
                 * messaggio gia' arrivato. Com'e' andata lo dice la cassetta, che puo'
                 * arrivare dopo il «no»: si aspetta un momento, poi la si guarda.
                 */
                if (chiusa) return;
                fra(RIGUARDA_MS, () => {
                    if (inViaggio !== messaggio) return;
                    if (sua.n === messaggio.n) {
                        messaggio.accettato = true;
                        guardaInViaggio();
                    } else {
                        inViaggio = null;
                        // Ferma al numero di prima: il mio non c'e' mai entrato. Un altro numero e' una cassetta nuova
                        messaggio.stato = sua.n === messaggio.n - 1 ? 'perso' : 'chissa';
                        suCambio();
                    }
                    spedisci();
                });
            }
        );
    }

    const inAttesa = () => fila.length + (inViaggio ? 1 : 0);

    /** Dieci secondi da sveglio: se suona molto in ritardo il telefono dormiva, e prima si lascia arrivare la posta. */
    function aspetta(messaggio) {
        const tardi = performance.now() + ATTESA_MS * 1.2;
        fra(ATTESA_MS, () => {
            if (messaggio.stato !== 'viaggia') return;
            messaggio.vecchio = true; // da qui in poi, se esco, me lo riprendo
            if (performance.now() > tardi) {
                aspetta(messaggio);
                return;
            }
            messaggio.stato = 'fermo';
            suCambio();
        });
    }

    function manda(contenuto, testo) {
        if (chiusa || !testo || !sua || inAttesa() >= IN_ATTESA_AL_MASSIMO) return false;
        const messaggio = { mio: true, testo, stato: 'viaggia', contenuto };
        messaggi.push(messaggio);
        fila.push(messaggio);
        aspetta(messaggio);
        suCambio();
        spedisci();
        return true;
    }

    /* -------------------------------------------------------------------- */

    const smetti = [
        posta.ascoltaMia(dallaMia, () => {
            if (chiusa) return;
            mia = null;
            ricevo = false;
            aperture = APERTURE_MASSIME;
            suCambio();
        }),
        posta.ascoltaSua(dallaSua, () => dallaSua(null))
    ];

    return {
        messaggi,

        /** Vero quando si puo' scrivere: lui riceve, e la sua risposta puo' arrivare. */
        pronta: () => !chiusa && ricevo && Boolean(sua),

        /** Vero se lui riceveva e adesso non piu': e' uscito, o ha spento i messaggi. */
        smesso: () => cEraLaSua && !sua,

        /** Vero se ce ne sono gia' troppi in attesa: prima ne deve prendere uno. */
        piena: () => inAttesa() >= IN_ATTESA_AL_MASSIMO,

        mandaTesto(valore) {
            const testo = pulisciTesto(valore);
            return Boolean(privata) && manda({ testo }, testo);
        },

        mandaFrase: (codice) => manda({ frase: codice }, frasePronta(codice)),

        /** Si esce: niente ascolti, niente sveglie, e la propria cassetta sparisce. */
        chiudi() {
            if (chiusa) return;
            chiusa = true;
            for (const fine of smetti) fine();
            for (const sveglia of sveglie) clearTimeout(sveglia);
            sveglie.clear();
            /*
             * Un saluto appena mandato resta li': l'altro lo prende fra un
             * attimo. Uno fermo da dieci secondi no, se lo riprende chi l'ha
             * scritto: nel database non resta.
             */
            if (inViaggio && inViaggio.vecchio) posta.riprendi(inViaggio.n).catch(() => {});
            if (ricevo || inApertura) posta.chiudi().catch(() => {});
        }
    };
}

/* ------------------------------------------------------------------ */
/* Le cassette rimaste aperte                                           */
/* ------------------------------------------------------------------ */

/*
 * Chi perde la pagina di colpo (batteria, telefono che chiude il browser) non
 * toglie la sua cassetta. Il codice della partita resta segnato su questo
 * telefono, e alla prossima apertura online la si toglie.
 */
const CHIAVE_APERTE = 'zerouno_cassette';

/** I codici delle partite in cui la propria cassetta puo' essere rimasta. */
export function cassetteAperte() {
    try {
        const elenco = JSON.parse(localStorage.getItem(CHIAVE_APERTE) || '[]');
        return Array.isArray(elenco) ? elenco.filter((c) => typeof c === 'string' && /^[A-Z0-9]{4,8}$/.test(c)).slice(-10) : [];
    } catch (err) {
        return [];
    }
}

function segna(elenco) {
    try {
        if (elenco.length) localStorage.setItem(CHIAVE_APERTE, JSON.stringify(elenco));
        else localStorage.removeItem(CHIAVE_APERTE);
    } catch (err) {
        // Senza memoria locale non si segna niente: si gioca lo stesso
    }
}

export function segnaAperta(codice) {
    segna([...cassetteAperte().filter((c) => c !== codice), codice]);
}

export function segnaChiusa(codice) {
    const elenco = cassetteAperte();
    if (elenco.includes(codice)) segna(elenco.filter((c) => c !== codice));
}

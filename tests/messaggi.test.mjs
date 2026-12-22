/**
 * TEST DEI MESSAGGI FRA I DUE GIOCATORI (19.12.2026)
 *
 *   npm test
 *
 * Si prova la conversazione di src/online/messaggi.js, senza pagina e senza
 * Firebase. Il database qui e' finto, ma si comporta come quello vero: quello
 * che scrivo lo vedo subito anch'io, la risposta arriva dopo, chi ascolta
 * riceve ogni cambio, e una scrittura contro le regole torna indietro. Le
 * regole vere si provano con `npm run regole`.
 *
 * Anche il tempo e' finto: dieci secondi di attesa non durano dieci secondi.
 */

import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    creaConversazione, frasePronta, momento,
    cassetteAperte, segnaAperta, segnaChiusa,
    FRASI, FRASI_DEL_MOMENTO, FRASI_DEL_TURNO, EMOJI, offerte, soloEmoji, ATTESA_MS, PASSO_MS, IN_ATTESA_AL_MASSIMO
} from '../src/online/messaggi.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const regole = readFileSync(join(radice, 'firebase/firestore.rules'), 'utf8');

/* ------------------------------------------------------------------ */
/* Il tempo finto                                                       */
/* ------------------------------------------------------------------ */

let ora = 0;
let sveglie = [];
let contatore = 0;

globalThis.setTimeout = (fn, ms = 0) => {
    const sveglia = { quando: ora + Math.max(0, ms), ordine: contatore++, fn };
    sveglie.push(sveglia);
    return sveglia;
};
globalThis.clearTimeout = (sveglia) => { sveglie = sveglie.filter((s) => s !== sveglia); };
Object.defineProperty(performance, 'now', { value: () => ora, configurable: true });

/** Lascia finire le promesse gia' partite. */
const respira = () => new Promise((fatto) => setImmediate(fatto));

/** Passano tot millesimi: le sveglie suonano in ordine, una alla volta. */
async function passano(ms) {
    const fine = ora + ms;
    await respira();
    for (;;) {
        const prossima = sveglie.filter((s) => s.quando <= fine).sort((a, b) => a.quando - b.quando || a.ordine - b.ordine)[0];
        if (!prossima) break;
        sveglie = sveglie.filter((s) => s !== prossima);
        ora = Math.max(ora, prossima.quando);
        prossima.fn();
        await respira();
    }
    ora = fine;
}

beforeEach(() => { sveglie = []; });

/* ------------------------------------------------------------------ */
/* Il database finto                                                    */
/* ------------------------------------------------------------------ */

const RETE_MS = 20;
const copia = (d) => (d ? { ...d } : null);
const uguali = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const vuota = (d) => Object.keys(d).every((c) => ['da', 'privata', 'n'].includes(c));

/** Le stesse decisioni delle regole vere, per le cassette di un tavolo in due. */
function permesso(chi, di, prima, dopo) {
    if (!dopo) return chi === di;
    if (!prima) return chi === di && vuota(dopo) && dopo.n === 0;
    if (dopo.da !== prima.da || dopo.privata !== prima.privata) return false;
    if (vuota(dopo)) return (chi === di || chi === prima.da) && dopo.n === prima.n;
    return chi === prima.da && vuota(prima) && dopo.n === prima.n + 1 && dopo.testo === undefined;
}

/**
 * Un tavolo con due posti. `database` e' quello che c'e' scritto davvero;
 * `siede()` da' a un giocatore la sua posta, come la fa online/firestore.js.
 */
function tavolo({ privata = true, permette = permesso, ascoltoVietato = false } = {}) {
    const database = new Map();
    const giocatori = new Set();
    const scritture = [];

    function siede(io, lui, { ritardoEco = 0 } = {}) {
        const saputo = new Map();       // quello che il database gli ha detto
        const volo = [];                // quello che ha scritto e non e' confermato
        const ascolti = new Set();
        /* `cade`: la prossima scrittura arriva, la conferma no. `sordo`: le notizie dell'altro aspettano `torna()` */
        const g = { inLinea: true, inAttesa: [], cade: false, sordo: false, daSapere: new Set(), saputo, aggiorna };

        const vista = (di) => {
            const mie = volo.filter((v) => v.di === di);
            return mie.length ? mie.at(-1).dopo : saputo.get(di) ?? null;
        };
        function aggiorna(di, ritardo = 0) {
            for (const a of ascolti) {
                if (a.di !== di || !a.partito) continue;
                const adesso = copia(vista(di));
                if (uguali(adesso, a.ultimo)) continue;
                a.ultimo = adesso;
                // Come Firestore: i cambi arrivano sempre nell'ordine in cui sono successi
                a.quando = Math.max(a.quando, ora + ritardo);
                setTimeout(() => { if (ascolti.has(a)) a.fn(copia(adesso)); }, a.quando - ora);
            }
        }
        const ascolta = (di) => (fn, guasto) => {
            const a = { di, fn, partito: false, quando: 0 };
            ascolti.add(a);
            setTimeout(() => {
                if (!ascolti.has(a)) return;
                if (ascoltoVietato) { ascolti.delete(a); guasto(new Error('permission-denied')); return; }
                saputo.set(di, copia(database.get(di)));
                a.partito = true;
                a.ultimo = copia(vista(di));
                fn(copia(a.ultimo));
            }, RETE_MS);
            return () => ascolti.delete(a);
        };
        const scrivi = (di, dopo) => new Promise((riuscita, rifiutata) => {
            const mia = { di, dopo };
            volo.push(mia);
            aggiorna(di, ritardoEco);
            const parte = () => setTimeout(() => {
                const passa = permette(io, di, database.get(di) ?? null, dopo);
                scritture.push({ chi: io, di, dopo: copia(dopo), passa });
                if (passa) {
                    if (dopo) database.set(di, copia(dopo)); else database.delete(di);
                    for (const altro of giocatori) {
                        if (altro === g) continue;
                        if (altro.sordo) altro.daSapere.add(di);
                        else setTimeout(() => { altro.saputo.set(di, copia(dopo)); altro.aggiorna(di); }, RETE_MS);
                    }
                }
                // La rete cade qui. Firebase non sa com'e' andata, e quando torna rimanda la stessa scrittura
                if (g.cade) { Object.assign(g, { cade: false, inLinea: false, sordo: true }); g.inAttesa.push(parte); return; }
                setTimeout(() => {
                    volo.splice(volo.indexOf(mia), 1);
                    if (passa) { saputo.set(di, copia(dopo)); riuscita(); } else rifiutata(new Error('permission-denied'));
                    aggiorna(di);
                }, RETE_MS);
            }, RETE_MS);
            if (g.inLinea) parte(); else g.inAttesa.push(parte);
        });

        giocatori.add(g);
        g.torna = () => {
            Object.assign(g, { inLinea: true, sordo: false });
            for (const parte of g.inAttesa.splice(0)) parte();
            // Le notizie viaggiano per conto loro, e possono arrivare dopo la risposta. Dicono com'e' adesso, non cos'e' successo
            for (const di of g.daSapere) setTimeout(() => { saputo.set(di, copia(database.get(di))); aggiorna(di); }, 1000);
            g.daSapere.clear();
        };
        g.posta = {
            ascoltaMia: ascolta(io),
            ascoltaSua: ascolta(lui),
            apri: () => scrivi(io, { da: lui, privata, n: 0 }),
            prendi: (n) => scrivi(io, { da: lui, privata, n }),
            metti: (n, messaggio) => scrivi(lui, { da: io, privata, n, ...messaggio }),
            riprendi: (n) => scrivi(lui, { da: io, privata, n }),
            chiudi: () => scrivi(io, null)
        };
        return g;
    }
    return { database, scritture, siede, privata };
}

/** Uno che gioca col gioco vero: la conversazione, e quello che gli e' comparso. */
function gioca(t, io, lui, opzioni) {
    const g = t.siede(io, lui, opzioni);
    const p = { ...g, g, arrivati: [], quando: [], cambi: 0 };
    p.conversazione = creaConversazione({
        posta: g.posta,
        suCambio: () => { p.cambi++; },
        suArrivo: (testo) => { p.arrivati.push(testo); p.quando.push(ora); }
    });
    p.miei = () => p.conversazione.messaggi.filter((m) => m.mio).map((m) => `${m.testo}: ${m.stato}`);
    return p;
}

async function aTavola(opzioni = {}) {
    const t = tavolo(opzioni);
    const anna = gioca(t, 'anna', 'luca', opzioni.anna);
    const luca = gioca(t, 'luca', 'anna', opzioni.luca);
    await passano(300);
    return { t, anna, luca };
}

/* ------------------------------------------------------------------ */
/* Le parole                                                            */
/* ------------------------------------------------------------------ */

test('messaggi: viaggia il codice della frase, e solo i codici conosciuti si leggono', () => {
    assert.equal(frasePronta('ciao'), FRASI.ciao);
    // «constructor» esiste in ogni oggetto: non e' una frase
    for (const no of ['boh', 'constructor', 'toString', '__proto__', '', null, undefined, 3, ['ciao'], {}]) {
        assert.equal(frasePronta(no), '', String(no));
    }
    assert.ok(Object.isFrozen(FRASI));
});

test('messaggi: ogni momento della partita ha le sue frasi, poche, e nessuna resta fuori', () => {
    assert.deepEqual([momento(1, false), momento(3, false), momento(4, false), momento(60, false)], ['inizio', 'inizio', 'partita', 'partita']);
    assert.deepEqual([momento(2, true), momento(40, true)], ['fine', 'fine'], 'anche una partita finita in due mosse finisce coi saluti');
    for (const [quando, codici] of Object.entries(FRASI_DEL_MOMENTO)) {
        assert.equal(codici.length, 3, `${quando}: troppi bottoni, o troppo pochi`);
        for (const codice of codici) assert.ok(frasePronta(codice), codice);
        assert.ok(codici.includes('grazie'), `${quando}: a un «Bella mossa!» non si puo' rispondere`);
    }
    assert.deepEqual([...new Set([FRASI_DEL_MOMENTO, FRASI_DEL_TURNO].flatMap((quali) => Object.values(quali).flat())), ...Object.keys(EMOJI)].sort(), Object.keys(FRASI).sort(), 'una frase che non si puo\' mandare');
    // I codici pubblicati restano: chi ha il gioco di prima li manda ancora
    for (const codice of ['ciao', 'buonapartita', 'bellamossa', 'cipenso', 'tornosubito', 'bengiocato', 'allaprossima', 'grazie']) assert.ok(frasePronta(codice), codice);
});

test('messaggi: le frasi chieste dal titolare ci sono, e quelle del turno seguono chi deve muovere', () => {
    // Il titolare, 22.12.2026: «sei ancora li, cosa aspetti, sono fregato», e poi «fai la mossa, anche dei emoji»
    for (const chiesta of ['Sei ancora lì?', 'Cosa aspetti?', 'Sono fregato!', 'Fai la mossa!']) assert.ok(Object.values(FRASI).some((frase) => frase.startsWith(chiesta)), chiesta);
    assert.equal(FRASI.cosaaspetti, 'Cosa aspetti? 😄', 'senza la faccina suona come un rimprovero');
    const emoji = Object.keys(EMOJI);
    assert.deepEqual(offerte(1, false, true), [emoji, FRASI_DEL_MOMENTO.inizio, FRASI_DEL_TURNO.mio]);
    assert.deepEqual(offerte(9, false, false), [emoji, FRASI_DEL_MOMENTO.partita, FRASI_DEL_TURNO.suo]);
    assert.deepEqual([offerte(9, true, true), offerte(9, true, false)], [[emoji, FRASI_DEL_MOMENTO.fine, []], [emoji, FRASI_DEL_MOMENTO.fine, []]], 'finita la partita non tocca piu\' a nessuno');
    for (const codice of FRASI_DEL_TURNO.suo) assert.ok(!FRASI_DEL_TURNO.mio.includes(codice), codice);
});

test('messaggi: gli emoji sono emoji, hanno un nome, e nessuno prende in giro chi perde', () => {
    for (const [codice, nome] of Object.entries(EMOJI)) {
        assert.match(FRASI[codice], /^\p{Extended_Pictographic}$/u, codice);
        assert.ok(nome.length > 3, codice);
        assert.ok(soloEmoji(FRASI[codice]));
    }
    assert.deepEqual([soloEmoji('Ciao!'), soloEmoji('')], [false, false]);
    for (const no of ['😂', '🤣', '😭', '🖕', '💩', '🤡']) assert.ok(!Object.values(FRASI).includes(no), no);
});

test('messaggi: le regole del database conoscono i nostri codici, e nessun testo', () => {
    const codici = new RegExp(regole.match(/get\('frase', ''\)\.matches\('([^']+)'\)/)[1]);
    for (const codice of Object.keys(FRASI)) assert.match(codice, codici);
    const senzaCommenti = regole.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    const cassette = senzaCommenti.slice(senzaCommenti.indexOf('match /messaggi/{chi}'));
    assert.ok(cassette.length > 200);
    assert.doesNotMatch(cassette, /'testo'/, 'un testo libero passa ancora');
    // E nella pagina non c'e' piu' dove scriverlo
    const pannello = readFileSync(join(radice, 'index.html'), 'utf8').match(/<section id="messaggi"[\s\S]*?<\/section>/)[0];
    assert.doesNotMatch(pannello, /<(input|textarea|form)|contenteditable/);
});

/* ------------------------------------------------------------------ */
/* Due persone che si scrivono                                          */
/* ------------------------------------------------------------------ */

test('messaggi: due amici si scrivono, e nel database non resta niente', async () => {
    const { t, anna, luca } = await aTavola();
    assert.ok(anna.conversazione.pronta() && luca.conversazione.pronta());

    assert.equal(anna.conversazione.manda('ciao'), true);
    assert.deepEqual(anna.miei(), [`${FRASI.ciao}: viaggia`]);
    await passano(500);
    assert.deepEqual(luca.arrivati, [FRASI.ciao]);
    assert.deepEqual(anna.miei(), [`${FRASI.ciao}: arrivato`]);

    luca.conversazione.manda('bellamossa');
    await passano(500);
    assert.deepEqual(anna.arrivati, [FRASI.bellamossa]);
    await passano(ATTESA_MS);
    assert.deepEqual(anna.miei(), [`${FRASI.ciao}: arrivato`], 'dopo dieci secondi un messaggio arrivato resta arrivato');

    assert.deepEqual(luca.conversazione.messaggi.map((m) => [m.mio, m.testo]), [[false, FRASI.ciao], [true, FRASI.bellamossa]]);
    assert.deepEqual([...t.database.values()].filter((c) => !vuota(c)), [], 'un messaggio letto e\' rimasto nel database');
    assert.ok(t.scritture.every((s) => s.passa), 'il gioco ha scritto qualcosa che le regole rifiutano');
});

test('messaggi: uno dietro l\'altro arrivano tutti, in ordine, uno al secondo', async () => {
    const { t, anna, luca } = await aTavola();
    const codici = ['ciao', 'buonapartita', 'bellamossa', 'cipenso'];
    const detti = codici.map(frasePronta);
    assert.equal(detti.length, IN_ATTESA_AL_MASSIMO);
    for (const c of codici) assert.equal(anna.conversazione.manda(c), true);

    // Il quinto no: prima ne deve prendere uno
    assert.equal(anna.conversazione.piena(), true);
    assert.equal(anna.conversazione.manda('grazie'), false);
    assert.equal(anna.conversazione.messaggi.length, 4);

    assert.equal(PASSO_MS, 1000, 'e\' il freno contro chi manda messaggi a raffica');
    await passano(4 * PASSO_MS + 500);
    assert.deepEqual(luca.arrivati, detti);
    for (let i = 1; i < 4; i++) assert.ok(luca.quando[i] - luca.quando[i - 1] >= PASSO_MS, 'troppo in fretta');
    assert.deepEqual(anna.miei(), detti.map((d) => `${d}: arrivato`));
    assert.equal(anna.conversazione.piena(), false);
    assert.equal(anna.conversazione.manda('grazie'), true);
    assert.ok(t.scritture.every((s) => s.passa));
});

test('messaggi: tutti e due scrivono nello stesso istante, e nessuno perde niente', async () => {
    const { anna, luca } = await aTavola();
    anna.conversazione.manda('ciao');
    luca.conversazione.manda('grazie');
    await passano(500);
    assert.deepEqual(luca.arrivati, [FRASI.ciao]);
    assert.deepEqual(anna.arrivati, [FRASI.grazie]);
    assert.deepEqual([...anna.miei(), ...luca.miei()], [`${FRASI.ciao}: arrivato`, `${FRASI.grazie}: arrivato`]);
});

test('messaggi: solo frasi pronte, anche fra amici e anche se l\'altro ha truccato il gioco', async () => {
    for (const privata of [true, false]) {
        const t = tavolo({ privata, permette: () => true }); // regole spente: resta la difesa del gioco
        const anna = gioca(t, 'anna', 'luca');
        const truccato = t.siede('luca', 'anna');
        truccato.posta.ascoltaMia(() => {}, () => {});
        truccato.posta.apri();
        await passano(300);

        let n = 0;
        for (const no of [{ frase: 'dammiiltuonumero' }, { frase: 'constructor' }, { frase: 5 }, { frase: null }, { frase: 'boh', testo: 'dammi il tuo numero' }]) {
            truccato.posta.metti(++n, no);
            await passano(1500);
            assert.deepEqual(anna.arrivati, [], JSON.stringify(no));
            assert.ok(vuota(t.database.get('anna')), 'un messaggio che non si mostra si toglie lo stesso, o non ne entrano altri');
        }
        truccato.posta.metti(++n, { frase: 'grazie' });
        await passano(1500);
        assert.deepEqual(anna.arrivati, [FRASI.grazie], 'dopo un messaggio scartato la cassetta e\' rimasta piena');
        // Con le regole di prima un amico puo' ancora mandare parole sue: non si vedono
        truccato.posta.metti(++n, { testo: 'dammi il tuo numero' });
        await passano(1500);
        assert.deepEqual([anna.arrivati, anna.conversazione.messaggi.length], [[FRASI.grazie], 1]);
    }
});

test('messaggi: una frase sconosciuta non parte', async () => {
    const { t, anna } = await aTavola();
    const prima = t.scritture.length;
    for (const no of ['', 'Ciao!', 'boh', 'constructor', null, undefined, { frase: 'ciao' }]) assert.equal(anna.conversazione.manda(no), false, String(no));
    await passano(500);
    assert.equal(t.scritture.length, prima);
    assert.deepEqual(anna.conversazione.messaggi, []);
});

/* ------------------------------------------------------------------ */
/* Quando l'altro non riceve                                            */
/* ------------------------------------------------------------------ */

test('messaggi: un amico con la versione di prima non ha la cassetta, e non gli si scrive a vuoto', async () => {
    const t = tavolo();
    const anna = gioca(t, 'anna', 'luca');
    await passano(1000);
    assert.equal(anna.conversazione.pronta(), false);
    assert.equal(anna.conversazione.smesso(), false, 'non ha smesso: non ha mai ricevuto');
    assert.equal(anna.conversazione.manda('cipenso'), false);
});

test('messaggi: se non lo prende entro dieci secondi lo si dice, e se poi arriva lo si corregge', async () => {
    const { anna, luca } = await aTavola();
    luca.g.inLinea = false; // telefono in galleria: riceve, ma non riesce a dire «preso»
    anna.conversazione.manda('cipenso');
    await passano(ATTESA_MS - 100);
    assert.deepEqual(anna.miei(), [`${FRASI.cipenso}: viaggia`]);
    await passano(200);
    assert.deepEqual(anna.miei(), [`${FRASI.cipenso}: fermo`]);

    const cambi = anna.cambi;
    luca.g.torna();
    await passano(500);
    assert.deepEqual(anna.miei(), [`${FRASI.cipenso}: arrivato`]);
    assert.ok(anna.cambi > cambi, 'nessuno ha ridisegnato');
});

test('messaggi: senza rete il mio aspetta, e parte da solo quando torna', async () => {
    const { anna, luca } = await aTavola();
    anna.g.inLinea = false;
    anna.conversazione.manda('tornosubito');
    await passano(ATTESA_MS + 100);
    assert.deepEqual(anna.miei(), [`${FRASI.tornosubito}: fermo`]);
    anna.g.torna();
    await passano(500);
    assert.deepEqual(luca.arrivati, [FRASI.tornosubito]);
    assert.deepEqual(anna.miei(), [`${FRASI.tornosubito}: arrivato`]);
});

test('messaggi: chi esce non riceve piu\', e quello che non ha preso risulta non arrivato', async () => {
    const { t, anna, luca } = await aTavola();
    luca.g.inLinea = false;
    for (const c of ['ciao', 'buonapartita']) anna.conversazione.manda(c);
    await passano(300);
    // Luca chiude tutto da un altro posto: la sua cassetta sparisce
    t.database.delete('luca');
    anna.g.saputo.set('luca', null);
    anna.g.aggiorna('luca');
    await passano(300);

    // Il primo era nella sua cassetta: puo' averlo letto o no. Il secondo non e' mai partito
    assert.deepEqual(anna.miei(), [`${FRASI.ciao}: chissa`, `${FRASI.buonapartita}: perso`]);
    assert.equal(anna.conversazione.pronta(), false);
    assert.equal(anna.conversazione.smesso(), true);
    assert.equal(anna.conversazione.manda('grazie'), false);
    // Se Luca torna, quello che si e' detto «Non inviato» non parte di nascosto
    const dinuovo = gioca(t, 'luca', 'anna');
    await passano(3000);
    assert.deepEqual(dinuovo.arrivati, []);
});

test('messaggi: se l\'altro ricarica la pagina si continua', async () => {
    const { t, anna, luca } = await aTavola();
    anna.conversazione.manda('ciao');
    await passano(500);
    luca.conversazione.chiudi();
    await passano(500);
    assert.equal(anna.conversazione.smesso(), true);

    const dinuovo = gioca(t, 'luca', 'anna');
    await passano(500);
    assert.equal(anna.conversazione.smesso(), false);
    assert.ok(anna.conversazione.pronta());
    anna.conversazione.manda('grazie');
    await passano(500);
    assert.deepEqual(dinuovo.arrivati, [FRASI.grazie]);
    assert.deepEqual(anna.miei(), [`${FRASI.ciao}: arrivato`, `${FRASI.grazie}: arrivato`]);
});

test('messaggi: quando non si puo\' sapere se l\'ha letto, non si dice ne\' si\' ne\' no', async () => {
    // Anna perde la rete prima della conferma. Luca legge, poi esce o ricarica la pagina
    for (const ricarica of [false, true]) {
        const { t, anna, luca } = await aTavola();
        anna.conversazione.manda('ciao');
        await passano(1500);
        anna.g.cade = true;
        anna.conversazione.manda('tornosubito');
        await passano(1500);
        assert.deepEqual(luca.arrivati, [FRASI.ciao, FRASI.tornosubito]);
        luca.conversazione.chiudi();
        if (ricarica) gioca(t, 'luca', 'anna');
        await passano(500);
        anna.g.torna();
        await passano(5000);
        assert.deepEqual(anna.miei(), [`${FRASI.ciao}: arrivato`, `${FRASI.tornosubito}: chissa`], ricarica ? 'ha ricaricato' : 'e\' uscito');
    }
});

test('messaggi: la cassetta rifatta mentre il mio e\' in viaggio non lo da\' per arrivato', async () => {
    const { t, anna, luca } = await aTavola();
    anna.conversazione.manda('ciao');
    await passano(500);
    luca.g.inLinea = false;
    anna.conversazione.manda('bellamossa');
    await passano(200);
    // In un colpo solo la cassetta diventa nuova: numero zero, vuota
    const nuova = { da: 'anna', privata: true, n: 0 };
    t.database.set('luca', nuova);
    anna.g.saputo.set('luca', nuova);
    anna.g.aggiorna('luca');
    await passano(200);
    assert.deepEqual(anna.miei(), [`${FRASI.ciao}: arrivato`, `${FRASI.bellamossa}: chissa`]);
    // E il prossimo parte col numero giusto
    anna.conversazione.manda('grazie');
    await passano(200);
    assert.deepEqual(t.database.get('luca'), { da: 'anna', privata: true, n: 1, frase: 'grazie' });
});

test('messaggi: un messaggio rifiutato dal database risulta non arrivato, e la fila va avanti', async () => {
    const t = tavolo({ permette: (chi, di, prima, dopo) => permesso(chi, di, prima, dopo) && !(dopo && dopo.frase === 'bellamossa') });
    const anna = gioca(t, 'anna', 'luca');
    const luca = gioca(t, 'luca', 'anna');
    await passano(300);
    anna.conversazione.manda('bellamossa');
    anna.conversazione.manda('grazie');
    await passano(4500);
    assert.deepEqual(anna.miei(), [`${FRASI.bellamossa}: perso`, `${FRASI.grazie}: arrivato`]);
    assert.deepEqual(luca.arrivati, [FRASI.grazie]);
});

test('messaggi: se la rete cade prima della conferma, un messaggio gia\' letto non si dice «Non inviato»', async () => {
    // Dal Wi-Fi alla rete del telefono: Firebase rimanda la scrittura, e le regole rifiutano il doppione
    const { t, anna, luca } = await aTavola();
    anna.g.cade = true;
    anna.conversazione.manda('tornosubito');
    anna.conversazione.manda('cipenso');
    await passano(2000);
    assert.deepEqual(luca.arrivati, [FRASI.tornosubito]);
    anna.g.torna();
    await passano(6000);
    assert.equal(t.scritture.filter((s) => !s.passa).length, 1, 'il doppione non c\'e\' stato: la prova non guarda niente');
    assert.deepEqual(anna.miei(), [`${FRASI.tornosubito}: arrivato`, `${FRASI.cipenso}: arrivato`]);
    assert.deepEqual(luca.arrivati, [FRASI.tornosubito, FRASI.cipenso]);
});

test('messaggi: al risveglio del telefono non si dice «Non ancora arrivato» di un messaggio gia\' letto', async () => {
    const { anna, luca } = await aTavola();
    const visti = new Set();
    const guarda = async (ms) => { for (let i = 0; i < ms; i += 100) { await passano(100); visti.add(anna.miei().at(-1)); } };
    anna.g.sordo = true;
    anna.conversazione.manda('tornosubito');
    await guarda(3000);
    assert.deepEqual(luca.arrivati, [FRASI.tornosubito]);
    ora += 60_000; // il telefono dorme: le sveglie suonano al risveglio, prima che torni la rete
    await guarda(1000);
    anna.g.torna();
    await guarda(3000);
    assert.deepEqual([...visti], [`${FRASI.tornosubito}: viaggia`, `${FRASI.tornosubito}: arrivato`]);

    // Se da sveglio passano altri dieci secondi e non si sa niente, lo si dice
    anna.g.sordo = true;
    anna.conversazione.manda('cipenso');
    await guarda(3000);
    ora += 60_000;
    await guarda(ATTESA_MS - 200);
    assert.equal(anna.miei().at(-1), `${FRASI.cipenso}: viaggia`);
    await guarda(400);
    assert.equal(anna.miei().at(-1), `${FRASI.cipenso}: fermo`);
});

/* ------------------------------------------------------------------ */
/* Le regole non ci sono, o i messaggi sono spenti per tutti            */
/* ------------------------------------------------------------------ */

test('messaggi: se il database non li permette ancora, si gioca e basta', async () => {
    const t = tavolo({ ascoltoVietato: true });
    const anna = gioca(t, 'anna', 'luca');
    await passano(5000);
    assert.equal(anna.conversazione.pronta(), false);
    assert.equal(anna.conversazione.smesso(), false);
    anna.conversazione.chiudi();
    await passano(500);
    assert.deepEqual(t.scritture, [], 'ha scritto lo stesso');
});

test('messaggi: se non si puo\' aprire la cassetta non si insiste', async () => {
    const t = tavolo({ permette: () => false });
    const anna = gioca(t, 'anna', 'luca');
    await passano(60_000);
    assert.equal(anna.conversazione.pronta(), false);
    assert.equal(t.scritture.length, 1);
});

test('messaggi: se un\'altra scheda toglie la mia cassetta la riapro, ma non all\'infinito', async () => {
    const { t, anna, luca } = await aTavola();
    let riaperta = 0;
    for (let i = 0; i < 6; i++) {
        t.database.delete('anna');
        for (const g of [anna.g, luca.g]) { g.saputo.set('anna', null); g.aggiorna('anna'); }
        await passano(500);
        if (t.database.has('anna')) riaperta++;
    }
    assert.equal(riaperta, 2); // tre aperture in tutto, contando la prima
    assert.equal(anna.conversazione.pronta(), false);
    assert.equal(luca.conversazione.smesso(), true);
});

test('messaggi: chi si siede per secondo vede subito che si puo\' scrivere', async () => {
    const t = tavolo();
    t.database.set('luca', { da: 'anna', privata: true, n: 0 }); // Luca era gia' al tavolo
    let siVede = false;
    const c = creaConversazione({ posta: t.siede('anna', 'luca').posta, suCambio: () => { siVede = c.pronta(); } });
    await passano(500);
    assert.equal(siVede, true, 'si puo\' scrivere, e il bottone non compare');
});

test('messaggi: rifatta la mia cassetta, il primo messaggio nuovo arriva', async () => {
    const { t, anna, luca } = await aTavola();
    luca.conversazione.manda('ciao');
    await passano(1500);
    // Il gioco aperto in un'altra scheda la toglie: rinasce, e il conto riparte da zero
    t.database.delete('anna');
    for (const { g } of [anna, luca]) { g.saputo.set('anna', null); g.aggiorna('anna'); }
    await passano(500);
    luca.conversazione.manda('grazie');
    await passano(1500);
    assert.deepEqual(anna.arrivati, [FRASI.ciao, FRASI.grazie]);
});

test('frasi pronte: si leggono anche nei browser di qualche anno fa', () => {
    // Object.hasOwn manca negli iPhone con iOS 15.0-15.3 e in Chrome fino al 92: li' la partita restava in attesa
    const { hasOwn } = Object;
    delete Object.hasOwn;
    try {
        assert.deepEqual(['ciao', 'toString', 'altro', 7].map(frasePronta), [FRASI.ciao, '', '', '']);
    } finally {
        Object.defineProperty(Object, 'hasOwn', { value: hasOwn, writable: true, configurable: true });
    }
});

/* ------------------------------------------------------------------ */
/* Ricominciare, e gli ordini strani                                    */
/* ------------------------------------------------------------------ */

test('messaggi: chi rientra trova la sua cassetta, prende quello che aspettava e continua', async () => {
    const t = tavolo();
    t.database.set('anna', { da: 'luca', privata: true, n: 7, frase: 'cipenso' });
    const anna = gioca(t, 'anna', 'luca');
    const luca = gioca(t, 'luca', 'anna');
    await passano(500);
    assert.deepEqual(anna.arrivati, [FRASI.cipenso]);
    luca.conversazione.manda('ciao');
    await passano(1500);
    assert.deepEqual(anna.arrivati, [FRASI.cipenso, FRASI.ciao]);
    assert.equal(t.database.get('anna').n, 8);
    assert.ok(t.scritture.every((s) => s.passa));
});

test('messaggi: ricaricata la pagina mentre il mio aspetta ancora, quello dopo fa la fila', async () => {
    const t = tavolo();
    // Il telefono di Luca dorme: il messaggio di prima e' ancora nella sua cassetta
    t.database.set('luca', { da: 'anna', privata: true, n: 3, frase: 'ciao' });
    const anna = gioca(t, 'anna', 'luca');
    await passano(300);
    anna.conversazione.manda('grazie');
    await passano(5000);
    assert.deepEqual([t.database.get('luca').frase, anna.miei()], ['ciao', [`${FRASI.grazie}: viaggia`]]);
    const luca = gioca(t, 'luca', 'anna');
    await passano(2500);
    assert.deepEqual(luca.arrivati, [FRASI.ciao, FRASI.grazie]);
    assert.deepEqual(anna.miei(), [`${FRASI.grazie}: arrivato`]);
    assert.ok(t.scritture.every((s) => s.passa), 'ha provato a scrivere sopra una cassetta piena');
});

test('messaggi: lo stesso messaggio non compare due volte', async () => {
    const { t, anna, luca } = await aTavola();
    anna.conversazione.manda('bellamossa');
    await passano(500);
    // Torna la rete, e il database ripete quello di prima
    luca.g.saputo.set('luca', { da: 'anna', privata: true, n: 1, frase: 'bellamossa' });
    luca.g.aggiorna('luca');
    await passano(3000);
    assert.deepEqual(luca.arrivati, [FRASI.bellamossa]);
    assert.ok(t.scritture.every((s) => s.passa));
});

test('messaggi: in una scheda nascosta la conferma arriva prima, e il messaggio non risulta perso', async () => {
    // Il browser rallenta le sveglie delle schede nascoste: chi ha scritto vede
    // il suo messaggio nella cassetta un secondo dopo la risposta del database
    const { anna, luca } = await aTavola({ anna: { ritardoEco: 1000 } });
    anna.conversazione.manda('cipenso');
    await passano(500);
    assert.deepEqual(anna.miei(), [`${FRASI.cipenso}: viaggia`]);
    await passano(2000);
    assert.deepEqual(anna.miei(), [`${FRASI.cipenso}: arrivato`]);
    assert.deepEqual(luca.arrivati, [FRASI.cipenso]);
});

/* ------------------------------------------------------------------ */
/* Uscire                                                               */
/* ------------------------------------------------------------------ */

test('messaggi: chi esce toglie la sua cassetta, e dopo non succede piu\' niente', async () => {
    const { t, anna, luca } = await aTavola();
    anna.conversazione.manda('allaprossima');
    anna.conversazione.chiudi();
    anna.conversazione.chiudi();
    const { cambi } = anna;
    await passano(ATTESA_MS * 2);

    assert.deepEqual(luca.arrivati, [FRASI.allaprossima], 'il saluto e\' andato perso');
    assert.equal(t.scritture.filter((s) => s.chi === 'anna' && s.di === 'luca').length, 1, 'il saluto appena mandato non si toglie dalla cassetta');
    assert.equal(t.database.has('anna'), false);
    assert.equal(anna.cambi, cambi, 'ha ridisegnato dopo l\'uscita');
    assert.equal(anna.conversazione.pronta(), false);
    assert.equal(anna.conversazione.manda('grazie'), false);
    assert.equal(luca.conversazione.smesso(), true);
    luca.conversazione.chiudi();
    await passano(500);
    assert.equal(t.database.size, 0, 'e\' rimasta una cassetta');
    assert.equal(sveglie.length, 0, 'e\' rimasta una sveglia');
});

test('messaggi: chi esce si riprende il messaggio che l\'altro non ha mai preso', async () => {
    const t = tavolo();
    const anna = gioca(t, 'anna', 'luca');
    // Luca ha la cassetta, ma il suo telefono si e' spento
    t.siede('luca', 'anna').posta.apri();
    await passano(300);
    anna.conversazione.manda('tornosubito');
    await passano(ATTESA_MS + 100);
    assert.equal(t.database.get('luca').frase, 'tornosubito');
    anna.conversazione.chiudi();
    await passano(500);
    assert.deepEqual(t.database.get('luca'), { da: 'anna', privata: true, n: 1 });
    assert.ok(t.scritture.every((s) => s.passa));
});

test('messaggi: chi esce appena ripreso in mano il telefono si riprende lo stesso il messaggio mai preso', async () => {
    const t = tavolo();
    const anna = gioca(t, 'anna', 'luca');
    t.siede('luca', 'anna').posta.apri();
    await passano(300);
    anna.conversazione.manda('tornosubito');
    await passano(3000);
    ora += 60_000; // il telefono di Anna dorme
    await passano(2000);
    anna.conversazione.chiudi();
    await passano(500);
    assert.deepEqual(t.database.get('luca'), { da: 'anna', privata: true, n: 1 }, 'le parole sono rimaste nel database');
});

test('messaggi: chi esce mentre la cassetta si sta aprendo la toglie lo stesso', async () => {
    const t = tavolo();
    const anna = gioca(t, 'anna', 'luca');
    await passano(RETE_MS + 1); // ha chiesto, non ha ancora la risposta
    anna.conversazione.chiudi();
    await passano(500);
    assert.equal(t.scritture.length, 2);
    assert.equal(t.database.size, 0);
});

/* ------------------------------------------------------------------ */
/* Le cassette rimaste aperte                                           */
/* ------------------------------------------------------------------ */

test('messaggi: il telefono ricorda dove ha lasciato una cassetta, e se la dimentica si gioca lo stesso', () => {
    const memoria = new Map();
    globalThis.localStorage = {
        getItem: (k) => memoria.get(k) ?? null,
        setItem: (k, v) => { memoria.set(k, String(v)); },
        removeItem: (k) => { memoria.delete(k); }
    };
    assert.deepEqual(cassetteAperte(), []);
    segnaAperta('ZUAAAA');
    segnaAperta('ZUBBBB');
    segnaAperta('ZUAAAA');
    assert.deepEqual(cassetteAperte(), ['ZUBBBB', 'ZUAAAA']);
    segnaChiusa('ZUCCCC');
    segnaChiusa('ZUBBBB');
    assert.deepEqual(cassetteAperte(), ['ZUAAAA']);
    segnaChiusa('ZUAAAA');
    assert.equal(memoria.size, 0, 'resta una riga vuota nel telefono');

    for (let i = 10; i < 40; i++) segnaAperta(`ZU${i}`);
    assert.equal(cassetteAperte().length, 10);
    assert.equal(cassetteAperte().at(-1), 'ZU39');

    // Una memoria rovinata non ferma il gioco, e un codice strano non si usa
    for (const rotto of ['{', '"ZUAAAA"', '{"a":1}', 'null']) {
        memoria.set('zerouno_cassette', rotto);
        assert.deepEqual(cassetteAperte(), [], rotto);
    }
    memoria.set('zerouno_cassette', JSON.stringify(['../altro', 5, null, 'ZUOKAY']));
    assert.deepEqual(cassetteAperte(), ['ZUOKAY']);

    globalThis.localStorage = { getItem() { throw new Error('vietata'); }, setItem() { throw new Error('piena'); }, removeItem() { throw new Error('vietata'); } };
    assert.doesNotThrow(() => { segnaAperta('ZUAAAA'); segnaChiusa('ZUAAAA'); });
    assert.deepEqual(cassetteAperte(), []);
    delete globalThis.localStorage;
});

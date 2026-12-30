/**
 * TEST DELLE LINGUE (richiesta del titolare, 30 dicembre 2026: «mettiamo
 * anche la lingua en, fr, de, sp»)
 *
 *     node --test tests/lingue.test.mjs
 *
 * Il gioco e' scritto in italiano, e src/lingue/ lo traduce. Qui si controlla
 * che nelle altre lingue non resti niente in italiano: chi aggiunge o cambia
 * una frase, e dimentica le traduzioni, lo scopre qui e non da chi gioca.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { testiDellaPagina } from './aiuti/testi-pagina.mjs';
import { testiDelCodice } from './aiuti/testi-codice.mjs';
import { traduci, allenatoreIn, lingua, nomeMostrato, usaLingua } from '../src/lingue/lingua.js';
import { TESTI, consiglioDellaPosizione } from '../src/game/allenatore.js';
import { MOTIVI, titoloEsito, titoloNeutro, vincitoreDaTitolo } from '../src/game/esito.js';
import { FRASI, EMOJI, frasePronta } from '../src/online/messaggi.js';
import { inviteMessage, telegramLink, whatsappLink } from '../src/online/invite.js';
import { SPONSOR } from '../src/data/cartello.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');
const pagina = leggi('index.html');

const LINGUE = ['en', 'fr', 'de', 'es'];
const DIZIONARI = {};
for (const l of LINGUE) DIZIONARI[l] = (await import(`../src/lingue/${l}.js`)).default;

/** Prova una cosa in ogni lingua, e alla fine torna all'italiano. */
function inOgniLingua(prova) {
    try {
        for (const l of LINGUE) {
            usaLingua(l, DIZIONARI[l]);
            prova(l, DIZIONARI[l]);
        }
    } finally {
        usaLingua('it');
    }
}

/* ------------------------------------------------------------------ */
/* Non manca niente                                                     */
/* ------------------------------------------------------------------ */

/** Uguali in ogni lingua: nomi, sigle, numeri, e le lingue scritte ognuna a modo suo. */
const UGUALI = [
    'Scacchi ZeroUno', 'ZeroUno Solution', 'Italiano', 'English', 'Français', 'Deutsch', 'Español',
    'Telegram', 'SMS', 'WhatsApp', 'Instagram', 'Facebook', 'YouTube', 'TikTok', 'Wikimedia Commons', 'CC BY-SA 3.0',
    'ZU4819', 'https://scacchi.zerounosolution.com/'
];

const LICENZA = 'https://creativecommons.org/licenses/by-sa/3.0/deed.it';

/**
 * Codice le cui frasi non passano dai dizionari: le lingue stesse; il motore, che
 * non scrive sullo schermo; i titoli dei video, che su YouTube sono in italiano; lo
 * sponsor e l'allenatore, che hanno le loro traduzioni e le loro prove qui sotto.
 */
const FUORI = /^src\/(?:lingue\/|engine\/|data\/videos\.js$|data\/cartello\.js$|game\/allenatore\.js$)/;

const moduli = (cartella) => readdirSync(join(radice, cartella), { withFileTypes: true })
    .flatMap((v) => (v.isDirectory() ? moduli(`${cartella}/${v.name}`) : v.name.endsWith('.js') ? [`${cartella}/${v.name}`] : []));

/** Ogni frase italiana che si legge o si sente, e dove sta. */
const daTradurre = new Map();
{
    const segna = (testi, dove) => { for (const t of testi) if (!daTradurre.has(t)) daTradurre.set(t, dove); };
    const { testi, attributi } = testiDellaPagina(pagina);
    segna([...testi, ...attributi, LICENZA], 'index.html');
    for (const vincitore of ['w', 'b', null]) for (const gameMode of ['ai', 'local']) segna([titoloEsito({ gameMode, playerColor: 'w', vincitore })], 'src/game/esito.js');
    segna(Object.values(MOTIVI), 'src/game/esito.js');
    segna([...Object.values(FRASI), ...Object.values(EMOJI)], 'src/online/messaggi.js');
    segna(['Giocatore', 'Scacchista', 'In attesa…'], 'i nomi che da\' il gioco');
    for (const file of moduli('src').filter((f) => !FUORI.test(f))) {
        const { passate, frasi } = testiDelCodice(leggi(file));
        // Quelle composte con ${…} dentro hanno i loro pezzi, letti uno per uno
        segna([...passate, ...frasi].filter((t) => !t.includes('${')), file);
    }
    // I segni, i numeri e le emoji da sole non hanno lingua
    for (const t of daTradurre.keys()) if (UGUALI.includes(t) || !/\p{L}/u.test(t)) daTradurre.delete(t);
}

test('lingue: ogni frase del gioco c\'e\' in inglese, francese, tedesco e spagnolo', () => {
    assert.ok(daTradurre.size > 400, `trovate solo ${daTradurre.size} frasi: la prova non sta guardando niente`);
    for (const l of LINGUE) {
        const mancano = [...daTradurre].filter(([frase]) => !DIZIONARI[l].frasi[frase]).map(([frase, dove]) => `${dove}: ${frase}`);
        assert.deepEqual(mancano, [], `in src/lingue/${l}.js mancano queste frasi`);
    }
});

test('lingue: nei dizionari non restano frasi che il gioco non dice piu\'', () => {
    for (const l of LINGUE) {
        assert.deepEqual(Object.keys(DIZIONARI[l].frasi).filter((frase) => !daTradurre.has(frase)), [], `src/lingue/${l}.js`);
    }
});

/* ------------------------------------------------------------------ */
/* Le frasi stanno in piedi                                             */
/* ------------------------------------------------------------------ */

const VIRGOLETTE = { en: ['“', '”'], fr: ['«\u00A0', '\u00A0»'], de: ['«', '»'], es: ['«', '»'] };
const posti = (frase) => (frase.match(/\{\w+\}/g) || []).sort().join();

/** Le regole di scrittura che valgono per ogni frase tradotta, pagina o allenatore. */
function benScritta(l, frase, dove) {
    // Alcune frasi finiscono in un attributo o nell'HTML
    assert.doesNotMatch(frase, /["<>]|&\w+;|undefined|\s$|\S {2}/, dove);
    if (l !== 'en') assert.doesNotMatch(frase, /[“”„]/, `${dove}: le virgolette`);
    else assert.doesNotMatch(frase, /[«»„]/, `${dove}: le virgolette`);
    // In francese prima di questi segni uno spazio, e che non si spezzi
    if (l === 'fr') assert.doesNotMatch(frase.replace(/https?:/g, ''), /(?:^|[^\u00A0])[:;!?»]|«(?!\u00A0)/, `${dove}: gli spazi francesi`);
    // Il tedesco di qui: ss
    if (l === 'de') assert.doesNotMatch(frase, /ß/, dove);
    if (l === 'es') for (const [apre, chiude] of ['¡!', '¿?']) assert.equal(frase.split(apre).length, frase.split(chiude).length, `${dove}: ${apre} e ${chiude}`);
}

test('lingue: le traduzioni sono scritte come si scrive in quella lingua, coi segni al posto giusto', () => {
    for (const l of LINGUE) {
        for (const [italiano, frase] of Object.entries(DIZIONARI[l].frasi)) {
            const dove = `${l}: ${italiano}`;
            if (italiano === LICENZA) {
                assert.equal(frase, LICENZA.replace(/it$/, l));
                continue;
            }
            benScritta(l, frase, dove);
            assert.equal(posti(frase), posti(italiano), `${dove}: i segnaposto`);
            assert.equal(frase.split('|').length, italiano.split('|').length, `${dove}: la riga dritta`);
            // Uno spazio davanti serve solo dove la frase continua dopo un'altra
            if (/^\s/.test(frase)) assert.match(italiano, /^:/, dove);
        }
    }
});

test('lingue: un tasto nominato dentro una frase si chiama come il tasto', () => {
    const tasti = [...daTradurre.keys()].filter((t) => /[«"'][^«»"']+[»"']/.test(t));
    let guardati = 0;
    for (const l of LINGUE) {
        const { frasi } = DIZIONARI[l], [apre, chiude] = VIRGOLETTE[l];
        for (const italiano of tasti) {
            for (const [, nome] of italiano.matchAll(/(?:«|(?<=\s)["'])([^«»"']+)(?:»|["'](?=[\s.]))/g)) {
                const tasto = frasi[nome] || (nome === 'Nuova Partita' ? frasi['Nuova partita'] : null);
                if (!tasto) continue; // «Copia» e «Aggiungi a Home» sono parole del telefono
                guardati++;
                assert.ok(frasi[italiano].includes(`${apre}${tasto}${chiude}`), `${l}: in «${frasi[italiano]}» il tasto si chiama ${tasto}`);
            }
        }
        assert.ok(DIZIONARI[l].allenatore.riprovaDopo.includes(`${apre}${frasi.Aiutami}${chiude}`), `${l}: «Aiutami» nell'allenatore`);
    }
    assert.ok(guardati >= 8 * LINGUE.length, `guardati solo ${guardati} tasti`);
});

test('lingue: chi ascolta sente le stesse parole che si leggono sul tasto', () => {
    // La parola scritta sul tasto, e il nome che dice il lettore di schermo
    const coppie = [
        ['Menu', 'Torna al menu'], ['Condividi', 'Condividi il gioco'], ['Impostazioni', 'Impostazioni del gioco'],
        ['Schermo normale', 'Schermo normale: esci dallo schermo intero'], ['Home', 'Home: torna al menu'],
        ['Ricomincia', 'Ricomincia: nuova partita'], ['Nuova partita', 'Ricomincia: nuova partita'], ['Scacchiera', 'Guarda la scacchiera'],
        ['Sfida', 'Sfida un amico'], ['Saluta', 'Saluta l\'avversario'], ['Saluta', 'Saluta {nome}'],
        ['Iscriviti', 'Iscriviti al canale YouTube di ZeroUno Solution (si apre in una scheda nuova)']
    ];
    for (const [scritta, detta] of coppie) {
        for (const l of LINGUE) {
            const { frasi } = DIZIONARI[l];
            assert.ok(frasi[detta].toLowerCase().includes(frasi[scritta].toLowerCase()), `${l}: «${frasi[scritta]}» non c'e' in «${frasi[detta]}»`);
        }
    }
});

/* ------------------------------------------------------------------ */
/* L'allenatore                                                         */
/* ------------------------------------------------------------------ */

test('lingue: l\'allenatore ha tutte le sue frasi, con ogni pezzo al posto giusto', () => {
    // Le frasi composte, con quello che ricevono: un pezzo ('n'), una casa, un altro pezzo, un perche'
    const strade = ['sposta', 'blocca', 'prendi'];
    const prove = (voce, funzione, italiana) => {
        if (voce === 'scaccoVie') return (testi) => [[testi.vieDelRe.sposta], strade.slice(1).map((v) => testi.vieDelRe[v])].map((vie) => funzione(vie));
        if (voce === 'minaccia') return () => [funzione('F7')];
        if (voce === 'aiutoArrocco') return () => [funzione('E1', 'G1')];
        if (voce === 'aiutoMossa') return () => [...'pnbrqk'].map((tipo) => funzione(tipo, 'E2', 'E4', 'PERCHE'));
        assert.ok(italiana.length >= 1 && italiana.length <= 3, `${voce}: una frase nuova, da provare anche qui`);
        return () => [...'pnbrq'].flatMap((tipo) => [...'pnbrqk'].map((altro) => funzione(...[tipo, 'E4', altro].slice(0, italiana.length))));
    };
    const confronta = (l, mie, sue, dove, testi) => {
        assert.deepEqual(Object.keys(mie).sort(), Object.keys(sue).sort(), `${l}: ${dove}`);
        for (const [voce, italiana] of Object.entries(sue)) {
            const mia = mie[voce], qui = `${l}: ${dove}${voce}`;
            assert.equal(typeof mia, typeof italiana, qui);
            if (typeof italiana === 'string') benScritta(l, mia, qui);
            else if (typeof italiana === 'object') confronta(l, mia, italiana, `${voce}.`, testi);
            else {
                assert.equal(mia.length, italiana.length, `${qui}: riceve altre cose`);
                const dette = prove(voce, mia, italiana)(testi);
                for (const frase of dette) benScritta(l, frase, qui);
                for (const casa of ['E4', 'E2', 'F7', 'E1', 'G1', 'PERCHE']) {
                    const attesa = prove(voce, italiana, italiana)(TESTI)[0].includes(casa);
                    assert.ok(dette.every((frase) => frase.includes(casa) === attesa), `${qui}: ${casa}`);
                }
            }
        }
    };
    for (const l of LINGUE) {
        const { allenatore, frasi } = DIZIONARI[l];
        confronta(l, allenatore, TESTI, '', allenatore);
        assert.equal(allenatore.benvenuto, frasi[TESTI.benvenuto], `${l}: il benvenuto e' scritto anche nella pagina`);
        // Un consiglio che in italiano si ripete, si ripete anche qui
        assert.equal(allenatore.trucchiFinale[3], allenatore.trucchi[0], l);
    }
});

test('lingue: articoli e finali dei pezzi seguono il genere e il caso', () => {
    const { fr, de, es, en } = Object.fromEntries(LINGUE.map((l) => [l, DIZIONARI[l].allenatore]));
    assert.equal(en.pericoloMeno('q', 'D5', 'n'), 'Careful: your queen on D5 is under attack from a knight, which is worth less.');
    assert.equal(fr.pericoloScoperto('r', 'A1'), 'Attention\u00A0: ta tour en A1 est attaquée et personne ne la défend.');
    assert.equal(fr.pericoloMeno('n', 'F3', 'p'), 'Attention\u00A0: ton cavalier en F3 est attaqué par un pion, qui vaut moins.');
    assert.equal(de.pericoloScoperto('q', 'D5'), 'Achtung: Deine Dame auf D5 ist angegriffen, und niemand deckt sie.');
    assert.equal(de.pericoloMeno('r', 'E5', 'p'), 'Achtung: Dein Turm auf E5 wird von einem Bauern angegriffen, der weniger wert ist.');
    assert.equal(de.errorePresa('p', 'E4'), 'Achtung: Jetzt kann der Computer deinen Bauern auf E4 schlagen.');
    assert.equal(de.motivi.promozione('q'), 'Der Bauer wird zu einer Dame.');
    assert.equal(es.pericoloScoperto('q', 'D5'), 'Cuidado: tu dama en D5 está atacada y nadie la defiende.');
    assert.equal(es.motivi.salva('n'), 'pones a salvo tu caballo, que estaba atacado.');
});

test('lingue: i consigli escono nella lingua scelta, e in italiano restano quelli di sempre', () => {
    // Un alfiere attacca il cavallo bianco in F3, che nessuno difende
    const fen = '4k3/8/8/8/6b1/5N2/8/4K3 w - - 0 20';
    const detto = () => consiglioDellaPosizione({ fen }).testo;
    const italiano = detto();
    assert.equal(italiano, TESTI.pericoloScoperto('n', 'F3'));
    inOgniLingua((l, { allenatore }) => {
        assert.notEqual(detto(), italiano, l);
        assert.equal(detto(), allenatore.pericoloScoperto('n', 'F3'), l);
    });
    assert.equal(allenatoreIn(TESTI), TESTI);
    assert.equal(detto(), italiano);
});

/* ------------------------------------------------------------------ */
/* Come parla il gioco                                                  */
/* ------------------------------------------------------------------ */

test('lingue: traduci riempie i segnaposto, e una frase che manca resta in italiano', () => {
    assert.equal(lingua(), 'it');
    assert.equal(traduci('Patta'), 'Patta');
    assert.equal(traduci('Ora sei {nome}', { nome: 'Lia' }), 'Ora sei Lia');
    inOgniLingua((l, { frasi }) => {
        assert.equal(lingua(), l);
        assert.equal(traduci('Patta'), frasi.Patta);
        assert.equal(traduci('Una frase che nessuno ha tradotto'), 'Una frase che nessuno ha tradotto');
        // Quello che scrive una persona non si traduce e non si interpreta
        assert.equal(traduci('Ora sei {nome}', { nome: 'Patta $& {nome}' }), frasi['Ora sei {nome}'].replace('{nome}', () => 'Patta $& {nome}'));
        // Come si chiama chi gioca qui: la matita del nome lo riconosce da questa coda (ui/nameedit.js)
        assert.equal(frasi['{nome} (Tu)'], `{nome} (${frasi.Tu})`);
    });
    // Senza dizionario non si parla a meta'
    usaLingua('de');
    assert.equal(lingua(), 'it');
});

test('lingue: i nomi che da\' il gioco si traducono, quelli delle persone no', () => {
    assert.equal(nomeMostrato('Giocatore_A1B2'), 'Giocatore_A1B2');
    inOgniLingua((l, { frasi }) => {
        assert.equal(nomeMostrato('Giocatore_A1B2'), `${frasi.Giocatore}_A1B2`);
        assert.equal(nomeMostrato('Scacchista_07'), `${frasi.Scacchista}_07`);
        assert.equal(nomeMostrato('Giocatore'), frasi.Giocatore);
        assert.equal(nomeMostrato('In attesa…'), frasi['In attesa…']);
        for (const nome of ['Bianco', 'Nero', 'Computer', 'Tu', 'Patta', 'Giocatore forte', 'Scacchisti']) assert.equal(nomeMostrato(nome), nome, l);
    });
});

test('lingue: nel database le parole restano italiane, qualunque lingua si parli', () => {
    inOgniLingua((l) => {
        // Chi ha vinto lo rilegge l'altro telefono, che puo' parlare un'altra lingua o avere la versione di prima
        for (const colore of ['w', 'b']) assert.equal(vincitoreDaTitolo(titoloNeutro(colore)), colore, l);
        assert.equal(MOTIVI.tempo, 'Tempo scaduto');
        // Delle frasi pronte viaggia il codice, e ognuno la legge nella sua lingua
        assert.equal(frasePronta('ciao'), DIZIONARI[l].frasi['Ciao!']);
        assert.equal(frasePronta('Hi!'), '');
    });
    const online = leggi('src/online/firestore.js');
    assert.match(online, /blackName: 'In attesa…'/, 'chi apre una stanza lascia scritto un segnaposto che le regole del database conoscono');
    // Quello che si scrive nella stanza non passa mai da traduci()
    for (const [, scritto] of online.matchAll(/\b(?:addDoc|setDoc|updateDoc|transaction\.(?:set|update))\(([\s\S]*?)\);/g)) {
        assert.doesNotMatch(scritto, /traduci|nomeMostrato/, scritto);
    }
});

test('lingue: l\'invito parte nella lingua di chi invita, col suo link in fondo', () => {
    const link = 'https://scacchi.zerounosolution.com/?stanza=ZU4819';
    const italiano = inviteMessage(link);
    inOgniLingua((l) => {
        const invito = inviteMessage(link);
        assert.notEqual(invito, italiano);
        assert.ok(invito.endsWith(`: ${link}`), invito);
        assert.ok(whatsappLink(invito).startsWith('https://wa.me/?text='), l);
        // Su Telegram la frase va sotto il link: i due punti diventano un punto, senza uno spazio appeso
        assert.match(decodeURIComponent(telegramLink(link).split('&text=')[1]), /\p{L}\.$/u, l);
    });
});

test('lingue: lo sponsor dice cosa fa in ogni lingua', () => {
    if (!SPONSOR) return;
    assert.deepEqual(Object.keys(SPONSOR.servizioIn || {}).sort(), [...LINGUE].sort(), 'in src/data/cartello.js manca una lingua');
    for (const l of LINGUE) benScritta(l, SPONSOR.servizioIn[l], `sponsor ${l}`);
});

/* ------------------------------------------------------------------ */
/* Quale lingua                                                         */
/* ------------------------------------------------------------------ */

const testa = pagina.match(/<script id="sceltaLingua">([\s\S]*?)<\/script>/)[1];

/** Apre la pagina con questo browser: la lingua che ne esce, se si nasconde, e il dizionario che si scarica. */
function apre({ scelta = null, lingue = ['it-CH'], agente = 'Mozilla/5.0 (Linux; Android 14; SM-S901B) Chrome/140 Mobile Safari/537.36', memoria = true } = {}) {
    const html = { lang: 'it', dataset: {} }, scaricati = [], sveglie = [];
    vm.runInNewContext(testa, {
        document: { documentElement: html, createElement: () => ({}), head: { appendChild: (riga) => scaricati.push(riga) } },
        navigator: { languages: lingue, language: lingue && lingue[0], userAgent: agente },
        localStorage: { getItem: (chiave) => { if (!memoria) throw new Error('memoria chiusa'); return chiave === 'zerouno_lingua' ? scelta : null; } },
        setTimeout: (cosa, dopo) => sveglie.push([cosa, dopo])
    });
    return { lang: html.lang, html, scaricati, sveglie };
}

test('lingue: si parla quella scelta, poi quella del browser, poi l\'inglese', () => {
    assert.equal(apre({}).lang, 'it');
    assert.equal(apre({ lingue: ['de-CH', 'it-CH'] }).lang, 'de');
    assert.equal(apre({ lingue: ['fr'] }).lang, 'fr');
    assert.equal(apre({ lingue: ['es-419', 'en'] }).lang, 'es');
    assert.equal(apre({ lingue: ['gsw-CH', 'it'] }).lang, 'de', 'lo svizzero tedesco legge il tedesco');
    assert.equal(apre({ lingue: ['pt-BR', 'fr-FR'] }).lang, 'fr', 'la prima che sappiamo');
    assert.equal(apre({ lingue: ['pt-BR'] }).lang, 'en', 'nessuna che sappiamo');
    assert.equal(apre({ lingue: [] }).lang, 'en');
    // La scelta di chi gioca vince su tutto, anche per tornare all'italiano
    assert.equal(apre({ scelta: 'it', lingue: ['de-DE'] }).lang, 'it');
    assert.equal(apre({ scelta: 'es', lingue: ['de-DE'] }).lang, 'es');
    assert.equal(apre({ scelta: 'klingon', lingue: ['de-DE'] }).lang, 'de');
    assert.equal(apre({ memoria: false, lingue: ['fr-CH'] }).lang, 'fr', 'con la memoria chiusa vale il browser');
});

test('lingue: i motori di ricerca leggono la pagina in italiano, come titolo e descrizione', () => {
    for (const agente of [
        'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
        'Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)', 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
        'Mozilla/5.0 (compatible; YandexBot/3.0)', 'Mozilla/5.0 (Macintosh) Chrome-Lighthouse', 'Mozilla/5.0 (compatible; Baiduspider/2.0)'
    ]) assert.equal(apre({ agente, lingue: ['en-US'] }).lang, 'it', agente);
    // Un telefono che si chiama quasi come un motore
    assert.equal(apre({ agente: 'Mozilla/5.0 (Linux; Android 13; CUBOT KINGKONG 9) Chrome/140 Mobile', lingue: ['de'] }).lang, 'de');
});

test('lingue: la pagina aspetta nascosta la traduzione, mai per sempre, e in italiano non aspetta niente', () => {
    const italiano = apre({});
    assert.deepEqual([italiano.html.dataset.traduce, italiano.scaricati.length, italiano.sveglie.length], [undefined, 0, 0]);
    const tedesco = apre({ lingue: ['de'] });
    assert.equal(tedesco.html.dataset.traduce, '1');
    assert.deepEqual([tedesco.scaricati[0].rel, tedesco.scaricati[0].href], ['modulepreload', 'src/lingue/de.js']);
    const [[scopri, dopo]] = tedesco.sveglie;
    assert.ok(dopo <= 3000, 'troppo a schermo vuoto');
    scopri();
    assert.equal(tedesco.html.dataset.traduce, undefined);
    assert.match(leggi('src/css/styles.css'), /html\[data-traduce\] body \{ visibility: hidden; \}/);
    // La scelta sta prima di tutto quello che si vede, e lingua.js non fa la coda dietro ai suoni
    assert.ok(pagina.indexOf('id="sceltaLingua"') < pagina.indexOf('<title>'));
    assert.match(pagina, /<script type="module" src="src\/lingue\/lingua\.js" async><\/script>/);
    // Il gioco si prepara dopo, gia' tradotto
    assert.match(leggi('src/main.js'), /window\.onload = async function \(\) \{\s*(?:\/\/[^\n]*\s*)?await linguaPronta;/);
});

test('lingue: le stesse cinque nella testa della pagina, nelle impostazioni e nei dizionari', () => {
    const tutte = ['it', ...LINGUE];
    assert.deepEqual(testa.match(/nostre = \[([^\]]+)\]/)[1].split(',').map((l) => l.trim().replace(/'/g, '')), tutte);
    const scelta = pagina.match(/<select id="linguaSelect"[^>]*>([\s\S]*?)<\/select>/)[1];
    // Ognuna scritta nella sua lingua, e detta cosi' anche da chi legge ad alta voce
    assert.deepEqual([...scelta.matchAll(/<option value="(\w+)" lang="(\w+)">[^<]+<\/option>/g)].map(([, value, lang]) => [value, lang]), tutte.map((l) => [l, l]));
    assert.deepEqual([...leggi('src/lingue/lingua.js').matchAll(/^ {4}(\w\w): \(\) => import\('\.\/(\w\w)\.js'\)/gm)].map(([, nome, file]) => [nome, file]), LINGUE.map((l) => [l, l]));
    assert.match(pagina, /"inLanguage": ?\["it", ?"en", ?"fr", ?"de", ?"es"\]/);
});

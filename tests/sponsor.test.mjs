/**
 * LO SPONSOR, ALL'INIZIO DI OGNI PARTITA (25.12.2026)
 *
 *   npm test
 *
 * Il titolare: «ad ogni inizio partita un banner della durata di 3 secondi che dice questa
 * partita e' sponsorizzata da, nome dell'azienda con il servizio, bottone sito web. Dopo 3
 * secondi esce la possibilita' di eliminare il banner con una X in alto a destra».
 *
 * Lo sponsor si cambia in src/data/cartello.js: qui non c'e' scritto chi e', cosi' cambiarlo
 * (o toglierlo, con null) non ferma la pubblicazione. Com'e' disegnato si guarda in Chrome.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { montaPagina, Elemento } from './aiuti/pagina-finta.mjs';
import { chess, state } from '../src/core/state.js';
import { SPONSOR } from '../src/data/cartello.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8').replaceAll('\r\n', '\n');
const html = leggi('index.html');
const cartello = html.slice(html.indexOf('<div id="cartello"'), html.indexOf('<!-- Chi siede in basso -->'));

const DENTRO = {
    cartello: ['cartelloDentro'],
    cartelloDentro: ['cartelloFrase', 'cartelloNome', 'cartelloServizio', 'cartelloSito', 'cartelloConto', 'cartelloChiudi']
};
const CHI = { nome: 'Panetteria Bianchi', servizio: 'Pane e dolci a Chiasso', sito: 'https://example.com/pane' };

montaPagina();
const sponsor = await import('../src/ui/cartello.js');
const { handlePointerDownOnSquare } = await import('../src/ui/input.js');
const { playNotation } = await import('../src/ui/moveinput.js');

/** Un orologio finto: quello di Node cambia da una versione all'altra. */
function orologio() {
    const veri = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout }, attese = new Map();
    let ora = 0, n = 0;
    globalThis.setTimeout = (fn, ms = 0) => { attese.set(++n, { quando: ora + ms, fn }); return n; };
    globalThis.clearTimeout = (id) => { attese.delete(id); };
    return {
        passano(ms) {
            const fine = ora + ms;
            for (;;) {
                const prima = [...attese].filter(([, a]) => a.quando <= fine).sort((x, y) => x[1].quando - y[1].quando)[0];
                if (!prima) break;
                attese.delete(prima[0]);
                ora = prima[1].quando;
                prima[1].fn();
            }
            ora = fine;
        },
        rimetti() { Object.assign(globalThis, veri); }
    };
}

/** Comincia una partita col cartello: contro il computer, e chi gioca ha il Bianco. */
function conIlCartello(prova, { nascosta = false, colore = 'w', senza = [] } = {}) {
    const p = montaPagina({ dentro: DENTRO, senza }), tempo = orologio();
    const prima = { vista: state.vista, gameMode: state.gameMode, playerColor: state.playerColor, matchEnded: state.matchEnded, selectedSquare: state.selectedSquare };
    const el = (id) => p.documento.getElementById(id);
    // Qui la scacchiera si ridisegna davvero, e i disegni dei pezzi sono HTML: non si guardano
    const disegni = Object.getOwnPropertyDescriptor(Elemento.prototype, 'innerHTML');
    Object.defineProperty(Elemento.prototype, 'innerHTML', { configurable: true, get: () => '', set() {} });
    let cominciate = 0;
    try {
        sponsor.togliSponsor();
        sponsor.setupSponsor();
        chess.reset();
        Object.assign(state, { vista: 'partita', gameMode: 'ai', playerColor: colore, matchEnded: false, review: null, allenatoreAttende: false, selectedSquare: null, legalMovesForSelected: [] });
        p.documento.hidden = nascosta;
        const mostra = () => sponsor.mostraSponsor({ chi: CHI, poi: () => { cominciate++; } });
        mostra();
        prova({
            ...p, el, tempo, mostra,
            cominciate: () => cominciate,
            siVede: () => el('cartello').siVede,
            laX: () => !el('cartelloChiudi').hidden,
            avvisi: () => el('toastContainer').children.map((a) => a.textContent)
        });
    } finally {
        sponsor.togliSponsor();
        tempo.rimetti();
        Object.defineProperty(Elemento.prototype, 'innerHTML', disegni);
        chess.reset();
        Object.assign(state, prima);
    }
}

test('sponsor: i suoi dati bastano a scrivere il cartello, e il sito e\' sicuro', () => {
    if (SPONSOR === null) return; // senza sponsor non c'e' niente da scrivere
    for (const campo of ['nome', 'servizio', 'sito']) assert.ok(typeof SPONSOR[campo] === 'string' && SPONSOR[campo].trim() === SPONSOR[campo] && SPONSOR[campo], `manca «${campo}»`);
    assert.equal(new URL(SPONSOR.sito).protocol, 'https:');
});

test('sponsor: il cartello dice che e\' una sponsorizzazione, e il sito si apre a parte', () => {
    assert.match(cartello, /<p id="cartelloFrase"[^>]*>Questa partita è sponsorizzata da<\/p>/);
    // La partita non si perde per aver toccato «Sito web», e a Google si dice che e' pubblicita'
    assert.match(cartello, /<a id="cartelloSito" class="zu-btn zu-btn--secondario" [^>]*target="_blank" rel="noopener sponsored">Sito web<span class="zu-sr"> \(si apre in una scheda nuova\)<\/span><\/a>/);
    assert.match(cartello, /<button id="cartelloChiudi" type="button"[^>]*aria-label="Chiudi" hidden>/);
    // Un blocca-pubblicita' ferma i file e nasconde gli elementi che si chiamano cosi'
    const nomi = [...cartello.matchAll(/\s(?:id|class|aria-labelledby|aria-describedby)="([^"]*)"/g)].map(([, n]) => n).join(' ');
    assert.doesNotMatch(nomi, /sponsor|banner|advert|pubblicit|\bads?\b/i);
    for (const file of leggi('sw.js').match(/'\.\/src\/[^']+'/g)) assert.doesNotMatch(file, /sponsor|banner|advert|pubblicit|\bads?\b/i, `${file}: un blocca-pubblicita' lo fermerebbe, e il gioco non parte`);
    // Sta sulla scacchiera, non sopra tutta la pagina
    assert.ok(html.indexOf('id="boardWrapper"') < html.indexOf('id="cartello"') && html.indexOf('id="cartello"') < html.indexOf('zu-posto--basso'));
});

test('sponsor: per tre secondi si legge e si conta, poi nell\'angolo c\'e\' la X', () => {
    conIlCartello(({ el, tempo, siVede, laX, documento, cominciate }) => {
        assert.deepEqual([el('cartelloNome').textContent, el('cartelloServizio').textContent, el('cartelloSito').href], [CHI.nome, CHI.servizio, CHI.sito]);
        const visti = [];
        for (let i = 0; i < 3; i++) {
            visti.push([siVede(), laX(), el('cartelloConto').textContent, el('cartello').dataset.conta]);
            // Non si toglie prima, in nessun modo
            el('cartelloChiudi').succede('click');
            documento.succede('keydown', { key: 'Escape' });
            tempo.passano(i < 2 ? 1000 : 999);
        }
        assert.deepEqual(visti, [[true, false, '3', '1'], [true, false, '2', '1'], [true, false, '1', '1']]);
        assert.deepEqual([siVede(), laX(), cominciate()], [true, false, 0], 'la X e\' arrivata prima dei tre secondi');
        tempo.passano(1);
        assert.deepEqual([siVede(), laX(), el('cartello').dataset.conta, documento.activeElement.id], [true, true, undefined, 'cartelloChiudi']);
        // E resta finche' chi gioca non lo toglie
        tempo.passano(60_000);
        assert.deepEqual([siVede(), cominciate()], [true, 0]);
        el('cartelloChiudi').succede('click');
        assert.deepEqual([siVede(), cominciate(), sponsor.sponsorAperto()], [false, 1, false]);
        el('cartelloChiudi').succede('click');
        assert.equal(cominciate(), 1, 'il computer muoverebbe due volte');
    });
});

test('sponsor: Esc lo toglie, ma non quando l\'ha usato un foglio aperto sopra', () => {
    conIlCartello(({ tempo, siVede, documento }) => {
        tempo.passano(3000);
        documento.succede('keydown', { key: 'Escape', defaultPrevented: true });
        assert.equal(siVede(), true);
        documento.succede('keydown', { key: 'Escape' });
        assert.equal(siVede(), false);
    });
});

test('sponsor: se l\'amico arriva mentre c\'e\' un foglio aperto, la tastiera resta nel foglio', () => {
    conIlCartello(({ mostra, tempo, documento, siVede, laX }) => {
        const foglio = documento.getElementById('shareSheet');
        documento.querySelector = (cosa) => (cosa === '.zu-velo:not(.hidden)' ? foglio : null);
        foglio.focus();
        mostra();
        tempo.passano(3000);
        assert.deepEqual([siVede(), laX(), documento.activeElement], [true, true, foglio], 'Invio toglierebbe il cartello sotto al foglio');
    });
});

test('sponsor: prima non si muove, dopo chi tocca un pezzo gioca e il cartello se ne va', () => {
    conIlCartello(({ tempo, siVede, cominciate, avvisi }) => {
        handlePointerDownOnSquare('e2', 0, 0);
        assert.deepEqual([state.selectedSquare, playNotation('e4'), chess.history(), siVede(), avvisi()], [null, false, [], true, []]);
        tempo.passano(3000);
        handlePointerDownOnSquare('e2', 0, 0);
        assert.deepEqual([state.selectedSquare, siVede(), cominciate()], ['e2', false, 1]);
    });
    conIlCartello(({ tempo, siVede }) => {
        tempo.passano(3000);
        assert.deepEqual([playNotation('e4'), chess.history(), siVede()], [true, ['e4'], false]);
    });
});

test('sponsor: col Nero chi tocca per toglierlo non viene sgridato', () => {
    conIlCartello(({ tempo, siVede, cominciate, avvisi }) => {
        tempo.passano(3000);
        handlePointerDownOnSquare('e7', 0, 0);
        assert.deepEqual([siVede(), cominciate(), state.selectedSquare, avvisi()], [false, 1, null, []]);
        handlePointerDownOnSquare('e7', 0, 0);
        assert.deepEqual(avvisi(), ["Attendi la mossa dell'avversario..."], 'dal secondo tocco si dice come sempre');
    }, { colore: 'b' });
});

test('sponsor: chi e\' ancora in un\'altra app non perde i tre secondi', () => {
    conIlCartello(({ tempo, siVede, laX, el, documento }) => {
        tempo.passano(30_000);
        assert.deepEqual([siVede(), laX(), el('cartelloConto').textContent], [true, false, '3']);
        documento.hidden = false;
        documento.succede('visibilitychange');
        tempo.passano(2999);
        assert.equal(laX(), false);
        tempo.passano(1);
        assert.equal(laX(), true);
    }, { nascosta: true });
    // Tolto mentre la pagina non si vedeva (l'altro se n'e' andato): tornando non riparte niente
    conIlCartello(({ tempo, siVede, laX, el, documento }) => {
        sponsor.togliSponsor();
        documento.hidden = false;
        documento.succede('visibilitychange');
        tempo.passano(10_000);
        assert.deepEqual([siVede(), laX(), el('cartello').dataset.conta], [false, false, undefined]);
    }, { nascosta: true });
});

test('sponsor: online, se l\'altro muove, finiti i tre secondi se ne va da solo', () => {
    conIlCartello(({ tempo, siVede }) => {
        tempo.passano(1500);
        sponsor.chiudiSponsorAppenaSiPuo();
        tempo.passano(1499);
        assert.equal(siVede(), true, 'i tre secondi valgono anche qui');
        tempo.passano(1);
        assert.equal(siVede(), false);
    });
    conIlCartello(({ tempo, siVede }) => {
        tempo.passano(3000);
        sponsor.chiudiSponsorAppenaSiPuo();
        assert.equal(siVede(), false);
    });
});

test('sponsor: chi va via, chi ricomincia e chi finisce non se lo ritrova', () => {
    conIlCartello(({ tempo, siVede, laX, el, mostra, cominciate }) => {
        sponsor.togliSponsor();
        tempo.passano(10_000);
        assert.deepEqual([siVede(), laX(), cominciate(), el('cartello').dataset.conta], [false, false, 0, undefined], 'dal menu il computer muoverebbe');
        // Una partita nuova ricomincia da tre
        mostra();
        tempo.passano(2000);
        mostra();
        assert.deepEqual([siVede(), el('cartelloConto').textContent], [true, '3']);
        tempo.passano(2999);
        assert.equal(laX(), false, 'il conto di prima va ancora');
        tempo.passano(1);
        assert.equal(laX(), true);
    });
    const schermi = leggi('src/ui/schermi.js'), fine = leggi('src/ui/gameover.js');
    assert.match(leggi('src/main.js'), /window\.onload = async function \(\) \{[\s\S]*\n {4}setupSponsor\(\);\n/, 'la X non farebbe niente');
    assert.match(schermi, /export function vaiAllaPartita\(\) \{[^}]*togliSponsor\(\);/);
    assert.match(schermi, /export function vaiAlMenu\([^)]*\) \{\n {4}togliSponsor\(\);/);
    assert.match(fine.slice(fine.indexOf('export function concludiPartita')), /state\.matchEnded = true;[\s\S]{0,300}togliSponsor\(\);/);
});

test('sponsor: senza sponsor, o con la pagina di prima, si gioca subito', () => {
    conIlCartello(({ siVede }) => {
        let subito = 0;
        sponsor.mostraSponsor({ chi: null, poi: () => { subito++; } });
        assert.deepEqual([subito, siVede(), sponsor.sponsorAperto()], [1, false, false]);
    });
    // index.html vecchio dalla memoria del telefono, moduli nuovi
    conIlCartello(({ cominciate }) => {
        assert.equal(cominciate(), 1);
        handlePointerDownOnSquare('e2', 0, 0);
        assert.equal(state.selectedSquare, 'e2');
    }, { senza: ['cartello', ...DENTRO.cartello, ...DENTRO.cartelloDentro] });
});

test('sponsor: nascosto da un blocca-pubblicita\', si gioca subito e nessuno aspetta', () => {
    conIlCartello(({ el, mostra, cominciate, siVede, tempo }) => {
        el('cartelloDentro').getClientRects = () => [];
        mostra();
        assert.deepEqual([cominciate(), siVede(), sponsor.sponsorAperto()], [1, false, false], 'col Nero il computer non muoverebbe mai');
        handlePointerDownOnSquare('e2', 0, 0);
        assert.equal(state.selectedSquare, 'e2');
        tempo.passano(10_000);
        assert.deepEqual([cominciate(), el('cartelloChiudi').hidden], [1, true]);
    });
});

test('sponsor: «Ricomincia» col cartello davanti non fa tornare il foglio dei social', () => {
    // Sul telefono il tasto sta proprio sotto «Inizia la partita»: chi tocca due volte cade li'
    const main = leggi('src/main.js'), tasto = main.slice(main.indexOf("su('newGameQuickBtn'"), main.indexOf("su('undoMoveBtn'"));
    assert.match(tasto, /^su\('newGameQuickBtn', \(\) => \{\s*(?:\/\/[^\n]*\n\s*)*if \(sponsorAperto\(\)\) \{\s*chiudiSponsor\(\);\s*return;\s*\}\s*if \(state\.matchEnded/);
});

test('sponsor: col cartello aperto il dito sul cartello non prende i pezzi che ha sotto, in 3D', () => {
    assert.match(leggi('src/ui/input.js'), /const COMANDI_SOPRA = '[^']*#cartelloDentro'/);
    assert.match(leggi('src/tre/avvio.js'), /e\.target\.closest\('#promotionOverlay, #matchmakingOverlay, #cartelloDentro, button'\)\) return;/);
    // E la foto dell'apertura non cede alla scacchiera piatta mentre si legge
    assert.match(leggi('src/ui/foto.js'), /const sopra = \['supportSheet', 'cartello'\]/);
});

test('sponsor: online compare quando i due sono al tavolo; chi aspetta, chi guarda e chi rientra a meta\' no', { skip: !SPONSOR && 'adesso non c\'e\' uno sponsor' }, () => {
    const giro = (caso) => {
        const { status, stdout, stderr } = spawnSync(process.execPath, [join(radice, 'tests', 'aiuti', 'online-senza-rete.mjs'), caso], { encoding: 'utf8', timeout: 30_000 });
        assert.equal(status, 0, stderr);
        return JSON.parse(stdout).passi.sponsor;
    };
    assert.deepEqual(giro('messaggi'), { inAttesa: false, arrivato: true, guarda: false });
    assert.deepEqual(giro('linea'), { comincia: true, luiHaMosso: [true, true, false], riaperta: [false, 'partita'] });
});

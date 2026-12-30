/**
 * TEST DELLA VERSIONE NUOVA (23.12.2026)
 *
 *   npm test
 *
 * Il titolare: «puoi pulire la cache da tutti i telefoni». I file vecchi li butta il
 * service worker; ma chi non toccava «Ricarica» restava al gioco di prima fino alla
 * visita dopo. Adesso chi e' fermo nella pagina di casa si aggiorna da solo, e a chi
 * gioca non si toglie niente. Come va davvero si guarda in Chrome.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { Elemento, montaPagina } from './aiuti/pagina-finta.mjs';
import { state } from '../src/core/state.js';

const SECONDO = 1000, MINUTO = 60 * SECONDO;
let quante = 0;

/**
 * Un orologio fatto in casa. Quello di node:test cambia da una versione di Node all'altra: con Node 20,
 * che e' quello di GitHub, un clearInterval chiamato dal suo stesso giro non lo ferma. Nel browser si'.
 */
function orologio() {
    const giri = new Map(), veri = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval }, oraVera = Date.now;
    let ora = 1_800_000_000_000, numero = 0;
    Date.now = () => ora;
    globalThis.setInterval = (fn, ogni) => { giri.set(++numero, { fn, ogni, quando: ora + ogni }); return numero; };
    globalThis.clearInterval = (quale) => { giri.delete(quale); };
    return {
        passano(ms) {
            const fine = ora + ms;
            for (;;) {
                const [primo] = [...giri.values()].filter((g) => g.quando <= fine).sort((a, b) => a.quando - b.quando);
                if (!primo) break;
                ora = primo.quando;
                primo.quando += primo.ogni;
                primo.fn();
            }
            ora = fine;
        },
        rimetti() { Date.now = oraVera; Object.assign(globalThis, veri); }
    };
}

/** Un telefono con il gioco aperto nella pagina di casa. `memoria`: quello che la scheda ricorda da prima di ricaricarsi. */
async function telefono(t, { controllata = true, memoria = new Map() } = {}) {
    const tempo = orologio();
    const { documento, corpo, elementi } = montaPagina();
    const veri = ['navigator', 'sessionStorage'].map((nome) => [nome, Object.getOwnPropertyDescriptor(globalThis, nome)]);
    const metti = (nome, value) => Object.defineProperty(globalThis, nome, { value, configurable: true, writable: true });

    const guardia = new Elemento('serviceworker'), registrazione = Object.assign(new Elemento('registrazione'), { update: async () => {} });
    Object.assign(guardia, { controller: controllata ? {} : null, register: async () => registrazione });
    metti('navigator', { serviceWorker: guardia });
    metti('sessionStorage', {
        getItem: (k) => { if (memoria === null) throw new Error('memoria chiusa'); return memoria.get(k) ?? null; },
        setItem: (k, v) => { if (memoria === null) throw new Error('memoria chiusa'); memoria.set(k, v); }
    });
    t.after(() => {
        tempo.rimetti();
        for (const [nome, vero] of veri) if (vero) Object.defineProperty(globalThis, nome, vero); else delete globalThis[nome];
        Object.assign(state, { gameMode: 'ai', currentMatchId: null, staEntrando: false });
    });

    // Quel tanto di querySelector che serve: «.classe» e «.classe:not(.hidden)», separate da virgole
    documento.querySelector = (q) => q.split(',').map((s) => s.trim().match(/^\.([\w-]+)(:not\(\.hidden\))?$/)).flatMap(([, classe, visibile]) =>
        [...elementi.values(), ...corpo.children].filter((e) => e.classList.contains(classe) && !(visibile && e.classList.contains('hidden'))))[0] ?? null;
    const daId = documento.getElementById;
    documento.getElementById = (id) => daId(id) ?? corpo.children.find((e) => e.id === id) ?? null;
    documento.visibilityState = 'visible';
    let ricaricata = 0;
    window.location = { reload: () => { ricaricata++; } };
    Object.assign(corpo.dataset, { vista: 'menu', pagina: 'home' });

    const { registerServiceWorker } = await import(`../src/core/update.js?telefono=${++quante}`);
    registerServiceWorker();
    await new Promise((fatto) => setImmediate(fatto));
    const fascia = () => documento.getElementById('updateBanner');
    return {
        corpo, elementi, documento, fascia,
        /** Il service worker nuovo ha preso il posto di quello di prima. */
        arriva() { guardia.controller = {}; guardia.succede('controllerchange'); },
        /** La stessa cosa, vista dalla registrazione. */
        installata() { registrazione.installing = Object.assign(new Elemento('worker'), { state: 'activated' }); registrazione.succede('updatefound'); registrazione.installing.succede('statechange'); },
        passano: tempo.passano,
        tocca: (tipo = 'pointerdown') => documento.succede(tipo),
        premi: (scritta) => fascia().children.find((b) => b.textContent === scritta).succede('click'),
        get ricaricata() { return ricaricata; }
    };
}

test('versione nuova: chi e\' fermo nella pagina di casa la riceve da solo, senza fascia', async (t) => {
    for (const come of ['arriva', 'installata']) {
        await t.test(come, async (t) => {
            const p = await telefono(t);
            p.passano(10 * SECONDO);
            assert.equal(p.ricaricata, 0, 'si ricarica senza una versione nuova');
            p[come]();
            p.passano(SECONDO);
            assert.deepEqual([p.ricaricata, p.fascia()], [1, null]);
            // Mentre la pagina si ricarica non lo chiede una seconda volta
            p.passano(MINUTO);
            assert.equal(p.ricaricata, 1);
        });
    }
});

test('versione nuova: durante una partita c\'e\' solo la fascia, e il gioco si aggiorna tornando al menu', async (t) => {
    const p = await telefono(t);
    p.corpo.dataset.vista = 'partita';
    p.arriva();
    p.passano(10 * MINUTO);
    assert.equal(p.ricaricata, 0, 'ha buttato via una partita');
    assert.equal(p.fascia().children[0].textContent, 'Nuova versione disponibile');
    p.premi('Non ora');
    p.passano(MINUTO);
    assert.equal(p.fascia(), null, '«Non ora» non basta: la fascia ritorna da sola');

    p.tocca();
    p.corpo.dataset.vista = 'menu';
    p.passano(2 * SECONDO);
    assert.equal(p.ricaricata, 0, 'sta ancora toccando');
    p.passano(SECONDO);
    assert.equal(p.ricaricata, 1);
});

test('versione nuova: «Ricarica» sulla fascia vale sempre', async (t) => {
    const p = await telefono(t);
    p.corpo.dataset.vista = 'partita';
    p.arriva();
    p.premi('Ricarica');
    assert.equal(p.ricaricata, 1);
});

test('versione nuova: con qualcosa di aperto, o a meta\' di un gesto, si aspetta', async (t) => {
    const casi = {
        'un\'altra pagina del menu': [(p) => { p.corpo.dataset.pagina = 'computer'; }, (p) => { p.corpo.dataset.pagina = 'home'; }],
        'le regole': [(p) => p.elementi.get('rulesSheet').classList.remove('hidden'), (p) => p.elementi.get('rulesSheet').classList.add('hidden')],
        'l\'invito di un amico': [(p) => p.elementi.get('supportSheet').classList.remove('hidden'), (p) => p.elementi.get('supportSheet').classList.add('hidden')],
        'le impostazioni': [(p) => p.elementi.get('settingsPanel').classList.remove('hidden'), (p) => p.elementi.get('settingsPanel').classList.add('hidden')],
        'si aspetta un amico': [(p) => p.elementi.get('matchmakingOverlay').classList.remove('hidden'), (p) => p.elementi.get('matchmakingOverlay').classList.add('hidden')],
        'si scrive': [(p) => p.elementi.get('joinRoomCodeInput').focus(), (p) => p.elementi.get('joinRoomCodeInput').blur()],
        'una partita online': [() => { state.currentMatchId = 'ZUPROV'; }, () => { state.currentMatchId = null; }],
        'si entra da un invito': [() => { state.staEntrando = true; }, () => { state.staEntrando = false; }],
        'un avviso da leggere': [(p) => { const e = p.documento.createElement('div'); e.className = 'zu-toast'; p.corpo.append(e); }, (p) => p.corpo.children.find((e) => e.classList.contains('zu-toast')).remove()]
    };
    for (const [nome, [apri, chiudi]] of Object.entries(casi)) {
        await t.test(nome, async (t) => {
            const p = await telefono(t);
            apri(p);
            p.arriva();
            p.passano(5 * MINUTO);
            assert.equal(p.ricaricata, 0, `ricaricata con ${nome}`);
            chiudi(p);
            p.passano(SECONDO);
            assert.equal(p.ricaricata, 1, `chiuso ${nome}, non si aggiorna`);
        });
    }
});

test('versione nuova: chi entra da un invito lo dice, dal primo passo all\'ultimo', () => {
    // Provato in Chrome con la rete lenta: senza, il gioco si ricaricava a meta' ingresso e l'amico restava fuori
    const online = readFileSync(new URL('../src/online/firestore.js', import.meta.url), 'utf8');
    const ingresso = online.slice(online.indexOf('export async function joinOnlineMatchById'), online.indexOf('function segnaIlTavolo'));
    assert.match(ingresso, /state\.staEntrando = true;\s+try \{\s+const matchDocRef = stanzaRef\(code\);/);
    assert.match(ingresso, /\} finally \{\s+state\.staEntrando = false;\s+\}/);
});

test('versione nuova: dopo una partita con una persona si lascia partire l\'abbandono', async (t) => {
    const p = await telefono(t);
    state.gameMode = 'online';
    p.tocca('keydown');
    p.arriva();
    p.passano(19 * SECONDO);
    assert.equal(p.ricaricata, 0, 'l\'abbandono poteva essere ancora in viaggio');
    p.passano(2 * SECONDO);
    assert.equal(p.ricaricata, 1);
});

test('versione nuova: da solo si ricarica una volta ogni dieci minuti, poi torna la fascia', async (t) => {
    const memoria = new Map();
    await t.test('la prima volta', async (t) => {
        const p = await telefono(t, { memoria });
        p.arriva();
        p.passano(SECONDO);
        assert.equal(p.ricaricata, 1);
    });
    await t.test('subito dopo: due versioni che si alternano non fanno un giro senza fine', async (t) => {
        const p = await telefono(t, { memoria });
        p.passano(MINUTO);
        p.arriva();
        p.passano(30 * MINUTO);
        assert.equal(p.ricaricata, 0);
        assert.ok(p.fascia(), 'non lo dice a nessuno');
    });
    await t.test('dopo dieci minuti si riparte', async (t) => {
        const p = await telefono(t, { memoria });
        p.passano(11 * MINUTO);
        p.arriva();
        p.passano(SECONDO);
        assert.equal(p.ricaricata, 1);
    });
});

test('versione nuova: se la scheda non puo\' ricordare niente, resta la fascia', async (t) => {
    const p = await telefono(t, { memoria: null });
    p.arriva();
    p.passano(MINUTO);
    assert.equal(p.ricaricata, 0);
    assert.ok(p.fascia());
});

test('versione nuova: alla prima visita non si ricarica niente', async (t) => {
    const p = await telefono(t, { controllata: false });
    p.arriva();
    p.installata();
    p.passano(MINUTO);
    assert.deepEqual([p.ricaricata, p.fascia()], [0, null]);
    // Se poi ne esce una nuova mentre la pagina e' ancora aperta, quella si'
    p.arriva();
    p.passano(SECONDO);
    assert.equal(p.ricaricata, 1);
});

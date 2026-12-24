/**
 * LA FINE DELLA PARTITA (23.12.2026)
 *
 * Una pagina come la home, non un riquadro sopra tutto: la scacchiera resta in vista, il tasto
 * d'oro e la barra stanno dove stanno sempre. Come si vede e quanto e' fluida si prova in Chrome.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { montaPagina, Elemento } from './aiuti/pagina-finta.mjs';
import { state } from '../src/core/state.js';
import { MOTIVI } from '../src/game/esito.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..'), leggi = (file) => readFileSync(join(radice, file), 'utf8').replaceAll('\r\n', '\n');
const html = leggi('index.html'), pagina = html.slice(html.indexOf('<div id="gameOverModal"'), html.indexOf('<div id="leaveSheet"'));
const stile = leggi('src/css/styles.css'), sezione = stile.slice(stile.indexOf('16. LA FINE DELLA PARTITA'));

/** Un orologio finto: quello di Node cambia da una versione all'altra. */
function orologio() {
    const veri = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout }, attese = new Map(); let ora = 0, n = 0;
    globalThis.setTimeout = (fn, ms = 0) => { attese.set(++n, { quando: ora + ms, fn }); return n; };
    globalThis.clearTimeout = (id) => { attese.delete(id); };
    return {
        passano(ms) {
            const fine = ora + ms;
            for (;;) {
                const prima = [...attese].filter(([, a]) => a.quando <= fine).sort((x, y) => x[1].quando - y[1].quando)[0];
                if (!prima) break;
                attese.delete(prima[0]); ora = prima[1].quando; prima[1].fn();
            }
            ora = fine;
        },
        rimetti() { Object.assign(globalThis, veri); }
    };
}

/** Finisce una partita e lascia aperta la pagina. */
async function finisce(come, prova) {
    const prima = { gameMode: state.gameMode, matchEnded: state.matchEnded, onlinePrivata: state.onlinePrivata, vista: state.vista, playerColor: state.playerColor, timerInterval: state.timerInterval };
    const p = montaPagina(), tempo = orologio(), video = new Elemento('section'), schermo = new Elemento('div');
    p.documento.querySelector = (q) => ({ '.zu-video': video, '.zu-video__schermo': schermo }[q] || null);
    const { concludiPartita } = await import('../src/ui/gameover.js'), { chiudiFoglio, foglioAperto } = await import('../src/ui/fogli.js');
    try {
        Object.assign(state, { gameMode: 'ai', vista: 'partita', playerColor: 'w', timerInterval: null, ...come });
        concludiPartita({ vincitore: 'w', motivo: MOTIVI.matto });
        await prova({ ...p, el: (id) => p.documento.getElementById(id), tempo, video, schermo, aperta: () => foglioAperto('gameOverModal'), chiudi: () => chiudiFoglio('gameOverModal'), indirizzo: () => p.documento.getElementById('zeroUnoYoutubeIframe').src || '' });
        chiudiFoglio('gameOverModal');
    } finally { tempo.rimetti(); Object.assign(state, prima); }
}

test('fine partita: il tasto d\'oro e la barra sono quelli della home, e «Home» e\' il primo', () => {
    assert.match(pagina, /<button id="modalPlayAgainBtn" type="button" class="zu-via">/);
    const barra = pagina.slice(pagina.indexOf('<nav class="zu-barra"'), pagina.indexOf('</nav>'));
    assert.deepEqual([...barra.matchAll(/id="(\w+)"[^>]*class="zu-barra__tasto/g)].map((m) => m[1]), ['modalMenuBtn', 'modalReviewBoardBtn', 'challengeFriendBtn', 'modalScriviBtn', 'subscribeChannelBtn']);
    // «Saluta» e «Sfida» non ci sono mai insieme (ui/messaggi.js): i tasti restano quattro
    assert.match(barra, /id="modalScriviBtn" type="button" class="zu-barra__tasto hidden"/);
    assert.match(leggi('src/ui/messaggi.js'), /mostra\('modalScriviBtn', saluta\);\n\s*mostra\('challengeFriendBtn', !saluta\);/);
    // Chi parla al telefono dice la parola che vede: il nome letto deve contenerla
    for (const [, nome, scritta] of barra.matchAll(/aria-label="([^"]+)".*?<span>([^<]+)<\/span>/g)) assert.ok(nome.toLowerCase().includes(scritta.toLowerCase()), `«${scritta}» si legge «${nome}»`);
    assert.ok(!pagina.includes('closeGameOverModalBtn'), 'per chiudere c\'e\' «Scacchiera»');
});

test('fine partita: sul tasto c\'e\' scritto cosa ricomincia', async () => {
    for (const [come, atteso] of [[{ gameMode: 'online', onlinePrivata: true }, 'Invita con un link'], [{ gameMode: 'online', onlinePrivata: false }, 'Online con il mondo'], [{}, 'Contro il computer']]) {
        await finisce(come, ({ el }) => assert.equal(el('modalPlayAgainInfo').textContent, atteso));
    }
});

test('fine partita: finche\' la pagina e\' aperta lo sa anche il resto, e chiusa torna tutto', async () => {
    await finisce({}, ({ aperta, chiudi, corpo, el, documento }) => {
        assert.deepEqual([aperta(), corpo.dataset.fine, documento.activeElement.id], [true, '1', 'modalPlayAgainBtn']);
        assert.deepEqual([el('modalOutcomeTitle').textContent, el('modalOutcomeTitle').dataset.esito, el('modalOutcomeSubtitle').textContent], ['Hai vinto!', 'vinto', 'Scacco matto']);
        chiudi();
        assert.deepEqual([aperta(), corpo.dataset.fine], [false, undefined], 'nomi e comandi resterebbero spenti');
    });
});

test('fine partita: il video arriva quando la pagina e\' ferma, e chiudendo si ferma', async () => {
    await finisce({}, ({ tempo, video, indirizzo, chiudi, el }) => {
        assert.equal(indirizzo(), '', 'caricarlo mentre la pagina entra la fa andare a scatti');
        assert.ok(el('currentZeroUnoVideoTitle').textContent.length > 5, 'intanto si legge il titolo');
        tempo.passano(1000);
        assert.match(indirizzo(), /^https:\/\/www\.youtube\.com\/embed\/[\w-]+\?autoplay=1&mute=1&/, 'parte da solo, senza audio');
        assert.notEqual(video.dataset.pronto, '1', 'finche\' il lettore non c\'e\' resta il cartello');
        el('zeroUnoYoutubeIframe').succede('load');
        assert.equal(video.dataset.pronto, '1');
        chiudi();
        tempo.passano(300);
        assert.deepEqual([indirizzo(), video.dataset.pronto], ['', '']);
    });
    // Chiusa e subito riaperta: a spegnersi e' il film di prima, non quello nuovo
    await finisce({}, async ({ tempo, indirizzo, chiudi }) => {
        const { loadZeroUnoVideoInModal } = await import('../src/ui/gameover.js');
        tempo.passano(1000); chiudi(); tempo.passano(100);
        loadZeroUnoVideoInModal({ id: 'dopo', title: 'Dopo' }); tempo.passano(5000);
        assert.ok(indirizzo().includes('/dopo?'));
    });
    // Chi chiude subito non se lo ritrova acceso di nascosto
    await finisce({}, ({ tempo, indirizzo, chiudi }) => { chiudi(); tempo.passano(5000); assert.equal(indirizzo(), ''); });
    // Dove il video non c'e' (schermi bassi) non si carica
    await finisce({}, ({ tempo, indirizzo, schermo }) => { schermo.classList.add('hidden'); tempo.passano(5000); assert.equal(indirizzo(), ''); });
});

test('fine partita: prima gli Short nuovi, poi gli altri, e nessuno due volte finche\' ce n\'e\' uno mai visto', async () => {
    const { scegliVideo, prossimoVideo } = await import('../src/ui/gameover.js'), { ZEROUNO_VIDEOS } = await import('../src/data/videos.js');
    const elenco = ['nuovo', 'medio', 'vecchio'].map((id) => ({ id }));
    assert.equal(scegliVideo(elenco, []).id, 'nuovo');
    assert.equal(scegliVideo(elenco, ['nuovo']).id, 'medio');
    assert.equal(scegliVideo(elenco, ['medio', 'vecchio', 'nuovo']).id, 'medio', 'visti tutti: quello che non si vede da piu\' tempo');
    assert.equal(scegliVideo([{ id: 'appena uscito' }, ...elenco], ['medio', 'vecchio', 'nuovo']).id, 'appena uscito', 'uno Short aggiunto passa davanti');
    assert.equal(scegliVideo(elenco, ['tolto', 'nuovo', 'medio', 'vecchio']).id, 'nuovo', 'uno tolto dall\'elenco non conta');
    assert.equal(scegliVideo([], ['nuovo']), null);

    // Un giro intero: ognuno una volta sola, dal piu' nuovo, poi si ricomincia
    const primo = prossimoVideo().id, da = ZEROUNO_VIDEOS.findIndex((v) => v.id === primo), giro = [primo, ...ZEROUNO_VIDEOS.slice(1).map(() => prossimoVideo().id)];
    assert.equal(new Set(giro).size, ZEROUNO_VIDEOS.length, 'uno e\' tornato prima che si vedessero tutti');
    assert.deepEqual(giro, [...ZEROUNO_VIDEOS.slice(da), ...ZEROUNO_VIDEOS.slice(0, da)].map((v) => v.id));
    assert.equal(prossimoVideo().id, primo);
});

test('fine partita: ogni video ha un lettore nuovo, se no «Indietro» tornerebbe al video di prima', async () => {
    const { loadZeroUnoVideoInModal } = await import('../src/ui/gameover.js');
    await finisce({}, ({ tempo, el, video }) => {
        tempo.passano(1000);
        const primo = el('zeroUnoYoutubeIframe');
        loadZeroUnoVideoInModal({ id: 'prova123', title: 'Un altro' });
        assert.equal(el('currentZeroUnoVideoTitle').textContent, 'Un altro');
        // Quello di prima finisce di caricare adesso: non conta piu', se no il cartello col titolo nuovo sparirebbe subito
        primo.succede('load');
        assert.equal(video.dataset.pronto, '');
        tempo.passano(1000);
        const secondo = el('zeroUnoYoutubeIframe');
        assert.notEqual(secondo, primo);
        assert.ok(secondo.src.includes('/prova123?'));
        assert.equal(secondo.getAttribute('allow'), primo.getAttribute('allow'), 'senza permesso il video non parte da solo');
        assert.equal(video.dataset.pronto, '');
        // Un pezzo del lettore resta per strada e «load» non arriva mai: il video si vede lo stesso
        tempo.passano(6500);
        assert.equal(video.dataset.pronto, '1');
    });
});

test('fine partita: il lettore di YouTube ha le misure che chiede, e sopra non ci va niente', () => {
    assert.match(sezione, /--video-largo: max\(200px, /);
    for (const [, minimo] of sezione.matchAll(/--video-alto: clamp\((\d+)px/g)) assert.ok(Number(minimo) >= 200);
    assert.match(sezione, /\.zu-video\[data-pronto="1"\] \.zu-video__cartello \{ visibility: hidden;/);
});

test('fine partita: la partita sotto non scorre, e la barra che sparisce non sposta niente', async () => {
    await finisce({}, async ({ documento, finestra }) => {
        documento.documentElement.clientWidth = finestra.innerWidth - 10;
        const { concludiPartita } = await import('../src/ui/gameover.js');
        concludiPartita({ vincitore: 'w', motivo: MOTIVI.matto });
        assert.equal(documento.documentElement.stile['--barra-scorre'], '10px');
    });
    // A tutte le larghezze: la regola sta fuori dalle @media
    const fuori = sezione.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\}|[^{}])*\}/g, '');
    assert.match(fuori, /body\[data-fine="1"\] \{ overflow: hidden; padding-right: var\(--barra-scorre, 0px\); \}/);
    assert.match(fuori, /\.zu-fine\.hidden \{ right: calc\(var\(--barra-scorre, 0px\) \* -1\); \}/);
});

test('fine partita: chiudendo si dissolve, ma i tasti non valgono gia\' piu\'', () => {
    assert.match(sezione, /\.zu-fine \{[^}]*transition: display [\d.]+s allow-discrete;/);
    assert.match(sezione, /\.zu-fine\.hidden > \* \{ pointer-events: none; \}/, 'un doppio tocco comincerebbe due partite');
});

test('fine partita, 3D: prima la camera fa posto, poi entra la pagina, e intanto la scena aspetta', () => {
    const avvio = leggi('src/tre/avvio.js'), scena = leggi('src/tre/scena.js'), regia = leggi('src/tre/regia.js');
    assert.match(avvio, /const posto = calmo\(\) \? 0 : setTimeout\(/, 'con «meno movimento» la camera non viaggia');
    assert.match(avvio, /scena\.sipario\(fineAperta\)/);
    assert.match(scena, /if \(ora < zittaFino\) \{ ultimo = 0; gira = requestAnimationFrame\(quadro\); return; \}/);
    assert.match(regia, /const f = finale\(pagina \? arrivata : tempo\)/, 'mentre si legge la camera non gira');
    // Tornando al menu la scena si deve rimettere in moto: la pagina si chiude prima di guardare dove si e'
    const aggiorna = avvio.slice(avvio.indexOf('function aggiorna()'));
    assert.ok(aggiorna.indexOf('scena.sipario') < aggiorna.indexOf('if (nelMenu())'));
});

test('3D: un giro solo di quadri. Da quando il re cadeva ogni quadro si disegnava due volte', () => {
    const scena = leggi('src/tre/scena.js');
    assert.match(scena, /if \(inCorso\) \{ chiamata = true; return; \}/);
    assert.match(scena, /inCorso = true; try \{ mosso = passo\(dt\); \} finally \{ inCorso = false; \}/);
});

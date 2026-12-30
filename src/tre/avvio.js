/**
 * LA SCACCHIERA IN 3D: L'AGGANCIO (22.12.2026)
 *
 * Il titolare: «vorrei crearlo i scacchi in 3d con la regia: camera, suoni,
 * movimento luce».
 *
 * La scacchiera piatta resta sotto, invisibile, e continua a comandare: regole, tocchi,
 * tastiera, lettori di schermo, online. La scena in 3D la guarda e la mette in scena.
 * Cosi' il 3D non puo' rompere il gioco: se la scheda video non c'e', se il file non
 * arriva o se il dispositivo e' lento, si torna alla scacchiera piatta e si gioca.
 *
 * main.js carica questo file quando il gioco e' gia' pronto; three.js e le forme dei
 * pezzi (circa 900 KB compressi) si scaricano solo da qui, solo se il 3D e' acceso.
 * Finche' non arrivano, al posto della scena c'e' una sua foto: ui/foto.js.
 */

import { chess, state, dragState, squareElementsMap } from '../core/state.js';
import { showToast } from '../core/utils.js';
import { setOcchio } from '../ui/board.js';
import { setRegistaSuoni } from '../core/sound.js';
import { setFinaleDiScena } from '../ui/gameover.js';
import { postoNelMenu, smettiDiAspettare, togliFoto, tornaPiatta } from '../ui/foto.js';
import { traduci } from '../lingue/lingua.js';

const CHIAVE = 'zerouno_3d';
const SEGNI = { scelto: '.selected', ultima: '.last-move', mossa: '.valid-move', presa: '.valid-capture', scacco: '.in-check', aiuto: '.segno-aiuto', pericolo: '.segno-pericolo', fuoco: '.keyboard-focus, .drag-hover' };
const PASSO_MENU_MS = 2600;
const MENU_SOLO_MS = 4 * 60 * 1000;   // dopo quattro minuti senza nessuno la sfilata del menu si ferma
/**
 * Ogni pagina del menu ha la sua inquadratura (RIPRESE, in ui/posa.js). La home le gira una dopo l'altra;
 * Gioca guarda re e donna; Impara dall'alto, dove le mosse si leggono; Info il re chiuso della partita finita 0–1.
 */
const RIPRESA_DI = { home: null, gioca: 1, computer: 1, amico: 1, impara: 2, info: 4 };

let scena = null, tela = null, arrivo = null, osservatore = null, fallita = false;
let inVista = null;                 // vero se chi guarda vede la scena, falso se vede la scacchiera piatta, null finche' non e' pronta
let giro = 0;                       // ogni accensione e ogni spegnimento ha il suo numero: chi arriva tardi lo vede e si ferma
let sfilata = null;                 // la partita del menu: { quadri, n, orologio, info }
let paginaMostrata = null, fineAperta = false, faPosto = false;
/** Quanto prima della pagina di fine partita la camera comincia a farle posto. */
const POSTO_MS = 1500;
let puntatore = { x: 0, y: 0, mouse: false }, finaleAperto = null, raddrizza = null, ultimoGesto = performance.now();

const meno = window.matchMedia('(prefers-reduced-motion: reduce)');
const calmo = () => meno.matches;

/* ------------------------------------------------------------------ */
/* Acceso o spento                                                      */
/* ------------------------------------------------------------------ */

/** La scelta di chi gioca; senza una scelta il 3D parte, se non si sta risparmiando traffico. */
export function vuoleIl3D(memoria = localStorage, rete = navigator.connection) {
    try {
        const scelto = memoria.getItem(CHIAVE);
        if (scelto === '1') return true;
        if (scelto === '0') return false;
    } catch { /* memoria chiusa: vale la regola qui sotto */ }
    return !(rete && rete.saveData);
}

function ricorda(si) { try { localStorage.setItem(CHIAVE, si ? '1' : '0'); } catch { /* pazienza */ } }

/** Senza scheda video la prossima volta la pagina nasce con la scacchiera piatta (lo legge la testa di index.html). A ogni visita si riprova. */
function segnaSenza(si) { try { if (si) localStorage.setItem(CHIAVE + '_senza', '1'); else localStorage.removeItem(CHIAVE + '_senza'); } catch { /* pazienza */ } }

/**
 * La prima volta puo' essere colpa di un altro programma aperto: alla prossima visita si riprova.
 * Alla seconda si crede al dispositivo, e la scacchiera piatta resta (22.12.2026: bastava un
 * lavoro pesante accanto, e il 3D spariva per sempre).
 */
export function lentoDiNuovo(memoria = localStorage) {
    try {
        if (memoria.getItem(CHIAVE + '_lento')) return true;
        memoria.setItem(CHIAVE + '_lento', '1');
    } catch { /* memoria chiusa: si riprova ogni volta */ }
    return false;
}

function disegnaTasto() {
    const btn = document.getElementById('treToggleBtn');
    if (!btn) return;
    const acceso = Boolean(arrivo) && !fallita;
    btn.setAttribute('aria-pressed', acceso ? 'true' : 'false');
    const pronta = Boolean(tela) && tela.dataset.pronta === '1';
    document.getElementById('treToggleLabel').textContent = traduci(!acceso ? 'Scacchiera in 3D spenta' : pronta ? 'Scacchiera in 3D accesa' : 'Scacchiera in 3D: un momento…');
}

/** Uno di fronte all'altro il telefono sta piatto sul tavolo: li' serve la scacchiera piatta. */
const siPuo = () => document.body.dataset.faccia !== '1';

/** Mostra la scena o la scacchiera piatta, secondo com'e' la partita adesso. Finche' la scena non e' pronta decide ui/foto.js. */
function scegliVeduta() {
    if (!scena || tela.dataset.pronta !== '1') return false;
    const si = siPuo();
    if (inVista === si) return si;
    inVista = si;
    if (si) document.documentElement.dataset.tre = '1'; else delete document.documentElement.dataset.tre;
    setOcchio(si ? (x, y) => scena.casaSotto(x, y, quantoSenso) : null);
    scena.mostra(si && !document.hidden);
    if (si) misura();
    return si;
}

/* ------------------------------------------------------------------ */
/* Leggere la scacchiera vera                                           */
/* ------------------------------------------------------------------ */

function leggi() {
    const posizione = {}, segni = {};
    for (const k of Object.keys(SEGNI)) segni[k] = [];
    for (const casa of squareElementsMap.values()) {
        const nome = casa.dataset.square, chiave = casa.querySelector('.piece-layer').dataset.pieceKey;
        if (!nome) continue;
        if (chiave) posizione[nome] = chiave;
        for (const [k, quale] of Object.entries(SEGNI)) if (casa.matches(quale)) segni[k].push(nome);
    }
    const r = state.review, gioco = r ? r.game : chess, contro = state.gameMode !== 'local';
    return {
        posizione, segni,
        ultima: r ? { from: r.from, to: r.to } : state.lastMoveSquares,
        turno: gioco.turn(), basso: state.boardOrientation, mosse: r ? r.ply : chess.history().length,
        vista: 'partita', tema: document.documentElement.dataset.boardTheme || 'classic',
        mia: !contro || gioco.turn() !== state.playerColor, rivedi: Boolean(r)
    };
}

const nelMenu = () => document.body.dataset.vista === 'menu';
const schermoIntero = () => document.documentElement.dataset.intero === '1';
/** La pagina di fine partita e' aperta (ui/gameover.js). */
const nellaFine = () => document.body.dataset.fine === '1';

function aggiorna() { if (scegliVeduta()) racconta(); }

/** Porta nella scena quello che c'e' adesso: una pagina del menu, o la partita. */
function racconta() {
    // Si apre o si chiude la pagina della fine. Anche per andare nel menu: la' la scena deve tornare a muoversi
    if (nellaFine() !== fineAperta) { fineAperta = nellaFine(); faPosto = false; scena.sipario(fineAperta); if (!nelMenu()) misura(); }
    if (nelMenu()) {
        const pagina = document.body.dataset.pagina || 'home', nuova = pagina !== paginaMostrata;
        paginaMostrata = pagina;
        if (nuova) misura();
        avviaSfilata();
        scena.regia.pagina(RIPRESA_DI[pagina] ?? null);
        return;
    }
    paginaMostrata = null;
    fermaSfilata();
    // Le faceva posto, ma la mossa e' stata annullata o e' cominciata un'altra partita
    if (faPosto && !state.matchEnded) { faPosto = false; misura(); }
    scena.aggiorna(leggi());
    if (!dragState.isDraggingVisual) scena.trascina(null);
    mostraRaddrizza();
}

/* ------------------------------------------------------------------ */
/* La partita del menu                                                  */
/* ------------------------------------------------------------------ */

function mostraQuadro() {
    const info = paginaMostrata === 'info', q = info ? sfilata.info : sfilata.quadri[Math.min(sfilata.n, sfilata.quadri.length - 1)];
    scena.aggiorna({ posizione: q.posizione, ultima: q.ultima, turno: q.turno, mosse: info ? sfilata.quadri.length : sfilata.n, basso: 'w', vista: 'menu', mia: true, rivedi: false, tema: document.documentElement.dataset.boardTheme || 'classic', segni: { ultima: q.ultima.from ? [q.ultima.from, q.ultima.to] : [] } });
}
function avviaSfilata() {
    if (!sfilata) return;
    if (!sfilata.orologio) {
        // Si comincia dalla posizione che c'e' nella foto dell'apertura. Con «meno movimento» si resta li'
        sfilata.n = 0;
        if (!calmo()) sfilata.orologio = setInterval(() => {
            if (document.hidden) return;
            if (performance.now() - ultimoGesto > MENU_SOLO_MS) { scena.mostra(false); return; }
            // Nella pagina Info la partita e' finita: la sfilata aspetta
            if (paginaMostrata === 'info') return;
            sfilata.n = sfilata.n + 1 < sfilata.quadri.length + 3 ? sfilata.n + 1 : 0;
            if (sfilata.n < sfilata.quadri.length) mostraQuadro();
        }, PASSO_MENU_MS);
    }
    mostraQuadro();
}
function fermaSfilata() { if (sfilata && sfilata.orologio) { clearInterval(sfilata.orologio); sfilata.orologio = null; } }

/* ------------------------------------------------------------------ */
/* Dove sta la scacchiera nella pagina                                  */
/* ------------------------------------------------------------------ */

function misura() {
    if (!scena || document.documentElement.dataset.tre !== '1') return;
    const r = tela.getBoundingClientRect();
    const largo = window.matchMedia('(min-width: 900px)').matches;
    let s;
    const fine = (nellaFine() || faPosto) && !nelMenu();
    if (fine) s = postoDelFinale(r);
    else if (nelMenu()) s = postoNelMenu(r);
    else {
        // I nomi stanno agli angoli e la scacchiera in prospettiva si stringe in alto: puo' salire fra loro
        const w = document.getElementById('boardWrapper').getBoundingClientRect();
        // A schermo intero la scacchiera arriva ai bordi: serve l'aria per la croce del re, e per il fianco della cornice
        const aria = schermoIntero() ? r.height : 0, m = Math.max(largo ? 6 : 2, schermoIntero() ? w.width * 0.012 : 0);
        s = { left: w.left + m, right: w.right - m, top: Math.max(r.top + Math.max(12, aria * 0.029), w.top - (largo ? 34 : schermoIntero() ? 1 : 6)), bottom: Math.min(r.bottom - Math.max(2, aria * 0.02), w.bottom + (largo ? 14 : 0)) };
    }
    scena.misura(r, s, schermoIntero() && r.width > r.height, fine);
}

/**
 * Il posto che la pagina della fine lascia alla scacchiera: sopra le parole sul telefono, accanto sul
 * computer. Vince quello dove il re a terra sta piu' grande.
 */
function postoDelFinale(r) {
    const velo = document.getElementById('gameOverModal'), corpo = velo.querySelector('.zu-fine__corpo'), chiusa = velo.classList.contains('hidden');
    // Prima che si apra la si mette in pagina senza farla vedere, il tempo di misurarla
    if (chiusa) velo.classList.add('zu-fine--misura');
    const c = corpo.getBoundingClientRect();
    // Mentre entrano, i pezzi della pagina sono ancora piu' in basso: si guarda dove andranno a stare
    const pezzi = [...corpo.querySelectorAll('.zu-fine__parole, .zu-video__schermo, .zu-via')].filter((e) => e.offsetWidth).map((e) => ({ left: c.left + e.offsetLeft, top: c.top + e.offsetTop }));
    const barra = corpo.querySelector('.zu-barra').offsetTop, cima = Math.max(r.top, 0) + 8;
    const sopra = { left: r.left, right: r.right, top: cima, bottom: Math.min(r.bottom, barra, ...pezzi.map((p) => p.top)) - 10 };
    const accanto = { left: r.left, right: Math.min(r.right, ...pezzi.map((p) => p.left)) - 12, top: cima, bottom: Math.min(r.bottom, barra) - 10 };
    if (chiusa) velo.classList.remove('zu-fine--misura');
    const quanto = (s) => Math.min((s.right - s.left) / 4.6, (s.bottom - s.top) / 3.6);
    const s = quanto(accanto) > quanto(sopra) ? accanto : sopra;
    return { ...s, bottom: Math.max(s.top + 80, s.bottom) };
}

/* ------------------------------------------------------------------ */
/* Il dito e il mouse                                                   */
/* ------------------------------------------------------------------ */

/**
 * Quanto ha senso una casa adesso: 2 = ci si puo' andare, 1 = c'e' un pezzo che si puo' muovere.
 * Un pezzo bloccato vale meno: la testa del re copre la casa del pedone davanti, e all'inizio
 * chi toccava il pedone prendeva il re, che non puo' andare da nessuna parte (22.12.2026).
 */
function quantoSenso(casa) {
    if (state.legalMovesForSelected.some((m) => m.to === casa)) return 2;
    const p = chess.get(casa);
    return !p || p.color !== chess.turn() ? 0 : chess.moves({ square: casa }).length ? 1 : 0.5;
}

function setupPuntatore(stanza) {
    const dita = new Map(); let gira = null, apertura = 0, chiesto = false, tocco = 0;
    const inPartita = () => inVista && !nelMenu();

    stanza.addEventListener('pointerdown', (e) => {
        // Sul computer, e a schermo intero, la scena riempie tutto: si gira anche dal legno vuoto. I comandi restano comandi
        if (!inPartita() || e.target.closest('.zu-menu, .zu-partita, .zu-piede, a, input')) return;
        if (!e.target.closest('#boardWrapper') && !schermoIntero() && !window.matchMedia('(min-width: 900px)').matches) return;
        scena.suono.sveglia(); scena.sveglia();
        if (finaleAperto) { finaleAperto(); return; }
        if (e.target.closest('#promotionOverlay, #matchmakingOverlay, #cartelloDentro, button')) return;
        dita.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (dita.size === 1) gira = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, va: false };
        if (dita.size === 2) { const [a, b] = [...dita.values()]; apertura = Math.hypot(a.x - b.x, a.y - b.y); gira = null; }
    });
    window.addEventListener('pointermove', (e) => {
        if (!inVista) return;
        puntatore = { x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse' };
        if (nelMenu()) return;
        if (dita.has(e.pointerId)) dita.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (dita.size === 2) {
            const [a, b] = [...dita.values()], ora = Math.hypot(a.x - b.x, a.y - b.y);
            if (apertura > 0 && ora > 0) scena.regia.zoom(apertura / ora); apertura = ora; scena.sveglia(); mostraRaddrizza(); return;
        }
        // Un pezzo in mano comanda lui; altrimenti chi trascina gira intorno alla scacchiera
        if (dragState.active) { gira = null; if (dragState.isDraggingVisual) scena.trascina(dragState.sourceSq, e.clientX, e.clientY); }
        else if (gira && dita.size === 1) {
            if (!gira.va && Math.hypot(e.clientX - gira.x0, e.clientY - gira.y0) > (e.pointerType === 'mouse' ? 8 : 16)) { gira.va = true; gira.x = e.clientX; gira.y = e.clientY; }
            if (gira.va) { scena.regia.gira((e.clientX - gira.x) * 0.006, (e.clientY - gira.y) * 0.004); scena.sveglia(); mostraRaddrizza(); }
            gira.x = e.clientX; gira.y = e.clientY;
        }
        if (!chiesto) { chiesto = true; requestAnimationFrame(() => { chiesto = false; mostraCursore(stanza, gira && gira.va); }); }
        scena.sveglia();
    });
    const via = (e) => {
        dita.delete(e.pointerId);
        if (gira && !gira.va && inPartita() && e.type === 'pointerup') { const ora = performance.now(); if (ora - tocco < 320 && !scena.casaSotto(e.clientX, e.clientY)) { scena.regia.rimetti(); mostraRaddrizza(); } tocco = ora; }
        gira = null; apertura = 0;
    };
    window.addEventListener('pointerup', via); window.addEventListener('pointercancel', via);
    stanza.addEventListener('wheel', (e) => { if (!inPartita() || !e.ctrlKey) return; e.preventDefault(); scena.regia.zoom(1 + e.deltaY * 0.004); scena.sveglia(); mostraRaddrizza(); }, { passive: false });
}

function mostraCursore(stanza, girando) {
    if (!puntatore.mouse || !scena) return;
    let c = 'default';
    if (girando || dragState.isDraggingVisual) c = 'grabbing';
    else {
        const casa = scena.casaSotto(puntatore.x, puntatore.y, quantoSenso);
        if (casa) for (const el of squareElementsMap.values()) if (el.dataset.square === casa) { if (el.matches('.playable-piece, .valid-move, .valid-capture')) c = 'pointer'; break; }
    }
    stanza.style.setProperty('--tre-cursore', c);
}

function mostraRaddrizza() {
    if (!raddrizza) return;
    raddrizza.hidden = !(scena && !nelMenu() && scena.regia.girata);
    // Chi ha solo ingrandito ha gia' la scacchiera dritta
    if (!raddrizza.hidden) scriviRaddrizza(scena.regia.storta ? 'Raddrizza| la scacchiera' : 'Vedi tutta| la scacchiera');
}

/** Sul telefono in piedi si vedono solo le parole prima della riga dritta: il posto e' poco (styles.css, sezione 17). */
function scriviRaddrizza(frase) {
    if (raddrizza.dataset.dice === frase) return;
    raddrizza.dataset.dice = frase;
    const [parole, coda] = traduci(frase).split('|');
    const scritta = document.createElement('span'), resto = document.createElement('span');
    resto.className = 'zu-lunga'; resto.textContent = coda;
    scritta.append(parole, resto); raddrizza.replaceChildren(scritta);
}

/* ------------------------------------------------------------------ */
/* Nascita e fine della scena                                           */
/* ------------------------------------------------------------------ */

async function accendi() {
    if (arrivo) return arrivo;
    fallita = false;
    const mio = ++giro;
    arrivo = (async () => {
        tela = document.createElement('canvas'); tela.id = 'tre'; tela.setAttribute('aria-hidden', 'true');
        // Sopra la foto dell'apertura: ci entra in dissolvenza
        document.getElementById('treFoto').after(tela);
        const [{ creaScena }, { preparaImmortale, finaleZeroAUno }] = await Promise.all([import('./scena.js'), import('./immortale.js')]);
        if (mio !== giro) return null;
        const forzato = new URLSearchParams(location.search).get('livello3d');
        const nuova = await creaScena({
            tela, calmo, suoniAccesi: () => state.soundEnabled, livello: forzato === null ? undefined : Number(forzato),
            // Dalla seconda volta si ricorda: altrimenti ogni volta che apre il gioco lo rivede andare a scatti
            troppoLento: () => { spegni(); fallita = true; if (lentoDiNuovo()) ricorda(false); disegnaTasto(); showToast('Qui la scacchiera in 3D va a scatti: metto quella piatta. La riaccendi dalle impostazioni.'); }
        });
        if (mio !== giro) { nuova.spegni(); return null; }
        scena = nuova; sfilata = { quadri: preparaImmortale(), info: finaleZeroAUno(), n: 0, orologio: null }; paginaMostrata = null;
        tela.addEventListener('webglcontextlost', (e) => { e.preventDefault(); spegni(); fallita = true; disegnaTasto(); });

        // Prima si disegna tutto di nascosto, poi si mostra: niente scatti in vista
        tela.dataset.pronta = '';
        scena.mostra(false);
        misura(); racconta();
        await scena.scalda();
        if (mio !== giro) return null;
        segnaSenza(false);
        // Intanto puo' essere cominciata una partita: si rilegge tutto. La partita del menu parte adesso
        tela.dataset.pronta = '1';
        smettiDiAspettare(); fermaSfilata(); aggiorna();
        // La foto resta sotto finche' la scena non l'ha coperta
        const copri = () => { if (mio !== giro) return; if (inVista && scena.regia.taglio > 0.01) requestAnimationFrame(copri); else togliFoto(); };
        copri();

        osservatore = new MutationObserver(aggiorna);
        osservatore.observe(document.getElementById('chessboard'), { subtree: true, attributes: true, attributeFilter: ['class', 'data-piece-key', 'data-square'] });
        osservatore.observe(document.body, { attributes: true, attributeFilter: ['data-vista', 'data-pagina', 'data-faccia', 'data-fine'] });
        osservatore.observe(document.documentElement, { attributes: true, attributeFilter: ['data-board-theme'] });
        // Entrando e uscendo dallo schermo intero la scacchiera cambia posto, non sempre misura
        misuratoreIntero = new MutationObserver(misura);
        misuratoreIntero.observe(document.documentElement, { attributes: true, attributeFilter: ['data-intero'] });
        misuratore = new ResizeObserver(misura);
        for (const el of [tela, document.getElementById('boardWrapper'), document.getElementById('vistaMenu')]) misuratore.observe(el);

        // I suoni del gioco li fa la scena, quando il legno tocca il legno. I messaggi restano come sono
        setRegistaSuoni((tipo) => inVista && tipo !== 'messaggio' && scena.suono.stato === 'running');
        setFinaleDiScena(finale, () => { if (scena) scena.guarda(); });
        return scena;
    })().catch((err) => {
        if (mio !== giro) return null;
        console.warn('Scacchiera in 3D non disponibile:', err.message);
        if (/scheda video|WebGL/i.test(err.message)) segnaSenza(true);
        spegni(); fallita = true;
        return null;
    }).finally(disegnaTasto);
    disegnaTasto();
    return arrivo;
}

let misuratore = null, misuratoreIntero = null;

function spegni() {
    giro++;
    fermaSfilata(); sfilata = null;
    for (const chi of [osservatore, misuratore, misuratoreIntero]) if (chi) chi.disconnect();
    osservatore = misuratore = misuratoreIntero = null;
    delete document.documentElement.dataset.tre; togliFoto(); inVista = null;
    setOcchio(null); setRegistaSuoni(null); setFinaleDiScena(null);
    if (finaleAperto) finaleAperto();
    const vecchia = scena; scena = null; arrivo = null;
    if (vecchia) vecchia.spegni();
    if (tela) tela.remove(); tela = null;
    if (raddrizza) raddrizza.hidden = true;
}

/**
 * Il finale: cade il re, la camera fa posto alla pagina, poi la pagina entra. Uno dopo l'altro. Un tocco salta l'attesa.
 * @returns {boolean} vero se la pagina la apre la scena, piu' tardi
 */
function finale({ vincitore, tono }, apri) {
    if (!inVista || nelMenu()) return false;
    // L'ultima mossa e' appena stata disegnata: si legge adesso, prima di mettere in scena la fine
    aggiorna();
    const quanto = scena.fine({ vincitore, esito: tono === 'vinto' ? 'vinta' : tono === 'perso' ? 'persa' : 'pari' });
    if (!quanto) return false;
    // Con «meno movimento» la camera non viaggia: cambia posto quando arriva la pagina
    const posto = calmo() ? 0 : setTimeout(() => { if (state.matchEnded) { faPosto = true; misura(); } }, Math.max(0, quanto - POSTO_MS));
    const orologio = setTimeout(() => finaleAperto && finaleAperto(), quanto);
    finaleAperto = () => { clearTimeout(orologio); clearTimeout(posto); finaleAperto = null; apri(); if (faPosto && !nellaFine()) { faPosto = false; misura(); } };
    return true;
}

export function setupTre() {
    const btn = document.getElementById('treToggleBtn'), wrapper = document.getElementById('boardWrapper');
    if (!btn || !wrapper || !window.WebGL2RenderingContext) { tornaPiatta(); return; }
    btn.classList.remove('hidden');
    btn.addEventListener('click', () => {
        if (arrivo) { spegni(); ricorda(false); disegnaTasto(); } else { ricorda(true); accendi().then((s) => { if (!s && fallita) showToast('Non riesco ad accendere la scacchiera in 3D: resta quella piatta.'); }); }
    });

    raddrizza = document.createElement('button');
    raddrizza.type = 'button'; raddrizza.id = 'treRaddrizza'; raddrizza.className = 'zu-btn zu-btn--secondario'; raddrizza.hidden = true;
    scriviRaddrizza('Raddrizza| la scacchiera');
    raddrizza.addEventListener('click', () => { if (scena) { scena.regia.rimetti(); scena.sveglia(); } raddrizza.hidden = true; });
    // Sta sulla riga del proprio nome, non sopra i pezzi
    document.querySelector('.zu-posto--basso').append(raddrizza);

    setupPuntatore(document.querySelector('.zu-app'));
    document.addEventListener('visibilitychange', () => { if (scena) scena.mostra(!document.hidden && Boolean(inVista)); });
    window.addEventListener('resize', misura);
    // Il primo tocco qualunque sveglia l'audio: i browser non lo permettono prima
    document.addEventListener('pointerdown', () => { if (scena) scena.suono.sveglia(); }, { capture: true });
    for (const gesto of ['pointerdown', 'pointermove', 'keydown']) document.addEventListener(gesto, () => {
        const fermi = performance.now() - ultimoGesto > MENU_SOLO_MS; ultimoGesto = performance.now();
        if (fermi && inVista) scena.mostra(!document.hidden);
    }, { capture: true, passive: true });

    disegnaTasto();
    if (vuoleIl3D()) accendi(); else tornaPiatta();
    // Per le prove
    window.__tre = { get scena() { return scena; }, accendi, spegni };
}

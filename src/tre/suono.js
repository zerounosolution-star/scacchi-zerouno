/**
 * I SUONI DEL LEGNO
 *
 * Nessun file audio: ogni colpo si costruisce sul momento, come succede davvero.
 * Un pezzo che tocca la scacchiera fa vibrare due legni: il suo (acuto, corto) e la
 * tavola (basso, appena piu' lungo). Un re pesa piu' di un pedone, e si sente. Ogni
 * colpo e' un po' diverso dall'altro, e arriva dalla casa dove il pezzo si posa.
 *
 * `costruisci(contesto)` accetta anche un OfflineAudioContext: cosi' le prove misurano
 * i suoni senza doverli ascoltare.
 */

/** Quanto pesa ogni pezzo: abbassa il suono e lo allunga un poco. */
const PESO = { P: 0, N: 0.42, B: 0.38, R: 0.62, Q: 0.86, K: 1 };

export function costruisci(ctx) {
    const uscita = ctx.createGain(); uscita.gain.value = 0.9;
    const freno = ctx.createDynamicsCompressor();
    freno.threshold.value = -10; freno.ratio.value = 6; freno.attack.value = 0.002; freno.release.value = 0.12;
    uscita.connect(freno).connect(ctx.destination);

    // La stanza: piccola, col legno e i libri. Una coda di 0,9 secondi che perde gli acuti
    const eco = ctx.createConvolver(), n = Math.floor(ctx.sampleRate * 0.9), imp = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
        const d = imp.getChannelData(c); let basso = 0;
        for (let i = 0; i < n; i++) {
            const t = i / ctx.sampleRate, k = Math.min(1, 0.30 + t * 1.1);
            basso += ((Math.random() * 2 - 1) - basso) * (1 - k * 0.82);
            d[i] = t < 0.008 ? 0 : basso * Math.exp(-t * 7.2);
        }
        for (const [ms, f] of [[11, 0.5], [17, 0.4], [23, 0.34], [31, 0.26]]) d[Math.floor((ms + c * 1.7) * ctx.sampleRate / 1000)] += f;
    }
    eco.buffer = imp;
    const ritorno = ctx.createGain(); ritorno.gain.value = 0.34; eco.connect(ritorno).connect(uscita);

    // Un secondo di rumore, usato da tutti
    const rumore = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    { const d = rumore.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

    const vario = (v, q = 0.04) => v * (1 + (Math.random() * 2 - 1) * q);

    function posto(pan, stanza) {
        const g = ctx.createGain(), p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
        g.connect(p); p.connect(uscita);
        const s = ctx.createGain(); s.gain.value = stanza; p.connect(s).connect(eco);
        return g;
    }
    function nota(dove, t, hz, forza, coda, tipo = 'sine', cala = 1) {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type = tipo;
        o.frequency.setValueAtTime(hz, t); if (cala !== 1) o.frequency.exponentialRampToValueAtTime(hz * cala, t + coda);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(forza, t + 0.0012); g.gain.exponentialRampToValueAtTime(0.0001, t + coda);
        o.connect(g).connect(dove); o.start(t); o.stop(t + coda + 0.02);
    }
    function soffio(dove, t, { hz, q = 1, forza, sale = 0.001, coda, tipo = 'bandpass', fino = hz }) {
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = rumore; s.loop = true;
        f.type = tipo; f.Q.value = q; f.frequency.setValueAtTime(hz, t); f.frequency.exponentialRampToValueAtTime(fino, t + sale + coda);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(forza, t + sale); g.gain.exponentialRampToValueAtTime(0.0001, t + sale + coda);
        s.connect(f).connect(g).connect(dove); s.start(t, Math.random() * 0.8); s.stop(t + sale + coda + 0.02);
    }

    /** Legno su legno. forza 0..1, peso 0 (pedone) .. 1 (re), feltro: quanto e' morbida la base. */
    function colpo(t, { forza = 0.7, peso = 0.3, pan = 0, feltro = 0.5 } = {}) {
        const d = posto(pan, 0.30 + 0.25 * forza), giu = 1 - 0.30 * peso, f = forza * 0.78;
        soffio(d, t, { hz: vario(3400 * giu), q: 0.8, forza: f * (0.55 - 0.30 * feltro), coda: 0.006 });
        soffio(d, t, { hz: vario(1250 * giu), q: 1.6, forza: f * 0.55, coda: 0.018 });
        for (const [hz, a, coda] of [[432, 0.74, 0.075], [838, 0.58, 0.050], [1390, 0.34, 0.032], [2110, 0.17 * (1.4 - feltro), 0.019]]) nota(d, t, vario(hz * giu), f * a, coda * (1 + 0.4 * peso));
        // La tavola risponde: e' quella che da' il corpo
        nota(d, t, vario(168 - 34 * peso, 0.02), f * (0.70 + 0.35 * peso), 0.13 + 0.06 * peso, 'sine', 0.86);
        nota(d, t + 0.001, vario(262 - 30 * peso, 0.02), f * 0.32, 0.09);
    }

    /** Un accordo tenuto, scuro, che si apre e si richiude: per lo scacco e per il finale. */
    function corda(t, voci, { forza = 0.1, sale = 0.5, tiene = 0.4, scende = 1.4, luce = 700, pan = 0 } = {}) {
        const d = posto(pan, 0.9), f = ctx.createBiquadFilter(), g = ctx.createGain();
        f.type = 'lowpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(luce * 0.35, t); f.frequency.linearRampToValueAtTime(luce, t + sale); f.frequency.linearRampToValueAtTime(luce * 0.25, t + sale + tiene + scende);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(forza, t + sale); g.gain.setValueAtTime(forza, t + sale + tiene); g.gain.exponentialRampToValueAtTime(0.0001, t + sale + tiene + scende);
        f.connect(g).connect(d);
        for (const hz of voci) for (const s of [-4, 3]) {
            const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = s; o.connect(f); o.start(t); o.stop(t + sale + tiene + scende + 0.05);
        }
    }

    const suoni = {
        posa: (t, o) => colpo(t, { forza: o.forza ?? 0.72, peso: PESO[o.tipo] ?? 0.3, pan: o.pan }),
        alza: (t, o) => { const d = posto(o.pan, 0.15); soffio(d, t, { hz: 1900, q: 1.1, forza: 0.035, sale: 0.012, coda: 0.045 }); nota(d, t, vario(620), 0.03, 0.03); },
        striscia: (t, o) => { const d = posto(o.pan, 0.15); soffio(d, t, { hz: 640, fino: 1050, q: 0.9, forza: 0.050, sale: 0.05, coda: o.dura ?? 0.2 }); },
        // La presa: due legni che si toccano, poi quello che arriva si posa
        presa: (t, o) => {
            const d = posto(o.pan, 0.45), p = PESO[o.tipo] ?? 0.3, q = PESO[o.presa] ?? 0.3, f = 0.27 + 0.20 * q;
            soffio(d, t, { hz: 4200, q: 0.7, forza: f * 0.75, coda: 0.007 });
            for (const [hz, a, c] of [[980, 0.55, 0.040], [1710, 0.42, 0.030], [2650, 0.25, 0.020], [3900, 0.12, 0.012]]) nota(d, t, vario(hz * (1 - 0.25 * q)), f * a, c);
            colpo(t + 0.055, { forza: 0.72 + 0.2 * q, peso: p, pan: o.pan });
        },
        // Il pezzo preso si posa a lato: lontano, piano
        aLato: (t, o) => colpo(t, { forza: 0.30, peso: PESO[o.tipo] ?? 0.2, pan: o.pan, feltro: 0.8 }),
        scacco: (t, o) => {
            const d = posto(o.pan * 0.5, 0.7); nota(d, t, 74, 0.55, 0.55, 'sine', 0.62);
            corda(t + 0.02, [110, 116.54, 164.81], { forza: 0.055, sale: 0.16, tiene: 0.12, scende: 0.95, luce: 900 });
        },
        promozione: (t, o) => { corda(t, [220, 277.18, 329.63, 440], { forza: 0.045, sale: 0.35, tiene: 0.15, scende: 1.2, luce: 1500, pan: o.pan * 0.4 }); },
        sipario: (t) => { const d = posto(0, 0.8); soffio(d, t, { hz: 180, fino: 520, q: 0.5, forza: 0.050, sale: 0.9, coda: 1.1 }); corda(t + 0.1, [82.41, 123.47, 164.81], { forza: 0.030, sale: 0.9, tiene: 0.2, scende: 1.5, luce: 480 }); },
        // Il re cade: il corpo, due rimbalzi, poi rotola
        caduta: (t, o) => {
            colpo(t, { forza: 1, peso: 1, pan: o.pan, feltro: 0 }); colpo(t + 0.17, { forza: 0.42, peso: 0.7, pan: o.pan, feltro: 0.1 }); colpo(t + 0.27, { forza: 0.20, peso: 0.5, pan: o.pan, feltro: 0.2 });
            const d = posto(o.pan, 0.4); soffio(d, t + 0.30, { hz: 420, fino: 240, q: 1.4, forza: 0.035, sale: 0.10, coda: 0.75 });
        },
        // Il finale: un tamburo lontano e un accordo che si apre se hai vinto, resta scuro se hai perso
        finale: (t, o) => {
            const d = posto(0, 1); nota(d, t, 62, 0.85, 1.5, 'sine', 0.55); soffio(d, t, { hz: 120, q: 0.7, forza: 0.18, sale: 0.004, coda: 0.30, tipo: 'lowpass' });
            const voci = o.esito === 'vinta' ? [110, 164.81, 220, 277.18, 329.63] : o.esito === 'persa' ? [98, 146.83, 196, 233.08] : [110, 164.81, 220, 246.94];
            corda(t + 0.35, voci, { forza: 0.060, sale: 1.3, tiene: 1.3, scende: 2.6, luce: o.esito === 'vinta' ? 1500 : 700 });
        },
        orologio: (t, o) => { const d = posto(o.pan ?? 0.2, 0.25); soffio(d, t, { hz: o.pari ? 2500 : 2100, q: 7, forza: 0.09, coda: 0.018 }); nota(d, t, o.pari ? 1180 : 990, 0.018, 0.02); }
    };
    return { suoni, uscita };
}

/** Il regista dei suoni dentro il gioco: nasce al primo tocco, come vogliono i browser. */
export function creaSuono({ acceso }) {
    let ctx = null, banco = null;
    function pronto() {
        if (!ctx) {
            const Contesto = window.AudioContext || window.webkitAudioContext;
            if (!Contesto) return false;
            try { ctx = new Contesto({ latencyHint: 'interactive' }); banco = costruisci(ctx); } catch { ctx = null; return false; }
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return true;
    }
    return {
        sveglia() { if (acceso()) pronto(); },
        /** @param {string} nome  @param {object} [o]  @param {number} [fra] secondi da adesso */
        suona(nome, o = {}, fra = 0) {
            if (!acceso() || !ctx || ctx.state !== 'running') return;
            try { banco.suoni[nome](ctx.currentTime + 0.004 + fra, { pan: 0, ...o }); } catch { /* si gioca in silenzio */ }
        },
        dormi() { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); },
        get stato() { return ctx ? ctx.state : 'spento'; }
    };
}

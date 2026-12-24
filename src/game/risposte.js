/**
 * LE RISPOSTE DEL COMPUTER
 *
 * Il titolare, 24.12.2026, dal telefono e contro il computer: «i messaggi non ci
 * sono piu'». C'erano solo giocando con una persona: chi gioca contro il computer
 * non poteva saperlo. Adesso sul telefono il tasto c'e' in tutte e due le partite.
 *
 * Qui il computer fa la parte dell'altro giocatore: legge, e dopo un momento
 * risponde con una frase delle nostre. Non comincia mai lui. E' una posta come
 * quella di online/firestore.js (vedi creaConversazione), ma senza rete: dal
 * telefono non esce niente, e non resta niente da nessuna parte.
 */

/** Cosa risponde a ogni frase: codici di online/messaggi.js. Mai una faccia che ride a chi sta perdendo (revisione dei testi, 24.12.2026). */
export const RISPOSTE = Object.freeze({
    ciao: 'ciao',
    buonapartita: 'buonapartita',
    bellamossa: 'grazie',
    cipenso: 'pollice',
    sonofregato: 'stupore',
    failamossa: 'cipenso',
    cosaaspetti: 'cipenso',
    seiancorali: 'pollice',
    tornosubito: 'pollice',
    bengiocato: 'grazie',
    allaprossima: 'allaprossima',
    grazie: 'pollice',
    pollice: 'pollice',
    applauso: 'grazie',
    sorriso: 'sorriso',
    stupore: 'stupore',
    ops: 'ops',
    mano: 'mano'
});

/** Quanto ci mette a leggere: chi riceve prende un messaggio al secondo, e cosi' una risposta non ne copre un'altra. */
export const LEGGE_MS = 1000;

/** E poi a rispondere: subito sembrerebbe un'eco. */
export const RISPONDE_MS = 1200;

/**
 * @param {() => boolean} staPensando  vero mentre tocca al computer. «Fai la mossa!» puo' arrivare
 *                                     un attimo prima che muova: allora «Sto pensando» non e' piu' vero
 */
export function postaDelComputer(staPensando) {
    let dallaMia = () => {}, dallaSua = () => {};
    /** Il numero dell'ultima risposta. */
    let numero = 0;
    const sveglie = new Set();

    function fra(ms, fn) {
        const sveglia = setTimeout(() => {
            sveglie.delete(sveglia);
            fn();
        }, ms);
        sveglie.add(sveglia);
    }

    function risponde(codice) {
        const risposta = RISPOSTE[codice];
        if (risposta) dallaMia({ n: ++numero, frase: risposta === 'cipenso' && !staPensando() ? 'pollice' : risposta });
    }

    return {
        ascoltaMia(fn) {
            dallaMia = fn;
            fn({ n: numero });
            return () => { dallaMia = () => {}; };
        },
        ascoltaSua(fn) {
            dallaSua = fn;
            fn({ n: 0 });
            return () => { dallaSua = () => {}; };
        },
        apri: async () => {},
        prendi: async (n) => { dallaMia({ n }); },
        async metti(n, { frase }) {
            dallaSua({ n, frase });
            fra(LEGGE_MS, () => {
                dallaSua({ n });
                fra(RISPONDE_MS, () => risponde(frase));
            });
        },
        riprendi: async () => {},
        async chiudi() {
            for (const sveglia of sveglie) clearTimeout(sveglia);
            sveglie.clear();
        }
    };
}

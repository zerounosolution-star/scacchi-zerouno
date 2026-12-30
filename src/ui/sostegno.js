/**
 * IL SOSTEGNO, A OGNI PARTITA
 *
 * Richiesta del titolare, 1 dicembre 2026: «ad ogni partita proponi con un
 * messaggio chiaro e semplice: Scacchi di ZeroUno e' un'app gratuita, per
 * mantenerla tale aiutateci sostenendo il progetto iscrivendovi ai social
 * di ZeroUno Solution. Presenta con una bella grafica tutti i social e
 * l'utente sceglie da solo. Poi falli giocare regolarmente.»
 *
 * Quindi: un foglio con i quattro profili (gli stessi del sito), e un
 * bottone solo per andare avanti. Non obbliga a niente e non controlla
 * niente: chi tocca un social apre la sua pagina in una scheda nuova, la
 * partita resta dov'e'. Chi ne ha gia' aperto uno lo ritrova spuntato
 * (solo nel suo browser): e' un grazie, non una verifica.
 *
 * Quando compare (lo decide chi chiama, vedi main.js):
 * - contro il computer e in due sullo stesso schermo: prima della partita,
 *   e il computer aspetta a muovere finche' il foglio non si chiude;
 * - online con il mondo: mentre si cerca l'avversario, e si chiude da solo
 *   quando arriva;
 * - invito con un link: a chi invita dopo che ha mandato il link, a chi
 *   lo riceve prima di entrare.
 */

import { apriFoglio, chiudiFoglio, foglioAperto } from './fogli.js';
import { traduci } from '../lingue/lingua.js';

const ID = 'supportSheet';
const VISITATI_KEY = 'zerouno_social_visitati';

const TITOLO = 'Scacchi ZeroUno è gratis';

let dopo = null;

function leggiVisitati() {
    try {
        const elenco = JSON.parse(localStorage.getItem(VISITATI_KEY) || '[]');
        return Array.isArray(elenco) ? elenco.filter((x) => typeof x === 'string') : [];
    } catch (err) {
        return [];
    }
}

function segnaVisitato(nome) {
    try {
        const elenco = leggiVisitati();
        if (!elenco.includes(nome)) {
            elenco.push(nome);
            localStorage.setItem(VISITATI_KEY, JSON.stringify(elenco));
        }
    } catch (err) {
        // Senza memoria locale la spunta vale solo per questa visita
    }
}

function disegnaVisitati() {
    const visitati = leggiVisitati();
    document.querySelectorAll(`#${ID} .zu-social[data-social]`).forEach((link) => {
        if (visitati.includes(link.dataset.social)) link.dataset.visitato = '1';
        else delete link.dataset.visitato;
    });
}

/**
 * Mostra il foglio del sostegno.
 *
 * @param {object} [opzioni]
 * @param {string} [opzioni.titolo]     la frase grande (di solito quella fissa)
 * @param {string} [opzioni.etichetta]  il bottone per andare avanti
 * @param {() => void} [opzioni.poi]    cosa fare quando il foglio si chiude, in qualunque modo
 */
export function chiediSostegno({ titolo = TITOLO, etichetta = 'Inizia la partita', poi = null } = {}) {
    const titoloEl = document.getElementById('supportTitle');
    const bottone = document.getElementById('supportPlayBtn');
    if (titoloEl) titoloEl.textContent = traduci(titolo);
    if (bottone) bottone.textContent = traduci(etichetta);

    // Se era gia' aperto, il seguito vecchio si fa subito: non se ne perde nessuno
    if (foglioAperto(ID)) chiudiFoglio(ID, 'codice');

    dopo = poi;
    disegnaVisitati();
    apriFoglio(ID, {
        fuoco: 'supportPlayBtn',
        alChiudere: () => {
            const seguito = dopo;
            dopo = null;
            if (seguito) seguito();
        }
    });
}

/** Chiude il foglio senza far nulla in piu' (per esempio: l'avversario e' arrivato). */
export function chiudiSostegno() {
    chiudiFoglio(ID, 'codice');
}

export function setupSostegno() {
    const bottone = document.getElementById('supportPlayBtn');
    if (bottone) bottone.addEventListener('click', () => chiudiFoglio(ID, 'scelta'));

    document.querySelectorAll(`#${ID} .zu-social[data-social]`).forEach((link) => {
        link.addEventListener('click', () => {
            segnaVisitato(link.dataset.social);
            link.dataset.visitato = '1';
        });
    });
}

/**
 * L'ESITO DELLA PARTITA, DETTO A CHI HA GIOCATO
 *
 * Prima la finestra di fine partita diceva «Vittoria del Nero per
 * Abbandono» a tutti, anche a chi aveva il Nero e aveva appena vinto: la
 * persona doveva ricordarsi di che colore era per capire se festeggiare.
 * Ora la frase grande dice «Hai vinto!» o «Hai perso»; il colore resta
 * solo dove le persone sono due sullo stesso schermo.
 *
 * Funzioni pure: niente pagina, niente rete. Le prova tests/menu.test.mjs.
 */

/** Il perche' della fine, in parole di chi gioca. */
export const MOTIVI = Object.freeze({
    matto: 'Scacco matto',
    tempo: 'Tempo scaduto',
    abbandono: 'Per abbandono',
    stallo: 'Stallo: chi deve muovere non ha mosse',
    ripetizione: 'La stessa posizione per tre volte',
    cinquanta: 'Cinquanta mosse senza catture né pedoni mossi',
    materiale: 'Non restano pezzi per dare scacco matto',
    accordo: 'D\'accordo fra i giocatori',
    patta: 'Pari'
});

/**
 * La frase grande della fine partita.
 *
 * @param {object} p
 * @param {string} p.gameMode      'ai' | 'local' | 'online' | 'world-challenger'
 * @param {'w'|'b'} p.playerColor  il colore di chi guarda questo schermo
 * @param {boolean} [p.spectator]  chi guarda una partita altrui
 * @param {'w'|'b'|null} p.vincitore
 * @returns {string}
 */
export function titoloEsito({ gameMode, playerColor, spectator = false, vincitore }) {
    if (vincitore !== 'w' && vincitore !== 'b') return 'Patta';
    if (gameMode === 'local' || spectator) return vincitore === 'w' ? 'Vince il Bianco' : 'Vince il Nero';
    return vincitore === playerColor ? 'Hai vinto!' : 'Hai perso';
}

/** Per colorare il titolo: 'vinto', 'perso' o 'pari'. */
export function tonoEsito({ gameMode, playerColor, spectator = false, vincitore }) {
    if (vincitore !== 'w' && vincitore !== 'b') return 'pari';
    if (gameMode === 'local' || spectator) return 'vinto';
    return vincitore === playerColor ? 'vinto' : 'perso';
}

/**
 * La frase che si scrive nella stanza online, uguale per tutti e due:
 * ognuno la rilegge e la volge alla sua parte con vincitoreDaTitolo().
 */
export function titoloNeutro(vincitore) {
    if (vincitore === 'w') return 'Vince il Bianco';
    if (vincitore === 'b') return 'Vince il Nero';
    return 'Patta';
}

/**
 * Dal titolo scritto dall'altra parte, il vincitore.
 *
 * Capisce anche le frasi delle versioni precedenti del gioco («Vittoria
 * del Nero per Abbandono»), che chi non ha ancora aggiornato continua a
 * scrivere. Quello che non capisce resta null: meglio «Patta» detto
 * male che una vittoria inventata.
 */
export function vincitoreDaTitolo(titolo) {
    if (typeof titolo !== 'string') return null;
    if (!/vinc|vittoria/i.test(titolo)) return null;
    const bianco = /\bbianco\b/i.test(titolo);
    const nero = /\bnero\b/i.test(titolo);
    if (bianco === nero) return null;
    return bianco ? 'w' : 'b';
}

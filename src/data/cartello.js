/**
 * LO SPONSOR DELLE PARTITE
 *
 * Chi si legge nel cartello all'inizio di ogni partita (ui/cartello.js).
 *
 * Per cambiarlo si scrivono qui il nome, quello che fa in poche parole e il
 * suo sito. Un nome lungo va a capo da solo: due parole che devono restare
 * insieme si uniscono con \u00A0 («San\u00A0Gottardo»). In `servizioIn` quello
 * che fa nelle altre lingue: dove manca si legge l'italiano. Senza sponsor si
 * scrive `export const SPONSOR = null;`, e il cartello non compare.
 */

export const SPONSOR = Object.freeze({
    nome: 'ZeroUno Solution',
    servizio: 'AI e informatica',
    servizioIn: Object.freeze({ en: 'AI and IT services', fr: 'IA et informatique', de: 'KI und Informatik', es: 'IA e informática' }),
    sito: 'https://zerounosolution.com/'
});

/**
 * LE REGOLE DEL DATABASE E IL GIOCO DEVONO ANDARE D'ACCORDO
 *
 *   npm test
 *
 * Le regole in firebase/firestore.rules accettano solo cio' che il gioco
 * scrive davvero. Se un giorno il gioco comincia a scrivere un campo
 * nuovo, o una posizione in un'altra forma, le regole lo rifiuterebbero e
 * il gioco online si fermerebbe in silenzio. Queste prove non hanno
 * bisogno dell'emulatore: confrontano il codice del gioco con il testo
 * delle regole, e falliscono se i due si allontanano.
 *
 * Le prove vere delle regole, quelle che le mettono sotto attacco, sono in
 * firebase/regole.test.mjs e girano con `npm run regole`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ZeroUnoChessEngine } from '../src/engine/chess-engine.js';
import { isValidRoomCode } from '../src/online/lobby.js';
import { LOBBY_MAX_ROOMS } from '../src/config/app.config.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const regole = readFileSync(join(radice, 'firebase', 'firestore.rules'), 'utf8');
const gioco = readFileSync(join(radice, 'src', 'online', 'firestore.js'), 'utf8');

/** L'espressione scritta dentro una chiamata matches('...') delle regole, dopo un certo punto. */
function espressioneDopo(segnaposto) {
    const da = regole.indexOf(segnaposto);
    assert.ok(da >= 0, `nelle regole non trovo: ${segnaposto}`);
    const trovata = regole.slice(da).match(/matches\('([^']+)'\)/);
    assert.ok(trovata, `nessuna espressione dopo: ${segnaposto}`);
    return new RegExp(trovata[1]);
}

test('regole: ogni campo che il gioco scrive e\' fra quelli ammessi', () => {
    const ammessi = new Set(regole.match(/hasOnly\(\[([^\]]+)\]\)/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1)));
    assert.ok(ammessi.size >= 10, 'elenco dei campi ammessi non trovato nelle regole');

    // I campi scritti dal gioco: l'oggetto della stanza nuova, ogni updateDoc, la mossa e la fine (scriviSe)
    const scritti = new Set();
    const blocchi = [gioco.match(/const initialData = \{([\s\S]*?)\n    \};/)[1]];
    for (const [, corpo] of gioco.matchAll(/updateDoc\((?:matchDocRef|stanzaRef\([^)]*\)), \{([\s\S]*?)\}\);/g)) blocchi.push(corpo);
    blocchi.push(gioco.match(/\n        campi: \{\n([\s\S]*?)\n        \}/)[1]);
    blocchi.push(gioco.match(/const finita = \(titolo, motivo\) => \(\{([^}]*)\}\)/)[1].replace(/,/g, '\n'));
    assert.ok(blocchi.length >= 5, 'non trovo le scritture del gioco: il test non sta guardando niente');
    for (const blocco of blocchi) {
        for (const [, campo] of blocco.matchAll(/^\s*([a-zA-Z]+)\s*:/gm)) scritti.add(campo);
    }
    assert.ok(scritti.size >= 10, 'pochi campi trovati nel gioco: il test non sta guardando niente');

    const fuori = [...scritti].filter((c) => !ammessi.has(c));
    assert.deepEqual(fuori, [], `il gioco scrive campi che le regole rifiutano: ${fuori.join(', ')}`);
});

test('regole: a partita cominciata si scrive solo guardando prima nella stanza', () => {
    /*
     * Un updateDoc non confermato Firebase lo rispedisce da solo, anche dopo che l'altro
     * ha risposto: la sua mossa spariva. Ne restano due, che non fanno danni se partono
     * due volte: «sono ancora qui» di chi aspetta nella sala, e il sedersi al tavolo.
     */
    const usi = [...gioco.matchAll(/updateDoc\(\w+(?:\(\w+\))?, \{\s*(\w+)/g)].map((m) => m[1]);
    assert.deepEqual(usi, ['updatedAt', 'blackUid'], 'per tutto il resto c\'e\' scriviSe() dentro linea.consegna()');
    assert.equal(gioco.match(/updateDoc\(/g).length, usi.length, 'c\'e\' un updateDoc che questa prova non riconosce');
});

test('regole: ogni posizione che il motore puo\' scrivere passa il controllo delle regole', () => {
    const forma = espressioneDopo('function isFen');

    // Partite a caso, con un caso ripetibile: ogni posizione incontrata deve passare
    let seme = 20261120;
    const caso = () => { seme = (seme * 1103515245 + 12345) & 0x7fffffff; return seme / 0x7fffffff; };
    let viste = 0;
    let piuLunga = 0;

    for (let partita = 0; partita < 120; partita++) {
        const motore = new ZeroUnoChessEngine();
        for (let semimossa = 0; semimossa < 160 && !motore.game_over(); semimossa++) {
            const mosse = motore.moves({ verbose: true });
            const scelta = mosse[Math.floor(caso() * mosse.length)];
            const promozione = ['q', 'r', 'b', 'n'][Math.floor(caso() * 4)];
            assert.ok(motore.move({ from: scelta.from, to: scelta.to, promotion: promozione }));
            const fen = motore.fen();
            viste++;
            piuLunga = Math.max(piuLunga, fen.length);
            assert.ok(forma.test(fen), `posizione rifiutata dalle regole: ${fen}`);
        }
    }

    assert.ok(viste > 5000, `poche posizioni provate (${viste})`);
    assert.ok(piuLunga <= 100, `una posizione supera i 100 caratteri ammessi dalle regole (${piuLunga})`);
    // E il controllo non e' largo: cio' che non e' una posizione non passa
    for (const falsa of ['', 'ciao', '<img src=x onerror=alert(1)>', '8/8/8/8/8/8/8/8', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1']) {
        assert.ok(!forma.test(falsa), `passa come posizione: «${falsa}»`);
    }
});

test('regole: i codici stanza del gioco passano, e la sala e le regole usano la stessa forma', () => {
    const forma = espressioneDopo('allow create');

    // I codici come li costruisce generateRoomCode(): prefisso piu' quattro caratteri dell'alfabeto
    const alfabeto = gioco.match(/const chars = '([A-Z0-9]+)';/)[1];
    const prefisso = gioco.match(/let code = '([A-Z0-9]+)';/)[1];
    assert.ok(alfabeto.length >= 20, 'alfabeto dei codici non trovato');
    for (const c of alfabeto) {
        const codice = prefisso + c.repeat(4);
        assert.ok(forma.test(codice), `le regole rifiutano il codice ${codice}`);
        assert.ok(isValidRoomCode(codice), `la sala rifiuta il codice ${codice}`);
    }

    // Stessa idea di «codice ben fatto» nelle regole e nella sala
    for (const prova of ['ZU4819', 'ABCD', 'ABCD1234', 'zuab12', 'A', 'TROPPOLUNGO1', 'ZU AB', '<b>', '']) {
        assert.equal(forma.test(prova), isValidRoomCode(prova), `regole e sala non concordano su «${prova}»`);
    }
});

test('regole: l\'interruttore generale ferma i messaggi a tutti, anche a chi sta gia\' giocando', () => {
    assert.match(regole, /allow create: if accesi\(\)\s*&&/);
    assert.match(regole, /function siRiempie\(\) \{\s*return accesi\(\)\s*&&/);
});

test('regole: la sala chiede solo le stanze pubbliche, e ha l\'indice per farlo', () => {
    /*
     * Tre posti devono dire la stessa cosa: se il gioco chiede senza filtro le
     * regole rifiutano tutta la sala; se manca l'indice la rifiuta il database
     * vero (l'emulatore no: qui e' l'unico controllo).
     */
    const domanda = gioco.match(/const lobbyQuery = query\(matchesColRef, where\('(\w+)', '==', (\w+)\), orderBy\('(\w+)', '(\w+)'\), limit\(LOBBY_MAX_ROOMS\)\);/);
    assert.ok(domanda, 'la domanda della sala e\' scritta in un altro modo');
    const [, campo, valore, ordine, verso] = domanda;
    assert.deepEqual([campo, valore], ['isPrivate', 'false']);

    const elenco = regole.slice(regole.indexOf('allow list:'), regole.indexOf(';', regole.indexOf('allow list:')));
    assert.ok(elenco.includes(`resource.data.${campo} == ${valore}`), 'le regole non chiedono lo stesso filtro');
    const tetto = Number(elenco.match(/request\.query\.limit <= (\d+)/)[1]);
    assert.ok(LOBBY_MAX_ROOMS <= tetto, 'il gioco chiede piu\' stanze di quante ne permettano le regole');

    const { indexes } = JSON.parse(readFileSync(join(radice, 'firebase', 'firestore.indexes.json'), 'utf8'));
    assert.deepEqual(indexes, [{
        collectionGroup: 'chess_matches',
        queryScope: 'COLLECTION',
        fields: [{ fieldPath: campo, order: 'ASCENDING' }, { fieldPath: ordine, order: verso === 'desc' ? 'DESCENDING' : 'ASCENDING' }]
    }]);
});

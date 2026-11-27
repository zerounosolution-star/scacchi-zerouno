/**
 * TEST DELLE PROMESSE CHE IL GIOCO FA A CHI LO USA
 *
 *   npm test
 *
 * 27 novembre 2026. Sotto «Gioca nel mondo ora» c'era scritto «Se nessuno
 * e' in attesa, giochi contro uno sfidante AI». Faceva credere che ogni
 * tanto si trovi una persona vera.
 *
 * Non succede mai, e il codice lo dimostra: l'unica chiamata a
 * `createOnlineRoom` passa `true`, quindi ogni stanza nasce privata;
 * `findOrCreateWorldMatch` cerca solo stanze con `!r.isPrivate`, non ne
 * trova mai una, e finisce sempre su `startWorldChallengerMatch`.
 *
 * Il guasto da evitare e' il ritorno della promessa falsa, in qualunque
 * forma: basta una riscrittura distratta del testo.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');

const pagina = leggi('index.html');
const main = leggi('src/main.js');
const firestore = leggi('src/online/firestore.js');

test("promesse: nessuna stanza pubblica puo' nascere", () => {
    /*
     * Se un giorno qualcuno aggiunge un bottone che crea una stanza
     * pubblica, la riga sotto «Gioca nel mondo ora» torna vera e questa
     * prova deve essere rivista insieme al testo. Finche' l'unica
     * chiamata passa true, il testo deve dire la verita' di oggi.
     */
    const chiamate = [...main.matchAll(/createOnlineRoom\(([^)]*)\)/g)].map((m) => m[1].trim());
    assert.deepEqual(chiamate, ['true'], 'createOnlineRoom non e piu chiamata solo con true: rivedere il testo del Mondiale');
    assert.match(firestore, /!r\.isPrivate/, 'la ricerca della stanza non filtra piu le private');
});

test("promesse: sotto «Gioca nel mondo ora» non si promette una persona", () => {
    const inizio = pagina.indexOf('id="findWorldMatchNote"');
    assert.ok(inizio > 0, 'la riga sotto il bottone non esiste piu');
    const riga = pagina.slice(inizio, pagina.indexOf('</p>', inizio));

    assert.ok(!/nessuno/i.test(riga), 'e tornata la promessa «se nessuno e in attesa»');
    assert.match(riga, /sfidante AI/, 'la riga non dice che l avversario e l AI');
    assert.match(riga, /persona vera/, 'la riga non dice come si gioca con una persona vera');
    assert.match(riga, /2 Giocatori/, 'la riga non indica dove si invita una persona');
});

test("promesse: il contatore della sala conta solo le persone vere", () => {
    assert.match(firestore, /persone in attesa/, 'il contatore non parla di persone');
    const conteggio = firestore.slice(firestore.indexOf('const realRooms'));
    assert.match(
        conteggio.slice(0, 200),
        /state\.availableWaitingRooms\.length/,
        'il contatore somma anche gli sfidanti AI'
    );
    assert.match(firestore, /tag: 'AI'/, 'gli sfidanti AI non sono piu etichettati AI nella lista');
});

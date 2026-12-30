/**
 * TEST DELLE PROMESSE CHE IL GIOCO FA A CHI LO USA
 *
 *   npm test
 *
 * 27 novembre 2026. Sotto «Gioca nel mondo ora» c'era scritto «Se nessuno
 * e' in attesa, giochi contro uno sfidante AI»: faceva credere che ogni
 * tanto si trovasse una persona vera, e non succedeva mai (nessuna
 * stanza pubblica nasceva). La riga fu corretta per dire la verita'.
 *
 * 1 dicembre 2026. Adesso la persona vera si trova davvero: chi sceglie
 * «Online con il mondo» entra nella stanza di chi aspetta, o ne apre una
 * pubblica e aspetta lui. Le promesse da tenere ferme diventano:
 * - la stanza pubblica nasce solo dalla ricerca nel mondo, e l'invito a
 *   un amico resta privato;
 * - se nessuno arriva, il gioco lo dice e propone il computer, senza
 *   spacciarlo per una persona;
 * - il computer si chiama computer: niente nomi di persone inventate.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');

const pagina = leggi('index.html');
const main = leggi('src/main.js');
const firestore = leggi('src/online/firestore.js');
const attesa = leggi('src/ui/attesa.js');
const modes = leggi('src/game/modes.js');

test("promesse: la stanza pubblica nasce solo dalla ricerca nel mondo", () => {
    const aperture = [...firestore.matchAll(/apriStanza\(([^)]*)\)/g)].map((m) => m[1].trim());
    assert.ok(aperture.includes('false'), 'la ricerca nel mondo non apre piu una stanza pubblica');
    assert.ok(aperture.every((a) => ['isPrivate', 'false', 'Boolean(isPrivate'].includes(a)), 'apriStanza chiamata in un modo nuovo: ' + aperture.join(', '));

    const pubblica = firestore.slice(firestore.indexOf('async function apriStanzaPubblica'), firestore.indexOf('export async function findOrCreateWorldMatch'));
    assert.match(pubblica, /apriStanza\(false\)/, 'la stanza pubblica nasce altrove');

    // L'invito a un amico resta privato
    assert.match(main, /createOnlineRoom\(true\)/, 'l invito a un amico non e piu privato');
    assert.ok(!/createOnlineRoom\(false\)/.test(main), 'qualcuno apre stanze pubbliche fuori dalla ricerca');
});

test("promesse: se nessuno arriva, il gioco lo dice e propone il computer", () => {
    assert.match(attesa, /non c\\'è nessuno libero/, 'manca la frase onesta quando nessuno arriva');
    assert.match(attesa, /ATTESA_PRIMA_DI_PROPORRE_MS = 30 \* 1000/, 'il tempo prima di proporre il computer e cambiato');
    assert.match(pagina, /id="playAiInsteadBtn"[^>]*>Gioca contro il computer</, 'manca la proposta del computer');
    assert.match(pagina, /id="keepSearchingBtn"[^>]*>Continua a cercare</, 'manca la scelta di aspettare ancora');
    // La scelta del menu dice con chi si gioca: chi cerca in quel momento. Non promette che ci sia sempre
    assert.match(pagina, /Con chi cerca una partita adesso/, 'la scelta Online promette altro');
});

test("promesse: il computer si chiama computer", () => {
    assert.ok(!existsSync(join(radice, 'src/data/challengers.js')), 'sono tornati gli sfidanti con nomi di persona');
    assert.ok(!/WORLD_CHALLENGERS|startWorldChallengerMatch/.test(modes + main + firestore), 'qualcuno usa ancora gli sfidanti con nomi di persona');
    assert.match(modes, /`\$\{traduci\('Computer'\)\} · \$\{nomeLivello/, 'l avversario non si chiama piu «Computer»');
});

/**
 * IL FILTRO DEI NOMI (2 dicembre 2026)
 *
 * Online con il mondo due sconosciuti si vedono il nome: quelli offensivi
 * non si scelgono e non si mostrano. Qui le due meta' della prova: i nomi
 * che si devono fermare, e i nomi veri che devono passare (il filtro che
 * ferma «Cazzola» o «Negroni» fa piu' danno di quello che lascia passare).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nomeOffensivo, nomeAutomatico, NOME_NASCOSTO, NOME_RIFIUTATO } from '../src/online/nomi.js';
import { displayName, MAX_DISPLAY_NAME_LENGTH } from '../src/online/lobby.js';

const leggi = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const DA_FERMARE = [
    // Le parole come sono
    'cazzo', 'Cazzo', 'CAZZO', 'Cazzone', 'merda', 'stronzo', 'Stronza', 'puttana', 'putana',
    'Vaffanculo', 'coglione', 'troia', 'mignotta', 'frocio', 'negro', 'Hitler', 'Mussolini', 'nazi',
    // Dentro un nome piu' lungo
    'Stronzo99', 'testa di cazzo', 'pezzo di merda', 'figlio di puttana', 'Marco Cazzo', 'IlVaffanculo',
    // Scritte per non farsi vedere
    'c4zz0', 'c@zzo', 'c.a.z.z.o', 'c a z z o', 'C-A-Z-Z-O', 'caaaazzzooo', 'v4ff4nculo', 'str0nz0',
    'ｃａｚｚｏ', 'саzzо',
    // Bestemmie, staccate o attaccate
    'porco dio', 'Porcodio', 'dio cane', 'DioCane', 'porca madonna', 'd1o p0rco',
    // Odio
    'heil hitler', 'sieg heil', '1488', 'Marco 14 88', 'naziskin', 'kkk', 'sporco ebreo', 'Juden raus',
    'white power',
    // Dal Revisore Social, 2.12: l'insulto piu' comune in Ticino, e altri tre
    'Pirla', 'sei un pirla', 'Mongolo', 'Vaffa', 'Merdoni', 'cornuto',
    // Altre lingue
    'N1gga', 'nigger', 'fuck you', 'FuCk', 'asshole', 'bitch', 'motherfucker',
    'Arschloch', 'Hurensohn', 'Scheiße', 'connard', 'Salope', 'enculé', 'hijo de puta', 'puta'
];

const DA_LASCIARE = [
    'Marco', 'Giulia', 'Francesco', 'Maria José', 'Anna-Lisa', 'Anna e Marco', 'Luca88', 'Marco 1988',
    'Giocatore_AB12', 'Scacchista_01', 'Tu',
    // Cognomi e parole vere che contengono pezzi di parole cattive
    'Cazzola', 'Negroni', 'Nazario', 'Nazir', 'Troiano', 'Zoccoli', 'Penelope', 'Penne all\'arrabbiata',
    'Cassandra', 'Scunthorpe', 'Assunta', 'Panigada', 'Nigeria', 'Niger', 'Conard', 'Mignot', 'Faggin',
    'Dickens', 'Hancock', 'Matsushita', 'Shiitake', 'Therapist', 'Madonna', 'Dio', 'Porco Rosso',
    'Federico', 'Sebastiano', 'Costanza', 'Ascanio', 'Mustafa', 'Cucù', 'Scacco matto', 'Re Nero',
    'Culotta', 'Zingarelli', 'Putin', 'Computer', 'Deputato', 'Diocesi', 'Titus', 'Pussycat', 'Fickert',
    // Cognomi diffusi in Lombardia e in Ticino, e altri che il filtro sfiora
    'Negri', 'Luca Negri', 'Negretti', 'Pirlo', 'Mongolia', 'Cornutti', 'Cazzaniga', 'Ficarra', 'Porcu',
    'Diodato', 'Lugano'
];

test('nomi: si fermano gli insulti, anche scritti per non farsi vedere', () => {
    const passati = DA_FERMARE.filter((n) => !nomeOffensivo(n));
    assert.deepEqual(passati, [], 'nomi offensivi che passano: ' + passati.join(', '));
});

test('nomi: i nomi veri passano, anche quelli che contengono pezzi di parole cattive', () => {
    const fermati = DA_LASCIARE.filter((n) => nomeOffensivo(n));
    assert.deepEqual(fermati, [], 'nomi veri fermati per sbaglio: ' + fermati.join(', '));
});

test('nomi: niente nome, niente filtro', () => {
    for (const vuoto of ['', '   ', null, undefined, 42, {}]) assert.equal(nomeOffensivo(vuoto), false);
});

test("nomi: il nome dell'avversario offensivo diventa «Giocatore»", () => {
    assert.equal(displayName('c4zz0'), NOME_NASCOSTO);
    assert.equal(displayName('porco dio', 'Bianco'), NOME_NASCOSTO);
    // Anche quando la parola e' oltre la lunghezza mostrata
    assert.equal(displayName('a'.repeat(MAX_DISPLAY_NAME_LENGTH - 2) + ' vaffanculo'), NOME_NASCOSTO);
    // I nomi veri restano com'erano, e il ripiego per il nome vuoto non cambia
    assert.equal(displayName('Cazzola'), 'Cazzola');
    assert.equal(displayName('', 'In attesa…'), 'In attesa…');
});

test('nomi: il nome automatico si riconosce, quello scelto no', () => {
    assert.ok(nomeAutomatico('Giocatore_AB12'));
    assert.ok(nomeAutomatico('Scacchista_01'));
    assert.ok(!nomeAutomatico('Marco'));
    assert.ok(!nomeAutomatico('Giocatore'));
    assert.ok(!nomeAutomatico('Giocatore_ab12'));
    // Il modello deve combaciare con chi il nome lo fa
    assert.match(leggi('../src/core/utils.js'), /`Giocatore_\$\{state\.currentUser\.uid\.substring\(0, 4\)\.toUpperCase\(\)\}`/);
});

test('nomi: il filtro sta dove si sceglie il nome e dove lo si manda', () => {
    const utils = leggi('../src/core/utils.js');
    assert.match(utils, /nomeOffensivo\(val\)/, 'il campo delle impostazioni non passa dal filtro');
    assert.match(utils, /nomeOffensivo\(saved\)/, 'il nome salvato non passa dal filtro');
    const matita = leggi('../src/ui/nameedit.js');
    assert.match(matita, /nomeOffensivo\(nuovo\)/, 'la matita salva nomi offensivi');
    assert.match(matita, /NOME_RIFIUTATO/, 'chi sceglie un nome fermato non sa perche');
    assert.match(leggi('../src/online/lobby.js'), /nomeOffensivo\(/, 'i nomi altrui non passano dal filtro');
});

test('nomi: la frase per chi sceglie un nome fermato e il nome che compare al suo posto', () => {
    assert.equal(NOME_RIFIUTATO, 'Questo nome non si può usare: scegline un altro.');
    assert.equal(NOME_NASCOSTO, 'Giocatore');
    assert.ok(!nomeAutomatico(NOME_NASCOSTO), '«Giocatore» non deve diventare «Tu»');
    // Nell'avviso d'arrivo il nome fermato si legge «un giocatore», con l'articolo
    assert.match(leggi('../src/online/firestore.js'), /blackName === NOME_NASCOSTO \? traduci\('un giocatore'\) : nomeMostrato\(blackName\)/);
});

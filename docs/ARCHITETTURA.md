# Architettura di Scacchi ZeroUno

Documento di riferimento per chi mette le mani nel codice.

## Principi

1. **`index.html` contiene solo markup.** Nessun `<style>` e nessun `<script>`
   con codice dentro la pagina.
2. **Un solo motore di verita' per le regole.** Nessun altro modulo decide se
   una mossa e' legale: lo decide `src/engine/chess-engine.js`. Il computer
   pensa su una copia piu' veloce (`src/engine/scacchiera-veloce.js`), ma la
   mossa che sceglie la controlla lui. Che le due dicano sempre la stessa cosa
   lo prova `tests/motore.test.mjs`.
3. **Lo stato condiviso sta in un solo posto.** `src/core/state.js` esporta
   l'oggetto `state`. I moduli ES esportano riferimenti in sola lettura,
   quindi una variabile che cambia va letta e scritta come `state.campo`.
4. **Il motore non conosce il DOM.** E' codice puro, si prova con `npm test`
   senza aprire un browser.
5. **Niente numeri scritti a mano nel codice.** Tempi di gioco, limiti
   della lobby e configurazione stanno in `src/config/app.config.js`.
6. **Il JavaScript non scrive stringhe di classi.** Dichiara lo stato con un
   attributo (`data-state`, `data-color`, `aria-pressed`) e il disegno lo
   decide il foglio di stile. Un modulo che cambia non puo' rompere
   l'aspetto senza che si veda nel CSS.
7. **Per aprirsi, il gioco non aspetta nessun altro sito.** Niente fogli di
   stile, caratteri, script o `import` fissi da fuori: un server che tace li
   fermerebbe, e con loro la pagina. Cio' che serve solo online si chiede con
   `import()`, per ultimo. Lo tiene fermo `tests/senza-google.test.mjs`.

## Flusso di una mossa

```
click o trascinamento sulla casella
        │
        ▼
ui/input.js  handlePointerDownOnSquare
        │  chiede le mosse legali
        ▼
engine/chess-engine.js  moves({ square })
        │
        ▼
ui/input.js  executeMove
        ├─► engine  move()           applica la mossa
        ├─► core/sound.js            suono di mossa o cattura
        ├─► ui/board.js  renderBoard disegna la nuova posizione
        ├─► ui/panels.js             turno, notazione, catture, orologi
        ├─► ui/gameover.js           controlla matto, stallo, patta
        ├─► online/firestore.js      se la partita e' online, sincronizza
        ├─► ui/allenatore.js         contro il computer, se l'allenatore e'
        │                            acceso: guarda la mossa e decide lui
        │                            quando il computer risponde
        └─► engine/ai.js  makeAiMove se tocca all'AI
                 │
                 ▼
          ai.worker.js (thread separato)
                 │  engine/search.js  chooseMove(fen, livello)
                 ▼
          executeMove della mossa scelta
```

La ricerca riceve soltanto una FEN e restituisce una mossa: non vede ne' il
DOM ne' lo stato dell'applicazione. Per questo lo stesso file gira dentro il
worker e dentro i test.

L'allenatore (4.12.2026) si aggancia a `executeMove` con
`setOsservatoreMosse` ([`src/ui/input.js`](../src/ui/input.js)): riceve ogni
mossa delle partite contro il computer, dopo il controllo di fine partita.
Se restituisce `true` la risposta del computer la fa partire lui, dopo il
giudizio; se si ferma su un errore («Riprova» o «Gioca così») il computer
aspetta, e il suo orologio con lui (`state.orologioFermo`). Se l'allenatore
si rompe, il computer risponde lo stesso: la chiamata sta in un `try`.

Le ricerche dell'allenatore girano su un secondo lavoratore, con lo stesso
file `ai.worker.js` ([`src/engine/ai.js`](../src/engine/ai.js), canali
`computer` e `allenatore`): non fanno mai la fila davanti alla mossa del
computer. L'allenatore cerca sempre al livello Medio, anche quando il
computer gioca Facile, perche' il Facile sbaglia apposta. Un numero di giro
butta via le risposte arrivate tardi, come per l'AI.

Dalla revisione del 4.12.2026:

- `makeAiMove` muove solo per il computer, e solo nelle partite contro di
  lui: un timer partito prima di un cambio (allenatore spento, partita
  nuova, mossa annullata) non muove mai i pezzi di chi gioca. Lo stesso
  controllo si rifa' quando la ricerca finisce: se nel frattempo la partita
  e' diventata in due, o ne e' partita una nuova dalla stessa posizione, o
  l'allenatore aspetta di nuovo una scelta, la mossa pensata si butta.
  Ogni partita ha un numero (`state.partita`, cresce in `nuovaScacchiera` e
  in `resumeSavedMatch`): i timer che fanno muovere il computer lo passano a
  `makeAiMove(partita)`, che non muove in un'altra partita.
  `state.aiThinkingFen` dice su quale posizione il computer sta pensando:
  una ricerca su una posizione vecchia non conta.
- Quando la ricerca dopo la mossa vede un matto che quella di prima non
  vedeva (`mattoNonVisto`), l'allenatore guarda di nuovo la posizione di
  prima al livello Difficile per 2 secondi (`analizzaPosizione` con
  `livello`), e solo dopo giudica. Succede di rado. La ricerca a fondo
  chiede anche `minDepth`, la profondita' di prima piu' uno: `chooseMove`
  da' ai giri fino a li' fino a quattro volte il tempo, perche' su un
  telefono lento non si fermi dove si era fermata la prima. Il piano B
  senza lavoratore non la usa (bloccherebbe la pagina). Da li' in poi, per
  quella posizione, vale la ricerca a fondo: dopo «Riprova» il consiglio e
  «Aiutami» non propongono di nuovo la mossa appena fermata.
- Il pezzo appena promosso e preso non e' un «regalo» se chi impara puo'
  riprendere, con una mossa legale, il pezzo che l'ha preso (`giudicaMossa`,
  `promossoDifeso`): ha dato un pedone e ripreso un pezzo, e decide la
  perdita vera.
- La pausa dell'allenatore non si salva. Alla ripresa
  (`avviaAllenatore({ ripresa: true })`) l'ultima mossa di chi impara si
  giudica di nuovo: se era un errore, il computer aspetta ancora.
- Una partita salvata che con le regole nuove e' gia' finita (i soli
  alfieri sullo stesso colore) si chiude alla ripresa con il suo foglio
  (`resumeSavedMatch` chiama `checkAndHandleGameOver`).
- A fine partita `concludiPartita` spegne tutti i segni del turno: «Tocca a
  te», l'orologio che correva e la riga sotto il titolo («Partita finita»).
- La pausa ferma solo le partite contro il computer: le guardie di
  `input.js` e `moveinput.js` guardano il modo, e le partite online la
  azzerano.

Ogni richiesta all'AI porta un numero progressivo. Se parte una partita nuova
mentre l'AI sta pensando, la risposta vecchia arriva con un numero superato e
viene buttata; in piu' si controlla che la posizione sia ancora quella su cui
la mossa e' stata calcolata.

## Mappa delle dipendenze

```
config/app.config.js        non dipende da nessuno
data/*.js                   non dipendono da nessuno
lingue/lingua.js            non dipende da nessuno; prende il dizionario che
                            serve (lingue/en.js, fr.js, de.js, es.js), e lo usa
                            chi mostra una frase
engine/chess-engine.js      non dipende da nessuno   ← puro, testabile
        ▲
engine/scacchiera-veloce.js ┤ (puro: la stessa partita in numeri, per pensare)
        ▲                   │
engine/search.js ───────────┤ (puro: gira anche nel worker)
engine/notation.js ─────────┤ (puro: legge la mossa scritta)
        ▲
core/state.js ──────────────┘ (crea l'istanza del motore)
        ▲
        ├── core/sound.js, core/utils.js
        ├── engine/ai.js
        ├── ui/board.js, ui/input.js, ui/panels.js, ui/gameover.js
        ├── ui/review.js, ui/moveinput.js, ui/keyboard.js
        ├── ui/orientation.js    (gira la scacchiera; QUANDO lo decide
        │                         game/autoflip.js, che non tocca la pagina)
        ├── ui/schermi.js, ui/fogli.js, ui/sostegno.js, ui/condividi.js,
        │   ui/attesa.js         (menu e partita, fogli, sostegno, condividi,
        │                         riquadro d'attesa)
        ├── game/esito.js        (la frase di fine partita: pura)
        ├── game/allenatore.js   (cosa vede e cosa dice l'allenatore: puro,
        │                         usa solo il motore e la ricerca)
        ├── ui/allenatore.js, ui/regole.js
        │                        (il pannello dell'allenatore; il foglio
        │                         delle regole con i suoi disegni)
        ├── game/modes.js
        ├── ui/messaggi.js       (i messaggi sullo schermo; la conversazione
        │                         sta in online/messaggi.js, che non conosce
        │                         ne' la pagina ne' Firebase)
        └── online/firestore.js  (usa online/lobby.js, online/sync.js,
                ▲                 online/linea.js, online/orologi.js,
                │                 online/invite.js e online/nomi.js, che
                │                 non toccano ne' pagina ne' rete)
            main.js  (punto di ingresso unico)
```

Fra i moduli dell'interfaccia esistono riferimenti incrociati (per esempio
`ui/input.js` chiama `engine/ai.js`, che a sua volta chiama `executeMove`).
I moduli ES reggono questi cicli perche' si tratta di dichiarazioni di
funzione, risolte al momento della chiamata e non durante il caricamento.
Se in futuro si aggiungono costanti condivise fra due moduli in ciclo,
spostarle in `config/app.config.js` o in `core/state.js`.

## Come cerca l'AI

```
chooseMove(fen, livello)
   │  carica la FEN, semina le posizioni gia' viste nella partita
   │
   ├─ profondita' 1, 2, 3 ...        approfondimento progressivo
   │     │                            si ferma quando il tempo finisce
   │     │                            e tiene l'ultimo giro completo
   │     ▼
   │  per ogni mossa alla radice: finestra piena (-inf, +inf)
   │     │
   │     ▼
   │  minimax con alfa-beta
   │     ├─ patte per regola            prima di tutto, costano poco
   │     ├─ tavola di trasposizione     posizione gia' vista?
   │     ├─ profondita' 0 → quiescenza  prosegue solo sulle catture
   │     ├─ ordinamento delle mosse     tavola, catture, promozioni,
   │     │                            killer, storia
   │     └─ salva il risultato in tavola
   ▼
mossa, punteggio, profondita' raggiunta, nodi visitati
```

**Perche' alla radice nessun limite diventa un punteggio.** Con alfa e beta
ristretti un ramo potato restituisce un limite, non il punteggio vero;
scambiato per il punteggio della mossa, fa giocare una mossa qualunque con
il punteggio del matto trovato da un'altra. E' un errore che e' gia'
successo in questo progetto. La radice percio' confronta solo punteggi
usciti da finestre piene: la prima mossa del giro si cerca a finestra piena
e fa da metro, le altre passano da una finestra di tre punti attorno al
metro (i punteggi sono interi) che puo' solo dire peggiore (limite, si
scarta senza usarlo), pari esatto, o forse migliore - e in quel caso la
mossa si ricerca a finestra piena. La condizione di accettazione, provata
con l'oracolo a profondita' fissa, e' punteggi identici a prima con meno
nodi.

Misurata: 85% di nodi in meno a parita' di profondita' (dal 72% al 92% su
dodici posizioni), punteggi identici su undici. La dodicesima, un finale di
torri, dava 8 prima e 3 dopo, con la stessa mossa: arbitrata rigiocando ogni
mossa radice con memorie vergini, la verita' e' 3. La differenza non viene
dalle finestre ma dalla dipendenza dal cammino delle patte nella tavola,
che preesiste alla modifica: una patta per ripetizione o per 50 mosse
dipende dalla strada percorsa, e la tavola la ricorda come un fatto della
posizione.

In partita l'effetto e' stato molto oltre l'atteso: 339 su 400 contro la
versione precedente (84,75%, blocchi da 100 fra il 79% e l'87,5%), cioe'
circa +300 punti Elo, quando il precedente killer+storia faceva prevedere
zero. La differenza sta nella taglia del risparmio: 30-60% non compra una
profondita' intera a 250 ms, 85% si'. Prima la radice spesso non finiva il
giro a profondita' 6 nel tempo a disposizione; adesso lo finisce sempre, e
una profondita' piena a questi livelli decide le partite.

**Potatura del tratto nullo.** Se si puo' passare il tratto e una ricerca
ridotta di due livelli dice che si resta comunque oltre la finestra, una
mossa vera lo farebbe a maggior ragione: il ramo si taglia. E' l'unico
taglio del motore che rinuncia alla certezza, e per questo e' recintato:
mai in scacco, mai con soli re e pedoni al tratto, mai nelle posizioni
della spinta al matto, mai due nulli di fila, mai quando il limite della
finestra parla di matto; il taglio restituisce il limite, mai il valore
della ricerca ridotta, e non scrive in tavola. Il tetto del livello
Maestro sale da 6 a 8, perche' adesso il tempo per quelle profondita' c'e'.

Misurato: 44% di nodi in meno a parita' di profondita' 6 (sopra la finestra
di sondaggio, che resta attiva), suite dei matti invariata a 36 su 48, e in
torneo 227 su 400 contro la versione con la sola finestra di sondaggio:
56,75%, cioe' +47 Elo con intervallo da +17 a +78. E' il primo guadagno del
progetto in cui lo zero sta fuori dall'intervallo. Le partite chiuse al
limite delle 200 semimosse scendono da 41 a 25 su 400: la profondita' in
piu' converte finali che prima morivano.

La revisione avversaria del diff (quattro lenti indipendenti, tre arbitri
per rilievo con l'ordine di confutarlo eseguendo codice) ha trovato un
difetto vero prima dell'integrazione: il blocco del nullo girava prima
della generazione delle mosse, quindi uno STALLO - zero mosse legali,
valore vero 0 - poteva essere tagliato a beta come posizione vinta, e il
bound falso risaliva al padre e finiva in tavola. Riprodotto con la
posizione KBk5/P1P5/8/8/7p/8/8/8 w: minimax a profondita' 3 con finestra
(300,400) rispondeva 400 invece di 0, e il difensore si vedeva valutare
come persa la risorsa ...Rc8 che patta. La cura e' l'ordine: il nullo sta
dopo il controllo "niente mosse legali", cosi' da li' in giu' il lato al
tratto ha sempre almeno una mossa vera. Il torneo e' stato giocato dalla
versione prima della cura, che tocca solo i nodi di stallo: rare volte, e
sempre nella direzione di correggere un punteggio sbagliato.

Il torneo di conferma sulla versione curata ha dato 215,5 su 400 (53,9%):
piu' basso del primo, ma la differenza fra due tornei da 400 ha un errore
di circa 3 punti, e la somma degli 800 fa 55,3% con lo zero fuori
dall'intervallo. Le partite al limite delle 200 semimosse: 25 su 400 in
tutti e due i tornei.

**Finali con pedoni passati.** Quattro termini attivi solo sui passati:
valore che sale del 50% verso il finale; scorta dei re (il proprio re
vicino alla casa davanti al pedone, quello avversario lontano, pesata con
l'avanzata e con la fase); torre dietro il passato alla Tarrasch (propria
+14, avversaria -14); regola del quadrato col tempo di chi muove, quando
l'avversario non ha pezzi (+400..+490, sotto donna-meno-pedone e spenta a
meno di due passi dalla promozione, a guardia del test della
sottopromozione). Tutti i termini dipendono solo da pezzi e tratto, che
stanno nella chiave Zobrist: la tavola resta onesta.

Misurato: costo 1,8% di nodi al secondo (113k a 111k); specchio esatto su
coppie di posizioni ribaltate, tempo del quadrato compreso; suite dei
matti 37 su 48 contro 36 di base (il pacchetto senza pedoni e' inerte). In
torneo 216,5 su 400 = 54,1%, cioe' +29 Elo stimati con intervallo da -2 a
+60: la soglia dichiarata (bene da 51% in su) e' superata. La metrica
primaria invece non si e' mossa: partite al limite 22 contro 25, perche'
la profondita' comprata dai due tagli aveva gia' convertito i finali
convertibili prima che il pacchetto arrivasse. Delle 22 rimaste, 15 hanno
ancora passati sulla scacchiera e 7 no: la condizione dichiarata per il
passo successivo (patta rinviata: utile se le bloccate fossero perlopiu'
SENZA passati, cioe' ripetizioni e fortezze) non si avvera, e quel passo
non parte. Il valore del pacchetto sta nel gioco generale, non nello
sbloccare i finali inchiodati.

**La fotografia della giornata.** Somma dei tre passi (finestra di
sondaggio, tratto nullo, pedoni passati), misurata una volta sola come
totale e senza attribuire meriti ai singoli: 352 su 400 contro la versione
di partenza, cioe' l'88% e circa +346 punti Elo (intervallo da +303 a
+399). I quattro blocchi: 81,5 - 87,5 - 89,5 - 93,5. Il numero non si
somma coi tornei dei singoli passi: e' la stessa strada misurata dall'alto.

**Impronta della posizione.** Un'impronta Zobrist a 53 bit, calcolata una
volta per posizione e tenuta da parte (`refreshPositionKey`). Serve due
volte: alla regola della ripetizione e alla tavola di trasposizione. I
numeri casuali nascono da un seme fisso, quindi due motori - anche in thread
diversi - danno la stessa impronta alla stessa posizione.

**Tavola di trasposizione.** Di ogni posizione si tiene profondita',
punteggio, genere del punteggio (esatto o limite) e mossa migliore. Tre
regole la tengono onesta:

- i punteggi di matto si salvano contati dal nodo, non dalla radice: la
  stessa posizione raggiunta a profondita' diverse ha distanze diverse;
- un punteggio che e' solo un limite si riusa solo quando taglia davvero
  contro la finestra corrente;
- un giro interrotto dal tempo non si salva.

Le patte si controllano prima della tavola, perche' la ripetizione dipende
dalla partita giocata e non dalla sola posizione.

**Mossa veloce.** Dentro la ricerca `move()` riceve `{ fast: true }` e salta
controllo di legalita', notazione algebrica e simbolo di scacco: la mossa e'
gia' uscita da `moves()` su quella posizione e la notazione non la legge
nessuno. Fuori dalla ricerca il controllo resta.

**Valutazione.** Materiale, tabelle posizionali, e poi quello che un
giocatore di club guarda per primo: pedoni doppiati, isolati, collegati e
passati, torri su colonna aperta o semiaperta, coppia degli alfieri, riparo
di pedoni davanti al re.

**Fase della partita.** Il re sta al riparo a medio gioco e al centro nel
finale: due tabelle opposte. Scegliere di colpo l'una o l'altra mette un
gradino nella valutazione, e una cattura sola puo' far saltare il punteggio
del re di quasi un pedone senza che per il re sia cambiato niente. Fra
`PHASE_MIDDLEGAME` (3200 di materiale pesante, cioe' tutto in gioco) e
`PHASE_ENDGAME` (1300) le due tabelle si mescolano in proporzione, e il
riparo dei pedoni si spegne per gradi insieme a loro.

**Spinta al matto.** Con un re nudo davanti, materiale e tabelle dicono che
si sta vincendo, non come si vince. Senza una direzione il motore vaga,
arriva alla regola delle 50 mosse, e li' ogni mossa vale zero: buttare la
torre vale quanto tenerla, e capita. Due termini danno alla ricerca una
direzione anche quando il matto e' fuori dal suo orizzonte: il re perdente
lontano dal centro, il re vincente addosso. Valgono solo dove sono veri,
cioe' quando una parte e' avanti di almeno una torre e l'altra non ha
pedoni: con i pedoni in gioco spingere il re al bordo e' un consiglio
sbagliato, e in posizione pari i due termini non entrano nemmeno nel conto.

Misurato sui matti elementari (donna, torre, due alfieri e due torri contro
re nudo, quattro posizioni per famiglia, tre giri per parte): da 10-11 matti
su 16 a 12 su 16, e la conversione scende da 35 a 27 mezze mosse. In partita
vera, 400 partite contro la versione precedente, il 52,8% con un intervallo
al 95% da -11 a +49 punti Elo: tutti e quattro i blocchi da 100 sopra il
pari, ma il pari resta dentro l'intervallo. Un guadagno probabile intorno ai
20 punti Elo, non dimostrato; per dimostrarlo servirebbero circa 1100
partite. Le partite chiuse per limite di mosse restano 41 su 400, le stesse
di prima: la spinta al matto risolve il re nudo, non i finali con i pezzi.

**Il matto con i due alfieri resta non risolto**, 1 o 2 volte su 4, e qui
sotto c'e' il resoconto di un tentativo fallito, perche' valga almeno a non
rifarlo.

Il motore inchioda il re nudo in un angolo, ma gli servono piu' di 45 mosse
e la regola delle 50 ne concede meno: il matto con i due alfieri esiste in
non piu' di 19 mosse, quindi il problema non e' la direzione ma la durata.
Le posizioni vinte arrivano a 65-99 mezze mosse, cioe' a un soffio dal
limite, ed e' per questo che il risultato oscilla fra 0 e 4 su 4 da un giro
all'altro: un giro solo di misura qui non dice niente.

Tre cose provate, tutte misurate su tre giri da quattro posizioni:

1. Portare il re verso l'angolo invece che verso il bordo (si sommano le due
   distanze dal centro invece di prendere la maggiore). Con i due alfieri il
   matto si da' solo in un angolo, quindi e' la cosa giusta in teoria.
2. Togliere al re che attacca la tabella `kEnd`, che lo vuole al centro e
   vale -50 in un angolo: mentre la spinta lo chiama addosso al re nudo, la
   tabella lo tira indietro. Il conflitto fra i due termini e' reale.
3. Quattro combinazioni di pesi fra spinta verso l'angolo e avvicinamento
   dei re (8/3, 8/8, 14/6, 20/3), per vedere se con due alfieri il motore
   del progresso e' il re invece degli alfieri.

Esito: 2, 3, 4 e 3 matti su 12 per le quattro combinazioni, tutte dentro il
rumore; e la versione con le prime due modifiche fa 40 matti su 48 contro i
39 di quella senza. Niente. Le modifiche sono state annullate: il
ragionamento regge, la misura no, e qui vale la misura.

Cosa servirebbe davvero, per chi ci riprova: non una regolazione dei pesi.
Una tecnica esatta per questo materiale (una procedura scritta a mano per
K+A+A contro K), oppure una tavola di finali a quattro pezzi, oppure una
ricerca molto piu' profonda - a 150 ms per mossa qui si arriva a profondita'
5 o 6, e per vedere il matto da lontano ne servirebbero 12. Il valore
pratico e' quasi nullo: in 400 partite questo materiale non ha deciso
niente, e le 41 partite chiuse per limite di mosse sono finali con i pezzi
ancora in gioco, non re nudi.

**Ordine di prova delle mosse.** La potatura alfa-beta rende quanto prima
si prova la mossa giusta. Le fasce stanno lontane fra loro, cosi' nessun
punteggio di una fascia scavalca quella sopra:

| Fascia | Punteggio | Che cosa |
|---|---|---|
| tavola | 1.000.000 | la mossa che la tavola ricorda come migliore |
| catture | 500.000 + MVV-LVA | il pezzo piu' prezioso preso dal meno prezioso |
| promozioni | 400.000 | |
| killer | 300.000 / 290.000 | mosse tranquille che hanno gia' tagliato a questa profondita' |
| storia | 0 - 200.000 | quante volte quella mossa ha tagliato, pesata per profondita' |

Killer e storia riguardano solo le mosse tranquille: una cattura che taglia
si ritrova da sola in cima. A profondita' 5 fanno risparmiare dal 30% al 60%
dei nodi, a parita' di punteggio. Che il punteggio non cambi va verificato a
ogni modifica: un ordinamento che scarta mosse invece di riordinarle
restituisce risultati diversi, e lo fa in silenzio.

**Nodi risparmiati non vuol dire partite vinte.** L'ordinamento e' stato
misurato anche in partite, non solo in nodi: 400 partite contro la versione
precedente, 250 ms per mossa, aperture sorteggiate e giocate due volte a
colori invertiti perche' il vantaggio dell'apertura si annulli. Risultato
202,5 su 400, cioe' il 50,6%: pari, con un intervallo al 95% che va da -26 a
+35 punti Elo. Il risparmio di nodi e' reale e verificato, ma a 250 ms non
arriva a una profondita' intera in piu', e sotto quella soglia non si vede
sul risultato: serve a tempi di riflessione piu' lunghi. Due avvertenze per
chi misurera' la prossima volta. Le aperture sorteggiate fra mosse qualunque
pesano piu' del motore: i quattro blocchi da 100 partite sono usciti al 38%,
51,5%, 54,5% e 58,5%, che e' piu' di quanto il caso spieghi (chi quadro
13,2 su 3 gradi di liberta'). E un guadagno da 30 punti Elo chiede qualche
centinaio di partite per uscire dal rumore, un guadagno da 10 punti alcune
migliaia. Un cambiamento che tocca solo l'efficienza si giudica sui nodi a
profondita' fissa; le partite servono per i cambiamenti che toccano la
valutazione.

**Tempo di riflessione.** Il tetto del livello e' un massimo, non un
diritto. `engine/ai.js` guarda l'orologio dell'AI, spalma il tempo rimasto
su una ventina di mosse, aggiunge quasi tutto l'incremento e non tocca mai
l'ultimo secondo. Serve a non perdere per il tempo una partita vinta.

**La scacchiera veloce (23.12.2026).** Il titolare: «il motore del gioco non
deve avere nessuna falla e nessun ritardo». Il motore delle regole e' fatto per
essere letto: ogni pezzo e' un oggetto, ogni casa una parola. Per pensare costava
troppo. `scacchiera-veloce.js` tiene la stessa partita in una fila di numeri, con
lo stesso ordine delle mosse e la stessa impronta. Misurato, sullo stesso computer:
da 47.000 a 370.000-440.000 nodi al secondo. A profondita' fissa la ricerca nuova e
quella di prima hanno dato la stessa mossa, lo stesso punteggio e lo stesso numero
di nodi in 913 confronti su 913 (le due modifiche qui sotto sono venute dopo).

- **L'attesa.** Il tetto del Maestro scende da 2200 a 800 ms, e guarda piu'
  lontano di prima: profondita' 6,6 in media contro 5,4. Un giro che non farebbe in
  tempo a finire non si comincia (`NEXT_ROUND_COST`). `pensaIntanto()` fa partire la
  ricerca appena chi gioca ha mosso: `makeAiMove` trova la risposta gia' pronta.
  Con una mossa sola possibile non si cerca niente. Dalla mossa alla risposta, in
  Chrome con il computer carico: Maestro da 3,2 a 0,75 secondi, Club da 0,9 a 0,4.
- **La cecita' sotto carico.** Se il telefono e' occupato in altro, il tempo passa
  anche senza pensare: uscivano mosse a profondita' 1, che lasciavano il matto in
  una mossa. `ALMENO`, in `engine/ai.js`, dice quanto si guarda in ogni caso.
- **Il lavoratore muto.** Se il browser lo chiude senza dirlo, il computer non
  muoveva piu'. Dopo un po' di silenzio se ne fa uno nuovo, e quella mossa la
  trova la pagina.
- **Il tratto nullo.** Il Club non lo usa piu' (`exact`): a quella profondita'
  nascondeva un matto in due mosse a chi stava gia' stravincendo. Il Maestro non lo
  usa con un pezzo solo. In 69 partite, 152 posizioni con un matto in una o due
  mosse: trovato 152 volte su 152 da tutti e due i livelli.

Nello stesso giro sono state corrette le regole: la terza ripetizione arrivava una
volta in ritardo se la posizione nasceva da un pedone di due passi; il matto dato
con la centesima semimossa valeva patta; una posizione scritta male si caricava lo
stesso. Il conto delle mosse torna su 24 posizioni di riferimento.

## Modello dei dati online

Una partita e' un documento Firestore in:

```
artifacts/{APP_ID}/public/data/chess_matches/{codiceStanza}
```

| Campo | Tipo | Significato |
|---|---|---|
| `status` | stringa | `waiting`, `active`, `finished` |
| `fen` | stringa | Posizione corrente |
| `whiteUid` / `blackUid` | stringa | Identita' anonime dei due giocatori |
| `whiteName` / `blackName` | stringa | Nomi scelti nella lobby |
| `createdAt` | numero | Millisecondi, usato per ordinare la lobby |
| `isPrivate` | booleano | Le stanze private non compaiono nella lobby: il gioco non le chiede e le regole non le danno |
| `pgn` | stringa | L'elenco delle mosse, con in coda i due orologi: `1. e4 e5 {orologi 598 600}` |
| `lastFrom` / `lastTo` | stringa | Le due case dell'ultima mossa |
| `winnerTitle` / `winnerSubtitle` | stringa | Chi ha vinto e perche', scritti con `status: 'finished'` |
| `updatedAt` | numero | L'ora dell'ultima scrittura |

Il codice stanza (`ZU` + 4 caratteri) e' anche l'identificativo del documento:
entrare in una stanza e' una lettura diretta, non una ricerca.

### Una mossa deve arrivare

Dal 22.12.2026. Il titolare giocava con un amico e tutti e due leggevano «Tocca
all'avversario». I motivi erano due: chi lasciava la pagina un momento (per aprire
WhatsApp) usciva dalla stanza senza saperlo; e un telefono che ha dormito tiene
collegamenti che sembrano aperti e non portano piu' niente. Firebase se ne accorge
da solo, ma dopo 54 secondi. Se ne occupa `online/linea.js`:

- **chi torna e' ancora al suo tavolo.** Anche se il telefono ha buttato via la
  pagina: il codice della stanza sta nella memoria della scheda, e si rientra da soli;
- **una mossa senza risposta per quattro secondi si riprova**, e si rifa' il
  collegamento. Finche' non risponde nessuno si rifa' sempre piu' di rado (4, 8, 16,
  30 secondi): una linea lenta non e' una linea muta, e a rifarla di continuo non
  arriverebbe mai niente;
- **mentre si aspetta l'altro si guarda nella stanza ogni dieci secondi.** Costa una
  lettura del database per volta, percio' dopo dieci minuti senza novita' si smette. Se
  c'e' qualcosa che l'ascolto non ha detto, o se non risponde nessuno, si rifa' il
  collegamento.

**Nella stanza si scrive solo con `scriviSe()`: guarda e scrive in un colpo solo.** Una
transazione, e una prova sola per volta: a insistere pensa `linea.consegna()`. Con un
`updateDoc` una mossa rispedita in ritardo cancellava la risposta gia' arrivata, e il
pezzo dell'altro tornava indietro. Firebase rispedisce da solo quello che non e' stato
confermato, ogni volta che si rifa' il collegamento: visto con due browser. Costa un
giro in piu' fino al server: da uno a tre decimi di secondo per mossa, misurati
giocando le due versioni nello stesso momento. Fanno eccezione l'apertura della stanza
e l'ingresso, che non si rispediscono.

Chi ha ancora il gioco di prima puo' cancellare la mia mossa lo stesso. Allora qui non
si torna indietro: si riconsegna (`mancaLaMia()`), al massimo venti volte per mossa.

**I due orologi vanno pari** (`online/orologi.js`). Ogni schermo li conta tutti e due,
ma quello buono e' il proprio: viaggia in coda alle mosse, e l'altro lo prende per
buono. Il tempo passato a dormire si conta al ritorno. Quando un orologio arriva a zero
la fine si scrive nella stanza e vale per tutti e due; per l'orologio dell'altro si
aspettano trenta secondi, perche' il suo schermo puo' averne ancora.

### I messaggi fra i due giocatori

Dal 19.12.2026. Non stanno nel documento della partita: quello lo legge
chiunque abbia il codice, e ogni scrittura farebbe ridisegnare la scacchiera ai
due. Stanno sotto, una **cassetta** per giocatore:

```
.../chess_matches/{codiceStanza}/messaggi/{uid di chi riceve}
```

| Campo | Significato |
|---|---|
| `da` | l'uid dell'altro, l'unico che ci puo' mettere qualcosa |
| `privata` | copiata dalla stanza. Dal 22.12.2026 non decide piu' niente: resta perche' le regole la confrontano e il gioco di prima la scrive |
| `n` | quanti messaggi sono passati di qui; sale di uno a ogni messaggio, fino a 500 |
| `frase` | il codice di una frase pronta (`ciao`, `bellamossa`, ...) |

Fino al 22.12.2026 fra amici c'era anche `testo`, scritto a mano. Il titolare ha
voluto solo frasi pronte: adesso le regole rifiutano `testo` in ogni partita. A chi
ha ancora il gioco di prima compare «Non inviato», finche' non ricarica la pagina.

**La cassetta e' di chi riceve.** La apre lui, vuota; se non c'e', vuol dire che
non riceve: ha il gioco di prima, ha spento i messaggi, e' uscito. L'altro ci
mette un messaggio quando e' vuota. Chi riceve lo prende e la svuota, e solo
allora entra il prossimo. Da qui vengono quasi tutte le proprieta' che servono:

- il passo lo decide chi riceve: sul suo schermo non arriva piu' di un messaggio
  al secondo, nemmeno da un gioco modificato, e mai uno se li ha spenti. Nel
  database chi scrive puo' riprendersi il suo e metterne un altro piu' in fretta:
  l'altro non li vede, e a 500 la cassetta non ne prende piu';
- «Inviato» e' vero: la cassetta e' tornata vuota, quindi l'altro gioco l'ha preso;
- «Non inviato» anche. Un «no» del database da solo non basta: se la rete cade prima
  della conferma, Firebase rimanda la scrittura, e le regole rifiutano il doppione di
  un messaggio gia' letto. Si guarda la cassetta. Quando l'altro e' uscito e non si
  puo' sapere, si dice «Forse non arrivato»;
- le parole restano nel database finche' l'altro non le prende, non per sempre;
- nessun orologio del telefono conta: l'ordine lo da' `n`.

`online/messaggi.js` tiene la conversazione (fila, conferme, attese) e riceve la
posta come un oggetto di sette funzioni; `online/firestore.js` quelle funzioni le
attacca a Firestore. Cosi' la conversazione si prova senza rete.

Quello che le regole garantiscono, anche contro un gioco modificato: leggono solo
i due giocatori; passano solo codici di frasi, da 2 a 16 lettere; chi scrive non
cancella e non azzera il conto; chi riceve non puo' fabbricare parole dell'altro.

Perche' sia vero servono anche quattro cose fuori dalle cassette (20.12.2026).
Chi arriva da «Online con il mondo» scrive `isPrivate: false` mentre si siede: se
il tavolo intanto e' stato rifatto privato con lo stesso codice, le regole
rifiutano l'ingresso. I nomi non cambiano a partita cominciata. Una partita
cominciata o finita non si cancella: si poteva togliere e rifare con lo stesso
codice, e altri nomi comparivano sullo schermo di chi era ancora li'. E del
perche' di una fine si mostra solo una frase nostra (`MOTIVI`). Resta un testo
che uno sconosciuto sceglie: il suo nome, prima di sedersi, 22 caratteri, che
passa da `displayName()`.

Quello che **non** garantiscono: che un messaggio sparisca dai server di Google
nello stesso momento (le copie di sicurezza durano mesi), e che chi amministra il
database non possa leggerlo. I testi del gioco non lo promettono.

`accesi()` nelle regole e' l'interruttore generale: con `false`, ripubblicando
solo le regole, nessuno puo' piu' scrivere a nessuno, e il gioco va avanti.

Si offrono in tre file (`offerte()` in `online/messaggi.js`): gli emoji (`EMOJI`), le
frasi del momento (`FRASI_DEL_MOMENTO`: fino alla terza mossa, durante, a partita
finita) e quelle di chi deve muovere (`FRASI_DEL_TURNO`). Il numero della mossa e il
turno si leggono dalla posizione, cosi' vale anche per chi rientra a meta'. Ogni fila
cambia da sola. La stessa frase non parte due volte finche' nessuno muove, nemmeno
alternandola: dieci «Bella mossa!» sono una presa in giro. Delle tre per chi aspetta
ne parte una sola: le altre due si spengono con lei (`giaDetta()` in `ui/messaggi.js`).

Sul telefono il pannello ripete solo quello che non si e' ancora letto (`data-letti`):
con quattro file la scacchiera spariva sotto. Tre file sono il massimo: per una frase nuova
se ne toglie una.

Un tocco partito prima che le frasi si spostassero non vale (`guardaSeSiMuovono()`). Dove stanno
si misura dal fondo del pannello, che e' appoggiato in fondo allo schermo. Fino alla v48 si
misurava dalla cima dello schermo mentre il pannello saliva ancora: il primo messaggio arrivato
dopo sembrava uno spostamento, e per mezzo secondo i tocchi di chi stava scegliendo andavano
persi. Si riprova con `tocco-perso.mjs`, nel banco della sicurezza.

Sullo schermo (`ui/messaggi.js`) tre cose che a leggere di corsa sembrano di troppo:

- **un tocco partito prima non vale.** Quando il pannello si apre, le frasi cambiano o
  una riga in piu' le sposta, i clic del dito non contano per mezzo secondo:
  due tocchi svelti sul fumetto mandavano una frase mai scelta. Quelli fatti con
  un tasto contano sempre;
- **a partita finita il messaggio non sposta i bottoni.** Sta sopra il titolo, fuori dalla
  fila (`.zu-fine__messaggio`), e «Gioca ancora» resta sotto il dito. Fino alla v51 una riga
  in piu' li spingeva giu', e si doveva far scorrere il foglio per compensare;
- **un guasto nei messaggi non ferma la partita.** `online/firestore.js` li chiama
  dentro `senzaFermare()`: l'errore si scrive nella console, e si gioca.

### I dati degli altri

Tutto cio' che sta in quel documento, e il codice letto dal link d'invito,
l'ha scritto un'altra persona. Tre regole, tutte coperte da
`tests/online.test.mjs`:

1. **Si mostra come testo, mai come HTML.** Nomi, codici e messaggi entrano
   nella pagina con `textContent`. Fino al 20 novembre 2026 la sala e le
   notifiche li scrivevano con `innerHTML`: un nome di stanza fatto apposta
   eseguiva codice sullo schermo di chiunque avesse la sala aperta, e cosi'
   un link d'invito truccato.
2. **Cosa compare nella sala lo decide `online/lobby.js`**: stanze in attesa,
   recenti, con un codice ben fatto; il nome ripulito e accorciato da
   `displayName()`. Le private non arrivano nemmeno. Fino alla v40
   arrivavano a tutti col loro codice, e le nascondeva solo il gioco: chi lo
   avesse modificato poteva sedersi al posto dell'amico invitato.
3. **La mossa dell'avversario si ricostruisce, non si carica.** Sul documento
   viaggia la posizione. `online/sync.js` trova la mossa legale che ci porta
   e la gioca sul motore: cosi' restano lista delle mosse, catture,
   ripetizione e orologio. Caricare la posizione nuda azzerava la storia a
   ogni mossa ricevuta. La posizione si carica cosi' com'e' solo quando
   nessuna mossa singola ci arriva (ingresso a partita iniziata).

## La scacchiera in tre dimensioni

Dal 22.12.2026, richiesta del titolare: «i scacchi in 3d con la regia: camera,
suoni, movimento luce». La scacchiera vera resta quella piatta: e' lei che conosce
la partita, riceve i tocchi e parla ai lettori di schermo. Il 3D (`src/tre/`) la
legge e la mette in scena sopra una tela che non riceve tocchi. Se manca la scheda
video, se un file non arriva o se il dispositivo e' lento, si vede quella piatta.

| File | Cosa fa |
|---|---|
| `avvio.js` | legge la scacchiera vera, accende e spegne, dice quale casa si e' toccata |
| `scena.js` | muove i pezzi, tiene il tempo, misura se il dispositivo ce la fa |
| `regia.js` / `luci.js` / `suono.js` | la camera, la luce che scende durante la partita, i suoni |
| `ui/posa.js` | il conto delle inquadrature del menu, senza three.js: lo usano la regia e la foto |
| `ui/foto.js` | la foto che si vede finche' la scena non e' pronta |
| `lente.js` | quello che succede fra il disegno e lo schermo |
| `pezzi.js` / `tavolo.js` | i legni, i segni sulle case |
| `strumenti/tre/pezzi.py` | costruisce le forme con Blender: resta a casa |

**La foto dell'apertura (v53).** La scena e' pronta qualche secondo dopo il gioco: prima, a ogni
apertura, si vedeva la scacchiera piatta (il titolare, 23.12.2026: «perche' appena apro esce la foto
della vecchia scacchiera»). Ora la testa di `index.html` decide subito, con la regola di
`vuoleIl3D()`, se la scena ci sara': scrive `data-tre` e `data-arriva` su `<html>`, e la pagina nasce
col posto della scena. Li' `ui/foto.js` mette una foto della scena vera. Sono tre
(`assets/apertura/`), e se ne scarica una: quella presa quasi dalla stessa altezza. `sovrapponi()`, in
`ui/posa.js`, la storce perche' il suo tavolo cada esattamente su quello che sta per comparire, su
qualunque schermo. La scena le entra sopra in 0,8 secondi, con la camera ferma, e poi la partita parte.

- **Chi torna la ritrova insieme alla pagina.** `foto.js` si ricorda quale foto, e dove, per quello
  schermo (`zerouno_3d_foto`); le righe accanto a `#treFoto` la rimettono li' mentre la pagina nasce.
  Aspettando il modulo, su un telefono lento restava il buio anche un secondo: a quel punto il gioco
  sta gia' partendo, e nient'altro va avanti. Per lo stesso motivo la foto non entra in dissolvenza:
  mentre la scena si prepara lo schermo non si ridisegna, e la foto restava a meta', scura.
- **L'attesa finisce sempre.** Senza scheda video, senza rete, se un file manca: `tornaPiatta()`. Chi
  comincia subito a giocare aspetta al massimo un secondo e mezzo da quando puo' muovere, poi ha la
  scacchiera piatta, e la scena entra quando puo'. Uno di fronte all'altro e' piatta da subito.
- **Dove la scheda video manca** lo si ricorda (`zerouno_3d_senza`), e la volta dopo si nasce piatti.
- **La foto si carica con `fetch`**, non con un'immagine: quella farebbe aspettare `window.onload`, da
  cui parte il gioco. Non e' in `APP_SHELL`: entra in dispensa la prima volta che serve.
- **I colori sono quelli di «Avorio & Noce»**: la scelta di chi gioca non resta da una visita
  all'altra. Se un giorno restera', serviranno le foto anche degli altri due.
- **Se cambiano la prima ripresa, i pezzi, il tavolo o le luci, le foto vanno rifatte.** Lo fa
  `prove/apre/scatta.mjs` nel laboratorio del banco di prova; `foto-contro-scena.mjs`, li' accanto,
  dice se cadono ancora al posto giusto, e `casi-apre.mjs` prova l'apertura in tutti i casi.

**Dopo il matto si riguarda (v44).** Chiuso il foglio, `scena.guarda()` riporta la
camera sopra, la luce piena e tutto a fuoco; il re resta a terra. La chiama
`ui/gameover.js` alla chiusura del foglio, qualunque strada l'abbia chiuso. Prima
restava la scena scura del finale, e «Gira» non cambiava niente.

**Dove un pezzo si vede, si prende (v46).** In 3D la scena e' piu' grande della griglia
piatta: l'ultima fila sta sotto la riga col nome e l'orologio, e da vicino la scacchiera esce
dal riquadro. I tocchi li riceve tutta `.zu-app` (`perLaScacchiera` in `ui/input.js`), tranne
pulsanti e pannelli; il cursore segue la stessa regola. Dove sta la tela si chiede a ogni tocco
(`mira` in `tre/scena.js`): sul telefono scorre con la pagina, e con la misura presa una volta
sola ogni tocco cadeva su un'altra casa. Con la scacchiera piatta non cambia niente.

**Sul computer il piede non sale sulla scacchiera (v47).** La scena sta dentro `.zu-app` e
scorre con la pagina: ferma sullo schermo, il piede le passava sopra. In partita il piede non
c'e' e la pagina sta ferma; un pannello piu' lungo della finestra scorre da solo. Dalla v49 non c'e'
nemmeno nel menu: i nomi di chi ha disegnato i pezzi stanno nella pagina Info, e la licenza li vuole.

**Ogni pagina del menu ha la sua inquadratura (v49).** Quale pagina si vede lo dice
`<body data-pagina>`, che scrive `ui/schermi.js`; `avvio.js` la guarda e chiama `regia.pagina()`
con la ripresa di `RIPRESA_DI`. Nella home le riprese girano una dopo l'altra (le prime
`GIRO` di `RIPRESE`), col buio in mezzo; nelle altre la camera ci va con un movimento solo, che si
vede, e resta. La scacchiera sta nella parte libera, fra la testata, il pannello e la barra
(`misura()`). Dove il posto e' una striscia sottile non si puo' tenerla intera: oltre
`TROPPO_LONTANA` finisce la scena e resta il nero, e allora si guarda da vicino.

**Un pannello che continua sotto lo dice (v49).** Sul telefono la barra di scorrimento non si vede
finche' non si scorre, e un taglio netto sembra la fine: `segnaIlSeguito()` in `ui/schermi.js`
scrive `data-sotto`, e il foglio di stile sfuma il fondo. Sotto i 700 punti di altezza il pannello
sale, e alla scacchiera restano 54 punti: «Tutte le regole» e i tre livelli contano di piu'.

**Un tocco non resta mai muto (v44).** Un pezzo senza mosse dice perche'
(`spiegaPercheFermo` in `ui/input.js`), e quando l'allenatore aspetta una scelta il
titolo dice quale: «Tocca a te» faceva toccare pezzi che stanno fermi.

**Patta e Abbandona chiedono prima (v44).** Un foglio solo, `endSheet`. Online c'e'
solo Abbandona: con «Patta» chi perdeva chiudeva la partita da solo, e l'altro
leggeva «D'accordo fra i giocatori».

**Cinema solo sul matto, chiarezza ovunque.** Nel menu e in partita non c'e' niente
di sfocato, le ombre sono corte, le case pulite (`uGioco`, `luci.gioco`), e si guarda
da sopra: piu' in basso di 60 gradi il re copre il pedone che ha dietro. Il titolare,
il 22.12.2026, sul menu basso e sfocato: «non e' per niente chiaro qua». Re,
donna, alfiere e torre hanno un segno ciascuno, di legno opposto (`PUNTA`): la croce,
la corona, la pallina, il fondo. Dall'alto e' la prima cosa che si vede. Le quote
stanno anche in `pezzi.py`: `npm test` le confronta.

**Chi si muove ha il filo d'oro**, dalla scelta fino a quando e' posato, anche se
muove l'altro (`cerchia()` in `scena.js`). L'oro e' solo suo: l'ultima mossa sono
quattro angoli, le case possibili un punto, le prese un anello.

**Da fermi, una stampa.** Dopo un decimo di secondo senza movimento la scena si disegna alla
misura vera dello schermo, fino al 4K, sedici volte, ogni volta spostata di meno di un
punto, e si somma (`stampa()` in `scena.js`, `raffina()` in `lente.js`). I bordi vengono
lisci senza una tela enorme, e poi il lavoro si ferma: riparte `sveglia()`. Per questo
la camera non segue il mouse: ogni movimento toglierebbe la piena misura.

**Un giro solo di quadri.** Chi da dentro un quadro chiama `sveglia()` (lo fa il re quando cade)
non ne fa partire un secondo: lo segna, e il quadro in corso chiede lui il prossimo (`inCorso` in
`scena.js`). Fino alla v51 i giri diventavano due, e dal matto in poi ogni quadro si disegnava due volte.

La scacchiera si puo' abbassare a mano fin quasi al tavolo, e da li' la vernice specchiava la
stanza: un velo grigio sulle case scure. In `tavolo.js` il riflesso cala quanto piu' lo sguardo e'
radente (`velo`), e `regia.js` rifa' l'inquadratura, cosi' la scacchiera non esce di lato. Le tinte
delle case sono in `tavolo.tema()`, quelle dei pezzi in `SERIE` (`pezzi.js`). La sera, mentre si
gioca, il sole e' meno arancione che nel menu: i pezzi chiari non si confondono con le case.

**Dove si fatica si disegna piu' in piccolo**, ma solo mentre qualcosa si muove
(`scala`, fino a `minima`). Sugli schermi con un punto solo si disegna piu' fitto e si
riduce (`fitto`), o i bordi farebbero gli scalini.

**La testa di un pezzo alto copre la casa dietro.** Se si tocca un pezzo vale lui,
a meno che la casa coperta abbia piu' senso (`quantoSenso`): una casa dove si puo'
andare vale piu' di un pezzo, un pezzo che si puo' muovere piu' di uno bloccato.

## Lo schermo intero

Dalla v50 (23.12.2026), richiesta del titolare: «voglio la possibilita' quando faccio
schermo intero che occupa tutto lo schermo del gioco». Prima sparivano solo le barre del
browser: restavano la testata e il pannello di destra, e la scacchiera cresceva di poco.

`ui/fullscreen.js` scrive `<html data-intero="1">` e manda `zu:schermo-intero`. Tutto il
resto sta nella sezione 15 di `styles.css`, che senza quell'attributo non vale (lo prova
`tests/schermo-intero.test.mjs`). Ci si arriva col tasto delle impostazioni, con F11 (alla
pagina lo dice solo `display-mode`), e dove il browser non lo sa fare: li' il gioco si
prende la pagina e le barre restano.

- **Schermo largo: tre colonne.** I giocatori a sinistra, la scacchiera in mezzo, i comandi
  in basso a destra. Le due colonne ai lati sono larghe uguali, anche col foro della
  fotocamera da una parte: la scacchiera resta in centro.
- **Telefono in piedi:** i nomi sopra e sotto, i comandi in una riga. In 3D la tela sta
  dietro a tutto.
- **La camera sa dove sono i comandi.** `misura(r, s, tutto)` riempie la colonna di mezzo; i
  pezzi presi da chi guarda cominciano dal lato lontano (`postoPreso(…, dalFondo)`), o
  finirebbero sotto i pulsanti.
- **Gli orologi non si spostano mai a partita cominciata.** Con lo schermo largo i pezzi presi
  stanno oltre l'orologio (in 3D solo accanto alla scacchiera), non sotto il nome; e «Tocca a
  te», uno di fronte all'altro, tiene il suo posto anche quando tocca all'altro.
- **Uno di fronte all'altro:** la fascia di chi sta in alto e' girata di mezzo giro, quindi
  anche i suoi margini: vede il suo nome vicino a se', come chi sta in basso vede il proprio.
- **I messaggi si comportano come sul telefono:** dietro un tasto, e mandata una frase si
  richiudono (`sulComputer()` in `ui/messaggi.js`).
- **La lista delle mosse non c'e'**, tranne mentre se ne rivede una: da li' si torna alla
  partita, e i comandi aspettano.
- **L'allenatore.** Col telefono di lato sta a sinistra, sotto il nome del computer: a destra
  spingerebbe i comandi fuori dallo schermo. In piedi il suo riquadro e' alto sempre uguale,
  perche' se crescesse con la frase la scacchiera si sposterebbe a ogni mossa. Sui telefoni
  corti (e sull'iPhone in Safari, che tiene le sue barre) cede il proprio nome e «Tocca a te».
- **Le misure** sono nel banco di prova, `prove/intero/`: 27 schermi, senza niente fuori,
  niente sopra niente e niente che scorre. Resta fuori misura un caso solo: l'iPhone SE dentro
  Safari con l'allenatore e l'orologio insieme, dove la pagina scorre di 35 punti.

La home ha un velo scuro dietro le parole (`.zu-app::before`): quando la camera si avvicina la
scacchiera ci passa sotto, e «Tocca a te.» finiva sulle case chiare. A schermo intero la
testata del menu non ha piu' il suo fondo: lo sostituisce una sfumatura (`.zu-testata::before`)
che scende sotto di lei, di piu' nella home (`--sfuma`).

**La scelta del pezzo vale per una posizione sola (v50).** `chiudiSceltaVecchia()` in
`ui/board.js`: se la partita finisce, ne comincia un'altra o si torna al menu, la domanda
«Donna, Torre, Alfiere o Cavallo?» se ne va. Prima restava aperta sopra il menu.

## La fine della partita

Dalla v52, richiesta del titolare (23.12.2026): «aggiusta anche questo menu, piu' fluido e in armonia
con il sito attuale». Era un riquadro nero sopra quattro quinti del telefono; adesso e' una pagina come
la home, sezione 16 di `styles.css`: la scacchiera resta in vista, le parole ci stanno sopra, «Gioca
ancora» sta dove nella home sta «Gioca subito», e la barra di vetro ha i suoi tasti.

- **Per il codice e' ancora un foglio** (`ui/fogli.js`): fuoco, Tab, Esc e tocco fuori valgono come
  per gli altri. `<body data-fine="1">` dice al resto che e' aperta: nomi e comandi si spengono, sul
  telefono la pagina sotto non scorre.
- **Una cosa per volta.** Cade il re; un secondo e mezzo prima della pagina la camera lo porta nel posto
  che lei lascera' libero (`postoDelFinale()` in `tre/avvio.js` la misura quando e' ancora chiusa); entra
  la pagina, e la scena intanto aspetta (`sipario()` in `scena.js`); poi la scena si stampa nitida e si
  ferma, e parte il video. Insieme, su una scheda video debole, andavano a scatti: 60 ms a quadro
  contro 17.
- **La partita sotto non scorre**, nemmeno con la rotella: se no il re se ne andava da sotto le parole.
  Sul computer la barra di scorrimento sparisce e il suo posto resta vuoto (`--barra-scorre`), e il tasto
  d'oro sta dove sta quello della home, al punto.
- **Chiudendo si dissolve** (`transition: display … allow-discrete`), ma per il gioco e' gia' chiusa: i
  suoi tasti non valgono piu', cosi' un doppio tocco non comincia due partite. Dove il browser non lo
  sa fare sparisce e basta.
- **Il video sta in piedi**, com'e' nato: coricato, YouTube gli metteva due fasce nere. Le sue regole:
  il lettore e' grande almeno 200 per 200 punti, e sopra non ci va niente. Finche' non e' pronto, nel
  riquadro c'e' il cartello col titolo. Ogni video ha un lettore nuovo: cambiando l'indirizzo a quello
  di prima restava una pagina in piu' nella cronologia, e «Indietro» tornava al video.
- **Prima gli Short nuovi.** L'elenco (`data/videos.js`) ha in cima l'ultimo uscito; ogni telefono si
  ricorda quelli gia' visti e mostra il piu' nuovo fra gli altri. Visti tutti, ricomincia da quello che
  non vede da piu' tempo. Aggiungerne uno: in cima, con la data.
- **Dove il posto e' poco il video non c'e'** (telefoni molto bassi, finestre basse sul computer) e non
  si carica nemmeno: prima vengono la scacchiera e «Gioca ancora».

Si riprova con il banco della sicurezza, `prove/fine/`: le strade, i tempi dei quadri, le foto.

## Dove intervenire

| Serve | File |
|---|---|
| Aggiungere o cambiare un tempo di gioco | `src/config/app.config.js` (`TIME_CONTROLS`) |
| Attivare il multiplayer | `firebase.config.js` nella radice, copiato da `firebase.config.ESEMPIO.js` (fuori da git) |
| Rendere l'AI piu' forte | `src/engine/search.js` (tabella `LEVELS`, valutazione) |
| Cambiare i tempi di riflessione | `src/engine/search.js`, campo `timeBudgetMs` |
| Cambiare una regola del gioco | `src/engine/chess-engine.js` **e** `src/engine/scacchiera-veloce.js`: `tests/motore.test.mjs` li confronta |
| Cambiare una pagina del menu, o aggiungerne una | `index.html` (`data-pagina` dentro `#vistaMenu`), `TASTO` e `BARRA` in `src/ui/schermi.js`, `RIPRESA_DI` in `src/tre/avvio.js` per l'inquadratura. `tests/menu.test.mjs` confronta i tre elenchi |
| Cambiare il numero di versione | `CACHE_VERSION` in `sw.js` **e** «Versione …» nella pagina Info (`npm test` li confronta) |
| Aggiungere un tema di scacchiera | `src/css/styles.css` + `index.html` (menu a tendina) |
| Cambiare i tasti di gioco | `src/ui/keyboard.js` |
| Cambiare l'aspetto di una casella | `src/css/styles.css`, sezione marcatori |
| Cambiare la soglia del tempo agli sgoccioli | `src/ui/panels.js`, `LOW_TIME_SECONDS` |
| Cambiare i video di fine partita | `src/data/videos.js` |
| Cambiare la pagina di fine partita | `index.html` (`#gameOverModal`), sezione 16 di `src/css/styles.css`, `src/ui/gameover.js`. Se cambia di misura, la camera la segue da sola |
| Cambiare i permessi del database | `firebase/firestore.rules`, poi `npm run regole` prima di pubblicarle |
| Far scrivere al gioco un campo nuovo su Firestore | il codice **e** l'elenco dei campi nelle regole (`npm test` lo ricorda) |
| Cambiare cosa compare nella sala online | `src/online/lobby.js` |
| Cambiare dopo quanto si riprova una mossa, o ogni quanto si guarda la stanza | le costanti in cima a `src/online/linea.js` (ogni sguardo e' una lettura del database), poi si riprova con due browser e la linea tagliata |
| Scrivere qualcosa di nuovo in una partita cominciata | `scriviSe()` dentro `linea.consegna()`, in `src/online/firestore.js`: mai `updateDoc` |
| Cambiare i nomi che il filtro ferma | `src/online/nomi.js` (`RADICI` si cercano anche dentro una parola, `PAROLE` solo intere), poi le prove in `tests/nomi.test.mjs` con i nomi veri che devono passare |
| Cambiare la frase o il link dell'invito a un amico | `src/online/invite.js` |
| Aggiungere o cambiare una frase pronta dei messaggi | `src/online/messaggi.js`, `FRASI` e poi `FRASI_DEL_MOMENTO`, `FRASI_DEL_TURNO` o `EMOJI` (passa dal Revisore: e' testo pubblico). Il codice ha solo lettere minuscole, da 2 a 16: cosi' le regole del database non cambiano. Un codice gia' usato non si toglie: chi ha il gioco di prima puo' ancora mandarlo |
| Spegnere i messaggi a tutti, subito | `accesi()` in `firebase/firestore.rules`, e si ripubblicano le regole |
| Cambiare la domanda della sala | `subscribeToGlobalLobby` in `src/online/firestore.js`, la regola `allow list` **e** `firebase/firestore.indexes.json` (`npm test` li confronta). L'indice si pubblica per primo |
| Cambiare quando la scacchiera si gira da sola (in due) | `src/game/autoflip.js`; l'attesa prima di girare e' `FLIP_DELAY_MS` in `src/ui/orientation.js` |
| Togliere un bottone o un campo dalla pagina | `index.html` **e** il codice che lo cerca (`npm test` lo ricorda) |
| Cambiare la notazione accettata quando si scrive | `src/engine/notation.js` |
| Cambiare quanto pesa un termine della valutazione | `src/engine/search.js`, costanti in cima |
| Aggiungere un modulo | `src/...`, la lista `APP_SHELL` in `sw.js` **e** il `modulepreload` in `index.html` (`npm test` lo ricorda) |
| Cambiare un colore, un carattere o una misura dell'interfaccia | `src/css/styles.css`: i token sono in cima (`:root`), con i contrasti misurati |
| Cambiare le parole o i profili del foglio del sostegno | `index.html` (#supportSheet) e `src/ui/sostegno.js` |
| Cambiare dopo quanto la ricerca nel mondo propone il computer | `src/ui/attesa.js`, `ATTESA_PRIMA_DI_PROPORRE_MS` |
| Cambiare come si sceglie la stanza nel mondo | `src/online/lobby.js`, `pickRoomToJoin` e le due costanti `MATCH_*` |
| Quando il gioco si aggiorna da solo, e quando mostra «Ricarica» | `src/core/update.js`: da solo soltanto nella pagina di casa, con niente aperto. Una cosa nuova che sta in mezzo (un foglio, un'attesa di rete) va aggiunta in `aCasa()` |
| Aggiornare Tone.js | sostituire il file in `assets/vendor/` e l'impronta in `tests/pagina.test.mjs` |
| Aggiornare o cambiare un carattere | i file in `assets/caratteri/` con la licenza, le dichiarazioni in cima a `src/css/styles.css`, la lista `APP_SHELL` in `sw.js` e le impronte in `tests/senza-google.test.mjs`. I file sono quelli che elenca `https://fonts.googleapis.com/css2?family=...` aperto con Chrome, blocchi `latin` e `latin-ext` |
| Aggiornare Firebase | `FIREBASE` in `src/online/firestore.js` **e** i tre `modulepreload` in `index.html` (`npm test` lo ricorda) |
| Usare un'altra funzione di Firebase | in `src/online/firestore.js`: il nome fra i `let` **e** in `caricaFirebase()`. `npm test` controlla che i due elenchi siano uguali, non che il nome usato ci sia: va provato giocando |
| Cambiare una frase dell'allenatore | `src/game/allenatore.js`, oggetto `TESTI`, **e** la stessa voce in fondo ai quattro dizionari di `src/lingue/` (passa dal Revisore: e' testo pubblico) |
| Cambiare o aggiungere una frase qualunque | in italiano dov'e' (`index.html` o il modulo, dentro `traduci('…')`) **e** nei quattro dizionari di `src/lingue/`: a sinistra l'italiano, uguale fino all'ultima virgola. `npm test` dice cosa manca e cosa avanza |
| Mostrare una frase che arriva dal database | nel database resta in italiano: si traduce quando si legge (`traduci`, `nomeMostrato`), mai prima di scriverla |
| Aggiungere una lingua | il dizionario in `src/lingue/`, `DIZIONARI` in `lingua.js`, la testa e le impostazioni di `index.html`, `APP_SHELL` in `sw.js`, il servizio in `src/data/cartello.js` (`npm test` lo ricorda) |
| Cambiare quando una mossa e' un errore per l'allenatore | `src/game/allenatore.js`, `SOGLIA_ERRORE`, `SOGLIA_IMPRECISA` e `SOGLIA_REGALO` (centesimi di pedone; l'ultima vale per un pezzo lasciato da prendere), poi `tests/allenatore.test.mjs` |
| Cambiare una regola scritta o un disegno delle regole | `index.html` (#rulesSheet) e `SCHEMI` in `src/ui/regole.js`; le prove confrontano i disegni con il motore |
| Cambiare cosa si gira nel gioco di fronte | `src/css/styles.css`, sezione 13 (`data-faccia`, `data-capovolto`). Si gira il disegno `.chess-piece`, non lo strato `.piece-layer`: lo strato ha la transizione e il pezzo farebbe mezzo giro a ogni arrivo |

## Limiti noti

- Restano due cose prese da fuori: il programma di Firebase per il gioco
  online (dal sito di Google, versione fissata) e i video (YouTube). Il gioco
  non le aspetta. Tone.js e i caratteri (10.12.2026) stanno nel progetto, e
  Tailwind non c'e' piu' (1.12.2026).
- Se Firebase non arriva, il gioco ci riprova a ogni tocco su una scelta
  online, non da solo. Il tocco serve dopo che il browser ha rinunciato: in
  Chrome mezzo minuto se il server tace, subito se rifiuta. Se il server accetta
  la richiesta e poi tace, Chrome aspetta minuti, e li' conviene ricaricare la
  pagina. Provato solo in Chrome. Firefox prima della versione 155 si ricorda il
  primo fallimento (letto, non provato): anche li' si ricarica.
- Il menu puo' dire «Con una persona collegata adesso» anche se il server delle
  partite tace: guarda se si e' entrati, non se i dati sono aggiornati.
- Chi arriva da un invito vede prima il menu; il foglio dell'invito compare
  quando l'online e' pronto, anche sopra una partita gia' cominciata.
- `sw.js` non ha versionamento automatico: dopo una modifica ai file va
  alzato `CACHE_VERSION` a mano. Che tutti i moduli siano nella lista lo
  controlla un test, la versione no.
- La tabella della storia non invecchia: i punteggi crescono per tutta la
  scelta della mossa e un taglio trovato a profondita' 1 pesa quanto uno
  trovato dopo. Sulle ricerche lunghe conviene dimezzarli ogni tanto.
- La tavola di trasposizione vive per una sola mossa e si svuota a ogni
  ricerca. Tenerla fra una mossa e l'altra darebbe ancora qualcosa, ma
  servirebbe gestire l'invecchiamento delle posizioni.
- La valutazione non conosce la mobilita' dei pezzi, le catene di pedoni,
  i pezzi inchiodati e le torri sulla settima traversa.
- L'abbandono di una partita online non viene notificato all'avversario in
  tempo reale se chi abbandona chiude il browser di colpo.
- La revisione di una mossa passata, online, si apre solo se la partita e'
  stata seguita dalla prima mossa. Chi entra a partita iniziata parte da
  una posizione caricata: rigiocare la storia darebbe un'altra scacchiera,
  il modulo se ne accorge e si rifiuta di aprirsi.
- Online ogni dispositivo tiene i suoi orologi: non sono sincronizzati, e
  il tempo scaduto non viene scritto sul documento. I due schermi possono
  differire di qualche secondo.
- Le regole in `firebase/firestore.rules` controllano chi scrive e che cosa
  (campi, tipi, misure, giocatori che non si riscrivono, partita finita che
  non si tocca). Non conoscono pero' gli scacchi: un giocatore scorretto puo'
  ancora, al suo turno, scrivere una posizione che non nasce da una mossa
  legale. E non mettono un freno al numero di stanze che uno puo' creare:
  per quello serve App Check.
- I documenti delle partite finite non vengono mai cancellati.
- Se un telefono si spegne di colpo, o la pagina si chiude prima che la rete
  faccia in tempo, la sua cassetta dei messaggi resta nel database, con l'ultimo
  messaggio non letto se ce n'era uno. Si toglie da sola
  quando quella persona riapre il gioco sullo stesso telefono; se non torna piu',
  resta. La possono leggere solo i due giocatori.
- Chi ha ancora il gioco di prima non riceve messaggi, e l'altro non vede il
  bottone. Nel mondo, chi ha il gioco di prima non vede piu' la sala: lo trova
  chi ha quello nuovo e arriva dopo di lui. Passa ricaricando la pagina.
- La mossa scritta accetta solo le lettere inglesi dei pezzi (K Q R B N).
  In italiano la R vorrebbe dire re mentre qui vuol dire torre: accettare
  tutte e due le notazioni renderebbe ambigue le mosse. Per farlo
  servirebbe scegliere la lingua della notazione, non indovinarla.
- L'impronta della ripetizione comprende pezzi, turno, diritti di arrocco e
  casa di presa en passant, come fanno tutti i motori. Considera quindi
  diverse due posizioni identiche in cui la presa en passant e' segnata in
  una sola: capita di rado e sbaglia dichiarando patta un po' piu' tardi,
  mai prima.

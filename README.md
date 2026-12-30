# Scacchi ZeroUno

Scacchiera web del canale [ZeroUno Solution](https://youtube.com/@zerounosolution).
Si gioca contro l'intelligenza artificiale, in due sullo stesso dispositivo
oppure, quando Firebase e' configurato, contro altre persone in rete.

Nessuna libreria da installare e niente da costruire: moduli ES nativi, un
foglio di stile scritto a mano, e l'unico programma di terzi che serve per
giocare (Tone.js, per i suoni) sta dentro il progetto, come i caratteri. Da
fuori la pagina prende ancora due cose, e non aspetta nessuna delle due: il
programma di Firebase per il gioco online (dal sito di Google) e i video
(YouTube).
Il motore scacchistico e' scritto da zero in JavaScript puro. I disegni dei
pezzi sono di Cburnett, da Wikimedia Commons: vedi i [crediti](#crediti).

---

## Avvio in locale

L'applicazione usa moduli ES: **non si apre facendo doppio click sul file**,
serve un server web, anche minimo.

```bash
npm start
```

Poi aprire <http://127.0.0.1:8099>.

In alternativa, con Node gia' installato:

```bash
npx serve .
```

## Test

```bash
npm test
```

Le prove girano tutte fuori dal browser, senza dipendenze.

Le regole: arrocco, presa en passant, promozione, scacco matto, stallo,
materiale insufficiente (anche i soli alfieri, tutti sullo stesso colore),
patta per ripetizione, regola delle 50 mosse,
pezzi inchiodati, annullamento della mossa, lettura e scrittura FEN,
notazione non ambigua quando due pezzi arrivano sulla stessa casa.

Il gioco dell'AI: trova il matto in una mossa, prende i pezzi lasciati in
presa, non regala la propria donna, non fa scambi in perdita, rispetta il
tetto di tempo, e la tavola di trasposizione non cambia i punteggi.

La mossa scritta: notazione algebrica, due case, arrocco, promozione,
mosse ambigue e scritture che non sono mosse.

Il service worker: ogni modulo del progetto e' in cache (il guasto da
evitare e' aggiungere un file e accorgersene solo senza rete), e una versione
nuova arrivata a meta' non prende il posto di quella buona.

Senza Google (10.12.2026): per aprirsi la pagina non aspetta nessun altro
sito. Il modulo del gioco online parte anche quando Firebase tace, rifiuta o
arriva tardi, e quando Firebase ritorna basta un tocco.

I messaggi fra i due giocatori (19.12.2026): la conversazione contro un
database finto che si comporta come quello vero (ritardi, rete che cade,
pagina ricaricata, un gioco modificato che insiste), e lo schermo su una
pagina finta fatta con gli elementi veri.

Il gioco in due: la scacchiera che si gira verso chi deve muovere, il link
d'invito, la linguetta che tiene tutto insieme, e una guardia generale: ogni
pezzo di pagina che il codice va a prendere deve esistere davvero.

L'allenatore (4.12.2026): cosa vede sulla scacchiera (pezzi in pericolo,
matto in una, minaccia di matto, forchetta), come giudica una mossa con il
motore e come aiuta in due passi. Le posizioni sono vere e il motore e'
quello del gioco: un allenatore che chiama errore una mossa buona fa piu'
danno di nessun allenatore. Le prove coprono anche le correzioni della
revisione del 4.12.2026: il pezzo lasciato a un pedone, i pezzi inchiodati,
la presa al varco, il matto visto solo dopo la mossa, le strade vere per
uscire dallo scacco, la partita gia' persa.

Le regole e il gioco di fronte: il gruppo «Per imparare», i disegni del
foglio delle regole confrontati con le mosse vere del motore, il pannello
dell'allenatore, i pezzi girati per chi sta in alto e il salvataggio che si
ricorda come si giocava. Due prove girano davvero su una pagina finta: il
foglio delle regole che si riapre dall'inizio, e la fine della partita che
spegne «Tocca a te», l'orologio che correva e la riga sotto il titolo.

---

## Struttura del progetto

```
.
├── index.html                  Solo markup, e poche righe per l'apertura: se il 3D ci sara', in che lingua si gioca, e la foto per chi torna
├── manifest.webmanifest        Installazione come applicazione (PWA)
├── sw.js                       Service worker: la pagina funziona senza rete
├── package.json                Script di avvio e di test
├── firebase.json               Hosting e percorso delle regole Firestore
├── assets/apertura/            Le tre foto della scacchiera che si vedono finche' il 3D non e' pronto
├── assets/caratteri/           I caratteri, copie identiche agli originali, con le loro licenze
├── assets/icons/               Icone dell'applicazione
├── assets/vendor/              Tone.js, copia identica all'originale, con la sua licenza
├── firebase/
│   ├── firestore.rules         Regole di sicurezza del database
│   ├── firestore.indexes.json  Indici Firestore
│   ├── regole.test.mjs         Prove delle regole nell'emulatore (npm run regole)
│   └── prova-regole.mjs        Avvia l'emulatore e lancia le prove
├── src/
│   ├── main.js                 Punto di ingresso: collega i controlli e avvia
│   ├── config/app.config.js    Costanti e configurazione Firebase
│   ├── css/
│   │   └── styles.css          L'unico foglio di stile: il guscio e la scacchiera
│   ├── core/
│   │   ├── state.js            Stato condiviso dell'applicazione
│   │   ├── sound.js            Feedback sonoro
│   │   ├── persistence.js      Partita salvata nel browser
│   │   └── utils.js            Notifiche, appunti, utilita'
│   ├── lingue/
│   │   ├── lingua.js           Quale lingua, e come si traducono pagina e frasi
│   │   └── en.js fr.js de.js es.js  I dizionari: a sinistra l'italiano, a destra la traduzione
│   ├── data/
│   │   ├── cartello.js         Chi sponsorizza le partite: nome, servizio, sito
│   │   ├── pieces.js           Disegni SVG dei 12 pezzi
│   │   └── videos.js           Video del canale YouTube
│   ├── engine/
│   │   ├── chess-engine.js     Motore scacchistico, regole FIDE complete
│   │   ├── scacchiera-veloce.js  La scacchiera su cui pensa il computer
│   │   ├── search.js           Ricerca della mossa (puro, testabile)
│   │   ├── notation.js         Legge la mossa scritta (puro, testabile)
│   │   ├── ai.worker.js        La ricerca in un thread separato
│   │   └── ai.js               Ponte fra partita e ricerca
│   ├── ui/
│   │   ├── board.js            Costruzione e disegno della scacchiera
│   │   ├── input.js            Click, trascinamento, tocco, promozione
│   │   ├── keyboard.js         Gioco da tastiera e lettori di schermo
│   │   ├── moveinput.js        Campo della mossa scritta
│   │   ├── review.js           Rivedere una mossa passata
│   │   ├── panels.js           Turno, notazione, catture, orologi
│   │   ├── orientation.js      Gira la scacchiera: bottone Ruota e rotazione automatica
│   │   ├── allenatore.js       L'allenatore sullo schermo: consigli, aiuto, «Riprova»
│   │   ├── regole.js           Il foglio delle regole e i suoi disegni
│   │   ├── messaggi.js         I messaggi sullo schermo: bottone, pannello, fumetto
│   │   ├── cartello.js         Il cartello dello sponsor all'inizio di ogni partita
│   │   ├── fullscreen.js       Schermo intero: quando comincia, quando finisce
│   │   ├── foto.js             La foto dell'apertura, finche' la scena in 3D non e' pronta
│   │   ├── posa.js             Il conto delle inquadrature del menu (puro, testabile)
│   │   └── gameover.js         Fine partita e video del canale
│   ├── game/
│   │   ├── modes.js            Avvio delle modalita' di gioco
│   │   ├── allenatore.js       L'allenatore: cosa vede, cosa dice, come giudica (puro, testabile)
│   │   └── autoflip.js         In due: da che parte si guarda la scacchiera (puro, testabile)
│   └── online/
│       ├── firestore.js        Multiplayer in tempo reale
│       ├── lobby.js            Quali stanze si vedono nella sala (puro, testabile)
│       ├── messaggi.js         La conversazione fra i due giocatori (puro, testabile)
│       ├── nomi.js             I nomi offensivi che non si mostrano (puro, testabile)
│       ├── invite.js           Il link d'invito per l'amico (puro, testabile)
│       └── sync.js             La mossa dell'avversario dalla posizione (puro, testabile)
└── tests/
    ├── engine.test.mjs         Test delle regole
    ├── search.test.mjs         Test del gioco dell'AI
    ├── notation.test.mjs       Test della mossa scritta
    ├── persistence.test.mjs    Test della partita salvata
    ├── serviceworker.test.mjs  Test del service worker e della sua lista di file
    ├── aggiornamento.test.mjs  Test della versione nuova: da sola nel menu, con la fascia durante una partita
    ├── online.test.mjs         Test del gioco online e guardie di sicurezza
    ├── indue.test.mjs          Test del gioco in due: rotazione, invito, linguetta, crediti
    ├── pagina.test.mjs         Test della pagina: niente programmi esterni, un solo foglio di stile
    ├── apertura.test.mjs       Test della foto dell'apertura: cade sulla scacchiera vera, e l'attesa finisce sempre
    ├── menu.test.mjs           Test del menu, del sostegno, della condivisione e della ricerca nel mondo
    ├── allenatore.test.mjs     Test dell'allenatore, con posizioni vere e il motore del gioco
    ├── imparare.test.mjs       Test delle regole, del pannello dell'allenatore e del gioco di fronte
    ├── pezzi-presi.test.mjs    Test dei pezzi presi: la casa chiara sotto i neri, la fila che non passa sotto l'orologio
    ├── invito.test.mjs         Test dell'invito con tutte le app: Telegram, SMS, email e la copia che dice la verità
    ├── senza-google.test.mjs   Test che il gioco si apra senza Google: caratteri in casa, Firebase che manca o ritorna
    ├── messaggi.test.mjs       Test della conversazione: ordine, ritardi, rete che cade, chi esce
    ├── messaggi-schermo.test.mjs  Test dei messaggi sullo schermo e del filo col modulo online
    ├── schermo-intero.test.mjs  Test dello schermo intero: tasto, F11, Esc, i browser che non lo sanno fare
    ├── fine-partita.test.mjs   Test della pagina di fine partita: tasti, video, chiusura, la scena che aspetta
    ├── sponsor.test.mjs        Test del cartello dello sponsor: i tre secondi, la X, chi lo vede e chi no
    ├── lingue.test.mjs         Test delle lingue: non manca una frase, e si parla quella giusta
    ├── promozione.test.mjs     Test della scelta del pezzo, che vale solo per la posizione in cui si apre
    ├── aiuti/                  Un Firebase finto e una pagina finta, per provare fuori dal browser; e chi raccoglie le frasi del gioco
    └── regole.test.mjs         Test che gioco e regole del database vadano d'accordo
```

Regola del progetto: `index.html` contiene **solo** markup. Ogni stile sta nel
CSS, ogni comportamento in un modulo sotto `src/`.

Il JavaScript non scrive stringhe di classi: dichiara lo stato con un
attributo (`data-state`, `data-color`, `aria-pressed`) e il disegno lo decide
il foglio di stile. Cosi' chi cambia un modulo non rompe l'aspetto senza
accorgersene.

Lo stato che cambia vive in un unico oggetto (`src/core/state.js`) e si usa
sempre nella forma `state.campo`: i moduli ES esportano riferimenti in sola
lettura, quindi una variabile condivisa va letta e scritta attraverso
quell'oggetto.

---

## Il menu

Quattro pagine e una barra in basso, con la luce che si sposta sul tasto scelto
([`src/ui/schermi.js`](src/ui/schermi.js)). L'ha chiesta il titolare il
22.12.2026: il menu di prima, cinque righe uguali, era «troppo noioso e ti stanca».

| Tasto | Cosa c'e' |
|---|---|
| Home | «Tocca a te.» e un bottone solo: «Gioca subito» (contro il computer, livello Facile) o, se c'e' una partita lasciata a meta', «Riprendi la partita» |
| Gioca | «Come vuoi giocare?», con le tre risposte qui sotto |
| Impara | L'allenatore, i sei pezzi con le loro mosse, le regole intere |
| Info | Chi l'ha fatto, dove e come; il nostro sito, i social, la versione, l'autore dei disegni |

In 3D ogni pagina ha la sua inquadratura. In Info si vede l'ultima posizione di
Byrne contro Fischer, New York, 1956: vinse il Nero, che si scrive 0–1, il nostro nome.

## Le lingue

Richiesta del titolare (30.12.2026): «mettiamo anche la lingua en, fr, de, sp».
Il gioco parla italiano, inglese, francese, tedesco e spagnolo.

**Quale** la decidono poche righe in testa a `index.html`, prima che la pagina si
veda: quella scelta nelle impostazioni («Lingua · Language»), altrimenti la prima
del browser che sappiamo, altrimenti l'inglese. Cambiando lingua la pagina si
ricarica: una partita a metà resta salvata, e la home la propone con «Riprendi».
I motori di ricerca leggono sempre l'italiano, e in italiano restano il titolo e
la descrizione che WhatsApp mostra sotto il link.

**Come.** L'italiano resta scritto dov'e' sempre stato, nella pagina e nel codice.
Le altre lingue sono dizionari in `src/lingue/`: a sinistra la frase italiana, a
destra la sua. La pagina la traduce [`lingua.js`](src/lingue/lingua.js) appena il
dizionario arriva (in italiano non si scarica niente); le frasi del codice passano
da `traduci('…', { nome })` nel momento in cui si mostrano. L'allenatore ha la sua
parte in fondo a ogni dizionario, perche' articoli e finali dei pezzi cambiano da
una lingua all'altra.

- **Per cambiare una frase** si cambia in italiano, e a sinistra nei quattro
  dizionari insieme alla traduzione. Se una manca o avanza, `npm test` dice quale.
- **Nel database le parole restano italiane** (chi ha vinto e perche', «In attesa…»,
  i nomi che da' il gioco), e delle frasi pronte viaggia solo il codice: l'altro
  giocatore puo' avere un'altra lingua, o la versione di prima. Si traducono quando
  si leggono. I nomi scelti dalle persone non si toccano.
- La notazione (Nf6, O-O) e' uguale per tutti, con le lettere inglesi.
- **Per aggiungere una lingua**: il dizionario in `src/lingue/`, una riga in
  `lingua.js`, una nella testa e una nelle impostazioni di `index.html`, il file in
  `sw.js`, il servizio dello sponsor in `src/data/cartello.js`.

## Modalita' di gioco

| Scelta | Avversario | Serve la rete |
|---|---|---|
| Contro il computer | Il motore del gioco, 3 livelli: Facile, Medio, Difficile | No |
| Con un amico, sullo stesso telefono | Due persone, stesso dispositivo | No |
| Con un amico, con un link | L'amico che apre l'invito | Si', con Firebase |
| Online con il mondo | Una persona collegata adesso | Si', con Firebase |

Se nessuno arriva entro 30 secondi, la ricerca nel mondo lo dice e propone di
giocare contro il computer, o di aspettare ancora. Il computer si chiama
«Computer»: gli «sfidanti internazionali» con nomi di persona sono stati tolti
il 1 dicembre 2026.

**Come si incontrano due persone nel mondo** (online/firestore.js e la
funzione pura `pickRoomToJoin` in online/lobby.js): chi cerca entra nella
stanza pubblica di chi aspetta da piu' tempo; se non c'e' nessuno ne apre una
sua e da' un segno di vita ogni 20 secondi. Una stanza senza segni di vita da
75 secondi si considera abbandonata. Se due cercano nello stesso istante e
aprono due stanze, entra chi e' arrivato dopo: tutti e due guardano gli stessi
due numeri e decidono la stessa cosa. Fino al 1.12.2026 la stanza pubblica non
nasceva mai, e il «mondo» finiva sempre contro il computer.

## Il sostegno, a ogni partita

Richiesta del titolare: il gioco e' gratuito, e per tenerlo tale si chiede di
seguire ZeroUno Solution sul social che si preferisce. Il foglio
([`src/ui/sostegno.js`](src/ui/sostegno.js)) mostra i quattro profili del sito
(Instagram, Facebook, YouTube, TikTok) e un bottone per andare avanti: non
obbliga e non controlla niente. Compare prima della partita contro il
computer e in due (il computer aspetta a muovere finche' non si chiude),
durante la ricerca nel mondo (si chiude da solo quando arriva qualcuno), a
chi invita dopo che ha mandato il link e a chi riceve l'invito prima di entrare.

## Lo sponsor, all'inizio di ogni partita

Richiesta del titolare (25.12.2026): quando una partita comincia, sulla
scacchiera c'e' un cartello, «Questa partita è sponsorizzata da», con il nome
dell'azienda, il suo servizio e il bottone «Sito web». Per tre secondi si legge e
non si muove; poi in alto a destra c'e' la X. Lo toglie anche chi tocca un pezzo
o scrive una mossa.

**Per cambiare lo sponsor** si scrivono nome, servizio (anche nelle altre
quattro lingue) e sito in [`src/data/cartello.js`](src/data/cartello.js), e si
pubblica come sempre (la versione va alzata). Con `export const SPONSOR = null;` il cartello non compare.

Il resto e' in [`src/ui/cartello.js`](src/ui/cartello.js). Compare in ogni partita
nuova: contro il computer (che aspetta a muovere), con l'allenatore, in due e
online, quando i due sono al tavolo. Gli orologi partono con la prima mossa, e
online il cartello se ne va da solo se l'altro ha gia' mosso. Non c'e' per chi
riprende una partita, per chi rientra a meta' e per chi guarda.

I file, gli id e le classi si chiamano «cartello» e non «sponsor»: un
blocca-pubblicita' fermerebbe il file, e senza un file il gioco non parte. Se il
cartello viene nascosto lo stesso, la partita comincia subito.

## Condividere

«Condividi», in alto in ogni schermata, apre un foglio che propone prima una
partita con un amico e poi l'indirizzo del gioco, con WhatsApp per primo
([`src/ui/condividi.js`](src/ui/condividi.js)). Nell'invito a una partita il
riquadro sulla scacchiera ha «Invia su WhatsApp» e, sotto, «Altre app», che apre
il foglio di condivisione del telefono. Dove quel foglio non c'e' (il computer,
certe app), e dentro Facebook, Instagram e Messenger su Android, al suo posto
c'e' una riga con «Copia link», «Telegram», «SMS» (solo sul telefono) ed
«Email». Il messaggio e' gia' scritto in tutte le app. Se la copia non riesce il
gioco lo dice, e mostra il link intero, gia' selezionato.

## Salutarsi mentre si gioca

Richiesta del titolare (19.12.2026): «deve essere la possibilita di scrivere
messaggi live quando si gioca». Il 22.12.2026 ha deciso come: **solo frasi
pronte**, con tutti, anche fra amici. Il campo per scrivere non c'e' piu'. Chi
guarda la partita non manda e non legge.

Se ne vedono poche alla volta. Sei emoji, sempre gli stessi. Tre frasi del
momento: all'inizio «Ciao!», durante la partita «Bella mossa!», alla fine «Ben
giocato!». E quelle di chi deve muovere: se tocca a me «Sto pensando» e «Sono
fregato!», se tocca all'altro «Fai la mossa!», «Cosa aspetti? 😄» e «Sei ancora
lì?». La stessa non si ripete finche' qualcuno non muove, e di queste ultime tre
se ne manda una sola: tre di fila sono un assillo. Dall'altra parte puo'
esserci un bambino, e nessuno controlla: un testo scritto a mano lo rifiutano le
regole del database, in ogni partita, anche a chi avesse modificato il gioco.
Resta un solo testo che sceglie il giocatore, il suo nome: si sceglie prima, e a
partita cominciata non cambia.

Sul computer il pannello sta nella colonna di destra. Sul telefono c'e' un
bottone «Messaggi» accanto a «Tocca a te»: il pannello si apre in basso, vicino al
dito, e dopo la frase si chiude. Se si tocca la scacchiera si chiude e la mossa
vale. Quello che arriva compare in un fumetto per dieci secondi; dopo tre fumetti
non aperti cresce solo il numero, e il suono si sente al massimo ogni dieci secondi.

Il bottone compare solo se l'altro puo' ricevere. «Inviato» si legge quando il
messaggio e' arrivato davvero sull'altro schermo; se dopo dieci secondi non c'e',
il gioco lo dice. «Messaggi accesi», nelle impostazioni, li spegne subito e per
le partite dopo.

Come viaggiano lo spiega [`src/online/messaggi.js`](src/online/messaggi.js), e il
documento sull'[architettura](docs/ARCHITETTURA.md) dice perche' cosi'.

## Giocare in due sullo stesso telefono

Richiesta del titolare (4.12.2026): giocare «uno di fronte all'altro senza
dover girare il telefono». Nella pagina «Con un amico», sotto «Sullo stesso
telefono», ci sono due bottoni al posto della vecchia spunta.

**Uno di fronte all'altro.** Il telefono sta sul tavolo e la scacchiera non
gira mai. I pezzi di chi siede in alto sono girati verso di lui, e cosi' la
sua carta con l'orologio. Sulla carta di chi deve muovere compare «Tocca a
te». Sono girati anche il pezzo che si trascina e la scelta della
promozione. Il disegno lo decide il foglio di stile, dagli attributi
`data-faccia` sul body e `data-capovolto` sui pezzi
([`src/ui/board.js`](src/ui/board.js), [`src/ui/input.js`](src/ui/input.js)).

**Seduti vicini.** La scacchiera si gira da sola verso chi deve muovere,
mezzo secondo dopo la mossa. Quando girare lo decide
[`src/game/autoflip.js`](src/game/autoflip.js); chi gira davvero e'
[`src/ui/orientation.js`](src/ui/orientation.js).

Il bottone «Gira» resta in tutti e due i modi. La partita salvata si ricorda
quale dei due si stava giocando.

## Per imparare: l'allenatore e le regole

Richiesta del titolare (4.12.2026): «una sezione con le regole e una che ti
insegna a giocare con trucchi e consigli mentre giochi, tipo allenatore».
Nel menu sono una pagina: «Impara». In mezzo ci sono i sei pezzi: toccandone
uno si vede come si muove, con lo stesso disegno del foglio delle regole.

**Gioca con l'allenatore.** Una partita contro il computer al livello
Facile, col Bianco e senza orologio. Quando tocca a chi impara, il pannello
sotto la scacchiera da' un consiglio: prima lo scacco, poi un matto da dare,
una minaccia di matto, un pezzo in pericolo, poi il centro, lo sviluppo,
l'arrocco e i trucchi del mestiere. Se il motore vede una presa o una
forchetta, il consiglio generico lascia il posto a quello. Sotto scacco
dice solo le strade che ci sono davvero (spostare il re, mettere un pezzo
in mezzo, prendere chi da' scacco).

Dopo ogni mossa una riga piccola dice com'era. Se la mossa perde un pezzo,
lascia un matto o butta via molto, il computer si ferma (e il suo orologio
con lui) e l'allenatore chiede «Vuoi riprovare?»: «Riprova» toglie la
mossa, «Gioca così» la lascia. La pausa vale anche dopo «Riprendi la
partita»: l'ultima mossa si giudica di nuovo. Se in una partita gia' persa
ogni mossa perde, l'allenatore non ferma il computer. «Aiutami» indica
prima il pezzo, poi la mossa con il perche'.

Il bottone «Allenatore» sotto la scacchiera lo accende e lo spegne in ogni
partita contro il computer. Le ricerche dell'allenatore girano in un
lavoratore loro ([`src/engine/ai.js`](src/engine/ai.js)): il computer non
aspetta mai l'allenatore. La logica sta in
[`src/game/allenatore.js`](src/game/allenatore.js), pura e provata; lo
schermo in [`src/ui/allenatore.js`](src/ui/allenatore.js).

**Le regole degli scacchi.** Un foglio con le regole principali, scritte
semplici: come si vince, come si muovono i pezzi con un disegno per
ciascuno, arrocco, promozione e presa al varco, scacco, matto e patta, il
valore dei pezzi, il tempo, come si gioca qui. Si apre dalla pagina Impara, dal
pannello dell'allenatore e dalle impostazioni
([`src/ui/regole.js`](src/ui/regole.js)). I disegni nascono la prima volta
che si apre il foglio, e le prove li confrontano con le mosse vere del
motore.

---

## Tre modi di muovere

| Come | Che cosa si fa |
|---|---|
| Mouse | Si clicca il pezzo e poi la casa, oppure si trascina |
| Tastiera | Frecce per spostarsi, Invio per prendere e posare, Esc per annullare |
| Scrivendo | Si scrive la mossa nel campo sotto la scacchiera e si preme Invio (il campo non compare sul telefono, dove si tocca) |

La mossa scritta accetta la notazione algebrica (`e4`, `Nf6`, `O-O`, `e8=Q`,
con o senza `+` e `#`), gli zeri al posto delle O nell'arrocco, le due case
(`e2e4`, `e2-e4`, `e7e8n`) e tutto minuscolo.

Le lettere dei pezzi sono quelle inglesi (K Q R B N), le stesse che il
taccuino scrive. In italiano la R vorrebbe dire re mentre qui vuol dire
torre: accettare tutte e due le notazioni renderebbe ambigue le mosse.

---

## Rivedere una mossa

Ogni mossa nel taccuino e' un bottone. Cliccandola, la scacchiera torna a
com'era in quel momento; l'ultima mossa giocata resta evidenziata, cosi' si
vede sempre dove si trova la partita.

La partita vera non si tocca: la posizione rivista vive in un secondo
motore. Mentre si rivede non si puo' muovere, ma gli orologi continuano a
scorrere e l'AI puo' rispondere. Si torna alla partita con Esc, con "Torna
alla partita" o cliccando l'ultima mossa.

Nelle partite online la revisione non si apre: quelle partite cominciano da
una posizione caricata e rigiocare la storia darebbe un'altra scacchiera.

---

## Tempo di gioco

Quattro tempi: 10 minuti senza incremento, 10+5, 5+3, 3+2. Il secondo numero
e' l'incremento Fischer: chi muove si riprende quei secondi. Serve a non
perdere una partita vinta proprio nel finale, dove le mosse sono tante e
quasi obbligate.

L'elenco sta in `TIME_CONTROLS`, dentro
[`src/config/app.config.js`](src/config/app.config.js): aggiungere un tempo
vuol dire aggiungere una riga. Il tempo scelto fa parte della partita
salvata.

La partita «Gioca con l'allenatore» e' senza orologio: chi impara ha tutto
il tempo che vuole. Vale solo contro il computer (`orologioSpento` in
[`src/ui/panels.js`](src/ui/panels.js)): online e in due l'orologio c'e'
sempre. Acceso col bottone «Allenatore», in una partita col tempo,
l'orologio resta e si ferma solo mentre l'allenatore aspetta una scelta.

Chi finisce il tempo perde. Se pero' all'avversario e' rimasto solo il re,
e' patta: con il re da solo non si puo' dare matto (`soloIlRe` in
[`src/ui/panels.js`](src/ui/panels.js), revisione del 4.12.2026).

---

## La partita non si perde

Ogni mossa viene salvata nella memoria del browser. Se si chiude la pagina
per sbaglio o si ricarica, alla riapertura la partita riprende da dove era
rimasta, con la notazione, i pezzi catturati e gli orologi.

Si salvano solo le partite locali: quelle online vivono su Firestore e le
comanda anche l'avversario. Il salvataggio sparisce a fine partita e quando
se ne avvia una nuova.

---

## Si gioca anche senza mouse

| Tasto | Cosa fa |
|---|---|
| Tab | Porta il fuoco sulla scacchiera |
| Frecce | Spostano la casella attiva |
| Invio o Spazio | Selezionano un pezzo, poi muovono |
| Esc | Annulla la selezione |
| Home / Fine | Prima e ultima colonna della traversa |

Ogni casella si annuncia ai lettori di schermo con il proprio nome e il
pezzo che ci sta sopra ("E4, pedone bianco", "D5, vuota, mossa possibile").

---

## L'avversario artificiale

La ricerca sta in [`src/engine/search.js`](src/engine/search.js): minimax con
potatura alfa-beta, ordinamento delle mosse MVV-LVA, ricerca di quiescenza
sulle catture e approfondimento progressivo con tetto di tempo.

| Livello | Profondita' massima | Tempo per mossa |
|---|---|---|
| 1 — Principiante | 1 | 0,15 s, con errori voluti |
| 2 — Club | 4 | 0,5 s (di solito meno di un decimo) |
| 3 — Maestro | 8 | 0,8 s |

La profondita' effettiva dipende da quanto riesce a scendere nel tempo
concesso: la ricerca tiene sempre la mossa migliore dell'ultimo livello
completato. Dal 23.12.2026 pensa su una scacchiera fatta di soli numeri
([`scacchiera-veloce.js`](src/engine/scacchiera-veloce.js)): sullo stesso
computer passa da 47.000 a circa 400.000 posizioni al secondo, sceglie le
stesse mosse di prima e in mediogioco arriva a profondita' 6 o 7. Comincia
a pensare appena chi gioca ha mosso, mentre il pezzo sta ancora arrivando.

La stessa posizione raggiunta per ordini di mosse diversi non si ricalcola:
una tavola di trasposizione tiene da parte quello che ha gia' trovato, e la
mossa che era risultata migliore si riprova per prima. Si ricordano anche le
mosse tranquille che hanno gia' fatto saltare altri rami: a profondita' 5
fanno risparmiare dal 30% al 60% dei nodi.

Due tagli fanno il grosso del lavoro. Alla radice solo la prima mossa si
cerca per intero: le altre passano da una finestra di sondaggio che sa solo
dire peggiore, pari o forse migliore, e si ricercano per intero solo nel
terzo caso. E nei nodi interni c'e' il tratto nullo: se persino passando la
mossa il vantaggio resta, il ramo si chiude senza guardarlo. Insieme
tagliano oltre il 90% dei nodi a parita' di profondita', cioe' una o due
profondita' in piu' nello stesso tempo. In torneo, a parita' di tempo per
mossa, il primo taglio ha fatto 339 punti su 400 contro la versione senza,
e il secondo ha aggiunto altri 47 punti Elo misurati.

L'AI guarda il proprio orologio: con pochi secondi rimasti muove in fretta
invece di pensare come se avesse tutto il tempo del mondo.

E promuove anche in torre, alfiere o cavallo quando serve: ci sono posizioni
dove la donna sarebbe stallo, cioe' una partita vinta buttata via. Alla valutazione, che
contava materiale e posizione dei pezzi, si sono aggiunti pedoni doppiati,
isolati, collegati e passati, torri su colonna aperta, coppia degli alfieri e
riparo di pedoni davanti al re.

I pedoni passati poi sanno chi li scorta e chi li rincorre: il proprio re
vicino li accompagna, la torre rende di piu' da dietro, e quando il re
avversario e' fuori dal quadrato il pedone corre da solo e la valutazione
lo sa prima ancora che la ricerca veda la promozione.

Fra medio gioco e finale la valutazione passa per gradi, non di colpo: il re
smette di cercare il riparo e comincia ad andare al centro mentre i pezzi
pesanti lasciano la scacchiera. E quando l'avversario resta col re nudo,
l'AI sa come finire: prima vagava fino alla regola delle 50 mosse, e in
qualche partita arrivava a buttare via la torre perche' ormai ogni mossa
valeva zero. Ora da' matto in 12 casi su 16 invece di 10, e ci arriva in un
quarto di mosse in meno.

Ogni passo e' misurato in torneo contro la versione precedente, centinaia
di partite con aperture sorteggiate e colori invertiti: i numeri, con i
loro margini di errore, stanno in
[docs/ARCHITETTURA.md](docs/ARCHITETTURA.md).

La partita in corso viene passata alla ricerca, non solo la posizione:
cosi' l'AI sa quali posizioni sono gia' comparse e non chiude patta per
ripetizione quando sta vincendo.

Il calcolo gira in un Web Worker ([`ai.worker.js`](src/engine/ai.worker.js)),
quindi la pagina non si blocca mentre l'AI pensa: orologi, animazioni e
bottoni continuano a rispondere. Se il browser non concede i worker, la
ricerca passa nel thread principale con un tetto di tempo piu' basso.

---

## Funzionamento senza rete

[`sw.js`](sw.js) tiene in cache la pagina e i moduli: dopo la prima visita si
gioca contro l'AI e in due anche senza connessione, e l'applicazione si puo'
installare sul telefono.

**Dopo ogni modifica ai file, alzare `CACHE_VERSION` in `sw.js`**, altrimenti
chi ha gia' visitato il sito continua a vedere la versione vecchia. La
versione nuova chiede ogni file al sito, anche se il browser ne ha una copia
recente: prima, chi aveva appena aperto il gioco la riempiva con i file vecchi.
E arriva con tutto quello che serve per giocare, o non arriva: se la rete cade a
meta' resta la versione di prima, intera, e il browser ci riprova alla visita
dopo. Un'icona, un suono o un carattere perso non la fermano.

**La memoria dei telefoni si pulisce da sola.** Appena la versione nuova e' tutta
in casa, il service worker butta via i file di quelle di prima: la partita
salvata e le impostazioni restano. Chi e' fermo nella pagina di casa del menu si
ritrova il gioco aggiornato senza toccare niente; chi sta giocando vede la fascia
«Nuova versione disponibile», e si aggiorna da solo quando torna al menu
(`src/core/update.js`).

Il foglio di stile, i caratteri e Tone.js sono file del progetto come gli
altri e stanno nella stessa lista (`APP_SHELL` in `sw.js`): senza rete il
gioco ha comunque il suo aspetto e i suoi suoni.

## Se Google non risponde

Dal 10 dicembre 2026 il gioco si apre lo stesso, e si gioca contro il computer
e in due sullo stesso dispositivo. Prima i caratteri e il programma di Firebase
arrivavano da Google, e il gioco li aspettava: fermo per mezzo minuto, o per
sempre.

**I caratteri** (Inter, Cormorant Garamond, JetBrains Mono) sono in
[`assets/caratteri/`](assets/caratteri/): gli stessi file che dava Google
Fonts, senza ritocchi, dichiarati in cima a `src/css/styles.css`. L'alfabeto
normale copre l'italiano e sta nella dispensa; quello esteso si scarica solo
se serve, per esempio per il nome «Šarić». Cirillico, greco e vietnamita non
ci sono: un nome scritto cosi' prende il carattere del telefono. Come si
aggiornano lo dice la tabella «Dove intervenire» in
[`docs/ARCHITETTURA.md`](docs/ARCHITETTURA.md).

**Firebase** resta sul sito di Google, e senza Google il gioco online non c'e'
comunque. Lo chiede `caricaFirebase()` in `src/online/firestore.js`, a gioco
gia' avviato. Se dopo dieci secondi non e' arrivato, «Online con il mondo» lo
dice: «Adesso non raggiungibile: riprova tra poco». Se arriva dopo, si accende
da solo. Se invece il browser ha rinunciato, un tocco su una scelta online
riprova, senza ricaricare la pagina. La versione e' scritta in due posti,
`FIREBASE` in quel file e i tre `modulepreload` di `index.html`: un test
controlla che siano uguali.

## Tone.js tenuto in casa, e niente Tailwind

**Tone.js** e' in [`assets/vendor/`](assets/vendor/), versione 14.8.49,
identico all'originale: un test confronta la sua impronta con quella
pubblicata da cdnjs. Per aggiornarlo si sostituisce il file e si aggiorna
l'impronta nel test, sapendo di farlo.

**Tailwind non c'e' piu'** dal 1 dicembre 2026. Il foglio
[`src/css/styles.css`](src/css/styles.css) e' scritto a mano: in cima il
sistema visivo dichiarato (palette con i contrasti misurati, caratteri,
griglia), poi le sezioni numerate, e in fondo la scacchiera. Prima, a ogni
pubblicazione, il flusso scaricava Tailwind e i suoi pezzi da npm per
ricostruire un secondo foglio: un pezzo manomesso avrebbe potuto cambiare il
sito pubblicato. Adesso non si costruisce niente.

Il service worker funziona solo su HTTPS o su localhost. Aprendo i file con
un doppio click non si attiva.

---

## Attivare il multiplayer online

Senza configurazione si gioca lo stesso contro il computer e in due sullo
stesso dispositivo, e sotto «Online con il mondo» si legge «Serve la
connessione a internet». Per attivare le partite fra persone:

1. Creare un progetto su <https://console.firebase.google.com> (piano Spark,
   gratuito, senza carta di credito).
2. Attivare **Firestore Database** e, in Authentication, il metodo
   **Anonimo**.
3. Copiare [`firebase.config.ESEMPIO.js`](firebase.config.ESEMPIO.js) in
   `firebase.config.js` (stessa cartella, la radice del progetto) e riempire
   i campi con la configurazione web del proprio progetto
   (Impostazioni progetto > Le tue app > Configurazione SDK).
4. Provare le regole di sicurezza, poi pubblicarle:

```bash
npm run regole
firebase deploy --only firestore:indexes --project scacchi-zerouno
firebase deploy --only firestore:rules --project scacchi-zerouno
```

   Prima l'indice, e si aspetta che sia pronto: senza, la sala del mondo non
   risponde. L'emulatore non lo chiede, il database vero si'.

`npm run regole` mette in moto l'emulatore di Firestore sul computer e gli
manda tutto cio' che il gioco scrive davvero (deve passare) e una serie di
scritture scorrette (devono essere rifiutate). Non tocca il database vero.
Gli servono lo strumento `firebase` e Java 21 o successivo: lo script lo
cerca nel sistema e poi in `%LOCALAPPDATA%\ZeroUno-strumenti\jre-21`.

`firebase.config.js` **non entra in git**: `.gitignore` lo tiene fuori, cosi'
la chiave non finisce nello storico del repository pubblico. Chi clona il
progetto trova solo il modello a campi vuoti e ci mette la propria.

Le chiavi Firebase del client sono pubbliche per definizione: la sicurezza dei
dati dipende dalle regole in [`firebase/firestore.rules`](firebase/firestore.rules),
non dal segreto delle chiavi. Vanno comunque limitate nella console Google
(Credenziali > limitazioni per referrer HTTP e per API).

> **Sito pubblicato.** Siccome `firebase.config.js` non sta nel repository,
> il sito pubblicato avrebbe la sala mondiale spenta. Per questo c'e'
> [`.github/workflows/pubblica-il-sito.yml`](.github/workflows/pubblica-il-sito.yml):
> ricostruisce la configurazione al momento del rilascio prendendo la chiave
> dal secret `FIREBASE_API_KEY`, cosi' l'online funziona sul sito e la chiave
> non entra mai nello storico. Serve, una volta sola, il secret in
> *Settings > Secrets and variables > Actions* e *Settings > Pages > Source:
> GitHub Actions*. Senza il secret il flusso si ferma da solo senza errori, e
> il sito resta senza gioco online. Vedi
> [`NOTE-SICUREZZA-2026-11-09.md`](NOTE-SICUREZZA-2026-11-09.md).

### Consumi

Il piano gratuito Firestore concede circa 50.000 letture e 20.000 scritture al
giorno. Ogni documento consegnato dalla lobby costa una lettura a ogni persona
collegata: per questo l'ascolto della lobby e' limitato a
`LOBBY_MAX_ROOMS` stanze (25). Le stanze finite restano nel database: il gioco
cancella solo quella ancora in attesa, quando chi l'ha aperta se ne va.

Un messaggio costa due scritture (chi manda, chi prende) e quattro letture,
contando i due giocatori. Venti messaggi in una partita sono una quarantina di
scritture, oltre a quelle delle mosse.

---

## Pubblicazione

Il gioco vive su **https://scacchi.zerounosolution.com** dal 27 novembre 2026.

Si pubblica **da solo**, a ogni `git push` su `main`, con
[`.github/workflows/pubblica-il-sito.yml`](.github/workflows/pubblica-il-sito.yml)
(sorgente di Pages: «GitHub Actions», non un ramo). Il flusso, in ordine:
fa girare `npm test` e si ferma se una prova
fallisce, prepara con `strumenti/prepara-sito.mjs` una cartella `_sito` con i
**soli file del gioco**, ci scrive dentro `firebase.config.js` con la chiave presa
dai Secrets, e pubblica quella cartella.

Due cose da sapere.

**Sul sito va solo il gioco.** Fino al 27 novembre 2026 si pubblicava tutto il
repository: sul sito rispondevano anche questo README, le note di sicurezza,
`package.json`, le regole di Firestore e la cartella delle prove. Adesso la lista
di cosa esce sta in `strumenti/prepara-sito.mjs` e `tests/pubblicazione.test.mjs`
blocca la pubblicazione se rientra un file di casa o se ne manca uno che il
service worker promette.

**Il vecchio indirizzo.** `https://zerounosolution-star.github.io/scacchi-zerouno/`
risponde 301 verso il dominio nuovo e si porta dietro il codice d'invito. Chi
aveva pero' gia' giocato ha in casa la dispensa vecchia, che serve la pagina
senza passare dalla rete e quindi non vede il 301: per quelle persone c'e' un
ponte dentro `firebase.config.js`, l'unico file che passa sempre dalla rete.
Toglie la dispensa vecchia e porta la persona sul dominio nuovo.

Se un giorno si cambia indirizzo di nuovo: **prima** il DNS, **poi** il dominio in
Settings → Pages. Al contrario il sito resta staccato finche' il DNS non risponde.

Serve HTTPS, altrimenti l'installazione come applicazione (PWA) non viene proposta.

---

## Crediti

Progetto di ZeroUno Solution. Motore scacchistico e interfaccia sono
originali: nessuna libreria di scacchi esterna.

I disegni dei 12 pezzi sono di **Cburnett**, da
[Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces),
con i colori e lo spessore del tratto adattati. Licenza
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/deed.it): chiede
di nominare l'autore e la licenza e di dichiarare le modifiche, e lo stesso
vale per chi riusa i pezzi di questo progetto. La riga nella pagina Info del
menu serve a questo e non si toglie: un test la tiene ferma.

I caratteri sono **Inter** (The Inter Project Authors), **Cormorant Garamond**
(the Cormorant Project Authors) e **JetBrains Mono** (The JetBrains Mono
Project Authors), con licenza
[SIL Open Font License 1.1](https://openfontlicense.org/). I testi delle
licenze stanno accanto ai file, e si pubblicano con loro.

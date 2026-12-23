/**
 * Gli Short di ZeroUno Solution che si vedono a fine partita.
 *
 * IN CIMA IL PIU' NUOVO, con la data in cui e' uscito. A ogni partita si vede il primo che su quel
 * telefono non si e' ancora visto (`scegliVideo` in ui/gameover.js): uno Short aggiunto qui in cima
 * passa davanti a tutti. I titoli sono quelli del canale, senza cancelletti e faccine.
 *
 * Resta fuori quello che scade (il regalo di Natale) e quello che parla di questo gioco a chi ci sta
 * gia' giocando. Prima di aggiungerne uno: pubblico, in piedi, e si puo' mostrare fuori da YouTube.
 *
 * 27 novembre 2026: i video di Agjensi Okazione sono usciti da qui per decisione del titolare.
 * 23 dicembre 2026: al posto dei sei di ottobre e novembre, gli ultimi usciti («cosi' non rimangono
 * sempre i vecchi»).
 */

export const CHANNELS = {
    zerouno: {
        nome: 'ZeroUno Solution',
        url: 'https://www.youtube.com/@zerounosolution'
    }
};

export const ZEROUNO_VIDEOS = [
    { id: "K4HtTt2Za8U", uscito: "2026-12-23", title: "Cosa fai davvero quando clicchi «non sono un robot»?", channel: "zerouno" },
    { id: "XvOHeLWvljQ", uscito: "2026-12-22", title: "La stampante fa fogli bianchi? Prima di buttarla, prova questo tasto", channel: "zerouno" },
    { id: "VCV6Y0ibJEE", uscito: "2026-12-21", title: "Qualcuno legge il tuo Telegram? Lo scopri in 10 secondi", channel: "zerouno" },
    { id: "3AIwqDND4kA", uscito: "2026-12-16", title: "Hai le cuffie bluetooth? Scopri cosa possono fare", channel: "zerouno" },
    { id: "6p3cms9LMo4", uscito: "2026-12-15", title: "Agenda piena e social fermi? Ai post pensiamo noi", channel: "zerouno" },
    { id: "MQebeV82aYY", uscito: "2026-12-12", title: "«Questo messaggio è stato eliminato.» Vuoi sapere cosa c'era scritto?", channel: "zerouno" },
    { id: "Ofy3qEaSkA4", uscito: "2026-12-10", title: "Due segnali sul telefono? Internet forse passa dal numero italiano", channel: "zerouno" },
    { id: "t2zeLfYGZkw", uscito: "2026-12-08", title: "Chiamate wifi", channel: "zerouno" },
    { id: "6bSx5zAjBRw", uscito: "2026-12-04", title: "Messaggio sbagliato su WhatsApp? Hai 15 minuti per correggerlo", channel: "zerouno" },
    { id: "sWulAmh7vok", uscito: "2026-12-02", title: "Copi una cosa e perdi la prima? Tasto Windows + V e premi Attiva", channel: "zerouno" },
    { id: "raSiq85BVY0", uscito: "2026-12-01", title: "I soccorritori sanno che sei allergico? Compila la scheda medica del telefono", channel: "zerouno" },
    { id: "WxUsSU25cAk", uscito: "2026-11-30", title: "Telegiornale perso? Forse si rivede: accendi il Replay", channel: "zerouno" }
];

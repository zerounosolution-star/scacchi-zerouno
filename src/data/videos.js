/**
 * Archivio dei video del canale di casa.
 *
 * All'apertura e alla fine di ogni partita ne parte uno a caso, preso
 * dagli Short di ZeroUno Solution. Ogni voce dice da quale canale
 * viene, cosi' la carta di fine partita porta al canale giusto.
 *
 * 27 novembre 2026: i video di Agjensi Okazione sono usciti da qui per
 * decisione del titolare. Resta solo ZeroUno Solution.
 */

export const CHANNELS = {
    zerouno: {
        nome: 'ZeroUno Solution',
        url: 'https://www.youtube.com/@zerounosolution'
    }
};

export const ZEROUNO_VIDEOS = [
    { id: "N9LjtMdrhfc", title: "Telefono rubato, cosa fare? Le tue foto sono salve?", channel: "zerouno" },
    { id: "XoF_I6uazuU", title: "Si rompe il PC? E con i dati come fai?", channel: "zerouno" },
    { id: "pLdeIeBehck", title: "Come funziona un file ZIP?", channel: "zerouno" },
    { id: "J5IUAekrh-0", title: "Un giorno mamma non ci sarà più: a chi restano le sue foto?", channel: "zerouno" },
    { id: "9WOdCuXtQQg", title: "Ti alzi dalla scrivania? Blocca il PC in un secondo con Win + L", channel: "zerouno" },
    { id: "i2rxfcm2POg", title: "Aggiornare il telefono lo rallenta? Il rischio vero è rimandare", channel: "zerouno" }
];

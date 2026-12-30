/**
 * Il nome del giocatore si cambia sul posto, nella sua fascia.
 *
 * Il nome e' dove l'utente lo legge: e' li' che lo cerca per
 * cambiarlo. Una matita discreta accanto al nome apre un campo al suo
 * posto; Invio o un clic fuori salvano, Esc annulla. Il nome finisce
 * nella memoria locale e nel campo della sala online, cosi' tutte le
 * strade (partite AI, stanze, sfide mondiali) leggono lo stesso valore.
 *
 * La matita compare solo accanto al nome con "(Tu)", cioe' il
 * giocatore umano di questa partita: mai sull'AI, mai sull'avversario
 * online (il suo nome e' suo). In una partita online gia' abbinata il
 * nome e' gia' stato mandato all'avversario: li' non si cambia.
 */

import { state } from '../core/state.js';
import { showToast, getPlayerNickname, savePlayerNickname, getStoredNickname } from '../core/utils.js';
import { nomeOffensivo, NOME_RIFIUTATO } from '../online/nomi.js';
import { traduci, nomeMostrato } from '../lingue/lingua.js';

const MAX_NAME_LENGTH = 22;

/** La coppia bottone-matita / elemento del nome di ogni fascia. */
const SEATS = [
    { btn: 'editNameBtnTop', name: 'topPlayerName' },
    { btn: 'editNameBtnBottom', name: 'bottomPlayerName' }
];

/** Come si legge il proprio nome: quello scelto con «(Tu)» accanto, o «Tu» e basta. */
const conTu = (nome) => (nome ? traduci('{nome} (Tu)', { nome }) : traduci('Tu'));

/** Il nome in questa fascia e' del giocatore umano e si puo' cambiare? */
function isEditable(nameEl) {
    if (!nameEl) return false;
    const nome = nameEl.textContent.trim();
    if (nome !== traduci('Tu') && !nome.endsWith(traduci('{nome} (Tu)', { nome: '' }).trim())) return false;
    // Partita online abbinata: il nome e' gia' dall'altra parte
    if (state.gameMode === 'online' && state.currentMatchId) return false;
    return true;
}

/** Mostra o nasconde le matite secondo chi siede dove. */
export function refreshNamePencils() {
    for (const seat of SEATS) {
        const btn = document.getElementById(seat.btn);
        const nameEl = document.getElementById(seat.name);
        if (!btn || !nameEl) continue;
        btn.classList.toggle('hidden', !isEditable(nameEl));
    }
}

function startEditing(nameEl, pencilBtn) {
    if (!isEditable(nameEl)) return;

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = MAX_NAME_LENGTH;
    input.className = 'zu-name-input';
    const nomeDiPrima = nomeMostrato(getPlayerNickname());
    input.value = nomeDiPrima;
    input.setAttribute('aria-label', traduci('Il tuo nome'));

    const etichettaPrima = nameEl.textContent;
    nameEl.classList.add('hidden');
    pencilBtn.classList.add('hidden');
    nameEl.parentNode.insertBefore(input, nameEl);
    input.focus();
    input.select();

    let chiuso = false;

    function finish(salva) {
        if (chiuso) return;
        chiuso = true;
        const nuovo = input.value.trim();
        input.remove();
        nameEl.classList.remove('hidden');

        if (salva && nuovo && nomeOffensivo(nuovo)) {
            // Un nome offensivo non si salva: resta quello di prima
            nameEl.textContent = etichettaPrima;
            showToast(NOME_RIFIUTATO);
        } else if (salva && nuovo && nuovo !== nomeDiPrima) {
            savePlayerNickname(nuovo);
            // Un'unica fonte di verita': anche il campo della sala online
            const onlineInput = document.getElementById('playerNicknameInput');
            if (onlineInput) onlineInput.value = nuovo;
            nameEl.textContent = conTu(nuovo);
            showToast(traduci('Ora sei {nome}', { nome: nuovo }));
        } else {
            nameEl.textContent = etichettaPrima;
        }

        refreshNamePencils();
        pencilBtn.focus();
    }

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') finish(true);
        else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
}

export function setupNameEditing() {
    for (const seat of SEATS) {
        const btn = document.getElementById(seat.btn);
        const nameEl = document.getElementById(seat.name);
        if (!btn || !nameEl) continue;
        btn.addEventListener('click', () => startEditing(nameEl, btn));
    }

    // Il nome salvato precompila il campo della sala online
    const onlineInput = document.getElementById('playerNicknameInput');
    const salvato = getStoredNickname();
    if (onlineInput && !onlineInput.value && salvato) onlineInput.value = salvato;

    /*
     * Il nome scritto nelle impostazioni si ricorda come quello della
     * matita (prima valeva solo per la visita in corso). Un nome offensivo
     * non si salva: il campo torna al nome di prima.
     */
    if (onlineInput) {
        onlineInput.addEventListener('change', () => {
            const nuovo = onlineInput.value.trim();
            if (nuovo && nomeOffensivo(nuovo)) {
                onlineInput.value = getStoredNickname();
                showToast(NOME_RIFIUTATO);
                return;
            }
            if (nuovo === getStoredNickname()) return;
            savePlayerNickname(nuovo);
            // La fascia con «(Tu)», se il nome si puo' ancora cambiare, prende quello nuovo
            for (const seat of SEATS) {
                const nameEl = document.getElementById(seat.name);
                if (isEditable(nameEl)) nameEl.textContent = conTu(nuovo);
            }
            refreshNamePencils();
        });
    }

    refreshNamePencils();
}

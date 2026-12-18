// ============================================================
// listFile.js — Formato del file in cui un controllo a elenco salva i
// suoi elementi (vedi "File dell'elenco" in LIST_CONTROL.md):
//   { version, selected, elements: [{ number, ...dati dell'elemento }] }
//
// I dati dell'elemento dipendono dall'istanza del controllo: qui sono dati
// semplici, che chi chiama ricava dagli elementi e da cui li ricrea.
// ============================================================

import { FileData, InvalidFileError } from "./fileData.js";

const FILE_VERSION = 1;
const FILE_INDENT = 4; // [spazi]

// Testo del file con gli elementi "entries" ([{ id, data }], numero e dati
// di ognuno), di cui è selezionato quello con numero "selectedId".
export function formatListFile({ entries, selectedId }) {
    const content = {
        version: FILE_VERSION,
        selected: selectedId,
        elements: entries.map(({ id, data }) => ({ number: id, ...data }))
    };
    return JSON.stringify(content, null, FILE_INDENT) + "\n";
}

// Contenuto del file "text": { entries: [{ id, data }], selectedId }, con i
// dati di ogni elemento ancora da leggere (FileData). Lancia
// InvalidFileError se il file non è valido.
export function parseListFile(text) {
    const data = FileData.parse(text);
    if (data.number("version") !== FILE_VERSION) {
        throw new InvalidFileError("la versione del formato è sconosciuta.");
    }
    const entries = data.objects("elements").map((element) => ({
        id: element.positiveInteger("number"), data: element
    }));
    if (entries.length === 0) {
        throw new InvalidFileError("non contiene elementi.");
    }
    const ids = new Set(entries.map(({ id }) => id));
    if (ids.size < entries.length) {
        throw new InvalidFileError(`due elementi hanno lo stesso "number".`);
    }
    const selectedId = data.positiveInteger("selected");
    if (!ids.has(selectedId)) {
        throw new InvalidFileError(`"selected" non è il numero di un elemento.`);
    }
    return { entries, selectedId };
}

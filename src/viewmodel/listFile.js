// ============================================================
// listFile.js — Formato del file in cui un controllo a elenco salva i
// suoi elementi (vedi "File dell'elenco" in LIST_CONTROL.md):
//   { version, selected, elements: [{ number, ...dati dell'elemento }] }
//
// I dati dell'elemento dipendono dall'istanza del controllo: sono scritti
// e letti dalle funzioni passate come parametro.
// ============================================================

import { FileData, InvalidFileError } from "./fileData.js";

const FILE_VERSION = 1;
const FILE_INDENT = 4; // [spazi]

// Testo del file con gli elementi di "list" (SelectableList).
// "writeItem(item)" restituisce i dati di un elemento.
export function formatListFile(list, writeItem) {
    const content = {
        version: FILE_VERSION,
        selected: list.selectedId,
        elements: list.entries.map(({ id, item }) => ({ number: id, ...writeItem(item) }))
    };
    return JSON.stringify(content, null, FILE_INDENT) + "\n";
}

// Contenuto del file "text": { entries: [{ id, item }], selectedId }, da
// passare a SelectableList.replaceAll. "readItem(data, id)" crea l'elemento
// con numero "id" dai suoi dati (FileData). Lancia InvalidFileError se il
// file non è valido.
export function parseListFile(text, readItem) {
    const data = FileData.parse(text);
    if (data.number("version") !== FILE_VERSION) {
        throw new InvalidFileError("la versione del formato è sconosciuta.");
    }
    const entries = data.objects("elements").map((element) => {
        const id = element.positiveInteger("number");
        return { id: id, item: readItem(element, id) };
    });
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

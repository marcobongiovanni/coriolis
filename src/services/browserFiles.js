// ============================================================
// browserFiles.js — FileService con le finestre del browser.
//
// Apertura: finestra di scelta del file del sistema operativo.
// Salvataggio: finestra "Salva con nome" del sistema operativo, se il
// browser la offre alla pagina (Edge e Chrome, ma non in un iframe di
// un altro sito). Altrimenti il nome è chiesto dalla pagina e il file va
// nella cartella dei download.
// ============================================================

import { FileService } from "./interfaces.js";

const JSON_MIME_TYPE = "application/json";
const JSON_EXTENSION = ".json";
const DOWNLOAD_URL_LIFETIME_MS = 10000; // Tempo lasciato al browser per iniziare il download

// Nome "name" con l'estensione .json.
function withJsonExtension(name) {
    return name.toLowerCase().endsWith(JSON_EXTENSION) ? name : name + JSON_EXTENSION;
}

// Scarica il file "name" con il contenuto "blob".
function downloadFile(name, blob) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), DOWNLOAD_URL_LIFETIME_MS);
}

export class BrowserFileService extends FileService {
    #askFileName;

    // "askFileName(name)": chiede all'utente il nome del file proponendo
    // "name"; Promise del nome, o di undefined se annulla.
    constructor(askFileName) {
        super();
        this.#askFileName = askFileName;
    }

    // Vedi FileService.
    open() {
        return new Promise((resolve, reject) => {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = `${JSON_EXTENSION},${JSON_MIME_TYPE}`;
            input.addEventListener("change", () => input.files[0].text().then(resolve, reject));
            input.addEventListener("cancel", () => resolve(undefined));
            input.click();
        });
    }

    // Vedi FileService.
    async save(name, text) {
        const blob = new Blob([text], { type: JSON_MIME_TYPE });
        const picked = await this.#pickSaveFile(name);
        if (picked.cancelled) {
            return;
        }
        if (picked.file) {
            const stream = await picked.file.createWritable();
            await stream.write(blob);
            await stream.close();
            return;
        }
        const chosenName = await this.#askFileName(name);
        if (chosenName !== undefined) {
            downloadFile(withJsonExtension(chosenName), blob);
        }
    }

    // Finestra "Salva con nome" del sistema operativo: { file } con il file
    // scelto, { cancelled: true } se l'utente annulla, {} se la finestra
    // non è disponibile.
    async #pickSaveFile(name) {
        if (!window.showSaveFilePicker) {
            return {};
        }
        try {
            const file = await window.showSaveFilePicker({
                suggestedName: name,
                types: [{ description: "File JSON", accept: { [JSON_MIME_TYPE]: [JSON_EXTENSION] } }]
            });
            return { file };
        } catch (error) {
            // Gli altri errori indicano che qui la finestra non è permessa
            // (es. in Sandcastle).
            return { cancelled: error.name === "AbortError" };
        }
    }
}

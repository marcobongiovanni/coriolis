// ============================================================
// browserFiles.ts — FileService con le finestre del browser.
//
// Apertura: finestra di scelta del file del sistema operativo.
// Salvataggio: finestra "Salva con nome" del sistema operativo, se il
// browser la offre alla pagina (Edge e Chrome, ma non in un iframe di
// un altro sito). Altrimenti il nome è chiesto dalla pagina e il file va
// nella cartella dei download.
// ============================================================

import { FileAccessError, FileService } from "./interfaces.ts";

const JSON_MIME_TYPE = "application/json";
const JSON_EXTENSION = ".json";
const DOWNLOAD_URL_LIFETIME_MS = 10000; // Tempo lasciato al browser per iniziare il download

// Errori del browser quando la pagina non può aprire la finestra "Salva
// con nome" (es. in Sandcastle).
const PICKER_DENIED_ERRORS = ["SecurityError", "NotAllowedError"];

// Esito della finestra "Salva con nome" (vedi #pickSaveFile).
interface PickedFile {
    file?: FileSystemFileHandle;
    cancelled?: boolean;
}

// Esegue action(), che legge o scrive un file. Gli errori di accesso del
// browser (DOMException) diventano FileAccessError; gli altri sono
// imprevisti e restano come sono.
async function accessFile<T>(action: () => Promise<T>): Promise<T> {
    try {
        return await action();
    } catch (error) {
        if (error instanceof DOMException) {
            throw new FileAccessError(error.message, { cause: error });
        }
        throw error;
    }
}

// Scrive "blob" nel file "file" scelto nella finestra "Salva con nome".
async function writeFile(file: FileSystemFileHandle, blob: Blob): Promise<void> {
    const stream = await file.createWritable();
    await stream.write(blob);
    await stream.close();
}

// Nome "name" con l'estensione .json.
function withJsonExtension(name: string): string {
    return name.toLowerCase().endsWith(JSON_EXTENSION) ? name : name + JSON_EXTENSION;
}

// Scarica il file "name" con il contenuto "blob".
function downloadFile(name: string, blob: Blob): void {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), DOWNLOAD_URL_LIFETIME_MS);
}

export class BrowserFileService extends FileService {
    #askFileName: (name: string) => Promise<string | undefined>;

    // "askFileName(name)": chiede all'utente il nome del file proponendo
    // "name"; Promise del nome, o di undefined se annulla.
    constructor(askFileName: (name: string) => Promise<string | undefined>) {
        super();
        this.#askFileName = askFileName;
    }

    // Vedi FileService.
    open(): Promise<string | undefined> {
        return new Promise((resolve, reject) => {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = `${JSON_EXTENSION},${JSON_MIME_TYPE}`;
            input.addEventListener("change", () => {
                accessFile(() => input.files![0].text()).then(resolve, reject);
            });
            input.addEventListener("cancel", () => resolve(undefined));
            input.click();
        });
    }

    // Vedi FileService.
    async save(name: string, text: string): Promise<void> {
        const blob = new Blob([text], { type: JSON_MIME_TYPE });
        const picked = await this.#pickSaveFile(name);
        if (picked.cancelled) {
            return;
        }
        const { file } = picked;
        if (file) {
            await accessFile(() => writeFile(file, blob));
            return;
        }
        const chosenName = await this.#askFileName(name);
        if (chosenName !== undefined) {
            downloadFile(withJsonExtension(chosenName), blob);
        }
    }

    // Finestra "Salva con nome" del sistema operativo: { file } con il file
    // scelto, { cancelled: true } se l'utente annulla, {} se la finestra
    // non è disponibile o non è permessa.
    async #pickSaveFile(name: string): Promise<PickedFile> {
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
            const { name: errorName } = error as Error;
            if (errorName === "AbortError") {
                return { cancelled: true };
            }
            if (PICKER_DENIED_ERRORS.includes(errorName)) {
                return {};
            }
            throw error;
        }
    }
}

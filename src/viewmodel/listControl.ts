// ============================================================
// listControl.ts — Controllo a elenco generico: stato e comandi
// dell'elenco e dei pulsanti con cui si aggiungono, si tolgono, si
// selezionano, si salvano e si riaprono gli elementi di un insieme (vedi
// specs/LIST_CONTROL.md).
//
// Parametri di un'istanza:
//   insieme controllato             -> NumberedList (modello)
//   nome base                       -> baseName
//   regola di creazione             -> create()
//   condizione di modifica          -> isActive()
//   effetto della modifica          -> edit(change)
//   effetto della selezione         -> onSelect()
//   nome del file                   -> fileName
//   dati dell'elemento              -> writeItem(item), readItem(data)
//   condizione di salvataggio       -> isSavable()
// L'elemento selezionato è stato del controllo: se l'insieme non è vuoto è
// sempre selezionato un solo elemento. L'insieme va quindi modificato solo
// con il controllo.
//
// La sezione del pannello e la figura degli elementi sono scelte dalle
// viste.
// ============================================================

import type { NumberedEntry, NumberedList } from "../model/numberedList.ts";
import { InvalidFileError, type FileData } from "../persistence/fileData.ts";
import { formatListFile, parseListFile } from "../persistence/listFile.ts";
import { FileAccessError, type FileService } from "../services/interfaces.ts";

// Parametri del file dell'elenco (vedi il costruttore).
interface ListFileOptions<T> {
    service: FileService;
    fileName: string;
    isSavable: () => boolean;
    writeItem: (item: T) => object;
    readItem: (data: FileData, id: number) => T;
    showError: (message: string | undefined) => void;
}

// Parametri di un'istanza (vedi il costruttore).
interface ListControlOptions<T> {
    baseName: string;
    create: () => T;
    isActive: () => boolean;
    edit: (change: () => void) => void;
    onSelect: () => void;
    notify: () => void;
    file: ListFileOptions<T>;
}

// "T": tipo degli elementi.
export class ListControl<T> {
    #list: NumberedList<T>;
    #baseName: string;
    #selectedId: number | null; // Numero dell'elemento selezionato (null = insieme vuoto)
    #create: () => T;
    #isActive: () => boolean;
    #edit: (change: () => void) => void;
    #onSelect: () => void;
    #notify: () => void;
    #file: ListFileOptions<T>;

    // "list": insieme controllato (NumberedList); all'inizio è
    //   selezionato l'ultimo elemento;
    // "baseName": testo da cui si ricavano, con il numero, i nomi degli
    //   elementi;
    // "create()": restituisce un nuovo elemento da aggiungere;
    // "isActive()": vero se si possono aggiungere e togliere elementi;
    // "edit(change)": esegue la modifica change() con i suoi effetti
    //   sull'applicazione, oppure la ignora se non è permessa;
    // "onSelect()": chiamata dopo ogni cambio dell'elemento selezionato;
    // "notify()": avvisa le viste che la selezione è cambiata;
    // "file": parametri del file dell'elenco:
    //   "service": finestre di apertura e salvataggio (FileService);
    //   "fileName": nome proposto;
    //   "isSavable()": vero se si può salvare un insieme non vuoto;
    //   "writeItem(item)": dati di un elemento da scrivere;
    //   "readItem(data, id)": nuovo elemento, con numero "id", creato dai
    //     suoi dati (FileData);
    //   "showError(message)": mostra un errore (undefined = nascondi).
    constructor(
        list: NumberedList<T>,
        { baseName, create, isActive, edit, onSelect, notify, file }: ListControlOptions<T>
    ) {
        this.#list = list;
        this.#baseName = baseName;
        this.#selectedId = list.entries.at(-1)?.id ?? null;
        this.#create = create;
        this.#isActive = isActive;
        this.#edit = edit;
        this.#onSelect = onSelect;
        this.#notify = notify;
        this.#file = file;
    }

    // Numero e nome degli elementi, nell'ordine dell'elenco.
    get entries(): { id: number, name: string }[] {
        return this.#list.entries.map(({ id }) => ({ id: id, name: `${this.#baseName} ${id}` }));
    }

    // Numero dell'elemento selezionato; null se l'insieme è vuoto.
    get selectedId(): number | null {
        return this.#selectedId;
    }

    // Vero se si può aggiungere un elemento o aprire un file.
    get canEdit(): boolean {
        return this.#isActive();
    }

    // Vero se si può togliere l'elemento selezionato.
    get canRemove(): boolean {
        return this.canEdit && !this.#list.isEmpty;
    }

    // Vero se si può salvare il file.
    get canSave(): boolean {
        return this.#file.isSavable() && !this.#list.isEmpty;
    }

    // Aggiunge un nuovo elemento e lo seleziona.
    add(): void {
        this.#changeList(() => {
            this.#selectedId = this.#list.add(this.#create());
        });
    }

    // Toglie l'elemento selezionato e seleziona il seguente o, se non c'è,
    // il precedente. Senza elementi non ha effetto.
    remove(): void {
        if (this.#list.isEmpty) {
            return;
        }
        this.#changeList(() => {
            const index = this.entries.findIndex(({ id }) => id === this.#selectedId);
            this.#list.remove(this.#selectedId!);
            const { entries } = this;
            this.#selectedId = (entries[index] ?? entries[index - 1])?.id ?? null;
        });
    }

    // Seleziona l'elemento con numero "id" (ignorato se non esiste; la
    // notifica riallinea comunque le viste).
    select(id: number): void {
        if (this.entries.some((entry) => entry.id === id)) {
            this.#selectedId = id;
        }
        this.#onSelect();
        this.#notify();
    }

    // Sostituisce gli elementi con quelli di un file scelto dall'utente. Se
    // il file non si può leggere o non è valido l'insieme non cambia.
    async open(): Promise<void> {
        if (!this.canEdit) {
            return;
        }
        const { service, showError } = this.#file;
        showError(undefined);
        try {
            const text = await service.open();
            if (text !== undefined) {
                this.#replaceWithFile(text);
            }
        } catch (error) {
            this.#showExpectedError(error, FileAccessError, "Non è stato possibile aprire il file.");
        }
    }

    // Salva gli elementi in un file scelto dall'utente.
    async save(): Promise<void> {
        if (!this.canSave) {
            return;
        }
        const { service, fileName, writeItem, showError } = this.#file;
        const text = formatListFile({
            entries: this.#list.entries.map(({ id, item }) => ({ id: id, data: writeItem(item) })),
            selectedId: this.selectedId
        });
        showError(undefined);
        try {
            await service.save(fileName, text);
        } catch (error) {
            this.#showExpectedError(error, FileAccessError, "Non è stato possibile salvare il file.");
        }
    }

    // Sostituisce gli elementi con quelli del file "text", se è valido.
    #replaceWithFile(text: string): void {
        const { readItem } = this.#file;
        let entries: NumberedEntry<T>[];
        let selectedId: number | null;
        try {
            const content = parseListFile(text);
            selectedId = content.selectedId;
            entries = content.entries.map(({ id, data }) => ({ id: id, item: readItem(data, id) }));
        } catch (error) {
            this.#showExpectedError(error, InvalidFileError, `File non valido: ${(error as Error).message}`);
            return;
        }
        this.#changeList(() => {
            this.#list.replaceAll(entries);
            this.#selectedId = selectedId;
        });
    }

    // Mostra "message" se "error" è del tipo previsto "expected"; un errore
    // imprevisto è rilanciato.
    #showExpectedError(error: unknown, expected: new (message?: string) => Error, message: string): void {
        if (!(error instanceof expected)) {
            throw error;
        }
        this.#file.showError(message);
    }

    // Modifica dell'insieme, che cambia anche l'elemento selezionato.
    #changeList(change: () => void): void {
        this.#edit(() => {
            change();
            this.#onSelect();
        });
    }
}

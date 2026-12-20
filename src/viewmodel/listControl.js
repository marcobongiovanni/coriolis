// ============================================================
// listControl.js — Controllo a elenco generico: stato e comandi
// dell'elenco e dei pulsanti con cui si aggiungono, si tolgono, si
// selezionano, si salvano e si riaprono gli elementi di un insieme (vedi
// LIST_CONTROL.md).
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

import { InvalidFileError } from "../persistence/fileData.js";
import { formatListFile, parseListFile } from "../persistence/listFile.js";
import { FileAccessError } from "../services/interfaces.js";

export class ListControl {
    #list;
    #baseName;
    #selectedId; // Numero dell'elemento selezionato (null = insieme vuoto)
    #create;
    #isActive;
    #edit;
    #onSelect;
    #notify;
    #file; // Parametri del file (vedi constructor)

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
    constructor(list, { baseName, create, isActive, edit, onSelect, notify, file }) {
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

    // Elementi nell'ordine dell'elenco: [{ id, name }].
    get entries() {
        return this.#list.entries.map(({ id }) => ({ id: id, name: `${this.#baseName} ${id}` }));
    }

    // Numero dell'elemento selezionato; null se l'insieme è vuoto.
    get selectedId() {
        return this.#selectedId;
    }

    // Vero se si può aggiungere un elemento o aprire un file.
    get canEdit() {
        return this.#isActive();
    }

    // Vero se si può togliere l'elemento selezionato.
    get canRemove() {
        return this.canEdit && !this.#list.isEmpty;
    }

    // Vero se si può salvare il file.
    get canSave() {
        return this.#file.isSavable() && !this.#list.isEmpty;
    }

    // Aggiunge un nuovo elemento e lo seleziona.
    add() {
        this.#changeList(() => {
            this.#selectedId = this.#list.add(this.#create());
        });
    }

    // Toglie l'elemento selezionato e seleziona il seguente o, se non c'è,
    // il precedente. Senza elementi non ha effetto.
    remove() {
        if (this.#list.isEmpty) {
            return;
        }
        this.#changeList(() => {
            const index = this.entries.findIndex(({ id }) => id === this.#selectedId);
            this.#list.remove(this.#selectedId);
            const { entries } = this;
            this.#selectedId = (entries[index] ?? entries[index - 1])?.id ?? null;
        });
    }

    // Seleziona l'elemento con numero "id" (ignorato se non esiste; la
    // notifica riallinea comunque le viste).
    select(id) {
        if (this.entries.some((entry) => entry.id === id)) {
            this.#selectedId = id;
        }
        this.#onSelect();
        this.#notify();
    }

    // Sostituisce gli elementi con quelli di un file scelto dall'utente. Se
    // il file non si può leggere o non è valido l'insieme non cambia.
    async open() {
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
    async save() {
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
    #replaceWithFile(text) {
        const { readItem } = this.#file;
        let entries;
        let selectedId;
        try {
            const content = parseListFile(text);
            selectedId = content.selectedId;
            entries = content.entries.map(({ id, data }) => ({ id: id, item: readItem(data, id) }));
        } catch (error) {
            this.#showExpectedError(error, InvalidFileError, `File non valido: ${error.message}`);
            return;
        }
        this.#changeList(() => {
            this.#list.replaceAll(entries);
            this.#selectedId = selectedId;
        });
    }

    // Mostra "message" se "error" è del tipo previsto "expected"; un errore
    // imprevisto è rilanciato.
    #showExpectedError(error, expected, message) {
        if (!(error instanceof expected)) {
            throw error;
        }
        this.#file.showError(message);
    }

    // Modifica dell'insieme, che cambia anche l'elemento selezionato.
    #changeList(change) {
        this.#edit(() => {
            change();
            this.#onSelect();
        });
    }
}

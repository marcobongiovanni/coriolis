// ============================================================
// selectableList.js — Insieme ordinato di elementi dello stesso tipo, di
// cui uno selezionato: insieme controllato da un controllo a elenco (vedi
// LIST_CONTROL.md).
//
// Ogni elemento riceve un numero progressivo, mai riutilizzato, che lo
// identifica e ne determina il nome ("Nome base" + numero). Se l'insieme
// non è vuoto è sempre selezionato un solo elemento.
// ============================================================

export class SelectableList {
    #baseName;
    #onAdd;
    #onRemove;
    #entries = []; // [{ id, name, item }], nell'ordine di aggiunta
    #selectedEntry = null;
    #lastId = 0;

    // "baseName": testo da cui si ricavano i nomi degli elementi;
    // "onAdd(item)" e "onRemove(item)": chiamate quando un elemento entra
    // nell'insieme o ne esce.
    constructor(baseName, { onAdd = () => {}, onRemove = () => {} } = {}) {
        this.#baseName = baseName;
        this.#onAdd = onAdd;
        this.#onRemove = onRemove;
    }

    // Elementi con numero e nome: [{ id, name, item }] (copia).
    get entries() {
        return [...this.#entries];
    }

    // Elementi dell'insieme.
    get items() {
        return this.#entries.map(({ item }) => item);
    }

    // Vero se non ci sono elementi.
    get isEmpty() {
        return this.#entries.length === 0;
    }

    // Elemento selezionato; null se l'insieme è vuoto.
    get selected() {
        return this.#selectedEntry?.item ?? null;
    }

    // Numero dell'elemento selezionato; null se l'insieme è vuoto.
    get selectedId() {
        return this.#selectedEntry?.id ?? null;
    }

    // Aggiunge "item" in fondo all'insieme e lo seleziona.
    add(item) {
        const id = ++this.#lastId;
        const entry = { id: id, name: `${this.#baseName} ${id}`, item: item };
        this.#entries.push(entry);
        this.#selectedEntry = entry;
        this.#onAdd(item);
    }

    // Toglie l'elemento selezionato e seleziona il seguente o, se non
    // c'è, il precedente. Senza elementi non ha effetto.
    removeSelected() {
        if (this.isEmpty) {
            return;
        }
        const index = this.#entries.indexOf(this.#selectedEntry);
        const [{ item }] = this.#entries.splice(index, 1);
        this.#selectedEntry = this.#entries[index] ?? this.#entries[index - 1] ?? null;
        this.#onRemove(item);
    }

    // Seleziona l'elemento con numero "id" (ignorato se non esiste).
    select(id) {
        this.#selectedEntry = this.#entries.find((entry) => entry.id === id) ?? this.#selectedEntry;
    }
}

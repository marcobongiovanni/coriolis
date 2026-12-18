// ============================================================
// selectableList.js — Insieme ordinato di elementi dello stesso tipo, di
// cui uno selezionato: insieme controllato da un controllo a elenco (vedi
// LIST_CONTROL.md).
//
// Ogni elemento riceve un numero progressivo, mai riutilizzato, che lo
// identifica e ne determina il nome ("Nome base" + numero). Se l'insieme
// non è vuoto è sempre selezionato un solo elemento. La numerazione
// ricomincia solo se tutti gli elementi sono sostituiti.
// ============================================================

// Verifica che i numeri degli elementi "entries" ([{ id }]) siano interi
// maggiori di 0 e distinti.
function requireValidIds(entries) {
    const ids = entries.map(({ id }) => id);
    if (!ids.every((id) => Number.isInteger(id) && id > 0) || new Set(ids).size < ids.length) {
        throw new RangeError("I numeri degli elementi devono essere interi maggiori di 0 e distinti.");
    }
}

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
        this.#append(this.#lastId + 1, item);
    }

    // Sostituisce tutti gli elementi con "entries" ([{ id, item }]) e
    // seleziona quello con numero "selectedId". La numerazione riprende dal
    // numero più alto. Se i numeri non sono validi (vedi requireValidIds)
    // lancia un errore e l'insieme non cambia.
    replaceAll(entries, selectedId) {
        requireValidIds(entries);
        const removed = this.items;
        this.#entries = [];
        this.#selectedEntry = null;
        this.#lastId = 0;
        removed.forEach((item) => this.#onRemove(item));
        entries.forEach(({ id, item }) => this.#append(id, item));
        this.select(selectedId);
    }

    // Aggiunge in fondo "item" con il numero "id" e lo seleziona.
    #append(id, item) {
        const entry = { id: id, name: `${this.#baseName} ${id}`, item: item };
        this.#entries.push(entry);
        this.#selectedEntry = entry;
        this.#lastId = Math.max(this.#lastId, id);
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

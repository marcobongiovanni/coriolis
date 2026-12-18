// ============================================================
// numberedList.js — Insieme ordinato di elementi numerati dello stesso
// tipo: insieme controllato da un controllo a elenco (vedi
// LIST_CONTROL.md).
//
// Ogni elemento riceve un numero progressivo, mai riutilizzato, che lo
// identifica e ne determina il nome ("Nome base" + numero). La numerazione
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

export class NumberedList {
    #baseName;
    #onAdd;
    #onRemove;
    #entries = []; // [{ id, name, item }], nell'ordine di aggiunta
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

    // Aggiunge "item" in fondo all'insieme e ne restituisce il numero.
    add(item) {
        const id = this.#lastId + 1;
        this.#append(id, item);
        return id;
    }

    // Sostituisce tutti gli elementi con "entries" ([{ id, item }]). La
    // numerazione riprende dal numero più alto. Se i numeri non sono validi
    // (vedi requireValidIds) lancia un errore e l'insieme non cambia.
    replaceAll(entries) {
        requireValidIds(entries);
        const removed = this.items;
        this.#entries = [];
        this.#lastId = 0;
        removed.forEach((item) => this.#onRemove(item));
        entries.forEach(({ id, item }) => this.#append(id, item));
    }

    // Aggiunge in fondo "item" con il numero "id".
    #append(id, item) {
        this.#entries.push({ id: id, name: `${this.#baseName} ${id}`, item: item });
        this.#lastId = Math.max(this.#lastId, id);
        this.#onAdd(item);
    }

    // Toglie l'elemento con numero "id" (ignorato se non esiste).
    remove(id) {
        const index = this.#entries.findIndex((entry) => entry.id === id);
        if (index < 0) {
            return;
        }
        const [{ item }] = this.#entries.splice(index, 1);
        this.#onRemove(item);
    }
}

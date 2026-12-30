// ============================================================
// numberedList.ts — Insieme ordinato di elementi numerati dello stesso
// tipo.
//
// Ogni elemento riceve un numero progressivo, mai riutilizzato, che lo
// identifica. La numerazione ricomincia solo se tutti gli elementi sono
// sostituiti.
// ============================================================

// Elemento dell'insieme con il suo numero.
export interface NumberedEntry<T> {
    id: number;
    item: T;
}

// Funzioni chiamate quando un elemento entra nell'insieme o ne esce.
interface ListCallbacks<T> {
    onAdd?: (item: T) => void;
    onRemove?: (item: T) => void;
}

// Verifica che i numeri degli elementi "entries" ([{ id }]) siano interi
// maggiori di 0 e distinti.
function requireValidIds(entries: { id: number }[]): void {
    const ids = entries.map(({ id }) => id);
    if (!ids.every((id) => Number.isInteger(id) && id > 0) || new Set(ids).size < ids.length) {
        throw new RangeError("I numeri degli elementi devono essere interi maggiori di 0 e distinti.");
    }
}

export class NumberedList<T> {
    #onAdd: (item: T) => void;
    #onRemove: (item: T) => void;
    #entries: NumberedEntry<T>[] = []; // Nell'ordine di aggiunta
    #lastId = 0;

    // "onAdd(item)" e "onRemove(item)": chiamate quando un elemento entra
    // nell'insieme o ne esce.
    constructor({ onAdd = () => {}, onRemove = () => {} }: ListCallbacks<T> = {}) {
        this.#onAdd = onAdd;
        this.#onRemove = onRemove;
    }

    // Elementi con il loro numero: [{ id, item }] (copia).
    get entries(): NumberedEntry<T>[] {
        return [...this.#entries];
    }

    // Elementi dell'insieme.
    get items(): T[] {
        return this.#entries.map(({ item }) => item);
    }

    // Elemento con numero "id"; undefined se non esiste (null: nessun
    // numero).
    itemWithId(id: number | null): T | undefined {
        return this.#entries.find((entry) => entry.id === id)?.item;
    }

    // Vero se non ci sono elementi.
    get isEmpty(): boolean {
        return this.#entries.length === 0;
    }

    // Aggiunge "item" in fondo all'insieme e ne restituisce il numero.
    add(item: T): number {
        const id = this.#lastId + 1;
        this.#append(id, item);
        return id;
    }

    // Sostituisce tutti gli elementi con "entries" ([{ id, item }]). La
    // numerazione riprende dal numero più alto. Se i numeri non sono validi
    // (vedi requireValidIds) lancia un errore e l'insieme non cambia.
    replaceAll(entries: NumberedEntry<T>[]): void {
        requireValidIds(entries);
        const removed = this.items;
        this.#entries = [];
        this.#lastId = 0;
        removed.forEach((item) => this.#onRemove(item));
        entries.forEach(({ id, item }) => this.#append(id, item));
    }

    // Aggiunge in fondo "item" con il numero "id".
    #append(id: number, item: T): void {
        this.#entries.push({ id: id, item: item });
        this.#lastId = Math.max(this.#lastId, id);
        this.#onAdd(item);
    }

    // Toglie l'elemento con numero "id" (ignorato se non esiste).
    remove(id: number): void {
        const index = this.#entries.findIndex((entry) => entry.id === id);
        if (index < 0) {
            return;
        }
        const [{ item }] = this.#entries.splice(index, 1);
        this.#onRemove(item);
    }
}

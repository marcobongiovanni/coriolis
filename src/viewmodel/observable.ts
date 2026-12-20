// ============================================================
// observable.ts — Notifica di eventi con nome.
//
// Chi emette gli eventi conserva l'oggetto come privato ed espone solo
// on(): così nessun altro può emetterli.
// ============================================================

// "E": argomenti di ogni evento, per nome (es. { error: [message: string] }).
export class Observable<E extends Record<keyof E, unknown[]>> {
    // Funzioni registrate per ogni evento.
    #listeners = new Map<keyof E, ((...args: any[]) => void)[]>();

    // Registra "listener", chiamato a ogni emissione di "event".
    on<K extends keyof E>(event: K, listener: (...args: E[K]) => void): void {
        if (!this.#listeners.has(event)) {
            this.#listeners.set(event, []);
        }
        this.#listeners.get(event)!.push(listener);
    }

    // Chiama, nell'ordine di registrazione, le funzioni registrate per
    // "event", passando loro "args".
    emit<K extends keyof E>(event: K, ...args: E[K]): void {
        (this.#listeners.get(event) || []).forEach((listener) => listener(...args));
    }
}

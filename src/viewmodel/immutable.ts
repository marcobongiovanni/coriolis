// ============================================================
// immutable.ts — Stato in sola lettura per le viste.
// ============================================================

// Blocca "value" e tutto ciò che contiene, e lo restituisce: da usare solo
// su oggetti creati per le viste, non su quelli del modello.
export function deepFreeze<T>(value: T): T {
    if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach(deepFreeze);
    }
    return value;
}

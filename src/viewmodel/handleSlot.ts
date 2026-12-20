// ============================================================
// handleSlot.ts — Maniglia a cui è collegato un controllo.
//
// La grandezza di un controllo può appartenere all'elemento selezionato di
// un insieme: quando la selezione cambia, cambia anche la maniglia. Chi
// crea il controllo conserva questo oggetto e sostituisce la maniglia con
// connect(); il controllo la legge soltanto e non espone né l'oggetto né la
// maniglia, quindi le viste non possono cambiarla.
// ============================================================

import type { ControlHandle } from "./controlHandle.ts";

// "H": tipo della maniglia.
export class HandleSlot<H extends ControlHandle<any, any>> {
    #current: H | null;

    // "handle": maniglia iniziale o null.
    constructor(handle: H | null = null) {
        this.#current = handle;
    }

    // Maniglia attuale o null.
    get current(): H | null {
        return this.#current;
    }

    // Passa alla maniglia "handle" (o null). La modalità attiva passa alla
    // nuova maniglia, se la ammette.
    connect(handle: H | null): void {
        if (handle === this.#current) {
            return;
        }
        const mode = this.#current?.mode ?? null;
        this.#current?.setMode(null);
        this.#current = handle;
        this.#current?.setMode(mode);
    }
}

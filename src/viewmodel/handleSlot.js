// ============================================================
// handleSlot.js — Maniglia a cui è collegato un controllo.
//
// La grandezza di un controllo può appartenere all'elemento selezionato di
// un insieme: quando la selezione cambia, cambia anche la maniglia. Chi
// crea il controllo conserva questo oggetto e sostituisce la maniglia con
// connect(); il controllo la legge soltanto e non espone né l'oggetto né la
// maniglia, quindi le viste non possono cambiarla.
// ============================================================

export class HandleSlot {
    #current;

    // "handle": maniglia iniziale (ControlHandle) o null.
    constructor(handle = null) {
        this.#current = handle;
    }

    // Maniglia attuale (ControlHandle) o null.
    get current() {
        return this.#current;
    }

    // Passa alla maniglia "handle" (o null). La modalità attiva passa alla
    // nuova maniglia, se la ammette.
    connect(handle) {
        if (handle === this.#current) {
            return;
        }
        const mode = this.#current?.mode ?? null;
        this.#current?.setMode(null);
        this.#current = handle;
        this.#current?.setMode(mode);
    }
}

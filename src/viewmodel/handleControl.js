// ============================================================
// handleControl.js — Parte comune ai controlli che modificano una
// grandezza sia dai campi del pannello sia da una maniglia nella scena:
// CartesianControl e SphericalControl (vedi HANDLE_CONTROL.md).
//
// Parametri comuni di un'istanza:
//   terna di riferimento e dimensione della maniglia
//                              -> ControlHandle (modello)
//   condizione di attivazione  -> isActive()
//   effetto della modifica     -> edit(change)
// La sezione del pannello e le etichette dei campi sono scelte da
// PanelView. Le sottoclassi aggiungono le singole coordinate della
// grandezza e le loro unità.
// ============================================================

export class HandleControl {
    #handle;
    #isActive;
    #edit;
    #notify;

    // "handle": maniglia con la grandezza che modifica (ControlHandle);
    // "isActive()": vero se la grandezza si può modificare;
    // "edit(change)": esegue la modifica change() con i suoi effetti
    //   sull'applicazione, oppure la ignora se il controllo non è attivo;
    // "notify()": avvisa le viste che lo stato del controllo è cambiato.
    constructor(handle, { isActive, edit, notify }) {
        this.#handle = handle;
        this.#isActive = isActive;
        this.#edit = edit;
        this.#notify = notify;
    }

    // Vero se il controllo è attivo.
    get active() {
        return this.#isActive();
    }

    // --------------------------------------------------
    // COORDINATE
    // --------------------------------------------------

    // Copia delle coordinate della grandezza controllata.
    get coordinates() {
        return this.#handle.target.coordinates;
    }

    // Modifica una o più coordinate ("changes" come nel metodo change
    // della grandezza controllata, che le valida).
    change(changes) {
        this.#edit(() => this.#handle.target.change(changes));
    }

    // Vero se il campo della modalità "mode" è attivo.
    isFieldActive(mode) {
        return this.active && this.#handle.isModeAllowed(mode);
    }

    // --------------------------------------------------
    // MANIGLIA
    // --------------------------------------------------

    // Modalità della maniglia, nell'ordine delle figure rossa, verde e
    // blu.
    get handleModes() {
        return this.#handle.modes;
    }

    // Modalità attiva (una di handleModes) o null.
    get handleMode() {
        return this.#handle.mode;
    }

    // Dimensione della maniglia [m].
    get handleSize() {
        return this.#handle.size;
    }

    // La maniglia si vede quando ha una modalità, il controllo è attivo e
    // le sue figure hanno estensione.
    get handleVisible() {
        return this.handleMode !== null && this.active && this.#handle.hasExtent;
    }

    // Imposta la modalità della maniglia (una di handleModes o null). Una
    // modalità è accettata solo se il controllo è attivo e la maniglia la
    // ammette. Restituisce true se la modalità richiesta è quella attiva.
    setHandleMode(mode) {
        if (mode !== this.handleMode && (mode === null || this.active) && this.#handle.isModeAllowed(mode)) {
            this.#handle.setMode(mode);
            this.#notify();
        }
        return this.handleMode === mode && (mode === null || this.active);
    }

    // Inizio del trascinamento della maniglia. Restituisce true se il
    // trascinamento è possibile.
    beginDrag() {
        if (this.handleVisible) {
            this.#handle.beginDrag();
        }
        return this.#handle.dragging;
    }

    // Trascinamento: "offset" è lo spostamento dall'inizio nella modalità
    // attiva, in gradi sugli angoli e in metri sulle lunghezze.
    drag(offset) {
        if (this.#handle.dragging) {
            this.#edit(() => this.#handle.drag(offset));
        }
    }

    // Fine del trascinamento.
    endDrag() {
        this.#handle.endDrag();
    }
}

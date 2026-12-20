// ============================================================
// handleControl.js — Parte comune ai controlli che modificano una
// grandezza sia dai campi del pannello sia da una maniglia nella scena:
// CartesianControl e SphericalControl (vedi HANDLE_CONTROL.md).
//
// Parametri comuni di un'istanza:
//   terna di riferimento e dimensione della maniglia
//                              -> ControlHandle
//   condizione di attivazione  -> isActive()
//   effetto della modifica     -> edit(change)
// La grandezza può appartenere all'elemento selezionato di un insieme:
// quando la selezione cambia, setHandle() passa il controllo alla maniglia
// del nuovo elemento. Senza maniglia il controllo non è attivo.
//
// La sezione del pannello e le etichette dei campi sono scelte da
// PanelView. Le sottoclassi aggiungono le singole coordinate della
// grandezza e le loro unità.
// ============================================================

export class HandleControl {
    #handle;
    #modes;
    #isActive;
    #edit;
    #notify;

    // "handle": maniglia con la grandezza che modifica (ControlHandle) o
    //   null;
    // "modes": modalità della maniglia, nell'ordine delle figure rossa,
    //   verde e blu;
    // "isActive()": vero se la grandezza si può modificare;
    // "edit(change)": esegue la modifica change() con i suoi effetti
    //   sull'applicazione, oppure la ignora se il controllo non è attivo;
    // "notify()": avvisa le viste che lo stato del controllo è cambiato.
    constructor(handle, modes, { isActive, edit, notify }) {
        this.#handle = handle;
        this.#modes = Object.freeze([...modes]);
        this.#isActive = isActive;
        this.#edit = edit;
        this.#notify = notify;
    }

    // Vero se il controllo è attivo.
    get active() {
        return this.#handle !== null && this.#isActive();
    }

    // Passa alla maniglia "handle" (o null). La modalità attiva passa alla
    // nuova maniglia, se la ammette.
    setHandle(handle) {
        if (handle === this.#handle) {
            return;
        }
        const mode = this.handleMode;
        this.#handle?.setMode(null);
        this.#handle = handle;
        this.#handle?.setMode(mode);
    }

    // --------------------------------------------------
    // COORDINATE
    // --------------------------------------------------

    // Copia delle coordinate della grandezza controllata; senza maniglia
    // non ne contiene nessuna.
    get coordinates() {
        return this.#handle?.target.coordinates ?? {};
    }

    // Modifica una o più coordinate ("changes" come nel metodo change
    // della grandezza controllata, che le valida). Senza maniglia è ignorata
    // (la notifica riallinea comunque le viste).
    change(changes) {
        if (this.#handle === null) {
            this.#notify();
            return;
        }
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
        return this.#modes;
    }

    // Modalità attiva (una di handleModes) o null.
    get handleMode() {
        return this.#handle?.mode ?? null;
    }

    // Dimensione della maniglia [m]; undefined senza maniglia.
    get handleSize() {
        return this.#handle?.size;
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
        if (mode !== this.handleMode && (mode === null || this.isFieldActive(mode))) {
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
        return this.#dragging;
    }

    // Trascinamento: "offset" è lo spostamento dall'inizio nella modalità
    // attiva, in gradi sugli angoli e in metri sulle lunghezze.
    drag(offset) {
        if (this.#dragging) {
            this.#edit(() => this.#handle.drag(offset));
        }
    }

    // Fine del trascinamento.
    endDrag() {
        this.#handle?.endDrag();
    }

    // Vero durante un trascinamento.
    get #dragging() {
        return this.#handle?.dragging ?? false;
    }
}

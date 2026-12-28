// ============================================================
// handleControl.ts — Parte comune ai controlli che modificano una
// grandezza sia dai campi del pannello sia da una maniglia nella scena:
// CartesianControl e SphericalControl (vedi specs/HANDLE_CONTROL.md).
//
// Parametri comuni di un'istanza:
//   terna di riferimento e dimensione della maniglia
//                              -> ControlHandle
//   condizione di attivazione  -> isActive()
//   effetto della modifica     -> edit(change)
// La grandezza può appartenere all'elemento selezionato di un insieme:
// per questo il controllo legge la maniglia attuale da un HandleSlot, che
// solo chi lo ha creato può cambiare. Senza maniglia il controllo non è
// attivo.
//
// La sezione del pannello e le etichette dei campi sono scelte da
// PanelView. Le sottoclassi aggiungono le singole coordinate della
// grandezza e le loro unità e possono ridefinire constrained, per i limiti
// propri dell'istanza.
// ============================================================

import type { ValidatedQuantity } from "../model/validatedQuantity.ts";
import type { ControlHandle } from "./controlHandle.ts";
import type { HandleSlot } from "./handleSlot.ts";

// Parametri comuni di un'istanza (vedi il costruttore).
export interface HandleControlOptions {
    isActive: () => boolean;
    edit: (change: () => void) => void;
    notify: () => void;
}

// "M": modalità della maniglia; "C": coordinate della grandezza controllata.
export class HandleControl<M extends string, C extends object> {
    #slot: HandleSlot<ControlHandle<M, ValidatedQuantity<C>>>;
    #modes: readonly M[];
    #isActive: () => boolean;
    #edit: (change: () => void) => void;
    #notify: () => void;

    // "slot": maniglia attuale, con la grandezza che modifica (HandleSlot);
    // "modes": modalità della maniglia, nell'ordine delle figure rossa,
    //   verde e blu;
    // "isActive()": vero se la grandezza si può modificare;
    // "edit(change)": esegue la modifica change() con i suoi effetti
    //   sull'applicazione, oppure la ignora se il controllo non è attivo;
    // "notify()": avvisa le viste che lo stato del controllo è cambiato.
    constructor(
        slot: HandleSlot<ControlHandle<M, ValidatedQuantity<C>>>, modes: M[],
        { isActive, edit, notify }: HandleControlOptions
    ) {
        this.#slot = slot;
        this.#modes = Object.freeze([...modes]);
        this.#isActive = isActive;
        this.#edit = edit;
        this.#notify = notify;
    }

    // Maniglia attuale o null.
    get #handle(): ControlHandle<M, ValidatedQuantity<C>> | null {
        return this.#slot.current;
    }

    // Vero se il controllo è attivo.
    get active(): boolean {
        return this.#handle !== null && this.#isActive();
    }

    // --------------------------------------------------
    // COORDINATE
    // --------------------------------------------------

    // Copia delle coordinate della grandezza controllata; senza maniglia
    // non ne contiene nessuna.
    get coordinates(): Partial<C> {
        return this.#handle?.target.coordinates ?? {};
    }

    // Modifica una o più coordinate ("changes" come nel metodo change
    // della grandezza controllata, che le valida), entro i limiti
    // dell'istanza (vedi constrained). Senza maniglia è ignorata (la
    // notifica riallinea comunque le viste).
    change(changes: Partial<C>): void {
        if (this.#handle === null) {
            this.#notify();
            return;
        }
        this.#edit(() => this.#apply(changes));
    }

    // Coordinate "changes" portate entro i limiti propri dell'istanza, che
    // si aggiungono alle regole di validità della grandezza. Senza limiti
    // propri restano come sono.
    protected constrained(changes: Partial<C>): Partial<C> {
        return changes;
    }

    // Applica alla grandezza controllata le coordinate "changes", entro i
    // limiti dell'istanza.
    #apply(changes: Partial<C>): void {
        this.#handle!.target.change(this.constrained(changes));
    }

    // Vero se il campo della modalità "mode" è attivo.
    isFieldActive(mode: M): boolean {
        return this.active && this.#handle!.isModeAllowed(mode);
    }

    // --------------------------------------------------
    // MANIGLIA
    // --------------------------------------------------

    // Modalità della maniglia, nell'ordine delle figure rossa, verde e
    // blu.
    get handleModes(): readonly M[] {
        return this.#modes;
    }

    // Modalità attiva (una di handleModes) o null.
    get handleMode(): M | null {
        return this.#handle?.mode ?? null;
    }

    // Dimensione della maniglia [m]; undefined senza maniglia.
    get handleSize(): number | undefined {
        return this.#handle?.size;
    }

    // La maniglia si vede quando ha una modalità, il controllo è attivo e
    // le sue figure hanno estensione.
    get handleVisible(): boolean {
        return this.handleMode !== null && this.active && this.#handle!.hasExtent;
    }

    // Imposta la modalità della maniglia (una di handleModes o null). Una
    // modalità è accettata solo se il controllo è attivo e la maniglia la
    // ammette. Restituisce true se la modalità richiesta è quella attiva.
    setHandleMode(mode: M | null): boolean {
        if (mode !== this.handleMode && (mode === null || this.isFieldActive(mode))) {
            this.#handle!.setMode(mode);
            this.#notify();
        }
        return this.handleMode === mode && (mode === null || this.active);
    }

    // Inizio del trascinamento della maniglia. Restituisce true se il
    // trascinamento è possibile.
    beginDrag(): boolean {
        if (this.handleVisible) {
            this.#handle!.beginDrag();
        }
        return this.#dragging;
    }

    // Trascinamento: "offset" è lo spostamento dall'inizio nella modalità
    // attiva, in gradi sugli angoli e in metri sulle lunghezze.
    drag(offset: number): void {
        const changes = this.#handle?.dragChanges(offset);
        if (changes !== undefined) {
            this.#edit(() => this.#apply(changes as Partial<C>));
        }
    }

    // Fine del trascinamento.
    endDrag(): void {
        this.#handle?.endDrag();
    }

    // Vero durante un trascinamento.
    get #dragging(): boolean {
        return this.#handle?.dragging ?? false;
    }
}

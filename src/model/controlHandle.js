// ============================================================
// controlHandle.js — Parte comune alle maniglie che modificano una
// grandezza controllata trascinandole nella scena: CartesianHandle e
// SphericalHandle (vedi HANDLE_CONTROL.md).
//
// È la terna di riferimento della grandezza (EnuFrame), posizionata con
// placeAt() da chi possiede la maniglia. Opera in una modalità alla
// volta, una per coordinata della grandezza; senza modalità (null) non è
// in uso.
//
// Le sottoclassi danno la coordinata modificata da ogni modalità e possono
// ridefinire isModeAllowed, hasExtent e variation.
// ============================================================

import { EnuFrame } from "./enuFrame.js";

export class ControlHandle extends EnuFrame {
    target; // Grandezza controllata (ControlledQuantity)
    modes;  // Modalità, nell'ordine delle figure rossa, verde e blu
    size;   // Dimensione della maniglia [m]

    #coordinateNames; // { modalità: nome della coordinata di "target" }
    #mode = null;
    #dragStart; // Coordinate all'inizio del trascinamento

    // "coordinateNames": coordinata modificata da ogni modalità, nell'ordine
    // delle figure rossa, verde e blu.
    constructor(target, coordinateNames, size) {
        super();
        this.target = target;
        this.modes = Object.keys(coordinateNames);
        this.size = size;
        this.#coordinateNames = coordinateNames;
    }

    // Modalità attiva (una di "modes") o null.
    get mode() {
        return this.#mode;
    }

    // Vero se la modalità "mode" si può attivare; null (nessuna
    // modalità) sempre.
    isModeAllowed(mode) {
        return mode === null || this.modes.includes(mode);
    }

    // Imposta la modalità "mode" (ignorata se non ammessa). Un cambio di
    // modalità conclude il trascinamento in corso.
    setMode(mode) {
        if (mode !== this.#mode && this.isModeAllowed(mode)) {
            this.#mode = mode;
            this.endDrag();
        }
    }

    // Vero se le figure della maniglia hanno estensione, cioè si possono
    // disegnare.
    get hasExtent() {
        return true;
    }

    // --------------------------------------------------
    // TRASCINAMENTO
    // --------------------------------------------------

    // Vero durante un trascinamento.
    get dragging() {
        return this.#dragStart !== undefined;
    }

    // Inizia il trascinamento nella modalità attiva: memorizza le
    // coordinate a cui si sommano gli spostamenti (vedi drag).
    beginDrag() {
        this.#dragStart = this.#mode === null ? undefined : this.target.coordinates;
    }

    // Sposta la grandezza di "offset" dall'inizio del trascinamento nella
    // modalità attiva: gradi sugli angoli, metri sulle lunghezze.
    drag(offset) {
        if (this.dragging) {
            const name = this.#coordinateNames[this.#mode];
            this.target.change({ [name]: this.#dragStart[name] + this.variation(offset) });
        }
    }

    // Variazione della coordinata della modalità attiva, nella sua unità,
    // per uno spostamento "offset" (vedi drag).
    variation(offset) {
        return offset;
    }

    // Conclude il trascinamento.
    endDrag() {
        this.#dragStart = undefined;
    }
}

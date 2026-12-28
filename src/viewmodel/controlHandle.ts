// ============================================================
// controlHandle.ts — Parte comune alle maniglie che modificano una
// grandezza controllata trascinandole nella scena: CartesianHandle e
// SphericalHandle (vedi specs/HANDLE_CONTROL.md).
//
// Ha la posa della terna di riferimento della grandezza (EnuFrame), che
// appartiene al modello. Opera in una modalità alla volta, una per
// coordinata della grandezza; senza modalità (null) non è in uso.
//
// Le sottoclassi danno la coordinata modificata da ogni modalità e possono
// ridefinire isModeAllowed, hasExtent e variation.
// ============================================================

import type { Pose } from "../geometry/vectors.ts";
import type { EnuFrame } from "../model/enuFrame.ts";
import type { SceneNode } from "../model/sceneNode.ts";
import type { ValidatedQuantity } from "../model/validatedQuantity.ts";

// "M": modalità della maniglia; "Q": tipo della grandezza controllata.
export class ControlHandle<M extends string, Q extends ValidatedQuantity<any>> {
    target: Q;    // Grandezza controllata
    modes: M[];   // Modalità, nell'ordine delle figure rossa, verde e blu
    size: number; // Dimensione della maniglia [m]

    #frame: EnuFrame;                    // Terna di riferimento
    #coordinateNames: Record<M, string>; // Nome della coordinata di "target" per modalità
    #mode: M | null = null;
    #dragStart: Record<string, number> | undefined; // Coordinate all'inizio del trascinamento

    // "coordinateNames": coordinata modificata da ogni modalità, nell'ordine
    // delle figure rossa, verde e blu.
    constructor(target: Q, frame: EnuFrame, coordinateNames: Record<M, string>, size: number) {
        this.target = target;
        this.#frame = frame;
        this.modes = Object.keys(coordinateNames) as M[];
        this.size = size;
        this.#coordinateNames = coordinateNames;
    }

    // Posa { position, axes: [E, N, U] } nelle coordinate del nodo "node"
    // all'istante "seconds".
    poseIn(node: SceneNode, seconds: number): Pose {
        return this.#frame.poseIn(node, seconds);
    }

    // Modalità attiva (una di "modes") o null.
    get mode(): M | null {
        return this.#mode;
    }

    // Vero se la modalità "mode" si può attivare; null (nessuna
    // modalità) sempre.
    isModeAllowed(mode: M | null): boolean {
        return mode === null || this.modes.includes(mode);
    }

    // Imposta la modalità "mode" (ignorata se non ammessa). Un cambio di
    // modalità conclude il trascinamento in corso.
    setMode(mode: M | null): void {
        if (mode !== this.#mode && this.isModeAllowed(mode)) {
            this.#mode = mode;
            this.endDrag();
        }
    }

    // Vero se le figure della maniglia hanno estensione, cioè si possono
    // disegnare.
    get hasExtent(): boolean {
        return true;
    }

    // --------------------------------------------------
    // TRASCINAMENTO
    // --------------------------------------------------

    // Vero durante un trascinamento.
    get dragging(): boolean {
        return this.#dragStart !== undefined;
    }

    // Inizia il trascinamento nella modalità attiva: memorizza le
    // coordinate a cui si sommano gli spostamenti (vedi dragChanges).
    beginDrag(): void {
        this.#dragStart = this.#mode === null ? undefined : this.target.coordinates;
    }

    // Modifica della grandezza (come in ValidatedQuantity.change) che la
    // sposta di "offset" dall'inizio del trascinamento nella modalità
    // attiva: gradi sugli angoli, metri sulle lunghezze. Fuori da un
    // trascinamento è undefined. Non modifica la grandezza: la modifica
    // spetta al controllo (vedi HandleControl.drag).
    dragChanges(offset: number): Record<string, number> | undefined {
        if (!this.dragging) {
            return undefined;
        }
        const name = this.#coordinateNames[this.#mode!];
        return { [name]: this.#dragStart![name] + this.variation(offset) };
    }

    // Variazione della coordinata della modalità attiva, nella sua unità,
    // per uno spostamento "offset" (vedi dragChanges).
    variation(offset: number): number {
        return offset;
    }

    // Conclude il trascinamento.
    endDrag(): void {
        this.#dragStart = undefined;
    }
}

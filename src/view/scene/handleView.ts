// ============================================================
// handleView.ts — Maniglia di un controllo nella scena: disegno e
// trascinamento con il mouse.
//
// Solo presentazione, per qualsiasi controllo con una maniglia (vedi
// HandleControl): disegna una figura per modalità e trasforma il
// trascinamento in spostamenti della grandezza controllata. La forma
// delle figure e le curve di trascinamento sono in handleShapes.ts; il
// comportamento è descritto in specs/HANDLE_CONTROL.md.
//
// Comandi del mouse, con la maniglia visibile:
//   - pressione del tasto sinistro sulla figura attiva: inizia il
//     trascinamento nella modalità attiva;
//   - pressione su una figura non attiva: ne attiva la modalità (il
//     pannello sposta il focus sul campo corrispondente);
//   - pressione altrove: comandi della telecamera, come sempre.
// Un clic nella scena non toglie il focus ai campi del controllo (vedi
// keepFocusDuringPress).
//
// Il trascinamento segue il punto più vicino al raggio del mouse sulla
// curva della modalità attiva, fissata alla pressione: il mouse può
// stare ovunque, anche fuori dal globo. Lo spostamento dal punto in cui
// si è premuto è l'angolo percorso sul cerchio, in gradi, o la distanza
// percorsa sulla retta, in metri. Dove il punto non è definito (retta
// vista di punta, cerchio ridotto a un punto) il valore resta fermo.
// ============================================================

import * as Cesium from "cesium";
import type { Curve } from "../../geometry/curves.ts";
import type { Pose } from "../../geometry/vectors.ts";
import type { HandleControl } from "../../viewmodel/handleControl.ts";
import type { SimulationViewModel } from "../../viewmodel/simulationViewModel.ts";
import { PALETTE, cesiumColor } from "../palette.ts";
import { canvasPosition } from "./canvasPosition.ts";
import type { HandleShape } from "./handleShapes.ts";
import { TubeFigure } from "./tubeFigure.ts";

// Raggio delle figure, in dimensioni della maniglia.
const FIGURE_RADIUS = 1 / 6;

// Opacità della figura della modalità attiva e delle altre.
const ACTIVE_ALPHA = 1;
const INACTIVE_ALPHA = 0.2;

// Oggetti esaminati sotto il mouse per trovare una figura.
const PICK_LIMIT = 5;

// Il clic nella scena non toglie il focus al campo che lo ha (i campi
// dei controlli, che attivano la maniglia).
//
// Cesium annulla il "pointerdown" sul canvas, quindi non si può
// impedire il cambio di focus con preventDefault sul "mousedown" (che
// non viene generato): il browser toglie comunque il focus al campo.
// Durante la pressione il "blur" di un elemento che perde il focus
// senza che un altro lo riceva viene fermato in fase di cattura (i
// gestori del pannello non lo ricevono) e il focus gli viene restituito
// subito dopo. Un passaggio di focus a un altro campo (clic su una
// figura non attiva) non è toccato.
function keepFocusDuringPress(): void {
    let lost: HTMLElement | undefined;
    const stopBlur = (event: FocusEvent) => {
        if (event.target instanceof Element && event.relatedTarget === null) {
            event.stopImmediatePropagation();
            lost = event.target as HTMLElement;
        }
    };
    window.addEventListener("blur", stopBlur, true);
    setTimeout(() => {
        window.removeEventListener("blur", stopBlur, true);
        const active = document.activeElement;
        if (lost && (!active || active === document.body)) {
            lost.focus({ preventScroll: true });
        }
    }, 0);
}

// Trascinamento in corso: curva e parametri del primo e dell'ultimo punto
// trovato (il primo manca finché non è definito).
interface HandleDrag {
    curve: Curve;
    first?: number;
    last: number;
}

// "M": modalità della maniglia.
export class HandleView<M extends string> {
    #viewer: Cesium.Viewer;
    #control: HandleControl<M, any>;
    #currentPose: () => Pose;
    #shape: HandleShape<M>;
    #figures: Record<M, TubeFigure>;
    #drag: HandleDrag | undefined;

    // "viewModel": notifica i cambiamenti di stato ("change");
    // "control": controllo a cui appartiene la maniglia;
    // "shape": forma della maniglia (vedi handleShapes.ts);
    // "currentPose()": posa della maniglia (assi Est, Nord, Su) in ECEF
    // nell'istante corrente.
    constructor(
        viewer: Cesium.Viewer, viewModel: SimulationViewModel, control: HandleControl<M, any>,
        shape: HandleShape<M>, currentPose: () => Pose
    ) {
        this.#viewer = viewer;
        this.#control = control;
        this.#shape = shape;
        this.#currentPose = currentPose;
        this.#figures = Object.fromEntries(control.handleModes.map((mode, i) => [
            mode, new TubeFigure(viewer.scene.primitives, cesiumColor(PALETTE.frameAxes[i]))
        ])) as Record<M, TubeFigure>;
        this.#installMouse();

        viewModel.on("change", () => this.#render());
        this.#render();
    }

    // Figure, per modalità, per i test end-to-end.
    get figures(): Record<M, TubeFigure> {
        return this.#figures;
    }

    // --------------------------------------------------
    // DISEGNO
    // --------------------------------------------------

    // Visibilità, forma e opacità delle figure secondo lo stato del
    // controllo. Basta aggiornarle quando lo stato cambia: la maniglia si
    // vede solo quando il controllo è attivo, cioè a tempo fermo.
    #render(): void {
        const control = this.#control;
        if (!control.handleVisible) {
            Object.values<TubeFigure>(this.#figures).forEach((figure) => figure.hide());
            return;
        }
        const pose = this.#currentPose();
        const radius = FIGURE_RADIUS * control.handleSize!;
        (Object.entries(this.#figures) as [M, TubeFigure][]).forEach(([mode, figure]) => {
            const { curve, from, to } = this.#shape.figure(mode);
            figure.draw(
                { curve: curve.placedAt(pose), from, to, radius },
                mode === control.handleMode ? ACTIVE_ALPHA : INACTIVE_ALPHA
            );
        });
    }

    // --------------------------------------------------
    // MOUSE
    // --------------------------------------------------
    //
    // Gli eventi sono intercettati in fase di cattura sul contenitore del
    // canvas, prima di Cesium: una pressione su una figura non arriva ai
    // comandi della telecamera (né alla selezione delle entità).

    // Registra i gestori di pressione, movimento e rilascio.
    #installMouse(): void {
        const canvas = this.#viewer.scene.canvas;
        const container = canvas.parentElement!;

        container.addEventListener("pointerdown", (event) => {
            if (this.#control.handleMode !== null) {
                keepFocusDuringPress();
            }
            if (event.button !== 0 || !this.#control.handleVisible) {
                return;
            }
            const position = canvasPosition(canvas, event);
            const mode = this.#modeAt(position);
            if (!mode) {
                return; // Comandi della telecamera
            }
            event.stopPropagation();
            if (mode === this.#control.handleMode) {
                // Movimento e rilascio arrivano anche fuori dal canvas.
                canvas.setPointerCapture(event.pointerId);
                this.#startDrag(position);
            } else {
                this.#control.setHandleMode(mode);
            }
        }, true);

        window.addEventListener("pointermove", (event) => {
            if (this.#drag) {
                this.#moveDrag(canvasPosition(canvas, event));
            }
        });
        window.addEventListener("pointerup", () => this.#endDrag());
    }

    // Modalità della figura sotto "position", o undefined. Tra gli
    // oggetti davanti al primo che non è una figura (es. la sfera) è
    // preferita la figura attiva.
    #modeAt(position: Cesium.Cartesian2): M | undefined {
        const modes: M[] = [];
        for (const picked of this.#viewer.scene.drillPick(position, PICK_LIMIT)) {
            const mode = (Object.keys(this.#figures) as M[]).find((m) => this.#figures[m].owns(picked));
            if (!mode) {
                break;
            }
            modes.push(mode);
        }
        return modes.includes(this.#control.handleMode!) ? this.#control.handleMode! : modes[0];
    }

    // --------------------------------------------------
    // TRASCINAMENTO
    // --------------------------------------------------

    // Inizia il trascinamento con il mouse in "position", lungo la curva
    // di questo istante. La ricerca parte dal punto premuto sulla figura:
    // il raggio del mouse può passare vicino anche a un altro tratto
    // dello stesso cerchio.
    #startDrag(position: Cesium.Cartesian2): void {
        const control = this.#control;
        if (!control.beginDrag()) {
            return;
        }
        const curve = this.#shape.dragCurve(control.handleMode!, this.#currentPose());
        const pressed = this.#viewer.scene.pickPosition(position);
        this.#drag = { curve: curve, last: Cesium.defined(pressed) ? curve.parameterNear(pressed) : 0 };
        this.#drag.first = this.#readDrag(position);
    }

    // Parametro del punto della curva più vicino al mouse in "position",
    // cercato dall'ultimo trovato; undefined se non è definito.
    #readDrag(position: Cesium.Cartesian2): number | undefined {
        const drag = this.#drag!;
        const ray = this.#viewer.camera.getPickRay(position);
        const value = Cesium.defined(ray) ? drag.curve.closestToRay(ray, drag.last) : undefined;
        drag.last = value ?? drag.last;
        return value;
    }

    // Sposta la grandezza di quanto il punto più vicino al mouse si è
    // spostato dalla pressione (o dalla prima posizione in cui è definito).
    #moveDrag(position: Cesium.Cartesian2): void {
        const value = this.#readDrag(position);
        if (value === undefined) {
            return;
        }
        const drag = this.#drag!;
        drag.first ??= value;
        this.#control.drag(value - drag.first);
    }

    // Fine del trascinamento (rilascio del tasto, anche fuori dal canvas).
    #endDrag(): void {
        if (this.#drag) {
            this.#drag = undefined;
            this.#control.endDrag();
        }
    }
}

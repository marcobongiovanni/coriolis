// ============================================================
// positionHandleView.js — Maniglia di posizione nella scena: disegno
// e trascinamento con il mouse.
//
// Solo presentazione: la maniglia (posa e modalità) è nel ViewModel;
// questa vista disegna i tre cilindri e trasforma il trascinamento in
// spostamenti della posizione di partenza (vedi
// SimulationViewModel.dragPositionHandle).
//
// Comandi del mouse, con la maniglia visibile:
//   - pressione del tasto sinistro sul cilindro attivo: inizia il
//     trascinamento nella modalità attiva;
//   - pressione su un cilindro non attivo: ne attiva la modalità (il
//     pannello sposta il focus sul controllo corrispondente);
//   - pressione altrove: comandi della telecamera, come sempre.
// Un clic nella scena non toglie il focus ai controlli della posizione
// (vedi keepFocusDuringPress).
//
// Spostamento a partire dal punto in cui si è premuto:
//   - latitudine e longitudine: del punto del globo sotto il mouse (se
//     il mouse è fuori dal globo il valore resta fermo);
//   - quota: del punto dell'asse Su della maniglia più vicino al raggio
//     del mouse.
// ============================================================

import * as Cesium from "cesium";
import { closestLineParameter, signedDegrees } from "../../geometry/referenceFrames.js";
import { PALETTE } from "../palette.js";
import { canvasPosition } from "./canvasPosition.js";

// Cilindri: lunghi CYLINDER_LENGTH raggi della sfera, con raggio
// CYLINDER_RADIUS volte quello della sfera.
const CYLINDER_LENGTH = 4;
const CYLINDER_RADIUS = 0.2;

// Opacità del cilindro della modalità attiva e degli altri.
const ACTIVE_ALPHA = 1;
const INACTIVE_ALPHA = 0.3;

// Oggetti esaminati sotto il mouse per trovare un cilindro.
const PICK_LIMIT = 5;

// Il clic nella scena non toglie il focus al controllo che lo ha
// (i controlli della posizione, che attivano la maniglia).
//
// Cesium annulla il "pointerdown" sul canvas, quindi non si può
// impedire il cambio di focus con preventDefault sul "mousedown" (che
// non viene generato): il browser toglie comunque il focus al campo.
// Durante la pressione il "blur" di un elemento che perde il focus
// senza che un altro lo riceva viene fermato in fase di cattura (i
// gestori del pannello non lo ricevono) e il focus gli viene restituito
// subito dopo. Un passaggio di focus a un altro campo (clic su un
// cilindro non attivo) non è toccato.
function keepFocusDuringPress() {
    let lost;
    const stopBlur = (event) => {
        if (event.target instanceof Element && event.relatedTarget === null) {
            event.stopImmediatePropagation();
            lost = event.target;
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

// Nomi dei cilindri (mostrati da Cesium alla selezione).
const CYLINDER_NAMES = {
    longitude: "Maniglia di posizione: longitudine (X - Est)",
    latitude: "Maniglia di posizione: latitudine (Y - Nord)",
    altitude: "Maniglia di posizione: quota (Z - Su)"
};

export class PositionHandleView {
    #viewer;
    #vm;
    #frameAt;
    // Cilindri per modalità: { modalità: { entity, color } }.
    #cylinders = {};
    // Trascinamento in corso: { read, last, offset } (vedi #startDrag).
    #drag;

    // "frameAt(time)": stato del ViewModel all'istante "time"
    // dell'orologio di Cesium.
    constructor(viewer, viewModel, frameAt) {
        this.#viewer = viewer;
        this.#vm = viewModel;
        this.#frameAt = frameAt;

        viewModel.positionHandleModes.forEach((mode, axis) => {
            this.#cylinders[mode] = {
                entity: this.#addCylinder(CYLINDER_NAMES[mode], axis),
                color: Cesium.Color.fromCssColorString(PALETTE.frameAxes[axis])
            };
        });
        this.#installMouse();

        viewModel.on("change", () => this.#render());
        this.#render();
    }

    // Entità dei cilindri per i test end-to-end: { modalità: entità }.
    get entities() {
        return Object.fromEntries(Object.entries(this.#cylinders).map(([mode, { entity }]) => [mode, entity]));
    }

    // --------------------------------------------------
    // DISEGNO
    // --------------------------------------------------

    // Cilindro di nome "name" centrato nell'origine della maniglia e
    // parallelo al suo asse "axis" (0 = Est, 1 = Nord, 2 = Su).
    #addCylinder(name, axis) {
        const r = this.#vm.particleRadius;
        return this.#viewer.entities.add({
            name: name,
            position: new Cesium.CallbackProperty((time, result) => {
                return Cesium.Cartesian3.clone(this.#frameAt(time).positionHandle.position, result);
            }, false),
            // Il cilindro di Cesium è lungo l'asse Z del proprio sistema:
            // assi permutati in modo che Z sia l'asse "axis" (terna
            // sempre destrorsa).
            orientation: new Cesium.CallbackProperty((time, result) => {
                const axes = this.#frameAt(time).positionHandle.axes;
                const rotation = new Cesium.Matrix3();
                [1, 2, 0].forEach((shift, column) => {
                    Cesium.Matrix3.setColumn(rotation, column, axes[(axis + shift) % 3], rotation);
                });
                return Cesium.Quaternion.fromRotationMatrix(rotation, result);
            }, false),
            cylinder: {
                length: CYLINDER_LENGTH * r,
                topRadius: CYLINDER_RADIUS * r,
                bottomRadius: CYLINDER_RADIUS * r
            }
        });
    }

    // Visibilità e opacità dei cilindri secondo lo stato del ViewModel.
    #render() {
        const vm = this.#vm;
        Object.entries(this.#cylinders).forEach(([mode, { entity, color }]) => {
            entity.show = vm.positionHandleVisible;
            const alpha = mode === vm.positionHandleMode ? ACTIVE_ALPHA : INACTIVE_ALPHA;
            entity.cylinder.material = color.withAlpha(alpha);
        });
    }

    // --------------------------------------------------
    // MOUSE
    // --------------------------------------------------
    //
    // Gli eventi sono intercettati in fase di cattura sul contenitore del
    // canvas, prima di Cesium: una pressione su un cilindro non arriva
    // ai comandi della telecamera (né alla selezione delle entità).

    // Registra i gestori di pressione, movimento e rilascio.
    #installMouse() {
        const canvas = this.#viewer.scene.canvas;
        const container = canvas.parentElement;

        container.addEventListener("pointerdown", (event) => {
            if (this.#vm.positionHandleMode !== null) {
                keepFocusDuringPress();
            }
            if (event.button !== 0 || !this.#vm.positionHandleVisible) {
                return;
            }
            const position = canvasPosition(canvas, event);
            const mode = this.#cylinderAt(position);
            if (!mode) {
                return; // Comandi della telecamera
            }
            event.stopPropagation();
            if (mode === this.#vm.positionHandleMode) {
                // Movimento e rilascio arrivano anche fuori dal canvas.
                canvas.setPointerCapture(event.pointerId);
                this.#startDrag(position);
            } else {
                this.#vm.setPositionHandleMode(mode);
            }
        }, true);

        window.addEventListener("pointermove", (event) => {
            if (this.#drag) {
                this.#moveDrag(canvasPosition(canvas, event));
            }
        });
        window.addEventListener("pointerup", () => this.#endDrag());
    }

    // Modalità del cilindro sotto "position", o undefined. Tra gli
    // oggetti davanti al primo che non è un cilindro (es. la sfera) è
    // preferito il cilindro attivo.
    #cylinderAt(position) {
        const modes = [];
        for (const picked of this.#viewer.scene.drillPick(position, PICK_LIMIT)) {
            const mode = Object.keys(this.#cylinders).find((m) => this.#cylinders[m].entity === picked.id);
            if (!mode) {
                break;
            }
            modes.push(mode);
        }
        return modes.includes(this.#vm.positionHandleMode) ? this.#vm.positionHandleMode : modes[0];
    }

    // --------------------------------------------------
    // TRASCINAMENTO
    // --------------------------------------------------

    // Inizia il trascinamento con il mouse in "position": "read" è la
    // lettura della grandezza della modalità sotto il mouse.
    #startDrag(position) {
        const vm = this.#vm;
        if (!vm.beginPositionHandleDrag()) {
            return;
        }
        const read = vm.positionHandleMode === "altitude" ? this.#altitudeReader() : this.#geographicReader(vm.positionHandleMode);
        this.#drag = { read: read, last: read(position), offset: 0 };
    }

    // Somma allo spostamento la variazione della lettura dall'ultima
    // posizione valida del mouse (la longitudine per la via più breve,
    // così il trascinamento attraversa l'antimeridiano senza salti).
    #moveDrag(position) {
        const drag = this.#drag;
        const value = drag.read(position);
        if (value === undefined) {
            return; // Fuori dal globo o asse visto di punta: valore fermo
        }
        if (drag.last !== undefined) {
            const delta = value - drag.last;
            drag.offset += this.#vm.positionHandleMode === "longitude" ? signedDegrees(delta) : delta;
            this.#vm.dragPositionHandle(drag.offset);
        }
        drag.last = value;
    }

    // Fine del trascinamento (rilascio del tasto, anche fuori dal canvas).
    #endDrag() {
        if (this.#drag) {
            this.#drag = undefined;
            this.#vm.endPositionHandleDrag();
        }
    }

    // Lettura della latitudine o della longitudine [°] ("mode") del
    // punto del globo (ellissoide WGS84) sotto il mouse; undefined fuori
    // dal globo.
    #geographicReader(mode) {
        const camera = this.#viewer.camera;
        return (position) => {
            const picked = camera.pickEllipsoid(position, Cesium.Ellipsoid.WGS84);
            if (!Cesium.defined(picked)) {
                return undefined;
            }
            const cartographic = Cesium.Cartographic.fromCartesian(picked);
            return Cesium.Math.toDegrees(mode === "latitude" ? cartographic.latitude : cartographic.longitude);
        };
    }

    // Lettura [km] lungo l'asse Su della maniglia, fissato all'inizio del
    // trascinamento, del punto più vicino al raggio del mouse; undefined
    // se il raggio è quasi parallelo all'asse.
    #altitudeReader() {
        const camera = this.#viewer.camera;
        const pose = this.#frameAt(this.#viewer.clock.currentTime).positionHandle;
        const origin = Cesium.Cartesian3.clone(pose.position);
        const up = Cesium.Cartesian3.clone(pose.axes[2]);
        return (position) => {
            const ray = camera.getPickRay(position);
            const s = Cesium.defined(ray) ? closestLineParameter(ray.origin, ray.direction, origin, up) : undefined;
            return s === undefined ? undefined : s / 1000;
        };
    }
}

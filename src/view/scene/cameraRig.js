// ============================================================
// cameraRig.js — Presentazione delle telecamere del modello sulla
// telecamera di Cesium e comandi del mouse che la muovono (vedi
// CAMERA.md).
//
// La posa da mostrare arriva dal ViewModel (telecamera attiva, in
// ECEF) ed è applicata a ogni frame con apply(). Tra un frame e il
// successivo la telecamera di Cesium può essere mossa dai comandi del
// mouse o dai pulsanti di Cesium (vista iniziale, ricerca di un luogo):
// takeUserMove() riconosce lo spostamento e lo restituisce, così che il
// ViewModel lo registri nella telecamera del modello che era mostrata.
// ============================================================

import * as Cesium from "cesium";
import { canvasPosition } from "./canvasPosition.js";

// Soglie oltre le quali la posa è considerata mossa dall'utente.
const MOVED_POSITION_TOLERANCE = 0.01; // [m]
const MOVED_AXIS_TOLERANCE = 1e-8;

// Zoom con la rotella: a ogni scatto (100 pixel) la distanza dal punto
// sotto il mouse diventa WHEEL_ZOOM_RATIO volte quella di prima.
const WHEEL_ZOOM_RATIO = 0.8;
const WHEEL_STEP_PIXELS = 100;

// Pixel per unità di "deltaY" dell'evento della rotella, secondo il suo
// "deltaMode": pixel, righe o pagine.
const WHEEL_PIXELS_PER_UNIT = [1, 40, 120];

// Raggio della Terra usato per la velocità di rotazione della scena.
const ROTATION_RADIUS = Cesium.Ellipsoid.WGS84.maximumRadius; // [m]

// Inerzia delle rotazioni. La velocità al rilascio è la media negli
// ultimi VELOCITY_WINDOW secondi, quindi è nulla se il mouse era fermo.
// Sotto INERTIA_START_SPEED non c'è inerzia: è il piccolo movimento che
// può accompagnare un clic.
const VELOCITY_WINDOW = 0.1;    // [s]
const INERTIA_HALF_LIFE = 0.3;  // Tempo in cui la velocità si dimezza [s]
const INERTIA_START_SPEED = 50; // [px/s]
const INERTIA_STOP_SPEED = 1;   // [px/s]

// Istante attuale in tempo reale [s].
function realSeconds() {
    return performance.now() / 1000;
}

// Disattiva i comandi della telecamera predefiniti di Cesium.
//
// Non basta "enableInputs = false": Cesium lo rimette a true alla fine di
// ogni volo della telecamera (pulsante della vista iniziale).
function disableCesiumControls(controller) {
    controller.enableRotate = false;
    controller.enableTranslate = false;
    controller.enableZoom = false;
    controller.enableTilt = false;
    controller.enableLook = false;
}

// Imposta direttamente posizione e assi della telecamera (in ECEF).
//
// Non si usa camera.setView: converte direzione e Up in rotta,
// inclinazione e rollio locali, rappresentazione degenere quando la
// telecamera guarda verso il centro della Terra (inclinazione -90°).
// Riapplicata a ogni frame, quella conversione alterava la direzione
// e impediva di spostare la Terra oltre quel punto con il pan.
function setCameraPose(camera, position, direction, up) {
    const C3 = Cesium.Cartesian3;
    if (!Cesium.Matrix4.equals(camera.transform, Cesium.Matrix4.IDENTITY)) {
        camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    }
    C3.clone(position, camera.position);
    C3.normalize(direction, camera.direction);
    // Terna ortonormale: Destra = Direzione × Up, poi Up ricalcolato.
    C3.normalize(C3.cross(camera.direction, up, camera.right), camera.right);
    C3.cross(camera.right, camera.direction, camera.up);
}

export class CameraRig {
    #viewer;
    #camera;
    // Ultima posa applicata: { system, seconds, pose } con la posa ECEF
    // effettiva di Cesium, per riconoscere gli spostamenti dell'utente.
    #applied;
    // Tasto del mouse o dita premuti: identificativo -> posizione nel canvas.
    #pointers = new Map();
    // Trascinamento in corso (undefined = nessuno): { command, hasInertia,
    // moves }. "command" è una funzione dello spostamento in pixel (dx
    // verso destra, dy verso il basso); "moves" sono gli ultimi
    // spostamenti { time, dx, dy }.
    #drag;
    // Inerzia in corso (undefined = nessuna): { command, vx, vy, time },
    // con la velocità [px/s] all'istante "time".
    #inertia;

    // Sostituisce i comandi di Cesium sulla telecamera di "viewer".
    constructor(viewer) {
        this.#viewer = viewer;
        this.#camera = viewer.camera;
        disableCesiumControls(viewer.scene.screenSpaceCameraController);
        this.#installMouse();
        viewer.scene.preUpdate.addEventListener(() => this.#coast());
    }

    // Tangente del semiangolo del campo visivo lungo la larghezza della
    // vista (in Cesium "fov" vale per il lato più lungo).
    get tanHalfFovWidth() {
        const container = this.#viewer.container;
        const width = container.clientWidth || 1;
        const height = container.clientHeight || 1;
        return Math.tan(this.#camera.frustum.fov / 2) * width / Math.max(width, height);
    }

    // --------------------------------------------------
    // POSA
    // --------------------------------------------------

    // Mostra la posa "pose" (ECEF) della telecamera "system" del modello
    // all'istante "seconds". L'inerzia non passa da una telecamera all'altra.
    apply(system, seconds, pose) {
        if (system !== this.#applied?.system) {
            this.#inertia = undefined;
        }
        setCameraPose(this.#camera, pose.position, pose.direction, pose.up);
        this.#applied = { system: system, seconds: seconds, pose: this.#currentPose() };
    }

    // Se l'utente ha spostato la telecamera dopo l'ultimo apply(),
    // restituisce { system, seconds, pose }: la telecamera del modello
    // che era mostrata, l'istante in cui era stata applicata e la nuova
    // posa ECEF. Altrimenti undefined.
    takeUserMove() {
        const applied = this.#applied;
        if (!applied || !this.#poseChanged(applied.pose)) {
            return undefined;
        }
        const pose = this.#currentPose();
        this.#applied = { ...applied, pose: pose };
        return { system: applied.system, seconds: applied.seconds, pose: pose };
    }

    // Posa attuale della telecamera di Cesium, in ECEF (copie).
    #currentPose() {
        const camera = this.#camera;
        return {
            position: Cesium.Cartesian3.clone(camera.positionWC),
            direction: Cesium.Cartesian3.clone(camera.directionWC),
            up: Cesium.Cartesian3.clone(camera.upWC)
        };
    }

    // Vero se la telecamera di Cesium non è più nella posa "pose".
    #poseChanged(pose) {
        const camera = this.#camera;
        const distance = Cesium.Cartesian3.distance;
        return distance(camera.positionWC, pose.position) > MOVED_POSITION_TOLERANCE ||
            distance(camera.directionWC, pose.direction) > MOVED_AXIS_TOLERANCE ||
            distance(camera.upWC, pose.up) > MOVED_AXIS_TOLERANCE;
    }

    // --------------------------------------------------
    // EVENTI DEL MOUSE E DEL TOUCH
    // --------------------------------------------------
    //
    // Una pressione su una figura di una maniglia è intercettata da
    // HandleView e non arriva al canvas: ferma solo l'inerzia.

    // Registra i gestori sul canvas.
    #installMouse() {
        const canvas = this.#viewer.scene.canvas;
        const release = (event) => this.#release(event.pointerId);

        canvas.parentElement.addEventListener("pointerdown", () => {
            this.#inertia = undefined;
        }, true);
        canvas.addEventListener("pointerdown", (event) => {
            if (event.button === 0) {
                // Movimento e rilascio arrivano anche fuori dal canvas.
                canvas.setPointerCapture(event.pointerId);
                this.#press(event.pointerId, canvasPosition(canvas, event), event.ctrlKey);
            }
        });
        canvas.addEventListener("pointermove", (event) => {
            if (this.#pointers.has(event.pointerId)) {
                this.#move(event.pointerId, canvasPosition(canvas, event));
            }
        });
        canvas.addEventListener("pointerup", release);
        canvas.addEventListener("pointercancel", release);
        canvas.addEventListener("wheel", (event) => {
            this.#inertia = undefined;
            event.preventDefault(); // Non scorre né ingrandisce la pagina
            const steps = event.deltaY * WHEEL_PIXELS_PER_UNIT[event.deltaMode] / WHEEL_STEP_PIXELS;
            this.#zoomTowards(canvasPosition(canvas, event), Math.pow(WHEEL_ZOOM_RATIO, -steps));
        });
    }

    // Pressione in "position" del tasto sinistro o di un dito. La prima
    // sceglie il comando del trascinamento, valido fino al rilascio; un
    // secondo dito lo interrompe e inizia il pizzico.
    #press(id, position, ctrlKey) {
        this.#pointers.set(id, position);
        if (this.#pointers.size > 1) {
            this.#drag = undefined;
            return;
        }
        const metersPerPixel = this.#metersPerPixelAt(position);
        const radiansPerPixel = metersPerPixel / ROTATION_RADIUS;
        const command = ctrlKey ?
            (dx, dy) => this.#pan(dx * metersPerPixel, dy * metersPerPixel) :
            (dx, dy) => this.#rotateScene(dx * radiansPerPixel, dy * radiansPerPixel);
        this.#drag = { command: command, hasInertia: !ctrlKey, moves: [] };
    }

    // Movimento fino a "position" del mouse premuto o di un dito.
    #move(id, position) {
        const previous = this.#pointers.get(id);
        this.#pointers.set(id, position);
        if (this.#drag) {
            this.#dragBy(position.x - previous.x, position.y - previous.y);
        }
        if (this.#pointers.size === 2) {
            const [other] = [...this.#pointers.keys()].filter((key) => key !== id);
            this.#pinch(this.#pointers.get(other), previous, position);
        }
    }

    // Esegue il comando del trascinamento e ne ricorda lo spostamento,
    // insieme agli altri degli ultimi VELOCITY_WINDOW secondi.
    #dragBy(dx, dy) {
        const drag = this.#drag;
        drag.command(dx, dy);
        drag.moves = [...this.#recentMoves(), { time: realSeconds(), dx, dy }];
    }

    // Spostamenti del trascinamento negli ultimi VELOCITY_WINDOW secondi.
    #recentMoves() {
        const oldest = realSeconds() - VELOCITY_WINDOW;
        return this.#drag.moves.filter(({ time }) => time >= oldest);
    }

    // Rilascio del tasto o di un dito.
    #release(id) {
        this.#pointers.delete(id);
        if (this.#drag?.hasInertia) {
            this.#startInertia();
        }
        this.#drag = undefined;
    }

    // Pizzico: un dito è fermo in "fixed", l'altro va da "from" a "to". La
    // distanza dal punto a metà tra le dita varia in modo inverso alla
    // distanza tra le dita.
    #pinch(fixed, from, to) {
        const C2 = Cesium.Cartesian2;
        const before = Math.max(C2.distance(fixed, from), 1);
        const after = Math.max(C2.distance(fixed, to), 1);
        this.#zoomTowards(C2.lerp(fixed, to, 0.5, new C2()), before / after);
    }

    // --------------------------------------------------
    // INERZIA
    // --------------------------------------------------

    // Prosegue il comando del trascinamento appena finito con la velocità
    // che aveva il mouse.
    #startInertia() {
        const moves = this.#recentMoves();
        const speedAlong = (axis) => moves.reduce((sum, move) => sum + move[axis], 0) / VELOCITY_WINDOW;
        const vx = speedAlong("dx");
        const vy = speedAlong("dy");
        if (Math.hypot(vx, vy) > INERTIA_START_SPEED) {
            this.#inertia = { command: this.#drag.command, vx, vy, time: realSeconds() };
        }
    }

    // A ogni frame: esegue il comando per lo spostamento compiuto dal frame
    // precedente e riduce la velocità.
    //
    // La velocità decade come v·e^(-t/τ), con τ = INERTIA_HALF_LIFE / ln 2:
    // in un intervallo in cui si riduce del fattore "decay" lo spostamento
    // è v·τ·(1 - decay), qualunque sia la durata dei frame.
    #coast() {
        const inertia = this.#inertia;
        if (!inertia) {
            return;
        }
        const now = realSeconds();
        const decay = Math.pow(0.5, (now - inertia.time) / INERTIA_HALF_LIFE);
        const seconds = INERTIA_HALF_LIFE / Math.LN2 * (1 - decay);
        inertia.command(inertia.vx * seconds, inertia.vy * seconds);

        const vx = inertia.vx * decay;
        const vy = inertia.vy * decay;
        this.#inertia = Math.hypot(vx, vy) > INERTIA_STOP_SPEED ?
            { ...inertia, vx, vy, time: now } :
            undefined;
    }

    // --------------------------------------------------
    // COMANDI
    // --------------------------------------------------

    // Ruota la scena, che segue il mouse, di "yaw" [rad] attorno all'asse
    // polare (positivo verso destra) e di "pitch" [rad] attorno all'asse
    // orizzontale dello schermo (positivo verso il basso). Entrambi gli
    // assi passano per il centro della Terra.
    //
    // L'asse orizzontale resta sempre perpendicolare a quello polare,
    // quindi la direzione di vista forma con il piano equatoriale l'angolo
    // "elevation". "pitch" è ridotto in modo che non superi ±90°, dove la
    // direzione di vista è parallela all'asse polare.
    #rotateScene(yaw, pitch) {
        const camera = this.#camera;
        // camera.rotate gira la telecamera di -angolo, quindi la scena di
        // +angolo.
        camera.rotate(Cesium.Cartesian3.UNIT_Z, yaw);

        const limit = Cesium.Math.PI_OVER_TWO;
        const elevation = Math.atan2(camera.direction.z, camera.up.z);
        const newElevation = Cesium.Math.clamp(elevation - pitch, -limit, limit);
        camera.rotate(camera.right, elevation - newElevation);
    }

    // Sposta la scena, che segue il mouse, di "right" e "down" [m]
    // parallelamente allo schermo: la telecamera si sposta al contrario.
    #pan(right, down) {
        this.#camera.moveLeft(right);
        this.#camera.moveUp(down);
    }

    // Moltiplica per "ratio" la distanza della telecamera dal punto sotto
    // "windowPosition", spostandola lungo il raggio che passa per quel
    // punto senza cambiarne l'orientamento. Il punto è quello della Terra
    // o, nello spazio, quello del raggio più vicino al centro della Terra.
    // Avvicinandosi, la telecamera non raggiunge mai la superficie.
    #zoomTowards(windowPosition, ratio) {
        const camera = this.#camera;
        const ray = camera.getPickRay(windowPosition);
        if (!Cesium.defined(ray)) {
            return;
        }
        const target = this.#pickEarth(windowPosition) ?? Cesium.Cartesian3.ZERO;
        const distance = Math.max(this.#distanceAlong(ray.direction, target), 1);
        camera.move(ray.direction, distance * (1 - ratio));
    }

    // --------------------------------------------------
    // MISURE
    // --------------------------------------------------

    // Lunghezza [m] che corrisponde a un pixel alla profondità del punto
    // della Terra sotto "windowPosition", o alla distanza del centro della
    // Terra se il mouse è nello spazio.
    #metersPerPixelAt(windowPosition) {
        const camera = this.#camera;
        const picked = this.#pickEarth(windowPosition);
        const depth = picked ?
            this.#distanceAlong(camera.directionWC, picked) :
            Cesium.Cartesian3.magnitude(camera.positionWC);
        const height = this.#viewer.scene.canvas.clientHeight || 1;
        return 2 * depth * Math.tan(camera.frustum.fovy / 2) / height;
    }

    // Punto della Terra (ellissoide WGS84) sotto "windowPosition", o
    // undefined se il mouse è nello spazio.
    #pickEarth(windowPosition) {
        return this.#camera.pickEllipsoid(windowPosition, Cesium.Ellipsoid.WGS84);
    }

    // Distanza [m] di "target" dalla telecamera lungo il versore "direction".
    #distanceAlong(direction, target) {
        const offset = Cesium.Cartesian3.subtract(target, this.#camera.positionWC, new Cesium.Cartesian3());
        return Cesium.Cartesian3.dot(offset, direction);
    }
}

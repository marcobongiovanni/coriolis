// ============================================================
// sceneView.js — Scena 3D di Cesium.
//
// Solo presentazione: disegna ciò che il ViewModel fornisce (stato di
// ogni istante e posa della telecamera attiva, già in coordinate ECEF)
// e inoltra al ViewModel il punto scelto sul globo, la particella
// selezionata con un clic e gli spostamenti della telecamera fatti
// dall'utente. Ogni particella è disegnata da ParticleView; le maniglie
// della posizione e della velocità sono disegnate e trascinate da
// HandleView.
//
// Orologio di Cesium come unica sorgente del tempo: le entità sono
// aggiornate da Cesium con il "time" del frame (CallbackProperty) e
// telecamera, tracce e terne in preRender con lo stesso "time".
// ViewModel.frameAt() è idempotente, quindi nello stesso frame tutti
// usano lo stesso stato.
// ============================================================

import * as Cesium from "cesium";
import { bySystem } from "../../geometry/referenceFrames.js";
import { PALETTE, cesiumColor } from "../palette.js";
import { CameraRig } from "./cameraRig.js";
import { cartesianHandleShape, sphericalHandleShape } from "./handleShapes.js";
import { HandleView } from "./handleView.js";
import { ParticleView } from "./particleView.js";

// Asse di rotazione: solo i due tratti esterni, dalla superficie di
// ciascun polo verso lo spazio (nulla traspare attraverso il globo).
const AXIS_HALF_LENGTH = 9000000; // [m] dal centro della Terra
const AXIS_WIDTH = 1.5;           // [px]

// Oggetti esaminati sotto il mouse per trovare la sfera di una
// particella, anche se dietro ad altri (es. una freccia).
const SPHERE_PICK_LIMIT = 10;

export class SceneView {
    #viewer;
    #vm;
    #camera;
    #particleViews = new Map(); // ParticleViewModel -> ParticleView
    #positionHandle;
    #velocityHandles;

    constructor(viewer, viewModel) {
        this.#viewer = viewer;
        this.#vm = viewModel;
        this.#camera = new CameraRig(viewer);

        this.#addRotationAxis();
        this.#positionHandle = this.#addHandle(
            viewModel.startPositionControl, cartesianHandleShape, (state) => state.positionHandle
        );
        this.#velocityHandles = bySystem((system) => this.#addHandle(
            viewModel.velocityControls[system], sphericalHandleShape, (state) => state.velocityHandles[system]
        ));
        this.#installClick();

        viewModel.on("change", () => this.#render());
        // Il ViewModel inquadra solo le telecamere non spostate dall'utente.
        viewModel.on("startPositionLocated", () => this.#frameStartPosition());
        viewer.scene.preRender.addEventListener((scene, time) => this.#update(time));

        this.#frameStartPosition();
        this.#render();
    }

    // Oggetti della scena per i test end-to-end: quelli della particella
    // selezionata (se c'è) e le maniglie.
    get testObjects() {
        return {
            ...this.#particleViews.get(this.#vm.selectedParticle)?.testObjects,
            positionHandle: this.#positionHandle.figures,
            velocityHandles: bySystem((system) => this.#velocityHandles[system].figures)
        };
    }

    // --------------------------------------------------
    // AGGIORNAMENTO
    // --------------------------------------------------

    // Secondi simulati all'istante "time" dell'orologio di Cesium
    // (dell'istante corrente se non indicato).
    #secondsAt(time = this.#viewer.clock.currentTime) {
        return Cesium.JulianDate.secondsDifference(time, this.#viewer.clock.startTime);
    }

    // Stato del ViewModel all'istante "time" dell'orologio di Cesium.
    #frameAt(time) {
        return this.#vm.frameAt(this.#secondsAt(time));
    }

    // Inquadratura iniziale sulla posizione predefinita, mostrata subito.
    #frameStartPosition() {
        this.#vm.frameStartPosition(this.#camera.tanHalfFovWidth);
        this.#showCamera(this.#secondsAt());
    }

    // Registra nel modello l'eventuale spostamento della telecamera fatto
    // dall'utente, poi mostra la posa della telecamera attiva
    // all'istante "seconds".
    #showCamera(seconds) {
        const vm = this.#vm;
        const move = this.#camera.takeUserMove();
        if (move) {
            vm.moveCamera(move.system, move.pose, move.seconds);
        }
        this.#camera.apply(vm.cameraMode, seconds, vm.cameraPose(seconds));
    }

    // Stato del ViewModel che non dipende dal tempo.
    #render() {
        const vm = this.#vm;
        this.#syncParticleViews();
        this.#particleViews.forEach((view, particle) => view.render(particle === vm.selectedParticle));

        this.#viewer.canvas.style.cursor = vm.pickMode ? "crosshair" : "";
        // Subito, senza attendere il frame: la telecamera attiva può
        // essere cambiata.
        this.#showCamera(this.#secondsAt());
    }

    // A ogni frame, prima del rendering.
    #update(time) {
        const frame = this.#frameAt(time);
        this.#showCamera(frame.seconds);
        // Dopo la telecamera: la dimensione a schermo delle terne usa la
        // sua posa.
        this.#particleViews.forEach((view, { id }) => view.update(frame.particles.get(id)));
    }

    // --------------------------------------------------
    // PARTICELLE E MANIGLIE
    // --------------------------------------------------

    // Aggiunge alla scena le particelle nuove e toglie quelle rimosse.
    #syncParticleViews() {
        const { particles, velocityScale } = this.#vm;
        // Non si confrontano i numeri: le particelle lette da un file
        // possono avere quelli delle particelle che sostituiscono.
        this.#particleViews.forEach((view, particle) => {
            if (!particles.includes(particle)) {
                view.destroy();
                this.#particleViews.delete(particle);
            }
        });
        particles.filter((particle) => !this.#particleViews.has(particle)).forEach((particle) => {
            const stateAt = (time) => this.#frameAt(time).particles.get(particle.id);
            this.#particleViews.set(
                particle, new ParticleView(this.#viewer, particle, velocityScale, stateAt)
            );
        });
    }

    // Maniglia del controllo "control", con la forma data da
    // "shapeOf(control)" (vedi handleShapes.js). "poseOf(state)" ricava la
    // sua posa dallo stato della particella selezionata.
    #addHandle(control, shapeOf, poseOf) {
        return new HandleView(
            this.#viewer, this.#vm, control, shapeOf(control), (time) => poseOf(this.#frameAt(time).selected)
        );
    }

    // --------------------------------------------------
    // ASSE DI ROTAZIONE
    // --------------------------------------------------

    // Due tratti lungo l'asse fornito dal ViewModel, dalla superficie
    // di ciascun polo fino a AXIS_HALF_LENGTH dal centro.
    #addRotationAxis() {
        const polarRadius = Cesium.Ellipsoid.WGS84.radii.z;
        const direction = this.#vm.rotationAxis;
        const along = (distance) => Cesium.Cartesian3.multiplyByScalar(direction, distance, new Cesium.Cartesian3());
        [+1, -1].forEach((sign) => {
            this.#viewer.entities.add({
                polyline: {
                    positions: [along(sign * polarRadius), along(sign * AXIS_HALF_LENGTH)],
                    arcType: Cesium.ArcType.NONE,
                    width: AXIS_WIDTH,
                    material: cesiumColor(PALETTE.rotationAxis)
                }
            });
        });
    }

    // --------------------------------------------------
    // CLIC NELLA SCENA
    // --------------------------------------------------
    //
    // Il clic è una pressione seguita dal rilascio nello stesso punto: il
    // trascinamento continua a muovere la vista. Una pressione su una
    // figura di una maniglia è intercettata da HandleView e non arriva
    // qui.

    // Registra il gestore del clic sinistro, al posto della selezione
    // delle entità di Cesium (clic e doppio clic).
    #installClick() {
        const { LEFT_CLICK, LEFT_DOUBLE_CLICK } = Cesium.ScreenSpaceEventType;
        [LEFT_CLICK, LEFT_DOUBLE_CLICK].forEach((type) => {
            this.#viewer.screenSpaceEventHandler.removeInputAction(type);
        });
        const handler = new Cesium.ScreenSpaceEventHandler(this.#viewer.canvas);
        handler.setInputAction(({ position }) => {
            if (this.#vm.pickMode) {
                this.#pickStartPosition(position);
            } else {
                this.#selectParticle(position);
            }
        }, LEFT_CLICK);
    }

    // Sceglie come posizione iniziale il punto del globo in "position"
    // (pixel nel canvas); un clic nello spazio è ignorato.
    #pickStartPosition(position) {
        const { camera, scene } = this.#viewer;
        const ray = camera.getPickRay(position);
        const picked = Cesium.defined(ray) ? scene.globe.pick(ray, scene) : undefined;
        if (!Cesium.defined(picked)) {
            return;
        }
        // Punto in ECEF all'istante corrente, usato come punto geografico:
        // la simulazione riparte da t = 0 (ECI = ECEF).
        const cartographic = Cesium.Cartographic.fromCartesian(picked);
        this.#vm.pickStartPosition(
            Cesium.Math.toDegrees(cartographic.latitude),
            Cesium.Math.toDegrees(cartographic.longitude)
        );
    }

    // Seleziona la particella la cui sfera è in "position" (pixel nel
    // canvas), la prima se sono più d'una. Altrove la selezione non cambia.
    #selectParticle(position) {
        const views = [...this.#particleViews];
        for (const picked of this.#viewer.scene.drillPick(position, SPHERE_PICK_LIMIT)) {
            const [particle] = views.find(([, view]) => view.ownsSphere(picked)) ?? [];
            if (particle) {
                this.#vm.particlesControl.select(particle.id);
                return;
            }
        }
    }
}

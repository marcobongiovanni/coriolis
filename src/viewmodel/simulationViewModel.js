// ============================================================
// simulationViewModel.js — Stato e comandi dell'interfaccia.
//
// Collega le viste al modello (Simulation). Non conosce componenti
// dell'interfaccia: riceve il tempo e la posizione geografica tramite
// le interfacce SimulationClock e GeolocationService.
//
// Ogni elemento della scena corrisponde a un nodo della gerarchia del
// modello (SceneNode, vedi Simulation):
//   Terra                                               -> Earth
//   particella                                          -> Particle
//   frecce della velocità e dell'accelerazione di Coriolis -> Arrow
//   traiettorie                                         -> Trajectory
//   terne nella posizione iniziale                      -> EnuFrame
//   maniglia della posizione iniziale                   -> CartesianHandle
//   maniglie della velocità iniziale                    -> SphericalHandle
//   asse di rotazione                                   -> RotationAxis
//   telecamere ECI ed ECEF                              -> Camera
// Cesium disegna nel sistema ECEF: il ViewModel esprime ogni elemento
// nelle coordinate della Terra.
//
// Eventi emessi (vedi Observable):
//   "change"            lo stato mostrato dalle viste è cambiato
//   "frame" (frame)     calcolato lo stato di un nuovo istante
//   "error" (message)   messaggio per l'utente (undefined = nascondi)
//   "startPositionLocated" latitudine e longitudine iniziali prese
//                         dalla posizione del PC
// ============================================================

import * as Cesium from "cesium";
import {
    KMH_PER_MS,
    bySystem,
    normalizeDegrees
} from "../geometry/referenceFrames.js";
import { WGS84 } from "../model/earth.js";
import { VELOCITY_METERS_PER_MS } from "../model/particle.js";
import { GeolocationService, SimulationClock, requireImplementation } from "../services/interfaces.js";
import { CartesianControl } from "./cartesianControl.js";
import { Observable } from "./observable.js";
import { SphericalControl } from "./sphericalControl.js";

export const PICK_REQUIRES_RESET_MESSAGE =
    "Per selezionare un nuovo punto premi prima il pulsante Stop.";

export class SimulationViewModel extends Observable {
    // Telecamera attiva: quella ferma in "eci" oppure quella ferma in
    // "ecef". Ognuna conserva la propria posa.
    cameraMode = "eci";

    // Vero mentre si attende il clic sul globo che sceglie il punto.
    pickMode = false;

    // Oggetti visibili, per tipo e sistema di riferimento.
    visibility = {
        frame: { eci: true, ecef: true },
        track: { eci: true, ecef: true },
        velocity: { eci: true, ecef: true },
        coriolis: { ecef: true } // Solo relativa alla Terra
    };

    // Controllo della posizione iniziale (CartesianControl).
    startPositionControl;

    // Controlli della velocità iniziale assoluta (eci) e relativa (ecef)
    // (SphericalControl): l'ultima velocità modificata determina l'altra.
    velocityControls;

    #simulation;
    #particle;
    #clock;
    #geolocation;
    #frame;

    // "clock" e "geolocation" devono implementare SimulationClock e
    // GeolocationService. Parte da t = 0.
    constructor(simulation, clock, geolocation) {
        super();
        this.#simulation = simulation;
        this.#particle = simulation.particle;
        this.#clock = requireImplementation(clock, SimulationClock);
        this.#geolocation = requireImplementation(geolocation, GeolocationService);
        // Attivazione ed effetto delle modifiche comuni ai controlli
        // delle condizioni a t = 0.
        const atStart = {
            isActive: () => this.editableAtStart,
            edit: (change) => this.#editAtStart(change),
            notify: () => this.emit("change")
        };
        this.startPositionControl = new CartesianControl(
            this.#particle.positionHandle,
            { altitudeUnit: { name: "km", meters: 1000 }, altitudeStep: 10, ...atStart }
        );
        this.velocityControls = bySystem((system) => new SphericalControl(
            this.#particle.velocityHandles[system],
            { magnitudeUnit: { name: "km/h" }, magnitudeStep: 100, ...atStart }
        ));
        this.#restarted();
    }

    // --------------------------------------------------
    // PROPRIETÀ
    // --------------------------------------------------

    // Vero mentre il tempo simulato scorre.
    get running() {
        return this.#clock.running;
    }

    // Il modello di Terra si modifica solo a simulazione ferma o in
    // pausa (posizione iniziale e velocità iniziale solo a t = 0, vedi
    // editableAtStart).
    get editable() {
        return !this.running;
    }

    // Posizione iniziale e velocità iniziale si modificano solo a
    // simulazione ferma a t = 0: non in pausa né durante la simulazione.
    get editableAtStart() {
        return this.editable && this.#clock.isAtStart();
    }

    // Modello di Terra: sfera (true) o ellissoide (false).
    get sphericalEarth() {
        return this.#simulation.earth.spherical;
    }

    // Raggio della particella [m].
    get particleRadius() {
        return this.#particle.radius;
    }

    // Posa { position, direction, up } della telecamera attiva in ECEF
    // all'istante "seconds" [s simulati].
    cameraPose(seconds) {
        return this.#simulation.cameras[this.cameraMode].expressedIn(this.#simulation.earth, seconds);
    }

    // Scala con cui le velocità sono rappresentate nella scena [m per m/s].
    get velocityScale() {
        return VELOCITY_METERS_PER_MS;
    }

    // Direzione dell'asse di rotazione terrestre (verso il Polo Nord), in
    // ECEF. La Terra ruota attorno all'asse, quindi è la stessa in ogni
    // istante.
    get rotationAxis() {
        const { earth, rotationAxis } = this.#simulation;
        return rotationAxis.axesIn(earth, 0)[2]; // L'asse è l'asse Z del nodo
    }

    // Traiettoria assoluta ("eci") o relativa ("ecef") della particella:
    // { points, revision } (vedi Trajectory). I punti sono nelle
    // coordinate della traiettoria (vedi frameAt().trajectoryTransforms),
    // in sola lettura.
    trajectory(system) {
        const { points, revision } = this.#particle.trajectories[system];
        return { points, revision };
    }

    // Ultimo istante calcolato (vedi frameAt).
    get frame() {
        return this.#frame;
    }

    // --------------------------------------------------
    // COMANDI
    // --------------------------------------------------

    // Avvia o mette in pausa la simulazione; l'avvio chiude la
    // selezione del punto e disattiva le maniglie (i controlli di
    // posizione e velocità perdono il focus).
    togglePlay() {
        this.#clock.running = !this.#clock.running;
        if (this.running) {
            this.pickMode = false;
            [this.startPositionControl, ...Object.values(this.velocityControls)].forEach((control) => {
                control.setHandleMode(null);
            });
        }
        this.emit("change");
    }

    // Stop = Reset: riporta la simulazione a t = 0 con le condizioni
    // iniziali correnti.
    stop() {
        this.#editSetup(() => this.#hideError());
    }

    // Il punto si può scegliere solo a t = 0; uscire dalla modalità
    // di selezione è sempre permesso.
    togglePickMode() {
        if (this.running) {
            return;
        }
        if (!this.pickMode && !this.editableAtStart) {
            this.emit("error", PICK_REQUIRES_RESET_MESSAGE);
            return;
        }
        this.#hideError();
        this.pickMode = !this.pickMode;
        this.emit("change");
    }

    // Punto scelto sul globo. Restituisce true se è stato accettato.
    pickStartPosition(latitudeDeg, longitudeDeg) {
        if (!this.pickMode || !this.editableAtStart) {
            return false;
        }
        this.pickMode = false;
        this.startPositionControl.change({ latitudeDeg, longitudeDeg });
        return true;
    }

    // Modello di Terra: sfera (true) o ellissoide (false). La simulazione
    // riparte da t = 0 (vedi #editSetup).
    setSphericalEarth(spherical) {
        this.#editSetup(() => {
            this.#simulation.earth.spherical = spherical;
        });
    }

    // Telecamera attiva ("eci" o "ecef"). Attivo anche durante la
    // simulazione.
    setCameraMode(mode) {
        this.cameraMode = mode;
        this.emit("change");
    }

    // L'utente ha spostato la telecamera "system": "pose" è la nuova
    // posa in ECEF all'istante "seconds" [s simulati].
    moveCamera(system, pose, seconds) {
        const camera = this.#simulation.cameras[system];
        camera.setFrom(this.#simulation.earth, pose, seconds);
        camera.movedByUser = true;
    }

    // Inquadra la posizione iniziale con le telecamere che l'utente non
    // ha ancora spostato. "tanHalfFovWidth": tangente del semiangolo
    // del campo visivo lungo la larghezza della vista.
    frameStartPosition(tanHalfFovWidth) {
        const startFrame = this.#particle.startFrames.ecef; // Terna locale relativa
        Object.values(this.#simulation.cameras)
            .filter((camera) => !camera.movedByUser)
            .forEach((camera) => camera.frameStartPosition(startFrame, tanHalfFovWidth));
    }

    // item: "frame", "track" o "velocity"; frame: "eci" o "ecef".
    // Attivo anche durante la simulazione: agisce solo sulla vista.
    setVisibility(item, frame, show) {
        this.visibility[item][frame] = show;
        this.emit("change");
    }

    // Usa la posizione del PC come latitudine e longitudine iniziali,
    // se nel frattempo l'utente non ha già scelto un punto o avviato la
    // simulazione.
    async locateStartPosition() {
        const control = this.startPositionControl;
        const fallbackLatitude = control.latitudeDeg;
        const fallbackLongitude = control.longitudeDeg;
        const position = await this.#geolocation.getCurrentPosition();

        const untouched =
            control.active &&
            control.latitudeDeg === fallbackLatitude &&
            control.longitudeDeg === fallbackLongitude;
        if (!position || !untouched) {
            return;
        }
        control.change({
            latitudeDeg: position.latitudeDeg,
            longitudeDeg: position.longitudeDeg
        });
        this.emit("startPositionLocated");
    }

    // --------------------------------------------------
    // STATO A UN ISTANTE
    // --------------------------------------------------

    // Stato della scena all'istante "seconds" [s simulati], in
    // coordinate ECEF pronte per essere disegnate. È idempotente: le
    // chiamate successive con lo stesso istante restituiscono lo stesso
    // oggetto.
    frameAt(seconds) {
        if (this.#frame && this.#frame.seconds === seconds) {
            return this.#frame;
        }
        this.#simulation.advanceTo(seconds);

        const earth = this.#simulation.earth;
        const particle = this.#particle;
        const state = particle.state;
        const particlePositionEcef = particle.pointTo(earth, seconds, state.position);
        const velocities = bySystem((system) => particle.velocityArrows[system].expressedIn(earth, seconds));
        const speedKmh = (system) => Cesium.Cartesian3.magnitude(velocities[system].vector) * KMH_PER_MS;
        const coriolis = particle.coriolisArrow.expressedIn(earth, seconds);

        this.#frame = {
            seconds: seconds,
            // Baricentro della particella e centro della sfera disegnata.
            particlePositionEcef: particlePositionEcef,
            sphereCenterEcef: particle.pointTo(earth, seconds, state.sphereCenter),
            // Velocità assoluta (eci) e relativa (ecef): { position, vector }.
            velocities: velocities,
            // Componente orizzontale dell'accelerazione di Coriolis:
            // { position, vector }.
            coriolis: coriolis,
            // Terne nella posizione iniziale: { position, axes: [E, N, U] }.
            referenceFrames: bySystem((system) => particle.startFrames[system].poseIn(earth, seconds)),
            // Maniglia della posizione iniziale: { position, axes: [E, N, U] }.
            positionHandle: particle.positionHandle.poseIn(earth, seconds),
            // Maniglie della velocità iniziale, assoluta e relativa.
            velocityHandles: bySystem((system) => particle.velocityHandles[system].poseIn(earth, seconds)),
            // Matrici dalle coordinate delle traiettorie (vedi
            // trajectory()) a ECEF.
            trajectoryTransforms: bySystem((system) => particle.trajectories[system].transformTo(earth, seconds)),
            status: {
                ...geographicPosition(earth.model, particlePositionEcef),
                timeSeconds: seconds,
                altitudeKm: state.altitude / 1000,
                speedEcefKmh: speedKmh("ecef"),
                speedEciKmh: speedKmh("eci"),
                coriolisMs2: Cesium.Cartesian3.magnitude(coriolis.vector)
            }
        };
        this.emit("frame", this.#frame);
        return this.#frame;
    }

    // --------------------------------------------------
    // INTERNI
    // --------------------------------------------------

    // Modifica delle condizioni iniziali: ignorata durante la simulazione
    // (la notifica riallinea comunque le viste), altrimenti la
    // simulazione riparte da t = 0 con le nuove condizioni.
    #editSetup(change) {
        if (this.running) {
            this.emit("change");
            return;
        }
        change();
        this.#restarted();
    }

    // Riporta modello e orologio a t = 0 e notifica le viste.
    #restarted() {
        this.#simulation.reset();
        this.#clock.reset();
        this.#frame = undefined;
        this.frameAt(0);
        this.emit("change");
    }

    // Modifica "change" della posizione iniziale o della velocità
    // iniziale: ignorata se non si è a t = 0 a simulazione ferma (la
    // notifica riallinea comunque le viste).
    #editAtStart(change) {
        if (!this.editableAtStart) {
            this.emit("change");
            return;
        }
        this.#editSetup(change);
    }

    // Chiede alle viste di nascondere il messaggio di errore.
    #hideError() {
        this.emit("error", undefined);
    }
}

// Latitudine geodetica WGS84 e longitudine in [0°, 360°) di un punto
// ECEF: quelle del punto dell'ellissoide attraversato dalla normale
// locale del modello di Terra "earthModel". Sono le stesse coordinate
// della posizione iniziale, con entrambi i modelli.
function geographicPosition(earthModel, pointEcef) {
    const ellipsoidPoint = earthModel.ellipsoidPoint(pointEcef);
    if (!Cesium.defined(ellipsoidPoint)) {
        return { latitudeDeg: undefined, longitudeDeg: undefined };
    }
    const cartographic = Cesium.Cartographic.fromCartesian(ellipsoidPoint, WGS84);
    return {
        latitudeDeg: Cesium.Math.toDegrees(cartographic.latitude),
        longitudeDeg: normalizeDegrees(Cesium.Math.toDegrees(cartographic.longitude))
    };
}

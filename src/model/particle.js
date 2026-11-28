// ============================================================
// particle.js — Modello di una particella: punto materiale soggetto
// alla gravità che rimbalza elasticamente sulla Terra.
//
// Il baricentro della particella è il suo punto di contatto con la
// superficie: la dinamica (posizione, velocità, quota, urti) riguarda
// solo quel punto. La particella è disegnata come una sfera di raggio
// "radius" appoggiata sul punto, con il centro lungo la verticale
// locale del modello di Terra; frecce, terne e traiettorie sono
// riferite al centro della sfera.
//
// Perché il punto di contatto e non il centro della sfera: una
// particella ferma rispetto alla Terra resta ferma solo se il suo
// baricentro si muove su una superficie equipotenziale della gravità
// efficace. La superficie del modello di Terra lo è; la superficie
// parallela a 125 km di quota, su cui starebbe il centro della sfera,
// no (la verticale si incurva con la quota) e la particella
// scivolerebbe verso l'equatore.
//
// È un nodo della scena, figlio di World (vedi Simulation): le sue
// coordinate sono ECI.
//
// Contiene ciò che appartiene alla singola particella:
//   - raggio della sfera disegnata;
//   - condizioni iniziali (posizione di partenza, velocità) con le loro
//     regole di validità;
//   - stato iniziale e stato corrente, in ECI;
//   - grandezze derivate (quota, centro della sfera, energia);
//   - frecce della velocità assoluta e relativa;
//   - freccia della componente orizzontale dell'accelerazione di
//     Coriolis;
//   - terne locali assoluta e relativa nella posizione di partenza;
//   - maniglia di posizione nella posizione di partenza;
//   - traiettorie assoluta e relativa del centro della sfera.
// Frecce, terne, maniglia e traiettorie sono nodi della scena che
// Simulation appende a World (assoluti, chiave "eci") o alla Terra
// (relativi, chiave "ecef", la freccia di Coriolis e la maniglia), non
// alla particella: la particella li conserva come riferimenti.
//
// Ciò che è comune a tutte le particelle (modello di Terra, tempo,
// integrazione) è in Simulation. Il modello di Terra viene passato ai
// metodi che ne dipendono.
//
// Le modifiche delle condizioni iniziali hanno effetto alla successiva
// chiamata di reset(earthModel) (Simulation.reset()).
// ============================================================

import * as Cesium from "cesium";
import { bySystem, normalizeDegrees, tangentialComponent } from "../geometry/referenceFrames.js";
import { Arrow } from "./arrow.js";
import { EnuFrame } from "./enuFrame.js";
import { PositionHandle } from "./positionHandle.js";
import { SceneNode } from "./sceneNode.js";
import { Trajectory } from "./trajectory.js";

export const DEFAULT_PARTICLE_RADIUS = 125000; // [m] raggio della sfera disegnata

// Posizione di partenza predefinita; latitudine e longitudine sono
// usate finché il browser non fornisce la posizione geografica del PC.
const DEFAULT_START_POSITION = { latitudeDeg: 45.0, longitudeDeg: 7.1, altitude: 0 };

export class Particle extends SceneNode {
    // Raggio della sfera con cui la particella è disegnata [m]: non
    // entra nella dinamica.
    radius;

    // Posizione di partenza del baricentro (condizione iniziale):
    // latitudine e longitudine geodetiche WGS84 e quota lungo la normale
    // locale del modello di Terra. Impostata dal costruttore con
    // setStartPosition().
    startPosition = {
        latitudeDeg: 0,                           // [-90°, +90°]
        longitudeDeg: 0,                          // [0°, 360°)
        altitude: 0,                              // [m], non negativa
        surfacePointECEF: new Cesium.Cartesian3() // Derivato: punto WGS84 di quota 0
    };

    // Terne di velocità iniziale (nella terna Est-Nord-Su della
    // posizione di partenza: modulo [km/h], azimuth [°] dal Nord,
    // elevazione [°]):
    //   "eci":  velocità assoluta, rispetto allo spazio inerziale;
    //   "ecef": velocità relativa, rispetto alla Terra.
    // L'ultima terna modificata è quella "di riferimento"
    // (velocityMaster): l'altra viene ricalcolata da questa.
    velocityMaster = "ecef";

    velocity = bySystem(() => ({ speedKmh: 0, azimuthDeg: 0, elevationDeg: 0 }));

    // Stato iniziale del baricentro e centro iniziale della sfera
    // (a t = 0 ECI ed ECEF coincidono).
    initial = {
        position: new Cesium.Cartesian3(),
        velocity: bySystem(() => new Cesium.Cartesian3()), // Assoluta (eci) e relativa (ecef), in ECI
        sphereCenter: new Cesium.Cartesian3(),
        normal: new Cesium.Cartesian3() // Normale locale nella posizione di partenza
    };

    // Stato corrente, in ECI.
    state = {
        position: new Cesium.Cartesian3(),     // Baricentro
        velocity: new Cesium.Cartesian3(),     // Velocità del baricentro
        altitude: 0,                           // Quota del baricentro [m]
        normal: new Cesium.Cartesian3(),       // Normale locale nel baricentro (nulla se non definita)
        sphereCenter: new Cesium.Cartesian3()  // Centro della sfera disegnata
    };

    // Velocità corrente: assoluta (eci) e relativa (ecef), disegnate
    // nel centro della sfera.
    velocityArrows;

    // Componente orizzontale (perpendicolare alla normale locale)
    // dell'accelerazione di Coriolis corrente -2 ω × v_rel, disegnata nel
    // centro della sfera (figlia della Terra).
    coriolisArrow;

    // Terne locali assoluta (eci) e relativa (ecef), con origine nel
    // centro della sfera a t = 0.
    startFrames;

    // Maniglia di posizione, con origine nel centro della sfera a t = 0
    // e assi paralleli a quelli della terna locale relativa.
    positionHandle;

    // Traiettorie assoluta (eci) e relativa (ecef): posizioni del centro
    // della sfera dall'inizio della simulazione.
    trajectories;

    #rotationAxis; // Asse di rotazione terrestre (velocità di trascinamento)
    #scratchPoint = new Cesium.Cartesian3();

    // "rotationAxis": asse di rotazione terrestre (RotationAxis);
    // "radius": raggio della sfera disegnata [m].
    constructor(rotationAxis, radius = DEFAULT_PARTICLE_RADIUS) {
        super();
        this.#rotationAxis = rotationAxis;
        this.radius = radius;
        // Grandezze delle frecce, in coordinate ECI: velocità assoluta v
        // e relativa alla Terra v - ω × r.
        const quantities = {
            eci: (state, result) => Cesium.Cartesian3.clone(state.velocity, result),
            ecef: (state, result) => rotationAxis.relativeVelocity(state.position, state.velocity, result)
        };
        this.velocityArrows = bySystem((system) => new Arrow(this, quantities[system]));
        this.coriolisArrow = new Arrow(this, (state, result) => {
            const coriolis = rotationAxis.coriolisAcceleration(state.position, state.velocity, result);
            return tangentialComponent(coriolis, state.normal, coriolis);
        });
        this.startFrames = bySystem(() => new EnuFrame());
        this.positionHandle = new PositionHandle();
        this.trajectories = bySystem(() => new Trajectory());
        this.setStartPosition(DEFAULT_START_POSITION);
    }

    // --------------------------------------------------
    // CONDIZIONI INIZIALI (con le loro regole di validità)
    // --------------------------------------------------

    // Modifica una o più componenti della posizione di partenza:
    // "changes" può contenere latitudeDeg [°], longitudeDeg [°] e
    // altitude [m]. Latitudine limitata a [-90°, +90°], longitudine
    // ricondotta a [0°, 360°), quota non negativa; il punto WGS84 di
    // quota 0 segue latitudine e longitudine. Ai poli la longitudine non
    // cambia (vedi atPole).
    setStartPosition(changes) {
        const start = this.startPosition;
        const longitudeDeg = start.longitudeDeg;
        Object.assign(start, changes);
        start.latitudeDeg = Cesium.Math.clamp(start.latitudeDeg, -90, 90);
        start.longitudeDeg = this.atPole ? longitudeDeg : normalizeDegrees(start.longitudeDeg);
        start.altitude = Math.max(0, start.altitude);
        Cesium.Cartesian3.fromDegrees(
            start.longitudeDeg, start.latitudeDeg, 0, Cesium.Ellipsoid.WGS84, start.surfacePointECEF
        );
    }

    // Vero se la posizione di partenza è a uno dei poli (latitudine
    // ±90°): lì la longitudine non si può modificare.
    get atPole() {
        return Math.abs(this.startPosition.latitudeDeg) === 90;
    }

    // Modifica una o più componenti della terna "frame", che diventa
    // quella di riferimento. Modulo non negativo, azimuth in [0°, 360°),
    // elevazione in [-90°, +90°].
    setVelocity(frame, changes) {
        const v = Object.assign(this.velocity[frame], changes);
        v.speedKmh = Math.max(0, v.speedKmh);
        v.azimuthDeg = normalizeDegrees(v.azimuthDeg);
        v.elevationDeg = Cesium.Math.clamp(v.elevationDeg, -90, 90);
        this.velocityMaster = frame;
    }

    // --------------------------------------------------
    // STATO
    // --------------------------------------------------

    // Calcola lo stato iniziale sul modello di Terra "earthModel", vi riporta
    // lo stato corrente e fa ripartire le traiettorie.
    reset(earthModel) {
        const C3 = Cesium.Cartesian3;
        const initial = this.initial;

        // Baricentro nella posizione di partenza: alla sua quota, lungo
        // la normale alla superficie del modello sotto latitudine e
        // longitudine (a t = 0 le coordinate ECEF coincidono con quelle
        // ECI della particella).
        const start = this.startPosition;
        earthModel.pointAboveSurface(start.surfacePointECEF, start.altitude, initial.position);
        C3.clone(initial.position, this.state.position);
        this.updateDerivedState(earthModel);
        C3.clone(this.state.sphereCenter, initial.sphereCenter);

        // Terne e maniglia con origine nel centro della sfera e asse Su
        // lungo la normale locale del modello di Terra; ai poli Est è
        // quello del meridiano della longitudine di partenza.
        C3.clone(this.state.normal, initial.normal);
        [...Object.values(this.startFrames), this.positionHandle].forEach((frame) => {
            frame.placeAt(initial.sphereCenter, initial.normal, this, 0, start.longitudeDeg);
        });
        this.#computeInitialVelocity();
        C3.clone(initial.velocity.eci, this.state.velocity);

        Object.values(this.trajectories).forEach((trajectory) => trajectory.clear());
        this.recordTrajectory(0);
    }

    // Aggiunge il centro corrente della sfera (istante "seconds") alle
    // traiettorie, nelle coordinate di ciascuna.
    recordTrajectory(seconds) {
        Object.values(this.trajectories).forEach((trajectory) => {
            trajectory.addPoint(this.pointTo(trajectory, seconds, this.state.sphereCenter, this.#scratchPoint));
        });
    }

    // Distanza con segno del baricentro dalla superficie, lungo la
    // normale (scritta in "normalResult"); undefined se non definita.
    clearance(earthModel, normalResult) {
        return earthModel.heightAboveSurface(this.state.position, normalResult);
    }

    // Aggiorna le grandezze derivate dalla posizione del baricentro:
    // quota (0 se non definita), normale locale (nulla se non definita) e
    // centro della sfera, a un raggio dal baricentro lungo la verticale
    // locale.
    updateDerivedState(earthModel) {
        const state = this.state;
        const normal = state.normal;
        const h = this.clearance(earthModel, normal);
        state.altitude = Cesium.defined(h) ? h : 0;
        if (!Cesium.defined(h)) {
            Cesium.Cartesian3.clone(Cesium.Cartesian3.ZERO, normal);
            Cesium.Cartesian3.clone(state.position, state.sphereCenter);
            return;
        }
        Cesium.Cartesian3.multiplyByScalar(normal, this.radius, state.sphereCenter);
        Cesium.Cartesian3.add(state.position, state.sphereCenter, state.sphereCenter);
    }

    // Energia meccanica specifica nel sistema ECI [J/kg]: si conserva
    // durante il moto (utile per verificare l'integrazione).
    mechanicalEnergy(earthModel) {
        return 0.5 * Cesium.Cartesian3.magnitudeSquared(this.state.velocity) +
            earthModel.potential(this.state.position);
    }

    // A t = 0 le due terne di velocità sono legate da
    // v_ECI = v_ECEF + ω × r, con ω × r velocità di trascinamento nel
    // baricentro. La terna di riferimento (velocityMaster) determina
    // l'altra. Richiede le terne già posizionate (placeAt): i loro assi
    // Est, Nord, Su sono quelli della posizione di partenza.
    #computeInitialVelocity() {
        const C3 = Cesium.Cartesian3;
        const frame = this.startFrames.eci; // Sistema del padre della terna = ECI
        const { velocity } = this.initial;
        const master = this.velocityMaster;
        const other = master === "eci" ? "ecef" : "eci";
        const drag = this.#rotationAxis.dragVelocity(this.initial.position);

        frame.toCartesian(EnuFrame.fromSpherical(this.velocity[master]), velocity[master]);
        if (master === "ecef") {
            C3.add(velocity.ecef, drag, velocity.eci);
        } else {
            C3.subtract(velocity.eci, drag, velocity.ecef);
        }
        EnuFrame.toSpherical(frame.toLocal(velocity[other]), this.velocity[other]);
    }
}

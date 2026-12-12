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
//   - condizioni iniziali (posizione iniziale, velocità) con le loro
//     regole di validità (ControlledPoint, ControlledVector);
//   - stato iniziale e stato corrente, in ECI;
//   - grandezze derivate (quota, centro della sfera, energia);
//   - frecce della velocità assoluta e relativa;
//   - freccia della componente orizzontale dell'accelerazione di
//     Coriolis;
//   - terne locali assoluta e relativa nella posizione iniziale;
//   - maniglie della posizione iniziale e della velocità iniziale;
//   - traiettorie assoluta e relativa del centro della sfera.
// Frecce, terne, maniglie e traiettorie sono nodi della scena che
// Simulation appende a World (assoluti, chiave "eci") o alla Terra
// (relativi, chiave "ecef", la freccia di Coriolis e la maniglia della
// posizione), non alla particella: la particella li conserva come
// riferimenti (vedi sceneNodes).
//
// Ciò che è comune a tutte le particelle (modello di Terra, tempo,
// integrazione) è in Simulation. Il modello di Terra viene passato ai
// metodi che ne dipendono.
//
// Le modifiche delle condizioni iniziali hanno effetto alla successiva
// chiamata di reset(earthModel) (Simulation.reset()).
// ============================================================

import * as Cesium from "cesium";
import { KMH_PER_MS, bySystem } from "../geometry/referenceFrames.js";
import { pointAlong, tangentialComponent } from "../geometry/vectors.js";
import { Arrow } from "./arrow.js";
import { CartesianHandle } from "./cartesianHandle.js";
import { ControlledPoint } from "./controlledPoint.js";
import { ControlledVector } from "./controlledVector.js";
import { EnuFrame } from "./enuFrame.js";
import { SceneNode } from "./sceneNode.js";
import { SphericalHandle } from "./sphericalHandle.js";
import { Trajectory } from "./trajectory.js";

export const DEFAULT_PARTICLE_RADIUS = 125000; // [m] raggio della sfera disegnata

// Scala con cui le velocità sono rappresentate nella scena (frecce e
// maniglie): lunghezza pari allo spazio percorso in 600 s a velocità
// costante (es. 1 km/s -> 600 km).
export const VELOCITY_METERS_PER_MS = 600; // [m per m/s]

export class Particle extends SceneNode {
    // Raggio della sfera con cui la particella è disegnata [m]: non
    // entra nella dinamica.
    radius;

    // Posizione iniziale del baricentro (condizione iniziale): punto
    // controllato dal controllo cartesiano della sezione "Posizione iniziale".
    startPosition;

    // Velocità iniziali, con modulo in km/h, nella terna Est-Nord-Su
    // della posizione iniziale: vettori controllati dai controlli
    // della sezione "Velocità iniziale".
    //   "eci":  velocità assoluta, rispetto allo spazio inerziale;
    //   "ecef": velocità relativa, rispetto alla Terra.
    // L'ultima modificata è quella "di riferimento" (velocityMaster):
    // l'altra viene ricalcolata da questa.
    velocityMaster = "ecef";

    velocity = bySystem((system) => new ControlledVector({}, () => {
        this.velocityMaster = system;
    }));

    // Stato iniziale del baricentro e centro iniziale della sfera
    // (a t = 0 ECI ed ECEF coincidono).
    initial = {
        position: new Cesium.Cartesian3(),
        velocity: bySystem(() => new Cesium.Cartesian3()), // Assoluta (eci) e relativa (ecef), in ECI
        sphereCenter: new Cesium.Cartesian3(),
        normal: new Cesium.Cartesian3() // Normale locale nella posizione iniziale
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

    // Maniglia della posizione iniziale: stessa posa della terna locale
    // relativa, dimensione pari al raggio della sfera.
    positionHandle;

    // Maniglie della velocità iniziale assoluta (eci) e relativa (ecef):
    // stessa posa della terna locale corrispondente, dimensione pari al
    // raggio della sfera.
    velocityHandles;

    // Traiettorie assoluta (eci) e relativa (ecef): posizioni del centro
    // della sfera dall'inizio della simulazione.
    trajectories;

    #rotationAxis; // Asse di rotazione terrestre (velocità di trascinamento)
    #scratchPoint = new Cesium.Cartesian3();

    // "rotationAxis": asse di rotazione terrestre (RotationAxis);
    // "startPosition": coordinate della posizione iniziale;
    // "radius": raggio della sfera disegnata [m].
    constructor(rotationAxis, startPosition, radius = DEFAULT_PARTICLE_RADIUS) {
        super();
        this.#rotationAxis = rotationAxis;
        this.startPosition = new ControlledPoint(startPosition);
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
        this.positionHandle = new CartesianHandle(this.startPosition, radius);
        this.velocityHandles = bySystem((system) => new SphericalHandle(
            this.velocity[system], radius, VELOCITY_METERS_PER_MS / KMH_PER_MS
        ));
        this.trajectories = bySystem(() => new Trajectory());
    }

    // Nodi della scena che appartengono alla particella, lei compresa,
    // secondo il padre: World (eci) o la Terra (ecef).
    get sceneNodes() {
        const ofSystem = (system) => [
            this.startFrames[system],     // Terna locale
            this.trajectories[system],    // Traiettoria
            this.velocityArrows[system],  // Freccia della velocità
            this.velocityHandles[system]  // Maniglia della velocità
        ];
        return {
            eci: [this, ...ofSystem("eci")],
            ecef: [...ofSystem("ecef"), this.coriolisArrow, this.positionHandle]
        };
    }

    // --------------------------------------------------
    // STATO
    // --------------------------------------------------

    // Calcola lo stato iniziale sul modello di Terra "earthModel", vi riporta
    // lo stato corrente e fa ripartire le traiettorie.
    reset(earthModel) {
        const C3 = Cesium.Cartesian3;
        const initial = this.initial;

        // Baricentro nella posizione iniziale: alla sua quota, lungo
        // la normale alla superficie del modello sotto latitudine e
        // longitudine (a t = 0 le coordinate ECEF coincidono con quelle
        // ECI della particella).
        const start = this.startPosition;
        earthModel.pointAboveSurface(start.surfacePointECEF, start.altitude, initial.position);
        C3.clone(initial.position, this.state.position);
        this.updateDerivedState(earthModel);
        C3.clone(this.state.sphereCenter, initial.sphereCenter);

        // Terne e maniglie con origine nel centro della sfera e asse Su
        // lungo la normale locale del modello di Terra; ai poli Est è
        // quello del meridiano della longitudine iniziale.
        C3.clone(this.state.normal, initial.normal);
        [
            ...Object.values(this.startFrames),
            this.positionHandle,
            ...Object.values(this.velocityHandles)
        ].forEach((frame) => {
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
        pointAlong(state.position, normal, this.radius, state.sphereCenter);
    }

    // Energia meccanica specifica nel sistema ECI [J/kg]: si conserva
    // durante il moto (utile per verificare l'integrazione).
    mechanicalEnergy(earthModel) {
        return 0.5 * Cesium.Cartesian3.magnitudeSquared(this.state.velocity) +
            earthModel.potential(this.state.position);
    }

    // A t = 0 le due velocità sono legate da
    // v_ECI = v_ECEF + ω × r, con ω × r velocità di trascinamento nel
    // baricentro. La velocità di riferimento (velocityMaster) determina
    // l'altra. Richiede le terne già posizionate (placeAt): i loro assi
    // Est, Nord, Su sono quelli della posizione iniziale.
    #computeInitialVelocity() {
        const C3 = Cesium.Cartesian3;
        const frame = this.startFrames.eci; // Sistema del padre della terna = ECI
        const { velocity } = this.initial;
        const master = this.velocityMaster;
        const other = master === "eci" ? "ecef" : "eci";
        const drag = this.#rotationAxis.dragVelocity(this.initial.position);

        frame.toCartesian(this.velocity[master].components, velocity[master]);
        C3.divideByScalar(velocity[master], KMH_PER_MS, velocity[master]);
        if (master === "ecef") {
            C3.add(velocity.ecef, drag, velocity.eci);
        } else {
            C3.subtract(velocity.eci, drag, velocity.ecef);
        }
        const otherLocal = frame.toLocal(velocity[other]);
        this.velocity[other].setComponents(C3.multiplyByScalar(otherLocal, KMH_PER_MS, otherLocal));
    }
}

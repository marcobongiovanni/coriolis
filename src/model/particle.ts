// ============================================================
// particle.ts — Modello di una particella: punto materiale soggetto
// alla gravità che rimbalza elasticamente sulla Terra.
//
// Il baricentro della particella è il suo punto di contatto con la
// superficie: la dinamica (posizione, velocità, quota, urti) riguarda
// solo quel punto, e a quel punto sono riferite le grandezze vettoriali,
// le terne e le traiettorie. Il modello non sa come la particella è
// disegnata: la sua sfera appartiene al ViewModel.
//
// Perché il punto di contatto: una particella ferma rispetto alla Terra
// resta ferma solo se il suo baricentro si muove su una superficie
// equipotenziale della gravità efficace. La superficie del modello di
// Terra lo è; una superficie parallela più in alto no (la verticale si
// incurva con la quota) e la particella scivolerebbe verso l'equatore.
//
// È un nodo della scena, figlio di World (vedi Simulation): le sue
// coordinate sono ECI.
//
// Contiene ciò che appartiene alla singola particella:
//   - condizioni iniziali (posizione iniziale, velocità) con le loro
//     regole di validità (GeographicPoint, LocalVector);
//   - stato iniziale e stato corrente, in ECI;
//   - grandezze derivate (quota, normale locale, energia);
//   - grandezze vettoriali: velocità assoluta e relativa, componente
//     orizzontale dell'accelerazione di Coriolis;
//   - terne locali assoluta e relativa nella posizione iniziale;
//   - traiettorie assoluta e relativa.
// Grandezze vettoriali, terne e traiettorie sono nodi della scena che
// Simulation appende a World (assoluti, chiave "eci") o alla Terra
// (relativi, chiave "ecef", e l'accelerazione di Coriolis), non alla
// particella: la particella li conserva come riferimenti (vedi sceneNodes).
//
// Ciò che è comune a tutte le particelle (modello di Terra, tempo,
// integrazione) è in Simulation. Il modello di Terra viene passato ai
// metodi che ne dipendono.
//
// Le modifiche delle condizioni iniziali hanno effetto alla successiva
// chiamata di reset(earthModel) (Simulation.reset()).
// ============================================================

import * as Cesium from "cesium";
import { KMH_PER_MS, bySystem, type BySystem, type ReferenceSystem } from "../geometry/referenceFrames.ts";
import { tangentialComponent } from "../geometry/vectors.ts";
import type { EarthModel } from "./earth.ts";
import { EnuFrame } from "./enuFrame.ts";
import { GeographicPoint, type PointCoordinates } from "./geographicPoint.ts";
import { LocalVector } from "./localVector.ts";
import type { RotationAxis } from "./rotationAxis.ts";
import { SceneNode } from "./sceneNode.ts";
import { Trajectory } from "./trajectory.ts";
import { VectorQuantity, type QuantityFunction } from "./vectorQuantity.ts";

// Stato di una particella, in ECI.
export interface ParticleState {
    position: Cesium.Cartesian3; // Baricentro
    velocity: Cesium.Cartesian3; // Velocità del baricentro
    altitude: number;             // Quota del baricentro [m]
    normal: Cesium.Cartesian3;   // Normale locale nel baricentro (nulla se non definita)
}

export class Particle extends SceneNode {
    // Posizione iniziale del baricentro (condizione iniziale): punto
    // controllato dal controllo cartesiano della sezione "Posizione iniziale".
    startPosition: GeographicPoint;

    // Velocità iniziali, con modulo in km/h, nella terna Est-Nord-Su
    // della posizione iniziale: vettori controllati dai controlli
    // della sezione "Velocità iniziale".
    //   "eci":  velocità assoluta, rispetto allo spazio inerziale;
    //   "ecef": velocità relativa, rispetto alla Terra.
    // L'ultima modificata è quella "di riferimento" (velocityMaster):
    // l'altra viene ricalcolata da questa.
    velocityMaster: ReferenceSystem = "ecef";

    velocity = bySystem((system) => new LocalVector({}, () => {
        this.velocityMaster = system;
    }));

    // Stato iniziale del baricentro (a t = 0 ECI ed ECEF coincidono).
    initial = {
        position: new Cesium.Cartesian3(),
        velocity: bySystem(() => new Cesium.Cartesian3()), // Assoluta (eci) e relativa (ecef), in ECI
        normal: new Cesium.Cartesian3() // Normale locale nella posizione iniziale
    };

    // Stato corrente.
    state: ParticleState = {
        position: new Cesium.Cartesian3(),
        velocity: new Cesium.Cartesian3(),
        altitude: 0,
        normal: new Cesium.Cartesian3()
    };

    // Velocità corrente: assoluta (eci) e relativa (ecef), applicate nel
    // baricentro.
    velocityQuantities: BySystem<VectorQuantity>;

    // Componente orizzontale (perpendicolare alla normale locale)
    // dell'accelerazione di Coriolis corrente -2 ω × v_rel, applicata nel
    // baricentro (figlia della Terra).
    coriolisQuantity: VectorQuantity;

    // Terne locali assoluta (eci) e relativa (ecef), con origine nel
    // baricentro a t = 0.
    startFrames: BySystem<EnuFrame>;

    // Traiettorie assoluta (eci) e relativa (ecef): posizioni del
    // baricentro dall'inizio della simulazione.
    trajectories: BySystem<Trajectory>;

    #rotationAxis: RotationAxis; // Asse di rotazione terrestre (velocità di trascinamento)
    #scratchPoint = new Cesium.Cartesian3();

    // "rotationAxis": asse di rotazione terrestre (RotationAxis);
    // "startPosition": coordinate della posizione iniziale.
    constructor(rotationAxis: RotationAxis, startPosition: Partial<PointCoordinates>) {
        super();
        this.#rotationAxis = rotationAxis;
        this.startPosition = new GeographicPoint(startPosition);
        // Grandezze vettoriali, in coordinate ECI: velocità assoluta v
        // e relativa alla Terra v - ω × r.
        const quantities: BySystem<QuantityFunction> = {
            eci: (state, result) => Cesium.Cartesian3.clone(state.velocity, result),
            ecef: (state, result) => rotationAxis.relativeVelocity(state.position, state.velocity, result)
        };
        this.velocityQuantities = bySystem((system) => new VectorQuantity(this, quantities[system]));
        this.coriolisQuantity = new VectorQuantity(this, (state, result) => {
            const coriolis = rotationAxis.coriolisAcceleration(state.position, state.velocity, result);
            return tangentialComponent(coriolis, state.normal, coriolis);
        });
        this.startFrames = bySystem(() => new EnuFrame());
        this.trajectories = bySystem(() => new Trajectory());
    }

    // Nodi della scena che appartengono alla particella, lei compresa,
    // secondo il padre: World (eci) o la Terra (ecef).
    get sceneNodes(): BySystem<SceneNode[]> {
        const ofSystem = (system: ReferenceSystem) => [
            this.startFrames[system],       // Terna locale
            this.trajectories[system],      // Traiettoria
            this.velocityQuantities[system] // Velocità
        ];
        return {
            eci: [this, ...ofSystem("eci")],
            ecef: [...ofSystem("ecef"), this.coriolisQuantity]
        };
    }

    // --------------------------------------------------
    // STATO
    // --------------------------------------------------

    // Calcola lo stato iniziale sul modello di Terra "earthModel", vi riporta
    // lo stato corrente e fa ripartire le traiettorie.
    reset(earthModel: EarthModel): void {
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

        // Terne con origine nel baricentro e asse Su lungo la normale
        // locale del modello di Terra; ai poli Est è quello del meridiano
        // della longitudine iniziale.
        C3.clone(this.state.normal, initial.normal);
        Object.values(this.startFrames).forEach((frame) => {
            frame.placeAt(initial.position, initial.normal, this, 0, start.longitudeDeg);
        });
        this.#computeInitialVelocity();
        C3.clone(initial.velocity.eci, this.state.velocity);

        Object.values(this.trajectories).forEach((trajectory) => trajectory.clear());
        this.recordTrajectory(0);
    }

    // Aggiunge la posizione corrente (istante "seconds") alle traiettorie,
    // nelle coordinate di ciascuna.
    recordTrajectory(seconds: number): void {
        Object.values(this.trajectories).forEach((trajectory) => {
            trajectory.addPoint(this.pointTo(trajectory, seconds, this.state.position, this.#scratchPoint));
        });
    }

    // Distanza con segno del baricentro dalla superficie, lungo la
    // normale (scritta in "normalResult"); undefined se non definita.
    clearance(earthModel: EarthModel, normalResult: Cesium.Cartesian3): number | undefined {
        return earthModel.heightAboveSurface(this.state.position, normalResult);
    }

    // Aggiorna le grandezze derivate dalla posizione del baricentro:
    // quota (0 se non definita) e normale locale (nulla se non definita).
    updateDerivedState(earthModel: EarthModel): void {
        const state = this.state;
        const normal = state.normal;
        const h = this.clearance(earthModel, normal);
        state.altitude = Cesium.defined(h) ? h : 0;
        if (!Cesium.defined(h)) {
            Cesium.Cartesian3.clone(Cesium.Cartesian3.ZERO, normal);
        }
    }

    // Energia meccanica specifica nel sistema ECI [J/kg]: si conserva
    // durante il moto (utile per verificare l'integrazione).
    mechanicalEnergy(earthModel: EarthModel): number {
        return 0.5 * Cesium.Cartesian3.magnitudeSquared(this.state.velocity) +
            earthModel.potential(this.state.position);
    }

    // A t = 0 le due velocità sono legate da
    // v_ECI = v_ECEF + ω × r, con ω × r velocità di trascinamento nel
    // baricentro. La velocità di riferimento (velocityMaster) determina
    // l'altra. Richiede le terne già posizionate (placeAt): i loro assi
    // Est, Nord, Su sono quelli della posizione iniziale.
    #computeInitialVelocity(): void {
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

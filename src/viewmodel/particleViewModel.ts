// ============================================================
// particleViewModel.ts — Stato mostrato di una particella: visibilità
// dei suoi elementi, traiettorie e grandezze di un istante in coordinate
// ECEF, pronte per essere disegnate.
// ============================================================

import * as Cesium from "cesium";
import {
    KMH_PER_MS, METERS_PER_KM, bySystem, normalizeDegrees, type BySystem, type ReferenceSystem
} from "../geometry/referenceFrames.ts";
import type { PlacedVector, Pose } from "../geometry/vectors.ts";
import { WGS84, type Earth, type EarthModel } from "../model/earth.ts";
import type { Particle } from "../model/particle.ts";
import { deepFreeze } from "./immutable.ts";
import { SPHERE_RADIUS, placedAtSphereCenter, sphereCenterAt } from "./particleSphere.ts";

// Elementi visibili di una particella, per tipo e sistema di riferimento.
export type Visibility = {
    frame: BySystem<boolean>;
    track: BySystem<boolean>;
    velocity: BySystem<boolean>;
    coriolis: { ecef: boolean }; // Solo relativa alla Terra
};

// Valori di una particella mostrati nel pannello.
export interface ParticleStatus {
    latitudeDeg: number | undefined;
    longitudeDeg: number | undefined;
    altitudeKm: number;
    speedEcefKmh: number;
    speedEciKmh: number;
    coriolisMs2: number;
}

// Stato mostrato di una particella in un istante, in coordinate ECEF.
export interface ParticleFrame {
    // Centro della sfera disegnata.
    sphereCenterEcef: Cesium.Cartesian3;
    // Velocità assoluta (eci) e relativa (ecef).
    velocities: BySystem<PlacedVector>;
    // Componente orizzontale dell'accelerazione di Coriolis.
    coriolis: PlacedVector;
    // Terne nella posizione iniziale, con assi Est, Nord, Su.
    referenceFrames: BySystem<Pose>;
    // Matrici dalle coordinate delle traiettorie (vedi
    // ParticleViewModel.trajectory) a ECEF.
    trajectoryTransforms: BySystem<Cesium.Matrix4>;
    status: ParticleStatus;
}

// Elementi di una particella che si possono nascondere, tutti visibili.
export function allVisible(): Visibility {
    return {
        frame: { eci: true, ecef: true },
        track: { eci: true, ecef: true },
        velocity: { eci: true, ecef: true },
        coriolis: { ecef: true }
    };
}

// Copia in sola lettura degli elementi visibili "visibility".
function readOnlyVisibility(visibility: Visibility): Visibility {
    return deepFreeze(Object.fromEntries(
        Object.entries(visibility).map(([item, systems]) => [item, { ...systems }])
    ) as Visibility);
}

export class ParticleViewModel {
    #id: number;
    #particle: Particle;
    #earth: Earth;
    #visibility: Visibility;
    #notify: () => void;

    // "id": numero della particella nell'insieme; "earth": Terra su cui si
    // muove; "notify()": avvisa le viste che la visibilità è cambiata; "visibility": elementi visibili.
    constructor(id: number, particle: Particle, earth: Earth, notify: () => void, visibility = allVisible()) {
        this.#id = id;
        this.#particle = particle;
        this.#earth = earth;
        this.#notify = notify;
        this.#visibility = readOnlyVisibility(visibility);
    }

    // Numero della particella nell'insieme.
    get id(): number {
        return this.#id;
    }

    // Elementi visibili (vedi allVisible), in sola lettura: si cambiano con
    // setVisibility.
    get visibility(): Visibility {
        return this.#visibility;
    }

    // Mostra o nasconde l'elemento "item" nel sistema "system".
    setVisibility(item: keyof Visibility, system: ReferenceSystem, show: boolean): void {
        const systems = { ...this.#visibility[item], [system]: show };
        this.#visibility = readOnlyVisibility({ ...this.#visibility, [item]: systems });
        this.#notify();
    }

    // Raggio della sfera [m].
    get radius(): number {
        return SPHERE_RADIUS;
    }

    // Punti della traiettoria assoluta ("eci") o relativa ("ecef") non
    // ancora disegnati: { points, revision } (vedi Trajectory). "drawn" è
    // ciò che è già disegnato: { revision, count }, con "count" numero di
    // punti. Se la revisione è cambiata restituisce tutti i punti. Sono le
    // posizioni del centro della sfera, nelle coordinate della traiettoria
    // (vedi stateAt().trajectoryTransforms).
    trajectory(
        system: ReferenceSystem, drawn?: { revision: number | undefined, count: number }
    ): { points: Cesium.Cartesian3[], revision: number } {
        const { points, revision } = this.#particle.trajectories[system];
        const start = drawn?.revision === revision ? drawn.count : 0;
        return {
            points: points.slice(start).map((point) => sphereCenterAt(point, this.#earth.model)),
            revision: revision
        };
    }

    // Stato nelle coordinate della Terra all'istante "seconds", a cui la
    // simulazione deve essere già arrivata. Ciò che nel modello è riferito
    // alla posizione della particella è disegnato nel centro della sfera.
    stateAt(seconds: number): ParticleFrame {
        const earth = this.#earth;
        const particle = this.#particle;
        const state = particle.state;
        const positionEcef = particle.pointTo(earth, seconds, state.position);
        const atSphere = <P extends { position: Cesium.Cartesian3 }>(placed: P) => placedAtSphereCenter(placed, earth.model);
        const velocities = bySystem((system) => atSphere(particle.velocityQuantities[system].expressedIn(earth, seconds)));
        const speedKmh = (system: ReferenceSystem) => Cesium.Cartesian3.magnitude(velocities[system].vector) * KMH_PER_MS;
        const coriolis = atSphere(particle.coriolisQuantity.expressedIn(earth, seconds));

        return {
            sphereCenterEcef: sphereCenterAt(positionEcef, earth.model),
            velocities: velocities,
            coriolis: coriolis,
            referenceFrames: bySystem((system) => atSphere(particle.startFrames[system].poseIn(earth, seconds))),
            trajectoryTransforms: bySystem((system) => particle.trajectories[system].transformTo(earth, seconds)),
            status: {
                ...geographicPosition(earth.model, positionEcef),
                altitudeKm: state.altitude / METERS_PER_KM,
                speedEcefKmh: speedKmh("ecef"),
                speedEciKmh: speedKmh("eci"),
                coriolisMs2: Cesium.Cartesian3.magnitude(coriolis.vector)
            }
        };
    }
}

// Latitudine geodetica WGS84 e longitudine in [0°, 360°) di un punto
// ECEF: quelle del punto dell'ellissoide attraversato dalla normale
// locale del modello di Terra "earthModel". Sono le stesse coordinate
// della posizione iniziale, con entrambi i modelli.
function geographicPosition(earthModel: EarthModel, pointEcef: Cesium.Cartesian3) {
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

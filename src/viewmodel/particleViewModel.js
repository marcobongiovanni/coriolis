// ============================================================
// particleViewModel.js — Stato mostrato di una particella: visibilità
// dei suoi elementi, traiettorie e grandezze di un istante in coordinate
// ECEF, pronte per essere disegnate.
// ============================================================

import * as Cesium from "cesium";
import { KMH_PER_MS, METERS_PER_KM, bySystem, normalizeDegrees } from "../geometry/referenceFrames.js";
import { WGS84 } from "../model/earth.js";
import { deepFreeze } from "./immutable.js";
import { SPHERE_RADIUS, placedAtSphereCenter, sphereCenterAt } from "./particleSphere.js";

// Elementi di una particella che si possono nascondere, per tipo e
// sistema di riferimento, tutti visibili.
export function allVisible() {
    return {
        frame: { eci: true, ecef: true },
        track: { eci: true, ecef: true },
        velocity: { eci: true, ecef: true },
        coriolis: { ecef: true } // Solo relativa alla Terra
    };
}

// Copia in sola lettura degli elementi visibili "visibility".
function readOnlyVisibility(visibility) {
    return deepFreeze(Object.fromEntries(
        Object.entries(visibility).map(([item, systems]) => [item, { ...systems }])
    ));
}

export class ParticleViewModel {
    #id;
    #particle;
    #earth;
    #visibility;
    #notify;

    // "id": numero della particella nell'insieme; "particle": Particle;
    // "earth": Terra su cui si muove (Earth); "notify()": avvisa le viste
    // che la visibilità è cambiata; "visibility": elementi visibili.
    constructor(id, particle, earth, notify, visibility = allVisible()) {
        this.#id = id;
        this.#particle = particle;
        this.#earth = earth;
        this.#notify = notify;
        this.#visibility = readOnlyVisibility(visibility);
    }

    // Numero della particella nell'insieme.
    get id() {
        return this.#id;
    }

    // Elementi visibili (vedi allVisible), in sola lettura: si cambiano con
    // setVisibility.
    get visibility() {
        return this.#visibility;
    }

    // Mostra o nasconde l'elemento "item" nel sistema "system".
    setVisibility(item, system, show) {
        const systems = { ...this.#visibility[item], [system]: show };
        this.#visibility = readOnlyVisibility({ ...this.#visibility, [item]: systems });
        this.#notify();
    }

    // Raggio della sfera [m].
    get radius() {
        return SPHERE_RADIUS;
    }

    // Punti della traiettoria assoluta ("eci") o relativa ("ecef") non
    // ancora disegnati: { points, revision } (vedi Trajectory). "drawn" è
    // ciò che è già disegnato: { revision, count }, con "count" numero di
    // punti. Se la revisione è cambiata restituisce tutti i punti. Sono le
    // posizioni del centro della sfera, nelle coordinate della traiettoria
    // (vedi stateAt().trajectoryTransforms).
    trajectory(system, drawn) {
        const { points, revision } = this.#particle.trajectories[system];
        const start = drawn?.revision === revision ? drawn.count : 0;
        return {
            points: points.slice(start).map((point) => sphereCenterAt(point, this.#earth.model)),
            revision: revision
        };
    }

    // Stato nelle coordinate della Terra all'istante "seconds", a cui la
    // simulazione deve essere già arrivata. Ciò che nel modello è riferito
    // al baricentro è disegnato nel centro della sfera.
    stateAt(seconds) {
        const earth = this.#earth;
        const particle = this.#particle;
        const state = particle.state;
        const positionEcef = particle.pointTo(earth, seconds, state.position);
        const atSphere = (placed) => placedAtSphereCenter(placed, earth.model);
        const velocities = bySystem((system) => atSphere(particle.velocityQuantities[system].expressedIn(earth, seconds)));
        const speedKmh = (system) => Cesium.Cartesian3.magnitude(velocities[system].vector) * KMH_PER_MS;
        const coriolis = atSphere(particle.coriolisQuantity.expressedIn(earth, seconds));

        return {
            // Centro della sfera disegnata.
            sphereCenterEcef: sphereCenterAt(positionEcef, earth.model),
            // Velocità assoluta (eci) e relativa (ecef): { position, vector }.
            velocities: velocities,
            // Componente orizzontale dell'accelerazione di Coriolis:
            // { position, vector }.
            coriolis: coriolis,
            // Terne nella posizione iniziale: { position, axes: [E, N, U] }.
            referenceFrames: bySystem((system) => atSphere(particle.startFrames[system].poseIn(earth, seconds))),
            // Matrici dalle coordinate delle traiettorie (vedi
            // trajectory()) a ECEF.
            trajectoryTransforms: bySystem((system) => particle.trajectories[system].transformTo(earth, seconds)),
            // Valori mostrati nel pannello.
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

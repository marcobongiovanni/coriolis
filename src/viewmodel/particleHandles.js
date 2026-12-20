// ============================================================
// particleHandles.js — Maniglie di una particella: quella della posizione
// iniziale e quelle della velocità iniziale (vedi "Controlli con maniglia"
// in USER_PANEL.md), con la scala delle velocità nella scena. Sono
// disegnate nel centro della sfera della particella.
// ============================================================

import { KMH_PER_MS, bySystem } from "../geometry/referenceFrames.js";
import { CartesianHandle } from "./cartesianHandle.js";
import { SPHERE_RADIUS, placedAtSphereCenter } from "./particleSphere.js";
import { SphericalHandle } from "./sphericalHandle.js";

// Scala con cui le velocità sono rappresentate nella scena (frecce e
// maniglie): lunghezza pari allo spazio percorso in 600 s a velocità
// costante (es. 1 km/s -> 600 km).
export const VELOCITY_METERS_PER_MS = 600; // [m per m/s]

export class ParticleHandles {
    // Maniglia della posizione iniziale, nella terna locale relativa.
    position;

    // Maniglie della velocità iniziale assoluta (eci) e relativa (ecef),
    // ognuna nella terna locale corrispondente.
    velocities;

    // "particle": particella di cui le maniglie modificano le condizioni
    // iniziali (Particle). La loro dimensione è il raggio della sfera.
    constructor(particle) {
        const { startFrames, startPosition, velocity } = particle;
        this.position = new CartesianHandle(startPosition, startFrames.ecef, SPHERE_RADIUS);
        this.velocities = bySystem((system) => new SphericalHandle(
            velocity[system], startFrames[system], SPHERE_RADIUS, VELOCITY_METERS_PER_MS / KMH_PER_MS
        ));
    }

    // Pose { position, velocities: { eci, ecef } } delle maniglie nelle
    // coordinate della Terra "earth" all'istante "seconds": quelle delle
    // terne (vedi ControlHandle.poseIn), con l'origine nel centro della
    // sfera.
    posesIn(earth, seconds) {
        const poseOf = (handle) => placedAtSphereCenter(handle.poseIn(earth, seconds), earth.model);
        return {
            position: poseOf(this.position),
            velocities: bySystem((system) => poseOf(this.velocities[system]))
        };
    }
}

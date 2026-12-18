// ============================================================
// particleHandles.js — Maniglie di una particella: quella della posizione
// iniziale e quelle della velocità iniziale (vedi "Controlli con maniglia"
// in USER_PANEL.md), con la scala delle velocità nella scena.
// ============================================================

import { KMH_PER_MS, bySystem } from "../geometry/referenceFrames.js";
import { CartesianHandle } from "./cartesianHandle.js";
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
    // iniziali (Particle). La loro dimensione è il raggio della sua sfera.
    constructor(particle) {
        const { radius, startFrames, startPosition, velocity } = particle;
        this.position = new CartesianHandle(startPosition, startFrames.ecef, radius);
        this.velocities = bySystem((system) => new SphericalHandle(
            velocity[system], startFrames[system], radius, VELOCITY_METERS_PER_MS / KMH_PER_MS
        ));
    }

    // Pose { position, velocities: { eci, ecef } } delle maniglie nelle
    // coordinate del nodo "node" all'istante "seconds" (vedi
    // ControlHandle.poseIn).
    posesIn(node, seconds) {
        return {
            position: this.position.poseIn(node, seconds),
            velocities: bySystem((system) => this.velocities[system].poseIn(node, seconds))
        };
    }
}

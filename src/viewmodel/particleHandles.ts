// ============================================================
// particleHandles.ts — Maniglie di una particella: quella della posizione
// iniziale e quelle della velocità iniziale (vedi "Controlli con maniglia"
// in specs/USER_PANEL.md). Sono disegnate nel centro della sfera della
// particella.
// ============================================================

import { KMH_PER_MS, bySystem, type BySystem } from "../geometry/referenceFrames.ts";
import type { Pose } from "../geometry/vectors.ts";
import type { Earth } from "../model/earth.ts";
import type { Particle } from "../model/particle.ts";
import { CartesianHandle } from "./cartesianHandle.ts";
import type { ControlHandle } from "./controlHandle.ts";
import { SPHERE_RADIUS, placedAtSphereCenter } from "./particleSphere.ts";
import { SphericalHandle } from "./sphericalHandle.ts";
import { VELOCITY_METERS_PER_MS } from "./vectorScales.ts";

// Pose delle maniglie di una particella.
export interface HandlePoses {
    position: Pose;
    velocities: BySystem<Pose>;
}

export class ParticleHandles {
    // Maniglia della posizione iniziale, nella terna locale relativa.
    position: CartesianHandle;

    // Maniglie della velocità iniziale assoluta (eci) e relativa (ecef),
    // ognuna nella terna locale corrispondente.
    velocities: BySystem<SphericalHandle>;

    // "particle": particella di cui le maniglie modificano le condizioni
    // iniziali. La loro dimensione è il raggio della sfera.
    constructor(particle: Particle) {
        const { startFrames, startPosition, velocity } = particle;
        this.position = new CartesianHandle(startPosition, startFrames.ecef, SPHERE_RADIUS);
        this.velocities = bySystem((system) => new SphericalHandle(
            velocity[system], startFrames[system], SPHERE_RADIUS, VELOCITY_METERS_PER_MS / KMH_PER_MS
        ));
    }

    // Pose delle maniglie nelle
    // coordinate della Terra "earth" all'istante "seconds": quelle delle
    // terne (vedi ControlHandle.poseIn), con l'origine nel centro della
    // sfera.
    posesIn(earth: Earth, seconds: number): HandlePoses {
        const poseOf = (handle: ControlHandle<any, any>) => placedAtSphereCenter(handle.poseIn(earth, seconds), earth.model);
        return {
            position: poseOf(this.position),
            velocities: bySystem((system) => poseOf(this.velocities[system]))
        };
    }
}

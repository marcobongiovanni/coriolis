// ============================================================
// Test unitari della sfera con cui è disegnata una particella: centro a un
// raggio dalla particella ed elementi della scena riferiti al centro.
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import { REFERENCE_SYSTEMS } from "../src/geometry/referenceFrames.ts";
import { EARTH_RADIUS, ELLIPSOIDAL_EARTH, SPHERICAL_EARTH } from "../src/model/earth.ts";
import { ParticleHandles } from "../src/viewmodel/particleHandles.ts";
import { SPHERE_RADIUS, sphereCenterAt } from "../src/viewmodel/particleSphere.ts";
import { ParticleViewModel } from "../src/viewmodel/particleViewModel.ts";
import { createSimulation } from "./helpers.ts";

const C3 = Cesium.Cartesian3;

// Simulazione con una particella in moto, e il suo ParticleViewModel.
function createMovingParticle(spherical: boolean) {
    const simulation = createSimulation({
        spherical, latitude: 30, longitude: 100, ecef: { magnitude: 3000, azimuthDeg: 45, elevationDeg: 30 }
    });
    const [particle] = simulation.particles.items;
    return { simulation, particle, shown: new ParticleViewModel(1, particle, simulation.earth, () => {}) };
}

describe("centro della sfera", function () {
    it("con Terra sferica è a un raggio dalla particella lungo la verticale radiale", function () {
        const point = SPHERICAL_EARTH.pointAboveSurface(C3.fromDegrees(100, 30, 0), 225000, new C3());
        const center = sphereCenterAt(point, SPHERICAL_EARTH);
        expect(C3.angleBetween(center, point)).toBeLessThan(1e-12);
        expect(C3.magnitude(center)).toBeCloseTo(EARTH_RADIUS + 225000 + SPHERE_RADIUS, 3);
    });

    it("con Terra ellissoidale è a un raggio dalla particella lungo la normale geodetica", function () {
        const center = sphereCenterAt(C3.fromDegrees(100, 30, 225000), ELLIPSOIDAL_EARTH);
        expect(C3.distance(center, C3.fromDegrees(100, 30, 225000 + SPHERE_RADIUS))).toBeLessThan(1e-3);
    });

    it("coincide con la particella se la normale locale non è definita", function () {
        [SPHERICAL_EARTH, ELLIPSOIDAL_EARTH].forEach((earthModel) => {
            expect(C3.equals(sphereCenterAt(new C3(), earthModel), C3.ZERO)).toBe(true);
        });
    });
});

describe("elementi riferiti al centro della sfera", function () {
    it.each([true, false])("a t = 0 terne, maniglie, frecce e traiettorie partono dal centro (Terra sferica: %s)", function (spherical) {
        const { simulation, particle, shown } = createMovingParticle(spherical);
        const { sphereCenterEcef, velocities, coriolis, referenceFrames } = shown.stateAt(0);
        const handles = new ParticleHandles(particle).posesIn(simulation.earth, 0);
        [
            velocities.eci.position, velocities.ecef.position, coriolis.position,
            referenceFrames.eci.position, referenceFrames.ecef.position,
            handles.position.position, handles.velocities.eci.position, handles.velocities.ecef.position,
            shown.trajectory("eci").points[0], shown.trajectory("ecef").points[0]
        ].forEach((point) => expect(C3.distance(point, sphereCenterEcef)).toBeLessThan(1e-6));
        expect(C3.distance(sphereCenterEcef, particle.initial.position)).toBeCloseTo(SPHERE_RADIUS, 3);
    });

    it.each([true, false])("durante il moto frecce e traiettorie restano sul centro (Terra sferica: %s)", function (spherical) {
        const { simulation, shown } = createMovingParticle(spherical);
        const t = 600;
        simulation.advanceTo(t);
        const { sphereCenterEcef, velocities, coriolis, trajectoryTransforms } = shown.stateAt(t);
        [velocities.eci, velocities.ecef, coriolis].forEach(({ position }) => {
            expect(C3.distance(position, sphereCenterEcef)).toBeLessThan(1e-6);
        });
        REFERENCE_SYSTEMS.forEach((system) => {
            const last = shown.trajectory(system).points.at(-1)!;
            const lastEcef = Cesium.Matrix4.multiplyByPoint(trajectoryTransforms[system], last, new C3());
            expect(C3.distance(lastEcef, sphereCenterEcef)).toBeLessThan(1e-6);
        });
    });
});

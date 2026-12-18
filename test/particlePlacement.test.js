// ============================================================
// Test unitari della posizione iniziale di una nuova particella accanto
// a una già presente.
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import { createSimulation } from "./helpers.js";

// Aggiunge "count" particelle, la prima accanto a "neighbor" (per difetto
// l'ultima) e ognuna delle altre accanto alla precedente, e porta la
// simulazione a t = 0.
function addParticles(simulation, count, neighbor = simulation.particles.items.at(-1)) {
    for (let i = 0; i < count; i++) {
        neighbor = simulation.createParticle(simulation.freePositionNear(neighbor));
        simulation.particles.add(neighbor);
    }
    simulation.reset();
}

// Distanza tra i centri delle sfere di due particelle, in raggi.
function spacing(a, b) {
    return Cesium.Cartesian3.distance(a.state.sphereCenter, b.state.sphereCenter) / a.radius;
}

// Distanza minima tra i centri delle sfere, in raggi.
function minSpacing(particles) {
    return Math.min(...particles.flatMap((a, i) => particles.slice(i + 1).map((b) => spacing(a, b))));
}

describe("posizione di una nuova particella", function () {
    it.each([true, false])("a Est di quella indicata, stessa latitudine e quota, a 3 raggi (Terra sferica: %s)", function (spherical) {
        const simulation = createSimulation({ spherical, latitude: 45, longitude: 350 });
        addParticles(simulation, 1);
        const [first, second] = simulation.particles.items;
        expect(second.startPosition.latitudeDeg).toBe(45);
        expect(second.startPosition.altitude).toBe(225000);
        const east = (second.startPosition.longitudeDeg - 350 + 360) % 360;
        expect(east).toBeGreaterThan(0);
        expect(east).toBeLessThan(10);
        expect(spacing(first, second)).toBeCloseTo(3, 6);
        expect(second.velocity.ecef.magnitude).toBe(0);
    });

    it("se il posto a Est è occupato va al primo libero", function () {
        const simulation = createSimulation({ latitude: 0, longitude: 0 });
        addParticles(simulation, 2);
        addParticles(simulation, 1, simulation.particles.items[0]);
        const longitudes = simulation.particles.items.map((particle) => particle.startPosition.longitudeDeg);
        expect(longitudes[3]).toBeCloseTo(3 * longitudes[1], 9);
    });

    it.each([90, -90, 89])("vicino a un polo (latitudine %d°) si sposta verso l'equatore", function (latitude) {
        const simulation = createSimulation({ latitude, altitudeKm: 0 });
        addParticles(simulation, 1);
        const [first, second] = simulation.particles.items;
        expect(Math.abs(second.startPosition.latitudeDeg)).toBeLessThan(Math.abs(latitude));
        expect(second.startPosition.latitudeDeg * latitude).toBeGreaterThan(0);
        expect(spacing(first, second)).toBeCloseTo(3, 1);
    });

    it.each([85, 0])("con il parallelo pieno (latitudine %d°) passa a un altro, senza sovrapposizioni", function (latitude) {
        const simulation = createSimulation({ latitude, altitudeKm: 0 });
        addParticles(simulation, latitude === 0 ? 120 : 20);
        const { items } = simulation.particles;
        expect(new Set(items.map((particle) => particle.startPosition.latitudeDeg)).size).toBeGreaterThan(1);
        expect(minSpacing(items)).toBeGreaterThanOrEqual(2);
    });
});

// ============================================================
// Test unitari della posizione iniziale di una nuova particella accanto
// a una già presente.
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import { freePositionNear } from "../src/viewmodel/particlePlacement.ts";
import { SPHERE_RADIUS, sphereCenterAt } from "../src/viewmodel/particleSphere.ts";
import type { Particle } from "../src/model/particle.ts";
import type { Simulation } from "../src/model/simulation.ts";
import { createSimulation } from "./helpers.ts";

// Aggiunge "count" particelle, la prima accanto a "neighbor" (per difetto
// l'ultima) e ognuna delle altre accanto alla precedente, e porta la
// simulazione a t = 0.
function addParticles(simulation: Simulation, count: number, neighbor = simulation.particles.items.at(-1)!): void {
    for (let i = 0; i < count; i++) {
        neighbor = simulation.createParticle(
            freePositionNear(neighbor, simulation.particles.items, simulation.earth.model)
        );
        simulation.particles.add(neighbor);
    }
    simulation.reset();
}

// Distanza tra i centri delle sfere di due particelle della simulazione, in
// raggi.
function spacing({ earth }: Simulation, a: Particle, b: Particle): number {
    const [centerA, centerB] = [a, b].map(({ state }) => sphereCenterAt(state.position, earth.model));
    return Cesium.Cartesian3.distance(centerA, centerB) / SPHERE_RADIUS;
}

// Distanza minima tra i centri delle sfere, in raggi.
function minSpacing(simulation: Simulation): number {
    const { items } = simulation.particles;
    return Math.min(...items.flatMap((a, i) => items.slice(i + 1).map((b) => spacing(simulation, a, b))));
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
        expect(spacing(simulation, first, second)).toBeCloseTo(3, 6);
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
        expect(spacing(simulation, first, second)).toBeCloseTo(3, 1);
    });

    it.each([85, 0])("con il parallelo pieno (latitudine %d°) passa a un altro, senza sovrapposizioni", function (latitude) {
        const simulation = createSimulation({ latitude, altitudeKm: 0 });
        addParticles(simulation, latitude === 0 ? 120 : 20);
        const { items } = simulation.particles;
        expect(new Set(items.map((particle) => particle.startPosition.latitudeDeg)).size).toBeGreaterThan(1);
        expect(minSpacing(simulation)).toBeGreaterThanOrEqual(2);
    });

    // USER_PANEL.md, Regola di creazione delle particelle: il parallelo
    // successivo è spostato di un arco la cui corda è di 3 raggi, verso Sud
    // se la Latitudine è positiva, verso Nord se è nulla o negativa.
    // Riempito il parallelo di partenza, la prima particella del successivo
    // è sullo stesso meridiano della particella vicina, cioè l'ultima
    // aggiunta sul parallelo di partenza, da cui parte la ricerca.
    it.each([
        [true, 60], [true, 30], [true, 0], [true, -45], [true, -75],
        [false, 60], [false, 30], [false, 0], [false, -45], [false, -75]
    ])("il parallelo successivo ha il centro a 3 raggi (Terra sferica: %s, latitudine %d°)", function (spherical, latitude) {
        const simulation = createSimulation({ spherical, latitude, longitude: 20, altitudeKm: 0 });
        // Riempie il parallelo di partenza con particelle una accanto all'altra.
        let count = 0;
        while (simulation.particles.items.at(-1)!.startPosition.latitudeDeg === latitude) {
            addParticles(simulation, 1);
            count++;
            expect(count).toBeLessThan(400);
        }
        const [neighbor, next] = simulation.particles.items.slice(-2);
        expect(Math.sign(next.startPosition.latitudeDeg - latitude)).toBe(latitude > 0 ? -1 : 1);
        expect(next.startPosition.longitudeDeg).toBeCloseTo(neighbor.startPosition.longitudeDeg, 9);
        expect(next.startPosition.altitude).toBe(0);
        expect(spacing(simulation, neighbor, next)).toBeCloseTo(3, 6);
    });
});

// ============================================================
// Test unitari della particella: condizioni iniziali, loro regole
// di validità e stato iniziale.
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import { enuRotation } from "../src/geometry/referenceFrames.ts";
import { EARTH_RADIUS, SPHERICAL_EARTH } from "../src/model/earth.ts";
import { Particle } from "../src/model/particle.ts";
import { OMEGA, RotationAxis } from "../src/model/rotationAxis.ts";
import { TRAJECTORY_MIN_DISTANCE, Trajectory } from "../src/model/trajectory.ts";
import { createParticle, createSimulation, eciToEcef } from "./helpers.ts";

function dragVelocity(r: Cesium.Cartesian3): Cesium.Cartesian3 {
    return new Cesium.Cartesian3(-OMEGA * r.y, OMEGA * r.x, 0);
}

describe("condizioni iniziali", function () {
    it("predefinite: posizione indicata, velocità relativa nulla", function () {
        const particle = new Particle(new RotationAxis(), { latitudeDeg: 45, longitudeDeg: 7.1 });
        expect(particle.startPosition.latitudeDeg).toBe(45);
        expect(particle.startPosition.longitudeDeg).toBe(7.1);
        expect(particle.startPosition.altitude).toBe(0);
        expect(particle.velocityMaster).toBe("ecef");
        expect(particle.velocity.ecef.magnitude).toBe(0);
    });

    it("la latitudine è limitata a ±90° e la longitudine avvolta in [0°, 360°)", function () {
        const particle = new Particle(new RotationAxis(), {});
        particle.startPosition.change({ latitudeDeg: 10, longitudeDeg: -10 });
        expect(particle.startPosition.longitudeDeg).toBe(350);
        particle.startPosition.change({ latitudeDeg: 120 });
        expect(particle.startPosition.latitudeDeg).toBe(90);
        particle.startPosition.change({ latitudeDeg: -95 });
        expect(particle.startPosition.latitudeDeg).toBe(-90);
        particle.startPosition.change({ latitudeDeg: 0, longitudeDeg: 370 });
        expect(particle.startPosition.longitudeDeg).toBeCloseTo(10, 12);
    });

    // La longitudine assegnata insieme alla latitudine di un polo vale; poi,
    // finché il punto resta al polo, non si può modificare.
    it("ai poli la longitudine non cambia", function () {
        const particle = new Particle(new RotationAxis(), { longitudeDeg: 7.1 });
        particle.startPosition.change({ latitudeDeg: 90 });
        expect(particle.startPosition.atPole).toBe(true);
        expect(particle.startPosition.longitudeDeg).toBe(7.1);
        particle.startPosition.change({ longitudeDeg: 50 });
        expect(particle.startPosition.longitudeDeg).toBe(7.1);
        particle.startPosition.change({ latitudeDeg: 0 });
        particle.startPosition.change({ latitudeDeg: 90, longitudeDeg: 30 });
        expect(particle.startPosition.longitudeDeg).toBe(30);
        particle.startPosition.change({ longitudeDeg: 50 });
        expect(particle.startPosition.longitudeDeg).toBe(30);
        particle.startPosition.change({ latitudeDeg: 89, longitudeDeg: 50 });
        expect(particle.startPosition.atPole).toBe(false);
        expect(particle.startPosition.longitudeDeg).toBe(50);
    });

    it("il punto sulla superficie segue latitudine e longitudine", function () {
        const particle = new Particle(new RotationAxis(), {});
        particle.startPosition.change({ latitudeDeg: 30, longitudeDeg: 100 });
        const expected = Cesium.Cartesian3.fromDegrees(100, 30, 0);
        expect(Cesium.Cartesian3.distance(particle.startPosition.surfacePointECEF, expected)).toBeLessThan(1e-6);
    });

    it("la quota non è negativa", function () {
        const particle = new Particle(new RotationAxis(), {});
        particle.startPosition.change({ altitude: -5000 });
        expect(particle.startPosition.altitude).toBe(0);
    });

    it("velocità: modulo non negativo, azimuth avvolto, elevazione limitata", function () {
        const particle = new Particle(new RotationAxis(), {});
        particle.velocity.eci.change({ magnitude: -10, azimuthDeg: -1, elevationDeg: 120 });
        expect(particle.velocity.eci.coordinates).toEqual({ magnitude: 0, azimuthDeg: 359, elevationDeg: 90 });
        expect(particle.velocityMaster).toBe("eci");
    });

    it("con quota nulla la particella sta sulla superficie", function () {
        const particle = new Particle(new RotationAxis(), {});
        particle.startPosition.change({ altitude: 0 });
        particle.reset(SPHERICAL_EARTH);
        expect(Cesium.Cartesian3.magnitude(particle.initial.position)).toBeCloseTo(EARTH_RADIUS, 6);
        expect(particle.state.altitude).toBeCloseTo(0, 6);
    });
});

describe("stato iniziale", function () {
    it.each([true, false])("la quota iniziale è quella impostata (Terra sferica: %s)", function (spherical) {
        const particle = createParticle({ spherical, altitudeKm: 300 });
        expect(particle.state.altitude).toBeCloseTo(300000, 3);
    });

    it("con Terra sferica la particella è sulla verticale radiale del punto", function () {
        const particle = createParticle({ latitude: 30, longitude: 100 });
        const surface = Cesium.Cartesian3.fromDegrees(100, 30, 0);
        const { position } = particle.initial;
        expect(Cesium.Cartesian3.angleBetween(position, surface)).toBeLessThan(1e-12);
        expect(Cesium.Cartesian3.magnitude(position)).toBeCloseTo(EARTH_RADIUS + 225000, 3);
    });

    it("con Terra ellissoidale la particella è sulla normale geodetica", function () {
        const particle = createParticle({ spherical: false, latitude: 30, longitude: 100 });
        const { position } = particle.initial;
        const expectedPosition = Cesium.Cartesian3.fromDegrees(100, 30, 225000);
        expect(Cesium.Cartesian3.distance(position, expectedPosition)).toBeLessThan(1e-3);
    });

    it("reset riporta lo stato corrente a quello iniziale", function () {
        const particle = createParticle();
        particle.state.position.x += 1e6;
        particle.reset(SPHERICAL_EARTH);
        expect(Cesium.Cartesian3.equals(particle.state.position, particle.initial.position)).toBe(true);
    });
});

describe("velocità iniziale relativa (ECEF) e assoluta (ECI)", function () {
    function expectCoherent(particle: Particle): void {
        const expected = Cesium.Cartesian3.add(
            particle.initial.velocity.ecef,
            dragVelocity(particle.initial.position),
            new Cesium.Cartesian3()
        );
        expect(Cesium.Cartesian3.distance(particle.initial.velocity.eci, expected)).toBeLessThan(1e-9);
    }

    it("relativa nulla: l'assoluta è la velocità di trascinamento ω·ρ verso Est", function () {
        const particle = createParticle();
        const r = particle.initial.position;
        const absolute = particle.velocity.eci;
        expect(absolute.magnitude).toBeCloseTo(OMEGA * Math.hypot(r.x, r.y) * 3.6, 6);
        expect(absolute.azimuthDeg).toBeCloseTo(90, 9);
        expect(absolute.elevationDeg).toBeCloseTo(0, 9);
        expectCoherent(particle);
    });

    it("assoluta nulla: la relativa ha lo stesso modulo verso Ovest", function () {
        const particle = createParticle({ eci: { magnitude: 0 } });
        expect(Cesium.Cartesian3.magnitude(particle.initial.velocity.eci)).toBe(0);
        expect(particle.velocity.ecef.azimuthDeg).toBeCloseTo(270, 9);
        expectCoherent(particle);
    });

    it.each([
        { magnitude: 1000, azimuthDeg: 45, elevationDeg: 30 },
        { magnitude: 20000, azimuthDeg: 180, elevationDeg: -10 },
        { magnitude: 5, azimuthDeg: 300, elevationDeg: 80 }
    ])("v_ECI = v_ECEF + ω × r (relativa %o)", function (relative) {
        const particle = createParticle({ ecef: relative });
        expect(Cesium.Cartesian3.magnitude(particle.initial.velocity.ecef) * 3.6)
            .toBeCloseTo(relative.magnitude, 6);
        expectCoherent(particle);
    });

    it("partendo dall'assoluta calcolata si ritrova la relativa impostata", function () {
        const first = createParticle({ ecef: { magnitude: 1000, azimuthDeg: 45, elevationDeg: 30 } });
        const second = createParticle({ eci: first.velocity.eci.coordinates });
        expect(second.velocity.ecef.magnitude).toBeCloseTo(1000, 6);
        expect(second.velocity.ecef.azimuthDeg).toBeCloseTo(45, 6);
        expect(second.velocity.ecef.elevationDeg).toBeCloseTo(30, 6);
    });

    it("la velocità relativa dello stato iniziale coincide con quella impostata", function () {
        const particle = createParticle({ ecef: { magnitude: 1000, azimuthDeg: 45, elevationDeg: 30 } });
        const rel = particle.velocityQuantities.ecef.value(0);
        expect(Cesium.Cartesian3.distance(rel, particle.initial.velocity.ecef)).toBeLessThan(1e-9);
    });
});

describe("frecce della velocità", function () {
    it("assoluto = v, relativo = v - ω × r, e seguono lo stato corrente", function () {
        const particle = createParticle({ ecef: { magnitude: 1000, azimuthDeg: 45, elevationDeg: 30 } });
        particle.state.velocity.z += 50;
        const { position, velocity } = particle.state;
        const expectedRelative = Cesium.Cartesian3.subtract(velocity, dragVelocity(position), new Cesium.Cartesian3());
        expect(Cesium.Cartesian3.equals(particle.velocityQuantities.eci.value(0), velocity)).toBe(true);
        expect(Cesium.Cartesian3.distance(particle.velocityQuantities.ecef.value(0), expectedRelative)).toBeLessThan(1e-9);
    });

    it("in ECEF: applicate nella particella e ruotate con la Terra", function () {
        const { particles: { items: [particle] }, earth } = createSimulation({ ecef: { magnitude: 1000, azimuthDeg: 45, elevationDeg: 30 } });
        const t = 1800;
        const { position: origin, vector } = particle.velocityQuantities.eci.expressedIn(earth, t);
        expect(Cesium.Cartesian3.distance(origin, eciToEcef(particle.state.position, OMEGA * t))).toBeLessThan(1e-6);
        expect(Cesium.Cartesian3.distance(vector, eciToEcef(particle.state.velocity, OMEGA * t))).toBeLessThan(1e-9);
    });
});

describe("terne nella posizione iniziale", function () {
    it("hanno origine nella posizione iniziale e assi Est, Nord, Su", function () {
        const { particles: { items: [particle] }, earth } = createSimulation({ latitude: 30, longitude: 100 });
        const enu = enuRotation(particle.initial.normal);
        Object.values(particle.startFrames).forEach((frame) => {
            const { position: origin, axes } = frame.poseIn(earth, 0);
            expect(Cesium.Cartesian3.distance(origin, particle.initial.position)).toBeLessThan(1e-6);
            axes.forEach((axis, i) => {
                const expected = Cesium.Matrix3.getColumn(enu, i, new Cesium.Cartesian3());
                expect(Cesium.Cartesian3.distance(axis, expected)).toBeLessThan(1e-12);
            });
        });
    });

    it("ai poli Est è quello del meridiano della longitudine iniziale", function () {
        const { particles: { items: [particle] }, earth } = createSimulation({ latitude: 89, longitude: 90 });
        particle.startPosition.change({ latitudeDeg: 90 });
        particle.reset(earth.model);
        Object.values(particle.startFrames).forEach((frame) => {
            const [east, north] = frame.poseIn(earth, 0).axes;
            expect(Cesium.Cartesian3.distance(east, new Cesium.Cartesian3(-1, 0, 0))).toBeLessThan(1e-12);
            expect(Cesium.Cartesian3.distance(north, new Cesium.Cartesian3(0, -1, 0))).toBeLessThan(1e-12);
        });
    });

    it("l'asse Su è la normale locale: radiale (sfera) o geodetica (ellissoide)", function () {
        const up = (particle: Particle) => particle.startFrames.ecef.axes[2];

        const spherical = createParticle({ latitude: 45, longitude: 7.1 });
        const radial = Cesium.Cartesian3.normalize(spherical.initial.position, new Cesium.Cartesian3());
        expect(Cesium.Cartesian3.distance(up(spherical), radial)).toBeLessThan(1e-12);

        const ellipsoidal = createParticle({ spherical: false, latitude: 45, longitude: 7.1 });
        const wgs84 = Cesium.Ellipsoid.WGS84;
        const geodetic = wgs84.geodeticSurfaceNormal(wgs84.scaleToGeodeticSurface(ellipsoidal.initial.position));
        expect(Cesium.Cartesian3.distance(up(ellipsoidal), geodetic)).toBeLessThan(1e-12);
    });

    it("vista dalla Terra, la terna ECEF resta ferma e quella ECI ruota", function () {
        const { particles: { items: [particle] }, earth } = createSimulation();
        const t = 3600;
        const ecef = particle.startFrames.ecef.poseIn(earth, t);
        const eci = particle.startFrames.eci.poseIn(earth, t);
        expect(Cesium.Cartesian3.distance(ecef.position, particle.initial.position)).toBeLessThan(1e-6);
        const rotated = eciToEcef(particle.initial.position, OMEGA * t);
        expect(Cesium.Cartesian3.distance(eci.position, rotated)).toBeLessThan(1e-6);
    });

    it("seguono la posizione iniziale al reset", function () {
        const { particles: { items: [particle] }, earth } = createSimulation();
        particle.startPosition.change({ latitudeDeg: -20, longitudeDeg: 200 });
        particle.reset(SPHERICAL_EARTH);
        const { position: origin } = particle.startFrames.ecef.poseIn(earth, 0);
        expect(Cesium.Cartesian3.distance(origin, particle.initial.position)).toBeLessThan(1e-6);
    });
});

describe("traiettorie", function () {
    it("scartano i punti più vicini di TRAJECTORY_MIN_DISTANCE all'ultimo", function () {
        const trajectory = new Trajectory();
        trajectory.addPoint(new Cesium.Cartesian3(0, 0, 0));
        trajectory.addPoint(new Cesium.Cartesian3(TRAJECTORY_MIN_DISTANCE / 2, 0, 0));
        trajectory.addPoint(new Cesium.Cartesian3(TRAJECTORY_MIN_DISTANCE, 0, 0));
        expect(trajectory.points).toHaveLength(2);
    });

    it("conservano copie dei punti e clear aumenta la revisione", function () {
        const trajectory = new Trajectory();
        const p = new Cesium.Cartesian3(1, 2, 3);
        trajectory.addPoint(p);
        p.x = 100;
        expect(trajectory.points[0].x).toBe(1);
        trajectory.clear();
        expect(trajectory.points).toHaveLength(0);
        expect(trajectory.revision).toBe(1);
    });

    // SCENE.md, Traiettoria: una posizione a meno di 10 m dall'ultima, nel
    // sistema di coordinate della traiettoria, non si aggiunge.
    it("la distanza minima tra due punti è 10 m", function () {
        expect(TRAJECTORY_MIN_DISTANCE).toBe(10);
    });

    it("la distanza minima vale nel sistema di ciascuna: ferma rispetto alla Terra, solo quella assoluta cresce", function () {
        const simulation = createSimulation({ spherical: false, altitudeKm: 0, latitude: 45 });
        const { trajectories } = simulation.particles.items[0];
        for (let t = 10; t <= 100; t += 10) {
            simulation.advanceTo(t);
        }
        expect(trajectories.eci.points).toHaveLength(11);
        expect(trajectories.ecef.points).toHaveLength(1);
    });

    it("dopo il reset contengono solo la posizione iniziale", function () {
        const particle = createParticle();
        Object.values(particle.trajectories).forEach((trajectory) => {
            expect(trajectory.points).toHaveLength(1);
            expect(Cesium.Cartesian3.distance(trajectory.points[0], particle.initial.position)).toBeLessThan(1e-6);
        });
    });

    it("la traiettoria ECEF è quella ECI vista dalla Terra in rotazione", function () {
        const particle = createParticle();
        particle.state.position.x += 1e5;
        particle.recordTrajectory(1800);
        const eci = particle.trajectories.eci.points[1];
        const ecef = particle.trajectories.ecef.points[1];
        expect(Cesium.Cartesian3.distance(eciToEcef(eci, OMEGA * 1800), ecef)).toBeLessThan(1e-6);
    });
});

// ============================================================
// Test unitari delle telecamere del modello: posa ferma nel sistema
// del padre (World = ECI, Terra = ECEF) e inquadratura iniziale.
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import { Camera } from "../src/model/camera.js";
import { EnuFrame } from "../src/model/enuFrame.js";
import { OMEGA } from "../src/model/rotationAxis.js";
import { createSystemNodes, eciToEcef } from "./helpers.js";

const C3 = Cesium.Cartesian3;

// Posa ECEF di prova: a 20 000 km sull'asse X, rivolta verso il centro.
function samplePose() {
    return {
        position: new C3(2e7, 0, 0),
        direction: new C3(-1, 0, 0),
        up: new C3(0, 0, 1)
    };
}

describe("posa", function () {
    it("la telecamera figlia della Terra resta ferma rispetto alla Terra", function () {
        const { ecef: earth } = createSystemNodes();
        const camera = earth.addChild(new Camera());
        camera.setFrom(earth, samplePose(), 1000);
        const later = camera.expressedIn(earth, 5000);
        expect(C3.distance(later.position, samplePose().position)).toBeLessThan(1e-6);
        expect(C3.distance(later.direction, samplePose().direction)).toBeLessThan(1e-12);
    });

    it("la telecamera figlia di World resta ferma nello spazio: vista dalla Terra ruota", function () {
        const { eci: world, ecef: earth } = createSystemNodes();
        const camera = world.addChild(new Camera());
        camera.setFrom(earth, samplePose(), 1000);
        const later = camera.expressedIn(earth, 4600);
        const expected = eciToEcef(samplePose().position, OMEGA * 3600);
        expect(C3.distance(later.position, expected)).toBeLessThan(1e-6);
        expect(C3.distance(camera.expressedIn(earth, 1000).position, samplePose().position)).toBeLessThan(1e-6);
    });

    it("direzione e Up sono conservati come versori", function () {
        const { eci: world } = createSystemNodes();
        const camera = world.addChild(new Camera());
        const pose = samplePose();
        pose.direction = new C3(-3, 0, 0);
        camera.setFrom(world, pose, 0);
        expect(C3.magnitude(camera.direction)).toBeCloseTo(1, 15);
    });

    it("una nuova telecamera non è stata spostata dall'utente", function () {
        expect(new Camera().movedByUser).toBe(false);
    });
});

describe("inquadratura iniziale", function () {
    // Inquadratura iniziale, in ECEF, per un punto a quota 125 km.
    function framingAt(longitudeDeg, latitudeDeg, tanHalfFovWidth) {
        const { eci: world, ecef: earth } = createSystemNodes();
        const camera = world.addChild(new Camera());
        const frame = earth.addChild(new EnuFrame());
        const surface = C3.fromDegrees(longitudeDeg, latitudeDeg, 0);
        const target = C3.fromDegrees(longitudeDeg, latitudeDeg, 125000);
        frame.placeAt(target, Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(surface));
        camera.frameStartPosition(earth, frame, tanHalfFovWidth);
        const pose = camera.expressedIn(earth, 0);
        return { ...pose, right: C3.cross(pose.direction, pose.up, new C3()), target, frame };
    }

    it.each([
        [7.1, 45], [7.1, -45], [120, 0], [-70, 89], [0, 90], [0, -90]
    ])("longitudine %d°, latitudine %d°: Nord in alto e globo al centro in orizzontale", function (longitude, latitude) {
        const tanHalfFovWidth = Math.tan(Cesium.Math.toRadians(30));
        const { position, direction, up, right, target, frame } = framingAt(longitude, latitude, tanHalfFovWidth);

        // Elevazione di 45° sull'orizzonte locale.
        expect(C3.dot(direction, frame.axes[2])).toBeCloseTo(-Math.SQRT1_2, 12);
        // Asse orizzontale dello schermo perpendicolare all'asse polare.
        expect(right.z).toBeCloseTo(0, 12);
        expect(up.z).toBeGreaterThan(0);
        // Globo centrato in orizzontale, particella a metà altezza.
        expect(C3.dot(position, right)).toBeCloseTo(0, 5);
        expect(C3.dot(C3.subtract(target, position, new C3()), up)).toBeCloseTo(0, 5);

        // Il piano per la telecamera, parallelo a Up, che passa per il 95%
        // della semilarghezza è tangente alla Terra.
        const edge = Math.atan(0.95 * tanHalfFovWidth);
        const distanceFromCenter = -C3.dot(position, direction) * Math.sin(edge);
        expect(distanceFromCenter).toBeCloseTo(Cesium.Ellipsoid.WGS84.maximumRadius, 4);
    });
});

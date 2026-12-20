// ============================================================
// Test unitari delle telecamere: posa ferma nel sistema di un nodo della
// scena (World = ECI, Terra = ECEF) e inquadratura iniziale.
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import { EnuFrame } from "../src/model/enuFrame.ts";
import { OMEGA } from "../src/model/rotationAxis.ts";
import { Camera } from "../src/viewmodel/camera.ts";
import { createSystemNodes, eciToEcef } from "./helpers.ts";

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
    it("la telecamera ferma nella Terra resta ferma rispetto alla Terra", function () {
        const { ecef: earth } = createSystemNodes();
        const camera = new Camera(earth);
        camera.setFrom(earth, samplePose(), 1000);
        const later = camera.expressedIn(earth, 5000);
        expect(C3.distance(later.position, samplePose().position)).toBeLessThan(1e-6);
        expect(C3.distance(later.direction, samplePose().direction)).toBeLessThan(1e-12);
    });

    it("la telecamera ferma in World resta ferma nello spazio: vista dalla Terra ruota", function () {
        const { eci: world, ecef: earth } = createSystemNodes();
        const camera = new Camera(world);
        camera.setFrom(earth, samplePose(), 1000);
        const later = camera.expressedIn(earth, 4600);
        const expected = eciToEcef(samplePose().position, OMEGA * 3600);
        expect(C3.distance(later.position, expected)).toBeLessThan(1e-6);
        expect(C3.distance(camera.expressedIn(earth, 1000).position, samplePose().position)).toBeLessThan(1e-6);
    });

    it("direzione e Up sono conservati come versori ortogonali", function () {
        const { eci: world } = createSystemNodes();
        const camera = new Camera(world);
        const pose = samplePose();
        pose.direction = new C3(-3, 0, 0);
        pose.up = new C3(1, 0, 2);
        camera.setFrom(world, pose, 0);
        const { direction, up } = camera.expressedIn(world, 0);
        expect(C3.magnitude(direction)).toBeCloseTo(1, 15);
        expect(C3.distance(up, C3.UNIT_Z)).toBeLessThan(1e-12);
    });

    it("una nuova telecamera non è stata spostata dall'utente", function () {
        expect(new Camera(createSystemNodes().eci).movedByUser).toBe(false);
    });
});

describe("inquadratura iniziale", function () {
    // Inquadratura iniziale, in ECEF, per un punto a quota 125 km.
    function framingAt(longitudeDeg: number, latitudeDeg: number, tanHalfFovWidth: number) {
        const { eci: world, ecef: earth } = createSystemNodes();
        const camera = new Camera(world);
        const frame = earth.addChild(new EnuFrame());
        const surface = C3.fromDegrees(longitudeDeg, latitudeDeg, 0);
        const target = C3.fromDegrees(longitudeDeg, latitudeDeg, 125000);
        frame.placeAt(target, Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(surface));
        camera.frameStartPosition(earth, frame, target, tanHalfFovWidth);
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

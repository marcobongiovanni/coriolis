// ============================================================
// Test unitari della geometria: terna ENU, velocità in un sistema
// rotante, angoli.
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import {
    REFERENCE_SYSTEMS,
    bySystem,
    closestCircleAngle,
    closestLineParameter,
    coriolisAcceleration,
    dragVelocity,
    enuRotation,
    normalizeDegrees,
    relativeVelocity,
    tangentialComponent
} from "../src/geometry/referenceFrames.js";
import { OMEGA } from "../src/model/rotationAxis.js";

// Velocità angolare terrestre di prova (asse Z).
const OMEGA_Z = new Cesium.Cartesian3(0, 0, OMEGA);

describe("terna Est-Nord-Su da una verticale", function () {
    const C3 = Cesium.Cartesian3;
    const column = (matrix, i) => Cesium.Matrix3.getColumn(matrix, i, new C3());

    it("con la normale geodetica coincide con la terna ENU di Cesium", function () {
        const point = C3.fromDegrees(100, 30, 1000);
        const normal = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(point);
        const ours = enuRotation(normal);
        const cesium = Cesium.Matrix4.getMatrix3(
            Cesium.Transforms.eastNorthUpToFixedFrame(point), new Cesium.Matrix3()
        );
        [0, 1, 2].forEach((i) => {
            expect(C3.distance(column(ours, i), column(cesium, i))).toBeLessThan(1e-12);
        });
    });

    it("è ortonormale destrorsa con Su uguale alla verticale data", function () {
        const up = C3.normalize(new C3(1, -2, 3), new C3());
        const enu = enuRotation(up);
        const [east, north, z] = [0, 1, 2].map((i) => column(enu, i));
        expect(C3.distance(z, up)).toBeLessThan(1e-15);
        expect(C3.dot(east, north)).toBeCloseTo(0, 15);
        expect(east.z).toBeCloseTo(0, 15); // Est orizzontale
        expect(north.z).toBeGreaterThan(0); // Nord verso il polo Nord
        expect(C3.distance(C3.cross(east, north, new C3()), up)).toBeLessThan(1e-15);
    });

    it("ai poli usa Est = +Y, come Cesium", function () {
        const enu = enuRotation(C3.UNIT_Z);
        expect(C3.distance(column(enu, 0), C3.UNIT_Y)).toBeLessThan(1e-15);
        expect(C3.distance(column(enu, 1), new C3(-1, 0, 0))).toBeLessThan(1e-15);
    });

    it("ai poli con una longitudine usa l'Est del suo meridiano", function () {
        // Limite della terna avvicinandosi al polo Nord lungo il meridiano 90°.
        const nearPole = enuRotation(C3.normalize(C3.fromDegrees(90, 89.9999999), new C3()));
        const enu = enuRotation(C3.UNIT_Z, undefined, 90);
        [0, 1].forEach((i) => {
            expect(C3.distance(column(enu, i), column(nearPole, i))).toBeLessThan(1e-6);
        });
    });
});

describe("componente tangenziale", function () {
    it("toglie la componente lungo la normale e lascia il resto", function () {
        const normal = Cesium.Cartesian3.normalize(new Cesium.Cartesian3(1, 1, 0), new Cesium.Cartesian3());
        const v = new Cesium.Cartesian3(3, 1, 5);
        const t = tangentialComponent(v, normal);
        expect(Cesium.Cartesian3.dot(t, normal)).toBeCloseTo(0, 12);
        expect(Cesium.Cartesian3.distance(t, new Cesium.Cartesian3(1, -1, 5))).toBeLessThan(1e-12);
    });
});

describe("velocità in un sistema rotante", function () {
    it("accelerazione di Coriolis: -2 ω × v_rel, nulla per moto parallelo all'asse", function () {
        // All'equatore (punto sull'asse X) l'Est è +Y e il Nord +Z. Per
        // v_rel verso Est l'accelerazione punta verso l'esterno (+X), di
        // modulo 2ωv; per v_rel verso Nord (parallela a ω) è nulla.
        const east = new Cesium.Cartesian3(0, 100, 0);
        const a = coriolisAcceleration(OMEGA_Z, east);
        expect(a.x).toBeCloseTo(2 * OMEGA * 100, 15);
        expect(a.y).toBeCloseTo(0, 15);
        expect(a.z).toBeCloseTo(0, 15);
        expect(Cesium.Cartesian3.magnitude(coriolisAcceleration(OMEGA_Z, new Cesium.Cartesian3(0, 0, 100)))).toBe(0);
    });

    it("velocità di trascinamento: ω × r, verso Est di modulo ω·ρ", function () {
        const r = new Cesium.Cartesian3(7e6, 0, 2e6);
        const drag = dragVelocity(OMEGA_Z, r);
        expect(drag.x).toBeCloseTo(0, 12);
        expect(drag.y).toBeCloseTo(OMEGA * 7e6, 12);
        expect(drag.z).toBe(0);
    });

    it("bySystem crea un valore per ogni sistema di riferimento", function () {
        expect(bySystem((system) => system.toUpperCase())).toEqual({ eci: "ECI", ecef: "ECEF" });
        expect(REFERENCE_SYSTEMS).toEqual(["eci", "ecef"]);
    });

    it("velocità relativa: v - ω × r", function () {
        const r = new Cesium.Cartesian3(7e6, 1e6, 2e6);
        const v = new Cesium.Cartesian3(100, 200, 300);
        const drag = new Cesium.Cartesian3(-OMEGA * r.y, OMEGA * r.x, 0);
        const expected = Cesium.Cartesian3.subtract(v, drag, new Cesium.Cartesian3());
        expect(Cesium.Cartesian3.distance(relativeVelocity(OMEGA_Z, r, v), expected)).toBeLessThan(1e-12);
    });
});

describe("angoli in [0°, 360°)", function () {
    it.each([
        [0, 0],
        [7.1, 7.1],
        [359, 359],
        [360, 0],
        [-1, 359],
        [725, 5],
        [-370, 350]
    ])("normalizeDegrees(%d) = %d", function (input, expected) {
        expect(normalizeDegrees(input)).toBeCloseTo(expected, 12);
    });

    it("gli angoli già nell'intervallo restano identici", function () {
        expect(normalizeDegrees(7.1)).toBe(7.1);
        expect(Object.is(normalizeDegrees(-360), 0)).toBe(true);
    });
});

describe("punto di una retta più vicino a un'altra", function () {
    const C3 = Cesium.Cartesian3;

    it("dà il parametro lungo la retta del punto più vicino al raggio", function () {
        // Retta: asse Z dall'origine; raggio parallelo a X che passa per z = 5.
        const s = closestLineParameter(new C3(-10, 3, 5), C3.UNIT_X, C3.ZERO, C3.UNIT_Z);
        expect(s).toBeCloseTo(5, 12);
    });

    it("con rette parallele non è definito", function () {
        expect(closestLineParameter(new C3(1, 0, 0), C3.UNIT_Z, C3.ZERO, C3.UNIT_Z)).toBeUndefined();
    });
});

describe("punto di un cerchio più vicino a una retta", function () {
    const C3 = Cesium.Cartesian3;
    // Cerchio unitario nel piano XY, angolo 0 sull'asse X.
    const circle = { center: C3.ZERO, u: C3.UNIT_X, v: C3.UNIT_Y, radius: 1 };
    // Retta parallela a Z che passa per il punto del piano XY a distanza
    // "distance" dal centro, nella direzione di angolo "angle".
    const verticalRay = (angle, distance = 1) => [
        new C3(distance * Math.cos(angle), distance * Math.sin(angle), 5),
        new C3(0, 0, -1)
    ];

    it("trova l'angolo del punto attraversato dalla retta", function () {
        expect(closestCircleAngle(...verticalRay(1), circle)).toBeCloseTo(1, 6);
        expect(closestCircleAngle(...verticalRay(-2.5), circle)).toBeCloseTo(-2.5, 6);
    });

    it("con la retta lontana dal cerchio dà la direzione della retta (nessuna attenuazione)", function () {
        expect(closestCircleAngle(...verticalRay(0.8, 50), circle)).toBeCloseTo(0.8, 6);
    });

    it("parte dall'angolo indicato e varia con continuità oltre un giro", function () {
        expect(closestCircleAngle(...verticalRay(0.1), circle, 6)).toBeCloseTo(2 * Math.PI + 0.1, 6);
    });

    it("tra due minimi resta su quello vicino alla partenza", function () {
        // Retta nel piano XY lungo Y, per x = 0.5: tocca il cerchio in due punti.
        const ray = [new C3(0.5, -5, 0), C3.UNIT_Y];
        expect(closestCircleAngle(...ray, circle, 1)).toBeCloseTo(Math.acos(0.5), 6);
        expect(closestCircleAngle(...ray, circle, -1)).toBeCloseTo(-Math.acos(0.5), 6);
    });
});

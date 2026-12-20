// ============================================================
// Test unitari delle curve delle maniglie (retta e cerchio).
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import { CircleCurve, LineCurve, type Curve, type Ray } from "../src/geometry/curves.ts";

const C3 = Cesium.Cartesian3;

// Terna con origine in (10, 20, 30) e assi X = Y, Y = Z, Z = X.
const POSE = { position: new C3(10, 20, 30), axes: [C3.UNIT_Y, C3.UNIT_Z, C3.UNIT_X] };

// Cerchio di raggio 100 nel piano XY, angoli crescenti da X verso Y.
const circle = new CircleCurve(C3.ZERO, C3.UNIT_X, C3.UNIT_Y, 100);

// Raggio verticale (verso -Z) che passa per (x, y).
const verticalRay = (x: number, y: number): Ray => ({ origin: new C3(x, y, 500), direction: new C3(0, 0, -1) });

// Verifica che i punti "a" e "b" coincidano.
function expectSamePoint(a: Cesium.Cartesian3, b: Cesium.Cartesian3): void {
    expect(C3.distance(a, b)).toBeLessThan(1e-9);
}

describe.each([
    ["retta", new LineCurve(new C3(1, 2, 3), C3.normalize(new C3(1, -2, 2), new C3())), 7],
    ["cerchio", circle, 35]
])("sezione della curva: %s", function (name, curve, parameter) {
    it("tangente e versori formano una terna destrorsa ortonormale", function () {
        const { tangent, a, b } = curve.sectionAt(parameter);
        [tangent, a, b].forEach((v) => expect(C3.magnitude(v)).toBeCloseTo(1, 12));
        expectSamePoint(C3.cross(a, b, new C3()), tangent);
    });

    it("parameterNear ritrova il parametro del punto, anche in un'altra terna", function () {
        expect(curve.parameterNear(curve.sectionAt(parameter).point)).toBeCloseTo(parameter, 9);
        const placed = curve.placedAt(POSE);
        expect(placed.parameterNear(placed.sectionAt(parameter).point)).toBeCloseTo(parameter, 9);
    });
});

describe("disegno di un tratto", function () {
    it("la retta è un solo segmento; il cerchio si richiude dopo un giro intero", function () {
        const line: Curve = new LineCurve(C3.ZERO, C3.UNIT_X);
        expect([line.segmentCount(-1000, 1000), line.isLoop(-1000, 1000)]).toEqual([1, false]);
        expect([circle.segmentCount(0, 360), circle.isLoop(0, 360)]).toEqual([120, true]);
        expect([circle.segmentCount(-90, 90), circle.isLoop(-90, 90)]).toEqual([60, false]);
    });
});

describe("posa e punto più vicino al raggio del mouse", function () {
    it("placedAt esprime la curva nelle coordinate della posa", function () {
        expectSamePoint(circle.placedAt(POSE).sectionAt(0).point, new C3(10, 120, 30));
        expectSamePoint(new LineCurve(C3.ZERO, C3.UNIT_Z).placedAt(POSE).sectionAt(5).point, new C3(15, 20, 30));
    });

    it("retta: distanza dall'origine; non definita se vista di punta", function () {
        const line = new LineCurve(C3.ZERO, C3.UNIT_X);
        expect(line.closestToRay(verticalRay(40, 5))).toBeCloseTo(40, 9);
        expect(line.closestToRay({ origin: C3.ZERO, direction: C3.UNIT_X })).toBeUndefined();
    });

    it("cerchio: da lontano dà la direzione del raggio (nessuna attenuazione)", function () {
        const angle = Cesium.Math.toRadians(45);
        const ray = verticalRay(5000 * Math.cos(angle), 5000 * Math.sin(angle));
        expect(circle.closestToRay(ray, 0)).toBeCloseTo(45, 4);
        expect(circle.closestToRay(verticalRay(Math.cos(angle), -Math.sin(angle)), 0)).toBeCloseTo(-45, 4);
    });

    it("cerchio: tra due minimi resta su quello vicino alla partenza", function () {
        // Retta nel piano del cerchio, per x = 50: lo tocca in due punti.
        const ray = { origin: new C3(50, -500, 0), direction: C3.UNIT_Y };
        expect(circle.closestToRay(ray, 55)).toBeCloseTo(60, 4);
        expect(circle.closestToRay(ray, -55)).toBeCloseTo(-60, 4);
    });

    it("cerchio: angolo continuo dalla partenza; non definito se ridotto a un punto", function () {
        expect(circle.closestToRay(verticalRay(0, 80), 60)).toBeCloseTo(90, 4);
        expect(circle.closestToRay(verticalRay(0, 80), 400)).toBeCloseTo(450, 4);
        const point = new CircleCurve(C3.ZERO, C3.UNIT_X, C3.UNIT_Y, 1e-10);
        expect(point.closestToRay(verticalRay(0, 80), 0)).toBeUndefined();
    });

    it("through: cerchio per un punto, con angoli crescenti verso la tangente", function () {
        const through = CircleCurve.through(new C3(0, 5, 2), new C3(-1, 1, 0), new C3(0, 0, 2));
        expect(through.radius).toBe(5);
        expectSamePoint(through.sectionAt(0).point, new C3(0, 5, 2));
        expectSamePoint(through.sectionAt(90).point, new C3(-5, 0, 2));
    });
});

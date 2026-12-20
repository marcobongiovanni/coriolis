// ============================================================
// Test unitari del vettore locale: regole di validità e
// conversioni tra componenti Est-Nord-Su e modulo/azimuth/elevazione.
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import { LocalVector } from "../src/model/localVector.ts";

// Vettore con le coordinate indicate.
function createVector(magnitude: number, azimuthDeg: number, elevationDeg: number): LocalVector {
    return new LocalVector({ magnitude, azimuthDeg, elevationDeg });
}

describe("regole di validità del vettore controllato", function () {
    it("modulo non negativo, azimuth avvolto, elevazione limitata", function () {
        expect(createVector(-10, -1, 120).coordinates).toEqual({ magnitude: 0, azimuthDeg: 359, elevationDeg: 90 });
    });

    it("una modifica parziale lascia invariate le altre coordinate", function () {
        const vector = createVector(5, 30, 40);
        vector.change({ azimuthDeg: 200 });
        expect(vector.coordinates).toEqual({ magnitude: 5, azimuthDeg: 200, elevationDeg: 40 });
    });

    it("segnala le modifiche dell'utente ma non il ricalcolo dalle componenti", function () {
        let changes = 0;
        const vector = new LocalVector({}, () => {
            changes++;
        });
        vector.change({ magnitude: 1 });
        vector.setComponents(new Cesium.Cartesian3(1, 2, 3));
        expect(changes).toBe(1);
    });
});

describe("conversioni modulo/azimuth/elevazione <-> ENU", function () {
    it.each([
        [1000, 0, 0],
        [1000, 90, 0],
        [1000, 225, 30],
        [500, 359, -45],
        [3600, 10, 89]
    ])("andata e ritorno: modulo %d, az %d°, el %d°", function (magnitude, azimuthDeg, elevationDeg) {
        const vector = new LocalVector();
        vector.setComponents(createVector(magnitude, azimuthDeg, elevationDeg).components);
        expect(vector.magnitude).toBeCloseTo(magnitude, 9);
        expect(vector.azimuthDeg).toBeCloseTo(azimuthDeg, 9);
        expect(vector.elevationDeg).toBeCloseTo(elevationDeg, 9);
    });

    it("azimuth 90° è verso Est, 0° verso Nord", function () {
        const east = createVector(1, 90, 0).components;
        expect(east.x).toBeCloseTo(1, 12);
        expect(east.y).toBeCloseTo(0, 12);
        expect(createVector(1, 0, 0).components.y).toBeCloseTo(1, 12);
    });

    it("con modulo nullo conserva gli angoli precedenti", function () {
        const vector = createVector(5, 123, 12);
        vector.setComponents(new Cesium.Cartesian3(0, 0, 0));
        expect(vector.coordinates).toEqual({ magnitude: 0, azimuthDeg: 123, elevationDeg: 12 });
    });

    it("con vettore verticale conserva l'azimuth precedente", function () {
        const vector = createVector(5, 123, 12);
        vector.setComponents(new Cesium.Cartesian3(0, 0, -2));
        expect(vector.coordinates).toEqual({ magnitude: 2, azimuthDeg: 123, elevationDeg: -90 });
    });
});

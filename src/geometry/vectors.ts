// ============================================================
// vectors.ts — Operazioni sui vettori comuni a modello e vista, non
// fornite da Cesium. Solo funzioni pure, senza stato.
// ============================================================

import * as Cesium from "cesium";

// Posa di una terna: origine e assi X, Y, Z (versori ortogonali).
export interface Pose {
    position: Cesium.Cartesian3;
    axes: Cesium.Cartesian3[];
}

// Vettore applicato in un punto.
export interface PlacedVector {
    position: Cesium.Cartesian3;
    vector: Cesium.Cartesian3;
}

// Punto a distanza "distance" (con segno) da "origin" lungo il versore
// "direction". "result" può coincidere con "direction", non con "origin".
export function pointAlong(
    origin: Cesium.Cartesian3, direction: Cesium.Cartesian3, distance: number, result = new Cesium.Cartesian3()
) {
    Cesium.Cartesian3.multiplyByScalar(direction, distance, result);
    return Cesium.Cartesian3.add(origin, result, result);
}

const scratchAlongNormal = new Cesium.Cartesian3();

// Componente di "vector" perpendicolare al versore "normal", cioè la
// sua proiezione sul piano tangente: vector - (vector · normal) normal.
// "result" può coincidere con "vector".
export function tangentialComponent(vector: Cesium.Cartesian3, normal: Cesium.Cartesian3, result = new Cesium.Cartesian3()) {
    const along = Cesium.Cartesian3.dot(vector, normal);
    return Cesium.Cartesian3.subtract(
        vector, Cesium.Cartesian3.multiplyByScalar(normal, along, scratchAlongNormal), result
    );
}

// Colonne della matrice di rotazione "matrix": assi X, Y, Z (copie).
export function matrixAxes(matrix: Cesium.Matrix3): Cesium.Cartesian3[] {
    return [0, 1, 2].map((i) => Cesium.Matrix3.getColumn(matrix, i, new Cesium.Cartesian3()));
}

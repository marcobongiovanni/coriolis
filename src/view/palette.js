// ============================================================
// palette.js — Colori della scena e della legenda (nomi CSS),
// condivisi da SceneView, PositionHandleView e PanelView.
// ============================================================

import * as Cesium from "cesium";

export const PALETTE = {
    eci: "red",            // Traccia e velocità assolute (ECI)
    ecef: "lime",          // Traccia e velocità relative (ECEF)
    coriolis: "yellow",    // Accelerazione di Coriolis (ECEF)
    rotationAxis: "violet",
    particle: "orange",
    frameAxes: ["red", "lime", "blue"] // Est, Nord, Su
};

// Colore di Cesium dal nome CSS.
export function cesiumColor(cssName) {
    return Cesium.Color.fromCssColorString(cssName);
}

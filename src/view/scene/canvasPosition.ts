// ============================================================
// canvasPosition.ts — Posizione del mouse nel canvas di Cesium.
// ============================================================

import * as Cesium from "cesium";

// Posizione dell'evento del mouse "event" nel canvas "canvas" (pixel
// CSS dall'angolo in alto a sinistra), come la usano i metodi di picking
// di Cesium.
export function canvasPosition(canvas: HTMLCanvasElement, event: MouseEvent): Cesium.Cartesian2 {
    const rect = canvas.getBoundingClientRect();
    return new Cesium.Cartesian2(event.clientX - rect.left, event.clientY - rect.top);
}

// ============================================================
// sphericalHandle.js — Maniglia sferica: modifica un vettore
// controllato trascinandola nella scena (vedi SPHERICAL_CONTROL.md).
//
// Ha la posa della terna di riferimento del vettore, che è rappresentato a
// partire dalla sua origine. Modalità (vedi ControlHandle):
//   "magnitude" trascinamento lungo la retta del vettore;
//   "azimuth"   trascinamento attorno all'asse Z (Su);
//   "elevation" trascinamento nel piano verticale del vettore.
// ============================================================

import { ControlHandle } from "./controlHandle.js";

// Coordinata di ogni modalità, nell'ordine delle figure rossa, verde e blu.
export const SPHERICAL_HANDLE_COORDINATES = {
    magnitude: "magnitude",
    azimuth: "azimuthDeg",
    elevation: "elevationDeg"
};

export class SphericalHandle extends ControlHandle {
    scale; // Scala del vettore: metri nella scena per unità del modulo

    // "vector": vettore controllato (ControlledVector);
    // "frame": sua terna di riferimento (EnuFrame);
    // "size": dimensione della maniglia [m];
    // "scale": scala del vettore.
    constructor(vector, frame, size, scale) {
        super(vector, frame, SPHERICAL_HANDLE_COORDINATES, size);
        this.scale = scale;
    }

    // Lunghezza con cui il vettore è rappresentato nella scena [m].
    get length() {
        return this.target.magnitude * this.scale;
    }

    // Con modulo nullo le figure si riducono all'origine.
    get hasExtent() {
        return this.length > 0;
    }

    // Per il modulo "offset" sono i metri percorsi dall'estremità del
    // vettore, da riportare nell'unità del modulo.
    variation(offset) {
        return this.mode === "magnitude" ? offset / this.scale : offset;
    }
}

// ============================================================
// sphericalHandle.ts — Maniglia sferica: modifica un vettore
// controllato trascinandola nella scena (vedi specs/SPHERICAL_CONTROL.md).
//
// Ha la posa della terna di riferimento del vettore, che è rappresentato a
// partire dalla sua origine. Modalità (vedi ControlHandle):
//   "magnitude" trascinamento lungo la retta del vettore;
//   "azimuth"   trascinamento attorno all'asse Z (Su);
//   "elevation" trascinamento nel piano verticale del vettore.
// ============================================================

import type { EnuFrame } from "../model/enuFrame.ts";
import type { LocalVector, VectorCoordinates } from "../model/localVector.ts";
import { ControlHandle } from "./controlHandle.ts";

// Coordinata di ogni modalità, nell'ordine delle figure rossa, verde e blu.
export const SPHERICAL_HANDLE_COORDINATES = {
    magnitude: "magnitude",
    azimuth: "azimuthDeg",
    elevation: "elevationDeg"
} satisfies Record<string, keyof VectorCoordinates>;

// Modalità della maniglia.
export type SphericalMode = keyof typeof SPHERICAL_HANDLE_COORDINATES;

export class SphericalHandle extends ControlHandle<SphericalMode, LocalVector> {
    scale: number; // Scala del vettore: metri nella scena per unità del modulo

    // "vector": vettore controllato;
    // "frame": sua terna di riferimento;
    // "size": dimensione della maniglia [m];
    // "scale": scala del vettore.
    constructor(vector: LocalVector, frame: EnuFrame, size: number, scale: number) {
        super(vector, frame, SPHERICAL_HANDLE_COORDINATES, size);
        this.scale = scale;
    }

    // Lunghezza con cui il vettore è rappresentato nella scena [m].
    get length(): number {
        return this.target.magnitude * this.scale;
    }

    // Con modulo nullo le figure si riducono all'origine.
    get hasExtent(): boolean {
        return this.length > 0;
    }

    // Per il modulo "offset" sono i metri percorsi dall'estremità del
    // vettore, da riportare nell'unità del modulo.
    variation(offset: number): number {
        return this.mode === "magnitude" ? offset / this.scale : offset;
    }
}

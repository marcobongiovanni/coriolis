// ============================================================
// cartesianHandle.ts — Maniglia cartesiana: modifica un punto
// controllato trascinandola nella scena (vedi specs/CARTESIAN_CONTROL.md).
//
// Ha la posa della terna di riferimento del punto, la cui origine è il
// punto stesso o un punto solidale con esso. Modalità (vedi ControlHandle):
//   "longitude" trascinamento lungo il parallelo, non ai poli;
//   "latitude"  trascinamento lungo il meridiano;
//   "altitude"  trascinamento lungo l'asse Z (Su).
// ============================================================

import type { EnuFrame } from "../model/enuFrame.ts";
import type { GeographicPoint, PointCoordinates } from "../model/geographicPoint.ts";
import { ControlHandle } from "./controlHandle.ts";

// Coordinata di ogni modalità, nell'ordine delle figure rossa, verde e blu
// (assi X, Y, Z).
export const CARTESIAN_HANDLE_COORDINATES = {
    longitude: "longitudeDeg",
    latitude: "latitudeDeg",
    altitude: "altitude"
} satisfies Record<string, keyof PointCoordinates>;

// Modalità della maniglia.
export type CartesianMode = keyof typeof CARTESIAN_HANDLE_COORDINATES;

export class CartesianHandle extends ControlHandle<CartesianMode, GeographicPoint> {
    // "point": punto controllato;
    // "frame": sua terna di riferimento;
    // "size": dimensione della maniglia [m].
    constructor(point: GeographicPoint, frame: EnuFrame, size: number) {
        super(point, frame, CARTESIAN_HANDLE_COORDINATES, size);
    }

    // La longitudine non si modifica ai poli.
    isModeAllowed(mode: CartesianMode | null): boolean {
        return super.isModeAllowed(mode) && !(mode === "longitude" && this.target.atPole);
    }
}

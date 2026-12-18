// ============================================================
// cartesianHandle.js — Maniglia cartesiana: modifica un punto
// controllato trascinandola nella scena (vedi CARTESIAN_CONTROL.md).
//
// Ha la posa della terna di riferimento del punto, la cui origine è il
// punto stesso o un punto solidale con esso. Modalità (vedi ControlHandle):
//   "longitude" trascinamento lungo il parallelo, non ai poli;
//   "latitude"  trascinamento lungo il meridiano;
//   "altitude"  trascinamento lungo l'asse Z (Su).
// ============================================================

import { ControlHandle } from "./controlHandle.js";

// Coordinata di ogni modalità, nell'ordine delle figure rossa, verde e blu
// (assi X, Y, Z).
export const CARTESIAN_HANDLE_COORDINATES = {
    longitude: "longitudeDeg",
    latitude: "latitudeDeg",
    altitude: "altitude"
};

export class CartesianHandle extends ControlHandle {
    // "point": punto controllato (ControlledPoint);
    // "frame": sua terna di riferimento (EnuFrame);
    // "size": dimensione della maniglia [m].
    constructor(point, frame, size) {
        super(point, frame, CARTESIAN_HANDLE_COORDINATES, size);
    }

    // La longitudine non si modifica ai poli.
    isModeAllowed(mode) {
        return super.isModeAllowed(mode) && !(mode === "longitude" && this.target.atPole);
    }
}

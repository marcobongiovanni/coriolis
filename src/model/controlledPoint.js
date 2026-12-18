// ============================================================
// controlledPoint.js — Punto controllato da un controllo cartesiano
// (vedi CARTESIAN_CONTROL.md).
//
// È un punto geografico dato da latitudine e longitudine geodetiche
// WGS84 e quota sopra la superficie terrestre.
// ============================================================

import * as Cesium from "cesium";
import { normalizeDegrees } from "../geometry/referenceFrames.js";
import { ControlledQuantity, limited } from "./controlledQuantity.js";

// Limiti { min, max } delle coordinate. La longitudine non ne ha: il suo
// intervallo è circolare.
export const POINT_LIMITS = Object.freeze({
    latitudeDeg: Object.freeze({ min: -90, max: 90 }), // [°]
    longitudeDeg: Object.freeze({}),
    altitude: Object.freeze({ min: 0 })                // [m]
});

// Vero se "latitudeDeg" è la latitudine di un polo.
function isPoleLatitude(latitudeDeg) {
    return Math.abs(latitudeDeg) === 90;
}

export class ControlledPoint extends ControlledQuantity {
    // "coordinates" e "onChange": vedi ControlledQuantity. La longitudine
    // iniziale vale anche ai poli, dove poi non cambia.
    constructor(coordinates = {}, onChange) {
        const longitudeDeg = Number.isFinite(coordinates.longitudeDeg)
            ? normalizeDegrees(coordinates.longitudeDeg)
            : 0;
        super({ latitudeDeg: 0, longitudeDeg: longitudeDeg, altitude: 0 }, coordinates, onChange);
    }

    // Latitudine limitata a [-90°, +90°], longitudine ricondotta a
    // [0°, 360°), quota non negativa. Ai poli la longitudine non cambia.
    validated({ latitudeDeg, longitudeDeg, altitude }) {
        const latitude = limited(latitudeDeg, POINT_LIMITS.latitudeDeg);
        return {
            latitudeDeg: latitude,
            longitudeDeg: isPoleLatitude(latitude) ? this.longitudeDeg : normalizeDegrees(longitudeDeg),
            altitude: limited(altitude, POINT_LIMITS.altitude)
        };
    }

    // Latitudine [°], in [-90°, +90°].
    get latitudeDeg() {
        return this.coordinates.latitudeDeg;
    }

    // Longitudine [°], in [0°, 360°).
    get longitudeDeg() {
        return this.coordinates.longitudeDeg;
    }

    // Quota [m], non negativa.
    get altitude() {
        return this.coordinates.altitude;
    }

    // Vero se il punto è a uno dei poli: lì la longitudine non si può
    // modificare.
    get atPole() {
        return isPoleLatitude(this.latitudeDeg);
    }

    // Punto dell'ellissoide WGS84 con questa latitudine e longitudine, in
    // ECEF (copia).
    get surfacePointECEF() {
        return Cesium.Cartesian3.fromDegrees(this.longitudeDeg, this.latitudeDeg, 0, Cesium.Ellipsoid.WGS84);
    }
}

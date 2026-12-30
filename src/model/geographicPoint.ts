// ============================================================
// geographicPoint.ts — Punto geografico, dato da latitudine e longitudine
// geodetiche WGS84 e quota sopra la superficie terrestre, con le regole di
// validità delle sue coordinate.
// ============================================================

import * as Cesium from "cesium";
import { normalizeDegrees } from "../geometry/referenceFrames.ts";
import type { EarthModel } from "./earth.ts";
import { ValidatedQuantity, limited, type Limits } from "./validatedQuantity.ts";

// Coordinate di un punto.
export interface PointCoordinates {
    latitudeDeg: number;  // [°]
    longitudeDeg: number; // [°]
    altitude: number;     // [m]
}

// Limiti { min, max } delle coordinate. La longitudine non ne ha: il suo
// intervallo è circolare.
export const POINT_LIMITS = Object.freeze({
    latitudeDeg: Object.freeze({ min: -90, max: 90 }), // [°]
    longitudeDeg: Object.freeze({}),
    altitude: Object.freeze({ min: 0 })                // [m]
}) satisfies Record<keyof PointCoordinates, Limits>;

// Vero se "latitudeDeg" è la latitudine di un polo.
function isPoleLatitude(latitudeDeg: number): boolean {
    return Math.abs(latitudeDeg) === 90;
}

export class GeographicPoint extends ValidatedQuantity<PointCoordinates> {
    // "coordinates" e "onChange": vedi ValidatedQuantity.
    constructor(coordinates: Partial<PointCoordinates> = {}, onChange?: () => void) {
        super({ latitudeDeg: 0, longitudeDeg: 0, altitude: 0 }, coordinates, onChange);
    }

    // Latitudine limitata a [-90°, +90°], longitudine ricondotta a
    // [0°, 360°), quota non negativa. Se il punto è già a un polo e vi resta la
    // longitudine non cambia; quella assegnata insieme alla latitudine di un
    // polo (es. la posizione del PC) vale invece anche lì.
    validated({ latitudeDeg, longitudeDeg, altitude }: PointCoordinates): PointCoordinates {
        const latitude = limited(latitudeDeg, POINT_LIMITS.latitudeDeg);
        return {
            latitudeDeg: latitude,
            longitudeDeg: this.atPole && isPoleLatitude(latitude) ? this.longitudeDeg : normalizeDegrees(longitudeDeg),
            altitude: limited(altitude, POINT_LIMITS.altitude)
        };
    }

    // Latitudine [°], in [-90°, +90°].
    get latitudeDeg(): number {
        return this.coordinates.latitudeDeg;
    }

    // Longitudine [°], in [0°, 360°).
    get longitudeDeg(): number {
        return this.coordinates.longitudeDeg;
    }

    // Quota [m], non negativa.
    get altitude(): number {
        return this.coordinates.altitude;
    }

    // Vero se il punto è a uno dei poli: lì la longitudine non si può
    // modificare.
    get atPole(): boolean {
        return isPoleLatitude(this.latitudeDeg);
    }

    // Punto dell'ellissoide WGS84 con questa latitudine e longitudine, in
    // ECEF (copia).
    get surfacePointECEF(): Cesium.Cartesian3 {
        return Cesium.Cartesian3.fromDegrees(this.longitudeDeg, this.latitudeDeg, 0, Cesium.Ellipsoid.WGS84);
    }

    // Posizione del punto (ECEF) sul modello di Terra "earthModel": alla sua
    // quota, lungo la normale alla superficie del modello sotto latitudine e
    // longitudine. Scritta in "result".
    positionOn(earthModel: EarthModel, result = new Cesium.Cartesian3()): Cesium.Cartesian3 {
        return earthModel.pointAboveSurface(this.surfacePointECEF, this.altitude, result);
    }
}

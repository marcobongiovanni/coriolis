// ============================================================
// controlledVector.js — Vettore controllato da un controllo sferico
// (vedi SPHERICAL_CONTROL.md).
//
// È dato da modulo, azimuth ed elevazione in una terna Est-Nord-Su.
// L'unità del modulo è scelta da chi lo crea.
// ============================================================

import * as Cesium from "cesium";
import { directionEnu, normalizeDegrees } from "../geometry/referenceFrames.js";
import { ControlledQuantity, limited } from "./controlledQuantity.js";

// Componenti più piccole di così non definiscono una direzione.
const MIN_DIRECTION_COMPONENT = 1e-9;

// Limiti { min, max } delle coordinate. L'azimuth non ne ha: il suo
// intervallo è circolare.
export const VECTOR_LIMITS = Object.freeze({
    magnitude: Object.freeze({ min: 0 }),
    azimuthDeg: Object.freeze({}),
    elevationDeg: Object.freeze({ min: -90, max: 90 }) // [°]
});

export class ControlledVector extends ControlledQuantity {
    // "coordinates" e "onChange": vedi ControlledQuantity.
    constructor(coordinates = {}, onChange) {
        super({ magnitude: 0, azimuthDeg: 0, elevationDeg: 0 }, coordinates, onChange);
    }

    // Modulo non negativo, azimuth ricondotto a [0°, 360°), elevazione
    // limitata a [-90°, +90°].
    validated({ magnitude, azimuthDeg, elevationDeg }) {
        return {
            magnitude: limited(magnitude, VECTOR_LIMITS.magnitude),
            azimuthDeg: normalizeDegrees(azimuthDeg),
            elevationDeg: limited(elevationDeg, VECTOR_LIMITS.elevationDeg)
        };
    }

    // Modulo, non negativo.
    get magnitude() {
        return this.coordinates.magnitude;
    }

    // Azimuth [°], in senso orario dal Nord, in [0°, 360°).
    get azimuthDeg() {
        return this.coordinates.azimuthDeg;
    }

    // Elevazione sopra l'orizzonte locale [°], in [-90°, +90°].
    get elevationDeg() {
        return this.coordinates.elevationDeg;
    }

    // Componenti Est, Nord, Su del vettore, nell'unità del modulo.
    get components() {
        const direction = directionEnu(this.azimuthDeg, this.elevationDeg);
        return Cesium.Cartesian3.multiplyByScalar(direction, this.magnitude, direction);
    }

    // Ricalcola le coordinate dalle componenti Est, Nord, Su "local". Non
    // è una modifica dell'utente: non chiama onChange(). Se la direzione
    // è indefinita (vettore nullo o verticale) si conservano gli angoli
    // precedenti.
    setComponents(local) {
        const magnitude = Cesium.Cartesian3.magnitude(local);
        const changes = { magnitude: magnitude };
        if (magnitude >= MIN_DIRECTION_COMPONENT) {
            changes.elevationDeg = Cesium.Math.toDegrees(Cesium.Math.asinClamped(local.z / magnitude));
            if (Math.hypot(local.x, local.y) > MIN_DIRECTION_COMPONENT) {
                changes.azimuthDeg = Cesium.Math.toDegrees(Math.atan2(local.x, local.y));
            }
        }
        this.assign(changes);
    }
}

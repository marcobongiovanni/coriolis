// ============================================================
// cartesianControl.ts — Controllo cartesiano generico: stato e comandi
// dei tre campi del pannello e della maniglia nella scena che modificano
// un punto controllato (vedi specs/CARTESIAN_CONTROL.md).
//
// Parametri di un'istanza, oltre a quelli comuni (vedi HandleControl):
//   punto controllato          -> CartesianHandle
//   unità e passo della quota  -> altitudeUnit, altitudeStep
// ============================================================

import { POINT_LIMITS, type PointCoordinates } from "../model/geographicPoint.ts";
import type { Limits } from "../model/validatedQuantity.ts";
import { CARTESIAN_HANDLE_COORDINATES, type CartesianHandle, type CartesianMode } from "./cartesianHandle.ts";
import { HandleControl, type HandleControlOptions } from "./handleControl.ts";
import type { HandleSlot } from "./handleSlot.ts";

// Unità della quota (es. "km", 1000).
interface AltitudeUnit {
    readonly name: string;
    readonly meters: number;
}

// Parametri di un'istanza.
interface CartesianControlOptions extends HandleControlOptions {
    altitudeUnit: AltitudeUnit;
    altitudeStep: number;
}

export class CartesianControl extends HandleControl<CartesianMode, PointCoordinates> {
    #altitudeUnit: AltitudeUnit;
    #altitudeStep: number;

    // "slot": maniglia attuale, con il suo punto controllato;
    // "options": unità e passo della quota, oltre a quelle di
    // HandleControl.
    constructor(slot: HandleSlot<CartesianHandle>, { altitudeUnit, altitudeStep, ...options }: CartesianControlOptions) {
        super(slot, Object.keys(CARTESIAN_HANDLE_COORDINATES) as CartesianMode[], options);
        this.#altitudeUnit = Object.freeze({ ...altitudeUnit });
        this.#altitudeStep = altitudeStep;
    }

    // Unità della quota.
    get altitudeUnit(): AltitudeUnit {
        return this.#altitudeUnit;
    }

    // Passo della quota, nella sua unità.
    get altitudeStep(): number {
        return this.#altitudeStep;
    }

    // Limiti { min, max } dei campi per modalità della maniglia, nelle
    // loro unità; un estremo che manca non è un limite.
    get limits(): Record<CartesianMode, Limits> {
        return {
            latitude: POINT_LIMITS.latitudeDeg,
            longitude: POINT_LIMITS.longitudeDeg,
            altitude: { min: POINT_LIMITS.altitude.min / this.altitudeUnit.meters }
        };
    }

    // Senza maniglia i valori sono undefined.

    // Latitudine del punto controllato [°], in [-90°, +90°].
    get latitudeDeg(): number | undefined {
        return this.coordinates.latitudeDeg;
    }

    // Longitudine del punto controllato [°], in [0°, 360°).
    get longitudeDeg(): number | undefined {
        return this.coordinates.longitudeDeg;
    }

    // Quota del punto controllato, nella sua unità.
    get altitude(): number | undefined {
        const { altitude } = this.coordinates;
        return altitude === undefined ? undefined : altitude / this.altitudeUnit.meters;
    }

    setLatitude(deg: number): void {
        this.change({ latitudeDeg: deg });
    }

    setLongitude(deg: number): void {
        this.change({ longitudeDeg: deg });
    }

    setAltitude(altitude: number): void {
        this.change({ altitude: altitude * this.altitudeUnit.meters });
    }
}

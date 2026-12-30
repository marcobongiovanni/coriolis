// ============================================================
// sphericalControl.ts — Controllo sferico generico: stato e comandi dei
// tre campi del pannello e della maniglia nella scena che modificano un
// vettore controllato (vedi specs/SPHERICAL_CONTROL.md).
//
// Parametri di un'istanza, oltre a quelli comuni (vedi HandleControl):
//   vettore controllato e scala del vettore -> SphericalHandle
//   unità e passo del modulo   -> magnitudeUnit, magnitudeStep
// ============================================================

import { VECTOR_LIMITS, type VectorCoordinates } from "../model/localVector.ts";
import type { Limits } from "../model/validatedQuantity.ts";
import { HandleControl, type HandleControlOptions } from "./handleControl.ts";
import type { HandleSlot } from "./handleSlot.ts";
import { SPHERICAL_HANDLE_COORDINATES, type SphericalHandle, type SphericalMode } from "./sphericalHandle.ts";

// Unità del modulo (es. "km/h").
interface MagnitudeUnit {
    readonly name: string;
}

// Parametri di un'istanza.
interface SphericalControlOptions extends HandleControlOptions {
    magnitudeUnit: MagnitudeUnit;
    magnitudeStep: number;
}

export class SphericalControl extends HandleControl<SphericalMode, VectorCoordinates> {
    #slot: HandleSlot<SphericalHandle>;
    #magnitudeUnit: MagnitudeUnit;
    #magnitudeStep: number;

    // "slot": maniglia attuale, con il suo vettore controllato;
    // "options": unità e passo del modulo, oltre a quelle di
    // HandleControl.
    constructor(slot: HandleSlot<SphericalHandle>, { magnitudeUnit, magnitudeStep, ...options }: SphericalControlOptions) {
        super(slot, Object.keys(SPHERICAL_HANDLE_COORDINATES) as SphericalMode[], options);
        this.#slot = slot;
        this.#magnitudeUnit = Object.freeze({ ...magnitudeUnit });
        this.#magnitudeStep = magnitudeStep;
    }

    // Unità del modulo.
    get magnitudeUnit(): MagnitudeUnit {
        return this.#magnitudeUnit;
    }

    // Passo del modulo, nella sua unità.
    get magnitudeStep(): number {
        return this.#magnitudeStep;
    }

    // Limiti { min, max } dei campi per modalità della maniglia, nelle
    // loro unità; un estremo che manca non è un limite.
    get limits(): Record<SphericalMode, Limits> {
        return {
            magnitude: VECTOR_LIMITS.magnitude,
            azimuth: VECTOR_LIMITS.azimuthDeg,
            elevation: VECTOR_LIMITS.elevationDeg
        };
    }

    // Senza maniglia i valori sono undefined.

    // Modulo del vettore controllato, nella sua unità.
    get magnitude(): number | undefined {
        return this.coordinates.magnitude;
    }

    // Azimuth del vettore controllato [°], in [0°, 360°).
    get azimuthDeg(): number | undefined {
        return this.coordinates.azimuthDeg;
    }

    // Elevazione del vettore controllato [°], in [-90°, +90°].
    get elevationDeg(): number | undefined {
        return this.coordinates.elevationDeg;
    }

    // Distanza dell'estremità del vettore dall'origine della terna di
    // riferimento, nella scena [m].
    get length(): number | undefined {
        return this.#slot.current?.length;
    }

    // Modifica il modulo, nella sua unità.
    setMagnitude(magnitude: number): void {
        this.change({ magnitude: magnitude });
    }

    // Modifica l'azimuth [°].
    setAzimuth(deg: number): void {
        this.change({ azimuthDeg: deg });
    }

    // Modifica l'elevazione [°].
    setElevation(deg: number): void {
        this.change({ elevationDeg: deg });
    }
}

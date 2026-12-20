// ============================================================
// sphericalControl.js — Controllo sferico generico: stato e comandi dei
// tre campi del pannello e della maniglia nella scena che modificano un
// vettore controllato (vedi SPHERICAL_CONTROL.md).
//
// Parametri di un'istanza, oltre a quelli comuni (vedi HandleControl):
//   vettore controllato e scala del vettore -> SphericalHandle
//   unità e passo del modulo   -> magnitudeUnit, magnitudeStep
// ============================================================

import { VECTOR_LIMITS } from "../model/localVector.js";
import { SPHERICAL_HANDLE_COORDINATES } from "./sphericalHandle.js";
import { HandleControl } from "./handleControl.js";

export class SphericalControl extends HandleControl {
    #slot;
    #magnitudeUnit;
    #magnitudeStep;

    // "slot": maniglia attuale, con il suo vettore controllato (HandleSlot
    // di SphericalHandle);
    // "options": unità e passo del modulo, oltre a quelle di
    // HandleControl.
    constructor(slot, { magnitudeUnit, magnitudeStep, ...options }) {
        super(slot, Object.keys(SPHERICAL_HANDLE_COORDINATES), options);
        this.#slot = slot;
        this.#magnitudeUnit = Object.freeze({ ...magnitudeUnit });
        this.#magnitudeStep = magnitudeStep;
    }

    // Unità del modulo: { name } (es. "km/h").
    get magnitudeUnit() {
        return this.#magnitudeUnit;
    }

    // Passo del modulo, nella sua unità.
    get magnitudeStep() {
        return this.#magnitudeStep;
    }

    // Limiti { min, max } dei campi per modalità della maniglia, nelle
    // loro unità; un estremo che manca non è un limite.
    get limits() {
        return {
            magnitude: VECTOR_LIMITS.magnitude,
            azimuth: VECTOR_LIMITS.azimuthDeg,
            elevation: VECTOR_LIMITS.elevationDeg
        };
    }

    // Senza maniglia i valori sono undefined.

    // Modulo del vettore controllato, nella sua unità.
    get magnitude() {
        return this.coordinates.magnitude;
    }

    // Azimuth del vettore controllato [°], in [0°, 360°).
    get azimuthDeg() {
        return this.coordinates.azimuthDeg;
    }

    // Elevazione del vettore controllato [°], in [-90°, +90°].
    get elevationDeg() {
        return this.coordinates.elevationDeg;
    }

    // Distanza dell'estremità del vettore dall'origine della terna di
    // riferimento, nella scena [m].
    get length() {
        return this.#slot.current?.length;
    }

    setMagnitude(magnitude) {
        this.change({ magnitude: magnitude });
    }

    setAzimuth(deg) {
        this.change({ azimuthDeg: deg });
    }

    setElevation(deg) {
        this.change({ elevationDeg: deg });
    }
}

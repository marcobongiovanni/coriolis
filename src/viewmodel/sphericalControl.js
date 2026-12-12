// ============================================================
// sphericalControl.js — Controllo sferico generico: stato e comandi dei
// tre campi del pannello e della maniglia nella scena che modificano un
// vettore controllato (vedi SPHERICAL_CONTROL.md).
//
// Parametri di un'istanza, oltre a quelli comuni (vedi HandleControl):
//   vettore controllato e scala del vettore -> SphericalHandle (modello)
//   unità e passo del modulo   -> magnitudeUnit, magnitudeStep
// ============================================================

import { SPHERICAL_HANDLE_COORDINATES } from "../model/sphericalHandle.js";
import { HandleControl } from "./handleControl.js";

export class SphericalControl extends HandleControl {
    magnitudeUnit; // Unità del modulo: { name } (es. "km/h")
    magnitudeStep; // Passo del modulo, in quella unità

    // "handle": maniglia con il suo vettore controllato (SphericalHandle)
    // o null (vedi HandleControl.setHandle);
    // "options": unità e passo del modulo, oltre a quelle di
    // HandleControl.
    constructor(handle, { magnitudeUnit, magnitudeStep, ...options }) {
        super(handle, Object.keys(SPHERICAL_HANDLE_COORDINATES), options);
        this.magnitudeUnit = magnitudeUnit;
        this.magnitudeStep = magnitudeStep;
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
        return this.handle?.length;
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

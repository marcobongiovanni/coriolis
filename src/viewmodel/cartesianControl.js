// ============================================================
// cartesianControl.js — Controllo cartesiano generico: stato e comandi
// dei tre campi del pannello e della maniglia nella scena che modificano
// un punto controllato (vedi CARTESIAN_CONTROL.md).
//
// Parametri di un'istanza, oltre a quelli comuni (vedi HandleControl):
//   punto controllato          -> CartesianHandle (modello)
//   unità e passo della quota  -> altitudeUnit, altitudeStep
// ============================================================

import { CARTESIAN_HANDLE_COORDINATES } from "../model/cartesianHandle.js";
import { HandleControl } from "./handleControl.js";

export class CartesianControl extends HandleControl {
    altitudeUnit; // Unità della quota: { name, meters } (es. "km", 1000)
    altitudeStep; // Passo della quota, in quella unità

    // "handle": maniglia con il suo punto controllato (CartesianHandle) o
    // null (vedi HandleControl.setHandle);
    // "options": unità e passo della quota, oltre a quelle di
    // HandleControl.
    constructor(handle, { altitudeUnit, altitudeStep, ...options }) {
        super(handle, Object.keys(CARTESIAN_HANDLE_COORDINATES), options);
        this.altitudeUnit = altitudeUnit;
        this.altitudeStep = altitudeStep;
    }

    // Senza maniglia i valori sono undefined.

    // Latitudine del punto controllato [°], in [-90°, +90°].
    get latitudeDeg() {
        return this.coordinates.latitudeDeg;
    }

    // Longitudine del punto controllato [°], in [0°, 360°).
    get longitudeDeg() {
        return this.coordinates.longitudeDeg;
    }

    // Quota del punto controllato, nella sua unità.
    get altitude() {
        const { altitude } = this.coordinates;
        return altitude === undefined ? undefined : altitude / this.altitudeUnit.meters;
    }

    setLatitude(deg) {
        this.change({ latitudeDeg: deg });
    }

    setLongitude(deg) {
        this.change({ longitudeDeg: deg });
    }

    setAltitude(altitude) {
        this.change({ altitude: altitude * this.altitudeUnit.meters });
    }
}

// ============================================================
// Test unitari del controllo sferico generico: vettore controllato,
// maniglia e SphericalControl, senza particella né simulazione.
// ============================================================

import { describe, it, expect, beforeEach } from "vitest";
import { LocalVector } from "../src/model/localVector.ts";
import { EnuFrame } from "../src/model/enuFrame.ts";
import { HandleSlot } from "../src/viewmodel/handleSlot.ts";
import { SphericalControl } from "../src/viewmodel/sphericalControl.ts";
import { SphericalHandle, type SphericalMode } from "../src/viewmodel/sphericalHandle.ts";
import { createControlContext, type ControlContext } from "./helpers.ts";

const MAGNITUDE_UNIT = { name: "N" };
const SCALE = 20; // Metri nella scena per unità del modulo

let context: ControlContext;
let vector: LocalVector;
let slot: HandleSlot<SphericalHandle>;
let control: SphericalControl;

// Istanza del controllo su un vettore qualsiasi.
beforeEach(function () {
    context = createControlContext();
    vector = new LocalVector({ magnitude: 10, azimuthDeg: 350, elevationDeg: 80 });
    slot = new HandleSlot(new SphericalHandle(vector, new EnuFrame(), 500, SCALE));
    control = new SphericalControl(slot, {
        magnitudeUnit: MAGNITUDE_UNIT, magnitudeStep: 5, ...context.options
    });
});

// Trascina la maniglia di "offset" nella modalità "mode".
function dragBy(mode: SphericalMode, offset: number): void {
    control.setHandleMode(mode);
    control.beginDrag();
    control.drag(offset);
    control.endDrag();
}

describe("controllo sferico generico", function () {
    it("legge e modifica le coordinate del suo vettore, applicando l'effetto della modifica", function () {
        expect([control.magnitude, control.azimuthDeg, control.elevationDeg]).toEqual([10, 350, 80]);
        control.setMagnitude(-3);
        control.setAzimuth(365);
        control.setElevation(-100);
        expect(vector.coordinates).toEqual({ magnitude: 0, azimuthDeg: 5, elevationDeg: -90 });
        expect(context.edits).toBe(3);
    });

    it("usa unità, passo, scala e dimensione dell'istanza", function () {
        expect([control.magnitudeUnit, control.magnitudeStep, control.handleSize]).toEqual([MAGNITUDE_UNIT, 5, 500]);
        expect(control.length).toBe(200);
    });

    it("segue la maniglia attuale, che il controllo non espone né permette di cambiare", function () {
        control.setHandleMode("azimuth");
        slot.connect(new SphericalHandle(new LocalVector({ magnitude: 3 }), new EnuFrame(), 500, SCALE));
        expect([control.magnitude, control.length, control.handleMode]).toEqual([3, 60, "azimuth"]);
        slot.connect(null);
        expect([control.length, control.handleMode]).toEqual([undefined, null]);
        expect(["handle", "slot", "setHandle"].filter((name) => name in control)).toEqual([]);
    });

    it("le modalità hanno l'ordine delle figure rossa, verde e blu", function () {
        expect(control.handleModes).toEqual(["magnitude", "azimuth", "elevation"]);
    });

    it("segue la condizione di attivazione dell'istanza", function () {
        context.active = false;
        expect(control.active).toBe(false);
        expect(control.setHandleMode("azimuth")).toBe(false);
        expect(control.beginDrag()).toBe(false);
    });

    it("con modulo 0 la maniglia non si vede, ma la modalità resta e gli angoli si modificano", function () {
        control.setHandleMode("azimuth");
        expect(control.handleVisible).toBe(true);
        control.setMagnitude(0);
        expect(control.handleVisible).toBe(false);
        expect(control.beginDrag()).toBe(false);
        control.setAzimuth(20);
        expect(control.azimuthDeg).toBe(20);
        control.setMagnitude(1);
        expect(control.handleVisible).toBe(true);
    });

    it("modulo: la variazione è la distanza percorsa divisa per la scala", function () {
        dragBy("magnitude", 100);
        expect(vector.coordinates).toEqual({ magnitude: 15, azimuthDeg: 350, elevationDeg: 80 });
    });

    it("il modulo può arrivare a 0 e risalire nello stesso trascinamento", function () {
        control.setHandleMode("magnitude");
        control.beginDrag();
        control.drag(-1000);
        expect(control.magnitude).toBe(0);
        control.drag(20);
        expect(control.magnitude).toBe(11);
    });

    it("azimuth: superato un estremo riparte dall'altro", function () {
        dragBy("azimuth", 380);
        expect(vector.coordinates).toEqual({ magnitude: 10, azimuthDeg: 10, elevationDeg: 80 });
    });

    it("elevazione: non supera la verticale", function () {
        dragBy("elevation", 30);
        expect(vector.coordinates).toEqual({ magnitude: 10, azimuthDeg: 350, elevationDeg: 90 });
    });
});

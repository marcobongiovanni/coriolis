// ============================================================
// Test unitari del controllo cartesiano generico: punto controllato,
// maniglia e CartesianControl, senza particella né simulazione.
// ============================================================

import { describe, it, expect, beforeEach } from "vitest";
import { GeographicPoint } from "../src/model/geographicPoint.ts";
import { EnuFrame } from "../src/model/enuFrame.ts";
import { CartesianControl } from "../src/viewmodel/cartesianControl.ts";
import { CartesianHandle } from "../src/viewmodel/cartesianHandle.ts";
import { HandleSlot } from "../src/viewmodel/handleSlot.ts";
import { createControlContext, type ControlContext } from "./helpers.ts";

const ALTITUDE_UNIT = { name: "km", meters: 1000 };

let context: ControlContext;
let point: GeographicPoint;
let control: CartesianControl;

// Istanza del controllo sul punto "target".
function createControl(target: GeographicPoint): CartesianControl {
    return new CartesianControl(new HandleSlot(new CartesianHandle(target, new EnuFrame(), 500)), {
        altitudeUnit: ALTITUDE_UNIT, altitudeStep: 5, ...context.options
    });
}

beforeEach(function () {
    context = createControlContext();
    point = new GeographicPoint({ latitudeDeg: 20, longitudeDeg: 350, altitude: 1000 });
    control = createControl(point);
});

describe("controllo cartesiano generico", function () {
    it("legge e modifica le coordinate del suo punto, applicando l'effetto della modifica", function () {
        expect([control.latitudeDeg, control.longitudeDeg, control.altitude]).toEqual([20, 350, 1]);
        control.setLatitude(100);
        control.setLongitude(365);
        control.setAltitude(-3);
        expect(point.coordinates).toEqual({ latitudeDeg: 90, longitudeDeg: 350, altitude: 0 });
        expect(context.edits).toBe(3);
    });

    it("ignora i valori che non sono numeri finiti", function () {
        point.change({ latitudeDeg: NaN, longitudeDeg: Infinity, altitude: 2000 });
        expect(point.coordinates).toEqual({ latitudeDeg: 20, longitudeDeg: 350, altitude: 2000 });
        expect(new GeographicPoint({ latitudeDeg: 10, longitudeDeg: NaN }).coordinates)
            .toEqual({ latitudeDeg: 10, longitudeDeg: 0, altitude: 0 });
    });

    it("usa unità, passo e dimensione dell'istanza", function () {
        expect([control.altitudeUnit, control.altitudeStep, control.handleSize]).toEqual([ALTITUDE_UNIT, 5, 500]);
    });

    it("dà i limiti dei campi nelle loro unità", function () {
        expect(control.limits).toEqual({ latitude: { min: -90, max: 90 }, longitude: {}, altitude: { min: 0 } });
    });

    it("le modalità hanno l'ordine delle figure rossa, verde e blu", function () {
        expect(control.handleModes).toEqual(["longitude", "latitude", "altitude"]);
    });

    it("ai poli il campo e la modalità della longitudine non sono attivi", function () {
        control.setLatitude(90);
        expect(control.isFieldActive("longitude")).toBe(false);
        expect(control.isFieldActive("latitude")).toBe(true);
        expect(control.setHandleMode("longitude")).toBe(false);
    });

    it("segue la condizione di attivazione dell'istanza", function () {
        context.active = false;
        expect(control.active).toBe(false);
        expect(control.isFieldActive("longitude")).toBe(false);
        expect(control.setHandleMode("latitude")).toBe(false);
        expect(control.beginDrag()).toBe(false);
        expect(context.notifications).toBe(0);
    });

    it("una modalità inesistente è ignorata", function () {
        // @ts-expect-error La modalità è rifiutata anche dal controllo dei tipi.
        expect(control.setHandleMode("azimuth")).toBe(false);
        expect(control.handleMode).toBeNull();
    });

    it("il trascinamento sposta solo la coordinata della modalità attiva", function () {
        control.setHandleMode("longitude");
        expect(control.beginDrag()).toBe(true);
        control.drag(20);
        expect(point.coordinates).toEqual({ latitudeDeg: 20, longitudeDeg: 10, altitude: 1000 });
    });

    it("un cambio di modalità conclude il trascinamento", function () {
        control.setHandleMode("latitude");
        control.beginDrag();
        control.setHandleMode("altitude");
        control.drag(5);
        expect(context.edits).toBe(0);
        expect(point.coordinates).toEqual({ latitudeDeg: 20, longitudeDeg: 350, altitude: 1000 });
    });

    it("due istanze sono indipendenti", function () {
        const other = new GeographicPoint({ latitudeDeg: -10 });
        createControl(other).setLatitude(-30);
        expect(other.latitudeDeg).toBe(-30);
        expect(point.latitudeDeg).toBe(20);
    });
});

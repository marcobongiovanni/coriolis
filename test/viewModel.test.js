// ============================================================
// Test unitari del ViewModel (Vitest, in Node).
//
// Il ViewModel non dipende dall'interfaccia: si prova senza browser,
// con implementazioni finte di SimulationClock e GeolocationService.
// ============================================================

import { describe, it, expect, beforeEach } from "vitest";
import * as Cesium from "cesium";
import { Simulation } from "../src/model/simulation.js";
import { GeolocationService, SimulationClock } from "../src/services/interfaces.js";
import {
    PICK_REQUIRES_RESET_MESSAGE,
    SimulationViewModel
} from "../src/viewmodel/simulationViewModel.js";
import { eciToEcef } from "./helpers.js";

// --------------------------------------------------
// Implementazioni finte delle interfacce
// --------------------------------------------------

class FakeClock extends SimulationClock {
    running = false;
    atStart = true;

    reset() {
        this.atStart = true;
    }

    isAtStart() {
        return this.atStart;
    }
}

class FakeGeolocation extends GeolocationService {
    constructor(position) {
        super();
        this.position = position;
    }

    getCurrentPosition() {
        return Promise.resolve(this.position);
    }
}

// --------------------------------------------------
// Strumenti
// --------------------------------------------------

let clock;
let simulation;
let vm;
let events;

function createViewModel(position) {
    clock = new FakeClock();
    simulation = new Simulation();
    vm = new SimulationViewModel(simulation, clock, new FakeGeolocation(position));
    events = [];
    ["change", "error", "startPositionLocated"].forEach((name) => {
        vm.on(name, (arg) => events.push(arg === undefined ? name : [name, arg]));
    });
}

// Simulazione avviata e poi messa in pausa dopo qualche istante.
function runAndPause() {
    vm.togglePlay();
    clock.atStart = false;
    vm.frameAt(100);
    vm.togglePlay();
}

beforeEach(function () {
    createViewModel(undefined);
});

// --------------------------------------------------
// Test
// --------------------------------------------------

describe("dipendenze", function () {
    it("accetta solo implementazioni delle interfacce", function () {
        const geolocation = new FakeGeolocation();
        expect(() => new SimulationViewModel(new Simulation(), {}, geolocation)).toThrow(TypeError);
        expect(() => new SimulationViewModel(new Simulation(), new FakeClock(), {})).toThrow(TypeError);
    });

    it("le interfacce non implementate segnalano l'errore", function () {
        expect(() => new SimulationClock().reset()).toThrow(/non implementato/);
        expect(() => new GeolocationService().getCurrentPosition()).toThrow(/non implementato/);
    });
});

describe("avvio e arresto", function () {
    it("play/pausa comanda l'orologio e blocca le modifiche", function () {
        vm.togglePlay();
        expect(clock.running).toBe(true);
        expect(vm.editable).toBe(false);

        vm.setLatitude(10);
        vm.setSphericalEarth(false);
        expect(vm.latitudeDeg).toBe(45);
        expect(vm.sphericalEarth).toBe(true);

        vm.togglePlay();
        expect(vm.editable).toBe(true);
    });

    it("stop riporta a t = 0 e azzera il tempo dell'orologio", function () {
        runAndPause();
        events.length = 0;
        vm.stop();
        expect(clock.atStart).toBe(true);
        expect(simulation.time).toBe(0);
        expect(vm.frame.seconds).toBe(0);
        expect(vm.trajectory("eci").points).toHaveLength(1);
        expect(events).toEqual(["error", "change"]);
    });

    it("stop è ignorato durante la simulazione", function () {
        vm.togglePlay();
        clock.atStart = false;
        vm.stop();
        expect(clock.atStart).toBe(false);
    });
});

describe("condizioni iniziali", function () {
    it("ogni modifica fa ripartire la simulazione", function () {
        runAndPause();
        events.length = 0;
        vm.setSphericalEarth(false);
        expect(vm.sphericalEarth).toBe(false);
        expect(clock.atStart).toBe(true);
        expect(vm.frame.seconds).toBe(0);
        expect(events).toEqual(["change"]);
    });

    it("la quota cambia la posizione di partenza", function () {
        vm.setAltitudeKm(225);
        expect(vm.altitudeKm).toBe(225);
        expect(vm.frame.status.altitudeKm).toBeCloseTo(225, 6);
    });

    it("in pausa posizione di partenza e velocità iniziale non si modificano", function () {
        runAndPause();
        const azimuthBefore = vm.velocity("eci").azimuthDeg;
        expect(vm.editable).toBe(true);
        expect(vm.editableAtStart).toBe(false);
        vm.setLatitude(10);
        vm.setLongitude(10);
        vm.setAltitudeKm(100);
        vm.setVelocity("ecef", "speedKmh", 1000);
        vm.setVelocity("eci", "azimuthDeg", 30);
        expect([vm.latitudeDeg, vm.longitudeDeg, vm.altitudeKm]).toEqual([45, 7.1, 0]);
        expect(vm.velocity("ecef").speedKmh).toBe(0);
        expect(vm.velocity("eci").azimuthDeg).toBe(azimuthBefore);
        expect(clock.atStart).toBe(false);
    });

    it("a t = 0 la velocità iniziale si modifica", function () {
        vm.setVelocity("ecef", "speedKmh", 1000);
        expect(vm.velocity("ecef").speedKmh).toBe(1000);
    });

    it("ai poli la longitudine non si modifica", function () {
        vm.setLatitude(90);
        expect(vm.longitudeEditable).toBe(false);
        vm.setLongitude(100);
        expect(vm.longitudeDeg).toBe(7.1);
        vm.setLatitude(80);
        expect(vm.longitudeEditable).toBe(true);
    });

    it("la longitudine viene avvolta e la latitudine limitata", function () {
        vm.setLongitude(-1);
        expect(vm.longitudeDeg).toBe(359);
        vm.setLatitude(120);
        expect(vm.latitudeDeg).toBe(90);
    });

    it("lo stato riporta il modulo della componente orizzontale di Coriolis: 2ω·v·sin φ", function () {
        // Particella lanciata verso Est (velocità relativa orizzontale) su
        // Terra sferica: la normale è radiale e φ è la latitudine
        // geocentrica del baricentro.
        vm.setVelocity("ecef", "azimuthDeg", 90);
        vm.setVelocity("ecef", "speedKmh", 3600);
        const position = simulation.particle.state.position;
        const sinLatitude = position.z / Cesium.Cartesian3.magnitude(position);
        expect(vm.frame.status.coriolisMs2).toBeCloseTo(2 * 7.292115e-5 * 1000 * sinLatitude, 9);
        expect(vm.visibility.coriolis.ecef).toBe(true);
    });

    it("la terna modificata determina l'altra", function () {
        vm.setVelocity("ecef", "speedKmh", 1000);
        expect(vm.velocity("ecef").speedKmh).toBe(1000);
        expect(vm.velocity("eci").speedKmh).not.toBeCloseTo(1000, 0);
        expect(vm.frame.status.speedEcefKmh).toBeCloseTo(1000, 6);
    });
});

describe("scelta della posizione di partenza sul globo", function () {
    it("richiede il Reset se il tempo è avanzato", function () {
        runAndPause();
        events.length = 0;
        vm.togglePickMode();
        expect(vm.pickMode).toBe(false);
        expect(events).toEqual([["error", PICK_REQUIRES_RESET_MESSAGE]]);
    });

    it("il punto scelto dà latitudine e longitudine di partenza e chiude la selezione", function () {
        vm.togglePickMode();
        expect(vm.pickMode).toBe(true);
        expect(vm.pickStartPosition(10, -20)).toBe(true);
        expect(vm.pickMode).toBe(false);
        expect(vm.latitudeDeg).toBeCloseTo(10, 12);
        expect(vm.longitudeDeg).toBeCloseTo(340, 12);
    });

    it("fuori dalla modalità selezione il punto è ignorato", function () {
        expect(vm.pickStartPosition(10, 20)).toBe(false);
        expect(vm.latitudeDeg).toBe(45);
    });

    it("l'avvio della simulazione chiude la selezione", function () {
        vm.togglePickMode();
        vm.togglePlay();
        expect(vm.pickMode).toBe(false);
    });
});

describe("maniglia di posizione", function () {
    it("la modalità la rende visibile; la perdita del focus la nasconde", function () {
        expect(vm.positionHandleVisible).toBe(false);
        expect(vm.setPositionHandleMode("latitude")).toBe(true);
        expect(vm.positionHandleVisible).toBe(true);
        expect(events).toEqual(["change"]);
        vm.setPositionHandleMode(null);
        expect(vm.positionHandleVisible).toBe(false);
    });

    it("le modalità hanno l'ordine degli assi X, Y, Z", function () {
        expect(vm.positionHandleModes).toEqual(["longitude", "latitude", "altitude"]);
    });

    it("in pausa e durante la simulazione non si attiva ed è invisibile", function () {
        vm.setPositionHandleMode("altitude");
        vm.togglePlay();
        expect(vm.positionHandleMode).toBeNull();
        expect(vm.setPositionHandleMode("altitude")).toBe(false);
        clock.atStart = false;
        vm.togglePlay();
        expect(vm.setPositionHandleMode("altitude")).toBe(false);
        expect(vm.positionHandleVisible).toBe(false);
    });

    it("ai poli la modalità longitudine non si attiva", function () {
        vm.setLatitude(-90);
        expect(vm.setPositionHandleMode("longitude")).toBe(false);
        expect(vm.setPositionHandleMode("latitude")).toBe(true);
    });

    it("il trascinamento somma lo spostamento alla posizione iniziale del trascinamento", function () {
        expect(vm.beginPositionHandleDrag()).toBe(false); // Senza modalità
        vm.setPositionHandleMode("latitude");
        expect(vm.beginPositionHandleDrag()).toBe(true);
        vm.dragPositionHandle(5);
        expect(vm.latitudeDeg).toBe(50);
        vm.dragPositionHandle(-10);
        expect(vm.latitudeDeg).toBe(35);
        vm.dragPositionHandle(60);
        expect(vm.latitudeDeg).toBe(90); // Limitata come dal controllo
        vm.endPositionHandleDrag();
        vm.dragPositionHandle(1);
        expect(vm.latitudeDeg).toBe(90); // Trascinamento concluso

        vm.setLatitude(45);
        vm.setPositionHandleMode("longitude");
        vm.beginPositionHandleDrag();
        vm.dragPositionHandle(-10);
        expect(vm.longitudeDeg).toBeCloseTo(357.1, 9); // Avvolta

        vm.setPositionHandleMode("altitude");
        vm.beginPositionHandleDrag();
        vm.dragPositionHandle(120);
        expect(vm.altitudeKm).toBe(120);
        expect(clock.atStart).toBe(true);
        expect(vm.frame.status.altitudeKm).toBeCloseTo(120, 6);
    });

    it("lo stato a un istante contiene la posa della maniglia, uguale alla terna locale relativa", function () {
        const { positionHandle, referenceFrames } = vm.frameAt(0);
        expect(Cesium.Cartesian3.distance(positionHandle.position, referenceFrames.ecef.position)).toBeLessThan(1e-6);
        positionHandle.axes.forEach((axis, i) => {
            expect(Cesium.Cartesian3.distance(axis, referenceFrames.ecef.axes[i])).toBeLessThan(1e-12);
        });
    });
});

describe("visualizzazione", function () {
    it("telecamera e visibilità cambiano anche durante la simulazione", function () {
        vm.togglePlay();
        events.length = 0;
        vm.setCameraMode("ecef");
        vm.setVisibility("track", "eci", false);
        expect(vm.cameraMode).toBe("ecef");
        expect(vm.visibility.track.eci).toBe(false);
        expect(events).toEqual(["change", "change"]);
    });
});

describe("telecamere", function () {
    const TAN_HALF_FOV = Math.tan(Cesium.Math.toRadians(30));

    // Distanza tra le posizioni delle pose di due telecamere.
    function poseDistance(a, b) {
        return Cesium.Cartesian3.distance(a.position, b.position);
    }

    it("all'inizio entrambe inquadrano la posizione di partenza", function () {
        vm.frameStartPosition(TAN_HALF_FOV);
        const eci = vm.cameraPose(0);
        vm.setCameraMode("ecef");
        expect(poseDistance(vm.cameraPose(0), eci)).toBeLessThan(1e-6);
    });

    it("ognuna conserva la propria posa: spostarne una non cambia l'altra", function () {
        vm.frameStartPosition(TAN_HALF_FOV);
        const initial = vm.cameraPose(0);
        const moved = { ...initial, position: Cesium.Cartesian3.multiplyByScalar(initial.position, 1.5, new Cesium.Cartesian3()) };
        vm.moveCamera("ecef", moved, 0);

        expect(poseDistance(vm.cameraPose(0), initial)).toBeLessThan(1e-6); // attiva: ECI
        vm.setCameraMode("ecef");
        expect(poseDistance(vm.cameraPose(0), moved)).toBeLessThan(1e-6);
    });

    it("l'inquadratura automatica non tocca una telecamera spostata dall'utente", function () {
        vm.frameStartPosition(TAN_HALF_FOV);
        const initial = vm.cameraPose(0);
        const moved = { ...initial, position: Cesium.Cartesian3.multiplyByScalar(initial.position, 2, new Cesium.Cartesian3()) };
        vm.moveCamera("eci", moved, 0);
        vm.frameStartPosition(TAN_HALF_FOV);
        expect(poseDistance(vm.cameraPose(0), moved)).toBeLessThan(1e-6);
    });

    it("la telecamera ECI resta ferma nello spazio, quella ECEF rispetto alla Terra", function () {
        vm.frameStartPosition(TAN_HALF_FOV);
        const start = vm.cameraPose(0);
        const rotated = eciToEcef(start.position, 7.292115e-5 * 3600);
        expect(Cesium.Cartesian3.distance(vm.cameraPose(3600).position, rotated)).toBeLessThan(1e-6);
        vm.setCameraMode("ecef");
        expect(poseDistance(vm.cameraPose(3600), start)).toBeLessThan(1e-6);
    });
});

describe("stato a un istante", function () {
    it("è idempotente per lo stesso istante", function () {
        const frame = vm.frameAt(500);
        expect(vm.frameAt(500)).toBe(frame);
        expect(simulation.time).toBe(500);
    });

    it("a t = 0 la particella è nella posizione di partenza e le due terne coincidono", function () {
        const frame = vm.frameAt(0);
        // Terra sferica: il baricentro della particella è sulla
        // verticale geocentrica, la sua latitudine geodetica può
        // differire di qualche millesimo di grado.
        expect(frame.status.latitudeDeg).toBeCloseTo(45, 2);
        expect(frame.status.longitudeDeg).toBeCloseTo(7.1, 9);
        expect(frame.status.timeSeconds).toBe(0);
        const { eci, ecef } = frame.referenceFrames;
        expect(Cesium.Cartesian3.distance(eci.position, ecef.position)).toBeLessThan(1e-6);
    });

    it("la terna ECI ruota rispetto a quella ECEF", function () {
        const frame = vm.frameAt(3600);
        const { eci, ecef } = frame.referenceFrames;
        expect(Cesium.Cartesian3.distance(eci.position, ecef.position)).toBeGreaterThan(1000);
        // Vista dalla Terra, la terna ECI è ruotata all'indietro
        // dell'angolo di cui la Terra ha ruotato.
        const rotated = eciToEcef(ecef.position, 7.292115e-5 * 3600);
        expect(Cesium.Cartesian3.distance(eci.position, rotated)).toBeLessThan(1e-6);
    });

    it("le traiettorie crescono con il tempo e ripartono al Reset", function () {
        const before = vm.trajectory("ecef");
        vm.frameAt(600);
        vm.frameAt(1200);
        expect(vm.trajectory("ecef").points).toHaveLength(3);
        expect(vm.trajectory("eci").points).toHaveLength(3);

        vm.stop();
        const after = vm.trajectory("ecef");
        expect(after.points).toHaveLength(1);
        expect(after.revision).toBeGreaterThan(before.revision);
    });

    it("espone l'asse di rotazione del modello di Terra", function () {
        expect(Cesium.Cartesian3.equals(vm.rotationAxis, Cesium.Cartesian3.UNIT_Z)).toBe(true);
    });
});

describe("posizione geografica del PC", function () {
    it("dà latitudine e longitudine di partenza se l'utente non ha toccato nulla", async function () {
        createViewModel({ latitudeDeg: 41.9, longitudeDeg: 12.5 });
        await vm.locateStartPosition();
        expect(vm.latitudeDeg).toBe(41.9);
        expect(vm.longitudeDeg).toBe(12.5);
        expect(events).toContain("startPositionLocated");
    });

    it("non sostituisce un punto già scelto dall'utente", async function () {
        createViewModel({ latitudeDeg: 41.9, longitudeDeg: 12.5 });
        const pending = vm.locateStartPosition();
        vm.setLatitude(10);
        await pending;
        expect(vm.latitudeDeg).toBe(10);
        expect(events).not.toContain("startPositionLocated");
    });

    it("senza posizione resta il punto predefinito", async function () {
        await vm.locateStartPosition();
        expect(vm.latitudeDeg).toBe(45);
        expect(events).not.toContain("startPositionLocated");
    });
});

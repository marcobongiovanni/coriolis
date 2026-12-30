// ============================================================
// Test unitari del ViewModel (Vitest, in Node).
//
// Il ViewModel non dipende dall'interfaccia: si prova senza browser,
// con implementazioni finte di SimulationClock, GeolocationService,
// FileService e PageVisibilityService.
// ============================================================

import { describe, it, expect, beforeEach } from "vitest";
import * as Cesium from "cesium";
import { Simulation } from "../src/model/simulation.ts";
import {
    FileService, GeolocationService, PageVisibilityService, SimulationClock, type GeographicPosition
} from "../src/services/interfaces.ts";
import { TestSimulationClock } from "../src/services/testClock.ts";
import type { CameraPose } from "../src/viewmodel/cameraFraming.ts";
import { sphereCenterAt } from "../src/viewmodel/particleSphere.ts";
import {
    ADVANCE_LIMITS_MESSAGE,
    PICK_REQUIRES_RESET_MESSAGE,
    SimulationViewModel
} from "../src/viewmodel/simulationViewModel.ts";
import { FakeClock, FakeFiles, FakeGeolocation, FakePageVisibility, eciToEcef } from "./helpers.ts";

// --------------------------------------------------
// Strumenti
// --------------------------------------------------

let clock: FakeClock;
let files: FakeFiles;
let pageVisibility: FakePageVisibility;
let simulation: Simulation;
let vm: SimulationViewModel;
let events: unknown[]; // Eventi emessi: nome, oppure [nome, argomento]

// ViewModel con "particles" particelle; "position" è la posizione del PC.
function createViewModel(position?: GeographicPosition, particles = 1): void {
    clock = new FakeClock();
    files = new FakeFiles();
    pageVisibility = new FakePageVisibility();
    simulation = new Simulation();
    vm = new SimulationViewModel(simulation, clock, new FakeGeolocation(position), files, pageVisibility);
    for (let i = 0; i < particles; i++) {
        vm.particlesControl.add();
    }
    events = [];
    (["change", "error", "startPositionLocated"] as const).forEach((name) => {
        vm.on(name, (arg?: string) => events.push(arg === undefined ? name : [name, arg]));
    });
}

// Simulazione avviata e poi messa in pausa dopo qualche istante.
function runAndPause(): void {
    vm.togglePlay();
    clock.tick(100);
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
        // Accetta servizi qualsiasi, anche quelli che il controllo dei tipi rifiuterebbe.
        const create = (...services: object[]) => () => new SimulationViewModel(
            new Simulation(), ...services as [SimulationClock, GeolocationService, FileService, PageVisibilityService]
        );
        expect(create({}, geolocation, files, pageVisibility)).toThrow(TypeError);
        expect(create(new FakeClock(), {}, files, pageVisibility)).toThrow(TypeError);
        expect(create(new FakeClock(), geolocation, {}, pageVisibility)).toThrow(TypeError);
        expect(create(new FakeClock(), geolocation, files, {})).toThrow(TypeError);
    });

    it("le interfacce non implementate segnalano l'errore", function () {
        expect(() => new SimulationClock().reset()).toThrow(/non implementato/);
        expect(() => new GeolocationService().getCurrentPosition()).toThrow(/non implementato/);
        expect(() => new FileService().open()).toThrow(/non implementato/);
        expect(() => new PageVisibilityService().onHidden(() => {})).toThrow(/non implementato/);
        expect(() => new FileService().save("a.json", "")).toThrow(/non implementato/);
    });
});

describe("avvio e arresto", function () {
    it("play/pausa comanda l'orologio e blocca le modifiche", function () {
        vm.togglePlay();
        expect(clock.running).toBe(true);
        expect(vm.editable).toBe(false);

        vm.startPositionControl.setLatitude(10);
        vm.setSphericalEarth(false);
        expect(vm.startPositionControl.latitudeDeg).toBe(45);
        expect(vm.sphericalEarth).toBe(true);

        vm.togglePlay();
        expect(vm.editable).toBe(true);
    });

    it("stop riporta a t = 0 e azzera il tempo dell'orologio", function () {
        runAndPause();
        events.length = 0;
        vm.stop();
        expect(clock.isAtStart()).toBe(true);
        expect(simulation.time).toBe(0);
        expect(vm.frame.seconds).toBe(0);
        expect(vm.selectedParticle!.trajectory("eci").points).toHaveLength(1);
        expect(events).toEqual(["error", "change"]);
    });

    it("stop è ignorato durante la simulazione", function () {
        vm.togglePlay();
        clock.tick(100);
        expect(vm.canStop).toBe(false);
        vm.stop();
        expect(clock.isAtStart()).toBe(false);
    });

    // USER_PANEL.md, Pulsante di stop: non è attivo a simulazione ferma né
    // in corso; lo è in pausa.
    it("stop è attivo solo in pausa, non a simulazione ferma", function () {
        expect(vm.canStop).toBe(false);
        events.length = 0;
        vm.stop();
        expect(events).toEqual(["change"]); // Nessun Reset: solo il riallineamento delle viste
        vm.togglePlay();
        expect(vm.canStop).toBe(false);
        clock.tick(100);
        vm.togglePlay();
        expect(vm.canStop).toBe(true);
        vm.stop();
        expect(vm.canStop).toBe(false);
    });
});

// SIMULATION.md, Orologio utente.
describe("pagina nascosta", function () {
    it("mette in pausa la simulazione in corso, che riparte solo con Avvia", function () {
        vm.togglePlay();
        clock.tick(100);
        events.length = 0;
        pageVisibility.hide();
        expect([vm.running, clock.running, vm.canStop]).toEqual([false, false, true]);
        expect(vm.frame.seconds).toBe(100);
        expect(events).toEqual(["change"]);

        vm.togglePlay();
        expect(vm.running).toBe(true);
        expect(vm.frame.seconds).toBe(100);
    });

    it("non ha effetto a simulazione ferma o in pausa", function () {
        vm.startPositionControl.setHandleMode("latitude");
        events.length = 0;
        pageVisibility.hide();
        expect([vm.editableAtStart, vm.startPositionControl.handleMode]).toEqual([true, "latitude"]);
        runAndPause();
        events.length = 0;
        pageVisibility.hide();
        expect([vm.running, vm.canStop, vm.frame.seconds]).toEqual([false, true, 100]);
        expect(events).toEqual([]);
    });
});

// SIMULATION.md, Orologio utente.
describe("sospensione del computer", function () {
    it("la simulazione è in pausa e le viste sono avvisate", function () {
        vm.togglePlay();
        clock.tick(100);
        events.length = 0;
        clock.interrupt();
        expect([vm.running, vm.canStop, vm.frame.seconds]).toEqual([false, true, 100]);
        expect(events).toEqual(["change"]);
    });
});

describe("comando di avanzamento", function () {
    let testClock: TestSimulationClock;
    let frames: number[]; // Istanti degli stati calcolati

    // ViewModel con l'orologio di test e "particles" particelle.
    function createWithTestClock(particles = 1): void {
        testClock = new TestSimulationClock();
        simulation = new Simulation();
        vm = new SimulationViewModel(simulation, testClock, new FakeGeolocation(), new FakeFiles(), pageVisibility);
        for (let i = 0; i < particles; i++) {
            vm.particlesControl.add();
        }
        events = [];
        frames = [];
        vm.on("error", (message) => events.push(["error", message]));
        vm.on("frame", (frame) => frames.push(frame.seconds));
    }

    it("con l'orologio utente non è offerto e non ha effetto", function () {
        expect([vm.advanceAvailable, vm.canAdvance, vm.canTogglePlay]).toEqual([false, false, true]);
        vm.advance(10);
        expect(clock.isAtStart()).toBe(true);
        expect(events).toEqual([]);
    });

    it("con l'orologio di test è offerto, e Avvia non è attivo", function () {
        createWithTestClock();
        expect([vm.advanceAvailable, vm.canAdvance, vm.canTogglePlay]).toEqual([true, true, false]);
        vm.togglePlay();
        expect(vm.running).toBe(false);
    });

    it("senza particelle è offerto ma non è attivo", function () {
        createWithTestClock(0);
        expect([vm.advanceAvailable, vm.canAdvance]).toEqual([true, false]);
        vm.advance(10);
        expect(testClock.isAtStart()).toBe(true);
    });

    it("il campo vale 10 s all'avvio e va da 0.1 a 10000 s, con una cifra decimale", function () {
        createWithTestClock();
        expect(vm.advanceField).toEqual({ min: 0.1, max: 10000, decimals: 1, initial: 10 });
    });

    it("un valore con più cifre decimali si arrotonda a una cifra: 2.36 s diventa 2.4 s", function () {
        createWithTestClock();
        vm.advance(2.36);
        expect(simulation.time).toBe(2.4);
        expect(frames).toEqual([2.4]);
    });

    // USER_PANEL.md, Comando di avanzamento: a metà si arrotonda per eccesso.
    it.each([
        [0.05, 0.1], [0.15, 0.2], [0.25, 0.3], [0.35, 0.4], [1.45, 1.5], [2.35, 2.4], [1.44, 1.4], [1.449, 1.4]
    ])("un valore a metà si arrotonda per eccesso: %d s diventa %d s", function (seconds, expected) {
        createWithTestClock();
        vm.advance(seconds);
        expect(simulation.time).toBe(expected);
    });

    it("il messaggio di errore indica i limiti", function () {
        expect(ADVANCE_LIMITS_MESSAGE).toBe("L'avanzamento deve essere tra 0.1 e 10000 s.");
    });

    it("avanza a scatti di 10 s: a ogni scatto la traiettoria riceve un punto", function () {
        createWithTestClock();
        const trajectory = () => vm.selectedParticle!.trajectory("eci").points;
        expect(trajectory()).toHaveLength(1);
        vm.advance(25.3);
        expect(frames).toEqual([10, 20, 25.3]);
        expect(trajectory()).toHaveLength(4);
        expect([simulation.time, vm.frame.seconds, vm.frame.status.timeSeconds]).toEqual([25.3, 25.3, 25.3]);
    });

    it("dopo l'avanzamento la simulazione resta in pausa", function () {
        createWithTestClock();
        vm.advance(100);
        expect([vm.running, vm.editable, vm.editableAtStart]).toEqual([false, true, false]);
        vm.startPositionControl.setLatitude(10);
        expect(vm.startPositionControl.latitudeDeg).toBe(45);

        // Come in pausa, il modello di Terra si cambia con un Reset, e Stop
        // riporta a t = 0.
        vm.setSphericalEarth(false);
        expect([vm.sphericalEarth, testClock.isAtStart(), simulation.time]).toEqual([false, true, 0]);
        vm.advance(100);
        vm.stop();
        expect([testClock.isAtStart(), simulation.time, vm.frame.seconds]).toEqual([true, 0, 0]);
    });

    it("chiude la scelta del punto sul globo e disattiva le maniglie, come l'avvio", function () {
        createWithTestClock();
        vm.togglePickMode();
        vm.startPositionControl.setHandleMode("latitude");
        vm.advance(10);
        expect(vm.pickMode).toBe(false);
        expect(vm.startPositionControl.handleMode).toBeNull();
    });

    it.each([0.1, 10000])("accetta %d s", function (seconds) {
        createWithTestClock();
        vm.advance(seconds);
        expect(simulation.time).toBe(seconds);
        expect(events).toEqual([["error", undefined]]);
    });

    // 0.04 s si arrotonda a 0 s e 10000.05 s a 10000.1 s, fuori dai limiti.
    it.each([0, 0.04, -5, 10000.1, 10000.05, NaN, Infinity, 1e-7])("con %d s mostra un messaggio di errore e non avanza", function (seconds) {
        createWithTestClock();
        vm.advance(seconds);
        expect(testClock.isAtStart()).toBe(true);
        expect(frames).toEqual([]);
        expect(events).toEqual([["error", ADVANCE_LIMITS_MESSAGE]]);
    });
});

describe("condizioni iniziali", function () {
    it("ogni modifica fa ripartire la simulazione", function () {
        runAndPause();
        events.length = 0;
        vm.setSphericalEarth(false);
        expect(vm.sphericalEarth).toBe(false);
        expect(clock.isAtStart()).toBe(true);
        expect(vm.frame.seconds).toBe(0);
        expect(events).toEqual(["change"]);
    });

    // USER_PANEL.md, Controllo della posizione iniziale: quota in km, passo
    // 10 km, quota minima 0 km.
    it("il controllo della posizione iniziale ha quota in km, passo 10 km e quota minima 0 km", function () {
        const control = vm.startPositionControl;
        expect([control.altitudeUnit.name, control.altitudeStep, control.minAltitude]).toEqual(["km", 10, 0]);
        expect(control.limits.altitude).toEqual({ min: 0 });
        control.setAltitude(-5);
        expect(control.altitude).toBe(0);
    });

    it("la quota cambia la posizione iniziale", function () {
        vm.startPositionControl.setAltitude(225);
        expect(vm.startPositionControl.altitude).toBe(225);
        expect(vm.frame.status.altitudeKm).toBeCloseTo(225, 6);
    });

    it("in pausa posizione iniziale e velocità iniziale non si modificano", function () {
        runAndPause();
        const azimuthBefore = vm.velocityControls.eci.azimuthDeg;
        expect(vm.editable).toBe(true);
        expect(vm.editableAtStart).toBe(false);
        vm.startPositionControl.setLatitude(10);
        vm.startPositionControl.setLongitude(10);
        vm.startPositionControl.setAltitude(100);
        vm.velocityControls.ecef.setMagnitude(1000);
        vm.velocityControls.eci.setAzimuth(30);
        expect([vm.startPositionControl.latitudeDeg, vm.startPositionControl.longitudeDeg, vm.startPositionControl.altitude]).toEqual([45, 7.1, 0]);
        expect(vm.velocityControls.ecef.magnitude).toBe(0);
        expect(vm.velocityControls.eci.azimuthDeg).toBe(azimuthBefore);
        expect(clock.isAtStart()).toBe(false);
    });

    it("a t = 0 la velocità iniziale si modifica", function () {
        vm.velocityControls.ecef.setMagnitude(1000);
        expect(vm.velocityControls.ecef.magnitude).toBe(1000);
    });

    it("ai poli la longitudine non si modifica", function () {
        vm.startPositionControl.setLatitude(90);
        expect(vm.startPositionControl.isFieldActive("longitude")).toBe(false);
        vm.startPositionControl.setLongitude(100);
        expect(vm.startPositionControl.longitudeDeg).toBe(7.1);
        vm.startPositionControl.setLatitude(80);
        expect(vm.startPositionControl.isFieldActive("longitude")).toBe(true);
    });

    it("la longitudine viene avvolta e la latitudine limitata", function () {
        vm.startPositionControl.setLongitude(-1);
        expect(vm.startPositionControl.longitudeDeg).toBe(359);
        vm.startPositionControl.setLatitude(120);
        expect(vm.startPositionControl.latitudeDeg).toBe(90);
    });

    it("lo stato riporta il modulo della componente orizzontale di Coriolis: 2ω·v·sin φ", function () {
        // Particella lanciata verso Est (velocità relativa orizzontale) su
        // Terra sferica: la normale è radiale e φ è la latitudine
        // geocentrica della particella.
        vm.velocityControls.ecef.setAzimuth(90);
        vm.velocityControls.ecef.setMagnitude(3600);
        const position = simulation.particles.items[0].state.position;
        const sinLatitude = position.z / Cesium.Cartesian3.magnitude(position);
        expect(vm.frame.status.coriolisMs2).toBeCloseTo(2 * 7.292115e-5 * 1000 * sinLatitude, 9);
        expect(vm.visibility!.coriolis.ecef).toBe(true);
    });

    it("la terna modificata determina l'altra", function () {
        vm.velocityControls.ecef.setMagnitude(1000);
        expect(vm.velocityControls.ecef.magnitude).toBe(1000);
        expect(vm.velocityControls.eci.magnitude).not.toBeCloseTo(1000, 0);
        expect(vm.frame.status.speedEcefKmh).toBeCloseTo(1000, 6);
    });
});

describe("scelta della posizione iniziale sul globo", function () {
    it("richiede il Reset se il tempo è avanzato", function () {
        runAndPause();
        events.length = 0;
        vm.togglePickMode();
        expect(vm.pickMode).toBe(false);
        expect(events).toEqual([["error", PICK_REQUIRES_RESET_MESSAGE]]);
    });

    it("il punto scelto dà latitudine e longitudine iniziali e chiude la selezione", function () {
        vm.togglePickMode();
        expect(vm.pickMode).toBe(true);
        expect(vm.pickStartPosition(10, -20)).toBe(true);
        expect(vm.pickMode).toBe(false);
        expect(vm.startPositionControl.latitudeDeg).toBeCloseTo(10, 12);
        expect(vm.startPositionControl.longitudeDeg).toBeCloseTo(340, 12);
    });

    it("un punto scelto a un polo dà anche la longitudine", function () {
        vm.togglePickMode();
        vm.pickStartPosition(90, 20);
        expect(vm.startPositionControl.coordinates).toEqual({ latitudeDeg: 90, longitudeDeg: 20, altitude: 0 });
    });

    it("fuori dalla modalità selezione il punto è ignorato", function () {
        expect(vm.pickStartPosition(10, 20)).toBe(false);
        expect(vm.startPositionControl.latitudeDeg).toBe(45);
    });

    it("l'avvio della simulazione chiude la selezione", function () {
        vm.togglePickMode();
        vm.togglePlay();
        expect(vm.pickMode).toBe(false);
    });

    // USER_PANEL.md, Scelta del punto sul globo.
    it("se cambia la particella selezionata continua e il punto vale per la nuova", function () {
        vm.particlesControl.add();
        const longitude = vm.startPositionControl.longitudeDeg;
        vm.togglePickMode();
        vm.particlesControl.select(1);
        expect(vm.pickMode).toBe(true);
        expect(vm.pickStartPosition(10, 20)).toBe(true);
        expect(vm.startPositionControl.coordinates).toEqual({ latitudeDeg: 10, longitudeDeg: 20, altitude: 0 });
        vm.particlesControl.select(2);
        expect(vm.startPositionControl.coordinates).toEqual({ latitudeDeg: 45, longitudeDeg: longitude, altitude: 0 });
    });

    it("aggiungere o togliere una particella la fa continuare; si annulla solo se non ne restano", function () {
        vm.togglePickMode();
        vm.particlesControl.add();
        expect(vm.pickMode).toBe(true);
        vm.particlesControl.remove();
        expect(vm.pickMode).toBe(true);
        vm.particlesControl.remove();
        expect(vm.pickMode).toBe(false);
        // Con una nuova particella non riprende da sola.
        vm.particlesControl.add();
        expect(vm.pickMode).toBe(false);
    });

    // USER_PANEL.md, Controllo delle particelle: i clic esclusi sono quelli
    // durante la scelta del punto sul globo.
    it("durante la scelta del punto il clic nella scena non cambia la particella selezionata", function () {
        vm.particlesControl.add();
        vm.togglePickMode();
        vm.particlesControl.selectFromScene(1);
        expect(vm.particlesControl.selectedId).toBe(2);
        vm.togglePickMode();
        vm.particlesControl.selectFromScene(1);
        expect(vm.particlesControl.selectedId).toBe(1);
    });

    // USER_PANEL.md, Controllo delle particelle: l'avviso è un messaggio di
    // errore.
    it("l'avviso del controllo delle particelle è un messaggio di errore", async function () {
        files.content = "{";
        await vm.particlesControl.open();
        expect(events.at(-1)).toEqual(["error", "File non valido: il testo non è in formato JSON."]);
    });
});

describe("maniglia della posizione iniziale", function () {
    it("la modalità la rende visibile; la perdita del focus la nasconde", function () {
        expect(vm.startPositionControl.handleVisible).toBe(false);
        expect(vm.startPositionControl.setHandleMode("latitude")).toBe(true);
        expect(vm.startPositionControl.handleVisible).toBe(true);
        expect(events).toEqual(["change"]);
        vm.startPositionControl.setHandleMode(null);
        expect(vm.startPositionControl.handleVisible).toBe(false);
    });

    it("le modalità hanno l'ordine degli assi X, Y, Z", function () {
        expect(vm.startPositionControl.handleModes).toEqual(["longitude", "latitude", "altitude"]);
    });

    it("in pausa e durante la simulazione non si attiva ed è invisibile", function () {
        vm.startPositionControl.setHandleMode("altitude");
        vm.togglePlay();
        expect(vm.startPositionControl.handleMode).toBeNull();
        expect(vm.startPositionControl.setHandleMode("altitude")).toBe(false);
        clock.tick(100);
        vm.togglePlay();
        expect(vm.startPositionControl.setHandleMode("altitude")).toBe(false);
        expect(vm.startPositionControl.handleVisible).toBe(false);
    });

    it("ai poli la modalità longitudine non si attiva", function () {
        vm.startPositionControl.setLatitude(-90);
        expect(vm.startPositionControl.setHandleMode("longitude")).toBe(false);
        expect(vm.startPositionControl.setHandleMode("latitude")).toBe(true);
    });

    it("il trascinamento somma lo spostamento alla posizione che si aveva alla pressione", function () {
        expect(vm.startPositionControl.beginDrag()).toBe(false); // Senza modalità
        vm.startPositionControl.setHandleMode("latitude");
        expect(vm.startPositionControl.beginDrag()).toBe(true);
        vm.startPositionControl.drag(5);
        expect(vm.startPositionControl.latitudeDeg).toBe(50);
        vm.startPositionControl.drag(-10);
        expect(vm.startPositionControl.latitudeDeg).toBe(35);
        vm.startPositionControl.drag(60);
        expect(vm.startPositionControl.latitudeDeg).toBe(90); // Limitata come dal controllo
        vm.startPositionControl.endDrag();
        vm.startPositionControl.drag(1);
        expect(vm.startPositionControl.latitudeDeg).toBe(90); // Trascinamento concluso

        vm.startPositionControl.setLatitude(45);
        vm.startPositionControl.setHandleMode("longitude");
        vm.startPositionControl.beginDrag();
        vm.startPositionControl.drag(-10);
        expect(vm.startPositionControl.longitudeDeg).toBeCloseTo(357.1, 9); // Avvolta

        vm.startPositionControl.setHandleMode("altitude");
        vm.startPositionControl.beginDrag();
        vm.startPositionControl.drag(120000);
        expect(vm.startPositionControl.altitude).toBe(120);
        expect(clock.isAtStart()).toBe(true);
        expect(vm.frame.status.altitudeKm).toBeCloseTo(120, 6);
    });

    it("lo stato a un istante contiene la posa della maniglia, uguale alla terna locale relativa", function () {
        const { handles, selected } = vm.frame;
        expect(handles!.position).toEqual(selected!.referenceFrames.ecef);
        expect(vm.startPositionControl.handleSize).toBe(vm.selectedParticle!.radius);
    });
});

describe("maniglie della velocità iniziale", function () {
    it("il trascinamento di una velocità ricalcola l'altra", function () {
        const { ecef, eci } = vm.velocityControls;
        ecef.setMagnitude(1000);
        const absolute = eci.magnitude;
        ecef.setHandleMode("magnitude");
        expect(ecef.beginDrag()).toBe(true);
        ecef.drag(1000 * 600 / 3.6); // Lunghezza di 1000 km/h nella scena
        expect(ecef.magnitude).toBeCloseTo(2000, 9);
        expect(eci.magnitude).not.toBeCloseTo(absolute!, 0);

        eci.setHandleMode("azimuth");
        eci.beginDrag();
        eci.drag(-30);
        expect(simulation.particles.items[0].velocityMaster).toBe("eci");
        expect(ecef.magnitude).not.toBeCloseTo(2000, 0);
    });

    it("all'avvio quella della velocità relativa (nulla) non si vede, quella assoluta sì", function () {
        const { ecef, eci } = vm.velocityControls;
        ecef.setHandleMode("magnitude");
        expect(ecef.handleVisible).toBe(false);
        ecef.setHandleMode(null);
        eci.setHandleMode("magnitude");
        expect(eci.handleVisible).toBe(true);
    });

    it("l'avvio della simulazione le disattiva", function () {
        vm.velocityControls.eci.setHandleMode("azimuth");
        vm.togglePlay();
        expect(vm.velocityControls.eci.handleMode).toBeNull();
        expect(vm.velocityControls.eci.setHandleMode("azimuth")).toBe(false);
    });

    it("a t = 0 hanno la posa delle terne locali", function () {
        const { handles, selected } = vm.frame;
        expect(handles!.velocities).toEqual(selected!.referenceFrames);
    });
});

describe("particelle", function () {
    // Coordinate della posizione iniziale mostrate dal controllo.
    const shownLongitude = () => vm.startPositionControl.longitudeDeg;

    it("senza particelle i controlli non sono attivi e la simulazione non si avvia", function () {
        createViewModel(undefined, 0);
        expect([vm.canTogglePlay, vm.canTogglePickMode]).toEqual([false, false]);
        vm.togglePlay();
        vm.togglePickMode();
        vm.setVisibility("track", "eci", false);
        expect([vm.running, vm.pickMode, vm.visibility]).toEqual([false, false, undefined]);
        expect(vm.startPositionControl.isFieldActive("latitude")).toBe(false);
        expect([vm.startPositionControl.altitude, vm.velocityControls.eci.magnitude]).toEqual([undefined, undefined]);
        expect(vm.startPositionControl.setHandleMode("latitude")).toBe(false);
        vm.startPositionControl.setLatitude(10);
        vm.velocityControls.ecef.setMagnitude(100);
        expect(vm.startPositionControl.latitudeDeg).toBeUndefined();
        expect(vm.frame.status).toEqual({ timeSeconds: 0 });
        expect(vm.frame.handles).toBeUndefined();
        vm.particlesControl.add();
        expect(vm.canTogglePlay).toBe(true);
        expect(vm.startPositionControl.latitudeDeg).toBe(45);
    });

    // USER_PANEL.md, Regola di creazione delle particelle.
    it("una nuova particella ha velocità relativa con modulo e angoli nulli e tutti gli elementi visibili", function () {
        vm.velocityControls.ecef.change({ magnitude: 500, azimuthDeg: 30, elevationDeg: 20 });
        vm.setVisibility("track", "eci", false);
        vm.particlesControl.add();
        expect(vm.velocityControls.ecef.coordinates).toEqual({ magnitude: 0, azimuthDeg: 0, elevationDeg: 0 });
        expect(vm.visibility).toEqual({
            frame: { eci: true, ecef: true }, track: { eci: true, ecef: true },
            velocity: { eci: true, ecef: true }, coriolis: { ecef: true }
        });
    });

    it("cambiare la visibilità di una particella avvisa sempre le viste", function () {
        let changes = 0;
        vm.on("change", () => changes++);
        vm.setVisibility("track", "eci", false);
        vm.selectedParticle!.setVisibility("track", "ecef", false);
        expect(changes).toBe(2);
        expect(vm.visibility!.track).toEqual({ eci: false, ecef: false });
    });

    it("i controlli, la visibilità e lo stato seguono la particella selezionata", function () {
        vm.velocityControls.ecef.setMagnitude(1000);
        vm.setVisibility("track", "eci", false);
        vm.particlesControl.add();
        expect(shownLongitude()).toBeGreaterThan(7.1);
        expect(vm.velocityControls.ecef.magnitude).toBe(0);
        expect(vm.visibility!.track.eci).toBe(true);
        vm.startPositionControl.setAltitude(50);

        vm.particlesControl.select(1);
        expect(shownLongitude()).toBe(7.1);
        expect(vm.startPositionControl.altitude).toBe(0);
        expect(vm.velocityControls.ecef.magnitude).toBe(1000);
        expect(vm.visibility!.track.eci).toBe(false);
        expect(vm.frame.status.speedEcefKmh).toBeCloseTo(1000, 6);
        expect(vm.frame.selected).toBe(vm.frame.particles[1]);
    });

    it("durante la simulazione si può selezionare, non aggiungere né togliere", function () {
        vm.particlesControl.add();
        vm.togglePlay();
        clock.tick(100);
        vm.particlesControl.add();
        vm.particlesControl.remove();
        vm.particlesControl.select(1);
        expect(vm.particlesControl.entries).toHaveLength(2);
        expect(vm.particlesControl.selectedId).toBe(1);
        expect([vm.running, vm.frame.seconds]).toEqual([true, 100]);
        expect(vm.frame.status.longitudeDeg).toBeLessThan(8);
    });

    it("in pausa non si aggiunge né si toglie; lo stop non toglie le particelle", function () {
        vm.particlesControl.add();
        runAndPause();
        expect([vm.particlesControl.canEdit, vm.particlesControl.canRemove]).toEqual([false, false]);
        vm.particlesControl.remove();
        vm.stop();
        expect(vm.particles.map(({ id }) => id)).toEqual([1, 2]);
    });

    it("la modalità della maniglia passa alla nuova particella selezionata", function () {
        vm.particlesControl.add();
        vm.startPositionControl.setHandleMode("altitude");
        vm.particlesControl.select(1);
        expect(vm.startPositionControl.handleMode).toBe("altitude");
        // Quella della particella precedente non resta attiva.
        vm.startPositionControl.setHandleMode(null);
        vm.particlesControl.select(2);
        expect(vm.startPositionControl.handleMode).toBeNull();
    });

    it("togliere l'ultima particella chiude la scelta del punto sul globo", function () {
        vm.togglePickMode();
        vm.particlesControl.remove();
        expect(vm.pickMode).toBe(false);
        expect(vm.frame.selected).toBeUndefined();
    });
});

describe("visualizzazione", function () {
    it("telecamera e visibilità cambiano anche durante la simulazione", function () {
        vm.togglePlay();
        events.length = 0;
        vm.setCameraMode("ecef");
        vm.setVisibility("track", "eci", false);
        expect(vm.cameraMode).toBe("ecef");
        expect(vm.visibility!.track.eci).toBe(false);
        expect(events).toEqual(["change", "change"]);
    });

    it("lo stato si legge ma non si modifica dall'esterno", function () {
        ["cameraMode", "pickMode", "visibility", "particlesControl", "startPositionControl", "velocityControls"]
            .forEach((name) => {
                expect(() => {
                    (vm as unknown as Record<string, unknown>)[name] = undefined;
                }, name).toThrow(TypeError);
            });
        expect(() => {
            vm.visibility!.track.eci = false;
        }).toThrow(TypeError);
        expect(() => {
            vm.visibility!.track = { eci: false, ecef: false };
        }).toThrow(TypeError);
        expect(vm.visibility!.track.eci).toBe(true);
    });

    it("lo stato di un istante è immutabile e gli eventi sono emessi solo dal ViewModel", function () {
        const { frame } = vm;
        [
            () => { frame.seconds = 1; },
            () => { frame.particles[7] = frame.selected!; },
            () => { frame.status.timeSeconds = 1; },
            () => { frame.selected!.sphereCenterEcef.x = 0; },
            () => { (frame.selected!.trajectoryTransforms.eci as unknown as number[])[0] = 2; }
        ].forEach((change) => expect(change).toThrow(TypeError));
        expect("emit" in vm).toBe(false);

        // Il modello non è bloccato: la simulazione continua.
        clock.tick(60);
        expect(vm.frame.seconds).toBe(60);
        expect(frame.seconds).toBe(0);
    });
});

describe("telecamere", function () {
    const TAN_HALF_FOV = Math.tan(Cesium.Math.toRadians(30));

    // Distanza tra le posizioni delle pose di due telecamere.
    function poseDistance(a: CameraPose, b: CameraPose): number {
        return Cesium.Cartesian3.distance(a.position, b.position);
    }

    it("all'inizio entrambe inquadrano la posizione iniziale", function () {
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

    // CAMERA.md, Inquadratura iniziale.
    it("l'inquadratura iniziale non si ricalcola quando cambia il modello di Terra", function () {
        const before = vm.cameraPose(0);
        vm.setSphericalEarth(false);
        expect(vm.cameraPose(0)).toEqual(before);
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

describe("scale dei vettori", function () {
    it("ai poli la freccia di Coriolis è lunga circa il doppio di quella della velocità relativa", function () {
        vm.startPositionControl.setLatitude(90);
        vm.velocityControls.ecef.setMagnitude(1000);
        const { velocities, coriolis } = vm.frame.selected!;
        const velocityLength = Cesium.Cartesian3.magnitude(velocities.ecef.vector) * vm.velocityScale;
        const coriolisLength = Cesium.Cartesian3.magnitude(coriolis.vector) * vm.coriolisScale;
        expect(coriolisLength / velocityLength).toBeGreaterThan(1.9);
        expect(coriolisLength / velocityLength).toBeLessThan(2.1);
    });
});

describe("stato a un istante", function () {
    it("avanza a ogni scatto dell'orologio; a tempo fermo non si ricalcola", function () {
        const instants: number[] = [];
        vm.on("frame", ({ seconds }) => instants.push(seconds));
        clock.tick(500);
        const { frame } = vm;
        clock.tick(500);
        expect(vm.frame).toBe(frame);
        expect(simulation.time).toBe(500);
        expect(instants).toEqual([500]);
    });

    it("leggere lo stato non fa avanzare la simulazione", function () {
        clock.seconds = 500; // L'orologio non ha ancora segnalato lo scatto
        expect(vm.frame.seconds).toBe(0);
        vm.cameraPose(500);
        expect(simulation.time).toBe(0);
    });

    it("a t = 0 la particella è nella posizione iniziale e le due terne coincidono", function () {
        const { frame } = vm;
        expect(frame.status.latitudeDeg).toBeCloseTo(45, 9);
        expect(frame.status.longitudeDeg).toBeCloseTo(7.1, 9);
        expect(frame.status.timeSeconds).toBe(0);
        const { eci, ecef } = frame.selected!.referenceFrames;
        expect(Cesium.Cartesian3.distance(eci.position, ecef.position)).toBeLessThan(1e-6);
    });

    it.each([
        ["sferica", true],
        ["ellissoidale", false]
    ])("Terra %s: in quota la latitudine mostrata è quella impostata", function (name, spherical) {
        vm.setSphericalEarth(spherical);
        vm.startPositionControl.setAltitude(2000);
        const { status } = vm.frame;
        expect(status.latitudeDeg).toBeCloseTo(45, 9);
        expect(status.altitudeKm).toBeCloseTo(2000, 6);
    });

    it("la terna ECI ruota rispetto a quella ECEF", function () {
        clock.tick(3600);
        const { frame } = vm;
        const { eci, ecef } = frame.selected!.referenceFrames;
        expect(Cesium.Cartesian3.distance(eci.position, ecef.position)).toBeGreaterThan(1000);
        // Vista dalla Terra, la terna ECI è ruotata all'indietro
        // dell'angolo di cui la Terra ha ruotato.
        const rotated = eciToEcef(ecef.position, 7.292115e-5 * 3600);
        expect(Cesium.Cartesian3.distance(eci.position, rotated)).toBeLessThan(1e-6);
    });

    it("le traiettorie crescono con il tempo e ripartono al Reset", function () {
        const before = vm.selectedParticle!.trajectory("ecef");
        clock.tick(600);
        clock.tick(1200);
        expect(vm.selectedParticle!.trajectory("ecef").points).toHaveLength(3);
        expect(vm.selectedParticle!.trajectory("eci").points).toHaveLength(3);

        vm.stop();
        const after = vm.selectedParticle!.trajectory("ecef");
        expect(after.points).toHaveLength(1);
        expect(after.revision).toBeGreaterThan(before.revision);
    });

    it("dà solo i punti non ancora disegnati delle traiettorie, come copie", function () {
        const { points, revision } = vm.selectedParticle!.trajectory("eci");
        const drawn = { revision: revision, count: points.length };
        clock.tick(600);
        const { points: added } = vm.selectedParticle!.trajectory("eci", drawn);
        const modelPoints = simulation.particles.items[0].trajectories.eci.points;
        // Disegnati nel centro della sfera, non nella particella.
        expect(added).toEqual([sphereCenterAt(modelPoints[1], simulation.earth.model)]);
        expect(added[0]).not.toBe(modelPoints[1]);

        vm.stop();
        expect(vm.selectedParticle!.trajectory("eci", drawn).points).toHaveLength(1);
    });

    it("espone l'asse di rotazione del modello di Terra", function () {
        expect(Cesium.Cartesian3.equals(vm.rotationAxis, Cesium.Cartesian3.UNIT_Z)).toBe(true);
    });
});

describe("posizione geografica del PC", function () {
    it("dà latitudine e longitudine iniziali se l'utente non ha toccato nulla", async function () {
        createViewModel({ latitudeDeg: 41.9, longitudeDeg: 12.5 });
        await vm.locateStartPosition();
        expect(vm.startPositionControl.latitudeDeg).toBe(41.9);
        expect(vm.startPositionControl.longitudeDeg).toBe(12.5);
        expect(events).toContain("startPositionLocated");
    });

    // SIMULATION.md, Posizione predefinita: la longitudine del PC vale anche
    // a un polo, dove poi l'utente non la può modificare.
    it.each([
        [90, 30, 30], [-90, 0, 0], [90, -70.25, 289.75], [-90, -70.25, 289.75]
    ])("a un polo (%d°, %d°) dà anche la longitudine", async function (latitudeDeg, longitudeDeg, expectedLongitudeDeg) {
        const expected = { latitudeDeg, longitudeDeg: expectedLongitudeDeg, altitude: 0 };
        createViewModel({ latitudeDeg, longitudeDeg }, 0);
        await vm.locateStartPosition();
        vm.particlesControl.add();
        expect(vm.startPositionControl.coordinates).toEqual(expected);

        // Uguale se arriva dopo l'aggiunta della prima particella.
        createViewModel({ latitudeDeg, longitudeDeg });
        await vm.locateStartPosition();
        expect(vm.startPositionControl.coordinates).toEqual(expected);
        vm.startPositionControl.setLongitude(50);
        expect(vm.startPositionControl.coordinates).toEqual(expected);
    });

    it("non sostituisce un punto già scelto dall'utente", async function () {
        createViewModel({ latitudeDeg: 41.9, longitudeDeg: 12.5 });
        const pending = vm.locateStartPosition();
        vm.startPositionControl.setLatitude(10);
        await pending;
        expect(vm.startPositionControl.latitudeDeg).toBe(10);
        // La posizione predefinita cambia comunque.
        expect(simulation.defaultPosition.latitudeDeg).toBe(41.9);
        expect(events).toContain("startPositionLocated");
    });

    // SIMULATION.md: conta dove si trova la particella, non le modifiche.
    it("sposta una particella riportata nella posizione predefinita", async function () {
        createViewModel({ latitudeDeg: 41.9, longitudeDeg: 12.5 });
        vm.startPositionControl.setLatitude(10);
        vm.startPositionControl.setLatitude(45);
        await vm.locateStartPosition();
        expect(vm.startPositionControl.coordinates).toEqual({ latitudeDeg: 41.9, longitudeDeg: 12.5, altitude: 0 });
    });

    it("se arriva prima, la prima particella è lì; se ce n'è più d'una, nessuna si sposta", async function () {
        createViewModel({ latitudeDeg: 41.9, longitudeDeg: 12.5 }, 0);
        await vm.locateStartPosition();
        vm.particlesControl.add();
        expect(vm.startPositionControl.latitudeDeg).toBe(41.9);

        createViewModel({ latitudeDeg: 41.9, longitudeDeg: 12.5 }, 2);
        await vm.locateStartPosition();
        expect(simulation.particles.items.map((particle) => particle.startPosition.latitudeDeg)).toEqual([45, 45]);
    });

    it("a simulazione avviata non sposta la particella", async function () {
        createViewModel({ latitudeDeg: 41.9, longitudeDeg: 12.5 });
        runAndPause();
        await vm.locateStartPosition();
        expect(vm.startPositionControl.latitudeDeg).toBe(45);
        expect(vm.frame.seconds).toBe(100);
    });

    it("senza posizione resta il punto predefinito", async function () {
        await vm.locateStartPosition();
        expect(vm.startPositionControl.latitudeDeg).toBe(45);
        expect(events).not.toContain("startPositionLocated");
    });
});

describe("file delle particelle", function () {
    // Contenuto del file salvato.
    const savedContent = () => JSON.parse(files.saved!.text);

    // Riapre il file salvato in una scena nuova, con una particella in più
    // da sostituire.
    async function reopenInNewScene(position?: GeographicPosition): Promise<void> {
        const content = files.saved!.text;
        createViewModel(position);
        files.content = content;
        await vm.particlesControl.open();
    }

    it("salva posizione, velocità relativa e visibilità nelle unità del pannello", async function () {
        vm.startPositionControl.setAltitude(300);
        vm.velocityControls.ecef.change({ magnitude: 500, azimuthDeg: 90, elevationDeg: 30 });
        vm.setVisibility("velocity", "eci", false);
        await vm.particlesControl.save();
        expect(files.saved!.name).toBe("particelle.json");
        expect(savedContent()).toEqual({
            version: 1,
            selected: 1,
            elements: [{
                number: 1,
                position: { latitude: 45, longitude: 7.1, altitude: 300 },
                velocity: { magnitude: 500, azimuth: 90, elevation: 30 },
                visibility: {
                    frame: { eci: true, ecef: true },
                    track: { eci: true, ecef: true },
                    velocity: { eci: false, ecef: true },
                    coriolis: { ecef: true }
                }
            }]
        });
    });

    it("una velocità assegnata come assoluta è salvata come relativa", async function () {
        vm.velocityControls.eci.change({ magnitude: 0 });
        const { magnitude, azimuthDeg } = vm.velocityControls.ecef.coordinates;
        await vm.particlesControl.save();
        const { velocity } = savedContent().elements[0];
        expect(velocity.magnitude).toBeCloseTo(magnitude!, 6);
        expect(velocity.azimuth).toBeCloseTo(azimuthDeg!, 6);

        await reopenInNewScene();
        expect(vm.velocityControls.eci.coordinates.magnitude).toBeCloseTo(0, 3);
    });

    it("riaprendo il file si ritrovano le particelle, la selezione e la visibilità", async function () {
        vm.particlesControl.add();
        vm.startPositionControl.change({ latitudeDeg: -30, longitudeDeg: 200, altitude: 50000 });
        vm.setVisibility("track", "ecef", false);
        vm.particlesControl.add();
        vm.particlesControl.select(1);
        vm.particlesControl.remove();
        await vm.particlesControl.save();
        const content = savedContent();

        await reopenInNewScene();
        expect(vm.particlesControl.entries.map(({ name }) => name)).toEqual(["Particella 2", "Particella 3"]);
        expect(vm.particlesControl.selectedId).toBe(2);
        expect(vm.startPositionControl.coordinates).toEqual({ latitudeDeg: -30, longitudeDeg: 200, altitude: 50000 });
        expect(vm.visibility!.track).toEqual({ eci: true, ecef: false });
        expect(Object.keys(vm.frame.particles)).toHaveLength(2);
        await vm.particlesControl.save();
        expect(savedContent()).toEqual(content);
    });

    it("al polo conserva la longitudine", async function () {
        vm.startPositionControl.change({ longitudeDeg: 30 });
        vm.startPositionControl.change({ latitudeDeg: 90 });
        await vm.particlesControl.save();
        await reopenInNewScene();
        expect(vm.startPositionControl.coordinates).toEqual({ latitudeDeg: 90, longitudeDeg: 30, altitude: 0 });
    });

    it("in pausa si salva la situazione a t = 0 ma non si apre; durante la simulazione nessuno dei due", async function () {
        await vm.particlesControl.save();
        const atStart = files.saved!.text;
        runAndPause();
        expect([vm.particlesControl.canEdit, vm.particlesControl.canSave]).toEqual([false, true]);
        await vm.particlesControl.save();
        expect(files.saved!.text).toBe(atStart);
        vm.togglePlay();
        expect([vm.particlesControl.canEdit, vm.particlesControl.canSave]).toEqual([false, false]);
    });

    it("l'apertura non cambia il modello di Terra né la telecamera attiva", async function () {
        await vm.particlesControl.save();
        files.content = files.saved!.text;
        vm.setSphericalEarth(false);
        vm.setCameraMode("ecef");
        await vm.particlesControl.open();
        expect([vm.sphericalEarth, vm.cameraMode]).toEqual([false, "ecef"]);
    });

    it("la posizione del PC non sposta una particella letta da un file", async function () {
        await vm.particlesControl.save();
        await reopenInNewScene({ latitudeDeg: 10, longitudeDeg: 20 });
        await vm.locateStartPosition();
        expect(vm.startPositionControl.latitudeDeg).toBe(45);
        expect(simulation.defaultPosition.latitudeDeg).toBe(10);
    });

    // USER_PANEL.md, File delle particelle.
    it("i numeri hanno al massimo 9 cifre decimali", async function () {
        vm.startPositionControl.change({ latitudeDeg: 1.1234567891234 });
        vm.velocityControls.ecef.change({ magnitude: 500.9876543219876 });
        await vm.particlesControl.save();
        const { position, velocity } = savedContent().elements[0];
        expect([position.latitude, velocity.magnitude]).toEqual([1.123456789, 500.987654322]);
    });

    it("un angolo circolare fuori da [0°, 360°) è riportato nell'intervallo", async function () {
        await vm.particlesControl.save();
        const content = savedContent();
        content.elements[0].position.longitude = 370;
        content.elements[0].velocity.azimuth = -90;
        files.content = JSON.stringify(content);
        await vm.particlesControl.open();
        expect(vm.startPositionControl.longitudeDeg).toBe(10);
        expect(vm.velocityControls.ecef.azimuthDeg).toBe(270);
    });

    it.each([
        ["position", "altitude", -1, "un numero maggiore o uguale a 0"],
        ["velocity", "magnitude", -1, "un numero maggiore o uguale a 0"],
        ["velocity", "elevation", 90.5, "un numero tra -90 e 90"],
        ["position", "longitude", "7", "un numero"],
        ["visibility", "coriolis.ecef", 1, "true o false"]
    ])("%s.%s = %j rende il file non valido", async function (group, name, value, expected) {
        await vm.particlesControl.save();
        const content = savedContent();
        const path = name.split(".");
        const last = path.pop()!;
        path.reduce((data, key) => data[key], content.elements[0][group])[last] = value;
        files.content = JSON.stringify(content);
        await vm.particlesControl.open();
        expect(events.at(-1)).toEqual(["error", `File non valido: "elements[0].${group}.${name}" deve essere ${expected}.`]);
    });

    it("un valore non ammesso è segnalato e la scena non cambia", async function () {
        await vm.particlesControl.save();
        const content = savedContent();
        content.elements[0].position.latitude = 91;
        files.content = JSON.stringify(content);
        vm.startPositionControl.setLatitude(12);
        events.length = 0;
        await vm.particlesControl.open();
        expect(events).toEqual([
            "error",
            ["error", 'File non valido: "elements[0].position.latitude" deve essere un numero tra -90 e 90.']
        ]);
        expect(vm.startPositionControl.latitudeDeg).toBe(12);
    });
});

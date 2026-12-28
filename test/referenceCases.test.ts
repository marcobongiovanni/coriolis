// ============================================================
// Casi di riferimento della dinamica: scivolamento, distacco e precisione
// del volo (specs/SIMULATION.md).
//
// Valori attesi e tolleranze vengono dalla certificazione, non dal codice:
// non vanno adattati al risultato. I valori confrontati sono quelli del
// Riquadro di stato, prima dell'arrotondamento.
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import type { Particle } from "../src/model/particle.ts";
import { EARTH_RADIUS } from "../src/model/earth.ts";
import { OMEGA } from "../src/model/rotationAxis.ts";
import { Simulation } from "../src/model/simulation.ts";
import { TestSimulationClock } from "../src/services/testClock.ts";
import { ParticleViewModel, type ParticleStatus } from "../src/viewmodel/particleViewModel.ts";
import { SimulationViewModel } from "../src/viewmodel/simulationViewModel.ts";
import { FakeClock, FakeFiles, FakeGeolocation, createSimulation, type SimulationOptions } from "./helpers.ts";

const START_LONGITUDE = 10; // [°]

// Tolleranze fino a mezza orbita radente e per lo scivolamento.
const ANGLE_TOLERANCE = 0.02;   // [°], longitudine moltiplicata per cos φ
const ALTITUDE_TOLERANCE = 0.2; // [km]
const SPEED_TOLERANCE = 2;      // [km/h]

// Tolleranze delle grandezze conservate, per unità di massa.
const ENERGY_TOLERANCE = 1600;             // [J/kg]
const ANGULAR_MOMENTUM_TOLERANCE = 3.0e7;  // [m²/s]
const CONSERVATION_DURATION = 62000;       // [s]

// Scarto numerico ammesso su una quota nulla [m]: è quello con cui la
// simulazione considera la particella appoggiata alla superficie.
const ZERO_ALTITUDE_ROUNDING = 1e-3;

const SPHERE = true;
const ELLIPSOID = false;
const NORTH = 0;
const EAST = 90;

// Simulazione con la particella sulla superficie, a longitudine 10°.
function createGrounded(spherical: boolean, latitude: number, velocity: SimulationOptions): Simulation {
    return createSimulation({ spherical, latitude, longitude: START_LONGITUDE, altitudeKm: 0, ...velocity });
}

// Velocità iniziale orizzontale, assoluta o relativa, con modulo in km/h.
function absolute(magnitude: number, azimuthDeg = NORTH): SimulationOptions {
    return { eci: { magnitude, azimuthDeg, elevationDeg: 0 } };
}

function relative(magnitude: number, azimuthDeg = NORTH): SimulationOptions {
    return { ecef: { magnitude, azimuthDeg, elevationDeg: 0 } };
}

// Avanza fino a "seconds" con fotogrammi di circa 10 s e durata irregolare,
// come nell'applicazione, e chiama check(particle) a ognuno.
function advance(simulation: Simulation, seconds: number, check: (particle: Particle) => void = () => {}): void {
    const particle = simulation.particles.items[0];
    for (let i = 0; simulation.time < seconds; i++) {
        simulation.advanceTo(Math.min(simulation.time + 9.6 + 0.4 * (i % 3), seconds));
        check(particle);
    }
}

// Valori del Riquadro di stato nell'istante raggiunto dalla simulazione.
function statusOf(simulation: Simulation): ParticleStatus {
    const shown = new ParticleViewModel(1, simulation.particles.items[0], simulation.earth, () => {});
    return shown.stateAt(simulation.time).status;
}

// Verifica che "actual" disti da "expected" al massimo "tolerance".
function expectWithin(actual: number, expected: number, tolerance: number, name: string): void {
    expect(Math.abs(actual - expected), `${name}: ${actual}, atteso ${expected}`).toBeLessThanOrEqual(tolerance);
}

// Valori attesi; quelli non indicati non sono verificati.
interface ExpectedStatus {
    latitude?: number;
    longitude?: number;
    altitude?: number;
    relativeSpeed?: number;
    absoluteSpeed?: number;
}

// Scarti ammessi sui valori dello stato: angoli [°], quota [km], moduli
// della velocità [km/h].
interface StatusTolerances {
    angle: number;
    altitude: number;
    speed: number;
}

// Precisione del volo (fino a 2700 s) e dello scivolamento.
const FLIGHT_TOLERANCES: StatusTolerances = {
    angle: ANGLE_TOLERANCE, altitude: ALTITUDE_TOLERANCE, speed: SPEED_TOLERANCE
};

// Confronta lo stato della simulazione con quello atteso.
function expectStatus(simulation: Simulation, expected: ExpectedStatus): void {
    expectStatusValues(statusOf(simulation), expected, FLIGHT_TOLERANCES);
}

// Confronta i valori dello stato "status" con quelli attesi, entro
// "tolerances".
function expectStatusValues(status: Partial<ParticleStatus>, expected: ExpectedStatus, tolerances: StatusTolerances): void {
    if (expected.latitude !== undefined) {
        expectWithin(status.latitudeDeg!, expected.latitude, tolerances.angle, "latitudine");
    }
    if (expected.longitude !== undefined) {
        // Differenza tra angoli circolari, in [-180°, +180°].
        const difference = Cesium.Math.toDegrees(
            Cesium.Math.negativePiToPi(Cesium.Math.toRadians(status.longitudeDeg! - expected.longitude))
        );
        const parallelScale = Math.cos(Cesium.Math.toRadians(status.latitudeDeg!));
        expectWithin(difference * parallelScale, 0, tolerances.angle, "scarto in longitudine");
    }
    if (expected.altitude !== undefined) {
        expectWithin(status.altitudeKm!, expected.altitude, tolerances.altitude, "quota");
    }
    if (expected.relativeSpeed !== undefined) {
        expectWithin(status.speedEcefKmh!, expected.relativeSpeed, tolerances.speed, "velocità relativa");
    }
    if (expected.absoluteSpeed !== undefined) {
        expectWithin(status.speedEciKmh!, expected.absoluteSpeed, tolerances.speed, "velocità assoluta");
    }
}

// Caso di riferimento: condizioni iniziali, istante [s] e stato atteso.
type ReferenceCase = [
    name: string, spherical: boolean, latitude: number, velocity: SimulationOptions,
    seconds: number, expected: ExpectedStatus
];

const SLIDING_CASES: ReferenceCase[] = [
    // Cerchio massimo; l'emisfero sud è speculare.
    ["sfera, ferma rispetto alla Terra a 45°", SPHERE, 45, relative(0), 2720.6,
        { latitude: 44.44, longitude: 9.93, altitude: 0, relativeSpeed: 165, absoluteSpeed: 1187 }],
    ["sfera, ferma rispetto alla Terra a -45°", SPHERE, -45, relative(0), 2720.6,
        { latitude: -44.44, longitude: 9.93, altitude: 0, relativeSpeed: 165, absoluteSpeed: 1187 }],
    // Ferma in ECI: la longitudine cala di ωt.
    ["sfera, ferma in ECI", SPHERE, 45, absolute(0), 62020.9,
        { latitude: 45, longitude: 110.87, altitude: 0 }],
    // Deviazione a destra nell'emisfero nord, a sinistra nell'emisfero sud.
    ["sfera, 1000 km/h verso Est a 45°", SPHERE, 45, relative(1000, EAST), 2720.6,
        { latitude: 43.13, longitude: 19.14, altitude: 0, relativeSpeed: 1045 }],
    ["sfera, 1000 km/h verso Est a -45°", SPHERE, -45, relative(1000, EAST), 2720.6,
        { latitude: -43.13, longitude: 19.14, altitude: 0, relativeSpeed: 1045 }],
    // Superficie quasi equipotenziale per gravità più forza centrifuga.
    ...[0, 45, -45, 90, -90].map((latitude): ReferenceCase => [
        `ellissoide, ferma rispetto alla Terra a ${latitude}°: immobile`, ELLIPSOID, latitude, relative(0), 62000,
        { latitude, longitude: START_LONGITUDE, altitude: 0, relativeSpeed: 0 }
    ]),
    // Moto inerziale, con la deriva dovuta alla variazione di 2ω·sin φ.
    ["ellissoide, 100 km/h verso Nord a 45°", ELLIPSOID, 45, relative(100), 62033,
        { latitude: 45.23, longitude: 9.56, altitude: 0, relativeSpeed: 100 }],
    // Oscillazione inerziale di raggio v/f, oraria nell'emisfero nord e
    // antioraria in quello sud. Per lo scivolamento la specifica non dà
    // tolleranze di posizione: il confronto della posizione è indicativo.
    ["ellissoide, 36 km/h verso Est a 45° e 160°", ELLIPSOID, 45, { longitude: 160, ...relative(36, EAST) }, 10000,
        { latitude: 44.571, longitude: 161.048, altitude: 0, relativeSpeed: 36, absoluteSpeed: 1213.3 }],
    ["ellissoide, 36 km/h verso Nord a -45° e 200°", ELLIPSOID, -45, { longitude: 200, ...relative(36) }, 10000,
        { latitude: -44.248, longitude: 199.412, altitude: 0, relativeSpeed: 36 }]
];

// Velocità assolute sotto e sopra la soglia del distacco, di circa lo 0.1%
// (i casi entro la tolleranza di ±2 km/h sono più avanti, in "soglia del
// distacco").
const DETACHMENT_CASES: ReferenceCase[] = [
    ["sfera, sotto la soglia", SPHERE, 0, absolute(28446.7), 2720.6, { altitude: 0 }],
    ["sfera, sopra la soglia", SPHERE, 0, absolute(28503.7), 2720.6, { altitude: 25.2 }],
    ["ellissoide, verso Nord dall'equatore, sotto la soglia", ELLIPSOID, 0, absolute(28358.6), 62000, { altitude: 0 }],
    ["ellissoide, verso Est sull'equatore, sotto la soglia", ELLIPSOID, 0, absolute(28454.0, EAST), 2730, { altitude: 0 }],
    ["ellissoide, verso Est sull'equatore, sopra la soglia", ELLIPSOID, 0, absolute(28511.0, EAST), 2730, { altitude: 25.3 }],
    // La soglia scende verso l'equatore: si stacca durante il moto.
    ["ellissoide, dal polo nord", ELLIPSOID, 90, absolute(28527.8), 2730, { latitude: -76.71, altitude: 44.5 }],
    // Sfera, sull'equatore verso Est: soglia √(GM/R) = 28475.2 km/h; sopra,
    // l'apogeo è verso metà orbita.
    ["sfera, 28550 km/h verso Est sull'equatore a 40°", SPHERE, 0, { longitude: 40, ...absolute(28550, EAST) }, 2600,
        { longitude: 212.593, altitude: 67.29, absoluteSpeed: 28251.6 }],
    ["sfera, 28400 km/h verso Est sull'equatore", SPHERE, 0, absolute(28400, EAST), 2600,
        { altitude: 0, absoluteSpeed: 28400 }],
    ["sfera, 28400 km/h verso Est sull'equatore, a lungo", SPHERE, 0, absolute(28400, EAST), 62000,
        { altitude: 0, absoluteSpeed: 28400 }],
    // Ellissoide, sull'equatore verso Est: soglia √(g_eq·a) = 28482.5 km/h.
    ["ellissoide, verso Est sull'equatore a 0° al 99.7% della soglia", ELLIPSOID, 0,
        { longitude: 0, ...absolute(0.997 * 28482.5, EAST) }, 2600, { altitude: 0 }],
    ["ellissoide, verso Est sull'equatore a 40° al 100.3% della soglia", ELLIPSOID, 0,
        { longitude: 40, ...relative(26893.536, EAST) }, 2600, { altitude: 77.30 }],
    // Ellissoide a 45°, al 99.8% della soglia locale: si stacca durante il
    // moto (l'istante del distacco non è verificato).
    ["ellissoide, verso Est a 45° e 50° al 99.8% della soglia", ELLIPSOID, 45,
        { longitude: 50, ...absolute(0.998 * 28519.3, EAST) }, 2700, { latitude: -43.768, longitude: 235.187 }],
    ["ellissoide, verso Sud a 45° e 60° al 99.8% della soglia", ELLIPSOID, 45,
        { longitude: 60, ...absolute(0.998 * 28471.4, 180) }, 2700, { latitude: -33.231, longitude: 228.719 }]
];

describe.each([
    ["scivolamento", SLIDING_CASES],
    ["soglia del distacco", DETACHMENT_CASES]
])("casi di riferimento: %s", function (title, cases) {
    it.each(cases)("%s", function (name, spherical, latitude, velocity, seconds, expected) {
        const simulation = createGrounded(spherical, latitude, velocity);
        advance(simulation, seconds);
        expectStatus(simulation, expected);
    });
});

// Traiettorie radenti: la posizione non ha un limite di scarto, ma energia
// meccanica e momento angolare lungo l'Asse polare (in ECI) sono costanti.
describe("casi di riferimento: traiettorie radenti", function () {
    const CASES: [
        name: string, spherical: boolean, latitude: number, velocity: SimulationOptions,
        energy: number, polarAngularMomentum: number
    ][] = [
        ["sfera, 28503.7 km/h verso Nord a 0°", SPHERE, 0, absolute(28503.7), -3.1220e7, 0],
        ["sfera, 28503.7 km/h verso Est a 30°", SPHERE, 30, absolute(28503.7, EAST), -3.1220e7, 4.376e10],
        ["sfera, 30000 km/h verso Est a 30°", SPHERE, 30, absolute(30000, EAST), -2.7843e7, 4.606e10],
        ["ellissoide, 28415.4 km/h verso Nord a 0°", ELLIPSOID, 0, absolute(28415.4), -3.1378e7, 0],
        ["ellissoide, 28511.0 km/h verso Est a 0°", ELLIPSOID, 0, absolute(28511.0, EAST), -3.1168e7, 5.051e10],
        ["ellissoide, 28527.8 km/h dal polo nord", ELLIPSOID, 90, absolute(28527.8), -3.1239e7, 0],
        ["ellissoide, 28490.8 km/h verso Est a 45°", ELLIPSOID, 45, absolute(28490.8, EAST), -3.1266e7, 3.575e10]
    ];

    it.each(CASES)("%s", function (name, spherical, latitude, velocity, energy, polarAngularMomentum) {
        expectConserved(createGrounded(spherical, latitude, velocity), CONSERVATION_DURATION, { energy, polarAngularMomentum });
    });
});

// Energia meccanica e componente del momento angolare lungo l'Asse polare
// di una particella, per unità di massa, in ECI.
function conservedQuantities(simulation: Simulation) {
    const particle = simulation.particles.items[0];
    const { position: p, velocity: v } = particle.state;
    return {
        energy: particle.mechanicalEnergy(simulation.earth.model),
        polarAngularMomentum: p.x * v.y - p.y * v.x
    };
}

// Verifica che, a ogni fotogramma fino a "seconds" (t = 0 compreso),
// energia e momento angolare lungo l'Asse polare restino entro le
// tolleranze dai valori "expected" (quelli iniziali se non indicati) e che
// la quota non sia mai negativa.
function expectConserved(
    simulation: Simulation, seconds: number, expected = conservedQuantities(simulation)
): void {
    let energyError = 0;
    let angularMomentumError = 0;
    let minAltitude = Infinity;
    const measure = (particle: Particle) => {
        const { energy, polarAngularMomentum } = conservedQuantities(simulation);
        energyError = Math.max(energyError, Math.abs(energy - expected.energy));
        angularMomentumError = Math.max(
            angularMomentumError, Math.abs(polarAngularMomentum - expected.polarAngularMomentum)
        );
        minAltitude = Math.min(minAltitude, particle.state.altitude);
    };
    measure(simulation.particles.items[0]);
    advance(simulation, seconds, measure);

    expect(energyError).toBeLessThanOrEqual(ENERGY_TOLERANCE);
    expect(angularMomentumError).toBeLessThanOrEqual(ANGULAR_MOMENTUM_TOLERANCE);
    expect(minAltitude).toBeGreaterThanOrEqual(-ZERO_ALTITUDE_ROUNDING);
}

// --------------------------------------------------
// Rimbalzi piccoli e frequenti (difetto D1)
// --------------------------------------------------

// Durata entro cui valgono le tolleranze di posizione e velocità del volo
// (Precisione del volo) [s].
const FLIGHT_PRECISION_DURATION = 2700;

// Massimo modulo dell'accelerazione di Coriolis che si scrive 0.0000 [m/s²].
const CORIOLIS_SHOWN_AS_ZERO = 0.00005;

describe("casi di riferimento: rimbalzi piccoli e frequenti", function () {
    // Massimo e minimo, su tutti i fotogrammi fino a "seconds", del valore
    // dello stato scelto da "read".
    function extremes(simulation: Simulation, seconds: number, read: (status: ParticleStatus) => number) {
        let max = -Infinity;
        let min = Infinity;
        advance(simulation, seconds, () => {
            const value = read(statusOf(simulation));
            max = Math.max(max, value);
            min = Math.min(min, value);
        });
        return { max, min };
    }

    it("ellissoide, 1 km/h verso l'alto a 45°: velocità relativa al massimo 1 km/h", function () {
        const simulation = createGrounded(ELLIPSOID, 45, { ecef: { magnitude: 1, elevationDeg: 90 } });
        const { max } = extremes(simulation, FLIGHT_PRECISION_DURATION, (status) => status.speedEcefKmh);
        expect(max).toBeLessThanOrEqual(1 + SPEED_TOLERANCE);
    });

    it.each([SPHERE, ELLIPSOID])("1 km/h verso l'alto a 45°: la quota non è mai negativa (Terra sferica: %s)", function (spherical) {
        const simulation = createGrounded(spherical, 45, { ecef: { magnitude: 1, elevationDeg: 90 } });
        let minAltitude = Infinity;
        advance(simulation, FLIGHT_PRECISION_DURATION, (particle) => {
            minAltitude = Math.min(minAltitude, particle.state.altitude);
        });
        expect(minAltitude).toBeGreaterThanOrEqual(-ZERO_ALTITUDE_ROUNDING);
    });

    // Sfera: con gravità centrale e urti radiali il moto in ECI è una serie
    // di archi identici lungo un cerchio massimo, come lo scivolamento da
    // fermo.
    it("sfera, 36 km/h verso l'alto a 45° e 20°: archi lungo il cerchio massimo", function () {
        const simulation = createSimulation({
            spherical: SPHERE, latitude: 45, longitude: 20, altitudeKm: 0, ecef: { magnitude: 36, elevationDeg: 90 }
        });
        advance(simulation, FLIGHT_PRECISION_DURATION);
        expectStatus(simulation, { latitude: 44.448, longitude: 19.929, relativeSpeed: 164.2, absoluteSpeed: 1186.6 });

        // Oltre 2700 s la Precisione del volo non fissa scarti: controllo
        // informativo, con le stesse tolleranze.
        advance(simulation, 10000);
        expectStatus(simulation, { latitude: 37.957, longitude: 16.952, relativeSpeed: 583.0 });
    });

    // Ellissoide: lancio verticale a 10 m/s, periodo del balzo 2v/g.
    it("ellissoide, 36 km/h verso l'alto a 45°: fase del balzo e posizione ferma", function () {
        const simulation = createGrounded(ELLIPSOID, 45, { ecef: { magnitude: 36, elevationDeg: 90 } });
        [[0.1, 32.5], [1.0, 0.7], [1234.5, 15.3]].forEach(([seconds, speed]) => {
            advance(simulation, seconds);
            expectWithin(statusOf(simulation).speedEcefKmh, speed, SPEED_TOLERANCE, `velocità relativa a ${seconds} s`);
        });
        advance(simulation, FLIGHT_PRECISION_DURATION);
        expectStatus(simulation, { latitude: 45, longitude: START_LONGITUDE });
    });

    // Energia e momento angolare lungo l'Asse polare restano quelli iniziali
    // nei voli con rimbalzi e nello scivolamento.
    it.each([
        ["sfera, 36 km/h verso l'alto a 45°", SPHERE, 45, { ecef: { magnitude: 36, elevationDeg: 90 } }],
        ["ellissoide, 36 km/h verso l'alto a 45°", ELLIPSOID, 45, { ecef: { magnitude: 36, elevationDeg: 90 } }],
        ["ellissoide, scivolamento a 36 km/h verso Est a 45°", ELLIPSOID, 45, relative(36, EAST)],
        ["ellissoide, scivolamento a 36 km/h verso Nord a -45°", ELLIPSOID, -45, relative(36)]
    ] as [string, boolean, number, SimulationOptions][])("%s: energia e momento angolare costanti fino a 10000 s", function (
        name, spherical, latitude, velocity
    ) {
        expectConserved(createGrounded(spherical, latitude, velocity), 10000);
    });

    it("ellissoide, 100 km/h verso Est con elevazione 1° a 45°: velocità relativa di circa 100 km/h", function () {
        const simulation = createGrounded(ELLIPSOID, 45, { ecef: { magnitude: 100, azimuthDeg: EAST, elevationDeg: 1 } });
        const { max, min } = extremes(simulation, 600, (status) => status.speedEcefKmh);
        expectWithin(max, 100, SPEED_TOLERANCE, "velocità relativa massima");
        expectWithin(min, 100, SPEED_TOLERANCE, "velocità relativa minima");
    });

    it("ellissoide, ferma rispetto alla Terra a 45°: dopo 5000 s è ancora ferma", function () {
        const simulation = createGrounded(ELLIPSOID, 45, relative(0));
        advance(simulation, 5000);
        expectStatus(simulation, { latitude: 45, relativeSpeed: 0, absoluteSpeed: 1186 });
    });

    it.each([45, -30, 70])("sfera, ferma rispetto alla Terra a %d°: percorre il cerchio massimo previsto", function (latitude) {
        // sin ψ(t) = sin ψ₀ · cos(v·t/R), con v = ωR·cos ψ₀ e ψ latitudine
        // geocentrica: tan ψ = (1 - e²)·tan φ.
        const { x: a, z: b } = Cesium.Ellipsoid.WGS84.radii;
        const flattening = (b * b) / (a * a); // 1 - e²
        const toGeocentric = (phi: number) => Math.atan(flattening * Math.tan(phi));
        const toGeodetic = (psi: number) => Math.atan(Math.tan(psi) / flattening);
        const psi0 = toGeocentric(Cesium.Math.toRadians(latitude));
        const speed = OMEGA * EARTH_RADIUS * Math.cos(psi0);

        const simulation = createGrounded(SPHERE, latitude, relative(0));
        advance(simulation, FLIGHT_PRECISION_DURATION, () => {
            const psi = Math.asin(Math.sin(psi0) * Math.cos(speed * simulation.time / EARTH_RADIUS));
            const expected = Cesium.Math.toDegrees(toGeodetic(psi));
            expectWithin(statusOf(simulation).latitudeDeg!, expected, ANGLE_TOLERANCE, `latitudine a ${simulation.time} s`);
        });
    });

    it("sfera, ferma rispetto alla Terra sull'equatore a quota geostazionaria: resta ferma", function () {
        const simulation = createSimulation({
            spherical: SPHERE, latitude: 0, longitude: START_LONGITUDE, altitudeKm: 35793.16, ...relative(0)
        });
        advance(simulation, FLIGHT_PRECISION_DURATION, () => {
            const status = statusOf(simulation);
            expectStatus(simulation, { longitude: START_LONGITUDE, relativeSpeed: 0, absoluteSpeed: 11069 });
            expect(status.coriolisMs2).toBeLessThan(CORIOLIS_SHOWN_AS_ZERO);
        });
    });

    it("sull'equatore, 5000 km/h verso Est: l'accelerazione di Coriolis orizzontale è nulla", function () {
        [SPHERE, ELLIPSOID].forEach((spherical) => {
            const simulation = createGrounded(spherical, 0, relative(5000, EAST));
            const { max } = extremes(simulation, FLIGHT_PRECISION_DURATION, (status) => status.coriolisMs2);
            expect(max).toBeLessThan(CORIOLIS_SHOWN_AS_ZERO);
        });
    });
});

// --------------------------------------------------
// Orologio di test: casi di riferimento della certificazione
// --------------------------------------------------

// Tolleranze dei casi con l'orologio di test: Precisione del volo più
// l'arrotondamento dei valori mostrati.
const TEST_CLOCK_TOLERANCES: StatusTolerances = {
    angle: ANGLE_TOLERANCE + 0.005, altitude: ALTITUDE_TOLERANCE + 0.05, speed: SPEED_TOLERANCE + 0.5
};

// ViewModel con l'orologio "clock" e una particella con le condizioni
// iniziali "options" (quota in km, velocità come in SimulationOptions).
function createViewModel(clock: TestSimulationClock | FakeClock, options: SimulationOptions) {
    const simulation = new Simulation();
    const vm = new SimulationViewModel(simulation, clock, new FakeGeolocation(), new FakeFiles());
    vm.setSphericalEarth(options.spherical ?? true);
    vm.particlesControl.add();
    vm.startPositionControl.change({
        latitudeDeg: options.latitude ?? 45, longitudeDeg: options.longitude ?? 7.1
    });
    vm.startPositionControl.setAltitude(options.altitudeKm ?? 0);
    const velocity = options.eci ? { system: "eci" as const, ...options.eci } : { system: "ecef" as const, ...options.ecef };
    const control = vm.velocityControls[velocity.system];
    control.setMagnitude(velocity.magnitude ?? 0);
    control.setAzimuth(velocity.azimuthDeg ?? 0);
    control.setElevation(velocity.elevationDeg ?? 0);
    return { simulation, vm };
}

// Porta il ViewModel con l'orologio di test all'istante "seconds" e
// restituisce lo stato mostrato.
function advanceTestClock(vm: SimulationViewModel, seconds: number) {
    vm.advance(seconds - vm.frame.seconds);
    expect(vm.frame.seconds).toBeCloseTo(seconds, 9);
    return vm.frame.status;
}

describe("orologio di test: casi di riferimento", function () {
    it("avanzamenti esatti e valori fuori dai limiti", function () {
        const { vm } = createViewModel(new TestSimulationClock(), {});
        const errors: (string | undefined)[] = [];
        vm.on("error", (message) => errors.push(message));
        const reached = [10, 2.36, 25, 0.1, 123.47, 7.33, 0.06].map((seconds) => {
            vm.advance(seconds);
            return Number(vm.frame.seconds.toFixed(1));
        });
        expect(reached).toEqual([10.0, 12.4, 37.4, 37.5, 161.0, 168.3, 168.4]);
        expect(errors.every((message) => message === undefined)).toBe(true);

        [0.04, 0, -1, 10000.1, 10000.06].forEach((seconds) => {
            errors.length = 0;
            vm.advance(seconds);
            expect(Number(vm.frame.seconds.toFixed(1))).toBe(168.4);
            expect(errors).toEqual(["L'avanzamento deve essere tra 0.1 e 10000 s."]);
        });
    });

    it("ferma su Terra sferica: cerchio massimo a velocità assoluta costante", function () {
        const { vm } = createViewModel(new TestSimulationClock(), { spherical: SPHERE });
        expectStatusValues(advanceTestClock(vm, 2700), {
            latitude: 44.448, longitude: 7.029, relativeSpeed: 164.1, absoluteSpeed: 1186.6
        }, TEST_CLOCK_TOLERANCES);

        // Oltre 2700 s la Precisione del volo non fissa scarti: controllo
        // informativo, con le stesse tolleranze, del moto di scivolamento.
        expectStatusValues(advanceTestClock(vm, 10000), {
            latitude: 37.957, longitude: 4.052, relativeSpeed: 582.9, absoluteSpeed: 1186.6
        }, TEST_CLOCK_TOLERANCES);
    });

    it("ferma su Terra ellissoidale: resta ferma fino a 2700 s", function () {
        const { vm } = createViewModel(new TestSimulationClock(), { spherical: ELLIPSOID });
        for (let t = 300; t <= 2700; t += 300) {
            expectStatusValues(advanceTestClock(vm, t), {
                latitude: 45, longitude: 7.1, relativeSpeed: 0
            }, TEST_CLOCK_TOLERANCES);
        }
    });

    it("balistico su Terra sferica: posizione e velocità, primo rimbalzo tra 900 e 1200 s", function () {
        const { simulation, vm } = createViewModel(new TestSimulationClock(), {
            spherical: SPHERE, ecef: { magnitude: 15000, azimuthDeg: EAST, elevationDeg: 60 }
        });
        // Istanti in cui la velocità lungo la normale passa da negativa a
        // positiva (rimbalzi), a ogni scatto dell'orologio.
        const bounces: number[] = [];
        let previousNormalSpeed = 0;
        vm.on("frame", ({ seconds }) => {
            const { velocity, normal } = simulation.particles.items[0].state;
            const normalSpeed = Cesium.Cartesian3.dot(velocity, normal);
            if (previousNormalSpeed < 0 && normalSpeed > 0) {
                bounces.push(seconds);
            }
            previousNormalSpeed = normalSpeed;
        });

        expectStatusValues(advanceTestClock(vm, 300), {
            latitude: 44.714, longitude: 13.928, altitude: 714.28, relativeSpeed: 7865.5, absoluteSpeed: 8984.6
        }, TEST_CLOCK_TOLERANCES);
        expectStatusValues(advanceTestClock(vm, 900), {
            latitude: 42.705, longitude: 25.980, altitude: 155.11, relativeSpeed: 13661.7, absoluteSpeed: 14340.9
        }, TEST_CLOCK_TOLERANCES);
        expect(bounces).toEqual([]);
        advanceTestClock(vm, 1200);
        expect(bounces).toHaveLength(1);
        expect(bounces[0]).toBeGreaterThan(900);
    });

    it("orbita equatoriale su Terra sferica: quasi circolare", function () {
        const { vm } = createViewModel(new TestSimulationClock(), {
            spherical: SPHERE, latitude: 0, longitude: 0, altitudeKm: 500, ...absolute(27420, EAST)
        });
        expectStatusValues(advanceTestClock(vm, 2629.4), {
            latitude: 0, longitude: 156.008, altitude: 500.39, relativeSpeed: 25614.6, absoluteSpeed: 27418.4
        }, TEST_CLOCK_TOLERANCES);

        // Oltre 2700 s: controllo informativo, con le stesse tolleranze.
        expectStatusValues(advanceTestClock(vm, 10000), {
            longitude: 233.316, altitude: 500.18
        }, TEST_CLOCK_TOLERANCES);
    });

    it("orbita inclinata su Terra ellissoidale: J2 e J4", function () {
        const { vm } = createViewModel(new TestSimulationClock(), {
            spherical: ELLIPSOID, latitude: 30, longitude: 10, altitudeKm: 300, ...absolute(27700, 60)
        });
        expectStatusValues(advanceTestClock(vm, 600), {
            latitude: 41.457, longitude: 54.943, altitude: 283.96, relativeSpeed: 26464.1, absoluteSpeed: 27776.3
        }, TEST_CLOCK_TOLERANCES);
        expectStatusValues(advanceTestClock(vm, 1500), {
            latitude: 19.927, longitude: 118.616, altitude: 217.15
        }, TEST_CLOCK_TOLERANCES);
        expectStatusValues(advanceTestClock(vm, 2700), {
            latitude: -31.083, longitude: 180.727, altitude: 177.29
        }, TEST_CLOCK_TOLERANCES);
    });

    // A parità di tempo simulato lo stato non dipende dall'orologio, entro
    // l'arrotondamento dei valori mostrati. L'orologio utente scatta a
    // intervalli irregolari di circa 10 s, come nell'applicazione.
    it.each([
        ["balistico su Terra sferica", 900, { spherical: SPHERE, ecef: { magnitude: 15000, azimuthDeg: EAST, elevationDeg: 60 } }],
        ["orbita inclinata su Terra ellissoidale", 2700,
            { spherical: ELLIPSOID, latitude: 30, longitude: 10, altitudeKm: 300, ...absolute(27700, 60) }]
    ] as [string, number, SimulationOptions][])("i due orologi danno lo stesso stato: %s", function (name, seconds, options) {
        const { vm: tested } = createViewModel(new TestSimulationClock(), options);
        const userClock = new FakeClock();
        const { vm: user } = createViewModel(userClock, options);
        user.togglePlay();
        for (let i = 0; userClock.seconds < seconds; i++) {
            userClock.tick(Math.min(userClock.seconds + 9.6 + 0.4 * (i % 3), seconds));
        }
        const { latitudeDeg, longitudeDeg, altitudeKm, speedEcefKmh, speedEciKmh } = user.frame.status;
        expectStatusValues(advanceTestClock(tested, seconds), {
            latitude: latitudeDeg, longitude: longitudeDeg, altitude: altitudeKm,
            relativeSpeed: speedEcefKmh, absoluteSpeed: speedEciKmh
        }, { angle: 0.005, altitude: 0.05, speed: 0.5 });
    });
});

// --------------------------------------------------
// Soglia del distacco (SIMULATION.md, "Distacco" e "Soglia del distacco")
// --------------------------------------------------

// Tolleranza della Soglia del distacco [km/h].
const DETACHMENT_THRESHOLD_TOLERANCE = 2;

// Soglia del distacco con la Terra sferica [km/h]: non dipende dal punto
// né dalla direzione.
const SPHERE_DETACHMENT_THRESHOLD = 28475;

// Soglia del distacco con la Terra ellissoidale [km/h], dalla tabella di
// SIMULATION.md: Latitudine [°], verso Est o Ovest, verso Nord o Sud.
const ELLIPSOID_DETACHMENT_THRESHOLDS: [latitude: number, eastWest: number, northSouth: number][] = [
    [0, 28482.5, 28387.0],
    [30, 28500.9, 28429.1],
    [45, 28519.3, 28471.4],
    [60, 28537.9, 28513.8],
    [90, 28556.4, 28556.4]
];

// Durata dopo la quale si guarda se la particella si è staccata [s]: due
// passi di integrazione, abbastanza pochi perché sull'ellissoide la
// velocità e la soglia non cambino in modo apprezzabile.
const DETACHMENT_CHECK_SECONDS = 4;

describe("soglia del distacco: Velocità assoluta orizzontale sulla superficie", function () {
    const WEST = 270;
    const SOUTH = 180;
    // [nome, Terra sferica, latitudine, azimuth della Velocità assoluta, soglia]
    const CASES: [string, boolean, number, number, number][] = [
        ...[0, 45, -60, 90].flatMap((latitude) => [NORTH, EAST].map((azimuth): [string, boolean, number, number, number] => [
            `sfera, ${latitude}°, azimuth ${azimuth}°`, SPHERE, latitude, azimuth, SPHERE_DETACHMENT_THRESHOLD
        ])),
        ...ELLIPSOID_DETACHMENT_THRESHOLDS.flatMap(([latitude, eastWest, northSouth]) => [
            [EAST, eastWest], [WEST, eastWest], [NORTH, northSouth], [SOUTH, northSouth]
        ].map(([azimuth, threshold]): [string, boolean, number, number, number] => [
            `ellissoide, ${latitude}°, azimuth ${azimuth}°`, ELLIPSOID, latitude, azimuth, threshold
        ]))
    ];

    it.each(CASES)("%s: sotto la soglia scivola, sopra si stacca", function (name, spherical, latitude, azimuth, threshold) {
        const below = createGrounded(spherical, latitude, absolute(threshold - DETACHMENT_THRESHOLD_TOLERANCE, azimuth));
        advance(below, DETACHMENT_CHECK_SECONDS);
        expect(below.particles.items[0].state.altitude).toBeLessThanOrEqual(ZERO_ALTITUDE_ROUNDING);

        const above = createGrounded(spherical, latitude, absolute(threshold + DETACHMENT_THRESHOLD_TOLERANCE, azimuth));
        advance(above, DETACHMENT_CHECK_SECONDS);
        expect(above.particles.items[0].state.altitude).toBeGreaterThan(ZERO_ALTITUDE_ROUNDING);
    });

    // SIMULATION.md, Scivolamento: il Riquadro di stato mostra Quota 0.0 km.
    it.each([
        ["sfera, ferma rispetto alla Terra a 45°", SPHERE, 45, relative(0)],
        ["sfera, sotto la soglia verso Est sull'equatore", SPHERE, 0, absolute(SPHERE_DETACHMENT_THRESHOLD - 2, EAST)],
        ["ellissoide, 1000 km/h verso Nord a 45°", ELLIPSOID, 45, relative(1000)],
        ["ellissoide, sotto la soglia verso Nord sull'equatore", ELLIPSOID, 0, absolute(28387.0 - 2)]
    ] as [string, boolean, number, SimulationOptions][])("%s: durante lo scivolamento la quota mostrata è 0.0 km", function (
        name, spherical, latitude, velocity
    ) {
        const simulation = createGrounded(spherical, latitude, velocity);
        // Mostrata con 1 cifra decimale, senza segno se è zero (vedi
        // PanelView): "0.0" per ogni valore entro mezza cifra da zero.
        advance(simulation, 2700, () => {
            expectWithin(statusOf(simulation).altitudeKm, 0, 0.05, `quota a ${simulation.time} s`);
        });
    });
});

// Casi misurati dal certificatore nell'app con l'orologio di test, con le
// quote calcolate da un'integrazione indipendente. Una particella a
// Longitudine 0° e Quota 0 km, con Velocità assoluta di Elevazione 0°.
describe("soglia del distacco: casi della certificazione con l'orologio di test", function () {
    // Il valore misurato concordava con quello atteso all'ultima cifra
    // mostrata (0.1 km): scarto ammesso di mezza cifra.
    const ALTITUDE_DIGIT_TOLERANCE = 0.05; // [km]
    const TIMES = [300, 600, 1000, 2530];  // [s]

    // [Terra sferica, Latitudine, Azimuth della Velocità assoluta, modulo
    // della Velocità assoluta [km/h], quote attese [km] agli istanti TIMES]
    const CASES: [boolean, number, number, number, number[]][] = [
        [SPHERE, 0, EAST, 28473.2, [0.0, 0.0, 0.0, 0.0]],
        [SPHERE, 0, EAST, 28477.2, [0.06, 0.24, 0.61, 1.79]],
        [SPHERE, 45, NORTH, 28473.2, [0.0, 0.0, 0.0, 0.0]],
        [SPHERE, 45, NORTH, 28477.2, [0.06, 0.24, 0.61, 1.79]],
        [ELLIPSOID, 0, EAST, 28480.5, [0.0, 0.0, 0.0, 0.0]],
        [ELLIPSOID, 0, EAST, 28484.5, [0.06, 0.24, 0.61, 1.80]],
        [ELLIPSOID, 45, EAST, 28517.3, [0.01, 0.46, 3.60, 34.10]],
        [ELLIPSOID, 45, EAST, 28521.3, [0.10, 0.87, 4.71, 37.69]]
    ];

    it.each(CASES)("Terra sferica: %s, Lat %d°, Az %d°, v ECI %d km/h", function (spherical, latitude, azimuth, speed, altitudes) {
        const { vm } = createViewModel(new TestSimulationClock(), {
            spherical, latitude, longitude: 0, altitudeKm: 0, ...absolute(speed, azimuth)
        });
        TIMES.forEach((seconds, i) => {
            const { altitudeKm } = advanceTestClock(vm, seconds);
            expectWithin(altitudeKm!, altitudes[i], ALTITUDE_DIGIT_TOLERANCE, `quota a ${seconds} s`);
        });
    });

    it("ellissoide, Lat 45°, Az 90°, v ECI 28521.3 km/h: Velocità ECI a 2530 s", function () {
        const { vm } = createViewModel(new TestSimulationClock(), {
            spherical: ELLIPSOID, latitude: 45, longitude: 0, altitudeKm: 0, ...absolute(28521.3, EAST)
        });
        expectWithin(advanceTestClock(vm, 2530).speedEciKmh!, 28353.6, SPEED_TOLERANCE, "velocità assoluta");
    });
});

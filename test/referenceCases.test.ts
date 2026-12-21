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
import type { Simulation } from "../src/model/simulation.ts";
import { ParticleViewModel, type ParticleStatus } from "../src/viewmodel/particleViewModel.ts";
import { EARTH_RADIUS } from "../src/model/earth.ts";
import { OMEGA } from "../src/model/rotationAxis.ts";
import { createSimulation, type SimulationOptions } from "./helpers.ts";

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

// Confronta lo stato della simulazione con quello atteso.
function expectStatus(simulation: Simulation, expected: ExpectedStatus): void {
    const status = statusOf(simulation);
    if (expected.latitude !== undefined) {
        expectWithin(status.latitudeDeg!, expected.latitude, ANGLE_TOLERANCE, "latitudine");
    }
    if (expected.longitude !== undefined) {
        // Differenza tra angoli circolari, in [-180°, +180°].
        const difference = Cesium.Math.toDegrees(
            Cesium.Math.negativePiToPi(Cesium.Math.toRadians(status.longitudeDeg! - expected.longitude))
        );
        const parallelScale = Math.cos(Cesium.Math.toRadians(status.latitudeDeg!));
        expectWithin(difference * parallelScale, 0, ANGLE_TOLERANCE, "scarto in longitudine");
    }
    if (expected.altitude !== undefined) {
        expectWithin(status.altitudeKm, expected.altitude, ALTITUDE_TOLERANCE, "quota");
    }
    if (expected.relativeSpeed !== undefined) {
        expectWithin(status.speedEcefKmh, expected.relativeSpeed, SPEED_TOLERANCE, "velocità relativa");
    }
    if (expected.absoluteSpeed !== undefined) {
        expectWithin(status.speedEciKmh, expected.absoluteSpeed, SPEED_TOLERANCE, "velocità assoluta");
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
        { latitude: 45.23, longitude: 9.56, altitude: 0, relativeSpeed: 100 }]
];

// Velocità assolute appena sotto e appena sopra la soglia del distacco.
const DETACHMENT_CASES: ReferenceCase[] = [
    ["sfera, sotto la soglia", SPHERE, 0, absolute(28446.7), 2720.6, { altitude: 0 }],
    ["sfera, sopra la soglia", SPHERE, 0, absolute(28503.7), 2720.6, { altitude: 25.2 }],
    ["ellissoide, verso Nord dall'equatore, sotto la soglia", ELLIPSOID, 0, absolute(28358.6), 62000, { altitude: 0 }],
    ["ellissoide, verso Est sull'equatore, sotto la soglia", ELLIPSOID, 0, absolute(28454.0, EAST), 2730, { altitude: 0 }],
    ["ellissoide, verso Est sull'equatore, sopra la soglia", ELLIPSOID, 0, absolute(28511.0, EAST), 2730, { altitude: 25.3 }],
    // La soglia scende verso l'equatore: si stacca durante il moto.
    ["ellissoide, dal polo nord", ELLIPSOID, 90, absolute(28527.8), 2730, { latitude: -76.71, altitude: 44.5 }]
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
        const simulation = createGrounded(spherical, latitude, velocity);

        // Scarti massimi e quota minima di tutto il moto, t = 0 compreso.
        let energyError = 0;
        let angularMomentumError = 0;
        let minAltitude = Infinity;
        const measure = (particle: Particle) => {
            const { position: p, velocity: v, altitude } = particle.state;
            const currentEnergy = particle.mechanicalEnergy(simulation.earth.model);
            energyError = Math.max(energyError, Math.abs(currentEnergy - energy));
            const currentAngularMomentum = p.x * v.y - p.y * v.x;
            angularMomentumError = Math.max(
                angularMomentumError, Math.abs(currentAngularMomentum - polarAngularMomentum)
            );
            minAltitude = Math.min(minAltitude, altitude);
        };
        measure(simulation.particles.items[0]);
        advance(simulation, CONSERVATION_DURATION, measure);

        expect(energyError).toBeLessThanOrEqual(ENERGY_TOLERANCE);
        expect(angularMomentumError).toBeLessThanOrEqual(ANGULAR_MOMENTUM_TOLERANCE);
        expect(minAltitude).toBeGreaterThanOrEqual(-ZERO_ALTITUDE_ROUNDING);
    });
});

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

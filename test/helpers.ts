// ============================================================
// Strumenti comuni ai test unitari.
// ============================================================

import * as Cesium from "cesium";
import type { BySystem } from "../src/geometry/referenceFrames.ts";
import { Earth } from "../src/model/earth.ts";
import type { VectorCoordinates } from "../src/model/localVector.ts";
import type { Particle } from "../src/model/particle.ts";
import { RotationAxis } from "../src/model/rotationAxis.ts";
import { SceneNode } from "../src/model/sceneNode.ts";
import { Simulation } from "../src/model/simulation.ts";
import {
    FileService, GeolocationService, PageVisibilityService, SimulationClock, type GeographicPosition
} from "../src/services/interfaces.ts";
import type { HandleControlOptions } from "../src/viewmodel/handleControl.ts";

// Scarto numerico ammesso su una quota nulla [m]: è quello con cui la
// simulazione considera la particella appoggiata alla superficie.
export const ZERO_ALTITUDE_ROUNDING = 1e-3;

// Condizioni iniziali della particella di prova e modello di Terra.
export interface SimulationOptions {
    latitude?: number;
    longitude?: number;
    altitudeKm?: number;
    ecef?: Partial<VectorCoordinates>;
    eci?: Partial<VectorCoordinates>;
    spherical?: boolean;
}

// Ambiente di prova di un controllo (vedi createControlContext).
export interface ControlContext {
    active: boolean;
    edits: number;
    notifications: number;
    options: HandleControlOptions;
}

// Riferimento indipendente dal modello per le trasformazioni tra ECI ed
// ECEF: rotazione attorno all'asse Z di -angle (ECI -> ECEF) o di
// +angle (ECEF -> ECI), con "angle" l'angolo di cui la Terra ha ruotato.
export function eciToEcef(vector: Cesium.Cartesian3, angle: number): Cesium.Cartesian3 {
    return Cesium.Matrix3.multiplyByVector(Cesium.Matrix3.fromRotationZ(-angle), vector, new Cesium.Cartesian3());
}

export function ecefToEci(vector: Cesium.Cartesian3, angle: number): Cesium.Cartesian3 {
    return eciToEcef(vector, -angle);
}

// Gerarchia minima della scena: { eci: World, ecef: Terra }.
export function createSystemNodes(): BySystem<SceneNode> & { ecef: Earth } {
    const world = new SceneNode();
    const rotationAxis = world.addChild(new RotationAxis());
    const earth = world.addChild(new Earth(rotationAxis));
    return { eci: world, ecef: earth };
}

// Condizioni iniziali note (quota 225 km se non indicata).
function configureParticle(particle: Particle, options: SimulationOptions): void {
    particle.startPosition.change({
        latitudeDeg: options.latitude ?? 45.0,
        longitudeDeg: options.longitude ?? 7.1,
        altitude: (options.altitudeKm ?? 225) * 1000
    });
    if (options.ecef) {
        particle.velocity.ecef.change(options.ecef);
    }
    if (options.eci) {
        particle.velocity.eci.change(options.eci);
    }
}

// Particella configurata e portata allo stato iniziale, inserita nella
// gerarchia della scena di una simulazione.
export function createParticle(options: SimulationOptions = {}): Particle {
    return createSimulation(options).particles.items[0];
}

// Simulazione con una particella configurata, a t = 0.
export function createSimulation(options: SimulationOptions = {}): Simulation {
    const simulation = new Simulation();
    simulation.earth.spherical = options.spherical ?? true;
    simulation.particles.add(simulation.createParticle());
    configureParticle(simulation.particles.items[0], options);
    simulation.reset();
    return simulation;
}

// FileService finto: "open()" restituisce "content" ("undefined" =
// annullato) e "save()" ricorda in "saved" il nome e il testo. Se "error" è
// definito le due operazioni falliscono con quell'errore.
export class FakeFiles extends FileService {
    content: string | undefined;
    saved: { name: string; text: string } | undefined;
    error: Error | undefined;

    override async open(): Promise<string | undefined> {
        this.#check();
        return this.content;
    }

    override async save(name: string, text: string): Promise<void> {
        this.#check();
        this.saved = { name, text };
    }

    #check(): void {
        if (this.error) {
            throw this.error;
        }
    }
}

// SimulationClock finto: il tempo cambia solo con "tick(seconds)", che
// avvisa gli ascoltatori come uno scatto dell'orologio.
export class FakeClock extends SimulationClock {
    #running = false;
    #seconds = 0;
    #listeners: (() => void)[] = [];
    #interruptionListeners: (() => void)[] = [];

    override get running(): boolean {
        return this.#running;
    }

    override set running(value: boolean) {
        this.#running = value;
    }

    override get seconds(): number {
        return this.#seconds;
    }

    override set seconds(value: number) {
        this.#seconds = value;
    }

    override onTick(listener: () => void): void {
        this.#listeners.push(listener);
    }

    override onInterrupted(listener: () => void): void {
        this.#interruptionListeners.push(listener);
    }

    // Sospensione del computer: l'orologio si ferma e avvisa.
    interrupt(): void {
        this.#running = false;
        this.#interruptionListeners.forEach((listener) => listener());
    }

    override reset(): void {
        this.seconds = 0;
    }

    // Scatto dell'orologio all'istante "seconds".
    tick(seconds: number): void {
        this.seconds = seconds;
        this.#listeners.forEach((listener) => listener());
    }
}

// GeolocationService finto: risponde con "position" (undefined = non
// disponibile).
export class FakeGeolocation extends GeolocationService {
    position: GeographicPosition | undefined;

    constructor(position?: GeographicPosition) {
        super();
        this.position = position;
    }

    override getCurrentPosition(): Promise<GeographicPosition | undefined> {
        return Promise.resolve(this.position);
    }
}

// PageVisibilityService finto: la pagina è nascosta con "hide()".
export class FakePageVisibility extends PageVisibilityService {
    #listeners: (() => void)[] = [];

    override onHidden(listener: () => void): void {
        this.#listeners.push(listener);
    }

    hide(): void {
        this.#listeners.forEach((listener) => listener());
    }
}

// Ambiente di prova per un controllo generico (CartesianControl,
// SphericalControl o ListControl): "options" sono le opzioni da passare al controllo,
// "active" la condizione di attivazione, "edits" e "notifications" i
// conteggi di modifiche e notifiche.
export function createControlContext(): ControlContext {
    const context: ControlContext = {
        active: true,
        edits: 0,
        notifications: 0,
        options: {
            isActive: () => context.active,
            edit: (change) => {
                context.edits++;
                change();
            },
            notify: () => {
                context.notifications++;
            }
        }
    };
    return context;
}

// ============================================================
// Strumenti comuni ai test unitari.
// ============================================================

import * as Cesium from "cesium";
import { Earth } from "../src/model/earth.js";
import { RotationAxis } from "../src/model/rotationAxis.js";
import { SceneNode } from "../src/model/sceneNode.js";
import { Simulation } from "../src/model/simulation.js";
import { FileService } from "../src/services/interfaces.js";

// Riferimento indipendente dal modello per le trasformazioni tra ECI ed
// ECEF: rotazione attorno all'asse Z di -angle (ECI -> ECEF) o di
// +angle (ECEF -> ECI), con "angle" l'angolo di cui la Terra ha ruotato.
export function eciToEcef(vector, angle) {
    return Cesium.Matrix3.multiplyByVector(Cesium.Matrix3.fromRotationZ(-angle), vector, new Cesium.Cartesian3());
}

export function ecefToEci(vector, angle) {
    return eciToEcef(vector, -angle);
}

// Gerarchia minima della scena: { eci: World, ecef: Terra }.
export function createSystemNodes() {
    const world = new SceneNode();
    const rotationAxis = world.addChild(new RotationAxis());
    const earth = world.addChild(new Earth(rotationAxis));
    return { eci: world, ecef: earth };
}

// Condizioni iniziali note (quota 225 km se non indicata).
function configureParticle(particle, options) {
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
export function createParticle(options = {}) {
    return createSimulation(options).particles.selected;
}

// Simulazione con una particella configurata, a t = 0.
export function createSimulation(options = {}) {
    const simulation = new Simulation();
    simulation.earth.spherical = options.spherical ?? true;
    simulation.particles.add(simulation.createParticle());
    configureParticle(simulation.particles.selected, options);
    simulation.reset();
    return simulation;
}

// FileService finto: "open()" restituisce "content" ("undefined" =
// annullato) e "save()" ricorda in "saved" il nome e il testo. Se "error" è
// definito le due operazioni falliscono con quell'errore.
export class FakeFiles extends FileService {
    content = undefined;
    saved = undefined;
    error = undefined;

    async open() {
        this.#check();
        return this.content;
    }

    async save(name, text) {
        this.#check();
        this.saved = { name, text };
    }

    #check() {
        if (this.error) {
            throw this.error;
        }
    }
}

// Ambiente di prova per un controllo generico (CartesianControl,
// SphericalControl o ListControl): "options" sono le opzioni da passare al controllo,
// "active" la condizione di attivazione, "edits" e "notifications" i
// conteggi di modifiche e notifiche.
export function createControlContext() {
    const context = { active: true, edits: 0, notifications: 0 };
    context.options = {
        isActive: () => context.active,
        edit: (change) => {
            context.edits++;
            change();
        },
        notify: () => {
            context.notifications++;
        }
    };
    return context;
}

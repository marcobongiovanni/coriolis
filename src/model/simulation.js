// ============================================================
// simulation.js — Modello: particelle che si muovono attorno alla
// Terra in rotazione, senza interagire tra loro.
//
// Contiene ciò che è comune a tutte le particelle: la gerarchia della
// scena, il tempo simulato, l'integrazione e gli urti. Lo stato e le
// condizioni iniziali di ogni particella sono in Particle; i metodi di
// integrazione ricevono la particella su cui agire.
//
// Gerarchia della scena (padre -> figli, vedi SceneNode):
//   World (radice, coordinate ECI)
//     -> Terra (coordinate ECEF, contiene il modello di Terra attivo)
//          -> Telecamera ECEF
//          -> per ogni particella: terna locale relativa, traiettoria
//             relativa, freccia della velocità relativa, freccia
//             dell'accelerazione di Coriolis, maniglia della posizione,
//             maniglia della velocità relativa
//     -> asse di rotazione
//     -> Telecamera ECI
//     -> per ogni particella: la particella, terna locale assoluta,
//        traiettoria assoluta, freccia della velocità assoluta, maniglia
//        della velocità assoluta
// Le telecamere non partecipano alla dinamica.
//
// Non dipende dal livello di presentazione (né Viewer, né DOM, né
// orologio di Cesium): usa solo le classi matematiche di Cesium, quindi
// funziona sia nel browser sia in Node, dove la provano i test unitari.
//
// - Dinamica calcolata nel sistema inerziale ECI.
// - Integrazione Velocity Verlet a passo variabile (<= MAX_PHYSICS_STEP)
//   con ricerca dell'istante esatto di contatto.
// - Scivolamento senza attrito di una particella appoggiata alla
//   superficie, finché non è così veloce da staccarsi.
// - Urto elastico e senza attrito lungo la normale della superficie del
//   modello di Terra scelto (vedi earth.js).
// ============================================================

import * as Cesium from "cesium";
import { bySystem } from "../geometry/referenceFrames.js";
import { pointAlong, tangentialComponent } from "../geometry/vectors.js";
import { Camera } from "./camera.js";
import { ControlledPoint } from "./controlledPoint.js";
import { Earth } from "./earth.js";
import { Particle } from "./particle.js";
import { freePositionNear } from "./particlePlacement.js";
import { RotationAxis } from "./rotationAxis.js";
import { SceneNode } from "./sceneNode.js";
import { SelectableList } from "./selectableList.js";

const MAX_PHYSICS_STEP = 2;           // Passo massimo di integrazione [s]
const MAX_SUBSTEPS = 20000;           // Limite di sicurezza per chiamata
const MAX_CONTACTS_PER_STEP = 5;      // Urti risolti in un singolo passo
const CONTACT_BISECTIONS = 40;        // Iterazioni per l'istante di contatto

// Una particella è appoggiata alla superficie se la quota e la velocità
// normale sono nulle, a meno degli errori di arrotondamento.
const RESTING_HEIGHT = 1e-3;          // [m]
const RESTING_SPEED = 1e-3;           // [m/s]

// Posizione predefinita finché il browser non fornisce la posizione
// geografica del PC.
const DEFAULT_START_POSITION = { latitudeDeg: 45.0, longitudeDeg: 7.1, altitude: 0 };

export class Simulation {
    // Radice della gerarchia della scena (coordinate ECI).
    world = new SceneNode();

    rotationAxis = new RotationAxis();

    // Terra: nodo ECEF con il modello usato da gravità e urti.
    earth = new Earth(this.rotationAxis);

    // Posizione iniziale della particella che si aggiunge quando non ce ne
    // sono altre.
    defaultPosition = new ControlledPoint(DEFAULT_START_POSITION);

    // Particelle, di cui una selezionata. I nodi di ognuna sono nella
    // gerarchia della scena finché la particella è nell'insieme.
    particles = new SelectableList("Particella", {
        onAdd: (particle) => this.#forEachNode(particle, (parent, node) => parent.addChild(node)),
        onRemove: (particle) => this.#forEachNode(particle, (parent, node) => parent.removeChild(node))
    });

    // Telecamere ECI (figlia di World) ed ECEF (figlia della Terra). Il
    // reset non le sposta.
    cameras = bySystem(() => new Camera());

    time = 0; // Istante simulato a cui si riferisce lo stato [s]

    #scratch = {
        accel0: new Cesium.Cartesian3(),
        accel1: new Cesium.Cartesian3(),
        temp: new Cesium.Cartesian3(),
        normal: new Cesium.Cartesian3(),
        savedPosition: new Cesium.Cartesian3(),
        savedVelocity: new Cesium.Cartesian3()
    };

    constructor() {
        this.#buildScene();
        this.reset();
    }

    // Costruisce la parte della gerarchia della scena comune a tutte le
    // particelle (vedi l'intestazione del file).
    #buildScene() {
        const { world, earth, cameras } = this;
        world.addChild(earth);
        world.addChild(this.rotationAxis);
        world.addChild(cameras.eci);
        earth.addChild(cameras.ecef);
    }

    // Chiama action(parent, node) per ogni nodo della scena della
    // particella, con il padre che gli spetta.
    #forEachNode(particle, action) {
        const { eci, ecef } = particle.sceneNodes;
        eci.forEach((node) => action(this.world, node));
        ecef.forEach((node) => action(this.earth, node));
    }

    // --------------------------------------------------
    // PARTICELLE
    // --------------------------------------------------

    // Nuova particella, ferma rispetto alla Terra, da aggiungere a
    // "particles". "position": posizione iniziale (coordinate di
    // ControlledPoint).
    createParticle(position = this.#nextPosition()) {
        return new Particle(this.rotationAxis, position);
    }

    // Posizione iniziale della prossima particella: accanto a quella
    // selezionata o, se non ce ne sono, la posizione predefinita.
    #nextPosition() {
        const { selected, items } = this.particles;
        return selected
            ? freePositionNear(selected, items, this.earth.model)
            : this.defaultPosition.coordinates;
    }

    // Terna locale, con origine nel centro della sfera, di una particella
    // nella posizione predefinita a t = 0 (in quell'istante le sue
    // coordinate ECI ed ECEF coincidono). Non dipende dalle particelle
    // presenti.
    defaultStartFrame() {
        const particle = new Particle(this.rotationAxis, this.defaultPosition.coordinates);
        particle.reset(this.earth.model);
        return particle.startFrames.ecef;
    }

    // --------------------------------------------------
    // TEMPO
    // --------------------------------------------------

    // Riporta la simulazione a t = 0, applicando le condizioni iniziali
    // correnti (modello di Terra e particelle).
    reset() {
        this.particles.items.forEach((particle) => particle.reset(this.earth.model));
        this.time = 0;
    }

    // Porta lo stato esattamente all'istante "target" [s simulati]. È
    // idempotente: chiamata più volte con lo stesso istante integra una
    // sola volta. Un istante precedente riparte da t = 0.
    advanceTo(target) {
        if (target < this.time) {
            this.reset();
        }

        const remaining = target - this.time;
        if (remaining <= 0) {
            return;
        }

        const n = Math.min(Math.ceil(remaining / MAX_PHYSICS_STEP), MAX_SUBSTEPS);
        const h = remaining / n;
        this.particles.items.forEach((particle) => {
            for (let i = 0; i < n; i++) {
                this.#step(particle, h, 0);
            }
            particle.updateDerivedState(this.earth.model);
            particle.recordTrajectory(target);
        });
        this.time = target;
    }

    // --------------------------------------------------
    // INTEGRAZIONE, URTI E SCIVOLAMENTO
    // --------------------------------------------------

    // Vero se la particella compenetra la superficie e si sta ancora
    // avvicinando (dopo il rimbalzo la velocità normale è positiva).
    #isCollidingInward(particle) {
        const n = this.#scratch.normal;
        const c = particle.clearance(this.earth.model, n);
        if (!Cesium.defined(c) || c >= 0) {
            return false;
        }
        return Cesium.Cartesian3.dot(particle.state.velocity, n) < 0;
    }

    // Vero se la particella è appoggiata alla superficie: la tocca e non
    // ha velocità lungo la normale.
    #isResting(particle) {
        const n = this.#scratch.normal;
        const c = particle.clearance(this.earth.model, n);
        return Cesium.defined(c) && Math.abs(c) < RESTING_HEIGHT &&
            Math.abs(Cesium.Cartesian3.dot(particle.state.velocity, n)) < RESTING_SPEED;
    }

    // Urto elastico senza attrito: inverte la componente normale della
    // velocità rispetto alla superficie nel punto di contatto.
    #reflectVelocity(particle) {
        const n = this.#scratch.normal;
        const v = particle.state.velocity;
        particle.clearance(this.earth.model, n);
        const vn = Cesium.Cartesian3.dot(v, n);
        if (vn < 0) {
            Cesium.Cartesian3.subtract(
                v, Cesium.Cartesian3.multiplyByScalar(n, 2 * vn, this.#scratch.temp), v
            );
        }
    }

    // Salva posizione e velocità della particella, per ripetere un passo
    // con durata diversa (ricerca dell'istante di contatto).
    #saveState(particle) {
        Cesium.Cartesian3.clone(particle.state.position, this.#scratch.savedPosition);
        Cesium.Cartesian3.clone(particle.state.velocity, this.#scratch.savedVelocity);
    }

    // Ripristina lo stato salvato da #saveState().
    #restoreState(particle) {
        Cesium.Cartesian3.clone(this.#scratch.savedPosition, particle.state.position);
        Cesium.Cartesian3.clone(this.#scratch.savedVelocity, particle.state.velocity);
    }

    // Un passo di moto libero, corretto se a fine passo c'è
    // compenetrazione:
    // - una particella che era appoggiata alla superficie scivola (se
    //   invece il moto libero la porta fuori, si è staccata);
    // - le altre urtano: si cerca per bisezione l'istante del contatto, si
    //   integra fino a lì, si riflette la velocità e si integra il tempo
    //   rimanente.
    #step(particle, h, contacts) {
        const resting = this.#isResting(particle);
        this.#saveState(particle);
        this.#verletStep(particle, h);

        if (!this.#isCollidingInward(particle)) {
            return;
        }
        if (resting) {
            this.#restoreState(particle);
            this.#slideStep(particle, h);
            return;
        }
        if (contacts >= MAX_CONTACTS_PER_STEP) {
            return;
        }

        let lo = 0;
        let hi = h;
        for (let i = 0; i < CONTACT_BISECTIONS; i++) {
            const mid = 0.5 * (lo + hi);
            this.#restoreState(particle);
            this.#verletStep(particle, mid);
            if (this.#isCollidingInward(particle)) {
                hi = mid;
            } else {
                lo = mid;
            }
        }

        this.#restoreState(particle);
        this.#verletStep(particle, hi);
        this.#reflectVelocity(particle);

        if (h - hi > 0) {
            this.#step(particle, h - hi, contacts + 1);
        }
    }

    // Velocity Verlet:
    //   p += v·h + ½·a0·h²
    //   v += ½·(a0 + a1)·h
    #verletStep(particle, h) {
        const C3 = Cesium.Cartesian3;
        const earthModel = this.earth.model;
        const p = particle.state.position;
        const v = particle.state.velocity;
        const temp = this.#scratch.temp;

        const a0 = earthModel.gravity(p, this.#scratch.accel0);
        C3.add(p, C3.multiplyByScalar(v, h, temp), p);
        C3.add(p, C3.multiplyByScalar(a0, 0.5 * h * h, temp), p);

        const a1 = earthModel.gravity(p, this.#scratch.accel1);
        C3.add(v, C3.multiplyByScalar(C3.add(a0, a1, temp), 0.5 * h, temp), v);
    }

    // Velocity Verlet vincolato alla superficie, senza attrito: agisce solo
    // la componente tangente della gravità. La posizione è riportata sulla
    // superficie e la velocità sul piano tangente, senza cambiarne il
    // modulo: la reazione della superficie non compie lavoro.
    #slideStep(particle, h) {
        const C3 = Cesium.Cartesian3;
        const earthModel = this.earth.model;
        const { position: p, velocity: v } = particle.state;
        const { accel0, accel1, normal: n, temp } = this.#scratch;

        particle.clearance(earthModel, n);
        const a0 = tangentialComponent(earthModel.gravity(p, accel0), n, accel0);
        C3.add(v, C3.multiplyByScalar(a0, 0.5 * h, temp), v); // Velocità a metà passo
        C3.add(p, C3.multiplyByScalar(v, h, temp), p);

        pointAlong(p, n, -particle.clearance(earthModel, n), temp);
        C3.clone(temp, p);

        const speed = C3.magnitude(v);
        tangentialComponent(v, n, v);
        if (speed > 0) {
            C3.multiplyByScalar(v, speed / C3.magnitude(v), v);
        }
        const a1 = tangentialComponent(earthModel.gravity(p, accel1), n, accel1);
        C3.add(v, C3.multiplyByScalar(a1, 0.5 * h, temp), v);
    }
}

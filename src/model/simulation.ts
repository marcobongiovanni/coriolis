// ============================================================
// simulation.ts — Modello: particelle che si muovono attorno alla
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
//          -> per ogni particella: terna locale relativa, traiettoria
//             relativa, velocità relativa, accelerazione di Coriolis
//     -> asse di rotazione
//     -> per ogni particella: la particella, terna locale assoluta,
//        traiettoria assoluta, velocità assoluta
//
// Non dipende dal livello di presentazione (né Viewer, né DOM, né
// orologio di Cesium): usa solo le classi matematiche di Cesium, quindi
// funziona sia nel browser sia in Node, dove la provano i test unitari.
//
// - Dinamica calcolata nel sistema inerziale ECI.
// - Integrazione Velocity Verlet a passo variabile (<= MAX_PHYSICS_STEP)
//   con ricerca dell'istante esatto di contatto.
// - Scivolamento senza attrito di una particella appoggiata alla
//   superficie, finché la sua velocità non supera la soglia del distacco
//   √(g_n·ρ) (vedi #step).
// - Urto elastico e senza attrito lungo la normale della superficie del
//   modello di Terra scelto (vedi earth.ts).
// ============================================================

import * as Cesium from "cesium";
import { pointAlong, tangentialComponent } from "../geometry/vectors.ts";
import { Earth } from "./earth.ts";
import type { EnuFrame } from "./enuFrame.ts";
import { GeographicPoint, type PointCoordinates } from "./geographicPoint.ts";
import { NumberedList } from "./numberedList.ts";
import { Particle } from "./particle.ts";
import { RotationAxis } from "./rotationAxis.ts";
import { SceneNode } from "./sceneNode.ts";

const MAX_PHYSICS_STEP = 2;           // Passo massimo di integrazione [s]
const MAX_SUBSTEPS = 20000;           // Limite di sicurezza per chiamata
const CONTACT_BISECTIONS = 40;        // Iterazioni per l'istante di contatto

// Una particella è appoggiata alla superficie se la quota e la velocità
// normale sono nulle, a meno degli errori di arrotondamento.
const RESTING_HEIGHT = 1e-3;          // [m]
const RESTING_SPEED = 1e-3;           // [m/s]

// Posizione predefinita finché il browser non fornisce la posizione
// geografica del PC.
const DEFAULT_START_POSITION: PointCoordinates = { latitudeDeg: 45.0, longitudeDeg: 7.1, altitude: 0 };

export class Simulation {
    // Radice della gerarchia della scena (coordinate ECI).
    world = new SceneNode();

    rotationAxis = new RotationAxis();

    // Terra: nodo ECEF con il modello usato da gravità e urti.
    earth = new Earth(this.rotationAxis);

    // Posizione iniziale della particella che si aggiunge quando non ce ne
    // sono altre.
    defaultPosition = new GeographicPoint(DEFAULT_START_POSITION);

    // Particelle. I nodi di ognuna sono nella gerarchia della scena finché
    // la particella è nell'insieme.
    particles = new NumberedList<Particle>({
        onAdd: (particle) => this.#forEachNode(particle, (parent, node) => parent.addChild(node)),
        onRemove: (particle) => this.#forEachNode(particle, (parent, node) => parent.removeChild(node))
    });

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
    #buildScene(): void {
        this.world.addChild(this.earth);
        this.world.addChild(this.rotationAxis);
    }

    // Chiama action(parent, node) per ogni nodo della scena della
    // particella, con il padre che gli spetta.
    #forEachNode(particle: Particle, action: (parent: SceneNode, node: SceneNode) => void): void {
        const { eci, ecef } = particle.sceneNodes;
        eci.forEach((node) => action(this.world, node));
        ecef.forEach((node) => action(this.earth, node));
    }

    // --------------------------------------------------
    // PARTICELLE
    // --------------------------------------------------

    // Nuova particella, ferma rispetto alla Terra, da aggiungere a
    // "particles". "position": posizione iniziale (coordinate di
    // GeographicPoint), quella predefinita se non è indicata.
    createParticle(position: Partial<PointCoordinates> = this.defaultPosition.coordinates) {
        return new Particle(this.rotationAxis, position);
    }

    // Terna locale, con origine nella particella, di una particella nella
    // posizione predefinita a t = 0 (in quell'istante le sue coordinate ECI
    // ed ECEF coincidono). Non dipende dalle particelle presenti.
    defaultStartFrame(): EnuFrame {
        const particle = new Particle(this.rotationAxis, this.defaultPosition.coordinates);
        particle.reset(this.earth.model);
        return particle.startFrames.ecef;
    }

    // --------------------------------------------------
    // TEMPO
    // --------------------------------------------------

    // Riporta la simulazione a t = 0, applicando le condizioni iniziali
    // correnti (modello di Terra e particelle).
    reset(): void {
        this.particles.items.forEach((particle) => particle.reset(this.earth.model));
        this.time = 0;
    }

    // Porta lo stato esattamente all'istante "target" [s simulati]. È
    // idempotente: chiamata più volte con lo stesso istante integra una
    // sola volta. Un istante precedente riparte da t = 0.
    advanceTo(target: number): void {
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
                this.#step(particle, h);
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
    #isCollidingInward(particle: Particle): boolean {
        const n = this.#scratch.normal;
        const c = particle.clearance(this.earth.model, n);
        if (!Cesium.defined(c) || c >= 0) {
            return false;
        }
        return Cesium.Cartesian3.dot(particle.state.velocity, n) < 0;
    }

    // Vero se la particella è appoggiata alla superficie: la tocca e non
    // ha velocità lungo la normale.
    #isResting(particle: Particle): boolean {
        const n = this.#scratch.normal;
        const c = particle.clearance(this.earth.model, n);
        return Cesium.defined(c) && Math.abs(c) < RESTING_HEIGHT &&
            Math.abs(Cesium.Cartesian3.dot(particle.state.velocity, n)) < RESTING_SPEED;
    }

    // Urto elastico senza attrito: inverte la componente normale della
    // velocità rispetto alla superficie nel punto di contatto.
    #reflectVelocity(particle: Particle): void {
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
    #saveState(particle: Particle): void {
        Cesium.Cartesian3.clone(particle.state.position, this.#scratch.savedPosition);
        Cesium.Cartesian3.clone(particle.state.velocity, this.#scratch.savedVelocity);
    }

    // Ripristina lo stato salvato da #saveState().
    #restoreState(particle: Particle): void {
        Cesium.Cartesian3.clone(this.#scratch.savedPosition, particle.state.position);
        Cesium.Cartesian3.clone(this.#scratch.savedVelocity, particle.state.velocity);
    }

    // Un passo di moto libero di durata "h", corretto se a fine passo c'è
    // compenetrazione:
    // - una particella che era appoggiata alla superficie scivola (se
    //   invece il moto libero la porta fuori, si è staccata). In un passo
    //   la particella libera scende di ½·g_n·h² lungo la normale, mentre la
    //   superficie, nella direzione del moto, scende di ½·(v²/ρ)·h²: il
    //   moto libero la porta fuori solo se v > √(g_n·ρ), la soglia del
    //   distacco nel punto e nella direzione del moto correnti;
    // - le altre urtano: si cerca l'istante del contatto, si integra fino a
    //   lì, si riflette la velocità lungo la normale e si riprende dal punto
    //   di contatto per il tempo che avanza. Si ripete per ogni urto
    //   successivo, quanti che siano, fino alla fine del passo: lo stato
    //   finale non ha mai quota negativa.
    #step(particle: Particle, h: number): void {
        let remaining = h;
        while (remaining > 0) {
            const resting = this.#isResting(particle);
            this.#saveState(particle);
            this.#verletStep(particle, remaining);

            if (!this.#isCollidingInward(particle)) {
                return;
            }
            this.#restoreState(particle);
            if (resting) {
                this.#slideStep(particle, remaining);
                return;
            }

            const contact = this.#contactTime(particle, remaining);
            this.#verletStep(particle, contact);
            this.#reflectVelocity(particle);
            remaining -= contact;
        }
    }

    // Istante del primo contatto con la superficie entro "h" dallo stato
    // corrente, trovato per bisezione; lo stato resta quello di partenza.
    // È l'estremo dell'intervallo in cui la particella ha appena iniziato a
    // compenetrare la superficie, quindi è sempre maggiore di zero e il
    // passo avanza.
    #contactTime(particle: Particle, h: number): number {
        this.#saveState(particle);
        let lo = 0;
        let hi = h;
        for (let i = 0; i < CONTACT_BISECTIONS; i++) {
            const mid = 0.5 * (lo + hi);
            this.#verletStep(particle, mid);
            if (this.#isCollidingInward(particle)) {
                hi = mid;
            } else {
                lo = mid;
            }
            this.#restoreState(particle);
        }
        return hi;
    }

    // Velocity Verlet:
    //   p += v·h + ½·a0·h²
    //   v += ½·(a0 + a1)·h
    #verletStep(particle: Particle, h: number): void {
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
    #slideStep(particle: Particle, h: number): void {
        const C3 = Cesium.Cartesian3;
        const earthModel = this.earth.model;
        const { position: p, velocity: v } = particle.state;
        const { accel0, accel1, normal: n, temp } = this.#scratch;

        particle.clearance(earthModel, n);
        const a0 = tangentialComponent(earthModel.gravity(p, accel0), n, accel0);
        C3.add(v, C3.multiplyByScalar(a0, 0.5 * h, temp), v); // Velocità a metà passo
        C3.add(p, C3.multiplyByScalar(v, h, temp), p);

        pointAlong(p, n, -particle.clearance(earthModel, n)!, temp);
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

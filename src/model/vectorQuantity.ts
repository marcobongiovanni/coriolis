// ============================================================
// vectorQuantity.ts — Grandezza vettoriale di una particella (per esempio
// la velocità), applicata nel punto in cui si trova. Nella scena è raffigurata da
// una freccia.
//
// È un nodo della scena: il padre stabilisce rispetto a quale sistema
// è misurata la grandezza (World: spazio inerziale, Terra: ECEF).
// L'origine del nodo segue la posizione della particella; gli assi sono
// quelli del padre. La grandezza è calcolata dallo stato corrente
// della particella con la funzione "quantity(state, result)", che
// restituisce le componenti nelle coordinate della particella (ECI).
// ============================================================

import * as Cesium from "cesium";
import type { PlacedVector } from "../geometry/vectors.ts";
import type { Particle, ParticleState } from "./particle.ts";
import { SceneNode } from "./sceneNode.ts";

// Funzione che ricava la grandezza dallo stato della particella: componenti
// nelle coordinate della particella, scritte in "result".
export type QuantityFunction = (state: ParticleState, result: Cesium.Cartesian3) => Cesium.Cartesian3;

export class VectorQuantity extends SceneNode {
    #particle: Particle; // Particella a cui appartiene la grandezza
    #quantity: QuantityFunction;

    // "particle": particella, letta a ogni richiesta; "quantity":
    // funzione che ne ricava la grandezza.
    constructor(particle: Particle, quantity: QuantityFunction) {
        super();
        this.#particle = particle;
        this.#quantity = quantity;
    }

    // Origine nel sistema del padre: posizione della particella nello
    // stato corrente.
    localPosition(seconds: number, result = new Cesium.Cartesian3()) {
        const particle = this.#particle;
        return particle.pointTo(this.parent!, seconds, particle.state.position, result);
    }

    // Componenti nelle coordinate del nodo, all'istante "seconds"
    // dello stato corrente della particella.
    value(seconds: number, result = new Cesium.Cartesian3()) {
        const particle = this.#particle;
        this.#quantity(particle.state, result);
        return particle.vectorTo(this, seconds, result, result);
    }

    // Origine e vettore nelle coordinate del nodo "node" all'istante
    // "seconds" (copie).
    expressedIn(node: SceneNode, seconds: number): PlacedVector {
        return {
            position: this.positionIn(node, seconds),
            vector: this.vectorTo(node, seconds, this.value(seconds))
        };
    }
}

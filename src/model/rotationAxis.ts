// ============================================================
// rotationAxis.ts — Asse di rotazione terrestre, figlio di World.
//
// Unica definizione della rotazione terrestre: la Terra ruota attorno
// a questo asse (vedi Earth); velocità di trascinamento, velocità
// relativa e accelerazione di Coriolis si calcolano da qui. La direzione
// è l'asse Z del nodo (posa identità: asse Z di World, verso il Polo
// Nord).
// ============================================================

import * as Cesium from "cesium";
import { coriolisAcceleration, dragVelocity, relativeVelocity } from "../geometry/referenceFrames.ts";
import { SceneNode } from "./sceneNode.ts";

export const OMEGA = 7.292115e-5; // Velocità angolare terrestre [rad/s]

export class RotationAxis extends SceneNode {
    angularVelocity = OMEGA; // [rad/s]

    // Versore dell'asse nel sistema del padre (copia).
    get direction(): Cesium.Cartesian3 {
        return this.axes[2];
    }

    // Vettore velocità angolare ω nel sistema del padre [rad/s].
    get omega(): Cesium.Cartesian3 {
        return Cesium.Cartesian3.multiplyByScalar(this.direction, this.angularVelocity, new Cesium.Cartesian3());
    }

    // Angolo di cui la Terra ha ruotato dopo "seconds" secondi simulati.
    angle(seconds: number): number {
        return this.angularVelocity * seconds;
    }

    // Velocità di trascinamento ω × r di un punto solidale con la Terra
    // in "position" (sistema del padre).
    dragVelocity(position: Cesium.Cartesian3, result?: Cesium.Cartesian3): Cesium.Cartesian3 {
        return dragVelocity(this.omega, position, result);
    }

    // Velocità relativa alla Terra v - ω × r di un punto in "position"
    // con velocità "velocity" (sistema del padre).
    relativeVelocity(position: Cesium.Cartesian3, velocity: Cesium.Cartesian3, result?: Cesium.Cartesian3): Cesium.Cartesian3 {
        return relativeVelocity(this.omega, position, velocity, result);
    }

    // Accelerazione di Coriolis -2 ω × v_rel di un punto in "position"
    // con velocità "velocity" (sistema del padre).
    coriolisAcceleration(position: Cesium.Cartesian3, velocity: Cesium.Cartesian3, result?: Cesium.Cartesian3): Cesium.Cartesian3 {
        const omega = this.omega;
        const relative = relativeVelocity(omega, position, velocity, result);
        return coriolisAcceleration(omega, relative, relative);
    }
}

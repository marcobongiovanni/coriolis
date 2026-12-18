// ============================================================
// camera.js — Telecamera: punto di vista sulla scena (vedi CAMERA.md).
//
// È ferma nel sistema di un nodo della scena, che appartiene al modello:
//   World (Telecamera ECI): ferma nello spazio inerziale (la Terra ruota
//     sullo schermo);
//   Terra (Telecamera ECEF): solidale con la Terra (la Terra appare
//     immobile).
// La telecamera non è un nodo della scena: conserva la propria posa nelle
// coordinate di quel nodo. expressedIn() la restituisce nelle coordinate di
// un altro nodo (per esempio la Terra, il sistema in cui Cesium disegna).
// ============================================================

import * as Cesium from "cesium";
import { startPositionFraming } from "./cameraFraming.js";

// Posa "pose" ({ position, direction, up }) dalle coordinate del nodo
// "source" a quelle del nodo "target" all'istante "seconds" (copia).
function convertPose(pose, source, target, seconds) {
    return {
        position: source.pointTo(target, seconds, pose.position),
        direction: source.vectorTo(target, seconds, pose.direction),
        up: source.vectorTo(target, seconds, pose.up)
    };
}

export class Camera {
    // Diventa vero quando l'utente sposta la telecamera: da quel
    // momento l'inquadratura automatica non la tocca più.
    movedByUser = false;

    #node; // Nodo in cui è ferma (SceneNode)
    #pose = {
        position: new Cesium.Cartesian3(),
        direction: Cesium.Cartesian3.clone(Cesium.Cartesian3.UNIT_X),
        up: Cesium.Cartesian3.clone(Cesium.Cartesian3.UNIT_Y)
    };

    // "node": nodo della scena in cui la telecamera è ferma.
    constructor(node) {
        this.#node = node;
    }

    // Posa { position, direction, up } nelle coordinate del nodo "node"
    // all'istante "seconds" (copie; direzione e Up sono versori).
    expressedIn(node, seconds) {
        return convertPose(this.#pose, this.#node, node, seconds);
    }

    // Imposta la posa da una posa { position, direction, up } espressa
    // nelle coordinate del nodo "node" all'istante "seconds". Up viene
    // reso ortogonale alla direzione.
    setFrom(node, pose, seconds) {
        const C3 = Cesium.Cartesian3;
        const direction = C3.normalize(pose.direction, new C3());
        const right = C3.normalize(C3.cross(direction, pose.up, new C3()), new C3());
        const up = C3.cross(right, direction, new C3());
        this.#pose = convertPose({ position: pose.position, direction, up }, node, this.#node, seconds);
    }

    // Inquadratura iniziale (vedi cameraFraming.js): la Terra vista da una
    // direzione fissa nella terna locale "frame" (origine nel centro della
    // sfera di una particella nella posizione predefinita), espressa nelle
    // coordinate del nodo "node", a t = 0.
    frameStartPosition(node, frame, tanHalfFovWidth) {
        this.setFrom(node, startPositionFraming(frame, tanHalfFovWidth), 0);
    }
}

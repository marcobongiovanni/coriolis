// ============================================================
// camera.ts — Telecamera: punto di vista sulla scena (vedi specs/CAMERA.md).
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
import type { EnuFrame } from "../model/enuFrame.ts";
import type { SceneNode } from "../model/sceneNode.ts";
import { startPositionFraming, type CameraPose } from "./cameraFraming.ts";

// Posa "pose" dalle coordinate del nodo
// "source" a quelle del nodo "target" all'istante "seconds" (copia).
function convertPose(pose: CameraPose, source: SceneNode, target: SceneNode, seconds: number): CameraPose {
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

    #node: SceneNode; // Nodo in cui è ferma
    #pose: CameraPose = {
        position: new Cesium.Cartesian3(),
        direction: Cesium.Cartesian3.clone(Cesium.Cartesian3.UNIT_X),
        up: Cesium.Cartesian3.clone(Cesium.Cartesian3.UNIT_Y)
    };

    // "node": nodo della scena in cui la telecamera è ferma.
    constructor(node: SceneNode) {
        this.#node = node;
    }

    // Posa nelle coordinate del nodo "node" all'istante "seconds" (copie).
    expressedIn(node: SceneNode, seconds: number): CameraPose {
        return convertPose(this.#pose, this.#node, node, seconds);
    }

    // Imposta la posa da quella "pose", espressa
    // nelle coordinate del nodo "node" all'istante "seconds". Up viene
    // reso ortogonale alla direzione.
    setFrom(node: SceneNode, pose: CameraPose, seconds: number): void {
        const C3 = Cesium.Cartesian3;
        const direction = C3.normalize(pose.direction, new C3());
        const right = C3.normalize(C3.cross(direction, pose.up, new C3()), new C3());
        const up = C3.cross(right, direction, new C3());
        this.#pose = convertPose({ position: pose.position, direction, up }, node, this.#node, seconds);
    }

    // Inquadratura iniziale (vedi cameraFraming.ts): la Terra vista da una
    // direzione fissa nella terna locale "frame", con il punto "target" a
    // metà altezza, a t = 0. Terna e punto sono nelle coordinate del nodo
    // "node".
    frameStartPosition(node: SceneNode, frame: EnuFrame, target: Cesium.Cartesian3, tanHalfFovWidth: number): void {
        this.setFrom(node, startPositionFraming(frame, target, tanHalfFovWidth), 0);
    }
}

// ============================================================
// enuFrame.ts — Terna Est-Nord-Su con origine in un punto.
// L'asse Su è la normale locale del modello di Terra: radiale per la
// Terra sferica, geodetica per quella ellissoidale.
//
// È un nodo della scena il cui sistema è la terna stessa: origine e
// assi Est, Nord, Su sono la posa del nodo, costante nel sistema del
// padre. Quindi la terna:
//   figlia di World (terna locale assoluta): resta ferma nello spazio
//     inerziale e, vista dalla Terra, ruota all'indietro dell'angolo di
//     rotazione terrestre;
//   figlia della Terra (terna locale relativa): resta solidale con la
//     Terra.
//
// toCartesian/toLocal convertono un vettore tra componenti nella terna
// e coordinate cartesiane del sistema del padre.
// ============================================================

import * as Cesium from "cesium";
import { enuRotation } from "../geometry/referenceFrames.ts";
import { matrixAxes } from "../geometry/vectors.ts";
import { SceneNode } from "./sceneNode.ts";

export class EnuFrame extends SceneNode {
    #scratchTranspose = new Cesium.Matrix3();

    // Porta l'origine in "origin" e orienta gli assi verso Est, Nord e
    // Su, con Su lungo il versore "up" (la normale locale del modello di
    // Terra nel punto). "origin" e "up" sono nelle coordinate del nodo
    // "source" all'istante "seconds" (senza "source": già nel sistema
    // del padre). Ai poli Est è quello del meridiano di longitudine
    // "poleLongitudeDeg" (vedi enuRotation).
    placeAt(origin: Cesium.Cartesian3, up: Cesium.Cartesian3, source?: SceneNode, seconds = 0, poleLongitudeDeg = 0): void {
        const axes = matrixAxes(enuRotation(up, poleLongitudeDeg));
        if (source) {
            this.setPoseFrom(source, origin, axes, seconds);
        } else {
            this.setPose(origin, axes);
        }
    }

    // Componenti E, N, U di un vettore -> coordinate cartesiane nel
    // sistema del padre.
    toCartesian(local: Cesium.Cartesian3, result = new Cesium.Cartesian3()) {
        return Cesium.Matrix3.multiplyByVector(this.orientation, local, result);
    }

    // Coordinate cartesiane di un vettore nel sistema del padre ->
    // componenti E, N, U.
    toLocal(vector: Cesium.Cartesian3, result = new Cesium.Cartesian3()) {
        const transpose = Cesium.Matrix3.transpose(this.orientation, this.#scratchTranspose);
        return Cesium.Matrix3.multiplyByVector(transpose, vector, result);
    }
}

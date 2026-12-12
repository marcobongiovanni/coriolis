// ============================================================
// handleShapes.js — Forma delle maniglie: figure e curve di
// trascinamento di ogni modalità, usate da HandleView.
//
// Ogni forma è un oggetto con due funzioni:
//   figure(mode)          figura della modalità, nella terna della
//                         maniglia: tratto di "curve" tra i parametri
//                         "from" e "to" (vedi curves.js);
//   dragCurve(mode, pose) curva lungo cui si trascina, in ECEF, con la
//                         maniglia nella posa "pose".
// ============================================================

import * as Cesium from "cesium";
import { CircleCurve, LineCurve } from "../../geometry/curves.js";
import { directionEnu } from "../../geometry/referenceFrames.js";

// Semilunghezza dei cilindri della maniglia cartesiana, in dimensioni
// della maniglia.
const CYLINDER_HALF_LENGTH = 2;

// Maniglia cartesiana del controllo "control" (CartesianControl): tre
// cilindri lungo gli assi X (longitudine), Y (latitudine) e Z (quota).
// Il trascinamento segue:
//   - latitudine: il cerchio con centro nel centro della Terra;
//   - longitudine: il parallelo (cerchio con centro sull'asse polare);
//   - quota: l'asse Z.
// Sui cerchi lo spostamento non si attenua allontanandosi dalla Terra.
export function cartesianHandleShape(control) {
    const C3 = Cesium.Cartesian3;
    const axes = [C3.UNIT_X, C3.UNIT_Y, C3.UNIT_Z];
    const axisOf = (mode) => control.handleModes.indexOf(mode);
    const figure = (mode) => {
        const halfLength = CYLINDER_HALF_LENGTH * control.handleSize;
        return { curve: new LineCurve(C3.ZERO, axes[axisOf(mode)]), from: -halfLength, to: halfLength };
    };
    return {
        figure: figure,
        dragCurve: (mode, pose) => {
            if (mode === "altitude") {
                return figure(mode).curve.placedAt(pose);
            }
            const { position } = pose;
            const center = mode === "latitude" ? C3.ZERO : new C3(0, 0, position.z);
            return CircleCurve.through(position, pose.axes[axisOf(mode)], center);
        }
    };
}

// Maniglia sferica del controllo "control" (SphericalControl): le tre
// figure si incrociano nell'estremità del vettore e il trascinamento
// segue la curva attorno a cui sono disegnate:
//   - modulo: cilindro dall'origine all'estremità;
//   - azimuth: toro attorno all'asse Z (angoli crescenti in senso orario,
//     come l'azimuth);
//   - elevazione: semitoro nel semipiano verticale del vettore.
export function sphericalHandleShape(control) {
    const C3 = Cesium.Cartesian3;
    const figures = {
        magnitude: () => ({
            curve: new LineCurve(C3.ZERO, directionEnu(control.azimuthDeg, control.elevationDeg)),
            from: 0,
            to: control.length
        }),
        azimuth: () => {
            const elevation = Cesium.Math.toRadians(control.elevationDeg);
            return {
                curve: new CircleCurve(
                    new C3(0, 0, control.length * Math.sin(elevation)),
                    directionEnu(control.azimuthDeg, 0),
                    directionEnu(control.azimuthDeg + 90, 0),
                    control.length * Math.cos(elevation)
                ),
                from: 0,
                to: 360
            };
        },
        elevation: () => ({
            curve: new CircleCurve(C3.ZERO, directionEnu(control.azimuthDeg, 0), C3.UNIT_Z, control.length),
            from: -90,
            to: 90
        })
    };
    return {
        figure: (mode) => figures[mode](),
        dragCurve: (mode, pose) => figures[mode]().curve.placedAt(pose)
    };
}

// ============================================================
// handleShapes.ts — Forma delle maniglie: figure e curve di
// trascinamento di ogni modalità, usate da HandleView.
//
// Ogni forma (HandleShape) è un oggetto con due funzioni:
//   figure(mode)          figura della modalità, nella terna della
//                         maniglia: tratto di "curve" tra i parametri
//                         "from" e "to" (vedi curves.ts);
//   dragCurve(mode, pose) curva lungo cui si trascina, in ECEF, con la
//                         maniglia nella posa "pose".
// ============================================================

import * as Cesium from "cesium";
import { CircleCurve, LineCurve, type Curve, type CurveSpan } from "../../geometry/curves.ts";
import { directionEnu } from "../../geometry/referenceFrames.ts";
import type { Pose } from "../../geometry/vectors.ts";
import type { CartesianControl } from "../../viewmodel/cartesianControl.ts";
import type { CartesianMode } from "../../viewmodel/cartesianHandle.ts";
import type { SphericalControl } from "../../viewmodel/sphericalControl.ts";
import type { SphericalMode } from "../../viewmodel/sphericalHandle.ts";

// Forma di una maniglia di modalità "M" (vedi l'intestazione del file).
export interface HandleShape<M extends string> {
    figure(mode: M): CurveSpan;
    dragCurve(mode: M, pose: Pose): Curve;
}

// Semilunghezza dei cilindri della maniglia cartesiana, in dimensioni
// della maniglia.
const CYLINDER_HALF_LENGTH = 2;

// Maniglia cartesiana del controllo "control": tre
// cilindri lungo gli assi X (longitudine), Y (latitudine) e Z (quota).
// Il trascinamento segue:
//   - latitudine: il cerchio con centro nel centro della Terra;
//   - longitudine: il parallelo (cerchio con centro sull'asse polare);
//   - quota: l'asse Z.
// Sui cerchi lo spostamento non si attenua allontanandosi dalla Terra.
export function cartesianHandleShape(control: CartesianControl): HandleShape<CartesianMode> {
    const C3 = Cesium.Cartesian3;
    const axes = [C3.UNIT_X, C3.UNIT_Y, C3.UNIT_Z];
    const axisOf = (mode: CartesianMode) => control.handleModes.indexOf(mode);
    const figure = (mode: CartesianMode): CurveSpan => {
        const halfLength = CYLINDER_HALF_LENGTH * control.handleSize!;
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

// Maniglia sferica del controllo "control": le tre figure si incrociano nell'estremità del vettore e il trascinamento
// segue la curva attorno a cui sono disegnate:
//   - modulo: cilindro dall'origine all'estremità;
//   - azimuth: toro attorno all'asse Z (angoli crescenti in senso orario,
//     come l'azimuth);
//   - elevazione: semitoro nel semipiano verticale del vettore.
export function sphericalHandleShape(control: SphericalControl): HandleShape<SphericalMode> {
    const C3 = Cesium.Cartesian3;
    const figures: Record<SphericalMode, () => CurveSpan> = {
        magnitude: () => ({
            curve: new LineCurve(C3.ZERO, directionEnu(control.azimuthDeg!, control.elevationDeg!)),
            from: 0,
            to: control.length!
        }),
        azimuth: () => {
            const elevation = Cesium.Math.toRadians(control.elevationDeg!);
            return {
                curve: new CircleCurve(
                    new C3(0, 0, control.length! * Math.sin(elevation)),
                    directionEnu(control.azimuthDeg!, 0),
                    directionEnu(control.azimuthDeg! + 90, 0),
                    control.length! * Math.cos(elevation)
                ),
                from: 0,
                to: 360
            };
        },
        elevation: () => ({
            curve: new CircleCurve(C3.ZERO, directionEnu(control.azimuthDeg!, 0), C3.UNIT_Z, control.length!),
            from: -90,
            to: 90
        })
    };
    return {
        figure: (mode) => figures[mode](),
        dragCurve: (mode, pose) => figures[mode]().curve.placedAt(pose)
    };
}

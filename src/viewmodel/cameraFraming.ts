// ============================================================
// cameraFraming.ts — Inquadratura iniziale: Terra intera in larghezza,
// vista da sud-sud-est della particella, con il Nord verso l'alto.
//
// Funzione pura, usata da Camera: della vista serve solo la tangente
// del semiangolo del campo visivo lungo la larghezza.
//
// La direzione di vista è fissa nella terna locale Est-Nord-Su della
// posizione predefinita (vedi Simulation.defaultStartFrame):
//   - azimuth CAMERA_AZIMUTH_DEG, in senso orario dal Nord;
//   - elevazione CAMERA_ELEVATION_DEG sopra l'orizzonte locale.
// Il vettore Up sta nel piano formato dalla direzione di vista e
// dall'asse polare: l'asse orizzontale dello schermo è perpendicolare
// all'asse polare, condizione che i comandi del mouse conservano (vedi
// cameraRig.ts).
//
// La Terra è centrata in orizzontale e il suo disco occupa la frazione
// EARTH_WIDTH_FRACTION della larghezza della vista; il centro della
// sfera della particella è a metà altezza.
// ============================================================

import * as Cesium from "cesium";
import { directionEnu } from "../geometry/referenceFrames.ts";
import { pointAlong, tangentialComponent } from "../geometry/vectors.ts";
import type { EnuFrame } from "../model/enuFrame.ts";

// Posa di una telecamera: direzione di vista e Up sono versori.
export interface CameraPose {
    position: Cesium.Cartesian3;
    direction: Cesium.Cartesian3;
    up: Cesium.Cartesian3;
}

const CAMERA_AZIMUTH_DEG = 150;    // Dal Nord, in senso orario [°]
const CAMERA_ELEVATION_DEG = 45;   // Sopra l'orizzonte locale [°]
const EARTH_WIDTH_FRACTION = 0.95; // Larghezza della Terra / larghezza della vista

// Distanza [m] dal centro della Terra, lungo la direzione di vista, a cui
// il disco terrestre occupa EARTH_WIDTH_FRACTION della larghezza.
//
// Con la Terra centrata in orizzontale i bordi del disco sono visti
// all'angolo b dal centro, con sin(b) = R / distanza, e distano dal
// centro tan(b) / tanHalfFovWidth semilarghezze della vista.
function distanceForEarthWidth(tanHalfFovWidth: number): number {
    const b = Math.atan(EARTH_WIDTH_FRACTION * tanHalfFovWidth);
    return Cesium.Ellipsoid.WGS84.maximumRadius / Math.sin(b);
}

// Posa dell'inquadratura iniziale per la
// terna locale "frame" (EnuFrame con asse Su lungo la normale locale) e il
// punto "target" da portare a metà altezza (centro della sfera della
// particella), nel sistema del padre della terna (World o Terra: origine
// nel centro della Terra e asse Z lungo l'asse polare).
export function startPositionFraming(frame: EnuFrame, target: Cesium.Cartesian3, tanHalfFovWidth: number): CameraPose {
    const C3 = Cesium.Cartesian3;

    // Direzione di vista: opposta al versore dalla particella verso la
    // telecamera.
    const direction = frame.toCartesian(directionEnu(CAMERA_AZIMUTH_DEG, CAMERA_ELEVATION_DEG));
    C3.normalize(C3.negate(direction, direction), direction);

    // Up: componente dell'asse polare ortogonale alla direzione di vista.
    const up = tangentialComponent(C3.UNIT_Z, direction);
    C3.normalize(up, up);

    // Dal centro della Terra: indietro lungo la direzione di vista e, lungo
    // Up, fino all'altezza di "target".
    const behindEarth = C3.multiplyByScalar(direction, -distanceForEarthWidth(tanHalfFovWidth), new C3());
    return {
        position: pointAlong(behindEarth, up, C3.dot(target, up)),
        direction: direction,
        up: up
    };
}

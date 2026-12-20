// ============================================================
// particleSphere.ts — Sfera con cui è disegnata una particella.
//
// Il modello conosce solo il baricentro della particella, che è il suo
// punto di contatto con la superficie. La sfera è appoggiata su quel
// punto: il suo centro è a un raggio di distanza lungo la normale locale
// del modello di Terra. Frecce, terne, traiettorie, maniglie e
// inquadratura iniziale sono disegnate rispetto al centro della sfera:
// tutte passano dalle funzioni di questo file.
//
// I modelli di Terra sono simmetrici attorno all'asse polare, quindi le
// funzioni valgono per punti sia in ECI sia in ECEF.
// ============================================================

import * as Cesium from "cesium";
import { pointAlong } from "../geometry/vectors.ts";
import type { EarthModel } from "../model/earth.ts";

export const SPHERE_RADIUS = 125000; // [m] uguale per tutte le particelle

// Centro della sfera di una particella con il baricentro in "point", sul
// modello di Terra "earthModel" (copia). Coincide con "point" dove la
// normale locale non è definita.
export function sphereCenterAt(point: Cesium.Cartesian3, earthModel: EarthModel): Cesium.Cartesian3 {
    const normal = new Cesium.Cartesian3();
    return Cesium.defined(earthModel.heightAboveSurface(point, normal))
        ? pointAlong(point, normal, SPHERE_RADIUS)
        : Cesium.Cartesian3.clone(point);
}

// Copia di "placed" (una freccia, PlacedVector, o una posa, Pose) con l'origine spostata dal baricentro al centro
// della sfera.
export function placedAtSphereCenter<P extends { position: Cesium.Cartesian3 }>(placed: P, earthModel: EarthModel): P {
    return { ...placed, position: sphereCenterAt(placed.position, earthModel) };
}

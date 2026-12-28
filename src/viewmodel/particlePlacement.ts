// ============================================================
// particlePlacement.ts — Posizione iniziale di una nuova particella
// accanto a una già presente (vedi "Regola di creazione delle
// particelle" in specs/USER_PANEL.md).
//
// La regola riguarda le sfere disegnate, non la dinamica: per questo è nel
// ViewModel. Funzioni pure: le particelle sono confrontate nella posizione
// iniziale.
// ============================================================

import * as Cesium from "cesium";
import type { EarthModel } from "../model/earth.ts";
import type { PointCoordinates } from "../model/geographicPoint.ts";
import type { Particle } from "../model/particle.ts";
import { SPHERE_RADIUS, sphereCenterAt } from "./particleSphere.ts";

// Distanza tra i centri di due sfere vicine [m].
const PLACEMENT_SPACING = 3 * SPHERE_RADIUS;

// Iterazioni della bisezione che trova la latitudine del parallelo
// successivo: l'intervallo iniziale (al più 180°) si riduce sotto 1e-10°.
const LATITUDE_BISECTIONS = 64;

// Centro della sfera di una particella con la posizione iniziale indicata.
function startSphereCenter({ latitudeDeg, longitudeDeg, altitude }: PointCoordinates, earthModel: EarthModel): Cesium.Cartesian3 {
    const surfacePoint = Cesium.Cartesian3.fromDegrees(longitudeDeg, latitudeDeg, 0, Cesium.Ellipsoid.WGS84);
    const position = earthModel.pointAboveSurface(surfacePoint, altitude, new Cesium.Cartesian3());
    return sphereCenterAt(position, earthModel);
}

// Angolo [°] tra due punti alla distanza "chord" tra loro, su un cerchio
// di raggio "circleRadius"; undefined se il cerchio è troppo piccolo.
function chordAngleDeg(chord: number, circleRadius: number): number | undefined {
    const sine = chord / (2 * circleRadius);
    return sine <= 1 ? Cesium.Math.toDegrees(2 * Math.asin(sine)) : undefined;
}

// Latitudine [°] del parallelo che segue quello di latitudine
// "point.latitudeDeg", nel verso "direction" (+1 verso Nord, -1 verso Sud):
// quella per cui il centro della sfera, sul meridiano di "point" e alla sua
// quota, dista PLACEMENT_SPACING da quello in "point". Il centro si muove
// sul meridiano, cioè sul cerchio con centro nel centro della Terra che
// passa per il centro in "point": la distanza è la corda dell'arco
// percorso, che cresce con la variazione di latitudine (al più 180°) e si
// trova per bisezione. Undefined se la corda resta più corta anche al polo
// opposto.
function nextParallelLatitude(point: PointCoordinates, direction: number, earthModel: EarthModel): number | undefined {
    const center = startSphereCenter(point, earthModel);
    const chord = (deltaDeg: number) => Cesium.Cartesian3.distance(
        startSphereCenter({ ...point, latitudeDeg: point.latitudeDeg + direction * deltaDeg }, earthModel), center
    );
    let lo = 0;
    let hi = 90 - direction * point.latitudeDeg; // Fino al polo nel verso "direction"
    if (chord(hi) < PLACEMENT_SPACING) {
        return undefined;
    }
    for (let i = 0; i < LATITUDE_BISECTIONS; i++) {
        const mid = 0.5 * (lo + hi);
        if (chord(mid) < PLACEMENT_SPACING) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    return point.latitudeDeg + direction * hi;
}

// Posizione iniziale per una
// particella alla stessa quota e alla stessa latitudine di "neighbor", nel
// primo posto libero verso Est. "particles" sono tutte le particelle
// presenti, compresa "neighbor".
//
// Se il parallelo è occupato o troppo corto la ricerca passa al parallelo
// i cui centri distano 3 raggi lungo il meridiano, verso l'equatore (e poi
// oltre, nell'altro emisfero), ricalcolato per ogni parallelo.
export function freePositionNear(neighbor: Particle, particles: Particle[], earthModel: EarthModel): PointCoordinates {
    const start = neighbor.startPosition.coordinates;
    const occupied = particles.map((particle) =>
        startSphereCenter(particle.startPosition.coordinates, earthModel));
    const isFree = (center: Cesium.Cartesian3) => occupied.every((other) =>
        Cesium.Cartesian3.distance(center, other) >= 2 * SPHERE_RADIUS);

    const towardsEquator = start.latitudeDeg > 0 ? -1 : 1;
    for (
        let latitudeDeg: number | undefined = start.latitudeDeg;
        latitudeDeg !== undefined;
        latitudeDeg = nextParallelLatitude({ ...start, latitudeDeg }, towardsEquator, earthModel)
    ) {
        const { x, y } = startSphereCenter({ ...start, latitudeDeg }, earthModel);
        const longitudeStep = chordAngleDeg(PLACEMENT_SPACING, Math.hypot(x, y));
        // Posti del parallelo, dalla longitudine di "neighbor" verso Est
        // (il primo è libero solo alle latitudini successive).
        for (let offset = 0; longitudeStep && offset < 360; offset += longitudeStep) {
            const candidate = { ...start, latitudeDeg, longitudeDeg: start.longitudeDeg + offset };
            if (isFree(startSphereCenter(candidate, earthModel))) {
                return candidate;
            }
        }
    }
    // Nessun posto libero (servirebbero migliaia di particelle): le sfere
    // si possono sovrapporre.
    return start;
}

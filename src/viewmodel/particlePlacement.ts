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

// Posizione iniziale per una
// particella alla stessa quota e alla stessa latitudine di "neighbor", nel
// primo posto libero verso Est. "particles" sono tutte le particelle
// presenti, compresa "neighbor".
//
// Se il parallelo è occupato o troppo corto la ricerca ricomincia 3
// raggi più vicino all'equatore (e poi oltre, nell'altro emisfero).
export function freePositionNear(neighbor: Particle, particles: Particle[], earthModel: EarthModel): PointCoordinates {
    const start = neighbor.startPosition.coordinates;
    const occupied = particles.map((particle) =>
        startSphereCenter(particle.startPosition.coordinates, earthModel));
    const isFree = (center: Cesium.Cartesian3) => occupied.every((other) =>
        Cesium.Cartesian3.distance(center, other) >= 2 * SPHERE_RADIUS);

    const towardsEquator = start.latitudeDeg > 0 ? -1 : 1;
    const latitudeStep = chordAngleDeg(
        PLACEMENT_SPACING, Cesium.Cartesian3.magnitude(startSphereCenter(start, earthModel))
    );
    for (
        let latitudeDeg = start.latitudeDeg;
        Math.abs(latitudeDeg) <= 90;
        latitudeDeg += towardsEquator * latitudeStep!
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

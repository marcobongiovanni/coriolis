// ============================================================
// particlePlacement.js — Posizione iniziale di una nuova particella
// accanto a quella selezionata (vedi "Regola di creazione delle
// particelle" in USER_PANEL.md).
//
// Funzioni pure: le particelle sono confrontate nella posizione iniziale.
// ============================================================

import * as Cesium from "cesium";

// Distanza tra i centri di due sfere vicine, in raggi della sfera.
const PLACEMENT_SPACING = 3;

// Centro della sfera di raggio "radius" di una particella nella
// posizione iniziale "start" ({ latitudeDeg, longitudeDeg, altitude }).
function startSphereCenter({ latitudeDeg, longitudeDeg, altitude }, radius, earthModel) {
    const surfacePoint = Cesium.Cartesian3.fromDegrees(longitudeDeg, latitudeDeg, 0, Cesium.Ellipsoid.WGS84);
    return earthModel.pointAboveSurface(surfacePoint, altitude + radius, new Cesium.Cartesian3());
}

// Angolo [°] tra due punti alla distanza "chord" tra loro, su un cerchio
// di raggio "circleRadius"; undefined se il cerchio è troppo piccolo.
function chordAngleDeg(chord, circleRadius) {
    const sine = chord / (2 * circleRadius);
    return sine <= 1 ? Cesium.Math.toDegrees(2 * Math.asin(sine)) : undefined;
}

// Posizione iniziale { latitudeDeg, longitudeDeg, altitude } per una
// particella con la stessa sfera di "selected", alla stessa quota e alla
// stessa latitudine, nel primo posto libero verso Est. "particles" sono
// tutte le particelle presenti, compresa "selected".
//
// Se il parallelo è occupato o troppo corto la ricerca ricomincia 3
// raggi più vicino all'equatore (e poi oltre, nell'altro emisfero).
export function freePositionNear(selected, particles, earthModel) {
    const { radius } = selected;
    const start = selected.startPosition.coordinates;
    const spacing = PLACEMENT_SPACING * radius;
    const occupied = particles.map((particle) => ({
        center: startSphereCenter(particle.startPosition.coordinates, particle.radius, earthModel),
        radius: particle.radius
    }));
    const isFree = (center) => occupied.every((sphere) =>
        Cesium.Cartesian3.distance(center, sphere.center) >= radius + sphere.radius);

    const towardsEquator = start.latitudeDeg > 0 ? -1 : 1;
    const latitudeStep = chordAngleDeg(
        spacing, Cesium.Cartesian3.magnitude(startSphereCenter(start, radius, earthModel))
    );
    for (
        let latitudeDeg = start.latitudeDeg;
        Math.abs(latitudeDeg) <= 90;
        latitudeDeg += towardsEquator * latitudeStep
    ) {
        const { x, y } = startSphereCenter({ ...start, latitudeDeg }, radius, earthModel);
        const longitudeStep = chordAngleDeg(spacing, Math.hypot(x, y));
        // Posti del parallelo, dalla longitudine di "selected" verso Est
        // (il primo è libero solo alle latitudini successive).
        for (let offset = 0; longitudeStep && offset < 360; offset += longitudeStep) {
            const candidate = { ...start, latitudeDeg, longitudeDeg: start.longitudeDeg + offset };
            if (isFree(startSphereCenter(candidate, radius, earthModel))) {
                return candidate;
            }
        }
    }
    // Nessun posto libero (servirebbero migliaia di particelle): le sfere
    // si possono sovrapporre.
    return start;
}

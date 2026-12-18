// ============================================================
// particleData.js — Dati di una particella nel file dell'elenco (vedi
// "Dati della particella" in USER_PANEL.md): posizione iniziale, velocità
// iniziale relativa ed elementi visibili.
// ============================================================

import { METERS_PER_KM } from "../geometry/referenceFrames.js";

const FILE_DECIMALS = 9; // Nasconde gli errori di arrotondamento (es. 499.99999999999994)

// Valore "x" come è scritto nel file.
function fileNumber(x) {
    return Number(x.toFixed(FILE_DECIMALS));
}

// Dati di una particella come sono scritti nel file. Il parametro ha la
// forma del risultato di readParticleData.
export function writeParticleData({ position, velocity, visibility }) {
    const { latitudeDeg, longitudeDeg, altitude } = position;
    const { magnitude, azimuthDeg, elevationDeg } = velocity;
    return {
        position: {
            latitude: fileNumber(latitudeDeg),
            longitude: fileNumber(longitudeDeg),
            altitude: fileNumber(altitude / METERS_PER_KM)
        },
        velocity: {
            magnitude: fileNumber(magnitude),
            azimuth: fileNumber(azimuthDeg),
            elevation: fileNumber(elevationDeg)
        },
        visibility: visibility
    };
}

// Dati letti da "data" (FileData), nelle forme usate dal modello. Il file
// deve indicare la visibilità di tutti gli elementi di "visibleItems"
// (stessa forma di ParticleViewModel.visibility):
//   position    { latitudeDeg, longitudeDeg, altitude }, quota in metri;
//   velocity    { magnitude, azimuthDeg, elevationDeg } (velocità relativa);
//   visibility  elementi visibili.
// "positionLimits" e "velocityLimits" sono i limiti { min, max } delle
// coordinate, con gli stessi nomi e le stesse unità.
export function readParticleData(data, { visibleItems, positionLimits, velocityLimits }) {
    const position = data.object("position");
    const velocity = data.object("velocity");
    return {
        position: {
            latitudeDeg: position.number("latitude", positionLimits.latitudeDeg),
            longitudeDeg: position.number("longitude", positionLimits.longitudeDeg),
            altitude: position.number("altitude", {
                min: positionLimits.altitude.min / METERS_PER_KM
            }) * METERS_PER_KM
        },
        velocity: {
            magnitude: velocity.number("magnitude", velocityLimits.magnitude),
            azimuthDeg: velocity.number("azimuth", velocityLimits.azimuthDeg),
            elevationDeg: velocity.number("elevation", velocityLimits.elevationDeg)
        },
        visibility: readVisibility(data.object("visibility"), visibleItems)
    };
}

// Visibilità degli elementi di "visibleItems" letta da "data" (FileData).
function readVisibility(data, visibleItems) {
    return Object.fromEntries(Object.entries(visibleItems).map(([item, systems]) => {
        const choices = data.object(item);
        return [item, Object.fromEntries(
            Object.keys(systems).map((system) => [system, choices.boolean(system)])
        )];
    }));
}

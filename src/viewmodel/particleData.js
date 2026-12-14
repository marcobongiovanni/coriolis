// ============================================================
// particleData.js — Dati di una particella nel file dell'elenco (vedi
// "Dati della particella" in USER_PANEL.md): posizione iniziale, velocità
// iniziale relativa ed elementi visibili.
// ============================================================

import { METERS_PER_KM } from "../geometry/referenceFrames.js";
import { allVisible } from "./particleViewModel.js";

const FILE_DECIMALS = 9; // Nasconde gli errori di arrotondamento (es. 499.99999999999994)

// Valore "x" come è scritto nel file.
function fileNumber(x) {
    return Number(x.toFixed(FILE_DECIMALS));
}

// Dati da salvare di "particle" (Particle), con gli elementi visibili
// "visibility" (vedi ParticleViewModel).
export function writeParticleData(particle, visibility) {
    const { latitudeDeg, longitudeDeg, altitude } = particle.startPosition;
    const { magnitude, azimuthDeg, elevationDeg } = particle.velocity.ecef;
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

// Dati letti da "data" (FileData), nelle forme usate dal modello:
//   position    coordinate di ControlledPoint;
//   velocity    coordinate di ControlledVector (velocità relativa);
//   visibility  elementi visibili di ParticleViewModel.
export function readParticleData(data) {
    const position = data.object("position");
    const velocity = data.object("velocity");
    return {
        position: {
            latitudeDeg: position.number("latitude", { min: -90, max: 90 }),
            longitudeDeg: position.number("longitude"),
            altitude: position.number("altitude", { min: 0 }) * METERS_PER_KM
        },
        velocity: {
            magnitude: velocity.number("magnitude", { min: 0 }),
            azimuthDeg: velocity.number("azimuth"),
            elevationDeg: velocity.number("elevation", { min: -90, max: 90 })
        },
        visibility: readVisibility(data.object("visibility"))
    };
}

// Elementi visibili letti da "data" (FileData).
function readVisibility(data) {
    const visibility = allVisible();
    Object.entries(visibility).forEach(([item, systems]) => {
        const choices = data.object(item);
        Object.keys(systems).forEach((system) => {
            systems[system] = choices.boolean(system);
        });
    });
    return visibility;
}

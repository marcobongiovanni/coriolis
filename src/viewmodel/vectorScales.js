// ============================================================
// vectorScales.js — Scale con cui le grandezze vettoriali di una
// particella sono rappresentate nella scena: metri per unità.
// ============================================================

// Velocità (frecce e maniglie): lunghezza pari allo spazio percorso in
// 600 s a velocità costante (es. 1 km/s -> 600 km).
export const VELOCITY_METERS_PER_MS = 600; // [m per m/s]

// Componente orizzontale dell'accelerazione di Coriolis (2ω·v·sin φ per
// velocità relativa orizzontale alla latitudine φ): scala scelta perché
// ai poli la freccia sia lunga circa il doppio di quella della velocità
// relativa (2 · 600 s / 2ω ≈ 8·10⁶ s²), alla latitudine φ sin φ volte
// tanto.
export const CORIOLIS_METERS_PER_MS2 = 8e6; // [m per m/s²]

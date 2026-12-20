// ============================================================
// cesiumClock.ts — SimulationClock basato sull'orologio di Cesium.
//
// L'orologio di Cesium è l'unica sorgente del tempo: il tempo simulato
// è la differenza tra currentTime e startTime, e scorre "timeScale"
// volte più veloce del tempo reale.
// ============================================================

import * as Cesium from "cesium";
import { SimulationClock } from "./interfaces.ts";

export class CesiumSimulationClock extends SimulationClock {
    #clock: Cesium.Clock;

    // Configura "cesiumClock": tempo illimitato che parte da adesso,
    // fermo, "timeScale" volte più veloce del tempo reale quando scorre.
    constructor(cesiumClock: Cesium.Clock, timeScale: number) {
        super();
        const start = Cesium.JulianDate.now();
        cesiumClock.startTime = start.clone();
        cesiumClock.currentTime = start.clone();
        cesiumClock.clockRange = Cesium.ClockRange.UNBOUNDED;
        cesiumClock.clockStep = Cesium.ClockStep.SYSTEM_CLOCK_MULTIPLIER;
        cesiumClock.multiplier = timeScale;
        cesiumClock.shouldAnimate = false;
        this.#clock = cesiumClock;
    }

    // Il tempo scorre quando Cesium anima la scena.
    get running(): boolean {
        return this.#clock.shouldAnimate;
    }

    // Avvia o ferma lo scorrere del tempo.
    set running(value: boolean) {
        this.#clock.shouldAnimate = value;
    }

    // Secondi simulati trascorsi dall'istante iniziale.
    get seconds(): number {
        return Cesium.JulianDate.secondsDifference(this.#clock.currentTime, this.#clock.startTime);
    }

    // Cesium chiama gli ascoltatori nell'ordine di registrazione.
    onTick(listener: () => void): void {
        this.#clock.onTick.addEventListener(() => listener());
    }

    // Riporta l'orologio all'istante iniziale.
    reset(): void {
        this.#clock.currentTime = this.#clock.startTime.clone();
    }
}

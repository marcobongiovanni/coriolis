// ============================================================
// cesiumClock.ts — SimulationClock basato sull'orologio di Cesium.
//
// L'orologio di Cesium è l'unica sorgente del tempo: il tempo simulato
// è la differenza tra currentTime e startTime, e scorre "timeScale"
// volte più veloce del tempo reale.
//
// A ogni scatto Cesium aggiunge il tempo reale passato dallo scatto
// precedente. Se è più di MAX_INTERRUPTION (es. il computer è andato in
// sospensione) lo scatto è annullato e l'orologio si ferma.
// ============================================================

import * as Cesium from "cesium";
import { SimulationClock } from "./interfaces.ts";

// Interruzione più lunga recuperata [ms di tempo reale].
const MAX_INTERRUPTION = 5000;

// Istante attuale in tempo reale [ms], secondo l'orologio usato da Cesium e
// secondo quello del computer: durante la sospensione il primo, in alcuni
// sistemi, resta fermo.
function realTimes(): number[] {
    return [performance.now(), Date.now()];
}

export class CesiumSimulationClock extends SimulationClock {
    #clock: Cesium.Clock;
    #lastTimes = realTimes();          // Tempo reale dell'ultimo scatto
    #lastTime: Cesium.JulianDate;      // Tempo simulato dell'ultimo scatto
    #interruptionListeners: (() => void)[] = [];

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
        this.#lastTime = start.clone();
        // Primo ascoltatore: gli altri trovano lo scatto già corretto.
        cesiumClock.onTick.addEventListener(() => this.#checkInterruption());
    }

    // Il tempo scorre quando Cesium anima la scena.
    get running(): boolean {
        return this.#clock.shouldAnimate;
    }

    // Avvia o ferma lo scorrere del tempo. Lo scatto a tempo fermo prima
    // dell'avvio fa ripartire da adesso la misura del tempo reale: quello
    // passato senza scatti (es. con la pagina nascosta) non è recuperato.
    set running(value: boolean) {
        if (value && !this.running) {
            this.#clock.tick();
        }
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

    // Gli ascoltatori sono chiamati nell'ordine di registrazione.
    onInterrupted(listener: () => void): void {
        this.#interruptionListeners.push(listener);
    }

    // A ogni scatto: se il tempo scorre e dallo scatto precedente è passato
    // più di MAX_INTERRUPTION, torna al tempo simulato di quello scatto, si
    // ferma e avvisa.
    #checkInterruption(): void {
        const clock = this.#clock;
        const times = realTimes();
        const elapsed = Math.max(...times.map((time, i) => time - this.#lastTimes[i]));
        this.#lastTimes = times;
        if (this.running && elapsed > MAX_INTERRUPTION) {
            // Modifica la data dello scatto, che Cesium usa per disegnare il
            // frame in corso.
            Cesium.JulianDate.clone(this.#lastTime, clock.currentTime);
            this.running = false;
            this.#interruptionListeners.forEach((listener) => listener());
        }
        Cesium.JulianDate.clone(clock.currentTime, this.#lastTime);
    }

    // Riporta l'orologio all'istante iniziale.
    reset(): void {
        this.#clock.currentTime = this.#clock.startTime.clone();
    }
}

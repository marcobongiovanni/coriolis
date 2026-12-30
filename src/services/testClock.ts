// ============================================================
// testClock.ts — SimulationClock per la certificazione (Orologio di
// test).
//
// Il tempo simulato non scorre da solo: avanza solo con advance(), a
// scatti di TEST_STEP secondi (l'ultimo più corto se serve). A ogni scatto
// avvisa gli ascoltatori, come fa l'orologio utente a ogni scatto. Non usa
// Cesium né il browser.
// ============================================================

import { SimulationClock } from "./interfaces.ts";

export const TEST_STEP = 10; // Scatto di test [s simulati]

export class TestSimulationClock extends SimulationClock {
    #seconds = 0;
    #listeners: (() => void)[] = [];

    // Il tempo non scorre mai da solo.
    get running(): boolean {
        return false;
    }

    // Avviarlo è un errore di programmazione: il tempo avanza con advance().
    set running(value: boolean) {
        if (value) {
            throw new Error("L'orologio di test non scorre da solo: si avanza con advance()");
        }
    }

    // Secondi simulati trascorsi da t = 0.
    get seconds(): number {
        return this.#seconds;
    }

    // Il tempo avanza con advance().
    get canAdvance(): boolean {
        return true;
    }

    // Gli ascoltatori sono chiamati nell'ordine di registrazione.
    onTick(listener: () => void): void {
        this.#listeners.push(listener);
    }

    // Non si interrompe mai: il tempo non scorre da solo.
    onInterrupted(): void {}

    // Riporta il tempo a t = 0, senza avvisare gli ascoltatori.
    reset(): void {
        this.#seconds = 0;
    }

    // Fa avanzare il tempo di "seconds" (> 0) a scatti di TEST_STEP, con
    // l'ultimo più corto se serve, e avvisa gli ascoltatori a ogni scatto.
    // Gli istanti degli scatti si contano dall'inizio dell'avanzamento,
    // quindi l'ultimo è esattamente l'istante richiesto.
    advance(seconds: number): void {
        if (!(seconds > 0 && Number.isFinite(seconds))) {
            throw new RangeError(`Avanzamento non valido: ${seconds}`);
        }
        const start = this.#seconds;
        const target = start + seconds;
        for (let step = 1; this.#seconds < target; step++) {
            this.#seconds = Math.min(start + step * TEST_STEP, target);
            this.#listeners.forEach((listener) => listener());
        }
    }
}

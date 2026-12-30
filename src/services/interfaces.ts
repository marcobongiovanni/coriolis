// ============================================================
// interfaces.ts — Interfacce delle sorgenti esterne usate dal
// ViewModel.
//
// Il ViewModel conosce solo queste classi astratte: le
// implementazioni concrete (orologio di Cesium, geolocalizzazione, file e
// visibilità della pagina del browser, finti oggetti nei test) vengono
// scelte in main.ts.
// ============================================================

// Errore lanciato dai metodi di un'interfaccia non implementati.
function notImplemented(member: string): never {
    throw new Error(`${member} non implementato`);
}

// Verifica che "object" implementi l'interfaccia "contract".
export function requireImplementation<T>(object: T, contract: new () => T): T {
    if (!(object instanceof contract)) {
        throw new TypeError(`Serve un'implementazione di ${contract.name}`);
    }
    return object;
}

// Sorgente del tempo simulato.
export class SimulationClock {
    // Vero mentre il tempo simulato scorre.
    get running(): boolean {
        return notImplemented("SimulationClock.running");
    }

    // Avvia (true) o ferma (false) lo scorrere del tempo simulato.
    set running(value: boolean) {
        notImplemented("SimulationClock.running");
    }

    // Tempo simulato: secondi trascorsi da t = 0.
    get seconds(): number {
        return notImplemented("SimulationClock.seconds");
    }

    // Registra "listener", chiamato a ogni scatto dell'orologio, prima del
    // disegno della scena (anche a tempo fermo).
    onTick(listener: () => void): void {
        notImplemented("SimulationClock.onTick()");
    }

    // Registra "listener", chiamato quando l'orologio si ferma da solo dopo
    // un'interruzione (es. la sospensione del computer).
    onInterrupted(listener: () => void): void {
        notImplemented("SimulationClock.onInterrupted()");
    }

    // Riporta il tempo simulato a t = 0.
    reset(): void {
        notImplemented("SimulationClock.reset()");
    }

    // Vero se il tempo simulato è t = 0.
    isAtStart(): boolean {
        return this.seconds === 0;
    }

    // Vero se il tempo simulato non scorre da solo e avanza solo con
    // advance() (orologio di test).
    get canAdvance(): boolean {
        return false;
    }

    // Fa avanzare il tempo simulato di "seconds" [s], avvisando gli
    // ascoltatori a ogni scatto. Solo se canAdvance è vero.
    advance(seconds: number): void {
        notImplemented("SimulationClock.advance()");
    }
}

// Posizione geografica [°].
export interface GeographicPosition {
    latitudeDeg: number;
    longitudeDeg: number;
}

// Posizione geografica del dispositivo.
export class GeolocationService {
    // Promise della posizione, oppure di undefined se
    // la posizione non è disponibile (mai rifiutata).
    getCurrentPosition(): Promise<GeographicPosition | undefined> {
        return notImplemented("GeolocationService.getCurrentPosition()");
    }
}

// Visibilità della pagina.
export class PageVisibilityService {
    // Registra "listener", chiamato ogni volta che la pagina smette di
    // essere visibile.
    onHidden(listener: () => void): void {
        notImplemented("PageVisibilityService.onHidden()");
    }
}

// Errore previsto di FileService: il file non si può leggere o scrivere.
export class FileAccessError extends Error {}

// File di testo scelti dall'utente in una finestra.
export class FileService {
    // Promise del testo del file scelto, oppure di undefined se l'utente
    // annulla. È rifiutata con FileAccessError se il file non si può
    // leggere.
    open(): Promise<string | undefined> {
        return notImplemented("FileService.open()");
    }

    // Salva "text" in un file, proponendo il nome "name". La Promise
    // termina quando il file è salvato o se l'utente annulla; è rifiutata
    // con FileAccessError se il file non si può scrivere.
    save(name: string, text: string): Promise<void> {
        return notImplemented("FileService.save()");
    }
}

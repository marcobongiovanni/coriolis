// ============================================================
// interfaces.js — Interfacce delle sorgenti esterne usate dal
// ViewModel.
//
// Il ViewModel conosce solo queste classi astratte: le
// implementazioni concrete (orologio di Cesium, geolocalizzazione e file
// del browser, finti oggetti nei test) vengono scelte in main.js.
// ============================================================

// Errore lanciato dai metodi di un'interfaccia non implementati.
function notImplemented(member) {
    throw new Error(`${member} non implementato`);
}

// Verifica che "object" implementi l'interfaccia "contract".
export function requireImplementation(object, contract) {
    if (!(object instanceof contract)) {
        throw new TypeError(`Serve un'implementazione di ${contract.name}`);
    }
    return object;
}

// Sorgente del tempo simulato.
export class SimulationClock {
    // Vero mentre il tempo simulato scorre.
    get running() {
        return notImplemented("SimulationClock.running");
    }

    // Avvia (true) o ferma (false) lo scorrere del tempo simulato.
    set running(value) {
        notImplemented("SimulationClock.running");
    }

    // Tempo simulato: secondi trascorsi da t = 0.
    get seconds() {
        return notImplemented("SimulationClock.seconds");
    }

    // Registra "listener", chiamato a ogni scatto dell'orologio, prima del
    // disegno della scena (anche a tempo fermo).
    onTick(listener) {
        notImplemented("SimulationClock.onTick()");
    }

    // Riporta il tempo simulato a t = 0.
    reset() {
        notImplemented("SimulationClock.reset()");
    }

    // Vero se il tempo simulato è t = 0.
    isAtStart() {
        return this.seconds === 0;
    }
}

// Posizione geografica del dispositivo.
export class GeolocationService {
    // Promise di { latitudeDeg, longitudeDeg }, oppure di undefined se
    // la posizione non è disponibile (mai rifiutata).
    getCurrentPosition() {
        return notImplemented("GeolocationService.getCurrentPosition()");
    }
}

// Errore previsto di FileService: il file non si può leggere o scrivere.
export class FileAccessError extends Error {}

// File di testo scelti dall'utente in una finestra.
export class FileService {
    // Promise del testo del file scelto, oppure di undefined se l'utente
    // annulla. È rifiutata con FileAccessError se il file non si può
    // leggere.
    open() {
        return notImplemented("FileService.open()");
    }

    // Salva "text" in un file, proponendo il nome "name". La Promise
    // termina quando il file è salvato o se l'utente annulla; è rifiutata
    // con FileAccessError se il file non si può scrivere.
    save(name, text) {
        return notImplemented("FileService.save()");
    }
}

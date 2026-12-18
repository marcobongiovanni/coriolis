// ============================================================
// controlledQuantity.js — Parte comune alle grandezze modificate da un
// controllo con maniglia: ControlledPoint e ControlledVector (vedi
// HANDLE_CONTROL.md).
//
// Conserva le coordinate della grandezza, sempre valide. Le regole di
// validità, comuni ai campi del pannello e alla maniglia, sono definite
// da ogni sottoclasse:
//   validated(coordinates)  coordinate valide ricavate da "coordinates"
//                           (complete); le coordinate precedenti si
//                           leggono ancora dalla grandezza.
// Un valore che non è un numero finito è ignorato: la coordinata conserva
// il valore precedente.
// ============================================================

// Valore "value" portato nell'intervallo { min, max }: un estremo che manca
// non è un limite.
export function limited(value, { min = -Infinity, max = Infinity }) {
    return Math.min(Math.max(value, min), max);
}

// Solo le coordinate di "changes" che sono numeri finiti.
function finiteCoordinates(changes) {
    return Object.fromEntries(Object.entries(changes).filter(([, value]) => Number.isFinite(value)));
}

export class ControlledQuantity {
    #coordinates;
    #onChange;

    // "defaults": valore predefinito di ogni coordinata;
    // "coordinates": coordinate iniziali, anche solo alcune;
    // "onChange()": chiamata a ogni successiva modifica fatta con change().
    constructor(defaults, coordinates, onChange = () => {}) {
        this.#coordinates = defaults;
        this.assign(coordinates);
        this.#onChange = onChange;
    }

    // Copia delle coordinate.
    get coordinates() {
        return { ...this.#coordinates };
    }

    // Modifica dell'utente di una o più coordinate: "changes" contiene
    // quelle da cambiare.
    change(changes) {
        this.assign(changes);
        this.#onChange();
    }

    // Come change(), ma senza chiamare onChange(): per i valori ricalcolati
    // dal modello.
    assign(changes) {
        this.#coordinates = this.validated({ ...this.#coordinates, ...finiteCoordinates(changes) });
    }
}

// ============================================================
// validatedQuantity.ts — Grandezza con coordinate sempre valide: parte
// comune a GeographicPoint e LocalVector.
//
// Le regole di validità valgono per ogni modifica, qualunque ne sia
// l'origine, e sono definite da ogni sottoclasse:
//   validated(coordinates)  coordinate valide ricavate da "coordinates"
//                           (complete); le coordinate precedenti si
//                           leggono ancora dalla grandezza.
// Un valore che non è un numero finito è ignorato: la coordinata conserva
// il valore precedente.
// ============================================================

// Estremi di un intervallo.
export interface Limits {
    readonly min?: number;
    readonly max?: number;
}

// Valore "value" portato nell'intervallo { min, max }: un estremo che manca
// non è un limite.
export function limited(value: number, { min = -Infinity, max = Infinity }: Limits): number {
    return Math.min(Math.max(value, min), max);
}

// Solo le coordinate di "changes" che sono numeri finiti.
function finiteCoordinates<C extends object>(changes: Partial<C>): Partial<C> {
    return Object.fromEntries(Object.entries(changes).filter(([, value]) => Number.isFinite(value))) as Partial<C>;
}

// "C": tipo delle coordinate, scelto da ogni sottoclasse.
export class ValidatedQuantity<C extends object> {
    #coordinates: C;
    #onChange: () => void;

    // "defaults": valore predefinito di ogni coordinata;
    // "coordinates": coordinate iniziali, anche solo alcune;
    // "onChange()": chiamata a ogni successiva modifica fatta con change().
    constructor(defaults: C, coordinates: Partial<C>, onChange: () => void = () => {}) {
        this.#coordinates = defaults;
        this.assign(coordinates);
        this.#onChange = onChange;
    }

    // Coordinate valide ricavate da "coordinates" (vedi l'intestazione del
    // file): definite da ogni sottoclasse.
    validated(coordinates: C): C {
        throw new Error("ValidatedQuantity.validated() non implementato");
    }

    // Copia delle coordinate.
    get coordinates(): C {
        return { ...this.#coordinates };
    }

    // Modifica dell'utente di una o più coordinate: "changes" contiene
    // quelle da cambiare.
    change(changes: Partial<C>): void {
        this.assign(changes);
        this.#onChange();
    }

    // Come change(), ma senza chiamare onChange(): per i valori ricalcolati
    // dal modello.
    assign(changes: Partial<C>): void {
        this.#coordinates = this.validated({ ...this.#coordinates, ...finiteCoordinates(changes) });
    }
}

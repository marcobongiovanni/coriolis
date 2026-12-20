// ============================================================
// fileData.ts — Lettura controllata dei dati di un file JSON.
//
// FileData avvolge un valore letto dal file e ne ricorda il percorso
// (es. "elements[0].position.latitude"). I suoi metodi restituiscono
// solo dati del tipo richiesto; altrimenti lanciano un InvalidFileError
// con un messaggio per l'utente.
// ============================================================

// Il contenuto del file non è quello atteso.
export class InvalidFileError extends Error {}

// Estremi compresi di un intervallo: uno che manca non è un limite.
export interface Range {
    readonly min?: number;
    readonly max?: number;
}

// Descrizione dei valori ammessi tra "min" e "max".
function describeRange(min: number, max: number): string {
    if (Number.isFinite(min) && Number.isFinite(max)) {
        return `un numero tra ${min} e ${max}`;
    }
    return Number.isFinite(min) ? `un numero maggiore o uguale a ${min}` : "un numero";
}

export class FileData {
    #value: any; // Di tipo ignoto: i metodi lo verificano prima di restituirlo
    #path: string;

    // "value": valore letto dal file; "path": suo percorso nel file ("" per
    // l'intero contenuto).
    constructor(value: unknown, path = "") {
        this.#value = value;
        this.#path = path;
    }

    // Dati del testo JSON "text".
    static parse(text: string): FileData {
        try {
            return new FileData(JSON.parse(text));
        } catch {
            throw new InvalidFileError("il testo non è in formato JSON.");
        }
    }

    // Dato "name", che deve essere un oggetto.
    object(name: string): FileData {
        const child = this.#child(name);
        child.#requireObject();
        return child;
    }

    // Elementi del dato "name", che deve essere un elenco di oggetti.
    objects(name: string): FileData[] {
        const child = this.#child(name);
        child.#require(Array.isArray(child.#value), "un elenco tra parentesi quadre");
        return child.#value.map((value: unknown, i: number) => {
            const item = new FileData(value, `${child.#path}[${i}]`);
            item.#requireObject();
            return item;
        });
    }

    // Dato "name", che deve essere un numero tra "min" e "max" compresi.
    number(name: string, { min = -Infinity, max = Infinity }: Range = {}): number {
        const child = this.#child(name);
        const value = child.#value;
        child.#require(Number.isFinite(value) && value >= min && value <= max, describeRange(min, max));
        return value;
    }

    // Dato "name", che deve essere un numero intero maggiore di 0.
    positiveInteger(name: string): number {
        const child = this.#child(name);
        child.#require(Number.isInteger(child.#value) && child.#value > 0, "un numero intero maggiore di 0");
        return child.#value;
    }

    // Dato "name", che deve essere true o false.
    boolean(name: string): boolean {
        const child = this.#child(name);
        child.#require(typeof child.#value === "boolean", "true o false");
        return child.#value;
    }

    // Errore se il valore non è un oggetto (un elenco non lo è).
    #requireObject(): void {
        const value = this.#value;
        const isObject = typeof value === "object" && value !== null && !Array.isArray(value);
        this.#require(isObject, "un gruppo di dati tra parentesi graffe");
    }

    // Dato "name" di questo oggetto; errore se manca.
    #child(name: string): FileData {
        this.#requireObject();
        const path = this.#path ? `${this.#path}.${name}` : name;
        if (!Object.hasOwn(this.#value, name)) {
            throw new InvalidFileError(`manca "${path}".`);
        }
        return new FileData(this.#value[name], path);
    }

    // Errore se "condition" è falsa; "expected" descrive i valori ammessi.
    #require(condition: boolean, expected: string): void {
        if (!condition) {
            const subject = this.#path ? `"${this.#path}"` : "il contenuto";
            throw new InvalidFileError(`${subject} deve essere ${expected}.`);
        }
    }
}

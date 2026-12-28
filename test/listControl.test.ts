// ============================================================
// Test unitari del controllo a elenco generico, senza particelle né
// simulazione.
// ============================================================

import { describe, it, expect, beforeEach } from "vitest";
import { NumberedList } from "../src/model/numberedList.ts";
import { FileAccessError } from "../src/services/interfaces.ts";
import { ListControl } from "../src/viewmodel/listControl.ts";
import { FakeFiles, createControlContext, type ControlContext } from "./helpers.ts";

// Testo di un file valido con un elemento, modificato da "changes".
function fileText(changes?: object): string {
    return JSON.stringify({ version: 1, selected: 1, elements: [{ number: 1, size: 1 }], ...changes });
}

describe("controllo a elenco generico", function () {
    let list: NumberedList<string>;
    let context: ControlContext;
    let control: ListControl<string>;
    let selections: (number | null)[];
    let files: FakeFiles;
    let errors: (string | undefined)[];
    let savable: boolean;
    let clicksExcluded: boolean;

    beforeEach(function () {
        context = createControlContext();
        files = new FakeFiles();
        errors = [];
        savable = true;
        clicksExcluded = false;
        selections = [];
        fill();
    });

    // Controllo di un nuovo insieme che contiene già "items".
    function fill(...items: string[]): void {
        list = new NumberedList();
        items.forEach((item) => list.add(item));
        let created = 0;
        control = new ListControl(list, {
            ...context.options,
            baseName: "Elemento",
            create: () => `elemento ${++created} dopo ${control.selectedId}`,
            onSelect: () => selections.push(control.selectedId),
            isClickExcluded: () => clicksExcluded,
            showNotice: (message) => errors.push(message),
            // Gli elementi sono testi: nel file c'è la loro lunghezza.
            file: {
                service: files,
                fileName: "elementi.json",
                isSavable: () => savable,
                writeItem: (item) => ({ size: item.length }),
                readItem: (data, id) => `${id}: ${data.number("size", { min: 1 })}`
            }
        });
    }

    it("all'inizio è selezionato l'ultimo elemento, se c'è", function () {
        expect(control.selectedId).toBeNull();
        fill("a", "b");
        expect(control.selectedId).toBe(2);
    });

    it("aggiunge l'elemento dato dalla regola di creazione, con l'effetto della modifica", function () {
        control.add();
        control.add();
        expect(list.items).toEqual(["elemento 1 dopo null", "elemento 2 dopo 1"]);
        expect(control.entries).toEqual([{ id: 1, name: "Elemento 1" }, { id: 2, name: "Elemento 2" }]);
        expect(context.edits).toBe(2);
        expect(selections).toEqual([1, 2]);
    });

    it("toglie l'elemento selezionato; senza elementi non si può", function () {
        expect(control.canRemove).toBe(false);
        control.add();
        expect(control.canRemove).toBe(true);
        control.remove();
        expect(list.isEmpty).toBe(true);
        expect(selections).toEqual([1, null]);
        control.remove();
        expect(context.edits).toBe(2);
    });

    it("dopo una rimozione è selezionato il seguente o, se non c'è, il precedente", function () {
        fill("a", "b", "c");
        control.select(2);
        control.remove();
        expect(control.selectedId).toBe(3);
        control.remove();
        expect(control.selectedId).toBe(1);
        control.remove();
        expect(control.selectedId).toBeNull();
    });

    it("selezionare un numero inesistente non cambia la selezione", function () {
        fill("a");
        control.select(7);
        expect(control.selectedId).toBe(1);
        expect(context.notifications).toBe(1);
    });

    it("la selezione è sempre possibile e non è una modifica dell'insieme", function () {
        control.add();
        control.add();
        context.active = false;
        expect([control.canEdit, control.canRemove]).toEqual([false, false]);
        control.select(1);
        expect(control.selectedId).toBe(1);
        expect([context.edits, context.notifications]).toEqual([2, 1]);
    });

    it("il clic nella scena seleziona l'elemento, salvo nei clic esclusi", function () {
        fill("a", "b");
        control.selectFromScene(1);
        expect(control.selectedId).toBe(1);
        clicksExcluded = true;
        control.selectFromScene(2);
        expect(control.selectedId).toBe(1);
        expect(selections).toEqual([1]);
        clicksExcluded = false;
        control.selectFromScene(2);
        expect(control.selectedId).toBe(2);
    });

    it("salva gli elementi, i numeri e la selezione", async function () {
        expect(control.canSave).toBe(false); // Insieme vuoto
        fill("a", "bb", "ccc");
        control.select(1);
        control.remove();
        await control.save();
        expect(files.saved!.name).toBe("elementi.json");
        expect(JSON.parse(files.saved!.text)).toEqual({
            version: 1, selected: 2, elements: [{ number: 2, size: 2 }, { number: 3, size: 3 }]
        });
        expect(files.saved!.text).toContain('\n    "version": 1');
        expect(context.edits).toBe(1); // Solo la rimozione
    });

    it("salva solo quando vale la condizione di salvataggio", async function () {
        fill("a");
        savable = false;
        expect(control.canSave).toBe(false);
        await control.save();
        expect(files.saved).toBeUndefined();
    });

    it("apre un file: sostituisce gli elementi, con l'effetto della modifica", async function () {
        fill("a");
        files.content = fileText({ selected: 3, elements: [{ number: 5, size: 1 }, { number: 3, size: 2, extra: true }] });
        await control.open();
        expect(list.items).toEqual(["5: 1", "3: 2"]);
        expect(control.selectedId).toBe(3);
        expect(selections).toEqual([3]);
        expect(context.edits).toBe(1);
        expect(errors).toEqual([undefined]); // Nasconde l'errore precedente
    });

    it("se si annulla o non si può modificare l'insieme, l'apertura non ha effetto", async function () {
        fill("a");
        await control.open();
        context.active = false;
        files.content = fileText({});
        expect(control.canEdit).toBe(false);
        await control.open();
        expect(list.items).toEqual(["a"]);
        expect(context.edits).toBe(0);
    });

    // LIST_CONTROL.md, File non valido: testo "File non valido: " seguito
    // dal motivo.
    it.each([
        ["{", "il testo non è in formato JSON."],
        ["[]", "il contenuto deve essere un gruppo di dati tra parentesi graffe."],
        ["null", "il contenuto deve essere un gruppo di dati tra parentesi graffe."],
        [fileText({ version: 2 }), "la versione del formato è sconosciuta."],
        [fileText({ version: undefined }), 'manca "version".'],
        [fileText({ elements: {} }), '"elements" deve essere un elenco tra parentesi quadre.'],
        [fileText({ elements: [] }), "non contiene elementi."],
        [fileText({ elements: [7] }), '"elements[0]" deve essere un gruppo di dati tra parentesi graffe.'],
        [fileText({ elements: [{ number: 1 }] }), 'manca "elements[0].size".'],
        [fileText({ elements: [{ number: 1, size: 0 }] }), '"elements[0].size" deve essere un numero maggiore o uguale a 1.'],
        [fileText({ elements: [{ number: 1, size: "3" }] }), '"elements[0].size" deve essere un numero maggiore o uguale a 1.'],
        [fileText({ elements: [{ number: 1.5, size: 1 }] }), '"elements[0].number" deve essere un numero intero maggiore di 0.'],
        [fileText({ elements: [{ number: 0, size: 1 }] }), '"elements[0].number" deve essere un numero intero maggiore di 0.'],
        [fileText({ elements: [{ number: 1, size: 1 }, { number: 1, size: 1 }] }), 'due elementi hanno lo stesso "number".'],
        [fileText({ selected: 2 }), '"selected" non è il numero di un elemento.']
    ])("file non valido %s: mostra l'avviso con il motivo e non cambia nulla", async function (text, reason) {
        fill("a");
        files.content = text;
        await control.open();
        expect(errors.at(-1)).toBe(`File non valido: ${reason}`);
        expect(list.items).toEqual(["a"]);
        expect(context.edits).toBe(0);
    });

    it("segnala se il file non si può leggere o scrivere", async function () {
        fill("a");
        files.error = new FileAccessError();
        await control.open();
        await control.save();
        expect(errors).toEqual([
            undefined, "Non è stato possibile aprire il file.", undefined, "Non è stato possibile salvare il file."
        ]);
        expect(list.items).toEqual(["a"]);
    });

    it("non nasconde un errore imprevisto", async function () {
        fill("a");
        files.error = new TypeError("imprevisto");
        await expect(control.open()).rejects.toBe(files.error);
        await expect(control.save()).rejects.toBe(files.error);
        expect(errors).toEqual([undefined, undefined]);
    });
});

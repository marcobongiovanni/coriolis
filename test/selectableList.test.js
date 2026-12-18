// ============================================================
// Test unitari dell'insieme con un elemento selezionato e del controllo
// a elenco generico, senza particelle né simulazione.
// ============================================================

import { describe, it, expect, beforeEach } from "vitest";
import { SelectableList } from "../src/model/selectableList.js";
import { FileAccessError } from "../src/services/interfaces.js";
import { ListControl } from "../src/viewmodel/listControl.js";
import { FakeFiles, createControlContext } from "./helpers.js";

// Testo di un file valido con un elemento, modificato da "changes".
function fileText(changes) {
    return JSON.stringify({ version: 1, selected: 1, elements: [{ number: 1, size: 1 }], ...changes });
}

let calls;
let list;

beforeEach(function () {
    calls = [];
    list = new SelectableList("Elemento", {
        onAdd: (item) => calls.push(["add", item]),
        onRemove: (item) => calls.push(["remove", item])
    });
});

describe("insieme con un elemento selezionato", function () {
    it("all'inizio è vuoto, senza elemento selezionato", function () {
        expect([list.isEmpty, list.selected, list.selectedId]).toEqual([true, null, null]);
        list.removeSelected();
        expect(calls).toEqual([]);
    });

    it("un elemento aggiunto va in fondo, prende il numero seguente ed è selezionato", function () {
        ["a", "b", "c"].forEach((item) => list.add(item));
        expect(list.entries.map(({ name }) => name)).toEqual(["Elemento 1", "Elemento 2", "Elemento 3"]);
        expect(list.items).toEqual(["a", "b", "c"]);
        expect(list.selected).toBe("c");
        expect(calls).toEqual([["add", "a"], ["add", "b"], ["add", "c"]]);
    });

    it("dopo una rimozione è selezionato il seguente o, se non c'è, il precedente", function () {
        ["a", "b", "c"].forEach((item) => list.add(item));
        list.select(2);
        list.removeSelected();
        expect(list.selected).toBe("c");
        list.removeSelected();
        expect(list.selected).toBe("a");
        list.removeSelected();
        expect(list.selected).toBeNull();
        expect(calls.slice(3)).toEqual([["remove", "b"], ["remove", "c"], ["remove", "a"]]);
    });

    it("i numeri non sono riutilizzati", function () {
        list.add("a");
        list.removeSelected();
        list.add("b");
        expect(list.entries).toEqual([{ id: 2, name: "Elemento 2", item: "b" }]);
    });

    it("selezionare un numero inesistente non cambia la selezione", function () {
        list.add("a");
        list.select(7);
        expect(list.selected).toBe("a");
    });

    it("sostituendo tutti gli elementi la numerazione riprende dal numero più alto", function () {
        ["a", "b", "c", "d", "e", "f"].forEach((item) => list.add(item));
        calls = [];
        list.replaceAll([{ id: 4, item: "x" }, { id: 2, item: "y" }], 4);
        expect(calls).toEqual([
            ...["a", "b", "c", "d", "e", "f"].map((item) => ["remove", item]), ["add", "x"], ["add", "y"]
        ]);
        expect(list.selected).toBe("x");
        list.add("z");
        expect(list.entries.map(({ name }) => name)).toEqual(["Elemento 4", "Elemento 2", "Elemento 5"]);
    });

    it.each([[[1, 1]], [[0]], [[1.5]], [[undefined]]])("rifiuta i numeri %j senza cambiare l'insieme", function (ids) {
        list.add("a");
        expect(() => list.replaceAll(ids.map((id) => ({ id, item: "x" })), 1)).toThrow(RangeError);
        expect(list.items).toEqual(["a"]);
    });
});

describe("controllo a elenco generico", function () {
    let context;
    let control;
    let selections;
    let files;
    let errors;
    let savable;

    beforeEach(function () {
        context = createControlContext();
        files = new FakeFiles();
        errors = [];
        savable = true;
        selections = [];
        let created = 0;
        control = new ListControl(list, {
            ...context.options,
            create: () => `elemento ${++created} dopo ${list.selected}`,
            onSelect: () => selections.push(list.selectedId),
            // Gli elementi sono testi: nel file c'è la loro lunghezza.
            file: {
                service: files,
                fileName: "elementi.json",
                isSavable: () => savable,
                writeItem: (item) => ({ size: item.length }),
                readItem: (data, id) => `${id}: ${data.number("size", { min: 1 })}`,
                showError: (message) => errors.push(message)
            }
        });
    });

    it("aggiunge l'elemento dato dalla regola di creazione, con l'effetto della modifica", function () {
        control.add();
        control.add();
        expect(list.items).toEqual(["elemento 1 dopo null", "elemento 2 dopo elemento 1 dopo null"]);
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

    it("salva gli elementi, i numeri e la selezione", async function () {
        expect(control.canSave).toBe(false); // Insieme vuoto
        ["a", "bb", "ccc"].forEach((item) => list.add(item));
        list.select(1);
        list.removeSelected();
        await control.save();
        expect(files.saved.name).toBe("elementi.json");
        expect(JSON.parse(files.saved.text)).toEqual({
            version: 1, selected: 2, elements: [{ number: 2, size: 2 }, { number: 3, size: 3 }]
        });
        expect(files.saved.text).toContain('\n    "version": 1');
        expect(context.edits).toBe(0);
    });

    it("salva solo quando vale la condizione di salvataggio", async function () {
        list.add("a");
        savable = false;
        expect(control.canSave).toBe(false);
        await control.save();
        expect(files.saved).toBeUndefined();
    });

    it("apre un file: sostituisce gli elementi, con l'effetto della modifica", async function () {
        list.add("a");
        files.content = fileText({ selected: 3, elements: [{ number: 5, size: 1 }, { number: 3, size: 2, extra: true }] });
        await control.open();
        expect(list.items).toEqual(["5: 1", "3: 2"]);
        expect(control.selectedId).toBe(3);
        expect(selections).toEqual([3]);
        expect(context.edits).toBe(1);
        expect(errors).toEqual([undefined]); // Nasconde l'errore precedente
    });

    it("se si annulla o non si può modificare l'insieme, l'apertura non ha effetto", async function () {
        list.add("a");
        await control.open();
        context.active = false;
        files.content = fileText({});
        expect(control.canEdit).toBe(false);
        await control.open();
        expect(list.items).toEqual(["a"]);
        expect(context.edits).toBe(0);
    });

    it.each([
        ["{", /JSON/],
        ["[]", /contenuto.*parentesi graffe/],
        ["null", /contenuto/],
        [fileText({ version: 2 }), /versione/],
        [fileText({ version: undefined }), /manca "version"/],
        [fileText({ elements: {} }), /"elements".*parentesi quadre/],
        [fileText({ elements: [] }), /non contiene elementi/],
        [fileText({ elements: [7] }), /"elements\[0\]"/],
        [fileText({ elements: [{ number: 1 }] }), /manca "elements\[0\]\.size"/],
        [fileText({ elements: [{ number: 1, size: 0 }] }), /"elements\[0\]\.size".*maggiore o uguale a 1/],
        [fileText({ elements: [{ number: 1, size: "3" }] }), /"elements\[0\]\.size"/],
        [fileText({ elements: [{ number: 1.5, size: 1 }] }), /"elements\[0\]\.number".*intero/],
        [fileText({ elements: [{ number: 0, size: 1 }] }), /"elements\[0\]\.number".*intero/],
        [fileText({ elements: [{ number: 1, size: 1 }, { number: 1, size: 1 }] }), /stesso "number"/],
        [fileText({ selected: 2 }), /"selected"/]
    ])("file non valido %s: mostra il motivo e non cambia nulla", async function (text, reason) {
        list.add("a");
        files.content = text;
        await control.open();
        expect(errors.at(-1)).toMatch(/^File non valido: /);
        expect(errors.at(-1)).toMatch(reason);
        expect(list.items).toEqual(["a"]);
        expect(context.edits).toBe(0);
    });

    it("segnala se il file non si può leggere o scrivere", async function () {
        list.add("a");
        files.error = new FileAccessError();
        await control.open();
        await control.save();
        expect(errors).toEqual([
            undefined, "Non è stato possibile aprire il file.", undefined, "Non è stato possibile salvare il file."
        ]);
        expect(list.items).toEqual(["a"]);
    });

    it("non nasconde un errore imprevisto", async function () {
        list.add("a");
        files.error = new TypeError("imprevisto");
        await expect(control.open()).rejects.toBe(files.error);
        await expect(control.save()).rejects.toBe(files.error);
        expect(errors).toEqual([undefined, undefined]);
    });
});

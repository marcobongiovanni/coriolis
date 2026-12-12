// ============================================================
// Test unitari dell'insieme con un elemento selezionato e del controllo
// a elenco generico, senza particelle né simulazione.
// ============================================================

import { describe, it, expect, beforeEach } from "vitest";
import { SelectableList } from "../src/model/selectableList.js";
import { ListControl } from "../src/viewmodel/listControl.js";
import { createControlContext } from "./helpers.js";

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
});

describe("controllo a elenco generico", function () {
    let context;
    let control;
    let selections;

    beforeEach(function () {
        context = createControlContext();
        selections = [];
        let created = 0;
        control = new ListControl(list, {
            ...context.options,
            create: () => `elemento ${++created} dopo ${list.selected}`,
            onSelect: () => selections.push(list.selectedId)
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
        expect([control.canAdd, control.canRemove]).toEqual([false, false]);
        control.select(1);
        expect(control.selectedId).toBe(1);
        expect([context.edits, context.notifications]).toEqual([2, 1]);
    });
});

// ============================================================
// Test unitari dell'insieme ordinato di elementi numerati, senza
// particelle né simulazione.
// ============================================================

import { describe, it, expect, beforeEach } from "vitest";
import { NumberedList } from "../src/model/numberedList.ts";

let calls: [string, string][];
let list: NumberedList<string>;

beforeEach(function () {
    calls = [];
    list = new NumberedList({
        onAdd: (item) => calls.push(["add", item]),
        onRemove: (item) => calls.push(["remove", item])
    });
});

describe("insieme di elementi numerati", function () {
    it("all'inizio è vuoto", function () {
        expect([list.isEmpty, list.items]).toEqual([true, []]);
    });

    it("un elemento aggiunto va in fondo e prende il numero seguente", function () {
        expect(["a", "b", "c"].map((item) => list.add(item))).toEqual([1, 2, 3]);
        expect(list.entries.map(({ id }) => id)).toEqual([1, 2, 3]);
        expect(list.items).toEqual(["a", "b", "c"]);
        expect(calls).toEqual([["add", "a"], ["add", "b"], ["add", "c"]]);
    });

    it("dà l'elemento con il numero indicato, se esiste", function () {
        ["a", "b"].forEach((item) => list.add(item));
        expect([2, 3, null].map((id) => list.itemWithId(id))).toEqual(["b", undefined, undefined]);
    });

    it("toglie l'elemento con il numero indicato; un numero inesistente è ignorato", function () {
        ["a", "b", "c"].forEach((item) => list.add(item));
        list.remove(2);
        list.remove(7);
        expect(list.items).toEqual(["a", "c"]);
        expect(calls.slice(3)).toEqual([["remove", "b"]]);
    });

    it("i numeri non sono riutilizzati", function () {
        list.add("a");
        list.remove(1);
        list.add("b");
        expect(list.entries).toEqual([{ id: 2, item: "b" }]);
    });

    it("sostituendo tutti gli elementi la numerazione riprende dal numero più alto", function () {
        ["a", "b", "c", "d", "e", "f"].forEach((item) => list.add(item));
        calls = [];
        list.replaceAll([{ id: 4, item: "x" }, { id: 2, item: "y" }]);
        expect(calls).toEqual([
            ...["a", "b", "c", "d", "e", "f"].map((item) => ["remove", item]), ["add", "x"], ["add", "y"]
        ]);
        list.add("z");
        expect(list.entries.map(({ id }) => id)).toEqual([4, 2, 5]);
    });

    it.each([[[1, 1]], [[0]], [[1.5]], [[undefined]]])("rifiuta i numeri %j senza cambiare l'insieme", function (ids) {
        list.add("a");
        expect(() => list.replaceAll(ids.map((id) => ({ id: id as number, item: "x" })))).toThrow(RangeError);
        expect(list.items).toEqual(["a"]);
    });
});

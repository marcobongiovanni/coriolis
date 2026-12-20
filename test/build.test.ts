// ============================================================
// Test unitari della build: rimozione dei commenti e dei tipi dal codice.
// ============================================================

import { describe, it, expect } from "vitest";
import { javascriptLines } from "../scripts/build.ts";

// Codice risultante da "lines" (righe di codice sorgente).
function strip(...lines: string[]): string[] {
    return javascriptLines(lines.join("\n")).map((line) => line.text);
}

describe("rimozione dei commenti", function () {
    it("toglie le righe di solo commento e i commenti a fine riga", function () {
        expect(strip("// intestazione", "const a = 1; // valore", "    // nota", "const b = 2;"))
            .toEqual(["const a = 1;", "const b = 2;"]);
    });

    it("non tocca ciò che sembra un commento dentro stringhe, template ed espressioni regolari", function () {
        const code = ["const a = \"https://x\";", "const b = `", "/* css */", "", "", "// testo", "`;", "const c = /\\/\\//;"];
        expect(strip(...code)).toEqual(code);
    });

    it("toglie i commenti su più righe, anche in mezzo al codice", function () {
        expect(strip("/* uno", "due */", "f(1, /* due */ 2);", "g(/* a", "b */ 3);"))
            .toEqual(["f(1,  2);", "g( 3);"]);
    });

    it("non lascia righe vuote doppie, ma conserva quelle singole", function () {
        expect(strip("a();", "", "// nota", "", "b();", "", "c();")).toEqual(["a();", "", "b();", "", "c();"]);
    });

    it("conserva il numero di riga originale", function () {
        expect(javascriptLines("// nota\n\na();\n// nota\nb();").map((line) => line.sourceLine)).toEqual([2, 4]);
    });
});

describe("rimozione dei tipi", function () {
    it("toglie le annotazioni senza lasciare spazi in più", function () {
        expect(strip(
            "const a: number = 1;",
            "function f(x: number, y?: string[]): Map<string, number> {",
            "    return g<number>(x as unknown as number, y!);",
            "}",
            "const h = { b: a as number };"
        )).toEqual([
            "const a = 1;",
            "function f(x, y) {",
            "    return g(x, y);",
            "}",
            "const h = { b: a };"
        ]);
    });

    it("toglie la sintassi delle classi che riguarda solo i tipi", function () {
        expect(strip(
            "export abstract class A<T extends B<T>> extends C<T> implements D {",
            "    readonly #x: T;",
            "    private y = 1;",
            "    abstract z(): void;",
            "}"
        )).toEqual(["export class A extends C {", "    #x;", "    y = 1;", "}"]);
    });

    it("toglie le righe di soli tipi, senza righe vuote doppie", function () {
        expect(strip(
            "import type { A } from \"./a.ts\";", "", "// nota", "interface P {", "    x: number; // campo", "", "    y: A;", "}",
            "", "a();", "", "type Q = P | null;", "", "b();"
        )).toEqual(["a();", "", "b();"]);
    });

    it("non tocca stringhe, template e caratteri accentati", function () {
        const code = ["const a = \"x: number  à\";", "const b = `", "  y as  string", "`;"];
        expect(strip(...code)).toEqual(code);
        expect(strip("const c: \"è\" | \"€\" = d;")).toEqual(["const c = d;"]);
    });

    it("conserva il numero di riga originale", function () {
        const lines = javascriptLines("type A = {\n    x: number;\n};\na();\nb();");
        expect(lines.map((line) => line.sourceLine)).toEqual([3, 4]);
    });

    it("rifiuta la sintassi che non si può solo togliere", function () {
        expect(() => strip("enum E { A }")).toThrow();
    });
});

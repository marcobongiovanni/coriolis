// ============================================================
// Test unitari della build: rimozione dei commenti dal codice.
// ============================================================

import { describe, it, expect } from "vitest";
import { linesWithoutComments } from "../scripts/build.mjs";

// Codice risultante da "lines" (righe di codice sorgente).
function strip(...lines) {
    return linesWithoutComments(lines.join("\n")).map((line) => line.text);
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
        expect(linesWithoutComments("// nota\n\na();\n// nota\nb();").map((line) => line.sourceLine)).toEqual([2, 4]);
    });
});

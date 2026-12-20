// ============================================================
// Test di coerenza tra lo schema del modello (specs/MODEL.md) e il codice
// di src/model/: segnala quando il diagramma non è stato aggiornato.
// ============================================================

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { javascriptLines } from "../scripts/build.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MODEL_DIR = join(ROOT, "src", "model");

// Diagramma delle classi: primo blocco "classDiagram" di specs/MODEL.md.
function classDiagram(): string {
    const text = readFileSync(join(ROOT, "specs", "MODEL.md"), "utf8");
    const match = text.match(/```mermaid\s*\n\s*classDiagram\n([\s\S]*?)```/);
    if (!match) {
        throw new Error("specs/MODEL.md non contiene un blocco mermaid classDiagram");
    }
    return match[1];
}

// Classi esportate da src/model/: { nome: classe base o null }.
function exportedClasses(): Record<string, string | null> {
    const classes: Record<string, string | null> = {};
    readdirSync(MODEL_DIR).filter((file) => file.endsWith(".ts")).forEach((file) => {
        // Senza i tipi (es. "<T>") la dichiarazione è più semplice da leggere.
        const code = readFileSync(join(MODEL_DIR, file), "utf8");
        const source = javascriptLines(code).map((line) => line.text).join("\n");
        for (const [, name, base] of source.matchAll(/^export class (\w+)(?: extends (\w+))?/gm)) {
            classes[name] = base ?? null;
        }
    });
    return classes;
}

// Classi dichiarate nel diagramma, esclusi gli stereotipi (es.
// <<strategy>>), che non corrispondono a classi del codice.
function diagramClasses(diagram: string): Set<string> {
    const names = [...diagram.matchAll(/^\s*class (\w+)\s*\{([^}]*)\}/gm)]
        .filter(([, , body]) => !/<<\w+>>/.test(body))
        .map(([, name]) => name);
    return new Set(names);
}

describe("schema del modello (specs/MODEL.md)", function () {
    const diagram = classDiagram();
    const code = exportedClasses();

    it("contiene esattamente le classi esportate da src/model/", function () {
        expect([...diagramClasses(diagram)].sort()).toEqual(Object.keys(code).sort());
    });

    it("indica l'ereditarietà di ogni sottoclasse", function () {
        Object.entries(code)
            .filter(([, base]) => base)
            .forEach(([name, base]) => {
                expect(diagram, `manca "${base} <|-- ${name}"`).toMatch(new RegExp(`^\\s*${base} <\\|-- ${name}\\s*$`, "m"));
            });
    });
});

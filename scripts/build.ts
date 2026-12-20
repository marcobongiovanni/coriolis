// ============================================================
// build.ts — Unisce i file di src/ in un unico script per
// Sandcastle: dist/sandcastle.js.
//
// Non usa un bundler: rimuove i tipi di TypeScript, i commenti, le
// istruzioni "import ..." e la parola "export" e concatena i file. Così il
// risultato resta leggibile, uguale al codice sorgente, e in Sandcastle
// "Cesium" resta la variabile globale fornita dalla pagina.
//
// La build toglie i tipi ma non li controlla: lo fa "npm run typecheck".
//
// L'ordine dei file si ricava dagli import relativi, a partire da
// src/main.ts: ogni file viene dopo quelli che importa. Dopo la
// concatenazione tutti i file condividono lo stesso ambito, quindi i
// nomi dichiarati al primo livello devono essere diversi in ogni file
// (la build lo verifica).
//
// Genera anche dist/sandcastle.js.map (mappa sorgente riga per riga):
// nel browser e nel debugger di VS Code i breakpoint e gli errori
// puntano direttamente ai file di src/.
//
// Uso:
//   node scripts/build.ts           genera dist/sandcastle.js
//   node scripts/build.ts --copy    ...e lo copia negli appunti
//   node scripts/build.ts --watch   rigenera a ogni modifica in src/
// Con --comments, da aggiungere a uno qualsiasi dei precedenti, i commenti
// del codice sorgente restano nel risultato.
// ============================================================

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { parse, type Comment } from "acorn";

// Cartella radice del progetto (usata anche da pages.ts e server.ts).
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENTRY = "src/main.ts";
const OUTPUT = path.join(ROOT, "dist", "sandcastle.js");
const MAP_NAME = "sandcastle.js.map";
const MAP_COMMENT = `//# sourceMappingURL=${MAP_NAME}`;

// Riga di un file sorgente con il suo numero originale; "removed" è vero se
// conteneva solo tipi o commenti.
interface SourceLine {
    text: string;
    sourceLine: number;
    removed?: boolean;
}

// Riga del file generato: "source" (indice del file in "sources") e
// "sourceLine" mancano se non viene da un file sorgente.
interface OutputLine {
    text: string;
    source?: number;
    sourceLine?: number;
}

// "comments": vero per conservare i commenti del codice sorgente.
interface BuildOptions {
    comments?: boolean;
}

// Messaggio di un errore catturato, che può essere un valore qualsiasi.
function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

// --------------------------------------------------
// Ordine dei file: dipendenze prima di chi le usa
// --------------------------------------------------
//
// Restituisce i percorsi relativi a ROOT (con "/"), dall'ingresso
// seguendo gli import relativi ("./" o "../"); gli altri (es. "cesium")
// sono forniti dalla pagina. Gli "import type" non contano: spariscono con
// i tipi.

function orderedSources(entry: string): string[] {
    const ordered: string[] = [];
    const visiting = new Set<string>();

    // Visita in profondità: prima i file importati, poi "file".
    function visit(file: string): void {
        if (ordered.includes(file)) {
            return;
        }
        if (visiting.has(file)) {
            throw new Error(`Import circolare che coinvolge ${file}.`);
        }
        visiting.add(file);
        const code = fs.readFileSync(path.join(ROOT, file), "utf8");
        for (const match of code.matchAll(/^import\s(?!type\b)[^;]*?from\s+["'](\.{1,2}\/[^"']+)["']/gm)) {
            visit(path.posix.join(path.posix.dirname(file), match[1]));
        }
        visiting.delete(file);
        ordered.push(file);
    }

    visit(entry);
    return ordered;
}

// Nomi dichiarati al primo livello (colonna 0) dalle righe di un file.
function topLevelNames(lines: SourceLine[]): string[] {
    return lines
        .map((line) => /^(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/.exec(line.text))
        .filter((match) => match !== null)
        .map((match) => match[1]);
}

// --------------------------------------------------
// Righe di un file sorgente
// --------------------------------------------------

// Righe di "code", ciascuna con il proprio numero di riga originale (per
// la mappa sorgente).
function sourceLines(code: string): SourceLine[] {
    return code.split(/\r?\n/).map((text, index) => ({ text: text, sourceLine: index }));
}

// Come sourceLines(), in JavaScript: senza i tipi e senza i commenti, a
// meno che "comments" sia vero. Le righe che contenevano solo tipi o
// commenti spariscono.
export function javascriptLines(code: string, { comments = false }: BuildOptions = {}): SourceLine[] {
    const lines = sourceLines(code);
    removeTypes(lines);
    if (!comments) {
        removeComments(lines);
    }
    return withoutRemovedLines(lines);
}

// Righe di "lines" non segnate come "removed", senza le righe vuote che
// diventerebbero doppie.
function withoutRemovedLines(lines: SourceLine[]): SourceLine[] {
    const kept: SourceLine[] = [];
    let lineSkipped = false; // Righe tolte dopo l'ultima conservata
    lines.forEach(function ({ text, sourceLine, removed }) {
        const doubledBlank = lineSkipped && text === "" && (kept.length === 0 || kept.at(-1)!.text === "");
        if (removed) {
            lineSkipped = true;
        } else if (!doubledBlank) {
            kept.push({ text, sourceLine });
            lineSkipped = false;
        }
    });
    return kept;
}

// --------------------------------------------------
// Rimozione dei tipi
// --------------------------------------------------

// Toglie i tipi di TypeScript da "lines" (modificate). Node li sostituisce
// con spazi, quindi ogni riga resta al suo posto. La sintassi che non si
// può solo togliere (es. enum) è un errore.
function removeTypes(lines: SourceLine[]): void {
    const blanked = stripTypeScriptTypes(lines.map((line) => line.text).join("\n")).split("\n");
    lines.forEach(function (line, index) {
        const text = withoutBlankedText(line.text, blanked[index]);
        line.removed = text === "" && line.text !== "";
        line.text = text;
    });
}

// Riga "blanked" senza gli spazi che hanno preso il posto dei tipi della
// riga "original", che ha la stessa lunghezza.
function withoutBlankedText(original: string, blanked: string): string {
    const isBlanked = (index: number) => /\s/.test(blanked[index]) && /\S/.test(original[index]);
    let text = "";
    let index = 0;
    while (index < blanked.length) {
        if (!isBlanked(index)) {
            text += blanked[index++];
            continue;
        }
        // Salta il tipo, compresi gli spazi al suo interno e alla fine.
        let end = index;
        while (end < blanked.length && /\s/.test(blanked[end])) {
            end++;
        }
        const spaceAfter = /\s/.test(original[end - 1]);
        // Conserva un solo spazio tra ciò che precede e ciò che segue,
        // nessuno prima della punteggiatura o a fine riga.
        if (end === blanked.length || (text.trim() !== "" && /[;,)\]]/.test(blanked[end]))) {
            text = text.trimEnd();
        } else if (spaceAfter && /\S$/.test(text)) {
            text += " ";
        }
        index = end;
    }
    return text;
}

// --------------------------------------------------
// Rimozione dei commenti
// --------------------------------------------------
//
// Toglie i commenti da "lines" (modificate), già in JavaScript. Le loro
// posizioni sono date da un parser: ciò che sembra un commento dentro una
// stringa (es. "https://") non viene toccato.

function removeComments(lines: SourceLine[]): void {
    const comments: Comment[] = [];
    const code = lines.map((line) => line.text).join("\n");
    parse(code, { ecmaVersion: "latest", sourceType: "module", locations: true, onComment: comments });

    // Dall'ultimo al primo: le posizioni dei precedenti restano valide.
    comments.reverse().forEach(function ({ loc }) {
        const { start, end } = loc!; // Presente grazie a "locations"
        const first = lines[start.line - 1];
        const last = lines[end.line - 1];
        // L'eventuale resto dell'ultima riga è unito alla prima.
        first.text = (first.text.slice(0, start.column) + last.text.slice(end.column)).trimEnd();
        for (let line = start.line - 1; line < end.line; line++) {
            lines[line].removed = line > start.line - 1 || first.text === "";
        }
    });
}

// --------------------------------------------------
// Rimozione della sintassi dei moduli, riga per riga
// --------------------------------------------------
//
// Riceve le righe di un file (vedi javascriptLines) e restituisce quelle da
// tenere.

function stripModuleSyntax(lines: SourceLine[], file: string): SourceLine[] {
    const kept: SourceLine[] = [];
    let insideImport = false;

    lines.forEach(function ({ text: line, sourceLine }) {
        if (insideImport || /^import\s/.test(line)) {
            // Un import può occupare più righe: termina al ";".
            insideImport = !/;\s*$/.test(line);
            return;
        }

        const text = line.replace(/^export\s+(?=(const|let|function|class)\b)/, "");
        if (/^\s*(import|export)\b/.test(text)) {
            throw new Error(
                `${file}:${sourceLine + 1}: sintassi di modulo non supportata ` +
                `dalla build: "${text.trim()}". Usa solo ` +
                `"import { ... } from" e "export const/let/function".`
            );
        }
        kept.push({ text, sourceLine });
    });

    // Elimina le righe vuote iniziali e finali.
    while (kept.length && kept[0].text.trim() === "") {
        kept.shift();
    }
    while (kept.length && kept[kept.length - 1].text.trim() === "") {
        kept.pop();
    }
    return kept;
}

// --------------------------------------------------
// Mappa sorgente (formato v3, una corrispondenza per riga)
// --------------------------------------------------

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Codifica Base64 VLQ di un intero, usata dalle mappe sorgente.
function vlq(value: number): string {
    let v = value < 0 ? (-value << 1) | 1 : value << 1;
    let out = "";
    do {
        let digit = v & 31;
        v >>>= 5;
        if (v > 0) {
            digit |= 32;
        }
        out += BASE64[digit];
    } while (v > 0);
    return out;
}

// Mappa sorgente (JSON) di "outputLines": "sources" sono i percorsi dei
// file sorgente, "sourcesContent" i loro contenuti.
function createSourceMap(outputLines: OutputLine[], sources: string[], sourcesContent: string[]): string {
    let previousSource = 0;
    let previousLine = 0;
    const mappings = outputLines.map(function (line) {
        if (line.source === undefined || line.sourceLine === undefined) {
            return "";
        }
        // [colonna generata, sorgente, riga, colonna]: valori relativi
        // al segmento precedente (la colonna generata riparte da 0).
        const segment =
            vlq(0) +
            vlq(line.source - previousSource) +
            vlq(line.sourceLine - previousLine) +
            vlq(0);
        previousSource = line.source;
        previousLine = line.sourceLine;
        return segment;
    }).join(";");

    return JSON.stringify({
        version: 3,
        file: "sandcastle.js",
        sources: sources.map((file) => "../" + file),
        sourcesContent: sourcesContent,
        names: [],
        mappings: mappings
    });
}

// --------------------------------------------------
// Build
// --------------------------------------------------

// Righe in JavaScript del file "file", con il contenuto "code" (vedi
// javascriptLines). Gli errori di sintassi indicano il file.
function fileLines(file: string, code: string, comments: boolean): SourceLine[] {
    try {
        return javascriptLines(code, { comments: comments });
    } catch (error) {
        throw new Error(`${file}: ${errorMessage(error)}`, { cause: error });
    }
}

// Genera dist/sandcastle.js e la sua mappa sorgente. Restituisce il
// percorso del file generato.
export function build({ comments = false }: BuildOptions = {}): string {
    const header = [
        "// ============================================================",
        "// FILE GENERATO da scripts/build.ts — non modificarlo qui.",
        "// Modifica i file di src/, poi esegui",
        "// \"npm run sandcastle\" e incolla questo file in Sandcastle.",
        "// ============================================================",
        ""
    ];

    const sources = orderedSources(ENTRY);
    const outputLines: OutputLine[] = header.map((text) => ({ text }));
    const sourcesContent: string[] = [];
    const declaredIn = new Map<string, string>(); // nome di primo livello -> file

    sources.forEach(function (file, sourceIndex) {
        const code = fs.readFileSync(path.join(ROOT, file), "utf8");
        sourcesContent.push(code);
        const lines = stripModuleSyntax(fileLines(file, code, comments), file);

        topLevelNames(lines).forEach(function (name) {
            if (declaredIn.has(name)) {
                throw new Error(
                    `"${name}" è dichiarato sia in ${declaredIn.get(name)} sia in ${file}: ` +
                    `dopo la build i file condividono lo stesso ambito, usa nomi diversi.`
                );
            }
            declaredIn.set(name, file);
        });

        if (comments) {
            outputLines.push({
                text: `// ---------------------------------------------------- ${file}`
            });
        }
        lines.forEach(function (line) {
            outputLines.push({
                text: line.text,
                source: sourceIndex,
                sourceLine: line.sourceLine
            });
        });
        outputLines.push({ text: "" });
    });

    const code = outputLines.map((line) => line.text).join("\n");

    fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
    fs.writeFileSync(OUTPUT, code + MAP_COMMENT + "\n", "utf8");
    fs.writeFileSync(
        path.join(path.dirname(OUTPUT), MAP_NAME),
        createSourceMap(outputLines, sources, sourcesContent),
        "utf8"
    );
    return OUTPUT;
}

// Testo da pubblicare (Sandcastle, GitHub Pages): senza il riferimento
// alla mappa sorgente, che esiste solo in locale.
export function sandcastleText(file: string): string {
    return fs.readFileSync(file, "utf8").replace(MAP_COMMENT + "\n", "");
}

// Copia il testo negli appunti con lo strumento del sistema operativo.
function copyToClipboard(file: string): boolean {
    const text = sandcastleText(file);
    let result;
    if (process.platform === "win32") {
        // Set-Clipboard di PowerShell con input UTF-8: "clip" rovinerebbe
        // i caratteri accentati e i simboli come "°".
        result = spawnSync("powershell.exe", [
            "-NoProfile",
            "-Command",
            "[Console]::InputEncoding = [Text.Encoding]::UTF8; " +
            "Set-Clipboard -Value ([Console]::In.ReadToEnd())"
        ], { input: text, encoding: "utf8" });
    } else if (process.platform === "darwin") {
        result = spawnSync("pbcopy", [], { input: text });
    } else {
        result = spawnSync("xclip", ["-selection", "clipboard"], { input: text });
    }
    if (result.error || result.status !== 0) {
        console.warn(
            "Impossibile copiare negli appunti: apri dist/sandcastle.js e copialo a mano."
        );
        return false;
    }
    return true;
}

// Esegue la build; con --copy copia il risultato negli appunti, con
// --watch la ripete a ogni modifica dei sorgenti, con --comments conserva i
// commenti.
function main(): void {
    const args = process.argv.slice(2);

    const options = { comments: args.includes("--comments") };
    const out = build(options);
    console.log(`Generato ${path.relative(ROOT, out)}`);

    if (args.includes("--copy") && copyToClipboard(out)) {
        console.log("Copiato negli appunti: in Sandcastle premi Ctrl+A, poi Ctrl+V.");
    }

    if (args.includes("--watch")) {
        let timer: NodeJS.Timeout | undefined;
        fs.watch(path.join(ROOT, "src"), { recursive: true }, function () {
            clearTimeout(timer);
            timer = setTimeout(function () {
                try {
                    build(options);
                    console.log(`[${new Date().toLocaleTimeString()}] Ricompilato.`);
                } catch (error) {
                    console.error(errorMessage(error));
                }
            }, 100);
        });
        console.log("In attesa di modifiche in src/ ...");
    }
}

// Eseguito solo da riga di comando, non quando viene importato.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}

// ============================================================
// ears.ts — Controllo della forma dei requisiti EARS (specs-ears/).
//
// Applica le regole di specs-ears/EARS.md ai file:
//   *_REQUIREMENTS.md  requisiti numerati
//   *_GLOSSARY.md      definizioni
//
// Controlla forma e tipo dei requisiti, numeri, riferimenti e termini.
// Non controlla il significato: due requisiti in contraddizione passano.
//
// Uso: npm run ears
// ============================================================

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT } from "./build.ts";

// Testo dei file, per nome.
export type Documents = Record<string, string>;

export interface Problem {
    file: string;
    line: number;
    message: string;
}

interface Requirement {
    id: string;
    type: string;
    text: string; // Su una riga, senza la nota "Verification:"
    file: string;
    line: number;
}

// Tipo di un requisito con una sola parola chiave; con più parole è
// "complex", senza è "ubiquitous".
const SINGLE_KEYWORD_TYPES: Record<string, string> = {
    WHERE: "optional",
    WHILE: "state",
    WHEN: "event",
    IF: "unwanted"
};

// Ordine delle clausole: WHERE, WHILE, WHEN oppure IF ... THEN. Ogni parola
// chiave compare al massimo una volta.
const CLAUSES = /^(?:(WHERE) .+?, )?(?:(WHILE) .+?, )?(?:(WHEN) .+?, |(IF) .+?, THEN )?[Tt]he system SHALL\b/;
const KEYWORDS = /\b(?:WHERE|WHILE|WHEN|IF)\b/g;

// Espressioni che non si possono verificare senza una misura o una
// condizione precisa (espressioni regolari). Mancano di proposito parole con
// un uso legittimo frequente: "clear" (svuotare), "normal" (normale locale),
// "different", "large", "small", "immediately".
const VAGUE_EXPRESSIONS = [
    // Qualità senza misura
    "adequate(?:ly)?", "appropriate(?:ly)?", "suitabl[ey]", "proper(?:ly)?", "correctly", "intuitive(?:ly)?",
    "simpl[ey]", "eas(?:y|ily)", "convenient(?:ly)?", "clearly", "readable", "legible", "pleasant", "modern",
    "user-friendly", "robust", "reliabl[ey]", "flexible", "efficient(?:ly)?", "effective(?:ly)?",
    "optimal(?:ly)?", "reasonabl[ey]", "sufficient(?:ly)?", "acceptabl[ey]", "significant(?:ly)?",
    // Tempi e velocità senza misura; "faster than real time" è un confronto
    "fast", "quick(?:ly)?", "rapid(?:ly)?", "slow(?:ly)?", "smooth(?:ly)?", "promptly", "timely",
    "as soon as possible", "in real time",
    // Quantità e frequenza indefinite
    "approximately", "roughly", "almost", "nearly", "enough", "some", "several", "various", "numerous",
    "many", "few", "often", "sometimes", "occasionally", "rarely", "usually", "normally", "generally", "typically",
    // Condizioni indefinite
    "(?:if|where|when|as) (?:possible|necessary|needed|required|appropriate|applicable)", "possibly",
    "preferably", "ideally",
    // Elenchi aperti e alternative ambigue
    "etc\\.?", "and so on", "and similar", "and the like", "such as", "for example", "for instance", "e\\.g\\.",
    "and/or"
];
const VAGUE_WORDS = new RegExp(`(?<!\\w)(?:${VAGUE_EXPRESSIONS.join("|")})(?!\\w)`, "gi");

const REQUIREMENT_START = /^- \*\*([A-Z]+-\d{3})\*\* \(([^)]+)\) — (.*)$/;
const REQUIREMENT_ID = /\b[A-Z]+-\d{3}\b/g;
const TERM = /\*\*([^*]+)\*\*/g;
// Dopo il termine può esserci quello italiano tra parentesi, anche su più righe.
const DEFINITION = /^\s*- \*\*([^*]+)\*\*(?:\s+\([^)]*\))?[^:\n]*:/gm;

// Testo su una sola riga.
function singleLine(text: string): string {
    return text.replace(/\s+/g, " ").trim();
}

// Numero di riga (da 1) della posizione "index" di "text".
function lineAt(text: string, index: number): number {
    return text.slice(0, index).split("\n").length;
}

// File di "documents" il cui nome termina con "suffix".
function filesOfKind(documents: Documents, suffix: string): [string, string][] {
    return Object.entries(documents).filter(([name]) => name.endsWith(suffix));
}

// Termini definiti in "text", nella forma "- **Termine**: ...".
export function definedTerms(text: string): string[] {
    return [...text.matchAll(DEFINITION)].map((match) => singleLine(match[1]));
}

// Requisiti di un file, più i problemi delle righe che dovrebbero esserlo.
// Un requisito va dal suo punto dell'elenco al punto o titolo successivo.
function parseRequirements(file: string, text: string): { requirements: Requirement[]; problems: Problem[] } {
    const requirements: Requirement[] = [];
    const problems: Problem[] = [];
    let current: Requirement | null = null;
    text.split("\n").forEach((content, index) => {
        const line = index + 1;
        const start = content.match(REQUIREMENT_START);
        if (start) {
            current = { id: start[1], type: start[2], text: start[3], file, line };
            requirements.push(current);
        } else if (/^(?:- |#)/.test(content)) {
            current = null;
        } else if (current) {
            current.text += `\n${content}`;
        }
        if (!current && /^- \*\*[A-Za-z]+-\d+/.test(content)) {
            problems.push({ file, line, message: "requisito scritto male: atteso \"- **ABC-001** (type) — text\"" });
        } else if (!current && /\bSHALL\b/.test(content)) {
            problems.push({ file, line, message: "requisito senza numero" });
        }
    });
    requirements.forEach((requirement) => {
        requirement.text = singleLine(requirement.text.split(/\n\s*Verification:/)[0]);
    });
    return { requirements, problems };
}

// Messaggi sulla forma di un requisito: clausole, tipo e parole vaghe.
function formProblems({ type, text }: Requirement): string[] {
    const messages: string[] = [];
    const clauses = text.match(CLAUSES);
    if (!clauses) {
        messages.push("la frase non segue l'ordine WHERE, WHILE, WHEN oppure IF ... THEN, the system SHALL");
    } else {
        const keywords = clauses.slice(1).filter(Boolean);
        if ((text.match(KEYWORDS) ?? []).length !== keywords.length) {
            messages.push("una parola chiave è ripetuta o fuori posto");
        }
        const expected = keywords.length > 1
            ? "complex"
            : SINGLE_KEYWORD_TYPES[keywords[0]] ?? "ubiquitous";
        if (type !== expected) {
            messages.push(`il tipo è "${type}", ma la frase è di tipo "${expected}"`);
        }
    }
    if ((text.match(/\bSHALL\b/g) ?? []).length > 1) {
        messages.push("più di un SHALL: dividere il requisito");
    }
    for (const [words] of text.matchAll(VAGUE_WORDS)) {
        messages.push(`"${words}" non è verificabile`);
    }
    return messages;
}

// Numeri ripetuti o non in ordine crescente nel loro file.
function numberingProblems(requirements: Requirement[]): Problem[] {
    const first = new Map<string, Requirement>();
    const problems: Problem[] = [];
    requirements.forEach((requirement, index) => {
        const { id, file, line } = requirement;
        const same = first.get(id);
        const previous = requirements[index - 1];
        if (same) {
            problems.push({ file, line, message: `${id} è già usato in ${same.file}:${same.line}` });
        } else if (previous?.file === file && previous.id.split("-")[0] === id.split("-")[0] && previous.id > id) {
            problems.push({ file, line, message: `${id} è dopo ${previous.id}` });
        }
        first.set(id, same ?? requirement);
    });
    return problems;
}

// Numeri citati che non corrispondono a nessun requisito.
function referenceProblems(documents: Documents, ids: Set<string>): Problem[] {
    const prefixes = new Set([...ids].map((id) => id.split("-")[0]));
    return Object.entries(documents).flatMap(([file, text]) =>
        [...text.matchAll(REQUIREMENT_ID)]
            .filter(([id]) => prefixes.has(id.split("-")[0]) && !ids.has(id))
            .map((match) => ({ file, line: lineAt(text, match.index), message: `${match[0]} non esiste` })));
}

// Termini in grassetto non definiti, nei requisiti e nei glossari.
function termProblems(documents: Documents, terms: Set<string>): Problem[] {
    return [...filesOfKind(documents, "_REQUIREMENTS.md"), ...filesOfKind(documents, "_GLOSSARY.md")]
        .flatMap(([file, text]) => [...text.matchAll(TERM)]
            .map((match) => ({ term: singleLine(match[1]), index: match.index }))
            .filter(({ term }) => !/^[A-Z]+-\d+$/i.test(term) && !terms.has(term))
            .map(({ term, index }) => ({ file, line: lineAt(text, index), message: `"${term}" non è definito` })));
}

// Problemi dei documenti EARS, in ordine di file e di riga.
// "externalTerms": termini definiti nelle altre specifiche.
export function checkEars(documents: Documents, externalTerms: string[] = []): Problem[] {
    const parsed = filesOfKind(documents, "_REQUIREMENTS.md").map(([file, text]) => parseRequirements(file, text));
    const requirements = parsed.flatMap((result) => result.requirements);
    const glossaries = filesOfKind(documents, "_GLOSSARY.md");
    const terms = new Set([...externalTerms, ...glossaries.flatMap(([, text]) => definedTerms(text))]);

    return [
        ...parsed.flatMap((result) => result.problems),
        ...requirements.flatMap((requirement) => formProblems(requirement).map((message) => ({
            file: requirement.file, line: requirement.line, message: `${requirement.id}: ${message}`
        }))),
        ...numberingProblems(requirements),
        ...referenceProblems(documents, new Set(requirements.map(({ id }) => id))),
        ...termProblems(documents, terms)
    ].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

// File .md della cartella "directory" del progetto.
function readDocuments(directory: string): Documents {
    const folder = path.join(ROOT, directory);
    return Object.fromEntries(fs.readdirSync(folder)
        .filter((name) => name.endsWith(".md"))
        .map((name) => [name, fs.readFileSync(path.join(folder, name), "utf8").replaceAll("\r\n", "\n")]));
}

// Problemi dei file in specs-ears/, con i termini definiti anche in specs/.
export function checkProject(): Problem[] {
    const externalTerms = Object.values(readDocuments("specs")).flatMap(definedTerms);
    return checkEars(readDocuments("specs-ears"), externalTerms);
}

// Mostra i problemi; se ce ne sono il comando termina con un errore.
function main(): void {
    const problems = checkProject();
    problems.forEach(({ file, line, message }) => console.error(`specs-ears/${file}:${line}  ${message}`));
    if (problems.length > 0) {
        console.error(`\nProblemi trovati: ${problems.length}.`);
        process.exitCode = 1;
    } else {
        console.log("Requisiti EARS: nessun problema di forma.");
    }
}

// Eseguito solo da riga di comando, non quando viene importato.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}

// ============================================================
// Test del controllo dei requisiti EARS (scripts/ears.ts) e dei file in
// specs-ears/.
// ============================================================

import { describe, it, expect } from "vitest";
import { checkEars, checkProject, type Documents } from "../scripts/ears.ts";

// Messaggi per un file di requisiti con le righe "lines", più eventuali
// altri file. Il termine "Reset" è definito nel glossario comune.
function messages(lines: string[], others: Documents = {}): string[] {
    return checkEars({
        "A_REQUIREMENTS.md": lines.join("\n"),
        "COMMON_GLOSSARY.md": "- **Reset**: return to t = 0.",
        ...others
    }).map(({ message }) => message);
}

describe("forma dei requisiti EARS", function () {
    it.each([
        ["ubiquitous", "The system SHALL show the altitude."],
        ["state", "WHILE the simulation is stopped, the system SHALL show the altitude."],
        ["event", "WHEN \"Stop\" is pressed, the system SHALL perform the **Reset**."],
        ["optional", "WHERE the test clock is in use, the system SHALL show the command."],
        ["unwanted", "IF the file is not valid, THEN the system SHALL show an error message."],
        ["complex", "WHILE the simulation is running, WHEN the page is hidden, the system SHALL pause."],
        ["complex", "WHERE the user clock is in use, WHILE the simulation is running, IF the update stops, THEN the system SHALL pause."]
    ])("%s: \"%s\" è accettato", function (type, text) {
        expect(messages([`- **A-001** (${type}) — ${text}`])).toEqual([]);
    });

    it("un requisito può continuare su più righe, con un elenco e una nota di verifica", function () {
        expect(messages([
            "- **A-001** (event) — WHEN the button is pressed, the",
            "  system SHALL:",
            "  - stop;",
            "  - show the altitude.",
            "",
            "  Verification: WHEN possible, IF needed."
        ])).toEqual([]);
    });

    it.each([
        ["event", "WHEN a key is pressed, WHILE it is running, the system SHALL stop.", "fuori posto"],
        ["event", "WHEN the file is missing, the scene SHALL change.", "non segue l'ordine"],
        ["unwanted", "IF the file is missing, the system SHALL stop.", "non segue l'ordine"],
        ["ubiquitous", "The system should stop.", "non segue l'ordine"],
        ["ubiquitous", "Il sistema DEVE fermarsi.", "non segue l'ordine"],
        ["ubiquitous", "The system SHALL stop and SHALL show a message.", "più di un SHALL"],
        ["state", "WHEN a key is pressed, the system SHALL stop.", "di tipo \"event\""]
    ])("%s: \"%s\" è segnalato", function (type, text, message) {
        expect(messages([`- **A-001** (${type}) — ${text}`])).toEqual([expect.stringContaining(message)]);
    });

    it.each([
        "in a simple way", "correctly", "the state quickly", "approximately 10 s", "a message often", "it if needed",
        "it where possible", "the data, etc.", "the altitude and/or the velocity", "the altitude, for example"
    ])("\"%s\" non si può verificare", function (words) {
        expect(messages([`- **A-001** (ubiquitous) — The system SHALL show ${words}`]))
            .toEqual([expect.stringContaining("non è verificabile")]);
    });

    it.each([
        "the time, 600 times faster than real time", "a light grey area", "a sequence of different durations",
        "the breakfast"
    ])("\"%s\" è accettato", function (words) {
        expect(messages([`- **A-001** (ubiquitous) — The system SHALL show ${words}.`])).toEqual([]);
    });

    it("segnala i requisiti senza numero o con il numero scritto male", function () {
        expect(messages([
            "- The system SHALL show the altitude.",
            "- **A-1** (ubiquitous) — The system SHALL show the altitude."
        ])).toEqual(["requisito senza numero", expect.stringContaining("scritto male")]);
    });
});

describe("numeri, riferimenti e termini", function () {
    const requirement = (id: string) => `- **${id}** (ubiquitous) — The system SHALL show the altitude.`;

    it("un numero ripetuto o fuori ordine è segnalato, un salto no", function () {
        expect(messages([requirement("A-001"), requirement("A-010")])).toEqual([]);
        expect(messages([requirement("A-002"), requirement("A-002")])).toEqual(["A-002 è già usato in A_REQUIREMENTS.md:1"]);
        expect(messages([requirement("A-002"), requirement("A-001")])).toEqual(["A-001 è dopo A-002"]);
    });

    it("un numero citato deve esistere", function () {
        const glossary = "- **Altitude**: see A-001 and A-002.";
        expect(messages([requirement("A-001")], { "A_GLOSSARY.md": glossary })).toEqual(["A-002 non esiste"]);
    });

    it("un termine in grassetto deve essere definito, anche se va a capo", function () {
        const line = "- **A-001** (ubiquitous) — The system SHALL show the **Highest\n  altitude**.";
        expect(messages([line])).toEqual(["\"Highest altitude\" non è definito"]);
        expect(messages([line], { "A_GLOSSARY.md": "- **Highest altitude**: highest value." })).toEqual([]);
        expect(messages([line], { "A_GLOSSARY.md": "- **Highest altitude** (Quota\n  massima): highest value." })).toEqual([]);
    });

    it("ogni problema indica file e riga", function () {
        expect(checkEars({ "A_REQUIREMENTS.md": `# Titolo\n\n${requirement("A-001")}\n${requirement("A-001")}` }))
            .toEqual([{ file: "A_REQUIREMENTS.md", line: 4, message: "A-001 è già usato in A_REQUIREMENTS.md:3" }]);
    });
});

describe("requisiti del progetto (specs-ears/)", function () {
    it("rispettano le regole", function () {
        expect(checkProject()).toEqual([]);
    });
});

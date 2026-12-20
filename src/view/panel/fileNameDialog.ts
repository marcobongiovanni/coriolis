// ============================================================
// fileNameDialog.ts — Finestra della pagina che chiede il nome del file
// da salvare, usata quando non è disponibile quella del sistema operativo
// (vedi "Finestra di salvataggio" in specs/LIST_CONTROL.md).
// ============================================================

import { element } from "./dom.ts";

// Chiede il nome del file proponendo "defaultName". Promise del nome, o di
// undefined se l'utente annulla (pulsante "Annulla" o tasto Esc).
export function askFileName(defaultName: string): Promise<string | undefined> {
    return new Promise((resolve) => {
        const input = element("input", { type: "text", value: defaultName, required: true });
        const form = element("form", { method: "dialog" }, [
            element("label", {}, ["Nome del file", input]),
            element("p", { textContent: "Il file sarà salvato nella cartella dei download." }),
            element("div", { className: "sim-dialog-buttons" }, [
                // Il primo pulsante è quello usato dal tasto Invio.
                element("button", { value: "save", textContent: "Salva" }),
                element("button", { value: "", textContent: "Annulla", formNoValidate: true })
            ])
        ]);
        const dialog = element("dialog", { className: "sim-dialog" }, [form]);
        dialog.addEventListener("close", () => {
            dialog.remove();
            resolve(dialog.returnValue === "save" ? input.value.trim() || defaultName : undefined);
        });
        document.body.append(dialog);
        dialog.showModal();
        // Seleziona il nome senza l'estensione, pronto da sostituire.
        input.focus();
        input.setSelectionRange(0, defaultName.lastIndexOf("."));
    });
}

// ============================================================
// pageVisibility.ts — PageVisibilityService basato sulla Page Visibility
// API del browser.
//
// La pagina smette di essere visibile quando la sua scheda è nascosta o
// la finestra è ridotta a icona.
// ============================================================

import { PageVisibilityService } from "./interfaces.ts";

export class BrowserPageVisibilityService extends PageVisibilityService {
    #document: Document;

    // "document": documento della pagina.
    constructor(document: Document) {
        super();
        this.#document = document;
    }

    // Gli ascoltatori sono chiamati nell'ordine di registrazione.
    onHidden(listener: () => void): void {
        this.#document.addEventListener("visibilitychange", () => {
            if (this.#document.visibilityState === "hidden") {
                listener();
            }
        });
    }
}

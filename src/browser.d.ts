// ============================================================
// browser.d.ts — Proprietà di "window" che TypeScript non conosce.
// Serve solo al controllo dei tipi (npm run typecheck): non fa parte del
// codice eseguito.
// ============================================================

interface Window {
    // Finestra "Salva con nome" del sistema operativo: manca in alcuni
    // browser (vedi services/browserFiles.ts).
    showSaveFilePicker?(options: {
        suggestedName?: string;
        types?: { description?: string; accept: Record<string, string[]> }[];
    }): Promise<FileSystemFileHandle>;

    // Oggetto usato dai test end-to-end (vedi main.ts).
    __coriolis?: object;
}

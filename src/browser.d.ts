// ============================================================
// browser.d.ts — Proprietà di "window" che TypeScript non conosce.
// Serve solo al controllo dei tipi (npm run typecheck): non fa parte del
// codice eseguito.
// ============================================================

// Oggetto in sola lettura usato dai test end-to-end (vedi main.ts).
interface TestAccess {
    readonly viewer: import("cesium").Viewer;
    readonly simulation: import("./model/simulation.ts").Simulation;
    readonly viewModel: import("./viewmodel/simulationViewModel.ts").SimulationViewModel;
    // Particella selezionata, se c'è.
    readonly particle: import("./model/particle.ts").Particle | undefined;
    readonly sceneObjects: import("./view/scene/sceneView.ts").SceneView["testObjects"];
}

interface Window {
    // Finestra "Salva con nome" del sistema operativo: manca in alcuni
    // browser (vedi services/browserFiles.ts).
    showSaveFilePicker?(options: {
        suggestedName?: string;
        types?: { description?: string; accept: Record<string, string[]> }[];
    }): Promise<FileSystemFileHandle>;

    // Assegnato da main.ts all'avvio.
    __coriolis: TestAccess;
}

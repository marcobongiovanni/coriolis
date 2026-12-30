// ============================================================
// main.ts — Avvio dell'applicazione (composition root).
//
// Crea il modello, le implementazioni delle interfacce dei servizi,
// il ViewModel e le viste, e li collega. È l'unico punto che conosce
// tutte le classi concrete.
//
//   Modello      Simulation, Particle       (src/model)
//   Servizi      CesiumSimulationClock o    (src/services)
//                TestSimulationClock,
//                BrowserGeolocationService,
//                BrowserFileService,
//                BrowserPageVisibilityService
//   ViewModel    SimulationViewModel        (src/viewmodel)
//   Viste        PanelView, SceneView       (src/view)
// ============================================================

import * as Cesium from "cesium";
import { Simulation } from "./model/simulation.ts";
import { BrowserFileService } from "./services/browserFiles.ts";
import { BrowserGeolocationService } from "./services/browserGeolocation.ts";
import { CesiumSimulationClock } from "./services/cesiumClock.ts";
import { BrowserPageVisibilityService } from "./services/pageVisibility.ts";
import { TestSimulationClock } from "./services/testClock.ts";
import { askFileName } from "./view/panel/fileNameDialog.ts";
import { PanelView } from "./view/panel/panelView.ts";
import { SceneView } from "./view/scene/sceneView.ts";
import { SimulationViewModel } from "./viewmodel/simulationViewModel.ts";

const TIME_SCALE = 600; // 1 secondo reale = 600 secondi simulati

// Il ViewModel è creato prima del Viewer, quindi a ogni scatto
// dell'orologio avanza per primo: Cesium aggiorna le entità nello stesso
// scatto e deve trovare lo stato del nuovo istante.
//
// Orologio del tempo simulato: quello di test con "?clock=test"
// nell'indirizzo della pagina, altrimenti quello utente, basato
// sull'orologio di Cesium.
const clock = new Cesium.Clock();
const useTestClock = new URLSearchParams(window.location.search).get("clock") === "test";
const simulation = new Simulation();
const viewModel = new SimulationViewModel(
    simulation,
    useTestClock ? new TestSimulationClock() : new CesiumSimulationClock(clock, TIME_SCALE),
    new BrowserGeolocationService(navigator.geolocation),
    new BrowserFileService(askFileName),
    new BrowserPageVisibilityService(document)
);

const viewer = new Cesium.Viewer("cesiumContainer", {
    clockViewModel: new Cesium.ClockViewModel(clock),
    // Nessun comando di Cesium nella scena (CAMERA.md, Comandi: "Non ci
    // sono altri comandi"): né orologio e linea del tempo, né ricerca,
    // vista iniziale, scelta 3D/2D/Columbus, scelta della mappa di base,
    // schermo intero e aiuto. L'aiuto descriverebbe i comandi del mouse di
    // Cesium, sostituiti da quelli di CameraRig.
    animation: false,
    timeline: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    baseLayerPicker: false,
    fullscreenButton: false,
    navigationHelpButton: false,
    // Senza la scelta della mappa di base, la mappa e il terreno sono
    // indicati qui: gli stessi che la scelta selezionava all'avvio (la
    // prima voce di ciascun elenco), cioè le immagini aeree Bing Maps di
    // Cesium ion (stile predefinito di fromWorldImagery: AERIAL) e
    // l'ellissoide WGS84 senza rilievo.
    baseLayer: Cesium.ImageryLayer.fromWorldImagery({}),
    terrainProvider: new Cesium.EllipsoidTerrainProvider({ ellipsoid: Cesium.Ellipsoid.WGS84 }),
    // La particella selezionata è indicata dalla sfera e dal pannello.
    infoBox: false,
    selectionIndicator: false,
    // Oggetti semitrasparenti (sfera, frecce, figure inattive delle
    // maniglie) disegnati dal più lontano al più vicino. Il metodo
    // predefinito di Cesium, indipendente dall'ordine, non li mostra su
    // alcuni telefoni Android (visto su Ulefone Armor 8 Pro).
    orderIndependentTranslucency: false
});

// Prima il pannello: dà alla vista 3D la sua dimensione definitiva,
// usata dalla scena per l'inquadratura iniziale.
new PanelView(viewer.container as HTMLElement, viewModel);
const sceneView = new SceneView(viewer, viewModel);

viewModel.locateStartPosition();

// Oggetto in sola lettura usato dai test end-to-end (Playwright) per
// verificare lo stato della scena. Non ha effetti sulla simulazione.
window.__coriolis = {
    viewer: viewer,
    simulation: simulation,
    viewModel: viewModel,
    // Letti al momento, perché cambiano durante l'uso.
    get particle() {
        return simulation.particles.itemWithId(viewModel.particlesControl.selectedId);
    },
    get sceneObjects() {
        return sceneView.testObjects;
    }
};

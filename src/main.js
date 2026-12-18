// ============================================================
// main.js — Avvio dell'applicazione (composition root).
//
// Crea il modello, le implementazioni delle interfacce dei servizi,
// il ViewModel e le viste, e li collega. È l'unico punto che conosce
// tutte le classi concrete.
//
//   Modello      Simulation, Particle       (src/model)
//   Servizi      CesiumSimulationClock,     (src/services)
//                BrowserGeolocationService,
//                BrowserFileService
//   ViewModel    SimulationViewModel        (src/viewmodel)
//   Viste        PanelView, SceneView       (src/view)
// ============================================================

import * as Cesium from "cesium";
import { Simulation } from "./model/simulation.js";
import { BrowserFileService } from "./services/browserFiles.js";
import { BrowserGeolocationService } from "./services/browserGeolocation.js";
import { CesiumSimulationClock } from "./services/cesiumClock.js";
import { askFileName } from "./view/panel/fileNameDialog.js";
import { PanelView } from "./view/panel/panelView.js";
import { SceneView } from "./view/scene/sceneView.js";
import { SimulationViewModel } from "./viewmodel/simulationViewModel.js";

const TIME_SCALE = 600; // 1 secondo reale = 600 secondi simulati

// Il ViewModel è creato prima del Viewer, quindi a ogni scatto
// dell'orologio avanza per primo: Cesium aggiorna le entità nello stesso
// scatto e deve trovare lo stato del nuovo istante.
const clock = new Cesium.Clock();
const simulation = new Simulation();
const viewModel = new SimulationViewModel(
    simulation,
    new CesiumSimulationClock(clock, TIME_SCALE),
    new BrowserGeolocationService(navigator.geolocation),
    new BrowserFileService(askFileName)
);

const viewer = new Cesium.Viewer("cesiumContainer", {
    clockViewModel: new Cesium.ClockViewModel(clock),
    animation: false,
    timeline: false,
    // La particella selezionata è indicata dalla sfera e dal pannello.
    infoBox: false,
    selectionIndicator: false,
    // Descriverebbe i comandi del mouse di Cesium, sostituiti da quelli di
    // CameraRig.
    navigationHelpButton: false,
    // Oggetti semitrasparenti (sfera, frecce, figure inattive delle
    // maniglie) disegnati dal più lontano al più vicino. Il metodo
    // predefinito di Cesium, indipendente dall'ordine, non li mostra su
    // alcuni telefoni Android (visto su Ulefone Armor 8 Pro).
    orderIndependentTranslucency: false
});

// Prima il pannello: dà alla vista 3D la sua dimensione definitiva,
// usata dalla scena per l'inquadratura iniziale.
new PanelView(viewer.container, viewModel);
const sceneView = new SceneView(viewer, viewModel);

viewModel.locateStartPosition();

// Oggetto in sola lettura usato dai test end-to-end (Playwright) per
// verificare lo stato della scena. Non ha effetti sulla simulazione.
window.__coriolis = {
    viewer: viewer,
    simulation: simulation,
    // Letti al momento, perché cambiano durante l'uso.
    get particle() {
        const { selectedId } = viewModel.particlesControl;
        return simulation.particles.entries.find(({ id }) => id === selectedId)?.item;
    },
    get cameraMode() {
        return viewModel.cameraMode;
    },
    get sceneObjects() {
        return sceneView.testObjects;
    }
};

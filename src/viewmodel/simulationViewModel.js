// ============================================================
// simulationViewModel.js — Stato e comandi dell'interfaccia.
//
// Collega le viste al modello (Simulation). Non conosce componenti
// dell'interfaccia: riceve il tempo, la posizione geografica e i file
// tramite le interfacce SimulationClock, GeolocationService e
// FileService.
//
// Ogni elemento della scena corrisponde a un nodo della gerarchia del
// modello (SceneNode, vedi Simulation):
//   Terra                                               -> Earth
//   particelle                                          -> Particle
//   frecce della velocità e dell'accelerazione di Coriolis -> VectorQuantity
//   traiettorie                                         -> Trajectory
//   terne nella posizione iniziale                      -> EnuFrame
//   asse di rotazione                                   -> RotationAxis
// Le maniglie della posizione e della velocità iniziale e le telecamere
// sono invece stato dell'interfaccia (vedi ParticleHandles e Camera), come
// la sfera con cui è disegnata una particella (vedi particleSphere.js).
// Cesium disegna nel sistema ECEF: il ViewModel esprime ogni elemento
// nelle coordinate della Terra.
//
// Eventi emessi (vedi on()):
//   "change"            lo stato mostrato dalle viste è cambiato
//   "frame" (frame)     calcolato lo stato di un nuovo istante
//   "error" (message)   messaggio per l'utente (undefined = nascondi)
//   "startPositionLocated" la posizione predefinita è diventata quella
//                         del PC
// ============================================================

import { METERS_PER_KM, bySystem } from "../geometry/referenceFrames.js";
import { POINT_LIMITS } from "../model/geographicPoint.js";
import { VECTOR_LIMITS } from "../model/localVector.js";
import { readParticleData, writeParticleData } from "../persistence/particleData.js";
import {
    FileService, GeolocationService, SimulationClock, requireImplementation
} from "../services/interfaces.js";
import { Camera } from "./camera.js";
import { CartesianControl } from "./cartesianControl.js";
import { HandleSlot } from "./handleSlot.js";
import { deepFreeze } from "./immutable.js";
import { ListControl } from "./listControl.js";
import { Observable } from "./observable.js";
import { ParticleHandles } from "./particleHandles.js";
import { freePositionNear } from "./particlePlacement.js";
import { sphereCenterAt } from "./particleSphere.js";
import { ParticleViewModel, allVisible } from "./particleViewModel.js";
import { SphericalControl } from "./sphericalControl.js";
import { CORIOLIS_METERS_PER_MS2, VELOCITY_METERS_PER_MS } from "./vectorScales.js";

const PARTICLES_FILE_NAME = "particelle.json";

export const PICK_REQUIRES_RESET_MESSAGE =
    "Per selezionare un nuovo punto premi prima il pulsante Stop.";

export class SimulationViewModel {
    #events = new Observable();

    // Stato e controlli: si leggono con le proprietà omonime.
    #cameraMode = "eci";
    #cameras; // Telecamere ferme in World (eci) e nella Terra (ecef)
    #pickMode = false;
    #particlesControl;
    #startPositionControl;
    #velocityControls;

    // Maniglie collegate ai controlli: quelle della particella selezionata
    // (vedi #followSelection).
    #handleSlots = { position: new HandleSlot(), velocities: bySystem(() => new HandleSlot()) };

    #simulation;
    #particleViewModels = new WeakMap(); // Particle -> ParticleViewModel
    #particleHandles = new WeakMap();    // Particle -> ParticleHandles
    #particlesFromFile = new WeakSet();  // Particelle lette da un file
    #clock;
    #geolocation;
    #frame;

    // "clock", "geolocation" e "files" devono implementare
    // SimulationClock, GeolocationService e FileService. Parte da t = 0.
    constructor(simulation, clock, geolocation, files) {
        this.#simulation = simulation;
        this.#cameras = { eci: new Camera(simulation.world), ecef: new Camera(simulation.earth) };
        this.#clock = requireImplementation(clock, SimulationClock);
        this.#geolocation = requireImplementation(geolocation, GeolocationService);
        // Attivazione ed effetto delle modifiche comuni ai controlli
        // delle condizioni a t = 0.
        const atStart = {
            isActive: () => this.editableAtStart,
            edit: (change) => this.#editAtStart(change),
            notify: () => this.#events.emit("change")
        };
        this.#particlesControl = new ListControl(simulation.particles, {
            ...atStart,
            baseName: "Particella",
            create: () => this.#createParticle(),
            onSelect: () => this.#followSelection(),
            notify: () => this.#refreshFrame(),
            file: {
                service: requireImplementation(files, FileService),
                fileName: PARTICLES_FILE_NAME,
                isSavable: () => this.editable,
                writeItem: (particle) => writeParticleData({
                    position: particle.startPosition.coordinates,
                    velocity: particle.velocity.ecef.coordinates,
                    visibility: this.#particleViewModels.get(particle).visibility
                }),
                readItem: (data, id) => this.#readParticle(data, id),
                showError: (message) => this.#events.emit("error", message)
            }
        });
        this.#startPositionControl = new CartesianControl(this.#handleSlots.position, {
            altitudeUnit: { name: "km", meters: METERS_PER_KM }, altitudeStep: 10, ...atStart
        });
        this.#velocityControls = Object.freeze(bySystem((system) => new SphericalControl(this.#handleSlots.velocities[system], {
            magnitudeUnit: { name: "km/h" }, magnitudeStep: 100, ...atStart
        })));
        this.#followSelection();
        this.#restarted();
        this.#clock.onTick(() => this.#followClock());
    }

    // Registra "listener", chiamato a ogni emissione di "event" (vedi
    // l'intestazione del file). Solo il ViewModel emette gli eventi.
    on(event, listener) {
        this.#events.on(event, listener);
    }

    // --------------------------------------------------
    // PROPRIETÀ
    // --------------------------------------------------

    // Telecamera attiva: quella ferma in "eci" oppure quella ferma in
    // "ecef". Ognuna conserva la propria posa.
    get cameraMode() {
        return this.#cameraMode;
    }

    // Vero mentre si attende il clic sul globo che sceglie il punto.
    get pickMode() {
        return this.#pickMode;
    }

    // Controllo a elenco delle particelle (ListControl).
    get particlesControl() {
        return this.#particlesControl;
    }

    // Controllo della posizione iniziale della particella selezionata
    // (CartesianControl).
    get startPositionControl() {
        return this.#startPositionControl;
    }

    // Controlli della velocità iniziale assoluta (eci) e relativa (ecef)
    // della particella selezionata (SphericalControl): l'ultima velocità
    // modificata determina l'altra.
    get velocityControls() {
        return this.#velocityControls;
    }

    // Vero mentre il tempo simulato scorre.
    get running() {
        return this.#clock.running;
    }

    // Il modello di Terra si modifica solo a simulazione ferma o in
    // pausa (le altre condizioni iniziali solo a t = 0, vedi
    // editableAtStart).
    get editable() {
        return !this.running;
    }

    // L'insieme delle particelle e la loro posizione e velocità iniziale
    // si modificano solo a simulazione ferma a t = 0: non in pausa né durante la simulazione.
    get editableAtStart() {
        return this.editable && this.#clock.isAtStart();
    }

    // Modello di Terra: sfera (true) o ellissoide (false).
    get sphericalEarth() {
        return this.#simulation.earth.spherical;
    }

    // Vero se la simulazione si può avviare o mettere in pausa.
    get canTogglePlay() {
        return !this.#simulation.particles.isEmpty;
    }

    // Vero se si può chiedere di scegliere il punto sul globo (la scelta è
    // permessa solo a t = 0, vedi togglePickMode).
    get canTogglePickMode() {
        return this.editable && !this.#simulation.particles.isEmpty;
    }

    // Particelle nell'ordine dell'elenco (ParticleViewModel).
    get particles() {
        return this.#simulation.particles.entries.map(({ id, item }) => {
            if (!this.#particleViewModels.has(item)) {
                this.#addParticleViewModel(id, item);
            }
            return this.#particleViewModels.get(item);
        });
    }

    // Particella selezionata (ParticleViewModel); undefined se non ce ne
    // sono.
    get selectedParticle() {
        return this.particles.find(({ id }) => id === this.particlesControl.selectedId);
    }

    // Elementi visibili della particella selezionata, per tipo e sistema
    // di riferimento, in sola lettura; undefined se non ce ne sono.
    get visibility() {
        return this.selectedParticle?.visibility;
    }

    // Posa { position, direction, up } della telecamera attiva in ECEF
    // all'istante "seconds" [s simulati].
    cameraPose(seconds) {
        return this.#cameras[this.cameraMode].expressedIn(this.#simulation.earth, seconds);
    }

    // Scala con cui le velocità sono rappresentate nella scena [m per m/s].
    get velocityScale() {
        return VELOCITY_METERS_PER_MS;
    }

    // Scala con cui l'accelerazione di Coriolis è rappresentata nella scena
    // [m per m/s²].
    get coriolisScale() {
        return CORIOLIS_METERS_PER_MS2;
    }

    // Direzione dell'asse di rotazione terrestre (verso il Polo Nord), in
    // ECEF. La Terra ruota attorno all'asse, quindi è la stessa in ogni
    // istante.
    get rotationAxis() {
        const { earth, rotationAxis } = this.#simulation;
        return rotationAxis.axesIn(earth, 0)[2]; // L'asse è l'asse Z del nodo
    }

    // Stato della scena nell'istante corrente, in sola lettura (vedi
    // #computeFrame).
    get frame() {
        return this.#frame;
    }

    // --------------------------------------------------
    // COMANDI
    // --------------------------------------------------

    // Avvia o mette in pausa la simulazione; l'avvio chiude la
    // selezione del punto e disattiva le maniglie (i controlli di
    // posizione e velocità perdono il focus). Senza particelle non ha
    // effetto.
    togglePlay() {
        if (!this.canTogglePlay) {
            return;
        }
        this.#clock.running = !this.#clock.running;
        if (this.running) {
            this.#pickMode = false;
            this.startPositionControl.setHandleMode(null);
            Object.values(this.velocityControls).forEach((control) => control.setHandleMode(null));
        }
        this.#events.emit("change");
    }

    // Stop = Reset: riporta la simulazione a t = 0 con le condizioni
    // iniziali correnti.
    stop() {
        this.#editSetup(() => this.#hideError());
    }

    // Il punto si può scegliere solo a t = 0 e per una particella
    // selezionata; uscire dalla modalità di selezione è sempre permesso.
    togglePickMode() {
        if (!this.canTogglePickMode) {
            return;
        }
        if (!this.pickMode && !this.editableAtStart) {
            this.#events.emit("error", PICK_REQUIRES_RESET_MESSAGE);
            return;
        }
        this.#hideError();
        this.#pickMode = !this.pickMode;
        this.#events.emit("change");
    }

    // Punto scelto sul globo. Restituisce true se è stato accettato.
    pickStartPosition(latitudeDeg, longitudeDeg) {
        if (!this.pickMode || !this.editableAtStart) {
            return false;
        }
        this.#pickMode = false;
        this.startPositionControl.change({ latitudeDeg, longitudeDeg });
        return true;
    }

    // Modello di Terra: sfera (true) o ellissoide (false). La simulazione
    // riparte da t = 0 (vedi #editSetup).
    setSphericalEarth(spherical) {
        this.#editSetup(() => {
            this.#simulation.earth.spherical = spherical;
        });
    }

    // Telecamera attiva ("eci" o "ecef"). Attivo anche durante la
    // simulazione.
    setCameraMode(mode) {
        this.#cameraMode = mode;
        this.#events.emit("change");
    }

    // L'utente ha spostato la telecamera "system": "pose" è la nuova
    // posa in ECEF all'istante "seconds" [s simulati].
    moveCamera(system, pose, seconds) {
        const camera = this.#cameras[system];
        camera.setFrom(this.#simulation.earth, pose, seconds);
        camera.movedByUser = true;
    }

    // Inquadra la posizione predefinita con le telecamere che l'utente
    // non ha ancora spostato. "tanHalfFovWidth": tangente del semiangolo
    // del campo visivo lungo la larghezza della vista.
    frameStartPosition(tanHalfFovWidth) {
        const { earth } = this.#simulation;
        const startFrame = this.#simulation.defaultStartFrame();
        const target = sphereCenterAt(startFrame.position, earth.model);
        Object.values(this.#cameras)
            .filter((camera) => !camera.movedByUser)
            .forEach((camera) => camera.frameStartPosition(earth, startFrame, target, tanHalfFovWidth));
    }

    // Mostra o nasconde un elemento della particella selezionata.
    // item: "frame", "track", "velocity" o "coriolis"; frame: "eci" o
    // "ecef". Attivo anche durante la simulazione: agisce solo sulla vista.
    setVisibility(item, frame, show) {
        this.selectedParticle?.setVisibility(item, frame, show);
    }

    // Usa la posizione del PC come latitudine e longitudine della
    // posizione predefinita. Sposta anche l'unica particella presente, se
    // non proviene da un file, è ancora nella posizione predefinita
    // precedente e la simulazione è ferma a t = 0.
    async locateStartPosition() {
        const position = await this.#geolocation.getCurrentPosition();
        if (!position) {
            return;
        }
        const { latitudeDeg, longitudeDeg } = position;
        const { defaultPosition, particles } = this.#simulation;
        const previous = defaultPosition.coordinates;
        const current = this.startPositionControl.coordinates;
        const untouched = particles.items.length === 1 &&
            !this.#particlesFromFile.has(this.#selectedModel) &&
            Object.keys(previous).every((name) => current[name] === previous[name]);

        defaultPosition.change({ latitudeDeg, longitudeDeg });
        if (untouched && this.editableAtStart) {
            this.startPositionControl.change({ latitudeDeg, longitudeDeg });
        }
        this.#events.emit("startPositionLocated");
    }

    // --------------------------------------------------
    // AVANZAMENTO DEL TEMPO
    // --------------------------------------------------

    // A ogni scatto dell'orologio: porta la simulazione all'istante
    // dell'orologio. A tempo fermo non fa nulla.
    #followClock() {
        const { seconds } = this.#clock;
        if (seconds !== this.#frame.seconds) {
            this.#computeFrame(seconds);
        }
    }

    // Porta la simulazione all'istante "seconds" [s simulati] e calcola lo
    // stato della scena, letto dalle viste con "frame":
    //   seconds    l'istante;
    //   particles  { numero: stato } di ogni particella, in coordinate
    //              ECEF (vedi ParticleViewModel.stateAt);
    //   selected   stato della particella selezionata (undefined se non
    //              ce ne sono);
    //   handles    pose delle maniglie della particella selezionata
    //              (vedi ParticleHandles.posesIn; undefined se non ce ne
    //              sono);
    //   status     valori mostrati nel pannello.
    #computeFrame(seconds) {
        const { earth } = this.#simulation;
        this.#simulation.advanceTo(seconds);

        const particles = Object.fromEntries(this.particles.map((particle) => [
            particle.id, particle.stateAt(seconds)
        ]));
        const selected = particles[this.particlesControl.selectedId];
        this.#frame = deepFreeze({
            seconds: seconds,
            particles: particles,
            selected: selected,
            handles: this.#selectedHandles?.posesIn(earth, seconds),
            status: { timeSeconds: seconds, ...selected?.status }
        });
        this.#events.emit("frame", this.#frame);
    }

    // --------------------------------------------------
    // INTERNI
    // --------------------------------------------------

    // Modifica delle condizioni iniziali: ignorata durante la simulazione
    // (la notifica riallinea comunque le viste), altrimenti la
    // simulazione riparte da t = 0 con le nuove condizioni.
    #editSetup(change) {
        if (this.running) {
            this.#events.emit("change");
            return;
        }
        change();
        this.#restarted();
    }

    // Riporta modello e orologio a t = 0 e notifica le viste.
    #restarted() {
        this.#simulation.reset();
        this.#clock.reset();
        this.#refreshFrame(0);
    }

    // Ricalcola lo stato dell'istante "seconds" (quello corrente se non
    // indicato) e notifica le viste.
    #refreshFrame(seconds = this.#frame.seconds) {
        this.#computeFrame(seconds);
        this.#events.emit("change");
    }

    // Particella selezionata nel modello (Particle); undefined se non ce ne
    // sono.
    get #selectedModel() {
        const { selectedId } = this.particlesControl;
        return this.#simulation.particles.entries.find(({ id }) => id === selectedId)?.item;
    }

    // Nuova particella accanto a quella selezionata o, se non ce ne sono,
    // nella posizione predefinita.
    #createParticle() {
        const { earth, particles } = this.#simulation;
        const neighbor = this.#selectedModel;
        return this.#simulation.createParticle(neighbor && freePositionNear(neighbor, particles.items, earth.model));
    }

    // Crea il ParticleViewModel della particella "particle" con numero "id".
    // Senza "visibility" tutti i suoi elementi sono visibili.
    #addParticleViewModel(id, particle, visibility) {
        const notify = () => this.#events.emit("change");
        this.#particleViewModels.set(
            particle, new ParticleViewModel(id, particle, this.#simulation.earth, notify, visibility)
        );
    }

    // Crea la particella con numero "id" dai suoi dati nel file (FileData).
    #readParticle(data, id) {
        const { position, velocity, visibility } = readParticleData(data, {
            visibleItems: allVisible(), positionLimits: POINT_LIMITS, velocityLimits: VECTOR_LIMITS
        });
        const particle = this.#simulation.createParticle(position);
        particle.velocity.ecef.change(velocity);
        this.#addParticleViewModel(id, particle, visibility);
        this.#particlesFromFile.add(particle);
        return particle;
    }

    // Maniglie della particella selezionata (ParticleHandles), create al
    // primo uso; undefined se non ci sono particelle.
    get #selectedHandles() {
        const particle = this.#selectedModel;
        if (particle && !this.#particleHandles.has(particle)) {
            this.#particleHandles.set(particle, new ParticleHandles(particle));
        }
        return this.#particleHandles.get(particle);
    }

    // Collega i controlli della posizione e della velocità alla particella
    // selezionata. Senza particelle non si può scegliere il punto sul globo.
    #followSelection() {
        const handles = this.#selectedHandles;
        this.#handleSlots.position.connect(handles?.position ?? null);
        Object.entries(this.#handleSlots.velocities).forEach(([system, slot]) => {
            slot.connect(handles?.velocities[system] ?? null);
        });
        this.#pickMode = this.pickMode && handles !== undefined;
    }

    // Modifica "change" delle particelle, della posizione iniziale o della
    // velocità iniziale: ignorata se non si è a t = 0 a simulazione ferma (la
    // notifica riallinea comunque le viste).
    #editAtStart(change) {
        if (!this.editableAtStart) {
            this.#events.emit("change");
            return;
        }
        this.#editSetup(change);
    }

    // Chiede alle viste di nascondere il messaggio di errore.
    #hideError() {
        this.#events.emit("error", undefined);
    }
}

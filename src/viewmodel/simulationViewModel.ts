// ============================================================
// simulationViewModel.ts — Stato e comandi dell'interfaccia.
//
// Collega le viste al modello (Simulation). Non conosce componenti
// dell'interfaccia: riceve il tempo, la posizione geografica, i file e la
// visibilità della pagina tramite le interfacce SimulationClock,
// GeolocationService, FileService e PageVisibilityService.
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
// la sfera con cui è disegnata una particella (vedi particleSphere.ts).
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

import type * as Cesium from "cesium";
import { METERS_PER_KM, bySystem, type BySystem, type ReferenceSystem } from "../geometry/referenceFrames.ts";
import { POINT_LIMITS, type PointCoordinates } from "../model/geographicPoint.ts";
import { VECTOR_LIMITS } from "../model/localVector.ts";
import type { Particle } from "../model/particle.ts";
import type { Simulation } from "../model/simulation.ts";
import type { FileData } from "../persistence/fileData.ts";
import { readParticleData, writeParticleData } from "../persistence/particleData.ts";
import {
    FileService, GeolocationService, PageVisibilityService, SimulationClock, requireImplementation
} from "../services/interfaces.ts";
import { Camera } from "./camera.ts";
import type { CameraPose } from "./cameraFraming.ts";
import { CartesianControl } from "./cartesianControl.ts";
import type { CartesianHandle } from "./cartesianHandle.ts";
import { HandleSlot } from "./handleSlot.ts";
import { deepFreeze } from "./immutable.ts";
import { ListControl } from "./listControl.ts";
import { Observable } from "./observable.ts";
import { ParticleHandles, type HandlePoses } from "./particleHandles.ts";
import { freePositionNear } from "./particlePlacement.ts";
import { sphereCenterAt } from "./particleSphere.ts";
import {
    ParticleViewModel, allVisible, type ParticleFrame, type ParticleStatus, type Visibility
} from "./particleViewModel.ts";
import { SphericalControl } from "./sphericalControl.ts";
import type { SphericalHandle } from "./sphericalHandle.ts";
import { CORIOLIS_METERS_PER_MS2, VELOCITY_METERS_PER_MS } from "./vectorScales.ts";

const PARTICLES_FILE_NAME = "particelle.json";

export const PICK_REQUIRES_RESET_MESSAGE =
    "Per selezionare un nuovo punto premi prima il pulsante Stop.";

// Campo "Avanza di" del comando di avanzamento [s]: limiti, cifre decimali
// e valore iniziale.
export const ADVANCE_FIELD = Object.freeze({ min: 0.1, max: 10000, decimals: 1, initial: 10 });

// Valore "x" (maggiore o uguale a 0) arrotondato a "decimals" cifre
// decimali; a metà si arrotonda per eccesso. La virgola è spostata nel testo
// del numero: 1.45 in binario è poco meno di 1.45, quindi toFixed darebbe
// 1.4. Un valore non finito dà NaN.
function roundedHalfUp(x: number, decimals: number): number {
    const [digits, exponent = "0"] = String(x).split("e");
    return Math.round(Number(`${digits}e${Number(exponent) + decimals}`)) / 10 ** decimals;
}

export const ADVANCE_LIMITS_MESSAGE =
    `L'avanzamento deve essere tra ${ADVANCE_FIELD.min} e ${ADVANCE_FIELD.max} s.`;

// Stato della scena in un istante, in coordinate ECEF.
export interface SceneFrame {
    seconds: number;                          // L'istante [s simulati]
    particles: Record<number, ParticleFrame>; // Stato di ogni particella, per numero
    selected: ParticleFrame | undefined;      // Particella selezionata, se c'è
    handles: HandlePoses | undefined;         // Maniglie della particella selezionata
    // Valori mostrati nel pannello: senza particelle è definito solo il tempo.
    status: { timeSeconds: number } & Partial<ParticleStatus>;
}

// Argomenti degli eventi emessi (vedi l'intestazione del file).
export interface SimulationEvents {
    change: [];
    frame: [frame: SceneFrame];
    error: [message: string | undefined];
    startPositionLocated: [];
}

export class SimulationViewModel {
    #events = new Observable<SimulationEvents>();

    // Stato e controlli: si leggono con le proprietà omonime.
    #cameraMode: ReferenceSystem = "eci";
    #cameras: BySystem<Camera>; // Telecamere ferme in World (eci) e nella Terra (ecef)
    #pickMode = false;
    #particlesControl: ListControl<Particle>;
    #startPositionControl: CartesianControl;
    #velocityControls: Readonly<BySystem<SphericalControl>>;

    // Maniglie collegate ai controlli: quelle della particella selezionata
    // (vedi #followSelection).
    #handleSlots = {
        position: new HandleSlot<CartesianHandle>(),
        velocities: bySystem(() => new HandleSlot<SphericalHandle>())
    };

    #simulation: Simulation;
    #particleViewModels = new WeakMap<Particle, ParticleViewModel>();
    #particleHandles = new WeakMap<Particle, ParticleHandles>();
    #particlesFromFile = new WeakSet<Particle>(); // Particelle lette da un file
    #clock: SimulationClock;
    #geolocation: GeolocationService;
    #frame!: SceneFrame; // Calcolato alla fine del costruttore

    // "clock", "geolocation", "files" e "pageVisibility" devono implementare
    // SimulationClock, GeolocationService, FileService e
    // PageVisibilityService. Parte da t = 0.
    constructor(
        simulation: Simulation, clock: SimulationClock, geolocation: GeolocationService, files: FileService,
        pageVisibility: PageVisibilityService
    ) {
        this.#simulation = simulation;
        this.#cameras = { eci: new Camera(simulation.world), ecef: new Camera(simulation.earth) };
        this.#clock = requireImplementation(clock, SimulationClock);
        this.#geolocation = requireImplementation(geolocation, GeolocationService);
        // Attivazione ed effetto delle modifiche comuni ai controlli
        // delle condizioni a t = 0.
        const atStart = {
            isActive: () => this.editableAtStart,
            edit: (change: () => void) => this.#editAtStart(change),
            notify: () => this.#events.emit("change")
        };
        this.#particlesControl = new ListControl(simulation.particles, {
            ...atStart,
            baseName: "Particella",
            create: () => this.#createParticle(),
            onSelect: () => this.#followSelection(),
            notify: () => this.#refreshFrame(),
            isClickExcluded: () => this.pickMode,
            showNotice: (message) => this.#events.emit("error", message),
            file: {
                service: requireImplementation(files, FileService),
                fileName: PARTICLES_FILE_NAME,
                isSavable: () => this.editable,
                writeItem: (particle) => writeParticleData({
                    position: particle.startPosition.coordinates,
                    velocity: particle.velocity.ecef.coordinates,
                    visibility: this.#particleViewModels.get(particle)!.visibility
                }),
                readItem: (data, id) => this.#readParticle(data, id)
            }
        });
        // Quota minima: quella della posizione iniziale nel modello (0 km).
        this.#startPositionControl = new CartesianControl(this.#handleSlots.position, {
            altitudeUnit: { name: "km", meters: METERS_PER_KM }, altitudeStep: 10,
            minAltitude: POINT_LIMITS.altitude.min / METERS_PER_KM, ...atStart
        });
        this.#velocityControls = Object.freeze(bySystem((system) => new SphericalControl(this.#handleSlots.velocities[system], {
            magnitudeUnit: { name: "km/h" }, magnitudeStep: 100, ...atStart
        })));
        this.#followSelection();
        this.#restarted();
        this.#clock.onTick(() => this.#followClock());
        // Dopo un'interruzione l'orologio si è già fermato.
        this.#clock.onInterrupted(() => this.#events.emit("change"));
        requireImplementation(pageVisibility, PageVisibilityService).onHidden(() => this.#pause());
    }

    // Registra "listener", chiamato a ogni emissione di "event" (vedi
    // l'intestazione del file). Solo il ViewModel emette gli eventi.
    on<K extends keyof SimulationEvents>(event: K, listener: (...args: SimulationEvents[K]) => void): void {
        this.#events.on(event, listener);
    }

    // --------------------------------------------------
    // PROPRIETÀ
    // --------------------------------------------------

    // Telecamera attiva: quella ferma in "eci" oppure quella ferma in
    // "ecef". Ognuna conserva la propria posa.
    get cameraMode(): ReferenceSystem {
        return this.#cameraMode;
    }

    // Vero mentre si attende il clic sul globo che sceglie il punto.
    get pickMode(): boolean {
        return this.#pickMode;
    }

    // Controllo a elenco delle particelle.
    get particlesControl(): ListControl<Particle> {
        return this.#particlesControl;
    }

    // Controllo della posizione iniziale della particella selezionata.
    get startPositionControl(): CartesianControl {
        return this.#startPositionControl;
    }

    // Controlli della velocità iniziale assoluta (eci) e relativa (ecef)
    // della particella selezionata: l'ultima velocità
    // modificata determina l'altra.
    get velocityControls(): Readonly<BySystem<SphericalControl>> {
        return this.#velocityControls;
    }

    // Vero mentre il tempo simulato scorre.
    get running(): boolean {
        return this.#clock.running;
    }

    // Stato della simulazione (SIMULATION.md): ferma a t = 0, in corso
    // mentre il tempo simulato scorre, in pausa a t > 0 con il tempo fermo.

    // Il modello di Terra si modifica solo a simulazione non in corso:
    // ferma o in pausa (le altre condizioni iniziali solo a simulazione
    // ferma, vedi editableAtStart).
    get editable(): boolean {
        return !this.running;
    }

    // L'insieme delle particelle e la loro posizione e velocità iniziale
    // si modificano solo a simulazione ferma: non in pausa né durante la
    // simulazione.
    get editableAtStart(): boolean {
        return this.editable && this.#clock.isAtStart();
    }

    // Vero se si può eseguire lo stop (Reset): solo in pausa, non a
    // simulazione ferma né in corso.
    get canStop(): boolean {
        return this.editable && !this.#clock.isAtStart();
    }

    // Modello di Terra: sfera (true) o ellissoide (false).
    get sphericalEarth(): boolean {
        return this.#simulation.earth.spherical;
    }

    // Vero se la simulazione si può avviare o mettere in pausa: non con
    // l'orologio di test, dove il tempo avanza con il comando di
    // avanzamento.
    get canTogglePlay(): boolean {
        return !this.#simulation.particles.isEmpty && !this.advanceAvailable;
    }

    // Vero se è offerto il comando di avanzamento: solo se l'orologio lo
    // supporta (orologio di test). Non cambia durante l'uso.
    get advanceAvailable(): boolean {
        return this.#clock.canAdvance;
    }

    // Vero se il comando di avanzamento è offerto e attivo: serve almeno una
    // particella.
    get canAdvance(): boolean {
        return this.advanceAvailable && !this.#simulation.particles.isEmpty;
    }

    // Campo "Avanza di" del comando di avanzamento (vedi ADVANCE_FIELD).
    get advanceField(): typeof ADVANCE_FIELD {
        return ADVANCE_FIELD;
    }

    // Vero se si può chiedere di scegliere il punto sul globo (la scelta è
    // permessa solo a t = 0, vedi togglePickMode).
    get canTogglePickMode(): boolean {
        return this.editable && !this.#simulation.particles.isEmpty;
    }

    // Particelle nell'ordine dell'elenco.
    get particles(): ParticleViewModel[] {
        return this.#simulation.particles.entries.map(({ id, item }) => {
            if (!this.#particleViewModels.has(item)) {
                this.#addParticleViewModel(id, item);
            }
            return this.#particleViewModels.get(item)!;
        });
    }

    // Particella selezionata; undefined se non ce ne sono.
    get selectedParticle(): ParticleViewModel | undefined {
        return this.particles.find(({ id }) => id === this.particlesControl.selectedId);
    }

    // Elementi visibili della particella selezionata, per tipo e sistema
    // di riferimento, in sola lettura; undefined se non ce ne sono.
    get visibility(): Visibility | undefined {
        return this.selectedParticle?.visibility;
    }

    // Posa della telecamera attiva in ECEF
    // all'istante "seconds" [s simulati].
    cameraPose(seconds: number): CameraPose {
        return this.#cameras[this.cameraMode].expressedIn(this.#simulation.earth, seconds);
    }

    // Scala con cui le velocità sono rappresentate nella scena [m per m/s].
    get velocityScale(): number {
        return VELOCITY_METERS_PER_MS;
    }

    // Scala con cui l'accelerazione di Coriolis è rappresentata nella scena
    // [m per m/s²].
    get coriolisScale(): number {
        return CORIOLIS_METERS_PER_MS2;
    }

    // Direzione dell'asse di rotazione terrestre (verso il Polo Nord), in
    // ECEF. La Terra ruota attorno all'asse, quindi è la stessa in ogni
    // istante.
    get rotationAxis(): Cesium.Cartesian3 {
        const { earth, rotationAxis } = this.#simulation;
        return rotationAxis.axesIn(earth, 0)[2]; // L'asse è l'asse Z del nodo
    }

    // Stato della scena nell'istante corrente, in sola lettura (vedi
    // #computeFrame).
    get frame(): SceneFrame {
        return this.#frame;
    }

    // --------------------------------------------------
    // COMANDI
    // --------------------------------------------------

    // Avvia o mette in pausa la simulazione; l'avvio chiude la
    // selezione del punto e disattiva le maniglie (i controlli di
    // posizione e velocità perdono il focus). Senza particelle non ha
    // effetto.
    togglePlay(): void {
        if (!this.canTogglePlay) {
            return;
        }
        this.#clock.running = !this.#clock.running;
        if (this.running) {
            this.#leaveStart();
        }
        this.#events.emit("change");
    }

    // Comando di avanzamento: fa avanzare il tempo simulato di "seconds"
    // [s], arrotondati a ADVANCE_FIELD.decimals cifre decimali (a metà, per
    // eccesso), e lascia la simulazione in pausa. Come l'avvio, chiude la selezione del punto e
    // disattiva le maniglie. Un valore fuori dai limiti di ADVANCE_FIELD
    // (o non numerico) mostra un messaggio di errore e non fa avanzare.
    advance(seconds: number): void {
        if (!this.canAdvance) {
            return;
        }
        const { min, max, decimals } = ADVANCE_FIELD;
        const rounded = roundedHalfUp(seconds, decimals);
        if (!(rounded >= min && rounded <= max)) {
            this.#events.emit("error", ADVANCE_LIMITS_MESSAGE);
            return;
        }
        this.#hideError();
        this.#leaveStart();
        this.#clock.advance(rounded);
        this.#events.emit("change");
    }

    // Stop = Reset: riporta la simulazione a t = 0 con le condizioni
    // iniziali correnti. Solo in pausa (vedi canStop); altrimenti è
    // ignorato (la notifica riallinea comunque le viste).
    stop(): void {
        if (!this.canStop) {
            this.#events.emit("change");
            return;
        }
        this.#editSetup(() => this.#hideError());
    }

    // Il punto si può scegliere solo a t = 0 e per una particella
    // selezionata; uscire dalla modalità di selezione è sempre permesso.
    togglePickMode(): void {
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
    pickStartPosition(latitudeDeg: number, longitudeDeg: number): boolean {
        if (!this.pickMode || !this.editableAtStart) {
            return false;
        }
        this.#pickMode = false;
        this.startPositionControl.change({ latitudeDeg, longitudeDeg });
        return true;
    }

    // Modello di Terra: sfera (true) o ellissoide (false). La simulazione
    // riparte da t = 0 (vedi #editSetup).
    setSphericalEarth(spherical: boolean): void {
        this.#editSetup(() => {
            this.#simulation.earth.spherical = spherical;
        });
    }

    // Telecamera attiva. Attivo anche durante la
    // simulazione.
    setCameraMode(mode: ReferenceSystem): void {
        this.#cameraMode = mode;
        this.#events.emit("change");
    }

    // L'utente ha spostato la telecamera "system": "pose" è la nuova
    // posa in ECEF all'istante "seconds" [s simulati].
    moveCamera(system: ReferenceSystem, pose: CameraPose, seconds: number): void {
        const camera = this.#cameras[system];
        camera.setFrom(this.#simulation.earth, pose, seconds);
        camera.movedByUser = true;
    }

    // Inquadra la posizione predefinita con le telecamere che l'utente
    // non ha ancora spostato. "tanHalfFovWidth": tangente del semiangolo
    // del campo visivo lungo la larghezza della vista.
    frameStartPosition(tanHalfFovWidth: number): void {
        const { earth } = this.#simulation;
        const startFrame = this.#simulation.defaultStartFrame();
        const target = sphereCenterAt(startFrame.position, earth.model);
        Object.values(this.#cameras)
            .filter((camera) => !camera.movedByUser)
            .forEach((camera) => camera.frameStartPosition(earth, startFrame, target, tanHalfFovWidth));
    }

    // Mostra o nasconde un elemento della particella selezionata. Attivo
    // anche durante la simulazione: agisce solo sulla vista.
    setVisibility(item: keyof Visibility, frame: ReferenceSystem, show: boolean): void {
        this.selectedParticle?.setVisibility(item, frame, show);
    }

    // Usa la posizione del PC come latitudine e longitudine della
    // posizione predefinita. Sposta anche l'unica particella presente, se
    // non proviene da un file, è ancora nella posizione predefinita
    // precedente e la simulazione è ferma a t = 0.
    async locateStartPosition(): Promise<void> {
        const position = await this.#geolocation.getCurrentPosition();
        if (!position) {
            return;
        }
        const { latitudeDeg, longitudeDeg } = position;
        const { defaultPosition, particles } = this.#simulation;
        const previous = defaultPosition.coordinates;
        const current = this.startPositionControl.coordinates;
        const untouched = particles.items.length === 1 &&
            !this.#particlesFromFile.has(this.#selectedModel!) &&
            (Object.keys(previous) as (keyof PointCoordinates)[]).every((name) => current[name] === previous[name]);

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
    #followClock(): void {
        const { seconds } = this.#clock;
        if (seconds !== this.#frame.seconds) {
            this.#computeFrame(seconds);
        }
    }

    // Porta la simulazione all'istante "seconds" [s simulati] e calcola lo
    // stato della scena, letto dalle viste con "frame".
    #computeFrame(seconds: number): void {
        const { earth } = this.#simulation;
        this.#simulation.advanceTo(seconds);

        const particles = Object.fromEntries(this.particles.map((particle) => [
            particle.id, particle.stateAt(seconds)
        ]));
        const selected = particles[this.particlesControl.selectedId!];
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

    // Mette in pausa la simulazione in corso; altrimenti non ha effetto.
    #pause(): void {
        if (this.running) {
            this.#clock.running = false;
            this.#events.emit("change");
        }
    }

    // Modifica delle condizioni iniziali: ignorata durante la simulazione
    // (la notifica riallinea comunque le viste), altrimenti la
    // simulazione riparte da t = 0 con le nuove condizioni.
    #editSetup(change: () => void): void {
        if (this.running) {
            this.#events.emit("change");
            return;
        }
        change();
        this.#restarted();
    }

    // Riporta modello e orologio a t = 0 e notifica le viste.
    #restarted(): void {
        this.#simulation.reset();
        this.#clock.reset();
        this.#refreshFrame(0);
    }

    // Ricalcola lo stato dell'istante "seconds" (quello corrente se non
    // indicato) e notifica le viste.
    #refreshFrame(seconds = this.#frame.seconds): void {
        this.#computeFrame(seconds);
        this.#events.emit("change");
    }

    // Particella selezionata nel modello; undefined se non ce ne sono.
    get #selectedModel(): Particle | undefined {
        return this.#simulation.particles.itemWithId(this.particlesControl.selectedId);
    }

    // Nuova particella accanto a quella selezionata o, se non ce ne sono,
    // nella posizione predefinita.
    #createParticle(): Particle {
        const { earth, particles } = this.#simulation;
        const neighbor = this.#selectedModel;
        return this.#simulation.createParticle(neighbor && freePositionNear(neighbor, particles.items, earth.model));
    }

    // Crea il ParticleViewModel della particella "particle" con numero "id".
    // Senza "visibility" tutti i suoi elementi sono visibili.
    #addParticleViewModel(id: number, particle: Particle, visibility?: Visibility): void {
        const notify = () => this.#events.emit("change");
        this.#particleViewModels.set(
            particle, new ParticleViewModel(id, particle, this.#simulation.earth, notify, visibility)
        );
    }

    // Crea la particella con numero "id" dai suoi dati nel file.
    #readParticle(data: FileData, id: number): Particle {
        const { position, velocity, visibility } = readParticleData(data, {
            visibleItems: allVisible(), positionLimits: POINT_LIMITS, velocityLimits: VECTOR_LIMITS
        });
        const particle = this.#simulation.createParticle(position);
        particle.velocity.ecef.change(velocity);
        this.#addParticleViewModel(id, particle, visibility);
        this.#particlesFromFile.add(particle);
        return particle;
    }

    // Maniglie della particella selezionata, create al primo uso; undefined
    // se non ci sono particelle.
    get #selectedHandles(): ParticleHandles | undefined {
        const particle = this.#selectedModel;
        if (particle && !this.#particleHandles.has(particle)) {
            this.#particleHandles.set(particle, new ParticleHandles(particle));
        }
        return this.#particleHandles.get(particle!);
    }

    // Collega i controlli della posizione e della velocità alla particella
    // selezionata. Senza particelle non si può scegliere il punto sul globo.
    #followSelection(): void {
        const handles = this.#selectedHandles;
        this.#handleSlots.position.connect(handles?.position ?? null);
        Object.entries(this.#handleSlots.velocities).forEach(([system, slot]) => {
            slot.connect(handles?.velocities[system as ReferenceSystem] ?? null);
        });
        this.#pickMode = this.pickMode && handles !== undefined;
    }

    // Modifica "change" delle particelle, della posizione iniziale o della
    // velocità iniziale: ignorata se non si è a t = 0 a simulazione ferma (la
    // notifica riallinea comunque le viste).
    #editAtStart(change: () => void): void {
        if (!this.editableAtStart) {
            this.#events.emit("change");
            return;
        }
        this.#editSetup(change);
    }

    // Il tempo sta per lasciare t = 0: chiude la selezione del punto e
    // disattiva le maniglie (i controlli di posizione e velocità perdono il
    // focus).
    #leaveStart(): void {
        this.#pickMode = false;
        this.startPositionControl.setHandleMode(null);
        Object.values(this.velocityControls).forEach((control) => control.setHandleMode(null));
    }

    // Chiede alle viste di nascondere il messaggio di errore.
    #hideError(): void {
        this.#events.emit("error", undefined);
    }
}

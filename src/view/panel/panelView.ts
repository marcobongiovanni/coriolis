// ============================================================
// panelView.ts — Pannello dei controlli (DOM).
//
// Solo presentazione: costruisce i controlli, inoltra le azioni
// dell'utente ai comandi del ViewModel e rispecchia il suo stato.
// Ogni controllo registra con #bind() la funzione che lo aggiorna;
// a ogni notifica "change" del ViewModel vengono eseguite tutte.
//
// Il pannello occupa una colonna a sinistra a tutta altezza; la vista
// Cesium occupa lo spazio restante.
// ============================================================

import {
    REFERENCE_SYSTEMS, normalizeDegrees, type BySystem, type ReferenceSystem
} from "../../geometry/referenceFrames.ts";
import type { CartesianControl } from "../../viewmodel/cartesianControl.ts";
import type { CartesianMode } from "../../viewmodel/cartesianHandle.ts";
import type { HandleControl } from "../../viewmodel/handleControl.ts";
import type { ListControl } from "../../viewmodel/listControl.ts";
import type { Visibility } from "../../viewmodel/particleViewModel.ts";
import type { SceneFrame, SimulationViewModel } from "../../viewmodel/simulationViewModel.ts";
import type { SphericalControl } from "../../viewmodel/sphericalControl.ts";
import type { SphericalMode } from "../../viewmodel/sphericalHandle.ts";
import { PALETTE } from "../palette.ts";
import { element } from "./dom.ts";
import { PANEL_CSS, PANEL_WIDTH } from "./panelStyle.ts";

// Icone SVG (stessa resa su tutti i sistemi, a differenza dei
// caratteri Unicode che alcuni sistemi mostrano come emoji).
const ICON_PLAY = '<svg viewBox="0 0 16 16"><path d="M3 1.5v13l11-6.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 16 16"><path d="M3 1.5h3.5v13H3zM9.5 1.5H13v13H9.5z"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 16 16"><path d="M2.5 2.5h11v11h-11z"/></svg>';

const ERROR_DURATION_MS = 4000;
const FIELD_DECIMALS = 3; // Decimali mostrati nei campi dei controlli con maniglia
const LIST_ROWS = 5; // Righe visibili di una casella di elenco
const STATUS_LABEL_WIDTH = 16; // Colonna dei valori (testo monospaziato)

// Colonna dei campi di un controllo della velocità iniziale.
interface VelocityColumn {
    system: ReferenceSystem;
    heading: string;     // Titolo della colonna
    suffix: string;      // Suffisso delle etichette per i lettori di schermo
    showLabels: boolean; // Vero se la colonna mostra le etichette dei campi
}

// Controlli della velocità iniziale, uno per colonna (la seconda usa le
// etichette della prima, sulla stessa riga).
const VELOCITY_COLUMNS: VelocityColumn[] = [
    { system: "ecef", heading: "Relativa (ECEF)", suffix: "relativa (ECEF)", showLabels: true },
    { system: "eci", heading: "Assoluta (ECI)", suffix: "assoluta (ECI)", showLabels: false }
];

// Righe della sezione Visualizzazione: [etichetta, oggetto, sistemi in
// cui l'oggetto esiste].
const VISIBILITY_ROWS: [label: string, item: keyof Visibility, systems: readonly ReferenceSystem[]][] = [
    ["Terne", "frame", REFERENCE_SYSTEMS],
    ["Traiettoria", "track", REFERENCE_SYSTEMS],
    ["Velocità", "velocity", REFERENCE_SYSTEMS],
    ["Coriolis", "coriolis", ["ecef"]]
];

const LEGEND = [
    [PALETTE.ecef, "Traiettoria e velocità relative (ECEF)"],
    [PALETTE.eci, "Traiettoria e velocità assolute (ECI)"],
    [PALETTE.coriolis, "Accelerazione di Coriolis orizzontale (ECEF)"],
    [PALETTE.rotationAxis, "Asse di rotazione terrestre"]
];

// --------------------------------------------------
// STRUMENTI DOM
// --------------------------------------------------

// Icona SVG del pulsante, con descrizione per tooltip e lettori di
// schermo. Un'icona già mostrata non viene riscritta: sostituire l'SVG
// tra la pressione e il rilascio del mouse (es. un aggiornamento dovuto
// alla perdita del focus di un campo) annullerebbe il clic.
function setIcon(button: HTMLButtonElement, svg: string, label: string): void {
    if (button.title === label) {
        return;
    }
    button.innerHTML = svg;
    button.title = label;
    button.setAttribute("aria-label", label);
}

// Valore arrotondato a "digits" decimali. Un valore negativo che si
// arrotonda a zero diventa 0 e non -0, che si scriverebbe "-0.0".
function rounded(x: number, digits: number): number {
    return Number(x.toFixed(digits)) + 0; // "+ 0" trasforma -0 in 0
}

// Valore dello stato con "digits" decimali e unità di misura; "-" se non
// è definito.
function formatStatus(x: number | undefined, digits: number, unit: string): string {
    return x === undefined ? "-" : rounded(x, digits).toFixed(digits) + unit;
}

// Angolo circolare [°] arrotondato a "digits" decimali. L'arrotondamento
// può portarlo a 360°: si riconduce quindi all'intervallo dopo averlo
// arrotondato.
function roundedCircular(deg: number, digits: number): number {
    return normalizeDegrees(rounded(deg, digits));
}

// Angolo circolare dello stato [°] con "digits" decimali.
function formatCircularStatus(deg: number | undefined, digits: number): string {
    return formatStatus(deg === undefined ? undefined : roundedCircular(deg, digits), digits, "°");
}

// Testo di un campo numerico: al massimo FIELD_DECIMALS decimali, senza zeri
// finali; vuoto se il valore non è definito. "circular": vero se il valore è
// un angolo circolare [°].
function formatField(x: number | undefined, circular: boolean): string {
    if (x === undefined) {
        return "";
    }
    return String(circular ? roundedCircular(x, FIELD_DECIMALS) : rounded(x, FIELD_DECIMALS));
}

// Mostra "value" nel campo ("circular": vedi formatField). Senza "force" non riscrive un campo che
// contiene già quel valore in un'altra forma (es. "1.50" mentre
// l'utente sta scrivendo): la digitazione non viene disturbata, ma un
// valore corretto dal ViewModel (es. longitudine avvolta) compare subito.
function showNumber(input: HTMLInputElement, value: number | undefined, circular: boolean, force: boolean): void {
    const text = formatField(value, circular);
    if (input.value === text || (!force && parseFloat(input.value) === value)) {
        return;
    }
    input.value = text;
}

// Titolo "text" di una colonna.
function columnHeading(text: string): HTMLElement {
    return element("span", { className: "sim-colhead", textContent: text });
}

// Griglia di classe "className" con la riga di intestazione: una cella
// vuota sopra le etichette e i titoli "headings" delle colonne.
function gridWithHeadings(className: string, headings: string[]): HTMLElement {
    return element("div", { className: className }, [
        element("span"),
        ...headings.map(columnHeading)
    ]);
}

// --------------------------------------------------
// CAMPI DEI CONTROLLI CON MANIGLIA
// --------------------------------------------------
//
// Ogni controllo ha un campo per modalità della maniglia.

// Descrizione di un campo numerico. I limiti min e max sono quelli del
// controllo: longitudine e azimuth non ne hanno, perché il valore viene
// "avvolto" (ciclo continuo).
interface NumberField {
    label: string;
    min?: number;
    max?: number;
    step: number;
    circular?: boolean; // Vero se l'intervallo è circolare
    read: () => number | undefined;
    write: (value: number) => void;
}

// Parametri di #numberInput: l'etichetta è aggiunta a parte.
interface NumberInputOptions extends Omit<NumberField, "label"> {
    ariaLabel?: string;
    enabled: () => boolean;
}

// Parametri di #radioGroup ("V": tipo della proprietà).
interface RadioGroupOptions<V> {
    name: string;
    className: string;
    options: [label: string, value: V][];
    read: () => V;
    write: (value: V) => void;
    lockWhileRunning?: boolean;
}

// Campi del controllo cartesiano "control".
function cartesianFields(control: CartesianControl): Record<CartesianMode, NumberField> {
    const { limits } = control;
    return {
        latitude: {
            label: "Latitudine [°]",
            ...limits.latitude, step: 1,
            read: () => control.latitudeDeg,
            write: (value) => control.setLatitude(value)
        },
        longitude: {
            label: "Longitudine [°]",
            ...limits.longitude, step: 1, circular: true,
            read: () => control.longitudeDeg,
            write: (value) => control.setLongitude(value)
        },
        altitude: {
            label: `Quota [${control.altitudeUnit.name}]`,
            ...limits.altitude, step: control.altitudeStep,
            read: () => control.altitude,
            write: (value) => control.setAltitude(value)
        }
    };
}

// Campi del controllo sferico "control".
function sphericalFields(control: SphericalControl): Record<SphericalMode, NumberField> {
    const { limits } = control;
    return {
        magnitude: {
            label: `Modulo [${control.magnitudeUnit.name}]`,
            ...limits.magnitude, step: control.magnitudeStep,
            read: () => control.magnitude,
            write: (value) => control.setMagnitude(value)
        },
        azimuth: {
            label: "Azimuth [°]",
            ...limits.azimuth, step: 1, circular: true,
            read: () => control.azimuthDeg,
            write: (value) => control.setAzimuth(value)
        },
        elevation: {
            label: "Elevazione [°]",
            ...limits.elevation, step: 1,
            read: () => control.elevationDeg,
            write: (value) => control.setElevation(value)
        }
    };
}

// --------------------------------------------------
// PANNELLO
// --------------------------------------------------

export class PanelView {
    #vm: SimulationViewModel;
    #refreshers: (() => void)[] = [];
    #errorTimer: number | undefined;
    // Creati dai metodi chiamati dal costruttore.
    #panel!: HTMLElement;
    #errorBox!: HTMLElement;
    #status!: HTMLElement;

    // Inserisce il pannello a sinistra di "sceneContainer" (contenitore
    // della vista Cesium) e lo collega a "viewModel".
    constructor(sceneContainer: HTMLElement, viewModel: SimulationViewModel) {
        this.#vm = viewModel;
        this.#mount(sceneContainer);

        this.#panel.append(element("h2", { textContent: "Accelerazione di Coriolis" }));
        this.#buildSimulationSection();
        this.#buildParticlesSection();
        this.#buildStartSection();
        this.#buildVelocitySection();
        this.#buildModelSection();
        this.#buildVisibilitySection();
        this.#buildStatusSection();
        this.#buildLegendSection();

        viewModel.on("change", () => this.#refresh());
        viewModel.on("frame", (frame) => this.#showStatus(frame.status));
        viewModel.on("error", (message) => this.#showError(message));
        this.#refresh();
        this.#showStatus(viewModel.frame.status);
    }

    // Aggiunge lo stile e il pannello alla pagina e restringe la vista
    // Cesium allo spazio a destra del pannello.
    #mount(sceneContainer: HTMLElement): void {
        document.head.appendChild(element("style", { textContent: PANEL_CSS }));
        this.#panel = element("div", { id: "simPanel" });
        Object.assign(sceneContainer.style, {
            position: "absolute",
            top: "0",
            bottom: "0",
            right: "0",
            left: PANEL_WIDTH + "px",
            width: "auto",
            height: "auto"
        });
        sceneContainer.parentNode!.insertBefore(this.#panel, sceneContainer);
    }

    // Registra la funzione che aggiorna un controllo dallo stato del
    // ViewModel.
    #bind(refresher: () => void): void {
        this.#refreshers.push(refresher);
    }

    // Aggiorna tutti i controlli.
    #refresh(): void {
        this.#refreshers.forEach((refresher) => refresher());
    }

    // --- Costruttori di controlli ----------------------------------------

    // Nuova sezione del pannello con il titolo indicato.
    #section(title: string, className?: string): HTMLElement {
        const section = element("div", { className: className ? "sim-section " + className : "sim-section" }, [
            element("h3", { textContent: title })
        ]);
        this.#panel.append(section);
        return section;
    }

    // Pulsante che chiama "onClick" al clic.
    #button(onClick: () => void, properties?: Partial<HTMLButtonElement>): HTMLButtonElement {
        const button = element("button", properties);
        button.addEventListener("click", onClick);
        return button;
    }

    // Campo numerico collegato a una proprietà del ViewModel:
    // - "input": a ogni variazione (anche tenendo premuti su/giù) invia
    //   il valore; valori incompleti (es. "" o "-") sono ignorati;
    // - "change": a modifica conclusa riscrive il campo con il valore
    //   normalizzato (o ripristina quello valido).
    // Attivo quando "enabled()" è vero.
    #numberInput(
        { min, max, step, circular = false, ariaLabel, read, write, enabled }: NumberInputOptions
    ): HTMLInputElement {
        const input = element("input", { type: "number", step: String(step) });
        if (min !== undefined) {
            input.min = String(min);
        }
        if (max !== undefined) {
            input.max = String(max);
        }
        if (ariaLabel) {
            input.setAttribute("aria-label", ariaLabel);
        }
        input.addEventListener("input", () => {
            const value = parseFloat(input.value);
            if (isFinite(value)) {
                write(value);
            }
        });
        input.addEventListener("change", () => showNumber(input, read(), circular, true));
        this.#bind(() => {
            input.disabled = !enabled();
            showNumber(input, read(), circular, false);
        });
        return input;
    }

    // Riga "etichetta ........ campo".
    #field(parent: HTMLElement, labelText: string, control: HTMLElement): void {
        parent.append(element("label", { className: "sim-field" }, [labelText, control]));
    }

    // Gruppo di radio button collegato a una proprietà del ViewModel.
    #radioGroup<V>(
        parent: HTMLElement, { name, className, options, read, write, lockWhileRunning }: RadioGroupOptions<V>
    ): void {
        const row = element("div", { className: className });
        options.forEach(([labelText, value]) => {
            const radio = element("input", { type: "radio", name: name });
            radio.addEventListener("change", () => {
                if (radio.checked) {
                    write(value);
                }
            });
            this.#bind(() => {
                radio.checked = read() === value;
                if (lockWhileRunning) {
                    radio.disabled = !this.#vm.editable;
                }
            });
            row.append(element("label", {}, [radio, labelText]));
        });
        parent.append(row);
    }

    // Casella di elenco e pulsanti del controllo a elenco "control".
    // "ariaLabel" descrive l'elenco ai lettori di schermo.
    #listFields<T>(parent: HTMLElement, control: ListControl<T>, ariaLabel: string): void {
        const list = element("select", { className: "sim-list", size: LIST_ROWS });
        list.setAttribute("aria-label", ariaLabel);
        list.addEventListener("change", () => control.select(Number(list.value)));

        const add = this.#button(() => control.add(), { textContent: "Aggiungi" });
        const remove = this.#button(() => control.remove(), { textContent: "Rimuovi" });
        const open = this.#button(() => control.open(), { textContent: "Apri..." });
        const save = this.#button(() => control.save(), { textContent: "Salva..." });

        let shownIds = "";
        this.#bind(() => {
            // Le righe si riscrivono solo quando l'insieme cambia: l'elenco
            // conserva la posizione di scorrimento.
            const ids = control.entries.map(({ id }) => id).join();
            if (ids !== shownIds) {
                shownIds = ids;
                list.replaceChildren(...control.entries.map(({ id, name }) =>
                    element("option", { value: String(id), textContent: name })));
            }
            // Scorre fino all'elemento selezionato.
            list.value = String(control.selectedId);
            add.disabled = !control.canEdit;
            remove.disabled = !control.canRemove;
            open.disabled = !control.canEdit;
            save.disabled = !control.canSave;
        });
        parent.append(list, ...[[add, remove], [open, save]].map((buttons) =>
            element("div", { className: "sim-buttons sim-list-buttons" }, buttons)));
    }

    // --- Sezioni ---------------------------------------------------------

    // Pulsanti avvia/pausa e stop, con il riquadro degli errori.
    #buildSimulationSection(): void {
        const vm = this.#vm;
        const section = this.#section("Simulazione");

        const play = this.#button(() => vm.togglePlay());
        const stop = this.#button(() => vm.stop());
        setIcon(stop, ICON_STOP, "Stop (reset)");
        this.#bind(() => {
            setIcon(play, vm.running ? ICON_PAUSE : ICON_PLAY, vm.running ? "Pausa" : "Avvia");
            play.disabled = !vm.canTogglePlay;
            stop.disabled = !vm.canStop;
        });

        section.append(element("div", { className: "sim-buttons" }, [play, stop]));
        if (vm.advanceAvailable) {
            this.#buildAdvanceCommand(section);
        }

        // Messaggio di errore (non bloccante, scompare dopo alcuni secondi).
        this.#errorBox = element("div", { className: "sim-error" });
        section.append(this.#errorBox);
    }

    // Comando di avanzamento (solo con l'orologio di test): campo
    // "Avanza di" e pulsante "Avanza". I limiti del campo e la loro verifica
    // sono del ViewModel.
    #buildAdvanceCommand(section: HTMLElement): void {
        const vm = this.#vm;
        const { min, max, decimals, initial } = vm.advanceField;
        const input = element("input", {
            type: "number", min: String(min), max: String(max), step: String(10 ** -decimals), value: String(initial)
        });
        const advance = this.#button(() => vm.advance(parseFloat(input.value)), {
            textContent: "Avanza", className: "sim-text-button"
        });
        this.#bind(() => {
            advance.disabled = !vm.canAdvance;
        });
        this.#field(section, "Avanza di [s]", input);
        section.append(element("div", { className: "sim-buttons" }, [advance]));
    }

    // Elenco delle particelle.
    #buildParticlesSection(): void {
        this.#listFields(this.#section("Particelle"), this.#vm.particlesControl, "Particelle");
    }

    // Selezione del punto sul globo e controllo della posizione
    // iniziale.
    #buildStartSection(): void {
        const vm = this.#vm;
        const section = this.#section("Posizione iniziale");

        const pick = this.#button(() => vm.togglePickMode(), { className: "sim-text-button" });
        this.#bind(() => {
            pick.textContent = vm.pickMode ? "Annulla" : "Posizione iniziale";
            pick.title = vm.pickMode ? "Clicca un punto sul globo, oppure premi qui per annullare" : "";
            pick.disabled = !vm.canTogglePickMode;
        });
        section.append(element("div", { className: "sim-buttons" }, [pick]));

        this.#controlFields(vm.startPositionControl, cartesianFields(vm.startPositionControl))
            .forEach(({ label, input }) => this.#field(section, label, input));
    }

    // Etichette e campi del controllo "control", collegati alla sua
    // maniglia. "fields" li descrive (vedi cartesianFields e
    // sphericalFields). "suffix" distingue i campi di più
    // istanze per i lettori di schermo.
    #controlFields<M extends string>(
        control: HandleControl<M, any>, fields: Record<M, NumberField>, suffix?: string
    ): { label: string, input: HTMLInputElement }[] {
        const inputs = {} as Record<M, HTMLInputElement>;
        const list = (Object.entries(fields) as [M, NumberField][]).map(([mode, { label, ...field }]) => {
            inputs[mode] = this.#numberInput({
                ...field,
                ariaLabel: suffix && `${label} ${suffix}`,
                enabled: () => control.isFieldActive(mode)
            });
            return { label: label, input: inputs[mode] };
        });
        this.#linkHandle(inputs, control);
        return list;
    }

    // Collega i campi "inputs" (uno per modalità) del controllo
    // "control" alla sua maniglia:
    // - il focus su un campo attiva la modalità corrispondente; il focus
    //   fuori dai tre campi la disattiva;
    // - una modalità scelta dalla scena (clic su una figura) porta il
    //   focus sul suo campo.
    #linkHandle<M extends string>(inputs: Record<M, HTMLInputElement>, control: HandleControl<M, any>): void {
        const fields = Object.values<HTMLInputElement>(inputs);
        (Object.entries(inputs) as [M, HTMLInputElement][]).forEach(([mode, input]) => {
            input.addEventListener("focus", () => control.setHandleMode(mode));
            input.addEventListener("blur", (event) => {
                if (!fields.includes(event.relatedTarget as HTMLInputElement)) {
                    control.setHandleMode(null);
                }
            });
        });
        this.#bind(() => {
            const input = inputs[control.handleMode!];
            if (input && document.activeElement !== input) {
                input.focus();
            }
        });
    }

    // Controlli della velocità iniziale relativa e assoluta, affiancati in
    // una griglia (riempita per righe): per ogni controllo la colonna dei
    // campi, preceduta da quella delle etichette se previsto.
    #buildVelocitySection(): void {
        const columns = VELOCITY_COLUMNS.flatMap(({ system, heading, suffix, showLabels }): HTMLElement[][] => {
            const control = this.#vm.velocityControls[system];
            const fields = this.#controlFields(control, sphericalFields(control), suffix);
            const labels = fields.map(({ label }) => element("span", { textContent: label }));
            const inputs = fields.map(({ input }) => input);
            return [
                ...(showLabels ? [[element("span"), ...labels]] : []),
                [columnHeading(heading), ...inputs]
            ];
        });
        const cells = columns[0].flatMap((_, row) => columns.map((column) => column[row]));
        this.#section("Velocità iniziale").append(element("div", { className: "sim-grid" }, cells));
    }

    // Scelta del modello di Terra.
    #buildModelSection(): void {
        const vm = this.#vm;
        this.#radioGroup(this.#section("Modello"), {
            name: "simEarth",
            className: "sim-radio-row",
            options: [["Sfera", true], ["Ellissoide", false]],
            read: () => vm.sphericalEarth,
            write: (spherical) => vm.setSphericalEarth(spherical),
            lockWhileRunning: true
        });
    }

    // Caselle della particella selezionata, attive anche durante la
    // simulazione, e scelta della telecamera.
    #buildVisibilitySection(): void {
        const vm = this.#vm;
        const section = this.#section("Visualizzazione");

        const grid = gridWithHeadings("sim-visibility", ["Assoluti (ECI)", "Relativi (ECEF)"]);
        VISIBILITY_ROWS.forEach(([labelText, item, systems]) => {
            grid.append(element("span", { textContent: labelText }));
            REFERENCE_SYSTEMS.forEach((frame) => {
                // Cella vuota per i sistemi in cui l'oggetto non esiste.
                if (!systems.includes(frame)) {
                    grid.append(element("span"));
                    return;
                }
                const checkbox = element("input", {
                    type: "checkbox",
                    title: labelText + " " + frame.toUpperCase()
                });
                checkbox.addEventListener("change", () => vm.setVisibility(item, frame, checkbox.checked));
                this.#bind(() => {
                    checkbox.disabled = !vm.visibility;
                    checkbox.checked = (vm.visibility?.[item] as Partial<BySystem<boolean>> | undefined)?.[frame] ?? false;
                });
                grid.append(checkbox);
            });
        });
        section.append(grid);

        this.#radioGroup<ReferenceSystem>(section, {
            name: "simCameraMode",
            className: "sim-radio-row sim-camera-mode",
            options: [["Telecamera ECI", "eci"], ["Telecamera ECEF", "ecef"]],
            read: () => vm.cameraMode,
            write: (mode) => vm.setCameraMode(mode)
        });
        section.append(element("div", {
            className: "sim-note",
            textContent: "Trascinamento: rotazione. Ctrl + trascinamento: spostamento. " +
                "Rotella: zoom verso il puntatore del mouse"
        }));
    }

    // Riquadro dello stato, aggiornato a ogni istante da #showStatus().
    #buildStatusSection(): void {
        this.#status = element("div", { className: "sim-status" });
        this.#section("Stato").append(this.#status);
    }

    // Colori della scena e loro significato.
    #buildLegendSection(): void {
        const section = this.#section("Legenda", "sim-legend");
        LEGEND.forEach(([color, text]) => {
            const swatch = element("span", { className: "sim-swatch" });
            swatch.style.background = color;
            section.append(element("div", {}, [swatch, text]));
        });
    }

    // --- Messaggi e stato ---------------------------------------------------

    // Mostra "message" per ERROR_DURATION_MS; undefined lo nasconde.
    #showError(message: string | undefined): void {
        clearTimeout(this.#errorTimer);
        this.#errorBox.style.display = message ? "block" : "none";
        if (message) {
            this.#errorBox.textContent = "⚠ " + message;
            this.#errorTimer = setTimeout(() => this.#showError(undefined), ERROR_DURATION_MS);
        }
    }

    // Righe "etichetta: valore" in colonna (testo monospaziato). Senza
    // particelle è definito solo il tempo.
    #showStatus(status: SceneFrame["status"]): void {
        const position = status.latitudeDeg === undefined
            ? "-"
            : `${formatStatus(status.latitudeDeg, 2, "°")}, ${formatCircularStatus(status.longitudeDeg, 2)}`;
        this.#status.textContent = [
            ["Posizione", position],
            ["Tempo", formatStatus(status.timeSeconds, 1, " s")],
            ["Quota", formatStatus(status.altitudeKm, 1, " km")],
            ["Velocità ECEF", formatStatus(status.speedEcefKmh, 0, " km/h")],
            ["Velocità ECI", formatStatus(status.speedEciKmh, 0, " km/h")],
            ["Coriolis ECEF", formatStatus(status.coriolisMs2, 4, " m/s²")]
        ].map(([label, value]) => (label + ":").padEnd(STATUS_LABEL_WIDTH) + value).join("\n");
    }
}

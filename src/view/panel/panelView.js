// ============================================================
// panelView.js — Pannello dei controlli (DOM).
//
// Solo presentazione: costruisce i controlli, inoltra le azioni
// dell'utente ai comandi del ViewModel e rispecchia il suo stato.
// Ogni controllo registra con #bind() la funzione che lo aggiorna;
// a ogni notifica "change" del ViewModel vengono eseguite tutte.
//
// Il pannello occupa una colonna a sinistra a tutta altezza; la vista
// Cesium occupa lo spazio restante.
// ============================================================

import { REFERENCE_SYSTEMS } from "../../geometry/referenceFrames.js";
import { PALETTE } from "../palette.js";
import { element } from "./dom.js";
import { PANEL_CSS, PANEL_WIDTH } from "./panelStyle.js";

// Icone SVG (stessa resa su tutti i sistemi, a differenza dei
// caratteri Unicode che alcuni sistemi mostrano come emoji).
const ICON_PLAY = '<svg viewBox="0 0 16 16"><path d="M3 1.5v13l11-6.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 16 16"><path d="M3 1.5h3.5v13H3zM9.5 1.5H13v13H9.5z"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 16 16"><path d="M2.5 2.5h11v11h-11z"/></svg>';

const ERROR_DURATION_MS = 4000;
const LIST_ROWS = 5; // Righe visibili di una casella di elenco
const STATUS_LABEL_WIDTH = 16; // Colonna dei valori (testo monospaziato)

// Controlli della velocità iniziale, uno per colonna: sistema, titolo
// della colonna, suffisso delle etichette per i lettori di schermo e se
// la colonna mostra le etichette dei campi (la seconda usa quelle della
// prima, sulla stessa riga).
const VELOCITY_COLUMNS = [
    { system: "ecef", heading: "Relativa (ECEF)", suffix: "relativa (ECEF)", showLabels: true },
    { system: "eci", heading: "Assoluta (ECI)", suffix: "assoluta (ECI)", showLabels: false }
];

// Righe della sezione Visualizzazione: [etichetta, oggetto, sistemi in
// cui l'oggetto esiste].
const VISIBILITY_ROWS = [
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
function setIcon(button, svg, label) {
    if (button.title === label) {
        return;
    }
    button.innerHTML = svg;
    button.title = label;
    button.setAttribute("aria-label", label);
}

// Valori mostrati con al massimo 3 decimali; nessun testo se il valore
// non è definito.
function formatNumber(x) {
    return x === undefined ? "" : String(Number(x.toFixed(3)));
}

// Valore dello stato con "digits" decimali e unità di misura; "-" se non
// è definito.
function formatStatus(x, digits, unit) {
    return x === undefined ? "-" : x.toFixed(digits) + unit;
}

// Mostra "value" nel campo. Senza "force" non riscrive un campo che
// contiene già quel valore in un'altra forma (es. "1.50" mentre
// l'utente sta scrivendo): la digitazione non viene disturbata, ma un
// valore corretto dal ViewModel (es. longitudine avvolta) compare subito.
function showNumber(input, value, force) {
    const text = formatNumber(value);
    if (input.value === text || (!force && parseFloat(input.value) === value)) {
        return;
    }
    input.value = text;
}

// Titolo "text" di una colonna.
function columnHeading(text) {
    return element("span", { className: "sim-colhead", textContent: text });
}

// Griglia di classe "className" con la riga di intestazione: una cella
// vuota sopra le etichette e i titoli "headings" delle colonne.
function gridWithHeadings(className, headings) {
    return element("div", { className: className }, [
        element("span"),
        ...headings.map(columnHeading)
    ]);
}

// --------------------------------------------------
// CAMPI DEI CONTROLLI CON MANIGLIA
// --------------------------------------------------
//
// Descrizione dei campi di un controllo, per modalità della maniglia:
// { modalità: { label, min, max, step, read, write } }. I limiti min e max
// sono quelli del controllo: longitudine e azimuth non ne hanno, perché il
// valore viene "avvolto" (ciclo continuo).

// Campi del controllo cartesiano "control" (CartesianControl).
function cartesianFields(control) {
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
            ...limits.longitude, step: 1,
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

// Campi del controllo sferico "control" (SphericalControl).
function sphericalFields(control) {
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
            ...limits.azimuth, step: 1,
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
    #vm;
    #panel;
    #refreshers = [];
    #errorBox;
    #errorTimer;
    #status;

    // Inserisce il pannello a sinistra di "sceneContainer" (contenitore
    // della vista Cesium) e lo collega a "viewModel".
    constructor(sceneContainer, viewModel) {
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
    #mount(sceneContainer) {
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
        sceneContainer.parentNode.insertBefore(this.#panel, sceneContainer);
    }

    // Registra la funzione che aggiorna un controllo dallo stato del
    // ViewModel.
    #bind(refresher) {
        this.#refreshers.push(refresher);
    }

    // Aggiorna tutti i controlli.
    #refresh() {
        this.#refreshers.forEach((refresher) => refresher());
    }

    // --- Costruttori di controlli ----------------------------------------

    // Nuova sezione del pannello con il titolo indicato.
    #section(title, className) {
        const section = element("div", { className: className ? "sim-section " + className : "sim-section" }, [
            element("h3", { textContent: title })
        ]);
        this.#panel.append(section);
        return section;
    }

    // Pulsante che chiama "onClick" al clic.
    #button(onClick, properties) {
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
    #numberInput({ min, max, step, ariaLabel, read, write, enabled }) {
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
        input.addEventListener("change", () => showNumber(input, read(), true));
        this.#bind(() => {
            input.disabled = !enabled();
            showNumber(input, read(), false);
        });
        return input;
    }

    // Riga "etichetta ........ campo".
    #field(parent, labelText, control) {
        parent.append(element("label", { className: "sim-field" }, [labelText, control]));
    }

    // Gruppo di radio button collegato a una proprietà del ViewModel.
    // options: [[etichetta, valore], ...].
    #radioGroup(parent, { name, className, options, read, write, lockWhileRunning }) {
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

    // Casella di elenco e pulsanti del controllo a elenco "control"
    // (ListControl). "ariaLabel" descrive l'elenco ai lettori di schermo.
    #listFields(parent, control, ariaLabel) {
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
    #buildSimulationSection() {
        const vm = this.#vm;
        const section = this.#section("Simulazione");

        const play = this.#button(() => vm.togglePlay());
        const stop = this.#button(() => vm.stop());
        setIcon(stop, ICON_STOP, "Stop (reset)");
        this.#bind(() => {
            setIcon(play, vm.running ? ICON_PAUSE : ICON_PLAY, vm.running ? "Pausa" : "Avvia");
            play.disabled = !vm.canTogglePlay;
            stop.disabled = !vm.editable;
        });

        // Messaggio di errore (non bloccante, scompare dopo alcuni secondi).
        this.#errorBox = element("div", { className: "sim-error" });
        section.append(element("div", { className: "sim-buttons" }, [play, stop]), this.#errorBox);
    }

    // Elenco delle particelle.
    #buildParticlesSection() {
        this.#listFields(this.#section("Particelle"), this.#vm.particlesControl, "Particelle");
    }

    // Selezione del punto sul globo e controllo della posizione
    // iniziale.
    #buildStartSection() {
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

    // Campi del controllo "control" (HandleControl), collegati alla sua
    // maniglia: elenco di { label, input }. "fields" li descrive (vedi
    // cartesianFields e sphericalFields). "suffix" distingue i campi di più
    // istanze per i lettori di schermo.
    #controlFields(control, fields, suffix) {
        const inputs = {};
        const list = Object.entries(fields).map(([mode, { label, ...field }]) => {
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

    // Collega i campi "inputs" ({ modalità: campo }) del controllo
    // "control" alla sua maniglia:
    // - il focus su un campo attiva la modalità corrispondente; il focus
    //   fuori dai tre campi la disattiva;
    // - una modalità scelta dalla scena (clic su una figura) porta il
    //   focus sul suo campo.
    #linkHandle(inputs, control) {
        const fields = Object.values(inputs);
        Object.entries(inputs).forEach(([mode, input]) => {
            input.addEventListener("focus", () => control.setHandleMode(mode));
            input.addEventListener("blur", (event) => {
                if (!fields.includes(event.relatedTarget)) {
                    control.setHandleMode(null);
                }
            });
        });
        this.#bind(() => {
            const input = inputs[control.handleMode];
            if (input && document.activeElement !== input) {
                input.focus();
            }
        });
    }

    // Controlli della velocità iniziale relativa e assoluta, affiancati in
    // una griglia (riempita per righe): per ogni controllo la colonna dei
    // campi, preceduta da quella delle etichette se previsto.
    #buildVelocitySection() {
        const columns = VELOCITY_COLUMNS.flatMap(({ system, heading, suffix, showLabels }) => {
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
    #buildModelSection() {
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
    #buildVisibilitySection() {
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
                    checkbox.checked = vm.visibility?.[item][frame] ?? false;
                });
                grid.append(checkbox);
            });
        });
        section.append(grid);

        this.#radioGroup(section, {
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
    #buildStatusSection() {
        this.#status = element("div", { className: "sim-status" });
        this.#section("Stato").append(this.#status);
    }

    // Colori della scena e loro significato.
    #buildLegendSection() {
        const section = this.#section("Legenda", "sim-legend");
        LEGEND.forEach(([color, text]) => {
            const swatch = element("span", { className: "sim-swatch" });
            swatch.style.background = color;
            section.append(element("div", {}, [swatch, text]));
        });
    }

    // --- Messaggi e stato ---------------------------------------------------

    // Mostra "message" per ERROR_DURATION_MS; undefined lo nasconde.
    #showError(message) {
        clearTimeout(this.#errorTimer);
        this.#errorBox.style.display = message ? "block" : "none";
        if (message) {
            this.#errorBox.textContent = "⚠ " + message;
            this.#errorTimer = setTimeout(() => this.#showError(undefined), ERROR_DURATION_MS);
        }
    }

    // Righe "etichetta: valore" in colonna (testo monospaziato). Senza
    // particelle è definito solo il tempo.
    #showStatus(status) {
        const position = status.latitudeDeg === undefined
            ? "-"
            : `${formatStatus(status.latitudeDeg, 2, "°")}, ${formatStatus(status.longitudeDeg, 2, "°")}`;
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

// ============================================================
// Test end-to-end dell'interfaccia (Playwright).
//
// Ogni test apre la pagina locale, che esegue lo stesso
// dist/sandcastle.js da incollare in Sandcastle.
// ============================================================

import { test, expect, type Locator, type Page } from "@playwright/test";
import type { Cartesian3, Credit, PositionProperty } from "cesium";
import type { ReferenceSystem } from "../src/geometry/referenceFrames.ts";
import type { VectorCoordinates } from "../src/model/localVector.ts";

// Punto nella pagina.
interface PagePoint {
    x: number;
    y: number;
}

// Punto o versore (ECEF).
interface Vector3 extends PagePoint {
    z: number;
}

// Posa della telecamera (ECEF).
interface Pose {
    position: Vector3;
    direction: Vector3;
    up: Vector3;
}

// Evento touch del protocollo di debug del browser.
type TouchEventType = "touchStart" | "touchMove" | "touchEnd";

// Opzioni di drag().
interface DragOptions {
    button?: "left" | "right" | "middle";
    modifier?: string;
    pause?: number;
}

// --------------------------------------------------
// Strumenti
// --------------------------------------------------

// Apre la pagina, blocca le richieste esterne (mappe di Cesium ion:
// i test non devono dipendere dalla rete) e registra gli errori:
// - eccezioni non gestite (es. nei gestori dei pulsanti);
// - errori di rendering: Cesium li intercetta, mostra "An error
//   occurred while rendering" e li scrive in console.error.
// Poi aggiunge "particles" particelle (all'avvio non ce ne sono).
// "query": parametri dell'indirizzo (es. "?clock=test").
async function openApp(page: Page, { particles = 1, query = "" } = {}): Promise<string[]> {
    const errors: string[] = [];
    page.on("pageerror", function (error) {
        errors.push(error.message);
    });
    page.on("console", function (message) {
        if (message.type() === "error" && /render/i.test(message.text())) {
            errors.push(message.text());
        }
    });
    await page.route("**/*", function (route) {
        const url = new URL(route.request().url());
        return url.hostname === "localhost" ? route.continue() : route.abort();
    });
    await page.goto("/" + query);
    await page.waitForFunction(function () {
        return window.__coriolis !== undefined;
    });
    await page.evaluate(function () {
        window.__renderErrors = [];
        window.__coriolis.viewer.scene.renderError.addEventListener(
            function (scene, error) {
                window.__renderErrors.push(String(error));
            }
        );
    });
    for (let i = 0; i < particles; i++) {
        await addButton(page).click();
    }
    return errors;
}

// Verifica che non ci siano stati errori: eccezioni, messaggi di
// errore di rendering e errori segnalati da scene.renderError.
async function expectNoErrors(page: Page, errors: string[]): Promise<void> {
    const renderErrors = await page.evaluate(() => window.__renderErrors);
    expect([...errors, ...renderErrors]).toEqual([]);
}

const playButton = (page: Page) => page.getByRole("button", { name: /^(Avvia|Pausa)$/ });
const stopButton = (page: Page) => page.getByRole("button", { name: "Stop (reset)" });
// Pulsante della scelta del punto sul globo ("Posizione iniziale" o
// "Annulla"), nella sezione "Posizione iniziale".
const pickButton = (page: Page) => page.locator("#simPanel .sim-section", {
    has: page.getByRole("heading", { name: "Posizione iniziale" })
}).locator(".sim-text-button");
const addButton = (page: Page) => page.getByRole("button", { name: "Aggiungi" });
const removeButton = (page: Page) => page.getByRole("button", { name: "Rimuovi" });
const particleList = (page: Page) => page.getByRole("listbox", { name: "Particelle" });
const advanceButton = (page: Page) => page.getByRole("button", { name: "Avanza", exact: true });
const advanceField = (page: Page) => page.getByLabel("Avanza di [s]");

// Valore numerico di una riga della sezione Stato (es. "Tempo").
async function statusValue(page: Page, label: string): Promise<number> {
    const text = await page.locator(".sim-status").textContent();
    const line = text!.split("\n").find((l) => l.startsWith(label + ":"));
    return parseFloat(line!.slice(label.length + 1).trim());
}

// Scrive "value" nel campo "field" e conferma con Invio.
async function setField(field: Locator, value: number): Promise<void> {
    await field.fill(String(value));
    await field.press("Enter");
}

// Rettangolo della vista 3D nella pagina: { x, y, width, height }.
async function viewBox(page: Page) {
    return (await page.locator("#cesiumContainer canvas").first().boundingBox())!;
}

// Centro della vista 3D nella pagina.
async function viewCenter(page: Page): Promise<PagePoint> {
    const box = await viewBox(page);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// Distanza tra due punti (o differenza tra due versori).
function distance(a: Vector3, b: Vector3): number {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// Posa attuale della telecamera (in ECEF) e tempo simulato.
function cameraPose(page: Page) {
    return page.evaluate(() => {
        const { viewer } = window.__coriolis;
        const camera = viewer.camera;
        return {
            time: Cesium.JulianDate.secondsDifference(
                viewer.clock.currentTime, viewer.clock.startTime
            ),
            position: Cesium.Cartesian3.clone(camera.positionWC),
            direction: Cesium.Cartesian3.clone(camera.directionWC),
            up: Cesium.Cartesian3.clone(camera.upWC)
        };
    });
}

// Trascina il mouse da "from" a "to" (posizioni nella pagina) con il tasto
// "button", tenendo premuto l'eventuale tasto "modifier". Prima del
// rilascio il mouse si ferma per "pause" ms: senza pausa una rotazione
// della scena prosegue per inerzia.
async function drag(
    page: Page, from: PagePoint, to: PagePoint, { button = "left", modifier, pause = 150 }: DragOptions = {}
): Promise<void> {
    if (modifier) {
        await page.keyboard.down(modifier);
    }
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button });
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.waitForTimeout(pause);
    await page.mouse.up({ button });
    if (modifier) {
        await page.keyboard.up(modifier);
    }
}

// Avvia la simulazione, attende e la mette in pausa.
async function runFor(page: Page, milliseconds: number): Promise<void> {
    await playButton(page).click();
    await page.waitForTimeout(milliseconds);
    await playButton(page).click();
}

// --------------------------------------------------
// Test
// --------------------------------------------------

test("la pagina si carica senza errori", async ({ page }) => {
    const errors = await openApp(page);
    await expect(page.locator("#simPanel h2")).toHaveText("Accelerazione di Coriolis");
    expect(await statusValue(page, "Tempo")).toBe(0);
    await expectNoErrors(page, errors);
});

// Su alcuni telefoni Android la trasparenza indipendente dall'ordine di
// Cesium nasconde la particella e le frecce.
test("la trasparenza indipendente dall'ordine è disattivata", async ({ page }) => {
    await openApp(page);
    expect(await page.evaluate(() => window.__coriolis.viewer.scene.orderIndependentTranslucency)).toBe(false);
});

// Estensione della Terra sullo schermo: proietta molti punti del bordo
// del disco visto dalla telecamera e verifica che il diametro sia la
// frazione attesa della larghezza ("width") o dell'altezza ("height")
// della vista. Se la frazione è al massimo 1, il disco deve stare
// tutto dentro la vista lungo quel lato.
async function expectEarthExtentFraction(page: Page, side: "width" | "height", fraction: number): Promise<void> {
    const extent = await page.evaluate((side) => {
        const { viewer } = window.__coriolis;
        const camera = viewer.camera;
        const C3 = Cesium.Cartesian3;
        const R = Cesium.Ellipsoid.WGS84.maximumRadius;
        const toCam = C3.normalize(camera.positionWC, new C3());
        const D = C3.magnitude(camera.positionWC);
        const limbCenter = C3.multiplyByScalar(toCam, R * R / D, new C3());
        const limbRadius = R * Math.sqrt(1 - (R / D) ** 2);
        // Base del piano del bordo (asse ausiliario non parallelo a toCam).
        const aux = Math.abs(toCam.z) < 0.9 ? C3.UNIT_Z : C3.UNIT_X;
        const u1 = C3.normalize(C3.cross(toCam, aux, new C3()), new C3());
        const u2 = C3.cross(toCam, u1, new C3());
        let min = Infinity;
        let max = -Infinity;
        for (let i = 0; i < 3600; i++) {
            const t = (2 * Math.PI * i) / 3600;
            const p = C3.add(
                limbCenter,
                C3.add(
                    C3.multiplyByScalar(u1, limbRadius * Math.cos(t), new C3()),
                    C3.multiplyByScalar(u2, limbRadius * Math.sin(t), new C3()),
                    new C3()
                ),
                new C3()
            );
            const xy = viewer.scene.cartesianToCanvasCoordinates(p);
            if (xy) {
                const value = side === "width" ? xy.x : xy.y;
                min = Math.min(min, value);
                max = Math.max(max, value);
            }
        }
        const canvas = viewer.scene.canvas;
        const size = side === "width" ? canvas.clientWidth : canvas.clientHeight;
        return { min: min, max: max, size: size };
    }, side);
    expect(Math.abs((extent.max - extent.min) / extent.size - fraction)).toBeLessThan(0.005);
    if (fraction <= 1) {
        expect(extent.min).toBeGreaterThan(0);
        expect(extent.max).toBeLessThan(extent.size);
    }
}

// Verifica l'inquadratura iniziale: la telecamera guarda da azimuth 150°
// (sud-sud-est) ed elevazione 45° nella terna locale della posizione
// iniziale, con il Nord in alto, la Terra centrata in orizzontale e larga
// il 95% della vista, la particella a metà altezza.
async function expectEarthFramedOnStartPosition(page: Page): Promise<void> {
    const framing = await page.evaluate(() => {
        const { viewer, viewModel, particle } = window.__coriolis;
        const camera = viewer.camera;
        const C3 = Cesium.Cartesian3;

        // Terna Est-Nord-Su con Su lungo la normale locale del modello
        // di Terra nella posizione iniziale.
        const normal = particle!.initial.normal;
        const east = C3.normalize(C3.cross(C3.UNIT_Z, normal, new C3()), new C3());
        const north = C3.cross(normal, east, new C3());

        // Verso da cui guarda la telecamera, nella terna Est-Nord-Su.
        const from = C3.negate(camera.directionWC, new C3());
        const toCanvas = (point: Cartesian3) => viewer.scene.cartesianToCanvasCoordinates(point)!;
        const { clientWidth, clientHeight } = viewer.scene.canvas;
        return {
            azimuth: Cesium.Math.toDegrees(Math.atan2(C3.dot(from, east), C3.dot(from, north))),
            elevation: Cesium.Math.toDegrees(Math.asin(C3.dot(from, normal))),
            horizontalAxisZ: camera.rightWC.z,
            upZ: camera.upWC.z,
            earthOffsetX: toCanvas(C3.ZERO).x - clientWidth / 2,
            particleOffsetY: toCanvas(viewModel.frame.selected!.sphereCenterEcef).y - clientHeight / 2
        };
    });
    expect(framing.azimuth).toBeCloseTo(150, 3);
    expect(framing.elevation).toBeCloseTo(45, 3);
    expect(framing.horizontalAxisZ).toBeCloseTo(0, 9);
    expect(framing.upZ).toBeGreaterThan(0);
    expect(Math.abs(framing.earthOffsetX)).toBeLessThan(1);
    expect(Math.abs(framing.particleOffsetY)).toBeLessThan(1);
    await expectEarthExtentFraction(page, "width", 0.95);
}

// USER_PANEL.md: posizione del pannello, titolo, sezioni, nota e Legenda.
test("il pannello è a sinistra, largo 340 pixel, con le sezioni e i testi previsti", async ({ page }) => {
    await openApp(page);
    const panel = page.locator("#simPanel");
    expect(await panel.boundingBox()).toEqual({ x: 0, y: 0, width: 340, height: 900 });
    await expect(panel.locator("h2")).toHaveText("Accelerazione di Coriolis");
    await expect(panel.locator("h3")).toHaveText([
        "Simulazione", "Particelle", "Posizione iniziale", "Velocità iniziale", "Modello",
        "Visualizzazione", "Stato", "Legenda"
    ]);
    await expect(panel.locator(".sim-note")).toHaveText(
        "Trascinamento: rotazione. Ctrl + trascinamento: spostamento. Rotella: zoom verso il puntatore del mouse"
    );
    const legend = await panel.locator(".sim-legend div").evaluateAll((rows) => rows.map((row) => [
        getComputedStyle(row.querySelector(".sim-swatch")!).backgroundColor, row.textContent
    ]));
    expect(legend).toEqual([
        ["rgb(0, 255, 0)", "Traiettoria e velocità relative (ECEF)"],
        ["rgb(255, 0, 0)", "Traiettoria e velocità assolute (ECI)"],
        ["rgb(255, 255, 0)", "Accelerazione di Coriolis orizzontale (ECEF)"],
        ["rgb(238, 130, 238)", "Asse di rotazione terrestre"]
    ]);
});

// SCENE.md, Globo: immagini aeree Bing Maps di Cesium ion (risorsa 2),
// senza rilievo. I test bloccano la rete: si guarda la richiesta.
test("il globo chiede le immagini aeree di Cesium ion e non ha rilievo", async ({ page }) => {
    const assets: string[] = [];
    page.on("request", (request) => {
        const asset = /\/v1\/assets\/(\d+)\/endpoint/.exec(request.url());
        if (asset) {
            assets.push(asset[1]);
        }
    });
    await openApp(page);
    await expect.poll(() => assets).toEqual(["2"]);
    expect(await page.evaluate(() => {
        const { viewer } = window.__coriolis;
        return [viewer.imageryLayers.length, viewer.terrainProvider instanceof Cesium.EllipsoidTerrainProvider];
    })).toEqual([1, true]);
});

// CAMERA.md, Inquadratura iniziale.
test("l'inquadratura iniziale non si ricalcola quando cambia la dimensione della finestra", async ({ page }) => {
    await openApp(page);
    const before = await cameraPose(page);
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.waitForTimeout(500);
    expectSamePose(await cameraPose(page), before);
});

test("la prima particella è a quota 0 e la Terra occupa il 95% della larghezza", async ({ page }) => {
    const errors = await openApp(page);
    expect(await statusValue(page, "Quota")).toBe(0);
    await expect(page.getByLabel("Quota [km]")).toHaveValue("0");
    await expectEarthFramedOnStartPosition(page);
    await expectNoErrors(page, errors);
});

test.describe("con la posizione geografica consentita", () => {
    test.use({
        geolocation: { latitude: 41.9, longitude: 12.5 },
        permissions: ["geolocation"]
    });

    test("la particella parte dalla posizione del PC", async ({ page }) => {
        const errors = await openApp(page);
        await expect.poll(() => page.evaluate(() => {
            const s = window.__coriolis.particle!.startPosition;
            return [s.latitudeDeg, s.longitudeDeg];
        })).toEqual([41.9, 12.5]);
        await expect(page.getByLabel("Latitudine [°]")).toHaveValue("41.9");
        await expect(page.getByLabel("Longitudine [°]")).toHaveValue("12.5");
        expect(await statusValue(page, "Quota")).toBe(0);

        // L'inquadratura è ricalcolata sulla nuova posizione iniziale.
        await expectEarthFramedOnStartPosition(page);
        await expectNoErrors(page, errors);
    });
});

test.describe("con il PC a un polo", () => {
    test.use({ geolocation: { latitude: 90, longitude: 30 }, permissions: ["geolocation"] });

    test("la particella e l'inquadratura iniziale usano la sua longitudine", async ({ page }) => {
        const errors = await openApp(page);
        await expect(page.getByLabel("Longitudine [°]")).toHaveValue("30");
        await expect(page.locator(".sim-status")).toContainText(/Posizione: +90\.00°, 30\.00°/);
        await expect(page.getByLabel("Longitudine [°]")).toBeDisabled();

        // Azimuth 150° ed elevazione 45° nella terna del meridiano 30°.
        const [x, y, z] = await page.evaluate(() => {
            const { direction } = window.__coriolis.viewer.camera;
            return [direction.x, direction.y, direction.z];
        });
        const angle = Math.atan2(-y, -x) * 180 / Math.PI;
        // Al polo il Nord della terna è opposto al meridiano 30° (210°) e
        // l'azimuth è in senso orario: 210° - 150° = 60°.
        expect(angle).toBeCloseTo(60, 3);
        expect(Math.asin(-z) * 180 / Math.PI).toBeCloseTo(45, 3);
        await expectNoErrors(page, errors);
    });
});

test("play/pausa: durante la simulazione i controlli sono disattivati", async ({ page }) => {
    const errors = await openApp(page);
    // A simulazione ferma lo stop non è attivo.
    await expect(stopButton(page)).toBeDisabled();

    await playButton(page).click();
    await expect(playButton(page)).toHaveAccessibleName("Pausa");
    await expect(stopButton(page)).toBeDisabled();
    await expect(pickButton(page)).toBeDisabled();
    await expect(page.getByLabel("Latitudine [°]")).toBeDisabled();
    await expect(page.getByLabel("Modulo [km/h] relativa (ECEF)")).toBeDisabled();
    await expect(page.getByLabel("Sfera", { exact: true })).toBeDisabled();
    await expect(page.getByLabel("Ellissoide")).toBeDisabled();
    // Le caselle di visualizzazione restano attive.
    await expect(page.getByTitle("Velocità ECI")).toBeEnabled();

    await page.waitForTimeout(1000);
    await playButton(page).click();
    await expect(playButton(page)).toHaveAccessibleName("Avvia");
    await expect(stopButton(page)).toBeEnabled();
    expect(await statusValue(page, "Tempo")).toBeGreaterThan(0);
    await expectNoErrors(page, errors);
});

// SIMULATION.md, Orologio utente. La visibilità della pagina è simulata: il
// blocco del codice per 1.5 s, senza frame, sostituisce il tempo in cui la
// pagina è nascosta.
test("con la pagina nascosta la simulazione va in pausa e il tempo trascorso non è recuperato", async ({ page }) => {
    const errors = await openApp(page);
    await playButton(page).click();
    await expect.poll(() => statusValue(page, "Tempo")).toBeGreaterThan(0);
    const setVisibility = (state: DocumentVisibilityState) => page.evaluate((state) => {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
        document.dispatchEvent(new Event("visibilitychange"));
    }, state);

    await setVisibility("hidden");
    await expect(playButton(page)).toHaveAccessibleName("Avvia");
    const paused = await statusValue(page, "Tempo");
    await setVisibility("visible");
    await page.waitForTimeout(500);
    await expect(playButton(page)).toHaveAccessibleName("Avvia");
    expect(await statusValue(page, "Tempo")).toBe(paused);

    // Avvia subito dopo 1.5 s senza frame (900 s simulati): il primo scatto
    // non li contiene.
    const elapsed = await page.evaluate(() => {
        const { viewer, viewModel } = window.__coriolis;
        const before = viewModel.frame.seconds;
        const end = performance.now() + 1500;
        while (performance.now() < end) { /* attesa senza frame */ }
        document.querySelector<HTMLButtonElement>('button[title="Avvia"]')!.click();
        viewer.clock.tick();
        return viewModel.frame.seconds - before;
    });
    expect(elapsed).toBeLessThan(300);
    await expect(playButton(page)).toHaveAccessibleName("Pausa");
    await expect.poll(() => statusValue(page, "Tempo")).toBeGreaterThan(paused);
    await expectNoErrors(page, errors);
});

// SIMULATION.md, Orologio utente: il codice della pagina, bloccato, non
// aggiorna la scena come durante la sospensione del computer.
test("dopo un'interruzione di più di 5 s la simulazione è in pausa nell'istante raggiunto prima", async ({ page }) => {
    const errors = await openApp(page);
    // Blocca la pagina per "milliseconds" subito dopo un frame. Restituisce il
    // tempo simulato aggiunto dal frame seguente.
    const blockFor = (milliseconds: number) => page.evaluate((milliseconds) => new Promise<number>((resolve) => {
        const { viewer, viewModel } = window.__coriolis;
        const remove = viewer.scene.postRender.addEventListener(() => {
            remove();
            const before = viewModel.frame.seconds;
            const removeNext = viewer.scene.postRender.addEventListener(() => {
                removeNext();
                resolve(viewModel.frame.seconds - before);
            });
            const end = performance.now() + milliseconds;
            while (performance.now() < end) { /* pagina bloccata */ }
        });
    }), milliseconds);

    // Fino a 5 s l'interruzione è recuperata (3 s reali: 1800 s simulati).
    await playButton(page).click();
    await expect.poll(() => statusValue(page, "Tempo")).toBeGreaterThan(0);
    expect(await blockFor(3000)).toBeGreaterThanOrEqual(1800);
    await expect(playButton(page)).toHaveAccessibleName("Pausa");

    expect(await blockFor(5500)).toBe(0);
    await expect(playButton(page)).toHaveAccessibleName("Avvia");
    await expect(stopButton(page)).toBeEnabled();
    const paused = await statusValue(page, "Tempo");
    await page.waitForTimeout(500);
    expect(await statusValue(page, "Tempo")).toBe(paused);

    // Con Avvia riparte senza recuperare l'interruzione (3300 s simulati).
    await playButton(page).click();
    await expect.poll(() => statusValue(page, "Tempo")).toBeGreaterThan(paused);
    expect(await statusValue(page, "Tempo")).toBeLessThan(paused + 1500);
    await expectNoErrors(page, errors);
});

test("stop dopo una simulazione riporta a t = 0 senza eccezioni", async ({ page }) => {
    // Regressione: il materiale condiviso delle tracce veniva
    // distrutto dal Reset e il rendering si bloccava.
    const errors = await openApp(page);
    await runFor(page, 3000);
    await stopButton(page).click();
    await expect.poll(() => statusValue(page, "Tempo")).toBe(0);
    await page.waitForTimeout(500); // qualche frame dopo il Reset
    await runFor(page, 1000);
    await stopButton(page).click();
    await expectNoErrors(page, errors);
});

test("la particella cade e accelera", async ({ page }) => {
    const errors = await openApp(page);
    // All'avvio la particella è a quota 0: la si solleva prima.
    const altitude = page.getByLabel("Quota [km]");
    await setField(altitude, 225);
    await expect.poll(() => statusValue(page, "Quota")).toBe(225);
    const altitude0 = await statusValue(page, "Quota");
    await playButton(page).click();
    await expect.poll(() => statusValue(page, "Quota")).toBeLessThan(altitude0 - 10);
    await playButton(page).click();
    expect(await statusValue(page, "Velocità ECEF")).toBeGreaterThan(0);
    await expectNoErrors(page, errors);
});

test("Posizione iniziale: richiede lo stop se il tempo è avanzato", async ({ page }) => {
    await openApp(page);
    await runFor(page, 500);

    await pickButton(page).click();
    await expect(page.locator(".sim-error")).toBeVisible();
    await expect(page.locator(".sim-error")).toContainText("Stop");
    await expect(pickButton(page)).toHaveText("Posizione iniziale");

    await stopButton(page).click();
    await pickButton(page).click();
    await expect(pickButton(page)).toHaveText("Annulla");
    await pickButton(page).click();
    await expect(pickButton(page)).toHaveText("Posizione iniziale");
});

test("Messaggio di errore: dura 4 s, che ripartono con un nuovo messaggio", async ({ page }) => {
    await openApp(page);
    await runFor(page, 300);
    const error = page.locator(".sim-error");
    await pickButton(page).click();
    await expect(error).toHaveText("⚠ Per selezionare un nuovo punto premi prima il pulsante Stop.");
    await page.waitForTimeout(2500);
    await pickButton(page).click();
    const start = Date.now();
    await page.waitForTimeout(2500);
    await expect(error).toBeVisible(); // 5 s dal primo messaggio
    await expect(error).toBeHidden();
    const duration = Date.now() - start;
    expect(duration).toBeGreaterThan(3500);
    expect(duration).toBeLessThan(5500);
});

// USER_PANEL.md, Messaggio di errore: comandi che lo chiudono prima.
test("Messaggio di errore: Stop, avanzamento, scelta del punto, apertura e salvataggio lo chiudono subito", async ({ page }) => {
    const errors = await openApp(page, { query: "?clock=test" });
    const error = page.locator(".sim-error");
    const showError = async () => {
        await advanceField(page).fill("0");
        await advanceButton(page).click();
        await expect(error).toBeVisible();
    };
    const expectHidden = () => expect(error).toBeHidden({ timeout: 1000 });
    await stubSavePicker(page, "saved");

    await showError();
    await pickButton(page).click();
    await expectHidden();
    await showError();
    await pickButton(page).click();
    await expectHidden();

    await showError();
    await saveFileButton(page).click();
    await expectHidden();
    await page.waitForFunction(() => window.__saved);
    const { text } = await page.evaluate(() => window.__saved!);
    await showError();
    await openFile(page, text);
    await expectHidden();

    await showError();
    await advanceField(page).fill("10");
    await advanceButton(page).click();
    await expectHidden();
    await showError();
    await stopButton(page).click();
    await expectHidden();
    await expectNoErrors(page, errors);
});

test("la longitudine è ciclica tra 0° e 359°", async ({ page }) => {
    await openApp(page);
    const longitude = page.getByLabel("Longitudine [°]");

    await longitude.fill("1");
    await longitude.press("ArrowDown");
    await longitude.press("ArrowDown");
    await expect(longitude).toHaveValue("359");

    await longitude.press("ArrowUp");
    await longitude.press("ArrowUp");
    await expect(longitude).toHaveValue("1");

    const longitudeDeg = await page.evaluate(() => window.__coriolis.particle!.startPosition.longitudeDeg);
    expect(longitudeDeg).toBe(1);
});

// HANDLE_CONTROL.md, Pannello.
test("un angolo circolare che arrotondato è 360° è mostrato come 0, ma conserva il valore", async ({ page }) => {
    const errors = await openApp(page);
    const fields = [
        [page.getByLabel("Longitudine [°]"), () => window.__coriolis.particle!.startPosition.longitudeDeg],
        [page.getByLabel("Azimuth [°] relativa (ECEF)"), () => window.__coriolis.particle!.velocity.ecef.azimuthDeg]
    ] as const;
    for (const [field, coordinate] of fields) {
        // La digitazione non è disturbata: il campo cambia solo a modifica
        // conclusa.
        await field.fill("");
        await field.pressSequentially("359.9996");
        await expect(field).toHaveValue("359.9996");
        await field.press("Enter");
        await expect(field).toHaveValue("0");
        expect(await page.evaluate(coordinate)).toBe(359.9996);
        // Un valore che non si arrotonda a 360 resta com'è.
        await setField(field, 359.9994);
        await expect(field).toHaveValue("359.999");
        expect(await page.evaluate(coordinate)).toBe(359.9994);
    }
    await expectNoErrors(page, errors);
});

test("un campo mostra al massimo 3 decimali e la coordinata conserva gli altri", async ({ page }) => {
    await openApp(page);
    const latitude = page.getByLabel("Latitudine [°]");
    await setField(latitude, 12.34567);
    await expect(latitude).toHaveValue("12.346");
    await setField(page.getByLabel("Quota [km]"), 10.5);
    await expect(page.getByLabel("Quota [km]")).toHaveValue("10.5");
    expect(await page.evaluate(() => window.__coriolis.particle!.startPosition.latitudeDeg)).toBe(12.34567);
});

test("un valore ha effetto a ogni tasto; un campo vuoto è ignorato e con Invio o senza focus mostra il valore precedente", async ({ page }) => {
    const errors = await openApp(page);
    const latitude = page.getByLabel("Latitudine [°]");
    const latitudeDeg = () => page.evaluate(() => window.__coriolis.particle!.startPosition.latitudeDeg);
    await latitude.fill("");
    expect(await latitudeDeg()).toBe(45);
    await latitude.press("3");
    expect(await latitudeDeg()).toBe(3);
    await latitude.press("2");
    expect(await latitudeDeg()).toBe(32);

    for (const leave of [() => latitude.press("Enter"), () => latitude.blur()]) {
        await latitude.focus();
        await latitude.fill("");
        await expect(latitude).toHaveValue("");
        expect(await latitudeDeg()).toBe(32);
        await leave();
        await expect(latitude).toHaveValue("32");
    }
    await expectNoErrors(page, errors);
});

test("le frecce di un campo portano al multiplo del passo successivo o precedente", async ({ page }) => {
    await openApp(page);
    for (const [label, value, up, down] of [
        ["Longitudine [°]", 7.1, "8", "7"],
        ["Latitudine [°]", 45.5, "46", "45"],
        ["Quota [km]", 25, "30", "20"],
        ["Modulo [km/h] relativa (ECEF)", 1181.6, "1200", "1100"],
        ["Azimuth [°] relativa (ECEF)", 7.1, "8", "7"],
        ["Elevazione [°] relativa (ECEF)", 7.1, "8", "7"]
    ] as const) {
        const field = page.getByLabel(label);
        await setField(field, value);
        await field.press("ArrowUp");
        await expect(field, label).toHaveValue(up);
        await setField(field, value);
        await field.press("ArrowDown");
        await expect(field, label).toHaveValue(down);
    }
});

// HANDLE_CONTROL.md, Pannello.
test("le frecce di un campo partono dal valore mostrato, non da quello della coordinata", async ({ page }) => {
    await openApp(page);
    const latitude = page.getByLabel("Latitudine [°]");
    for (const [key, expected] of [["ArrowDown", "11"], ["ArrowUp", "13"]] as const) {
        await setField(latitude, 12.0004);
        await expect(latitude).toHaveValue("12");
        // La coordinata conserva le cifre che il campo non mostra.
        expect(await page.evaluate(() => window.__coriolis.particle!.startPosition.latitudeDeg)).toBe(12.0004);
        await latitude.press(key);
        await expect(latitude, key).toHaveValue(expected);
    }
});

test("la latitudine è limitata a ±90°", async ({ page }) => {
    await openApp(page);
    const latitude = page.getByLabel("Latitudine [°]");
    await setField(latitude, 120);
    await expect(latitude).toHaveValue("90");
});

test("velocità relativa e assoluta restano coerenti", async ({ page }) => {
    await openApp(page);

    await page.getByLabel("Modulo [km/h] relativa (ECEF)").fill("1000");
    await page.getByLabel("Azimuth [°] relativa (ECEF)").fill("45");
    await setField(page.getByLabel("Elevazione [°] relativa (ECEF)"), 30);

    // Velocità relativa calcolata dallo stato fisico (v - ω × r).
    const relativeKmh = await page.evaluate(() => {
        const { particle } = window.__coriolis;
        const OMEGA = 7.292115e-5;
        const p = particle!.state.position;
        const v = particle!.state.velocity;
        return Math.hypot(v.x + OMEGA * p.y, v.y - OMEGA * p.x, v.z) * 3.6;
    });
    expect(relativeKmh).toBeCloseTo(1000, 6);
    expect(await statusValue(page, "Velocità ECEF")).toBe(1000);

    // La terna assoluta è stata ricalcolata e corrisponde allo stato.
    const absoluteField = parseFloat(
        await page.getByLabel("Modulo [km/h] assoluta (ECI)").inputValue()
    );
    const absoluteKmh = await page.evaluate(() => {
        const v = window.__coriolis.particle!.state.velocity;
        return Math.hypot(v.x, v.y, v.z) * 3.6;
    });
    expect(absoluteField).toBeCloseTo(absoluteKmh, 2);
    expect(absoluteField).not.toBeCloseTo(1000, 0);
});

test("le caselle di Visualizzazione nascondono e mostrano gli oggetti", async ({ page }) => {
    const errors = await openApp(page);

    const isShown = () => page.evaluate(() => {
        const s = window.__coriolis.sceneObjects;
        return {
            arrowEci: s.arrows!.eci.show,
            arrowEcef: s.arrows!.ecef.show,
            frameEci: s.frames!.eci.every((p) => p.show),
            frameEcef: s.frames!.ecef.every((p) => p.show),
            coriolis: s.coriolisArrow!.show
        };
    });

    expect(await isShown()).toEqual({
        arrowEci: true, arrowEcef: true, frameEci: true, frameEcef: true, coriolis: true
    });
    // L'accelerazione di Coriolis esiste solo in ECEF.
    await expect(page.getByTitle("Coriolis ECI")).toHaveCount(0);

    await page.getByTitle("Velocità ECI").uncheck();
    await page.getByTitle("Terne ECEF").uncheck();
    await page.getByTitle("Coriolis ECEF").uncheck();
    expect(await isShown()).toEqual({
        arrowEci: false, arrowEcef: true, frameEci: true, frameEcef: false, coriolis: false
    });

    // Funzionano anche durante la simulazione.
    await playButton(page).click();
    await page.getByTitle("Traiettoria ECI").uncheck();
    await page.getByTitle("Velocità ECI").check();
    await page.waitForTimeout(500);
    await playButton(page).click();
    expect((await isShown()).arrowEci).toBe(true);
    await expectNoErrors(page, errors);
});

test("la rotella fa zoom verso il punto sotto il mouse", async ({ page }) => {
    const errors = await openApp(page);
    const box = await viewBox(page);
    // Punto del globo lontano dal centro della vista (coordinate nel canvas).
    const mouse = { x: box.width / 2 + 180, y: box.height / 2 + 120 };

    // Distanza della telecamera dal centro della Terra e punto del globo
    // sotto il mouse.
    const state = () => page.evaluate((p) => {
        const camera = window.__coriolis.viewer.camera;
        const picked = camera.pickEllipsoid(new Cesium.Cartesian2(p.x, p.y), Cesium.Ellipsoid.WGS84);
        return { distance: Cesium.Cartesian3.magnitude(camera.positionWC), picked: picked };
    }, mouse);

    const before = await state();
    await page.mouse.move(box.x + mouse.x, box.y + mouse.y);
    for (let i = 0; i < 3; i++) {
        await page.mouse.wheel(0, -100); // in avanti: avvicina
        await page.waitForTimeout(100);
    }
    const after = await state();

    expect(after.distance).toBeLessThan(before.distance - 1e6);
    // Il punto sotto il mouse non si sposta (a meno di 1 km).
    expect(distance(after.picked!, before.picked!)).toBeLessThan(1000);

    // Indietro: la telecamera si allontana.
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(100);
    expect((await state()).distance).toBeGreaterThan(after.distance);
    await expectNoErrors(page, errors);
});

// Angolo [°] tra la direzione di vista e il piano equatoriale e
// longitudine [°] verso cui guarda la telecamera.
function viewAngles({ direction }: Pick<Pose, "direction">) {
    const degrees = 180 / Math.PI;
    return {
        elevation: Math.asin(direction.z) * degrees,
        longitude: Math.atan2(direction.y, direction.x) * degrees
    };
}

// Componente Z dell'asse orizzontale dello schermo: 0 se è perpendicolare
// all'asse polare.
function horizontalAxisZ({ direction, up }: Pose): number {
    return direction.x * up.y - direction.y * up.x;
}

// Distanza dal centro della Terra.
function earthDistance({ position }: Pose): number {
    return Math.hypot(position.x, position.y, position.z);
}

test("trascinamento orizzontale: la scena ruota attorno all'asse polare e segue il mouse", async ({ page }) => {
    const errors = await openApp(page);
    const center = await viewCenter(page);
    for (const mode of ["Telecamera ECI", "Telecamera ECEF"]) {
        await page.getByLabel(mode).check();
        const before = await cameraPose(page);
        await drag(page, center, { x: center.x + 150, y: center.y });
        const after = await cameraPose(page);

        // La scena gira verso Est, la telecamera verso Ovest.
        const turn = viewAngles(after).longitude - viewAngles(before).longitude;
        expect(turn).toBeLessThan(-5);
        expect(viewAngles(after).elevation).toBeCloseTo(viewAngles(before).elevation, 6);
        expect(after.position.z).toBeCloseTo(before.position.z, 1);
        expect(earthDistance(after)).toBeCloseTo(earthDistance(before), 1);
        expect(horizontalAxisZ(after)).toBeCloseTo(0, 9);

        // Mouse fermo prima del rilascio: nessuna inerzia.
        await page.waitForTimeout(300);
        expectSamePose(await cameraPose(page), after);
    }
    await expectNoErrors(page, errors);
});

test("trascinamento verticale: la scena ruota attorno all'asse orizzontale e si ferma sull'asse polare", async ({ page }) => {
    const errors = await openApp(page);
    const center = await viewCenter(page);
    const before = await cameraPose(page);
    await drag(page, center, { x: center.x, y: center.y + 100 });
    const after = await cameraPose(page);

    // La scena scende: la telecamera sale verso Nord e guarda più in basso.
    expect(viewAngles(after).elevation).toBeLessThan(viewAngles(before).elevation - 5);
    expect(viewAngles(after).longitude).toBeCloseTo(viewAngles(before).longitude, 6);
    expect(earthDistance(after)).toBeCloseTo(earthDistance(before), 1);

    // Oltre il limite, nei due versi: la scena non si capovolge.
    for (const [dy, limit] of [[300, -90], [-300, 90]]) {
        for (let i = 0; i < 10; i++) {
            await drag(page, center, { x: center.x, y: center.y + dy });
        }
        const pose = await cameraPose(page);
        expect(viewAngles(pose).elevation).toBeCloseTo(limit, 3);
        expect(horizontalAxisZ(pose)).toBeCloseTo(0, 9);
        expect(earthDistance(pose)).toBeCloseTo(earthDistance(before), 1);
    }

    // Dal limite si torna indietro, ancora con il Nord in alto.
    await drag(page, center, { x: center.x + 80, y: center.y + 100 });
    const back = await cameraPose(page);
    expect(viewAngles(back).elevation).toBeLessThan(85);
    expect(back.up.z).toBeGreaterThan(0);
    await expectNoErrors(page, errors);
});

test("inerzia: la rotazione prosegue su entrambi gli assi, rallenta e si ferma", async ({ page }) => {
    const errors = await openApp(page);
    const center = await viewCenter(page);
    const start = viewAngles(await cameraPose(page));
    await drag(page, center, { x: center.x + 60, y: center.y + 30 }, { pause: 0 });
    const released = viewAngles(await cameraPose(page));
    await page.waitForTimeout(500);
    const later = viewAngles(await cameraPose(page));
    await page.waitForTimeout(4000);
    const stopped = await cameraPose(page);
    const end = viewAngles(stopped);

    // Stesso verso del trascinamento, sempre più piano.
    for (const angle of ["longitude", "elevation"] as const) {
        expect(released[angle]).toBeLessThan(start[angle]);
        expect(later[angle]).toBeLessThan(released[angle] - 0.5);
        expect(end[angle]).toBeLessThan(later[angle]);
        expect(later[angle] - end[angle]).toBeLessThan(released[angle] - later[angle]);
    }
    expect(horizontalAxisZ(stopped)).toBeCloseTo(0, 9);
    await page.waitForTimeout(300);
    expectSamePose(await cameraPose(page), stopped);
    await expectNoErrors(page, errors);
});

test("inerzia: si interrompe con un clic, con lo zoom e cambiando telecamera; il pan non ne ha", async ({ page }) => {
    const errors = await openApp(page);
    const center = await viewCenter(page);
    const to = { x: center.x + 100, y: center.y };
    const expectStill = async () => {
        const pose = await cameraPose(page);
        await page.waitForTimeout(300);
        expectSamePose(await cameraPose(page), pose);
    };
    const interruptions = [
        () => page.mouse.click(center.x, center.y),
        async () => {
            await page.mouse.wheel(0, 100);
            await page.waitForTimeout(100);
        },
        () => page.getByLabel("Telecamera ECEF").check()
    ];
    for (const interrupt of interruptions) {
        await drag(page, center, to, { pause: 0 });
        await interrupt();
        await expectStill();
    }
    await drag(page, center, to, { modifier: "Control", pause: 0 });
    await expectStill();
    await expectNoErrors(page, errors);
});

test("da vicino la rotazione è più lenta", async ({ page }) => {
    await openApp(page);
    const center = await viewCenter(page);
    const turn = async () => {
        const before = viewAngles(await cameraPose(page)).longitude;
        await drag(page, center, { x: center.x + 50, y: center.y });
        return Math.abs(viewAngles(await cameraPose(page)).longitude - before);
    };
    const far = await turn();
    await page.mouse.wheel(0, -1000);
    await page.waitForTimeout(100);
    expect(await turn()).toBeLessThan(far / 3);
});

test("il comando è scelto alla pressione e non cambia se si rilascia Ctrl", async ({ page }) => {
    await openApp(page);
    const center = await viewCenter(page);
    const before = await cameraPose(page);
    await page.mouse.move(center.x, center.y);
    await page.keyboard.down("Control");
    await page.mouse.down();
    await page.keyboard.up("Control");
    await page.mouse.move(center.x + 100, center.y + 50, { steps: 5 });
    await page.mouse.up();
    const after = await cameraPose(page);
    expect(distance(after.position, before.position)).toBeGreaterThan(1000);
    expect(distance(after.direction, before.direction)).toBeLessThan(1e-9);
});

test("i comandi predefiniti di Cesium e il loro aiuto non ci sono", async ({ page }) => {
    const errors = await openApp(page);
    const center = await viewCenter(page);
    const to = { x: center.x + 60, y: center.y + 120 };
    const before = await cameraPose(page);
    const unchanged = async () => {
        await page.waitForTimeout(200);
        expectSamePose(await cameraPose(page), before);
    };
    await expect(page.locator(".cesium-navigation-help-button")).toHaveCount(0);
    for (const button of ["right", "middle"] as const) {
        for (const modifier of [undefined, "Shift", "Control"]) {
            await drag(page, center, to, { button, modifier });
            await unchanged();
        }
    }

    // Anche dopo un volo della telecamera verso la vista iniziale di
    // Cesium, al termine del quale Cesium riattiva i propri comandi. Il
    // pulsante che lo avvia non c'è più: il volo è avviato direttamente.
    await page.evaluate(() => window.__coriolis.viewer.camera.flyHome());
    await page.waitForTimeout(4500);
    const home = await cameraPose(page);
    expect(distance(home.position, before.position)).toBeGreaterThan(1000);
    await drag(page, center, to, { button: "right" });
    await page.waitForTimeout(200);
    expectSamePose(await cameraPose(page), home);
    await expectNoErrors(page, errors);
});

// CAMERA.md, Comandi: "Non ci sono altri comandi". Nella scena non ci sono
// i widget di Cesium (ricerca, vista iniziale, 3D/2D/Columbus, mappa di
// base, aiuto, schermo intero, realtà virtuale); l'attribuzione dei dati
// resta. SCENE.md, "Elementi di Cesium non mostrati": con il token
// predefinito di Cesium ion la scena mostra l'avviso di Cesium sul token.
test("nella scena non ci sono i widget di Cesium e c'è il suo avviso sul token", async ({ page }) => {
    const errors = await openApp(page);
    const viewer = page.locator(".cesium-viewer");
    for (const widget of [
        ".cesium-viewer-geocoderContainer",
        ".cesium-home-button",
        ".cesium-sceneModePicker-wrapper",
        ".cesium-projectionPicker-wrapper",
        ".cesium-baseLayerPicker-selected",
        ".cesium-navigationHelpButton-wrapper",
        ".cesium-viewer-fullscreenContainer",
        ".cesium-viewer-vrContainer",
        ".cesium-viewer-animationContainer",
        ".cesium-viewer-timelineContainer",
        ".cesium-viewer-infoBoxContainer",
        ".cesium-viewer-selectionIndicatorContainer"
    ]) {
        await expect(viewer.locator(widget), widget).toHaveCount(0);
    }
    // La barra dei comandi di Cesium non contiene niente che riceva il
    // focus con il tasto Tab.
    await expect(viewer.locator(
        ".cesium-viewer-toolbar :is(button, input, select, a, [tabindex])"
    )).toHaveCount(0);

    // I test bloccano la rete, quindi le mappe di Cesium ion non arrivano
    // e con esse i loro crediti. Si aggiungono a ogni frame, durante il
    // disegno come fanno i livelli della mappa, l'avviso sul token
    // predefinito (una copia, come fa Cesium) e due crediti di prova dei
    // dati, uno nella scena e uno nel riquadro.
    await page.evaluate(() => {
        const { viewer } = window.__coriolis;
        // Funzione di Cesium che non è nei suoi tipi.
        const ion = Cesium.Ion as unknown as { getDefaultTokenCredit(token: string): Credit };
        const notice = ion.getDefaultTokenCredit(Cesium.Ion.defaultAccessToken);
        const credits = [
            Cesium.Credit.clone(notice),
            new Cesium.Credit("Credito di prova nella scena", true),
            new Cesium.Credit("Credito di prova nel riquadro", false)
        ];
        viewer.scene.postRender.addEventListener(() => {
            credits.forEach((credit) => viewer.creditDisplay.addCreditToNextFrame(credit));
        });
    });
    await expect(page.locator(".cesium-viewer-bottom")).toContainText("Credito di prova nella scena");
    await expect(page.locator(".cesium-viewer-bottom")).toContainText("default ion access token");
    await page.locator(".cesium-credit-expand-link").click();
    await expect(page.locator(".cesium-credit-lightbox")).toContainText("Credito di prova nel riquadro");
    await expectNoErrors(page, errors);
});

test("touch: un dito ruota la scena, il pizzico avvicina senza ruotare", async ({ page }) => {
    const errors = await openApp(page);
    const center = await viewCenter(page);
    const touch = await page.context().newCDPSession(page);
    // Evento touch con le dita nelle posizioni date (nella pagina).
    const send = (type: TouchEventType, ...points: [number, number][]) => touch.send("Input.dispatchTouchEvent", {
        type, touchPoints: points.map(([dx, dy], id) => ({ x: center.x + dx, y: center.y + dy, id }))
    });

    const start = await cameraPose(page);
    await send("touchStart", [0, 0]);
    await send("touchMove", [40, 0]);
    await send("touchMove", [80, 0]);
    await page.waitForTimeout(200); // Nessuna inerzia
    await send("touchEnd");
    const rotated = await cameraPose(page);
    expect(viewAngles(rotated).longitude).toBeLessThan(viewAngles(start).longitude - 2);

    await send("touchStart", [-50, 0]);
    await send("touchStart", [-50, 0], [50, 0]);
    await send("touchMove", [-75, 0], [75, 0]);
    await send("touchMove", [-100, 0], [100, 0]);
    await send("touchEnd");
    await page.waitForTimeout(200);
    const zoomed = await cameraPose(page);
    expect(earthDistance(zoomed)).toBeLessThan(earthDistance(rotated) - 1e6);
    expect(distance(zoomed.direction, rotated.direction)).toBeLessThan(1e-9);
    await expectNoErrors(page, errors);
});

// Ruota un vettore ECEF attorno all'asse Z come fa la Terra in "dt"
// secondi, visto da ECEF: un punto fermo in ECI, in ECEF ruota di -ω·dt.
function rotateEcef(v: Vector3, dt: number): Vector3 {
    const angle = -7.292115e-5 * dt;
    return {
        x: Math.cos(angle) * v.x - Math.sin(angle) * v.y,
        y: Math.sin(angle) * v.x + Math.cos(angle) * v.y,
        z: v.z
    };
}

// Stessa posa, a meno di errori numerici.
function expectSamePose(a: Pose, b: Pose): void {
    expect(distance(a.position, b.position)).toBeLessThan(1);
    expect(distance(a.direction, b.direction)).toBeLessThan(1e-9);
    expect(distance(a.up, b.up)).toBeLessThan(1e-9);
}

// Pan con Ctrl + trascinamento sinistro da "from" a "to" (coordinate
// nella pagina).
async function panDrag(page: Page, from: PagePoint, to: PagePoint): Promise<void> {
    await drag(page, from, to, { modifier: "Control" });
}

test("telecamere ECI ed ECEF indipendenti", async ({ page }) => {
    const errors = await openApp(page);
    const eciRadio = page.getByLabel("Telecamera ECI");
    const ecefRadio = page.getByLabel("Telecamera ECEF");
    const cameraMode = () => page.evaluate(() => window.__coriolis.viewModel.cameraMode);

    // Predefinita: telecamera ECI, con l'inquadratura iniziale.
    await expect(eciRadio).toBeChecked();
    await expect(ecefRadio).not.toBeChecked();
    await expectEarthFramedOnStartPosition(page);

    // La telecamera ECI è ferma nello spazio: vista dalla Terra ruota di
    // -ω·Δt attorno all'asse Z.
    const start = await cameraPose(page);
    await runFor(page, 1000);
    const eciLater = await cameraPose(page);
    const dt = eciLater.time - start.time;
    expect(dt).toBeGreaterThan(0);
    expect(distance(eciLater.position, rotateEcef(start.position, dt))).toBeLessThan(1);

    // La telecamera ECEF ha la sua posa: l'inquadratura iniziale, ferma
    // rispetto alla Terra anche mentre il tempo scorre.
    await ecefRadio.check();
    expect(await cameraMode()).toBe("ecef");
    expectSamePose(await cameraPose(page), start);
    await runFor(page, 1000);
    expectSamePose(await cameraPose(page), start);

    // Spostare la telecamera ECEF non cambia quella ECI.
    const center = await viewCenter(page);
    await panDrag(page, center, { x: center.x + 150, y: center.y });
    const ecefMoved = await cameraPose(page);
    expect(distance(ecefMoved.position, start.position)).toBeGreaterThan(1000);

    await eciRadio.check();
    expect(await cameraMode()).toBe("eci");
    const eciAgain = await cameraPose(page);
    expect(distance(eciAgain.position, rotateEcef(start.position, eciAgain.time - start.time)))
        .toBeLessThan(1);

    // Tornando alla telecamera ECEF si ritrova la posa spostata.
    await ecefRadio.check();
    expectSamePose(await cameraPose(page), ecefMoved);
    await expectNoErrors(page, errors);
});

test("pan con Ctrl + trascinamento sinistro: trasla senza ruotare", async ({ page }) => {
    const errors = await openApp(page);
    const box = await viewBox(page);
    // Punto da scegliere sul globo, un po' sotto il centro della vista.
    const start = { x: box.width / 2, y: box.height / 2 + 100 };
    const delta = { x: 120, y: -80 };

    for (const mode of ["eci", "ecef"]) {
        if (mode === "ecef") {
            await page.getByLabel("Telecamera ECEF").check();
        }

        // Punto della Terra (ellissoide) sotto il cursore.
        const before = await page.evaluate((start) => {
            const camera = window.__coriolis.viewer.camera;
            const grabbed = camera.pickEllipsoid(
                new Cesium.Cartesian2(start.x, start.y), Cesium.Ellipsoid.WGS84
            );
            return {
                grabbed: grabbed,
                position: Cesium.Cartesian3.clone(camera.positionWC),
                direction: Cesium.Cartesian3.clone(camera.directionWC)
            };
        }, start);
        expect(before.grabbed).toBeDefined();

        await panDrag(
            page,
            { x: box.x + start.x, y: box.y + start.y },
            { x: box.x + start.x + delta.x, y: box.y + start.y + delta.y }
        );

        const after = await page.evaluate((grabbed) => {
            const { viewer } = window.__coriolis;
            const camera = viewer.camera;
            const p = new Cesium.Cartesian3(grabbed!.x, grabbed!.y, grabbed!.z);
            return {
                screen: viewer.scene.cartesianToCanvasCoordinates(p),
                position: Cesium.Cartesian3.clone(camera.positionWC),
                direction: Cesium.Cartesian3.clone(camera.directionWC)
            };
        }, before.grabbed);

        // La telecamera si è spostata ma non ha ruotato.
        expect(distance(after.position, before.position)).toBeGreaterThan(1000);
        expect(distance(after.direction, before.direction)).toBeLessThan(1e-9);

        // Il punto afferrato ha seguito il cursore.
        expect(Math.abs(after.screen!.x - (start.x + delta.x))).toBeLessThan(2);
        expect(Math.abs(after.screen!.y - (start.y + delta.y))).toBeLessThan(2);
    }
    await expectNoErrors(page, errors);
});

test("pan verticale in ECI: la Terra supera il centro della vista", async ({ page }) => {
    // Regressione: camera.setView, riapplicato a ogni frame, alterava la
    // direzione quando la telecamera guardava verso il centro della Terra
    // (inclinazione -90°) e la Terra non saliva oltre il centro.
    const errors = await openApp(page);
    const box = await viewBox(page);
    const center = await viewCenter(page);

    const state = () => page.evaluate(() => {
        const { viewer } = window.__coriolis;
        const center = viewer.scene.cartesianToCanvasCoordinates(Cesium.Cartesian3.ZERO);
        return {
            centerY: center!.y,
            direction: Cesium.Cartesian3.clone(viewer.camera.directionWC)
        };
    });

    const initial = await state();
    let previousY = initial.centerY;
    for (let i = 0; i < 4; i++) {
        await panDrag(page, center, { x: center.x, y: center.y - 200 });

        const current = await state();
        expect(current.centerY).toBeLessThan(previousY - 50);
        expect(distance(current.direction, initial.direction)).toBeLessThan(1e-9);
        previousY = current.centerY;
    }
    // Il centro della Terra è salito oltre il centro della vista.
    expect(previousY).toBeLessThan(box.height / 2 - 50);
    await expectNoErrors(page, errors);
});

test("stato: la Posizione della particella si aggiorna durante la simulazione", async ({ page }) => {
    const errors = await openApp(page);
    const statusLines = async () =>
        (await page.locator(".sim-status").textContent())!.split("\n");

    // Voci dello stato, nell'ordine; nessuna voce "Angolo".
    const labels = (await statusLines()).map((line) => line.split(":")[0]);
    expect(labels).toEqual(["Posizione", "Tempo", "Quota", "Velocità ECEF", "Velocità ECI", "Coriolis ECEF"]);

    async function position() {
        const line = (await statusLines()).find((l) => l.startsWith("Posizione:"));
        const [lat, lon] = line!.slice("Posizione:".length).split(",").map(parseFloat);
        return { lat, lon };
    }

    // A t = 0 la particella è nella posizione iniziale.
    const start = await position();
    const startPosition = await page.evaluate(() => window.__coriolis.particle!.startPosition.coordinates);
    expect(start.lat).toBeCloseTo(startPosition.latitudeDeg, 1);
    expect(start.lon).toBeCloseTo(startPosition.longitudeDeg, 1);

    // Lanciata verso Est, la particella cambia posizione.
    const altitude = page.getByLabel("Quota [km]");
    await setField(altitude, 1000);
    const speed = page.getByLabel("Modulo [km/h] relativa (ECEF)");
    await speed.fill("20000");
    await setField(page.getByLabel("Azimuth [°] relativa (ECEF)"), 90);
    await runFor(page, 1500);
    const later = await position();
    expect(Math.abs(later.lon - start.lon)).toBeGreaterThan(1);
    await expectNoErrors(page, errors);
});

test("stato: un valore che arrotondato è zero si scrive senza segno", async ({ page }) => {
    const errors = await openApp(page);
    const status = page.locator(".sim-status");
    const latitude = page.getByLabel("Latitudine [°]");
    await setField(page.getByLabel("Longitudine [°]"), 7.1);

    // A questa latitudine, su Terra sferica, anche la quota è negativa, per
    // gli errori di arrotondamento del calcolo.
    await setField(latitude, -0.001);
    expect(await page.evaluate(() => window.__coriolis.particle!.state.altitude)).toBeLessThan(0);
    await expect(status).toContainText(/Posizione: +0\.00°, 7\.10°/);
    await expect(status).toContainText(/Quota: +0\.0 km/);
    await expect(status).not.toContainText("-");

    // Un valore negativo che non si arrotonda a zero conserva il segno.
    await setField(latitude, -0.01);
    await expect(status).toContainText(/Posizione: +-0\.01°, 7\.10°/);
    await expectNoErrors(page, errors);
});

test("stato: una longitudine che arrotondata è 360° si scrive 0.00°", async ({ page }) => {
    const errors = await openApp(page);
    const status = page.locator(".sim-status");
    const longitude = page.getByLabel("Longitudine [°]");
    await setField(page.getByLabel("Latitudine [°]"), 45);

    await setField(longitude, 359.999);
    await expect(status).toContainText(/Posizione: +45\.00°, 0\.00°/);
    // Il campo del pannello conserva il valore assegnato.
    await expect(longitude).toHaveValue("359.999");

    // Una longitudine che non si arrotonda a 360° resta com'è.
    await setField(longitude, 359.99);
    await expect(status).toContainText(/Posizione: +45\.00°, 359\.99°/);
    await expectNoErrors(page, errors);
});

test("senza ?clock=test il comando di avanzamento non c'è e Avvia è attivo", async ({ page }) => {
    const errors = await openApp(page);
    await expect(advanceButton(page)).toHaveCount(0);
    await expect(advanceField(page)).toHaveCount(0);
    await expect(playButton(page)).toBeEnabled();
    await expectNoErrors(page, errors);
});

test("con ?clock=test il tempo avanza solo con il comando di avanzamento", async ({ page }) => {
    const errors = await openApp(page, { particles: 0, query: "?clock=test" });
    await expect(advanceField(page)).toHaveValue("10");
    await expect(advanceButton(page)).toBeDisabled();
    await addButton(page).click();
    await expect(advanceButton(page)).toBeEnabled();
    await expect(playButton(page)).toBeDisabled();

    // Il tempo non scorre da solo.
    await page.waitForTimeout(500);
    expect(await statusValue(page, "Tempo")).toBe(0);

    // Avanza a scatti di 10 s, l'ultimo più corto: la traiettoria riceve un
    // punto a ogni scatto. Poi la simulazione resta in pausa.
    await advanceField(page).fill("25.3");
    await advanceButton(page).click();
    await expect.poll(() => statusValue(page, "Tempo")).toBe(25.3);
    const points = await page.evaluate(() => window.__coriolis.particle!.trajectories.eci.points.length);
    expect(points).toBe(4);
    await expect(playButton(page)).toHaveAttribute("title", "Avvia");
    await expect(playButton(page)).toBeDisabled();
    await expect(stopButton(page)).toBeEnabled();
    await expect(page.getByLabel("Latitudine [°]")).toBeDisabled();
    await page.waitForTimeout(500);
    expect(await statusValue(page, "Tempo")).toBe(25.3);

    // Fuori dai limiti: messaggio di errore e nessun avanzamento.
    for (const value of ["0", "10000.1"]) {
        await advanceField(page).fill(value);
        await advanceButton(page).click();
        await expect(page.locator(".sim-error")).toHaveText("⚠ L'avanzamento deve essere tra 0.1 e 10000 s.");
        expect(await statusValue(page, "Tempo")).toBe(25.3);
    }

    // Stop esegue il Reset; poi, a simulazione ferma, non è più attivo.
    await stopButton(page).click();
    expect(await statusValue(page, "Tempo")).toBe(0);
    await expect(stopButton(page)).toBeDisabled();
    await expectNoErrors(page, errors);
});

test("con ?clock=test l'avanzamento annulla la scelta del punto sul globo", async ({ page }) => {
    const errors = await openApp(page, { query: "?clock=test" });
    await pickButton(page).click();
    await expect(pickButton(page)).toHaveText("Annulla");
    await advanceButton(page).click();
    await expect.poll(() => statusValue(page, "Tempo")).toBe(10);
    await expect(pickButton(page)).toHaveText("Posizione iniziale");
    await expect.poll(() => page.evaluate(() => window.__coriolis.viewer.canvas.style.cursor)).toBe("");
    await expectNoErrors(page, errors);
});

test("con ?clock=test il campo conserva il valore scritto e un campo vuoto mostra il messaggio", async ({ page }) => {
    const errors = await openApp(page, { query: "?clock=test" });
    const message = "⚠ L'avanzamento deve essere tra 0.1 e 10000 s.";

    // Il valore scritto resta nel campo, anche se il tempo avanza del valore
    // arrotondato.
    await advanceField(page).fill("2.36");
    await advanceButton(page).click();
    await expect.poll(() => statusValue(page, "Tempo")).toBe(2.4);
    await expect(advanceField(page)).toHaveValue("2.36");

    // Un campo vuoto non fa avanzare e mostra il messaggio.
    await advanceField(page).fill("");
    await advanceButton(page).click();
    await expect(page.locator(".sim-error")).toHaveText(message);
    expect(await statusValue(page, "Tempo")).toBe(2.4);
    await expectNoErrors(page, errors);
});

test("a ogni frame la sfera è disegnata nell'istante dell'orologio", async ({ page }) => {
    const errors = await openApp(page);
    // Ritardo [s simulati] dello stato rispetto all'orologio, ogni volta che
    // Cesium legge la posizione della sfera.
    await page.evaluate(() => {
        const { viewer, simulation, sceneObjects: { sphere } } = window.__coriolis;
        const original = sphere!.position;
        window.__delays = [];
        sphere!.position = new Cesium.CallbackProperty((time, result) => {
            const seconds = Cesium.JulianDate.secondsDifference(time!, viewer.clock.startTime);
            window.__delays.push({ seconds: seconds, delay: seconds - simulation.time });
            return original!.getValue(time, result);
        }, false) as unknown as PositionProperty;
    });
    await runFor(page, 1000);
    const delays = await page.evaluate(() => window.__delays);
    expect(Math.max(...delays.map(({ seconds }) => seconds))).toBeGreaterThan(0);
    expect(delays.filter(({ delay }) => delay !== 0)).toEqual([]);
    await expectNoErrors(page, errors);
});

test("modello di Terra: Sfera (predefinito) o Ellissoide", async ({ page }) => {
    const errors = await openApp(page);
    const sphere = page.getByLabel("Sfera", { exact: true });
    const ellipsoid = page.getByLabel("Ellissoide");
    const useSpherical = () => page.evaluate(() => window.__coriolis.simulation.earth.spherical);

    await expect(sphere).toBeChecked();
    await expect(ellipsoid).not.toBeChecked();
    expect(await useSpherical()).toBe(true);

    // Il cambio di modello fa ripartire la simulazione da t = 0.
    await runFor(page, 500);
    await stopButton(page).click();
    await ellipsoid.check();
    await expect(sphere).not.toBeChecked();
    expect(await useSpherical()).toBe(false);
    expect(await statusValue(page, "Tempo")).toBe(0);

    await sphere.check();
    expect(await useSpherical()).toBe(true);
    await expectNoErrors(page, errors);
});

// --------------------------------------------------
// Maniglia della posizione iniziale
// --------------------------------------------------

// Visibilità e opacità delle figure di una maniglia, quella della posizione
// o quella della velocità "system": { modalità: { show, alpha } }.
const handleState = (page: Page, system?: ReferenceSystem) => page.evaluate((system) => {
    const { positionHandle, velocityHandles } = window.__coriolis.sceneObjects;
    const figures = system ? velocityHandles[system] : positionHandle;
    return Object.fromEntries(Object.entries(figures).map(([mode, { show, alpha }]) => [mode, { show, alpha }]));
}, system);

// Telecamera puntata sul centro della maniglia da rotta e inclinazione
// [°] date, alla distanza "range" [m]; attende qualche frame.
async function lookAtHandle(page: Page, headingDeg: number, pitchDeg: number, range: number): Promise<void> {
    await page.evaluate(([headingDeg, pitchDeg, range]) => {
        const { viewer, viewModel } = window.__coriolis;
        const view = new Cesium.HeadingPitchRange(
            Cesium.Math.toRadians(headingDeg), Cesium.Math.toRadians(pitchDeg), range
        );
        viewer.camera.lookAt(viewModel.frame.handles!.position.position, view);
        viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    }, [headingDeg, pitchDeg, range]);
    await page.waitForTimeout(300);
}

// Avvicina la telecamera alla maniglia, vista da Sud-Ovest e dall'alto:
// i tratti positivi dei tre cilindri sporgono dalla sfera.
async function zoomOnHandle(page: Page): Promise<void> {
    await lookAtHandle(page, 45, -35, 1.5e6);
}

// Posizione nella pagina del punto "point" ({ x, y, z }, ECEF).
async function pagePoint(page: Page, point: Vector3): Promise<PagePoint> {
    const box = await viewBox(page);
    const p = await page.evaluate(({ x, y, z }) => Cesium.SceneTransforms.worldToWindowCoordinates(
        window.__coriolis.viewer.scene, new Cesium.Cartesian3(x, y, z)
    ), point);
    return { x: box.x + p!.x, y: box.y + p!.y };
}

// Posizione nella pagina del punto a "radii" raggi della sfera dal
// centro della maniglia lungo il suo asse "axis" (0 = X, 1 = Y, 2 = Z).
async function handlePoint(page: Page, axis: number, radii: number): Promise<PagePoint> {
    const point = await page.evaluate(([axis, radii]) => {
        const { viewModel } = window.__coriolis;
        const { position, axes } = viewModel.frame.handles!.position;
        const offset = Cesium.Cartesian3.multiplyByScalar(
            axes[axis], radii * viewModel.selectedParticle!.radius, new Cesium.Cartesian3()
        );
        return Cesium.Cartesian3.add(position, offset, offset);
    }, [axis, radii]);
    return pagePoint(page, point);
}

test("maniglia: compare con il focus su un controllo della posizione e il clic sulla scena non lo toglie", async ({ page }) => {
    const errors = await openApp(page);
    expect((await handleState(page)).latitude.show).toBe(false);

    await page.getByLabel("Latitudine [°]").focus();
    expect(await handleState(page)).toEqual({
        longitude: { show: true, alpha: 0.2 },
        latitude: { show: true, alpha: 1 },
        altitude: { show: true, alpha: 0.2 }
    });

    // Clic nello spazio (angolo della vista): focus e maniglia restano.
    const box = await viewBox(page);
    await page.mouse.click(box.x + 20, box.y + 20);
    await expect(page.getByLabel("Latitudine [°]")).toBeFocused();
    expect((await handleState(page)).latitude.show).toBe(true);

    // Focus su un altro controllo: la maniglia scompare.
    await page.getByLabel("Modulo [km/h] relativa (ECEF)").focus();
    expect((await handleState(page)).latitude.show).toBe(false);
    await expectNoErrors(page, errors);
});

test("maniglia: il trascinamento del cilindro attivo cambia solo la latitudine e non muove la telecamera", async ({ page }) => {
    const errors = await openApp(page);
    const latitude = page.getByLabel("Latitudine [°]");
    await latitude.focus();
    await zoomOnHandle(page);
    const before = await page.evaluate(() => window.__coriolis.particle!.startPosition.coordinates);
    const camera = await cameraPose(page);

    await drag(page, await handlePoint(page, 1, 1.8), await handlePoint(page, 1, 3.5));

    const after = await page.evaluate(() => window.__coriolis.particle!.startPosition.coordinates);
    expect(after.latitudeDeg).toBeGreaterThan(before.latitudeDeg + 1);
    expect(after.longitudeDeg).toBe(before.longitudeDeg);
    expect(after.altitude).toBe(before.altitude);
    expect(parseFloat(await latitude.inputValue())).toBeCloseTo(after.latitudeDeg, 2);
    await expect(latitude).toBeFocused();
    expectSamePose(await cameraPose(page), camera);
    await expectNoErrors(page, errors);
});

test("maniglia: lontano dalla Terra il trascinamento in latitudine non si attenua", async ({ page }) => {
    const errors = await openApp(page);
    // Quota 500 km: vista da lontano, il meridiano del centro della
    // sfera passa fuori dal disco della Terra.
    const altitude = page.getByLabel("Quota [km]");
    await setField(altitude, 500);
    const latitude = page.getByLabel("Latitudine [°]");
    await latitude.focus();

    // Vista da Est, orizzontale: da vicino per afferrare il cilindro...
    await lookAtHandle(page, 270, 0, 2e6);
    const from = await handlePoint(page, 1, 1.8);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();

    // ...poi da lontano, durante il trascinamento.
    await lookAtHandle(page, 270, 0, 2e7);

    // Posizione nella pagina, e se è sul globo, del punto del meridiano
    // della maniglia (centro nel centro della Terra) a "deg" gradi verso
    // Nord dal centro della sfera.
    const box = await viewBox(page);
    const meridianPoint = (deg: number) => page.evaluate((deg) => {
        const { viewer, viewModel } = window.__coriolis;
        const { position, axes: [, north] } = viewModel.frame.handles!.position;
        const C3 = Cesium.Cartesian3;
        const radius = C3.magnitude(position);
        const u = C3.normalize(position, new C3());
        const v = C3.normalize(C3.subtract(north, C3.multiplyByScalar(u, C3.dot(north, u), new C3()), new C3()), new C3());
        const angle = Cesium.Math.toRadians(deg);
        const point = C3.add(
            C3.multiplyByScalar(u, radius * Math.cos(angle), new C3()),
            C3.multiplyByScalar(v, radius * Math.sin(angle), new C3()),
            new C3()
        );
        const p = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, point)!;
        const onGlobe = Cesium.defined(viewer.camera.pickEllipsoid(p, Cesium.Ellipsoid.WGS84));
        return { x: p.x, y: p.y, onGlobe: onGlobe };
    }, deg);
    // Il meridiano va calcolato con la maniglia ferma alla pressione.
    const near = await meridianPoint(-10);
    const far = await meridianPoint(-50);
    expect(near.onGlobe).toBe(false);
    expect(far.onGlobe).toBe(false);

    const latitudeDeg = () => page.evaluate(() => window.__coriolis.particle!.startPosition.latitudeDeg);
    await page.mouse.move(box.x + near.x, box.y + near.y, { steps: 10 });
    const latitudeNear = await latitudeDeg();
    await page.mouse.move(box.x + far.x, box.y + far.y, { steps: 20 });
    const latitudeFar = await latitudeDeg();
    await page.mouse.up();

    // Il mouse passa da un punto del meridiano a un altro 40° più a Sud:
    // la latitudine diminuisce di 40°.
    expect(latitudeNear).toBeLessThan(45);
    expect(Math.abs(latitudeFar - latitudeNear + 40)).toBeLessThan(0.1);
    await expectNoErrors(page, errors);
});

test("maniglia: il trascinamento in quota solleva la particella", async ({ page }) => {
    const errors = await openApp(page);
    await page.getByLabel("Quota [km]").focus();
    await zoomOnHandle(page);

    await drag(page, await handlePoint(page, 2, 1.8), await handlePoint(page, 2, 3.5));

    expect(await statusValue(page, "Quota")).toBeGreaterThan(100);
    expect(parseFloat(await page.getByLabel("Quota [km]").inputValue())).toBeGreaterThan(100);
    await expectNoErrors(page, errors);
});

test("maniglia: il clic su un cilindro non attivo ne attiva la modalità e sposta il focus", async ({ page }) => {
    const errors = await openApp(page);
    await page.getByLabel("Latitudine [°]").focus();
    await zoomOnHandle(page);

    const east = await handlePoint(page, 0, 1.8);
    await page.mouse.click(east.x, east.y);

    await expect(page.getByLabel("Longitudine [°]")).toBeFocused();
    const state = await handleState(page);
    expect(state.longitude.alpha).toBe(1);
    expect(state.latitude.alpha).toBe(0.2);
    await expectNoErrors(page, errors);
});

// HANDLE_CONTROL.md, Trascinamento.
test("maniglia: per trascinare una figura non attiva serve una nuova pressione", async ({ page }) => {
    const errors = await openApp(page);
    await page.getByLabel("Latitudine [°]").focus();
    await zoomOnHandle(page);
    const coordinates = () => page.evaluate(() => window.__coriolis.particle!.startPosition.coordinates);
    const before = await coordinates();
    const camera = await cameraPose(page);
    const [from, to] = [await handlePoint(page, 0, 1.8), await handlePoint(page, 0, 3.5)];

    await drag(page, from, to);
    await expect(page.getByLabel("Longitudine [°]")).toBeFocused();
    expect(await coordinates()).toEqual(before);
    expectSamePose(await cameraPose(page), camera);

    await drag(page, from, to);
    const after = await coordinates();
    expect(after.longitudeDeg).toBeGreaterThan(before.longitudeDeg + 1);
    expect(after.latitudeDeg).toBe(before.latitudeDeg);
    await expectNoErrors(page, errors);
});

// CARTESIAN_CONTROL.md, caso particolare dei poli.
test("maniglia: al polo la figura della longitudine è visibile e la pressione non ha effetto", async ({ page }) => {
    const errors = await openApp(page);
    const latitude = page.getByLabel("Latitudine [°]");
    await setField(latitude, 90);
    await latitude.focus();
    await zoomOnHandle(page);
    const state = {
        longitude: { show: true, alpha: 0.2 }, latitude: { show: true, alpha: 1 }, altitude: { show: true, alpha: 0.2 }
    };
    expect(await handleState(page)).toEqual(state);
    const camera = await cameraPose(page);

    await drag(page, await handlePoint(page, 0, 1.8), await handlePoint(page, 0, 3.5));
    expect(await handleState(page)).toEqual(state);
    await expect(latitude).toBeFocused();
    expectSamePose(await cameraPose(page), camera);
    expect(await page.evaluate(() => window.__coriolis.particle!.startPosition.coordinates))
        .toEqual({ latitudeDeg: 90, longitudeDeg: 7.1, altitude: 0 });
    await expectNoErrors(page, errors);
});

test("maniglia: dove la copre la propria sfera, il trascinamento muove la telecamera", async ({ page }) => {
    const errors = await openApp(page);
    await page.getByLabel("Latitudine [°]").focus();
    await zoomOnHandle(page);
    const camera = await cameraPose(page);
    const center = await handlePoint(page, 0, 0);
    await drag(page, center, { x: center.x + 60, y: center.y });
    expect(distance((await cameraPose(page)).position, camera.position)).toBeGreaterThan(1000);
    expect(await page.evaluate(() => window.__coriolis.particle!.startPosition.latitudeDeg)).toBe(45);
    await expect(page.getByLabel("Latitudine [°]")).toBeFocused();
    await expectNoErrors(page, errors);
});

test("in pausa posizione e velocità non si modificano e la maniglia non si vede", async ({ page }) => {
    const errors = await openApp(page);
    await page.getByLabel("Latitudine [°]").focus();
    await runFor(page, 500);

    for (const label of [
        "Latitudine [°]", "Longitudine [°]", "Quota [km]",
        "Modulo [km/h] relativa (ECEF)", "Azimuth [°] assoluta (ECI)", "Elevazione [°] relativa (ECEF)"
    ]) {
        await expect(page.getByLabel(label)).toBeDisabled();
    }
    // Il modello di Terra resta modificabile.
    await expect(page.getByLabel("Ellissoide")).toBeEnabled();
    expect((await handleState(page)).latitude.show).toBe(false);

    await stopButton(page).click();
    await expect(page.getByLabel("Latitudine [°]")).toBeEnabled();
    await expectNoErrors(page, errors);
});

test("ai poli la longitudine non si modifica", async ({ page }) => {
    await openApp(page);
    const latitude = page.getByLabel("Latitudine [°]");
    await setField(latitude, 90);
    await expect(page.getByLabel("Longitudine [°]")).toBeDisabled();
    await setField(latitude, 80);
    await expect(page.getByLabel("Longitudine [°]")).toBeEnabled();
});

// --------------------------------------------------
// Maniglie della velocità iniziale
// --------------------------------------------------

const velocityField = (page: Page, name: string, column: string) => page.getByLabel(`${name} ${column}`);
const RELATIVE = "relativa (ECEF)";
const ABSOLUTE = "assoluta (ECI)";

// Posizione nella pagina dell'estremità che avrebbe la velocità relativa
// con le coordinate correnti modificate da "changes".
async function velocityTip(page: Page, changes: Partial<VectorCoordinates> = {}): Promise<PagePoint> {
    const point = await page.evaluate((changes) => {
        const { viewModel, particle } = window.__coriolis;
        const { magnitude, azimuthDeg, elevationDeg } = { ...particle!.velocity.ecef.coordinates, ...changes };
        const az = Cesium.Math.toRadians(azimuthDeg);
        const el = Cesium.Math.toRadians(elevationDeg);
        const length = magnitude / 3.6 * 600; // Spazio percorso in 600 s
        const local = new Cesium.Cartesian3(
            length * Math.cos(el) * Math.sin(az), length * Math.cos(el) * Math.cos(az), length * Math.sin(el)
        );
        const offset = particle!.startFrames.ecef.toCartesian(local);
        return Cesium.Cartesian3.add(viewModel.frame.handles!.velocities.ecef.position, offset, offset);
    }, changes);
    return pagePoint(page, point);
}

// Assegna la velocità relativa e avvicina la telecamera alla maniglia,
// con il focus sul campo "name" della stessa colonna.
async function showVelocityHandle(
    page: Page, [magnitude, azimuth, elevation]: [number, number, number], name: string
): Promise<void> {
    await velocityField(page, "Modulo [km/h]", RELATIVE).fill(String(magnitude));
    await velocityField(page, "Azimuth [°]", RELATIVE).fill(String(azimuth));
    await velocityField(page, "Elevazione [°]", RELATIVE).fill(String(elevation));
    await velocityField(page, name, RELATIVE).focus();
    await lookAtHandle(page, 30, -50, 2.5e6);
}

// Coordinate correnti della velocità relativa.
const relativeVelocity = (page: Page) => page.evaluate(() => window.__coriolis.particle!.velocity.ecef.coordinates);

test("maniglie della velocità: compare solo quella della colonna che ha il focus", async ({ page }) => {
    const errors = await openApp(page);
    const shown = async () => [
        (await handleState(page, "ecef")).magnitude.show,
        (await handleState(page, "eci")).magnitude.show,
        (await handleState(page)).latitude.show
    ];

    // All'avvio la velocità relativa è nulla: la maniglia non ha estensione.
    await velocityField(page, "Modulo [km/h]", RELATIVE).focus();
    expect(await shown()).toEqual([false, false, false]);
    await velocityField(page, "Modulo [km/h]", RELATIVE).fill("2000");
    expect(await shown()).toEqual([true, false, false]);

    await velocityField(page, "Azimuth [°]", ABSOLUTE).focus();
    expect(await shown()).toEqual([false, true, false]);
    expect(await handleState(page, "eci")).toEqual({
        magnitude: { show: true, alpha: 0.2 },
        azimuth: { show: true, alpha: 1 },
        elevation: { show: true, alpha: 0.2 }
    });

    await page.getByLabel("Latitudine [°]").focus();
    expect(await shown()).toEqual([false, false, true]);
    await expectNoErrors(page, errors);
});

test("maniglie della velocità: solo la colonna relativa mostra le etichette", async ({ page }) => {
    await openApp(page);
    await expect(page.locator(".sim-grid > span")).toHaveText([
        "", "Relativa (ECEF)", "Assoluta (ECI)", "Modulo [km/h]", "Azimuth [°]", "Elevazione [°]"
    ]);
});

test("maniglie della velocità: il trascinamento porta l'estremità del vettore sotto il mouse", async ({ page }) => {
    const errors = await openApp(page);
    await showVelocityHandle(page, [2500, 60, 25], "Modulo [km/h]");
    const camera = await cameraPose(page);

    await drag(page, await velocityTip(page, { magnitude: 2400 }), await velocityTip(page, { magnitude: 3400 }));
    let velocity = await relativeVelocity(page);
    expect(Math.abs(velocity.magnitude - 3500)).toBeLessThan(30);
    expect([velocity.azimuthDeg, velocity.elevationDeg]).toEqual([60, 25]);

    await velocityField(page, "Azimuth [°]", RELATIVE).focus();
    await drag(page, await velocityTip(page, { azimuthDeg: 70 }), await velocityTip(page, { azimuthDeg: 100 }));
    velocity = await relativeVelocity(page);
    expect(Math.abs(velocity.azimuthDeg - 90)).toBeLessThan(1);
    expect(velocity.elevationDeg).toBe(25);

    await velocityField(page, "Elevazione [°]", RELATIVE).focus();
    await drag(page, await velocityTip(page, { elevationDeg: 35 }), await velocityTip(page, { elevationDeg: 55 }));
    velocity = await relativeVelocity(page);
    expect(Math.abs(velocity.elevationDeg - 45)).toBeLessThan(1);
    expect(parseFloat(await velocityField(page, "Elevazione [°]", RELATIVE).inputValue()))
        .toBeCloseTo(velocity.elevationDeg, 2);

    await expect(velocityField(page, "Elevazione [°]", RELATIVE)).toBeFocused();
    expectSamePose(await cameraPose(page), camera);
    await expectNoErrors(page, errors);
});

// USER_PANEL.md, Controllo della velocità relativa: il Punto di incrocio è un
// raggio prima della punta della freccia, larga 12 pixel (SCENE.md).
test("maniglie della velocità: il punto di incrocio è un raggio prima della punta della freccia", async ({ page }) => {
    const errors = await openApp(page);
    await showVelocityHandle(page, [2500, 60, 25], "Modulo [km/h]");
    const { gap, along, radius, width } = await page.evaluate(() => {
        const { viewer, viewModel, sceneObjects } = window.__coriolis;
        const C3 = Cesium.Cartesian3;
        const { polyline } = sceneObjects.arrows!.ecef;
        const [tail, tip] = polyline!.positions!.getValue(viewer.clock.currentTime) as Cartesian3[];
        const direction = C3.normalize(C3.subtract(tip, tail, new C3()), new C3());
        const cross = C3.add(
            viewModel.frame.handles!.velocities.ecef.position,
            C3.multiplyByScalar(direction, 2500 / 3.6 * 600, new C3()), new C3()
        );
        const offset = C3.subtract(tip, cross, new C3());
        return {
            gap: C3.magnitude(offset), along: C3.dot(offset, direction),
            radius: viewModel.selectedParticle!.radius, width: polyline!.width!.getValue(viewer.clock.currentTime)
        };
    });
    expect(gap).toBeCloseTo(radius, 2);
    expect(along).toBeCloseTo(radius, 2);
    expect(width).toBe(12);
    await expectNoErrors(page, errors);
});

test("maniglie della velocità: l'azimuth si trascina anche dal lato opposto del toro", async ({ page }) => {
    const errors = await openApp(page);
    await showVelocityHandle(page, [2500, 60, 25], "Azimuth [°]");
    await drag(page, await velocityTip(page, { azimuthDeg: 230 }), await velocityTip(page, { azimuthDeg: 260 }));
    expect(Math.abs((await relativeVelocity(page)).azimuthDeg - 90)).toBeLessThan(1);
    await expectNoErrors(page, errors);
});

test("maniglie della velocità: il clic su una figura non attiva sposta il focus nella stessa colonna", async ({ page }) => {
    const errors = await openApp(page);
    await showVelocityHandle(page, [2500, 60, 25], "Modulo [km/h]");
    const torus = await velocityTip(page, { azimuthDeg: 100 });
    await page.mouse.click(torus.x, torus.y);
    await expect(velocityField(page, "Azimuth [°]", RELATIVE)).toBeFocused();
    expect((await handleState(page, "ecef")).azimuth.alpha).toBe(1);
    await expectNoErrors(page, errors);
});

test("maniglie della velocità: con vettore verticale il trascinamento dell'azimuth lascia fermo il valore", async ({ page }) => {
    const errors = await openApp(page);
    await showVelocityHandle(page, [2500, 60, 90], "Azimuth [°]");
    const tip = await velocityTip(page);
    await drag(page, tip, { x: tip.x + 80, y: tip.y });
    expect((await relativeVelocity(page)).azimuthDeg).toBe(60);
    await expectNoErrors(page, errors);
});

// --------------------------------------------------
// Particelle
// --------------------------------------------------

// Posizione nella pagina del centro della sfera della particella "id".
async function spherePoint(page: Page, id: number): Promise<PagePoint> {
    const point = await page.evaluate((id) => {
        const { x, y, z } = window.__coriolis.viewModel.frame.particles[id].sphereCenterEcef;
        return { x, y, z };
    }, id);
    return pagePoint(page, point);
}

// Clic al centro della sfera della particella "id".
async function clickSphere(page: Page, id: number): Promise<void> {
    const { x, y } = await spherePoint(page, id);
    await page.mouse.click(x, y);
}

const selectedName = (page: Page) => particleList(page).evaluate((list: HTMLSelectElement) => list.selectedOptions[0]?.textContent);

test("all'avvio non ci sono particelle e i comandi che le riguardano non sono attivi", async ({ page }) => {
    const errors = await openApp(page, { particles: 0 });
    await expect(particleList(page).locator("option")).toHaveCount(0);
    await expect(addButton(page)).toBeEnabled();
    for (const control of [
        removeButton(page), playButton(page), pickButton(page),
        page.getByLabel("Latitudine [°]"), page.getByLabel("Modulo [km/h] assoluta (ECI)"),
        page.getByTitle("Velocità ECI")
    ]) {
        await expect(control).toBeDisabled();
    }
    // I campi dei controlli con maniglia sono vuoti, le caselle di
    // visibilità non selezionate; nessuno è attivo.
    const fields = page.locator("#simPanel input[type=number]");
    await expect(fields).toHaveCount(9);
    const boxes = page.locator("#simPanel input[type=checkbox]");
    await expect(boxes).toHaveCount(7);
    for (const field of await fields.all()) {
        await expect(field).toHaveValue("");
        await expect(field).toBeDisabled();
    }
    for (const box of await boxes.all()) {
        await expect(box).not.toBeChecked();
        await expect(box).toBeDisabled();
    }
    const status = await page.locator(".sim-status").textContent();
    expect(status!.split("\n").map((line) => line.split(/:\s+/)[1])).toEqual(["-", "0.0 s", "-", "-", "-", "-"]);
    await page.getByLabel("Ellissoide").check();

    // L'inquadratura iniziale è già quella della prima particella.
    const camera = await cameraPose(page);
    await page.getByLabel("Sfera", { exact: true }).check();
    await addButton(page).click();
    await page.waitForTimeout(200);
    expectSamePose(await cameraPose(page), camera);
    await expectEarthFramedOnStartPosition(page);
    await expectNoErrors(page, errors);
});

test("aggiunta e rimozione delle particelle dall'elenco e dalla scena", async ({ page }) => {
    const errors = await openApp(page, { particles: 0 });
    const counts = () => page.evaluate(() => {
        const { viewer } = window.__coriolis;
        return [viewer.entities.values.length, viewer.scene.primitives.length];
    });
    const before = await counts();
    for (let i = 0; i < 7; i++) {
        await addButton(page).click();
    }
    await expect(particleList(page).locator("option")).toHaveText(
        [1, 2, 3, 4, 5, 6, 7].map((n) => `Particella ${n}`)
    );
    expect(await selectedName(page)).toBe("Particella 7");
    // L'elenco mostra cinque righe e scorre fino alla selezionata.
    const { scrollTop, rows } = await particleList(page).evaluate((list: HTMLSelectElement) => ({
        scrollTop: list.scrollTop, rows: list.clientHeight / list.options[0].offsetHeight
    }));
    expect(scrollTop).toBeGreaterThan(0);
    expect(Math.round(rows)).toBe(5);

    await particleList(page).selectOption("Particella 3");
    await removeButton(page).click();
    expect(await selectedName(page)).toBe("Particella 4");
    for (let i = 0; i < 6; i++) {
        await removeButton(page).click();
    }
    await expect(removeButton(page)).toBeDisabled();
    await page.waitForTimeout(200);
    expect(await counts()).toEqual(before);

    await addButton(page).click();
    expect(await selectedName(page)).toBe("Particella 8");
    await expectNoErrors(page, errors);
});

test("la selezione dall'elenco cambia i valori del pannello e l'aspetto delle sfere", async ({ page }) => {
    const errors = await openApp(page, { particles: 2 });
    const alpha = () => page.evaluate(() =>
        window.__coriolis.sceneObjects.sphere!.ellipsoid!.material.getValue().color.alpha);
    await setField(page.getByLabel("Quota [km]"), 300);
    await page.getByTitle("Terne ECEF").uncheck();
    expect(await alpha()).toBeCloseTo(0.85, 6);
    const second = await page.evaluateHandle(() => window.__coriolis.sceneObjects.sphere);

    await particleList(page).focus();
    await page.keyboard.press("ArrowUp");
    expect(await selectedName(page)).toBe("Particella 1");
    await expect(page.getByLabel("Longitudine [°]")).toHaveValue("7.1");
    await expect(page.getByLabel("Quota [km]")).toHaveValue("0");
    await expect(page.getByTitle("Terne ECEF")).toBeChecked();
    expect(await statusValue(page, "Quota")).toBe(0);
    expect(await alpha()).toBeCloseTo(0.85, 6);
    expect(await second.evaluate((sphere) => sphere!.ellipsoid!.material.getValue().color.alpha)).toBeCloseTo(0.4, 6);
    await expectNoErrors(page, errors);
});

test("un clic sulla sfera seleziona la particella, altrove non cambia la selezione", async ({ page }) => {
    const errors = await openApp(page, { particles: 3 });
    await clickSphere(page, 1);
    expect(await selectedName(page)).toBe("Particella 1");

    const box = await viewBox(page);
    await page.mouse.click(box.x + 20, box.y + 20);
    const center = await viewCenter(page);
    await page.mouse.click(center.x, center.y + 150);
    expect(await selectedName(page)).toBe("Particella 1");

    // Il trascinamento da una sfera muove la telecamera e non seleziona.
    const camera = await cameraPose(page);
    const sphere = await spherePoint(page, 3);
    await drag(page, sphere, { x: sphere.x + 60, y: sphere.y });
    await page.waitForTimeout(2500); // inerzia
    expect(distance((await cameraPose(page)).position, camera.position)).toBeGreaterThan(1000);
    expect(await selectedName(page)).toBe("Particella 1");

    // Il doppio clic non aggancia la telecamera alla sfera.
    const other = await spherePoint(page, 2);
    const before = await cameraPose(page);
    await page.mouse.dblclick(other.x, other.y);
    await page.waitForTimeout(300);
    expect(await selectedName(page)).toBe("Particella 2");
    expectSamePose(await cameraPose(page), before);
    await expectNoErrors(page, errors);
});

// LIST_CONTROL.md, Selezione nella scena.
test("il clic ammette uno spostamento di meno di 5 pixel tra pressione e rilascio", async ({ page }) => {
    await openApp(page, { particles: 2 });
    for (const [dx, dy, name] of [
        [8, 0, "Particella 2"], [5, 0, "Particella 2"], [3, 4, "Particella 2"], [4, 2, "Particella 1"],
        [4, 0, "Particella 1"]
    ] as const) {
        await particleList(page).selectOption("Particella 2");
        // Coordinate intere, perché lo spostamento sia esatto.
        const sphere = await spherePoint(page, 1);
        const start = { x: Math.round(sphere.x) - 2, y: Math.round(sphere.y) };
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(start.x + dx, start.y + dy);
        await page.waitForTimeout(150);
        await page.mouse.up();
        expect(await selectedName(page), `spostamento (${dx}, ${dy}) pixel`).toBe(name);
    }
});

// LIST_CONTROL.md, Precedenza del clic; HANDLE_CONTROL.md, Trascinamento.
test("dove la sfera di un'altra particella copre la maniglia, il clic seleziona la particella", async ({ page }) => {
    const errors = await openApp(page, { particles: 2 });
    await page.getByLabel("Latitudine [°]").focus();
    // La sfera della seconda particella va a circa 2 raggi a Est della
    // prima, di cui copre il cilindro della longitudine.
    await setField(page.getByLabel("Longitudine [°]"), 10.3);
    await particleList(page).selectOption("Particella 1");
    await page.getByLabel("Latitudine [°]").focus();
    await lookAtHandle(page, 0, -60, 1.5e6);
    const covered = await handlePoint(page, 0, 1.8);
    await page.mouse.click(covered.x, covered.y);
    expect(await selectedName(page)).toBe("Particella 2");
    await expect(page.getByLabel("Latitudine [°]")).toBeFocused();
    await expectNoErrors(page, errors);
});

// SCENE.md: dimensioni di terne, traiettorie e asse di rotazione.
test("terne, traiettorie e asse di rotazione hanno le dimensioni previste", async ({ page }) => {
    const errors = await openApp(page);
    // Vista orizzontale verso Nord: l'asse Est è parallelo allo schermo.
    for (const range of [2e6, 1e7]) {
        await lookAtHandle(page, 0, 0, range);
        const [origin, east] = await page.evaluate(() => {
            const { viewer, sceneObjects } = window.__coriolis;
            const [origin, east] = sceneObjects.frames!.ecef[0].positions.map((position) =>
                Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, position)!);
            return [{ x: origin.x, y: origin.y }, { x: east.x, y: east.y }];
        });
        expect(Math.abs(Math.hypot(east.x - origin.x, east.y - origin.y) - 70)).toBeLessThan(0.5);
    }
    // Le traiettorie sono disegnate da quando hanno almeno due punti.
    await runFor(page, 300);
    const widths = await page.evaluate(() => {
        const { viewer, sceneObjects } = window.__coriolis;
        const frames = [...sceneObjects.frames!.eci, ...sceneObjects.frames!.ecef];
        // Polilinee della scena che non sono assi delle terne: le traiettorie.
        const tracks: number[] = [];
        for (let i = 0; i < viewer.scene.primitives.length; i++) {
            const primitive = viewer.scene.primitives.get(i);
            for (let j = 0; primitive instanceof Cesium.PolylineCollection && j < primitive.length; j++) {
                const line = primitive.get(j);
                if (!frames.includes(line)) {
                    tracks.push(line.width);
                }
            }
        }
        const arrows = [sceneObjects.arrows!.eci, sceneObjects.arrows!.ecef, sceneObjects.coriolisArrow];
        const axes = viewer.entities.values.filter((entity) => entity.polyline && !arrows.includes(entity));
        return {
            frames: frames.map(({ width }) => width),
            tracks,
            axes: axes.map(({ polyline }) => polyline!.width!.getValue(viewer.clock.currentTime))
        };
    });
    expect(widths.frames).toEqual([3, 3, 3, 3, 3, 3]);
    expect(widths.tracks).toEqual([1, 1]);
    expect(widths.axes).toEqual([1.5, 1.5]);
    await expectNoErrors(page, errors);
});

test("una sfera nascosta dalla Terra non si seleziona", async ({ page }) => {
    const errors = await openApp(page, { particles: 2 });
    // La prima particella va dalla parte opposta della Terra.
    await particleList(page).selectOption("Particella 1");
    await setField(page.getByLabel("Latitudine [°]"), -35);
    await setField(page.getByLabel("Longitudine [°]"), 180);
    await particleList(page).selectOption("Particella 2");
    await clickSphere(page, 1);
    expect(await selectedName(page)).toBe("Particella 2");
    await expectNoErrors(page, errors);
});

test("la scelta del punto sul globo ha la precedenza sulla selezione", async ({ page }) => {
    const errors = await openApp(page, { particles: 2 });
    // Senza rete il globo non ha superficie da colpire: si usa l'ellissoide.
    await page.evaluate(() => {
        const { globe } = window.__coriolis.viewer.scene;
        globe.pick = (ray) => {
            const hit = Cesium.IntersectionTests.rayEllipsoid(ray, Cesium.Ellipsoid.WGS84);
            return hit && Cesium.Ray.getPoint(ray, hit.start);
        };
    });
    const target = await spherePoint(page, 1);
    await pickButton(page).click();
    await page.mouse.click(target.x, target.y);
    await expect(pickButton(page)).toHaveText("Posizione iniziale");
    expect(await selectedName(page)).toBe("Particella 2");
    // La seconda particella è ora vicino alla prima.
    expect(Math.abs(parseFloat(await page.getByLabel("Longitudine [°]").inputValue()) - 7.1)).toBeLessThan(3);
    await expectNoErrors(page, errors);
});

// USER_PANEL.md, Scelta del punto sul globo.
test("la scelta del punto continua se cambia la selezione e si annulla senza particelle", async ({ page }) => {
    const errors = await openApp(page, { particles: 2 });
    const cursor = () => page.evaluate(() => window.__coriolis.viewer.canvas.style.cursor);
    await pickButton(page).click();
    await particleList(page).selectOption("Particella 1");
    await expect(pickButton(page)).toHaveText("Annulla");
    expect(await cursor()).toBe("crosshair");
    await removeButton(page).click();
    await expect(pickButton(page)).toHaveText("Annulla");
    await removeButton(page).click();
    await expect(pickButton(page)).toHaveText("Posizione iniziale");
    await expect(pickButton(page)).toBeDisabled();
    expect(await cursor()).toBe("");
    await expectNoErrors(page, errors);
});

test("con il focus su un campo, il clic su un'altra sfera porta lì la maniglia", async ({ page }) => {
    const errors = await openApp(page, { particles: 2 });
    const altitude = page.getByLabel("Quota [km]");
    await altitude.fill("50");
    await clickSphere(page, 1);
    expect(await selectedName(page)).toBe("Particella 1");
    await expect(altitude).toBeFocused();
    await expect(altitude).toHaveValue("0");
    expect((await handleState(page)).altitude).toEqual({ show: true, alpha: 1 });

    // I valori modificati riguardano solo la particella selezionata.
    await altitude.fill("80");
    await altitude.blur();
    const altitudes = await page.evaluate(() =>
        window.__coriolis.simulation.particles.items.map((particle) => particle.startPosition.altitude));
    expect(altitudes).toEqual([80000, 50000]);
    await expectNoErrors(page, errors);
});

test("durante la simulazione si seleziona con l'elenco e con il clic, ma non si aggiunge né si toglie", async ({ page }) => {
    const errors = await openApp(page, { particles: 2 });
    await setField(page.getByLabel("Quota [km]"), 225);
    await playButton(page).click();
    await expect(addButton(page)).toBeDisabled();
    await expect(removeButton(page)).toBeDisabled();
    await particleList(page).selectOption("Particella 1");
    await expect.poll(() => statusValue(page, "Tempo")).toBeGreaterThan(300);
    expect(Math.abs(await statusValue(page, "Quota"))).toBeLessThan(1);
    await particleList(page).selectOption("Particella 2");

    await playButton(page).click();
    await clickSphere(page, 1);
    expect(await selectedName(page)).toBe("Particella 1");
    await expect(addButton(page)).toBeDisabled();

    await stopButton(page).click();
    await expect(particleList(page).locator("option")).toHaveCount(2);
    await expect(addButton(page)).toBeEnabled();
    await expectNoErrors(page, errors);
});

// --------------------------------------------------
// Apertura e salvataggio delle particelle
// --------------------------------------------------

const openFileButton = (page: Page) => page.getByRole("button", { name: "Apri..." });
const saveFileButton = (page: Page) => page.getByRole("button", { name: "Salva..." });

// Apre un file con il contenuto "text" dalla finestra di scelta del file.
async function openFile(page: Page, text: string): Promise<void> {
    const chooser = page.waitForEvent("filechooser");
    await openFileButton(page).click();
    await (await chooser).setFiles({
        name: "particelle.json", mimeType: "application/json", buffer: Buffer.from(text)
    });
}

// Finestra "Salva con nome" del sistema operativo: assente (outcome
// "missing"), non permessa ("denied"), annullata ("cancelled") o conclusa
// ("saved", con il testo in window.__saved).
async function stubSavePicker(page: Page, outcome: "missing" | "denied" | "cancelled" | "saved"): Promise<void> {
    await page.evaluate((outcome) => {
        window.__saved = undefined;
        window.showSaveFilePicker = outcome === "missing" ? undefined : async ({ suggestedName }) => {
            if (outcome !== "saved") {
                throw new DOMException("", outcome === "denied" ? "SecurityError" : "AbortError");
            }
            // Solo ciò che l'applicazione usa del file scelto.
            return {
                createWritable: async () => ({
                    write: async (blob: Blob) => {
                        window.__saved = { name: suggestedName!, text: await blob.text() };
                    },
                    close: async () => {}
                })
            } as unknown as FileSystemFileHandle;
        };
    }, outcome);
}

test("Salva con la finestra del sistema operativo e Apri ritrovano le particelle", async ({ page }) => {
    const errors = await openApp(page, { particles: 0 });
    await expect(openFileButton(page)).toBeEnabled();
    await expect(saveFileButton(page)).toBeDisabled();
    await addButton(page).click();
    await addButton(page).click();
    await setField(page.getByLabel("Quota [km]"), 300);
    await page.getByTitle("Terne ECEF").uncheck();

    await stubSavePicker(page, "cancelled");
    await saveFileButton(page).click();
    await page.waitForTimeout(200);
    await expect(page.locator("dialog")).toHaveCount(0);
    await expect(page.locator(".sim-error")).toBeHidden();

    await stubSavePicker(page, "saved");
    await saveFileButton(page).click();
    await page.waitForFunction(() => window.__saved);
    const { name, text } = await page.evaluate(() => window.__saved!);
    expect(name).toBe("particelle.json");

    // I numeri sono gli stessi delle particelle sostituite: la scena deve
    // comunque mostrare quelle nuove.
    await setField(page.getByLabel("Quota [km]"), 900);
    const counts = () => page.evaluate(() => {
        const { viewer } = window.__coriolis;
        return [viewer.entities.values.length, viewer.scene.primitives.length];
    });
    const before = await counts();
    await openFile(page, text);
    await expect(page.getByLabel("Quota [km]")).toHaveValue("300");
    await expect(page.getByTitle("Terne ECEF")).not.toBeChecked();
    expect(await selectedName(page)).toBe("Particella 2");
    await page.waitForTimeout(200);
    expect(await counts()).toEqual(before);
    await clickSphere(page, 1);
    expect(await selectedName(page)).toBe("Particella 1");

    await runFor(page, 500);
    await expect(openFileButton(page)).toBeDisabled();
    await expect(saveFileButton(page)).toBeEnabled();
    await expectNoErrors(page, errors);
});

test("Salva senza la finestra del sistema operativo: il nome è chiesto dalla pagina", async ({ page }) => {
    const errors = await openApp(page);
    const dialog = page.locator("dialog");
    const nameField = page.getByLabel("Nome del file");
    for (const outcome of ["missing", "denied"] as const) {
        await stubSavePicker(page, outcome);

        // Annullando non viene scaricato nulla.
        let downloads = 0;
        const count = () => downloads++;
        page.on("download", count);
        for (const cancel of [
            () => page.getByRole("button", { name: "Annulla" }).click(), () => page.keyboard.press("Escape")
        ]) {
            await saveFileButton(page).click();
            await expect(nameField).toHaveValue("particelle.json");
            await cancel();
            await expect(dialog).toHaveCount(0);
        }
        await page.waitForTimeout(200);
        expect(downloads).toBe(0);
        page.off("download", count);

        // Il nome proposto è selezionato senza l'estensione.
        await saveFileButton(page).click();
        await page.keyboard.type("prova");
        await expect(nameField).toHaveValue("prova.json");
        await nameField.fill("caduta libera");
        const download = page.waitForEvent("download");
        await page.keyboard.press("Enter");
        expect((await download).suggestedFilename()).toBe("caduta libera.json");
        await expect(dialog).toHaveCount(0);
    }
    await expectNoErrors(page, errors);
});

// LIST_CONTROL.md, Finestra di salvataggio.
test("Salva con il nome vuoto usa il nome proposto", async ({ page }) => {
    const errors = await openApp(page);
    await stubSavePicker(page, "missing");
    for (const name of ["", "   "]) {
        await saveFileButton(page).click();
        await page.getByLabel("Nome del file").fill(name);
        const download = page.waitForEvent("download");
        await page.keyboard.press("Enter");
        expect((await download).suggestedFilename()).toBe("particelle.json");
        await expect(page.locator("dialog")).toHaveCount(0);
    }
    await expectNoErrors(page, errors);
});

test("Apri un file non valido: mostra il motivo e la scena non cambia", async ({ page }) => {
    const errors = await openApp(page);
    await openFile(page, "{ non valido");
    await expect(page.locator(".sim-error")).toContainText("File non valido");
    await expect(particleList(page).locator("option")).toHaveText(["Particella 1"]);
    await expectNoErrors(page, errors);
});

// ============================================================
// Test end-to-end dell'interfaccia (Playwright).
//
// Ogni test apre la pagina locale, che esegue lo stesso
// dist/sandcastle.js da incollare in Sandcastle.
// ============================================================

import { test, expect } from "@playwright/test";

// --------------------------------------------------
// Strumenti
// --------------------------------------------------

// Apre la pagina, blocca le richieste esterne (mappe di Cesium ion:
// i test non devono dipendere dalla rete) e registra gli errori:
// - eccezioni non gestite (es. nei gestori dei pulsanti);
// - errori di rendering: Cesium li intercetta, mostra "An error
//   occurred while rendering" e li scrive in console.error.
async function openApp(page) {
    const errors = [];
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
    await page.goto("/");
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
    return errors;
}

// Verifica che non ci siano stati errori: eccezioni, messaggi di
// errore di rendering e errori segnalati da scene.renderError.
async function expectNoErrors(page, errors) {
    const renderErrors = await page.evaluate(() => window.__renderErrors);
    expect([...errors, ...renderErrors]).toEqual([]);
}

const playButton = (page) => page.getByRole("button", { name: /^(Avvia|Pausa)$/ });
const stopButton = (page) => page.getByRole("button", { name: "Stop (reset)" });
const pickButton = (page) => page.locator("#simPanel .sim-text-button");

// Valore numerico di una riga della sezione Stato (es. "Tempo").
async function statusValue(page, label) {
    const text = await page.locator(".sim-status").textContent();
    const line = text.split("\n").find((l) => l.startsWith(label + ":"));
    return parseFloat(line.slice(label.length + 1).trim());
}

async function runFor(page, milliseconds) {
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

// Estensione della Terra sullo schermo: proietta molti punti del bordo
// del disco visto dalla telecamera e verifica che il diametro sia la
// frazione attesa della larghezza ("width") o dell'altezza ("height")
// della vista. Se la frazione è al massimo 1, il disco deve stare
// tutto dentro la vista lungo quel lato.
async function expectEarthExtentFraction(page, side, fraction) {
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

// Verifica l'inquadratura iniziale: la telecamera guarda la particella da
// azimuth 150° (sud-sud-est) ed elevazione 45° nella terna locale del punto
// di partenza, con Up complanare a normale e direzione di vista (e
// rivolto verso l'alto), alla distanza in cui la Terra occupa il 95% della larghezza.
async function expectEarthFramedOnStartPosition(page) {
    const framing = await page.evaluate(() => {
        const { viewer, particle } = window.__coriolis;
        const camera = viewer.camera;
        const C3 = Cesium.Cartesian3;

        // Terna Est-Nord-Su con Su lungo la normale locale del modello
        // di Terra nella posizione di partenza.
        const normal = particle.initial.normal;
        const east = C3.normalize(C3.cross(C3.UNIT_Z, normal, new C3()), new C3());
        const north = C3.cross(normal, east, new C3());

        // Direzione centro della sfera -> telecamera, nella terna Est-Nord-Su.
        const offset = C3.subtract(camera.positionWC, particle.state.sphereCenter, new C3());
        const local = new C3(C3.dot(offset, east), C3.dot(offset, north), C3.dot(offset, normal));
        C3.normalize(local, local);

        const toParticle = C3.normalize(C3.negate(offset, new C3()), new C3());
        return {
            azimuth: Cesium.Math.toDegrees(Math.atan2(local.x, local.y)),
            elevation: Cesium.Math.toDegrees(Math.asin(local.z)),
            lookAtParticle: C3.dot(toParticle, camera.directionWC),
            // Prodotto misto: 0 se Up, normale e direzione sono complanari.
            coplanarity: C3.dot(camera.upWC, C3.cross(normal, camera.directionWC, new C3())),
            upAlongNormal: C3.dot(camera.upWC, normal)
        };
    });
    expect(framing.azimuth).toBeCloseTo(150, 3);
    expect(framing.elevation).toBeCloseTo(45, 3);
    expect(framing.lookAtParticle).toBeCloseTo(1, 6);
    expect(Math.abs(framing.coplanarity)).toBeLessThan(1e-6);
    expect(framing.upAlongNormal).toBeGreaterThan(0);
    await expectEarthExtentFraction(page, "width", 0.95);
    return framing;
}

test("all'avvio la particella è a quota 0 e la Terra occupa il 95% della larghezza", async ({ page }) => {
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
            const s = window.__coriolis.particle.startPosition;
            return [s.latitudeDeg, s.longitudeDeg];
        })).toEqual([41.9, 12.5]);
        await expect(page.getByLabel("Latitudine [°]")).toHaveValue("41.9");
        await expect(page.getByLabel("Longitudine [°]")).toHaveValue("12.5");
        expect(await statusValue(page, "Quota")).toBe(0);

        // L'inquadratura è ricalcolata sulla nuova posizione di partenza.
        await expectEarthFramedOnStartPosition(page);
        await expectNoErrors(page, errors);
    });
});

test("play/pausa: durante la simulazione i controlli sono disattivati", async ({ page }) => {
    const errors = await openApp(page);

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
    await altitude.fill("225");
    await altitude.press("Enter");
    await expect.poll(() => statusValue(page, "Quota")).toBe(225);
    const altitude0 = await statusValue(page, "Quota");
    await playButton(page).click();
    await expect.poll(() => statusValue(page, "Quota")).toBeLessThan(altitude0 - 10);
    await playButton(page).click();
    expect(await statusValue(page, "Velocità ECEF")).toBeGreaterThan(0);
    await expectNoErrors(page, errors);
});

test("Punto iniziale: richiede lo stop se il tempo è avanzato", async ({ page }) => {
    await openApp(page);
    await runFor(page, 500);

    await pickButton(page).click();
    await expect(page.locator(".sim-error")).toBeVisible();
    await expect(page.locator(".sim-error")).toContainText("Reset");
    await expect(pickButton(page)).toHaveText("Punto iniziale");

    await stopButton(page).click();
    await pickButton(page).click();
    await expect(pickButton(page)).toHaveText("Annulla");
    await pickButton(page).click();
    await expect(pickButton(page)).toHaveText("Punto iniziale");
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

    const longitudeDeg = await page.evaluate(() => window.__coriolis.particle.startPosition.longitudeDeg);
    expect(longitudeDeg).toBe(1);
});

test("la latitudine è limitata a ±90°", async ({ page }) => {
    await openApp(page);
    const latitude = page.getByLabel("Latitudine [°]");
    await latitude.fill("120");
    await latitude.press("Enter");
    await expect(latitude).toHaveValue("90");
});

test("velocità relativa e assoluta restano coerenti", async ({ page }) => {
    await openApp(page);

    await page.getByLabel("Modulo [km/h] relativa (ECEF)").fill("1000");
    await page.getByLabel("Azimuth [°] relativa (ECEF)").fill("45");
    await page.getByLabel("Elevazione [°] relativa (ECEF)").fill("30");
    await page.getByLabel("Elevazione [°] relativa (ECEF)").press("Enter");

    // Velocità relativa calcolata dallo stato fisico (v - ω × r).
    const relativeKmh = await page.evaluate(() => {
        const { particle } = window.__coriolis;
        const OMEGA = 7.292115e-5;
        const p = particle.state.position;
        const v = particle.state.velocity;
        return Math.hypot(v.x + OMEGA * p.y, v.y - OMEGA * p.x, v.z) * 3.6;
    });
    expect(relativeKmh).toBeCloseTo(1000, 6);
    expect(await statusValue(page, "Velocità ECEF")).toBe(1000);

    // La terna assoluta è stata ricalcolata e corrisponde allo stato.
    const absoluteField = parseFloat(
        await page.getByLabel("Modulo [km/h] assoluta (ECI)").inputValue()
    );
    const absoluteKmh = await page.evaluate(() => {
        const v = window.__coriolis.particle.state.velocity;
        return Math.hypot(v.x, v.y, v.z) * 3.6;
    });
    expect(absoluteField).toBeCloseTo(absoluteKmh, 2);
    expect(absoluteField).not.toBeCloseTo(1000, 0);
});

test("le caselle di Visualizzazione nascondono e mostrano gli oggetti", async ({ page }) => {
    const errors = await openApp(page);

    const isShown = () => page.evaluate(() => {
        const s = window.__coriolis;
        return {
            arrowEci: s.arrows.eci.show,
            arrowEcef: s.arrows.ecef.show,
            frameEci: s.frames.eci.every((p) => p.show),
            frameEcef: s.frames.ecef.every((p) => p.show),
            coriolis: s.coriolisArrow.show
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
    const canvas = page.locator("#cesiumContainer canvas").first();
    const box = await canvas.boundingBox();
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
    const C3 = (p) => [p.x, p.y, p.z];
    const offset = Math.hypot(...C3(after.picked).map((v, i) => v - C3(before.picked)[i]));
    expect(offset).toBeLessThan(1000);

    // Indietro: la telecamera si allontana.
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(100);
    expect((await state()).distance).toBeGreaterThan(after.distance);
    await expectNoErrors(page, errors);
});

// Difetto di Cesium: lo zoom con il mouse esattamente al centro della
// vista può chiedere una rotazione attorno a un asse nullo, che lancia
// un'eccezione e ferma il rendering. La telecamera deve ignorarla.
test("una rotazione della telecamera attorno a un asse nullo non ferma il rendering", async ({ page }) => {
    const errors = await openApp(page);
    const frameNumber = () => page.evaluate(() => window.__coriolis.viewer.scene.frameState.frameNumber);
    await page.evaluate(() => window.__coriolis.viewer.camera.rotate(new Cesium.Cartesian3(0, 0, 0), 0.1));
    const before = await frameNumber();
    await expect.poll(frameNumber).toBeGreaterThan(before + 5);
    expect(await page.evaluate(() => window.__coriolis.viewer.useDefaultRenderLoop)).toBe(true);
    await expectNoErrors(page, errors);
});

test("i comandi della telecamera corrispondono al pannello di aiuto", async ({ page }) => {
    const errors = await openApp(page);
    const canvas = page.locator("#cesiumContainer canvas").first();
    const box = await canvas.boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    const pose = () => page.evaluate(() => {
        const camera = window.__coriolis.viewer.camera;
        return {
            distance: Cesium.Cartesian3.magnitude(camera.positionWC),
            pitch: camera.pitch
        };
    });

    async function drag(button, modifier) {
        if (modifier) {
            await page.keyboard.down(modifier);
        }
        await page.mouse.move(cx, cy);
        await page.mouse.down({ button: button });
        await page.mouse.move(cx, cy + 120, { steps: 10 });
        await page.mouse.up({ button: button });
        if (modifier) {
            await page.keyboard.up(modifier);
        }
        await page.waitForTimeout(500); // inerzia
    }

    // Trascinamento con il tasto destro: zoom (cambia la distanza).
    const before = await pose();
    await drag("right");
    const afterZoom = await pose();
    expect(Math.abs(afterZoom.distance - before.distance)).toBeGreaterThan(1000);

    // Ctrl + trascinamento con il tasto sinistro: tilt (cambia il pitch).
    await drag("left", "Control");
    const afterTilt = await pose();
    expect(Math.abs(afterTilt.pitch - afterZoom.pitch)).toBeGreaterThan(0.01);

    await expectNoErrors(page, errors);
});

// Posa attuale della telecamera (in ECEF) e tempo simulato.
function cameraPose(page) {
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

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// Ruota un vettore ECEF attorno all'asse Z come fa la Terra in "dt"
// secondi, visto da ECEF: un punto fermo in ECI, in ECEF ruota di -ω·dt.
function rotateEcef(v, dt) {
    const angle = -7.292115e-5 * dt;
    return {
        x: Math.cos(angle) * v.x - Math.sin(angle) * v.y,
        y: Math.sin(angle) * v.x + Math.cos(angle) * v.y,
        z: v.z
    };
}

// Stessa posa, a meno di errori numerici.
function expectSamePose(a, b) {
    expect(distance(a.position, b.position)).toBeLessThan(1);
    expect(distance(a.direction, b.direction)).toBeLessThan(1e-9);
    expect(distance(a.up, b.up)).toBeLessThan(1e-9);
}

// Pan con Shift + trascinamento destro da "from" a "to" (coordinate
// nella pagina), poi attesa della fine dell'inerzia.
async function shiftRightDrag(page, from, to) {
    await page.keyboard.down("Shift");
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up({ button: "right" });
    await page.keyboard.up("Shift");
    await page.waitForTimeout(300);
}

test("telecamere ECI ed ECEF indipendenti", async ({ page }) => {
    const errors = await openApp(page);
    const eciRadio = page.getByLabel("Telecamera ECI");
    const ecefRadio = page.getByLabel("Telecamera ECEF");
    const cameraMode = () => page.evaluate(() => window.__coriolis.cameraMode);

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
    const box = await page.locator("#cesiumContainer canvas").first().boundingBox();
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await shiftRightDrag(page, center, { x: center.x + 150, y: center.y });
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

test("pan con Shift + trascinamento destro: trasla senza ruotare", async ({ page }) => {
    const errors = await openApp(page);
    const canvas = page.locator("#cesiumContainer canvas").first();
    const box = await canvas.boundingBox();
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

        await shiftRightDrag(
            page,
            { x: box.x + start.x, y: box.y + start.y },
            { x: box.x + start.x + delta.x, y: box.y + start.y + delta.y }
        );

        const after = await page.evaluate((grabbed) => {
            const { viewer } = window.__coriolis;
            const camera = viewer.camera;
            const p = new Cesium.Cartesian3(grabbed.x, grabbed.y, grabbed.z);
            return {
                screen: viewer.scene.cartesianToCanvasCoordinates(p),
                position: Cesium.Cartesian3.clone(camera.positionWC),
                direction: Cesium.Cartesian3.clone(camera.directionWC)
            };
        }, before.grabbed);

        // La telecamera si è spostata ma non ha ruotato.
        const moved = Math.hypot(
            after.position.x - before.position.x,
            after.position.y - before.position.y,
            after.position.z - before.position.z
        );
        expect(moved).toBeGreaterThan(1000);
        const turned = Math.hypot(
            after.direction.x - before.direction.x,
            after.direction.y - before.direction.y,
            after.direction.z - before.direction.z
        );
        expect(turned).toBeLessThan(1e-9);

        // Il punto afferrato ha seguito il cursore.
        expect(Math.abs(after.screen.x - (start.x + delta.x))).toBeLessThan(2);
        expect(Math.abs(after.screen.y - (start.y + delta.y))).toBeLessThan(2);
    }
    await expectNoErrors(page, errors);
});

test("pan verticale in ECI: la Terra supera il centro della vista", async ({ page }) => {
    // Regressione: camera.setView, riapplicato a ogni frame, alterava la
    // direzione quando la telecamera guardava verso il centro della Terra
    // (inclinazione -90°) e la Terra non saliva oltre il centro.
    const errors = await openApp(page);
    const box = await page.locator("#cesiumContainer canvas").first().boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;

    const state = () => page.evaluate(() => {
        const { viewer } = window.__coriolis;
        const center = viewer.scene.cartesianToCanvasCoordinates(Cesium.Cartesian3.ZERO);
        return {
            centerY: center.y,
            direction: Cesium.Cartesian3.clone(viewer.camera.directionWC)
        };
    });

    const initial = await state();
    let previousY = initial.centerY;
    for (let i = 0; i < 4; i++) {
        await shiftRightDrag(page, { x: x, y: y }, { x: x, y: y - 200 });

        const current = await state();
        expect(current.centerY).toBeLessThan(previousY - 50);
        expect(Math.hypot(
            current.direction.x - initial.direction.x,
            current.direction.y - initial.direction.y,
            current.direction.z - initial.direction.z
        )).toBeLessThan(1e-9);
        previousY = current.centerY;
    }
    // Il centro della Terra è salito oltre il centro della vista.
    expect(previousY).toBeLessThan(box.height / 2 - 50);
    await expectNoErrors(page, errors);
});

test("stato: la Posizione della particella si aggiorna durante la simulazione", async ({ page }) => {
    const errors = await openApp(page);
    const statusLines = async () =>
        (await page.locator(".sim-status").textContent()).split("\n");

    // Voci dello stato, nell'ordine; nessuna voce "Angolo".
    const labels = (await statusLines()).map((line) => line.split(":")[0]);
    expect(labels).toEqual(["Posizione", "Tempo", "Quota", "Velocità ECEF", "Velocità ECI", "Coriolis ECEF"]);

    async function position() {
        const line = (await statusLines()).find((l) => l.startsWith("Posizione:"));
        const [lat, lon] = line.slice("Posizione:".length).split(",").map(parseFloat);
        return { lat, lon };
    }

    // A t = 0 la particella è nella posizione di partenza.
    const start = await position();
    const startPosition = await page.evaluate(() => {
        const s = window.__coriolis.particle.startPosition;
        return { latitudeDeg: s.latitudeDeg, longitudeDeg: s.longitudeDeg };
    });
    expect(start.lat).toBeCloseTo(startPosition.latitudeDeg, 1);
    expect(start.lon).toBeCloseTo(startPosition.longitudeDeg, 1);

    // Lanciata verso Est, la particella cambia posizione.
    const altitude = page.getByLabel("Quota [km]");
    await altitude.fill("1000");
    await altitude.press("Enter");
    const speed = page.getByLabel("Modulo [km/h] relativa (ECEF)");
    await speed.fill("20000");
    await page.getByLabel("Azimuth [°] relativa (ECEF)").fill("90");
    await page.getByLabel("Azimuth [°] relativa (ECEF)").press("Enter");
    await runFor(page, 1500);
    const later = await position();
    expect(Math.abs(later.lon - start.lon)).toBeGreaterThan(1);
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
// Maniglia di posizione
// --------------------------------------------------

// Visibilità e opacità dei cilindri: { modalità: { show, alpha } }.
const handleState = (page) => page.evaluate(() => {
    const cylinders = window.__coriolis.positionHandle;
    const time = window.__coriolis.viewer.clock.currentTime;
    return Object.fromEntries(Object.entries(cylinders).map(([mode, entity]) => [
        mode, { show: entity.show, alpha: entity.cylinder.material.getValue(time).color.alpha }
    ]));
});

// Telecamera puntata sul centro della maniglia da rotta e inclinazione
// [°] date, alla distanza "range" [m]; attende qualche frame.
async function lookAtHandle(page, headingDeg, pitchDeg, range) {
    await page.evaluate(([headingDeg, pitchDeg, range]) => {
        const { viewer, particle } = window.__coriolis;
        const view = new Cesium.HeadingPitchRange(
            Cesium.Math.toRadians(headingDeg), Cesium.Math.toRadians(pitchDeg), range
        );
        viewer.camera.lookAt(particle.positionHandle.position, view);
        viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    }, [headingDeg, pitchDeg, range]);
    await page.waitForTimeout(300);
}

// Avvicina la telecamera alla maniglia, vista da Sud-Ovest e dall'alto:
// i tratti positivi dei tre cilindri sporgono dalla sfera.
async function zoomOnHandle(page) {
    await lookAtHandle(page, 45, -35, 1.5e6);
}

// Posizione nella pagina del punto a "radii" raggi della sfera dal
// centro della maniglia lungo il suo asse "axis" (0 = X, 1 = Y, 2 = Z).
async function handlePoint(page, axis, radii) {
    const box = await page.locator("#cesiumContainer canvas").first().boundingBox();
    const p = await page.evaluate(([axis, radii]) => {
        const { viewer, particle } = window.__coriolis;
        const handle = particle.positionHandle;
        const direction = Cesium.Matrix3.getColumn(handle.orientation, axis, new Cesium.Cartesian3());
        const offset = Cesium.Cartesian3.multiplyByScalar(direction, radii * particle.radius, direction);
        const point = Cesium.Cartesian3.add(handle.position, offset, offset);
        return Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, point);
    }, [axis, radii]);
    return { x: box.x + p.x, y: box.y + p.y };
}

// Trascina il mouse da "from" a "to" (posizioni nella pagina).
async function drag(page, from, to) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
}

// Posizione della telecamera di Cesium (ECEF).
const cameraPosition = (page) => page.evaluate(() => {
    const p = window.__coriolis.viewer.camera.positionWC;
    return [p.x, p.y, p.z];
});

test("maniglia: compare con il focus su un controllo della posizione e il clic sulla scena non lo toglie", async ({ page }) => {
    const errors = await openApp(page);
    expect((await handleState(page)).latitude.show).toBe(false);

    await page.getByLabel("Latitudine [°]").focus();
    expect(await handleState(page)).toEqual({
        longitude: { show: true, alpha: 0.3 },
        latitude: { show: true, alpha: 1 },
        altitude: { show: true, alpha: 0.3 }
    });

    // Clic nello spazio (angolo della vista): focus e maniglia restano.
    const box = await page.locator("#cesiumContainer canvas").first().boundingBox();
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
    const before = await page.evaluate(() => ({ ...window.__coriolis.particle.startPosition }));
    const camera = await cameraPosition(page);

    await drag(page, await handlePoint(page, 1, 1.8), await handlePoint(page, 1, 3.5));

    const after = await page.evaluate(() => ({ ...window.__coriolis.particle.startPosition }));
    expect(after.latitudeDeg).toBeGreaterThan(before.latitudeDeg + 1);
    expect(after.longitudeDeg).toBe(before.longitudeDeg);
    expect(after.altitude).toBe(before.altitude);
    expect(parseFloat(await latitude.inputValue())).toBeCloseTo(after.latitudeDeg, 2);
    await expect(latitude).toBeFocused();
    const moved = Math.hypot(...(await cameraPosition(page)).map((v, i) => v - camera[i]));
    expect(moved).toBeLessThan(1);
    await expectNoErrors(page, errors);
});

test("maniglia: lontano dalla Terra il trascinamento in latitudine non si attenua", async ({ page }) => {
    const errors = await openApp(page);
    // Quota 500 km: vista da lontano, il meridiano del centro della
    // sfera passa fuori dal disco della Terra.
    const altitude = page.getByLabel("Quota [km]");
    await altitude.fill("500");
    await altitude.press("Enter");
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
    const box = await page.locator("#cesiumContainer canvas").first().boundingBox();
    const meridianPoint = (deg) => page.evaluate((deg) => {
        const { viewer, particle } = window.__coriolis;
        const handle = particle.positionHandle;
        const C3 = Cesium.Cartesian3;
        const radius = C3.magnitude(handle.position);
        const u = C3.normalize(handle.position, new C3());
        const north = Cesium.Matrix3.getColumn(handle.orientation, 1, new C3());
        const v = C3.normalize(C3.subtract(north, C3.multiplyByScalar(u, C3.dot(north, u), new C3()), new C3()), new C3());
        const angle = Cesium.Math.toRadians(deg);
        const point = C3.add(
            C3.multiplyByScalar(u, radius * Math.cos(angle), new C3()),
            C3.multiplyByScalar(v, radius * Math.sin(angle), new C3()),
            new C3()
        );
        const p = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, point);
        const onGlobe = Cesium.defined(viewer.camera.pickEllipsoid(p, Cesium.Ellipsoid.WGS84));
        return { x: p.x, y: p.y, onGlobe: onGlobe };
    }, deg);
    // Il meridiano va calcolato con la maniglia ferma alla pressione.
    const near = await meridianPoint(-10);
    const far = await meridianPoint(-50);
    expect(near.onGlobe).toBe(false);
    expect(far.onGlobe).toBe(false);

    const latitudeDeg = () => page.evaluate(() => window.__coriolis.particle.startPosition.latitudeDeg);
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
    expect(state.latitude.alpha).toBe(0.3);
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
    await latitude.fill("90");
    await latitude.press("Enter");
    await expect(page.getByLabel("Longitudine [°]")).toBeDisabled();
    await latitude.fill("80");
    await latitude.press("Enter");
    await expect(page.getByLabel("Longitudine [°]")).toBeEnabled();
});

// ============================================================
// Test unitari dei servizi: orologio di Cesium, geolocalizzazione e file
// del browser, con oggetti finti al posto di quelli del browser.
// ============================================================

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as Cesium from "cesium";
import { BrowserFileService } from "../src/services/browserFiles.ts";
import { BrowserGeolocationService } from "../src/services/browserGeolocation.ts";
import { CesiumSimulationClock } from "../src/services/cesiumClock.ts";
import { FileAccessError } from "../src/services/interfaces.ts";

afterEach(function () {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("orologio di Cesium", function () {
    let cesiumClock;
    let clock;

    beforeEach(function () {
        cesiumClock = new Cesium.Clock();
        clock = new CesiumSimulationClock(cesiumClock, 600);
    });

    it("parte fermo a t = 0, con la scala del tempo indicata", function () {
        expect([clock.running, clock.seconds, clock.isAtStart()]).toEqual([false, 0, true]);
        expect(cesiumClock.multiplier).toBe(600);
    });

    it("avvia e ferma l'orologio di Cesium", function () {
        clock.running = true;
        expect([clock.running, cesiumClock.shouldAnimate]).toEqual([true, true]);
        clock.running = false;
        expect(cesiumClock.shouldAnimate).toBe(false);
    });

    it("misura i secondi simulati e il reset li azzera", function () {
        Cesium.JulianDate.addSeconds(cesiumClock.startTime, 90, cesiumClock.currentTime);
        expect(clock.seconds).toBeCloseTo(90, 6);
        expect(clock.isAtStart()).toBe(false);
        clock.reset();
        expect(clock.seconds).toBe(0);
    });

    it("avvisa a ogni scatto, anche a tempo fermo", function () {
        const listener = vi.fn();
        clock.onTick(listener);
        cesiumClock.tick();
        cesiumClock.tick();
        expect(listener).toHaveBeenCalledTimes(2);
    });
});

describe("geolocalizzazione del browser", function () {
    it("restituisce latitudine e longitudine", async function () {
        const service = new BrowserGeolocationService({
            getCurrentPosition: (onSuccess) => onSuccess({ coords: { latitude: 41.9, longitude: 12.5 } })
        });
        expect(await service.getCurrentPosition()).toEqual({ latitudeDeg: 41.9, longitudeDeg: 12.5 });
    });

    it.each([
        ["manca", undefined],
        ["è negata", { getCurrentPosition: (onSuccess, onError) => onError({ message: "negata" }) }]
    ])("se %s restituisce undefined e lo annota nella console", async function (_, geolocation) {
        const info = vi.spyOn(console, "info").mockImplementation(() => {});
        expect(await new BrowserGeolocationService(geolocation).getCurrentPosition()).toBeUndefined();
        expect(info).toHaveBeenCalledOnce();
    });
});

describe("file del browser", function () {
    let elements; // Elementi creati nella pagina finta
    let browserWindow; // Oggetto "window" finto
    let askFileName;
    let service;

    beforeEach(function () {
        elements = [];
        vi.stubGlobal("document", {
            createElement: () => {
                const element = Object.assign(new EventTarget(), { click: vi.fn() });
                elements.push(element);
                return element;
            }
        });
        browserWindow = {};
        vi.stubGlobal("window", browserWindow);
        askFileName = vi.fn(async () => "scelto");
        service = new BrowserFileService(askFileName);
    });

    // Apre la finestra di scelta e vi sceglie un file la cui lettura è
    // "text()".
    function openWith(text) {
        const opened = service.open();
        elements[0].files = [{ text }];
        elements[0].dispatchEvent(new Event("change"));
        return opened;
    }

    // Finestra "Salva con nome" che dà un file la cui scrittura è "write".
    function stubPicker(write, close = vi.fn()) {
        browserWindow.showSaveFilePicker = vi.fn(async () => ({ createWritable: async () => ({ write, close }) }));
        return close;
    }

    it("apre il file scelto", async function () {
        expect(await openWith(async () => "testo")).toBe("testo");
    });

    it("se si annulla l'apertura restituisce undefined", async function () {
        const opened = service.open();
        elements[0].dispatchEvent(new Event("cancel"));
        expect(await opened).toBeUndefined();
    });

    it("distingue un file illeggibile da un errore imprevisto", async function () {
        await expect(openWith(async () => {
            throw new DOMException("", "NotReadableError");
        })).rejects.toBeInstanceOf(FileAccessError);
        elements = [];
        await expect(openWith(async () => {
            throw new TypeError("imprevisto");
        })).rejects.toBeInstanceOf(TypeError);
    });

    it("salva con la finestra del sistema operativo", async function () {
        const write = vi.fn();
        const close = stubPicker(write);
        await service.save("nome.json", "testo");
        expect(browserWindow.showSaveFilePicker.mock.calls[0][0].suggestedName).toBe("nome.json");
        expect(await write.mock.calls[0][0].text()).toBe("testo");
        expect(close).toHaveBeenCalledOnce();
        expect(askFileName).not.toHaveBeenCalled();
    });

    it("segnala un file che non si può scrivere", async function () {
        stubPicker(async () => {
            throw new DOMException("", "QuotaExceededError");
        });
        await expect(service.save("nome.json", "testo")).rejects.toBeInstanceOf(FileAccessError);
    });

    it("se si annulla la finestra del sistema operativo non salva", async function () {
        browserWindow.showSaveFilePicker = vi.fn().mockRejectedValue(new DOMException("", "AbortError"));
        await service.save("nome.json", "testo");
        expect(askFileName).not.toHaveBeenCalled();
        expect(elements).toEqual([]);
    });

    it.each(["missing", "SecurityError", "NotAllowedError"])(
        "senza la finestra del sistema operativo (%s) chiede il nome e scarica il file", async function (reason) {
            vi.useFakeTimers();
            vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:finto");
            const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
            if (reason !== "missing") {
                browserWindow.showSaveFilePicker = vi.fn().mockRejectedValue(new DOMException("", reason));
            }
            await service.save("nome.json", "testo");
            expect(askFileName).toHaveBeenCalledWith("nome.json");
            expect(elements[0].download).toBe("scelto.json");
            expect(elements[0].click).toHaveBeenCalledOnce();
            vi.runAllTimers();
            expect(revoke).toHaveBeenCalledWith("blob:finto");
        }
    );

    it("se si annulla la richiesta del nome non scarica nulla", async function () {
        askFileName.mockResolvedValue(undefined);
        await service.save("nome.json", "testo");
        expect(elements).toEqual([]);
    });

    it("non nasconde un errore imprevisto della finestra", async function () {
        browserWindow.showSaveFilePicker = vi.fn().mockRejectedValue(new TypeError("imprevisto"));
        await expect(service.save("nome.json", "testo")).rejects.toBeInstanceOf(TypeError);
    });
});

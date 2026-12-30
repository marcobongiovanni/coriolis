// ============================================================
// Test unitari dei servizi: orologio di Cesium, orologio di test,
// geolocalizzazione, file e visibilità della pagina del browser, con oggetti finti al posto di
// quelli del browser.
// ============================================================

import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import * as Cesium from "cesium";
import { BrowserFileService } from "../src/services/browserFiles.ts";
import { BrowserGeolocationService } from "../src/services/browserGeolocation.ts";
import { CesiumSimulationClock } from "../src/services/cesiumClock.ts";
import { FileAccessError, SimulationClock } from "../src/services/interfaces.ts";
import { BrowserPageVisibilityService } from "../src/services/pageVisibility.ts";
import { TestSimulationClock } from "../src/services/testClock.ts";

// Elemento della pagina finta, con le sole proprietà usate dai servizi.
interface FakeElement extends EventTarget {
    click: Mock<() => void>;
    files?: { text: () => Promise<string> }[];
    download?: string;
}

// Geolocalizzazione del browser finta, che risponde con "getCurrentPosition".
function fakeGeolocation(
    getCurrentPosition: (onSuccess: (position: object) => void, onError: (error: object) => void) => void
): Geolocation {
    return { getCurrentPosition } as unknown as Geolocation;
}

afterEach(function () {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("orologio di Cesium", function () {
    let cesiumClock: Cesium.Clock;
    let clock: CesiumSimulationClock;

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

    // SIMULATION.md, Orologio utente: con la pagina nascosta Cesium non fa
    // scatti; il tempo reale trascorso non viene recuperato.
    it("il tempo trascorso senza scatti a tempo fermo non è recuperato dopo l'avvio", function () {
        vi.useFakeTimers();
        const wait = (seconds: number) => vi.advanceTimersByTime(seconds * 1000);
        clock.running = true;
        wait(1);
        cesiumClock.tick();
        expect(clock.seconds).toBeCloseTo(600, 6);

        clock.running = false;
        wait(3600);
        clock.running = true;
        expect(clock.seconds).toBeCloseTo(600, 6);
        wait(1);
        cesiumClock.tick();
        expect(clock.seconds).toBeCloseTo(1200, 6);
    });
});

// SIMULATION.md, Orologio utente: un'interruzione più lunga di 5 s di tempo
// reale vale come sospensione del computer.
describe("orologio di Cesium: interruzioni", function () {
    let cesiumClock: Cesium.Clock;
    let clock: CesiumSimulationClock;
    let interrupted: Mock<() => void>;
    let ticks: number[]; // Istanti visti dagli ascoltatori degli scatti

    beforeEach(function () {
        vi.useFakeTimers();
        cesiumClock = new Cesium.Clock();
        clock = new CesiumSimulationClock(cesiumClock, 600);
        interrupted = vi.fn();
        ticks = [];
        clock.onInterrupted(interrupted);
        clock.onTick(() => ticks.push(Math.round(clock.seconds)));
        clock.running = true;
        wait(1000);
        ticks.length = 0;
    });

    // Attende "milliseconds" di tempo reale e fa uno scatto. Restituisce
    // l'istante con cui Cesium disegna il frame [s simulati].
    function wait(milliseconds: number): number {
        vi.advanceTimersByTime(milliseconds);
        return Math.round(Cesium.JulianDate.secondsDifference(cesiumClock.tick(), cesiumClock.startTime));
    }

    it.each([4900, 5000])("%d ms sono recuperati", function (milliseconds) {
        const expected = 600 + milliseconds * 0.6;
        expect(wait(milliseconds)).toBe(expected);
        expect(ticks).toEqual([expected]);
        expect(clock.running).toBe(true);
        expect(interrupted).not.toHaveBeenCalled();
    });

    it.each([5001, 5200, 3600000])("dopo %d ms si ferma nell'istante già raggiunto, anche dopo un nuovo avvio", function (milliseconds) {
        expect(wait(milliseconds)).toBe(600);
        expect(ticks).toEqual([600]);
        expect(clock.running).toBe(false);
        expect(interrupted).toHaveBeenCalledOnce();

        expect(wait(100)).toBe(600);
        clock.running = true;
        expect(wait(1000)).toBe(1200);
        expect(clock.running).toBe(true);
        expect(interrupted).toHaveBeenCalledOnce();
    });

    // In alcuni sistemi performance.now(), usato da Cesium, non conta il
    // tempo della sospensione.
    it("riconosce la sospensione dall'orologio del computer se quello di Cesium è rimasto fermo", function () {
        vi.setSystemTime(Date.now() + 3600000);
        expect(wait(16)).toBe(600);
        expect(clock.running).toBe(false);
        expect(interrupted).toHaveBeenCalledOnce();
    });

    it("a tempo fermo un'interruzione non ha effetto", function () {
        clock.running = false;
        wait(3600000);
        expect(interrupted).not.toHaveBeenCalled();
        expect(clock.seconds).toBeCloseTo(600, 6);
    });

    it("dopo il reset riparte da t = 0", function () {
        clock.running = false;
        clock.reset();
        clock.running = true;
        expect(wait(6000)).toBe(0);
        expect(clock.isAtStart()).toBe(true);
    });
});

describe("visibilità della pagina del browser", function () {
    it("avvisa quando la pagina smette di essere visibile, non quando torna visibile", function () {
        const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
        const listener = vi.fn();
        new BrowserPageVisibilityService(page as unknown as Document).onHidden(listener);
        const show = (visibilityState: string) => {
            page.visibilityState = visibilityState;
            page.dispatchEvent(new Event("visibilitychange"));
        };
        show("hidden");
        expect(listener).toHaveBeenCalledTimes(1);
        show("visible");
        expect(listener).toHaveBeenCalledTimes(1);
        show("hidden");
        expect(listener).toHaveBeenCalledTimes(2);
    });
});

describe("orologio di test", function () {
    let clock: TestSimulationClock;
    let ticks: number[]; // Istanti degli scatti segnalati

    beforeEach(function () {
        clock = new TestSimulationClock();
        ticks = [];
        clock.onTick(() => ticks.push(clock.seconds));
    });

    it("parte fermo a t = 0 e il tempo non scorre da solo", function () {
        expect([clock.running, clock.seconds, clock.isAtStart(), clock.canAdvance]).toEqual([false, 0, true, true]);
        clock.running = false;
        expect(() => {
            clock.running = true;
        }).toThrow(Error);
        expect(clock.running).toBe(false);
        expect(ticks).toEqual([]);
    });

    it("avanza a scatti di 10 s, con l'ultimo più corto", function () {
        clock.advance(25.3);
        expect(ticks).toEqual([10, 20, 25.3]);
        expect(clock.running).toBe(false);
    });

    it("un avanzamento multiplo di 10 s non ha scatti vuoti", function () {
        clock.advance(20);
        expect(ticks).toEqual([10, 20]);
    });

    it("un avanzamento più corto di uno scatto è un solo scatto", function () {
        clock.advance(0.1);
        expect(ticks).toEqual([0.1]);
    });

    it("gli scatti di un nuovo avanzamento partono dall'istante raggiunto", function () {
        clock.advance(5);
        clock.advance(12);
        expect(ticks).toEqual([5, 15, 17]);
    });

    it("il reset riporta a t = 0 senza scatti", function () {
        clock.advance(30);
        ticks.length = 0;
        clock.reset();
        expect([clock.seconds, clock.isAtStart()]).toEqual([0, true]);
        expect(ticks).toEqual([]);
    });

    it.each([0, -1, NaN, Infinity])("un avanzamento di %d s è un errore", function (seconds) {
        expect(() => clock.advance(seconds)).toThrow(RangeError);
        expect(ticks).toEqual([]);
    });

    // SIMULATION.md: la sospensione riguarda solo l'orologio utente.
    it("il tempo reale trascorso non conta", function () {
        vi.useFakeTimers();
        const interrupted = vi.fn<() => void>();
        (clock as SimulationClock).onInterrupted(interrupted);
        clock.advance(10);
        vi.advanceTimersByTime(3600000);
        clock.advance(10);
        expect(ticks).toEqual([10, 20]);
        expect(interrupted).not.toHaveBeenCalled();
    });

    it("l'orologio utente non avanza a comando", function () {
        expect(new CesiumSimulationClock(new Cesium.Clock(), 600).canAdvance).toBe(false);
        expect(() => new SimulationClock().advance(10)).toThrow(/non implementato/);
    });
});

describe("geolocalizzazione del browser", function () {
    it("restituisce latitudine e longitudine", async function () {
        const service = new BrowserGeolocationService(
            fakeGeolocation((onSuccess) => onSuccess({ coords: { latitude: 41.9, longitude: 12.5 } }))
        );
        expect(await service.getCurrentPosition()).toEqual({ latitudeDeg: 41.9, longitudeDeg: 12.5 });
    });

    it.each([
        ["manca", undefined],
        ["è negata", fakeGeolocation((_, onError) => onError({ message: "negata" }))]
    ])("se %s restituisce undefined e lo annota nella console", async function (_, geolocation) {
        const info = vi.spyOn(console, "info").mockImplementation(() => {});
        expect(await new BrowserGeolocationService(geolocation).getCurrentPosition()).toBeUndefined();
        expect(info).toHaveBeenCalledOnce();
    });
});

describe("file del browser", function () {
    let elements: FakeElement[]; // Elementi creati nella pagina finta
    let browserWindow: { showSaveFilePicker?: Mock }; // Oggetto "window" finto
    let askFileName: Mock<(name: string) => Promise<string | undefined>>;
    let service: BrowserFileService;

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
    function openWith(text: () => Promise<string>): Promise<string | undefined> {
        const opened = service.open();
        elements[0].files = [{ text }];
        elements[0].dispatchEvent(new Event("change"));
        return opened;
    }

    // Finestra "Salva con nome" che dà un file la cui scrittura è "write".
    function stubPicker(write: (blob: Blob) => Promise<void>, close = vi.fn()): Mock {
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
        const write = vi.fn<(blob: Blob) => Promise<void>>();
        const close = stubPicker(write);
        await service.save("nome.json", "testo");
        expect(browserWindow.showSaveFilePicker!.mock.calls[0][0].suggestedName).toBe("nome.json");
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

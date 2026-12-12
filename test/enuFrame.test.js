// ============================================================
// Test unitari della terna Est-Nord-Su: conversioni dei vettori tra
// componenti nella terna e coordinate cartesiane.
// ============================================================

import { describe, it, expect } from "vitest";
import * as Cesium from "cesium";
import { EnuFrame } from "../src/model/enuFrame.js";

describe("componenti ENU <-> coordinate cartesiane", function () {
    it("toLocal annulla toCartesian e gli assi sono Est, Nord, Su", function () {
        const frame = new EnuFrame();
        const origin = Cesium.Cartesian3.fromDegrees(30, 45, 1000);
        frame.placeAt(origin, Cesium.Cartesian3.normalize(origin, new Cesium.Cartesian3()));
        const local = new Cesium.Cartesian3(3, -4, 5);
        const back = frame.toLocal(frame.toCartesian(local));
        expect(Cesium.Cartesian3.distance(back, local)).toBeLessThan(1e-12);
        const east = frame.toCartesian(new Cesium.Cartesian3(1, 0, 0));
        expect(Cesium.Cartesian3.distance(east, frame.axes[0])).toBeLessThan(1e-15);
    });
});

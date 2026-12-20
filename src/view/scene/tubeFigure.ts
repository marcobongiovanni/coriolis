// ============================================================
// tubeFigure.ts — Figura di una maniglia: tubo di raggio costante
// attorno a una curva (vedi curves.ts). Attorno a una retta è un
// cilindro, attorno a un cerchio un toro, attorno a un arco un tratto
// di toro.
//
// Cesium non ha una geometria per il toro: i triangoli sono calcolati
// qui, direttamente in ECEF (senza modelMatrix, che Cesium applica solo
// nella vista 3D e non in quelle 2D). La geometria è ricostruita solo
// quando la figura cambia.
// ============================================================

import * as Cesium from "cesium";
import type { CurveSection, CurveSpan } from "../../geometry/curves.ts";
import { pointAlong } from "../../geometry/vectors.ts";

const TUBE_SIDES = 24; // Lati della sezione

// Tubo di raggio "radius" [m] attorno a un tratto di curva, in ECEF.
export interface TubeShape extends CurveSpan {
    radius: number;
}

export class TubeFigure {
    #primitives: Cesium.PrimitiveCollection;
    #color: Cesium.Color;
    #primitive: Cesium.Primitive | undefined;
    #drawnKey: string | undefined; // Descrizione di ciò che è disegnato
    #show = false;
    #alpha = 0;

    // Aggiungerà la figura, di colore "color", alla
    // raccolta "primitives" quando sarà disegnata (vedi draw).
    constructor(primitives: Cesium.PrimitiveCollection, color: Cesium.Color) {
        this.#primitives = primitives;
        this.#color = color;
    }

    // Vero se la figura è mostrata.
    get show(): boolean {
        return this.#show;
    }

    // Opacità dell'ultimo disegno.
    get alpha(): number {
        return this.#alpha;
    }

    // Nasconde la figura.
    hide(): void {
        this.#setShow(false);
    }

    // Mostra la figura con opacità "alpha" e forma "shape".
    draw(shape: TubeShape, alpha: number): void {
        const key = JSON.stringify([shape, alpha]);
        if (key !== this.#drawnKey) {
            this.#drawnKey = key;
            this.#alpha = alpha;
            this.#rebuild(shape);
        }
        this.#setShow(true);
    }

    // Vero se "picked" (risultato di un picking di Cesium) è la figura.
    owns(picked: { id?: unknown }): boolean {
        return picked.id === this;
    }

    #setShow(show: boolean): void {
        this.#show = show;
        if (this.#primitive) {
            this.#primitive.show = show;
        }
    }

    // Sostituisce la primitiva disegnata con una di forma "shape".
    #rebuild(shape: TubeShape): void {
        if (this.#primitive) {
            this.#primitives.remove(this.#primitive); // La distrugge
        }
        this.#primitive = this.#primitives.add(new Cesium.Primitive({
            geometryInstances: new Cesium.GeometryInstance({ id: this, geometry: tubeGeometry(shape) }),
            appearance: new Cesium.MaterialAppearance({
                material: Cesium.Material.fromType("Color", { color: this.#color.withAlpha(this.#alpha) }),
                materialSupport: Cesium.MaterialAppearance.MaterialSupport.BASIC,
                translucent: this.#alpha < 1,
                closed: true
            }),
            asynchronous: false // Disegnata già nel frame successivo
        }));
    }
}

// Geometria (posizioni, normali e triangoli) del tubo. Le estremità sono chiuse da un disco, tranne quando
// la curva si richiude su se stessa.
function tubeGeometry({ curve, from, to, radius }: TubeShape): Cesium.Geometry {
    const C3 = Cesium.Cartesian3;
    const steps = curve.segmentCount(from, to);
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];

    // Aggiunge un vertice e ne restituisce l'indice.
    const addVertex = (position: Cesium.Cartesian3, normal: Cesium.Cartesian3) => {
        positions.push(position.x, position.y, position.z);
        normals.push(normal.x, normal.y, normal.z);
        return positions.length / 3 - 1;
    };
    // Aggiunge la circonferenza di una sezione (vedi sectionAt), con la
    // normale "flatNormal" o, se manca, verso l'esterno del tubo.
    // Restituisce gli indici dei vertici.
    const addRing = ({ point, a, b }: CurveSection, flatNormal?: Cesium.Cartesian3) => Array.from({ length: TUBE_SIDES + 1 }, (_, side) => {
        const angle = Cesium.Math.TWO_PI * side / TUBE_SIDES;
        const outward = C3.add(
            C3.multiplyByScalar(a, Math.cos(angle), new C3()),
            C3.multiplyByScalar(b, Math.sin(angle), new C3()),
            new C3()
        );
        return addVertex(pointAlong(point, outward, radius), flatNormal ?? outward);
    });

    // Superficie laterale: due triangoli per lato tra sezioni successive,
    // in senso antiorario visti dall'esterno.
    let previous: number[] | undefined;
    for (let step = 0; step <= steps; step++) {
        const ring = addRing(curve.sectionAt(from + (to - from) * step / steps));
        for (let side = 0; previous && side < TUBE_SIDES; side++) {
            indices.push(previous[side], previous[side + 1], ring[side + 1]);
            indices.push(previous[side], ring[side + 1], ring[side]);
        }
        previous = ring;
    }

    // Dischi alle estremità, rivolti verso l'esterno del tubo.
    if (!curve.isLoop(from, to)) {
        [[from, -1], [to, 1]].forEach(([parameter, sign]) => {
            const section = curve.sectionAt(parameter);
            const normal = C3.multiplyByScalar(section.tangent, sign, new C3());
            const center = addVertex(section.point, normal);
            const ring = addRing(section, normal);
            for (let side = 0; side < TUBE_SIDES; side++) {
                const edge = [ring[side], ring[side + 1]];
                indices.push(center, ...(sign > 0 ? edge : edge.reverse()));
            }
        });
    }

    const attributes = new Cesium.GeometryAttributes();
    attributes.position = new Cesium.GeometryAttribute({
        componentDatatype: Cesium.ComponentDatatype.DOUBLE,
        componentsPerAttribute: 3,
        values: new Float64Array(positions)
    });
    attributes.normal = new Cesium.GeometryAttribute({
        componentDatatype: Cesium.ComponentDatatype.FLOAT,
        componentsPerAttribute: 3,
        values: new Float32Array(normals)
    });

    return new Cesium.Geometry({
        attributes: attributes,
        indices: new Uint16Array(indices),
        primitiveType: Cesium.PrimitiveType.TRIANGLES,
        boundingSphere: Cesium.BoundingSphere.fromVertices(positions)
    });
}

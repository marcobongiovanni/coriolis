// ============================================================
// curves.ts — Curve lungo cui si muovono le maniglie: retta e cerchio.
//
// Servono sia a disegnare le figure (un tubo attorno alla curva) sia a
// seguire il mouse (punto della curva più vicino al suo raggio). Un punto
// della curva è individuato da un parametro:
//   LineCurve    distanza dall'origine [m];
//   CircleCurve  angolo [°].
// Interfaccia comune (Curve):
//   sectionAt(parameter)     { point, tangent, a, b }: punto, tangente e
//                            due versori della sezione perpendicolare,
//                            con a × b = tangente;
//   parameterNear(point)     parametro del punto della curva più vicino a
//                            "point";
//   closestToRay(ray, start) parametro del punto più vicino alla retta
//                            "ray" ({ origin, direction }), cercato da
//                            "start"; undefined se non è definito;
//   segmentCount(from, to)   numero di segmenti rettilinei con cui disegnare
//                            il tratto tra i due parametri;
//   isLoop(from, to)         vero se il tratto si richiude su se stesso;
//   placedAt(pose)           la curva, data nella terna "pose"
//                            ({ position, axes }), espressa nelle
//                            coordinate in cui è data la posa.
// ============================================================

import * as Cesium from "cesium";
import { pointAlong, tangentialComponent, type Pose } from "./vectors.ts";

// Retta per "origin" con direzione "direction" (versore), per esempio il
// raggio del mouse.
export interface Ray {
    origin: Cesium.Cartesian3;
    direction: Cesium.Cartesian3;
}

// Sezione perpendicolare a una curva in un suo punto.
export interface CurveSection {
    point: Cesium.Cartesian3;
    tangent: Cesium.Cartesian3;
    a: Cesium.Cartesian3;
    b: Cesium.Cartesian3;
}

// Interfaccia comune delle curve (vedi l'intestazione del file).
export interface Curve {
    sectionAt(parameter: number): CurveSection;
    parameterNear(point: Cesium.Cartesian3): number;
    closestToRay(ray: Ray, start: number): number | undefined;
    segmentCount(from: number, to: number): number;
    isLoop(from: number, to: number): boolean;
    placedAt(pose: Pose): Curve;
}

// Sotto questo raggio [m] un cerchio è trattato come un punto.
const MIN_CIRCLE_RADIUS = 1;

// Ampiezza [°] dei segmenti con cui si disegna un arco.
const ARC_STEP_DEG = 3;

// Tratto di una curva tra i parametri "from" e "to".
export interface CurveSpan {
    curve: Curve;
    from: number;
    to: number;
}

// --------------------------------------------------
// PUNTO PIÙ VICINO A UNA RETTA
// --------------------------------------------------

const scratchOffset = new Cesium.Cartesian3();

// Parametro s del punto lineOrigin + s · lineDirection della retta più
// vicino alla retta rayOrigin + t · rayDirection (direzioni: versori).
// undefined se le rette sono quasi parallele.
function closestLineParameter(
    rayOrigin: Cesium.Cartesian3, rayDirection: Cesium.Cartesian3,
    lineOrigin: Cesium.Cartesian3, lineDirection: Cesium.Cartesian3
): number | undefined {
    const C3 = Cesium.Cartesian3;
    const offset = C3.subtract(rayOrigin, lineOrigin, scratchOffset);
    const cosine = C3.dot(rayDirection, lineDirection);
    const denominator = 1 - cosine * cosine;
    if (denominator < 1e-9) {
        return undefined;
    }
    return (C3.dot(lineDirection, offset) - cosine * C3.dot(rayDirection, offset)) / denominator;
}

// Ricerca del punto di un cerchio più vicino a una retta: passo della
// discesa, numero massimo di passi (un giro) e iterazioni di
// raffinamento.
const CIRCLE_SEARCH_STEP = Cesium.Math.toRadians(0.5);
const CIRCLE_SEARCH_MAX_STEPS = 720;
const CIRCLE_REFINE_ITERATIONS = 40;

const scratchCirclePoint = new Cesium.Cartesian3();

// Angolo θ [rad] del punto center + radius · (u cos θ + v sin θ) del
// cerchio "circle" ({ center, u, v, radius }, con u e v versori
// ortogonali) più vicino alla retta rayOrigin + t · rayDirection
// (direzione: versore).
//
// Non esiste una formula chiusa: partendo da "startAngle" si scende
// lungo il cerchio, a passi di CIRCLE_SEARCH_STEP, finché la distanza
// diminuisce, poi si raffina il minimo per trisezione. Il risultato è il
// minimo più vicino a "startAngle" e non è ricondotto a un intervallo:
// usando come partenza l'angolo precedente, l'angolo varia con
// continuità (anche oltre un giro) e non salta sul tratto opposto del
// cerchio.
function closestCircleAngle(
    rayOrigin: Cesium.Cartesian3, rayDirection: Cesium.Cartesian3, circle: CircleCurve, startAngle = 0
): number {
    const C3 = Cesium.Cartesian3;
    // Quadrato della distanza dalla retta del punto del cerchio di angolo θ.
    const distanceSquared = (theta: number) => {
        const point = scratchCirclePoint;
        C3.multiplyByScalar(circle.u, circle.radius * Math.cos(theta), point);
        C3.add(point, C3.multiplyByScalar(circle.v, circle.radius * Math.sin(theta), scratchOffset), point);
        C3.add(point, circle.center, point);
        const offset = C3.subtract(point, rayOrigin, point);
        const along = C3.dot(offset, rayDirection);
        return C3.magnitudeSquared(offset) - along * along;
    };

    // Discesa a passi nella direzione in cui la distanza diminuisce.
    let theta = startAngle;
    let value = distanceSquared(theta);
    const direction = distanceSquared(theta + CIRCLE_SEARCH_STEP) < value ? 1 : -1;
    for (let i = 0; i < CIRCLE_SEARCH_MAX_STEPS; i++) {
        const next = distanceSquared(theta + direction * CIRCLE_SEARCH_STEP);
        if (next >= value) {
            break;
        }
        theta += direction * CIRCLE_SEARCH_STEP;
        value = next;
    }

    // Il minimo è entro un passo da theta: trisezione dell'intervallo.
    let low = theta - CIRCLE_SEARCH_STEP;
    let high = theta + CIRCLE_SEARCH_STEP;
    for (let i = 0; i < CIRCLE_REFINE_ITERATIONS; i++) {
        const a = low + (high - low) / 3;
        const b = high - (high - low) / 3;
        if (distanceSquared(a) < distanceSquared(b)) {
            high = b;
        } else {
            low = a;
        }
    }
    return (low + high) / 2;
}

// --------------------------------------------------
// CAMBIO DI TERNA
// --------------------------------------------------

// Vettore di componenti "vector" nella terna di assi "axes".
function vectorFromAxes(vector: Cesium.Cartesian3, axes: Cesium.Cartesian3[]): Cesium.Cartesian3 {
    const C3 = Cesium.Cartesian3;
    const result = C3.multiplyByScalar(axes[0], vector.x, new C3());
    C3.add(result, C3.multiplyByScalar(axes[1], vector.y, new C3()), result);
    return C3.add(result, C3.multiplyByScalar(axes[2], vector.z, new C3()), result);
}

// Punto di coordinate "point" nella terna "pose" ({ position, axes }).
function pointFromPose(point: Cesium.Cartesian3, pose: Pose): Cesium.Cartesian3 {
    const offset = vectorFromAxes(point, pose.axes);
    return Cesium.Cartesian3.add(pose.position, offset, offset);
}

// --------------------------------------------------
// CURVE
// --------------------------------------------------

// Retta per "origin" con direzione "direction" (versore).
export class LineCurve implements Curve {
    readonly origin: Cesium.Cartesian3;
    readonly direction: Cesium.Cartesian3;

    constructor(origin: Cesium.Cartesian3, direction: Cesium.Cartesian3) {
        this.origin = origin;
        this.direction = direction;
    }

    sectionAt(distance: number): CurveSection {
        const C3 = Cesium.Cartesian3;
        const { origin, direction } = this;
        // Primo versore: perpendicolare anche all'asse meno allineato con
        // la retta.
        const aside = C3.mostOrthogonalAxis(direction, new C3());
        const a = C3.normalize(C3.cross(direction, aside, new C3()), new C3());
        return {
            point: pointAlong(origin, direction, distance),
            tangent: direction,
            a: a,
            b: C3.cross(direction, a, new C3())
        };
    }

    parameterNear(point: Cesium.Cartesian3): number {
        const C3 = Cesium.Cartesian3;
        return C3.dot(C3.subtract(point, this.origin, new C3()), this.direction);
    }

    // undefined se la retta è vista di punta.
    closestToRay(ray: Ray): number | undefined {
        return closestLineParameter(ray.origin, ray.direction, this.origin, this.direction);
    }

    segmentCount(): number {
        return 1;
    }

    isLoop(): boolean {
        return false;
    }

    placedAt(pose: Pose): LineCurve {
        return new LineCurve(pointFromPose(this.origin, pose), vectorFromAxes(this.direction, pose.axes));
    }
}

// Cerchio di centro "center" e raggio "radius": l'angolo 0° è nella
// direzione "u" e cresce verso "v" (versori ortogonali).
export class CircleCurve implements Curve {
    readonly center: Cesium.Cartesian3;
    readonly u: Cesium.Cartesian3;
    readonly v: Cesium.Cartesian3;
    readonly radius: number;

    constructor(center: Cesium.Cartesian3, u: Cesium.Cartesian3, v: Cesium.Cartesian3, radius: number) {
        this.center = center;
        this.u = u;
        this.v = v;
        this.radius = radius;
    }

    // Cerchio con centro "center" che passa per "point" (angolo 0°), con
    // angoli crescenti verso "tangent" (resa ortogonale al raggio).
    static through(point: Cesium.Cartesian3, tangent: Cesium.Cartesian3, center: Cesium.Cartesian3): CircleCurve {
        const C3 = Cesium.Cartesian3;
        const radial = C3.subtract(point, center, new C3());
        const radius = C3.magnitude(radial);
        const u = C3.divideByScalar(radial, radius, radial);
        const v = tangentialComponent(tangent, u);
        return new CircleCurve(C3.clone(center), u, C3.normalize(v, v), radius);
    }

    sectionAt(deg: number): CurveSection {
        const C3 = Cesium.Cartesian3;
        const { center, u, v, radius } = this;
        const cos = Math.cos(Cesium.Math.toRadians(deg));
        const sin = Math.sin(Cesium.Math.toRadians(deg));
        // Vettore x·u + y·v.
        const inPlane = (x: number, y: number) => C3.add(
            C3.multiplyByScalar(u, x, new C3()), C3.multiplyByScalar(v, y, new C3()), new C3()
        );
        const radial = inPlane(cos, sin);
        return {
            point: pointAlong(center, radial, radius),
            tangent: inPlane(-sin, cos),
            a: C3.cross(u, v, new C3()),
            b: radial
        };
    }

    // Angolo in (-180°, 180°].
    parameterNear(point: Cesium.Cartesian3): number {
        const C3 = Cesium.Cartesian3;
        const offset = C3.subtract(point, this.center, new C3());
        return Cesium.Math.toDegrees(Math.atan2(C3.dot(offset, this.v), C3.dot(offset, this.u)));
    }

    // L'angolo varia con continuità da "start", anche oltre un giro.
    // undefined se il cerchio è ridotto a un punto.
    closestToRay(ray: Ray, start: number): number | undefined {
        if (this.radius < MIN_CIRCLE_RADIUS) {
            return undefined;
        }
        return Cesium.Math.toDegrees(
            closestCircleAngle(ray.origin, ray.direction, this, Cesium.Math.toRadians(start))
        );
    }

    segmentCount(from: number, to: number): number {
        return Math.ceil((to - from) / ARC_STEP_DEG);
    }

    isLoop(from: number, to: number): boolean {
        return to - from >= 360;
    }

    placedAt(pose: Pose): CircleCurve {
        return new CircleCurve(
            pointFromPose(this.center, pose),
            vectorFromAxes(this.u, pose.axes),
            vectorFromAxes(this.v, pose.axes),
            this.radius
        );
    }
}

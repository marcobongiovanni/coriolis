// ============================================================
// FILE GENERATO da scripts/build.mjs — non modificarlo qui.
// Modifica i file di src/, poi esegui
// "npm run sandcastle" e incolla questo file in Sandcastle.
// ============================================================

// ---------------------------------------------------- src/geometry/referenceFrames.js
// ============================================================
// referenceFrames.js — Sistemi di riferimento e terna locale
// Est-Nord-Su (ENU).
//
// Solo funzioni pure, senza stato: le usano il modello, il
// ViewModel e la vista. Le trasformazioni tra i sistemi ECI ed ECEF e
// la rotazione terrestre sono nel modello (SceneNode, Earth,
// RotationAxis).
// ============================================================


const KMH_PER_MS = 3.6; // Conversione m/s -> km/h

// Asse Z comune ai sistemi ECI ed ECEF (verso il Polo Nord): l'asse
// attorno al quale ruota la Terra. Definisce l'Est della terna locale.
const EARTH_ROTATION_AXIS = Cesium.Cartesian3.UNIT_Z;

// Sistemi di riferimento, nell'ordine in cui compaiono nell'interfaccia.
const REFERENCE_SYSTEMS = ["eci", "ecef"];

// Oggetto { eci, ecef } con il valore create(system) per ogni sistema.
function bySystem(create) {
    return Object.fromEntries(REFERENCE_SYSTEMS.map((system) => [system, create(system)]));
}

// Velocità di trascinamento ω × r di un punto in "position", solidale
// con un sistema che ruota con velocità angolare "omega" (vettore).
function dragVelocity(omega, position, result = new Cesium.Cartesian3()) {
    return Cesium.Cartesian3.cross(omega, position, result);
}

const scratchDrag = new Cesium.Cartesian3();

// Velocità relativa al sistema rotante: v - ω × r. "result" può
// coincidere con "velocity".
function relativeVelocity(omega, position, velocity, result = new Cesium.Cartesian3()) {
    const drag = dragVelocity(omega, position, scratchDrag);
    return Cesium.Cartesian3.subtract(velocity, drag, result);
}

// Accelerazione di Coriolis -2 ω × v_rel di un punto con velocità
// "relativeVelocity" rispetto al sistema rotante. "result" può
// coincidere con "relativeVelocity".
function coriolisAcceleration(omega, relativeVelocity, result = new Cesium.Cartesian3()) {
    Cesium.Cartesian3.cross(omega, relativeVelocity, result);
    return Cesium.Cartesian3.multiplyByScalar(result, -2, result);
}

// Angolo in gradi ricondotto all'intervallo [0°, 360°). Gli angoli già
// nell'intervallo restano identici (nessun errore di arrotondamento).
function normalizeDegrees(deg) {
    const r = deg % 360;
    const wrapped = r < 0 ? r + 360 : r;
    return wrapped >= 360 ? 0 : wrapped + 0; // "+ 0" trasforma -0 in 0
}

// --------------------------------------------------
// TERNA LOCALE EST-NORD-SU
// --------------------------------------------------

const scratchEast = new Cesium.Cartesian3();
const scratchNorth = new Cesium.Cartesian3();

// Rotazione dalla terna Est-Nord-Su alle coordinate cartesiane, data la
// verticale "up" (versore, di norma la normale locale del modello di
// Terra): le colonne sono Est, Nord, Su.
//   Est  = Z × Su (orizzontale, verso cui ruota la Terra);
//   Nord = Su × Est.
// Ai poli (Su parallelo a Z) Est non è definito: si usa l'Est del
// meridiano di longitudine "poleLongitudeDeg" [°], cioè il limite di
// Est avvicinandosi al polo lungo quel meridiano. Con longitudine 0° è
// la convenzione di Cesium, Est = +Y.
function enuRotation(up, poleLongitudeDeg = 0) {
    const C3 = Cesium.Cartesian3;
    const east = C3.cross(EARTH_ROTATION_AXIS, up, scratchEast);
    if (C3.magnitudeSquared(east) === 0) {
        const lon = Cesium.Math.toRadians(poleLongitudeDeg);
        C3.fromElements(-Math.sin(lon), Math.cos(lon), 0, east);
    }
    C3.normalize(east, east);
    const north = C3.cross(up, east, scratchNorth);

    const result = new Cesium.Matrix3();
    Cesium.Matrix3.setColumn(result, 0, east, result);
    Cesium.Matrix3.setColumn(result, 1, north, result);
    return Cesium.Matrix3.setColumn(result, 2, up, result);
}

// Versore ENU di azimuth [°] (in senso orario dal Nord) ed elevazione
// [°] (sopra l'orizzonte locale).
function directionEnu(azimuthDeg, elevationDeg) {
    const az = Cesium.Math.toRadians(azimuthDeg);
    const el = Cesium.Math.toRadians(elevationDeg);
    return new Cesium.Cartesian3(
        Math.cos(el) * Math.sin(az),
        Math.cos(el) * Math.cos(az),
        Math.sin(el)
    );
}

// ---------------------------------------------------- src/geometry/vectors.js
// ============================================================
// vectors.js — Operazioni sui vettori comuni a modello e vista, non
// fornite da Cesium. Solo funzioni pure, senza stato.
// ============================================================


// Punto a distanza "distance" (con segno) da "origin" lungo il versore
// "direction". "result" può coincidere con "direction", non con "origin".
function pointAlong(origin, direction, distance, result = new Cesium.Cartesian3()) {
    Cesium.Cartesian3.multiplyByScalar(direction, distance, result);
    return Cesium.Cartesian3.add(origin, result, result);
}

const scratchAlongNormal = new Cesium.Cartesian3();

// Componente di "vector" perpendicolare al versore "normal", cioè la
// sua proiezione sul piano tangente: vector - (vector · normal) normal.
// "result" può coincidere con "vector".
function tangentialComponent(vector, normal, result = new Cesium.Cartesian3()) {
    const along = Cesium.Cartesian3.dot(vector, normal);
    return Cesium.Cartesian3.subtract(
        vector, Cesium.Cartesian3.multiplyByScalar(normal, along, scratchAlongNormal), result
    );
}

// Colonne della matrice di rotazione "matrix": assi X, Y, Z (copie).
function matrixAxes(matrix) {
    return [0, 1, 2].map((i) => Cesium.Matrix3.getColumn(matrix, i, new Cesium.Cartesian3()));
}

// ---------------------------------------------------- src/model/cameraFraming.js
// ============================================================
// cameraFraming.js — Inquadratura iniziale: particella vista da
// sud-sud-est con la Terra intera nella vista.
//
// Funzioni pure, usate da Camera: della vista serve solo la tangente
// del semiangolo del campo visivo lungo la larghezza.
//
// La telecamera guarda il centro della sfera della particella da una
// direzione fissa nella terna locale Est-Nord-Su della posizione iniziale
// (EnuFrame della particella):
//   - azimuth CAMERA_AZIMUTH_DEG, in senso orario dal Nord;
//   - elevazione CAMERA_ELEVATION_DEG sopra l'orizzonte locale.
// Il vettore Up sta nel piano formato dalla direzione di vista e dalla
// normale alla superficie (nessun rollio): la verticale locale appare
// verticale sullo schermo.
//
// La distanza è quella per cui il disco terrestre occupa la frazione
// EARTH_WIDTH_FRACTION della larghezza della vista.
// ============================================================


const CAMERA_AZIMUTH_DEG = 150;    // Dal Nord, in senso orario [°]
const CAMERA_ELEVATION_DEG = 45;   // Sopra l'orizzonte locale [°]
const EARTH_WIDTH_FRACTION = 0.95; // Larghezza della Terra / larghezza della vista

// Frazione della larghezza della vista occupata dal diametro del disco
// terrestre, visto da "position" lungo "direction" con il vettore "up"
// (Infinity se la telecamera è troppo vicina).
//
// I bordi del disco sono dati dai due piani tangenti alla Terra che
// contengono la retta per la telecamera parallela a Up: nel piano
// (Destra, direzione) il centro della Terra sta all'angolo
// a = atan2(x, z) e i piani tangenti a a ± asin(R / distanza).
function earthWidthFraction(position, direction, up, tanHalfFovWidth) {
    const C3 = Cesium.Cartesian3;
    const right = C3.cross(direction, up, new C3());
    const toCenter = C3.negate(position, new C3());
    const x = C3.dot(toCenter, right);
    const z = C3.dot(toCenter, direction);
    const distance = Math.hypot(x, z);
    const radius = Cesium.Ellipsoid.WGS84.maximumRadius;
    if (distance <= radius) {
        return Infinity;
    }
    const a = Math.atan2(x, z);
    const b = Math.asin(radius / distance);
    if (a + b >= Math.PI / 2 || a - b <= -Math.PI / 2) {
        return Infinity;
    }
    return (Math.tan(a + b) - Math.tan(a - b)) / (2 * tanHalfFovWidth);
}

// Punto della semiretta target + d·offset (offset versore) alla distanza
// d a cui la Terra occupa EARTH_WIDTH_FRACTION della larghezza
// (bisezione: allontanandosi la Terra rimpicciolisce).
function positionForEarthWidth(target, offset, direction, up, tanHalfFovWidth) {
    const candidate = new Cesium.Cartesian3();
    // Vero se a "distance" la Terra occupa più della frazione voluta.
    function tooLarge(distance) {
        const fraction = earthWidthFraction(
            pointAlong(target, offset, distance, candidate), direction, up, tanHalfFovWidth
        );
        return fraction > EARTH_WIDTH_FRACTION;
    }

    let near = 0;
    let far = 1.0e7;
    while (tooLarge(far)) {
        far *= 2;
    }
    for (let i = 0; i < 50; i++) {
        const mid = 0.5 * (near + far);
        if (tooLarge(mid)) {
            near = mid;
        } else {
            far = mid;
        }
    }
    return pointAlong(target, offset, far);
}

// Posa { position, direction, up } che inquadra l'origine della terna
// locale "frame" (EnuFrame con origine nel centro della sfera della
// particella e asse Su lungo la normale locale), nel sistema del padre
// della terna (World o Terra, con origine nel centro della Terra).
function startPositionFraming(frame, tanHalfFovWidth) {
    const C3 = Cesium.Cartesian3;
    const target = frame.position;
    const normal = frame.axes[2];

    // Versore dalla particella verso la telecamera.
    const offset = frame.toCartesian(directionEnu(CAMERA_AZIMUTH_DEG, CAMERA_ELEVATION_DEG));
    C3.normalize(offset, offset);
    const direction = C3.negate(offset, new C3());

    // Up: componente della normale ortogonale alla direzione di vista.
    const up = tangentialComponent(normal, direction);
    C3.normalize(up, up);

    return {
        position: positionForEarthWidth(target, offset, direction, up, tanHalfFovWidth),
        direction: direction,
        up: up
    };
}

// ---------------------------------------------------- src/model/sceneNode.js
// ============================================================
// sceneNode.js — Nodo della gerarchia della scena.
//
// Ogni elemento del modello che corrisponde a un oggetto della scena
// discende da SceneNode. I nodi formano un albero con relazioni
// padre-figlio, costruito con addChild(); la radice è il nodo "World"
// (parent nullo), il cui sistema di coordinate è ECI.
//
// POSA
// Ogni nodo ha un proprio sistema di coordinate, la cui posa è espressa
// in quello del padre:
//   position     origine del sistema del nodo;
//   orientation  assi X, Y, Z del sistema del nodo (colonne, versori).
// Per difetto la posa è costante (identità: il sistema del nodo
// coincide con quello del padre). Le sottoclassi la rendono variabile
// nel tempo ridefinendo localPosition() o localOrientation(): la Terra
// ruota attorno all'asse di rotazione, una freccia segue la particella.
//
// Tutto il codice relativo alla posa sta qui: le sottoclassi usano
// positionIn()/axesIn() per esprimerla nel sistema di un altro nodo e
// setPose()/setPoseFrom() per impostarla.
// ============================================================


const UNIT_AXES = [Cesium.Cartesian3.UNIT_X, Cesium.Cartesian3.UNIT_Y, Cesium.Cartesian3.UNIT_Z];

class SceneNode {
    parent = null; // Nodo padre (null finché non è aggiunto, e per la radice)
    children = [];

    // Posa nel sistema del padre (vedi intestazione).
    position = new Cesium.Cartesian3();
    orientation = Cesium.Matrix3.clone(Cesium.Matrix3.IDENTITY);

    // --------------------------------------------------
    // GERARCHIA
    // --------------------------------------------------

    // Aggiunge "child" ai figli, togliendolo dal padre precedente.
    // Restituisce "child".
    addChild(child) {
        if (child.parent) {
            child.parent.removeChild(child);
        }
        child.parent = this;
        this.children.push(child);
        return child;
    }

    // Toglie "child" dai figli.
    removeChild(child) {
        const index = this.children.indexOf(child);
        if (index >= 0) {
            this.children.splice(index, 1);
            child.parent = null;
        }
    }

    // --------------------------------------------------
    // POSA NEL SISTEMA DEL PADRE
    // --------------------------------------------------

    // Assi X, Y, Z del nodo nel sistema del padre (copie).
    get axes() {
        return matrixAxes(this.orientation);
    }

    // Imposta la posa: origine "position" e assi "axes" ([X, Y, Z],
    // versori ortogonali), nel sistema del padre.
    setPose(position, axes) {
        Cesium.Cartesian3.clone(position, this.position);
        axes.forEach((axis, i) => Cesium.Matrix3.setColumn(this.orientation, i, axis, this.orientation));
    }

    // Imposta la posa da origine e assi espressi nel sistema del nodo
    // "node" all'istante "seconds". Senza padre, sono già nel sistema
    // del padre.
    setPoseFrom(node, position, axes, seconds) {
        const parent = this.parent;
        if (!parent) {
            this.setPose(position, axes);
            return;
        }
        this.setPose(
            node.pointTo(parent, seconds, position),
            axes.map((axis) => node.vectorTo(parent, seconds, axis))
        );
    }

    // Origine del nodo nel sistema del padre all'istante "seconds" [s
    // simulati]. Costante per difetto.
    localPosition(seconds, result = new Cesium.Cartesian3()) {
        return Cesium.Cartesian3.clone(this.position, result);
    }

    // Assi del nodo nel sistema del padre all'istante "seconds".
    // Costanti per difetto.
    localOrientation(seconds, result = new Cesium.Matrix3()) {
        return Cesium.Matrix3.clone(this.orientation, result);
    }

    // Matrice dalle coordinate del nodo a quelle del padre all'istante
    // "seconds".
    localTransform(seconds, result = new Cesium.Matrix4()) {
        return Cesium.Matrix4.fromRotationTranslation(
            this.localOrientation(seconds), this.localPosition(seconds), result
        );
    }

    // --------------------------------------------------
    // TRASFORMAZIONI TRA I SISTEMI DEI NODI
    // --------------------------------------------------

    // Matrice dalle coordinate del nodo a quelle della radice.
    worldTransform(seconds, result = new Cesium.Matrix4()) {
        const local = new Cesium.Matrix4();
        this.localTransform(seconds, result);
        for (let node = this.parent; node; node = node.parent) {
            Cesium.Matrix4.multiplyTransformation(node.localTransform(seconds, local), result, result);
        }
        return result;
    }

    // Matrice dalle coordinate del nodo a quelle del nodo "target"
    // (della stessa gerarchia) all'istante "seconds".
    transformTo(target, seconds, result = new Cesium.Matrix4()) {
        const toWorld = this.worldTransform(seconds, result);
        const fromWorld = Cesium.Matrix4.inverseTransformation(
            target.worldTransform(seconds), new Cesium.Matrix4()
        );
        return Cesium.Matrix4.multiplyTransformation(fromWorld, toWorld, result);
    }

    // Punto "point" (coordinate del nodo) nelle coordinate di "target".
    pointTo(target, seconds, point, result = new Cesium.Cartesian3()) {
        return Cesium.Matrix4.multiplyByPoint(this.transformTo(target, seconds), point, result);
    }

    // Vettore "vector" (coordinate del nodo) nelle coordinate di
    // "target": solo rotazione, senza traslazione.
    vectorTo(target, seconds, vector, result = new Cesium.Cartesian3()) {
        return Cesium.Matrix4.multiplyByPointAsVector(this.transformTo(target, seconds), vector, result);
    }

    // Origine del nodo nelle coordinate di "target" all'istante
    // "seconds".
    positionIn(target, seconds, result = new Cesium.Cartesian3()) {
        return this.pointTo(target, seconds, Cesium.Cartesian3.ZERO, result);
    }

    // Assi X, Y, Z del nodo nelle coordinate di "target" all'istante
    // "seconds" (copie).
    axesIn(target, seconds) {
        return UNIT_AXES.map((axis) => this.vectorTo(target, seconds, axis));
    }

    // Posa { position, axes } del nodo nelle coordinate di "target"
    // all'istante "seconds" (copie).
    poseIn(target, seconds) {
        return { position: this.positionIn(target, seconds), axes: this.axesIn(target, seconds) };
    }
}

// ---------------------------------------------------- src/model/camera.js
// ============================================================
// camera.js — Telecamera: punto di vista sulla scena.
//
// È un nodo della scena il cui sistema è quello della telecamera:
//   origine  posizione della telecamera;
//   asse X   direzione di vista;
//   asse Y   Up;
//   asse Z   destra (X × Y).
// La posa è costante nel sistema del padre:
//   figlia di World (Telecamera ECI): ferma nello spazio inerziale (la
//     Terra ruota sullo schermo);
//   figlia della Terra (Telecamera ECEF): solidale con la Terra (la
//     Terra appare immobile).
// expressedIn() la restituisce nelle coordinate di un altro nodo (per
// esempio la Terra, il sistema in cui Cesium disegna).
// ============================================================


class Camera extends SceneNode {
    // Diventa vero quando l'utente sposta la telecamera: da quel
    // momento l'inquadratura automatica non la tocca più.
    movedByUser = false;

    // Direzione di vista nel sistema del padre (versore, copia).
    get direction() {
        return this.axes[0];
    }

    // Up nel sistema del padre (versore, copia).
    get up() {
        return this.axes[1];
    }

    // Posa { position, direction, up } nelle coordinate del nodo "node"
    // all'istante "seconds" (copie).
    expressedIn(node, seconds) {
        const { position, axes: [direction, up] } = this.poseIn(node, seconds);
        return { position: position, direction: direction, up: up };
    }

    // Imposta la posa da una posa { position, direction, up } espressa
    // nelle coordinate del nodo "node" all'istante "seconds". Up viene
    // reso ortogonale alla direzione.
    setFrom(node, pose, seconds) {
        const C3 = Cesium.Cartesian3;
        const direction = C3.normalize(pose.direction, new C3());
        const right = C3.normalize(C3.cross(direction, pose.up, new C3()), new C3());
        const up = C3.cross(right, direction, new C3());
        this.setPoseFrom(node, pose.position, [direction, up, right], seconds);
    }

    // Inquadratura iniziale (vedi cameraFraming.js): l'origine della
    // terna locale "frame" (centro della sfera della particella) vista
    // da una direzione fissa nella terna, a t = 0.
    frameStartPosition(frame, tanHalfFovWidth) {
        this.setFrom(frame.parent, startPositionFraming(frame, tanHalfFovWidth), 0);
    }
}

// ---------------------------------------------------- src/model/earth.js
// ============================================================
// earth.js — Terra: nodo della scena e modelli di Terra usati da
// gravità e urti.
//
// Earth è il nodo della scena "Terra", figlio di World: il suo sistema
// di coordinate è ECEF, che ruota rispetto a World (ECI) attorno
// all'asse di rotazione. Contiene il modello di Terra attivo.
//
// Ogni modello è una strategia con la stessa forma:
//   gravity(position, result)            accelerazione [m/s²]
//   potential(position)                  potenziale [J/kg]
//   heightAboveSurface(position, normal) distanza con segno dalla
//       superficie lungo la sua normale (scritta in "normal");
//       undefined se non definita
//   pointAboveSurface(surfacePoint, height, result)
//       punto a "height" metri sopra "surfacePoint", lungo la normale
//   ellipsoidPoint(position, result)     punto dell'ellissoide WGS84
//       attraversato dalla normale locale di "position": ne dà la
//       latitudine geodetica e la longitudine; undefined se non definito
//
// La Terra sceglie il modello e la simulazione non contiene "if" sul
// tipo di Terra.
//
// TERRA SFERICA
// - Gravità: legge di gravitazione universale, a = -GM·r/|r|³.
// - Superficie: sfera di raggio EARTH_RADIUS, normale radiale, cioè
//   allineata alla gravità: una particella rimbalza sempre sulla stessa
//   verticale inerziale. La superficie differisce fino a ~21 km
//   dall'ellissoide WGS84 visualizzato da Cesium.
//
// TERRA ELLISSOIDALE (WGS84)
// - Gravità: massa puntiforme + termini zonali J2 e J4 dello
//   schiacciamento. Insieme alla forza centrifuga la superficie WGS84
//   risulta equipotenziale a meno dei termini successivi (J6, ~1e-8):
//   un corpo fermo rispetto alla Terra sulla superficie non "scivola"
//   verso l'equatore. Con il solo J2 lo scostamento era ~35 volte
//   maggiore.
// - Superficie: ellissoide WGS84, normale geodetica.
//
// Entrambe le superfici sono simmetriche attorno all'asse Z, quindi
// la loro forma in ECI non cambia con la rotazione terrestre.
// ============================================================


const GM = 3.986004418e14;              // G·M terrestre [m³/s²]
const EARTH_RADIUS = 6371008.8;          // Raggio medio (IUGG) [m]
const WGS84 = Cesium.Ellipsoid.WGS84;
const EQUATORIAL_RADIUS = WGS84.radii.x; // [m]
const J2 = 1.08262668e-3;                // Coefficiente zonale J2 (WGS84)
const J4 = -2.37091222e-6;               // Coefficiente zonale J4 (ellissoide normale WGS84)

// Polinomi di Legendre di grado 2 e 4 nel seno della latitudine
// geocentrica "s".
function legendre2(s) {
    return (3 * s * s - 1) / 2;
}

function legendre4(s) {
    const s2 = s * s;
    return (35 * s2 * s2 - 30 * s2 + 3) / 8;
}

const scratchSurfacePoint = new Cesium.Cartesian3();
const scratchSurfaceOffset = new Cesium.Cartesian3();

const SPHERICAL_EARTH = {
    // Massa puntiforme: a = -GM·r/|r|³.
    gravity(position, result) {
        const r2 = Cesium.Cartesian3.magnitudeSquared(position);
        return Cesium.Cartesian3.multiplyByScalar(position, -GM / (r2 * Math.sqrt(r2)), result);
    },

    // Potenziale della massa puntiforme: -GM/|r|.
    potential(position) {
        return -GM / Cesium.Cartesian3.magnitude(position);
    },

    // Distanza dalla sfera di raggio EARTH_RADIUS; normale radiale.
    heightAboveSurface(position, normalResult) {
        const r = Cesium.Cartesian3.magnitude(position);
        if (r === 0) {
            return undefined;
        }
        Cesium.Cartesian3.divideByScalar(position, r, normalResult);
        return r - EARTH_RADIUS;
    },

    // Punto sulla verticale radiale di "surfacePoint".
    pointAboveSurface(surfacePoint, height, result) {
        const up = Cesium.Cartesian3.normalize(surfacePoint, result);
        return Cesium.Cartesian3.multiplyByScalar(up, EARTH_RADIUS + height, result);
    },

    // Punto dell'ellissoide sulla verticale radiale di "position".
    ellipsoidPoint(position, result) {
        if (Cesium.Cartesian3.magnitudeSquared(position) === 0) {
            return undefined;
        }
        return WGS84.scaleToGeocentricSurface(position, result);
    }
};

const ELLIPSOIDAL_EARTH = {
    // Massa puntiforme corretta dai termini J2 e J4 (asse di simmetria
    // Z), con s = z/r e q = (Re/r)²:
    //   ax,y = a_pm · [1 + 3/2·J2·q·(1 - 5s²) - 5/8·J4·q²·(3 - 42s² + 63s⁴)]
    //   az   = a_pm · [1 + 3/2·J2·q·(3 - 5s²) - 5/8·J4·q²·(15 - 70s² + 63s⁴)]
    // (gradiente di potential(), verificato dai test).
    gravity(position, result) {
        SPHERICAL_EARTH.gravity(position, result);
        const r2 = Cesium.Cartesian3.magnitudeSquared(position);
        const q = (EQUATORIAL_RADIUS * EQUATORIAL_RADIUS) / r2;
        const s2 = (position.z * position.z) / r2;
        const s4 = s2 * s2;
        const j2 = 1.5 * J2 * q;
        const j4 = 0.625 * J4 * q * q;
        const horizontal = 1 + j2 * (1 - 5 * s2) - j4 * (3 - 42 * s2 + 63 * s4);
        result.x *= horizontal;
        result.y *= horizontal;
        result.z *= 1 + j2 * (3 - 5 * s2) - j4 * (15 - 70 * s2 + 63 * s4);
        return result;
    },

    // Potenziale con i termini J2 e J4:
    //   -GM/r · [1 - J2·(Re/r)²·P2(s) - J4·(Re/r)⁴·P4(s)].
    potential(position) {
        const r = Cesium.Cartesian3.magnitude(position);
        const s = position.z / r;
        const q = (EQUATORIAL_RADIUS / r) ** 2;
        return SPHERICAL_EARTH.potential(position) *
            (1 - J2 * q * legendre2(s) - J4 * q * q * legendre4(s));
    },

    // Distanza dall'ellissoide WGS84 lungo la normale geodetica.
    heightAboveSurface(position, normalResult) {
        const surface = WGS84.scaleToGeodeticSurface(position, scratchSurfacePoint);
        if (!Cesium.defined(surface)) {
            return undefined;
        }
        WGS84.geodeticSurfaceNormal(surface, normalResult);
        const offset = Cesium.Cartesian3.subtract(position, surface, scratchSurfaceOffset);
        return Cesium.Cartesian3.dot(offset, normalResult);
    },

    // Punto lungo la normale geodetica di "surfacePoint".
    pointAboveSurface(surfacePoint, height, result) {
        const surface = WGS84.scaleToGeodeticSurface(surfacePoint, scratchSurfacePoint);
        const normal = WGS84.geodeticSurfaceNormal(surface, result);
        return pointAlong(surface, normal, height, result);
    },

    // Punto dell'ellissoide sulla normale geodetica di "position".
    ellipsoidPoint(position, result) {
        return WGS84.scaleToGeodeticSurface(position, result);
    }
};

const scratchRotation = new Cesium.Quaternion();

// Nodo della scena "Terra" (sistema ECEF).
class Earth extends SceneNode {
    // Modello di Terra attivo: sfera (true) o ellissoide WGS84 con J2 e
    // J4 (false).
    spherical = true;

    #rotationAxis; // RotationAxis, fratello della Terra sotto World

    // "rotationAxis": asse attorno al quale ruota.
    constructor(rotationAxis) {
        super();
        this.#rotationAxis = rotationAxis;
    }

    // Modello di Terra attivo (SPHERICAL_EARTH o ELLIPSOIDAL_EARTH).
    get model() {
        return this.spherical ? SPHERICAL_EARTH : ELLIPSOIDAL_EARTH;
    }

    // Assi ECEF nel sistema di World (il padre): ruotati dell'angolo di
    // cui la Terra ha ruotato attorno all'asse. L'origine resta nel
    // centro della Terra.
    localOrientation(seconds, result = new Cesium.Matrix3()) {
        const axis = this.#rotationAxis;
        Cesium.Quaternion.fromAxisAngle(axis.direction, axis.angle(seconds), scratchRotation);
        return Cesium.Matrix3.fromQuaternion(scratchRotation, result);
    }
}

// ---------------------------------------------------- src/model/arrow.js
// ============================================================
// arrow.js — Freccia: grandezza vettoriale di una particella (per
// esempio la velocità), disegnata nel centro della sua sfera.
//
// È un nodo della scena: il padre stabilisce rispetto a quale sistema
// è misurata la grandezza (World: spazio inerziale, Terra: ECEF).
// L'origine del nodo segue il centro della sfera della particella; gli
// assi sono quelli del padre. La grandezza è calcolata dallo stato
// corrente della particella con la funzione "quantity(state, result)",
// che restituisce le componenti nelle coordinate della particella (ECI).
// ============================================================


class Arrow extends SceneNode {
    #particle; // Particella di cui la freccia rappresenta la grandezza
    #quantity; // (state, result) => componenti nelle coordinate della particella

    // "particle": particella, letta a ogni richiesta; "quantity":
    // funzione che ne ricava la grandezza.
    constructor(particle, quantity) {
        super();
        this.#particle = particle;
        this.#quantity = quantity;
    }

    // Origine nel sistema del padre: centro della sfera della particella
    // nello stato corrente.
    localPosition(seconds, result = new Cesium.Cartesian3()) {
        const particle = this.#particle;
        return particle.pointTo(this.parent, seconds, particle.state.sphereCenter, result);
    }

    // Componenti nelle coordinate della freccia, all'istante "seconds"
    // dello stato corrente della particella.
    value(seconds, result = new Cesium.Cartesian3()) {
        const particle = this.#particle;
        this.#quantity(particle.state, result);
        return particle.vectorTo(this, seconds, result, result);
    }

    // Origine e vettore nelle coordinate del nodo "node" all'istante
    // "seconds" (copie).
    expressedIn(node, seconds) {
        return {
            position: this.positionIn(node, seconds),
            vector: this.vectorTo(node, seconds, this.value(seconds))
        };
    }
}

// ---------------------------------------------------- src/model/enuFrame.js
// ============================================================
// enuFrame.js — Terna Est-Nord-Su con origine in un punto.
// L'asse Su è la normale locale del modello di Terra: radiale per la
// Terra sferica, geodetica per quella ellissoidale.
//
// È un nodo della scena il cui sistema è la terna stessa: origine e
// assi Est, Nord, Su sono la posa del nodo, costante nel sistema del
// padre. Quindi la terna:
//   figlia di World (terna locale assoluta): resta ferma nello spazio
//     inerziale e, vista dalla Terra, ruota all'indietro dell'angolo di
//     rotazione terrestre;
//   figlia della Terra (terna locale relativa): resta solidale con la
//     Terra.
//
// toCartesian/toLocal convertono un vettore tra componenti nella terna
// e coordinate cartesiane del sistema del padre.
// ============================================================


class EnuFrame extends SceneNode {
    #scratchTranspose = new Cesium.Matrix3();

    // Porta l'origine in "origin" e orienta gli assi verso Est, Nord e
    // Su, con Su lungo il versore "up" (la normale locale del modello di
    // Terra nel punto). "origin" e "up" sono nelle coordinate del nodo
    // "source" all'istante "seconds" (senza "source": già nel sistema
    // del padre). Ai poli Est è quello del meridiano di longitudine
    // "poleLongitudeDeg" (vedi enuRotation).
    placeAt(origin, up, source, seconds = 0, poleLongitudeDeg = 0) {
        const axes = matrixAxes(enuRotation(up, poleLongitudeDeg));
        if (source) {
            this.setPoseFrom(source, origin, axes, seconds);
        } else {
            this.setPose(origin, axes);
        }
    }

    // Componenti E, N, U di un vettore -> coordinate cartesiane nel
    // sistema del padre.
    toCartesian(local, result = new Cesium.Cartesian3()) {
        return Cesium.Matrix3.multiplyByVector(this.orientation, local, result);
    }

    // Coordinate cartesiane di un vettore nel sistema del padre ->
    // componenti E, N, U.
    toLocal(vector, result = new Cesium.Cartesian3()) {
        const transpose = Cesium.Matrix3.transpose(this.orientation, this.#scratchTranspose);
        return Cesium.Matrix3.multiplyByVector(transpose, vector, result);
    }
}

// ---------------------------------------------------- src/model/controlHandle.js
// ============================================================
// controlHandle.js — Parte comune alle maniglie che modificano una
// grandezza controllata trascinandole nella scena: CartesianHandle e
// SphericalHandle (vedi HANDLE_CONTROL.md).
//
// È la terna di riferimento della grandezza (EnuFrame), posizionata con
// placeAt() da chi possiede la maniglia. Opera in una modalità alla
// volta, una per coordinata della grandezza; senza modalità (null) non è
// in uso.
//
// Le sottoclassi danno la coordinata modificata da ogni modalità e possono
// ridefinire isModeAllowed, hasExtent e variation.
// ============================================================


class ControlHandle extends EnuFrame {
    target; // Grandezza controllata (ControlledQuantity)
    modes;  // Modalità, nell'ordine delle figure rossa, verde e blu
    size;   // Dimensione della maniglia [m]

    #coordinateNames; // { modalità: nome della coordinata di "target" }
    #mode = null;
    #dragStart; // Coordinate all'inizio del trascinamento

    // "coordinateNames": coordinata modificata da ogni modalità, nell'ordine
    // delle figure rossa, verde e blu.
    constructor(target, coordinateNames, size) {
        super();
        this.target = target;
        this.modes = Object.keys(coordinateNames);
        this.size = size;
        this.#coordinateNames = coordinateNames;
    }

    // Modalità attiva (una di "modes") o null.
    get mode() {
        return this.#mode;
    }

    // Vero se la modalità "mode" si può attivare; null (nessuna
    // modalità) sempre.
    isModeAllowed(mode) {
        return mode === null || this.modes.includes(mode);
    }

    // Imposta la modalità "mode" (ignorata se non ammessa). Un cambio di
    // modalità conclude il trascinamento in corso.
    setMode(mode) {
        if (mode !== this.#mode && this.isModeAllowed(mode)) {
            this.#mode = mode;
            this.endDrag();
        }
    }

    // Vero se le figure della maniglia hanno estensione, cioè si possono
    // disegnare.
    get hasExtent() {
        return true;
    }

    // --------------------------------------------------
    // TRASCINAMENTO
    // --------------------------------------------------

    // Vero durante un trascinamento.
    get dragging() {
        return this.#dragStart !== undefined;
    }

    // Inizia il trascinamento nella modalità attiva: memorizza le
    // coordinate a cui si sommano gli spostamenti (vedi drag).
    beginDrag() {
        this.#dragStart = this.#mode === null ? undefined : this.target.coordinates;
    }

    // Sposta la grandezza di "offset" dall'inizio del trascinamento nella
    // modalità attiva: gradi sugli angoli, metri sulle lunghezze.
    drag(offset) {
        if (this.dragging) {
            const name = this.#coordinateNames[this.#mode];
            this.target.change({ [name]: this.#dragStart[name] + this.variation(offset) });
        }
    }

    // Variazione della coordinata della modalità attiva, nella sua unità,
    // per uno spostamento "offset" (vedi drag).
    variation(offset) {
        return offset;
    }

    // Conclude il trascinamento.
    endDrag() {
        this.#dragStart = undefined;
    }
}

// ---------------------------------------------------- src/model/cartesianHandle.js
// ============================================================
// cartesianHandle.js — Maniglia cartesiana: modifica un punto
// controllato trascinandola nella scena (vedi CARTESIAN_CONTROL.md).
//
// È la terna di riferimento del punto: la sua origine è il punto stesso
// o un punto solidale con esso. Modalità (vedi ControlHandle):
//   "longitude" trascinamento lungo il parallelo, non ai poli;
//   "latitude"  trascinamento lungo il meridiano;
//   "altitude"  trascinamento lungo l'asse Z (Su).
// ============================================================


// Coordinata di ogni modalità, nell'ordine delle figure rossa, verde e blu
// (assi X, Y, Z).
const CARTESIAN_HANDLE_COORDINATES = {
    longitude: "longitudeDeg",
    latitude: "latitudeDeg",
    altitude: "altitude"
};

class CartesianHandle extends ControlHandle {
    // "point": punto controllato (ControlledPoint);
    // "size": dimensione della maniglia [m].
    constructor(point, size) {
        super(point, CARTESIAN_HANDLE_COORDINATES, size);
    }

    // La longitudine non si modifica ai poli.
    isModeAllowed(mode) {
        return super.isModeAllowed(mode) && !(mode === "longitude" && this.target.atPole);
    }
}

// ---------------------------------------------------- src/model/controlledQuantity.js
// ============================================================
// controlledQuantity.js — Parte comune alle grandezze modificate da un
// controllo con maniglia: ControlledPoint e ControlledVector (vedi
// HANDLE_CONTROL.md).
//
// Conserva le coordinate della grandezza, sempre valide. Le regole di
// validità, comuni ai campi del pannello e alla maniglia, sono definite
// da ogni sottoclasse:
//   validated(coordinates)  coordinate valide ricavate da "coordinates"
//                           (complete); le coordinate precedenti si
//                           leggono ancora dalla grandezza.
// ============================================================

class ControlledQuantity {
    #coordinates;
    #onChange;

    // "defaults": valore predefinito di ogni coordinata;
    // "coordinates": coordinate iniziali, anche solo alcune;
    // "onChange()": chiamata a ogni successiva modifica fatta con change().
    constructor(defaults, coordinates, onChange = () => {}) {
        this.#coordinates = defaults;
        this.assign(coordinates);
        this.#onChange = onChange;
    }

    // Copia delle coordinate.
    get coordinates() {
        return { ...this.#coordinates };
    }

    // Modifica dell'utente di una o più coordinate: "changes" contiene
    // quelle da cambiare.
    change(changes) {
        this.assign(changes);
        this.#onChange();
    }

    // Come change(), ma senza chiamare onChange(): per i valori ricalcolati
    // dal modello.
    assign(changes) {
        this.#coordinates = this.validated({ ...this.#coordinates, ...changes });
    }
}

// ---------------------------------------------------- src/model/controlledPoint.js
// ============================================================
// controlledPoint.js — Punto controllato da un controllo cartesiano
// (vedi CARTESIAN_CONTROL.md).
//
// È un punto geografico dato da latitudine e longitudine geodetiche
// WGS84 e quota sopra la superficie terrestre.
// ============================================================


// Vero se "latitudeDeg" è la latitudine di un polo.
function isPoleLatitude(latitudeDeg) {
    return Math.abs(latitudeDeg) === 90;
}

class ControlledPoint extends ControlledQuantity {
    // "coordinates" e "onChange": vedi ControlledQuantity.
    constructor(coordinates = {}, onChange) {
        super({ latitudeDeg: 0, longitudeDeg: 0, altitude: 0 }, coordinates, onChange);
    }

    // Latitudine limitata a [-90°, +90°], longitudine ricondotta a
    // [0°, 360°), quota non negativa. Ai poli la longitudine non cambia.
    validated({ latitudeDeg, longitudeDeg, altitude }) {
        const latitude = Cesium.Math.clamp(latitudeDeg, -90, 90);
        return {
            latitudeDeg: latitude,
            longitudeDeg: isPoleLatitude(latitude) ? this.longitudeDeg : normalizeDegrees(longitudeDeg),
            altitude: Math.max(0, altitude)
        };
    }

    // Latitudine [°], in [-90°, +90°].
    get latitudeDeg() {
        return this.coordinates.latitudeDeg;
    }

    // Longitudine [°], in [0°, 360°).
    get longitudeDeg() {
        return this.coordinates.longitudeDeg;
    }

    // Quota [m], non negativa.
    get altitude() {
        return this.coordinates.altitude;
    }

    // Vero se il punto è a uno dei poli: lì la longitudine non si può
    // modificare.
    get atPole() {
        return isPoleLatitude(this.latitudeDeg);
    }

    // Punto dell'ellissoide WGS84 con questa latitudine e longitudine, in
    // ECEF (copia).
    get surfacePointECEF() {
        return Cesium.Cartesian3.fromDegrees(this.longitudeDeg, this.latitudeDeg, 0, Cesium.Ellipsoid.WGS84);
    }
}

// ---------------------------------------------------- src/model/controlledVector.js
// ============================================================
// controlledVector.js — Vettore controllato da un controllo sferico
// (vedi SPHERICAL_CONTROL.md).
//
// È dato da modulo, azimuth ed elevazione in una terna Est-Nord-Su.
// L'unità del modulo è scelta da chi lo crea.
// ============================================================


// Componenti più piccole di così non definiscono una direzione.
const MIN_DIRECTION_COMPONENT = 1e-9;

class ControlledVector extends ControlledQuantity {
    // "coordinates" e "onChange": vedi ControlledQuantity.
    constructor(coordinates = {}, onChange) {
        super({ magnitude: 0, azimuthDeg: 0, elevationDeg: 0 }, coordinates, onChange);
    }

    // Modulo non negativo, azimuth ricondotto a [0°, 360°), elevazione
    // limitata a [-90°, +90°].
    validated({ magnitude, azimuthDeg, elevationDeg }) {
        return {
            magnitude: Math.max(0, magnitude),
            azimuthDeg: normalizeDegrees(azimuthDeg),
            elevationDeg: Cesium.Math.clamp(elevationDeg, -90, 90)
        };
    }

    // Modulo, non negativo.
    get magnitude() {
        return this.coordinates.magnitude;
    }

    // Azimuth [°], in senso orario dal Nord, in [0°, 360°).
    get azimuthDeg() {
        return this.coordinates.azimuthDeg;
    }

    // Elevazione sopra l'orizzonte locale [°], in [-90°, +90°].
    get elevationDeg() {
        return this.coordinates.elevationDeg;
    }

    // Componenti Est, Nord, Su del vettore, nell'unità del modulo.
    get components() {
        const direction = directionEnu(this.azimuthDeg, this.elevationDeg);
        return Cesium.Cartesian3.multiplyByScalar(direction, this.magnitude, direction);
    }

    // Ricalcola le coordinate dalle componenti Est, Nord, Su "local". Non
    // è una modifica dell'utente: non chiama onChange(). Se la direzione
    // è indefinita (vettore nullo o verticale) si conservano gli angoli
    // precedenti.
    setComponents(local) {
        const magnitude = Cesium.Cartesian3.magnitude(local);
        const changes = { magnitude: magnitude };
        if (magnitude >= MIN_DIRECTION_COMPONENT) {
            changes.elevationDeg = Cesium.Math.toDegrees(Cesium.Math.asinClamped(local.z / magnitude));
            if (Math.hypot(local.x, local.y) > MIN_DIRECTION_COMPONENT) {
                changes.azimuthDeg = Cesium.Math.toDegrees(Math.atan2(local.x, local.y));
            }
        }
        this.assign(changes);
    }
}

// ---------------------------------------------------- src/model/sphericalHandle.js
// ============================================================
// sphericalHandle.js — Maniglia sferica: modifica un vettore
// controllato trascinandola nella scena (vedi SPHERICAL_CONTROL.md).
//
// È la terna di riferimento del vettore, che è rappresentato a partire
// dalla sua origine. Modalità (vedi ControlHandle):
//   "magnitude" trascinamento lungo la retta del vettore;
//   "azimuth"   trascinamento attorno all'asse Z (Su);
//   "elevation" trascinamento nel piano verticale del vettore.
// ============================================================


// Coordinata di ogni modalità, nell'ordine delle figure rossa, verde e blu.
const SPHERICAL_HANDLE_COORDINATES = {
    magnitude: "magnitude",
    azimuth: "azimuthDeg",
    elevation: "elevationDeg"
};

class SphericalHandle extends ControlHandle {
    scale; // Scala del vettore: metri nella scena per unità del modulo

    // "vector": vettore controllato (ControlledVector);
    // "size": dimensione della maniglia [m].
    constructor(vector, size, scale) {
        super(vector, SPHERICAL_HANDLE_COORDINATES, size);
        this.scale = scale;
    }

    // Lunghezza con cui il vettore è rappresentato nella scena [m].
    get length() {
        return this.target.magnitude * this.scale;
    }

    // Con modulo nullo le figure si riducono all'origine.
    get hasExtent() {
        return this.length > 0;
    }

    // Per il modulo "offset" sono i metri percorsi dall'estremità del
    // vettore, da riportare nell'unità del modulo.
    variation(offset) {
        return this.mode === "magnitude" ? offset / this.scale : offset;
    }
}

// ---------------------------------------------------- src/model/trajectory.js
// ============================================================
// trajectory.js — Traiettoria del centro della sfera di una particella.
//
// È un nodo della scena: sequenza delle posizioni registrate a ogni
// istante raggiunto dalla simulazione, nelle coordinate del nodo, che
// coincidono con quelle del padre:
//   figlia di World (traiettoria assoluta): ferma nello spazio inerziale;
//   figlia della Terra (traiettoria relativa): solidale con la Terra.
// ============================================================


const TRAJECTORY_MIN_DISTANCE = 10; // [m] evita vertici coincidenti

class Trajectory extends SceneNode {
    // Posizioni registrate (Cartesian3, nelle coordinate del nodo), in
    // ordine di tempo.
    points = [];

    // Cresce a ogni clear(): chi disegna la traiettoria capisce che
    // deve ricominciare anche se nel frattempo sono stati aggiunti
    // nuovi punti.
    revision = 0;

    // Aggiunge una copia di "position" (coordinate del nodo), se dista
    // almeno TRAJECTORY_MIN_DISTANCE dall'ultimo punto.
    addPoint(position) {
        const last = this.points[this.points.length - 1];
        if (last && Cesium.Cartesian3.distance(last, position) < TRAJECTORY_MIN_DISTANCE) {
            return;
        }
        this.points.push(Cesium.Cartesian3.clone(position));
    }

    // Svuota la traiettoria.
    clear() {
        this.points = [];
        this.revision++;
    }
}

// ---------------------------------------------------- src/model/particle.js
// ============================================================
// particle.js — Modello di una particella: punto materiale soggetto
// alla gravità che rimbalza elasticamente sulla Terra.
//
// Il baricentro della particella è il suo punto di contatto con la
// superficie: la dinamica (posizione, velocità, quota, urti) riguarda
// solo quel punto. La particella è disegnata come una sfera di raggio
// "radius" appoggiata sul punto, con il centro lungo la verticale
// locale del modello di Terra; frecce, terne e traiettorie sono
// riferite al centro della sfera.
//
// Perché il punto di contatto e non il centro della sfera: una
// particella ferma rispetto alla Terra resta ferma solo se il suo
// baricentro si muove su una superficie equipotenziale della gravità
// efficace. La superficie del modello di Terra lo è; la superficie
// parallela a 125 km di quota, su cui starebbe il centro della sfera,
// no (la verticale si incurva con la quota) e la particella
// scivolerebbe verso l'equatore.
//
// È un nodo della scena, figlio di World (vedi Simulation): le sue
// coordinate sono ECI.
//
// Contiene ciò che appartiene alla singola particella:
//   - raggio della sfera disegnata;
//   - condizioni iniziali (posizione iniziale, velocità) con le loro
//     regole di validità (ControlledPoint, ControlledVector);
//   - stato iniziale e stato corrente, in ECI;
//   - grandezze derivate (quota, centro della sfera, energia);
//   - frecce della velocità assoluta e relativa;
//   - freccia della componente orizzontale dell'accelerazione di
//     Coriolis;
//   - terne locali assoluta e relativa nella posizione iniziale;
//   - maniglie della posizione iniziale e della velocità iniziale;
//   - traiettorie assoluta e relativa del centro della sfera.
// Frecce, terne, maniglie e traiettorie sono nodi della scena che
// Simulation appende a World (assoluti, chiave "eci") o alla Terra
// (relativi, chiave "ecef", la freccia di Coriolis e la maniglia della
// posizione), non alla particella: la particella li conserva come
// riferimenti.
//
// Ciò che è comune a tutte le particelle (modello di Terra, tempo,
// integrazione) è in Simulation. Il modello di Terra viene passato ai
// metodi che ne dipendono.
//
// Le modifiche delle condizioni iniziali hanno effetto alla successiva
// chiamata di reset(earthModel) (Simulation.reset()).
// ============================================================


const DEFAULT_PARTICLE_RADIUS = 125000; // [m] raggio della sfera disegnata

// Scala con cui le velocità sono rappresentate nella scena (frecce e
// maniglie): lunghezza pari allo spazio percorso in 600 s a velocità
// costante (es. 1 km/s -> 600 km).
const VELOCITY_METERS_PER_MS = 600; // [m per m/s]

// Posizione iniziale predefinita; latitudine e longitudine sono
// usate finché il browser non fornisce la posizione geografica del PC.
const DEFAULT_START_POSITION = { latitudeDeg: 45.0, longitudeDeg: 7.1, altitude: 0 };

class Particle extends SceneNode {
    // Raggio della sfera con cui la particella è disegnata [m]: non
    // entra nella dinamica.
    radius;

    // Posizione iniziale del baricentro (condizione iniziale): punto
    // controllato dal controllo cartesiano della sezione "Posizione iniziale".
    startPosition = new ControlledPoint(DEFAULT_START_POSITION);

    // Velocità iniziali, con modulo in km/h, nella terna Est-Nord-Su
    // della posizione iniziale: vettori controllati dai controlli
    // della sezione "Velocità iniziale".
    //   "eci":  velocità assoluta, rispetto allo spazio inerziale;
    //   "ecef": velocità relativa, rispetto alla Terra.
    // L'ultima modificata è quella "di riferimento" (velocityMaster):
    // l'altra viene ricalcolata da questa.
    velocityMaster = "ecef";

    velocity = bySystem((system) => new ControlledVector({}, () => {
        this.velocityMaster = system;
    }));

    // Stato iniziale del baricentro e centro iniziale della sfera
    // (a t = 0 ECI ed ECEF coincidono).
    initial = {
        position: new Cesium.Cartesian3(),
        velocity: bySystem(() => new Cesium.Cartesian3()), // Assoluta (eci) e relativa (ecef), in ECI
        sphereCenter: new Cesium.Cartesian3(),
        normal: new Cesium.Cartesian3() // Normale locale nella posizione iniziale
    };

    // Stato corrente, in ECI.
    state = {
        position: new Cesium.Cartesian3(),     // Baricentro
        velocity: new Cesium.Cartesian3(),     // Velocità del baricentro
        altitude: 0,                           // Quota del baricentro [m]
        normal: new Cesium.Cartesian3(),       // Normale locale nel baricentro (nulla se non definita)
        sphereCenter: new Cesium.Cartesian3()  // Centro della sfera disegnata
    };

    // Velocità corrente: assoluta (eci) e relativa (ecef), disegnate
    // nel centro della sfera.
    velocityArrows;

    // Componente orizzontale (perpendicolare alla normale locale)
    // dell'accelerazione di Coriolis corrente -2 ω × v_rel, disegnata nel
    // centro della sfera (figlia della Terra).
    coriolisArrow;

    // Terne locali assoluta (eci) e relativa (ecef), con origine nel
    // centro della sfera a t = 0.
    startFrames;

    // Maniglia della posizione iniziale: stessa posa della terna locale
    // relativa, dimensione pari al raggio della sfera.
    positionHandle;

    // Maniglie della velocità iniziale assoluta (eci) e relativa (ecef):
    // stessa posa della terna locale corrispondente, dimensione pari al
    // raggio della sfera.
    velocityHandles;

    // Traiettorie assoluta (eci) e relativa (ecef): posizioni del centro
    // della sfera dall'inizio della simulazione.
    trajectories;

    #rotationAxis; // Asse di rotazione terrestre (velocità di trascinamento)
    #scratchPoint = new Cesium.Cartesian3();

    // "rotationAxis": asse di rotazione terrestre (RotationAxis);
    // "radius": raggio della sfera disegnata [m].
    constructor(rotationAxis, radius = DEFAULT_PARTICLE_RADIUS) {
        super();
        this.#rotationAxis = rotationAxis;
        this.radius = radius;
        // Grandezze delle frecce, in coordinate ECI: velocità assoluta v
        // e relativa alla Terra v - ω × r.
        const quantities = {
            eci: (state, result) => Cesium.Cartesian3.clone(state.velocity, result),
            ecef: (state, result) => rotationAxis.relativeVelocity(state.position, state.velocity, result)
        };
        this.velocityArrows = bySystem((system) => new Arrow(this, quantities[system]));
        this.coriolisArrow = new Arrow(this, (state, result) => {
            const coriolis = rotationAxis.coriolisAcceleration(state.position, state.velocity, result);
            return tangentialComponent(coriolis, state.normal, coriolis);
        });
        this.startFrames = bySystem(() => new EnuFrame());
        this.positionHandle = new CartesianHandle(this.startPosition, radius);
        this.velocityHandles = bySystem((system) => new SphericalHandle(
            this.velocity[system], radius, VELOCITY_METERS_PER_MS / KMH_PER_MS
        ));
        this.trajectories = bySystem(() => new Trajectory());
    }

    // --------------------------------------------------
    // STATO
    // --------------------------------------------------

    // Calcola lo stato iniziale sul modello di Terra "earthModel", vi riporta
    // lo stato corrente e fa ripartire le traiettorie.
    reset(earthModel) {
        const C3 = Cesium.Cartesian3;
        const initial = this.initial;

        // Baricentro nella posizione iniziale: alla sua quota, lungo
        // la normale alla superficie del modello sotto latitudine e
        // longitudine (a t = 0 le coordinate ECEF coincidono con quelle
        // ECI della particella).
        const start = this.startPosition;
        earthModel.pointAboveSurface(start.surfacePointECEF, start.altitude, initial.position);
        C3.clone(initial.position, this.state.position);
        this.updateDerivedState(earthModel);
        C3.clone(this.state.sphereCenter, initial.sphereCenter);

        // Terne e maniglie con origine nel centro della sfera e asse Su
        // lungo la normale locale del modello di Terra; ai poli Est è
        // quello del meridiano della longitudine iniziale.
        C3.clone(this.state.normal, initial.normal);
        [
            ...Object.values(this.startFrames),
            this.positionHandle,
            ...Object.values(this.velocityHandles)
        ].forEach((frame) => {
            frame.placeAt(initial.sphereCenter, initial.normal, this, 0, start.longitudeDeg);
        });
        this.#computeInitialVelocity();
        C3.clone(initial.velocity.eci, this.state.velocity);

        Object.values(this.trajectories).forEach((trajectory) => trajectory.clear());
        this.recordTrajectory(0);
    }

    // Aggiunge il centro corrente della sfera (istante "seconds") alle
    // traiettorie, nelle coordinate di ciascuna.
    recordTrajectory(seconds) {
        Object.values(this.trajectories).forEach((trajectory) => {
            trajectory.addPoint(this.pointTo(trajectory, seconds, this.state.sphereCenter, this.#scratchPoint));
        });
    }

    // Distanza con segno del baricentro dalla superficie, lungo la
    // normale (scritta in "normalResult"); undefined se non definita.
    clearance(earthModel, normalResult) {
        return earthModel.heightAboveSurface(this.state.position, normalResult);
    }

    // Aggiorna le grandezze derivate dalla posizione del baricentro:
    // quota (0 se non definita), normale locale (nulla se non definita) e
    // centro della sfera, a un raggio dal baricentro lungo la verticale
    // locale.
    updateDerivedState(earthModel) {
        const state = this.state;
        const normal = state.normal;
        const h = this.clearance(earthModel, normal);
        state.altitude = Cesium.defined(h) ? h : 0;
        if (!Cesium.defined(h)) {
            Cesium.Cartesian3.clone(Cesium.Cartesian3.ZERO, normal);
            Cesium.Cartesian3.clone(state.position, state.sphereCenter);
            return;
        }
        pointAlong(state.position, normal, this.radius, state.sphereCenter);
    }

    // Energia meccanica specifica nel sistema ECI [J/kg]: si conserva
    // durante il moto (utile per verificare l'integrazione).
    mechanicalEnergy(earthModel) {
        return 0.5 * Cesium.Cartesian3.magnitudeSquared(this.state.velocity) +
            earthModel.potential(this.state.position);
    }

    // A t = 0 le due velocità sono legate da
    // v_ECI = v_ECEF + ω × r, con ω × r velocità di trascinamento nel
    // baricentro. La velocità di riferimento (velocityMaster) determina
    // l'altra. Richiede le terne già posizionate (placeAt): i loro assi
    // Est, Nord, Su sono quelli della posizione iniziale.
    #computeInitialVelocity() {
        const C3 = Cesium.Cartesian3;
        const frame = this.startFrames.eci; // Sistema del padre della terna = ECI
        const { velocity } = this.initial;
        const master = this.velocityMaster;
        const other = master === "eci" ? "ecef" : "eci";
        const drag = this.#rotationAxis.dragVelocity(this.initial.position);

        frame.toCartesian(this.velocity[master].components, velocity[master]);
        C3.divideByScalar(velocity[master], KMH_PER_MS, velocity[master]);
        if (master === "ecef") {
            C3.add(velocity.ecef, drag, velocity.eci);
        } else {
            C3.subtract(velocity.eci, drag, velocity.ecef);
        }
        const otherLocal = frame.toLocal(velocity[other]);
        this.velocity[other].setComponents(C3.multiplyByScalar(otherLocal, KMH_PER_MS, otherLocal));
    }
}

// ---------------------------------------------------- src/model/rotationAxis.js
// ============================================================
// rotationAxis.js — Asse di rotazione terrestre, figlio di World.
//
// Unica definizione della rotazione terrestre: la Terra ruota attorno
// a questo asse (vedi Earth); velocità di trascinamento, velocità
// relativa e accelerazione di Coriolis si calcolano da qui. La direzione
// è l'asse Z del nodo (posa identità: asse Z di World, verso il Polo
// Nord).
// ============================================================


const OMEGA = 7.292115e-5; // Velocità angolare terrestre [rad/s]

class RotationAxis extends SceneNode {
    angularVelocity = OMEGA; // [rad/s]

    // Versore dell'asse nel sistema del padre (copia).
    get direction() {
        return this.axes[2];
    }

    // Vettore velocità angolare ω nel sistema del padre [rad/s].
    get omega() {
        return Cesium.Cartesian3.multiplyByScalar(this.direction, this.angularVelocity, new Cesium.Cartesian3());
    }

    // Angolo di cui la Terra ha ruotato dopo "seconds" secondi simulati.
    angle(seconds) {
        return this.angularVelocity * seconds;
    }

    // Velocità di trascinamento ω × r di un punto solidale con la Terra
    // in "position" (sistema del padre).
    dragVelocity(position, result) {
        return dragVelocity(this.omega, position, result);
    }

    // Velocità relativa alla Terra v - ω × r di un punto in "position"
    // con velocità "velocity" (sistema del padre).
    relativeVelocity(position, velocity, result) {
        return relativeVelocity(this.omega, position, velocity, result);
    }

    // Accelerazione di Coriolis -2 ω × v_rel di un punto in "position"
    // con velocità "velocity" (sistema del padre).
    coriolisAcceleration(position, velocity, result) {
        const omega = this.omega;
        const relative = relativeVelocity(omega, position, velocity, result);
        return coriolisAcceleration(omega, relative, relative);
    }
}

// ---------------------------------------------------- src/model/simulation.js
// ============================================================
// simulation.js — Modello: particella che si muove attorno alla
// Terra in rotazione.
//
// Contiene ciò che è comune a tutte le particelle: la gerarchia della
// scena, il tempo simulato, l'integrazione e gli urti. Lo stato e le
// condizioni iniziali di ogni particella sono in Particle; i metodi di
// integrazione ricevono la particella su cui agire.
//
// Gerarchia della scena (padre -> figli, vedi SceneNode):
//   World (radice, coordinate ECI)
//     -> Terra (coordinate ECEF, contiene il modello di Terra attivo)
//          -> terna locale relativa, traiettoria relativa,
//             freccia della velocità relativa,
//             freccia dell'accelerazione di Coriolis, maniglia della
//             posizione, maniglia della velocità relativa, Telecamera ECEF
//     -> asse di rotazione
//     -> particella
//     -> terna locale assoluta, traiettoria assoluta,
//        freccia della velocità assoluta, maniglia della velocità
//        assoluta, Telecamera ECI
// Le telecamere non partecipano alla dinamica.
//
// Non dipende dal livello di presentazione (né Viewer, né DOM, né
// orologio di Cesium): usa solo le classi matematiche di Cesium, quindi
// funziona sia nel browser sia in Node, dove la provano i test unitari.
//
// - Dinamica calcolata nel sistema inerziale ECI.
// - Integrazione Velocity Verlet a passo variabile (<= MAX_PHYSICS_STEP)
//   con ricerca dell'istante esatto di contatto.
// - Urto elastico e senza attrito lungo la normale della superficie del
//   modello di Terra scelto (vedi earth.js).
// ============================================================


const MAX_PHYSICS_STEP = 0.5;  // Passo massimo di integrazione [s]
const MAX_SUBSTEPS = 20000;           // Limite di sicurezza per chiamata
const MAX_CONTACTS_PER_STEP = 5;      // Urti risolti in un singolo passo
const CONTACT_BISECTIONS = 40;        // Iterazioni per l'istante di contatto

class Simulation {
    // Radice della gerarchia della scena (coordinate ECI).
    world = new SceneNode();

    rotationAxis = new RotationAxis();

    // Terra: nodo ECEF con il modello usato da gravità e urti.
    earth = new Earth(this.rotationAxis);

    particle = new Particle(this.rotationAxis);

    // Telecamere ECI (figlia di World) ed ECEF (figlia della Terra). Il
    // reset non le sposta.
    cameras = bySystem(() => new Camera());

    time = 0; // Istante simulato a cui si riferisce lo stato [s]

    #scratch = {
        accel0: new Cesium.Cartesian3(),
        accel1: new Cesium.Cartesian3(),
        temp: new Cesium.Cartesian3(),
        normal: new Cesium.Cartesian3(),
        savedPosition: new Cesium.Cartesian3(),
        savedVelocity: new Cesium.Cartesian3()
    };

    constructor() {
        this.#buildScene();
        this.reset();
    }

    // Costruisce la gerarchia della scena (vedi l'intestazione del file).
    #buildScene() {
        const { world, earth, particle, cameras } = this;

        world.addChild(earth);
        world.addChild(this.rotationAxis);
        world.addChild(particle);
        world.addChild(particle.startFrames.eci);    // Terna locale assoluta
        world.addChild(particle.trajectories.eci);   // Traiettoria assoluta
        world.addChild(particle.velocityArrows.eci); // Freccia della velocità assoluta
        world.addChild(particle.velocityHandles.eci); // Maniglia della velocità assoluta
        world.addChild(cameras.eci);

        earth.addChild(particle.startFrames.ecef);    // Terna locale relativa
        earth.addChild(particle.trajectories.ecef);   // Traiettoria relativa
        earth.addChild(particle.velocityArrows.ecef); // Freccia della velocità relativa
        earth.addChild(particle.coriolisArrow);       // Freccia dell'accelerazione di Coriolis
        earth.addChild(particle.positionHandle);      // Maniglia della posizione
        earth.addChild(particle.velocityHandles.ecef); // Maniglia della velocità relativa
        earth.addChild(cameras.ecef);
    }

    // Riporta la simulazione a t = 0, applicando le condizioni iniziali
    // correnti (modello di Terra e particelle).
    reset() {
        this.particle.reset(this.earth.model);
        this.time = 0;
    }

    // Porta lo stato esattamente all'istante "target" [s simulati]. È
    // idempotente: chiamata più volte con lo stesso istante integra una
    // sola volta. Un istante precedente riparte da t = 0.
    advanceTo(target) {
        if (target < this.time) {
            this.reset();
        }

        const remaining = target - this.time;
        if (remaining <= 0) {
            return;
        }

        const n = Math.min(Math.ceil(remaining / MAX_PHYSICS_STEP), MAX_SUBSTEPS);
        const h = remaining / n;
        for (let i = 0; i < n; i++) {
            this.#step(this.particle, h, 0);
        }

        this.time = target;
        this.particle.updateDerivedState(this.earth.model);
        this.particle.recordTrajectory(target);
    }

    // --------------------------------------------------
    // INTEGRAZIONE E URTI
    // --------------------------------------------------

    // Vero se la particella compenetra la superficie e si sta ancora
    // avvicinando (dopo il rimbalzo la velocità normale è positiva).
    #isCollidingInward(particle) {
        const n = this.#scratch.normal;
        const c = particle.clearance(this.earth.model, n);
        if (!Cesium.defined(c) || c >= 0) {
            return false;
        }
        return Cesium.Cartesian3.dot(particle.state.velocity, n) < 0;
    }

    // Urto elastico senza attrito: inverte la componente normale della
    // velocità rispetto alla superficie nel punto di contatto.
    #reflectVelocity(particle) {
        const n = this.#scratch.normal;
        const v = particle.state.velocity;
        particle.clearance(this.earth.model, n);
        const vn = Cesium.Cartesian3.dot(v, n);
        if (vn < 0) {
            Cesium.Cartesian3.subtract(
                v, Cesium.Cartesian3.multiplyByScalar(n, 2 * vn, this.#scratch.temp), v
            );
        }
    }

    // Salva posizione e velocità della particella, per ripetere un passo
    // con durata diversa (ricerca dell'istante di contatto).
    #saveState(particle) {
        Cesium.Cartesian3.clone(particle.state.position, this.#scratch.savedPosition);
        Cesium.Cartesian3.clone(particle.state.velocity, this.#scratch.savedVelocity);
    }

    // Ripristina lo stato salvato da #saveState().
    #restoreState(particle) {
        Cesium.Cartesian3.clone(this.#scratch.savedPosition, particle.state.position);
        Cesium.Cartesian3.clone(this.#scratch.savedVelocity, particle.state.velocity);
    }

    // Un passo che gestisce l'urto all'istante esatto di contatto: se a
    // fine passo c'è compenetrazione, si cerca per bisezione l'istante del
    // contatto, si integra fino a lì, si riflette la velocità e si integra
    // il tempo rimanente.
    #step(particle, h, contacts) {
        this.#saveState(particle);
        this.#verletStep(particle, h);

        if (!this.#isCollidingInward(particle) || contacts >= MAX_CONTACTS_PER_STEP) {
            return;
        }

        let lo = 0;
        let hi = h;
        for (let i = 0; i < CONTACT_BISECTIONS; i++) {
            const mid = 0.5 * (lo + hi);
            this.#restoreState(particle);
            this.#verletStep(particle, mid);
            if (this.#isCollidingInward(particle)) {
                hi = mid;
            } else {
                lo = mid;
            }
        }

        this.#restoreState(particle);
        this.#verletStep(particle, hi);
        this.#reflectVelocity(particle);

        if (h - hi > 0) {
            this.#step(particle, h - hi, contacts + 1);
        }
    }

    // Velocity Verlet:
    //   p += v·h + ½·a0·h²
    //   v += ½·(a0 + a1)·h
    #verletStep(particle, h) {
        const C3 = Cesium.Cartesian3;
        const earthModel = this.earth.model;
        const p = particle.state.position;
        const v = particle.state.velocity;
        const temp = this.#scratch.temp;

        const a0 = earthModel.gravity(p, this.#scratch.accel0);
        C3.add(p, C3.multiplyByScalar(v, h, temp), p);
        C3.add(p, C3.multiplyByScalar(a0, 0.5 * h * h, temp), p);

        const a1 = earthModel.gravity(p, this.#scratch.accel1);
        C3.add(v, C3.multiplyByScalar(C3.add(a0, a1, temp), 0.5 * h, temp), v);
    }
}

// ---------------------------------------------------- src/services/interfaces.js
// ============================================================
// interfaces.js — Interfacce delle sorgenti esterne usate dal
// ViewModel.
//
// Il ViewModel conosce solo queste classi astratte: le
// implementazioni concrete (orologio di Cesium, geolocalizzazione del
// browser, finti oggetti nei test) vengono scelte in main.js.
// ============================================================

// Errore lanciato dai metodi di un'interfaccia non implementati.
function notImplemented(member) {
    throw new Error(`${member} non implementato`);
}

// Verifica che "object" implementi l'interfaccia "contract".
function requireImplementation(object, contract) {
    if (!(object instanceof contract)) {
        throw new TypeError(`Serve un'implementazione di ${contract.name}`);
    }
    return object;
}

// Sorgente del tempo simulato.
class SimulationClock {
    // Vero mentre il tempo simulato scorre.
    get running() {
        return notImplemented("SimulationClock.running");
    }

    // Avvia (true) o ferma (false) lo scorrere del tempo simulato.
    set running(value) {
        notImplemented("SimulationClock.running");
    }

    // Riporta il tempo simulato a t = 0.
    reset() {
        notImplemented("SimulationClock.reset()");
    }

    // Vero se il tempo simulato è t = 0.
    isAtStart() {
        return notImplemented("SimulationClock.isAtStart()");
    }
}

// Posizione geografica del dispositivo.
class GeolocationService {
    // Promise di { latitudeDeg, longitudeDeg }, oppure di undefined se
    // la posizione non è disponibile (mai rifiutata).
    getCurrentPosition() {
        return notImplemented("GeolocationService.getCurrentPosition()");
    }
}

// ---------------------------------------------------- src/services/browserGeolocation.js
// ============================================================
// browserGeolocation.js — GeolocationService basato sulla
// Geolocation API del browser.
//
// Il browser fornisce la posizione solo in un contesto sicuro (https
// o localhost) e se l'utente lo consente; in un iframe può essere
// negata (es. in Sandcastle). In tutti questi casi il risultato è
// undefined.
// ============================================================


const GEOLOCATION_OPTIONS = {
    enableHighAccuracy: false, // basta la posizione approssimata
    timeout: 15000,
    maximumAge: 10 * 60 * 1000
};

class BrowserGeolocationService extends GeolocationService {
    #geolocation;

    // "geolocation": navigator.geolocation (undefined se il browser non
    // la fornisce).
    constructor(geolocation) {
        super();
        this.#geolocation = geolocation;
    }

    // Promise della posizione, o di undefined se non disponibile (mai
    // rifiutata: l'errore è solo annotato nella console).
    getCurrentPosition() {
        return new Promise((resolve) => {
            if (!this.#geolocation) {
                console.info("Posizione geografica non disponibile: uso il punto predefinito.");
                resolve(undefined);
                return;
            }
            this.#geolocation.getCurrentPosition(
                (position) => resolve({
                    latitudeDeg: position.coords.latitude,
                    longitudeDeg: position.coords.longitude
                }),
                (error) => {
                    console.info(`Posizione geografica non disponibile (${error.message}): uso il punto predefinito.`);
                    resolve(undefined);
                },
                GEOLOCATION_OPTIONS
            );
        });
    }
}

// ---------------------------------------------------- src/services/cesiumClock.js
// ============================================================
// cesiumClock.js — SimulationClock basato sull'orologio di Cesium.
//
// L'orologio di Cesium è l'unica sorgente del tempo: il tempo simulato
// è la differenza tra currentTime e startTime, e scorre "timeScale"
// volte più veloce del tempo reale.
// ============================================================


class CesiumSimulationClock extends SimulationClock {
    #clock;

    // Configura "cesiumClock": tempo illimitato che parte da adesso,
    // fermo, "timeScale" volte più veloce del tempo reale quando scorre.
    constructor(cesiumClock, timeScale) {
        super();
        const start = Cesium.JulianDate.now();
        cesiumClock.startTime = start.clone();
        cesiumClock.currentTime = start.clone();
        cesiumClock.clockRange = Cesium.ClockRange.UNBOUNDED;
        cesiumClock.clockStep = Cesium.ClockStep.SYSTEM_CLOCK_MULTIPLIER;
        cesiumClock.multiplier = timeScale;
        cesiumClock.shouldAnimate = false;
        this.#clock = cesiumClock;
    }

    // Il tempo scorre quando Cesium anima la scena.
    get running() {
        return this.#clock.shouldAnimate;
    }

    // Avvia o ferma lo scorrere del tempo.
    set running(value) {
        this.#clock.shouldAnimate = value;
    }

    // Riporta l'orologio all'istante iniziale.
    reset() {
        this.#clock.currentTime = this.#clock.startTime.clone();
    }

    // Vero se l'orologio è all'istante iniziale.
    isAtStart() {
        return Cesium.JulianDate.equals(this.#clock.currentTime, this.#clock.startTime);
    }
}

// ---------------------------------------------------- src/view/palette.js
// ============================================================
// palette.js — Colori della scena e della legenda (nomi CSS),
// condivisi da SceneView, HandleView e PanelView.
// ============================================================


const PALETTE = {
    eci: "red",            // Traccia e velocità assolute (ECI)
    ecef: "lime",          // Traccia e velocità relative (ECEF)
    coriolis: "yellow",    // Accelerazione di Coriolis (ECEF)
    rotationAxis: "violet",
    particle: "orange",
    frameAxes: ["red", "lime", "blue"] // Est, Nord, Su
};

// Colore di Cesium dal nome CSS.
function cesiumColor(cssName) {
    return Cesium.Color.fromCssColorString(cssName);
}

// ---------------------------------------------------- src/view/panel/panelStyle.js
// ============================================================
// panelStyle.js — Foglio di stile del pannello dei controlli.
// ============================================================

const PANEL_WIDTH = 340; // [px]

const PANEL_CSS = `
#simPanel {
    position: absolute;
    top: 0;
    left: 0;
    bottom: 0;
    width: ${PANEL_WIDTH}px;
    box-sizing: border-box;
    overflow-y: auto;
    padding: 12px 14px;
    background: #1e1f22;
    border-right: 1px solid #3a3b3f;
    color: #e8e8e8;
    font: 13px/1.4 sans-serif;
    z-index: 100;
}
#simPanel h2 {
    margin: 0 0 12px 0;
    font-size: 16px;
    font-weight: 600;
}
#simPanel .sim-section {
    margin-bottom: 14px;
    padding-bottom: 12px;
    border-bottom: 1px solid #333438;
}
#simPanel .sim-section:last-child {
    border-bottom: none;
}
#simPanel h3 {
    margin: 0 0 8px 0;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #9a9ca3;
}
/* Riga di pulsanti: occupa metà della larghezza utile. */
#simPanel .sim-buttons {
    display: flex;
    gap: 8px;
    width: calc(50% - 4px);
}
#simPanel .sim-buttons button {
    flex: 1 1 0;
    min-width: 0;
    margin: 0;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 32px;
    padding: 0;
}
#simPanel .sim-buttons svg {
    width: 14px;
    height: 14px;
    fill: currentColor;
}
#simPanel .sim-buttons .sim-text-button {
    padding: 0 6px;
    white-space: nowrap;
    overflow: hidden;
    text-align: center;
}
/* Griglie: etichetta + due colonne di controlli. */
#simPanel .sim-grid,
#simPanel .sim-visibility {
    display: grid;
    grid-template-columns: 1fr 90px 90px;
    gap: 6px 8px;
    align-items: center;
}
#simPanel .sim-visibility input[type="checkbox"] {
    justify-self: center;
    margin: 0;
}
/* Riga di radio button (modello di Terra, telecamera). */
#simPanel .sim-radio-row {
    display: flex;
    gap: 16px;
}
#simPanel .sim-radio-row label {
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
}
#simPanel .sim-radio-row input {
    margin: 0;
}
#simPanel .sim-camera-mode {
    margin-top: 10px;
}
#simPanel button {
    padding: 6px 10px;
    cursor: pointer;
}
#simPanel button:disabled,
#simPanel input:disabled {
    cursor: not-allowed;
    opacity: 0.5;
}
#simPanel .sim-field {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 8px;
}
#simPanel input[type="number"] {
    width: 90px;
    box-sizing: border-box;
}
#simPanel .sim-colhead {
    font-size: 11px;
    color: #9a9ca3;
    text-align: center;
}
#simPanel .sim-note {
    margin-top: 6px;
    font-size: 11px;
    color: #9a9ca3;
}
#simPanel .sim-status {
    white-space: pre-wrap;
    font-family: monospace;
    font-size: 12px;
}
#simPanel .sim-error {
    display: none;
    margin-top: 8px;
    padding: 6px 8px;
    background: #8e2020;
    border-radius: 4px;
}
#simPanel .sim-legend div {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
}
#simPanel .sim-swatch {
    display: inline-block;
    width: 18px;
    height: 3px;
    border-radius: 2px;
}
`;

// ---------------------------------------------------- src/view/panel/panelView.js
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


// Icone SVG (stessa resa su tutti i sistemi, a differenza dei
// caratteri Unicode che alcuni sistemi mostrano come emoji).
const ICON_PLAY = '<svg viewBox="0 0 16 16"><path d="M3 1.5v13l11-6.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 16 16"><path d="M3 1.5h3.5v13H3zM9.5 1.5H13v13H9.5z"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 16 16"><path d="M2.5 2.5h11v11h-11z"/></svg>';

const ERROR_DURATION_MS = 4000;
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

// Crea un elemento DOM con le proprietà e i figli indicati.
function element(tag, properties, children) {
    const node = Object.assign(document.createElement(tag), properties);
    node.append(...(children || []));
    return node;
}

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

// Valori mostrati con al massimo 3 decimali.
function formatNumber(x) {
    return String(Number(x.toFixed(3)));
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
// { modalità: { label, min, max, step, read, write } }. Longitudine e
// azimuth sono senza min/max: il valore viene "avvolto" (ciclo continuo).

// Campi del controllo cartesiano "control" (CartesianControl).
function cartesianFields(control) {
    return {
        latitude: {
            label: "Latitudine [°]",
            min: -90, max: 90, step: 1,
            read: () => control.latitudeDeg,
            write: (value) => control.setLatitude(value)
        },
        longitude: {
            label: "Longitudine [°]",
            step: 1,
            read: () => control.longitudeDeg,
            write: (value) => control.setLongitude(value)
        },
        altitude: {
            label: `Quota [${control.altitudeUnit.name}]`,
            min: 0, step: control.altitudeStep,
            read: () => control.altitude,
            write: (value) => control.setAltitude(value)
        }
    };
}

// Campi del controllo sferico "control" (SphericalControl).
function sphericalFields(control) {
    return {
        magnitude: {
            label: `Modulo [${control.magnitudeUnit.name}]`,
            min: 0, step: control.magnitudeStep,
            read: () => control.magnitude,
            write: (value) => control.setMagnitude(value)
        },
        azimuth: {
            label: "Azimuth [°]",
            step: 1,
            read: () => control.azimuthDeg,
            write: (value) => control.setAzimuth(value)
        },
        elevation: {
            label: "Elevazione [°]",
            min: -90, max: 90, step: 1,
            read: () => control.elevationDeg,
            write: (value) => control.setElevation(value)
        }
    };
}

// --------------------------------------------------
// PANNELLO
// --------------------------------------------------

class PanelView {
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
        const submit = () => {
            const value = parseFloat(input.value);
            if (isFinite(value)) {
                write(value);
            }
        };
        input.addEventListener("input", submit);
        input.addEventListener("change", () => {
            submit();
            showNumber(input, read(), true);
        });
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
            stop.disabled = !vm.editable;
        });

        // Messaggio di errore (non bloccante, scompare dopo alcuni secondi).
        this.#errorBox = element("div", { className: "sim-error" });
        section.append(element("div", { className: "sim-buttons" }, [play, stop]), this.#errorBox);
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
            pick.disabled = !vm.editable;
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

    // Caselle attive anche durante la simulazione.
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
                    checkbox.checked = vm.visibility[item][frame];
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
            textContent: "Rotella: zoom verso il puntatore del mouse. " +
                "Spostamento laterale: Shift + trascinamento con tasto destro"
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

    // Righe "etichetta: valore" in colonna (testo monospaziato).
    #showStatus(status) {
        const position = status.latitudeDeg === undefined
            ? "-"
            : `${status.latitudeDeg.toFixed(2)}°, ${status.longitudeDeg.toFixed(2)}°`;
        this.#status.textContent = [
            ["Posizione", position],
            ["Tempo", status.timeSeconds.toFixed(1) + " s"],
            ["Quota", status.altitudeKm.toFixed(1) + " km"],
            ["Velocità ECEF", status.speedEcefKmh.toFixed(0) + " km/h"],
            ["Velocità ECI", status.speedEciKmh.toFixed(0) + " km/h"],
            ["Coriolis ECEF", status.coriolisMs2.toFixed(4) + " m/s²"]
        ].map(([label, value]) => (label + ":").padEnd(STATUS_LABEL_WIDTH) + value).join("\n");
    }
}

// ---------------------------------------------------- src/view/scene/canvasPosition.js
// ============================================================
// canvasPosition.js — Posizione del mouse nel canvas di Cesium.
// ============================================================


// Posizione dell'evento del mouse "event" nel canvas "canvas" (pixel
// CSS dall'angolo in alto a sinistra), come la usano i metodi di picking
// di Cesium.
function canvasPosition(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    return new Cesium.Cartesian2(event.clientX - rect.left, event.clientY - rect.top);
}

// ---------------------------------------------------- src/view/scene/cameraRig.js
// ============================================================
// cameraRig.js — Presentazione delle telecamere del modello sulla
// telecamera di Cesium, comandi del mouse, pan e zoom con la rotella
// verso il punto sotto il mouse.
//
// La posa da mostrare arriva dal ViewModel (telecamera attiva, in
// ECEF) ed è applicata a ogni frame con apply(). Tra un frame e il
// successivo l'utente può muovere la telecamera di Cesium con il mouse:
// takeUserMove() riconosce lo spostamento e lo restituisce, così che il
// ViewModel lo registri nella telecamera del modello che era mostrata.
// ============================================================


// Soglie oltre le quali la posa è considerata mossa dall'utente.
const MOVED_POSITION_TOLERANCE = 0.01; // [m]
const MOVED_AXIS_TOLERANCE = 1e-8;

// Zoom con la rotella: a ogni scatto (delta 100) la distanza dal punto
// sotto il mouse diventa WHEEL_ZOOM_RATIO volte quella di prima.
const WHEEL_ZOOM_RATIO = 0.8;
const WHEEL_STEP_DELTA = 100;

// Comandi predefiniti di Cesium, scritti qui per chiarezza: sono quelli
// descritti dal pannello di aiuto "?" in alto a destra. In 3D:
//   rotate (gira il globo)        trascinamento con il tasto sinistro
//   zoom                          trascinamento destro, pinch
//   tilt (inclina verso           trascinamento centrale, Ctrl +
//   l'orizzonte)                  trascinamento sinistro o destro, pinch
//   look (ruota la telecamera     Shift + trascinamento sinistro
//   su se stessa)
// "translate" agisce solo in 2D e Columbus View. La rotella non è
// gestita da Cesium ma da CameraRig (zoom verso il punto sotto il mouse).
function configureMouseControls(controller) {
    const E = Cesium.CameraEventType;
    const CTRL = Cesium.KeyboardEventModifier.CTRL;
    const SHIFT = Cesium.KeyboardEventModifier.SHIFT;

    controller.enableZoom = true;
    controller.enableRotate = true;
    controller.enableTranslate = true;
    controller.enableTilt = true;
    controller.enableLook = true;

    controller.rotateEventTypes = E.LEFT_DRAG;
    controller.zoomEventTypes = [E.RIGHT_DRAG, E.PINCH];
    controller.tiltEventTypes = [
        E.MIDDLE_DRAG,
        E.PINCH,
        { eventType: E.LEFT_DRAG, modifier: CTRL },
        { eventType: E.RIGHT_DRAG, modifier: CTRL }
    ];
    controller.lookEventTypes = { eventType: E.LEFT_DRAG, modifier: SHIFT };
    controller.translateEventTypes = E.LEFT_DRAG;
}

// Fa ignorare a "camera" le rotazioni attorno a un asse nullo.
//
// Difetto di Cesium: nello zoom verso il punto sotto il mouse
// (trascinamento destro o rotella), se il mouse è esattamente al
// centro della vista il punto al centro e quello sotto il mouse
// coincidono. Per arrotondamento il loro prodotto scalare può valere
// 0,9999999999999999 (< 1) mentre il prodotto vettoriale, usato come
// asse, è nullo: Camera.rotate lo normalizza, lancia una DeveloperError
// e Cesium ferma il rendering. Una rotazione attorno a un asse nullo
// non sposta nulla, quindi ignorarla non cambia il comportamento.
function ignoreZeroAxisRotations(camera) {
    const rotate = camera.rotate.bind(camera);
    camera.rotate = (axis, angle) => {
        if (Cesium.Cartesian3.magnitudeSquared(axis) > 0) {
            rotate(axis, angle);
        }
    };
}

// Imposta direttamente posizione e assi della telecamera (in ECEF).
//
// Non si usa camera.setView: converte direzione e Up in rotta,
// inclinazione e rollio locali, rappresentazione degenere quando la
// telecamera guarda verso il centro della Terra (inclinazione -90°).
// Riapplicata a ogni frame, quella conversione alterava la direzione
// e impediva di spostare la Terra oltre quel punto con il pan.
function setCameraPose(camera, position, direction, up) {
    const C3 = Cesium.Cartesian3;
    if (!Cesium.Matrix4.equals(camera.transform, Cesium.Matrix4.IDENTITY)) {
        camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    }
    C3.clone(position, camera.position);
    C3.normalize(direction, camera.direction);
    // Terna ortonormale: Destra = Direzione × Up, poi Up ricalcolato.
    C3.normalize(C3.cross(camera.direction, up, camera.right), camera.right);
    C3.cross(camera.right, camera.direction, camera.up);
}

class CameraRig {
    // Pan e zoom con la rotella spostano la telecamera di Cesium come
    // i comandi predefiniti: lo spostamento è riconosciuto da
    // takeUserMove() e registrato nella telecamera del modello mostrata.

    #viewer;
    #camera;
    #handler; // Eventi del mouse sul canvas (pan e rotella)
    // Ultima posa applicata: { system, seconds, pose } con la posa ECEF
    // effettiva di Cesium, per riconoscere gli spostamenti dell'utente.
    #applied;
    // Profondità del punto afferrato con il pan [m]; undefined = nessun pan.
    #panDepth;

    // Configura i comandi del mouse, il pan e lo zoom con la rotella
    // sulla telecamera di "viewer".
    constructor(viewer) {
        this.#viewer = viewer;
        this.#camera = viewer.camera;
        this.#handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
        ignoreZeroAxisRotations(viewer.camera);
        configureMouseControls(viewer.scene.screenSpaceCameraController);
        this.#installPan();
        this.#installWheelZoom();
    }

    // Tangente del semiangolo del campo visivo lungo la larghezza della
    // vista (in Cesium "fov" vale per il lato più lungo).
    get tanHalfFovWidth() {
        const container = this.#viewer.container;
        const width = container.clientWidth || 1;
        const height = container.clientHeight || 1;
        return Math.tan(this.#camera.frustum.fov / 2) * width / Math.max(width, height);
    }

    // Mostra la posa "pose" (ECEF) della telecamera "system" del modello
    // all'istante "seconds".
    apply(system, seconds, pose) {
        setCameraPose(this.#camera, pose.position, pose.direction, pose.up);
        this.#applied = { system: system, seconds: seconds, pose: this.#currentPose() };
    }

    // Se l'utente ha spostato la telecamera dopo l'ultimo apply(),
    // restituisce { system, seconds, pose }: la telecamera del modello
    // che era mostrata, l'istante in cui era stata applicata e la nuova
    // posa ECEF. Altrimenti undefined.
    takeUserMove() {
        const applied = this.#applied;
        if (!applied || !this.#poseChanged(applied.pose)) {
            return undefined;
        }
        const pose = this.#currentPose();
        this.#applied = { ...applied, pose: pose };
        return { system: applied.system, seconds: applied.seconds, pose: pose };
    }

    // Posa attuale della telecamera di Cesium, in ECEF (copie).
    #currentPose() {
        const camera = this.#camera;
        return {
            position: Cesium.Cartesian3.clone(camera.positionWC),
            direction: Cesium.Cartesian3.clone(camera.directionWC),
            up: Cesium.Cartesian3.clone(camera.upWC)
        };
    }

    // Vero se la telecamera di Cesium non è più nella posa "pose".
    #poseChanged(pose) {
        const camera = this.#camera;
        const distance = Cesium.Cartesian3.distance;
        return distance(camera.positionWC, pose.position) > MOVED_POSITION_TOLERANCE ||
            distance(camera.directionWC, pose.direction) > MOVED_AXIS_TOLERANCE ||
            distance(camera.upWC, pose.up) > MOVED_AXIS_TOLERANCE;
    }

    // --------------------------------------------------
    // PAN: SHIFT + TRASCINAMENTO CON IL TASTO DESTRO
    // --------------------------------------------------
    //
    // In 3D Cesium non ha uno spostamento laterale vero: il "Pan view" del
    // pannello di aiuto fa ruotare il globo. Questo gesto trasla invece la
    // telecamera parallelamente allo schermo, senza cambiarne
    // l'orientamento.
    //
    // Il punto della Terra sotto il cursore all'inizio del trascinamento
    // segue il cursore: un pixel vale 2·p·tan(fovy/2) / altezza della
    // vista, dove p è la profondità di quel punto lungo la direzione di
    // vista (del centro della Terra se il cursore è nello spazio).

    // Registra i gestori di inizio, movimento e fine del pan.
    #installPan() {
        const scene = this.#viewer.scene;
        const handler = this.#handler;
        const SHIFT = Cesium.KeyboardEventModifier.SHIFT;
        const T = Cesium.ScreenSpaceEventType;
        const endPan = () => {
            this.#panDepth = undefined;
        };

        handler.setInputAction((click) => {
            this.#panDepth = this.#depthAt(click.position);
        }, T.RIGHT_DOWN, SHIFT);

        handler.setInputAction((movement) => {
            if (this.#panDepth === undefined) {
                return;
            }
            const camera = this.#camera;
            const height = scene.canvas.clientHeight || 1;
            const metersPerPixel = 2 * this.#panDepth * Math.tan(camera.frustum.fovy / 2) / height;
            // La scena segue il cursore: la telecamera si sposta al contrario.
            camera.moveLeft((movement.endPosition.x - movement.startPosition.x) * metersPerPixel);
            camera.moveUp((movement.endPosition.y - movement.startPosition.y) * metersPerPixel);
        }, T.MOUSE_MOVE, SHIFT);

        // Fine del pan al rilascio del tasto, con o senza Shift premuto.
        handler.setInputAction(endPan, T.RIGHT_UP);
        handler.setInputAction(endPan, T.RIGHT_UP, SHIFT);
    }

    // Profondità [m], lungo la direzione di vista, del punto della Terra
    // sotto "windowPosition" (del centro della Terra se il cursore è
    // nello spazio); almeno 1 m.
    #depthAt(windowPosition) {
        return this.#distanceAlong(this.#camera.directionWC, this.#targetAt(windowPosition));
    }

    // Punto della Terra (ellissoide WGS84) sotto "windowPosition", o il
    // centro della Terra se il cursore è nello spazio.
    #targetAt(windowPosition) {
        const picked = this.#camera.pickEllipsoid(windowPosition, Cesium.Ellipsoid.WGS84);
        return Cesium.defined(picked) ? picked : Cesium.Cartesian3.ZERO;
    }

    // Distanza [m] di "target" dalla telecamera lungo il versore
    // "direction"; almeno 1 m.
    #distanceAlong(direction, target) {
        const offset = Cesium.Cartesian3.subtract(target, this.#camera.positionWC, new Cesium.Cartesian3());
        return Math.max(Cesium.Cartesian3.dot(offset, direction), 1);
    }

    // --------------------------------------------------
    // ZOOM CON LA ROTELLA VERSO IL PUNTO SOTTO IL MOUSE
    // --------------------------------------------------
    //
    // La telecamera si sposta lungo il raggio che passa per il mouse,
    // senza cambiare orientamento: il punto sotto il mouse resta sotto il
    // mouse. La distanza da quel punto (della Terra, o il punto del raggio
    // più vicino al centro della Terra se il mouse è nello spazio) è
    // moltiplicata per WHEEL_ZOOM_RATIO a ogni scatto in avanti e divisa
    // a ogni scatto indietro: avvicinandosi, la telecamera non raggiunge
    // mai la superficie.

    // Registra la posizione del mouse e il gestore della rotella
    // (l'evento di Cesium fornisce solo l'entità dello scatto).
    #installWheelZoom() {
        const canvas = this.#viewer.scene.canvas;
        let cursor;
        canvas.addEventListener("pointermove", (event) => {
            cursor = canvasPosition(canvas, event);
        });
        this.#handler.setInputAction((delta) => {
            const center = new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
            this.#zoomTowards(cursor ?? center, delta);
        }, Cesium.ScreenSpaceEventType.WHEEL);
    }

    // Avvicina (delta > 0) o allontana (delta < 0) la telecamera dal punto
    // sotto "windowPosition".
    #zoomTowards(windowPosition, delta) {
        const camera = this.#camera;
        const ray = camera.getPickRay(windowPosition);
        if (!Cesium.defined(ray)) {
            return;
        }
        const distance = this.#distanceAlong(ray.direction, this.#targetAt(windowPosition));
        const newDistance = distance * Math.pow(WHEEL_ZOOM_RATIO, delta / WHEEL_STEP_DELTA);
        camera.move(ray.direction, distance - newDistance);
    }
}

// ---------------------------------------------------- src/geometry/curves.js
// ============================================================
// curves.js — Curve lungo cui si muovono le maniglie: retta e cerchio.
//
// Servono sia a disegnare le figure (un tubo attorno alla curva) sia a
// seguire il mouse (punto della curva più vicino al suo raggio). Un punto
// della curva è individuato da un parametro:
//   LineCurve    distanza dall'origine [m];
//   CircleCurve  angolo [°].
// Interfaccia comune:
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


// Sotto questo raggio [m] un cerchio è trattato come un punto.
const MIN_CIRCLE_RADIUS = 1;

// Ampiezza [°] dei segmenti con cui si disegna un arco.
const ARC_STEP_DEG = 3;

// --------------------------------------------------
// PUNTO PIÙ VICINO A UNA RETTA
// --------------------------------------------------

const scratchOffset = new Cesium.Cartesian3();

// Parametro s del punto lineOrigin + s · lineDirection della retta più
// vicino alla retta rayOrigin + t · rayDirection (direzioni: versori).
// undefined se le rette sono quasi parallele.
function closestLineParameter(rayOrigin, rayDirection, lineOrigin, lineDirection) {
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
function closestCircleAngle(rayOrigin, rayDirection, circle, startAngle = 0) {
    const C3 = Cesium.Cartesian3;
    // Quadrato della distanza dalla retta del punto del cerchio di angolo θ.
    const distanceSquared = (theta) => {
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
function vectorFromAxes(vector, axes) {
    const C3 = Cesium.Cartesian3;
    const result = C3.multiplyByScalar(axes[0], vector.x, new C3());
    C3.add(result, C3.multiplyByScalar(axes[1], vector.y, new C3()), result);
    return C3.add(result, C3.multiplyByScalar(axes[2], vector.z, new C3()), result);
}

// Punto di coordinate "point" nella terna "pose" ({ position, axes }).
function pointFromPose(point, pose) {
    const offset = vectorFromAxes(point, pose.axes);
    return Cesium.Cartesian3.add(pose.position, offset, offset);
}

// --------------------------------------------------
// CURVE
// --------------------------------------------------

// Retta per "origin" con direzione "direction" (versore).
class LineCurve {
    constructor(origin, direction) {
        this.origin = origin;
        this.direction = direction;
    }

    sectionAt(distance) {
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

    parameterNear(point) {
        const C3 = Cesium.Cartesian3;
        return C3.dot(C3.subtract(point, this.origin, new C3()), this.direction);
    }

    // undefined se la retta è vista di punta.
    closestToRay(ray) {
        return closestLineParameter(ray.origin, ray.direction, this.origin, this.direction);
    }

    segmentCount() {
        return 1;
    }

    isLoop() {
        return false;
    }

    placedAt(pose) {
        return new LineCurve(pointFromPose(this.origin, pose), vectorFromAxes(this.direction, pose.axes));
    }
}

// Cerchio di centro "center" e raggio "radius": l'angolo 0° è nella
// direzione "u" e cresce verso "v" (versori ortogonali).
class CircleCurve {
    constructor(center, u, v, radius) {
        this.center = center;
        this.u = u;
        this.v = v;
        this.radius = radius;
    }

    // Cerchio con centro "center" che passa per "point" (angolo 0°), con
    // angoli crescenti verso "tangent" (resa ortogonale al raggio).
    static through(point, tangent, center) {
        const C3 = Cesium.Cartesian3;
        const radial = C3.subtract(point, center, new C3());
        const radius = C3.magnitude(radial);
        const u = C3.divideByScalar(radial, radius, radial);
        const v = tangentialComponent(tangent, u);
        return new CircleCurve(C3.clone(center), u, C3.normalize(v, v), radius);
    }

    sectionAt(deg) {
        const C3 = Cesium.Cartesian3;
        const { center, u, v, radius } = this;
        const cos = Math.cos(Cesium.Math.toRadians(deg));
        const sin = Math.sin(Cesium.Math.toRadians(deg));
        // Vettore x·u + y·v.
        const inPlane = (x, y) => C3.add(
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
    parameterNear(point) {
        const C3 = Cesium.Cartesian3;
        const offset = C3.subtract(point, this.center, new C3());
        return Cesium.Math.toDegrees(Math.atan2(C3.dot(offset, this.v), C3.dot(offset, this.u)));
    }

    // L'angolo varia con continuità da "start", anche oltre un giro.
    // undefined se il cerchio è ridotto a un punto.
    closestToRay(ray, start) {
        if (this.radius < MIN_CIRCLE_RADIUS) {
            return undefined;
        }
        return Cesium.Math.toDegrees(
            closestCircleAngle(ray.origin, ray.direction, this, Cesium.Math.toRadians(start))
        );
    }

    segmentCount(from, to) {
        return Math.ceil((to - from) / ARC_STEP_DEG);
    }

    isLoop(from, to) {
        return to - from >= 360;
    }

    placedAt(pose) {
        return new CircleCurve(
            pointFromPose(this.center, pose),
            vectorFromAxes(this.u, pose.axes),
            vectorFromAxes(this.v, pose.axes),
            this.radius
        );
    }
}

// ---------------------------------------------------- src/view/scene/handleShapes.js
// ============================================================
// handleShapes.js — Forma delle maniglie: figure e curve di
// trascinamento di ogni modalità, usate da HandleView.
//
// Ogni forma è un oggetto con due funzioni:
//   figure(mode)          figura della modalità, nella terna della
//                         maniglia: tratto di "curve" tra i parametri
//                         "from" e "to" (vedi curves.js);
//   dragCurve(mode, pose) curva lungo cui si trascina, in ECEF, con la
//                         maniglia nella posa "pose".
// ============================================================


// Semilunghezza dei cilindri della maniglia cartesiana, in dimensioni
// della maniglia.
const CYLINDER_HALF_LENGTH = 2;

// Maniglia cartesiana del controllo "control" (CartesianControl): tre
// cilindri lungo gli assi X (longitudine), Y (latitudine) e Z (quota).
// Il trascinamento segue:
//   - latitudine: il cerchio con centro nel centro della Terra;
//   - longitudine: il parallelo (cerchio con centro sull'asse polare);
//   - quota: l'asse Z.
// Sui cerchi lo spostamento non si attenua allontanandosi dalla Terra.
function cartesianHandleShape(control) {
    const C3 = Cesium.Cartesian3;
    const halfLength = CYLINDER_HALF_LENGTH * control.handleSize;
    const axes = [C3.UNIT_X, C3.UNIT_Y, C3.UNIT_Z];
    const axisOf = (mode) => control.handleModes.indexOf(mode);
    const figure = (mode) => ({
        curve: new LineCurve(C3.ZERO, axes[axisOf(mode)]), from: -halfLength, to: halfLength
    });
    return {
        figure: figure,
        dragCurve: (mode, pose) => {
            if (mode === "altitude") {
                return figure(mode).curve.placedAt(pose);
            }
            const { position } = pose;
            const center = mode === "latitude" ? C3.ZERO : new C3(0, 0, position.z);
            return CircleCurve.through(position, pose.axes[axisOf(mode)], center);
        }
    };
}

// Maniglia sferica del controllo "control" (SphericalControl): le tre
// figure si incrociano nell'estremità del vettore e il trascinamento
// segue la curva attorno a cui sono disegnate:
//   - modulo: cilindro dall'origine all'estremità;
//   - azimuth: toro attorno all'asse Z (angoli crescenti in senso orario,
//     come l'azimuth);
//   - elevazione: semitoro nel semipiano verticale del vettore.
function sphericalHandleShape(control) {
    const C3 = Cesium.Cartesian3;
    const figures = {
        magnitude: () => ({
            curve: new LineCurve(C3.ZERO, directionEnu(control.azimuthDeg, control.elevationDeg)),
            from: 0,
            to: control.length
        }),
        azimuth: () => {
            const elevation = Cesium.Math.toRadians(control.elevationDeg);
            return {
                curve: new CircleCurve(
                    new C3(0, 0, control.length * Math.sin(elevation)),
                    directionEnu(control.azimuthDeg, 0),
                    directionEnu(control.azimuthDeg + 90, 0),
                    control.length * Math.cos(elevation)
                ),
                from: 0,
                to: 360
            };
        },
        elevation: () => ({
            curve: new CircleCurve(C3.ZERO, directionEnu(control.azimuthDeg, 0), C3.UNIT_Z, control.length),
            from: -90,
            to: 90
        })
    };
    return {
        figure: (mode) => figures[mode](),
        dragCurve: (mode, pose) => figures[mode]().curve.placedAt(pose)
    };
}

// ---------------------------------------------------- src/view/scene/tubeFigure.js
// ============================================================
// tubeFigure.js — Figura di una maniglia: tubo di raggio costante
// attorno a una curva (vedi curves.js). Attorno a una retta è un
// cilindro, attorno a un cerchio un toro, attorno a un arco un tratto
// di toro.
//
// Cesium non ha una geometria per il toro: i triangoli sono calcolati
// qui, direttamente in ECEF (senza modelMatrix, che Cesium applica solo
// nella vista 3D e non in quelle 2D). La geometria è ricostruita solo
// quando la figura cambia.
// ============================================================


const TUBE_SIDES = 24; // Lati della sezione

class TubeFigure {
    #primitives;
    #color;
    #primitive;
    #drawnKey; // Descrizione di ciò che è disegnato
    #show = false;
    #alpha = 0;

    // Aggiungerà la figura, di colore "color" (Cesium.Color), alla
    // raccolta "primitives" quando sarà disegnata (vedi draw).
    constructor(primitives, color) {
        this.#primitives = primitives;
        this.#color = color;
    }

    // Vero se la figura è mostrata.
    get show() {
        return this.#show;
    }

    // Opacità dell'ultimo disegno.
    get alpha() {
        return this.#alpha;
    }

    // Nasconde la figura.
    hide() {
        this.#setShow(false);
    }

    // Mostra la figura con opacità "alpha" e forma "shape":
    // { curve, from, to, radius } è il tubo di raggio "radius" [m] attorno
    // al tratto di "curve", in ECEF, tra i parametri "from" e "to".
    draw(shape, alpha) {
        const key = JSON.stringify([shape, alpha]);
        if (key !== this.#drawnKey) {
            this.#drawnKey = key;
            this.#alpha = alpha;
            this.#rebuild(shape);
        }
        this.#setShow(true);
    }

    // Vero se "picked" (risultato di un picking di Cesium) è la figura.
    owns(picked) {
        return picked.id === this;
    }

    #setShow(show) {
        this.#show = show;
        if (this.#primitive) {
            this.#primitive.show = show;
        }
    }

    // Sostituisce la primitiva disegnata con una di forma "shape".
    #rebuild(shape) {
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

// Geometria (posizioni, normali e triangoli) della forma "shape" (vedi
// TubeFigure.draw). Le estremità sono chiuse da un disco, tranne quando
// la curva si richiude su se stessa.
function tubeGeometry({ curve, from, to, radius }) {
    const C3 = Cesium.Cartesian3;
    const steps = curve.segmentCount(from, to);
    const positions = [];
    const normals = [];
    const indices = [];

    // Aggiunge un vertice e ne restituisce l'indice.
    const addVertex = (position, normal) => {
        positions.push(position.x, position.y, position.z);
        normals.push(normal.x, normal.y, normal.z);
        return positions.length / 3 - 1;
    };
    // Aggiunge la circonferenza di una sezione (vedi sectionAt), con la
    // normale "flatNormal" o, se manca, verso l'esterno del tubo.
    // Restituisce gli indici dei vertici.
    const addRing = ({ point, a, b }, flatNormal) => Array.from({ length: TUBE_SIDES + 1 }, (_, side) => {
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
    let previous;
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

    return new Cesium.Geometry({
        attributes: {
            position: new Cesium.GeometryAttribute({
                componentDatatype: Cesium.ComponentDatatype.DOUBLE,
                componentsPerAttribute: 3,
                values: new Float64Array(positions)
            }),
            normal: new Cesium.GeometryAttribute({
                componentDatatype: Cesium.ComponentDatatype.FLOAT,
                componentsPerAttribute: 3,
                values: new Float32Array(normals)
            })
        },
        indices: new Uint16Array(indices),
        primitiveType: Cesium.PrimitiveType.TRIANGLES,
        boundingSphere: Cesium.BoundingSphere.fromVertices(positions)
    });
}

// ---------------------------------------------------- src/view/scene/handleView.js
// ============================================================
// handleView.js — Maniglia di un controllo nella scena: disegno e
// trascinamento con il mouse.
//
// Solo presentazione, per qualsiasi controllo con una maniglia (vedi
// HandleControl): disegna una figura per modalità e trasforma il
// trascinamento in spostamenti della grandezza controllata. La forma
// delle figure e le curve di trascinamento sono in handleShapes.js; il
// comportamento è descritto in HANDLE_CONTROL.md.
//
// Comandi del mouse, con la maniglia visibile:
//   - pressione del tasto sinistro sulla figura attiva: inizia il
//     trascinamento nella modalità attiva;
//   - pressione su una figura non attiva: ne attiva la modalità (il
//     pannello sposta il focus sul campo corrispondente);
//   - pressione altrove: comandi della telecamera, come sempre.
// Un clic nella scena non toglie il focus ai campi del controllo (vedi
// keepFocusDuringPress).
//
// Il trascinamento segue il punto più vicino al raggio del mouse sulla
// curva della modalità attiva, fissata alla pressione: il mouse può
// stare ovunque, anche fuori dal globo. Lo spostamento dal punto in cui
// si è premuto è l'angolo percorso sul cerchio, in gradi, o la distanza
// percorsa sulla retta, in metri. Dove il punto non è definito (retta
// vista di punta, cerchio ridotto a un punto) il valore resta fermo.
// ============================================================


// Raggio delle figure, in dimensioni della maniglia.
const FIGURE_RADIUS = 1 / 6;

// Opacità della figura della modalità attiva e delle altre.
const ACTIVE_ALPHA = 1;
const INACTIVE_ALPHA = 0.2;

// Oggetti esaminati sotto il mouse per trovare una figura.
const PICK_LIMIT = 5;

// Il clic nella scena non toglie il focus al campo che lo ha (i campi
// dei controlli, che attivano la maniglia).
//
// Cesium annulla il "pointerdown" sul canvas, quindi non si può
// impedire il cambio di focus con preventDefault sul "mousedown" (che
// non viene generato): il browser toglie comunque il focus al campo.
// Durante la pressione il "blur" di un elemento che perde il focus
// senza che un altro lo riceva viene fermato in fase di cattura (i
// gestori del pannello non lo ricevono) e il focus gli viene restituito
// subito dopo. Un passaggio di focus a un altro campo (clic su una
// figura non attiva) non è toccato.
function keepFocusDuringPress() {
    let lost;
    const stopBlur = (event) => {
        if (event.target instanceof Element && event.relatedTarget === null) {
            event.stopImmediatePropagation();
            lost = event.target;
        }
    };
    window.addEventListener("blur", stopBlur, true);
    setTimeout(() => {
        window.removeEventListener("blur", stopBlur, true);
        const active = document.activeElement;
        if (lost && (!active || active === document.body)) {
            lost.focus({ preventScroll: true });
        }
    }, 0);
}

class HandleView {
    #viewer;
    #control;
    #poseAt;
    #shape;
    #figures; // Figure per modalità: { modalità: TubeFigure }
    #drag;    // Trascinamento in corso: { curve, first, last } (vedi #startDrag)

    // "viewModel": notifica i cambiamenti di stato ("change");
    // "control": controllo a cui appartiene la maniglia (HandleControl);
    // "shape": forma della maniglia (vedi handleShapes.js);
    // "poseAt(time)": posa { position, axes: [E, N, U] } della maniglia
    // in ECEF all'istante "time" dell'orologio di Cesium.
    constructor(viewer, viewModel, control, shape, poseAt) {
        this.#viewer = viewer;
        this.#control = control;
        this.#shape = shape;
        this.#poseAt = poseAt;
        this.#figures = Object.fromEntries(control.handleModes.map((mode, i) => [
            mode, new TubeFigure(viewer.scene.primitives, cesiumColor(PALETTE.frameAxes[i]))
        ]));
        this.#installMouse();

        viewModel.on("change", () => this.#render());
        this.#render();
    }

    // Figure per i test end-to-end: { modalità: TubeFigure }.
    get figures() {
        return this.#figures;
    }

    // --------------------------------------------------
    // DISEGNO
    // --------------------------------------------------

    // Posa della maniglia nell'istante corrente.
    get #pose() {
        return this.#poseAt(this.#viewer.clock.currentTime);
    }

    // Visibilità, forma e opacità delle figure secondo lo stato del
    // controllo. Basta aggiornarle quando lo stato cambia: la maniglia si
    // vede solo quando il controllo è attivo, cioè a tempo fermo.
    #render() {
        const control = this.#control;
        if (!control.handleVisible) {
            Object.values(this.#figures).forEach((figure) => figure.hide());
            return;
        }
        const pose = this.#pose;
        const radius = FIGURE_RADIUS * control.handleSize;
        Object.entries(this.#figures).forEach(([mode, figure]) => {
            const { curve, from, to } = this.#shape.figure(mode);
            figure.draw(
                { curve: curve.placedAt(pose), from, to, radius },
                mode === control.handleMode ? ACTIVE_ALPHA : INACTIVE_ALPHA
            );
        });
    }

    // --------------------------------------------------
    // MOUSE
    // --------------------------------------------------
    //
    // Gli eventi sono intercettati in fase di cattura sul contenitore del
    // canvas, prima di Cesium: una pressione su una figura non arriva ai
    // comandi della telecamera (né alla selezione delle entità).

    // Registra i gestori di pressione, movimento e rilascio.
    #installMouse() {
        const canvas = this.#viewer.scene.canvas;
        const container = canvas.parentElement;

        container.addEventListener("pointerdown", (event) => {
            if (this.#control.handleMode !== null) {
                keepFocusDuringPress();
            }
            if (event.button !== 0 || !this.#control.handleVisible) {
                return;
            }
            const position = canvasPosition(canvas, event);
            const mode = this.#modeAt(position);
            if (!mode) {
                return; // Comandi della telecamera
            }
            event.stopPropagation();
            if (mode === this.#control.handleMode) {
                // Movimento e rilascio arrivano anche fuori dal canvas.
                canvas.setPointerCapture(event.pointerId);
                this.#startDrag(position);
            } else {
                this.#control.setHandleMode(mode);
            }
        }, true);

        window.addEventListener("pointermove", (event) => {
            if (this.#drag) {
                this.#moveDrag(canvasPosition(canvas, event));
            }
        });
        window.addEventListener("pointerup", () => this.#endDrag());
    }

    // Modalità della figura sotto "position", o undefined. Tra gli
    // oggetti davanti al primo che non è una figura (es. la sfera) è
    // preferita la figura attiva.
    #modeAt(position) {
        const modes = [];
        for (const picked of this.#viewer.scene.drillPick(position, PICK_LIMIT)) {
            const mode = Object.keys(this.#figures).find((m) => this.#figures[m].owns(picked));
            if (!mode) {
                break;
            }
            modes.push(mode);
        }
        return modes.includes(this.#control.handleMode) ? this.#control.handleMode : modes[0];
    }

    // --------------------------------------------------
    // TRASCINAMENTO
    // --------------------------------------------------

    // Inizia il trascinamento con il mouse in "position", lungo la curva
    // di questo istante. La ricerca parte dal punto premuto sulla figura:
    // il raggio del mouse può passare vicino anche a un altro tratto
    // dello stesso cerchio.
    #startDrag(position) {
        const control = this.#control;
        if (!control.beginDrag()) {
            return;
        }
        const curve = this.#shape.dragCurve(control.handleMode, this.#pose);
        const pressed = this.#viewer.scene.pickPosition(position);
        this.#drag = { curve: curve, last: Cesium.defined(pressed) ? curve.parameterNear(pressed) : 0 };
        this.#drag.first = this.#readDrag(position);
    }

    // Parametro del punto della curva più vicino al mouse in "position",
    // cercato dall'ultimo trovato; undefined se non è definito.
    #readDrag(position) {
        const drag = this.#drag;
        const ray = this.#viewer.camera.getPickRay(position);
        const value = Cesium.defined(ray) ? drag.curve.closestToRay(ray, drag.last) : undefined;
        drag.last = value ?? drag.last;
        return value;
    }

    // Sposta la grandezza di quanto il punto più vicino al mouse si è
    // spostato dalla pressione (o dalla prima posizione in cui è definito).
    #moveDrag(position) {
        const value = this.#readDrag(position);
        if (value === undefined) {
            return;
        }
        this.#drag.first ??= value;
        this.#control.drag(value - this.#drag.first);
    }

    // Fine del trascinamento (rilascio del tasto, anche fuori dal canvas).
    #endDrag() {
        if (this.#drag) {
            this.#drag = undefined;
            this.#control.endDrag();
        }
    }
}

// ---------------------------------------------------- src/view/scene/trackLayer.js
// ============================================================
// trackLayer.js — Disegno di una traiettoria della particella.
//
// Riceve i punti della traiettoria (nelle coordinate della traiettoria)
// e li disegna con una modelMatrix verso ECEF (identità per una
// traiettoria solidale con la Terra, rotazione per una ferma nello
// spazio inerziale).
//
// Prestazioni: in una PolylineCollection sia la variazione del numero
// di vertici sia la variazione della modelMatrix ricostruiscono TUTTI
// i vertici della collezione. Per questo:
// - il troncone attivo (al massimo TRACK_CHUNK_SIZE vertici) sta da
//   solo in una PolylineCollection piccola, ricostruita a ogni frame;
// - quando è pieno viene "congelato" in una Primitive statica, per la
//   quale cambiare la modelMatrix costa solo l'aggiornamento di una
//   matrice, senza ricostruire la geometria.
// ============================================================


const TRACK_CHUNK_SIZE = 500;
const TRACK_WIDTH = 1; // [px]

class TrackLayer {
    #color;
    #modelMatrix = Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY);
    #frozenChunks; // Tronconi completi (Primitive statiche)
    #active;       // Troncone attivo
    #activePolyline;
    #points = [];  // Vertici del troncone attivo
    #revision;     // Revisione della traiettoria disegnata
    #drawnCount = 0;

    // Aggiunge a "primitives" le collezioni della traccia, di colore
    // "color" (Cesium.Color).
    constructor(primitives, color) {
        this.#color = color;
        this.#frozenChunks = primitives.add(new Cesium.PrimitiveCollection());
        this.#active = primitives.add(new Cesium.PolylineCollection());
    }

    // Mostra/nasconde la traccia (continua a essere aggiornata anche
    // quando è nascosta).
    set show(show) {
        this.#active.show = show;
        this.#frozenChunks.show = show;
    }

    // Allinea il disegno alla traiettoria { points, revision }: aggiunge
    // i punti nuovi e ricomincia se la traiettoria è stata azzerata.
    sync({ points, revision }) {
        if (revision !== this.#revision) {
            this.#clear();
            this.#revision = revision;
        }
        for (let i = this.#drawnCount; i < points.length; i++) {
            this.#addPoint(points[i]);
        }
        this.#drawnCount = points.length;
    }

    // Matrice dai vertici della traiettoria al sistema ECEF di Cesium.
    setModelMatrix(matrix) {
        Cesium.Matrix4.clone(matrix, this.#modelMatrix);
        Cesium.Matrix4.clone(matrix, this.#active.modelMatrix);
        for (let i = 0; i < this.#frozenChunks.length; i++) {
            Cesium.Matrix4.clone(matrix, this.#frozenChunks.get(i).modelMatrix);
        }
    }

    // Cancella tutto il disegno.
    #clear() {
        this.#active.removeAll();
        this.#frozenChunks.removeAll();
        this.#activePolyline = undefined;
        this.#points = [];
        this.#drawnCount = 0;
    }

    // Aggiunge un vertice al troncone attivo, congelandolo quando è
    // pieno.
    #addPoint(position) {
        if (this.#points.length >= TRACK_CHUNK_SIZE) {
            const last = this.#points[this.#points.length - 1];
            // Congela il troncone completo e ne apre uno nuovo che parte
            // dall'ultimo vertice (traccia continua).
            this.#freeze(this.#points);
            this.#active.removeAll();
            this.#activePolyline = undefined;
            this.#points = [last];
        }

        this.#points.push(Cesium.Cartesian3.clone(position));
        if (this.#points.length < 2) {
            return;
        }

        if (this.#activePolyline) {
            this.#activePolyline.positions = this.#points.slice();
            return;
        }
        this.#activePolyline = this.#active.add({
            positions: this.#points.slice(),
            width: TRACK_WIDTH,
            // Ogni polilinea ha il PROPRIO materiale: Polyline._destroy()
            // distrugge il materiale associato (causa del bug del Reset).
            material: Cesium.Material.fromType("Color", { color: this.#color })
        });
    }

    // Disegna "points" come Primitive statica, con la modelMatrix
    // corrente.
    #freeze(points) {
        this.#frozenChunks.add(new Cesium.Primitive({
            geometryInstances: new Cesium.GeometryInstance({
                geometry: new Cesium.PolylineGeometry({
                    positions: points,
                    width: TRACK_WIDTH,
                    // NONE: segmenti rettilinei tra i vertici, senza
                    // suddivisione lungo la superficie terrestre.
                    arcType: Cesium.ArcType.NONE,
                    vertexFormat: Cesium.PolylineColorAppearance.VERTEX_FORMAT
                }),
                attributes: {
                    color: Cesium.ColorGeometryInstanceAttribute.fromColor(this.#color)
                }
            }),
            appearance: new Cesium.PolylineColorAppearance(),
            modelMatrix: Cesium.Matrix4.clone(this.#modelMatrix),
            asynchronous: false
        }));
    }
}

// ---------------------------------------------------- src/view/scene/sceneView.js
// ============================================================
// sceneView.js — Scena 3D di Cesium.
//
// Solo presentazione: disegna ciò che il ViewModel fornisce (stato di
// ogni istante e posa della telecamera attiva, già in coordinate ECEF)
// e inoltra al ViewModel il punto scelto sul globo e gli spostamenti
// della telecamera fatti dall'utente. Le maniglie della posizione e della
// velocità sono disegnate e trascinate da HandleView.
//
// Orologio di Cesium come unica sorgente del tempo: le entità sono
// aggiornate da Cesium con il "time" del frame (CallbackProperty) e
// telecamera, tracce e terne in preRender con lo stesso "time".
// ViewModel.frameAt() è idempotente, quindi nello stesso frame tutti
// usano lo stesso stato.
// ============================================================


// Frecce: partono dalla superficie della sfera della particella e sono
// lunghe "metersPerUnit" metri per unità della grandezza; sotto
// "minMagnitude" sono nascoste.
const ARROW_WIDTH = 12; // [px] (serve per la punta)

// Velocità: la scala è quella delle maniglie (viewModel.velocityScale).
const VELOCITY_ARROW_MIN_MAGNITUDE = 1; // [m/s]

// Componente orizzontale dell'accelerazione di Coriolis (2ω·v·sin φ per
// velocità relativa orizzontale alla latitudine φ): scala scelta perché
// ai poli la freccia sia lunga circa il doppio di quella della velocità
// relativa (2 · 600 s / 2ω ≈ 8·10⁶ s²), alla latitudine φ sin φ volte
// tanto. La soglia corrisponde a circa 0,7 m/s di velocità relativa ai
// poli.
const CORIOLIS_ARROW = { metersPerUnit: 8e6, minMagnitude: 1e-4 }; // [m per m/s²], [m/s²]

// Asse di rotazione: solo i due tratti esterni, dalla superficie di
// ciascun polo verso lo spazio (nulla traspare attraverso il globo).
const AXIS_HALF_LENGTH = 9000000; // [m] dal centro della Terra
const AXIS_WIDTH = 1.5;           // [px]

// Terne di riferimento: assi lunghi sempre FRAME_AXIS_PIXELS a schermo.
const FRAME_AXIS_PIXELS = 70; // [px]
const FRAME_LINE_WIDTH = 3;   // [px]

// Nomi delle frecce della velocità (mostrati da Cesium alla selezione).
const VELOCITY_ARROW_NAMES = {
    eci: "Velocità assoluta (ECI)",
    ecef: "Velocità relativa (ECEF)"
};

class SceneView {
    #viewer;
    #vm;
    #camera;
    #arrows;
    #coriolisArrow;
    #tracks;
    #framePolylines;
    #positionHandle;
    #velocityHandles;
    #scratchPixelSphere = new Cesium.BoundingSphere();

    constructor(viewer, viewModel) {
        this.#viewer = viewer;
        this.#vm = viewModel;
        this.#camera = new CameraRig(viewer);

        this.#addParticle();
        const velocityArrow = { metersPerUnit: viewModel.velocityScale, minMagnitude: VELOCITY_ARROW_MIN_MAGNITUDE };
        this.#arrows = bySystem((system) => this.#addArrow(
            VELOCITY_ARROW_NAMES[system], PALETTE[system], (frame) => frame.velocities[system], velocityArrow
        ));
        this.#coriolisArrow = this.#addArrow(
            "Accelerazione di Coriolis orizzontale (ECEF)", PALETTE.coriolis, (frame) => frame.coriolis, CORIOLIS_ARROW
        );
        this.#tracks = bySystem((system) => new TrackLayer(viewer.scene.primitives, cesiumColor(PALETTE[system])));
        this.#addRotationAxis();
        this.#framePolylines = this.#addReferenceFrames();
        this.#positionHandle = this.#addHandle(
            viewModel.startPositionControl, cartesianHandleShape, (frame) => frame.positionHandle
        );
        this.#velocityHandles = bySystem((system) => this.#addHandle(
            viewModel.velocityControls[system], sphericalHandleShape, (frame) => frame.velocityHandles[system]
        ));
        this.#installPicking();

        viewModel.on("change", () => this.#render());
        // Il ViewModel inquadra solo le telecamere non spostate dall'utente.
        viewModel.on("startPositionLocated", () => this.#frameStartPosition());
        viewer.scene.preRender.addEventListener((scene, time) => this.#update(time));

        this.#frameStartPosition();
        this.#render();
    }

    // Oggetti della scena per i test end-to-end.
    get testObjects() {
        return {
            arrows: this.#arrows,
            coriolisArrow: this.#coriolisArrow,
            frames: this.#framePolylines,
            positionHandle: this.#positionHandle.figures,
            velocityHandles: bySystem((system) => this.#velocityHandles[system].figures)
        };
    }

    // --------------------------------------------------
    // AGGIORNAMENTO
    // --------------------------------------------------

    // Secondi simulati all'istante "time" dell'orologio di Cesium
    // (dell'istante corrente se non indicato).
    #secondsAt(time = this.#viewer.clock.currentTime) {
        return Cesium.JulianDate.secondsDifference(time, this.#viewer.clock.startTime);
    }

    // Stato del ViewModel all'istante "time" dell'orologio di Cesium.
    #frameAt(time) {
        return this.#vm.frameAt(this.#secondsAt(time));
    }

    // Inquadratura iniziale sulla posizione iniziale, mostrata subito.
    #frameStartPosition() {
        this.#vm.frameStartPosition(this.#camera.tanHalfFovWidth);
        this.#showCamera(this.#secondsAt());
    }

    // Registra nel modello l'eventuale spostamento della telecamera fatto
    // dall'utente, poi mostra la posa della telecamera attiva
    // all'istante "seconds".
    #showCamera(seconds) {
        const vm = this.#vm;
        const move = this.#camera.takeUserMove();
        if (move) {
            vm.moveCamera(move.system, move.pose, move.seconds);
        }
        this.#camera.apply(vm.cameraMode, seconds, vm.cameraPose(seconds));
    }

    // Stato del ViewModel che non dipende dal tempo.
    #render() {
        const vm = this.#vm;
        REFERENCE_SYSTEMS.forEach((system) => {
            this.#arrows[system].show = vm.visibility.velocity[system];
            this.#tracks[system].show = vm.visibility.track[system];
            this.#framePolylines[system].forEach((polyline) => {
                polyline.show = vm.visibility.frame[system];
            });
        });
        this.#coriolisArrow.show = vm.visibility.coriolis.ecef;

        this.#viewer.canvas.style.cursor = vm.pickMode ? "crosshair" : "";
        // Subito, senza attendere il frame: la telecamera attiva può
        // essere cambiata.
        this.#showCamera(this.#secondsAt());
    }

    // A ogni frame, prima del rendering.
    #update(time) {
        const frame = this.#frameAt(time);
        this.#showCamera(frame.seconds);
        this.#updateTracks(frame);
        // Dopo la telecamera: la dimensione a schermo usa la sua posa.
        this.#updateReferenceFrames(frame);
    }

    // --------------------------------------------------
    // PARTICELLA E FRECCE
    // --------------------------------------------------

    #addParticle() {
        const r = this.#vm.particleRadius;
        this.#viewer.entities.add({
            name: "Particella",
            position: new Cesium.CallbackProperty((time, result) => {
                return Cesium.Cartesian3.clone(this.#frameAt(time).sphereCenterEcef, result);
            }, false),
            ellipsoid: {
                radii: new Cesium.Cartesian3(r, r, r),
                material: cesiumColor(PALETTE.particle).withAlpha(0.85)
            }
        });
    }

    // Freccia di nome "name" e colore "cssColor", aggiornata da Cesium a
    // ogni frame. "arrowOf(frame)" ricava dallo stato dell'istante la
    // freccia { position, vector } (ECEF); "scale" è { metersPerUnit,
    // minMagnitude } (vedi le costanti delle frecce).
    #addArrow(name, cssColor, arrowOf, scale) {
        const arrowAt = (time) => arrowOf(this.#frameAt(time));
        const positions = (time) => {
            const { position: center, vector } = arrowAt(time);
            const magnitude = Cesium.Cartesian3.magnitude(vector);
            if (magnitude < scale.minMagnitude) {
                return [Cesium.Cartesian3.clone(center), Cesium.Cartesian3.clone(center)];
            }
            const direction = Cesium.Cartesian3.normalize(vector, new Cesium.Cartesian3());
            const tail = pointAlong(center, direction, this.#vm.particleRadius);
            return [tail, pointAlong(tail, direction, magnitude * scale.metersPerUnit)];
        };

        return this.#viewer.entities.add({
            name: name,
            polyline: {
                positions: new Cesium.CallbackProperty(positions, false),
                show: new Cesium.CallbackProperty((time) => {
                    return Cesium.Cartesian3.magnitude(arrowAt(time).vector) >= scale.minMagnitude;
                }, false),
                width: ARROW_WIDTH,
                // NONE: segmento rettilineo nello spazio.
                arcType: Cesium.ArcType.NONE,
                material: new Cesium.PolylineArrowMaterialProperty(cesiumColor(cssColor))
            }
        });
    }

    // Maniglia del controllo "control", con la forma data da
    // "shapeOf(control)" (vedi handleShapes.js). "poseOf(frame)" ricava la
    // sua posa dallo stato dell'istante.
    #addHandle(control, shapeOf, poseOf) {
        return new HandleView(
            this.#viewer, this.#vm, control, shapeOf(control), (time) => poseOf(this.#frameAt(time))
        );
    }

    // --------------------------------------------------
    // TRAIETTORIE
    // --------------------------------------------------
    //
    // Vertici nelle coordinate della traiettoria, disegnati con la
    // matrice verso ECEF dell'istante fornita dal ViewModel:
    // - relativa (verde): figlia della Terra, ruota con la Terra;
    // - assoluta (rossa): figlia di World, resta ferma nello spazio.

    // Aggiorna la posa delle tracce e aggiunge i punti nuovi.
    #updateTracks(frame) {
        REFERENCE_SYSTEMS.forEach((system) => {
            this.#tracks[system].setModelMatrix(frame.trajectoryTransforms[system]);
            this.#tracks[system].sync(this.#vm.trajectory(system));
        });
    }

    // --------------------------------------------------
    // ASSE DI ROTAZIONE
    // --------------------------------------------------

    // Due tratti lungo l'asse fornito dal ViewModel, dalla superficie
    // di ciascun polo fino a AXIS_HALF_LENGTH dal centro.
    #addRotationAxis() {
        const polarRadius = Cesium.Ellipsoid.WGS84.radii.z;
        const direction = this.#vm.rotationAxis;
        const along = (distance) => Cesium.Cartesian3.multiplyByScalar(direction, distance, new Cesium.Cartesian3());
        [["Nord", +1], ["Sud", -1]].forEach(([pole, sign]) => {
            this.#viewer.entities.add({
                name: `Asse di rotazione (${pole})`,
                polyline: {
                    positions: [along(sign * polarRadius), along(sign * AXIS_HALF_LENGTH)],
                    arcType: Cesium.ArcType.NONE,
                    width: AXIS_WIDTH,
                    material: cesiumColor(PALETTE.rotationAxis)
                }
            });
        });
    }

    // --------------------------------------------------
    // TERNE DI RIFERIMENTO NELLA POSIZIONE INIZIALE
    // --------------------------------------------------
    //
    // X (rosso) Est, Y (verde) Nord, Z (blu) Su: una terna solidale con
    // la Terra (ECEF) e una ferma nello spazio inerziale (ECI).

    // Tre polilinee (E, N, U) per terna; posizioni impostate da
    // #updateReferenceFrames().
    #addReferenceFrames() {
        const collection = this.#viewer.scene.primitives.add(new Cesium.PolylineCollection());
        const createAxes = () => PALETTE.frameAxes.map((cssColor) => collection.add({
            positions: [new Cesium.Cartesian3(0, 0, 0), new Cesium.Cartesian3(1, 0, 0)],
            width: FRAME_LINE_WIDTH,
            material: Cesium.Material.fromType("Color", { color: cesiumColor(cssColor) })
        }));
        // La terna ECI è creata per ultima: a t = 0, quando le due
        // coincidono, è disegnata sopra.
        return { ecef: createAxes(), eci: createAxes() };
    }

    // Porta le terne nella posizione dell'istante, con assi lunghi
    // FRAME_AXIS_PIXELS a schermo.
    #updateReferenceFrames(frame) {
        REFERENCE_SYSTEMS.forEach((system) => {
            const { position: origin, axes } = frame.referenceFrames[system];
            const length = FRAME_AXIS_PIXELS * this.#metersPerPixelAt(origin);
            this.#framePolylines[system].forEach((polyline, i) => {
                polyline.positions = [Cesium.Cartesian3.clone(origin), pointAlong(origin, axes[i], length)];
            });
        });
    }

    // Metri corrispondenti a un pixel alla distanza di "origin".
    #metersPerPixelAt(origin) {
        const scene = this.#viewer.scene;
        const sphere = this.#scratchPixelSphere;
        sphere.center = origin;
        sphere.radius = 0;
        return scene.camera.getPixelSize(sphere, scene.drawingBufferWidth, scene.drawingBufferHeight);
    }

    // --------------------------------------------------
    // SELEZIONE DEL PUNTO SULLA SUPERFICIE
    // --------------------------------------------------
    //
    // In modalità selezione il clic sinistro sul globo sceglie il punto;
    // un clic nello spazio è ignorato. Il trascinamento continua a
    // ruotare la vista.

    // Registra il gestore del clic sinistro.
    #installPicking() {
        const viewer = this.#viewer;
        const handler = new Cesium.ScreenSpaceEventHandler(viewer.canvas);
        handler.setInputAction((click) => {
            if (!this.#vm.pickMode) {
                return;
            }
            const ray = viewer.camera.getPickRay(click.position);
            const picked = Cesium.defined(ray) ? viewer.scene.globe.pick(ray, viewer.scene) : undefined;
            if (!Cesium.defined(picked)) {
                return;
            }
            // Punto in ECEF all'istante corrente, usato come punto
            // geografico: la simulazione riparte da t = 0 (ECI = ECEF).
            const cartographic = Cesium.Cartographic.fromCartesian(picked);
            const accepted = this.#vm.pickStartPosition(
                Cesium.Math.toDegrees(cartographic.latitude),
                Cesium.Math.toDegrees(cartographic.longitude)
            );
            if (accepted) {
                viewer.selectedEntity = undefined;
            }
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    }
}

// ---------------------------------------------------- src/viewmodel/handleControl.js
// ============================================================
// handleControl.js — Parte comune ai controlli che modificano una
// grandezza sia dai campi del pannello sia da una maniglia nella scena:
// CartesianControl e SphericalControl (vedi HANDLE_CONTROL.md).
//
// Parametri comuni di un'istanza:
//   terna di riferimento e dimensione della maniglia
//                              -> ControlHandle (modello)
//   condizione di attivazione  -> isActive()
//   effetto della modifica     -> edit(change)
// La sezione del pannello e le etichette dei campi sono scelte da
// PanelView. Le sottoclassi aggiungono le singole coordinate della
// grandezza e le loro unità.
// ============================================================

class HandleControl {
    #handle;
    #isActive;
    #edit;
    #notify;

    // "handle": maniglia con la grandezza che modifica (ControlHandle);
    // "isActive()": vero se la grandezza si può modificare;
    // "edit(change)": esegue la modifica change() con i suoi effetti
    //   sull'applicazione, oppure la ignora se il controllo non è attivo;
    // "notify()": avvisa le viste che lo stato del controllo è cambiato.
    constructor(handle, { isActive, edit, notify }) {
        this.#handle = handle;
        this.#isActive = isActive;
        this.#edit = edit;
        this.#notify = notify;
    }

    // Vero se il controllo è attivo.
    get active() {
        return this.#isActive();
    }

    // --------------------------------------------------
    // COORDINATE
    // --------------------------------------------------

    // Copia delle coordinate della grandezza controllata.
    get coordinates() {
        return this.#handle.target.coordinates;
    }

    // Modifica una o più coordinate ("changes" come nel metodo change
    // della grandezza controllata, che le valida).
    change(changes) {
        this.#edit(() => this.#handle.target.change(changes));
    }

    // Vero se il campo della modalità "mode" è attivo.
    isFieldActive(mode) {
        return this.active && this.#handle.isModeAllowed(mode);
    }

    // --------------------------------------------------
    // MANIGLIA
    // --------------------------------------------------

    // Modalità della maniglia, nell'ordine delle figure rossa, verde e
    // blu.
    get handleModes() {
        return this.#handle.modes;
    }

    // Modalità attiva (una di handleModes) o null.
    get handleMode() {
        return this.#handle.mode;
    }

    // Dimensione della maniglia [m].
    get handleSize() {
        return this.#handle.size;
    }

    // La maniglia si vede quando ha una modalità, il controllo è attivo e
    // le sue figure hanno estensione.
    get handleVisible() {
        return this.handleMode !== null && this.active && this.#handle.hasExtent;
    }

    // Imposta la modalità della maniglia (una di handleModes o null). Una
    // modalità è accettata solo se il controllo è attivo e la maniglia la
    // ammette. Restituisce true se la modalità richiesta è quella attiva.
    setHandleMode(mode) {
        if (mode !== this.handleMode && (mode === null || this.active) && this.#handle.isModeAllowed(mode)) {
            this.#handle.setMode(mode);
            this.#notify();
        }
        return this.handleMode === mode && (mode === null || this.active);
    }

    // Inizio del trascinamento della maniglia. Restituisce true se il
    // trascinamento è possibile.
    beginDrag() {
        if (this.handleVisible) {
            this.#handle.beginDrag();
        }
        return this.#handle.dragging;
    }

    // Trascinamento: "offset" è lo spostamento dall'inizio nella modalità
    // attiva, in gradi sugli angoli e in metri sulle lunghezze.
    drag(offset) {
        if (this.#handle.dragging) {
            this.#edit(() => this.#handle.drag(offset));
        }
    }

    // Fine del trascinamento.
    endDrag() {
        this.#handle.endDrag();
    }
}

// ---------------------------------------------------- src/viewmodel/cartesianControl.js
// ============================================================
// cartesianControl.js — Controllo cartesiano generico: stato e comandi
// dei tre campi del pannello e della maniglia nella scena che modificano
// un punto controllato (vedi CARTESIAN_CONTROL.md).
//
// Parametri di un'istanza, oltre a quelli comuni (vedi HandleControl):
//   punto controllato          -> CartesianHandle (modello)
//   unità e passo della quota  -> altitudeUnit, altitudeStep
// ============================================================


class CartesianControl extends HandleControl {
    altitudeUnit; // Unità della quota: { name, meters } (es. "km", 1000)
    altitudeStep; // Passo della quota, in quella unità

    // "handle": maniglia con il suo punto controllato (CartesianHandle);
    // "options": unità e passo della quota, oltre a quelle di
    // HandleControl.
    constructor(handle, { altitudeUnit, altitudeStep, ...options }) {
        super(handle, options);
        this.altitudeUnit = altitudeUnit;
        this.altitudeStep = altitudeStep;
    }

    // Latitudine del punto controllato [°], in [-90°, +90°].
    get latitudeDeg() {
        return this.coordinates.latitudeDeg;
    }

    // Longitudine del punto controllato [°], in [0°, 360°).
    get longitudeDeg() {
        return this.coordinates.longitudeDeg;
    }

    // Quota del punto controllato, nella sua unità.
    get altitude() {
        return this.coordinates.altitude / this.altitudeUnit.meters;
    }

    setLatitude(deg) {
        this.change({ latitudeDeg: deg });
    }

    setLongitude(deg) {
        this.change({ longitudeDeg: deg });
    }

    setAltitude(altitude) {
        this.change({ altitude: altitude * this.altitudeUnit.meters });
    }
}

// ---------------------------------------------------- src/viewmodel/observable.js
// ============================================================
// observable.js — Notifica di eventi con nome, base del ViewModel.
// ============================================================

class Observable {
    #listeners = new Map(); // nome dell'evento -> funzioni registrate

    // Registra "listener", chiamato a ogni emissione di "event".
    on(event, listener) {
        if (!this.#listeners.has(event)) {
            this.#listeners.set(event, []);
        }
        this.#listeners.get(event).push(listener);
    }

    // Chiama, nell'ordine di registrazione, le funzioni registrate per
    // "event", passando loro "args".
    emit(event, ...args) {
        (this.#listeners.get(event) || []).forEach((listener) => listener(...args));
    }
}

// ---------------------------------------------------- src/viewmodel/sphericalControl.js
// ============================================================
// sphericalControl.js — Controllo sferico generico: stato e comandi dei
// tre campi del pannello e della maniglia nella scena che modificano un
// vettore controllato (vedi SPHERICAL_CONTROL.md).
//
// Parametri di un'istanza, oltre a quelli comuni (vedi HandleControl):
//   vettore controllato e scala del vettore -> SphericalHandle (modello)
//   unità e passo del modulo   -> magnitudeUnit, magnitudeStep
// ============================================================


class SphericalControl extends HandleControl {
    magnitudeUnit; // Unità del modulo: { name } (es. "km/h")
    magnitudeStep; // Passo del modulo, in quella unità

    #handle;

    // "handle": maniglia con il suo vettore controllato (SphericalHandle);
    // "options": unità e passo del modulo, oltre a quelle di
    // HandleControl.
    constructor(handle, { magnitudeUnit, magnitudeStep, ...options }) {
        super(handle, options);
        this.#handle = handle;
        this.magnitudeUnit = magnitudeUnit;
        this.magnitudeStep = magnitudeStep;
    }

    // Modulo del vettore controllato, nella sua unità.
    get magnitude() {
        return this.coordinates.magnitude;
    }

    // Azimuth del vettore controllato [°], in [0°, 360°).
    get azimuthDeg() {
        return this.coordinates.azimuthDeg;
    }

    // Elevazione del vettore controllato [°], in [-90°, +90°].
    get elevationDeg() {
        return this.coordinates.elevationDeg;
    }

    // Distanza dell'estremità del vettore dall'origine della terna di
    // riferimento, nella scena [m].
    get length() {
        return this.#handle.length;
    }

    setMagnitude(magnitude) {
        this.change({ magnitude: magnitude });
    }

    setAzimuth(deg) {
        this.change({ azimuthDeg: deg });
    }

    setElevation(deg) {
        this.change({ elevationDeg: deg });
    }
}

// ---------------------------------------------------- src/viewmodel/simulationViewModel.js
// ============================================================
// simulationViewModel.js — Stato e comandi dell'interfaccia.
//
// Collega le viste al modello (Simulation). Non conosce componenti
// dell'interfaccia: riceve il tempo e la posizione geografica tramite
// le interfacce SimulationClock e GeolocationService.
//
// Ogni elemento della scena corrisponde a un nodo della gerarchia del
// modello (SceneNode, vedi Simulation):
//   Terra                                               -> Earth
//   particella                                          -> Particle
//   frecce della velocità e dell'accelerazione di Coriolis -> Arrow
//   traiettorie                                         -> Trajectory
//   terne nella posizione iniziale                      -> EnuFrame
//   maniglia della posizione iniziale                   -> CartesianHandle
//   maniglie della velocità iniziale                    -> SphericalHandle
//   asse di rotazione                                   -> RotationAxis
//   telecamere ECI ed ECEF                              -> Camera
// Cesium disegna nel sistema ECEF: il ViewModel esprime ogni elemento
// nelle coordinate della Terra.
//
// Eventi emessi (vedi Observable):
//   "change"            lo stato mostrato dalle viste è cambiato
//   "frame" (frame)     calcolato lo stato di un nuovo istante
//   "error" (message)   messaggio per l'utente (undefined = nascondi)
//   "startPositionLocated" latitudine e longitudine iniziali prese
//                         dalla posizione del PC
// ============================================================


const PICK_REQUIRES_RESET_MESSAGE =
    "Per selezionare un nuovo punto premi prima il pulsante Stop.";

class SimulationViewModel extends Observable {
    // Telecamera attiva: quella ferma in "eci" oppure quella ferma in
    // "ecef". Ognuna conserva la propria posa.
    cameraMode = "eci";

    // Vero mentre si attende il clic sul globo che sceglie il punto.
    pickMode = false;

    // Oggetti visibili, per tipo e sistema di riferimento.
    visibility = {
        frame: { eci: true, ecef: true },
        track: { eci: true, ecef: true },
        velocity: { eci: true, ecef: true },
        coriolis: { ecef: true } // Solo relativa alla Terra
    };

    // Controllo della posizione iniziale (CartesianControl).
    startPositionControl;

    // Controlli della velocità iniziale assoluta (eci) e relativa (ecef)
    // (SphericalControl): l'ultima velocità modificata determina l'altra.
    velocityControls;

    #simulation;
    #particle;
    #clock;
    #geolocation;
    #frame;

    // "clock" e "geolocation" devono implementare SimulationClock e
    // GeolocationService. Parte da t = 0.
    constructor(simulation, clock, geolocation) {
        super();
        this.#simulation = simulation;
        this.#particle = simulation.particle;
        this.#clock = requireImplementation(clock, SimulationClock);
        this.#geolocation = requireImplementation(geolocation, GeolocationService);
        // Attivazione ed effetto delle modifiche comuni ai controlli
        // delle condizioni a t = 0.
        const atStart = {
            isActive: () => this.editableAtStart,
            edit: (change) => this.#editAtStart(change),
            notify: () => this.emit("change")
        };
        this.startPositionControl = new CartesianControl(
            this.#particle.positionHandle,
            { altitudeUnit: { name: "km", meters: 1000 }, altitudeStep: 10, ...atStart }
        );
        this.velocityControls = bySystem((system) => new SphericalControl(
            this.#particle.velocityHandles[system],
            { magnitudeUnit: { name: "km/h" }, magnitudeStep: 100, ...atStart }
        ));
        this.#restarted();
    }

    // --------------------------------------------------
    // PROPRIETÀ
    // --------------------------------------------------

    // Vero mentre il tempo simulato scorre.
    get running() {
        return this.#clock.running;
    }

    // Il modello di Terra si modifica solo a simulazione ferma o in
    // pausa (posizione iniziale e velocità iniziale solo a t = 0, vedi
    // editableAtStart).
    get editable() {
        return !this.running;
    }

    // Posizione iniziale e velocità iniziale si modificano solo a
    // simulazione ferma a t = 0: non in pausa né durante la simulazione.
    get editableAtStart() {
        return this.editable && this.#clock.isAtStart();
    }

    // Modello di Terra: sfera (true) o ellissoide (false).
    get sphericalEarth() {
        return this.#simulation.earth.spherical;
    }

    // Raggio della particella [m].
    get particleRadius() {
        return this.#particle.radius;
    }

    // Posa { position, direction, up } della telecamera attiva in ECEF
    // all'istante "seconds" [s simulati].
    cameraPose(seconds) {
        return this.#simulation.cameras[this.cameraMode].expressedIn(this.#simulation.earth, seconds);
    }

    // Scala con cui le velocità sono rappresentate nella scena [m per m/s].
    get velocityScale() {
        return VELOCITY_METERS_PER_MS;
    }

    // Direzione dell'asse di rotazione terrestre (verso il Polo Nord), in
    // ECEF. La Terra ruota attorno all'asse, quindi è la stessa in ogni
    // istante.
    get rotationAxis() {
        const { earth, rotationAxis } = this.#simulation;
        return rotationAxis.axesIn(earth, 0)[2]; // L'asse è l'asse Z del nodo
    }

    // Traiettoria assoluta ("eci") o relativa ("ecef") della particella:
    // { points, revision } (vedi Trajectory). I punti sono nelle
    // coordinate della traiettoria (vedi frameAt().trajectoryTransforms),
    // in sola lettura.
    trajectory(system) {
        const { points, revision } = this.#particle.trajectories[system];
        return { points, revision };
    }

    // Ultimo istante calcolato (vedi frameAt).
    get frame() {
        return this.#frame;
    }

    // --------------------------------------------------
    // COMANDI
    // --------------------------------------------------

    // Avvia o mette in pausa la simulazione; l'avvio chiude la
    // selezione del punto e disattiva le maniglie (i controlli di
    // posizione e velocità perdono il focus).
    togglePlay() {
        this.#clock.running = !this.#clock.running;
        if (this.running) {
            this.pickMode = false;
            [this.startPositionControl, ...Object.values(this.velocityControls)].forEach((control) => {
                control.setHandleMode(null);
            });
        }
        this.emit("change");
    }

    // Stop = Reset: riporta la simulazione a t = 0 con le condizioni
    // iniziali correnti.
    stop() {
        this.#editSetup(() => this.#hideError());
    }

    // Il punto si può scegliere solo a t = 0; uscire dalla modalità
    // di selezione è sempre permesso.
    togglePickMode() {
        if (this.running) {
            return;
        }
        if (!this.pickMode && !this.editableAtStart) {
            this.emit("error", PICK_REQUIRES_RESET_MESSAGE);
            return;
        }
        this.#hideError();
        this.pickMode = !this.pickMode;
        this.emit("change");
    }

    // Punto scelto sul globo. Restituisce true se è stato accettato.
    pickStartPosition(latitudeDeg, longitudeDeg) {
        if (!this.pickMode || !this.editableAtStart) {
            return false;
        }
        this.pickMode = false;
        this.startPositionControl.change({ latitudeDeg, longitudeDeg });
        return true;
    }

    // Modello di Terra: sfera (true) o ellissoide (false). La simulazione
    // riparte da t = 0 (vedi #editSetup).
    setSphericalEarth(spherical) {
        this.#editSetup(() => {
            this.#simulation.earth.spherical = spherical;
        });
    }

    // Telecamera attiva ("eci" o "ecef"). Attivo anche durante la
    // simulazione.
    setCameraMode(mode) {
        this.cameraMode = mode;
        this.emit("change");
    }

    // L'utente ha spostato la telecamera "system": "pose" è la nuova
    // posa in ECEF all'istante "seconds" [s simulati].
    moveCamera(system, pose, seconds) {
        const camera = this.#simulation.cameras[system];
        camera.setFrom(this.#simulation.earth, pose, seconds);
        camera.movedByUser = true;
    }

    // Inquadra la posizione iniziale con le telecamere che l'utente non
    // ha ancora spostato. "tanHalfFovWidth": tangente del semiangolo
    // del campo visivo lungo la larghezza della vista.
    frameStartPosition(tanHalfFovWidth) {
        const startFrame = this.#particle.startFrames.ecef; // Terna locale relativa
        Object.values(this.#simulation.cameras)
            .filter((camera) => !camera.movedByUser)
            .forEach((camera) => camera.frameStartPosition(startFrame, tanHalfFovWidth));
    }

    // item: "frame", "track" o "velocity"; frame: "eci" o "ecef".
    // Attivo anche durante la simulazione: agisce solo sulla vista.
    setVisibility(item, frame, show) {
        this.visibility[item][frame] = show;
        this.emit("change");
    }

    // Usa la posizione del PC come latitudine e longitudine iniziali,
    // se nel frattempo l'utente non ha già scelto un punto o avviato la
    // simulazione.
    async locateStartPosition() {
        const control = this.startPositionControl;
        const fallbackLatitude = control.latitudeDeg;
        const fallbackLongitude = control.longitudeDeg;
        const position = await this.#geolocation.getCurrentPosition();

        const untouched =
            control.active &&
            control.latitudeDeg === fallbackLatitude &&
            control.longitudeDeg === fallbackLongitude;
        if (!position || !untouched) {
            return;
        }
        control.change({
            latitudeDeg: position.latitudeDeg,
            longitudeDeg: position.longitudeDeg
        });
        this.emit("startPositionLocated");
    }

    // --------------------------------------------------
    // STATO A UN ISTANTE
    // --------------------------------------------------

    // Stato della scena all'istante "seconds" [s simulati], in
    // coordinate ECEF pronte per essere disegnate. È idempotente: le
    // chiamate successive con lo stesso istante restituiscono lo stesso
    // oggetto.
    frameAt(seconds) {
        if (this.#frame && this.#frame.seconds === seconds) {
            return this.#frame;
        }
        this.#simulation.advanceTo(seconds);

        const earth = this.#simulation.earth;
        const particle = this.#particle;
        const state = particle.state;
        const particlePositionEcef = particle.pointTo(earth, seconds, state.position);
        const velocities = bySystem((system) => particle.velocityArrows[system].expressedIn(earth, seconds));
        const speedKmh = (system) => Cesium.Cartesian3.magnitude(velocities[system].vector) * KMH_PER_MS;
        const coriolis = particle.coriolisArrow.expressedIn(earth, seconds);

        this.#frame = {
            seconds: seconds,
            // Baricentro della particella e centro della sfera disegnata.
            particlePositionEcef: particlePositionEcef,
            sphereCenterEcef: particle.pointTo(earth, seconds, state.sphereCenter),
            // Velocità assoluta (eci) e relativa (ecef): { position, vector }.
            velocities: velocities,
            // Componente orizzontale dell'accelerazione di Coriolis:
            // { position, vector }.
            coriolis: coriolis,
            // Terne nella posizione iniziale: { position, axes: [E, N, U] }.
            referenceFrames: bySystem((system) => particle.startFrames[system].poseIn(earth, seconds)),
            // Maniglia della posizione iniziale: { position, axes: [E, N, U] }.
            positionHandle: particle.positionHandle.poseIn(earth, seconds),
            // Maniglie della velocità iniziale, assoluta e relativa.
            velocityHandles: bySystem((system) => particle.velocityHandles[system].poseIn(earth, seconds)),
            // Matrici dalle coordinate delle traiettorie (vedi
            // trajectory()) a ECEF.
            trajectoryTransforms: bySystem((system) => particle.trajectories[system].transformTo(earth, seconds)),
            status: {
                ...geographicPosition(earth.model, particlePositionEcef),
                timeSeconds: seconds,
                altitudeKm: state.altitude / 1000,
                speedEcefKmh: speedKmh("ecef"),
                speedEciKmh: speedKmh("eci"),
                coriolisMs2: Cesium.Cartesian3.magnitude(coriolis.vector)
            }
        };
        this.emit("frame", this.#frame);
        return this.#frame;
    }

    // --------------------------------------------------
    // INTERNI
    // --------------------------------------------------

    // Modifica delle condizioni iniziali: ignorata durante la simulazione
    // (la notifica riallinea comunque le viste), altrimenti la
    // simulazione riparte da t = 0 con le nuove condizioni.
    #editSetup(change) {
        if (this.running) {
            this.emit("change");
            return;
        }
        change();
        this.#restarted();
    }

    // Riporta modello e orologio a t = 0 e notifica le viste.
    #restarted() {
        this.#simulation.reset();
        this.#clock.reset();
        this.#frame = undefined;
        this.frameAt(0);
        this.emit("change");
    }

    // Modifica "change" della posizione iniziale o della velocità
    // iniziale: ignorata se non si è a t = 0 a simulazione ferma (la
    // notifica riallinea comunque le viste).
    #editAtStart(change) {
        if (!this.editableAtStart) {
            this.emit("change");
            return;
        }
        this.#editSetup(change);
    }

    // Chiede alle viste di nascondere il messaggio di errore.
    #hideError() {
        this.emit("error", undefined);
    }
}

// Latitudine geodetica WGS84 e longitudine in [0°, 360°) di un punto
// ECEF: quelle del punto dell'ellissoide attraversato dalla normale
// locale del modello di Terra "earthModel". Sono le stesse coordinate
// della posizione iniziale, con entrambi i modelli.
function geographicPosition(earthModel, pointEcef) {
    const ellipsoidPoint = earthModel.ellipsoidPoint(pointEcef);
    if (!Cesium.defined(ellipsoidPoint)) {
        return { latitudeDeg: undefined, longitudeDeg: undefined };
    }
    const cartographic = Cesium.Cartographic.fromCartesian(ellipsoidPoint, WGS84);
    return {
        latitudeDeg: Cesium.Math.toDegrees(cartographic.latitude),
        longitudeDeg: normalizeDegrees(Cesium.Math.toDegrees(cartographic.longitude))
    };
}

// ---------------------------------------------------- src/main.js
// ============================================================
// main.js — Avvio dell'applicazione (composition root).
//
// Crea il modello, le implementazioni delle interfacce dei servizi,
// il ViewModel e le viste, e li collega. È l'unico punto che conosce
// tutte le classi concrete.
//
//   Modello      Simulation, Particle       (src/model)
//   Servizi      CesiumSimulationClock,     (src/services)
//                BrowserGeolocationService
//   ViewModel    SimulationViewModel        (src/viewmodel)
//   Viste        PanelView, SceneView       (src/view)
// ============================================================


const TIME_SCALE = 600; // 1 secondo reale = 600 secondi simulati

const viewer = new Cesium.Viewer("cesiumContainer", {
    animation: false,
    timeline: false,
    // Oggetti semitrasparenti (sfera, frecce, figure inattive delle
    // maniglie) disegnati dal più lontano al più vicino. Il metodo
    // predefinito di Cesium, indipendente dall'ordine, non li mostra su
    // alcuni telefoni Android (visto su Ulefone Armor 8 Pro).
    orderIndependentTranslucency: false
});

const simulation = new Simulation();
const viewModel = new SimulationViewModel(
    simulation,
    new CesiumSimulationClock(viewer.clock, TIME_SCALE),
    new BrowserGeolocationService(navigator.geolocation)
);

// Prima il pannello: dà alla vista 3D la sua dimensione definitiva,
// usata dalla scena per l'inquadratura iniziale.
new PanelView(viewer.container, viewModel);
const sceneView = new SceneView(viewer, viewModel);

viewModel.locateStartPosition();

// Oggetto in sola lettura usato dai test end-to-end (Playwright) per
// verificare lo stato della scena. Non ha effetti sulla simulazione.
window.__coriolis = {
    viewer: viewer,
    simulation: simulation,
    particle: simulation.particle,
    // Letta al momento, perché cambia durante l'uso.
    get cameraMode() {
        return viewModel.cameraMode;
    },
    ...sceneView.testObjects
};

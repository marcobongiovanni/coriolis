// ============================================================
// FILE GENERATO da scripts/build.ts — non modificarlo qui.
// Modifica i file di src/, poi esegui
// "npm run sandcastle" e incolla questo file in Sandcastle.
// ============================================================

function pointAlong(
    origin, direction, distance, result = new Cesium.Cartesian3()
) {
    Cesium.Cartesian3.multiplyByScalar(direction, distance, result);
    return Cesium.Cartesian3.add(origin, result, result);
}

const scratchAlongNormal = new Cesium.Cartesian3();

function tangentialComponent(vector, normal, result = new Cesium.Cartesian3()) {
    const along = Cesium.Cartesian3.dot(vector, normal);
    return Cesium.Cartesian3.subtract(
        vector, Cesium.Cartesian3.multiplyByScalar(normal, along, scratchAlongNormal), result
    );
}

function matrixAxes(matrix) {
    return [0, 1, 2].map((i) => Cesium.Matrix3.getColumn(matrix, i, new Cesium.Cartesian3()));
}

const UNIT_AXES = [Cesium.Cartesian3.UNIT_X, Cesium.Cartesian3.UNIT_Y, Cesium.Cartesian3.UNIT_Z];

class SceneNode {
    parent = null;
    children = [];

    position = new Cesium.Cartesian3();
    orientation = Cesium.Matrix3.clone(Cesium.Matrix3.IDENTITY);

    addChild(child) {
        if (child.parent) {
            child.parent.removeChild(child);
        }
        child.parent = this;
        this.children.push(child);
        return child;
    }

    removeChild(child) {
        const index = this.children.indexOf(child);
        if (index >= 0) {
            this.children.splice(index, 1);
            child.parent = null;
        }
    }

    get axes() {
        return matrixAxes(this.orientation);
    }

    setPose(position, axes) {
        Cesium.Cartesian3.clone(position, this.position);
        axes.forEach((axis, i) => Cesium.Matrix3.setColumn(this.orientation, i, axis, this.orientation));
    }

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

    localPosition(seconds, result = new Cesium.Cartesian3()) {
        return Cesium.Cartesian3.clone(this.position, result);
    }

    localOrientation(seconds, result = new Cesium.Matrix3()) {
        return Cesium.Matrix3.clone(this.orientation, result);
    }

    localTransform(seconds, result = new Cesium.Matrix4()) {
        return Cesium.Matrix4.fromRotationTranslation(
            this.localOrientation(seconds), this.localPosition(seconds), result
        );
    }

    worldTransform(seconds, result = new Cesium.Matrix4()) {
        const local = new Cesium.Matrix4();
        this.localTransform(seconds, result);
        for (let node = this.parent; node; node = node.parent) {
            Cesium.Matrix4.multiplyTransformation(node.localTransform(seconds, local), result, result);
        }
        return result;
    }

    transformTo(target, seconds, result = new Cesium.Matrix4()) {
        const toWorld = this.worldTransform(seconds, result);
        const fromWorld = Cesium.Matrix4.inverseTransformation(
            target.worldTransform(seconds), new Cesium.Matrix4()
        );
        return Cesium.Matrix4.multiplyTransformation(fromWorld, toWorld, result);
    }

    pointTo(target, seconds, point, result = new Cesium.Cartesian3()) {
        return Cesium.Matrix4.multiplyByPoint(this.transformTo(target, seconds), point, result);
    }

    vectorTo(target, seconds, vector, result = new Cesium.Cartesian3()) {
        return Cesium.Matrix4.multiplyByPointAsVector(this.transformTo(target, seconds), vector, result);
    }

    positionIn(target, seconds, result = new Cesium.Cartesian3()) {
        return this.pointTo(target, seconds, Cesium.Cartesian3.ZERO, result);
    }

    axesIn(target, seconds) {
        return UNIT_AXES.map((axis) => this.vectorTo(target, seconds, axis));
    }

    poseIn(target, seconds) {
        return { position: this.positionIn(target, seconds), axes: this.axesIn(target, seconds) };
    }
}

const GM = 3.986004418e14;
const EARTH_RADIUS = 6371008.8;
const WGS84 = Cesium.Ellipsoid.WGS84;
const EQUATORIAL_RADIUS = WGS84.radii.x;
const J2 = 1.08262668e-3;
const J4 = -2.37091222e-6;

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
    gravity(position, result) {
        const r2 = Cesium.Cartesian3.magnitudeSquared(position);
        return Cesium.Cartesian3.multiplyByScalar(position, -GM / (r2 * Math.sqrt(r2)), result);
    },

    potential(position) {
        return -GM / Cesium.Cartesian3.magnitude(position);
    },

    heightAboveSurface(position, normalResult) {
        const r = Cesium.Cartesian3.magnitude(position);
        if (r === 0) {
            return undefined;
        }
        Cesium.Cartesian3.divideByScalar(position, r, normalResult);
        return r - EARTH_RADIUS;
    },

    pointAboveSurface(surfacePoint, height, result) {
        const up = Cesium.Cartesian3.normalize(surfacePoint, result);
        return Cesium.Cartesian3.multiplyByScalar(up, EARTH_RADIUS + height, result);
    },

    ellipsoidPoint(position, result) {
        if (Cesium.Cartesian3.magnitudeSquared(position) === 0) {
            return undefined;
        }
        return WGS84.scaleToGeocentricSurface(position, result);
    }
};

const ELLIPSOIDAL_EARTH = {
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

    potential(position) {
        const r = Cesium.Cartesian3.magnitude(position);
        const s = position.z / r;
        const q = (EQUATORIAL_RADIUS / r) ** 2;
        return SPHERICAL_EARTH.potential(position) *
            (1 - J2 * q * legendre2(s) - J4 * q * q * legendre4(s));
    },

    heightAboveSurface(position, normalResult) {
        const surface = WGS84.scaleToGeodeticSurface(position, scratchSurfacePoint);
        if (!Cesium.defined(surface)) {
            return undefined;
        }
        WGS84.geodeticSurfaceNormal(surface, normalResult);
        const offset = Cesium.Cartesian3.subtract(position, surface, scratchSurfaceOffset);
        return Cesium.Cartesian3.dot(offset, normalResult);
    },

    pointAboveSurface(surfacePoint, height, result) {
        const surface = WGS84.scaleToGeodeticSurface(surfacePoint, scratchSurfacePoint);
        const normal = WGS84.geodeticSurfaceNormal(surface, result);
        return pointAlong(surface, normal, height, result);
    },

    ellipsoidPoint(position, result) {
        return WGS84.scaleToGeodeticSurface(position, result);
    }
};

const scratchRotation = new Cesium.Quaternion();

class Earth extends SceneNode {
    spherical = true;

    #rotationAxis;

    constructor(rotationAxis) {
        super();
        this.#rotationAxis = rotationAxis;
    }

    get model() {
        return this.spherical ? SPHERICAL_EARTH : ELLIPSOIDAL_EARTH;
    }

    localOrientation(seconds, result = new Cesium.Matrix3()) {
        const axis = this.#rotationAxis;
        Cesium.Quaternion.fromAxisAngle(axis.direction, axis.angle(seconds), scratchRotation);
        return Cesium.Matrix3.fromQuaternion(scratchRotation, result);
    }
}

const KMH_PER_MS = 3.6;
const METERS_PER_KM = 1000;

const EARTH_ROTATION_AXIS = Cesium.Cartesian3.UNIT_Z;

const REFERENCE_SYSTEMS = ["eci", "ecef"];

function bySystem(create) {
    return Object.fromEntries(REFERENCE_SYSTEMS.map((system) => [system, create(system)]));
}

function dragVelocity(omega, position, result = new Cesium.Cartesian3()) {
    return Cesium.Cartesian3.cross(omega, position, result);
}

const scratchDrag = new Cesium.Cartesian3();

function relativeVelocity(
    omega, position, velocity, result = new Cesium.Cartesian3()
) {
    const drag = dragVelocity(omega, position, scratchDrag);
    return Cesium.Cartesian3.subtract(velocity, drag, result);
}

function coriolisAcceleration(
    omega, relativeVelocity, result = new Cesium.Cartesian3()
) {
    Cesium.Cartesian3.cross(omega, relativeVelocity, result);
    return Cesium.Cartesian3.multiplyByScalar(result, -2, result);
}

function normalizeDegrees(deg) {
    const r = deg % 360;
    const wrapped = r < 0 ? r + 360 : r;
    return wrapped >= 360 ? 0 : wrapped + 0;
}

const scratchEast = new Cesium.Cartesian3();
const scratchNorth = new Cesium.Cartesian3();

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

function directionEnu(azimuthDeg, elevationDeg) {
    const az = Cesium.Math.toRadians(azimuthDeg);
    const el = Cesium.Math.toRadians(elevationDeg);
    return new Cesium.Cartesian3(
        Math.cos(el) * Math.sin(az),
        Math.cos(el) * Math.cos(az),
        Math.sin(el)
    );
}

function limited(value, { min = -Infinity, max = Infinity }) {
    return Math.min(Math.max(value, min), max);
}

function finiteCoordinates(changes) {
    return Object.fromEntries(Object.entries(changes).filter(([, value]) => Number.isFinite(value)));
}

class ValidatedQuantity {
    #coordinates;
    #onChange;

    constructor(defaults, coordinates, onChange = () => {}) {
        this.#coordinates = defaults;
        this.assign(coordinates);
        this.#onChange = onChange;
    }

    validated(coordinates) {
        throw new Error("ValidatedQuantity.validated() non implementato");
    }

    get coordinates() {
        return { ...this.#coordinates };
    }

    change(changes) {
        this.assign(changes);
        this.#onChange();
    }

    assign(changes) {
        this.#coordinates = this.validated({ ...this.#coordinates, ...finiteCoordinates(changes) });
    }
}

const POINT_LIMITS = Object.freeze({
    latitudeDeg: Object.freeze({ min: -90, max: 90 }),
    longitudeDeg: Object.freeze({}),
    altitude: Object.freeze({ min: 0 })
});

function isPoleLatitude(latitudeDeg) {
    return Math.abs(latitudeDeg) === 90;
}

class GeographicPoint extends ValidatedQuantity {
    constructor(coordinates = {}, onChange) {
        super({ latitudeDeg: 0, longitudeDeg: 0, altitude: 0 }, coordinates, onChange);
    }

    validated({ latitudeDeg, longitudeDeg, altitude }) {
        const latitude = limited(latitudeDeg, POINT_LIMITS.latitudeDeg);
        return {
            latitudeDeg: latitude,
            longitudeDeg: this.atPole && isPoleLatitude(latitude) ? this.longitudeDeg : normalizeDegrees(longitudeDeg),
            altitude: limited(altitude, POINT_LIMITS.altitude)
        };
    }

    get latitudeDeg() {
        return this.coordinates.latitudeDeg;
    }

    get longitudeDeg() {
        return this.coordinates.longitudeDeg;
    }

    get altitude() {
        return this.coordinates.altitude;
    }

    get atPole() {
        return isPoleLatitude(this.latitudeDeg);
    }

    get surfacePointECEF() {
        return Cesium.Cartesian3.fromDegrees(this.longitudeDeg, this.latitudeDeg, 0, Cesium.Ellipsoid.WGS84);
    }

    positionOn(earthModel, result = new Cesium.Cartesian3()) {
        return earthModel.pointAboveSurface(this.surfacePointECEF, this.altitude, result);
    }
}

function requireValidIds(entries) {
    const ids = entries.map(({ id }) => id);
    if (!ids.every((id) => Number.isInteger(id) && id > 0) || new Set(ids).size < ids.length) {
        throw new RangeError("I numeri degli elementi devono essere interi maggiori di 0 e distinti.");
    }
}

class NumberedList {
    #onAdd;
    #onRemove;
    #entries = [];
    #lastId = 0;

    constructor({ onAdd = () => {}, onRemove = () => {} } = {}) {
        this.#onAdd = onAdd;
        this.#onRemove = onRemove;
    }

    get entries() {
        return [...this.#entries];
    }

    get items() {
        return this.#entries.map(({ item }) => item);
    }

    itemWithId(id) {
        return this.#entries.find((entry) => entry.id === id)?.item;
    }

    get isEmpty() {
        return this.#entries.length === 0;
    }

    add(item) {
        const id = this.#lastId + 1;
        this.#append(id, item);
        return id;
    }

    replaceAll(entries) {
        requireValidIds(entries);
        const removed = this.items;
        this.#entries = [];
        this.#lastId = 0;
        removed.forEach((item) => this.#onRemove(item));
        entries.forEach(({ id, item }) => this.#append(id, item));
    }

    #append(id, item) {
        this.#entries.push({ id: id, item: item });
        this.#lastId = Math.max(this.#lastId, id);
        this.#onAdd(item);
    }

    remove(id) {
        const index = this.#entries.findIndex((entry) => entry.id === id);
        if (index < 0) {
            return;
        }
        const [{ item }] = this.#entries.splice(index, 1);
        this.#onRemove(item);
    }
}

class EnuFrame extends SceneNode {
    #scratchTranspose = new Cesium.Matrix3();

    placeAt(origin, up, source, seconds = 0, poleLongitudeDeg = 0) {
        const axes = matrixAxes(enuRotation(up, poleLongitudeDeg));
        if (source) {
            this.setPoseFrom(source, origin, axes, seconds);
        } else {
            this.setPose(origin, axes);
        }
    }

    toCartesian(local, result = new Cesium.Cartesian3()) {
        return Cesium.Matrix3.multiplyByVector(this.orientation, local, result);
    }

    toLocal(vector, result = new Cesium.Cartesian3()) {
        const transpose = Cesium.Matrix3.transpose(this.orientation, this.#scratchTranspose);
        return Cesium.Matrix3.multiplyByVector(transpose, vector, result);
    }
}

const MIN_DIRECTION_COMPONENT = 1e-9;

const VECTOR_LIMITS = Object.freeze({
    magnitude: Object.freeze({ min: 0 }),
    azimuthDeg: Object.freeze({}),
    elevationDeg: Object.freeze({ min: -90, max: 90 })
});

class LocalVector extends ValidatedQuantity {
    constructor(coordinates = {}, onChange) {
        super({ magnitude: 0, azimuthDeg: 0, elevationDeg: 0 }, coordinates, onChange);
    }

    validated({ magnitude, azimuthDeg, elevationDeg }) {
        return {
            magnitude: limited(magnitude, VECTOR_LIMITS.magnitude),
            azimuthDeg: normalizeDegrees(azimuthDeg),
            elevationDeg: limited(elevationDeg, VECTOR_LIMITS.elevationDeg)
        };
    }

    get magnitude() {
        return this.coordinates.magnitude;
    }

    get azimuthDeg() {
        return this.coordinates.azimuthDeg;
    }

    get elevationDeg() {
        return this.coordinates.elevationDeg;
    }

    get components() {
        const direction = directionEnu(this.azimuthDeg, this.elevationDeg);
        return Cesium.Cartesian3.multiplyByScalar(direction, this.magnitude, direction);
    }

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

const TRAJECTORY_MIN_DISTANCE = 10;

class Trajectory extends SceneNode {
    points = [];

    revision = 0;

    addPoint(position) {
        const last = this.points[this.points.length - 1];
        if (last && Cesium.Cartesian3.distance(last, position) < TRAJECTORY_MIN_DISTANCE) {
            return;
        }
        this.points.push(Cesium.Cartesian3.clone(position));
    }

    clear() {
        this.points = [];
        this.revision++;
    }
}

class VectorQuantity extends SceneNode {
    #particle;
    #quantity;

    constructor(particle, quantity) {
        super();
        this.#particle = particle;
        this.#quantity = quantity;
    }

    localPosition(seconds, result = new Cesium.Cartesian3()) {
        const particle = this.#particle;
        return particle.pointTo(this.parent, seconds, particle.state.position, result);
    }

    value(seconds, result = new Cesium.Cartesian3()) {
        const particle = this.#particle;
        this.#quantity(particle.state, result);
        return particle.vectorTo(this, seconds, result, result);
    }

    expressedIn(node, seconds) {
        return {
            position: this.positionIn(node, seconds),
            vector: this.vectorTo(node, seconds, this.value(seconds))
        };
    }
}

class Particle extends SceneNode {
    startPosition;

    velocityMaster = "ecef";

    velocity = bySystem((system) => new LocalVector({}, () => {
        this.velocityMaster = system;
    }));

    initial = {
        position: new Cesium.Cartesian3(),
        velocity: bySystem(() => new Cesium.Cartesian3()),
        normal: new Cesium.Cartesian3()
    };

    state = {
        position: new Cesium.Cartesian3(),
        velocity: new Cesium.Cartesian3(),
        altitude: 0,
        normal: new Cesium.Cartesian3()
    };

    velocityQuantities;

    coriolisQuantity;

    startFrames;

    trajectories;

    #rotationAxis;
    #scratchPoint = new Cesium.Cartesian3();

    constructor(rotationAxis, startPosition) {
        super();
        this.#rotationAxis = rotationAxis;
        this.startPosition = new GeographicPoint(startPosition);
        const quantities = {
            eci: (state, result) => Cesium.Cartesian3.clone(state.velocity, result),
            ecef: (state, result) => rotationAxis.relativeVelocity(state.position, state.velocity, result)
        };
        this.velocityQuantities = bySystem((system) => new VectorQuantity(this, quantities[system]));
        this.coriolisQuantity = new VectorQuantity(this, (state, result) => {
            const coriolis = rotationAxis.coriolisAcceleration(state.position, state.velocity, result);
            return tangentialComponent(coriolis, state.normal, coriolis);
        });
        this.startFrames = bySystem(() => new EnuFrame());
        this.trajectories = bySystem(() => new Trajectory());
    }

    get sceneNodes() {
        const ofSystem = (system) => [
            this.startFrames[system],
            this.trajectories[system],
            this.velocityQuantities[system]
        ];
        return {
            eci: [this, ...ofSystem("eci")],
            ecef: [...ofSystem("ecef"), this.coriolisQuantity]
        };
    }

    reset(earthModel) {
        const C3 = Cesium.Cartesian3;
        const initial = this.initial;

        const start = this.startPosition;
        start.positionOn(earthModel, initial.position);
        C3.clone(initial.position, this.state.position);
        this.updateDerivedState(earthModel);

        C3.clone(this.state.normal, initial.normal);
        Object.values(this.startFrames).forEach((frame) => {
            frame.placeAt(initial.position, initial.normal, this, 0, start.longitudeDeg);
        });
        this.#computeInitialVelocity();
        C3.clone(initial.velocity.eci, this.state.velocity);

        Object.values(this.trajectories).forEach((trajectory) => trajectory.clear());
        this.recordTrajectory(0);
    }

    recordTrajectory(seconds) {
        Object.values(this.trajectories).forEach((trajectory) => {
            trajectory.addPoint(this.pointTo(trajectory, seconds, this.state.position, this.#scratchPoint));
        });
    }

    clearance(earthModel, normalResult) {
        return earthModel.heightAboveSurface(this.state.position, normalResult);
    }

    updateDerivedState(earthModel) {
        const state = this.state;
        const normal = state.normal;
        const h = this.clearance(earthModel, normal);
        state.altitude = Cesium.defined(h) ? h : 0;
        if (!Cesium.defined(h)) {
            Cesium.Cartesian3.clone(Cesium.Cartesian3.ZERO, normal);
        }
    }

    mechanicalEnergy(earthModel) {
        return 0.5 * Cesium.Cartesian3.magnitudeSquared(this.state.velocity) +
            earthModel.potential(this.state.position);
    }

    #computeInitialVelocity() {
        const C3 = Cesium.Cartesian3;
        const frame = this.startFrames.eci;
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

const OMEGA = 7.292115e-5;

class RotationAxis extends SceneNode {
    angularVelocity = OMEGA;

    get direction() {
        return this.axes[2];
    }

    get omega() {
        return Cesium.Cartesian3.multiplyByScalar(this.direction, this.angularVelocity, new Cesium.Cartesian3());
    }

    angle(seconds) {
        return this.angularVelocity * seconds;
    }

    dragVelocity(position, result) {
        return dragVelocity(this.omega, position, result);
    }

    relativeVelocity(position, velocity, result) {
        return relativeVelocity(this.omega, position, velocity, result);
    }

    coriolisAcceleration(position, velocity, result) {
        const omega = this.omega;
        const relative = relativeVelocity(omega, position, velocity, result);
        return coriolisAcceleration(omega, relative, relative);
    }
}

const MAX_PHYSICS_STEP = 2;
const MAX_SUBSTEPS = 20000;
const CONTACT_BISECTIONS = 40;

const RESTING_HEIGHT = 1e-3;
const RESTING_SPEED = 1e-3;

const DEFAULT_START_POSITION = { latitudeDeg: 45.0, longitudeDeg: 7.1, altitude: 0 };

class Simulation {
    world = new SceneNode();

    rotationAxis = new RotationAxis();

    earth = new Earth(this.rotationAxis);

    defaultPosition = new GeographicPoint(DEFAULT_START_POSITION);

    particles = new NumberedList({
        onAdd: (particle) => this.#forEachNode(particle, (parent, node) => parent.addChild(node)),
        onRemove: (particle) => this.#forEachNode(particle, (parent, node) => parent.removeChild(node))
    });

    time = 0;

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

    #buildScene() {
        this.world.addChild(this.earth);
        this.world.addChild(this.rotationAxis);
    }

    #forEachNode(particle, action) {
        const { eci, ecef } = particle.sceneNodes;
        eci.forEach((node) => action(this.world, node));
        ecef.forEach((node) => action(this.earth, node));
    }

    createParticle(position = this.defaultPosition.coordinates) {
        return new Particle(this.rotationAxis, position);
    }

    defaultStartFrame() {
        const particle = new Particle(this.rotationAxis, this.defaultPosition.coordinates);
        particle.reset(this.earth.model);
        return particle.startFrames.ecef;
    }

    reset() {
        this.particles.items.forEach((particle) => particle.reset(this.earth.model));
        this.time = 0;
    }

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
        this.particles.items.forEach((particle) => {
            for (let i = 0; i < n; i++) {
                this.#step(particle, h);
            }
            particle.updateDerivedState(this.earth.model);
            particle.recordTrajectory(target);
        });
        this.time = target;
    }

    #isCollidingInward(particle) {
        const n = this.#scratch.normal;
        const c = particle.clearance(this.earth.model, n);
        if (!Cesium.defined(c) || c >= 0) {
            return false;
        }
        return Cesium.Cartesian3.dot(particle.state.velocity, n) < 0;
    }

    #isResting(particle) {
        const n = this.#scratch.normal;
        const c = particle.clearance(this.earth.model, n);
        return Cesium.defined(c) && Math.abs(c) < RESTING_HEIGHT &&
            Math.abs(Cesium.Cartesian3.dot(particle.state.velocity, n)) < RESTING_SPEED;
    }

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

    #saveState(particle) {
        Cesium.Cartesian3.clone(particle.state.position, this.#scratch.savedPosition);
        Cesium.Cartesian3.clone(particle.state.velocity, this.#scratch.savedVelocity);
    }

    #restoreState(particle) {
        Cesium.Cartesian3.clone(this.#scratch.savedPosition, particle.state.position);
        Cesium.Cartesian3.clone(this.#scratch.savedVelocity, particle.state.velocity);
    }

    #step(particle, h) {
        let remaining = h;
        while (remaining > 0) {
            const resting = this.#isResting(particle);
            this.#saveState(particle);
            this.#verletStep(particle, remaining);

            if (!this.#isCollidingInward(particle)) {
                return;
            }
            this.#restoreState(particle);
            if (resting) {
                this.#slideStep(particle, remaining);
                return;
            }

            const contact = this.#contactTime(particle, remaining);
            this.#verletStep(particle, contact);
            this.#reflectVelocity(particle);
            remaining -= contact;
        }
    }

    #contactTime(particle, h) {
        this.#saveState(particle);
        let lo = 0;
        let hi = h;
        for (let i = 0; i < CONTACT_BISECTIONS; i++) {
            const mid = 0.5 * (lo + hi);
            this.#verletStep(particle, mid);
            if (this.#isCollidingInward(particle)) {
                hi = mid;
            } else {
                lo = mid;
            }
            this.#restoreState(particle);
        }
        return hi;
    }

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

    #slideStep(particle, h) {
        const C3 = Cesium.Cartesian3;
        const earthModel = this.earth.model;
        const { position: p, velocity: v } = particle.state;
        const { accel0, accel1, normal: n, temp } = this.#scratch;

        particle.clearance(earthModel, n);
        const a0 = tangentialComponent(earthModel.gravity(p, accel0), n, accel0);
        C3.add(v, C3.multiplyByScalar(a0, 0.5 * h, temp), v);
        C3.add(p, C3.multiplyByScalar(v, h, temp), p);

        pointAlong(p, n, -particle.clearance(earthModel, n), temp);
        C3.clone(temp, p);

        const speed = C3.magnitude(v);
        tangentialComponent(v, n, v);
        if (speed > 0) {
            C3.multiplyByScalar(v, speed / C3.magnitude(v), v);
        }
        const a1 = tangentialComponent(earthModel.gravity(p, accel1), n, accel1);
        C3.add(v, C3.multiplyByScalar(a1, 0.5 * h, temp), v);
    }
}

function notImplemented(member) {
    throw new Error(`${member} non implementato`);
}

function requireImplementation(object, contract) {
    if (!(object instanceof contract)) {
        throw new TypeError(`Serve un'implementazione di ${contract.name}`);
    }
    return object;
}

class SimulationClock {
    get running() {
        return notImplemented("SimulationClock.running");
    }

    set running(value) {
        notImplemented("SimulationClock.running");
    }

    get seconds() {
        return notImplemented("SimulationClock.seconds");
    }

    onTick(listener) {
        notImplemented("SimulationClock.onTick()");
    }

    onInterrupted(listener) {
        notImplemented("SimulationClock.onInterrupted()");
    }

    reset() {
        notImplemented("SimulationClock.reset()");
    }

    isAtStart() {
        return this.seconds === 0;
    }

    get canAdvance() {
        return false;
    }

    advance(seconds) {
        notImplemented("SimulationClock.advance()");
    }
}

class GeolocationService {
    getCurrentPosition() {
        return notImplemented("GeolocationService.getCurrentPosition()");
    }
}

class PageVisibilityService {
    onHidden(listener) {
        notImplemented("PageVisibilityService.onHidden()");
    }
}

class FileAccessError extends Error {}

class FileService {
    open() {
        return notImplemented("FileService.open()");
    }

    save(name, text) {
        return notImplemented("FileService.save()");
    }
}

const JSON_MIME_TYPE = "application/json";
const JSON_EXTENSION = ".json";
const DOWNLOAD_URL_LIFETIME_MS = 10000;

const PICKER_DENIED_ERRORS = ["SecurityError", "NotAllowedError"];

async function accessFile(action) {
    try {
        return await action();
    } catch (error) {
        if (error instanceof DOMException) {
            throw new FileAccessError(error.message, { cause: error });
        }
        throw error;
    }
}

async function writeFile(file, blob) {
    const stream = await file.createWritable();
    await stream.write(blob);
    await stream.close();
}

function withJsonExtension(name) {
    return name.toLowerCase().endsWith(JSON_EXTENSION) ? name : name + JSON_EXTENSION;
}

function downloadFile(name, blob) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), DOWNLOAD_URL_LIFETIME_MS);
}

class BrowserFileService extends FileService {
    #askFileName;

    constructor(askFileName) {
        super();
        this.#askFileName = askFileName;
    }

    open() {
        return new Promise((resolve, reject) => {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = `${JSON_EXTENSION},${JSON_MIME_TYPE}`;
            input.addEventListener("change", () => {
                accessFile(() => input.files[0].text()).then(resolve, reject);
            });
            input.addEventListener("cancel", () => resolve(undefined));
            input.click();
        });
    }

    async save(name, text) {
        const blob = new Blob([text], { type: JSON_MIME_TYPE });
        const picked = await this.#pickSaveFile(name);
        if (picked.cancelled) {
            return;
        }
        const { file } = picked;
        if (file) {
            await accessFile(() => writeFile(file, blob));
            return;
        }
        const chosenName = await this.#askFileName(name);
        if (chosenName !== undefined) {
            downloadFile(withJsonExtension(chosenName), blob);
        }
    }

    async #pickSaveFile(name) {
        if (!window.showSaveFilePicker) {
            return {};
        }
        try {
            const file = await window.showSaveFilePicker({
                suggestedName: name,
                types: [{ description: "File JSON", accept: { [JSON_MIME_TYPE]: [JSON_EXTENSION] } }]
            });
            return { file };
        } catch (error) {
            const { name: errorName } = error;
            if (errorName === "AbortError") {
                return { cancelled: true };
            }
            if (PICKER_DENIED_ERRORS.includes(errorName)) {
                return {};
            }
            throw error;
        }
    }
}

const GEOLOCATION_OPTIONS = {
    enableHighAccuracy: false,
    timeout: 15000,
    maximumAge: 10 * 60 * 1000
};

class BrowserGeolocationService extends GeolocationService {
    #geolocation;

    constructor(geolocation) {
        super();
        this.#geolocation = geolocation;
    }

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

const MAX_INTERRUPTION = 5000;

function realTimes() {
    return [performance.now(), Date.now()];
}

class CesiumSimulationClock extends SimulationClock {
    #clock;
    #lastTimes = realTimes();
    #lastTime;
    #interruptionListeners = [];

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
        this.#lastTime = start.clone();
        cesiumClock.onTick.addEventListener(() => this.#checkInterruption());
    }

    get running() {
        return this.#clock.shouldAnimate;
    }

    set running(value) {
        if (value && !this.running) {
            this.#clock.tick();
        }
        this.#clock.shouldAnimate = value;
    }

    get seconds() {
        return Cesium.JulianDate.secondsDifference(this.#clock.currentTime, this.#clock.startTime);
    }

    onTick(listener) {
        this.#clock.onTick.addEventListener(() => listener());
    }

    onInterrupted(listener) {
        this.#interruptionListeners.push(listener);
    }

    #checkInterruption() {
        const clock = this.#clock;
        const times = realTimes();
        const elapsed = Math.max(...times.map((time, i) => time - this.#lastTimes[i]));
        this.#lastTimes = times;
        if (this.running && elapsed > MAX_INTERRUPTION) {
            Cesium.JulianDate.clone(this.#lastTime, clock.currentTime);
            this.running = false;
            this.#interruptionListeners.forEach((listener) => listener());
        }
        Cesium.JulianDate.clone(clock.currentTime, this.#lastTime);
    }

    reset() {
        this.#clock.currentTime = this.#clock.startTime.clone();
    }
}

class BrowserPageVisibilityService extends PageVisibilityService {
    #document;

    constructor(document) {
        super();
        this.#document = document;
    }

    onHidden(listener) {
        this.#document.addEventListener("visibilitychange", () => {
            if (this.#document.visibilityState === "hidden") {
                listener();
            }
        });
    }
}

const TEST_STEP = 10;

class TestSimulationClock extends SimulationClock {
    #seconds = 0;
    #listeners = [];

    get running() {
        return false;
    }

    set running(value) {
        if (value) {
            throw new Error("L'orologio di test non scorre da solo: si avanza con advance()");
        }
    }

    get seconds() {
        return this.#seconds;
    }

    get canAdvance() {
        return true;
    }

    onTick(listener) {
        this.#listeners.push(listener);
    }

    onInterrupted() {}

    reset() {
        this.#seconds = 0;
    }

    advance(seconds) {
        if (!(seconds > 0 && Number.isFinite(seconds))) {
            throw new RangeError(`Avanzamento non valido: ${seconds}`);
        }
        const start = this.#seconds;
        const target = start + seconds;
        for (let step = 1; this.#seconds < target; step++) {
            this.#seconds = Math.min(start + step * TEST_STEP, target);
            this.#listeners.forEach((listener) => listener());
        }
    }
}

function element(
    tag, properties, children
) {
    const node = Object.assign(document.createElement(tag), properties);
    node.append(...(children || []));
    return node;
}

function askFileName(defaultName) {
    return new Promise((resolve) => {
        const input = element("input", { type: "text", value: defaultName });
        const form = element("form", { method: "dialog" }, [
            element("label", {}, ["Nome del file", input]),
            element("p", { textContent: "Il file sarà salvato nella cartella dei download." }),
            element("div", { className: "sim-dialog-buttons" }, [
                element("button", { value: "save", textContent: "Salva" }),
                element("button", { value: "", textContent: "Annulla" })
            ])
        ]);
        const dialog = element("dialog", { className: "sim-dialog" }, [form]);
        dialog.addEventListener("close", () => {
            dialog.remove();
            resolve(dialog.returnValue === "save" ? input.value.trim() || defaultName : undefined);
        });
        document.body.append(dialog);
        dialog.showModal();
        input.focus();
        input.setSelectionRange(0, defaultName.lastIndexOf("."));
    });
}

const PALETTE = {
    eci: "red",
    ecef: "lime",
    coriolis: "yellow",
    rotationAxis: "violet",
    particle: "orange",
    frameAxes: ["red", "lime", "blue"]
};

function cesiumColor(cssName) {
    return Cesium.Color.fromCssColorString(cssName);
}

const PANEL_WIDTH = 340;

const PANEL_CSS = `
/* Aspetto comune al pannello e alle sue finestre. */
#simPanel,
.sim-dialog {
    box-sizing: border-box;
    background: #1e1f22;
    color: #e8e8e8;
    font: 13px/1.4 sans-serif;
}
#simPanel {
    position: absolute;
    top: 0;
    left: 0;
    bottom: 0;
    width: ${PANEL_WIDTH}px;
    overflow-y: auto;
    padding: 12px 14px;
    border-right: 1px solid #3a3b3f;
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
/* Casella di elenco con le sue righe di pulsanti, a tutta larghezza. */
#simPanel .sim-list {
    display: block;
    width: 100%;
    box-sizing: border-box;
}
#simPanel .sim-list-buttons {
    width: 100%;
    margin-top: 8px;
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
/* Finestra che chiede il nome del file. */
.sim-dialog {
    width: 320px;
    padding: 16px;
    border: 1px solid #3a3b3f;
    border-radius: 6px;
}
.sim-dialog::backdrop {
    background: rgba(0, 0, 0, 0.5);
}
.sim-dialog input {
    display: block;
    width: 100%;
    box-sizing: border-box;
    margin-top: 6px;
    padding: 6px;
}
.sim-dialog p {
    margin: 8px 0 14px 0;
    font-size: 11px;
    color: #9a9ca3;
}
.sim-dialog-buttons {
    display: flex;
    gap: 8px;
}
.sim-dialog-buttons button {
    flex: 1 1 0;
    height: 32px;
    cursor: pointer;
}
`;

const ICON_PLAY = '<svg viewBox="0 0 16 16"><path d="M3 1.5v13l11-6.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 16 16"><path d="M3 1.5h3.5v13H3zM9.5 1.5H13v13H9.5z"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 16 16"><path d="M2.5 2.5h11v11h-11z"/></svg>';

const ERROR_DURATION_MS = 4000;
const FIELD_DECIMALS = 3;
const LIST_ROWS = 5;
const STATUS_LABEL_WIDTH = 16;

const VELOCITY_COLUMNS = [
    { system: "ecef", heading: "Relativa (ECEF)", suffix: "relativa (ECEF)", showLabels: true },
    { system: "eci", heading: "Assoluta (ECI)", suffix: "assoluta (ECI)", showLabels: false }
];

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

function setIcon(button, svg, label) {
    if (button.title === label) {
        return;
    }
    button.innerHTML = svg;
    button.title = label;
    button.setAttribute("aria-label", label);
}

function rounded(x, digits) {
    return Number(x.toFixed(digits)) + 0;
}

function formatStatus(x, digits, unit) {
    return x === undefined ? "-" : rounded(x, digits).toFixed(digits) + unit;
}

function roundedCircular(deg, digits) {
    return normalizeDegrees(rounded(deg, digits));
}

function formatCircularStatus(deg, digits) {
    return formatStatus(deg === undefined ? undefined : roundedCircular(deg, digits), digits, "°");
}

function formatField(x, circular) {
    if (x === undefined) {
        return "";
    }
    return String(circular ? roundedCircular(x, FIELD_DECIMALS) : rounded(x, FIELD_DECIMALS));
}

function showNumber(input, value, circular, force) {
    const text = formatField(value, circular);
    if (input.value === text || (!force && parseFloat(input.value) === value)) {
        return;
    }
    input.value = text;
}

function columnHeading(text) {
    return element("span", { className: "sim-colhead", textContent: text });
}

function gridWithHeadings(className, headings) {
    return element("div", { className: className }, [
        element("span"),
        ...headings.map(columnHeading)
    ]);
}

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

class PanelView {
    #vm;
    #refreshers = [];
    #errorTimer;
    #panel;
    #errorBox;
    #status;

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

    #bind(refresher) {
        this.#refreshers.push(refresher);
    }

    #refresh() {
        this.#refreshers.forEach((refresher) => refresher());
    }

    #section(title, className) {
        const section = element("div", { className: className ? "sim-section " + className : "sim-section" }, [
            element("h3", { textContent: title })
        ]);
        this.#panel.append(section);
        return section;
    }

    #button(onClick, properties) {
        const button = element("button", properties);
        button.addEventListener("click", onClick);
        return button;
    }

    #numberInput(
        { min, max, step, circular = false, ariaLabel, read, write, enabled }
    ) {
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

    #field(parent, labelText, control) {
        parent.append(element("label", { className: "sim-field" }, [labelText, control]));
    }

    #radioGroup(
        parent, { name, className, options, read, write, lockWhileRunning }
    ) {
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
            const ids = control.entries.map(({ id }) => id).join();
            if (ids !== shownIds) {
                shownIds = ids;
                list.replaceChildren(...control.entries.map(({ id, name }) =>
                    element("option", { value: String(id), textContent: name })));
            }
            list.value = String(control.selectedId);
            add.disabled = !control.canEdit;
            remove.disabled = !control.canRemove;
            open.disabled = !control.canEdit;
            save.disabled = !control.canSave;
        });
        parent.append(list, ...[[add, remove], [open, save]].map((buttons) =>
            element("div", { className: "sim-buttons sim-list-buttons" }, buttons)));
    }

    #buildSimulationSection() {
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

        this.#errorBox = element("div", { className: "sim-error" });
        section.append(this.#errorBox);
    }

    #buildAdvanceCommand(section) {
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

    #buildParticlesSection() {
        this.#listFields(this.#section("Particelle"), this.#vm.particlesControl, "Particelle");
    }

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

    #controlFields(
        control, fields, suffix
    ) {
        const inputs = {};
        const list = (Object.entries(fields)).map(([mode, { label, ...field }]) => {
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

    #linkHandle(inputs, control) {
        const fields = Object.values(inputs);
        (Object.entries(inputs)).forEach(([mode, input]) => {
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

    #buildVisibilitySection() {
        const vm = this.#vm;
        const section = this.#section("Visualizzazione");

        const grid = gridWithHeadings("sim-visibility", ["Assoluti (ECI)", "Relativi (ECEF)"]);
        VISIBILITY_ROWS.forEach(([labelText, item, systems]) => {
            grid.append(element("span", { textContent: labelText }));
            REFERENCE_SYSTEMS.forEach((frame) => {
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
                    checkbox.checked = (vm.visibility?.[item])?.[frame] ?? false;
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

    #buildStatusSection() {
        this.#status = element("div", { className: "sim-status" });
        this.#section("Stato").append(this.#status);
    }

    #buildLegendSection() {
        const section = this.#section("Legenda", "sim-legend");
        LEGEND.forEach(([color, text]) => {
            const swatch = element("span", { className: "sim-swatch" });
            swatch.style.background = color;
            section.append(element("div", {}, [swatch, text]));
        });
    }

    #showError(message) {
        clearTimeout(this.#errorTimer);
        this.#errorBox.style.display = message ? "block" : "none";
        if (message) {
            this.#errorBox.textContent = "⚠ " + message;
            this.#errorTimer = setTimeout(() => this.#showError(undefined), ERROR_DURATION_MS);
        }
    }

    #showStatus(status) {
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

function canvasPosition(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    return new Cesium.Cartesian2(event.clientX - rect.left, event.clientY - rect.top);
}

const MOVED_POSITION_TOLERANCE = 0.01;
const MOVED_AXIS_TOLERANCE = 1e-8;

const WHEEL_ZOOM_RATIO = 0.8;
const WHEEL_STEP_PIXELS = 100;

const WHEEL_PIXELS_PER_UNIT = [1, 40, 120];

const ROTATION_RADIUS = Cesium.Ellipsoid.WGS84.maximumRadius;

const VELOCITY_WINDOW = 0.1;
const INERTIA_HALF_LIFE = 0.3;
const INERTIA_START_SPEED = 50;
const INERTIA_STOP_SPEED = 1;

function realSeconds() {
    return performance.now() / 1000;
}

function disableCesiumControls(controller) {
    controller.enableRotate = false;
    controller.enableTranslate = false;
    controller.enableZoom = false;
    controller.enableTilt = false;
    controller.enableLook = false;
}

function setCameraPose(camera, { position, direction, up }) {
    const C3 = Cesium.Cartesian3;
    if (!Cesium.Matrix4.equals(camera.transform, Cesium.Matrix4.IDENTITY)) {
        camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    }
    C3.clone(position, camera.position);
    C3.normalize(direction, camera.direction);
    C3.normalize(C3.cross(camera.direction, up, camera.right), camera.right);
    C3.cross(camera.right, camera.direction, camera.up);
}

class CameraRig {
    #viewer;
    #camera;
    #applied;
    #pointers = new Map();
    #drag;
    #inertia;

    constructor(viewer) {
        this.#viewer = viewer;
        this.#camera = viewer.camera;
        disableCesiumControls(viewer.scene.screenSpaceCameraController);
        this.#installMouse();
        viewer.scene.preUpdate.addEventListener(() => this.#coast());
    }

    get tanHalfFovWidth() {
        const container = this.#viewer.container;
        const width = container.clientWidth || 1;
        const height = container.clientHeight || 1;
        return Math.tan(this.#frustum.fov / 2) * width / Math.max(width, height);
    }

    get #frustum() {
        return this.#camera.frustum;
    }

    apply(system, seconds, pose) {
        if (system !== this.#applied?.system) {
            this.#inertia = undefined;
        }
        setCameraPose(this.#camera, pose);
        this.#applied = { system: system, seconds: seconds, pose: this.#currentPose() };
    }

    takeUserMove() {
        const applied = this.#applied;
        if (!applied || !this.#poseChanged(applied.pose)) {
            return undefined;
        }
        const pose = this.#currentPose();
        this.#applied = { ...applied, pose: pose };
        return { system: applied.system, seconds: applied.seconds, pose: pose };
    }

    #currentPose() {
        const camera = this.#camera;
        return {
            position: Cesium.Cartesian3.clone(camera.positionWC),
            direction: Cesium.Cartesian3.clone(camera.directionWC),
            up: Cesium.Cartesian3.clone(camera.upWC)
        };
    }

    #poseChanged(pose) {
        const camera = this.#camera;
        const distance = Cesium.Cartesian3.distance;
        return distance(camera.positionWC, pose.position) > MOVED_POSITION_TOLERANCE ||
            distance(camera.directionWC, pose.direction) > MOVED_AXIS_TOLERANCE ||
            distance(camera.upWC, pose.up) > MOVED_AXIS_TOLERANCE;
    }

    #installMouse() {
        const canvas = this.#viewer.scene.canvas;
        const release = (event) => this.#release(event.pointerId);

        canvas.parentElement.addEventListener("pointerdown", () => {
            this.#inertia = undefined;
        }, true);
        canvas.addEventListener("pointerdown", (event) => {
            if (event.button === 0) {
                canvas.setPointerCapture(event.pointerId);
                this.#press(event.pointerId, canvasPosition(canvas, event), event.ctrlKey);
            }
        });
        canvas.addEventListener("pointermove", (event) => {
            if (this.#pointers.has(event.pointerId)) {
                this.#move(event.pointerId, canvasPosition(canvas, event));
            }
        });
        canvas.addEventListener("pointerup", release);
        canvas.addEventListener("pointercancel", release);
        canvas.addEventListener("wheel", (event) => {
            this.#inertia = undefined;
            event.preventDefault();
            const steps = event.deltaY * WHEEL_PIXELS_PER_UNIT[event.deltaMode] / WHEEL_STEP_PIXELS;
            this.#zoomTowards(canvasPosition(canvas, event), Math.pow(WHEEL_ZOOM_RATIO, -steps));
        });
    }

    #press(id, position, ctrlKey) {
        this.#pointers.set(id, position);
        if (this.#pointers.size > 1) {
            this.#drag = undefined;
            return;
        }
        const metersPerPixel = this.#metersPerPixelAt(position);
        const radiansPerPixel = metersPerPixel / ROTATION_RADIUS;
        const command = ctrlKey ?
            (dx, dy) => this.#pan(dx * metersPerPixel, dy * metersPerPixel) :
            (dx, dy) => this.#rotateScene(dx * radiansPerPixel, dy * radiansPerPixel);
        this.#drag = { command: command, hasInertia: !ctrlKey, moves: [] };
    }

    #move(id, position) {
        const previous = this.#pointers.get(id);
        this.#pointers.set(id, position);
        if (this.#drag) {
            this.#dragBy(position.x - previous.x, position.y - previous.y);
        }
        if (this.#pointers.size === 2) {
            const [other] = [...this.#pointers.keys()].filter((key) => key !== id);
            this.#pinch(this.#pointers.get(other), previous, position);
        }
    }

    #dragBy(dx, dy) {
        const drag = this.#drag;
        drag.command(dx, dy);
        drag.moves = [...this.#recentMoves(), { time: realSeconds(), dx, dy }];
    }

    #recentMoves() {
        const oldest = realSeconds() - VELOCITY_WINDOW;
        return this.#drag.moves.filter(({ time }) => time >= oldest);
    }

    #release(id) {
        this.#pointers.delete(id);
        if (this.#drag?.hasInertia) {
            this.#startInertia();
        }
        this.#drag = undefined;
    }

    #pinch(fixed, from, to) {
        const C2 = Cesium.Cartesian2;
        const before = Math.max(C2.distance(fixed, from), 1);
        const after = Math.max(C2.distance(fixed, to), 1);
        this.#zoomTowards(C2.lerp(fixed, to, 0.5, new C2()), before / after);
    }

    #startInertia() {
        const moves = this.#recentMoves();
        const speedAlong = (axis) => moves.reduce((sum, move) => sum + move[axis], 0) / VELOCITY_WINDOW;
        const vx = speedAlong("dx");
        const vy = speedAlong("dy");
        if (Math.hypot(vx, vy) > INERTIA_START_SPEED) {
            this.#inertia = { command: this.#drag.command, vx, vy, time: realSeconds() };
        }
    }

    #coast() {
        const inertia = this.#inertia;
        if (!inertia) {
            return;
        }
        const now = realSeconds();
        const decay = Math.pow(0.5, (now - inertia.time) / INERTIA_HALF_LIFE);
        const seconds = INERTIA_HALF_LIFE / Math.LN2 * (1 - decay);
        inertia.command(inertia.vx * seconds, inertia.vy * seconds);

        const vx = inertia.vx * decay;
        const vy = inertia.vy * decay;
        this.#inertia = Math.hypot(vx, vy) > INERTIA_STOP_SPEED ?
            { ...inertia, vx, vy, time: now } :
            undefined;
    }

    #rotateScene(yaw, pitch) {
        const camera = this.#camera;
        camera.rotate(Cesium.Cartesian3.UNIT_Z, yaw);

        const limit = Cesium.Math.PI_OVER_TWO;
        const elevation = Math.atan2(camera.direction.z, camera.up.z);
        const newElevation = Cesium.Math.clamp(elevation - pitch, -limit, limit);
        camera.rotate(camera.right, elevation - newElevation);
    }

    #pan(right, down) {
        this.#camera.moveLeft(right);
        this.#camera.moveUp(down);
    }

    #zoomTowards(windowPosition, ratio) {
        const camera = this.#camera;
        const ray = camera.getPickRay(windowPosition);
        if (!Cesium.defined(ray)) {
            return;
        }
        const target = this.#pickEarth(windowPosition) ?? Cesium.Cartesian3.ZERO;
        const distance = Math.max(this.#distanceAlong(ray.direction, target), 1);
        camera.move(ray.direction, distance * (1 - ratio));
    }

    #metersPerPixelAt(windowPosition) {
        const camera = this.#camera;
        const picked = this.#pickEarth(windowPosition);
        const depth = picked ?
            this.#distanceAlong(camera.directionWC, picked) :
            Cesium.Cartesian3.magnitude(camera.positionWC);
        const height = this.#viewer.scene.canvas.clientHeight || 1;
        return 2 * depth * Math.tan(this.#frustum.fovy / 2) / height;
    }

    #pickEarth(windowPosition) {
        return this.#camera.pickEllipsoid(windowPosition, Cesium.Ellipsoid.WGS84);
    }

    #distanceAlong(direction, target) {
        const offset = Cesium.Cartesian3.subtract(target, this.#camera.positionWC, new Cesium.Cartesian3());
        return Cesium.Cartesian3.dot(offset, direction);
    }
}

const MIN_CIRCLE_RADIUS = 1;

const ARC_STEP_DEG = 3;

const scratchOffset = new Cesium.Cartesian3();

function closestLineParameter(
    rayOrigin, rayDirection,
    lineOrigin, lineDirection
) {
    const C3 = Cesium.Cartesian3;
    const offset = C3.subtract(rayOrigin, lineOrigin, scratchOffset);
    const cosine = C3.dot(rayDirection, lineDirection);
    const denominator = 1 - cosine * cosine;
    if (denominator < 1e-9) {
        return undefined;
    }
    return (C3.dot(lineDirection, offset) - cosine * C3.dot(rayDirection, offset)) / denominator;
}

const CIRCLE_SEARCH_STEP = Cesium.Math.toRadians(0.5);
const CIRCLE_SEARCH_MAX_STEPS = 720;
const CIRCLE_REFINE_ITERATIONS = 40;

const scratchCirclePoint = new Cesium.Cartesian3();

function closestCircleAngle(
    rayOrigin, rayDirection, circle, startAngle = 0
) {
    const C3 = Cesium.Cartesian3;
    const distanceSquared = (theta) => {
        const point = scratchCirclePoint;
        C3.multiplyByScalar(circle.u, circle.radius * Math.cos(theta), point);
        C3.add(point, C3.multiplyByScalar(circle.v, circle.radius * Math.sin(theta), scratchOffset), point);
        C3.add(point, circle.center, point);
        const offset = C3.subtract(point, rayOrigin, point);
        const along = C3.dot(offset, rayDirection);
        return C3.magnitudeSquared(offset) - along * along;
    };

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

function vectorFromAxes(vector, axes) {
    const C3 = Cesium.Cartesian3;
    const result = C3.multiplyByScalar(axes[0], vector.x, new C3());
    C3.add(result, C3.multiplyByScalar(axes[1], vector.y, new C3()), result);
    return C3.add(result, C3.multiplyByScalar(axes[2], vector.z, new C3()), result);
}

function pointFromPose(point, pose) {
    const offset = vectorFromAxes(point, pose.axes);
    return Cesium.Cartesian3.add(pose.position, offset, offset);
}

class LineCurve {
    origin;
    direction;

    constructor(origin, direction) {
        this.origin = origin;
        this.direction = direction;
    }

    sectionAt(distance) {
        const C3 = Cesium.Cartesian3;
        const { origin, direction } = this;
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

class CircleCurve {
    center;
    u;
    v;
    radius;

    constructor(center, u, v, radius) {
        this.center = center;
        this.u = u;
        this.v = v;
        this.radius = radius;
    }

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

    parameterNear(point) {
        const C3 = Cesium.Cartesian3;
        const offset = C3.subtract(point, this.center, new C3());
        return Cesium.Math.toDegrees(Math.atan2(C3.dot(offset, this.v), C3.dot(offset, this.u)));
    }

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

const CYLINDER_HALF_LENGTH = 2;

function cartesianHandleShape(control) {
    const C3 = Cesium.Cartesian3;
    const axes = [C3.UNIT_X, C3.UNIT_Y, C3.UNIT_Z];
    const axisOf = (mode) => control.handleModes.indexOf(mode);
    const figure = (mode) => {
        const halfLength = CYLINDER_HALF_LENGTH * control.handleSize;
        return { curve: new LineCurve(C3.ZERO, axes[axisOf(mode)]), from: -halfLength, to: halfLength };
    };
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

const TUBE_SIDES = 24;

class TubeFigure {
    #primitives;
    #color;
    #primitive;
    #drawnKey;
    #show = false;
    #alpha = 0;

    constructor(primitives, color) {
        this.#primitives = primitives;
        this.#color = color;
    }

    get show() {
        return this.#show;
    }

    get alpha() {
        return this.#alpha;
    }

    hide() {
        this.#setShow(false);
    }

    draw(shape, alpha) {
        const key = JSON.stringify([shape, alpha]);
        if (key !== this.#drawnKey) {
            this.#drawnKey = key;
            this.#alpha = alpha;
            this.#rebuild(shape);
        }
        this.#setShow(true);
    }

    owns(picked) {
        return picked.id === this;
    }

    #setShow(show) {
        this.#show = show;
        if (this.#primitive) {
            this.#primitive.show = show;
        }
    }

    #rebuild(shape) {
        if (this.#primitive) {
            this.#primitives.remove(this.#primitive);
        }
        this.#primitive = this.#primitives.add(new Cesium.Primitive({
            geometryInstances: new Cesium.GeometryInstance({ id: this, geometry: tubeGeometry(shape) }),
            appearance: new Cesium.MaterialAppearance({
                material: Cesium.Material.fromType("Color", { color: this.#color.withAlpha(this.#alpha) }),
                materialSupport: Cesium.MaterialAppearance.MaterialSupport.BASIC,
                translucent: this.#alpha < 1,
                closed: true
            }),
            asynchronous: false
        }));
    }
}

function tubeGeometry({ curve, from, to, radius }) {
    const C3 = Cesium.Cartesian3;
    const steps = curve.segmentCount(from, to);
    const positions = [];
    const normals = [];
    const indices = [];

    const addVertex = (position, normal) => {
        positions.push(position.x, position.y, position.z);
        normals.push(normal.x, normal.y, normal.z);
        return positions.length / 3 - 1;
    };
    const addRing = ({ point, a, b }, flatNormal) => Array.from({ length: TUBE_SIDES + 1 }, (_, side) => {
        const angle = Cesium.Math.TWO_PI * side / TUBE_SIDES;
        const outward = C3.add(
            C3.multiplyByScalar(a, Math.cos(angle), new C3()),
            C3.multiplyByScalar(b, Math.sin(angle), new C3()),
            new C3()
        );
        return addVertex(pointAlong(point, outward, radius), flatNormal ?? outward);
    });

    let previous;
    for (let step = 0; step <= steps; step++) {
        const ring = addRing(curve.sectionAt(from + (to - from) * step / steps));
        for (let side = 0; previous && side < TUBE_SIDES; side++) {
            indices.push(previous[side], previous[side + 1], ring[side + 1]);
            indices.push(previous[side], ring[side + 1], ring[side]);
        }
        previous = ring;
    }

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

const FIGURE_RADIUS = 1 / 6;

const ACTIVE_ALPHA = 1;
const INACTIVE_ALPHA = 0.2;

const PICK_LIMIT = 5;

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
    #currentPose;
    #shape;
    #figures;
    #drag;

    constructor(
        viewer, viewModel, control,
        shape, currentPose
    ) {
        this.#viewer = viewer;
        this.#control = control;
        this.#shape = shape;
        this.#currentPose = currentPose;
        this.#figures = Object.fromEntries(control.handleModes.map((mode, i) => [
            mode, new TubeFigure(viewer.scene.primitives, cesiumColor(PALETTE.frameAxes[i]))
        ]));
        this.#installMouse();

        viewModel.on("change", () => this.#render());
        this.#render();
    }

    get figures() {
        return this.#figures;
    }

    #render() {
        const control = this.#control;
        if (!control.handleVisible) {
            Object.values(this.#figures).forEach((figure) => figure.hide());
            return;
        }
        const pose = this.#currentPose();
        const radius = FIGURE_RADIUS * control.handleSize;
        (Object.entries(this.#figures)).forEach(([mode, figure]) => {
            const { curve, from, to } = this.#shape.figure(mode);
            figure.draw(
                { curve: curve.placedAt(pose), from, to, radius },
                mode === control.handleMode ? ACTIVE_ALPHA : INACTIVE_ALPHA
            );
        });
    }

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
                return;
            }
            event.stopPropagation();
            if (mode === this.#control.handleMode) {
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

    #modeAt(position) {
        const modes = [];
        for (const picked of this.#viewer.scene.drillPick(position, PICK_LIMIT)) {
            const mode = (Object.keys(this.#figures)).find((m) => this.#figures[m].owns(picked));
            if (!mode) {
                break;
            }
            modes.push(mode);
        }
        return modes.includes(this.#control.handleMode) ? this.#control.handleMode : modes[0];
    }

    #startDrag(position) {
        const control = this.#control;
        if (!control.beginDrag()) {
            return;
        }
        const curve = this.#shape.dragCurve(control.handleMode, this.#currentPose());
        const pressed = this.#viewer.scene.pickPosition(position);
        this.#drag = { curve: curve, last: Cesium.defined(pressed) ? curve.parameterNear(pressed) : 0 };
        this.#drag.first = this.#readDrag(position);
    }

    #readDrag(position) {
        const drag = this.#drag;
        const ray = this.#viewer.camera.getPickRay(position);
        const value = Cesium.defined(ray) ? drag.curve.closestToRay(ray, drag.last) : undefined;
        drag.last = value ?? drag.last;
        return value;
    }

    #moveDrag(position) {
        const value = this.#readDrag(position);
        if (value === undefined) {
            return;
        }
        const drag = this.#drag;
        drag.first ??= value;
        this.#control.drag(value - drag.first);
    }

    #endDrag() {
        if (this.#drag) {
            this.#drag = undefined;
            this.#control.endDrag();
        }
    }
}

const TRACK_CHUNK_SIZE = 500;
const TRACK_WIDTH = 1;

class TrackLayer {
    #primitives;
    #color;
    #modelMatrix = Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY);
    #frozenChunks;
    #active;
    #activePolyline;
    #points = [];
    #revision;
    #drawnCount = 0;

    constructor(primitives, color) {
        this.#primitives = primitives;
        this.#color = color;
        this.#frozenChunks = primitives.add(new Cesium.PrimitiveCollection());
        this.#active = primitives.add(new Cesium.PolylineCollection());
    }

    set show(show) {
        this.#active.show = show;
        this.#frozenChunks.show = show;
    }

    get drawn() {
        return { revision: this.#revision, count: this.#drawnCount };
    }

    append({ points, revision }) {
        if (revision !== this.#revision) {
            this.#clear();
            this.#revision = revision;
        }
        points.forEach((point) => this.#addPoint(point));
        this.#drawnCount += points.length;
    }

    setModelMatrix(matrix) {
        Cesium.Matrix4.clone(matrix, this.#modelMatrix);
        Cesium.Matrix4.clone(matrix, this.#active.modelMatrix);
        for (let i = 0; i < this.#frozenChunks.length; i++) {
            Cesium.Matrix4.clone(matrix, this.#frozenChunks.get(i).modelMatrix);
        }
    }

    destroy() {
        this.#primitives.remove(this.#frozenChunks);
        this.#primitives.remove(this.#active);
    }

    #clear() {
        this.#active.removeAll();
        this.#frozenChunks.removeAll();
        this.#activePolyline = undefined;
        this.#points = [];
        this.#drawnCount = 0;
    }

    #addPoint(position) {
        if (this.#points.length >= TRACK_CHUNK_SIZE) {
            const last = this.#points[this.#points.length - 1];
            this.#freeze(this.#points);
            this.#active.removeAll();
            this.#activePolyline = undefined;
            this.#points = [last];
        }

        this.#points.push(position);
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
            material: Cesium.Material.fromType("Color", { color: this.#color })
        });
    }

    #freeze(points) {
        this.#frozenChunks.add(new Cesium.Primitive({
            geometryInstances: new Cesium.GeometryInstance({
                geometry: new Cesium.PolylineGeometry({
                    positions: points,
                    width: TRACK_WIDTH,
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

const SELECTED_SPHERE_ALPHA = 0.85;
const UNSELECTED_SPHERE_ALPHA = 0.4;

const ARROW_WIDTH = 12;
const VELOCITY_ARROW_MIN_MAGNITUDE = 1;
const CORIOLIS_ARROW_MIN_MAGNITUDE = 1e-4;

const FRAME_AXIS_PIXELS = 70;
const FRAME_LINE_WIDTH = 3;

class ParticleView {
    #viewer;
    #particle;
    #currentState;
    #sphere;
    #sphereAlpha;
    #arrows;
    #coriolisArrow;
    #tracks;
    #frameLines;
    #frames;
    #scratchPixelSphere = new Cesium.BoundingSphere();

    constructor(
        viewer, particle,
        scales, currentState
    ) {
        this.#viewer = viewer;
        this.#particle = particle;
        this.#currentState = currentState;

        this.#sphere = this.#addSphere();
        const velocityArrow = { metersPerUnit: scales.velocity, minMagnitude: VELOCITY_ARROW_MIN_MAGNITUDE };
        this.#arrows = bySystem((system) => this.#addArrow(
            PALETTE[system], (state) => state.velocities[system], velocityArrow
        ));
        this.#coriolisArrow = this.#addArrow(PALETTE.coriolis, (state) => state.coriolis, {
            metersPerUnit: scales.coriolis, minMagnitude: CORIOLIS_ARROW_MIN_MAGNITUDE
        });
        this.#tracks = bySystem((system) => new TrackLayer(viewer.scene.primitives, cesiumColor(PALETTE[system])));
        this.#frameLines = viewer.scene.primitives.add(new Cesium.PolylineCollection());
        this.#frames = this.#addFrames();
    }

    get testObjects() {
        return {
            sphere: this.#sphere,
            arrows: this.#arrows,
            coriolisArrow: this.#coriolisArrow,
            frames: this.#frames
        };
    }

    ownsSphere(picked) {
        return picked.id === this.#sphere;
    }

    render(selected) {
        const { visibility } = this.#particle;
        REFERENCE_SYSTEMS.forEach((system) => {
            this.#arrows[system].show = visibility.velocity[system];
            this.#tracks[system].show = visibility.track[system];
            this.#frames[system].forEach((polyline) => {
                polyline.show = visibility.frame[system];
            });
        });
        this.#coriolisArrow.show = visibility.coriolis.ecef;
        this.#setSphereAlpha(selected ? SELECTED_SPHERE_ALPHA : UNSELECTED_SPHERE_ALPHA);
    }

    update(state) {
        this.#updateTracks(state);
        this.#updateFrames(state);
    }

    destroy() {
        [this.#sphere, ...Object.values(this.#arrows), this.#coriolisArrow].forEach((entity) => {
            this.#viewer.entities.remove(entity);
        });
        Object.values(this.#tracks).forEach((track) => track.destroy());
        this.#viewer.scene.primitives.remove(this.#frameLines);
    }

    #addSphere() {
        const r = this.#particle.radius;
        return this.#viewer.entities.add({
            position: new Cesium.CallbackPositionProperty((time, result) => {
                return Cesium.Cartesian3.clone(this.#currentState().sphereCenterEcef, result);
            }, false),
            ellipsoid: { radii: new Cesium.Cartesian3(r, r, r) }
        });
    }

    #setSphereAlpha(alpha) {
        if (alpha !== this.#sphereAlpha) {
            this.#sphereAlpha = alpha;
            this.#sphere.ellipsoid.material = new Cesium.ColorMaterialProperty(
                cesiumColor(PALETTE.particle).withAlpha(alpha)
            );
        }
    }

    #addArrow(
        cssColor, arrowOf, scale
    ) {
        const currentArrow = () => arrowOf(this.#currentState());
        const positions = () => {
            const { position: center, vector } = currentArrow();
            const magnitude = Cesium.Cartesian3.magnitude(vector);
            if (magnitude < scale.minMagnitude) {
                return [Cesium.Cartesian3.clone(center), Cesium.Cartesian3.clone(center)];
            }
            const direction = Cesium.Cartesian3.normalize(vector, new Cesium.Cartesian3());
            const tail = pointAlong(center, direction, this.#particle.radius);
            return [tail, pointAlong(tail, direction, magnitude * scale.metersPerUnit)];
        };

        return this.#viewer.entities.add({
            polyline: {
                positions: new Cesium.CallbackProperty(positions, false),
                show: new Cesium.CallbackProperty(() => {
                    return Cesium.Cartesian3.magnitude(currentArrow().vector) >= scale.minMagnitude;
                }, false),
                width: ARROW_WIDTH,
                arcType: Cesium.ArcType.NONE,
                material: new Cesium.PolylineArrowMaterialProperty(cesiumColor(cssColor))
            }
        });
    }

    #updateTracks({ trajectoryTransforms }) {
        REFERENCE_SYSTEMS.forEach((system) => {
            const track = this.#tracks[system];
            track.setModelMatrix(trajectoryTransforms[system]);
            track.append(this.#particle.trajectory(system, track.drawn));
        });
    }

    #addFrames() {
        const createAxes = () => PALETTE.frameAxes.map((cssColor) => this.#frameLines.add({
            positions: [new Cesium.Cartesian3(0, 0, 0), new Cesium.Cartesian3(1, 0, 0)],
            width: FRAME_LINE_WIDTH,
            material: Cesium.Material.fromType("Color", { color: cesiumColor(cssColor) })
        }));
        return { ecef: createAxes(), eci: createAxes() };
    }

    #updateFrames({ referenceFrames }) {
        REFERENCE_SYSTEMS.forEach((system) => {
            const { position: origin, axes } = referenceFrames[system];
            const length = FRAME_AXIS_PIXELS * this.#metersPerPixelAt(origin);
            this.#frames[system].forEach((polyline, i) => {
                polyline.positions = [Cesium.Cartesian3.clone(origin), pointAlong(origin, axes[i], length)];
            });
        });
    }

    #metersPerPixelAt(origin) {
        const scene = this.#viewer.scene;
        const sphere = this.#scratchPixelSphere;
        sphere.center = origin;
        sphere.radius = 0;
        return scene.camera.getPixelSize(sphere, scene.drawingBufferWidth, scene.drawingBufferHeight);
    }
}

const AXIS_HALF_LENGTH = 9000000;
const AXIS_WIDTH = 1.5;

const SPHERE_PICK_LIMIT = 10;

class SceneView {
    #viewer;
    #vm;
    #camera;
    #particleViews = new Map();
    #positionHandle;
    #velocityHandles;

    constructor(viewer, viewModel) {
        this.#viewer = viewer;
        this.#vm = viewModel;
        this.#camera = new CameraRig(viewer);

        this.#addRotationAxis();
        this.#positionHandle = this.#addHandle(
            viewModel.startPositionControl, cartesianHandleShape, (handles) => handles.position
        );
        this.#velocityHandles = bySystem((system) => this.#addHandle(
            viewModel.velocityControls[system], sphericalHandleShape, (handles) => handles.velocities[system]
        ));
        this.#installClick();

        viewModel.on("change", () => this.#render());
        viewModel.on("startPositionLocated", () => this.#frameStartPosition());
        viewer.scene.preRender.addEventListener(() => this.#update());

        this.#frameStartPosition();
        this.#render();
    }

    get testObjects() {
        return {
            ...this.#particleViews.get(this.#vm.selectedParticle)?.testObjects,
            positionHandle: this.#positionHandle.figures,
            velocityHandles: bySystem((system) => this.#velocityHandles[system].figures)
        };
    }

    #frameStartPosition() {
        this.#vm.frameStartPosition(this.#camera.tanHalfFovWidth);
        this.#showCamera();
    }

    #showCamera() {
        const vm = this.#vm;
        const { seconds } = vm.frame;
        const move = this.#camera.takeUserMove();
        if (move) {
            vm.moveCamera(move.system, move.pose, move.seconds);
        }
        this.#camera.apply(vm.cameraMode, seconds, vm.cameraPose(seconds));
    }

    #render() {
        const vm = this.#vm;
        this.#syncParticleViews();
        this.#particleViews.forEach((view, particle) => view.render(particle === vm.selectedParticle));

        this.#viewer.canvas.style.cursor = vm.pickMode ? "crosshair" : "";
        this.#showCamera();
    }

    #update() {
        const { particles } = this.#vm.frame;
        this.#showCamera();
        this.#particleViews.forEach((view, { id }) => view.update(particles[id]));
    }

    #syncParticleViews() {
        const { particles, velocityScale, coriolisScale } = this.#vm;
        const scales = { velocity: velocityScale, coriolis: coriolisScale };
        this.#particleViews.forEach((view, particle) => {
            if (!particles.includes(particle)) {
                view.destroy();
                this.#particleViews.delete(particle);
            }
        });
        particles.filter((particle) => !this.#particleViews.has(particle)).forEach((particle) => {
            const currentState = () => this.#vm.frame.particles[particle.id];
            this.#particleViews.set(
                particle, new ParticleView(this.#viewer, particle, scales, currentState)
            );
        });
    }

    #addHandle(
        control, shapeOf, poseOf
    ) {
        return new HandleView(
            this.#viewer, this.#vm, control, shapeOf(control), () => poseOf(this.#vm.frame.handles)
        );
    }

    #addRotationAxis() {
        const polarRadius = Cesium.Ellipsoid.WGS84.radii.z;
        const direction = this.#vm.rotationAxis;
        const along = (distance) => Cesium.Cartesian3.multiplyByScalar(direction, distance, new Cesium.Cartesian3());
        [+1, -1].forEach((sign) => {
            this.#viewer.entities.add({
                polyline: {
                    positions: [along(sign * polarRadius), along(sign * AXIS_HALF_LENGTH)],
                    arcType: Cesium.ArcType.NONE,
                    width: AXIS_WIDTH,
                    material: cesiumColor(PALETTE.rotationAxis)
                }
            });
        });
    }

    #installClick() {
        const { LEFT_CLICK, LEFT_DOUBLE_CLICK } = Cesium.ScreenSpaceEventType;
        [LEFT_CLICK, LEFT_DOUBLE_CLICK].forEach((type) => {
            this.#viewer.screenSpaceEventHandler.removeInputAction(type);
        });
        const handler = new Cesium.ScreenSpaceEventHandler(this.#viewer.canvas);
        handler.setInputAction(({ position }) => {
            if (this.#vm.pickMode) {
                this.#pickStartPosition(position);
            } else {
                this.#selectParticle(position);
            }
        }, LEFT_CLICK);
    }

    #pickStartPosition(position) {
        const { camera, scene } = this.#viewer;
        const ray = camera.getPickRay(position);
        const picked = Cesium.defined(ray) ? scene.globe.pick(ray, scene) : undefined;
        if (!Cesium.defined(picked)) {
            return;
        }
        const cartographic = Cesium.Cartographic.fromCartesian(picked);
        this.#vm.pickStartPosition(
            Cesium.Math.toDegrees(cartographic.latitude),
            Cesium.Math.toDegrees(cartographic.longitude)
        );
    }

    #selectParticle(position) {
        const views = [...this.#particleViews];
        for (const picked of this.#viewer.scene.drillPick(position, SPHERE_PICK_LIMIT)) {
            const [particle] = views.find(([, view]) => view.ownsSphere(picked)) ?? [];
            if (particle) {
                this.#vm.particlesControl.selectFromScene(particle.id);
                return;
            }
        }
    }
}

const FILE_DECIMALS = 9;

function fileNumber(x) {
    return Number(x.toFixed(FILE_DECIMALS));
}

function writeParticleData({ position, velocity, visibility }) {
    const { latitudeDeg, longitudeDeg, altitude } = position;
    const { magnitude, azimuthDeg, elevationDeg } = velocity;
    return {
        position: {
            latitude: fileNumber(latitudeDeg),
            longitude: fileNumber(longitudeDeg),
            altitude: fileNumber(altitude / METERS_PER_KM)
        },
        velocity: {
            magnitude: fileNumber(magnitude),
            azimuth: fileNumber(azimuthDeg),
            elevation: fileNumber(elevationDeg)
        },
        visibility: visibility
    };
}

function readParticleData(data, { visibleItems, positionLimits, velocityLimits }
) {
    const position = data.object("position");
    const velocity = data.object("velocity");
    return {
        position: {
            latitudeDeg: position.number("latitude", positionLimits.latitudeDeg),
            longitudeDeg: position.number("longitude", positionLimits.longitudeDeg),
            altitude: position.number("altitude", {
                min: positionLimits.altitude.min / METERS_PER_KM
            }) * METERS_PER_KM
        },
        velocity: {
            magnitude: velocity.number("magnitude", velocityLimits.magnitude),
            azimuthDeg: velocity.number("azimuth", velocityLimits.azimuthDeg),
            elevationDeg: velocity.number("elevation", velocityLimits.elevationDeg)
        },
        visibility: readVisibility(data.object("visibility"), visibleItems)
    };
}

function readVisibility(data, visibleItems) {
    return Object.fromEntries(Object.entries(visibleItems).map(([item, systems]) => {
        const choices = data.object(item);
        return [item, Object.fromEntries(
            Object.keys(systems).map((system) => [system, choices.boolean(system)])
        )];
    }));
}

const CAMERA_AZIMUTH_DEG = 150;
const CAMERA_ELEVATION_DEG = 45;
const EARTH_WIDTH_FRACTION = 0.95;

function distanceForEarthWidth(tanHalfFovWidth) {
    const b = Math.atan(EARTH_WIDTH_FRACTION * tanHalfFovWidth);
    return Cesium.Ellipsoid.WGS84.maximumRadius / Math.sin(b);
}

function startPositionFraming(frame, target, tanHalfFovWidth) {
    const C3 = Cesium.Cartesian3;

    const direction = frame.toCartesian(directionEnu(CAMERA_AZIMUTH_DEG, CAMERA_ELEVATION_DEG));
    C3.normalize(C3.negate(direction, direction), direction);

    const up = tangentialComponent(C3.UNIT_Z, direction);
    C3.normalize(up, up);

    const behindEarth = C3.multiplyByScalar(direction, -distanceForEarthWidth(tanHalfFovWidth), new C3());
    return {
        position: pointAlong(behindEarth, up, C3.dot(target, up)),
        direction: direction,
        up: up
    };
}

function convertPose(pose, source, target, seconds) {
    return {
        position: source.pointTo(target, seconds, pose.position),
        direction: source.vectorTo(target, seconds, pose.direction),
        up: source.vectorTo(target, seconds, pose.up)
    };
}

class Camera {
    movedByUser = false;

    #node;
    #pose = {
        position: new Cesium.Cartesian3(),
        direction: Cesium.Cartesian3.clone(Cesium.Cartesian3.UNIT_X),
        up: Cesium.Cartesian3.clone(Cesium.Cartesian3.UNIT_Y)
    };

    constructor(node) {
        this.#node = node;
    }

    expressedIn(node, seconds) {
        return convertPose(this.#pose, this.#node, node, seconds);
    }

    setFrom(node, pose, seconds) {
        const C3 = Cesium.Cartesian3;
        const direction = C3.normalize(pose.direction, new C3());
        const right = C3.normalize(C3.cross(direction, pose.up, new C3()), new C3());
        const up = C3.cross(right, direction, new C3());
        this.#pose = convertPose({ position: pose.position, direction, up }, node, this.#node, seconds);
    }

    frameStartPosition(node, frame, target, tanHalfFovWidth) {
        this.setFrom(node, startPositionFraming(frame, target, tanHalfFovWidth), 0);
    }
}

class ControlHandle {
    target;
    modes;
    size;

    #frame;
    #coordinateNames;
    #mode = null;
    #dragStart;

    constructor(target, frame, coordinateNames, size) {
        this.target = target;
        this.#frame = frame;
        this.modes = Object.keys(coordinateNames);
        this.size = size;
        this.#coordinateNames = coordinateNames;
    }

    poseIn(node, seconds) {
        return this.#frame.poseIn(node, seconds);
    }

    get mode() {
        return this.#mode;
    }

    isModeAllowed(mode) {
        return mode === null || this.modes.includes(mode);
    }

    setMode(mode) {
        if (mode !== this.#mode && this.isModeAllowed(mode)) {
            this.#mode = mode;
            this.endDrag();
        }
    }

    get hasExtent() {
        return true;
    }

    get dragging() {
        return this.#dragStart !== undefined;
    }

    beginDrag() {
        this.#dragStart = this.#mode === null ? undefined : this.target.coordinates;
    }

    dragChanges(offset) {
        if (!this.dragging) {
            return undefined;
        }
        const name = this.#coordinateNames[this.#mode];
        return { [name]: this.#dragStart[name] + this.variation(offset) };
    }

    variation(offset) {
        return offset;
    }

    endDrag() {
        this.#dragStart = undefined;
    }
}

const CARTESIAN_HANDLE_COORDINATES = {
    longitude: "longitudeDeg",
    latitude: "latitudeDeg",
    altitude: "altitude"
};

class CartesianHandle extends ControlHandle {
    constructor(point, frame, size) {
        super(point, frame, CARTESIAN_HANDLE_COORDINATES, size);
    }

    isModeAllowed(mode) {
        return super.isModeAllowed(mode) && !(mode === "longitude" && this.target.atPole);
    }
}

class HandleControl {
    #slot;
    #modes;
    #isActive;
    #edit;
    #notify;

    constructor(
        slot, modes,
        { isActive, edit, notify }
    ) {
        this.#slot = slot;
        this.#modes = Object.freeze([...modes]);
        this.#isActive = isActive;
        this.#edit = edit;
        this.#notify = notify;
    }

    get #handle() {
        return this.#slot.current;
    }

    get active() {
        return this.#handle !== null && this.#isActive();
    }

    get coordinates() {
        return this.#handle?.target.coordinates ?? {};
    }

    change(changes) {
        if (this.#handle === null) {
            this.#notify();
            return;
        }
        this.#edit(() => this.#apply(changes));
    }

    constrained(changes) {
        return changes;
    }

    #apply(changes) {
        this.#handle.target.change(this.constrained(changes));
    }

    isFieldActive(mode) {
        return this.active && this.#handle.isModeAllowed(mode);
    }

    get handleModes() {
        return this.#modes;
    }

    get handleMode() {
        return this.#handle?.mode ?? null;
    }

    get handleSize() {
        return this.#handle?.size;
    }

    get handleVisible() {
        return this.handleMode !== null && this.active && this.#handle.hasExtent;
    }

    setHandleMode(mode) {
        if (mode !== this.handleMode && (mode === null || this.isFieldActive(mode))) {
            this.#handle.setMode(mode);
            this.#notify();
        }
        return this.handleMode === mode && (mode === null || this.active);
    }

    beginDrag() {
        if (this.handleVisible) {
            this.#handle.beginDrag();
        }
        return this.#dragging;
    }

    drag(offset) {
        const changes = this.#handle?.dragChanges(offset);
        if (changes !== undefined) {
            this.#edit(() => this.#apply(changes));
        }
    }

    endDrag() {
        this.#handle?.endDrag();
    }

    get #dragging() {
        return this.#handle?.dragging ?? false;
    }
}

class CartesianControl extends HandleControl {
    #altitudeUnit;
    #altitudeStep;
    #minAltitude;

    constructor(
        slot,
        { altitudeUnit, altitudeStep, minAltitude, ...options }
    ) {
        super(slot, Object.keys(CARTESIAN_HANDLE_COORDINATES), options);
        this.#altitudeUnit = Object.freeze({ ...altitudeUnit });
        this.#altitudeStep = altitudeStep;
        this.#minAltitude = minAltitude;
    }

    get altitudeUnit() {
        return this.#altitudeUnit;
    }

    get altitudeStep() {
        return this.#altitudeStep;
    }

    get minAltitude() {
        return this.#minAltitude;
    }

    get limits() {
        return {
            latitude: POINT_LIMITS.latitudeDeg,
            longitude: POINT_LIMITS.longitudeDeg,
            altitude: { min: this.minAltitude }
        };
    }

    constrained(changes) {
        if (changes.altitude === undefined) {
            return changes;
        }
        const min = this.minAltitude * this.altitudeUnit.meters;
        return { ...changes, altitude: limited(changes.altitude, { min }) };
    }

    get latitudeDeg() {
        return this.coordinates.latitudeDeg;
    }

    get longitudeDeg() {
        return this.coordinates.longitudeDeg;
    }

    get altitude() {
        const { altitude } = this.coordinates;
        return altitude === undefined ? undefined : altitude / this.altitudeUnit.meters;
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

class HandleSlot {
    #current;

    constructor(handle = null) {
        this.#current = handle;
    }

    get current() {
        return this.#current;
    }

    connect(handle) {
        if (handle === this.#current) {
            return;
        }
        const mode = this.#current?.mode ?? null;
        this.#current?.setMode(null);
        this.#current = handle;
        this.#current?.setMode(mode);
    }
}

function deepFreeze(value) {
    if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach(deepFreeze);
    }
    return value;
}

class InvalidFileError extends Error {}

function describeRange(min, max) {
    if (Number.isFinite(min) && Number.isFinite(max)) {
        return `un numero tra ${min} e ${max}`;
    }
    return Number.isFinite(min) ? `un numero maggiore o uguale a ${min}` : "un numero";
}

class FileData {
    #value;
    #path;

    constructor(value, path = "") {
        this.#value = value;
        this.#path = path;
    }

    static parse(text) {
        try {
            return new FileData(JSON.parse(text));
        } catch {
            throw new InvalidFileError("il testo non è in formato JSON.");
        }
    }

    object(name) {
        const child = this.#child(name);
        child.#requireObject();
        return child;
    }

    objects(name) {
        const child = this.#child(name);
        child.#require(Array.isArray(child.#value), "un elenco tra parentesi quadre");
        return child.#value.map((value, i) => {
            const item = new FileData(value, `${child.#path}[${i}]`);
            item.#requireObject();
            return item;
        });
    }

    number(name, { min = -Infinity, max = Infinity } = {}) {
        const child = this.#child(name);
        const value = child.#value;
        child.#require(Number.isFinite(value) && value >= min && value <= max, describeRange(min, max));
        return value;
    }

    positiveInteger(name) {
        const child = this.#child(name);
        child.#require(Number.isInteger(child.#value) && child.#value > 0, "un numero intero maggiore di 0");
        return child.#value;
    }

    boolean(name) {
        const child = this.#child(name);
        child.#require(typeof child.#value === "boolean", "true o false");
        return child.#value;
    }

    #requireObject() {
        const value = this.#value;
        const isObject = typeof value === "object" && value !== null && !Array.isArray(value);
        this.#require(isObject, "un gruppo di dati tra parentesi graffe");
    }

    #child(name) {
        this.#requireObject();
        const path = this.#path ? `${this.#path}.${name}` : name;
        if (!Object.hasOwn(this.#value, name)) {
            throw new InvalidFileError(`manca "${path}".`);
        }
        return new FileData(this.#value[name], path);
    }

    #require(condition, expected) {
        if (!condition) {
            const subject = this.#path ? `"${this.#path}"` : "il contenuto";
            throw new InvalidFileError(`${subject} deve essere ${expected}.`);
        }
    }
}

const FILE_VERSION = 1;
const FILE_INDENT = 4;

function formatListFile({ entries, selectedId }) {
    const content = {
        version: FILE_VERSION,
        selected: selectedId,
        elements: entries.map(({ id, data }) => ({ number: id, ...data }))
    };
    return JSON.stringify(content, null, FILE_INDENT) + "\n";
}

function parseListFile(text) {
    const data = FileData.parse(text);
    if (data.number("version") !== FILE_VERSION) {
        throw new InvalidFileError("la versione del formato è sconosciuta.");
    }
    const entries = data.objects("elements").map((element) => ({
        id: element.positiveInteger("number"), data: element
    }));
    if (entries.length === 0) {
        throw new InvalidFileError("non contiene elementi.");
    }
    const ids = new Set(entries.map(({ id }) => id));
    if (ids.size < entries.length) {
        throw new InvalidFileError(`due elementi hanno lo stesso "number".`);
    }
    const selectedId = data.positiveInteger("selected");
    if (!ids.has(selectedId)) {
        throw new InvalidFileError(`"selected" non è il numero di un elemento.`);
    }
    return { entries, selectedId };
}

class ListControl {
    #list;
    #baseName;
    #selectedId;
    #create;
    #isActive;
    #edit;
    #onSelect;
    #notify;
    #isClickExcluded;
    #showNotice;
    #file;

    constructor(
        list,
        { baseName, create, isActive, edit, onSelect, notify, isClickExcluded, showNotice, file }
    ) {
        this.#list = list;
        this.#baseName = baseName;
        this.#selectedId = list.entries.at(-1)?.id ?? null;
        this.#create = create;
        this.#isActive = isActive;
        this.#edit = edit;
        this.#onSelect = onSelect;
        this.#notify = notify;
        this.#isClickExcluded = isClickExcluded;
        this.#showNotice = showNotice;
        this.#file = file;
    }

    get entries() {
        return this.#list.entries.map(({ id }) => ({ id: id, name: `${this.#baseName} ${id}` }));
    }

    get selectedId() {
        return this.#selectedId;
    }

    get canEdit() {
        return this.#isActive();
    }

    get canRemove() {
        return this.canEdit && !this.#list.isEmpty;
    }

    get canSave() {
        return this.#file.isSavable() && !this.#list.isEmpty;
    }

    add() {
        this.#changeList(() => {
            this.#selectedId = this.#list.add(this.#create());
        });
    }

    remove() {
        if (this.#list.isEmpty) {
            return;
        }
        this.#changeList(() => {
            const index = this.entries.findIndex(({ id }) => id === this.#selectedId);
            this.#list.remove(this.#selectedId);
            const { entries } = this;
            this.#selectedId = (entries[index] ?? entries[index - 1])?.id ?? null;
        });
    }

    select(id) {
        if (this.entries.some((entry) => entry.id === id)) {
            this.#selectedId = id;
        }
        this.#onSelect();
        this.#notify();
    }

    selectFromScene(id) {
        if (!this.#isClickExcluded()) {
            this.select(id);
        }
    }

    async open() {
        if (!this.canEdit) {
            return;
        }
        const { service } = this.#file;
        this.#showNotice(undefined);
        try {
            const text = await service.open();
            if (text !== undefined) {
                this.#replaceWithFile(text);
            }
        } catch (error) {
            this.#noticeExpectedError(error, FileAccessError, "Non è stato possibile aprire il file.");
        }
    }

    async save() {
        if (!this.canSave) {
            return;
        }
        const { service, fileName, writeItem } = this.#file;
        const text = formatListFile({
            entries: this.#list.entries.map(({ id, item }) => ({ id: id, data: writeItem(item) })),
            selectedId: this.selectedId
        });
        this.#showNotice(undefined);
        try {
            await service.save(fileName, text);
        } catch (error) {
            this.#noticeExpectedError(error, FileAccessError, "Non è stato possibile salvare il file.");
        }
    }

    #replaceWithFile(text) {
        const { readItem } = this.#file;
        let entries;
        let selectedId;
        try {
            const content = parseListFile(text);
            selectedId = content.selectedId;
            entries = content.entries.map(({ id, data }) => ({ id: id, item: readItem(data, id) }));
        } catch (error) {
            this.#noticeExpectedError(error, InvalidFileError, `File non valido: ${(error).message}`);
            return;
        }
        this.#changeList(() => {
            this.#list.replaceAll(entries);
            this.#selectedId = selectedId;
        });
    }

    #noticeExpectedError(error, expected, message) {
        if (!(error instanceof expected)) {
            throw error;
        }
        this.#showNotice(message);
    }

    #changeList(change) {
        this.#edit(() => {
            change();
            this.#onSelect();
        });
    }
}

class Observable {
    #listeners = new Map();

    on(event, listener) {
        if (!this.#listeners.has(event)) {
            this.#listeners.set(event, []);
        }
        this.#listeners.get(event).push(listener);
    }

    emit(event, ...args) {
        (this.#listeners.get(event) || []).forEach((listener) => listener(...args));
    }
}

const SPHERE_RADIUS = 125000;

function sphereCenterAt(point, earthModel) {
    const normal = new Cesium.Cartesian3();
    return Cesium.defined(earthModel.heightAboveSurface(point, normal))
        ? pointAlong(point, normal, SPHERE_RADIUS)
        : Cesium.Cartesian3.clone(point);
}

function placedAtSphereCenter(placed, earthModel) {
    return { ...placed, position: sphereCenterAt(placed.position, earthModel) };
}

const SPHERICAL_HANDLE_COORDINATES = {
    magnitude: "magnitude",
    azimuth: "azimuthDeg",
    elevation: "elevationDeg"
};

class SphericalHandle extends ControlHandle {
    scale;

    constructor(vector, frame, size, scale) {
        super(vector, frame, SPHERICAL_HANDLE_COORDINATES, size);
        this.scale = scale;
    }

    get length() {
        return this.target.magnitude * this.scale;
    }

    get hasExtent() {
        return this.length > 0;
    }

    variation(offset) {
        return this.mode === "magnitude" ? offset / this.scale : offset;
    }
}

const VELOCITY_METERS_PER_MS = 600;

const CORIOLIS_METERS_PER_MS2 = 8e6;

class ParticleHandles {
    position;

    velocities;

    constructor(particle) {
        const { startFrames, startPosition, velocity } = particle;
        this.position = new CartesianHandle(startPosition, startFrames.ecef, SPHERE_RADIUS);
        this.velocities = bySystem((system) => new SphericalHandle(
            velocity[system], startFrames[system], SPHERE_RADIUS, VELOCITY_METERS_PER_MS / KMH_PER_MS
        ));
    }

    posesIn(earth, seconds) {
        const poseOf = (handle) => placedAtSphereCenter(handle.poseIn(earth, seconds), earth.model);
        return {
            position: poseOf(this.position),
            velocities: bySystem((system) => poseOf(this.velocities[system]))
        };
    }
}

const PLACEMENT_SPACING = 3 * SPHERE_RADIUS;

const LATITUDE_BISECTIONS = 64;

function startSphereCenter(point, earthModel) {
    return sphereCenterAt(new GeographicPoint(point).positionOn(earthModel), earthModel);
}

function chordAngleDeg(chord, circleRadius) {
    const sine = chord / (2 * circleRadius);
    return sine <= 1 ? Cesium.Math.toDegrees(2 * Math.asin(sine)) : undefined;
}

function nextParallelLatitude(point, direction, earthModel) {
    const center = startSphereCenter(point, earthModel);
    const distance = (deltaDeg) => Cesium.Cartesian3.distance(
        startSphereCenter({ ...point, latitudeDeg: point.latitudeDeg + direction * deltaDeg }, earthModel), center
    );
    let lo = 0;
    let hi = 90 - direction * point.latitudeDeg;
    if (distance(hi) < PLACEMENT_SPACING) {
        return undefined;
    }
    for (let i = 0; i < LATITUDE_BISECTIONS; i++) {
        const mid = 0.5 * (lo + hi);
        if (distance(mid) < PLACEMENT_SPACING) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    return point.latitudeDeg + direction * hi;
}

function freePositionNear(neighbor, particles, earthModel) {
    const start = neighbor.startPosition.coordinates;
    const occupied = particles.map((particle) =>
        startSphereCenter(particle.startPosition.coordinates, earthModel));
    const isFree = (center) => occupied.every((other) =>
        Cesium.Cartesian3.distance(center, other) >= 2 * SPHERE_RADIUS);

    const towardsEquator = start.latitudeDeg > 0 ? -1 : 1;
    for (
        let latitudeDeg = start.latitudeDeg;
        latitudeDeg !== undefined;
        latitudeDeg = nextParallelLatitude({ ...start, latitudeDeg }, towardsEquator, earthModel)
    ) {
        const { x, y } = startSphereCenter({ ...start, latitudeDeg }, earthModel);
        const longitudeStep = chordAngleDeg(PLACEMENT_SPACING, Math.hypot(x, y));
        for (let offset = 0; longitudeStep && offset < 360; offset += longitudeStep) {
            const candidate = { ...start, latitudeDeg, longitudeDeg: start.longitudeDeg + offset };
            if (isFree(startSphereCenter(candidate, earthModel))) {
                return candidate;
            }
        }
    }
    return start;
}

function allVisible() {
    return {
        frame: { eci: true, ecef: true },
        track: { eci: true, ecef: true },
        velocity: { eci: true, ecef: true },
        coriolis: { ecef: true }
    };
}

function readOnlyVisibility(visibility) {
    return deepFreeze(Object.fromEntries(
        Object.entries(visibility).map(([item, systems]) => [item, { ...systems }])
    ));
}

class ParticleViewModel {
    #id;
    #particle;
    #earth;
    #visibility;
    #notify;

    constructor(id, particle, earth, notify, visibility = allVisible()) {
        this.#id = id;
        this.#particle = particle;
        this.#earth = earth;
        this.#notify = notify;
        this.#visibility = readOnlyVisibility(visibility);
    }

    get id() {
        return this.#id;
    }

    get visibility() {
        return this.#visibility;
    }

    setVisibility(item, system, show) {
        const systems = { ...this.#visibility[item], [system]: show };
        this.#visibility = readOnlyVisibility({ ...this.#visibility, [item]: systems });
        this.#notify();
    }

    get radius() {
        return SPHERE_RADIUS;
    }

    trajectory(
        system, drawn
    ) {
        const { points, revision } = this.#particle.trajectories[system];
        const start = drawn?.revision === revision ? drawn.count : 0;
        return {
            points: points.slice(start).map((point) => sphereCenterAt(point, this.#earth.model)),
            revision: revision
        };
    }

    stateAt(seconds) {
        const earth = this.#earth;
        const particle = this.#particle;
        const state = particle.state;
        const positionEcef = particle.pointTo(earth, seconds, state.position);
        const atSphere = (placed) => placedAtSphereCenter(placed, earth.model);
        const velocities = bySystem((system) => atSphere(particle.velocityQuantities[system].expressedIn(earth, seconds)));
        const speedKmh = (system) => Cesium.Cartesian3.magnitude(velocities[system].vector) * KMH_PER_MS;
        const coriolis = atSphere(particle.coriolisQuantity.expressedIn(earth, seconds));

        return {
            sphereCenterEcef: sphereCenterAt(positionEcef, earth.model),
            velocities: velocities,
            coriolis: coriolis,
            referenceFrames: bySystem((system) => atSphere(particle.startFrames[system].poseIn(earth, seconds))),
            trajectoryTransforms: bySystem((system) => particle.trajectories[system].transformTo(earth, seconds)),
            status: {
                ...geographicPosition(earth.model, positionEcef),
                altitudeKm: state.altitude / METERS_PER_KM,
                speedEcefKmh: speedKmh("ecef"),
                speedEciKmh: speedKmh("eci"),
                coriolisMs2: Cesium.Cartesian3.magnitude(coriolis.vector)
            }
        };
    }
}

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

class SphericalControl extends HandleControl {
    #slot;
    #magnitudeUnit;
    #magnitudeStep;

    constructor(slot, { magnitudeUnit, magnitudeStep, ...options }) {
        super(slot, Object.keys(SPHERICAL_HANDLE_COORDINATES), options);
        this.#slot = slot;
        this.#magnitudeUnit = Object.freeze({ ...magnitudeUnit });
        this.#magnitudeStep = magnitudeStep;
    }

    get magnitudeUnit() {
        return this.#magnitudeUnit;
    }

    get magnitudeStep() {
        return this.#magnitudeStep;
    }

    get limits() {
        return {
            magnitude: VECTOR_LIMITS.magnitude,
            azimuth: VECTOR_LIMITS.azimuthDeg,
            elevation: VECTOR_LIMITS.elevationDeg
        };
    }

    get magnitude() {
        return this.coordinates.magnitude;
    }

    get azimuthDeg() {
        return this.coordinates.azimuthDeg;
    }

    get elevationDeg() {
        return this.coordinates.elevationDeg;
    }

    get length() {
        return this.#slot.current?.length;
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

const PARTICLES_FILE_NAME = "particelle.json";

const PICK_REQUIRES_RESET_MESSAGE =
    "Per selezionare un nuovo punto premi prima il pulsante Stop.";

const ADVANCE_FIELD = Object.freeze({ min: 0.1, max: 10000, decimals: 1, initial: 10 });

function roundedHalfUp(x, decimals) {
    const [digits, exponent = "0"] = String(x).split("e");
    return Math.round(Number(`${digits}e${Number(exponent) + decimals}`)) / 10 ** decimals;
}

const ADVANCE_LIMITS_MESSAGE =
    `L'avanzamento deve essere tra ${ADVANCE_FIELD.min} e ${ADVANCE_FIELD.max} s.`;

class SimulationViewModel {
    #events = new Observable();

    #cameraMode = "eci";
    #cameras;
    #pickMode = false;
    #particlesControl;
    #startPositionControl;
    #velocityControls;

    #handleSlots = {
        position: new HandleSlot(),
        velocities: bySystem(() => new HandleSlot())
    };

    #simulation;
    #particleViewModels = new WeakMap();
    #particleHandles = new WeakMap();
    #particlesFromFile = new WeakSet();
    #clock;
    #geolocation;
    #frame;

    constructor(
        simulation, clock, geolocation, files,
        pageVisibility
    ) {
        this.#simulation = simulation;
        this.#cameras = { eci: new Camera(simulation.world), ecef: new Camera(simulation.earth) };
        this.#clock = requireImplementation(clock, SimulationClock);
        this.#geolocation = requireImplementation(geolocation, GeolocationService);
        const atStart = {
            isActive: () => this.editableAtStart,
            edit: (change) => this.#editAtStart(change),
            notify: () => this.#events.emit("change")
        };
        this.#particlesControl = new ListControl(simulation.particles, {
            ...atStart,
            baseName: "Particella",
            create: () => this.#createParticle(),
            onSelect: () => this.#followSelection(),
            notify: () => this.#refreshFrame(),
            isClickExcluded: () => this.pickMode,
            showNotice: (message) => this.#events.emit("error", message),
            file: {
                service: requireImplementation(files, FileService),
                fileName: PARTICLES_FILE_NAME,
                isSavable: () => this.editable,
                writeItem: (particle) => writeParticleData({
                    position: particle.startPosition.coordinates,
                    velocity: particle.velocity.ecef.coordinates,
                    visibility: this.#particleViewModels.get(particle).visibility
                }),
                readItem: (data, id) => this.#readParticle(data, id)
            }
        });
        this.#startPositionControl = new CartesianControl(this.#handleSlots.position, {
            altitudeUnit: { name: "km", meters: METERS_PER_KM }, altitudeStep: 10,
            minAltitude: POINT_LIMITS.altitude.min / METERS_PER_KM, ...atStart
        });
        this.#velocityControls = Object.freeze(bySystem((system) => new SphericalControl(this.#handleSlots.velocities[system], {
            magnitudeUnit: { name: "km/h" }, magnitudeStep: 100, ...atStart
        })));
        this.#followSelection();
        this.#restarted();
        this.#clock.onTick(() => this.#followClock());
        this.#clock.onInterrupted(() => this.#events.emit("change"));
        requireImplementation(pageVisibility, PageVisibilityService).onHidden(() => this.#pause());
    }

    on(event, listener) {
        this.#events.on(event, listener);
    }

    get cameraMode() {
        return this.#cameraMode;
    }

    get pickMode() {
        return this.#pickMode;
    }

    get particlesControl() {
        return this.#particlesControl;
    }

    get startPositionControl() {
        return this.#startPositionControl;
    }

    get velocityControls() {
        return this.#velocityControls;
    }

    get running() {
        return this.#clock.running;
    }

    get editable() {
        return !this.running;
    }

    get editableAtStart() {
        return this.editable && this.#clock.isAtStart();
    }

    get canStop() {
        return this.editable && !this.#clock.isAtStart();
    }

    get sphericalEarth() {
        return this.#simulation.earth.spherical;
    }

    get canTogglePlay() {
        return !this.#simulation.particles.isEmpty && !this.advanceAvailable;
    }

    get advanceAvailable() {
        return this.#clock.canAdvance;
    }

    get canAdvance() {
        return this.advanceAvailable && !this.#simulation.particles.isEmpty;
    }

    get advanceField() {
        return ADVANCE_FIELD;
    }

    get canTogglePickMode() {
        return this.editable && !this.#simulation.particles.isEmpty;
    }

    get particles() {
        return this.#simulation.particles.entries.map(({ id, item }) => {
            if (!this.#particleViewModels.has(item)) {
                this.#addParticleViewModel(id, item);
            }
            return this.#particleViewModels.get(item);
        });
    }

    get selectedParticle() {
        return this.particles.find(({ id }) => id === this.particlesControl.selectedId);
    }

    get visibility() {
        return this.selectedParticle?.visibility;
    }

    cameraPose(seconds) {
        return this.#cameras[this.cameraMode].expressedIn(this.#simulation.earth, seconds);
    }

    get velocityScale() {
        return VELOCITY_METERS_PER_MS;
    }

    get coriolisScale() {
        return CORIOLIS_METERS_PER_MS2;
    }

    get rotationAxis() {
        const { earth, rotationAxis } = this.#simulation;
        return rotationAxis.axesIn(earth, 0)[2];
    }

    get frame() {
        return this.#frame;
    }

    togglePlay() {
        if (!this.canTogglePlay) {
            return;
        }
        this.#clock.running = !this.#clock.running;
        if (this.running) {
            this.#leaveStart();
        }
        this.#events.emit("change");
    }

    advance(seconds) {
        if (!this.canAdvance) {
            return;
        }
        const { min, max, decimals } = ADVANCE_FIELD;
        const rounded = roundedHalfUp(seconds, decimals);
        if (!(rounded >= min && rounded <= max)) {
            this.#events.emit("error", ADVANCE_LIMITS_MESSAGE);
            return;
        }
        this.#hideError();
        this.#leaveStart();
        this.#clock.advance(rounded);
        this.#events.emit("change");
    }

    stop() {
        if (!this.canStop) {
            this.#events.emit("change");
            return;
        }
        this.#editSetup(() => this.#hideError());
    }

    togglePickMode() {
        if (!this.canTogglePickMode) {
            return;
        }
        if (!this.pickMode && !this.editableAtStart) {
            this.#events.emit("error", PICK_REQUIRES_RESET_MESSAGE);
            return;
        }
        this.#hideError();
        this.#pickMode = !this.pickMode;
        this.#events.emit("change");
    }

    pickStartPosition(latitudeDeg, longitudeDeg) {
        if (!this.pickMode || !this.editableAtStart) {
            return false;
        }
        this.#pickMode = false;
        this.startPositionControl.change({ latitudeDeg, longitudeDeg });
        return true;
    }

    setSphericalEarth(spherical) {
        this.#editSetup(() => {
            this.#simulation.earth.spherical = spherical;
        });
    }

    setCameraMode(mode) {
        this.#cameraMode = mode;
        this.#events.emit("change");
    }

    moveCamera(system, pose, seconds) {
        const camera = this.#cameras[system];
        camera.setFrom(this.#simulation.earth, pose, seconds);
        camera.movedByUser = true;
    }

    frameStartPosition(tanHalfFovWidth) {
        const { earth } = this.#simulation;
        const startFrame = this.#simulation.defaultStartFrame();
        const target = sphereCenterAt(startFrame.position, earth.model);
        Object.values(this.#cameras)
            .filter((camera) => !camera.movedByUser)
            .forEach((camera) => camera.frameStartPosition(earth, startFrame, target, tanHalfFovWidth));
    }

    setVisibility(item, frame, show) {
        this.selectedParticle?.setVisibility(item, frame, show);
    }

    async locateStartPosition() {
        const position = await this.#geolocation.getCurrentPosition();
        if (!position) {
            return;
        }
        const { latitudeDeg, longitudeDeg } = position;
        const { defaultPosition, particles } = this.#simulation;
        const previous = defaultPosition.coordinates;
        const current = this.startPositionControl.coordinates;
        const untouched = particles.items.length === 1 &&
            !this.#particlesFromFile.has(this.#selectedModel) &&
            (Object.keys(previous)).every((name) => current[name] === previous[name]);

        defaultPosition.change({ latitudeDeg, longitudeDeg });
        if (untouched && this.editableAtStart) {
            this.startPositionControl.change({ latitudeDeg, longitudeDeg });
        }
        this.#events.emit("startPositionLocated");
    }

    #followClock() {
        const { seconds } = this.#clock;
        if (seconds !== this.#frame.seconds) {
            this.#computeFrame(seconds);
        }
    }

    #computeFrame(seconds) {
        const { earth } = this.#simulation;
        this.#simulation.advanceTo(seconds);

        const particles = Object.fromEntries(this.particles.map((particle) => [
            particle.id, particle.stateAt(seconds)
        ]));
        const selected = particles[this.particlesControl.selectedId];
        this.#frame = deepFreeze({
            seconds: seconds,
            particles: particles,
            selected: selected,
            handles: this.#selectedHandles?.posesIn(earth, seconds),
            status: { timeSeconds: seconds, ...selected?.status }
        });
        this.#events.emit("frame", this.#frame);
    }

    #pause() {
        if (this.running) {
            this.#clock.running = false;
            this.#events.emit("change");
        }
    }

    #editSetup(change) {
        if (this.running) {
            this.#events.emit("change");
            return;
        }
        change();
        this.#restarted();
    }

    #restarted() {
        this.#simulation.reset();
        this.#clock.reset();
        this.#refreshFrame(0);
    }

    #refreshFrame(seconds = this.#frame.seconds) {
        this.#computeFrame(seconds);
        this.#events.emit("change");
    }

    get #selectedModel() {
        return this.#simulation.particles.itemWithId(this.particlesControl.selectedId);
    }

    #createParticle() {
        const { earth, particles } = this.#simulation;
        const neighbor = this.#selectedModel;
        return this.#simulation.createParticle(neighbor && freePositionNear(neighbor, particles.items, earth.model));
    }

    #addParticleViewModel(id, particle, visibility) {
        const notify = () => this.#events.emit("change");
        this.#particleViewModels.set(
            particle, new ParticleViewModel(id, particle, this.#simulation.earth, notify, visibility)
        );
    }

    #readParticle(data, id) {
        const { position, velocity, visibility } = readParticleData(data, {
            visibleItems: allVisible(), positionLimits: POINT_LIMITS, velocityLimits: VECTOR_LIMITS
        });
        const particle = this.#simulation.createParticle(position);
        particle.velocity.ecef.change(velocity);
        this.#addParticleViewModel(id, particle, visibility);
        this.#particlesFromFile.add(particle);
        return particle;
    }

    get #selectedHandles() {
        const particle = this.#selectedModel;
        if (particle && !this.#particleHandles.has(particle)) {
            this.#particleHandles.set(particle, new ParticleHandles(particle));
        }
        return this.#particleHandles.get(particle);
    }

    #followSelection() {
        const handles = this.#selectedHandles;
        this.#handleSlots.position.connect(handles?.position ?? null);
        Object.entries(this.#handleSlots.velocities).forEach(([system, slot]) => {
            slot.connect(handles?.velocities[system] ?? null);
        });
        this.#pickMode = this.pickMode && handles !== undefined;
    }

    #editAtStart(change) {
        if (!this.editableAtStart) {
            this.#events.emit("change");
            return;
        }
        this.#editSetup(change);
    }

    #leaveStart() {
        this.#pickMode = false;
        this.startPositionControl.setHandleMode(null);
        Object.values(this.velocityControls).forEach((control) => control.setHandleMode(null));
    }

    #hideError() {
        this.#events.emit("error", undefined);
    }
}

const TIME_SCALE = 600;

const clock = new Cesium.Clock();
const useTestClock = new URLSearchParams(window.location.search).get("clock") === "test";
const simulation = new Simulation();
const viewModel = new SimulationViewModel(
    simulation,
    useTestClock ? new TestSimulationClock() : new CesiumSimulationClock(clock, TIME_SCALE),
    new BrowserGeolocationService(navigator.geolocation),
    new BrowserFileService(askFileName),
    new BrowserPageVisibilityService(document)
);

const viewer = new Cesium.Viewer("cesiumContainer", {
    clockViewModel: new Cesium.ClockViewModel(clock),
    animation: false,
    timeline: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    baseLayerPicker: false,
    fullscreenButton: false,
    navigationHelpButton: false,
    baseLayer: Cesium.ImageryLayer.fromWorldImagery({}),
    terrainProvider: new Cesium.EllipsoidTerrainProvider({ ellipsoid: Cesium.Ellipsoid.WGS84 }),
    infoBox: false,
    selectionIndicator: false,
    orderIndependentTranslucency: false
});

new PanelView(viewer.container, viewModel);
const sceneView = new SceneView(viewer, viewModel);

viewModel.locateStartPosition();

window.__coriolis = {
    viewer: viewer,
    simulation: simulation,
    viewModel: viewModel,
    get particle() {
        return simulation.particles.itemWithId(viewModel.particlesControl.selectedId);
    },
    get sceneObjects() {
        return sceneView.testObjects;
    }
};

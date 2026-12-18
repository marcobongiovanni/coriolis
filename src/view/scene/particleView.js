// ============================================================
// particleView.js — Disegno di una particella nella scena: sfera, frecce,
// traiettorie e terne della posizione iniziale.
//
// Solo presentazione: disegna lo stato fornito dal ViewModel, in
// coordinate ECEF. Le entità (sfera e frecce) sono aggiornate da Cesium a
// ogni frame con CallbackProperty; traiettorie e terne con update().
// ============================================================

import * as Cesium from "cesium";
import { REFERENCE_SYSTEMS, bySystem } from "../../geometry/referenceFrames.js";
import { pointAlong } from "../../geometry/vectors.js";
import { PALETTE, cesiumColor } from "../palette.js";
import { TrackLayer } from "./trackLayer.js";

// Opacità della sfera della particella selezionata e delle altre.
const SELECTED_SPHERE_ALPHA = 0.85;
const UNSELECTED_SPHERE_ALPHA = 0.4;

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

// Terne di riferimento: assi lunghi sempre FRAME_AXIS_PIXELS a schermo.
const FRAME_AXIS_PIXELS = 70; // [px]
const FRAME_LINE_WIDTH = 3;   // [px]

export class ParticleView {
    #viewer;
    #particle;
    #currentState;
    #sphere;
    #sphereAlpha;
    #arrows;
    #coriolisArrow;
    #tracks;
    #frameLines; // Raccolta delle polilinee delle terne
    #frames;     // { eci, ecef }: polilinee dei tre assi di ogni terna
    #scratchPixelSphere = new Cesium.BoundingSphere();

    // "particle": particella da disegnare (ParticleViewModel);
    // "velocityScale": scala delle velocità [m per m/s];
    // "currentState()": stato della particella nell'istante corrente (vedi
    // ParticleViewModel.stateAt).
    constructor(viewer, particle, velocityScale, currentState) {
        this.#viewer = viewer;
        this.#particle = particle;
        this.#currentState = currentState;

        this.#sphere = this.#addSphere();
        const velocityArrow = { metersPerUnit: velocityScale, minMagnitude: VELOCITY_ARROW_MIN_MAGNITUDE };
        this.#arrows = bySystem((system) => this.#addArrow(
            PALETTE[system], (state) => state.velocities[system], velocityArrow
        ));
        this.#coriolisArrow = this.#addArrow(PALETTE.coriolis, (state) => state.coriolis, CORIOLIS_ARROW);
        this.#tracks = bySystem((system) => new TrackLayer(viewer.scene.primitives, cesiumColor(PALETTE[system])));
        this.#frameLines = viewer.scene.primitives.add(new Cesium.PolylineCollection());
        this.#frames = this.#addFrames();
    }

    // Oggetti disegnati, per i test end-to-end.
    get testObjects() {
        return {
            sphere: this.#sphere,
            arrows: this.#arrows,
            coriolisArrow: this.#coriolisArrow,
            frames: this.#frames
        };
    }

    // Vero se "picked" (risultato di un picking di Cesium) è la sfera.
    ownsSphere(picked) {
        return picked.id === this.#sphere;
    }

    // Visibilità degli elementi e aspetto della sfera, secondo che la
    // particella sia selezionata o no.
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

    // Aggiorna traiettorie e terne allo stato "state". Va chiamata a ogni
    // frame dopo aver impostato la telecamera, da cui dipende la lunghezza
    // degli assi.
    update(state) {
        this.#updateTracks(state);
        this.#updateFrames(state);
    }

    // Toglie tutto dalla scena.
    destroy() {
        [this.#sphere, ...Object.values(this.#arrows), this.#coriolisArrow].forEach((entity) => {
            this.#viewer.entities.remove(entity);
        });
        Object.values(this.#tracks).forEach((track) => track.destroy());
        this.#viewer.scene.primitives.remove(this.#frameLines); // La distrugge
    }

    // --------------------------------------------------
    // SFERA E FRECCE
    // --------------------------------------------------

    // Sfera con centro aggiornato da Cesium a ogni frame.
    #addSphere() {
        const r = this.#particle.radius;
        return this.#viewer.entities.add({
            position: new Cesium.CallbackProperty((time, result) => {
                return Cesium.Cartesian3.clone(this.#currentState().sphereCenterEcef, result);
            }, false),
            ellipsoid: { radii: new Cesium.Cartesian3(r, r, r) }
        });
    }

    // Opacità della sfera. Un valore già impostato non crea un nuovo
    // materiale.
    #setSphereAlpha(alpha) {
        if (alpha !== this.#sphereAlpha) {
            this.#sphereAlpha = alpha;
            this.#sphere.ellipsoid.material = cesiumColor(PALETTE.particle).withAlpha(alpha);
        }
    }

    // Freccia di colore "cssColor", aggiornata da Cesium a ogni frame.
    // "arrowOf(state)" ricava dallo stato dell'istante la freccia
    // { position, vector } (ECEF); "scale" è { metersPerUnit, minMagnitude }
    // (vedi le costanti delle frecce).
    #addArrow(cssColor, arrowOf, scale) {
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
                // NONE: segmento rettilineo nello spazio.
                arcType: Cesium.ArcType.NONE,
                material: new Cesium.PolylineArrowMaterialProperty(cesiumColor(cssColor))
            }
        });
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
    #updateTracks({ trajectoryTransforms }) {
        REFERENCE_SYSTEMS.forEach((system) => {
            const track = this.#tracks[system];
            track.setModelMatrix(trajectoryTransforms[system]);
            track.append(this.#particle.trajectory(system, track.drawn));
        });
    }

    // --------------------------------------------------
    // TERNE DI RIFERIMENTO NELLA POSIZIONE INIZIALE
    // --------------------------------------------------
    //
    // X (rosso) Est, Y (verde) Nord, Z (blu) Su: una terna solidale con
    // la Terra (ECEF) e una ferma nello spazio inerziale (ECI).

    // Tre polilinee (E, N, U) per terna; posizioni impostate da
    // #updateFrames().
    #addFrames() {
        const createAxes = () => PALETTE.frameAxes.map((cssColor) => this.#frameLines.add({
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
    #updateFrames({ referenceFrames }) {
        REFERENCE_SYSTEMS.forEach((system) => {
            const { position: origin, axes } = referenceFrames[system];
            const length = FRAME_AXIS_PIXELS * this.#metersPerPixelAt(origin);
            this.#frames[system].forEach((polyline, i) => {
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
}

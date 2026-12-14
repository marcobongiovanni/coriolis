# Modello

Schema delle classi del modello (`src/model/`) e della gerarchia della
scena. Va aggiornato insieme al codice: il test
`test/modelDiagram.test.js` verifica che le classi del diagramma
corrispondano a quelle esportate da `src/model/` e che le sottoclassi di
`SceneNode` siano indicate come tali.

## Classi

Convenzioni del diagramma:
- `<|--` ereditarietà; `*--` composizione (crea e possiede);
  `-->` riferimento (usa senza possedere);
- `<<strategy>>`: oggetto che non è una classe (modelli di Terra);
- i campi `eci`/`ecef` indicano una coppia di oggetti, uno per sistema
  (vedi `bySystem`): assoluto (figlio di World) e relativo (figlio della
  Terra).

```mermaid
classDiagram
    direction TB

    class SceneNode {
        parent
        children
        position
        orientation
        axes
        addChild(child)
        removeChild(child)
        setPose(position, axes)
        setPoseFrom(node, position, axes, seconds)
        localPosition(seconds)
        localOrientation(seconds)
        localTransform(seconds)
        worldTransform(seconds)
        transformTo(target, seconds)
        pointTo(target, seconds, point)
        vectorTo(target, seconds, vector)
        positionIn(target, seconds)
        axesIn(target, seconds)
        poseIn(target, seconds)
    }

    class Simulation {
        world
        rotationAxis
        earth
        defaultPosition
        particles
        cameras eci/ecef
        time
        createParticle(position)
        defaultStartFrame()
        reset()
        advanceTo(target)
    }

    class SelectableList {
        entries
        items
        isEmpty
        selected
        selectedId
        add(item)
        removeSelected()
        replaceAll(entries, selectedId)
        select(id)
    }

    class Earth {
        spherical
        model
        localOrientation(seconds)
    }

    class EarthModel {
        <<strategy>>
        gravity(position)
        potential(position)
        heightAboveSurface(position, normal)
        pointAboveSurface(surfacePoint, height)
        ellipsoidPoint(position)
    }

    class RotationAxis {
        angularVelocity
        direction
        omega
        angle(seconds)
        dragVelocity(position)
        relativeVelocity(position, velocity)
        coriolisAcceleration(position, velocity)
    }

    class Particle {
        radius
        startPosition
        velocityMaster
        velocity eci/ecef
        initial
        state
        velocityArrows eci/ecef
        coriolisArrow
        startFrames eci/ecef
        positionHandle
        velocityHandles eci/ecef
        trajectories eci/ecef
        sceneNodes eci/ecef
        reset(earthModel)
        recordTrajectory(seconds)
        clearance(earthModel, normal)
        updateDerivedState(earthModel)
        mechanicalEnergy(earthModel)
    }

    class Arrow {
        localPosition(seconds)
        value(seconds)
        expressedIn(node, seconds)
    }

    class EnuFrame {
        placeAt(origin, up, source, seconds, poleLongitudeDeg)
        toCartesian(local)
        toLocal(vector)
    }

    class ControlledQuantity {
        coordinates
        change(changes)
        assign(changes)
    }

    class ControlledPoint {
        latitudeDeg
        longitudeDeg
        altitude
        surfacePointECEF
        atPole
        validated(coordinates)
    }

    class ControlledVector {
        magnitude
        azimuthDeg
        elevationDeg
        components
        validated(coordinates)
        setComponents(local)
    }

    class ControlHandle {
        target
        modes
        size
        mode
        hasExtent
        dragging
        isModeAllowed(mode)
        setMode(mode)
        beginDrag()
        drag(offset)
        variation(offset)
        endDrag()
    }

    class CartesianHandle {
        isModeAllowed(mode)
    }

    class SphericalHandle {
        scale
        length
        hasExtent
        variation(offset)
    }

    class Trajectory {
        points
        revision
        addPoint(position)
        clear()
    }

    class Camera {
        movedByUser
        direction
        up
        expressedIn(node, seconds)
        setFrom(node, pose, seconds)
        frameStartPosition(node, frame, tanHalfFovWidth)
    }

    SceneNode <|-- Earth
    SceneNode <|-- RotationAxis
    SceneNode <|-- Particle
    SceneNode <|-- Arrow
    SceneNode <|-- EnuFrame
    EnuFrame <|-- ControlHandle
    ControlHandle <|-- CartesianHandle
    ControlHandle <|-- SphericalHandle
    ControlledQuantity <|-- ControlledPoint
    ControlledQuantity <|-- ControlledVector
    SceneNode <|-- Trajectory
    SceneNode <|-- Camera

    Simulation *-- "1" SceneNode : world
    Simulation *-- "1" RotationAxis
    Simulation *-- "1" Earth
    Simulation *-- "1" ControlledPoint : posizione predefinita
    Simulation *-- "1" SelectableList : particelle
    SelectableList *-- "0..*" Particle : elementi, uno selezionato
    Simulation *-- "2" Camera

    Earth --> RotationAxis : ruota attorno
    Earth --> "1" EarthModel : modello attivo

    Particle --> RotationAxis : velocità di trascinamento
    Particle *-- "3" Arrow : velocità e Coriolis
    Particle *-- "2" EnuFrame : terne locali
    Particle *-- "1" ControlledPoint : posizione iniziale
    Particle *-- "1" CartesianHandle : maniglia della posizione
    Particle *-- "2" ControlledVector : velocità iniziali
    Particle *-- "2" SphericalHandle : maniglie della velocità
    ControlHandle --> "1" ControlledQuantity : grandezza controllata
    Particle *-- "2" Trajectory
    Arrow --> Particle : grandezza e origine

    Camera ..> EnuFrame : inquadratura iniziale
```

## Gerarchia della scena

Relazioni padre-figlio costruite da `Simulation` con `SceneNode.addChild`.
Ogni nodo ha la posa espressa nel sistema del padre: World è il sistema
ECI, la Terra il sistema ECEF. I nodi con bordo doppio sono uno per ogni
particella: sono aggiunti e tolti con lei (`Particle.sceneNodes`).

```mermaid
flowchart TB
    world["World (SceneNode, ECI)"]
    earth["Terra (Earth, ECEF)"]
    world --> earth
    world --> axis["Asse di rotazione (RotationAxis)"]
    world --> particle[["Particella (Particle)"]]
    world --> frameAbs[["Terna locale assoluta (EnuFrame)"]]
    world --> trajAbs[["Traiettoria assoluta (Trajectory)"]]
    world --> arrowAbs[["Freccia della velocità assoluta (Arrow)"]]
    world --> handleAbs[["Maniglia della velocità assoluta (SphericalHandle)"]]
    world --> camEci["Telecamera ECI (Camera)"]
    earth --> frameRel[["Terna locale relativa (EnuFrame)"]]
    earth --> trajRel[["Traiettoria relativa (Trajectory)"]]
    earth --> arrowRel[["Freccia della velocità relativa (Arrow)"]]
    earth --> arrowCor[["Freccia dell'accelerazione di Coriolis (Arrow)"]]
    earth --> handle[["Maniglia della posizione iniziale (CartesianHandle)"]]
    earth --> handleRel[["Maniglia della velocità relativa (SphericalHandle)"]]
    earth --> camEcef["Telecamera ECEF (Camera)"]
```

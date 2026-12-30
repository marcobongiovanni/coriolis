# Modello

Schema delle classi del modello (`src/model/`) e della gerarchia della
scena. Va aggiornato insieme al codice: il test
`test/modelDiagram.test.ts` verifica che le classi del diagramma
corrispondano a quelle esportate da `src/model/` e che le sottoclassi di
`SceneNode` siano indicate come tali.

## Classi

Convenzioni del diagramma:
- `<|--` ereditarietà; `*--` composizione (crea e possiede);
  `-->` riferimento (usa senza possedere);
- `<<strategy>>`: oggetto che non è una classe (modelli di Terra);
- i campi `eci`/`ecef` indicano una coppia di oggetti, uno per sistema
  (vedi `bySystem`): assoluto (figlio di World) e relativo (figlio del
  Nodo Terra).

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
        time
        createParticle(position)
        defaultStartFrame()
        reset()
        advanceTo(target)
    }

    class NumberedList {
        entries
        items
        isEmpty
        itemWithId(id)
        add(item)
        remove(id)
        replaceAll(entries)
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
        startPosition
        velocityMaster
        velocity eci/ecef
        initial
        state
        velocityQuantities eci/ecef
        coriolisQuantity
        startFrames eci/ecef
        trajectories eci/ecef
        sceneNodes eci/ecef
        reset(earthModel)
        recordTrajectory(seconds)
        clearance(earthModel, normal)
        updateDerivedState(earthModel)
        mechanicalEnergy(earthModel)
    }

    class VectorQuantity {
        localPosition(seconds)
        value(seconds)
        expressedIn(node, seconds)
    }

    class EnuFrame {
        placeAt(origin, up, source, seconds, poleLongitudeDeg)
        toCartesian(local)
        toLocal(vector)
    }

    class ValidatedQuantity {
        coordinates
        change(changes)
        assign(changes)
    }

    class GeographicPoint {
        latitudeDeg
        longitudeDeg
        altitude
        surfacePointECEF
        positionOn(earthModel)
        atPole
        validated(coordinates)
    }

    class LocalVector {
        magnitude
        azimuthDeg
        elevationDeg
        components
        validated(coordinates)
        setComponents(local)
    }

    class Trajectory {
        points
        revision
        addPoint(position)
        clear()
    }

    SceneNode <|-- Earth
    SceneNode <|-- RotationAxis
    SceneNode <|-- Particle
    SceneNode <|-- VectorQuantity
    SceneNode <|-- EnuFrame
    ValidatedQuantity <|-- GeographicPoint
    ValidatedQuantity <|-- LocalVector
    SceneNode <|-- Trajectory

    Simulation *-- "1" SceneNode : world
    Simulation *-- "1" RotationAxis
    Simulation *-- "1" Earth
    Simulation *-- "1" GeographicPoint : posizione predefinita
    Simulation *-- "1" NumberedList : particelle
    NumberedList *-- "0..*" Particle : elementi

    Earth --> RotationAxis : ruota attorno
    Earth --> "1" EarthModel : modello attivo

    Particle --> RotationAxis : velocità di trascinamento
    Particle *-- "3" VectorQuantity : velocità e Coriolis
    Particle *-- "2" EnuFrame : terne locali
    Particle *-- "1" GeographicPoint : posizione iniziale
    Particle *-- "2" LocalVector : velocità iniziali
    Particle *-- "2" Trajectory
    VectorQuantity --> Particle : grandezza e origine
```

## Gerarchia della scena

Relazioni padre-figlio costruite da `Simulation` con `SceneNode.addChild`.
Ogni nodo ha la posa espressa nel sistema del padre: World è il sistema
ECI, il Nodo Terra il sistema ECEF. I nodi con bordo doppio sono uno per ogni
particella: sono aggiunti e tolti con lei (`Particle.sceneNodes`).

```mermaid
flowchart TB
    world["World (SceneNode, ECI)"]
    earth["Nodo Terra (Earth, ECEF)"]
    world --> earth
    world --> axis["Nodo Asse di rotazione (RotationAxis)"]
    world --> particle[["Nodo Particella (Particle)"]]
    world --> frameAbs[["Terna locale assoluta (EnuFrame)"]]
    world --> trajAbs[["Traiettoria assoluta (Trajectory)"]]
    world --> arrowAbs[["Freccia della velocità assoluta (VectorQuantity)"]]
    earth --> frameRel[["Terna locale relativa (EnuFrame)"]]
    earth --> trajRel[["Traiettoria relativa (Trajectory)"]]
    earth --> arrowRel[["Freccia della velocità relativa (VectorQuantity)"]]
    earth --> arrowCor[["Freccia dell'accelerazione di Coriolis (VectorQuantity)"]]
```

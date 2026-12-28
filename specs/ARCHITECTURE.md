# Architectural rules to be followed during development

The project follows the MVVM paradigm.

## Layers

| Layer        | Responsibility                      | May import              |
|--------------|-------------------------------------|-------------------------|
| view/panel   | DOM of the user command panel       | geometry, view/palette  |
| view/scene   | Cesium drawing and mouse input      | geometry, view/palette  |
| view/palette | Colors shared by the views          | no other layer          |
| viewmodel    | Presentation state and commands     | model, persistence,     |
|              |                                     | geometry,               |
|              |                                     | services/interfaces     |
| persistence  | File format: reading and writing    | geometry                |
|              | of plain data                       |                         |
| model        | Simulated domain: dynamics, initial | geometry                |
|              | conditions, nodes and their rules   |                         |
| services     | Access to the external sources      | services/interfaces     |
| geometry     | General-purpose geometric functions | no other layer          |

- A layer may import its own files. Any other import not listed is
  forbidden.
- view/panel and view/scene must not import each other.
- The views may import types from viewmodel, only with "import type": it
  disappears from the executed code and creates no dependency.
- main.ts creates and connects the objects of all the layers. It is the
  only place that knows all the concrete classes.

## Data flow
- Commands go from the View to the ViewModel to the Model.
- State goes from the Model to the ViewModel to the View.
- The clock service is the only source of the simulated time
  (**Tempo simulato**).
- The ViewModel advances the Model at each tick of the clock. Drawing
  never advances it.
- Reading a property must not change the state.
- There are two implementations of the clock service: the user clock
  (**Orologio utente**, based on the Cesium clock) and the test clock
  (**Orologio di test**, manual steps, without Cesium). main.ts chooses one from the page address; the ViewModel does
  not know which one it uses.
- The ViewModel offers the advance command (**Comando di avanzamento**)
  only if the clock supports it.
  The View asks the ViewModel whether to show it.

## Binding
- Views receive the ViewModel in the constructor and use only its public
  properties, commands and events.
- The ViewModel notifies its changes with events and never calls a View.
- Only the ViewModel emits its own events.

## Views
- Views contain presentation logic only: they draw the state of the
  ViewModel and forward the user actions to it.
- Views keep only transient state (e.g. the mouse position).
- Views must not decide whether an action is allowed: they ask the
  ViewModel.
- Views must not define validity limits: they read them from the ViewModel,
  which takes them from the Model.

## ViewModels
- ViewModels must not depend on concrete UI components.
- The state is read-only from outside and changes only through commands.
- The state exposed to the Views is immutable: frozen objects or copies,
  never Model objects.
- The presentation state belongs to the ViewModel: selection, visibility,
  cameras, handles (mode and dragging), drawing scales and the
  dimensions on which other elements depend (e.g. the radius of the sphere
  of a particle, **Sfera**). The shapes and sizes used by a single View stay in it.
- Presentation elements with a pose (cameras, handles) may derive from
  SceneNode or take the pose of a node, but belong to the ViewModel.
- Each ViewModel has one responsibility. The main one composes the others.
- External sources are used only through the service interfaces.
- Expected errors become messages for the user. Unexpected errors must not
  be hidden: only the expected error types are caught.
- An external source that is not available and has a default value (e.g.
  the geolocation) is not an error: the service only logs it.

## Model
- The Model contains only the simulated domain: physics, initial
  conditions, reference frames and the quantities computed from them.
- The Model must not depend on the presentation layer.
- The Model must work without a browser.
- Every type of domain element in the scene has a corresponding class in
  the Model, which derives from SceneNode.
- The Model validates its own data, whatever their origin, and is the only
  place that defines their limits.

## Persistence
- Persistence reads and writes plain data, never Model objects. The
  ViewModel converts them and provides the limits of the values.

## Cesium
- The mathematical classes (e.g. Cartesian3, Matrix3) are allowed in every
  layer.
- The classes that draw or handle input (e.g. Viewer, Scene, Entity) are
  allowed only in view/scene and main.ts.
- The class Color is also allowed in the whole view.
- The Cesium clock is allowed only in services and main.ts.

## Verification
- ESLint checks the imports between layers and the use of Cesium. Dynamic
  imports are forbidden, because they would escape this check.
- ESLint forbids every global name of the browser outside the views, the
  services and main.ts.
- TypeScript checks the types of src, of the tests, of the scripts and of
  the configurations (npm run typecheck). The build, Vitest and Playwright 
  remove the types without checking them.
- test: unit tests of every layer except the views, without a browser. The
  services are tested with fake browser objects.
- e2e: tests of the views in the browser.
- The test clock is tested without a browser, like the other services.

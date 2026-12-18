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
| model        | Dynamics, initial conditions, scene | geometry                |
|              | nodes and their rules               |                         |
| services     | Access to the external sources      | services/interfaces     |
| geometry     | General-purpose geometric functions | no other layer          |

- A layer may import its own files. Any other import not listed is
  forbidden.
- view/panel and view/scene must not import each other.
- main.js creates and connects the objects of all the layers. It is the
  only place that knows all the concrete classes.

## Data flow
- Commands go from the View to the ViewModel to the Model.
- State goes from the Model to the ViewModel to the View.
- The clock service is the only source of the simulated time.
- The ViewModel advances the Model at each tick of the clock. Drawing
  never advances it.
- Reading a property must not change the state.

## Views
- Views contain presentation logic only: they draw the state of the
  ViewModel and forward the user actions to it.
- Views keep only transient state (e.g. the mouse position).
- Views must not decide whether an action is allowed: they ask the
  ViewModel.

## ViewModels
- ViewModels must not depend on concrete UI components.
- The state is read-only from outside and changes only through commands.
- Model objects must not be exposed to the Views: they receive copies.
- Each ViewModel has one responsibility. The main one composes the others.
- External sources are used only through the service interfaces.
- Expected errors become messages for the user. Unexpected errors must not
  be hidden: only the expected error types are caught.
- An external source that is not available and has a default value (e.g.
  the geolocation) is not an error: the service only logs it.

## Model
- The Model must not depend on the presentation layer.
- The Model must work without a browser.
- Every type of element in the scene has a corresponding class in the
  Model, which derives from SceneNode.
- The Model validates its own data, whatever their origin.

## Cesium
- The mathematical classes (e.g. Cartesian3, Matrix3) are allowed in every
  layer.
- The classes that draw or handle input (e.g. Viewer, Scene, Entity) are
  allowed only in view/scene and main.js.
- The class Color is also allowed in the whole view.
- The Cesium clock is allowed only in services and main.js.

## Verification
- ESLint checks the imports between layers and the use of Cesium. Dynamic
  imports are forbidden, because they would escape this check.
- ESLint forbids every global name of the browser outside the views, the
  services and main.js.
- test: unit tests of every layer except the views, without a browser. The
  services are tested with fake browser objects.
- e2e: tests of the views in the browser.

## Rules not yet applied
The code does not yet follow these rules. Remove each item from the list
when the code complies with it.
- None at present.

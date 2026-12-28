# CLAUDE.md

## General rules
- Avoid code duplication and refactor code after each modification requested.
- Code must be clear and human readable.
- Always comment functions and important parts of the code.
- Maintain the existing operation, except for those parts for which a modification is required.

## Architecture of the project
- For the architecture refer to the file specs/ARCHITECTURE.md.
- The specs/GLOBAL.md file contains all the theoretical concepts that can be referenced from anywhere else in the project specifications.
- The specs/GLOBAL.md file must not contain any reference to non-global definitions (definitions made outside the file itself).

## Model diagram
- specs/MODEL.md contains the class diagram of the model and the scene hierarchy. When the model changes (classes, inheritance, relations, scene hierarchy), update specs/MODEL.md in the same change.

## Glossary
- For the terms used in the project and in our conversations refer to the files listed below and to specs/GLOBAL.md.
- For the scene (node hierarchy, drawn elements, Cesium elements not shown) refer to the file specs/SCENE.md.
- For the simulation (simulated time and clocks, simulation state, set of particles, initial conditions, reset, sliding and detachment, flight precision) refer to the file specs/SIMULATION.md.
- For the user panel (simulation commands, advance command, error message, controls and their scene handles, particle file data, model and camera choice, status, legend) refer to the file specs/USER_PANEL.md.
- For the cameras (definitions, initial framing, mouse commands) refer to the file specs/CAMERA.md.
- For the generic list control (creation, removal and selection of the elements of a given set, from the panel and from the scene, and their file format) refer to the file specs/LIST_CONTROL.md.
- For what is common to the generic controls with a scene handle refer to the file specs/HANDLE_CONTROL.md.
- For the generic cartesian control (latitude, longitude and altitude of a given point with respect to the Earth) refer to the file specs/CARTESIAN_CONTROL.md.
- For the generic spherical control (magnitude, azimuth and elevation of a given vector in a given local frame) refer to the file specs/SPHERICAL_CONTROL.md.

## Code style
- Formatting is set by `.editorconfig` (4 spaces, LF, UTF-8, final newline).
- Language: comments, UI text, error messages and test names in Italian; identifiers in English.

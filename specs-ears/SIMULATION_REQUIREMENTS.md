# Simulation requirements

Requirements on time, state, particles, initial conditions and motion, written
with the rules of EARS.md, which lists their sources. The terms in bold are
defined in SIMULATION_GLOSSARY.md or in COMMON_GLOSSARY.md.

## Clocks

- **SIM-001** (event) — WHEN the app is opened with "?clock=test" at the end of
  the address, the system SHALL use the **Test clock**.
- **SIM-002** (event) — WHEN the app is opened without "?clock=test" at the end
  of the address, the system SHALL use the **User clock**.
- **SIM-003** (complex) — WHERE the **User clock** is in use, WHILE the
  simulation is running, the system SHALL advance the **Simulated time** 600
  times faster than real time.
- **SIM-004** (optional) — WHERE the **Test clock** is in use, the system SHALL
  advance the **Simulated time** only with the **Advance command**.
- **SIM-005** (complex) — WHERE the **Test clock** is in use, WHEN the
  **Advance command** is executed, the system SHALL advance the
  **Simulated time** in steps of 10 s (**Test step**).
- **SIM-006** (complex) — WHERE the **Test clock** is in use, WHEN an advance
  that is not a multiple of 10 s is executed, the system SHALL cover the
  remainder with the last step.
- **SIM-007** (complex) — WHERE the **Test clock** is in use, WHEN a step ends,
  the system SHALL:
  - record the position reached in the **Trajectory**, with the minimum
    distance given in its definition;
  - show the state reached in the scene and in the **Status box**.
- **SIM-008** (state) — WHILE the **Simulated time** is 0, the system SHALL make
  **ECEF** coincide with **ECI**.

## Automatic pause

- **SIM-010** (complex) — WHERE the **User clock** is in use, WHILE the
  simulation is running, WHEN the page stops being visible, the system SHALL
  pause the simulation.
- **SIM-011** (complex) — WHERE the **User clock** is in use, WHILE the
  simulation is running, IF an **Interruption** occurs, THEN the system SHALL
  pause the simulation at the **Simulated time** reached before the
  **Interruption**.
- **SIM-012** (complex) — WHILE the simulation is paused because of SIM-010,
  WHEN the page becomes visible again, the system SHALL leave it paused,
  without recovering the elapsed time.
- **SIM-013** (complex) — WHILE the simulation is paused because of SIM-011,
  WHEN the update of the scene resumes, the system SHALL leave it paused,
  without recovering the elapsed time.
- **SIM-014** (complex) — WHILE the simulation is paused because of SIM-010 or
  SIM-011, WHEN the **Play and pause button** is pressed, the system SHALL
  resume it from the **Simulated time** reached.

## Particles

- **SIM-020** (event) — WHEN the app starts, the system SHALL present the
  simulation stopped and the **Set of particles** empty.
- **SIM-021** (state) — WHILE the simulation is stopped, the system SHALL allow
  the **Set of particles** to be modified with the **Particle control**.
- **SIM-022** (ubiquitous) — The system SHALL use the same **Earth** and the
  same **Simulated time** for all the particles.
- **SIM-023** (ubiquitous) — The system SHALL compute the motion of each
  **Particle** without interactions with the others: the particles can pass
  through each other and overlap.
- **SIM-024** (ubiquitous) — The system SHALL refer the position and velocity
  controls, the **Visibility checkboxes** and the **Status box** to the
  **Selected particle**.
- **SIM-025** (ubiquitous) — The system SHALL allow the **Selected particle** to
  be changed in every **Simulation state**.

## Initial conditions and Reset

- **SIM-030** (state) — WHILE the simulation is stopped, the system SHALL allow
  all the **Initial conditions** to be modified, except as stated in SIM-052.
- **SIM-031** (state) — WHILE the simulation is paused, the system SHALL allow
  only the **Earth** model, among the **Initial conditions**, to be modified.
- **SIM-032** (state) — WHILE the simulation is running, the system SHALL
  prevent the **Initial conditions** from being modified.
- **SIM-033** (event) — WHEN one of the **Initial conditions** is modified, the
  system SHALL perform the **Reset** immediately.
- **SIM-034** (event) — WHEN the **Stop button** is pressed, the system SHALL
  perform the **Reset**.
- **SIM-035** (event) — WHEN the **Reset** is performed, the system SHALL:
  - return the simulation to t = 0, stopped, with the current
    **Initial conditions**;
  - restart every **Trajectory**;
  - keep all the particles;
  - leave the cameras where they are.

### Initial velocity

- **SIM-040** (ubiquitous) — The system SHALL allow the **Initial velocity** to
  be assigned as **Absolute velocity** or as **Relative velocity**, each with
  magnitude [km/h], **Azimuth** [°] and **Elevation** [°] referred to the
  **Local frame** at the **Initial position**.
- **SIM-041** (complex) — WHILE the last modified **Initial velocity** is the
  **Absolute velocity**, WHEN another of the **Initial conditions** changes, the
  system SHALL leave the magnitude, **Azimuth** and **Elevation** of the
  **Absolute velocity** unchanged and recompute the **Relative velocity**.
- **SIM-042** (complex) — WHILE the last modified **Initial velocity** is the
  **Relative velocity**, WHEN another of the **Initial conditions** changes, the
  system SHALL leave the magnitude, **Azimuth** and **Elevation** of the
  **Relative velocity** unchanged and recompute the **Absolute velocity**.
- **SIM-043** (complex) — WHILE neither of the two velocities has been modified,
  WHEN another of the **Initial conditions** changes, the system SHALL leave the
  magnitude, **Azimuth** and **Elevation** of the **Relative velocity**
  unchanged and recompute the **Absolute velocity**.

### Initial position

- **SIM-050** (ubiquitous) — The system SHALL allow the **Initial position** to
  be assigned with **Latitude**, **Longitude** and **Altitude**.
- **SIM-051** (ubiquitous) — The system SHALL prevent the **Altitude** of the
  **Initial position** from being negative.
- **SIM-052** (state) — WHILE the **Latitude** of the **Initial position** is
  ±90°, the system SHALL prevent the user from modifying its **Longitude**.
- **SIM-053** (ubiquitous) — The system SHALL leave the **Initial position** not
  drawn in the scene.
- **SIM-054** (event) — WHEN the app starts, the system SHALL request the
  **PC position** from the browser.
- **SIM-055** (state) — WHILE the **PC position** is not available, the system
  SHALL use **Latitude** 45°, **Longitude** 7.1° and **Altitude** 0 as the
  **Default position**.
- **SIM-056** (event) — WHEN the **PC position** arrives, the system SHALL use
  its **Latitude** and **Longitude**, with **Altitude** 0, as the
  **Default position**.
- **SIM-057** (complex) — WHILE the **Set of particles** is empty, WHEN a
  **Particle** is added, the system SHALL place it in the **Default position**.
- **SIM-058** (complex) — WHILE the simulation is stopped and a
  **Pending particle** exists, WHEN the **PC position** arrives, the system
  SHALL move the **Pending particle** to the new **Default position**.
- **SIM-059** (complex) — WHILE the simulation is not stopped or no
  **Pending particle** exists, WHEN the **PC position** arrives, the system
  SHALL leave the **Initial position** of every **Particle** unchanged.

## Motion

- **SIM-060** (state) — WHILE a **Particle** is not in **Sliding**, the system
  SHALL compute its motion with the gravity of the **Earth** alone and with the
  bounces on the **Earth surface**.
- **SIM-061** (state) — WHILE the **Altitude** of a **Particle** is 0 and its
  **Absolute velocity** neither has a component along the **Local normal** nor
  exceeds the **Detachment threshold**, the system SHALL compute its motion as
  **Sliding**.
- **SIM-062** (state) — WHILE a **Particle** is in **Sliding**, the system
  SHALL:
  - keep it on the **Earth surface**, without bounces and with horizontal
    velocity;
  - apply, of the gravity, only the component tangent to the
    **Earth surface**, without friction.
- **SIM-063** (state) — WHILE the **Selected particle** is in **Sliding**, the
  system SHALL show **Altitude** 0.0 km in the **Status box**.
- **SIM-064** (state) — WHILE a **Particle** is in **Sliding**, the system SHALL
  evaluate the **Detachment threshold** at every instant, at the current point
  and in the current direction of motion.
- **SIM-065** (complex) — WHILE a **Particle** is in **Sliding**, WHEN its
  **Absolute velocity** exceeds the **Detachment threshold**, the system SHALL
  end the **Sliding** (**Detachment**).
- **SIM-066** (ubiquitous) — The system SHALL respect the
  **Detachment threshold** with a tolerance of ±2 km/h.
- **SIM-067** (complex) — WHILE a **Particle** is not in **Sliding**, WHEN it
  hits the **Earth surface**, the system SHALL compute the bounce as an elastic
  and frictionless impact along the **Local normal**.

## Precision

These requirements hold with both clocks, in flights, in bounces however small
and frequent, during **Sliding** and after **Detachment**. The deviations are
measured from the **Expected motion**.

- **SIM-070** (state) — WHILE the **Simulated time** does not exceed 2700 s, the
  system SHALL compute the position with a maximum deviation of:
  - ±0.02° in **Latitude**;
  - ±0.02° in **Longitude** multiplied by the cosine of the **Latitude**;
  - ±0.2 km in **Altitude**.
- **SIM-071** (state) — WHILE the **Simulated time** does not exceed 2700 s and
  the motion is not an **Exempt bounce**, the system SHALL compute the
  magnitudes of the **Absolute velocity** and of the **Relative velocity** with
  a maximum deviation of ±2 km/h.
- **SIM-072** (state) — WHILE the **Simulated time** does not exceed 2700 s and
  the motion is an **Exempt bounce**, the system SHALL compute the magnitudes of
  the **Absolute velocity** and of the **Relative velocity** within ±2 km/h of
  those obtained with a vertical component whose magnitude is between 0 and that
  of the impact.
- **SIM-073** (state) — WHILE the **Simulated time** exceeds 2700 s, the system
  SHALL keep equal to their values at t = 0, per unit of mass and in **ECI**:
  - the mechanical energy, with a maximum deviation of 1600 J/kg;
  - the component of the angular momentum along the **Polar axis**, with a
    maximum deviation of 3·10⁷ m²/s.

  Verification: only with the automatic tests, because the app does not show
  these quantities.
- **SIM-074** (ubiquitous) — The system SHALL keep the **Altitude** of every
  **Particle** non-negative.

  Verification: in the **Status box**.

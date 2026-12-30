# Simulation glossary

Definitions, formulas and tables used in SIMULATION_REQUIREMENTS.md. There are
no requirements here: what the app has to do is written only in the other file.
The Italian term of `specs/` is in parentheses, or the one used in the first
Italian version if `specs/` has none. The terms in bold not defined here are in
COMMON_GLOSSARY.md.

## Time and state

- **Simulated time** (Tempo simulato): seconds elapsed since t = 0 in the
  simulation.
- **User clock** (Orologio utente): default clock of the **Simulated time**,
  tied to real time.
- **Test clock** (Orologio di test): clock of the **Simulated time** for the
  certification, which advances on command.
- **Test step** (Scatto di test): interval of 10 s of **Simulated time**.
- **Simulation state** (Stato della simulazione): one of the following. "Not
  running" means stopped or paused.

  | State | Italian | Meaning |
  |---|---|---|
  | Stopped | Ferma | At t = 0, after the app starts or after a **Reset** |
  | Running | In corso | The **Simulated time** advances by itself |
  | Paused | In pausa | At t > 0, with the **Simulated time** still |

- **Hidden page** (Pagina non visibile): hidden tab or minimised window.
- **Interruption** (Interruzione): halt in the update of the scene longer than
  5 s of real time, even with the page visible. The typical cause is the sleep
  of the computer.

## Particles and initial conditions

- **Set of particles** (Insieme delle particelle): every **Particle** present in
  the simulation.
- **Selected particle** (Particella selezionata): **Particle** of the
  **Set of particles** to which the controls refer.
- **Initial conditions** (Condizioni iniziali): **Earth** model
  (**Spherical Earth** or **Ellipsoidal Earth**), **Set of particles** and, for
  each **Particle**, **Initial position** and **Initial velocity**.
- **Reset** (Reset): return to t = 0 with the current **Initial conditions**.
- **Initial velocity** (Velocità iniziale): velocity of the **Particle** at
  t = 0.
- **Initial position** (Posizione iniziale): position of the **Particle** at
  t = 0. The **Altitude** is relative to the **Earth surface**.
- **PC position** (Posizione del PC): **Latitude** and **Longitude** of the PC,
  provided by the browser. It may never arrive (permission denied or not
  available).
- **Default position** (Posizione predefinita): **Initial position** of the
  **Particle** added when the **Set of particles** is empty.
- **Pending particle** (Particella in attesa): **Particle** that is the only one
  in the **Set of particles**, does not come from a file and is still in the
  **Default position**.

## Motion

- **Sliding** (Scivolamento): frictionless motion of a **Particle** resting on
  the **Earth surface**. It occurs for example at t = 0 with **Altitude** 0 and
  **Elevation** 0°.
- **Detachment** (Distacco): end of the **Sliding**. From that moment the
  **Particle** moves in space and can bounce.
- **Detachment threshold** (Soglia del distacco): **Absolute velocity** beyond
  which gravity is not enough to make the **Particle** follow the curvature of
  the **Earth surface** in the direction of motion:

  ```
  v = √(g_n · ρ)
  ```

  where g_n is the component of the gravity of the **Earth** along the
  **Local normal**, directed inwards, and ρ is the radius of curvature of the
  **Earth surface** in the direction of motion.
  - With the **Spherical Earth** it is 28475 km/h (7.910 km/s) everywhere, the
    velocity of the grazing circular orbit.
  - With the **Ellipsoidal Earth** it depends on the **Latitude** φ and on the
    **Azimuth** Az of the **Absolute velocity** in the **Local frame**:

    ```
    1/ρ = cos²Az / M + sin²Az / N
    M = a·(1 − e²) / (1 − e²·sin²φ)^(3/2)
    N = a / (1 − e²·sin²φ)^(1/2)
    ```

    where a and e² are the constants of the **WGS84 ellipsoid**. It ranges from
    28387 km/h (equator, towards North or South) to 28556 km/h (poles). Some
    values, in km/h:

    | Latitude | East or West | North or South |
    |---------:|-------------:|---------------:|
    | 0°       | 28482.5      | 28387.0        |
    | 30°      | 28500.9      | 28429.1        |
    | 45°      | 28519.3      | 28471.4        |
    | 60°      | 28537.9      | 28513.8        |
    | 90°      | 28556.4      | 28556.4        |

    Here gravity also has a component tangent to the **Earth surface**, directed
    towards the nearest pole: during the **Sliding** the velocity and the
    threshold change, so the **Detachment** can also occur after the start of
    the **Sliding**.

## Precision

- **Expected motion** (Moto previsto): motion due to the gravity of the
  **Earth** alone, with the bounces; during the **Sliding**, the one described
  by SIM-062.
- **Exempt bounce** (Rimbalzo in deroga): bounce that falls in one of these
  cases:
  - it is less than 10 m high;
  - it has any height and, with the **Advance command**, a sequence of different
    durations is repeated. In this case the exemption holds from the second
    execution of the sequence until the **Reset**.
- **Duration of the position and velocity limits** (Durata dei limiti di
  posizione e velocità): 2700 s, about half a grazing orbit. Beyond it, a
  grazing motion amplifies errors of a few metres, so no deviation is set for
  position and velocity.

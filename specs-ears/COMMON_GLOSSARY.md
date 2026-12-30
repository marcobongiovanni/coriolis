# Common glossary

General definitions, which every other file can use. The entries of the first
sections refer only to one another. The Italian term is in parentheses.
**ECI**, **ECEF** and **Azimuth** have the same name in both languages.

## Data type

- **Geographic point** (Punto geografico): point in space defined by a triple of
  values of **Latitude**, **Longitude** and **Altitude**.

## Local quantities

- **Local normal** (Normale locale): vector of unit magnitude, referred to a
  given point, perpendicular to the **Earth surface** and directed towards the
  outside of the surface, along the line that passes through the point. The
  normal is radial for the **Spherical Earth** and geodetic for the
  **Ellipsoidal Earth**. It corresponds to the Z axis of the **Local frame**.

- **Local frame** (Terna locale): East-North-Up frame, that is a right-handed
  Cartesian frame with origin in an arbitrary **Geographic point**, defined with
  respect to the **Earth surface** and to the **Polar axis**. The X, Y and Z
  axes are directed respectively towards East (where the value of the
  **Longitude** increases), towards North (where the value of the **Latitude**
  increases) and along the **Local normal** at the point. The X axis is
  perpendicular to the **Polar axis** and to the **Local normal**. At the poles,
  where this condition is not enough to define it, the X axis is perpendicular
  to the **Meridian** corresponding to the **Longitude** assigned to the point,
  towards East: with **Longitude** = 0° it corresponds to the Y axis of
  **ECEF**.

- **Altitude** (Quota): signed distance of a point from the **Earth surface**,
  along the **Local normal**. It is positive on the outer side of the
  **Earth surface**, negative on the inner side.

- **Azimuth** (Azimuth): angle measured clockwise between the Y axis (North) of
  the **Local frame** and the projection on the XY plane (East-North) of an
  arbitrary vector with origin at the centre of the **Local frame**. Its values
  are in the set [0°, 360°). If the vector is vertical or null, the azimuth is
  not defined and the previous value is kept.

- **Elevation** (Elevazione): angle between an arbitrary vector with origin at
  the centre of the **Local frame** and the XY plane (East-North) of the
  **Local frame** itself. Its value is in the set [-90°, +90°]. It is positive
  if the vector points towards the half-space with positive values of the Z
  axis, negative otherwise. If the vector is null, the elevation is not defined
  and the previous value is kept. It is an angle, not a height.

## Reference elements

- **Centre of the Earth** (Centro della Terra): centre of mass of the **Earth**.
  It is the common origin of the two reference systems **ECI** and **ECEF**.

- **Polar axis** (Asse polare): **Rotation axis** oriented as the Z axis of the
  WGS84 standard, that is towards the geographic north pole. The
  **Earth angular velocity** has this direction.

- **North pole** (Polo nord): point where the **Polar axis** leaves the
  **Earth surface**. It has **Latitude** = +90° and **Altitude** = 0.

- **South pole** (Polo sud): point where the **Polar axis** enters the
  **Earth surface**. It has **Latitude** = -90° and **Altitude** = 0.

- **Equatorial plane** (Piano equatoriale): plane perpendicular to the
  **Polar axis** that passes through the **Centre of the Earth**.

- **Meridian** (Meridiano): half-plane bounded by the **Polar axis** and passing
  through a given point. It is not defined for the points on the **Polar axis**.

- **Prime meridian** (Meridiano zero): Greenwich **Meridian**. It corresponds to
  the half-plane XZ with positive X of the **ECEF** reference system.

- **Latitude** (Latitudine): angle between the **Equatorial plane** and the
  perpendicular to the **WGS84 ellipsoid** at the point where this is crossed by
  the line on which the **Local normal** of a given point lies. Of the two
  crossing points, the one closest to the given point is considered. It is
  therefore always the WGS84 geodetic latitude, both for the
  **Ellipsoidal Earth**, where the perpendicular coincides with the
  **Local normal**, and for the **Spherical Earth**, where the two directions
  are in general different. Its values are in the set [-90°, +90°]. It is
  positive on the side of the **North pole**, negative on the side of the
  **South pole**.

- **Longitude** (Longitudine): angle around the **Polar axis** between the
  **Prime meridian** and the **Meridian** of a given point. It increases
  anticlockwise when looking from the **North pole** towards the
  **Centre of the Earth**. Its values are in the set [0°, 360°). At the poles,
  where the **Meridian** is not defined, its value is arbitrary.

## Reference systems

- **ECI** (ECI): inertial reference system, fixed in space, with origin in the
  **Centre of the Earth** and Z axis along the **Polar axis**. All the dynamics
  is computed in this system.

- **ECEF** (ECEF): reference system fixed to the **Earth**, with origin in the
  **Centre of the Earth**, Z axis along the **Polar axis** and X axis in the
  intersection between the **Equatorial plane** and the **Prime meridian**. It
  rotates with respect to **ECI** with the **Earth angular velocity**.

## Earth

- **Earth surface** (Superficie terrestre): ideal geometric surface, closed and
  smooth (without relief), that bounds the **Earth**. It is centred in the
  **Centre of the Earth** and symmetric with respect to the **Rotation axis**.
  It is a sphere for the **Spherical Earth** and an ellipsoid flattened at the
  poles for the **Ellipsoidal Earth**. It is the reference for the
  **Local normal** and for the **Altitude**, which is 0 on it.

- **WGS84 ellipsoid** (Ellissoide WGS84): ellipsoid of revolution of the WGS84
  standard, centred in the **Centre of the Earth**, with axis of symmetry along
  the **Rotation axis** and flattened at the poles. It is the reference for the
  **Latitude**. The constants of the WGS84 standard are:
  - a = `EQUATORIAL_RADIUS` = 6378137 m, semi-major axis (equatorial radius);
  - f = 1/298.257223563, flattening;
  - e² = f·(2 − f), square of the eccentricity.

- **Earth** (Terra): physical body represented by a gravity field and by an
  **Earth surface** on which a **Particle** can bounce, with an elastic and
  frictionless impact, along the **Local normal**. There are two models of it:
  **Spherical Earth** and **Ellipsoidal Earth**.

- **Spherical Earth** (Terra sferica): **Earth** model with an **Earth surface**
  of spherical shape, with mean radius `EARTH_RADIUS` = 6371008.8 m, and with
  **Point-mass gravity**.

- **Ellipsoidal Earth** (Terra ellissoidale): **Earth** model whose
  **Earth surface** is the **WGS84 ellipsoid**, with
  **Gravity with the J2 and J4 terms**.

- **Point-mass gravity** (Gravità di massa puntiforme): gravitational
  acceleration that the **Earth** would have if all its mass were in the
  **Centre of the Earth**. At the point of position *r* = (x, y, z) with respect
  to the **Centre of the Earth**, with r = |*r*|, the potential U₀ and the
  acceleration *a₀* are:

  ```
  U₀ = -GM / r
  a₀ = -GM · (x, y, z) / r³
  ```

  where `GM` = 3.986004418·10¹⁴ m³/s² is the product of the universal
  gravitational constant and the mass of the **Earth**.

- **Gravity with the J2 and J4 terms** (Gravità con i termini J2 e J4):
  **Point-mass gravity** corrected for the flattening of the **Earth** at the
  poles. The potential U is:

  ```
  U = U₀ · [1 - J2·q·P₂(s) - J4·q²·P₄(s)]

  s = z / r
  q = (Rₑ / r)²
  P₂(s) = (3s² - 1) / 2
  P₄(s) = (35s⁴ - 30s² + 3) / 8
  ```

  where s is the sine of the angle between *r* and the **Equatorial plane**
  (geocentric latitude, in general different from the **Latitude**) and P₂ and
  P₄ are the Legendre polynomials of degree 2 and 4. The acceleration *a* = -∇U
  has components:

  ```
  a_x = a₀_x · [1 + 3/2·J2·q·(1 - 5s²) - 5/8·J4·q²·(3 - 42s² + 63s⁴)]
  a_y = a₀_y · [1 + 3/2·J2·q·(1 - 5s²) - 5/8·J4·q²·(3 - 42s² + 63s⁴)]
  a_z = a₀_z · [1 + 3/2·J2·q·(3 - 5s²) - 5/8·J4·q²·(15 - 70s² + 63s⁴)]
  ```

  The constants are:
  - `J2` = 1.08262668·10⁻³, zonal coefficient of degree 2;
  - `J4` = -2.37091222·10⁻⁶, zonal coefficient of degree 4;
  - Rₑ = a, equatorial radius of the **WGS84 ellipsoid**.

- **Rotation axis** (Asse di rotazione): line passing through the
  **Centre of the Earth** around which the **Earth** rotates. It corresponds to
  the Z axis common to **ECI** and **ECEF**.

- **Earth angular velocity** (Velocità angolare terrestre): vector *ω* of the
  rotation of the **Earth** with respect to **ECI**. It is constant, with
  magnitude `OMEGA` = 7.292115·10⁻⁵ rad/s and the direction of the
  **Polar axis**.

## Particle

- **Particle** (Particella): simulated physical object, that is a point mass
  subject to the gravity of the **Earth** and able to bounce on the
  **Earth surface** (see **Earth**). The term always denotes the physical object
  (a point in space) and never its representation. Position, velocity,
  **Altitude** and impacts refer to this point. When the **Altitude** = 0, the
  **Particle** is on the **Earth surface**.

## Dynamics

- **Absolute velocity** (Velocità assoluta): velocity of the **Particle** with
  respect to the **ECI** reference system.

- **Drag velocity** (Velocità di trascinamento): velocity *ω × r* that the
  **Particle** would have if it were fixed to the **Earth**, where *ω* is the
  **Earth angular velocity** and *r* is the vector from the
  **Centre of the Earth** to the **Particle**. Its magnitude is proportional to
  the distance from the **Rotation axis**.

- **Relative velocity** (Velocità relativa): velocity of the **Particle** with
  respect to the **ECEF** reference system. It is equal to the
  **Absolute velocity** minus the **Drag velocity**.

- **Coriolis acceleration** (Accelerazione di Coriolis): apparent acceleration
  of the **Particle** in the **ECEF** reference system, computed as *-2 ω × v*,
  where *ω* is the **Earth angular velocity** and *v* is the
  **Relative velocity**.

## Terms of areas not converted yet

These entries will move to the glossary of their area.

- **Trajectory** (Traiettoria): see `specs/SCENE.md`.
- **Play and pause button** (Pulsante di avvio e pausa): see
  `specs/USER_PANEL.md`.
- **Stop button** (Pulsante di stop): see `specs/USER_PANEL.md`.
- **Advance command** (Comando di avanzamento): see `specs/USER_PANEL.md`.
- **Particle control** (Controllo delle particelle): see
  `specs/USER_PANEL.md`.
- **Visibility checkboxes** (Caselle di visibilità): see
  `specs/USER_PANEL.md`.
- **Status box** (Riquadro di stato): see `specs/USER_PANEL.md`.

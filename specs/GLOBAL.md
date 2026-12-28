# Descrizione

In questo file sono riportate tutte le definizioni teoriche che hanno un
ambito di validità (scope) generale. Tutti i file .md possono referenziarle
indipendentemente dal loro livello di annidamento.
Le definizioni in questo file sono la base teorica dell'applicazione e
fanno riferimento solo l'una all'altra. Questo file non può e non deve
contenere riferimenti a definizioni di altri file e rimandi al codice, fatto
salvo per definizioni di costanti.

# Tipo di dato

- **Punto geografico**: punto definito nello spazio attraverso una terna di
  valori di **Latitudine**, **Longitudine** e **Quota**.

# Grandezze locali

- **Normale locale**: vettore di modulo unitario, riferito a un punto dato,
  perpendicolare alla **Superficie terrestre** e diretto verso l'esterno
  della superficie, lungo la retta che passa per il punto. La normale è
  radiale per la **Terra sferica**, invece è geodetica per la
  **Terra ellissoidale**. Corrisponde all'asse Z della **Terna locale**.

- **Terna locale** (East-North-Up): terna cartesiana destrorsa con
  origine in un **Punto geografico** arbitrario e definita rispetto alla
  **Superficie terrestre** ed all'**Asse polare**. Gli assi X, Y e Z sono
  diretti rispettivamente verso Est (dove cresce il valore della
  **Longitudine**), verso Nord (dove cresce il valore della
  **Latitudine**) e lungo la **Normale locale** nel punto. L'asse X è
  perpendicolare all'**Asse polare** ed alla **Normale locale**. Ai poli,
  dove questa condizione non basta a definirlo, l'asse X è perpendicolare
  al **Meridiano** corrispondente alla **Longitudine** assegnata al punto,
  verso Est: con **Longitudine** = 0° corrisponde all'asse Y di **ECEF**.

- **Quota**: distanza con segno di un punto dalla **Superficie terrestre**,
  lungo la **Normale locale**. E' positiva dalla parte esterna della
  **Superficie terrestre**, negativa dalla parte interna.

- **Azimuth**: angolo misurato in senso orario tra l'asse Y (Nord) della
  **Terna locale** e la proiezione sul piano XY (Est-Nord) di un vettore
  arbitrario con origine al centro della **Terna locale**. Ha valori definiti
  nell'insieme [0°, 360°). Se il vettore è verticale o nullo, l'azimuth non
  è definito e si mantiene il valore precedente.

- **Elevazione**: angolo tra un vettore arbitrario con origine al centro della
  **Terna locale** ed il piano XY (Est-Nord) della **Terna locale** stessa.
  Ha valore definito nell'insieme [-90°, +90°]. E' positiva se il vettore punta
  verso la parte di semispazio con valori positivi dell'asse Z, negativa
  altrimenti. Se il vettore è nullo, l'elevazione non è definita e si mantiene
  il valore precedente.

# Definizioni globali

- **Centro della Terra**: centro di massa della **Terra**. E' l'origine
  comune dei due sistemi di riferimento **ECI** ed **ECEF**.

- **Asse polare**: **Asse di rotazione** orientato come l'asse Z dello
  standard WGS84, cioè verso il polo nord geografico. La
  **Velocità angolare terrestre** ha questo verso.

- **Polo nord**: punto in cui l'**Asse polare** esce dalla
  **Superficie terrestre**. Ha **Latitudine** = +90° e **Quota** = 0.

- **Polo sud**: punto in cui l'**Asse polare** entra nella
  **Superficie terrestre**. Ha **Latitudine** = -90° e **Quota** = 0.

- **Piano equatoriale**: piano perpendicolare all'**Asse polare** che
  passa per il **Centro della Terra**.

- **Meridiano**: semipiano delimitato dall'**Asse polare** e passante per
  un punto dato. Per i punti sull'**Asse polare** non è definito.

- **Meridiano zero**: **Meridiano** di Greenwich. Corrisponde al semipiano
  XZ con X positivo del sistema di riferimento **ECEF**.

- **Latitudine**: angolo tra il **Piano equatoriale** e la perpendicolare
  all'**Ellissoide WGS84** nel punto in cui questo è attraversato dalla
  retta su cui giace la **Normale locale** di un punto dato. Dei due punti
  di attraversamento si considera il più vicino al punto dato. E' quindi
  sempre la latitudine geodetica WGS84, sia per la **Terra ellissoidale**,
  dove la perpendicolare coincide con la **Normale locale**, sia per la
  **Terra sferica**, dove invece le due direzioni sono in genere diverse.
  Ha valori definiti nell'insieme [-90°, +90°]. E' positiva dalla parte del
  **Polo nord**, negativa dalla parte del **Polo sud**.

- **Longitudine**: angolo attorno all'**Asse polare** tra il
  **Meridiano zero** ed il **Meridiano** di un punto dato. Cresce in senso
  antiorario guardando dal **Polo nord** verso il **Centro della Terra**.
  Ha valori definiti nell'insieme [0°, 360°). Ai poli, dove il
  **Meridiano** non è definito, il suo valore è arbitrario.

## Sistemi di riferimento

- **ECI**: sistema di riferimento inerziale, fermo nello spazio, con
  origine nel **Centro della Terra** e asse Z lungo l'**Asse polare**.
  Tutta la dinamica è calcolata in questo sistema.

- **ECEF**: sistema di riferimento solidale con la **Terra**, con origine
  nel **Centro della Terra**, asse Z lungo l'**Asse polare** e asse X
  nell'intersezione tra il **Piano equatoriale** ed il **Meridiano zero**.
  Ruota rispetto a **ECI** con la **Velocità angolare terrestre**.

## Terra

- **Superficie terrestre**: superficie geometrica ideale, chiusa e liscia
  (senza rilievi), che delimita la **Terra**. È centrata nel
  **Centro della Terra** e simmetrica rispetto all'**Asse di rotazione**.
  E' una sfera per la **Terra sferica**, mentre è un ellissoide schiacciato
  ai poli per la **Terra ellissoidale**. E' il riferimento per la
  **Normale locale** e per la **Quota**, che su di essa vale 0.

- **Ellissoide WGS84**: ellissoide di rotazione dello standard WGS84,
  centrato nel **Centro della Terra**, con asse di simmetria lungo
  l'**Asse di rotazione** e schiacciato ai poli. E' il riferimento per la
  **Latitudine**. Le costanti dello standard WGS84 sono:
  - a = `EQUATORIAL_RADIUS` = 6378137 m, semiasse maggiore (raggio
    equatoriale);
  - f = 1/298.257223563, schiacciamento;
  - e² = f·(2 − f), quadrato dell'eccentricità.

- **Terra**: corpo fisico rappresentato da un campo di gravità e da una
  **Superficie terrestre** sulla quale una **Particella** può rimbalzare, con
  un urto elastico e senza attrito, lungo la **Normale locale**. Ne
  esistono due modelli: **Terra sferica** e **Terra ellissoidale**.

- **Terra sferica**: modello di **Terra** con **Superficie terrestre** di
  forma sferica di raggio medio `EARTH_RADIUS` = 6371008.8 m e
  **Gravità di massa puntiforme**.

- **Terra ellissoidale**: modello di **Terra** la cui
  **Superficie terrestre** è l'**Ellissoide WGS84**, con
  **Gravità con i termini J2 e J4**.

- **Gravità di massa puntiforme**: accelerazione di gravità che la **Terra**
  avrebbe se tutta la sua massa fosse nel **Centro della Terra**. Nel punto
  di posizione *r* = (x, y, z) rispetto al **Centro della Terra**, con
  r = |*r*|, il potenziale U₀ e l'accelerazione *a₀* sono:

  ```
  U₀ = -GM / r
  a₀ = -GM · (x, y, z) / r³
  ```

  dove `GM` = 3.986004418·10¹⁴ m³/s² è il prodotto della costante di
  gravitazione universale per la massa della **Terra**.

- **Gravità con i termini J2 e J4**: **Gravità di massa puntiforme** corretta
  per lo schiacciamento della **Terra** ai poli. Il potenziale U è:

  ```
  U = U₀ · [1 - J2·q·P₂(s) - J4·q²·P₄(s)]

  s = z / r
  q = (Rₑ / r)²
  P₂(s) = (3s² - 1) / 2
  P₄(s) = (35s⁴ - 30s² + 3) / 8
  ```

  dove s è il seno dell'angolo tra *r* e il **Piano equatoriale**
  (latitudine geocentrica, in genere diversa dalla **Latitudine**) e P₂ e P₄
  sono i polinomi di Legendre di grado 2 e 4. L'accelerazione *a* = -∇U ha
  componenti:

  ```
  a_x = a₀_x · [1 + 3/2·J2·q·(1 - 5s²) - 5/8·J4·q²·(3 - 42s² + 63s⁴)]
  a_y = a₀_y · [1 + 3/2·J2·q·(1 - 5s²) - 5/8·J4·q²·(3 - 42s² + 63s⁴)]
  a_z = a₀_z · [1 + 3/2·J2·q·(3 - 5s²) - 5/8·J4·q²·(15 - 70s² + 63s⁴)]
  ```

  Le costanti sono:
  - `J2` = 1.08262668·10⁻³, coefficiente zonale di grado 2;
  - `J4` = -2.37091222·10⁻⁶, coefficiente zonale di grado 4;
  - Rₑ = a, raggio equatoriale dell'**Ellissoide WGS84**.

- **Asse di rotazione**: retta passante per il **Centro della Terra**
  attorno alla quale ruota la **Terra**. Corrisponde all'asse Z comune a
  **ECI** ed **ECEF**.

- **Velocità angolare terrestre**: vettore *ω* della rotazione della
  **Terra** rispetto a **ECI**. E' costante, ha modulo
  `OMEGA` = 7.292115·10⁻⁵ rad/s, direzione e verso dell'**Asse polare**.

## Particella

- **Particella**: oggetto fisico simulato, cioè un punto materiale
  soggetto alla gravità della **Terra** e in grado di rimbalzare sulla
  **Superficie terrestre** (vedi **Terra**). Il termine indica sempre
  l'oggetto fisico (un punto nello spazio) e mai la sua rappresentazione.
  Posizione, velocità, **Quota** e urti si riferiscono a questo punto.
  Quando la **Quota** = 0, la **Particella** si trova sulla
  **Superficie terrestre**.

## Dinamica

- **Velocità assoluta**: velocità della **Particella** rispetto al sistema
  di riferimento **ECI**.

- **Velocità di trascinamento**: velocità *ω × r* che la **Particella**
  avrebbe se fosse solidale con la **Terra**, dove *ω* è la
  **Velocità angolare terrestre** e *r* è il vettore dal
  **Centro della Terra** alla **Particella**. Il suo modulo è proporzionale
  alla distanza dall'**Asse di rotazione**.

- **Velocità relativa**: velocità della **Particella** rispetto al sistema
  di riferimento **ECEF**. È uguale alla **Velocità assoluta** meno la
  **Velocità di trascinamento**.

- **Accelerazione di Coriolis**: accelerazione apparente della
  **Particella** nel sistema di riferimento **ECEF**, calcolata come
  *-2 ω × v*, dove *ω* è la **Velocità angolare terrestre** e *v* è la
  **Velocità relativa**.

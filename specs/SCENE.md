# Scena

Definizioni relative alla scena: gerarchia dei nodi ed elementi
disegnati. Ogni termine indica un solo concetto ed ogni concetto ha un
solo termine che lo definisce. I termini in grassetto rimandano alla loro
definizione. Dove esiste, è indicato l'elemento corrispondente nel codice.

I termini della simulazione (tempo, particelle, condizioni iniziali, reset)
sono definiti in SIMULATION.md. I controlli di interazione utente (campi del
pannello e maniglie nella scena) sono descritti in USER_PANEL.md e, per i
controlli generici, in LIST_CONTROL.md, HANDLE_CONTROL.md (parte comune ai due
seguenti), CARTESIAN_CONTROL.md e SPHERICAL_CONTROL.md. Le telecamere e i loro
comandi sono descritti in CAMERA.md. In questi file sono definiti anche i
termini in grassetto relativi. I concetti teorici, tra cui **Terra** e
**Particella**, sono definiti in GLOBAL.md.

## Gerarchia della scena

- **Nodo di scena**: elemento del modello che corrisponde a un oggetto
  della scena. I nodi formano una gerarchia con relazioni padre-figlio:
  ogni nodo ha un solo padre, tranne **World**, e la sua posa è espressa
  nel sistema di coordinate del padre.
  Nel codice: `SceneNode`.

- **World**: **Nodo di scena** radice della gerarchia (senza padre). Il
  suo sistema di coordinate è **ECI**. Figli: **Nodo Terra**,
  **Nodo Asse di rotazione** e, per ogni elemento
  dell'**Insieme delle particelle**, **Nodo Particella**,
  **Terna locale assoluta**, **Traiettoria assoluta**,
  **Freccia della velocità assoluta**.
  Nel codice: `simulation.world`.

- **Nodo Terra**: **Nodo di scena** che rappresenta la **Terra**. Il suo
  sistema di coordinate è **ECEF**, quindi ruota rispetto a **World**
  attorno all'**Asse di rotazione**. È raffigurato dal **Globo**. Figlio di
  **World**. Figli,
  per ogni elemento dell'**Insieme delle particelle**:
  **Terna locale relativa**,
  **Traiettoria relativa**, **Freccia della velocità relativa**,
  **Freccia dell'accelerazione di Coriolis**.
  Nel codice: `Earth`, `simulation.earth`.

- **Nodo Asse di rotazione**: **Nodo di scena** che rappresenta
  l'**Asse di rotazione**, lungo l'asse Z del suo sistema di coordinate,
  che coincide con quello di **World** (**ECI**). È raffigurato dalla
  **Linea dell'asse di rotazione**. Figlio di **World**, non ha figli.
  Nel codice: `RotationAxis`, `simulation.rotationAxis`.

- **Nodo Particella**: **Nodo di scena** che rappresenta una **Particella**;
  ce n'è uno per ogni elemento dell'**Insieme delle particelle**. Il suo
  sistema di coordinate coincide con quello di **World** (**ECI**): la
  **Particella** si sposta al suo interno. È raffigurato dalla **Sfera**.
  Figlio di **World**, non ha figli: gli elementi che si riferiscono alla
  **Particella** (ogni **Freccia**, **Traiettoria** e
  **Terna locale**) sono figli di **World** o del **Nodo Terra**.
  Nel codice: `Particle`, `simulation.particles`.

- **Sfera**: forma geometrica con cui la **Particella** è disegnata
  nella scena. Il termine indica sempre la forma disegnata, mai
  l'oggetto fisico. Ha raggio fisso di 125 km, uguale per tutte le
  particelle, che non entra nella dinamica, ed è
  appoggiata sulla **Particella** lungo la **Normale locale**, verso
  l'esterno. È arancione,
  con opacità 0.85 per la **Particella selezionata** e 0.4 per le altre.
  Nel codice: `SPHERE_RADIUS`, `ParticleViewModel.radius` (la **Sfera**
  appartiene al ViewModel, non al **Nodo Particella**).

- **Centro della sfera**: punto che rappresenta il centro della **Sfera**.
  Si trova ad un raggio di distanza dalla **Particella** lungo la
  **Normale locale**, verso l'esterno. Sono disegnate rispetto a questo punto ogni
  **Freccia**, ogni **Traiettoria**, la **Terna locale assoluta** e la
  **Terna locale relativa**, i cui **Nodi di scena** sono riferiti alla
  **Particella**. Vi si riferisce anche l'**Inquadratura iniziale**.
  Nel codice: `sphereCenterAt`, `placedAtSphereCenter`.

## Elementi della scena

- **Globo**: rappresentazione della **Terra**, disegnata da Cesium, con la
  forma dell'**Ellissoide WGS84** anche per la **Terra sferica**. Mostra le
  immagini aeree Bing Maps di Cesium ion, senza rilievo.

- **Freccia**: rappresentazione a forma di freccia di una grandezza
  vettoriale della **Particella**. E' disegnata lungo la direzione
  del vettore da rappresentare a partire da un raggio di distanza
  dal **Centro della sfera** (cioè dal bordo della **Sfera**). È larga
  12 pixel.
  Nel codice: `VectorQuantity`, `particle.velocityQuantities`, `particle.coriolisQuantity`.

- **Freccia della velocità assoluta**: **Freccia** che rappresenta
  la **Velocità assoluta** (rossa). La sua lunghezza è pari alla
  distanza percorsa in 600 s a velocità costante. E' nascosta per
  valori di velocità inferiori ad 1 m/s. Figlia di **World**.
  Nel codice: `particle.velocityQuantities.eci`.

- **Freccia della velocità relativa**: **Freccia** che rappresenta
  la **Velocità relativa** (verde). La sua lunghezza è pari alla
  distanza percorsa in 600 s a velocità costante. E' nascosta per
  valori di velocità inferiori ad 1 m/s. Figlia del **Nodo Terra**.
  Nel codice: `particle.velocityQuantities.ecef`.

- **Freccia dell'accelerazione di Coriolis**: **Freccia** che rappresenta la
  componente orizzontale dell'**Accelerazione di Coriolis** (gialla), cioè la
  sua proiezione sul piano perpendicolare alla **Normale locale** nella
  **Particella**. La sua lunghezza è proporzionale al modulo di questa
  componente: 8000 km per ogni m/s². Con **Velocità relativa** orizzontale il
  modulo vale 2·`OMEGA`·v·|sin φ|, con φ l'angolo tra la **Normale locale** e
  il **Piano equatoriale** (uguale alla **Latitudine** per la
  **Terra ellissoidale**): ai poli la freccia è
  lunga circa il doppio della **Freccia della velocità relativa**,
  all'equatore è nulla. E' nascosta per valori inferiori a 10⁻⁴ m/s². Figlia
  del **Nodo Terra**.
  Nel codice: `particle.coriolisQuantity`, `tangentialComponent`,
  `viewModel.coriolisScale`.

- **Terna locale assoluta**: **Terna locale** definita nella **Particella** a
  t = 0 e disegnata nel **Centro della sfera** di quell'istante. Resta
  fissa nel tempo rispetto al sistema **ECI**. Gli assi sono disegnati in
  rosso (X - Est), verde (Y - Nord) e blu (Z - Su), lunghi 70 pixel e larghi
  3 a ogni distanza della telecamera; un asse inclinato rispetto allo schermo
  appare più corto. Figlia di **World**.
  Nel codice: `particle.startFrames.eci`.

- **Terna locale relativa**: **Terna locale** definita nella **Particella** a
  t = 0 e disegnata nel **Centro della sfera** di quell'istante. Resta
  fissa nel tempo rispetto al sistema **ECEF**. Gli assi hanno i colori e le
  dimensioni di quelli della **Terna locale assoluta**. Figlia del
  **Nodo Terra**.
  Nel codice: `particle.startFrames.ecef`.

- **Traiettoria**: rappresentazione della sequenza delle posizioni della
  **Particella** dall'ultimo **Reset**. Ogni posizione è disegnata nel
  **Centro della sfera** corrispondente. La prima posizione è quella a
  t = 0; le altre sono registrate a ogni aggiornamento della scena con
  l'**Orologio utente** e a ogni **Scatto di test** con l'**Orologio di
  test**. Una posizione a meno di 10 m dall'ultima registrata, nel sistema di
  coordinate della **Traiettoria**, non si aggiunge. La linea è larga
  1 pixel.
  Nel codice: `Trajectory`, `particle.trajectories`.

- **Traiettoria assoluta**: **Traiettoria**, raffigurata in rosso, riferita al
  sistema di coordinate **ECI**. Figlia di **World**.
  Nel codice: `particle.trajectories.eci`.

- **Traiettoria relativa**: **Traiettoria**, raffigurata in verde, riferita al
  sistema di coordinate **ECEF**. Figlia del **Nodo Terra**.
  Nel codice: `particle.trajectories.ecef`.

- **Linea dell'asse di rotazione**: rappresentazione
  dell'**Asse di rotazione** (viola). È formata da due tratti, che vanno dai
  due punti in cui l'**Asse di rotazione** attraversa
  l'**Ellissoide WGS84** verso lo spazio fino a 9000 km dal
  **Centro della Terra**: la parte interna al **Globo** non è disegnata. La
  linea è larga 1.5 pixel.
  Nel codice: `SceneView.#addRotationAxis` (disegna il
  **Nodo Asse di rotazione**).

## Elementi di Cesium non mostrati

Della scena di Cesium non sono mostrati:
- il riquadro informativo e il mirino di selezione;
- i comandi dell'animazione e la barra del tempo;
- la ricerca dei luoghi e il pulsante della vista iniziale;
- le scelte della proiezione (3D, 2D, Columbus) e della mappa di base;
- il pulsante dello schermo intero;
- il pannello di aiuto "?", che descrive i comandi predefiniti della
  telecamera (disattivati, vedi CAMERA.md).

Con il token predefinito di Cesium ion la scena mostra l'avviso di Cesium
sul token.

Nel codice: opzioni del `Viewer` in `main.ts`.

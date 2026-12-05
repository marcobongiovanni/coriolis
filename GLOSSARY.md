# Glossario

Termini usati per indicare in modo univoco concetti e oggetti del
progetto. Ogni termine indica un solo concetto ed ogni concetto ha 
un solo termine che lo definisce. I termini in grassetto rimandano 
alla loro definizione. Dove esiste, è indicato l'elemento 
corrispondente nel codice.

## Gerarchia della scena

- **Nodo di scena**: elemento del modello che corrisponde a un oggetto
  della scena. I nodi formano una gerarchia con relazioni padre-figlio:
  ogni nodo ha un solo padre e la sua posa è espressa nel sistema di
  coordinate del padre.
  Nel codice: `SceneNode`.

- **World**: **Nodo di scena** radice della gerarchia (senza padre). Il
  suo sistema di coordinate è **ECI**. Figli: **Terra**, **Asse di
  rotazione**, **Particella**, **Terna locale assoluta**, **Traiettoria
  assoluta**, **Freccia della velocità assoluta**, **Telecamera ECI**.
  Nel codice: `simulation.world`.

- **Terra**: **Nodo di scena** figlio di **World**, il cui sistema di
  coordinate è **ECEF**: ruota rispetto a **World** attorno all'**Asse
  di rotazione**. Contiene il **Modello di Terra** attivo. Figli:
  **Terna locale relativa**, **Traiettoria relativa**, **Freccia della
  velocità relativa**, **Freccia dell'accelerazione di Coriolis**,
  **Telecamera ECEF**.
  Nel codice: `Earth`, `simulation.earth`.

## Sistemi di riferimento

- **ECI**: sistema di riferimento inerziale, fermo nello spazio, con
  origine nel centro della Terra e asse Z lungo l'**Asse di rotazione**.
  Tutta la dinamica è calcolata in questo sistema.

- **ECEF**: sistema di riferimento solidale con la Terra, che ruota con
  velocità angolare `OMEGA` attorno all'**Asse di rotazione**. A t = 0
  coincide con **ECI**. È il sistema di coordinate della **Terra**.
  Nel codice: `Earth` (`localOrientation`), `SceneNode.pointTo`/`vectorTo`.

- **Terna locale** (East-North-Up): terna cartesiana destrorsa con
  origine in un punto arbitrario. Gli assi X, Y e Z sono diretti 
  rispettivamente verso Est, verso Nord e lungo la **Normale locale** 
  nel punto. L'asse X è orizzontale e perpendicolare all'**Asse di
  rotazione**; ai poli, dove non è definito, è quello del meridiano
  della longitudine del punto (con longitudine 0°, l'asse Y di
  **ECEF**).
  Nel codice: `EnuFrame`, `enuRotation`.

- **Normale locale**: vettore di modulo unitario perpendicolare alla
  **Superficie** in un punto e diretto verso l'esterno. È radiale per la
  Terra sferica e geodetica per quella ellissoidale. È l'asse Z della
  **Terna locale**.
  Nel codice: `heightAboveSurface` (parametro `normal`).

- **Azimuth**: angolo misurato in senso orario tra l'asse Y (Nord) della
  **Terna locale** e la proiezione sul piano XY (Est-Nord) di un vettore 
  arbitrario. Ha valori definiti nell'insieme [0°, 360°). Se il vettore 
  è verticale o nullo, l'azimuth non è definito e si mantiene il valore 
  precedente.

- **Elevazione**: angolo tra un vettore arbitrario ed il piano XY (Est-Nord) 
  della **Terna locale**. Ha valore definito nell'insieme [-90°, +90°].
  E' positiva se il vettore punta dalla parte dell'asse Z, negativa altrimenti.
  Se il vettore è nullo, l'elevazione non è definita e si mantiene il valore 
  precedente.

## Terra

- **Modello di Terra**: forma della **Superficie** e campo di gravità
  della Terra, usati dalla dinamica e dagli urti. Può essere:
  - Terra sferica: **Superficie** sferica di raggio medio `EARTH_RADIUS` 
    e gravità di massa puntiforme.
  - Terra ellissoidale: **Superficie** dell'ellissoide WGS84, gravità di 
    massa puntiforme con i termini J2 e J4.
  Nel codice: `SPHERICAL_EARTH`, `ELLIPSOIDAL_EARTH`, `simulation.earth.model`.

- **Superficie**: superficie del **Modello di Terra** attivo, su cui la
  **Particella** può rimbalzare con un urto elastico e senza attrito, lungo 
  la **Normale locale**. Il globo disegnato da Cesium è sempre l'ellissoide
  WGS84, anche con la Terra sferica.

- **Asse di rotazione**: asse attorno al quale ruota la **Terra** (asse
  Z comune a **ECI** ed **ECEF**), con velocità angolare `OMEGA`.
  Figlio di **World**.
  Nel codice: `RotationAxis`, `simulation.rotationAxis`.

## Particella

- **Particella**: oggetto fisico simulato, cioè il punto materiale
  soggetto alla gravità del **Modello di Terra** e in grado di rimbalzare
  elasticamente sulla **Superficie**. Il termine indica sempre l'oggetto
  fisico, mai la sua forma disegnata (che è la **Sfera**).
  Posizione, velocità, **Quota** e urti si riferiscono a questo punto.
  Quando la **Quota** = 0, il punto coincide con il punto di contatto 
  tra la **Sfera** e la **Superficie**. Figlia di **World**.
  Nel codice: `Particle`, `particle.state.position`. **Particella** e
  **Sfera** appartengono allo stesso **Nodo di scena** (`Particle`).

- **Sfera**: forma geometrica con cui la **Particella** è disegnata
  nella scena. Il termine indica sempre la forma disegnata, mai
  l'oggetto fisico. Ha raggio fisso, che non entra nella dinamica, ed è
  appoggiata sulla **Particella** lungo la **Normale locale**.
  Nel codice: `particle.radius` (stesso **Nodo di scena** della
  **Particella**).

- **Centro della sfera**: punto che rappresenta il centro della **Sfera**.
  Si trova ad un raggio di distanza dalla **Particella** lungo la 
  **Normale locale**. **Frecce**, **Traiettorie**, **Terna locale assoluta**, 
  **Terna locale relativa** e **Inquadratura iniziale** si riferiscono 
  a questo punto.
  Nel codice: `particle.state.sphereCenter`.

- **Quota**: distanza con segno della **Particella** dalla
  **Superficie**, lungo la **Normale locale**.
  Nel codice: `particle.state.altitude`.

- **Posizione di partenza**: posizione della **Particella** a t = 0, data
  da latitudine e longitudine geodetiche WGS84 e dalla quota, misurata
  lungo la **Normale locale** del **Modello di Terra** attivo. La quota
  non può essere negativa. Sulla Terra sferica il punto WGS84 con quella
  latitudine e longitudine viene proiettato radialmente sulla sfera e la
  quota si misura lungo il raggio. Ai poli (latitudine ±90°) la
  longitudine non si può modificare. Non è disegnata nella scena.
  Nel codice: `particle.startPosition` (`latitudeDeg`, `longitudeDeg`,
  `altitude`), `particle.setStartPosition`, `particle.atPole`.

## Dinamica

- **Velocità assoluta**: velocità della **Particella** rispetto a
  **ECI**.
  Nel codice: `particle.state.velocity`.

- **Velocità di trascinamento**: velocità *ω × r* che la **Particella**
  avrebbe se fosse solidale con la Terra, calcolata in funzione della 
  distanza dall'**Asse di rotazione**.
  Nel codice: `RotationAxis.dragVelocity`.

- **Velocità relativa**: velocità della **Particella** rispetto alla
  Terra (**ECEF**). È uguale alla **Velocità assoluta** meno la
  **Velocità di trascinamento**.
  Nel codice: `RotationAxis.relativeVelocity`.

- **Velocità iniziale**: velocità della **Particella** a t = 0. Si può
  assegnare come **Velocità assoluta** o come **Velocità relativa**,
  entrambe con modulo [km/h], **Azimuth** [°] ed **Elevazione** [°]
  riferiti alla **Terna locale** al **Centro della sfera**.
  Nel codice: `particle.velocity.eci` (assoluta), `particle.velocity.ecef`
  (relativa), `particle.initial.velocity`.

- **Accelerazione di Coriolis**: Accelerazione espressa nel sistema 
  **ECEF** e calcolata come *-2 * ω x **Velocità relativa*** dove *ω* 
  è il vettore allineato all'**Asse di rotazione** di lunghezza pari 
  ad `OMEGA` e orientato verso il Polo Nord.
  Nel codice: `RotationAxis.coriolisAcceleration`.

## Elementi della scena

- **Freccia**: rappresentazione a forma di freccia di una grandezza 
  vettoriale della **Particella**. E' disegnata lungo la direzione 
  del vettore da rappresentare a partire da un raggio di distanza 
  dal **Centro della sfera** (cioè dal bordo della **Sfera**).
  Nel codice: `Arrow`, `particle.velocityArrows`, `particle.coriolisArrow`.
  
- **Freccia della velocità assoluta**: **Freccia** che rappresenta 
  la **Velocità assoluta** (rossa). La sua lunghezza è pari alla 
  distanza percorsa in 600 s a velocità costante. E' nascosta per 
  valori di velocità inferiori ad 1 m/s. Figlia di **World**.
  Nel codice: `particle.velocityArrows.eci`.

- **Freccia della velocità relativa**: **Freccia** che rappresenta 
  la **Velocità relativa** (verde). La sua lunghezza è pari alla 
  distanza percorsa in 600 s a velocità costante. E' nascosta per 
  valori di velocità inferiori ad 1 m/s. Figlia della **Terra**.
  Nel codice: `particle.velocityArrows.ecef`.

- **Freccia dell'accelerazione di Coriolis**: **Freccia** che rappresenta
  la componente orizzontale dell'**Accelerazione di Coriolis** (gialla),
  cioè la sua proiezione sul piano perpendicolare alla **Normale locale**
  nella **Particella**. La sua lunghezza è proporzionale al modulo di
  questa componente: 8000 km per ogni m/s². Con **Velocità relativa**
  orizzontale il modulo vale 2·`OMEGA`·v·sin φ, con φ la latitudine: ai
  poli la freccia è lunga circa il doppio della **Freccia della velocità
  relativa**, all'equatore è nulla. E' nascosta per valori inferiori a
  10⁻⁴ m/s². Figlia della **Terra**.
  Nel codice: `particle.coriolisArrow`, `tangentialComponent`.

- **Terna locale assoluta**: **Terna locale** definita al **Centro della sfera** 
  a t = 0. Resta fissa nel tempo rispetto al sistema **ECI**. Gli assi sono
  disegnati in rosso (X - Est), verde (Y - Nord) e blu (Z - Su).
  Figlia di **World**.
  Nel codice: `particle.startFrames.eci`.

- **Terna locale relativa**: **Terna locale** definita al **Centro della sfera** 
  a t = 0. Resta fissa nel tempo rispetto al sistema **ECEF**. Gli assi sono
  disegnati in rosso (X - Est), verde (Y - Nord) e blu (Z - Su).
  Figlia della **Terra**.
  Nel codice: `particle.startFrames.ecef`.

- **Traiettoria**: rappresentazione della sequenza delle posizioni 
  del **Centro della sfera** dall'ultimo **Reset**.
  Nel codice: `Trajectory`, `particle.trajectories`.

- **Traiettoria assoluta**: **Traiettoria**, raffigurata in rosso, riferita al
  sistema di coordinate **ECI**. Figlia di **World**.
  Nel codice: `particle.trajectories.eci`.

- **Traiettoria relativa**: **Traiettoria**, raffigurata in verde, riferita al
  sistema di coordinate **ECEF**. Figlia della **Terra**.
  Nel codice: `particle.trajectories.ecef`.

- **Telecamera ECI / Telecamera ECEF**: le due telecamere indipendenti,
  ferme rispettivamente in **ECI** e in **ECEF**: figlie
  rispettivamente di **World** e della **Terra**. Ognuna conserva la
  propria **Posa**.
  Nel codice: `Camera`, `simulation.cameras`.

- **Telecamera attiva**: telecamera mostrata, scelta nel pannello. Si
  può cambiare anche durante la simulazione.
  Nel codice: `viewModel.cameraMode`.

- **Posa**: posizione, direzione di vista e vettore Up di una
  telecamera.

- **Inquadratura iniziale**: **Posa** che guarda il **Centro della
  sfera** a t = 0, da **Azimuth** = 150° ed **Elevazione** = 45° nella
  **Terna locale relativa**, senza rollio. La distanza
  è quella per cui il globo occupa il 95% della larghezza della vista.
  Si applica solo alle telecamere non ancora spostate dall'utente, anche
  quando arriva la posizione geografica del PC.
  Nel codice: `startPositionFraming`, `Camera.frameStartPosition`.

- **Pan**: spostamento laterale della **Telecamera attiva**, con Shift e
  trascinamento con il tasto destro del mouse.
  Nel codice: `CameraRig`.

- **Zoom con la rotella**: avvicinamento (rotella in avanti) o
  allontanamento (indietro) della **Telecamera attiva** lungo il raggio
  che passa per il mouse, senza cambiarne l'orientamento: il punto sotto
  il mouse resta fermo sullo schermo. A ogni scatto la distanza da quel
  punto diventa 0,8 volte quella di prima (in avanti) o 1/0,8 volte
  (indietro).
  Nel codice: `CameraRig` (`#zoomTowards`).

- **Controllo di posizione**: insieme dei tre campi numerici della
  sezione "Partenza" del pannello che definiscono la **Posizione di
  partenza** della **Particella**: **Controllo di latitudine**,
  **Controllo di longitudine** e **Controllo di quota**.
  Sono attivi solo a simulazione ferma a t = 0 (non in pausa) e ogni
  modifica riporta la simulazione a t = 0 (**Reset**). La **Posizione di
  partenza** cambia anche con la **Maniglia di posizione**; latitudine e
  longitudine anche con la scelta del punto sul globo e, all'avvio, con
  la posizione geografica del PC.
  Nel codice: `PanelView.#buildStartSection`, `viewModel.editableAtStart`.

- **Controllo di latitudine**: campo numerico del pannello ("Latitudine
  [°]") che modifica la latitudine della **Posizione di partenza** della
  **Particella**. I valori sono limitati all'intervallo [-90°, 90°], con passo 1°.
  Nel codice: `viewModel.setLatitude`, `particle.setStartPosition`.

- **Controllo di longitudine**: campo numerico del pannello ("Longitudine
  [°]") che modifica la longitudine della **Posizione di partenza** della
  **Particella**. I valori sono ricondotti all'intervallo circolare
  [0°, 360°): superato uno dei due estremi, si riparte dall'altro. Il
  passo è 1°. Ai poli è disattivato.
  Nel codice: `viewModel.setLongitude`, `viewModel.longitudeEditable`,
  `particle.setStartPosition`.

- **Controllo di quota**: campo numerico del pannello ("Quota [km]")
  che modifica la quota della **Posizione di partenza** della
  **Particella**, in km. I valori ammessi sono nell'intervallo [0, +∞):
  un valore negativo è portato a 0. Il passo è 10 km.
  Nel codice: `viewModel.setAltitudeKm`, `particle.setStartPosition`.

- **Controllo di orientamento**: insieme dei campi numerici della
  sezione "Velocità iniziale" del pannello che definiscono modulo ed  
  orientamento del vettore della **Velocità iniziale** della **Particella**.
  E' costituito da tre elementi: **Controllo di modulo**, **Controllo di azimuth** 
  e **Controllo di elevazione**. Sono attivi solo a simulazione ferma a t = 0 
  (non in pausa) ed ogni modifica riporta la simulazione a t = 0 (**Reset**).
  Ogni controllo ha un campo nella colonna "Relativa (ECEF)", per la
  **Velocità relativa**, e uno nella colonna "Assoluta (ECI)", per la
  **Velocità assoluta**. Le due colonne sono legate: modificando un campo,
  quella velocità diventa di riferimento e l'altra colonna viene
  ricalcolata con *v_ECI = v_ECEF + ω × r*, dove *ω × r* è la **Velocità
  di trascinamento** nella **Posizione di partenza**.
  Nel codice: `PanelView.#buildVelocitySection`, `viewModel.editableAtStart`,
  `particle.velocityMaster`.

- **Controllo di modulo**: coppia di campi numerici del pannello
  ("Modulo [km/h]") che modificano il modulo della **Velocità iniziale**
  della **Particella**. Il campo nella colonna "Relativa (ECEF)" esprime
  il modulo della **Velocità relativa**, cioè rispetto al sistema di
  riferimento **ECEF**. Il campo nella colonna "Assoluta (ECI)" esprime il
  modulo della **Velocità assoluta**, cioè rispetto al sistema di
  riferimento **ECI**. Accetta valori nell'intervallo [0, +∞). I valori
  negativi sono portati a 0. Passo 100 km/h.
  Nel codice: `viewModel.setVelocity`, `particle.setVelocity`
  (componente `speedKmh`).

- **Controllo di azimuth**: coppia di campi numerici del pannello
  ("Azimuth [°]") che modificano l'**Azimuth** del vettore della
  **Velocità iniziale** della **Particella**. Il campo nella colonna
  "Relativa (ECEF)" esprime l'**Azimuth** della **Velocità relativa**, 
  mentre il campo nella colonna "Assoluta (ECI)" è relativo all'**Azimuth** 
  della **Velocità assoluta**. Entrambi sono misurati nella 
  **Terna locale** al **Centro della sfera** a t = 0. Accetta valori 
  nell'intervallo circolare [0°, 360°). Superato uno dei due estremi si 
  riparte dall'altro. Passo 1°.
  Nel codice: `viewModel.setVelocity`, `particle.setVelocity`
  (componente `azimuthDeg`).

- **Controllo di elevazione**: coppia di campi numerici del pannello
  ("Elevazione [°]") che modificano l'**Elevazione** del vettore della
  **Velocità iniziale** della **Particella**. Il campo nella colonna
  "Relativa (ECEF)" esprime l'**Elevazione** della **Velocità relativa**,
  mentre il campo nella colonna "Assoluta (ECI)" è relativo all'**Elevazione** 
  della **Velocità assoluta**. Entrambe sono misurate nella **Terna locale** 
  al **Centro della sfera** a t = 0. Accetta valori nell'intervallo
  [-90°, +90°]. Passo 1°.
  Nel codice: `viewModel.setVelocity`, `particle.setVelocity`
  (componente `elevationDeg`).

- **Maniglia di posizione**: maniglia nella scena grafica che consente lo
  spostamento della **Particella** attraverso il trascinamento con il
  mouse, modificandone la **Posizione di partenza**. Opera in tre
  modalità: **Modalità latitudine**, **Modalità longitudine** e
  **Modalità quota**. È rappresentata graficamente da tre cilindri
  semitrasparenti (opacità 0.2) di lunghezza pari al quadruplo del raggio
  della **Sfera** e raggio pari ad 1/6 di quello della **Sfera**. Il primo
  (di colore rosso) è parallelo all'asse X della **Terna locale relativa**, 
  il secondo (di colore verde) è parallelo all'asse Y della
  **Terna locale relativa** ed il terzo (di colore blu) è parallelo
  all'asse Z della **Terna locale relativa**. Il centro di tutti i
  cilindri corrisponde al **Centro della sfera** a formare un unico
  incrocio. Compare quando almeno uno dei controlli facenti parte del
  **Controllo di posizione** riceve il focus e scompare quando nessuno di
  questi ha il focus; non si vede in pausa né durante la simulazione. Un
  click nella scena non toglie il focus al controllo.
  Il trascinamento con il tasto sinistro del mouse deve partire sul
  cilindro della modalità attiva, altrimenti muove la telecamera. La
  pressione su un cilindro non attivo ne attiva la modalità e porta il
  focus sul controllo corrispondente. Lo spostamento è continuo e
  calcolato dal punto in cui si è premuto. Il trascinamento segue il
  punto più vicino al mouse della curva lungo cui si sposta il 
  **Centro della sfera** nella modalità attiva, fissata alla pressione: 
  il mouse può trovarsi ovunque, anche fuori dal globo. Figlia della 
  **Terra**.
  Nel codice: `PositionHandle`, `particle.positionHandle`,
  `PositionHandleView`.

- **Modalità latitudine**: modalità della **Maniglia di posizione** che 
  si attiva quando viene dato il focus al **Controllo di latitudine**.
  Permette di trascinare la **Particella** nella sola direzione della
  latitudine, seguendo il punto più vicino al mouse di un cerchio con
  centro nel centro della Terra che passa per il **Centro della sfera**
  nella direzione dell'asse Y, ed è collegata al **Controllo di
  latitudine**, che riflette il valore angolare corrispondente alla
  latitudine della **Particella** durante il trascinamento. In questa 
  modalità il cilindro corrispondente all'asse Y della **Maniglia di posizione** 
  diventa di colore verde opaco, mentre gli altri due sono semitrasparenti. 
  I valori angolari ammessi come limiti del trascinamento sono gli stessi 
  del **Controllo di latitudine**. La variazione di latitudine è l'angolo 
  percorso su quel cerchio, anche con il mouse lontano dalla Terra. 
  L'angolo è geocentrico, mentre la latitudine è geodetica. La **Particella** 
  segue il mouse in modo approssimato, con uno scarto dovuto alla differenza 
  tra la forma del cerchio e del meridiano geodetico.
  Nel codice: `positionHandle.mode` = `"latitude"`.

- **Modalità longitudine**: modalità della **Maniglia di posizione** che
  si attiva quando viene dato il focus al **Controllo di longitudine**.
  Permette di trascinare la **Particella** nella sola direzione della
  longitudine, seguendo il punto del parallelo del **Centro della sfera**
  (cerchio con centro sull'**Asse di rotazione**) più vicino al mouse, ed
  è collegata al **Controllo di longitudine**, che riflette il
  valore angolare corrispondente alla longitudine della **Particella**
  durante il trascinamento. In questa modalità il cilindro corrispondente
  all'asse X della **Maniglia di posizione** diventa di colore rosso
  opaco, mentre gli altri due sono semitrasparenti. Superato uno dei due
  estremi si riparte dall'altro, come nel **Controllo di longitudine**.
  La variazione di longitudine è l'angolo percorso sul parallelo, anche
  con il mouse lontano dalla Terra e oltre un giro completo. Ai poli non
  si attiva.
  Nel codice: `positionHandle.mode` = `"longitude"`.

- **Modalità quota**: modalità della **Maniglia di posizione** che si
  attiva quando viene dato il focus al **Controllo di quota**. Permette di
  trascinare la **Particella** nella sola direzione della quota, seguendo
  il punto dell'asse Z della maniglia più vicino al mouse (se l'asse è
  visto di punta il valore resta fermo), ed è collegata
  al **Controllo di quota**, che riflette il valore chilometrico
  corrispondente alla quota della **Particella** durante il
  trascinamento. In questa modalità il cilindro corrispondente all'asse Z
  della **Maniglia di posizione** diventa di colore blu opaco, mentre gli
  altri due sono semitrasparenti. I valori chilometrici ammessi come
  limiti del trascinamento sono gli stessi del **Controllo di quota**.
  Nel codice: `positionHandle.mode` = `"altitude"`.

- **Maniglia di orientamento**: maniglia nella scena grafica che consente 
  la rotazione del vettore della **Velocità iniziale** attraverso il 
  trascinamento con il mouse, modificando la **Velocità relativa**.
  Opera in tre modalità: **Modalità azimuth**, **Modalità elevazione** 
  e **Modalità modulo**. È rappresentata graficamente da tre figure
  semitrasparenti (opacità 0.2) che si incrociano tutte in corrispondenza
  dell'estremità del vettore della **Velocità relativa**.
 
  1. **Modalità modulo**: si riferisce ad una figura di colore rosso a 
  forma di cilindro, parallela al vettore della **Velocità relativa**. 
  Il centro di una delle facce piane del cilindro coincide con il centro 
  della **Sfera**, mentre la lunghezza del cilindro corrisponde a quella 
  del vettore stesso. Il raggio del cilindro è pari ad 1/6 di quello 
  della **Sfera**.
  
  2. **Modalità azimuth**: si riferisce ad una figura di colore verde a 
  forma di toroide, perpendicolare all'asse Z della **Terna locale relativa** 
  della **Particella**, che ne definisce l'asse di rivoluzione. La circonferenza 
  direttrice del toroide passa per l'estremità del vettore della **Velocità relativa**. 
  Il raggio minore del toroide è pari ad 1/6 del raggio della **Sfera**.

  3. **Modalità elevazione**: si riferisce ad una figura di colore blu 
  a forma di semitoro, la cui semi-circonferenza direttrice giace sul piano
  definito dall'asse Z della **Terna locale relativa** della **Particella**
  e del vettore della **Velocità relativa**. Il suo centro coincide con il 
  centro della **Sfera** ed il suo raggio è pari alla lunghezza del vettore 
  della **Velocità relativa**.
  
  Compare quando almeno uno dei controlli facenti parte del **Controllo di orientamento** 
  riceve il focus e scompare quando nessuno di questi ha il focus. Non si vede 
  né in pausa né durante la simulazione. Un click nella scena non toglie il focus 
  al controllo. Il trascinamento con il tasto sinistro del mouse deve partire sulla 
  figura corrispondente della modalità attiva, altrimenti si muove la telecamera. 
  La pressione su di una figura non attiva ne attiva la modalità e porta il focus 
  sul controllo corrispondente. Lo spostamento è continuo e calcolato dal punto in 
  cui si è premuto il tasto sinistro del mouse. Il trascinamento segue il punto 
  della curva più vicino al mouse lungo il quale si sposta l'estremità del vettore 
  della **Velocità relativa** nella modalità attiva, fissata alla pressione. 
  Il mouse può trovarsi ovunque, anche fuori dal globo. Figlia della **Terra**.

- **Modalità azimuth**: Da completare.

- **Modalità elevazione**: Da completare.

- **Modalità modulo**: Da completare.

## Simulazione

- **Tempo simulato**: secondi trascorsi da t = 0 nella simulazione.
  Scorre 600 volte più veloce del tempo reale.
  Nel codice: `simulation.time`, `TIME_SCALE`.

- **Condizioni iniziali**: **Modello di Terra**, **Posizione di
  partenza** e **Velocità iniziale**. Si possono modificare solo a
  simulazione in pausa o ferma; la **Posizione di partenza** e la
  **Velocità iniziale** solo a simulazione ferma a t = 0. Ogni modifica
  ha effetto subito: la simulazione torna a t = 0 (**Reset**).
  Nel codice: `viewModel.editable`, `viewModel.editableAtStart`.

- **Reset**: ritorno a t = 0 con le **Condizioni iniziali** correnti
  (pulsante Stop, oppure modifica di una delle **Condizioni iniziali**). 
  Fa ripartire le **Traiettorie** e non sposta le telecamere.
  Nel codice: `simulation.reset`, `viewModel.stop`.

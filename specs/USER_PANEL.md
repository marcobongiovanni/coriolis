# Pannello utente

Contenuto del pannello con cui l'utente interagisce con la simulazione:
comandi, controlli con le relative maniglie nella scena, stato e legenda. Le
specifiche dei controlli generici sono in LIST_CONTROL.md (elenco), in
HANDLE_CONTROL.md (parte comune ai due seguenti), in CARTESIAN_CONTROL.md
(punto) e in SPHERICAL_CONTROL.md (vettore); i comandi delle telecamere sono
in CAMERA.md. I termini in grassetto rimandano alla loro definizione, in
questo file, in quelli dei controlli generici, delle telecamere, della scena
(SCENE.md) e della simulazione (SIMULATION.md) o tra le definizioni globali
(GLOBAL.md). Dove esiste, è indicato l'elemento corrispondente nel codice.

Il pannello è a sinistra della scena, a tutta altezza e largo 340 pixel. Ha il
titolo "Accelerazione di Coriolis" e, dall'alto, le sezioni "Simulazione",
"Particelle", "Posizione iniziale", "Velocità iniziale", "Modello",
"Visualizzazione", "Stato" e "Legenda".

## Simulazione

- **Pulsante di avvio e pausa**: avvia la simulazione o, se è in corso, la
  mette in pausa. L'icona e la descrizione ("Avvia" o "Pausa") indicano
  l'azione disponibile. L'avvio annulla la **Scelta del punto sul globo** e
  toglie la **Maniglia** dalla scena. Non è attivo se
  l'**Insieme delle particelle** è vuoto. Con l'**Orologio di test** non è
  attivo: il tempo avanza con il **Comando di avanzamento**.
  Nel codice: `viewModel.togglePlay`, `PanelView.#buildSimulationSection`.

- **Pulsante di stop**: pulsante con icona e descrizione "Stop (reset)" che
  esegue il **Reset**. Non è attivo a simulazione ferma né mentre la
  simulazione è in corso: bisogna prima metterla in pausa.
  Nel codice: `viewModel.stop`, `viewModel.canStop`,
  `PanelView.#buildSimulationSection`.

- **Comando di avanzamento**: campo "Avanza di" [s] e pulsante "Avanza",
  sotto i pulsanti della simulazione, presenti solo con l'**Orologio di
  test**. Il pulsante fa avanzare il **Tempo simulato** del valore del
  campo e lascia la simulazione in pausa. Il campo vale 10 s all'avvio e
  accetta valori da 0.1 a 10000 s, con una cifra decimale: un valore con
  più cifre si arrotonda a una cifra decimale prima del confronto con i
  limiti, quindi 2.36 diventa 2.4 e 0.04 diventa 0. Un valore esattamente a
  metà si arrotonda per eccesso: 0.15 diventa 0.2 e 1.45 diventa 1.5. Un valore
  fuori dai limiti, o un campo vuoto, non fa avanzare il tempo e mostra il
  **Messaggio di errore** "L'avanzamento deve essere tra 0.1 e 10000 s.".
  Il campo continua a mostrare il valore scritto (per esempio 2.36), anche
  se il tempo avanza del valore arrotondato (2.4 s). Il campo è sempre
  modificabile; il pulsante non è attivo se
  l'**Insieme delle particelle** è vuoto. Come l'avvio, l'avanzamento
  annulla la **Scelta del punto sul globo**. Dopo l'avanzamento valgono le
  regole della pausa (vedi **Condizioni iniziali** e **Pulsante di stop**).
  Nel codice: `viewModel.advance`, `viewModel.advanceAvailable`,
  `viewModel.canAdvance`, `ADVANCE_FIELD`, `PanelView.#buildAdvanceCommand`.

- **Messaggio di errore**: avviso mostrato nel pannello sotto il
  **Pulsante di avvio e pausa** e il **Pulsante di stop**, preceduto dal
  simbolo "⚠", quando un comando non è permesso o non riesce. Scompare dopo
  4 s. Un nuovo messaggio sostituisce quello mostrato e i 4 s ripartono.
  Scompare prima se si esegue il **Reset** con il **Pulsante di stop**, un
  avanzamento valido, l'attivazione o l'annullamento della **Scelta del punto
  sul globo** con il suo pulsante, l'apertura o il salvataggio di un file.
  Nel codice: evento `"error"`, `PanelView.#showError`.

## Particelle

- **Controllo delle particelle**: istanza del **Controllo a elenco** che
  gestisce le particelle della simulazione. I suoi parametri sono:
  - l'**Insieme controllato** è l'**Insieme delle particelle**, e
    l'**Elemento selezionato** è la **Particella selezionata**;
  - il **Nome base** è "Particella";
  - la **Regola di creazione** è la
    **Regola di creazione delle particelle**;
  - la **Figura dell'elemento** è la **Sfera**;
  - la **Sezione del pannello** è "Particelle";
  - la **Condizione di modifica dell'insieme** è la simulazione ferma;
  - l'**Effetto della modifica dell'insieme** è il ritorno della
    simulazione a t = 0 (**Reset**);
  - l'**Effetto della selezione** è l'aggiornamento dei controlli della
    posizione e della velocità, delle **Caselle di visibilità** e del
    **Riquadro di stato** con i valori della nuova
    **Particella selezionata**. La simulazione non si ferma e non torna a
    t = 0;
  - il **Nome del file** è "particelle.json";
  - i **Dati dell'elemento** sono i **Dati della particella**;
  - la **Condizione di salvataggio** è la simulazione non in corso: ferma o
    in pausa;
  - i **Clic esclusi** sono quelli durante la **Scelta del punto sul globo**;
  - l'**Avviso** è un **Messaggio di errore**.

  Nel codice: `viewModel.particlesControl` (`ListControl`),
  `simulation.particles` (`NumberedList`),
  `PanelView.#buildParticlesSection`.

- **Regola di creazione delle particelle**: una nuova **Particella** ha
  **Velocità relativa** con modulo, **Azimuth** ed **Elevazione** uguali a 0 e
  tutte le **Caselle di visibilità** selezionate. La sua **Posizione iniziale**
  è:
  - la **Posizione predefinita**, se l'**Insieme delle particelle** è vuoto;
  - altrimenti il primo posto libero a Est della **Particella selezionata**,
    con la stessa **Quota**, cercato come descritto sotto.

  Tutte le distanze sono in raggi della **Sfera** e sono misurate tra
  **Centri della sfera**. Un posto è libero se il suo **Centro della sfera**
  dista almeno 2 raggi da quello di ogni altra **Particella**. La ricerca
  parte dalla **Longitudine** della **Particella selezionata** e procede
  verso Est lungo il suo parallelo, a passi di **Longitudine** tali che i
  **Centri della sfera** di due posti vicini distino 3 raggi in linea retta.

  Il parallelo è troppo corto quando il cerchio descritto dal
  **Centro della sfera** attorno all'**Asse di rotazione** ha un diametro
  minore di 3 raggi. Se il parallelo è tutto occupato o troppo corto, la
  ricerca passa al parallelo in cui, a parità di **Longitudine** e **Quota**,
  il **Centro della sfera** dista 3 raggi in linea retta da quello sul
  parallelo precedente. Sul nuovo parallelo il primo posto provato ha la
  **Longitudine** della **Particella selezionata**. Il verso dipende dalla
  **Latitudine** della **Particella selezionata**: verso Sud se è positiva,
  verso Nord se è nulla o negativa. Il verso non cambia: superato l'equatore,
  la ricerca prosegue nell'altro emisfero e finisce al polo opposto. Se non c'è
  nessun posto libero, la nuova
  **Particella** prende la **Posizione iniziale** della
  **Particella selezionata** e le due **Sfere** si sovrappongono.
  Nel codice: `simulation.createParticle`, `freePositionNear`
  (`src/viewmodel/particlePlacement.ts`).

- **Dati della particella**: dati di ogni **Particella** salvati nel file.
  Descrivono la situazione a t = 0, anche se si salva in pausa:
  - `position`: **Posizione iniziale**, con `latitude` [°], `longitude` [°]
    e `altitude` [km];
  - `velocity`: **Velocità iniziale**, sempre come **Velocità relativa**,
    con `magnitude` [km/h], `azimuth` [°] ed `elevation` [°]. All'apertura
    del file la **Velocità assoluta** viene ricalcolata;
  - `visibility`: **Caselle di visibilità**, con `true` per quelle
    selezionate. `frame` sono le terne, `track` le traiettorie, `velocity`
    le velocità e `coriolis` l'accelerazione di Coriolis. Ognuna ha una
    voce per colonna (`eci`, `ecef`).

  I valori ammessi sono gli stessi dei campi del pannello, ma un valore
  fuori dai limiti rende il file non valido: non è portato all'estremo più
  vicino. Un angolo circolare (`longitude`, `azimuth`) può avere qualsiasi
  valore ed è riportato tra 0° e 360°. I numeri di posizione e velocità sono
  scritti con al massimo 9 cifre decimali.

  Il modello di **Terra** e le telecamere non sono salvati: l'apertura di un
  file non li cambia.
  Nel codice: `writeParticleData`, `readParticleData`.

  Esempio di file con una sola **Particella**:

  ```json
  {
      "version": 1,
      "selected": 1,
      "elements": [
          {
              "number": 1,
              "position": { "latitude": 45, "longitude": 7.1, "altitude": 0 },
              "velocity": { "magnitude": 500, "azimuth": 90, "elevation": 30 },
              "visibility": {
                  "frame": { "eci": true, "ecef": true },
                  "track": { "eci": true, "ecef": true },
                  "velocity": { "eci": false, "ecef": true },
                  "coriolis": { "ecef": true }
              }
          }
      ]
  }
  ```

## Posizione iniziale

- **Scelta del punto sul globo**: modo di assegnare **Latitudine** e
  **Longitudine** della **Posizione iniziale** della
  **Particella selezionata** con un clic sinistro sul **Globo**; la **Quota**
  non cambia. Si attiva con il pulsante "Posizione iniziale", che diventa
  "Annulla" finché il punto non è scelto. Il cursore diventa una croce, un
  clic nello spazio è ignorato e il trascinamento muove la telecamera come
  sempre. È permessa solo a simulazione ferma: in pausa il pulsante mostra il
  **Messaggio di errore** "Per selezionare un nuovo punto premi prima il
  pulsante Stop."; durante la simulazione e se
  l'**Insieme delle particelle** è vuoto non è attivo.

  Se durante la scelta cambia la **Particella selezionata**, il punto vale per
  la nuova. La scelta si annulla se l'**Insieme delle particelle** diventa
  vuoto. Un clic su una **Sfera** vale per il punto del **Globo** che sta
  dietro.
  Nel codice: `viewModel.togglePickMode`, `viewModel.pickStartPosition`.

## Controlli con maniglia

Questi controlli agiscono sulla **Particella selezionata**: quando cambia,
mostrano i valori della nuova. La **Maniglia** di ogni altra **Particella**
non si vede. La selezione di un'altra **Particella** nella scena non toglie
il focus al campo di un **Controllo con maniglia**: il campo e la
**Maniglia** passano alla nuova **Particella selezionata**.

- **Controllo della posizione iniziale**: istanza del
  **Controllo cartesiano** che modifica la **Posizione iniziale**.
  I suoi parametri sono:
  - il **Punto controllato** è la **Posizione iniziale** della
    **Particella selezionata**;
  - la **Terna di riferimento** è la **Terna locale relativa**,
    con l'origine nel **Centro della sfera**;
  - la **Unità della quota** è km e il **Passo della quota** è 10 km;
  - la **Quota minima** è 0 km;
  - la **Dimensione della maniglia** è il raggio della **Sfera**;
  - la **Sezione del pannello** è "Posizione iniziale";
  - le **Etichette dei campi** sono mostrate;
  - la **Condizione di attivazione** è la simulazione ferma, con almeno una
    **Particella**;
  - l'**Effetto della modifica** è il ritorno della simulazione a t = 0
    (**Reset**).

  **Latitudine** e **Longitudine** cambiano anche con la
  **Scelta del punto sul globo** e con l'arrivo della **Posizione del PC**
  (vedi **Posizione predefinita**).
  Nel codice: `viewModel.startPositionControl` (`CartesianControl`),
  `particle.startPosition` (`GeographicPoint`), `ParticleHandles.position`
  (`CartesianHandle`), `viewModel.editableAtStart`,
  `PanelView.#buildStartSection`.

- **Controllo della velocità relativa**: istanza del
  **Controllo sferico** che modifica la **Velocità iniziale** assegnata
  come **Velocità relativa**. I suoi parametri sono:
  - il **Vettore controllato** è la **Velocità relativa** della
    **Particella selezionata** a t = 0;
  - la **Terna di riferimento** è la **Terna locale relativa**,
    con l'origine nel **Centro della sfera**;
  - la **Unità del modulo** è km/h e il **Passo del modulo** è 100 km/h;
  - la **Scala del vettore** è quella della
    **Freccia della velocità relativa**. La freccia parte dal bordo della
    **Sfera**, quindi il **Punto di incrocio** è un raggio prima della sua
    punta;
  - la **Dimensione della maniglia** è il raggio della **Sfera**;
  - la **Sezione del pannello** è "Velocità iniziale", colonna "Relativa
    (ECEF)";
  - le **Etichette dei campi** sono mostrate;
  - la **Condizione di attivazione** è la simulazione ferma, con almeno una
    **Particella**;
  - l'**Effetto della modifica** è il ritorno della simulazione a t = 0
    (**Reset**) e il ricalcolo della **Velocità assoluta**.

  Nel codice: `viewModel.velocityControls.ecef` (`SphericalControl`),
  `particle.velocity.ecef` (`LocalVector`),
  `ParticleHandles.velocities.ecef` (`SphericalHandle`),
  `viewModel.editableAtStart`, `PanelView.#buildVelocitySection`.

- **Controllo della velocità assoluta**: istanza del
  **Controllo sferico** che modifica la **Velocità iniziale** assegnata
  come **Velocità assoluta**. Ha gli stessi parametri del
  **Controllo della velocità relativa**, tranne questi:
  - il **Vettore controllato** è la **Velocità assoluta** della
    **Particella selezionata** a t = 0;
  - la **Terna di riferimento** è la **Terna locale assoluta**,
    con l'origine nel **Centro della sfera**;
  - la **Sezione del pannello** è "Velocità iniziale", colonna "Assoluta
    (ECI)";
  - le **Etichette dei campi** non sono mostrate: valgono quelle del
    **Controllo della velocità relativa**, a sinistra;
  - l'**Effetto della modifica** è il ritorno della simulazione a t = 0
    (**Reset**) e il ricalcolo della **Velocità relativa**.

  Nel codice: come il **Controllo della velocità relativa**, con `eci`
  al posto di `ecef`.

## Modello

- **Scelta del modello di Terra**: scelta tra **Terra sferica** ("Sfera",
  predefinita) e **Terra ellissoidale** ("Ellissoide"). È attiva quando le
  **Condizioni iniziali** permettono di cambiare il modello di **Terra**,
  quindi non durante la simulazione.
  Nel codice: `viewModel.setSphericalEarth`,
  `PanelView.#buildModelSection`.

## Visualizzazione

- **Caselle di visibilità**: mostrano o nascondono gli elementi della scena
  legati alla **Particella selezionata**, nelle colonne "Assoluti (ECI)" e
  "Relativi (ECEF)":
  - "Terne": **Terna locale assoluta** e **Terna locale relativa**;
  - "Traiettoria": **Traiettoria assoluta** e **Traiettoria relativa**;
  - "Velocità": **Freccia della velocità assoluta** e
    **Freccia della velocità relativa**;
  - "Coriolis": **Freccia dell'accelerazione di Coriolis**, solo nella
    seconda colonna.

  Ogni **Particella** ha le proprie scelte, valide anche quando non è
  selezionata. Le caselle sono attive anche durante
  la simulazione; se l'**Insieme delle particelle** è vuoto non sono attive né
  selezionate. Agiscono
  solo sul disegno: una **Traiettoria** nascosta continua a essere
  registrata.
  Nel codice: `viewModel.visibility`, `viewModel.setVisibility`,
  `PanelView.#buildVisibilitySection`.

- **Scelta della telecamera**: scelta della **Telecamera attiva** tra
  **Telecamera ECI** (predefinita) e **Telecamera ECEF**. Sotto la scelta c'è
  la nota "Trascinamento: rotazione. Ctrl + trascinamento: spostamento.
  Rotella: zoom verso il puntatore del mouse".
  Nel codice: `viewModel.setCameraMode`,
  `PanelView.#buildVisibilitySection`.

## Stato

- **Riquadro di stato**: valori della **Particella selezionata** all'istante
  corrente, aggiornati durante la simulazione:
  - "Posizione": **Latitudine** e **Longitudine** [°], con 2 cifre decimali;
  - "Tempo": **Tempo simulato** [s], con 1 cifra decimale;
  - "Quota": **Quota** [km], con 1 cifra decimale;
  - "Velocità ECEF" e "Velocità ECI": modulo della **Velocità relativa** e
    della **Velocità assoluta** [km/h], senza cifre decimali;
  - "Coriolis ECEF": modulo della componente orizzontale
    dell'**Accelerazione di Coriolis** [m/s²], con 4 cifre decimali.

  Se l'**Insieme delle particelle** è vuoto, tutte le voci tranne "Tempo"
  mostrano "-".

  Un valore che, arrotondato alle cifre mostrate, è zero si scrive senza
  segno: "0.0 km" e mai "-0.0 km". Una **Longitudine** che, arrotondata alle
  cifre mostrate, vale 360° si scrive "0.00°".
  Nel codice: `viewModel.frame.status`, `PanelView.#showStatus`.

## Legenda

- **Legenda**: colori degli elementi della scena, definiti in SCENE.md, con
  questi testi, nell'ordine:
  - verde: "Traiettoria e velocità relative (ECEF)";
  - rosso: "Traiettoria e velocità assolute (ECI)";
  - giallo: "Accelerazione di Coriolis orizzontale (ECEF)";
  - viola: "Asse di rotazione terrestre".

  Nel codice: `PALETTE`, `PanelView.#buildLegendSection`.

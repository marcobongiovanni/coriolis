# Pannello utente

Contenuto del pannello con cui l'utente interagisce con la simulazione:
comandi, controlli con le relative maniglie nella scena, stato e legenda.
Le specifiche dei controlli generici sono in HANDLE_CONTROL.md (parte
comune), in CARTESIAN_CONTROL.md (punto) e in SPHERICAL_CONTROL.md
(vettore); i comandi delle telecamere sono in CAMERA.md. I termini in
grassetto rimandano alla loro definizione, in questo file, in quelli dei
controlli generici, delle telecamere, della scena (SCENE.md) e della
simulazione (SIMULATION.md) o tra le definizioni globali (GLOBAL.md). Dove
esiste, è indicato l'elemento corrispondente nel codice.

## Simulazione

- **Pulsante di avvio e pausa**: avvia la simulazione o, se è in corso, la
  mette in pausa. L'icona e la descrizione ("Avvia" o "Pausa") indicano
  l'azione disponibile. L'avvio annulla la **Scelta del punto sul globo** e
  toglie la **Maniglia** dalla scena.
  Nel codice: `viewModel.togglePlay`, `PanelView.#buildSimulationSection`.

- **Pulsante di stop**: esegue il **Reset**. Non è attivo mentre la
  simulazione è in corso: bisogna prima metterla in pausa.
  Nel codice: `viewModel.stop`, `PanelView.#buildSimulationSection`.

- **Messaggio di errore**: avviso mostrato sotto i pulsanti quando un
  comando non è permesso. Scompare dopo 4 s.
  Nel codice: evento `"error"`, `PanelView.#showError`.

## Posizione iniziale

- **Scelta del punto sul globo**: modo di assegnare **Latitudine** e
  **Longitudine** della **Posizione iniziale** con un clic sinistro sul
  globo; la **Quota** non cambia. Si attiva con il pulsante "Posizione
  iniziale", che diventa "Annulla" finché il punto non è scelto. Il cursore
  diventa una croce, un clic nello spazio è ignorato e il trascinamento
  muove la telecamera come sempre. È permessa solo a t = 0: in pausa il
  pulsante mostra un **Messaggio di errore**, durante la simulazione non è
  attivo.
  Nel codice: `viewModel.togglePickMode`, `viewModel.pickStartPosition`.

## Controlli con maniglia

- **Controllo della posizione iniziale**: istanza del
  **Controllo cartesiano** che modifica la **Posizione iniziale**.
  I suoi parametri sono:
  - il **Punto controllato** è la **Posizione iniziale** della
    **Particella**;
  - la **Terna di riferimento** è la **Terna locale relativa**;
  - la **Unità della quota** è km e il **Passo della quota** è 10 km;
  - la **Dimensione della maniglia** è il raggio della **Sfera**;
  - la **Sezione del pannello** è "Posizione iniziale";
  - le **Etichette dei campi** sono mostrate;
  - la **Condizione di attivazione** è la simulazione ferma a t = 0 (non
    in pausa);
  - l'**Effetto della modifica** è il ritorno della simulazione a t = 0
    (**Reset**).

  **Latitudine** e **Longitudine** cambiano anche con la
  **Scelta del punto sul globo** e, all'avvio, con la posizione geografica
  del PC.
  Nel codice: `viewModel.startPositionControl` (`CartesianControl`),
  `particle.startPosition` (`ControlledPoint`), `particle.positionHandle`
  (`CartesianHandle`), `viewModel.editableAtStart`,
  `PanelView.#buildStartSection`.

- **Controllo della velocità relativa**: istanza del
  **Controllo sferico** che modifica la **Velocità iniziale** assegnata
  come **Velocità relativa**. I suoi parametri sono:
  - il **Vettore controllato** è la **Velocità relativa** della
    **Particella** a t = 0;
  - la **Terna di riferimento** è la **Terna locale relativa**;
  - la **Unità del modulo** è km/h e il **Passo del modulo** è 100 km/h;
  - la **Scala del vettore** è la distanza percorsa in 600 s a 1 km/h,
    come per la **Freccia della velocità relativa**;
  - la **Dimensione della maniglia** è il raggio della **Sfera**;
  - la **Sezione del pannello** è "Velocità iniziale", colonna "Relativa
    (ECEF)";
  - le **Etichette dei campi** sono mostrate;
  - la **Condizione di attivazione** è la simulazione ferma a t = 0 (non
    in pausa);
  - l'**Effetto della modifica** è il ritorno della simulazione a t = 0
    (**Reset**) e il ricalcolo della **Velocità assoluta**.

  Nel codice: `viewModel.velocityControls.ecef` (`SphericalControl`),
  `particle.velocity.ecef` (`ControlledVector`),
  `particle.velocityHandles.ecef` (`SphericalHandle`),
  `viewModel.editableAtStart`, `PanelView.#buildVelocitySection`.

- **Controllo della velocità assoluta**: istanza del
  **Controllo sferico** che modifica la **Velocità iniziale** assegnata
  come **Velocità assoluta**. Ha gli stessi parametri del
  **Controllo della velocità relativa**, tranne questi:
  - il **Vettore controllato** è la **Velocità assoluta** della
    **Particella** a t = 0;
  - la **Terna di riferimento** è la **Terna locale assoluta**;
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
  predefinita) e **Terra ellissoidale** ("Ellissoide"). Non è attiva
  durante la simulazione; in pausa la modifica provoca un **Reset**.
  Nel codice: `viewModel.setSphericalEarth`,
  `PanelView.#buildModelSection`.

## Visualizzazione

- **Caselle di visibilità**: mostrano o nascondono gli elementi della
  scena, nelle colonne "Assoluti (ECI)" e "Relativi (ECEF)":
  - "Terne": **Terna locale assoluta** e **Terna locale relativa**;
  - "Traiettoria": **Traiettoria assoluta** e **Traiettoria relativa**;
  - "Velocità": **Freccia della velocità assoluta** e
    **Freccia della velocità relativa**;
  - "Coriolis": **Freccia dell'accelerazione di Coriolis**, solo nella
    seconda colonna.

  All'avvio sono tutte selezionate. Sono attive anche durante la
  simulazione e agiscono solo sul disegno: una **Traiettoria** nascosta
  continua a essere registrata.
  Nel codice: `viewModel.visibility`, `viewModel.setVisibility`,
  `PanelView.#buildVisibilitySection`.

- **Scelta della telecamera**: scelta della **Telecamera attiva** tra
  **Telecamera ECI** (predefinita) e **Telecamera ECEF**.
  Nel codice: `viewModel.setCameraMode`,
  `PanelView.#buildVisibilitySection`.

## Stato

- **Riquadro di stato**: valori della **Particella** all'istante corrente,
  aggiornati durante la simulazione:
  - "Posizione": **Latitudine** e **Longitudine** [°];
  - "Tempo": **Tempo simulato** [s];
  - "Quota": **Quota** [km];
  - "Velocità ECEF" e "Velocità ECI": modulo della **Velocità relativa** e
    della **Velocità assoluta** [km/h];
  - "Coriolis ECEF": modulo della componente orizzontale
    dell'**Accelerazione di Coriolis** [m/s²].

  Nel codice: `viewModel.frame.status`, `PanelView.#showStatus`.

## Legenda

- **Legenda**: colori di traiettorie e velocità relative (verde) e assolute
  (rosso), dell'accelerazione di Coriolis (giallo) e dell'asse di rotazione
  (viola).
  Nel codice: `PALETTE`, `PanelView.#buildLegendSection`.

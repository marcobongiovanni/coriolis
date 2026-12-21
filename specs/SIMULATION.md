# Simulazione

Definizioni relative alla simulazione: tempo, particelle, condizioni iniziali
e reset. I termini in grassetto rimandano alla loro definizione, in questo
file, in quelli della scena (SCENE.md) e del pannello (USER_PANEL.md) o tra le
definizioni globali (GLOBAL.md). Dove esiste, è indicato l'elemento
corrispondente nel codice.

## Definizioni

- **Tempo simulato**: secondi trascorsi da t = 0 nella simulazione. Lo
  fornisce l'**Orologio utente** o, per la certificazione, l'**Orologio di
  test**.
  Nel codice: `SimulationClock.seconds`, `simulation.time`.

- **Orologio utente**: orologio predefinito del **Tempo simulato**, che
  scorre 600 volte più veloce del tempo reale mentre la simulazione è in
  corso.
  Nel codice: `CesiumSimulationClock`, `TIME_SCALE`.

- **Orologio di test**: orologio del **Tempo simulato** per la
  certificazione. Si sceglie aprendo l'app con "?clock=test" in fondo
  all'indirizzo; senza, vale l'**Orologio utente**. Il **Tempo simulato**
  non scorre da solo: avanza solo con il **Comando di avanzamento**, a
  scatti di 10 s (**Scatto di test**), e l'ultimo scatto è più corto se
  serve. A ogni scatto la simulazione si aggiorna come a ogni scatto
  dell'**Orologio utente**: la **Traiettoria** riceve un punto e la scena e
  il **Riquadro di stato** mostrano lo stato raggiunto alla fine. Il moto
  rispetta la stessa **Precisione del volo** dell'**Orologio utente**.
  Nel codice: `TestSimulationClock`, scelto in `main.ts`.

- **Scatto di test**: intervallo di 10 s di **Tempo simulato** con cui
  avanza l'**Orologio di test**.
  Nel codice: `TEST_STEP`, `TestSimulationClock.advance`.

- **Insieme delle particelle**: ogni **Particella** presente nella
  simulazione. All'avvio è vuoto; si modifica con il
  **Controllo delle particelle**. Le particelle hanno in comune la
  **Terra** e il **Tempo simulato** e non interagiscono tra loro: possono
  attraversarsi e sovrapporsi.
  Nel codice: `simulation.particles`.

- **Particella selezionata**: **Particella** dell'**Insieme delle particelle**
  a cui si riferiscono i controlli della posizione e della velocità, le
  **Caselle di visibilità** e il **Riquadro di stato**. Si può cambiare in
  ogni momento, anche durante la simulazione.
  Nel codice: `viewModel.particlesControl.selectedId`.

- **Condizioni iniziali**: tipo di **Superficie terrestre**
  (**Terra sferica** o **Terra ellissoidale**, ciascuna con la propria
  gravità), **Insieme delle particelle** e, per ogni **Particella**,
  **Posizione iniziale** e **Velocità iniziale**. Il tipo di
  **Superficie terrestre** si può modificare a simulazione ferma o in pausa,
  le altre condizioni solo a simulazione ferma a t = 0. Ogni modifica
  ha effetto subito: la simulazione torna a t = 0 (**Reset**).
  Nel codice: `viewModel.editable`, `viewModel.editableAtStart`.

- **Reset**: ritorno a t = 0 con le **Condizioni iniziali** correnti
  (pulsante Stop, oppure modifica di una delle **Condizioni iniziali**).
  Fa ripartire ogni **Traiettoria**, non toglie nessuna **Particella** e
  non sposta le telecamere.
  Nel codice: `simulation.reset`, `viewModel.stop`.

- **Velocità iniziale**: velocità della **Particella** a t = 0. Si può
  assegnare come **Velocità assoluta** o come **Velocità relativa**,
  entrambe con modulo [km/h], **Azimuth** [°] ed **Elevazione** [°]
  riferiti alla **Terna locale** nella **Posizione iniziale**. Quando
  cambiano le altre **Condizioni iniziali**, la velocità modificata per
  ultima resta invariata e l'altra viene ricalcolata. Se nessuna delle due è
  stata modificata, resta invariata la **Velocità relativa**.
  Nel codice: `particle.velocity.eci` (assoluta), `particle.velocity.ecef`
  (relativa), `particle.velocityMaster` (l'ultima modificata),
  `particle.initial.velocity`.

- **Posizione iniziale**: posizione della **Particella** a t = 0, data
  da **Latitudine**, **Longitudine** e **Quota** rispetto alla
  **Superficie terrestre**. La **Quota** non può essere negativa. Con la
  **Terra sferica** il punto dell'**Ellissoide WGS84** con quella
  **Latitudine** e **Longitudine** viene proiettato radialmente sulla
  sfera e la **Quota** si misura lungo il raggio. Ai poli
  (**Latitudine** = ±90°) la **Longitudine** non si può modificare. Non è
  disegnata nella scena.
  Nel codice: `particle.startPosition`.

- **Posizione predefinita**: **Posizione iniziale** della **Particella** che
  si aggiunge quando l'**Insieme delle particelle** è vuoto. Ha
  **Quota** = 0 e **Latitudine** e **Longitudine** del PC, chieste al browser
  all'avvio; finché non sono disponibili valgono 45° e 7.1°. Se arrivano
  dopo l'aggiunta della prima **Particella**, anche questa viene spostata,
  purché sia l'unica, non provenga da un file, l'utente non ne abbia
  cambiato la **Posizione iniziale** e la simulazione sia ferma a t = 0.
  Nel codice: `simulation.defaultPosition`,
  `viewModel.locateStartPosition`.

- **Scivolamento**: moto di una **Particella** appoggiata alla
  **Superficie terrestre**. Inizia quando la **Quota** è 0 e la
  **Velocità assoluta** non ha componente lungo la **Normale locale**, per
  esempio a t = 0 con **Quota** = 0 ed **Elevazione** = 0°. La
  **Particella** resta sulla **Superficie terrestre** senza rimbalzare e
  la sua velocità resta orizzontale. Non c'è attrito: della gravità agisce
  solo la componente tangente alla **Superficie terrestre**. Lo
  scivolamento termina con il **Distacco**.
  Nel codice: `Simulation.#isResting`, `Simulation.#slideStep`.

- **Distacco**: fine dello **Scivolamento**. Avviene quando la
  **Velocità assoluta** è così alta che la gravità non basta più a far
  seguire alla **Particella** la curvatura della **Superficie terrestre**
  (circa 7.9 km/s, cioè 28500 km/h). Da quel momento la **Particella** si
  muove nello spazio, soggetta solo alla gravità, e può rimbalzare.
  Nel codice: `Simulation.#step`.

- **Precisione del volo**: scarto ammesso tra il moto di una **Particella**
  che non è in **Scivolamento** e quello previsto dalla sola gravità, con i
  rimbalzi, per quanto piccoli e frequenti:
  - fino a 2700 s di **Tempo simulato** (circa mezza orbita radente):
    ±0.02° in **Latitudine**, ±0.02° in **Longitudine** moltiplicata per il
    coseno della **Latitudine**, ±0.2 km in **Quota** e ±2 km/h nei moduli
    della **Velocità assoluta** e della **Velocità relativa**;
  - oltre, posizione e velocità non hanno un limite di scarto, perché un moto
    radente amplifica errori di pochi metri. Restano però costanti, entro
    l'arrotondamento dei valori del **Riquadro di stato**, l'energia
    meccanica e la componente del momento angolare lungo l'**Asse polare**,
    entrambe in **ECI**, e la **Quota** non è mai negativa.

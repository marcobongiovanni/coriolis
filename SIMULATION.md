# Simulazione

Definizioni relative alla simulazione: tempo, condizioni iniziali e
reset. I termini in grassetto rimandano alla loro definizione, in questo
file, in quello della scena (SCENE.md) o tra le definizioni globali
(GLOBAL.md). Dove esiste, è indicato l'elemento corrispondente nel codice.

## Definizioni

- **Tempo simulato**: secondi trascorsi da t = 0 nella simulazione.
  Scorre 600 volte più veloce del tempo reale.
  Nel codice: `simulation.time`, `TIME_SCALE`.

- **Condizioni iniziali**: tipo di **Superficie terrestre**
  (**Terra sferica** o **Terra ellissoidale**, ciascuna con la propria
  gravità), **Posizione iniziale** e **Velocità iniziale**. Si possono
  modificare solo a simulazione in pausa o ferma; la **Posizione iniziale** e la
  **Velocità iniziale** solo a simulazione ferma a t = 0. Ogni modifica
  ha effetto subito: la simulazione torna a t = 0 (**Reset**).
  Nel codice: `viewModel.editable`, `viewModel.editableAtStart`.

- **Reset**: ritorno a t = 0 con le **Condizioni iniziali** correnti
  (pulsante Stop, oppure modifica di una delle **Condizioni iniziali**).
  Fa ripartire ogni **Traiettoria** e non sposta le telecamere.
  Nel codice: `simulation.reset`, `viewModel.stop`.

- **Velocità iniziale**: velocità della **Particella** a t = 0. Si può
  assegnare come **Velocità assoluta** o come **Velocità relativa**,
  entrambe con modulo [km/h], **Azimuth** [°] ed **Elevazione** [°]
  riferiti alla **Terna locale** al **Centro della sfera**. Quando
  cambiano le altre **Condizioni iniziali** resta invariata l'ultima delle
  due che è stata modificata (all'avvio la **Velocità relativa**) e
  l'altra viene ricalcolata.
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

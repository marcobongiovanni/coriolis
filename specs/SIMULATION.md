# Simulazione

Definizioni relative alla simulazione: tempo, particelle, condizioni iniziali
e reset. I termini in grassetto rimandano alla loro definizione, in questo
file, in quelli della scena (SCENE.md) e del pannello (USER_PANEL.md) o tra le
definizioni globali (GLOBAL.md). Dove esiste, è indicato l'elemento
corrispondente nel codice.

## Definizioni

- **Tempo simulato**: secondi trascorsi da t = 0 nella simulazione. Lo
  fornisce l'**Orologio utente** o, per la certificazione, l'**Orologio di
  test**. A t = 0 il sistema **ECEF** coincide con **ECI**.
  Nel codice: `SimulationClock.seconds`, `simulation.time`.

- **Stato della simulazione**: la simulazione può essere:
  - *ferma*: a t = 0, dopo l'avvio dell'app o dopo un **Reset**;
  - *in corso*: il **Tempo simulato** avanza da solo;
  - *in pausa*: a t > 0, con il **Tempo simulato** fermo.

  "Non in corso" vuol dire ferma o in pausa.
  Nel codice: `viewModel.running`, `viewModel.editable` (non in corso),
  `viewModel.editableAtStart` (ferma), `viewModel.canStop` (in pausa).

- **Orologio utente**: orologio predefinito del **Tempo simulato**, che
  scorre 600 volte più veloce del tempo reale mentre la simulazione è in
  corso. Se la pagina smette di essere visibile (scheda nascosta o finestra
  ridotta a icona) la simulazione in corso va in pausa. Quando la pagina
  torna visibile la simulazione resta in pausa: il tempo trascorso non viene
  recuperato e si riparte con il **Pulsante di avvio e pausa**. Lo stesso
  vale se il computer va in sospensione con la simulazione in corso, anche se
  la pagina è visibile: al risveglio la simulazione è in pausa, con il
  **Tempo simulato** raggiunto prima della sospensione. Vale come sospensione
  ogni interruzione dell'aggiornamento della scena più lunga di 5 s di tempo
  reale.
  Nel codice: `CesiumSimulationClock`, `MAX_INTERRUPTION`, `TIME_SCALE`,
  `BrowserPageVisibilityService`, `SimulationViewModel.#pause`.

- **Orologio di test**: orologio del **Tempo simulato** per la
  certificazione. Si sceglie aprendo l'app con "?clock=test" in fondo
  all'indirizzo; senza, vale l'**Orologio utente**. Il **Tempo simulato**
  non scorre da solo: avanza solo con il **Comando di avanzamento**, a
  scatti di 10 s (**Scatto di test**); se l'avanzamento non è un multiplo di
  10 s, l'ultimo scatto copre il resto. A ogni scatto la posizione raggiunta
  è registrata nella **Traiettoria**, con la distanza minima indicata nella
  sua definizione, e la scena e il **Riquadro di stato** mostrano lo stato
  raggiunto alla fine dello scatto, come con l'**Orologio utente**. Il moto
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

- **Condizioni iniziali**: modello di **Terra** (**Terra sferica** o
  **Terra ellissoidale**), **Insieme delle particelle** e, per ogni
  **Particella**, **Posizione iniziale** e **Velocità iniziale**. Il modello
  di **Terra** si può modificare a simulazione ferma o in pausa, le altre
  condizioni solo a simulazione ferma. Ogni modifica ha effetto subito: la
  simulazione torna a t = 0 (**Reset**).
  Nel codice: `viewModel.editable`, `viewModel.editableAtStart`.

- **Reset**: ritorno a t = 0 con le **Condizioni iniziali** correnti
  (**Pulsante di stop**, oppure modifica di una delle
  **Condizioni iniziali**).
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
  **Superficie terrestre**. La **Quota** non può essere negativa. Ai poli
  (**Latitudine** = ±90°) la **Longitudine** non si può modificare, come in
  ogni **Controllo cartesiano**. Non è disegnata nella scena.
  Nel codice: `particle.startPosition`.

- **Posizione del PC**: **Latitudine** e **Longitudine** del PC, chieste al
  browser all'avvio. Può non arrivare mai (permesso negato o non
  disponibile).

- **Posizione predefinita**: **Posizione iniziale** della **Particella** che
  si aggiunge quando l'**Insieme delle particelle** è vuoto. Ha
  **Quota** = 0 e **Latitudine** e **Longitudine** della **Posizione del PC**;
  finché questa non è disponibile valgono 45° e 7.1°. Se arriva dopo
  l'aggiunta della prima **Particella**, anche questa viene spostata,
  purché sia l'unica, non provenga da un file, si trovi ancora nella
  **Posizione predefinita** e la simulazione sia ferma.
  Nel codice: `simulation.defaultPosition`,
  `viewModel.locateStartPosition`.

- **Scivolamento**: moto di una **Particella** appoggiata alla
  **Superficie terrestre**. Inizia quando la **Quota** è 0 e la
  **Velocità assoluta** non ha componente lungo la **Normale locale**, per
  esempio a t = 0 con **Quota** = 0 ed **Elevazione** = 0°. La
  **Particella** resta sulla **Superficie terrestre** senza rimbalzare e
  la sua velocità resta orizzontale. Non c'è attrito: della gravità agisce
  solo la componente tangente alla **Superficie terrestre**. Durante lo
  scivolamento il **Riquadro di stato** mostra **Quota** = 0.0 km. Lo
  scivolamento termina con il **Distacco**. Lo scarto ammesso è quello della
  **Precisione del volo**.
  Nel codice: `Simulation.#isResting`, `Simulation.#slideStep`.

- **Distacco**: fine dello **Scivolamento**. Avviene quando la
  **Velocità assoluta** supera la **Soglia del distacco**, valutata in ogni
  istante nel punto e nella direzione del moto correnti della
  **Particella**. Da quel momento la **Particella** si muove nello spazio,
  soggetta solo alla gravità, e può rimbalzare.
  Nel codice: `Simulation.#step`.

- **Soglia del distacco**: **Velocità assoluta** oltre la quale la gravità
  non basta a far seguire alla **Particella** la curvatura della
  **Superficie terrestre** nella direzione del moto. Vale
  v = √(g_n · ρ), dove g_n è la componente della gravità della **Terra**
  lungo la **Normale locale**, verso l'interno, e ρ è il raggio di curvatura
  della **Superficie terrestre** nella direzione del moto. La tolleranza è
  ±2 km/h.
  - Con la **Terra sferica** non dipende dal punto né dalla direzione:
    28475 km/h (7.910 km/s), la velocità dell'orbita circolare radente.
  - Con la **Terra ellissoidale** dipende dalla **Latitudine** φ e
    dall'**Azimuth** Az del moto, cioè l'**Azimuth** della
    **Velocità assoluta** della **Particella** nella **Terna locale**, con:

    ```
    1/ρ = cos²Az / M + sin²Az / N
    M = a·(1 − e²) / (1 − e²·sin²φ)^(3/2)
    N = a / (1 − e²·sin²φ)^(1/2)
    ```

    dove a ed e² sono le costanti dell'**Ellissoide WGS84**. Va da
    28387 km/h (equatore, verso Nord o Sud) a 28556 km/h (poli). Alcuni
    valori, in km/h:

    | Latitudine | Est o Ovest | Nord o Sud |
    |-----------:|------------:|-----------:|
    | 0°         | 28482.5     | 28387.0    |
    | 30°        | 28500.9     | 28429.1    |
    | 45°        | 28519.3     | 28471.4    |
    | 60°        | 28537.9     | 28513.8    |
    | 90°        | 28556.4     | 28556.4    |

    Sulla **Terra ellissoidale** la gravità ha anche una componente
    tangente alla **Superficie terrestre**, diretta verso il polo più
    vicino: durante lo **Scivolamento** la velocità e la soglia cambiano, e
    il **Distacco** può avvenire anche dopo l'inizio dello
    **Scivolamento**.

  Nel codice: `Simulation.#step`.

- **Precisione del volo**: scarto ammesso tra il moto di una **Particella**
  e quello previsto dalla sola gravità, con i rimbalzi, per quanto piccoli e
  frequenti. Vale anche durante lo **Scivolamento**, dove il moto previsto è
  quello descritto nella sua definizione, e dopo il **Distacco**:
  - fino a 2700 s di **Tempo simulato** (circa mezza orbita radente):
    ±0.02° in **Latitudine**, ±0.02° in **Longitudine** moltiplicata per il
    coseno della **Latitudine**, ±0.2 km in **Quota** e ±2 km/h nei moduli
    della **Velocità assoluta** e della **Velocità relativa**. Nei rimbalzi
    alti meno di 10 m la componente verticale della velocità può avere in
    modulo qualsiasi valore tra 0 e quello dell'urto: i moduli della
    **Velocità assoluta** e della **Velocità relativa** possono variare di
    conseguenza, con la stessa tolleranza. Lo stesso vale per i rimbalzi di
    qualsiasi altezza se, con il **Comando di avanzamento**, si ripete una
    sequenza di durate diverse;
  - oltre, posizione e velocità non hanno un limite di scarto, perché un moto
    radente amplifica errori di pochi metri. Restano però costanti, per unità
    di massa e in **ECI**, l'energia meccanica, con uno scarto massimo di
    1600 J/kg, e la componente del momento angolare lungo l'**Asse polare**,
    con uno scarto massimo di 3·10⁷ m²/s. La **Quota** non è mai negativa.
    L'energia meccanica e il momento angolare non sono mostrati dall'app: questa
    condizione si verifica solo con i test automatici e il certificatore non
    la verifica dall'esterno. La **Quota** non negativa si verifica invece
    nel **Riquadro di stato**.

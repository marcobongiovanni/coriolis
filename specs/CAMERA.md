# Telecamere

Definizioni relative alle telecamere: telecamere della scena, posa e
comandi del mouse con cui l'utente le muove. I termini in grassetto
rimandano alla loro definizione, in questo file, in quelli della scena
(SCENE.md) e della simulazione (SIMULATION.md) o tra le definizioni
globali (GLOBAL.md). Dove esiste, è indicato l'elemento corrispondente nel
codice.

## Definizioni

- **Telecamera ECI**: telecamera ferma in **ECI**. Conserva la propria
  **Posa**, indipendente da quella della **Telecamera ECEF**, nel sistema
  di coordinate di **World**. Non è un **Nodo di scena**.
  Nel codice: `Camera`.

- **Telecamera ECEF**: telecamera ferma in **ECEF**. Conserva la propria
  **Posa**, indipendente da quella della **Telecamera ECI**, nel sistema
  di coordinate del **Nodo Terra**. Non è un **Nodo di scena**.
  Nel codice: `Camera`.

- **Telecamera attiva**: telecamera mostrata, scelta nel pannello tra
  **Telecamera ECI** e **Telecamera ECEF**. Si può cambiare anche durante
  la simulazione.
  Nel codice: `viewModel.cameraMode`.

- **Posa**: posizione, direzione di vista e vettore Up di una
  telecamera.

- **Asse orizzontale**: retta passante per il **Centro della Terra** e
  parallela al lato orizzontale dello schermo. E' sempre perpendicolare
  all'**Asse polare**: i comandi del mouse non inclinano mai la scena di
  lato.

- **Inquadratura iniziale**: **Posa** che dipende dal
  **Centro della sfera** di una **Particella** posta nella
  **Posizione predefinita** a t = 0. La telecamera guarda da
  **Azimuth** = 150° ed **Elevazione** = 45° nella
  **Terna locale** con origine in quel **Centro della sfera**. Il vettore Up
  è rivolto verso Nord, nel piano formato dalla direzione di vista e dalla
  direzione dell'**Asse polare**. Il **Globo** è centrato in orizzontale e
  occupa il 95%
  della larghezza della vista. Il **Centro della sfera** è a metà altezza.
  Non dipende dalle particelle presenti nella scena.
  Si applica solo alle telecamere non ancora spostate dall'utente, anche
  quando arriva la **Posizione del PC**. Non si ricalcola quando cambiano il
  modello di **Terra** o la dimensione della finestra.
  Nel codice: `startPositionFraming`, `Camera.frameStartPosition`.

## Comandi

Tutti i comandi agiscono sulla **Telecamera attiva**. Il comando di un
trascinamento è scelto quando si preme il tasto del mouse e non cambia
fino al rilascio.

Le rotazioni della scena sono apparenti: è la telecamera che gira attorno
alla **Terra**, nel verso opposto. La simulazione non cambia.

- **Rotazione orizzontale**: rotazione della scena attorno
  all'**Asse polare**. Si ottiene trascinando a destra o a sinistra con il
  tasto sinistro del mouse. La scena segue il mouse.
  Nel codice: `CameraRig`.

- **Rotazione verticale**: rotazione della scena attorno
  all'**Asse orizzontale**. Si ottiene trascinando in alto o in basso con
  il tasto sinistro del mouse. La scena segue il mouse. Si ferma quando la
  direzione di vista diventa parallela all'**Asse polare**: oltre, la scena
  apparirebbe capovolta.
  Nel codice: `CameraRig`.

- **Velocità di rotazione**: angolo di cui ruota la scena per ogni pixel
  percorso dal mouse, uguale per la **Rotazione orizzontale** e la
  **Rotazione verticale**. E' la lunghezza che corrisponde a un pixel a una
  distanza di riferimento dalla telecamera, divisa per
  `EQUATORIAL_RADIUS`. La distanza di riferimento è:
  - se si è premuto su un punto della **Terra**, la profondità di quel
    punto, cioè la sua distanza dalla telecamera misurata lungo la direzione
    di vista (non in linea retta);
  - se si è premuto nello spazio, la distanza in linea retta tra la
    telecamera e il **Centro della Terra**.

  Da vicino la rotazione è quindi più lenta.

- **Inerzia**: proseguimento della **Rotazione orizzontale** e della
  **Rotazione verticale** dopo il rilascio del tasto del mouse. La scena
  continua a ruotare con la velocità che aveva il mouse al rilascio, cioè
  la media dei suoi spostamenti negli ultimi 0.1 s, che è nulla se il mouse
  era fermo. Sotto 50 pixel/s non c'è inerzia. La velocità poi si dimezza
  ogni 0.3 s e il moto si arresta sotto 1 pixel/s. Si interrompe premendo nella scena, con lo zoom o cambiando
  la **Telecamera attiva**. Il **Pan** e lo zoom non hanno inerzia.
  Nel codice: `CameraRig` (`#coast`).

- **Pan**: spostamento della **Telecamera attiva** parallelo allo schermo,
  che si ottiene trascinando con il tasto sinistro e Ctrl. Non cambia
  l'orientamento della telecamera: il punto su cui si è premuto segue il
  mouse. Dopo un pan le rotazioni avvengono ancora attorno a rette
  passanti per il **Centro della Terra**.
  Nel codice: `CameraRig`.

- **Zoom con la rotella**: avvicinamento (rotella in avanti) o
  allontanamento (indietro) della **Telecamera attiva** lungo il raggio
  che passa per il mouse, senza cambiarne l'orientamento: il punto sotto
  il mouse resta fermo sullo schermo. A ogni scatto di 100 pixel della
  rotella la distanza da quel punto diventa 0.8 volte quella di prima (in
  avanti) o 1/0.8 volte (indietro). Se il mouse è nello spazio, il punto di
  riferimento è il punto del raggio del mouse più vicino al
  **Centro della Terra**. Non c'è una distanza massima; avvicinandosi, la
  telecamera non raggiunge mai la superficie.
  Nel codice: `CameraRig` (`#zoomTowards`).

- **Comandi touch**: su uno schermo touch il trascinamento con un dito
  equivale a quello con il tasto sinistro del mouse. Il pizzico avvicina o
  allontana la telecamera come lo **Zoom con la rotella**, rispetto al punto
  a metà tra le due dita: la distanza da quel punto varia in modo inverso
  alla distanza tra le dita, quindi con le dita a distanza doppia si
  dimezza.

Non ci sono altri comandi: quelli predefiniti di Cesium sono disattivati.
Il pannello di aiuto che li descrive non è mostrato (vedi SCENE.md,
"Elementi di Cesium non mostrati").
Nel codice: `CameraRig` (`disableCesiumControls`), opzioni del `Viewer` in
`main.ts`.

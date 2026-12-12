# Telecamere

Definizioni relative alle telecamere: telecamere della scena, posa e
comandi del mouse con cui l'utente le muove. I termini in grassetto
rimandano alla loro definizione, in questo file, in quelli della scena
(SCENE.md) e della simulazione (SIMULATION.md) o tra le definizioni
globali (GLOBAL.md). Dove esiste, è indicato l'elemento corrispondente nel
codice.

## Definizioni

- **Telecamera ECI**: telecamera ferma in **ECI**. Conserva la propria
  **Posa**, indipendente da quella della **Telecamera ECEF**. Figlia di
  **World**.
  Nel codice: `Camera`, `simulation.cameras.eci`.

- **Telecamera ECEF**: telecamera ferma in **ECEF**. Conserva la propria
  **Posa**, indipendente da quella della **Telecamera ECI**. Figlia del
  **Nodo Terra**.
  Nel codice: `Camera`, `simulation.cameras.ecef`.

- **Telecamera attiva**: telecamera mostrata, scelta nel pannello tra
  **Telecamera ECI** e **Telecamera ECEF**. Si può cambiare anche durante
  la simulazione.
  Nel codice: `viewModel.cameraMode`.

- **Posa**: posizione, direzione di vista e vettore Up di una
  telecamera.

- **Inquadratura iniziale**: **Posa** che guarda il
  **Centro della sfera** di una **Particella** posta nella
  **Posizione predefinita** a t = 0, da **Azimuth** = 150° ed
  **Elevazione** = 45° nella sua **Terna locale relativa**, senza rollio.
  Non dipende dalle particelle presenti nella scena. La distanza è quella
  per cui il globo occupa il 95% della larghezza della vista.
  Si applica solo alle telecamere non ancora spostate dall'utente, anche
  quando arriva la posizione geografica del PC.
  Nel codice: `startPositionFraming`, `Camera.frameStartPosition`.

## Comandi

- **Pan**: spostamento laterale della **Telecamera attiva**, con Shift e
  trascinamento con il tasto destro del mouse.
  Nel codice: `CameraRig`.

- **Zoom con la rotella**: avvicinamento (rotella in avanti) o
  allontanamento (indietro) della **Telecamera attiva** lungo il raggio
  che passa per il mouse, senza cambiarne l'orientamento: il punto sotto
  il mouse resta fermo sullo schermo. A ogni scatto la distanza da quel
  punto diventa 0.8 volte quella di prima (in avanti) o 1/0.8 volte
  (indietro).
  Nel codice: `CameraRig` (`#zoomTowards`).

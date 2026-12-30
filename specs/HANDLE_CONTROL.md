# Controllo con maniglia

Specifiche comuni ai controlli generici che modificano una grandezza con
i campi numerici del pannello e con una maniglia nella scena. I tipi di
controllo sono due, descritti in CARTESIAN_CONTROL.md (punto) e in
SPHERICAL_CONTROL.md (vettore): ognuno aggiunge solo ciò che lo
distingue. I termini in grassetto rimandano alla loro definizione, che
può essere in questo file o altrove.
Le definizioni della sezione 'Interfaccia' sono visibili all'esterno del
file. Quelle delle sezioni 'Pannello' e 'Scena' sono visibili solo in
CARTESIAN_CONTROL.md e SPHERICAL_CONTROL.md.

## Interfaccia

### Controllo

- **Controllo con maniglia**: insieme di tre campi numerici del pannello,
  uno per ogni coordinata di una **Grandezza controllata**, che si può
  modificare anche con la **Maniglia** associata. Può essere un
  **Controllo cartesiano** o un **Controllo sferico**. Un'istanza del
  controllo è definita dai parametri elencati sotto e da quelli del suo
  tipo, e può prevedere altri modi di modificare la
  **Grandezza controllata**.
  Nel codice: `HandleControl`.

- **Maniglia**: insieme di tre figure nella scena grafica, una per ogni
  coordinata, che modifica la **Grandezza controllata** attraverso il
  trascinamento con il mouse. Può essere una **Maniglia cartesiana** o una
  **Maniglia sferica**.
  Nel codice: `ControlHandle`, `HandleView`.

### Parametri di un'istanza

- **Grandezza controllata**: grandezza di cui un
  **Controllo con maniglia** legge e modifica le coordinate. È un
  **Punto controllato** o un **Vettore controllato**.
  Nel codice: `ValidatedQuantity`.

- **Terna di riferimento**: **Terna locale** che determina posizione e
  orientamento della **Maniglia**. La **Maniglia** non è un
  **Nodo di scena**: ha la posa di questa terna.

- **Dimensione della maniglia**: lunghezza da cui dipendono le dimensioni
  della **Maniglia**.

- **Sezione del pannello**: sezione del pannello che contiene i tre
  campi.

- **Etichette dei campi**: indica se i campi mostrano le proprie
  etichette. Un'istanza affiancata a un'altra può non mostrarle: valgono
  quelle dell'altra, sulla stessa riga.

- **Condizione di attivazione**: condizione in cui i campi sono attivi,
  cioè modificabili.

- **Effetto della modifica**: conseguenza sull'applicazione di ogni
  modifica della **Grandezza controllata**.

## Pannello

Ogni campo modifica una sola coordinata della **Grandezza controllata**.
Il suo intervallo di valori può essere:
- limitato: un valore esterno è portato all'estremo più vicino;
- circolare: superato uno dei due estremi, si riparte dall'altro.

Un valore scritto ha effetto subito, a ogni tasto. Un valore che non è un
numero finito, come un campo vuoto, è ignorato: la coordinata conserva il
valore precedente, che il campo torna a mostrare con Invio o quando perde il
focus.

Ogni campo mostra il valore con al massimo 3 cifre decimali, senza zeri
finali. L'arrotondamento riguarda solo ciò che è mostrato: la coordinata
conserva le altre cifre. In un intervallo circolare un valore che,
arrotondato alle cifre mostrate, è uguale all'estremo superiore è mostrato
come estremo inferiore.

Le frecce del campo portano il valore al multiplo del passo successivo o
precedente: con passo 1, da 7.1 si passa a 8 o a 7. Partono dal valore
mostrato: se la coordinata è 12.0004 il campo mostra 12, e la freccia giù
porta a 11.

Se la **Grandezza controllata** non esiste, i campi sono vuoti e non attivi.

## Scena

- **Modalità**: modo di funzionamento della **Maniglia** che modifica una
  sola coordinata della **Grandezza controllata**. Ogni coordinata ha la
  propria **Modalità**, con una propria figura. Una **Modalità** si attiva
  quando il campo corrispondente riceve il focus.

- **Punto di incrocio**: punto in cui si incrociano le tre figure della
  **Maniglia**.

- **Curva di trascinamento**: curva lungo cui si sposta il
  **Punto di incrocio** in una **Modalità**. È fissata quando si preme il
  tasto del mouse.

- **Aspetto**: le figure sono una rossa, una verde e una blu, con raggio
  della sezione pari ad 1/6 della **Dimensione della maniglia**. La figura
  della **Modalità** attiva è opaca, le altre due sono semitrasparenti
  (opacità 0.2).

- **Visibilità**: la **Maniglia** è visibile finché uno dei campi ha il
  focus. Se ci sono più istanze, si vede quindi una sola **Maniglia**: quella
  dell'istanza che ha il focus. Non si vede quando i campi non sono attivi
  e quando le figure non hanno estensione. Un click nella scena non toglie
  il focus al controllo.

- **Trascinamento**: il trascinamento con il tasto sinistro del mouse
  modifica la coordinata se parte sulla figura della **Modalità** attiva. La
  pressione su una figura non attiva ne attiva la **Modalità** e porta il
  focus sul campo corrispondente: proseguendo senza rilasciare il tasto non
  si muove nulla, e per trascinare la figura serve una nuova pressione. Se la
  **Modalità** non si può attivare, la pressione non ha effetto. Un
  trascinamento che parte fuori dalle figure muove la telecamera. Dove più
  figure si sovrappongono, ha la precedenza quella della **Modalità** attiva.
  Dove un altro oggetto della scena copre una figura, anche se la lascia
  intravedere, la pressione vale per quell'oggetto: conta solo la parte
  scoperta della figura. Il
  trascinamento segue il punto della **Curva di trascinamento** più vicino
  al mouse, che può trovarsi ovunque. La coordinata varia con continuità
  in base allo spostamento lungo la curva dal punto in cui si è premuto:
  l'angolo percorso su un cerchio (anche oltre un giro completo) o la
  distanza percorsa su una retta. Valgono gli stessi limiti del campo, che
  riflette il valore durante il trascinamento. Se la curva è una retta
  vista di punta o un cerchio ridotto a un punto, il valore resta fermo.

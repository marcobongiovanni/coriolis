# Controllo cartesiano

Specifiche del controllo generico che modifica latitudine, longitudine e
quota di un punto dato rispetto alla Terra: campi numerici del pannello e
maniglia nella scena. Ciò che è comune al controllo sferico è descritto
in HANDLE_CONTROL.md. Le istanze del controllo usate dall'applicazione
sono descritte in USER_PANEL.md. I termini in grassetto rimandano alla
loro definizione, che può essere in questo file o altrove.
Tutte le definizioni fornite in questo file hanno scope locale al file
stesso, ad eccezione di quelle della sezione 'Interfaccia', che sono
visibili all'esterno del file.

## Interfaccia

### Controllo

- **Controllo cartesiano**: **Controllo con maniglia** che modifica
  **Latitudine**, **Longitudine** e **Quota** di un **Punto controllato**.
  I suoi campi sono **Controllo di latitudine**,
  **Controllo di longitudine** e **Controllo di quota**.
  Nel codice: `CartesianControl`.

- **Maniglia cartesiana**: **Maniglia** di un **Controllo cartesiano**.
  Nel codice: `CartesianHandle`.

### Parametri di un'istanza

Oltre a quelli comuni a ogni **Controllo con maniglia**:

- **Punto controllato**: **Punto geografico** modificato da un
  **Controllo cartesiano**, che ne legge e ne modifica **Latitudine**,
  **Longitudine** e **Quota** rispetto alla **Superficie terrestre**.
  L'origine della **Terna di riferimento** è il punto stesso o un punto
  solidale con esso.
  Nel codice: `GeographicPoint`.

- **Unità della quota**: unità di misura in cui è espressa la **Quota**
  del **Punto controllato** nel pannello.

- **Passo della quota**: incremento del **Controllo di quota**, espresso
  nella **Unità della quota**.

- **Quota minima**: valore minimo della **Quota** del **Punto controllato**,
  espresso nella **Unità della quota**.
  Nel codice: `CartesianControl.minAltitude`.

## Pannello

I nomi tra virgolette sono le etichette dei campi.

- **Controllo di latitudine**: campo numerico ("Latitudine [°]") che
  modifica la **Latitudine** del **Punto controllato**. Intervallo
  limitato [-90°, +90°], passo 1°.

- **Controllo di longitudine**: campo numerico ("Longitudine [°]") che
  modifica la **Longitudine** del **Punto controllato**. Intervallo
  circolare [0°, 360°), passo 1°.

- **Controllo di quota**: campo numerico ("Quota", seguito dalla
  **Unità della quota** tra parentesi quadre) che modifica la **Quota**
  del **Punto controllato**. Intervallo limitato [**Quota minima**, +∞),
  passo pari al **Passo della quota**.

Caso particolare: ai poli (**Latitudine** = ±90°) il
**Controllo di longitudine** non è attivo e la **Modalità longitudine** non si
può attivare. La sua figura resta visibile e semitrasparente. La
**Longitudine** conserva il suo valore.

## Scena

Il **Punto di incrocio** della **Maniglia cartesiana** è l'origine della
**Terna di riferimento**. Le figure sono tre cilindri con centro nel
**Punto di incrocio** e lunghezza pari al quadruplo della
**Dimensione della maniglia**.

Per ogni **Modalità** sono indicate la figura, la
**Curva di trascinamento** (curva) e la variazione della coordinata:

- **Modalità longitudine**: **Modalità** che modifica la **Longitudine**.
  - Figura: cilindro rosso, parallelo all'asse X della
    **Terna di riferimento**.
  - Curva: parallelo del **Punto di incrocio**, cioè cerchio con centro
    sull'**Asse polare** e perpendicolare ad esso.
  - Variazione: angolo percorso sul cerchio, positivo verso Est.

- **Modalità latitudine**: **Modalità** che modifica la **Latitudine**.
  - Figura: cilindro verde, parallelo all'asse Y della
    **Terna di riferimento**.
  - Curva: cerchio con centro nel **Centro della Terra** che passa per il
    **Punto di incrocio** nella direzione dell'asse Y.
  - Variazione: la variazione della **Latitudine** è uguale all'angolo
    percorso sul cerchio, positivo verso Nord. Poiché la **Latitudine** è
    geodetica e non coincide con l'angolo misurato dal
    **Centro della Terra**, il **Punto controllato** può non trovarsi
    esattamente sotto il mouse: questo scarto non è un requisito e non ha
    tolleranza.

- **Modalità quota**: **Modalità** che modifica la **Quota**.
  - Figura: cilindro blu, parallelo all'asse Z della
    **Terna di riferimento**.
  - Curva: retta che passa per il **Punto di incrocio** nella direzione
    dell'asse Z.
  - Variazione: distanza percorsa sulla retta, positiva verso l'alto.

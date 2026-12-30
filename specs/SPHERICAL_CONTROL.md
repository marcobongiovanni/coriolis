# Controllo sferico

Specifiche del controllo generico che modifica modulo, azimuth ed
elevazione di un vettore dato rispetto a una terna data: campi numerici
del pannello e maniglia nella scena. Ciò che è comune al controllo
cartesiano è descritto in HANDLE_CONTROL.md. Le istanze del controllo
usate dall'applicazione sono descritte in USER_PANEL.md. I termini in
grassetto rimandano alla loro definizione, che può essere in questo file
o altrove.
Tutte le definizioni fornite in questo file hanno scope locale al file
stesso, ad eccezione di quelle della sezione 'Interfaccia', che sono
visibili all'esterno del file.

## Interfaccia

### Controllo

- **Controllo sferico**: **Controllo con maniglia** che modifica modulo,
  **Azimuth** ed **Elevazione** di un **Vettore controllato**. I suoi
  campi sono **Controllo di modulo**, **Controllo di azimuth** e
  **Controllo di elevazione**.
  Nel codice: `SphericalControl`.

- **Maniglia sferica**: **Maniglia** di un **Controllo sferico**.
  Nel codice: `SphericalHandle`.

### Parametri di un'istanza

Oltre a quelli comuni a ogni **Controllo con maniglia**:

- **Vettore controllato**: vettore modificato da un
  **Controllo sferico**, che ne legge e ne modifica modulo, **Azimuth** ed
  **Elevazione** rispetto alla **Terna di riferimento**. L'origine della
  **Terna di riferimento** è il punto della scena in cui il vettore è
  applicato per la **Maniglia sferica**. Un'altra figura che rappresenta il
  vettore può partire da un punto diverso.
  Nel codice: `LocalVector`.

- **Unità del modulo**: unità di misura in cui è espresso il modulo del
  **Vettore controllato** nel pannello.

- **Passo del modulo**: incremento del **Controllo di modulo**, espresso
  nella **Unità del modulo**.

- **Scala del vettore**: lunghezza nella scena che rappresenta un modulo
  pari a una **Unità del modulo**.

## Pannello

I nomi tra virgolette sono le etichette dei campi.

- **Controllo di modulo**: campo numerico ("Modulo", seguito dalla
  **Unità del modulo** tra parentesi quadre) che modifica il modulo del
  **Vettore controllato**. Intervallo limitato [0, +∞), passo pari al
  **Passo del modulo**.

- **Controllo di azimuth**: campo numerico ("Azimuth [°]") che modifica
  l'**Azimuth** del **Vettore controllato**. Intervallo circolare
  [0°, 360°), passo 1°.

- **Controllo di elevazione**: campo numerico ("Elevazione [°]") che
  modifica l'**Elevazione** del **Vettore controllato**. Intervallo
  limitato [-90°, +90°], passo 1°.

Caso particolare: quando il modulo è 0 le figure della
**Maniglia sferica** non hanno estensione, quindi non si vedono.
**Azimuth** ed **Elevazione** conservano il loro valore e si possono
comunque modificare: indicano la direzione che il vettore avrà quando il
modulo diventerà maggiore di 0.

## Scena

Il **Punto di incrocio** della **Maniglia sferica** è l'estremità del
**Vettore controllato** applicato nell'origine della
**Terna di riferimento**. La sua distanza dall'origine è il modulo
moltiplicato per la **Scala del vettore**. Le figure sono un cilindro, un
toro e un semitoro.

Per ogni **Modalità** sono indicate la figura, la
**Curva di trascinamento** (curva) e la variazione della coordinata:

- **Modalità modulo**: **Modalità** che modifica il modulo.
  - Figura: cilindro rosso, dall'origine della **Terna di riferimento** al
    **Punto di incrocio**.
  - Curva: retta che passa per l'origine della **Terna di riferimento** e
    per il **Punto di incrocio**.
  - Variazione: distanza percorsa sulla retta divisa per la
    **Scala del vettore**, positiva nel verso del vettore. Il vettore non
    può invertire la propria direzione.

- **Modalità azimuth**: **Modalità** che modifica l'**Azimuth**.
  - Figura: toro verde attorno alla curva.
  - Curva: cerchio con centro sull'asse Z della **Terna di riferimento** e
    perpendicolare ad esso, che passa per il **Punto di incrocio**. Con
    vettore verticale (**Elevazione** = ±90°) si riduce a un punto.
  - Variazione: angolo percorso sul cerchio, positivo in senso orario
    guardando dalla parte positiva dell'asse Z verso l'origine.

- **Modalità elevazione**: **Modalità** che modifica l'**Elevazione**.
  - Figura: semitoro blu attorno alla metà della curva che ha gli estremi
    sull'asse Z della **Terna di riferimento** e giace nel semipiano
    corrispondente all'**Azimuth** del vettore, anche quando questo è
    verticale.
  - Curva: cerchio con centro nell'origine della **Terna di riferimento**
    che passa per il **Punto di incrocio** e interseca l'asse Z.
  - Variazione: angolo percorso sul cerchio, positivo verso la parte
    positiva dell'asse Z. Il vettore non può superare la verticale.

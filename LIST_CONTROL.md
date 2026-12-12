# Controllo a elenco

Specifiche del controllo generico che crea, rimuove e seleziona gli
elementi di un insieme: elenco e pulsanti del pannello e selezione con il
mouse nella scena. Le istanze del controllo usate dall'applicazione sono
descritte in USER_PANEL.md. I termini in grassetto rimandano alla loro
definizione, che può essere in questo file o altrove.
Tutte le definizioni fornite in questo file hanno scope locale al file
stesso, ad eccezione di quelle della sezione 'Interfaccia', che sono
visibili all'esterno del file.

## Interfaccia

### Controllo

- **Controllo a elenco**: controllo che aggiunge, rimuove e seleziona gli
  elementi di un **Insieme controllato**. È formato da una
  **Casella di elenco**, dal **Pulsante Aggiungi** e dal
  **Pulsante Rimuovi** nel pannello e dalla **Selezione nella scena**.
  Un'istanza del controllo è definita dai parametri elencati sotto.
  Nel codice: `ListControl`.

- **Elemento selezionato**: elemento dell'**Insieme controllato** su cui
  agiscono il **Pulsante Rimuovi** e gli altri comandi relativi a un solo
  elemento. Nell'insieme non vuoto è sempre selezionato un solo elemento.
  Nel codice: `SelectableList.selected`.

### Parametri di un'istanza

- **Insieme controllato**: insieme ordinato degli elementi, tutti dello
  stesso tipo, gestito da un **Controllo a elenco**. Gli elementi sono
  nell'ordine in cui sono stati aggiunti.
  Nel codice: `SelectableList`.

- **Nome base**: testo da cui si ricava il nome di ogni elemento, seguito
  da un numero progressivo (es. "Elemento 3"). I numeri partono da 1 e non
  vengono riutilizzati dopo una rimozione. Il nome non si può modificare.

- **Regola di creazione**: caratteristiche di un nuovo elemento. Possono
  dipendere dall'**Elemento selezionato**; la regola indica anche quelle da
  usare quando l'insieme è vuoto.

- **Figura dell'elemento**: figura che rappresenta un elemento nella scena
  e su cui si può fare clic per selezionarlo.

- **Sezione dell'elenco**: sezione del pannello che contiene la
  **Casella di elenco** e i due pulsanti.

- **Condizione di modifica dell'insieme**: condizione in cui si possono
  aggiungere e rimuovere elementi. Non riguarda la selezione, che è sempre
  possibile.

- **Effetto della modifica dell'insieme**: conseguenza sull'applicazione di
  ogni aggiunta o rimozione.

- **Effetto della selezione**: conseguenza sull'applicazione di ogni cambio
  dell'**Elemento selezionato**.

## Pannello

- **Casella di elenco**: elenco dei nomi degli elementi, con evidenziato
  l'**Elemento selezionato**. Mostra cinque righe e, se gli elementi sono di
  più, scorre in modo da tenere visibile l'**Elemento selezionato**. La
  scelta di una riga, con il mouse o con la tastiera, seleziona l'elemento
  corrispondente.

- **Pulsante Aggiungi**: pulsante ("Aggiungi") che crea un elemento secondo
  la **Regola di creazione**, lo mette in fondo all'elenco e lo seleziona.
  È attivo quando vale la **Condizione di modifica dell'insieme**.

- **Pulsante Rimuovi**: pulsante ("Rimuovi") che toglie
  l'**Elemento selezionato**. Viene poi selezionato l'elemento seguente
  nell'elenco o, se non c'è, il precedente. È attivo quando vale la
  **Condizione di modifica dell'insieme** e l'insieme non è vuoto.

## Scena

- **Selezione nella scena**: un clic con il tasto sinistro su una
  **Figura dell'elemento** seleziona l'elemento corrispondente, anche nella
  **Casella di elenco**. Il clic è una pressione seguita dal rilascio nello
  stesso punto: il trascinamento muove la telecamera come sempre. Se sotto
  il mouse ci sono più figure, conta quella in primo piano. Un clic altrove
  non cambia la selezione.

- **Precedenza del clic**: un clic su una figura della **Maniglia** o durante
  la **Scelta del punto sul globo** non cambia la selezione.

- **Evidenziazione**: aspetto che distingue la figura
  dell'**Elemento selezionato** da quelle degli altri elementi. È descritto
  nella definizione della figura usata dall'istanza. Il riquadro informativo
  e il mirino di selezione di Cesium non sono mostrati.

La selezione di un altro elemento nella scena non toglie il focus al campo
di un **Controllo con maniglia**: il campo e la **Maniglia** passano al nuovo
**Elemento selezionato**.

# Controllo a elenco

Specifiche del controllo generico che crea, rimuove e seleziona gli
elementi di un insieme e li salva in un file: elenco e pulsanti del
pannello, formato del file e selezione con il mouse nella scena. Le istanze
del controllo usate dall'applicazione sono descritte in USER_PANEL.md. I
termini in grassetto rimandano alla loro definizione, che può essere in
questo file o altrove.
Tutte le definizioni fornite in questo file hanno scope locale al file
stesso, ad eccezione di quelle della sezione 'Interfaccia', che sono
visibili all'esterno del file.

## Interfaccia

### Controllo

- **Controllo a elenco**: controllo che aggiunge, rimuove e seleziona gli
  elementi di un **Insieme controllato**, li salva in un file e li riapre.
  È formato da una **Casella di elenco**, dal **Pulsante Aggiungi**, dal
  **Pulsante Rimuovi**, dal **Pulsante Apri** e dal **Pulsante Salva** nel
  pannello e dalla **Selezione nella scena**.
  Un'istanza del controllo è definita dai parametri elencati sotto.
  Nel codice: `ListControl`.

- **Elemento selezionato**: elemento dell'**Insieme controllato** su cui
  agiscono il **Pulsante Rimuovi** e gli altri comandi relativi a un solo
  elemento. Nell'insieme non vuoto è sempre selezionato un solo elemento.
  Nel codice: `ListControl.selectedId`.

### Parametri di un'istanza

- **Insieme controllato**: insieme ordinato degli elementi, tutti dello
  stesso tipo, gestito da un **Controllo a elenco**. Gli elementi sono
  nell'ordine in cui sono stati aggiunti.
  Nel codice: `NumberedList`.

- **Nome base**: testo da cui si ricava il nome di ogni elemento, seguito
  da un numero progressivo (es. "Elemento 3"). I numeri partono da 1 e non
  vengono riutilizzati dopo una rimozione. Il nome non si può modificare.
  Dopo l'apertura di un file la numerazione riprende dal numero più alto
  tra quelli del file.
  Nel codice: `ListControl.entries`.

- **Regola di creazione**: caratteristiche di un nuovo elemento. Possono
  dipendere dall'**Elemento selezionato**; la regola indica anche quelle da
  usare quando l'insieme è vuoto.

- **Figura dell'elemento**: figura che rappresenta un elemento nella scena
  e su cui si può fare clic per selezionarlo.

- **Sezione dell'elenco**: sezione del pannello che contiene la
  **Casella di elenco** e i pulsanti.

- **Condizione di modifica dell'insieme**: condizione in cui si possono
  aggiungere e rimuovere elementi e aprire un file. Non riguarda la
  selezione, che è sempre possibile.

- **Effetto della modifica dell'insieme**: conseguenza sull'applicazione di
  ogni aggiunta, rimozione o apertura di un file.

- **Effetto della selezione**: conseguenza sull'applicazione di ogni cambio
  dell'**Elemento selezionato**.

- **Nome del file**: nome proposto per il **File dell'elenco**.

- **Dati dell'elemento**: caratteristiche di un elemento scritte nel
  **File dell'elenco**, con i nomi, le unità di misura e i valori ammessi.

- **Condizione di salvataggio**: condizione in cui si può salvare il
  **File dell'elenco**.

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

- **Pulsante Apri**: pulsante ("Apri...") che mostra la finestra del
  sistema operativo per scegliere un **File dell'elenco**. Gli elementi del
  file sostituiscono tutti quelli dell'insieme, senza chiedere conferma. Se
  si annulla la scelta non cambia nulla. È attivo quando vale la
  **Condizione di modifica dell'insieme**.

- **Pulsante Salva**: pulsante ("Salva...") che scrive tutti gli elementi
  dell'insieme in un **File dell'elenco**. Mostra sempre la
  **Finestra di salvataggio**; se la si annulla non viene scritto nessun
  file. È attivo quando vale la **Condizione di salvataggio** e l'insieme
  non è vuoto.

- **Finestra di salvataggio**: finestra che chiede dove salvare il
  **File dell'elenco** e propone il **Nome del file**. È quella del sistema
  operativo, con la scelta del nome e della cartella, se il browser permette
  alla pagina di aprirla. Altrimenti è una finestra della pagina, che chiede
  solo il nome: il file va nella cartella dei download del browser.
  Nel codice: `BrowserFileService`, `askFileName`.

I pulsanti sono su due righe: "Aggiungi" e "Rimuovi", poi "Apri..." e
"Salva...".

## File

- **File dell'elenco**: file di testo in formato JSON, con estensione
  `.json`, che contiene gli elementi dell'insieme. È scritto con i rientri,
  in modo da poterlo leggere e modificare a mano. Contiene:
  - `version`: versione del formato, ora 1;
  - `selected`: numero dell'**Elemento selezionato**;
  - `elements`: gli elementi, nell'ordine dell'elenco. Ognuno ha il proprio
    numero (`number`) e i **Dati dell'elemento**.

  Nel codice: `formatListFile`, `parseListFile`.

- **File non valido**: file che non si può aprire. Lo è se:
  - non è in formato JSON o ha una `version` sconosciuta;
  - non contiene elementi;
  - manca un dato o un valore non è ammesso;
  - un numero non è un intero maggiore di 0 o è ripetuto;
  - `selected` non è il numero di uno degli elementi.

  In questi casi compare un **Messaggio di errore** che indica il problema,
  e l'insieme resta com'era. I dati in più sono ignorati.
  Nel codice: `InvalidFileError`, `FileData`.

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

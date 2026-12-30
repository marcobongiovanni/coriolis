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

- **Sezione del pannello**: sezione del pannello che contiene la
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

- **Clic esclusi**: situazioni in cui un clic nella scena non cambia la
  selezione.
  Nel codice: `isClickExcluded`, `ListControl.selectFromScene`.

- **Avviso**: modo in cui l'applicazione mostra all'utente un problema del
  controllo.
  Nel codice: `showNotice`.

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
  si annulla la scelta non cambia nulla. Se il file scelto non si può
  leggere, compare l'**Avviso** "Non è stato possibile aprire il file." e
  l'insieme resta com'era; se si può leggere ma il contenuto non è valido,
  vale il **File non valido**. È attivo quando vale la
  **Condizione di modifica dell'insieme**.

- **Pulsante Salva**: pulsante ("Salva...") che scrive tutti gli elementi
  dell'insieme in un **File dell'elenco**. Mostra sempre la
  **Finestra di salvataggio**; se la si annulla non viene scritto nessun
  file. Se il file non si può scrivere, compare l'**Avviso** "Non è stato
  possibile salvare il file.". È attivo quando vale la
  **Condizione di salvataggio** e l'insieme non è vuoto.

- **Finestra di salvataggio**: finestra che chiede dove salvare il
  **File dell'elenco** e propone il **Nome del file**. È quella del sistema
  operativo, con la scelta del nome e della cartella, se il browser permette
  alla pagina di aprirla. Altrimenti è una finestra della pagina, che chiede
  solo il nome: il file va nella cartella dei download del browser. Se il
  nome è vuoto si usa il **Nome del file**; se manca l'estensione `.json`
  viene aggiunta.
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

  In questi casi compare un **Avviso** con il testo "File non valido: "
  seguito dal motivo, e l'insieme resta com'era. I motivi sono:
  - "il testo non è in formato JSON.";
  - "la versione del formato è sconosciuta.";
  - "non contiene elementi.";
  - "manca "<campo>".", per un dato mancante;
  - ""<campo>" deve essere <tipo atteso>.", per un valore non ammesso;
  - "due elementi hanno lo stesso "number".";
  - ""selected" non è il numero di un elemento.".

  "<campo>" è il percorso del dato nel file, con gli elementi numerati da 0:
  per esempio "elements[0].number". Se non è valido l'intero contenuto, il
  motivo inizia con "il contenuto deve essere", senza virgolette.
  "<tipo atteso>" è uno di questi testi, dove <min> e <max> sono i limiti del
  dato:
  - "un numero";
  - "un numero maggiore o uguale a <min>";
  - "un numero tra <min> e <max>";
  - "un numero intero maggiore di 0";
  - "true o false";
  - "un elenco tra parentesi quadre";
  - "un gruppo di dati tra parentesi graffe".

  I dati in più sono ignorati.
  Nel codice: `InvalidFileError`, `FileData`.

## Scena

- **Selezione nella scena**: un clic con il tasto sinistro su una
  **Figura dell'elemento** seleziona l'elemento corrispondente, anche nella
  **Casella di elenco**. Il clic è una pressione seguita dal rilascio
  a meno di 5 pixel dallo stesso punto: il trascinamento muove la telecamera
  come sempre. Se sotto il mouse ci sono più figure, conta quella in primo
  piano. Un clic altrove non cambia la selezione.

- **Precedenza del clic**: un clic su una figura della **Maniglia**, o in una
  delle situazioni dei **Clic esclusi**, non cambia la selezione. Dove una
  **Figura dell'elemento** copre la **Maniglia**, il clic vale per la
  **Figura dell'elemento** (vedi HANDLE_CONTROL.md, "Trascinamento").

- **Evidenziazione**: aspetto che distingue la figura
  dell'**Elemento selezionato** da quelle degli altri elementi. È descritto
  nella definizione della figura usata dall'istanza.

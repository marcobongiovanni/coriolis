# Regole dei requisiti EARS

Regole comuni ai file di questa cartella. I requisiti seguono la sintassi EARS
(Easy Approach to Requirements Syntax).

## Fonti

- Alistair Mavin, ideatore di EARS con i colleghi di Rolls-Royce:
  <https://alistairmavin.com/ears/>. È il riferimento principale: in caso di
  differenze vale questo.
- Wikipedia, "Easy Approach to Requirements Syntax":
  <https://en.wikipedia.org/wiki/Easy_Approach_to_Requirements_Syntax>. È un
  riassunto, fonte secondaria.

Consultate il 2026-12-30. Che cosa viene da dove:

| Regola | Origine |
|---|---|
| Tipi di requisito e loro struttura | Mavin, Wikipedia |
| Ordine: condizione, evento, sistema, risposta | Mavin, Wikipedia |
| IF ... THEN anche nei requisiti complessi | Mavin |
| Al massimo un evento, un solo sistema, una o più risposte | Wikipedia |
| Cautela oltre tre condizioni; formule e tabelle a parte | Wikipedia |
| WHERE prima delle altre parole chiave | Progetto |
| Numeri, tipo tra parentesi, nota di verifica, parole da evitare | Progetto |
| Divisione in requisiti e glossario | Progetto |

## File

Per ogni area:

- `<AREA>_REQUIREMENTS.md`: i requisiti, cioè ciò che l'app fa;
- `<AREA>_GLOSSARY.md`: definizioni, formule e tabelle, senza requisiti.

Le definizioni generali restano in `specs/GLOBAL.md`.

## Lingua

- I requisiti e i glossari sono in inglese.
- Una definizione in inglese riporta tra parentesi il termine italiano del
  testo di partenza, se c'è: "- **Altitude** (Quota): ...". I
  termini comuni a più aree sono in `COMMON_GLOSSARY.md`, che per il significato
  rimanda a `specs/GLOBAL.md` senza ripeterlo.
- I testi dell'interfaccia restano in italiano, tra virgolette: "Avvia".

## Sintassi

| Tipo | Struttura |
|---|---|
| ubiquitous | The system SHALL <response>. |
| state | WHILE <condition>, the system SHALL <response>. |
| event | WHEN <trigger>, the system SHALL <response>. |
| optional | WHERE <feature is included>, the system SHALL <response>. |
| unwanted | IF <unwanted trigger>, THEN the system SHALL <response>. |
| complex | Più parole chiave, nell'ordine WHERE, WHILE, WHEN oppure IF. |

- "The system" è l'app Coriolis.
- Un requisito ha al massimo un evento e può avere più condizioni, unite da
  "and" o "or" dopo un solo WHILE. Oltre tre condizioni conviene definire un
  termine nel glossario o usare una tabella.
- Le risposte possono essere più di una, in un elenco, se avvengono insieme.
- Ogni requisito si può verificare: le misure hanno un valore e una tolleranza,
  gli elenchi sono completi. Le parole senza misura ("easy", "approximately",
  "if possible", "etc.") sono segnalate dal controllo; l'elenco è in
  `scripts/ears.ts`.
- Formule, tabelle e definizioni non sono requisiti: vanno nel glossario.

## Scrittura

```
- **ABC-010** (event) — WHEN <trigger>, the system SHALL <response>.

  Verification: <solo se il modo di verificarlo non è ovvio>
```

- Il numero ha un prefisso per area e tre cifre. Non cambia e non si riusa,
  nemmeno se il requisito viene tolto. In un file i numeri sono crescenti; i
  salti separano gli argomenti e lasciano spazio ad aggiunte.
- I termini definiti sono in grassetto e scritti come nella definizione.

## Controllo

`npm run ears` controlla forma, tipo, numeri, riferimenti e termini. Non
controlla il significato: contraddizioni e lacune vanno cercate rileggendo.

---
name: ears
description: Trasforma un testo libero in italiano o in inglese, o i file indicati dall'utente, in requisiti EARS in inglese per specs-ears/, segnalando i punti ambigui.
disable-model-invocation: true
argument-hint: <testo libero in italiano o inglese, oppure file da leggere, con l'eventuale sezione>
---

Richiesta: $ARGUMENTS

Scrivi i requisiti corrispondenti alla richiesta. Se è vuota, chiedi all'utente
il testo o i file da convertire. Scrivi solo in `specs-ears/`, salvo che
l'utente indichi un'altra cartella. Non modificare altro, nemmeno i file di
input.

## Fonti

- Alistair Mavin, ideatore di EARS: <https://alistairmavin.com/ears/>
  (riferimento principale)
- Wikipedia: <https://en.wikipedia.org/wiki/Easy_Approach_to_Requirements_Syntax>
  (fonte secondaria)

Le regole da applicare sono quelle di `specs-ears/EARS.md`, che adatta le fonti
al progetto e indica l'origine di ogni regola. Consulta le fonti solo per un
dubbio di sintassi che `EARS.md` non risolve; se sono in contrasto con
`EARS.md`, chiedi all'utente. Non inviare ai siti testi del progetto.

## Lingua

- La richiesta può essere in italiano o in inglese. Ciò che scrivi nei file
  (requisiti e definizioni) è **sempre in inglese**, come la
  bozza che mostri.
- Spiegazioni, punti da decidere e domande sono nella lingua in cui scrive
  l'utente.
- Segui le regole sulla lingua di `specs-ears/EARS.md`: termini e
  testi dell'interfaccia.
- La traduzione non cambia il significato. Se un termine italiano ha più
  traduzioni possibili, usa quella già presente nei glossari; se manca,
  proponila tra le nuove definizioni.

## 1. Lettura

- Leggi `specs-ears/EARS.md`: contiene le regole di scrittura e non va
  ripetuto altrove.
- Leggi i requisiti e i glossari già presenti in `specs-ears/`.
- Come input leggi **solo** il testo della richiesta e i file che l'utente
  indica. Non cercare altre fonti nel progetto e non seguire i rimandi verso
  file non indicati.
- Se per capire l'input serve un altro file, per esempio per un termine
  definito altrove, chiedi all'utente se e dove leggerlo.
- Cerca i requisiti già scritti che dicono la stessa cosa o il contrario.

## 2. Bozza

- Un comportamento per requisito. Dividi le frasi che ne contengono più d'uno.
- Usa i termini già definiti; proponi una definizione solo se manca.
- Definizioni, formule e tabelle vanno nel glossario.
- Usa il prefisso dell'area (per la simulazione `SIM`) e numeri liberi, vicini
  ai requisiti sullo stesso argomento. Se in ordine non c'è posto, usa il primo
  numero dopo l'ultimo e una nuova sezione in fondo. Per un'area nuova proponi
  nome e prefisso.
- Non aggiungere comportamenti, valori o tolleranze che il testo non contiene.
  Se servono, sono punti da decidere.
- Se l'input è un file, controlla che ogni sua affermazione sia diventata un
  requisito o una definizione: nessuna si perde. Quelle che non converti vanno
  tra i punti da decidere.

Cerca poi ciò che il testo lascia aperto:

- condizioni non coperte: che cosa succede negli altri stati, ai valori limite,
  se il comando arriva nel momento sbagliato o se un dato manca;
- parole senza misura ("veloce", "chiaro") e riferimenti impliciti ("resta
  invariato": rispetto a che cosa?);
- contraddizioni con i requisiti esistenti.

Leggi il codice solo se l'utente lo chiede, per dire che cosa fa oggi l'app in
un punto ambiguo: non è una prova di ciò che deve fare.

## 3. Approvazione

Mostra all'utente, senza ancora scrivere nei file:

1. i requisiti, con il numero, e le eventuali nuove definizioni, in inglese; se
   la richiesta era in italiano, dopo ogni requisito aggiungi una riga in
   italiano che ne spiega il senso, da non scrivere nei file;
2. i requisiti esistenti che cambierebbero, con testo attuale e nuovo;
3. i punti da decidere: per ognuno il dubbio, le alternative e quella che
   consigli.

**Attendi la risposta.** Le ambiguità le risolve solo l'utente.

## 4. Scrittura

- Scrivi nei file di `specs-ears/` il testo approvato.
- Esegui `npm run ears` e correggi i problemi di forma. Se una correzione
  cambia il significato, chiedi all'utente.
- Rileggi i requisiti modificati insieme a quelli sullo stesso argomento: il
  controllo non trova le contraddizioni.

## 5. Conclusione

Riferisci i requisiti aggiunti o cambiati, l'esito del controllo e ciò che
resta da decidere. Commit e push solo se li chiede.

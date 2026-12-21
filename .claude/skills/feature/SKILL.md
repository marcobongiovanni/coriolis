---
name: feature
description: Sviluppa una modifica di Coriolis con due agenti, lo sviluppatore (developer) e il certificatore (certifier), oppure certifica una parte esistente.
disable-model-invocation: true
argument-hint: <descrizione della modifica, o "certifica <parte>">
---

Richiesta: $ARGUMENTS

Coordina il lavoro tra l'utente e gli agenti `developer` e `certifier`. Non
scrivere codice né test e non correggere difetti di persona.

**Domande degli agenti**: risponde solo l'utente. Gli agenti non possono
parlargli direttamente, quindi terminano con le loro domande nel rapporto:
- riportale all'utente testuali e attendi la risposta. Non rispondere tu e non
  girarle all'altro agente;
- riporta la risposta testuale allo stesso agente, con SendMessage, perché
  riprenda il lavoro;
- se la risposta chiarisce o cambia un requisito, aggiorna prima `specs/` e
  fai approvare il testo all'utente.

Se la richiesta è solo di certificare una parte esistente, esegui il passo 3
e riferisci l'esito: non correggere nulla senza il consenso dell'utente.

## 1. Requisiti

- Controlla `git status`. Se ci sono modifiche non salvate in un commit,
  chiedi all'utente come procedere.
- Chiarisci con l'utente solo ciò che cambia il risultato.
- Aggiorna `specs/`, con frasi verificabili dall'esterno. Leggi, formule e
  costanti fisiche necessarie devono essere scritte: `developer` non può
  dedurle. Se mancano, chiedile all'utente.
- Mostra i requisiti e **attendi l'approvazione dell'utente**.

## 2. Sviluppo

Avvia `developer` indicando i requisiti approvati e i file delle specifiche.

Quando finisce, controlla con `git status` e `git diff` che non abbia cambiato
i requisiti né indebolito i test. Se il rapporto contiene **Domande all'utente**, 
risolvile prima di passare alla certificazione.

## 3. Certificazione

Avvia un **nuovo** `certifier`. Indica solo i requisiti da verificare e i file
delle specifiche: niente rapporto di `developer`, spiegazioni del codice o
valori ottenuti dai test. Non farlo lavorare mentre `developer` modifica i
file.

Se ha **Domande all'utente** sul metodo di verifica, la certificazione resta
sospesa per i requisiti interessati fino alla risposta.

Alla fine controlla con `git status` che non abbia modificato il progetto.

## 4. Correzione

- Passa a `developer` (lo stesso, con SendMessage) i **Difetti** e i
  **Casi di riferimento**, testuali. I casi diventano test permanenti anche
  quando l'esito è *certificato*.
- Dopo ogni modifica al codice dell'applicazione ripeti il passo 3: riverifica
  i difetti e i requisiti che la correzione può aver toccato.
- Se `developer` contesta un difetto, o `certifier` trova un errore nella
  specifica, decide l'utente.
- Al massimo 3 giri di correzione. Poi fermati e presenta ciò che resta.

## 5. Conclusione

Riferisci all'utente l'esito, la tabella dei requisiti, quelli non
verificabili, le osservazioni e ciò che richiede un suo giudizio visivo.
Commit, push e rigenerazione di `docs/` solo se li chiede.

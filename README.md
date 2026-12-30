# Accelerazione di Coriolis — simulazione CesiumJS

Una o più particelle soggette alla gravità rimbalzano elasticamente sulla
Terra in rotazione, senza interagire tra loro. La dinamica è calcolata nel
sistema inerziale **ECI** e visualizzata anche nel sistema terrestre
**ECEF**.

All'avvio non ci sono particelle: si aggiungono e si tolgono dalla sezione
*Particelle* del pannello e si selezionano dall'elenco o con un clic sulla
loro sfera. Posizione, velocità, visualizzazione e stato si riferiscono
alla particella selezionata. Con *Salva...* e *Apri...* le particelle si
salvano in un file JSON e si riaprono (il formato è in
[USER_PANEL.md](specs/USER_PANEL.md)). La prima particella è a quota 0 nel punto in
cui si trova il PC (il browser chiede il permesso di usare la posizione),
ogni altra a est di quella selezionata. La telecamera guarda da sud-sud-est
della prima particella (azimuth 150°) con un'elevazione di 45° sopra
l'orizzonte locale, con il Nord verso l'alto. La Terra è centrata in
orizzontale e occupa il 95% della larghezza della vista.

Le telecamere sono due, indipendenti: una ferma nello spazio inerziale
(*Telecamera ECI*: la Terra ruota sullo schermo) e una solidale con la
Terra (*Telecamera ECEF*). Entrambe partono dall'inquadratura iniziale;
ognuna conserva la posa in cui l'utente l'ha lasciata, e il pannello
sceglie quale mostrare.

Comandi del mouse (vedi [CAMERA.md](specs/CAMERA.md)):

| Comando | Effetto |
|---|---|
| Trascinamento a destra o a sinistra | Ruota la scena attorno all'asse polare. |
| Trascinamento in alto o in basso | Ruota la scena attorno all'asse orizzontale dello schermo. |
| Ctrl + trascinamento | Sposta la scena parallelamente allo schermo. |
| Rotella | Zoom verso il puntatore del mouse. |

Se la posizione non è disponibile (permesso negato, pagina non in https,
oppure un iframe che non la concede, come può succedere in Sandcastle)
si parte da 45° N, 7.1° E.

## Struttura

Il codice segue il paradigma **MVVM** (Model - View - ViewModel).
Le regole dell'architettura sono in [ARCHITECTURE.md](specs/ARCHITECTURE.md);
lo schema delle classi del modello e la gerarchia della scena sono in
[MODEL.md](specs/MODEL.md). Tutti i file delle specifiche sono nella cartella
[specs/](specs/).

```
View (PanelView, SceneView) ──comandi──▶ ViewModel ──▶ Model (Simulation,
            ▲                               │                Particle)
            └──────── eventi "change", ─────┘──▶ interfacce dei servizi
                      "frame", ...                (SimulationClock,
                                                   GeolocationService,
                                                   FileService,
                                                   PageVisibilityService)
```

| Percorso | Livello | Contenuto |
|---|---|---|
| `src/geometry/referenceFrames.ts` | condiviso | Funzioni pure: rotazione e direzioni della terna Est-Nord-Su, velocità in un sistema rotante, angoli. |
| `src/geometry/vectors.ts` | condiviso | Operazioni sui vettori: punto lungo una direzione, componente tangenziale, assi di una rotazione. |
| `src/geometry/curves.ts` | condiviso | Retta e cerchio lungo cui si muovono le maniglie: punti, sezioni e punto più vicino al raggio del mouse. |
| `src/model/sceneNode.ts` | Model | `SceneNode`: nodo della gerarchia della scena (padre-figlio), da cui discendono tutti gli elementi del modello che corrispondono a oggetti della scena; posa di ogni nodo (origine e assi nel sistema del padre) e trasformazioni tra i sistemi dei nodi. |
| `src/model/earth.ts` | Model | `Earth`: nodo "Terra" (sistema ECEF) con il modello di Terra attivo; modelli di Terra (sfera, ellissoide WGS84 con J2 e J4): gravità, potenziale, superficie. |
| `src/model/rotationAxis.ts` | Model | `RotationAxis`: asse di rotazione terrestre e velocità angolare (unica definizione della rotazione terrestre), velocità di trascinamento e relativa, accelerazione di Coriolis. |
| `src/model/particle.ts` | Model | `Particle`: punto materiale; condizioni iniziali (le regole di validità sono in `GeographicPoint` e `LocalVector`), stato iniziale e corrente, frecce della velocità, terne, traiettorie. |
| `src/model/vectorQuantity.ts` | Model | `VectorQuantity`: grandezza vettoriale della particella, applicata nel punto in cui si trova e raffigurata da una freccia (oggi la velocità assoluta, quella relativa e la componente orizzontale dell'accelerazione di Coriolis). |
| `src/model/enuFrame.ts` | Model | `EnuFrame`: terna Est-Nord-Su con origine in un punto (per le terne locali la posizione della particella a t = 0), ferma nel sistema del padre (World o Terra); conversioni dei vettori tra componenti ENU e coordinate cartesiane. |
| `src/model/validatedQuantity.ts` | Model | `ValidatedQuantity`: parte comune a `GeographicPoint` e `LocalVector`: coordinate sempre valide e loro modifica. |
| `src/model/geographicPoint.ts` | Model | `GeographicPoint`: punto geografico (latitudine, longitudine, quota) e regole di validità delle coordinate. |
| `src/model/localVector.ts` | Model | `LocalVector`: vettore in una terna Est-Nord-Su (modulo, azimuth, elevazione), regole di validità e conversioni da e verso le componenti ENU. |
| `src/model/trajectory.ts` | Model | `Trajectory`: posizioni della particella, nel sistema del padre (World o Terra). |
| `src/model/numberedList.ts` | Model | `NumberedList`: insieme ordinato di elementi con numero progressivo. |
| `src/model/simulation.ts` | Model | `Simulation`: gerarchia della scena, insieme delle particelle, tempo, integrazione, urti e scivolamento. |
| `src/services/interfaces.ts` | servizi | Interfacce `SimulationClock`, `GeolocationService`, `FileService` e `PageVisibilityService`. |
| `src/services/cesiumClock.ts`, `browserGeolocation.ts`, `browserFiles.ts`, `pageVisibility.ts` | servizi | Implementazioni con l'orologio di Cesium, la Geolocation API, le finestre di apertura e salvataggio e la Page Visibility API del browser. |
| `src/services/testClock.ts` | servizi | `TestSimulationClock`: orologio di test, che avanza solo a comando (parametro `?clock=test`). |
| `src/viewmodel/simulationViewModel.ts` | ViewModel | Stato mostrato, comandi, regole dell'interfaccia (es. controlli bloccati durante la simulazione), collegamento dei controlli alla particella selezionata. |
| `src/viewmodel/particleViewModel.ts` | ViewModel | `ParticleViewModel`: visibilità degli elementi di una particella e suo stato a ogni istante in coordinate ECEF. |
| `src/viewmodel/observable.ts` | ViewModel | `Observable`: notifica di eventi con nome, usata da `SimulationViewModel`. |
| `src/viewmodel/immutable.ts` | ViewModel | `deepFreeze`: rende in sola lettura lo stato dato alle viste. |
| `src/viewmodel/listControl.ts` | ViewModel | `ListControl`: controllo a elenco generico, che aggiunge, toglie e seleziona gli elementi di un insieme (la selezione è suo stato, anche con il clic nella scena, salvo nei clic esclusi), li salva in un file e li riapre; i problemi sono mostrati con l'avviso scelto dall'istanza (vedi `specs/LIST_CONTROL.md`). |
| `src/persistence/listFile.ts`, `fileData.ts`, `particleData.ts` | Persistence | File JSON di un controllo a elenco: formato comune, lettura controllata dei dati (`FileData`, `InvalidFileError`) e dati di una particella. |
| `src/viewmodel/handleControl.ts` | ViewModel | `HandleControl`: parte comune ai controlli con campi e maniglia: condizione di attivazione, effetto della modifica, limiti propri dell'istanza, stato e trascinamento della maniglia (vedi `specs/HANDLE_CONTROL.md`). |
| `src/viewmodel/handleSlot.ts` | ViewModel | `HandleSlot`: maniglia a cui è collegato un controllo; solo chi crea il controllo può cambiarla. |
| `src/viewmodel/cartesianControl.ts` | ViewModel | `CartesianControl`: controllo cartesiano generico di un punto controllato, con unità, passo e quota minima della quota (vedi `specs/CARTESIAN_CONTROL.md`). |
| `src/viewmodel/sphericalControl.ts` | ViewModel | `SphericalControl`: controllo sferico generico di un vettore controllato (vedi `specs/SPHERICAL_CONTROL.md`). |
| `src/viewmodel/controlHandle.ts` | ViewModel | `ControlHandle`: parte comune alle maniglie: posa della terna di riferimento, modalità, dimensione e trascinamento. |
| `src/viewmodel/cartesianHandle.ts` | ViewModel | `CartesianHandle`: maniglia cartesiana, che modifica latitudine, longitudine o quota di un punto controllato. |
| `src/viewmodel/sphericalHandle.ts` | ViewModel | `SphericalHandle`: maniglia sferica, che modifica modulo, azimuth o elevazione di un vettore controllato; scala del vettore nella scena. |
| `src/viewmodel/camera.ts`, `cameraFraming.ts` | ViewModel | `Camera`: telecamera ferma nel sistema di un nodo della scena (World o Terra), con la sua posa e l'inquadratura iniziale. |
| `src/viewmodel/particleHandles.ts` | ViewModel | `ParticleHandles`: maniglie della posizione e della velocità iniziale di una particella. |
| `src/viewmodel/vectorScales.ts` | ViewModel | Scale con cui velocità e accelerazione di Coriolis sono rappresentate nella scena. |
| `src/viewmodel/particleSphere.ts` | ViewModel | Sfera con cui è disegnata una particella: raggio, centro e spostamento nel centro di ciò che nel modello è riferito alla posizione della particella (frecce, terne, traiettorie, maniglie). |
| `src/viewmodel/particlePlacement.ts` | ViewModel | Posizione iniziale di una nuova particella accanto a una già presente, nel primo posto libero per la sua sfera. |
| `src/view/panel/` | View | Pannello dei controlli (DOM), suo stile e finestra che chiede il nome del file. |
| `src/view/scene/` | View | Scena Cesium: particelle (`ParticleView`), tracce, selezione con il clic, presentazione della telecamera attiva, comandi del mouse (`CameraRig`), maniglie (`HandleView`: disegno e trascinamento, `handleShapes.ts`: forme, `TubeFigure`: cilindri e tori). |
| `src/view/palette.ts` | View | Colori comuni a scena e legenda. |
| `src/tsconfig.json`, `src/browser.d.ts` | controllo dei tipi | Impostazioni del controllo e tipi del browser che TypeScript non conosce; non entrano nel codice generato. |
| `tsconfig.json`, `e2e/globals.d.ts` | controllo dei tipi | Opzioni comuni e impostazioni per test, script e configurazioni; nomi globali della pagina usati dai test end-to-end. |
| `src/main.ts` | avvio | Crea e collega modello, servizi, ViewModel e viste. |
| `test/` | | Test unitari di tutti i livelli tranne le viste (Vitest, in Node). |
| `e2e/` | | Test dell'interfaccia nel browser (Playwright). |
| `scripts/build.ts` | | Unisce i file sorgente in `dist/sandcastle.js`. |
| `scripts/server.ts` | | Server locale per `index.html`. |
| `scripts/pages.ts` | | Prepara la cartella `docs/` per GitHub Pages. |
| `scripts/ears.ts` | | Controlla la forma dei requisiti in `specs-ears/`. |
| `specs-ears/` | | Prova delle specifiche in formato EARS: regole in `EARS.md`, per ora solo la simulazione. Le specifiche in vigore sono in `specs/`. |
| `pages.config.json` | | Titolo, descrizione e token di Cesium ion del sito pubblicato. |
| `index.html` | | Pagina locale che riproduce l'ambiente di Sandcastle. |
| `dist/` | | File generati (non modificarli a mano). |
| `docs/` | | Sito per GitHub Pages, generato da `npm run pages`. |

Ogni tipo di elemento della scena corrisponde a un elemento del modello,
che discende da `SceneNode`:

| Elemento della scena | Elemento del modello |
|---|---|
| Terra | `Earth` (`simulation.earth`) |
| Particelle | `Particle` (`simulation.particles`) |
| Frecce della velocità assoluta e relativa | `VectorQuantity` (`particle.velocityQuantities`) |
| Freccia dell'accelerazione di Coriolis | `VectorQuantity` (`particle.coriolisQuantity`) |
| Traiettorie assoluta e relativa | `Trajectory` (`particle.trajectories`) |
| Terne locali assoluta e relativa | `EnuFrame` (`particle.startFrames`) |
| Asse di rotazione | `RotationAxis` (`simulation.rotationAxis`) |

Nel modello questi elementi sono riferiti alla posizione della particella;
il ViewModel li sposta nel centro della sfera (`particleSphere.ts`), che
esiste solo nel disegno.

Fanno eccezione le maniglie e le telecamere, che sono stato
dell'interfaccia e appartengono al ViewModel: le maniglie
(`ParticleHandles`) hanno gli assi delle terne locali, le telecamere
(`Camera`) sono ferme in World o nella Terra.

Gli elementi formano una gerarchia padre-figlio con radice World (il
sistema ECI); ogni nodo ha la posa espressa nel sistema del padre. Gli
elementi con l'asterisco sono uno per ogni particella:

```text
World (ECI)
├── Terra (ECEF, ruota attorno all'asse di rotazione)
│   ├── terna locale relativa *
│   ├── traiettoria relativa *
│   ├── freccia della velocità relativa *
│   └── freccia dell'accelerazione di Coriolis *
├── asse di rotazione
├── particella *
├── terna locale assoluta *
├── traiettoria assoluta *
└── freccia della velocità assoluta *
```

La vista decide solo come disegnarli (colori, spessori, lunghezza a
schermo); i dati vengono dal modello attraverso il ViewModel.

## Prima installazione (una volta sola)

1. Serve **Node.js 22.18 o successivo** (`node --version` per controllare).
   Se puoi, usa la versione LTS più recente da <https://nodejs.org>.
2. Apri la cartella del progetto in **VS Code** e accetta le estensioni
   consigliate (*Vitest* e *Playwright Test for VS Code*).
3. Apri un terminale in VS Code (menu *Terminale → Nuovo terminale*) ed esegui:

   ```
   npm install
   ```

   Su Windows i test end-to-end usano **Microsoft Edge** già installato:
   non serve scaricare altro (utile se il PC non permette di eseguire
   programmi scaricati, per esempio con BeyondTrust). Su altri sistemi
   esegui anche `npm run e2e:install`, che scarica Chromium.

## Comandi

| Comando | A cosa serve |
|---|---|
| `npm run dev` | Avvia la pagina locale su <http://localhost:5173> e la ricompila a ogni salvataggio (aggiorna il browser per vedere le modifiche). |
| `npm test` | Esegue i test unitari della fisica (pochi secondi). |
| `npm run test:watch` | Come sopra, ma li riesegue a ogni modifica. |
| `npm run e2e` | Esegue i test dell'interfaccia nel browser (circa 2 minuti). |
| `npm run e2e:ui` | Come sopra, con l'interfaccia grafica di Playwright. |
| `npm run test:all` | Tutti i test. |
| `npm run lint` | Controlla il codice con ESLint, comprese le dipendenze consentite tra i livelli MVVM. |
| `npm run typecheck` | Controlla i tipi del codice, dei test, degli script e delle configurazioni con TypeScript, senza generare file. La build toglie i tipi senza controllarli; `sandcastle` e `pages` controllano prima quelli di `src/` (`npm run typecheck:src`). |
| `npm run ears` | Controlla la forma dei requisiti EARS in `specs-ears/`: struttura delle frasi, numeri, riferimenti e termini. Lo esegue anche `npm test`. |
| `npm run build` | Genera `dist/sandcastle.js`, senza i commenti del codice. Con `npm run build -- --comments` li conserva. |
| `npm run sandcastle` | Genera `dist/sandcastle.js` e lo **copia negli appunti**, se il controllo dei tipi non trova errori. |
| `npm run pages` | Genera la cartella `docs/` da pubblicare su GitHub Pages, se il controllo dei tipi non trova errori. |

## Portare il codice in Sandcastle

1. `npm run sandcastle`
2. In Sandcastle, nella scheda *JavaScript*: `Ctrl+A`, poi `Ctrl+V`.
3. *Run*.

Il file incollato è uguale al codice di `src/`: la build toglie solo i
tipi di TypeScript, i commenti, le righe `import` e la parola `export`. Per conservare i
commenti usa `npm run sandcastle -- --comments`.

Se modifichi qualcosa direttamente in Sandcastle, riporta la modifica in
`src/`: la build successiva sovrascrive `dist/sandcastle.js`.

## Pubblicare su GitHub Pages

Il sito sarà all'indirizzo `https://<utente>.github.io/<repository>/`.
Con un account GitHub gratuito il repository deve essere **pubblico**.

### Una volta sola: token di Cesium ion

Fuori da Sandcastle serve un token proprio per le mappe di Cesium ion
(gratuito):

1. Crea un account su <https://ion.cesium.com> e apri *Access Tokens*.
2. *Create token*, con gli ambiti predefiniti.
3. In *Allowed URLs* inserisci `https://<utente>.github.io`: il token è
   visibile nel codice della pagina, così funziona solo sul tuo sito.
4. Copia il token in `pages.config.json`, campo `"cesiumIonToken"`.

Senza token la pagina usa quello predefinito di Cesium, valido solo per
prove: mostra un avviso e può smettere di funzionare.

### A ogni pubblicazione

1. `npm run pages` genera `docs/` con:
   - `index.html`: CesiumJS caricato da CDN (jsDelivr), nella stessa
     versione installata da npm;
   - `sandcastle.js`: lo stesso script che si incolla in Sandcastle;
   - `.nojekyll`: GitHub pubblica i file così come sono.
2. Carica i file nella cartella `docs/` del repository:
   - **dal sito di GitHub**: apri il repository, *Add file → Upload
     files*, trascina la cartella `docs` e conferma con *Commit changes*;
   - **oppure con Git**, se l'intero progetto è nel repository:
     `git add docs`, `git commit`, `git push`.
3. Solo la prima volta: *Settings → Pages → Build and deployment →
   Source: Deploy from a branch*, ramo `main`, cartella `/docs`, *Save*.
4. Dopo uno o due minuti il link compare in *Settings → Pages*
   (*Visit site*).

## Regole per i sorgenti

Dipendenze consentite (ogni livello conosce solo quelli alla sua destra):

| Livello | Può importare |
|---|---|
| View | `geometry/`, `view/` — mai `model/` né `services/`: riceve il ViewModel dal costruttore |
| ViewModel | `model/`, `persistence/`, `services/interfaces.ts`, `geometry/` — mai DOM, `viewer` o implementazioni concrete dei servizi |
| Persistence | `geometry/` — legge e scrive il formato dei file, senza conoscere modello né ViewModel |
| Model | `geometry/` e Cesium solo come libreria matematica — mai `viewer`, `document` né l'orologio di Cesium (il tempo è in secondi simulati dall'inizio) |

- **Vista**: solo presentazione. Costruisce i controlli, inoltra le
  azioni ai comandi del ViewModel e si aggiorna agli eventi `"change"`
  e `"frame"`. Nessuna regola di business (limiti, validazioni, quando
  un comando è permesso).
- **Regole di business** nel modello (validità delle condizioni
  iniziali) o nel ViewModel (regole dell'interfaccia).
- **Sorgenti esterne** (tempo, posizione geografica) solo tramite le
  interfacce di `src/services/interfaces.ts`. Una nuova sorgente:
  interfaccia in `interfaces.ts`, implementazione in un file a parte,
  collegamento in `main.ts`.
- La vista può importare dal ViewModel solo tipi, con `import type`.
- Sintassi dei moduli: `export const/let/function/class` e
  `import { ... } from "..."`. La build ricava l'ordine dei file dagli
  import a partire da `src/main.ts`.
- Nomi di primo livello diversi in ogni file: dopo la build i file
  condividono lo stesso ambito (la build segnala i duplicati).

## Test

**Unitari del modello**:
- `test/geometry.test.ts`: terna Est-Nord-Su (anche ai poli), operazioni
  sui vettori, velocità in un sistema rotante, angoli;
- `test/curves.test.ts`: retta e cerchio delle maniglie: sezioni, posa,
  punto più vicino al raggio del mouse;
- `test/enuFrame.test.ts`: conversioni dei vettori tra componenti ENU e
  coordinate cartesiane;
- `test/localVector.test.ts`: regole di validità del vettore
  locale e conversioni tra componenti ENU e
  modulo/azimuth/elevazione;
- `test/particle.test.ts`: regole di validità delle condizioni
  iniziali, stato iniziale, coerenza tra velocità relativa e assoluta
  (`v_ECI = v_ECEF + ω × r`), frecce della velocità, terne
  nella posizione iniziale, traiettorie;
- `test/numberedList.test.ts`: insieme ordinato di elementi numerati;
- `test/sceneNode.test.ts`: relazioni padre-figlio, trasformazioni tra
  i sistemi dei nodi, gerarchia della scena della simulazione;
- `test/camera.test.ts`: posa delle telecamere ferma in ECI o in ECEF,
  inquadratura iniziale;
- `test/simulation.test.ts`: gravità con e senza J2 e J4, superficie, asse
  di rotazione, registrazione della traiettoria, conservazione
  dell'energia, rimbalzi, deriva su Terra sferica ed ellissoidale,
  scivolamento sulla superficie e distacco;
- `test/referenceCases.test.ts`: casi di riferimento della certificazione,
  confrontati con i valori dello stato: scivolamento, soglia del distacco,
  energia e momento angolare delle traiettorie radenti, rimbalzi piccoli e
  frequenti (velocità e quota mai negativa), orologio di test (avanzamenti,
  moti di riferimento, stesso stato dell'orologio utente). Valori attesi e
  tolleranze non si adattano al risultato del codice.

`test/modelDiagram.test.ts` verifica che lo schema in `specs/MODEL.md`
contenga esattamente le classi esportate da `src/model/` e le loro
ereditarietà.

`test/build.test.ts` verifica che la build tolga i commenti senza toccare
il resto del codice.

`test/helpers.ts` contiene gli strumenti comuni per creare la gerarchia
minima della scena e configurare particelle e simulazioni, e i servizi
finti (orologio, geolocalizzazione, file).

**Unitari del ViewModel** (`test/viewModel.test.ts`, senza browser, con
orologio, geolocalizzazione e file finti): play/pausa e blocco dei controlli,
Reset, posizione iniziale e velocità iniziale bloccate in pausa,
longitudine ai poli, maniglie della posizione e della velocità (modalità e
trascinamento),
particelle (aggiunta, rimozione, selezione, salvataggio e apertura),
selezione del punto,
posizione del PC, stato di ogni istante, traiettorie, telecamere
indipendenti, comando di avanzamento con l'orologio di test.

`test/particleSphere.test.ts` prova il centro della sfera e che frecce,
terne, maniglie e traiettorie siano disegnate rispetto a quel punto;
`test/particlePlacement.test.ts` la posizione di una nuova particella
accanto a una già presente, anche vicino ai poli e con il parallelo pieno.

`test/cartesianControl.test.ts` e `test/sphericalControl.test.ts` provano
i controlli generici cartesiano e sferico su un punto e un vettore
qualsiasi, senza particella né simulazione. `test/listControl.test.ts` fa
lo stesso con il controllo a elenco.

**Unitari dei servizi** (`test/services.test.ts`, con oggetti finti al posto
di quelli del browser): orologio di Cesium, orologio di test (scatti di
10 s), geolocalizzazione, apertura e salvataggio dei file, errori previsti e
imprevisti.

**End-to-end** (`e2e/app.spec.ts`, browser: Edge su Windows, Chromium
altrove; si può forzare con la variabile `PW_CHANNEL`, es. `chrome`): avvio senza errori, play/pausa e
controlli disattivati, stop dopo una simulazione (regressione del bug
"This object was destroyed"), pulsante *Posizione iniziale*, longitudine
ciclica, latitudine limitata, coerenza delle velocità nei campi,
stato (posizione aggiornata, zero senza segno, longitudine vicina a 360°),
comando di avanzamento con e senza `?clock=test`,
particelle (pannello senza particelle, aggiunta, rimozione, selezione
dall'elenco e con il clic nella scena, anche durante la simulazione,
salvataggio e apertura di un file),
caselle di *Visualizzazione*, telecamere ECI ed ECEF indipendenti, comandi
del mouse e del touch (rotazioni con inerzia, pan, zoom),
maniglia della posizione (focus, trascinamento in latitudine e quota, anche
lontano dalla Terra senza attenuazione, cambio
di modalità con il clic), maniglie della velocità (una sola visibile,
secondo la colonna con il focus; trascinamento di modulo, azimuth ed
elevazione), posizione e velocità bloccate in pausa e longitudine ai
poli.

I test end-to-end bloccano le richieste di rete (mappe di Cesium ion):
non dipendono dalla connessione. La pagina locale usa la build **non
minificata** di Cesium, come Sandcastle, così emergono gli stessi
controlli di errore.

Su una macchina senza scheda video (per esempio un server di
integrazione continua) imposta `PW_SOFTWARE_GL=1` per usare WebGL
software.

## Sviluppo con gli agenti

Gli agenti di Claude Code sono quattro (`.claude/agents/`).
`/feature <descrizione>` sviluppa una modifica con i primi due:

- `developer` (`.claude/agents/developer.md`) scrive il codice e i test. Ha
  competenze di architettura e sviluppo del software, algebra lineare e
  vettoriale, geometria differenziale;
- `certifier` (`.claude/agents/certifier.md`) verifica i requisiti usando
  l'app nel browser, senza leggere il codice. Ha competenze di fisica
  generale e dell'atmosfera;
- `designer` (`.claude/agents/designer.md`) valuta l'aspetto e l'usabilità
  dell'interfaccia usando l'app nel browser e propone le modifiche alle
  specifiche;
- `spec-reviewer` (`.claude/agents/spec-reviewer.md`) controlla la forma
  delle specifiche: struttura, termini, duplicazioni e riferimenti.

I requisiti in `specs/` si approvano prima dello sviluppo. Se a un agente manca
un'informazione o ha un dubbio sul metodo di verifica, lo chiede all'utente,
mai all'altro agente.
`/feature certifica <parte>` verifica una parte già esistente. Il ciclo
completo è in `.claude/skills/feature/SKILL.md`.

## Debug in VS Code

Nel pannello *Esegui e debug* (`Ctrl+Shift+D`) scegli **Debug in Edge**
oppure **Debug in Chrome**: viene avviato `npm run dev` e si apre la
pagina locale. I breakpoint si mettono direttamente nei file di `src/`,
grazie alla mappa sorgente `dist/sandcastle.js.map`.

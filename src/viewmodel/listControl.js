// ============================================================
// listControl.js — Controllo a elenco generico: stato e comandi
// dell'elenco e dei pulsanti con cui si aggiungono, si tolgono e si
// selezionano gli elementi di un insieme (vedi LIST_CONTROL.md).
//
// Parametri di un'istanza:
//   insieme controllato e nome base -> SelectableList (modello)
//   regola di creazione             -> create()
//   condizione di modifica          -> isActive()
//   effetto della modifica          -> edit(change)
//   effetto della selezione         -> onSelect()
// La sezione del pannello e la figura degli elementi sono scelte dalle
// viste.
// ============================================================

export class ListControl {
    #list;
    #create;
    #isActive;
    #edit;
    #onSelect;
    #notify;

    // "list": insieme controllato (SelectableList);
    // "create()": restituisce un nuovo elemento da aggiungere;
    // "isActive()": vero se si possono aggiungere e togliere elementi;
    // "edit(change)": esegue la modifica change() con i suoi effetti
    //   sull'applicazione, oppure la ignora se non è permessa;
    // "onSelect()": chiamata dopo ogni cambio dell'elemento selezionato;
    // "notify()": avvisa le viste che la selezione è cambiata.
    constructor(list, { create, isActive, edit, onSelect, notify }) {
        this.#list = list;
        this.#create = create;
        this.#isActive = isActive;
        this.#edit = edit;
        this.#onSelect = onSelect;
        this.#notify = notify;
    }

    // Elementi nell'ordine dell'elenco: [{ id, name }].
    get entries() {
        return this.#list.entries.map(({ id, name }) => ({ id, name }));
    }

    // Numero dell'elemento selezionato; null se l'insieme è vuoto.
    get selectedId() {
        return this.#list.selectedId;
    }

    // Vero se si può aggiungere un elemento.
    get canAdd() {
        return this.#isActive();
    }

    // Vero se si può togliere l'elemento selezionato.
    get canRemove() {
        return this.#isActive() && !this.#list.isEmpty;
    }

    // Aggiunge un nuovo elemento e lo seleziona.
    add() {
        this.#changeList(() => this.#list.add(this.#create()));
    }

    // Toglie l'elemento selezionato.
    remove() {
        this.#changeList(() => this.#list.removeSelected());
    }

    // Seleziona l'elemento con numero "id" (ignorato se non esiste; la
    // notifica riallinea comunque le viste).
    select(id) {
        this.#list.select(id);
        this.#onSelect();
        this.#notify();
    }

    // Modifica dell'insieme, che cambia anche l'elemento selezionato.
    #changeList(change) {
        this.#edit(() => {
            change();
            this.#onSelect();
        });
    }
}

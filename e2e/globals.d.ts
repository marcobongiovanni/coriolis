// ============================================================
// globals.d.ts — Nomi globali della pagina usati dal codice che i test
// end-to-end eseguono nel browser. Serve solo al controllo dei tipi.
// ============================================================

// Cesium è caricato dalla pagina.
declare const Cesium: typeof import("cesium");

// Valori che i test scrivono nella pagina e poi rileggono.
interface Window {
    __renderErrors: string[];
    __delays: { seconds: number; delay: number }[];
    __saved?: { name: string; text: string };
}

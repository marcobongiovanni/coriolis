// ============================================================
// dom.js — Strumenti DOM comuni al pannello e alle sue finestre.
// ============================================================

// Crea un elemento DOM con le proprietà e i figli indicati.
export function element(tag, properties, children) {
    const node = Object.assign(document.createElement(tag), properties);
    node.append(...(children || []));
    return node;
}

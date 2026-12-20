// ============================================================
// dom.ts — Strumenti DOM comuni al pannello e alle sue finestre.
// ============================================================

// Crea un elemento DOM con le proprietà e i figli indicati.
export function element<K extends keyof HTMLElementTagNameMap>(
    tag: K, properties?: Partial<HTMLElementTagNameMap[K]>, children?: (Node | string)[]
): HTMLElementTagNameMap[K] {
    const node = Object.assign(document.createElement(tag), properties);
    node.append(...(children || []));
    return node;
}

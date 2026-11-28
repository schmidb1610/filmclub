// Filmclub · kleine Hilfe zum Bauen von Seitenelementen.
// Es wird nie innerHTML benutzt: Alles, was Mitglieder schreiben (Namen, Kommentare),
// landet als reiner Text auf der Seite und kann keinen Code einschleusen.

export function h(tag, props, ...kinder) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "value") el.value = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  anhaengen(el, kinder);
  return el;
}

function anhaengen(el, kinder) {
  for (const k of kinder.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

/** Leert einen Container und setzt neuen Inhalt ein. */
export function ersetze(container, ...kinder) {
  container.replaceChildren();
  anhaengen(container, kinder);
}

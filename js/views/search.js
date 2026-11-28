// Filmclub · Filmsuche über TMDB (alle Treffer laufen durch den Proxy)
import { h } from "../dom.js";
import { suche, meldung } from "../api.js";
import { filmKarte } from "../ui.js";

const MIN_ZEICHEN = 2;
const VERZOEGERUNG_MS = 450;
const MAX_SEITE = 10; // wie im Proxy

function anfangsSuche() {
  const teil = location.hash.split("?")[1] ?? "";
  return (new URLSearchParams(teil).get("q") ?? "").slice(0, 100);
}

export async function suchSeite(_args, ctx) {
  const eingabe = h("input", {
    id: "q", name: "q", type: "search", placeholder: "Filmtitel suchen …", autocomplete: "off",
    autocapitalize: "none", spellcheck: "false", enterkeyhint: "search", maxlength: 100,
    "aria-label": "Filmtitel",
  });
  const status = h("p", { class: "status", role: "status" });
  const raster = h("div", { class: "grid" });
  const mehr = h("div", { class: "actions", hidden: true });

  let lauf = 0;       // verwirft veraltete Antworten, wenn schon weitergetippt wurde
  let verzoegerung = null;

  function setzeStatus(text, istFehler = false) {
    status.textContent = text;
    status.className = istFehler ? "status error" : "status";
    status.hidden = text === "";
  }

  async function lade(q, seite) {
    const nr = ++lauf;
    mehr.hidden = true;
    if (seite === 1) {
      raster.replaceChildren();
      setzeStatus("Sucht …");
    }
    try {
      const antwort = await suche(q, seite);
      if (nr !== lauf || !ctx.aktuell()) return;
      const treffer = antwort.results ?? [];
      if (seite === 1 && treffer.length === 0) {
        setzeStatus(`Keine Treffer für „${q}“.`);
        return;
      }
      setzeStatus("");
      raster.append(...treffer.map(filmKarte));
      if (seite < Math.min(antwort.total_pages ?? 1, MAX_SEITE)) {
        mehr.replaceChildren(h("button", { class: "btn secondary", type: "button", onclick: () => lade(q, seite + 1) }, "Mehr Treffer laden"));
        mehr.hidden = false;
      }
    } catch (e) {
      if (nr !== lauf || !ctx.aktuell()) return;
      setzeStatus(meldung(e), true);
    }
  }

  function bei(q) {
    clearTimeout(verzoegerung);
    const text = q.trim();
    history.replaceState(null, "", text ? `#/suche?q=${encodeURIComponent(text)}` : "#/suche");
    if (text.length < MIN_ZEICHEN) {
      lauf++;
      raster.replaceChildren();
      mehr.hidden = true;
      setzeStatus(text ? `Tippe mindestens ${MIN_ZEICHEN} Zeichen.` : "Such nach einem Filmtitel, auch auf Englisch oder im Original.");
      return;
    }
    verzoegerung = setTimeout(() => lade(text, 1), VERZOEGERUNG_MS);
  }

  eingabe.addEventListener("input", () => bei(eingabe.value));
  eingabe.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(verzoegerung);
      const text = eingabe.value.trim();
      if (text.length >= MIN_ZEICHEN) lade(text, 1);
    }
  });

  const start = anfangsSuche();
  eingabe.value = start;
  if (start.trim().length >= MIN_ZEICHEN) lade(start.trim(), 1);
  else setzeStatus("Such nach einem Filmtitel, auch auf Englisch oder im Original.");

  return h("div", {},
    h("div", { class: "page-head" }, h("h1", { text: "Suche" })),
    h("div", { class: "searchbar" }, eingabe),
    status,
    raster,
    mehr,
  );
}

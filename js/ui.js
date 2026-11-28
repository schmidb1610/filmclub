// Filmclub · gemeinsame Darstellungsbausteine
import { h } from "./dom.js";

const POSTER_BASIS = "https://image.tmdb.org/t/p/w342";
const POSTER_MUSTER = /^\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/;

/** Poster-Adresse nur, wenn der Pfad aus TMDB wie ein Dateiname aussieht (kein Einschleusen). */
export function posterUrl(pfad) {
  return typeof pfad === "string" && POSTER_MUSTER.test(pfad) ? POSTER_BASIS + pfad : null;
}

/** Poster mit Platzhalter, falls es keins gibt. */
export function poster(film) {
  const url = posterUrl(film?.poster_path);
  const titel = film?.title || "Unbekannter Film";
  return h("div", { class: "art" },
    url
      ? h("img", { src: url, alt: `Poster: ${titel}`, loading: "lazy", decoding: "async", width: 342, height: 513 })
      : h("span", { class: "art-title", text: titel }),
  );
}

const PROFIL_BASIS = "https://image.tmdb.org/t/p/w185";

export function profilbildUrl(pfad) {
  return typeof pfad === "string" && POSTER_MUSTER.test(pfad) ? PROFIL_BASIS + pfad : null;
}

/** „Keanu Reeves" → „KR". Für Personen ohne Foto. */
export function initialen(name) {
  const teile = String(name ?? "").split(/\s+/).filter(Boolean);
  if (!teile.length) return "?";
  const erste = Array.from(teile[0])[0];
  const letzte = teile.length > 1 ? Array.from(teile[teile.length - 1])[0] : "";
  return (erste + letzte).toUpperCase();
}

export function personKarte(person) {
  const url = profilbildUrl(person.profile_path);
  return h("div", { class: "person", role: "listitem" },
    h("div", { class: "art" },
      url
        ? h("img", { src: url, alt: `Foto: ${person.name}`, loading: "lazy", decoding: "async", width: 185, height: 278 })
        : h("span", { class: "initialen", "aria-hidden": "true", text: initialen(person.name) }),
    ),
    h("div", { class: "name", text: person.name }),
    person.character ? h("div", { class: "rolle", text: person.character }) : null,
  );
}

export function jahr(film) {
  const j = String(film?.release_date ?? "").slice(0, 4);
  return /^\d{4}$/.test(j) ? j : "";
}

export function filmKarte(film) {
  return h("a", { class: "film-card", href: `#/film/${film.id}` },
    poster(film),
    h("div", { class: "t", text: film.title || "Ohne Titel" }),
    h("div", { class: "y", text: jahr(film) }),
  );
}

export function punkte(n) {
  return h("span", { class: "score", "aria-label": `${n} von 10 Punkten` }, String(n), h("small", { text: "/10" }));
}

export function durchschnitt(zahlen) {
  if (!zahlen.length) return null;
  return zahlen.reduce((a, b) => a + b, 0) / zahlen.length;
}

export function formatDurchschnitt(n) {
  return n.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function laufzeit(min) {
  if (!Number.isInteger(min) || min <= 0) return "";
  const h_ = Math.floor(min / 60);
  const m = min % 60;
  return h_ ? `${h_} Std. ${m} Min.` : `${m} Min.`;
}

const datum = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", year: "numeric" });
const relativ = new Intl.RelativeTimeFormat("de", { numeric: "auto" });

export function formatDatum(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : datum.format(d);
}

/** „vor 3 Std.", „gestern" … bis zu einer Woche, danach das Datum. */
export function vor(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sek = Math.round((d.getTime() - Date.now()) / 1000);
  const a = Math.abs(sek);
  if (a < 60) return "gerade eben";
  if (a < 3600) return relativ.format(Math.round(sek / 60), "minute");
  if (a < 86400) return relativ.format(Math.round(sek / 3600), "hour");
  if (a < 7 * 86400) return relativ.format(Math.round(sek / 86400), "day");
  return datum.format(d);
}

export function kurzText(text, max = 140) {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

export function laden(text = "Lädt …") {
  return h("p", { class: "status", role: "status", text });
}

export function fehler(text, erneut) {
  return h("div", { class: "status error", role: "alert" },
    h("p", { text }),
    erneut ? h("div", { class: "actions" }, h("button", { class: "btn secondary", type: "button", onclick: erneut }, "Erneut versuchen")) : null,
  );
}

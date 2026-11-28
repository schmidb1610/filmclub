// Filmclub · Filmseite: Film, eigene Bewertung, Bewertungen aller Freunde mit Durchschnitt
import { h } from "../dom.js";
import {
  filmDetail, bewertungenZuFilm, istGemerkt, merken, entmerken,
  bewertungSpeichern, bewertungLoeschen, meldung,
} from "../api.js";
import { poster, personKarte, jahr, laufzeit, punkte, durchschnitt, formatDurchschnitt, formatDatum, vor } from "../ui.js";

const MAX_KOMMENTAR = 2000;

export async function filmSeite([idText], ctx) {
  const id = Number(idText);
  const [film, geladen, gemerkt0] = await Promise.all([filmDetail(id), bewertungenZuFilm(id), istGemerkt(id)]);

  if (!film) {
    return h("div", { class: "page-head" },
      h("h1", { text: "Film nicht gefunden" }),
      h("p", { text: "Diese Nummer kennt TMDB nicht." }),
      h("div", { class: "actions" }, h("a", { class: "btn", href: "#/suche" }, "Zur Suche")),
    );
  }
  document.title = `${film.title} · Filmclub`;

  let bewertungen = geladen;
  let gemerkt = gemerkt0;
  const meine = () => bewertungen.find((b) => b.user_id === ctx.profil.id);

  // ---------------------------------------------------------------- Kopfbereich

  const merkKnopf = h("button", { class: "btn secondary", type: "button" });
  const merkNachricht = h("p", { class: "msg error", role: "alert", hidden: true });
  const zeichneMerkKnopf = () => {
    merkKnopf.textContent = gemerkt ? "Auf der Merkliste ✓" : "Merken";
    merkKnopf.setAttribute("aria-pressed", String(gemerkt));
  };
  merkKnopf.addEventListener("click", async () => {
    merkKnopf.disabled = true;
    merkNachricht.hidden = true;
    try {
      if (gemerkt) await entmerken(id); else await merken(id);
      gemerkt = !gemerkt;
    } catch (e) {
      merkNachricht.textContent = meldung(e);
      merkNachricht.hidden = false;
    }
    zeichneMerkKnopf();
    merkKnopf.disabled = false;
  });
  zeichneMerkKnopf();

  const fakten = [
    jahr(film),
    laufzeit(film.runtime),
    film.directors?.length ? `Regie: ${film.directors.join(", ")}` : "",
  ].filter(Boolean);
  const kopf = h("section", { class: "card hero-card", "aria-labelledby": "film-titel" },
    h("div", { class: "hero" },
      poster(film),
      h("div", {},
        h("h1", { id: "film-titel", text: film.title || "Ohne Titel" }),
        film.original_title && film.original_title !== film.title
          ? h("p", { class: "orig", text: `Originaltitel: ${film.original_title}` }) : null,
        fakten.length ? h("div", { class: "facts" }, fakten.map((f) => h("span", { text: f }))) : null,
        film.genres?.length ? h("div", { class: "chips" }, film.genres.map((g) => h("span", { class: "chip", text: g }))) : null,
        h("div", { class: "actions" }, merkKnopf),
        merkNachricht,
      ),
    ),
    h("p", { class: "overview", text: film.overview || "Keine deutsche Beschreibung vorhanden." }),
  );

  // ---------------------------------------------------------------- eigene Bewertung

  let score = meine()?.score ?? null;
  const skala = h("div", { class: "scale", role: "group", "aria-label": "Punkte von 1 bis 10" });
  const knoepfe = Array.from({ length: 10 }, (_, i) => {
    const n = i + 1;
    return h("button", {
      type: "button", "aria-label": `${n} ${n === 1 ? "Punkt" : "Punkte"}`, "aria-pressed": "false", text: String(n),
      onclick: () => { score = n; zeichneSkala(); },
    });
  });
  skala.append(...knoepfe);

  const kommentar = h("textarea", {
    id: "kommentar", name: "kommentar", maxlength: MAX_KOMMENTAR, rows: 4,
    placeholder: "Was hat dir gefallen oder nicht gefallen? (freiwillig)",
    value: meine()?.comment ?? "",
  });
  const zaehler = h("div", { class: "counter", "aria-hidden": "true" });
  const spoiler = h("input", { id: "spoiler", name: "spoiler", type: "checkbox" });
  spoiler.checked = Boolean(meine()?.has_spoiler);

  const speichern = h("button", { class: "btn", type: "submit" });
  const loeschen = h("button", { class: "btn danger", type: "button" }, "Bewertung löschen");
  const formNachricht = h("p", { class: "msg", role: "status", hidden: true });

  function zeigeFormNachricht(text, art = "") {
    formNachricht.className = `msg ${art}`.trim();
    formNachricht.textContent = text;
    formNachricht.hidden = false;
  }
  function zeichneSkala() {
    knoepfe.forEach((k, i) => k.setAttribute("aria-pressed", String(score === i + 1)));
    speichern.disabled = score == null;
  }
  function zeichneFormular() {
    speichern.textContent = meine() ? "Änderung speichern" : "Bewertung speichern";
    loeschen.hidden = !meine();
    zaehler.textContent = `${kommentar.value.length} / ${MAX_KOMMENTAR}`;
    zeichneSkala();
  }
  kommentar.addEventListener("input", () => { zaehler.textContent = `${kommentar.value.length} / ${MAX_KOMMENTAR}`; });

  const formular = h("form", {
    class: "form",
    onsubmit: async (e) => {
      e.preventDefault();
      if (score == null) return;
      speichern.disabled = true;
      formNachricht.hidden = true;
      try {
        await bewertungSpeichern({
          vorhandenId: meine()?.id, tmdbId: id, score, comment: kommentar.value, hasSpoiler: spoiler.checked,
        });
        bewertungen = await bewertungenZuFilm(id);
        zeichneBewertungen();
        zeigeFormNachricht("Gespeichert.", "ok");
      } catch (err) {
        zeigeFormNachricht(meldung(err), "error");
      }
      zeichneFormular();
    },
  },
    h("div", { class: "field" }, h("span", { class: "label", id: "l-punkte", text: "Deine Punkte" }), skala),
    h("div", { class: "field" },
      h("label", { for: "kommentar", text: "Dein Kommentar" }),
      kommentar,
      zaehler,
    ),
    h("label", { class: "switch", for: "spoiler" }, spoiler, "Kommentar enthält Spoiler"),
    h("div", { class: "actions" }, speichern, loeschen),
    formNachricht,
  );

  loeschen.addEventListener("click", async () => {
    if (!meine() || !window.confirm("Deine Bewertung wirklich löschen?")) return;
    loeschen.disabled = true;
    try {
      await bewertungLoeschen(meine().id);
      bewertungen = await bewertungenZuFilm(id);
      score = null;
      kommentar.value = "";
      spoiler.checked = false;
      zeichneBewertungen();
      zeigeFormNachricht("Bewertung gelöscht.", "ok");
    } catch (err) {
      zeigeFormNachricht(meldung(err), "error");
    }
    loeschen.disabled = false;
    zeichneFormular();
  });

  // ---------------------------------------------------------------- Bewertungen aller

  const bewertungenBox = h("div");

  function bewertung(b) {
    const eigene = b.user_id === ctx.profil.id;
    const name = `${b.profiles?.display_name ?? "Unbekannt"}${eigene ? " (du)" : ""}`;
    return h("article", { class: "review" },
      h("div", { class: "head" },
        h("div", {},
          h("span", { class: "who", text: name }),
          h("div", { class: "when", title: formatDatum(b.updated_at), text: vor(b.updated_at) }),
        ),
        punkte(b.score),
      ),
      b.comment
        ? (b.has_spoiler
          ? h("details", {}, h("summary", { text: "Spoiler-Kommentar anzeigen" }), h("p", { class: "text", text: b.comment }))
          : h("p", { class: "text", text: b.comment }))
        : null,
    );
  }

  function zeichneBewertungen() {
    const n = bewertungen.length;
    const schnitt = durchschnitt(bewertungen.map((b) => b.score));
    bewertungenBox.replaceChildren(
      h("div", { class: "avg" },
        schnitt == null
          ? h("span", { class: "sub", text: "Noch keine Bewertung" })
          : [
            h("span", { class: "big", text: formatDurchschnitt(schnitt) }),
            h("span", { class: "sub", text: `Durchschnitt aus ${n} ${n === 1 ? "Bewertung" : "Bewertungen"}` }),
          ],
      ),
      n
        ? h("div", { class: "reviews" }, bewertungen.map(bewertung))
        : h("p", { class: "help", text: "Sei die erste Person, die diesen Film bewertet." }),
    );
  }

  zeichneBewertungen();
  zeichneFormular();

  return h("div", {},
    h("div", { class: "page-head" }, h("a", { class: "help", href: "#/suche", text: "← Zur Suche" })),
    kopf,
    film.cast?.length
      ? h("section", { class: "card stack", "aria-labelledby": "h-cast" },
        h("h2", { id: "h-cast", text: "Besetzung" }),
        h("div", { class: "cast", role: "list", "aria-label": "Darsteller" }, film.cast.map(personKarte)),
      )
      : null,
    h("div", { class: "stack two" },
      h("section", { class: "card", "aria-labelledby": "h-meine" },
        h("h2", { id: "h-meine", text: "Meine Bewertung" }),
        h("div", { class: "stack" }, formular),
      ),
      h("section", { class: "card", "aria-labelledby": "h-alle" },
        h("h2", { id: "h-alle", text: "Bewertungen der Freunde" }),
        h("div", { class: "stack" }, bewertungenBox),
      ),
    ),
  );
}

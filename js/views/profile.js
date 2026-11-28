// Filmclub · Profil: eigene Bewertungen, Anzeigename, Abmelden, Konto löschen
import { h } from "../dom.js";
import { meineBewertungen, filme, sitzung, nameAendern, abmelden, kontoLoeschen, meldung } from "../api.js";
import { poster, punkte, vor, kurzText } from "../ui.js";

const BESTAETIGUNGSWORT = "löschen";

export async function profilSeite(_args, ctx) {
  const [liste, s] = await Promise.all([meineBewertungen(), sitzung()]);
  let karte = new Map();
  try {
    karte = await filme(liste.map((b) => b.tmdb_id));
  } catch (e) {
    console.error(e);
  }

  // ---------------------------------------------------------------- Bewertungen

  const eintrag = (b) => {
    const film = karte.get(b.tmdb_id);
    return h("a", { class: "item", href: `#/film/${b.tmdb_id}` },
      poster(film ?? { title: "Titel nicht verfügbar" }),
      h("div", {},
        h("div", { class: "head" },
          h("div", { class: "title", text: film?.title ?? "Titel nicht verfügbar" }),
          punkte(b.score),
        ),
        h("div", { class: "meta", text: vor(b.updated_at) }),
        b.comment
          ? (b.has_spoiler
            ? h("p", { class: "spoiler-note", text: "Dein Kommentar enthält Spoiler." })
            : h("p", { class: "snippet", text: kurzText(b.comment) }))
          : null,
      ),
    );
  };

  // ---------------------------------------------------------------- Anzeigename

  const nameFeld = h("input", {
    id: "anzeigename", name: "anzeigename", type: "text", required: true, minlength: 2, maxlength: 30,
    autocomplete: "nickname", value: ctx.profil.display_name,
  });
  const nameKnopf = h("button", { class: "btn", type: "submit" }, "Namen speichern");
  const nameNachricht = h("p", { class: "msg", role: "status", hidden: true });
  const nameFormular = h("form", {
    class: "form",
    onsubmit: async (e) => {
      e.preventDefault();
      nameKnopf.disabled = true;
      nameNachricht.hidden = true;
      try {
        await nameAendern(nameFeld.value);
        ctx.profil.display_name = nameFeld.value.trim().replace(/\s+/g, " ");
        nameFeld.value = ctx.profil.display_name;
        nameNachricht.className = "msg ok";
        nameNachricht.textContent = "Name gespeichert.";
      } catch (err) {
        nameNachricht.className = "msg error";
        nameNachricht.textContent = meldung(err);
      }
      nameNachricht.hidden = false;
      nameKnopf.disabled = false;
    },
  },
    h("div", { class: "field" },
      h("label", { for: "anzeigename", text: "Anzeigename" }),
      nameFeld,
      h("p", { class: "help", text: "So sehen dich alle Mitglieder bei deinen Bewertungen." }),
    ),
    h("div", { class: "actions" }, nameKnopf),
    nameNachricht,
  );

  // ---------------------------------------------------------------- Konto löschen

  const bestaetigung = h("input", {
    id: "loesch-bestaetigung", type: "text", autocomplete: "off", autocapitalize: "none", spellcheck: "false",
    "aria-describedby": "loesch-hilfe",
  });
  const endgueltig = h("button", { class: "btn danger", type: "button", disabled: true }, "Jetzt endgültig löschen");
  const loeschNachricht = h("p", { class: "msg error", role: "alert", hidden: true });
  const loeschBereich = h("div", { class: "stack", hidden: true },
    h("p", { text: "Das löscht dein Login, deinen Anzeigenamen, alle deine Bewertungen und Kommentare und deine Merkliste. Das lässt sich nicht rückgängig machen." }),
    h("div", { class: "field" },
      h("label", { for: "loesch-bestaetigung", text: `Zur Bestätigung „${BESTAETIGUNGSWORT}“ eintippen` }),
      bestaetigung,
      h("p", { class: "help", id: "loesch-hilfe", text: "Danach kannst du dich nur mit einer neuen Einladung wieder anmelden." }),
    ),
    h("div", { class: "actions" }, endgueltig),
    loeschNachricht,
  );
  bestaetigung.addEventListener("input", () => {
    endgueltig.disabled = bestaetigung.value.trim().toLowerCase() !== BESTAETIGUNGSWORT;
  });
  endgueltig.addEventListener("click", async () => {
    endgueltig.disabled = true;
    loeschNachricht.hidden = true;
    // Hinweis vorab setzen: Das Abmelden löst sofort den Wechsel zur Anmeldeseite aus.
    ctx.setHinweis("Dein Konto und alle deine Daten wurden gelöscht.");
    try {
      await kontoLoeschen();
    } catch (err) {
      ctx.setHinweis(null);
      loeschNachricht.textContent = meldung(err);
      loeschNachricht.hidden = false;
      endgueltig.disabled = false;
    }
  });
  const loeschOeffner = h("button", {
    class: "btn danger", type: "button", "aria-expanded": "false", "aria-controls": "loesch-bereich",
    onclick: () => {
      loeschBereich.hidden = !loeschBereich.hidden;
      loeschOeffner.setAttribute("aria-expanded", String(!loeschBereich.hidden));
      if (!loeschBereich.hidden) bestaetigung.focus();
    },
  }, "Konto und alle meine Daten löschen");
  loeschBereich.id = "loesch-bereich";

  return h("div", {},
    h("div", { class: "page-head" },
      h("h1", { text: "Profil" }),
      h("p", { text: s?.user?.email ?? "" }),
    ),

    h("section", { class: "section", "aria-labelledby": "h-bew" },
      h("div", { class: "section-head" },
        h("h2", { id: "h-bew", text: "Meine Bewertungen" }),
        liste.length ? h("span", { class: "hint", text: String(liste.length) }) : null,
      ),
      liste.length
        ? h("div", { class: "list" }, liste.map(eintrag))
        : h("div", { class: "empty" },
          h("p", { text: "Du hast noch keinen Film bewertet." }),
          h("div", { class: "actions" }, h("a", { class: "btn", href: "#/suche" }, "Film suchen")),
        ),
    ),

    h("section", { class: "section card", "aria-labelledby": "h-name" },
      h("h2", { id: "h-name", text: "Anzeigename" }),
      h("div", { class: "stack" }, nameFormular),
    ),

    h("section", { class: "section", "aria-labelledby": "h-konto" },
      h("h2", { id: "h-konto", text: "Konto" }),
      h("div", { class: "actions" },
        h("button", { class: "btn secondary", type: "button", onclick: () => abmelden() }, "Abmelden"),
      ),
    ),

    h("section", { class: "section zone", "aria-labelledby": "h-gefahr" },
      h("h2", { id: "h-gefahr", text: "Gefahrenbereich" }),
      h("p", { text: "Hier kannst du dein Konto samt aller Daten entfernen." }),
      h("div", { class: "actions" }, loeschOeffner),
      loeschBereich,
    ),
  );
}

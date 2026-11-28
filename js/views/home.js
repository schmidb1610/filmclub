// Filmclub · Startseite: „Zuletzt bewertet" (alle Freunde) und „Meine Merkliste"
import { h } from "../dom.js";
import { feed, merkliste, filme, meldung } from "../api.js";
import { poster, filmKarte, punkte, vor, kurzText } from "../ui.js";

export async function startSeite(_args, ctx) {
  const [bewertungen, gemerkt] = await Promise.all([feed(20), merkliste()]);

  // Titel und Poster stehen nur bei TMDB. Fällt das aus, bleibt die Seite trotzdem benutzbar.
  const ids = [...new Set([...bewertungen.map((b) => b.tmdb_id), ...gemerkt.map((m) => m.tmdb_id)])];
  let karte = new Map();
  let tmdbHinweis = null;
  try {
    karte = await filme(ids);
  } catch (e) {
    console.error(e);
    tmdbHinweis = `${meldung(e)} Titel und Poster fehlen deshalb.`;
  }

  const feedEintrag = (b) => {
    const film = karte.get(b.tmdb_id);
    const name = b.user_id === ctx.profil.id ? "Du" : (b.profiles?.display_name ?? "Unbekannt");
    return h("a", { class: "item", href: `#/film/${b.tmdb_id}` },
      poster(film ?? { title: "Titel nicht verfügbar" }),
      h("div", {},
        h("div", { class: "head" },
          h("div", { class: "title", text: film?.title ?? "Titel nicht verfügbar" }),
          punkte(b.score),
        ),
        h("div", { class: "meta", text: `${name} · ${vor(b.updated_at)}` }),
        b.comment
          ? (b.has_spoiler
            ? h("p", { class: "spoiler-note", text: "Kommentar enthält Spoiler: auf der Filmseite aufklappen." })
            : h("p", { class: "snippet", text: kurzText(b.comment) }))
          : null,
      ),
    );
  };

  const merkFilme = gemerkt.map((m) => karte.get(m.tmdb_id)).filter(Boolean);

  return h("div", {},
    h("div", { class: "page-head" },
      h("h1", { text: `Hallo, ${ctx.profil.display_name}` }),
      h("p", { text: "Das haben deine Freunde zuletzt bewertet." }),
    ),
    tmdbHinweis ? h("p", { class: "msg error spaced", role: "alert", text: tmdbHinweis }) : null,

    h("section", { class: "section", "aria-labelledby": "h-feed" },
      h("div", { class: "section-head" }, h("h2", { id: "h-feed", text: "Zuletzt bewertet" })),
      bewertungen.length
        ? h("div", { class: "list" }, bewertungen.map(feedEintrag))
        : h("div", { class: "empty" },
          h("p", { text: "Noch hat niemand etwas bewertet. Such einen Film und mach den Anfang." }),
          h("div", { class: "actions" }, h("a", { class: "btn", href: "#/suche" }, "Film suchen")),
        ),
    ),

    h("section", { class: "section", "aria-labelledby": "h-merk" },
      h("div", { class: "section-head" },
        h("h2", { id: "h-merk", text: "Meine Merkliste" }),
        gemerkt.length ? h("span", { class: "hint", text: `${gemerkt.length} ${gemerkt.length === 1 ? "Film" : "Filme"}` }) : null,
      ),
      merkFilme.length
        ? h("div", { class: "row" }, merkFilme.map(filmKarte))
        : h("div", { class: "empty" }, gemerkt.length
          ? "Die Filme deiner Merkliste konnten gerade nicht geladen werden."
          : "Noch nichts vorgemerkt. Auf jeder Filmseite gibt es den Knopf „Merken“."),
    ),
  );
}

// Filmclub · einmalige Wahl des Anzeigenamens nach der ersten Anmeldung
import { h } from "../dom.js";
import { profilAnlegen, meldung, abmelden } from "../api.js";

export function nameSeite({ onFertig }) {
  const eingabe = h("input", {
    id: "name", name: "name", type: "text", required: true, minlength: 2, maxlength: 30,
    autocomplete: "nickname", placeholder: "z. B. Ben",
  });
  const knopf = h("button", { class: "btn block", type: "submit" }, "Weiter");
  const nachricht = h("p", { class: "msg error", role: "alert", hidden: true });

  return h("section", { class: "auth" },
    h("h1", { text: "Willkommen!" }),
    h("p", { class: "lead", text: "Wie sollen dich deine Freunde bei Bewertungen sehen? Du kannst den Namen später im Profil ändern." }),
    h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        knopf.disabled = true;
        nachricht.hidden = true;
        try {
          await profilAnlegen(eingabe.value);
          onFertig();
        } catch (err) {
          nachricht.textContent = meldung(err);
          nachricht.hidden = false;
          knopf.disabled = false;
        }
      },
    },
      h("div", { class: "field" },
        h("label", { for: "name", text: "Anzeigename" }),
        eingabe,
        h("p", { class: "help", text: "2 bis 30 Zeichen. Alle Mitglieder sehen diesen Namen." }),
      ),
      knopf,
      nachricht,
    ),
    h("div", { class: "actions" },
      h("button", { class: "btn ghost", type: "button", onclick: () => abmelden() }, "Abbrechen und abmelden"),
    ),
  );
}

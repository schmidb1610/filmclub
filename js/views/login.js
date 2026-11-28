// Filmclub · Anmeldung per Magic Link
import { h } from "../dom.js";
import { linkSenden } from "../api.js";

const WARTEZEIT_S = 60;

export function anmeldeSeite({ hinweis } = {}) {
  const email = h("input", {
    id: "email", name: "email", type: "email", required: true, autocomplete: "email",
    inputmode: "email", autocapitalize: "none", spellcheck: "false", placeholder: "du@beispiel.de",
  });
  const knopf = h("button", { class: "btn block", type: "submit" }, "Anmelde-Link senden");
  const nachricht = h("p", { class: "msg", role: "status", hidden: true });

  const zeigeNachricht = (text, art = "") => {
    nachricht.className = `msg ${art}`.trim();
    nachricht.textContent = text;
    nachricht.hidden = false;
  };

  function sperre() {
    let rest = WARTEZEIT_S;
    knopf.disabled = true;
    const takt = setInterval(() => {
      rest -= 1;
      if (rest <= 0) {
        clearInterval(takt);
        knopf.disabled = false;
        knopf.textContent = "Neuen Link senden";
      } else {
        knopf.textContent = `Neuen Link senden (${rest} s)`;
      }
    }, 1000);
    knopf.textContent = `Neuen Link senden (${rest} s)`;
  }

  const formular = h("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      if (knopf.disabled) return;
      knopf.disabled = true;
      knopf.textContent = "Sendet …";
      nachricht.hidden = true;
      const ergebnis = await linkSenden(email.value.trim());
      if (ergebnis === "gesendet") {
        zeigeNachricht("Wenn diese Adresse eingeladen ist, ist ein Anmelde-Link unterwegs. Schau auch im Spam-Ordner nach. Der Link gilt eine Stunde und nur einmal.", "ok");
        sperre();
      } else if (ergebnis === "warten") {
        zeigeNachricht("Bitte warte eine Minute, bevor du einen neuen Link anforderst.", "error");
        sperre();
      } else {
        zeigeNachricht("Der Versand klappt gerade nicht. Bitte versuche es später noch einmal.", "error");
        knopf.disabled = false;
        knopf.textContent = "Anmelde-Link senden";
      }
    },
  },
    h("div", { class: "field" },
      h("label", { for: "email", text: "E-Mail-Adresse" }),
      email,
      h("p", { class: "help", text: "Kein Passwort nötig: Du bekommst einen Link per E-Mail." }),
    ),
    knopf,
    nachricht,
  );

  return h("section", { class: "auth" },
    h("h1", { text: "Filmclub" }),
    h("p", { class: "lead", text: "Unser privates Filmarchiv: Filme suchen, bewerten, kommentieren. Der Zugang ist nur auf Einladung." }),
    hinweis ? h("p", { class: `msg ${hinweis.art} spaced`, role: hinweis.art === "error" ? "alert" : "status", text: hinweis.text }) : null,
    formular,
  );
}

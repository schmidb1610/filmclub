// Filmclub · Einstieg: Anmeldezustand und Seitenwechsel (Adressteil nach #)
import { h, ersetze } from "./dom.js";
import { supabase, sitzung, meinProfil, meldung } from "./api.js";
import { laden, fehler } from "./ui.js";
import { anmeldeSeite } from "./views/login.js";
import { nameSeite } from "./views/name.js";
import { startSeite } from "./views/home.js";
import { suchSeite } from "./views/search.js";
import { filmSeite } from "./views/film.js";
import { profilSeite } from "./views/profile.js";

const app = document.getElementById("app");
const kopf = document.getElementById("topbar");
const hauptbereich = document.getElementById("inhalt");

// Fehler im Magic Link (abgelaufen, schon benutzt) kommen als #error=… zurück.
// Erfolgreiche Anmelde-Hashes (#access_token=…) verarbeitet und löscht der Supabase-Client selbst.
const linkParams = location.hash && !location.hash.startsWith("#/") ? new URLSearchParams(location.hash.slice(1)) : null;
const linkFehler = linkParams && (linkParams.get("error") || linkParams.get("error_code"));
let hinweis = linkFehler
  ? { text: "Der Link ist abgelaufen oder wurde schon benutzt. Bitte fordere einen neuen an.", art: "error" }
  : null;

const ROUTEN = [
  { re: /^\/$/, nav: "home", ansicht: startSeite },
  { re: /^\/suche$/, nav: "suche", ansicht: suchSeite },
  { re: /^\/film\/(\d{1,10})$/, nav: "suche", ansicht: filmSeite },
  { re: /^\/profil$/, nav: "profil", ansicht: profilSeite },
];

const zustand = { profil: null };
let startNr = 0;
let navNr = 0;

function pfadAusHash() {
  return location.hash.startsWith("#/") ? location.hash.slice(1).split("?")[0] : "/";
}

function zeige(...kinder) {
  ersetze(app, ...kinder);
}

async function start() {
  const nr = ++startNr;
  navNr++; // laufende Seitenwechsel verwerfen
  zeige(laden());
  try {
    const s = await sitzung();
    if (nr !== startNr) return;
    if (!s) return zeigeAnmeldung();

    let profil = await meinProfil();
    if (nr !== startNr) return;
    if (!profil) {
      kopf.hidden = true;
      return zeige(nameSeite({ onFertig: () => start() }));
    }
    zustand.profil = profil;
    kopf.hidden = false;
    await route();
  } catch (e) {
    console.error(e);
    kopf.hidden = true;
    zeige(fehler(meldung(e), start));
  }
}

function zeigeAnmeldung() {
  zustand.profil = null;
  kopf.hidden = true;
  const h_ = hinweis;
  hinweis = null;
  zeige(anmeldeSeite({ hinweis: h_ }));
  document.title = "Filmclub";
}

async function route() {
  if (!zustand.profil) return;
  const pfad = pfadAusHash();
  const nr = ++navNr;
  const treffer = ROUTEN.map((r) => ({ r, m: r.re.exec(pfad) })).find((x) => x.m);
  if (!treffer) {
    location.replace("#/");
    return;
  }
  for (const a of document.querySelectorAll("#nav a")) {
    if (a.dataset.route === treffer.r.nav) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }

  const ctx = {
    profil: zustand.profil,
    aktuell: () => nr === navNr,
    setHinweis: (text) => { hinweis = text ? { text, art: "ok" } : null; },
  };
  zeige(laden());
  document.title = "Filmclub";
  try {
    const knoten = await treffer.r.ansicht(treffer.m.slice(1), ctx);
    if (!ctx.aktuell()) return;
    zeige(knoten);
    window.scrollTo(0, 0);
    hauptbereich.focus({ preventScroll: true });
  } catch (e) {
    if (!ctx.aktuell()) return;
    console.error(e);
    if (e?.art === "login") return start();
    zeige(fehler(meldung(e), route));
  }
}

window.addEventListener("hashchange", () => { if (zustand.profil) route(); });

let eingeloggtAls = null;
supabase.auth.onAuthStateChange((event, s) => {
  // Kein await hier: Innerhalb dieses Rückrufs dürfen keine weiteren Supabase-Aufrufe abgewartet werden.
  if (event === "SIGNED_OUT") {
    eingeloggtAls = null;
    setTimeout(start, 0);
  } else if (event === "SIGNED_IN" && s?.user?.id !== eingeloggtAls) {
    eingeloggtAls = s?.user?.id ?? null;
    setTimeout(start, 0);
  }
});

// Erst warten, bis der Client einen evtl. Anmelde-Hash verarbeitet hat, dann Hash-Reste räumen.
await supabase.auth.getSession();
if (linkFehler) history.replaceState(null, "", location.pathname + location.search);
start();

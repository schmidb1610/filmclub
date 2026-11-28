// Filmclub · alle Zugriffe auf Supabase (Anmeldung, Datenbank) und auf den TMDB-Proxy.
// Die Oberfläche spricht nur mit dieser Datei. Zugriffsrechte setzt die Datenbank durch
// (Row Level Security); dieser Code ist nur der Bote.
// Der Client liegt im Projekt (js/vendor/), nicht auf einem CDN: siehe js/vendor/README.md
import { createClient } from "./vendor/supabase-js.min.js";
import { CONFIG } from "./config.js";

export const supabase = createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
  auth: {
    // „implicit": Das Login steckt im Magic Link selbst und funktioniert auch, wenn das
    // Handy den Link in einem anderen Browser öffnet als dem, in dem er angefordert wurde.
    flowType: "implicit",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export class AppFehler extends Error {
  constructor(art, text) {
    super(text);
    this.art = art; // "limit" | "login" | "dienst" | "db"
  }
}

export function meldung(e) {
  return e instanceof AppFehler ? e.message : "Das hat nicht geklappt. Bitte erneut versuchen.";
}

function pruefe({ data, error }) {
  if (error) {
    if (error.code !== "23505") console.error("Datenbankfehler:", error.code, error.message); // 23505 = „gibt es schon", ein normaler Fall
    const e = new AppFehler("db", "Die Daten konnten nicht geladen oder gespeichert werden.");
    e.code = error.code;
    throw e;
  }
  return data;
}

// ------------------------------------------------------------------ Anmeldung

export async function sitzung() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

async function meineId() {
  const s = await sitzung();
  if (!s) throw new AppFehler("login", "Bitte neu anmelden.");
  return s.user.id;
}

/** Schickt den Magic Link. Antwortet bewusst gleich, egal ob die Adresse eingeladen ist. */
export async function linkSenden(email) {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname },
  });
  if (!error) return "gesendet";
  if (error.status === 429 || error.code === "over_email_send_rate_limit") return "warten";
  if (error.name === "AuthRetryableFetchError" || error.status === 0 || error.status >= 500) return "technisch";
  return "gesendet"; // z. B. nicht eingeladen: nichts verraten
}

export async function abmelden() {
  filmCacheLeeren();
  await supabase.auth.signOut();
}

export async function kontoLoeschen() {
  pruefe(await supabase.rpc("delete_my_account"));
  filmCacheLeeren();
  await supabase.auth.signOut({ scope: "local" });
}

// ------------------------------------------------------------------ Profil

export function pruefeName(roh) {
  const name = String(roh ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 30) throw new AppFehler("db", "Der Name braucht 2 bis 30 Zeichen.");
  return name;
}

export async function meinProfil() {
  const id = await meineId();
  return pruefe(await supabase.from("profiles").select("id, display_name, created_at").eq("id", id).maybeSingle());
}

// Die Datenbank erlaubt jeden Anzeigenamen nur einmal (ohne Groß-/Kleinschreibung, Migration 5).
async function mitNamensPruefung(aktion) {
  try {
    return await aktion();
  } catch (e) {
    if (e?.code === "23505") throw new AppFehler("db", "Dieser Name ist schon vergeben. Bitte wähle einen anderen.");
    throw e;
  }
}

export async function profilAnlegen(name) {
  const id = await meineId();
  const sauber = pruefeName(name);
  await mitNamensPruefung(async () => pruefe(await supabase.from("profiles").insert({ id, display_name: sauber })));
}

export async function nameAendern(name) {
  const id = await meineId();
  const sauber = pruefeName(name);
  const zeilen = await mitNamensPruefung(async () =>
    pruefe(await supabase.from("profiles").update({ display_name: sauber }).eq("id", id).select("id")));
  if (!zeilen.length) throw new AppFehler("db", "Der Name konnte nicht geändert werden.");
}

// ------------------------------------------------------------------ TMDB über den Proxy

const FILM_TTL_MS = 24 * 3600 * 1000;
const cacheSchluessel = (id) => `fc:film:${id}`;

function cacheLesen(id) {
  try {
    const r = JSON.parse(localStorage.getItem(cacheSchluessel(id)));
    if (r && Date.now() - r.t < FILM_TTL_MS && r.v?.id === id) return r.v;
  } catch { /* Speicher gesperrt oder kaputt: einfach neu laden */ }
  return null;
}

function cacheSchreiben(film) {
  try {
    localStorage.setItem(cacheSchluessel(film.id), JSON.stringify({ t: Date.now(), v: film }));
  } catch { /* voll oder gesperrt: egal */ }
}

function filmCacheLeeren() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("fc:")) localStorage.removeItem(k);
  } catch { /* egal */ }
}

async function proxy(body) {
  const { data, error } = await supabase.functions.invoke("tmdb-proxy", { body });
  if (error) {
    const status = error.context?.status;
    if (status === 429) throw new AppFehler("limit", "Zu viele Abrufe. Bitte in einer Minute noch einmal versuchen.");
    if (status === 401) throw new AppFehler("login", "Bitte neu anmelden.");
    if (status === 404) throw new AppFehler("nicht_gefunden", "Nicht gefunden.");
    console.error("tmdb-proxy:", status, error.message);
    throw new AppFehler("dienst", "Die Filmdaten sind gerade nicht erreichbar.");
  }
  return data;
}

const suchCache = new Map();

/** Suche: { page, total_pages, results[] }. Gleiche Suche wird in dieser Sitzung nicht doppelt abgerufen. */
export async function suche(query, page = 1) {
  const schluessel = `${page}|${query.toLowerCase()}`;
  if (suchCache.has(schluessel)) return suchCache.get(schluessel);
  const antwort = await proxy({ action: "search", query, page });
  suchCache.set(schluessel, antwort);
  return antwort;
}

/** Filme zu IDs als Map id → Film. Unbekannte oder fehlgeschlagene IDs fehlen in der Map. */
export async function filme(ids) {
  const karte = new Map();
  const offen = [];
  for (const id of new Set(ids)) {
    const treffer = cacheLesen(id);
    if (treffer) karte.set(id, treffer);
    else offen.push(id);
  }
  const pakete = [];
  for (let i = 0; i < offen.length; i += 20) pakete.push(offen.slice(i, i + 20));
  const antworten = await Promise.all(pakete.map((teil) => proxy({ action: "movies", ids: teil })));
  for (const a of antworten) {
    for (const film of a?.movies ?? []) {
      karte.set(film.id, film);
      cacheSchreiben(film);
    }
  }
  return karte;
}

/**
 * Ein Film mit Besetzung (cast) und Regie (directors) für die Filmseite, oder null, wenn TMDB
 * ihn nicht kennt. Kann der Proxy die Besetzung nicht liefern (z. B. noch die ältere Version
 * ohne diese Anfrage), erscheint der Film ohne Besetzung statt einer Fehlerseite.
 */
export async function filmDetail(id) {
  const schluessel = `fc:detail:${id}`;
  try {
    const r = JSON.parse(localStorage.getItem(schluessel));
    if (r && Date.now() - r.t < FILM_TTL_MS && r.v?.id === id) return r.v;
  } catch { /* neu laden */ }

  try {
    const film = await proxy({ action: "movie", id });
    try { localStorage.setItem(schluessel, JSON.stringify({ t: Date.now(), v: film })); } catch { /* egal */ }
    return film;
  } catch (e) {
    if (e.art === "nicht_gefunden") return null;
    if (e.art !== "dienst") throw e;
    console.warn("Besetzung nicht verfügbar, zeige den Film ohne:", e.message);
    return (await filme([id])).get(id) ?? null;
  }
}

// ------------------------------------------------------------------ Bewertungen

const BEWERTUNG = "id, user_id, tmdb_id, score, comment, has_spoiler, created_at, updated_at, profiles(display_name)";

export async function bewertungenZuFilm(tmdbId) {
  return pruefe(await supabase.from("ratings").select(BEWERTUNG).eq("tmdb_id", tmdbId).order("updated_at", { ascending: false }));
}

export async function feed(limit = 20) {
  return pruefe(await supabase.from("ratings").select(BEWERTUNG).order("updated_at", { ascending: false }).limit(limit));
}

export async function meineBewertungen() {
  const id = await meineId();
  return pruefe(await supabase.from("ratings").select(BEWERTUNG).eq("user_id", id).order("updated_at", { ascending: false }));
}

export function pruefeBewertung({ score, comment }) {
  if (!Number.isInteger(score) || score < 1 || score > 10) throw new AppFehler("db", "Bitte 1 bis 10 Punkte wählen.");
  const text = String(comment ?? "").trim();
  if (text.length > 2000) throw new AppFehler("db", "Der Kommentar ist zu lang (höchstens 2000 Zeichen).");
  return text === "" ? null : text;
}

/**
 * Legt eine Bewertung an oder ändert die eigene. Bewusst kein „Upsert": Der würde auch user_id
 * und tmdb_id neu schreiben, und die darf niemand ändern (Spaltenrechte in der Datenbank).
 */
export async function bewertungSpeichern({ vorhandenId, tmdbId, score, comment, hasSpoiler }) {
  const text = pruefeBewertung({ score, comment });
  const felder = { score, comment: text, has_spoiler: Boolean(hasSpoiler) };

  const aendern = async (filter) => {
    const zeilen = pruefe(await filter(supabase.from("ratings").update(felder)).select("id"));
    if (!zeilen.length) throw new AppFehler("db", "Die Bewertung konnte nicht gespeichert werden.");
  };

  if (vorhandenId) return aendern((q) => q.eq("id", vorhandenId));

  const userId = await meineId();
  const { error } = await supabase.from("ratings").insert({ user_id: userId, tmdb_id: tmdbId, ...felder });
  if (!error) return;
  if (error.code === "23505") return aendern((q) => q.eq("user_id", userId).eq("tmdb_id", tmdbId)); // existiert schon (anderer Tab)
  pruefe({ error });
}

export async function bewertungLoeschen(id) {
  pruefe(await supabase.from("ratings").delete().eq("id", id));
}

// ------------------------------------------------------------------ Merkliste

export async function merkliste() {
  const id = await meineId();
  return pruefe(await supabase.from("watchlist").select("tmdb_id, added_at").eq("user_id", id).order("added_at", { ascending: false }));
}

export async function istGemerkt(tmdbId) {
  const id = await meineId();
  const zeile = pruefe(await supabase.from("watchlist").select("tmdb_id").eq("user_id", id).eq("tmdb_id", tmdbId).maybeSingle());
  return Boolean(zeile);
}

export async function merken(tmdbId) {
  const id = await meineId();
  const { error } = await supabase.from("watchlist").insert({ user_id: id, tmdb_id: tmdbId });
  if (error && error.code !== "23505") pruefe({ error });
}

export async function entmerken(tmdbId) {
  const id = await meineId();
  pruefe(await supabase.from("watchlist").delete().eq("user_id", id).eq("tmdb_id", tmdbId));
}

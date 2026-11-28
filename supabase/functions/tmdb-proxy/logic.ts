// Filmclub · tmdb-proxy · Logik (ohne Anmeldung und ohne Supabase-Anbindung, daher testbar)
//
// Der Browser schickt nur zwei Arten von Anfragen:
//   { "action": "search", "query": "Matrix", "page": 1 }   -> TMDB search/movie
//   { "action": "movies", "ids": [603, 604] }              -> TMDB movie/{id}, je ID ein Abruf
// Mehr gibt es nicht. Der Pfad zu TMDB wird nie aus Browser-Eingaben gebaut, sondern aus
// diesen zwei festen Mustern, und IDs müssen ganze Zahlen sein.

const TMDB_BASE = "https://api.themoviedb.org/3";
const SPRACHE = "de-DE";
const MAX_QUERY_LAENGE = 100;
const MAX_SEITE = 10;
const MAX_IDS = 20;
const MAX_ID_WERT = 2_000_000_000;
const MAX_BODY_ZEICHEN = 2000;
const TMDB_TIMEOUT_MS = 8000;

export type Anfrage =
  | { action: "search"; query: string; page: number }
  | { action: "movies"; ids: number[] };

export type Pruefung =
  | { ok: true; anfrage: Anfrage }
  | { ok: false; fehler: string };

export function pruefeAnfrage(roh: unknown): Pruefung {
  if (typeof roh !== "object" || roh === null || Array.isArray(roh)) {
    return { ok: false, fehler: "Anfrage muss ein JSON-Objekt sein" };
  }
  const o = roh as Record<string, unknown>;

  if (o.action === "search") {
    if (typeof o.query !== "string") return { ok: false, fehler: "query fehlt" };
    const query = o.query.trim();
    if (query.length < 1 || query.length > MAX_QUERY_LAENGE) {
      return { ok: false, fehler: `query muss 1 bis ${MAX_QUERY_LAENGE} Zeichen lang sein` };
    }
    const page = o.page === undefined ? 1 : o.page;
    if (!Number.isInteger(page) || (page as number) < 1 || (page as number) > MAX_SEITE) {
      return { ok: false, fehler: `page muss eine ganze Zahl von 1 bis ${MAX_SEITE} sein` };
    }
    return { ok: true, anfrage: { action: "search", query, page: page as number } };
  }

  if (o.action === "movies") {
    if (!Array.isArray(o.ids) || o.ids.length < 1 || o.ids.length > MAX_IDS) {
      return { ok: false, fehler: `ids muss eine Liste mit 1 bis ${MAX_IDS} Einträgen sein` };
    }
    for (const id of o.ids) {
      if (!Number.isInteger(id) || id < 1 || id > MAX_ID_WERT) {
        return { ok: false, fehler: "ids darf nur ganze positive Zahlen enthalten" };
      }
    }
    return { ok: true, anfrage: { action: "movies", ids: [...new Set(o.ids as number[])] } };
  }

  return { ok: false, fehler: "action muss 'search' oder 'movies' sein" };
}

// --- Felder, die der Browser bekommt (alles andere aus der TMDB-Antwort wird verworfen) ---

export type FilmKurz = {
  id: number;
  title: string;
  original_title: string;
  release_date: string;
  poster_path: string | null;
  overview: string;
};

export type FilmDetail = FilmKurz & {
  runtime: number | null;
  genres: string[];
};

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const zahlOderNull = (v: unknown): number | null => (typeof v === "number" ? v : null);
const pfadOderNull = (v: unknown): string | null => (typeof v === "string" && v.startsWith("/") ? v : null);

export function kurz(f: Record<string, unknown>): FilmKurz {
  return {
    id: f.id as number,
    title: text(f.title),
    original_title: text(f.original_title),
    release_date: text(f.release_date),
    poster_path: pfadOderNull(f.poster_path),
    overview: text(f.overview),
  };
}

export function detail(f: Record<string, unknown>): FilmDetail {
  const genres = Array.isArray(f.genres)
    ? f.genres.map((g) => text((g as Record<string, unknown>)?.name)).filter((n) => n !== "")
    : [];
  return { ...kurz(f), runtime: zahlOderNull(f.runtime), genres };
}

// --- Abruf bei TMDB ---

export type Abruf = typeof fetch;

class TmdbFehler extends Error {
  constructor(public status: number) {
    super(`TMDB antwortete mit ${status}`);
  }
}

async function tmdbGet(
  pfad: string,
  params: Record<string, string>,
  token: string,
  abruf: Abruf,
): Promise<Record<string, unknown>> {
  const url = new URL(TMDB_BASE + pfad);
  url.searchParams.set("language", SPRACHE);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await abruf(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(TMDB_TIMEOUT_MS),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new TmdbFehler(res.status);
  }
  return await res.json();
}

// --- Anfrage bearbeiten ---

export type Abhaengigkeiten = {
  /** Fragt die Datenbank, ob das Mitglied noch Abrufe frei hat (Migration 4). */
  ratenLimit: (kosten: number) => Promise<boolean>;
  /** TMDB API Read Access Token (Supabase Secret). */
  token: string | undefined;
  abruf: Abruf;
};

function antwort(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

export async function bearbeite(req: Request, dep: Abhaengigkeiten): Promise<Response> {
  if (req.method !== "POST") {
    return antwort(405, { error: "nur POST erlaubt" }, { Allow: "POST" });
  }

  const rohtext = await req.text();
  if (rohtext.length > MAX_BODY_ZEICHEN) return antwort(413, { error: "Anfrage zu groß" });

  let roh: unknown;
  try {
    roh = JSON.parse(rohtext);
  } catch {
    return antwort(400, { error: "kein gültiges JSON" });
  }

  const pruefung = pruefeAnfrage(roh);
  if (!pruefung.ok) return antwort(400, { error: pruefung.fehler });
  const a = pruefung.anfrage;

  if (!dep.token) {
    console.error("TMDB_READ_TOKEN ist nicht gesetzt");
    return antwort(500, { error: "Server nicht konfiguriert" });
  }

  // Begrenzung: Jeder TMDB-Abruf zählt. Bei einem Fehler der Prüfung wird abgelehnt,
  // nicht durchgelassen („fail closed").
  const kosten = a.action === "search" ? 1 : a.ids.length;
  let erlaubt: boolean;
  try {
    erlaubt = await dep.ratenLimit(kosten);
  } catch (e) {
    console.error("Ratenlimit-Prüfung fehlgeschlagen:", e instanceof Error ? e.message : e);
    return antwort(503, { error: "Prüfung des Limits nicht möglich" });
  }
  if (!erlaubt) {
    return antwort(429, { error: "Zu viele Abrufe, bitte in einer Minute erneut versuchen" }, { "Retry-After": "60" });
  }

  try {
    if (a.action === "search") {
      const daten = await tmdbGet(
        "/search/movie",
        { query: a.query, page: String(a.page), include_adult: "false" },
        dep.token,
        dep.abruf,
      );
      const treffer = Array.isArray(daten.results) ? daten.results as Record<string, unknown>[] : [];
      return antwort(200, {
        page: zahlOderNull(daten.page) ?? a.page,
        total_pages: zahlOderNull(daten.total_pages) ?? 0,
        results: treffer.map(kurz),
      });
    }

    // action === "movies": alle IDs gleichzeitig holen
    const ergebnisse = await Promise.allSettled(
      a.ids.map((id) => tmdbGet(`/movie/${id}`, {}, dep.token!, dep.abruf)),
    );
    const movies: FilmDetail[] = [];
    const missing: number[] = [];
    const failed: number[] = [];
    ergebnisse.forEach((r, i) => {
      const id = a.ids[i];
      if (r.status === "fulfilled") movies.push(detail(r.value));
      else if (r.reason instanceof TmdbFehler && r.reason.status === 404) missing.push(id);
      else {
        failed.push(id);
        console.error(`movie/${id}:`, r.reason instanceof Error ? r.reason.message : "Fehler");
      }
    });
    if (movies.length === 0 && failed.length > 0) {
      return antwort(502, { error: "TMDB nicht erreichbar" });
    }
    return antwort(200, { movies, missing, failed });
  } catch (e) {
    console.error("TMDB-Abruf fehlgeschlagen:", e instanceof Error ? e.message : e);
    return antwort(502, { error: "TMDB nicht erreichbar" });
  }
}

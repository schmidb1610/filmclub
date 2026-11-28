// Filmclub · Tests für die Edge Function tmdb-proxy (laufen lokal ohne Docker, ohne Internet zu TMDB)
//
// Aufruf (Deno 2):
//   deno test --allow-net --allow-env supabase/tests/tmdb_proxy_test.ts
//
// Teil 1 prüft die Logik mit einem nachgebauten TMDB.
// Teil 2 startet die echte Funktion (index.ts) mit selbst erzeugten Schlüsseln und einem
// Attrappen-Server für die Datenbankabfrage und prüft, dass ohne gültiges Login nichts durchkommt.

import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1";
import { bearbeite, pruefeAnfrage } from "../functions/tmdb-proxy/logic.ts";

const TOKEN = "TESTTOKEN-nur-fuer-den-test";

// ---------------------------------------------------------------- Hilfen für Teil 1

type Aufruf = { url: URL; auth: string | null };

function tmdbAttrappe(antworten: Record<string, { status?: number; body?: unknown }>) {
  const aufrufe: Aufruf[] = [];
  const abruf = ((eingabe: URL | string | Request, init?: RequestInit) => {
    const url = new URL(eingabe instanceof Request ? eingabe.url : String(eingabe));
    aufrufe.push({ url, auth: new Headers(init?.headers).get("authorization") });
    const a = antworten[url.pathname];
    if (!a) return Promise.resolve(new Response("{}", { status: 404 }));
    return Promise.resolve(new Response(JSON.stringify(a.body ?? {}), { status: a.status ?? 200 }));
  }) as typeof fetch;
  return { abruf, aufrufe };
}

function post(body: unknown): Request {
  return new Request("http://localhost/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const matrix = {
  id: 603, title: "Matrix", original_title: "The Matrix", release_date: "1999-03-31",
  poster_path: "/p.jpg", overview: "Ein Hacker …", runtime: 136,
  genres: [{ id: 28, name: "Action" }, { id: 878, name: "Science Fiction" }],
  vote_average: 8.2, budget: 63000000, adult: false, homepage: "https://x", belongs_to_collection: {},
};

// ---------------------------------------------------------------- Teil 1: Eingabeprüfung

Deno.test("Eingabe: gültige Anfragen", () => {
  assertEquals(pruefeAnfrage({ action: "search", query: "  Matrix " }), {
    ok: true, anfrage: { action: "search", query: "Matrix", page: 1 },
  });
  assertEquals(pruefeAnfrage({ action: "movies", ids: [603, 604, 603] }), {
    ok: true, anfrage: { action: "movies", ids: [603, 604] },
  });
});

Deno.test("Eingabe: ungültige Anfragen werden abgewiesen", () => {
  const schlecht: unknown[] = [
    null, [], "x", {}, { action: "discover" }, { action: "search" }, { action: "search", query: "" },
    { action: "search", query: "   " }, { action: "search", query: "a".repeat(101) },
    { action: "search", query: "x", page: 0 }, { action: "search", query: "x", page: 11 },
    { action: "search", query: "x", page: 1.5 }, { action: "search", query: "x", page: "2" },
    { action: "movies" }, { action: "movies", ids: [] }, { action: "movies", ids: "603" },
    { action: "movies", ids: Array.from({ length: 21 }, (_, i) => i + 1) },
    { action: "movies", ids: [0] }, { action: "movies", ids: [-5] }, { action: "movies", ids: [1.5] },
    { action: "movies", ids: ["603"] }, { action: "movies", ids: ["603/credits"] },
    { action: "movies", ids: ["../account"] }, { action: "movies", ids: [3_000_000_000] },
    { action: "movies", ids: [null] },
    { action: "movie" }, { action: "movie", id: 0 }, { action: "movie", id: -1 }, { action: "movie", id: 1.5 },
    { action: "movie", id: "603" }, { action: "movie", id: "603/credits" }, { action: "movie", id: [603] },
    { action: "movie", id: 3_000_000_000 },
  ];
  for (const s of schlecht) assertFalse(pruefeAnfrage(s).ok, `sollte abgewiesen werden: ${JSON.stringify(s)}`);
});

// ---------------------------------------------------------------- Teil 1: Ablauf

Deno.test("Suche: feste Adresse, Sprache de-DE, nur erlaubte Felder, Token geht nur an TMDB", async () => {
  const { abruf, aufrufe } = tmdbAttrappe({
    "/3/search/movie": {
      body: {
        page: 1, total_pages: 3, total_results: 50,
        results: [{ ...matrix, genre_ids: [28], popularity: 99 }],
      },
    },
  });
  const res = await bearbeite(post({ action: "search", query: "Matrix", page: 2 }), {
    ratenLimit: () => Promise.resolve(true), token: TOKEN, abruf,
  });
  assertEquals(res.status, 200);
  const text = await res.text();
  assertFalse(text.includes(TOKEN), "Token darf nie in der Antwort stehen");
  const body = JSON.parse(text);
  assertEquals(Object.keys(body).sort(), ["page", "results", "total_pages"]);
  assertEquals(Object.keys(body.results[0]).sort(),
    ["id", "original_title", "overview", "poster_path", "release_date", "title"]);

  assertEquals(aufrufe.length, 1);
  const u = aufrufe[0].url;
  assertEquals(u.origin + u.pathname, "https://api.themoviedb.org/3/search/movie");
  assertEquals(u.searchParams.get("language"), "de-DE");
  assertEquals(u.searchParams.get("query"), "Matrix");
  assertEquals(u.searchParams.get("page"), "2");
  assertEquals(u.searchParams.get("include_adult"), "false");
  assertEquals(aufrufe[0].auth, `Bearer ${TOKEN}`);
});

Deno.test("Suche: Zeichen wie & # / im Suchbegriff können keine Parameter oder Pfade einschleusen", async () => {
  const { abruf, aufrufe } = tmdbAttrappe({ "/3/search/movie": { body: { results: [] } } });
  const res = await bearbeite(post({ action: "search", query: "a&language=en-US#/../account" }), {
    ratenLimit: () => Promise.resolve(true), token: TOKEN, abruf,
  });
  assertEquals(res.status, 200);
  const u = aufrufe[0].url;
  assertEquals(u.pathname, "/3/search/movie");
  assertEquals(u.searchParams.get("language"), "de-DE");
  assertEquals(u.searchParams.get("query"), "a&language=en-US#/../account");
});

Deno.test("Filmliste: Felder, Genres als Namen, 404 und Fehler getrennt, alle IDs mit festem Pfad", async () => {
  const { abruf, aufrufe } = tmdbAttrappe({
    "/3/movie/603": { body: matrix },
    "/3/movie/999": { status: 404 },
    "/3/movie/500": { status: 500 },
  });
  const res = await bearbeite(post({ action: "movies", ids: [603, 999, 500] }), {
    ratenLimit: () => Promise.resolve(true), token: TOKEN, abruf,
  });
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.missing, [999]);
  assertEquals(body.failed, [500]);
  assertEquals(body.movies.length, 1);
  assertEquals(body.movies[0], {
    id: 603, title: "Matrix", original_title: "The Matrix", release_date: "1999-03-31",
    poster_path: "/p.jpg", overview: "Ein Hacker …", runtime: 136, genres: ["Action", "Science Fiction"],
  });
  assertEquals(aufrufe.map((a) => a.url.pathname).sort(), ["/3/movie/500", "/3/movie/603", "/3/movie/999"]);
  assert(aufrufe.every((a) => a.url.searchParams.get("language") === "de-DE"));
});

Deno.test("Einzelfilm mit Besetzung: feste Adresse, nur 12 Darsteller nach Rang, nur erlaubte Felder, Regie ohne Doppelte", async () => {
  const cast = Array.from({ length: 15 }, (_, i) => ({
    id: 1000 + i, name: `Darsteller ${i}`, character: `Rolle ${i}`, order: 14 - i, // absichtlich verkehrt herum
    profile_path: i === 0 ? "http://boese.example/x.jpg" : `/p${i}.jpg`, popularity: 5, gender: 2, credit_id: "abc",
  }));
  const crew = [
    { id: 1, name: "Lana Wachowski", job: "Director", department: "Directing" },
    { id: 2, name: "Lilly Wachowski", job: "Director" },
    { id: 1, name: "Lana Wachowski", job: "Director" }, // doppelt
    { id: 3, name: "Kamerafrau", job: "Director of Photography" },
    { id: 4, name: "Produzent", job: "Producer" },
  ];
  const { abruf, aufrufe } = tmdbAttrappe({ "/3/movie/603": { body: { ...matrix, credits: { cast, crew } } } });
  const kosten: number[] = [];
  const res = await bearbeite(post({ action: "movie", id: 603 }), {
    ratenLimit: (k) => { kosten.push(k); return Promise.resolve(true); }, token: TOKEN, abruf,
  });
  assertEquals(res.status, 200);
  const text = await res.text();
  assertFalse(text.includes(TOKEN));
  const body = JSON.parse(text);
  assertEquals(Object.keys(body).sort(),
    ["cast", "directors", "genres", "id", "original_title", "overview", "poster_path", "release_date", "runtime", "title"]);
  assertEquals(body.cast.length, 12);
  assertEquals(body.cast[0].name, "Darsteller 14", "nach Rang sortiert (order 0 zuerst)");
  assertEquals(Object.keys(body.cast[0]).sort(), ["character", "id", "name", "profile_path"]);
  assertEquals(body.cast.find((c: { id: number }) => c.id === 1000), undefined, "Rang 14 fällt weg (nur 12)");
  assertEquals(body.directors, ["Lana Wachowski", "Lilly Wachowski"]);
  assertEquals(kosten, [1]);
  assertEquals(aufrufe.length, 1);
  assertEquals(aufrufe[0].url.pathname, "/3/movie/603");
  assertEquals(aufrufe[0].url.searchParams.get("append_to_response"), "credits");
  assertEquals(aufrufe[0].url.searchParams.get("language"), "de-DE");
});

Deno.test("Einzelfilm: fremde Bildadresse wird verworfen, fehlende Besetzung ergibt leere Listen, 404 wird weitergereicht", async () => {
  const { abruf } = tmdbAttrappe({
    "/3/movie/1": { body: { id: 1, title: "A", credits: { cast: [{ id: 5, name: "X", order: 0, profile_path: "https://boese.example/a.jpg" }] } } },
    "/3/movie/2": { body: { id: 2, title: "B" } },
  });
  const dep = { ratenLimit: () => Promise.resolve(true), token: TOKEN, abruf };
  const a = await (await bearbeite(post({ action: "movie", id: 1 }), dep)).json();
  assertEquals(a.cast[0].profile_path, null);
  assertEquals(a.cast[0].character, "");
  const b = await (await bearbeite(post({ action: "movie", id: 2 }), dep)).json();
  assertEquals(b.cast, []);
  assertEquals(b.directors, []);
  const res = await bearbeite(post({ action: "movie", id: 999 }), dep);
  assertEquals(res.status, 404);
  assertEquals(await res.json(), { error: "Film nicht gefunden" });
});

Deno.test("Filmliste: fallen alle Abrufe aus, kommt 502 ohne Einzelheiten", async () => {
  const { abruf } = tmdbAttrappe({ "/3/movie/1": { status: 500 }, "/3/movie/2": { status: 401 } });
  const res = await bearbeite(post({ action: "movies", ids: [1, 2] }), {
    ratenLimit: () => Promise.resolve(true), token: TOKEN, abruf,
  });
  assertEquals(res.status, 502);
  assertEquals(await res.json(), { error: "TMDB nicht erreichbar" });
});

Deno.test("Begrenzung: Kosten = Zahl der IDs; abgelehnt -> 429 und kein TMDB-Abruf", async () => {
  const { abruf, aufrufe } = tmdbAttrappe({});
  const kosten: number[] = [];
  const res = await bearbeite(post({ action: "movies", ids: [1, 2, 3, 4, 5] }), {
    ratenLimit: (k) => { kosten.push(k); return Promise.resolve(false); }, token: TOKEN, abruf,
  });
  assertEquals(res.status, 429);
  assertEquals(res.headers.get("retry-after"), "60");
  assertEquals(kosten, [5]);
  assertEquals(aufrufe.length, 0);
  const suche = await bearbeite(post({ action: "search", query: "x" }), {
    ratenLimit: (k) => { kosten.push(k); return Promise.resolve(true); }, token: TOKEN,
    abruf: tmdbAttrappe({ "/3/search/movie": { body: { results: [] } } }).abruf,
  });
  assertEquals(suche.status, 200);
  assertEquals(kosten, [5, 1]);
});

Deno.test("Begrenzung: Fehler bei der Prüfung -> abgelehnt (fail closed), kein TMDB-Abruf", async () => {
  const { abruf, aufrufe } = tmdbAttrappe({});
  const res = await bearbeite(post({ action: "search", query: "x" }), {
    ratenLimit: () => Promise.reject(new Error("Datenbank weg")), token: TOKEN, abruf,
  });
  assertEquals(res.status, 503);
  assertEquals(aufrufe.length, 0);
});

Deno.test("Ungültige Anfragen kosten nichts und erreichen TMDB nicht", async () => {
  const { abruf, aufrufe } = tmdbAttrappe({});
  let geprueft = 0;
  const dep = { ratenLimit: () => { geprueft++; return Promise.resolve(true); }, token: TOKEN, abruf };
  assertEquals((await bearbeite(post("kein json"), dep)).status, 400);
  assertEquals((await bearbeite(post({ action: "movies", ids: ["603/credits"] }), dep)).status, 400);
  assertEquals((await bearbeite(post("x".repeat(2001)), dep)).status, 413);
  assertEquals((await bearbeite(new Request("http://localhost/", { method: "GET" }), dep)).status, 405);
  assertEquals(geprueft, 0);
  assertEquals(aufrufe.length, 0);
});

Deno.test("Fehlender Token: 500 ohne Hinweise, kein Abruf", async () => {
  const { abruf, aufrufe } = tmdbAttrappe({});
  const res = await bearbeite(post({ action: "search", query: "x" }), {
    ratenLimit: () => Promise.resolve(true), token: undefined, abruf,
  });
  assertEquals(res.status, 500);
  assertEquals(aufrufe.length, 0);
});

// ---------------------------------------------------------------- Teil 2: echte Funktion mit Login-Prüfung

function b64url(daten: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof daten === "string" ? new TextEncoder().encode(daten) : new Uint8Array(daten);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function schluesselPaar() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
  return { privat: kp.privateKey, jwks: { keys: [{ ...jwk, kid: "testkey", alg: "ES256", use: "sig" }] } };
}

async function jwt(privat: CryptoKey, sub: string, ueberschreibe: Record<string, unknown> = {}) {
  const kopf = b64url(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "testkey" }));
  const jetzt = Math.floor(Date.now() / 1000);
  const nutzlast = b64url(JSON.stringify({
    sub, role: "authenticated", aud: "authenticated", iat: jetzt, exp: jetzt + 3600, ...ueberschreibe,
  }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privat, new TextEncoder().encode(`${kopf}.${nutzlast}`));
  return `${kopf}.${nutzlast}.${b64url(sig)}`;
}

Deno.test("Echte Funktion: Login-Prüfung, Weitergabe des Tokens an die Datenbank, CORS", async () => {
  const { privat, jwks } = await schluesselPaar();
  const fremd = await schluesselPaar(); // anderer Schlüssel = gefälschtes Token

  // Attrappe für die Datenbank (REST-Schnittstelle von Supabase)
  let erlaubt = true;
  const dbAufrufe: { pfad: string; auth: string | null; body: string }[] = [];
  const db = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
    dbAufrufe.push({ pfad: new URL(req.url).pathname, auth: req.headers.get("authorization"), body: await req.text() });
    return new Response(JSON.stringify(erlaubt), { headers: { "content-type": "application/json" } });
  });
  const dbUrl = `http://127.0.0.1:${(db.addr as Deno.NetAddr).port}`;

  Deno.env.set("SUPABASE_URL", dbUrl);
  Deno.env.set("SUPABASE_JWKS", JSON.stringify(jwks));
  Deno.env.set("SUPABASE_PUBLISHABLE_KEYS", JSON.stringify({ default: "sb_publishable_test" }));
  Deno.env.set("SUPABASE_SECRET_KEYS", JSON.stringify({ default: "sb_secret_test" }));
  Deno.env.set("TMDB_READ_TOKEN", TOKEN);

  // TMDB-Abrufe abfangen, alles andere (Datenbank-Attrappe) normal durchlassen
  const echterAbruf = globalThis.fetch;
  const tmdbAufrufe: Aufruf[] = [];
  globalThis.fetch = ((eingabe: URL | string | Request, init?: RequestInit) => {
    const url = new URL(eingabe instanceof Request ? eingabe.url : String(eingabe));
    if (url.hostname === "api.themoviedb.org") {
      tmdbAufrufe.push({ url, auth: new Headers(init?.headers).get("authorization") });
      return Promise.resolve(new Response(JSON.stringify({ page: 1, total_pages: 1, results: [matrix] })));
    }
    return echterAbruf(eingabe as Request, init);
  }) as typeof fetch;

  try {
    const { default: funktion } = await import("../functions/tmdb-proxy/index.ts");
    const anfrage = (kopfzeilen: Record<string, string>, body: unknown = { action: "search", query: "Matrix" }) =>
      funktion.fetch(new Request("http://localhost/functions/v1/tmdb-proxy", {
        method: "POST", headers: { "content-type": "application/json", ...kopfzeilen }, body: JSON.stringify(body),
      }));
    const nutzerId = "11111111-1111-1111-1111-111111111111";
    const gut = await jwt(privat, nutzerId);

    // 1. ohne jede Anmeldung
    let res = await anfrage({});
    assertEquals(res.status, 401);
    await res.body?.cancel();

    // 2. nur der öffentliche Schlüssel, kein Login
    res = await anfrage({ apikey: "sb_publishable_test" });
    assertEquals(res.status, 401);
    await res.body?.cancel();

    // 3. Müll als Token, 4. Token mit fremder Signatur, 5. abgelaufenes Token
    for (const schlecht of [
      "Bearer abc.def.ghi",
      `Bearer ${await jwt(fremd.privat, nutzerId)}`,
      `Bearer ${await jwt(privat, nutzerId, { exp: Math.floor(Date.now() / 1000) - 60 })}`,
    ]) {
      res = await anfrage({ authorization: schlecht, apikey: "sb_publishable_test" });
      assertEquals(res.status, 401, `sollte abgewiesen werden: ${schlecht.slice(0, 30)}…`);
      await res.body?.cancel();
    }
    assertEquals(tmdbAufrufe.length, 0, "ohne Login darf nichts bei TMDB ankommen");
    assertEquals(dbAufrufe.length, 0, "ohne Login darf die Datenbank nicht gefragt werden");

    // 6. gültiges Login
    res = await anfrage({ authorization: `Bearer ${gut}`, apikey: "sb_publishable_test" });
    assertEquals(res.status, 200);
    const text = await res.text();
    assertFalse(text.includes(TOKEN));
    assertEquals(JSON.parse(text).results[0].title, "Matrix");
    assertEquals(tmdbAufrufe.length, 1);
    assertEquals(tmdbAufrufe[0].auth, `Bearer ${TOKEN}`);
    assertEquals(dbAufrufe.length, 1);
    assertEquals(dbAufrufe[0].pfad, "/rest/v1/rpc/tmdb_rate_limit");
    assertEquals(dbAufrufe[0].auth, `Bearer ${gut}`, "Limit-Abfrage muss mit dem Token des Mitglieds laufen");
    assertEquals(JSON.parse(dbAufrufe[0].body), { cost: 1 });

    // 7. Limit erreicht -> 429, TMDB nicht erneut gefragt
    erlaubt = false;
    res = await anfrage({ authorization: `Bearer ${gut}`, apikey: "sb_publishable_test" });
    assertEquals(res.status, 429);
    await res.body?.cancel();
    assertEquals(tmdbAufrufe.length, 1);

    // 8. CORS-Vorabfrage des Browsers wird ohne Login beantwortet, ohne die Funktion auszuführen
    res = await funktion.fetch(new Request("http://localhost/functions/v1/tmdb-proxy", {
      method: "OPTIONS",
      headers: {
        origin: "https://schmidb1610.github.io",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization, apikey, content-type, x-client-info",
      },
    }));
    assert(res.status === 200 || res.status === 204, `Vorabfrage: Status ${res.status}`);
    const erlaubteKoepfe = (res.headers.get("access-control-allow-headers") ?? "").toLowerCase();
    for (const k of ["authorization", "apikey", "content-type", "x-client-info"]) {
      assert(erlaubteKoepfe.includes(k), `CORS erlaubt ${k} nicht: ${erlaubteKoepfe}`);
    }
    assert(res.headers.get("access-control-allow-origin"));
    await res.body?.cancel();
    assertEquals(tmdbAufrufe.length, 1);
  } finally {
    globalThis.fetch = echterAbruf;
    await db.shutdown();
  }
});

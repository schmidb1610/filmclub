// Filmclub · Browser-Test der Oberfläche mit nachgebautem Backend
//
// Startet die App in Chrome (headless), mit dem echten Supabase-Client vom CDN, aber ohne echtes
// Supabase und ohne TMDB: Anmeldung, Datenbank und Proxy sind hier nachgebaut. Geprüft werden
// Abläufe, Darstellung, Konsolenfehler und Sicherheitsregeln der Seite (CSP, Schadcode im Kommentar).
// NICHT geprüft: echte Zugriffsregeln der Datenbank (dafür supabase/tests) und der echte Proxy.
//
// Aufruf:  cd tests/ui && npm install && npm test
// Chrome:  Standardpfad macOS; sonst CHROME_PATH setzen. Bilder landen in tests/ui/.shots/.
import { chromium } from "playwright-core";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const SHOTS = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".shots");
fs.mkdirSync(SHOTS, { recursive: true });
const SB = "https://esietufaxvkscgidaqvy.supabase.co";
const ME = { id: "00000000-0000-0000-0000-0000000000a0", email: "ben@example.invalid" };
const ANNA = "00000000-0000-0000-0000-0000000000a1";
const TOM = "00000000-0000-0000-0000-0000000000a2";

// ------------------------------------------------------------ statischer Server
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p === "/") p = "/index.html";
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("nicht da"); }
  res.writeHead(200, { "content-type": MIME[path.extname(f)] ?? "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/`;

// ------------------------------------------------------------ nachgebautes Backend
const FILME = {
  603: { id: 603, title: "Matrix", original_title: "The Matrix", release_date: "1999-03-31", runtime: 136, genres: ["Action", "Science Fiction"], poster_path: "/matrix.jpg", overview: "Ein Hacker entdeckt, dass die Welt eine Simulation ist." },
  604: { id: 604, title: "Matrix Reloaded", original_title: "The Matrix Reloaded", release_date: "2003-05-15", runtime: 138, genres: ["Action"], poster_path: "/reloaded.jpg", overview: "" },
  27205: { id: 27205, title: "Inception", original_title: "Inception", release_date: "2010-07-15", runtime: 148, genres: ["Thriller"], poster_path: null, overview: "Träume im Traum." },
};
const NAMEN = ["Keanu Reeves", "Laurence Fishburne", "Carrie-Anne Moss", "Hugo Weaving", "Joe Pantoliano", "Marcus Chong", "Julian Arahanga", "Matt Doran", "Belinda McClory", "Anthony Ray Parker", "Paul Goddard", "Robert Taylor"];
const BESETZUNG = {
  603: {
    cast: NAMEN.map((name, i) => ({ id: 100 + i, name, character: ["Neo", "Morpheus", "Trinity", "Agent Smith"][i] ?? `Rolle ${i}`, profile_path: i === 1 ? null : `/person${i}.jpg` })),
    directors: ["Lana Wachowski", "Lilly Wachowski"],
  },
};
const normName = (n) => String(n).trim().replace(/\s+/g, " ").toLowerCase();
const kurz = ({ id, title, original_title, release_date, poster_path, overview }) => ({ id, title, original_title, release_date, poster_path, overview });

function neueDb({ profil }) {
  const t = (min) => new Date(Date.now() - min * 60000).toISOString();
  return {
    profiles: [
      ...(profil ? [{ id: ME.id, display_name: "Ben", created_at: t(9999) }] : []),
      { id: ANNA, display_name: "Anna", created_at: t(9999) },
      { id: TOM, display_name: "Tom", created_at: t(9999) },
    ],
    ratings: [
      { id: "r1", user_id: ANNA, tmdb_id: 603, score: 9, comment: "Ganz stark!", has_spoiler: false, created_at: t(300), updated_at: t(30) },
      { id: "r2", user_id: TOM, tmdb_id: 603, score: 6, comment: "Das Ende mit dem Löffel ist ein Spoiler.", has_spoiler: true, created_at: t(2000), updated_at: t(200) },
      { id: "r3", user_id: TOM, tmdb_id: 27205, score: 8, comment: "Wow. Und dann noch dieser Soundtrack, der mir seit Tagen nicht aus dem Kopf geht und deshalb einen sehr langen Kommentar rechtfertigt.", has_spoiler: false, created_at: t(4000), updated_at: t(3000) },
    ],
    watchlist: [{ user_id: ME.id, tmdb_id: 604, added_at: t(10) }],
  };
}

async function neuerKontext(browser, { eingeloggt = true, profil = true, viewport = { width: 390, height: 844 }, proxyStatus = 200 } = {}) {
  const ctx = await browser.newContext({ viewport, locale: "de-DE" });
  const log = { fehler: [], otp: [], proxy: [], rpc: [], db: neueDb({ profil }), seiten: [] };
  if (eingeloggt) {
    await ctx.addInitScript((s) => {
      localStorage.setItem("sb-esietufaxvkscgidaqvy-auth-token", JSON.stringify(s));
    }, {
      access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 36000,
      expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: ME.id, email: ME.email, aud: "authenticated", role: "authenticated" },
    });
  }
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
  const json = (route, status, body, extra = {}) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json", ...extra }, body: JSON.stringify(body) });

  await ctx.route("https://image.tmdb.org/**", (route) => route.fulfill({
    status: 200, headers: { ...cors, "content-type": "image/svg+xml" },
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1f3b73"/><stop offset="1" stop-color="#7a1f5c"/></linearGradient></defs><rect width="342" height="513" fill="url(#g)"/></svg>`,
  }));

  await ctx.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const m = req.method();
    if (m === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const p = url.pathname;

    if (p === "/auth/v1/otp") {
      log.otp.push({ body: JSON.parse(req.postData() ?? "{}"), query: url.search });
      if (log.otpStatus === 429) return json(route, 429, { code: "over_email_send_rate_limit", message: "rate" });
      if (log.otpStatus === 500) return json(route, 500, { message: "smtp" });
      if (log.otpStatus === 422) return json(route, 422, { code: "otp_disabled", message: "Signups not allowed for otp" });
      return json(route, 200, {});
    }
    if (p === "/auth/v1/logout") { return route.fulfill({ status: 204, headers: cors }); }
    if (p === "/auth/v1/user") return json(route, 200, { id: ME.id, email: ME.email });

    if (p === "/functions/v1/tmdb-proxy") {
      const body = JSON.parse(req.postData() ?? "{}");
      log.proxy.push({ body, auth: req.headers()["authorization"], apikey: req.headers()["apikey"] });
      if (proxyStatus !== 200) return json(route, proxyStatus, { error: "x" });
      if (body.action === "search") {
        const q = body.query.toLowerCase();
        const alle = Object.values(FILME).filter((f) => f.title.toLowerCase().includes(q) || f.original_title.toLowerCase().includes(q));
        return json(route, 200, { page: body.page, total_pages: body.page === 1 && q === "matrix" ? 2 : 1, results: alle.map(kurz) });
      }
      if (body.action === "movie") {
        if (log.movieStatus) return json(route, log.movieStatus, { error: "x" });
        const f = FILME[body.id];
        if (!f) return json(route, 404, { error: "Film nicht gefunden" });
        return json(route, 200, { ...f, ...(BESETZUNG[body.id] ?? { cast: [], directors: [] }) });
      }
      const movies = body.ids.filter((i) => FILME[i]).map((i) => FILME[i]);
      return json(route, 200, { movies, missing: body.ids.filter((i) => !FILME[i]), failed: [] });
    }

    if (p === "/rest/v1/rpc/delete_my_account") {
      log.rpc.push("delete_my_account");
      log.db.profiles = log.db.profiles.filter((x) => x.id !== ME.id);
      log.db.ratings = log.db.ratings.filter((x) => x.user_id !== ME.id);
      log.db.watchlist = log.db.watchlist.filter((x) => x.user_id !== ME.id);
      return route.fulfill({ status: 204, headers: cors });
    }

    const tab = p.match(/^\/rest\/v1\/(\w+)$/)?.[1];
    if (tab && log.db[tab]) {
      const rows = log.db[tab];
      const filter = [...url.searchParams.entries()].filter(([k]) => !["select", "order", "limit", "on_conflict", "columns"].includes(k)).map(([k, v]) => [k, v.replace(/^eq\./, "")]);
      const trifft = (r) => filter.every(([k, v]) => String(r[k]) === v);
      const wants = (req.headers()["prefer"] ?? "").includes("return=representation");

      if (m === "GET") {
        let out = rows.filter(trifft).map((r) => ({ ...r }));
        const order = url.searchParams.get("order");
        if (order) { const [col, dir] = order.split("."); out.sort((a, b) => (a[col] < b[col] ? 1 : -1) * (dir === "desc" ? 1 : -1)); }
        const lim = url.searchParams.get("limit"); if (lim) out = out.slice(0, Number(lim));
        if ((url.searchParams.get("select") ?? "").includes("profiles(")) {
          out = out.map((r) => ({ ...r, profiles: { display_name: log.db.profiles.find((x) => x.id === r.user_id)?.display_name ?? null } }));
        }
        return json(route, 200, out);
      }
      if (m === "POST") {
        const row = JSON.parse(req.postData());
        if (tab === "profiles" && rows.some((r) => normName(r.display_name) === normName(row.display_name))) return json(route, 409, { code: "23505", message: "duplicate key value violates unique constraint \"profiles_display_name_eindeutig\"" });
        const eindeutig = tab === "ratings" ? ["user_id", "tmdb_id"] : tab === "watchlist" ? ["user_id", "tmdb_id"] : ["id"];
        if (rows.some((r) => eindeutig.every((k) => r[k] === row[k]))) return json(route, 409, { code: "23505", message: "duplicate key" });
        const neu = { id: tab === "ratings" ? `r${rows.length + 10}` : row.id, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), added_at: new Date().toISOString(), ...row };
        rows.push(neu);
        return wants ? json(route, 201, [neu]) : route.fulfill({ status: 201, headers: cors });
      }
      if (m === "PATCH") {
        const body = JSON.parse(req.postData());
        const hit = rows.filter(trifft);
        if (tab === "profiles" && body.display_name && rows.some((r) => !hit.includes(r) && normName(r.display_name) === normName(body.display_name))) return json(route, 409, { code: "23505", message: "duplicate" });
        hit.forEach((r) => Object.assign(r, body, { updated_at: new Date().toISOString() }));
        return wants ? json(route, 200, hit.map((r) => ({ id: r.id }))) : route.fulfill({ status: 204, headers: cors });
      }
      if (m === "DELETE") {
        log.db[tab] = rows.filter((r) => !trifft(r));
        return route.fulfill({ status: 204, headers: cors });
      }
    }
    return json(route, 404, { message: `Mock kennt ${m} ${p} nicht` });
  });

  const seite = await ctx.newPage();
  seite.on("console", (msg) => {
    if (["error", "warning"].includes(msg.type())) log.fehler.push(`[${msg.type()}] ${msg.text()}`);
  });
  seite.on("pageerror", (e) => log.fehler.push(`[pageerror] ${e.message}`));
  seite.on("requestfailed", (r) => log.fehler.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
  return { ctx, seite, log };
}

// ------------------------------------------------------------ Testlauf
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const ergebnisse = [];
async function fall(name, fn) {
  try { await fn(); ergebnisse.push(["OK", name]); } catch (e) { ergebnisse.push(["FEHLER", name, String(e.message ?? e).split("\n").slice(0, 6).join(" | ")]); }
}
const ohneFehler = (log) => assert.deepEqual(log.fehler.filter((f) => !/favicon/.test(f)), [], "Konsolenfehler/Verstöße");

await fall("Anmeldung: Seite, Link senden, neutrale Antwort, Sperre", async () => {
  const { ctx, seite, log } = await neuerKontext(browser, { eingeloggt: false });
  await seite.goto(BASE);
  await seite.getByRole("heading", { name: "Filmclub" }).waitFor();
  assert.equal(await seite.locator("#topbar").isHidden(), true, "Menü bei Abmeldung versteckt");
  await seite.screenshot({ path: `${SHOTS}/01-anmeldung-mobil.png` });
  await seite.getByLabel("E-Mail-Adresse").fill("freund@example.invalid");
  await seite.getByRole("button", { name: "Anmelde-Link senden" }).click();
  await seite.getByText("Wenn diese Adresse eingeladen ist").waitFor();
  assert.equal(log.otp.length, 1);
  assert.equal(log.otp[0].body.create_user, false, "shouldCreateUser=false");
  assert.equal(log.otp[0].body.email, "freund@example.invalid");
  assert.match(decodeURIComponent(log.otp[0].query), /redirect_to=http:\/\/localhost:\d+\/$/);
  assert.equal(await seite.getByRole("button", { name: /Neuen Link senden/ }).isDisabled(), true, "60-s-Sperre");
  ohneFehler(log);
  await ctx.close();
});

await fall("Anmeldung: unbekannte Adresse (422) zeigt dieselbe Antwort, 429 und 500 eigene", async () => {
  for (const [status, erwartet] of [[422, "Wenn diese Adresse eingeladen ist"], [429, "warte eine Minute"], [500, "Versand klappt gerade nicht"]]) {
    const { ctx, seite, log } = await neuerKontext(browser, { eingeloggt: false });
    log.otpStatus = status;
    await seite.goto(BASE);
    await seite.getByLabel("E-Mail-Adresse").fill("x@example.invalid");
    await seite.getByRole("button", { name: "Anmelde-Link senden" }).click();
    await seite.getByText(erwartet, { exact: false }).waitFor();
    await ctx.close();
  }
});

await fall("Anmeldung: abgelaufener Link (#error) zeigt Hinweis und räumt die Adresse auf", async () => {
  const { ctx, seite, log } = await neuerKontext(browser, { eingeloggt: false });
  await seite.goto(BASE + "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
  await seite.getByText("Der Link ist abgelaufen").waitFor();
  assert.equal(new URL(seite.url()).hash, "", "Hash aufgeräumt");
  await seite.screenshot({ path: `${SHOTS}/02-link-abgelaufen-mobil.png` });
  ohneFehler(log);
  await ctx.close();
});

await fall("Erste Anmeldung: Anzeigename wählen legt Profil an", async () => {
  const { ctx, seite, log } = await neuerKontext(browser, { profil: false });
  await seite.goto(BASE);
  await seite.getByRole("heading", { name: "Willkommen!" }).waitFor();
  await seite.screenshot({ path: `${SHOTS}/03-name-mobil.png` });
  await seite.getByLabel("Anzeigename").fill("B");
  await seite.getByRole("button", { name: "Weiter" }).click();
  assert.equal(log.db.profiles.some((p) => p.id === ME.id), false, "1 Zeichen wird nicht gesendet");
  await seite.getByLabel("Anzeigename").fill("  Ben   Schmidt ");
  await seite.getByRole("button", { name: "Weiter" }).click();
  await seite.getByRole("heading", { name: "Hallo, Ben Schmidt" }).waitFor();
  assert.equal(log.db.profiles.find((p) => p.id === ME.id).display_name, "Ben Schmidt");
  assert.equal(await seite.locator("#topbar").isVisible(), true);
  ohneFehler(log);
  await ctx.close();
});

await fall("Anzeigename schon vergeben: bei der ersten Anmeldung und im Profil", async () => {
  {
    const { ctx, seite, log } = await neuerKontext(browser, { profil: false });
    await seite.goto(BASE);
    await seite.getByLabel("Anzeigename").fill("  aNNa ");
    await seite.getByRole("button", { name: "Weiter" }).click();
    await seite.getByText("Dieser Name ist schon vergeben").waitFor();
    assert.equal(log.db.profiles.some((p) => p.id === ME.id), false, "kein Profil angelegt");
    await seite.getByLabel("Anzeigename").fill("Ben");
    await seite.getByRole("button", { name: "Weiter" }).click();
    await seite.getByRole("heading", { name: "Hallo, Ben" }).waitFor();
    // erlaubt ist nur die eine Browser-Meldung zur abgewiesenen Anfrage (HTTP 409), sonst nichts
    assert.deepEqual(log.fehler.filter((f) => !/favicon|409/.test(f)), []);
    await ctx.close();
  }
  {
    const { ctx, seite, log } = await neuerKontext(browser);
    await seite.goto(BASE + "#/profil");
    await seite.getByRole("textbox", { name: "Anzeigename" }).fill("TOM");
    await seite.getByRole("button", { name: "Namen speichern" }).click();
    await seite.getByText("Dieser Name ist schon vergeben").waitFor();
    assert.equal(log.db.profiles.find((p) => p.id === ME.id).display_name, "Ben", "Name unverändert");
    await seite.getByRole("textbox", { name: "Anzeigename" }).fill("BEN");
    await seite.getByRole("button", { name: "Namen speichern" }).click();
    await seite.getByText("Name gespeichert.").waitFor();
    assert.equal(log.db.profiles.find((p) => p.id === ME.id).display_name, "BEN", "eigene Schreibweise darf sich ändern");
    await ctx.close();
  }
});

await fall("Startseite: Feed mit Titeln, Du/Freunde, Spoilerhinweis, Merkliste; Proxy-Aufrufe gebündelt", async () => {
  const { ctx, seite, log } = await neuerKontext(browser);
  await seite.goto(BASE);
  await seite.getByRole("heading", { name: "Hallo, Ben" }).waitFor();
  await seite.getByRole("heading", { name: "Zuletzt bewertet" }).waitFor();
  await seite.locator(".item").first().waitFor();
  const items = await seite.locator(".list .item").allInnerTexts();
  assert.equal(items.length, 3);
  assert.match(items[0], /Matrix[\s\S]*Anna/);
  assert.match(items[0], /Ganz stark!/);
  assert.match(items[1], /Tom/);
  assert.match(items[1], /Spoiler/);
  assert.doesNotMatch(items[1], /Löffel/, "Spoiler-Kommentar nicht im Feed");
  assert.match(items[2], /Inception/);
  await seite.getByRole("link", { name: /Matrix Reloaded/ }).waitFor(); // Merkliste
  assert.equal(log.proxy.length, 1, "alle Titel in EINER Anfrage");
  assert.deepEqual(log.proxy[0].body.ids.sort((a, b) => a - b), [603, 604, 27205]);
  assert.ok(log.proxy[0].auth?.startsWith("Bearer "), "Login-Token geht mit");
  assert.equal(await seite.evaluate(() => getComputedStyle(document.getElementById("inhalt")).outlineStyle), "none", "kein Fokusrahmen um den Hauptbereich");
  await seite.screenshot({ path: `${SHOTS}/04-start-mobil.png`, fullPage: true });
  await seite.setViewportSize({ width: 1280, height: 900 });
  await seite.screenshot({ path: `${SHOTS}/05-start-desktop.png`, fullPage: true });
  ohneFehler(log);
  await ctx.close();
});

await fall("Zweiter Besuch nutzt den Zwischenspeicher (keine erneuten Proxy-Aufrufe)", async () => {
  const { ctx, seite, log } = await neuerKontext(browser);
  await seite.goto(BASE);
  await seite.locator(".list .item").first().waitFor();
  assert.equal(log.proxy.length, 1);
  await seite.reload();
  await seite.locator(".list .item").first().waitFor();
  assert.equal(log.proxy.length, 1, "nach Reload kein weiterer Abruf");
  await ctx.close();
});

await fall("Suche: tippen, Treffer, Jahr, 2. Seite, kurze Eingabe, keine Treffer, Rücksprung", async () => {
  const { ctx, seite, log } = await neuerKontext(browser);
  await seite.goto(BASE + "#/suche");
  await seite.getByRole("searchbox", { name: "Filmtitel" }).fill("m");
  await seite.getByText("Tippe mindestens 2 Zeichen").waitFor();
  assert.equal(log.proxy.length, 0, "Kurzeingabe kostet nichts");
  await seite.getByRole("searchbox", { name: "Filmtitel" }).fill("matrix");
  await seite.locator(".grid .film-card").first().waitFor();
  const karten = await seite.locator(".grid .film-card").allInnerTexts();
  assert.equal(karten.length, 2);
  assert.match(karten[0], /Matrix[\s\S]*1999/);
  await seite.getByRole("button", { name: "Mehr Treffer laden" }).waitFor();
  await seite.screenshot({ path: `${SHOTS}/06-suche-mobil.png` });
  await seite.getByRole("searchbox", { name: "Filmtitel" }).fill("zzzz");
  await seite.getByText("Keine Treffer für „zzzz“.").waitFor();
  await seite.getByRole("searchbox", { name: "Filmtitel" }).fill("matrix");
  await seite.locator(".grid .film-card").first().click();
  await seite.getByRole("heading", { name: "Matrix", exact: true }).waitFor();
  await seite.goBack();
  assert.equal(await seite.getByRole("searchbox", { name: "Filmtitel" }).inputValue(), "matrix", "Suchbegriff bleibt nach Zurück");
  await seite.locator(".grid .film-card").first().waitFor();
  ohneFehler(log);
  await ctx.close();
});

await fall("Suche: TMDB-Limit (429) zeigt verständliche Meldung", async () => {
  const { ctx, seite, log } = await neuerKontext(browser, { proxyStatus: 429 });
  await seite.goto(BASE + "#/suche?q=matrix");
  await seite.getByText("Zu viele Abrufe").waitFor();
  await ctx.close();
});

await fall("Filmseite: Daten, Durchschnitt, Spoiler zugeklappt, bewerten (XSS-sicher), ändern, löschen, merken", async () => {
  const { ctx, seite, log } = await neuerKontext(browser);
  let dialog = 0;
  seite.on("dialog", (d) => { dialog++; d.accept(); });
  await seite.goto(BASE + "#/film/603");
  await seite.getByRole("heading", { name: "Matrix", exact: true }).waitFor();
  await seite.getByText("Originaltitel: The Matrix").waitFor();
  await seite.getByText("2 Std. 16 Min.").waitFor();
  await seite.getByText("Science Fiction").first().waitFor();
  await seite.getByRole("heading", { name: "Besetzung" }).waitFor();
  assert.equal(await seite.locator(".person").count(), 12);
  await seite.locator("#h-cast").scrollIntoViewIfNeeded();
  await seite.locator("#h-cast").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await seite.waitForTimeout(500);
  await seite.screenshot({ path: `${SHOTS}/12-besetzung-mobil.png` });
  await seite.setViewportSize({ width: 1280, height: 900 });
  await seite.locator("#film-titel").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await seite.waitForTimeout(500);
  await seite.screenshot({ path: `${SHOTS}/13-besetzung-desktop.png` });
  await seite.setViewportSize({ width: 390, height: 844 });

  await seite.getByText("Regie: Lana Wachowski, Lilly Wachowski").waitFor();
  assert.match(await seite.locator(".person").first().innerText(), /Keanu Reeves[\s\S]*Neo/);
  assert.equal(await seite.locator(".person .initialen").first().innerText(), "LF", "Initialen, wenn kein Foto da ist");
  assert.equal(await seite.locator(".person img").count(), 11);
  assert.equal(log.proxy.filter((p) => p.body.action === "movie").length, 1, "eine Anfrage für Film und Besetzung");
  await seite.getByText("Durchschnitt aus 2 Bewertungen").waitFor();
  assert.equal(await seite.locator(".avg .big").innerText(), "7,5");
  await seite.getByText("Ganz stark!").waitFor();
  assert.equal(await seite.getByText("Das Ende mit dem Löffel").isVisible(), false, "Spoiler zugeklappt");
  await seite.getByText("Spoiler-Kommentar anzeigen").click();
  assert.equal(await seite.getByText("Das Ende mit dem Löffel").isVisible(), true, "Spoiler nach Klick sichtbar");
  assert.equal(await seite.getByRole("button", { name: "Bewertung speichern" }).isDisabled(), true, "ohne Punkte kein Speichern");
  await seite.screenshot({ path: `${SHOTS}/07-film-mobil.png`, fullPage: true });

  // bewerten, mit Schadcode im Kommentar
  await seite.getByRole("button", { name: "7 Punkte" }).click();
  const farbe = async (name) => { await seite.waitForTimeout(400); return seite.getByRole("button", { name }).evaluate((el) => getComputedStyle(el).backgroundColor); };
  assert.equal(await farbe("7 Punkte"), "rgb(255, 143, 163)", "gewählte Punktzahl ist hervorgehoben");
  assert.notEqual(await farbe("6 Punkte"), "rgb(255, 143, 163)", "andere nicht");
  await seite.getByRole("button", { name: "8 Punkte" }).click();
  assert.notEqual(await farbe("7 Punkte"), "rgb(255, 143, 163)", "nur eine Auswahl");
  await seite.getByRole("button", { name: "7 Punkte" }).click();
  await seite.getByLabel("Dein Kommentar").fill('<img src=x onerror="window.__xss=1"> <script>window.__xss=2</script>');
  await seite.getByLabel("Kommentar enthält Spoiler").check();
  await seite.getByRole("button", { name: "Bewertung speichern" }).click();
  await seite.getByText("Gespeichert.").waitFor();
  assert.equal(await seite.locator(".avg .big").innerText(), "7,3");
  await seite.getByText("Ben (du)").waitFor();
  await seite.getByText("Durchschnitt aus 3 Bewertungen").waitFor();
  assert.equal(await seite.evaluate(() => window.__xss), undefined, "kein Skript ausgeführt");
  assert.equal(await seite.locator('img[src="x"]').count(), 0, "kein eingeschleustes Bild");
  const meine = log.db.ratings.filter((r) => r.user_id === ME.id);
  assert.equal(meine.length, 1);
  assert.equal(meine[0].has_spoiler, true);
  assert.ok(meine[0].comment.includes("<img"), "Text bleibt unverändert gespeichert");
  await seite.screenshot({ path: `${SHOTS}/08-film-bewertet-mobil.png`, fullPage: true });

  // ändern: darf keine zweite Zeile erzeugen
  await seite.getByRole("button", { name: "8 Punkte" }).click();
  await seite.getByRole("button", { name: "Änderung speichern" }).click();
  await seite.getByText("Gespeichert.").waitFor();
  assert.equal(log.db.ratings.filter((r) => r.user_id === ME.id).length, 1, "kein Duplikat");
  assert.equal(log.db.ratings.find((r) => r.user_id === ME.id).score, 8);
  await seite.waitForFunction(() => document.querySelector(".avg .big")?.textContent === "7,7");

  // löschen
  await seite.getByRole("button", { name: "Bewertung löschen" }).click();
  await seite.getByText("Bewertung gelöscht.").waitFor();
  assert.equal(dialog, 1, "Rückfrage vor dem Löschen");
  assert.equal(log.db.ratings.some((r) => r.user_id === ME.id), false);
  assert.equal(await seite.locator(".avg .big").innerText(), "7,5");
  assert.equal(await seite.getByRole("button", { name: "Bewertung speichern" }).isDisabled(), true);

  // merken
  await seite.getByRole("button", { name: "Merken" }).click();
  await seite.getByRole("button", { name: /Auf der Merkliste/ }).waitFor();
  assert.ok(log.db.watchlist.some((w) => w.user_id === ME.id && w.tmdb_id === 603));
  await seite.getByRole("button", { name: /Auf der Merkliste/ }).click();
  await seite.getByRole("button", { name: "Merken", exact: true }).waitFor();
  assert.equal(log.db.watchlist.some((w) => w.tmdb_id === 603), false);

  await seite.setViewportSize({ width: 1280, height: 900 });
  await seite.screenshot({ path: `${SHOTS}/09-film-desktop.png`, fullPage: true });
  ohneFehler(log);
  await ctx.close();
});

await fall("Filmseite ohne Besetzung (Inception) und mit älterem Proxy (400) bleibt benutzbar", async () => {
  {
    const { ctx, seite, log } = await neuerKontext(browser);
    await seite.goto(BASE + "#/film/27205");
    await seite.getByRole("heading", { name: "Inception", exact: true }).waitFor();
    assert.equal(await seite.getByRole("heading", { name: "Besetzung" }).count(), 0);
    ohneFehler(log);
    await ctx.close();
  }
  {
    const { ctx, seite, log } = await neuerKontext(browser);
    log.movieStatus = 400;
    await seite.goto(BASE + "#/film/603");
    await seite.getByRole("heading", { name: "Matrix", exact: true }).waitFor();
    await seite.getByText("Durchschnitt aus 2 Bewertungen").waitFor();
    assert.equal(await seite.getByRole("heading", { name: "Besetzung" }).count(), 0, "ohne Besetzung, aber ohne Fehlerseite");
    assert.ok(log.proxy.some((p) => p.body.action === "movies"), "Rückgriff auf die normale Filmabfrage");
    await ctx.close();
  }
});

await fall("Filmseite: unbekannte Nummer und kaputte Adresse", async () => {
  const { ctx, seite, log } = await neuerKontext(browser);
  await seite.goto(BASE + "#/film/999999");
  await seite.getByRole("heading", { name: "Film nicht gefunden" }).waitFor();
  await seite.goto(BASE + "#/film/abc");
  await seite.getByRole("heading", { name: /Hallo, Ben/ }).waitFor(); // fällt auf Start zurück
  await ctx.close();
});

await fall("Profil: Bewertungen, Name ändern, Abmelden; Konto löschen mit Bestätigungswort", async () => {
  const { ctx, seite, log } = await neuerKontext(browser);
  log.db.ratings.push({ id: "mein", user_id: ME.id, tmdb_id: 603, score: 10, comment: "Mein Liebling", has_spoiler: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  await seite.goto(BASE + "#/profil");
  await seite.getByRole("heading", { name: "Profil" }).waitFor();
  await seite.getByText("ben@example.invalid").waitFor();
  assert.equal(await seite.locator(".list .item").count(), 1);
  await seite.getByRole("textbox", { name: "Anzeigename" }).fill("Benni");
  await seite.getByRole("button", { name: "Namen speichern" }).click();
  await seite.getByText("Name gespeichert.").waitFor();
  assert.equal(log.db.profiles.find((p) => p.id === ME.id).display_name, "Benni");
  await seite.screenshot({ path: `${SHOTS}/10-profil-mobil.png`, fullPage: true });

  await seite.getByRole("button", { name: "Konto und alle meine Daten löschen" }).click();
  const endgueltig = seite.getByRole("button", { name: "Jetzt endgültig löschen" });
  assert.equal(await endgueltig.isDisabled(), true);
  await seite.getByLabel(/Zur Bestätigung/).fill("lösch");
  assert.equal(await endgueltig.isDisabled(), true);
  await seite.getByLabel(/Zur Bestätigung/).fill("löschen");
  assert.equal(await endgueltig.isDisabled(), false);
  await seite.screenshot({ path: `${SHOTS}/11-loeschen-mobil.png`, fullPage: true });
  await endgueltig.click();
  await seite.getByText("Dein Konto und alle deine Daten wurden gelöscht.").waitFor();
  assert.deepEqual(log.rpc, ["delete_my_account"]);
  assert.equal(await seite.locator("#topbar").isHidden(), true);
  assert.equal(await seite.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("fc:")).length), 0, "Film-Zwischenspeicher geleert");
  ohneFehler(log);
  await ctx.close();
});

await fall("Abmelden führt zur Anmeldeseite; Fußzeile mit TMDB-Hinweis immer vorhanden", async () => {
  const { ctx, seite, log } = await neuerKontext(browser);
  await seite.goto(BASE + "#/profil");
  await seite.getByRole("button", { name: "Abmelden" }).click();
  await seite.getByRole("heading", { name: "Filmclub" }).waitFor();
  await seite.getByText("Über diese Seite").click();
  await seite.getByText("This product uses the TMDB API but is not endorsed or certified by TMDB.").waitFor();
  assert.equal(await seite.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
  await ctx.close();
});

await fall("Datenschutzseite: erreichbar aus der Fußzeile, ohne Fehler, ohne fremde Anfragen, Rückweg", async () => {
  const { ctx, seite, log } = await neuerKontext(browser, { eingeloggt: false });
  const fremd = [];
  seite.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http") && u.hostname !== "localhost") fremd.push(u.hostname); });
  await seite.goto(BASE);
  await seite.getByText("Über diese Seite").click();
  await seite.getByRole("link", { name: "Datenschutzerklärung" }).click();
  await seite.getByRole("heading", { name: "Datenschutzerklärung", level: 1 }).waitFor();
  for (const w of ["Supabase", "Google", "GitHub", "TMDB"]) await seite.getByText(w).first().waitFor();
  assert.equal(await seite.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
  await seite.screenshot({ path: `${SHOTS}/14-datenschutz-mobil.png`, fullPage: true });
  assert.deepEqual(fremd, [], "die Datenschutzseite fragt keinen fremden Server an");
  await seite.getByRole("link", { name: "← Zurück zum Filmclub" }).click();
  await seite.getByRole("heading", { name: "Filmclub" }).waitFor();
  ohneFehler(log);
  await ctx.close();
});

await fall("Keine Anfragen an fremde Server außer Supabase und TMDB-Bilder (kein CDN mehr)", async () => {
  const { ctx, seite, log } = await neuerKontext(browser);
  const hosts = new Set();
  seite.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http") && u.hostname !== "localhost") hosts.add(u.hostname); });
  await seite.goto(BASE);
  await seite.locator(".list .item").first().waitFor();
  await seite.locator("img").first().waitFor({ state: "attached" });
  assert.deepEqual([...hosts].sort(), ["esietufaxvkscgidaqvy.supabase.co", "image.tmdb.org"]);
  await ctx.close();
});

await browser.close();
server.close();
for (const e of ergebnisse) console.log(e.join("  "));
const bad = ergebnisse.filter((e) => e[0] !== "OK").length;
console.log(`\n${ergebnisse.length} Szenarien, ${bad} Fehler`);
process.exit(bad ? 1 : 0);

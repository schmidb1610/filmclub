# Filmclub

Kleine private Web-App für ca. 5–10 Freunde: Filme über TMDB suchen, mit 1–10 Punkten
bewerten, kommentieren. Auf jeder Filmseite stehen alle Bewertungen mit Durchschnitt.
Getrennt vom Projekt „Sofa-Kino", darf aber dessen Look übernehmen
(Farbwerte und Stilmittel aus dessen `styles.css`: Schwarz, `#1c1c1e`/`#2c2c2e`-Flächen,
Systemschrift, weiche Verläufe).

Das Repository ist **öffentlich** — alles hier ist für jeden lesbar.

## Entscheidungen (Ben kann sie ändern)

- **Frontend:** reines HTML, CSS, JavaScript mit ES-Modulen, kein Framework, kein
  Build-Schritt. Mobile first (ca. 390 px), danach sauber auf Desktop. Veröffentlichung
  über GitHub Pages. Supabase-Client per CDN-Import (feste Version).
- **Stil:** dunkel, ruhig, hochwertig, Apple-TV-Ästhetik ohne Logo und Markenelemente.
  Große abgerundete Karten, weiche Verläufe, Systemschriftstapel (keine externen
  Schriften), `prefers-reduced-motion`, guter Kontrast, touchfreundliche Buttons,
  `noindex`-Meta-Tag.
- **Backend:** Supabase (Free Tier), Region Frankfurt. Anmeldung per Magic Link.
  Öffentliche Registrierung aus; Ben lädt Freunde im Dashboard per E-Mail ein.
- **Tabellen:** `profiles` (id → auth.users, display_name, created_at) ·
  `ratings` (id, user_id, tmdb_id, score 1–10, comment, has_spoiler, created_at,
  updated_at; eindeutig je user_id + tmdb_id) · `watchlist` (user_id, tmdb_id, added_at).
  Nur TMDB-IDs, nie Titel, Poster oder Beschreibungen.
- **RLS:** nur eingeloggte Mitglieder lesen; jeder legt, ändert, löscht nur eigene Zeilen.
  Migrationen als SQL in `supabase/migrations/`.
- **TMDB:** nur über die Edge Function `tmdb-proxy`; der Read-Access-Token liegt als
  Supabase Secret. Nur eingeloggte Nutzer, feste Endpunktliste (`search/movie`,
  `movie/{id}`), `language=de-DE`, Antwort nur mit `id, title, original_title,
  release_date, runtime, genres, poster_path, overview`, einfache Missbrauchsbegrenzung.
  Der Browser fragt nie TMDB direkt.
- **Poster:** zur Laufzeit von `https://image.tmdb.org/t/p/w342`, `loading="lazy"`.
  Footer unter „Über diese Seite": „This product uses the TMDB API but is not endorsed or
  certified by TMDB." Das offizielle TMDB-Logo lädt Ben selbst herunter (Platzhalter
  anlegen). Keine Werbung, nicht kommerziell.

## Funktionen (Reihenfolge)

1. Magic-Link-Anmeldung, danach einmalig Anzeigename wählen
2. Filmsuche (Trefferkarten: Poster, Titel, Jahr)
3. Filmseite: Poster, Titel, Jahr, Laufzeit, Genres, eigene Bewertung + Kommentar
   (Schalter „enthält Spoiler"), darunter alle Bewertungen mit Name, Punkten, Kommentar
   und Durchschnitt; Spoiler-Kommentare zugeklappt
4. Startseite: „Zuletzt bewertet" (Feed aller Freunde) und „Meine Merkliste"
5. Profil: eigene Bewertungen, Anzeigename ändern, „Konto und alle meine Daten löschen"
6. **Später, nicht jetzt:** Abstimmung über den nächsten Filmabend

## Regeln

- **Keine Zugangsdaten** in Dateien, Commits oder im Chat. `service_role`-Schlüssel und
  TMDB-Token tauchen nirgends im Repo oder Chat auf. Nur Supabase-URL und öffentlicher
  `anon`-Schlüssel dürfen in `config.js` stehen (Sicherheit läuft über RLS).
- `.gitignore`: `.env`, `node_modules`, `supabase/.temp`.
- Keine Tracker, keine Analyse-Dienste, keine eingebetteten Fremdinhalte außer den
  TMDB-Postern. Kein Fremd-CDN außer dem Supabase-Client.
- Kurze Datenschutzerklärung als Seite (Zweck, Daten, Supabase und TMDB als
  Dienstleister, Löschung). Ben lässt sie später prüfen — im Entwurf so kennzeichnen.
- Zugriffsregeln mit zwei Test-Nutzern testen und das Ergebnis zeigen.
- Bibliotheken und APIs (Supabase-Client, Edge Functions, TMDB) vor der Nutzung in der
  aktuellen Dokumentation prüfen, nicht aus dem Gedächtnis coden.

## Arbeitsweise

Vier Phasen, nach jeder stoppen, zeigen, was gebaut ist, und Ben genau sagen, welche
Schritte er selbst im Dashboard oder Terminal ausführt:

1. Datenbank und Regeln
2. TMDB-Proxy
3. Oberfläche (Funktionen 1–5)
4. Datenschutzseite, README, Veröffentlichung

Ben ist kein Programmierer: Skripte und Befehle in einfacher Sprache erklären (was,
warum, Annahmen), Terminal-Befehle fertig mit absoluten Pfaden in Anführungszeichen
liefern. Ausgaben und Oberfläche vor „erledigt" selbst prüfen. Commits nur auf Ansage.

## Stand (2026-11-28)

- Phase 1 bis 3 fertig, abgenommen und committet. **Phase 4 offen:** Datenschutzseite
  (`datenschutz.html` ist im Footer schon verlinkt), README, Veröffentlichung auf GitHub Pages
  (`https://schmidb1610.github.io/filmclub/`), eigener Mailserver (Brevo) vor dem Einladen der
  Freunde. Der eingebaute Supabase-Mailserver liefert nur an Teammitglieder (2 Mails pro Stunde).
- Jetzt: laufende Verbesserungen an Aussehen und Funktionen in kleinen Schritten. Jede Änderung:
  Tests laufen lassen, Oberfläche ansehen, danach Commit auf Ansage.
- **Supabase-CLI 3.4.0:** `db push` und `secrets set` brauchen `--remote` bzw. nutzen das verknüpfte
  Projekt; Bereitstellen ohne Docker mit `supabase functions deploy tmdb-proxy --use-api`.
  Konfiguration liegt in `supabase/config.jsonc`.
- **Proxy `tmdb-proxy`** kennt drei Anfragen: `search`, `movies` (bis 20 IDs, für Feed und Listen)
  und `movie` (ein Film mit Besetzung und Regie über `append_to_response=credits`). Jede neue
  Anfrageart braucht Eingabeprüfung, Feldauswahl, Tests und eine neue Bereitstellung der Funktion.
- **Tests:** `deno test --allow-net --allow-env supabase/tests/tmdb_proxy_test.ts` (Proxy),
  `supabase/tests/zugriffsregeln_test.sql` im SQL Editor (Datenbank, 43 Prüfungen),
  `cd tests/ui && npm install && npm test` (Oberfläche im Browser mit nachgebautem Backend).
- Anmeldung nutzt den impliziten Magic-Link-Ablauf (funktioniert auch über Browsergrenzen).
  Bewertungen werden nie per Upsert geschrieben (Spaltenrechte): anlegen oder ändern, nie beides.
- Anzeigenamen sind eindeutig (Migration 5, ohne Groß-/Kleinschreibung und mit zusammengefassten
  Leerzeichen); die App zeigt bei 23505 „Dieser Name ist schon vergeben".
- Ziel (Ben, 2026-11-28): alle Informationen, die TMDB zu einem Film hat, auf der eigenen Seite zeigen,
  dazu Darstellerseiten und Streaming-Angebote (TMDB watch/providers, Quelle „JustWatch" nennen).
  Bewertungen von IMDb, Rotten Tomatoes und Letterboxd: keine offizielle Schnittstelle für private
  Projekte; vorerst nur Verweise (Entscheidung offen). Trailer als Verweis, nicht eingebettet.

## Entscheidungen 2026-11-28 (Ben)

- **Bewertungen Dritter:** nur die TMDB-Wertung und Verweise („Auf IMDb ansehen" über die IMDb-ID von TMDB,
  „Auf Letterboxd ansehen", „Auf Rotten Tomatoes suchen"). Keine Zahlen von IMDb, Rotten Tomatoes oder
  Letterboxd: OMDb und MDBList haben keine belegbare Lizenz dafür, die Ursprungsanbieter verbieten die
  Weitergabe, und eine Quellenangabe ersetzt keine Erlaubnis. Idee für später: Zahlen mit Quellenangabe,
  nur wenn eine Quelle die Nutzung erlaubt oder lizenziert.
- **Trailer:** nur als Verweis, nicht eingebettet. **Streaming:** Deutschland, Quelle „JustWatch" nennen.
- **Mailversand:** bleibt bei einem eigenen Gmail-Konto (App-Passwort). Offener Punkt für die
  Datenschutzprüfung: Für ein kostenloses Gmail-Konto gibt es keinen Auftragsverarbeitungsvertrag.
  Ein Wechsel (eigene Domain mit Brevo) betrifft nur die SMTP-Einstellungen im Supabase-Dashboard.
- **Supabase-Client** wird mitgeliefert (`js/vendor/`), kein CDN mehr; CSP erlaubt Skripte nur von der Seite.
- **Reihenfolge:** erst Phase 4 (Datenschutz-Entwurf, README, GitHub Pages), danach Erweiterungen in Paketen:
  (1) Filmseite komplett (alle TMDB-Felder, Streaming, Verweise, Trailer-Link), (2) Darstellerseiten
  (`person/{id}` und `person/{id}/movie_credits` im Proxy, Biografie mit Rückgriff auf Englisch).
  Die Datenschutzerklärung nach jeder Erweiterung ergänzen.
- `datenschutz.html` ist ein Entwurf mit Platzhaltern in eckigen Klammern. Vor dem Veröffentlichen die
  Angaben zum Verantwortlichen ausfüllen: `grep -n "ERGÄNZEN" datenschutz.html` muss leer sein.

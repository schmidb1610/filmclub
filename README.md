# Filmclub

Kleine private Web-App für einen Freundeskreis (ca. 5 bis 10 Personen): Filme über die TMDB-Datenbank suchen,
mit 1 bis 10 Punkten bewerten, kommentieren, auf eine Merkliste setzen. Auf jeder Filmseite stehen die Bewertungen
aller Mitglieder mit dem Durchschnitt. Der Zugang ist nur auf Einladung möglich.

Live: <https://schmidb1610.github.io/filmclub/> (Anmeldung nur für eingeladene Mitglieder)

## Funktionen

- Anmeldung per Magic Link (E-Mail, kein Passwort), danach einmalig Anzeigename wählen (eindeutig)
- Filmsuche mit Postern, Filmseite mit Besetzung und Regie
- Bewertung 1 bis 10 mit Kommentar und Spoiler-Schalter, Spoiler-Kommentare sind zugeklappt
- Startseite mit „Zuletzt bewertet" (alle Freunde) und „Meine Merkliste"
- Profil: eigene Bewertungen, Anzeigename ändern, Konto und alle Daten löschen

## Aufbau

```
Browser (reines HTML, CSS, JavaScript mit ES-Modulen, kein Framework, kein Build)
   │
   ├─ Supabase (Region Frankfurt): Anmeldung (Magic Link), Datenbank mit Zugriffsregeln (Row Level Security)
   │
   └─ Supabase Edge Function „tmdb-proxy" ──► TMDB (der API-Token liegt nur dort, als Secret)
```

- **Der Browser spricht nie direkt mit TMDB**, nur über die Funktion `tmdb-proxy`. Sie verlangt ein Login, kennt nur
  drei feste Anfragearten (`search`, `movies`, `movie`), gibt nur die nötigen Felder zurück und begrenzt die Abrufe
  pro Mitglied (120 pro Minute, 1000 pro Stunde).
- In der Datenbank stehen nur TMDB-Filmnummern, nie Titel oder Poster.
- Poster und Fotos lädt der Browser zur Laufzeit von `image.tmdb.org`.

| Ordner | Inhalt |
|---|---|
| `index.html`, `css/`, `js/` | die Seite; `js/config.js` enthält nur Projektadresse und öffentlichen Schlüssel |
| `js/vendor/` | mitgelieferter Supabase-Client (kein CDN), siehe dortige README |
| `datenschutz.html` | Datenschutzerklärung (Entwurf) |
| `supabase/migrations/` | Tabellen, Zugriffsregeln, Konto-Löschfunktion, Abruf-Begrenzung, eindeutige Namen |
| `supabase/functions/tmdb-proxy/` | Edge Function (Logik in `logic.ts`) |
| `supabase/tests/` | Tests: SQL-Skript für die Datenbank, Deno-Tests für die Funktion |
| `tests/ui/` | Browser-Test der Oberfläche mit nachgebautem Backend |

## Sicherheit

- **Keine Zugangsdaten im Repository.** `service_role`-Schlüssel, Secret Key und TMDB-Token stehen nie im Code. In
  `js/config.js` stehen nur die Projektadresse und der **Publishable Key**, der für den Browser gedacht ist. Die
  Sicherheit kommt von den Zugriffsregeln der Datenbank.
- Nur eingeladene Mitglieder können lesen. Jeder kann nur eigene Zeilen anlegen, ändern und löschen. Spaltenrechte
  verhindern, dass Zeitstempel oder fremde IDs gesetzt werden.
- Kommentare werden nur als Text dargestellt (nie als HTML). Dazu gelten Inhalts-Sicherheitsregeln (CSP) in
  `index.html`: Skripte nur von der Seite selbst, Verbindungen nur zu Supabase, Bilder nur von TMDB.
- Keine Tracker, keine Analyse-Dienste, keine externen Schriften, kein CDN.

## Einrichten (von Grund auf)

Voraussetzungen: ein Supabase-Konto, ein TMDB-Konto mit **API Read Access Token**, die
[Supabase-CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) (hier Version 3.4.0), Git, Python 3
für den lokalen Server.

1. **Supabase-Projekt anlegen** (Region Frankfurt). Unter Authentication die öffentliche Registrierung ausschalten.
   Unter URL Configuration die Site URL und die Redirect URLs eintragen (die Adresse der veröffentlichten Seite und
   `http://localhost:8000/`).
2. **Projekt verknüpfen und Datenbank einspielen:**
   ```
   supabase login
   supabase link --project-ref <PROJEKT-ID>
   supabase db push --remote
   ```
3. **TMDB-Token als Secret setzen** (der Token wird nicht in den Verlauf geschrieben):
   ```
   read -rs "TMDB_TOKEN?TMDB-Token: " && echo && supabase secrets set TMDB_READ_TOKEN="$TMDB_TOKEN"; unset TMDB_TOKEN
   ```
4. **Funktion bereitstellen** (ohne Docker):
   ```
   supabase functions deploy tmdb-proxy --use-api
   ```
5. **`js/config.js`**: Projektadresse und Publishable Key eintragen (Project Settings → API Keys).
6. **Mailversand einrichten.** Der eingebaute Supabase-Mailserver liefert nur an Teammitglieder (etwa 2 Mails pro Stunde).
   Für Freunde einen eigenen SMTP-Dienst unter Authentication → SMTP eintragen.
7. **Mitglieder hinzufügen:** Authentication → Users → Add user → Create new user, mit „Auto Confirm User". Das
   Passwort wird nie benutzt. Das Mitglied meldet sich auf der Seite mit seiner Adresse an und bekommt den Link.

## Lokal starten

```
python3 -m http.server 8000
```

Dann `http://localhost:8000/` öffnen.

## Tests

```
# Datenbank: supabase/tests/zugriffsregeln_test.sql im SQL Editor des Dashboards ausführen
# (legt zwei erfundene Konten an, prüft 43 Fälle, räumt auf; alle Zeilen müssen OK sein)

# Edge Function (Deno 2):
deno test --allow-net --allow-env supabase/tests/tmdb_proxy_test.ts

# Oberfläche (Chrome, nachgebautes Backend):
cd tests/ui && npm install && npm test
```

## Veröffentlichen (GitHub Pages)

Das Repository ist öffentlich. Unter Settings → Pages: „Deploy from a branch", Branch `main`, Ordner `/ (root)`.
Vor jedem Veröffentlichen prüfen, dass keine Zugangsdaten im Verlauf stehen und dass die Platzhalter in
`datenschutz.html` ausgefüllt sind:

```
grep -n "ERGÄNZEN" datenschutz.html
```

## Wartung

- **Kostenloses Supabase-Projekt:** Nach etwa einer Woche ohne Aktivität pausiert Supabase das Projekt. Im Dashboard
  lässt es sich mit einem Klick wieder aufwecken.
- **Supabase-Client erneuern:** siehe `js/vendor/README.md`.
- **Neue Anfrageart im Proxy:** Eingabeprüfung, Feldauswahl und Tests ergänzen, danach die Funktion neu bereitstellen.

## Hinweise und Quellen

Filmdaten und Bilder: TMDB. *This product uses the TMDB API but is not endorsed or certified by TMDB.*
Das Projekt ist privat und nicht kommerziell. Lizenz: noch nicht festgelegt.

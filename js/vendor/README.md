# Mitgelieferter Supabase-Client

`supabase-js.min.js` ist der Supabase-Client (`@supabase/supabase-js` **2.119.2**) samt seiner Pakete,
zu einer Datei gebündelt. Er wird von der eigenen Seite geladen, nicht von einem CDN. So gibt es
keinen Dienstleister dafür, und die Inhalts-Sicherheitsregel in `index.html` erlaubt Skripte nur von der Seite selbst.

- Lizenzen der enthaltenen Pakete (MIT, tslib 0BSD): `LICENSES.txt`
- SHA-256 der Datei: `0058128072ee9de436236429bfaa5354b4cb68cb9b6739ce197cad0dd9178a0b`

## Neu erzeugen (z. B. für ein Sicherheitsupdate)

```
mkdir bauen && cd bauen && npm init -y
npm install @supabase/supabase-js@<neue Version> esbuild
echo 'export { createClient } from "@supabase/supabase-js";' > entry.js
npx esbuild entry.js --bundle --format=esm --platform=browser --target=es2020 --minify --legal-comments=none --outfile=supabase-js.min.js
```

Danach die Datei hierher kopieren, Version und Prüfsumme in dieser Datei und in `LICENSES.txt` nachtragen,
den Import in `js/api.js` anpassen und die Tests laufen lassen (`tests/ui`).
Neue Versionen und Sicherheitshinweise: https://github.com/supabase/supabase-js/releases

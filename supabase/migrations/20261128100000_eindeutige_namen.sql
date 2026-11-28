-- Filmclub · Migration 5: Anzeigenamen sind eindeutig
--
-- Zwei Mitglieder dürfen nicht denselben Namen tragen, sonst wüsste man bei den Bewertungen
-- nicht, wer wer ist. Verglichen wird ohne Beachtung von Groß- und Kleinschreibung und mit
-- zusammengefassten Leerzeichen: „Tom", „tom" und „TOM  " zählen als derselbe Name.
-- Die Datenbank setzt das selbst durch, auch wenn zwei Mitglieder gleichzeitig denselben Namen wählen.
--
-- Hinweis: Gibt es schon zwei gleiche Namen, bricht diese Migration mit einer Fehlermeldung ab.
-- Dann einen der beiden Namen im Table Editor ändern und die Migration erneut einspielen.
create unique index profiles_display_name_eindeutig
  on public.profiles (lower(regexp_replace(btrim(display_name), '\s+', ' ', 'g')));

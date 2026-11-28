-- Filmclub · Test der Zugriffsregeln mit zwei Test-Nutzern (A und B)
--
-- Ausführen: Supabase-Dashboard → SQL Editor → ganzen Inhalt einfügen → Run.
-- Das Skript legt zwei erfundene Konten an, spielt als „nicht eingeloggt", „A" und „B"
-- nacheinander verbotene und erlaubte Aktionen durch und zeigt eine Ergebnistabelle.
-- Am Ende löscht es seine Testdaten wieder. Es berührt keine echten Konten.
-- Alle Zeilen der Ergebnistabelle sollen „OK" sein.
--
-- Wie die Rollen nachgestellt werden: „set local role authenticated" macht die Sitzung zu
-- einem eingeloggten Mitglied, und das gesetzte Token (request.jwt.claims) bestimmt,
-- wer auth.uid() ist. Genau so wertet Supabase die Anfragen aus dem Browser aus.

drop table if exists pg_temp.testergebnis;
create temp table testergebnis (
  nr       int,
  pruefung text,
  ok       boolean,
  detail   text
);
grant all on testergebnis to anon, authenticated;

do $test$
declare
  a constant uuid := '11111111-1111-1111-1111-111111111111';
  b constant uuid := '22222222-2222-2222-2222-222222222222';
  c constant uuid := '33333333-3333-3333-3333-333333333333';
  n   int;
  s   smallint;
  t1  timestamptz;
  t2  timestamptz;
begin
  -- Aufräumen (falls ein früherer Lauf abgebrochen wurde) und Test-Konten anlegen.
  delete from auth.users where id in (a, b, c);
  insert into auth.users (id, email)
    values (a, 'test-a@example.invalid'), (b, 'test-b@example.invalid'), (c, 'test-c@example.invalid');

  ---------------------------------------------------------------- nicht eingeloggt
  set local role anon;

  begin
    perform 1 from public.ratings limit 1;
    insert into testergebnis values (1, 'Nicht eingeloggt: Bewertungen lesen', false, 'Lesen war möglich');
  exception when others then
    insert into testergebnis values (1, 'Nicht eingeloggt: Bewertungen lesen wird abgewiesen', true, sqlerrm);
  end;

  begin
    perform 1 from public.profiles limit 1;
    insert into testergebnis values (2, 'Nicht eingeloggt: Profile lesen', false, 'Lesen war möglich');
  exception when others then
    insert into testergebnis values (2, 'Nicht eingeloggt: Profile lesen wird abgewiesen', true, sqlerrm);
  end;

  begin
    perform public.delete_my_account();
    insert into testergebnis values (3, 'Nicht eingeloggt: Konto-Löschfunktion', false, 'Aufruf war möglich');
  exception when others then
    insert into testergebnis values (3, 'Nicht eingeloggt: Konto-Löschfunktion wird abgewiesen', true, sqlerrm);
  end;
  reset role;

  ---------------------------------------------------------------- Profile
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    insert into public.profiles (id, display_name) values (a, 'Test A');
    insert into testergebnis values (4, 'A legt das eigene Profil an', true, 'angelegt');
  exception when others then
    insert into testergebnis values (4, 'A legt das eigene Profil an', false, sqlerrm);
  end;

  begin
    insert into public.profiles (id, display_name) values (b, 'Fälschung');
    insert into testergebnis values (5, 'A legt ein Profil im Namen von B an', false, 'Aktion ging durch');
  exception when others then
    insert into testergebnis values (5, 'A legt ein Profil im Namen von B an: abgewiesen', true, sqlerrm);
  end;

  begin
    insert into public.profiles (id, display_name) values (a, 'X');
    insert into testergebnis values (6, 'Anzeigename mit 1 Zeichen', false, 'Aktion ging durch');
  exception when others then
    insert into testergebnis values (6, 'Anzeigename mit 1 Zeichen: abgewiesen', true, sqlerrm);
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    insert into public.profiles (id, display_name) values (b, 'Test B');
    insert into testergebnis values (7, 'B legt das eigene Profil an', true, 'angelegt');
  exception when others then
    insert into testergebnis values (7, 'B legt das eigene Profil an', false, sqlerrm);
  end;

  select count(*) into n from public.profiles where id in (a, b);
  insert into testergebnis values (8, 'B sieht beide Profile (Namen für die Filmseite)', n = 2, n || ' Profile sichtbar');
  reset role;

  ---------------------------------------------------------------- Bewertungen anlegen
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    insert into public.ratings (user_id, tmdb_id, score, comment) values (a, 603, 8, 'Gut');
    insert into testergebnis values (9, 'A bewertet Film 603 mit 8', true, 'angelegt');
  exception when others then
    insert into testergebnis values (9, 'A bewertet Film 603 mit 8', false, sqlerrm);
  end;

  begin
    insert into public.ratings (user_id, tmdb_id, score) values (a, 603, 5);
    insert into testergebnis values (10, 'A bewertet denselben Film ein zweites Mal', false, 'Aktion ging durch');
  exception when others then
    insert into testergebnis values (10, 'A bewertet denselben Film zweimal: abgewiesen', true, sqlerrm);
  end;

  begin
    insert into public.ratings (user_id, tmdb_id, score) values (a, 604, 11);
    insert into testergebnis values (11, 'Punkte = 11', false, 'Aktion ging durch');
  exception when others then
    insert into testergebnis values (11, 'Punkte = 11: abgewiesen', true, sqlerrm);
  end;

  begin
    insert into public.ratings (user_id, tmdb_id, score) values (a, 604, 0);
    insert into testergebnis values (12, 'Punkte = 0', false, 'Aktion ging durch');
  exception when others then
    insert into testergebnis values (12, 'Punkte = 0: abgewiesen', true, sqlerrm);
  end;

  begin
    insert into public.ratings (user_id, tmdb_id, score, created_at)
      values (a, 605, 7, now() - interval '5 years');
    insert into testergebnis values (13, 'A setzt created_at selbst (Feed-Fälschung)', false, 'Aktion ging durch');
  exception when others then
    insert into testergebnis values (13, 'A setzt created_at selbst: abgewiesen', true, sqlerrm);
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    insert into public.ratings (user_id, tmdb_id, score) values (a, 604, 1);
    insert into testergebnis values (14, 'B bewertet im Namen von A', false, 'Aktion ging durch');
  exception when others then
    insert into testergebnis values (14, 'B bewertet im Namen von A: abgewiesen', true, sqlerrm);
  end;

  begin
    insert into public.ratings (user_id, tmdb_id, score, comment, has_spoiler)
      values (b, 603, 5, 'Naja', true);
    insert into testergebnis values (15, 'B bewertet Film 603 mit 5', true, 'angelegt');
  exception when others then
    insert into testergebnis values (15, 'B bewertet Film 603 mit 5', false, sqlerrm);
  end;

  select count(*) into n from public.ratings where tmdb_id = 603 and user_id in (a, b);
  insert into testergebnis values (16, 'B sieht beide Bewertungen zu Film 603', n = 2, n || ' Bewertungen sichtbar');

  ---------------------------------------------------------------- fremde Bewertungen ändern
  update public.ratings set score = 1, comment = 'gehackt' where user_id = a;
  get diagnostics n = row_count;
  insert into testergebnis values (17, 'B ändert die Bewertung von A (0 Zeilen erwartet)', n = 0, n || ' Zeilen geändert');

  delete from public.ratings where user_id = a;
  get diagnostics n = row_count;
  insert into testergebnis values (18, 'B löscht die Bewertung von A (0 Zeilen erwartet)', n = 0, n || ' Zeilen gelöscht');

  update public.profiles set display_name = 'Gehackt' where id = a;
  get diagnostics n = row_count;
  insert into testergebnis values (19, 'B benennt A um (0 Zeilen erwartet)', n = 0, n || ' Zeilen geändert');
  reset role;

  ---------------------------------------------------------------- eigene Bewertungen ändern
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select score into s from public.ratings where user_id = a and tmdb_id = 603;
  insert into testergebnis values (20, 'Bewertung von A ist nach B-Angriffen unverändert (8)', s = 8, 'Punkte: ' || coalesce(s::text, 'weg'));

  update public.ratings set score = 9 where user_id = a and tmdb_id = 603;
  get diagnostics n = row_count;
  select created_at, updated_at into t1, t2 from public.ratings where user_id = a and tmdb_id = 603;
  insert into testergebnis values (21, 'A ändert die eigene Bewertung; updated_at setzt der Server', n = 1 and t2 > t1, n || ' Zeile, updated_at nach created_at: ' || (t2 > t1));

  begin
    update public.ratings set user_id = b where user_id = a and tmdb_id = 603;
    insert into testergebnis values (22, 'A überträgt die Bewertung auf B', false, 'Aktion ging durch');
  exception when others then
    insert into testergebnis values (22, 'A überträgt die Bewertung auf B: abgewiesen', true, sqlerrm);
  end;

  ---------------------------------------------------------------- Merkliste
  begin
    insert into public.watchlist (user_id, tmdb_id) values (a, 603);
    insert into testergebnis values (23, 'A merkt Film 603 vor', true, 'angelegt');
  exception when others then
    insert into testergebnis values (23, 'A merkt Film 603 vor', false, sqlerrm);
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    insert into public.watchlist (user_id, tmdb_id) values (a, 604);
    insert into testergebnis values (24, 'B ergänzt die Merkliste von A', false, 'Aktion ging durch');
  exception when others then
    insert into testergebnis values (24, 'B ergänzt die Merkliste von A: abgewiesen', true, sqlerrm);
  end;

  select count(*) into n from public.watchlist where user_id = a;
  insert into testergebnis values (25, 'B sieht die Merkliste von A (laut Vorgabe lesen alle Mitglieder)', n = 1, n || ' Einträge sichtbar');

  delete from public.watchlist where user_id = a;
  get diagnostics n = row_count;
  insert into testergebnis values (26, 'B löscht den Merklisten-Eintrag von A (0 Zeilen erwartet)', n = 0, n || ' Zeilen gelöscht');

  ---------------------------------------------------------------- Konto löschen
  begin
    perform public.delete_my_account();
    insert into testergebnis values (27, 'B löscht das eigene Konto', true, 'Funktion lief durch');
  exception when others then
    insert into testergebnis values (27, 'B löscht das eigene Konto', false, sqlerrm);
  end;
  reset role;

  -- Prüfung als Administrator (postgres): Was ist von B übrig, was von A?
  select count(*) into n from auth.users where id = b;
  insert into testergebnis values (28, 'Login-Konto von B ist gelöscht', n = 0, n || ' Konten übrig');

  select (select count(*) from public.profiles where id = b)
       + (select count(*) from public.ratings where user_id = b)
       + (select count(*) from public.watchlist where user_id = b) into n;
  insert into testergebnis values (29, 'Profil, Bewertungen, Merkliste von B sind mitgelöscht', n = 0, n || ' Zeilen übrig');

  select (select count(*) from auth.users where id = a)
       + (select count(*) from public.profiles where id = a)
       + (select count(*) from public.ratings where user_id = a)
       + (select count(*) from public.watchlist where user_id = a) into n;
  insert into testergebnis values (30, 'Konto, Profil, Bewertung, Merkliste von A sind unberührt (4 erwartet)', n = 4, n || ' Zeilen vorhanden');

  ---------------------------------------------------------------- Begrenzung der TMDB-Abrufe (Migration 4)
  set local role anon;
  begin
    perform public.tmdb_rate_limit(1);
    insert into testergebnis values (31, 'Nicht eingeloggt: Abruf-Zähler', false, 'Aufruf war möglich');
  exception when others then
    insert into testergebnis values (31, 'Nicht eingeloggt: Abruf-Zähler wird abgewiesen', true, sqlerrm);
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    perform 1 from public.tmdb_usage limit 1;
    insert into testergebnis values (32, 'A liest die Zähler-Tabelle direkt', false, 'Lesen war möglich');
  exception when others then
    insert into testergebnis values (32, 'A liest die Zähler-Tabelle direkt: abgewiesen', true, sqlerrm);
  end;

  begin
    perform public.tmdb_rate_limit(0);
    insert into testergebnis values (33, 'Kosten 0 (Zähler zurückdrehen)', false, 'Aufruf ging durch');
  exception when others then
    insert into testergebnis values (33, 'Kosten 0: abgewiesen', true, sqlerrm);
  end;

  begin
    perform public.tmdb_rate_limit(-5);
    insert into testergebnis values (34, 'Negative Kosten (Zähler zurückdrehen)', false, 'Aufruf ging durch');
  exception when others then
    insert into testergebnis values (34, 'Negative Kosten: abgewiesen', true, sqlerrm);
  end;

  begin
    perform public.tmdb_rate_limit(21);
    insert into testergebnis values (35, 'Kosten 21 (mehr als 20 IDs)', false, 'Aufruf ging durch');
  exception when others then
    insert into testergebnis values (35, 'Kosten 21: abgewiesen', true, sqlerrm);
  end;

  -- 1 + 5 x 20 = 101 Abrufe in dieser Minute: alle erlaubt (Grenze 120).
  declare
    ok_alle boolean := public.tmdb_rate_limit(1);
    i int;
  begin
    for i in 1..5 loop
      ok_alle := ok_alle and public.tmdb_rate_limit(20);
    end loop;
    insert into testergebnis values (36, 'A darf 101 Abrufe pro Minute', ok_alle, 'alle erlaubt: ' || ok_alle);
  end;

  -- Der nächste Block mit 20 würde 121 ergeben: abgelehnt.
  insert into testergebnis values (37, 'Beim 121. Abruf in der Minute wird abgelehnt (false erwartet)',
                                   public.tmdb_rate_limit(20) = false, 'Antwort der Funktion bei 121');
  reset role;

  ---------------------------------------------------------------- eindeutige Anzeigenamen (Migration 5)
  -- A heißt „Test A". C versucht, denselben Namen in anderer Schreibweise zu bekommen.
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    insert into public.profiles (id, display_name) values (c, 'test a');
    insert into testergebnis values (39, 'C wählt „test a" (A heißt „Test A")', false, 'Name wurde doppelt vergeben');
  exception when unique_violation then
    insert into testergebnis values (39, 'C wählt „test a": abgewiesen (Groß-/Kleinschreibung egal)', true, sqlerrm);
  when others then
    insert into testergebnis values (39, 'C wählt „test a": abgewiesen, aber mit falschem Grund', false, sqlerrm);
  end;

  begin
    insert into public.profiles (id, display_name) values (c, '  TEST    A ');
    insert into testergebnis values (40, 'C wählt „  TEST    A " (Leerzeichen)', false, 'Name wurde doppelt vergeben');
  exception when unique_violation then
    insert into testergebnis values (40, 'C wählt „  TEST    A ": abgewiesen (Leerzeichen egal)', true, sqlerrm);
  when others then
    insert into testergebnis values (40, 'C wählt „  TEST    A ": abgewiesen, aber mit falschem Grund', false, sqlerrm);
  end;

  begin
    insert into public.profiles (id, display_name) values (c, 'Test C');
    insert into testergebnis values (41, 'C wählt einen freien Namen', true, 'angelegt');
  exception when others then
    insert into testergebnis values (41, 'C wählt einen freien Namen', false, sqlerrm);
  end;

  begin
    update public.profiles set display_name = 'TEST a' where id = c;
    insert into testergebnis values (42, 'C benennt sich in „TEST a" um', false, 'Name wurde doppelt vergeben');
  exception when unique_violation then
    insert into testergebnis values (42, 'C benennt sich in „TEST a" um: abgewiesen', true, sqlerrm);
  when others then
    insert into testergebnis values (42, 'C benennt sich in „TEST a" um: abgewiesen, aber mit falschem Grund', false, sqlerrm);
  end;

  update public.profiles set display_name = 'TEST C' where id = c;
  get diagnostics n = row_count;
  insert into testergebnis values (43, 'C ändert nur die Schreibweise des eigenen Namens („TEST C")', n = 1, n || ' Zeile geändert');
  reset role;

  -- Testdaten von A und C entfernen (B ist bereits weg); die Fremdschlüssel räumen den Rest auf.
  delete from auth.users where id in (a, c);

  select count(*) into n from public.tmdb_usage where user_id in (a, b, c);
  insert into testergebnis values (38, 'Zähler-Einträge der Test-Konten sind mitgelöscht', n = 0, n || ' Zeilen übrig');
end
$test$;

select nr,
       case when ok then 'OK' else 'FEHLER' end as ergebnis,
       pruefung,
       detail
from testergebnis
order by nr;

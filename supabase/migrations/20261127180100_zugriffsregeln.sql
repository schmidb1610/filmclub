-- Filmclub · Migration 2: Zugriffsregeln (Row Level Security)
--
-- Zwei Schichten:
--   1. GRANT/REVOKE: Welche Rolle darf eine Tabelle und welche Spalten überhaupt anfassen?
--   2. POLICY (RLS): Welche Zeilen darf ein eingeloggtes Mitglied lesen oder ändern?
-- Beide Schichten müssen „ja" sagen. Rollen: anon = nicht eingeloggt,
-- authenticated = eingeloggtes Mitglied.

alter table public.profiles  enable row level security;
alter table public.ratings   enable row level security;
alter table public.watchlist enable row level security;

-- Schicht 1: alles entziehen, dann gezielt vergeben. Wer nicht eingeloggt ist, bekommt nichts.
revoke all on public.profiles, public.ratings, public.watchlist from anon, authenticated;

grant select on public.profiles, public.ratings, public.watchlist to authenticated;

-- Spaltenweise: Mitglieder dürfen created_at, updated_at und fremde IDs nie selbst setzen.
grant insert (id, display_name)                          on public.profiles  to authenticated;
grant update (display_name)                              on public.profiles  to authenticated;
grant insert (user_id, tmdb_id, score, comment, has_spoiler) on public.ratings  to authenticated;
grant update (score, comment, has_spoiler)               on public.ratings   to authenticated;
grant delete                                             on public.ratings   to authenticated;
grant insert (user_id, tmdb_id)                          on public.watchlist to authenticated;
grant delete                                             on public.watchlist to authenticated;
-- Profile werden nie direkt gelöscht, sondern über delete_my_account() (Migration 3).

-- Schicht 2: Zeilenregeln. (select auth.uid()) statt auth.uid(): Supabase empfiehlt das,
-- weil die Abfrage dann einmal je Anfrage ausgewertet wird, nicht je Zeile.

-- profiles: alle Mitglieder sehen alle Namen; ändern nur das eigene Profil.
create policy profiles_lesen on public.profiles
  for select to authenticated using (true);
create policy profiles_anlegen on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_aendern on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ratings: alle lesen alle Bewertungen; anlegen, ändern, löschen nur die eigenen.
create policy ratings_lesen on public.ratings
  for select to authenticated using (true);
create policy ratings_anlegen on public.ratings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy ratings_aendern on public.ratings
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ratings_loeschen on public.ratings
  for delete to authenticated using (user_id = (select auth.uid()));

-- watchlist: wie in der Vorgabe dürfen alle Mitglieder lesen (spätere geteilte Listen);
-- anlegen und löschen nur die eigenen. Soll die Merkliste privat sein, genügt es,
-- bei watchlist_lesen „true" durch „user_id = (select auth.uid())" zu ersetzen.
create policy watchlist_lesen on public.watchlist
  for select to authenticated using (true);
create policy watchlist_anlegen on public.watchlist
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy watchlist_loeschen on public.watchlist
  for delete to authenticated using (user_id = (select auth.uid()));

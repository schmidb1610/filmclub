-- Filmclub · Migration 4: Begrenzung der TMDB-Abrufe je Mitglied
--
-- Die Edge Function „tmdb-proxy" fragt vor jedem TMDB-Abruf diese Funktion, ob das Mitglied
-- noch Abrufe frei hat. Gezählt wird pro Minute; ein Eintrag je Mitglied und Minute.
-- Warum in der Datenbank: Eine Edge Function behält ihren Arbeitsspeicher nicht zuverlässig
-- zwischen zwei Aufrufen, ein Zähler dort wäre leicht zu umgehen.

create table public.tmdb_usage (
  user_id      uuid not null references auth.users (id) on delete cascade,
  minute_start timestamptz not null,
  calls        integer not null default 0,
  primary key (user_id, minute_start)
);

-- Keine Policy und keine Rechte: Mitglieder können die Tabelle weder lesen noch ändern.
-- Zugriff gibt es nur über die Funktion unten, die mit den Rechten ihres Besitzers läuft.
alter table public.tmdb_usage enable row level security;
revoke all on public.tmdb_usage from anon, authenticated;

-- Liefert true, wenn der Abruf erlaubt ist, sonst false. „cost" ist die Zahl der TMDB-Abrufe,
-- die die Anfrage auslöst (Suche = 1, Filmliste = Anzahl der IDs).
-- Die Grenzen stehen bewusst fest in der Funktion: Der Browser kann sie nicht mitschicken.
create function public.tmdb_rate_limit(cost integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid            uuid := auth.uid();
  fenster        timestamptz := date_trunc('minute', now());
  max_pro_minute constant integer := 120;
  max_pro_stunde constant integer := 1000;
  in_minute      integer;
  in_stunde      integer;
begin
  if uid is null then
    raise exception 'Nicht angemeldet';
  end if;
  if cost is null or cost < 1 or cost > 20 then
    raise exception 'Ungültige Kosten';
  end if;

  -- Eigene alte Einträge wegräumen, damit die Tabelle klein bleibt.
  delete from public.tmdb_usage
   where user_id = uid and minute_start < fenster - interval '2 hours';

  -- Der Abruf zählt sofort, auch wenn er abgelehnt wird: Wer hämmert, bleibt gesperrt.
  insert into public.tmdb_usage as u (user_id, minute_start, calls)
       values (uid, fenster, cost)
  on conflict (user_id, minute_start) do update set calls = u.calls + excluded.calls
    returning u.calls into in_minute;

  select coalesce(sum(calls), 0) into in_stunde
    from public.tmdb_usage
   where user_id = uid and minute_start > fenster - interval '1 hour';

  return in_minute <= max_pro_minute and in_stunde <= max_pro_stunde;
end;
$$;

revoke execute on function public.tmdb_rate_limit(integer) from public, anon;
grant  execute on function public.tmdb_rate_limit(integer) to authenticated;

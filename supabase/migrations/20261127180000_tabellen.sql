-- Filmclub · Migration 1: Tabellen
-- Gespeichert werden nur TMDB-IDs, nie Titel, Poster oder Beschreibungen.

-- Ein Profil je Mitglied. Die id ist dieselbe wie beim Login (auth.users).
-- Wird das Login-Konto gelöscht, verschwindet das Profil automatisch (on delete cascade).
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null
               check (char_length(btrim(display_name)) between 2 and 30),
  created_at   timestamptz not null default now()
);

-- Eine Bewertung je Mitglied und Film (unique). Punkte 1 bis 10.
-- user_id zeigt auf profiles (nicht direkt auf auth.users): So kann die Oberfläche
-- den Anzeigenamen in einer Abfrage mitladen, und bewerten kann nur, wer ein Profil hat.
create table public.ratings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  tmdb_id     integer not null check (tmdb_id > 0),
  score       smallint not null check (score between 1 and 10),
  comment     text check (comment is null or char_length(comment) <= 2000),
  has_spoiler boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, tmdb_id)
);

-- Filmseite: alle Bewertungen zu einem Film; Startseite: neueste zuerst.
create index ratings_tmdb_id_idx    on public.ratings (tmdb_id);
create index ratings_created_at_idx on public.ratings (created_at desc);

-- Merkliste: ein Film kann pro Mitglied nur einmal darauf stehen (Primärschlüssel).
create table public.watchlist (
  user_id  uuid not null references public.profiles (id) on delete cascade,
  tmdb_id  integer not null check (tmdb_id > 0),
  added_at timestamptz not null default now(),
  primary key (user_id, tmdb_id)
);

-- updated_at wird bei jeder Änderung vom Server gesetzt, nicht vom Browser.
-- clock_timestamp() statt now(): now() bleibt innerhalb einer Transaktion gleich.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger ratings_set_updated_at
  before update on public.ratings
  for each row execute function public.set_updated_at();

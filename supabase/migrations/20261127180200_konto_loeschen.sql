-- Filmclub · Migration 3: „Konto und alle meine Daten löschen"
--
-- Das Login-Konto (auth.users) kann ein Mitglied mit dem öffentlichen Schlüssel nicht selbst
-- löschen. Diese Funktion läuft deshalb mit den Rechten ihres Besitzers (security definer),
-- löscht aber ausschließlich die Zeile des Aufrufers: auth.uid() kommt aus dem Login-Token
-- und lässt sich vom Browser nicht fälschen. Die Fremdschlüssel (on delete cascade) entfernen
-- danach Profil, Bewertungen und Merkliste.
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Nicht angemeldet';
  end if;
  delete from auth.users where id = (select auth.uid());
end;
$$;

-- Funktionen sind standardmäßig für alle ausführbar: erst entziehen, dann gezielt vergeben.
revoke execute on function public.delete_my_account() from public, anon;
grant  execute on function public.delete_my_account() to authenticated;

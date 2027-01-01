-- Planning familial : une famille, ses membres, et des éléments (tâches, évènements, soupers…).
-- Personne ne lit quoi que ce soit sans être relié à un membre de la famille.

create table public.familles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  debut date not null default current_date
);

create table public.membres (
  id uuid primary key default gen_random_uuid(),
  famille uuid not null references public.familles on delete cascade,
  compte uuid unique references auth.users on delete set null,
  nom text not null check (length(nom) between 1 and 40),
  couleur text not null default '#2f6fdb' check (couleur ~ '^#[0-9a-fA-F]{6}$'),
  planificateur boolean not null default false,
  ordre int not null default 0,
  infos jsonb not null default '{}'
);
create index on public.membres (famille);

create table public.items (
  famille uuid not null references public.familles on delete cascade,
  id text not null check (length(id) <= 200),
  genre text not null check (genre in ('tache','affectation','demande','fait','evenement','exception','plat','avis','repas','prefs','question')),
  data jsonb not null default '{}' check (pg_column_size(data) < 16000),
  supprime boolean not null default false,
  modifie timestamptz not null default clock_timestamp(),
  primary key (famille, id)
);
create index on public.items (famille, modifie);

create table public.abonnements (
  endpoint text primary key check (endpoint like 'https://%'),
  membre uuid not null references public.membres on delete cascade,
  cles jsonb not null
);
create table public.envois (cle text primary key, le timestamptz not null default now());

create function public.horodater() returns trigger language plpgsql set search_path = '' as $$
begin new.modifie := clock_timestamp(); return new; end $$;
create trigger horodater before insert or update on public.items for each row execute function public.horodater();

-- Le membre relié au compte connecté. « security definer » évite qu'une règle se relise elle-même.
create function public.ma_famille() returns uuid language sql stable security definer set search_path = '' as
  $$ select famille from public.membres where compte = auth.uid() $$;
create function public.mon_membre() returns uuid language sql stable security definer set search_path = '' as
  $$ select id from public.membres where compte = auth.uid() $$;
create function public.je_planifie() returns boolean language sql stable security definer set search_path = '' as
  $$ select coalesce((select planificateur from public.membres where compte = auth.uid()), false) $$;

alter table public.familles enable row level security;
alter table public.membres enable row level security;
alter table public.items enable row level security;
alter table public.abonnements enable row level security;
alter table public.envois enable row level security;

revoke all on public.familles, public.membres, public.items, public.abonnements, public.envois from anon, authenticated;
grant select on public.familles, public.membres, public.items to authenticated;
grant insert (famille, nom, couleur, planificateur, ordre, infos) on public.membres to authenticated;
grant update (nom, couleur, planificateur, ordre, infos) on public.membres to authenticated;
grant insert, update on public.items to authenticated;
grant select, insert, update, delete on public.abonnements to authenticated;
grant all on public.familles, public.membres, public.items, public.abonnements, public.envois to service_role;

create policy lire on public.familles for select to authenticated using (id = (select public.ma_famille()));
create policy lire on public.membres for select to authenticated using (famille = (select public.ma_famille()));
create policy ajouter on public.membres for insert to authenticated
  with check (famille = (select public.ma_famille()) and (select public.je_planifie()));
create policy modifier on public.membres for update to authenticated
  using (famille = (select public.ma_famille()) and (select public.je_planifie()))
  with check (famille = (select public.ma_famille()));

-- Les planificateurs écrivent tout. Les autres ne créent ni tâche ni attribution,
-- et ne valident, n'aiment ou ne règlent que pour eux-mêmes.
create function public.peut_ecrire(genre text, id text, data jsonb) returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when genre in ('avis', 'prefs') then data->>'membre' = public.mon_membre()::text and id like genre || ':%' || public.mon_membre()::text
    when public.je_planifie() then true
    when genre in ('tache', 'affectation') then false
    when genre = 'fait' then data->>'membre' = public.mon_membre()::text
    else true end
$$;
create policy lire on public.items for select to authenticated using (famille = (select public.ma_famille()));
create policy ajouter on public.items for insert to authenticated
  with check (famille = (select public.ma_famille()) and public.peut_ecrire(genre, id, data));
create policy modifier on public.items for update to authenticated
  using (famille = (select public.ma_famille()) and public.peut_ecrire(genre, id, data))
  with check (famille = (select public.ma_famille()) and public.peut_ecrire(genre, id, data));

create policy les_miens on public.abonnements for all to authenticated
  using (membre = (select public.mon_membre())) with check (membre = (select public.mon_membre()));

-- Créer la famille. Le compte qui la crée devient le premier membre, planificateur.
create function public.creer_famille(noms jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare f public.familles; m jsonb; i int := 0;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if exists (select 1 from public.membres where compte = auth.uid()) then raise exception 'Ce compte a déjà une famille'; end if;
  if jsonb_typeof(noms) <> 'array' or jsonb_array_length(noms) not between 1 and 12 then raise exception 'Liste de membres invalide'; end if;
  insert into public.familles default values returning * into f;
  for m in select * from jsonb_array_elements(noms) loop
    insert into public.membres (famille, compte, nom, couleur, planificateur, ordre, infos)
    values (f.id, case when i = 0 then auth.uid() end, m->>'nom', coalesce(m->>'couleur', '#2f6fdb'),
      i = 0 or coalesce((m->>'planificateur')::boolean, false), i, coalesce(m->'infos', '{}'));
    i := i + 1;
  end loop;
  return f.code;
end $$;

-- Rejoindre avec le code : voir les prénoms encore libres, puis choisir le sien.
create function public.membres_libres(code_famille text) returns table (id uuid, nom text, couleur text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.nom, m.couleur from public.membres m join public.familles f on f.id = m.famille
  where f.code = upper(trim(code_famille)) and m.compte is null and auth.uid() is not null order by m.ordre
$$;
create function public.rejoindre(code_famille text, qui uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  update public.membres m set compte = auth.uid() from public.familles f
  where m.id = qui and m.compte is null and f.id = m.famille and f.code = upper(trim(code_famille));
  if not found then raise exception 'Code inconnu ou prénom déjà pris'; end if;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.ma_famille(), public.mon_membre(), public.je_planifie(), public.peut_ecrire(text, text, jsonb),
  public.creer_famille(jsonb), public.membres_libres(text), public.rejoindre(text, uuid) to authenticated;

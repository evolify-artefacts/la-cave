-- La Cave : base de données. À coller une fois dans Supabase > SQL Editor > Run.
-- Chaque groupe est étanche : on ne lit et n'écrit que dans les groupes dont on est membre.
-- Toutes les écritures passent par des fonctions qui vérifient les règles (votes, délais, auteur).

create extension if not exists pgcrypto with schema extensions;

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  code text not null unique,
  owner uuid not null,
  created_at timestamptz not null default now()
);
create table public.group_users (
  group_id uuid not null references public.groups(id) on delete cascade,
  uid uuid not null,
  joined_at timestamptz not null default now(),
  primary key (group_id, uid)
);
create index on public.group_users (uid);
create table public.docs (
  group_id uuid not null references public.groups(id) on delete cascade,
  coll text not null,
  id text not null,
  data jsonb not null,
  by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (group_id, coll, id)
);

create function public.is_member(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_users u where u.group_id = g and u.uid = auth.uid())
$$;

alter table public.groups enable row level security;
alter table public.group_users enable row level security;
alter table public.docs enable row level security;
create policy "membres" on public.groups for select to authenticated using (public.is_member(id));
create policy "membres" on public.group_users for select to authenticated using (public.is_member(group_id));
create policy "membres" on public.docs for select to authenticated using (public.is_member(group_id));
revoke all on public.groups, public.group_users, public.docs from anon, authenticated;
grant select on public.groups, public.group_users, public.docs to authenticated;

-- Code d'invitation : 12 caractères au hasard, sans lettres ambiguës.
create function public.lc_code() returns text
language plpgsql volatile set search_path = '' as $$
declare a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea := extensions.gen_random_bytes(12); r text := '';
begin
  for i in 0..11 loop r := r || substr(a, 1 + get_byte(b, i) % 31, 1); end loop;
  return r;
end $$;

create function public.create_group(p_name text) returns public.groups
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); g public.groups;
begin
  if u is null then raise exception 'signed_out'; end if;
  if (select count(*) from public.groups where owner = u) >= 10 then raise exception 'too_many_groups'; end if;
  insert into public.groups (name, code, owner) values (trim(p_name), public.lc_code(), u) returning * into g;
  insert into public.group_users (group_id, uid) values (g.id, u);
  return g;
end $$;

create function public.join_group(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); g uuid;
begin
  if u is null then raise exception 'signed_out'; end if;
  select id into g from public.groups where code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));
  if g is null then raise exception 'bad_code'; end if;
  if (select count(*) from public.group_users where group_id = g) >= 60 then raise exception 'group_full'; end if;
  insert into public.group_users (group_id, uid) values (g, u) on conflict do nothing;
  return g;
end $$;

-- Le créateur peut changer le code (l'ancien lien ne marche plus).
create function public.new_code(g uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c text := public.lc_code();
begin
  update public.groups set code = c where id = g and owner = auth.uid();
  if not found then raise exception 'not_owner'; end if;
  return c;
end $$;

-- Le créateur libère un nom (téléphone perdu) ou sort quelqu'un du groupe.
create function public.free_member(g uuid, u uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.groups where id = g and owner = auth.uid()) then raise exception 'not_owner'; end if;
  update public.docs set data = '{"p":null}', updated_at = now() where group_id = g and coll = 'members' and id = u::text;
  if u <> auth.uid() then delete from public.group_users where group_id = g and uid = u; end if;
end $$;

create function public.lc_merge(a jsonb, b jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb;
begin
  if jsonb_typeof(b) <> 'object' then return b; end if;
  if a is null or jsonb_typeof(a) <> 'object' then a := '{}'; end if;
  for k, v in select * from jsonb_each(b) loop a := jsonb_set(a, array[k], public.lc_merge(a -> k, v), true); end loop;
  return a;
end $$;

-- Votants : les membres qui ont choisi leur nom, sauf l'auteur de la demande.
create function public.lc_voters(g uuid, except_uid text) returns setof text
language sql stable security definer set search_path = '' as $$
  select d.id from public.docs d join public.group_users m on m.group_id = d.group_id and m.uid::text = d.id
  where d.group_id = g and d.coll = 'members' and d.data ->> 'p' is not null and d.id <> except_uid
$$;
create function public.lc_tally(g uuid, pid text, author text, v int) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.docs d where d.group_id = g and d.coll = 'votes'
    and d.id in (select public.lc_voters(g, author)) and d.data -> pid = to_jsonb(v)
$$;

create function public.write_doc(g uuid, c text, i text, d jsonb, part boolean, via text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u text := auth.uid()::text; o public.docs; n jsonb; p jsonb; free boolean := false;
  pl text; box text; k text; e jsonb; old jsonb; y int; need int;
begin
  if u is null or not public.is_member(g) then raise exception 'not_member'; end if;
  if c not in ('players','sessions','payments','proposals','votes','members','photos','resume') then raise exception 'bad_path'; end if;
  if i !~ '^[A-Za-z0-9_-]{1,64}$' or jsonb_typeof(d) <> 'object' or length(d::text) > 200000 then raise exception 'bad_data'; end if;
  perform pg_advisory_xact_lock(hashtextextended(g::text, 0));
  select * into o from public.docs where group_id = g and coll = c and id = i for update;
  if part and o.id is null then raise exception 'missing'; end if;
  if o.id is null and (select count(*) from public.docs where group_id = g) >= 10000 then raise exception 'group_full'; end if;
  n := case when part then public.lc_merge(o.data, d) else d end;
  if length(n::text) > 400000 then raise exception 'bad_data'; end if;

  if via is not null then
    select data into p from public.docs where group_id = g and coll = 'proposals' and id = via for update;
    if p ->> 'path' = c || '/' || i and p -> 'patch' = d and part then
      if p ->> 'st' = 'ok' then return; end if;
      need := greatest(1, least(2, (select count(*) from public.lc_voters(g, p ->> 'by'))));
      free := p ->> 'st' = 'wait' and public.lc_tally(g, via, p ->> 'by', 1) >= need;
    end if;
    if not free then raise exception 'needs_votes'; end if;
  elsif not exists (select 1 from public.lc_voters(g, u)) then
    free := true;  -- seul inscrit : rien à faire valider
  end if;

  if c in ('votes','members') and i <> u then raise exception 'not_yours'; end if;
  if c = 'members' and d ->> 'p' is not null and exists (select 1 from public.docs x where x.group_id = g and x.coll = 'members' and x.id <> u and x.data ->> 'p' = d ->> 'p') then raise exception 'name_taken'; end if;

  if c = 'proposals' then
    if o.id is null then
      if d ->> 'path' !~ '^(sessions|payments|players|photos)/[A-Za-z0-9_-]{1,64}$' or jsonb_typeof(d -> 'patch') is distinct from 'object' then raise exception 'bad_data'; end if;
      n := d || jsonb_build_object('by', u, 'st', 'wait', 'need', greatest(1, least(2, (select count(*) from public.lc_voters(g, u)))));
    else
      if not part or exists (select 1 from jsonb_object_keys(d) q where q not in ('st','doneT')) then raise exception 'bad_data'; end if;
      if o.data ->> 'st' <> 'wait' then return; end if;
      need := (o.data ->> 'need')::int;
      if not ((d ->> 'st' = 'off' and o.data ->> 'by' = u) or (d ->> 'st' = 'no' and public.lc_tally(g, i, o.data ->> 'by', -1) >= need)) then raise exception 'needs_votes'; end if;
    end if;

  elsif c = 'sessions' then
    if o.id is null then
      if d ->> 'status' <> 'live' or d ->> 'by' is distinct from u then raise exception 'bad_data'; end if;
    elsif not free then
      if not part or o.data ->> 'status' <> 'live' or n ->> 'status' not in ('live','closed') or d ? 'cave' or d ? 'chips' or d ? 'type' or d ? 'pay' then raise exception 'needs_votes'; end if;
      if d ? 'players' and jsonb_typeof(d -> 'players') <> 'object' then raise exception 'bad_data'; end if;
      for pl in select jsonb_object_keys(coalesce(d -> 'players', '{}')) loop
        -- on ne peut pas effacer un joueur ni ses caves d'un coup
        if jsonb_typeof(d #> array['players',pl]) <> 'object' or coalesce(jsonb_typeof(d #> array['players',pl,'x']), 'null') <> 'null' then raise exception 'needs_votes'; end if;
        foreach box in array array['buys','outs','bu'] loop
          if coalesce(jsonb_typeof(d #> array['players',pl,box]), 'object') <> 'object' then raise exception 'needs_votes'; end if;
          for k, e in select * from jsonb_each(case when jsonb_typeof(d #> array['players',pl,box]) = 'object' then d #> array['players',pl,box] else '{}' end) loop
            old := o.data #> array['players',pl,box,k];
            if old is null or jsonb_typeof(old) = 'null' then
              if e ->> 'by' is distinct from u then raise exception 'not_yours'; end if;
            -- une cave notée ne change plus : on peut seulement annuler la sienne, dans les 2 minutes
            elsif e - 'x' <> '{}'::jsonb or old ->> 'by' is distinct from u or extract(epoch from now()) * 1000 - (old ->> 't')::numeric > 150000 then raise exception 'needs_votes';
            end if;
          end loop;
        end loop;
      end loop;
    end if;

  elsif c in ('payments','photos') then
    if o.id is null then
      if d ->> 'by' is distinct from u then raise exception 'not_yours'; end if;
      if c = 'payments' and (jsonb_typeof(d -> 'c') is distinct from 'number' or (d ->> 'c')::numeric <= 0 or d ->> 'f' = d ->> 't') then raise exception 'bad_data'; end if;
    elsif not free and (not part or d - 'x' <> '{}'::jsonb or o."by"::text <> u or o.created_at < now() - interval '150 seconds') then raise exception 'needs_votes';
    end if;

  elsif c = 'players' and o.id is not null and not free then
    if d ? 'off' then raise exception 'needs_votes'; end if;
    if exists (select 1 from public.docs x where x.group_id = g and x.coll = 'members' and x.id <> u and x.data ->> 'p' = i) then raise exception 'not_yours'; end if;
  end if;

  insert into public.docs (group_id, coll, id, data, by) values (g, c, i, n, u::uuid)
    on conflict (group_id, coll, id) do update set data = excluded.data, updated_at = now();
  if via is not null then
    update public.docs set data = data || jsonb_build_object('st', 'ok', 'doneT', floor(extract(epoch from now()) * 1000)), updated_at = now() where group_id = g and coll = 'proposals' and id = via;
  end if;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.is_member(uuid), public.create_group(text), public.join_group(text), public.new_code(uuid), public.free_member(uuid, uuid), public.write_doc(uuid, text, text, jsonb, boolean, text) to authenticated;
revoke execute on function public.lc_code(), public.lc_merge(jsonb, jsonb), public.lc_voters(uuid, text), public.lc_tally(uuid, text, text, int) from authenticated;

-- Temps réel (respecte les règles de lecture ci-dessus)
alter publication supabase_realtime add table public.docs;

-- Photos : dossier privé par groupe
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('photos', 'photos', false, 5242880, array['image/jpeg']) on conflict (id) do nothing;
create policy "photos lire" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and exists (select 1 from public.group_users m where m.uid = auth.uid() and m.group_id::text = (storage.foldername(name))[1]));
create policy "photos ajouter" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and exists (select 1 from public.group_users m where m.uid = auth.uid() and m.group_id::text = (storage.foldername(name))[1]));

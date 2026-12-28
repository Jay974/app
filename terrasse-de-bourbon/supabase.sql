-- La Terrasse de Bourbon · base de réservations (Supabase)
-- À coller une seule fois dans Supabase > SQL Editor > New query > Run.
--
-- Principe :
--   • Le public n'accède jamais directement aux tables. Il passe par trois fonctions :
--     submit_reservation (envoyer une demande), reservation_status (suivre sa demande
--     avec son jeton secret) et cancel_reservation (l'annuler).
--   • Seuls les comptes listés dans la table staff lisent et modifient les réservations.

create extension if not exists pgcrypto;

-- ── Tables ─────────────────────────────────────────────────
create table if not exists public.staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.reservations (
  id           uuid primary key default gen_random_uuid(),
  access_token uuid not null unique default gen_random_uuid(),   -- lien de suivi du client
  name         text not null check (char_length(name) between 1 and 80),
  tel          text check (char_length(tel) <= 30),
  guests       int  not null check (guests between 1 and 40),
  date         date not null,
  time         text not null check (time ~ '^[0-2][0-9]h[0-5][0-9]$'),
  zone         text not null default '' check (zone in ('', 'int', 'ext', 'ter', 'rof')),
  notes        text check (char_length(notes) <= 500),
  table_id     text not null default '',
  status       text not null default 'pending' check (status in ('pending', 'confirmed', 'declined', 'cancelled')),
  src          text not null default 'web' check (src in ('web', 'staff', 'scan')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.reservations add column if not exists marketing_opt_in boolean not null default false;
alter table public.reservations add column if not exists email text;          -- facultatif : confirmation par e-mail
alter table public.reservations add column if not exists client_push jsonb;   -- notification sur l'appareil du client, s'il l'a activée
alter table public.reservations add column if not exists cancelled_by text check (cancelled_by in ('client', 'staff'));   -- qui a annulé
alter table public.reservations add column if not exists cancelled_at timestamptz;
alter table public.reservations add column if not exists modified_at timestamptz;   -- dernière modification par le client
alter table public.reservations add column if not exists modif_count int not null default 0;
alter table public.reservations add column if not exists previous jsonb;           -- créneau avant la dernière modification
alter table public.reservations add column if not exists joined_tables text[] not null default '{}';   -- tables jumelées à table_id (grand groupe)
alter table public.reservations add column if not exists device_id text;   -- identifiant anonyme de l'appareil du client (limite anti-abus)
alter table public.reservations add column if not exists ip_hash text;     -- empreinte de la connexion (jamais l'adresse IP elle-même)
create index if not exists reservations_device_idx on public.reservations (device_id) where device_id is not null;
create index if not exists reservations_ip_idx on public.reservations (ip_hash, created_at) where ip_hash is not null;
create index if not exists reservations_date_idx   on public.reservations (date);
create index if not exists reservations_status_idx on public.reservations (status);

create table if not exists public.occupancy (          -- tables marquées occupées à la main
  key        text primary key,                          -- ex. 2026-11-06_soir
  tables     jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

drop trigger if exists reservations_touch on public.reservations;
create trigger reservations_touch before update on public.reservations
  for each row execute function public.touch_updated_at();
drop trigger if exists occupancy_touch on public.occupancy;
create trigger occupancy_touch before update on public.occupancy
  for each row execute function public.touch_updated_at();

-- ── Accès équipe ───────────────────────────────────────────
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where user_id = auth.uid());
$$;

alter table public.staff        enable row level security;
alter table public.reservations enable row level security;
alter table public.occupancy    enable row level security;

drop policy if exists staff_read_self on public.staff;
create policy staff_read_self on public.staff for select to authenticated using (user_id = auth.uid());

drop policy if exists staff_reservations on public.reservations;
create policy staff_reservations on public.reservations for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

drop policy if exists staff_occupancy on public.occupancy;
create policy staff_occupancy on public.occupancy for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- ── Limite par appareil (tant qu'il n'y a pas de comptes clients) ──
-- Réglages privés : sel servant à rendre l'empreinte de connexion non réversible.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.config (key text primary key, value text not null);
insert into private.config (key, value) values ('ip_salt', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

-- Appareils bloqués par l'équipe. La connexion (empreinte IP) n'est bloquée que 24 h :
-- une même connexion 4G ou Wi-Fi peut être partagée par d'autres clients.
create table if not exists public.blocked_devices (
  device_id  text primary key,
  ip_hash    text,
  ip_until   timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
alter table public.blocked_devices enable row level security;
drop policy if exists staff_blocked_devices on public.blocked_devices;
create policy staff_blocked_devices on public.blocked_devices for select to authenticated using (public.is_staff());

-- Empreinte de la connexion du client (adresse IP salée puis hachée ; l'adresse n'est jamais conservée).
create or replace function private.client_ip_hash() returns text
language plpgsql stable security definer set search_path = public, private, extensions as $$
declare v_h json; v_ip text;
begin
  begin v_h := current_setting('request.headers', true)::json; exception when others then return null; end;
  v_ip := coalesce(nullif(v_h->>'cf-connecting-ip', ''), nullif(trim(split_part(coalesce(v_h->>'x-forwarded-for', ''), ',', 1)), ''));
  if v_ip is null then return null; end if;
  return encode(digest(v_ip || (select value from private.config where key = 'ip_salt'), 'sha256'), 'hex');
end $$;

-- ── Fonctions publiques (page client) ──────────────────────
drop function if exists public.submit_reservation(text, text, int, date, text, text, text);
drop function if exists public.submit_reservation(text, text, int, date, text, text, text, boolean);
drop function if exists public.submit_reservation(text, text, int, date, text, text, text, boolean, text);
create or replace function public.submit_reservation(
  p_name text, p_tel text, p_guests int, p_date date, p_time text, p_zone text, p_notes text, p_opt_in boolean default false, p_email text default null,
  p_device text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_today  date := (now() at time zone 'Indian/Reunion')::date;
  v_out    json;
  v_svc    text;
  v_closed jsonb;
  v_device text := nullif(left(regexp_replace(coalesce(p_device, ''), '[^A-Za-z0-9-]', '', 'g'), 64), '');
  v_ip     text := private.client_ip_hash();
begin
  -- Champs obligatoires : nom, téléphone joignable, nombre de personnes, date et heure.
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'nom_requis'; end if;
  if length(regexp_replace(coalesce(p_tel, ''), '[^0-9]', '', 'g')) not between 9 and 15 then raise exception 'tel_requis'; end if;
  if p_guests is null or p_guests < 1 then raise exception 'personnes_requis'; end if;
  if p_date is null or p_time is null then raise exception 'creneau_requis'; end if;
  if nullif(trim(p_email), '') is not null and (char_length(trim(p_email)) > 120 or trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'email_invalide'; end if;
  if p_date < v_today or p_date > v_today + 180 then
    raise exception 'date_invalide';
  end if;
  -- Jours de fermeture par service, réglés dans le hub (Réglages > Services et horaires).
  v_svc := case when split_part(p_time, 'h', 1)::int < 16 then 'midi' when split_part(p_time, 'h', 1)::int < 19 then 'hh' else 'soir' end;
  select coalesce(data->'closed', '{"hh":[0],"soir":[0]}'::jsonb) into v_closed from settings where id = 1;
  if coalesce(v_closed, '{"hh":[0],"soir":[0]}'::jsonb)->v_svc @> to_jsonb(extract(dow from p_date)::int) then
    raise exception 'service_ferme';
  end if;
  -- Garde-fous contre les envois en rafale.
  if nullif(trim(p_tel), '') is not null and (
    select count(*) from reservations
    where tel = trim(p_tel) and status = 'pending' and created_at > now() - interval '1 hour'
  ) >= 3 then
    raise exception 'trop_de_demandes';
  end if;
  if (select count(*) from reservations where src = 'web' and created_at > now() - interval '10 minutes') >= 40 then
    raise exception 'trop_de_demandes';
  end if;
  -- Appareil bloqué par l'équipe (ou sa connexion, pendant 24 h).
  if exists (select 1 from blocked_devices
             where (v_device is not null and device_id = v_device) or (v_ip is not null and ip_hash = v_ip and ip_until > now())) then
    raise exception 'appareil_bloque';
  end if;
  -- Par appareil : 2 demandes en attente à venir au maximum, 4 demandes par 24 h.
  if v_device is not null and (
       (select count(*) from reservations where device_id = v_device and status = 'pending' and date >= v_today) >= 2
    or (select count(*) from reservations where device_id = v_device and created_at > now() - interval '24 hours') >= 4) then
    raise exception 'limite_appareil';
  end if;
  -- Par connexion (navigation privée, navigateur vidé) : 6 demandes par heure, 12 par 24 h.
  if v_ip is not null and (
       (select count(*) from reservations where ip_hash = v_ip and created_at > now() - interval '1 hour') >= 6
    or (select count(*) from reservations where ip_hash = v_ip and created_at > now() - interval '24 hours') >= 12) then
    raise exception 'limite_appareil';
  end if;

  insert into reservations (name, tel, guests, date, time, zone, notes, src, status, marketing_opt_in, email, device_id, ip_hash)
  values (trim(p_name), nullif(trim(p_tel), ''), p_guests, p_date, p_time,
          coalesce(p_zone, ''), nullif(trim(p_notes), ''), 'web', 'pending', coalesce(p_opt_in, false), lower(nullif(trim(p_email), '')),
          v_device, v_ip)
  returning json_build_object('id', id, 'token', access_token) into v_out;
  return v_out;
end $$;

create or replace function public.reservation_status(p_token uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('name', name, 'guests', guests, 'date', date, 'time', time,
                           'zone', zone, 'notes', notes, 'tel', tel, 'status', status, 'updated_at', updated_at,
                           'has_email', email is not null, 'has_push', client_push is not null,
                           'modif_left', greatest(0, 3 - modif_count), 'previous', previous)
  from reservations where access_token = p_token;
$$;

-- Le client active les notifications sur son appareil depuis sa page de suivi (jeton secret = sa réservation).
create or replace function public.save_client_push(p_token uuid, p_sub jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_sub->>'endpoint' is null or char_length(p_sub::text) > 4000 then raise exception 'abonnement_invalide'; end if;
  update reservations set client_push = p_sub where access_token = p_token and status in ('pending', 'confirmed');
  return found;
end $$;
grant execute on function public.save_client_push(uuid, jsonb) to anon, authenticated;

-- Heure de la réservation (heure de La Réunion).
create or replace function public.resa_at(p_date date, p_time text) returns timestamptz
language sql stable set search_path = public as $$
  select (p_date + make_time(split_part(p_time, 'h', 1)::int, coalesce(nullif(split_part(p_time, 'h', 2), ''), '0')::int, 0))
         at time zone 'Indian/Reunion'
$$;

-- Le client peut annuler en ligne jusqu'à l'heure de sa réservation ; ensuite, il appelle le restaurant.
create or replace function public.cancel_reservation(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
declare v_r reservations;
begin
  select * into v_r from reservations where access_token = p_token;
  if not found or v_r.status not in ('pending', 'confirmed') then return null; end if;
  if now() >= public.resa_at(v_r.date, v_r.time) then raise exception 'trop_tard'; end if;
  update reservations set status = 'cancelled', cancelled_by = 'client' where id = v_r.id;
  return json_build_object('status', 'cancelled');
end $$;

-- Le client modifie sa réservation (jour, heure, personnes, notes) jusqu'à l'heure prévue, 3 fois au plus.
-- Un changement de créneau ou de nombre de personnes la remet en attente : l'équipe reconfirme et replace.
create or replace function public.modify_reservation(p_token uuid, p_date date, p_time text, p_guests int, p_notes text) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_r reservations; v_today date := (now() at time zone 'Indian/Reunion')::date; v_svc text; v_closed jsonb; v_slot boolean;
begin
  select * into v_r from reservations where access_token = p_token for update;
  if not found or v_r.status not in ('pending', 'confirmed') then raise exception 'non_modifiable'; end if;
  if now() >= public.resa_at(v_r.date, v_r.time) then raise exception 'trop_tard'; end if;
  if v_r.modif_count >= 3 then raise exception 'trop_de_modifs'; end if;
  if p_guests is null or p_guests < 1 or p_guests > 40 then raise exception 'personnes_requis'; end if;
  if p_date is null or p_time is null or p_time !~ '^[0-2][0-9]h[0-5][0-9]$' then raise exception 'creneau_requis'; end if;
  if p_date < v_today or p_date > v_today + 180 or public.resa_at(p_date, p_time) <= now() then raise exception 'date_invalide'; end if;
  v_svc := case when split_part(p_time, 'h', 1)::int < 16 then 'midi' when split_part(p_time, 'h', 1)::int < 19 then 'hh' else 'soir' end;
  select coalesce(data->'closed', '{"hh":[0],"soir":[0]}'::jsonb) into v_closed from settings where id = 1;
  if coalesce(v_closed, '{"hh":[0],"soir":[0]}'::jsonb)->v_svc @> to_jsonb(extract(dow from p_date)::int) then raise exception 'service_ferme'; end if;
  v_slot := p_date <> v_r.date or p_time <> v_r.time or p_guests <> v_r.guests;
  if not v_slot and coalesce(nullif(trim(p_notes), ''), '') = coalesce(v_r.notes, '') then return json_build_object('status', v_r.status, 'changed', false); end if;
  update reservations set
    date = p_date, time = p_time, guests = p_guests, notes = left(nullif(trim(p_notes), ''), 500),
    status = case when v_slot then 'pending' else status end,
    table_id = case when v_slot then '' else table_id end,
    joined_tables = case when v_slot then '{}' else joined_tables end,
    previous = case when v_slot then jsonb_build_object('date', v_r.date, 'time', v_r.time, 'guests', v_r.guests, 'status', v_r.status, 'table', v_r.table_id) else previous end,
    modified_at = now(), modif_count = modif_count + 1
  where id = v_r.id;
  return json_build_object('status', case when v_slot then 'pending' else v_r.status end, 'changed', true);
end $$;
grant execute on function public.modify_reservation(uuid, date, text, int, text) to anon, authenticated;

-- Date et auteur de l'annulation ; effacés si la réservation est réactivée.
create or replace function public.track_cancel() returns trigger
language plpgsql as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    new.cancelled_at := now();
    new.cancelled_by := coalesce(new.cancelled_by, 'staff');
  elsif new.status <> 'cancelled' then
    new.cancelled_at := null; new.cancelled_by := null;
  end if;
  return new;
end $$;
drop trigger if exists reservations_track_cancel on public.reservations;
create trigger reservations_track_cancel before update on public.reservations
  for each row execute function public.track_cancel();

grant execute on function public.submit_reservation(text, text, int, date, text, text, text, boolean, text, text) to anon, authenticated;

-- Équipe : bloquer l'appareil d'une demande (et refuser ses demandes en attente), ou le débloquer.
create or replace function public.block_device(p_resa uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_r reservations; n int;
begin
  if not public.is_staff() then raise exception 'non_autorise'; end if;
  select * into v_r from reservations where id = p_resa;
  if v_r.device_id is null and v_r.ip_hash is null then raise exception 'appareil_inconnu'; end if;
  insert into blocked_devices (device_id, ip_hash, ip_until)
  values (coalesce(v_r.device_id, 'ip:' || v_r.ip_hash), v_r.ip_hash, case when v_r.ip_hash is not null then now() + interval '24 hours' end)
  on conflict (device_id) do update set ip_hash = excluded.ip_hash, ip_until = excluded.ip_until, created_at = now(), created_by = auth.uid();
  update reservations set status = 'declined'
  where status = 'pending' and ((v_r.device_id is not null and device_id = v_r.device_id) or (v_r.device_id is null and ip_hash = v_r.ip_hash));
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.unblock_device(p_resa uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_r reservations;
begin
  if not public.is_staff() then raise exception 'non_autorise'; end if;
  select * into v_r from reservations where id = p_resa;
  delete from blocked_devices where device_id = coalesce(v_r.device_id, 'ip:' || v_r.ip_hash);
end $$;
revoke all on function public.block_device(uuid) from public, anon;
revoke all on function public.unblock_device(uuid) from public, anon;
grant execute on function public.block_device(uuid) to authenticated;
grant execute on function public.unblock_device(uuid) to authenticated;
grant execute on function public.reservation_status(uuid) to anon, authenticated;
grant execute on function public.cancel_reservation(uuid) to anon, authenticated;
grant execute on function public.is_staff() to authenticated;

-- ── Fichier clients (base de la fidélité et des offres) ───
-- Chaque réservation avec un téléphone crée ou met à jour la fiche du client, identifiée par son numéro.
-- marketing_opt_in : le client a accepté de recevoir les offres (obligatoire avant toute prospection).
create or replace function public.norm_phone(p text) returns text
language sql immutable as $$
  select case
    when d = '' then null
    when d like '00%' then nullif(substr(d, 3), '')
    when length(d) = 10 and d like '0%' then
      (case when substr(d, 1, 4) in ('0692', '0693', '0262', '0263', '0639') then '262' else '33' end) || substr(d, 2)
    when length(d) = 9 and (d like '692%' or d like '693%' or d like '262%') then '262' || d
    when length(d) >= 11 then d
    else null end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x
$$;

create table if not exists public.customers (
  id               uuid primary key default gen_random_uuid(),
  phone            text not null unique,              -- format international, ex. 262692123456
  name             text not null,
  email            text,
  marketing_opt_in boolean not null default false,
  opt_in_at        timestamptz,
  opt_out_at       timestamptz,
  requests         int not null default 0,            -- demandes et réservations enregistrées
  visits           int not null default 0,            -- réservations confirmées
  first_seen       timestamptz not null default now(),
  last_seen        timestamptz not null default now(),
  notes            text,
  auth_user_id     uuid unique references auth.users(id) on delete set null   -- futur compte client
);
alter table public.customers add column if not exists visits_extra int not null default 0;   -- visites en salle sans réservation (fidélité)
alter table public.customers add column if not exists rewards_used int not null default 0;   -- récompenses fidélité déjà offertes
alter table public.reservations add column if not exists customer_id uuid references public.customers(id) on delete set null;
create index if not exists reservations_customer_idx on public.reservations (customer_id);

alter table public.customers enable row level security;
-- L'équipe lit et modifie les fiches ; la suppression est réservée aux administrateurs (plus bas, avec les rôles).
drop policy if exists staff_customers on public.customers;
drop policy if exists staff_customers_read on public.customers;
create policy staff_customers_read on public.customers for select to authenticated using (public.is_staff());
drop policy if exists staff_customers_update on public.customers;
create policy staff_customers_update on public.customers for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

create or replace function public.link_customer() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_phone text := public.norm_phone(new.tel); v_id uuid;
begin
  if v_phone is null then return new; end if;
  insert into customers (phone, name, email, marketing_opt_in, opt_in_at, requests, visits)
  values (v_phone, new.name, new.email, new.marketing_opt_in, case when new.marketing_opt_in then now() end, 1,
          case when new.status = 'confirmed' then 1 else 0 end)
  on conflict (phone) do update set
    name = excluded.name,
    email = coalesce(excluded.email, customers.email),
    requests = customers.requests + 1,
    visits = customers.visits + excluded.visits,
    last_seen = now(),
    marketing_opt_in = customers.marketing_opt_in or excluded.marketing_opt_in,
    opt_in_at = case when excluded.marketing_opt_in and not customers.marketing_opt_in then now() else customers.opt_in_at end
  returning id into v_id;
  new.customer_id := v_id;
  return new;
end $$;
drop trigger if exists reservations_link_customer on public.reservations;
create trigger reservations_link_customer before insert on public.reservations
  for each row execute function public.link_customer();

create or replace function public.customer_visits() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.customer_id is not null and old.status is distinct from new.status then
    update customers set visits = greatest(0, visits
      + (case when new.status = 'confirmed' then 1 else 0 end)
      - (case when old.status = 'confirmed' then 1 else 0 end))
    where id = new.customer_id;
  end if;
  return new;
end $$;
drop trigger if exists reservations_customer_visits on public.reservations;
create trigger reservations_customer_visits after update of status on public.reservations
  for each row execute function public.customer_visits();

-- Reprise des réservations déjà enregistrées (sans effet si déjà faite).
insert into public.customers (phone, name, requests, visits, first_seen, last_seen)
select public.norm_phone(tel), (array_agg(name order by created_at desc))[1], count(*),
       count(*) filter (where status = 'confirmed'), min(created_at), max(created_at)
from public.reservations
where customer_id is null and public.norm_phone(tel) is not null
group by 1
on conflict (phone) do nothing;
update public.reservations r set customer_id = c.id
from public.customers c
where r.customer_id is null and c.phone = public.norm_phone(r.tel);

-- Fidélité vue par le client, depuis sa page de suivi (jeton secret d'une de ses réservations) :
-- visites honorées (réservations confirmées dont l'heure est passée) + visites en salle, récompenses déjà offertes.
create or replace function public.loyalty_status(p_token uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'visits', (select count(*) from reservations r2 where r2.customer_id = c.id and r2.status = 'confirmed' and public.resa_at(r2.date, r2.time) < now()) + c.visits_extra,
    'rewards_used', c.rewards_used)
  from reservations r join customers c on c.id = r.customer_id
  where r.access_token = p_token;
$$;
grant execute on function public.loyalty_status(uuid) to anon, authenticated;

-- ── Rôles de l'équipe ──────────────────────────────────────
-- admin : réglages du restaurant et gestion de l'équipe ; staff : réservations, clients et carte.
-- manager (responsable de secteur) : comme staff, et gère le stock de son espace (produits, jauges, alertes).
alter table public.staff add column if not exists role text not null default 'staff';
alter table public.staff add column if not exists display_name text;
alter table public.staff drop constraint if exists staff_role_check;   -- recréée avec le rôle manager
alter table public.staff add constraint staff_role_check check (role in ('admin', 'manager', 'staff'));
-- Espace de chaque membre : salle, cuisine ou bar (onglet Tâches et rappels). Les administrateurs voient tous les espaces.
alter table public.staff add column if not exists team text not null default 'salle';
alter table public.staff drop constraint if exists staff_team_check;   -- recréée avec l'espace bar
alter table public.staff add constraint staff_team_check check (team in ('salle', 'cuisine', 'bar'));
-- Le premier compte ajouté devient administrateur s'il n'y en a encore aucun.
update public.staff set role = 'admin'
where not exists (select 1 from public.staff where role = 'admin')
  and user_id = (select user_id from public.staff order by created_at limit 1);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where user_id = auth.uid() and role = 'admin');
$$;

drop function if exists public.list_staff();   -- colonne team ajoutée au résultat
create function public.list_staff()
returns table (user_id uuid, email text, role text, display_name text, created_at timestamptz, is_me boolean, team text)
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_staff() then raise exception 'non_autorise'; end if;
  return query
    select s.user_id, u.email::text, s.role, s.display_name, s.created_at, s.user_id = auth.uid(), s.team
    from public.staff s join auth.users u on u.id = s.user_id
    order by s.created_at;
end $$;

drop function if exists public.add_staff(text, text);   -- remplacée par la version avec l'espace
create or replace function public.add_staff(p_email text, p_role text default 'staff', p_team text default 'salle') returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'non_autorise'; end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'compte_introuvable'; end if;
  insert into public.staff (user_id, role, team) values (v_id, coalesce(p_role, 'staff'), coalesce(p_team, 'salle'))
  on conflict (user_id) do update set role = excluded.role, team = excluded.team;
end $$;

create or replace function public.set_staff_team(p_user uuid, p_team text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'non_autorise'; end if;
  update staff set team = p_team where user_id = p_user;
end $$;

create or replace function public.my_team() returns text
language sql stable security definer set search_path = public as $$
  select team from staff where user_id = auth.uid();
$$;
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from staff where user_id = auth.uid();
$$;

create or replace function public.can_team(p_team text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where user_id = auth.uid() and (role = 'admin' or team = p_team));
$$;

create or replace function public.set_staff_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'non_autorise'; end if;
  if p_role <> 'admin' and (select count(*) from staff where role = 'admin' and user_id <> p_user) = 0 then
    raise exception 'dernier_admin';
  end if;
  update staff set role = p_role where user_id = p_user;
end $$;

create or replace function public.remove_staff(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'non_autorise'; end if;
  if (select count(*) from staff where role = 'admin' and user_id <> p_user) = 0 then raise exception 'dernier_admin'; end if;
  delete from staff where user_id = p_user;
end $$;

revoke all on function public.list_staff() from public, anon;
revoke all on function public.add_staff(text, text, text) from public, anon;
revoke all on function public.set_staff_team(uuid, text) from public, anon;
revoke all on function public.set_staff_role(uuid, text) from public, anon;
revoke all on function public.remove_staff(uuid) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.list_staff() to authenticated;
grant execute on function public.add_staff(text, text, text) to authenticated;
grant execute on function public.set_staff_team(uuid, text) to authenticated;
grant execute on function public.my_team() to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.can_team(text) to authenticated;
grant execute on function public.set_staff_role(uuid, text) to authenticated;
grant execute on function public.remove_staff(uuid) to authenticated;

-- Nom affiché d'un membre (lui-même ou un administrateur).
create or replace function public.set_staff_name(p_user uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or p_user = auth.uid()) then raise exception 'non_autorise'; end if;
  update staff set display_name = nullif(trim(p_name), '') where user_id = p_user;
end $$;
revoke all on function public.set_staff_name(uuid, text) from public, anon;
grant execute on function public.set_staff_name(uuid, text) to authenticated;

-- Suppression d'une fiche client : administrateurs seulement (les réservations restent, sans lien vers la fiche).
drop policy if exists admin_customers_delete on public.customers;
create policy admin_customers_delete on public.customers for delete to authenticated using (public.is_admin());

-- ── Réglages du restaurant (lus par le site, modifiés par les administrateurs) ──
create table if not exists public.settings (
  id         int primary key default 1 check (id = 1),
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.settings enable row level security;
drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select to anon, authenticated using (true);
drop policy if exists settings_admin on public.settings;
create policy settings_admin on public.settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop trigger if exists settings_touch on public.settings;
create trigger settings_touch before update on public.settings
  for each row execute function public.touch_updated_at();

-- ── Carte (lue par le site, modifiée par l'équipe) ─────────
create table if not exists public.menu_categories (
  id      text primary key,
  label   text not null,
  icon    text not null default 'c-plats',
  color   text not null default 'green' check (color in ('green', 'orange', 'rose')),
  note    text,
  food    boolean not null default false,
  alcohol boolean not null default false,
  sort    int not null default 0,
  visible boolean not null default true
);
create table if not exists public.menu_items (
  id          uuid primary key default gen_random_uuid(),
  category_id text not null references public.menu_categories(id) on update cascade on delete cascade,
  grp         text not null default '',          -- sous-titre dans la rubrique (ex. « Rhums »)
  name        text not null check (char_length(name) between 1 and 120),
  description text,
  price       numeric(8,2),                      -- prix unique…
  prices      jsonb,                             -- …ou plusieurs formats : [["12,5 cl", 6], ["75 cl", 25]]
  allergens   text[] not null default '{}',
  photo_url   text,
  featured    boolean not null default false,    -- mis en avant sur l'accueil
  available   boolean not null default true,     -- false : affiché « Épuisé »
  sort        int not null default 0,
  updated_at  timestamptz not null default now()
);
create index if not exists menu_items_category_idx on public.menu_items (category_id, sort);
alter table public.menu_items add column if not exists i18n jsonb not null default '{}'::jsonb;   -- traductions saisies dans le hub : {"en": {"name", "description"}, "de": {...}}
alter table public.menu_categories add column if not exists i18n jsonb not null default '{}'::jsonb;   -- {"en": {"label", "note"}, "de": {...}}
alter table public.menu_items add column if not exists badge text check (badge in ('new', 'top'));   -- « Nouveau » ou « Le plus commandé »
drop trigger if exists menu_items_touch on public.menu_items;
create trigger menu_items_touch before update on public.menu_items
  for each row execute function public.touch_updated_at();

alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
drop policy if exists menu_categories_read on public.menu_categories;
create policy menu_categories_read on public.menu_categories for select to anon, authenticated using (true);
drop policy if exists menu_categories_staff on public.menu_categories;
create policy menu_categories_staff on public.menu_categories for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
drop policy if exists menu_items_read on public.menu_items;
create policy menu_items_read on public.menu_items for select to anon, authenticated using (true);
drop policy if exists menu_items_staff on public.menu_items;
create policy menu_items_staff on public.menu_items for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- ── Photos de la carte (Supabase Storage, lecture publique, envoi par l'équipe) ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-photos', 'menu-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists menu_photos_read on storage.objects;
create policy menu_photos_read on storage.objects for select using (bucket_id = 'menu-photos');
drop policy if exists menu_photos_insert on storage.objects;
create policy menu_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'menu-photos' and public.is_staff());
drop policy if exists menu_photos_update on storage.objects;
create policy menu_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'menu-photos' and public.is_staff());
drop policy if exists menu_photos_delete on storage.objects;
create policy menu_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'menu-photos' and public.is_staff());

-- ── Données de départ (reprises de la page, insérées une seule fois) ──
insert into public.settings (id, data) values (1, $seed${"name": "La Terrasse de Bourbon", "tagline": "Restaurant & cocktail bar", "city": "à Saint-Denis", "phone": "+262 692 25 35 38", "instagram": "@LaTerrasseDeBourbon", "address": "", "hoursText": "Le midi tous les jours. Le soir du lundi au jeudi jusqu'à 23h, le vendredi et le samedi jusqu'à minuit. Fermé le dimanche soir.", "services": {"midi": {"label": "Midi", "time": "12h30", "hours": "12h–14h30", "what": "Déjeuner & Happy Hour", "slots": ["12h00", "12h30", "13h00", "13h30"]}, "hh": {"label": "Happy Hour", "time": "18h00", "hours": "17h–19h", "what": "Cocktails & tapas", "slots": ["17h00", "17h30", "18h00", "18h30"]}, "soir": {"label": "Soir", "time": "19h30", "hours": "19h–23h", "what": "Dîner", "slots": ["19h00", "19h30", "20h00", "20h30", "21h00"]}}, "happyHours": [["12h00", "14h30"], ["17h00", "19h00"]], "closed": {"midi": [], "hh": [0], "soir": [0]}, "zones": [{"short": "int", "label": "Intérieur", "tables": [{"id": "bar1", "name": "Bar 1", "cap": 2}, {"id": "bar2", "name": "Bar 2", "cap": 2}, {"id": "bar3", "name": "Bar 3", "cap": 2}, {"id": "t100", "name": "100", "cap": 8}, {"id": "t101", "name": "101", "cap": 6, "maxCap": 7}, {"id": "coin1", "name": "Coin 1", "cap": 2, "maxCap": 3}, {"id": "coin2", "name": "Coin 2", "cap": 2, "maxCap": 3}, {"id": "t102", "name": "102", "cap": 6, "maxCap": 7}, {"id": "t103", "name": "103", "cap": 6, "maxCap": 7}, {"id": "t104", "name": "104", "cap": 4}, {"id": "t104b", "name": "104bis", "cap": 2}, {"id": "t105", "name": "105", "cap": 4}, {"id": "t106", "name": "106", "cap": 2}, {"id": "t106b", "name": "106bis", "cap": 2}, {"id": "t107", "name": "107", "cap": 2}, {"id": "t108", "name": "108", "cap": 4}, {"id": "t108bis", "name": "108bis", "cap": 2}, {"id": "t108ter", "name": "108ter", "cap": 2}, {"id": "t109", "name": "109", "cap": 2}, {"id": "t109b", "name": "109bis", "cap": 2}, {"id": "t110", "name": "110", "cap": 2}, {"id": "t110b", "name": "110bis", "cap": 2}, {"id": "t111", "name": "111", "cap": 3}, {"id": "gtbl", "name": "Grande Table", "cap": 14, "maxCap": 16, "salon": true}], "txt": "Salle & bar"}, {"short": "ter", "label": "Terrasse", "tables": [{"id": "t200a", "name": "200 Asc.", "cap": 2}, {"id": "t200b", "name": "200bis", "cap": 4}, {"id": "t201", "name": "201", "cap": 4}, {"id": "t202", "name": "202", "cap": 4}, {"id": "t203", "name": "203", "cap": 4}, {"id": "t204", "name": "204", "cap": 4}, {"id": "t206", "name": "206", "cap": 2}, {"id": "t208", "name": "208", "cap": 2}, {"id": "t210", "name": "210", "cap": 2}], "txt": "En plein air"}, {"short": "rof", "label": "Rooftop", "tables": [{"id": "t300", "name": "Salon 300", "cap": 6, "maxCap": 10, "salon": true}, {"id": "t301", "name": "301", "cap": 2}, {"id": "t302", "name": "302", "cap": 2}, {"id": "t303", "name": "303", "cap": 4}, {"id": "t304", "name": "304", "cap": 4}, {"id": "t307", "name": "Canapé 307", "cap": 10, "maxCap": 20, "salon": true}, {"id": "t308", "name": "308", "cap": 4}, {"id": "t310", "name": "310", "cap": 4, "maxCap": 6}, {"id": "t312", "name": "312", "cap": 4}], "txt": "Vue sur la ville"}]}$seed$::jsonb) on conflict (id) do nothing;

insert into public.menu_categories (id, label, icon, color, note, food, alcohol, sort)
select x.id, x.label, x.icon, x.color, x.note, x.food, x.alcohol, x.sort
from jsonb_to_recordset($seed$[{"id": "tapas", "label": "Tapas", "icon": "c-entrees", "color": "orange", "note": "À partir de 17h", "food": true, "alcohol": false, "sort": 0}, {"id": "burgers", "label": "Burgers", "icon": "c-burger", "color": "orange", "note": "Servis avec 2 accompagnements au choix · Sup. 3 € : œuf, bacon ou cheddar fondu · Sup. 5 € : foie gras", "food": true, "alcohol": false, "sort": 1}, {"id": "salades", "label": "Salades", "icon": "c-leaf", "color": "green", "note": "Servies dans cette composition · Sup. 5 € : burrata", "food": true, "alcohol": false, "sort": 2}, {"id": "vege", "label": "Végétarien", "icon": "c-leaf", "color": "green", "note": "Servis dans cette composition · Sup. 5 € : burrata", "food": true, "alcohol": false, "sort": 3}, {"id": "viandes", "label": "Viandes", "icon": "c-plats", "color": "orange", "note": null, "food": true, "alcohol": false, "sort": 4}, {"id": "poissons", "label": "Poissons", "icon": "c-fish", "color": "green", "note": null, "food": true, "alcohol": false, "sort": 5}, {"id": "accomp", "label": "Garnitures & sauces", "icon": "c-plats", "color": "green", "note": null, "food": true, "alcohol": false, "sort": 6}, {"id": "enfant", "label": "Menu enfant", "icon": "c-star", "color": "rose", "note": null, "food": true, "alcohol": false, "sort": 7}, {"id": "desserts", "label": "Desserts", "icon": "c-desserts", "color": "rose", "note": "Sup. 1 € : chantilly", "food": true, "alcohol": false, "sort": 8}, {"id": "hh", "label": "Happy Hour", "icon": "c-cocktails", "color": "orange", "note": "De 12h à 14h30 et de 17h à 19h", "food": false, "alcohol": true, "sort": 9}, {"id": "cocktails", "label": "Cocktails", "icon": "c-cocktails", "color": "orange", "note": null, "food": false, "alcohol": true, "sort": 10}, {"id": "mocktails", "label": "Mocktails", "icon": "c-softs", "color": "green", "note": null, "food": false, "alcohol": false, "sort": 11}, {"id": "bieres", "label": "Bières", "icon": "c-beer", "color": "orange", "note": null, "food": false, "alcohol": true, "sort": 12}, {"id": "softs", "label": "Softs", "icon": "c-softs", "color": "green", "note": null, "food": false, "alcohol": false, "sort": 13}, {"id": "chaud", "label": "Cafés, thés & frappés", "icon": "c-cup", "color": "orange", "note": null, "food": false, "alcohol": false, "sort": 14}, {"id": "vins", "label": "Vins & champagnes", "icon": "c-wine", "color": "rose", "note": null, "food": false, "alcohol": true, "sort": 15}]$seed$::jsonb)
  as x(id text, label text, icon text, color text, note text, food boolean, alcohol boolean, sort int)
on conflict (id) do nothing;

insert into public.menu_items (category_id, grp, name, description, price, prices, allergens, featured, sort)
select x.category_id, x.grp, x.name, x.description, x.price, x.prices, coalesce(x.allergens, '{}'), x.featured, x.sort
from jsonb_to_recordset($seed$[{"category_id": "tapas", "grp": "", "name": "Assiette de frites", "description": "Frites classiques ou frites de patate douce", "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 0}, {"category_id": "tapas", "grp": "", "name": "Gyozas aux légumes", "description": "8 pièces", "price": 8, "prices": null, "allergens": ["G", "SO"], "featured": false, "sort": 1}, {"category_id": "tapas", "grp": "", "name": "Sticks de mozzarella", "description": "8 pièces", "price": 10, "prices": null, "allergens": ["G", "L"], "featured": false, "sort": 2}, {"category_id": "tapas", "grp": "", "name": "Rillettes de poissons", "description": null, "price": 10, "prices": null, "allergens": ["P", "L", "G"], "featured": false, "sort": 3}, {"category_id": "tapas", "grp": "", "name": "Wings de poulet", "description": "8 pièces, sauce BBQ", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 4}, {"category_id": "tapas", "grp": "", "name": "Camembert rôti au miel", "description": "Avec ou sans oignons confits, servi avec son pain toasté", "price": 16, "prices": null, "allergens": ["L", "G"], "featured": false, "sort": 5}, {"category_id": "tapas", "grp": "", "name": "Mi-cuit de foie gras", "description": "Accompagné de son chutney du moment et de son pain toasté", "price": 19, "prices": null, "allergens": ["G"], "featured": false, "sort": 6}, {"category_id": "tapas", "grp": "", "name": "Planche Végé", "description": "Guacamole, boulettes de falafel, sauce vierge aux pommes vertes, sauce salsa, tomates confites, feta", "price": 19, "prices": null, "allergens": ["L", "G"], "featured": false, "sort": 7}, {"category_id": "tapas", "grp": "", "name": "Planche Charcuterie & Fromage", "description": "Magret séché, saucisson sec, serrano, Piton Maïdo, Cap Noir, fromage de chèvre, beurre & cornichons", "price": 19, "prices": null, "allergens": ["L", "G"], "featured": false, "sort": 8}, {"category_id": "tapas", "grp": "", "name": "Mix Créole", "description": "4 pièces de chaque : samoussas, nems de poulet, bouchons de poulet frit, accras de morue, bonbons piment", "price": 20, "prices": null, "allergens": ["G", "P", "L"], "featured": true, "sort": 9}, {"category_id": "tapas", "grp": "", "name": "Planche Crousti Mix", "description": "4 pièces de chaque : beignets de calamar, oignons rings, wings de poulet, crevettes croustillantes, sticks de mozzarella", "price": 25, "prices": null, "allergens": ["G", "ML", "L"], "featured": false, "sort": 10}, {"category_id": "tapas", "grp": "", "name": "Planche Terre & Mer", "description": "Tartare de thon, beignets de calamars, brochette de crevettes, rillettes de thon, samoussas poisson, crevettes panko, gravelax de magret, jambon de dinde (Duchemann), pommes de terre sautées et brochette de poulet", "price": 35, "prices": null, "allergens": ["G", "P", "L"], "featured": false, "sort": 11}, {"category_id": "burgers", "grp": "", "name": "Burger Boeuf", "description": "Pain burger artisanal, cheddar tranché, steak de boeuf, salade, tomate, oignons, cheddar, sauce BBQ", "price": 21, "prices": null, "allergens": ["G", "O", "L", "SE"], "featured": false, "sort": 0}, {"category_id": "burgers", "grp": "", "name": "Burger Poulet", "description": "Pain burger artisanal, cheddar tranché, poulet pané maison, salade, tomate, oignons, cheddar, sauce tartare", "price": 21, "prices": null, "allergens": ["G", "O", "L", "SE"], "featured": false, "sort": 1}, {"category_id": "burgers", "grp": "", "name": "Burger Poisson", "description": "Pain burger artisanal, cheddar tranché, poisson pané maison, salade, tomate, oignons, cornichons, sauce tartare", "price": 21, "prices": null, "allergens": ["G", "O", "P", "L", "SE"], "featured": false, "sort": 2}, {"category_id": "burgers", "grp": "", "name": "Burger Veggie", "description": "Pain burger artisanal, galette de pomme de terre, salade, tomates confites, aubergine rôtie, cornichons, guacamole", "price": 21, "prices": null, "allergens": ["G", "O", "L", "SE"], "featured": false, "sort": 3}, {"category_id": "burgers", "grp": "", "name": "Burger du chef", "description": "Boeuf ou poulet. Pain burger artisanal, cheddar tranché, bacon de volaille (Duchemann), salade, tomates, oignons confits, oeuf au plat", "price": 23, "prices": null, "allergens": ["G", "O", "L", "SE"], "featured": true, "sort": 4}, {"category_id": "salades", "grp": "", "name": "Salade Burrata", "description": "Burrata, tagliatelles de carottes & courgettes, salade, tomates, tomates confites, fruit du moment, vinaigrette framboise & persillade", "price": 18, "prices": null, "allergens": ["L"], "featured": false, "sort": 0}, {"category_id": "salades", "grp": "", "name": "Salade César", "description": "Salade & mix de choux, poulet crispy, oeuf dur, tomates cerises, parmesan, croûtons de pain, sauce César", "price": 19, "prices": null, "allergens": ["G", "O", "L", "MO"], "featured": false, "sort": 1}, {"category_id": "salades", "grp": "", "name": "Avocado Toast", "description": "Toast grillé, saumon fumé, guacamole, tomates cerises, salade, oignons frits & persillade", "price": 19, "prices": null, "allergens": ["P", "G", "O", "L"], "featured": false, "sort": 2}, {"category_id": "salades", "grp": "", "name": "Bruschetta", "description": "Toast grillé, tartare de tomate, jambon serrano, tomates cerises, tomates séchées, parmesan", "price": 19, "prices": null, "allergens": ["L", "G", "MO"], "featured": false, "sort": 3}, {"category_id": "salades", "grp": "", "name": "Salade Chèvre-Miel", "description": "Salade, mix de choux, tomates cerises, toasts de chèvre miel, noix et lardons de volaille", "price": 19, "prices": null, "allergens": ["FC", "G", "MO", "L"], "featured": false, "sort": 4}, {"category_id": "salades", "grp": "", "name": "Salade Zourite", "description": "Salade & mix de choux, tomates cerises, concombres, ananas, zourite, coto mili et sa vinaigrette créole", "price": 20, "prices": null, "allergens": ["G", "MO", "ML"], "featured": true, "sort": 5}, {"category_id": "salades", "grp": "", "name": "Terrine de Foie Gras", "description": "Accompagnée de son chutney du moment, de son pain toasté et de la salade", "price": 25, "prices": null, "allergens": ["G", "MO"], "featured": false, "sort": 6}, {"category_id": "vege", "grp": "", "name": "Aubergine Croustillante", "description": "Sauce tomate sucrée salée, feta, tomates cerises, concombres, sauce salsa, oignons, figues séchées & poivrons", "price": 18, "prices": null, "allergens": ["O", "G", "L"], "featured": false, "sort": 0}, {"category_id": "vege", "grp": "", "name": "Linguine burrata", "description": "Et son crémeux au parmesan et à l'huile de truffe noire", "price": 23, "prices": null, "allergens": ["G", "L"], "featured": false, "sort": 1}, {"category_id": "viandes", "grp": "Avec 2 accompagnements au choix", "name": "Brochettes de poulet aux sésames", "description": "Laquées sauce soja & miel", "price": 22, "prices": null, "allergens": ["SO", "SE"], "featured": false, "sort": 0}, {"category_id": "viandes", "grp": "Avec 2 accompagnements au choix", "name": "Travers de porc", "description": "Sauce BBQ", "price": 25, "prices": null, "allergens": [], "featured": false, "sort": 1}, {"category_id": "viandes", "grp": "Avec 2 accompagnements au choix", "name": "Côtelette d'agneau grillée", "description": "Au beurre d'ail et mix cajun", "price": 27, "prices": null, "allergens": [], "featured": false, "sort": 2}, {"category_id": "viandes", "grp": "Avec 2 accompagnements au choix", "name": "Souris d'agneau", "description": "Assaisonnée au miel & gingembre", "price": 28, "prices": null, "allergens": [], "featured": false, "sort": 3}, {"category_id": "viandes", "grp": "Avec 2 accompagnements et une sauce maison au choix", "name": "Filet mignon de porc", "description": "Avec sa croûte d'herbes", "price": 25, "prices": null, "allergens": [], "featured": false, "sort": 4}, {"category_id": "viandes", "grp": "Avec 2 accompagnements et une sauce maison au choix", "name": "Filet de kangourou", "description": null, "price": 26, "prices": null, "allergens": ["SO"], "featured": false, "sort": 5}, {"category_id": "viandes", "grp": "Avec 2 accompagnements et une sauce maison au choix", "name": "Magret de canard", "description": "Laqué sauce soja & miel", "price": 29, "prices": null, "allergens": ["SO"], "featured": false, "sort": 6}, {"category_id": "viandes", "grp": "Avec 2 accompagnements et une sauce maison au choix", "name": "Pièce du boucher", "description": null, "price": 33, "prices": null, "allergens": [], "featured": false, "sort": 7}, {"category_id": "viandes", "grp": "Servis dans cette composition", "name": "Risotto et ses brochettes de boeuf", "description": null, "price": 25, "prices": null, "allergens": ["G", "L"], "featured": false, "sort": 8}, {"category_id": "viandes", "grp": "Servis dans cette composition", "name": "Risotto poulet à l'huile de truffe", "description": "Ballottine de poulet farcie aux petits légumes", "price": 26, "prices": null, "allergens": ["G", "L"], "featured": false, "sort": 9}, {"category_id": "poissons", "grp": "Avec 2 accompagnements au choix", "name": "Tartare du moment", "description": "Selon composition du jour", "price": 22, "prices": null, "allergens": ["C", "P"], "featured": false, "sort": 0}, {"category_id": "poissons", "grp": "Avec 2 accompagnements au choix", "name": "Tataki du moment", "description": "Sauce soja & miel", "price": 23, "prices": null, "allergens": ["C", "P", "SO", "SE"], "featured": false, "sort": 1}, {"category_id": "poissons", "grp": "Avec 2 accompagnements au choix", "name": "Poisson grillé du moment", "description": "Selon arrivage, sauce à base de fumet de poisson", "price": 24, "prices": null, "allergens": ["C", "P"], "featured": false, "sort": 2}, {"category_id": "poissons", "grp": "Avec 2 accompagnements au choix", "name": "Pavé de saumon mi-cuit", "description": "Laqué sauce soja & miel", "price": 25, "prices": null, "allergens": ["C", "P", "SO"], "featured": false, "sort": 3}, {"category_id": "poissons", "grp": "Avec 2 accompagnements au choix", "name": "Zourite grillé", "description": "Sauce vierge aux pommes vertes et sa persillade", "price": 27, "prices": null, "allergens": ["C", "P"], "featured": false, "sort": 4}, {"category_id": "poissons", "grp": "Avec 2 accompagnements au choix", "name": "Duo de Thon & Saumon", "description": "Pavé de thon mi-cuit, carpaccio de saumon et sauce vierge aux pommes vertes", "price": 28, "prices": null, "allergens": ["C", "P", "SO"], "featured": false, "sort": 5}, {"category_id": "poissons", "grp": "Servis dans cette composition", "name": "Fish & Chips", "description": "Accompagné de frites, salade & sa sauce tartare", "price": 19, "prices": null, "allergens": ["G", "C", "O", "P"], "featured": false, "sort": 6}, {"category_id": "poissons", "grp": "Servis dans cette composition", "name": "Risotto Gambas", "description": "Crémeux safrané au combava et ses gambas", "price": 29, "prices": null, "allergens": ["G", "C", "L", "ML"], "featured": true, "sort": 7}, {"category_id": "accomp", "grp": "Accompagnements · inclus pour les plats « 2 accompagnements au choix », sinon en supplément", "name": "Frites", "description": null, "price": 3, "prices": null, "allergens": [], "featured": false, "sort": 0}, {"category_id": "accomp", "grp": "Accompagnements · inclus pour les plats « 2 accompagnements au choix », sinon en supplément", "name": "Frites de patate douce", "description": null, "price": 3, "prices": null, "allergens": [], "featured": false, "sort": 1}, {"category_id": "accomp", "grp": "Accompagnements · inclus pour les plats « 2 accompagnements au choix », sinon en supplément", "name": "Salade", "description": null, "price": 3, "prices": null, "allergens": [], "featured": false, "sort": 2}, {"category_id": "accomp", "grp": "Accompagnements · inclus pour les plats « 2 accompagnements au choix », sinon en supplément", "name": "Légumes rôtis", "description": null, "price": 3, "prices": null, "allergens": [], "featured": false, "sort": 3}, {"category_id": "accomp", "grp": "Accompagnements · inclus pour les plats « 2 accompagnements au choix », sinon en supplément", "name": "Riz", "description": null, "price": 3, "prices": null, "allergens": [], "featured": false, "sort": 4}, {"category_id": "accomp", "grp": "Accompagnements · inclus pour les plats « 2 accompagnements au choix », sinon en supplément", "name": "Écrasé de pomme de terre", "description": "Sup. 1 € : à l'huile de truffe", "price": 3, "prices": null, "allergens": [], "featured": false, "sort": 5}, {"category_id": "accomp", "grp": "Sauces maison · incluses pour les plats « sauce au choix », sinon en supplément", "name": "Sauce poivre", "description": null, "price": 2, "prices": null, "allergens": [], "featured": false, "sort": 6}, {"category_id": "accomp", "grp": "Sauces maison · incluses pour les plats « sauce au choix », sinon en supplément", "name": "Sauce roquefort", "description": null, "price": 2, "prices": null, "allergens": [], "featured": false, "sort": 7}, {"category_id": "accomp", "grp": "Sauces maison · incluses pour les plats « sauce au choix », sinon en supplément", "name": "Sauce forestière", "description": null, "price": 2, "prices": null, "allergens": [], "featured": false, "sort": 8}, {"category_id": "enfant", "grp": "", "name": "Menu enfant", "description": "Une boisson : eau, Coca-Cola, Sprite, sirop, diabolo ou jus de fruit. Un plat : steak haché, poisson pané ou nuggets, avec frites ou pâtes. Un dessert : une boule de glace au parfum de votre choix.", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 0}, {"category_id": "desserts", "grp": "", "name": "Boule de glace", "description": "Parfum au choix : vanille, chocolat, café, coco, fraise, sorbet passion, sorbet goyavier, sorbet tangor, gianduja, bubblegum, arc-en-ciel et parfum du mois", "price": 3, "prices": null, "allergens": ["L"], "featured": false, "sort": 0}, {"category_id": "desserts", "grp": "", "name": "Crème brûlée à la vanille de Bourbon", "description": null, "price": 8, "prices": null, "allergens": ["O", "L"], "featured": false, "sort": 1}, {"category_id": "desserts", "grp": "", "name": "Tiramisu du moment", "description": null, "price": 9, "prices": null, "allergens": ["G", "O", "L"], "featured": false, "sort": 2}, {"category_id": "desserts", "grp": "", "name": "Fondant au chocolat", "description": "Sur son coulis de fruits rouges, accompagné d'une boule de glace vanille & chantilly", "price": 10, "prices": null, "allergens": ["G", "O", "L"], "featured": false, "sort": 3}, {"category_id": "desserts", "grp": "", "name": "Carpaccio d'ananas", "description": "Arrosé de son sirop de vanille avec sa boule de sorbet citron combava", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 4}, {"category_id": "desserts", "grp": "", "name": "Café / Thé gourmand", "description": "Les 5 mignardises du jour avec le café ou le thé de votre choix", "price": 12, "prices": null, "allergens": ["G", "O", "L"], "featured": false, "sort": 5}, {"category_id": "desserts", "grp": "", "name": "Brioche perdue", "description": "Coulis caramel beurre salé, accompagnée d'une boule de glace gianduja & chantilly", "price": 12, "prices": null, "allergens": ["G", "O", "L"], "featured": true, "sort": 6}, {"category_id": "desserts", "grp": "", "name": "Profiteroles", "description": "Coulis de chocolat, choux & leurs boules de glace vanille, amandes grillées & chantilly", "price": 12, "prices": null, "allergens": ["G", "O", "L"], "featured": false, "sort": 7}, {"category_id": "desserts", "grp": "", "name": "Champagne gourmand", "description": "Les 5 mignardises du jour avec une coupe de brut ou de demi-sec au choix", "price": 18, "prices": null, "allergens": ["G", "O", "L"], "featured": false, "sort": 8}, {"category_id": "hh", "grp": "Cocktails", "name": "Mojito", "description": "Rhum blanc Isautier, menthe, citron vert, sucre roux, limonade (fruits rouges, passion ou pêche)", "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 0}, {"category_id": "hh", "grp": "Cocktails", "name": "Ti-Punch", "description": "Rhum blanc Isautier, citron vert, sucre roux", "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 1}, {"category_id": "hh", "grp": "Cocktails", "name": "Gin Tonic", "description": null, "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 2}, {"category_id": "hh", "grp": "Cocktails", "name": "Caïpiroska", "description": "Vodka, citron vert, sucre roux (fruits rouges, passion ou pêche)", "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 3}, {"category_id": "hh", "grp": "Cocktails", "name": "Vodka Red Tea", "description": "Vodka, purée de fruits rouges & passion, jus de cranberry, jus de citron", "price": 6, "prices": null, "allergens": [], "featured": false, "sort": 4}, {"category_id": "hh", "grp": "Cocktails", "name": "Planteur", "description": "Rhum blanc Isautier, jus d'ananas & mangue, grenadine", "price": 6, "prices": null, "allergens": [], "featured": false, "sort": 5}, {"category_id": "hh", "grp": "Cocktails", "name": "Water Melon Tonic", "description": "Gin, pastèque, jus de citron, sirop de sucre, tonic", "price": 6, "prices": null, "allergens": [], "featured": false, "sort": 6}, {"category_id": "hh", "grp": "Bières pression · 50 cl", "name": "Dodo / Phoenix", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 7}, {"category_id": "hh", "grp": "Bières pression · 50 cl", "name": "Affligem / Kéwès", "description": null, "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 8}, {"category_id": "hh", "grp": "Bières pression · 50 cl", "name": "Grimbergen Rouge", "description": null, "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 9}, {"category_id": "hh", "grp": "Mocktails", "name": "Virgin Mojito", "description": "Menthe, citron vert, sucre roux, limonade (fruits rouges, passion ou pêche)", "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 10}, {"category_id": "hh", "grp": "Mocktails", "name": "Passionada", "description": "Purée de passion, jus de citron, sirop de sucre, eau gazeuse", "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 11}, {"category_id": "hh", "grp": "Mocktails", "name": "Passiontonic", "description": "Purée de passion, jus de citron, sirop de sucre, tonic", "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 12}, {"category_id": "hh", "grp": "Mocktails", "name": "Virgin Red Tea", "description": "Purée de fruits rouges & passion, jus de cranberry, jus de citron", "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 13}, {"category_id": "hh", "grp": "Mocktails", "name": "Virgin Water Melon Tonic", "description": "Pastèque, jus de citron, sirop de sucre, tonic", "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 14}, {"category_id": "hh", "grp": "Softs · servis au verre", "name": "Coca-Cola", "description": null, "price": 2, "prices": null, "allergens": [], "featured": false, "sort": 15}, {"category_id": "hh", "grp": "Softs · servis au verre", "name": "Sprite", "description": null, "price": 2, "prices": null, "allergens": [], "featured": false, "sort": 16}, {"category_id": "hh", "grp": "Softs · servis au verre", "name": "Jus en brique", "description": "Ananas, pomme, orange ou mangue", "price": 2, "prices": null, "allergens": [], "featured": false, "sort": 17}, {"category_id": "cocktails", "grp": "Rhums", "name": "Mojito", "description": "Rhum blanc Isautier, menthe, citron vert, sucre roux, limonade. Sup. 1 € : fruits rouges, passion ou pêche", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 0}, {"category_id": "cocktails", "grp": "Rhums", "name": "Daïquiri", "description": "Rhum blanc Isautier, jus de citron, sirop de sucre. Sup. 1 € : fruits rouges, passion ou pêche", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 1}, {"category_id": "cocktails", "grp": "Rhums", "name": "Ti-Punch", "description": "Rhum blanc Isautier, citron vert, sucre roux", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 2}, {"category_id": "cocktails", "grp": "Rhums", "name": "Planteur", "description": "Rhum blanc Isautier, jus d'ananas & mangue, grenadine", "price": 9, "prices": null, "allergens": [], "featured": false, "sort": 3}, {"category_id": "cocktails", "grp": "Rhums", "name": "Kalou", "description": "Rhum ambré Isautier, citron vert, sucre roux", "price": 9, "prices": null, "allergens": [], "featured": false, "sort": 4}, {"category_id": "cocktails", "grp": "Rhums", "name": "Caïpirinha", "description": "Cachaça, citron vert, sucre roux. Sup. 1 € : fruits rouges, passion ou pêche", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 5}, {"category_id": "cocktails", "grp": "Rhums", "name": "Malibu Sunrise", "description": "Rhum blanc Isautier, Malibu, jus de citron, jus d'ananas & coco, grenadine", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 6}, {"category_id": "cocktails", "grp": "Rhums", "name": "Pina Colada", "description": "Rhum blanc Isautier, jus d'ananas & coco, glace vanille, crème de coco", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 7}, {"category_id": "cocktails", "grp": "Rhums", "name": "Maï Taï", "description": "Rhum blanc Isautier, Amaretto, triple sec, jus de citron, sirop de sucre, sirop d'orgeat", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 8}, {"category_id": "cocktails", "grp": "Rhums", "name": "Blue Hawaïen", "description": "Malibu, glace vanille, purée de coco, jus d'ananas & coco, curaçao", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 9}, {"category_id": "cocktails", "grp": "Whisky", "name": "Whisky Sour", "description": "Whisky, jus de citron, sirop de sucre", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 10}, {"category_id": "cocktails", "grp": "Whisky", "name": "Whisk'Int", "description": "Whisky, menthe, citron vert, purée de fruits rouges, sucre roux, limonade", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 11}, {"category_id": "cocktails", "grp": "Whisky", "name": "Jackito", "description": "Jack Daniel's, menthe, citron vert, sucre roux, limonade", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 12}, {"category_id": "cocktails", "grp": "Whisky", "name": "Honey Ice Tea", "description": "Jack Daniel's Honey, ice tea maison, jus de citron, sirop de sucre", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 13}, {"category_id": "cocktails", "grp": "Whisky", "name": "Old Fashioned", "description": "Black Label, angostura, sirop de sucre", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 14}, {"category_id": "cocktails", "grp": "Vodka", "name": "Caïpiroska", "description": "Vodka, citron vert, sucre roux. Sup. 1 € : fruits rouges, passion ou pêche", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 15}, {"category_id": "cocktails", "grp": "Vodka", "name": "Cosmopolitain", "description": "Vodka, triple sec, jus de cranberry, jus de citron", "price": 9, "prices": null, "allergens": [], "featured": false, "sort": 16}, {"category_id": "cocktails", "grp": "Vodka", "name": "Sex On The Beach", "description": "Vodka, jus d'orange, jus de cranberry, sirop de fraise, sirop de pêche", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 17}, {"category_id": "cocktails", "grp": "Vodka", "name": "Vodka Red Tea", "description": "Vodka, purée de fruits rouges & passion, jus de cranberry, jus de citron", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 18}, {"category_id": "cocktails", "grp": "Vodka", "name": "Moscow Mule", "description": "Vodka, jus de citron, ginger ale", "price": 11, "prices": null, "allergens": [], "featured": false, "sort": 19}, {"category_id": "cocktails", "grp": "Vodka", "name": "Espresso Martini", "description": "Vodka, café, arôme de vanille, sirop de sucre", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 20}, {"category_id": "cocktails", "grp": "Vodka", "name": "Pornstar Martini", "description": "Vodka, triple sec, jus de citron, purée de passion, sirop de sucre, + 1 shooter de champagne", "price": 13, "prices": null, "allergens": [], "featured": false, "sort": 21}, {"category_id": "cocktails", "grp": "Gin", "name": "Gin Fizz", "description": "Gin, jus de citron, tonic, sirop de sucre", "price": 9, "prices": null, "allergens": [], "featured": false, "sort": 22}, {"category_id": "cocktails", "grp": "Gin", "name": "Razeberry Fizz", "description": "Gin, purée de fruits rouges, jus de citron, tonic, sirop de sucre", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 23}, {"category_id": "cocktails", "grp": "Gin", "name": "Red Carpet", "description": "Gin, purée de fruits rouges, gingembre, jus de citron, tonic, sirop de sucre", "price": 11, "prices": null, "allergens": [], "featured": false, "sort": 24}, {"category_id": "cocktails", "grp": "Gin", "name": "Basilic Smash", "description": "Gin, sirop de basilic, jus de citron, sirop de sucre", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 25}, {"category_id": "cocktails", "grp": "Gin", "name": "WaterMelon Tonic", "description": "Gin, pastèque, jus de citron, tonic, sirop de sucre", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 26}, {"category_id": "cocktails", "grp": "Gin", "name": "Ocean Spritz", "description": "Gin, citron, curaçao, eau gazeuse, prosecco", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 27}, {"category_id": "cocktails", "grp": "Gin", "name": "Basilic Ginger Tonic", "description": "Gin, jus de citron, sirop de basilic, ginger ale", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 28}, {"category_id": "cocktails", "grp": "Gin", "name": "Queen Victoria", "description": "Gin, ananas, jus de citron, purée de passion, tonic, sirop de sucre", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 29}, {"category_id": "cocktails", "grp": "Tequila", "name": "Margarita", "description": "Tequila, triple sec, jus de citron", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 30}, {"category_id": "cocktails", "grp": "Tequila", "name": "Tequila Sunrise", "description": "Tequila, jus d'orange, grenadine", "price": 10, "prices": null, "allergens": [], "featured": false, "sort": 31}, {"category_id": "cocktails", "grp": "Nos signatures", "name": "Aperol Spritz", "description": "Prosecco, Aperol, eau gazeuse", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 32}, {"category_id": "cocktails", "grp": "Nos signatures", "name": "Saint Germain Spritz", "description": "Prosecco, Saint Germain, jus de citron, eau gazeuse", "price": 12, "prices": null, "allergens": [], "featured": false, "sort": 33}, {"category_id": "cocktails", "grp": "Nos signatures", "name": "French Passion", "description": "Vodka, champagne, triple sec, purée de passion, jus de citron, sirop de sucre", "price": 13, "prices": null, "allergens": [], "featured": false, "sort": 34}, {"category_id": "cocktails", "grp": "Nos signatures", "name": "French Berry", "description": "Gin, champagne, triple sec, purée de fruits rouges, jus de citron, sirop de sucre", "price": 13, "prices": null, "allergens": [], "featured": false, "sort": 35}, {"category_id": "cocktails", "grp": "Nos signatures", "name": "Terrasito", "description": "Rhum blanc Isautier, 974 mix (ou Desperado + 1 €), menthe, citron vert, gingembre, purée de passion, sucre roux", "price": 13, "prices": null, "allergens": [], "featured": true, "sort": 36}, {"category_id": "cocktails", "grp": "Nos signatures", "name": "Long Island Ice Tea", "description": "Rhum blanc Isautier, vodka, gin, tequila, triple sec, jus de citron, Coca-Cola ou cranberry", "price": 14, "prices": null, "allergens": [], "featured": false, "sort": 37}, {"category_id": "cocktails", "grp": "Nos signatures", "name": "Cocktail Création", "description": "Surprise !", "price": 14, "prices": null, "allergens": [], "featured": false, "sort": 38}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Citronnade", "description": null, "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 0}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Virgin Mojito", "description": "Menthe, citron vert, sucre roux, limonade. Sup. 1 € : fruits rouges, passion ou pêche", "price": 6, "prices": null, "allergens": [], "featured": false, "sort": 1}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Passionada", "description": "Purée de passion, jus de citron, sirop de sucre, eau gazeuse", "price": 7, "prices": null, "allergens": [], "featured": false, "sort": 2}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Passiontonic", "description": "Purée de passion, jus de citron, sirop de sucre, tonic", "price": 7, "prices": null, "allergens": [], "featured": false, "sort": 3}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Tonic Gingembre", "description": "Sirop de gingembre, jus de citron, tonic", "price": 7, "prices": null, "allergens": [], "featured": false, "sort": 4}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Berry's Lemon", "description": "Purée de fruits rouges, jus de citron, sirop de sucre, eau gazeuse", "price": 7, "prices": null, "allergens": [], "featured": false, "sort": 5}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Cocktail de fruits frais", "description": null, "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 6}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Virgin WaterMelon Tonic", "description": "Pastèque, jus de citron, sirop de sucre, tonic", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 7}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Virgin Red Tea", "description": "Purée de fruits rouges & passion, jus de cranberry, jus de citron", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 8}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Virgin Lada", "description": "Jus d'ananas & coco, glace à la vanille, crème de coco", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 9}, {"category_id": "mocktails", "grp": "Sans alcool", "name": "Virgin Basilic Ginger", "description": "Jus de citron, sirop de basilic, ginger ale", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 10}, {"category_id": "bieres", "grp": "Pression", "name": "Dodo / Phoenix", "description": null, "price": null, "prices": [["25 cl", 3], ["50 cl", 6]], "allergens": [], "featured": false, "sort": 0}, {"category_id": "bieres", "grp": "Pression", "name": "Panaché / Monaco", "description": null, "price": null, "prices": [["25 cl", 4], ["50 cl", 7]], "allergens": [], "featured": false, "sort": 1}, {"category_id": "bieres", "grp": "Pression", "name": "Affligem Blonde", "description": null, "price": null, "prices": [["25 cl", 5], ["50 cl", 8]], "allergens": [], "featured": false, "sort": 2}, {"category_id": "bieres", "grp": "Pression", "name": "Manawa IPA", "description": null, "price": null, "prices": [["25 cl", 5], ["50 cl", 8]], "allergens": [], "featured": false, "sort": 3}, {"category_id": "bieres", "grp": "Pression", "name": "Grimbergen Rouge", "description": null, "price": null, "prices": [["25 cl", 5], ["50 cl", 8]], "allergens": [], "featured": false, "sort": 4}, {"category_id": "bieres", "grp": "Pression", "name": "Kéwès blanche", "description": null, "price": null, "prices": [["25 cl", 5], ["50 cl", 8]], "allergens": [], "featured": false, "sort": 5}, {"category_id": "bieres", "grp": "Bouteille", "name": "Heineken / zéro · 25 cl", "description": null, "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 6}, {"category_id": "bieres", "grp": "Bouteille", "name": "974 Mix Original / Mojito", "description": null, "price": 5, "prices": null, "allergens": [], "featured": false, "sort": 7}, {"category_id": "bieres", "grp": "Bouteille", "name": "Desperados Original / Red", "description": null, "price": 6, "prices": null, "allergens": [], "featured": false, "sort": 8}, {"category_id": "softs", "grp": "", "name": "Coca-Cola", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 0}, {"category_id": "softs", "grp": "", "name": "Coca-Cola Zéro", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 1}, {"category_id": "softs", "grp": "", "name": "Fanta", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 2}, {"category_id": "softs", "grp": "", "name": "Ice Tea pêche", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 3}, {"category_id": "softs", "grp": "", "name": "Schweppes Tonic", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 4}, {"category_id": "softs", "grp": "", "name": "Schweppes Agrumes", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 5}, {"category_id": "softs", "grp": "", "name": "Sprite", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 6}, {"category_id": "softs", "grp": "", "name": "Orangina", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 7}, {"category_id": "softs", "grp": "", "name": "Sirop", "description": "Grenadine, fraise, menthe ou pêche. Sup. 0,50 € : diabolo", "price": 2.5, "prices": null, "allergens": [], "featured": false, "sort": 8}, {"category_id": "softs", "grp": "", "name": "Ice Tea maison", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 9}, {"category_id": "softs", "grp": "", "name": "Perrier · 33 cl", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 10}, {"category_id": "softs", "grp": "", "name": "Eau plate · 50 cl", "description": null, "price": 2, "prices": null, "allergens": [], "featured": false, "sort": 11}, {"category_id": "softs", "grp": "", "name": "Eau gazeuse · 50 cl", "description": null, "price": 2, "prices": null, "allergens": [], "featured": false, "sort": 12}, {"category_id": "softs", "grp": "", "name": "Eau plate · 1 L", "description": null, "price": 4, "prices": null, "allergens": [], "featured": false, "sort": 13}, {"category_id": "softs", "grp": "", "name": "Eau gazeuse · 1 L", "description": null, "price": 4.5, "prices": null, "allergens": [], "featured": false, "sort": 14}, {"category_id": "chaud", "grp": "Boissons chaudes", "name": "Ristretto / Expresso / Allongé", "description": null, "price": 2.4, "prices": null, "allergens": [], "featured": false, "sort": 0}, {"category_id": "chaud", "grp": "Boissons chaudes", "name": "Café noisette", "description": null, "price": 2.4, "prices": null, "allergens": [], "featured": false, "sort": 1}, {"category_id": "chaud", "grp": "Boissons chaudes", "name": "Double expresso", "description": null, "price": 3, "prices": null, "allergens": [], "featured": false, "sort": 2}, {"category_id": "chaud", "grp": "Boissons chaudes", "name": "Long black", "description": null, "price": 3.5, "prices": null, "allergens": [], "featured": false, "sort": 3}, {"category_id": "chaud", "grp": "Boissons chaudes", "name": "Cappuccino", "description": null, "price": 3.5, "prices": null, "allergens": [], "featured": false, "sort": 4}, {"category_id": "chaud", "grp": "Boissons chaudes", "name": "Latte macchiato", "description": null, "price": 4.5, "prices": null, "allergens": [], "featured": false, "sort": 5}, {"category_id": "chaud", "grp": "Boissons chaudes", "name": "Mocha", "description": null, "price": 4.5, "prices": null, "allergens": [], "featured": false, "sort": 6}, {"category_id": "chaud", "grp": "Boissons chaudes", "name": "Chocolat chaud", "description": null, "price": 3.5, "prices": null, "allergens": [], "featured": false, "sort": 7}, {"category_id": "chaud", "grp": "Boissons chaudes", "name": "Thé vert, noir & infusion", "description": null, "price": 3.9, "prices": null, "allergens": [], "featured": false, "sort": 8}, {"category_id": "chaud", "grp": "Frappés", "name": "Café frappé", "description": "Café, glace vanille, lait, sirop de sucre, chantilly", "price": 7, "prices": null, "allergens": [], "featured": false, "sort": 9}, {"category_id": "chaud", "grp": "Frappés", "name": "Chocolat frappé", "description": "Poudre de cacao, coulis de chocolat, glace vanille, lait, sirop de sucre, chantilly", "price": 7, "prices": null, "allergens": [], "featured": false, "sort": 10}, {"category_id": "chaud", "grp": "Frappés", "name": "Frappé M&M's", "description": "M&M's écrasés, glace vanille, lait, chantilly", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 11}, {"category_id": "chaud", "grp": "Frappés", "name": "Frappé Oréo", "description": "Oréo écrasés, glace vanille, lait, chantilly", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 12}, {"category_id": "chaud", "grp": "Frappés", "name": "Frappé du moment", "description": "Selon composition du jour", "price": 8, "prices": null, "allergens": [], "featured": false, "sort": 13}, {"category_id": "vins", "grp": "Rouge", "name": "Marius, Michel Chapoutier · Syrah / Grenache", "description": "IGP Pays d'Oc", "price": null, "prices": [["12,5 cl", 6], ["75 cl", 25]], "allergens": [], "featured": false, "sort": 0}, {"category_id": "vins", "grp": "Rouge", "name": "Les Pinoteuses · Pinot Noir", "description": "IGP Pays d'Oc", "price": null, "prices": [["12,5 cl", 7], ["75 cl", 27]], "allergens": [], "featured": false, "sort": 1}, {"category_id": "vins", "grp": "Rouge", "name": "Cuvée Lou Pichoun · Bio", "description": "AOP Côtes du Rhône", "price": null, "prices": [["12,5 cl", 7], ["75 cl", 28]], "allergens": [], "featured": false, "sort": 2}, {"category_id": "vins", "grp": "Rouge", "name": "Domaine du Salut", "description": "AOC Graves", "price": null, "prices": [["12,5 cl", 8], ["75 cl", 30]], "allergens": [], "featured": false, "sort": 3}, {"category_id": "vins", "grp": "Rouge", "name": "Domaine Morel", "description": "AOC Brouilly", "price": null, "prices": [["12,5 cl", 8], ["75 cl", 31]], "allergens": [], "featured": false, "sort": 4}, {"category_id": "vins", "grp": "Rouge", "name": "Les Déesses Muettes", "description": "AOP Pic Saint-Loup", "price": null, "prices": [["75 cl", 42]], "allergens": [], "featured": false, "sort": 5}, {"category_id": "vins", "grp": "Rouge", "name": "Domaine du Père Caboche", "description": "AOC Châteauneuf-du-Pape", "price": null, "prices": [["75 cl", 62]], "allergens": [], "featured": false, "sort": 6}, {"category_id": "vins", "grp": "Blanc", "name": "Les Délices de Martine · Viognier", "description": "IGP Pays d'Oc", "price": null, "prices": [["12,5 cl", 6], ["75 cl", 25]], "allergens": [], "featured": false, "sort": 7}, {"category_id": "vins", "grp": "Blanc", "name": "Père & Fils · Chardonnay", "description": "IGP Pays d'Oc", "price": null, "prices": [["12,5 cl", 7], ["75 cl", 27]], "allergens": [], "featured": false, "sort": 8}, {"category_id": "vins", "grp": "Blanc", "name": "Tariquet Classique", "description": "IGP Côtes de Gascogne", "price": null, "prices": [["12,5 cl", 7], ["75 cl", 28]], "allergens": [], "featured": false, "sort": 9}, {"category_id": "vins", "grp": "Blanc", "name": "Domaine Hertzog · Pinot Gris", "description": null, "price": null, "prices": [["12,5 cl", 8], ["75 cl", 30]], "allergens": [], "featured": false, "sort": 10}, {"category_id": "vins", "grp": "Blanc", "name": "Goutte de Lune", "description": "IGP Côtes de Gascogne", "price": null, "prices": [["12,5 cl", 8], ["75 cl", 31]], "allergens": [], "featured": false, "sort": 11}, {"category_id": "vins", "grp": "Blanc", "name": "Tariquet Premières Grives", "description": "IGP Côtes de Gascogne", "price": null, "prices": [["75 cl", 33]], "allergens": [], "featured": false, "sort": 12}, {"category_id": "vins", "grp": "Blanc", "name": "Belena · Les Alouettes", "description": "AOP Chablis", "price": null, "prices": [["75 cl", 38]], "allergens": [], "featured": false, "sort": 13}, {"category_id": "vins", "grp": "Rosé", "name": "Gris Blanc", "description": "IGP Languedoc", "price": null, "prices": [["12,5 cl", 7], ["75 cl", 29]], "allergens": [], "featured": false, "sort": 14}, {"category_id": "vins", "grp": "Rosé", "name": "Cuvée Minotaure", "description": "AOP Côtes de Provence", "price": null, "prices": [["12,5 cl", 8], ["75 cl", 31]], "allergens": [], "featured": false, "sort": 15}, {"category_id": "vins", "grp": "Rosé", "name": "Domaine des Vabres", "description": "AOP Pic Saint-Loup", "price": null, "prices": [["75 cl", 36]], "allergens": [], "featured": false, "sort": 16}, {"category_id": "vins", "grp": "Champagne", "name": "François Dubois", "description": "Brut ou demi-sec", "price": null, "prices": [["12,5 cl", 12], ["75 cl", 75]], "allergens": [], "featured": false, "sort": 17}, {"category_id": "vins", "grp": "Champagne", "name": "Moët", "description": "Brut", "price": null, "prices": [["75 cl", 110]], "allergens": [], "featured": false, "sort": 18}, {"category_id": "vins", "grp": "Champagne", "name": "Moët & Chandon", "description": "Nectar Impérial", "price": null, "prices": [["75 cl", 120]], "allergens": [], "featured": false, "sort": 19}, {"category_id": "vins", "grp": "Champagne", "name": "Deutz", "description": "Brut", "price": null, "prices": [["75 cl", 120]], "allergens": [], "featured": false, "sort": 20}, {"category_id": "vins", "grp": "Champagne", "name": "Ruinart", "description": null, "price": null, "prices": [["75 cl", 150]], "allergens": [], "featured": false, "sort": 21}, {"category_id": "vins", "grp": "Champagne", "name": "Ruinart", "description": "Blanc de Blancs", "price": null, "prices": [["75 cl", 230]], "allergens": [], "featured": false, "sort": 22}, {"category_id": "vins", "grp": "Champagne", "name": "Perrier-Jouët", "description": null, "price": null, "prices": [["75 cl", 300]], "allergens": [], "featured": false, "sort": 23}, {"category_id": "vins", "grp": "Champagne", "name": "Dom Pérignon", "description": null, "price": null, "prices": [["75 cl", 350]], "allergens": [], "featured": false, "sort": 24}, {"category_id": "vins", "grp": "Champagne", "name": "Louis Roederer", "description": "« Cristal » 2012", "price": null, "prices": [["75 cl", 400]], "allergens": [], "featured": false, "sort": 25}]$seed$::jsonb)
  as x(category_id text, grp text, name text, description text, price numeric, prices jsonb, allergens text[], featured boolean, sort int)
where not exists (select 1 from public.menu_items);

-- ── Temps réel pour le hub ─────────────────────────────────
do $$ begin
  alter publication supabase_realtime add table public.reservations, public.occupancy;
exception when duplicate_object then null; end $$;

-- ── Ajouter un membre de l'équipe ──────────────────────────
-- 1. Supabase > Authentication > Users > Add user (e-mail + mot de passe).
-- 2. Puis ici, avec son e-mail :
-- insert into public.staff (user_id) select id from auth.users where email = 'prenom@exemple.re';


-- ── Clôture de caisse (fiche de caisse numérique, une par jour et par service) ──
-- Relevé de fin de service : comptage (espèces, tickets restaurant, CB) face aux totaux du ticket X, écarts calculés.
-- Ce n'est pas un logiciel d'encaissement. Remplie par l'équipe ; une fiche validée n'est modifiable que par un administrateur.
create table if not exists public.cash_closings (
  id          uuid primary key default gen_random_uuid(),
  day         date not null,
  service     text not null default 'journee' check (service in ('journee', 'midi', 'soir')),
  manager     text not null default '',
  data        jsonb not null default '{}'::jsonb,   -- fond d'ouverture, billets, lignes ticket X, tickets restau, CB, sorties, fond de fermeture
  total_ca    numeric(10,2),                        -- CA compté (espèces + tickets restau + CB)
  total_ca_x  numeric(10,2),                        -- CA du ticket X
  status      text not null default 'draft' check (status in ('draft', 'closed')),
  closed_at   timestamptz,
  closed_by   uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid(),
  unique (day, service)
);
alter table public.cash_closings enable row level security;
drop trigger if exists cash_closings_touch on public.cash_closings;
create trigger cash_closings_touch before update on public.cash_closings
  for each row execute function public.touch_updated_at();
drop policy if exists cash_read on public.cash_closings;
create policy cash_read on public.cash_closings for select to authenticated using (public.is_staff());
drop policy if exists cash_insert on public.cash_closings;
create policy cash_insert on public.cash_closings for insert to authenticated with check (public.is_staff());
drop policy if exists cash_update on public.cash_closings;
create policy cash_update on public.cash_closings for update to authenticated
  using (public.is_staff() and (status = 'draft' or public.is_admin())) with check (public.is_staff());
drop policy if exists cash_delete on public.cash_closings;
create policy cash_delete on public.cash_closings for delete to authenticated using (public.is_admin());

-- ── Carte de fidélité à points ─────────────────────────────
-- Chaque client crée sa carte sur son téléphone (prénom, nom, e-mail facultatif) et montre son QR code à chaque passage.
-- Seule l'équipe crédite (un passage par carte toutes les 4 h) et échange les points contre un palier de Réglages > Offre et fidélité.
create table if not exists public.loyalty_cards (
  id           uuid primary key default gen_random_uuid(),
  token        uuid not null unique default gen_random_uuid(),   -- secret du QR code et du lien de la carte
  first_name   text not null check (char_length(first_name) between 1 and 40),
  last_name    text not null check (char_length(last_name) between 1 and 60),
  email        text check (email is null or char_length(email) <= 120),
  points       int not null default 0 check (points >= 0),
  last_earn_at timestamptz,
  created_at   timestamptz not null default now()
);
create table if not exists public.loyalty_events (
  id      bigserial primary key,
  card_id uuid not null references public.loyalty_cards(id) on delete cascade,
  delta   int not null,
  label   text not null,
  by_user uuid default auth.uid(),
  by_name text,
  at      timestamptz not null default now()
);
create index if not exists loyalty_events_card_idx on public.loyalty_events (card_id, at desc);
alter table public.loyalty_cards  enable row level security;
alter table public.loyalty_events enable row level security;
drop policy if exists loyalty_cards_read on public.loyalty_cards;
create policy loyalty_cards_read on public.loyalty_cards for select to authenticated using (public.is_staff());
drop policy if exists loyalty_cards_delete on public.loyalty_cards;
create policy loyalty_cards_delete on public.loyalty_cards for delete to authenticated using (public.is_admin());
drop policy if exists loyalty_events_read on public.loyalty_events;
create policy loyalty_events_read on public.loyalty_events for select to authenticated using (public.is_staff());
revoke all on public.loyalty_cards, public.loyalty_events from anon;
grant select, delete on public.loyalty_cards to authenticated;
grant select on public.loyalty_events to authenticated;

-- Réglages des points (bornés pour qu'une saisie maladroite ne casse rien).
create or replace function private.loyalty_conf(out per_visit int, out max_pts int, out tiers jsonb)
language sql stable security definer set search_path = public as $$
  select least(greatest(coalesce((s.data->'loyalty'->>'perVisit')::int, 10), 1), 100),
         least(greatest(coalesce((s.data->'loyalty'->>'max')::int, 150), 10), 10000),
         coalesce(s.data->'loyalty'->'tiers', '[]'::jsonb)
  from (select 1) x left join settings s on s.id = 1;
$$;
create or replace function private.staff_name() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(s.display_name, ''), split_part(u.email, '@', 1), 'équipe')
  from auth.users u left join staff s on s.user_id = u.id where u.id = auth.uid();
$$;

-- Le client crée sa carte (sans compte) ; renvoie le jeton gardé sur son téléphone.
create or replace function public.loyalty_card_create(p_first text, p_last text, p_email text default null) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_token uuid;
begin
  if (select count(*) from loyalty_cards where created_at > now() - interval '1 minute') >= 20 then raise exception 'trop_de_demandes'; end if;
  p_email := nullif(btrim(coalesce(p_email, '')), '');
  if p_email is not null and p_email !~ '^\S+@\S+\.\S+$' then raise exception 'email_invalide'; end if;
  insert into loyalty_cards (first_name, last_name, email) values (btrim(p_first), btrim(p_last), lower(p_email)) returning token into v_token;
  return v_token;
end $$;

-- Carte vue par le client avec son jeton : solde et derniers mouvements (pas d'e-mail).
create or replace function public.loyalty_card(p_token uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('first_name', c.first_name, 'last_name', c.last_name, 'points', c.points, 'created_at', c.created_at,
    'events', coalesce((select json_agg(e order by e.at desc) from (select delta, label, at from loyalty_events where card_id = c.id order by at desc limit 10) e), '[]'::json))
  from loyalty_cards c where c.token = p_token;
$$;

-- Passage scanné par l'équipe : + points du réglage, plafonnés.
create or replace function public.loyalty_earn(p_card uuid) returns int
language plpgsql volatile security definer set search_path = public as $$
declare v_conf record; v_card loyalty_cards; v_add int;
begin
  if not public.is_staff() then raise exception 'non_autorise'; end if;
  select * into v_conf from private.loyalty_conf();
  select * into v_card from loyalty_cards where id = p_card for update;
  if not found then raise exception 'carte_introuvable'; end if;
  -- shortcut: 4 h fixes entre deux passages (un par service), à mettre en réglage si un client mange midi et soir.
  if v_card.last_earn_at > now() - interval '4 hours' then raise exception 'deja_credite'; end if;
  v_add := least(v_conf.per_visit, v_conf.max_pts - v_card.points);
  if v_add <= 0 then raise exception 'plafond_atteint'; end if;
  update loyalty_cards set points = points + v_add, last_earn_at = now() where id = p_card;
  insert into loyalty_events (card_id, delta, label, by_name) values (p_card, v_add, 'Passage', private.staff_name());
  return v_card.points + v_add;
end $$;

-- Cadeau échangé : le palier doit exister dans les réglages, son intitulé est repris tel quel.
create or replace function public.loyalty_redeem(p_card uuid, p_points int) returns int
language plpgsql volatile security definer set search_path = public as $$
declare v_conf record; v_label text; v_pts int;
begin
  if not public.is_staff() then raise exception 'non_autorise'; end if;
  select * into v_conf from private.loyalty_conf();
  select t->>'reward' into v_label from jsonb_array_elements(v_conf.tiers) t where (t->>'pts')::int = p_points limit 1;
  if v_label is null then raise exception 'palier_inconnu'; end if;
  select points into v_pts from loyalty_cards where id = p_card for update;
  if not found then raise exception 'carte_introuvable'; end if;
  if v_pts < p_points then raise exception 'points_insuffisants'; end if;
  update loyalty_cards set points = points - p_points where id = p_card;
  insert into loyalty_events (card_id, delta, label, by_name) values (p_card, -p_points, v_label, private.staff_name());
  return v_pts - p_points;
end $$;

-- Annuler le dernier mouvement d'une carte : son auteur dans les 30 minutes, un administrateur à tout moment.
create or replace function public.loyalty_undo(p_event bigint) returns int
language plpgsql volatile security definer set search_path = public as $$
declare v_ev loyalty_events; v_pts int;
begin
  if not public.is_staff() then raise exception 'non_autorise'; end if;
  select * into v_ev from loyalty_events where id = p_event;
  if not found then raise exception 'introuvable'; end if;
  perform 1 from loyalty_cards where id = v_ev.card_id for update;
  if exists (select 1 from loyalty_events where card_id = v_ev.card_id and id > v_ev.id) then raise exception 'pas_le_dernier'; end if;
  if not public.is_admin() and (v_ev.by_user is distinct from auth.uid() or v_ev.at < now() - interval '30 minutes') then raise exception 'non_autorise'; end if;
  update loyalty_cards set points = greatest(0, points - v_ev.delta),
    last_earn_at = case when v_ev.delta > 0 then null else last_earn_at end
  where id = v_ev.card_id returning points into v_pts;
  delete from loyalty_events where id = p_event;
  return v_pts;
end $$;

revoke all on function private.loyalty_conf() from public, anon, authenticated;
revoke all on function private.staff_name() from public, anon, authenticated;
revoke all on function public.loyalty_card_create(text, text, text) from public;
revoke all on function public.loyalty_card(uuid) from public;
revoke all on function public.loyalty_earn(uuid) from public, anon;
revoke all on function public.loyalty_redeem(uuid, int) from public, anon;
revoke all on function public.loyalty_undo(bigint) from public, anon;
grant execute on function public.loyalty_card_create(text, text, text) to anon, authenticated;
grant execute on function public.loyalty_card(uuid) to anon, authenticated;
grant execute on function public.loyalty_earn(uuid) to authenticated;
grant execute on function public.loyalty_redeem(uuid, int) to authenticated;
grant execute on function public.loyalty_undo(bigint) to authenticated;

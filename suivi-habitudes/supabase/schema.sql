-- Suivi d'habitudes : structure et sécurité de la base.
-- À coller dans Supabase > SQL Editor > Run. Peut être relancé sans perdre de données.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

-- ───────── Tables ─────────

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '' check (char_length(first_name) <= 40),
  word text not null default 'TENIR' check (char_length(word) between 1 and 12),
  theme text not null default 'aube' check (theme in ('aube','jour','foret','braise','brume')),
  timezone text not null default 'Europe/Paris' check (char_length(timezone) <= 64),
  onboarded_at timestamptz,
  reminder_on boolean not null default false,
  reminder_time time not null default '20:00',
  late_alert_on boolean not null default true,
  weekly_on boolean not null default true,
  sound_on boolean not null default false,
  created_at timestamptz not null default now()
);

-- Droits d'accès Premium : lisibles par le client, modifiables uniquement par le serveur.
create table if not exists public.entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free','premium')),
  kind text check (kind in ('subscription','lifetime','gift')),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  updated_at timestamptz not null default now()
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  year int not null check (year between 2020 and 2100),
  title text not null check (char_length(title) between 1 and 60),
  why text not null default '' check (char_length(why) <= 200),
  unit text not null default 'fois' check (char_length(unit) between 1 and 20),
  target numeric(12,2) not null check (target > 0),
  start_value numeric(12,2) not null default 0 check (start_value >= 0),
  step numeric(12,2) not null default 1 check (step > 0),
  days smallint[] not null default '{1,2,3,4,5,6,7}'
    check (days <@ '{1,2,3,4,5,6,7}'::smallint[] and cardinality(days) between 1 and 7),
  start_date date not null,
  end_date date not null,
  position int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_date > start_date),
  unique (id, user_id)
);
create index if not exists goals_user_year on public.goals(user_id, year);

create table if not exists public.entries (
  goal_id uuid not null,
  user_id uuid not null default auth.uid(),
  day date not null,
  amount numeric(12,2) not null check (amount > 0),
  primary key (goal_id, day),
  -- Un pointage ne peut viser que l'objectif de son propre propriétaire.
  foreign key (goal_id, user_id) references public.goals(id, user_id) on delete cascade
);
create index if not exists entries_user_day on public.entries(user_id, day);

create table if not exists public.journal (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  mood smallint check (mood between 1 and 5),
  note text not null default '' check (char_length(note) <= 2000),
  primary key (user_id, day)
);

create table if not exists public.reviews (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  wins text not null default '' check (char_length(wins) <= 1000),
  blocks text not null default '' check (char_length(blocks) <= 1000),
  next_step text not null default '' check (char_length(next_step) <= 1000),
  primary key (user_id, week_start)
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);

-- Tables internes : aucun accès client.
create table if not exists private.reminder_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
create table if not exists private.rate_limits (
  key text primary key,
  count int not null,
  resets_at timestamptz not null
);

-- ───────── Fonctions de contrôle ─────────

create or replace function private.is_premium(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.entitlements e
    where e.user_id = uid and e.plan = 'premium'
      and (e.kind in ('lifetime','gift') or e.current_period_end > now() - interval '3 days')
  );
$$;

-- Si le compte a activé la double authentification, un simple mot de passe ne suffit pas.
create or replace function private.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;

-- Offre gratuite : 3 objectifs actifs par année. Appliqué dans la base, donc impossible à contourner.
create or replace function private.guard_goals() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.archived_at is not null then return new; end if;
  if tg_op = 'UPDATE' and old.archived_at is null and old.year = new.year then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  if (select count(*) from public.goals g where g.user_id = new.user_id and g.year = new.year
        and g.archived_at is null and g.id <> new.id)
     >= (case when private.is_premium(new.user_id) then 50 else 3 end) then
    raise exception 'GOAL_LIMIT' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists guard_goals on public.goals;
create trigger guard_goals before insert or update on public.goals
  for each row execute function private.guard_goals();

-- Ambiances supplémentaires et rappels : Premium.
create or replace function private.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.theme not in ('aube','jour') and new.theme is distinct from old.theme)
     or (new.reminder_on and not old.reminder_on) then
    if not private.is_premium(new.id) then
      raise exception 'PREMIUM_REQUIRED' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before update on public.profiles
  for each row execute function private.guard_profile();

-- Chaque inscription crée un espace vide.
create or replace function private.new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, first_name)
    values (new.id, left(coalesce(new.raw_user_meta_data->>'first_name', ''), 40))
    on conflict do nothing;
  insert into public.entitlements (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.new_user();

-- ───────── Cloisonnement : chacun ne voit que ses lignes ─────────

alter table public.profiles enable row level security;
alter table public.entitlements enable row level security;
alter table public.goals enable row level security;
alter table public.entries enable row level security;
alter table public.journal enable row level security;
alter table public.reviews enable row level security;
alter table public.push_subscriptions enable row level security;
alter table private.reminder_log enable row level security;
alter table private.rate_limits enable row level security;

do $$
declare t text;
begin
  foreach t in array array['profiles','entitlements','goals','entries','journal','reviews','push_subscriptions'] loop
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('drop policy if exists own_read on public.%I', t);
    execute format('drop policy if exists own_update on public.%I', t);
    execute format('drop policy if exists mfa on public.%I', t);
    execute format('create policy mfa on public.%I as restrictive for all to authenticated using ((select private.mfa_ok())) with check ((select private.mfa_ok()))', t);
  end loop;
  foreach t in array array['goals','entries','journal'] loop
    execute format('create policy own_rows on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

create policy own_read on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy own_read on public.entitlements for select to authenticated using (user_id = (select auth.uid()));

-- Lecture et suppression toujours permises ; écriture réservée au Premium.
drop policy if exists own_delete on public.reviews;
drop policy if exists premium_insert on public.reviews;
drop policy if exists premium_update on public.reviews;
create policy own_read on public.reviews for select to authenticated using (user_id = (select auth.uid()));
create policy own_delete on public.reviews for delete to authenticated using (user_id = (select auth.uid()));
create policy premium_insert on public.reviews for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_premium((select auth.uid()))));
create policy premium_update on public.reviews for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (select private.is_premium((select auth.uid()))));

-- Les abonnements aux notifications sont gérés par le serveur ; le client peut les lire et les retirer.
drop policy if exists own_delete on public.push_subscriptions;
create policy own_read on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy own_delete on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));

-- Droits SQL explicites : rien pour les visiteurs, le strict nécessaire pour les clients.
revoke all on public.profiles, public.entitlements, public.goals, public.entries,
  public.journal, public.reviews, public.push_subscriptions from public, anon, authenticated;
grant select on public.profiles, public.entitlements, public.push_subscriptions to authenticated;
grant update (first_name, word, theme, timezone, onboarded_at, reminder_on, reminder_time,
  late_alert_on, weekly_on, sound_on) on public.profiles to authenticated;
grant select, insert, update, delete on public.goals, public.entries, public.journal, public.reviews to authenticated;
grant delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.profiles, public.entitlements, public.goals, public.entries,
  public.journal, public.reviews, public.push_subscriptions to service_role;

-- ───────── Fonctions appelées par l'app ─────────

-- Ajoute (ou retire) une quantité de façon atomique : deux appareils ne s'écrasent pas.
create or replace function public.log_progress(p_goal uuid, p_day date, p_delta numeric) returns numeric
language plpgsql security invoker set search_path = '' as $$
declare cur numeric; total numeric;
begin
  perform 1 from public.goals where id = p_goal and user_id = auth.uid() for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select amount into cur from public.entries where goal_id = p_goal and day = p_day;
  total := coalesce(cur, 0) + p_delta;
  if total <= 0 then
    delete from public.entries where goal_id = p_goal and day = p_day;
    return 0;
  end if;
  insert into public.entries (goal_id, user_id, day, amount) values (p_goal, auth.uid(), p_day, total)
    on conflict (goal_id, day) do update set amount = excluded.amount;
  return total;
end $$;

-- Tout l'espace d'un client pour une année, en un seul appel.
create or replace function public.year_snapshot(p_year int) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'plan', (select jsonb_build_object(
        'premium', private.is_premium(auth.uid()), 'kind', e.kind,
        'current_period_end', e.current_period_end, 'cancel_at_period_end', e.cancel_at_period_end)
      from public.entitlements e where e.user_id = auth.uid()),
    'years', (select coalesce(jsonb_agg(distinct g.year), '[]') from public.goals g where g.user_id = auth.uid()),
    'goals', (select coalesce(jsonb_agg(to_jsonb(g) - 'user_id' order by g.position, g.created_at), '[]')
      from public.goals g where g.user_id = auth.uid() and g.year = p_year),
    'entries', (select coalesce(jsonb_agg(jsonb_build_array(e.goal_id, e.day, e.amount)), '[]')
      from public.entries e join public.goals g on g.id = e.goal_id
      where e.user_id = auth.uid() and g.year = p_year),
    'journal', (select coalesce(jsonb_agg(to_jsonb(j) - 'user_id' order by j.day), '[]')
      from public.journal j where j.user_id = auth.uid() and extract(year from j.day) = p_year),
    'reviews', (select coalesce(jsonb_agg(to_jsonb(r) - 'user_id' order by r.week_start), '[]')
      from public.reviews r where r.user_id = auth.uid()
        and r.week_start between make_date(p_year - 1, 12, 25) and make_date(p_year, 12, 31))
  );
$$;
grant execute on function private.is_premium(uuid) to authenticated, service_role;
grant execute on function private.mfa_ok() to authenticated;

-- Limite les tentatives (connexion, inscription, mot de passe oublié). Serveur uniquement.
create or replace function public.rate_limit(p_key text, p_max int, p_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into private.rate_limits as r (key, count, resets_at)
    values (p_key, 1, now() + make_interval(secs => p_seconds))
  on conflict (key) do update set
    count = case when r.resets_at < now() then 1 else r.count + 1 end,
    resets_at = case when r.resets_at < now() then excluded.resets_at else r.resets_at end
  returning count into n;
  if random() < 0.01 then delete from private.rate_limits where resets_at < now() - interval '1 day'; end if;
  return n <= p_max;
end $$;

-- Clients à prévenir maintenant (heure locale de chacun). Chaque client sort une seule fois par jour.
create or replace function public.claim_reminders() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  with due as (
    select p.id, p.first_name, p.late_alert_on, p.weekly_on, (now() at time zone p.timezone)::date as d
    from public.profiles p
    where p.reminder_on and private.is_premium(p.id)
      and exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p.timezone)
      and (now() at time zone p.timezone)::time - p.reminder_time between interval '0' and interval '1 hour'
      and exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
  ), claimed as (
    insert into private.reminder_log (user_id, day) select id, d from due
    on conflict do nothing returning user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'first_name', due.first_name,
    'weekly', due.weekly_on and extract(isodow from due.d) = 7,
    'remaining', (select count(*) from public.goals g where g.user_id = due.id and g.archived_at is null
        and due.d between g.start_date and g.end_date
        and extract(isodow from due.d)::smallint = any(g.days)
        and not exists (select 1 from public.entries e where e.goal_id = g.id and e.day = due.d)),
    'late', case when due.late_alert_on then (select count(*) from public.goals g
        where g.user_id = due.id and g.archived_at is null and due.d between g.start_date and g.end_date
        and g.start_value + coalesce((select sum(e.amount) from public.entries e where e.goal_id = g.id), 0) + g.step
          <= g.target * (due.d - g.start_date)::numeric / (g.end_date - g.start_date + 1)) else 0 end,
    'subs', (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
        from public.push_subscriptions s where s.user_id = due.id))), '[]')
  into result from due join claimed on claimed.user_id = due.id;
  delete from private.reminder_log where day < current_date - 30;
  return result;
end $$;

revoke all on function public.log_progress(uuid, date, numeric), public.year_snapshot(int),
  public.rate_limit(text, int, int), public.claim_reminders() from public, anon, authenticated;
grant execute on function public.log_progress(uuid, date, numeric), public.year_snapshot(int) to authenticated;
grant execute on function public.rate_limit(text, int, int), public.claim_reminders() to service_role;

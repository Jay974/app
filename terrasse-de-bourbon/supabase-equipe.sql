-- La Terrasse de Bourbon · espaces Salle / Cuisine / Bar : tâches, commandes à relancer et rappels.
-- À lancer après supabase.sql et supabase-push.sql (rôles, espaces et private.team_subs y sont définis).
-- Appliqué automatiquement à chaque fusion sur main.
-- Relançable sans perte de données.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ── Tâches et commandes à relancer ─────────────────────────
-- Lecture : l'espace du membre (les deux pour un administrateur). Création, modification, suppression : administrateurs.
create table if not exists public.team_tasks (
  id               uuid primary key default gen_random_uuid(),
  team             text not null,
  kind             text not null default 'tache' check (kind in ('tache', 'commande')),
  category         text not null default 'autre' check (category in ('hygiene', 'nourriture', 'boissons', 'entretien', 'autre')),
  title            text not null check (length(trim(title)) between 1 and 200),
  detail           text not null default '' check (length(detail) <= 1000),
  remind_at        timestamptz,                               -- vide : pas de notification
  repeat           text not null default 'none' check (repeat in ('none', 'daily', 'weekly', 'monthly')),
  nag_hours        int not null default 0 check (nag_hours between 0 and 24),   -- relance tant que ce n'est pas fait (0 : une seule fois)
  done             boolean not null default false,
  last_done_at     timestamptz,
  last_done_by     text,
  last_notified_at timestamptz,
  created_at       timestamptz not null default now()
);
alter table public.team_tasks drop constraint if exists team_tasks_team_check;   -- recréée avec l'espace bar
alter table public.team_tasks add constraint team_tasks_team_check check (team in ('salle', 'cuisine', 'bar'));
alter table public.team_tasks enable row level security;

drop policy if exists team_tasks_read on public.team_tasks;
create policy team_tasks_read on public.team_tasks for select to authenticated using (public.can_team(team));
drop policy if exists team_tasks_admin on public.team_tasks;
create policy team_tasks_admin on public.team_tasks for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- « Fait » (ou « À refaire ») : seul geste permis à l'équipe, et uniquement dans son espace.
-- Une tâche répétée repart à sa prochaine échéance au lieu de disparaître.
create or replace function public.task_done(p_id uuid, p_done boolean default true) returns void
language plpgsql security definer set search_path = public, auth as $$
declare t team_tasks; v_name text; v_next timestamptz; v_step interval;
begin
  select * into t from team_tasks where id = p_id for update;
  if not found then raise exception 'introuvable'; end if;
  if not public.can_team(t.team) then raise exception 'non_autorise'; end if;
  if not p_done then
    update team_tasks set done = false, last_notified_at = now() where id = p_id;   -- pas de rappel immédiat après un « À refaire »
    return;
  end if;
  select coalesce(nullif(s.display_name, ''), split_part(u.email, '@', 1)) into v_name
  from staff s join auth.users u on u.id = s.user_id where s.user_id = auth.uid();
  if t.repeat = 'none' or t.remind_at is null then
    update team_tasks set done = true, last_done_at = now(), last_done_by = v_name where id = p_id;
  else
    -- shortcut: « chaque mois » ajoute un mois calendaire (un 31 glisse au 28/30), à revoir si besoin d'un jour fixe.
    v_step := case t.repeat when 'daily' then interval '1 day' when 'weekly' then interval '7 days' else interval '1 month' end;
    v_next := t.remind_at;
    loop
      v_next := v_next + v_step;
      exit when v_next > now();
    end loop;
    update team_tasks set remind_at = v_next, last_notified_at = null, last_done_at = now(), last_done_by = v_name where id = p_id;
  end if;
end $$;
revoke all on function public.task_done(uuid, boolean) from public, anon;
grant execute on function public.task_done(uuid, boolean) to authenticated;

-- ── Rappels : chaque minute, les tâches arrivées à échéance préviennent leur espace ──
-- Les relances (« toutes les X h ») se taisent de 22 h à 8 h, heure de La Réunion.
create or replace function private.task_reminders() returns int
language plpgsql security definer set search_path = public, private, extensions as $$
declare t record; v_url text; v_secret text; v_subs jsonb; v_hour int; n int := 0;
begin
  select value into v_url from private.config where key = 'notify_url';
  select value into v_secret from private.config where key = 'notify_secret';
  v_hour := extract(hour from now() at time zone 'Indian/Reunion');
  for t in
    select * from public.team_tasks
    where not done and remind_at <= now()
      and (last_notified_at is null
           or (nag_hours > 0 and v_hour between 8 and 21 and last_notified_at <= now() - make_interval(hours => nag_hours)))
    for update skip locked
  loop
    update public.team_tasks set last_notified_at = now() where id = t.id;
    v_subs := private.team_subs(t.team, false);
    continue when v_url is null or jsonb_array_length(v_subs) = 0;
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object('kind', 'task',
        'task', jsonb_build_object('id', t.id, 'team', t.team, 'kind', t.kind, 'category', t.category, 'title', t.title, 'detail', t.detail,
                                   'relance', t.last_notified_at is not null),
        'subscriptions', v_subs),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
      timeout_milliseconds := 8000);
    n := n + 1;
  end loop;
  return n;
end $$;

do $$ begin perform cron.unschedule('rappels-equipe'); exception when others then null; end $$;
select cron.schedule('rappels-equipe', '* * * * *', 'select private.task_reminders()');

-- ── Stock de chaque espace : produits, comptage du jour, jauge minimale et alertes « à recommander » ──
-- Lecture et comptage : l'espace (tous les espaces pour un administrateur).
-- Produits, jauges et nombre d'alertes : administrateurs, et le responsable de secteur (rôle manager) pour son espace.
create or replace function public.can_manage_stock(p_team text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where user_id = auth.uid() and (role = 'admin' or (role = 'manager' and team = p_team)));
$$;
revoke all on function public.can_manage_stock(text) from public, anon;
grant execute on function public.can_manage_stock(text) to authenticated;

create table if not exists public.stock_items (
  id            uuid primary key default gen_random_uuid(),
  team          text not null check (team in ('salle', 'cuisine', 'bar')),
  name          text not null check (length(trim(name)) between 1 and 80),
  unit          text not null default '' check (length(unit) <= 20),
  qty           numeric not null default 0 check (qty between 0 and 100000),
  min_qty       numeric not null default 0 check (min_qty between 0 and 100000),   -- jauge : à ce niveau ou en dessous, alerte
  last_count_at timestamptz,
  last_count_by text,
  created_at    timestamptz not null default now()
);
create unique index if not exists stock_items_team_name on public.stock_items (team, lower(name));
alter table public.stock_items enable row level security;
drop policy if exists stock_items_read on public.stock_items;
create policy stock_items_read on public.stock_items for select to authenticated using (public.can_team(team));
drop policy if exists stock_items_manage on public.stock_items;
create policy stock_items_manage on public.stock_items for all to authenticated
  using (public.can_manage_stock(team)) with check (public.can_manage_stock(team));

-- Alertes par espace : combien par jour (réglable), et où on en est aujourd'hui.
create table if not exists public.stock_teams (
  team           text primary key check (team in ('salle', 'cuisine', 'bar')),
  alerts_per_day int not null default 2 check (alerts_per_day between 1 and 10),
  alert_day      date,
  alerts_sent    int not null default 0,
  last_alert_at  timestamptz
);
insert into public.stock_teams (team) values ('salle'), ('cuisine'), ('bar') on conflict do nothing;
alter table public.stock_teams enable row level security;
drop policy if exists stock_teams_read on public.stock_teams;
create policy stock_teams_read on public.stock_teams for select to authenticated using (public.can_team(team));

revoke all on public.stock_items, public.stock_teams from anon;
grant select, insert, update, delete on public.stock_items to authenticated;
grant select on public.stock_teams to authenticated;

-- Entrée du jour : quantité restante comptée par un membre de l'espace.
create or replace function public.stock_count(p_id uuid, p_qty numeric) returns void
language plpgsql security definer set search_path = public, private as $$
declare v_team text;
begin
  select team into v_team from stock_items where id = p_id for update;
  if not found then raise exception 'introuvable'; end if;
  if not public.can_team(v_team) then raise exception 'non_autorise'; end if;
  if p_qty is null or p_qty < 0 or p_qty > 100000 then raise exception 'quantite_invalide'; end if;
  update stock_items set qty = p_qty, last_count_at = now(), last_count_by = private.staff_name() where id = p_id;
end $$;
revoke all on function public.stock_count(uuid, numeric) from public, anon;
grant execute on function public.stock_count(uuid, numeric) to authenticated;

create or replace function public.stock_set_alerts(p_team text, p_n int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_stock(p_team) then raise exception 'non_autorise'; end if;
  if p_n is null or p_n not between 1 and 10 then raise exception 'quantite_invalide'; end if;
  update stock_teams set alerts_per_day = p_n where team = p_team;
end $$;
revoke all on function public.stock_set_alerts(text, int) from public, anon;
grant execute on function public.stock_set_alerts(text, int) to authenticated;

-- Chaque minute : un espace qui a des produits sous la jauge reçoit une alerte, au plus N par jour,
-- espacées de 14 h / N, uniquement de 8 h à 22 h (heure de La Réunion). Une alerte regroupe tous les produits bas.
create or replace function private.stock_alerts() returns int
language plpgsql security definer set search_path = public, private, extensions as $$
declare s record; v_url text; v_secret text; v_subs jsonb; v_items jsonb; v_n int; v_now timestamp; v_today date; v_sent int; n int := 0;
begin
  v_now := now() at time zone 'Indian/Reunion'; v_today := v_now::date;
  if extract(hour from v_now) < 8 or extract(hour from v_now) >= 22 then return 0; end if;
  select value into v_url from private.config where key = 'notify_url';
  select value into v_secret from private.config where key = 'notify_secret';
  for s in select * from public.stock_teams for update skip locked loop
    v_sent := case when s.alert_day = v_today then s.alerts_sent else 0 end;
    continue when v_sent >= s.alerts_per_day;
    continue when s.alert_day = v_today and s.last_alert_at > now() - make_interval(mins => 840 / s.alerts_per_day);
    select count(*), jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'unit', unit, 'min', min_qty) order by name)
      into v_n, v_items from public.stock_items where team = s.team and min_qty > 0 and qty <= min_qty;
    continue when v_n = 0;
    update public.stock_teams set alert_day = v_today, alerts_sent = v_sent + 1, last_alert_at = now() where team = s.team;
    v_subs := private.team_subs(s.team, false);
    continue when v_url is null or jsonb_array_length(v_subs) = 0;
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object('kind', 'stock', 'stock', jsonb_build_object('team', s.team, 'count', v_n, 'items', v_items), 'subscriptions', v_subs),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
      timeout_milliseconds := 8000);
    n := n + 1;
  end loop;
  return n;
end $$;

do $$ begin perform cron.unschedule('alertes-stock'); exception when others then null; end $$;
select cron.schedule('alertes-stock', '* * * * *', 'select private.stock_alerts()');

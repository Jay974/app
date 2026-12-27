-- La Terrasse de Bourbon · espaces Salle / Cuisine : tâches, commandes à relancer et rappels.
-- À lancer après supabase.sql et supabase-push.sql (rôles, espaces et private.team_subs y sont définis).
-- Appliqué automatiquement à chaque fusion sur main.
-- Relançable sans perte de données.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ── Tâches et commandes à relancer ─────────────────────────
-- Lecture : l'espace du membre (les deux pour un administrateur). Création, modification, suppression : administrateurs.
create table if not exists public.team_tasks (
  id               uuid primary key default gen_random_uuid(),
  team             text not null check (team in ('salle', 'cuisine')),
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

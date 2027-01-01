import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Entry, Goal, Space } from "../model";

export async function loadSpace(sb: SupabaseClient, year: number): Promise<Space> {
  const { data, error } = await sb.rpc("year_snapshot", { p_year: year });
  if (error || !data?.profile) throw new Error("Espace indisponible");
  const p = data.profile;
  return {
    year, years: data.years,
    profile: {
      first_name: p.first_name, word: p.word, theme: p.theme, timezone: p.timezone, onboarded_at: p.onboarded_at,
      reminder_on: p.reminder_on, reminder_time: String(p.reminder_time).slice(0, 5), late_alert_on: p.late_alert_on, weekly_on: p.weekly_on, sound_on: p.sound_on,
    },
    plan: data.plan ?? { premium: false, kind: null, current_period_end: null, cancel_at_period_end: false },
    goals: data.goals.map((g: Goal) => ({ ...g, target: Number(g.target), step: Number(g.step), start_value: Number(g.start_value) })),
    entries: data.entries.map((e: Entry) => [e[0], e[1], Number(e[2])]),
    journal: data.journal, reviews: data.reviews,
  };
}

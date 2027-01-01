import { z } from "zod";
import type { Goal, Space } from "./model.ts";

const day = z.iso.date();
const money = z.number().finite().max(1e9);
const text = (max: number) => z.string().trim().max(max);
export const goalFields = z.object({
  title: text(60).min(1), why: text(200), unit: text(20).min(1), target: money.positive(), start_value: money.min(0), step: money.positive(),
  days: z.array(z.int().min(1).max(7)).min(1).max(7), start_date: day, end_date: day,
}).strict();
const profilePatch = z.object({
  first_name: text(40), word: text(12).min(1), theme: z.enum(["aube", "jour", "foret", "braise", "brume"]),
  timezone: text(64).min(1), onboarded_at: z.iso.datetime(), reminder_on: z.boolean(),
  reminder_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), late_alert_on: z.boolean(), weekly_on: z.boolean(), sound_on: z.boolean(),
}).partial().strict();

/** Toutes les modifications possibles. Rien d'autre n'est accepté par le serveur. */
export const Op = z.discriminatedUnion("type", [
  z.object({ type: z.literal("goal.create"), id: z.uuid(), year: z.int().min(2020).max(2100), position: z.int().min(0).max(1000), fields: goalFields }),
  z.object({ type: z.literal("goal.update"), id: z.uuid(), fields: goalFields }),
  z.object({ type: z.literal("goal.archive"), id: z.uuid(), archived: z.boolean() }),
  z.object({ type: z.literal("goal.delete"), id: z.uuid() }),
  z.object({ type: z.literal("goal.reorder"), ids: z.array(z.uuid()).max(100) }),
  z.object({ type: z.literal("log"), goal: z.uuid(), day, delta: money.min(-1e9).refine((n) => n !== 0) }),
  z.object({ type: z.literal("journal"), day, mood: z.int().min(1).max(5).nullable(), note: text(2000) }),
  z.object({ type: z.literal("review"), week_start: day, wins: text(1000), blocks: text(1000), next_step: text(1000) }),
  z.object({ type: z.literal("profile"), fields: profilePatch }),
]);
export type Op = z.infer<typeof Op>;

/** Applique une modification à l'écran immédiatement, avant la réponse du serveur. */
export function applyOp(s: Space, op: Op): Space {
  const patch = (id: string, p: Partial<Goal>) => ({ ...s, goals: s.goals.map((g) => (g.id === id ? { ...g, ...p } : g)) });
  switch (op.type) {
    case "goal.create":
      return { ...s, goals: [...s.goals, { id: op.id, year: op.year, position: op.position, archived_at: null, ...op.fields }] };
    case "goal.update": return patch(op.id, op.fields);
    case "goal.archive": return patch(op.id, { archived_at: op.archived ? new Date().toISOString() : null });
    case "goal.delete": return { ...s, goals: s.goals.filter((g) => g.id !== op.id), entries: s.entries.filter((e) => e[0] !== op.id) };
    case "goal.reorder": {
      const pos = new Map(op.ids.map((id, i) => [id, i]));
      return { ...s, goals: s.goals.map((g) => ({ ...g, position: pos.get(g.id) ?? g.position })).sort((a, b) => a.position - b.position) };
    }
    case "log": {
      const before = s.entries.find((e) => e[0] === op.goal && e[1] === op.day)?.[2] ?? 0;
      const amount = Math.round((Number(before) + op.delta) * 100) / 100;
      const rest = s.entries.filter((e) => !(e[0] === op.goal && e[1] === op.day));
      return { ...s, entries: amount > 0 ? [...rest, [op.goal, op.day, amount]] : rest };
    }
    case "journal": return { ...s, journal: [...s.journal.filter((j) => j.day !== op.day), { day: op.day, mood: op.mood, note: op.note }].sort((a, b) => a.day.localeCompare(b.day)) };
    case "review": {
      const { type: _, ...r } = op;
      return { ...s, reviews: [...s.reviews.filter((x) => x.week_start !== op.week_start), r].sort((a, b) => a.week_start.localeCompare(b.week_start)) };
    }
    case "profile": return { ...s, profile: { ...s.profile, ...op.fields } };
  }
}

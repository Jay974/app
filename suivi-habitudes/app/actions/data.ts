"use server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Op } from "@/lib/ops";
import type { Space } from "@/lib/model";
import { getUser } from "@/lib/server/session";
import { loadSpace } from "@/lib/server/space";
import { userClient } from "@/lib/server/supabase";

export type Result = { error?: "limit" | "premium" | "session" | "invalid" | "failed" };

async function run(sb: SupabaseClient, op: Op) {
  switch (op.type) {
    case "goal.create": return sb.from("goals").insert({ id: op.id, year: op.year, position: op.position, ...op.fields });
    case "goal.update": return sb.from("goals").update(op.fields).eq("id", op.id);
    case "goal.archive": return sb.from("goals").update({ archived_at: op.archived ? new Date().toISOString() : null }).eq("id", op.id);
    case "goal.delete": return sb.from("goals").delete().eq("id", op.id);
    case "goal.reorder": return (await Promise.all(op.ids.map((id, position) => sb.from("goals").update({ position }).eq("id", id)))).find((r) => r.error) ?? { error: null };
    case "log": return sb.rpc("log_progress", { p_goal: op.goal, p_day: op.day, p_delta: op.delta });
    case "journal": return op.mood === null && !op.note
      ? sb.from("journal").delete().eq("day", op.day)
      : sb.from("journal").upsert({ day: op.day, mood: op.mood, note: op.note }, { onConflict: "user_id,day" });
    case "review": { const { type: _, ...row } = op; return sb.from("reviews").upsert(row, { onConflict: "user_id,week_start" }); }
    case "profile": return null;
  }
}

/** Point d'entrée unique des modifications : session vérifiée, données validées, règles de la base appliquées. */
export async function mutate(input: unknown): Promise<Result> {
  const parsed = Op.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const op = parsed.data, user = await getUser();
  if (!user || user.needsCode) return { error: "session" };
  if (op.type === "log" && op.day > new Date(Date.now() + 864e5).toISOString().slice(0, 10)) return { error: "invalid" };
  const sb = await userClient();
  const { error } = op.type === "profile" ? await sb.from("profiles").update(op.fields).eq("id", user.id) : (await run(sb, op))!;
  if (!error) return {};
  if (error.message.includes("GOAL_LIMIT")) return { error: "limit" };
  if (error.message.includes("PREMIUM_REQUIRED") || (op.type === "review" && error.code === "42501")) return { error: "premium" };
  console.error("mutate", op.type, error.code);
  return { error: "failed" };
}

export async function loadYear(year: number): Promise<Space | null> {
  const user = await getUser();
  if (!user || user.needsCode || !Number.isInteger(year) || year < 2020 || year > 2100) return null;
  return loadSpace(await userClient(), year);
}

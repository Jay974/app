// Prouve qu'un client ne peut ni lire ni modifier l'espace d'un autre, ni s'offrir le Premium.
// Nécessite un Supabase de TEST (jamais la production) : SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: pub, SUPABASE_SECRET_KEY: secret } = process.env;
const skip = !url || !pub || !secret ? "Supabase de test non configuré" : false;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const goal = (o = {}) => ({ year: 2027, title: "Lire", unit: "livres", target: 24, start_date: "2027-01-01", end_date: "2027-12-31", ...o });

let admin: SupabaseClient, anon: SupabaseClient, alice: SupabaseClient, bob: SupabaseClient;
let aliceId = "", bobId = "", aliceGoal = "";

async function account(name: string) {
  const c = createClient(url!, pub!, opts);
  const email = `${name}-${crypto.randomUUID()}@example.com`;
  const made = await admin.auth.admin.createUser({ email, password: "MotDePasse-test-1", email_confirm: true });
  assert.ifError(made.error);
  assert.ifError((await c.auth.signInWithPassword({ email, password: "MotDePasse-test-1" })).error);
  return [c, made.data.user!.id] as const;
}

before(async () => {
  if (skip) return;
  admin = createClient(url!, secret!, opts);
  anon = createClient(url!, pub!, opts);
  [alice, aliceId] = await account("alice");
  [bob, bobId] = await account("bob");
  const g = await alice.from("goals").insert(goal()).select("id").single();
  assert.ifError(g.error);
  aliceGoal = g.data!.id;
  assert.ifError((await alice.rpc("log_progress", { p_goal: aliceGoal, p_day: "2027-01-01", p_delta: 1 })).error);
  assert.ifError((await alice.from("journal").insert({ day: "2027-01-01", mood: 4, note: "privé" })).error);
}, { timeout: 30000 });

const TABLES = ["profiles", "entitlements", "goals", "entries", "journal", "reviews", "push_subscriptions"];

test("un visiteur non connecté n'accède à aucune table ni fonction", { skip }, async () => {
  for (const t of TABLES) assert.ok((await anon.from(t).select("*")).error, t);
  assert.ok((await anon.rpc("year_snapshot", { p_year: 2027 })).error);
});

test("Bob ne voit aucune ligne d'Alice", { skip }, async () => {
  for (const t of TABLES) {
    const { data, error } = await bob.from(t).select("*");
    assert.ifError(error);
    assert.ok(!JSON.stringify(data).includes(aliceId), t);
  }
  const snap = await bob.rpc("year_snapshot", { p_year: 2027 });
  assert.deepEqual([snap.data.goals, snap.data.entries, snap.data.journal], [[], [], []]);
  assert.equal(snap.data.profile.id, bobId);
});

test("Bob ne peut ni modifier, ni supprimer, ni écrire chez Alice", { skip }, async () => {
  assert.deepEqual((await bob.from("goals").update({ title: "piraté" }).eq("id", aliceGoal).select()).data, []);
  assert.deepEqual((await bob.from("goals").delete().eq("id", aliceGoal).select()).data, []);
  assert.ok((await bob.from("goals").insert(goal({ user_id: aliceId }))).error);
  assert.ok((await bob.from("entries").insert({ goal_id: aliceGoal, day: "2027-01-02", amount: 1 })).error);
  assert.ok((await bob.from("entries").insert({ goal_id: aliceGoal, user_id: aliceId, day: "2027-01-02", amount: 1 })).error);
  assert.ok((await bob.from("journal").insert({ user_id: aliceId, day: "2027-01-02", note: "x" })).error);
  assert.ok((await bob.rpc("log_progress", { p_goal: aliceGoal, p_day: "2027-01-02", p_delta: 1 })).error);
  assert.equal((await alice.from("goals").select("title").eq("id", aliceGoal).single()).data!.title, "Lire");
});

test("un client ne peut pas s'attribuer le Premium", { skip }, async () => {
  assert.ok((await bob.from("entitlements").update({ plan: "premium", kind: "lifetime" }).eq("user_id", bobId)).error);
  assert.ok((await bob.from("entitlements").insert({ user_id: bobId, plan: "premium" })).error);
  assert.ok((await bob.from("profiles").update({ id: aliceId }).eq("id", bobId)).error);
  assert.ok((await bob.rpc("claim_reminders")).error);
  assert.ok((await bob.rpc("rate_limit", { p_key: "x", p_max: 1, p_seconds: 1 })).error);
});

test("l'offre gratuite s'arrête à 3 objectifs, même en parallèle ou par désarchivage", { skip }, async () => {
  const r = await Promise.all(Array.from({ length: 6 }, () => bob.from("goals").insert(goal()).select("id").single()));
  assert.equal(r.filter((x) => !x.error).length, 3);
  const old = await bob.from("goals").insert(goal({ archived_at: "2027-01-01T00:00:00Z" })).select("id").single();
  assert.match((await bob.from("goals").update({ archived_at: null }).eq("id", old.data!.id)).error!.message, /GOAL_LIMIT/);
  assert.match((await bob.from("profiles").update({ theme: "braise" }).eq("id", bobId)).error!.message, /PREMIUM_REQUIRED/);
  assert.match((await bob.from("profiles").update({ reminder_on: true }).eq("id", bobId)).error!.message, /PREMIUM_REQUIRED/);
  assert.ok((await bob.from("reviews").insert({ week_start: "2027-01-04", wins: "x" })).error);
});

test("le Premium ouvre les droits, et l'expiration les retire", { skip }, async () => {
  const set = (o: object) => admin.from("entitlements").update(o).eq("user_id", bobId);
  assert.ifError((await set({ plan: "premium", kind: "subscription", current_period_end: new Date(Date.now() + 864e5).toISOString() })).error);
  assert.ifError((await bob.from("goals").insert(goal())).error);
  assert.ifError((await bob.from("reviews").insert({ week_start: "2027-01-04", wins: "x" })).error);
  assert.ifError((await set({ current_period_end: new Date(Date.now() - 10 * 864e5).toISOString() })).error);
  assert.match((await bob.from("goals").insert(goal())).error!.message, /GOAL_LIMIT/);
  assert.equal((await bob.from("goals").select("id")).data!.length, 5, "les données existantes restent lisibles");
});

test("les pointages simultanés s'additionnent", { skip }, async () => {
  await Promise.all(Array.from({ length: 8 }, () => alice.rpc("log_progress", { p_goal: aliceGoal, p_day: "2027-02-01", p_delta: 1 })));
  const { data } = await alice.from("entries").select("amount").eq("day", "2027-02-01").single();
  assert.equal(Number(data!.amount), 8);
  assert.equal((await alice.rpc("log_progress", { p_goal: aliceGoal, p_day: "2027-02-01", p_delta: -20 })).data, 0);
});

test("le limiteur bloque après le nombre de tentatives autorisé", { skip }, async () => {
  const k = crypto.randomUUID(), out = [];
  for (let i = 0; i < 4; i++) out.push((await admin.rpc("rate_limit", { p_key: k, p_max: 3, p_seconds: 60 })).data);
  assert.deepEqual(out, [true, true, true, false]);
});

test("supprimer un compte efface toutes ses données", { skip }, async () => {
  assert.ifError((await admin.auth.admin.deleteUser(aliceId)).error);
  for (const t of ["goals", "entries", "journal"]) assert.deepEqual((await admin.from(t).select("*").eq("user_id", aliceId)).data, []);
});

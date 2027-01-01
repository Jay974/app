import { test } from "node:test";
import assert from "node:assert/strict";
import { dayLevels, goalStatus, indexEntries, localToday, stonesFor, streaks, weekStart, type Goal } from "../lib/model.ts";
import { applyOp, Op } from "../lib/ops.ts";
import { demoSpace } from "../lib/demo.ts";

const id = "11111111-1111-4111-8111-111111111111";
const goal: Goal = { id, year: 2027, title: "Lire", why: "", unit: "pages", target: 365, start_value: 0, step: 1, days: [1, 2, 3, 4, 5], start_date: "2027-01-01", end_date: "2027-12-31", position: 0, archived_at: null };
const st = (entries: [string, string, number][], today: string, g = goal) => goalStatus(g, indexEntries(entries), today);

test("aucun retard le premier jour, un seul jour manqué se voit le lendemain", () => {
  assert.equal(st([], "2027-01-01").state, "ontrack");
  assert.deepEqual([st([], "2027-01-02").state, st([], "2027-01-02").gap], ["late", 1]);
  assert.equal(st([], "2027-01-11").gap, 10);
});
test("avance, terminé, hors période", () => {
  assert.equal(st([[id, "2027-01-02", 8]], "2027-01-04").state, "ahead");
  assert.equal(st([[id, "2027-01-02", 365]], "2027-01-04").state, "done");
  assert.equal(st([], "2026-12-31").state, "notstarted");
  assert.equal(st([], "2028-01-01").state, "over");
});
test("la série saute les jours de repos et ne casse pas avant la fin du jour", () => {
  const d = ["2027-01-07", "2027-01-08", "2027-01-11"]; // jeudi, vendredi, (week-end libre), lundi
  const lv = dayLevels([goal], indexEntries(d.map((x) => [id, x, 1])));
  assert.deepEqual(streaks([goal], lv, "2027-01-12"), { current: 3, best: 3 });
  assert.deepEqual(streaks([goal], lv, "2027-01-13"), { current: 0, best: 3 });
});
test("pierres et dates", () => {
  assert.deepEqual([0, 1, 2, 3, 299, 300].map(stonesFor), [0, 1, 1, 2, 11, 12]);
  assert.equal(weekStart("2027-01-03"), "2026-12-28");
  assert.equal(localToday("Indian/Reunion", new Date("2026-12-31T21:00:00Z")), "2027-01-01");
  assert.equal(localToday("nimporte/quoi", new Date("2027-01-01T12:00:00Z")), "2027-01-01");
});
test("les modifications invalides sont refusées", () => {
  for (const bad of [
    { type: "profile", fields: { plan: "premium" } }, { type: "log", goal: id, day: "2027-02-30", delta: 1 }, { type: "log", goal: id, day: "2027-02-03", delta: 0 },
    { type: "goal.update", id, fields: { ...goal } }, { type: "rien" },
  ]) assert.equal(Op.safeParse(bad).success, false, JSON.stringify(bad));
});
test("pointer puis annuler revient à l'état de départ", () => {
  const s = demoSpace("2027-03-01"), g = s.goals[0].id;
  const a = applyOp(s, { type: "log", goal: g, day: "2027-03-01", delta: 1 });
  assert.equal(a.entries.length, s.entries.length + 1);
  assert.equal(applyOp(a, { type: "log", goal: g, day: "2027-03-01", delta: -1 }).entries.length, s.entries.length);
});

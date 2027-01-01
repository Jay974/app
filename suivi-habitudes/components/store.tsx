"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { loadYear, mutate } from "@/app/actions/data";
import { demoSpace } from "@/lib/demo";
import { active, dayLevels, FREE_GOALS, goalStatus, indexEntries, localToday, scheduled, stonesFor, streaks, type Goal, type Index, type Space } from "@/lib/model";
import { applyOp, type Op } from "@/lib/ops";
import type { Offer } from "@/lib/server/stripe";

export type Mode = "live" | "demo";
export type Account = { email: string; mfa: boolean; pushKey: string | null; offers: Offer[] };
export type Party = { kind: "stone"; index: number } | { kind: "goal"; title: string };
type Editor = { goal?: Goal } | null;
type Store = {
  space: Space; mode: Mode; base: string; today: string; account: Account;
  idx: Index; levels: Map<string, number>; lit: number; stones: number; streak: { current: number; best: number };
  dispatch: (op: Op) => Promise<boolean>; goYear: (y: number) => Promise<void>; peekYear: (y: number) => Promise<Space | null>; reset: (empty: boolean) => void;
  toast: string; say: (t: string) => void; party: Party | null; endParty: () => void;
  editor: Editor; openEditor: (e: Editor) => void; canAdd: boolean; upsell: string; setUpsell: (t: string) => void;
};
const Ctx = createContext<Store | null>(null);
export const useSpace = () => { const s = useContext(Ctx); if (!s) throw new Error("SpaceProvider manquant"); return s; };

const ERRORS = {
  session: "Ta session a expiré. Reconnecte-toi pour continuer.", invalid: "Cette valeur n'est pas acceptée.",
  failed: "Pas enregistré. Vérifie ta connexion et recommence.",
};

/** Petit choc de pierre, synthétisé : aucun fichier audio à charger. */
function knock() {
  try {
    const a = new AudioContext(), t = a.currentTime;
    for (const [f, g] of [[420, 0.25], [1130, 0.1]]) {
      const o = a.createOscillator(), v = a.createGain();
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.09);
      v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.connect(v).connect(a.destination); o.start(t); o.stop(t + 0.13);
    }
    setTimeout(() => a.close(), 400);
  } catch {}
}

export function SpaceProvider({ initial, mode, initialToday, account, children }: { initial: Space; mode: Mode; initialToday: string; account: Account; children: ReactNode }) {
  const [space, setSpace] = useState(initial);
  const [today, setToday] = useState(initialToday);
  const [toast, say] = useState("");
  const [party, setParty] = useState<Party | null>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [upsell, setUpsell] = useState("");
  const ref = useRef(space);
  const put = useCallback((s: Space) => { ref.current = s; setSpace(s); }, []);

  // Le jour change pendant que l'app est ouverte, ou au retour dessus.
  const tz = space.profile.timezone;
  useEffect(() => {
    if (mode === "demo") return;
    const tick = () => setToday(localToday(tz));
    tick();
    const i = setInterval(tick, 60e3);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", tick); };
  }, [mode, tz]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => say(""), 4500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { document.documentElement.dataset.theme = space.profile.theme; }, [space.profile.theme]);

  const idx = useMemo(() => indexEntries(space.entries), [space.entries]);
  const levels = useMemo(() => dayLevels(space.goals, idx), [space.goals, idx]);
  const lit = levels.size, stones = stonesFor(lit);
  const streak = useMemo(() => streaks(space.goals, levels, today), [space.goals, levels, today]);

  const dispatch = useCallback(async (op: Op) => {
    const before = ref.current, after = applyOp(before, op);
    put(after);
    if (op.type === "log" && op.delta > 0) {
      if (after.profile.sound_on) knock();
      const n = (s: Space) => stonesFor(dayLevels(s.goals, indexEntries(s.entries)).size);
      const g = after.goals.find((x) => x.id === op.goal);
      const done = (s: Space) => g && goalStatus(g, indexEntries(s.entries), today).state === "done";
      if (n(after) > n(before)) setParty({ kind: "stone", index: n(after) - 1 });
      else if (g && done(after) && !done(before)) setParty({ kind: "goal", title: g.title });
    }
    if (mode === "demo") return true;
    const r = await mutate(op).catch(() => ({ error: "failed" as const }));
    if (!r.error) return true;
    // Refusé : on revient à ce que contient vraiment la base.
    const truth = await loadYear(before.year).catch(() => null);
    put(truth ?? before);
    if (r.error === "limit") setUpsell(ref.current.plan.premium ? "" : `L'offre gratuite va jusqu'à ${FREE_GOALS} objectifs.`);
    else if (r.error === "premium") setUpsell("Cette fonction fait partie du Premium.");
    else say(ERRORS[r.error]);
    return false;
  }, [mode, put, today]);

  const peekYear = useCallback(async (y: number) => (mode === "demo" ? null : loadYear(y).catch(() => null)), [mode]);
  const goYear = useCallback(async (y: number) => {
    const s = mode === "demo" ? { ...demoSpace(today, true), year: y, years: ref.current.years, profile: ref.current.profile } : await loadYear(y).catch(() => null);
    if (s) put(s); else say("Cette année n'a pas pu être chargée.");
  }, [mode, put, today]);
  const reset = useCallback((empty: boolean) => put(demoSpace(today, empty)), [put, today]);

  const canAdd = space.plan.premium || active(space.goals).length < FREE_GOALS;
  const openEditor = useCallback((e: Editor) => {
    if (e && !e.goal && !ref.current.plan.premium && active(ref.current.goals).length >= FREE_GOALS) setUpsell(`L'offre gratuite va jusqu'à ${FREE_GOALS} objectifs.`);
    else setEditor(e);
  }, []);

  return <Ctx.Provider value={{
    space, mode, base: mode === "demo" ? "/demo" : "/app", today, account, idx, levels, lit, stones, streak, dispatch, goYear, peekYear, reset,
    toast, say, party, endParty: () => setParty(null), editor, openEditor, canAdd, upsell, setUpsell,
  }}>{children}</Ctx.Provider>;
}

/** Objectifs à montrer un jour donné : ceux prévus, plus ceux pointés quand même. */
export function useDay(day: string) {
  const { space, idx } = useSpace();
  const due = scheduled(space.goals, day);
  const extra = active(space.goals).filter((g) => !due.includes(g) && idx.get(g.id)?.has(day));
  const off = active(space.goals).filter((g) => !due.includes(g) && !extra.includes(g) && day >= g.start_date && day <= g.end_date);
  return { list: [...due, ...extra], off, amount: (g: Goal) => idx.get(g.id)?.get(day) ?? 0 };
}

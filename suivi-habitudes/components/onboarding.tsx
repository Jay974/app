"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FREE_GOALS, num, TEMPLATES } from "@/lib/model";
import { scaled } from "./goal-views";
import { Scene } from "./scene";
import { useSpace } from "./store";

const WORDS = ["TENIR", "OSER", "AVANCER", "CALME", "CLARTÉ", "LIBRE"];

export function Onboarding() {
  const { space, dispatch, today, base, mode, reset } = useSpace(), router = useRouter();
  const [step, setStep] = useState(0), [name, setName] = useState(mode === "demo" ? "" : space.profile.first_name), [word, setWord] = useState("TENIR");
  const [picks, setPicks] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const first = `${space.year}-01-01`, last = `${space.year}-12-31`, start = today > `${space.year}-01-07` ? today : first;
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, [step]);
  const finish = async () => {
    if (busy) return;
    setBusy(true);
    if (mode === "demo") reset(true);
    let i = 0;
    for (const t of TEMPLATES.filter((x) => picks.includes(x.title))) {
      const ok = await dispatch({ type: "goal.create", id: crypto.randomUUID(), year: space.year, position: i++, fields: { title: t.title, why: "", unit: t.unit, target: scaled(t, start, last), step: t.step, days: t.days ?? [1, 2, 3, 4, 5, 6, 7], start_value: 0, start_date: start, end_date: last } });
      if (!ok) break;
    }
    const ok = await dispatch({ type: "profile", fields: { first_name: name.trim(), word: word.trim().toUpperCase() || "TENIR", onboarded_at: new Date().toISOString(), ...(mode === "live" ? { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris" } : {}) } });
    if (ok) router.push(`${base}/aujourdhui`); else setBusy(false);
  };
  const next = (e: React.FormEvent) => { e.preventDefault(); setStep(step + 1); };
  return (
    <div className="onb">
      <Scene word={step >= 1 ? word || " " : undefined} stones={0} />
      <div className="onb-card">
        <p className="dots" aria-label={`Étape ${step + 1} sur 4`}>{[0, 1, 2, 3].map((i) => <i key={i} className={i <= step ? "on" : ""} />)}</p>
        {step === 0 ? <form onSubmit={next} className="stack"><h1 ref={title} tabIndex={-1}>{space.year} n'attend que toi</h1><label className="field"><span>Ton prénom</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" required /></label><button className="btn">Continuer</button></form> : null}
        {step === 1 ? <form onSubmit={next} className="stack"><h1 ref={title} tabIndex={-1}>Un mot pour ton année</h1><p>Il restera gravé derrière ton cairn.</p><div className="chips">{WORDS.map((w) => <button type="button" key={w} className={w === word ? "on" : ""} onClick={() => setWord(w)}>{w}</button>)}</div><label className="field"><span>Ou le tien, 12 lettres maximum</span><input value={word} onChange={(e) => setWord(e.target.value.toUpperCase())} maxLength={12} required /></label><div className="row"><button className="btn">Continuer</button><button type="button" className="btn ghost" onClick={() => setStep(0)}>Retour</button></div></form> : null}
        {step === 2 ? <form onSubmit={next} className="stack"><h1 ref={title} tabIndex={-1}>Choisis jusqu'à {FREE_GOALS} objectifs</h1><p>Les cibles tiennent compte du temps qu'il reste. Tu pourras tout modifier.</p><div className="picks">{TEMPLATES.map((t) => { const on = picks.includes(t.title); return <button type="button" key={t.title} aria-pressed={on} className={on ? "on" : ""} disabled={!on && picks.length >= FREE_GOALS} onClick={() => setPicks(on ? picks.filter((x) => x !== t.title) : [...picks, t.title])}><b>{t.title}</b><span>{num(scaled(t, start, last))} {t.unit}</span></button>; })}</div><div className="row"><button className="btn">{picks.length ? "Continuer" : "Je les écrirai moi-même"}</button><button type="button" className="btn ghost" onClick={() => setStep(1)}>Retour</button></div></form> : null}
        {step === 3 ? <div className="stack"><h1 ref={title} tabIndex={-1}>{name.trim() || "Ton"} {space.year}</h1><p>Chaque jour où tu tiens au moins un objectif compte. À 1, 3, 7 puis 14 jours, une pierre se pose. Il y en a douze.</p><Hold onDone={finish} busy={busy} /><button type="button" className="linkish" onClick={() => setStep(2)}>Retour</button></div> : null}
      </div>
    </div>
  );
}

/** Maintenir pour s'engager. Au clavier ou avec un lecteur d'écran, un simple appui suffit. */
function Hold({ onDone, busy }: { onDone: () => void; busy: boolean }) {
  const [on, setOn] = useState(false), t = useRef<ReturnType<typeof setTimeout>>(undefined), fired = useRef(false);
  const go = () => { if (fired.current) return; fired.current = true; navigator.vibrate?.(30); onDone(); };
  const down = () => { fired.current = false; setOn(true); t.current = setTimeout(go, 1100); };
  const up = () => { setOn(false); clearTimeout(t.current); };
  return <button className={`btn hold ${on || busy ? "on" : ""}`} disabled={busy} onPointerDown={down} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} onClick={(e) => { if (e.detail === 0) { fired.current = false; go(); } }}><span>{busy ? "On y va…" : "Maintiens pour t'engager"}</span></button>;
}

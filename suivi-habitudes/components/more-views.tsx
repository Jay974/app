"use client";
import Link from "next/link";
import { useState } from "react";
import { active, addDays, DAY_NAMES, diffDays, frDay, goalStatus, isoDow, MONTHS, num, scheduled, weekStart } from "@/lib/model";
import { YearGrid } from "./main-views";
import { useSpace } from "./store";
import { Icon } from "./ui";

export function Locked({ title, children }: { title: string; children: React.ReactNode }) {
  const { base } = useSpace();
  return <section className="locked"><Icon n="lock" /><div><h2>{title}</h2><p>{children}</p><Link className="btn" href={`${base}/premium`}>Voir le Premium</Link></div></section>;
}

const Cols = ({ data, label }: { data: { k: string; v: number | null; t: string }[]; label: string }) => (
  <div className="cols" role="img" aria-label={`${label} : ${data.filter((d) => d.v !== null).map((d) => d.t).join(", ")}`}>
    {data.map((d) => <div key={d.k} title={d.t}><em>{d.v === null ? "" : Math.round(d.v * 100)}</em><span>{d.v === null ? null : <i style={{ height: `${d.v * 100}%` }} />}</span><small>{d.k}</small></div>)}
  </div>
);

export function StatsView() {
  const { space, idx, levels, today, streak, lit } = useSpace();
  const first = `${space.year}-01-01`, n = Math.min(diffDays(today, first) + 1, diffDays(`${space.year}-12-31`, first) + 1);
  const dow = Array.from({ length: 7 }, () => [0, 0]), mon = Array.from({ length: 12 }, () => [0, 0]);
  for (let i = 0; i < n; i++) {
    const d = addDays(first, i);
    for (const g of scheduled(space.goals, d)) { const ok = idx.get(g.id)?.has(d) ? 1 : 0; for (const t of [dow[isoDow(d) - 1], mon[Number(d.slice(5, 7)) - 1]]) { t[0] += ok; t[1]++; } }
  }
  const rate = ([a, b]: number[]) => (b ? a / b : null), all = rate(mon.reduce((s, m) => [s[0] + m[0], s[1] + m[1]], [0, 0]));
  const ranked = dow.map((x, i) => [rate(x), i] as const).filter((x) => x[0] !== null).sort((a, b) => b[0]! - a[0]!);
  const moods = space.journal.filter((j) => j.mood), avg = (l: typeof moods) => (l.length ? l.reduce((s, j) => s + j.mood!, 0) / l.length : 0);
  const good = avg(moods.filter((j) => levels.has(j.day))), bad = avg(moods.filter((j) => !levels.has(j.day)));
  return (
    <>
      <h1 className="title">Statistiques</h1>
      <dl className="facts">
        <div><dt>Jours tenus</dt><dd>{lit}</dd></div><div><dt>Série en cours</dt><dd>{streak.current}</dd></div>
        <div><dt>Meilleure série</dt><dd>{streak.best}</dd></div><div><dt>Régularité</dt><dd>{all === null ? "–" : `${Math.round(all * 100)} %`}</dd></div>
      </dl>
      <YearGrid />
      {!space.plan.premium ? <Locked title="Comprends ce qui te fait tenir">Ta régularité mois par mois, ton jour fort, ton jour fragile et la projection de chaque objectif jusqu'à sa date de fin.</Locked> : (
        <>
          <section><div className="sec"><h2>Régularité par mois</h2><p>en % du prévu</p></div><Cols label="Régularité par mois" data={MONTHS.map((m, i) => ({ k: m.replace(".", ""), v: rate(mon[i]), t: `${m} ${Math.round((rate(mon[i]) ?? 0) * 100)} %` }))} /></section>
          <section><div className="sec"><h2>Par jour de la semaine</h2><p>en % du prévu</p></div><Cols label="Régularité par jour" data={DAY_NAMES.map((d, i) => ({ k: d.slice(0, 3), v: rate(dow[i]), t: `${d} ${Math.round((rate(dow[i]) ?? 0) * 100)} %` }))} />
            {n >= 14 && ranked.length > 1 && ranked[0][0]! - ranked.at(-1)![0]! > 0.05 ? <p className="note">Ton jour fort : le {DAY_NAMES[ranked[0][1]]}. Ton jour fragile : le {DAY_NAMES[ranked.at(-1)![1]]}. Prévois plus léger ce jour-là.</p> : null}
          </section>
          <section><div className="sec"><h2>À ce rythme</h2><p>en fin de période</p></div>
            <ul className="plain">{active(space.goals).map((g) => { const s = goalStatus(g, idx, today); return <li key={g.id}><span>{g.title}</span><span className={s.projection < g.target && s.state !== "done" ? "late-t" : ""}>{num(Math.round(s.projection))} sur {num(g.target)} {g.unit}</span></li>; })}</ul>
          </section>
          {good && bad && moods.length >= 10 ? <section><h2>Humeur</h2><p className="note">Tu notes tes journées {num(Math.round(good * 10) / 10)}/5 quand tu tiens, contre {num(Math.round(bad * 10) / 10)}/5 les autres jours.</p></section> : null}
        </>
      )}
    </>
  );
}

export const MOODS = ["Orage", "Pluie", "Nuages", "Éclaircies", "Grand beau"];
export function JournalView() {
  const { space, today, dispatch, say } = useSpace();
  const [day, setDay] = useState(today), cur = space.journal.find((j) => j.day === day);
  const list = [...space.journal].reverse().filter((j) => j.day !== day);
  const min = `${space.year}-01-01`;
  return (
    <>
      <h1 className="title">Journal</h1>
      <div className="daynav">
        <button className="round" aria-label="Jour précédent" disabled={day <= min} onClick={() => setDay(addDays(day, -1))}><Icon n="left" /></button>
        <p><b>{day === today ? "Aujourd'hui" : frDay(day, { weekday: "long" })}</b> {frDay(day, { day: "numeric", month: "long" })}</p>
        <button className="round" aria-label="Jour suivant" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}><Icon n="right" /></button>
      </div>
      <Entry key={day} day={day} mood={cur?.mood ?? null} note={cur?.note ?? ""} save={(mood, note) => dispatch({ type: "journal", day, mood, note }).then((ok) => ok && say("Noté."))} />
      <Weekly />
      {list.length ? <section><h2>Relire</h2><ul className="past">{list.slice(0, 60).map((j) => <li key={j.day}><button onClick={() => { setDay(j.day); scrollTo({ top: 0, behavior: "smooth" }); }}>{j.mood ? <Icon n={`m${j.mood}`} size={26} /> : <span />}<span><b>{frDay(j.day, { weekday: "short", day: "numeric", month: "long" })}</b>{j.note || (j.mood ? MOODS[j.mood - 1] : "")}</span></button></li>)}</ul></section> : null}
    </>
  );
}
function Entry({ mood: m0, note: n0, save }: { day: string; mood: number | null; note: string; save: (m: number | null, n: string) => void }) {
  const [mood, setMood] = useState(m0), [note, setNote] = useState(n0);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); save(mood, note.trim()); }}>
      <div className="moods" role="group" aria-label="Météo intérieure">{MOODS.map((t, i) => <button type="button" key={t} aria-pressed={mood === i + 1} className={mood === i + 1 ? "on" : ""} onClick={() => setMood(mood === i + 1 ? null : i + 1)}><Icon n={`m${i + 1}`} size={30} /><span>{t}</span></button>)}</div>
      <label className="field"><span>Ce que tu retiens de la journée</span><textarea rows={4} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <div className="row"><button className="btn" disabled={mood === m0 && note.trim() === n0}>Enregistrer</button></div>
    </form>
  );
}
function Weekly() {
  const { space, today, levels } = useSpace(), [w, setW] = useState(weekStart(today));
  if (!space.plan.premium) return <Locked title="Le bilan de la semaine">Trois questions chaque dimanche : ce qui a marché, ce qui a bloqué, et le prochain pas.</Locked>;
  const held = Array.from({ length: 7 }, (_, i) => addDays(w, i)).filter((d) => levels.has(d)).length;
  return (
    <section>
      <div className="sec"><h2>Bilan de la semaine</h2><p>{held} jour{held > 1 ? "s" : ""} tenu{held > 1 ? "s" : ""} sur 7</p></div>
      <div className="daynav">
        <button className="round" aria-label="Semaine précédente" disabled={w <= `${space.year}-01-01`} onClick={() => setW(addDays(w, -7))}><Icon n="left" /></button>
        <p>du {frDay(w, { day: "numeric", month: "long" })} au {frDay(addDays(w, 6), { day: "numeric", month: "long" })}</p>
        <button className="round" aria-label="Semaine suivante" disabled={w >= weekStart(today)} onClick={() => setW(addDays(w, 7))}><Icon n="right" /></button>
      </div>
      <ReviewForm key={w} w={w} />
    </section>
  );
}
function ReviewForm({ w }: { w: string }) {
  const { space, dispatch, say } = useSpace(), r = space.reviews.find((x) => x.week_start === w);
  const [f, set] = useState({ wins: r?.wins ?? "", blocks: r?.blocks ?? "", next_step: r?.next_step ?? "" });
  const q = [["wins", "Ce qui a marché"], ["blocks", "Ce qui a bloqué"], ["next_step", "Mon prochain pas"]] as const;
  return <form className="stack" onSubmit={(e) => { e.preventDefault(); dispatch({ type: "review", week_start: w, ...f }).then((ok) => ok && say("Bilan enregistré.")); }}>{q.map(([k, l]) => <label className="field" key={k}><span>{l}</span><textarea rows={2} maxLength={1000} value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} /></label>)}<div className="row"><button className="btn">Enregistrer le bilan</button></div></form>;
}

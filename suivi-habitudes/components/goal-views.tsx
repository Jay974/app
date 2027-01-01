"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addDays, DAY_LETTERS, DAY_NAMES, diffDays, frDay, goalStatus, isoDow, num, qty, TEMPLATES, type Template } from "@/lib/model";
import { Bar, statusText } from "./main-views";
import { useSpace } from "./store";
import { Icon, Modal } from "./ui";

/** Adapte une cible annuelle au temps qu'il reste, arrondie à un nombre facile à retenir. */
export function scaled(t: Template, start: string, end: string) {
  const raw = (t.target * (diffDays(end, start) + 1)) / 365, unit = raw >= 1000 ? 100 : raw >= 100 ? 10 : raw >= 20 ? 5 : 1;
  return Math.max(t.step, Math.round(raw / unit) * unit);
}

export function GoalEditor() {
  const { editor, openEditor } = useSpace();
  return <Modal open={Boolean(editor)} onClose={() => openEditor(null)} label={editor?.goal ? "Modifier l'objectif" : "Nouvel objectif"}><Form key={editor?.goal?.id ?? "new"} /></Modal>;
}

function Form() {
  const { editor, openEditor, space, today, dispatch, say } = useSpace();
  const g = editor?.goal, first = `${space.year}-01-01`, last = `${space.year}-12-31`;
  const start0 = g?.start_date ?? (today > `${space.year}-01-07` && today <= last ? today : first);
  const [f, set] = useState({
    title: g?.title ?? "", why: g?.why ?? "", unit: g?.unit ?? "fois", target: String(g?.target ?? ""), step: String(g?.step ?? 1), start_value: String(g?.start_value ?? 0),
    days: g?.days ?? [1, 2, 3, 4, 5, 6, 7], start_date: start0, end_date: g?.end_date ?? last,
  });
  const [err, setErr] = useState("");
  const up = (k: keyof typeof f) => (e: { target: { value: string } }) => set({ ...f, [k]: e.target.value });
  const n = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
  const use = (t: Template) => set({ ...f, title: t.title, unit: t.unit, step: String(t.step), target: String(scaled(t, f.start_date, f.end_date)), days: t.days ?? [1, 2, 3, 4, 5, 6, 7] });
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const fields = { title: f.title.trim(), why: f.why.trim(), unit: f.unit.trim(), target: n(f.target), step: n(f.step), start_value: n(f.start_value), days: f.days, start_date: f.start_date, end_date: f.end_date };
    if (!fields.title || !fields.unit) return setErr("Donne un nom et une unité à ton objectif.");
    if (!(fields.target > 0) || !(fields.step > 0) || !(fields.start_value >= 0)) return setErr("Les quantités doivent être des nombres positifs.");
    if (!fields.start_date || !fields.end_date || fields.end_date <= fields.start_date) return setErr("La date de fin doit venir après la date de début.");
    if (!fields.days.length) return setErr("Choisis au moins un jour.");
    dispatch(g ? { type: "goal.update", id: g.id, fields } : { type: "goal.create", id: crypto.randomUUID(), year: space.year, position: space.goals.length, fields }).then((ok) => ok && say(g ? "Objectif modifié." : "Objectif gravé."));
    openEditor(null);
  };
  const per = n(f.target) > 0 && f.end_date > f.start_date ? ((n(f.target) - n(f.start_value)) / (diffDays(f.end_date, f.start_date) + 1)) * 7 : 0;
  return (
    <form onSubmit={save} className="stack">
      <h2>{g ? "Modifier l'objectif" : "Nouvel objectif"}</h2>
      {!g ? <div className="chips">{TEMPLATES.map((t) => <button type="button" key={t.title} className={f.title === t.title ? "on" : ""} onClick={() => use(t)}>{t.title}</button>)}</div> : null}
      <label className="field"><span>Mon objectif</span><input value={f.title} onChange={up("title")} maxLength={60} placeholder="Ex. Courir" required /></label>
      <div className="two">
        <label className="field"><span>Je vise</span><input value={f.target} onChange={up("target")} inputMode="decimal" placeholder="150" required /></label>
        <label className="field"><span>Unité</span><input value={f.unit} onChange={up("unit")} maxLength={20} placeholder="séances" required /></label>
      </div>
      <div className="two">
        <label className="field"><span>Ajouté à chaque pointage</span><input value={f.step} onChange={up("step")} inputMode="decimal" required /></label>
        <label className="field"><span>Déjà fait</span><input value={f.start_value} onChange={up("start_value")} inputMode="decimal" required /></label>
      </div>
      <fieldset className="field"><legend>Jours prévus</legend><div className="days">{DAY_LETTERS.map((l, i) => { const on = f.days.includes(i + 1); return <button type="button" key={i} aria-pressed={on} aria-label={DAY_NAMES[i]} className={on ? "on" : ""} onClick={() => set({ ...f, days: on ? f.days.filter((d) => d !== i + 1) : [...f.days, i + 1].sort() })}>{l}</button>; })}</div></fieldset>
      <div className="two">
        <label className="field"><span>Début</span><input type="date" value={f.start_date} min={first} max={last} onChange={up("start_date")} required /></label>
        <label className="field"><span>Fin</span><input type="date" value={f.end_date} min={first} max={last} onChange={up("end_date")} required /></label>
      </div>
      <label className="field"><span>Pourquoi c'est important (facultatif)</span><input value={f.why} onChange={up("why")} maxLength={200} placeholder="Tu le reliras les jours sans envie" /></label>
      {per > 0 ? <p className="note">Soit environ {num(Math.ceil(per * 10) / 10)} {f.unit} par semaine.</p> : null}
      <p className="msg bad" role="alert">{err}</p>
      <div className="row"><button className="btn">{g ? "Enregistrer" : "Graver l'objectif"}</button><button type="button" className="btn ghost" onClick={() => openEditor(null)}>Annuler</button></div>
    </form>
  );
}

export function GoalView({ id }: { id: string }) {
  const { space, idx, today, dispatch, openEditor, base, say, canAdd, setUpsell } = useSpace();
  const router = useRouter(), g = space.goals.find((x) => x.id === id);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState(today);
  const [kill, setKill] = useState(false);
  if (!g) return <div className="empty"><p>Cet objectif n'existe pas ou a été supprimé.</p><Link className="btn" href={base}>Retour à mon année</Link></div>;
  const s = goalStatus(g, idx, today), days = idx.get(g.id), first = `${month}-01`;
  const shift = (n: number) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
  const len = diffDays(`${shift(1)}-01`, first), last = today < g.end_date ? today : g.end_date, a = days?.get(day) ?? 0;
  const editable = day >= g.start_date && day <= last;
  return (
    <>
      <p className="crumb"><Link href={base}><Icon n="left" size={18} />Mon année</Link></p>
      <header className="lead"><p className="big">{num(s.current)}</p><div><h1>{g.title}</h1><p className={s.state === "late" ? "late-t" : "acc-t"}>sur {num(g.target)} {g.unit}. {statusText(g, s)}</p></div></header>
      <Bar value={s.percent} mark={s.expectedPercent} late={s.state === "late"} />
      {g.why ? <blockquote>{g.why}</blockquote> : null}
      <dl className="facts">
        <div><dt>Il reste</dt><dd>{qty(Math.max(0, Math.round((g.target - s.current) * 100) / 100), g.unit)}</dd></div>
        <div><dt>Pour finir à temps</dt><dd>{s.state === "done" ? "C'est fait" : `${num(Math.ceil(s.perWeek * 10) / 10)} / semaine`}</dd></div>
        <div><dt>À ce rythme, à la fin</dt><dd>{num(Math.round(s.projection))} {g.unit}</dd></div>
        <div><dt>Jours pointés</dt><dd>{days?.size ?? 0}</dd></div>
      </dl>
      <section>
        <div className="daynav">
          <button className="round" aria-label="Mois précédent" disabled={month <= g.start_date.slice(0, 7)} onClick={() => setMonth(shift(-1))}><Icon n="left" /></button>
          <p><b>{frDay(first, { month: "long", year: "numeric" })}</b></p>
          <button className="round" aria-label="Mois suivant" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shift(1))}><Icon n="right" /></button>
        </div>
        <div className="cal">
          {DAY_LETTERS.map((l, i) => <span key={i} aria-hidden="true">{l}</span>)}
          {Array.from({ length: len }, (_, i) => { const d = addDays(first, i), v = days?.get(d); return <button key={d} style={i ? undefined : { gridColumnStart: isoDow(first) }} className={`${v ? "on" : ""} ${d === day ? "sel" : ""}`} disabled={d > today} aria-label={`${frDay(d)} : ${v ? qty(v, g.unit) : "rien"}`} onClick={() => setDay(d)}>{i + 1}</button>; })}
        </div>
        <div className="fix">
          <p><b>{frDay(day, { weekday: "long", day: "numeric", month: "long" })}</b><br />{a ? qty(a, g.unit) : "Rien de pointé"}</p>
          <button className="round" aria-label="Retirer" disabled={!a || !editable} onClick={() => dispatch({ type: "log", goal: g.id, day, delta: -Math.min(a, g.step) })}><Icon n="minus" /></button>
          <button className="round fill" aria-label="Ajouter" disabled={!editable} onClick={() => dispatch({ type: "log", goal: g.id, day, delta: g.step })}><Icon n="plus" /></button>
        </div>
      </section>
      <div className="row">
        <button className="btn" onClick={() => openEditor({ goal: g })}>Modifier</button>
        <button className="btn ghost" onClick={() => { if (g.archived_at && !canAdd) return setUpsell("Ton offre ne permet pas un objectif actif de plus."); dispatch({ type: "goal.archive", id: g.id, archived: !g.archived_at }).then((ok) => { if (ok) { say(g.archived_at ? "Objectif réactivé." : "Objectif archivé. Ses jours restent comptés."); router.push(base); } }); }}>{g.archived_at ? "Réactiver" : "Archiver"}</button>
        <button className="btn ghost danger" onClick={() => setKill(true)}>Supprimer</button>
      </div>
      <Modal open={kill} onClose={() => setKill(false)} label="Supprimer l'objectif">
        <h2>Supprimer « {g.title} » ?</h2><p>Tous ses pointages seront effacés, et ton cairn peut perdre des pierres. Pour garder l'historique, archive-le plutôt.</p>
        <div className="row"><button className="btn danger-fill" onClick={() => { router.push(base); dispatch({ type: "goal.delete", id: g.id }).then((ok) => ok && say("Objectif supprimé.")); }}>Supprimer</button><button className="btn ghost" onClick={() => setKill(false)}>Garder</button></div>
      </Modal>
    </>
  );
}

export function ArchivesView() {
  const { space, idx, today, base } = useSpace();
  const list = space.goals.filter((g) => g.archived_at);
  return (
    <>
      <p className="crumb"><Link href={base}><Icon n="left" size={18} />Mon année</Link></p>
      <h1 className="title">Archives</h1>
      {list.length ? <ul className="plain">{list.map((g) => <li key={g.id}><Link href={`${base}/objectif/${g.id}`}>{g.title}</Link><span>{num(goalStatus(g, idx, today).current)} / {num(g.target)} {g.unit}</span></li>)}</ul> : <p className="empty">Les objectifs que tu mets de côté arrivent ici. Leurs jours tenus continuent de compter.</p>}
    </>
  );
}

export function ReorderGoals() {
  const { space, dispatch } = useSpace(), list = space.goals.filter((g) => !g.archived_at);
  const move = (i: number, d: number) => { const ids = list.map((g) => g.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; dispatch({ type: "goal.reorder", ids }); };
  if (list.length < 2) return <p className="note">L'ordre se règle dès que tu as deux objectifs.</p>;
  return <ul className="plain">{list.map((g, i) => <li key={g.id}><span>{g.title}</span><span className="mini"><button className="round" aria-label={`Monter ${g.title}`} disabled={!i} onClick={() => move(i, -1)}><Icon n="up" size={18} /></button><button className="round" aria-label={`Descendre ${g.title}`} disabled={i === list.length - 1} onClick={() => move(i, 1)}><Icon n="down" size={18} /></button></span></li>)}</ul>;
}

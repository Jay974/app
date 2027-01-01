"use client";
import Link from "next/link";
import { useState } from "react";
import { active, addDays, clampDay, diffDays, frDay, goalStatus, isoDow, MONTHS, num, overall, qty, STONES, type Goal } from "@/lib/model";
import { shareCairn } from "./share";
import { useDay, useSpace } from "./store";
import { Icon } from "./ui";

export function statusText(g: Goal, s: ReturnType<typeof goalStatus>) {
  const gap = qty(s.gap, g.unit);
  return { done: "Objectif atteint", late: `Retard\u00a0: ${gap}`, ahead: `Avance\u00a0: ${gap}`, ontrack: "Dans les temps", notstarted: `Commence le ${frDay(g.start_date, { day: "numeric", month: "long" })}`, over: "Période terminée" }[s.state];
}

export function Bar({ value, mark, late }: { value: number; mark?: number; late?: boolean }) {
  return (
    <div className={`bar ${late ? "late" : ""}`}>
      <i style={{ width: `${value * 100}%` }} />
      {mark !== undefined && mark > 0.005 && mark < 1 ? <b style={{ left: `${mark * 100}%` }} title="Où tu devrais en être aujourd'hui" /> : null}
    </div>
  );
}

export function YearView() {
  const { space, idx, today, dispatch, openEditor, base, levels, goYear, peekYear, say, mode } = useSpace();
  const goals = active(space.goals), o = overall(space.goals, idx, today), thisYear = Number(today.slice(0, 4));
  const total = diffDays(`${space.year}-12-31`, `${space.year}-01-01`) + 1;
  const gone = Math.min(Math.max(diffDays(today, `${space.year}-01-01`), 0), total);
  const month = space.year === thisYear ? Number(today.slice(5, 7)) : space.year < thisYear ? 13 : 0;
  const years = [...new Set([...space.years, thisYear, ...(Number(today.slice(5, 7)) >= 11 ? [thisYear + 1] : []), space.year])].sort();
  const canCopy = mode === "live" && !goals.length;
  const copy = async () => {
    const old = await peekYear(space.year - 1);
    const list = old ? active(old.goals) : [];
    if (!list.length) return say(`Aucun objectif trouvé en ${space.year - 1}.`);
    for (const [i, g] of list.entries()) {
      const { title, why, unit, target, step, days } = g;
      if (!(await dispatch({ type: "goal.create", id: crypto.randomUUID(), year: space.year, position: i, fields: { title, why, unit, target, step, days, start_value: 0, start_date: `${space.year}-01-01`, end_date: `${space.year}-12-31` } }))) break;
    }
  };
  return (
    <>
      <header className="lead">
        <p className="big">{Math.round(o.percent * 100)}<small>%</small></p>
        <div>
          <h1>de mes objectifs {space.year}</h1>
          <p className={o.late ? "late-t" : "acc-t"}>{!goals.length ? "Rien n'est encore gravé" : o.late ? `Retard sur ${o.late} objectif${o.late > 1 ? "s" : ""}` : o.done === goals.length ? "Tout est atteint" : "Dans les temps"}</p>
        </div>
      </header>
      <section className="months" aria-label="Avancée de l'année">
        <div>{MONTHS.map((m, i) => <i key={m} className={i + 1 < month ? "gone" : i + 1 === month ? "now" : ""} title={m} />)}</div>
        <p><span>{gone >= total ? "Année terminée" : `Il reste ${total - gone} jours`}</span><span>{levels.size} jour{levels.size > 1 ? "s" : ""} tenu{levels.size > 1 ? "s" : ""}</span></p>
      </section>
      {years.length > 1 ? <nav className="pills" aria-label="Changer d'année">{years.map((y) => <button key={y} className={y === space.year ? "on" : ""} aria-pressed={y === space.year} onClick={() => goYear(y)}>{y}</button>)}</nav> : null}
      <ul className="goals">
        {goals.map((g) => {
          const s = goalStatus(g, idx, today), now = idx.get(g.id)?.get(today) ?? 0, open = today >= g.start_date && today <= g.end_date;
          return (
            <li key={g.id}>
              <div className="goal-top">
                <Link href={`${base}/objectif/${g.id}`}>{g.title}</Link>
                <p><b>{num(s.current)}</b> / {num(g.target)} {g.unit}</p>
              </div>
              <div className="goal-bar">
                <Bar value={s.percent} mark={s.state === "done" || s.state === "over" ? undefined : s.expectedPercent} late={s.state === "late"} />
                <button className="round" disabled={!now} aria-label={`Retirer ${qty(g.step, g.unit)} à ${g.title}`} onClick={() => dispatch({ type: "log", goal: g.id, day: today, delta: -Math.min(g.step, now) })}><Icon n="minus" /></button>
                <button className="round fill" disabled={!open} aria-label={`Ajouter ${qty(g.step, g.unit)} à ${g.title}`} onClick={() => dispatch({ type: "log", goal: g.id, day: today, delta: g.step })}><Icon n="plus" /></button>
              </div>
              <p className={`cap ${s.state === "late" ? "late-t" : ""}`}>{statusText(g, s)}{s.perWeek > 0 && s.state === "late" ? <span>{num(Math.ceil(s.perWeek * 10) / 10)} par semaine pour finir à temps</span> : null}</p>
            </li>
          );
        })}
      </ul>
      {!goals.length ? <p className="empty">Choisis ce qui comptera vraiment cette année. Trois objectifs suffisent pour commencer.</p> : null}
      <div className="row">
        <button className="btn" onClick={() => openEditor({})}><Icon n="plus" size={18} />Ajouter un objectif</button>
        {canCopy ? <button className="btn ghost" onClick={copy}>Reprendre ceux de {space.year - 1}</button> : null}
        {space.goals.some((g) => g.archived_at) ? <Link className="btn ghost" href={`${base}/archives`}>Archives</Link> : null}
      </div>
    </>
  );
}

/** Les 365 jours : une colonne par semaine. */
export function YearGrid({ selected, onPick }: { selected?: string; onPick?: (d: string) => void }) {
  const { space, levels, today } = useSpace();
  const first = `${space.year}-01-01`, n = diffDays(`${space.year}-12-31`, first) + 1, pad = isoDow(first) - 1;
  return (
    <div className="grid365">
      <div className="cells" role="group" aria-label={`Les ${n} jours de ${space.year}`}>
        {Array.from({ length: n }, (_, i) => {
          const d = addDays(first, i), v = levels.get(d) ?? 0, k = i + pad;
          const label = `${frDay(d, { day: "numeric", month: "long" })} : ${v ? `${Math.round(v * 100)} % des objectifs du jour` : d > today ? "à venir" : "rien de pointé"}`;
          const p = { className: `${v ? `l${Math.ceil(v * 4)}` : ""} ${d > today ? "future" : ""} ${d === selected ? "sel" : ""} ${d === today ? "today" : ""}`, title: label, style: { gridColumn: Math.floor(k / 7) + 1, gridRow: (k % 7) + 1 } };
          return onPick && d <= today ? <button key={d} {...p} aria-label={label} tabIndex={d === selected ? 0 : -1} onClick={() => onPick(d)} /> : <i key={d} {...p} />;
        })}
      </div>
      <div className="mlabels" aria-hidden="true">{MONTHS.map((m) => <span key={m}>{m.replace(".", "")}</span>)}</div>
    </div>
  );
}

export function TodayView() {
  const { space, today, streak, lit, dispatch, openEditor, base } = useSpace();
  const min = `${space.year}-01-01`, max = clampDay(today, min, `${space.year}-12-31`);
  const [pick, setPick] = useState<string | null>(null);
  const day = clampDay(pick ?? max, min, max);
  const { list, off, amount } = useDay(day);
  const done = list.filter((g) => amount(g) > 0).length;
  return (
    <>
      <header className="lead">
        <p className="big">{streak.current}</p>
        <div>
          <h1>jour{streak.current > 1 ? "s" : ""} d'affilée</h1>
          <p className="acc-t">{!list.length ? "Rien de prévu, repose-toi" : done === list.length ? "Journée complète" : done ? `Encore ${list.length - done} à pointer` : streak.best > streak.current ? `Ton record : ${streak.best} jours` : "Un seul geste suffit pour lancer la journée"}</p>
        </div>
      </header>
      <div className="daynav">
        <button className="round" aria-label="Jour précédent" disabled={day <= min} onClick={() => setPick(addDays(day, -1))}><Icon n="left" /></button>
        <p><b>{day === today ? "Aujourd'hui" : day === addDays(today, -1) ? "Hier" : frDay(day, { weekday: "long" })}</b> {frDay(day, { day: "numeric", month: "long" })}</p>
        <button className="round" aria-label="Jour suivant" disabled={day >= max} onClick={() => setPick(addDays(day, 1))}><Icon n="right" /></button>
      </div>
      <ul className="checks">
        {[...list, ...off].map((g) => {
          const a = amount(g), isOff = off.includes(g);
          return (
            <li key={g.id} className={`${a ? "on" : ""} ${isOff ? "off" : ""}`}>
              <button className="check" role="checkbox" aria-checked={a > 0} onClick={() => dispatch({ type: "log", goal: g.id, day, delta: a ? -a : g.step })}>
                <span className="box"><Icon n="check" size={20} /></span>
                <span className="t">{g.title}{isOff ? <small>Pas prévu ce jour-là</small> : null}</span>
              </button>
              {a ? (
                <span className="qty">
                  <button aria-label={`Moins pour ${g.title}`} onClick={() => dispatch({ type: "log", goal: g.id, day, delta: -Math.min(a, g.step) })}><Icon n="minus" size={18} /></button>
                  <b>{qty(a, g.unit)}</b>
                  <button aria-label={`Plus pour ${g.title}`} onClick={() => dispatch({ type: "log", goal: g.id, day, delta: g.step })}><Icon n="plus" size={18} /></button>
                </span>
              ) : <span className="hint">+ {qty(g.step, g.unit)}</span>}
            </li>
          );
        })}
      </ul>
      {!active(space.goals).length ? <div className="empty"><p>Ajoute un premier objectif : il apparaîtra ici chaque jour où il est prévu.</p><button className="btn" onClick={() => openEditor({})}>Ajouter un objectif</button></div> : null}
      <section>
        <div className="sec"><h2>Mes {diffDays(`${space.year}-12-31`, min) + 1} jours</h2><p>{lit} tenu{lit > 1 ? "s" : ""}</p></div>
        <YearGrid selected={day} onPick={setPick} />
      </section>
      <p className="quiet"><Link href={`${base}/journal`}>Écrire un mot sur cette journée</Link></p>
    </>
  );
}

export function CairnView() {
  const { space, stones, lit, streak, say } = useSpace();
  const next = STONES[stones];
  return (
    <>
      <header className="lead">
        <p className="big">{stones}<small>/12</small></p>
        <div><h1>pierre{stones > 1 ? "s" : ""} posée{stones > 1 ? "s" : ""}</h1><p className="acc-t">{next ? `Encore ${next.days - lit} jour${next.days - lit > 1 ? "s" : ""} tenu${next.days - lit > 1 ? "s" : ""} pour la suivante` : "Ton cairn est complet"}</p></div>
      </header>
      {next ? <Bar value={(lit - (STONES[stones - 1]?.days ?? 0)) / (next.days - (STONES[stones - 1]?.days ?? 0))} /> : null}
      <p className="note">Un jour tenu, c'est au moins un objectif pointé. Un jour raté ne retire aucune pierre.</p>
      <ol className="stones">
        {[...STONES].map((s, i) => (
          <li key={s.days} className={i < stones ? "got" : ""}>
            <span className="n">{s.days}</span>
            <div><b>{s.name}</b><p>{i < stones ? s.text : `${s.days} jour${s.days > 1 ? "s" : ""} tenu${s.days > 1 ? "s" : ""}`}</p></div>
            {i < stones ? <Icon n="check" /> : <Icon n="lock" />}
          </li>
        ))}
      </ol>
      <div className="row"><button className="btn" onClick={() => shareCairn({ word: space.profile.word, name: space.profile.first_name, year: space.year, stones, lit, streak: streak.current }).then((r) => r === "saved" && say("Image enregistrée."), () => say("L'image n'a pas pu être créée."))}><Icon n="share" size={18} />Partager mon cairn</button></div>
    </>
  );
}

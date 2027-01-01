"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect } from "react";
import { STONES } from "@/lib/model";
import { ArchivesView, GoalEditor, GoalView } from "./goal-views";
import { CairnView, TodayView, YearView } from "./main-views";
import { JournalView, StatsView } from "./more-views";
import { Onboarding } from "./onboarding";
import { Scene } from "./scene";
import { PremiumView, SettingsView } from "./settings";
import { shareCairn } from "./share";
import { useSpace } from "./store";
import { Icon, Modal } from "./ui";

const TABS = [["aujourdhui", "Aujourd'hui", "today"], ["", "Mon année", "year"], ["cairn", "Cairn", "cairn"], ["stats", "Stats", "stats"], ["journal", "Journal", "journal"]] as const;

export function Shell() {
  const { space, base, mode, stones, toast, party } = useSpace();
  const slug = (useParams().view as string[] | undefined) ?? [], view = slug[0] ?? "";
  useEffect(() => { scrollTo(0, 0); }, [view, slug[1]]);
  useEffect(() => { if (mode === "live" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); }, [mode]);
  if (mode === "live" ? !space.profile.onboarded_at : view === "bienvenue") return <><Onboarding /><Toast text={toast} /></>;
  const big = ["", "aujourdhui", "cairn"].includes(view);
  return (
    <div className={`shell ${big ? "with-scene" : ""} v-${view || "annee"}`}>
      {mode === "demo" ? <p className="demo">Démo avec des données d'exemple. Rien n'est enregistré. <Link href="/inscription">Créer mon espace</Link></p> : null}
      <header className="top">
        <Link className="who" href={base}>{space.profile.first_name || "Mon année"} {space.year}</Link>
        <nav className="tabs" aria-label="Navigation">{TABS.map(([p, l, i]) => <Link key={p} href={p ? `${base}/${p}` : base} aria-current={view === p || (p === "" && ["objectif", "archives"].includes(view)) ? "page" : undefined}><Icon n={i} /><span>{l}</span></Link>)}</nav>
        <Link className="gear" href={`${base}/reglages`} aria-label="Réglages" aria-current={view === "reglages" ? "page" : undefined}><Icon n="gear" /></Link>
      </header>
      <Scene word={space.profile.word} stones={stones} drop={party?.kind === "stone"} />
      <main id="contenu" key={view + (slug[1] ?? "") + space.year}>
        {view === "" ? <YearView /> : view === "aujourdhui" || view === "bienvenue" ? <TodayView /> : view === "cairn" ? <CairnView /> : view === "stats" ? <StatsView /> : view === "journal" ? <JournalView />
          : view === "objectif" ? <GoalView id={slug[1] ?? ""} /> : view === "archives" ? <ArchivesView /> : view === "reglages" ? <SettingsView /> : <PremiumView />}
      </main>
      <GoalEditor /><Upsell /><Celebrate /><Toast text={toast} />
    </div>
  );
}
const Toast = ({ text }: { text: string }) => <div className={`toast ${text ? "on" : ""}`} role="status">{text}</div>;

function Upsell() {
  const { upsell, setUpsell, base } = useSpace();
  return <Modal open={Boolean(upsell)} onClose={() => setUpsell("")} label="Premium"><h2>Il te faut plus de place ?</h2><p>{upsell} Le Premium les rend illimités et ouvre les statistiques, les rappels et le bilan de la semaine. Tu peux aussi archiver un objectif pour libérer une place.</p><div className="row"><Link className="btn" href={`${base}/premium`} onClick={() => setUpsell("")}>Voir le Premium</Link><button className="btn ghost" onClick={() => setUpsell("")}>Plus tard</button></div></Modal>;
}
function Celebrate() {
  const { party, endParty, space, stones, lit, streak, say } = useSpace();
  const s = party?.kind === "stone" ? STONES[party.index] : null;
  return (
    <Modal open={Boolean(party)} onClose={endParty} label="Bravo" className="party">
      {party ? <><Scene word={party.kind === "goal" ? "ATTEINT" : space.profile.word} stones={stones} drop={party.kind === "stone"} />
        <div className="party-t"><h2>{s ? s.name : party.kind === "goal" ? party.title : ""}</h2><p>{s ? s.text : "Objectif atteint. Prends le temps de le savourer."}</p>
          <div className="row"><button className="btn" onClick={endParty}>Continuer</button><button className="btn ghost" onClick={() => shareCairn({ word: space.profile.word, name: space.profile.first_name, year: space.year, stones, lit, streak: streak.current }).catch(() => say("L'image n'a pas pu être créée."))}>Partager</button></div></div></> : null}
    </Modal>
  );
}

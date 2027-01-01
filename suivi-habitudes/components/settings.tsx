"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { changeEmail, changePassword, checkout, deleteAccount, mfaDisable, mfaEnable, mfaStart, portal, savePush, signOutOthers } from "@/app/actions/account";
import { signOut } from "@/app/actions/auth";
import { BRAND } from "@/lib/brand";
import { FREE_GOALS, FREE_THEMES, frDay, type Theme } from "@/lib/model";
import { ReorderGoals } from "./goal-views";
import { useSpace } from "./store";
import { ActionForm, Field, Icon, Modal, Switch } from "./ui";

const THEMES: [Theme, string, string, string][] = [["aube", "Aube", "#11191f", "#f3d27a"], ["jour", "Plein jour", "#e9edef", "#f0c453"], ["foret", "Sous-bois", "#0f1a16", "#cfe07a"], ["braise", "Braise", "#1d1312", "#ffb38a"], ["brume", "Brume", "#1b1e23", "#c9d8ec"]];
const Sec = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => <section className="set" id={id}><h2>{title}</h2>{children}</section>;

export function SettingsView() {
  const { space, dispatch, mode, account, base, say } = useSpace(), p = space.profile, prem = space.plan.premium;
  const [name, setName] = useState(p.first_name), [word, setWord] = useState(p.word);
  const set = (fields: Partial<typeof p>) => dispatch({ type: "profile", fields: fields as never });
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [p.timezone];
  return (
    <>
      <h1 className="title">Réglages</h1>
      <Sec id="profil" title="Profil">
        <form className="stack" onSubmit={(e) => { e.preventDefault(); set({ first_name: name.trim(), word: word.trim().toUpperCase() || "TENIR" }).then((ok) => ok && say("Profil enregistré.")); }}>
          <div className="two"><Field label="Prénom" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" /><Field label="Mot de l'année" value={word} onChange={(e) => setWord(e.target.value.toUpperCase())} maxLength={12} /></div>
          <label className="field"><span>Fuseau horaire</span><select value={p.timezone} onChange={(e) => set({ timezone: e.target.value })}>{[...new Set([p.timezone, ...zones])].map((z) => <option key={z}>{z}</option>)}</select><small>Il décide de l'heure à laquelle ta journée change.</small></label>
          <div className="row"><button className="btn" disabled={name.trim() === p.first_name && word.trim() === p.word}>Enregistrer</button></div>
        </form>
      </Sec>
      <Sec id="ambiance" title="Ambiance">
        <div className="themes" role="radiogroup" aria-label="Ambiance">{THEMES.map(([id, label, bg, ac]) => { const locked = !prem && !FREE_THEMES.includes(id); return <button key={id} role="radio" aria-checked={p.theme === id} className={p.theme === id ? "on" : ""} onClick={() => set({ theme: id })}><i style={{ background: bg }}><u style={{ background: ac }} /></i><span>{label}{locked ? " (Premium)" : ""}</span></button>; })}</div>
        <Switch label="Son des pierres" hint="Un petit choc à chaque pointage." checked={p.sound_on} onChange={(v) => set({ sound_on: v })} />
      </Sec>
      <Sec id="objectifs" title="Ordre des objectifs"><ReorderGoals /><p className="note"><Link href={`${base}/archives`}>Voir les archives</Link></p></Sec>
      <Sec id="rappels" title="Rappels"><Reminders /></Sec>
      <Sec id="abonnement" title="Ton offre"><Plan /></Sec>
      {mode === "live" ? <><Sec id="securite" title="Connexion et sécurité"><Security /></Sec><Sec id="donnees" title="Mes données"><Data /></Sec></> : <p className="note">La sécurité du compte et l'export des données apparaissent ici une fois ton espace créé.</p>}
      <Sec id="aide" title="Aide"><p>Une question, un souci ? Écris à {BRAND.email}.</p><p className="links"><Link href="/cgv">Conditions de vente</Link><Link href="/confidentialite">Confidentialité</Link><Link href="/mentions-legales">Mentions légales</Link></p>{mode === "live" ? <form action={signOut}><button className="btn ghost">Me déconnecter</button></form> : null}</Sec>
      {mode === "live" ? <p className="quiet">Connecté avec {account.email}</p> : null}
    </>
  );
}

function Reminders() {
  const { space, dispatch, account, mode, say } = useSpace(), p = space.profile;
  const [perm, setPerm] = useState<string>("…"), [here, setHere] = useState(false);
  useEffect(() => {
    const ok = "Notification" in window && "PushManager" in window && "serviceWorker" in navigator;
    setPerm(ok ? Notification.permission : "absent");
    if (ok) navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => setHere(Boolean(s)));
  }, []);
  const set = (fields: object) => dispatch({ type: "profile", fields });
  const enable = async () => {
    try {
      const permission = await Notification.requestPermission();
      setPerm(permission);
      if (permission !== "granted") return;
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: account.pushKey! });
      if (!(await savePush(sub.toJSON()))) { await sub.unsubscribe(); return say("Cet appareil n'a pas pu être enregistré."); }
      setHere(true);
      if (!p.reminder_on) await set({ reminder_on: true });
      say("Rappels activés sur cet appareil.");
    } catch { say("Cet appareil n'a pas pu être enregistré."); }
  };
  if (!space.plan.premium) return <p>Un rappel par jour, à ton heure, seulement s'il te reste quelque chose à pointer. <Link href="/app/premium">Disponible avec le Premium</Link>.</p>;
  if (mode === "demo") return <p>Un rappel par jour, à ton heure, seulement s'il te reste quelque chose à pointer. Il s'active depuis ton propre espace.</p>;
  if (!account.pushKey) return <p>Les rappels arrivent bientôt.</p>;
  return (
    <div className="stack">
      {perm === "absent" ? <p className="note">Sur iPhone, ajoute d'abord l'app à l'écran d'accueil (Partager, puis « Sur l'écran d'accueil »), et reviens ici.</p>
        : perm === "denied" ? <p className="note">Les notifications sont bloquées pour ce site. Autorise-les dans les réglages de ton navigateur.</p>
        : !here ? <div className="row"><button className="btn" onClick={enable}>Activer sur cet appareil</button></div> : null}
      <Switch label="Rappel du jour" hint="Rien n'est envoyé si tout est déjà pointé." checked={p.reminder_on} onChange={(v) => set({ reminder_on: v })} />
      <label className="field"><span>Heure du rappel</span><select value={p.reminder_time} disabled={!p.reminder_on} onChange={(e) => set({ reminder_time: e.target.value })}>{Array.from({ length: 36 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`).slice(0, 35).map((t) => <option key={t}>{t}</option>)}</select></label>
      <Switch label="Me signaler mes retards" checked={p.late_alert_on} onChange={(v) => set({ late_alert_on: v })} />
      <Switch label="Bilan du dimanche" checked={p.weekly_on} onChange={(v) => set({ weekly_on: v })} />
    </div>
  );
}

function Plan() {
  const { space, base, mode } = useSpace(), pl = space.plan;
  if (mode === "demo") return <p>La démo montre toutes les fonctions Premium.</p>;
  if (!pl.premium) return <><p>Tu utilises l'offre gratuite, jusqu'à {FREE_GOALS} objectifs.</p><div className="row"><Link className="btn" href={`${base}/premium`}>Voir le Premium</Link></div></>;
  const end = pl.current_period_end ? frDay(pl.current_period_end.slice(0, 10), { day: "numeric", month: "long", year: "numeric" }) : "";
  return (
    <>
      <p>{pl.kind === "subscription" ? (pl.cancel_at_period_end ? `Ton Premium s'arrête le ${end}. Tes données restent là.` : `Premium actif. Prochain renouvellement le ${end}.`) : "Premium à vie. Merci."}</p>
      {pl.kind === "subscription" ? <ActionForm action={portal} submit="Gérer ou résilier mon abonnement" btn="btn ghost" /> : null}
    </>
  );
}

function Security() {
  const { account } = useSpace();
  const [mfa, setMfa] = useState(account.mfa), [enroll, setEnroll] = useState<Awaited<ReturnType<typeof mfaStart>>>(null), [off, setOff] = useState(false);
  return (
    <>
      <details><summary>Changer de mot de passe</summary><ActionForm action={changePassword} submit="Changer le mot de passe"><Field label="Mot de passe actuel" name="current" type="password" autoComplete="current-password" required /><Field label="Nouveau mot de passe" name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} hint="10 caractères minimum." required /></ActionForm></details>
      <details><summary>Changer d'adresse email</summary><ActionForm action={changeEmail} submit="Envoyer les liens"><Field label="Nouvelle adresse" name="email" type="email" autoComplete="email" required /><Field label="Mot de passe actuel" name="current" type="password" autoComplete="current-password" required /></ActionForm></details>
      <details><summary>Double authentification : {mfa ? "activée" : "désactivée"}</summary>
        {mfa ? <><p>Un code de ton application est demandé à chaque connexion.</p><button className="btn ghost" onClick={() => setOff(true)}>Désactiver</button></>
          : enroll ? <ActionForm action={mfaEnable} submit="Activer" onOk={() => { setMfa(true); setEnroll(null); }}><p>Scanne ce code avec Google Authenticator, 1Password ou une application du même type.</p><img className="qr" src={enroll.qr} alt="QR code à scanner" width={190} height={190} /><p className="note">Sans appareil photo, saisis cette clé : <code>{enroll.secret}</code>. Garde-la en lieu sûr, elle te dépannera si tu perds ton téléphone.</p><input type="hidden" name="id" value={enroll.id} /><Field label="Code à 6 chiffres" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required /></ActionForm>
          : <><p>Même si quelqu'un trouve ton mot de passe, il lui faudra aussi ton téléphone.</p><button className="btn" onClick={() => mfaStart().then(setEnroll)}>Configurer</button></>}
      </details>
      <Modal open={off} onClose={() => setOff(false)} label="Désactiver la double authentification"><h2>Désactiver la double authentification ?</h2><ActionForm action={mfaDisable} submit="Désactiver" btn="btn danger-fill" onOk={() => { setMfa(false); setOff(false); }}><Field label="Mot de passe actuel" name="current" type="password" autoComplete="current-password" required /></ActionForm></Modal>
      <ActionForm action={signOutOthers} submit="Déconnecter mes autres appareils" btn="btn ghost" />
    </>
  );
}

function Data() {
  const [del, setDel] = useState(false);
  return (
    <>
      <p>Tes données t'appartiennent. Télécharge-les quand tu veux, même sans Premium.</p>
      <div className="row"><a className="btn ghost" href="/api/export?format=csv">Tableur (CSV)</a><a className="btn ghost" href="/api/export">Tout exporter (JSON)</a></div>
      <button className="btn ghost danger" onClick={() => setDel(true)}>Supprimer mon compte</button>
      <Modal open={del} onClose={() => setDel(false)} label="Supprimer mon compte"><h2>Supprimer ton compte ?</h2><p>Ton accès Premium est perdu et toutes tes données sont effacées tout de suite. Personne ne pourra les retrouver, nous non plus.</p>
        <ActionForm action={deleteAccount} submit="Supprimer définitivement" btn="btn danger-fill"><Field label="Mot de passe actuel" name="current" type="password" autoComplete="current-password" required /><Field label="Écris SUPPRIMER pour confirmer" name="confirm" autoComplete="off" required /></ActionForm></Modal>
    </>
  );
}

export const PERKS: [string, string, string][] = [
  ["Objectifs actifs", `${FREE_GOALS}`, "Sans limite"], ["Pointage, séries et cairn", "Oui", "Oui"], ["Journal quotidien", "Oui", "Oui"], ["Export de tes données", "Oui", "Oui"],
  ["Statistiques détaillées", "–", "Oui"], ["Bilan de la semaine", "–", "Oui"], ["Rappels sur ton téléphone", "–", "Oui"], ["Ambiances", "2", "5"],
];
export const Compare = () => <div className="pane"><table className="compare"><thead><tr><th scope="col"><span className="sr">Fonction</span></th><th scope="col">Gratuit</th><th scope="col">Premium</th></tr></thead><tbody>{PERKS.map(([a, b, c]) => <tr key={a}><th scope="row">{a}</th><td>{b}</td><td>{c}</td></tr>)}</tbody></table></div>;

export function PremiumView() {
  const { account, space, mode, goYear } = useSpace(), paid = useSearchParams().has("merci");
  const [offer, setOffer] = useState(account.offers[0]?.id ?? ""), [wait, setWait] = useState(0);
  // Retour de paiement : Stripe prévient le serveur en quelques secondes, on attend sa confirmation.
  const back = paid && !space.plan.premium;
  useEffect(() => { if (!back || wait >= 10) return; const t = setTimeout(() => goYear(space.year).finally(() => setWait(wait + 1)), 2000); return () => clearTimeout(t); }, [back, wait, goYear, space.year]);
  if (mode === "demo") return <><h1 className="title">Premium</h1><Compare /><div className="row"><Link className="btn" href="/inscription">Créer mon espace</Link></div></>;
  if (space.plan.premium && !(space.plan.kind === "subscription" && account.offers.some((o) => o.id === "lifetime"))) return <><h1 className="title">{paid ? "Merci, c'est ouvert" : "Tu as le Premium"}</h1><p>Toutes les fonctions sont actives dans ton espace.</p><div className="row"><Link className="btn" href="/app">Aller à mon année</Link></div></>;
  const offers = space.plan.premium ? account.offers.filter((o) => o.id === "lifetime") : account.offers, sel = offers.some((o) => o.id === offer) ? offer : offers[0]?.id;
  return (
    <>
      <h1 className="title">{space.plan.premium ? "Passer à vie" : "Tout le cairn, sans limite"}</h1>
      {back ? <p className="banner" role="status">{wait < 10 ? "Paiement reçu, ouverture de ton accès…" : "Ton paiement est bien parti, mais la confirmation tarde. Recharge la page dans une minute."}</p> : null}
      <Compare />
      {!offers.length ? <p className="empty">Le Premium ouvre bientôt.</p> : (
        <ActionForm action={checkout} submit="Continuer vers le paiement">
          <div className="offers">{offers.map((o) => <label key={o.id} className={sel === o.id ? "on" : ""}><input type="radio" name="offer" value={o.id} checked={sel === o.id} onChange={() => setOffer(o.id)} /><span>{o.label}</span><b>{o.price}</b><small>{o.suffix}</small></label>)}</div>
          <label className="tick"><input type="checkbox" name="waiver" required /><span>Je demande l'accès immédiat et je reconnais perdre mon droit de rétractation de 14 jours une fois l'accès ouvert. J'accepte les <Link href="/cgv" target="_blank">conditions de vente</Link>.</span></label>
          <p className="note">{sel === "lifetime" ? "Un seul paiement, aucun renouvellement." : "Renouvellement automatique. Résiliable à tout moment depuis les réglages."} Paiement sécurisé par Stripe : nous ne voyons jamais ta carte.</p>
        </ActionForm>
      )}
    </>
  );
}

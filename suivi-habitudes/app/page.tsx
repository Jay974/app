import Link from "next/link";
import { Scene } from "@/components/scene";
import { Compare } from "@/components/settings";
import { BRAND } from "@/lib/brand";
import { FREE_GOALS } from "@/lib/model";
import { getOffers } from "@/lib/server/stripe";

const FAQ = [
  ["Que se passe-t-il si je rate un jour ?", "Ta série repart à zéro, mais ton cairn ne perd aucune pierre. Ce sont les jours tenus qui comptent, pas la perfection."],
  ["Est-ce que ça marche sur mon téléphone ?", "Oui, sur iPhone, Android et ordinateur. Ajoute le site à ton écran d'accueil et il s'ouvre comme une application."],
  ["Qui peut voir mes objectifs ?", "Toi, et aucun autre client. Chaque espace est cloisonné dans la base de données, et tu peux tout exporter ou supprimer."],
  ["Le Premium est-il un abonnement ?", "Non. Tu paies une fois et tu gardes toutes les fonctions à vie. Rien n'est prélevé ensuite."],
];
export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const offers = await getOffers(), gone = (await searchParams).compte === "supprime";
  return (
    <div className="home">
      <header className="home-top"><span className="who">{BRAND.name}</span><nav><Link href="/connexion">Connexion</Link></nav></header>
      <main id="contenu">
        {gone ? <p className="banner" role="status">Ton compte et tes données ont été supprimés.</p> : null}
        <section className="hero"><Scene word="TENIR" stones={12} />
          <div className="hero-t"><h1>{BRAND.tagline}</h1><p>Grave tes objectifs de l'année, pointe-les chaque jour, et vois tout de suite si tu prends du retard.</p><div className="row"><Link className="btn" href="/inscription">Créer mon espace gratuit</Link><Link className="btn ghost" href="/demo/aujourdhui">Essayer la démo</Link></div></div></section>
        <section className="how">
          <div><h2>Tu sais où tu en es</h2><p>Un repère sur chaque objectif montre où tu devrais être aujourd'hui. En retard de 12 séances ? C'est écrit, avec le rythme à tenir pour finir à temps.</p></div>
          <div><h2>Un geste par jour</h2><p>Tu ouvres, tu pointes, tu refermes. Tu peux corriger hier si tu as oublié, et prévoir tes jours de repos.</p></div>
          <div><h2>Rater ne détruit rien</h2><p>Douze pierres à poser dans l'année, de ton premier jour à ton trois-centième. Une pierre posée le reste.</p></div>
        </section>
        <section className="price" id="tarifs"><h2>Gratuit pour commencer</h2><p>{FREE_GOALS} objectifs, le cairn et le journal, sans limite de temps. Le Premium se paie une fois et se garde à vie.</p><Compare />
          {offers.length ? <ul className="tags">{offers.map((o) => <li key={o.id}><span>{o.label}</span><b>{o.price}</b><small>{o.suffix}</small></li>)}</ul> : null}
          <div className="row"><Link className="btn" href="/inscription">Créer mon espace gratuit</Link></div></section>
        <section className="faq"><h2>Questions fréquentes</h2>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
      </main>
      <footer><Link href="/mentions-legales">Mentions légales</Link><Link href="/cgv">Conditions</Link><Link href="/confidentialite">Confidentialité</Link></footer>
    </div>
  );
}

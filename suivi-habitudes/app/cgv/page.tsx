import { Legal } from "@/components/legal";
import { BRAND as B } from "@/lib/brand";
import { FREE_GOALS } from "@/lib/model";
export const metadata = { title: "Conditions de vente et d'utilisation" };
export default function Page() { return <Legal title="Conditions de vente et d'utilisation">
  <h2>Le service</h2><p>{B.name} est une application en ligne de suivi d'objectifs éditée par {B.company}. L'offre gratuite permet de suivre {FREE_GOALS} objectifs actifs. L'offre Premium ouvre les fonctions décrites sur la page de vente.</p>
  <h2>Prix et paiement</h2><p>Les prix sont affichés en euros, toutes taxes comprises, avant le paiement. Celui-ci est traité par Stripe. Un abonnement se renouvelle automatiquement pour la même durée jusqu'à sa résiliation.</p>
  <h2>Résiliation</h2><p>L'abonnement se résilie à tout moment depuis Réglages, Abonnement. Il reste actif jusqu'à la fin de la période payée. Les données restent accessibles dans l'offre gratuite.</p>
  <h2>Droit de rétractation</h2><p>Le consommateur dispose de 14 jours pour se rétracter. En demandant l'accès immédiat au contenu numérique et en renonçant expressément à ce droit avant le paiement, il le perd dès l'ouverture de l'accès.</p>
  <h2>Compte</h2><p>Chaque compte est personnel. L'utilisateur garde son mot de passe secret et peut supprimer son compte à tout moment depuis les réglages.</p>
  <h2>Responsabilité</h2><p>L'application aide à s'organiser. Elle ne remplace pas l'avis d'un professionnel de santé ou financier. Les garanties légales de conformité s'appliquent.</p>
  <h2>Litiges</h2><p>Écris d'abord à {B.email}. À défaut d'accord, le consommateur peut saisir gratuitement le médiateur : {B.mediator}. Le droit français s'applique.</p></Legal>; }

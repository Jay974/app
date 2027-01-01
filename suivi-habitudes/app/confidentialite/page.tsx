import { Legal } from "@/components/legal";
import { BRAND as B } from "@/lib/brand";
export const metadata = { title: "Confidentialité" };
export default function Page() { return <Legal title="Confidentialité">
  <h2>Ce que nous enregistrons</h2><p>Ton email, ton prénom, tes objectifs, tes pointages, ton journal et tes réglages. Responsable du traitement : {B.company}, {B.email}. Base légale : l'exécution du contrat.</p>
  <h2>Ce que nous ne faisons pas</h2><p>Aucune publicité, aucune revente, aucun traceur. Le seul cookie sert à te garder connecté.</p>
  <h2>Qui y a accès</h2><p>Chaque espace est cloisonné : un client ne peut pas lire celui d'un autre. Nos prestataires techniques sont Supabase (base de données), Vercel (hébergement) et Stripe (paiement, pour les clients Premium). Les notifications passent par le service de ton navigateur.</p>
  <h2>Combien de temps</h2><p>Tant que ton compte existe. Sa suppression efface tes données immédiatement de la base active, puis des sauvegardes à leur expiration. Les factures sont conservées dix ans, comme la loi l'impose.</p>
  <h2>Tes droits</h2><p>Accès, rectification, effacement, portabilité et opposition. L'export et la suppression se font depuis les réglages. Tu peux aussi écrire à {B.email} ou saisir la CNIL.</p></Legal>; }

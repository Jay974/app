import type { Metadata } from "next";
import { confirmLink } from "@/app/actions/auth";
import { AuthPage } from "@/components/auth-page";
import { ActionForm } from "@/components/ui";
export const metadata: Metadata = { title: "Confirmation", robots: { index: false }, referrer: "no-referrer" };
// Un bouton plutôt qu'une validation automatique : les antivirus qui ouvrent les liens des emails ne grillent pas le jeton.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams, type = String(q.type ?? "");
  const [title, label] = type === "recovery" ? ["Nouveau mot de passe", "Continuer"] : type === "email_change" ? ["Nouvelle adresse", "Valider le changement"] : ["Plus qu'un geste", "Ouvrir mon espace"];
  return <AuthPage title={title}><ActionForm action={confirmLink} submit={label}><input type="hidden" name="token_hash" value={String(q.token_hash ?? "")} /><input type="hidden" name="type" value={type} /></ActionForm></AuthPage>;
}

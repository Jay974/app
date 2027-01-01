import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { newPassword } from "@/app/actions/auth";
import { AuthPage } from "@/components/auth-page";
import { ActionForm, Field } from "@/components/ui";
import { getUser } from "@/lib/server/session";
export const metadata: Metadata = { title: "Nouveau mot de passe", robots: { index: false } };
export default async function Page() {
  const u = await getUser();
  if (!u) redirect("/mot-de-passe-oublie");
  if (u.needsCode) redirect("/connexion/code");
  return <AuthPage title="Choisis ton nouveau mot de passe"><ActionForm action={newPassword} submit="Enregistrer"><Field label="Nouveau mot de passe" name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} hint="10 caractères minimum. Tes autres appareils seront déconnectés." required /></ActionForm></AuthPage>;
}

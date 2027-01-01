import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut, verifyCode } from "@/app/actions/auth";
import { AuthPage } from "@/components/auth-page";
import { ActionForm, Field } from "@/components/ui";
import { getUser } from "@/lib/server/session";
export const metadata: Metadata = { title: "Code de sécurité" };
export default async function Page() {
  const u = await getUser();
  if (!u) redirect("/connexion");
  if (!u.needsCode) redirect("/app");
  return (
    <AuthPage title="Ton code de sécurité" intro="Ouvre ton application d'authentification et recopie le code à 6 chiffres.">
      <ActionForm action={verifyCode} submit="Valider"><Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus required /></ActionForm>
      <form action={signOut}><button className="linkish">Changer de compte</button></form>
    </AuthPage>
  );
}

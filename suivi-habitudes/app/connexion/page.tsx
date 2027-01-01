import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signIn } from "@/app/actions/auth";
import { AuthPage } from "@/components/auth-page";
import { ActionForm, Field } from "@/components/ui";
import { getUser } from "@/lib/server/session";
export const metadata: Metadata = { title: "Connexion" };
export default async function Page() {
  const u = await getUser();
  if (u) redirect(u.needsCode ? "/connexion/code" : "/app");
  return (
    <AuthPage title="Content de te revoir" foot={<>Pas encore d'espace ? <Link href="/inscription">Crée le tien</Link></>}>
      <ActionForm action={signIn} submit="Me connecter">
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Mot de passe" name="password" type="password" autoComplete="current-password" required />
        <p className="quiet"><Link href="/mot-de-passe-oublie">Mot de passe oublié ?</Link></p>
      </ActionForm>
    </AuthPage>
  );
}

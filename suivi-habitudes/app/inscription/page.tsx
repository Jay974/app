import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signUp } from "@/app/actions/auth";
import { AuthPage } from "@/components/auth-page";
import { ActionForm, Field } from "@/components/ui";
import { getUser } from "@/lib/server/session";
export const metadata: Metadata = { title: "Créer mon espace" };
export default async function Page() {
  if (await getUser()) redirect("/app");
  return (
    <AuthPage title="Crée ton espace" intro="Gratuit jusqu'à 3 objectifs, sans carte bancaire." foot={<>Déjà inscrit ? <Link href="/connexion">Connecte-toi</Link></>}>
      <ActionForm action={signUp} submit="Créer mon espace">
        <Field label="Prénom" name="first_name" autoComplete="given-name" maxLength={40} required />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Mot de passe" name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} hint="10 caractères minimum." required />
        <label className="tick"><input type="checkbox" name="cgv" required /><span>J'accepte les <Link href="/cgv">conditions</Link> et la <Link href="/confidentialite">politique de confidentialité</Link>.</span></label>
      </ActionForm>
    </AuthPage>
  );
}

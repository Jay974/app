import type { Metadata } from "next";
import Link from "next/link";
import { forgot } from "@/app/actions/auth";
import { AuthPage } from "@/components/auth-page";
import { ActionForm, Field } from "@/components/ui";
export const metadata: Metadata = { title: "Mot de passe oublié" };
export default function Page() {
  return <AuthPage title="Mot de passe oublié" intro="Donne ton email, on t'envoie un lien pour en choisir un nouveau." foot={<Link href="/connexion">Retour à la connexion</Link>}><ActionForm action={forgot} submit="Recevoir le lien"><Field label="Email" name="email" type="email" autoComplete="email" required /></ActionForm></AuthPage>;
}

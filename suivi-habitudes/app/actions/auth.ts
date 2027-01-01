"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { allowed, getUser, resetToken, validReset } from "@/lib/server/session";
import { authClient, hardened, userClient } from "@/lib/server/supabase";

export type FormState = { error?: string; ok?: string } | undefined;
const Email = z.email().max(254);
const Password = z.string().min(10).max(72);
const SLOW = "Trop de tentatives. Réessaie dans un quart d'heure.";
const WEAK = "Ce mot de passe est trop simple ou déjà connu des pirates. Choisis-en un autre.";
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function signUp(_: FormState, f: FormData): Promise<FormState> {
  const email = Email.safeParse(str(f, "email").trim()), password = Password.safeParse(str(f, "password"));
  if (!email.success) return { error: "Cette adresse email n'est pas valide." };
  if (!password.success) return { error: "Le mot de passe doit contenir entre 10 et 72 caractères." };
  if (!f.get("cgv")) return { error: "Coche la case pour accepter les conditions." };
  if (!(await allowed("inscription", email.data, 5, 3600))) return { error: SLOW };
  const sb = await authClient();
  const { data, error } = await sb.auth.signUp({ email: email.data, password: password.data, options: { data: { first_name: str(f, "first_name").trim().slice(0, 40) } } });
  if (error?.code === "weak_password") return { error: WEAK };
  if (error && error.code !== "user_already_exists") return { error: "Inscription impossible pour le moment. Réessaie dans quelques minutes." };
  if (data.session) redirect("/app/bienvenue");
  // Même réponse que le compte existe ou non : on ne révèle pas qui est client.
  return { ok: "Regarde ta boîte mail : un lien t'attend pour ouvrir ton espace. Déjà inscrit ? Connecte-toi." };
}

export async function signIn(_: FormState, f: FormData): Promise<FormState> {
  const email = Email.safeParse(str(f, "email").trim()), password = str(f, "password").slice(0, 200);
  const wrong = { error: "Email ou mot de passe incorrect." };
  if (!email.success || !password) return wrong;
  if (!(await allowed("connexion", email.data))) return { error: SLOW };
  const sb = await authClient();
  const { data, error } = await sb.auth.signInWithPassword({ email: email.data, password });
  if (error?.code === "email_not_confirmed") return { error: "Confirme d'abord ton adresse avec le lien reçu par email." };
  if (error) return wrong;
  redirect(data.user.factors?.some((x) => x.status === "verified") ? "/connexion/code" : "/app/aujourdhui");
}

export async function verifyCode(_: FormState, f: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) redirect("/connexion");
  if (!(await allowed("code", user.id, 6))) return { error: SLOW };
  const sb = await userClient();
  const { data } = await sb.auth.mfa.listFactors();
  const factor = data?.totp[0];
  const code = str(f, "code").replace(/\s/g, "");
  if (!factor || !/^\d{6}$/.test(code) || (await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code })).error) return { error: "Code incorrect ou expiré." };
  redirect(validReset((await cookies()).get("reset")?.value, user.id) ? "/auth/nouveau-mot-de-passe" : "/app/aujourdhui");
}

export async function forgot(_: FormState, f: FormData): Promise<FormState> {
  const email = Email.safeParse(str(f, "email").trim());
  if (!email.success) return { error: "Cette adresse email n'est pas valide." };
  if (!(await allowed("oubli", email.data, 3, 3600))) return { error: SLOW };
  await (await authClient()).auth.resetPasswordForEmail(email.data);
  return { ok: "Si un compte existe avec cette adresse, un lien vient de partir. Pense à regarder les indésirables." };
}

export async function confirmLink(_: FormState, f: FormData): Promise<FormState> {
  const type = z.enum(["email", "recovery", "email_change"]).safeParse(str(f, "type"));
  const token_hash = str(f, "token_hash");
  const expired = { error: "Ce lien a expiré ou a déjà servi. Demandes-en un nouveau." };
  if (!type.success || !/^[\w-]{10,200}$/.test(token_hash)) return expired;
  const sb = await authClient();
  const { data, error } = await sb.auth.verifyOtp({ type: type.data, token_hash });
  if (error) return expired;
  if (type.data === "recovery" && data.user) {
    (await cookies()).set("reset", resetToken(data.user.id), { ...hardened({}), maxAge: 900 });
    redirect("/auth/nouveau-mot-de-passe");
  }
  redirect(type.data === "email" ? "/app/bienvenue" : "/app/reglages");
}

export async function newPassword(_: FormState, f: FormData): Promise<FormState> {
  const user = await getUser(), jar = await cookies();
  if (!user || !validReset(jar.get("reset")?.value, user.id)) return { error: "Ce lien a expiré. Recommence depuis « Mot de passe oublié »." };
  if (user.needsCode) redirect("/connexion/code");
  const password = Password.safeParse(str(f, "password"));
  if (!password.success) return { error: "Le mot de passe doit contenir entre 10 et 72 caractères." };
  const sb = await userClient();
  const { error } = await sb.auth.updateUser({ password: password.data });
  if (error) return { error: error.code === "same_password" ? "C'est déjà ton mot de passe actuel." : WEAK };
  await sb.auth.signOut({ scope: "others" });
  jar.delete("reset");
  redirect("/app/aujourdhui");
}

export async function signOut() {
  await (await userClient()).auth.signOut({ scope: "local" });
  redirect("/connexion");
}

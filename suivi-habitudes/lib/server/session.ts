import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { redirect } from "next/navigation";
import { configured, need } from "./env";
import { adminClient, clientIp, throwawayClient, userClient } from "./supabase";

/** Utilisateur vérifié auprès de Supabase, ou null. « needsCode » : double authentification à terminer. */
export const getUser = cache(async () => {
  if (!configured()) return null;
  const sb = await userClient();
  const { data } = await sb.auth.getUser();
  if (!data.user) return null;
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  const mfa = Boolean(data.user.factors?.some((f) => f.status === "verified"));
  return { id: data.user.id, email: data.user.email ?? "", mfa, needsCode: mfa && aal?.currentLevel !== "aal2" };
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/connexion");
  if (user.needsCode) redirect("/connexion/code");
  return user;
}

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const safeEqual = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** false si trop de tentatives depuis cette IP ou sur ce compte. Aucune IP ni email stocké en clair. */
export async function allowed(kind: string, account: string, max = 8, seconds = 900) {
  const ip = await clientIp(), db = adminClient();
  const hit = async (k: string, m: number) => {
    const { data, error } = await db.rpc("rate_limit", { p_key: sha(`${need("SUPABASE_SECRET_KEY")}|${kind}|${k}`), p_max: m, p_seconds: seconds });
    if (error) throw new Error("rate_limit indisponible");
    return data === true;
  };
  return (await Promise.all([hit(`ip:${ip}`, max * 4), hit(`compte:${account.toLowerCase()}`, max)])).every(Boolean);
}

export async function checkPassword(email: string, password: string) {
  if (!password || !(await allowed("mdp", email))) return false;
  const sb = throwawayClient();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.session) return false;
  await sb.auth.signOut({ scope: "local" });
  return true;
}

// Jeton court prouvant qu'un lien « mot de passe oublié » vient d'être utilisé.
const sign = (v: string) => createHmac("sha256", need("SUPABASE_SECRET_KEY")).update(`reset|${v}`).digest("hex");
export const resetToken = (userId: string) => { const exp = Date.now() + 15 * 60e3; return `${exp}.${sign(`${userId}|${exp}`)}`; };
export function validReset(token: string | undefined, userId: string) {
  const [exp, mac] = (token ?? "").split(".");
  return Boolean(mac) && Number(exp) > Date.now() && safeEqual(mac, sign(`${userId}|${exp}`));
}

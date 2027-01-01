"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { appUrl, pushKey, stripeReady } from "@/lib/server/env";
import { allowed, checkPassword, getUser, requireUser } from "@/lib/server/session";
import { cancelSubscriptions, priceId, stripe, type OfferId } from "@/lib/server/stripe";
import { adminClient, userClient } from "@/lib/server/supabase";
import type { FormState } from "./auth";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const BAD = { error: "Mot de passe actuel incorrect, ou trop de tentatives." };

// ── Sécurité ──
export async function changePassword(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser(), next = str(f, "password");
  if (next.length < 10 || next.length > 72) return { error: "Le nouveau mot de passe doit contenir entre 10 et 72 caractères." };
  if (!(await checkPassword(user.email, str(f, "current")))) return BAD;
  const sb = await userClient();
  const { error } = await sb.auth.updateUser({ password: next });
  if (error) return { error: error.code === "same_password" ? "C'est déjà ton mot de passe actuel." : "Ce mot de passe est trop simple ou déjà connu des pirates." };
  await sb.auth.signOut({ scope: "others" });
  return { ok: "Mot de passe changé. Tes autres appareils sont déconnectés." };
}
export async function changeEmail(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser(), email = z.email().max(254).safeParse(str(f, "email").trim());
  if (!email.success) return { error: "Cette adresse email n'est pas valide." };
  if (!(await checkPassword(user.email, str(f, "current")))) return BAD;
  const { error } = await (await userClient()).auth.updateUser({ email: email.data });
  if (error && error.code !== "email_exists") return { error: "Changement impossible pour le moment." };
  return { ok: "Un lien de confirmation part vers tes deux adresses. Le changement prend effet après validation." };
}
export async function signOutOthers(): Promise<FormState> {
  await requireUser();
  await (await userClient()).auth.signOut({ scope: "others" });
  return { ok: "Tes autres appareils sont déconnectés." };
}
export async function mfaStart(): Promise<{ id: string; qr: string; secret: string } | null> {
  await requireUser();
  const sb = await userClient();
  const { data: list } = await sb.auth.mfa.listFactors();
  for (const f of list?.all.filter((x) => x.status === "unverified") ?? []) await sb.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `app-${Date.now()}` });
  return error ? null : { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}
export async function mfaEnable(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser(), id = z.uuid().safeParse(str(f, "id")), code = str(f, "code").replace(/\s/g, "");
  if (!(await allowed("code", user.id, 6))) return { error: "Trop de tentatives. Réessaie dans un quart d'heure." };
  if (!id.success || !/^\d{6}$/.test(code) || (await (await userClient()).auth.mfa.challengeAndVerify({ factorId: id.data, code })).error) return { error: "Code incorrect ou expiré." };
  return { ok: "Double authentification activée." };
}
export async function mfaDisable(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!(await checkPassword(user.email, str(f, "current")))) return BAD;
  const sb = await userClient();
  const { data } = await sb.auth.mfa.listFactors();
  for (const x of data?.all ?? []) if ((await sb.auth.mfa.unenroll({ factorId: x.id })).error) return { error: "Désactivation impossible. Reconnecte-toi puis réessaie." };
  await sb.auth.refreshSession();
  return { ok: "Double authentification désactivée." };
}
export async function deleteAccount(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  if (str(f, "confirm").trim().toUpperCase() !== "SUPPRIMER") return { error: "Écris SUPPRIMER pour confirmer." };
  if (!(await checkPassword(user.email, str(f, "current")))) return BAD;
  const db = adminClient();
  const { data, error: readError } = await db.from("entitlements").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
  try {
    if (readError) throw readError;
    // L'abonnement d'abord : on ne doit jamais continuer à prélever un compte supprimé.
    if (data?.stripe_customer_id && stripeReady()) await cancelSubscriptions(data.stripe_customer_id);
  } catch { return { error: "Ton abonnement n'a pas pu être arrêté. Rien n'a été supprimé, réessaie dans quelques minutes." }; }
  const { error } = await db.auth.admin.deleteUser(user.id);
  if (error) return { error: "Suppression impossible pour le moment. Réessaie dans quelques minutes." };
  await (await userClient()).auth.signOut({ scope: "local" });
  redirect("/?compte=supprime");
}

// ── Premium ──
export async function checkout(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const offer = z.enum(["monthly", "yearly", "lifetime"]).safeParse(str(f, "offer"));
  const price = offer.success && priceId(offer.data as OfferId);
  if (!stripeReady() || !price) return { error: "Cette offre n'est pas disponible." };
  if (!f.get("waiver")) return { error: "Coche la case pour ouvrir ton accès tout de suite." };
  const db = adminClient();
  const { data: ent, error } = await db.from("entitlements").select("plan, kind, stripe_customer_id, current_period_end").eq("user_id", user.id).single();
  if (error) return { error: "Paiement indisponible pour le moment." };
  const live = ent.plan === "premium" && (ent.kind !== "subscription" || Date.parse(ent.current_period_end ?? "") > Date.now());
  if (live && !(ent.kind === "subscription" && offer.data === "lifetime")) return { error: "Tu as déjà le Premium. Gère ton abonnement depuis les réglages." };
  let url: string | null = null;
  try {
    let customer = ent.stripe_customer_id as string | null;
    if (!customer) {
      customer = (await stripe().customers.create({ email: user.email, metadata: { user_id: user.id } }, { idempotencyKey: `client-${user.id}` })).id;
      const { error: e } = await db.from("entitlements").update({ stripe_customer_id: customer }).eq("user_id", user.id);
      if (e) throw e;
    }
    url = (await stripe().checkout.sessions.create({
      mode: offer.data === "lifetime" ? "payment" : "subscription", customer, line_items: [{ price, quantity: 1 }], locale: "fr", allow_promotion_codes: true,
      client_reference_id: user.id, metadata: { user_id: user.id, acces_immediat: new Date().toISOString() },
      ...(offer.data === "lifetime" ? { invoice_creation: { enabled: true } } : {}),
      success_url: `${appUrl()}/app/premium?merci=1`, cancel_url: `${appUrl()}/app/premium`,
    })).url;
  } catch (e) { console.error("checkout", e instanceof Error ? e.message : ""); return { error: "Paiement indisponible pour le moment. Réessaie dans quelques minutes." }; }
  redirect(url!);
}
export async function portal(): Promise<FormState> {
  const user = await requireUser();
  const { data } = await adminClient().from("entitlements").select("stripe_customer_id").eq("user_id", user.id).single();
  if (!stripeReady() || !data?.stripe_customer_id) return { error: "Aucun abonnement à gérer." };
  let url: string;
  try { url = (await stripe().billingPortal.sessions.create({ customer: data.stripe_customer_id, return_url: `${appUrl()}/app/reglages`, locale: "fr" })).url; }
  catch { return { error: "Espace de gestion indisponible. Réessaie dans quelques minutes." }; }
  redirect(url);
}

// ── Notifications : uniquement les serveurs officiels des navigateurs, pour qu'on ne puisse pas nous faire appeler n'importe quelle adresse ──
const HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w-]+\.notify\.windows\.com)$/;
const Sub = z.object({ endpoint: z.url().max(1000).refine((u) => { const x = new URL(u); return x.protocol === "https:" && !x.port && HOSTS.test(x.hostname); }), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });
export async function savePush(input: unknown): Promise<boolean> {
  const user = await getUser(), s = Sub.safeParse(input);
  if (!user || user.needsCode || !s.success || !pushKey()) return false;
  const sb = await userClient();
  const { data: snap } = await sb.rpc("year_snapshot", { p_year: new Date().getUTCFullYear() });
  if (!snap?.plan?.premium) return false;
  const { count } = await sb.from("push_subscriptions").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= 10) return false;
  const { error } = await adminClient().from("push_subscriptions").upsert({ user_id: user.id, endpoint: s.data.endpoint, ...s.data.keys }, { onConflict: "endpoint" });
  return !error;
}

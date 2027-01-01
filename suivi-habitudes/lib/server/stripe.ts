import "server-only";
import Stripe from "stripe";
import { need, stripeReady } from "./env";
import { adminClient } from "./supabase";

let client: Stripe | undefined;
export const stripe = () => (client ??= new Stripe(need("STRIPE_SECRET_KEY")));

export type OfferId = "monthly" | "yearly" | "lifetime";
export type Offer = { id: OfferId; label: string; price: string; amount: number; suffix: string };
const SLOTS = [["yearly", "Annuel", "STRIPE_PRICE_YEARLY", "par an"], ["monthly", "Mensuel", "STRIPE_PRICE_MONTHLY", "par mois"], ["lifetime", "À vie", "STRIPE_PRICE_LIFETIME", "une seule fois"]] as const;
export const priceId = (id: OfferId) => process.env[SLOTS.find((s) => s[0] === id)![2]];

let cached: { at: number; offers: Offer[] } | undefined;
/** Les prix affichés viennent de Stripe : ils ne peuvent pas différer de ce qui est encaissé. */
export async function getOffers(): Promise<Offer[]> {
  if (!stripeReady()) return [];
  if (cached && Date.now() - cached.at < 6e5) return cached.offers;
  try {
    const offers = (await Promise.all(SLOTS.map(async ([id, label, env, suffix]) => {
      const pid = process.env[env];
      if (!pid) return null;
      const p = await stripe().prices.retrieve(pid);
      const amount = (p.unit_amount ?? 0) / 100;
      return { id, label, suffix, amount, price: new Intl.NumberFormat("fr-FR", { style: "currency", currency: p.currency, minimumFractionDigits: amount % 1 ? 2 : 0 }).format(amount) };
    }))).filter((o): o is NonNullable<typeof o> => o !== null);
    cached = { at: Date.now(), offers };
    return offers;
  } catch (e) {
    console.error("Stripe : lecture des prix impossible", e instanceof Error ? e.message : "");
    return cached?.offers ?? [];
  }
}

const save = async (customer: string, fields: object) => {
  const { error } = await adminClient().from("entitlements").update({ ...fields, updated_at: new Date().toISOString() }).eq("stripe_customer_id", customer);
  if (error) throw new Error("Écriture des droits impossible");
};
const kindOf = async (customer: string) => {
  const { data, error } = await adminClient().from("entitlements").select("kind").eq("stripe_customer_id", customer).maybeSingle();
  if (error) throw new Error("Lecture des droits impossible");
  return data?.kind as string | null | undefined;
};

/** Relit l'état réel chez Stripe : l'ordre d'arrivée et les doublons d'événements n'ont aucun effet. */
export async function syncSubscription(customer: string) {
  const kind = await kindOf(customer);
  if (kind === "lifetime" || kind === "gift") return;
  const subs = (await stripe().subscriptions.list({ customer, status: "all", limit: 20 })).data;
  const sub = subs.find((s) => s.status === "active" || s.status === "trialing") ?? subs.find((s) => s.status === "past_due");
  if (!sub) return save(customer, { plan: "free", kind: null, current_period_end: null, cancel_at_period_end: false, stripe_subscription_id: null });
  const item = sub.items.data[0];
  // Impayé : l'accès s'arrête à la fin de la période déjà payée (plus 3 jours de tolérance dans la base).
  const end = sub.status === "past_due" ? item.current_period_start : item.current_period_end;
  await save(customer, {
    plan: "premium", kind: "subscription", stripe_subscription_id: sub.id,
    current_period_end: new Date(end * 1000).toISOString(), cancel_at_period_end: sub.cancel_at_period_end || Boolean(sub.cancel_at),
  });
}

export async function cancelSubscriptions(customer: string) {
  for (const s of (await stripe().subscriptions.list({ customer, limit: 20 })).data) await stripe().subscriptions.cancel(s.id);
}
export async function grantLifetime(customer: string) {
  await save(customer, { plan: "premium", kind: "lifetime", current_period_end: null, cancel_at_period_end: false, stripe_subscription_id: null });
  await cancelSubscriptions(customer);
}
export async function revokeLifetime(customer: string) {
  if ((await kindOf(customer)) === "lifetime") await save(customer, { plan: "free", kind: null });
}

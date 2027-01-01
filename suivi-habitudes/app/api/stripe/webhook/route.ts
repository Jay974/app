import type Stripe from "stripe";
import { need, stripeReady } from "@/lib/server/env";
import { grantLifetime, revokeLifetime, stripe, syncSubscription } from "@/lib/server/stripe";

const idOf = (c: string | { id: string } | null) => (typeof c === "string" ? c : c?.id);

export async function POST(req: Request) {
  if (!stripeReady()) return new Response(null, { status: 404 });
  let event: Stripe.Event;
  try {
    // La signature prouve que le message vient de Stripe.
    event = stripe().webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", need("STRIPE_WEBHOOK_SECRET"));
  } catch {
    return new Response("Signature invalide", { status: 400 });
  }
  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const s = event.data.object, customer = idOf(s.customer);
        if (!customer) break;
        if (s.mode === "payment" && s.payment_status === "paid") await grantLifetime(customer);
        if (s.mode === "subscription") await syncSubscription(customer);
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const customer = idOf(event.data.object.customer);
        if (customer) await syncSubscription(customer);
        break;
      }
      case "charge.refunded": {
        const c = event.data.object, customer = idOf(c.customer);
        if (customer && c.refunded) await revokeLifetime(customer);
        break;
      }
    }
  } catch (e) {
    console.error("Webhook Stripe", event.type, e instanceof Error ? e.message : "");
    return new Response(null, { status: 500 }); // Stripe réessaiera.
  }
  return Response.json({ received: true });
}

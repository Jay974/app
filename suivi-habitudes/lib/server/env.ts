import "server-only";

// Seul endroit qui lit les clés. « server-only » fait échouer la compilation si un composant navigateur l'importe.
const e = process.env;
export const configured = () => Boolean(e.SUPABASE_URL && e.SUPABASE_PUBLISHABLE_KEY && e.SUPABASE_SECRET_KEY);
export const need = (name: string) => {
  const v = e[name];
  if (!v) throw new Error(`Variable d'environnement manquante : ${name}`);
  return v;
};
export const appUrl = () => (e.APP_URL || (e.VERCEL_PROJECT_PRODUCTION_URL ? `https://${e.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/$/, "");
export const stripeReady = () => Boolean(e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET && (e.STRIPE_PRICE_MONTHLY || e.STRIPE_PRICE_YEARLY || e.STRIPE_PRICE_LIFETIME));
export const pushKey = () => (e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY && e.CRON_SECRET ? e.VAPID_PUBLIC_KEY : null);

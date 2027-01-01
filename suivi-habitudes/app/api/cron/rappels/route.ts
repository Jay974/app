import { sendNotification } from "web-push";
import { BRAND } from "@/lib/brand";
import { need, pushKey } from "@/lib/server/env";
import { safeEqual } from "@/lib/server/session";
import { adminClient } from "@/lib/server/supabase";

export const maxDuration = 60;
type Due = { first_name: string; weekly: boolean; remaining: number; late: number; subs: { endpoint: string; p256dh: string; auth: string }[] };

function message(d: Due) {
  const hi = d.first_name ? `${d.first_name}, ` : "";
  if (d.weekly) return { title: "Ton bilan de la semaine", body: `${hi}cinq minutes pour faire le point avant lundi.`, url: "/app/journal" };
  if (d.remaining > 0) return {
    title: d.remaining === 1 ? "Il reste 1 objectif aujourd'hui" : `Il reste ${d.remaining} objectifs aujourd'hui`,
    body: d.late > 0 ? `${hi}tu as du retard sur ${d.late} objectif${d.late > 1 ? "s" : ""}. Un seul geste ce soir compte déjà.` : `${hi}une pierre t'attend.`,
    url: "/app/aujourdhui",
  };
  return null; // Tout est fait : on laisse tranquille.
}

export async function POST(req: Request) {
  const key = pushKey();
  if (!key) return new Response(null, { status: 404 });
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${need("CRON_SECRET")}`)) return new Response(null, { status: 401 });
  const vapidDetails = { subject: process.env.VAPID_SUBJECT || `mailto:${BRAND.email}`, publicKey: key, privateKey: need("VAPID_PRIVATE_KEY") };
  const db = adminClient();
  const { data, error } = await db.rpc("claim_reminders");
  if (error) return new Response(null, { status: 500 });
  const jobs = (data as Due[]).flatMap((d) => { const m = message(d); return m ? d.subs.map((s) => ({ s, m })) : []; });
  let sent = 0;
  for (let i = 0; i < jobs.length; i += 50) {
    await Promise.all(jobs.slice(i, i + 50).map(async ({ s, m }) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(m), { TTL: 3 * 3600, timeout: 8000, vapidDetails });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      }
    }));
  }
  return Response.json({ sent });
}

import { getUser } from "@/lib/server/session";
import { loadSpace } from "@/lib/server/space";
import { userClient } from "@/lib/server/supabase";

// Évite qu'un tableur exécute une cellule commençant par = + - @
const cell = (v: unknown) => { const s = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(s) && typeof v !== "number" ? "'" + s : s).replace(/"/g, '""')}"`; };

export async function GET(req: Request) {
  const user = await getUser();
  if (!user || user.needsCode) return new Response(null, { status: 401 });
  const sb = await userClient(), now = new Date().getUTCFullYear();
  const first = await loadSpace(sb, now);
  const years = [...new Set([...first.years, now])].sort();
  const spaces = await Promise.all(years.map((y) => (y === now ? first : loadSpace(sb, y))));
  const csv = new URL(req.url).searchParams.get("format") === "csv";
  const body = csv
    ? "\uFEFF" + [["jour", "objectif", "quantité", "unité"], ...spaces.flatMap((s) => s.entries.map(([g, d, a]) => { const x = s.goals.find((q) => q.id === g); return [d, x?.title, a, x?.unit]; }))].map((r) => r.map(cell).join(";")).join("\r\n")
    : JSON.stringify({ email: user.email, exporte_le: new Date().toISOString(), annees: spaces }, null, 2);
  return new Response(body, { headers: {
    "Content-Type": csv ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
    "Content-Disposition": `attachment; filename="mes-donnees.${csv ? "csv" : "json"}"`, "Cache-Control": "private, no-store",
  } });
}

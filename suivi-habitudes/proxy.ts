import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(req: NextRequest) {
  const https = req.nextUrl.protocol === "https:", dev = process.env.NODE_ENV === "development";
  const nonce = btoa(crypto.randomUUID());
  const csp = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`, "style-src-attr 'unsafe-inline'", "img-src 'self' blob: data:", "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`, "worker-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
    "form-action 'self' https://checkout.stripe.com https://billing.stripe.com", ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const build = () => {
    const h = new Headers(req.headers);
    h.set("x-nonce", nonce);
    h.set("Content-Security-Policy", csp);
    return NextResponse.next({ request: { headers: h } });
  };
  let res = build();
  let signedIn = false;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (url && key && req.cookies.getAll().some((c) => c.name.startsWith("sb-"))) {
    const sb = createServerClient(url, key, {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list, cacheHeaders) => {
          list.forEach((c) => req.cookies.set(c.name, c.value));
          res = build();
          list.forEach((c) => res.cookies.set(c.name, c.value, { ...c.options, httpOnly: true, sameSite: "lax", path: "/", secure: https }));
          Object.entries(cacheHeaders ?? {}).forEach(([k, v]) => res.headers.set(k, v));
        },
      },
    });
    const { data } = await sb.auth.getClaims(); // rafraîchit la session si besoin
    signedIn = Boolean(data?.claims);
  }
  // Premier filtre. La vérification qui fait foi est refaite côté serveur et dans la base.
  if (req.nextUrl.pathname.startsWith("/app") && !signedIn) {
    const to = NextResponse.redirect(new URL("/connexion", req.url));
    res.cookies.getAll().forEach((c) => to.cookies.set(c));
    return to;
  }
  res.headers.set("Content-Security-Policy", csp);
  if (/^\/(app|auth|connexion)/.test(req.nextUrl.pathname)) res.headers.set("Cache-Control", "private, no-store");
  return res;
}

export const config = { matcher: ["/((?!api/stripe|api/cron|_next/static|_next/image|img/|icons/|sw.js|manifest.webmanifest|favicon.ico).*)"] };

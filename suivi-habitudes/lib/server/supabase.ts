import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { need } from "./env";

/** Cookies de session invisibles pour le JavaScript de la page (httpOnly). */
export const hardened = (o: CookieOptions): CookieOptions => ({
  ...o, httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" && !process.env.APP_URL?.startsWith("http://localhost"),
});

async function sessionClient(key: string, extra?: Record<string, string>) {
  const jar = await cookies();
  return createServerClient(need("SUPABASE_URL"), key, {
    global: extra ? { headers: extra } : undefined,
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        // Pendant l'affichage d'une page, l'écriture est impossible : proxy.ts s'en charge.
        try { list.forEach((c) => jar.set(c.name, c.value, hardened(c.options))); } catch {}
      },
    },
  });
}

/** Client au nom de l'utilisateur connecté : les règles de la base s'appliquent. */
export const userClient = () => sessionClient(need("SUPABASE_PUBLISHABLE_KEY"));

/**
 * Client réservé aux appels d'authentification. Avec une clé sb_secret_, on transmet l'IP du visiteur
 * pour que les limites de Supabase visent chaque visiteur et non le serveur entier.
 * Ne jamais s'en servir pour lire des tables.
 */
export async function authClient() {
  const secret = need("SUPABASE_SECRET_KEY");
  if (!secret.startsWith("sb_secret_")) return userClient();
  return sessionClient(secret, { "Sb-Forwarded-For": await clientIp() });
}

/** Contourne les règles de la base. Uniquement pour le paiement, les rappels, la limitation et la suppression de compte. */
export const adminClient = () =>
  createClient(need("SUPABASE_URL"), need("SUPABASE_SECRET_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });

/** Client sans mémoire, pour revérifier un mot de passe sans toucher à la session en cours. */
export const throwawayClient = () =>
  createClient(need("SUPABASE_URL"), need("SUPABASE_PUBLISHABLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });

// x-real-ip est posé par Vercel et ne peut pas être falsifié par le visiteur.
export const clientIp = async () => (await headers()).get("x-real-ip") ?? "127.0.0.1";

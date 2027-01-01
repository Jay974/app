import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { configured } from "@/lib/server/env";
import { Scene } from "./scene";
export function AuthPage({ title, intro, children, foot }: { title: string; intro?: string; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <div className="auth"><Scene stones={7} />
      <main id="contenu"><p className="who"><Link href="/">{BRAND.name}</Link></p><h1>{title}</h1>{intro ? <p>{intro}</p> : null}
        {configured() ? children : <p className="empty">Les espaces clients ne sont pas encore ouverts : la base Supabase reste à connecter. <Link href="/demo">Essayer la démo</Link></p>}
        {foot ? <p className="quiet">{foot}</p> : null}</main></div>
  );
}

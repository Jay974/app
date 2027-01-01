import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/bebas-neue/latin-400.css";
import "@fontsource/bebas-neue/latin-ext-400.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { BRAND } from "@/lib/brand";
import { appUrl } from "@/lib/server/env";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: { default: `${BRAND.name} : tes objectifs de l'année, jour après jour`, template: `%s · ${BRAND.name}` },
  description: "Grave tes objectifs, pointe chaque jour, vois tout de suite si tu prends du retard. Chaque jour tenu fait monter ton cairn.",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-180.png" },
  appleWebApp: { capable: true, title: BRAND.short, statusBarStyle: "black-translucent" },
  openGraph: { images: ["/img/partage.jpg"], locale: "fr_FR", type: "website" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0d0d0d" };

export default async function Root({ children }: { children: React.ReactNode }) {
  await connection(); // rendu à la demande : nécessaire au jeton de sécurité (CSP) unique par visite
  return <html lang="fr" data-theme="aube" suppressHydrationWarning><body><a className="skip" href="#contenu">Aller au contenu</a>{children}</body></html>;
}

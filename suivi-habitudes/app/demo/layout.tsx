import type { Metadata } from "next";
import { SpaceProvider } from "@/components/store";
import { demoSpace } from "@/lib/demo";
export const metadata: Metadata = { title: "Démo", robots: { index: false } };
export default function DemoLayout({ children }: { children: React.ReactNode }) {
  const today = `${new Date().getUTCFullYear()}-08-24`; // une année déjà bien entamée
  return <SpaceProvider initial={demoSpace(today)} initialToday={today} mode="demo" account={{ email: "", mfa: false, pushKey: null, offers: [] }}>{children}</SpaceProvider>;
}

import type { Metadata } from "next";
import { SpaceProvider } from "@/components/store";
import { localToday } from "@/lib/model";
import { pushKey } from "@/lib/server/env";
import { requireUser } from "@/lib/server/session";
import { loadSpace } from "@/lib/server/space";
import { getOffers } from "@/lib/server/stripe";
import { userClient } from "@/lib/server/supabase";

export const metadata: Metadata = { title: "Mon espace", robots: { index: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser(), sb = await userClient(), guess = new Date().getUTCFullYear();
  let space = await loadSpace(sb, guess);
  const today = localToday(space.profile.timezone), year = Number(today.slice(0, 4));
  if (year !== guess) space = await loadSpace(sb, year);
  return (
    <SpaceProvider initial={space} initialToday={today} mode="live" account={{ email: user.email, mfa: user.mfa, pushKey: pushKey(), offers: await getOffers() }}>{children}</SpaceProvider>
  );
}

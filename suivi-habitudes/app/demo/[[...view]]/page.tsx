import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { VIEWS } from "@/lib/model";
export default async function Page({ params }: { params: Promise<{ view?: string[] }> }) {
  const v = (await params).view ?? [];
  if (!VIEWS.includes(v[0] ?? "") || v.length > (v[0] === "objectif" ? 2 : 1)) notFound();
  return <Shell />;
}

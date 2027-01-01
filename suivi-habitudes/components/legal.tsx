import Link from "next/link";
import { BRAND } from "@/lib/brand";
export const Legal = ({ title, children }: { title: string; children: React.ReactNode }) => <main id="contenu" className="legal"><p className="who"><Link href="/">{BRAND.name}</Link></p><h1>{title}</h1>{children}</main>;

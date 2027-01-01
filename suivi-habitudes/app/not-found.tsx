import Link from "next/link";
import { Legal } from "@/components/legal";
export default function NotFound() { return <Legal title="Ce chemin ne mène nulle part"><p>La page que tu cherches n'existe pas ou a changé d'adresse.</p><div className="row"><Link className="btn" href="/">Revenir à l'accueil</Link></div></Legal>; }

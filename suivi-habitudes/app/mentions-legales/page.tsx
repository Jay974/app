import { Legal } from "@/components/legal";
import { BRAND as B } from "@/lib/brand";
export const metadata = { title: "Mentions légales" };
export default function Page() { return <Legal title="Mentions légales"><h2>Éditeur</h2><p>{B.company}, SIRET {B.siret}, {B.address}. Contact : {B.email}. Responsable de la publication : {B.director}.</p><h2>Hébergement</h2><p>Site : Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis. Base de données : Supabase Inc.</p></Legal>; }

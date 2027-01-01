"use client";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main id="contenu" className="legal"><h1>Ça n'a pas chargé</h1><p>Tes données sont intactes. Réessaie dans un instant.</p><div className="row"><button className="btn" onClick={reset}>Réessayer</button></div></main>; }

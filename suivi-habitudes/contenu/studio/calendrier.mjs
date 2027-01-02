// node contenu/studio/calendrier.mjs 2027-01-11 → calendrier.csv à partir de la date de lancement (un lundi)
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RACINE } from "./outils.mjs";
const debut = process.argv[2] ?? "2027-01-11", src = readFileSync(join(RACINE, "contenu/calendrier.txt"), "utf8").split("\n").filter((l) => l && (!l.startsWith("#") || l.startsWith("## ")));
const F = [["La règle", "Le récit du cairn"], ["Le déclic", "L'idée reçue renversée"], ["Le défi", "À faire aujourd'hui"], ["L'outil", "Une fonction de l'app en situation"], ["La loupe", "Une habitude concrète"], ["Le miroir", "Une scène où l'on se reconnaît"], ["Le bilan", "Une question pour la semaine"]];
const A = ["Enregistre ce post", "Lien en bio : essaie la démo", "Dis-moi en commentaire", "Lien en bio : crée ton espace gratuit", "Enregistre ce post", "Envoie-le à quelqu'un", "Dis-moi en commentaire"];
const q = (v) => `"${String(v).replace(/"/g, '""')}"`; let chap = "", sem = 0, th = "", j = 0, d = 0; const out = [], vus = new Set();
for (const l of src) { if (l.startsWith("## ")) { chap = l.slice(3); continue; } if (l.startsWith("= ")) { th = l.slice(2); sem++; d = 0; continue; } const [v, c] = l.split(" | "); if (!c || vus.has(v) || vus.has(c)) throw Error("Ligne à revoir : " + l); vus.add(v).add(c); j++; const dt = new Date(Date.parse(debut) + (j - 1) * 864e5); out.push([j, dt.toISOString().slice(0, 10), new Intl.DateTimeFormat("fr-FR", { weekday: "long", timeZone: "UTC" }).format(dt), chap, sem, th, F[d][0], F[d][1], v, c, A[d]]); d++; }
if (j !== 365) throw Error(j + " jours au lieu de 365");
writeFileSync(join(RACINE, "contenu/calendrier.csv"), "\uFEFF" + [["jour", "date", "jour_semaine", "chapitre", "semaine", "thème", "rendez-vous", "forme", "accroche vidéo", "titre carrousel", "appel à l'action"], ...out].map((r) => r.map(q).join(";")).join("\r\n"));
console.log(j, "jours, du", out[0][1], "au", out.at(-1)[1]);

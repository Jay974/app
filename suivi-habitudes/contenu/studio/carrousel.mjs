// node contenu/studio/carrousel.mjs 1 → images 1080 × 1350 du carrousel du jour 1
import { join } from "node:path";
import { chapitre, chromium, dossier, lire, serveur } from "./outils.mjs";
const n = Number(process.argv[2]), dir = dossier(n), { slides } = lire(join(dir, "carrousel.json")), nav = await chromium().launch(), [srv, url] = await serveur();
const p = await nav.newPage({ viewport: { width: 1080, height: 1350 } }); p.on("pageerror", (e) => console.error(e.message));
await p.goto(url + "/contenu/studio/carrousel.html"); await p.waitForFunction(() => window.pret);
for (const [i, s] of slides.entries()) {
  await p.evaluate(([s, i, k]) => window.slide(s, i, k), [{ ...s, jour: n, chapitre: chapitre(n), image: s.image && `/contenu/jours/j${String(n).padStart(3, "0")}/${s.image}` }, i, slides.length]);
  const bas = await p.evaluate(() => [document.querySelector(".t").getBoundingClientRect().bottom, Math.min(1350, ...[...document.querySelectorAll(".cairn img")].map((e) => e.getBoundingClientRect().top)), document.querySelector(".t").scrollWidth > 930]);
  if (bas[0] > bas[1] - 8 || bas[2]) console.warn(`slide ${i + 1} : le texte touche le cairn`, bas);
  await p.screenshot({ path: join(dir, `slide-${i + 1}.png`) });
}
await nav.close(); srv.close(); console.log(slides.length, "slides");

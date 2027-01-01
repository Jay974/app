// Captures de l'app pour les contenus (app lancée sur le port 3100 : npx next start -p 3100).
// node contenu/studio/ecrans.mjs 1
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, dossier } from "./outils.mjs";
const dir = dossier(Number(process.argv[2])), b = await chromium().launch(); mkdirSync(dir, { recursive: true });
const p = await b.newPage({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, bypassCSP: true });
const va = async (u) => { await p.goto("http://localhost:3100" + u); await p.addStyleTag({ content: ".demo{display:none!important}" }).catch(() => {}); await p.evaluate(() => document.querySelectorAll(".demo").forEach((e) => (e.style.display = "none"))); await p.waitForTimeout(600); };
await va("/demo/aujourdhui"); await p.screenshot({ path: join(dir, "ecran-1.png") });
const rang = 1; // deuxième ligne : pas encore cochée dans la démo
const bx = await p.locator(".check .box").nth(rang).boundingBox(); console.log("point", [(bx.x + bx.width / 2) / 390, (bx.y + bx.height / 2) / 800].map((v) => +v.toFixed(3)));
await p.locator(".check").nth(rang).click(); await p.waitForTimeout(500); await p.screenshot({ path: join(dir, "ecran-2.png") });
await p.setViewportSize({ width: 560, height: 900 }); // la grille seule, sans sa carte : le carrousel la pose sur son propre verre
await p.addStyleTag({ content: "html,body,.shell,main,section,.grid365{background:none!important;box-shadow:none!important;backdrop-filter:none!important}body:before,body:after,.tabs,.scene{display:none!important}" });
await p.locator(".grid365").screenshot({ path: join(dir, "grille.png"), omitBackground: true });
await b.close();

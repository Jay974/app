import http from "node:http";
import { createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
// « Chapitre 1 · Le départ » pour un jour donné, lu dans calendrier.txt
export const chapitre = (jour) => { let c = "", n = 0; for (const l of readFileSync(join(RACINE, "contenu/calendrier.txt"), "utf8").split("\n")) { if (l.startsWith("## ")) { const [i, , t] = l.slice(3).split(" · "); c = `Chapitre ${i} · ${t}`; } else if (l.includes(" | ") && !l.startsWith("#") && ++n === jour) return c; } return ""; };
export const RACINE = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const dossier = (n) => join(RACINE, "contenu/jours", `j${String(n).padStart(3, "0")}`);
export const lire = (f) => JSON.parse(readFileSync(f, "utf8"));
export function chromium() { for (const b of [import.meta.url, "/"]) try { return createRequire(b)("playwright").chromium; } catch {} throw Error("Installe Playwright : npm i -D playwright && npx playwright install chromium"); }
const MIME = { ".html": "text/html", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".css": "text/css" };
export const serveur = () => new Promise((ok) => { const s = http.createServer((q, r) => { const f = join(RACINE, normalize(decodeURIComponent(q.url.split("?")[0]))); if (!f.startsWith(RACINE) || !existsSync(f) || !MIME[extname(f)]) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[extname(f)] }); createReadStream(f).pipe(r); }).listen(0, "127.0.0.1", () => ok([s, `http://127.0.0.1:${s.address().port}`])); });

/** Voix off (Gemini), puis minutage mot à mot (Groq). Refait seulement si le fichier manque. */
export async function voix(dir, texte, nom = "Charon") {
  const wav = join(dir, "voix.wav"), mots = join(dir, "mots.json");
  if (!existsSync(wav)) {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent", { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY || "proxy" }, body: JSON.stringify({ contents: [{ parts: [{ text: texte }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: nom } } } } }) });
    if (!r.ok) throw Error("Voix : " + (await r.text()).slice(0, 300));
    writeFileSync(wav, Buffer.from((await r.json()).candidates[0].content.parts[0].inlineData.data, "base64"));
  }
  if (!existsSync(mots)) {
    const f = new FormData(); f.set("file", new Blob([readFileSync(wav)]), "voix.wav"); f.set("model", "whisper-large-v3"); f.set("language", "fr"); f.set("response_format", "verbose_json"); f.set("timestamp_granularities[]", "word");
    const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY || "proxy"}` }, body: f });
    if (!r.ok) throw Error("Minutage : " + (await r.text()).slice(0, 300));
    writeFileSync(mots, await r.text());
  }
  return [wav, lire(mots)];
}

export const net = (s) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
/** Cale un script sur sa transcription : temps de début et de fin de chaque mot, puis de chaque lettre. */
export function caler(dits, words) {
  // Alignement mot à mot du script sur la transcription : un nombre écrit en chiffres ou un mot mal entendu ne décale pas la suite.
  const ent = words.map((w) => ({ n: net(w.word), a: w.start, b: w.end })).filter((w) => w.n);
  const M = Array.from({ length: dits.length + 1 }, () => new Uint16Array(ent.length + 1));
  for (let i = dits.length - 1; i >= 0; i--) for (let j = ent.length - 1; j >= 0; j--) M[i][j] = dits[i] === ent[j].n ? M[i + 1][j + 1] + 1 : Math.max(M[i + 1][j], M[i][j + 1]);
  const tps = Array(dits.length); for (let i = 0, j = 0; i < dits.length && j < ent.length; ) if (dits[i] === ent[j].n && M[i][j] === M[i + 1][j + 1] + 1) tps[i++] = ent[j++]; else if (M[i + 1][j] >= M[i][j + 1]) i++; else j++;
  console.log(`${tps.filter(Boolean).length}/${dits.length} mots calés sur la voix`);
  for (let i = 0; i < dits.length; i++) if (!tps[i]) { let k = i; while (k < dits.length && !tps[k]) k++; const a = i ? tps[i - 1].b : ent[0].a, b = k < dits.length ? tps[k].a : ent.at(-1).b, tot = dits.slice(i, k).join("").length; let c = 0; for (let m = i; m < k; m++) { const l = dits[m].length; tps[m] = { a: a + ((b - a) * c) / tot, b: a + ((b - a) * (c + l)) / tot }; c += l; } }
  const lettres = dits.flatMap((m, i) => Array.from(m, (_, k) => tps[i].a + ((tps[i].b - tps[i].a) * k) / m.length));
  return { tps, lettres };
}

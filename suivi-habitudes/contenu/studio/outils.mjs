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

// node contenu/studio/video.mjs 1          → vidéo du jour 1
// node contenu/studio/video.mjs 1 --apercu → quelques images pour contrôle
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, dossier, lire, serveur, voix } from "./outils.mjs";

const jour = Number(process.argv[2]), apercu = process.argv.includes("--apercu"), dir = dossier(jour), sc = lire(join(dir, "video.json"));
const FPS = 30, VITE = sc.vitesse ?? 1.06, AVANT = 0.15;
const [wav, tr] = await voix(dir, sc.plans.map((p) => p.dit).join("\n"), sc.voix);

// Repère chaque lettre du script dans l'enregistrement : les plans tombent pile sur la voix.
const net = (s) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
const lettres = []; for (const m of tr.words) { const n = net(m.word); for (let i = 0; i < n.length; i++) lettres.push(m.start + ((m.end - m.start) * i) / n.length); }
const total = sc.plans.reduce((s, p) => s + net(p.dit).length, 0);
const quand = (i) => AVANT + lettres[Math.min(lettres.length - 1, Math.max(0, Math.round((i * lettres.length) / total)))] / VITE;
const fin = AVANT + tr.words.at(-1).end / VITE + (sc.queue ?? 1.4);

const T = { decor: [], cam: [], pierres: [], vide: [], mots: [], manque: [], ecrans: [], titres: [], sous: [] };
let car = 0, nb = 0;
const plans = sc.plans.map((p) => { const d = car; car += net(p.dit).length; return { ...p, d, t: d ? quand(d) : 0 }; });
plans.forEach((p, k) => {
  const suiv = plans[k + 1]?.t ?? fin, mot = (w) => quand(p.d + Math.max(0, net(p.dit).indexOf(net(w))));
  if (p.decor) T.decor.push({ t: p.t, nom: p.decor, fondu: p.fondu ?? 0 });
  if (p.cam) T.cam.push({ t: p.t, z: p.cam[0], y: p.cam[1], sec: p.cam[2] ?? 0 });
  if (p.remise !== undefined) { T.vide.push(p.t); nb = p.remise; }
  if (p.pierres !== undefined) {
    if (p.pose === undefined) { if (p.t) T.vide.push(p.t); for (let i = 0; i < p.pierres; i++) T.pierres.push({ i, t: p.t + 0.001, la: true }); }
    else { const t0 = p.pose ? mot(p.pose) : p.t + 0.2; for (let i = nb; i < p.pierres; i++) T.pierres.push({ i, t: t0 + (i - nb) * (p.rythme ?? 0.3) }); }
    nb = p.pierres;
  }
  if (p.mot) T.mots.push({ t: p.t, fin: suiv, texte: p.mot, y: p.motY, rate: p.rate ? mot(p.rate) - p.t : 0 });
  if (p.manque) T.manque.push({ t: mot(p.rate ?? p.dit), fin: suiv, i: nb });
  if (p.ecran) T.ecrans.push({ t: p.t, fin: p.ecran.jusquaFin ? fin + 1 : suiv, images: p.ecran.images.map((f) => `/contenu/jours/j${String(jour).padStart(3, "0")}/${f}`), tap: p.ecran.tap ? mot(p.ecran.tap) : 1e9, px: p.ecran.point?.[0], py: p.ecran.point?.[1] });
  if (p.titre) T.titres.push({ t: p.t, fin: p.titreFin ? fin + 1 : suiv, lignes: p.titre, y: p.titreY, des: (p.titreSur ?? []).map((w) => (w ? mot(w) - p.t : 0)) });
  if (!p.sansSous) {
    const mots = p.dit.split(" "), bl = []; let b = "";
    for (const m of mots) { if (b && (b + " " + m).length > 21) { bl.push(b); b = m; } else b = b ? b + " " + m : m; if (/[.,:]$/.test(m)) { bl.push(b); b = ""; } } if (b) bl.push(b);
    for (let i = bl.length - 1; i > 0; i--) if (bl[i].length < 9 && !/[.,:]$/.test(bl[i - 1]) && (bl[i - 1] + bl[i]).length < 30) bl.splice(i - 1, 2, bl[i - 1] + " " + bl[i]);
    let c = p.d; const deb = bl.map((x) => { const t = Math.max(p.t, quand(c)); c += net(x).length; return t; });
    bl.forEach((x, i) => T.sous.push({ t: deb[i], fin: deb[i + 1] ?? (k === plans.length - 1 ? fin : suiv), texte: x.replace(/[.,:]$/, "") }));
  }
});

// ── Son : pierres, vent, nappe. Tout est synthétisé, donc libre de droits. ──
const SR = 48000, N = Math.ceil(fin * SR), son = new Float32Array(N); let g = 1;
const al = () => ((g = (g * 16807) % 2147483647) / 2147483647) * 2 - 1;
for (const s of T.pierres.filter((s) => !s.la)) { const o = Math.floor(s.t * SR), b = 150 + s.i * 26; for (let i = 0; i < SR * 0.5 && o + i < N; i++) { const t = i / SR; let v = 0; [[1, 0.9, 26], [2.32, 0.5, 38], [4.25, 0.35, 55], [6.63, 0.22, 80]].forEach(([m, a, d]) => { v += a * Math.exp(-t * d) * Math.sin(6.283 * b * m * t); }); v += al() * Math.exp(-t * 190) * 0.8; son[o + i] += v * (0.34 - s.i * 0.012); const e = o + i + Math.floor(SR * 0.11); if (e < N) son[e] += v * 0.06; } }
let br = 0, lp = 0;
const decorA = (t) => T.decor.filter((d) => d.t <= t).at(-1)?.nom;
const accords = { aube: [73.4, 110, 146.8, 220], soleil: [73.4, 110, 185, 220, 293.7], orage: [55, 82.4, 110, 130.8], nuit: [65.4, 98, 130.8, 196] }; let vols = {};
for (let i = 0; i < N; i++) {
  const t = i / SR; if (i % 480 === 0) { const d = decorA(t); for (const k in accords) vols[k] = (vols[k] ?? 0) + ((d === k ? 1 : 0) - (vols[k] ?? 0)) * 0.03; }
  br = br * 0.997 + al() * 0.03; lp += (br - lp) * 0.08; son[i] += lp * (0.10 + 0.45 * vols.orage) * (0.7 + 0.3 * Math.sin(t * 0.9)) + (vols.orage > 0.05 ? al() * 0.012 * vols.orage : 0);
  const env = Math.min(1, t / 1.2, (fin - t) / 1.2); for (const k in accords) if (vols[k] > 0.01) accords[k].forEach((f, j) => { son[i] += Math.sin(6.283 * f * t + Math.sin(t * 0.7 + j) * 0.6) * (0.03 / (1 + j * 0.35)) * vols[k] * env; });
}
const pcm = Buffer.alloc(N * 2); for (let i = 0; i < N; i++) pcm.writeInt16LE(Math.round(Math.tanh(son[i]) * 32000), i * 2);

// ── Images ──
const tmp = mkdtempSync(join(tmpdir(), "video-")), nav = await chromium().launch(), [srv, url] = await serveur();
const page = async () => { const p = await nav.newPage(); p.on("pageerror", (e) => console.error(e.message)); await p.goto(url + "/contenu/studio/moteur.html"); await p.waitForFunction(() => window.pret); await p.evaluate((t) => window.init(t), T); return p; };
const prise = (p, t, q = 0.93) => p.evaluate(([t, q]) => { window.draw(t); return document.getElementById("c").toDataURL("image/jpeg", q).slice(23); }, [t, q]);
try {
  if (apercu) {
    const p = await page(), n = 12; mkdirSync(join(tmp, "a")); 
    for (let i = 0; i < n; i++) { const pl = plans[i % plans.length]; const t = i < plans.length ? pl.t + ((plans[i + 1]?.t ?? fin) - pl.t) * 0.72 : fin - 0.5; writeFileSync(join(tmp, "a", `${String(i).padStart(2, "0")}.jpg`), Buffer.from(await prise(p, t), "base64")); }
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(tmp, "a/%02d.jpg"), "-vf", "scale=320:-1,tile=6x2", "-frames:v", "1", join(dir, "apercu.jpg")]); console.log("apercu.jpg", fin.toFixed(1) + " s");
  } else {
    writeFileSync(join(tmp, "son.pcm"), pcm);
    const tot = Math.floor(fin * FPS), L = 4;
    await Promise.all(Array.from({ length: L }, async (_, k) => { const p = await page(); for (let i = k; i < tot; i += L) writeFileSync(join(tmp, `${String(i).padStart(5, "0")}.jpg`), Buffer.from(await prise(p, i / FPS), "base64")); }));
    // son : mélange, mesure du volume, puis réglage à -14 LUFS (niveau des réseaux)
    const mix = join(tmp, "mix.wav");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-f", "s16le", "-ar", String(SR), "-ac", "1", "-i", join(tmp, "son.pcm"), "-filter_complex",
      `[0:a]aresample=${SR},atempo=${VITE},adelay=${AVANT * 1000},highpass=f=70,acompressor=threshold=-22dB:ratio=3.5:attack=5:release=120:makeup=2[v];[1:a]volume=0.8[s];[v][s]amix=inputs=2:duration=longest:normalize=0[a]`, "-map", "[a]", "-c:a", "pcm_f32le", mix]);
    const mesure = Number(/I:\s+(-[\d.]+) LUFS\s+Threshold/.exec(spawnSync("ffmpeg", ["-hide_banner", "-i", mix, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" }).stderr)[1]);
    await new Promise((ok, no) => spawn("ffmpeg", ["-v", "error", "-y", "-framerate", String(FPS), "-i", join(tmp, "%05d.jpg"), "-i", mix,
      "-af", `volume=${(-13.6 - mesure).toFixed(2)}dB,alimiter=limit=0.84:level=0:release=60,aresample=48000`, "-t", String(tot / FPS),
      "-c:v", "libx264", "-preset", "fast", "-crf", "22", "-maxrate", "8M", "-bufsize", "14M", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ac", "2", "-movflags", "+faststart", join(dir, "video.mp4")], { stdio: "inherit" }).on("close", (c) => (c ? no(Error("ffmpeg")) : ok())));
    console.log("video.mp4", (tot / FPS).toFixed(1) + " s");
  }
} finally { await nav.close(); srv.close(); rmSync(tmp, { recursive: true, force: true }); }

// node contenu/studio/video.mjs 1          → vidéo du jour 1
// node contenu/studio/video.mjs 1 --apercu → quelques images pour contrôle
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chapitre, chromium, dossier, lire, serveur, voix } from "./outils.mjs";

const jour = Number(process.argv[2]), apercu = process.argv.includes("--apercu"), dir = dossier(jour), sc = lire(join(dir, "video.json"));
const FPS = 30, VITE = sc.vitesse ?? 1.06, AVANT = 0.15;
const [wav, tr] = await voix(dir, sc.plans.map((p) => p.dit).join("\n"), sc.voix);

// Repère chaque lettre du script dans l'enregistrement : les plans tombent pile sur la voix.
const net = (s) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
// Alignement mot à mot du script sur la transcription : un nombre écrit en chiffres ou un mot mal entendu ne décale pas la suite.
const dits = sc.plans.flatMap((p) => p.dit.split(" ")).map(net).filter(Boolean), ent = tr.words.map((w) => ({ n: net(w.word), a: w.start, b: w.end })).filter((w) => w.n);
const M = Array.from({ length: dits.length + 1 }, () => new Uint16Array(ent.length + 1));
for (let i = dits.length - 1; i >= 0; i--) for (let j = ent.length - 1; j >= 0; j--) M[i][j] = dits[i] === ent[j].n ? M[i + 1][j + 1] + 1 : Math.max(M[i + 1][j], M[i][j + 1]);
const tps = Array(dits.length); for (let i = 0, j = 0; i < dits.length && j < ent.length; ) if (dits[i] === ent[j].n && M[i][j] === M[i + 1][j + 1] + 1) tps[i++] = ent[j++]; else if (M[i + 1][j] >= M[i][j + 1]) i++; else j++;
console.log(`${tps.filter(Boolean).length}/${dits.length} mots calés sur la voix`);
for (let i = 0; i < dits.length; i++) if (!tps[i]) { let k = i; while (k < dits.length && !tps[k]) k++; const a = i ? tps[i - 1].b : ent[0].a, b = k < dits.length ? tps[k].a : ent.at(-1).b, tot = dits.slice(i, k).join("").length; let c = 0; for (let m = i; m < k; m++) { const l = dits[m].length; tps[m] = { a: a + ((b - a) * c) / tot, b: a + ((b - a) * (c + l)) / tot }; c += l; } }
const lettres = dits.flatMap((m, i) => Array.from(m, (_, k) => tps[i].a + ((tps[i].b - tps[i].a) * k) / m.length));
const quand = (i) => AVANT + lettres[Math.min(lettres.length - 1, Math.max(0, i))] / VITE;
const fin = AVANT + tr.words.at(-1).end / VITE + (sc.queue ?? 1.4);

const T = { decor: [], cam: [], pierres: [], vide: [], mots: [], manque: [], ecrans: [], titres: [], sous: [], impacts: [], whooshs: [], musique: [], compteurs: [], grilles: [], jour, chapitre: chapitre(jour).toUpperCase(), badge: 1e9 };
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
  if (p.impact) T.impacts.push({ t: p.impact.sur ? mot(p.impact.sur) : p.t, f: p.impact.force ?? 1 });
  if (k && (p.decor || p.whoosh)) T.whooshs.push(p.t);
  if (p.musique !== undefined) T.musique.push({ t: p.t, v: p.musique });
  if (p.mot) T.mots.push({ t: p.motSur ? mot(p.motSur) : p.t, fin: suiv, rouge: p.motRouge, compte: p.compte, taille: p.motTaille, texte: p.mot, y: p.motY, rate: p.rate ? Math.max(0.18, mot(p.rate) - p.t) : 0 });
  if (p.compteur) { T.compteurs.push({ t: p.t, fin: suiv }); T.badge = suiv; T.impacts.push({ t: p.t + 0.5, f: 1 }); }
  if (p.grille) T.grilles.push({ t: p.t, fin: suiv, rouges: 0, blancs: 0, duree: 0.6, ...p.grille, des: p.grille.sur ? mot(p.grille.sur) - p.t : 0.5 });
  if (p.manque) T.manque.push({ t: mot(p.rate ?? p.dit), fin: suiv, i: nb });
  if (p.ecran) T.ecrans.push({ t: p.t, fin: p.ecran.jusquaFin ? fin + 1 : suiv, images: p.ecran.images.map((f) => `/contenu/jours/j${String(jour).padStart(3, "0")}/${f}`), tap: p.ecran.tap ? mot(p.ecran.tap) : 1e9, px: p.ecran.point?.[0], py: p.ecran.point?.[1] });
  if (p.titre) { let c = p.titreDit ? p.d + net(p.dit).indexOf(net(p.titreDit)) : p.d, rg = false, av = p.t; T.titres.push({ t: p.t, fin: p.titreFin ? fin + 1 : suiv, y: p.titreY, taille: p.titreTaille, lignes: p.titre.map((l) => l.split(" ").map((w) => { const deb = w.startsWith("*"); if (deb) rg = true; const r = rg; if (w.endsWith("*")) rg = false; const x = w.replace(/\*/g, ""), t = p.titreFixe ? p.t : net(x) ? Math.max(p.t, quand(c)) : av; av = t; c += net(x).length; return { x: x.toUpperCase(), r, t }; })) }); }
  if (!p.sansSous) {
    const mots = p.dit.split(" "), bl = []; let b = "";
    for (const m of mots) { if (b && (b + " " + m).length > 18) { bl.push(b); b = m; } else b = b ? b + " " + m : m; if (/[.,:]$/.test(m)) { bl.push(b); b = ""; } } if (b) bl.push(b);
    for (let i = bl.length - 1; i > 0; i--) if (bl[i].length < 9 && !/[.,:]$/.test(bl[i - 1]) && (bl[i - 1] + bl[i]).length < 24) bl.splice(i - 1, 2, bl[i - 1] + " " + bl[i]);
    let c = p.d; const gr = bl.map((x) => x.split(" ").map((m) => { const t = Math.max(p.t, quand(c)); c += net(m).length; return { x: m.replace(/[.,:]$/, "").toUpperCase().replace("'", "’"), t }; }));
    gr.forEach((g, i) => T.sous.push({ t: g[0].t, fin: gr[i + 1]?.[0].t ?? (k === plans.length - 1 ? fin : suiv), mots: g.filter((m) => m.x) }));
  }
});

// ── Son : pierres, vent, nappe. Tout est synthétisé, donc libre de droits. ──
const SR = 48000, N = Math.ceil(fin * SR), son = new Float32Array(N); let g = 1;
const al = () => ((g = (g * 16807) % 2147483647) / 2147483647) * 2 - 1;
for (const s of T.pierres.filter((s) => !s.la)) { const o = Math.floor(s.t * SR), b = 150 + s.i * 26; for (let i = 0; i < SR * 0.5 && o + i < N; i++) { const t = i / SR; let v = 0; [[1, 0.9, 26], [2.32, 0.5, 38], [4.25, 0.35, 55], [6.63, 0.22, 80]].forEach(([m, a, d]) => { v += a * Math.exp(-t * d) * Math.sin(6.283 * b * m * t); }); v += al() * Math.exp(-t * 190) * 0.8; son[o + i] += v * (0.34 - s.i * 0.012); const e = o + i + Math.floor(SR * 0.11); if (e < N) son[e] += v * 0.06; } }
const A = (t, l, d = 0) => l.filter((m) => m.t <= t).at(-1)?.v ?? d, TAU = 6.283185;
// impacts (coup grave + souffle) et whooshs avant chaque changement de lumière
for (const e of T.impacts) { const o = Math.floor(e.t * SR); let ph = 0; for (let i = 0; i < SR * 1.3 && o + i < N; i++) { const t = i / SR; ph += (TAU * (38 + 90 * Math.exp(-t * 22))) / SR; son[o + i] += (Math.sin(ph) * Math.exp(-t * 3.4) * 0.85 + al() * Math.exp(-t * 26) * 0.35) * e.f * 0.8; } }
for (const w of T.whooshs) { const d = 0.42, o = Math.floor((w - d) * SR); let b1 = 0, b2 = 0; for (let i = 0; i < SR * (d + 0.16); i++) { if (o + i < 0 || o + i >= N) continue; const k = i / (SR * d), v = k < 1 ? k ** 3 : Math.exp(-(k - 1) * 14), f = 0.03 + 0.3 * Math.min(1, k) ** 2; b1 += (al() - b1) * f; b2 += (b1 - b2) * f; son[o + i] += (b1 - b2 * 0.6) * v * 0.55; } }
// cliquetis du compteur
for (const c of T.compteurs) for (let n = 0; n < 11; n++) { const o = Math.floor((c.t + 0.5 * (1 - (1 - n / 11) ** 0.5)) * SR); for (let i = 0; i < SR * 0.02 && o + i < N; i++) son[o + i] += al() * Math.exp(-i / (SR * 0.003)) * 0.28; }
// musique : pulsation sombre à 96 bpm, basse, nappe et montée ; elle se coupe quand un plan le demande
const BT = 60 / 96, BAS = [36.71, 36.71, 29.14, 32.7], NAP = [[146.8, 174.6, 220], [146.8, 174.6, 220], [116.5, 146.8, 174.6], [130.8, 164.8, 196]]; let vol = 0, lf = 0, kph = 0, hp = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR; vol += (A(t, T.musique) - vol) * 0.0003; const m = vol * Math.min(1, (fin - t) / 0.8);
  const b = t / BT, n = Math.floor(b), fb = (b - n) * BT, bar = Math.floor(n / 4) % 4, duck = 1 - 0.65 * Math.exp(-fb * 9);
  if (fb < 1 / SR) kph = 0; kph += (TAU * (44 + 110 * Math.exp(-fb * 32))) / SR;
  let v = n % 4 === 3 && vol < 0.9 ? 0 : Math.sin(kph) * Math.exp(-fb * 8) * 0.42;
  const f = BAS[bar], sw = ((t * f * 2) % 1) * 2 - 1; lf += (sw - lf) * (0.03 + 0.03 * vol); v += (lf * 0.26 + Math.sin(TAU * f * t) * 0.26) * duck;
  NAP[bar].forEach((q, j) => { v += (Math.sin(TAU * q * t) + Math.sin(TAU * q * 1.004 * t)) * (0.022 - j * 0.004) * duck; });
  const h8 = (b * 2) % 1, hn = al(); v += (hn - hp) * Math.exp(-h8 * 16) * (Math.floor(b * 2) % 2 ? 0.05 : 0.02) * vol; hp = hn;
  if (n % 4 === 2) v += al() * Math.exp(-fb * 16) * 0.13 * vol;
  son[i] += v * m * 0.5;
}
const pcm = Buffer.alloc(N * 2); for (let i = 0; i < N; i++) pcm.writeInt16LE(Math.round(Math.tanh(son[i]) * 32000), i * 2);

// ── Images ──
const tmp = mkdtempSync(join(tmpdir(), "video-")), nav = await chromium().launch(), [srv, url] = await serveur();
const page = async () => { const p = await nav.newPage(); p.on("pageerror", (e) => console.error(e.message)); await p.goto(url + "/contenu/studio/moteur.html"); await p.waitForFunction(() => window.pret); await p.evaluate((t) => window.init(t), T); return p; };
const prise = (p, t, q = 0.93) => p.evaluate(([t, q]) => { window.draw(t); return document.getElementById("c").toDataURL("image/jpeg", q).slice(23); }, [t, q]);
try {
  if (apercu) {
    const p = await page(), n = 24; mkdirSync(join(tmp, "a")); 
    for (let i = 0; i < n; i++) { const pl = plans[i % plans.length]; const t = i < plans.length ? pl.t + ((plans[i + 1]?.t ?? fin) - pl.t) * 0.72 : fin - 0.5; writeFileSync(join(tmp, "a", `${String(i).padStart(2, "0")}.jpg`), Buffer.from(await prise(p, t), "base64")); }
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(tmp, "a/%02d.jpg"), "-vf", "scale=290:-1,tile=8x3", "-frames:v", "1", join(dir, "apercu.jpg")]); console.log("apercu.jpg", fin.toFixed(1) + " s");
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
    if (sc.couverture) { const p = await page(); await p.evaluate((l) => window.couverture(l), sc.couverture); writeFileSync(join(dir, "couverture.jpg"), Buffer.from(await p.evaluate(() => document.getElementById("c").toDataURL("image/jpeg", 0.93).slice(23)), "base64")); }
    console.log("video.mp4", (tot / FPS).toFixed(1) + " s");
  }
} finally { await nav.close(); srv.close(); rmSync(tmp, { recursive: true, force: true }); }

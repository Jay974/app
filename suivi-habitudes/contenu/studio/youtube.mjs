// node contenu/studio/youtube.mjs 1            → vidéo longue n° 1 (voix, lèvres, images, son, sous-titres, miniature)
// node contenu/studio/youtube.mjs 1 --apercu   → planches de contrôle
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { caler, chromium, lire, net, RACINE, serveur, voix } from "./outils.mjs";
import { son as fabriquer, SR } from "./son.mjs";

const num = `y${String(Number(process.argv[2])).padStart(3, "0")}`, dir = join(RACINE, "contenu/youtube", num), sc = lire(join(dir, "script.json")), FPS = 25, VS = sc.vitesse ?? 1;
const T = { dos: `/contenu/youtube/${num}`, avatar: lire(join(RACINE, "contenu/youtube/avatar/avatar.json")), marque: sc.marque ?? ["The Original", "Sparta"], plans: [], impacts: [], whooshs: [], musique: [], tons: [], pierres: [], long: true, bouche: [], env: [] };
const tmp = mkdtempSync(join(tmpdir(), "yt-")), pistes = [], srt = [], chapitres = []; let t0 = 0.5;

// ── Montage : chaque plan tombe sur sa phrase ──
for (const [n, s] of sc.sections.entries()) {
  const d = join(dir, "voix", s.nom); mkdirSync(d, { recursive: true });
  const [wav, tr] = await voix(d, s.plans.map((p) => p.dit).join("\n"), sc.voix), dits = s.plans.flatMap((p) => p.dit.split(" ")).map(net).filter(Boolean), { tps, lettres } = caler(dits, tr.words);
  const debut = t0, quand = (i) => debut + lettres[Math.min(lettres.length - 1, Math.max(0, i))] / VS;
  // voix remise à plat (16 kHz) pour mesurer son énergie image par image
  const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", wav, "-af", `atempo=${VS}`, "-f", "s16le", "-ar", "16000", "-ac", "1", "-"], { maxBuffer: 1 << 28 }), ech = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length >> 1);
  const rms = (t, l) => { const a = Math.max(0, Math.floor((t - debut) * 16000)), b = Math.min(ech.length, a + Math.floor(l * 16000)); let e = 0; for (let i = a; i < b; i++) e += ech[i] ** 2; return b > a ? Math.sqrt(e / (b - a)) / 32768 : 0; };
  const sec = ech.length / 16000, fin = debut + sec; let mx = 0; for (let t = debut; t < fin; t += 0.05) mx = Math.max(mx, rms(t, 0.05));
  for (let t = Math.floor(debut * 50); t < fin * 50; t++) T.env[t] = Math.min(1, rms(t / 50 - 0.04, 0.1) / (mx * 0.6));
  // lèvres : la lettre prononcée choisit la bouche, le volume décide si elle s'ouvre
  const plat = s.plans.flatMap((p) => p.dit.split(" ")).filter((m) => net(m)).join("").toLowerCase().replace(/[^a-zàâäéèêëîïôöùûüç0-9]/g, "").replace(/ç/g, "c"); let li = 0;
  for (let k = Math.ceil(debut * FPS); k < fin * FPS; k++) {
    const t = k / FPS, v = rms(t - 0.02, 0.06) / mx; while (li < lettres.length - 1 && quand(li + 1) <= t + 0.03) li++;
    let b = "-"; const z = plat.slice(li, li + 3), c = z[0];
    if (v > 0.09) { b = /^(ou|on|au|eau|eu|oi|o|u|û|ù|ô)/.test(z) ? "O" : /^[mbp]/.test(c) ? "-" : /^(a|à|â)/.test(c) ? "A" : /^[eéèêë]/.test(c) ? "E" : /^[iîy]/.test(c) ? "I" : v > 0.5 ? "E" : "I"; if (b === "A" && v < 0.25) b = "I"; if (b === "E" && v < 0.2) b = "I"; if (b === "-" && v > 0.55) b = "I"; }
    T.bouche[k] = b;
  }
  for (let k = Math.ceil(debut * FPS) + 1; k < fin * FPS - 1; k++) if (T.bouche[k] !== T.bouche[k - 1] && T.bouche[k] !== T.bouche[k + 1]) T.bouche[k] = T.bouche[k - 1]; // jamais moins de 2 images
  let car = 0; if (s.titre) chapitres.push([debut, s.num ? `Erreur ${s.num} : ${s.titre}` : s.titre]);
  const plans = s.plans.map((p) => { const d0 = car; car += net(p.dit).length; return { ...p, d0, n: car - d0 }; });
  plans.forEach((p, k) => {
    p.t = k ? quand(p.d0) - 0.06 : debut - (n ? 0.35 : 0.5); const mot = (w) => { const i = net(p.dit).indexOf(net(w)); if (i < 0) throw Error(`« ${w} » absent de « ${p.dit} »`); return quand(p.d0 + i); };
    p.num = s.num; p.titre ??= p.v === "chap" ? s.titre : undefined; if (p.v === "chap") p.sur = s.titre;
    // phrases : recadrage à chaque nouvelle phrase, sauf si elle est trop courte
    p.phrases = [p.t]; let c = 0; const ph = p.dit.split(/(?<=[.?!:])\s+/); for (const m of ph) { const q = quand(p.d0 + c); if (c && q - p.phrases.at(-1) > 1.5) p.phrases.push(q - 0.04); c += net(m).length; }
    for (const q of ["sur", "impactSur"]) if (p[q]) p[q] = mot(p[q]);
    p.liste = p.liste?.map(([x, w]) => ({ x, t: mot(w) })); p.lignes = p.lignes?.map(([x, w]) => ({ x, t: mot(w) }));
    p.duo = p.duo?.map(([a, b, w], i, l) => ({ a, b, t: mot(w), t0: 0 })); p.duo?.forEach((l, i) => { l.t0 = i ? p.duo[i - 1].t + 0.9 : p.t + 0.1; if (l.t0 > l.t - 0.3) l.t0 = l.t - 0.3; });
    p.duo2 = p.duo2?.map(([a, b]) => ({ a, b, t: mot(a === "Le truc bien" ? "le truc bien" : "le truc nul") }));
    p.lignes2 = p.lignes2?.map(([a, b, w]) => ({ a, b, t: mot(w) })); if (p.semaine) { p.jt = p.semaine.map(mot); p.ratee = mot("raté mercredi"); p.total = p.impactSur; }
    if (p.impact) T.impacts.push({ t: p.sur ?? p.t, f: 0.8 }); if (p.impactSur) T.impacts.push({ t: p.impactSur, f: 1 });
    if (p.v === "chap") { T.impacts.push({ t: p.t + 0.05, f: 0.9 }); T.pierres.push({ i: p.num, t: p.t + 0.8 }); T.whooshs.push(p.t); T.tons.push({ t: p.t, v: [1, 0.944, 1.059, 0.891, 1][s.num - 1] }); } else if (k % 3 === 0 && p.v !== "a") T.whooshs.push(p.t);
    for (const l of [...(p.liste ?? []), ...(p.duo ?? [])]) T.impacts.push({ t: l.t, f: 0.25 });
    T.musique.push({ t: p.t, v: p.musique ?? (p.v === "chap" ? 1 : p.v === "n" ? 0.62 : p.v === "s" ? 0.52 : 0.42) }); T.plans.push(p);
  });
  // sous-titres : deux lignes au plus, coupés aux phrases
  let w = 0, g = []; const vide = () => { if (g.length) srt.push([g[0].a, g.at(-1).b, g.map((m) => m.x).join(" ")]); g = []; };
  for (const m of s.plans.flatMap((p) => p.dit.split(" "))) { const q = net(m) ? tps[w++] : null; g.push({ x: m, a: debut + (q?.a ?? 0) / VS, b: debut + (q?.b ?? g.at(-1)?.b - debut ?? 0) / VS }); if (/[.?!]$/.test(m) && g.length > 2 || g.map((y) => y.x).join(" ").length > 62) vide(); } vide();
  pistes.push([wav, debut]); t0 = fin + (sc.sections[n + 1]?.num ? 0.75 : 0.45);
}
T.plans.forEach((p, i) => { p.fin = T.plans[i + 1]?.t ?? t0 + 1.2; }); const fin = (T.fin = t0 + 1.2), tot = Math.floor(fin * FPS);
for (const s of T.impacts) s.t = Math.max(0, s.t); const mn = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
console.log(`${T.plans.length} plans, ${mn(fin)}, changement d'image toutes les ${(fin / T.plans.reduce((a, p) => a + p.phrases.length, 0)).toFixed(1)} s en moyenne`);
T.plans.forEach((p) => p.fin - p.t > 11 && console.log("plan long", (p.fin - p.t).toFixed(1), p.dit.slice(0, 60)));

// ── Images ──
const [srv, url] = await serveur(), navs = [], page = async () => { const nav = await chromium().launch(); navs.push(nav); const p = await nav.newPage(); p.on("pageerror", (e) => console.error(e.message)); await p.goto(url + "/contenu/studio/youtube.html"); await p.evaluate((t) => window.init(t), T); return p; };
const prise = async (p, t, q = 0.92) => Buffer.from(await p.evaluate(([t, q]) => { window.draw(t); return document.getElementById("c").toDataURL("image/jpeg", q).slice(23); }, [t, q]), "base64");
try {
  if (process.argv.includes("--apercu")) {
    const p = await page(), n = T.plans.length; for (let i = 0; i < n; i++) { const pl = T.plans[i]; writeFileSync(join(tmp, `${String(i).padStart(3, "0")}.jpg`), await prise(p, pl.t + (pl.fin - pl.t) * 0.86)); }
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(tmp, "%03d.jpg"), "-vf", "scale=384:-1,tile=6x9", join(dir, "apercu-%d.jpg")]);
  } else {
    const L = 4, part = Math.ceil(tot / L);
    const images = Promise.all(Array.from({ length: L }, async (_, k) => {
      const p = await page(), f = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", "12M", "-bufsize", "20M", "-pix_fmt", "yuv420p", "-threads", "1", join(tmp, `p${k}.mp4`)], { stdio: ["pipe", "inherit", "inherit"] });
      for (let i = k * part; i < Math.min(tot, (k + 1) * part); i++) { if (!f.stdin.write(await prise(p, i / FPS))) await new Promise((r) => f.stdin.once("drain", r)); if (!k && i % 500 === 0) console.log(`images ${Math.round((100 * i) / part)} %`); }
      f.stdin.end(); await new Promise((ok, no) => f.on("close", (c) => (c ? no(Error("images")) : ok())));
    }));
    writeFileSync(join(tmp, "son.pcm"), fabriquer(T, fin));
    const mix = join(tmp, "mix.wav"), ent = pistes.flatMap(([w]) => ["-i", w]), v = pistes.map(([, d], i) => `[${i}:a]aresample=${SR},atempo=${VS},adelay=${Math.round(d * 1000)}[v${i}]`).join(";");
    execFileSync("ffmpeg", ["-v", "error", "-y", ...ent, "-f", "s16le", "-ar", String(SR), "-ac", "1", "-i", join(tmp, "son.pcm"), "-filter_complex",
      `${v};${pistes.map((_, i) => `[v${i}]`).join("")}amix=inputs=${pistes.length}:duration=longest:normalize=0,highpass=f=70,acompressor=threshold=-22dB:ratio=3.5:attack=5:release=120:makeup=2,asplit[v][k];[${pistes.length}:a]volume=0.62[m];[m][k]sidechaincompress=threshold=0.05:ratio=3:attack=15:release=350[s];[v][s]amix=inputs=2:duration=longest:normalize=0[a]`, "-map", "[a]", "-c:a", "pcm_f32le", mix]);
    const mes = Number(/I:\s+(-[\d.]+) LUFS\s+Threshold/.exec(spawnSync("ffmpeg", ["-hide_banner", "-i", mix, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" }).stderr)[1]);
    await images; writeFileSync(join(tmp, "l.txt"), Array.from({ length: L }, (_, k) => `file 'p${k}.mp4'`).join("\n"));
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-i", join(tmp, "l.txt"), "-i", mix, "-af", `volume=${(-13.8 - mes).toFixed(2)}dB,alimiter=limit=0.84:level=0:release=60,aresample=48000`, "-t", String(tot / FPS), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ac", "2", "-movflags", "+faststart", join(dir, "video.mp4")]);
    const h = (t) => new Date(Math.max(0, t) * 1000).toISOString().slice(11, 23).replace(".", ","); writeFileSync(join(dir, "sous-titres.srt"), srt.map(([a, b, x], i) => `${i + 1}\n${h(a)} --> ${h(Math.min(b + 0.15, srt[i + 1]?.[0] ?? b + 0.15))}\n${x}\n`).join("\n"));
    writeFileSync(join(dir, "chapitres.txt"), [[0, "Pourquoi tu lâches"], ...chapitres].map(([t, x]) => `${mn(t)} ${x}`).join("\n") + "\n");
    console.log("video.mp4", mn(tot / FPS));
  }
  const p = await page(); await p.evaluate(() => window.mini()); writeFileSync(join(dir, "miniature.jpg"), Buffer.from(await p.evaluate(() => { const d = document.createElement("canvas"); d.width = 1280; d.height = 720; d.getContext("2d").drawImage(document.getElementById("c"), 0, 0, 1280, 720); return d.toDataURL("image/jpeg", 0.92).slice(23); }), "base64"));
} finally { for (const n of navs) await n.close(); srv.close(); rmSync(tmp, { recursive: true, force: true }); }

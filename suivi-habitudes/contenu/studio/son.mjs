// Bande-son créée par calcul (pierres, impacts, souffles, musique) : aucun droit à payer, aucun crédit à citer.
export const SR = 48000;
export function son(T, fin) {
// ── Son : pierres, vent, nappe. Tout est synthétisé, donc libre de droits. ──
const N = Math.ceil(fin * SR), son = new Float32Array(N); let g = 1;
const al = () => ((g = (g * 16807) % 2147483647) / 2147483647) * 2 - 1;
for (const s of (T.pierres ?? []).filter((s) => !s.la)) { const o = Math.floor(s.t * SR), b = 150 + s.i * 26; for (let i = 0; i < SR * 0.5 && o + i < N; i++) { const t = i / SR; let v = 0; [[1, 0.9, 26], [2.32, 0.5, 38], [4.25, 0.35, 55], [6.63, 0.22, 80]].forEach(([m, a, d]) => { v += a * Math.exp(-t * d) * Math.sin(6.283 * b * m * t); }); v += al() * Math.exp(-t * 190) * 0.8; son[o + i] += v * (0.34 - s.i * 0.012); const e = o + i + Math.floor(SR * 0.11); if (e < N) son[e] += v * 0.06; } }
const A = (t, l, d = 0) => l.filter((m) => m.t <= t).at(-1)?.v ?? d, TAU = 6.283185;
// impacts (coup grave + souffle) et whooshs avant chaque changement de lumière
for (const e of T.impacts) { const o = Math.floor(e.t * SR); let ph = 0; for (let i = 0; i < SR * 1.3 && o + i < N; i++) { const t = i / SR; ph += (TAU * (38 + 90 * Math.exp(-t * 22))) / SR; son[o + i] += (Math.sin(ph) * Math.exp(-t * 3.4) * 0.85 + al() * Math.exp(-t * 26) * 0.35) * e.f * 0.8; } }
for (const w of T.whooshs) { const d = 0.42, o = Math.floor((w - d) * SR); let b1 = 0, b2 = 0; for (let i = 0; i < SR * (d + 0.16); i++) { if (o + i < 0 || o + i >= N) continue; const k = i / (SR * d), v = k < 1 ? k ** 3 : Math.exp(-(k - 1) * 14), f = 0.03 + 0.3 * Math.min(1, k) ** 2; b1 += (al() - b1) * f; b2 += (b1 - b2) * f; son[o + i] += (b1 - b2 * 0.6) * v * 0.55; } }
// cliquetis du compteur
for (const c of T.compteurs ?? []) for (let n = 0; n < 11; n++) { const o = Math.floor((c.t + 0.5 * (1 - (1 - n / 11) ** 0.5)) * SR); for (let i = 0; i < SR * 0.02 && o + i < N; i++) son[o + i] += al() * Math.exp(-i / (SR * 0.003)) * 0.28; }
// musique : pulsation sombre à 96 bpm, basse, nappe et montée ; elle se coupe quand un plan le demande
const BT = 60 / 96, BAS = [36.71, 36.71, 29.14, 32.7], NAP = [[146.8, 174.6, 220], [146.8, 174.6, 220], [116.5, 146.8, 174.6], [130.8, 164.8, 196]]; let vol = 0, lf = 0, kph = 0, hp = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR; vol += (A(t, T.musique) - vol) * 0.0003; const m = vol * Math.min(1, (fin - t) / 0.8);
  const b = t / BT, n = Math.floor(b), fb = (b - n) * BT, bar = Math.floor(n / 4) % 4, duck = 1 - 0.65 * Math.exp(-fb * 9);
  if (fb < 1 / SR) kph = 0; kph += (TAU * (44 + 110 * Math.exp(-fb * 32))) / SR;
  let v = (n % 4 === 3 && vol < 0.9) || (T.long && vol < 0.5) ? 0 : Math.sin(kph) * Math.exp(-fb * 8) * 0.42;
  const ton = T.tons ? A(t, T.tons, 1) : 1, f = BAS[bar] * ton, sw = ((t * f * 2) % 1) * 2 - 1; lf += (sw - lf) * (0.03 + 0.03 * vol); v += (lf * 0.26 + Math.sin(TAU * f * t) * 0.26) * duck;
  NAP[bar].forEach((q0, j) => { const q = q0 * ton; v += (Math.sin(TAU * q * t) + Math.sin(TAU * q * 1.004 * t)) * (0.022 - j * 0.004) * duck; });
  const h8 = (b * 2) % 1, hn = al(); v += (hn - hp) * Math.exp(-h8 * 16) * (Math.floor(b * 2) % 2 ? 0.05 : 0.02) * vol; hp = hn;
  if (n % 4 === 2) v += al() * Math.exp(-fb * 16) * 0.13 * vol;
  son[i] += v * m * 0.5;
}
const pcm = Buffer.alloc(N * 2); for (let i = 0; i < N; i++) pcm.writeInt16LE(Math.round(Math.tanh(son[i]) * 32000), i * 2);
return pcm;
}

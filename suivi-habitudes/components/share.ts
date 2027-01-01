import { BRAND } from "@/lib/brand";
import { CAIRN } from "./scene";

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

/** Dessine une image 1080 × 1920 (story) sur l'appareil. Rien n'est envoyé au serveur. */
export async function shareCairn(d: { word: string; name: string; year: number; stones: number; lit: number; streak: number }) {
  const W = 1080, H = 1920, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d")!;
  const clair = document.documentElement.dataset.theme === "jour", ink = clair ? "#141414" : "#ffffff";
  const sky0 = `/img/scene-${({ jour: "clair", foret: "rayon", braise: "rouge", brume: "eteint" } as Record<string, string>)[document.documentElement.dataset.theme ?? ""] ?? "noir"}.webp`;
  const [sky, ...st] = await Promise.all([sky0, ...CAIRN.slice(0, d.stones).map((s) => `/img/pierre-${s.n}.webp`)].map(load));
  await document.fonts.load("400 100px 'Bebas Neue'");
  const pw = (H * 1344) / 1800, ox = (W - pw) / 2;
  x.drawImage(sky, ox, 0, pw, H);
  const g = x.createLinearGradient(0, 0, 0, H * 0.6);
  const v = clair ? "#efeeec" : "#0d0d0d";
  g.addColorStop(0, v + "d9"); g.addColorStop(0.6, v + "66"); g.addColorStop(1, v + "00");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const font = (px: number) => { x.font = `400 ${px}px "Bebas Neue", sans-serif`; };
  if ("letterSpacing" in x) x.letterSpacing = "4px";
  x.fillStyle = ink; x.textAlign = "center";
  let px = 560; font(px);
  while (x.measureText(d.word).width > W - 90) font(--px);
  x.fillText(d.word, W / 2, 760);
  const K = 0.72; // laisse respirer le haut de l'image
  st.forEach((im, i) => {
    const s = CAIRN[i], w = (s.w / 100) * pw * K, h = (w * im.height) / im.width, by = H * (1 - CAIRN[0].bottom / 100) - ((s.bottom - CAIRN[0].bottom) / 100) * H * K;
    x.save(); x.translate(W / 2 + (s.x / 100) * pw * K, by - h / 2); x.rotate((s.r * Math.PI) / 180); x.drawImage(im, -w / 2, -h / 2, w, h); x.restore();
  });
  font(72); x.fillText(`${d.name ? d.name + " " : ""}${d.year}`.toUpperCase(), W / 2, 170);
  font(96); x.fillText(`${d.lit} jour${d.lit > 1 ? "s" : ""} tenu${d.lit > 1 ? "s" : ""}`.toUpperCase(), W / 2, H - 190);
  font(44); if ("letterSpacing" in x) x.letterSpacing = "12px"; x.fillText(BRAND.name.toUpperCase(), W / 2, H - 120);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no()), "image/jpeg", 0.92));
  const file = new File([blob], `cairn-${d.year}.jpg`, { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if ((e as Error).name !== "AbortError") throw e; } return "shared"; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return "saved";
}

import { BRAND } from "@/lib/brand";
import { CAIRN } from "./scene";

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

/** Dessine une image 1080 × 1920 (story) sur l'appareil. Rien n'est envoyé au serveur. */
export async function shareCairn(d: { word: string; name: string; year: number; stones: number; lit: number; streak: number }) {
  const W = 1080, H = 1920, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d")!;
  const [sky, ...st] = await Promise.all(["/img/aube.webp", ...CAIRN.slice(0, d.stones).map((s) => `/img/pierre-${s.n}.webp`)].map(load));
  await document.fonts.load("700 100px 'Archivo Variable'");
  const pw = (H * 1344) / 1800, ox = (W - pw) / 2;
  x.drawImage(sky, ox, 0, pw, H);
  const g = x.createLinearGradient(0, 0, 0, H * 0.6);
  g.addColorStop(0, "#14212ae6"); g.addColorStop(0.6, "#14212a80"); g.addColorStop(1, "#14212a00");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const font = (px: number, w = 700) => { x.font = `${w} ${px}px "Archivo Variable", sans-serif`; };
  if ("fontStretch" in x) x.fontStretch = "expanded";
  x.fillStyle = "#ede9e0"; x.textAlign = "center";
  let px = 400; font(px);
  while (x.measureText(d.word).width > W - 90) font(--px);
  x.fillText(d.word, W / 2, 690);
  const K = 0.72; // laisse respirer le haut de l'image
  st.forEach((im, i) => {
    const s = CAIRN[i], w = (s.w / 100) * pw * K, h = (w * im.height) / im.width, by = H * (1 - CAIRN[0].bottom / 100) - ((s.bottom - CAIRN[0].bottom) / 100) * H * K;
    x.save(); x.translate(W / 2 + (s.x / 100) * pw * K, by - h / 2); x.rotate((s.r * Math.PI) / 180); x.drawImage(im, -w / 2, -h / 2, w, h); x.restore();
  });
  font(52); x.fillText(`${d.name ? d.name + " " : ""}${d.year}`, W / 2, 170);
  font(64); x.fillText(`${d.lit} jour${d.lit > 1 ? "s" : ""} tenu${d.lit > 1 ? "s" : ""}`, W / 2, H - 190);
  font(36, 500); x.fillStyle = "#c9ced0"; x.fillText(BRAND.name, W / 2, H - 120);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no()), "image/jpeg", 0.92));
  const file = new File([blob], `cairn-${d.year}.jpg`, { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if ((e as Error).name !== "AbortError") throw e; } return "shared"; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return "saved";
}

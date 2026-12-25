#!/usr/bin/env node
/**
 * Rend un ou plusieurs carousels en PNG 1080x1350 + légende.
 *
 * Usage : node scripts/render.js content/mon-carousel.json [autre.json ...]
 *         node scripts/render.js --all
 * Options : --theme=jaune   force un thème (sinon : champ "theme" du contenu, puis brand.default_theme)
 *
 * Sortie : output/<slug>/<theme>/slide-01.png ... + planche.png (vue d'ensemble) + legende.txt
 * Contrôles automatiques : débordements, titre hors cadre, police non chargée, image trop petite (code de sortie 2).
 *
 * Balisage autorisé dans title/body :
 *   **texte**   gras
 *   ==texte==   gras + couleur d'accent du thème
 *   //texte//   italique (un paragraphe entier en //...// devient la phrase d'accroche en accent)
 *   ^er^        exposant (1^er^)
 */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const brand = JSON.parse(fs.readFileSync(path.join(ROOT, 'brand.json'), 'utf8'));
const W = 1080, H = 1350, SAFE_BOTTOM = 1235;

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function md(s) {
  let h = esc(s);
  const accentPara = /^\/\/.*\/\/$/.test(s.trim());
  h = h.replace(/==(.+?)==/g, '<b class="a">$1</b>')
       .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
       .replace(/\/\/(.+?)\/\//g, '<i>$1</i>')
       .replace(/\^(.+?)\^/g, '<sup>$1</sup>');
  return accentPara ? `<span class="a">${h}</span>` : h;
}
const dataUri = f => `data:image/${path.extname(f).slice(1).replace('jpg', 'jpeg')};base64,` + fs.readFileSync(f).toString('base64');
const hand = `<svg width="78" height="78" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5c2.5-1.6 5.6-1.6 8 0"/><path d="M3 4.5l1.6-1.2M3 4.5l1.8.8"/><path d="M10 13V7.5a1.5 1.5 0 013 0V12"/><path d="M13 11.5a1.5 1.5 0 013 0V13"/><path d="M16 12.5a1.5 1.5 0 013 0v3.5a6 6 0 01-6 6h-1a6 6 0 01-4.8-2.4L5 16.2a1.5 1.5 0 012.3-1.9L10 17"/></svg>`;

function slideHtml(s, i, n, t, img) {
  const last = i === n - 1, num = String(i + 1).padStart(2, '0');
  const avatar = brand.avatar ? `<div class="av" style="background:url(${dataUri(path.join(ROOT, brand.avatar))}) center/cover"></div>`
                              : `<div class="av">${esc(brand.initials || '')}</div>`;
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="${t.font_url}" rel="stylesheet"><style>
*{margin:0;box-sizing:border-box}
body{width:${W}px;height:${H}px;background:${t.background};font-family:'${t.font_family}','Noto Color Emoji',sans-serif;color:${t.text};overflow:hidden;position:relative}
.hero{position:absolute;inset:0 0 auto 0;height:${last ? 820 : 760}px;background:${img ? `url(${img}) center/cover` : '#333'}}
.hero:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,${t.background}26 0%,${t.background}40 45%,${t.background} 100%)}
.num{position:absolute;top:34px;left:40px;font-size:26px;z-index:2;opacity:.9}
.ghost{position:absolute;top:10px;right:40px;font-size:220px;line-height:1;font-weight:800;color:rgba(255,255,255,.08);z-index:1;letter-spacing:-10px}
.content{position:absolute;left:96px;right:90px;top:var(--top);z-index:2}
.t{display:inline-block;background:${t.title_bg};color:${t.title_text};font-size:var(--tsize);line-height:1.08;padding:6px 18px 8px 14px;margin-bottom:8px;letter-spacing:-1px}
.t b{font-weight:800}
.body{margin-top:var(--gap)}.body p{font-size:var(--bsize);line-height:1.3;margin-bottom:var(--pgap)}
.body b{font-weight:800}.a{color:${t.accent}}.t .a{color:inherit}
sup{font-size:.55em;line-height:0}
.av{position:absolute;left:38px;bottom:40px;width:64px;height:64px;border-radius:50%;background:linear-gradient(135deg,${t.avatar_gradient[0]},${t.avatar_gradient[1]});color:${t.avatar_text};font-weight:800;font-size:24px;display:flex;align-items:center;justify-content:center;z-index:3}
.handle{position:absolute;left:116px;bottom:58px;font-size:24px;opacity:.8;z-index:3}
.sw{position:absolute;right:36px;bottom:30px;z-index:3}
</style></head><body style="--top:${last ? 600 : 560}px;--tsize:62px;--bsize:38px;--gap:58px;--pgap:46px">
<div class="hero"></div><div class="num">${num}</div><div class="ghost">${num}</div>
<div class="content">${s.title.map(x => `<span class="t">${md(x)}</span>`).join('<br>')}
<div class="body">${(s.body || []).map(p => `<p>${md(p)}</p>`).join('')}</div></div>
${avatar}<div class="handle">${esc(brand.handle || '')}</div>${last ? '' : `<div class="sw">${hand}</div>`}
</body></html>`;
}

// Réduit progressivement la taille si le texte déborde sur le pied de page.
async function fit(page) {
  const steps = [
    { top: null, tsize: 62, bsize: 38, gap: 58, pgap: 46 },
    { top: 520, tsize: 60, bsize: 36, gap: 48, pgap: 40 },
    { top: 480, tsize: 56, bsize: 34, gap: 42, pgap: 34 },
    { top: 440, tsize: 52, bsize: 32, gap: 36, pgap: 30 },
  ];
  for (const st of steps) {
    await page.evaluate(st => {
      const b = document.body.style;
      if (st.top) b.setProperty('--top', st.top + 'px');
      b.setProperty('--tsize', st.tsize + 'px'); b.setProperty('--bsize', st.bsize + 'px');
      b.setProperty('--gap', st.gap + 'px'); b.setProperty('--pgap', st.pgap + 'px');
    }, st);
    const bottom = await page.evaluate(() => {
      const ps = document.querySelectorAll('.body p'); const el = ps.length ? ps[ps.length - 1] : document.querySelector('.content');
      return el.getBoundingClientRect().bottom;
    });
    if (bottom <= SAFE_BOTTOM) return { ok: true, bottom };
  }
  return { ok: false };
}

// Contrôles automatiques du visuel : rien hors cadre, police chargée, aucun chevauchement.
async function visualChecks(page, t) {
  return page.evaluate(({ W, SAFE, fam }) => {
    const pb = [], M = 40;
    if (!document.fonts.check(`800 62px "${fam}"`) || !document.fonts.check(`400 38px "${fam}"`)) pb.push(`police ${fam} non chargée (rendu de secours) : vérifier la connexion à Google Fonts`);
    document.querySelectorAll('.t').forEach((el, k) => {
      const r = el.getBoundingClientRect();
      if (r.right > W - M || r.left < M) pb.push(`bloc de titre ${k + 1} hors cadre (${Math.round(r.left)}→${Math.round(r.right)}px)`);
      if (r.height > parseFloat(getComputedStyle(el).fontSize) * 1.8) pb.push(`ligne de titre ${k + 1} coupée sur 2 lignes : raccourcir`);
    });
    document.querySelectorAll('.body p').forEach((el, k) => {
      const r = el.getBoundingClientRect();
      if (r.right > W - M + 1) pb.push(`paragraphe ${k + 1} déborde à droite`);
      if (el.scrollWidth > el.clientWidth + 1) pb.push(`mot trop long dans le paragraphe ${k + 1}`);
      if (r.bottom > SAFE) pb.push(`paragraphe ${k + 1} chevauche le pied de page`);
    });
    const ghost = document.querySelector('.ghost').getBoundingClientRect();
    if (ghost.right > W) pb.push('numéro en filigrane coupé à droite');
    const av = document.querySelector('.av').getBoundingClientRect(), last = [...document.querySelectorAll('.body p, .t')].pop();
    if (last && last.getBoundingClientRect().bottom > av.top - 8) pb.push('texte trop proche de l\'avatar');
    return pb;
  }, { W, SAFE: SAFE_BOTTOM, fam: t.font_family });
}

function pngWidth(f) {
  try { const b = fs.readFileSync(f); return b.toString('ascii', 1, 4) === 'PNG' ? b.readUInt32BE(16) : null; } catch { return null; }
}

// Planche-contact de toutes les slides, pour la relecture d'ensemble.
async function contactSheet(page, out, n) {
  const imgs = Array.from({ length: n }, (_, i) => dataUri(path.join(out, `slide-${String(i + 1).padStart(2, '0')}.png`)));
  const cw = 360, chh = 450, gap = 16, cols = n <= 5 ? n : Math.ceil(n / 2), rows = Math.ceil(n / cols);
  const w = cols * cw + (cols + 1) * gap, h = rows * chh + (rows + 1) * gap;
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(${cols},${cw}px);gap:${gap}px;padding:${gap}px">${imgs.map(u => `<img src="${u}" style="width:${cw}px;height:${chh}px">`).join('')}</body>`);
  await page.screenshot({ path: path.join(out, 'planche.png') });
  await page.setViewportSize({ width: W, height: H });
}

(async () => {
  const args = process.argv.slice(2);
  const forced = (args.find(a => a.startsWith('--theme=')) || '').split('=')[1];
  let files = args.filter(a => !a.startsWith('--'));
  if (args.includes('--all')) files = fs.readdirSync(path.join(ROOT, 'content')).filter(f => f.endsWith('.json')).map(f => path.join(ROOT, 'content', f));
  if (!files.length) { console.log('Usage : node scripts/render.js content/xxx.json [--theme=rouge] | --all'); process.exit(1); }

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  let warnings = 0;
  for (const f of files) {
    const c = JSON.parse(fs.readFileSync(f, 'utf8'));
    const themeName = forced || c.theme || brand.default_theme || 'jaune';
    const theme = JSON.parse(fs.readFileSync(path.join(ROOT, 'themes', themeName + '.json'), 'utf8'));
    const out = path.join(ROOT, 'output', c.slug, themeName);
    fs.mkdirSync(out, { recursive: true });
    for (let i = 0; i < c.slides.length; i++) {
      const s = c.slides[i];
      const imgFile = s.image ? path.join(ROOT, s.image) : path.join(ROOT, 'output', c.slug, 'img', `s${i + 1}.png`);
      const img = fs.existsSync(imgFile) ? dataUri(imgFile) : null;
      if (!img) { console.warn(`  ! image manquante : ${path.relative(ROOT, imgFile)}`); warnings++; }
      await page.setContent(slideHtml(s, i, c.slides.length, theme, img), { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const r = await fit(page);
      if (!r.ok) { console.warn(`  ! ${c.slug} slide ${i + 1} : texte trop long, à raccourcir`); warnings++; }
      for (const pb of await visualChecks(page, theme)) { console.warn(`  ! ${c.slug} slide ${i + 1} : ${pb}`); warnings++; }
      if (img) { const wpx = pngWidth(imgFile); if (wpx && wpx < 1000) { console.warn(`  ! ${c.slug} slide ${i + 1} : image de fond trop petite (${wpx}px de large, min 1000)`); warnings++; } }
      await page.screenshot({ path: path.join(out, `slide-${String(i + 1).padStart(2, '0')}.png`) });
    }
    await contactSheet(page, out, c.slides.length);
    const tags = (c.hashtags || []).map(h => '#' + h.replace(/^#/, '')).join(' ');
    fs.writeFileSync(path.join(out, 'legende.txt'), (c.caption || '') + (tags ? '\n\n' + tags : '') + '\n');
    console.log(`OK  ${c.slug} (${themeName}) → ${path.relative(ROOT, out)}`);
  }
  await browser.close();
  if (warnings) { console.warn(`${warnings} avertissement(s)`); process.exitCode = 2; }
})();

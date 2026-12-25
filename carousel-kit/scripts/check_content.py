#!/usr/bin/env python3
"""Contrôle qualité des fichiers de contenu AVANT génération et rendu.

Usage : python3 scripts/check_content.py content/a.json [...]   |   --all
Code de sortie : 0 = parfait, 2 = avertissements à examiner, 1 = erreurs bloquantes.

Vérifie : structure et longueurs, balisage équilibré, typographie française,
mots répétés, orthographe (si `pyspellchecker` est installé : pip install pyspellchecker),
présence de sources quand un chiffre est cité, légende et hashtags, doublons entre carousels.
Les mots corrects mais inconnus du dictionnaire vont dans docs/dictionnaire-perso.txt.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIM = dict(slides=(5, 7), title_lines=3, title_chars=26, paras=3, para_chars=160, slide_chars=380,
           caption=(400, 1400), hashtags=(5, 12))
MARK = re.compile(r"\*\*|==|//|\^")

try:
    from spellchecker import SpellChecker
    SPELL = SpellChecker(language="fr")
    extra = ROOT / "docs" / "dictionnaire-perso.txt"
    if extra.exists():
        SPELL.word_frequency.load_words([w.strip().lower() for w in extra.read_text(encoding="utf-8").splitlines()
                                         if w.strip() and not w.startswith("#")])
except Exception:
    SPELL = None


def plain(s):
    return MARK.sub("", s)


def typo(text, where, warn, err):
    t = plain(text)
    if re.search(r"[A-Za-zÀ-ÿ0-9»)][;:!?]", t.replace("://", "")):
        warn(f"{where} : espace manquante avant ; : ! ? (typographie française) → « {t[:60]} »")
    if re.search(r"«\S|\S»", t):
        warn(f"{where} : espace manquante à l'intérieur des guillemets « »")
    if '"' in t:
        warn(f"{where} : guillemets droits \" : utiliser « »")
    if re.search(r"\d%", t):
        warn(f"{where} : écrire « 92 % » (espace avant %) et non « 92% »")
    if "  " in t:
        warn(f"{where} : double espace")
    if re.search(r"\s[,.]", t):
        warn(f"{where} : espace avant une virgule ou un point")
    if t != t.strip():
        warn(f"{where} : espace en début ou fin de texte")
    if re.search(r"\.\.\.", t):
        warn(f"{where} : « ... » : utiliser le caractère « … »")
    m = re.search(r"(?<![-'’])\b(\w+)\s+\1\b", t, re.I)
    if m and m.group(1).lower() not in ("nous", "vous"):
        warn(f"{where} : mot répété « {m.group(0)} »")
    for mk in ("**", "==", "//"):
        if text.count(mk) % 2:
            err(f"{where} : balisage {mk} non fermé")
    if text.count("^") % 2:
        err(f"{where} : balisage ^ non fermé")


def spell(text, where, warn):
    if not SPELL:
        return
    words = re.findall(r"[A-Za-zÀ-ÿœŒæÆ]+(?:['’][A-Za-zÀ-ÿ]+)?", plain(text))
    cand = []
    for w in words:
        w = re.sub(r"^[ldjmtnscqu]+['’]", "", w, flags=re.I)  # élisions : l', d', j', qu'…
        if len(w) < 3 or w.isupper() or w[0].isupper():
            continue  # acronymes et noms propres
        cand.append(w.lower())
    unknown = SPELL.unknown(cand)
    for u in sorted(unknown):
        sug = SPELL.correction(u)
        warn(f"{where} : orthographe ? « {u} »" + (f" → « {sug} » ?" if sug and sug != u else ""))


def check(path, seen):
    errs, warns = [], []
    err, warn = errs.append, warns.append
    try:
        c = json.loads(Path(path).read_text(encoding="utf-8"))
    except Exception as e:
        return [f"JSON invalide : {e}"], []
    slug = c.get("slug", "")
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug):
        err("slug invalide (minuscules, chiffres, tirets, sans accent)")
    if c.get("theme") and not (ROOT / "themes" / f"{c['theme']}.json").exists():
        err(f"thème inconnu : {c['theme']}")
    slides = c.get("slides", [])
    if not LIM["slides"][0] <= len(slides) <= LIM["slides"][1]:
        warn(f"{len(slides)} slides (recommandé : {LIM['slides'][0]} à {LIM['slides'][1]})")
    alltext = []
    for i, s in enumerate(slides, 1):
        w = f"slide {i}"
        if not s.get("image") and not s.get("image_prompt"):
            err(f"{w} : ni image ni image_prompt")
        if s.get("image") and not (ROOT / s["image"]).exists():
            err(f"{w} : image introuvable {s['image']}")
        if re.search(r"[À-ÿ]", s.get("image_prompt", "")):
            warn(f"{w} : image_prompt à écrire en anglais")
        title = s.get("title", [])
        if not title:
            err(f"{w} : titre vide")
        if len(title) > LIM["title_lines"]:
            warn(f"{w} : {len(title)} lignes de titre (max {LIM['title_lines']})")
        for j, line in enumerate(title, 1):
            if len(plain(line)) > LIM["title_chars"]:
                warn(f"{w} titre l.{j} : {len(plain(line))} caractères (max {LIM['title_chars']}) → « {plain(line)} »")
            typo(line, f"{w} titre l.{j}", warn, err)
            spell(line, f"{w} titre", warn)
        if "**" not in "".join(title) and "==" not in "".join(title):
            warn(f"{w} : aucun mot mis en valeur dans le titre")
        body = s.get("body", [])
        if len(body) > LIM["paras"]:
            warn(f"{w} : {len(body)} paragraphes (max {LIM['paras']})")
        total = 0
        for j, p in enumerate(body, 1):
            n = len(plain(p)); total += n
            if n > LIM["para_chars"]:
                warn(f"{w} § {j} : {n} caractères (max {LIM['para_chars']})")
            typo(p, f"{w} § {j}", warn, err)
            spell(p, f"{w} §{j}", warn)
            if plain(p)[-1:] not in ".!?…»)" and not re.search(r"[\U0001F300-\U0001FAFF]$", plain(p)):
                warn(f"{w} § {j} : pas de ponctuation finale")
        if total > LIM["slide_chars"]:
            warn(f"{w} : {total} caractères de corps (max {LIM['slide_chars']})")
        alltext += [plain(x) for x in title + body]
    joined = " ".join(alltext)
    if re.search(r"\d+\s?%|\b\d{2,}\b", joined) and not c.get("sources"):
        err("chiffre ou statistique cité sans champ « sources »")
    tu, vous = len(re.findall(r"\b(tu|ton|ta|tes|toi|t['’])\b", joined, re.I)), len(re.findall(r"\b(vous|votre|vos)\b", joined, re.I))
    if tu and vous:
        warn(f"mélange tutoiement ({tu}) / vouvoiement ({vous}) : la charte impose le tutoiement")
    cap = c.get("caption", "")
    if not LIM["caption"][0] <= len(cap) <= LIM["caption"][1]:
        warn(f"légende : {len(cap)} caractères (recommandé {LIM['caption'][0]} à {LIM['caption'][1]})")
    for k, para in enumerate(cap.split("\n")):
        if para.strip():
            typo(para, f"légende l.{k + 1}", warn, err); spell(para, "légende", warn)
    tags = c.get("hashtags", [])
    if not LIM["hashtags"][0] <= len(tags) <= LIM["hashtags"][1]:
        warn(f"{len(tags)} hashtags (recommandé {LIM['hashtags'][0]} à {LIM['hashtags'][1]})")
    if len(set(t.lower() for t in tags)) != len(tags):
        warn("hashtags en double")
    if any(re.search(r"[\s#À-ÿ]", t) for t in tags):
        warn("hashtag avec espace, # ou accent (moins bien indexé)")
    key = plain(" ".join(slides[0]["title"])).lower() if slides and slides[0].get("title") else ""
    if key in seen and seen[key] != slug:
        warn(f"même accroche que « {seen[key]} »")
    seen[key] = slug
    return errs, warns


def main():
    files = sorted((ROOT / "content").glob("*.json")) if "--all" in sys.argv else [Path(a) for a in sys.argv[1:] if not a.startswith("--")]
    if not files:
        sys.exit(__doc__)
    if not SPELL:
        print("(i) pyspellchecker absent : orthographe non vérifiée automatiquement (pip install pyspellchecker)")
    seen, code = {}, 0
    for f in files:
        errs, warns = check(f, seen)
        status = "ERREUR" if errs else ("À VOIR" if warns else "OK")
        print(f"{status:7} {Path(f).name}")
        for e in errs: print(f"   ✗ {e}")
        for w in warns: print(f"   ! {w}")
        code = 1 if errs else (code or (2 if warns else 0))
    sys.exit(code)


if __name__ == "__main__":
    main()

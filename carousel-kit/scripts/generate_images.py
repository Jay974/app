#!/usr/bin/env python3
"""Génère les images de fond manquantes d'un ou plusieurs carousels via l'API Gemini.

Usage : python3 scripts/generate_images.py content/mon-carousel.json [autre.json ...]
        python3 scripts/generate_images.py --all          (tous les fichiers de content/)
Options : --force  régénère même si l'image existe déjà

Clé API : variable d'environnement GEMINI_API_KEY (ou GOOGLE_API_KEY).
Sans clé, la requête part sans en-tête d'authentification (utile si un proxy l'injecte).
Les images sont écrites dans output/<slug>/img/sN.png
"""
import base64, concurrent.futures as cf, json, os, sys, time, urllib.request, urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BRAND = json.loads((ROOT / "brand.json").read_text(encoding="utf-8"))
MODEL = os.environ.get("IMAGE_MODEL", BRAND.get("image_model", "gemini-3.1-flash-image"))
ASPECT = BRAND.get("image_aspect_ratio", "4:3")
STYLE = BRAND.get("image_style", "")
KEY = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
URL = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent"


def generate(prompt: str, dest: Path, retries: int = 3) -> str:
    body = {
        "contents": [{"parts": [{"text": f"{prompt}. Style: {STYLE}"}]}],
        "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": ASPECT}},
    }
    headers = {"Content-Type": "application/json"}
    if KEY:
        headers["x-goog-api-key"] = KEY
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(URL, data=json.dumps(body).encode(), headers=headers)
            data = json.load(urllib.request.urlopen(req, timeout=180))
            for part in data["candidates"][0]["content"]["parts"]:
                if "inlineData" in part:
                    dest.write_bytes(base64.b64decode(part["inlineData"]["data"]))
                    return f"OK     {dest.relative_to(ROOT)}"
            raise RuntimeError("réponse sans image")
        except (urllib.error.URLError, RuntimeError, KeyError) as e:
            if attempt == retries:
                return f"ÉCHEC  {dest.relative_to(ROOT)} : {e}"
            time.sleep(5 * attempt)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    force = "--force" in sys.argv
    files = sorted((ROOT / "content").glob("*.json")) if "--all" in sys.argv else [Path(a) for a in args]
    if not files:
        sys.exit(__doc__)
    jobs = []
    for f in files:
        c = json.loads(Path(f).read_text(encoding="utf-8"))
        out = ROOT / "output" / c["slug"] / "img"
        out.mkdir(parents=True, exist_ok=True)
        for i, s in enumerate(c["slides"], 1):
            dest = out / f"s{i}.png"
            if s.get("image"):  # image fournie à la main
                continue
            if dest.exists() and not force:
                continue
            jobs.append((s["image_prompt"], dest))
    print(f"{len(jobs)} image(s) à générer avec {MODEL}")
    with cf.ThreadPoolExecutor(4) as ex:
        for r in ex.map(lambda j: generate(*j), jobs):
            print(r)


if __name__ == "__main__":
    main()

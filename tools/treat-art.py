#!/usr/bin/env python3
"""Oxblood engraving plates for Ozark Ethics.

One treatment for every journal painting and the series photograph, baked into
the file so it looks the same in every browser:

  1. Crop to a shared 3:2 plate.
  2. Grayscale, then autocontrast with a 1% cutoff.
  3. Three-stop colorize: shadows #0a0606, midtones #6e1f1f, highlights #f1e6d0.
  4. Gaussian film grain, standard deviation 10 on the 0–255 scale.
  5. A soft radial vignette that darkens the edges by about 30%.

Future plates:

  python3 tools/treat-art.py INPUT OUTPUT [--focus 0.5,0.4] [--widths 1800,1000]

Regenerate this series (re-downloads the public-domain paintings):

  python3 tools/treat-art.py --batch

The podium photograph is read from assets/founder/ and written only under
assets/articles/. The founder original is left untouched.
"""

from __future__ import annotations

import argparse
import io
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "assets" / "articles"
ASPECT = 3 / 2
SHADOW = "#0a0606"
MID = "#6e1f1f"
HIGHLIGHT = "#f1e6d0"
GRAIN_SIGMA = 10.0
VIGNETTE = 0.30
UA = {"User-Agent": "OzarkEthicsJournal/1.0 (educational static site; plate treatment)"}

PLATES = [
    {
        "name": "declaration-trumbull",
        "url": "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f9/Declaration_of_Independence_%281819%29%2C_by_John_Trumbull.jpg/1920px-Declaration_of_Independence_%281819%29%2C_by_John_Trumbull.jpg",
        "focus": (0.50, 0.47),
    },
    {
        "name": "school-of-athens",
        "url": "https://upload.wikimedia.org/wikipedia/commons/thumb/4/49/%22The_School_of_Athens%22_by_Raffaello_Sanzio_da_Urbino.jpg/1920px-%22The_School_of_Athens%22_by_Raffaello_Sanzio_da_Urbino.jpg",
        "focus": (0.50, 0.46),
    },
    {
        "name": "hegel-schlesinger",
        "url": "https://upload.wikimedia.org/wikipedia/commons/c/cc/Jakob_Schlesinger_-_Hegel_1831.jpg",
        "focus": (0.48, 0.36),
    },
    {
        "name": "wilson-cootes",
        "url": "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5b/President_Woodrow_Wilson_%281913%29.jpg/1920px-President_Woodrow_Wilson_%281913%29.jpg",
        "focus": (0.50, 0.34),
    },
    {
        "name": "cole-destruction",
        "url": "https://upload.wikimedia.org/wikipedia/commons/thumb/6/64/Cole_Thomas_The_Course_of_Empire_Destruction_1836.jpg/1920px-Cole_Thomas_The_Course_of_Empire_Destruction_1836.jpg",
        "focus": (0.55, 0.50),
    },
    {
        "name": "caster-podium",
        "path": ROOT / "assets" / "founder" / "opening-podium-bw.jpg",
        "focus": (0.70, 0.52),
    },
]


def crop_aspect(im: Image.Image, aspect: float, focus: tuple[float, float]) -> Image.Image:
    """Crop to aspect (width/height), keeping the focus point in frame."""
    im = im.convert("RGB")
    w, h = im.size
    if w / h > aspect:
        new_w = int(round(h * aspect))
        new_h = h
    else:
        new_w = w
        new_h = int(round(w / aspect))
    new_w = min(new_w, w)
    new_h = min(new_h, h)
    cx = int(round(focus[0] * w))
    cy = int(round(focus[1] * h))
    left = max(0, min(w - new_w, cx - new_w // 2))
    top = max(0, min(h - new_h, cy - new_h // 2))
    return im.crop((left, top, left + new_w, top + new_h))


def oxblood(im: Image.Image, seed: int = 0) -> Image.Image:
    """Autocontrast grayscale, oxblood colorize, grain, vignette."""
    gray = ImageOps.grayscale(im)
    gray = ImageOps.autocontrast(gray, cutoff=1)
    plate = ImageOps.colorize(gray, SHADOW, HIGHLIGHT, MID)
    arr = np.asarray(plate).astype(np.float32)
    rng = np.random.default_rng(seed)
    grain = rng.normal(0.0, GRAIN_SIGMA, arr.shape).astype(np.float32)
    arr += grain
    h, w = arr.shape[:2]
    y, x = np.ogrid[:h, :w]
    cx = (w - 1) / 2.0
    cy = (h - 1) / 2.0
    radius = np.sqrt(((x - cx) / (w / 2.0)) ** 2 + ((y - cy) / (h / 2.0)) ** 2)
    radius = np.clip(radius, 0.0, 1.0)
    # Falloff begins inside the plate so the edge darkening stays soft.
    t = np.clip((radius - 0.42) / 0.58, 0.0, 1.0)
    t = t * t * (3.0 - 2.0 * t)
    factor = 1.0 - VIGNETTE * t
    arr *= factor[..., None]
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    return Image.fromarray(arr, "RGB")


def treat(src: Image.Image, focus: tuple[float, float], seed: int = 0) -> Image.Image:
    return oxblood(crop_aspect(src, ASPECT, focus), seed=seed)


def write_widths(plate: Image.Image, stem: Path, widths: list[int], quality: int) -> None:
    stem.parent.mkdir(parents=True, exist_ok=True)
    for width in widths:
        if plate.width == width:
            out = plate
        elif plate.width > width:
            height = int(round(plate.height * width / plate.width))
            out = plate.resize((width, height), Image.Resampling.LANCZOS)
        else:
            out = plate
        path = Path(f"{stem}-{out.width}.webp")
        out.save(path, "WEBP", quality=quality, method=6)
        print(f"{path.relative_to(ROOT)}  {out.size[0]}x{out.size[1]}  {path.stat().st_size // 1024} KB")


def load_path(path: Path) -> Image.Image:
    return Image.open(path)


def load_url(url: str) -> Image.Image:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as response:
        data = response.read()
    return Image.open(io.BytesIO(data))


def parse_focus(value: str) -> tuple[float, float]:
    x, y = value.split(",")
    return float(x), float(y)


def main() -> None:
    parser = argparse.ArgumentParser(description="Bake the Oxblood Engraving plate treatment.")
    parser.add_argument("input", nargs="?", help="Source image")
    parser.add_argument("output", nargs="?", help="Output path stem, without -WIDTHpx")
    parser.add_argument("--focus", default="0.5,0.4", help="Focus point as x,y from 0 to 1")
    parser.add_argument("--widths", default="1800,1000", help="Comma-separated output widths")
    parser.add_argument("--quality", type=int, default=76)
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--batch", action="store_true", help="Treat the Choice of a Generation plates")
    args = parser.parse_args()
    widths = [int(w) for w in args.widths.split(",") if w]

    if args.batch:
        for index, plate in enumerate(PLATES):
            if "path" in plate:
                image = load_path(Path(plate["path"]))
            else:
                print("fetch", plate["name"])
                image = load_url(plate["url"])
            treated = treat(image, plate["focus"], seed=args.seed + index)
            write_widths(treated, OUT_DIR / plate["name"], widths, args.quality)
        return

    if not args.input or not args.output:
        parser.error("give INPUT and OUTPUT, or pass --batch")
    image = load_path(Path(args.input))
    treated = treat(image, parse_focus(args.focus), seed=args.seed)
    write_widths(treated, Path(args.output), widths, args.quality)


if __name__ == "__main__":
    main()

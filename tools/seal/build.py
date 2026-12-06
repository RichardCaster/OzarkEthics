#!/usr/bin/env python3
"""Ozark Ethics seal: a screenprinted center inside a drawn frame.

  python3 tools/seal/build.py          # writes tools/seal/center.png and seal.html
  node tools/seal/render.js            # renders seal.html to large PNGs (needs playwright)
  python3 tools/seal/build.py --icons  # writes the site's seal and icons from those PNGs

center-source.png is the scene from the original seal and is the only input.
The center is printed in four flat inks; the frame, lettering and laurels are
vector, so the seal stays crisp at any size. To swap in new center artwork,
replace center-source.png (any square image) and rerun both steps.
"""

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps

HERE = Path(__file__).resolve().parent
FONT = (HERE / "../../assets/fonts/cormorant-garamond-normal-600-latin.woff2").resolve()

INKS = ["#15110c", "#5a4630", "#9a7a4f", "#f1e5ca"]
GOLD, GOLD_DK, BAND, CREAM = "#c9a46a", "#a8864f", "#2a231a", "#ece0c6"
C = 200


def hexc(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)


def build_center():
    src = Image.open(HERE / "center-source.png").convert("RGB")
    g = ImageOps.grayscale(src.resize((1000, 1000), Image.LANCZOS))
    g = g.filter(ImageFilter.GaussianBlur(1.6))
    g = g.filter(ImageFilter.UnsharpMask(radius=4, percent=70, threshold=2))
    g = ImageOps.autocontrast(g, cutoff=1)
    level = np.minimum(np.asarray(g).astype(np.float32) / 255.0 * 4, 3.999).astype(np.uint8)
    # Clean the ink edges: a median pass on each separation, like burning a screen.
    level = np.asarray(Image.fromarray(level * 85).filter(ImageFilter.MedianFilter(7))) // 85
    out = np.stack([hexc(c) for c in INKS])[level]
    rng = np.random.default_rng(7)
    out = np.clip(out + rng.normal(0, 5, out.shape[:2])[..., None], 0, 255)
    Image.fromarray(out.astype(np.uint8)).save(HERE / "center.png")


def leaf(x, y, dx, dy, L, W):
    ang = math.degrees(math.atan2(dy, dx))
    return (f'<g transform="translate({x:.2f} {y:.2f}) rotate({ang:.2f})">'
            f'<path d="M0 0 C{L*0.22:.2f} {-W*1.15:.2f} {L*0.7:.2f} {-W:.2f} {L:.2f} 0 '
            f'C{L*0.7:.2f} {W:.2f} {L*0.22:.2f} {W*1.15:.2f} 0 0Z" fill="{GOLD}"/>'
            f'<path d="M{L*0.1:.2f} 0 Q{L*0.5:.2f} {-W*0.12:.2f} {L*0.82:.2f} 0" fill="none" '
            f'stroke="{BAND}" stroke-width="0.8" stroke-linecap="round" opacity="0.7"/></g>')


def sprig(R=166, a0=144, a1=212, step=7.4):
    """One laurel sprig along the band's left arc, base at the bottom."""
    out = []
    pts = [(C + R * math.cos(math.radians(t)), C + R * math.sin(math.radians(t)))
           for t in np.arange(a0, a1 + 0.5, 0.5)]
    out.append('<path d="M' + " L".join(f"{x:.2f} {y:.2f}" for x, y in pts)
               + f'" fill="none" stroke="{GOLD}" stroke-width="1.8" stroke-linecap="round"/>')
    s, c = math.sin(math.radians(36)), math.cos(math.radians(36))
    t = a0 + 4
    while t < a1 - 4:
        th = math.radians(t)
        x, y = C + R * math.cos(th), C + R * math.sin(th)
        tx, ty = -math.sin(th), math.cos(th)
        nx, ny = math.cos(th), math.sin(th)
        k = (t - a0) / (a1 - a0)
        L, W = 21 - 8 * k, 7.6 - 2.8 * k
        for side in (1, -1):
            dx, dy = c * tx + side * s * nx, c * ty + side * s * ny
            out.append(leaf(x, y, dx, dy, L, W))
        t += step
    th = math.radians(a1)
    out.append(leaf(C + R * math.cos(th), C + R * math.sin(th), -math.sin(th), math.cos(th), 13, 4.6))
    th = math.radians(a0)
    out.append(f'<circle cx="{C + R * math.cos(th):.2f}" cy="{C + R * math.sin(th):.2f}" r="1.6" fill="{GOLD}"/>')
    return "\n".join(out)


def build_html():
    sp = sprig()
    html = f'''<!doctype html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family: CG; src: url("{FONT.as_uri()}"); font-weight: 600; }}
html, body {{ margin: 0; background: transparent; }}
svg {{ display: block; width: 400px; height: 400px; }}
text {{ font-family: CG; font-weight: 600; fill: {CREAM}; }}
</style></head><body>
<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">
<defs>
  <clipPath id="m"><circle cx="200" cy="200" r="139"/></clipPath>
  <path id="top" d="M43 200 A157 157 0 0 1 357 200"/>
  <path id="bot" d="M22 200 A178 178 0 0 0 378 200"/>
</defs>
<circle cx="200" cy="200" r="198" fill="{BAND}"/>
<circle cx="200" cy="200" r="192.5" fill="none" stroke="{GOLD}" stroke-width="2.2"/>
<circle cx="200" cy="200" r="188.5" fill="none" stroke="{GOLD_DK}" stroke-width="0.7"/>
<g id="center">
<image href="center.png" x="61" y="61" width="278" height="278" clip-path="url(#m)" preserveAspectRatio="xMidYMid slice"/>
<circle cx="200" cy="200" r="140.5" fill="none" stroke="{GOLD}" stroke-width="3"/>
</g>
<circle cx="200" cy="200" r="145.5" fill="none" stroke="{GOLD_DK}" stroke-width="0.7"/>
<g id="words">
<text font-size="31" letter-spacing="5.5" text-anchor="middle"><textPath href="#top" startOffset="50%">OZARK ETHICS</textPath></text>
<text font-size="18.5" letter-spacing="3.6" text-anchor="middle"><textPath href="#bot" startOffset="50%">VIRTUE · WISDOM · LIBERTY</textPath></text>
<g>{sp}</g>
<g transform="translate(400 0) scale(-1 1)">{sp}</g>
</g>
</svg></body></html>'''
    (HERE / "seal.html").write_text(html)


def build_icons():
    assets = HERE / "../../assets"
    full = Image.open(HERE / "render-full.png").convert("RGBA")
    mark = Image.open(HERE / "render-mark.png").convert("RGBA")
    seal = full.resize((768, 768), Image.LANCZOS)
    # The print grain defeats PNG compression; a 256-colour palette looks the same at a third the size.
    seal = seal.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
    seal.save(assets / "seal-bluff.png", optimize=True)
    full.resize((180, 180), Image.LANCZOS).save(assets / "apple-touch-icon.png", optimize=True)
    # At tab size the lettering is illegible, so the favicons are the center alone.
    mark.resize((32, 32), Image.LANCZOS).save(assets / "favicon-32.png", optimize=True)
    mark.resize((48, 48), Image.LANCZOS).save(assets / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])


if __name__ == "__main__":
    import sys
    if "--icons" in sys.argv:
        build_icons()
        print("wrote the seal and icons to assets/")
    else:
        build_center()
        build_html()
        print("wrote", HERE / "center.png", "and", HERE / "seal.html")

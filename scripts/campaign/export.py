"""
Campaign renders (PNG, from render.py) -> the WebP files the storefront imports, in the two widths of each `srcset` (src/features/home/campaign.ts).

    blender -b --factory-startup -P scripts/campaign/render.py -- --out /tmp/renders --scale 0.76 --samples 64
    python3 scripts/campaign/export.py /tmp/renders src/assets/campaign
"""
import pathlib
import sys

from PIL import Image

SCENES = {"hero": (640, 1140), "hero-wide": (640, 1140), "wholesale": (640, 1216), "offers": (480, 912)}
CATEGORIES = {name: (400, 730) for name in ("kitchen", "textiles", "beauty", "hardware", "furniture", "footwear", "general")}

source, target = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
target.mkdir(parents=True, exist_ok=True)
total = 0
for name, widths in {**SCENES, **CATEGORIES}.items():
    image = Image.open(source / f"{name}.png").convert("RGB")
    for width in widths:
        size = (width, round(image.height * width / image.width))
        out = target / f"{name}-{width}.webp"
        image.resize(size, Image.LANCZOS).save(out, "WEBP", quality=80, method=6)
        total += out.stat().st_size
        print(f"{out.name}  {size[0]}x{size[1]}  {out.stat().st_size // 1024} kB")
print(f"total {total // 1024} kB")

"""Joins the PNG frames of capture.mjs into docs/demo.gif (needs Pillow).

python tools/make_gif.py <frames folder> [frames per second]
"""
import sys
from pathlib import Path
from PIL import Image

frames = [Image.open(f).convert("RGB") for f in sorted(Path(sys.argv[1]).rglob("*.png"))]
fps = float(sys.argv[2]) if len(sys.argv) > 2 else 12.5
# One palette for all frames, taken from a contact sheet of eight of them
w, h = frames[0].size
KEY = ["#2cc66a", "#24a558", "#f2b705", "#c99a10", "#d7263d", "#6b2a33", "#7a611d", "#4a1a22", "#54420f"]  # small lamps that the palette would miss
sheet = Image.new("RGB", (w, h * 8 + 40 * len(KEY)))
for i, c in enumerate(KEY):
    sheet.paste(c, (0, h * 8 + 40 * i, w, h * 8 + 40 * i + 40))
for i in range(8):
    sheet.paste(frames[i * (len(frames) - 1) // 7], (0, h * i))
palette = sheet.quantize(200, method=Image.Quantize.MEDIANCUT)
out = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
target = Path(__file__).parent.parent / "docs" / "demo.gif"
out[0].save(target, save_all=True, append_images=out[1:], duration=round(1000 / fps / 10) * 10, loop=0, optimize=True)
print(f"{target.name}: {len(out)} frames, {target.stat().st_size / 1e6:.1f} MB")

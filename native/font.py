"""Bake Noto Sans metrics and a signed distance field from Whatever's starter font."""
import base64
import json
from pathlib import Path

import numpy as np
from PIL import ImageFont

root = Path(__file__).resolve().parent
em, sample, spread = 64, 4, 5
font = ImageFont.truetype(str(root / "../../Whatever/engine/resources/starter/fonts/default.ttf"), em * sample)
chars = "".join(map(chr, range(32, 127))) + "·°×−…"
width = 1024
atlas = np.zeros((1536, width), dtype=np.uint8)
glyphs = {}


def field(mask):
    # Separable squared Euclidean distance to the nearest opposite sample.
    # Work in supersampled pixels, then average the signed values at atlas resolution.
    inside = mask >= 128
    limit = spread * sample
    def distance(region):
        d = np.where(region, 0, limit * limit).astype(np.int32)
        for axis in (0, 1):
            d = d.T.copy() if axis else d
            src = d.copy()
            for step in range(1, limit + 1):
                np.minimum(d[step:], src[:-step] + step * step, out=d[step:])
                np.minimum(d[:-step], src[step:] + step * step, out=d[:-step])
        return np.sqrt(d.T) - 0.5
    sdf = distance(~inside) - distance(inside)
    sdf = sdf.reshape(mask.shape[0] // sample, sample, -1, sample).mean((1, 3))
    return np.clip(np.round(127.5 * (1 + sdf / limit)), 0, 255).astype(np.uint8)


x = y = line = 0
pad = spread + 1
for weight in (480, 680):
    font.set_variation_by_axes([weight, 100])
    for c in chars:
        mask, (left, top) = font.getmask2(c, mode="L", anchor="ls")
        w, h = mask.size
        cols, rows = (w + sample - 1) // sample + 2 * pad, (h + sample - 1) // sample + 2 * pad
        if x + cols > width:
            y += line
            x = line = 0
        data = np.zeros((rows * sample, cols * sample), dtype=np.uint8)
        border = pad * sample
        data[border:border+h,border:border+w] = np.asarray(mask, dtype=np.uint8).reshape(h,w)
        atlas[y:y+rows, x:x+cols] = field(data)
        glyphs[str(weight) + c] = [x, y, cols, rows, left/sample-pad, top/sample-pad, font.getlength(c)/sample]
        x += cols
        line = max(line, rows)
height = y + line
print(width, height)
(root / "../mods/core/scripts/ui/font.json").write_text(json.dumps(dict(glyphs=glyphs,
    width=width, height=height, em=em, spread=spread,
    pixels=base64.b64encode(atlas[:height].tobytes()).decode("ascii")), separators=(",", ":")))

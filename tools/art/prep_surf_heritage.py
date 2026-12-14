#!/usr/bin/env python3
"""Extract independent SURF sprites from ST-ART-002 without changing the source.

Run after prep_stview.py, then run node tools/art/pack.mjs stview.
The right-hand building and pavilion share a transform so the original overlap
still hides the part of the wall that was never visible in the source.
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'art/stview/game'
SOURCE = ROOT / 'art/ST-ART-002/01-surface-gagarinskaya.png'
GROUND = 576
SCALE = 0.84  # 76 source pixels between the near window rows → 64 game pixels.

# Coordinates are in the original 2172 × 724 image. Both right-hand masks share
# a narrow overlap along the collapsed roof and the side of the pavilion.
HOUSE = [
    (1362, 242), (1381, 202), (1413, 155), (1444, 115),
    (1463, 107), (1465, 85), (1516, 79), (1519, 107),
    (1561, 109), (1562, 86), (1575, 85), (1578, 109), (1653, 112),
    (1642, 125), (1639, 271), (1601, 299), (1558, 337),
    (1516, 363), (1493, 389), (1490, 568), (1451, 571),
    (1449, 547), (1423, 529), (1398, 514), (1373, 498),
]
PAVILION = [
    (1488, 389), (1514, 363), (1560, 333), (1612, 285),
    (1644, 263), (1684, 252), (1722, 236), (1761, 248),
    (1766, 261), (1737, 273), (1786, 290), (1815, 302),
    (1814, 280), (1822, 273), (1830, 291), (1841, 278),
    (1846, 305), (1879, 306), (1930, 292), (1986, 276),
    (2004, 281), (2009, 301), (2039, 318), (2083, 338),
    (2114, 356), (2141, 373), (2172, 390), (2172, 580),
    (1489, 580),
]


def cut(source, box, outline, size):
    mask = Image.new('L', source.size)
    ImageDraw.Draw(mask).polygon(outline, fill=255)
    art = source.convert('RGBA')
    art.putalpha(mask)
    return art.crop(box).resize(size, Image.Resampling.LANCZOS)


def pack_image(name, image, meta):
    path = OUT / (name + '.png')
    image = image.quantize(colors=256, method=Image.Quantize.FASTOCTREE)
    image.save(path, optimize=True)
    meta['images'][name] = {
        'w': image.width, 'h': image.height, 'pink': 0, 'bytes': path.stat().st_size,
    }


def grey_zone(image, name):
    """Keep the original illustration and match its palette to the western façade."""
    for y in range(image.height):
        for x in range(image.width):
            r, g, b, alpha = image.getpixel((x, y))
            if not alpha:
                continue
            value = r * 0.24 + g * 0.63 + b * 0.13
            light = 8 + value * 0.83
            # Retain the pigment of the mural and the unlit subway emblem.
            accent = (name == 'gagarinHouse' and 96 < x < 234 and 73 < y < 221
                      or name == 'ruinedPavilion' and 240 < x < 350 and 75 < y < 167)
            pigment = 0.52 if accent else 0.23
            if name == 'yardPassage' and r - b > 37:
                light = min(light, 69)
                pigment = 0.10
            if name == 'ruinedPavilion':
                alpha = round(alpha * min(1, (image.width - x - 1) / 67))
            if name == 'yardPassage':
                alpha = round(alpha * min(1, y / 40))
            image.putpixel((x, y), (
                round(light + (r - value) * pigment - 2),
                round(light + (g - value) * pigment),
                round(light + (b - value) * pigment + 4), alpha,
            ))
    return image


def main():
    source = Image.open(SOURCE).convert('RGB')
    if source.size != (2172, 724):
        raise ValueError(f'Unexpected dimensions for ST-ART-002: {source.size}')
    meta_path = OUT / 'meta.json'
    meta = json.loads(meta_path.read_text(encoding='utf-8'))

    house = source.copy()
    # The sign covered one strip of the side wall. Restore that strip from the
    # exposed wall immediately above it, without replacing the mural or the alley.
    for x in range(1361, 1449):
        shift = round(47 + (x - 1361) * 0.31)
        end = 427 - round((1449 - x) * 0.06)
        wall = source.crop((x, 369 - shift, x + 1, end - shift))
        house.paste(wall, (x, 369))

    for name, art, box, outline in (
        ('gagarinHouse', house, (1350, 75, 1660, 580), HOUSE),
        ('ruinedPavilion', source, (1484, 230, 2172, 580), PAVILION),
    ):
        left, top, right, bottom = box
        # Round the absolute coordinates first to register the shared edges.
        size = (round((right - 1350) * SCALE) - round((left - 1350) * SCALE),
                round((bottom - GROUND) * SCALE) - round((top - GROUND) * SCALE))
        pack_image(name, grey_zone(cut(art, box, outline, size), name), meta)

    # The opening at street level is the original wet passage below the sign.
    alley_box = (1321, 425, 1458, 579)
    alley = [(1354, 425), (1427, 425), (1458, 475), (1458, 579),
             (1321, 579), (1321, 499), (1334, 456)]
    passage = cut(source, alley_box, alley, (123, 123))
    pack_image('yardPassage', grey_zone(passage, 'yardPassage'), meta)

    meta['totalBytes'] = sum(image['bytes'] for image in meta['images'].values())
    meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()

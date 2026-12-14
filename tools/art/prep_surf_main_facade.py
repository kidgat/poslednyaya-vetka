#!/usr/bin/env python3
"""Export the approved SURF facade at the existing in-game height."""
from pathlib import Path

from PIL import Image, ImageChops


ROOT = Path(__file__).resolve().parents[2] / 'art/stview'
SOURCE = ROOT / 'source/surf-main-facade-approved.png'
DESTINATION = ROOT / 'game/surfMainFacade.webp'
HEIGHT = 379


def main():
    with Image.open(SOURCE) as original:
        if original.mode != 'RGBA' or original.size != (1918, 820):
            raise ValueError(f'Unexpected SURF facade source: {original.mode}, {original.size}')
        width = round(original.width * HEIGHT / original.height)
        game = original.resize((width, HEIGHT), Image.Resampling.LANCZOS)
    game.save(DESTINATION, lossless=True, quality=100, method=6, exact=True)
    with Image.open(DESTINATION) as exported:
        if any(channel.getbbox() for channel in ImageChops.difference(game, exported.convert('RGBA')).split()):
            raise ValueError('SURF facade export was not lossless')


if __name__ == '__main__':
    main()

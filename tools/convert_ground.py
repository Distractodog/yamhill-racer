"""Convert an existing WebP tiles directory to AVIF without removing the originals.

python tools/convert_ground.py game/assets/tiles --report ground.json
Use the same Pillow/libavif/libaom versions for byte-identical output.
"""
import argparse
from collections import Counter
import json
from pathlib import Path

import numpy as np
from PIL import Image
from imagecodec_v3 import encode_checked


def edges(image):
    a = np.asarray(image)
    return [line.astype(np.int16) for line in (a[:, 0], a[0], a[:, -1], a[-1])]


def convert(root, report):
    tiles, borders, seams = {}, {}, []
    for path in sorted(root.glob('*/ground.webp')):
        key = path.parent.name
        with Image.open(path) as image:
            if image.size != (2048, 2048):
                raise ValueError(f'{key}: wrong ground size')
            source = image.convert('RGB')
        data, quality, score, result = encode_checked(source)
        borders[tuple(map(int, key.split('_')))] = (edges(source), edges(result))
        path.with_suffix('.avif').write_bytes(data)
        tiles[key] = dict(before=path.stat().st_size, after=len(data), quality=quality, psnr=score)
        if len(tiles) % 25 == 0:
            print(len(tiles), key, flush=True)
    if not tiles:
        raise ValueError('No WebP tiles found')
    for (x, z), pair in borders.items():
        for axis, other in enumerate(((x+1, z), (x, z+1))):
            if other not in borders:
                continue
            before, after = [float(np.abs(a[axis+2] - b[axis]).mean())
                             for a, b in zip(pair, borders[other])]
            seams.append(dict(tile=[x, z], neighbour=other, before=before, after=after,
                              increase=after-before))
    report.write_text(json.dumps(dict(tiles=tiles, seams=seams), indent=2))
    print('bytes', *(sum(t[k] for t in tiles.values()) for k in ('before', 'after')),
          'qualities', Counter(t['quality'] for t in tiles.values()),
          'min dB', min(t['psnr'] for t in tiles.values()))
    if seams:
        worst = max(seams, key=lambda s: s['increase'])
        print(len(seams), 'edges, worst mean RGB jump increase', worst)
        if worst['increase'] > 2:
            raise ValueError('Border jump grew by more than two RGB levels')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('tiles', type=Path)
    parser.add_argument('--report', required=True, type=Path)
    args = parser.parse_args()
    convert(args.tiles, args.report)

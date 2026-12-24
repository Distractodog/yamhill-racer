"""Bake the distant landscape from the packed game tiles (no raw data needed)."""
import gzip
import json
import os
from pathlib import Path
import struct

import numpy as np
from PIL import Image, ImageDraw
from jsoncodec_v3 import unpack_matrix
from heightcodec_v3 import decode
from treecodec_v3 import decode_trees

ASSETS = Path(os.environ.get('YR_ASSETS', Path(__file__).resolve().parents[1] / 'game/assets'))


def bake():
    world = json.loads((ASSETS / 'world.json').read_text())
    x0, z0, x1, z1 = map(int, world['extent'])
    assert world['tile'] == 2000 and world['hstep'] == 4 and world['hm'] == 8
    # UVs use the manifest extent. Keep an integral number of texels per tile on 4K GPUs.
    pixels = min(128, 4096 // (max(x1 - x0, z1 - z0) // world['tile']))
    image = Image.new('RGB', ((x1-x0)//2000*pixels, (z1-z0)//2000*pixels), '#637343')
    data = bytearray(struct.pack('<4sI', b'FAR1', len(world['tiles'])))
    # 32 m samples plus the exact end of each tile (last interval 16 m).
    grid = np.minimum(np.arange(64)*8, 500) + 8
    for tx, tz in world['tiles']:
        folder = ASSETS / 'tiles' / f'{tx}_{tz}'

        def read(name):
            return gzip.decompress((folder / (name + '.bin.gz')).read_bytes())

        h = np.frombuffer(decode(read('height')), '<f4').reshape(517, 517)
        q = np.rint(h[np.ix_(grid, grid)] * 4).astype('<i2')
        q[:, 1:] -= q[:, :-1]
        data.extend(struct.pack('<hh', tx, tz))
        data.extend(q.tobytes())

        left, top = tx*2000-1000, tz*2000-1000
        size = (pixels, pixels)
        with Image.open(folder / 'ground.avif') as source:
            tile = source.convert('RGB').resize(size, Image.Resampling.BOX)
        trees = np.frombuffer(decode_trees(read('trees')), '<f4').reshape(-1, 4)
        ij = ((trees[:, :2] - [left, top]) * (pixels/2000)).astype(int).clip(0, pixels-1)
        counts = np.bincount(ij[:, 1]*pixels + ij[:, 0], minlength=pixels**2)
        forest = Image.fromarray(np.minimum(counts*18, 92).astype('uint8').reshape(size))
        tile.paste('#23482e', mask=forest)
        water = np.frombuffer(read('ponds'), '<u2').reshape(517, 517)[8:508, 8:508]
        mask = Image.fromarray((water > 0).astype('uint8')*255).resize(size, Image.Resampling.BOX)
        tile.paste('#407e9a', mask=mask.point(lambda a: min(255, a*2)))
        # The near renderer draws streets and roofs separately from ground.avif.
        # Supersample these so they remain legible from above the streaming radius.
        detail = Image.new('RGBA', (512, 512))
        draw = ImageDraw.Draw(detail)

        def points(obj):
            return [((x-left)*.256, (z-top)*.256)
                    for x, z in unpack_matrix(obj['pts'], [100, 100])]

        packed = json.loads(gzip.decompress((folder / 'tile.json.gz').read_bytes()))
        for building in packed['tile']['buildings']:
            draw.polygon(points(building), fill='#92918b')
        for road in packed['roads']:
            if road['kind'] == 'asphalt':
                draw.line(points(road), fill='#48484b', width=max(2, round(road['w']*.256)))
        detail = detail.resize(size, Image.Resampling.BOX)
        tile.paste(detail, mask=detail)
        image.paste(tile, ((left-x0)//2000*pixels, (top-z0)//2000*pixels))
    (ASSETS / 'far.bin.gz').write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    image.save(ASSETS / 'far.webp', quality=84, method=6)


if __name__ == '__main__':
    bake()

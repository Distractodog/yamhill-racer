"""Feather only new pictures. Inputs are immutable PNGs or shipped AVIFs."""
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d

from expand_tiles import BASE, OLD, key, region, space
import tilefmt


def sides(t):
    x, z = t
    # axis of the inward slice and the step from the border
    yield (x-1, z), 1, 1
    yield (x+1, z), 1, -1
    yield (x, z-1), 0, 1
    yield (x, z+1), 0, -1


def source(work, t):
    return (BASE if t in OLD else work/key(region(t)))/'tiles'/key(t)


@lru_cache(maxsize=16)
def edges(folder):
    a = np.asarray(tilefmt.read_ground(folder))
    return {(axis, step): a.swapaxes(0, axis)[::step][0].astype(float)
            for axis in (0, 1) for step in (-1, 1)}


def pictures(work, assets, tiles):
    # All four corrections come from original edges, including at corners.
    # Fix broad changes over 64 pixels and fine detail only at the very edge.
    weight = np.linspace(1, 0, 64)[:, None, None]

    def picture(t):
        out = assets/'tiles'/key(t)
        out.mkdir(parents=True, exist_ok=True)
        space(out)
        a = np.array(tilefmt.read_ground(source(work, t)))
        for n, axis, step in sorted(sides(t), key=lambda s: s[0] in OLD):
            if n not in tiles and n not in OLD:
                continue
            strip = a.swapaxes(0, axis)[::step][:64]
            other = edges(source(work, n))[axis, -step]
            delta = (other - strip[0]) * (1 if n in OLD else .5)
            broad = gaussian_filter1d(delta, 8, axis=0, mode='nearest')
            shift = weight*broad + weight**24*(delta-broad)
            strip[:] = np.clip(np.rint(strip + shift), 0, 255)
        tilefmt.write_ground(out, Image.fromarray(a))

    # Every picture depends on its immutable inputs only, so the order does not matter.
    with ThreadPoolExecutor(3) as pool:
        for _ in pool.map(picture, sorted(tiles)):
            pass

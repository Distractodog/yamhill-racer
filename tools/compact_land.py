"""Incremental terrain bake for an existing packed world with unchanged inputs."""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter
import tilefmt
from heightcodec_v3 import encode_land
from treecodec_v3 import encode_grid


def rounded_land(dem, scale=16):
    # Round before filtering, then keep the filtered raw field on the same
    # lattice. Do not apply either operation to engineered surfaces.
    return np.rint(gaussian_filter(np.rint(dem * scale), .7)) / scale


def combine(land, engineered, path_weight, pond_ids):
    # Keep the original profile inputs, path smoothing footprint, pond rims
    # and river banks. Both grids are global so tile margins agree as well.
    shore = maximum_filter(pond_ids != 0, size=9)
    np.copyto(land, engineered, where=shore | (path_weight > 0))
    return land


def write_tiles(out, tiles, grid, natural, west, north, tile, step, side, margin, log):
    padded = np.pad(grid, margin, mode='edge')
    reference = np.pad(natural, margin, mode='edge')
    n = side + 2 * margin
    for tx, tz in tiles:
        folder = Path(out) / f'{tx}_{tz}'
        x, z = [round(((t - .5) * tile - origin) / step)
                for t, origin in ((tx, west), (tz, north))]
        h = padded[z:z+n, x:x+n]
        original = np.frombuffer(tilefmt.read_bytes(str(folder), 'height.bin'), '<f4').reshape(n, n)
        # The packed map is authoritative wherever an earlier bake moved
        # terrain. Preserve those grades even if today's builder would
        # calculate a slightly different shoulder, bank or trail cut.
        raw = reference[z:z+n, x:x+n]
        h = np.where((original == raw) & (h == np.rint(h*16)/16), h, original)
        error = np.abs(original - h)
        if not np.max(error) < .063:
            raise ValueError(f'Unexpected terrain difference in {folder.name}: {error.max()}')
        trees = tilefmt.read_bytes(str(folder), 'trees.bin')
        for name, data in [('height.bin', encode_land(h)), ('trees.bin', encode_grid(trees, tx, tz))]:
            (folder / (name + '.gz')).write_bytes(tilefmt.gz(data))
        log(f'{folder.name} mean/max m {error.mean():.6f} {error.max():.6f}')

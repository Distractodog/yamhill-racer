"""Incremental terrain bake for an existing packed world with unchanged inputs.

Start with a fresh copy of the unrounded packed assets in a staging directory.
Set YR_ASSETS to that copy and YR_COMPACT=1 when running build_tiles.py.
The compact path reuses geometry, rasters, tree membership and ground images.
A change to their inputs needs an ordinary build first. Refresh derived maps,
routes and signs after the compact pass. For challenge_routes.py, set
YR_UNROUNDED_ASSETS to the original assets to protect aircraft clearance.
Check the result with
node tools/compact_land_test.mjs <original-assets> <staged-assets>.
"""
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


def preserve_campus(h, original, tx, tz, tile, step, margin, campus_size):
    # The hand-authored trails, athletics grading and campus structures use
    # the original satellite footprint. Keep that continuous land surface.
    axis = (np.arange(len(h)) - margin)*step - tile/2
    inside = lambda t: np.abs(t*tile + axis) <= campus_size/2
    np.copyto(h, original, where=inside(tz)[:, None] & inside(tx))


def write_tiles(out, tiles, grid, natural, west, north, tile, step, side, margin, campus_size, log):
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
        preserve_campus(h, original, tx, tz, tile, step, margin, campus_size)
        error = np.abs(original - h)
        if not np.max(error) < .063:
            raise ValueError(f'Unexpected terrain difference in {folder.name}: {error.max()}')
        trees = tilefmt.read_bytes(str(folder), 'trees.bin')
        for name, data in [('height.bin', encode_land(h)), ('trees.bin', encode_grid(trees, tx, tz))]:
            (folder / (name + '.gz')).write_bytes(tilefmt.gz(data))
        log(f'{folder.name} mean/max m {error.mean():.6f} {error.max():.6f}')


def align_margins(out, tiles, side, margin):
    """Share the core owner's values through both margins, including corners.

    Some older packed worlds disagree by millimetres at tile boundaries.
    Use the east/south owner on an exact edge, matching world tile lookup.
    """
    width = 2*margin + 1
    for axis in (1, 0):
        edges = {}
        for tx, tz in sorted(tiles, key=lambda t: (t[1], t[0])):
            key = (tx, tz)
            prev = (tx-1, tz) if axis else (tx, tz-1)
            folder = Path(out) / f'{tx}_{tz}'
            h = np.frombuffer(tilefmt.read_bytes(str(folder), 'height.bin'), '<f4').reshape(
                side + 2*margin, -1).copy()
            view = h if axis else h.T
            if prev in edges:
                neighbour, edge = edges.pop(prev)
                if not np.array_equal(edge, view[:, :width]):
                    view[:, :margin] = edge[:, :margin]
                    old = np.frombuffer(tilefmt.read_bytes(str(neighbour), 'height.bin'), '<f4').reshape(h.shape).copy()
                    (old if axis else old.T)[:, -width:] = view[:, :width]
                    for path, data in [(neighbour, old), (folder, h)]:
                        (path / 'height.bin.gz').write_bytes(tilefmt.gz(encode_land(data)))
            edges[key] = folder, view[:, -width:].copy()

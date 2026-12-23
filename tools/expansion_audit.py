"""Check actual decoded expansion borders, grouped by ownership."""
from collections import defaultdict
import json
import os
from pathlib import Path
import numpy as np

from expand_tiles import OLD, key, region
from expansion_join import grid, M
from expansion_pictures import sides
import tilefmt


def audit(assets):
    tiles = set(map(tuple, json.loads((assets/'world.json').read_bytes())['tiles']))
    groups = defaultdict(list)
    arrays = {}
    flowing = 0
    for t in sorted(tiles):
        if t in OLD and all(n in OLD or n not in tiles for n, _, _ in sides(t)):
            continue
        folder = assets/'tiles'/key(t)
        data = tilefmt.read_json(folder)
        h = grid(folder, 'height', '<f4').astype(float)
        dz, dx = np.gradient(h, 4)
        norm = np.dstack([-dx, np.ones_like(h), -dz])
        norm /= np.linalg.norm(norm, axis=2, keepdims=True)
        ids = grid(folder, 'ponds', '<u2')
        levels = {**data['ponds'], **data.get('rivers', {})}
        assert set(map(int, levels)) == set(np.unique(ids))-{0}
        water = np.array([levels.get(str(i), -9999) for i in range(int(ids.max())+1)])[ids]
        image = np.asarray(tilefmt.read_ground(folder))
        for n, axis, step in sides(t):
            if n not in tiles or t in OLD and n in OLD:
                continue
            current = tuple(a.swapaxes(0,axis)[::step][M,M:-M].copy() for a in (h, norm, water))
            rgb = image.swapaxes(0, axis)[::step][0].astype(float)
            inward = water.swapaxes(0, axis)[::step][M+1, M:-M].copy()
            if (n,t) not in arrays:
                arrays[t,n] = *current, rgb, inward
                continue
            a, b, c, d, previous = arrays.pop((n,t))
            kind = 'shipped' if t in OLD or n in OLD else 'region' if region(t)!=region(n) else 'internal'
            if kind != 'internal':
                # Adjacent pools may step down, but a cut must never create
                # a new local rise or depression in a continuous wet reach.
                wet = (c > a) & (previous != -9999) & (inward != -9999)
                flowing += int(wet.sum())
                assert np.all(((previous-c)*(inward-c))[wet] <= 0), (n, t)
            diff = np.abs(d-rgb)
            groups[kind].append([np.max(abs(a-current[0])), np.max(np.linalg.norm(b-current[1],axis=1)),
                                 np.max(abs(c-current[2])), np.sum(c!=-9999), diff.mean(), diff.max()])
    assert not arrays
    print(flowing, "wet posts checked for local flow reversals at cuts")
    for name, records in groups.items():
        h, normal, w, wet, rgb, peak = np.array(records).T
        print(name, len(records), 'sides, max height m / normal vector / water m', h.max(), normal.max(), w.max(),
              'water posts', int(wet.sum()), 'RGB mean / worst mean / peak', rgb.mean(), rgb.max(), peak.max())
        assert h.max() < .05 and w.max() == 0 and normal.max() < 1e-4


if __name__ == '__main__':
    audit(Path(os.environ['YR_ASSETS']))

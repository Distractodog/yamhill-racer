"""Stage the five-tile expansion. Run through the heavy gate with YR_RAW (new
vectors and rasters), YR_ASSETS (fresh staging directory outside the checkout),
--old-raw DIR [--fallback DIR] [--west]. Rerun with the same inputs to resume.
Regions own disjoint cores. Their one-tile halos are inputs only. A separate
join reads immutable region results, never previously joined tiles.
"""
import argparse
from collections import defaultdict
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

from check_expansion import BANDS, expansion, tile_folder

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'game/assets'
WORLD = json.loads((BASE / 'world.json').read_bytes())
OLD, NEW = expansion(WORLD)
RADIUS = WORLD['rim']['r'] + BANDS * WORLD['tile']  # consumed by the game via world.json -> rim
assert len(OLD | NEW) == 1048, 'expected the pre-expansion source manifest'


def space(folder):
    if shutil.disk_usage(folder).free < 25 * 1024**3:
        raise OSError('Less than 25 GiB free')


def key(t):
    return f'{t[0]}_{t[1]}'


def region(t):
    x, z = t
    return ((x+12)//5, (z+17)//5)


def windows(tiles):
    groups = defaultdict(list)
    for t in sorted(tiles):
        groups[region(t)].append(t)
    for r, core in groups.items():
        halo = {(x+i, z+j) for x, z in core for i in (-1, 0, 1) for j in (-1, 0, 1)}
        yield r, core, sorted(halo & (OLD | NEW))


def vectors(raw, inputs):
    from fetch_tiles import world_to_lonlat
    boxes = {}
    for folder, tiles in inputs.items():
        x, z = zip(*tiles)
        w, n = world_to_lonlat(min(x)*2000-2000, min(z)*2000-2000)
        e, s = world_to_lonlat(max(x)*2000+2000, max(z)*2000+2000)
        boxes[folder] = w, s, e, n
    for name in ('osm_region.json', 'osm_landuse.json', 'footprints.geojson'):
        space(next(iter(inputs)))
        data = json.loads((raw / name).read_bytes())
        field = 'features' if name.endswith('geojson') else 'elements'
        rows = {folder: [] for folder in inputs}
        for obj in data.pop(field):
            if field == 'elements':
                b = obj['bounds']
                x0, y0, x1, y1 = (b[k] for k in ('minlon', 'minlat', 'maxlon', 'maxlat'))
            else:
                g = obj['geometry']
                polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
                x, y = zip(*(q for poly in polys for q in poly[0]))
                x0, y0, x1, y1 = min(x), min(y), max(x), max(y)
            for folder, (w, s, e, n) in boxes.items():
                if x1 >= w and x0 <= e and y1 >= s and y0 <= n:
                    rows[folder].append(obj)
        for folder, selected in rows.items():
            (folder/name).write_text(json.dumps({**data, field: selected}))
        del rows, data


def prepare(args, work, groups):
    raw = Path(os.environ['YR_RAW']).resolve()
    inputs = {}
    for r, core, halo in groups:
        folder = work / key(r) / 'raw'
        if (folder/'ready').exists():
            continue
        (folder/'tiles').mkdir(parents=True, exist_ok=True)
        for name in ('naip_info.json', 'dem.tif', 'chm.npy', 'naip.jpg'):
            if not (folder/name).exists():
                (folder/name).symlink_to(raw/name)
        for t in halo:
            sources = [args.old_raw.resolve()/'tiles'] if t in OLD else [raw/'tiles']
            if t in NEW and args.fallback:
                sources.append(args.fallback.resolve())
            source = tile_folder(key(t), sources)
            link = folder/'tiles'/key(t)
            if not link.exists():
                link.symlink_to(source)
        inputs[folder] = halo
    if inputs:
        vectors(raw, inputs)
        for folder in inputs:
            (folder/'ready').touch()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--old-raw', required=True, type=Path)
    parser.add_argument('--fallback', type=Path)
    parser.add_argument('--west', action='store_true')
    parser.add_argument('--reverse', action='store_true')
    parser.add_argument('--phase', choices=['prepare', 'bake', 'join', 'all'], default='all')
    args = parser.parse_args()
    assets = Path(os.environ['YR_ASSETS']).resolve()
    work = assets.parent / (assets.name + '.regions')
    protected = [ROOT, args.old_raw.resolve(), Path(os.environ['YR_RAW']).resolve()]
    if args.fallback:
        protected.append(args.fallback.resolve())
    if any(path.resolve().is_relative_to(root) for root in protected for path in (assets, work)):
        raise ValueError('Use a separate staging folder outside the checkout and raw sources')
    if (assets/'tiles').is_symlink():
        raise ValueError('The staging tiles directory must not point to a different map')
    work.mkdir(parents=True, exist_ok=True)
    tiles = {t for t in NEW if t[0] <= -8} if args.west else NEW
    groups = list(windows(tiles))
    space(work)
    if args.phase in ('all', 'prepare'):
        prepare(args, work, groups)
    if args.phase in ('all', 'bake'):
        for r, core, halo in (reversed(groups) if args.reverse else groups):
            folder = work/key(r)
            if (folder/'done').exists():
                continue
            space(folder)
            env = dict(os.environ, YR_RAW=str(folder/'raw'), YR_ASSETS=str(folder),
                       YR_TILES=','.join(map(key, halo)), YR_CORE=','.join(map(key, core)),
                       YR_PACK='1', YR_COMPACT='0', PYTHONHASHSEED='0')
            print('Baking', key(r), len(core), 'tiles', flush=True)
            with (folder/'build.log').open('w') as log:
                subprocess.run(['/usr/bin/time', '-l', sys.executable, str(ROOT/'tools/build_tiles.py')],
                               env=env, stdout=log, stderr=subprocess.STDOUT, check=True)
            (folder/'done').touch()
    if args.phase in ('all', 'join'):
        from expansion_join import join
        join(work, assets, tiles)


if __name__ == '__main__':
    main()

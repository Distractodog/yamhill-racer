"""Stage a larger map. Run through the heavy gate with YR_RAW (new vectors and
rasters), YR_ASSETS (fresh staging directory outside the checkout), --old-raw DIR
[DIR ...] [--fallback DIR] [--west] [--jobs N]. Rerun with the same inputs to resume.
YR_BASE and YR_PLAN (check_expansion.py) choose the finished map and what is added.
prepare and bake need only world.json of the finished map, so they also run on
another computer (Windows too, with PYTHONUTF8=1). join needs its tiles and the
finished regions: YR_ASSETS.regions/*/{done,tiles}.
Regions own disjoint cores. Their one-tile halos are inputs only. A separate
join reads immutable region results, never previously joined tiles.
"""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

from check_expansion import BASE, PLAN, expansion, radius, tile_folder

ROOT = Path(__file__).resolve().parents[1]
WORLD = json.loads((BASE / 'world.json').read_bytes())
OLD, NEW = expansion(WORLD)
RADIUS = radius(WORLD)  # consumed by the game via world.json -> rim
assert PLAN or len(OLD | NEW) == 1048, 'expected the pre-expansion source manifest'


def space(folder):
    if shutil.disk_usage(folder).free < 25 * 1024**3:
        raise OSError('Less than 25 GiB free')


def key(t):
    return f'{t[0]}_{t[1]}'


def link(path, source):
    """Windows allows symbolic links to administrators only. Hard links do the same for files on one drive."""
    try:
        path.symlink_to(source)
    except OSError:
        if os.name != 'nt':
            raise
        if source.is_dir():
            path.mkdir()
            for f in source.iterdir():
                os.link(f, path/f.name)
        else:
            os.link(source, path)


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
                link(folder/name, (raw/name).resolve())
        for t in halo:
            roots = args.old_raw if t in OLD else [raw/'tiles'] + ([args.fallback] if args.fallback else [])
            # A halo square only gives its ground heights.
            names = ('dem.npy', 'naip.jpg', 'chm.npy') if t in core else ('dem.npy',)
            source = tile_folder(key(t), [r.resolve() for r in roots], names)
            if not (folder/'tiles'/key(t)).exists():
                link(folder/'tiles'/key(t), source)
        inputs[folder] = halo
    if inputs:
        vectors(raw, inputs)
        for folder in inputs:
            (folder/'ready').touch()


def bake(folder, core, halo):
    if (folder/'done').exists():
        return
    space(folder)
    env = dict(os.environ, YR_RAW=str(folder/'raw'), YR_ASSETS=str(folder),
               YR_TILES=','.join(map(key, halo)), YR_CORE=','.join(map(key, core)),
               YR_PACK='1', YR_COMPACT='0', PYTHONHASHSEED='0')
    print('Baking', folder.name, len(core), 'tiles', flush=True)
    start = time.time()
    with (folder/'build.log').open('w') as log:
        timer = ['/usr/bin/time', '-l'] if sys.platform == 'darwin' else []
        proc = subprocess.Popen([*timer, sys.executable, str(ROOT/'tools/build_tiles.py')], env=env, stdout=log, stderr=subprocess.STDOUT)
        if proc.wait():
            raise RuntimeError(f'{folder.name} failed, see {folder/"build.log"}')
        if os.name == 'nt':
            print(f'{windows_peak(proc)}  maximum resident set size', file=log)
    print('Baked', folder.name, f'{time.time()-start:.0f} s', flush=True)
    (folder/'done').touch()


def windows_peak(proc):
    import ctypes
    from ctypes import wintypes
    class Counters(ctypes.Structure):
        _fields_ = [('cb', wintypes.DWORD), ('faults', wintypes.DWORD)] + [(n, ctypes.c_size_t) for n in (
            'peak', 'now', 'a', 'b', 'c', 'd', 'page', 'peakpage')]
    c = Counters(cb=ctypes.sizeof(Counters))
    query = ctypes.WinDLL('kernel32').K32GetProcessMemoryInfo
    query.argtypes = wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD
    return c.peak if query(int(proc._handle), ctypes.byref(c), c.cb) else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--old-raw', type=Path, nargs='+', default=[], help='raw folders of the finished map (not for join)')
    parser.add_argument('--fallback', type=Path)
    parser.add_argument('--west', action='store_true')
    parser.add_argument('--reverse', action='store_true')
    parser.add_argument('--jobs', type=int, default=1, help='regions baked at once, about 4 GB of memory each')
    parser.add_argument('--only', help='these regions, e.g. 5_1,-1_-1 (prepare and bake)')
    parser.add_argument('--phase', choices=['prepare', 'bake', 'join', 'all'], default='all')
    args = parser.parse_args()
    assets = Path(os.environ['YR_ASSETS']).resolve()
    work = assets.parent / (assets.name + '.regions')
    protected = [ROOT, BASE.resolve(), *(r.resolve() for r in args.old_raw)]
    if args.phase != 'join':
        protected.append(Path(os.environ['YR_RAW']).resolve())
    if args.fallback:
        protected.append(args.fallback.resolve())
    if any(path.resolve().is_relative_to(root) for root in protected for path in (assets, work)):
        raise ValueError('Use a separate staging folder outside the checkout and raw sources')
    if (assets/'tiles').is_symlink():
        raise ValueError('The staging tiles directory must not point to a different map')
    work.mkdir(parents=True, exist_ok=True)
    tiles = {t for t in NEW if t[0] <= -8} if args.west else NEW
    groups = list(windows(tiles))
    if args.only:
        groups = [g for g in groups if key(g[0]) in args.only.split(',')]
    space(work)
    if args.phase in ('all', 'prepare'):
        prepare(args, work, groups)
    if args.phase in ('all', 'bake'):
        with ThreadPoolExecutor(args.jobs) as pool:
            runs = [pool.submit(bake, work/key(r), core, halo)
                    for r, core, halo in (reversed(groups) if args.reverse else groups)]
            failed = [str(e) for e in (run.exception() for run in runs) if e]
        if failed:
            raise SystemExit('\n'.join(failed))
    if args.phase in ('all', 'join'):
        from expansion_join import join
        join(work, assets, tiles)


if __name__ == '__main__':
    main()

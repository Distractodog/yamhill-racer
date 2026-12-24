"""Bake a larger map on one computer, join it on another (expand_tiles.py, check_expansion.py).

python tools/region_parcels.py kit OUT.zip --raw RAW --old-raw DIR [DIR ...]   everything the baking computer lacks:
    tools, world.json, the plan, vectors and the ground heights of the finished squares at the edge (needs YR_BASE, YR_PLAN)
python tools/region_parcels.py pack ASSETS.regions OUT_FOLDER [--to URL]       one zip per finished region; sends each once
python tools/region_parcels.py unpack IN_FOLDER ASSETS.regions                 checks and unpacks them, says what is missing
Standard library only for pack and unpack. Run again after an interruption.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
import urllib.error
import urllib.request
import zipfile

FILES = {'ground.png', 'height.bin.gz', 'ponds.bin.gz', 'surface.bin.gz', 'tile.json.gz', 'trees.bin.gz'}
ROOT = Path(__file__).resolve().parents[1]


def name(region):
    return 'region-' + '-'.join(('m' + n[1:]) if n[0] == '-' else n for n in region.split('_')) + '.zip'


def region(path):
    return '_'.join(('-' + n[1:]) if n[0] == 'm' else n for n in Path(path).stem.split('-')[1:])


def digest(path):
    with open(path, 'rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def groups():
    from expand_tiles import NEW, key, windows
    return {key(r): (sorted(map(key, core)), halo) for r, core, halo in windows(NEW)}


def kit(args):
    from check_expansion import BASE, tile_folder
    from expand_tiles import OLD, key
    halo = sorted({t for _, h in groups().values() for t in h} & OLD)
    with zipfile.ZipFile(args.out, 'w', zipfile.ZIP_DEFLATED) as z:
        for f in sorted((ROOT/'tools').glob('*.py')):
            z.write(f, 'repo/tools/' + f.name)
        for f in ('tools/next_map.json', 'reference/Delphiantrailsmap.png', 'game/assets/world.json', 'game/assets/challenges.json'):
            z.write(ROOT/f, 'repo/' + f)
        z.write(BASE/'world.json', 'base/world.json')
        for f in ('naip_info.json', 'naip.jpg', 'dem.tif', 'chm.npy', 'osm_region.json', 'osm_landuse.json', 'footprints.geojson'):
            z.write(args.raw/f, 'raw/' + f)
        for t in halo:
            z.write(tile_folder(key(t), args.old_raw, ('dem.npy',))/'dem.npy', f'old/tiles/{key(t)}/dem.npy')
    print(len(halo), 'finished squares at the edge;', f'{args.out.stat().st_size/1e6:.0f} MB', digest(args.out))


def send(path, url):
    req = urllib.request.Request(f'{url.rstrip("/")}/{path.name}', data=path.read_bytes(), method='PUT', headers={'X-Sha256': digest(path)})
    try:
        urllib.request.urlopen(req, timeout=600).close()
    except urllib.error.HTTPError as e:
        if e.code != 409:       # already there
            raise


def pack(args):
    args.out.mkdir(parents=True, exist_ok=True)
    for folder in sorted(p.parent for p in args.regions.glob('*/done')):
        path, sent = args.out/name(folder.name), args.out/(name(folder.name) + '.sent')
        if not path.exists() and not sent.exists():
            part = path.with_suffix('.part')
            with zipfile.ZipFile(part, 'w', zipfile.ZIP_STORED) as z:       # everything in it is compressed already
                z.write(folder/'build.log', 'build.log')
                for f in sorted((folder/'tiles').glob('*/*')):
                    z.write(f, f.relative_to(folder).as_posix())
            os.replace(part, path)
        if args.to and not sent.exists():
            send(path, args.to)
            sent.touch()
        print(path.name, 'sent' if sent.exists() else f'{path.stat().st_size/1e6:.0f} MB', flush=True)


def unpack(args):
    want = groups()
    for path in sorted(args.folder.glob('region-*.zip')):
        r = region(path)
        folder = args.regions/r
        if (folder/'done').exists():
            continue
        if shutil.disk_usage(args.folder).free < 27 * 1024**3:
            raise SystemExit('Less than 27 GiB free')
        with zipfile.ZipFile(path) as z:
            expect = {'build.log'} | {f'tiles/{t}/{f}' for t in want[r][0] for f in FILES}
            if set(z.namelist()) != expect or len(z.namelist()) != len(expect):
                raise SystemExit(f'{path.name}: not the expected files {sorted(set(z.namelist()) ^ expect)[:4]}')
            z.extractall(folder)        # checks the CRC of every file
        (folder/'done').touch()
        if args.remove:         # the baking computer still has it
            path.unlink()
    missing = [r for r in want if not (args.regions/r/'done').exists()]
    print(len(want)-len(missing), 'of', len(want), 'regions here; missing', missing)
    return bool(missing)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest='action', required=True)
    k = sub.add_parser('kit'); k.add_argument('out', type=Path); k.add_argument('--raw', type=Path, required=True)
    k.add_argument('--old-raw', type=Path, nargs='+', required=True)
    a = sub.add_parser('pack'); a.add_argument('regions', type=Path); a.add_argument('out', type=Path); a.add_argument('--to')
    u = sub.add_parser('unpack'); u.add_argument('folder', type=Path); u.add_argument('regions', type=Path)
    u.add_argument('--remove', action='store_true', help='delete each zip once it is unpacked (saves about 4 GB)')
    args = p.parse_args()
    sys.exit({'kit': kit, 'pack': pack, 'unpack': unpack}[args.action](args))

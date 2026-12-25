"""Check an assembled stage against the finished map it grew from (YR_BASE, YR_PLAN: check_expansion.py).
Pass --west only for the partial proof. --changed: the changed-tiles.txt of clear_buildings.py. Finished squares
in it may differ in tile.json.gz, and are listed. --repaired: the list.txt of repair_borders.py. Files in it must be
exactly the repaired ones."""
import argparse
import filecmp
import hashlib
import json
from pathlib import Path

from PIL import Image

from check_expansion import BASE, PLAN, expansion, radius


def check(game, west, changed, repaired=None):
    source = BASE
    assets = game / 'assets'
    before = json.loads((source / 'world.json').read_bytes())
    old, added = expansion(before)
    if west:
        added = {t for t in added if t[0] <= -8}
    world = json.loads((assets / 'world.json').read_bytes())
    tiles = set(map(tuple, world['tiles']))
    assert world['tile'] == before['tile'] and world['packed'] == before['packed'] == 3
    assert tiles == old | added and len(tiles) == len(world['tiles'])
    assert world['rim'] == dict(before['rim'], r=radius(before))
    assert world['spawn'] == before['spawn']
    names = {f.name for f in (source / 'tiles/0_0').iterdir() if f.is_file()}
    mended = {}
    for line in (repaired or '').splitlines():
        if line and not line.startswith('#'):
            name, _, after = line.split()
            assert hashlib.sha256((game / name).read_bytes()).hexdigest() == after, name
            mended[Path(name).relative_to('assets')] = after
    for x, z in tiles:
        folder = Path('tiles') / f'{x}_{z}'
        for name in names:
            p = folder / name
            assert (assets / p).stat().st_size, p
            if (x, z) in old and p not in mended and not (name == 'tile.json.gz' and folder.name in changed):
                assert filecmp.cmp(source / p, assets / p, shallow=False), p
    for name in ('ramps.json', 'challenges.json'):
        assert filecmp.cmp(source / name, assets / name, shallow=False), name
    edited = sorted(changed & {f'{x}_{z}' for x, z in old})
    fixed = sorted(str(p) for p in mended if tuple(map(int, p.parts[1].split('_'))) in old)
    same = len(old)*len(names)-len({f'tiles/{t}/tile.json.gz' for t in edited} | set(fixed))
    if mended:
        print('repaired files in finished squares', fixed)
    print(len(tiles), 'tiles;', same, 'shipped files identical; buildings may differ in', edited)
    meta = json.loads((assets / 'minimap.json').read_bytes())
    assert meta['detail']['tiles'] == world['tiles'] and meta['rim'] == world['rim']
    mpp = meta['mpp']
    assert meta['extent'] == world['extent'] and mpp > 0
    l, t, r, b = world['extent']
    assert meta['size'] == [int((r-l)/mpp), int((b-t)/mpp)] and max(meta['size']) <= 9800
    with Image.open(assets / 'far.webp') as far, Image.open(assets / meta['preview']) as preview:
        assert max(far.size) <= 4096 and far.width*(b-t) == far.height*(r-l)
        assert max(preview.size) <= 2400 and (assets / meta['preview']).stat().st_size < 1_100_000
        print('far', far.size, 'preview', preview.size, 'overview', meta['size'])
    # Read WebP dimensions without decoding hundreds of millions of pixels.
    with (assets / meta['full']).open('rb') as f:
        header = f.read(30)
    assert header[12:16] == b'VP8 ' and header[23:26] == b'\x9d\x01\x2a'
    assert [int.from_bytes(header[i:i+2], 'little') & 16383 for i in (26, 28)] == meta['size']
    print('additional labels', [p['name'] for p in meta['towns']])
    total = sum(f.stat().st_size for f in game.rglob('*') if f.is_file())
    limit = PLAN['max_bytes'] if PLAN else 510_000_000
    print('game bytes', total, 'remaining', limit-total)
    if PLAN and total > PLAN['aim_bytes']:
        print('OVER THE AIM by', total - PLAN['aim_bytes'])
    assert total <= limit


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('game', type=Path)
    parser.add_argument('--west', action='store_true')
    parser.add_argument('--changed', type=Path)
    parser.add_argument('--repaired', type=Path)
    args = parser.parse_args()
    check(args.game, args.west, set(args.changed.read_text().split()) if args.changed else set(),
          args.repaired.read_text() if args.repaired else None)

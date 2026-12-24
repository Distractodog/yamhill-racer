"""Check an assembled stage against the original checkout. Pass --west only for the partial proof."""
import argparse
import filecmp
import json
from pathlib import Path

from PIL import Image

from check_expansion import BANDS, expansion


def check(game, west):
    source = Path(__file__).resolve().parents[1] / 'game/assets'
    assets = game / 'assets'
    before = json.loads((source / 'world.json').read_bytes())
    old, added = expansion(before)
    if west:
        added = {t for t in added if t[0] <= -8}
    world = json.loads((assets / 'world.json').read_bytes())
    tiles = set(map(tuple, world['tiles']))
    assert world['tile'] == before['tile'] and world['packed'] == before['packed'] == 3
    assert tiles == old | added and len(tiles) == len(world['tiles'])
    assert world['rim'] == dict(before['rim'], r=before['rim']['r'] + BANDS * before['tile'])
    assert world['spawn'] == before['spawn']
    names = {f.name for f in (source / 'tiles/0_0').iterdir() if f.is_file()}
    for x, z in tiles:
        folder = Path('tiles') / f'{x}_{z}'
        for name in names:
            p = folder / name
            assert (assets / p).stat().st_size, p
            if (x, z) in old:
                assert filecmp.cmp(source / p, assets / p, shallow=False), p
    for name in ('ramps.json', 'challenges.json'):
        assert filecmp.cmp(source / name, assets / name, shallow=False), name
    print(len(tiles), 'tiles;', len(old)*len(names), 'shipped files identical')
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
    print('game bytes', total, 'remaining', 510_000_000-total)
    assert total <= 510_000_000


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('game', type=Path)
    parser.add_argument('--west', action='store_true')
    args = parser.parse_args()
    check(args.game, args.west)

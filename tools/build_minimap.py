"""Bakes the in-game map's pictures of the whole map, north up, into game/assets/:
minimap.webp (5 m/px or coarser), minimap-preview.webp (up to a quarter of that size, what the game opens with) and minimap.json,
plus minimap-track.webp (the campus running track alone, for the street pictures the game paints itself).

Reads what build_tiles.py already made (no raw data needed): each tile's ground.png, surface.bin (ponds) and
tile.json (roads, trails, buildings). Drawn at 2 or 4 m/px, then shrunk to OUT_MPP so lines are smooth.

  .venv/bin/python tools/build_minimap.py [--towns]  (after build_places.py for the same stage)
"""
import json, math, os
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import tilefmt                                      # reads packed or plain tile files
from campusmap_v3 import paint_track, track_triangles
from minimap_roads import paint_roads
from build_places import game_labels
ASSETS = Path(os.environ.get('YR_ASSETS', ROOT / 'game' / 'assets'))
MAX_SIDE = 9800
PREVIEW = 2400                        # longest side, independent of map area
ROAD = {  # (fill colour, outline colour, width in metres on the map; a bit wider than real so they read)
    'asphalt': ((70, 73, 82), (235, 235, 230), 14),
    'gravel': ((222, 205, 165), (120, 104, 76), 10),
    'trail': ((214, 148, 86), (110, 70, 35), 8),
}
WATER = (86, 150, 205)
BUILDING = (205, 200, 192)

world = json.loads((ASSETS / 'world.json').read_text())
T = world['tile']
ex0, ez0, ex1, ez1 = world['extent']
longest = max(ex1 - ex0, ez1 - ez0)
DRAW_MPP = 5.0 if longest > 80000 else 4.0 if longest > 30000 else 2.0     # the whole canvas is in memory
# Limit decode memory and avoid overflowing lossy WebP's first partition.
# Keep the original resolution wherever it fits. Street views use tile data.
OUT_MPP = max(5.0, math.ceil(longest / MAX_SIDE))
W, H = int((ex1 - ex0) / DRAW_MPP), int((ez1 - ez0) / DRAW_MPP)
img = Image.new('RGB', (W, H), (34, 40, 36))          # off the map (the map is a set of tiles, not a rectangle)
tile_px = int(T / DRAW_MPP)


def px(x, z):
    return ((x - ex0) / DRAW_MPP, (z - ez0) / DRAW_MPP)


tiles = []
for tx, tz in world['tiles']:
    d = ASSETS / 'tiles' / f'{tx}_{tz}'
    x0, z0 = tx * T - T / 2, tz * T - T / 2
    ground = np.asarray(tilefmt.read_ground(d).resize((tile_px, tile_px), Image.LANCZOS)).copy()
    surf = np.frombuffer(tilefmt.read_bytes(d, 'surface.bin'), np.uint8).reshape(T, T)
    step = int(DRAW_MPP)
    wet = surf[::step, ::step][:tile_px, :tile_px] == 5            # pond bed
    ground[wet] = WATER
    img.paste(Image.fromarray(ground), (int((x0 - ex0) / DRAW_MPP), int((z0 - ez0) / DRAW_MPP)))
    tile = tilefmt.read_json(d)
    # Some buildings overhang. Paint them only after all ground is in.
    tiles.append({k: tile[k] for k in ('buildings', 'paths', 'junctions')})
    for road in tile['paths']:
        road.pop('yc', None)

draw = ImageDraw.Draw(img)
for tile in tiles:
    for b in tile['buildings']:
        draw.polygon([px(*p) for p in b['pts']], fill=BUILDING, outline=(120, 115, 108))
paint_roads(draw, tiles, lambda p: px(p[0], p[1]), DRAW_MPP, ROAD)

del tiles, tile
paint_track(img, ex0, ez0, DRAW_MPP)

rim = world.get('rim')
if rim:                               # round map: shade everything beyond the rim, draw the rim as a circle
    dx2 = (ex0 + (np.arange(W) + .5) * DRAW_MPP - rim['cx']) ** 2
    dz2 = (ez0 + (np.arange(H) + .5) * DRAW_MPP - rim['cz']) ** 2
    # Bound mask and tint temporaries to a band even for a 17k square canvas.
    for top in range(0, H, 128):
        band = (0, top, W, min(H, top + 128))
        outside = dz2[top:top+128, None] + dx2[None, :] > rim['r'] ** 2
        a = np.array(img.crop(band))
        a[outside] = (a[outside] * 0.35 + np.array((34, 40, 36)) * 0.65).astype(np.uint8)
        img.paste(Image.fromarray(a), band)
    cx, cz = px(rim['cx'], rim['cz']); rr = rim['r'] / DRAW_MPP
    draw.ellipse([cx - rr, cz - rr, cx + rr, cz + rr], outline=(194, 243, 255), width=max(2, int(round(30 / DRAW_MPP))))
out = img.resize((int(W * DRAW_MPP / OUT_MPP), int(H * DRAW_MPP / OUT_MPP)), Image.LANCZOS)
del draw, img
files = {'full': 'minimap.webp', 'preview': 'minimap-preview.webp'}
out.save(ASSETS / files['full'], quality=80, method=4)
scale = min(.25, PREVIEW / max(out.size))
preview = out.resize(tuple(round(n * scale) for n in out.size), Image.LANCZOS)
# A larger extent can put many more road edges into the same preview.
# Keep the normal quality whenever it meets the spawn download budget.
for quality in (80, 75, 70, 65):
    preview.save(ASSETS / files['preview'], quality=quality, method=6)
    if (ASSETS / files['preview']).stat().st_size < 1_100_000:
        break
else:
    raise ValueError('Overview preview exceeds the download budget')
# the running track alone, transparent, 1 m/px: maptilepaint.js has no other source for it on the street pictures
points = [p for t in track_triangles() for p in t['pts']]
tx0, tz0 = (math.floor(min(p[k] for p in points)) - 2 for k in (0, 1))
tw, th = (math.ceil(max(p[k] for p in points)) + 2 - o for k, o in ((0, tx0), (1, tz0)))
track = Image.new('RGBA', (tw, th))
paint_track(track, tx0, tz0, 1)
track.save(ASSETS / 'minimap-track.webp', quality=90, method=6)
meta = {'extent': world['extent'], 'mpp': OUT_MPP, 'size': list(out.size), **files}
# Use the matching search bake. Filter out towns beyond a partial stage.
if '--towns' in sys.argv:
    names = {n for n, _, _ in game_labels()}
    available = set(map(tuple, world['tiles']))
    towns = json.loads((ASSETS / 'places.json').read_text())['towns']
    meta['towns'] = [dict(name=n, x=x, z=z) for n, x, z in towns if n not in names
                     and (math.floor(x/T+.5), math.floor(z/T+.5)) in available
                     and (not rim or math.hypot(x-rim['cx'], z-rim['cz']) < rim['r'])]
if rim: meta['rim'] = {'cx': rim['cx'], 'cz': rim['cz'], 'r': rim['r']}
# street pictures: painted in the game from each tile's own files (game/src/minimapdetailworker.js)
meta['detail'] = {'tile': T, 'track': {'file': 'minimap-track.webp', 'x': tx0, 'z': tz0, 'w': tw, 'h': th}, 'tiles': world['tiles']}
(ASSETS / 'minimap.json').write_text(json.dumps(meta))
for name in (*files.values(), 'minimap-track.webp'):
    print(name, f'{(ASSETS / name).stat().st_size / 1e6:.2f} MB')

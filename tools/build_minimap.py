"""Bakes the in-game map's pictures of the whole map, north up, into game/assets/:
minimap.webp (5 m/px), minimap-preview.webp (a quarter of that size, what the game opens with) and minimap.json,
plus minimap-track.webp (the campus running track alone, for the street pictures the game paints itself).

Reads what build_tiles.py already made (no raw data needed): each tile's ground.png, surface.bin (ponds) and
tile.json (roads, trails, buildings). Drawn at 2 m/px, then shrunk to OUT_MPP so lines are smooth.

  .venv/bin/python tools/build_minimap.py      (~2 min)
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
ASSETS = Path(os.environ.get('YR_ASSETS', ROOT / 'game' / 'assets'))
DRAW_MPP, OUT_MPP = 2.0, 5.0
PREVIEW = 4                           # the preview is 1/4 the size: mapimage.js uses it as the picture's 1/4 level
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
if ex1 - ex0 > 30000:                 # the round map: draw at 4 m, keep 5 m/px (the default sharpness)
    DRAW_MPP, OUT_MPP = 4.0, 5.0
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
    tiles.append(tilefmt.read_json(d))

draw = ImageDraw.Draw(img)
for tile in tiles:
    for b in tile['buildings']:
        draw.polygon([px(*p) for p in b['pts']], fill=BUILDING, outline=(120, 115, 108))
paint_roads(draw, tiles, lambda p: px(p[0], p[1]), DRAW_MPP, ROAD)

paint_track(img, ex0, ez0, DRAW_MPP)

rim = world.get('rim')
if rim:                               # round map: shade everything beyond the rim, draw the rim as a circle
    dx2 = (ex0 + (np.arange(W) + .5) * DRAW_MPP - rim['cx']) ** 2
    dz2 = (ez0 + (np.arange(H) + .5) * DRAW_MPP - rim['cz']) ** 2
    outside = dz2[:, None] + dx2[None, :] > rim['r'] ** 2          # bool H x W (no big index grids)
    a = np.asarray(img).copy(); a[outside] = (a[outside] * 0.35 + np.array((34, 40, 36)) * 0.65).astype(np.uint8)
    img = Image.fromarray(a); del a, outside
    draw = ImageDraw.Draw(img)
    cx, cz = px(rim['cx'], rim['cz']); rr = rim['r'] / DRAW_MPP
    draw.ellipse([cx - rr, cz - rr, cx + rr, cz + rr], outline=(194, 243, 255), width=max(2, int(round(30 / DRAW_MPP))))
out = img.resize((int(W * DRAW_MPP / OUT_MPP), int(H * DRAW_MPP / OUT_MPP)), Image.LANCZOS)
files = {'full': 'minimap.webp', 'preview': 'minimap-preview.webp'}
out.save(ASSETS / files['full'], quality=80, method=4)
out.resize((out.width // PREVIEW, out.height // PREVIEW), Image.LANCZOS).save(ASSETS / files['preview'], quality=80, method=6)
# the running track alone, transparent, 1 m/px: maptilepaint.js has no other source for it on the street pictures
points = [p for t in track_triangles() for p in t['pts']]
tx0, tz0 = (math.floor(min(p[k] for p in points)) - 2 for k in (0, 1))
tw, th = (math.ceil(max(p[k] for p in points)) + 2 - o for k, o in ((0, tx0), (1, tz0)))
track = Image.new('RGBA', (tw, th))
paint_track(track, tx0, tz0, 1)
track.save(ASSETS / 'minimap-track.webp', quality=90, method=6)
meta = {'extent': world['extent'], 'mpp': OUT_MPP, 'size': list(out.size), **files}
if rim: meta['rim'] = {'cx': rim['cx'], 'cz': rim['cz'], 'r': rim['r']}
# street pictures: painted in the game from each tile's own files (game/src/minimapdetailworker.js)
meta['detail'] = {'tile': T, 'track': {'file': 'minimap-track.webp', 'x': tx0, 'z': tz0, 'w': tw, 'h': th}, 'tiles': world['tiles']}
(ASSETS / 'minimap.json').write_text(json.dumps(meta))
for name in (*files.values(), 'minimap-track.webp'):
    print(name, f'{(ASSETS / name).stat().st_size / 1e6:.2f} MB')

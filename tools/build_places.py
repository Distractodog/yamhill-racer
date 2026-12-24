"""Bake the names the map search knows (game/assets/places.json): towns, named roads and streets, landmarks.
    python tools/build_places.py <raw map data folder> [output.json]
The folder is data/raw, or wherever tools/fetch_tiles.py saved it; it is only read. The tiles hold roads without names,
so names come from the same OpenStreetMap download the tiles were built from, each with one position on a road that is
really drawn in the game. Run it again after a map rebuild. Race starts are not here: the game has them already.

{ v, credit, towns: [[name, x, z]], streets: [name, town, near, x, z, …], places: [name, kind, town, near, x, z, …] }
town: index into towns; near 1: outside that town ("near Amity"). x, z: whole world metres.
"""
import json, math, re, sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
import os
from pathlib import Path
import tilefmt

ROOT = Path(__file__).resolve().parents[1]
ASSETS = Path(os.environ.get('YR_ASSETS', ROOT / 'game/assets'))
MAX_BYTES = 300_000 if len(json.loads((ASSETS / 'world.json').read_text())['tiles']) <= 1048 else 500_000     # loaded when the search opens
IN_TOWN = 2600          # m from the centre: "in" the town, further out "near" it
SMALLER = {'Delphian': 900}                             # the campus is not a town
NOT_NAMES = {'Third Street', 'West building by the parking'}    # the game's own notes, not places
EDGE = 60               # m kept clear of the circular wall
# Towns the map already names (minimap.js LABELS) and, for the others, the public building at their centre in the map data
CIVIC = {'Dayton': 'Dayton Post Office', 'Lafayette': 'Lafayette City Hall', 'Carlton': 'Carlton Fire District'}
# Public sites in the extended extract. Some are outside the shipped data,
# or outside a partial stage, so only include sites present on playable tiles.
ADDITIONAL = {'Grand Ronde': 'Grand Ronde Community Service Center', 'Yamhill': 'Yamhill Carlton School District 1',
              'Dallas': 'Dallas Aquatic Center', 'Dundee': 'Dundee Post Office', 'Newberg': 'Newberg Public Library',
              'Rickreall': 'Rickreall Post Office', 'Keizer': 'Keizer Post Office', 'West Salem': 'West Salem Library',
              'Brooks': 'Brooks Post Office', 'Saint Paul': 'Saint Paul Parochial School',
              # inside the 44.5 km rim of tools/next_map.json
              'Salem': 'Salem Public Library', 'Monmouth': 'Wayne & Lynn Hamersly Library', 'Independence': 'Independence Public Library',
              'Falls City': 'Falls City Post Office', 'Gervais': 'Gervais Elementary School', 'Woodburn': 'Woodburn City Hall',
              'Mount Angel': 'Mount Angel Post Office', 'Donald': 'Donald City Hall', 'Sherwood': 'Sherwood City Hall',
              'Forest Grove': 'Forest Grove City Hall', 'Hebo': 'Hebo Ranger Station'}
ROADS = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'track'}
KINDS = [('amenity', {'school': 'School', 'university': 'University', 'college': 'College', 'library': 'Library', 'townhall': 'City hall',
                      'courthouse': 'Courthouse', 'post_office': 'Post office', 'fire_station': 'Fire station', 'theatre': 'Theater',
                      'cinema': 'Cinema', 'hospital': 'Hospital', 'community_centre': 'Community center', 'place_of_worship': 'Church'}),
         ('tourism', {'museum': 'Museum', 'attraction': 'Landmark', 'hotel': 'Hotel'}),
         ('leisure', {'park': 'Park', 'golf_course': 'Golf course', 'stadium': 'Stadium', 'nature_reserve': 'Nature reserve'}),
         ('landuse', {'cemetery': 'Cemetery', 'winery': 'Winery'}), ('aeroway', {'aerodrome': 'Airport'}),
         ('building', {'hospital': 'Hospital'})]


def projection(raw):
    e = json.loads((raw / 'naip_info.json').read_text())['extent']      # as in fetch_tiles.py
    R = 6378137.0
    cx, cy = (e['xmin'] + e['xmax']) / 2, (e['ymin'] + e['ymax']) / 2
    k = math.cos(2 * math.atan(math.exp(cy / R)) - math.pi / 2)
    return lambda lat, lon: ((math.radians(lon) * R - cx) * k, (cy - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * R) * k)


def game_labels():
    text = (ROOT / 'game/src/minimap.js').read_text()
    block = text[text.index('const LABELS'):]
    return [(n, float(x), float(z)) for n, x, z in re.findall(r"name: '([^']+)', x: (-?[\d.]+), z: (-?[\d.]+)", block[:block.index('];')])]


def game_landmarks():
    out = []
    for m in re.finditer(r"^\{ name: '([^']+)', osm: \[\[(-?[\d.]+), (-?[\d.]+)\]\]", (ROOT / 'game/src/landmarks.js').read_text(), re.M):
        out.append((m[1], float(m[2]), float(m[3])))
    campus = (ROOT / 'game/src/campus.js').read_text()
    for m in re.finditer(r"^\s*(?:\{ )?name: '([^']+)', osm: \[\[(-?[\d.]+), (-?[\d.]+)\]\]", campus, re.M):
        out.append((m[1], float(m[2]), float(m[3])))
    return [p for p in out if p[0] not in NOT_NAMES]


def tile_pieces(tile):
    """The strips a vehicle can be put on: what nearestRoadSpawn (roadspawn.js) accepts, as short pieces (x, z, dx, dz)."""
    t = tilefmt.read_json(ASSETS / 'tiles' / f'{tile[0]}_{tile[1]}')
    joints, out = [j['c'] for j in t['junctions']], []
    for p in t['paths']:
        if p['kind'] not in ('asphalt', 'gravel') or p.get('bridge') or p.get('widen') or '_link' in (p.get('cls') or ''): continue
        pts, clear = p['pts'], max(16, p['w'] + 3)
        total, at = sum(math.dist(a[:2], b[:2]) for a, b in zip(pts, pts[1:])), 0
        for a, b in zip(pts, pts[1:]):
            length = math.dist(a[:2], b[:2])
            n = max(1, int(length // 12))
            for i in range(n):
                u = (i + .5) / n
                along, x, z = at + u * length, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u
                if min(along, total - along) < 14 or any(math.hypot(x - j[0], z - j[1]) < clear for j in joints): continue
                out.append((x, z, (b[0] - a[0]) / (length or 1), (b[1] - a[1]) / (length or 1)))
            at += length
    return out


class DrawnRoads:
    def __init__(self, tiles):
        self.bins = defaultdict(list)                   # 100 m squares
        with ProcessPoolExecutor(4) as pool:
            for pieces in pool.map(tile_pieces, tiles, chunksize=8):
                for q in pieces: self.bins[math.floor(q[0] / 100), math.floor(q[1] / 100)].append(q)

    def snap(self, x, z, reach, heading=None):
        best, bd = None, reach
        for i in range(math.floor((x - reach) / 100), math.floor((x + reach) / 100) + 1):
            for j in range(math.floor((z - reach) / 100), math.floor((z + reach) / 100) + 1):
                for q in self.bins.get((i, j), ()):
                    d = math.hypot(q[0] - x, q[1] - z)
                    if d < bd and (heading is None or abs(heading[0] * q[2] + heading[1] * q[3]) > .9): best, bd = q, d
        return best


def median(values):
    values = sorted(values)
    return values[len(values) // 2]


def main(raw, out):
    osm = json.loads((raw / 'osm_region.json').read_text())['elements'] + json.loads((raw / 'osm_landuse.json').read_text())['elements']
    project = projection(raw)
    world = json.loads((ASSETS / 'world.json').read_text())
    rim, tiles = world['rim'], {tuple(t) for t in world['tiles']}
    def inside(x, z):
        return math.hypot(x - rim['cx'], z - rim['cz']) < rim['r'] - EDGE and (math.floor(x / 2000 + .5), math.floor(z / 2000 + .5)) in tiles
    def middle(e):
        b = e.get('bounds')
        return b and project((b['minlat'] + b['maxlat']) / 2, (b['minlon'] + b['maxlon']) / 2)

    towns = game_labels()
    civic_names = {v: k for k, v in (CIVIC | ADDITIONAL).items()}
    for e in osm:
        tags, at = e.get('tags', {}), middle(e)
        if not at: continue
        town = civic_names.get(tags.get('name'))
        if town: towns.append((town, *at))
    missing = set(CIVIC) - {t[0] for t in towns}
    if missing: raise SystemExit(f'not in the map data: {sorted(missing)}')
    seen = set()
    towns = [t for t in towns if inside(t[1], t[2]) and not (t[0] in seen or seen.add(t[0]))]
    def town_of(x, z):
        i = min(range(len(towns)), key=lambda i: math.hypot(towns[i][1] - x, towns[i][2] - z))
        return i, int(math.hypot(towns[i][1] - x, towns[i][2] - z) > SMALLER.get(towns[i][0], IN_TOWN))

    roads = DrawnRoads(world['tiles'])
    found, dropped = defaultdict(list), set()          # (name, town) → [(x, z, near)]
    for e in osm:
        tags, geo = e.get('tags', {}), e.get('geometry')
        cls = tags.get('highway', '').replace('_link', '')
        if cls not in ROADS or not geo: continue
        names = {n.strip() for key in ('name', 'alt_name') for n in tags.get(key, '').split(';') if n.strip()}
        for ref in tags.get('ref', '').split(';'):      # "OR 18" → Highway 18, the way people say it
            m = re.fullmatch(r'\s*(?:OR|US)\s*(\d+\w?)\s*', ref)
            if m: names.add(f'Highway {m[1]}')
        if not names: continue
        pts = [project(p['lat'], p['lon']) for p in geo]
        for a, b in zip(pts, pts[1:]):
            length = math.dist(a, b)
            if length < 1: continue
            heading = ((b[0] - a[0]) / length, (b[1] - a[1]) / length)
            for i in range(max(1, int(length // 40))):
                u = (i + .5) / max(1, int(length // 40))
                x, z = a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u
                if not inside(x, z): continue
                q = roads.snap(x, z, 12, heading)
                for n in names:
                    if not q: dropped.add(n); continue
                    town, near = town_of(q[0], q[1])
                    found[n, town].append((q[0], q[1], near))
    streets = []
    for (name, town), at in found.items():
        near = min(p[2] for p in at)                    # a road that reaches the town is in it
        at = [p for p in at if p[2] == near]
        mx, mz = median(p[0] for p in at), median(p[1] for p in at)
        x, z, _ = min(at, key=lambda p: math.hypot(p[0] - mx, p[1] - mz))
        streets.append((name, town, near, round(x), round(z)))
    streets.sort()

    places, taken = [], set()
    def place(name, kind, x, z):
        if not inside(x, z): return
        town, near = town_of(x, z)
        if (name.lower(), town) in taken or not roads.snap(x, z, 900): return
        taken.add((name.lower(), town)); places.append((name, kind, town, near, round(x), round(z)))
    for name, x, z in game_landmarks(): place(name, 'Landmark', x, z)
    for e in osm:
        tags, at = e.get('tags', {}), middle(e)
        if not at or not tags.get('name') or len(tags['name']) > 60: continue
        kind = next((names[tags[key]] for key, names in KINDS if tags.get(key) in names), None)
        if kind == 'Church' and tags.get('religion', 'christian') != 'christian': kind = 'Place of worship'
        if kind: place(tags['name'], kind, *at)
    places.sort()

    kinds = sorted({p[1] for p in places})
    data = {'v': 1, 'credit': '© OpenStreetMap contributors (ODbL)', 'towns': [[n, round(x), round(z)] for n, x, z in towns], 'kinds': kinds,
            'streets': [v for s in streets for v in s], 'places': [v for p in places for v in (p[0], kinds.index(p[1]), *p[2:])]}
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n'
    size = len(text.encode())
    if size >= MAX_BYTES: raise SystemExit(f'{size:,} bytes is over the {MAX_BYTES:,} limit; nothing written')
    out.write_text(text)
    print(f'{len(towns)} towns ({", ".join(t[0] for t in towns)}), {len(streets)} streets, {len(places)} places, {size:,} bytes')
    print(f'{len(dropped - {n for n, _ in found})} names left out: their road is not drawn in the game')


if __name__ == '__main__':
    if len(sys.argv) < 2: raise SystemExit(__doc__)
    main(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else ASSETS / 'places.json')

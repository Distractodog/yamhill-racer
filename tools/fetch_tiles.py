"""Downloads the raw data for every 2 km map tile into data/raw/tiles/<tx>_<tz>/.

World frame (same as the original campus map): metres, x east, z south, origin = centre of the original
campus satellite image (data/raw/naip_info.json). Tile (tx, tz) covers x in [tx*2000-1000, tx*2000+1000],
z likewise. Each tile is fetched with a MARGIN of extra ground on every side so smoothing and edges match up.

Per tile:  naip.jpg   satellite, 1 m/px (tile + margin)
           dem.npy    elevation, float32, 4 m grid aligned to world multiples of 4 m (tile + margin)
           chm.npy    tree height (m), 1 m/px, same footprint as naip.jpg
Whole region: data/raw/osm_region.json (roads, buildings, water, waterways)

Usage: python tools/fetch_tiles.py [--only tx,tz | --tile-list new.json] [--osm-only | --skip-osm]
Use a fresh YR_RAW with naip_info.json for a new region. Existing OSM files are reused.
--tile-list sets the OSM bounding box as well as selecting individual rasters.
"""
import argparse, shutil, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import io, json, math, os, sys, time, urllib.parse, urllib.request
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.environ.get('YR_RAW', os.path.join(ROOT, 'data', 'raw'))
TILE, MARGIN = 2000, 64
# Retain the original band as a regression check for the expanded round map.
BASE = {(tx, tz) for tx in range(-2, 3) for tz in range(-1, 3)}
HWY18 = {(3, 1), (4, 1), (5, 1), (3, 0), (4, 0), (5, 0), (6, 0), (5, -1), (6, -1), (7, -1), (5, -2), (6, -2), (7, -2),
         (6, -3), (7, -3), (8, -3), (7, -4), (8, -4), (9, -4), (10, -4), (8, -5), (9, -5), (10, -5), (11, -5),
         (10, -6)}
MCMINNVILLE = {(8, -6), (9, -6), (11, -6), (9, -7), (10, -7), (11, -7)}   # rest of town (OSM building counts)
OLD_TILE_SET = BASE | HWY18 | MCMINNVILLE
# Second expansion: 22.5 km playable radius plus 600 m of scenery.
# Keep the same centre; this prepares raw data, not the live world manifest.
MAP_CX, MAP_CZ, SCENERY_RADIUS = 9000, -5000, 23100
# Select squares intersecting the scenery circle, not centres inside it. The
# centre-only rule can leave gaps along the playable rim.
TILE_SET = sorted({(tx, tz)
    for tx in range(math.floor((MAP_CX - SCENERY_RADIUS - TILE / 2) / TILE),
                    math.ceil((MAP_CX + SCENERY_RADIUS + TILE / 2) / TILE) + 1)
    for tz in range(math.floor((MAP_CZ - SCENERY_RADIUS - TILE / 2) / TILE),
                    math.ceil((MAP_CZ + SCENERY_RADIUS + TILE / 2) / TILE) + 1)
    if math.hypot(max(0, abs(tx * TILE - MAP_CX) - TILE / 2),
                  max(0, abs(tz * TILE - MAP_CZ) - TILE / 2)) <= SCENERY_RADIUS},
    key=lambda t: (t[1], t[0]))
assert len(TILE_SET) == 468 and OLD_TILE_SET <= set(TILE_SET)
TX = range(min(t[0] for t in TILE_SET), max(t[0] for t in TILE_SET) + 1)   # bounding ranges (global grid extent)
TZ = range(min(t[1] for t in TILE_SET), max(t[1] for t in TILE_SET) + 1)
HSTEP = 4.0                # height grid spacing (m)
SAT_PX = 1.0               # satellite / tree-height pixel size (m)
R = 6378137.0
e = json.load(open(os.path.join(RAW, 'naip_info.json')))['extent']
CX, CY = (e['xmin'] + e['xmax']) / 2, (e['ymin'] + e['ymax']) / 2
LAT_C = math.degrees(2 * math.atan(math.exp(CY / R)) - math.pi / 2)
K = math.cos(math.radians(LAT_C))          # web-mercator metres -> real metres (constant across the region)


def merc_bbox(x0, z0, x1, z1):
    """world rectangle -> web mercator bbox (xmin, ymin, xmax, ymax)"""
    return (CX + x0 / K, CY - z1 / K, CX + x1 / K, CY - z0 / K)


def world_to_lonlat(x, z):
    mx, my = CX + x / K, CY - z / K
    return math.degrees(mx / R), math.degrees(2 * math.atan(math.exp(my / R)) - math.pi / 2)


def check_space():
    if shutil.disk_usage(RAW).free < 25 * 1024**3:
        raise SystemExit('Less than 25 GiB free')


def save(path, write):
    check_space()
    with tempfile.TemporaryDirectory(dir=Path(path).parent) as temp:
        staged = Path(temp) / 'download'
        with staged.open('wb') as tmp:
            write(tmp)
        os.replace(staged, path)


def save_osm(path, data):
    result = json.loads(data)
    if result.get('remark') or not result.get('elements'):
        raise ValueError(result.get('remark') or 'empty OSM response')
    save(path, lambda f: f.write(data))


def get(url, tries=4):
    for k in range(tries):
        check_space()
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'GeospatialDataClient/1.0'})
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read()
        except Exception as ex:
            if k == tries - 1: raise
            delay = (getattr(ex, 'headers', None) or {}).get('Retry-After', '')
            time.sleep(max(10 * 2**k, int(delay) if delay.isdigit() else 0))


def fetch_tile(tx, tz):
    out = os.path.join(RAW, 'tiles', f'{tx}_{tz}')
    os.makedirs(out, exist_ok=True)
    x0, z0 = tx * TILE - TILE / 2 - MARGIN, tz * TILE - TILE / 2 - MARGIN
    x1, z1 = x0 + TILE + 2 * MARGIN, z0 + TILE + 2 * MARGIN
    n_sat = int(round((x1 - x0) / SAT_PX))
    bb = merc_bbox(x0, z0, x1, z1)
    q = lambda d: urllib.parse.urlencode(d)
    if not os.path.exists(os.path.join(out, 'naip.jpg')):
        img = get('https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?' + q(dict(
            bbox=','.join(map(str, bb)), bboxSR=3857, imageSR=3857, size=f'{n_sat},{n_sat}', format='jpg', f='image')))
        image = Image.open(io.BytesIO(img)).convert('RGB')
        save(os.path.join(out, 'naip.jpg'), lambda f: image.save(f, format='JPEG', quality=92))
    if not os.path.exists(os.path.join(out, 'dem.npy')):
        # vertex-aligned grid: pixel centres sit exactly on multiples of HSTEP
        n_h = int(round((x1 - x0) / HSTEP)) + 1
        hb = merc_bbox(x0 - HSTEP / 2, z0 - HSTEP / 2, x1 + HSTEP / 2, z1 + HSTEP / 2)
        tif = get('https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?' + q(dict(
            bbox=','.join(map(str, hb)), bboxSR=3857, imageSR=3857, size=f'{n_h},{n_h}', format='tiff', pixelType='F32',
            interpolation='RSP_BilinearInterpolation', f='image')))
        dem = np.array(Image.open(io.BytesIO(tif)), dtype=np.float32)
        save(os.path.join(out, 'dem.npy'), lambda f: np.save(f, dem))
    if not os.path.exists(os.path.join(out, 'chm.npy')):
        import rasterio
        from rasterio.warp import reproject, Resampling
        from rasterio.transform import from_bounds
        dst = np.zeros((n_sat, n_sat), np.float32)
        for key in chm_tiles(x0, z0, x1, z1):
            part = np.zeros_like(dst)
            with rasterio.open(f'/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/{key}.tif') as src:
                reproject(rasterio.band(src, 1), part, dst_transform=from_bounds(*bb, n_sat, n_sat), dst_crs='EPSG:3857',
                          resampling=Resampling.average)
            dst = np.maximum(dst, part)
        save(os.path.join(out, 'chm.npy'), lambda f: np.save(f, dst))
    return out


def quadkey(lat, lon, z=9):
    n = 2 ** z; x = int((lon + 180) / 360 * n); y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return ''.join(str(((x >> i) & 1) + 2 * ((y >> i) & 1)) for i in range(z - 1, -1, -1))


def chm_tiles(x0, z0, x1, z1):
    keys = set()
    for x in (x0, x1):
        for z in (z0, z1):
            lon, lat = world_to_lonlat(x, z); keys.add(quadkey(lat, lon))
    return sorted(keys)


def fetch_osm():
    path = os.path.join(RAW, 'osm_region.json')
    if os.path.exists(path): return
    lon0, lat1 = world_to_lonlat(TX.start * TILE - TILE, TZ.start * TILE - TILE)
    lon1, lat0 = world_to_lonlat((TX.stop - 1) * TILE + TILE, (TZ.stop - 1) * TILE + TILE)
    bb = f'{lat0},{lon0},{lat1},{lon1}'
    query = f'[out:json][timeout:180];(way["highway"]({bb});way["building"]({bb});way["natural"="water"]({bb});' \
            f'way["waterway"~"river|stream|canal"]({bb});relation["natural"="water"]({bb}););out tags geom;'
    data = get('https://overpass-api.de/api/interpreter?' + urllib.parse.urlencode({'data': query}))
    save_osm(path, data)


def fetch_landuse():
    """Town ground for build_tiles.py: parks, lawns, pitches, cemeteries (green), parking + commercial / industrial
    lots (grey). Separate file so the main OSM download doesn't need re-fetching. data/raw/osm_landuse.json"""
    path = os.path.join(RAW, 'osm_landuse.json')
    if os.path.exists(path): return
    lon0, lat1 = world_to_lonlat(TX.start * TILE - TILE, TZ.start * TILE - TILE)
    lon1, lat0 = world_to_lonlat((TX.stop - 1) * TILE + TILE, (TZ.stop - 1) * TILE + TILE)
    bb = f'{lat0},{lon0},{lat1},{lon1}'
    sel = ['landuse"~"^(grass|recreation_ground|cemetery|village_green|commercial|retail|industrial|garages)$',
           'leisure"~"^(park|pitch|playground|garden|golf_course|sports_centre)$', 'amenity"="parking']
    parts = ''.join(f'way["{s}"]({bb});relation["{s}"]({bb});' for s in sel)
    data = get('https://overpass-api.de/api/interpreter?' + urllib.parse.urlencode({'data': f'[out:json][timeout:180];({parts});out tags geom;'}))
    save_osm(path, data)


def run_tile(tile):
    check_space()
    t = time.time()
    try:
        fetch_tile(*tile)
    except Exception as ex:
        print(f'{tile} failed: {ex}', flush=True)
        return False
    print(f'{tile} ok ({time.time() - t:.1f}s)', flush=True)
    return True


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    region = parser.add_mutually_exclusive_group()
    region.add_argument('--tile-list', type=Path, help='JSON array of [tx,tz] pairs')
    region.add_argument('--only', help='one tx,tz pair')
    parser.add_argument('--workers', type=int, choices=(1, 2, 3), default=1)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--osm-only', action='store_true')
    mode.add_argument('--skip-osm', action='store_true')
    # argparse otherwise interprets a negative tx,tz as an option.
    argv = sys.argv[1:]
    if '--only' in argv and argv.index('--only') + 1 < len(argv):
        i = argv.index('--only')
        argv[i:i+2] = ['--only=' + argv[i+1]]
    args = parser.parse_args(argv)
    selected = TILE_SET
    if args.tile_list:
        pairs = json.loads(args.tile_list.read_text())
        if not pairs or not all(isinstance(p, list) and len(p) == 2 and all(type(i) is int for i in p) for p in pairs):
            parser.error('expected a nonempty array of integer pairs')
        selected = sorted(set(map(tuple, pairs)))
        TX, TZ = [range(min(a), max(a)+1) for a in zip(*selected)]
    elif args.only:
        tx, tz = map(int, args.only.split(','))
        selected = [(tx, tz)]
    check_space()
    if not args.skip_osm:
        fetch_osm()
        fetch_landuse()
    if not args.osm_only:
        os.environ.update(GDAL_HTTP_USERAGENT='GeospatialDataClient/1.0', GDAL_HTTP_MAX_RETRY='3',
                          GDAL_HTTP_RETRY_DELAY='10', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',
                          GDAL_HTTP_MULTIPLEX='NO', GDAL_HTTP_MULTIRANGE='SERIAL')
        with ThreadPoolExecutor(args.workers) as pool:
            results = list(pool.map(run_tile, selected))
        sys.exit(int(not all(results)))

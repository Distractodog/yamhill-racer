"""Gets a car made from pictures ready for picturecar.mjs: brings it to its true height, blanks lettering and stray
specks in its picture, and marks its windows (the picture's fourth channel is 0 there).
  python picturecar_prep.py <name in CARS> <car file> <out folder> [the same picture, larger]
Writes <out>/<name>.js (the mesh), .webp (the picture) and .rgb.gz (its pixels), and the outlines of the windows as <name>.frames.json.
Places are in the car's own space after `stretch` and `lift`: metres, +x its left, +z forward, the road at y = 0."""
import base64, gzip, io, json, re, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

SIDE = 2048
# stretch: height. lift: ground clearance. wheels: [front z, rear z, hub height, radius cut free, from x]
# windows: outlines seen from the side [z, y] (both sides), from the front and from behind [x, y] (left half from the middle at the top to the middle at the foot; mirrored)
# blank: boxes [x0, x1, y0, y1, z0, z1] (|x|) whose picture is painted over: 'paint' = body colour, or a colour
CARS = {
    'yarrow': dict(stretch=1.071, lift=.09, wheels=[1.135, -1.33, .335, .338, .60],
        side=[[[.70, .893], [.62, 1.0], [.50, 1.105], [.35, 1.205], [.15, 1.285], [-.05, 1.325], [-.25, 1.337], [-.565, 1.337], [-.487, .967], [0, .937], [.45, .905]],
              [[-.588, .973], [-.668, 1.333], [-.80, 1.317], [-1.0, 1.287], [-1.10, 1.267], [-1.20, 1.225], [-1.27, 1.135], [-1.285, 1.065], [-1.24, 1.01], [-1.12, .997]]],
        front=[[0, 1.346], [.30, 1.342], [.602, 1.328], [.688, .943], [0, .942]], rear=[[0, 1.246], [.30, 1.243], [.572, 1.235], [.615, .985], [0, .984]], ends=[-1.20, .15],
        blank=[[0, .52, .625, .69, -2.1, -1.7, 'paint']]),
}


def load(path):
    s = open(path).read()
    m = re.search(r"\{n:(\d+),i:(\d+),w:(\d),lo:(\[[^\]]*\]),hi:(\[[^\]]*\]),d:'([^']+)'", s)
    n, i, w = int(m[1]), int(m[2]), int(m[3]); lo, hi = np.array(json.loads(m[4])), np.array(json.loads(m[5])); b = base64.b64decode(m[6])
    q = np.frombuffer(b, '<u2', n * 3).reshape(-1, 3); uv = np.frombuffer(b, '<u2', n * 2, n * 6).reshape(-1, 2) / 65535.
    N = np.frombuffer(b, 'i1', n * 4, n * 10).reshape(-1, 4)[:, :3] / 127.; I = np.frombuffer(b, '<u4' if w == 4 else '<u2', i, n * 14).reshape(-1, 3).astype(int)
    pic = re.search(r"image/webp;base64,([^']+)'", s); img = Image.open(io.BytesIO(base64.b64decode(pic[1]))).convert('RGB') if pic else None
    return dict(P=lo + (hi - lo) * q / 65535., N=N, uv=uv, I=I, img=img)


def save(m, name, path):
    P, n = m['P'], len(m['P']); lo, hi = P.min(0), P.max(0); w = 4 if n > 65535 else 2
    q = np.round((P - lo) / (hi - lo) * 65535).astype('<u2'); uv = np.round(np.clip(m['uv'], 0, 1) * 65535).astype('<u2'); N = np.zeros((n, 4), 'i1'); N[:, :3] = np.round(m['N'] * 127)
    d = q.tobytes() + uv.tobytes() + N.tobytes() + m['I'].astype('<u4' if w == 4 else '<u2').tobytes()
    open(path, 'w').write("ASSET('mesh_%s',{n:%d,i:%d,w:%d,lo:%s,hi:%s,d:'%s'});" % (name, n, m['I'].size, w, json.dumps([round(v, 5) for v in lo]), json.dumps([round(v, 5) for v in hi]), base64.b64encode(d).decode()))


def raster(at, I, W, H, front=False):
    """who: triangle at every dot (-1 none), B: its two weights, z: depth. at: x, y (down), near = large"""
    A = at[I]; area = (A[:, 1, 0] - A[:, 0, 0]) * (A[:, 2, 1] - A[:, 0, 1]) - (A[:, 1, 1] - A[:, 0, 1]) * (A[:, 2, 0] - A[:, 0, 0])
    who = np.full((H, W), -1); z = np.full((H, W), -1e9); B = np.zeros((H, W, 2), np.float32)
    for t in np.nonzero(np.abs(area) > 1e-9)[0]:
        a = area[t]
        if front and a > 0: continue
        p = A[t]; x0 = max(0, int(np.ceil(p[:, 0].min() - .5))); x1 = min(W - 1, int(p[:, 0].max() - .5)); y0 = max(0, int(np.ceil(p[:, 1].min() - .5))); y1 = min(H - 1, int(p[:, 1].max() - .5))
        if x1 < x0 or y1 < y0: continue
        X = np.arange(x0, x1 + 1) + .5; Y = (np.arange(y0, y1 + 1) + .5)[:, None]
        u = ((X - p[0, 0]) * (p[2, 1] - p[0, 1]) - (Y - p[0, 1]) * (p[2, 0] - p[0, 0])) / a; v = ((p[1, 0] - p[0, 0]) * (Y - p[0, 1]) - (p[1, 1] - p[0, 1]) * (X - p[0, 0])) / a
        d = p[0, 2] + u * (p[1, 2] - p[0, 2]) + v * (p[2, 2] - p[0, 2]); s = (slice(y0, y1 + 1), slice(x0, x1 + 1)); ok = (u >= -1e-3) & (v >= -1e-3) & (u + v <= 1.001) & (d > z[s])
        who[s][ok] = t; z[s][ok] = d[ok]; B[s][ok] = np.stack([u + 0 * v, v], -1)[ok]
    return who, B, z


def surface(m, side=SIDE):
    """the place and the direction of every dot of the picture"""
    at = np.concatenate([m['uv'] * side, np.zeros((len(m['uv']), 1))], 1); who, B, _ = raster(at, m['I'], side, side); on = who >= 0; t = m['I'][who[on]]; u, v = B[on].T
    mix = lambda a: a[t[:, 0]] * (1 - u - v)[:, None] + a[t[:, 1]] * u[:, None] + a[t[:, 2]] * v[:, None]
    X = np.full((side, side, 3), 1e3, np.float32); D = np.zeros((side, side, 3), np.float32); X[on] = mix(m['P']); D[on] = mix(m['N']); return on, X, D


def filled(rgb, bad, good):
    """`bad` dots take the soft mean of the `good` ones round them"""
    out = rgb.astype(np.float32).copy(); left = bad.copy()
    for s in (3, 8, 20, 50, 120):
        w = nd.gaussian_filter(good.astype(np.float32), s); c = np.stack([nd.gaussian_filter(rgb[..., k] * good.astype(np.float32), s) for k in range(3)], -1); ok = left & (w > .02); out[ok] = (c / np.maximum(w, 1e-6)[..., None])[ok]; left &= ~ok
    return out


def inside(poly, a, b):
    """is (a, b) in the outline?"""
    r = np.zeros(a.shape, bool); n = len(poly)
    for i in range(n):
        (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % n]
        if y0 == y1: continue
        r ^= ((y0 > b) != (y1 > b)) & (a < (x1 - x0) * (b - y0) / (y1 - y0) + x0)
    return r


def curve(P, step=.02):
    """an even line along a closed outline, its corners rounded a little"""
    P = np.array(P, float)
    for _ in range(2): Q = np.roll(P, -1, 0); P = np.stack([P * .86 + Q * .14, P * .14 + Q * .86], 1).reshape(-1, P.shape[1])
    Q = np.vstack([P, P[:1]]); way = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; n = max(12, round(way[-1] / step)); s = np.arange(n) / n * way[-1]
    return np.stack([np.interp(s, way, Q[:, k]) for k in range(P.shape[1])], 1)


def prepare(name, src, out, larger=None):
    c = CARS[name]; m = load(src)
    if larger: m['img'] = Image.open(larger).convert('RGB')
    P, N = m['P'], m['N']; P = P * [1, c['stretch'], 1] + [0, c['lift'], 0]; N = N / [1, c['stretch'], 1]; m['P'], m['N'] = P, N / np.maximum(1e-9, np.linalg.norm(N, axis=1))[:, None]
    # nothing of the body in the wheels' space
    zf, zr, hub, cut, xin = c['wheels']; r = np.minimum(np.hypot(P[:, 2] - zf, P[:, 1] - hub), np.hypot(P[:, 2] - zr, P[:, 1] - hub)); hit = (r < cut) & (np.abs(P[:, 0]) > xin); go = hit[m['I']].all(1); m['I'] = m['I'][~go]
    for box in c.get('drop', []): x0, x1, y0, y1, z0, z1 = box; a = P[m['I']].mean(1); m['I'] = m['I'][~((np.abs(a[:, 0]) >= x0) & (np.abs(a[:, 0]) <= x1) & (a[:, 1] >= y0) & (a[:, 1] <= y1) & (a[:, 2] >= z0) & (a[:, 2] <= z1))]
    on, X, D = surface(m); rgb = np.asarray(m['img'].resize((SIDE, SIDE), Image.LANCZOS)).astype(np.float32); ax = np.abs(X[..., 0]); y, z = X[..., 1], X[..., 2]
    paint = lambda a: (a[..., 1] - np.maximum(a[..., 0], a[..., 2])) / np.maximum(a[..., 1], 1) > .45
    green = paint(rgb) & on
    # windows
    glass = np.zeros_like(on); lo, hi = c['ends']; both = lambda h: h + [[-a, b] for a, b in h[-2:0:-1]]; F, R = both(c['front']), both(c['rear'])
    for p in c['side']: glass |= on & (np.abs(D[..., 0]) > .45) & (ax > c.get('sidex', .5)) & (ax < c.get('sidemax', .80)) & inside(p, z, y)
    ahead = on & (D[..., 2] > .1) & (z > hi) & (z < c.get('nose', 1.1)); glass |= ahead & inside(F, X[..., 0], y); behind = on & (z < lo) & (D[..., 1] > c.get('rearup', -.2)) & (D[..., 2] < .3) & (z > c.get('tail', -9)); glass |= behind & inside(R, X[..., 0], y)
    # stray specks on the paint, and what is asked for
    bad = np.zeros_like(on)
    for x0, x1, y0, y1, z0, z1, how in c['blank']:
        q = on & (ax >= x0) & (ax <= x1) & (y >= y0) & (y <= y1) & (z >= z0) & (z <= z1)
        if how == 'paint': bad |= q & ~(nd.binary_erosion(green, iterations=2))
        else: rgb[q] = how
    wet = nd.binary_closing(green, iterations=1); L = rgb.sum(-1); soft = nd.median_filter(L, 9); dark = on & ~glass & (~green | (L < soft * .72)); marks, count = nd.label(dark, np.ones((3, 3))); specks = 0; small = c.get('speck', .10)
    for i, s in enumerate(nd.find_objects(marks), 1):
        h, w = s[0].stop - s[0].start, s[1].stop - s[1].start
        if h > 90 or w > 90: continue
        S = tuple(slice(max(0, q.start - 3), q.stop + 3) for q in s); q = marks[S] == i; ring = nd.binary_dilation(q, iterations=3) & ~nd.binary_dilation(q) & on[S]
        if ring.sum() < 8 or not on[S][nd.binary_dilation(q, iterations=2)].all() or green[S][ring].mean() < .93: continue
        if np.ptp(X[S][q], 0).max() < small: bad[S] |= nd.binary_dilation(q, iterations=2); specks += 1
    rgb = np.where((bad & ~glass)[..., None], filled(rgb, bad, green & ~bad), rgb)
    if 'after' in c: c['after'](rgb, dict(on=on, X=X, D=D, ax=ax, y=y, z=z, green=green, glass=glass, nd=nd))
    rgb[glass] = (30, 34, 38); a = np.where(glass, 0, 255).astype(np.uint8); far = ~on; near = nd.distance_transform_edt(far, return_distances=False, return_indices=True); rgb = rgb[near[0], near[1]]; a = a[near[0], near[1]]; rgb = np.clip(rgb, 0, 255).astype(np.uint8)
    pic = Image.fromarray(np.dstack([rgb, a]), 'RGBA'); pic.save(f'{out}/{name}.png'); subprocess.run(['cwebp', '-quiet', '-q', str(c.get('quality', 80)), '-alpha_q', '60', '-exact', '-m', '6', f'{out}/{name}.png', '-o', f'{out}/{name}.webp'], check=True)
    gzip.open(f'{out}/{name}.rgb.gz', 'wb').write(rgb.tobytes()); save(m, name, f'{out}/{name}.js')
    # the outlines on the body: from straight ahead of each window, at the depth of the skin
    K = 500; P = m['P']; look = dict(left=(-2, 1, 0, 1), right=(2, 1, 0, -1), front=(0, 1, 2, 1), back=(0, 1, 2, -1))
    def depth(view, L):
        k0, k1, kd, sg = look[view]; s0 = -1 if view == 'left' else 1; a0 = P[:, abs(k0)] * s0 * (-1 if view == 'back' else 1); at = np.stack([a0 * K + 1500, 900 - P[:, k1] * K, P[:, kd] * sg], 1)
        keep = np.linalg.norm(np.cross(P[m['I'][:, 1]] - P[m['I'][:, 0]], P[m['I'][:, 2]] - P[m['I'][:, 0]]), axis=1) > 0; I = m['I'][keep]; mid = P[I].mean(1); I = I[(np.abs(mid[:, 0]) < c.get('sidemax', .80)) & (mid[:, 2] < c.get('nose', 1.1)) & (mid[:, 2] > c.get('tail', -9))]
        _, _, zz = raster(at, I, 3000, 1000); zz[zz < -8] = np.nan; res = []
        for u, v in L:
            px = u * s0 * (-1 if view == 'back' else 1) * K + 1500; py = 900 - v * K; box = zz[int(py) - 2:int(py) + 3, int(px) - 2:int(px) + 3]; d = np.nanmedian(box) * sg; res.append([d, v, u] if view in ('left', 'right') else [u, v, d])
        res = np.array(res); k = 0 if view in ('left', 'right') else 2; d = res[:, k]; bad = np.isnan(d); d[bad] = np.interp(np.nonzero(bad)[0], np.nonzero(~bad)[0], d[~bad]) if bad.any() else 0
        d = nd.median_filter(d, 7, mode='wrap'); res[:, k] = nd.gaussian_filter1d(d, 2, mode='wrap'); return [[round(float(q), 4) for q in p] for p in res]
    frames = dict(side=[[depth(s, curve(p)) for p in c['side']] for s in ('left', 'right')], front=depth('front', curve(F)), rear=depth('back', curve(R)))
    json.dump(frames, open(f'{out}/{name}.frames.json', 'w'))
    print(name, 'cut', int(go.sum()), 'specks', specks, 'size', np.round(P.max(0) - P.min(0), 3), 'low', round(float(P[:, 1].min()), 3), 'glass dots', int(glass.sum()))


if __name__ == '__main__': prepare(*sys.argv[1:5])

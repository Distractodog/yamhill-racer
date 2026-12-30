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
# smooth: how often the light over the skin is evened out
# blank: boxes [x0, x1, y0, y1, z0, z1] (|x|) whose picture is painted over: 'paint' = body colour, a colour, or ('not paint', colour) for all in it but the paint
CARS = {
    'yarrow': dict(stretch=1.071, lift=.09, wheels=[1.135, -1.33, .335, .338, .60],
        side=[[[.70, .893], [.62, 1.0], [.50, 1.105], [.35, 1.205], [.15, 1.285], [-.05, 1.325], [-.25, 1.337], [-.565, 1.337], [-.487, .967], [0, .937], [.45, .905]],
              [[-.588, .973], [-.668, 1.333], [-.80, 1.317], [-1.0, 1.287], [-1.10, 1.267], [-1.20, 1.225], [-1.27, 1.135], [-1.285, 1.065], [-1.24, 1.01], [-1.12, .997]]],
        front=[[0, 1.346], [.30, 1.342], [.602, 1.328], [.688, .943], [0, .942]], rear=[[0, 1.246], [.30, 1.243], [.572, 1.235], [.615, .985], [0, .984]], ends=[-1.20, .15],
        blank=[[0, .52, .625, .69, -2.1, -1.7, 'paint']]),
    'drifter': dict(stretch=1.065, lift=.215, wheels=[1.59, -1.37, .302, .300, .665], smooth=3, after=lambda rgb, c: (under(rgb, c, .385, [.44, .64, -2.15]), lenses(rgb, c, [.47, .70], .610, .072)), sidex=.55, sidemax=.90, even=True, nose=1.05, rearup=-.2,
        side=[[[.56, .945], [.268, 1.265], [.217, 1.282], [-.517, 1.257], [-.497, .9375]],
              [[-.541, 1.255], [-.809, 1.221], [-.954, 1.177], [-.944, 1.157], [-.829, 1.02], [-.748, .964], [-.668, .9395], [-.517, .9375]]],
        front=[[0, 1.3425], [.4, 1.328], [.675, 1.298], [.745, 1.005], [.35, 1.062], [0, 1.063]], rear=[[0, 1.3086], [.607, 1.262], [.616, 1.125], [0, 1.18]], ends=[-.95, .25],
        blank=[[0, .165, .30, .382, 2.2, 9, (22, 23, 25)], [0, .218, .375, .545, -9, -2.2, (222, 224, 226)], [.79, .96, .50, .67, 2.1, 2.6, ('not paint', (186, 98, 24))]]),
    'talon': dict(stretch=1.038, lift=.10, wheels=[1.395, -1.302, .34, .362, .69], smooth=5, after=lambda rgb, c: lit_bars(rgb, c), sidex=.55, sidemax=.92, even=True, nose=1.05, rearup=-.2,
        side=[[[.33, .93], [.33, 1.07], [.10, 1.20], [-.10, 1.25], [-.42, 1.265], [-.80, 1.23], [-1.10, 1.15], [-1.23, 1.12], [-1.0, 1.03], [-.55, .955]]],
        front=[[0, 1.30], [.45, 1.292], [.68, 1.262], [.815, .985], [.42, 1.035], [.30, 1.0], [0, .998]], rear=[[0, 1.295], [.60, 1.265], [.595, 1.09], [.55, 1.07], [0, 1.065]], ends=[-1.0, .25],
        blank=[[.7, 1.1, .665, .735, .77, 1.09, 'paint'], [0, .06, .54, .62, 2.1, 9, (20, 21, 22)], [0, .05, .87, .94, -9, -1.9, 'paint'], [0, .27, .21, .345, -9, -1.9, (22, 23, 24)]]),
    # already packed (assets/cars): only their windows, for the cabins (inside_prep.py)
    'comet': dict(sidex=.45, sidemax=.70, nose=1.0, tail=-1.32,
        side=[[[.60, .762], [.255, .985], [.14, 1.018], [-.20, 1.012], [-.345, .985], [-.29, .800], [0, .757], [.38, .745]]],
        front=[[0, 1.082], [.20, 1.080], [.452, 1.052], [.545, .900], [.622, .780], [.35, .752], [0, .744]], rear=[[0, 1.045], [.19, 1.045], [.19, .915], [0, .910]], ends=[-.60, .30]),
    'nomad': dict(sidex=.5, sidemax=.86, nose=1.12, tail=-.34,
        side=[[[.545, 1.080], [.485, 1.385], [.42, 1.462], [.30, 1.488], [-.02, 1.492], [-.205, 1.500], [-.165, 1.135], [.10, 1.130], [.36, 1.082]]],
        front=[[0, 1.528], [.30, 1.525], [.553, 1.510], [.668, 1.175], [.35, 1.213], [0, 1.216]], rear=[[0, 1.490], [.40, 1.480], [.44, 1.240], [0, 1.230]], ends=[-.9, .40]),
    'halcyon': dict(sidex=.25, sidemax=.62, nose=1.25, tail=-.9,
        side=[[[.400, .655], [.318, .868], [-.190, .876], [-.228, .800], [-.205, .690], [0, .668]]],
        front=[[0, .925], [.20, .921], [.31, .895], [.390, .780], [.437, .668], [.25, .642], [0, .636]], rear=[[0, .80], [.10, .80], [.10, .72], [0, .72]], ends=[-.50, .50]),
}


def lenses(rgb, c, xs, y0, r):
    """round headlights: fluted glass over a bright reflector"""
    for x0 in xs:
        d = np.hypot(c['ax'] - x0, c['y'] - y0); q = c['on'] & (d < r) & (c['z'] > 2); v = 196 + 26 * np.cos(c['ax'][q] * 2 * np.pi / .0105) - 46 * (d[q] / r) ** 2 + 34 * (d[q] < r * .34); rgb[q] = np.stack([v, v * 1.005, v * 1.01], -1)


def lit_bars(rgb, c):
    """the modern headlight: a dark housing with three slanting bars and a small round lens"""
    x, y = c['ax'], c['y']; mid = .640 + (x - .62) * .075; q = c['on'] & ~c['nd'].binary_dilation(c['green'], iterations=2) & (x > .635) & (x < .915) & (np.abs(y - mid) < .034) & (c['z'] > 1.8); rgb[q] = (40, 43, 47); lean = x + (y - mid) * .25
    for x0 in (.755, .805, .855): rgb[q & (np.abs(lean - x0) < .0085) & (np.abs(y - mid) < .024)] = (236, 238, 240)
    d = np.hypot(x - .69, y - mid); rgb[q & (d < .023)] = (120, 126, 132); rgb[q & (d < .017)] = (226, 230, 234)


def evened(P, N, I, times):
    """softer light over the skin: each place takes the mean direction of its neighbours that look nearly the same way"""
    key, of = np.unique(np.round(P, 4), axis=0, return_inverse=True); of = of.reshape(-1); e = of[np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]])]; e = np.concatenate([e, e[:, ::-1]]); M = np.zeros((len(key), 3)); np.add.at(M, of, N); unit = lambda v: v / np.maximum(1e-9, np.linalg.norm(v, axis=1))[:, None]; M = unit(M)
    for _ in range(times): near = (M[e[:, 0]] * M[e[:, 1]]).sum(1) > .90; S = M * 1.; np.add.at(S, e[near, 0], M[e[near, 1]] * .7); M = unit(S)
    keep = (N * M[of]).sum(1) > .85; return np.where(keep[:, None], M[of], N)


def under(rgb, c, top, pipes):
    """what hangs below the bumpers is dark; the pipes [|x| from, to, z behind] keep their metal"""
    x0, x1, z = pipes; grey = (np.ptp(rgb, -1) < 26) & (rgb.max(-1) < 175); q = c['on'] & grey & (c['y'] < top) & ~((c['ax'] > x0) & (c['ax'] < x1) & (c['z'] < z)); rgb[q] *= .30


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


def outlines(c, m):
    """the windows' outlines on the body: from straight ahead of each window, at the depth of the skin"""
    K = 500; P = m['P']; both = lambda h: h + [[-a, b] for a, b in h[-2:0:-1]]; F, R = both(c['front']), both(c['rear']); look = dict(left=(-2, 1, 0, 1), right=(2, 1, 0, -1), front=(0, 1, 2, 1), back=(0, 1, 2, -1))
    def depth(view, L):
        k0, k1, kd, sg = look[view]; s0 = -1 if view == 'left' else 1; a0 = P[:, abs(k0)] * s0 * (-1 if view == 'back' else 1); at = np.stack([a0 * K + 1500, 900 - P[:, k1] * K, P[:, kd] * sg], 1)
        keep = np.linalg.norm(np.cross(P[m['I'][:, 1]] - P[m['I'][:, 0]], P[m['I'][:, 2]] - P[m['I'][:, 0]]), axis=1) > 0; I = m['I'][keep]; mid = P[I].mean(1); I = I[(np.abs(mid[:, 0]) < c.get('sidemax', .80)) & (mid[:, 2] < c.get('nose', 1.1)) & (mid[:, 2] > c.get('tail', -9))]
        _, _, zz = raster(at, I, 3000, 1000); zz[zz < -8] = np.nan; res = []
        for u, v in L:
            px = u * s0 * (-1 if view == 'back' else 1) * K + 1500; py = 900 - v * K; box = zz[int(py) - 2:int(py) + 3, int(px) - 2:int(px) + 3]; d = np.nanmedian(box) * sg; res.append([d, v, u] if view in ('left', 'right') else [u, v, d])
        res = np.array(res); k = 0 if view in ('left', 'right') else 2; d = res[:, k]; bad = np.isnan(d); d[bad] = np.interp(np.nonzero(bad)[0], np.nonzero(~bad)[0], d[~bad]) if bad.any() else 0
        d = nd.median_filter(d, 7, mode='wrap'); res[:, k] = nd.gaussian_filter1d(d, 2, mode='wrap'); return [[round(float(q), 4) for q in p] for p in res]
    return dict(side=[[depth(s, curve(p)) for p in c['side']] for s in ('left', 'right')], front=depth('front', curve(F)), rear=depth('back', curve(R)))


def prepare(name, src, out, larger=None):
    c = CARS[name]; m = load(src)
    if larger: m['img'] = Image.open(larger).convert('RGB')
    P, N = m['P'], m['N']; P = P * [1, c['stretch'], 1] + [0, c['lift'], 0]; N = N / [1, c['stretch'], 1]; m['P'], m['N'] = P, N / np.maximum(1e-9, np.linalg.norm(N, axis=1))[:, None]
    if c.get('smooth'): m['N'] = evened(P, m['N'], m['I'], c['smooth'])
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
    # a pane is one even sheet: no bumps from what the pictures showed behind it
    at = np.clip((m['uv'] * SIDE).astype(int), 0, SIDE - 1); pane = nd.binary_dilation(glass, iterations=2)[at[:, 1], at[:, 0]]; P, N = m['P'], m['N']
    def even(q, k, a, b):
        i = np.nonzero(q)[0]
        if len(i) < 30: return
        u, v = P[i, a], P[i, b]; A = lambda u, v: np.stack([u * 0 + 1, u, v, u * u, u * v, v * v, u ** 4, u * u * v], 1); f = P[i, k]; ok = np.ones(len(i), bool)
        for _ in range(4): w = np.linalg.lstsq(A(u[ok], v[ok]), f[ok], rcond=None)[0]; off = f - A(u, v) @ w; ok = np.abs(off) < max(.004, 1.5 * off[ok].std())
        P[i, k] -= np.where(np.abs(off) < .12, off, 0) * .9; n = np.zeros((len(i), 3)); sg = np.sign(np.median(N[i, k])); n[:, k] = 1; n[:, a] = -(w[1] + 2 * w[3] * u + w[4] * v + 4 * w[6] * u ** 3 + 2 * w[7] * u * v); n[:, b] = -(w[2] + w[4] * u + 2 * w[5] * v + w[7] * u * u); n *= sg / np.linalg.norm(n, axis=1)[:, None]; N[i] = np.where((np.abs(off) < .12)[:, None], n, N[i])
    if c.get('even'):
        even(pane & (P[:, 2] > hi) & (np.abs(N[:, 0]) < .8), 2, 0, 1); even(pane & (P[:, 2] < lo) & (np.abs(N[:, 0]) < .8) & (np.abs(P[:, 0]) < .64), 2, 0, 1)
        for sg in (1, -1): even(pane & (N[:, 0] * sg > .6) & (P[:, 0] * sg > c.get('sidex', .5)), 0, 2, 1)
    # stray specks on the paint, and what is asked for
    bad = np.zeros_like(on)
    for x0, x1, y0, y1, z0, z1, how in c['blank']:
        q = on & (ax >= x0) & (ax <= x1) & (y >= y0) & (y <= y1) & (z >= z0) & (z <= z1)
        if how == 'paint': bad |= q & ~(nd.binary_erosion(green, iterations=2))
        elif how[0] == 'not paint': rgb[q & ~nd.binary_dilation(green, iterations=1)] = how[1]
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
    frames = outlines(c, m)
    json.dump(frames, open(f'{out}/{name}.frames.json', 'w'))
    print(name, 'cut', int(go.sum()), 'specks', specks, 'size', np.round(P.max(0) - P.min(0), 3), 'low', round(float(P[:, 1].min()), 3), 'glass dots', int(glass.sum()))


if __name__ == '__main__': prepare(*sys.argv[1:5])

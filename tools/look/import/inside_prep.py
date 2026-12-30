"""Gets the inside of a car ready for inside.mjs: dash, steering wheel and seat (made from pictures, not to scale) are turned,
brought to size and set in their place in the car; stray marks in their pictures are painted over; and a lining for roof
and pillars is taken from the car's own body, with its windows cut out.
  python inside_prep.py <name in INSIDE> <folder of the parts> <folder with larger pictures> <folder of the prepared bodies> <out folder>
Places are in the car's own space: metres, +x its left, +z forward, the road at y = 0. A part's own space (for `drop`,
`paint` and the knots) is after `turn` and `wide`: x from its middle, y from its foot, z from its near side."""
import base64, io, json, os, re, struct, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
import picturecar_prep as car

# parts: src: file. turn: it looks the other way. wide: its width brought to this. x, y, z: knots [own place, place in the car]
#   back: [|x|, how far forward it may reach there]; keep: how far under the body's skin it stays
#   drop: boxes [x0, x1, y0, y1, z0, z1] that go. paint: [box, colour or 'near'] painted over. calm: how much brighter or darker than its surroundings a dot may be
#   soft: dots darker than this are evened out a little (grain that costs a lot of file)
#   tone: [share, power] of its brightness. side: size of its picture. count: triangles
# lining: skin of the roof and pillars, `thick` inside the body, from z to z
INSIDE = {
    'rally': dict(body='yarrow', lining=dict(z=[-1.62, 1.0], thick=.018, belt=.93, axis=.72, over=[-.02, .03]),
        dash=dict(src='dash', turn=True, wide=1.5, x=[[-.75, -.70], [.75, .70]], y=[[0, .42], [.30, .825], [.57, 1.082]], z=[[0, .17], [.42, .56], [.60, .70], [1.16, .93]], back=[[0, .945], [.40, .915], [.60, .80], [.72, .70]], keep=.012,
            calm=[[-.8, .8, .27, .6, .3, 1.2], 1.28], paint=[[[.313, .449, .409, .482, .3, .6], (150, 158, 148)]], side=2048, count=10500, tone=[1, .72], soft=[28, 1.1], quality=70),
        wheel=dict(src='rwheel', turn=True, wide=.36, centre=[0, .18], calm=[[-1, 1, -1, 1, -1, 1], 1.5], side=1024, count=6000, tone=[1, .78], quality=84),
        seat=dict(src='seat', turn=False, wide=.56, side=1024, count=4300, calm=[[-1, 1, -1, 1, -1, 1], 1.35], tone=[1, .88], quality=80)),
    # (the round gauges' faces are drawn by the game, so that they show the truth: their pictures go dark)
    'classic': dict(body='drifter', lining=dict(z=[-1.75, 1.0], thick=.020, belt=.95, axis=.74, over=[-.02, .03]),
        dash=dict(src='c-dash', turn=True, wide=1.5, x=[[-.75, -.752], [.75, .752]], y=[[0, .69], [.34, 1.040]], z=[[0, .545], [.10, .635], [1.45, .90]], back=[[0, .875], [.40, .865], [.60, .80], [.76, .71]], keep=.012, **{'from': .64},
            after=lambda *a: dials(*a, [[.585, .225], [.45, .225], [.315, .225], [.18, .225]], .043, 1.42), side=2048, count=9000, quality=78),
        wheel=dict(src='c-swheel', turn=True, wide=.385, level=True, centre=[0, .201], calm=[[-1, 1, -1, 1, -1, 1], 1.6], after=lambda *a: dials(*a, [], 0, 1.28), side=1024, count=7200, quality=84),
        seat=dict(src='c-seat', turn=False, wide=.57, side=1024, count=4300, after=lambda *a: dials(*a, [], 0, 1.28), quality=82)),
    'muscle': dict(body='talon', lining=dict(z=[-1.80, .85], thick=.020, belt=.95, axis=.74, over=[-.02, .03]),
        dash=dict(src='m-dash', turn=True, wide=1.52, x=[[-.76, -.775], [.76, .775]], y=[[0, .33], [.33, .50], [.45, .62], [.71, .880], [.80, .955], [.95, 1.000]], z=[[0, -.13], [.22, .465], [.92, .74]], drop=[[-.06, .06, .285, .47, -.1, .203]], back=[[0, .755], [.40, .745], [.60, .68], [.78, .56]], keep=.012,
            after=lambda *a: dials(*a, [[.52, .71], [.255, .71]], .057, 1.30), side=2048, count=11500, quality=76),
        wheel=dict(src='m-swheel', turn=True, wide=.37, level=True, centre=[0, .185], after=lambda *a: dials(*a, [], 0, 1.28), side=1024, count=5600, quality=84),
        seat=dict(src='m-seat', turn=False, wide=.56, side=1024, count=4300, after=lambda *a: dials(*a, [], 0, 1.28), quality=82)),
    'sports': dict(body='comet', lining=dict(z=[-.66, .92], thick=.018, belt=.78, axis=.60, over=[-.02, .03]),
        dash=dict(src='s-dash', turn=True, wide=1.5, x=[[-.75, -.70], [0, 0], [.295, .315], [.75, .70]], y=[[0, .145], [.39, .465], [.76, .765], [.82, .820]], z=[[0, .08], [.45, .455], [1.6, .90]], drop=[[-.12, .12, -.01, .47, .62, 9]], back=[[0, .90], [.25, .87], [.45, .77], [.64, .58]], keep=.012, sane=[.66, .4],
            after=lambda *a: dials(*a, [], 0, 1.25), side=2048, count=12500, quality=76),
        wheel=dict(src='s-swheel', turn=True, wide=.350, level=True, centre=[0, .163], after=lambda *a: dials(*a, [], 0, 1.25), side=1024, count=5600, quality=84),
        seat=dict(src='s-seat', turn=False, wide=.48, side=1024, count=4300, after=lambda *a: dials(*a, [], 0, 1.28), quality=82)),
    'truck': dict(body='nomad', lining=dict(z=[-.285, 1.0], thick=.020, belt=1.10, axis=.95, over=[-.02, .03]),
        dash=dict(src='n-dash', turn=True, wide=1.5, x=[[-.75, -.70], [0, 0], [.335, .36], [.75, .70]], y=[[0, .60], [.41, 1.015], [.60, 1.205]], z=[[0, .46], [.22, .72], [2.25, .98]], back=[[0, .96], [.35, .94], [.5, .88], [.63, .80], [.70, .72]], keep=.012, sane=[1.05, .55], **{'from': .74},
            after=lambda *a: dials(*a, [], 0, 1.15), side=2048, count=11000, quality=78),
        wheel=dict(src='n-swheel', turn=True, wide=.360, level=True, centre=[0, .180], after=lambda *a: dials(*a, [], 0, 1.28), side=1024, count=5600, quality=84),
        seat=dict(src='seat', turn=False, wide=.56, side=1024, count=4300, calm=[[-1, 1, -1, 1, -1, 1], 1.35], tone=[1, .88], quality=80)),
    'race': dict(body='halcyon', lining=dict(z=[-.52, 1.06], thick=.016, belt=.655, axis=.52, over=[-.02, .03]),
        dash=dict(src='h-dash', turn=True, wide=1.5, x=[[-.75, -.452], [.75, .452]], y=[[0, .432], [.27, .622], [.385, .695]], z=[[0, .50], [.2, .62], [.81, 1.04]], drop=[[-.48, -.13, .272, .6, .2, 9]], back=[[0, 1.04], [.2, .97], [.34, .80], [.42, .62], [.46, .56]], keep=.010, sane=[.56, .30], **{'from': .63},
            after=lambda *a: dials(*a, [], 0, 1.20), side=2048, count=11000, quality=74),
        wheel=dict(src='h-swheel', turn=True, wide=.285, centre=[0, .083], after=lambda *a: dials(*a, [], 0, 1.10), side=1024, count=8500, quality=86),
        seat=dict(src='h-seat', turn=False, wide=.50, side=1024, count=4300, after=lambda *a: dials(*a, [], 0, 1.28), quality=82)),
}


def dials(rgb, on, X, D, at, r, power):
    """greyish leather and plastic turn black, bright metal and wood stay; round gauges at [x, y] of radius r go dark"""
    hi = np.clip(rgb.max(-1, keepdims=True), 1, 255) / 255; rgb = rgb * hi ** (power - 1)
    for x, y in at: q = on & (np.hypot(X[..., 0] - x, X[..., 1] - y) < r) & (X[..., 2] < .5); rgb[q] = (13, 14, 15)
    return rgb


def load(path):
    return car.load(path) if path.endswith('.js') else packed(path)


def packed(path):
    """a car as picturecar.mjs has packed it: its near level"""
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[4:8])[0]; h = json.loads(b[8:8 + n]); at = [8 + n + v for v in h['at']]; c = h['corners']
    q = np.frombuffer(b, '<u2', c * 3, at[0]).reshape(-1, 3); lo, hi = np.array(h['lo']), np.array(h['hi']); uv = np.frombuffer(b, '<u2', c * 2, at[1]).reshape(-1, 2) / 65535.; N = np.frombuffer(b, 'i1', c * 4, at[2]).reshape(-1, 4)[:, :3] / 127.
    I = np.frombuffer(b, '<u2' if h['wide'] == 2 else '<u4', h['levels'][0], at[3]).reshape(-1, 3).astype(int); return dict(P=lo + (hi - lo) * q / 65535., N=N, uv=uv, I=I, img=Image.open(io.BytesIO(b[at[4]:at[4] + h['picture']])))


def within(X, b): return (X[..., 0] >= b[0]) & (X[..., 0] <= b[1]) & (X[..., 1] >= b[2]) & (X[..., 1] <= b[3]) & (X[..., 2] >= b[4]) & (X[..., 2] <= b[5])


def knots(v, K):
    """an even way through the knots, straight on beyond them; also its slope"""
    K = np.array(K, float); s = np.diff(K[:, 1]) / np.diff(K[:, 0]); i = np.clip(np.searchsorted(K[:, 0], v) - 1, 0, len(s) - 1); return K[i, 1] + (v - K[i, 0]) * s[i], s[i]


def skin(body):
    """height of the body's skin over [x, z] and its half width at [z, y], 1 cm apart"""
    P, I = body['P'], body['I']; mid = np.abs(P[I].mean(1)[:, 0]); I = I[mid < .86]
    top = car.raster(np.stack([P[:, 0] * 100 + 110, P[:, 2] * 100 + 260, P[:, 1]], 1), I, 220, 520)[2]; far = car.raster(np.stack([P[:, 2] * 100 + 260, P[:, 1] * 100, P[:, 0]], 1), I, 520, 180)[2]; return top, far


def unseen(P, N, I, eyes):
    """without the faces that nobody at `eyes` can see: they look away from all of them"""
    a, b, d = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]; f = np.cross(b - a, d - a); f *= np.sign((f * N[I].sum(1)).sum(1))[:, None]; f /= np.maximum(1e-12, np.linalg.norm(f, axis=1))[:, None]; seen = np.zeros(len(I), bool)
    for e in eyes: to = np.array(e) - (a + b + d) / 3; seen |= (f * to).sum(1) / np.linalg.norm(to, axis=1) > -.05
    print('  hidden faces:', int((~seen).sum()), 'of', len(I)); return I[seen]


def place(c, parts, larger, limits):
    m = car.load(f"{parts}/car_{c['src']}.js"); big = f"{larger}/tex_{c['src']}.png"
    if os.path.exists(big): m['img'] = Image.open(big).convert('RGB')
    P, N, I = m['P'], m['N'], m['I']; lo, hi = P.min(0), P.max(0); k = c['wide'] / (hi[0] - lo[0]); s = np.array([-1, 1, -1] if c['turn'] else [1, 1, 1])
    P = (P - [(lo[0] + hi[0]) / 2, lo[1], hi[2] if c['turn'] else lo[2]]) * k * s; N = N * s
    if c.get('level'):      # a wheel that leans in its file: its own plane is found and stood up
        f = P[np.hypot(P[:, 0], P[:, 1] - np.ptp(P[:, 1]) / 2) > c['wide'] * .40]; mid = f.mean(0); n = np.linalg.svd(f - mid, full_matrices=False)[2][2]; n = n * np.sign(n[2]); up = np.array([0, 1., 0]) - n * n[1]; up /= np.linalg.norm(up); R = np.stack([np.cross(up, n), up, n]); P = (P - mid) @ R.T; N = N @ R.T
        lo, hi = P.min(0), P.max(0); q = c['wide'] / (hi[0] - lo[0]); P = (P - [(lo[0] + hi[0]) / 2, lo[1], lo[2]]) * q
    for b in c.get('drop', []): I = I[~within(P[I].mean(1), b)]
    m.update(P=P, N=N, I=I); on, X, D = car.surface(m, 2048); rgb = np.asarray(m['img'].resize((2048, 2048), Image.LANCZOS)).astype(np.float32); bad = np.zeros_like(on)
    for b, how in c.get('paint', []):
        q = on & within(X, b)
        if how == 'near': bad |= q
        else: rgb[q] = how
    for b, most in [c['calm']] if 'calm' in c else []:
        w = nd.gaussian_filter(on.astype(np.float32), 9) + 1e-6; L = rgb.max(-1); soft = nd.gaussian_filter(np.where(on, nd.median_filter(L, 13), 0), 9) / w; q = on & within(X, b) & (L > soft * most) & (soft < 90); rgb[q] *= (soft * most / np.maximum(L, 1))[q][:, None]
    if 'soft' in c: w = nd.gaussian_filter(on.astype(np.float32), c['soft'][1])[..., None] + 1e-6; mild = np.stack([nd.gaussian_filter(rgb[..., k] * on, c['soft'][1]) for k in range(3)], -1) / w; rgb = np.where((mild.max(-1) < c['soft'][0])[..., None], rgb * .5 + mild * .5, rgb)
    if bad.any(): rgb = np.where(bad[..., None], car.filled(rgb, bad, on & ~bad), rgb)
    if 'tone' in c: hi = np.clip(rgb.max(-1, keepdims=True), 1, 255) / 255; rgb = rgb * c['tone'][0] * hi ** (c['tone'][1] - 1)
    if 'after' in c: rgb = c['after'](rgb, on, X, D)
    near = nd.distance_transform_edt(~on, return_distances=False, return_indices=True); rgb = np.clip(rgb[near[0], near[1]], 0, 255).astype(np.uint8); pic = Image.fromarray(rgb).resize((c['side'],) * 2, Image.LANCZOS)
    if 'centre' in c:       # (the middle of its rim lies in its own plane: there the hands close round it)
        P = P - [*c['centre'], 0]; r = np.abs(P[:, 0]) > c['wide'] * .44; P[:, 2] -= (P[r, 2].min() + P[r, 2].max()) / 2
    if 'x' in c:
        slope = np.ones_like(P); Q = P.copy()
        for j, a in enumerate('xyz'): Q[:, j], slope[:, j] = knots(P[:, j], c[a])
        N = N / slope; ax = np.abs(Q[:, 0]); z0 = c.get('from', .5); far = max(b for _, b in c['back']); lim = np.interp(ax, *zip(*c['back'])); t = Q[:, 2] > z0; Q[t, 2] = z0 + (Q[t, 2] - z0) * ((lim - z0) / (far - z0))[t]
        top, wide = limits; at = lambda M, a, b: nd.map_coordinates(M, [a - .5, b - .5], order=1, mode='nearest'); h = at(top, Q[:, 2] * 100 + 260, Q[:, 0] * 100 + 110) - c['keep']; w = at(wide, Q[:, 1] * 100, Q[:, 2] * 100 + 260) - c['keep']; over = (h > c.get('sane', [.85, .6])[0]) & (Q[:, 1] > h); aside = (w > c.get('sane', [.85, .6])[1]) & (ax > w); print('  under the skin:', int(over.sum()), 'beside:', int(aside.sum()), 'of', len(Q)); Q[over, 1] = h[over]; Q[aside, 0] = np.sign(Q[aside, 0]) * w[aside]; P = Q
        I = unseen(P, N, I, ((.45, 1.32, -.35), (-.45, 1.32, -.35), (.4, .8, -.3), (-.4, .8, -.3), (0, 1.0, -.5)))
    if c['src'].endswith('seat'): I = unseen(P, N, I, [(x, y, z) for x in (-.8, 0, .8) for y in (.72, .95) for z in (.25, .6)])
    N = N / np.maximum(1e-9, np.linalg.norm(N, axis=1))[:, None]; use = np.unique(I); new = np.zeros(len(P), int); new[use] = np.arange(len(use)); return P[use], N[use], m['uv'][use], new[I], pic


def signed(poly, a, b):
    """distance to the outline, > 0 inside"""
    d = np.full(a.shape, 9.); n = len(poly)
    for i in range(n):
        p, q = np.array(poly[i]), np.array(poly[(i + 1) % n]); e = q - p; t = np.clip(((a - p[0]) * e[0] + (b - p[1]) * e[1]) / (e @ e + 1e-12), 0, 1); d = np.minimum(d, np.hypot(a - p[0] - t * e[0], b - p[1] - t * e[1]))
    return np.where(car.inside(poly, a, b), d, -d)


def lining(c, w, body):
    """seen from a line along the car's middle: the skin all round it, on an even net of angles and places along the car"""
    P, I = body['P'], body['I']; ax, z0, z1 = c['axis'], *c['z']; mid = P[I].mean(1); I = I[(np.abs(mid[:, 0]) < w.get('sidemax', .80)) & (mid[:, 1] < c.get('top', 9))]; A, Z = 240, round((z1 - z0) / .012); lo, hi = c['over']; full = np.pi - lo * 2; a = np.arctan2(P[:, 1] - ax, P[:, 0]); r = np.hypot(P[:, 1] - ax, P[:, 0]); a = np.where(a < -1.57, a + 2 * np.pi, a)
    ok = np.ptp(a[I], axis=1) < 1.2; _, _, R = car.raster(np.stack([(P[:, 2] - z0) / (z1 - z0) * Z, (a - lo) / full * A, r], 1), I[ok], Z, A); R[R < 0] = np.nan; seen = ~np.isnan(R)
    near = nd.distance_transform_edt(~seen, return_distances=False, return_indices=True); R = R[near[0], near[1]]; R = nd.gaussian_filter(nd.median_filter(R, 9), 1.2)
    T = lo + (np.arange(A) + .5) / A * full; z = z0 + (np.arange(Z) + .5) / Z * (z1 - z0); G = np.stack([R * np.cos(T)[:, None], ax + R * np.sin(T)[:, None], np.broadcast_to(z, (A, Z))], -1); G[..., 0] = (G[..., 0] - G[::-1, :, 0]) / 2; G[..., 1:] = (G[..., 1:] + G[::-1, :, 1:]) / 2
    n = np.cross(np.gradient(G, axis=1), np.gradient(G, axis=0)); n /= np.linalg.norm(n, axis=-1)[..., None] + 1e-9; n *= np.sign((n * (G - [0, ax, 0])).sum(-1).mean()); n = np.stack([nd.gaussian_filter(n[..., k], 3) for k in range(3)], -1); n /= np.linalg.norm(n, axis=-1)[..., None]
    both = lambda h: h + [[-p, q] for p, q in h[-2:0:-1]]; e = w['ends']; sx = np.abs(G[..., 0]); f = np.full((A, Z), -9.)
    for p in w['side']: f = np.where(sx > w.get('sidex', .5), np.maximum(f, signed(car.curve(p), G[..., 2], G[..., 1])), f)
    f = np.where(G[..., 2] > e[1], np.maximum(f, signed(car.curve(both(w['front'])), G[..., 0], G[..., 1])), f); f = np.where(G[..., 2] < e[0], np.maximum(f, signed(car.curve(both(w['rear'])), G[..., 0], G[..., 1])), f)
    # below the windows the door's own top (carinside.js sill) takes over
    low = np.array(sorted(tuple(p) for q in w['side'] for p in car.curve(q))); hull = []
    for p in low:
        while len(hull) > 1 and (hull[-1][0] - hull[-2][0]) * (p[1] - hull[-2][1]) - (hull[-1][1] - hull[-2][1]) * (p[0] - hull[-2][0]) <= 0: hull.pop()
        hull.append(p)
    zz = low[:, 0]; down = np.interp(G[..., 2], [p[0] for p in hull], [p[1] for p in hull])
    f = np.where((sx > w.get('sidex', .5)) & (G[..., 2] > zz.min() + .06) & (G[..., 2] < zz.max() - .005), np.maximum(f, np.minimum(down - .008 - G[..., 1], G[..., 2] - zz.min() - .06)), f)
    S = G - n * c['thick']; top = np.array([max(q[1] for q in p) for p in w['side']]).max(); V = S.reshape(-1, 3); F = f.reshape(-1); M = -n.reshape(-1, 3); pts, nor, tri, seenup = list(V), list(M), [], {}
    def cross(i, j):
        k = (min(i, j), max(i, j))
        if k not in seenup: t = F[i] / (F[i] - F[j]); seenup[k] = len(pts); pts.append(V[i] + (V[j] - V[i]) * t); nor.append(M[i] + (M[j] - M[i]) * t)
        return seenup[k]
    for i in range(A - 1):
        for j in range(Z - 1):
            a, b, d, g = i * Z + j, i * Z + j + 1, (i + 1) * Z + j + 1, (i + 1) * Z + j
            for t in ((a, b, d), (a, d, g)):
                on = [q for q in t if F[q] <= 0]
                if len(on) == 3: tri.append(t); continue
                if not on: continue
                r = []
                for x, y in zip(t, t[1:] + t[:1]):
                    if F[x] <= 0: r.append(x)
                    if (F[x] <= 0) != (F[y] <= 0): r.append(cross(x, y))
                tri += [(r[0], r[k], r[k + 1]) for k in range(1, len(r) - 1)]
    pts, nor, tri = np.array(pts), np.array(nor), np.array(tri); q = np.cross(pts[tri[:, 1]] - pts[tri[:, 0]], pts[tri[:, 2]] - pts[tri[:, 0]]); turn = (q * nor[tri[:, 0]]).sum(1) < 0; tri[turn] = tri[turn][:, [0, 2, 1]]
    h = pts[tri].mean(1); tag = np.where(h[:, 1] > top - .035, 0, np.where(h[:, 1] < c['belt'], 2, 1)); return pts, nor, tri, tag


def write(out, name, P, N, I, uv=None, tag=None):
    with open(f'{out}/{name}.raw', 'wb') as f:
        f.write(struct.pack('<IIII', len(P), len(I), uv is not None, tag is not None)); f.write(P.astype('<f4').tobytes()); f.write(N.astype('<f4').tobytes()); f.write(I.astype('<u4').tobytes())
        if uv is not None: f.write(uv.astype('<f4').tobytes())
        if tag is not None: f.write(tag.astype('u1').tobytes())


if __name__ == '__main__':
    name, parts, larger, bodies, out = sys.argv[1:6]; only = sys.argv[6:]; c = INSIDE[name]; os.makedirs(f'{out}/{name}', exist_ok=True); out = f'{out}/{name}'; w = car.CARS[c['body']]; f = f"{bodies}/{c['body']}.js"; body = load(f if os.path.exists(f) else f"{bodies}/{c['body']}.bin"); limits = skin(body)
    for p in ('dash', 'wheel', 'seat'):
        if p in c and (not only or p in only): P, N, uv, I, pic = place(c[p], parts, larger, limits); write(out, p, P, N, I, uv); pic.save(f'{out}/{p}.png'); subprocess.run(['cwebp', '-quiet', '-q', str(c[p].get('quality', 74)), '-m', '6', f'{out}/{p}.png', '-o', f'{out}/{p}.webp'], check=True); print(p, len(I), P.min(0).round(3), P.max(0).round(3), os.path.getsize(f'{out}/{p}.webp'))
    if not only or 'lining' in only: P, N, I, tag = lining(c['lining'], w, body); write(out, 'lining', P, N, I, None, tag); print('lining', len(I), np.bincount(tag))
    json.dump({k: c[k]['count'] for k in ('dash', 'wheel', 'seat') if k in c}, open(f'{out}/counts.json', 'w'))

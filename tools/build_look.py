"""The detailed look's shared surfaces (game/assets/look): 2K pictures from Poly Haven (CC0) -> small tiling sets.

  python tools/build_look.py <folder with <name>_diff.jpg, <name>_nor.jpg, <name>_disp.jpg>

Per surface: <n>c.webp, its colour with the large light and dark areas taken out and the mean brought to one value (the
game multiplies it into the map's own colours), and <n>n.webp, one grey picture with the normal's x, y and the height
under each other (grey keeps them sharp). marks.webp is made here from nothing: cracks (r), soft noise (g), blotches (b).
"""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

# order = the layer numbers in game/src/look/surfaces.js; how much of the large-scale light and dark to take out
SURFACES = [('leafy_grass', .85), ('withered_grass', .9), ('farm_soil', .8), ('forest_leaves_03', .8), ('gravel_floor_02', .9), ('rock_face_03', .6),
            ('asphalt_04', .9), ('stony_dirt_path', .85), ('concrete_floor_worn_001', .8), ('red_brick_03', .7), ('white_stucco_02', .85), ('grey_roof_01', .8)]
N, MEAN = 1024, .25
src, out = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'game', 'assets', 'look')
os.makedirs(out, exist_ok=True)


def load(name, kind, mode):
    im = Image.open(os.path.join(src, f'{name}_{kind}.jpg'))
    if im.mode.startswith('I'): im = im.point(lambda v: v / 256)
    return np.asarray(im.convert(mode).resize((N, N), Image.LANCZOS), np.float32) / 255


def save(a, name, q):
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(out, name), quality=q, method=6)


for i, (name, flat) in enumerate(SURFACES):
    c = load(name, 'diff', 'RGB') ** 2.2
    lum = c @ np.array([.2126, .7152, .0722], np.float32)
    wide = gaussian_filter(lum, N / 9, mode='wrap')
    c *= ((lum.mean() / np.maximum(wide, 1e-3)) ** flat)[..., None]
    c *= MEAN / c.reshape(-1, 3).mean(0)                       # every channel to the same mean: a neutral multiplier
    save(np.clip(c, 0, 1) ** (1 / 2.2), f'{i}c.webp', 82)
    n, h = load(name, 'nor', 'RGB'), load(name, 'disp', 'L')
    h = h - gaussian_filter(h, N / 6, mode='wrap') * .7
    lo, hi = np.percentile(h, [1, 99]); h = (h - lo) / max(hi - lo, 1e-3)
    save(np.concatenate([n[..., 0], n[..., 1], h]), f'{i}n.webp', 78)

# ---- marks
rng = np.random.default_rng(7)


def fbm(first, octaves, gain=.5):
    f = np.fft.fftfreq(N) * N; r = np.hypot(*np.meshgrid(f, f)); total = np.zeros((N, N))
    for o in range(octaves):
        k = first * 2 ** o; band = np.exp(-((r - k) / (k * .45)) ** 2)
        a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * band).real; total += a / a.std() * gain ** o
    return total / total.std()


def at(a, x, y): return a[y.astype(int) % N, x.astype(int) % N]


yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
wx, wy = xx + fbm(5, 5) * 16, yy + fbm(5, 5) * 16
# cracks: borders of warped cells, thick and thin, kept only here and there
cracks = np.zeros((N, N))
for cells, width, keep in ((22, 2.2, .35), (70, 1.5, .8)):
    p = rng.random((cells, 2)) * N; d1 = np.full((N, N), 1e9); d2 = d1.copy()
    for px, py in p:
        dx = np.abs(wx - px) % N; dy = np.abs(wy - py) % N
        d = np.hypot(np.minimum(dx, N - dx), np.minimum(dy, N - dy)); near = d < d1
        d2 = np.where(near, d1, np.minimum(d2, d)); d1 = np.where(near, d, d1)
    line = np.exp(-((d2 - d1) / width) ** 2)
    cracks = np.maximum(cracks, line * np.clip((fbm(4, 3) - keep) * 2.5, 0, 1))
noise = np.clip(fbm(3, 6, .55) * .17 + .5, 0, 1)
blotch = np.clip(fbm(8, 4, .6) * .2 + .5, 0, 1)
save(np.stack([cracks, noise, blotch], -1), 'marks.webp', 84)
total = sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out))
print(f'{total / 1e6:.1f} MB')

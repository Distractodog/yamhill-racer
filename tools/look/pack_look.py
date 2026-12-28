# Packs the cards (bake_cards.mjs) and bark scans into the pictures the game loads:
#   python tools/look/pack_look.py <folder with raw/ and cards/> game/assets/look
# leaves.webp colour, leaves-n.webp normal (r, g), leaves-a.webp cover: 512 px layers below each other, in LAYERS' order.
# bark.webp, bark-n.webp: the same for bark, which tiles. Colours are set to each kind's TARGET, so seasons and land agree.
import sys, numpy as np
from multiprocessing import Pool
from PIL import Image
from scipy import ndimage
src, out = sys.argv[1:3]; N = 512
TARGET = dict(firA=(66,88,48), firB=(62,86,50), cedar=(64,92,46), oak=(92,112,54), maple=(88,118,50), alder=(84,112,58), poplar=(98,128,60),
              twigA=(98,88,78), twigB=(112,103,94), bush=(76,100,50), grass=(104,118,62), tall=(118,124,70), dry=(158,140,92), fern=(74,104,46))
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - .055)
def shrink(rgb, a, n):                     # colour counts only where there is something
    k = a.shape[0] // n; b = a.reshape(n, k, n, k).mean((1, 3)); w = (rgb * a[..., None]).reshape(n, k, n, k, 3).mean((1, 3))
    return w / np.maximum(b, 1e-4)[..., None], b
def spread(rgb, a):                        # the nearest leaf's colour under what is cut away, so no edge turns dark
    i = ndimage.distance_transform_edt(a < .35, return_distances=False, return_indices=True); return rgb[tuple(i)]
def card(name):
    if name == 'fern':
        im = np.asarray(Image.open(f'{src}/raw/fern_02/textures/fern_02_diff_1k.jpg').convert('RGB'), float) / 255
        al = np.asarray(Image.open(f'{src}/raw/fern_02/alpha.png').convert('L'), float) / 255; nm = np.asarray(Image.open(f'{src}/raw/fern_02/textures/fern_02_nor_gl_1k.jpg').convert('RGB'), float) / 255
        cut = np.s_[8:904, 296:488]; f = lambda x, m=Image.LANCZOS: np.stack([np.asarray(Image.fromarray((x[..., k] * 255).astype(np.uint8)).resize((N, N), m), float) / 255 for k in range(3)], -1)
        a0 = al[cut]; lab, k = ndimage.label(a0 > .3); a0 = a0 * (lab == 1 + np.argmax(ndimage.sum(a0, lab, range(1, k + 1)))); a3 = f(np.repeat(a0[..., None], 3, 2)); return lin(f(im[cut])), a3[..., 0], f(nm[cut])
    b = np.fromfile(f'{src}/cards/{name}.rgba', np.uint8).reshape(2, 2048, 2048, 4)[:, ::-1] / 255.
    c, a = shrink(lin(b[0, ..., :3] / np.maximum(b[0, ..., 3:], 1e-3)), b[0, ..., 3], N); n, _ = shrink(b[1, ..., :3], b[1, ..., 3], N); return c, a, n
def leaves(name):
    c, a, n = card(name); m = (c * a[..., None]).sum((0, 1)) / a.sum(); t = lin(np.array(TARGET[name]) / 255.)
    c = c * t / m * .75 + (c.mean(-1, keepdims=True) / m.mean()) * t * .25          # the scan's own variety, a little calmer
    return srgb(np.clip(spread(c, a), 0, 1)), a, spread(n, a)
save = lambda x, f, **k: Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{out}/{f}', method=4, **k)
BARK = [('bark_brown_02', (104,88,72)), ('tree_bark_03', (122,114,100)), ('sakura_bark', (138,130,120)), ('bark_willow', (96,84,72)), ('chinese_cedar_bark', (150,140,128))]
def bark(b):
    name, t = b; g = lambda k: np.asarray(Image.open(f'{src}/raw/bark/{name}_{k}.jpg').convert('RGB').resize((N, N), Image.LANCZOS), float) / 255
    c = lin(g('diff')) * (.45 + .55 * g('ao')); t = lin(np.array(t) / 255.); m = c.mean((0, 1)); low = ndimage.gaussian_filter(c, (60, 60, 0), mode='wrap')
    c = c / low * m; return srgb(np.clip(c * t / m * .7 + c.mean(-1, keepdims=True) / m.mean() * t * .3, 0, 1)), g('nor_gl')
if __name__ == '__main__':
    with Pool(4) as pool:
        C, A, Q = zip(*pool.map(leaves, TARGET)); B, R = zip(*pool.map(bark, BARK)); print({n: round(float(a.mean()), 2) for n, a in zip(TARGET, A)})
    save(np.concatenate(C), 'leaves.webp', quality=82); save(np.concatenate(A), 'leaves-a.webp', quality=80); save(np.concatenate(Q), 'leaves-n.webp', quality=74)
    save(np.concatenate(B), 'bark.webp', quality=80); save(np.concatenate(R), 'bark-n.webp', quality=74)

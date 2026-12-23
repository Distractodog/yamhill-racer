"""Compare raw land steps before path smoothing and water/road carving."""
import gzip
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter

from heightcodec_v3 import encode

SAMPLE = '0_0 -1_0 0_-1 1_1 2_1 4_1 6_-2 9_-6 10_-6 -5_-3 -4_-6 3_-10'.split()


def land(dem, scale):
    return np.rint(gaussian_filter(np.rint(dem * scale), .7)) / scale


def measure(raw):
    for scale in (64, 32, 16, 8, 4):
        errors, size, predicted = [], 0, 0
        for tile in SAMPLE:
            dem = np.load(raw / 'tiles' / tile / 'dem.npy').astype('<f4')
            h = land(dem, scale)[8:-8, 8:-8]
            errors.append(np.abs(h - gaussian_filter(dem, .7)[8:-8, 8:-8]))
            size += len(gzip.compress(encode(h.tobytes()), mtime=0))
            q = (h * scale).astype(np.int32)
            q[:, 1:] -= q[:, :-1]
            q[1:] -= q[:-1]
            zig = ((q << 1) ^ (q >> 31)).astype('<u2')
            predicted += len(gzip.compress(zig.view('u1').reshape(-1, 2).T.tobytes(), mtime=0))
        print(1 / scale, 'mean/max m', np.mean(errors), np.max(errors),
              'float/integer gzip bytes', size, predicted, flush=True)


if __name__ == '__main__':
    measure(Path(sys.argv[1]))

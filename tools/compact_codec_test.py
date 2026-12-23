"""Cross-language fixtures for the compact terrain and seeded forest formats."""
import json
import sys
import unittest
import numpy as np
import heightcodec_v3 as heights
import treecodec_v3 as trees


def fixtures():
    rng = np.random.default_rng(17)
    h = rng.integers(-32, 65000, (17, 17)).astype('<f4')/16
    h[::4, ::5] = np.float32(.12345)
    h[3, 3] = -0.
    yield 'land', heights.encode_land(h), h.tobytes()
    tx, tz = -4, 3
    g = np.random.default_rng([7, tx+1000, tz+1000])
    g.standard_normal((256, 256))
    for name, idx in [('empty', []), ('forest', [0, 7, 8, 284, 285, 286, 287, 3215, 81795])]:
        t = np.zeros((len(idx), 4), '<f4')
        t[:, :2] = trees.grid_positions(g.bit_generator.state['state'], np.array(idx, int), tx, tz)
        t[:, 2] = np.linspace(6, 48, len(idx))
        t[::2, 3] = 1
        wire = trees.encode_grid(t.tobytes(), tx, tz)
        t[:, 2] = np.rint(t[:, 2]*4)/4
        yield name, wire, t.tobytes()


class Compact(unittest.TestCase):
    def test_round_trip(self):
        for name, wire, expected in fixtures():
            decode = heights.decode if name == 'land' else trees.decode_trees
            self.assertEqual(decode(wire), expected)
            with self.assertRaises(ValueError):
                decode(wire[:-1])
            with self.assertRaises(ValueError):
                decode(wire + b'\0')


if __name__ == '__main__':
    if len(sys.argv) == 2 and sys.argv[1] == '--fixtures':
        print(json.dumps([(k, w.hex(), e.hex()) for k, w, e in fixtures()]))
    else:
        unittest.main()

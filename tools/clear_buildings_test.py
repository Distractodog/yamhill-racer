"""Small geometry and packed-output checks, no stage needed."""
import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np
import shapely as sh

from clear_buildings import GAP, MOVE, rewrite, shifted, trim
from jsoncodec_v3 import decode_bytes, encode


class Clearance(unittest.TestCase):
    def setUp(self):
        self.road = sh.LineString([(-30, 0), (30, 0)])
        self.p = sh.box(0, 4, 12, 16)

    def test_translation(self):
        q = next(shifted(self.p, self.road, 6+GAP-4))
        self.assertGreaterEqual(q.distance(self.road), 6+GAP)
        self.assertLessEqual(q.centroid.distance(self.p.centroid), MOVE)
        self.assertAlmostEqual(q.area, self.p.area)

    def test_two_roads(self):
        cross = sh.LineString([(-4, -10), (-4, 30)])
        q = trim(self.p, np.array([self.road, cross]), np.array([6, 4]))
        self.assertGreaterEqual(q.area, .6*self.p.area)
        self.assertTrue(q.is_valid and self.p.covers(q))
        self.assertEqual(len(q.exterior.coords), 5)
        self.assertGreaterEqual(q.distance(self.road), 6+GAP)
        self.assertGreaterEqual(q.distance(cross), 4+GAP)

    def test_sliver(self):
        self.assertIsNone(trim(self.p, np.array([self.road]), np.array([12])))

    def test_patch(self):
        tile = dict(buildings=[dict(pts=[[0,0],[0,1],[1,0]], h=4)]*2,
                    paths=[dict(pts=[[0,0],[1,1]], w=5)], physPaths=[], ponds={'1': 2})
        with TemporaryDirectory() as d:
            path = Path(d)/'tile.json.gz'
            path.write_bytes(gzip.compress(encode(tile)))
            rewrite(path, {0: self.p, 1: None})
            after = json.loads(decode_bytes(gzip.decompress(path.read_bytes())))
            houses = after.pop('buildings')
            tile.pop('buildings')
            self.assertEqual(tile, after)
            self.assertEqual(len(houses), 1)
            self.assertEqual(houses[0]['h'], 4)
            self.assertTrue(sh.Polygon(houses[0]['pts']).equals(self.p))


if __name__ == '__main__':
    unittest.main()

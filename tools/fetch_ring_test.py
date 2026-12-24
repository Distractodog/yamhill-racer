"""Merging map data around a finished map, region names in parcels, and the plan's own checks. No network."""
import json
import os
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
TEMP = tempfile.TemporaryDirectory()
if not (ROOT/'data/raw/naip_info.json').exists() and 'YR_RAW' not in os.environ:
    # Same frame as the campus picture (docs: tools/fetch_tiles.py). Only the corners matter here.
    (Path(TEMP.name)/'naip_info.json').write_text(json.dumps(dict(extent=dict(
        xmin=-13743913.029714692, xmax=-13738865.496310275, ymin=5636489.7113093128, ymax=5641537.2447137302))))
    os.environ['YR_RAW'] = TEMP.name
import check_expansion
from fetch_ring import cells, merge, strips
from region_parcels import name, region


class RingTest(unittest.TestCase):
    def test_old_objects_win(self):
        old = [dict(type='way', id=1, geometry=[1]), dict(type='way', id=2, geometry=[2])]
        parts = [[dict(type='way', id=1, geometry=[9]), dict(type='relation', id=1, geometry=[3])],
                 [dict(type='way', id=2, geometry=[2]), dict(type='relation', id=1, geometry=[3])]]
        rows, changed = merge(old, parts)
        self.assertEqual(rows, old + [dict(type='relation', id=1, geometry=[3])])
        self.assertEqual(changed, 1)

    def test_pieces_cover_every_square_once(self):
        plan = json.loads((ROOT/'tools/next_map.json').read_bytes())
        new = [tuple(t) for t in plan['new']]
        self.assertEqual(sorted(t for _, g in cells(new) for t in g), sorted(new))
        ring = {(x, z) for x in range(-3, 4) for z in range(-3, 4)}
        inner = {(x, z) for x in range(-1, 2) for z in range(-1, 2)}
        self.assertEqual(sorted(t for g in strips(ring-inner, inner).values() for t in g), sorted(ring-inner))

    def test_parcel_names(self):
        for r in ('5_1', '-1_-2', '-2_7', '9_-1'):
            self.assertEqual(region(name(r)), r)
            self.assertRegex(name(r), r'^[a-z0-9][a-z0-9-]*\.zip$')

    def test_plan_refuses_holes_and_a_wrong_base(self):
        world = dict(tiles=[[0, 0]], tile=2000, rim=dict(cx=0, cz=0, r=300))
        around = [[x, z] for x in (-1, 0, 1) for z in (-1, 0, 1) if x or z]
        plan, check_expansion.PLAN = check_expansion.PLAN, dict(base=1, rim=700, new=around)
        try:
            self.assertEqual(len(check_expansion.expansion(world)[1]), 8)
            self.assertEqual(check_expansion.radius(world), 700)
            check_expansion.PLAN['new'] = around[1:] + [[5, 5]]
            self.assertEqual(len(check_expansion.expansion(world)[1]), 8)        # that corner is over 600 m from the rim
            check_expansion.PLAN['new'] = [t for t in around if t != [1, 0]]
            self.assertRaises(ValueError, check_expansion.expansion, world)
            check_expansion.PLAN.update(base=2, new=around)
            self.assertRaises(ValueError, check_expansion.expansion, world)
        finally:
            check_expansion.PLAN = plan


if __name__ == '__main__':
    unittest.main()

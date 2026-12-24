"""Translate a padded tile's wide source IDs into its own uint16 namespace."""
import numpy as np


def local_water(ids, ponds, rivers):
    keys = np.unique(ids)
    if keys[0] < 0:
        raise ValueError('Negative water id')
    keys = keys[keys != 0]
    if len(keys) > 65535:
        raise OverflowError('More than 65535 water bodies in one padded tile')
    p, r = {}, {}
    for local, k in enumerate(keys.tolist(), 1):
        if k in ponds:
            p[local] = ponds[k]
        else:
            r[local] = rivers[k]
    table = np.insert(keys, 0, 0)
    return np.searchsorted(table, ids).astype('<u2'), p, r

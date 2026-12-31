"""Adds `parks` to client/data/world.json: one point with free radius per public garden of Carmei Gat.

The game puts a playground there when the map has none yet, so those playgrounds are estimates. Safe to run again.
"""
import json, sys, warnings
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import LineString, Polygon
from shapely.ops import polylabel, transform, unary_union
sys.path.insert(0, 'tools')
from geo import xy
warnings.filterwarnings('ignore')
P = 'client/data/world.json'
w = json.load(open(P))
busy = [Polygon([(b[4][i] / 10, b[4][i + 1] / 10) for i in range(0, len(b[4]), 2)]).buffer(2) for b in w['buildings'] if -3400 < b[4][1] / 10 < -1100]
for e in w['edges']:
    p = [v / 10 for v in e[6]]
    if -3400 < p[1] < -1100:
        busy.append(LineString(list(zip(p[::2], p[1::2]))).buffer(5 if e[2] < 10 and e[0] >= 0 else 3))
busy = unary_union(busy)
out = []
for r in pq.read_table('data/raw/land_use.parquet').to_pylist():
    if r['class'] not in ('park', 'garden', 'playground', 'recreation_ground'):
        continue
    g = transform(lambda x, y, z=None: xy(x, y), wkb.loads(r['geometry']))
    c = g.centroid
    if not (-900 < c.x < 1100 and -3400 < c.y < -1200) or g.area < 350:
        continue
    if (r['names'] or {}).get('primary', '') and 'ספורטק' in r['names']['primary']:
        continue
    free = g.buffer(0).difference(busy)
    parts = list(free.geoms) if hasattr(free, 'geoms') else [free]
    parts = sorted([q for q in parts if q.geom_type == 'Polygon' and q.area > 200], key=lambda q: -q.area)[:3]
    for q in parts:
        m = polylabel(q, .5)
        rad = m.distance(q.boundary)
        if rad > 6 and all((m.x - o[0]) ** 2 + (m.y - o[1]) ** 2 > 55 ** 2 for o in out):
            out.append([round(m.x, 1), round(m.y, 1), round(min(rad, 14), 1)])
w['parks'] = out
json.dump(w, open(P, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'garden spots')

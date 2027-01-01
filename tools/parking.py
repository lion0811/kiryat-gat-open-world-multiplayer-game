#!/usr/bin/env python3
"""Second pass over client/data/world.json (run after build_world.py): orderly parking.

Street cars stand half on the kerb so that both lanes stay open, and never at junctions or crossings.
Cars in car parks are sorted into double rows with a real aisle between them; rows become painted bays.
"""
import json, math, random, sys
import numpy as np
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon
F = 'client/data/world.json'; w = json.load(open(F)); R = random.Random(848)
if 'bays' in w: sys.exit('parking.py already ran on this world.json')
C = w['classes']; roads = []
for e in w['edges']:
    c = C[e[2]]
    if c[3] <= 0: continue
    roads.append((LineString([(e[6][k] / 10, e[6][k + 1] / 10) for k in range(0, len(e[6]), 2)]), c[2] if e[3] else c[1], c[0]))
T = STRtree([r[0] for r in roads])
B = [Polygon([(b[4][k] / 10, b[4][k + 1] / 10) for k in range(0, len(b[4]), 2)]).buffer(0) for b in w['buildings']]; BT = STRtree(B)
deg = {}
for e in w['edges']:
    if C[e[2]][3] > 0:
        for n in e[:2]: deg[n] = deg.get(n, 0) + 1
J = [Point(w['nodes'][n][0], w['nodes'][n][1]) for n, d in deg.items() if d > 2]; JT = STRtree(J)
X = [Point(w['cross'][i][0], w['cross'][i][1]) for i in range(len(w['cross']))]; XT = STRtree(X)
def corners(x, z, a, L=4.4, W=1.8):
    s, k = math.sin(a), math.cos(a)
    return [(x + s * f * L / 2 - k * r * W / 2, z + k * f * L / 2 + s * r * W / 2) for f in (-1, 0, 1) for r in (-1, 1)]
def near(x, z, r): return [roads[i] + (roads[i][0].distance(Point(x, z)),) for i in T.query(Point(x, z).buffer(r))]
def inhouse(x, z, a): return any(BT.query(Point(p), predicate='dwithin', distance=.4).size for p in corners(x, z, a))
P = [(w['parked'][i] / 10, w['parked'][i + 1] / 10, w['parked'][i + 2] / 100) for i in range(0, len(w['parked']), 3)]
street, lot = [], []
for x, z, a in P:
    best = None
    for l, hw, k, d in near(x, z, 9):
        if k in ('residential', 'living_street', 'tertiary') and abs(d - (hw - 1.05)) < .25:
            s = l.project(Point(x, z)); p, q = l.interpolate(max(0, s - .5)), l.interpolate(s + .5); t = math.atan2(q.x - p.x, q.y - p.y)
            if abs(math.sin(t - a)) < .2: best = (l, hw, d, l.interpolate(s))
    (street if best else lot).append((x, z, a, best))
out, n = [], [0] * 6
for x, z, a, (l, hw, d, c) in street:
    if R.random() > .45: n[0] += 1; continue
    o = hw - .2; f = o / max(.01, math.dist((x, z), (c.x, c.y))); x2, z2 = c.x + (x - c.x) * f, c.y + (z - c.y) * f; pt = Point(x2, z2)
    if JT.query(pt, predicate='dwithin', distance=14).size or XT.query(pt, predicate='dwithin', distance=9).size: n[1] += 1; continue
    if any(o_l is not l and min(o_l.distance(Point(p)) for p in corners(x2, z2, a)) < o_hw - .1 for o_l, o_hw, _, _ in near(x2, z2, 16)): n[2] += 1; continue
    if inhouse(x2, z2, a): n[3] += 1; continue
    out.append((x2, z2, a))
ns = len(out)
# car parks: cars of one lot share a heading (mod pi) and lie on rows 8.2 m apart
left = list(range(len(lot))); par = left[:]
def root(i):
    while par[i] != i: par[i] = par[par[i]]; i = par[i]
    return i
LT = STRtree([Point(p[0], p[1]) for p in lot])
for i, (x, z, a, _) in enumerate(lot):
    for j in LT.query(Point(x, z), predicate='dwithin', distance=26):
        if j > i and abs(math.sin(lot[j][2] - a)) < .015: par[root(i)] = root(j)
G = {}
for i in left: G.setdefault(root(i), []).append(i)
bays = []
for g in G.values():
    a = lot[g[0]][2]; vx, vz = math.sin(a), math.cos(a); ux, uz = vz, -vx
    V = [lot[i][0] * vx + lot[i][1] * vz for i in g]; U = [lot[i][0] * ux + lot[i][1] * uz for i in g]; v0 = min(V); u0 = min(U); rows = {}
    for v, u in zip(V, U): rows.setdefault(round((v - v0) / 8.2), []).append(round((u - u0) / 2.75))
    for r, us in rows.items():
        v = v0 + r * 8.2 + (2.8 if r % 2 else 0); full = set(us); run = []; head = a if r % 2 else a + math.pi
        for k in range(min(us), max(us) + 2):
            x, z = ux * (u0 + k * 2.75) + vx * v, uz * (u0 + k * 2.75) + vz * v
            fine = k <= max(us) and not inhouse(x, z, a) and not any(min(l.distance(Point(p)) for p in corners(x, z, a, 5)) < hw + .3 for l, hw, _, _ in near(x, z, 16))
            if fine:
                run.append((x, z))
                if k in full:
                    if R.random() < .65: out.append((x, z, head if R.random() < .7 else head + math.pi))
                    else: n[4] += 1
            else:
                n[5] += k in full
                if len(run) > 1: bays.append([round(run[0][0], 1), round(run[0][1], 1), round(run[-1][0], 1), round(run[-1][1], 1), round(a, 3)])
                run = []
w['parked'] = [v for t in out for v in (round(t[0] * 10), round(t[1] * 10), round(math.atan2(math.sin(t[2]), math.cos(t[2])) * 100))]; w['bays'] = bays
json.dump(w, open(F, 'w'), ensure_ascii=False, separators=(',', ':'))
print('was', len(P), 'street', len(street), 'lot', len(lot), 'now', len(out), 'street', ns, 'lot', len(out) - ns, 'rows', len(bays), 'dropped', n)

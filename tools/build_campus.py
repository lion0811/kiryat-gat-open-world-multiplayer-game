"""Second pass over client/data/world.json: turn school plots into campuses (fence, gate, name) and re-type their buildings.
Run after build_world.py. Safe to run again."""
import json,math,re,sys
sys.path.insert(0,'tools')
import shapely,pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import Point,Polygon,LineString
from shapely.ops import transform
from shapely.strtree import STRtree
from geo import xy
P='client/data/world.json'; w=json.load(open(P))
def poly(r): return Polygon([(r[k]/10,r[k+1]/10) for k in range(0,len(r),2)])
B=[shapely.make_valid(poly(b[4])) for b in w['buildings']]; BT=STRtree(B)
cls=w['classes']; roads=[]
for e in w['edges']:
    p=e[-1] if isinstance(e[-1],list) else e[6]; l=LineString([(p[k]/10,p[k+1]/10) for k in range(0,len(p),2)]); c=cls[e[2]]; roads.append((l,c))
drive=[(l,c) for l,c in roads if c[0] not in('footway','path','steps','pedestrian','cycleway','track')]; DT=STRtree([l for l,c in drive]); AT=STRtree([l for l,c in roads])
lu=[]
for r in pq.read_table('data/raw/land_use.parquet').to_pylist():
    if r['class'] in('school','kindergarten','college'):
        g=transform(lambda x,y,z=None:xy(x,y),wkb.loads(r['geometry'])); g=shapely.make_valid(g)
        if g.geom_type=='MultiPolygon': g=max(g.geoms,key=lambda q:q.area)
        if g.geom_type=='Polygon': lu.append([g,(r['names'] or {}).get('primary'),r['class']])
x0,z0,x1,z1=w['bounds']; W=shapely.box(x0,z0,x1,z1); lu=[l for l in lu if l[0].within(W)]
pois=[p for p in w['pois'] if p[0]=='school']; taken=set(); camps=[]
def tidy(n): return re.sub(r'^ביס ','בית ספר ',re.sub(r'^בי"ס ','בית ספר ',n)).replace('בן צ','בן צבי') if n else n
for g,n,k in lu:
    near=[(g.distance(Point(p[2],p[3])),i,p[1]) for i,p in enumerate(pois) if g.distance(Point(p[2],p[3]))<25]
    for d,i,_ in near: taken.add(i)
    camps.append([g,tidy(n or (min(near)[2] if near else None)),k])
for i,p in enumerate(pois):                       # schools the land-use layer does not have
    if i in taken: continue
    q=Point(p[2],p[3]); own=[j for j in BT.query(q,predicate='dwithin',distance=8)]
    if any(q.distance(c[0])<140 and c[1] and set(re.findall('[א-ת]{4,}',c[1]))&set(re.findall('[א-ת]{4,}',p[1]))-{'מקיף','תיכון'} for c in camps): print('duplicate',p[1]); continue
    j=min(own,key=lambda j:B[j].distance(q)) if own else None
    if j is None or (B[j].area<300 and 'גן' not in p[1]): print('no building fits',p[1]); continue
    others=shapely.union_all([B[k].buffer(4) for k in BT.query(B[j].buffer(30)) if k!=j]); rd=shapely.union_all([drive[k][0].buffer(drive[k][1][1]+3.5) for k in DT.query(B[j].buffer(40))])
    g=B[j].minimum_rotated_rectangle.buffer(16,join_style=2).difference(others).difference(rd)
    if g.geom_type!='Polygon': g=max([q for q in g.geoms if q.geom_type=='Polygon'],key=lambda q:q.intersection(B[j]).area)
    camps.append([g,tidy(p[1]),'kindergarten' if 'גן' in p[1] else 'school'])
out=[]; retyped=0
for g,n,k in camps:
    g=g.buffer(-.6).simplify(.5); 
    if g.geom_type!='Polygon' or g.area<250: continue
    own=[int(j) for j in BT.query(g) if B[j].intersection(g).area>.5*B[j].area]
    if not own: continue
    if k=='school' and n is None and g.area<2600 and max(B[j].area for j in own)<520: k='kindergarten'
    for j in own:
        a=B[j].area; b=w['buildings'][j]
        if a<40: continue
        if b[0]!=5: retyped+=1; b[0]=5; b[1]=35 if k=='kindergarten' or a<200 else 70 if a<900 else 105; b[3]=0
    # fence, open wherever a road or path crosses it; gate on the side of the nearest street
    co=list(g.exterior.coords); segs=[]; gate=None; inn=g.representative_point()
    block=shapely.union_all([roads[q][0].buffer(roads[q][1][1]+(1.6 if roads[q] in drive else .4)) for q in AT.query(g.buffer(12))]+[B[q].buffer(.5) for q in BT.query(g.buffer(2))])
    for u,v in zip(co,co[1:]):
        L=math.dist(u,v)
        if L>7:
            for t in [i/8 for i in range(1,8)]:
                x,y=u[0]+(v[0]-u[0])*t,u[1]+(v[1]-u[1])*t
                if min(t,1-t)*L<3.6 or block.intersects(Point(x,y).buffer(3)): continue
                i=DT.query_nearest(Point(x,y))[0]; c=min((B[j].distance(Point(x,y)) for j in own if B[j].area>150),default=0); s=drive[i][0].distance(Point(x,y))*2+abs(c-14)*.4
                if gate is None or s<gate[0]:
                    nx,ny=(v[1]-u[1])/L,-(v[0]-u[0])/L
                    if g.contains(Point(x+nx,y+ny)): nx,ny=-nx,-ny
                    gate=(s,x,y,math.atan2(nx,ny))
    hole=block.union(Point(gate[1],gate[2]).buffer(2.8)) if gate else block
    f=LineString(co).difference(hole)
    for l in (f.geoms if hasattr(f,'geoms') else [f]):
        if l.geom_type=='LineString' and l.length>1.2: segs.append([round(v*10) for c in l.coords for v in c])
    main=max(own,key=lambda j:B[j].area)
    out.append(dict(n=n or ('גן ילדים' if k=='kindergarten' else 'בית ספר'),k=0 if k!='kindergarten' else 1,r=[round(v*10) for c in co[:-1] for v in c],f=segs,g=[round(gate[1],1),round(gate[2],1),round(gate[3],3)] if gate else None,b=main))
# signs of schools that now have their own gate sign are dropped
def covered(s): return s[5]=='school' and any(poly(c['r']).distance(Point(s[0],s[1]))<60 for c in out)
old=len(w['signs']); w['signs']=[s for s in w['signs'] if not covered(s)]
w['campus']=out; json.dump(w,open(P,'w'),ensure_ascii=False,separators=(',',':'))
print(len(out),'campuses',retyped,'buildings re-typed',old-len(w['signs']),'wall signs dropped'); print([(c['n'],c['k'],c['g'][:2] if c['g'] else None,len(c['f'])) for c in out])

"""Compile raw open data into the game world: client/data/world.json + ground.bin"""
import json, math, sys, struct, re, random, collections as C, time
import numpy as np, shapely, pyarrow.parquet as pq, mapbox_earcut as earcut
from shapely import STRtree, box, Point, LineString, Polygon, MultiPolygon
from shapely.ops import substring
from multiprocessing import Pool
from geo import *
R='data/raw/'; T0=time.time()
def log(*a): print(f'[{time.time()-T0:5.1f}s]',*a,flush=True)
def rows(n): return pq.read_table(R+n+'.parquet').to_pylist()
def proj(g): return shapely.transform(g,lambda a:np.stack([(a[:,0]-LON0)*MX,-(a[:,1]-LAT0)*MY],1))
def geom(r): return proj(shapely.from_wkb(r['geometry']))
WORLD=box(X0,Z0,X1,Z1); rnd=random.Random(82)
def nm(r): return (r.get('names') or {}).get('primary')
def polys(g): return [p for p in shapely.get_parts(shapely.make_valid(g)) if p.geom_type=='Polygon'] if g.geom_type!='GeometryCollection' else [p for q in g.geoms for p in polys(q)]

# ---------- roads -> graph ----------
#        class: (half width two-way, half width one-way, lanes/dir 2way, lanes 1way, speed)
RD={'motorway':(8,6.3,2,3,30),'trunk':(7,5.2,2,2,25),'primary':(6.5,4.6,2,2,19),'secondary':(5.6,4.2,1,2,15),'tertiary':(4.9,3.7,1,1,13.5),
    'residential':(4.1,3.4,1,1,10),'unclassified':(3.6,3,1,1,12),'living_street':(3.4,2.9,1,1,6),'service':(2.9,2.4,1,1,6),'unknown':(3.3,3,1,1,9),
    'track':(1.8,1.8,0,0,7),'pedestrian':(2.6,2.6,0,0,0),'footway':(1.2,1.2,0,0,0),'path':(.9,.9,0,0,0),'cycleway':(1.3,1.3,0,0,0),'steps':(1.2,1.2,0,0,0)}
names=[];nidx={}
def name_id(n):
    if not n: return -1
    if n not in nidx: nidx[n]=len(names); names.append(n)
    return nidx[n]
FIX={'Malkhei Israel':'שדרות מלכי ישראל','מלכי ישראל':'שדרות מלכי ישראל','Nafthali':'נפתלי','Nili':'ניל"י','Gefen':'הגפן',"Ha'Admor MeHabad":'האדמו"ר מחב"ד','פיינשטיין מאיר':'מאיר פיינשטיין','אלבז נתן':'נתן אלבז'}
segs=rows('segment'); con={r['id']:geom(r) for r in rows('connector')}
nodes=[];nid={}
def node(cid,p):
    if cid not in nid: nid[cid]=len(nodes); nodes.append([p.x,p.y])
    return nid[cid]
edges=[];rails=[]
for r in segs:
    g=geom(r)
    if r['subtype']=='rail':
        c=g.intersection(WORLD)
        rails+= [p for p in shapely.get_parts(c) if p.geom_type=='LineString' and p.length>5]; continue
    if r['subtype']!='road' or not g.intersects(WORLD): continue
    k=r['class'] or 'unknown'
    fl=[v for f in r['road_flags'] or [] for v in f['values']]
    ow=any(a['access_type']=='denied' and (a['when'] or {}).get('heading')=='backward' and not (a['when'] or {}).get('mode') for a in r['access_restrictions'] or [])
    n=nm(r); n=FIX.get(n,n)
    if n and not re.search('[א-ת]',n): n=None
    cs=sorted(r['connectors'],key=lambda c:c['at'])
    for a,b in zip(cs,cs[1:]):
        if b['at']-a['at']<1e-6: continue
        s=substring(g,a['at'],b['at'],normalized=True)
        if s.length<.3 or s.geom_type!='LineString': continue
        mid=(a['at']+b['at'])/2
        def on(flag): return any(flag in f['values'] and (not f['between'] or f['between'][0]<=mid<=f['between'][1]) for f in r['road_flags'] or [])
        s=s.simplify(.12)
        edges.append(dict(a=node(a['connector_id'],Point(s.coords[0])),b=node(b['connector_id'],Point(s.coords[-1])),g=s,k=k,ow=ow,n=name_id(n),br=on('is_bridge'),tu=on('is_tunnel'),uc=on('is_under_construction'),link=on('is_link')))
log(len(nodes),'nodes',len(edges),'edges',len(names),'street names',len(rails),'rails')
DRIVE={'motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street','service','unknown'}
for e in edges: e['hw']=RD[e['k']][1 if e['ow'] else 0]; e['drive']=e['k'] in DRIVE
adj=C.defaultdict(list)
for i,e in enumerate(edges): adj[e['a']].append(i); adj[e['b']].append(i)

# ---------- grade separation ----------
base=[e for e in edges if e['drive'] and not e['br']]; bt=STRtree([e['g'] for e in base]); rt=STRtree(rails)
off={}; dist={}
import heapq
pq_=[]
LIFT=6.2; RAMP=105
for e in edges:
    e['lift']=False
    if e['br'] and e['k'] in DRIVE|{'footway','path','cycleway','track'}:
        mid=e['g'].segmentize(3); core=substring(e['g'],.03,.97,normalized=True)
        cross=[base[j] for j in bt.query(core,predicate='intersects')]
        rail=[j for j in rt.query(core,predicate='intersects')]
        big=[c for c in cross if c['k'] in('motorway','trunk','primary','secondary','tertiary','residential')]
        if big or rail: e['lift']=True; heapq.heappush(pq_,(0,e['a'])); heapq.heappush(pq_,(0,e['b']))
while pq_:
    d,u=heapq.heappop(pq_)
    if u in dist: continue
    dist[u]=d
    for i in adj[u]:
        e=edges[i]
        if e['k'] in('footway','path','steps','cycleway','track') and not e['lift']: continue
        v=e['b'] if e['a']==u else e['a']; nd=d+e['g'].length
        if v not in dist and nd<RAMP: heapq.heappush(pq_,(nd,v))
noff=[0.0]*len(nodes)
for u,d in dist.items(): t=1-d/RAMP; noff[u]=LIFT*t*t*(3-2*t)
for e in edges: e['el']=e['lift'] or (e['drive'] and max(noff[e['a']],noff[e['b']])>.25)
# split long half-elevated edges so ramps have the right length
log('lifted bridges',sum(e['lift'] for e in edges),'elevated edges',sum(e['el'] for e in edges))

# ---------- areas ----------
LU=[(geom(r),r) for r in rows('land_use')]; LU=[(shapely.make_valid(g),r) for g,r in LU if g.intersects(WORLD) and g.area<4e7]
def area(*cl): return [g for g,r in LU if r['class'] in cl and g.geom_type in('Polygon','MultiPolygon')]
infra=[(geom(r),r) for r in rows('infrastructure')]; infra=[(g,r) for g,r in infra if g.intersects(WORLD)]
park_lots=[g for g,r in infra if r['class']=='parking' and 'Polygon' in g.geom_type]
urban=[shapely.union_all([g for g,r in LU if r['class']=='residential' and 'Polygon' in g.geom_type])]
industrial=shapely.union_all(area('industrial','works')); retail=shapely.union_all(area('retail','commercial'))
constr=shapely.union_all(area('construction')); parks=shapely.union_all(area('park','dog_park')); cem=shapely.union_all(area('cemetery'))
schools=shapely.union_all(area('school','kindergarten'))
water=shapely.union_all([geom(r) for r in rows('water') if r['class'] in('reservoir','water','pond','swimming_pool','lake') and geom(r).area<4e6])
forest=shapely.union_all([g for g in (shapely.make_valid(geom(r)) for r in rows('land') if r['class'] in('forest','wood','scrub')) if g.intersects(WORLD) and g.area<6e7]).intersection(WORLD)
farm=shapely.union_all(area('farmland','meadow','orchard','farmyard'))
log('areas')

# ---------- asphalt / sidewalks ----------
flat=[e for e in edges if e['drive'] and not e['el'] and not e['tu']]
asph=shapely.union_all([shapely.buffer(e['g'],e['hw'],quad_segs=5) for e in flat])
asph=asph.buffer(1.6,quad_segs=4).buffer(-1.6,quad_segs=4)  # rounded kerb returns at junctions
asph=shapely.union_all([p if not p.interiors else Polygon(p.exterior,[h for h in p.interiors if Polygon(h).area>9]) for p in polys(asph)])
town=[e for e in flat if e['k'] not in('motorway','trunk') and not e['uc']]
SW={'secondary':3.2,'tertiary':3,'residential':2.1,'living_street':1.6,'primary':2.5,'unclassified':1.6}
near_town=shapely.union_all([urban[0],industrial,retail,constr]).buffer(25)
side=shapely.union_all([shapely.buffer(e['g'],e['hw']+SW[e['k']],quad_segs=4) for e in town if e['k'] in SW and near_town.intersects(e['g'])])
shoulder=shapely.union_all([shapely.buffer(e['g'],e['hw']+2.4,quad_segs=3) for e in flat if e['k'] in('motorway','trunk')])
paths=shapely.union_all([shapely.buffer(e['g'],e['hw'],quad_segs=2) for e in edges if e['k'] in('footway','path','pedestrian','cycleway','steps') and not e['el']])
tracks=shapely.union_all([shapely.buffer(e['g'],e['hw'],quad_segs=2) for e in edges if e['k']=='track'])
ballast=shapely.union_all([shapely.buffer(l,2.6,quad_segs=2) for l in rails]) if rails else Polygon()
log('surfaces')

# ---------- buildings ----------
B=[]
for r in rows('building'):
    g=shapely.make_valid(geom(r))
    for p in polys(g):
        if p.centroid.within(WORLD) and p.area>14: B.append([p,r])
osm=[b for b in B if b[1]['sources'][0]['dataset'][0]=='O']; ot=STRtree([b[0] for b in osm])
shapely.prepare(asph)
keep=[]
def tile(g,s=200):  # split a huge polygon into tiles so local queries stay cheap
    x0,z0,x1,z1=g.bounds; bs=np.array([box(x,z,x+s,z+s) for x in np.arange(x0,x1,s) for z in np.arange(z0,z1,s)])
    shapely.prepare(g); bs=bs[shapely.intersects(g,bs)]; r=shapely.intersection(bs,g); return r[~shapely.is_empty(r)]
at_=tile(asph); atree=STRtree(at_)
for b in B:
    p,r=b; isosm=r['sources'][0]['dataset'][0]=='O'
    if not isosm:
        if any(osm[j][0].intersection(p).area>.25*min(p.area,osm[j][0].area) for j in ot.query(p,predicate='intersects')): continue
    if asph.intersects(p):
        la=shapely.union_all(at_[atree.query(p,predicate='dwithin',distance=1)]); q=p.intersection(la).area/p.area
        if q>.45: continue
        if q>.004:
            c=polys(p.difference(la.buffer(.4)))
            if not c: continue
            p=max(c,key=lambda a:a.area)
            if p.area<14: continue
    keep.append([p,r])
B=keep
def comp(p): return p.area/ (p.minimum_rotated_rectangle.area+1e-6)
known=[(b[0],b[1]['num_floors']) for b in B if b[1]['num_floors'] and b[1]['num_floors']>=7]
ktree=STRtree([k[0].centroid for k in known])
for q in (industrial,retail,schools,constr,forest,urban[0]): shapely.prepare(q)
NEWN=-(31.6225-LAT0)*MY  # north of this = Carmei Gat
places=rows('place')
syn=[]
out=[]
def rn(p): return random.Random(int(p.centroid.x*7)*73856093^int(p.centroid.y*7)*19349663)
for p,r in B:
    p=p.simplify(.35); 
    if p.geom_type!='Polygon' or p.area<12: continue
    c=p.centroid; a=p.area; q=rn(p); fl=r['num_floors']; k=r['class']; cg=c.y<NEWN and c.y>-(31.6385-LAT0)*MY and -700<c.x<700
    intown=urban[0].contains(c) or cg
    mr=p.minimum_rotated_rectangle.exterior.coords; e1=math.dist(mr[0],mr[1]);e2=math.dist(mr[1],mr[2]); asp=max(e1,e2)/max(.1,min(e1,e2))
    # type: 0 house 1 apartment 2 tower 3 industrial 4 commercial 5 public/school 6 shed 7 synagogue 8 fab
    if k=='industrial' or industrial.contains(c):
        t=3; h=5+min(7,a**.5/12)+q.random()*2.5
        if a>9000: t=8; h=24+q.random()*6
        elif a<90: t=6;h=3.2
    elif k=='retail' or retail.contains(c): t=4; h=7.5 if a>300 else 5
    elif schools.contains(c): t=5; h=3.5*(3 if a>700 else 2 if a>200 else 1)
    elif not intown: 
        t=(0 if a<330 else 6); h=(3.4 if a<70 else 6 if q.random()<.35 else 3.9) if t==0 else 5.5+q.random()*2
        if a<70: t=6
    elif a<45: t=6; h=2.8
    else:
        nk=[j for j in ktree.query(c,predicate='dwithin',distance=170) if .75<known[j][0].area/a<1.33] if len(known) else []
        if fl: f=fl
        elif nk and a>430: f=known[min(nk,key=lambda j:known[j][0].centroid.distance(c))][1]; 
        elif a<235: f=2 if q.random()<.75 else 1
        elif cg: f= 3 if a<300 and asp>1.7 else 6 if a<360 else (8 if a<480 else 9)+q.randrange(0,2) if asp<1.9 else 5
        elif a<290: f=2 if asp<1.6 else 3
        elif a<420: f=4 if asp>1.4 else 5
        elif a<900: f=4 if asp>1.9 else q.choice([5,7,8,8])
        else: f=4 if a<1900 else 2
        t=0 if f<=2 and a<330 else 2 if f>=9 else 1; h=3.05*f+(.9 if t else 0)
        if a>1900 and not fl: t=5
    if fl and t in(3,4,5): h=fl*(4.4 if t==3 else 4)
    if r['height']: h=r['height']
    out.append(dict(p=shapely.geometry.polygon.orient(p,1),t=t,h=h,s=q.randrange(256),n=nm(r),roof=0))
    if t==0 and h<8 and comp(p)>.82 and len(p.exterior.coords)<=9 and q.random()<(.45 if intown else .7): out[-1]['roof']=1
log(len(out),'buildings',C.Counter(b['t'] for b in out))
BT=STRtree([b['p'] for b in out])

# ---------- businesses / POIs ----------
KIND={'restaurant':'food','casual_eatery':'food','fast_food_restaurant':'food','coffee_shop':'cafe','cafe':'cafe','bar':'food','food_and_beverage_store':'grocery','convenience_store':'grocery','superstore':'grocery','warehouse_club_store':'grocery','fashion_and_apparel_store':'clothes','sporting_goods_store':'clothes','department_store':'clothes','electronics_store':'shop','pharmacy_and_drug_store':'pharmacy','hardware_home_and_garden_store':'shop','flowers_and_gifts_store':'shop','toys_and_games_store':'shop','discount_store':'shop','specialty_store':'shop','books_music_and_video_store':'shop','animal_and_pet_store':'shop','office_supply_store':'shop','gym':'gym','sport_or_fitness_facility':'gym','fitness_studio':'gym','bank_or_credit_union':'bank','gas_station':'gas','shopping_mall':'mall','shopping':'shop','jewish_place_of_worship':'synagogue','elementary_school':'school','high_school':'school','middle_school':'school','library':'public','community_center':'public','cultural_center':'public','courthouse':'public','police_station':'police','train_station':'train','vehicle_parts_store':'garage','auto_dealer':'cars','swimming_pool':'pool','college_university':'school','manufacturer':'factory','museum':'public','government_office':'public','winery':'food','hospital':'health'}
seen=C.Counter((round(geom(r).x),round(geom(r).y)) for r in places); usedn=set()
pois=[];signs=[]
wall_used=C.defaultdict(list)
def clean(n):
    n=re.sub(r'\s*[-–|,(].*$','',n).strip() if len(n)>16 else n
    n=re.sub(r'\s*(קרי?ית[- ]גת|kiryat gat|qiryat gat)\s*','',n,flags=re.I).strip(' -–|,') or n
    return n[:22]
main=[e for e in edges if e['drive']]; mt=STRtree([e['g'] for e in main])
for r in sorted(places,key=lambda r:-(r['confidence'] or 0)):
    g=geom(r); k=KIND.get(r['basic_category']); n=nm(r)
    if not k or not n or (r['confidence'] or 0)<.5 or not g.within(WORLD) or seen[(round(g.x),round(g.y))]>3: continue
    if re.search(r'\d{5,}',n) or not re.search('[א-תA-Za-z]',n) or r['operating_status'] in('permanently_closed','closed'): continue
    full=re.sub(r'\s+',' ',n); s=clean(full)
    if (s,round(g.x/60)) in usedn: continue
    usedn.add((s,round(g.x/60)))
    j=[i for i in BT.query(g,predicate='dwithin',distance=30) if out[i]['p'].area>60]
    pos=[g.x,g.y]
    if j:
        i=min(j,key=lambda i:out[i]['p'].distance(g)); p=out[i]['p']; co=list(p.exterior.coords)
        best=None
        for m,(u,v) in enumerate(zip(co,co[1:])):
            L=math.dist(u,v)
            if L<4: continue
            nx,ny=(v[1]-u[1])/L,-(v[0]-u[0])/L   # outward for CCW ring
            slots=max(1,int(L//6.5))
            for sl in range(slots):
                if sl in wall_used[(i,m)]: continue
                t=(sl+.5)/slots; x,y=u[0]+(v[0]-u[0])*t,u[1]+(v[1]-u[1])*t
                rd=mt.query_nearest(Point(x,y)); dr=main[rd[0]]['g'].distance(Point(x+nx*6,y+ny*6))-main[rd[0]]['g'].distance(Point(x,y))
                blocked=any(z!=i and out[z]['p'].distance(Point(x+nx*2,y+ny*2))<.5 for z in BT.query(Point(x+nx*2,y+ny*2),predicate='dwithin',distance=1))
                sc=math.dist((x,y),(g.x,g.y))+ dr*2.5+(60 if blocked else 0)
                if best is None or sc<best[0]: best=(sc,m,sl,x,y,nx,ny,min(L/slots,6.5))
        if best:
            _,m,sl,x,y,nx,ny,w=best; wall_used[(i,m)].append(sl)
            pos=[x+nx*1.6,y+ny*1.6]
            if k not in('gas','train','pool','factory','mall'): signs.append([round(x,1),round(y,1),round(math.atan2(nx,ny),3),round(w,1),s,k])
    pois.append([k,s,round(pos[0],1),round(pos[1],1)])
MAPK={'school':'school','kindergarten':'school','park':'park','cemetery':'cem','dog_park':'park'}
for g,r in LU:
    n=nm(r)
    if n and r['class'] in MAPK and re.search('[א-ת]',n):
        c=g.representative_point()
        if c.within(WORLD): pois.append([MAPK[r['class']],n,round(c.x,1),round(c.y,1)])
for b in out:
    n=b['n']
    if n and re.search('[א-תA-Z]',n):
        c=b['p'].centroid
        k='synagogue' if re.search('כנסת|ציון|אליהו|קרעט|אהבת',n) else 'factory' if b['t'] in(3,8) else 'public'
        if k=='synagogue': b['t']=7; b['h']=max(7,min(b['h'],10)); b['roof']=0
        if not any(p[1]==n for p in pois): pois.append([k,n,round(c.x,1),round(c.y,1)])
        co=list(b['p'].exterior.coords); best=min(((mt.geometries[mt.query_nearest(Point((u[0]+v[0])/2,(u[1]+v[1])/2))[0]].distance(Point((u[0]+v[0])/2,(u[1]+v[1])/2)),u,v) for u,v in zip(co,co[1:]) if math.dist(u,v)>6),default=None,key=lambda t:t[0])
        if best:
            u,v=best[1:];L=math.dist(u,v); signs.append([round((u[0]+v[0])/2,1),round((u[1]+v[1])/2,1),round(math.atan2((v[1]-u[1])/L,-(v[0]-u[0])/L),3),round(min(L,12),1),n[:26],'big'])
hoods=[[nm(r),round(geom(r).x),round(geom(r).y)] for r in rows('division') if nm(r) and geom(r).within(WORLD) and r['subtype']!='county']
log(len(pois),'pois',len(signs),'signs',len(hoods),'hoods')

# ---------- traffic signals, crossings, stops ----------
sig=set(); dn=[i for i in range(len(nodes)) if sum(edges[j]['drive'] for j in adj[i])>=3]; dnt=STRtree([Point(nodes[i]) for i in dn])
for g,r in infra:
    if r['class']=='traffic_signals':
        for j in dnt.query(g,predicate='dwithin',distance=32): sig.add(dn[j])
stops=[]
ft=STRtree([e['g'] for e in flat])
for g,r in infra:
    if r['class']=='bus_stop':
        j=ft.query_nearest(g)[0]; e=flat[j]; l=e['g']; d=l.project(g); p=l.interpolate(d); q=l.interpolate(min(l.length,d+1)) if d<l.length-1 else l.interpolate(d-1)
        dx,dz=(q.x-p.x,q.y-p.y) if d<l.length-1 else (p.x-q.x,p.y-q.y); L=math.hypot(dx,dz) or 1; dx/=L;dz/=L
        sd=1 if dx*(g.y-p.y)-dz*(g.x-p.x)>0 else -1
        x,z=p.x-dz*sd*(e['hw']+1.9),p.y+dx*sd*(e['hw']+1.9)
        if p.distance(g)<30 and not BT.query(Point(x,z),predicate='dwithin',distance=1.4).size: stops.append([round(x,1),round(z,1),round(math.atan2(dz*sd,-dx*sd),2),nm(r) or ''])
cross=[]
def cross_at(e,d):
    l=e['g']; p=l.interpolate(d); q=l.interpolate(min(l.length,d+.8)); o=l.interpolate(max(0,d-.8)); a=math.atan2(q.x-o.x,q.y-o.y); cross.append([round(p.x,1),round(p.y,1),round(a,3),round(e['hw'],1)])
for g,r in infra:
    if r['class']=='crossing' and g.geom_type=='Point':
        j=ft.query_nearest(g)[0]
        if flat[j]['g'].distance(g)<6: cross_at(flat[j],flat[j]['g'].project(g))
ct=STRtree([Point(c[0],c[1]) for c in cross])
for i in dn:  # zebra approaches at signals and larger junctions
    if i in sig or sum(edges[j]['k'] in('tertiary','secondary') for j in adj[i])>=3:
        for j in adj[i]:
            e=edges[j]
            if e['drive'] and not e['el'] and e['k']!='trunk' and e['g'].length>34 and near_town.intersects(e['g']):
                d=max(edges[m]['hw'] for m in adj[i] if m!=j)+4.5; d=d if e['a']==i else e['g'].length-d
                p=e['g'].interpolate(d)
                if not ct.query(p,predicate='dwithin',distance=18).size: cross_at(e,d)
log(len(sig),'signal nodes',len(stops),'stops',len(cross),'crossings')

# ---------- props ----------
trees=[];lamps=[];parked=[];benches=[]
at=asph.buffer(.5); shapely.prepare(at); allroad=shapely.union_all([at,tracks,paths,ballast,water]); shapely.prepare(allroad)
def free(x,z,d): return not BT.query(Point(x,z),predicate='dwithin',distance=d).size
# kinds: 0 broadleaf 1 palm 2 cypress 3 pine 4 olive 5 jacaranda/flowering 6 shrub
for e in flat:
    l=e['g']
    if e['uc'] and e['k'] in('residential','unknown','service'): continue
    if not near_town.intersects(l): continue
    r=rn(l); L=l.length; kind=e['k']
    if kind in('service','motorway','unknown') : continue
    st=11 if kind in('secondary','tertiary') else 15
    pal=1 if e['n']>=0 and 'שדרות' in names[e['n']] else r.choice([0,0,5,0])
    for side_ in (-1,1):
        if e['ow'] and side_<0 and kind!='residential': pass
        d=9+r.random()*4
        while d<L-9:
            p=l.interpolate(d);q=l.interpolate(d+.5);dx,dz=(q.x-p.x)*2,(q.y-p.y)*2; o=e['hw']+.9
            x,z=p.x-dz*side_*o,p.y+dx*side_*o
            if r.random()<(.75 if kind!='residential' else .5) and free(x,z,2.2) and not at.contains(Point(x,z)): trees.append((x,z,pal if r.random()<.85 else 0,.75+r.random()*.5))
            d+=st*(.8+r.random()*.4)
        if side_==1 or e['hw']>4.5:
            d=5+(14 if side_<0 else 0)
            while d<L-3:
                p=l.interpolate(d);q=l.interpolate(d+.5);dx,dz=(q.x-p.x)*2,(q.y-p.y)*2;o=e['hw']+.5;x,z=p.x-dz*side_*o,p.y+dx*side_*o
                if free(x,z,.6) and not asph.contains(Point(x,z)): lamps.append((x,z,math.atan2(dz*side_,-dx*side_)))
                d+=30
        if kind in('residential','living_street') and side_==1 or (kind=='tertiary' and side_==1 and r.random()<.3):
            d=12+r.random()*4
            while d<L-12:
                if r.random()<.5:
                    p=l.interpolate(d);q=l.interpolate(d+.5);dx,dz=(q.x-p.x)*2,(q.y-p.y)*2;o=e['hw']-1.05
                    parked.append((p.x-dz*o,p.y+dx*o,math.atan2(dx,dz)))
                d+=6.2+r.random()*2
def scatter(poly,dens,kinds,md=1.5,lim=1e9,sc=(.8,.5)):
    n=0
    for p in polys(poly):
        r=rn(p); x0,z0,x1,z1=p.bounds; shapely.prepare(p); c=int(p.area*dens); 
        if c<1: continue
        xs=np.array([r.uniform(x0,x1) for _ in range(int(c*(x1-x0)*(z1-z0)/p.area))]); zs=np.array([r.uniform(z0,z1) for _ in xs])
        m=shapely.contains_xy(p,xs,zs)&~shapely.contains_xy(allroad,xs,zs)
        for x,z in zip(xs[m],zs[m]):
            if n<lim and free(x,z,md): trees.append((x,z,r.choice(kinds),sc[0]+r.random()*sc[1])); n+=1
scatter(shapely.union_all([parks,schools]).difference(shapely.union_all(area('pitch','playground'))),1/170,[0,0,0,3,1,5,4,6])
yards=urban[0].difference(shapely.union_all([parks,schools,constr,side,at])).intersection(WORLD)
scatter(yards,1/260,[0,0,4,2,5,6,6,1],2)
scatter(forest.difference(near_town),1/260,[3,3,3,0,2],2,9000,(.8,.7)); scatter(cem,1/220,[2,2,3])
for p in polys(asph):
    for h in p.interiors:
        q=Polygon(h)
        if 25<q.area<900 and 4*math.pi*q.area/q.length**2>.8:
            c=q.centroid; trees.append((c.x,c.y,1,1.25))
            for i in range(6 if q.area>90 else 0): a=i*math.pi/3; rr=(q.area/math.pi)**.5*.6; trees.append((c.x+math.cos(a)*rr,c.y+math.sin(a)*rr,6 if i%2 else 1,.8))
bigpk=[]
for g in park_lots:
    for p in polys(g):
        bigpk.append(p); mr=list(p.minimum_rotated_rectangle.exterior.coords); a,b,c=mr[0],mr[1],mr[2]
        if math.dist(a,b)<math.dist(b,c): a,b,c=b,c,mr[3]
        L,W=math.dist(a,b),math.dist(b,c); ux,uz=(b[0]-a[0])/L,(b[1]-a[1])/L; vx,vz=(c[0]-b[0])/W,(c[1]-b[1])/W; r=rn(p); w=3
        while w<W-2:
            d=2
            while d<L-1:
                x,z=a[0]+ux*d+vx*w,a[1]+uz*d+vz*w
                if r.random()<.55 and p.contains(Point(x,z)) and free(x,z,2.5): parked.append((x,z,math.atan2(vx,vz)+(math.pi if r.random()<.5 else 0)))
                d+=2.75
            w+=8.2
lots=shapely.union_all(bigpk+[retail]) if bigpk else retail
for p in polys(parks):
    r=rn(p)
    for _ in range(min(14,int(p.area/900)+1)):
        x0,z0,x1,z1=p.bounds;x,z=r.uniform(x0,x1),r.uniform(z0,z1)
        if p.contains(Point(x,z)) and free(x,z,2) and not at.contains(Point(x,z)): benches.append((x,z,r.random()*6.28))
fields=[]
for g,r in LU:
    if r['class'] in('pitch','playground'):
        sp=dict(r['source_tags'] or []).get('sport')
        for p in polys(g):
            mr=list(p.minimum_rotated_rectangle.exterior.coords); a,b,c=mr[0],mr[1],mr[2]
            if math.dist(a,b)<math.dist(b,c): a,b,c=b,c,mr[3]
            L,W=math.dist(a,b),math.dist(b,c); cc=((a[0]+c[0])/2,(a[1]+c[1])/2)
            k=3 if r['class']=='playground' else {'soccer':0,'basketball':1,'tennis':2,'skateboard':4}.get(sp, 0 if p.area>1500 else 1)
            fields.append((p,[k,round(cc[0],1),round(cc[1],1),round(math.atan2(b[0]-a[0],b[1]-a[1]),3),round(L,1),round(W,1)]))
masts=[]
for g,r in infra:
    if r['class'] in('power_tower',) and g.geom_type=='Point': masts.append((g.x,g.y))
log(len(trees),'trees',len(lamps),'lamps',len(parked),'parked',len(benches),'benches',len(fields),'fields')

# ---------- ground partition ----------
fg=lambda k:shapely.union_all([p for p,f in fields if f[0]==k])
fallback_town=shapely.union_all([urban[0],box(-700,-(31.6385-LAT0)*MY,700,NEWN).intersection(near_town)])
LAYERS=[(1,asph),(10,water),(4,fg(0)),(5,shapely.union_all([fg(1),fg(4)])),(13,fg(2)),(6,fg(3)),(2,side),(7,lots),(11,ballast),(12,paths),(14,shoulder),(3,parks),(8,schools),(9,shapely.union_all([constr,tracks])),(8,shapely.union_all([industrial]))
 ,(15,fallback_town)]
LAYERS=[(m,polys(g)) for m,g in LAYERS]; LT=[STRtree(g) if g else None for m,g in LAYERS]
def sqtri(cx,cz):
    x,z=cx,cz; return [Polygon([(x,z),(x,z+CELL),(x+CELL,z)]),Polygon([(x+CELL,z),(x,z+CELL),(x+CELL,z+CELL)])]
def chunk(k):
    cx,cz=k; x0,z0=X0+cx*CH,Z0+cz*CH; bx=box(x0,z0,x0+CH,z0+CH)
    tris=[t for i in range(8) for j in range(8) for t in sqtri(x0+i*CELL,z0+j*CELL)]; tt=np.array(tris)
    V=[];M=[];I=[];K=[];rem=bx; n=0
    def add(gs,m):
        nonlocal n
        for g in gs:
            for p in (polys(g) if not g.is_empty else []):
                if p.area<.02: continue
                rings=[np.asarray(p.exterior.coords)[:-1]]+[np.asarray(h.coords)[:-1] for h in p.interiors]
                v=np.concatenate(rings); idx=earcut.triangulate_float64(v,np.cumsum([len(r) for r in rings]).astype('u4')).reshape(-1,3)
                a,b,c=v[idx[:,0]],v[idx[:,1]],v[idx[:,2]]; ar=(b[:,0]-a[:,0])*(c[:,1]-a[:,1])-(b[:,1]-a[:,1])*(c[:,0]-a[:,0])
                idx=np.where(ar[:,None]>0,idx[:,::-1],idx)[np.abs(ar)>1e-4]
                V.append(v);M.append(np.full(len(v),m,'u1'));I.append(idx.reshape(-1)+n);n+=len(v)
    for (m,g),t in zip(LAYERS,LT):
        if t is None: continue
        q=t.query(bx,predicate='intersects')
        if not len(q): continue
        u=shapely.union_all([shapely.intersection(g[i],bx) for i in q]).intersection(rem)
        if u.is_empty: continue
        rem=rem.difference(u); shapely.prepare(u); hit=shapely.intersects(u,tt)
        add(shapely.intersection(u,tt[hit]),m)
        if m==1:
            ed=u.boundary.difference(bx.boundary.buffer(.01))
            for s in shapely.get_parts(shapely.line_merge(ed) if ed.geom_type!='LineString' else ed):
                if s.geom_type!='LineString': continue
                s=s.segmentize(12); co=np.asarray(s.coords)
                for a,b in zip(co,co[1:]):
                    if math.dist(a,b)>.05: K.append((*a,*b))
    if not rem.is_empty:
        shapely.prepare(rem); add(shapely.intersection(rem,tt),0)
    V=np.concatenate(V);M=np.concatenate(M);I=np.concatenate(I)
    q=np.round((V-[x0,z0])*200).clip(0,51200).astype('<u2')
    # merge equal vertices of equal material
    key=np.concatenate([q,M[:,None].astype('<u2')],1); uq,inv=np.unique(key,axis=0,return_inverse=True); I=inv.reshape(-1)[I]
    curb=np.round((np.array(K).reshape(-1,4)-[x0,z0,x0,z0])*200).clip(0,51200).astype('<u2')
    return k,uq[:,:2].tobytes(),uq[:,2].astype('u1').tobytes(),I.astype('<u4' if len(uq)>65535 else '<u2').tobytes(),curb.tobytes(),len(uq),len(I),len(curb)
nx,nz=(X1-X0)//CH,(Z1-Z0)//CH
if __name__=='__main__':
    with Pool(4) as P: res=P.map(chunk,[(i,j) for j in range(nz) for i in range(nx)],chunksize=6)
    buf=bytearray();idx=[]
    for k,v,m,i,c,nv,ni,nc in res:
        while len(buf)%4: buf.append(0)
        o=len(buf); buf+=v; buf+=m
        while len(buf)%4: buf.append(0)
        buf+=i
        while len(buf)%4: buf.append(0)
        buf+=c; idx.append([k[0],k[1],o,nv,ni,nc])
    open('client/data/ground.bin','wb').write(buf); log('ground',len(buf)/1e6,'MB verts',sum(i[3] for i in idx),'tris',sum(i[4] for i in idx)//3)
    f1=lambda v:round(float(v),1)
    def pk(l): return [round(float(v)*10) for t in l for v in t]
    def ring(r): return [round(v*10) for c in list(r.coords)[:-1] for v in c]
    H=np.load('data/raw/height.npy')
    json.dump(dict(origin=[LAT0,LON0,MX,MY],bounds=[X0,Z0,X1,Z1],ch=CH,cell=CELL,h=dict(x0=HX0,z0=HZ0,nx=H.shape[1],nz=H.shape[0],d=np.round(H*100).astype(int).ravel().tolist()),
        chunks=idx,names=names,
        nodes=[[f1(n[0]),f1(n[1]),round(noff[i],2),1 if i in sig else 0] for i,n in enumerate(nodes)],
        edges=[[e['a'],e['b'],list(RD).index(e['k']),int(e['ow']),e['n'],(1 if e['el'] else 0)|(2 if e['lift'] else 0)|(4 if e['uc'] else 0)|(8 if e['tu'] else 0),pk(e['g'].coords)] for e in edges],
        classes=[[k,*v] for k,v in RD.items()],
        buildings=[[b['t'],round(b['h']*10),b['s'],b['roof'],ring(b['p'].exterior),*[ring(h) for h in b['p'].interiors]] for b in out],
        rails=[pk(l.coords) for l in rails],pois=pois,signs=signs,hoods=hoods,stops=stops,cross=cross,
        trees=[v for t in trees for v in (round(t[0]*10),round(t[1]*10),t[2],round(t[3]*100))],
        lamps=[v for t in lamps for v in (round(t[0]*10),round(t[1]*10),round(t[2]*100))],parked=[v for t in parked for v in (round(t[0]*10),round(t[1]*10),round(t[2]*100))],
        benches=[v for t in benches for v in (round(t[0]*10),round(t[1]*10),round(t[2]*100))],fields=[f for p,f in fields],masts=pk(masts)),
        open('client/data/world.json','w'),ensure_ascii=False,separators=(',',':'))
    import os; log('world.json',os.path.getsize('client/data/world.json')/1e6,'MB')

"""Fills the open land. Reads the satellite picture (Sentinel-2, already in client/data) and the free ground between roads, buildings and
trees, and writes two things to world.json: `crops`, a 16 m grid of fields with the kind of crop and the direction of its rows, and `lots`,
the free spots inside the city. What grows in a field and what a city plot holds are guesses from the colour of the picture."""
import json,math,numpy as np
from PIL import Image,ImageDraw
P='client/data/world.json'; w=json.load(open(P)); X0,Z0,X1,Z1=w['bounds']; R=4; W,H=(X1-X0)//R,(Z1-Z0)//R
raw=open('client/data/ground.bin','rb').read(); M=Image.new('L',(W,H),0); d=ImageDraw.Draw(M)
for c in w['chunks']:
    o,nv,ni=c[2],c[3],c[4]; v=np.frombuffer(raw,np.uint16,nv*2,o).reshape(-1,2)/100.; m=np.frombuffer(raw,np.uint8,nv,o+nv*4); p=(o+nv*5+3)&~3
    for t in np.frombuffer(raw,np.uint32 if nv>65535 else np.uint16,ni,p).reshape(-1,3): d.polygon([((c[0]*256+v[k][0])/R,(c[1]*256+v[k][1])/R) for k in t],fill=int(m[t[0]]))
g=np.array(M); Q=lambda x,z:((x-X0)/R,(z-Z0)/R); O=Image.new('L',(W,H),0); d=ImageDraw.Draw(O); Bd=np.zeros((H,W),int)
ln=lambda r:[Q(r[i]/10,r[i+1]/10) for i in range(0,len(r),2)]
for b in w['buildings']:
    d.polygon(ln(b[4]),fill=255,outline=255); x,z=Q(b[4][0]/10,b[4][1]/10); Bd[min(H-1,int(z)),min(W-1,int(x))]+=1
for e in w['edges']: d.line(ln(e[6]),fill=255,width=3)
for r in w['rails']: d.line(ln(r if isinstance(r[0],(int,float)) else r[-1]),fill=255,width=4)
solid=np.array(O)>0; T=w['trees']
for i in range(0,len(T),4):
    if T[i+2]!=6: x,z=Q(T[i]/10,T[i+1]/10); d.point([x,z],fill=255)
for f in w['fields']: x,z=Q(f[1],f[2]); r=max(f[4],f[5])/2/R; d.ellipse([x-r,z-r,x+r,z+r],fill=255)
for c in w['campus']: d.polygon(ln(c['r']),fill=255)
for s in w['stops']+w['cross']: x,z=Q(s[0],s[1]); d.ellipse([x-2,z-2,x+2,z+2],fill=255)
occ=np.array(O)>0; I=np.cumsum(np.cumsum(Bd,0),1)
def near(y,x,r): a,c,e,f=max(0,y-r),min(H-1,y+r),max(0,x-r),min(W-1,x+r); return I[c,f]-I[a,f]-I[c,e]+I[a,e]
sat=np.asarray(Image.open('client/data/satellite.jpg').convert('RGB').resize((W,H),Image.BICUBIC)).astype(float)
# ---- fields
C=4; h,wd=H//C,W//C; cell=lambda a:a[:h*C,:wd*C].reshape(h,C,wd,C).mean((1,3)); rgb=np.stack([cell(sat[...,k]) for k in range(3)],-1); r_,g_,b_=rgb[...,0],rgb[...,1],rgb[...,2]
free=(cell((g==0).astype(float))>.95)&(cell(solid.astype(float))==0); dens=np.array([[near(y*C+2,x*C+2,20) for x in range(wd)] for y in range(h)])
k=np.zeros((h,wd),int); lum=rgb.mean(-1); k[free]=3; k[free&(g_>r_*1.06)&(lum>=52)]=2; k[free&(g_>r_*.98)&(lum<66)]=1; k[free&(r_>g_*1.1)&(lum>=150)]=4; k[free&(lum>178)&(r_<g_*1.13)]=5; k[(k==5)&(dens<1)]=4; k[dens>26]=0
# forest and scrub stay as they are
Tg=np.zeros((h,wd)); 
for i in range(0,len(T),4):
    x,z=int((T[i]/10-X0)/16),int((T[i+1]/10-Z0)/16)
    if 0<=x<wd and 0<=z<h: Tg[z,x]+=1
k[Tg>0]=0
ids=np.zeros((h,wd),int); comps=[]
for y in range(h):
    for x in range(wd):
        if not k[y,x] or ids[y,x]: continue
        st=[(y,x)]; ids[y,x]=len(comps)+1; cs=[]
        while st and len(cs)<900:
            a,b=st.pop(0); cs.append((a,b))
            for u,v in ((a+1,b),(a-1,b),(a,b+1),(a,b-1)):
                if 0<=u<h and 0<=v<wd and k[u,v]==k[y,x] and not ids[u,v]: ids[u,v]=len(comps)+1; st.append((u,v))
        for u,v in st: ids[u,v]=0
        t=int(k[y,x])
        if len(cs)<4: 
            for a,b in cs: ids[a,b]=0
            continue
        q=np.array(cs,float); best=(1e18,0)
        for a in range(0,90,5):
            s,c=math.sin(math.radians(a)),math.cos(math.radians(a)); u=q[:,0]*c+q[:,1]*s; v=q[:,0]*-s+q[:,1]*c; U,V=u.max()-u.min()+1,v.max()-v.min()+1
            if U*V<best[0]: best=(U*V,a if U>=V else a+90)
        comps.append([t,best[1]])
rle=[]; 
for v in ids.ravel():
    if rle and rle[-2]==v: rle[-1]+=1
    else: rle+=[int(v),1]
w['crops']=dict(n=wd,c=comps,d=rle)
# ---- plots in the city
f=(~occ)&np.isin(g,[3,9,15]); D=np.zeros((H,W),int); c=f.copy(); n=0
while c.any() and n<12:
    D[c]=n+1; e=c.copy(); e[1:]&=c[:-1]; e[:-1]&=c[1:]; e[:,1:]&=c[:,:-1]; e[:,:-1]&=c[:,1:]; e[0]=e[-1]=False; e[:,0]=e[:,-1]=False; c=e; n+=1
lots=[]; q=D.copy(); rn=np.random.RandomState(7)
roads=[(e[6],e[0]) for e in w['edges'] if w['classes'][e[2]][3]]; rp=np.array([(r[i]/10,r[i+1]/10,r[i+2]/10,r[i+3]/10) for r,_ in roads for i in range(0,len(r)-2,2)])
def face(x,z):
    dx,dz=rp[:,2]-rp[:,0],rp[:,3]-rp[:,1]; t=np.clip(((x-rp[:,0])*dx+(z-rp[:,1])*dz)/(dx*dx+dz*dz+1e-9),0,1); X,Z=rp[:,0]+dx*t,rp[:,1]+dz*t; i=np.argmin((X-x)**2+(Z-z)**2); return math.atan2(X[i]-x,Z[i]-z)
while True:
    y,x=np.unravel_index(q.argmax(),q.shape); v=q[y,x]
    if v<2: break
    s=int(v+(2 if v<4 else 1)); q[max(0,y-s):y+s+1,max(0,x-s):x+s+1]=0
    if near(y,x,32)<9: continue
    X,Z=x*R+X0+2,y*R+Z0+2; rr=min(26,v*R-1); c=sat[max(0,y-1):y+2,max(0,x-1):x+2].mean((0,1)); m=int(g[y,x]); lum_=c.mean()
    kind=1 if m==9 or (lum_>165 and m!=3 and rr>=15) else 0
    if kind==0: u=rn.rand(); kind=0 if rr>=15 or u<.55 else 2 if u<.66 else 3 if u<.84 else 4
    if rr<9 and rn.rand()<.45: continue
    lots.append([kind,round(X,1),round(Z,1),round(face(X,Z),2),round(rr,1)])
w['lots']=[[int(l[0]),*map(float,l[1:])] for l in lots]; json.dump(w,open(P,'w'),ensure_ascii=False,separators=(',',':'))
import collections
print('fields',collections.Counter(c[0] for c in comps),'cells',{i:int((k==i).sum()) for i in range(6)},'lots',collections.Counter(l[0] for l in lots),len(rle))

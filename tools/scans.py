"""Fetches the Poly Haven scans (CC0) the game uses and turns them into client/assets/walls_*.webp and leaf_*.webp."""
import json, sys, os, io, math, random, tempfile, urllib.request
import numpy as np
from concurrent.futures import ThreadPoolExecutor as P
from PIL import Image, ImageDraw
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "client", "assets"); out = os.path.abspath(out); os.chdir(tempfile.mkdtemp())
def g(u,o=None):
    r=urllib.request.Request(u,headers={'User-Agent':'game-asset-fetch'}); d=urllib.request.urlopen(r,timeout=40).read()
    if o: open(o,'wb').write(d)
    return d
J=[]
def meta(n): return json.loads(g('https://api.polyhaven.com/files/'+n))
for n,a in [('jacaranda_tree','leaves_'),('island_tree_01','leaves_'),('shrub_02',''),('shrub_04','')]:
    f=meta(n); L={k.lower():k for k in f}; m={'d':L.get(a+'diff') or L['diffuse'],'a':L.get(a+'alpha') or L['alpha']}
    for s,k in m.items(): J.append((f[k]['1k']['jpg']['url'],f'L_{n}_{s}.jpg'))
for n in 'white_stucco_02 painted_plaster_wall sandstone_blocks_08 clay_roof_tiles_03 palm_tree_bark eucalyptus_bark concrete_wall_008 white_plaster_rough_01'.split():
    f=meta(n); L={k.lower():k for k in f}
    for s,k in (('d','diffuse'),('n','nor_gl'),('r','rough')): J.append((f[L[k]]['1k']['jpg']['url'],f'{n}_{s}.jpg'))
with P(6) as p: list(p.map(lambda x:g(*x),J))
lin=lambda a:np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4); srgb=lambda a:np.where(a<=.0031308,a*12.92,1.055*np.clip(a,0,1)**(1/2.4)-.055)
L='white_stucco_02 painted_plaster_wall sandstone_blocks_08 clay_roof_tiles_03 palm_tree_bark eucalyptus_bark concrete_wall_008 white_plaster_rough_01'.split(); C=[];N=[]
for n in L:
    a=lin(np.asarray(Image.open(n+'_d.jpg').convert('RGB').resize((512,512),Image.LANCZOS),float)/255); a=a/a.mean((0,1))*.5; C.append((srgb(np.clip(a,0,1))*255+.5).astype('uint8'))
    m=np.asarray(Image.open(n+'_n.jpg').convert('RGB').resize((512,512),Image.LANCZOS)).copy(); m[...,2]=np.asarray(Image.open(n+'_r.jpg').convert('L').resize((512,512),Image.LANCZOS)); N.append(m)
Image.fromarray(np.concatenate(C)).save(out+'/walls_c.webp',quality=82,method=6); Image.fromarray(np.concatenate(N)).save(out+'/walls_n.webp',quality=84,method=6)
def rgba(n): d=Image.open(f'L_{n}_d.jpg').convert('RGB'); a=Image.open(f'L_{n}_a.jpg').convert('L'); d.putalpha(a); return d
def crop(im,boxes,turn=0):
    r=[]
    for b in boxes:
        q=im.crop([int(v*1024/400) for v in b]); q=q.rotate(turn[boxes.index(b)] if isinstance(turn,list) else turn,expand=True); r.append(q.crop(q.getchannel('A').point(lambda v:255*(v>90)).getbbox()))
    return r   # every leaf ends up with its stem on the left
I=rgba('island_tree_01'); ficus=crop(I,[(5,5,60,160),(65,5,140,158),(143,8,196,145),(205,16,262,147),(5,248,76,392),(85,228,145,396),(168,238,228,396)],-90)
E=rgba('shrub_02'); euc=crop(E,[(66,115,122,336),(206,128,248,332),(276,160,318,330),(333,155,378,328),(285,10,312,165),(338,10,360,148)],-90)
B=rgba('shrub_04'); bush=crop(B,[(62,38,90,130),(222,28,254,150),(183,160,224,245),(252,152,288,234),(103,255,142,368),(160,280,202,372),(230,272,264,352)],-90)
J=rgba('jacaranda_tree'); jac=crop(J,[(62,5,398,190),(95,232,400,398),(0,128,172,278)],[0,180,0])
def tint(im,rgb,k=1): a=np.asarray(im).astype(float).copy(); a[...,:3]=np.clip(a[...,:3]*np.array(rgb)*k,0,255); return Image.fromarray(a.astype('uint8'))
def card(name,leaves,ln,nl,nt,mul,spread=.55,flowers=None,single=False,seed=1):
    R=random.Random(seed); S=1024; im=Image.new('RGBA',(S,S)); 
    def put(l,x,y,a,length,k,m=mul):
        w=max(2,int(length)); h=max(2,int(l.height*length/l.width)); q=tint(l.resize((w,h),Image.LANCZOS),m,k); pad=Image.new('RGBA',(2*w,max(2*h,2)+2)); pad.alpha_composite(q,(w,pad.height//2-h//2)); q=pad.rotate(-math.degrees(a),Image.BICUBIC,expand=True); X,Y=int(x-q.width/2),int(y-q.height/2)
        if X<0 or Y<0 or X+q.width>S or Y+q.height>S:
            c=Image.new('RGBA',(S,S)); c.paste(q,(X,Y)); im.alpha_composite(c)
        else: im.alpha_composite(q,(X,Y))
    from PIL import ImageDraw
    for t in range(nt):
        dep=t/nt; a0=R.random()*6.283; r0=(1-dep)*(250 if single else 300)*math.sqrt(R.random()); T=110+R.random()*170; x,y=512+math.cos(a0)*r0,512+math.sin(a0)*r0; a=a0+(R.random()-.5)*1.9; tone=.55+dep*.6+(R.random()-.5)*.16
        if single: put(R.choice(leaves),x,y,a,ln*(.75+R.random()*.5),tone); 
        else:
            bend=(R.random()-.5)*.16; st=T/nl; p=[]
            for i in range(nl+1):
                p.append((x,y,a)); x+=math.cos(a)*st; y+=math.sin(a)*st; a+=bend
                if math.hypot(x-512,y-512)>430: break
            if len(p)>1: ImageDraw.Draw(im).line([q[:2] for q in p],fill=(int(70*tone),int(56*tone),int(38*tone),255),width=4)
            for i,(px,py,pa) in enumerate(p):
                for sd in(-1,1): put(R.choice(leaves),px,py,pa+sd*(spread+R.random()*.5),ln*(.7+R.random()*.5)*(1-i/nl*.25),tone*(.85+R.random()*.3))
        if flowers and R.random()<flowers:
            d=ImageDraw.Draw(im); cx,cy=512+math.cos(a0)*(r0+150),512+math.sin(a0)*(r0+150)
            for _ in range(60):
                fx,fy=cx+R.gauss(0,34),cy+R.gauss(0,34); s=5+R.random()*7; v=.6+R.random()*.5; d.ellipse((fx-s,fy-s*.7,fx+s,fy+s*.7),fill=(int(132*v),int(104*v),int(188*v),255))
    a=np.asarray(im.resize((768,768),Image.LANCZOS)).astype(float); al=a[...,3:]/255; av=(a[...,:3]*al).sum((0,1))/al.sum(); a[...,:3]=np.where(al>.02,a[...,:3],av)
    q=Image.fromarray(a.astype('uint8')); q.save(f'{out}/leaf_{name}.webp',quality=80,method=6,exact=True); return q
Q=[card('0',ficus,70,9,44,(1.3,1.42,1.2)),card('3',euc,112,8,44,(1.1,1.28,1.05),.35),card('4',euc,62,12,66,(1.25,1.3,1.22),.5,seed=4),card('5',jac,235,0,62,(1.1,1.28,.9),single=True,flowers=.3,seed=3),card('6',bush,62,8,50,(1.05,1.28,.9),seed=5)]

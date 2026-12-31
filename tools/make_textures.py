"""Original procedural, tileable ground textures -> client/assets/ground_{c,n}.webp (512 x 512*8)."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
N=512; rg=np.random.default_rng(5)
def nz(s,seed=None): a=gaussian_filter(rg.standard_normal((N,N)),s,mode='wrap'); return a/a.std()
def fbm(b,o=4): return sum(nz(b/2**i)*.55**i for i in range(o))
def mix(a,b,t): return a*(1-t[...,None])+b*t[...,None]
C=[];H=[];Rg=[]
def put(c,h,r): C.append(np.clip(c,0,255)); H.append(h); Rg.append(np.clip(r,0,1)*np.ones((N,N)))
g=np.full((N,N,3),1.)
yy,xx=np.mgrid[0:N,0:N]
# 0 asphalt: aggregate + cracks + stains
ag=nz(.8); st=fbm(60,3); ph=fbm(90,2); w=np.abs(ph+nz(9)*.12); crack=np.exp(-(w/.012)**2)*(nz(50)>.5)
c=g*np.array([118,117,115])+ag[...,None]*15+st[...,None]*7+(np.maximum(0,nz(.7)-2))[...,None]*40; c=c*(1-.55*crack[...,None]); put(c,ag*.5-crack*3,.86+ag*.03)
# 1 pavers 20x10cm herringbone-ish running bond (tile = 2 m)
bw,bh=512//10,512//20
bh=N/20; bw=N/10; r=(yy//bh); X=(xx+(r%2)*bw/2)%N; cx=(X//bw); fx=(X%bw); fy=(yy%bh)
e=np.minimum(np.minimum(fx,bw-fx),np.minimum(fy,bh-fy)); j=np.clip(e/2.2,0,1); tone=rg.random((21,11))[r.astype(int),cx.astype(int)]
c=mix(g*np.array([96,90,82]),(g*np.array([176,168,157]))*(.86+.24*tone[...,None])+nz(1)[...,None]*7+st[...,None]*5,j); put(c,j*2.5+nz(1)*.15,.85)
# 2 grass
f=nz(.8)*.6+nz(2)*.6+fbm(40,3)*.5; c=g*np.array([92,112,56])+f[...,None]*np.array([20,21,12]); dry=np.clip(fbm(50,3)*.5-.2,0,1); c=mix(c,g*np.array([146,132,84])+f[...,None]*16,dry*.7); put(c,f*1.6,.95)
# 3 dirt / soil
f=fbm(30,5); c=g*np.array([170,148,118])+f[...,None]*np.array([13,12,10])+nz(.8)[...,None]*9; put(c,f*.8+nz(1.2)*.7,.97)
# 4 concrete slabs 
ex=np.minimum(xx%256,256-xx%256);ey=np.minimum(yy%256,256-yy%256); jn=np.clip(np.minimum(ex,ey)/2.,0,1); c=mix(g*90,g*np.array([172,168,160])+fbm(50,4)[...,None]*7+nz(.8)[...,None]*4,jn); put(c,jn*2+nz(1)*.15,.88)
# 5 gravel ballast
a=nz(2.4); b=nz(1.2); c=g*np.array([138,130,121])+a[...,None]*24+b[...,None]*13; put(c,a*3+b*1.4,.95)
# 6 plain rubber
c=g*np.array([190,190,190])+nz(.9)[...,None]*9; put(c,nz(.9)*.4,.9)
# 7 artificial turf / fine grass
f=nz(.7)+nz(1.5)*.5; c=g*np.array([86,128,62])+f[...,None]*np.array([13,16,10]); put(c,f*1.2,.95)
nl=[]
for h,r in zip(H,Rg):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*.5; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*.5; k=.55; n=np.stack([-dx*k,-dy*k,np.ones_like(dx)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True)
    nl.append(np.stack([n[...,0]*127+128,n[...,1]*127+128,r*255],-1))
Image.fromarray(np.concatenate(C).astype('u1')).save('client/assets/ground_c.webp',quality=86); Image.fromarray(np.concatenate(nl).clip(0,255).astype('u1')).save('client/assets/ground_n.webp',quality=88)

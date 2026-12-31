"""Elevation (Terrarium tiles) + Sentinel-2 true-colour crop, both open data on AWS."""
import urllib.request, io, math, json, numpy as np, re
from PIL import Image
from geo import *
def get(u): return urllib.request.urlopen(u,timeout=60).read()
Z=13
def tx(lon): return (lon+180)/360*2**Z
def ty(lat): r=math.radians(lat); return (1-math.asinh(math.tan(r))/math.pi)/2*2**Z
P=.03
x0,x1=int(tx(BB[0]-P)),int(tx(BB[2]+P)); y0,y1=int(ty(BB[3]+P)),int(ty(BB[1]-P))
M=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256))
for i in range(x0,x1+1):
  for j in range(y0,y1+1):
    a=np.asarray(Image.open(io.BytesIO(get(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{Z}/{i}/{j}.png'))).convert('RGB')).astype(float)
    M[(j-y0)*256:(j-y0+1)*256,(i-x0)*256:(i-x0+1)*256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
from scipy.ndimage import gaussian_filter,map_coordinates
M=gaussian_filter(M,4)   # ~16 m px -> 65 m sigma: hills stay, building/DSM noise goes
X=np.arange(HX0,HX1+1,CELL);Zs=np.arange(HZ0,HZ1+1,CELL)
lon=LON0+X/MX; lat=LAT0-Zs/MY
c=(np.array([tx(l) for l in lon])-x0)*256-.5; r=(np.array([ty(l) for l in lat])-y0)*256-.5
H=map_coordinates(M,np.meshgrid(r,c,indexing='ij'),order=1)
print('elev',H.min(),H.max(),H.shape); np.save('data/raw/height.npy',H.astype('f4'))
# Sentinel-2: least cloudy recent summer/autumn scene
import rasterio, os
from rasterio.warp import transform, reproject, Resampling
from rasterio.transform import from_bounds
os.environ.update(AWS_NO_SIGN_REQUEST='YES',GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR')
B='https://sentinel-cogs.s3.us-west-2.amazonaws.com/'
best=('sentinel-s2-l2a-cogs/36/S/XA/2026/11/S2C_36SXA_20261120_0_L2A/',)  # 0.006% cloud
print(best)
W,Hh=(HX1-HX0)//10,(HZ1-HZ0)//10
dst=np.zeros((3,Hh,W),'uint8')
w,e=LON0+HX0/MX,LON0+HX1/MX; n_,s=LAT0-HZ0/MY,LAT0-HZ1/MY
with rasterio.open('/vsicurl/'+B+best[0]+'TCI.tif') as d:
  reproject(rasterio.band(d,[1,2,3]),dst,dst_transform=from_bounds(w,s,e,n_,W,Hh),dst_crs='EPSG:4326',resampling=Resampling.cubic)
Image.fromarray(dst.transpose(1,2,0)).save('client/data/satellite.jpg',quality=88); print(dst.mean((1,2)))

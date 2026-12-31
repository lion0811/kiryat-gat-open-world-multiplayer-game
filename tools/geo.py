import math
BB=(34.7375,31.5765,34.8065,31.6555)
LAT0,LON0=31.611,34.771
MX=111320*math.cos(math.radians(LAT0)); MY=110900
CH=256; CELL=32
# height grid + satellite cover chunk-aligned bounds plus an outer rim
X0,X1=-13*CH,14*CH; Z0,Z1=-20*CH,15*CH
HX0,HX1=X0-2048,X1+2048; HZ0,HZ1=Z0-2048,Z1+2048
def xy(lon,lat): return ((lon-LON0)*MX,-(lat-LAT0)*MY)

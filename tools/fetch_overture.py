"""Fetch Kiryat Gat from Overture Maps (OSM + open building footprints) on AWS S3 (anonymous)."""
import sys, json, pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow.compute as pc, pyarrow as pa
from concurrent.futures import ThreadPoolExecutor
import os
REL='release/2026-12-16.0'; BB=(34.735,31.575,34.835,31.655)
import urllib.request
s3=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ.get('HTTPS_PROXY') or None,tls_ca_file_path=os.environ.get('SSL_CERT_FILE') or '/root/.ccr/ca-bundle.crt')
def run(theme,typ):
    sel=fs.FileSelector(f'overturemaps-us-west-2/{REL}/theme={theme}/type={typ}/')
    files=[f for f in s3.get_file_info(sel) if f.path.endswith('.parquet')]
    def one(f):
        out=[]
        p=pq.ParquetFile(s3.open_input_file(f.path)); md=p.metadata
        idx={md.row_group(0).column(i).path_in_schema:i for i in range(md.num_columns)}
        for g in range(md.num_row_groups):
            r=md.row_group(g); st=lambda k:r.column(idx[k]).statistics
            a,b,c,d=(st('bbox.'+k) for k in('xmin','xmax','ymin','ymax'))
            if a.min>BB[2] or b.max<BB[0] or c.min>BB[3] or d.max<BB[1]: continue
            t=p.read_row_group(g); bb=t['bbox'].combine_chunks() 
            x0,x1,y0,y1=(pc.struct_field(bb,k) for k in('xmin','xmax','ymin','ymax'))
            m=pc.and_(pc.and_(pc.less(x0,BB[2]),pc.greater(x1,BB[0])),pc.and_(pc.less(y0,BB[3]),pc.greater(y1,BB[1])))
            t=t.filter(m)
            if t.num_rows: out.append(t)
        return out
    with ThreadPoolExecutor(24) as ex: ts=[t for o in ex.map(one,files) for t in o]
    if ts:
        t=pa.concat_tables(ts,promote_options='permissive'); pq.write_table(t,f'data/raw/{typ}.parquet'); print(typ,t.num_rows,flush=True)
    else: print(typ,0)
for a in sys.argv[1:]: run(*a.split('/'))

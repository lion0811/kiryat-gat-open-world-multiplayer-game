"""client/ -> dist/ for claude.ai: same files, binaries wrapped as base64 JSON."""
import base64, pathlib, shutil
R = pathlib.Path(__file__).resolve().parent.parent; S, D = R / 'client', R / 'dist'
for f in S.rglob('*'):
    if not f.is_file(): continue
    o = D / f.relative_to(S); o.parent.mkdir(parents=True, exist_ok=True)
    if f.suffix in ('.glb', '.bin'): o.with_name(o.name + '.json').write_text('{"d":"' + base64.b64encode(f.read_bytes()).decode() + '"}')
    else: shutil.copyfile(f, o)

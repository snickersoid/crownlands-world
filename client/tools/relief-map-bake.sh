#!/bin/bash
# Джарвис 20.10 (карта рельефа): запечь подложку карты мира → webp + relief-map-meta.ts
set -e
CL=$(cd "$(dirname "$0")/.." && pwd)
node "$CL/tools/relief-map-bake.mjs"
python3 - "$CL" <<'PY'
import sys, json, hashlib, os, glob
from PIL import Image
cl = sys.argv[1]
j = json.load(open('/tmp/relief-map.json'))
W, H = j['W'], j['H']
im = Image.frombytes('RGBA', (W, H), open('/tmp/relief-map.rgba', 'rb').read())
q = int(os.environ.get('RM_Q', '70'))
tmp = '/tmp/relief-map.webp'
im.save(tmp, 'WEBP', quality=q, alpha_quality=100, method=6)
b = open(tmp, 'rb').read()
sha = hashlib.sha256(b).hexdigest()[:10]
name = 'relief-map-v1-%s.webp' % sha
for old in glob.glob(cl + '/public/assets/relief/relief-map-v1-*.webp'):
    os.remove(old)
open(cl + '/public/assets/relief/' + name, 'wb').write(b)
meta = {'url': 'assets/relief/' + name, 'W': W, 'H': H, 'bytes': len(b), 'aN': j['aN'], 'labels': j['labels']}
open(cl + '/src/environment/relief-map-meta.ts', 'w').write(
    '// Джарвис 20.10 (карта рельефа): запечено client/tools/relief-map-bake.sh — не править руками.\n'
    'export const RELIEF_MAP: { url: string; W: number; H: number; bytes: number; aN: number[]; labels: { name: string; kind: string; d: number[]; h: number; dom: number }[] } = '
    + json.dumps(meta, ensure_ascii=False) + ';\n')
print('webp', name, len(b), 'bytes')
im.resize((1024, 512)).convert('RGB').save('/tmp/relief-map-prev.jpg', quality=80)
PY
python3 "$CL/tools/relief-map-lite.py" "$CL"   # Джарвис 20.10 (карта для всех): облегчённая 2048×1024

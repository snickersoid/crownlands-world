#!/usr/bin/env python3
# Джарвис 20.10 (карта для всех, Олег: «чтобы люди могли определиться, какие земли покупать после открытия рынка 27.10»):
# облегчённая подложка карты мира 2048×1024 (≤ ~120 КБ, в памяти ~8 МБ) из большой 4096×2048 — для всех игроков.
# Запуск: python3 client/tools/relief-map-lite.py (сам вызывается в конце relief-map-bake.sh). Пишет
# public/assets/relief/relief-map-v1-lite-<sha10>.webp и src/environment/relief-map-lite-meta.ts. Не править руками выход.
import sys, os, glob, json, hashlib, io
from PIL import Image
cl = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..'))
big = [f for f in glob.glob(cl + '/public/assets/relief/relief-map-v1-*.webp') if '-lite-' not in f]
assert len(big) == 1, big
im = Image.open(big[0]).convert('RGBA')
W, H = im.width // 2, im.height // 2
rgb = im.convert('RGB').resize((W, H), Image.LANCZOS)
# альфа: 255 — суша, 250 — вода (holo-map: > 252 — суша); суша, если в клетке 2×2 суши больше половины
a = im.getchannel('A').point(lambda v: 255 if v > 252 else 0).resize((W, H), Image.BOX).point(lambda v: 255 if v >= 128 else 250)
out = Image.merge('RGBA', (*rgb.split(), a))
LIM = int(os.environ.get('RM_LITE_MAX', '122000'))
b = None
for q in (72, 66, 60, 54, 48, 42, 36):
    buf = io.BytesIO(); out.save(buf, 'WEBP', quality=q, alpha_quality=100, method=6); b = buf.getvalue()
    if len(b) <= LIM: break
sha = hashlib.sha256(b).hexdigest()[:10]
for old in glob.glob(cl + '/public/assets/relief/relief-map-v1-lite-*.webp'):
    os.remove(old)
name = 'relief-map-v1-lite-%s.webp' % sha
open(cl + '/public/assets/relief/' + name, 'wb').write(b)
meta = {'url': 'assets/relief/' + name, 'W': W, 'H': H, 'bytes': len(b), 'q': q}
open(cl + '/src/environment/relief-map-lite-meta.ts', 'w').write(
    '// Джарвис 20.10 (карта для всех): запечено client/tools/relief-map-lite.py — не править руками.\n'
    'export const RELIEF_MAP_LITE: { url: string; W: number; H: number; bytes: number; q: number } = '
    + json.dumps(meta) + ';\n')
print('lite', name, len(b), 'bytes, q', q)

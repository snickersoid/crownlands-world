// APL-TEX: после конвертации (k2.mjs) записать sha1 исходников в tools/ktx2/k2-src.json и собрать список (k2-guard).
// node k2-manifest.mjs <client-dir> [batch.log]
import fs from 'fs'; import crypto from 'crypto'; import path from 'path';
const root = path.resolve(process.argv[2]); const A = path.join(root, 'public/assets');
const old = fs.existsSync(path.join(root, 'tools/ktx2/k2-src.json')) ? JSON.parse(fs.readFileSync(path.join(root, 'tools/ktx2/k2-src.json'), 'utf8')) : {};
const okNames = new Set();
if (process.argv[3]) for (const l of fs.readFileSync(process.argv[3], 'utf8').split('\n')) { try { const o = JSON.parse(l); if (o.f && o.notKtx === 0) okNames.add(o.f); } catch {} }
const res = { ...old };
for (const f of fs.readdirSync(A, { recursive: true }).filter((f) => f.endsWith('.k2.glb'))) {
  const n = f.replace(/\.k2\.glb$/, ''); const g = path.join(A, n + '.glb');
  if (!fs.existsSync(g)) continue;
  if (okNames.size && !okNames.has(path.basename(n) + '.glb') && !old[n]) continue;
  const k = path.join(A, f);
  if (old[n] && fs.statSync(k).mtimeMs < fs.statSync(g).mtimeMs) { delete res[n]; continue; }   // копия старше исходника
  res[n] = crypto.createHash('sha1').update(fs.readFileSync(g)).digest('hex');
}
const sorted = Object.fromEntries(Object.entries(res).sort());
fs.mkdirSync(path.join(root, 'tools/ktx2'), { recursive: true });
fs.writeFileSync(path.join(root, 'tools/ktx2/k2-src.json'), JSON.stringify(sorted, null, 0).replace(/","/g, '",\n"'));
console.log('k2-src entries', Object.keys(sorted).length);

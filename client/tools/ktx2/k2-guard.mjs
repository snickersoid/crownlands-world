// APL-TEX 27.11: перед vite build (Dockerfile.world) сверяет KTX2-копии моделей. Без зависимостей.
// k2-src.json: { "<путь от assets без .glb>": "<sha1 исходного .glb, из которого сделан .k2.glb>" }.
// Модель остаётся в src/assets/ktx2-list.ts, только если её .glb не менялся и рядом есть .k2.glb;
// иначе выкидывается — игроки на Apple получают обычный GLB (новую модель), а не устаревшую копию.
import fs from 'fs'; import crypto from 'crypto'; import path from 'path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const A = path.join(root, 'public/assets');
const src = JSON.parse(fs.readFileSync(path.join(root, 'tools/ktx2/k2-src.json'), 'utf8'));
const keep = [], drop = [];
for (const [n, h] of Object.entries(src)) {
  const g = path.join(A, n + '.glb'), k = path.join(A, n + '.k2.glb');
  let ok = false;
  try { ok = fs.existsSync(k) && crypto.createHash('sha1').update(fs.readFileSync(g)).digest('hex') === h; } catch { ok = false; }
  (ok ? keep : drop).push(n);
}
keep.sort();
const out = `// APL-TEX 27.11: модели с KTX2-копией <имя>.k2.glb. Генерирует tools/ktx2/k2-guard.mjs (при сборке) из k2-src.json — руками не править.\nexport const K2_LIST: readonly string[] = ${keep.length ? "'" + keep.join(' ') + "'.split(' ')" : '[]'};\n`;
fs.writeFileSync(path.join(root, 'src/assets/ktx2-list.ts'), out);
console.log(`[k2-guard] KTX2 models: ${keep.length}, dropped (glb changed or no .k2.glb): ${drop.length}${drop.length ? ' — ' + drop.slice(0, 20).join(', ') : ''}`);

// Оптимизация моделей открытого мира (Олег 30.09: «долго грузится, нужно под тысячи игроков»).
// node optimize_models.mjs <src_dir> <out_dir> — упрощает сетку (meshoptimizer), встроенные PNG → WebP 1024.
// Геометрия Meshy «сырая» (лук 101k треугольников, ратуши до 155k) — главный вес и нагрузка на GPU.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const [src, out] = process.argv.slice(2);
// ratio — доля треугольников, к которой стремимся; error — предел искажения формы (доля размера модели).
const RULES = [
  { re: /^townhall_\d\.glb$/, ratio: 0.22, error: 0.004 },
  { re: /^hero_citadel\.glb$/, ratio: 0.3, error: 0.002 },
  { re: /^(bow_|sword_|shield_|frostblade)/, ratio: 0.1, error: 0.003 },
  { re: /^(witch|midnight_regent|supreme_commander|crown_guard|beregina|forest_warden)/, ratio: 0.45, error: 0.0015 },
  { re: /^(walker|horse|dragon_|dragonet_|cave_dragon|boss_)/, ratio: 0.45, error: 0.0015 },
];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

function tris(doc) {
  let t = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const idx = p.getIndices(), pos = p.getAttribute('POSITION');
    t += idx ? idx.getCount() / 3 : (pos ? pos.getCount() / 3 : 0);
  }
  return Math.round(t);
}

fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src).filter((x) => x.endsWith('.glb'))) {
  const rule = RULES.find((r) => r.re.test(f));
  if (!rule) continue;
  const inPath = path.join(src, f), outPath = path.join(out, f);
  try {
    const doc = await io.read(inPath);
    const t0 = tris(doc), s0 = fs.statSync(inPath).size;
    await doc.transform(
      dedup(),
      weld(),
      simplify({ simplifier: MeshoptSimplifier, ratio: rule.ratio, error: rule.error, lockBorder: false }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], slots: /.*/, quality: 82 }),
      // keepLeaves: пустые узлы (точки крепления оружия/рук) НЕ удаляем — на них опирается код
      prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
    );
    await io.write(outPath, doc);
    const t1 = tris(doc), s1 = fs.statSync(outPath).size;
    console.log(`${f.padEnd(34)} tris ${String(t0).padStart(7)} -> ${String(t1).padStart(7)} | ${(s0 / 1048576).toFixed(2)} MB -> ${(s1 / 1048576).toFixed(2)} MB`);
  } catch (e) {
    console.log(`${f} ERR ${e.message}`);
  }
}

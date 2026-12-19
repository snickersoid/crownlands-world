// APL-TEX: GLB -> копия с KTX2 (Basis) текстурами. Геометрия/анимации/материалы не трогаются.
// node k2.mjs <in.glb> <out.glb>   (PATH должен содержать ktx из KTX-Software 4.4)
// цвет/свечение/AO/MR -> ETC1S (quality 255, на Apple -> ETC2 4 бит/пиксель), нормали -> UASTC+zstd (-> ASTC 4x4).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { toktx, Mode } from '@gltf-transform/cli';
import sharp from 'sharp';
import fs from 'fs';
const [inPath, outPath] = process.argv.slice(2);
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(inPath);
const pot = (n) => { let p = 4; while (p * 2 <= n) p *= 2; return p; };
const vram = { before: 0 };
for (const t of doc.getRoot().listTextures()) {
  const img = t.getImage(); if (!img) continue;
  const md = await sharp(Buffer.from(img)).metadata();
  const w = md.width, h = md.height; vram.before += w * h * 4 * 4 / 3;
  const tw = pot(w), th = pot(h);
  const okFmt = md.format === 'png' || md.format === 'jpeg';
  if (okFmt && tw === w && th === h) continue;
  let s = sharp(Buffer.from(img)); if (tw !== w || th !== h) s = s.resize(tw, th, { fit: 'fill', kernel: 'lanczos3' });
  t.setImage(new Uint8Array(await s.png().toBuffer())).setMimeType('image/png');
}
await doc.transform(
  toktx({ mode: Mode.UASTC, slots: /normal/i, encoder: sharp, level: 2, rdo: true, rdoLambda: Number(process.env.K2_LAMBDA || 1), zstd: 18, mipmaps: true }),
  toktx({ mode: Mode.ETC1S, encoder: sharp, quality: 255, compression: 2, mipmaps: true }),
);
const left = doc.getRoot().listTextures().filter((t) => t.getMimeType() !== 'image/ktx2').length;
await io.write(outPath, doc);
console.log(JSON.stringify({ f: inPath.split('/').pop(), in: fs.statSync(inPath).size, out: fs.statSync(outPath).size, vramBefore: Math.round(vram.before), notKtx: left }));

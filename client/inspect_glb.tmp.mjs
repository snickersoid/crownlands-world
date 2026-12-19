// node inspect_glb.mjs <files...> — текстуры (тип, размер, разрешение) и геометрия
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) {
  try {
    const doc = await io.read(f);
    const root = doc.getRoot();
    let verts = 0, tris = 0;
    for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
      const pos = p.getAttribute('POSITION'); verts += pos ? pos.getCount() : 0;
      const idx = p.getIndices(); tris += idx ? idx.getCount() / 3 : (pos ? pos.getCount() / 3 : 0);
    }
    const tex = [];
    for (const t of root.listTextures()) {
      const img = t.getImage(); let wh = '?';
      try { const md = await sharp(Buffer.from(img)).metadata(); wh = md.width + 'x' + md.height; } catch {}
      tex.push(`${t.getMimeType()} ${wh} ${Math.round(img.byteLength / 1024)}KB`);
    }
    const ext = root.listExtensionsUsed().map((e) => e.extensionName).join(',');
    console.log(f.split('/').pop(), '| verts', verts, 'tris', Math.round(tris), '| anims', root.listAnimations().length, '| skins', root.listSkins().length, '| tex:', tex.join('; ') || '-', '| ext:', ext || '-');
  } catch (e) { console.log(f, 'ERR', e.message); }
}

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, normals } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read('/tmp/azure_sovereign.glb');
for (const mesh of doc.getRoot().listMeshes())
  for (const p of mesh.listPrimitives()) { if(p.getAttribute('NORMAL')) p.setAttribute('NORMAL', null); }
await doc.transform(dedup(), weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.035, error: 0.04 }),
  normals({ overwrite: true }), weld(), prune());
for (const m of doc.getRoot().listMaterials()) { m.setBaseColorFactor([0.09,0.22,0.62,1.0]); m.setMetallicFactor(0.5); m.setRoughnessFactor(0.4); }
const p = doc.getRoot().listMeshes()[0].listPrimitives()[0];
console.log('tris', Math.round(p.getIndices().getCount()/3), 'verts', p.getAttribute('POSITION').getCount());
await io.write('/tmp/boss_sovereign.glb', doc);

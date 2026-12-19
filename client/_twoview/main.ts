import * as pc from 'playcanvas';
import { HumanoidRig, palmOffset } from '../src/entities/humanoid-rig';
import { ModelStore } from '../src/assets/models';
const q = new URLSearchParams(location.search);
const M = q.get('m') ?? 'crown-guard-anim';
const ROT = (q.get('rot') ?? '151,6,-94').split(',').map(Number);
const WSC = parseFloat(q.get('wsc') ?? '0.6');
const MODE = q.get('mode') ?? 'walk';
const PH = parseFloat(q.get('ph') ?? '-1');
const KIND = parseInt(q.get('kind') ?? '0');
const REST = parseFloat(q.get('rest') ?? '1');
const yaw = parseFloat(q.get('yaw') ?? '0');
const canvas = document.getElementById('c') as HTMLCanvasElement;
canvas.width = 700; canvas.height = 900;
const app = new pc.Application(canvas, { graphicsDeviceOptions: { preserveDrawingBuffer: true } });
app.start();
const cam = new pc.Entity(); cam.addComponent('camera', { clearColor: new pc.Color(0.3, 0.34, 0.4), fov: 35, nearClip: 0.05 });
const R = 8.5; cam.setPosition(R * Math.sin(yaw * Math.PI / 180), 2.2, R * Math.cos(yaw * Math.PI / 180)); cam.lookAt(0, 1.9, 0); app.root.addChild(cam);
const l = new pc.Entity(); l.addComponent('light', { type: 'directional', intensity: 1.6 }); l.setEulerAngles(45, 30, 0); app.root.addChild(l);
const l2 = new pc.Entity(); l2.addComponent('light', { type: 'directional', intensity: 0.8 }); l2.setEulerAngles(40, 200, 0); app.root.addChild(l2);
app.scene.ambientLight = new pc.Color(0.6, 0.6, 0.65);
(async () => {
  const store = new ModelStore(app);
  await store.ensure([M as any, 'sword2h' as any]);
  const inst = store.instantiate(M as any)!;
  const holder = new pc.Entity(); app.root.addChild(holder);
  const model = inst.entity; const s = 1.2 * 1.58; model.setLocalScale(s, s, s); holder.addChild(model);
  let minY = Infinity;
  for (const c of model.findComponents('render') as pc.RenderComponent[]) for (const mi of c.meshInstances || []) minY = Math.min(minY, mi.aabb.getMin().y);
  const lp = model.getLocalPosition(); model.setLocalPosition(lp.x, lp.y - minY, lp.z);
  const w = store.instantiate('sword2h' as any)!.entity;
  let bone: pc.Entity | null = null; const qq: pc.Entity[] = [model];
  while (qq.length) { const e = qq.shift()!; const bn = (e.name ?? '').toLowerCase(); if ((bn.includes('handslot') && bn.includes('r')) || bn === 'hand.r' || (bn.includes('hand') && bn.includes('r') && !bn.includes('left'))) { bone = e; break; } for (const c of e.children) if (c instanceof pc.Entity) qq.push(c); }
  bone!.addChild(w); w.setLocalScale(WSC, WSC, WSC); w.setLocalPosition(palmOffset(bone!)); w.setLocalEulerAngles(ROT[0], ROT[1], ROT[2]); w.translateLocal(0, 0.585 * WSC - 0.044, 0);
  const rig0 = new HumanoidRig(model);
  if (MODE === 'body') {
    const fwd = model.getWorldTransform().getZ(new pc.Vec3()).normalize();
    if (M === 'body-f-anim') { rig0.posture(1, fwd, 0); (rig0 as any).poise(1, fwd); } else rig0.armsDown(1, fwd, 1, 0);
  } else {
    const clip = inst.animations.find((n: string) => /walk|run/i.test(n)) ?? inst.animations[0];
    inst.animator!.play(clip); inst.animator!.setSpeed(1); inst.animator!.update(0.27); inst.animator!.setSpeed(0);
    if (q.has('stand')) { model.syncHierarchy(); rig0.setUp(new pc.Vec3(0, 1, 0)); rig0.posture(1, model.getWorldTransform().getZ(new pc.Vec3()).normalize(), 1); }
  }
  model.syncHierarchy();
  if (!q.has('nopose')) {
    const rig = new HumanoidRig(model);
    const inv = w.getWorldTransform().clone().invert(); let top = -Infinity;
    for (const r of w.findComponents('render') as pc.RenderComponent[]) for (const mi of r.meshInstances || []) { const b = new pc.BoundingBox(); b.setFromTransformedAabb(mi.mesh.aabb, new pc.Mat4().mul2(inv, mi.node.getWorldTransform())); top = Math.max(top, b.center.y + b.halfExtents.y); }
    rig.setUp(new pc.Vec3(0, 1, 0));
    rig.twoHandSword(PH, w, KIND, REST, holder.getPosition().clone(), new pc.Vec3(0, top, 0));
  }
  { const r = new HumanoidRig(model) as any; const P = (e: any) => e ? e.getPosition().toString() : 'null';
    console.log('TWO bones', JSON.stringify({ rArm: P(r.rArm), rFore: P(r.rFore), rHand: P(r.rHand), lArm: P(r.lArm), lFore: P(r.lFore), lHand: P(r.lHand), bone: bone!.name, bonePos: P(bone), same: bone === r.rHand, sword: P(w), path: (() => { const a: string[] = []; let e: any = bone; while (e && e !== model) { a.push(e.name); e = e.parent; } return a.join('<'); })() })); }
  let f = 0; app.on('update', () => { if (++f === 12) (window as any).ready = true; });
})();

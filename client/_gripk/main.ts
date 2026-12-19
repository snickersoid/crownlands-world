import * as pc from 'playcanvas';
import { HumanoidRig, palmOffset } from '../src/entities/humanoid-rig';
import { mountBackArmor } from '../src/entities/back-armor';
import { ModelStore } from '../src/assets/models';
import { CapeSim } from '../src/entities/cape-sim';
const q = new URLSearchParams(location.search);
const M = q.get('m') ?? 'king-anim';
const WPN = q.get('wpn') ?? 'sword-1h';
const ROT = (q.get('rot') ?? '-126,24,-53').split(',').map(Number);
const WSC = parseFloat(q.get('wsc') ?? '0.4');
const GRIP = parseFloat(q.get('grip') ?? '0.22');
const MODE = q.get('mode') ?? 'down';
const PH = parseFloat(q.get('ph') ?? '-1');
const yaw = parseFloat(q.get('yaw') ?? '0');
const R = parseFloat(q.get('r') ?? '8.5');
const canvas = document.getElementById('c') as HTMLCanvasElement;
canvas.width = 700; canvas.height = 900;
const app = new pc.Application(canvas, { graphicsDeviceOptions: { preserveDrawingBuffer: true } });
app.start();
const cam = new pc.Entity(); cam.addComponent('camera', { clearColor: new pc.Color(0.3, 0.34, 0.4), fov: 35, nearClip: 0.05 });
app.root.addChild(cam);
const l = new pc.Entity(); l.addComponent('light', { type: 'directional', intensity: 1.6 }); l.setEulerAngles(45, 30, 0); app.root.addChild(l);
const l2 = new pc.Entity(); l2.addComponent('light', { type: 'directional', intensity: 0.8 }); l2.setEulerAngles(40, 200, 0); app.root.addChild(l2);
app.scene.ambientLight = new pc.Color(0.6, 0.6, 0.65);
(async () => {
  const store = new ModelStore(app);
  const keys = [M, WPN]; if (q.get('back')) keys.push(q.get('back')!);
  await store.ensure(keys as any);
  const inst = store.instantiate(M as any)!;
  const holder = new pc.Entity(); app.root.addChild(holder);
  const model = inst.entity; const s = 1.2 * 1.58; model.setLocalScale(s, s, s); holder.addChild(model);
  let minY = Infinity;
  for (const c of model.findComponents('render') as pc.RenderComponent[]) for (const mi of c.meshInstances || []) minY = Math.min(minY, mi.aabb.getMin().y);
  const lp = model.getLocalPosition(); model.setLocalPosition(lp.x, lp.y - minY, lp.z);
  const w = store.instantiate(WPN as any)!.entity;
  const rig = new HumanoidRig(model) as any;
  const bone: pc.Entity = rig.rHand;
  bone.addChild(w); w.setLocalScale(WSC, WSC, WSC); w.setLocalPosition(palmOffset(bone)); w.setLocalEulerAngles(ROT[0], ROT[1], ROT[2]); if (GRIP) w.translateLocal(0, GRIP, 0);
  const fwd = model.getWorldTransform().getZ(new pc.Vec3()).normalize();
  const clip = inst.animations.find((n: string) => /walk|run/i.test(n)) ?? inst.animations[0];
  if (MODE === 'down') rig.armsDown(1, fwd, 1, 0);
  else if (MODE === 'two') {
    rig.armsDown(1, fwd, 1, 0);
    const inv = w.getWorldTransform().clone().invert(); let top = -Infinity;
    for (const r of w.findComponents('render') as pc.RenderComponent[]) for (const mi of r.meshInstances || []) { const b = new pc.BoundingBox(); b.setFromTransformedAabb(mi.mesh.aabb, new pc.Mat4().mul2(inv, mi.node.getWorldTransform())); top = Math.max(top, b.center.y + b.halfExtents.y); }
    rig.setUp(new pc.Vec3(0, 1, 0));
    rig.twoHandSword(-1, w, 0, 1, holder.getPosition().clone(), new pc.Vec3(0, top, 0));
  }
  else {
    inst.animator!.play(clip); inst.animator!.setSpeed(1); inst.animator!.update(parseFloat(q.get('t') ?? '0.27')); inst.animator!.setSpeed(0);
    model.syncHierarchy(); rig.setUp(new pc.Vec3(0, 1, 0));
    if (MODE === 'swing') rig.swingSword(PH);
    if (MODE === 'guard') { rig.armsDown(1, fwd, 0, 0); if (rig.shieldGuard) rig.shieldGuard(1, fwd); }
  }
  model.syncHierarchy();
  let back: pc.Entity | null = null;
  if (q.get('back')) back = mountBackArmor(store, q.get('back') as any, model, M);
  if (!q.get('nocape') && CapeSim.has(model)) { model.syncHierarchy(); const cape = new CapeSim(model); if (cape.valid) cape.update(0, pc.Vec3.UP); }
  if (q.get('now')) w.enabled = false;
  (window as any).hook?.({ pc, rig, model, w, back, store, fwd, q });
  model.syncHierarchy();
  // желаемая мировая ориентация меча: клинок(+Y) = bl, плоскость клинка... печатаем оси
  const m = w.getWorldTransform(); const ax = (v: pc.Vec3) => [v.x, v.y, v.z].map((x) => +x.toFixed(2));
  const X = m.getX(new pc.Vec3()).normalize(), Y = m.getY(new pc.Vec3()).normalize(), Z = m.getZ(new pc.Vec3()).normalize();
  const hp = new pc.Vec3(); bone.getWorldTransform().transformPoint(palmOffset(bone), hp);
  const hw = bone.getWorldTransform();
  // подбор: tw=bx,by,bz;nx,ny,nz — клинок и ось X меча в мире → локальные углы
  let sol: any = null;
  if (q.get('tw')) {
    const [b, n] = q.get('tw')!.split(';').map((s2) => { const a = s2.split(',').map(Number); return new pc.Vec3(a[0], a[1], a[2]).normalize(); });
    const zz = new pc.Vec3().cross(n, b).normalize(); const xx = new pc.Vec3().cross(b, zz).normalize();
    const mm = new pc.Mat4(); mm.set([xx.x, xx.y, xx.z, 0, b.x, b.y, b.z, 0, zz.x, zz.y, zz.z, 0, 0, 0, 0, 1]);
    const wq = new pc.Quat().setFromMat4(mm); const bq = bone.getRotation().clone().invert(); const lq = new pc.Quat().mul2(bq, wq);
    const e = lq.getEulerAngles(); sol = [Math.round(e.x), Math.round(e.y), Math.round(e.z)];
  }
  console.log('GK', JSON.stringify({ M, palm: ax(hp), wX: ax(X), blade: ax(Y), wZ: ax(Z), handY: ax(hw.getY(new pc.Vec3()).normalize()), handX: ax(hw.getX(new pc.Vec3()).normalize()), handZ: ax(hw.getZ(new pc.Vec3()).normalize()), boneScale: +hw.getScale().x.toFixed(3), sol }));
  const zoom = q.has('zoom'); const tg = zoom ? hp : new pc.Vec3(0, 1.9, 0); const rr = zoom ? parseFloat(q.get('zoom') || '2.6') : R;
  cam.setPosition(tg.x + rr * Math.sin(yaw * Math.PI / 180), tg.y + (zoom ? 0.4 : 0.3), tg.z + rr * Math.cos(yaw * Math.PI / 180)); cam.lookAt(tg);
  let f = 0; app.on('update', () => { if (++f === 12) (window as any).ready = true; });
})();

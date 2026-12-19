import * as pc from 'playcanvas';
import type { ModelStore, ModelKey } from '../assets/models';

/**
 * Глубина спины Meshy-героев: расстояние от линии плечевых суставов до задней поверхности
 * (плащ/латы) на уровне груди, в долях длины торса (плечи−таз). Измерено по статичным мешам
 * (Олег 30.09: щит висел в воздухе за Стражем Короны — у него спина 0.20, а бралось 0.45).
 * Ключ — модель героя (ригнутая или её статичный двойник в оружейной).
 */
const BACK_DEPTH: Record<string, number> = {
  'crown-guard': 0.2, 'crown-guard-anim': 0.2,
  'commander': 0.44, 'commander-anim': 0.44,
  'regent': 0.37, 'regent-anim': 0.37,
  'witch': 0.46, 'witch-anim': 0.46,
  'forest-warden': 0.31, 'forest-warden-anim': 0.31,
  'beregina': 0.39, 'beregina-anim': 0.39,
  // Дрон 14.10: «щит-рюкзак поверх всей одежды» — у короля (плащ) и воина (доспех) спина глубже, щит утопал в одежде; замер по GLB.
  'body-m-anim': 0.23, 'body-f-anim': 0.28, 'king-anim': 0.64, 'warrior-anim': 0.55, 'rider-anim': 0.2, 'spirit-anim': 0.8, 'warlord-anim': 0.3, 'cosmic-anim': 0.28,
};

/**
 * Статичные меши оружейной и их ригнутые боевые двойники: геометрия совпадает 1:1
 * (двойник = Armature ×1.35), отличается только сдвиг центра [x, z]. Под статичную фигуру
 * подкладываем невидимый скелет двойника — к его костям крепятся оружие в руке и щит на спине.
 */
export const STATIC_TWIN: Record<string, { rig: ModelKey; off: [number, number] }> = {
  'crown-guard': { rig: 'crown-guard-anim' as ModelKey, off: [-0.005, -0.149] },
  'commander': { rig: 'commander-anim' as ModelKey, off: [-0.015, 0.047] },
  'regent': { rig: 'regent-anim' as ModelKey, off: [-0.011, -0.029] },
  'witch': { rig: 'witch-anim' as ModelKey, off: [-0.01, -0.042] },
  'forest-warden': { rig: 'forest-warden-anim' as ModelKey, off: [-0.005, -0.058] },
  'beregina': { rig: 'beregina-anim' as ModelKey, off: [-0.01, -0.007] },
};

/**
 * Подложить невидимый скелет боевого двойника под статичный меш. true — скелет есть.
 * rootPos/rootScale — ИСХОДНЫЙ трансформ корня статичного GLB (до перезаписи игрой): у всех,
 * кроме Берегини, корень несёт ×1.1985 и подъём +1.139 (Олег 30.09: иначе скелет в 1.2 раза
 * крупнее и на ~метр выше — щит и оружие висели над головой). Двойник ставим в пространство
 * исходного GLB: локально = (корень)⁻¹ · сдвиг.
 */
export function addTwinSkeleton(models: ModelStore, staticKey: string, model: pc.Entity, rootPos?: pc.Vec3, rootScale = 1): boolean {
  const tw = STATIC_TWIN[staticKey];
  if (!tw || !models.has(tw.rig)) return false;
  const inst = models.instantiate(tw.rig);
  if (!inst?.entity) return false;
  inst.entity.findComponents('render').forEach((c) => { (c as pc.RenderComponent).enabled = false; });
  inst.entity.name = 'twin-skeleton';
  model.addChild(inst.entity);
  const k = rootScale || 1;
  const rp = rootPos ?? pc.Vec3.ZERO;
  const ts = inst.entity.getLocalScale();
  inst.entity.setLocalScale(ts.x / k, ts.y / k, ts.z / k);
  inst.entity.setLocalPosition((tw.off[0] - rp.x) / k, -rp.y / k, (tw.off[1] - rp.z) / k);
  return true;
}

/**
 * Броня «на спину» (щит-рюкзак Паладина). Крепится к кости торса (chest/Spine02) — едет за
 * анимацией. Посадка по скелету: лямки на плечах (upperarm/LeftArm), низ щита к тазу, щит лицом
 * назад. Без скелета — по AABB модели. Геометрия щита: лицо +Z, вершина лямок y≈0.95,
 * спинка пластины z≈0.2. heroKey — модель героя (для глубины спины BACK_DEPTH).
 */
export function mountBackArmor(models: ModelStore, armorKey: ModelKey, model: pc.Entity, heroKey?: string, layerId?: number): pc.Entity | null {
  if (!models.has(armorKey)) return null;
  const find = (...names: string[]): pc.Entity | null => {
    for (const n of names) { const e = model.findByName(n); if (e instanceof pc.Entity) return e; }
    return null;
  };
  const torso = find('chest', 'Spine02', 'Spine01', 'Spine');
  const shL = find('upperarm.l', 'LeftArm', 'LeftShoulder');
  const shR = find('upperarm.r', 'RightArm', 'RightShoulder');
  const hips = find('hips', 'Hips');
  const up = pc.Vec3.UP;
  let parent: pc.Entity; let top: pc.Vec3; let torsoLen: number; let halfDepth: number; let fwd: pc.Vec3;
  if (torso && shL && shR && hips) {
    const l = shL.getPosition(); const r = shR.getPosition();
    top = new pc.Vec3().add2(l, r).mulScalar(0.5);
    torsoLen = Math.max(0.1, top.y - hips.getPosition().y);
    fwd = new pc.Vec3().cross(new pc.Vec3().sub2(l, r), up); // левое плечо × верх = вперёд
    const d = heroKey ? BACK_DEPTH[heroKey] : undefined;
    halfDepth = torsoLen * (d ?? (torso.name === 'chest' ? 0.6 : 0.45)); // KayKit-чиби толще Meshy-ригов
    parent = torso;
  } else {
    const aabb = new pc.BoundingBox(); let any = false;
    model.findComponents('render').forEach((c) => {
      for (const mi of (c as pc.RenderComponent).meshInstances ?? []) { if (any) aabb.add(mi.aabb); else { aabb.copy(mi.aabb); any = true; } }
    });
    if (!any) return null;
    const mn = aabb.getMin(); const H = aabb.getMax().y - mn.y;
    if (!(H > 0.1)) return null;
    top = new pc.Vec3(aabb.center.x, mn.y + H * 0.78, aabb.center.z);
    torsoLen = H * 0.27;
    fwd = model.getWorldTransform().transformVector(new pc.Vec3(0, 0, 1));
    fwd.y = 0;
    halfDepth = Math.abs(fwd.x) * aabb.halfExtents.x + Math.abs(fwd.z) * aabb.halfExtents.z;
    parent = model;
  }
  if (fwd.lengthSq() < 1e-6) return null;
  fwd.normalize();
  const inst = models.instantiate(armorKey);
  if (!inst?.entity) return null;
  const k = torsoLen * 0.67;
  // спинка пластины (z=0.2·k) — вплотную за спиной; вершина лямок — чуть выше плечевых суставов
  const back = Math.max(0, halfDepth + torsoLen * 0.03 - 0.2 * k);
  const pos = new pc.Vec3().copy(top).sub(new pc.Vec3().copy(fwd).mulScalar(back));
  pos.y = top.y + torsoLen * 0.15 - 0.95 * k;
  const sh = inst.entity;
  parent.addChild(sh);
  sh.setPosition(pos);
  sh.setRotation(new pc.Quat().setFromEulerAngles(0, Math.atan2(-fwd.x, -fwd.z) * pc.math.RAD_TO_DEG, 0));
  const ps = parent.getWorldTransform().getScale();
  sh.setLocalScale(k / (ps.x || 1), k / (ps.y || 1), k / (ps.z || 1));
  sh.findComponents('render').forEach((c) => {
    const rc = c as pc.RenderComponent;
    if (layerId !== undefined) { rc.layers = [layerId]; rc.castShadows = false; }
  });
  return sh;
}

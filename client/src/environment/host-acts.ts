// КОМАНДЫ 15.12.2026 (Олег: «все предложенные»): что ведущие эфира (Ингрид и Эрик, stream-hosts.ts) делают по просьбе игрока.
// Жесты (помахать, поклониться, станцевать), посадка верхом и оружие в руке (Эрик — меч, Ингрид — лук).
// Тела процедурные (companion.ts, eric.ts): здесь только добавки к поворотам костей и предмет в руке.
// Оси костей — как в pose() тел: x < 0 — вперёд (бедро, рука), z у руки — вбок/вверх (левая +, правая −).
import * as pc from 'playcanvas';

export type Rot = (n: string, x: number, y?: number, z?: number) => void;
export interface ActState { a: string; t: number; seat: boolean; wpn: boolean; foe: pc.Vec3 | null }
export const newAct = (): ActState => ({ a: '', t: 0, seat: false, wpn: false, foe: null });

/** Новая команда с сервера. */
export function setAct(s: ActState, a: string, seat: boolean, wpn: boolean, foe: pc.Vec3 | null): void {
  if (a !== s.a) { s.a = a; s.t = 0; }
  if (wpn && !s.wpn) s.t = 0;
  s.seat = seat; s.wpn = wpn; s.foe = foe;
}

const env = (t: number, len: number): number => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t / len))), 0.5);

/** Добавки к позе. down — на сколько тело опускает руки из позы модели (armDown), weapon — в какой руке оружие. */
export function actPose(s: ActState, rot: Rot, down: { l: number; r: number }, weapon: 'sword' | 'bow'): void {
  const t = s.t;
  if (s.seat) {   // верхом: бёдра вперёд и врозь, колени согнуты, носки вниз
    for (const [L, sg] of [['Left', 1], ['Right', -1]] as const) { rot(L + 'UpLeg', -78, 0, sg * 22); rot(L + 'Leg', 72); rot(L + 'Foot', 12); }
    rot('Spine', 4);
  }
  if (s.a === 'wave') {   // правая рука вверх, кисть машет
    const k = env(t, 4);
    rot('RightArm', 0, 0, -down.r * k - 72 * k); rot('RightForeArm', -15 * k, 0, -28 * k * Math.sin(t * 11));
    rot('Head', 0, 0, -4 * k);
  } else if (s.a === 'bow') {   // поклон: спина вперёд, правая рука к груди
    const k = env(t, 3.5);
    rot('Spine', 16 * k); rot('Spine1', 14 * k); rot('Spine2', 6 * k); rot('Head', 14 * k);
    rot('RightArm', -35 * k, 0, 0); rot('RightForeArm', -75 * k);
  } else if (s.a === 'dance') {   // танец: бёдра в такт, руки вверх по очереди, пружинят колени
    const k = env(t, 12), b = Math.sin(t * 6.3), c = Math.sin(t * 3.15);
    rot('Hips', 0, 14 * k * c, 7 * k * b); rot('Spine1', 0, -9 * k * c, -5 * k * b); rot('Head', 0, 8 * k * c, 4 * k * b);
    rot('LeftArm', 0, 0, (-down.l + 45 + 35 * Math.max(0, c)) * k); rot('RightArm', 0, 0, (-down.r - 45 - 35 * Math.max(0, -c)) * k);
    rot('LeftForeArm', -30 * k); rot('RightForeArm', -30 * k);
    if (!s.seat) { rot('LeftLeg', 16 * k * Math.max(0, b)); rot('RightLeg', 16 * k * Math.max(0, -b)); }
  }
  if (s.wpn && !s.a) {
    const k = Math.min(1, t / 0.5);
    if (weapon === 'sword') {   // меч в правой: замах вверх-назад и удар вниз-вперёд, раз в 1,3 с
      const u = (t % 1.3) / 1.3, chop = u < 0.55 ? -Math.sin(u / 0.55 * Math.PI / 2) : -1 + 2 * Math.sin((u - 0.55) / 0.45 * Math.PI / 2);
      rot('RightArm', (-60 + 55 * chop) * k, 0, -down.r * 0.5 * k); rot('RightForeArm', (-35 - 25 * chop) * k);
      rot('LeftArm', -25 * k, 0, 0); rot('LeftForeArm', -60 * k);   // левая — кулак у груди
      rot('Spine1', 0, -12 * k * chop, 0);
    } else {   // лук в левой: левая вперёд, правая тянет тетиву к щеке, выстрел раз в 2 с
      const u = (t % 2) / 2, pull = u < 0.7 ? u / 0.7 : Math.max(0, 1 - (u - 0.7) / 0.08);
      rot('LeftArm', -85 * k, 0, -down.l * k); rot('LeftForeArm', 0, 0, 0);
      rot('RightArm', -80 * k, 0, -down.r * k - 8 * k * pull); rot('RightForeArm', (-60 - 70 * pull) * k);
      rot('Spine1', 0, 18 * k, 0); rot('Head', 0, -16 * k, 0);   // боком к цели, голова к цели
    }
  }
}

/** Оружие в руке: грузим модель один раз, держим в кости кисти; убрано — прячем. */
export interface Held { e: pc.Entity | null; loading: boolean }
export const WPN: Record<'sword' | 'bow', { url: string; hand: string; len: number; euler: [number, number, number]; off: [number, number, number] }> = {
  sword: { url: 'assets/models/sword_steel.glb', hand: 'RightHand', len: 1.0, euler: [72, 0, 0], off: [-0.04, 0.215, 0.335] },
  bow: { url: 'assets/models/bow_forest.glb', hand: 'LeftHand', len: 1.25, euler: [0, 90, 0], off: [0, 0.05, 0] },
};
export function holdWeapon(h: Held, on: boolean, kind: 'sword' | 'bow', model: pc.Entity | null, load: (u: string) => Promise<pc.ContainerResource | null>, app: pc.AppBase): void {
  if (h.e) { h.e.enabled = on; return; }
  if (!on || h.loading || !model) return;
  const w = WPN[kind], hand = model.findByName(w.hand) as pc.Entity | null; if (!hand) return;
  h.loading = true;
  void load(w.url).then((res) => {
    if (!res) { h.loading = false; return; }
    const e = res.instantiateRenderEntity({ castShadows: true, receiveShadows: false });
    // размер: длина по самой длинной стороне = w.len метров, с поправкой на масштаб кости кисти
    let size = 1; try { const ab = new pc.BoundingBox(); let first = true; for (const r of e.findComponents('render') as pc.RenderComponent[]) for (const mi of r.meshInstances) { if (first) { ab.copy(mi.aabb); first = false; } else ab.add(mi.aabb); } size = Math.max(ab.halfExtents.x, ab.halfExtents.y, ab.halfExtents.z) * 2 || 1; } catch { /* */ }
    const hs = hand.getWorldTransform().getScale().x || 1, s = w.len / size / hs;
    const holder = new pc.Entity('host-wpn', app); holder.addChild(e);
    e.setLocalScale(s, s, s); holder.setLocalEulerAngles(...w.euler); holder.setLocalPosition(w.off[0] / hs, w.off[1] / hs, w.off[2] / hs);
    hand.addChild(holder); h.e = holder; h.loading = false; holder.enabled = true;
  });
}

// УЧЁБА 23.12.2026 (Олег: «чтобы реально обучались по месту»): чему ведущие эфира научились у людей — на их теле.
// Сервер (mp-server/hosts-learn.mjs) хранит привычки тела (b) и выученные движения (mv), здесь — как это ложится на кости.
// Привычки поправляют уже посчитанную позу (companion.ts / eric.ts), новые значения наступают плавно, за пару секунд.
// Только ведущие эфира: у спутников игроков LearnState не создаётся.
import * as pc from 'playcanvas';

export interface LBone { e: pc.Entity; x: number; y: number; z: number; q?: pc.Quat | null }
export type Chan = Record<string, number>;
export interface MoveIn { id: string; k: [number, Chan][] }   // ключевые позы: [секунда, каналы]
export interface LearnState { cur: Chan; tgt: Chan; mv: MoveIn | null; t: number; dy: number; axis: Map<string, pc.Vec3> | null; bend: { l: pc.Vec3; r: pc.Vec3 } }
export const newLearn = (): LearnState => ({ cur: {}, tgt: {}, mv: null, t: 0, dy: 0, axis: null, bend: { l: new pc.Vec3(1, 0, 0), r: new pc.Vec3(1, 0, 0) } });

export function setLearn(s: LearnState, b: Chan | undefined, mv: MoveIn | undefined): void {
  s.tgt = b && typeof b === 'object' ? b : {};
  if (mv && Array.isArray(mv.k) && mv.k.length) { if (s.mv?.id !== mv.id) { s.mv = mv; s.t = 0; } }
  else s.mv = null;
}

/** Оси рук в позе модели: вдоль кости (разворот ладони) и ось сгиба локтя вперёд. Зовётся один раз, до первой позы. */
export function learnRig(s: LearnState, model: pc.Entity, down: { l: number; r: number }, straight = { l: 0, r: 0 }): void {   // straight — на сколько тело выпрямляет локоть (Эрик)
  const inv = model.getWorldTransform().clone().invert();
  const at = (n: string): pc.Vec3 | null => { const e = model.findByName(n) as pc.Entity | null; return e ? inv.transformPoint(e.getPosition(), new pc.Vec3()) : null; };
  s.axis = new Map();
  for (const [k, L] of [['l', 'Left'], ['r', 'Right']] as const) {
    const a = at(L + 'Arm'), f = at(L + 'ForeArm'), h = at(L + 'Hand');
    if (a && f) s.axis.set(L + 'Arm', f.clone().sub(a).normalize());
    if (f && h) { const d = h.clone().sub(f).normalize(); s.axis.set(L + 'ForeArm', d); s.axis.set(L + 'Hand', d.clone()); }
    new pc.Quat().setFromAxisAngle(pc.Vec3.BACK, -down[k] - straight[k]).transformVector(pc.Vec3.RIGHT, s.bend[k]);
  }
}

const smooth = (u: number): number => u * u * (3 - 2 * u);
/** Каналы движения в эту секунду: между ключами плавно, начинается и кончается обычной позой. */
export function moveAt(mv: MoveIn, t: number): Chan {
  const out: Chan = {}; let a: [number, Chan] = [0, {}], b: [number, Chan] | null = null;
  for (const k of mv.k) { if (k[0] <= t) a = k; else { b = k; break; } }
  if (!b) b = [a[0] + 0.6, {}];
  const u = smooth(Math.max(0, Math.min(1, (t - a[0]) / Math.max(0.05, b[0] - a[0]))));
  for (const n of new Set([...Object.keys(a[1]), ...Object.keys(b[1])])) out[n] = (a[1][n] || 0) * (1 - u) + (b[1][n] || 0) * u;
  return out;
}

/** Поправить позу. s01 — насколько идёт (0 стоит, 1 шаг), busy — жест, оружие или седло: руки и ноги тогда не трогаем. */
export function learnPose(s: LearnState, bones: Map<string, LBone>, dt: number, s01: number, busy: boolean): void {
  const k = Math.min(1, dt * 1.8), c = s.cur;
  for (const n of new Set([...Object.keys(c), ...Object.keys(s.tgt)])) {
    const v = c[n] ?? 0; c[n] = v + ((Number(s.tgt[n]) || 0) - v) * k;
  }
  for (const b of bones.values()) b.q = null;
  const g = (n: string): number => c[n] || 0;
  const add = (n: string, x: number, y = 0, z = 0): void => { const b = bones.get(n); if (b) { b.x += x; b.y += y; b.z += z; } };
  const mul = (n: string, kx: number, ky = kx, kz = 1): void => { const b = bones.get(n); if (b) { b.x *= kx; b.y *= ky; b.z *= kz; } };
  const turn = (n: string, ax: pc.Vec3 | undefined, deg: number): void => {
    const b = bones.get(n); if (!b || !ax || Math.abs(deg) < 0.05) return;
    const q = new pc.Quat().setFromAxisAngle(ax, deg); b.q = b.q ? b.q.mul2(b.q, q) : q;
  };
  s.t += dt; s.dy = 0;
  const m = s.mv && !busy ? moveAt(s.mv, s.t) : null, M = (n: string): number => (m ? m[n] || 0 : 0);
  // осанка и голова
  add('Spine', g('lean') * 0.6 + M('bend') * 0.45, M('turn') * 0.35, g('side') * 0.5 + M('side') * 0.5);
  add('Spine1', g('lean') * 0.4 + M('bend') * 0.4, M('turn') * 0.4, M('side') * 0.5);
  add('Spine2', M('bend') * 0.15, M('turn') * 0.25, 0);
  add('Head', -g('chin') + M('nod'), g('look') + M('look'), g('tilt') + M('tilt'));
  mul('Hips', 1, 1 + g('hips') / 100, 1 + g('hips') / 100);
  // плечи: + вверх, − опущены
  add('LeftShoulder', 0, 0, g('shoulders')); add('RightShoulder', 0, 0, -g('shoulders'));
  if (!busy) {
    for (const [K, L, sg] of [['l', 'Left', 1], ['r', 'Right', -1]] as const) {
      const own = K === 'l' ? 'arm_l' : 'arm_r';
      mul(L + 'Arm', 1 + g('swing') / 100, 1);
      add(L + 'Arm', -M(own + '_f'), 0, sg * (g('arms_out') + M(own + '_s')));
      // разворот ладони делим между предплечьем и кистью, чтобы рукав не перекручивало
      // Плюс — ладонь к бедру, большой палец вперёд; минус — наружу. Проверять глазами: у eric.glb кости подписаны наоборот, большой палец держит HandPinky.
      const palm = sg * (g('palms') + M('palms')), wrist = g('wrist') + M('wrist'), el = g('elbows') + M('elbow_' + K);
      // старая походка гнёт локоть вокруг оси позы модели (у Эрика предплечье уводит вбок) — научился держать руки, гнём вперёд
      const fa = bones.get(L + 'ForeArm'), m2 = Math.min(1, Math.max(Math.abs(palm) / 40, Math.abs(el) / 20)), old = fa ? fa.x * m2 : 0; if (fa) fa.x -= old;
      turn(L + 'Arm', s.axis?.get(L + 'Arm'), sg * M(own + '_t'));
      turn(L + 'ForeArm', s.bend[K], old - el);
      turn(L + 'ForeArm', s.axis?.get(L + 'ForeArm'), palm * 0.5);
      const ha = s.axis?.get(L + 'Hand');
      if (ha && wrist) turn(L + 'Hand', new pc.Quat().setFromAxisAngle(ha, -palm * 0.5).transformVector(new pc.Vec3(0, 0, 1)), -sg * wrist);   // запястье: плюс — кисть к телу
      turn(L + 'Hand', ha, palm * 0.5);
      // ноги: размах шага, выше колено, носки, ширина стойки
      const u = bones.get(L + 'UpLeg'); if (u) u.x *= 1 + g('step') / 100;
      const lift = s01 * g('knees') * (u && u.x < 0 ? Math.min(1, -u.x / 20) : 0);
      const sq = M('squat') / 100 * 62, lg = M('leg_' + K);
      add(L + 'UpLeg', -lift - sq - lg, sg * g('toes'), sg * g('stance'));
      add(L + 'Leg', lift + sq * 2 + M('knee_' + K));
      add(L + 'Foot', -sq);
    }
    // присел — опустить таз на столько, на сколько согнулись ноги; подпрыгнул — поднять
    s.dy = -0.92 * (1 - Math.cos((M('squat') / 100 * 62) * Math.PI / 180)) + M('hop') / 100;
  }
}

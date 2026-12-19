import type * as pc from 'playcanvas';
// Олег 22.10 «воробей не видит врагов»: мобы получали модели и жили только у лорда (150–330 м), а воробей улетает до 500 м.
// Пока воробей в разведке, здесь точка под ним (единичный вектор): мобы видны и у лорда, и у воробья. Бой и ИИ — от лорда, как раньше.
export const scoutView: { dir: pc.Vec3 | null } = { dir: null };
/** Дуга до ближайшей точки обзора: лорд (hd) или воробей. */
export function viewArc(arc: (a: pc.Vec3, b: pc.Vec3) => number, d: pc.Vec3, hd: pc.Vec3): number {
  const s = scoutView.dir, a = arc(d, hd);
  return s ? Math.min(a, arc(d, s)) : a;
}

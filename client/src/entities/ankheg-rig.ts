import * as pc from 'playcanvas';

/**
 * Процедурная анимация мокрицы (Олег 21.10, ankheg.glb: SmartRig, 58 костей, клипов нет). Кости — по именам Bone_NNN.
 * Как у MorakRig: крутим АДДИТИВНО от bind-позы вокруг осей модели: X — поперечная (+θ = низ сегмента уходит НАЗАД),
 * Y — вертикальная, Z — продольная (+θ = сегмент, висящий вниз, уходит в +X). Морда +Z, +X — левый бок модели.
 * Лапы: передние 025/029, задние 020/015 (по 4 кости). Серпы-клешни: 037…032 / 043…038 (плечо 036/042, предплечье 035/041,
 * лезвие 034/040, коготь 033/039). Жвалы: 045 (верхняя), 047 (нижняя). Усы: 052…048 / 057…053. Шея 011→009, голова 031,
 * брюшко 007→004.
 */
interface ABone { e: pc.Entity; bind: pc.Quat; p: pc.Quat; pi: pc.Quat; x: number; y: number; z: number }
export interface AnkPose {
  /** Фаза удара 0..1 (0 — не бьёт): замах серпами (0..0.45) → удар-ножницы (0.45..0.62) → возврат. */
  atk?: number;
  /** 0..1 — трещит: брюшко и усы дрожат, жвалы стучат. */
  rattle?: number;
  /** 0..1 — пасть настежь (вылезает, визжит). */
  roar?: number;
  /** Сдохла: лапы поджаты. */
  dead?: boolean;
}
const TAU = Math.PI * 2;
const _q = new pc.Quat(), _qx = new pc.Quat(), _qy = new pc.Quat(), _qz = new pc.Quat();
const ss = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

export class AnkRig {
  readonly valid: boolean;
  private bones: ABone[] = [];
  private legs: { c: ABone[]; sg: number; ph: number }[] = [];
  private claws: { c: ABone[]; sg: number }[] = [];
  private ant: { c: ABone[]; sg: number }[] = [];
  private neck: ABone[] = [];
  private tail: ABone[] = [];
  private head: ABone | null = null;
  private jawU: ABone | null = null;
  private jawL: ABone | null = null;
  private body: ABone | null = null;
  private ph = Math.random();
  private t = Math.random() * 20;
  private gait = 0;
  private run = 0;
  private rat = 0;
  private roar = 0;
  private dead = 0;
  // клацанье жвалами очередями
  private chT = 1 + Math.random() * 2; private ch = 0;
  // рывки головы
  private twT = 0; private twY = 0; private twYT = 0;

  constructor(root: pc.Entity) {
    const inv = root.getRotation().clone().invert();
    const bone = (n: number): ABone | null => {
      const e = root.findByName('Bone_' + String(n).padStart(3, '0')) as pc.Entity | null;
      if (!e || !e.parent) return null;
      const p = new pc.Quat().mul2(inv, e.parent.getRotation());
      const b: ABone = { e, bind: e.getLocalRotation().clone(), p, pi: p.clone().invert(), x: 0, y: 0, z: 0 };
      this.bones.push(b);
      return b;
    };
    const chain = (ns: number[]): ABone[] => ns.map(bone).filter((b): b is ABone => !!b);
    // диагональные пары шагают вместе
    this.legs = [
      { c: chain([25, 24, 23]), sg: 1, ph: 0 }, { c: chain([29, 28, 27]), sg: -1, ph: 0.5 },
      { c: chain([20, 19, 18]), sg: 1, ph: 0.5 }, { c: chain([15, 14, 13]), sg: -1, ph: 0 },
    ];
    this.claws = [{ c: chain([36, 35, 34, 33]), sg: 1 }, { c: chain([42, 41, 40, 39]), sg: -1 }];
    this.ant = [{ c: chain([51, 50, 49]), sg: 1 }, { c: chain([56, 55, 54]), sg: -1 }];
    this.neck = chain([11, 10, 9]);
    this.tail = chain([6, 5, 4]);
    this.head = bone(31); this.jawU = bone(45); this.jawL = bone(47); this.body = bone(2);
    this.valid = this.legs.every((l) => l.c.length === 3) && this.claws.every((c) => c.c.length === 4);
  }

  /** speed — скорость по земле, м/с (уже с учётом масштаба). */
  update(dt: number, speed: number, o: AnkPose = {}): void {
    if (!this.valid) return;
    const k = Math.min(1, dt * 7);
    this.gait += ((speed > 0.3 ? 1 : 0) - this.gait) * k;
    this.run += (Math.max(0, Math.min(1, speed / 6)) - this.run) * k;
    this.rat += ((o.rattle ?? 0) - this.rat) * Math.min(1, dt * 10);
    this.roar += ((o.roar ?? 0) - this.roar) * Math.min(1, dt * 9);
    this.dead += ((o.dead ? 1 : 0) - this.dead) * Math.min(1, dt * 4);
    this.ph = (this.ph + dt * (speed / 3.2 + (speed > 0.3 ? 0.6 : 0))) % 1;
    this.t += dt;
    const { gait, run, ph, t, rat, roar, dead } = this;
    const live = 1 - dead;
    for (const b of this.bones) { b.x = 0; b.y = 0; b.z = 0; }
    const atk = o.atk ?? 0;
    const wind = atk > 0 ? (atk < 0.45 ? ss(atk / 0.45) : atk < 0.62 ? 1 - ss((atk - 0.45) / 0.17) : 0) : 0;
    const slam = atk > 0.45 ? (atk < 0.62 ? ss((atk - 0.45) / 0.17) : 1 - ss((atk - 0.62) / 0.38)) : 0;

    // очереди клацанья жвалами
    this.chT -= dt;
    if (this.chT <= 0) { this.chT = 0.8 + Math.random() * 2.2; this.ch = 0.35 + Math.random() * 0.5; }
    this.ch = Math.max(0, this.ch - dt);
    const clack = (this.ch > 0 ? 1 : 0) + rat * 0.6;
    this.twT -= dt;
    if (this.twT <= 0) { this.twT = 0.3 + Math.random() * 1.2; this.twYT = (Math.random() * 2 - 1) * 26; }
    this.twY += (this.twYT - this.twY) * Math.min(1, dt * 18);

    // — лапы: рысь диагональными парами, перенос лапы — вверх; сдохла — поджаты к брюху —
    const A = (16 + 14 * run) * gait;
    for (const l of this.legs) {
      const a = TAU * (ph + l.ph), f = Math.cos(a), air = Math.max(0, Math.sin(a)) * gait;
      const [c0, c1, c2] = l.c as [ABone, ABone, ABone];
      c0.y += -l.sg * f * A * live;                                  // мах вперёд-назад
      c0.z += l.sg * (air * (18 + 10 * run) * live + 55 * dead + Math.sin(t * 40 + l.ph * 9) * 3 * rat);
      c1.z += l.sg * (air * 22 * live + 45 * dead);                  // колено подгибается в переносе
      c2.z += l.sg * (-air * 14 * live + 50 * dead + Math.sin(t * 7 + l.ph * 5) * 12 * dead);
    }

    // — корпус: качается на шагу, при ударе бросается вперёд —
    const bob = Math.sin(TAU * ph * 2) * gait;
    if (this.body) { this.body.x += (-5 * bob - 10 * wind + 14 * slam) * live; this.body.z += Math.sin(TAU * ph) * 4 * gait; }
    const nn = this.neck.length || 1;
    for (const b of this.neck) { b.x += (8 * wind - 18 * slam - 10 * roar + Math.sin(t * 1.7) * 2) * live / nn; b.y += this.twY * live / nn; }
    if (this.head) { this.head.x += (-12 * roar + Math.sin(t * 33) * 2.5 * rat) * live; this.head.z += Math.sin(t * 29) * 3 * rat; }
    // брюшко дрожит, как хвост гремучей змеи
    const tn = this.tail.length || 1;
    for (const b of this.tail) { b.y += (Math.sin(TAU * ph) * 7 * gait + Math.sin(t * 46) * 7 * rat) / tn; b.x += (Math.sin(t * 1.2) * 3 - 12 * rat) / tn + 20 * dead / tn; }

    // — серпы: висят наготове и подёргиваются; замах — вверх и в стороны, лезвия раскрыты; удар — вниз и внутрь, ножницами —
    for (const cl of this.claws) {
      const [sh, el, bl, tip] = cl.c as [ABone, ABone, ABone, ABone];
      const tw = Math.sin(t * 5.3 + cl.sg) * 4 + Math.sin(t * 13 + cl.sg * 2) * 3 * rat;
      sh.x += (-62 * wind - 18 * slam - 10 * roar + tw - 8 * run) * live - 30 * dead;
      sh.z += cl.sg * (34 * wind - 26 * slam + 14 * roar + 4 * gait * Math.sin(TAU * ph)) * live;
      el.x += (-30 * wind + 26 * slam) * live;
      bl.x += (-55 * wind + 40 * slam - 12 * roar + Math.sin(t * 2.4 + cl.sg) * 6) * live + 35 * dead;
      tip.x += (-25 * wind + 30 * slam) * live;
    }

    // — жвалы: клацают очередями, раздвигаются при визге и замахе —
    const jaw = Math.max(roar, wind * 0.8, slam * 0.5) * 32 + clack * (6 + 8 * Math.abs(Math.sin(t * 26)));
    if (this.jawL) this.jawL.x += jaw * live;
    if (this.jawU) this.jawU.x += -jaw * 0.6 * live;

    // — усы шевелятся всегда, в тревоге — быстро —
    for (const a of this.ant) {
      const sp = 1 + 2.5 * rat + run;
      a.c.forEach((b, i) => {
        b.x += (Math.sin(t * 2.1 * sp + i + a.sg) * 12 + Math.sin(t * 9 * sp + i * 2) * 4) * live;
        b.z += a.sg * (Math.sin(t * 1.6 * sp + i * 1.3) * 10 + 6 * roar) * live;
      });
    }

    for (const b of this.bones) {
      if (b.x === 0 && b.y === 0 && b.z === 0) { b.e.setLocalRotation(b.bind); continue; }
      _qx.setFromAxisAngle(pc.Vec3.RIGHT, b.x);
      if (b.z !== 0) { _qz.setFromAxisAngle(pc.Vec3.BACK, b.z); _qx.mul2(_qx, _qz); }
      if (b.y !== 0) { _qy.setFromAxisAngle(pc.Vec3.UP, b.y); _qx.mul2(_qy, _qx); }
      _q.mul2(b.pi, _qx).mul(b.p).mul(b.bind);
      b.e.setLocalRotation(_q);
    }
  }
}

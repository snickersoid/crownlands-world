import * as pc from 'playcanvas';

/**
 * Процедурная анимация Морака (Олег 03.10, Meshy 2bunHx «Something in the Mist»): скелет Meshy без клипов,
 * кости переименованы при сборке GLB (пайплайн /tmp/morak, как у зверей — см. beast-rig.ts):
 *   al/ar + N — руки от ключицы к кисти (+X = левая, морда +Z), ll/lr + N — ноги сверху вниз (бедро, два «колена»,
 *   стопа, пальцы), sp — позвоночник, nk — шея→голова, root0/pelvis0.
 * Кости крутим АДДИТИВНО от bind-позы вокруг осей модели: X — поперечная (+θ = низ сегмента уходит НАЗАД, корпус
 * клонится ВПЕРЁД), Y — вертикальная, Z — продольная (+θ = левая рука поднимается в сторону).
 * Походка: сгорбленный, руки волочатся по земле, ноги складываются в двух «коленях» рывками, голова дёргается.
 */
interface MBone { e: pc.Entity; bind: pc.Quat; p: pc.Quat; pi: pc.Quat; x: number; y: number; z: number; }
export interface MorakPose {
  /** 1 — сидит на дереве, сжавшись. */
  perch?: boolean;
  /** 1 — руки раскинуты в стороны (прыжок с дерева, крик). */
  spread?: boolean;
  /** Фаза удара 0..1 (0 — не бьёт): замах обеими руками над головой и удар сверху. */
  atk?: number;
  /** Замер и прислушивается (герой не двигается). */
  sniff?: boolean;
  /** В воздухе (прыжок) — ступни к земле не прижимаем. */
  air?: boolean;
  /** Олег 12.10: на четвереньках — корпус у земли, руки шагают как передние лапы, голова задрана на жертву. */
  crawl?: boolean;
  /** Вид удара: 0 — обеими сверху, 1/2 — боковой мах левой/правой лапой, 3 — бросок вперёд с захватом,
   *  4 — одной левой сверху (Олег 15.10: добивание в супер-ударе). */
  style?: number;
}
const TAU = Math.PI * 2;
const _q = new pc.Quat(), _qx = new pc.Quat(), _qy = new pc.Quat(), _qz = new pc.Quat(), _v = new pc.Vec3();
const ss = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

export class MorakRig {
  readonly valid: boolean;
  private bones: MBone[] = [];
  private arms: MBone[][] = [];      // [левая, правая]
  private legs: MBone[][] = [];
  private sp: MBone[] = [];
  private nk: MBone[] = [];
  private rootB: MBone | null = null;
  private feet: pc.Entity[] = [];
  private hands: pc.Entity[] = [];
  private foot0 = 0;
  private off = 0;
  private ph = Math.random();
  private t = Math.random() * 20;
  private gait = 0;
  private run = 0;
  private perch = 0;
  private spread = 0;
  private sniff = 0;
  private crawl = 0;
  // судорога: раз в несколько секунд тело коротко передёргивает (плечи, шея, хребет)
  private joltT = 1 + Math.random() * 4; private jolt = 0; private joltS = 1;
  // рывки головы: цель меняется скачком раз в 0.4–2.2 с
  private twT = 0;
  private twY = 0; private twZ = 0; private twYT = 0; private twZT = 0;

  constructor(private root: pc.Entity) {
    const inv = root.getRotation().clone().invert();
    const bone = (name: string): MBone | null => {
      const e = root.findByName(name) as pc.Entity | null;
      if (!e || !e.parent) return null;
      const p = new pc.Quat().mul2(inv, e.parent.getRotation());
      const b: MBone = { e, bind: e.getLocalRotation().clone(), p, pi: p.clone().invert(), x: 0, y: 0, z: 0 };
      this.bones.push(b);
      return b;
    };
    const chain = (pre: string): MBone[] => {
      const r: MBone[] = [];
      for (let k = 0; k < 8; k++) { const b = bone(pre + k); if (!b) break; r.push(b); }
      return r;
    };
    this.arms = [chain('al'), chain('ar')];
    this.legs = [chain('ll'), chain('lr')];
    this.sp = chain('sp'); this.nk = chain('nk');
    this.rootB = bone('root0');
    this.valid = this.arms.every((a) => a.length >= 4) && this.legs.every((l) => l.length >= 4) && this.sp.length >= 2;
    if (this.valid) {
      for (const l of this.legs) { this.feet.push(l[3]!.e); if (l[4]) this.feet.push(l[4].e); }
      for (const a of this.arms) this.hands.push(a[a.length - 1]!.e);
      this.foot0 = this.footH();
    }
  }

  /** Высота нижней точки ступней над началом координат холдера (вдоль его «верха»). */
  private footH(): number {
    const par = this.root.parent as pc.Entity | null;
    if (!par) return 0;
    const o = par.getPosition(), up = par.up;
    let h = Infinity;
    for (const f of this.feet) { _v.sub2(f.getPosition(), o); h = Math.min(h, _v.dot(up)); }
    // на четвереньках опора ещё и на кисти — в землю не проваливаются
    if (this.crawl > 0.3) for (const f of this.hands) { _v.sub2(f.getPosition(), o); h = Math.min(h, _v.dot(up) - 0.22 + (1 - this.crawl) * 2); }
    return h;
  }

  /** speed — скорость по земле, ед/с. */
  update(dt: number, speed: number, o: MorakPose = {}): void {
    if (!this.valid) return;
    const k = Math.min(1, dt * 7);
    this.gait += ((speed > 0.2 ? 1 : 0) - this.gait) * k;
    this.run += (Math.max(0, Math.min(1, (speed - 4) / 4)) - this.run) * k;
    this.perch += ((o.perch ? 1 : 0) - this.perch) * Math.min(1, dt * 9);
    this.spread += ((o.spread ? 1 : 0) - this.spread) * Math.min(1, dt * 12);
    this.sniff += ((o.sniff ? 1 : 0) - this.sniff) * Math.min(1, dt * 4);
    this.crawl += ((o.crawl && !o.perch && !o.spread ? 1 : 0) - this.crawl) * Math.min(1, dt * 5);
    this.ph = (this.ph + dt * speed / (3.4 + 3.4 * this.run)) % 1;
    this.t += dt;
    const { gait, run, ph, t, perch, spread, sniff, crawl } = this;
    const atk = o.atk ?? 0, style = atk > 0 ? (o.style ?? 0) : 0;
    this.joltT -= dt;
    if (this.joltT <= 0) { this.joltT = 1.6 + Math.random() * 5; this.jolt = 1; this.joltS = Math.random() < 0.5 ? -1 : 1; }
    this.jolt = Math.max(0, this.jolt - dt * 5.5);
    const jolt = Math.sin(this.jolt * Math.PI) * this.joltS * (1 - perch);
    for (const b of this.bones) { b.x = 0; b.y = 0; b.z = 0; }

    // — рывки головы —
    this.twT -= dt;
    if (this.twT <= 0) {
      this.twT = 0.4 + Math.random() * (sniff > 0.5 ? 0.9 : 1.8);
      this.twYT = (Math.random() * 2 - 1) * (sniff > 0.5 ? 62 : 28);
      this.twZT = (Math.random() * 2 - 1) * 24;
    }
    const tk = Math.min(1, dt * 22);
    this.twY += (this.twYT - this.twY) * tk; this.twZ += (this.twZT - this.twZ) * tk;

    // — удар: замах (0..0.45) → удар сверху (0.45..0.62) → возврат —
    const wind = atk > 0 ? (atk < 0.45 ? ss(atk / 0.45) : atk < 0.62 ? 1 - ss((atk - 0.45) / 0.17) : 0) : 0;
    const slam = atk > 0.45 ? (atk < 0.62 ? ss((atk - 0.45) / 0.17) : 1 - ss((atk - 0.62) / 0.38)) : 0;

    // — корпус: сгорблен вперёд; на дереве сжат; в прыжке выгнут назад —
    const live = 1 - perch;
    const breath = Math.sin(t * 1.3) * 2;
    const lurch = Math.sin(TAU * ph) * gait;                      // перевалка с ноги на ногу
    const dip = Math.abs(Math.sin(TAU * ph)) * gait;              // «проваливается» на каждом шаге
    let hunch = (34 + 8 * gait + 10 * run - 14 * sniff + breath + dip * 7) * live + 58 * perch;
    hunch = hunch * (1 - spread) - 16 * spread - 22 * wind + 46 * slam;
    // на четвереньках хребет почти лежит; боковой мах — корпус скручивается за лапой; бросок — ныряет вперёд
    const cr = crawl * (1 - wind * 0.7) * (1 - slam * 0.4);
    hunch += (80 - hunch) * cr;
    const side = style === 1 ? 1 : style === 2 ? -1 : 0;        // +1 — бьёт левой
    if (side) hunch += 30 * wind - 34 * slam;                    // вместо замаха над головой — пригнулся вбок
    if (style === 3) hunch += 34 * wind + 14 * slam;
    const twist = side * (34 * wind - 52 * slam) + jolt * 12;
    const sn = this.sp.length;
    for (const b of this.sp) { b.x += hunch / sn; b.z += (lurch * 9 + jolt * 6) / sn; b.y += (-lurch * (7 + 10 * crawl) + twist) / sn; }
    if (this.rootB) { this.rootB.z += -lurch * 5; this.rootB.x += (6 * gait + 26 * perch) * (1 - spread); }
    // голова смотрит вперёд, а не в землю; дёргается
    const nn = this.nk.length || 1;
    const headUp = hunch * (0.72 + 0.2 * crawl) - 20 * perch - 12 * spread + 14 * slam;
    for (const b of this.nk) { b.x += -headUp / nn; b.y += (this.twY - twist * 0.8) / nn; b.z += (this.twZ + jolt * 30 + side * 18 * wind) / nn; }

    // — руки: висят плетьми и волочатся; раскинуты в прыжке; замах над головой —
    for (let s = 0; s < 2; s++) {
      const a = this.arms[s]!, sg = s === 0 ? 1 : -1;
      const sway = Math.sin(TAU * ph + (s ? Math.PI : 0)) * gait;
      const hang = 1 - spread;
      // чья лапа бьёт: 0 — обе сверху, 1/2 — только одна сбоку (вторая висит), 3 — обе хватают спереди
      const mine = style === 0 || style === 3 ? 1 : style === 4 ? (s === 0 ? 1 : 0) : (side > 0) === (s === 0) ? 1 : 0;
      const wd = wind * mine, sl = slam * mine;
      const drag = (-hunch * 0.62 + 2 * gait + sway * 7) * hang * (1 - wd) * (1 - sl) * (1 - cr);
      // руки вперёд-вверх над головой → вниз перед собой; боковой мах — лапа отведена в сторону и хлещет поперёк
      const up = style === 0 || style === 4 ? -168 * wd - 62 * sl : style === 3 ? -40 * wd - 96 * sl : -18 * wd - 84 * sl;
      // на четвереньках: рука отвесно в землю и шагает как передняя лапа (в противоход ноге своей стороны)
      const stride = Math.cos(TAU * ph + (s ? 0 : Math.PI)) * gait;
      const lift = Math.pow(Math.max(0, Math.sin(TAU * ph + (s ? 0 : Math.PI))), 0.6) * gait;
      const paw = (-hunch - 14 - stride * (24 + 10 * run)) * cr * (1 - wd) * (1 - sl);
      a[1]!.x += drag * live + up + (-52) * perch + paw;
      a[1]!.z += sg * (60 * spread + 6 * hang * live + 14 * wd - 4 * perch + Math.sin(t * 9 + s) * 2.5 * spread + 22 * cr
        + (style === 3 ? 46 * wd - 10 * sl : side ? 64 * wd - 30 * sl : 0) + jolt * 9 * sg);
      a[2]!.x += (30 * hang * live * (1 - wd) - 30 * wd) * (1 - cr) + (-48) * perch + (-26 - lift * 34) * cr;   // локоть разогнут — рука длинная
      a[2]!.z += sg * (30 * spread - 26 * cr);
      a[3]!.x += (18 + sway * 10) * hang * live * (1 - cr) + 24 * sl + (34 - lift * 40) * cr;
      a[3]!.z += sg * 14 * spread;
      if (a[4]) a[4].x += (-26 * hang * live - 30 * spread) * (1 - cr) + (30 - lift * 30) * cr - 40 * wd;
      a[0]!.z += sg * (10 * spread + 8 * wd + jolt * 14 * sg);
    }

    // — ноги: два «колена» складываются гармошкой; шаг рывком —
    const crouch = (0.55 + 0.12 * run - 0.3 * sniff + dip * 0.18 + 0.5 * cr) * live * (1 - spread) + 1.15 * perch + 0.5 * slam + (style === 3 ? 0.4 * wind : 0);
    for (let s = 0; s < 2; s++) {
      const c = this.legs[s]!;
      const a = TAU * (ph + (s ? 0.5 : 0));
      const f = Math.cos(a);                                       // 1 — нога впереди
      const air = Math.pow(Math.max(0, -Math.sin(a)), 0.55) * gait;   // перенос — резко вверх
      const A = (20 + 12 * run) * gait;
      c[0]!.x += -f * A - crouch * 24 - air * 22 + 26 * spread;
      c[1]!.x += crouch * 46 + air * 58 - 12 * spread;
      c[2]!.x += -crouch * 44 - air * 70 + 22 * spread;
      c[3]!.x += crouch * 20 + air * 34 + f * A * 0.5 * (1 - air) + 30 * spread;
      c[0]!.z += (s ? -1 : 1) * (6 * crouch + 10 * perch + 16 * cr);       // колени в стороны
    }

    for (const b of this.bones) {
      if (b.x === 0 && b.y === 0 && b.z === 0) { b.e.setLocalRotation(b.bind); continue; }
      _qx.setFromAxisAngle(pc.Vec3.RIGHT, b.x);
      if (b.z !== 0) { _qz.setFromAxisAngle(pc.Vec3.BACK, b.z); _qx.mul2(_qx, _qz); }
      if (b.y !== 0) { _qy.setFromAxisAngle(pc.Vec3.UP, b.y); _qx.mul2(_qy, _qx); }
      _q.mul2(b.pi, _qx).mul(b.p).mul(b.bind);
      b.e.setLocalRotation(_q);
    }
    // ступни на землю: ноги сложились — таз опускается (в прыжке не трогаем)
    if (!o.air) {
      const want = this.off + (this.foot0 - this.footH());
      this.off += (want - this.off) * Math.min(1, dt * 30);
      this.root.setLocalPosition(0, this.off, 0);
    }
  }
}

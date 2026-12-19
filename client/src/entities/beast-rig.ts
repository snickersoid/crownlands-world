import * as pc from 'playcanvas';

/**
 * Процедурная анимация ригнутых зверей Meshy (Олег 03.10): светящийся волк HHSpsC, олень 4AVefm, курочка 322Yrd.
 * Meshy отдаёт скелет (SmartRig, Bone_XXX) БЕЗ клипов → кости переименованы при сборке GLB по bind-позам
 * (пайплайн /tmp/rig: skin.py переносит веса на лёгкий меш, pose.py — та же математика + рендер поз):
 *   fl/fr/hl/hr + N — ноги сверху вниз (перед/зад, +X = левая; у курицы только hl/hr),
 *   nk — шея→голова, tl — хвост, sp — позвоночник, root0/pelvis0 — корень/таз.
 * Кости крутим АДДИТИВНО от bind-позы вокруг осей модели (X — поперечная, +θ = низ сегмента уходит НАЗАД,
 * а шея/корпус наклоняются ВПЕРЁД; Y — вертикальная): L' = P⁻¹·Q·P·L, P — bind-поворот родителя в модели.
 */
export type BeastKind = 'wolf' | 'deer' | 'chick' | 'bear';
interface BBone { e: pc.Entity; bind: pc.Quat; p: pc.Quat; pi: pc.Quat; x: number; y: number; }
const TAU = Math.PI * 2;
const TROT: Record<string, number> = { fl: 0, hr: 0, fr: 0.5, hl: 0.5 };
const GALLOP: Record<string, number> = { fl: 0, fr: 0.12, hl: 0.5, hr: 0.62 };
// Длина полного цикла шага (ед. пути): шагом и на бегу.
// Олег 21.10: медведь (bear.glb, свой авто-риг /root/work/bear/rig.py) — длина модели 1.8, шаг на единицу масштаба.
const STRIDE: Record<BeastKind, [number, number]> = { wolf: [2.3, 4.6], deer: [2.8, 5.4], chick: [0.8, 1.5], bear: [1.5, 2.6] };
// Олег 04.10: волк бегает ×3 — на полном карьере шаг длиннее (лапы ~3.3 цикла/с при 18 ед/с, а не мельтешат).
const WOLF_SPRINT = 5.6;
const _q = new pc.Quat(), _qx = new pc.Quat(), _qy = new pc.Quat();

export class BeastRig {
  readonly valid: boolean;
  private bones: BBone[] = [];
  private legs: { key: string; c: BBone[]; bias: number }[] = [];
  private nk: BBone[] = [];
  private tl: BBone[] = [];
  private sp: BBone[] = [];
  private jaw: BBone[] = [];   // Олег 22.10: пасть медведя (jaw0)
  private mouth = 0;
  private grabK = 0;
  private rootB: BBone | null = null;
  private ph = Math.random();
  private t = Math.random() * 20;
  private gait = 0;
  private run = 0;
  private sprint = 0;   // волк: карьер (скорость ×3) — размашистые лапы, гнётся спина
  private atk = 0;
  private howl = 0;
  private rear = 0;   // медведь на дыбах
  // Курочка в покое: клюёт землю / осматривается.
  private peck = 0;
  private peckOn = false;
  private peckT = 0.5 + Math.random() * 2;
  private look = 0;
  private lookTo = 0;

  constructor(root: pc.Entity, private kind: BeastKind) {
    const inv = root.getRotation().clone().invert();
    const wInv = root.getWorldTransform().clone().invert();
    const bone = (name: string): BBone | null => {
      const e = root.findByName(name) as pc.Entity | null;
      if (!e || !e.parent) return null;
      const p = new pc.Quat().mul2(inv, e.parent.getRotation());
      const b: BBone = { e, bind: e.getLocalRotation().clone(), p, pi: p.clone().invert(), x: 0, y: 0 };
      this.bones.push(b);
      return b;
    };
    const chain = (pre: string): BBone[] => {
      const r: BBone[] = [];
      for (let k = 0; k < 12; k++) { const b = bone(pre + k); if (!b) break; r.push(b); }
      return r;
    };
    for (const key of ['fl', 'fr', 'hl', 'hr']) {
      const c = chain(key);
      if (c.length >= 4) this.legs.push({ key, c, bias: 0 });
    }
    this.nk = chain('nk'); this.tl = chain('tl'); this.sp = chain('sp'); this.jaw = chain('jaw');
    this.rootB = bone('root0');
    // Meshy ригует в позе «на шагу»: ноги пары выравниваем к среднему углу «бедро→стопа».
    const ang = (c: BBone[]): number => {
      const h = wInv.transformPoint(c[0]!.e.getPosition()), f = wInv.transformPoint(c[3]!.e.getPosition());
      return Math.atan2(f.z - h.z, h.y - f.y) * pc.math.RAD_TO_DEG;
    };
    for (const [a, b] of [['fl', 'fr'], ['hl', 'hr']]) {
      const la = this.legs.find((l) => l.key === a), lb = this.legs.find((l) => l.key === b);
      if (!la || !lb) continue;
      const ta = ang(la.c), tb = ang(lb.c), m = (ta + tb) / 2;
      la.bias = ta - m; lb.bias = tb - m;
    }
    this.valid = this.legs.length >= (kind === 'chick' ? 2 : 4);
  }

  /** speed — скорость по земле, ед/с; atk — фаза удара 0..1 (0 = не бьёт); flee — курочка удирает; howl — волк воет (морда вверх).
   *  Медведь: speed — в единицах модели (скорость / масштаб), howl — рёв, rear — встал на дыбы 0..1. */
  update(dt: number, speed: number, atk = 0, flee = false, howl = 0, rear = 0, mouth = 0, grab = 0): void {
    if (!this.valid) return;
    const bird = this.kind === 'chick', deer = this.kind === 'deer', bear = this.kind === 'bear';
    const k = Math.min(1, dt * 8);
    this.gait += ((speed > (bear ? 0.08 : 0.2) ? 1 : 0) - this.gait) * k;
    this.run += ((bird ? (flee ? 1 : 0) : bear ? Math.max(0, Math.min(1, (speed - 1.1) / 1.6)) : Math.max(0, Math.min(1, (speed - 2.6) / 2.4))) - this.run) * k;
    this.rear += (rear - this.rear) * Math.min(1, dt * 6);
    this.atk += (atk - this.atk) * Math.min(1, dt * 18);
    this.howl += (howl - this.howl) * Math.min(1, dt * 5);
    const wolf = this.kind === 'wolf';
    this.sprint += ((wolf ? Math.max(0, Math.min(1, (speed - 7) / 8)) : 0) - this.sprint) * k;
    const st = STRIDE[this.kind];
    this.ph = (this.ph + dt * speed / (st[0] + (st[1] - st[0]) * this.run + (WOLF_SPRINT - st[1]) * this.sprint)) % 1;
    this.t += dt;
    const { gait, run, ph, t, sprint } = this;
    const live = wolf || bear ? 1 : 0;   // Олег 04.10: скелет волка подвижнее — спина, плечи, шея, хвост (медведь — так же, тяжелее)
    for (const b of this.bones) { b.x = 0; b.y = 0; }
    const A = (16 + 16 * run + (4 * live + 12 * sprint)) * gait;
    for (const leg of this.legs) {
      const c = leg.c;
      const off = bird ? (leg.key === 'hl' ? 0 : 0.5) : TROT[leg.key]! + (GALLOP[leg.key]! - TROT[leg.key]!) * run;
      const a = TAU * (ph + off), f = Math.cos(a), air = Math.max(0, -Math.sin(a)) * gait;
      // f = 1 — нога впереди; air — перенос по воздуху (сгиб суставов).
      c[0]!.x += leg.bias - f * A * (bird ? 1.5 : 1);
      if (bird) { c[1]!.x += air * 38; c[2]!.x -= air * 50; c[3]!.x += air * 30 + f * A * 1.5 * (1 - air); }
      else if (leg.key[0] === 'f') { c[1]!.x -= air * (22 + 10 * run + 10 * sprint); c[2]!.x += air * (40 + 25 * run + 18 * sprint); c[3]!.x -= air * 22 * live; }
      else { c[1]!.x += air * (20 + 12 * run + 10 * sprint); c[2]!.x -= air * (34 + 16 * run + 14 * sprint); c[3]!.x += air * 18 * live; }
    }
    const nn = this.nk.length || 1;
    if (bird) {
      // В покое — то клюёт землю (корпус вперёд, ноги на месте, шея вниз + частые тычки), то осматривается.
      this.peckT -= dt;
      if (this.peckT <= 0) {
        this.peckOn = !this.peckOn;
        this.peckT = this.peckOn ? 1.3 + Math.random() * 2.2 : 0.7 + Math.random() * 1.8;
        this.lookTo = this.peckOn ? 0 : Math.random() * 2 - 1;
      }
      const still = speed <= 0.2 && !flee;
      this.peck += ((still && this.peckOn ? 1 : 0) - this.peck) * Math.min(1, dt * (still ? 5 : 12));
      this.look += ((still ? this.lookTo : 0) - this.look) * Math.min(1, dt * 6);
      const peck = this.peck;
      const tap = peck * Math.sin(t * 17) * 5, body = peck * 42 + run * gait * 10;
      const bob = Math.sin(TAU * ph * 2) * 7 * gait;
      if (this.rootB) this.rootB.x += body;
      for (const leg of this.legs) leg.c[0]!.x -= body;
      this.nk.forEach((b, i) => {
        b.x += (peck * 62 + tap + (i < 3 ? bob : -bob * 0.6)) / nn * (i < 4 ? 1.5 : 0.5);
        b.y += this.look * 26 / nn;
      });
      this.tl.forEach((b, i) => { b.y += Math.sin(t * 3 - i * 0.7) * 4; b.x -= peck * 6; });
    } else {
      const bob = Math.sin(TAU * ph * 2 + 0.8) * (3 + 3 * run) * gait;
      const breath = Math.sin(t * 1.6) * 1.5;
      const low = run * gait * (deer ? 4 : 10);          // на бегу голова тянется вперёд
      const hit = this.atk * (deer ? 70 : 45);           // олень бьёт рогами вниз, волк — выпад мордой
      // Олег 03.10: вой на луну — шея и морда задраны вверх, лёгкая дрожь; хвост опущен.
      const hw = this.howl, up = hw * ((bear ? 30 : 78) + Math.sin(t * 9) * 2.5);   // медведь ревёт — морда вперёд-вверх
      // Волк: голова водит по сторонам (принюхивается в покое, качается в такт шагу), на укусе — рывки мордой.
      const sway = live * (1 - hw) * (Math.sin(t * 0.9) * 14 * (1 - gait) + Math.sin(TAU * ph) * 6 * gait * (1 - sprint * 0.6));
      const shake = live * this.atk * Math.sin(t * 26) * 16;
      for (const b of this.nk) { b.x += ((bob + breath + low + 6 * sprint * gait) * (1 - hw) + hit - up) / nn; b.y += (sway + shake) / nn; }
      const tn = this.tl.length || 1;
      this.tl.forEach((b, i) => {
        b.y += Math.sin(t * (deer ? 7 : 5 + 4 * sprint) - i * 0.6) * (7 + 5 * gait + 5 * live) * (i ? 1 : 0.4);
        b.x -= (8 * run * gait + 10 * sprint * gait + this.atk * 10 - hw * 14) / tn * 2;
      });
      const flex = Math.sin(TAU * ph) * (5 + 4 * live + 9 * sprint) * run * gait;
      // Волк: на рыси спина вьётся из стороны в сторону, на карьере — сжимается/вытягивается; в покое дышит боками.
      const wag = live * Math.sin(TAU * ph + 0.6) * 7 * gait * (1 - sprint * 0.7);
      const idle = live * (1 - gait) * Math.sin(t * 1.6) * 1.8;
      this.sp.forEach((b, i) => { b.x += (i === 0 ? flex : -flex * 0.6) + idle; b.y += i % 2 ? -wag : wag; });
      // Корпус: скачок на карьере (перед вверх-вниз), присед и рывок на укусе.
      if (wolf && this.rootB) this.rootB.x += Math.sin(TAU * ph + 1.2) * 5 * sprint * gait + this.atk * 8;
      if (bear) {
        // Олег 21.10: удар лапой — левая передняя выбрасывается вперёд и загребает; на дыбах — перед корпуса вверх,
        // задние лапы держат вертикаль, передние подняты и машут когтями.
        const sw = this.atk, rr = this.rear;
        const fl = this.legs.find((l) => l.key === 'fl');
        if (fl) { fl.c[0]!.x -= sw * 70 * (1 - rr); fl.c[1]!.x += sw * 25; fl.c[2]!.x -= sw * 30; }
        if (rr > 0.01) {
          if (this.rootB) this.rootB.x -= rr * 55;
          for (const l of this.legs) {
            if (l.key[0] === 'h') { l.c[0]!.x += rr * 55; l.c[1]!.x -= rr * 10; }
            else {
              const w = Math.sin(t * 7 + (l.key === 'fl' ? 0 : 2)) * 25 * rr;
              l.c[0]!.x += rr * 15 - w; l.c[1]!.x -= rr * 50; l.c[2]!.x += rr * 30;
            }
          }
          for (const b of this.nk) b.x += rr * 18 / nn;   // голову держит к врагу
        }
      }
    }
    if (bear) {   // Олег 22.10: пасть открывается на броске, рёве и ударе; схватил — мотает мордой
      this.mouth += (Math.max(mouth, this.howl, this.atk * 0.7) - this.mouth) * Math.min(1, dt * 10);
      this.grabK += (grab - this.grabK) * Math.min(1, dt * 8);
      if (this.jaw[0]) this.jaw[0].x -= this.mouth * 32;
      const n2 = this.nk.length || 1;
      if (this.grabK > 0.01) for (const b of this.nk) { b.y += Math.sin(this.t * 13) * 38 * this.grabK / n2; b.x += Math.sin(this.t * 9) * 10 * this.grabK / n2; }
    }
    for (const b of this.bones) {
      if (b.x === 0 && b.y === 0) { b.e.setLocalRotation(b.bind); continue; }
      _qx.setFromAxisAngle(pc.Vec3.RIGHT, b.x);
      if (b.y !== 0) { _qy.setFromAxisAngle(pc.Vec3.UP, b.y); _qx.mul2(_qy, _qx); }
      _q.mul2(b.pi, _qx).mul(b.p).mul(b.bind);
      b.e.setLocalRotation(_q);
    }
  }
}

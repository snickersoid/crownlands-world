import * as pc from 'playcanvas';

/**
 * Свободный плащ (Дрон 08.10: «плащ как будто прилип»). У модели короля плащ был привязан к костям ног и таза —
 * повторял шаг и стоял колом. Теперь в GLB у плаща свои кости `Cape<L|C|R><0..3>` (3 колонки × 4 звена, дети верхней
 * кости позвоночника) + узлы-кончики `Cape?4`; здесь — лёгкая физика поверх них: 12 точек на нитях (Верле), тяжесть,
 * сопротивление воздуха, мягкий возврат к форме, столкновение с ногами/тазом. Плащ отстаёт на бегу, заносится в
 * повороте, качается и успокаивается. Вызывать `update` КАЖДЫЙ кадр после аниматора и поз рига.
 * Без вызова кости просто едут за спиной (жёсткий плащ) — модель остаётся годной и без физики.
 */
const COLS = ['L', 'C', 'R'];
const ROWS = 5;                                  // 4 кости + кончик
const GRAV = 9.8;
const DRAG = 3.4;                                // сопротивление воздуха (1/с): чем больше, тем сильнее плащ отстаёт на бегу
const STIFF = [0, 4, 1.8, 1, 0.7];
// Дрон 12.10: «плащ как будто порван, растопырен» — в позе привязки полотно скроено под разведённые руки и к подолу
// расходится колоколом. Боковые нити сводим к средней: плащ висит за спиной по ширине плеч.
const NARROW = [0.62, 0.6, 0.58, 0.56, 0.56];   // доля исходной ширины по звеньям (ворот → подол)             // возврат к форме по звеньям (1/с): у ворота плащ держит форму, подол свободен
const LEGS: [string, string, number][] = [
  ['LeftUpLeg', 'LeftLeg', 0.17], ['LeftLeg', 'LeftFoot', 0.15], ['LeftFoot', 'LeftToeBase', 0.15],
  ['RightUpLeg', 'RightLeg', 0.17], ['RightLeg', 'RightFoot', 0.15], ['RightFoot', 'RightToeBase', 0.15],
];

export class CapeSim {
  readonly valid: boolean;
  private spine: pc.Entity | null = null;
  private hips: pc.Entity | null = null;
  private bones: pc.Entity[][] = [];
  private restLocal: pc.Vec3[][] = [];
  private shapeLocal: pc.Vec3[][] = [];           // суженная форма покоя (к ней тянется ткань)
  private bind: pc.Vec3[][] = [];                 // поза привязки в мире — от неё считается поворот костей
  private restRot: pc.Quat[][] = [];
  private rest: pc.Vec3[][] = [];
  private p: pc.Vec3[][] = [];
  private prev: pc.Vec3[][] = [];
  private legs: [pc.Entity, pc.Entity, number][] = [];
  private live = false;
  private t = 0;

  static has(model: pc.Entity): boolean { return !!model.findByName('CapeC0'); }

  constructor(model: pc.Entity) {
    const find = (n: string): pc.Entity | null => model.findByName(n) as pc.Entity | null;
    const first = find('CapeC0');
    this.spine = (first?.parent as pc.Entity | null) ?? null;
    this.hips = find('Hips');
    if (!this.spine || !this.hips) { this.valid = false; return; }
    const inv = this.spine.getWorldTransform().clone().invert();
    const invRot = this.spine.getRotation().clone().invert();
    for (const c of COLS) {
      const col: pc.Entity[] = [], rl: pc.Vec3[] = [], rr: pc.Quat[] = [];
      for (let r = 0; r < ROWS; r++) {
        const b = find('Cape' + c + r);
        if (!b) { this.valid = false; return; }
        col.push(b);
        rl.push(inv.transformPoint(b.getPosition(), new pc.Vec3()));
        rr.push(new pc.Quat().mul2(invRot, b.getRotation()));
      }
      this.bones.push(col); this.restLocal.push(rl); this.restRot.push(rr);
      this.rest.push(rl.map(() => new pc.Vec3()));
      this.bind.push(rl.map(() => new pc.Vec3()));
      this.p.push(rl.map(() => new pc.Vec3()));
      this.prev.push(rl.map(() => new pc.Vec3()));
    }
    // Дрон 23.10: у мантии Духа полотно скроено по спине — маркер CapeFree в GLB, не сужаем.
    const free = !!find('CapeFree');
    const lat = this.restLocal[2]![0]!.clone().sub(this.restLocal[0]![0]!).normalize();
    for (let c = 0; c < 3; c++) {
      this.shapeLocal.push(this.restLocal[c]!.map((v, r) => {
        const d = v.clone().sub(this.restLocal[1]![r]!);
        return v.clone().sub(lat.clone().mulScalar(d.dot(lat) * (1 - (free ? 1 : NARROW[r]!))));
      }));
    }
    for (const [a, b, rad] of LEGS) {
      const ea = find(a), eb = find(b);
      if (ea && eb) this.legs.push([ea, eb, rad]);
    }
    this.valid = true;
  }

  /** Сбросить плащ в покой (после телепорта/смены позы). */
  reset(): void { this.live = false; }

  /**
   * @param up «вверх» мира в точке героя (на шаре — от центра планеты)
   * @param rump верхом: под плащом круп коня — подол ложится на него, а не проходит насквозь
   */
  update(dt: number, up: pc.Vec3, rump = false): void {
    if (!this.valid || !this.spine || !this.hips) return;
    const wt = this.spine.getWorldTransform();
    const s = wt.getScale().x || 1;
    for (let c = 0; c < 3; c++) for (let r = 0; r < ROWS; r++) { wt.transformPoint(this.shapeLocal[c]![r]!, this.rest[c]![r]!); wt.transformPoint(this.restLocal[c]![r]!, this.bind[c]![r]!); }
    const jump = this.p[1]![0]!.distance(this.rest[1]![0]!);
    if (!this.live || jump > 2.5 * s || !(dt > 0)) {
      for (let c = 0; c < 3; c++) for (let r = 0; r < ROWS; r++) { this.p[c]![r]!.copy(this.rest[c]![r]!); this.prev[c]![r]!.copy(this.rest[c]![r]!); }
      this.live = true;
      if (!(dt > 0)) { this.pose(); return; }
    }
    dt = Math.min(dt, 0.05);
    this.t += dt;
    const hp = this.hips.getPosition();
    // «Назад» — от таза к вороту плаща, по горизонтали.
    const B = this.rest[1]![0]!.clone().sub(hp);
    B.sub(up.clone().mulScalar(B.dot(up)));
    if (B.lengthSq() < 1e-10) return;
    B.normalize();
    const side = new pc.Vec3().cross(up, B).normalize();
    const n = dt > 1 / 45 ? 2 : 1, h = dt / n;
    const damp = Math.exp(-h * DRAG);
    const gk = GRAV * s * h * h;
    const tmp = new pc.Vec3(), tmp2 = new pc.Vec3();
    const rumpC = rump ? hp.clone().sub(up.clone().mulScalar(0.42 * s)).add(B.clone().mulScalar(0.42 * s)) : null;
    // точки ног (колено, голень, пятка, носок) и насколько каждая выступает назад от таза
    const legPts: { p: pc.Vec3; b: number }[] = [];
    for (const [ea, eb, rad] of this.legs) {
      for (const k of [0.5, 1]) {
        const q = new pc.Vec3().lerp(ea.getPosition(), eb.getPosition(), k);
        legPts.push({ p: q, b: tmp.sub2(q, hp).dot(B) + rad * s });
      }
    }
    for (let it = 0; it < n; it++) {
      for (let c = 0; c < 3; c++) {
        const P = this.p[c]!, Q = this.prev[c]!, R = this.rest[c]!;
        P[0]!.copy(R[0]!); Q[0]!.copy(R[0]!);
        for (let r = 1; r < ROWS; r++) {
          const p = P[r]!, q = Q[r]!;
          tmp.sub2(p, q).mulScalar(damp);
          q.copy(p);
          p.add(tmp);
          p.x -= up.x * gk; p.y -= up.y * gk; p.z -= up.z * gk;
          // лёгкое дыхание ткани — плащ не замирает доской и стоя
          const w = Math.sin(this.t * 1.7 + c * 1.9 + r * 0.7) * 0.25 * r * s * h * h;
          p.x += side.x * w + B.x * w * 0.6; p.y += side.y * w + B.y * w * 0.6; p.z += side.z * w + B.z * w * 0.6;
          p.lerp(p, R[r]!, 1 - Math.exp(-h * STIFF[r]!));
        }
      }
      for (let pass = 0; pass < 2; pass++) {
        // ширина полотна: соседние нити не разлетаются и не слипаются
        for (let r = 1; r < ROWS; r++) for (let c = 0; c < 2; c++) {
          const a = this.p[c]![r]!, b = this.p[c + 1]![r]!;
          const d0 = this.rest[c]![r]!.distance(this.rest[c + 1]![r]!);
          tmp.sub2(b, a);
          const d = tmp.length();
          if (d < 1e-6) continue;
          const want = Math.max(d0 * 0.72, Math.min(d0 * 1.04, d));
          if (want === d) continue;
          tmp.mulScalar((d - want) / d * 0.5);
          a.add(tmp); b.sub(tmp);
        }
        for (let c = 0; c < 3; c++) {
          const P = this.p[c]!, R = this.rest[c]!;
          for (let r = 1; r < ROWS; r++) {
            const p = P[r]!;
            // ноги: ткань ложится на отведённую назад ногу, а не проходит сквозь неё (нитей мало — толкаем «стенкой» по ширине ноги)
            for (const lp of legPts) {
              tmp.sub2(p, lp.p);
              const dv = Math.abs(tmp.dot(up)), dl = Math.abs(tmp.dot(side));
              const w = Math.min(1, Math.max(0, (0.5 * s - dv) / (0.2 * s))) * Math.min(1, Math.max(0, (0.62 * s - dl) / (0.25 * s)));
              if (w <= 0) continue;
              const need = (lp.b - tmp2.sub2(p, hp).dot(B)) * w;
              if (need > 0) { p.x += B.x * need; p.y += B.y * need; p.z += B.z * need; }
            }
            if (rumpC) {
              tmp.sub2(p, rumpC);
              const d = tmp.length(), rr = 0.5 * s;
              if (d < rr && d > 1e-6) p.add(tmp.mulScalar((rr - d) / d));
            }
            // вперёд сквозь тело плащ не уходит
            const minB = tmp.sub2(R[r]!, hp).dot(B) * 0.55;
            const off = tmp.sub2(p, hp).dot(B);
            if (off < minB) { p.x += B.x * (minB - off); p.y += B.y * (minB - off); p.z += B.z * (minB - off); }
            // длина звена
            const up1 = P[r - 1]!;
            const L = R[r]!.distance(R[r - 1]!);
            tmp.sub2(p, up1);
            const d = tmp.length();
            if (d > 1e-6) p.copy(up1).add(tmp.mulScalar(L / d));
          }
        }
      }
    }
    this.pose();
  }

  private pose(): void {
    const sr = this.spine!.getRotation();
    const a = new pc.Vec3(), b = new pc.Vec3(), ax = new pc.Vec3(), q = new pc.Quat(), base = new pc.Quat();
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < ROWS - 1; r++) {
        const bone = this.bones[c]![r]!;
        base.mul2(sr, this.restRot[c]![r]!);
        a.sub2(this.bind[c]![r + 1]!, this.bind[c]![r]!).normalize();
        b.sub2(this.p[c]![r + 1]!, this.p[c]![r]!).normalize();
        ax.cross(a, b);
        const sn = ax.length();
        if (sn > 1e-6) {
          q.setFromAxisAngle(ax.mulScalar(1 / sn), Math.atan2(sn, a.dot(b)) * pc.math.RAD_TO_DEG);
          base.mul2(q, base);
        }
        bone.setPosition(this.p[c]![r]!);
        bone.setRotation(base);
      }
    }
  }
}

import * as pc from 'playcanvas';

/**
 * Процедурный оверлей поз рук для авто-ригнутых Meshy-моделей (Страж Леса, Ходок) —
 * у них ОДИН скелет (Right/LeftShoulder/Arm/ForeArm/Hand, Spine, ноги) и единственный
 * клип 'walk'. Клипов прицела/удара нет, поэтому позу рук доводим руками ПОВЕРХ того,
 * что выставил аниматор в этом кадре (аддитивно: base_из_клипа * delta). Вызывать
 * КАЖДЫЙ кадр ПОСЛЕ animator.update().
 *
 * Оси/углы подобраны под этот конкретный авто-риг (совпадает у обеих моделей) —
 * правятся визуально по стейджу.
 */
const AX_X = new pc.Vec3(1, 0, 0);
const AX_Y = new pc.Vec3(0, 1, 0);
const AX_Z = new pc.Vec3(0, 0, 1);
const UP = new pc.Vec3(0, 1, 0);
const sm = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
/** Центр ладони от запястья вдоль руки — доля длины предплечья (п.2 Олега 28.09). */
const PALM_K = 0.4;
/** Олег 29.09: оружие держалось «в запястье» — у Meshy-рига кость Right/LeftHand = запястье,
 *  ось +Y кости ведёт к пальцам (дочерняя *Hand_End). Возвращает локальный сдвиг в центр
 *  ладони (≈55% длины кисти). Для KayKit handslot.r/hand.r — ноль (слот уже в ладони). */
export function palmOffset(bone: pc.Entity): pc.Vec3 {
  const n = (bone.name ?? '').toLowerCase();
  if (n !== 'righthand' && n !== 'lefthand') return new pc.Vec3(0, 0, 0);
  const end = bone.children.find((c) => /hand_end$/i.test(c.name ?? '')) as pc.Entity | undefined;
  if (end) return end.getLocalPosition().clone().mulScalar(0.55);
  return new pc.Vec3(0, 0.07, 0);
}

/** Кости одной стороны тела (рука + нога). */
interface Limb {
  arm: pc.Entity | null; fore: pc.Entity | null; hand: pc.Entity | null;
  thigh: pc.Entity | null; shin: pc.Entity | null; foot: pc.Entity | null; toe: pc.Entity | null;
}

export class HumanoidRig {
  readonly valid: boolean;
  private rShoulder: pc.Entity | null;
  private rArm: pc.Entity | null;
  private rFore: pc.Entity | null;
  private rHand: pc.Entity | null;
  private lArm: pc.Entity | null;
  private lFore: pc.Entity | null;
  private lHand: pc.Entity | null;
  private neck: pc.Entity | null;
  private head: pc.Entity | null;

  private modelRoot: pc.Entity;

  constructor(root: pc.Entity) {
    this.modelRoot = root;
    const find = (n: string): pc.Entity | null => this.bfs(root, n.toLowerCase());
    this.rShoulder = find('RightShoulder');
    this.rArm = find('RightArm');
    this.rFore = find('RightForeArm');
    this.rHand = find('RightHand');
    this.lArm = find('LeftArm');
    this.lFore = find('LeftForeArm');
    this.lHand = find('LeftHand');
    this.neck = find('neck');
    this.head = find('Head');
    this.valid = !!this.rArm;
    // Конечности для прыжка/стойки ног — оба скелета: авто-риг Meshy и KayKit-приключенцы.
    const any = (...ns: string[]): pc.Entity | null => { for (const n of ns) { const e = find(n); if (e) return e; } return null; };
    const limb = (s: 'Left' | 'Right', k: 'l' | 'r'): Limb | null => {
      const l: Limb = {
        arm: any(s + 'Arm', 'upperarm.' + k), fore: any(s + 'ForeArm', 'lowerarm.' + k), hand: any(s + 'Hand', 'hand.' + k),
        thigh: any(s + 'UpLeg', 'upperleg.' + k), shin: any(s + 'Leg', 'lowerleg.' + k), foot: any(s + 'Foot', 'foot.' + k), toe: any(s + 'ToeBase', 'toes.' + k),
      };
      return l.thigh && l.shin && l.foot ? l : null;
    };
    this.limbL = limb('Left', 'l');
    this.limbR = limb('Right', 'r');
  }

  private limbL: Limb | null = null;
  private limbR: Limb | null = null;
  /** Есть ли у модели кости ног (для позы прыжка / стойки лучника). */
  get hasLegs(): boolean { return !!(this.limbL && this.limbR); }
  /** Вынос левой стопы вперёд относительно правой, в долях длины ноги (для звука шагов). */
  stride(fwd: pc.Vec3): number {
    const L = this.limbL, R = this.limbR;
    if (!L || !R) return 0;
    const leg = L.shin!.getPosition().distance(L.thigh!.getPosition()) + L.foot!.getPosition().distance(L.shin!.getPosition());
    return L.foot!.getPosition().clone().sub(R.foot!.getPosition()).dot(fwd) / Math.max(1e-4, leg);
  }

  /** Направление `down`, отклонённое к `toward` на угол a (рад). */
  private tilt(toward: pc.Vec3, a: number): pc.Vec3 {
    return this.up.clone().mulScalar(-Math.cos(a)).add(toward.clone().mulScalar(Math.sin(a)));
  }

  /** «Наружу» для конечности: от противоположной стороны тела, по горизонтали. */
  private outward(me: pc.Entity, other: pc.Entity): pc.Vec3 {
    const v = me.getPosition().clone().sub(other.getPosition());
    v.sub(this.up.clone().mulScalar(v.dot(this.up)));
    return v.lengthSq() > 1e-8 ? v.normalize() : new pc.Vec3(1, 0, 0);
  }

  /**
   * Естественная поза прыжка (Олег 28.09, п.1) поверх клипа. `t` 0..1 — фаза полёта
   * (0 толчок, 0.5 верхняя точка, 1 приземление), `w` — вес, `fwd` — мировое «вперёд» тела.
   * Ноги: на толчке разогнуты, в полёте колени подтянуты (одно выше — асимметрия), носки
   * вытянуты, к приземлению ноги выпрямляются вниз-вперёд. Руки (arms=true): на толчке
   * махом вперёд-вверх, в полёте разведены для баланса и согнуты в локтях, к земле опускаются.
   */
  jumpPose(w: number, t: number, fwd: pc.Vec3, arms = true): void {
    const L = this.limbL, R = this.limbR;
    if (w <= 0.001 || !L || !R) return;
    const F = fwd.clone().sub(this.up.clone().mulScalar(fwd.dot(this.up)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const p = Math.max(0, Math.min(1, t));
    const tuck = Math.sin(Math.PI * Math.min(1, p / 0.85));             // подтягивание коленей
    const land = sm((p - 0.7) / 0.3);                                    // вытягивание к земле
    const D = pc.math.DEG_TO_RAD;
    const legs: [Limb, Limb, number][] = [[L, R, 1], [R, L, 0.62]];
    for (const [me, other, k] of legs) {
      const out = this.outward(me.thigh!, other.thigh!);
      const thighA = (58 * k * tuck + 10 * land) * D;
      const kneeA = (95 * k * tuck) * (1 - 0.6 * land) * D;
      const thighDir = this.tilt(F, thighA).add(out.clone().mulScalar(0.1)).normalize();
      this.aimSegment(me.thigh!, me.shin!, thighDir, w);
      this.aimSegment(me.shin!, me.foot!, this.tilt(F, thighA - kneeA), w);
      if (me.toe) this.aimSegment(me.foot!, me.toe, this.tilt(F, (70 - 25 * tuck) * D), w * 0.8);
    }
    if (!arms) return;
    // Мах руками: 0–0.2 вперёд-вверх, дальше разведены для баланса, к приземлению — вперёд-вниз.
    const swing = sm(p / 0.18);
    const open = sm((p - 0.15) / 0.3) * (1 - 0.5 * land);
    for (const [me, other] of [[L, R], [R, L]] as [Limb, Limb][]) {
      if (!me.arm || !me.fore || !me.hand || !other.arm) continue;
      const out = this.outward(me.arm, other.arm);
      const a = (25 + 95 * swing - 35 * open - 35 * land) * D;
      const side = F.clone().mulScalar(1 - 0.7 * open).add(out.clone().mulScalar(0.25 + 0.9 * open)).normalize();
      const upper = this.tilt(side, a);
      this.aimSegment(me.arm, me.fore, upper, w);
      // Локоть согнут: предплечье доворачиваем от плеча вперёд-вверх на ~45°.
      const bendTo = F.clone().add(this.up.clone().mulScalar(0.6));
      bendTo.sub(upper.clone().mulScalar(bendTo.dot(upper)));
      if (bendTo.lengthSq() > 1e-6) {
        const b = (35 + 20 * open) * D;
        const foreDir = upper.clone().mulScalar(Math.cos(b)).add(bendTo.normalize().mulScalar(Math.sin(b)));
        this.aimSegment(me.fore, me.hand, foreDir, w);
      }
    }
  }

  /**
   * Поза всадника (Олег 28.09, лошадь): бёдра вперёд и в стороны — обхватывают корпус
   * лошади, голени вниз к стременам, стопы носком вперёд. reins=true — руки держат поводья
   * (плечи вниз-вперёд, предплечья к холке); при стрельбе руки ведёт shootCycle.
   * `fwd` — мировое «вперёд» лошади, `bob` 0..1 — такт рыси (лёгкое пружинение коленей).
   */
  ridePose(w: number, fwd: pc.Vec3, reins: boolean, bob = 0): void {
    const L = this.limbL, R = this.limbR;
    if (w <= 0.001 || !L || !R) return;
    const F = fwd.clone().sub(this.up.clone().mulScalar(fwd.dot(this.up)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const D = pc.math.DEG_TO_RAD;
    for (const [me, other] of [[L, R], [R, L]] as [Limb, Limb][]) {
      const out = this.outward(me.thigh!, other.thigh!);
      const thigh = this.tilt(F, (62 - 6 * bob) * D).add(out.clone().mulScalar(0.55)).normalize();
      this.aimSegment(me.thigh!, me.shin!, thigh, w);
      const shin = this.tilt(F, (-12 + 8 * bob) * D).add(out.clone().mulScalar(0.12)).normalize();
      this.aimSegment(me.shin!, me.foot!, shin, w);
      if (me.toe) this.aimSegment(me.foot!, me.toe, F.clone().sub(this.up.clone().mulScalar(0.25)), w * 0.8);
    }
    if (!reins) return;
    for (const [me, other] of [[L, R], [R, L]] as [Limb, Limb][]) {
      if (!me.arm || !me.fore || !me.hand || !other.arm) continue;
      const out = this.outward(me.arm, other.arm);
      this.aimSegment(me.arm, me.fore, this.tilt(F, 28 * D).add(out.clone().mulScalar(0.12)).normalize(), w);
      this.aimSegment(me.fore, me.hand, this.tilt(F, 78 * D).sub(out.clone().mulScalar(0.25)).normalize(), w);
    }
  }

  /**
   * Возница на облучке (Олег 22.10): сидит — бёдра вперёд, голени вниз; руки держат вожжи перед собой,
   * на ходу встряхивает ими (`ph` — фаза, `k` 0..1 — едет ли). reins=false — руки не трогаем (стрельба).
   */
  drivePose(w: number, fwd: pc.Vec3, reins: boolean, ph: number, k: number): void {
    const L = this.limbL, R = this.limbR;
    if (w <= 0.001 || !L || !R) return;
    const F = fwd.clone().sub(this.up.clone().mulScalar(fwd.dot(this.up)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const D = pc.math.DEG_TO_RAD, s = Math.sin(ph) * k;
    for (const [me, other] of [[L, R], [R, L]] as [Limb, Limb][]) {
      const out = this.outward(me.thigh!, other.thigh!);
      this.aimSegment(me.thigh!, me.shin!, this.tilt(F, 86 * D).add(out.clone().mulScalar(0.18)).normalize(), w);
      this.aimSegment(me.shin!, me.foot!, this.tilt(F, 18 * D).add(out.clone().mulScalar(0.06)).normalize(), w);
      if (me.toe) this.aimSegment(me.foot!, me.toe, F.clone().sub(this.up.clone().mulScalar(0.25)), w * 0.8);
      if (!reins || !me.arm || !me.fore || !me.hand || !other.arm) continue;
      const ao = this.outward(me.arm, other.arm);
      this.aimSegment(me.arm, me.fore, this.tilt(F, (34 + 10 * s) * D).add(ao.clone().mulScalar(0.12)).normalize(), w);
      this.aimSegment(me.fore, me.hand, this.tilt(F, (82 - 14 * s) * D).sub(ao.clone().mulScalar(0.22)).normalize(), w);
    }
  }

  /**
   * Гребец в лодке (Олег 06.10): сидит на банке — бёдра вперёд, колени согнуты; руки тянут вёсла.
   * `ph` — фаза гребка (та же, что у вёсел), `k` 0..1 — гребёт ли сейчас (0 — руки спокойно на вёслах).
   */
  rowPose(w: number, fwd: pc.Vec3, ph: number, k: number): void {
    const L = this.limbL, R = this.limbR;
    if (w <= 0.001 || !L || !R) return;
    const F = fwd.clone().sub(this.up.clone().mulScalar(fwd.dot(this.up)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const D = pc.math.DEG_TO_RAD, s = Math.sin(ph) * k;
    for (const [me, other] of [[L, R], [R, L]] as [Limb, Limb][]) {
      const out = this.outward(me.thigh!, other.thigh!);
      this.aimSegment(me.thigh!, me.shin!, this.tilt(F, (84 + 4 * s) * D).add(out.clone().mulScalar(0.22)).normalize(), w);
      this.aimSegment(me.shin!, me.foot!, this.tilt(F, (32 - 6 * s) * D).normalize(), w);
      if (me.toe) this.aimSegment(me.foot!, me.toe, F.clone().sub(this.up.clone().mulScalar(0.25)), w * 0.8);
      if (!me.arm || !me.fore || !me.hand || !other.arm) continue;
      const ao = this.outward(me.arm, other.arm);
      this.aimSegment(me.arm, me.fore, this.tilt(F, (46 - 24 * s) * D).add(ao.clone().mulScalar(0.25)).normalize(), w);
      this.aimSegment(me.fore, me.hand, this.tilt(F, (94 - 12 * s) * D).add(ao.clone().mulScalar(0.1)).normalize(), w);
    }
  }

  /**
   * CRAFT-ANIM 18.11 (Дрон): работа в мастерской — корпус наклонён к верстаку на `lean` градусов, кисти тянутся
   * к точкам `rT` / `lT` (IK, null — рука не трогается), локти вниз и в стороны. Возвращает плечи (середину, до наклона) и кисти.
   */
  craftHands(w: number, fwd: pc.Vec3, rT: pc.Vec3 | null, lT: pc.Vec3 | null, lean = 0): { sh: pc.Vec3; r: pc.Vec3 | null; l: pc.Vec3 | null } | null {
    const L = this.limbL, R = this.limbR;
    if (!L?.arm || !L.fore || !L.hand || !R?.arm || !R.fore || !R.hand) return null;
    const U = this.up, F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return null;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize();
    const sp = this.spineChain(), lo = sp[sp.length - 1], nx = sp[sp.length - 2] || this.neck;
    const sh0 = L.arm.getPosition().clone().add(R.arm.getPosition()).mulScalar(0.5);   // плечи до наклона — по ним рост героя
    // наклон абсолютным направлением нижнего звена позвоночника (не копится от кадра к кадру, если клип стоит)
    if (w > 0.001 && lean && lo && nx) this.aimSegment(lo, nx, U.clone().mulScalar(Math.cos(lean * pc.math.DEG_TO_RAD)).add(F.clone().mulScalar(Math.sin(lean * pc.math.DEG_TO_RAD))), w);
    if (w > 0.001) {
      if (rT) this.ik(R.arm, R.fore, R.hand, rT, Lf.clone().mulScalar(-0.7).sub(U).sub(F.clone().mulScalar(0.3)), w);
      if (lT) this.ik(L.arm, L.fore, L.hand, lT, Lf.clone().mulScalar(0.7).sub(U).sub(F.clone().mulScalar(0.3)), w);
    }
    return { sh: sh0, r: R.hand.getPosition().clone(), l: L.hand.getPosition().clone() };
  }

  /**
   * Ноша в руках (Дрон 02.10): плечи вниз-вперёд, предплечья согнуты перед собой чуть выше
   * горизонтали — герой держит охапку на руках. `bob` −1..1 — покачивание на шаге.
   * Возвращает мировую точку между кистями (куда класть ношу) или null, если рук нет.
   */
  carryPose(w: number, fwd: pc.Vec3, bob = 0): pc.Vec3 | null {
    const L = this.limbL, R = this.limbR;
    if (w <= 0.001 || !L || !R || !L.arm || !L.fore || !L.hand || !R.arm || !R.fore || !R.hand) return null;
    const F = fwd.clone().sub(this.up.clone().mulScalar(fwd.dot(this.up)));
    if (F.lengthSq() < 1e-8) return null;
    F.normalize();
    const D = pc.math.DEG_TO_RAD;
    for (const [me, other] of [[L, R], [R, L]] as [Limb, Limb][]) {
      const out = this.outward(me.arm!, other.arm!);
      this.aimSegment(me.arm!, me.fore!, this.tilt(F, (16 + 3 * bob) * D).add(out.clone().mulScalar(0.2)).normalize(), w);
      this.aimSegment(me.fore!, me.hand!, this.tilt(F, (104 + 4 * bob) * D).sub(out.clone().mulScalar(0.1)).normalize(), w);
    }
    return L.hand.getPosition().clone().add(R.hand.getPosition()).mulScalar(0.5);
  }

  /**
   * Стойка ног лучника при стрельбе (Олег 28.09, п.2). Корпус полубоком к цели.
   * Стоит — ноги чуть расставлены. Идёт — приставные шаги (ступни не перекрещиваются).
   * ЛЕВАЯ ступня носком к противнику (`aim`), ПРАВАЯ — перпендикулярно ей (вдоль груди).
   * `move` — мировое направление движения (null = стоит), `step` — фаза шага 0..1.
   */
  archerLegs(w: number, aim: pc.Vec3, move: pc.Vec3 | null, step: number): void {
    const L = this.limbL, R = this.limbR;
    if (w <= 0.001 || !L || !R) return;
    const U = this.up;
    const A = aim.clone().sub(U.clone().mulScalar(aim.dot(U)));
    if (A.lengthSq() < 1e-8) return;
    A.normalize();
    const M = move ? move.clone().sub(U.clone().mulScalar(move.dot(U))) : null;
    if (M && M.lengthSq() > 1e-8) M.normalize();
    const walking = !!M && M.lengthSq() > 0.5;
    for (const [me, other, isLeft] of [[L, R, true], [R, L, false]] as [Limb, Limb, boolean][]) {
      const thigh = me.thigh!, shin = me.shin!, foot = me.foot!;
      const out = this.outward(thigh, other.thigh!);
      // Разворот ноги от бедра так, чтобы носок смотрел куда надо.
      const toeNow = me.toe ? me.toe.getPosition().clone().sub(foot.getPosition()) : null;
      let toeWant = isLeft ? A.clone() : new pc.Vec3().cross(U, A).normalize();
      if (!isLeft && toeNow) {
        // правая ступня ⟂ левой — берём ту из двух перпендикуляр, что ближе к текущему носку
        if (toeWant.dot(toeNow) < 0) toeWant.mulScalar(-1);
      }
      if (toeNow) {
        const tn = toeNow.clone().sub(U.clone().mulScalar(toeNow.dot(U)));
        if (tn.lengthSq() > 1e-8) {
          tn.normalize();
          let yaw = Math.atan2(new pc.Vec3().cross(tn, toeWant).dot(U), tn.dot(toeWant)) * pc.math.RAD_TO_DEG;
          yaw = Math.max(-100, Math.min(100, yaw)) * w;
          thigh.setRotation(new pc.Quat().mul2(new pc.Quat().setFromAxisAngle(U, yaw), thigh.getRotation()));
        }
      }
      const hip = thigh.getPosition().clone();
      const Lg = shin.getPosition().distance(hip) + foot.getPosition().distance(shin.getPosition());
      // Стоит: ступни шире плеч; идёт: приставной шаг вдоль движения + подъём ступни.
      let spread = 0.2 * Lg, along = 0, lift = 0;
      if (walking && M) {
        const lead = out.dot(M) >= 0;                       // ведущая — та, что со стороны движения
        const s = ((step + (lead ? 0 : 0.5)) % 1 + 1) % 1;
        const A2 = 0.14 * Lg;
        if (s < 0.45) { const u = s / 0.45; along = -A2 + 2 * A2 * sm(u); lift = 0.13 * Lg * Math.sin(Math.PI * u); }
        else { const u = (s - 0.45) / 0.55; along = A2 - 2 * A2 * u; }
        spread = 0.16 * Lg;
      }
      const horiz = out.clone().mulScalar(spread).add(M && walking ? M.clone().mulScalar(along) : new pc.Vec3());
      const h2 = Math.min(horiz.lengthSq(), (0.97 * Lg) ** 2 * 0.5);
      const down = Math.sqrt(Math.max(0.01, (0.985 * Lg) ** 2 - h2)) - lift;
      const target = hip.clone().add(horiz).sub(U.clone().mulScalar(down));
      this.ik(thigh, shin, foot, target, toeWant.clone().add(U.clone().mulScalar(0.1)), w);
      // Ступня ровно по земле, носком куда надо.
      if (me.toe) this.aimSegment(foot, me.toe, toeWant.clone().mulScalar(0.9).sub(U.clone().mulScalar(0.35 + 0.3 * (lift / (0.13 * Lg || 1)))), w);
    }
  }

  private bfs(root: pc.Entity, lname: string): pc.Entity | null {
    const q: pc.Entity[] = [root];
    while (q.length) {
      const e = q.shift()!;
      if ((e.name ?? '').toLowerCase() === lname) return e;
      for (const c of e.children) if (c instanceof pc.Entity) q.push(c);
    }
    return null;
  }

  /** Аддитивный доворот кости на `deg` вокруг локальной оси `axis` (поверх позы клипа). */
  private add(bone: pc.Entity | null, axis: pc.Vec3, deg: number): void {
    if (!bone || deg === 0) return;
    const q = new pc.Quat().setFromAxisAngle(axis, deg);
    const cur = bone.getLocalRotation().clone();
    cur.mul(q);
    bone.setLocalRotation(cur);
  }

  /**
   * Поза лучника: ЛЕВАЯ рука (с луком) поднимается к цели, ПРАВАЯ изображает выстрел
   * (задача Олега 2026-09-18 — лук в левой ладони). `draw` 0..1 — насколько поднят/
   * опущен лук (0 = руки опущены), сглаживает подъём/опускание. `elevDeg` — доп. подъём
   * руки с луком при стрельбе вверх (по дракону): отрицательный = выше.
   *
   * `nock` 0..1 — фаза ОДНОГО выстрела (задача Олега 2026-09-18: с каждым выстрелом
   * правая рука тянется за спину за новой стрелой и натягивает тетиву):
   *   0.00–0.40  правая рука уходит НАЗАД-ЗА СПИНУ к колчану — «берёт новую стрелу»;
   *   0.25–0.80  накладывает стрелу и ТЯНЕТ тетиву к щеке (натяг нарастает);
   *   0.80–1.00  «отпускание» — рука рывком идёт вперёд (тетива сорвана).
   * nock < 0 → статичный удержанный натяг (без цикла), как раньше.
   *
   * Скелет forest-warden ЗЕРКАЛЬНЫЙ (локальные оси левой/правой рук противоположны по X),
   * поэтому знаки по X зеркальны прежней (право-рукой) позе: чтобы ЛЕВАЯ рука пошла
   * вперёд, нужен +X (право-рукой было −X). Углы правятся визуально по стейджу.
   */
  aimBow(draw: number, elevDeg = 0, nock = -1): void {
    if (draw <= 0.001) return;
    const d = Math.max(0, Math.min(1, draw));
    // Задача Олега 2026-09-18: рука с луком (ЛЕВАЯ) поднята правильно относительно
    // корпуса, НО должна быть НАПРАВЛЕНА В СТОРОНУ ПРОТИВНИКА (вперёд), а не в бок.
    // Сохраняем подъём (абдукция AX_Z ~90°), но добавляем сильный ВЫНОС ВПЕРЁД к цели
    // (AX_X), чтобы кисть с луком «смотрела» на врага. Знак/углы правятся по стейджу.
    this.add(this.lArm, AX_Z, 90 * d);             // подъём руки с луком — сохраняем как есть
    this.add(this.lArm, AX_X, (42 - elevDeg) * d); // ВЫНОС ВПЕРЁД к противнику (elev≤0 → выше)
    this.add(this.lFore, AX_X, 6 * d);             // почти прямая рука с луком

    // Задача Олега 2026-09-24: ЛУК ДЕРЖИМ В КУЛАКЕ левой руки и разворачиваем правильно —
    // плоскость лука ВЕРТИКАЛЬНА, а «рога» (концы плеч) смотрят К ТЕЛУ Стража Леса
    // (рекурв изгибается назад к лучнику). Лук вшит в кость LeftHand, поэтому доворачиваем
    // саму кисть: BOW_ROLL — скрутка запястья (ставит лук вертикально вдоль руки-цели),
    // BOW_YAW — разворот кисти так, чтобы рога ушли к корпусу. Углы правятся по стейджу.
    const BOW_ROLL = 90;   // вертикализация лука (скрутка запястья вокруг оси руки)
    const BOW_YAW = 28;    // рога к телу (доворот кисти к корпусу)
    this.add(this.lHand, AX_X, BOW_ROLL * d);
    this.add(this.lHand, AX_Y, BOW_YAW * d);

    if (nock < 0) {
      // Статичный натяг (совместимость): рука тетивы просто отведена и согнута.
      this.add(this.rArm, AX_X, 30 * d);           // рука тетивы — назад
      this.add(this.rFore, AX_Y, 55 * d);          // сгиб локтя: тянем к щеке
      this.add(this.rHand, AX_Z, 22 * d);          // кисть сжата на тетиве у щеки
      return;
    }

    // Правая рука ЦИКЛОМ (задача Олега 2026-09-18): плечо ходит ВДОЛЬ ТЕЛА, локоть
    // поднимается относительно корпуса на 90° (натяг тетивы) → ВЫСТРЕЛ → предплечье
    // тянется в КОЛЧАН за новой стрелой → снова локоть 90° → снова колчан, по кругу.
    const p = Math.max(0, Math.min(1, nock));
    // draw: подъём локтя на 90° (натяг) в первой половине, спад после выстрела;
    // dip:  предплечье уходит в колчан за спину во второй половине.
    let drawUp: number, dip: number;
    if (p < 0.55) { drawUp = p / 0.55; dip = 0; }         // натяг: локоть вверх на 90°
    else { drawUp = 1 - (p - 0.55) / 0.45; dip = (p - 0.55) / 0.45; } // выстрел → колчан
    this.add(this.rArm, AX_X, (10 + 90 * drawUp) * d);   // локоть поднимается на 90° вдоль тела
    this.add(this.rFore, AX_Y, 55 * drawUp * d);          // сгиб предплечья — тетива к щеке
    this.add(this.rFore, AX_X, 52 * dip * d);             // предплечье тянется в колчан за стрелой
    // Пальцы: на натяге кулак сжат на тетиве (пальцы «взяли стрелу»), на выстреле/в
    // колчане кисть раскрыта — задача Олега 2026-09-24 «берёт стрелу правой рукой».
    this.add(this.rHand, AX_Z, 22 * drawUp * d);
  }

  // ═══ Механика выстрела из лука по референсу (задача Олега 2026-09-28, видео) ═══
  // Лук в ЛЕВОМ кулаке, левая рука прямая к цели; корпус полубоком (левым плечом к цели —
  // разворот делает Player/превью). ПРАВАЯ рука за один выстрел: отпуск тетивы → за
  // правое плечо в КОЛЧАН → вытягивает стрелу вверх → накладывает стрелу у рукояти лука →
  // тянет тетиву к ПОДБОРОДКУ (локоть назад на уровне плеча) → держит → выстрел.
  // Позу ставим мировым 2-костным IK (плечо→локоть→кисть в точку), поэтому она не
  // зависит от локальных осей костей конкретного Meshy-рига (Страж/Берегиня).
  private bow: pc.Entity | null = null;
  private bowBelly = 1;      // знак локальной X, в которую смотрит «спинка» лука (к цели)
  private bowGripX = 0;      // локальный X рукояти лука (точка хвата кулаком)
  private arrow: pc.Entity | null = null;
  private arrowLayers: number[] | null = null;

  /** Лук в левом кулаке: во время стрельбы разворачиваем его вертикально плоскостью к цели.
   *  belly: +1 если «спинка» лука смотрит в +X модели (KayKit bow), −1 если в −X (bow-forest). */
  /** Мировой «верх» героя. В аренах = +Y; на шаре Открытого мира = нормаль поверхности. */
  private up = UP.clone();
  setUp(v: pc.Vec3): void { if (v.lengthSq() > 1e-8) this.up.copy(v).normalize(); }

  setBow(bow: pc.Entity | null, belly = 1, gripX = 0): void {
    this.bow = bow; this.bowBelly = belly; this.bowGripX = gripX;
  }

  /** Слои для стрелы в руке (превью героя рисует свой слой). */
  setArrowLayers(layers: number[]): void { this.arrowLayers = layers; }

  /** Мировое направление «влево от героя» (от правого плеча к левому, по горизонтали) —
   *  в превью цель ставим сюда: герой стоит к ней полубоком, лук вытянут в сторону. */
  leftSide(): pc.Vec3 {
    if (!this.lArm || !this.rArm) return new pc.Vec3(1, 0, 0);
    const v = this.lArm.getPosition().clone().sub(this.rArm.getPosition()); v.y = 0;
    return v.lengthSq() > 1e-8 ? v.normalize() : new pc.Vec3(1, 0, 0);
  }

  hideArrow(): void { if (this.arrow) this.arrow.enabled = false; }

  // ══ Дрон 08.10: вид от 1-го лица в пещере — видны свои руки и оружие ══
  /** Мировая позиция кости головы (точка «глаз» камеры от 1-го лица). */
  headPos(): pc.Vec3 | null { return this.head ? this.head.getPosition().clone() : null; }
  /** Мировая позиция левой кисти (хват лука) — оттуда вылетает стрела. */
  bowHandPos(): pc.Vec3 | null { return this.lHand ? this.lHand.getPosition().clone() : null; }
  /** Спрятать голову (камера внутри неё): кость сжимается в точку. После аниматора, каждый кадр. */
  hideHead(on: boolean): void {
    const h = this.neck ?? this.head;
    if (!h) return;
    const k = on ? 0.001 : 1;
    if (Math.abs(h.getLocalScale().x - k) > 1e-4) h.setLocalScale(k, k, k);
  }
  /** Оружие наготове перед глазами: правая кисть — справа-снизу от взгляда, клинок вверх-вперёд.
   *  `eye/look/right/cup` — точка и оси камеры (мир), `blade` — ось клинка в координатах оружия. */
  fpvHold(w: number, eye: pc.Vec3, look: pc.Vec3, right: pc.Vec3, cup: pc.Vec3, wpn: pc.Entity | null, blade: pc.Vec3 | null): void {
    const { rArm, rFore, rHand } = this;
    if (w <= 0.001 || !rArm || !rFore || !rHand) return;
    const t = eye.clone().add(look.clone().mulScalar(0.5)).add(right.clone().mulScalar(0.27)).sub(cup.clone().mulScalar(0.36));
    this.ik(rArm, rFore, rHand, t, right.clone().mulScalar(0.7).sub(cup), w);
    if (!wpn || !blade) return;
    const cur = wpn.getWorldTransform().transformVector(blade, new pc.Vec3());
    const want = cup.clone().add(look.clone().mulScalar(0.5)).sub(right.clone().mulScalar(0.22)).normalize();
    if (cur.lengthSq() < 1e-10) return;
    cur.normalize();
    const axis = new pc.Vec3().cross(cur, want);
    const s = axis.length();
    if (s < 1e-5) return;
    const qd = new pc.Quat().setFromAxisAngle(axis.mulScalar(1 / s), Math.atan2(s, cur.dot(want)) * pc.math.RAD_TO_DEG * w);
    rHand.setRotation(new pc.Quat().mul2(qd, rHand.getRotation()));
  }

  /** Мировой доворот кости так, чтобы отрезок (bone → child) смотрел вдоль `want` (вес w). */
  private aimSegment(bone: pc.Entity, child: pc.Entity, want: pc.Vec3, w: number): void {
    const cur = child.getPosition().clone().sub(bone.getPosition());
    if (cur.lengthSq() < 1e-10 || want.lengthSq() < 1e-10) return;
    cur.normalize();
    const b = want.clone().normalize();
    const axis = new pc.Vec3().cross(cur, b);
    const s = axis.length();
    if (s < 1e-5) return;
    const ang = Math.atan2(s, cur.dot(b)) * pc.math.RAD_TO_DEG * w;
    const qd = new pc.Quat().setFromAxisAngle(axis.mulScalar(1 / s), ang);
    bone.setRotation(new pc.Quat().mul2(qd, bone.getRotation()));
  }

  /** 2-костный IK: кисть руки → `target`, локоть уходит в сторону `pole`. */
  private ik(arm: pc.Entity, fore: pc.Entity, hand: pc.Entity, target: pc.Vec3, pole: pc.Vec3, w: number): void {
    const S = arm.getPosition().clone();
    const L1 = fore.getPosition().distance(S);
    const L2 = hand.getPosition().distance(fore.getPosition());
    if (L1 < 1e-5 || L2 < 1e-5) return;
    const toT = target.clone().sub(S);
    let d = toT.length();
    if (d < 1e-5) return;
    const dir = toT.mulScalar(1 / d);
    d = Math.max(Math.abs(L1 - L2) + 1e-4, Math.min(d, (L1 + L2) * 0.999));
    const cosA = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const pOrth = pole.clone().sub(dir.clone().mulScalar(pole.dot(dir)));
    if (pOrth.lengthSq() < 1e-8) pOrth.copy(this.up).sub(dir.clone().mulScalar(dir.dot(this.up)));
    pOrth.normalize();
    const elbow = S.clone().add(dir.clone().mulScalar(L1 * cosA)).add(pOrth.mulScalar(L1 * sinA));
    this.aimSegment(arm, fore, elbow.sub(S), w);
    const tgt = S.clone().add(dir.clone().mulScalar(d));
    this.aimSegment(fore, hand, tgt.sub(fore.getPosition()), w);
  }

  private ensureArrow(): pc.Entity | null {
    if (this.arrow) return this.arrow;
    const parent = this.modelRoot;
    const mk = (r: number, g: number, b: number, em = 0): pc.StandardMaterial => {
      const m = new pc.StandardMaterial();
      m.diffuse = new pc.Color(r, g, b);
      if (em) { m.emissive = new pc.Color(r * em, g * em, b * em); }
      m.update();
      return m;
    };
    const layers = this.arrowLayers ?? undefined;
    const a = new pc.Entity('bow-arrow');
    // Древко вдоль локальной +Y (длина 1 — масштабируем при показе), хвост в начале координат.
    const shaft = new pc.Entity('arrow-shaft');
    shaft.addComponent('render', { type: 'cylinder', castShadows: false, material: mk(0.45, 0.3, 0.14), ...(layers ? { layers } : {}) });
    shaft.setLocalScale(0.018, 1, 0.018);
    shaft.setLocalPosition(0, 0.5, 0);
    a.addChild(shaft);
    const tip = new pc.Entity('arrow-tip');
    tip.addComponent('render', { type: 'cone', castShadows: false, material: mk(0.75, 0.78, 0.82, 0.25), ...(layers ? { layers } : {}) });
    tip.setLocalScale(0.045, 0.09, 0.045);
    tip.setLocalPosition(0, 1.02, 0);
    a.addChild(tip);
    const fl = new pc.Entity('arrow-fletch');
    fl.addComponent('render', { type: 'box', castShadows: false, material: mk(0.2, 0.45, 0.2), ...(layers ? { layers } : {}) });
    fl.setLocalScale(0.006, 0.14, 0.06);
    fl.setLocalPosition(0, 0.1, 0);
    a.addChild(fl);
    parent.addChild(a);
    this.arrow = a;
    return a;
  }

  /** Стрела в правой руке: хвост в кулаке, наконечник по направлению `dir`, длина `len` (мир). */
  private placeArrow(hand: pc.Vec3, dir: pc.Vec3, len: number): void {
    const a = this.ensureArrow();
    if (!a) return;
    a.enabled = true;
    const ps = (a.parent as pc.Entity | null)?.getWorldTransform().getScale().x || 1;
    a.setLocalScale(len / ps, len / ps, len / ps);
    a.setPosition(hand);
    const d = dir.clone().normalize();
    const axis = new pc.Vec3().cross(UP, d);   // ось древка — локальная +Y (мировой поворот)
    const s = axis.length();
    const q = new pc.Quat();
    if (s < 1e-5) { if (d.y < 0) q.setFromAxisAngle(new pc.Vec3(1, 0, 0), 180); }
    else q.setFromAxisAngle(axis.mulScalar(1 / s), Math.atan2(s, d.y) * pc.math.RAD_TO_DEG);
    a.setRotation(q);
  }

  /**
   * Выстрел из лука (мировая поза). `draw` 0..1 — вес позы (подъём/опускание),
   * `aim` — мировое направление на цель (можно с подъёмом по Y), `phase` 0..1 — фаза
   * одного выстрела (0 = момент выстрела), phase < 0 — держать полный натяг.
   */
  shootCycle(draw: number, aim: pc.Vec3, phase: number): void {
    const { lArm, lFore, lHand, rArm, rFore, rHand } = this;
    if (draw <= 0.001 || !lArm || !lFore || !lHand || !rArm || !rFore || !rHand || aim.lengthSq() < 1e-8) { this.hideArrow(); return; }
    const w = Math.max(0, Math.min(1, draw));
    const p = phase < 0 ? 1 : Math.max(0, Math.min(1, phase));
    const A = aim.clone().normalize();
    const SL = lArm.getPosition().clone();
    const SR = rArm.getPosition().clone();
    const across = SL.clone().sub(SR);
    across.sub(this.up.clone().mulScalar(across.dot(this.up)));
    if (across.lengthSq() < 1e-8) across.copy(A).sub(this.up.clone().mulScalar(A.dot(this.up)));
    across.normalize();
    const chest = new pc.Vec3().cross(across, this.up).normalize();          // «вперёд» груди
    const L = lFore.getPosition().distance(SL) + lHand.getPosition().distance(lFore.getPosition());

    // Задача Олега 2026-09-28 (1): ЛИЦО смотрит вдоль левой руки — на противника.
    // Корпус стоит полубоком, поэтому доворачиваем шею+голову (мировой yaw) от «вперёд
    // груди» к цели, плюс лёгкий наклон к цели по высоте.
    this.lookAt(A, chest, w);

    // ЛУК: после выстрела рука чуть опускается/расслабляется, пока правая берёт стрелу,
    // к натягу снова точно в цель на уровне подбородка.
    let low: number;
    if (p < 0.1) low = 0;
    else if (p < 0.35) low = sm((p - 0.1) / 0.25);
    else if (p < 0.6) low = 1;
    else if (p < 0.85) low = 1 - sm((p - 0.6) / 0.25);
    else low = 0;
    const aBow = A.clone().add(this.up.clone().mulScalar(-0.36 * low)).normalize();
    const bowT = SL.clone().add(aBow.clone().mulScalar(L * (0.97 - 0.07 * low))).add(this.up.clone().mulScalar(0.14 * L * (1 - low)));
    this.ik(lArm, lFore, lHand, bowT, this.up.clone().mulScalar(-1).add(chest.clone().mulScalar(0.2)), w);
    this.orientBow(aBow, lHand.getPosition(), w);

    // ПРАВАЯ рука — ключевые точки цикла.
    const grip = lHand.getPosition().clone();
    const neck = SL.clone().add(SR).mulScalar(0.5);
    // Задача Олега 2026-09-28 (2): правая рука работает ВПЕРЕДИ героя, не за спиной —
    // стрелу берёт спереди у пояса, тетиву натягивает к ГРУДИ (не к подбородку).
    // Олег 28.09 (п.1): предплечье проходило сквозь грудь — смещаем точки натяга/отпуска
    // вперёд от груди (FWD), траектория цикла та же. Локоть уводим наружу-вперёд.
    const FWD = 0.16 * L;
    const anchor = neck.clone().sub(this.up.clone().mulScalar(0.1 * L)).add(chest.clone().mulScalar(0.22 * L + FWD)).add(A.clone().mulScalar(0.04 * L));
    const back = anchor.clone().sub(A.clone().mulScalar(0.16 * L)).add(chest.clone().mulScalar(0.04 * L));
    const quiver = SR.clone().sub(this.up.clone().mulScalar(0.42 * L)).add(chest.clone().mulScalar(0.38 * L)).add(across.clone().mulScalar(0.12 * L));
    const pulled = quiver.clone().add(this.up.clone().mulScalar(0.2 * L)).add(chest.clone().mulScalar(0.08 * L));
    const nock = grip.clone().sub(A.clone().mulScalar(0.24 * L)).sub(this.up.clone().mulScalar(0.03 * L)).add(chest.clone().mulScalar(0.06 * L));
    const poleDraw = A.clone().mulScalar(-1).sub(this.up.clone().mulScalar(0.15)).sub(across.clone().mulScalar(0.35)).add(chest.clone().mulScalar(0.25));
    const poleQuiver = this.up.clone().mulScalar(-0.6).sub(across.clone().mulScalar(0.6)).sub(chest.clone().mulScalar(0.2));
    const poleNock = this.up.clone().mulScalar(-0.7).sub(across.clone().mulScalar(0.5)).add(chest.clone().mulScalar(0.2));

    let hand: pc.Vec3, pole: pc.Vec3;
    const mix = (a: pc.Vec3, b: pc.Vec3, t: number): pc.Vec3 => new pc.Vec3().lerp(a, b, sm(t));
    if (p < 0.1) { hand = mix(anchor, back, p / 0.1); pole = poleDraw; }                                   // отпуск тетивы
    else if (p < 0.38) { const t = (p - 0.1) / 0.28; hand = mix(back, quiver, t); pole = mix(poleDraw, poleQuiver, t); } // в колчан
    else if (p < 0.5) { hand = mix(quiver, pulled, (p - 0.38) / 0.12); pole = poleQuiver; }              // тянет стрелу
    else if (p < 0.68) { const t = (p - 0.5) / 0.18; hand = mix(pulled, nock, t); pole = mix(poleQuiver, poleNock, t); } // накладывает
    else { const t = (p - 0.68) / 0.32; hand = mix(nock, anchor, t); pole = mix(poleNock, poleDraw, t); }  // натяг к груди
    this.ik(rArm, rFore, rHand, hand, pole, w);

    // Стрела в руке: взята спереди (наконечником вперёд-вверх) → разворачивается к цели.
    if (p >= 0.4 && w > 0.5) {
      const down = chest.clone().add(this.up.clone().mulScalar(0.35));
      const t = p < 0.5 ? 0 : p < 0.68 ? sm((p - 0.5) / 0.18) : 1;
      const hp = rHand.getPosition().clone();
      const toGrip = grip.clone().sub(hp);
      const fwd = toGrip.lengthSq() > 1e-6 ? toGrip.normalize() : A.clone();
      this.placeArrow(hp, new pc.Vec3().lerp(down, fwd, t), L * 1.12);
    } else this.hideArrow();
  }

  /** Голова (шея 40% + голова 60%) поворачивается от «вперёд груди» к направлению `A`. */
  private lookAt(A: pc.Vec3, chest: pc.Vec3, w: number): void {
    if (!this.head) return;
    const U = this.up;
    const h = A.clone().sub(U.clone().mulScalar(A.dot(U)));
    if (h.lengthSq() < 1e-8) return;
    h.normalize();
    let yaw = Math.atan2(new pc.Vec3().cross(chest, h).dot(U), chest.dot(h)) * pc.math.RAD_TO_DEG;
    yaw = Math.max(-100, Math.min(100, yaw)) * w;
    const pitch = Math.asin(Math.max(-1, Math.min(1, A.dot(U)))) * pc.math.RAD_TO_DEG * 0.6 * w;
    const qYaw = (k: number) => new pc.Quat().setFromAxisAngle(this.up, yaw * k);
    const turn = (bone: pc.Entity | null, k: number): void => {
      if (!bone) return;
      bone.setRotation(new pc.Quat().mul2(qYaw(k), bone.getRotation()));
    };
    turn(this.neck, 0.4);
    turn(this.head, this.neck ? 0.6 : 1);
    if (pitch) {
      // ось наклона — горизонталь, перпендикулярная взгляду (после поворота взгляд ≈ h)
      const side = new pc.Vec3().cross(h, this.up).normalize();
      const qp = new pc.Quat().setFromAxisAngle(side, pitch);
      this.head.setRotation(new pc.Quat().mul2(qp, this.head.getRotation()));
    }
  }

  /** Лук вертикально, плоскостью через направление на цель, рукоять — в кулаке. */
  private orientBow(aim: pc.Vec3, gripPos: pc.Vec3, w: number): void {
    const bow = this.bow;
    if (!bow) return;
    const X = aim.clone().mulScalar(this.bowBelly).normalize();
    const Z = this.up.clone().sub(aim.clone().mulScalar(aim.dot(this.up)));
    if (Z.lengthSq() < 1e-6) return;
    Z.normalize();
    const Y = new pc.Vec3().cross(Z, X);
    const m = new pc.Mat4();
    const dd = m.data;
    dd[0] = X.x; dd[1] = X.y; dd[2] = X.z;
    dd[4] = Y.x; dd[5] = Y.y; dd[6] = Y.z;
    dd[8] = Z.x; dd[9] = Z.y; dd[10] = Z.z;
    const q = new pc.Quat().setFromMat4(m);
    const ws = bow.getWorldTransform().getScale().x || 1;
    // Олег 28.09 (п.2): лук торчал из запястья (кость LeftHand = запястье). Сдвигаем хват
    // вдоль руки (предплечье → кисть) в ладонь.
    const palm = gripPos.clone();
    if (this.lFore) {
      const along = gripPos.clone().sub(this.lFore.getPosition());
      const fl = along.length();
      if (fl > 1e-5) palm.add(along.mulScalar(PALM_K));
    }
    const pos = palm.sub(X.clone().mulScalar(this.bowGripX * ws));
    bow.setRotation(new pc.Quat().slerp(bow.getRotation().clone(), q, w));
    bow.setPosition(new pc.Vec3().lerp(bow.getPosition().clone(), pos, w));
  }

  /** Кости корпуса (снизу вверх) — для скрутки/осанки. */
  private spineChain(): pc.Entity[] {
    if (!this.spines) {
      const find = (n: string): pc.Entity | null => this.bfs(this.modelRoot, n.toLowerCase());
      this.spines = ['Spine02', 'Spine01', 'Spine'].map(find).filter((e): e is pc.Entity => !!e);
      this.hips = find('Hips');
      this.lClav = find('LeftShoulder');
    }
    return this.spines;
  }
  private spines: pc.Entity[] | null = null;
  private hips: pc.Entity | null = null;
  private lClav: pc.Entity | null = null;

  /** Мировой доворот кости вокруг оси `axis` на `deg`. */
  private rotW(bone: pc.Entity | null, axis: pc.Vec3, deg: number): void {
    if (!bone || Math.abs(deg) < 1e-3) return;
    bone.setRotation(new pc.Quat().mul2(new pc.Quat().setFromAxisAngle(axis, deg), bone.getRotation()));
  }

  /**
   * Осанка поверх клипа (Олег 29.09, Supreme Commander «встал криво»): таз ровно и
   * развёрнут вперёд, позвоночник выпрямлен, плечи расправлены (ровно и чуть назад),
   * голова над корпусом и слегка опущена. `standing` — вес стойки на месте: ноги прямые,
   * на ширине плеч, ступни ровно носком вперёд (кадр-0 walk-клипа — середина шага).
   * `fwd` — мировое «вперёд» тела. Вызывать ПОСЛЕ аниматора и ДО замаха/прыжка.
   */
  posture(w: number, fwd: pc.Vec3, standing = 0): void {
    if (w <= 0.001) return;
    const U = this.up;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize();         // «влево» тела
    const spines = this.spineChain();
    const L = this.limbL, R = this.limbR;
    // Таз: линия бёдер горизонтальна и перпендикулярна «вперёд» (без перекоса/скрутки).
    if (this.hips && L && R) {
      const cur = L.thigh!.getPosition().clone().sub(R.thigh!.getPosition());
      if (cur.lengthSq() > 1e-8) {
        cur.normalize();
        const axis = new pc.Vec3().cross(cur, Lf);
        const s = axis.length();
        if (s > 1e-5) this.rotW(this.hips, axis.mulScalar(1 / s), Math.atan2(s, cur.dot(Lf)) * pc.math.RAD_TO_DEG * w * (0.5 + 0.5 * standing));
      }
    }
    // Позвоночник: каждое звено почти вертикально (грудь чуть вперёд — гордая стойка).
    const chain = [...spines, this.neck].filter((e): e is pc.Entity => !!e);
    const upright = U.clone().add(F.clone().mulScalar(0.04)).normalize();
    for (let i = 0; i + 1 < chain.length; i++) this.aimSegment(chain[i]!, chain[i + 1]!, upright, w * 0.85);
    // Плечи расправлены: ключицы — строго в стороны, ровно по высоте и чуть назад.
    const clav = (c: pc.Entity | null, arm: pc.Entity | null, side: pc.Vec3): void => {
      if (c && arm) this.aimSegment(c, arm, side.clone().sub(F.clone().mulScalar(0.1)).add(U.clone().mulScalar(0.02)), w);
    };
    clav(this.rShoulder, this.rArm, Lf.clone().mulScalar(-1));
    clav(this.lClav, this.lArm, Lf);
    // Голова: шея — над корпусом, голова прямо вперёд и чуть опущена (~9°).
    if (this.neck && this.head) this.aimSegment(this.neck, this.head, U.clone().add(F.clone().mulScalar(0.06)), w);
    if (this.head) {
      const kids = this.head.children.filter((c): c is pc.Entity => c instanceof pc.Entity && /head_?end$/i.test(c.name ?? ''));
      if (kids[0]) this.aimSegment(this.head, kids[0], U.clone().add(F.clone().mulScalar(0.16)), w);
    }
    // Руки на месте опущены свободно вдоль тела, локоть чуть согнут.
    if (standing > 0.001) this.armsDown(w * standing, F);
    // Ноги на месте: прямые, ступни на ширине плеч, носки вперёд (чуть врозь).
    if (standing > 0.001 && L && R) {
      for (const [me, other] of [[L, R], [R, L]] as [Limb, Limb][]) {
        const thigh = me.thigh!, shin = me.shin!, foot = me.foot!;
        const out = this.outward(thigh, other.thigh!);
        const hip = thigh.getPosition().clone();
        const Lg = shin.getPosition().distance(hip) + foot.getPosition().distance(shin.getPosition());
        const target = hip.clone().add(out.clone().mulScalar(0.09 * Lg)).sub(U.clone().mulScalar(0.975 * Lg));
        this.ik(thigh, shin, foot, target, F.clone().add(out.clone().mulScalar(0.15)), w * standing);
        const toe = F.clone().add(out.clone().mulScalar(0.18)).normalize();
        if (me.toe) this.aimSegment(foot, me.toe, toe.mulScalar(0.9).sub(U.clone().mulScalar(0.35)), w * standing);
      }
    }
  }

  /**
   * Гордая осанка тела «Женщина» (Олег 03.10: «сделай ей осанку»): грудь приподнята, плечи отведены
   * назад, шея над корпусом (голова не уходит вперёд), взгляд прямо. Вызывать ПОСЛЕ posture().
   */
  poise(w: number, fwd: pc.Vec3): void {
    if (w <= 0.001) return;
    const U = this.up;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize();
    const spines = this.spineChain();
    const top = spines[spines.length - 1];
    if (top && this.neck) this.aimSegment(top, this.neck, U.clone().sub(F.clone().mulScalar(0.07)), w);
    if (this.rShoulder && this.rArm) this.aimSegment(this.rShoulder, this.rArm, Lf.clone().mulScalar(-1).sub(F.clone().mulScalar(0.24)), w);
    if (this.lClav && this.lArm) this.aimSegment(this.lClav, this.lArm, Lf.clone().sub(F.clone().mulScalar(0.24)), w);
    if (this.neck && this.head) this.aimSegment(this.neck, this.head, U.clone().sub(F.clone().mulScalar(0.10)), w);
    if (this.head) {
      const kids = this.head.children.filter((c): c is pc.Entity => c instanceof pc.Entity && /head_?end$/i.test(c.name ?? ''));
      if (kids[0]) this.aimSegment(this.head, kids[0], U.clone().add(F.clone().mulScalar(0.02)), w);
    }
  }

  /**
   * Приседание поверх клипа (Олег 04.10, Сурмаг: «должен прыгать, ноги сгибаться»): таз опускается
   * на долю `depth` длины ноги, ступни остаются на месте, колени уходят вперёд и чуть в стороны.
   * Вызывать ПОСЛЕ аниматора; клип должен переписывать позу каждый кадр.
   */
  squat(w: number, fwd: pc.Vec3, depth = 0.3, pitch = 0): void {
    const L = this.limbL, R = this.limbR;
    this.spineChain();
    if (w <= 0.001 || !L || !R || !this.hips) return;
    const U = this.up;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const feet = [L.foot!.getPosition().clone(), R.foot!.getPosition().clone()];
    const Lg = L.shin!.getPosition().distance(L.thigh!.getPosition()) + L.foot!.getPosition().distance(L.shin!.getPosition());
    // pitch — таз наклонён вперёд (град): корпус ложится к земле, ступни остаются где были
    if (pitch) this.rotW(this.hips, new pc.Vec3().cross(U, F).normalize(), pitch * w);
    this.hips.setPosition(this.hips.getPosition().clone().sub(U.clone().mulScalar(depth * Lg * w)));
    const legs: [Limb, Limb, pc.Vec3][] = [[L, R, feet[0]!], [R, L, feet[1]!]];
    for (const [me, other, at] of legs) {
      const out = this.outward(me.thigh!, other.thigh!);
      this.ik(me.thigh!, me.shin!, me.foot!, at, F.clone().add(out.clone().mulScalar(0.35)), 1);
      if (me.toe) this.aimSegment(me.foot!, me.toe, F.clone().mulScalar(0.9).add(out.clone().mulScalar(0.16)).sub(U.clone().mulScalar(0.35)), 1);
    }
  }

  /**
   * Поза «набирает силу» (Олег 04.10, Сурмаг): стоит, ноги шире плеч, руки разведены в стороны
   * ладонями к небу, грудь раскрыта, голова запрокинута вверх. `fwd` — мировое «вперёд» тела.
   */
  invoke(w: number, fwd: pc.Vec3): void {
    if (w <= 0.001) return;
    const U = this.up;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize();
    const L = this.limbL, R = this.limbR;
    if (L && R) {
      for (const [me, other] of [[L, R], [R, L]] as [Limb, Limb][]) {
        const thigh = me.thigh!, shin = me.shin!, foot = me.foot!;
        const out = this.outward(thigh, other.thigh!);
        const hip = thigh.getPosition().clone();
        const Lg = shin.getPosition().distance(hip) + foot.getPosition().distance(shin.getPosition());
        const target = hip.clone().add(out.clone().mulScalar(0.24 * Lg)).sub(U.clone().mulScalar(0.95 * Lg));
        this.ik(thigh, shin, foot, target, F.clone().add(out.clone().mulScalar(0.2)), w);
        if (me.toe) this.aimSegment(foot, me.toe, F.clone().mulScalar(0.9).add(out.clone().mulScalar(0.3)).sub(U.clone().mulScalar(0.35)), w);
      }
    }
    const spines = this.spineChain();
    const top = spines[spines.length - 1];
    if (top && this.neck) this.aimSegment(top, this.neck, U.clone().sub(F.clone().mulScalar(0.22)), w);
    for (const [arm, fore, hand, side] of [[this.rArm, this.rFore, this.rHand, -1], [this.lArm, this.lFore, this.lHand, 1]] as [pc.Entity | null, pc.Entity | null, pc.Entity | null, number][]) {
      if (!arm || !fore || !hand) continue;
      const out = Lf.clone().mulScalar(side);
      this.aimSegment(arm, fore, out.clone().add(U.clone().mulScalar(0.28)).sub(F.clone().mulScalar(0.12)), w);
      this.aimSegment(fore, hand, out.clone().add(U.clone().mulScalar(0.75)).sub(F.clone().mulScalar(0.05)), w);
    }
    if (this.neck && this.head) this.aimSegment(this.neck, this.head, U.clone().sub(F.clone().mulScalar(0.47)), w);
    if (this.head) {
      const kids = this.head.children.filter((c): c is pc.Entity => c instanceof pc.Entity && /head_?end$/i.test(c.name ?? ''));
      if (kids[0]) this.aimSegment(this.head, kids[0], U.clone().mulScalar(0.64).sub(F.clone().mulScalar(0.77)), w);
    }
  }

  /**
   * Поза «вбирает тьму» (Олег 12.10, Сурмаг: прежняя — руки в стороны и дрожь — выглядела как удар током).
   * Теперь медленно и тяжело: оседает на согнутых ногах, хребет скручен вперёд, голова упала на грудь, руки
   * висят перед собой согнутыми когтями; грудь редко и глубоко вздымается. К концу (`rise` 0..1) медленно
   * распрямляется во весь рост, руки расходятся низко в стороны, голова поднимается на жертву и клонится набок.
   * `t` — время позы, с. Вызывать ПОСЛЕ аниматора.
   */
  devour(w: number, fwd: pc.Vec3, t: number, rise: number): void {
    if (w <= 0.001) return;
    const U = this.up;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize();
    const low = 1 - rise;
    const heave = Math.pow(0.5 + 0.5 * Math.sin(t * 2.1), 3);          // редкий глубокий вдох
    this.squat(w * (0.25 + 0.75 * low), F, 0.36 + 0.05 * heave, 22);
    const spines = this.spineChain();
    const curl = (52 * low - 9 * rise - 9 * heave * low) * w, sway = Math.sin(t * 0.9) * 5 * w;
    for (const sp of spines) { this.rotW(sp, Lf, curl / spines.length); this.rotW(sp, F, sway / spines.length); }
    for (const [arm, fore, hand, side] of [[this.rArm, this.rFore, this.rHand, -1], [this.lArm, this.lFore, this.lHand, 1]] as [pc.Entity | null, pc.Entity | null, pc.Entity | null, number][]) {
      if (!arm || !fore || !hand) continue;
      const out = Lf.clone().mulScalar(side);
      // внизу: плечо вниз-вперёд, предплечье подогнуто к груди (когти); в рост: руки низко в стороны, ладони вперёд
      const a1 = this.tilt(F, 0.35).mulScalar(low).add(out.clone().mulScalar(0.45 * low + 0.95 * rise)).sub(U.clone().mulScalar(0.75 * rise)).sub(F.clone().mulScalar(0.15 * rise));
      const a2 = this.tilt(F, 1.25 - 0.3 * heave).mulScalar(low).add(out.clone().mulScalar(0.1 * low + 0.9 * rise)).sub(U.clone().mulScalar(0.55 * rise)).add(F.clone().mulScalar(0.35 * rise));
      this.aimSegment(arm, fore, a1, w);
      this.aimSegment(fore, hand, a2, w);
    }
    // голова: на груди → медленно на жертву, с наклоном набок
    if (this.neck && this.head) this.aimSegment(this.neck, this.head, U.clone().mulScalar(0.35 + 0.65 * rise).add(F.clone().mulScalar(0.95 * low + 0.12)), w);
    this.rotW(this.head, Lf, 26 * low * w);
    this.rotW(this.head, F, 24 * rise * Math.sin(t * 1.3) * w);
  }

  /** Голова набок (град, вокруг оси «вперёд») — разглядывает жертву, как птица. */
  cock(deg: number, fwd: pc.Vec3): void { this.rotW(this.neck, fwd, deg * 0.4); this.rotW(this.head, fwd, deg * 0.6); }

  /**
   * На четвереньках (Олег 12.10: «чтобы иногда ползли на 4-х лапах»): таз низко, хребет почти лежит, руки
   * упёрты в землю и шагают как передние лапы в противоход ногам клипа, голова задрана на жертву.
   * Вызывать ПОСЛЕ аниматора (шаг ног — из walk-клипа).
   */
  prowl(w: number, fwd: pc.Vec3, move: number): void {
    const L = this.limbL, R = this.limbR;
    if (w <= 0.001 || !L || !R) return;
    const U = this.up;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize();
    const leg = L.shin!.getPosition().distance(L.thigh!.getPosition()) + L.foot!.getPosition().distance(L.shin!.getPosition());
    const st = Math.max(-1, Math.min(1, L.foot!.getPosition().clone().sub(R.foot!.getPosition()).dot(F) / Math.max(1e-4, leg * 0.55))) * move;
    const gU = Math.min(L.foot!.getPosition().dot(U), R.foot!.getPosition().dot(U)) - 0.06 * leg;     // уровень земли (под щиколоткой)
    this.squat(w, F, 0.46, 52);
    const spines = this.spineChain();
    for (const sp of spines) { this.rotW(sp, Lf, 30 * w / spines.length); this.rotW(sp, U, st * 14 * w / spines.length); }
    for (const [arm, fore, hand, side] of [[this.rArm, this.rFore, this.rHand, -1], [this.lArm, this.lFore, this.lHand, 1]] as [pc.Entity | null, pc.Entity | null, pc.Entity | null, number][]) {
      if (!arm || !fore || !hand) continue;
      const out = Lf.clone().mulScalar(side);
      const a = -st * side;                                          // +1 — эта рука впереди
      const S = arm.getPosition(), len = fore.getPosition().distance(S) + hand.getPosition().distance(fore.getPosition());
      const lift = Math.max(0, 1 - Math.abs(a) * 1.6) * move;        // на переносе кисть отрывается от земли
      const tg = S.clone().sub(U.clone().mulScalar(S.dot(U) - gU - lift * 0.14 * len)).add(F.clone().mulScalar((0.22 + 0.34 * a) * len)).add(out.clone().mulScalar(0.2 * len));
      this.ik(arm, fore, hand, tg, out.clone().sub(F.clone().mulScalar(0.5)).add(U.clone().mulScalar(0.4)), w);
    }
    this.rotW(this.neck, Lf, -40 * w);
    this.rotW(this.head, Lf, -36 * w);
  }

  /**
   * Тяжёлая поступь великана поверх walk-клипа (Олег 04.10, Сурмаг: «огромные руки, но он ими не шевелит»).
   * Такт берётся из самих ног клипа (какая стопа впереди) — руки машут в противоход ногам, локти согнуты,
   * корпус наклонён вперёд и скручивается за руками, голова держит взгляд вперёд.
   * `move` 0..1 — идёт ли (на месте руки просто висят), `run` 0..1 — шаг → бег. После аниматора, до замаха/прыжка.
   */
  gait(w: number, fwd: pc.Vec3, move: number, run: number): void {
    const L = this.limbL, R = this.limbR;
    if (w <= 0.001 || !L || !R) return;
    const U = this.up;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize();
    const D = pc.math.DEG_TO_RAD;
    const leg = L.shin!.getPosition().distance(L.thigh!.getPosition()) + L.foot!.getPosition().distance(L.shin!.getPosition());
    // +1 — левая стопа впереди, −1 — правая
    const st = Math.max(-1, Math.min(1, L.foot!.getPosition().clone().sub(R.foot!.getPosition()).dot(F) / Math.max(1e-4, leg * 0.55))) * move;
    const spines = this.spineChain();
    const lean = (5 + 4 * move + 13 * run) * w, twist = st * (7 + 9 * run) * w;
    for (const sp of spines) { this.rotW(sp, Lf, lean / spines.length); this.rotW(sp, U, twist / spines.length); }
    for (const [arm, fore, hand, side] of [[this.rArm, this.rFore, this.rHand, -1], [this.lArm, this.lFore, this.lHand, 1]] as [pc.Entity | null, pc.Entity | null, pc.Entity | null, number][]) {
      if (!arm || !fore || !hand) continue;
      const out = Lf.clone().mulScalar(side);
      const a = -st * side;                                         // +1 — эта рука идёт вперёд
      const up = (10 + a * (24 + 14 * run)) * D;                    // плечо: от «вниз» вперёд/назад
      const bend = (16 + 20 * run + Math.max(0, a) * (22 + 14 * run)) * D;   // локоть сильнее согнут на махе вперёд
      this.aimSegment(arm, fore, this.tilt(F, up).add(out.clone().mulScalar(0.3)), w);
      this.aimSegment(fore, hand, this.tilt(F, up + bend).add(out.clone().mulScalar(0.12 - 0.2 * Math.max(0, a))), w);
    }
    if (this.neck && this.head) this.aimSegment(this.neck, this.head, U.clone().add(F.clone().mulScalar(0.3)), w * 0.7);
  }

  /** Дрон 10.10: щит со спины — в левую руку перед собой. Левая кисть выходит перед грудью (локоть вниз-наружу),
   *  щит `sh` (лицо +Z, верх +Y) ставится по миру перед кулаком лицом к врагу. `bump` 0..1 — толчок щитом
   *  навстречу удару. Вызывать после аниматора и взмаха; до вызова щит должен стоять в позе «на спине». */
  shieldGuard(w: number, fwd: pc.Vec3, sh: pc.Entity, bump = 0): void {
    const { lArm, lFore, lHand } = this;
    if (w <= 0.001 || !lArm || !lFore || !lHand) return;
    const U = this.up;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize();
    const SL = lArm.getPosition().clone();
    const LL = lFore.getPosition().distance(SL) + lHand.getPosition().distance(lFore.getPosition());
    const tgt = SL.clone().add(F.clone().mulScalar((0.6 + 0.2 * bump) * LL)).sub(U.clone().mulScalar(0.14 * LL)).sub(Lf.clone().mulScalar(0.24 * LL));
    this.ik(lArm, lFore, lHand, tgt, U.clone().mulScalar(-1).add(Lf.clone().mulScalar(0.7)), w);
    // Щит: лицом вперёд и чуть наружу (влево), пластина сразу перед кулаком.
    const Z = F.clone().add(Lf.clone().mulScalar(0.22)).normalize();
    const X = new pc.Vec3().cross(U, Z).normalize();
    const k = sh.getWorldTransform().getScale().y;
    const pos = lHand.getPosition().clone().add(Z.clone().mulScalar(0.04 * LL - 0.2 * k)).sub(U.clone().mulScalar(0.12 * k));
    const m4 = new pc.Mat4();
    m4.set([X.x, X.y, X.z, 0, U.x, U.y, U.z, 0, Z.x, Z.y, Z.z, 0, 0, 0, 0, 1]);
    const q = new pc.Quat().setFromMat4(m4);
    sh.setPosition(new pc.Vec3().lerp(sh.getPosition(), pos, w));
    sh.setRotation(new pc.Quat().slerp(sh.getRotation(), q, w));
  }

  /**
   * MINE2 27.11 (Дрон): удар добычи поверх клипа, `phase` 0..1, `fwd` — «вперёд» тела. Виды:
   * pick — кирка двумя руками из-за головы в камень перед собой; axe — топор двумя руками вбок по стволу на уровне пояса;
   * sickle — присел, серп низко справа налево, левая рука собирает колосья; hwood — руками тянется к ветке и обламывает её вниз;
   * hstone — сидя выковыривает камни, руки по очереди; hfood — сидя рвёт колосья, руки по очереди.
   */
  mineSwing(phase: number, kind: string, fwd: pc.Vec3): void {
    const { rArm, rFore, rHand, lArm, lFore, lHand } = this;
    if (!rArm || !rFore || !rHand || !lArm || !lFore || !lHand) return;
    const p = Math.max(0, Math.min(1, phase)), U = this.up;
    const w = sm(p / 0.12) * (1 - sm((p - 0.82) / 0.18));
    if (w <= 0.001) return;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize(), Rt = Lf.clone().mulScalar(-1);
    const low = kind === 'sickle' || kind === 'hstone' || kind === 'hfood';
    if (low) this.squat(w, F, kind === 'sickle' ? 0.26 : 0.38, kind === 'sickle' ? 12 : 20);
    const wind = sm(p / 0.4), hit = sm((p - 0.45) / 0.2);
    const lean = (kind === 'pick' ? -8 * wind + 32 * hit : kind === 'axe' ? 4 * wind + 8 * hit : kind === 'hwood' ? -6 * wind + 14 * hit : low ? 16 + 5 * Math.sin(p * Math.PI * 2) : 0) * w;
    const twist = (kind === 'axe' ? -38 * wind + 70 * hit : kind === 'sickle' ? -24 * wind + 48 * hit : 0) * w;
    const spines = this.spineChain();
    const k = spines.length ? 1 / spines.length : 0;
    for (const b of spines) { this.rotW(b, U, twist * k); this.rotW(b, Lf, lean * k); }
    this.rotW(this.neck ?? this.head, U, -twist * 0.5);
    const SR = rArm.getPosition().clone(), SL = lArm.getPosition().clone();
    const L = rFore.getPosition().distance(SR) + rHand.getPosition().distance(rFore.getPosition());
    type Key = [number, number, number, number];   // [фаза, вперёд, вверх, вправо] в длинах руки
    const at = (K: Key[], o: pc.Vec3): pc.Vec3 => {
      let i = 0;
      while (i < K.length - 2 && p > K[i + 1]![0]) i++;
      const a = K[i]!, b = K[i + 1]!, u = sm((p - a[0]) / Math.max(1e-4, b[0] - a[0]));
      const f = a[1] + (b[1] - a[1]) * u, up = a[2] + (b[2] - a[2]) * u, r = a[3] + (b[3] - a[3]) * u;
      return o.clone().add(F.clone().mulScalar(f * L)).add(U.clone().mulScalar(up * L)).add(Rt.clone().mulScalar(r * L));
    };
    const poleR = Rt.clone().sub(U.clone().mulScalar(0.5)), poleL = Lf.clone().sub(U.clone().mulScalar(0.5));
    if (kind === 'pick' || kind === 'axe') {
      // обе кисти на рукояти: правая у головы инструмента, левая ниже — ближе к телу
      const C = new pc.Vec3().lerp(SR, SL, 0.5);
      const K: Key[] = kind === 'pick' ? [
        [0.00, 0.45, -0.45, 0.05], [0.40, -0.05, 0.95, 0.1], [0.47, -0.1, 1.0, 0.1], [0.62, 0.85, -0.4, 0.05], [0.72, 0.8, -0.5, 0.05], [1.00, 0.45, -0.45, 0.05],
      ] : [
        [0.00, 0.4, -0.35, 0.1], [0.40, -0.05, 0.25, 0.75], [0.47, -0.1, 0.28, 0.8], [0.62, 0.8, 0.0, -0.15], [0.72, 0.6, -0.05, -0.45], [1.00, 0.4, -0.35, 0.1],
      ];
      const G = at(K, C);
      this.ik(rArm, rFore, rHand, G, poleR, w);
      this.ik(lArm, lFore, lHand, G.clone().add(Lf.clone().mulScalar(0.1 * L)).sub(F.clone().mulScalar(0.12 * L)).sub(U.clone().mulScalar(0.06 * L)), poleL, w);
      this.rotW(rHand, Lf, (-30 * wind + 55 * hit) * w);
      return;
    }
    const KR: Key[] = kind === 'sickle' ? [
      [0.00, 0.45, -0.75, 0.25], [0.35, 0.55, -0.85, 0.65], [0.45, 0.6, -0.88, 0.62], [0.62, 0.75, -0.95, -0.45], [1.00, 0.45, -0.75, 0.25],
    ] : kind === 'hwood' ? [
      [0.00, 0.4, -0.6, 0.1], [0.35, 0.75, 0.7, -0.05], [0.50, 0.78, 0.75, -0.05], [0.68, 0.45, -0.2, 0.05], [1.00, 0.4, -0.6, 0.1],
    ] : kind === 'hstone' ? [
      [0.00, 0.45, -0.7, 0.1], [0.28, 0.8, -1.1, 0.05], [0.50, 0.5, -0.55, 0.15], [0.75, 0.8, -1.1, 0.05], [1.00, 0.45, -0.7, 0.1],
    ] : [
      [0.00, 0.45, -0.7, 0.15], [0.30, 0.8, -1.0, 0.25], [0.55, 0.4, -0.25, 0.1], [1.00, 0.45, -0.7, 0.15],
    ];
    // левая — зеркально (вправо → влево), у «копать» и «рвать» — в противофазе к правой
    const KL: Key[] = kind === 'sickle' ? [
      [0.00, 0.4, -0.7, -0.1], [0.45, 0.45, -0.7, -0.1], [0.58, 0.72, -0.9, -0.1], [0.80, 0.35, -0.35, 0.0], [1.00, 0.4, -0.7, -0.1],
    ] : kind === 'hwood' ? [
      [0.00, 0.4, -0.6, -0.1], [0.35, 0.75, 0.75, 0.05], [0.50, 0.78, 0.8, 0.05], [0.68, 0.45, -0.15, -0.05], [1.00, 0.4, -0.6, -0.1],
    ] : kind === 'hstone' ? [
      [0.00, 0.45, -0.7, -0.1], [0.28, 0.5, -0.55, -0.15], [0.50, 0.8, -1.1, -0.05], [0.75, 0.5, -0.55, -0.15], [1.00, 0.45, -0.7, -0.1],
    ] : [
      [0.00, 0.45, -0.7, -0.15], [0.30, 0.45, -0.6, -0.15], [0.55, 0.8, -1.0, -0.25], [0.82, 0.4, -0.25, -0.1], [1.00, 0.45, -0.7, -0.15],
    ];
    this.ik(rArm, rFore, rHand, at(KR, SR), poleR, w);
    this.ik(lArm, lFore, lHand, at(KL, SL), poleL, w);
    if (kind === 'sickle') this.rotW(rHand, U, (-20 * wind + 40 * hit) * w);
  }

  /** Руки опущены свободно вдоль тела, локоть чуть согнут (Дрон 02.10: тело «Мужчина» в лобби
   *  и в стойке держало руки разведёнными). `fwd` — мировое «вперёд» тела. После аниматора.
   *  `palmL`/`palmR` (0..1, Олег 02.10) — развернуть ладонь к бедру (у T-позы она смотрит вперёд):
   *  скрутка вокруг оси руки. НЕ идемпотентна — только для разовой позы (не каждый кадр без клипа). */
  armsDown(w: number, fwd: pc.Vec3, palmL = 0, palmR = 0): void {
    if (w <= 0.001) return;
    const U = this.up;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize();
    for (const [arm, fore, hand, side] of [[this.rArm, this.rFore, this.rHand, -1], [this.lArm, this.lFore, this.lHand, 1]] as [pc.Entity | null, pc.Entity | null, pc.Entity | null, number][]) {
      if (!arm || !fore || !hand) continue;
      const out = Lf.clone().mulScalar(side);
      this.aimSegment(arm, fore, this.tilt(out, 10 * pc.math.DEG_TO_RAD).add(F.clone().mulScalar(0.04)), w);
      this.aimSegment(fore, hand, this.tilt(F, 18 * pc.math.DEG_TO_RAD).add(out.clone().mulScalar(0.05)), w);
      const palm = (side > 0 ? palmL : palmR) * w;
      if (palm > 0.001) {
        // треть скрутки — плечо, остальное — предплечье (как пронация у человека)
        this.rotW(arm, fore.getPosition().clone().sub(arm.getPosition()).normalize(), side * 90 * 0.35 * palm);
        this.rotW(fore, hand.getPosition().clone().sub(fore.getPosition()).normalize(), side * 90 * 0.65 * palm);
      }
    }
  }

  /**
   * Женственная походка поверх клипа (Олег 02.10, тело «Женщина»: «походку элегантнее»): ступни
   * ставятся ближе к одной линии, таз покачивается (опускается со стороны маховой ноги), корпус
   * при этом остаётся ровным, локти ближе к телу. Вызывать ПОСЛЕ аниматора и posture().
   */
  catwalk(w: number, fwd: pc.Vec3): void {
    const L = this.limbL, R = this.limbR;
    if (w <= 0.001 || !L || !R) return;
    const U = this.up;
    const F = fwd.clone().sub(U.clone().mulScalar(fwd.dot(U)));
    if (F.lengthSq() < 1e-8) return;
    F.normalize();
    const Lf = new pc.Vec3().cross(U, F).normalize();
    const spines = this.spineChain();
    const leg = L.thigh!.getPosition().distance(L.shin!.getPosition()) + L.shin!.getPosition().distance(L.foot!.getPosition());
    if (leg < 1e-4) return;
    const dy = L.foot!.getPosition().clone().sub(R.foot!.getPosition()).dot(U);
    const roll = Math.max(-5, Math.min(5, dy / leg * 40)) * w;
    this.rotW(this.hips, F, -roll);
    this.rotW(spines[0] ?? null, F, roll);
    this.rotW(L.thigh!, F, roll - 3.5 * w);
    this.rotW(R.thigh!, F, roll + 3.5 * w);
    for (const [arm, fore, side] of [[this.rArm, this.rFore, -1], [this.lArm, this.lFore, 1]] as [pc.Entity | null, pc.Entity | null, number][]) {
      if (!arm || !fore) continue;
      const v = fore.getPosition().clone().sub(arm.getPosition()).normalize();
      const out = Lf.clone().mulScalar(side);
      this.aimSegment(arm, fore, v.clone().sub(out.clone().mulScalar(v.dot(out) * 0.6)), w);
    }
  }

  /**
   * Замах и рубящий удар правой рукой (Олег 29.09: «замахи неестественные»). Мировой IK,
   * как у выстрела Стража Леса — не зависит от локальных осей костей. `phase` 0..1:
   *   0.00–0.36  замах: корпус скручивается вправо, рука с оружием уходит за правое плечо
   *              (локоть высоко и наружу), левая рука выходит вперёд для баланса;
   *   0.36–0.44  короткая пауза-накопление в верхней точке;
   *   0.44–0.66  рубка по диагонали сверху-справа вниз-влево, корпус раскручивается влево
   *              и чуть наклоняется вперёд, левая рука отводится к бедру;
   *   0.66–1.00  проводка и плавный возврат в позу клипа.
   * Взгляд держится на цели (голова компенсирует скрутку). Оружие вшито в RightHand.
   * `style` (Дрон 08.10, удары с коня): 0 — обычная рубка, 1 — с седла сверху вниз по правую сторону,
   * 2 — через шею коня по левую сторону.
   */
  swingSword(phase: number, style = 0): void {
    const { rArm, rFore, rHand } = this;
    if (!rArm || !rFore || !rHand) return;
    const p = Math.max(0, Math.min(1, phase));
    const U = this.up;
    const w = sm(p / 0.14) * (1 - sm((p - 0.7) / 0.3));
    if (w <= 0.001) return;
    // Каркас тела: «влево» по линии плеч, «вперёд» груди.
    const SL0 = this.lArm ? this.lArm.getPosition().clone() : null;
    const across = SL0 ? SL0.clone().sub(rArm.getPosition()) : new pc.Vec3(1, 0, 0);
    across.sub(U.clone().mulScalar(across.dot(U)));
    if (across.lengthSq() < 1e-8) return;
    across.normalize();
    const F = new pc.Vec3().cross(across, U).normalize();
    const Rt = across.clone().mulScalar(-1);

    // Скрутка корпуса: замах — вправо (−), удар — влево (+), + наклон вперёд на ударе.
    const wind = sm(p / 0.36);
    const hit = sm((p - 0.44) / 0.22);
    const twist = (style === 1 ? -30 * wind + 8 * hit : style === 2 ? 32 * wind + 10 * hit : -28 * wind + 58 * hit) * w;   // обычный итог: −28° → +30°
    const lean = (4 * wind + (style ? 16 : 10) * hit) * w;
    const side = (style === 1 ? -14 : style === 2 ? 14 : 0) * hit * w;   // с седла — свешивается в сторону удара
    const spines = this.spineChain();
    const k = spines.length ? 1 / spines.length : 0;
    for (const b of spines) {
      this.rotW(b, U, twist * k);
      this.rotW(b, across, lean * k);
      if (side) this.rotW(b, F, side * k);
    }
    // Голова держит цель: частично гасит скрутку корпуса.
    this.rotW(this.neck ?? this.head, U, -twist * 0.6);

    const SR = rArm.getPosition().clone();
    const L = rFore.getPosition().distance(SR) + rHand.getPosition().distance(rFore.getPosition());
    const pt = (f: number, u: number, r: number): pc.Vec3 =>
      SR.clone().add(F.clone().mulScalar(f * L)).add(U.clone().mulScalar(u * L)).add(Rt.clone().mulScalar(r * L));
    const dir = (f: number, u: number, r: number): pc.Vec3 =>
      F.clone().mulScalar(f).add(U.clone().mulScalar(u)).add(Rt.clone().mulScalar(r));
    // Ключевые позы кисти (относительно правого плеча) и направление локтя.
    const K: [number, pc.Vec3, pc.Vec3][] = style === 1 ? [
      [0.00, pt(0.35, -0.6, 0.2), dir(0.2, -1, 0.5)],
      [0.36, pt(-0.2, 0.8, 0.3), dir(-0.3, 0.2, 1)],         // меч высоко над правым плечом
      [0.44, pt(-0.28, 0.82, 0.3), dir(-0.35, 0.25, 1)],
      [0.53, pt(0.5, 0.6, 0.5), dir(0, -0.2, 1)],
      [0.62, pt(0.6, -0.3, 0.7), dir(-0.2, -0.6, 0.8)],      // рубка вниз справа от коня
      [0.72, pt(0.1, -0.8, 0.55), dir(-0.5, -0.5, 0.6)],     // проводка назад вдоль бока
      [1.00, pt(0.35, -0.6, 0.2), dir(0.2, -1, 0.5)],
    ] : style === 2 ? [
      [0.00, pt(0.35, -0.6, 0.2), dir(0.2, -1, 0.5)],
      [0.36, pt(0.15, 0.62, -0.7), dir(-0.2, 0.4, 1)],       // меч занесён над левым плечом
      [0.44, pt(0.1, 0.66, -0.72), dir(-0.25, 0.45, 1)],
      [0.53, pt(0.6, 0.45, -0.6), dir(0, -0.2, 1)],
      [0.62, pt(0.6, -0.25, -0.75), dir(0.2, -0.8, 0.6)],    // рубка вниз слева через шею коня
      [0.72, pt(0.3, -0.7, -0.6), dir(0.3, -0.8, 0.4)],
      [1.00, pt(0.35, -0.6, 0.2), dir(0.2, -1, 0.5)],
    ] : [
      [0.00, pt(0.35, -0.75, 0.15), dir(0.2, -1, 0.5)],     // из опущенной руки
      [0.36, pt(-0.22, 0.62, 0.22), dir(-0.3, 0.1, 1)],      // занос за правое плечо
      [0.44, pt(-0.28, 0.66, 0.2), dir(-0.35, 0.15, 1)],     // накопление
      [0.53, pt(0.45, 0.55, 0.05), dir(0.1, -0.2, 1)],       // выход вперёд-вверх
      [0.62, pt(0.9, -0.2, -0.45), dir(0.2, -0.8, 0.6)],     // удар перед собой
      [0.72, pt(0.5, -0.62, -0.8), dir(0.4, -0.8, 0.3)],     // проводка к левому бедру
      [1.00, pt(0.4, -0.72, -0.3), dir(0.2, -1, 0.4)],
    ];
    let i = 0;
    while (i < K.length - 2 && p > K[i + 1]![0]) i++;
    const [t0, h0, e0] = K[i]!, [t1, h1, e1] = K[i + 1]!;
    const u = Math.max(0, Math.min(1, (p - t0) / Math.max(1e-4, t1 - t0)));
    // Рубка (0.44–0.72) — почти равномерно быстро, замах/возврат — плавно.
    const e = p >= 0.44 && p < 0.72 ? u : sm(u);
    const hand = new pc.Vec3().lerp(h0, h1, e);
    const pole = new pc.Vec3().lerp(e0, e1, e);
    this.ik(rArm, rFore, rHand, hand, pole, w);
    // Кисть: на замахе заломлена назад (клинок за спину), на ударе — хлёсткий довод.
    this.rotW(rHand, across, (-35 * wind + 60 * hit) * w);

    // Левая рука — баланс: на замахе вперёд, на ударе отводится назад к бедру.
    const { lArm, lFore, lHand } = this;
    if (lArm && lFore && lHand) {
      const SL = lArm.getPosition().clone();
      const LL = lFore.getPosition().distance(SL) + lHand.getPosition().distance(lFore.getPosition());
      const a = SL.clone().add(F.clone().mulScalar(0.6 * LL)).sub(U.clone().mulScalar(0.35 * LL)).add(Rt.clone().mulScalar(0.12 * LL));
      const b = SL.clone().sub(F.clone().mulScalar(0.2 * LL)).sub(U.clone().mulScalar(0.85 * LL)).add(across.clone().mulScalar(0.12 * LL));
      const lt = new pc.Vec3().lerp(a, b, hit);
      if (!style) this.ik(lArm, lFore, lHand, lt, U.clone().mulScalar(-1).add(across.clone().mulScalar(0.8)), w * 0.75 * wind);   // верхом левая держит поводья
    }
  }

  /**
   * Двуручный меч (Дрон 08.10, облик «Король»): обе кисти на рукояти — правая под гардой, левая ниже.
   * `phase` < 0 — стойка наготове (меч перед собой остриём вверх-вперёд, поверх клипа ходьбы);
   * `phase` 0..1 — удар: замах → пауза → рубка → проводка и возврат в стойку. `wpn` — модель меча в RightHand,
   * клинок вдоль её +Y. `kind` (Дрон 08.10: «удары в разные стороны, большой размах»): 0 — рубка из-за головы
   * сверху вниз, 1 — широкий горизонтальный мах справа налево, 2 — обратный мах слева-снизу вправо-вверх.
   */
  /** Размах двуручного удара: 1 — обычный, больше — шире скрутка корпуса и дуга клинка (Дрон 10.10, «Король»). */
  swingWide = 1;

  /**
   * Меч за спиной (Дрон 10.10, «Король» на бегу и верхом): наискось через спину, рукоять над правым плечом,
   * остриё к левому бедру, клинок плашмя к спине. `backDepth` — глубина спины в долях торса. `k` 0..1 — из кисти за спину. Меч остаётся в кости кисти,
   * ему просто ставится мировая посадка — звать в конце кадра, после всех поз рук.
   */
  sheathSword(k: number, wpn: pc.Entity, tip?: pc.Vec3 | null, backDepth = 0.3): void {
    this.spineChain();
    const { rArm, lArm, rHand, hips } = this;
    if (!rArm || !lArm || !rHand || !hips || k <= 0) return;
    const U = this.up;
    const SR = rArm.getPosition().clone(), SL = lArm.getPosition().clone();
    const across = SL.clone().sub(SR);
    across.sub(U.clone().mulScalar(across.dot(U)));
    if (across.lengthSq() < 1e-8) return;
    across.normalize();
    const F = new pc.Vec3().cross(across, U).normalize();
    const top = SR.clone().add(SL).mulScalar(0.5);
    const T = Math.max(0.1, top.clone().sub(hips.getPosition()).dot(U));
    const wt = wpn.getWorldTransform();
    const p0 = wpn.getPosition().clone(), r0 = wpn.getRotation().clone();
    const palm = rHand.getWorldTransform().transformPoint(palmOffset(rHand), new pc.Vec3());
    const off = palm.clone().sub(p0);                 // от начала меча до хвата, в мире
    const want = U.clone().mulScalar(-1).add(across.clone().mulScalar(0.55)).normalize();
    // клинок вдоль `want`
    let q = r0.clone();
    const cur = wt.getY(new pc.Vec3());
    if (cur.lengthSq() > 1e-10) {
      cur.normalize();
      const axis = new pc.Vec3().cross(cur, want);
      const s = axis.length();
      if (s > 1e-5) q = new pc.Quat().mul2(new pc.Quat().setFromAxisAngle(axis.mulScalar(1 / s), Math.atan2(s, cur.dot(want)) * pc.math.RAD_TO_DEG), r0);
    }
    // плашмя к спине: тонкая ось клинка — вдоль «вперёд»
    let thin = (wpn as unknown as { _thinAxis?: number })._thinAxis;
    if (thin === undefined) {
      const inv = wt.clone().invert(); let ex = 0, ez = 0;
      for (const r of wpn.findComponents('render') as pc.RenderComponent[]) for (const mi of r.meshInstances || []) {
        const b = new pc.BoundingBox(); b.setFromTransformedAabb(mi.mesh.aabb, new pc.Mat4().mul2(inv, mi.node.getWorldTransform()));
        ex = Math.max(ex, b.halfExtents.x + Math.abs(b.center.x)); ez = Math.max(ez, b.halfExtents.z + Math.abs(b.center.z));
      }
      thin = ex < ez ? 0 : 2; (wpn as unknown as { _thinAxis?: number })._thinAxis = thin;
    }
    const n = q.transformVector(thin === 0 ? pc.Vec3.RIGHT : pc.Vec3.BACK, new pc.Vec3());
    n.sub(want.clone().mulScalar(n.dot(want)));
    const f = F.clone().sub(want.clone().mulScalar(F.dot(want)));
    if (n.lengthSq() > 1e-8 && f.lengthSq() > 1e-8) {
      n.normalize(); f.normalize();
      let ang = Math.acos(Math.max(-1, Math.min(1, n.dot(f)))) * pc.math.RAD_TO_DEG * (new pc.Vec3().cross(n, f).dot(want) < 0 ? -1 : 1);
      if (ang > 90) ang -= 180; else if (ang < -90) ang += 180;     // плашмя — любой стороной, берём ближний доворот
      q = new pc.Quat().mul2(new pc.Quat().setFromAxisAngle(want, ang), q);
    }
    // хват — над правым плечом за спиной; длинный меч поднимается выше, чтобы остриё не чертило по земле
    const tl = tip ? wt.transformPoint(tip, new pc.Vec3()).distance(palm) : 0;
    const a = Math.max(0.55 * T, tl - 2.1 * T);
    const depth = backDepth * T + 0.05;
    const grip = top.clone().sub(U.clone().mulScalar(0.3 * T)).sub(F.clone().mulScalar(depth)).sub(want.clone().mulScalar(a));
    const dq = new pc.Quat().mul2(q, r0.clone().invert());
    const p1 = grip.sub(dq.transformVector(off, new pc.Vec3()));
    const e = sm(k);
    // по дороге меч обходит плечо снаружи, а не идёт сквозь корпус
    const arc = Math.sin(e * Math.PI) * 0.45 * T;
    const pos = new pc.Vec3().lerp(p0, p1, e).add(U.clone().mulScalar(arc)).sub(across.clone().mulScalar(arc * 0.6));
    wpn.setPosition(pos);
    wpn.setRotation(new pc.Quat().slerp(r0, q, e));
  }

  twoHandSword(phase: number, wpn: pc.Entity, kind = 0, rest = 0, feet?: pc.Vec3, tip?: pc.Vec3 | null): void {
    const { rArm, rFore, rHand, lArm, lFore, lHand } = this;
    if (!rArm || !rFore || !rHand || !lArm || !lFore || !lHand) return;
    const U = this.up;
    const across = lArm.getPosition().clone().sub(rArm.getPosition());
    across.sub(U.clone().mulScalar(across.dot(U)));
    if (across.lengthSq() < 1e-8) return;
    across.normalize();
    const F = new pc.Vec3().cross(across, U).normalize();
    const Rt = across.clone().mulScalar(-1);
    const sw = phase >= 0;
    const p = sw ? Math.min(1, phase) : 0;
    const wind = sw ? sm(p / 0.36) : 0;
    const hit = sw ? sm((p - 0.44) / 0.2) : 0;
    const env = sw ? sm(p / 0.14) * (1 - sm((p - 0.72) / 0.28)) : 0;
    // Корпус: на замахе скручивается вправо и чуть отклоняется, на ударе — вкладывается вперёд.
    const wide = sw ? Math.max(1, this.swingWide) : 1;
    const twist = (kind === 1 ? -50 * wind + 105 * hit : kind === 2 ? 42 * wind - 92 * hit : -12 * wind + 24 * hit) * env * wide;
    const rk = feet && tip ? sm(rest) : 0;
    const lean = (kind === 1 ? 6 * wind + 8 * hit : kind === 2 ? 14 * wind - 20 * hit : -16 * wind + 46 * hit) * env + 5 * rk * (1 - env);
    const spines = this.spineChain();
    const k = spines.length ? 1 / spines.length : 0;
    // Мах идёт от бёдер: часть скрутки берёт таз (ноги доворачиваются следом), остальное — позвоночник.
    if (kind) this.rotW(this.hips, U, twist * 0.22);
    for (const b of spines) {
      this.rotW(b, U, twist * (kind ? 0.78 : 1) * k);
      this.rotW(b, across, lean * k);
    }
    this.rotW(this.neck ?? this.head, U, -twist * 0.6);
    this.rotW(this.neck ?? this.head, across, -lean * 0.5);

    const SR = rArm.getPosition().clone();
    const L = rFore.getPosition().distance(SR) + rHand.getPosition().distance(rFore.getPosition());
    const pt = (f: number, u: number, r: number): pc.Vec3 =>
      SR.clone().add(F.clone().mulScalar(f * L)).add(U.clone().mulScalar(u * L)).add(Rt.clone().mulScalar(r * L));
    const dir = (f: number, u: number, r: number): pc.Vec3 =>
      F.clone().mulScalar(f).add(U.clone().mulScalar(u)).add(Rt.clone().mulScalar(r));
    // Ключи: правая кисть (от правого плеча, в длинах руки), локоть, направление клинка.
    const G: [pc.Vec3, pc.Vec3, pc.Vec3] = [pt(0.5, -0.62, -0.26), dir(0.1, -1, 0.6), dir(0.5, 0.85, -0.08)];
    if (rk > 0) {
      // Отдых (Дрон 09.10): меч тяжёлый — стоит перед лордом остриём в земле, кисти сверху на рукояти.
      const tl = wpn.getWorldTransform().transformPoint(tip!, new pc.Vec3())
        .distance(rHand.getWorldTransform().transformPoint(palmOffset(rHand), new pc.Vec3()));
      const hs = SR.clone().sub(feet!).dot(U);
      const h = Math.max(hs - 0.75 * L, Math.min(hs - 0.12 * L, tl * 0.985));
      // длинный меч наклонён остриём от себя (до 22°), остаток длины уходит в землю
      const tilt = Math.min(0.38, Math.acos(Math.min(1, h / Math.max(1e-3, tl))));
      const mid = SR.clone().add(lArm.getPosition()).mulScalar(0.5).sub(feet!);
      mid.sub(U.clone().mulScalar(mid.dot(U)));
      const palm = feet!.clone().add(mid).add(F.clone().mulScalar(0.42 * L)).add(U.clone().mulScalar(h));
      G[0] = new pc.Vec3().lerp(G[0], palm, rk);
      G[1] = new pc.Vec3().lerp(G[1], dir(0, -0.5, 1), rk);
      G[2] = new pc.Vec3().lerp(G[2], dir(Math.sin(tilt), -Math.cos(tilt), 0), rk);
    }
    const K: [number, pc.Vec3, pc.Vec3, pc.Vec3][] = kind === 1 ? [
      [0.00, G[0], G[1], G[2]],                                                         // стойка
      [0.36, pt(0.12, 0.12, 0.2), dir(-0.6, -0.3, 1), dir(-0.75, 0.3, 0.6)],            // меч отведён вправо-назад на уровне плеч
      [0.44, pt(0.06, 0.14, 0.24), dir(-0.7, -0.3, 1), dir(-0.9, 0.25, 0.45)],          // накопление
      [0.53, pt(0.68, 0.05, 0.05), dir(0, -0.6, 1), dir(0.45, 0.1, 0.9)],               // клинок выходит справа
      [0.62, pt(0.82, -0.05, -0.38), dir(0.1, -1, 0.4), dir(0.95, 0, -0.35)],           // проносится перед собой
      [0.72, pt(0.4, -0.08, -0.8), dir(0.3, -1, 0), dir(-0.05, 0.08, -1)],              // проводка — клинок ушёл влево
      [1.00, G[0], G[1], G[2]],
    ] : kind === 2 ? [
      [0.00, G[0], G[1], G[2]],
      [0.36, pt(0.3, -0.45, -0.78), dir(0.2, -1, 0.2), dir(-0.55, -0.3, -0.8)],         // меч у левого бедра, остриём назад-вниз
      [0.44, pt(0.26, -0.48, -0.8), dir(0.2, -1, 0.2), dir(-0.65, -0.35, -0.7)],        // накопление
      [0.53, pt(0.7, -0.28, -0.5), dir(0.1, -1, 0.3), dir(0.6, -0.25, -0.75)],          // клинок выходит слева-снизу
      [0.62, pt(0.82, 0.12, -0.12), dir(0, -0.7, 0.8), dir(0.9, 0.25, 0.35)],           // вспарывает перед собой вверх
      [0.72, pt(0.38, 0.52, 0.16), dir(-0.2, -0.2, 1), dir(0.05, 0.75, 0.65)],          // проводка — клинок над правым плечом
      [1.00, G[0], G[1], G[2]],
    ] : [
      [0.00, G[0], G[1], G[2]],
      [0.36, pt(0.08, 0.74, -0.28), dir(-0.2, 0.3, 1), dir(-0.85, 0.45, 0.05)],         // меч занесён за голову обеими руками
      [0.44, pt(0.04, 0.78, -0.28), dir(-0.25, 0.35, 1), dir(-0.95, 0.25, 0.05)],       // накопление
      [0.53, pt(0.45, 0.66, -0.28), dir(0, -0.2, 1), dir(0.3, 1, 0)],                   // клинок проходит над головой
      [0.62, pt(0.86, -0.1, -0.3), dir(0.1, -0.8, 0.6), dir(1, -0.2, -0.04)],           // удар перед собой
      [0.72, pt(0.6, -0.66, -0.3), dir(0.1, -1, 0.5), dir(0.72, -0.7, -0.05)],          // проводка — клинок к земле
      [1.00, G[0], G[1], G[2]],
    ];
    if (wide > 1 && kind) {
      // Шире размах: замах уходит дальше за спину, проводка — дальше за противоположное плечо (поворот ключей вокруг «вверх»).
      const deg = (wide - 1) * 100 * (kind === 1 ? -1 : 1);
      for (const [j, sg] of [[1, 1], [2, 1], [5, -1]] as const) {
        const rq = new pc.Quat().setFromAxisAngle(U, deg * sg), key = K[j]!;
        key[1] = SR.clone().add(rq.transformVector(key[1].clone().sub(SR), new pc.Vec3()));
        key[3] = rq.transformVector(key[3], new pc.Vec3());
      }
    }
    let i = 0;
    while (i < K.length - 2 && p > K[i + 1]![0]) i++;
    const [t0, h0, e0, b0] = K[i]!, [t1, h1, e1, b1] = K[i + 1]!;
    const u = Math.max(0, Math.min(1, (p - t0) / Math.max(1e-4, t1 - t0)));
    const e = p >= 0.44 && p < 0.72 ? u : sm(u);
    const hand = new pc.Vec3().lerp(h0, h1, e);
    const want = new pc.Vec3().lerp(b0, b1, e).normalize();
    // Кисть на точку, клинок по направлению, в стойке отдыха — плашмя к зрителю.
    const place = (tgt: pc.Vec3): void => {
      this.ik(rArm, rFore, rHand, tgt, new pc.Vec3().lerp(e0, e1, e), 1);
      // Правая кисть доворачивается так, чтобы клинок смотрел в нужную сторону.
      const cur = wpn.getWorldTransform().getY(new pc.Vec3());
      if (cur.lengthSq() > 1e-10) {
        cur.normalize();
        const axis = new pc.Vec3().cross(cur, want);
        const s = axis.length();
        if (s > 1e-5) rHand.setRotation(new pc.Quat().mul2(new pc.Quat().setFromAxisAngle(axis.mulScalar(1 / s), Math.atan2(s, cur.dot(want)) * pc.math.RAD_TO_DEG), rHand.getRotation()));
      }
      // Дрон 10.10: в стойке отдыха клинок разворачивается плашмя к зрителю (гарда поперёк тела). У разных обликов меч
      // сидит в кисти под разным углом, и без этого его было видно то с ребра, то наискось.
      if (rk > 0) {
        let thin = (wpn as unknown as { _thinAxis?: number })._thinAxis;
        if (thin === undefined) {
          const inv = wpn.getWorldTransform().clone().invert(); let ex = 0, ez = 0;
          for (const r of wpn.findComponents('render') as pc.RenderComponent[]) for (const mi of r.meshInstances || []) {
            const b = new pc.BoundingBox(); b.setFromTransformedAabb(mi.mesh.aabb, new pc.Mat4().mul2(inv, mi.node.getWorldTransform()));
            ex = Math.max(ex, b.halfExtents.x + Math.abs(b.center.x)); ez = Math.max(ez, b.halfExtents.z + Math.abs(b.center.z));
          }
          thin = ex < ez ? 0 : 2; (wpn as unknown as { _thinAxis?: number })._thinAxis = thin;
        }
        const wt = wpn.getWorldTransform();
        const n = (thin === 0 ? wt.getX(new pc.Vec3()) : wt.getZ(new pc.Vec3()));
        n.sub(want.clone().mulScalar(n.dot(want)));
        const f = F.clone().sub(want.clone().mulScalar(F.dot(want)));
        if (n.lengthSq() > 1e-8 && f.lengthSq() > 1e-8) {
          n.normalize(); f.normalize();
          const sgn = new pc.Vec3().cross(n, f).dot(want) < 0 ? -1 : 1;
          const ang = Math.acos(Math.max(-1, Math.min(1, n.dot(f)))) * pc.math.RAD_TO_DEG * sgn;
          // Плашмя меч встаёт двумя способами (через пол-оборота). Берём тот, где кисть продолжает предплечье, а не
          // выворачивается назад: у обликов с другим хватом ближний по углу вариант заламывал запястье.
          const fore = rHand.getPosition().clone().sub(rFore.getPosition()).normalize();
          const base = rHand.getRotation().clone(), po = palmOffset(rHand);
          let pick = ang, score = -Infinity;
          for (const a2 of [ang, ang + 180]) {     // выбор — по полной стойке, чтобы на входе в неё меч не перескакивал
            const hd = new pc.Quat().mul2(new pc.Quat().setFromAxisAngle(want, a2), base).transformVector(po, new pc.Vec3());
            if (hd.lengthSq() < 1e-10) break;
            const sc = hd.normalize().dot(fore);
            if (sc > score) { score = sc; pick = a2; }
          }
          if (pick > 180) pick -= 360;
          rHand.setRotation(new pc.Quat().mul2(new pc.Quat().setFromAxisAngle(want, pick * rk), base));
        }
      }
    };
    place(hand);
    // Дрон 10.10: у части обликов ладонь сидит сбоку от оси меча, и меч уезжал к бедру. В стойке отдыха центруем сам
    // меч (а не запястье) по середине корпуса: смещаем цель кисти на набежавший сдвиг и ставим заново.
    if (rk > 0) for (let it = 0; it < 2; it++) {
      const off = wpn.getPosition().clone().sub(hand); off.sub(want.clone().mulScalar(off.dot(want)));
      if (off.length() < 0.004) break;
      place(hand.clone().sub(off.mulScalar(rk)));
    }
    // Левая кисть — на рукояти ниже правой (к навершию); запястье заходит с левой стороны.
    const palmR = rHand.getWorldTransform().transformPoint(palmOffset(rHand), new pc.Vec3());
    const palmL = palmR.sub(want.clone().mulScalar(0.2 * L));
    const wrist = palmL.clone().add(across.clone().mulScalar(0.1 * L)).sub(U.clone().mulScalar(0.03 * L));
    this.ik(lArm, lFore, lHand, wrist, dir(0, -1, -0.7), 1);
    const lEnd = lHand.children.find((c) => /hand_end$/i.test(c.name ?? '')) as pc.Entity | undefined;
    if (lEnd) this.aimSegment(lHand, lEnd, palmL.clone().sub(lHand.getPosition()), 1);
  }

  /**
   * Дрон 17.10: «Посох кристалла». `fight` 0 — одна правая рука, посох перед собой стоит пяткой на земле
   * (`ground` 1 — упор в землю, 0 — на ходу чуть приподнят); 1 — в бою двумя руками наискось перед собой.
   * `phase` 0..1 — удар: посох вскинут над плечом → выпад кристаллом вперёд (≈0.53 — вылет заряда) → назад.
   * Посох вдоль +Y модели, `butt` — пятка в координатах посоха. Звать после поз корпуса; посох двигается
   * по своей оси (кисть скользит по древку) — перед кадром вернуть ему посадку в кисти.
   */
  staffArcane(phase: number, wpn: pc.Entity, fight: number, ground: number, feet: pc.Vec3, butt: pc.Vec3 | null, walk = 0, walkPh = 0): void {
    const { rArm, rFore, rHand, lArm, lFore, lHand } = this;
    if (!rArm || !rFore || !rHand || !lArm || !lFore || !lHand) return;
    const U = this.up;
    const across = lArm.getPosition().clone().sub(rArm.getPosition());
    across.sub(U.clone().mulScalar(across.dot(U)));
    if (across.lengthSq() < 1e-8) return;
    across.normalize();
    const F = new pc.Vec3().cross(across, U).normalize();
    const Rt = across.clone().mulScalar(-1);
    const SR = rArm.getPosition().clone();
    const L = rFore.getPosition().distance(SR) + rHand.getPosition().distance(rFore.getPosition());
    const pt = (f: number, u: number, r: number): pc.Vec3 =>
      SR.clone().add(F.clone().mulScalar(f * L)).add(U.clone().mulScalar(u * L)).add(Rt.clone().mulScalar(r * L));
    const dir = (f: number, u: number, r: number): pc.Vec3 =>
      F.clone().mulScalar(f).add(U.clone().mulScalar(u)).add(Rt.clone().mulScalar(r));
    const fk = sm(fight);
    const sw = phase >= 0;
    const p = sw ? Math.min(1, phase) : 0;
    // Стойка: без боя — кисть перед правым боком, посох отвесно; в бою — наискось перед грудью, кристалл вверх-влево.
    // Дрон 18.10: без боя рука ниже (кисть у бедра, а не у груди).
    const G: [pc.Vec3, pc.Vec3, pc.Vec3] = [
      new pc.Vec3().lerp(pt(0.36, -0.74, 0.08), pt(0.52, -0.42, -0.2), fk),
      new pc.Vec3().lerp(dir(0, -0.6, 1), dir(0.1, -1, 0.7), fk),
      new pc.Vec3().lerp(dir(0.1, 1, 0.04), dir(0.3, 0.85, -0.42), fk),
    ];
    const K: [number, pc.Vec3, pc.Vec3, pc.Vec3][] = [
      [0.00, G[0], G[1], G[2]],
      [0.36, pt(0.18, 0.5, 0.12), dir(-0.2, -0.3, 1), dir(-0.4, 1, 0.12)],         // посох вскинут над правым плечом, кристалл назад
      [0.46, pt(0.14, 0.58, 0.12), dir(-0.2, -0.25, 1), dir(-0.5, 0.95, 0.12)],    // накопление заряда
      [0.56, pt(0.92, 0.04, -0.2), dir(0.1, -1, 0.6), dir(1, 0.28, -0.08)],        // выпад: кристалл на цель
      [0.76, pt(0.86, -0.04, -0.22), dir(0.1, -1, 0.6), dir(1, 0.18, -0.08)],      // держит выпад
      [1.00, G[0], G[1], G[2]],
    ];
    let hand = G[0], pole = G[1], want = G[2].clone().normalize();
    // Дрон 18.10: на ходу без боя посох качается в такт шагу — кисть вперёд-назад с лёгким подскоком, кристалл кренится следом.
    const wk = walk * (1 - fk) * (sw ? 0 : 1);
    if (wk > 0.001) {
      const s = Math.sin(walkPh * Math.PI * 2), b = Math.abs(Math.cos(walkPh * Math.PI * 2));
      hand = hand.clone().add(F.clone().mulScalar(s * 0.16 * L * wk)).add(U.clone().mulScalar(b * 0.05 * L * wk));
      want = want.clone().add(F.clone().mulScalar(s * 0.3 * wk)).normalize();
    }
    if (sw) {
      let i = 0;
      while (i < K.length - 2 && p > K[i + 1]![0]) i++;
      const [t0, h0, e0, b0] = K[i]!, [t1, h1, e1, b1] = K[i + 1]!;
      const u = Math.max(0, Math.min(1, (p - t0) / Math.max(1e-4, t1 - t0)));
      const e = p >= 0.46 && p < 0.56 ? u : sm(u);
      hand = new pc.Vec3().lerp(h0, h1, e); pole = new pc.Vec3().lerp(e0, e1, e); want = new pc.Vec3().lerp(b0, b1, e).normalize();
      // корпус: на замахе откидывается назад, на выпаде вкладывается вперёд и доворачивается к цели
      const wind = sm(p / 0.36), hit = sm((p - 0.46) / 0.1), env = sm(p / 0.12) * (1 - sm((p - 0.76) / 0.24));
      const lean = (-12 * wind + 30 * hit) * env, twist = (-18 * wind + 30 * hit) * env;
      const spines = this.spineChain();
      const k = spines.length ? 1 / spines.length : 0;
      for (const b of spines) { this.rotW(b, U, twist * k); this.rotW(b, across, lean * k); }
      this.rotW(this.neck ?? this.head, U, -twist * 0.6);
      this.rotW(this.neck ?? this.head, across, -lean * 0.5);
    }
    this.ik(rArm, rFore, rHand, hand, pole, 1);
    const cur = wpn.getWorldTransform().getY(new pc.Vec3());
    if (cur.lengthSq() > 1e-10) {
      cur.normalize();
      const axis = new pc.Vec3().cross(cur, want);
      const s = axis.length();
      if (s > 1e-5) rHand.setRotation(new pc.Quat().mul2(new pc.Quat().setFromAxisAngle(axis.mulScalar(1 / s), Math.atan2(s, cur.dot(want)) * pc.math.RAD_TO_DEG), rHand.getRotation()));
    }
    // Без боя посох скользит в кулаке по древку, пока пятка не встанет на землю (на ходу — чуть над землёй).
    const rk = (1 - fk) * (sw ? 1 - sm(p / 0.2) * (1 - sm((p - 0.8) / 0.2)) : 1);
    if (butt && rk > 0.001) {
      const wt = wpn.getWorldTransform();
      const ax = wt.getY(new pc.Vec3());
      const len = ax.length();
      if (len > 1e-6) {
        ax.mulScalar(1 / len);
        const c = ax.dot(U);
        if (c > 0.3) {
          const hb = wt.transformPoint(butt, new pc.Vec3()).sub(feet).dot(U);
          const lift = (1 - ground) * 0.22 * L;
          const lim = Math.abs(butt.y) * len * 0.8;   // кулак не съезжает с древка
          const d = Math.max(-lim, Math.min(lim, (lift - hb) / c));
          wpn.setPosition(wpn.getPosition().add(ax.mulScalar(d * rk)));
        }
      }
    }
    // Левая кисть в бою — на древке ниже правой, запястье с левой стороны.
    if (fk > 0.001 || sw) {
      const lw = sw ? Math.max(fk, sm(p / 0.15) * (1 - sm((p - 0.85) / 0.15))) : fk;
      const palmR = rHand.getWorldTransform().transformPoint(palmOffset(rHand), new pc.Vec3());
      const palmL = palmR.sub(want.clone().mulScalar(0.34 * L));
      const wrist = palmL.clone().add(across.clone().mulScalar(0.1 * L)).sub(U.clone().mulScalar(0.03 * L));
      this.ik(lArm, lFore, lHand, wrist, dir(0, -1, -0.7), lw);
      const lEnd = lHand.children.find((c) => /hand_end$/i.test(c.name ?? '')) as pc.Entity | undefined;
      if (lEnd) this.aimSegment(lHand, lEnd, palmL.clone().sub(lHand.getPosition()), lw);
    }
  }
}

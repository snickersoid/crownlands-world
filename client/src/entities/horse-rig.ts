import * as pc from 'playcanvas';

/**
 * Дрон 05.10: лошадь заменена ИШАКОМ (Meshy share wJVU4T, SmartRig, 50 костей Bone_000..049, клипов нет) —
 * та же процедурная анимация, кости перепривязаны (голова тоже по +Z):
 *   позвоночник 000→001→004→003→002; шея 025→024→023, голова 022 (глаза 041/043, челюсть 045, уши 047→046 L, 049→048 R);
 *   хвост 009→005; перед L(+X): 032 лопатка → 031 → 030 локоть → 029 запястье → 028 путо → 027 → 026 копыто;
 *   перед R(−X): 039 → 038 → 037 → 036 → 035 → 034 → 033; зад L(+X): 015 таз → 014 коленный → 013 скакательный → 012 путо → 011 → 010;
 *   зад R(−X): 021 → 020 → 019 → 018 → 017 → 016. Плюс живые уши (подёргиваются, на бегу прижаты назад).
 * Ниже — исходное описание для лошади (номера костей старые).
 *
 * Процедурная анимация ригнутой лошади Meshy «Midnight Saddle Stallion» (share SxrgTo, UniRig,
 * 46 костей Bone_000..045, КЛИПОВ НЕТ). Классификация костей — по bind-позам (голова +Z):
 *   позвоночник 000→001→005→004→003→002; шея/голова 031→025; хвост 012→006;
 *   перед L(+X): 038 лопатка → 037 плечевой → 036 локоть → 035 запястье («колено») → 034 путо → 033 копыто;
 *   перед R(−X): 045 → 044 → 043 → 042 → 041 → 040;
 *   зад  L(+X): 024 тазобедренный → 023 коленный (stifle) → 022 скакательный → 021 путо → 020 → 019;
 *   зад  R(−X): 018 → 017 → 016 → 015 → 014 → 013.
 * Кости крутим АДДИТИВНО от bind-позы (каждый кадр сброс к bind + мировой доворот вокруг
 * поперечной оси лошади; +θ = низ сегмента уходит НАЗАД). Нет кости — пропускаем.
 *
 * Олег 28.09: «скачет без сгибания ног в коленках». Сгиб теперь в фазе ПЕРЕНОСА (нога идёт вперёд
 * по воздуху): перед — предплечье вперёд-вверх, запястье складывает пясть назад, копыто подгибается;
 * зад — коленный + скакательный складываются «зигзагом», копыто подгибается.
 *
 * Олег 28.09: прыжок верхом (как у конкурной лошади): толчок — задние ноги выпрямляются и уходят
 * назад, передние поджаты с согнутыми «коленями» (запястьями) и тянутся вперёд, корпус задирает
 * нос; над препятствием — все четыре ноги поджаты; приземление — передние вытягиваются вперёд-вниз,
 * нос опускается, задние поджаты под брюхо.
 */
/** Боевые позы питомца: дыбы, «козёл», заклинание мага, лечение лекаря. */
export type PetPose = 'rear' | 'buck' | 'cast' | 'heal';
type Leg = { top: pc.Entity; j1: pc.Entity; j2: pc.Entity; j3: pc.Entity; phase: number; gp: number; front: boolean };

/** Дрон 05.10: облики питомца — разные GLB с разными скелетами. Ноги: [перед L, зад R, перед R, зад L],
 *  каждая [top, j1, j2, j3] (см. описание выше); шея/хвост — от основания; уши могут отсутствовать. */
export interface HorseBones { legs: [string[], string[], string[], string[]]; neck: string[]; tail: string[]; ears: string[] }
export const DONKEY_BONES: HorseBones = {
  legs: [['Bone_032', 'Bone_030', 'Bone_029', 'Bone_028'], ['Bone_021', 'Bone_020', 'Bone_019', 'Bone_018'], ['Bone_039', 'Bone_037', 'Bone_036', 'Bone_035'], ['Bone_015', 'Bone_014', 'Bone_013', 'Bone_012']],
  neck: ['Bone_025', 'Bone_024', 'Bone_023'], tail: ['Bone_009', 'Bone_008', 'Bone_007'], ears: ['Bone_047', 'Bone_049'],
};
/** «Полночный жеребец» (Meshy SxrgTo, UniRig 46 костей) — прежняя лошадь. */
export const STALLION_BONES: HorseBones = {
  legs: [['Bone_038', 'Bone_036', 'Bone_035', 'Bone_034'], ['Bone_018', 'Bone_017', 'Bone_016', 'Bone_015'], ['Bone_045', 'Bone_043', 'Bone_042', 'Bone_041'], ['Bone_024', 'Bone_023', 'Bone_022', 'Bone_021']],
  neck: ['Bone_031', 'Bone_029', 'Bone_027'], tail: ['Bone_012', 'Bone_010', 'Bone_008'], ears: [],
};
/** «Королевский вороной» (Meshy evF54C, SmartRig 44 кости): перед L(+X) 039→038→037→036 (копыто 034), перед R 033→032→031→030 (028),
 *  зад L 021→020→019→018 (016), зад R 015→014→013→012 (010); шея 027→023, голова 022, уши 041 (L) / 043 (R), хвост 009→005. */
export const ROYAL_BONES: HorseBones = {
  legs: [['Bone_039', 'Bone_038', 'Bone_037', 'Bone_036'], ['Bone_015', 'Bone_014', 'Bone_013', 'Bone_012'], ['Bone_033', 'Bone_032', 'Bone_031', 'Bone_030'], ['Bone_021', 'Bone_020', 'Bone_019', 'Bone_018']],
  neck: ['Bone_027', 'Bone_026', 'Bone_025'], tail: ['Bone_009', 'Bone_008', 'Bone_007'], ears: ['Bone_041', 'Bone_043'],
};
/** «Конь короля» (Meshy 5cGm3Y, SmartRig 37 костей, набор короля): перед L(+X) 030→029→028→027→026 (копыто 025), перед R 036→…→032 (031),
 *  зад L 016→015→014→013 (012), зад R 021→020→019→018 (017); шея 010→009→024, голова 023, морда 022, хвост 008→004, ушей нет.
 *  В исходнике передние ноги висели на кости шеи 009 — в GLB перевешены на грудь 011, иначе шея таскала бы ноги. */
export const KING_BONES: HorseBones = {
  legs: [['Bone_029', 'Bone_028', 'Bone_027', 'Bone_026'], ['Bone_021', 'Bone_020', 'Bone_019', 'Bone_018'], ['Bone_035', 'Bone_034', 'Bone_033', 'Bone_032'], ['Bone_016', 'Bone_015', 'Bone_014', 'Bone_013']],
  neck: ['Bone_010', 'Bone_009', 'Bone_024'], tail: ['Bone_008', 'Bone_007', 'Bone_006'], ears: [],
};

export class HorseRig {
  readonly valid: boolean;
  private bind = new Map<pc.Entity, pc.Quat>();
  private legs: Leg[] = [];
  private neck: pc.Entity[] = [];
  private tail: pc.Entity[] = [];
  private ears: { e: pc.Entity; tw: number; next: number }[] = [];   // уши ишака: tw — затухающее подёргивание
  private t = 0;
  private gait = 0;       // 0 = стоит, 1 = рысь/галоп (сглажено)
  private jf = 0;         // вес позы прыжка 0..1 (сглажено)
  private jt = 0;         // последняя фаза прыжка 0..1
  private rootBind: pc.Quat;
  private tt = 0;         // фаза волны хвоста
  private gz = 0;         // вес позы «пасётся» (сглажено)
  private swat = 0;       // взмах хвостом «от мух» в покое
  private swatT = 3;
  // Дрон 29.09: бой — «дыбы» (передними копытами) и «козёл» (удар задними). Вес позы и фаза 0..1.
  private af = 0;
  private at = 0;
  private akind: PetPose = 'rear';
  private rootPosBind: pc.Vec3;
  private frontPivot = new pc.Vec3(0, 0, 0.8);   // точка опоры (локаль модели): передние копыта
  private hindPivot = new pc.Vec3(0, 0, -0.8);   // задние копыта — ось, вокруг которой встаёт на дыбы
  // Дрон 08.10 («конь двигается как деревянный»): галоп, качка корпуса, наклон и шея в повороте, жизнь в покое.
  private gl = 0;         // вес галопа 0..1 (сглажено)
  private yaw = 0;        // скорость поворота, °/с (сглажено; + против часовой, если смотреть сверху)
  private prevF: pc.Vec3 | null = null;
  private it = Math.random() * 10;   // часы покоя (оглядывается, переминается)
  private rest = 0;       // вес «отдыхающей» задней ноги
  private restLeg = -1;   // какая задняя нога отдыхает (индекс в legs), −1 — никакая
  private restT = 4;
  /** Дрон 13.10: сколько копыт встало на землю за последний кадр (для звука в такт ногам). */
  hoofHits = 0;
  private hoofF: number[] = [];   // фаза каждой ноги от момента постановки копыта (0..1)

  constructor(private root: pc.Entity, bones: HorseBones = DONKEY_BONES) {
    const f = (n: string): pc.Entity | null => (root.findByName(n) as pc.Entity | null) || null;
    const leg = (names: string[], phase: number, gp: number, front: boolean): void => {
      const [top, j1, j2, j3] = names.map(f);
      if (top && j1 && j2 && j3) this.legs.push({ top, j1, j2, j3, phase, gp, front });
    };
    // Рысь: диагональные пары в фазе (перед-L + зад-R, перед-R + зад-L).
    // Перед: top=лопатка, j1=локоть, j2=запястье, j3=путо. Зад: top=таз, j1=коленный, j2=скакательный, j3=путо.
    // Галоп (gp): задние почти вместе, следом передние — фазы плавно перетекают из рыси по весу галопа.
    leg(bones.legs[0], 0, 0.45, true);
    leg(bones.legs[1], 0, 0.1, false);
    leg(bones.legs[2], 0.5, 0.6, true);
    leg(bones.legs[3], 0.5, 1.0, false);
    for (const n of bones.neck) { const e = f(n); if (e) this.neck.push(e); }
    for (const n of bones.tail) { const e = f(n); if (e) this.tail.push(e); }
    for (const n of bones.ears) { const e = f(n); if (e) this.ears.push({ e, tw: 0, next: 1 + Math.random() * 4 }); }
    const all = [...this.legs.flatMap((l) => [l.top, l.j1, l.j2, l.j3]), ...this.neck, ...this.tail, ...this.ears.map((x) => x.e)];
    for (const e of all) this.bind.set(e, e.getLocalRotation().clone());
    this.valid = this.legs.length === 4;
    this.rootBind = root.getLocalRotation().clone();
    this.rootPosBind = root.getLocalPosition().clone();
    // Опорные точки дыбы/козла — средние позиции копыт в локали модели (по bind-позе).
    try {
      const inv = root.getWorldTransform().clone().invert();
      const avg = (fr: boolean): pc.Vec3 | null => {
        const ls = this.legs.filter((l) => l.front === fr);
        if (!ls.length) return null;
        const v = new pc.Vec3();
        for (const l of ls) v.add(inv.transformPoint(l.j3.getPosition()));
        return v.mulScalar(1 / ls.length);
      };
      const fp = avg(true), hp = avg(false);
      if (fp && Number.isFinite(fp.z)) this.frontPivot = fp;
      if (hp && Number.isFinite(hp.z)) this.hindPivot = hp;
    } catch { /* нет трансформов — остаются значения по умолчанию */ }
  }

  /** Боевая поза (Дрон 29.09): kind — 'rear' дыбы + удар передними, 'buck' — удар задними; t 0..1, <0 — нет атаки. */
  setAttack(kind: PetPose, t: number): void { if (t >= 0) { this.akind = kind; this.at = t; } this.atkReq = t >= 0; }
  private atkReq = false;

  /** Ключи боевой позы: [перед top,j1,j2,j3], [зад top,j1,j2,j3], тангаж (+ нос вверх). */
  private static attackKeys(kind: PetPose, t: number): { f: number[]; h: number[]; pitch: number } {
    // Дрон 12.10: питомец-маг ('cast') — приседает на задние, вскидывает голову и резко выбрасывает её вперёд (молния);
    // питомец-лекарь ('heal') — приподнимается, тянет голову к небу и держит её, пока идёт лечение.
    const K: [number, number[], number[], number][] = kind === 'cast' ? [
      [0.00, [0, 0, 0, 0], [0, 0, 0, 0], 0],
      [0.24, [-24, -18, 46, 16], [5, 14, -22, 8], 13],
      [0.40, [-10, 4, -6, 0], [-4, 0, 0, 0], -6],
      [0.68, [-4, 0, 0, 0], [0, 4, -6, 0], 2],
      [1.00, [0, 0, 0, 0], [0, 0, 0, 0], 0],
    ] : kind === 'heal' ? [
      [0.00, [0, 0, 0, 0], [0, 0, 0, 0], 0],
      [0.25, [-14, -22, 60, 22], [4, 10, -16, 6], 9],
      [0.70, [-12, -18, 50, 18], [4, 10, -16, 6], 8],
      [1.00, [0, 0, 0, 0], [0, 0, 0, 0], 0],
    ] : kind === 'rear' ? [
      [0.00, [0, 0, 0, 0], [0, 0, 0, 0], 0],
      [0.35, [-55, -45, 110, 40], [10, 30, -45, 15], 34],   // встаёт на дыбы, передние поджаты
      [0.55, [-75, -10, 25, 10], [12, 32, -48, 15], 38],    // удар — копыта выбрасываются вперёд-вниз
      [0.75, [-30, -35, 70, 25], [8, 20, -30, 10], 16],
      [1.00, [0, 0, 0, 0], [0, 0, 0, 0], 0],
    ] : [
      [0.00, [0, 0, 0, 0], [0, 0, 0, 0], 0],
      [0.30, [-8, 15, -20, 0], [-25, 45, -80, 40], -6],     // собирается, задние поджаты
      [0.50, [-12, 20, -25, 0], [60, -15, 25, -10], -18],   // удар — задние выбрасываются назад-вверх
      [0.70, [-6, 10, -12, 0], [25, 10, -20, 10], -8],
      [1.00, [0, 0, 0, 0], [0, 0, 0, 0], 0],
    ];
    let i = 0;
    while (i < K.length - 2 && t > K[i + 1]![0]) i++;
    const a = K[i]!, b = K[i + 1]!;
    let u = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])));
    u = u * u * (3 - 2 * u);
    const mix = (x: number[], y: number[]): number[] => x.map((v, k) => v + (y[k]! - v) * u);
    return { f: mix(a[1], b[1]), h: mix(a[2], b[2]), pitch: a[3] + (b[3] - a[3]) * u };
  }

  /** Ключи позы прыжка по фазе t: углы [перед: top,j1,j2,j3], [зад: top,j1,j2,j3], тангаж корпуса (+ нос вверх). */
  private static jumpKeys(t: number): { f: number[]; h: number[]; pitch: number } {
    // 0 — сбор/толчок, 0.3 — отрыв, 0.55 — над препятствием, 0.8 — приземление передними, 1 — опора.
    const K: [number, number[], number[], number][] = [
      [0.00, [-10, -20, 40, 15], [-10, 25, -40, 10], 6],
      [0.28, [-50, -45, 115, 45], [40, -5, 10, -15], 18],
      [0.55, [-40, -40, 110, 45], [-15, 40, -75, 45], 2],
      [0.80, [-35, -5, 5, 0], [-5, 35, -65, 40], -12],
      [1.00, [-10, -5, 10, 5], [5, 15, -25, 10], -4],
    ];
    let i = 0;
    while (i < K.length - 2 && t > K[i + 1]![0]) i++;
    const a = K[i]!, b = K[i + 1]!;
    let u = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])));
    u = u * u * (3 - 2 * u);
    const mix = (x: number[], y: number[]): number[] => x.map((v, k) => v + (y[k]! - v) * u);
    return { f: mix(a[1], b[1]), h: mix(a[2], b[2]), pitch: a[3] + (b[3] - a[3]) * u };
  }

  /** Доворот кости в МИРЕ вокруг оси axis на deg градусов (поверх текущей позы). */
  private turn(e: pc.Entity, axis: pc.Vec3, deg: number): void {
    if (!deg) return;
    const q = new pc.Quat().setFromAxisAngle(axis, deg);
    e.setRotation(new pc.Quat().mul2(q, e.getRotation()));
  }

  /** speed01: 0 стоит … 1 полный ход. Возвращает подпрыгивание корпуса (ед. модели) для седока. */
  update(dt: number, speed01: number, jumpT = -1, graze = 0): number {
    if (!this.valid) return 0;
    if (jumpT >= 0) this.jt = jumpT;
    this.jf += ((jumpT >= 0 ? 1 : 0) - this.jf) * Math.min(1, dt * (jumpT >= 0 ? 14 : 8));
    if (this.jf < 0.001) this.jf = 0;
    this.gait += (speed01 - this.gait) * Math.min(1, dt * 6);
    const g = this.gait;
    const gT = Math.max(0, Math.min(1, (g - 0.6) / 0.3));
    this.gl += (gT * gT * (3 - 2 * gT) - this.gl) * Math.min(1, dt * 4);
    const gl = this.gl;
    this.t += dt * (0.35 + 2.0 * g - 0.3 * gl);   // частота шага растёт со скоростью; мах галопа длиннее и реже
    // Скорость поворота — по развороту родителя (сам корень качается позами, его не берём).
    const par = this.root.parent as pc.Entity | null;
    const upW = (par ?? this.root).up.clone().normalize();
    if (par && dt > 1e-4) {
      const fw = par.getWorldTransform().getZ(new pc.Vec3()).normalize();
      if (this.prevF) {
        const d = new pc.Vec3().cross(this.prevF, fw).dot(upW);
        const rate = Math.max(-240, Math.min(240, Math.asin(Math.max(-1, Math.min(1, d))) * pc.math.RAD_TO_DEG / dt));
        this.yaw += (rate - this.yaw) * Math.min(1, dt * 5);
      }
      this.prevF = fw;
    }
    // Покой: изредка переносит вес — одна задняя нога отдыхает на зацепе.
    this.it += dt;
    this.restT -= dt;
    if (this.restT <= 0) {
      this.restT = 5 + Math.random() * 8;
      const hind = this.legs.map((l, i) => (l.front ? -1 : i)).filter((i) => i >= 0);
      this.restLeg = this.restLeg < 0 && hind.length ? hind[Math.floor(Math.random() * hind.length)]! : -1;
    }
    const idle = Math.max(0, 1 - g * 4) * (1 - this.jf) * (1 - this.af);
    this.rest += ((this.restLeg >= 0 ? idle : 0) - this.rest) * Math.min(1, dt * 2.5);
    for (const [e, q] of this.bind) e.setLocalRotation(q);
    const right = this.root.right.clone().normalize();   // +θ вокруг right = нога назад
    const TAU = Math.PI * 2;
    this.af += ((this.atkReq ? 1 : 0) - this.af) * Math.min(1, dt * 12);
    if (this.af < 0.001) this.af = 0;
    const ak = this.af > 0 ? HorseRig.attackKeys(this.akind, this.at) : null;
    this.hoofHits = 0;
    for (let li = 0; li < this.legs.length; li++) {
      const l = this.legs[li]!;
      const p = (this.t + l.phase + (l.gp - l.phase) * gl) * TAU;
      // Постановка копыта: перенос кончился (cos(p) из минуса в плюс, p = 3π/2) — нога вынесена вперёд и встала на землю.
      const hf = (p / TAU + 0.25) % 1;
      if (hf < 0.5 && this.hoofF[li]! > 0.5 && g > 0.05 && this.jf < 0.5 && this.af < 0.5) this.hoofHits++;
      this.hoofF[li] = hf;
      if (ak) {
        const a = l.front ? ak.f : ak.h;
        this.turn(l.top, right, a[0]! * this.af);
        this.turn(l.j1, right, a[1]! * this.af);
        this.turn(l.j2, right, a[2]! * this.af);
        this.turn(l.j3, right, a[3]! * this.af);
      }
      const wg = (1 - this.jf) * (1 - this.af);                              // в прыжке шаг гаснет, уступая позе прыжка
      if (this.jf > 0) {
        const k = HorseRig.jumpKeys(this.jt);
        const a = l.front ? k.f : k.h;
        this.turn(l.top, right, a[0]! * this.jf);
        this.turn(l.j1, right, a[1]! * this.jf);
        this.turn(l.j2, right, a[2]! * this.jf);
        this.turn(l.j3, right, a[3]! * this.jf);
      }
      if (wg < 0.001) continue;
      if (this.rest > 0.001 && this.legs[this.restLeg] === l) {
        this.turn(l.j1, right, 14 * this.rest);
        this.turn(l.j2, right, -30 * this.rest);
        this.turn(l.j3, right, 38 * this.rest);
      }
      // мах всей ногой (+ назад); в галопе размашистее, передние выбрасываются вперёд
      const swing = (Math.sin(p) * (26 + 12 * gl) - (l.front ? 6 : -3) * gl) * g * wg;
      // Перенос = нога идёт вперёд (d(sin)/dp < 0 ⇔ cos < 0). Сглаженный «колокол» сгиба.
      const c = Math.max(0, -Math.cos(p));
      const lift = c * c * (3 - 2 * c) * g * wg * (1 + 0.25 * gl);
      const load = Math.max(0, Math.cos(p)) * g * wg;           // опора — лёгкое проседание путового
      this.turn(l.top, right, swing);
      if (l.front) {
        this.turn(l.j1, right, -30 * lift);                // локоть: предплечье вперёд-вверх
        this.turn(l.j2, right, 85 * lift);                 // запястье: пясть складывается назад
        this.turn(l.j3, right, 40 * lift - 10 * load);     // путо: копыто подгибается
      } else {
        this.turn(l.j1, right, 30 * lift);                 // коленный (stifle): голень назад-вверх
        this.turn(l.j2, right, -60 * lift);                // скакательный: плюсна вперёд под брюхо
        this.turn(l.j3, right, 45 * lift - 10 * load);     // путо: копыто подгибается
      }
    }
    // Шея кивает в такт шагу, в покое — медленное «дыхание». Хвост покачивается.
    // Галоп: корпус качается (задние толкают — нос вверх, передние приняли — нос вниз), шея вытянута и гасит качку.
    const live = (1 - this.jf) * (1 - this.af);
    const rock = Math.cos((this.t - 0.05) * TAU) * 3.2 * gl * g * live;
    const nod = Math.sin(this.t * TAU * 2) * 5 * g * (1 - gl) + Math.sin(this.it * 0.9) * 2 * (1 - g) + (7 + rock * 1.3) * gl;
    for (const e of this.neck) this.turn(e, right, nod / this.neck.length);
    // Шея: в повороте смотрит в поворот, в покое — неторопливо оглядывается.
    const look = Math.max(-20, Math.min(20, this.yaw * 0.14))
      + (Math.sin(this.it * 0.31) * 9 + Math.sin(this.it * 0.83 + 1.7) * 5) * idle * (1 - this.gz);
    for (const e of this.neck) this.turn(e, upW, look / this.neck.length);
    // Олег 29.09: пасётся — голова к траве, жуёт.
    this.gz += (graze - this.gz) * Math.min(1, dt * 1.8);
    if (this.gz > 0.001) {
      const chew = Math.sin(this.t * 9) * 3 + Math.sin(this.t * 0.8) * 4;
      for (const e of this.neck) this.turn(e, right, (62 + chew) * this.gz / this.neck.length);
    }
    // Олег 29.09: живой хвост — на бегу задирается и развевается волной (фаза запаздывает к кончику),
    // в покое — медленно покачивается и изредка хлёстко отмахивается «от мух».
    const up = this.root.up.clone().normalize();
    this.tt += dt * (1.6 + 7 * g);
    this.swatT -= dt;
    if (this.swatT <= 0) { this.swatT = 2.5 + Math.random() * 5; if (g < 0.3) this.swat = 1; }
    this.swat = Math.max(0, this.swat - dt * 1.4);
    const swat = Math.sin((1 - this.swat) * Math.PI * 3) * 28 * this.swat;
    const LIFT = [26, 12, 8];
    this.tail.forEach((e, i) => {
      const k = 0.6 + i * 0.45;                                   // к кончику амплитуда растёт
      const side = Math.sin(this.tt - i * 0.9) * (5 + 12 * g) * k + swat * (i === 0 ? 0.6 : 0.3);
      const wave = Math.sin(this.tt * 1.35 - i * 1.2) * 11 * g * k;
      this.turn(e, right, (LIFT[i] ?? 6) * g + wave);                // +θ — хвост вверх-назад
      this.turn(e, up, side);
    });
    // Уши ишака: в покое изредка подёргиваются (каждое само по себе), на бегу и в бою прижаты назад.
    for (const er of this.ears) {
      er.next -= dt;
      if (er.next <= 0) { er.next = 1.5 + Math.random() * 5; er.tw = 1; }
      er.tw = Math.max(0, er.tw - dt * 2.2);
      const flick = Math.sin((1 - er.tw) * Math.PI * 4) * 16 * er.tw;
      this.turn(er.e, right, -(22 * g + 30 * this.af) + flick);   // −θ: кончик уха уходит назад
    }
    // Тангаж корпуса в прыжке (+ нос вверх; голова модели по +Z → вокруг локальной X со знаком −).
    const pitch = this.jf > 0 ? HorseRig.jumpKeys(this.jt).pitch * this.jf : 0;
    const apitch = ak ? ak.pitch * this.af : 0;
    const tp = pitch + apitch + rock;
    // Наклон в поворот на ходу (небольшой — седок сидит ровно) + лёгкая раскачка крупа на рыси.
    const roll = -Math.max(-4, Math.min(4, this.yaw * 0.04)) * g * live + Math.sin(this.t * TAU) * 1.2 * g * (1 - gl) * live;
    const qp = new pc.Quat().setFromEulerAngles(-tp, 0, roll);
    this.root.setLocalRotation(tp || roll ? new pc.Quat().mul2(this.rootBind, qp) : this.rootBind);
    // Корпус подпрыгивает вместе с седоком: рысь — два толчка на шаг, галоп — один длинный мах.
    const c2 = 0.5 - 0.5 * Math.cos(this.t * TAU * 2);
    const bob = (c2 * 0.05 * (1 - gl) + (0.5 + 0.5 * Math.cos((this.t - 0.8) * TAU)) * 0.085 * gl) * g * (1 - this.jf);
    const bobV = new pc.Vec3(0, bob * this.root.getLocalScale().y * (1 - this.af), 0);
    // Дыбы/козёл — поворот вокруг опорных копыт (а не центра модели), чтобы копыта не уходили в землю.
    if (apitch) {
      const piv = apitch > 0 ? this.hindPivot : this.frontPivot;
      const qa = new pc.Quat().mul2(this.rootBind, new pc.Quat().setFromEulerAngles(-apitch, 0, 0));
      const qb = this.rootBind;
      const pa = qa.transformVector(piv, new pc.Vec3()), pb = qb.transformVector(piv, new pc.Vec3());
      const sc = this.root.getLocalScale().x;
      this.root.setLocalPosition(this.rootPosBind.clone().add(pb.sub(pa).mulScalar(sc)).add(bobV));
    } else this.root.setLocalPosition(this.rootPosBind.clone().add(bobV));
    if (ak) {
      const nk = this.akind === 'rear' ? -apitch * 0.6 : this.akind === 'cast' ? -apitch * 1.7 : this.akind === 'heal' ? -apitch * 3.2 + Math.sin(this.it * 5) * 3 * this.af : 18 * this.af;
      for (const e of this.neck) this.turn(e, right, nk / this.neck.length);
    }
    // Шея в прыжке: на толчке голова вперёд-вниз (баскюль), на приземлении — вверх.
    if (this.jf > 0) for (const e of this.neck) this.turn(e, right, pitch * 0.5 / this.neck.length);
    return bob;
  }
}

import * as pc from 'playcanvas';

/**
 * Процедурная СКЕЛЕТНАЯ анимация Meshy-дракона (boss-dragon / dragon_ember.glb).
 *
 * Meshy отдаёт ригнутый меш (98 костей generic `Bone_XXX`), но БЕЗ клипов
 * анимации — раньше «взмахи» имитировались наклоном всего корпуса. Здесь мы
 * двигаем НАСТОЯЩИЕ кости рига (крылья/шеи/руки/лапы/хвосты) аддитивно поверх
 * bind-позы: это уже «шевелит костями», а не корпусом.
 *
 * Классификация костей выведена из мировых bind-позиций (inverseBindMatrices)
 * тришеего крылатого дракона и захардкожена по именам — имена в GLB стабильны.
 * Если кости не найдены (другая модель) — риг инертен, вызывающий код продолжает
 * старую корпусную анимацию (fallback, без регрессии).
 */

// Крылья: цепочки от плеча к кончику (кончик машет сильнее корня).
const WING_L = ['Bone_075', 'Bone_089', 'Bone_088', 'Bone_092', 'Bone_091', 'Bone_090'];
const WING_R = ['Bone_084', 'Bone_094', 'Bone_093', 'Bone_097', 'Bone_096', 'Bone_095'];
// «Руки» — плечо/предплечье крыльев (сегмент от лопатки к кисти-крылу).
const ARM_L = ['Bone_044', 'Bone_043', 'Bone_042'];
const ARM_R = ['Bone_050', 'Bone_049', 'Bone_048'];
// Три шеи (корни трёх голов) + следующее звено для мягкого изгиба.
const NECKS = [
  ['Bone_033', 'Bone_032', 'Bone_031'],
  ['Bone_036', 'Bone_035', 'Bone_034'],
  ['Bone_038', 'Bone_037'],
];
// Передние лапы (стопы касаются земли) — качаются в такт и ОТТАЛКИВАЮТСЯ в прыжке.
const LEGS = [
  { chain: ['Bone_017', 'Bone_016', 'Bone_015', 'Bone_014', 'Bone_013', 'Bone_012'], sign: 1 },  // перед-лево
  { chain: ['Bone_023', 'Bone_022', 'Bone_021', 'Bone_020', 'Bone_019', 'Bone_018'], sign: -1 }, // перед-право
];
// Хвосты — две задние цепочки, тянутся назад/вверх (в полёте болтаются).
const TAILS = [
  ['Bone_011', 'Bone_010', 'Bone_009', 'Bone_008', 'Bone_007', 'Bone_006', 'Bone_005'],
  ['Bone_030', 'Bone_029', 'Bone_028', 'Bone_027', 'Bone_026', 'Bone_025', 'Bone_024'],
];

// СТЕЙДЖ (Олег 29.09): новый дракон Спящего Василиска — Meshy BsGuWD (dragon_basilisk.glb),
// 72 кости, ОДНА голова, 4 лапы, 2 крыла (риг симметричен), 1 хвост. Та же механика, свои кости.
// Классификация — по мировым bind-позициям (голова +Z, левое крыло −X). Оси костей у этого
// рига произвольные, поэтому повороты задаются в осях СКЕЛЕТА (см. worldAxes).
/** Настройка рига под конкретную модель Meshy (кости стабильны по именам). */
interface RigCfg {
  wingL: string[]; wingR: string[]; wingDepth: number[]; wingGain: number;
  necks: string[][]; legs: { chain: string[]; sign: number; fly?: number[] }[];
  tails: string[][]; tailStraight: number; spread: WingSpread[];
  /** CUB-LIVE: отдельные кости головы — нижняя челюсть, верх морды, уши (есть только у детёныша). */
  head?: { jaw: string[]; muzzle: string[]; earL: string; earR: string };
}
const BASILISK: RigCfg = {
  wingL: ['Bone_027', 'Bone_026', 'Bone_049', 'Bone_048', 'Bone_056', 'Bone_055', 'Bone_054', 'Bone_059', 'Bone_058', 'Bone_057', 'Bone_062', 'Bone_061', 'Bone_060', 'Bone_047', 'Bone_046'],
  wingR: ['Bone_029', 'Bone_028', 'Bone_053', 'Bone_052', 'Bone_065', 'Bone_064', 'Bone_063', 'Bone_068', 'Bone_067', 'Bone_066', 'Bone_071', 'Bone_070', 'Bone_069', 'Bone_051', 'Bone_050'],
  // Глубина по цепочке (7 звеньев до кончика пальца), приведена к шкале 0..3 старого рига.
  wingDepth: [0, 0.5, 1, 1.5, 2, 2.5, 3, 2, 2.5, 3, 2, 2.5, 3, 1, 1.5],
  wingGain: 0.57, // звеньев вдвое больше — гасим приращение, чтобы суммарный взмах был как у старого
  // Шея 033→032→031 (голова). Bone_025/024 не трогаем — на них висят передние лапы.
  necks: [['Bone_033', 'Bone_032', 'Bone_031']],
  // 4 лапы, рысь по диагонали: перед-П + зад-Л в одной фазе.
  legs: [
    { chain: ['Bone_038', 'Bone_037', 'Bone_036', 'Bone_035'], sign: 1 },               // перед-право
    { chain: ['Bone_044', 'Bone_043', 'Bone_042', 'Bone_041'], sign: -1 },              // перед-лево
    { chain: ['Bone_017', 'Bone_016', 'Bone_015', 'Bone_014', 'Bone_013'], sign: -1 },  // зад-право
    { chain: ['Bone_023', 'Bone_022', 'Bone_021', 'Bone_020', 'Bone_019'], sign: 1 },   // зад-лево
  ],
  tails: [['Bone_009', 'Bone_008', 'Bone_007', 'Bone_006', 'Bone_005', 'Bone_004']],
  // В bind хвост загнут вбок; столько град/звено вокруг Y выпрямляют его назад (полёт).
  tailStraight: 25,
  // Олег 29.09: в bind-позе крыло стоит ВЕРТИКАЛЬНО (перепонка в плоскости X-Y) — в полёте
  // плечо разворачивает его горизонтально, взмах идёт вокруг оси тела.
  // Олег 29.09 (2): кисть в bind вверху, пальцы вниз — x −85 уводил кисть назад, а перепонку вперёд.
  // x +85 кладёт кисть вперёд (передний край), пальцы/перепонка уходят НАЗАД к хвосту; y −60 — наружу.
  spread: [{ i: 0, rot: [['y', -60], ['x', 85]] }] as WingSpread[],
};

// СТЕЙДЖ (Олег 29.09): дракончик-питомец Ратуши 4 — Meshy 2s8GvK «Crowned Crystal Wyrmling»
// (dragonet_crystal.glb), 71 кость, сидячая поза, крылья сложены на спине (кисть вверху, пальцы вниз).
const WYRMLING: RigCfg = {
  wingL: ['Bone_040', 'Bone_039', 'Bone_038', 'Bone_037', 'Bone_055', 'Bone_054', 'Bone_053', 'Bone_058', 'Bone_057', 'Bone_056', 'Bone_061', 'Bone_060', 'Bone_059'],
  wingR: ['Bone_044', 'Bone_043', 'Bone_042', 'Bone_041', 'Bone_064', 'Bone_063', 'Bone_062', 'Bone_067', 'Bone_066', 'Bone_065', 'Bone_070', 'Bone_069', 'Bone_068'],
  wingDepth: [0, 0.5, 1, 1.5, 2, 2.5, 3, 2, 2.5, 3, 2, 2.5, 3],
  wingGain: 0.57,
  necks: [['Bone_036', 'Bone_035', 'Bone_034', 'Bone_033']],
  legs: [
    { chain: ['Bone_027', 'Bone_026', 'Bone_025', 'Bone_024'], sign: 1 },    // перед-право
    { chain: ['Bone_032', 'Bone_031', 'Bone_030', 'Bone_029'], sign: -1 },   // перед-лево
    { chain: ['Bone_006', 'Bone_005', 'Bone_004', 'Bone_003'], sign: -1, fly: [10, 15, 25, 15] },   // зад-право
    { chain: ['Bone_011', 'Bone_010', 'Bone_009', 'Bone_008'], sign: 1, fly: [10, 15, 25, 15] },    // зад-лево
  ],
  tails: [['Bone_022', 'Bone_021', 'Bone_020', 'Bone_019', 'Bone_018', 'Bone_017', 'Bone_016']],
  tailStraight: -26,
  // Полёт: кисть разгибается (пальцы наружу), плечо кладёт крыло горизонтально: кисть впереди,
  // перепонка назад к хвосту (Олег 29.09 (2); было y30/x−55 — перепонка смотрела вперёд).
  spread: [{ i: 0, rot: [['y', -60], ['x', 120]] }, { i: 3, rot: [['z', -110]] }] as WingSpread[],
  // CUB-LIVE (Олег 06.12.2026): у детёныша Василиска (basil_baby.glb — тот же риг Meshy 2s8GvK) есть отдельные
  // кости нижней челюсти (x + — пасть открыта), верхней морды (x − — морда вверх, «рёв») и ушей-шипов по бокам головы.
  head: { jaw: ['Bone_048', 'Bone_047'], muzzle: ['Bone_046', 'Bone_045'], earL: 'Bone_050', earR: 'Bone_052' },
};

/** Раскрытие крыла в полёте (для ЛЕВОГО крыла, оси скелета; правое — зеркально: y/z со сменой знака). */
interface WingSpread { i: number; rot: ['x' | 'y' | 'z', number][] }

interface RigBone {
  entity: pc.Entity;
  bind: pc.Quat;
  seed: number; // фазовый сдвиг для псевдослучайного вращения
  /** Ось основного поворота (apply) в локальных осях кости — только для worldAxes-рига. */
  ax?: pc.Vec3;
  /** Оси x/y/z для applyEuler в локальных осях кости — только для worldAxes-рига. */
  eu?: [pc.Vec3, pc.Vec3, pc.Vec3];
  /** Раскрытие крыла в полёте: повороты в локальных осях кости (град при полном раскрытии). */
  sp?: { ax: pc.Vec3; deg: number }[];
}

function pickBone(root: pc.Entity, name: string): pc.Entity | null {
  const found = root.findByName(name);
  return found instanceof pc.Entity ? found : null;
}

export class DragonRig {
  private wings: { bones: RigBone[]; flap?: pc.Vec3 }[] = [];
  /** Пространство скелета (родитель Bone_000) — для взмаха вокруг оси тела при раскрытых крыльях. */
  private skelSpace: pc.GraphNode | null = null;
  private readonly qS = new pc.Quat();
  private arms: RigBone[][] = [];
  private necks: RigBone[][] = [];
  private legs: { bones: RigBone[]; sign: number; fly?: number[] }[] = [];
  // CUB-LIVE (Олег 06.12.2026): пасть, морда, уши и взгляд — у детёныша Василиска под куполом (риг с костями головы).
  // fly у задних лап — в полёте они отведены назад, а не висят, как у сидящего.
  private jaw: RigBone[] = [];
  private muzzle: RigBone[] = [];
  private earL: RigBone | null = null;
  private earR: RigBone | null = null;
  private jawT = 0; private jawS = 0;      // цель и сглаженное раскрытие пасти, 0..1
  private muzT = 0; private muzS = 0;      // морда вверх (рёв), 0..1
  private earT = 0; private earS = 0;      // уши прижаты, 0..1
  private gazeYaw = 0; private gazePitch = 0;          // взгляд, град: +yaw вправо, +pitch вниз/вперёд
  private gazeOn = false; private gazeYawS = 0; private gazePitchS = 0;
  private tails: RigBone[][] = [];
  private t = 0;
  private attackT = 0;
  private chargeT = 0;       // фаза замаха перед извержением (головы запрокинуты назад), сек
  private chargeDur = 0.9;
  private breathT = 0;       // фаза извержения (головы выброшены вперёд веером), сек
  private breathDur = 0.5;
  private readonly ok: boolean;

  // --- Крылья (органичный взмах) ---
  // Глубина кости крыла в иерархии (плечо 0 → кисть/пальцы 3): ветки 089→088 и
  // 092→091→090 растут из общего корня 075 — по глубине считаем запаздывание фазы.
  private wingDepth: number[] = [0, 1, 2, 1, 2, 3];
  private wingGain = 1;
  private wingL: string[] = WING_L;
  private wingR: string[] = WING_R;
  private wingPhase = 0;        // фаза цикла взмаха (в циклах, 0 — верхняя точка)
  private foldS = 0;            // сглаженный режим «на земле» (0 — полёт, 1 — земля)
  private powS = 0.3;           // сглаженная сила взмаха
  private strokeAmpS = 0;       // текущая итоговая амплитуда (для «подброса» корпуса)
  private threatT = 0;          // угрожающие взмахи на земле: осталось, сек
  private threatDur = 0;
  private threatW = 0;          // сглаженная огибающая угрозы 0..1
  private threatCd = 3 + Math.random() * 3; // до следующей рандомной угрозы на земле
  private lift = 0;             // «подброс» корпуса в такт (−1..1 × амплитуда)

  // --- Хвост (Олег 29.09): в полёте почти прямой, извивается и отстаёт на поворотах;
  // сидя — ложится то в одну, то в другую сторону. Только для рига со skelSpace.
  private prevYaw = NaN;
  private turnS = 0;            // сглаженная угловая скорость рысканья, рад/с
  private tailStraight = 0;     // град/звено: выпрямить загнутый в bind хвост
  private tailSide = 1;         // куда ложится хвост на земле (±1)
  private tailSideS = 0;        // сглаженная сторона
  private tailSideCd = 3 + Math.random() * 4;
  private readonly vF = new pc.Vec3();

  // --- Симметрия крыльев (Олег 28.09: «левое крыло корректно, правое — сделай симметрию») ---
  // Авто-риг Meshy несимметричен: корень левого крыла Bone_075 висит на кости головы
  // (пивот у морды), а корень правого Bone_084 — на «руке» Bone_048, которую риг трясёт
  // шумом → правое крыло дёргалось и махало иначе. Поэтому правое крыло НЕ анимируем
  // своими поворотами, а каждый кадр ставим ЗЕРКАЛОМ левого относительно плоскости X=0
  // пространства скелета: C_R = M·C_L·B_L⁻¹·M·B_R (M = diag(-1,1,1), B — bind-матрицы).
  private mirrorSpace: pc.GraphNode | null = null;
  private mirrorPairs: { l: pc.GraphNode; r: pc.GraphNode; bLInv: pc.Mat4; bR: pc.Mat4 }[] = [];
  private readonly mA = new pc.Mat4();
  private readonly mB = new pc.Mat4();
  private readonly mC = new pc.Mat4();
  private readonly mQ = new pc.Quat();
  private readonly mV = new pc.Vec3();

  // Переиспользуемые temp-объекты (без аллокаций в кадре).
  private readonly qOff = new pc.Quat();
  private readonly qOut = new pc.Quat();
  private readonly axis = new pc.Vec3();
  private readonly qA = new pc.Quat();
  private readonly qB = new pc.Quat();

  constructor(root: pc.Entity) {
    // Детерминированный «рандом» на инициализации — просто чтобы у каждой кости
    // был свой фазовый сдвиг (никакой критичности, Math.random допустим в рантайме).
    const grab = (name: string): RigBone | null => {
      const e = pickBone(root, name);
      if (!e) return null;
      return { entity: e, bind: e.getLocalRotation().clone(), seed: Math.random() * Math.PI * 2 };
    };
    const chainOf = (names: string[]): RigBone[] =>
      names.map(grab).filter((b): b is RigBone => b !== null);

    // Новый дракон Василиска (стейдж): нет Bone_097 старого рига, есть свои кости.
    const basilisk = !pickBone(root, 'Bone_097') && !!pickBone(root, 'Bone_071') && !!pickBone(root, 'Bone_004');
    // Дракончик Ратуши 4: 71 кость (последняя Bone_070), крылья на Bone_037/041.
    const wyrm = !basilisk && !pickBone(root, 'Bone_071') && !!pickBone(root, 'Bone_070') && !!pickBone(root, 'Bone_041');
    const cfg = basilisk ? BASILISK : wyrm ? WYRMLING : null;
    if (cfg) {
      this.wingL = cfg.wingL; this.wingR = cfg.wingR;
      this.wingDepth = cfg.wingDepth; this.wingGain = cfg.wingGain;
      this.tailStraight = cfg.tailStraight;
      this.skelSpace = root.findByName('Bone_000')?.parent ?? null;
      // Оси скелета: X — вправо, Y — вверх, Z — вперёд (к голове).
      const X = new pc.Vec3(1, 0, 0), Y = new pc.Vec3(0, 1, 0), Z = new pc.Vec3(0, 0, 1), nZ = new pc.Vec3(0, 0, -1);
      const toLocal = this.skeletonAxes(root);
      const bone = (name: string, ax: pc.Vec3 | null, eu: [pc.Vec3, pc.Vec3, pc.Vec3] | null): RigBone | null => {
        const b = grab(name);
        if (!b) return null;
        if (ax) b.ax = toLocal(b.entity, ax);
        if (eu) b.eu = [toLocal(b.entity, eu[0]), toLocal(b.entity, eu[1]), toLocal(b.entity, eu[2])];
        return b;
      };
      const chainAx = (names: string[], ax: pc.Vec3 | null, eu: [pc.Vec3, pc.Vec3, pc.Vec3] | null): RigBone[] =>
        names.map((n) => bone(n, ax, eu)).filter((b): b is RigBone => b !== null);
      // Крыло: «+» = кончик вверх. Левое (−X) — вокруг −Z, правое — вокруг +Z.
      const wl = chainAx(cfg.wingL, nZ, null);
      const wr = chainAx(cfg.wingR, Z, null);
      // Раскрытие в полёте: оси левого крыла как есть, правого — зеркально (X=0): y/z меняют знак.
      const AXV = { x: X, y: Y, z: Z };
      const withSpread = (bones: RigBone[], names: string[], right: boolean): void => {
        for (const s of cfg.spread) {
          const b = bones.find((bb) => bb.entity.name === names[s.i]);
          if (b) b.sp = s.rot.map(([a, deg]) => ({ ax: toLocal(b.entity, AXV[a]), deg: right && a !== 'x' ? -deg : deg }));
        }
      };
      withSpread(wl, cfg.wingL, false);
      withSpread(wr, cfg.wingR, true);
      if (wl.length > 0) this.wings.push({ bones: wl, flap: nZ });
      if (wr.length > 0) this.wings.push({ bones: wr, flap: Z });
      // Шея: x — кивок (+ вниз/вперёд), y — крен, z — поворот вбок (как sway старого рига).
      for (const chain of cfg.necks) {
        const bones = chainAx(chain, X, [X, Z, Y]);
        if (bones.length > 0) this.necks.push(bones);
      }
      // Лапы: + = стопа назад (толчок/разгибание).
      for (const l of cfg.legs) {
        const bones = chainAx(l.chain, X, [X, Y, Z]);
        if (bones.length > 0) this.legs.push({ bones, sign: l.sign, fly: l.fly });
      }
      // CUB-LIVE: пасть, морда и уши (только если они описаны в конфиге модели)
      if (cfg.head) {
        this.jaw = chainAx(cfg.head.jaw, X, [X, Y, Z]);
        this.muzzle = chainAx(cfg.head.muzzle, X, [X, Y, Z]);
        this.earL = bone(cfg.head.earL, X, [X, Y, Z]); this.earR = bone(cfg.head.earR, X, [X, Y, Z]);
      }
      // Хвост: y — хлёст вбок.
      for (const chain of cfg.tails) {
        const bones = chainAx(chain, X, [X, Y, Z]);
        if (bones.length > 0) this.tails.push(bones);
      }
    } else {
    for (const chain of [WING_L, WING_R]) {
      const bones = chainOf(chain);
      if (bones.length > 0) this.wings.push({ bones });
    }
    for (const chain of [ARM_L, ARM_R]) {
      const bones = chainOf(chain);
      if (bones.length > 0) this.arms.push(bones);
    }
    for (const chain of NECKS) {
      const bones = chainOf(chain);
      if (bones.length > 0) this.necks.push(bones);
    }
    for (const l of LEGS) {
      const bones = chainOf(l.chain);
      if (bones.length > 0) this.legs.push({ bones, sign: l.sign });
    }
    for (const chain of TAILS) {
      const bones = chainOf(chain);
      if (bones.length > 0) this.tails.push(bones);
    }
    }
    // Считаем риг рабочим только если нашли крылья (главный признак дракона).
    this.ok = this.wings.length >= 1;
    this.setupWingMirror(root);
  }

  /** Перевод оси из пространства скелета (родитель Bone_000) в локальные оси кости (bind). */
  private skeletonAxes(root: pc.Entity): (e: pc.Entity, w: pc.Vec3) => pc.Vec3 {
    const space = root.findByName('Bone_000')?.parent;
    const inv = new pc.Mat4();
    if (space) inv.copy(space.getWorldTransform()).invert();
    return (e, w) => {
      const m = new pc.Mat4().mul2(inv, e.getWorldTransform());
      const cx = m.getX(new pc.Vec3()).normalize();
      const cy = m.getY(new pc.Vec3()).normalize();
      const cz = m.getZ(new pc.Vec3()).normalize();
      return new pc.Vec3(cx.dot(w), cy.dot(w), cz.dot(w)).normalize();
    };
  }

  /** Пары костей лево↔право для зеркала крыльев (bind-матрицы в пространстве скелета). */
  private setupWingMirror(root: pc.Entity): void {
    try {
      const top = root.findByName('Bone_000');
      const space = top?.parent;
      if (!space) return;
      const invSpace = new pc.Mat4().copy(space.getWorldTransform()).invert();
      const local = (n: pc.GraphNode) => new pc.Mat4().mul2(invSpace, n.getWorldTransform());
      const pairs: typeof this.mirrorPairs = [];
      for (let i = 0; i < this.wingL.length; i++) {
        const l = root.findByName(this.wingL[i]!);
        const r = root.findByName(this.wingR[i]!);
        if (!l || !r) return;
        const bL = local(l), bR = local(r);
        // Дочерние кости обязаны быть зеркальны по bind-позиции (иначе это другая модель).
        if (i > 0) {
          const pl = bL.getTranslation(new pc.Vec3()), pr = bR.getTranslation(new pc.Vec3());
          const tol = 0.05 * Math.max(0.2, pl.length());
          if (Math.abs(pl.x + pr.x) > tol || Math.abs(pl.y - pr.y) > tol || Math.abs(pl.z - pr.z) > tol) return;
        }
        pairs.push({ l, r, bLInv: bL.clone().invert(), bR });
      }
      this.mirrorSpace = space;
      this.mirrorPairs = pairs;   // порядок WING_* — родитель раньше детей
    } catch {
      this.mirrorPairs = [];
    }
  }

  /** M·X·M, M = diag(-1,1,1): отражение матрицы через плоскость X=0 (на месте). */
  private static mirrorX(m: pc.Mat4): void {
    const d = m.data;
    // элемент (r,c) хранится в d[c*4+r]; меняем знак, где ровно один из r,c равен 0
    d[1] = -d[1]!; d[2] = -d[2]!; d[3] = -d[3]!;
    d[4] = -d[4]!; d[8] = -d[8]!; d[12] = -d[12]!;
  }

  /** Правое крыло = зеркало левого (после всех поворотов костей в кадре). */
  private mirrorWings(): void {
    const space = this.mirrorSpace;
    if (!space || this.mirrorPairs.length === 0) return;
    const spaceW = space.getWorldTransform();
    const invSpace = this.mC.copy(spaceW).invert();
    for (const p of this.mirrorPairs) {
      // C_L в пространстве скелета → дельта скиннинга T = C_L·B_L⁻¹
      this.mA.mul2(invSpace, p.l.getWorldTransform());
      this.mA.mul2(this.mA, p.bLInv);
      DragonRig.mirrorX(this.mA);                 // T' = M·T·M
      this.mA.mul2(this.mA, p.bR);                // C_R = T'·B_R (пространство скелета)
      this.mB.mul2(spaceW, this.mA);              // → мир
      const par = p.r.parent;
      if (par) this.mA.copy(par.getWorldTransform()).invert().mul2(this.mA, this.mB);
      else this.mA.copy(this.mB);
      this.mA.getTranslation(this.mV);
      p.r.setLocalPosition(this.mV);
      this.mQ.setFromMat4(this.mA);
      p.r.setLocalRotation(this.mQ);
    }
  }

  /** Нашлись ли кости дракона (иначе fallback на корпусную анимацию). */
  get valid(): boolean { return this.ok; }

  /** Разовый выпад головами (при атаке/пикировании). */
  triggerAttack(): void { this.attackT = 0.45; }

  /** Замах перед огнём: головы плавно запрокидываются назад/вверх, набирая жар. */
  triggerCharge(dur = 0.9): void {
    this.chargeDur = Math.max(0.2, dur); this.chargeT = this.chargeDur; this.breathT = 0;
    // На земле набор жара всегда сопровождается угрожающими взмахами (в воздухе
    // огибающая угрозы гасится режимом полёта — там крылья и так машут).
    this.triggerThreat(0, Math.max(this.chargeDur + 0.5, 2.8));
  }

  /**
   * Угроза: крылья широко раскрываются и делают 2–4 тяжёлых взмаха, «пугая героя»,
   * затем полуприжимаются. Действует только на земле (вес режима foldS).
   * @param beats  число взмахов (если dur не задан)
   * @param dur    явная длительность, сек
   */
  triggerThreat(beats = 3, dur = 0): void {
    const d = dur > 0 ? dur : beats / DragonRig.THREAT_HZ + 0.8;
    // Если угроза не шла и дракон на земле — начинаем с подъёма крыльев к верхней
    // точке, чтобы первый мощный удар вниз совпал с полным раскрытием (без щелчка:
    // амплитуда в этот момент ~0, огибающая только нарастает).
    if (this.threatT <= 0 && this.threatW < 0.05 && this.foldS > 0.6) this.wingPhase = 0.7;
    this.threatDur = Math.max(this.threatT, d);
    this.threatT = this.threatDur;
  }

  /** «Подброс» корпуса в такт взмаху (для высоты модели), ~[-1.3..1.3]. */
  get bodyLift(): number { return this.lift; }

  /** CUB-LIVE: пасть — 0 закрыта, 1 раскрыта широко (только у рига с костями челюсти). */
  setJaw(open: number): void { this.jawT = Math.max(0, Math.min(1, open)); }
  /** CUB-LIVE: морда вверх («рёв»), 0..1. */
  setMuzzle(up: number): void { this.muzT = Math.max(0, Math.min(1, up)); }
  /** CUB-LIVE: уши прижаты, 0..1. */
  setEars(down: number): void { this.earT = Math.max(0, Math.min(1, down)); }
  /** CUB-LIVE: взгляд — голова и шея довернулись к цели поверх рисунка рига: yaw, град (+ вправо), pitch, град (+ вниз/вперёд). Оси скелета: +Z вперёд, +X вправо. */
  setGaze(yawDeg: number, pitchDeg: number): void {
    this.gazeOn = true;
    this.gazeYaw = Math.max(-55, Math.min(55, yawDeg));
    this.gazePitch = Math.max(-35, Math.min(40, pitchDeg));
  }
  /** CUB-LIVE: снять взгляд — голова снова гуляет по рисунку рига. */
  clearGaze(): void { this.gazeOn = false; }

  private static readonly THREAT_HZ = 1.15;  // частота угрожающих взмахов, циклов/с
  private static readonly DOWN_FRAC = 0.4;   // доля цикла на downstroke (быстрый, мощный)

  /** Асимметричная кривая взмаха: +1 вверху (p=0), −1 внизу (p=DOWN_FRAC).
   *  Downstroke короткий и резкий, upstroke длинный и мягкий; стыки гладкие. */
  private static stroke(ph: number): number {
    const p = ph - Math.floor(ph);
    const D = DragonRig.DOWN_FRAC;
    return p < D ? Math.cos((p / D) * Math.PI) : -Math.cos(((p - D) / (1 - D)) * Math.PI);
  }

  /** Вес upstroke (0 на downstroke, колокол 0→1→0 на подъёме) — крыло подгибается. */
  private static upWeight(ph: number): number {
    const p = ph - Math.floor(ph);
    const D = DragonRig.DOWN_FRAC;
    return p < D ? 0 : Math.sin(((p - D) / (1 - D)) * Math.PI);
  }

  /** Извержение: головы резко выбрасываются вперёд и веером в разные стороны. */
  triggerBreath(dur = 0.5): void { this.breathDur = Math.max(0.2, dur); this.breathT = this.breathDur; this.chargeT = 0; }

  /** Аддитивно повернуть кость вокруг одной оси: local = bind * offset. */
  private apply(b: RigBone, ax: number, ay: number, az: number, angleDeg: number): void {
    if (b.ax) this.axis.copy(b.ax); else this.axis.set(ax, ay, az);
    this.qOff.setFromAxisAngle(this.axis, angleDeg);
    this.qOut.mul2(b.bind, this.qOff);
    b.entity.setLocalRotation(this.qOut);
  }

  /**
   * Кость крыла: bind · раскрытие(open) · взмах вокруг оси ТЕЛА (flap в осях скелета).
   * Ось взмаха переводится в текущие локальные оси кости (родители уже повёрнуты), поэтому
   * раскрытое горизонтальное крыло машет вверх-вниз, а не вращается в своей плоскости.
   */
  private applyWing(b: RigBone, flap: pc.Vec3, angleDeg: number, open: number): void {
    this.qOut.copy(b.bind);
    if (b.sp && open > 0.001) {
      for (const s of b.sp) { this.qOff.setFromAxisAngle(s.ax, s.deg * open); this.qOut.mul(this.qOff); }
    }
    b.entity.setLocalRotation(this.qOut);
    this.qS.transformVector(flap, this.axis);                     // ось скелета → мир
    this.qA.copy(b.entity.getRotation()).invert().transformVector(this.axis, this.axis);   // → локально
    this.qOff.setFromAxisAngle(this.axis.normalize(), angleDeg);
    this.qOut.mul(this.qOff);
    b.entity.setLocalRotation(this.qOut);
  }

  /** Аддитивный поворот кости эйлеровыми углами (град): local = bind * offset. */
  private applyEuler(b: RigBone, x: number, y: number, z: number): void {
    if (b.eu) {
      this.qA.setFromAxisAngle(b.eu[0], x);
      this.qB.setFromAxisAngle(b.eu[1], y);
      this.qOff.mul2(this.qA, this.qB);
      this.qA.setFromAxisAngle(b.eu[2], z);
      this.qOff.mul(this.qA);
    } else {
      this.qOff.setFromEulerAngles(x, y, z);
    }
    this.qOut.mul2(b.bind, this.qOff);
    b.entity.setLocalRotation(this.qOut);
  }

  /** Плавный псевдослучайный сигнал ~[-1,1] по времени и сид-сдвигу кости. */
  private noise(seed: number, freq: number): number {
    return Math.sin(this.t * freq + seed) * 0.6 + Math.sin(this.t * (freq * 1.73 + 0.4) + seed * 2.1) * 0.4;
  }

  /**
   * @param dt  дельта времени
   * @param moving  дракон летит к цели (качаем лапы «на бегу»)
   * @param jump  фаза активного прыжка 0→1 (или <0, если не прыгает)
   * @param flapPower  сила взмаха крыльев: ~0.2 (сложены на земле) → >1 (взлёт)
   * @param legTuck  0 — лапы шагают/гребут; 1 — поджаты и неподвижны (в полёте не «дрыгаются»)
   * @param wingFold  0 — полёт (органичный взмах); 1 — на земле (полуприжаты, «дышат»,
   *                  периодически угрожающе машут — см. triggerThreat)
   * @param legExtend 0 — обычно; 1 — задние лапы полностью выпрямлены в коленях (в полёте)
   */
  update(dt: number, moving: boolean, jump = -1, flapPower = 1, legTuck = 0, wingFold = 0, legExtend = 0): void {
    if (!this.ok) return;
    this.t += dt;
    // CUB-LIVE: взгляд плавно догоняет цель (и так же плавно уходит, когда его сняли)
    const gk = Math.min(1, dt * 7);
    this.gazeYawS += ((this.gazeOn ? this.gazeYaw : 0) - this.gazeYawS) * gk;
    this.gazePitchS += ((this.gazeOn ? this.gazePitch : 0) - this.gazePitchS) * gk;
    if (this.attackT > 0) this.attackT -= dt;
    if (this.chargeT > 0) this.chargeT -= dt;
    if (this.breathT > 0) this.breathT -= dt;

    const jumping = jump >= 0;
    // Огибающая «случайного вращения» головами/руками/хвостами: 0 в начале и
    // конце прыжка, максимум в середине — во время рывка всё оживает.
    const wild = jumping ? Math.max(0, Math.sin(jump * Math.PI)) : 0;
    // Огибающая отталкивания стопами: резкое разгибание на старте (jump→0.33),
    // затем поджатие лап под корпус в полёте.
    const push = jumping ? Math.sin(Math.min(1, jump * 3) * Math.PI * 0.5) : 0;
    const tuck = jumping ? Math.max(0, (jump - 0.4) / 0.6) : 0;

    try {
      // Крылья (органично, по просьбе Олега).
      // Полёт: асимметричный взмах (быстрый мощный downstroke, медленный upstroke),
      // фаза запаздывает от плеча к кисти — по крылу бежит «волна»; на подъёме
      // дистальные кости подгибаются (крыло «складывается», как у живой птицы).
      // Земля (wingFold→1): крылья полуприжаты и медленно «дышат»; периодически
      // и на наборе жара — угроза: широко раскрыты + 2–4 тяжёлых взмаха.
      // Все режимы смешиваются через сглаженные веса — без щелчков.
      const sm = (rate: number) => Math.min(1, dt * rate);
      this.foldS += (Math.min(1, Math.max(0, wingFold)) - this.foldS) * sm(2.5);
      this.powS += (Math.max(0, flapPower) - this.powS) * sm(3);
      if (this.threatT > 0) this.threatT -= dt;
      // Рандомная угроза на земле (кроме набора жара/извержения — там свои позы).
      if (this.foldS > 0.8 && this.threatT <= 0 && this.chargeT <= 0 && this.breathT <= 0) {
        this.threatCd -= dt;
        if (this.threatCd <= 0) {
          this.triggerThreat(2 + Math.floor(Math.random() * 3)); // 2–4 взмаха
          this.threatCd = 4 + Math.random() * 5;                  // раз в несколько секунд
        }
      }
      // Огибающая угрозы: плавное раскрытие (0.35с) и плавное полуприжатие (0.45с).
      const thrRaw = this.threatT > 0
        ? Math.min(1, (this.threatDur - this.threatT) / 0.35, this.threatT / 0.45) : 0;
      this.threatW += (Math.max(0, thrRaw) - this.threatW) * sm(8);
      const g = this.foldS;                     // вес «земли»
      const thr = this.threatW * g;             // угроза действует только на земле
      // Частота: полёт ~0.8–1.05 Гц (быстрее при взлёте), угроза — тяжёлые 1.15 Гц.
      const flightHz = 0.83 * (0.85 + 0.25 * Math.min(1.6, this.powS));
      this.wingPhase += (flightHz + (DragonRig.THREAT_HZ - flightHz) * thr) * dt;
      if (this.wingPhase > 1000) this.wingPhase -= 1000;
      // Итоговая амплитуда взмаха: в полёте — сила взмаха, на земле — только угроза.
      const strokeAmp = (1 - g) * this.powS + thr * 1.3;
      this.strokeAmpS = strokeAmp;
      const rest = g * (1 - this.threatW);      // вес позы «полуприжаты + дыхание»
      const LAG = 0.075;                        // запаздывание фазы на звено (в циклах)
      // Олег 29.09: в полёте крылья раскрыты ГОРИЗОНТАЛЬНО (вес open), взмах — вокруг оси тела.
      const open = this.skelSpace ? 1 - g : 0;
      if (this.skelSpace) this.qS.copy(this.skelSpace.getRotation());
      for (const w of this.wings) {
        for (let i = 0; i < w.bones.length; i++) {
          const depth = this.wingDepth[i] ?? i;
          const kd = Math.min(1, depth / 3);    // 0 плечо → 1 кончик
          const ph = this.wingPhase - depth * LAG;
          // Взмах: приращение на звено (углы копятся вниз по иерархии).
          // Олег 04.10: раскрытое крыло на взмахах остаётся горизонтальным (плоскостью вниз, передней кромкой
          // к голове) — размах вдвое меньше и не растёт с силой взмаха, иначе кончики вставали вертикально.
          const flat = 1 - 0.5 * open;
          const amp = (12 + 20 * kd) * (open > 0.5 ? Math.min(strokeAmp, 1.1) : strokeAmp) * flat;
          const beatA = DragonRig.stroke(ph) * amp;
          // Подгиб на upstroke: кисть/пальцы отстают и провисают.
          const upFold = -DragonRig.upWeight(ph) * (26 * kd) * strokeAmp * (1 - 0.5 * open);
          // «Надувание» перепонки: пальцы отстают от движения крыла — на взмахе вниз воздух
          // выгибает их вверх (купол), на подъёме — вниз. Только дистальные звенья, в полёте.
          const vel = (DragonRig.stroke(ph + 0.02) - DragonRig.stroke(ph - 0.02)) / 0.04 / (Math.PI / DragonRig.DOWN_FRAC);
          const billow = depth >= 2 ? -vel * (10 + 16 * kd) * Math.min(strokeAmp, 1.1) * open * 0.6 : 0;
          // Земля: полуприжать к корпусу + медленное «дыхание» (волна от плеча).
          const halfFold = -rest * (18 + 26 * kd);
          const breathe = rest * Math.sin(this.t * 1.5 - depth * 0.5) * (3 + 5 * kd);
          // Угроза: крылья широко раскрыты и приподняты.
          const spread = thr * (14 + 16 * kd);
          const ang = (beatA + upFold + billow + halfFold + breathe + spread) * this.wingGain;
          if (w.flap && this.skelSpace) this.applyWing(w.bones[i]!, w.flap, ang, open);
          else this.apply(w.bones[i]!, 1, 0, 0, ang);
        }
      }
      // Подброс корпуса: тело выше всего в конце downstroke (корень чуть запаздывает).
      this.lift = -DragonRig.stroke(this.wingPhase - 0.08) * this.strokeAmpS;

      // «Руки» (передние лапы/плечи крыльев): живое покачивание + ОТТАЛКИВАНИЕ в
      // прыжке — вместе с задними лапами получается толчок «на 4 лапах».
      for (const arm of this.arms) {
        for (let i = 0; i < arm.length; i++) {
          const b = arm[i]!;
          const k = i / Math.max(1, arm.length - 1);    // 0 плечо → 1 кисть
          const base = Math.sin(this.t * 2.3 + b.seed) * 9;
          const r = 11 + wild * 26;                     // idle-подрагивание всегда, не только в прыжке
          const kick = push * (16 + 26 * k) - tuck * (24 + 16 * k); // разгибание при толчке, потом поджатие
          this.applyEuler(b, base + kick + this.noise(b.seed, 3.1) * r, this.noise(b.seed + 1, 2.6) * r, this.noise(b.seed + 2, 3.4) * r);
        }
      }

      // Шеи/головы: плавное покачивание, у каждой свой фазовый сдвиг; при атаке —
      // резкий выпад вперёд; в прыжке — случайное верчение головами.
      const lunge = this.attackT > 0 ? Math.sin((1 - this.attackT / 0.45) * Math.PI) * 26 : 0;
      // Замах: нарастает 0→1 к концу фазы — головы всё сильнее запрокидываются назад/вверх.
      const charge = this.chargeT > 0 ? Math.sin((1 - this.chargeT / this.chargeDur) * Math.PI * 0.5) : 0;
      // Извержение: колоколообразный импульс (0→1→0) — головы выстреливают вперёд и веером.
      const breath = this.breathT > 0 ? Math.sin((this.breathT / this.breathDur) * Math.PI) : 0;
      const spreadMid = (this.necks.length - 1) / 2; // центр веера голов
      for (let n = 0; n < this.necks.length; n++) {
        const chain = this.necks[n]!;
        const ph = n * 2.1;
        const sway = Math.sin(this.t * 1.6 + ph) * 16;  // вбок (вокруг Z) — головы явно водят из стороны в сторону
        const bob = Math.cos(this.t * 1.9 + ph) * 12;   // вверх-вниз (вокруг X)
        const spreadDir = n - spreadMid;                // -1,0,+1 — куда «дует» эта голова
        // Питч: замах закидывает голову назад (−), извержение швыряет вперёд (+).
        const jet = breath * 48 - charge * 34;
        // Веер: во время извержения головы разлетаются в разные стороны.
        const fan = breath * 46 * spreadDir;
        for (let i = 0; i < chain.length; i++) {
          const b = chain[i]!;
          const scale = 1 - i * 0.3;
          const isHead = i === chain.length - 1;
          const r = (isHead ? 15 : 8) + wild * (isHead ? 24 : 14);  // головы «дышат» постоянно, а не только в прыжке
          const w = isHead ? 1 : 0.45;   // головы двигаются на полную, шеи мягче
          // CUB-LIVE: взгляд — голова поворачивается к цели целиком, шея мягче
          const gw = isHead ? 1 : 0.35;
          this.applyEuler(
            b,
            bob * scale + lunge * (isHead ? 1 : 0.4) + jet * w + this.noise(b.seed, 3.7) * r + this.gazePitchS * gw,
            this.noise(b.seed + 3, 3.0) * r,
            sway * scale + fan * w + this.noise(b.seed + 5, 2.8) * r + this.gazeYawS * gw,
          );
        }
      }

      // Лапы: в полёте поджаты и слегка качаются; при движении — «гребут»;
      // в прыжке — стопы разгибаются (отталкивание) и потом поджимаются.
      const gait = moving ? Math.sin(this.t * 6.0) : Math.sin(this.t * 2.4);
      const gaitAmp = moving ? 18 : 11;
      const tuckL = Math.min(1, Math.max(0, legTuck));
      const straight = Math.min(1, Math.max(0, legExtend));   // выпрямление коленей в полёте
      for (const l of this.legs) {
        for (let i = 0; i < l.bones.length; i++) {
          const b = l.bones[i]!;
          const k = i / Math.max(1, l.bones.length - 1);   // 0 бедро → 1 стопа
          // В полёте (legExtend→1) гасим шаг/качание, лапы полностью распрямлены и
          // вытянуты назад; на земле между подскоками — ступни стоят ровно (idle).
          const idle = (gait * gaitAmp * l.sign * (1 - k * 0.4) + (moving ? -8 : -4)) * (1 - tuckL) * (1 - straight);
          const legHold = -tuckL * (22 + 30 * k);          // поджать лапы вверх к корпусу (старый режим)
          const legStraight = straight * (20 + 34 * k);    // распрямить колени (сторона разгибания/толчка)
          // Разгибание (толчок) сильнее к стопе — при подскоке колени сгибаются и распрямляются.
          const kick = push * (22 + 40 * k) - tuck * (30 + 22 * k);
          // CUB-LIVE: лапы с fly (задние) в полёте отведены назад — не висят, как у сидящего
          const flyBack = l.fly && !jumping ? tuckL * l.fly[Math.min(i, l.fly.length - 1)]! : 0;
          this.apply(b, 1, 0, 0, idle * (1 - Math.min(1, push + tuck)) + kick + legHold + legStraight + flyBack);
        }
      }

      // CUB-LIVE: пасть, морда (рёв) и уши — только у рига с такими костями; уши чуть шевелятся сами
      if (this.jaw.length > 0) {
        const hf = Math.min(1, dt * 12);
        this.jawS += (this.jawT - this.jawS) * hf;
        this.muzS += (this.muzT - this.muzS) * Math.min(1, dt * 5);
        this.earS += (this.earT - this.earS) * hf;
        const twitch = Math.sin(this.t * 1.7) * 3 + Math.sin(this.t * 2.9 + 1.3) * 2;
        for (let i = 0; i < this.jaw.length; i++) this.applyEuler(this.jaw[i]!, 30 * this.jawS * (i === 0 ? 1 : 0.45), 0, 0);
        for (let i = 0; i < this.muzzle.length; i++) this.applyEuler(this.muzzle[i]!, -14 * this.muzS * (i === 0 ? 1 : 0.4), 0, 0);
        if (this.earL) this.applyEuler(this.earL, -8 * this.earS + twitch, 0, 16 * this.earS);
        if (this.earR) this.applyEuler(this.earR, -8 * this.earS - twitch, 0, -16 * this.earS);
      }
      if (this.skelSpace) this.updateTailNew(dt);
      // Хвосты: постоянно вяло болтаются; в прыжке — случайно закручиваются.
      else for (let ti = 0; ti < this.tails.length; ti++) {
        const chain = this.tails[ti]!;
        const dir = ti === 0 ? 1 : -1;
        for (let i = 0; i < chain.length; i++) {
          const b = chain[i]!;
          const k = (i + 1) / chain.length;               // сильнее к кончику
          const swayY = Math.sin(this.t * 2.0 + b.seed) * 20 * k * dir;  // хвосты заметно хлещут из стороны в сторону
          const r = (6 + 16 * k) + wild * (10 + 26 * k);  // постоянное болтание + закрутки в прыжке
          this.applyEuler(
            b,
            this.noise(b.seed, 3.3) * r,
            swayY + this.noise(b.seed + 4, 2.9) * r,
            this.noise(b.seed + 6, 3.6) * r,
          );
        }
      }
      this.mirrorWings();
    } catch {
      // Любой сбой доступа к костям — просто перестаём дёргать риг.
    }
  }

  /** Хвост нового рига: полёт — прямой, волна + отставание на поворотах; земля — лежит на боку. */
  private updateTailNew(dt: number): void {
    const sm = (rate: number) => Math.min(1, dt * rate);
    // Рысканье по мировой ориентации скелета (вперёд = +Z скелета).
    this.qS.transformVector(this.vF.set(0, 0, 1), this.vF);
    const yaw = Math.atan2(this.vF.x, this.vF.z);
    let rate = 0;
    if (!Number.isNaN(this.prevYaw) && dt > 0) {
      let d = yaw - this.prevYaw;
      if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
      rate = Math.max(-3, Math.min(3, d / dt));
    }
    this.prevYaw = yaw;
    this.turnS += (rate - this.turnS) * sm(3);
    // Земля: раз в 5–10 с хвост перекладывается на другой бок (bind-изгиб ↔ его зеркало).
    this.tailSideCd -= dt;
    if (this.tailSideCd <= 0) { this.tailSide = -this.tailSide; this.tailSideCd = 5 + Math.random() * 5; }
    this.tailSideS += (this.tailSide - this.tailSideS) * sm(0.8);
    const g = this.foldS, fl = 1 - g, st = this.tailStraight;
    for (const chain of this.tails) {
      for (let i = 0; i < chain.length; i++) {
        const b = chain[i]!;
        const k = (i + 1) / chain.length;               // сильнее к кончику
        // Полёт: лёгкая волна от корня к кончику + отставание вбок на повороте (хвост наружу).
        const wave = Math.sin(this.t * 3.2 - i * 0.9) * (2 + 5 * k);
        const lag = -this.turnS * (5 + 9 * k);
        const flyY = wave + lag;
        const flyX = Math.sin(this.t * 2.1 - i * 0.7) * (1 + 2 * k);
        // Земля: tailSideS=+1 — изгиб как в bind, −1 — зеркально на другой бок; + подёргивание кончика.
        const groundY = -st * this.tailSideS + Math.sin(this.t * 0.9 + b.seed) * 3 * k;
        const groundX = Math.sin(this.t * 0.7 + b.seed) * 2 * k;
        this.applyEuler(b, flyX * fl + groundX * g, st + flyY * fl + groundY * g, 0);
      }
    }
  }

  /**
   * Смерть: тело обмякает. t: 0→1 — прогресс осёдания. Гасим всю активную
   * анимацию и плавно роняем кости в безвольную позу (крылья виснут вниз, головы/
   * шеи падают к земле, лапы подламываются, хвосты повисают). Вызывается вместо
   * update() пока проигрывается смерть дракона.
   */
  collapse(t: number): void {
    if (!this.ok) return;
    // CUB-LIVE: пасть, уши и взгляд больше не действуют
    this.jawT = this.jawS = this.muzT = this.muzS = this.earT = this.earS = 0;
    this.gazeOn = false; this.gazeYawS = this.gazePitchS = 0;
    const e = Math.min(1, Math.max(0, t));
    try {
      // Крылья безвольно виснут вниз (кончик сильнее).
      for (const w of this.wings) {
        for (let i = 0; i < w.bones.length; i++) {
          // Длинная цепочка нового рига — k по глубине и гашение, чтобы крыло не закручивалось.
          const k = this.wingGain !== 1 ? Math.min(1, (this.wingDepth[i] ?? 0) / 3) : (i + 1) / w.bones.length;
          this.apply(w.bones[i]!, 1, 0, 0, -e * (44 + 66 * k) * this.wingGain * (this.wingGain !== 1 ? 0.5 : 1));
        }
      }
      // «Руки»/плечи крыльев обвисают вперёд-вниз.
      for (const arm of this.arms) {
        for (let i = 0; i < arm.length; i++) this.applyEuler(arm[i]!, e * 32, 0, 0);
      }
      // Шеи и головы падают вниз (сага к земле), корень сильнее у основания.
      for (const chain of this.necks) {
        for (let i = 0; i < chain.length; i++) {
          const scale = 1 - i * 0.18;
          this.applyEuler(chain[i]!, e * 58 * scale, 0, 0);
        }
      }
      // Лапы подламываются под тушу.
      for (const l of this.legs) {
        for (let i = 0; i < l.bones.length; i++) {
          const k = i / Math.max(1, l.bones.length - 1);
          this.apply(l.bones[i]!, 1, 0, 0, e * (26 + 42 * k) * l.sign);
        }
      }
      // Хвосты безвольно ложатся.
      for (const chain of this.tails) {
        for (let i = 0; i < chain.length; i++) {
          const k = (i + 1) / chain.length;
          this.applyEuler(chain[i]!, e * 34 * k, 0, 0);
        }
      }
      for (let i = 0; i < this.jaw.length; i++) this.applyEuler(this.jaw[i]!, 0, 0, 0);
      for (let i = 0; i < this.muzzle.length; i++) this.applyEuler(this.muzzle[i]!, 0, 0, 0);
      if (this.earL) this.applyEuler(this.earL, 0, 0, 0);
      if (this.earR) this.applyEuler(this.earR, 0, 0, 0);
      this.mirrorWings();
    } catch {
      // Кости недоступны — тихо выходим.
    }
  }
}

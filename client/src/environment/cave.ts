import * as pc from 'playcanvas';
import { DK_SCONCE } from './dungeon-kit';
import { HumanoidRig } from '../entities/humanoid-rig';
import { BeastRig } from '../entities/beast-rig';
import { MorakRig } from '../entities/morak-rig';
import { DragonRig } from '../entities/dragon-rig';
import { BasilGuardSnd } from '../audio/basil-guard-snd';
import { Q_LEVEL } from './quality';
import { t, currentLang } from '../i18n';
import { mobName } from '../mob-name';   // MOB-NAME
import { mobCrown } from '../mob-reward';
import { playPortal, cutBusy } from '../cutscene';
import { questKill } from './quests';   // RANK-Q 17.12
import { qiTagHtml, qiGlow } from '../qi-mark';   // QI-GUIDE 17.12   // QI-LIT 18.12

// ══ Пещера (Дрон 05.10) ══
// Три подземных этажа-лабиринта: 1 — скелеты ур. 15–20, 2 — волки ур. 25–30, 3 — Мораки ур. 40.
// Чем дальше от входа, тем выше уровень. В конце этажа портал на следующий, с третьего — на свою землю.
// Лут — только золото (сразу при убийстве): 5–10 / 20–30 / 50–100.
// Дёшево для телефона: этаж — один запечённый меш (свет факелов в цветах вершин, без источников света),
// собран только текущий этаж; моделей мобов — маленький пул ближайших.

const WOLF_URL = 'assets/models/planet_wolf_rig.glb';
const MORAK_URL = 'assets/models/planet_morak.glb';
const CELL = 7;                    // м — клетка лабиринта (ширина коридора)
const WALL_H = 6.5;
const SUB = 4;                     // делений на клетку — для запечённого света и неровностей камня
// Олег 12.10 «как настоящая пещера»: ходы трёх видов, как в известняковых пещерах, — низкая округлая труба,
// высокий узкий каньон и зал; стены и свод неровные, со свода висят сталактиты, у стен — сталагмиты и колонны,
// в тупиках светятся кристаллы. Сетка проходов и столкновения прежние — меняется только камень.
const ROUGH = 0.75;                // м — насколько стены гуляют от ровной плоскости
const CHAMBERS = 3;                // залов на этаж (3×3 клетки)

function h3(i: number, j: number, k: number): number {
  let n = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
/** Плавный шум −1..1. */
function vnoise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const fx = x - i, fy = y - j, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a: number, b: number, t: number): number => a + (b - a) * t;
  return L(L(L(h3(i, j, k), h3(i + 1, j, k), u), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v),
    L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w) * 2 - 1;
}
const sm = (t: number): number => { const c = t < 0 ? 0 : t > 1 ? 1 : t; return c * c * (3 - 2 * c); };
const POOL = [4, 5, 6, 8][Q_LEVEL] ?? 5;
const SHOW_R = 48;                 // дальше моб без модели (всё равно в темноте)
// Дрон 04.11: убитые монстры (и Страж) не воскресают — пещера обновляется целиком через 3 ч после входа (отсчёт у каждого свой); пещера у каждого своя, убитые помнятся и после перезагрузки
const CAVE_REFRESH = 3 * 3600 * 1000;   // мс (Дрон 20.11: цикл 3 ч больше не используется)
const RESPAWN = 5 * 60;            // с — Дрон 20.11: вернули воскрешение монстров через 5 мин (как до 04.11), без обновления раз в 3 ч
const CAVE_DEAD_KEY = 'kw_cave_dead_v1';
// Дрон 04.11 (2): отсчёт 3 ч у каждого свой — с первого входа в пещеру; через 3 ч от входа пещера обнуляется
const CAVE_SINCE_KEY = 'kw_cave_since_v1';
// Дрон 02.11: необысканное тело лежит без срока, пока не заберут лут (было 15 мин)
const CORPSE_LOOTED = 60;          // с лежит тело после обыска (Дрон 20.10: 1 мин, было 5 с)
const FLINCH = 0.28;               // с моб отшатывается от удара
const HORSE_AGGRO = 10;            // м — Дрон 01.11: лошадь ближе этого (и ближе лорда) моб бьёт сам
const LEASH = 10;                  // клеток пути до лорда — дальше моб возвращается на пост
const PORTAL_R = 2.2;
const MOB_R: Record<string, number> = { skel: 1.0, wolf: 1.2, morak: 1.5 };   // Дрон 15.10: м — тело моба не влезает в стену (стены гуляют до ROUGH внутрь)
const HORSE_R = 1.4;               // Дрон 15.10: м — то же для лошади / питомца
// Олег 14.10: портал — каменная арка с рунами (Meshy WoLdg7 «Verdant Runic Archway», CC0), в проёме полупрозрачная материя.
// Модель: центр в 0, высота 1.9, проём ~0.53 × 1.27 с центром на y = −0.255. Та же арка стоит на Острове Нубов (вдвое крупнее).
export const PORTAL_URL = 'assets/models/portal_arch.glb';
export const PORTAL_SC = 2.3;                       // арка в пещере: ~4.4 м высотой, проём ~1.2 × 2.9 м
export const PORTAL_HOLE = { y: 0.95 - 0.255, w: 0.5, h: 1.24 };   // центр проёма над землёй и размер материи (в долях масштаба)
// Олег 14.10: в большом зале первого этажа сидит наш дракон (Спящий Василиск) — неуязвимый, в 5 раз выше человека, его можно обойти.
// Клетка под ним — камень для лорда, мобов, лошади и стрел (solidC); вокруг остаётся кольцо зала.
const DRAGON_URL = 'assets/models/dragon_basilisk.glb';   // модель 1.7 ед. в высоту
const DRAGON_FLOOR = 0;
const DRAGON_H = 9;                // м — 5 × рост человека (~1.8 м)
// Олег 02.11: Василиск нападает, но с места: бьёт лорда, только пока тот в его зале (3×3 клетки вокруг него). Убежал в проход —
// дракон тянется головами к проходу и ревёт, достать не может. По-прежнему неуязвим.
const DRAGON_ATK = 110, DRAGON_SWING = 2.1, DRAGON_REACH = 3.2;   // урон, с между ударами, м — насколько подаётся к лорду
const DRAGON_ROAR = 3.4;           // с между рёвами у прохода
// Олег 06.11: Василиск больше не стоит на месте — бродит по своему залу, а лорда, спустившегося в зал, догоняет и бьёт.
// Клетка в центре зала больше не камень: тело дракона (DRAGON_BODY) не пускает лорда сквозь себя, где бы он ни стоял.
const DRAGON_ROAM = 5;             // м — дальше от центра зала (21×21 м) не отходит: тело не лезет в стены
const DRAGON_WALK = 2.2, DRAGON_RUN = 5;   // м/с — бродит / идёт на лорда
const DRAGON_STOP = 4.6;           // м — ближе к лорду не подходит, бьёт выпадом
const DRAGON_HIT = 8;              // м — дальше удар не достаёт (из любой точки зала дракон дотянется, подойдя)
// Олег 06.11 (2): звуки — те же, что у Спящего Василиска: дыхание, пробуждение, рёв, рычание, пламя, хлопки крыльев.
const DRAGON_HEAR = 45;           // м — дальше Василиска не слышно
const DRAGON_BODY = 2.8;           // м — лорду сквозь тело не пройти
// Олег 06.11: за спиной Василиска — выводок малышей (дракончик Meshy 2s8GvK, облегчён до 15 тыс. треугольников).
// Часть летает по залу, часть ползает; держатся позади большого. Пока неуязвимы и не нападают.
const BABY_URL = 'assets/models/basil_baby.glb';   // модель 1.7 ед. в высоту
const BABY_N = [20, 22, 22, 24][Q_LEVEL] ?? 22;
// Олег 14.10: вещи на полу — обычный меч в тупике с кристаллами (этаж 1), лук на этаже 2. Взять: тап по вещи или E рядом.
const PICKUPS: { floor: number; id: string; url: string; sc: number; rx: number; label: string }[] = [
  { floor: 0, id: 'sword1h', url: 'assets/models/sword_1h.glb', sc: 0.62, rx: 0, label: '⚔️' },
  { floor: 1, id: 'bow', url: 'assets/kaykit/weapons/bow.gltf', sc: 0.62, rx: 90, label: '🏹' },
];
// CAVE-WPN 27.11 (Дрон: «оружие в пещере можно найти раз в сутки»): после находки оружие не лежит 24 ч (ключ синхронизируется между устройствами)
export const CAVE_WPN_KEY = 'surv:kw-cave-wpn';
export const CAVE_WPN_CD = 24 * 3600 * 1000;
export const caveWpnLeft = (now = Date.now()): number => { let t = 0; try { t = Number(localStorage.getItem(CAVE_WPN_KEY)) || 0; } catch { /* */ } return Math.min(CAVE_WPN_CD, Math.max(0, t + CAVE_WPN_CD - now)); };
// Дрон 17.10 (2): на этаже скелетов каждый второй — лучник (жизней ×0.65, стрела ×0.8, защиты ×0.6, как в Могильнике).
// Стреляет, когда видит лорда по прямой; близко — пятится. По лучнику урон ×2 (щит лорда гасит 70% стрелы — в kingdom-world.ts).
const ARCH_ON = true, ARCH_RANGE = 18, ARCH_MIN = 5, ARCH_DRAW = 1.5, ARCH_REST = 1.3, ARCH_HIT_K = 1;   // Дрон 17.10 (3): х2 урон по лучникам убран
// Дрон 27.10: на выходе третьего этажа (перед порталом домой) — Страж выхода, огромный Морак. Пока жив, портал не пускает.
// Опыт и золото — как у старшего его уровня × BOSS_REWARD (Король Могильника ×7). Воскресает с обновлением пещеры (раз в 3 ч).
const BOSS_ON = false /* Дрон 20.11: Стража выхода убрали */, BOSS_LVL = 50, BOSS_HP = 60000, BOSS_ATK = 140, BOSS_DEF = 120, BOSS_SC = 2.2, BOSS_REWARD = 10;

type Kind = 'skel' | 'wolf' | 'morak';
interface FloorDef {
  kind: Kind; n: number; seed: number; mobs: number;
  lvl: [number, number]; hp: [number, number]; atk: [number, number]; def: [number, number]; crown: [number, number];
  sight: number; speed: number; reach: number; swing: number; h: number; sc: [number, number];
  tint: [number, number, number];
}
const CAVE_MORAK_HP_K = 3;   // CAVE-MHP3 (Дрон 28.11): жизни Мораков в пещере ×3
const CAVE_MORAK_GOLD_K = 1.5;   // CAVE-MGOLD (Дрон 28.11): золото Мораков 3-го этажа ×1,5 (стали сильнее)
const CAVE_LVL_MAX = 35;   // LVL35-2411 (Дрон 24.11): в пещере все монстры не выше 35 ур., награда как за 35 ур.
// Статы — по образцу мобов поверхности (скелет 5 ур. 320/10/20, волк 20 ур. 1500/40/100, Морак 40 ур. 2200/110/80).
const FLOORS: FloorDef[] = [
  { kind: 'skel', n: 7, seed: 0xca7e01, mobs: 32,   // Дрон 01.11: скелетов ×2 (было 16)
    lvl: [15, 20], hp: [850, 930], atk: [31, 34], def: [30, 40], crown: [5, 10],
    sight: 3, speed: 5.2, reach: 2.3, swing: 1.1, h: 2.5, sc: [1.15, 1.35], tint: [1.0, 0.92, 0.8] },
  { kind: 'wolf', n: 7, seed: 0xca7e02, mobs: 13, lvl: [25, 30], hp: [1500, 1650], atk: [52, 57], def: [100, 110], crown: [20, 30],
    sight: 4, speed: 9.5, reach: 2.6, swing: 0.9, h: 2.0, sc: [1.05, 1.25], tint: [0.72, 0.86, 1.0] },
  { kind: 'morak', n: 6, seed: 0xca7e03, mobs: 9, lvl: [30, 40], hp: [1840, 2450], atk: [71, 94], def: [80, 80], crown: [38, 50],   // Олег 15.10: уровни 30–40, золото по уровню, до 50
    sight: 4, speed: 9, reach: 4.4, swing: 1.5, h: 2.9, sc: [1.3, 1.3], tint: [0.78, 1.0, 0.82] },
];
const BOSSD: FloorDef = { ...FLOORS[2]!, sight: 5, speed: 8, reach: 4.4 * BOSS_SC / 1.3, swing: 1.9, h: 2.9 * BOSS_SC / 1.3 };   // Дрон 27.10: Страж выхода

export interface CaveSkel { entity: pc.Entity; bow?: pc.Entity | null; play(): void; update(dt: number): void; reset(): void }
export interface CaveHost {
  app: pc.AppBase;
  R: number;
  heroDir(): pc.Vec3;
  heroPos(): pc.Vec3;
  /** Камера за спиной лорда (null — вид от первого лица): моб, вставший между ней и лордом, не рисуется. */
  camPos?(): pc.Vec3 | null;
  /** Олег 13.10: куда пришёлся удар по мобу — там вспышка и брызги. */
  hitAt?(p: pc.Vec3, kind?: 'flesh' | 'bone' | 'oil'): void;
  dazed?(): void;
  heroDef(): number;
  mobK?(): number;   // Дрон 17.10 (2): множитель урона по лорду от оружия в руках
  heroJumping(): boolean;
  hurtHero(dmg: number, why: string): void;
  /** Дрон 17.10 (2): выпустить стрелу лучника из точки from в лорда. */
  shoot?(from: pc.Vec3, atk: number, horse?: boolean): void;
  thorns?(hit: (atk: number) => unknown): void;
  /** Лошадь хозяина как цель (null — её нет / под седлом / ранена) и удар по ней. */
  horsePos(): pc.Vec3 | null;
  hurtHorse(atk: number): void;
  dmg(atk: number, def: number): { dmg: number; crit: boolean };
  floatText(p: pc.Vec3, txt: string, color: string, big: boolean): void;
  tag(key: string, p: pc.Vec3, html: string): void;
  hpBar(hp: number, max: number, color: string): string;
  toast(msg: string): void;
  /** Дрон 10.10: монстр убит лордом — опыт облику и питомцам. */
  killXp(lvl: number, hp: number, elite?: boolean, rewK?: number): void;   // Дрон 27.10: Страж выхода — старший × rewK
  /** Звук попадания по монстру (нет звука — ничего). */
  hitSnd?(kill: boolean): void;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  inst(res: pc.ContainerResource): pc.Entity;
  /** Meshy-скелет со своим клипом ходьбы (нет модели — null). */
  skel(): CaveSkel | null;
  mapMode(): boolean;
  reward(crown: number): number;
  /** CORPSE-SCR 11.11: подняли n свитков заточки из тела. */
  scroll?(n: number): void;
  /** Поставить лорда в точку пещеры лицом вдоль fwd. */
  place(dir: pc.Vec3, fwd: pc.Vec3): void;
  /** Лорд прошёл портал третьего этажа — на свою землю. */
  home(): void;
  /** Дрон 01.11: лорд в бою — из пещеры не выйти (портал третьего этажа ждёт). */
  inFight?(): boolean;
  /** Олег 17.11: Факел Порядка в руке — порталы открыты и при живом Страже. */
  torch?(): boolean;
  /** Олег 02.11: у лорда Сундук кладоискателя, а лопаты ещё нет — она лежит в зале Василиска. */
  wantShovel?(): boolean;
}

type Mode = 'idle' | 'chase' | 'attack' | 'return' | 'dead';
interface Mob {
  i: number; px: number; pz: number;          // пост
  x: number; z: number; fx: number; fz: number;
  lvl: number; maxHp: number; hp: number; atk: number; def: number; sc: number;
  mode: Mode; t: number; speed: number; swingT: number; hitDone: boolean; recT: number;
  home: Int16Array;                           // поле путей до поста
  slot: number; hitAt: number;
  foe: boolean;                               // true — переагрился на лошадь (она его ударила)
  petAt?: number; lordAt?: number;            // Дрон 07.11: когда последний раз били лошадь / лорд
  loot: number;                               // золото в теле (0 — пусто / обыскано)
  bp?: number;                                // CORPSE-SCR 11.11: свитки заточки в теле
  goneAt: number;                             // когда тело исчезнет (мс)
  flinch: number; kx: number; kz: number;     // отшатнулся от удара: таймер и скорость отброса
  // Олег 12.10 «живые и страшные»: 0 обычный удар, 1 прыжок издалека, 2 ложный выпад, 3 двойной
  style?: number; swK?: number; hit2?: boolean; quick?: boolean;
  gaitT?: number; pauseT?: number; burstT?: number; leapCd?: number;
  poise?: number; daze?: number;              // Олег 13.10: стойкость (копится от ударов) и сколько ещё ошеломлён
  arch?: boolean;                             // Дрон 17.10 (2): лучник
  boss?: boolean;                             // Дрон 27.10: Страж выхода
  lastD?: number; fleeT?: number;             // Дрон 07.11: Страж — прошлое расстояние до цели и сколько она уже убегает
}
interface DeadRec { until: number; goneAt: number; crown: number; x: number; z: number; bp?: number }
interface Slot { holder: pc.Entity; owner: number; skel?: CaveSkel; hrig?: HumanoidRig | null; body?: pc.Entity; beast?: BeastRig | null; mrig?: MorakRig }

export interface CaveMapInfo {
  G: number; open: Uint8Array; floor: number; floors: number;
  start: [number, number]; end: [number, number]; dragon: [number, number] | null;
  hero: [number, number]; fwd: [number, number];
  mobs: [number, number][]; bodies: [number, number][]; items: [number, number][];
}

export class Cave {
  active = false;
  floor = 0;
  private t1: pc.Vec3; private t2: pc.Vec3;
  private root: pc.Entity | null = null;
  private portal: pc.Entity | null = null;
  private flameMat: pc.StandardMaterial | null = null;
  private tex: pc.Texture | null = null;
  private G = 0;
  private open = new Uint8Array(0);
  private dist: Int16Array = new Int16Array(0);          // пути от входа
  private hf: Int16Array = new Int16Array(0);            // пути от клетки лорда
  private hCell = -1;
  private wf: Int16Array = new Int16Array(0); private wCell = -1;   // Дрон 20.10 (2): пути от клетки цели питомца (ходок, тело)
  private startC = 0; private endC = 0;
  private mobs: Mob[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private lastKill: Mob | null = null;   // CORPSE-SCR 11.11: последний убитый (сюда ляжет свиток)
  private lastKillAt = 0;
  private dead = new Map<string, DeadRec>();  // «этаж:моб» → когда воскреснет, тело и золото в нём
  private sparks: { e: pc.Entity; v: pc.Vec3; t: number }[] = [];
  private sparkMat: pc.StandardMaterial | null = null;
  private scanT = 0; private T = 0; private gen = 0;
  private destroyed = false;
  private halls: number[] = [];                          // центры залов этажа
  private solidC = -1;                                   // клетка под драконом: в неё не пройти
  private dragon: { e: pc.Entity; rig: DragonRig | null } | null = null;
  private dSnd: BasilGuardSnd | null = null; private dGrowlT = 4; private dFlapT = 0; private dFlaps = 0; private dIdleT = 12; private dRoars = 0;   // Олег 06.11 (2)
  private dSaid = 0;   // Дрон 02.11: что лорду уже сказали про Василиска (1 — бьёт в зале, 2 — не достаёт в проходе)
  private dAtkT = 0; private dRoarT = 0; private dHitT = 0; private dHits = 0; private dLunge = 0; private dFx = 0; private dFz = 1; private dHome: [number, number] = [0, 1];   // Олег 02.11: Василиск в бою
  private dX = 0; private dZ = 0; private dWx = 0; private dWz = 0; private dWT = 0; private dMove = false; private dLungeT = 0;   // Олег 06.11: Василиск ходит по залу (смещение от центра)
  private babies: { e: pc.Entity; rig: DragonRig | null; x: number; z: number; y: number; ty: number; fx: number; fz: number; tx: number; tz: number; t: number; air: number; fly: boolean; sp: number; stolen?: boolean }[] = [];
  private items: { id: string; label: string; x: number; z: number; e: pc.Entity }[] = [];
  private taken = new Set<string>();                     // «этаж:вещь» — взяты за этот заход в пещеру

  private cycleEnd = 0;   // Дрон 04.11 (2): когда обновится пещера этого игрока (3 ч от входа)
  private nextRefresh(now = Date.now()): number {
    if (!(this.cycleEnd > now)) {   // прошлый отсчёт истёк — пещера обнуляется, новый отсчёт с этой минуты
      this.cycleEnd = now + CAVE_REFRESH; this.dead.clear(); this.saveDead();
      try { localStorage.setItem(CAVE_SINCE_KEY, String(this.cycleEnd)); } catch { /* */ }
    }
    return this.cycleEnd;
  }
  /** Дрон 13.11 (Артур): мс до обновления пещеры этого игрока; 0 — отсчёт не идёт, войдёт в свежую. */
  refreshLeft(now = Date.now()): number { return this.cycleEnd > now ? this.cycleEnd - now : 0; }
  private loadDead(): void {
    try { this.cycleEnd = Number(localStorage.getItem(CAVE_SINCE_KEY)) || 0; } catch { /* */ }
    try {
      const o = JSON.parse(localStorage.getItem(CAVE_DEAD_KEY) || '{}') as Record<string, Partial<DeadRec> & { goneAt?: number | null }>;
      const now = Date.now();
      for (const [k, r] of Object.entries(o || {})) {
        if (!r || !(Math.max(Number(r.until) || 0, r.goneAt == null ? Infinity : Number(r.goneAt)) > now)) continue;
        this.dead.set(k, { until: Math.min(Number(r.until) || 0, now + RESPAWN * 1000), goneAt: r.goneAt == null ? Infinity : Number(r.goneAt), crown: Number(r.crown ?? (r as { gold?: unknown }).gold) || 0, x: Number(r.x) || 0, z: Number(r.z) || 0 });
      }
    } catch { /* */ }
    if (!this.cycleEnd) for (const r of this.dead.values()) if (r.until > this.cycleEnd) this.cycleEnd = r.until;   // старые записи (общее окно 3 ч) — дожить до их срока
  }
  private saveDead(): void {
    const now = Date.now(), o: Record<string, DeadRec> = {};
    for (const [k, r] of this.dead) if (r.until > now || r.goneAt > now) o[k] = r;   // Infinity в JSON станет null — при чтении снова Infinity
    try { localStorage.setItem(CAVE_DEAD_KEY, JSON.stringify(o)); } catch { /* */ }
  }

  constructor(private host: CaveHost, readonly center: pc.Vec3) {
    this.loadDead();
    this.center = center.clone().normalize();
    let a = new pc.Vec3(0, 1, 0).sub(this.center.clone().mulScalar(this.center.y));
    if (a.lengthSq() < 1e-4) a = new pc.Vec3(1, 0, 0).sub(this.center.clone().mulScalar(this.center.x));
    this.t1 = a.normalize();
    this.t2 = new pc.Vec3().cross(this.center, this.t1).normalize();
    host.app.assets.loadFromUrl('assets/textures/rock/color.jpg', 'texture', (err, asset) => {
      if (err || !asset?.resource || this.destroyed) return;
      const tex = asset.resource as pc.Texture;
      tex.addressU = pc.ADDRESS_REPEAT; tex.addressV = pc.ADDRESS_REPEAT;
      this.tex = tex;
      this.applyTex();
    });
  }

  // ——— геометрия: локальные метры (x вдоль t1, z вдоль t2) ↔ направление на шаре ———
  private dirOf(x: number, z: number): pc.Vec3 {
    const R = this.host.R, c = this.center, a = this.t1, b = this.t2;
    return new pc.Vec3(c.x + (a.x * x + b.x * z) / R, c.y + (a.y * x + b.y * z) / R, c.z + (a.z * x + b.z * z) / R).normalize();
  }
  private localOf(d: pc.Vec3): [number, number] {
    const k = this.host.R / Math.max(1e-6, d.dot(this.center));
    return [d.dot(this.t1) * k, d.dot(this.t2) * k];
  }
  private pos(x: number, z: number, lift = 0): pc.Vec3 { return this.dirOf(x, z).mulScalar(this.host.R + lift); }
  private fwdOf(fx: number, fz: number): pc.Vec3 { return new pc.Vec3(this.t1.x * fx + this.t2.x * fz, this.t1.y * fx + this.t2.y * fz, this.t1.z * fx + this.t2.z * fz); }
  private cx(i: number): number { return (i - (this.G - 1) / 2) * CELL; }
  private cellAt(x: number, z: number): number {
    const i = Math.floor(x / CELL + this.G / 2), j = Math.floor(z / CELL + this.G / 2);
    return i < 0 || j < 0 || i >= this.G || j >= this.G ? -1 : j * this.G + i;
  }
  private isOpen(x: number, z: number): boolean { const c = this.cellAt(x, z); return c >= 0 && this.open[c] === 1; }   // Олег 06.11: центр зала Василиска больше не камень
  /** Дрон 15.10: телу радиуса r есть место (все углы его квадрата в открытых клетках). */
  private roomy(x: number, z: number, r: number): boolean {
    return this.isOpen(x - r, z - r) && this.isOpen(x + r, z - r) && this.isOpen(x - r, z + r) && this.isOpen(x + r, z + r);
  }
  /** Шаг тела радиуса r из (x0,z0) в (x1,z1): с запасом от стен; кто уже прижат к стене — пускаем только прочь от неё (к центру клетки). */
  private canStep(x0: number, z0: number, x1: number, z1: number, r: number): boolean {
    if (this.roomy(x1, z1, r)) return true;
    if (!this.isOpen(x1, z1) || this.roomy(x0, z0, r)) return false;
    const c = this.cellAt(x0, z0);
    if (c < 0) return false;
    const cx = this.cx(c % this.G), cz = this.cx(Math.floor(c / this.G));
    return Math.hypot(x1 - cx, z1 - cz) < Math.hypot(x0 - cx, z0 - cz);
  }
  private mobR(): number { return MOB_R[FLOORS[this.floor]?.kind ?? ''] ?? 1.2; }
  private mobPos(m: Mob, lift = 0): pc.Vec3 { return this.pos(m.x, m.z, lift); }

  /** Стена пещеры: лорду в точку d нельзя. */
  blocked(d: pc.Vec3): boolean {
    if (!this.active) return false;
    const [x, z] = this.localOf(d), m = 0.7;
    if (this.dragon && this.solidC >= 0) {   // Олег 06.11: сквозь тело Василиска не пройти (изнутри — только прочь)
      const G = this.G, bx = this.cx(this.solidC % G) + this.dX, bz = this.cx(Math.floor(this.solidC / G)) + this.dZ, nd = Math.hypot(x - bx, z - bz);
      if (nd < DRAGON_BODY) { const [h0, h1] = this.localOf(this.host.heroDir()); if (nd <= Math.hypot(h0 - bx, h1 - bz)) return true; }
    }
    return !(this.isOpen(x - m, z - m) && this.isOpen(x + m, z - m) && this.isOpen(x - m, z + m) && this.isOpen(x + m, z + m));
  }
  /** Точка внутри камня (стрела воткнулась). */
  solid(p: pc.Vec3): boolean {
    if (!this.active) return false;
    const [x, z] = this.localOf(p.clone().normalize());
    return !this.isOpen(x, z) || p.length() > this.host.R + WALL_H;
  }

  // ——— спутник лорда (лошадь): ходит по тем же коридорам ———
  /** Точка в открытой клетке (не в камне). */
  openAt(d: pc.Vec3): boolean { const [x, z] = this.localOf(d); return this.isOpen(x, z); }
  /** Дрон 15.10: лошади можно шагнуть из from в to, не влезая корпусом в стену. */
  roomAt(from: pc.Vec3, to: pc.Vec3): boolean { const [x0, z0] = this.localOf(from), [x1, z1] = this.localOf(to); return this.canStep(x0, z0, x1, z1, HORSE_R); }
  /** Дрон 15.10: шаг лошади с поворотом коридора — упёрлась боком в угол, скользит вдоль стены (как мобы); null — шагнуть некуда. */
  slideAt(from: pc.Vec3, to: pc.Vec3): pc.Vec3 | null {
    const [x0, z0] = this.localOf(from), [x1, z1] = this.localOf(to);
    if (this.canStep(x0, z0, x1, z1, HORSE_R)) return to;
    if (this.canStep(x0, z0, x1, z0, HORSE_R)) return this.dirOf(x1, z0);
    if (this.canStep(x0, z0, x0, z1, HORSE_R)) return this.dirOf(x0, z1);
    // Дрон 20.10: зажата в углу — отходит к середине своей клетки, оттуда проход свободен
    const c = this.cellAt(x0, z0), st = Math.hypot(x1 - x0, z1 - z0);
    if (c >= 0 && st > 1e-4) {
      const cx = this.cx(c % this.G), cz = this.cx(Math.floor(c / this.G)), l = Math.hypot(cx - x0, cz - z0);
      if (l > 1e-3) { const k = Math.min(1, st / l), nx = x0 + (cx - x0) * k, nz = z0 + (cz - z0) * k; if (this.canStep(x0, z0, nx, nz, HORSE_R)) return this.dirOf(nx, nz); }
    }
    return null;
  }
  /** Сколько клеток пути от точки до лорда (−1 — пути нет / точка в камне). */
  pathLen(d: pc.Vec3): number {
    const [x, z] = this.localOf(d), c = this.cellAt(x, z);
    return c >= 0 && this.open[c] && this.hf.length ? this.hf[c]! : -1;
  }
  /** Куда шагнуть из точки, чтобы прийти к лорду коридором: центр соседней клетки; null — лорд рядом, идти напрямик. */
  wayToHero(d: pc.Vec3): pc.Vec3 | null {
    const G = this.G, [x, z] = this.localOf(d), c = this.cellAt(x, z);
    if (c < 0 || !this.hf.length || this.hf[c]! <= 1) return null;
    let best = -1, bd = this.hf[c]!;
    for (const n of [c - 1, c + 1, c - G, c + G]) if (n >= 0 && n < G * G && this.open[n] && this.hf[n]! >= 0 && this.hf[n]! < bd) { bd = this.hf[n]!; best = n; }
    return best < 0 ? null : this.dirOf(this.cx(best % G), this.cx(Math.floor(best / G)));
  }

  /** Дрон 20.10 (2): куда шагнуть из точки, чтобы прийти коридором к точке to: центр соседней клетки; null — цель в той же или соседней клетке. */
  wayTo(from: pc.Vec3, to: pc.Vec3): pc.Vec3 | null {
    const G = this.G, [x, z] = this.localOf(from), c = this.cellAt(x, z), [tx, tz] = this.localOf(to), t = this.cellAt(tx, tz);
    if (c < 0 || t < 0 || c === t || !this.open[c] || !this.open[t] || t === this.solidC) return null;
    if (t !== this.wCell || this.wf.length !== G * G) { this.wCell = t; this.wf = this.bfs(t); }
    const f = this.wf;
    if (f[c]! <= 1) return null;
    let best = -1, bd = f[c]!;
    for (const n of [c - 1, c + 1, c - G, c + G]) if (n >= 0 && n < G * G && this.open[n] && f[n]! >= 0 && f[n]! < bd) { bd = f[n]!; best = n; }
    return best < 0 ? null : this.dirOf(this.cx(best % G), this.cx(Math.floor(best / G)));
  }

  private bfs(from: number): Int16Array {
    const G = this.G, out = new Int16Array(G * G).fill(-1), q = [from];
    out[from] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h]!, d = out[c]! + 1, i = c % G;
      for (const n of [i > 0 ? c - 1 : -1, i < G - 1 ? c + 1 : -1, c - G, c + G]) {
        if (n < 0 || n >= G * G || !this.open[n] || n === this.solidC || out[n]! >= 0) continue;
        out[n] = d; q.push(n);
      }
    }
    return out;
  }

  /** Лабиринт этажа: извилистый ход с ответвлениями и несколькими обходными проходами. Один и тот же у всех. */
  private carve(def: FloorDef): void {
    let s = def.seed;
    const R = (): number => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const N = def.n, G = (this.G = N * 2 + 1);
    this.open = new Uint8Array(G * G);
    this.halls = []; this.solidC = -1;
    const cell = (a: number, b: number): number => (b * 2 + 1) * G + a * 2 + 1;
    const seen = new Uint8Array(N * N), st: [number, number][] = [[0, 0]];
    seen[0] = 1; this.open[cell(0, 0)] = 1;
    while (st.length) {
      const [a, b] = st[st.length - 1]!;
      const nb = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([da, db]) => {
        const x = a + da, y = b + db;
        return x >= 0 && y >= 0 && x < N && y < N && !seen[y * N + x];
      });
      if (!nb.length) { st.pop(); continue; }
      const [da, db] = nb[Math.floor(R() * nb.length)]!;
      seen[(b + db) * N + a + da] = 1;
      this.open[cell(a, b) + da + db * G] = 1;
      this.open[cell(a + da, b + db)] = 1;
      st.push([a + da, b + db]);
    }
    // обходные проходы — «разные проходы», не один коридор
    for (let k = 0, made = 0; k < 200 && made < N; k++) {
      const a = Math.floor(R() * N), b = Math.floor(R() * N), hor = R() < 0.5;
      if (hor ? a >= N - 1 : b >= N - 1) continue;
      const w = cell(a, b) + (hor ? 1 : G);
      if (this.open[w]) continue;
      this.open[w] = 1; made++;
    }
    // залы: вокруг нескольких узлов в глубине камень вынут целиком (3×3 клетки) — свод там высокий
    for (let k = 0, made = 0; k < 40 && made < CHAMBERS && N >= 5; k++) {
      const a = 1 + Math.floor(R() * (N - 2)), b = 1 + Math.floor(R() * (N - 2));
      if (a + b < 3) continue;   // не у самого входа
      const c = cell(a, b);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) this.open[c + di + dj * G] = 1;
      this.halls.push(c);
      made++;
    }
    this.startC = cell(0, 0);
    this.dist = this.bfs(this.startC);
    let far = this.startC;
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { const c = cell(a, b); if (this.dist[c]! > this.dist[far]!) far = c; }
    this.endC = far;
    // Олег 14.10: дракон — в зале, где нет ни входа, ни портала; выбираем зал с самым высоким сводом (вид хода «каньон»)
    if (this.floor === DRAGON_FLOOR) {
      const sd = (def.seed & 255) * 0.37;
      const kind = (c: number): number => sm(0.5 + 0.9 * vnoise(this.cx(c % G) * 0.04 + sd, 3.1, this.cx(Math.floor(c / G)) * 0.04));
      const near = (c: number, o: number): boolean => Math.abs((c % G) - (o % G)) <= 1 && Math.abs(Math.floor(c / G) - Math.floor(o / G)) <= 1;
      const ok = this.halls.filter((c) => !near(c, this.startC) && !near(c, this.endC)).sort((p, q) => kind(q) - kind(p));
      if (ok.length) this.solidC = ok[0]!;
    }
    // мобы — на узлах, по мере удаления от входа уровень растёт; двое последних — у портала
    const maxD = Math.max(1, this.dist[far]!);
    const nodes: number[] = [];
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { const c = cell(a, b); if (this.dist[c]! >= 4 && c !== far && c !== this.solidC) nodes.push(c); }
    nodes.sort((p, q) => this.dist[p]! - this.dist[q]! || p - q);
    const picks: number[] = [];
    const cnt = Math.min(def.mobs, nodes.length);
    for (let k = 0; k < cnt; k++) picks.push(nodes[Math.min(nodes.length - 1, Math.round((k + 0.5) * nodes.length / cnt - 0.5))]!);
    const lerp = (r: [number, number], f: number): number => r[0] + (r[1] - r[0]) * f;
    const minD = picks.length ? this.dist[picks[0]!]! : 0;
    this.mobs = [...new Set(picks)].map((c, i) => {
      const f = Math.max(0, Math.min(1, (this.dist[c]! - minD) / Math.max(1, maxD - minD)));   // ближние ко входу — младший уровень, у портала — старший
      const lvl = Math.min(CAVE_LVL_MAX, Math.round(lerp(def.lvl, f))), lf =   /* LVL35-2411: статы и золото — по уровню после потолка */ def.lvl[1] > def.lvl[0] ? (lvl - def.lvl[0]) / (def.lvl[1] - def.lvl[0]) : 1;
      const x = this.cx(c % G) + (R() - 0.5) * 2, z = this.cx(Math.floor(c / G)) + (R() - 0.5) * 2, a = R() * Math.PI * 2;
      const arch = ARCH_ON && def.kind === 'skel' && i % 2 === 1;   // Дрон 17.10 (2)
      const hp = Math.round(lerp(def.hp, lf) * (arch ? 0.65 : 1) * 2 * (def.kind === 'morak' ? CAVE_MORAK_HP_K : 1));   // Дрон 17.10 (3): жизни монстров ×2   // CAVE-MHP3 (Дрон 28.11): Мораки пещеры ×3
      return { i, px: x, pz: z, x, z, fx: Math.cos(a), fz: Math.sin(a), lvl, maxHp: hp, hp, atk: Math.round(lerp(def.atk, lf) * (arch ? 0.8 : 1)), def: Math.round(lerp(def.def, lf) * (arch ? 0.6 : 1)),
        sc: lerp(def.sc, lf), mode: 'idle' as Mode, t: 0, speed: 0, swingT: 0, hitDone: false, recT: 0, home: this.bfs(c), slot: -1, hitAt: 0, foe: false, loot: 0, goneAt: 0, flinch: 0, kx: 0, kz: 0, arch };
    });
    // Дрон 27.10: Страж выхода — в проходе перед порталом домой (соседняя с порталом клетка, ближняя ко входу), мордой ко входу
    if (BOSS_ON && this.floor === FLOORS.length - 1) {
      let bc = -1;
      for (const n of [far - 1, far + 1, far - G, far + G]) if (this.open[n] && this.dist[n]! >= 0 && (bc < 0 || this.dist[n]! < this.dist[bc]!)) bc = n;
      if (bc >= 0) {
        const x = this.cx(bc % G), z = this.cx(Math.floor(bc / G)), l = Math.hypot(x - this.cx(far % G), z - this.cx(Math.floor(far / G))) || 1;
        this.mobs.push({ i: this.mobs.length, px: x, pz: z, x, z, fx: (x - this.cx(far % G)) / l, fz: (z - this.cx(Math.floor(far / G))) / l, lvl: BOSS_LVL, maxHp: BOSS_HP, hp: BOSS_HP, atk: BOSS_ATK, def: BOSS_DEF,
          sc: BOSS_SC, mode: 'idle', t: 0, speed: 0, swingT: 0, hitDone: false, recT: 0, home: this.bfs(bc), slot: -1, hitAt: 0, foe: false, loot: 0, goneAt: 0, flinch: 0, kx: 0, kz: 0, boss: true });
      }
    }
    const now = Date.now();
    for (const m of this.mobs) {
      const r = this.dead.get(this.floor + ':' + m.i);
      if (!r || Math.max(r.until, r.goneAt) <= now) continue;
      m.mode = 'dead'; m.hp = 0; m.t = 99; m.x = r.x; m.z = r.z; m.loot = r.crown; m.bp = r.bp || 0; m.goneAt = r.goneAt;   // тело лежит там, где пал
    }
  }

  private applyTex(): void {
    if (!this.root || !this.tex) return;
    for (const c of this.root.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
      const mt = mi.material as pc.StandardMaterial;
      if (mt.name !== 'kw-cave-rock') continue;
      mt.emissiveMap = this.tex; mt.update();
    }
  }

  /** Один меш этажа: пол, стены и свод лицом внутрь коридоров: камера за стеной или над сводом видит коридор «в разрезе». Свет факелов — в цветах вершин. */
  private build(def: FloorDef): void {
    const app = this.host.app, G = this.G, R = this.host.R;
    const root = new pc.Entity('kw-cave', app);
    const origin = this.center.clone().mulScalar(R);
    root.setPosition(origin);
    // факелы — на каждом втором узле, у стены
    const torches: [number, number, number, number][] = [];   // x, z, nx, nz (от стены)
    for (let j = 1; j < G; j += 2) for (let i = 1; i < G; i += 2) {
      const c = j * G + i;
      if (!this.open[c] || ((i + j) / 2) % 2 !== 0 && c !== this.startC && c !== this.endC) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (this.open[c + di + dj * G]) continue;
        torches.push([this.cx(i) + di * (CELL / 2 - 0.25), this.cx(j) + dj * (CELL / 2 - 0.25), -di, -dj]);
        break;
      }
    }
    const P: number[] = [], C: number[] = [], U: number[] = [], I: number[] = [];
    const sd = (def.seed & 255) * 0.37;
    // расстояние от точки до ближайшего камня (0 — у стены, до 6 м — середина зала): по нему свод выгибается аркой
    const dw = (x: number, z: number): number => {
      const ci = Math.floor(x / CELL + G / 2), cj = Math.floor(z / CELL + G / 2);
      let best = 6;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = ci + di, j = cj + dj;
        if (i >= 0 && j >= 0 && i < G && j < G && this.open[j * G + i]) continue;
        const x0 = (i - G / 2) * CELL, z0 = (j - G / 2) * CELL;
        const ex = x < x0 ? x0 - x : x > x0 + CELL ? x - x0 - CELL : 0, ez = z < z0 ? z0 - z : z > z0 + CELL ? z - z0 - CELL : 0;
        const d = Math.hypot(ex, ez);
        if (d < best) best = d;
      }
      return best;
    };
    // вид хода: 0 — низкая округлая труба, 1 — высокий каньон; плавно меняется по пещере
    const kind = (x: number, z: number): number => sm(0.5 + 0.9 * vnoise(x * 0.04 + sd, 3.1, z * 0.04));
    const floorY = (x: number, z: number, d: number): number => 0.24 * (1 - sm(d / 1.3)) + 0.05 * Math.abs(vnoise(x * 0.6, 9.3 + sd, z * 0.6));
    const ceilY = (x: number, z: number, d: number): number => {
      const k = kind(x, z), low = 3.3 + 0.5 * vnoise(x * 0.21, 5.5 + sd, z * 0.21);
      const high = 4.1 + 5.4 * k * k + 0.13 * d * d;
      return low + (high - low) * sm(d / 3.2) + 0.45 * vnoise(x * 0.55, 7.7 + sd, z * 0.55);
    };
    /** Ровная коробка коридора → неровный камень: высота по своду/полу, стены гуляют в стороны. Одна функция для всех граней — швов нет. */
    const warp = (x: number, y: number, z: number): [number, number, number] => {
      const d = dw(x, z), f = floorY(x, z, d), c = ceilY(x, z, d), yy = f + (c - f) * (y / WALL_H);
      const a = ROUGH * (0.55 + 0.45 * kind(x, z));
      return [x + a * vnoise(x * 0.33, yy * 0.42 + sd, z * 0.33), yy, z + a * vnoise(x * 0.33 + 41.3, yy * 0.42 + sd, z * 0.33 + 17.9)];
    };
    const torches0 = torches.map((tc) => { const w = warp(tc[0] - tc[2] * 0.25, WALL_H * 0.42, tc[1] - tc[3] * 0.25); return [w[0] + tc[2] * 0.22, w[2] + tc[3] * 0.22, tc[2], tc[3]] as [number, number, number, number]; });
    torches.length = 0; torches.push(...torches0);   // факел стоит у неровной стены, а не у бывшей плоскости
    // кристаллы — в тупиках: холодный свет издалека манит заглянуть
    const crystals: [number, number][] = [];
    for (let j = 1; j < G; j += 2) for (let i = 1; i < G; i += 2) {
      const c = j * G + i;
      if (!this.open[c] || c === this.startC || c === this.endC) continue;
      let n = 0, wi = 0, wj = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { if (this.open[c + di + dj * G]) n++; else { wi = di; wj = dj; } }
      if (n === 1) crystals.push([this.cx(i) + wi * (CELL / 2 - 1.1), this.cx(j) + wj * (CELL / 2 - 1.1)]);
    }
    const light = (x: number, y: number, z: number): [number, number, number] => {
      let w = 0, q = 0;
      for (const tc of torches) {
        const dx = x - tc[0], dz = z - tc[1], dy = y - 2.6, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 500) w += 1.7 / (1 + d2 / 22);
      }
      for (const cr of crystals) {
        const dx = x - cr[0], dz = z - cr[1], dy = y - 0.8, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 260) q += 1.1 / (1 + d2 / 9);
      }
      w = Math.min(1.5, w); q = Math.min(1.2, q);
      // камень неоднороден: тёмные и светлые пласты, потёки
      const b = 0.2, n = (0.92 + 0.16 * Math.abs(Math.sin(x * 12.9898 + z * 78.233 + y * 37.7))) * (0.82 + 0.26 * vnoise(x * 0.16, y * 0.9 + sd, z * 0.16));
      return [(b * def.tint[0] + w * 1.0 + q * 0.2) * n, (b * def.tint[1] + w * 0.62 + q * 0.75) * n, (b * def.tint[2] + w * 0.34 + q * 0.95) * n];
    };
    /** Вершина в готовых координатах (после warp). k — множитель яркости; glow — светится сама (кристалл). */
    const vertW = (x: number, y: number, z: number, u: number, v: number, k = 1, glow: [number, number, number] | null = null): number => {
      const p = this.pos(x, z, y).sub(origin);
      P.push(p.x, p.y, p.z); U.push(u, v);
      const l = glow ?? light(x, y, z);
      C.push(Math.min(255, l[0] * k * 255) | 0, Math.min(255, l[1] * k * 255) | 0, Math.min(255, l[2] * k * 255) | 0, 255);
      return P.length / 3 - 1;
    };
    const vert = (x: number, y: number, z: number, u: number, v: number): number => { const w = warp(x, y, z); return vertW(w[0], w[1], w[2], u, v); };
    /** Конус (сталактит, сталагмит, кристалл): основание в (bx,by,bz) радиуса r, остриё в (tx,ty,tz). Видно с обеих сторон. */
    const cone = (bx: number, by: number, bz: number, tx: number, ty: number, tz: number, r: number, k: number, glow: [number, number, number] | null = null): void => {
      const S = 6, base = P.length / 3, len = Math.hypot(tx - bx, ty - by, tz - bz);
      for (let s = 0; s < S; s++) { const a = s / S * Math.PI * 2; vertW(bx + Math.cos(a) * r, by, bz + Math.sin(a) * r * 0.85, s * 0.35, by * 0.22, k, glow); }
      const tip = vertW(tx, ty, tz, 1, by * 0.22 + len * 0.22, k * 1.15, glow);
      for (let s = 0; s < S; s++) { const a = base + s, b = base + (s + 1) % S; I.push(a, b, tip, b, a, tip); }
    };
    /** Сетка SUB×SUB: точка = o + a·u + b·v; порядок вершин задаёт лицевую сторону. */
    const grid = (o: number[], a: number[], b: number[], uv: (x: number, y: number, z: number) => [number, number], k = 1): void => {
      const base = P.length / 3;
      for (let q = 0; q <= SUB; q++) for (let r = 0; r <= SUB; r++) {
        const x = o[0]! + a[0]! * r / SUB + b[0]! * q / SUB, y = o[1]! + a[1]! * r / SUB + b[1]! * q / SUB, z = o[2]! + a[2]! * r / SUB + b[2]! * q / SUB;
        const [u, v] = uv(x, y, z);
        const id = vert(x, y, z, u, v);
        if (k !== 1) { C[id * 4] = C[id * 4]! * k; C[id * 4 + 1] = C[id * 4 + 1]! * k; C[id * 4 + 2] = C[id * 4 + 2]! * k; }
      }
      for (let q = 0; q < SUB; q++) for (let r = 0; r < SUB; r++) {
        const i0 = base + q * (SUB + 1) + r, i1 = i0 + 1, i2 = i0 + SUB + 1, i3 = i2 + 1;
        I.push(i0, i2, i1, i1, i2, i3);   // базис (t1, центр, t2) левый — обход обратный
      }
    };
    const TS = 0.22;   // плитка текстуры на метр
    const h = CELL / 2;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const c = j * G + i, x = this.cx(i), z = this.cx(j);
      if (!this.open[c]) continue;
      // пол (лицом вверх) и свод (лицом вниз)
      grid([x - h, 0, z - h], [0, 0, CELL], [CELL, 0, 0], (X, _Y, Z) => [X * TS, Z * TS], 0.8);
      grid([x - h, WALL_H, z - h], [CELL, 0, 0], [0, 0, CELL], (X, _Y, Z) => [X * TS, Z * TS], 0.55);
      // стены — там, где сосед камень; лицом в коридор
      if (i === 0 || !this.open[c - 1]) grid([x - h, 0, z - h], [0, WALL_H, 0], [0, 0, CELL], (_X, Y, Z) => [Z * TS, Y * TS]);
      if (i === G - 1 || !this.open[c + 1]) grid([x + h, 0, z - h], [0, 0, CELL], [0, WALL_H, 0], (_X, Y, Z) => [Z * TS, Y * TS]);
      if (j === 0 || !this.open[c - G]) grid([x - h, 0, z - h], [CELL, 0, 0], [0, WALL_H, 0], (X, Y) => [X * TS, Y * TS]);
      if (j === G - 1 || !this.open[c + G]) grid([x - h, 0, z + h], [0, WALL_H, 0], [CELL, 0, 0], (X, Y) => [X * TS, Y * TS]);
    }
    // натёки: сталактиты со свода (над проходом — короткие, у стен — длинные), сталагмиты и колонны только у стен, чтобы не мешать идти
    let ds = def.seed ^ 0x57a1ac;
    const Rn = (): number => { ds = (ds * 1103515245 + 12345) & 0x7fffffff; return ds / 0x7fffffff; };
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      if (!this.open[j * G + i]) continue;
      const cxm = this.cx(i), czm = this.cx(j);
      for (let n = 0; n < 7; n++) {
        const rx = cxm + (Rn() - 0.5) * CELL, rz = czm + (Rn() - 0.5) * CELL, r1 = Rn(), r2 = Rn(), r3 = Rn();
        const d = dw(rx, rz);
        const top = warp(rx, WALL_H, rz), bot = warp(rx, 0, rz), room = top[1] - bot[1];
        const wet = 1.05 + 0.25 * r3;   // натёки светлее камня
        if (d < 1.15 && r1 < 0.22 && room < 6.5) {
          // колонна: сталактит и сталагмит срослись
          const mid = bot[1] + room * (0.4 + 0.2 * r2), rr = 0.22 + 0.2 * r3;
          cone(top[0], top[1] + 0.2, top[2], top[0], mid - 0.5, top[2], rr, wet);
          cone(bot[0], bot[1] - 0.1, bot[2], bot[0], mid + 0.5, bot[2], rr * 1.25, wet);
        } else if (r1 < 0.72) {
          const maxL = d < 0.9 ? room - 1.2 : room - 3.0;   // над проходом — не ниже трёх метров от пола
          const len = Math.min(maxL, 0.35 + r2 * r2 * 2.6);
          if (len > 0.3) cone(top[0], top[1] + 0.2, top[2], top[0] + (r3 - 0.5) * 0.12, top[1] - len, top[2], 0.07 + len * 0.11, wet);
        } else if (d < 0.85 && d > 0.1) {
          const len = 0.3 + r2 * 1.3;
          cone(bot[0], bot[1] - 0.1, bot[2], bot[0], bot[1] + len, bot[2], 0.12 + len * 0.16, wet);
        }
      }
    }
    // кристаллы в тупиках: гроздь светящихся игл у стены
    for (const cr of crystals) {
      const g0 = warp(cr[0], 0, cr[1]);
      for (let n = 0; n < 6; n++) {
        const a = Rn() * Math.PI * 2, rr = Rn() * 0.7, len = 0.5 + Rn() * 1.1, lean = 0.5 * Rn();
        const bx = g0[0] + Math.cos(a) * rr, bz = g0[2] + Math.sin(a) * rr;
        cone(bx, g0[1] - 0.05, bz, bx + Math.cos(a) * len * lean, g0[1] + len, bz + Math.sin(a) * len * lean, 0.09 + len * 0.07, 1, [0.35, 0.95, 1.0]);
      }
    }
    const dev = app.graphicsDevice;
    const rock = new pc.StandardMaterial();
    rock.name = 'kw-cave-rock';
    rock.useLighting = false; rock.diffuse = new pc.Color(0, 0, 0);
    rock.emissive = new pc.Color(1, 1, 1); rock.emissiveVertexColor = true;
    if (this.tex) rock.emissiveMap = this.tex;
    rock.update();
    const mesh = new pc.Mesh(dev);
    mesh.setPositions(P); mesh.setUvs(0, U); mesh.setColors32(C); mesh.setIndices(I);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const e = new pc.Entity('kw-cave-mesh', app);
    e.addComponent('render', { castShadows: false, receiveShadows: false });
    e.render!.meshInstances = [new pc.MeshInstance(mesh, rock)];
    root.addChild(e);
    const black = new pc.StandardMaterial();
    black.useLighting = false; black.useFog = false; black.diffuse = new pc.Color(0, 0, 0); black.emissive = new pc.Color(0, 0, 0);
    black.cull = pc.CULLFACE_NONE;
    black.update();
    // чёрная оболочка вокруг: снаружи пещеры ничего не видно (небо, облака, океан)
    const shell = new pc.Entity('kw-cave-shell', app);
    shell.addComponent('render', { type: 'sphere', castShadows: false, receiveShadows: false });
    shell.render!.meshInstances.forEach((mi) => { mi.material = black; });
    const sr = G * CELL * 0.75 + 45;
    shell.setLocalScale(sr * 2, sr * 2, sr * 2);
    root.addChild(shell);
    // факелы: рукоять + пламя (светится само; настоящий свет запечён в стены)
    const flame = (this.flameMat = new pc.StandardMaterial());
    flame.useLighting = false; flame.useFog = false; flame.diffuse = new pc.Color(0, 0, 0); flame.emissive = new pc.Color(1, 0.62, 0.2); flame.emissiveIntensity = 1.6;
    flame.update();
    const wood = new pc.StandardMaterial();
    wood.useLighting = false; wood.diffuse = new pc.Color(0, 0, 0); wood.emissive = new pc.Color(0.16, 0.1, 0.06); wood.update();
    const sconces: pc.Entity[] = [];
    for (const tc of torches) {
      const hld = new pc.Entity('kw-cave-torch', app);
      root.addChild(hld);
      hld.setPosition(this.pos(tc[0], tc[1], 1.9));
      this.host.orient(hld, this.dirOf(tc[0], tc[1]), 0, this.fwdOf(tc[2], tc[3]));
      const stick = new pc.Entity('s', app);
      stick.addComponent('render', { type: 'box', castShadows: false, receiveShadows: false });
      stick.render!.meshInstances.forEach((mi) => { mi.material = wood; });
      stick.setLocalScale(0.09, 0.7, 0.09); stick.setLocalPosition(0, 0, 0);
      hld.addChild(stick);
      const fl = new pc.Entity('f', app);
      fl.addComponent('render', { type: 'cone', castShadows: false, receiveShadows: false });
      fl.render!.meshInstances.forEach((mi) => { mi.material = flame; });
      fl.setLocalScale(0.24, 0.5, 0.24); fl.setLocalPosition(0, 0.6, 0);
      hld.addChild(fl);
      sconces.push(hld);
    }
    // Олег 12.10: факел на стенной скобе из набора подземелья (Meshy HpoA2z) вместо бруска с конусом. Лицо модели (+Z) — от стены.
    void this.host.loadGlb(DK_SCONCE).then((res) => {
      if (!res || !root.parent) return;
      for (const hld of sconces) {
        if (!hld.parent) continue;
        const e = res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        e.findComponents('render').forEach((c) => { for (const mi of (c as pc.RenderComponent).meshInstances) { const m = mi.material as pc.StandardMaterial; if (m.useFog) { m.useFog = false; m.update(); } } });
        for (const ch of hld.children.slice()) (ch as pc.Entity).destroy();
        e.setLocalPosition(0, -0.75, 0.1);
        hld.addChild(e);
      }
    });
    // портал в конце этажа
    const last = this.floor === FLOORS.length - 1;
    const col = last ? new pc.Color(1, 0.8, 0.25) : new pc.Color(0.45, 0.6, 1);
    const pm = new pc.StandardMaterial();
    pm.useLighting = false; pm.useFog = false; pm.diffuse = new pc.Color(0, 0, 0); pm.emissive = col; pm.emissiveIntensity = 1.8; pm.update();
    const pm2 = new pc.StandardMaterial();
    pm2.useLighting = false; pm2.useFog = false; pm2.diffuse = new pc.Color(0, 0, 0); pm2.emissive = col; pm2.emissiveIntensity = 0.9;
    pm2.opacity = 0.4; pm2.blendType = pc.BLEND_ADDITIVEALPHA; pm2.depthWrite = false; pm2.cull = pc.CULLFACE_NONE; pm2.update();
    const [ex, ez] = [this.cx(this.endC % G), this.cx(Math.floor(this.endC / G))];
    const portal = (this.portal = new pc.Entity('kw-cave-portal', app));
    root.addChild(portal);
    portal.setPosition(this.pos(ex, ez, 0));
    let pfx = 1, pfz = 0;
    for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) if (this.open[this.endC + di + dj * G]) { pfx = di; pfz = dj; break; }
    this.host.orient(portal, this.dirOf(ex, ez), 0, this.fwdOf(pfx, pfz));   // арка поперёк прохода
    // Олег 14.10: каменная арка вместо кольца из светящихся камней; материя — в её проёме
    void pm;
    const gen = this.gen;
    void this.host.loadGlb(PORTAL_URL).then((res) => {
      if (!res || gen !== this.gen || !portal.parent) return;
      const e = res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
      e.setLocalScale(PORTAL_SC, PORTAL_SC, PORTAL_SC); e.setLocalPosition(0, 0.95 * PORTAL_SC, 0);
      portal.addChild(e);
    });
    const disc = new pc.Entity('disc', app);
    disc.addComponent('render', { type: 'cylinder', castShadows: false, receiveShadows: false });
    disc.render!.meshInstances.forEach((mi) => { mi.material = pm2; });
    disc.setLocalScale(PORTAL_HOLE.w * PORTAL_SC, 0.02, PORTAL_HOLE.h * PORTAL_SC); disc.setLocalPosition(0, PORTAL_HOLE.y * PORTAL_SC, 0); disc.setLocalEulerAngles(90, 0, 0);
    portal.addChild(disc);
    // Олег 14.10: дракон в зале. Свод над ним меряем — если ниже 9 м, дракон чуть меньше, чтобы не торчал сквозь камень.
    if (this.solidC >= 0) {
      const sx = this.cx(this.solidC % G), sz = this.cx(Math.floor(this.solidC / G));
      let room = 99;
      for (let k = 0; k < 9; k++) {
        const a = k / 8 * Math.PI * 2, r = k === 8 ? 0 : 3.5, x = sx + Math.cos(a) * r, z = sz + Math.sin(a) * r, d = dw(x, z);
        room = Math.min(room, ceilY(x, z, d) - floorY(x, z, d) - 0.45);
      }
      const sc = Math.max(3, Math.min(DRAGON_H, room - 0.4)) / 1.7;
      const holder = new pc.Entity('kw-cave-dragon', app);
      root.addChild(holder);
      holder.setPosition(this.pos(sx, sz, 0.1));
      // мордой к входу в пещеру
      const sxs = this.cx(this.startC % G) - sx, szs = this.cx(Math.floor(this.startC / G)) - sz, sl = Math.hypot(sxs, szs) || 1;
      this.host.orient(holder, this.dirOf(sx, sz), 0, this.fwdOf(sxs / sl, szs / sl));
      this.dHome = [sxs / sl, szs / sl]; this.dFx = sxs / sl; this.dFz = szs / sl; this.dLunge = 0; this.dAtkT = 1; this.dHitT = 0;
      this.dX = 0; this.dZ = 0; this.dWx = this.dHome[0] * 2; this.dWz = this.dHome[1] * 2; this.dWT = 3; this.dMove = false; this.dLungeT = 0;
      this.buildBabies(root, sx, sz);
      const gen = this.gen;
      void this.host.loadGlb(DRAGON_URL).then((res) => {
        if (!res || gen !== this.gen || !holder.parent) return;
        const e = res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        // в темноте пещеры дракон светится своей текстурой, как Мораки
        for (const c of e.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
          const mt = (mi.material as pc.StandardMaterial).clone();
          mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(0.9, 0.85, 0.8); mt.emissiveIntensity = 0.35;
          mt.update();
          mi.material = mt;
        }
        e.setLocalScale(sc, sc, sc);
        holder.addChild(e);
        const rig = new DragonRig(e);
        this.dragon = { e: holder, rig: rig.valid ? rig : null };
      });
    }
    // Олег 14.10: вещи этажа — в тупике с кристаллами (средний по дальности от входа), висят над полом и медленно кружатся
    this.items = [];
    const ends: number[] = [];
    for (let j = 1; j < G; j += 2) for (let i = 1; i < G; i += 2) {
      const c = j * G + i;
      if (!this.open[c] || c === this.startC || c === this.endC) continue;
      let n = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (this.open[c + di + dj * G]) n++;
      if (n === 1) ends.push(c);
    }
    ends.sort((p, q) => this.dist[p]! - this.dist[q]! || p - q);
    const its = caveWpnLeft() ? [] : PICKUPS.filter((it) => it.floor === this.floor && !this.taken.has(this.floor + ':' + it.id));   // CAVE-WPN 27.11: раз в сутки
    its.forEach((it, k) => {
      const c = ends[Math.floor(ends.length * (k + 1) / (its.length + 1))];
      if (c === undefined) return;
      const x = this.cx(c % G), z = this.cx(Math.floor(c / G));
      const e = new pc.Entity('kw-cave-item', app);
      root.addChild(e);
      e.setPosition(this.pos(x, z, 1.1));
      this.host.orient(e, this.dirOf(x, z), 0, this.fwdOf(1, 0));
      this.items.push({ id: it.id, label: it.label, x, z, e });
      const gen = this.gen;
      void this.host.loadGlb(it.url).then((res) => {
        if (!res || gen !== this.gen || !e.parent) return;
        const m = res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        for (const rc of m.findComponents('render')) for (const mi of (rc as pc.RenderComponent).meshInstances || []) {
          const mt = (mi.material as pc.StandardMaterial).clone();
          mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(1, 0.92, 0.7); mt.emissiveIntensity = mt.diffuseMap ? 0.7 : 0.15;
          mt.update();
          mi.material = mt;
        }
        m.setLocalScale(it.sc, it.sc, it.sc); m.setLocalEulerAngles(it.rx, 0, 0);
        const spin = new pc.Entity('spin', app);
        spin.addChild(m);
        e.addChild(spin);
      });
    });
    // Олег 02.11: лопата кладоискателя — в углу зала Василиска, дальнем от входа (только тем, у кого сундук и нет лопаты)
    if (this.solidC >= 0 && this.host.wantShovel?.() && !this.taken.has(this.floor + ':shovel')) {
      const corners = [-G - 1, -G + 1, G - 1, G + 1].map((o) => this.solidC + o).filter((c) => this.open[c]);
      corners.sort((p, q) => this.dist[q]! - this.dist[p]!);
      const c = corners[0];
      if (c !== undefined) {
        const x = this.cx(c % G), z = this.cx(Math.floor(c / G));
        const e = new pc.Entity('kw-cave-item', app);
        root.addChild(e);
        e.setPosition(this.pos(x, z, 1.1));
        this.host.orient(e, this.dirOf(x, z), 0, this.fwdOf(1, 0));
        const wood = new pc.StandardMaterial(), iron = new pc.StandardMaterial();
        wood.diffuse = new pc.Color(0.5, 0.33, 0.16); wood.emissive = new pc.Color(0.3, 0.2, 0.1); wood.update();
        iron.diffuse = new pc.Color(0.62, 0.64, 0.68); iron.emissive = new pc.Color(0.45, 0.42, 0.36); iron.metalness = 0.6; iron.useMetalness = true; iron.gloss = 0.6; iron.update();
        const spin = new pc.Entity('spin', app);
        const part = (type: string, sx: number, sy: number, sz: number, y: number, mat: pc.StandardMaterial): void => {
          const q = new pc.Entity('kw-shovel-p', app);
          q.addComponent('render', { type, castShadows: false, receiveShadows: false });
          if (q.render) q.render.meshInstances.forEach((mi) => { mi.material = mat; });
          q.setLocalScale(sx, sy, sz); q.setLocalPosition(0, y, 0);
          spin.addChild(q);
        };
        part('cylinder', 0.08, 1.25, 0.08, 0.2, wood);   // черенок
        part('box', 0.36, 0.07, 0.07, 0.86, wood);       // рукоять
        part('box', 0.4, 0.46, 0.05, -0.62, iron);       // штык
        e.addChild(spin);
        this.items.push({ id: 'shovel', label: '🪏', x, z, e });
      }
    }
    app.root.addChild(root);
    this.root = root;
  }

  /** Олег 06.11: выводок малышей Василиска — позади большого, кто на полу, кто в воздухе. Модель одна на всех, у каждого свой скелет. */
  private buildBabies(root: pc.Entity, sx: number, sz: number): void {
    const app = this.host.app, gen = this.gen;
    this.babies = [];
    for (let i = 0; i < BABY_N; i++) {
      const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 5;
      const x = sx - this.dFx * 4 + Math.cos(a) * r * 0.6, z = sz - this.dFz * 4 + Math.sin(a) * r * 0.6;
      const fly = i % 2 === 1, e = new pc.Entity('kw-cave-baby', app);
      root.addChild(e);
      e.setPosition(this.pos(x, z, 0.05));
      this.babies.push({ e, rig: null, x, z, y: fly ? 2 + Math.random() * 3 : 0, ty: 0, fx: Math.cos(a), fz: Math.sin(a), tx: x, tz: z, t: Math.random() * 2, air: fly ? 1 : 0, fly, sp: 0.55 + Math.random() * 0.25 });
    }
    void this.host.loadGlb(BABY_URL).then((res) => {
      if (!res || gen !== this.gen) return;
      for (const b of this.babies) {
        if (!b.e.parent) continue;
        const m = res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        for (const c of m.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
          const mt = (mi.material as pc.StandardMaterial).clone();
          mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(0.9, 0.95, 1); mt.emissiveIntensity = 0.45;
          mt.update();
          mi.material = mt;
        }
        m.setLocalScale(b.sp, b.sp, b.sp);
        b.e.addChild(m);
        const rig = new DragonRig(m);
        b.rig = rig.valid ? rig : null;
      }
    });
  }

  /** Олег 06.11: малыши держатся за спиной Василиска: летают по залу и ползают, время от времени садятся и взлетают. */
  private babiesUpdate(dt: number, hx: number, hz: number): void {
    if (!this.babies.length || this.solidC < 0) return;
    const G = this.G, sx = this.cx(this.solidC % G), sz = this.cx(Math.floor(this.solidC / G));
    const near = Math.hypot(hx - sx, hz - sz) < SHOW_R && !this.host.mapMode();
    const px = sx + this.dX, pz = sz + this.dZ, bx = -this.dFx, bz = -this.dFz, lim = CELL * 1.5 - 1.2;
    for (const b of this.babies) {
      if (b.stolen) { if (b.e.enabled) b.e.enabled = false; continue; }   // Олег 17.11: украден
      if (b.e.enabled !== near) b.e.enabled = near;
      if (!near) continue;
      b.t -= dt;
      if (b.t <= 0 || Math.hypot(b.tx - b.x, b.tz - b.z) < 0.4) {   // новая точка позади большого
        b.t = 2.5 + Math.random() * 4;
        if (Math.random() < 0.2) b.fly = !b.fly;
        const back = 3.5 + Math.random() * 5, side = (Math.random() - 0.5) * 11;
        b.tx = Math.max(sx - lim, Math.min(sx + lim, px + bx * back - bz * side));
        b.tz = Math.max(sz - lim, Math.min(sz + lim, pz + bz * back + bx * side));
        b.ty = b.fly ? 1.8 + Math.random() * 3.8 : 0;
      }
      const dx = b.tx - b.x, dz = b.tz - b.z, l = Math.hypot(dx, dz), sp = b.fly ? 3.4 : 1.6, moving = l > 0.4;
      if (moving) {
        const st = Math.min(l, sp * dt);
        b.x += dx / l * st; b.z += dz / l * st;
        const k = Math.min(1, dt * 5);
        b.fx += (dx / l - b.fx) * k; b.fz += (dz / l - b.fz) * k;
        const fl = Math.hypot(b.fx, b.fz) || 1; b.fx /= fl; b.fz /= fl;
      }
      b.air += ((b.fly ? 1 : 0) - b.air) * Math.min(1, dt * 1.5);
      b.y += (b.ty * b.air - b.y) * Math.min(1, dt * 1.8);
      const bob = b.air * Math.sin(this.T * 3.1 + b.sp * 40) * 0.25;
      b.e.setPosition(this.pos(b.x, b.z, 0.05 + b.y + bob));
      this.host.orient(b.e, this.dirOf(b.x, b.z), 0, this.fwdOf(b.fx, b.fz));
      b.rig?.update(dt, moving, -1, 0.2 + 1.1 * b.air, b.air, 1 - b.air, b.air);
    }
  }

  private clear(): void {
    this.gen++;
    for (const s of this.pool) { try { s.holder.destroy(); } catch { /* */ } }
    this.pool = []; this.res = null; this.sparks = []; this.sparkMat = null;
    for (const m of this.mobs) m.slot = -1;
    if (this.root) {
      for (const c of this.root.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
        if (mi.mesh && /^kw-cave-mesh$/.test(mi.node?.name ?? '')) { try { mi.mesh.destroy(); } catch { /* */ } }
      }
      try { this.root.destroy(); } catch { /* */ }
    }
    this.root = null; this.portal = null; this.flameMat = null;
    this.dragon = null; this.items = []; this.babies = [];
    this.dSnd?.destroy(); this.dSnd = null; this.dFlaps = 0;
  }

  private goFloor(f: number): void {
    this.clear();
    this.floor = f;
    const def = FLOORS[f]!;
    this.carve(def);
    this.build(def);
    this.hCell = -1; this.scanT = 0;
    if (def.kind !== 'skel') {
      const gen = this.gen;
      void this.host.loadGlb(def.kind === 'wolf' ? WOLF_URL : MORAK_URL).then((res) => { if (res && !this.destroyed && gen === this.gen) this.res = res; });
    }
    // вход: лицом в первый открытый проход
    const G = this.G, c = this.startC;
    let fx = 1, fz = 0;
    for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) if (this.open[c + di + dj * G]) { fx = di; fz = dj; break; }
    const x = this.cx(c % G), z = this.cx(Math.floor(c / G));
    this.host.place(this.dirOf(x, z), this.fwdOf(fx, fz));
    const key = def.kind === 'skel' ? 'k.cave_f1' : def.kind === 'wolf' ? 'k.cave_f2' : 'k.cave_f3';
    this.host.toast('🕳️ ' + t('k.cave_floor', { n: String(f + 1) }) + ' — ' + t(key));
  }

  /** Олег 17.11 (кража детёныша): малыш на полу ближе maxM м к лорду — индекс, иначе -1. */
  babyNear(maxM: number): number {
    if (!this.active || this.solidC < 0 || !this.babies.length) return -1;
    const [hx, hz] = this.localOf(this.host.heroDir()); let best = -1, bd = maxM;
    this.babies.forEach((b, i) => { if (b.stolen || !b.e.enabled || b.y > 1.2) return; const d = Math.hypot(b.x - hx, b.z - hz); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  /** Олег 17.11: детёныш в мешке — прячем его, мать в ярости (рык и сразу бросок). */
  stealBaby(i: number): boolean { const b = this.babies[i]; if (!b || b.stolen) return false; b.stolen = true; b.e.enabled = false; this.dAtkT = 0; this.dRoarT = 0; this.dSaid = 0; return true; }
  enter(): void {
    if (this.destroyed) return;
    this.active = true;
    this.taken.clear();   // вещи лежат снова при каждом заходе в пещеру
    void this.nextRefresh;   // Дрон 20.11: цикл 3 ч снят, монстры воскресают через RESPAWN   // Дрон 04.11 (2): первый вход запускает отсчёт 3 ч, по истечении — пещера заново
    this.goFloor(0);
  }
  /** Выйти из пещеры (кнопка, гибель, портал домой): этаж разбирается, память освобождается. */
  leave(): void {
    if (!this.active) return;
    this.active = false;
    this.clear();
    this.mobs = [];
  }

  // ——— бой: попадания героя ———
  private live(m: Mob): boolean { return m.mode !== 'dead'; }
  private shown(m: Mob): boolean { return m.slot >= 0; }
  aimPoint(from: pc.Vec3, maxSq: number): pc.Vec3 | null {
    if (!this.active) return null;
    const h = FLOORS[this.floor]!.h;
    let best: pc.Vec3 | null = null, bd = maxSq;
    for (const m of this.mobs) {
      if (!this.live(m) || !this.shown(m)) continue;
      // через стену не целимся: только те, до кого есть короткий путь
      const c = this.cellAt(m.x, m.z);
      if (c < 0 || this.hf[c] === undefined || this.hf[c]! < 0 || this.hf[c]! > 5) continue;
      const p = this.mobPos(m, h * 0.5), d = p.clone().sub(from).lengthSq();
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  engaged(): boolean {
    if (!this.active) return false;
    for (const m of this.mobs) if ((m.mode === 'chase' || m.mode === 'attack') && this.shown(m)) return true;
    return false;
  }
  /** Дрон 08.11: кто сейчас бьётся с лордом — снимок для боя без лорда (закрыл игру в бою): этаж и монстры в погоне и атаке. */
  fightSnap(): { f: number; m: { i: number; lvl: number; hp: number; max: number; atk: number; def: number; sw: number; rk: number; arch: number; x: number; z: number }[] } | null {
    if (!this.active) return null;
    const def = FLOORS[this.floor]!;
    const m = this.mobs.filter((o) => (o.mode === 'chase' || o.mode === 'attack') && this.shown(o)).map((o) => ({
      i: o.i, lvl: o.lvl, hp: Math.round(o.hp), max: o.maxHp, atk: o.atk, def: o.def, rk: o.boss ? BOSS_REWARD : 1, arch: o.arch ? 1 : 0,
      sw: o.arch ? ARCH_DRAW + ARCH_REST : (o.boss ? BOSSD.swing : def.swing) + 0.5, x: Math.round(o.x * 10) / 10, z: Math.round(o.z * 10) / 10,
    }));
    return m.length ? { f: this.floor, m } : null;
  }
  /** Дрон 08.11: монстры, павшие в бою без лорда, лежат телами с добычей на своих местах до обновления пещеры (обыскать — спустившись). */
  offlineDead(f: number, list: { i: number; lvl: number; rk: number; x: number; z: number }[]): number {
    let sum = 0;
    for (const o of list) {
      const crown = o.rk > 1 ? mobCrown(o.lvl, true) * o.rk : mobCrown(o.lvl);
      sum += crown;
      this.dead.set(f + ':' + o.i, { until: Date.now() + RESPAWN * 1000, goneAt: Infinity, crown, x: o.x, z: o.z });
    }
    this.saveDead();
    return sum;
  }
  meleeHit(hp: pc.Vec3, f: pc.Vec3, atk: number, reach: number): void {
    if (!this.active) return;
    const [hx, hz] = this.localOf(hp.clone().normalize());
    for (const m of this.mobs) {
      if (!this.live(m) || !this.shown(m)) continue;
      const d = this.mobPos(m).sub(hp), dl = d.length();
      if (dl > reach + (m.boss ? 2.4 : FLOORS[this.floor]!.kind === 'morak' ? 1.2 : 0.4)) continue;
      if (dl > 1.6 && d.mulScalar(1 / dl).dot(f) < 0.1) continue;
      this.takeHit(m, atk, false, hx, hz);
    }
  }
  arrowHit(p: pc.Vec3, atk: number): boolean {
    if (!this.active) return false;
    const H = FLOORS[this.floor]!.h, R = this.host.R;
    const [x, z] = this.localOf(p.clone().normalize()), y = p.length() - R;
    for (const m of this.mobs) {
      if (!this.live(m) || !this.shown(m)) continue;
      if (y < -0.5 || y > (m.boss ? BOSSD.h : H) + 0.6) continue;
      const dx = x - m.x, dz = z - m.z, rr = m.boss ? 2.5 : 1.5;
      if (dx * dx + dz * dz > rr * rr) continue;
      this.takeHit(m, atk, false, m.x + m.fx, m.z + m.fz, 0.5);
      return true;
    }
    return this.solid(p);
  }
  private takeHit(m: Mob, atk: number, horse = false, ax?: number, az?: number, push = 1): { dmg: number; kill: boolean } {
    const H = this.host, def = m.boss ? BOSSD : FLOORS[this.floor]!, r = H.dmg(atk, m.def);
    if (m.arch) r.dmg = Math.round(r.dmg * ARCH_HIT_K);   // Дрон 17.10 (2): по лучнику урон ×2
    m.hp -= r.dmg; m.hitAt = Date.now();
    // Дрон 10.10 «не ясно, по скелету бью или по воздуху»: моб отшатывается и отлетает от удара, искры, звук
    if (ax !== undefined && az !== undefined) {
      const dx = m.x - ax, dz = m.z - az, l = Math.hypot(dx, dz);
      if (l > 1e-3) { const k = (r.crit ? 6.5 : 4.5) * push * (m.boss ? 0.15 : 1); m.kx = dx / l * k; m.kz = dz / l * k; }
      m.flinch = m.boss ? 0 : FLINCH;   // Дрон 07.11: Страж от каждого удара не замирает (под серией ударов стоял столбом)
      // Олег 13.10: вспышка и брызги в точке удара; серия ударов ошеломляет — моб шатается и не бьёт
      H.hitAt?.(this.mobPos(m, def.h * 0.55), def.kind === 'skel' ? 'bone' : 'flesh');
      m.poise = (m.poise ?? 0) + (r.crit ? 2 : 1);
      if (m.hp > 0 && m.poise >= (m.boss ? 10 : def.kind === 'morak' ? 4 : 3)) {   // Дрон 27.10: Стража ошеломить труднее
        m.poise = 0; m.daze = 1.0; m.pauseT = 0;
        if (m.mode === 'attack') { m.mode = 'chase'; m.t = 0; }
        H.floatText(this.mobPos(m, def.h + 1.3), '💫', '#ffe9a0', false); H.dazed?.();
      }
      this.spark(this.mobPos(m, def.h * 0.55), r.crit ? 7 : 4);
      H.hitSnd?.(m.hp <= 0);
    }
    H.floatText(this.mobPos(m, def.h + 0.6), `${r.dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    if (m.hp <= 0) {
      m.hp = 0; m.mode = 'dead'; m.t = 0; m.speed = 0;
      // Дрон 10.10: золото лежит в теле, пока не обыщут (лорд или питомец); необысканное тело — 10 минут
      m.loot = m.boss ? mobCrown(m.lvl, true) * BOSS_REWARD : Math.round(mobCrown(m.lvl) * (FLOORS[this.floor]?.kind === 'morak' ? CAVE_MORAK_GOLD_K : 1));   // CAVE-MGOLD   // Дрон 27.10: Страж — как старший × BOSS_REWARD   // Дрон 16.10: золото только по уровню (def.crown не используется)   // Олег 15.10: Морак — по уровню, до 50
      m.goneAt = Infinity;   // Дрон 02.11: необысканное тело лежит, пока не заберут лут (было CORPSE_T)
      m.bp = 0; this.lastKill = m; this.lastKillAt = Date.now();   // CORPSE-SCR 11.11: сюда ляжет свиток, если выпадет
      this.dead.set(this.floor + ':' + m.i, { until: Date.now() + RESPAWN * 1000, goneAt: m.goneAt, crown: m.loot, x: m.x, z: m.z }); this.saveDead();   // Дрон 04.11: до обновления пещеры
      if (m.boss) { H.killXp(m.lvl, m.maxHp, true, BOSS_REWARD); H.toast('👑 ' + t('k.cave_boss_win')); }
      else H.killXp(m.lvl, m.maxHp);
      if (!m.boss && FLOORS[this.floor]?.kind === 'morak') questKill('cmorak');   // RANK-Q 17.12: Морак 3-го этажа — «Венец Морака»
      return { dmg: r.dmg, kill: true };
    }
    if (horse) m.petAt = Date.now(); else { m.lordAt = Date.now(); if (m.foe && Date.now() - (m.petAt ?? 0) > 3000) m.foe = false; }   // Дрон 07.11: бьёт питомца, а лорд бьёт его, питомец же его не бил 3 с — переключается на лорда
    if (horse && H.horsePos()) m.foe = true;   // правило Дрона 04.10: кого ударила лошадь — бьёт её
    if (m.mode === 'idle' || m.mode === 'return') { m.mode = 'chase'; m.t = 0; }
    return { dmg: r.dmg, kill: false };
  }
  // ——— тела с добычей ———
  private corpse(m: Mob, now = Date.now()): boolean { return m.mode === 'dead' && m.goneAt > now; }
  private bodies(): Mob[] { const now = Date.now(); return this.mobs.filter((m) => (m.loot > 0 || (m.bp || 0) > 0) && this.corpse(m, now)); }
  /** Тела с добычей на этаже (для тапа по телу). */
  lootables(): pc.Vec3[] { return this.active ? this.bodies().map((m) => this.mobPos(m, 0.5)) : []; }
  /** Олег 14.10: вещи на полу этажа (меч, лук) — для тапа. */
  pickables(): pc.Vec3[] { return this.active ? this.items.map((it) => this.pos(it.x, it.z, 1.1)) : []; }
  /** Взять ближайшую вещь не дальше r метров от точки d: вещь исчезает до следующего захода в пещеру. Возвращает id оружия (null — рядом нет). */
  pickNear(d: pc.Vec3, r: number): string | null {
    if (!this.active) return null;
    const [x, z] = this.localOf(d);
    let k = -1, bd = r;
    this.items.forEach((it, i) => { const l = Math.hypot(it.x - x, it.z - z); if (l <= bd) { bd = l; k = i; } });
    if (k < 0) return null;
    const it = this.items.splice(k, 1)[0]!;
    try { it.e.destroy(); } catch { /* */ }
    this.taken.add(this.floor + ':' + it.id);
    if (it.id !== 'shovel') try { localStorage.setItem(CAVE_WPN_KEY, String(Date.now())); } catch { /* */ }   // CAVE-WPN 27.11: следующее оружие — через 24 ч
    return it.id;
  }
  /** Обыскать ближайшее тело не дальше r метров от точки d: золото лорду, тело исчезнет через 5 с. null — тела рядом нет. */
  lootNear(d: pc.Vec3, r: number): number | null {
    if (!this.active) return null;
    const [x, z] = this.localOf(d);
    let best: Mob | null = null, bd = r;
    for (const m of this.bodies()) { const l = Math.hypot(m.x - x, m.z - z); if (l <= bd) { bd = l; best = m; } }
    if (!best) return null;
    const g = best.loot > 0 ? this.host.reward(best.loot) : 0, sc = best.bp || 0;   // CORPSE-SCR 11.11: в теле может быть только свиток
    best.loot = 0; best.bp = 0; best.goneAt = Date.now() + CORPSE_LOOTED * 1000;
    const rec = this.dead.get(this.floor + ':' + best.i);
    if (rec) { rec.crown = 0; rec.bp = 0; rec.goneAt = best.goneAt; this.saveDead(); }
    if (g > 0) this.host.floatText(this.mobPos(best, 1.6), `+${g} 🪙`, '#ffd24a', true);
    if (sc > 0) this.host.scroll?.(sc);
    return g;
  }
  /** CORPSE-SCR 11.11 (Дрон: «заточки падают в труп скелета, их надо поднимать»): n свитков — в тело последнего убитого (до 3 мин) или любое тело этажа. false — тела нет. */
  addScroll(n: number): boolean {
    if (!this.active || !(n > 0)) return false;
    const now = Date.now(), lk = this.lastKill;
    const m = lk && this.mobs.includes(lk) && lk.mode === 'dead' && now - this.lastKillAt < 180000 ? lk : this.mobs.find((x) => this.corpse(x, now)) || null;
    if (!m) return false;
    m.bp = (m.bp || 0) + Math.floor(n); m.goneAt = Infinity;   // тело со свитком лежит, пока не поднимут (как необысканное)
    const rec = this.dead.get(this.floor + ':' + m.i);
    if (rec) { rec.bp = m.bp; rec.goneAt = Infinity; this.saveDead(); }
    return true;
  }
  /** Ближайшее к точке d тело с добычей, до которого от лорда коридором рукой подать, — цель питомца-сборщика. */
  lootSpot(d: pc.Vec3): pc.Vec3 | null {
    if (!this.active || !this.hf.length) return null;
    const [x, z] = this.localOf(d);
    let best: Mob | null = null, bd = Infinity;
    for (const m of this.bodies()) {
      const c = this.cellAt(m.x, m.z);
      if (c < 0 || this.hf[c]! < 0 || this.hf[c]! > 3) continue;
      const l = Math.hypot(m.x - x, m.z - z);
      if (l < bd) { bd = l; best = m; }
    }
    return best ? this.dirOf(best.x, best.z) : null;
  }
  /** Искры из точки удара: несколько светящихся крошек, без света и прозрачности. */
  private spark(p: pc.Vec3, n: number): void {
    if (!this.root) return;
    if (!this.sparkMat) {
      const mt = (this.sparkMat = new pc.StandardMaterial());
      mt.useLighting = false; mt.useFog = false; mt.diffuse = new pc.Color(0, 0, 0); mt.emissive = new pc.Color(1, 0.85, 0.5); mt.emissiveIntensity = 2; mt.update();
    }
    const up = p.clone().normalize();
    for (let k = 0; k < n; k++) {
      let s = this.sparks.find((q) => q.t <= 0);
      if (!s) {
        if (this.sparks.length >= 14) break;
        const e = new pc.Entity('kw-cave-spark', this.host.app);
        e.addComponent('render', { type: 'box', castShadows: false, receiveShadows: false });
        e.render!.meshInstances.forEach((mi) => { mi.material = this.sparkMat!; });
        this.root.addChild(e);
        this.sparks.push(s = { e, v: new pc.Vec3(), t: 0 });
      }
      s.t = 0.22 + Math.random() * 0.14;
      s.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().mulScalar(3 + Math.random() * 3).add(up.clone().mulScalar(2.5));
      s.e.setPosition(p); s.e.enabled = true;
    }
  }

  /** Мобы рядом — выбор тапом; reach — только те, до кого коридором рукой подать (цель лошади по команде «Атаковать»). */
  targets(reach = false): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number }[] {
    if (!this.active) return [];
    const h = FLOORS[this.floor]!.h, out = [];
    for (const m of this.mobs) {
      if (!this.live(m) || !this.shown(m)) continue;
      if (reach) { const c = this.cellAt(m.x, m.z); if (c < 0 || !this.hf.length || this.hf[c]! < 0 || this.hf[c]! > 5) continue; }
      out.push({ pos: () => this.mobPos(m), at: () => this.mobPos(m), alive: () => this.active && this.live(m) && this.shown(m), hit: (atk: number, horse?: boolean) => this.takeHit(m, atk, horse), h, r: 1.1 });
    }
    return out;
  }
  /** Ближайший моб, напавший на лорда (или на лошадь), — цель для лошади-защитницы. */
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean } } | null {
    if (!this.active) return null;
    const [hx, hz] = this.localOf(this.host.heroDir());
    const on = (m: Mob): boolean => this.active && (m.mode === 'chase' || m.mode === 'attack') && this.shown(m);
    let best: Mob | null = null, bd = 45;
    for (const m of this.mobs) {
      if (!on(m)) continue;
      const d = Math.hypot(m.x - hx, m.z - hz);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return { pos: () => this.mobPos(m), alive: () => on(m), hit: (atk, horse) => this.takeHit(m, atk, horse) };
  }

  // ——— модели ———
  private makeSlot(def: FloorDef): Slot | null {
    const app = this.host.app;
    const holder = new pc.Entity('kw-cave-mob', app);
    let sl: Slot | null = null;
    if (def.kind === 'skel') {
      const sk = this.host.skel();
      if (!sk) return null;
      holder.addChild(sk.entity);
      sk.play();
      const rig = new HumanoidRig(sk.entity);
      sl = { holder, owner: -1, skel: sk, hrig: rig.valid ? rig : null, body: sk.entity };
    } else {
      if (!this.res) return null;
      if (def.kind === 'wolf') {
        const body = this.host.inst(this.res);
        holder.addChild(body);
        const br = new BeastRig(body, 'wolf');
        sl = { holder, owner: -1, body, beast: br.valid ? br : null };
      } else {
        const body = this.res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        for (const c of body.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
          const mt = (mi.material as pc.StandardMaterial).clone();
          mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(0.75, 0.85, 0.8); mt.emissiveIntensity = 0.28;
          mt.useMetalness = false; mt.specular = new pc.Color(0, 0, 0); mt.gloss = 0;
          mt.update();
          mi.material = mt;
        }
        holder.addChild(body);
        sl = { holder, owner: -1, body, mrig: new MorakRig(body) };
      }
    }
    app.root.addChild(holder);
    holder.enabled = false;
    return sl;
  }
  private scan(hx: number, hz: number): void {
    const def = FLOORS[this.floor]!;
    const now = Date.now();
    for (const m of this.mobs) {
      if (m.mode !== 'dead' || m.goneAt > now) continue;
      if ((this.dead.get(this.floor + ':' + m.i)?.until ?? 0) > now) continue;
      // воскресает на посту, когда лорда рядом нет
      if (Math.hypot(m.px - hx, m.pz - hz) < 25) continue;
      m.mode = 'idle'; m.t = 0; m.hp = m.maxHp; m.x = m.px; m.z = m.pz; m.loot = 0; m.bp = 0; m.kx = 0; m.kz = 0;
    }
    // тела лежат долго — модель им достаётся в последнюю очередь (сперва живые рядом)
    const d = (m: Mob): number => Math.hypot(m.x - hx, m.z - hz) - (m.mode === 'chase' || m.mode === 'attack' ? 200 : 0) + (m.mode === 'dead' && m.t > 2 && m.loot <= 0 ? 25 : 0);   // Дрон 02.11: тело с лутом модель не теряет
    const want = this.mobs.filter((m) => !(m.mode === 'dead' && m.goneAt <= now) && Math.hypot(m.x - hx, m.z - hz) < SHOW_R).sort((a, b) => d(a) - d(b)).slice(0, POOL);
    for (const m of this.mobs) if (m.slot >= 0 && !want.includes(m)) { const s = this.pool[m.slot]!; s.owner = -1; s.holder.enabled = false; m.slot = -1; }
    for (const m of want) {
      if (m.slot >= 0) continue;
      let k = this.pool.findIndex((s) => s.owner < 0);
      if (k < 0 && this.pool.length < POOL) { const s = this.makeSlot(def); if (s) { this.pool.push(s); k = this.pool.length - 1; } }
      if (k < 0) continue;
      const s = this.pool[k]!;
      s.owner = m.i; m.slot = k;
      // у ригнутого волка свой масштаб корня модели — масштабируем держатель
      if (def.kind === 'wolf') s.holder.setLocalScale(m.sc, m.sc, m.sc); else s.body?.setLocalScale(m.sc, m.sc, m.sc);
    }
  }

  /** Шаг моба к точке (в пределах открытых клеток). */
  private stepTo(m: Mob, tx: number, tz: number, sp: number, dt: number): void {
    const dx = tx - m.x, dz = tz - m.z, l = Math.hypot(dx, dz);
    if (l < 1e-3) { m.speed = 0; return; }
    const st = Math.min(l, sp * dt), nx = m.x + dx / l * st, nz = m.z + dz / l * st;
    const r = this.mobR();   // Дрон 15.10: с запасом на тело, упёрся — скользит вдоль стены
    if (this.canStep(m.x, m.z, nx, nz, r)) { m.x = nx; m.z = nz; m.speed = sp; }
    else if (this.canStep(m.x, m.z, nx, m.z, r)) { m.x = nx; m.speed = sp; }
    else if (this.canStep(m.x, m.z, m.x, nz, r)) { m.z = nz; m.speed = sp; }
    else m.speed = 0;
    this.face(m, dx / l, dz / l, dt);
  }
  private face(m: Mob, fx: number, fz: number, dt: number): void {
    const k = Math.min(1, dt * 8);
    m.fx += (fx - m.fx) * k; m.fz += (fz - m.fz) * k;
    const l = Math.hypot(m.fx, m.fz);
    if (l > 1e-4) { m.fx /= l; m.fz /= l; } else { m.fx = fx; m.fz = fz; }
  }
  /** Идти по полю путей к его нулю (лорд или пост); рядом — напрямик к точке. */
  private follow(m: Mob, field: Int16Array, tx: number, tz: number, sp: number, dt: number): void {
    const G = this.G, c = this.cellAt(m.x, m.z);
    if (c < 0) return;
    const d = field[c]!;
    if (d <= 1) { this.stepTo(m, tx, tz, sp, dt); return; }
    let best = -1, bd = d;
    for (const n of [c - 1, c + 1, c - G, c + G]) if (n >= 0 && n < G * G && this.open[n] && field[n]! >= 0 && field[n]! < bd) { bd = field[n]!; best = n; }
    if (best < 0) { m.speed = 0; return; }
    this.stepTo(m, this.cx(best % G), this.cx(Math.floor(best / G)), sp, dt);
  }

  /** Олег 02.11: Василиск бьёт лорда в своём зале; лорд в проходе у зала — тянется туда головами и ревёт.
   *  Олег 06.11: и ходит: без лорда бродит по залу, лорд в зале — идёт на него и бьёт выпадом, лорд в проходе — идёт к краю зала и ревёт. */
  private dragonFight(dt: number, hx: number, hz: number): void {
    const H = this.host, G = this.G, dr = this.dragon!;
    const sx = this.cx(this.solidC % G), sz = this.cx(Math.floor(this.solidC / G));
    const cdx = hx - sx, cdz = hz - sz, ax = Math.abs(cdx), az = Math.abs(cdz);
    const HALF = CELL * 1.5, inHall = ax <= HALF && az <= HALF;
    const nearHall = !inHall && ax <= HALF + CELL * 1.6 && az <= HALF + CELL * 1.6;
    const live = !H.mapMode();
    const dx = hx - (sx + this.dX), dz = hz - (sz + this.dZ), l = Math.hypot(dx, dz) || 1;
    const clampR = (v: number): number => Math.max(-DRAGON_ROAM, Math.min(DRAGON_ROAM, v));
    this.dAtkT -= dt; this.dRoarT -= dt; this.dLungeT -= dt;
    const g = live ? Math.max(0, 1 - l / DRAGON_HEAR) : 0;   // Олег 06.11 (2): громкость по расстоянию до лорда
    if (g > 0 && !this.dSnd) this.dSnd = new BasilGuardSnd();
    const snd = g > 0 ? this.dSnd : null;
    this.dSnd?.breathe(g * 0.6);
    const flaps = (n: number): void => { this.dFlaps = Math.max(this.dFlaps, n); if (this.dFlapT > 0.3) this.dFlapT = 0.3; };
    if (this.dFlaps > 0 && (this.dFlapT -= dt) <= 0) { this.dFlaps--; this.dFlapT = 0.87; snd?.flap(g); }
    let tx = this.dFx, tz = this.dFz, gx = this.dX, gz = this.dZ, sp = DRAGON_WALK;
    if (live && (inHall || nearHall)) {
      tx = dx / l; tz = dz / l; sp = DRAGON_RUN;
      const st = Math.max(0, l - DRAGON_STOP);   // подойти к лорду на DRAGON_STOP
      gx = clampR(this.dX + tx * st); gz = clampR(this.dZ + tz * st);
    } else {   // бродит: точка в зале, пауза, следующая
      this.dWT -= dt;
      if (this.dWT <= 0) {
        this.dWT = 4 + Math.random() * 5;
        const a = Math.random() * Math.PI * 2, r = Math.random() * DRAGON_ROAM;
        this.dWx = Math.cos(a) * r; this.dWz = Math.sin(a) * r;
      }
      gx = this.dWx; gz = this.dWz;
      const wx = gx - this.dX, wz = gz - this.dZ, wl = Math.hypot(wx, wz);
      if (wl > 0.5) { tx = wx / wl; tz = wz / wl; }
    }
    if (live && inHall) {
      if (this.dSaid !== 1) { snd?.wake(g); snd?.roar(g); dr.rig?.triggerThreat(3); flaps(3); this.dRoarT = 4; this.dSaid = 1; H.toast('🐉 ' + (currentLang() === 'ru' ? 'Василиск идёт на вас! Уйдите в проход.' : 'The Basilisk is coming for you! Run into the passage.')); }
      if (l <= DRAGON_HIT && this.dAtkT <= 0 && this.dHitT <= 0) {
        this.dAtkT = DRAGON_SWING; this.dHitT = 0.4; this.dHits++; this.dLungeT = 0.7;
        if (this.dHits % 3 === 0) { dr.rig?.triggerBreath(0.6); snd?.fire(g); snd?.roar(g * 0.8); } else { dr.rig?.triggerAttack(); snd?.growl(g); }
      }
    } else if (live && nearHall) {
      if (this.dRoarT <= 0) {
        this.dRoarT = DRAGON_ROAR;
        if (this.dRoars++ % 2 === 0) snd?.roar(g); else snd?.growl(g);
        flaps(3);
        dr.rig?.triggerThreat(3);   // Дрон 02.11: в проходе только ревёт — без укуса (укус без урона выглядел как удар мимо)
        const hp = this.pos(sx + this.dX + tx * (DRAGON_REACH + 4), sz + this.dZ + tz * (DRAGON_REACH + 4), 6);
        H.floatText(hp, currentLang() === 'ru' ? 'РРРААААР!' : 'ROAAAR!', '#ff6a3a', true);
        if (this.dSaid !== 2) { this.dSaid = 2; H.toast('🐉 ' + (currentLang() === 'ru' ? 'Василиск не достаёт вас в проходе и ревёт.' : 'The Basilisk cannot reach you in the passage and roars.')); }
      }
    } else {
      if (this.dSaid) snd?.hush();
      this.dSaid = 0;
      if ((this.dGrowlT -= dt) <= 0) { this.dGrowlT = 6 + Math.random() * 8; snd?.growl(g * 0.7, true); }   // бродит и урчит
      if ((this.dIdleT -= dt) <= 0) { this.dIdleT = 14 + Math.random() * 12; dr.rig?.triggerThreat(2); flaps(2); }   // разминает крылья
    }
    if (this.dHitT > 0 && (this.dHitT -= dt) <= 0) {   // удар доходит, только если лорд ещё в зале и рядом
      if (inHall && live && l <= DRAGON_HIT + 1) {
        const breath = this.dHits % 3 === 0, tp = H.heroPos().clone().add(H.heroDir().clone().mulScalar(2.4));
        if (!breath && (H.heroJumping() || Math.random() < 0.1)) H.floatText(tp, t('k.miss'), '#cfd8e6', false);
        else {
          const r = H.dmg(DRAGON_ATK * (breath ? 1.4 : 1) * (H.mobK?.() ?? 1), H.heroDef());
          H.floatText(tp, (breath ? '🔥 ' : '') + `-${r.dmg}`, '#ff5a4a', true);
          H.hurtHero(r.dmg, t('k.cave_won'));
        }
      }
    }
    // шаг к цели (на время удара стоит)
    const mx = gx - this.dX, mz = gz - this.dZ, ml = Math.hypot(mx, mz);
    this.dMove = ml > 0.3 && this.dHitT <= 0;
    if (this.dMove) { const st = Math.min(ml, sp * dt); this.dX = clampR(this.dX + mx / ml * st); this.dZ = clampR(this.dZ + mz / ml * st); }
    // поворот и выпад головой — плавно
    const k = Math.min(1, dt * 3);
    this.dFx += (tx - this.dFx) * k; this.dFz += (tz - this.dFz) * k;
    const fl = Math.hypot(this.dFx, this.dFz) || 1; this.dFx /= fl; this.dFz /= fl;
    this.dLunge += ((this.dLungeT > 0 ? 1 : 0) - this.dLunge) * Math.min(1, dt * 5);
    const px = sx + this.dX + this.dFx * 1.6 * this.dLunge, pz = sz + this.dZ + this.dFz * 1.6 * this.dLunge;
    dr.e.setPosition(this.pos(px, pz, 0.1));
    H.orient(dr.e, this.dirOf(px, pz), 0, this.fwdOf(this.dFx, this.dFz));
  }
  update(dt: number): void {
    if (!this.active || this.destroyed || !this.root) return;
    if (cutBusy()) return;   // ролик портала на экране: этаж ждёт
    const H = this.host, def = FLOORS[this.floor]!;
    this.T += dt;
    const [hx, hz] = this.localOf(H.heroDir());
    const hc = this.cellAt(hx, hz);
    if (hc >= 0 && this.open[hc] && hc !== this.hCell) { this.hCell = hc; this.hf = this.bfs(hc); }
    // портал
    const G = this.G, ex = this.cx(this.endC % G), ez = this.cx(Math.floor(this.endC / G));
    const guard = this.floor === FLOORS.length - 1 ? this.mobs.find((m) => m.boss && m.mode !== 'dead') : undefined;   // Дрон 27.10: Страж жив — выход закрыт
    if (guard && !H.torch?.() && Math.hypot(hx - ex, hz - ez) < PORTAL_R + 2) {
      if (this.T - this.gateT > 4) { this.gateT = this.T; H.toast('👑 ' + t('k.cave_boss_gate')); }
    } else if (H.inFight?.() && Math.hypot(hx - ex, hz - ez) < PORTAL_R + 2) {   // Дрон 01.11: в бою из пещеры не выйти; Дрон 03.11: и на другой этаж не перейти
      if (this.T - this.gateT > 4) { this.gateT = this.T; H.toast('⚔️ ' + t(this.floor === FLOORS.length - 1 ? 'k.cave_exit_fight' : 'k.cave_floor_fight')); }
    } else if (Math.hypot(hx - ex, hz - ez) < PORTAL_R) {
      const go = (): void => {   // Олег 14.10: ролики входа в портал и выхода, перенос — на стыке
        if (!this.active || this.destroyed) return;
        if (this.floor < FLOORS.length - 1) this.goFloor(this.floor + 1); else H.home();
      };
      if (!playPortal(go)) go();
      return;
    }
    if (this.portal) {
      const last = this.floor === FLOORS.length - 1;
      const dsc = 1 + 0.04 * Math.sin(this.T * 3);
      this.portal.findByName('disc')?.setLocalScale(PORTAL_HOLE.w * PORTAL_SC * dsc, 0.02, PORTAL_HOLE.h * PORTAL_SC * dsc);
      H.tag('cave-portal', this.pos(ex, ez, 5.2),
        `<div style="font:900 14px system-ui,sans-serif;color:${last ? '#ffe7a0' : '#bcd0ff'};text-align:center;text-shadow:0 1px 3px #000,0 0 8px #000">${last ? '🚪 ' + t('k.cave_exit_btn') : '🌀 ' + t('k.cave_floor', { n: String(this.floor + 2) })}</div>`);
    }
    if (this.flameMat) { this.flameMat.emissiveIntensity = 1.45 + 0.3 * Math.sin(this.T * 11) * Math.sin(this.T * 4.3); this.flameMat.update(); }
    // Олег 14.10: дракон дышит и время от времени грозно машет крыльями (сам рисунок DragonRig на земле); вещи кружатся
    if (this.dragon?.rig && this.solidC >= 0 && Math.hypot(hx - this.cx(this.solidC % G), hz - this.cx(Math.floor(this.solidC / G))) < SHOW_R) this.dragon.rig.update(dt, this.dMove, -1, 0.2, 0, 1, 0);
    if (this.dragon && this.solidC >= 0) this.dragonFight(dt, hx, hz);   // Олег 02.11: Василиск нападает; Олег 06.11: и ходит по залу
    this.babiesUpdate(dt, hx, hz);   // Олег 06.11: малыши за спиной Василиска
    for (const it of this.items) {
      const sp = it.e.findByName('spin') as pc.Entity | null;
      if (sp) { sp.setLocalEulerAngles(0, this.T * 70 % 360, 0); sp.setLocalPosition(0, 0.15 * Math.sin(this.T * 2.2), 0); }
      if (Math.hypot(hx - it.x, hz - it.z) < 18) H.tag('cave-item-' + it.id, this.pos(it.x, it.z, 2.4),
        `<div style="font:900 14px system-ui,sans-serif;color:#ffe7a0;text-align:center;text-shadow:0 1px 3px #000,0 0 8px #000">${it.label} ${t('k.cave_pick')}</div>`);
    }
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.4; this.scan(hx, hz); }
    for (const s of this.sparks) {
      if (s.t <= 0) continue;
      s.t -= dt;
      if (s.t <= 0) { s.e.enabled = false; continue; }
      const p = s.e.getPosition();
      s.v.sub(p.clone().normalize().mulScalar(14 * dt));
      s.e.setPosition(p.clone().add(s.v.clone().mulScalar(dt)));
      const k = 0.05 + 0.3 * s.t;
      s.e.setLocalScale(k, k, k);
    }
    const map = H.mapMode();
    this.biters = 0;
    for (const m of this.mobs) if (m.mode === 'attack' && !m.foe && !m.arch) this.biters++;
    for (const m of this.mobs) {
      if (!this.active) break;   // лорд пал — пещера уже разобрана
      const md = m.boss ? BOSSD : def;   // Дрон 27.10: у Стража свои рост, дальность и замах
      this.think(m, md, dt, hx, hz);
      if (m.slot >= 0) this.draw(m, this.pool[m.slot]!, md, dt, map);
      else if (!map && m.mode === 'dead' && (m.loot > 0 || (m.bp || 0) > 0) && Math.hypot(m.x - hx, m.z - hz) < SHOW_R)   // Дрон 02.11: тело без модели всё равно видно по 🎒
        H.tag('cave-bag' + m.i, this.mobPos(m, 1.3), '<div style="font:900 20px system-ui,sans-serif;text-align:center;text-shadow:0 0 8px #ffc83c,0 0 3px #000">🎒</div>' + `<div style="font:900 13px system-ui,sans-serif;color:#ffe08a;text-align:center;text-shadow:0 0 8px #ffc83c,0 1px 3px #000">${m.loot > 0 ? '💰 ' + Math.floor(m.loot).toLocaleString('ru-RU') : ''}${m.bp ? (m.loot > 0 ? ' · ' : '') + '📜 ×' + m.bp : ''}</div>`);
    }
  }

  private gateT = -99;   // Дрон 27.10: когда последний раз сказали «выход сторожит Страж»
  private biters = 0;   // сколько мобов сейчас бьют лорда: разом — не больше двух, остальные ждут в шаге
  private think(m: Mob, def: FloorDef, dt: number, hx: number, hz: number): void {
    const H = this.host;
    m.t += dt; m.recT = Math.max(0, m.recT - dt);
    m.burstT = Math.max(0, (m.burstT ?? 0) - dt); m.leapCd = Math.max(0, (m.leapCd ?? 0) - dt);
    if (m.kx || m.kz) {   // отброс от удара (в камень не уходит)
      const nx = m.x + m.kx * dt, nz = m.z + m.kz * dt, k = Math.exp(-dt * 9);
      if (this.canStep(m.x, m.z, nx, nz, this.mobR()) && (m.mode !== 'dead' || m.t < 0.5)) { m.x = nx; m.z = nz; }
      m.kx *= k; m.kz *= k;
      if (Math.abs(m.kx) + Math.abs(m.kz) < 0.2) { m.kx = 0; m.kz = 0; }
    }
    if (m.mode === 'dead') return;
    m.poise = Math.max(0, (m.poise ?? 0) - dt * 0.3);
    if ((m.daze ?? 0) > 0) { m.daze! -= dt; m.flinch = Math.max(0, m.flinch - dt); m.speed = 0; return; }   // ошеломлён — стоит и шатается
    if (m.flinch > 0) { m.flinch -= dt; if (m.mode === 'chase' || m.mode === 'return') { m.speed = 0; return; } }   // пошатнулся — на миг встал
    // переагрился на лошадь — гонится за ней и бьёт её; лошади нет (оседлана/ранена) — снова лорд
    let onHorse = false;
    // Дрон 18.10: лучника лошадь тоже переагривает — стреляет в неё (archThink)
    if (m.foe) {
      const p = m.mode === 'chase' || m.mode === 'attack' ? H.horsePos() : null;
      if (p) { [hx, hz] = this.localOf(p.normalize()); onHorse = true; } else m.foe = false;
    }
    const c = this.cellAt(m.x, m.z), path = c >= 0 && this.hf.length ? this.hf[c]! : -1;
    // Дрон 01.11: лошадь стоит рядом с мобом и ближе лорда — моб нападает на неё сам, не дожидаясь её удара
    if (!m.foe && path >= 0 && path <= LEASH && m.mode !== 'attack' && Date.now() - (m.lordAt ?? 0) > 8000) {   // Дрон 07.11: кого бьёт лорд — сам на лошадь не перекидывается
      const hp = H.horsePos();
      if (hp) {
        const [ax, az] = this.localOf(hp.normalize()), dh = Math.hypot(ax - m.x, az - m.z);
        if (dh < HORSE_AGGRO && dh < Math.hypot(hx - m.x, hz - m.z) - 1 && this.los(m.x, m.z, ax, az)) {
          m.foe = true; onHorse = true; hx = ax; hz = az;
          if (m.mode !== 'chase') { m.mode = 'chase'; m.t = 0; }
        }
      }
    }
    const d = Math.hypot(hx - m.x, hz - m.z);
    if (m.boss) { m.fleeT = m.mode === 'chase' && d - (m.lastD ?? d) > dt * 2 ? (m.fleeT ?? 0) + dt : Math.max(0, (m.fleeT ?? 0) - dt * 2); m.lastD = d; }   // Дрон 07.11: цель отходит быстрее 2 м/с
    switch (m.mode) {
      case 'idle': {
        m.speed = 0;
        if (m.hp < m.maxHp && Date.now() - m.hitAt > 5000) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.05 * dt);
        if (path >= 0 && path <= def.sight && d < (def.sight + 1) * CELL) { m.mode = 'chase'; m.t = 0; }
        break;
      }
      case 'chase': {
        if (path < 0 || path > LEASH) { m.mode = 'return'; m.t = 0; break; }
        if (m.arch) { this.archThink(m, def, dt, hx, hz, d, onHorse); break; }
        // повадка меняется каждые несколько секунд: зверь и Морак временами замирают в темноте и срываются рывком
        m.gaitT = (m.gaitT ?? 0) - dt;
        if (m.gaitT <= 0) {
          m.gaitT = 1.5 + Math.random() * 3.5;
          if (def.kind !== 'skel' && !m.boss && !onHorse && d > 7 && d < 22 && path <= 3 && Math.random() < 0.3) m.pauseT = 0.35 + Math.random() * 0.8;
        }
        const busy = !onHorse && !m.boss && this.biters >= 2;   // Дрон 07.11: Страж очереди не ждёт
        // Дрон 07.11: Страж — противник убегает: резкий прыжок на него (по прямой видно, до 20 м)
        const flee = !!m.boss && (m.fleeT ?? 0) > 0.3 && d > def.reach * 0.8 && d < 20 && m.leapCd <= 0 && m.recT <= 0 && this.los(m.x, m.z, hx, hz);
        const leap = flee || (def.kind !== 'skel' && !onHorse && !busy && path <= 1 && d > def.reach + 1.5 && d < def.reach + 5 && m.leapCd <= 0 && Math.random() < dt * 1.5);
        if ((d < def.reach || leap) && (path <= 1 || onHorse || flee) && m.recT <= 0 && !busy) {
          m.mode = 'attack'; m.swingT = 0; m.hitDone = false; m.hit2 = false; m.speed = 0; m.pauseT = 0;
          if (!onHorse) this.biters++;
          const r = Math.random();
          if (flee) { m.style = 1; m.swK = 0.8; m.leapCd = 3.5 + Math.random() * 2; m.fleeT = 0; H.floatText(this.mobPos(m, def.h + 1.3), '💢', '#ff7a5a', false); }
          else if (leap) { m.style = 1; m.swK = 0.75; m.leapCd = 5 + Math.random() * 4; }
          else if (m.quick) { m.quick = false; m.style = 0; m.swK = 0.6; }
          else { m.style = r < 0.2 ? 2 : r < 0.42 ? 3 : 0; m.swK = 0.85 + Math.random() * 0.4; }
          break;
        }
        if ((m.pauseT ?? 0) > 0) {
          m.pauseT! -= dt; m.speed = 0;
          if (d > 1e-3) this.face(m, (hx - m.x) / d, (hz - m.z) / d, dt);
          if (m.pauseT! <= 0) m.burstT = 1.4;
          break;
        }
        const sp = def.speed * (m.burstT > 0 ? 1.35 : 1);
        if ((d > def.reach - 0.9 || (m.boss && path > 1)) && !(busy && d < def.reach + 3.5)) {   // Дрон 07.11: Страж рядом, но через угол стены — обходит, а не стоит
          if (onHorse && d < CELL * 1.5) this.stepTo(m, hx, hz, m.recT > 0 ? def.speed * 0.4 : sp, dt);
          else this.follow(m, this.hf, hx, hz, m.recT > 0 ? def.speed * 0.4 : sp, dt);
          // не слипаться в одну точку
          for (const o of this.mobs) {
            if (o === m || o.mode === 'dead' || o.slot < 0) continue;
            const ox = m.x - o.x, oz = m.z - o.z, ol = Math.hypot(ox, oz);
            if (ol > 1e-3 && ol < 1.5) { const nx = m.x + ox / ol * (1.5 - ol) * 0.5, nz = m.z + oz / ol * (1.5 - ol) * 0.5; if (this.canStep(m.x, m.z, nx, nz, this.mobR())) { m.x = nx; m.z = nz; } }
          }
        } else { m.speed = 0; if (d > 1e-3) this.face(m, (hx - m.x) / d, (hz - m.z) / d, dt); }
        break;
      }
      case 'attack': {
        if (m.arch) { this.archThink(m, def, dt, hx, hz, d, onHorse); break; }
        m.swingT += dt;
        if (d > 1e-3) this.face(m, (hx - m.x) / d, (hz - m.z) / d, dt);
        const sw = def.swing * (m.swK ?? 1), st = m.style ?? 0;
        const ph = m.swingT / sw;
        // прыжок: летит к лорду, пока не ударит
        if (st === 1 && ph < 0.6 && d > def.reach * 0.7) this.stepTo(m, hx, hz, Math.min(m.boss ? 28 : 22, Math.max(def.speed, (d - 1.2) / Math.max(0.08, (0.6 - ph) * sw))), dt);
        // ложный выпад: замах обрывается — и сразу настоящий быстрый удар
        if (st === 2 && ph >= 0.45) { m.mode = 'chase'; m.t = 0; m.recT = 0.12; m.quick = true; break; }
        const second = st === 3 && m.hitDone && !m.hit2 && ph >= 0.82;
        if ((!m.hitDone && ph >= (st === 3 ? 0.4 : 0.55)) || second) {
          if (second) m.hit2 = true; else m.hitDone = true;
          const atk = Math.round(m.atk * (st === 1 ? 1.3 : st === 3 ? 0.62 : 1));
          if (onHorse) { if (d < def.reach + 1.2) H.hurtHorse(atk); }
          else if (d < def.reach + 1.2) {
            const tp = H.heroPos().clone().add(H.heroDir().clone().mulScalar(2.4));
            if ((def.kind === 'morak' && H.heroJumping()) || Math.random() < 0.08) H.floatText(tp, t('k.miss'), '#cfd8e6', false);
            else {
              const r = H.dmg(atk * (H.mobK?.() ?? 1), H.heroDef());
              H.floatText(tp, `-${r.dmg}`, '#ff5a4a', true);
              H.hurtHero(r.dmg, t('k.cave_won'));
              H.thorns?.((a) => this.takeHit(m, a));
            }
          }
        }
        if (ph >= 1) { m.mode = 'chase'; m.t = 0; m.recT = 0.5; }
        break;
      }
      case 'return': {
        if (path >= 0 && path <= def.sight - 1 && d < def.sight * CELL) { m.mode = 'chase'; m.t = 0; break; }
        if (Math.hypot(m.px - m.x, m.pz - m.z) < 0.4 || m.t > 40) { m.x = m.px; m.z = m.pz; m.mode = 'idle'; m.t = 0; m.speed = 0; break; }
        this.follow(m, m.home, m.px, m.pz, def.speed * 0.6, dt);
        break;
      }
    }
  }

  /** Дрон 17.10 (2): лучник — видит лорда по прямой и он в дальности: натягивает лук ARCH_DRAW с и стреляет; близко — пятится. */
  private archThink(m: Mob, def: FloorDef, dt: number, hx: number, hz: number, d: number, horse = false): void {
    const see = d < ARCH_RANGE && d > 1e-3 && this.los(m.x, m.z, hx, hz);
    if (see) this.face(m, (hx - m.x) / d, (hz - m.z) / d, dt);
    if (m.mode === 'attack') {
      m.swingT += dt; m.speed = 0;
      if (!see) { m.mode = 'chase'; m.t = 0; m.swingT = 0; return; }
      if (m.swingT < ARCH_DRAW) return;
      m.mode = 'chase'; m.t = 0; m.swingT = 0; m.recT = ARCH_REST * (0.8 + Math.random() * 0.6);
      const from = this.mobPos(m, def.h * 0.6).add(this.fwdOf(m.fx, m.fz).mulScalar(0.6));
      this.host.shoot?.(from, m.atk, horse);
      return;
    }
    if (!see) { this.follow(m, this.hf, hx, hz, def.speed, dt); return; }
    if (m.recT <= 0 && d > 2) { m.mode = 'attack'; m.swingT = 0; m.hitDone = false; m.speed = 0; return; }
    if (d < ARCH_MIN) { this.stepTo(m, m.x - (hx - m.x) / d * 2, m.z - (hz - m.z) / d * 2, def.speed * 0.6, dt); this.face(m, (hx - m.x) / d, (hz - m.z) / d, 1); }
    else m.speed = 0;
  }
  /** Прямая между точками идёт только по открытым клеткам (стрела не летит сквозь камень). */
  private los(x0: number, z0: number, x1: number, z1: number): boolean {
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.7);
    for (let k = 1; k < n; k++) if (!this.isOpen(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n)) return false;
    return true;
  }

  private draw(m: Mob, sl: Slot, def: FloorDef, dt: number, map: boolean): void {
    const H = this.host, h = sl.holder;
    const on = !map && !(m.mode === 'dead' && m.goneAt <= Date.now());   // Олег 13.10: правило «прятать моба у камеры» убрано — оно прятало дерущихся скелетов
    if (h.enabled !== on) h.enabled = on;
    if (!on) return;
    const fall = m.mode === 'dead' ? Math.min(1, m.t / 0.7) : 0, fe = fall * fall * (3 - 2 * fall);
    const hop = m.boss && m.mode === 'attack' && m.style === 1 ? Math.sin(Math.PI * Math.min(1, m.swingT / (def.swing * (m.swK ?? 1) * 0.6))) * 2.2 : 0;   // Дрон 07.11: прыжок Стража — взлетает над землёй
    h.setPosition(this.mobPos(m, 0.2 * fe + hop));
    H.orient(h, this.dirOf(m.x, m.z), 0, this.fwdOf(m.fx, m.fz));
    if (fe > 0) { if (def.kind === 'wolf') h.rotateLocal(0, 0, 88 * fe); else h.rotateLocal(-86 * fe, 0, 0); }
    else if ((m.daze ?? 0) > 0) { const k = Math.min(1, m.daze! / 0.25); h.rotateLocal((-8 + Math.sin(this.T * 9) * 5) * k, Math.sin(this.T * 13 + m.i) * 16 * k, Math.sin(this.T * 7.3) * 11 * k); }   // ошеломлён: шатается
    else if (m.flinch > 0) h.rotateLocal(-(def.kind === 'skel' ? 26 : 18) * Math.sin(Math.PI * Math.min(1, m.flinch / FLINCH)), 0, 0);   // отшатнулся назад
    if (m.mode === 'dead' && (m.loot > 0 || (m.bp || 0) > 0) && m.t > 0.7) {
      H.tag('cave' + m.slot, this.mobPos(m, 1.3), '<div style="font:900 20px system-ui,sans-serif;text-align:center;text-shadow:0 0 8px #ffc83c,0 0 3px #000">🎒</div>' + `<div style="font:900 13px system-ui,sans-serif;color:#ffe08a;text-align:center;text-shadow:0 0 8px #ffc83c,0 1px 3px #000">${m.loot > 0 ? '💰 ' + Math.floor(m.loot).toLocaleString('ru-RU') : ''}${m.bp ? (m.loot > 0 ? ' · ' : '') + '📜 ×' + m.bp : ''}</div>`);   // Олег 01.11: сколько золота в теле
    }
    const ph = m.mode === 'attack' ? Math.min(1, m.swingT / (def.swing * (m.swK ?? 1))) : 0;
    if (def.kind === 'skel' && sl.skel) {
      if (sl.skel.bow && sl.skel.bow.enabled !== !!m.arch) sl.skel.bow.enabled = !!m.arch;   // Дрон 17.10 (2): лук — только у лучника
      if (m.mode === 'dead') sl.skel.reset();
      else {
        if (m.speed > 0.2) sl.skel.update(dt * Math.max(0.7, Math.min(2.2, m.speed / 2.4))); else sl.skel.reset();
        if (m.arch && sl.hrig && (m.mode === 'attack' || (m.mode === 'chase' && m.recT > 0))) { sl.hrig.setUp(h.up); sl.hrig.aimBow(1, 0, m.mode === 'attack' ? Math.min(1, m.swingT / ARCH_DRAW) * 0.55 : 0.8); }
        else if (m.mode === 'attack' && sl.hrig) { sl.hrig.setUp(h.up); sl.hrig.swingSword(ph); }
      }
    } else if (def.kind === 'wolf' && sl.body) {
      const bite = m.mode === 'attack' ? Math.sin(Math.PI * ph) : 0, k = m.mode === 'dead' ? 0 : Math.min(1, m.speed / 5);
      const g = this.T * 10 + m.i * 1.7, amp = sl.beast ? 0.3 : 1;
      sl.body.setLocalPosition(0, Math.abs(Math.sin(g)) * 0.16 * k * amp + bite * 0.25, bite * 0.9);
      sl.body.setLocalEulerAngles(Math.sin(g * 2 + 0.6) * 7 * k * amp - bite * 14 * (sl.beast ? 0.4 : 1), 0, 0);
      if (sl.beast && m.mode !== 'dead') sl.beast.update(dt, m.speed, bite, false, 0);
    } else if (sl.mrig) {
      sl.mrig.update(dt, m.mode === 'chase' || m.mode === 'return' ? m.speed : 0, { perch: false, spread: m.mode === 'dead', air: m.mode === 'dead', atk: ph, sniff: false });
    }
    qiGlow(h, !m.boss && def.kind === 'morak' && FLOORS[this.floor]?.kind === 'morak' ? 'cmorak' : '', 0, m.mode !== 'dead');   // QI-LIT 18.12
    const mc = this.cellAt(m.x, m.z), mp = mc >= 0 && this.hf.length ? this.hf[mc]! : -1;
    if (m.mode !== 'dead' && mp >= 0 && mp <= 6) {   // метка — только у тех, до кого рукой подать (не через полпещеры)
      const name = m.boss ? '👑 ' + t('k.cave_boss') : def.kind === 'skel' ? (m.arch ? '🏹💀 ' : '💀 ') + t('k.cave_skel') : def.kind === 'wolf' ? '🐺 ' + t('k.wolf') : '👁 ' + t('k.morak');
      H.tag('cave' + m.slot, this.mobPos(m, def.h * (def.kind === 'skel' ? m.sc / 1.15 : 1) + 0.7),
        (!m.boss && def.kind === 'morak' && FLOORS[this.floor]?.kind === 'morak' ? qiTagHtml('cmorak', 0) : '') + `<div style="font:900 13px system-ui,sans-serif;color:#ffe3c0;text-align:center;text-shadow:0 1px 3px #000,0 0 6px #000">${mobName(name, m.lvl, m)}</div>`
        + (m.boss || m.hp < m.maxHp || m.mode === 'chase' || m.mode === 'attack' ? H.hpBar(m.hp, m.maxHp, 'linear-gradient(90deg,#7a1d1d,#ff7a5a)') : ''));
    }
  }

  /** Дрон 20.10: план этажа для карты (клетки в долях сетки: i — вдоль t1, j — вдоль t2). */
  mapInfo(heroFwd: pc.Vec3): CaveMapInfo | null {
    if (!this.active || !this.G) return null;
    const G = this.G, ij = (x: number, z: number): [number, number] => [x / CELL + G / 2, z / CELL + G / 2];
    const cc = (c: number): [number, number] => [c % G + 0.5, Math.floor(c / G) + 0.5];
    const [hx, hz] = this.localOf(this.host.heroDir());
    const now = Date.now();
    return {
      G, open: this.open, floor: this.floor, floors: FLOORS.length,
      start: cc(this.startC), end: cc(this.endC), dragon: this.solidC >= 0 ? cc(this.solidC) : null,
      hero: ij(hx, hz), fwd: [heroFwd.dot(this.t1), heroFwd.dot(this.t2)],
      mobs: this.mobs.filter((m) => this.live(m)).map((m) => ij(m.x, m.z)),
      bodies: this.mobs.filter((m) => (m.loot > 0 || (m.bp || 0) > 0) && this.corpse(m, now)).map((m) => ij(m.x, m.z)),
      items: this.items.map((it) => ij(it.x, it.z)),
    };
  }

  /** Герой пал — мобы расходятся по постам. */
  heroLost(): void {
    for (const m of this.mobs) if (m.mode === 'chase' || m.mode === 'attack') { m.mode = 'return'; m.t = 0; }
  }

  destroy(): void {
    this.destroyed = true;
    this.active = false;
    this.clear();
    this.mobs = [];
  }
}

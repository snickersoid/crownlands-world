// Claude 20.10 (Алексей): «Цитадель» — огромный замок на летающем острове в космосе над планетой мира; по трём дорогам идут волны чудищ.
// v2 (Алексей: «не в нашем стиле… отдельный остров в космосе висит, как спутник»): остров висит над планетой, внизу видна
// настоящая планета мира со своей атмосферой и облаками (камера Цитадели рисует и слои мира), земля и скалы — текстурами мира,
// солнце — то же, что в мире.
// Игрок ставит у дорог башни, улучшает их и сам замок; замок держится, пока цел. Классический Tower Defense во вселенной Кроунвиля.
// Рисуется тем же движком, что и мир, но в своём слое и своей камерой (как «Недра»): мир на это время стоит (timeScale 0).
// Первая версия — одиночная оборона на устройстве. Общий замок для всех игроков, общая казна и награды — следующим этапом (сервер).
// Доступ решает access.ts (CITADEL_IDS). Модуль грузится только при входе.
import * as pc from 'playcanvas';
import { Q_LEVEL } from '../environment/quality';
import { SpriteFx } from '../environment/sprite-fx';
import { BeastRig } from '../entities/beast-rig';   // Алексей 21.10: олени «плавают» — ноги, шея, хвост двигает код, как в мире   // покадровые эффекты боя основной игры (OpenGameArt, CC0)

export interface CitadelOpts {
  app: pc.AppBase;
  /** Загрузчик моделей мира (кэш общий с миром). */
  glb?: (url: string) => Promise<pc.ContainerResource | null>;
  /** Свой звук (чтобы его не глушили вместе со звуками мира). */
  ownAudio?: (c: AudioContext) => void;
  /** Где висит остров: центр (мировые координаты), «верх» острова и направление «вперёд». Без него — в начале координат. */
  anchor?: { pos: pc.Vec3; up: pc.Vec3; fwd: pc.Vec3 };
  /** Слои камеры мира — их рисует и наша камера (видна планета с атмосферой). */
  worldLayers?: number[];
  /** Камера мира: рисуем ею (вторая камера с её буферами роняла WebGL на ПК Алексея). */
  worldCam?: pc.Entity;
  /** Солнце мира: направление НА солнце, цвет и сила. */
  sun?: () => { dir: pc.Vec3; col: pc.Color; k: number } | null;
  /** Пересчитать атмосферу мира под нашу камеру (мировые координаты). */
  atmo?: (camPos: pc.Vec3) => void;
  onExit: () => void;
}

// ═════════════════════════════ данные игры ═════════════════════════════
type TKind = 'archer' | 'ballista' | 'frost' | 'fire' | 'cannon';
interface TowerDef { name: string; icon: string; cost: number; dmg: number; range: number; rate: number; speed: number; splash?: number; slow?: number; col: number[]; shot: number[]; desc: string }
const TOWERS: Record<TKind, TowerDef> = {
  archer: { name: 'Лучники', icon: '🏹', cost: 70, dmg: 10, range: 17, rate: 0.55, speed: 46, col: [0.33, 0.52, 0.24], shot: [1, 0.86, 0.5], desc: 'Быстро стреляют по одной цели' },
  ballista: { name: 'Баллиста', icon: '🎯', cost: 120, dmg: 46, range: 25, rate: 1.9, speed: 60, col: [0.5, 0.36, 0.22], shot: [0.95, 0.95, 1], desc: 'Тяжёлый болт, пробивает броню' },
  frost: { name: 'Башня льда', icon: '❄️', cost: 100, dmg: 7, range: 15, rate: 1.0, speed: 30, splash: 3.2, slow: 0.45, col: [0.3, 0.55, 0.78], shot: [0.55, 0.92, 1], desc: 'Замедляет врагов вокруг цели' },
  fire: { name: 'Огненная', icon: '🔥', cost: 150, dmg: 26, range: 20, rate: 2.3, speed: 24, splash: 4.6, col: [0.62, 0.24, 0.16], shot: [1, 0.45, 0.12], desc: 'Огненный шар по площади' },
  cannon: { name: 'Пушка', icon: '💣', cost: 170, dmg: 52, range: 34, rate: 2.7, speed: 34, splash: 4.6, col: [0.3, 0.3, 0.32], shot: [0.25, 0.22, 0.2], desc: 'Ядра со стены по площади' },
};
const T_ORDER: TKind[] = ['archer', 'ballista', 'frost', 'fire'];   // у дорог; пушка — только на стене
const MAX_LVL = 3;
const upCost = (k: TKind, lvl: number): number => Math.round(TOWERS[k].cost * (0.75 + 0.35 * lvl));
const lvlDmg = (lvl: number): number => Math.pow(1.65, lvl - 1);
const lvlRange = (lvl: number): number => 1 + 0.15 * (lvl - 1);   // Алексей 21.10: чем выше башня (ярус на 2-м и 3-м уровне), тем дальше бьёт
const BUILD_T = 3, UP_T = [0, 5, 8];   // с — стройка и улучшение до уровня 2/3 (время игры: ×2/×3 ускоряет)
const sstep = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// v7 (Алексей 21.10): башни на крепостной стене — бастион с лучниками или пушкой, три уровня
type WKind = 'archer' | 'cannon';
const WALL_W: Record<WKind, { name: string; icon: string; cost: number; up: number[]; dmg: number; range: number; rate: number; desc: string }> = {
  archer: { name: 'Лучники на стене', icon: '🏹', cost: 90, up: [120, 200], dmg: 13, range: 30, rate: 0.75, desc: 'Стрелы со стены по ближним врагам' },
  cannon: { name: 'Пушка на стене', icon: '💣', cost: 170, up: [190, 300], dmg: 52, range: 34, rate: 2.7, desc: 'Ядра по площади, бьют далеко' },
};
// укрепления замка и кузница: цены по уровням (длина = предел)
const FORT = {
  moat: { name: 'Ров с водой', icon: '🌊', cost: [220, 360], desc: ['враги у стен идут медленнее', 'колья во рву ранят врагов'] },
  pal: { name: 'Частокол', icon: '🪵', cost: [160, 250, 360], desc: ['принимает удары первым', 'крепче и выше', 'двойной частокол'] },
  oil: { name: 'Котлы со смолой', icon: '🔥', cost: [200, 330], desc: ['над воротами: льют смолу на врагов', 'больше смолы, чаще'] },
} as const;
const PAL_HP = [0, 150, 280, 430];
const FORGE = {
  dmg: { name: 'Наконечники', icon: '⚒️', desc: 'урон всех башен +12%' },
  rng: { name: 'Дальнобойность', icon: '🔭', desc: 'дальность всех башен +6%' },
  rate: { name: 'Скорострельность', icon: '⚡', desc: 'все башни стреляют на 7% чаще' },
} as const;
type FKey = keyof typeof FORGE;
const FORGE_MAX = 5;
const forgeCost = (l: number): number => Math.round(150 * (1 + l * 0.8));
const LANE_WAVES = 5;   // глава: столько волн по открытым дорогам, на последней — босс, после неё открывается следующий портал
const MOAT_IN = 38.5, MOAT_OUT = 44, PAL_R = 48.5;

type EKind = 'grunt' | 'scout' | 'wolf' | 'brute' | 'morak' | 'ghost' | 'knight' | 'boss' | 'dragon';
interface EnemyDef { name: string; model: string; h: number; hp: number; speed: number; armor: number; gold: number; dmg: number; fly?: number; boss?: boolean }
// Модели — из Кроунвиля (Meshy). enemy-regular/scout/brute в игре — заглушки (уточка, лиса, куб), их не берём.
const ENEMIES: Record<EKind, EnemyDef> = {
  grunt: { name: 'Мертвяк', model: 'walker', h: 2.0, hp: 60, speed: 3.6, armor: 0, gold: 6, dmg: 3 },
  scout: { name: 'Морак', model: 'planet_morak', h: 2.1, hp: 34, speed: 5.6, armor: 0, gold: 4, dmg: 2 },
  wolf: { name: 'Призрачный волк', model: 'planet_wolf', h: 1.5, hp: 42, speed: 6.6, armor: 0, gold: 5, dmg: 2 },
  brute: { name: 'Ледяной страж', model: 'frostblade_guardian', h: 2.9, hp: 230, speed: 2.4, armor: 5, gold: 14, dmg: 8 },
  morak: { name: 'Нефтяной бес', model: 'planet_oilfiend', h: 2.2, hp: 140, speed: 3.0, armor: 2, gold: 10, dmg: 5 },
  ghost: { name: 'Ведьма', model: 'planet_ghost', h: 2.0, hp: 80, speed: 4.6, armor: 0, gold: 8, dmg: 4, fly: 1.6 },
  knight: { name: 'Тёмный рыцарь', model: 'dark_knight_agent', h: 2.3, hp: 320, speed: 2.8, armor: 9, gold: 20, dmg: 10 },
  boss: { name: 'Лесной исполин', model: 'forest_warden_rigged', h: 6.4, hp: 2400, speed: 1.7, armor: 8, gold: 160, dmg: 30, boss: true },
  dragon: { name: 'Василиск', model: 'dragon_basilisk', h: 4.6, hp: 5200, speed: 2.2, armor: 6, gold: 320, dmg: 45, fly: 6, boss: true },
};

const START_GOLD = 450, GOLD_K = 1.2, CASTLE_HP = 100, WAVE_PAUSE = 22, MAP_R = 118, WALL_R = 30, ISL_R = MAP_R + 22;
const C = (r: number, g: number, b: number, a = 1): pc.Color => new pc.Color(r, g, b, a);
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const lsGet = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string): void => { try { localStorage.setItem(k, v); } catch { /* */ } };

interface Path { pts: pc.Vec3[]; acc: number[]; len: number }
interface Slot { x: number; z: number; tower: Tower | null; pad: pc.Entity; lane: number; dl: number; up: number }
interface Bld { t: number; dur: number; up: boolean; scaf: pc.Entity | null; bar: HTMLElement | null; fx: number }
interface WallT { bld: Bld | null; i: number; a: number; x: number; z: number; bx: number; bz: number; top: number; kind: WKind | null; lvl: number; cd: number; spent: number; kills: number; hold: pc.Entity | null }
interface Lane { root: pc.Entity; road: pc.Entity; mesh: pc.Mesh; full: number; gate: pc.Entity; open: boolean; t: number; dust: number; done: boolean }
interface Tower { bld: Bld | null; kind: TKind; lvl: number; slot: Slot; root: pc.Entity; head: pc.Entity; cd: number; spent: number; kills: number; glow?: pc.Entity }
interface Enemy { atPal?: boolean; kind: EKind; def: EnemyDef; path: Path; d: number; hp: number; max: number; speed: number; slowT: number; slowK: number; root: pc.Entity; body: pc.Entity; bar: pc.Entity; fg: pc.Entity; dead: boolean; dieT: number; wob: number; side: number; y: number }
interface Shot { e: pc.Entity; from: pc.Vec3; to: pc.Vec3; tgt: Enemy | null; t: number; dur: number; kind: TKind; dmg: number; arc: number; lvl: number; emitT: number; spin: number; src: { kills: number } | null }
interface Part { on: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; s0: number; s1: number; c: number[]; a0: number; g: number; drag: number; kind: 'add' | 'soft' | 'smoke' }
interface Fx { e: pc.Entity; t: number; dur: number; s0: number; s1: number; mi: pc.MeshInstance; a0: number }

let open: Citadel | null = null;
/** Открыть Цитадель (если уже открыта — ничего). */
export function openCitadel(o: CitadelOpts): void {
  if (open) return;
  try { new Citadel(o); } catch (e) {
    console.warn('[citadel]', e);
    const c = open as Citadel | null;
    open = null;
    try { c?.kill(); } catch { /* */ }
    o.onExit();
  }
}
export function citadelOpen(): boolean { return !!open; }

class Citadel {
  private o: CitadelOpts;
  private app: pc.AppBase;
  private ov: HTMLDivElement;
  private ui: Record<string, HTMLElement> = {};
  private layer: pc.Layer;
  private root: pc.Entity;
  private cam: pc.Entity;
  private dpr0 = 1;
  private camsOff: pc.CameraComponent[] = [];
  private hudVis: { el: HTMLElement; v: string }[] = [];
  private scene0: { amb: pc.Color; fogType: string; fogColor: pc.Color; fogStart: number; fogEnd: number; fogDensity: number } | null = null;
  private mats = new Map<string, pc.StandardMaterial>();
  private texs: pc.Texture[] = [];
  private meshes: pc.Mesh[] = [];
  private ringCache = new Map<number, pc.Mesh>();
  private closing = false;
  private last = performance.now();
  // камера
  private tx = 0; private tz = 6; private yaw = 0.6; private pitch = 0.5; private dist = 185;
  private ptrs = new Map<number, { x: number; y: number; x0: number; y0: number; t0: number }>();
  private pinch0 = 0; private dist0 = 0; private mid0: { x: number; y: number } | null = null;
  private keys = new Set<string>();
  // игра
  private paths: Path[] = [];
  private slots: Slot[] = [];
  private towers: Tower[] = [];
  private enemies: Enemy[] = [];
  private shots: Shot[] = [];
  private fxs: Fx[] = [];
  private gold = START_GOLD;
  private hp = CASTLE_HP; private hpMax = CASTLE_HP;
  private wave = 0; private waveT = WAVE_PAUSE; private spawning: { kind: EKind; path: number; at: number }[] = []; private waveClock = 0;
  private speed = 1; private paused = false; private over = false;
  private kills = 0; private best = Number(lsGet('cit:best') || 0);
  private wallLvl = 0; private archLvl = 0; private keepCd = 0;
  private sel: Slot | null = null; private selCastle = false;
  // v7: главы (порталы открываются по одному), башни стены, укрепления, кузница
  private lanes: Lane[] = [];
  private nOpen = 0;
  private wallTs: WallT[] = [];
  private selWall: WallT | null = null;
  private tab: 'castle' | 'fort' | 'forge' = 'castle';
  private wallTop = 9; private gateTop = 13;
  private gateAs: number[] = [];
  private moatLvl = 0; private palLvl = 0; private palHp = 0; private oilLvl = 0; private oilCd = 0;
  private forge: Record<FKey, number> = { dmg: 0, rng: 0, rate: 0 };
  private fortGroup = -1;
  private moatEnt: pc.Entity | null = null; private moatMat: pc.StandardMaterial | null = null;
  private palEnts: pc.Entity[] = [];
  private bridgeAng: number[] = [];
  private palDs: number[] = []; private spikeEnts: pc.Entity[] = []; private bridges: pc.Entity[] = [];
  private pots: { x: number; z: number; cx: number; cy: number; cz: number; ent: pc.Entity }[] = [];
  private fD = (): number => 1 + 0.12 * this.forge.dmg;
  private fR = (): number => 1 + 0.06 * this.forge.rng;
  private fT = (): number => 1 - 0.07 * this.forge.rate;
  private selRing: pc.Entity | null = null; private rangeRing: pc.Entity | null = null;
  private keepTop = new pc.Vec3(0, 24, 0);
  private sunE: pc.Entity | null = null;
  private cloudsD: { x: number; y: number; z: number; w: number; h: number }[] = [];
  private fx: { add: Quads; soft: Quads; smoke: Quads; cloud: Quads; mist: Quads; fog: Quads; drip: Quads } | null = null;   // эффекты: одна сетка — один вызов отрисовки
  private shotPool = new Map<string, pc.Entity[]>();   // снаряды из запаса, а не новые сущности на каждый выстрел
  private texCache = new Map<string, pc.Texture | null>();
  private up = new pc.Vec3(0, 1, 0);
  private camOwn = true;
  private ownLayer = true;
  private mq: (() => void)[] = [];
  private ld = { imp: 0, impOk: 0, late: 0, lateOk: 0, t0: performance.now(), shown: true, frame: 0, ft: 0 };   // загрузочный экран   // очередь появления моделей: по две за кадр
  private reveal: pc.Entity[] = [];   // примитивы вне пачек: включаем понемногу
  private cam0: { fov: number; near: number; far: number; layers: number[]; pos: pc.Vec3; rot: pc.Quat } | null = null;
  private shadowsOn = Q_LEVEL >= 1;   // «Слабая» графика — без теней
  private lush = Q_LEVEL >= 2 ? 1 : Q_LEVEL === 1 ? 0.7 : 0.45;   // доля деревьев и камней по качеству графики
  private batch = -1;
  private staticPhase = false;
  private casting = false;
  private statics: pc.RenderComponent[] = [];
  private falls: { m: pc.StandardMaterial; sp: number }[] = [];
  private torches: { e: pc.Entity; ph: number }[] = [];
  private fallPts: { x: number; z: number; a: number }[] = [];
  // частицы: общий запас плоскостей «лицом к камере», три общих материала; цвет и прозрачность — параметрами экземпляра
  private parts: Part[] = [];
  private fired = 0;
  private catchKind = -2;
  private partFree: Part[] = [];
  private pMats: Record<'add' | 'soft' | 'smoke', pc.StandardMaterial> | null = null;
  private fogSheets: { y: number; sz: number; sp: number; ph: number; r: number }[] = [];
  private floaters: { e: pc.Entity; p: pc.Vec3; r: pc.Vec3; ph: number; sp: number }[] = [];
  private mists: { x: number; y: number; z: number; ph: number; s: number; sp: number }[] = [];
  private drips: { x: number; y: number; z: number; vy: number }[] = [];
  private edgeFn: ((a: number) => number) | null = null;
  private flags: pc.Entity[] = [];
  private decoGroup = -1;   // декор острова — отдельная пачка (собирается один раз, когда всё загрузилось)
  private animals: { e: pc.Entity; kind: 'deer' | 'rabbit' | 'eagle'; x: number; z: number; tx: number; tz: number; sp: number; wait: number; ph: number; y: number; anim: pc.AnimComponent | null; rig: BeastRig | null }[] = [];
  private sfx: SpriteFx | null = null;
  private glows: { e: pc.Entity; x: number; y: number; z: number; col: number[]; t: number }[] = [];
  private labels: { el: HTMLElement; p: pc.Vec3; t: number }[] = [];
  private modelCache = new Map<string, Promise<pc.ContainerResource | null>>();
  private snd: Snd | null = null;
  private t = 0;
  private onKey = (e: KeyboardEvent): void => this.key(e);
  private onUpdate = (): void => { const n = performance.now(), dt = Math.min(0.05, (n - this.last) / 1000); this.last = n; this.tick(dt); };
  private onPre = (): void => { this.placeCam(); if (this.shake > 0) { const k = this.shake * 0.8; this.cam.translate(rnd(-k, k), rnd(-k, k), rnd(-k, k)); } this.applyScene(); };
  private onResize = (): void => this.layout();
  private cloudDay = -1;
  private uiDirty = false; private goldSeen = -1; private nextHtml = '';
  private introText: string[] = [];
  private askSell = false;   // Алексей 21.10: продажа башни и разбор бастиона — только с подтверждением
  private sndT = 0;
  private onBlur = (): void => this.keys.clear();   // аудит 21.10: Alt+Tab с зажатой клавишей — камера сама уезжала

  constructor(o: CitadelOpts) {
    open = this;
    this.o = o;
    this.app = o.app;
    this.ov = document.createElement('div');
    this.ov.id = 'cit-ov';
    this.ov.innerHTML = UI_HTML;
    const st = document.createElement('style');
    st.textContent = UI_CSS;
    this.ov.appendChild(st);
    document.body.appendChild(this.ov);
    const kg = document.querySelector('#kg-ov') as HTMLElement | null;
    const sat = getComputedStyle(kg || document.documentElement).getPropertyValue('--kg-sat').trim();
    if (sat) this.ov.style.setProperty('--cit-sat', sat);
    this.ov.querySelectorAll('[id]').forEach((el) => { this.ui[el.id] = el as HTMLElement; });
    const cv = this.app.graphicsDevice.canvas as HTMLCanvasElement;
    if (kg) { this.hudVis.push({ el: kg, v: kg.style.visibility }); kg.style.visibility = 'hidden'; }
    if (cv) { this.hudVis.push({ el: cv, v: cv.style.visibility }); cv.style.visibility = 'visible'; }
    // 20.10 (журнал Алексея 20:16: WebGL сбрасывался через секунду после входа): свой слой и свой свет заставляли разом
    // компилировать десятки шейдеров (даже для моделей, что уже есть в мире) — сторож видеокарты в Telegram это рубит.
    // Рисуемся в слое МИРА под его солнцем: шейдеры у моделей мира уже готовы, новые компилируются понемногу (очередь ниже).
    const wl = o.worldCam ? this.app.scene.layers.getLayerById(pc.LAYERID_WORLD) : null;
    if (wl) { this.layer = wl; this.ownLayer = false; }
    else { this.layer = new pc.Layer({ name: 'cit-layer' }); this.app.scene.layers.push(this.layer); }
    this.root = new pc.Entity('cit-root', this.app);
    this.app.root.addChild(this.root);
    const an = o.anchor;
    if (an) {   // остров: свои оси (y — «верх» острова), центр — на якоре
      const up = an.up.clone().normalize(), f0 = an.fwd.clone().sub(up.clone().mulScalar(an.fwd.dot(up)));
      if (f0.lengthSq() < 1e-6) f0.set(1, 0, 0);
      f0.normalize();
      const x = new pc.Vec3().cross(up, f0).normalize();
      const m = new pc.Mat4().set([x.x, x.y, x.z, 0, up.x, up.y, up.z, 0, f0.x, f0.y, f0.z, 0, 0, 0, 0, 1]);
      this.root.setRotation(new pc.Quat().setFromMat4(m));
      this.root.setPosition(an.pos);
      this.up.copy(up);
    }
    const wc = o.worldCam?.camera;
    if (wc && o.worldCam) {
      // 20.10 (вылет «устройство не поддерживается» на ПК Алексея): рисуем КАМЕРОЙ МИРА — без второй камеры и второго набора
      // буферов кадра. Добавляем ей наш слой, ставим свой угол обзора; при выходе всё возвращаем.
      this.cam = o.worldCam; this.camOwn = false;
      this.cam0 = { fov: wc.fov, near: wc.nearClip, far: wc.farClip, layers: [...wc.layers], pos: this.cam.getPosition().clone(), rot: this.cam.getRotation().clone() };
      if (this.ownLayer) wc.layers = [...new Set([...wc.layers, this.layer.id])];
      wc.fov = 52; wc.nearClip = 1; wc.farClip = 16000;
      for (const c of this.app.root.findComponents('camera') as pc.CameraComponent[]) if (c !== wc && c.enabled && c.entity.enabled) { c.enabled = false; this.camsOff.push(c); }
    } else {
      this.cam = new pc.Entity('cit-cam', this.app);
      const lay = [...new Set([...(o.worldLayers ?? []), this.layer.id])];
      this.cam.addComponent('camera', { clearColor: C(0, 0, 0.004), fov: 52, nearClip: 1, farClip: 16000, layers: lay, priority: 50 });
      for (const c of this.app.root.findComponents('camera') as pc.CameraComponent[]) if (c.enabled && c.entity.enabled) { c.enabled = false; this.camsOff.push(c); }
      this.app.root.addChild(this.cam);
    }
    const sc = this.app.scene;
    this.scene0 = { amb: sc.ambientLight.clone(), fogType: sc.fog.type, fogColor: sc.fog.color.clone(), fogStart: sc.fog.start, fogEnd: sc.fog.end, fogDensity: sc.fog.density };
    this.applyScene();
    // 20.10 (вылет на ПК Алексея): своя CameraFrame поверх мировой — второй набор полноэкранных буферов; на большом мониторе
    // это лишние сотни МБ видеопамяти и сброс WebGL. Обходимся тон-маппингом камеры. Плотность пикселей — не выше 1.5, пока мы здесь.
    try { this.cam.camera!.toneMapping = pc.TONEMAP_ACES; } catch { /* */ }
    const gd = this.app.graphicsDevice;
    this.dpr0 = gd.maxPixelRatio;
    gd.maxPixelRatio = Math.min(this.dpr0 || 1, 1.5);
    this.batch = this.app.batcher.addGroup('cit-static', false, 160, undefined, [this.layer.id]).id;   // пачки — в наш слой
    this.fortGroup = this.app.batcher.addGroup('cit-fort', false, 160, undefined, [this.layer.id]).id;
    this.decoGroup = this.app.batcher.addGroup('cit-deco', false, 160, undefined, [this.layer.id]).id;   // v7: то, что появляется по ходу игры (площадки новых дорог, частокол, колья)
    this.staticPhase = true;
    this.build();
    this.staticPhase = false;
    // группу пачек ставим сеттером после создания: через данные addComponent движок её не регистрирует (пачек выходило 0)
    try { for (const r of this.statics) r.batchGroupId = this.batch; this.app.batcher.generate([this.batch]); } catch (e) { console.warn('[citadel] batch', e); }
    this.statics = [];
    if (!this.ownLayer) {   // всё, что не попало в пачки, показываем понемногу (новые шейдеры — порциями)
      const walk = (e: pc.Entity): void => { for (const c of e.children as pc.Entity[]) { if (c.render && c.enabled && c.render.batchGroupId < 0 && !this.reveal.includes(c)) { c.enabled = false; this.reveal.push(c); } else if (!c.render) walk(c); } };
      walk(this.root);
    }
    this.bindInput();
    this.app.on('update', this.onUpdate);
    this.app.on('prerender', this.onPre);
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKey, true);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onBlur);
    this.snd = Snd.make(o.ownAudio);
    try { this.sfx = new SpriteFx(this.app, () => this.cam); this.sfx.warm(); } catch { this.sfx = null; }
    this.layout();
    this.hud();
    this.placeCam();
    this.ui['cit-fade']!.style.opacity = '0';   // дальше закрывает экран загрузки
    this.introText = ['Цитадель', 'Открывается первый портал. Ставьте башни на площадки у дороги, нажмите на башню стены или на замок — там укрепления.'];
  }
  /** Туман и общий свет — наши, пока мы здесь (мир переписывает их в своём кадре). */
  private applyScene(): void {
    const sc = this.app.scene;
    const s = this.o.sun?.() ?? null;
    const day = s ? Math.max(0, Math.min(1, s.dir.dot(this.up) * 2.2 + 0.35)) : 1;
    // Алексей 21.10 («ночью очень темно, ничего не видно»): ночью общий свет не ниже сумерек, с холодным лунным оттенком
    sc.ambientLight = C(0.42, 0.44, 0.5 + 0.08 * (1 - day));
    if (!this.sunE && s) this.moonWorldSun(s, day);
    const cl = this.mats.get('cloud');
    if (cl && Math.abs(day - this.cloudDay) > 0.01) { this.cloudDay = day; const k = 0.32 + 0.6 * day; cl.emissive = C(k * 0.96, k * 0.97, k + 0.06 * (1 - day)); cl.update(); }   // аудит 21.10: не каждый кадр
    sc.fog.type = pc.FOG_NONE;
    if (this.sunE && s) {   // наш свет — с той же стороны, что солнце мира; ночью — холодный лунный от противоположной
      const dir = day > 0.05 ? s.dir.clone() : s.dir.clone().mulScalar(-1);
      const q = new pc.Quat(), a = new pc.Vec3(0, 1, 0), ax = new pc.Vec3().cross(a, dir);
      const sn = ax.length(), cs = a.dot(dir);
      if (sn > 1e-5) q.setFromAxisAngle(ax.mulScalar(1 / sn), Math.atan2(sn, cs) * pc.math.RAD_TO_DEG); else if (cs < 0) q.setFromEulerAngles(180, 0, 0);
      this.sunE.setRotation(q);
      const l = this.sunE.light!;
      if (day > 0.05) { l.color = s.col; l.intensity = 0.4 + 1.1 * day * Math.max(0.6, s.k); } else { l.color = C(0.6, 0.7, 1); l.intensity = 0.85; }
    }
    if (this.o.atmo) try { this.o.atmo(this.cam.getPosition()); } catch { /* */ }
  }

  private rangeMesh: pc.Mesh | null = null;
  private sun0: { l: pc.LightComponent; rot: pc.Quat; col: pc.Color; k: number; moon?: boolean }[] | null = null;
  /** Цитадель рисуется в слое мира под его солнцем (своё солнце роняло WebGL у Алексея). Ночью солнце мира под горизонтом —
   *  пока мы здесь, его же направленный свет становится луной: сверху-сбоку, холодный и достаточно яркий. Днём не трогаем.
   *  При выходе всё возвращается как было (kill). */
  private moonWorldSun(s: { dir: pc.Vec3; col: pc.Color; k: number }, day: number): void {
    if (!this.sun0) this.sun0 = (this.app.root.findComponents('light') as pc.LightComponent[])
      .filter((l) => l.type === 'directional' && l.enabled && l.entity.enabled)
      .map((l) => ({ l, rot: l.entity.getRotation().clone(), col: l.color.clone(), k: l.intensity }));
    const night = 1 - Math.min(1, day / 0.45);   // 0 — день, 1 — глубокая ночь
    for (const o of this.sun0) {
      if (night <= 0) {   // день: как в мире (если перед этим была наша луна — вернуть)
        if (o.moon) { o.l.entity.setRotation(o.rot); o.l.color = o.col; o.l.intensity = o.k; o.moon = false; }
        continue;
      }
      o.moon = true;
      // луна: высоко над островом и чуть сбоку, чтобы стены и башни были объёмными
      const md = this.up.clone().mulScalar(0.85).add(s.dir.clone().sub(this.up.clone().mulScalar(s.dir.dot(this.up))).normalize().mulScalar(-0.5)).normalize();
      const q = new pc.Quat(), a = new pc.Vec3(0, 1, 0), ax = new pc.Vec3().cross(a, md), sn = ax.length(), cs = a.dot(md);
      if (sn > 1e-5) q.setFromAxisAngle(ax.mulScalar(1 / sn), Math.atan2(sn, cs) * pc.math.RAD_TO_DEG);
      o.l.entity.setRotation(q);
      o.l.color = C(0.72 + 0.28 * (1 - night), 0.8 + 0.2 * (1 - night), 1);
      o.l.intensity = Math.max(o.k * (1 - night), 1.05 * night + 0.6 * (1 - night));
    }
  }
  private restoreWorldSun(): void {
    for (const o of this.sun0 ?? []) try { o.l.entity.setRotation(o.rot); o.l.color = o.col; o.l.intensity = o.k; } catch { /* */ }
    this.sun0 = null;
  }

  // ═════════════════════════════ материалы и примитивы ═════════════════════════════
  private mat(key: string, o: { d?: number[]; e?: number[]; ei?: number; op?: number; gloss?: number; dmap?: pc.Texture; tile?: number; two?: boolean; unlit?: boolean; wtex?: string; wtile?: number; bump?: number; wnorm?: string } = {}): pc.StandardMaterial {
    let m = this.mats.get(key);
    if (m) return m;
    m = new pc.StandardMaterial();
    const d = o.d ?? [0.7, 0.7, 0.7];
    m.diffuse = C(d[0]!, d[1]!, d[2]!);
    if (o.e) { m.emissive = C(o.e[0]!, o.e[1]!, o.e[2]!); m.emissiveIntensity = o.ei ?? 1; }
    if (o.op !== undefined) { m.opacity = o.op; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; }
    m.gloss = o.gloss ?? 0.25; m.metalness = 0; m.useMetalness = true;
    if (o.dmap) {
      m.diffuseMap = o.dmap;
      if (o.tile) { m.diffuseMapTiling = new pc.Vec2(o.tile, o.tile); }
    }
    if (o.two) m.cull = pc.CULLFACE_NONE;
    if (o.unlit) { m.useLighting = false; m.useFog = false; }
    m.update();
    this.mats.set(key, m);
    if (o.wnorm) {   // светлый камень: цвет свой, от мира — только рельеф поверхности
      const mm = m, t = o.wtile ?? 1;
      this.worldTex(o.wnorm + '/normal.jpg', (tx) => { mm.normalMap = tx; mm.normalMapTiling = new pc.Vec2(t, t); mm.bumpiness = o.bump ?? 1; mm.update(); });
    }
    if (o.wtex) {   // текстура мира: assets/textures/<wtex>/color.jpg + normal.jpg
      const mm = m, t = o.wtile ?? 1;
      this.worldTex(o.wtex + '/color.jpg', (tx) => { mm.diffuseMap = tx; mm.diffuseMapTiling = new pc.Vec2(t, t); mm.update(); });
      this.worldTex(o.wtex + '/normal.jpg', (tx) => { mm.normalMap = tx; mm.normalMapTiling = new pc.Vec2(t, t); mm.bumpiness = o.bump ?? 0.8; mm.update(); });
    }
    return m;
  }
  private texWait = new Map<string, ((t: pc.Texture) => void)[]>();
  private texAssets: pc.Asset[] = [];
  private worldTex(path: string, cb: (t: pc.Texture) => void): void {
    const hit = this.texCache.get(path);
    if (hit) { cb(hit); return; }
    const wait = this.texWait.get(path);
    if (wait) { wait.push(cb); return; }   // аудит 21.10: одна загрузка на путь (было до 5 копий rock/normal в видеопамяти)
    this.texWait.set(path, [cb]);
    this.app.assets.loadFromUrl('assets/textures/' + path, 'texture', (err, asset) => {
      const cbs = this.texWait.get(path) ?? []; this.texWait.delete(path);
      if (asset) this.texAssets.push(asset);
      if (err || !asset?.resource || this.closing) return;
      const t = asset.resource as pc.Texture;
      t.addressU = pc.ADDRESS_REPEAT; t.addressV = pc.ADDRESS_REPEAT; t.anisotropy = 4;
      this.texCache.set(path, t);
      for (const f of cbs) f(t);
    });
  }
  /** Локальная точка острова → мировая. */
  private W(v: pc.Vec3): pc.Vec3 { return this.root.getWorldTransform().transformPoint(v, new pc.Vec3()); }
  private tex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): pc.Texture {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d')!;
    draw(g, w, h);
    const t = new pc.Texture(this.app.graphicsDevice, { width: w, height: h, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, anisotropy: 4 });
    t.setSource(cv);
    this.texs.push(t);
    return t;
  }
  private prim(type: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, m: pc.Material, parent: pc.Entity = this.root, ry = 0): pc.Entity {
    const e = new pc.Entity('cit-' + type, this.app);
    const sm = m as pc.StandardMaterial, solid = sm.useLighting !== false && sm.blendType === pc.BLEND_NONE;   // BLEND_NONE в движке = 3, не 0
    e.addComponent('render', { type, material: m, castShadows: this.shadowsOn && this.casting && solid, receiveShadows: solid, layers: [this.layer.id] });
    if (this.staticPhase && solid) this.statics.push(e.render!);
    e.setLocalPosition(x, y, z);
    e.setLocalScale(sx, sy, sz);
    if (ry) e.setLocalEulerAngles(0, ry, 0);
    parent.addChild(e);
    return e;
  }
  /** Плоское кольцо (радиусы 1 и r0/1) — подсветка площадки, радиус выстрела, вспышки. */
  private ringMesh(inner: number): pc.Mesh {
    const hit = this.ringCache.get(inner);
    if (hit) return hit;
    const N = 64, pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(c * inner, 0, s * inner, c, 0, s);
      nrm.push(0, 1, 0, 0, 1, 0);
      uv.push(i / N, 0, i / N, 1);
      if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const m = new pc.Mesh(this.app.graphicsDevice);
    m.setPositions(pos); m.setNormals(nrm); m.setUvs(0, uv); m.setIndices(idx); m.update(pc.PRIMITIVE_TRIANGLES);
    this.meshes.push(m);
    m.incRefCount();   // общая сетка: вспышки уходят и приходят, а сетка живёт до выхода (иначе движок удалит её с последней вспышкой)
    this.ringCache.set(inner, m);
    return m;
  }
  private ring(x: number, y: number, z: number, r: number, inner: number, m: pc.Material, parent: pc.Entity = this.root): pc.Entity {
    const e = new pc.Entity('cit-ring', this.app);
    const mi = new pc.MeshInstance(this.ringMesh(inner), m);
    e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false, layers: [this.layer.id] });
    e.setLocalPosition(x, y, z);
    e.setLocalScale(r, 1, r);
    parent.addChild(e);
    return e;
  }
  /** Точка пути на расстоянии d от портала. */
  private pathAt(p: Path, d: number): pc.Vec3 {
    const A = p.acc, P = p.pts;
    let i = 1; while (i < A.length - 1 && A[i]! < d) i++;
    const a = P[i - 1]!, b = P[i]!, k = Math.max(0, Math.min(1, (d - A[i - 1]!) / Math.max(1e-6, A[i]! - A[i - 1]!)));
    return new pc.Vec3(a.x + (b.x - a.x) * k, 0, a.z + (b.z - a.z) * k);
  }
  /** Дорога одной лентой вдоль пути (от портала к воротам): треугольники идут по порядку — их число и есть «докуда проросла». */
  private roadMesh(p: Path, w: number): pc.Mesh {
    const S: pc.Vec3[] = [];
    for (let d = 0; d < p.len; d += 1.1) S.push(this.pathAt(p, d));
    S.push(p.pts[p.pts.length - 1]!.clone());
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    let acc = 0;
    for (let i = 0; i < S.length; i++) {
      const a = S[Math.max(0, i - 2)]!, b = S[Math.min(S.length - 1, i + 2)]!;
      let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      if (i) acc += S[i]!.distance(S[i - 1]!);
      const hw = (w / 2) * (1 + 0.07 * Math.sin(acc * 0.53) + 0.04 * Math.sin(acc * 1.7));   // края чуть неровные, как у натоптанной дороги
      for (const s of [1, -1]) {
        const x = S[i]!.x - dz * hw * s, z = S[i]!.z + dx * hw * s;
        pos.push(x, 0.045, z); nrm.push(0, 1, 0); uv.push(x / 4.6, z / 4.6);
      }
      if (i < S.length - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const m = new pc.Mesh(this.app.graphicsDevice);
    m.setPositions(pos); m.setNormals(nrm); m.setUvs(0, uv); m.setIndices(idx); m.update(pc.PRIMITIVE_TRIANGLES);
    this.meshes.push(m);
    return m;
  }
  /** Открыть портал li: арка поднимается из-под земли со вспышкой, дорога прорастает к воротам, площадки встают из земли. */
  private openLane(li: number): void {
    const L = this.lanes[li];
    if (!L || L.open) return;
    L.open = true; L.t = 0; L.done = false;
    L.root.enabled = true;
    const walk = (e: pc.Entity): void => { for (const c of e.children as pc.Entity[]) { c.enabled = true; walk(c); } };
    walk(L.root);
    this.reveal = this.reveal.filter((e) => !L.root.children.includes(e));
    this.nOpen = Math.max(this.nOpen, li + 1);
    const s = this.paths[li]!.pts[0]!;
    this.burst(s.x, 4, s.z, 30, 9, 1.1, 0.8, 0.1, [1, 0.3, 0.7], 1, 'add', 3, 2);
    this.snd?.horn();
    if (li > 0) {   // камера показывает, откуда теперь пойдут враги
      const m = this.pathAt(this.paths[li]!, this.paths[li]!.len * 0.45);
      this.tx = m.x; this.tz = m.z; this.dist = Math.max(this.dist, 150);
      this.banner(li === 1 ? 'Открылся второй портал' : 'Открылся третий портал', 'Новая дорога и новые площадки под башни. Враги пойдут и отсюда.', 4.5);
    }
    if (this.moatLvl) this.addBridge(li);
  }
  private laneTick(dt: number): void {
    for (let li = 0; li < this.lanes.length; li++) {
      const L = this.lanes[li]!;
      if (!L.open || L.done) continue;
      L.t += dt;
      const P = this.paths[li]!;
      const gk = Math.min(1, L.t / 1.1), e = 1 - Math.pow(1 - gk, 3);
      const g0 = P.pts[0]!;
      L.gate.setLocalPosition(g0.x, -14 + 14 * e, g0.z);   // арка портала поднимается
      const rk = Math.max(0, Math.min(1, (L.t - 0.7) / 3.2)), rd = rk * P.len;
      const quads = Math.floor((L.full / 6) * rk);
      L.mesh.primitive[0]!.count = quads * 6;
      L.dust -= dt;
      if (rk > 0 && rk < 1 && L.dust <= 0) {   // пыль на кромке растущей дороги
        L.dust = 0.05;
        const f = this.pathAt(P, rd);
        this.burst(f.x, 0.4, f.z, 3, 2.2, 0.8, 0.8, 2.4, [0.72, 0.64, 0.52], 0.5, 'smoke', -0.4);
      }
      for (const s of this.slots) {
        if (s.lane !== li) continue;
        if (s.up < 0 && rd >= s.dl) { s.up = 0; this.puff(s.x, 0.4, s.z, 3.2, [0.85, 0.8, 0.7]); this.burst(s.x, 0.5, s.z, 5, 2, 0.7, 0.8, 2.2, [0.7, 0.66, 0.6], 0.45, 'smoke', -0.4); }
        if (s.up >= 0 && s.up < 1) {
          s.up = Math.min(1, s.up + dt / 0.4);
          const k = s.up < 0.7 ? (s.up / 0.7) * 1.15 : 1.15 - 0.15 * ((s.up - 0.7) / 0.3);   // встаёт с лёгким «прыжком»
          s.pad.setLocalScale(k, k, k);
        }
      }
      if (rk >= 1 && this.slots.every((s) => s.lane !== li || s.up >= 1)) {
        L.done = true;
        L.mesh.primitive[0]!.count = L.full;
        for (const s of this.slots) if (s.lane === li) { s.pad.setLocalScale(1, 1, 1); this.toFort(s.pad); }
      }
    }
  }
  /** В общую пачку «появившегося по ходу игры» (неподвижное). */
  private toFort(e: pc.Entity): void {
    if (this.fortGroup < 0) return;
    const rs = (e.findComponents('render') as pc.RenderComponent[]);
    for (const r of rs) { const sm = r.meshInstances[0]?.material as pc.StandardMaterial | undefined; if (sm && sm.blendType === pc.BLEND_NONE && sm.useLighting !== false) r.batchGroupId = this.fortGroup; }
    try { this.app.batcher.markGroupDirty(this.fortGroup); } catch { /* */ }
  }
  /** Олени и кролики бродят по холмам и пасутся, над островом кружат орлы. */
  private spawnAnimals(free: (x: number, z: number, pad: number) => boolean): void {
    const where = (): [number, number] => { for (let k = 0; k < 60; k++) { const a = Math.random() * Math.PI * 2, r = rnd(PAL_R + 12, ISL_R - 14), x = Math.cos(a) * r, z = Math.sin(a) * r; if (free(x, z, 3)) return [x, z]; } return [PAL_R + 20, 0]; };
    const add = (kind: 'deer' | 'rabbit' | 'eagle', model: string, o: { h?: number; w?: number }, sp: number): void => {
      const [x, z] = where(), e = new pc.Entity('cit-animal', this.app); this.root.addChild(e);
      const an = { e, kind, x, z, tx: x, tz: z, sp, wait: rnd(0, 3), ph: Math.random() * 10, y: kind === 'eagle' ? rnd(28, 46) : 0, anim: null as pc.AnimComponent | null, rig: null as BeastRig | null };
      this.model(model, e, { ...o, anim: true, late: true }, (n) => {
        an.anim = (n.findComponents('anim')[0] as pc.AnimComponent | undefined) ?? null;
        if (kind === 'deer') { try { const r = new BeastRig(n.children[0] as pc.Entity, 'deer'); an.rig = r.valid ? r : null; } catch { an.rig = null; } }
      });
      this.animals.push(an);
    };
    const q = Q_LEVEL >= 1 ? 1 : 0.6;
    for (let i = 0; i < Math.round(6 * q); i++) add('deer', 'planet_deer_rig', { h: rnd(2.0, 2.5) }, rnd(2, 3));
    for (let i = 0; i < Math.round(7 * q); i++) add('rabbit', 'noob_rabbit', { h: 0.6 }, rnd(2.6, 3.6));
  }
  private animalTick(dt: number): void {
    for (const a of this.animals) {
      if (a.kind === 'eagle') {   // кружит над островом
        a.ph += dt * a.sp;
        const R = 70 + 30 * Math.sin(a.ph * 0.37), x = Math.cos(a.ph) * R, z = Math.sin(a.ph) * R;
        a.e.setLocalPosition(x, a.y + Math.sin(a.ph * 1.7) * 2, z);
        a.e.setLocalEulerAngles(Math.sin(a.ph * 2) * 6, -a.ph * pc.math.RAD_TO_DEG + 180, 18);   // крен внутрь круга
        continue;
      }
      if (a.wait > 0) {   // пасётся
        a.wait -= dt;
        if (a.anim) a.anim.speed = 0.12;
        a.rig?.update(dt, 0);
        if (a.wait <= 0) {
          for (let k = 0; k < 12; k++) { const ang = Math.random() * Math.PI * 2, d = rnd(8, 26), x = a.x + Math.cos(ang) * d, z = a.z + Math.sin(ang) * d, r = Math.hypot(x, z), e = this.edgeFn ? this.edgeFn(Math.atan2(z, x)) : ISL_R; if (r > PAL_R + 10 && r < e - 12) { a.tx = x; a.tz = z; break; } }
        }
      } else {
        const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
        if (d < 0.6) { a.wait = rnd(2.5, 7); continue; }
        const st = Math.min(d, a.sp * dt);
        a.x += (dx / d) * st; a.z += (dz / d) * st;
        if (a.anim) a.anim.speed = a.kind === 'rabbit' ? 1.4 : 1;
        a.rig?.update(dt, a.sp);
        a.e.setLocalEulerAngles(0, Math.atan2(dx, dz) * pc.math.RAD_TO_DEG, 0);
      }
      a.ph += dt;
      const hop = a.kind === 'rabbit' && a.wait <= 0 ? Math.abs(Math.sin(a.ph * 9)) * 0.35 : 0;
      a.e.setLocalPosition(a.x, this.reliefH(a.x, a.z) + hop, a.z);
    }
  }
  /** Высота модели над полом острова (после загрузки). */
  private topOf(n: pc.Entity): number {
    n.syncHierarchy();
    const inv = this.root.getWorldTransform().clone().invert();
    let top = 0;
    for (const r of n.findComponents('render') as pc.RenderComponent[]) for (const mi of r.meshInstances) {
      const b = new pc.BoundingBox(); b.setFromTransformedAabb(mi.mesh.aabb, inv.clone().mul(mi.node.getWorldTransform()));
      top = Math.max(top, b.getMax().y);
    }
    return top;
  }
  private glbOf(model: string): Promise<pc.ContainerResource | null> {
    let p = this.modelCache.get(model);
    if (!p) { p = this.o.glb ? this.o.glb(`assets/models/${model}.glb`).catch(() => null) : Promise.resolve(null); this.modelCache.set(model, p); }
    return p;
  }
  /** Модель из игры ростом h (или шириной w), ступни на нуле держателя. Возвращает держатель сразу, модель догружается. */
  private model(model: string, hl: pc.Entity, o: { h?: number; w?: number; anim?: boolean; cast?: boolean; sx?: number; late?: boolean } = {}, done?: (n: pc.Entity) => void): void {
    // декор и звери (late) — в конец очереди; замок, стены, башни, площадки — вперёд (на слабых устройствах они появляются первыми)
    if (o.late) this.ld.late++; else this.ld.imp++;
    const fin = (): void => { if (o.late) this.ld.lateOk++; else this.ld.impOk++; };
    void this.glbOf(model).then((res) => { if (!res || this.closing) { fin(); return; } const f = (): void => { try { this.modelNow(res, hl, o, done); } finally { fin(); } }; if (o.late) this.mq.push(f); else this.mq.unshift(f); });
  }
  private modelNow(res: pc.ContainerResource, hl: pc.Entity, o: { h?: number; w?: number; anim?: boolean; cast?: boolean; sx?: number; late?: boolean }, done?: (n: pc.Entity) => void): void {
    {
      if (this.closing || !hl.parent) return;
      const m = res.instantiateRenderEntity({ castShadows: !!o.cast && this.shadowsOn, receiveShadows: !!o.cast });
      const n = new pc.Entity('cit-model', this.app);
      n.addChild(m);
      n.syncHierarchy();
      const bb = new pc.BoundingBox(); let any = false;
      for (const r of m.findComponents('render') as pc.RenderComponent[]) {
        r.layers = [this.layer.id];
        for (const mi of r.meshInstances) {
          const b = new pc.BoundingBox(); b.setFromTransformedAabb(mi.mesh.aabb, mi.node.getWorldTransform());
          if (any) bb.add(b); else { bb.copy(b); any = true; }
          const sk = mi.skinInstance;
          if (sk && sk.bones && sk.bones.length > 2) {
            const lo = new pc.Vec3(Infinity, Infinity, Infinity), hi = new pc.Vec3(-Infinity, -Infinity, -Infinity);
            for (const bn of sk.bones) { const p = bn.getPosition(); lo.min(p); hi.max(p); }
            const pad = (hi.y - lo.y) * 0.06; lo.y -= pad * 0.4; hi.y += pad;
            const bs = new pc.BoundingBox(); bs.setMinMax(lo, hi); bb.add(bs);
          }
        }
      }
      if (!any) { n.destroy(); return; }
      const hh = bb.halfExtents.y * 2, ww = Math.max(bb.halfExtents.x, bb.halfExtents.z) * 2;
      const s = o.w && ww > 0.05 ? o.w / ww : o.h && hh > 0.05 ? o.h / hh : 1;
      const c = bb.center, lo = c.y - bb.halfExtents.y;
      n.setLocalScale(s, s * (o.sx ?? 1), s);
      n.setLocalPosition(-c.x * s, -lo * s * (o.sx ?? 1), -c.z * s);
      const anims = (res as unknown as { animations?: pc.Asset[] }).animations;
      if (o.anim && anims && anims.length) {
        try {
          const list = anims.map((a) => a.resource as pc.AnimTrack).filter(Boolean);
          const tr = list.find((a) => /^(walking_a|walking|walk|running_a|running|run|fly|flying)$/i.test(a.name)) || list.find((a) => /walk|run|move|fly/i.test(a.name)) || list[0]!;
          m.addComponent('anim', { activate: true });
          m.anim!.assignAnimation('go', tr);
          m.anim!.speed = 1;
        } catch (e) { console.info('[citadel] anim', e); }
      }
      hl.addChild(n);
      done?.(n);
    }
  }

  // ═════════════════════════════ мир Цитадели ═════════════════════════════
  private build(): void {
    if (!this.ownLayer) { this.shadowsOn = false; this.buildIsland(); } else {
    const sun = new pc.Entity('cit-sun', this.app);
    sun.addComponent('light', { type: 'directional', color: C(1, 0.95, 0.86), intensity: 1.25, castShadows: Q_LEVEL >= 1, shadowDistance: 260, shadowResolution: 1024, shadowBias: 0.25, normalOffsetBias: 0.06, numCascades: 1, layers: [this.layer.id] });
    this.app.root.addChild(sun);
    this.sunE = sun;
    this.buildIsland();
    }
    const roadM = this.mat('road', { d: [0.72, 0.64, 0.54], wtex: 'ground', wtile: 1, bump: 0.6, two: true });

    // три дороги от порталов к воротам замка. v7 (Алексей 21.10): порталы открываются по одному — сначала один, после босса
    // главы второй, потом третий. Дорога — одна лента (один вызов отрисовки): при открытии она «прорастает» от портала к
    // воротам, площадки под башни поднимаются из земли, и всё это остаётся.
    const angles = [Math.PI * 0.5 + 0.25, Math.PI * 0.5 + 2.35, Math.PI * 0.5 - 1.85];
    angles.forEach((a0, pi) => {
      const pts: pc.Vec3[] = [];
      const N = 15;
      for (let i = 0; i <= N; i++) {
        const k = i / N, r = MAP_R - 6 - k * (MAP_R - 6 - WALL_R - 1);
        const a = a0 + Math.sin(k * 7.5 + pi * 2.1) * 0.32 * (1 - k * 0.85);
        pts.push(new pc.Vec3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      const acc = [0];
      for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1]! + pts[i]!.distance(pts[i - 1]!));
      const path = { pts, acc, len: acc[acc.length - 1]! };
      this.paths.push(path);
      const lr = new pc.Entity('cit-lane', this.app); this.root.addChild(lr);
      const mesh = this.roadMesh(path, 4.8);
      const road = new pc.Entity('cit-road', this.app);
      road.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, roadM)], castShadows: false, receiveShadows: true, layers: [this.layer.id] });
      lr.addChild(road);
      const full = mesh.primitive[0]!.count; mesh.primitive[0]!.count = 0;
      // портал, откуда лезут чудища
      const s = pts[0]!, gate = new pc.Entity('cit-portal', this.app);
      gate.setLocalPosition(s.x, -14, s.z);
      const s2 = pts[2]!;   // Алексей 21.10: «портал к дороге развёрнут боком» — лицом вдоль начала дороги
      gate.setLocalEulerAngles(0, Math.atan2(s2.x - s.x, s2.z - s.z) * pc.math.RAD_TO_DEG, 0);
      lr.addChild(gate);
      this.model('portal_arch', gate, { h: 9 });
      this.prim('cylinder', 0, 4.2, 0, 5.2, 0.25, 7.4, this.mat('portal', { d: [0.2, 0, 0.05], e: [0.9, 0.12, 0.35], ei: 1.5, op: 0.6, unlit: true, two: true }), gate).setLocalEulerAngles(90, 0, 0);
      lr.enabled = false;
      this.lanes.push({ root: lr, road, mesh, full, gate, open: false, t: 0, dust: 0, done: false });
    });

    // площадки под башни: по обе стороны дорог, не ближе 7 друг к другу и 4 к любой дороге
    const near = (x: number, z: number): number => {
      let best = 1e9;
      for (const p of this.paths) for (let i = 1; i < p.pts.length; i++) {
        const a = p.pts[i - 1]!, b = p.pts[i]!, dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
        best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
      }
      return best;
    };
    const sp0 = this.staticPhase; this.staticPhase = false;   // площадки появляются вместе со своей дорогой — в пачки потом
    this.paths.forEach((p, li) => {
      for (let i = 2; i < p.pts.length - 1; i++) {
        const a = p.pts[i - 1]!, b = p.pts[i]!, dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
        for (const side of [-1, 1]) {
          const x = b.x + (-dz / L) * 6 * side, z = b.z + (dx / L) * 6 * side;
          if (Math.hypot(x, z) < PAL_R + 3 || Math.hypot(x, z) > MAP_R - 8) continue;   // ближе к замку — ров и частокол
          if (near(x, z) < 4.6) continue;
          if (this.slots.some((s) => Math.hypot(s.x - x, s.z - z) < 8)) continue;
          if ((i + (side > 0 ? 1 : 0)) % 2) continue;
          // Алексей 21.10: площадка — модель Meshy (тёсаный камень с резным краем и кругом рун)
          const pad = new pc.Entity('cit-pad', this.app); pad.setLocalPosition(x, 0, z); pad.setLocalEulerAngles(0, Math.random() * 360, 0); this.lanes[li]!.root.addChild(pad);
          const lane = this.lanes[li]!;
          this.model('cit_pad2', pad, { w: 4.8, sx: 0.55, cast: true },   /* Алексей 22.10: «текстура грубая» — новая площадка Meshy (гранит, бронзовый круг), без ужатия */ () => { if (lane.done) this.toFort(pad); });
          pad.setLocalScale(0.01, 0.01, 0.01);
          this.slots.push({ x, z, tower: null, pad, lane: li, dl: p.acc[i]!, up: -1 });
        }
      }
    });
    this.staticPhase = sp0;
    this.buildTop();   // Алексей 21.10: рельеф — холмы между дорогами (дороги, площадки и замок — на ровном)
    for (let i = 0, made = 0; i < 400 && made < (Q_LEVEL >= 1 ? 14 : 7); i++) {   // дымка лежит в ложбинах, а не режется о склоны
      const a = Math.random() * Math.PI * 2, r = rnd(PAL_R + 14, ISL_R - 22), x = Math.cos(a) * r, z = Math.sin(a) * r, h = this.reliefH(x, z);
      if (h > 1.2) continue;
      const sz = rnd(16, 26), top = Math.max(h, this.reliefH(x + sz * 0.5, z), this.reliefH(x - sz * 0.5, z), this.reliefH(x, z + sz * 0.5), this.reliefH(x, z - sz * 0.5));
      this.mists.push({ x, y: top + sz * 0.3, z, ph: Math.random() * 10, s: sz, sp: rnd(0.12, 0.3) }); made++;   // низ клуба — над землёй
    }

    this.buildCastle();
    // лес: рощи (сосны с редкими сухими деревьями), отдельные камни; не на дорогах, не у площадок и не у стен
    const free = (x: number, z: number, pad: number): boolean => near(x, z) >= pad && !this.slots.some((s) => Math.hypot(s.x - x, s.z - z) < 8) && Math.hypot(x, z) > PAL_R + 4 && Math.hypot(x, z) < ISL_R - 7;
    // Алексей 21.10 («разместить деревья и предметы для красоты»): декор стоит на рельефе и собирается в пачку, когда всё загрузилось
    const deco: pc.Entity[] = []; let pend = 0;
    const done = (): void => { if (--pend > 0) return; for (const e of deco) for (const r of e.findComponents('render') as pc.RenderComponent[]) { const sm = r.meshInstances[0]?.material as pc.StandardMaterial | undefined; if (sm && sm.blendType === pc.BLEND_NONE) r.batchGroupId = this.decoGroup; } try { this.app.batcher.markGroupDirty(this.decoGroup); } catch { /* */ } };
    setTimeout(() => { if (pend > 0 && !this.closing) { pend = 1; done(); } }, 25000);
    const plant = (kind: string, x: number, z: number, o: { h?: number; w?: number }, sink = 0.15): void => {
      const hl = new pc.Entity('cit-deco', this.app);
      // на склоне плоское дно висит краем — утапливаем на перепад высоты под пятном модели
      const rr = o.w ? o.w * 0.45 : 1.2, h0 = this.reliefH(x, z), lo = Math.min(this.reliefH(x + rr, z), this.reliefH(x - rr, z), this.reliefH(x, z + rr), this.reliefH(x, z - rr));
      hl.setLocalPosition(x, h0 - sink - Math.max(0, h0 - lo), z); hl.setLocalEulerAngles(0, Math.random() * 360, 0);
      this.root.addChild(hl); deco.push(hl); pend++;
      this.model(kind, hl, { ...o, late: true }, done);
    };
    const TREES = Math.round(110 * this.lush);
    const pickTree = (): string => { return Math.random() < 0.82 ? 'planet_pine' : 'planet_deadtree'; };   // лиственные planet_tree/tree2 — белые, как в снегу: не берём
    let placed = 0;
    for (let g = 0; g < 500 && placed < TREES; g++) {   // рощи
      const a = Math.random() * Math.PI * 2, r = rnd(PAL_R + 10, ISL_R - 14), cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      if (!free(cx, cz, 9)) continue;
      const n = 4 + Math.floor(Math.random() * 10);
      for (let t = 0; t < n * 3 && n > 0; t++) {
        const x = cx + rnd(-11, 11), z = cz + rnd(-11, 11);
        if (!free(x, z, 5.5)) continue;
        plant(pickTree(), x, z, { h: rnd(6.5, 13.5) });
        if (++placed >= TREES) break;
      }
    }
    const spot = (pad: number, tries = 60): [number, number] | null => { for (let k = 0; k < tries; k++) { const a = Math.random() * Math.PI * 2, r = rnd(PAL_R + 8, ISL_R - 9), x = Math.cos(a) * r, z = Math.sin(a) * r; if (free(x, z, pad)) return [x, z]; } return null; };
    for (let k = 0; k < Math.round(34 * this.lush); k++) { const q = spot(5); if (q) plant('planet_rock', q[0], q[1], { w: rnd(1.8, 4.6) }, 0.4); }
    for (let k = 0, made = 0; k < 120 && made < Math.round(6 * this.lush); k++) {   // скалы — на вершинах холмов
      const q = spot(7, 1); if (!q || this.reliefH(q[0], q[1]) < 5) continue;
      plant('planet_crag', q[0], q[1], { w: rnd(7, 12) }, 1.2); made++;
    }
    const props: [string, number, number][] = [['planet_log', 3.6, 4], ['planet_hay', 2.4, 3], ['planet_pumpkin', 1, 5], ['planet_crate', 1.3, 3], ['planet_wagon', 4.6, 1], ['planet_fence', 4.2, 3]];
    for (const [kind, w, n] of props) for (let k = 0; k < Math.round(n * (0.6 + 0.4 * this.lush)); k++) {
      const q = spot(6); if (!q) continue;
      if (kind === 'planet_pumpkin') { for (let j = 0; j < 4; j++) plant(kind, q[0] + rnd(-2.5, 2.5), q[1] + rnd(-2.5, 2.5), { w: rnd(0.8, 1.3) }, 0.1); continue; }   // тыквы — грядкой
      plant(kind, q[0], q[1], { w: w * rnd(0.85, 1.15) }, 0.1);
    }
    this.spawnAnimals(free);
    this.selRing = this.ring(0, 0.62, 0, 2.5, 0.82, this.mat('selring', { d: [0, 0, 0], e: [1, 0.85, 0.3], ei: 1.6, op: 0.9, unlit: true, two: true }));
    this.selRing.enabled = false;
    {   // круг дальности — сетка, которая ложится на рельеф (вершины пересчитываются при каждом показе)
      const N = 128, pos = new Float32Array((N + 1) * 6), idx: number[] = [], uv: number[] = [], nrm: number[] = [];
      for (let i = 0; i <= N; i++) { uv.push(i / N, 0, i / N, 1); nrm.push(0, 1, 0, 0, 1, 0); if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
      const m = this.rangeMesh = new pc.Mesh(this.app.graphicsDevice);
      m.setPositions(pos); m.setNormals(nrm); m.setUvs(0, uv); m.setIndices(idx); m.update(pc.PRIMITIVE_TRIANGLES);
      this.meshes.push(m);
      const e = this.rangeRing = new pc.Entity('cit-range', this.app);
      const mi = new pc.MeshInstance(m, this.mat('rangering', { d: [0, 0, 0], e: [1, 1, 1], ei: 1, op: 0.6, unlit: true, two: true })); mi.cull = false;
      e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false, layers: [this.layer.id] });
      this.root.addChild(e);
    }
    this.rangeRing.enabled = false;
  }
  private roadDist(x: number, z: number): number {
    let best = 1e9;
    for (const p of this.paths) for (let i = 1; i < p.pts.length; i++) {
      const a = p.pts[i - 1]!, b = p.pts[i]!, dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
      best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
    }
    return best;
  }
  /** Высота рельефа: холмы и ложбины, как на основной карте; у дорог, площадок, замка и края острова — ровно. */
  private reliefH(x: number, z: number): number {
    const r = Math.hypot(x, z);
    if (r < PAL_R + 6) return 0;
    const e = this.edgeFn ? this.edgeFn(Math.atan2(z, x)) : ISL_R;
    let m = sstep(PAL_R + 6, PAL_R + 24, r) * (1 - sstep(e - 24, e - 7, r));
    if (m <= 0) return 0;
    m *= sstep(4.5, 13, this.roadDist(x, z));
    if (m <= 0) return 0;
    let sd = 1e9; for (const s of this.slots) sd = Math.min(sd, Math.hypot(s.x - x, s.z - z));
    m *= sstep(4.2, 8.5, sd);
    if (m <= 0) return 0;
    const n = 0.55 * Math.sin(x * 0.043 + 1.3) * Math.cos(z * 0.051 - 0.7) + 0.3 * Math.sin(x * 0.087 - z * 0.071 + 2.1) + 0.18 * Math.sin(z * 0.13 + x * 0.045 + 0.4);
    const hills = Math.max(0, n + 0.16) * 12 + 0.45 * Math.sin(x * 0.31 + 1.1) * Math.sin(z * 0.27 - 0.3);
    return Math.max(0, hills) * m;
  }
  /** Травяная шапка острова с рельефом (подробнее прежней: кольца чаще), цвет — пятна, поляны, склоны темнее, вершины светлее. */
  private buildTop(): void {
    const edge = this.edgeFn!;
    const N = Q_LEVEL >= 1 ? 192 : 128, RINGS = Q_LEVEL >= 1 ? 60 : 38;
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [];
    const H = (x: number, z: number, k: number): number => -Math.pow(k, 6) * 1.6 + this.reliefH(x, z);
    const vert = (x: number, z: number, k: number): void => {
      const y = H(x, z, k), e = 0.6;
      const nx = (H(x - e, z, k) - H(x + e, z, k)) / (2 * e), nz = (H(x, z - e, k) - H(x, z + e, k)) / (2 * e), l = Math.hypot(nx, 1, nz);
      pos.push(x, y, z); nrm.push(nx / l, 1 / l, nz / l); uv.push(x / 9, z / 9);
      const n = 0.5 + 0.2 * Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.13 - 0.4) + 0.17 * Math.sin(x * 0.27 + z * 0.21) + 0.13 * Math.sin(z * 0.43 - x * 0.17);
      const dry = Math.max(0, Math.sin(x * 0.06 - z * 0.045 + 2) * Math.cos(z * 0.05 + 1) - 0.35) * 1.8;   // выгоревшие на солнце поляны
      const slope = 1 - 1 / l, top = Math.min(1, Math.max(0, (y - 5) / 6));   // склоны — земля и камень, вершины — светлее
      let r = 0.55 + 0.55 * n + 0.45 * dry, g = 0.62 + 0.45 * n + 0.12 * dry, b = 0.5 + 0.35 * n;
      r = r * (1 - slope * 0.9) + 0.62 * slope * 0.9; g = g * (1 - slope * 0.9) + 0.5 * slope * 0.9; b = b * (1 - slope * 0.9) + 0.4 * slope * 0.9;
      r += top * 0.12; g += top * 0.1; b += top * 0.04;
      col.push(Math.min(255, Math.round(255 * r)), Math.min(255, Math.round(255 * g)), Math.min(255, Math.round(255 * b)), 255);
    };
    vert(0, 0, 0);
    for (let ri = 1; ri <= RINGS; ri++) for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, k = ri / RINGS, R = edge(a) * k;
      vert(Math.cos(a) * R, Math.sin(a) * R, k);
    }
    for (let i = 0; i < N; i++) idx.push(0, 1 + ((i + 1) % N), 1 + i);
    for (let ri = 1; ri < RINGS; ri++) for (let i = 0; i < N; i++) {
      const a0 = 1 + (ri - 1) * N + i, a1 = 1 + (ri - 1) * N + ((i + 1) % N), b0 = a0 + N, b1 = a1 + N;
      idx.push(a0, a1, b0, a1, b1, b0);
    }
    const tm = this.mat('isl-top', { d: [0.62, 0.72, 0.5], wtex: 'grass', wtile: 1, bump: 0.7, two: true });
    tm.diffuseVertexColor = true; tm.update();
    this.meshEnt(pos, nrm, uv, idx, tm, col);
  }
  /** Летающий остров: травяная шапка с неровным краем, каменное «корневище» книзу, висящие скалы, облака вокруг. */
  private buildIsland(): void {
    const N = 128;
    const edge = (a: number): number => ISL_R * (1 + 0.05 * Math.sin(a * 3 + 0.7) + 0.035 * Math.sin(a * 7 + 2.1) + 0.02 * Math.sin(a * 13));
    // корневище: кольца вниз, сужаются, с неровностями; камень мира
    {
      const LV = 9, pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
      const rnd2 = (i: number, j: number): number => { const v = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return v - Math.floor(v); };
      for (let l = 0; l <= LV; l++) {
        const k = l / LV, depth = -1.6 - Math.pow(k, 1.25) * 105;
        for (let i = 0; i <= N; i++) {
          const a = (i / N) * Math.PI * 2, e = edge(a);
          const shrink = l === 0 ? 1 : Math.pow(1 - k, 0.9) * (0.9 + 0.22 * rnd2(i % N, l)) + (l === LV ? 0 : 0.02);
          const R = e * shrink, x = Math.cos(a) * R, z = Math.sin(a) * R;
          pos.push(x, depth, z);
          const n = new pc.Vec3(Math.cos(a), 0.35 + k * 0.5, Math.sin(a)).normalize();
          nrm.push(n.x, n.y, n.z);
          uv.push((i / N) * 22, -depth / 9);
        }
      }
      for (let l = 0; l < LV; l++) for (let i = 0; i < N; i++) {
        const a = l * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      this.meshEnt(pos, nrm, uv, idx, this.mat('isl-rock', { d: [0.86, 0.8, 0.74], wtex: 'rock', wtile: 1, bump: 1, two: true }));
    }
    // водопады: три ленты воды с края острова вниз (между дорогами), текстура бежит вниз
    const water = this.tex(128, 512, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(200,235,255,0.95)'); gr.addColorStop(0.7, 'rgba(150,210,255,0.6)'); gr.addColorStop(1, 'rgba(150,210,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 70; i++) { const x = Math.random() * w; g.fillStyle = 'rgba(0,0,0,' + (0.15 + Math.random() * 0.45) + ')'; g.fillRect(x, Math.random() * h, 2 + Math.random() * 6, 30 + Math.random() * 160); }
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 50; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.2 + Math.random() * 0.4) + ')'; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 20 + Math.random() * 90); }
    });
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 1.05, e = edge(a), x = Math.cos(a) * (e - 0.6), z = Math.sin(a) * (e - 0.6);
      const fm = new pc.StandardMaterial();
      fm.diffuse = C(0, 0, 0); fm.emissive = C(0.82, 0.92, 1); fm.emissiveMap = water; fm.opacityMap = water; fm.opacityMapChannel = 'a';
      fm.blendType = pc.BLEND_NORMAL; fm.depthWrite = false; fm.useLighting = false; fm.useFog = false; fm.cull = pc.CULLFACE_NONE;
      fm.emissiveMapTiling = new pc.Vec2(1, 2); fm.opacityMapTiling = new pc.Vec2(1, 1); fm.update();
      this.mats.set('fall' + k, fm);
      const f = new pc.Entity('cit-fall', this.app);
      f.addComponent('render', { type: 'plane', material: fm, castShadows: false, receiveShadows: false, layers: [this.layer.id] });
      const H = 150, ry = -a * pc.math.RAD_TO_DEG - 90;
      f.setLocalPosition(x + Math.cos(a) * 3.2, -H / 2 - 1.5, z + Math.sin(a) * 3.2);
      f.setLocalRotation(new pc.Quat().setFromEulerAngles(0, ry, 0).mul(new pc.Quat().setFromEulerAngles(90, 0, 0)));
      f.setLocalScale(11 + k * 2, 1, H);
      this.root.addChild(f);
      this.falls.push({ m: fm, sp: 0.55 + k * 0.08 });
      this.fallPts.push({ x: x + Math.cos(a) * 3.2, z: z + Math.sin(a) * 3.2, a });
    }
    // висящие скалы снизу и обломки вокруг
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2, r = rnd(10, ISL_R * 0.75), hl = new pc.Entity('cit-under', this.app);
      hl.setLocalPosition(Math.cos(a) * r, -rnd(30, 70) * (1 - r / ISL_R) - 6, Math.sin(a) * r);
      hl.setLocalEulerAngles(180 + rnd(-15, 15), rnd(0, 360), rnd(-15, 15));
      this.root.addChild(hl);
      this.model('planet_rock', hl, { w: rnd(16, 32), late: true });
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2, r = rnd(ISL_R + 14, ISL_R + 70), hl = new pc.Entity('cit-float', this.app);
      hl.setLocalPosition(Math.cos(a) * r, rnd(-60, 12), Math.sin(a) * r);
      hl.setLocalEulerAngles(rnd(0, 360), rnd(0, 360), rnd(0, 360));
      this.root.addChild(hl);
      this.model('planet_rock', hl, { w: rnd(4, 13), late: true });
    }
    // облака: мягкие клубы вокруг и под островом (всегда лицом к камере)
    const puff = this.tex(256, 256, (g, w, h) => {
      for (let i = 0; i < 26; i++) {
        const x = w * (0.22 + Math.random() * 0.56), y = h * (0.34 + Math.random() * 0.36), r = w * (0.09 + Math.random() * 0.16);
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    });
    const cm = new pc.StandardMaterial();
    cm.diffuse = C(0, 0, 0); cm.emissive = C(0.92, 0.94, 1); cm.emissiveMap = puff; cm.opacityMap = puff; cm.opacityMapChannel = 'a';
    cm.blendType = pc.BLEND_NORMAL; cm.depthWrite = false; cm.useLighting = false; cm.useFog = false; cm.cull = pc.CULLFACE_NONE; cm.update();
    this.mats.set('cloud', cm);
    const NCL = Q_LEVEL >= 1 ? 34 : 18;   // аудит 21.10: на «Слабой» — меньше облаков
    for (let i = 0; i < NCL; i++) {
      const a = (i / NCL) * Math.PI * 2 + rnd(-0.1, 0.1), low = i % 3 === 0;
      const r = low ? rnd(20, ISL_R * 0.8) : rnd(ISL_R - 6, ISL_R + 40);
      const y = low ? rnd(-115, -70) : r < ISL_R + 10 ? rnd(-34, -12) : rnd(-26, 4);   // облака над островом не режутся о край
      const sz = low ? rnd(60, 110) : rnd(34, 70);
      this.cloudsD.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, w: sz, h: sz * 0.55 });
    }
    // дымка и брызги: низкий туман по краю острова, облачко брызг у истока водопада и облако мороси внизу
    const mm = new pc.StandardMaterial();
    mm.diffuse = C(0, 0, 0); mm.emissive = C(0.9, 0.94, 1); mm.emissiveMap = puff; mm.opacityMap = puff; mm.opacityMapChannel = 'a'; mm.opacity = 0.55;
    mm.blendType = pc.BLEND_NORMAL; mm.depthWrite = false; mm.useLighting = false; mm.useFog = false; mm.cull = pc.CULLFACE_NONE; mm.update();
    this.mats.set('mist', mm);
    const mist = (x: number, y: number, z: number, sz: number, sp: number): void => { this.mists.push({ x, y, z, ph: Math.random() * 10, s: sz, sp }); };
    for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2 + rnd(-0.12, 0.12), r = edge(a) * rnd(0.86, 1.02); const sz = rnd(14, 24); mist(Math.cos(a) * r, sz * 0.32 + rnd(0.5, 2), Math.sin(a) * r, sz, rnd(0.15, 0.35)); }
    for (const f of this.fallPts) {
      mist(f.x, 1.5, f.z, 14, 0.9); mist(f.x + Math.cos(f.a) * 3, -6, f.z + Math.sin(f.a) * 3, 18, 0.7);
      mist(f.x + Math.cos(f.a) * 4, -150, f.z + Math.sin(f.a) * 4, 46, 0.4); mist(f.x + Math.cos(f.a) * 8, -140, f.z + Math.sin(f.a) * 8, 34, 0.5);
    }
    // капли: срываются с края и у водопадов, летят вниз в космос
    this.edgeFn = edge;
    const dm = this.mat('drip', { d: [0, 0, 0], e: [0.75, 0.9, 1], ei: 1.2, op: 0.75, unlit: true, two: true });
    for (let i = 0; i < (Q_LEVEL >= 1 ? 70 : 24); i++) {   // аудит 21.10: на «Слабой» — меньше
      const d = { x: 0, y: 0, z: 0, vy: 0 };
      this.respawnDrip(d, true);
      this.drips.push(d);
    }
    // стелющийся туман: широкие полупрозрачные полотна над травой, текстура медленно плывёт
    // клочья тумана: круглые пятна (края растворяются), лежат над травой и медленно плывут по кругу
    const fogT = this.tex(256, 256, (g, w, h) => {
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2, rr = Math.random() * w * 0.28, x = w / 2 + Math.cos(a) * rr, y = h / 2 + Math.sin(a) * rr, r = w * (0.08 + Math.random() * 0.13);
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    });
    const fm = new pc.StandardMaterial();
    fm.diffuse = C(0, 0, 0); fm.emissive = C(0.86, 0.9, 0.96); fm.emissiveMap = fogT; fm.opacityMap = fogT; fm.opacityMapChannel = 'a'; fm.opacity = 0.42;
    fm.blendType = pc.BLEND_NORMAL; fm.depthWrite = false; fm.useLighting = false; fm.useFog = false; fm.cull = pc.CULLFACE_NONE; fm.update();
    this.mats.set('fogs', fm);
    const nFog = 0;   // Алексей 21.10 («стыки»): плоские полотна тумана резались о холмы — вместо них клубы дымки в ложбинах (build)
    for (let i = 0; i < nFog; i++) {
      const a = Math.random() * Math.PI * 2, r = rnd(WALL_R + 18, ISL_R - 30), sz = rnd(40, 70);
      this.fogSheets.push({ y: rnd(0.8, 2.2), sz, sp: rnd(0.008, 0.02) * (Math.random() < 0.5 ? 1 : -1), ph: a, r });
    }
    const Q = (m: pc.Material, n: number): Quads => new Quads(this.app, this.root, this.layer.id, m, n, this.meshes);
    this.pInit();
    this.fx = { ...this.fx!, cloud: Q(cm, NCL), mist: Q(mm, this.mists.length + 16), fog: Q(fm, nFog), drip: Q(dm, this.drips.length) };
    for (const c of this.root.children as pc.Entity[]) if (c.name === 'cit-float' || c.name === 'cit-under') this.floaters.push({ e: c, p: c.getLocalPosition().clone(), r: c.getLocalEulerAngles().clone(), ph: Math.random() * 10, sp: 0.2 + Math.random() * 0.3 });
  }
  private pInit(): void {
    const dot = this.tex(64, 64, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    const smoke = this.tex(128, 128, (g, w, h) => {
      for (let i = 0; i < 14; i++) {
        const x = w * (0.3 + Math.random() * 0.4), y = h * (0.3 + Math.random() * 0.4), r = w * (0.14 + Math.random() * 0.16);
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    });
    const mk = (tex: pc.Texture, add: boolean): pc.StandardMaterial => {
      const m = new pc.StandardMaterial();
      m.diffuse = C(0, 0, 0); m.emissive = C(1, 1, 1); m.emissiveMap = tex; m.opacityMap = tex; m.opacityMapChannel = 'a';
      m.blendType = add ? pc.BLEND_ADDITIVE : pc.BLEND_NORMAL; m.depthWrite = false; m.useLighting = false; m.useFog = false; m.cull = pc.CULLFACE_NONE;
      m.emissiveVertexColor = true; m.emissiveVertexColorChannel = 'rgb'; m.opacityVertexColor = true; m.opacityVertexColorChannel = 'a';   // цвет и прозрачность частицы — в её вершинах
      m.update();
      return m;
    };
    this.pMats = { add: mk(dot, true), soft: mk(dot, false), smoke: mk(smoke, false) };
    for (const k of Object.keys(this.pMats)) this.mats.set('p-' + k, this.pMats[k as 'add']);
    const N = Q_LEVEL >= 2 ? 220 : Q_LEVEL === 1 ? 150 : 90;
    const Q = (m: pc.Material): Quads => new Quads(this.app, this.root, this.layer.id, m, N, this.meshes);
    this.fx = { add: Q(this.pMats.add), soft: Q(this.pMats.soft), smoke: Q(this.pMats.smoke) } as typeof this.fx;
    for (let i = 0; i < N; i++) {
      const p: Part = { on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, s0: 1, s1: 1, c: [1, 1, 1], a0: 1, g: 0, drag: 0, kind: 'add' };
      this.parts.push(p); this.partFree.push(p);
    }
  }
  /** Одна частица: где, скорость, жизнь, размер от и до, цвет, прозрачность, тяжесть, сопротивление, вид. */
  private emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, c: number[], a0: number, kind: 'add' | 'soft' | 'smoke' = 'add', g = 0, drag = 0): void {
    const p = this.partFree.pop();
    if (!p || !this.pMats) return;
    p.on = true; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.t = 0; p.life = life; p.s0 = s0; p.s1 = s1; p.c = c; p.a0 = a0; p.g = g; p.drag = drag;
    p.kind = kind;
  }
  private burst(x: number, y: number, z: number, n: number, speed: number, life: number, s0: number, s1: number, c: number[], a0: number, kind: 'add' | 'soft' | 'smoke' = 'add', g = 0, up = 0): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, el = Math.random() * 2 - 1, sp = speed * (0.4 + Math.random() * 0.6), r = Math.sqrt(1 - el * el);
      this.emit(x, y, z, Math.cos(a) * r * sp, el * sp + up, Math.sin(a) * r * sp, life * (0.6 + Math.random() * 0.6), s0, s1, c, a0, kind, g, 1.6);
    }
  }
  /** Частицы: движение и сборка в три сетки (по материалу). ax/ay/az и bx/by/bz — «вправо» и «вверх» камеры в осях острова. */
  private partTick(dt: number, R: pc.Vec3, U: pc.Vec3): void {
    const fx = this.fx; if (!fx) return;
    fx.add.begin(); fx.soft.begin(); fx.smoke.begin();
    for (const p of this.parts) {
      if (!p.on) continue;
      p.t += dt;
      if (p.t >= p.life) { p.on = false; this.partFree.push(p); continue; }
      const k = p.t / p.life, dr = Math.max(0, 1 - p.drag * dt);
      p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr - p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const h = (p.s0 + (p.s1 - p.s0) * k) / 2;
      const a = Math.max(0, p.a0 * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85));
      fx[p.kind].push(p.x, p.y, p.z, R.x * h, R.y * h, R.z * h, U.x * h, U.y * h, U.z * h, p.c[0]!, p.c[1]!, p.c[2]!, a);
    }
    fx.add.end(); fx.soft.end(); fx.smoke.end();
  }
  private respawnDrip(d: { x: number; y: number; z: number; vy: number }, any = false): void {
    const f = this.fallPts.length && Math.random() < 0.55 ? this.fallPts[Math.floor(Math.random() * this.fallPts.length)]! : null;
    if (f) { d.x = f.x + rnd(-6, 6); d.z = f.z + rnd(-6, 6); d.y = rnd(-4, 0); }
    else { const a = Math.random() * Math.PI * 2, r = (this.edgeFn ? this.edgeFn(a) : ISL_R) * rnd(0.96, 1.0); d.x = Math.cos(a) * r; d.z = Math.sin(a) * r; d.y = -2 - Math.random() * 3; }
    d.vy = -rnd(1, 4);
    if (any) d.y -= Math.random() * 200;
  }
  private meshEnt(pos: number[], nrm: number[], uv: number[], idx: number[], m: pc.Material, col?: number[]): pc.Entity {
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(pos); mesh.setNormals(nrm); mesh.setUvs(0, uv); mesh.setIndices(idx);
    if (col) mesh.setColors32(col);
    try { mesh.setVertexStream(pc.SEMANTIC_TANGENT, pc.calculateTangents(pos, nrm, uv, idx), 4); } catch { /* без касательных — без рельефа нормалей */ }
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    this.meshes.push(mesh);
    const e = new pc.Entity('cit-mesh', this.app);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, m)], castShadows: false, receiveShadows: true, layers: [this.layer.id] });
    this.root.addChild(e);
    return e;
  }
  private torch(x: number, y: number, z: number): void {
    const wood = this.mat('wood', {});
    this.prim('cylinder', x, y, z, 0.25, 1.6, 0.25, wood);
    const fm = this.mat('flame', { d: [0, 0, 0], e: [1, 0.55, 0.15], ei: 3, unlit: true });
    const f = this.prim('cone', x, y + 1.15, z, 0.7, 1.3, 0.7, fm);
    this.torches.push({ e: f, ph: Math.random() * 10 });
  }
  /** Огромный замок: холм, кольцо стен с зубцами, восемь башен, донжон из модели Кроунвиля, флаги. */
  private buildCastle(): void {
    this.casting = true;
    const stone = this.mat('stone', { d: [0.74, 0.7, 0.63], wnorm: 'rock', wtile: 2, bump: 1.2 }), stone2 = this.mat('stone2', { d: [0.6, 0.57, 0.52], wnorm: 'rock', wtile: 1 });
    const roof = this.mat('roof', { d: [0.62, 0.2, 0.16], gloss: 0.35 });
    this.mat('wood', { d: [0.75, 0.6, 0.48], wtex: 'bark', wtile: 1 });
    const hill = this.mat('hill', { d: [0.62, 0.72, 0.5], wtex: 'grass', wtile: 8 });
    this.prim('cylinder', 0, 0.5, 0, (WALL_R + 5) * 2, 1, (WALL_R + 5) * 2, hill);
    this.prim('cylinder', 0, 1.1, 0, (WALL_R + 1.5) * 2, 0.4, (WALL_R + 1.5) * 2, stone2);
    // Алексей 20.10: стены и башни — модели Meshy. Десять башен по кругу, между ними куски стены, где входят дороги — надвратные башни.
    const NT = 10, gateA = this.paths.map((p) => { const g = p.pts[p.pts.length - 1]!; return Math.atan2(g.z, g.x); });
    this.gateAs = gateA;
    const off = (gateA[0] ?? 0) - Math.PI / NT;   // первая дорога входит ровно в середину пролёта
    const chord = 2 * WALL_R * Math.sin(Math.PI / NT);
    for (let i = 0; i < NT; i++) {
      const a = off + (i / NT) * Math.PI * 2, x = Math.cos(a) * WALL_R, z = Math.sin(a) * WALL_R;
      const t = new pc.Entity('cit-wtower', this.app); t.setLocalPosition(x, 1.1, z); t.setLocalEulerAngles(0, -a * pc.math.RAD_TO_DEG - 90, 0); this.root.addChild(t);
      const wt: WallT = { bld: null, i, a, x, z, bx: Math.cos(a) * (WALL_R + 5.2), bz: Math.sin(a) * (WALL_R + 5.2), top: 14, kind: null, lvl: 0, cd: 0, spent: 0, kills: 0, hold: null };   // v7: башня стены — можно поставить бастион
      this.model('cit_wall_tower2', t, { w: 10.5, cast: true }, (n) => { const h = this.topOf(n); if (h > 3) wt.top = h; });   // Алексей 20.10: стены в стиле центрального замка
      this.wallTs.push(wt);
      const am = a + Math.PI / NT, mx = Math.cos(am) * WALL_R * Math.cos(Math.PI / NT), mz = Math.sin(am) * WALL_R * Math.cos(Math.PI / NT);
      let gate = false;
      for (const ag of gateA) { const da = Math.abs(((ag - am) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI); if (da < Math.PI / NT) gate = true; }
      const w = new pc.Entity(gate ? 'cit-gate' : 'cit-wall', this.app);
      w.setLocalPosition(mx, 1.0, mz);
      w.setLocalEulerAngles(0, -am * pc.math.RAD_TO_DEG - 90, 0);   // локальная X — вдоль пролёта, лицом наружу
      this.root.addChild(w);
      if (gate) {
        this.model('cit_gatehouse2', w, { w: chord * 1.02, cast: true }, (n) => { const h = this.topOf(n); if (h > 3) this.gateTop = h; });
        const gx = Math.cos(am) * (WALL_R + 3.2), gz = Math.sin(am) * (WALL_R + 3.2), tx = -Math.sin(am) * 4.2, tz = Math.cos(am) * 4.2;
        this.torch(gx + tx, 1.3, gz + tz); this.torch(gx - tx, 1.3, gz - tz);
      } else this.model('cit_wall4', w, { w: chord * 1.0, cast: true, sx: 1.05 }, (n) => { const h = this.topOf(n); if (h > 3) this.wallTop = h; });
    }
    // донжон: модель замка Кроунвиля, большая; пока грузится — каменная заглушка
    // двор: брусчатка внутри стен
    this.prim('cylinder', 0, 1.32, 0, (WALL_R - 1.5) * 2, 0.06, (WALL_R - 1.5) * 2, this.mat('yard', { d: [0.78, 0.74, 0.68], wtex: 'ground', wtile: 10, bump: 0.9 }));
    const keep = new pc.Entity('cit-keep', this.app); keep.setLocalPosition(0, 1.3, 0); this.root.addChild(keep);
    const sp0 = this.staticPhase; this.staticPhase = false;
    const stub = this.prim('cylinder', 0, 15, 0, 22, 30, 22, stone, keep);
    this.prim('cone', 0, 34, 0, 25, 10, 25, roof, keep);
    void stub;
    this.staticPhase = sp0;
    this.model('castle_3b', keep, { w: 46, cast: true }, (n) => {   // Алексей 20.10: центральный замок — прежний castle_3b (он «классный»)
      for (const c of keep.children.slice()) if (c !== n) c.destroy();
      n.syncHierarchy();
      const bb = new pc.BoundingBox(); let any = false;
      for (const r of n.findComponents('render') as pc.RenderComponent[]) for (const mi of r.meshInstances) { const b = new pc.BoundingBox(); b.setFromTransformedAabb(mi.mesh.aabb, mi.node.getWorldTransform()); if (any) bb.add(b); else { bb.copy(b); any = true; } }
      if (any) this.keepTop.set(0, this.topOf(n), 0);   // в осях острова (остров над планетой повёрнут)
    });
    this.casting = false;
  }

  // ═════════════════════════════ камера и ввод ═════════════════════════════
  private placeCam(): void {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const x = this.tx + Math.sin(this.yaw) * cp * this.dist, z = this.tz + Math.cos(this.yaw) * cp * this.dist, y = sp * this.dist;
    this.cam.setPosition(this.W(new pc.Vec3(x, y, z)));
    this.cam.lookAt(this.W(new pc.Vec3(this.tx, 0, this.tz)), this.up);
  }
  private bindInput(): void {
    const el = this.ui['cit-in']!;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.snd?.wake();
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
      if (this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()]; this.pinch0 = Math.hypot(a!.x - b!.x, a!.y - b!.y); this.dist0 = this.dist; this.mid0 = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 }; }
      try { el.setPointerCapture(e.pointerId); } catch { /* */ }
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (this.ptrs.size === 1) {
        if (e.pointerType === 'mouse' && (e.buttons & 2)) { this.yaw -= dx * 0.006; this.pitch = Math.max(0.12, Math.min(1.45, this.pitch + dy * 0.004)); }
        else this.pan(dx, dy);
      } else if (this.ptrs.size === 2 && this.pinch0 > 0) {
        const [a, b] = [...this.ptrs.values()];
        const d = Math.hypot(a!.x - b!.x, a!.y - b!.y), mid = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
        this.dist = Math.max(28, Math.min(320, this.dist0 * (this.pinch0 / Math.max(20, d))));
        if (this.mid0) { this.yaw -= (mid.x - this.mid0.x) * 0.006; this.pitch = Math.max(0.12, Math.min(1.45, this.pitch + (mid.y - this.mid0.y) * 0.004)); this.mid0 = mid; }
      }
    });
    const up = (e: PointerEvent): void => {
      const p = this.ptrs.get(e.pointerId);
      this.ptrs.delete(e.pointerId);
      if (this.ptrs.size < 2) { this.pinch0 = 0; this.mid0 = null; }
      if (p && e.type === 'pointerup' && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 9 && performance.now() - p.t0 < 450 && this.ptrs.size === 0) this.tap(e.clientX, e.clientY);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.dist = Math.max(28, Math.min(320, this.dist * (e.deltaY > 0 ? 1.1 : 0.91))); }, { passive: false });
    const btn = (id: string, f: () => void): void => { this.ui[id]?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.snd?.wake(); f(); }); };
    btn('cit-exit', () => this.close());
    btn('cit-snd', () => { this.ui['cit-sndp']!.classList.toggle('on'); this.sndPanel(); });
    const sp = this.ui['cit-sndp']!;
    sp.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.snd?.wake(); });
    sp.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement; if (!this.snd) return;
      if (t.dataset.k === 'mV') this.snd.setPrefs({ mV: +t.value / 100, mOn: true });
      if (t.dataset.k === 'sV') this.snd.setPrefs({ sV: +t.value / 100, sOn: true });
      this.sndPanel(); this.hud();
    });
    sp.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('[data-t]') as HTMLElement | null; if (!b || !this.snd) return;
      if (b.dataset.t === 'm') this.snd.setPrefs({ mOn: !this.snd.prefs.mOn });
      if (b.dataset.t === 's') { this.snd.setPrefs({ sOn: !this.snd.prefs.sOn }); this.snd.click(); }
      this.sndPanel(); this.hud();
    });
    btn('cit-speed', () => { this.speed = this.speed >= 3 ? 1 : this.speed + 1; this.hud(); });
    btn('cit-pause', () => { this.paused = !this.paused; this.hud(); });
    btn('cit-next', () => this.callWave());
    btn('cit-again', () => this.restart());
    btn('cit-leave', () => this.close());
    btn('cit-rot-l', () => { this.yaw += 0.5; });
    btn('cit-rot-r', () => { this.yaw -= 0.5; });
    btn('cit-home', () => { this.tx = 0; this.tz = 6; this.dist = 185; this.pitch = 0.5; });
    this.ui['cit-sheet']!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!b || b.classList.contains('off')) return;
      e.preventDefault();
      this.snd?.wake();
      this.act(b.dataset.act || '', b.dataset.k || '');
    });
  }
  private pan(dx: number, dy: number): void {
    const k = this.dist * 0.0021, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    // палец тянет землю за собой: вправо — цель влево по оси «вправо» камеры, вниз — цель вперёд от камеры
    this.tx += (-c * dx - s * dy) * k;
    this.tz += (s * dx - c * dy) * k;
    const r = Math.hypot(this.tx, this.tz);
    if (r > MAP_R) { this.tx *= MAP_R / r; this.tz *= MAP_R / r; }
  }
  private key(e: KeyboardEvent): void {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    e.stopImmediatePropagation();
    const k = e.code;
    if (e.type === 'keydown') {
      this.keys.add(k);
      if (k === 'Escape') { if (this.sel || this.selCastle || this.selWall) this.deselect(); else this.close(); }
      if (k === 'Space') { this.callWave(); e.preventDefault(); }
      if (k === 'KeyP') { this.paused = !this.paused; this.hud(); }
    } else this.keys.delete(k);
    if (/^(Arrow|Key[WASDQE])/.test(k)) e.preventDefault();
  }
  /** Точка на земле под пальцем. */
  private ground(x: number, y: number): pc.Vec3 | null {
    const cam = this.cam.camera!, inv = this.root.getWorldTransform().clone().invert();
    const from = inv.transformPoint(cam.screenToWorld(x, y, cam.nearClip)), to = inv.transformPoint(cam.screenToWorld(x, y, Math.min(cam.farClip, 3000)));
    const d = to.clone().sub(from);
    if (Math.abs(d.y) < 1e-6) return null;
    const t = -from.y / d.y;
    if (t < 0) return null;
    return from.add(d.mulScalar(t));
  }
  /** Башня стены под пальцем: луч из камеры проходит рядом с её вертикальной осью (ниже верха). */
  private wallAt(x: number, y: number): WallT | null {
    const cam = this.cam.camera!, inv = this.root.getWorldTransform().clone().invert();
    const f = inv.transformPoint(cam.screenToWorld(x, y, cam.nearClip)), to = inv.transformPoint(cam.screenToWorld(x, y, Math.min(cam.farClip, 3000)));
    const d = to.clone().sub(f), h2 = d.x * d.x + d.z * d.z;
    if (h2 < 1e-9) return null;
    let best: WallT | null = null, bt = Infinity;
    for (const w of this.wallTs) for (const [cx, cz, r, top] of [[w.x, w.z, 5.4, w.top * 0.8], [w.bx, w.bz, 3.8, this.wallTop + 3]] as [number, number, number, number][]) {   // шпиль башни не считаем — он узкий
      const t = ((cx - f.x) * d.x + (cz - f.z) * d.z) / h2;
      if (t <= 0) continue;
      const px = f.x + d.x * t, py = f.y + d.y * t, pz = f.z + d.z * t;
      if (Math.hypot(px - cx, pz - cz) > r || py < 0 || py > top) continue;
      if (t < bt) { bt = t; best = w; }
    }
    return best;
  }
  private tap(x: number, y: number): void {
    const wt = this.wallAt(x, y);
    if (wt) { this.selectWall(wt); return; }
    const g = this.ground(x, y);
    if (!g) return;
    let best: Slot | null = null, bd = 4.2;
    for (const s of this.slots) { if (s.up < 1) continue; const d = Math.hypot(s.x - g.x, s.z - g.z); if (d < bd) { bd = d; best = s; } }
    if (best) { this.select(best); return; }
    if (Math.hypot(g.x, g.z) < WALL_R + 2) { this.selectCastle(); return; }
    const gr = Math.hypot(g.x, g.z);   // Алексей 22.10: ров и частокол выделяются нажатием — сразу их меню (улучшить, залатать)
    if ((this.moatLvl && gr > MOAT_IN - 1.5 && gr < MOAT_OUT + 1.5) || (this.palLvl && Math.abs(gr - PAL_R) < 3.2)) { this.selectCastle(); this.tab = 'fort'; this.sheet(); return; }
    this.deselect();
  }

  // ═════════════════════════════ меню: стройка, улучшение, замок ═════════════════════════════
  private select(s: Slot): void {
    this.askSell = false;
    this.sel = s; this.selCastle = false; this.selWall = null;
    this.selRing!.enabled = true; this.selRing!.setLocalPosition(s.x, 0.62, s.z); this.selRing!.setLocalScale(2.5, 1, 2.5);
    this.snd?.click();
    this.sheet();
  }
  private selectWall(w: WallT): void {
    this.askSell = false;
    this.sel = null; this.selCastle = false; this.selWall = w;
    this.selRing!.enabled = true; this.selRing!.setLocalPosition(w.bx, 0.3, w.bz); this.selRing!.setLocalScale(4.2, 1, 4.2);
    this.snd?.click();
    this.sheet();
  }
  private selectCastle(): void {
    this.sel = null; this.selCastle = true; this.selWall = null;
    this.selRing!.enabled = false;
    this.snd?.click();
    this.sheet();
  }
  private deselect(): void {
    this.askSell = false;
    this.sel = null; this.selCastle = false; this.selWall = null;
    this.selRing!.enabled = false; this.rangeRing!.enabled = false;
    this.ui['cit-sheet']!.classList.remove('on');
    this.ov.classList.remove('cit-sheet-on');
  }
  private showRange(x: number, z: number, r: number, col: number[]): void {
    const rr = this.rangeRing!, rm = this.rangeMesh!, N = 128, pos: number[] = [];
    for (let i = 0; i <= N; i++) {   // Алексей 22.10: круг повторяет рельеф — по холмам, а не плоско над ними
      const a = (i / N) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      for (const k of [0.965, 1]) { const px = x + c * r * k, pz = z + sn * r * k; pos.push(px, this.reliefH(px, pz) + 0.3, pz); }
    }
    rm.setPositions(pos); rm.update(pc.PRIMITIVE_TRIANGLES);
    rr.enabled = true;
    const m = (rr.render!.meshInstances[0]!.material as pc.StandardMaterial);
    m.emissive = C(col[0]!, col[1]!, col[2]!); m.update();
  }
  private sheet(): void {
    const sh = this.ui['cit-sheet']!;
    let html = '';
    const card = (act: string, k: string, icon: string, name: string, small: string, cost: number | null, off: boolean): string =>
      `<div class="cit-card ${off || cost === null || this.gold < cost ? 'off' : ''}" data-act="${act}" data-k="${k}"><em>${icon}</em><b>${name}</b><small>${small}</small><u>${cost === null ? '—' : '💰 ' + cost}</u></div>`;
    if (this.selCastle) {
      this.rangeRing!.enabled = false;
      const tabs = `<div class="cit-tabs">${([['castle', '🏰 Замок'], ['fort', '🛡️ Укрепления'], ['forge', '⚒️ Кузница']] as const).map(([k, n]) => `<i data-act="tab" data-k="${k}" class="${this.tab === k ? 'on' : ''}">${n}</i>`).join('')}</div>`;
      const pal = this.palLvl ? ` · частокол ${Math.ceil(this.palHp)}/${PAL_HP[this.palLvl]}` : '';
      html = `<div class="cit-sh-h"><b>🏰 Цитадель</b><span>Прочность ${Math.ceil(this.hp)} из ${this.hpMax}${pal}</span><i data-act="x">✕</i></div>${tabs}<div class="cit-cards">`;
      if (this.tab === 'castle') {
        const wc = 120 + this.wallLvl * 90, ac = 140 + this.archLvl * 110, rc = 50;
        html += card('repair', '', '🔧', 'Починить стены', '+30 прочности', rc, this.hp >= this.hpMax)
          + card('walls', '', '🧱', 'Укрепить стены', this.wallLvl >= 5 ? 'предел' : `ур. ${this.wallLvl} → ${this.wallLvl + 1}: +40 к прочности`, this.wallLvl >= 5 ? null : wc, false)
          + card('keep', '', '🏹', 'Стрелки донжона', this.archLvl >= 5 ? 'предел' : this.archLvl ? `ур. ${this.archLvl} → ${this.archLvl + 1}` : 'донжон начнёт стрелять', this.archLvl >= 5 ? null : ac, false)
          + `<div class="cit-card off cit-soon"><em>🤝</em><b>Общая казна</b><small>скоро: игроки скидываются на оборону</small><u>скоро</u></div>`;
      } else if (this.tab === 'fort') {
        const f = (k: 'moat' | 'pal' | 'oil', lvl: number): string => {
          const F = FORT[k], max = F.cost.length;
          return card('fort', k, F.icon, F.name + (lvl ? ` · ур. ${lvl}` : ''), lvl >= max ? 'построено полностью' : F.desc[lvl]!, lvl >= max ? null : F.cost[lvl]!, false);
        };
        html += f('moat', this.moatLvl) + f('pal', this.palLvl) + f('oil', this.oilLvl)
          + card('palfix', '', '🪚', 'Залатать частокол', this.palLvl ? `+50% прочности частокола` : 'сначала поставьте частокол', 60, !this.palLvl || this.palHp >= PAL_HP[this.palLvl]!);
      } else {
        html += (Object.keys(FORGE) as FKey[]).map((k) => { const F = FORGE[k], l = this.forge[k]; return card('forge', k, F.icon, `${F.name} · ${l}/${FORGE_MAX}`, l >= FORGE_MAX ? 'предел' : F.desc, l >= FORGE_MAX ? null : forgeCost(l), false); }).join('')
          + `<div class="cit-card off"><em>📜</em><b>Действует везде</b><small>башни у дорог, на стене и стрелки донжона</small><u>&nbsp;</u></div>`;
      }
      html += '</div>';
    } else if (this.selWall) {
      const w = this.selWall;
      this.showRange(w.bx, w.bz, (w.kind ? WALL_W[w.kind].range * lvlRange(w.lvl) : WALL_W.archer.range) * this.fR(), [1, 0.85, 0.5]);
      if (!w.kind) {
        html = `<div class="cit-sh-h"><b>🗼 Башня стены</b><span>💰 ${this.gold} · пристройте бастион с оружием</span><i data-act="x">✕</i></div><div class="cit-cards">`
          + (Object.keys(WALL_W) as WKind[]).map((k) => card('wbuild', k, WALL_W[k].icon, WALL_W[k].name, WALL_W[k].desc, WALL_W[k].cost, false)).join('') + '</div>';
      } else {
        if (w.bld) { sh.innerHTML = `<div class="cit-sh-h"><b>${WALL_W[w.kind].icon} ${WALL_W[w.kind].name}</b><span>${w.bld.up ? 'улучшается до ' + (w.lvl + 1) : 'строится'} · ${Math.round((w.bld.t / w.bld.dur) * 100)}%</span><i data-act="x">✕</i></div><div class="cit-cards"><div class="cit-card off"><em>🔨</em><b>Идёт стройка</b><small>бастион начнёт стрелять, когда закончат</small><u>…</u></div></div>`; sh.classList.add('on'); this.ov.classList.add('cit-sheet-on'); return; }
      const D = WALL_W[w.kind], dmg = Math.round(D.dmg * lvlDmg(w.lvl) * this.fD()), dmg2 = Math.round(D.dmg * lvlDmg(w.lvl + 1) * this.fD());
        const up = w.lvl < MAX_LVL ? D.up[w.lvl - 1]! : null;
        html = `<div class="cit-sh-h"><b>${D.icon} ${D.name} · ур. ${w.lvl}</b><span>урон ${dmg} · сбито ${w.kills}</span><i data-act="x">✕</i></div><div class="cit-cards">`
          + (up !== null ? card('wup', '', '⬆️', `Улучшить до ${w.lvl + 1}`, `урон ${dmg} → ${dmg2}${w.kind === 'archer' ? ', ещё лучник' : ', крупнее калибр'}`, up, false) : card('', '', '⭐', 'Предел', 'бастион улучшен полностью', null, true))
          + card('wsellask', '', '💰', 'Разобрать', 'вернётся 60% вложенного', 0, false).replace('💰 0', '+' + Math.round(w.spent * 0.6)) + '</div>';
        if (this.askSell) html = `<div class="cit-sh-h"><b>Разобрать бастион?</b><span>${D.icon} ${D.name} · ур. ${w.lvl}</span><i data-act="x">✕</i></div><div class="cit-cards">` + `<div class="cit-card cit-danger" data-act="wsell"><em>⚠️</em><b>Да, разобрать</b><small>это нельзя отменить</small><u>+${Math.round(w.spent * 0.6)}</u></div><div class="cit-card" data-act="sellno"><em>↩️</em><b>Нет, оставить</b><small>вернуться к башне</small><u>&nbsp;</u></div>` + '</div>';
      }
    } else if (this.sel && !this.sel.tower) {
      this.showRange(this.sel.x, this.sel.z, TOWERS.archer.range * this.fR(), [1, 1, 1]);
      html = `<div class="cit-sh-h"><b>Построить башню</b><span>💰 ${this.gold}</span><i data-act="x">✕</i></div><div class="cit-cards">`
        + T_ORDER.map((k) => { const t = TOWERS[k]; return `<div class="cit-card ${this.gold < t.cost ? 'off' : ''}" data-act="build" data-k="${k}"><em>${t.icon}</em><b>${t.name}</b><small>${t.desc}</small><u>💰 ${t.cost}</u></div>`; }).join('') + '</div>';
    } else if (this.sel && this.sel.tower) {
      const tw = this.sel.tower, d = TOWERS[tw.kind], R = d.range * lvlRange(tw.lvl) * this.fR();
      if (tw.bld) { this.showRange(this.sel.x, this.sel.z, R, d.shot); sh.innerHTML = `<div class="cit-sh-h"><b>${d.icon} ${d.name}</b><span>${tw.bld.up ? 'улучшается до ' + (tw.lvl + 1) : 'строится'} · ${Math.round((tw.bld.t / tw.bld.dur) * 100)}%</span><i data-act="x">✕</i></div><div class="cit-cards"><div class="cit-card off"><em>🔨</em><b>Идёт стройка</b><small>леса снимут, когда закончат — и башня начнёт стрелять</small><u>…</u></div></div>`; sh.classList.add('on'); this.ov.classList.add('cit-sheet-on'); return; }
      this.showRange(this.sel.x, this.sel.z, R, d.shot);
      const uc = upCost(tw.kind, tw.lvl), sell = Math.round(tw.spent * 0.6);
      const dmg = Math.round(d.dmg * lvlDmg(tw.lvl) * this.fD()), dmg2 = Math.round(d.dmg * lvlDmg(tw.lvl + 1) * this.fD());
      html = `<div class="cit-sh-h"><b>${d.icon} ${d.name} · ур. ${tw.lvl}</b><span>урон ${dmg} · дальность ${Math.round(R)} · сбито ${tw.kills}</span><i data-act="x">✕</i></div><div class="cit-cards">`
        + (tw.lvl < MAX_LVL ? `<div class="cit-card ${this.gold < uc ? 'off' : ''}" data-act="up"><em>⬆️</em><b>Улучшить до ${tw.lvl + 1}</b><small>урон ${dmg} → ${dmg2}, дальше бьёт</small><u>💰 ${uc}</u></div>` : `<div class="cit-card off"><em>⭐</em><b>Предел</b><small>башня улучшена полностью</small><u>—</u></div>`)
        + `<div class="cit-card" data-act="sellask"><em>💰</em><b>Продать</b><small>вернётся 60% вложенного</small><u>+${sell}</u></div></div>`;
      if (this.askSell) html = `<div class="cit-sh-h"><b>Продать башню?</b><span>${d.icon} ${d.name} · ур. ${tw.lvl}</span><i data-act="x">✕</i></div><div class="cit-cards">` + `<div class="cit-card cit-danger" data-act="sell"><em>⚠️</em><b>Да, продать</b><small>это нельзя отменить</small><u>+${sell}</u></div><div class="cit-card" data-act="sellno"><em>↩️</em><b>Нет, оставить</b><small>вернуться к башне</small><u>&nbsp;</u></div>` + '</div>';
    }
    sh.innerHTML = html;
    sh.classList.toggle('on', !!html);
    this.ov.classList.toggle('cit-sheet-on', !!html);
  }
  private act(a: string, k: string): void {
    if (a === 'x') { this.deselect(); return; }
    if (a === 'sellask' || a === 'wsellask') { this.askSell = true; this.snd?.click(); this.sheet(); return; }
    if (a === 'sellno') { this.askSell = false; this.snd?.click(); this.sheet(); return; }
    if (a === 'tab') { this.tab = k as 'castle' | 'fort' | 'forge'; this.snd?.click(); this.sheet(); return; }
    if (a === 'wbuild' && this.selWall && !this.selWall.kind) {
      const D = WALL_W[k as WKind]; if (!D || this.gold < D.cost) return;
      const w = this.selWall;
      this.gold -= D.cost; w.kind = k as WKind; w.lvl = 1; w.spent = D.cost; w.cd = 0.5;
      this.dressWall(w); this.startBld(w, false); this.snd?.build();
      this.puff(w.bx, 0.6, w.bz, 4.5, [0.85, 0.8, 0.7]);
    } else if (a === 'wup' && this.selWall?.kind) {
      const w = this.selWall, c = WALL_W[w.kind!].up[w.lvl - 1];
      if (c === undefined || w.lvl >= MAX_LVL || this.gold < c || w.bld) return;
      this.gold -= c; w.spent += c;
      this.startBld(w, true); this.snd?.build();
    } else if (a === 'wsell' && this.selWall?.kind && this.askSell) {
      this.askSell = false;
      const w = this.selWall;
      this.gold += Math.round(w.spent * 0.6);
      w.bld?.bar?.remove(); w.bld?.scaf?.destroy(); w.bld = null;
      w.hold?.destroy(); w.hold = null; w.kind = null; w.lvl = 0; w.spent = 0; w.kills = 0; w.cd = 0;
      this.snd?.coin();
    } else if (a === 'fort') {
      const key = k as 'moat' | 'pal' | 'oil', lvl = key === 'moat' ? this.moatLvl : key === 'pal' ? this.palLvl : this.oilLvl;
      const c = FORT[key]?.cost[lvl];
      if (c === undefined || this.gold < c) return;
      this.gold -= c;
      if (key === 'moat') { this.moatLvl++; this.buildMoat(); }
      else if (key === 'pal') { this.palLvl++; this.palHp = PAL_HP[this.palLvl]!; this.buildPalisade(); this.palDs = this.paths.map((_, li) => this.palD(li)); }
      else { this.oilLvl++; this.buildPots(); }
      this.snd?.build();
    } else if (a === 'palfix') {
      if (!this.palLvl || this.gold < 60) return;
      const mx = PAL_HP[this.palLvl]!; if (this.palHp >= mx) return;
      this.gold -= 60; const was = this.palHp; this.palHp = Math.min(mx, this.palHp + mx * 0.5);
      if (was <= 0) this.palisadeBroken(false);
      this.snd?.build();
    } else if (a === 'forge') {
      const key = k as FKey, l = this.forge[key];
      if (l === undefined || l >= FORGE_MAX || this.gold < forgeCost(l)) return;
      this.gold -= forgeCost(l); this.forge[key]++;
      this.snd?.build();
      for (const tw of this.towers) this.puff(tw.slot.x, 3, tw.slot.z, 3, [1, 0.8, 0.35]);   // все башни разом
      for (const w of this.wallTs) if (w.kind) this.puff(w.bx, this.wallTop + 1, w.bz, 3, [1, 0.8, 0.35]);
    }
    if (a === 'build' && this.sel && !this.sel.tower) {
      const t = TOWERS[k as TKind];
      if (!t || this.gold < t.cost) return;
      this.gold -= t.cost;
      this.sel.tower = this.makeTower(k as TKind, this.sel);
      this.startBld(this.sel.tower, false);
      this.snd?.build();
      this.puff(this.sel.x, 0.6, this.sel.z, 3.5, [0.85, 0.8, 0.7]);
      this.hud();
      this.deselect();   // построили — меню прочь, чтобы видеть поле и кнопку волны
      return;
    } else if (a === 'up' && this.sel?.tower) {
      const tw = this.sel.tower, c = upCost(tw.kind, tw.lvl);
      if (tw.lvl >= MAX_LVL || this.gold < c || tw.bld) return;
      this.gold -= c; tw.spent += c;
      this.startBld(tw, true);   // уровень прибавится, когда достроят
      this.snd?.build();
    } else if (a === 'sell' && this.sel?.tower && this.askSell) {
      this.askSell = false;
      const tw = this.sel.tower;
      this.gold += Math.round(tw.spent * 0.6);
      tw.bld?.bar?.remove();
      tw.root.destroy();
      this.towers = this.towers.filter((t) => t !== tw);
      this.sel.tower = null;
      this.snd?.coin();
    } else if (a === 'repair') {
      if (this.gold < 50 || this.hp >= this.hpMax) return;
      this.gold -= 50; this.hp = Math.min(this.hpMax, this.hp + 30); this.snd?.build();
    } else if (a === 'walls') {
      const c = 120 + this.wallLvl * 90;
      if (this.gold < c || this.wallLvl >= 5) return;
      this.gold -= c; this.wallLvl++; this.hpMax += 40; this.hp += 40; this.snd?.build();
    } else if (a === 'keep') {
      const c = 140 + this.archLvl * 110;
      if (this.gold < c || this.archLvl >= 5) return;
      this.gold -= c; this.archLvl++; this.snd?.build();
    }
    this.hud();
    this.sheet();
  }

  // ═════════════════════════════ башни ═════════════════════════════
  private makeTower(kind: TKind, s: Slot): Tower {
    const root = new pc.Entity('cit-tower', this.app);
    root.setLocalPosition(s.x, 0.6, s.z);
    this.root.addChild(root);
    const head = new pc.Entity('cit-head', this.app);
    root.addChild(head);
    const tw: Tower = { bld: null, kind, lvl: 1, slot: s, root, head, cd: 0.4, spent: TOWERS[kind].cost, kills: 0 };
    this.dressTower(tw);
    this.towers.push(tw);
    return tw;
  }
  /** Внешний вид башни по виду и уровню: выше и наряднее с каждым уровнем. */
  /** Башня обороны: модель Meshy своего вида на каменном основании; с уровнем — крупнее и с золотыми кольцами. */
  private dressTower(tw: Tower): void {
    this.casting = true;
    for (const c of tw.root.children.slice()) if (c !== tw.head) c.destroy();
    const L = tw.lvl, k = 1 + 0.08 * (L - 1);
    const stone = this.mat('stone', {}), gold = this.mat('gold', { d: [0.95, 0.75, 0.25], gloss: 0.7 });
    const R = tw.root;
    this.glows = this.glows.filter((g) => g.e.parent && g.e.parent !== R && g.e.parent.parent !== R);
    this.prim('cylinder', 0, 0.35, 0, 4.4, 0.7, 4.4, stone, R);
    // Алексей 21.10 («чем выше уровень, тем выше башня — и радиус оправдан»): 2-й и 3-й уровень — башня на каменном ярусе
    const ph = this.plinthH(L);
    if (ph > 0) { const pl = new pc.Entity('cit-plinth', this.app); pl.setLocalPosition(0, 0.55, 0); R.addChild(pl); this.model('cit_bastion2', pl, { w: 4.7, sx: ph / (4.7 * 0.72), cast: true }); }
    for (let i = 0; i < L; i++) this.ring(0, 0.72 + ph * 0.88 + i * 0.02, 0, 2.15 - i * 0.28, 0.9, gold, R);   // золотые обручи — по одному на уровень
    const col = TOWERS[tw.kind].col, cm = this.mat('banner-' + tw.kind, { d: col, two: true });
    if (L >= 2) for (const sd of [-1, 1]) {   // флаги на ярусе
      const f = new pc.Entity('cit-flag', this.app); f.setLocalPosition(sd * 1.9, 0.7 + ph * 0.88, 0); R.addChild(f);
      this.prim('cylinder', 0, 1.6, 0, 0.12, 3.2, 0.12, this.mat('wood', {}), f);
      this.prim('box', 0.55, 2.7, 0, 1.1, 0.75, 0.04, cm, f);
      this.flags.push(f);
    }
    const MODEL: Record<TKind, [string, number, number]> = { cannon: ['cit_cannon', 3.2, 0.6], archer: ['cit_tw_archer', 3.9, 2.471], ballista: ['cit_tw_ballista', 4.4, 1.659], frost: ['cit_tw_frost', 3.7, 2.387], fire: ['cit_tw_fire', 3.2, 3.534] };
    const [key, w] = MODEL[tw.kind];
    const hold = new pc.Entity('cit-twm', this.app); hold.setLocalPosition(0, 0.7 + ph * 0.88, 0); hold.setLocalEulerAngles(0, Math.random() * 360, 0); R.addChild(hold);
    this.model(key, hold, { w: w * k, cast: true });
    tw.head.setLocalPosition(0, this.towerTop(tw.kind, L), 0);
    if (L >= 3) {   // кристалл над башней: светится цветом башни, сыплет искры
      const sc = TOWERS[tw.kind].shot, g = this.prim('sphere', 0, this.towerTop(tw.kind, L) + 1.4, 0, 0.9, 1.3, 0.9, this.mat('crystal-' + tw.kind, { d: [0, 0, 0], e: sc, ei: 2.2, unlit: true }), R);
      this.glows.push({ e: g, x: tw.slot.x, y: 0.6 + this.towerTop(tw.kind, L) + 1.4, z: tw.slot.z, col: sc, t: Math.random() });
    }
    tw.glow = undefined;
    this.casting = false;
  }
  private plinthH(L: number): number { return L >= 3 ? 4.2 : L === 2 ? 2.3 : 0; }
  /** Высота верха башни вида kind на уровне L (от основания) — оттуда она стреляет. */
  private towerTop(kind: TKind, L: number): number {
    const M: Record<TKind, [number, number]> = { cannon: [3.2, 0.6], archer: [3.9, 2.471], ballista: [4.4, 1.659], frost: [3.7, 2.387], fire: [3.2, 3.534] };
    const [w, hk] = M[kind], k = 1 + 0.08 * (L - 1);
    return 0.7 + this.plinthH(L) * 0.88 + w * k * hk * 0.92;
  }
  /** Угол дороги li на расстоянии r от центра (у замка дороги изгибаются мало). */
  private roadAng(li: number, r: number): number {
    const p = this.paths[li]!;
    let best = p.pts[p.pts.length - 1]!, bd = Infinity;
    for (let d = 0; d <= p.len; d += 0.8) { const q = this.pathAt(p, d), dd = Math.abs(Math.hypot(q.x, q.z) - r); if (dd < bd) { bd = dd; best = q; } }
    return Math.atan2(best.z, best.x);
  }
  private nearRoad(a: number, r: number, half: number): boolean {
    for (let li = 0; li < this.paths.length; li++) { const ra = this.roadAng(li, r), d = Math.abs(((a - ra) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI); if (d * r < half) return true; }
    return false;
  }
  /** Бастион у башни стены: каменная площадка на высоте стены, на ней лучники (по одному на уровень) или пушка. */
  private dressWall(w: WallT): void {
    this.casting = true;
    w.hold?.destroy();
    const h = new pc.Entity('cit-bastion', this.app);
    h.setLocalPosition(w.bx, 0, w.bz); h.setLocalEulerAngles(0, -w.a * pc.math.RAD_TO_DEG - 90, 0);   // локальная −Z — наружу
    this.root.addChild(h); w.hold = h;
    // Алексей 21.10 («на стене без стилей»): бастион — модель Meshy (тёмный камень с мхом и зубцами, как стены), площадка — на высоте H
    // пропорции модели почти без растяжки (сильно вытянутый камень «оплывал»): бастион чуть ниже стены, площадка — под зубцами
    const BW = 8.2, BS = this.bastionS(w.lvl), H = this.bastionH(w.lvl), gold = this.mat('gold', { d: [0.95, 0.75, 0.25], gloss: 0.7 });
    const body = new pc.Entity('cit-bastion-m', this.app); h.addChild(body);
    this.model('cit_bastion2', body, { w: BW, sx: BS, cast: true }, () => this.toFort(body));   // Алексей 22.10: новая модель — чёткая кладка
    for (let i = 0; i < w.lvl; i++) this.ring(0, H + 0.12 + i * 0.02, 0, 2.9 - i * 0.3, 0.9, gold, h);   // золотые обручи на площадке — по уровню
    if (w.lvl >= 2) for (const sd of [-1, 1]) {   // флаги на бастионе
      const f = new pc.Entity('cit-flag', this.app); f.setLocalPosition(sd * 3.1, H, 1.6); h.addChild(f);
      this.prim('cylinder', 0, 1.8, 0, 0.14, 3.6, 0.14, this.mat('wood', {}), f);
      this.prim('box', 0.6, 3, 0, 1.2, 0.8, 0.04, this.mat('banner-wall', { d: [0.55, 0.12, 0.1], two: true }), f);
      this.flags.push(f);
    }
    this.toFort(h);
    if (w.kind === 'archer') {
      const spots: [number, number][] = [[0, -1.3], [-1.7, -0.6], [1.7, -0.6]];
      for (let k = 0; k < w.lvl; k++) {
        const f = new pc.Entity('cit-warcher', this.app); f.setLocalPosition(spots[k]![0], H + 0.1, spots[k]![1]); f.setLocalEulerAngles(0, 180, 0); h.addChild(f);
        this.model('cit_wall_archer', f, { h: 2.9, cast: true });
      }
    } else {
      const two = w.lvl >= 3;
      for (const x of two ? [-1.5, 1.5] : [0]) {
        const c = new pc.Entity('cit-wcannon', this.app); c.setLocalPosition(x, H + 0.1, -0.4); c.setLocalEulerAngles(0, 180, 0); h.addChild(c);
        this.model('cit_cannon', c, { w: two ? 2.9 : 2.9 + 0.5 * (w.lvl - 1), cast: true });
      }
    }
    this.casting = false;
  }
  /** Высота площадки бастиона (модель 8.2 × 0.72 × растяжка, площадка — на 86% высоты, ниже зубцов). */
  private bastionS(lvl: number): number { return 1.3 + 0.22 * (Math.max(1, lvl) - 1); }   // Алексей 21.10: бастион растёт с уровнем
  private bastionH(lvl = 1): number { return 8.2 * 0.72 * this.bastionS(lvl) * 0.86; }
  /** Ров вокруг стен: кольцо воды с берегами, мостки на открытых дорогах; на 2-м уровне — колья во рву. */
  private buildMoat(): void {
    if (!this.moatEnt) {
      const wt = this.tex(256, 64, (g, w, h) => {
        g.fillStyle = 'rgb(70,130,160)'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${200 + Math.random() * 55},240,255,${0.15 + Math.random() * 0.35})`; g.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 26, 1 + Math.random() * 2); }
      });
      const m = new pc.StandardMaterial();
      m.diffuse = C(0.1, 0.24, 0.3); m.emissive = C(0.35, 0.6, 0.75); m.emissiveIntensity = 0.55; m.emissiveMap = wt; m.emissiveMapTiling = new pc.Vec2(30, 1);
      m.opacity = 0.88; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.gloss = 0.9; m.cull = pc.CULLFACE_NONE; m.update();
      this.mats.set('moat', m); this.moatMat = m;
      const bank = this.mat('bank', { d: [0.42, 0.36, 0.28], wtex: 'ground', wtile: 6, bump: 0.8 });
      this.moatEnt = this.ring(0, 0.03, 0, MOAT_OUT, MOAT_IN / MOAT_OUT, m);
      this.toFort(this.ring(0, 0.035, 0, MOAT_OUT + 1.3, MOAT_OUT / (MOAT_OUT + 1.3), bank));
      this.toFort(this.ring(0, 0.035, 0, MOAT_IN, (MOAT_IN - 1.3) / MOAT_IN, bank));
      for (let li = 0; li < this.nOpen; li++) this.addBridge(li);
      for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, r = (MOAT_IN + MOAT_OUT) / 2; this.burst(Math.cos(a) * r, 0.4, Math.sin(a) * r, 2, 2.5, 0.8, 0.5, 1.8, [0.7, 0.9, 1], 0.6, 'soft', 4); }
    }
    if (this.moatLvl >= 2 && !this.spikeEnts.length) {
      for (let li = 0; li < this.nOpen; li++) this.bridgeSpikes(li);
      const r = (MOAT_IN + MOAT_OUT) / 2;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + 0.11;
        if (this.nearRoad(a, r, 9)) continue;
        const hl = new pc.Entity('cit-spikes', this.app); hl.setLocalPosition(Math.cos(a) * r, -0.3, Math.sin(a) * r); hl.setLocalEulerAngles(0, -a * pc.math.RAD_TO_DEG - 90, 0);
        this.root.addChild(hl); this.spikeEnts.push(hl);
        const wood = this.mat('stake', { d: [0.55, 0.42, 0.3], wtex: 'bark', wtile: 1 }), tip = this.mat('stake-tip', { d: [0.78, 0.66, 0.5] });
        for (let k = 0; k < 5; k++) {   // заострённые колья торчат из воды наружу, вразнобой
          const st = new pc.Entity('cit-stake', this.app); st.setLocalPosition(-2.4 + k * 1.2 + rnd(-0.2, 0.2), 0, rnd(-0.8, 0.8)); st.setLocalEulerAngles(-28 + rnd(-8, 8), 0, rnd(-12, 12)); hl.addChild(st);
          const L = rnd(2.4, 3.3);
          this.prim('cylinder', 0, L / 2, 0, 0.34, L, 0.34, wood, st);
          this.prim('cone', 0, L + 0.3, 0, 0.36, 0.6, 0.36, tip, st);
        }
        this.toFort(hl);
      }
    }
  }
  /** Колья по обе стороны мостков — враги идут как раз между ними. */
  private bridgeSpikes(li: number): void {
    const r = (MOAT_IN + MOAT_OUT) / 2, a = this.roadAng(li, r), wood = this.mat('stake', { d: [0.55, 0.42, 0.3], wtex: 'bark', wtile: 1 }), tip = this.mat('stake-tip', { d: [0.78, 0.66, 0.5] });
    for (const sd of [-1, 1]) {
      const b = a + sd * (5.2 / r), hl = new pc.Entity('cit-spikes', this.app);
      hl.setLocalPosition(Math.cos(b) * r, -0.3, Math.sin(b) * r); hl.setLocalEulerAngles(0, -b * pc.math.RAD_TO_DEG - 90, 0);
      this.root.addChild(hl); this.spikeEnts.push(hl);
      for (let k = 0; k < 4; k++) {
        const st = new pc.Entity('cit-stake', this.app); st.setLocalPosition(-1.6 + k * 1.1, 0, rnd(-1.2, 1.2)); st.setLocalEulerAngles(rnd(-30, 30), 0, -sd * 25 + rnd(-8, 8)); hl.addChild(st);
        const L = rnd(2.2, 3);
        this.prim('cylinder', 0, L / 2, 0, 0.32, L, 0.32, wood, st);
        this.prim('cone', 0, L + 0.28, 0, 0.34, 0.56, 0.34, tip, st);
      }
      this.toFort(hl);
    }
  }
  /** Где дорога li пересекает частокол (расстояние от портала). */
  private palD(li: number): number {
    const P = this.paths[li]!;
    for (let d = 0; d < P.len; d += 0.5) { const q = this.pathAt(P, d); if (Math.hypot(q.x, q.z) <= PAL_R + 2.2) return d; }
    return P.len;
  }
  private addBridge(li: number): void {
    if (this.bridges[li]) return;
    if (this.moatLvl >= 2) this.bridgeSpikes(li);
    // Алексей 22.10: подъёмный мост — петля у стены; в бою поднят (дорога уходит в воду, враги бредут через ров), между волнами опущен
    const r0 = MOAT_IN - 1.6, a = this.roadAng(li, (MOAT_IN + MOAT_OUT) / 2), L = MOAT_OUT - MOAT_IN + 3.4, wood = this.mat('bridge', { d: [0.7, 0.55, 0.4], wtex: 'bark', wtile: 1 });
    const b = new pc.Entity('cit-bridge', this.app); b.setLocalPosition(Math.cos(a) * r0, 0.25, Math.sin(a) * r0); b.setLocalEulerAngles(0, Math.atan2(Math.cos(a), Math.sin(a)) * pc.math.RAD_TO_DEG, 0);
    this.root.addChild(b);
    const hinge = new pc.Entity('cit-bridge-h', this.app); b.addChild(hinge);
    this.casting = true;
    this.prim('box', 0, 0, L / 2, 6, 0.3, L, wood, hinge);
    for (const x of [-2.9, 2.9]) { this.prim('box', x, 0.65, L / 2, 0.25, 0.22, L - 0.4, wood, hinge); for (const z of [0.4, L / 2, L - 0.4]) this.prim('box', x, 0.3, z, 0.3, 0.9, 0.3, wood, hinge); }
    const chainM = this.mat('chain', { d: [0.25, 0.25, 0.27], gloss: 0.6 });
    for (const x of [-2.6, 2.6]) { const c = this.prim('cylinder', x, 2.4, -0.4, 0.12, 4.8, 0.12, chainM, b); c.setLocalEulerAngles(18, 0, 0); }   // цепи к воротам
    this.casting = false;
    this.bridges[li] = b; this.bridgeAng[li] = 0;
  }
  /** Частокол из заострённых брёвен за рвом, с проходами на дорогах; 3-й уровень — второй ряд. */
  private buildPalisade(): void {
    for (const e of this.palEnts) e.destroy();
    this.palEnts = [];
    const rows = this.palLvl >= 3 ? [PAL_R, PAL_R - 2.4] : [PAL_R];
    let pending = 0;
    const mine = this.palEnts;
    const loaded = (): void => { if (--pending === 0 && this.palEnts === mine) for (const e of mine) this.toFort(e); };   // в пачку — одним разом, когда встал весь ряд
    setTimeout(() => { if (pending > 0 && !this.closing && this.palEnts === mine) { pending = 0; for (const e of mine) this.toFort(e); } }, 20000);   // аудит 21.10: если что-то не загрузилось
    for (const R of rows) {
      const step = 7.4 / R;
      for (let a = 0; a < Math.PI * 2 - step * 0.5; a += step) {
        const gate = this.nearRoad(a, R, 4.5);   // Алексей 22.10: частокол сплошной — и поперёк дорог (враги ломают его там)
        const hl = new pc.Entity(gate ? 'cit-pal-gate' : 'cit-pal', this.app); hl.setLocalPosition(Math.cos(a) * R, 0, Math.sin(a) * R); hl.setLocalEulerAngles(0, -a * pc.math.RAD_TO_DEG - 90, 0);
        this.root.addChild(hl); this.palEnts.push(hl);
        pending++;
        this.model('cit_palisade', hl, { w: 7.8, sx: this.palLvl >= 2 ? 1.3 : 1, cast: true }, loaded);
      }
    }
    for (const e of this.palEnts.filter((_, i) => i % 4 === 0)) { const p = e.getLocalPosition(); this.burst(p.x, 0.6, p.z, 3, 2, 0.8, 0.8, 2.4, [0.6, 0.5, 0.4], 0.45, 'smoke', -0.4); }
  }
  /** Частокол прорван — часть брёвен повалена; починка возвращает. */
  private palisadeBroken(broken: boolean): void {
    // проломы — на дорогах и местами
    this.palEnts.forEach((e, i) => { if (e.name !== 'cit-pal-gate' && i % 3 !== 1) return; e.enabled = !broken; if (broken) { const p = e.getLocalPosition(); this.burst(p.x, 1, p.z, 4, 3, 0.9, 1, 2.6, [0.5, 0.42, 0.33], 0.5, 'smoke', -0.6); } });
    try { this.app.batcher.markGroupDirty(this.fortGroup); } catch { /* */ }
  }
  /** Котлы со смолой над воротами: по котлу на каждые ворота, льют на дорогу перед воротами. */
  private buildPots(): void {
    for (const p of this.pots) p.ent.destroy();
    this.pots = [];
    const wood = this.mat('wood', {});
    for (let li = 0; li < this.paths.length; li++) {
      const ga = this.gateAs[li]!, cy = this.gateTop * 0.58, r0 = WALL_R * Math.cos(Math.PI / 10) + 3.4;
      const hl = new pc.Entity('cit-pot', this.app); hl.setLocalPosition(Math.cos(ga) * r0, cy, Math.sin(ga) * r0); hl.setLocalEulerAngles(0, -ga * pc.math.RAD_TO_DEG - 90, 0);
      this.root.addChild(hl);
      this.casting = true;
      this.prim('box', 0, -0.2, 0, 4.4, 0.4, 3.2, wood, hl);   // помост, выступающий над воротами
      for (const x of [-1.9, 1.9]) this.prim('box', x, -1.6, 0.9, 0.35, 2.8, 0.35, wood, hl).setLocalEulerAngles(-28, 0, 0);
      this.casting = false;
      this.model('cit_cauldron', hl, { w: this.oilLvl >= 2 ? 3.2 : 2.6, cast: true });
      const pr = WALL_R + 6.5, pa = this.roadAng(li, pr);
      this.pots.push({ x: Math.cos(pa) * pr, z: Math.sin(pa) * pr, cx: Math.cos(ga) * r0, cy: cy + 1.6, cz: Math.sin(ga) * r0, ent: hl });
      this.burst(Math.cos(ga) * r0, cy + 1, Math.sin(ga) * r0, 5, 2, 0.9, 0.8, 2.4, [0.3, 0.28, 0.26], 0.5, 'smoke', -0.8);
    }
  }
  private wallTick(w: WallT, dt: number): void {
    if (!w.kind) return;
    if (this.bldTick(w, dt)) return;
    w.cd -= dt;
    if (w.cd > 0) return;
    const D = WALL_W[w.kind], R = D.range * lvlRange(w.lvl) * this.fR();
    let tgt: Enemy | null = null, far = -1;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const p = e.root.getLocalPosition();
      if (Math.hypot(p.x - w.bx, p.z - w.bz) > R) continue;
      const prog = e.d / e.path.len;
      if (prog > far) { far = prog; tgt = e; }
    }
    if (!tgt) return;
    w.cd = D.rate * this.fT() * (w.kind === 'archer' ? 1 / (0.7 + 0.3 * w.lvl) : 1);   // лучников больше — стрел больше
    const H = this.bastionH(w.lvl) + 1.8;
    const n = w.kind === 'cannon' && w.lvl >= 3 ? 2 : 1;
    for (let k = 0; k < n; k++) this.fire(w.kind, w.lvl, new pc.Vec3(w.bx + (k ? 1.2 : 0), H, w.bz), tgt, Math.round(D.dmg * lvlDmg(w.lvl) * this.fD()), w);
  }
  private oilTick(dt: number): void {
    if (!this.oilLvl) return;
    this.oilCd -= dt;
    for (const p of this.pots) if (Math.random() < dt * 1.5) this.emit(p.cx + rnd(-0.6, 0.6), p.cy, p.cz + rnd(-0.6, 0.6), 0, 1.4, 0, 1.6, 0.6, 2.2, [0.3, 0.28, 0.26], 0.3, 'smoke');   // котёл кипит
    if (this.oilCd > 0) return;
    let any = false;
    for (const p of this.pots) {
      const hitE = this.enemies.filter((e) => !e.dead && !e.def.fly && Math.hypot(e.root.getLocalPosition().x - p.x, e.root.getLocalPosition().z - p.z) < 6.5);
      if (!hitE.length) continue;
      any = true;
      const dmg = Math.round((this.oilLvl >= 2 ? 80 : 45) * this.fD());
      for (const e of hitE) { this.hit(e, dmg, 'fire', null); this.slow(e, 2.2, 0.5); }
      for (let i = 0; i < 26; i++) this.emit(p.cx + rnd(-0.8, 0.8), p.cy - 0.6, p.cz + rnd(-0.8, 0.8), (p.x - p.cx) * 0.9 + rnd(-1, 1), rnd(-2, 1), (p.z - p.cz) * 0.9 + rnd(-1, 1), rnd(0.6, 1), 0.5, 0.3, [0.12, 0.09, 0.06], 0.95, 'soft', 14);   // струя смолы
      this.burst(p.x, 0.6, p.z, 14, 6, 0.8, 0.6, 0.1, [1, 0.5, 0.12], 0.9, 'add', 6, 1.5);
      this.burst(p.x, 0.8, p.z, 6, 2, 1.6, 1.5, 4.5, [0.16, 0.14, 0.12], 0.55, 'smoke', -1);
      this.puff(p.x, 0.3, p.z, 6.5, [1, 0.45, 0.1]);
      this.vfx('smoke_dark', p.x, 1.2, p.z, 1.4); this.vfx('slash_fire', p.x, 1, p.z, 1.1);
    }
    if (any) { this.snd?.hiss(); this.snd?.hit('fire'); this.oilCd = this.oilLvl >= 2 ? 3.2 : 4.5; }
  }
  /** Замедление: держится сильнейшее из действующих (аудит 21.10: котёл ослаблял лёд 3-го уровня). */
  private slow(e: Enemy, t: number, k: number): void {
    e.slowK = e.slowT > 0 ? Math.min(e.slowK, k) : k;
    e.slowT = Math.max(e.slowT, t);
  }
  /** Начать стройку (up=false) или улучшение (up=true): леса вокруг, полоса над, пыль и искры; стреляет — когда достроят. */
  private startBld(o: Tower | WallT, up: boolean): void {
    const isT = 'slot' in o, lvl = up ? o.lvl + 1 : 1;
    const x = isT ? o.slot.x : o.bx, z = isT ? o.slot.z : o.bz;
    const top = isT ? this.towerTop(o.kind, lvl) + 0.6 : this.bastionH(lvl) + 2;
    const R = isT ? 2.7 : 4.6;
    const scaf = new pc.Entity('cit-scaf', this.app); scaf.setLocalPosition(x, isT ? 0.6 : 0, z); this.root.addChild(scaf);
    const wood = this.mat('wood', {}), plank = this.mat('plank', { d: [0.62, 0.47, 0.3], wtex: 'bark', wtile: 1 });
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; this.prim('cylinder', Math.cos(a) * R, top / 2, Math.sin(a) * R, 0.28, top, 0.28, wood, scaf); }
    for (let lv = 1; lv <= 3; lv++) {   // настилы на трёх высотах
      const y = (top * lv) / 3.4;
      for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; this.prim('box', Math.cos(a) * R, y, Math.sin(a) * R, i % 2 ? 0.35 : 2 * R, 0.16, i % 2 ? 2 * R : 0.35, plank, scaf); }
    }
    const bar = document.createElement('div'); bar.className = 'cit-bld'; bar.innerHTML = '<i></i><b>🔨</b>';
    this.ui['cit-lbls']!.appendChild(bar);
    o.bld = { t: 0, dur: up ? UP_T[lvl - 1] ?? 6 : BUILD_T, up, scaf, bar, fx: 0 };
    if (isT && !up) o.root.setLocalScale(1, 0.05, 1);
  }
  /** Стройка идёт: прогресс, рост, пыль и искры; в конце — новый уровень и золотая вспышка. true — ещё строится. */
  private bldTick(o: Tower | WallT, dt: number): boolean {
    const b = o.bld; if (!b) return false;
    const isT = 'slot' in o, x = isT ? o.slot.x : o.bx, z = isT ? o.slot.z : o.bz;
    b.t += dt; const k = Math.min(1, b.t / b.dur);
    if (isT && !b.up) o.root.setLocalScale(1, 0.05 + 0.95 * (1 - Math.pow(1 - k, 2)), 1);   // башня растёт из земли
    const top = isT ? this.towerTop(o.kind, b.up ? o.lvl + 1 : o.lvl) : this.bastionH(b.up ? o.lvl + 1 : o.lvl) + 1;
    b.fx -= dt;
    if (b.fx <= 0) {
      b.fx = 0.12;
      const a = Math.random() * Math.PI * 2, R = isT ? 2.6 : 4.4, y = (isT ? 0.6 : 0) + rnd(0.5, top * Math.max(0.3, k));
      this.burst(x + Math.cos(a) * R, y, z + Math.sin(a) * R, 4, 4, 0.35, 0.22, 0.05, [1, 0.78, 0.4], 1, 'add', 9);   // искры от молотков
      if (Math.random() < 0.45) this.emit(x + rnd(-2, 2), 0.6, z + rnd(-2, 2), rnd(-0.6, 0.6), 0.9, rnd(-0.6, 0.6), 1.4, 1.2, 3.4, [0.7, 0.64, 0.55], 0.4, 'smoke');   // пыль
      if (Math.random() < 0.35) this.snd?.hammer();
    }
    const cam = this.cam.camera!, out = new pc.Vec3();
    cam.worldToScreen(this.W(new pc.Vec3(x, (isT ? 0.6 : 0) + top + 2.2, z)), out);
    if (b.bar) { b.bar.style.transform = `translate(${out.x}px,${out.y}px) translate(-50%,-50%)`; (b.bar.firstElementChild as HTMLElement).style.width = Math.round(k * 100) + '%'; b.bar.style.display = out.z > 0 ? '' : 'none'; }
    if (k < 1) return true;
    // готово
    b.bar?.remove(); b.scaf?.destroy(); o.bld = null;
    if (b.up) { o.lvl++; if (isT) this.dressTower(o); else this.dressWall(o); }
    const hy = (isT ? 0.6 : 0) + top * 0.6;
    this.burst(x, hy, z, 26, 6, 1, 0.5, 0.08, [1, 0.85, 0.35], 1, 'add', -1.5, 2);
    this.burst(x, 0.8, z, 8, 2.5, 1.6, 1.6, 4.4, [0.75, 0.7, 0.62], 0.45, 'smoke', -0.6);
    this.vfx('impact_gold', x, hy, z, 1.6);
    this.puff(x, 0.6, z, 5, [1, 0.85, 0.3]);
    this.snd?.done();
    this.uiDirty = true;
    return false;
  }
  /** Экран загрузки: крутящийся остров (кадры, снятые с самой Цитадели), полоса и что сейчас грузится.
   *  Уходит, когда встали замок, стены, башни и площадки (декор и звери догружаются уже на глазах). */
  private loaderTick(rdt: number): void {
    const L = this.ld, el = this.ui['cit-load'];
    if (!el || !L.shown) return;
    L.ft += rdt;
    if (L.ft >= 0.1) {   // 10 кадров в секунду, 48 кадров — полный оборот
      L.ft = 0; L.frame = (L.frame + 1) % 48;
      const c = L.frame % 8, r = Math.floor(L.frame / 8);
      this.ui['cit-ld-isle']!.style.backgroundPosition = `${(c / 7) * 100}% ${(r / 5) * 100}%`;
    }
    const imp = L.imp ? L.impOk / L.imp : 0, late = L.late ? L.lateOk / L.late : 0;
    const k = Math.min(1, imp * 0.85 + late * 0.15);
    (this.ui['cit-ld-f'] as HTMLElement).style.width = Math.round(k * 100) + '%';
    this.ui['cit-ld-p']!.textContent = Math.round(k * 100) + '%';
    this.ui['cit-ld-t']!.textContent = imp < 0.35 ? 'Поднимаем остров над облаками…' : imp < 0.7 ? 'Возводим стены и башни Цитадели…' : imp < 1 ? 'Прокладываем дорогу к первому порталу…' : 'Остров готов';
    const sec = (performance.now() - L.t0) / 1000;
    if ((L.imp > 0 && L.impOk >= L.imp && sec > 1.6) || sec > 30) {   // всё важное встало (или ждём не дольше 30 с)
      L.shown = false;
      el.classList.add('off');
      setTimeout(() => { el.style.display = 'none'; }, 700);
      if (this.introText.length) this.banner(this.introText[0]!, this.introText[1]!, 6);
      setTimeout(() => { if (!this.closing) this.openLane(0); }, 500);
      this.snd?.setMood('calm');
    }
  }
  /** Меню звука: музыка и эффекты — вкл/выкл и громкость. */
  private sndPanel(): void {
    const sp = this.ui['cit-sndp']!, P = this.snd?.prefs;
    if (!P) { sp.innerHTML = '<div class="cit-sp-r">Звук недоступен</div>'; return; }
    const row = (k: 'm' | 's', name: string, on: boolean, v: number): string => `<div class="cit-sp-r"><button type="button" data-t="${k}" class="${on ? 'on' : ''}">${k === 'm' ? (on ? '🎵' : '🔇') : on ? '🔊' : '🔇'}</button><b>${name}</b><input type="range" min="0" max="100" value="${Math.round(v * 100)}" data-k="${k}V"><i>${on ? Math.round(v * 100) + '%' : 'выкл'}</i></div>`;
    const cur = sp.querySelector('input:focus') as HTMLInputElement | null;
    if (cur) { sp.querySelectorAll('i')[cur.dataset.k === 'mV' ? 0 : 1]!.textContent = Math.round(+cur.value) + '%'; return; }   // ползунок тянут — не пересобираем
    sp.innerHTML = row('m', 'Музыка', P.mOn, P.mV) + row('s', 'Эффекты', P.sOn, P.sV);
  }
  /** Покадровый эффект основной игры в точке острова. */
  private vfx(name: string, x: number, y: number, z: number, scale = 1, tint?: [number, number, number]): void {
    try { this.sfx?.play(name, this.W(new pc.Vec3(x, y, z)), { scale, tint }); } catch { /* */ }
  }
  private towerTick(tw: Tower, dt: number): void {
    if (this.bldTick(tw, dt)) return;   // строится — не стреляет
    if (tw.glow) { const k = 1 + Math.sin(this.t * 4 + tw.slot.x) * 0.08; tw.glow.setLocalScale(tw.kind === 'frost' ? 1.2 * k : 1.2 * k, tw.kind === 'frost' ? 2.6 * k : 1.2 * k, tw.kind === 'frost' ? 1.2 * k : 1.2 * k); if (tw.kind === 'frost') tw.glow.setLocalEulerAngles(0, this.t * 60, 0); }
    tw.cd -= dt;
    if (tw.cd > 0) return;   // аудит 21.10: на перезарядке целей не ищем
    const d = TOWERS[tw.kind], R = d.range * lvlRange(tw.lvl) * this.fR();
    let tgt: Enemy | null = null, far = -1;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const p = e.root.getLocalPosition(), dd = Math.hypot(p.x - tw.slot.x, p.z - tw.slot.z);
      if (dd > R) continue;
      const prog = e.d / e.path.len;   // бьём того, кто ближе к замку
      if (prog > far) { far = prog; tgt = e; }
    }
    if (!tgt) return;
    tw.cd = d.rate * this.fT();
    const from = new pc.Vec3(tw.slot.x, 0.6 + tw.head.getLocalPosition().y, tw.slot.z);
    this.fire(tw.kind, tw.lvl, from, tgt, Math.round(d.dmg * lvlDmg(tw.lvl) * this.fD()), tw);
  }
  /** Выстрел вида kind из точки from (src — кому засчитать сбитых; null — донжон и котлы, звук тише). */
  private fire(kind: TKind, lvl: number, from: pc.Vec3, tgt: Enemy, dmg: number, src: { kills: number } | null): void {
    const d = TOWERS[kind];
    const to = tgt.root.getLocalPosition().clone(); to.y += tgt.def.h * 0.55 + (tgt.def.fly ?? 0);
    const dist = from.distance(to), dur = Math.max(0.12, dist / d.speed);
    const e = this.takeShot(kind);
    e.setLocalPosition(from);
    if (kind === 'archer' || kind === 'ballista') {   // древко, наконечник, оперение — одна сетка; болт баллисты — та же стрела крупнее
      const big = kind === 'ballista' ? 2.2 : 1; e.setLocalScale(big, big, big);
      this.emit(from.x, from.y, from.z, 0, 0, 0, 0.12, 0.4 * big, 1.2 * big, [1, 0.95, 0.8], 0.8);   // щелчок тетивы
      if (kind === 'ballista') this.burst(from.x, from.y - 0.4, from.z, 4, 1.5, 0.6, 0.6, 1.6, [0.7, 0.66, 0.6], 0.35, 'smoke', -0.4);
    } else if (kind === 'cannon') {   // ядро: чёрный шар, из ствола — вспышка и клуб дыма
      this.emit(from.x, from.y, from.z, 0, 0, 0, 0.16, 1.2, 3.2, [1, 0.7, 0.3], 0.9);
      this.burst(from.x, from.y, from.z, 8, 3, 1.1, 1, 3.2, [0.75, 0.72, 0.68], 0.5, 'smoke', -0.6);
      this.vfx('dust', from.x, from.y, from.z, 0.9);
    } else if (kind === 'fire') {
      this.burst(from.x, from.y, from.z, 6, 4, 0.35, 0.6, 1.4, [1, 0.6, 0.2], 0.9);
    } else {
      this.burst(from.x, from.y, from.z, 5, 3, 0.3, 0.3, 0.9, [0.6, 0.9, 1], 0.8);
    }
    this.shots.push({ e, from, to, tgt, t: 0, dur, kind, dmg, arc: kind === 'fire' ? dist * 0.25 : kind === 'cannon' ? dist * 0.2 : kind === 'archer' ? dist * 0.12 : kind === 'frost' ? dist * 0.06 : dist * 0.03, lvl, emitT: 0, spin: Math.random() * 360, src });
    this.fired++;
    if (this.catchKind !== -2 && (this.catchKind < 0 || T_ORDER[this.catchKind] === kind)) { this.catchKind = -2; this.speed = 0.03; this.tx = (from.x * 0.6 + to.x * 0.4); this.tz = (from.z * 0.6 + to.z * 0.4); this.dist = 18; }   // для робота-снимков
    if (src) this.snd?.shot(kind);
  }
  private shotKey = (k: TKind): string => (k === 'archer' || k === 'ballista' ? 'arrow' : k);
  /** Снаряд из запаса (или новый, если запас пуст): стрела — одна сетка, ядро, огненный шар, ледяной осколок. */
  private takeShot(kind: TKind): pc.Entity {
    const key = this.shotKey(kind), free = this.shotPool.get(key);
    const e = free?.pop();
    if (e) { e.enabled = true; return e; }
    const n = new pc.Entity('cit-shot', this.app);
    this.root.addChild(n);
    if (key === 'arrow') {
      const m = this.mat('arrow-vc', { d: [1, 1, 1], gloss: 0.35, two: true });
      if (!m.diffuseVertexColor) { m.diffuseVertexColor = true; m.update(); }
      n.addComponent('render', { meshInstances: [new pc.MeshInstance(this.arrowMesh(), m)], castShadows: false, receiveShadows: false, layers: [this.layer.id] });
    } else if (key === 'cannon') this.prim('sphere', 0, 0, 0, 0.85, 0.85, 0.85, this.mat('shot-ball', { d: [0.08, 0.08, 0.09], gloss: 0.6 }), n);
    else if (key === 'fire') {
      this.prim('sphere', 0, 0, 0, 0.9, 0.9, 0.9, this.mat('shot-fire', { d: [1, 0.5, 0.1], e: [1, 0.55, 0.12], ei: 3, unlit: true }), n);
      this.prim('sphere', 0, 0, 0, 1.5, 1.5, 1.5, this.mat('shot-fire-halo', { d: [0, 0, 0], e: [1, 0.35, 0.05], ei: 1.2, op: 0.35, unlit: true }), n);
    } else { const sh = this.prim('cone', 0, 0, 0, 0.45, 1.3, 0.45, this.mat('shot-ice', { d: [0.7, 0.92, 1], e: [0.4, 0.8, 1], ei: 1.6 }), n); sh.setLocalEulerAngles(90, 0, 0); }
    return n;
  }
  private giveShot(kind: TKind, e: pc.Entity): void {
    e.enabled = false;
    const key = this.shotKey(kind);
    let l = this.shotPool.get(key); if (!l) { l = []; this.shotPool.set(key, l); }
    if (l.length < 60) l.push(e); else e.destroy();
  }
  private arrowM: pc.Mesh | null = null;
  /** Стрела одной сеткой: древко, железный наконечник, оперение крестом; цвета — в вершинах. +Z — вперёд. */
  private arrowMesh(): pc.Mesh {
    if (this.arrowM) return this.arrowM;
    const P: number[] = [], N: number[] = [], Cl: number[] = [], I: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[], col: number[]): void => {
      const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!, vx = d[0]! - a[0]!, vy = d[1]! - a[1]!, vz = d[2]! - a[2]!;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const o = P.length / 3;
      for (const v of [a, b, c, d]) { P.push(v[0]!, v[1]!, v[2]!); N.push(nx, ny, nz); Cl.push(col[0]!, col[1]!, col[2]!, 1); }
      I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    const box = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, col: number[]): void => {
      const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col); quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col); quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col); quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
    };
    const wood = [0.45, 0.3, 0.17], iron = [0.62, 0.64, 0.68], fl = [0.92, 0.9, 0.85];
    box(0, 0, 0, 0.035, 0.035, 0.75, wood);
    const t = [0, 0, 0.99], hb = 0.1, zb = 0.61;   // наконечник — четырёхгранная пирамидка
    const b0 = [-hb, -hb, zb], b1 = [hb, -hb, zb], b2 = [hb, hb, zb], b3 = [-hb, hb, zb];
    quad(b0, b1, t, t, iron); quad(b1, b2, t, t, iron); quad(b2, b3, t, t, iron); quad(b3, b0, t, t, iron); quad(b3, b2, b1, b0, iron);
    quad([0, -0.13, -0.81], [0, -0.13, -0.51], [0, 0.13, -0.51], [0, 0.13, -0.81], fl);   // оперение
    quad([-0.13, 0, -0.81], [0.13, 0, -0.81], [0.13, 0, -0.51], [-0.13, 0, -0.51], fl);
    const m = new pc.Mesh(this.app.graphicsDevice);
    m.setPositions(P); m.setNormals(N); m.setColors(Cl); m.setIndices(I); m.update(pc.PRIMITIVE_TRIANGLES);
    this.meshes.push(m); m.incRefCount();
    return (this.arrowM = m);
  }
  private shotTick(s: Shot, dt: number): boolean {
    s.t += dt;
    if (s.tgt && !s.tgt.dead) { const p = s.tgt.root.getLocalPosition(); s.to.set(p.x, p.y + s.tgt.def.h * 0.55 + (s.tgt.def.fly ?? 0), p.z); }
    const k = Math.min(1, s.t / s.dur);
    const x = s.from.x + (s.to.x - s.from.x) * k, z = s.from.z + (s.to.z - s.from.z) * k;
    const y = s.from.y + (s.to.y - s.from.y) * k + Math.sin(k * Math.PI) * s.arc;
    const prev = s.e.getLocalPosition().clone();
    s.e.setLocalPosition(x, y, z);
    const dir = new pc.Vec3(x, y, z).sub(prev);
    if (dir.lengthSq() > 1e-6) { s.e.lookAt(this.W(new pc.Vec3(x, y, z).sub(dir)), this.up); if (s.kind === 'frost') { s.spin += dt * 540; s.e.rotateLocal(0, 0, s.spin); } }   // lookAt смотрит -Z: «назад», чтобы +Z (наконечник) шёл вперёд
    s.emitT -= dt;
    if (s.emitT <= 0 && k < 1) {   // шлейф
      if (s.kind === 'cannon') { s.emitT = 0.04; this.emit(x, y, z, 0, 0.6, 0, 0.7, 0.5, 1.6, [0.55, 0.52, 0.5], 0.35, 'smoke'); }
      else if (s.kind === 'fire') { s.emitT = 0.025; this.emit(x, y, z, rnd(-1, 1), rnd(0, 1.5), rnd(-1, 1), 0.5, 1.1, 0.2, [1, 0.5 + Math.random() * 0.3, 0.1], 0.9); this.emit(x, y, z, 0, 1.2, 0, 1.1, 0.8, 2.6, [0.25, 0.22, 0.2], 0.35, 'smoke'); }
      else if (s.kind === 'frost') { s.emitT = 0.03; this.emit(x, y, z, rnd(-0.6, 0.6), rnd(-0.6, 0.6), rnd(-0.6, 0.6), 0.45, 0.45, 0.1, [0.65, 0.92, 1], 0.9); }
      else { s.emitT = s.kind === 'ballista' ? 0.02 : 0.035; this.emit(x, y, z, 0, 0, 0, 0.32, s.kind === 'ballista' ? 0.55 : 0.32, 0.06, [0.95, 0.95, 0.9], 0.45, 'soft'); }
    }
    if (k < 1) return true;
    // попадание
    this.snd?.hit(s.kind);
    if (s.kind === 'archer') { this.burst(s.to.x, s.to.y, s.to.z, 5, 5, 0.25, 0.22, 0.05, [1, 0.85, 0.55], 1, 'add', 9); this.vfx('impact_white', s.to.x, s.to.y, s.to.z, 0.45); }
    else if (s.kind === 'ballista') { this.vfx('impact_gold', s.to.x, s.to.y, s.to.z, 0.7); this.burst(s.to.x, s.to.y, s.to.z, 10, 8, 0.35, 0.3, 0.05, [1, 0.8, 0.5], 1, 'add', 12); this.burst(s.to.x, s.to.y - 0.5, s.to.z, 3, 1.5, 0.9, 1, 2.6, [0.55, 0.5, 0.45], 0.4, 'smoke', -0.5); }
    else if (s.kind === 'cannon') {   // ядро: вспышка, комья земли, пыль
      this.vfx('impact_white', s.to.x, s.to.y, s.to.z, 1.3, [1, 0.85, 0.6]); this.vfx('dust', s.to.x, Math.max(0.8, s.to.y - 0.6), s.to.z, 1.6); this.shake = Math.max(this.shake, 0.12);
      this.emit(s.to.x, s.to.y, s.to.z, 0, 0, 0, 0.18, 1.5, 4.2, [1, 0.75, 0.4], 0.6);
      this.burst(s.to.x, Math.max(0.3, s.to.y - 1), s.to.z, 12, 7, 0.8, 0.35, 0.2, [0.4, 0.33, 0.25], 0.95, 'soft', 14, 4);
      this.burst(s.to.x, s.to.y, s.to.z, 7, 2.5, 1.5, 1.4, 4.6, [0.6, 0.55, 0.48], 0.5, 'smoke', -0.8);
    } else if (s.kind === 'fire') {   // взрыв огненного шара
      this.vfx('impact_gold', s.to.x, s.to.y, s.to.z, 1.5, [1, 0.55, 0.2]); this.vfx('slash_fire', s.to.x, s.to.y, s.to.z, 0.9); this.vfx('smoke_dark', s.to.x, s.to.y + 0.6, s.to.z, 1.2); this.shake = Math.max(this.shake, 0.1);
      this.emit(s.to.x, s.to.y, s.to.z, 0, 0, 0, 0.2, 1.5, 4, [0.9, 0.45, 0.12], 0.55);   // вспышка
      this.burst(s.to.x, s.to.y, s.to.z, 18, 10, 0.7, 0.45, 0.1, [0.95, 0.45, 0.08], 0.85, 'add', 9, 3);   // искры
      this.burst(s.to.x, s.to.y, s.to.z, 6, 2.5, 1.6, 1.5, 4.5, [0.22, 0.2, 0.19], 0.5, 'smoke', -1.2);   // дым вверх
    } else {
      this.vfx('blue_burst', s.to.x, s.to.y, s.to.z, 0.9);
      this.emit(s.to.x, s.to.y, s.to.z, 0, 0, 0, 0.22, 1.2, 3.5, [0.35, 0.6, 0.85], 0.5);
      this.burst(s.to.x, s.to.y, s.to.z, 12, 7, 0.55, 0.35, 0.08, [0.45, 0.75, 1], 0.85, 'add', 10, 2);
      this.burst(s.to.x, s.to.y - 0.5, s.to.z, 3, 1.2, 1.2, 1.5, 3.5, [0.8, 0.92, 1], 0.35, 'smoke');
    }
    const d = TOWERS[s.kind];
    if (d.splash) {
      const R = d.splash * (1 + 0.12 * (s.lvl - 1));
      for (const e of this.enemies) {
        if (e.dead) continue;
        const p = e.root.getLocalPosition();
        if (Math.hypot(p.x - s.to.x, p.z - s.to.z) > R) continue;
        this.hit(e, s.dmg, s.kind, s.src);
        if (d.slow) this.slow(e, 1.8 + 0.4 * s.lvl, Math.max(0.3, 1 - d.slow - 0.06 * (s.lvl - 1)));
      }
      this.puff(s.to.x, Math.max(0.2, s.to.y - 1), s.to.z, R, s.kind === 'fire' ? [1, 0.45, 0.1] : s.kind === 'cannon' ? [0.9, 0.75, 0.5] : [0.5, 0.9, 1]);
    } else if (s.tgt && !s.tgt.dead) this.hit(s.tgt, s.dmg, s.kind, s.src);
    this.giveShot(s.kind, s.e);
    return false;
  }
  private hit(e: Enemy, dmg: number, kind: TKind, src: { kills: number } | null = null): void {
    const armor = kind === 'ballista' ? e.def.armor * 0.25 : e.def.armor;
    e.hp -= Math.max(1, dmg - armor);
    if (e.hp <= 0 && !e.dead) {
      e.dead = true; e.dieT = 0;
      const g = Math.round(e.def.gold * GOLD_K * (1 + 0.04 * (this.wave - 1)));
      this.gold += g; this.kills++;
      const p = e.root.getLocalPosition();
      this.label(`+${g}`, new pc.Vec3(p.x, p.y + e.def.h + 1 + (e.def.fly ?? 0), p.z));
      const hy = p.y + e.def.h * 0.5 + (e.def.fly ?? 0);
      this.burst(p.x, hy, p.z, e.def.boss ? 14 : 5, e.def.boss ? 3 : 1.6, 1.3, e.def.boss ? 2.5 : 1, e.def.boss ? 7 : 3, [0.16, 0.14, 0.16], 0.6, 'smoke', -1.5);
      this.burst(p.x, hy, p.z, e.def.boss ? 24 : 7, 3, 0.9, 0.35, 0.05, [1, 0.82, 0.3], 1, 'add', -2.5);
      this.vfx('smoke_dark', p.x, hy, p.z, e.def.boss ? 2.4 : 0.8);
      if (e.def.boss) { this.vfx('blue_burst', p.x, hy, p.z, 3); this.vfx('impact_gold', p.x, hy, p.z, 2.6); this.shake = 0.5; }
      if (src) src.kills++;
      this.snd?.kill(!!e.def.boss, e.kind === 'grunt' || e.kind === 'knight');
      this.snd?.coin();
      this.uiDirty = true;   // аудит 21.10: меню и полоса — раз в кадр, а не на каждое убийство
    }
  }

  // ═════════════════════════════ враги и волны ═════════════════════════════
  private waveList(w: number): { kind: EKind; path: number; at: number }[] {
    const out: { kind: EKind; path: number; at: number }[] = [];
    const pool: EKind[] = ['grunt'];
    if (w >= 2) pool.push('scout');
    if (w >= 3) pool.push('wolf');
    if (w >= 4) pool.push('brute');
    if (w >= 6) pool.push('morak');
    if (w >= 7) pool.push('ghost');
    if (w >= 9) pool.push('knight');
    // v7 (Алексей 21.10): враги идут только по открытым дорогам (глава 1 — одна, потом две, потом три)
    const n = 6 + Math.round(w * 2.2);
    const lanes = Math.max(1, this.nOpen);
    const l0 = Math.floor(Math.random() * lanes);
    let at = 0;
    for (let i = 0; i < n; i++) {
      const kind = i < 3 ? 'grunt' : pool[Math.floor(Math.random() * pool.length)]!;
      out.push({ kind, path: (l0 + (i % lanes)) % lanes, at });
      at += (kind === 'wolf' || kind === 'scout' ? 0.55 : kind === 'brute' || kind === 'knight' ? 1.5 : 0.9) / Math.min(1.6, 0.8 + 0.2 * lanes);
    }
    if (w % LANE_WAVES === 0) out.push({ kind: w % (LANE_WAVES * 3) === 0 || (w > LANE_WAVES * 3 && w % 10 === 0) ? 'dragon' : 'boss', path: lanes - 1, at: at + 2 });   // босс — по самой новой дороге
    return out;
  }
  private callWave(): void {
    if (this.over || this.spawning.length || this.nOpen === 0 || this.enemies.some((e) => !e.dead)) return;   // аудит 21.10: иначе пропадали награда волны и глава
    if (this.waveT > 0 && this.wave > 0) { const b = Math.round(this.waveT * 2); if (b > 0) { this.gold += b; this.label(`+${b} за спешку`, new pc.Vec3(0, 26, 0)); } }
    this.wave++;
    this.spawning = this.waveList(this.wave);
    this.waveClock = 0;
    this.waveT = 0;
    this.snd?.horn();
    const boss = this.spawning.find((s) => ENEMIES[s.kind].boss);
    this.banner(`Волна ${this.wave}`, boss ? `Идёт ${ENEMIES[boss.kind].name}!` : `${this.spawning.length} врагов`, 2.4);
    this.hud();
  }
  private spawn(kind: EKind, pi: number): void {
    const def = ENEMIES[kind], path = this.paths[pi]!;
    const w = this.wave, mult = 1 + 0.17 * (w - 1) + 0.012 * (w - 1) * (w - 1);
    const root = new pc.Entity('cit-enemy', this.app);
    const p0 = path.pts[0]!;
    root.setLocalPosition(p0.x, 0, p0.z);
    this.root.addChild(root);
    const body = new pc.Entity('cit-ebody', this.app);
    root.addChild(body);
    this.model(def.model, body, { h: def.h, anim: true });
    const bar = new pc.Entity('cit-bar', this.app);
    bar.setLocalPosition(0, def.h + 0.7 + (def.fly ?? 0), 0);
    root.addChild(bar);
    const bw = def.boss ? 3.4 : 1.6;
    this.prim('box', 0, 0, 0, bw + 0.12, 0.26, 0.04, this.mat('bar-bg', { d: [0, 0, 0], e: [0.05, 0.05, 0.05], unlit: true }), bar);
    const fg = this.prim('box', 0, 0, 0.03, bw, 0.18, 0.04, this.mat(def.boss ? 'bar-boss' : 'bar-fg', { d: [0, 0, 0], e: def.boss ? [1, 0.25, 0.9] : [0.95, 0.2, 0.15], unlit: true }), bar);
    const hp = Math.round(def.hp * mult);
    this.enemies.push({ kind, def, path, d: 0, hp, max: hp, speed: def.speed * (1 + Math.min(0.35, w * 0.012)), slowT: 0, slowK: 1, root, body, bar, fg, dead: false, dieT: 0, wob: Math.random() * 10, side: rnd(-1.2, 1.2), y: def.fly ?? 0 });
  }
  private enemyTick(e: Enemy, dt: number): boolean {
    if (e.dead) {
      e.dieT += dt;
      const k = Math.max(0, 1 - e.dieT / 0.45);
      e.root.setLocalScale(k, k, k);
      if (e.dieT >= 0.45) { e.root.destroy(); return false; }
      return true;
    }
    if (e.slowT > 0) e.slowT -= dt;
    const ep = e.root.getLocalPosition(), er = Math.hypot(ep.x, ep.z), inMoat = this.moatLvl > 0 && !e.def.fly && er > MOAT_IN - 1.2 && er < MOAT_OUT + 1.2;
    // Алексей 22.10: ров замедляет и ранит (вода, на 2-м уровне — колья), враги бредут по пояс
    const sp = e.speed * (e.slowT > 0 ? e.slowK : 1) * (inMoat ? (this.moatLvl >= 2 ? 0.42 : 0.58) : 1);
    if (inMoat) { e.hp -= (this.moatLvl >= 2 ? 10 : 4) * (1 + 0.06 * this.wave) * this.fD() * dt; if (e.hp <= 0) this.hit(e, 1, 'archer', null); if (Math.random() < dt * 4) this.emit(ep.x + rnd(-0.6, 0.6), 0.2, ep.z + rnd(-0.6, 0.6), rnd(-1, 1), 1.8, rnd(-1, 1), 0.5, 0.35, 0.9, [0.7, 0.9, 1], 0.6, 'soft', 4); }
    if (e.dead) return true;
    // частокол: враг у него стоит и ломает, колья ранят; прорвали — проходят
    const pd = this.palLvl && this.palHp > 0 && !e.def.fly ? this.palDs[this.paths.indexOf(e.path)] ?? Infinity : Infinity;
    if (e.d + sp * dt >= pd && e.d < pd + 0.5) {
      e.d = Math.min(e.d, pd); e.atPal = true;
      this.palHp -= e.def.dmg * 0.45 * dt;
      e.hp -= (6 + 5 * this.palLvl) * (1 + 0.04 * this.wave) * this.fD() * dt;   // заострённые брёвна
      if (Math.random() < dt * 2.5) { const q = e.root.getLocalPosition(); this.burst(q.x, 1.4, q.z, 2, 2, 0.5, 0.3, 0.6, [0.6, 0.48, 0.32], 0.7, 'soft', 8); this.snd?.play('woodBreak', 0.12, 260, 0.2); }
      if (e.hp <= 0) this.hit(e, 1, 'archer', null);
      if (this.palHp <= 0) { this.palHp = 0; this.palisadeBroken(true); this.snd?.woodBreak(); this.banner('Частокол прорван', 'Залатайте его: нажмите на частокол или в меню замка. Между волнами он и сам немного чинится.', 3); }
      if (this.palHp > 0) { e.wob += dt * 6; e.body.setLocalEulerAngles(Math.sin(e.wob) * 9, e.body.getLocalEulerAngles().y, 0); if (e.dead) return true; e.fg.setLocalScale((e.def.boss ? 3.4 : 1.6) * Math.max(0.001, e.hp / e.max), 0.18, 0.04); e.bar.setRotation(this.cam.getRotation()); return true; }
    } else e.atPal = false;
    e.d += sp * dt;
    if (e.d >= e.path.len) {
      this.hp -= e.def.dmg;   // частокол держит врагов раньше — здесь удар по стенам
      const p = e.root.getLocalPosition();
      this.puff(p.x, 1, p.z, 3, [0.9, 0.3, 0.2]);
      this.snd?.thud();
      this.shake = 0.35;
      e.dead = true;   // аудит 21.10: летящие в него стрелы не дают золота за врага, который уже ударил по замку
      e.root.destroy();
      if (this.hp <= 0) this.lose();
      this.hud();
      return false;
    }
    const P = e.path.pts, A = e.path.acc;
    let i = 1; while (i < A.length - 1 && A[i]! < e.d) i++;
    const a = P[i - 1]!, b = P[i]!, k = (e.d - A[i - 1]!) / Math.max(1e-6, A[i]! - A[i - 1]!);
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
    const x = a.x + dx * k + (-dz / L) * e.side, z = a.z + dz * k + (dx / L) * e.side;
    e.wob += dt * sp * 2.2;
    const y = e.y + (e.def.fly ? Math.sin(this.t * 2 + e.wob) * 0.4 : Math.abs(Math.sin(e.wob)) * 0.12) - (inMoat ? 0.9 : 0);   // во рву — по пояс в воде
    e.root.setLocalPosition(x, y, z);
    e.body.setLocalEulerAngles(e.def.fly ? 0 : Math.sin(e.wob) * 4, Math.atan2(dx, dz) * pc.math.RAD_TO_DEG, 0);
    const fr = Math.max(0.001, e.hp / e.max), bw = e.def.boss ? 3.4 : 1.6;
    e.fg.setLocalScale(bw * fr, 0.18, 0.04);
    e.fg.setLocalPosition(-(bw * (1 - fr)) / 2, 0, 0.03);
    e.bar.setRotation(this.cam.getRotation());
    return true;
  }
  private shake = 0;
  private lose(): void {
    if (this.over) return;
    this.over = true;
    this.hp = 0;
    const held = Math.max(0, this.wave - 1);
    if (held > this.best) { this.best = held; lsSet('cit:best', String(this.best)); }
    this.snd?.horn(true);
    this.ui['cit-end-t']!.textContent = 'Цитадель пала';
    this.ui['cit-end-s']!.textContent = held ? `Продержались ${held} ${plural(held, 'волну', 'волны', 'волн')}, сбито врагов: ${this.kills}. Рекорд: ${this.best}.` : `Замок не выдержал первой волны. Рекорд: ${this.best}.`;
    this.ui['cit-end']!.classList.add('on');
    this.deselect();
  }
  private restart(): void {   // v7: заново — с первой главы: остров пересобирается (снова один портал, без укреплений)
    if (this.closing) return;   // аудит 21.10: «Выйти» и сразу «Заново» ломали новый остров
    const o = this.o;
    this.kill(); open = null;
    openCitadel(o);
  }

  // ═════════════════════════════ эффекты и подписи ═════════════════════════════
  private puff(x: number, y: number, z: number, r: number, col: number[]): void {
    let m = this.mats.get('puff');   // аудит 21.10: один материал на все вспышки, цвет и прозрачность — параметрами
    if (!m) { m = new pc.StandardMaterial(); m.diffuse = C(0, 0, 0); m.emissive = C(1, 1, 1); m.opacity = 0.45; m.blendType = pc.BLEND_ADDITIVE; m.depthWrite = false; m.useLighting = false; m.useFog = false; m.cull = pc.CULLFACE_NONE; m.update(); this.mats.set('puff', m); }
    const e = this.ring(x, y, z, r * 0.3, 0.55, m), mi = e.render!.meshInstances[0]!;
    mi.setParameter('material_emissive', new Float32Array([col[0]! * 0.7, col[1]! * 0.7, col[2]! * 0.7]));
    mi.setParameter('material_opacity', 0.45);
    this.fxs.push({ e, t: 0, dur: 0.45, s0: r * 0.3, s1: r, mi, a0: 0.45 });
  }
  private iq = new pc.Quat(); private cR = new pc.Vec3(); private cU = new pc.Vec3(); private cP = new pc.Vec3(); private srt: number[] = [];
  /** Все «плоские» эффекты кадра: частицы, облака, дымка, туман, капли — каждый вид одной сеткой (было ~370 отдельных отрисовок). */
  private fxTickAll(rdt: number): void {
    const fx = this.fx; if (!fx) return;
    this.iq.copy(this.root.getRotation()).invert();
    const R = this.iq.transformVector(this.cam.right, this.cR), U = this.iq.transformVector(this.cam.up, this.cU);
    this.root.getWorldTransform().clone().invert().transformPoint(this.cam.getPosition(), this.cP);
    this.partTick(rdt, R, U);
    // облака — от дальних к ближним (прозрачные без сортировки мерцают)
    const cd = this.cloudsD, o = this.srt; o.length = cd.length;
    for (let i = 0; i < cd.length; i++) o[i] = i;
    const P = this.cP, d2 = (c: { x: number; y: number; z: number }): number => (c.x - P.x) ** 2 + (c.y - P.y) ** 2 + (c.z - P.z) ** 2;
    o.sort((a, b) => d2(cd[b]!) - d2(cd[a]!));
    fx.cloud.begin();
    for (const i of o) { const c = cd[i]!, w = c.w / 2, h = c.h / 2; fx.cloud.push(c.x, c.y, c.z, R.x * w, R.y * w, R.z * w, U.x * h, U.y * h, U.z * h, 1, 1, 1, 1); }
    fx.cloud.end();
    fx.mist.begin();
    for (const m of this.mists) {   // дымка дышит и чуть дрейфует
      const k = 1 + 0.12 * Math.sin(this.t * m.sp + m.ph), w = m.s * k / 2, h = m.s * 0.5 * k / 2;
      fx.mist.push(m.x + Math.sin(this.t * 0.11 * m.sp + m.ph) * 2.5, m.y + Math.sin(this.t * 0.4 * m.sp + m.ph) * 0.6, m.z + Math.cos(this.t * 0.09 * m.sp + m.ph) * 2.5, R.x * w, R.y * w, R.z * w, U.x * h, U.y * h, U.z * h, 1, 1, 1, 1);
    }
    fx.mist.end();
    fx.fog.begin();
    for (const f of this.fogSheets) {   // клочья тумана лежат над травой и плывут по кругу
      const a = f.ph + this.t * f.sp, th = a * 40 * pc.math.DEG_TO_RAD, h = f.sz / 2, c = Math.cos(th) * h, sn = Math.sin(th) * h;
      fx.fog.push(Math.cos(a) * f.r, f.y, Math.sin(a) * f.r, c, 0, -sn, sn, 0, c, 1, 1, 1, 1);
    }
    fx.fog.end();
    fx.drip.begin();
    const rx = R.x * 0.11, ry = R.y * 0.11, rz = R.z * 0.11;
    for (const d of this.drips) fx.drip.push(d.x, d.y, d.z, rx, ry, rz, 0, 0.75, 0, 1, 1, 1, 1);   // вертикальная чёрточка лицом к камере
    fx.drip.end();
  }
  private fxTick(f: Fx, dt: number): boolean {
    f.t += dt;
    const k = Math.min(1, f.t / f.dur), s = f.s0 + (f.s1 - f.s0) * k;
    f.e.setLocalScale(s, 1, s);
    f.mi.setParameter('material_opacity', f.a0 * (1 - k));
    if (k < 1) return true;
    f.e.destroy();
    return false;
  }
  private label(text: string, p: pc.Vec3): void {
    if (this.labels.length > 24) { this.labels[0]!.el.remove(); this.labels.shift(); }
    const el = document.createElement('div');
    el.className = 'cit-lbl'; el.textContent = text;
    this.ui['cit-lbls']!.appendChild(el);
    this.labels.push({ el, p, t: 0 });
  }
  private banner(t: string, s: string, sec: number): void {
    const b = this.ui['cit-banner']!;
    this.ui['cit-bt']!.textContent = t; this.ui['cit-bs']!.textContent = s;
    b.classList.add('on');
    clearTimeout((b as unknown as { _t?: number })._t);
    (b as unknown as { _t?: number })._t = window.setTimeout(() => b.classList.remove('on'), sec * 1000);
  }
  private hud(): void {
    const u = this.ui;
    u['cit-gold']!.textContent = String(this.gold);
    u['cit-wave']!.textContent = this.wave ? String(this.wave) : '—';
    u['cit-hpt']!.textContent = `${Math.max(0, Math.ceil(this.hp))} / ${this.hpMax}`;
    u['cit-hpf']!.style.width = Math.max(0, Math.min(100, (this.hp / this.hpMax) * 100)) + '%';
    u['cit-hpf']!.style.background = this.hp / this.hpMax > 0.5 ? 'linear-gradient(90deg,#4cd964,#9be15d)' : this.hp / this.hpMax > 0.25 ? 'linear-gradient(90deg,#ffb020,#ffd34d)' : 'linear-gradient(90deg,#ff3b30,#ff7a5c)';
    u['cit-speed']!.textContent = '×' + this.speed;
    u['cit-snd']!.textContent = !this.snd || this.snd.muted ? '🔇' : this.snd.prefs.mOn && this.snd.prefs.sOn ? '🔊' : '🔉';
    u['cit-pause']!.textContent = this.paused ? '▶' : '⏸';
    const ch = Math.min(3, Math.max(1, this.nOpen)), last = this.nOpen < this.lanes.length;
    u['cit-best']!.textContent = (last ? `глава ${ch} · босс на ${ch * LANE_WAVES}-й` : 'все порталы') + (this.best ? ` · рекорд ${this.best}` : '');
  }
  private layout(): void { /* размеры берём из CSS; место под вырез экрана — переменная --cit-sat */ }

  // ═════════════════════════════ кадр ═════════════════════════════
  private tick(rdt: number): void {
    if (this.closing) return;
    for (let k = 0; k < 2 && this.mq.length; k++) { try { this.mq.shift()!(); } catch (e) { console.warn('[citadel] model', e); } }
    for (let k = 0; k < 6 && this.reveal.length; k++) { const e = this.reveal.shift()!; if (!this.closing) e.enabled = true; }
    this.t += rdt;
    // камера: клавиши и плавность
    const kp = this.keys, pd = 900 * rdt;
    if (kp.has('KeyW') || kp.has('ArrowUp')) this.pan(0, pd * 0.6);
    if (kp.has('KeyS') || kp.has('ArrowDown')) this.pan(0, -pd * 0.6);
    if (kp.has('KeyA') || kp.has('ArrowLeft')) this.pan(pd * 0.6, 0);
    if (kp.has('KeyD') || kp.has('ArrowRight')) this.pan(-pd * 0.6, 0);
    if (kp.has('KeyQ')) this.yaw += rdt * 1.4;
    if (kp.has('KeyE')) this.yaw -= rdt * 1.4;
    this.placeCam();
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - rdt); const s = this.shake * 0.8; this.cam.translate(rnd(-s, s), rnd(-s, s), rnd(-s, s)); }
    for (const f of this.falls) { f.m.emissiveMapOffset.set(0, -this.t * f.sp); f.m.update(); }
    if (this.moatMat) { this.moatMat.emissiveMapOffset.set(this.t * 0.012, Math.sin(this.t * 0.6) * 0.04); this.moatMat.update(); }
    this.loaderTick(rdt);
    if (this.snd && !this.ld.shown) {   // музыка по обстановке
      this.sndT -= rdt;
      if (this.sndT <= 0) {
        this.sndT = 1;
        const alive = this.enemies.filter((e) => !e.dead);
        this.snd.setMood(alive.some((e) => e.def.boss) ? 'boss' : alive.length || this.spawning.length ? 'battle' : 'calm');
        this.snd.pump();
      }
    }
    this.laneTick(rdt);
    if (this.bridges.length) {   // подъёмные мосты: в бою подняты, между волнами опущены
      const want = this.spawning.length || this.enemies.some((e) => !e.dead) ? -68 : 0;
      for (let li = 0; li < this.bridges.length; li++) {
        const b = this.bridges[li]; if (!b) continue;
        const cur = this.bridgeAng[li] ?? 0, nx = cur + Math.max(-45 * rdt, Math.min(45 * rdt, want - cur));
        if (nx !== cur) { this.bridgeAng[li] = nx; (b.children[0] as pc.Entity).setLocalEulerAngles(nx, 0, 0); if (Math.abs(nx - want) < 0.5 && Math.abs(cur - want) >= 0.5) this.snd?.play('latch', 0.4, 0); }
      }
    }
    this.animalTick(rdt);
    try { this.sfx?.update(rdt); } catch { /* */ }
    for (const g of this.glows) { if (!g.e.parent) continue; g.t += rdt; if (g.t > 0.35) { g.t = 0; this.emit(g.x + rnd(-0.5, 0.5), g.y, g.z + rnd(-0.5, 0.5), rnd(-0.4, 0.4), rnd(0.6, 1.6), rnd(-0.4, 0.4), 1.1, 0.35, 0.05, g.col, 0.9, 'add', -0.3); } g.e.setLocalEulerAngles(0, this.t * 70, 0); }
    for (const f of this.floaters) { f.e.setLocalPosition(f.p.x, f.p.y + Math.sin(this.t * f.sp + f.ph) * 1.6, f.p.z); f.e.setLocalEulerAngles(f.r.x + Math.sin(this.t * f.sp * 0.7 + f.ph) * 6, f.r.y + this.t * f.sp * 8, f.r.z); }
    // Алексей 21.10 («на стене всё плавает вверх-вниз, слоты то пропадают, то появляются»): остров больше не качается целиком —
    // неподвижное собрано в пачки, а пачка запоминает положение на момент сборки и за качанием не идёт. Качаются только летающие камни.
    for (const d of this.drips) {   // капли падают с ускорением; ниже облаков — снова к краю
      d.vy -= 32 * rdt; d.y += d.vy * rdt;
      if (d.y < -230) this.respawnDrip(d);
    }
    for (const t of this.torches) { const k = 0.85 + 0.2 * Math.sin(this.t * 11 + t.ph) + 0.1 * Math.sin(this.t * 23 + t.ph * 2); t.e.setLocalScale(0.7 * k, 1.3 * (0.9 + 0.25 * k), 0.7 * k); }
    this.fxTickAll(rdt);
    if (this.flags.some((f) => !f.parent)) this.flags = this.flags.filter((f) => f.parent);   // флаги снесённых башен
    if (this.glows.some((g) => !g.e.parent)) this.glows = this.glows.filter((g) => g.e.parent);
    for (let i = 0; i < this.flags.length; i++) this.flags[i]!.setLocalEulerAngles(0, Math.sin(this.t * 1.7 + i) * 18 + i * 45, 0);
    const dt = this.paused || this.over ? 0 : rdt * this.speed;
    if (dt > 0) {
      // волны
      if (this.spawning.length) {
        this.waveClock += dt;
        while (this.spawning.length && this.spawning[0]!.at <= this.waveClock) { const s = this.spawning.shift()!; this.spawn(s.kind, s.path); }
      } else if (!this.enemies.some((e) => !e.dead)) {
        if (this.waveT <= 0 && this.wave > 0) {   // волна отбита
          const chapter = this.wave % LANE_WAVES === 0 && this.nOpen < this.lanes.length;
          const bonus = 40 + this.wave * 8 + (chapter ? 150 : 0);
          this.gold += bonus;
          if (this.wave > this.best) { this.best = this.wave; lsSet('cit:best', String(this.best)); }
          if (this.palLvl) { const mx = PAL_HP[this.palLvl]!, was = this.palHp; this.palHp = Math.min(mx, this.palHp + mx * 0.35); if (was <= 0 && this.palHp > 0) this.palisadeBroken(false); }
          if (chapter) { this.openLane(this.nOpen); this.waveT = WAVE_PAUSE + 6; this.label(`+${bonus} за главу`, new pc.Vec3(0, 28, 0)); }
          else { this.banner(`Волна ${this.wave} отбита`, `Награда: ${bonus} монет. Следующая через ${WAVE_PAUSE} с.`, 3); this.waveT = WAVE_PAUSE; }
          this.snd?.coin();
          this.hud();
        } else if (this.wave === 0 && this.waveT <= 0) this.waveT = WAVE_PAUSE;
        this.waveT -= dt;
        if (this.waveT <= 0.001) this.callWave();
      }
      for (const tw of this.towers) this.towerTick(tw, dt);
      for (const w of this.wallTs) this.wallTick(w, dt);
      this.oilTick(dt);
      if (this.archLvl > 0) {   // стрелки донжона
        this.keepCd -= dt;
        if (this.keepCd <= 0) {
          let tgt: Enemy | null = null, bd = (WALL_R + 16 + this.archLvl * 3) * this.fR();
          for (const e of this.enemies) { if (e.dead) continue; const p = e.root.getLocalPosition(), d = Math.hypot(p.x, p.z); if (d < bd) { bd = d; tgt = e; } }
          if (tgt) { this.keepCd = Math.max(0.35, 1.3 - this.archLvl * 0.18) * this.fT(); const f = this.keepTop.clone(); f.y = Math.max(8, f.y - 2); f.y += 1.3; this.fire('archer', 1, f, tgt, Math.round((9 + this.archLvl * 7) * this.fD()), null); }
        }
      }
      this.enemies = this.enemies.filter((e) => this.enemyTick(e, dt));
      this.shots = this.shots.filter((s) => this.shotTick(s, dt));
    } else {
      for (const e of this.enemies) e.bar.setRotation(this.cam.getRotation());
    }
    this.fxs = this.fxs.filter((f) => this.fxTick(f, rdt));
    // подписи над головами
    const cam = this.cam.camera!, out = new pc.Vec3();
    this.labels = this.labels.filter((l) => {
      l.t += rdt;
      if (l.t > 1.3) { l.el.remove(); return false; }
      cam.worldToScreen(this.W(new pc.Vec3(l.p.x, l.p.y + l.t * 2.5, l.p.z)), out);
      l.el.style.transform = `translate(${out.x}px,${out.y}px) translate(-50%,-50%)`;
      l.el.style.opacity = String(Math.min(1, (1.3 - l.t) * 2));
      return true;
    });
    if (this.uiDirty || this.gold !== this.goldSeen) {   // золото изменилось — карточки меню могли стать доступными
      this.uiDirty = false; this.goldSeen = this.gold;
      this.hud();
      if (this.sel || this.selCastle || this.selWall) this.sheet();
    }
    // счётчик до волны
    const nb = this.ui['cit-next']!;
    if (this.over) nb.style.display = 'none';
    else {
      nb.style.display = '';
      const busy = this.spawning.length > 0 || this.enemies.some((e) => !e.dead);
      nb.classList.toggle('busy', busy);
      const html = busy ? `⚔️ <b>Волна ${this.wave}</b><small>врагов: ${this.enemies.filter((e) => !e.dead).length + this.spawning.length}</small>` : `⚔️ <b>${this.wave ? 'Следующая волна' : 'Начать оборону'}</b><small>${this.wave ? 'через ' + Math.max(0, Math.ceil(this.waveT)) + ' с · раньше = бонус' : 'или сама через ' + Math.max(0, Math.ceil(this.waveT)) + ' с'}</small>`;
      if (html !== this.nextHtml) { this.nextHtml = html; nb.innerHTML = html; }   // аудит 21.10: не перерисовывать каждый кадр
    }
  }

  // ═════════════════════════════ выход ═════════════════════════════
  private close(): void {
    if (this.closing) return;
    this.closing = true;
    this.ui['cit-fade']!.style.opacity = '1';
    this.snd?.stop();
    setTimeout(() => { this.kill(); if (open === this) { open = null; this.o.onExit(); } }, 650);
  }
  /** Убрать всё своё и вернуть миру камеры, интерфейс, туман и свет. */
  kill(): void {
    this.closing = true;
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKey, true);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    this.app.off('update', this.onUpdate);
    this.app.off('prerender', this.onPre);
    try { this.app.graphicsDevice.maxPixelRatio = this.dpr0; } catch { /* */ }
    try { if (this.batch >= 0) this.app.batcher.removeGroup(this.batch); if (this.fortGroup >= 0) this.app.batcher.removeGroup(this.fortGroup); if (this.decoGroup >= 0) this.app.batcher.removeGroup(this.decoGroup); } catch (e) { console.warn('[citadel] batch', e); }
    try { this.root?.destroy(); } catch (e) { console.warn('[citadel] root', e); }
    try { if (this.camOwn) this.cam?.destroy(); this.sunE?.destroy(); } catch { /* */ }
    const c0 = this.cam0, wc = this.camOwn ? null : this.cam?.camera;
    if (c0 && wc) try { wc.fov = c0.fov; wc.nearClip = c0.near; wc.farClip = c0.far; wc.layers = c0.layers; this.cam.setPosition(c0.pos); this.cam.setRotation(c0.rot); } catch { /* */ }
    try { if (this.layer && this.ownLayer) this.app.scene.layers.remove(this.layer); } catch { /* */ }
    for (const m of this.mats.values()) try { m.destroy(); } catch { /* */ }
    for (const t of this.texs) try { t.destroy(); } catch { /* */ }
    for (const a of this.texAssets) try { a.unload(); this.app.assets.remove(a); } catch { /* */ }   // аудит 21.10: «Заново» не копит текстуры
    for (const m of this.meshes) try { m.destroy(); } catch { /* */ }
    for (const c of this.camsOff) try { c.enabled = true; } catch { /* */ }
    for (const h of this.hudVis) h.el.style.visibility = h.v;
    this.restoreWorldSun();
    const s0 = this.scene0, sc = this.app.scene;
    if (s0) { sc.ambientLight = s0.amb; sc.fog.type = s0.fogType; sc.fog.color = s0.fogColor; sc.fog.start = s0.fogStart; sc.fog.end = s0.fogEnd; sc.fog.density = s0.fogDensity; }
    this.snd?.stop(); this.snd = null;
    try { this.sfx?.destroy(); } catch { /* */ } this.sfx = null;
    this.ov.remove();
  }
  /** Для робота: состояние боя. */
  info(): Record<string, unknown> {
    return { ld: `${this.ld.impOk}/${this.ld.imp} декор ${this.ld.lateOk}/${this.ld.late}`, lanes: this.nOpen, lanesDone: this.lanes.filter((l) => l.done).length, slotsUp: this.slots.filter((s) => s.up >= 1).length, walls: this.wallTs.filter((w) => w.kind).map((w) => `${w.i}:${w.kind}${w.lvl}`), moat: this.moatLvl, pal: `${this.palLvl}:${Math.round(this.palHp)}`, oil: this.oilLvl, forge: this.forge, wallTop: +this.wallTop.toFixed(1), gateTop: +this.gateTop.toFixed(1), shots: this.shots.length, fired: this.fired, partsOn: this.parts.filter((q) => q.on).length, wave: this.wave, gold: this.gold, hp: this.hp, hpMax: this.hpMax, towers: this.towers.map((t) => `${t.kind}${t.lvl}`), enemies: this.enemies.filter((e) => !e.dead).length, slots: this.slots.length, over: this.over, kills: this.kills, waveT: +this.waveT.toFixed(1) };
  }
  /** Для робота: поставить башню на площадку i (или улучшить), дать золото, ускорить, посмотреть с точки. */
  debug(cmd: string, a = 0, b = 0, c = 0): unknown {
    if (cmd === 'build') { const s = this.slots[a]; if (s && !s.tower) { s.tower = this.makeTower(T_ORDER[b % 4]!, s); } return this.info(); }
    if (cmd === 'up') { const s = this.slots[a]; if (s?.tower && s.tower.lvl < MAX_LVL) { s.tower.lvl++; this.dressTower(s.tower); } return this.info(); }
    if (cmd === 'stat') {
      const by: Record<string, number> = {}, loaded: Record<string, number> = {};
      for (const c of this.root.children) { by[c.name] = (by[c.name] || 0) + 1; if (c.children.length) loaded[c.name] = (loaded[c.name] || 0) + 1; }
      const st = (this.app as unknown as { stats?: { drawCalls?: { total?: number }; frame?: { triangles?: number; ms?: number } } }).stats;
      const L = this.layer as unknown as { meshInstances?: pc.MeshInstance[] };
      const mis = L.meshInstances ?? [], tri: Record<string, number> = {}, cnt: Record<string, number> = {};
      for (const mi of mis) { let n: pc.GraphNode | null = mi.node; while (n && n.parent && n.parent !== this.root) n = n.parent; const k = n?.name || '?'; cnt[k] = (cnt[k] || 0) + 1; tri[k] = (tri[k] || 0) + Math.round((mi.mesh?.primitive?.[0]?.count ?? 0) / 3); }
      const B = this.app.batcher as unknown as { _batchList?: unknown[]; _batchGroups?: Record<string, unknown> };
      return { batches: B._batchList?.length, groups: Object.keys(B._batchGroups ?? {}).length, by, loaded, mis: mis.length, cnt, tri, draws: st?.drawCalls?.total, tris: st?.frame?.triangles };
    }
    if (cmd === 'lane') { this.openLane(a); return this.nOpen; }
    if (cmd === 'nearpal') { for (const e of this.enemies) { const pd = this.palDs[this.paths.indexOf(e.path)]; if (pd !== undefined) e.d = Math.max(0, pd - 3 - Math.random() * 4); } return this.palDs.map((x) => Math.round(x)).join(','); }
    if (cmd === 'boss') { this.spawn('boss', a); return this.enemies.length; }
    if (cmd === 'atpal') return this.enemies.filter((e) => e.atPal).length + ' у частокола, частокол ' + Math.round(this.palHp) + ', мосты ' + this.bridgeAng.map((x) => Math.round(x)).join(',');
    if (cmd === 'buildreal') { const sl = this.slots[a]; if (!sl) return null; this.gold += 500; this.sel = sl; this.act('build', T_ORDER[b % 4]!); return !!sl.tower; }
    if (cmd === 'upreal') { const sl = this.slots[a]; if (!sl?.tower) return null; this.gold += 800; this.sel = sl; this.act('up', ''); this.deselect(); return sl.tower.bld ? 'строится' : sl.tower.lvl; }
    if (cmd === 'snd') { const b = (this.snd as unknown as { buf: Map<string, unknown> } | null)?.buf; if (!b) return 'нет звука'; let ok = 0; for (const v of b.values()) if (v !== 'loading') ok++; return `${ok}/${b.size}`; }
    if (cmd === 'deer') return this.animals.filter((x) => x.kind === 'deer').map((x) => (x.rig ? 'скелет' : x.e.children.length ? 'без скелета' : 'нет')).join(' ');
    if (cmd === 'animals') return this.animals.map((x) => `${x.kind}:${x.e.children.length}`).join(' ');
    if (cmd === 'hide') { const nm = String((window as unknown as { __citHide?: string }).__citHide || ''); let n = 0; for (const e of this.root.children as pc.Entity[]) if (e.name === nm) { e.enabled = !!a; n++; } return n; }
    if (cmd === 'draws') { const st = (this.app as unknown as { stats?: { drawCalls?: { total?: number } } }).stats; return st?.drawCalls?.total; }
    if (cmd === 'wbuy') { const w = this.wallTs[a]; if (!w) return null; this.gold += 2000; this.selWall = w; if (!w.kind) this.act('wbuild', b ? 'cannon' : 'archer'); for (let i = 0; i < c; i++) this.act('wup', ''); this.deselect(); return this.info(); }
    if (cmd === 'fort') { this.gold += 3000; const k = (['moat', 'pal', 'oil'] as const)[a]; if (k) { for (let i = 0; i < Math.max(1, b); i++) this.act('fort', k); } else this.act('forge', 'dmg'); return this.info(); }
    if (cmd === 'castle') { this.selectCastle(); this.tab = (['castle', 'fort', 'forge'] as const)[a] ?? 'castle'; this.sheet(); return true; }
    if (cmd === 'wallxy') { const w = this.wallTs[a]; if (!w) return null; const o = new pc.Vec3(); this.cam.camera!.worldToScreen(this.W(new pc.Vec3(w.bx, this.wallTop * 0.6, w.bz)), o); return [Math.round(o.x), Math.round(o.y)]; }
    if (cmd === 'hp') { this.hp = a; this.hud(); if (a <= 0) this.lose(); return this.hp; }
    if (cmd === 'gold') { this.gold += a; this.hud(); return this.gold; }
    if (cmd === 'speed') { this.speed = a; return a; }
    if (cmd === 'wave') { this.callWave(); return this.wave; }
    if (cmd === 'camenemy') { const e = this.enemies.filter((x) => !x.dead)[a]; if (!e) return null; const q = e.root.getLocalPosition(); this.tx = q.x; this.tz = q.z; this.dist = b || 22; return [e.kind, +q.x.toFixed(1), +q.z.toFixed(1), e.body.children.length]; }
    if (cmd === 'show') {
      for (const e of this.root.children.slice()) if (e.name === 'cit-show') e.destroy();
      const names = String((window as unknown as { __citShow?: string }).__citShow || '').split(',');
      names.forEach((nm, i) => { const hl = new pc.Entity('cit-show', this.app); hl.setLocalPosition(-70 + i * 7, 0, 75); hl.setLocalEulerAngles(0, 0, 0); this.root.addChild(hl); this.model(nm, hl, { h: 4.5, anim: true }); });
      this.tx = -70 + (names.length - 1) * 3.5; this.tz = 75; this.dist = 30; this.yaw = 0; this.pitch = 0.18;
      return names.length;
    }
    if (cmd === 'catch') { this.catchKind = a; return true; }
    if (cmd === 'caught') return this.catchKind === -2 && this.speed < 0.05;
    if (cmd === 'camshot') { const sh = this.shots.filter((x) => a < 0 || T_ORDER[a] === x.kind)[0]; if (!sh) return null; this.tx = (sh.from.x + sh.to.x) / 2; this.tz = (sh.from.z + sh.to.z) / 2; this.dist = b || 22; return [sh.kind, this.shots.length, this.parts.filter((q) => q.on).length]; }
    if (cmd === 'campath') { const q = this.paths[a]?.pts[b]; if (q) { this.tx = q.x; this.tz = q.z; this.dist = c || 40; } return !!q; }
    if (cmd === 'cam') { this.tx = a; this.tz = b; this.dist = c || this.dist; return true; }
    if (cmd === 'view') { this.yaw = a; this.pitch = b; this.dist = c || this.dist; return true; }
    if (cmd === 'tap') { this.tap(a, b); return this.sel ? 'slot' : this.selCastle ? 'castle' : 'none'; }
    if (cmd === 'slotxy') { const s = this.slots[a]; if (!s) return null; const o = new pc.Vec3(); this.cam.camera!.worldToScreen(this.W(new pc.Vec3(s.x, 0.6, s.z)), o); return [Math.round(o.x), Math.round(o.y)]; }
    return null;
  }
}
/** Для робота (window.__cit): текущая Цитадель. */
export function citadelDebug(): { info(): Record<string, unknown>; cmd(c: string, a?: number, b?: number, d?: number): unknown; close(): void } | null {
  const u = open;
  return u ? { info: () => u.info(), cmd: (c, a, b, d) => u.debug(c, a, b, d), close: () => (u as unknown as { close(): void }).close() } : null;
}

/** Пачка плоскостей одним вызовом отрисовки: каждый кадр заполняется заново (частицы, облака, дымка, туман, капли).
 *  Вершины — в осях острова; рисуются первые n плоскостей (число индексов), остальные не трогаются. */
class Quads {
  private mesh: pc.Mesh;
  private pos: Float32Array; private col: Float32Array; private uv: Float32Array; private nrm: Float32Array;
  private n = 0; private max: number;
  constructor(app: pc.AppBase, parent: pc.Entity, layer: number, mat: pc.Material, max: number, meshes: pc.Mesh[]) {
    this.max = Math.max(1, max);
    this.pos = new Float32Array(this.max * 12); this.col = new Float32Array(this.max * 16); this.uv = new Float32Array(this.max * 8);
    const idx: number[] = [];
    for (let i = 0; i < this.max; i++) { this.uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8); const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const m = this.mesh = new pc.Mesh(app.graphicsDevice);
    this.nrm = new Float32Array(this.max * 12); for (let i = 1; i < this.nrm.length; i += 3) this.nrm[i] = 1;
    m.setPositions(this.pos); m.setNormals(this.nrm); m.setColors(this.col); m.setUvs(0, this.uv); m.setIndices(idx); m.update(pc.PRIMITIVE_TRIANGLES, false);
    const sm = mat as pc.StandardMaterial; if (sm.useSkybox) { sm.useSkybox = false; sm.update(); }   // отражение неба требует нормалей — не нужно
    m.aabb = new pc.BoundingBox(new pc.Vec3(0, -100, 0), new pc.Vec3(320, 220, 320));
    m.primitive[0]!.count = 0;
    meshes.push(m);
    const mi = new pc.MeshInstance(m, mat); mi.cull = false;
    const e = new pc.Entity('cit-quads', app);
    e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false, layers: [layer] });
    parent.addChild(e);
  }
  begin(): void { this.n = 0; }
  /** Плоскость: центр, полуоси a и b, цвет и прозрачность. */
  push(x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, g: number, b: number, a: number): void {
    if (this.n >= this.max) return;
    const p = this.pos, o = this.n * 12, c = this.col, q = this.n * 16;
    p[o] = x - ax - bx; p[o + 1] = y - ay - by; p[o + 2] = z - az - bz;
    p[o + 3] = x + ax - bx; p[o + 4] = y + ay - by; p[o + 5] = z + az - bz;
    p[o + 6] = x + ax + bx; p[o + 7] = y + ay + by; p[o + 8] = z + az + bz;
    p[o + 9] = x - ax + bx; p[o + 10] = y - ay + by; p[o + 11] = z - az + bz;
    for (let i = 0; i < 4; i++) { c[q + i * 4] = r; c[q + i * 4 + 1] = g; c[q + i * 4 + 2] = b; c[q + i * 4 + 3] = a; }
    this.n++;
  }
  end(): void {
    const m = this.mesh;
    m.setPositions(this.pos); m.setNormals(this.nrm); m.setColors(this.col); m.setUvs(0, this.uv);
    m.update(pc.PRIMITIVE_TRIANGLES, false);
    m.primitive[0]!.count = this.n * 6;
  }
}

function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b > 1 && b < 5 ? few : b === 1 ? one : many;
}

// ═════════════════════════════ звук: всё синтезом, без файлов ═════════════════════════════
const SFX = 'assets/cit-sfx/', OSFX = 'assets/sfx/';
const R = (pre: string, n: number, from = 0, pad = false): string[] => Array.from({ length: n }, (_, i) => `${pre}${pad ? String(i + from).padStart(2, '0') : i + from}.mp3`);
// Алексей 21.10: «звуки не стандартные компьютерные». Записи — OpenGameArt (CC0), см. assets/cit-sfx/CREDITS.txt; стрелы, тетива,
// гибель и рёв — общие звуки боя основной игры (assets/sfx). У каждого события несколько вариантов + разброс высоты.
const BANK: Record<string, string[]> = {
  bow: R(OSFX + 'bow_', 2), arrowHit: R(OSFX + 'arrow_hit_', 3), arrowFly: R(OSFX + 'arrow_fly_', 3),
  ballista: R(SFX + 'ballista_', 2), cannon: R(SFX + 'cannon_', 4), boom: R(SFX + 'boom_', 4),
  fire: R(SFX + 'fire_', 3), whoosh: R(OSFX + 'whoosh_', 2), ice: R(SFX + 'ice_', 3),
  kill: [...R(OSFX + 'kill_', 2), ...R(OSFX + 'beast_hurt_', 4)], bones: R(OSFX + 'bones_', 4), roar: R(OSFX + 'roar_', 4), giant: R(OSFX + 'giant_', 3),
  thud: R(OSFX + 'thud_', 4), hammer: R(SFX + 'hammer_', 7, 1), tools: R(SFX + 'tools_', 5, 1, true),
  coins: R(SFX + 'coins_', 2), click: [SFX + 'click.mp3'], page: [SFX + 'page.mp3'], latch: [SFX + 'latch.mp3'],
  woodBreak: R(SFX + 'wood_break_', 2), woodFall: [SFX + 'wood_fall.mp3'], hiss: [SFX + 'hiss.mp3'], horn: [SFX + 'horn.mp3'],
};
const LOOPS = { calm: SFX + 'music_calm.mp3', battle: SFX + 'music_battle.mp3', amb: SFX + 'amb_wind.mp3', drums: SFX + 'drums.mp3' };
interface AudioPrefs { mOn: boolean; sOn: boolean; mV: number; sV: number }
class Snd {
  private ctx: AudioContext;
  private g: GainNode;
  private sfxG: GainNode;
  private musG: GainNode;
  prefs: AudioPrefs = { mOn: true, sOn: true, mV: 0.8, sV: 0.8 };
  private buf = new Map<string, AudioBuffer | 'loading'>();
  private last = new Map<string, number>();
  private voices = 0;
  private loops: Record<string, { src: AudioBufferSourceNode | null; g: GainNode; want: number }> = {};
  private mood: 'calm' | 'battle' | 'boss' = 'calm';
  get muted(): boolean { return !this.prefs.mOn && !this.prefs.sOn; }
  static make(own?: (c: AudioContext) => void): Snd | null {
    try { const A = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext); const c = new A(); own?.(c); return new Snd(c); } catch { return null; }
  }
  constructor(ctx: AudioContext) {
    this.ctx = ctx; this.g = ctx.createGain(); this.g.connect(ctx.destination);
    this.sfxG = ctx.createGain(); this.sfxG.connect(this.g);
    this.musG = ctx.createGain(); this.musG.connect(this.g);
    try { const p = JSON.parse(localStorage.getItem('cit:audio') || 'null') as AudioPrefs | null; if (p) this.prefs = { ...this.prefs, ...p }; else if (localStorage.getItem('cit:mute') === '1') this.prefs = { ...this.prefs, mOn: false, sOn: false }; } catch { /* */ }
    this.applyPrefs(true);
    for (const k of Object.keys(BANK)) for (const u of BANK[k]!) this.load(u);   // короткие звуки — сразу (≈1 МБ)
  }
  private load(url: string): void {
    if (this.buf.has(url)) return;
    this.buf.set(url, 'loading');
    void fetch(url).then((r) => r.arrayBuffer()).then((a) => this.ctx.decodeAudioData(a)).then((b) => { this.buf.set(url, b); }).catch(() => this.buf.delete(url));
  }
  wake(): void { if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined); }
  /** Алексей 21.10: музыку и эффекты — отдельно, со своей громкостью; запоминается. */
  setPrefs(p: Partial<AudioPrefs>): void { this.prefs = { ...this.prefs, ...p }; this.applyPrefs(false); try { localStorage.setItem('cit:audio', JSON.stringify(this.prefs)); } catch { /* */ } }
  private applyPrefs(now: boolean): void {
    const m = this.prefs.mOn ? this.prefs.mV * this.prefs.mV : 0, f = this.prefs.sOn ? 0.85 * this.prefs.sV * this.prefs.sV : 0;   // квадрат — слух громкость чувствует так
    if (now) { this.musG.gain.value = m; this.sfxG.gain.value = f; return; }
    this.musG.gain.setTargetAtTime(m, this.ctx.currentTime, 0.08); this.sfxG.gain.setTargetAtTime(f, this.ctx.currentTime, 0.05);
  }
  /** Случайный вариант звука name: громкость, разброс высоты, не чаще gap мс; не больше 20 голосов разом. */
  play(name: string, vol = 1, gap = 45, pitch = 0.08, delay = 0): void {
    const now = performance.now(), l = this.last.get(name) ?? 0;
    if (now - l < gap || this.voices > 20 || !this.prefs.sOn || this.ctx.state !== 'running') return;
    const list = BANK[name]; if (!list) return;
    const b = this.buf.get(list[Math.floor(Math.random() * list.length)]!);
    if (!b || b === 'loading') return;
    this.last.set(name, now);
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = b; src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitch; g.gain.value = vol;
    src.connect(g); g.connect(this.sfxG);
    this.voices++; src.onended = () => { this.voices--; };
    src.start(this.ctx.currentTime + delay);
  }
  shot(k: TKind): void {
    if (k === 'archer') this.play('bow', 0.35, 70);
    else if (k === 'ballista') { this.play('ballista', 0.7, 90); this.play('arrowFly', 0.3, 120); }
    else if (k === 'frost') this.play('ice', 0.25, 160, 0.15);
    else if (k === 'cannon') this.play('cannon', 0.75, 110, 0.06);
    else this.play('whoosh', 0.5, 110);
  }
  hit(k: TKind): void {
    if (k === 'archer') this.play('arrowHit', 0.3, 70);
    else if (k === 'ballista') this.play('arrowHit', 0.55, 90, 0.04);
    else if (k === 'frost') this.play('ice', 0.4, 140);
    else if (k === 'cannon') this.play('boom', 0.8, 120);
    else this.play('fire', 0.7, 120);
  }
  boom(): void { this.play('boom', 0.7, 120); }
  kill(boss: boolean, bony: boolean): void { if (boss) { this.play('roar', 0.9, 0); this.play('giant', 0.8, 0, 0.05, 0.25); } else this.play(bony ? 'bones' : 'kill', 0.4, 90, 0.12); }
  coin(): void { this.play('coins', 0.3, 160, 0.1); }
  click(): void { this.play('click', 0.45, 60); }
  build(): void { this.play('hammer', 0.6, 0); this.play('tools', 0.45, 0, 0.1, 0.18); }
  hammer(): void { if (Math.random() < 0.7) this.play('hammer', 0.38, 110, 0.12); else this.play('tools', 0.32, 160, 0.12); }
  done(): void { this.play('latch', 0.5, 0); this.play('coins', 0.45, 0, 0.05, 0.12); }
  thud(): void { this.play('thud', 0.9, 80); }
  woodBreak(): void { this.play('woodBreak', 0.8, 0); this.play('woodFall', 0.6, 0, 0.08, 0.2); }
  hiss(): void { this.play('hiss', 0.35, 400); }
  horn(low = false): void { this.play('horn', low ? 0.55 : 0.6, 0, low ? 0 : 0.03); }
  /** Музыка и атмосфера: тишина (ветер, птицы) → бой (боевая тема) → босс (тема + барабаны). Плавные переходы. */
  setMood(m: 'calm' | 'battle' | 'boss'): void {
    if (m === this.mood && Object.keys(this.loops).length) return;
    this.mood = m;
    this.loop('calm', m === 'calm' ? 0.55 : 0);   // между волнами — спокойная лютня и флейта
    this.loop('amb', m === 'calm' ? 1.3 : 0.35);   // ветер и птицы — всегда фоном
    this.loop('battle', m === 'calm' ? 0 : 0.5);
    this.loop('drums', m === 'boss' ? 0.5 : 0);
  }
  private loop(key: keyof typeof LOOPS, want: number): void {
    let L = this.loops[key];
    if (!L) { const g = this.ctx.createGain(); g.gain.value = 0; g.connect(this.musG); L = this.loops[key] = { src: null, g, want: 0 }; this.load(LOOPS[key]); }
    L.want = want;
    const b = this.buf.get(LOOPS[key]);
    if (want > 0 && !L.src && b && b !== 'loading') { const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true; src.connect(L.g); src.start(); L.src = src; }
    L.g.gain.setTargetAtTime(want, this.ctx.currentTime, want > L.g.gain.value ? 1.2 : 2.2);
  }
  /** Раз в секунду: дотянуть петли, которые догрузились позже. */
  pump(): void { for (const k of Object.keys(this.loops) as (keyof typeof LOOPS)[]) { const L = this.loops[k]!; if (L.want > 0 && !L.src) this.loop(k, L.want); } }
  stop(): void { if (this.ctx.state === 'closed') return; try { void this.ctx.close().catch(() => undefined); } catch { /* */ } }
}

// ═════════════════════════════ интерфейс ═════════════════════════════
const UI_HTML = `
<div id="cit-in"></div>
<div id="cit-lbls"></div>
<div id="cit-top">
  <div class="cit-hp"><span>🏰</span><div class="cit-hpbar"><i id="cit-hpf"></i><b id="cit-hpt">100 / 100</b></div></div>
  <div class="cit-chip">💰 <b id="cit-gold">0</b></div>
  <div class="cit-chip">🌊 Волна <b id="cit-wave">—</b> <small id="cit-best"></small></div>
</div>
<div id="cit-tr">
  <button id="cit-snd" type="button" aria-label="Звук">🔊</button>
  <button id="cit-speed" type="button">×1</button>
  <button id="cit-pause" type="button">⏸</button>
  <button id="cit-exit" type="button" aria-label="Выйти">✕</button>
</div>
<div id="cit-cam">
  <button id="cit-rot-l" type="button" aria-label="Повернуть">⟲</button>
  <button id="cit-home" type="button" aria-label="К замку">🏰</button>
  <button id="cit-rot-r" type="button" aria-label="Повернуть">⟳</button>
</div>
<button id="cit-next" type="button"></button>
<div id="cit-sheet"></div>
<div id="cit-sndp"></div>
<div id="cit-banner"><b id="cit-bt"></b><span id="cit-bs"></span></div>
<div id="cit-end"><div><b id="cit-end-t"></b><p id="cit-end-s"></p><div class="cit-end-b"><button id="cit-again" type="button">Заново</button><button id="cit-leave" type="button">Выйти</button></div></div></div>
<div id="cit-fade"></div>
<div id="cit-load"><div id="cit-ld-isle"></div><div class="cit-ld-box"><b>Цитадель</b><span id="cit-ld-t">Поднимаем остров над облаками…</span><div class="cit-ld-bar"><i id="cit-ld-f"></i></div><em id="cit-ld-p">0%</em></div></div>`;
const UI_CSS = `
#cit-ov{position:fixed;inset:0;z-index:2147482990;font:14px/1.25 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;user-select:none;-webkit-user-select:none;--s:var(--cit-sat,0px)}
#cit-ov button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
#cit-in{position:absolute;inset:0;touch-action:none}
#cit-lbls{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.cit-bld{position:absolute;left:0;top:0;width:64px;height:9px;border-radius:5px;background:rgba(10,14,22,.75);border:1px solid rgba(255,216,77,.6);box-shadow:0 2px 6px rgba(0,0,0,.5)}
.cit-bld i{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:4px;background:linear-gradient(90deg,#ffb020,#ffe27a)}
.cit-bld b{position:absolute;left:-20px;top:-6px;font-size:14px;filter:drop-shadow(0 1px 1px #000)}
.cit-lbl{position:absolute;left:0;top:0;font-weight:800;font-size:15px;color:#ffd84d;text-shadow:0 1px 3px #000,0 0 8px rgba(0,0,0,.6);white-space:nowrap}
#cit-top{position:absolute;left:10px;top:calc(var(--s) + 8px);display:flex;gap:8px;align-items:center;flex-wrap:wrap;pointer-events:none;max-width:calc(100% - 170px)}
.cit-chip,.cit-hp{background:rgba(14,20,32,.72);border:1px solid rgba(255,216,77,.35);border-radius:12px;padding:6px 10px;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.25)}
.cit-chip b{color:#ffd84d;font-size:15px}.cit-chip small{opacity:.65;font-size:11px;margin-left:4px}
.cit-hp{display:flex;align-items:center;gap:8px}.cit-hp span{font-size:18px}
.cit-hpbar{position:relative;width:150px;height:18px;border-radius:9px;background:rgba(255,255,255,.12);overflow:hidden}
.cit-hpbar i{position:absolute;left:0;top:0;bottom:0;width:100%;border-radius:9px;transition:width .25s}
.cit-hpbar b{position:absolute;inset:0;display:grid;place-items:center;font-size:11.5px;text-shadow:0 1px 2px #000}
#cit-tr{position:absolute;right:10px;top:calc(var(--s) + 8px);display:flex;gap:6px}
#cit-sndp{position:absolute;right:10px;top:calc(var(--s) + 58px);z-index:3;display:none;flex-direction:column;gap:8px;padding:10px 12px;width:min(300px,calc(100% - 20px));background:rgba(12,18,30,.92);border:1px solid rgba(255,216,77,.4);border-radius:14px;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);box-shadow:0 12px 30px rgba(0,0,0,.45)}
#cit-sndp.on{display:flex}
.cit-sp-r{display:flex;align-items:center;gap:8px}
.cit-sp-r button{width:34px;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);font-size:16px;opacity:.6}
.cit-sp-r button.on{opacity:1;border-color:rgba(255,216,77,.6);background:rgba(255,216,77,.15)}
.cit-sp-r b{width:66px;font-size:13px}
.cit-sp-r input{flex:1;accent-color:#ffd84d;min-width:60px}
.cit-sp-r i{font-style:normal;width:38px;text-align:right;font-size:12px;color:#ffd84d}
#cit-tr button,#cit-cam button{width:42px;height:42px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:rgba(14,20,32,.72);font-size:17px;font-weight:800;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
#cit-exit{border-color:rgba(255,120,100,.55)!important}
#cit-cam{position:absolute;left:10px;bottom:calc(12px + env(safe-area-inset-bottom,0px));display:flex;gap:6px}
#cit-next{position:absolute;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));min-width:170px;padding:9px 16px;border-radius:16px;border:1px solid rgba(255,216,77,.8);background:linear-gradient(135deg,#ffd84d,#ff9f1a);color:#2a1700!important;display:flex;flex-direction:column;align-items:center;box-shadow:0 8px 24px rgba(255,160,30,.4);font-size:16px}
#cit-next b{font-size:15px}#cit-next small{font-size:11px;opacity:.8;font-weight:600}
#cit-next.busy{background:rgba(14,20,32,.78);color:#fff!important;border-color:rgba(255,120,100,.6);box-shadow:none}
#cit-sheet{position:absolute;left:50%;bottom:calc(10px + env(safe-area-inset-bottom,0px));transform:translate(-50%,calc(100% + 40px));visibility:hidden;width:min(720px,calc(100% - 20px));background:rgba(12,18,30,.9);border:1px solid rgba(255,216,77,.4);border-radius:18px;padding:10px 12px 12px;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 18px 50px rgba(0,0,0,.5);transition:transform .25s cubic-bezier(.2,.8,.2,1);z-index:2}
#cit-sheet.on{transform:translate(-50%,0);visibility:visible}
.cit-sh-h{display:flex;align-items:center;gap:10px;margin-bottom:8px}.cit-sh-h b{font-size:15px}.cit-sh-h span{opacity:.7;font-size:12px;flex:1}
.cit-sh-h i{font-style:normal;width:30px;height:30px;display:grid;place-items:center;border-radius:9px;background:rgba(255,255,255,.1);cursor:pointer}
.cit-tabs{display:flex;gap:6px;margin:-2px 0 8px}
.cit-tabs i{font-style:normal;flex:1;text-align:center;padding:6px 4px;border-radius:10px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);font-size:12.5px;font-weight:700;cursor:pointer}
.cit-tabs i.on{background:rgba(255,216,77,.2);border-color:rgba(255,216,77,.6);color:#ffd84d}
.cit-cards{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.cit-card{display:flex;flex-direction:column;align-items:center;text-align:center;gap:3px;padding:9px 6px;border-radius:13px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);cursor:pointer;transition:transform .12s,background .12s}
.cit-card:active{transform:scale(.96)}.cit-card:hover{background:rgba(255,216,77,.14)}
.cit-card em{font-style:normal;font-size:24px;line-height:1}.cit-card b{font-size:13px}.cit-card small{font-size:10.5px;opacity:.7;line-height:1.2;min-height:2.4em}
.cit-card u{text-decoration:none;font-weight:800;color:#ffd84d;font-size:13px}
.cit-card.cit-danger{background:rgba(255,80,60,.2);border-color:rgba(255,120,100,.75)}.cit-card.cit-danger u{color:#ff9f8a}
.cit-card.off{opacity:.42;cursor:default}.cit-card.off:hover{background:rgba(255,255,255,.07)}
.cit-soon u{color:#9fd3ff}
#cit-banner{position:absolute;left:50%;top:22%;transform:translate(-50%,-20px);opacity:0;pointer-events:none;text-align:center;transition:opacity .35s,transform .35s;max-width:min(560px,90vw)}
#cit-banner.on{opacity:1;transform:translate(-50%,0)}
#cit-banner b{display:block;font-size:clamp(26px,5vw,42px);font-weight:900;letter-spacing:.02em;color:#ffd84d;text-shadow:0 3px 0 #6b3a00,0 6px 24px rgba(0,0,0,.6)}
#cit-banner span{display:inline-block;margin-top:6px;background:rgba(12,18,30,.75);padding:6px 12px;border-radius:10px;font-size:14px}
#cit-end{position:absolute;inset:0;display:none;place-items:center;background:rgba(10,4,4,.6);z-index:3}
#cit-end.on{display:grid}
#cit-end>div{background:rgba(20,14,14,.94);border:1px solid rgba(255,120,100,.5);border-radius:20px;padding:22px 24px;text-align:center;max-width:min(420px,90vw)}
#cit-end b{font-size:28px;color:#ff7a5c}#cit-end p{opacity:.85}
.cit-end-b{display:flex;gap:10px;justify-content:center}
.cit-end-b button{padding:10px 20px;border-radius:12px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.1);font-weight:800}
.cit-end-b button:first-child{background:linear-gradient(135deg,#ffd84d,#ff9f1a);color:#2a1700!important;border:none}
#cit-fade{position:absolute;inset:0;background:#000;opacity:1;transition:opacity .6s;pointer-events:none;z-index:4}
#cit-load{position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:radial-gradient(ellipse at 50% 40%,#1c2a4a 0%,#0a0f1e 55%,#03050b 100%);transition:opacity .6s;overflow:hidden}
#cit-load.off{opacity:0;pointer-events:none}
#cit-load::before{content:"";position:absolute;inset:0;background-image:radial-gradient(1.2px 1.2px at 12% 18%,#fff8,transparent),radial-gradient(1px 1px at 72% 12%,#fff9,transparent),radial-gradient(1.4px 1.4px at 86% 64%,#fff7,transparent),radial-gradient(1px 1px at 30% 80%,#fff8,transparent),radial-gradient(1.2px 1.2px at 55% 30%,#fff6,transparent),radial-gradient(1px 1px at 8% 60%,#fff7,transparent),radial-gradient(1.3px 1.3px at 92% 28%,#fff8,transparent);animation:citTw 4s ease-in-out infinite alternate}
@keyframes citTw{from{opacity:.55}to{opacity:1}}
#cit-ld-isle{position:relative;width:min(86vw,560px);aspect-ratio:16/9;background:url(assets/ui/citadel-spin.webp) 0 0/800% 600% no-repeat;mix-blend-mode:lighten;-webkit-mask-image:radial-gradient(ellipse 50% 50% at 50% 50%,#000 62%,transparent 100%);mask-image:radial-gradient(ellipse 50% 50% at 50% 50%,#000 62%,transparent 100%)}
.cit-ld-box{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;width:min(80vw,360px)}
.cit-ld-box b{font-size:clamp(24px,5vw,34px);font-weight:900;letter-spacing:.06em;color:#ffd84d;text-shadow:0 3px 0 #6b3a00,0 6px 24px rgba(0,0,0,.6)}
.cit-ld-box span{font-size:13px;opacity:.85;text-align:center;min-height:1.3em}
.cit-ld-bar{position:relative;width:100%;height:10px;border-radius:6px;background:rgba(255,255,255,.1);border:1px solid rgba(255,216,77,.35);overflow:hidden}
.cit-ld-bar i{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:6px;background:linear-gradient(90deg,#ff9f1a,#ffd84d);box-shadow:0 0 12px rgba(255,200,80,.6);transition:width .25s}
.cit-ld-box em{font-style:normal;font-size:12px;font-weight:800;color:#ffd84d}
@media (max-width:640px),(max-height:430px){
  .cit-hpbar{width:110px}.cit-chip,.cit-hp{padding:5px 8px;font-size:12.5px}
  #cit-tr button,#cit-cam button{width:38px;height:38px}
  .cit-cards{gap:6px}.cit-card{padding:7px 4px}.cit-card em{font-size:20px}.cit-card small{display:none}
  #cit-next{min-width:140px;padding:7px 12px}
  #cit-sheet{padding:8px 10px 10px}
}
@media (max-height:430px){#cit-ov.cit-sheet-on #cit-cam,#cit-ov.cit-sheet-on #cit-next{display:none!important}}
`;

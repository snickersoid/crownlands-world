import * as pc from 'playcanvas';
import { viewArc } from './scout-view';   // Олег 22.10: мобы видны и у воробья-разведчика
import { Animator } from '../assets/animator';
import { HumanoidRig } from '../entities/humanoid-rig';
import { kagunHeight } from './kagun-heightmap';
import { kagunWalk, buildKagunStairs } from './kagun-stairs';
import { Q_LEVEL } from './quality';
import { DK_TORCH } from './dungeon-kit';
import { mobCrown } from '../mob-reward';
import { t } from '../i18n';
import { mobName } from '../mob-name';   // MOB-NAME
import { WolfHowl } from '../audio/wolf-howl';

// ══ Тёмные земли (Олег 03.10): серая земля у Южного полюса, руины древнего города Кагун и их хозяин Сурмаг ══
// Дёшево для телефона:
//  • серый цвет земли запекается в цвета вершин шара вместе с остальной картой местности (в кадре бесплатно);
//  • руины — одна модель (15 тыс. треугольников), грузится только при подходе; ходьба по ним и укрытия —
//    по запечённой карте высот (kagun-heightmap.ts), без физики;
//  • Сурмаг — одна модель с костями, грузится при подходе; вдали от руин не считается вовсе.

export const DARK_R = 520;            // радиус Тёмных земель по поверхности, ед.
export const KAGUN_SC = 50;           // полуширина руин (обычный замок ×3)
export const KAGUN_URL = 'assets/models/dark_kagun.glb';
const SURMAG_URL = 'assets/models/dark_surmag_v2.glb';   // Олег 04.10: перепривязан к скелету (руки/корпус живые), плечи шире, меч в правом кулаке
const SURMAG_SC = 6;                  // Олег 04.10: ещё вдвое выше — рост ×6 от обычного человека (модель 2.28 → ~13.7)
const SURMAG_H = 2.2765 * SURMAG_SC;
export const SURMAG_HP = 20000;       // общий запас на всех игроков (держит сервер)
const SURMAG_REGEN = 0;               // Олег 20.11: запас больше не пополняется (было 330 ХП/с)
const SURMAG_ATK = 400, SURMAG_DEF = 300, SURMAG_LVL = 100;   // Олег 12.10: максимальный уровень сложности (уровень 100, атака и защита ×2)
const SURMAG_REACH = 9;               // дотягивается когтями
const SURMAG_SWING = 1.4;             // с, один удар
const SURMAG_RESPAWN = 30 * 60;       // с до возвращения (если сервер не ответил)
const SIGHT = 130;                    // видит героя по прямой
const TRIGGER = 150;                  // подошёл к руинам ближе этого и на виду — выбегает
const LEASH = 300;                    // дальше от руин не уходит
const HEAR = 10, HEAR_CROUCH = 4;     // слышит вплотную и за стеной (крадущегося — только совсем рядом)
const WALK = 2.6, RUN = 9.2;          // герой бежит 8.5, с ускорением 13.6 — убежать можно
const ROAR_R = 400;                   // рёв слышен до этого расстояния (громкость падает с дальностью)
const ROAR_CD = 12;                   // с, не чаще — если потерял и заметил снова
const ACTIVE_R = 650;                 // дальше от руин Сурмаг не считается
const SHOW_R = [240, 280, 340, 700][Q_LEVEL] ?? 260;
// Олег 04.10: Сурмаг живёт внутри руин и выходит из них; прыгает; замирает и набирает тёмную силу.
// Точки — в координатах модели руин (полуширина 1): пол башни за стенами, неф у башни, выход из нефа.
const LAIR: readonly [number, number] = [-0.34, -0.12];
const NAVE: readonly [number, number] = [-0.10, -0.12];
const PORCH: readonly [number, number] = [0.78, -0.12];
const CHARGE_T = 2.8;                 // с, стоит с разведёнными руками
const CHARGE_CD = 18;                 // с, не чаще (в погоне — передышка героям)
const LEAP_PREP = 0.28;               // с, приседает перед прыжком
const LEAP_H = 5;                     // высота дуги прыжка
const LEAP_MAX = 14;                  // длина прыжка в погоне
const LAND_T = 0.35;                  // с, пружинит ногами после приземления
// Факелы руин (координаты модели): двое в башне, вдоль нефа у колонн, у выхода. Свет — жёлтый.
const TORCHES: readonly (readonly [number, number])[] = [
  [-0.45, -0.01], [0.05, -0.22], [0.82, 0.0], [-0.23, -0.24], [0.47, 0.0],
  [0.05, 0.0], [0.47, -0.22], [0.82, -0.24], [-0.12, 0.0], [-0.12, -0.24],
];
const TORCH_N = [6, 8, 10, 10][Q_LEVEL] ?? 6;        // сколько факелов
const TORCH_LIGHTS = [3, 5, 8, 10][Q_LEVEL] ?? 3;    // у скольких настоящий свет (остальные — только пламя)
const KAGUN_TORCH_SC = 4.1;                           // факел набора 1.36 м → 5.6 м: руины великанские, пламя на высоте прежнего света
const ORBS = Q_LEVEL >= 1 ? 8 : 5;                   // сгустки тьмы, слетающиеся к Сурмагу

export interface DarkCrag { dir: pc.Vec3; ax: pc.Vec3; az: pc.Vec3; sc: number; sink: number; cosR: number; hf?: (x: number, z: number, y?: number) => number }
export interface SurmagNet { hp: number; max: number; dead: number; win?: boolean | number; rg?: number }
export interface DarkHost {
  app: pc.AppBase;
  R: number;
  heroDir(): pc.Vec3;
  heroPos(): pc.Vec3;
  heroSafe(): boolean;
  heroDef(): number;
  mobK?(): number;   // Дрон 17.10 (2): множитель урона по лорду от оружия в руках
  heroJumping(): boolean;
  heroCrouch(): boolean;
  hurtHero(dmg: number, why: string): void;
  thorns?(hit: (atk: number) => unknown): void;
  /** Дрон 04.10: лошадь лорда (null — нет/под седлом/ранена) — моб, которого она ударила, переагривается на неё. */
  horsePos(): pc.Vec3 | null;
  hurtHorse(atk: number): void;
  dmg(atk: number, def: number): { dmg: number; crit: boolean };
  floatText(p: pc.Vec3, txt: string, color: string, big: boolean): void;
  tag(key: string, p: pc.Vec3, html: string): void;
  hpBar(hp: number, max: number, color: string): string;
  toast(msg: string): void;
  /** Дрон 10.10: монстр убит лордом — опыт облику и питомцам. */
  killXp(lvl: number, hp: number): void;
  sightMul?(): number;
  others(): pc.Vec3[];
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  isOcean(d: pc.Vec3): boolean;
  mapMode(): boolean;
  reward(crown: number): number;
}

function sstep(a: number, b: number, x: number): number { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); }
const _q = new pc.Quat();
function rotAbout(v: pc.Vec3, axis: pc.Vec3, rad: number): pc.Vec3 { _q.setFromAxisAngle(axis, rad * pc.math.RAD_TO_DEG); return _q.transformVector(v, new pc.Vec3()); }

/** Центр Тёмных земель: ближайшая к Южному полюсу суша, где поместятся руины (не у воды, не у площадок/острова). */
export function findDarkCenter(pole: pc.Vec3, R: number, ocean: (d: pc.Vec3) => number, taken: (d: pc.Vec3) => boolean): pc.Vec3 {
  const p = pole.clone().normalize();
  const e = new pc.Vec3().cross(p, Math.abs(p.x) < 0.9 ? pc.Vec3.RIGHT : pc.Vec3.UP).normalize();
  const n = new pc.Vec3().cross(p, e).normalize();
  let best = p.clone(), bestS = -Infinity;
  for (let rho = 0; rho <= 1500; rho += 50) {
    const steps = rho === 0 ? 1 : Math.max(8, Math.round((rho * Math.PI * 2) / 90));
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2, c = rho / R;
      const d = p.clone().mulScalar(Math.cos(c)).add(e.clone().mulScalar(Math.cos(a) * Math.sin(c))).add(n.clone().mulScalar(Math.sin(a) * Math.sin(c))).normalize();
      if (taken(d)) continue;
      const s = ocean(d);
      if (s > bestS) { bestS = s; best = d; }
      if (s >= 230) return d;
    }
  }
  return best;
}

export class DarkLands {
  readonly center: pc.Vec3;
  private crag: DarkCrag | null = null;
  // — Сурмаг —
  private dir: pc.Vec3;
  private fwd = new pc.Vec3(1, 0, 0);
  private mode: 'lair' | 'emerge' | 'charge' | 'patrol' | 'chase' | 'attack' | 'search' | 'return' | 'dead' = 'lair';
  private hp = SURMAG_HP;
  private maxHp = SURMAG_HP;
  private swingT = 0; private hitDone = false; private recT = 0;
  private lostT = 0; private waitT = 0; private stuckT = 0; private deadT = 0;
  private seeT = 0; private seen = false;
  private tgt: pc.Vec3 | null = null;         // позиция цели (мир)
  private petAt = 0;                          // Дрон 07.11: когда его последний раз била лошадь
  private horseFoe = false;                   // Дрон 04.10: ударила лошадь — гонится за ней и бьёт её
  private tgtLocal = false;                   // цель — мой герой (урон считаю я)
  private lastSeen: pc.Vec3 | null = null;
  private goal: pc.Vec3 | null = null; private goalSlot = -1;
  private ways: pc.Vec3[] = [];
  private speed = 0;
  private moveS = 0; private runS = 0;         // сглаженные «идёт» и «бежит» для поступи
  private pend = 0;                           // мой урон, ещё не отправленный на сервер
  private myDmgAt = 0;                        // когда я последний раз попал
  private srvAt = 0;                          // когда сервер последний раз ответил про Сурмага
  private respawnAt = 0;
  private rg = -1; private flashT = 0; private flashE: pc.Entity | null = null; private flashM: pc.StandardMaterial | null = null;   // OILFULL 23.11
  private holder: pc.Entity | null = null;
  private anim: Animator | null = null; private clip: string | null = null;
  private rig: HumanoidRig | null = null;
  private loading = false;
  private wasIn = false;
  private warned = false;
  private destroyed = false;
  private roarSnd = new WolfHowl('assets/sounds/surmag-roar.mp3', 0.04);
  private roarAt = 0;
  // — логово, прыжок, набор силы —
  private lair: pc.Vec3; private nave: pc.Vec3; private porch: pc.Vec3;
  private near = false;                       // кто-то из героев подошёл к руинам
  private leap: { a: pc.Vec3; b: pc.Vec3; t: number; dur: number; h: number; g0: number; g1: number; then: (() => void) | null } | null = null;
  private air = 0; private leapCd = 0; private landT = 0;
  private chT = 0; private chCd = 0; private idleT = 0;
  // Олег 12.10 «страшный и непредсказуемый»: в погоне то бежит в рост, то несётся на четвереньках, то крадётся шагом и срывается прыжком
  private gaitCd = 2; private crawlT = 0; private stalkT = 0; private crawlS = 0; private atkStyle = 0; private cockS = 0;
  private glow: pc.Entity | null = null;
  private mats: pc.StandardMaterial[] = [];
  private orbs: pc.Entity[] = [];
  private fxOn = false;
  // — факелы руин —
  private kagunRoot: pc.Entity | null = null;
  private torches: { flame: pc.Entity | null; light: pc.Entity | null; ph: number }[] = [];
  private torchT = 0;
  private riseFleeOn = false; private riseHideOn = false;   // Олег 15.11 (Сурмаг-2): бежит в логово / скрыт, пока виден истинный облик

  constructor(private host: DarkHost, center: pc.Vec3) {
    this.center = center.clone().normalize();
    this.dir = this.center.clone();
    this.lair = this.center.clone(); this.nave = this.center.clone(); this.porch = this.center.clone();
  }

  /** 0..1 — насколько точка внутри Тёмных земель (рваный край). Детерминировано — у всех одинаково. */
  amount(d: pc.Vec3): number {
    const c = this.center.dot(d);
    if (c < 0.9) return 0;
    const dist = Math.acos(Math.min(1, c)) * this.host.R;
    if (dist > DARK_R + 60) return 0;
    const wob = 34 * Math.sin(19 * d.x + 11 * d.z + 1.3) + 22 * Math.sin(31 * d.y - 23 * d.x + 0.4) + 12 * Math.sin(57 * d.z + 41 * d.y);
    return 1 - sstep(DARK_R * 0.8, DARK_R, dist + wob);
  }

  /** Руины поставлены — запомнить их «скалу» (оси и масштаб) и раскидать точки обхода по ровному полу. */
  setKagun(crag: DarkCrag): void {
    crag.hf = kagunWalk;      // лорд ходит ещё и по винтовой лестнице башни; Сурмаг — по прежней карте (ground)
    this.crag = crag;
    let s = 0x4b414755;
    const rnd = (): number => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const e = 2.2 / crag.sc;
    for (let i = 0; i < 400 && this.ways.length < 14; i++) {
      const x = rnd() * 1.7 - 0.85, z = rnd() * 1.5 - 0.75;
      const h = kagunHeight(x, z) * crag.sc;
      if (h < crag.sink + 0.5) continue;                 // только на холме руин
      if (x > -0.52 && x < -0.17 && z > -0.3 && z < 0.06) continue;   // яма башни — логово, обход туда не заходит
      let flat = true;
      for (const [ox, oz] of [[e, 0], [-e, 0], [0, e], [0, -e], [e, e], [-e, -e], [e, -e], [-e, e]] as const) if (Math.abs(kagunHeight(x + ox, z + oz) * crag.sc - h) > 1.3) { flat = false; break; }
      if (!flat) continue;
      this.ways.push(this.local(x, z));
    }
    if (!this.ways.length) this.ways.push(this.center.clone());
    this.lair = this.local(LAIR[0], LAIR[1]); this.nave = this.local(NAVE[0], NAVE[1]); this.porch = this.local(PORCH[0], PORCH[1]);
    this.dir = this.lair.clone(); this.mode = 'lair';
    this.fwd = this.tangentTo(this.dir, this.nave) ?? this.anyTangent(this.dir);
  }
  /** Факелы внутри руин (Олег 04.10: «внутри ничего не видно… факелы, которые светят жёлтым»). root — держатель модели руин. */
  dressKagun(root: pc.Entity): void {
    const c = this.crag, app = this.host.app;
    if (!c || this.destroyed) return;
    this.kagunRoot = root; this.torches = [];
    buildKagunStairs(app, root);   // Олег 04.10: ступени по кругу внутри башни — до самого верха
    const wood = new pc.StandardMaterial();
    wood.diffuse = new pc.Color(0.2, 0.13, 0.08); wood.gloss = 0; wood.specular = new pc.Color(0, 0, 0); wood.update();
    const fire = new pc.StandardMaterial();
    fire.useLighting = false; fire.diffuse = new pc.Color(0, 0, 0); fire.emissive = new pc.Color(1.0, 0.78, 0.22); fire.emissiveIntensity = 3; fire.update();
    const made: { t: pc.Entity; pole: pc.Entity; flame: pc.Entity }[] = [];
    for (let i = 0; i < TORCH_N && i < TORCHES.length; i++) {
      const [x, z] = TORCHES[i]!;
      const t = new pc.Entity('kw-kagun-torch', app);
      t.setLocalPosition(x * c.sc, kagunHeight(x, z) * c.sc, z * c.sc);
      const pole = new pc.Entity('pole', app);
      pole.addComponent('render', { type: 'cylinder', material: wood, castShadows: false, receiveShadows: false });
      pole.setLocalScale(0.32, 4.2, 0.32); pole.setLocalPosition(0, 2.1, 0);
      t.addChild(pole);
      const flame = new pc.Entity('flame', app);
      flame.addComponent('render', { type: 'cone', material: fire, castShadows: false, receiveShadows: false });
      flame.setLocalPosition(0, 4.9, 0); flame.setLocalScale(0.9, 1.5, 0.9);
      t.addChild(flame);
      let light: pc.Entity | null = null;
      if (i < TORCH_LIGHTS) {
        light = new pc.Entity('light', app);
        light.addComponent('light', { type: 'omni', color: new pc.Color(1, 0.8, 0.36), range: 34, intensity: 2.4, castShadows: false });
        light.setLocalPosition(0, 5.6, 0);
        t.addChild(light);
      }
      root.addChild(t);
      this.torches.push({ flame, light, ph: i * 1.7 });
      made.push({ t, pole, flame });
    }
    // Олег 12.10: вместо палки с конусом — факел из набора подземелья (Meshy HpoA2z); пламя — в его текстуре свечения.
    void this.host.loadGlb(DK_TORCH).then((res) => {
      if (!res || this.destroyed || !root.parent) return;
      made.forEach((m, i) => {
        const e = res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        e.setLocalScale(KAGUN_TORCH_SC, KAGUN_TORCH_SC, KAGUN_TORCH_SC);
        e.setLocalEulerAngles(0, i * 67, 0);
        m.t.addChild(e);
        m.pole.destroy(); m.flame.destroy();
        const tr = this.torches[i];
        if (tr) tr.flame = null;
      });
    });
  }
  /** Пламя факелов дрожит (десяток объектов; считается, только пока руины показаны). */
  private flicker(dt: number): void {
    const r = this.kagunRoot;
    if (!r || !r.enabled || !this.torches.length) return;
    this.torchT += dt;
    for (const t of this.torches) {
      const k = 0.5 + 0.5 * Math.sin(this.torchT * 11 + t.ph) * Math.sin(this.torchT * 6.3 + t.ph * 2.1);
      t.flame?.setLocalScale(0.8 + 0.2 * k, 1.25 + 0.5 * k, 0.8 + 0.2 * k);
      if (t.light?.light) t.light.light.intensity = 2.1 + 0.6 * k;
    }
  }
  private local(x: number, z: number): pc.Vec3 {
    const c = this.crag!, k = c.sc / this.host.R;
    return new pc.Vec3(c.dir.x + (c.ax.x * x + c.az.x * z) * k, c.dir.y + (c.ax.y * x + c.az.y * z) * k, c.dir.z + (c.ax.z * x + c.az.z * z) * k).normalize();
  }
  /** Высота пола/стены руин над шаром в направлении d (0 — равнина). */
  ground(d: pc.Vec3): number {
    const c = this.crag;
    if (!c || c.dir.dot(d) < c.cosR) return 0;
    const R = this.host.R;
    const rx = (d.x - c.dir.x) * R, ry = (d.y - c.dir.y) * R, rz = (d.z - c.dir.z) * R;
    const h = kagunHeight((rx * c.ax.x + ry * c.ax.y + rz * c.ax.z) / c.sc, (rx * c.az.x + ry * c.az.y + rz * c.az.z) / c.sc);
    return h > 0 ? Math.max(0, h * c.sc - c.sink) : 0;
  }
  private pos(d: pc.Vec3, lift = 0): pc.Vec3 { return d.clone().mulScalar(this.host.R + this.ground(d) + lift); }
  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.host.R; }
  private varc(a: pc.Vec3, b: pc.Vec3): number { return viewArc((x, y) => this.arc(x, y), a, b); }   // до лорда или воробья
  private anyTangent(d: pc.Vec3): pc.Vec3 { return new pc.Vec3().cross(d, Math.abs(d.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(); }
  private tangentTo(from: pc.Vec3, to: pc.Vec3): pc.Vec3 | null {
    const v = to.clone().sub(from);
    v.sub(from.clone().mulScalar(v.dot(from)));
    return v.lengthSq() < 1e-12 ? null : v.normalize();
  }

  /** Видит ли Сурмаг точку p (мир): по прямой от его глаз, стены и колонны руин закрывают. */
  private sees(p: pc.Vec3, eye: number): boolean {
    const td = p.clone().normalize();
    const d = this.arc(this.dir, td);
    if (d > SIGHT * (this.host.sightMul?.() ?? 1)) return false;
    const e0 = this.ground(this.dir) + SURMAG_H * 0.88, e1 = p.length() - this.host.R + eye;
    const n = Math.min(90, Math.ceil(d / 1.4));
    const s = new pc.Vec3();
    for (let i = 1; i < n; i++) {
      const f = i / n;
      s.lerp(this.dir, td, f).normalize();
      if (this.ground(s) > e0 + (e1 - e0) * f + 0.3) return false;
    }
    return true;
  }

  /** Шаг к точке на шаре; стены не проходит, широкие плечи в узкую щель не лезут. true — сдвинулся. */
  private step(goal: pc.Vec3, speed: number, dt: number): boolean {
    const want = this.tangentTo(this.dir, goal);
    if (!want) return false;
    const R = this.host.R, st = speed * dt, g0 = this.ground(this.dir), pit = this.inPit(this.dir);
    for (const defl of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5]) {
      const md = defl ? rotAbout(want, this.dir, defl) : want;
      const cand = this.dir.clone().add(md.clone().mulScalar(st / R)).normalize();
      const ahead = this.dir.clone().add(md.clone().mulScalar(4 / R)).normalize();
      if (this.ground(cand) - g0 > 0.3 + st * 1.5 || this.ground(ahead) - g0 > 3.2 || this.host.isOcean(cand) || (!pit && this.inPit(cand))) continue;
      this.dir = cand;
      const f = md.clone().sub(cand.clone().mulScalar(md.dot(cand)));
      if (f.lengthSq() > 1e-8) this.fwd.lerp(this.fwd, f.normalize(), Math.min(1, dt * 5)).normalize();
      return true;
    }
    return false;
  }
  private face(p: pc.Vec3, dt: number): void {
    const f = this.tangentTo(this.dir, p.clone().normalize());
    if (f) this.fwd.lerp(this.fwd, f, Math.min(1, dt * 6)).normalize();
  }

  // ——— бой: попадания героя ———
  private alive(): boolean { return this.mode !== 'dead' && !!this.crag; }
  private shown(): boolean { return !!this.holder && this.holder.enabled; }
  /** Точка прицеливания (грудь) — для автонаводки героя; null, если Сурмага рядом нет. */
  aimPoint(): pc.Vec3 | null { return this.alive() && this.shown() ? this.pos(this.dir, SURMAG_H * 0.55) : null; }
  /** Дрон 08.11: кто сейчас бьётся с лордом — для боя без лорда (закрыл игру в бою). */
  fightSnap(): { lvl: number; hp: number; max: number; atk: number; def: number; boss?: number }[] {
    return this.engaged() ? [{ lvl: SURMAG_LVL, hp: Math.round(this.hp), max: this.maxHp, atk: SURMAG_ATK, def: SURMAG_DEF, boss: 1 }] : [];   // общий босс: без лорда его не добить
  }
  /** Сурмаг гонится за мной / бьёт меня — автоатака героя не прекращается. */
  engaged(): boolean { return this.alive() && this.shown() && this.tgtLocal && (this.mode === 'chase' || this.mode === 'attack') && this.arc(this.dir, this.host.heroDir()) < 70; }
  /** Рубка героя: hp — позиция героя, f — куда смотрит. */
  meleeHit(hp: pc.Vec3, f: pc.Vec3, atk: number, reach: number): void {
    if (!this.alive() || !this.shown()) return;
    const d = this.pos(this.dir).sub(hp);
    const dl = d.length();
    if (dl > reach + 4.2) return;
    if (dl > 5 && d.mulScalar(1 / dl).dot(f) < 0.1) return;
    this.takeHit(atk);
  }
  /** Стрела/сгусток в точке p — попал ли в Сурмага. */
  arrowHit(p: pc.Vec3, atk: number): boolean {
    if (!this.alive() || !this.shown()) return false;
    const base = this.pos(this.dir), up = this.dir;
    const v = p.clone().sub(base), h = Math.max(0.5, Math.min(SURMAG_H, v.dot(up)));
    if (v.sub(up.clone().mulScalar(h)).lengthSq() > 3.8 * 3.8) return false;
    this.takeHit(atk);
    return true;
  }
  private takeHit(atk: number, horse = false): { dmg: number; kill: boolean } {
    const r = this.host.dmg(atk, SURMAG_DEF);
    const hpos = horse ? this.horseAt() : null;
    if (horse) this.petAt = Date.now(); else if (this.horseFoe && Date.now() - this.petAt > 3000) this.horseFoe = false;   // Дрон 07.11: бьёт питомца, а лорд бьёт его, питомец же его не бил 3 с — переключается на лорда
    if (hpos) this.horseFoe = true;
    this.hp = Math.max(1, this.hp - r.dmg);
    this.pend += r.dmg;
    this.myDmgAt = Date.now();
    this.host.floatText(this.pos(this.dir, SURMAG_H + 1), `${r.dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    // ударили из укрытия — идёт туда, откуда прилетело
    if (this.mode === 'patrol' || this.mode === 'search' || this.mode === 'return' || this.mode === 'lair' || this.mode === 'emerge') { this.lastSeen = hpos ?? this.host.heroPos().clone(); this.mode = 'search'; this.waitT = 0; this.lostT = 0; }
    // сервер молчит (нет сети/старый сервер) — считаю сам
    if (Date.now() - this.srvAt > 6000 && this.hp <= 1) this.die(Date.now() + SURMAG_RESPAWN * 1000);
    return { dmg: r.dmg, kill: this.mode === 'dead' };
  }
  /** Дрон 04.10: Сурмаг гонится за мной / бьёт меня — цель для лошади-защитницы. */
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean } } | null {
    if (!this.engaged()) return null;
    return { pos: () => this.pos(this.dir), alive: () => this.engaged(), hit: (atk, horse) => this.takeHit(atk, horse) };
  }
  /** Дрон 04.10: Сурмаг рядом — выбор тапом и цель лошади по команде «Атаковать». */
  /** Лошадь лорда на высоте земли (null — её нет / вне досягаемости Сурмага). */
  private horseAt(): pc.Vec3 | null {
    const p = this.host.horsePos();
    if (!p) return null;
    const d = p.normalize();
    return this.arc(this.center, d) > LEASH ? null : this.pos(d);
  }
  target(): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number } | null {
    if (!this.alive() || !this.shown()) return null;
    return { pos: () => this.pos(this.dir), at: () => this.pos(this.dir), alive: () => this.alive() && this.shown(), hit: (atk, horse) => this.takeHit(atk, horse), h: SURMAG_H, r: 3.2 };
  }
  /** Мой урон по Сурмагу для сервера (undefined — я далеко, не спрашиваю). */
  takePend(): number | undefined {
    if (!this.crag || this.arc(this.center, this.host.heroDir()) > ACTIVE_R + 200) return undefined;
    const n = this.pend; this.pend = 0;
    return Math.round(n);
  }
  /** Ответ сервера: общий запас ХП Сурмага (его бьют все игроки сразу). */
  applyNet(sm: SurmagNet): void {
    this.srvAt = Date.now();
    this.maxHp = Math.max(1, sm.max || SURMAG_HP);
    if (typeof sm.rg === 'number') this.rg = sm.rg;
    if (sm.dead > 0) { if (this.mode !== 'dead') this.die(Date.now() + sm.dead, sm.win); else this.respawnAt = Date.now() + sm.dead; return; }
    if (this.mode === 'dead') this.revive();
    this.hp = Math.max(1, Math.min(this.maxHp, sm.hp - this.pend));
  }
  private die(respawnAt: number, win?: boolean | number): void {
    this.horseFoe = false;
    this.mode = 'dead'; this.hp = 0; this.deadT = 0; this.respawnAt = respawnAt; this.swingT = 0; this.speed = 0; this.tgt = null;
    this.leap = null; this.air = 0; this.landT = 0;
    this.host.toast('☠️ ' + t('k.surmag_down'));
    this.flash();   // OILFULL 23.11 (Олег): вспышка — маленький Сурмаг исчезает, над руинами встаёт огромный
    // Дрон 10.10: награда и опыт — только тому, кто нанёс больше урона (решает сервер; старый сервер без win — как раньше)
    // Олег 14.10: сервер присылает, на скольких бивших делить награду (win — число; 0 — я не бил)
    if (win ?? (Date.now() - this.myDmgAt < 60000)) {
      const n = typeof win === 'number' && win > 1 ? win : 1;
      this.host.toast('💰 ' + t('k.surmag_loot', { n: String(this.host.reward(Math.round(mobCrown(SURMAG_LVL, true) / n))) }) + (n > 1 ? ' · 👥 ' + n : ''));
      this.host.killXp(SURMAG_LVL, this.maxHp);
    }
    this.myDmgAt = 0;
  }
  private revive(): void {
    this.mode = 'lair'; this.hp = this.maxHp; this.deadT = 0; this.goal = null; this.warned = false;
    this.dir = this.lair.clone(); this.idleT = 0;
    this.flash();   // OILFULL 23.11: демон вернулся в руины и снова стал маленьким
  }
  /** OILFULL 23.11: белая вспышка в рост Сурмага (свет + расширяющийся шар). */
  private flash(): void {
    try {
      if (!this.crag || this.varc(this.dir, this.host.heroDir()) > SHOW_R) return;
      if (!this.flashE) {
        const m = new pc.StandardMaterial(); m.emissive = new pc.Color(1, 0.97, 0.9); m.diffuse = new pc.Color(0, 0, 0); m.useLighting = false; m.blendType = pc.BLEND_ADDITIVE; m.depthWrite = false; m.opacity = 1; m.update();
        const e = new pc.Entity('kw-sm-flash', this.host.app);
        e.addComponent('render', { type: 'sphere', material: m, castShadows: false });
        const l = new pc.Entity('kw-sm-flash-l', this.host.app);
        l.addComponent('light', { type: 'omni', color: new pc.Color(1, 0.95, 0.85), intensity: 10, range: 60, castShadows: false });
        e.addChild(l); this.host.app.root.addChild(e);
        this.flashE = e; this.flashM = m;
      }
      this.flashE.setPosition(this.pos(this.dir, SURMAG_H * 0.55));
      this.flashE.enabled = true; this.flashT = 1.3;
    } catch { /* */ }
  }
  private flashStep(dt: number): void {
    const e = this.flashE, m = this.flashM;
    if (!e || !m || this.flashT <= 0) return;
    this.flashT -= dt;
    const k = Math.max(0, this.flashT / 1.3), sc = 2 + (1 - k) * 16;
    e.setLocalScale(sc, sc, sc);
    m.opacity = k * k; m.update();
    const l = e.children[0] as pc.Entity | undefined;
    if (l?.light) l.light.intensity = 10 * k;
    if (this.flashT <= 0) e.enabled = false;
  }
  /** Точка в яме башни (логово): за стенами, выйти можно только прыжком в неф. */
  private inPit(d: pc.Vec3): boolean { return this.arc(d, this.lair) < 10.5 && this.ground(d) < this.ground(this.lair) + 3; }
  /** Замирает, разводит руки и поднимает голову — набирает тёмную силу. */
  private charge(): void { this.mode = 'charge'; this.chT = 0; this.chCd = CHARGE_CD; this.speed = 0; }
  /** Можно ли приземлиться в точке: не море, не верх стены/колонны, не выше 7 ед. */
  private canLand(to: pc.Vec3): boolean {
    const g = this.ground(to);
    if (g - this.ground(this.dir) > 7 || this.host.isOcean(to) || this.inPit(to)) return false;
    const [t1, t2] = [this.anyTangent(to), new pc.Vec3()];
    t2.cross(to, t1).normalize();
    const k = 2.6 / this.host.R;
    for (const [a, b] of [[k, 0], [-k, 0], [0, k], [0, -k]] as const) {
      const p = to.clone().add(t1.clone().mulScalar(a)).add(t2.clone().mulScalar(b)).normalize();
      if (Math.abs(this.ground(p) - g) > 2.2) return false;
    }
    return true;
  }
  private startLeap(to: pc.Vec3, then: (() => void) | null = null): void {
    const d = this.arc(this.dir, to);
    this.leap = { a: this.dir.clone(), b: to.clone(), t: -LEAP_PREP, dur: Math.max(0.7, Math.min(1.5, d / 13)), h: LEAP_H + d * 0.12, g0: this.ground(this.dir), g1: this.ground(to), then };
    this.speed = 0;
  }
  /** Прыжок в сторону точки (в погоне и через низкие стены). true — прыгнул. */
  private tryLeap(goal: pc.Vec3, max: number): boolean {
    const want = this.tangentTo(this.dir, goal);
    if (!want || max < 5) return false;
    for (const hop of [max, max * 0.7]) {
      const to = this.dir.clone().add(want.clone().mulScalar(hop / this.host.R)).normalize();
      if (this.canLand(to)) { this.startLeap(to); return true; }
    }
    return false;
  }
  private tickLeap(dt: number): void {
    const lp = this.leap!;
    lp.t += dt;
    const f = this.tangentTo(this.dir, lp.b);
    if (f) this.fwd.lerp(this.fwd, f, Math.min(1, dt * 10)).normalize();
    if (lp.t < 0) return;                                  // присел перед толчком
    const k = Math.min(1, lp.t / lp.dur);
    this.dir.lerp(lp.a, lp.b, k).normalize();
    this.air = Math.max(0, lp.g0 + (lp.g1 - lp.g0) * k + lp.h * Math.sin(Math.PI * k) - this.ground(this.dir));
    if (k >= 1) { this.dir = lp.b.clone(); this.air = 0; this.leap = null; this.landT = LAND_T; lp.then?.(); }
  }
  /** Герой пал или сбежал под купол — Сурмаг теряет его. */
  heroLost(): void { if (this.tgtLocal && this.mode !== 'dead') { this.tgt = null; this.mode = 'return'; this.lastSeen = null; } }

  // ——— модель ———
  private load(): void {
    if (this.loading) return;
    this.loading = true;
    void this.host.loadGlb(SURMAG_URL).then((res) => {
      if (!res || this.destroyed) return;
      const m = res.instantiateRenderEntity({ castShadows: Q_LEVEL >= 2, receiveShadows: false });
      for (const c of m.findComponents('anim')) { try { (c as pc.AnimComponent).entity.removeComponent('anim'); } catch { /* */ } }
      m.setLocalScale(SURMAG_SC, SURMAG_SC, SURMAG_SC);
      // тлеющая тьма: его же текстура слабо светится багровым — читается и ночью
      for (const c of m.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
        const mt = (mi.material as pc.StandardMaterial).clone();
        mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(1.0, 0.32, 0.22); mt.emissiveIntensity = 0.22;
        mt.update();
        mi.material = mt;
        this.mats.push(mt);
      }
      const holder = new pc.Entity('kw-surmag', this.host.app);
      holder.addChild(m);
      if (Q_LEVEL >= 1) {
        const g = new pc.Entity('kw-surmag-glow', this.host.app);
        g.addComponent('light', { type: 'omni', color: new pc.Color(1, 0.2, 0.12), range: 26, intensity: 1.4, castShadows: false });
        g.setLocalPosition(0, SURMAG_H * 0.6, 2.4);
        holder.addChild(g);
        this.glow = g;
      }
      // сгустки тьмы — видны, только пока набирает силу
      const om = new pc.StandardMaterial();
      om.useLighting = false; om.diffuse = new pc.Color(0, 0, 0); om.emissive = new pc.Color(0.3, 0.05, 0.55); om.emissiveIntensity = 1.6; om.update();
      for (let i = 0; i < ORBS; i++) {
        const o = new pc.Entity('kw-surmag-orb', this.host.app);
        o.addComponent('render', { type: 'sphere', material: om, castShadows: false, receiveShadows: false });
        o.enabled = false;
        holder.addChild(o);
        this.orbs.push(o);
      }
      this.host.app.root.addChild(holder);
      holder.enabled = false;
      const tracks: { name?: string }[] = [];
      for (const a of (res as unknown as { animations?: pc.Asset[] }).animations || []) { const tr = a.resource as { name?: string } | null; if (tr) tracks.push(tr); }
      this.anim = new Animator(m, tracks as ConstructorParameters<typeof Animator>[1]);
      this.clip = tracks.length ? (tracks[0]!.name && tracks[0]!.name.length ? tracks[0]!.name : 'clip_0') : null;
      this.anim.play(this.clip);
      const rig = new HumanoidRig(m);
      this.rig = rig.valid ? rig : null;
      this.holder = holder;
    });
  }

  update(dt: number): void {
    if (this.destroyed || !this.crag) return;
    const H = this.host, hd = H.heroDir();
    // вход/выход из Тёмных земель
    const inside = this.amount(hd) > 0.5;
    if (inside !== this.wasIn) this.wasIn = inside;
    const far = this.arc(this.center, hd);
    if (far > ACTIVE_R && this.varc(this.center, hd) > ACTIVE_R) { if (this.holder) this.holder.enabled = false; return; }
    if (!this.holder) this.load();
    this.flicker(dt);
    // возвращение после гибели (если сервер не ведёт счёт)
    if (this.mode === 'dead') {
      this.deadT += dt;
      if (Date.now() - this.srvAt > 6000 && Date.now() > this.respawnAt) this.revive();
    } else if (Date.now() - this.srvAt > 6000 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + SURMAG_REGEN * dt);

    if (this.mode !== 'dead' && !this.riseHideOn) { if (this.riseFleeOn) this.fleeThink(dt); else this.think(dt, hd); }
    this.draw(dt);
    this.flashStep(dt);   // OILFULL 23.11
  }

  private think(dt: number, hd: pc.Vec3): void {
    const H = this.host;
    this.recT = Math.max(0, this.recT - dt);
    this.chCd = Math.max(0, this.chCd - dt); this.leapCd = Math.max(0, this.leapCd - dt); this.landT = Math.max(0, this.landT - dt);
    // кого видит: ближайший из героев (мой + другие лорды), 5 раз в секунду
    this.seeT -= dt;
    if (this.seeT <= 0) {
      this.seeT = 0.2;
      let best: pc.Vec3 | null = null, bd = Infinity, loc = false, close = false;
      const hp = H.heroPos();
      const cand: { p: pc.Vec3; me: boolean }[] = [];
      if (!H.heroSafe()) cand.push({ p: hp, me: true });
      for (const o of H.others()) cand.push({ p: o, me: false });
      for (const c of cand) {
        const cd = c.p.clone().normalize();
        const d = this.arc(this.dir, cd);
        if (this.arc(this.center, cd) < TRIGGER) close = true;
        if (d >= bd || this.arc(this.center, cd) > LEASH) continue;
        const hear = c.me && H.heroCrouch() ? HEAR_CROUCH : HEAR;
        const chasing = this.mode === 'chase' || this.mode === 'attack';
        const near = chasing || d < 60 || this.arc(this.center, cd) < TRIGGER;
        if (d < hear || (near && this.sees(c.p, 1.5))) { best = c.p.clone(); bd = d; loc = c.me; }
      }
      // Дрон 04.10: переагрился на лошадь — цель она, пока в строю и в пределах его земель
      const hs = this.horseFoe ? this.horseAt() : null;
      if (hs) { best = hs; loc = true; } else this.horseFoe = false;
      this.seen = !!best; this.near = close;
      if (best) {
        this.tgt = best; this.tgtLocal = loc; this.lastSeen = best.clone(); this.lostT = 0;
        if (this.mode !== 'attack' && this.mode !== 'charge') {
          const fresh = this.mode !== 'chase';
          if (fresh && loc && !this.warned) this.warned = true;
          if (fresh) this.roar();
          this.mode = 'chase';
          if (fresh && this.chCd <= 0 && !this.leap) this.charge();   // заметил — замер, руки в стороны, ревёт в небо
        }
      }
    }
    if (this.leap) { this.tickLeap(dt); this.speed = 0; return; }
    // из ямы башни выходит только прыжком в неф (если враг не спрыгнул к нему сам)
    if (this.mode !== 'lair' && this.mode !== 'charge' && this.mode !== 'attack' && this.inPit(this.dir)
      && !(this.seen && this.tgt && this.inPit(this.tgt.clone().normalize()))) {
      this.startLeap(this.nave); return;
    }
    if (!this.seen && (this.mode === 'chase')) {
      this.lostT += dt;
      if (this.lostT > 0.6) { this.mode = 'search'; this.waitT = 0; }
    }
    if (this.seen && this.tgtLocal && this.tgt) this.tgt = (this.horseFoe ? this.horseAt() : null) ?? H.heroPos().clone();   // за своим героем — без задержки

    let speed = 0;
    if (this.mode === 'charge') {
      this.chT += dt;
      if (this.seen && this.tgt) this.face(this.tgt, dt);
      if (this.chT >= CHARGE_T) { this.mode = this.seen ? 'chase' : this.inPit(this.dir) && !this.near ? 'lair' : this.inPit(this.dir) ? 'emerge' : this.lastSeen ? 'search' : 'patrol'; this.waitT = 0; this.idleT = 0; }
    } else if (this.mode === 'lair') {
      // ждёт внутри руин; подошли к руинам — выходит. Изредка набирает силу и в логове.
      if (this.near) { this.mode = 'emerge'; this.stuckT = 0; }
      else { this.idleT += dt; if (this.idleT > 22) { this.idleT = 0; this.charge(); this.chCd = 0; } }
    } else if (this.mode === 'emerge') {
      // через неф к выходу из руин; там замирает и набирает силу
      speed = RUN * 0.6;
      if (!this.step(this.porch, speed, dt)) { speed = 0; this.stuckT += dt; } else this.stuckT = 0;
      if (this.arc(this.dir, this.porch) < 3 || this.stuckT > 2) { this.stuckT = 0; this.roar(); this.charge(); }
    } else if (this.mode === 'attack') {
      this.swingT += dt;
      if (this.tgt) this.face(this.tgt, dt);
      const ph = this.swingT / SURMAG_SWING;
      if (!this.hitDone && ph >= 0.5) {
        this.hitDone = true;
        // урон считаю только по своему герою (другим — их клиенты)
        const hs = this.horseFoe ? this.horseAt() : null;
        const hp = hs ?? H.heroPos(), me = this.pos(this.dir), d = hp.clone().sub(me), dl = d.length();
        if (hs) { if (dl < SURMAG_REACH + 2.4) H.hurtHorse(SURMAG_ATK); }
        else if (!H.heroSafe() && dl < SURMAG_REACH + 1.6 && (dl < 4 || d.mulScalar(1 / dl).dot(this.fwd) > 0.15)) {
          const tp = hp.clone().add(hd.clone().mulScalar(2.4));
          if (H.heroJumping() || Math.random() < 0.08) H.floatText(tp, t('k.miss'), '#cfd8e6', false);
          else {
            const r = H.dmg(SURMAG_ATK * (H.mobK?.() ?? 1), H.heroDef());
            H.floatText(tp, `-${r.dmg}`, '#ff5a4a', true);
            H.hurtHero(r.dmg, t('k.surmag_won'));
            H.thorns?.((a) => this.takeHit(a));
          }
        }
      }
      if (ph >= 1) { this.mode = this.seen ? 'chase' : 'search'; this.swingT = 0; this.hitDone = false; this.recT = 0.7; this.waitT = 0; }
    } else if (this.mode === 'chase' && this.tgt) {
      const d = this.pos(this.dir).distance(this.tgt);
      const stalked = this.stalkT > 0;
      this.gaitCd -= dt; this.crawlT = Math.max(0, this.crawlT - dt); this.stalkT = Math.max(0, this.stalkT - dt);
      if (stalked && this.stalkT <= 0) this.leapCd = 0;            // докрался — бросок
      if (this.gaitCd <= 0) {
        const r = Math.random();
        if (r < 0.42) this.crawlT = 3.5 + Math.random() * 3.5;
        else if (r < 0.66 && d > SURMAG_REACH + 6) this.stalkT = 1.6 + Math.random() * 1.6;
        this.gaitCd = this.crawlT + this.stalkT + 3 + Math.random() * 6;
      }
      if (d < SURMAG_REACH && this.recT <= 0) { this.mode = 'attack'; this.swingT = 0; this.hitDone = false; this.stalkT = 0; this.atkStyle = this.crawlT > 0 || Math.random() < 0.4 ? 1 : 0; }
      else if (d > SURMAG_REACH + 4 && this.chCd <= 0) this.charge();        // в погоне иногда замирает и набирает силу
      else if (d > SURMAG_REACH - 1.2) {
        const td = this.tgt.clone().normalize();
        // прыжок к цели (и через низкую стену, если упёрся)
        if (d > 11 && this.leapCd <= 0 && this.recT <= 0 && this.stalkT <= 0) this.leapCd = this.tryLeap(td, Math.min(LEAP_MAX, this.arc(this.dir, td) - 4.5)) ? 2.6 + Math.random() * 1.6 : 0.6;
        if (!this.leap) {
          speed = this.recT > 0 ? WALK : this.stalkT > 0 ? WALK * 0.75 : this.crawlT > 0 ? RUN * 1.12 : RUN;
          if (!this.step(td, speed, dt)) { speed = 0; this.face(this.tgt, dt); if (this.leapCd <= 0.3 && this.tryLeap(td, 10)) this.leapCd = 2.2; }
        }
      }
      else this.face(this.tgt, dt);
      if (this.arc(this.center, this.dir) > LEASH) { this.mode = 'return'; this.tgt = null; }
    } else if (this.mode === 'search') {
      // идёт туда, где видел героя в последний раз, осматривается и возвращается
      const ls = this.lastSeen;
      if (ls && this.pos(this.dir).distance(ls) > 4 && this.waitT <= 0) {
        speed = RUN * 0.7;
        if (!this.step(ls.clone().normalize(), speed, dt)) { speed = 0; this.stuckT += dt; if (this.stuckT > 1.5) { this.waitT = 0.01; this.stuckT = 0; } } else this.stuckT = 0;
      } else {
        this.waitT += dt;
        this.fwd = rotAbout(this.fwd, this.dir, Math.sin(this.waitT * 1.6) * dt * 1.4).normalize();
        if (this.waitT > 4.5) { this.mode = 'return'; this.lastSeen = null; this.waitT = 0; this.warned = false; }
      }
    } else if (this.mode === 'return') {
      // никого рядом — уходит обратно в руины: до нефа пешком, в яму башни — прыжком
      if (this.near) { this.mode = 'patrol'; this.goal = null; }
      else if (this.arc(this.dir, this.nave) < 3) this.startLeap(this.lair, () => { if (this.mode === 'return') { this.mode = 'lair'; this.idleT = 0; this.warned = false; } });
      else {
        speed = RUN * 0.6;
        if (!this.step(this.nave, speed, dt)) { speed = 0; this.stuckT += dt; if (this.stuckT > 2.5) { this.stuckT = 0; if (!this.tryLeap(this.nave, Math.min(LEAP_MAX, this.arc(this.dir, this.nave)))) this.startLeap(this.nave); } } else this.stuckT = 0;
      }
    } else {
      // обход руин, пока герои рядом: точка обхода общая для всех игроков (по времени) — Сурмаг у всех примерно в одном месте
      const slot = Math.floor(Date.now() / 22000);
      if (slot !== this.goalSlot || !this.goal) { this.goalSlot = slot; this.goal = this.ways[(Math.imul(slot, 2654435761) >>> 0) % this.ways.length]!; this.stuckT = 0; }
      if (!this.near) { this.mode = 'return'; this.stuckT = 0; }
      else if (this.arc(this.dir, this.goal) > 2.5 && this.stuckT < 2) {
        speed = WALK;
        if (!this.step(this.goal, speed, dt)) { speed = 0; this.stuckT += dt; }
      } else if (this.stuckT >= 2 && this.leapCd <= 0 && this.arc(this.dir, this.goal) > 6) {
        // упёрся в уступ — перепрыгивает
        if (this.tryLeap(this.goal, Math.min(LEAP_MAX, this.arc(this.dir, this.goal)))) { this.stuckT = 0; this.leapCd = 3; } else this.leapCd = 1.5;
      }
    }
    this.speed = speed;
  }

  private draw(dt: number): void {
    const h = this.holder, H = this.host;
    if (!h) return;
    const on = !this.riseHideOn && this.varc(this.dir, H.heroDir()) < SHOW_R && !H.mapMode() && !(this.mode === 'dead' && this.deadT > 0.25);   // OILFULL 23.11: исчезает во вспышке (было: падал и лежал 40 с)
    if (h.enabled !== on) h.enabled = on;
    if (!on) return;
    const fall = this.mode === 'dead' ? Math.min(1, this.deadT / 0.9) : 0;
    const fe = fall * fall * (3 - 2 * fall);
    h.setPosition(this.pos(this.dir, 0.3 * fe + this.air));
    H.orient(h, this.dir, 0, this.fwd);
    if (fe > 0) h.rotateLocal(-88 * fe, 0, 0);
    if (this.anim) {
      if (this.mode !== 'dead' && this.speed > 0.2) this.anim.update(dt * Math.max(0.42, Math.min(1.5, this.speed / 7.4)));
      else if (this.anim.resetClipTime) this.anim.resetClipTime();
    }
    const rig = this.rig, lp = this.leap;
    if (rig && this.mode !== 'dead') {
      rig.setUp(h.up);
      // Олег 04.10: идёт как человек — шаг целиком из walk-клипа (руки и корпус теперь привязаны к костям);
      // gait подмешивается только на бегу: наклон вперёд и согнутые локти
      this.moveS += ((this.speed > 0.2 ? 1 : 0) - this.moveS) * Math.min(1, dt * 6);
      this.runS += (Math.max(0, Math.min(1, (this.speed - WALK) / (RUN * 0.7 - WALK))) - this.runS) * Math.min(1, dt * 4);
      // на четвереньках: в погоне (временами), когда потерял героя и вынюхивает след, и на каждом третьем круге обхода
      const crawl = (this.mode === 'chase' && this.crawlT > 0) || this.mode === 'search' || (this.mode === 'patrol' && this.goalSlot % 3 === 0);
      this.crawlS += ((crawl && !lp ? 1 : 0) - this.crawlS) * Math.min(1, dt * (crawl ? 3.5 : 7));
      const cs = this.crawlS * this.crawlS * (3 - 2 * this.crawlS);
      if (!lp && this.runS > 0.02 && cs < 0.98) rig.gait(this.runS * 0.35 * (1 - cs), this.fwd, this.moveS, this.runS);
      if (cs > 0.02 && this.mode !== 'charge') rig.prowl(cs, this.fwd, this.moveS);
      // крадётся — голова медленно клонится набок
      this.cockS += ((this.mode === 'chase' && this.stalkT > 0 ? 1 : 0) - this.cockS) * Math.min(1, dt * 2.5);
      if (this.cockS > 0.02) rig.cock(26 * this.cockS * Math.sin(performance.now() / 900), this.fwd);
      if (this.mode === 'attack') {
        const ph = Math.min(1, this.swingT / SURMAG_SWING);
        if (this.atkStyle === 1) rig.squat(Math.sin(Math.PI * ph) * 0.8, this.fwd, 0.36, 20);   // низкий выпад: проседает и рубит по ногам
        rig.swingSword(ph);
      }
      if (lp) {
        // приседает → толчок → колени подтянуты в полёте → ноги к земле
        if (lp.t < 0.12) rig.squat(sstep(0, 1, (lp.t + LEAP_PREP) / LEAP_PREP) * (1 - sstep(0, 0.12, lp.t)), this.fwd, 0.34);
        if (lp.t >= 0) rig.jumpPose(sstep(0, 0.12, lp.t), lp.t / lp.dur, this.fwd);
      } else if (this.landT > 0) rig.squat(Math.sin(Math.PI * (1 - this.landT / LAND_T)) * 0.85, this.fwd, 0.3);
    }
    this.chargeFx();
    if (this.mode !== 'dead') {
      H.tag('surmag', this.pos(this.dir, SURMAG_H + 1.8),
        `<div style="font:900 15px system-ui,sans-serif;color:#ff5a4a;text-align:center;text-shadow:0 1px 3px #000,0 0 8px #7a0000">☠️ ${mobName(t('k.surmag'), SURMAG_LVL)}</div>`
        + H.hpBar(this.hp, this.maxHp, 'linear-gradient(90deg,#5a0a14,#d0242e)')
        + (this.rg >= 0 ? `<div style="font:800 11px system-ui,sans-serif;color:${this.rg > 0 ? '#ff9a8a' : '#9effa0'};text-align:center;text-shadow:0 1px 2px #000">🩸 ${this.rg > 0 ? '+' + this.rg + '/s' : '0'} · 🛢</div>` : ''));   // OILFULL 23.11: лечение из жил Кагуна
    }
  }

  /** Набор тёмной силы: поза (руки в стороны, голова в небо), сгустки тьмы слетаются к груди, тление наливается лиловым. */
  private chargeFx(): void {
    const on = this.mode === 'charge';
    if (!on && !this.fxOn) return;
    const w = on ? sstep(0, 0.5, this.chT) * (1 - sstep(CHARGE_T - 0.45, CHARGE_T, this.chT)) : 0;
    // Олег 12.10: без дрожи и вспышек («как электрошок»). Оседает и гаснет, тьма ползёт к нему по земле,
    // тело редко и тяжело «бьётся» как сердце; под конец медленно встаёт во весь рост.
    const rise = sstep(CHARGE_T * 0.55, CHARGE_T * 0.86, this.chT);
    if (on && this.rig) this.rig.devour(w, this.fwd, this.chT, rise);
    this.fxOn = on;
    const bt = (this.chT * 0.85) % 1;
    const beat = w * Math.max(Math.exp(-((bt - 0.12) ** 2) / 0.005), 0.6 * Math.exp(-((bt - 0.36) ** 2) / 0.008));
    for (const mt of this.mats) {
      mt.emissive.set(1.0 - 0.55 * w, 0.32 - 0.26 * w, 0.22 + 0.6 * w); mt.emissiveIntensity = 0.22 * (1 - 0.85 * w) + 0.75 * beat + 0.5 * rise * w;
      mt.update();
    }
    const gl = this.glow?.light;
    if (gl) { gl.color = new pc.Color(1 - 0.6 * w, 0.2 - 0.14 * w, 0.12 + 0.75 * w); gl.intensity = 1.4 * (1 - 0.9 * w) + 3.2 * beat + 2 * rise * w; gl.range = 26 + 14 * w; }
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i]!;
      if (o.enabled !== on) o.enabled = on;
      if (!on) continue;
      // тёмные языки стелются по земле со всех сторон к его ногам и у самого тела взбираются к груди
      const k = (this.chT * 0.36 + i / this.orbs.length) % 1, a = i * 2.4 + Math.sin(this.chT * 1.1 + i * 1.7) * 0.3, r = 1.6 + 22 * (1 - k) ** 1.6;
      const climb = sstep(0.72, 1, k);
      o.setLocalPosition(Math.cos(a) * r, 0.5 + SURMAG_H * 0.55 * climb, Math.sin(a) * r);
      o.setLocalEulerAngles(0, -a * pc.math.RAD_TO_DEG, 0);
      const th = (0.5 + 0.5 * Math.sin(Math.PI * k)) * w;
      o.setLocalScale(th * (2.2 + 5 * (1 - k)) * (1 - climb * 0.7), th * 0.7, th);
    }
  }

  /** Рёв Сурмага (Олег 03.10): заметил лорда — ревёт; слышно всем рядом, громкость по расстоянию. */
  private roar(): void {
    const now = performance.now();
    if (now < this.roarAt) return;
    this.roarAt = now + ROAR_CD * 1000;
    this.roarSnd.play(1 - this.arc(this.dir, this.host.heroDir()) / ROAR_R);
  }

  // ——— Олег 15.11 (Сурмаг-2, environment/surmag-rise.ts): «испугался» и бежит в логово, потом скрыт ———
  riseRoot(): pc.Entity | null { return this.kagunRoot; }
  risePos(): pc.Vec3 | null { return this.alive() && this.shown() ? this.pos(this.dir, SURMAG_H * 0.5) : null; }
  riseHp(): number { return this.alive() ? this.hp / Math.max(1, this.maxHp) : 1; }
  riseFlee(on: boolean): void { if (on && !this.riseFleeOn) { this.tgt = null; this.horseFoe = false; } this.riseFleeOn = on && this.alive(); }
  riseHide(on: boolean): void { this.riseHideOn = on; }
  /** Олег 15.11 (Сурмаг-3): прежний Сурмаг уже в логове (или его нет/не виден) — можно начинать сцену. */
  riseInLair(): boolean { return !this.alive() || !this.shown() || (this.mode === 'lair' && !this.leap); }
  private fleeThink(dt: number): void {
    this.speed = 0;
    if (this.leap) { this.tickLeap(dt); return; }
    if (this.inPit(this.dir)) { this.mode = 'lair'; this.idleT = 0; return; }
    if (this.arc(this.dir, this.nave) < 3) { this.startLeap(this.lair); return; }
    this.mode = 'return';
    const s = RUN * 1.15;
    if (this.step(this.nave, s, dt)) this.speed = s; else this.startLeap(this.nave);
  }

  destroy(): void {
    this.destroyed = true;
    this.roarSnd.destroy();
    try { this.holder?.destroy(); } catch { /* */ }
    this.holder = null;
  }
}

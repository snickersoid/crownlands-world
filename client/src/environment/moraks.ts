import * as pc from 'playcanvas';
import { viewArc } from './scout-view';   // Олег 22.10: мобы видны и у воробья-разведчика
import { MorakRig } from '../entities/morak-rig';
import { Q_LEVEL } from './quality';
import { t } from '../i18n';
import { mobName } from '../mob-name';   // MOB-NAME
import { qiTagHtml, qiGlow } from '../qi-mark';   // QI-GUIDE 17.12   // QI-LIT 18.12
import { WolfHowl } from '../audio/wolf-howl';
import { mobCrown } from '../mob-reward';

// ══ Мораки на сухих деревьях (Олег 03.10) ══
// На каждом сухом дереве сидит Морак. Он чует ДВИЖЕНИЕ: герой подошёл к дереву ближе 150 м и двигается —
// Морак выпрыгивает, раскинув руки, и гонится. Герой замер — Морак теряет его, прислушивается и уходит к дереву.
// Ночью Мораки слезают и бродят рядом с деревом, волоча руки по земле.
// Дёшево для телефона: считаются только Мораки рядом с лордом; моделей — маленький пул (ближайшие),
// анимация процедурная по костям (entities/morak-rig.ts), без клипов.

export const DEADTREE_URL = 'assets/models/planet_deadtree.glb';
const MORAK_URL = 'assets/models/planet_morak.glb';
const MORAK_SC = 1.3;                 // модель 3.2 → в полный рост ~4.2 (сгорбленный ~2.9)
const MORAK_H = 2.9;
const PERCH_H = 0.7;                  // развилка ствола: доля от масштаба дерева (высота модели дерева 1.385)
const TRIGGER = 150;                  // от дерева до героя: ближе — Морак чует движение
const SNEAK_R = 25;                   // крадущегося героя чует только совсем рядом
const LEASH = 170;                    // дальше от своего дерева не уходит (Дрон 14.10: было 230; за поводком бежит назад и до дерева неуязвим)
const STILL_T = 6, STILL_T_NIGHT = 10;   // столько герой должен простоять, чтобы Морак ушёл
const LOSE_T = 0.9;                   // с без движения — Морак теряет героя и прислушивается
const CALM_T = 8;                     // с после возвращения не реагирует
const MORAK_HP = 2450, MORAK_ATK = 94, MORAK_DEF = 80, MORAK_LVL = 40;   // статы старшего, 40 ур.
// Олег 15.10: Мораки разных уровней (30–40, у каждого дерева свой, выпадает случайно); жизни, удар и золото — по уровню, золото до 50 у 40 ур.
const MORAK_LVL_MIN = 30;
const MORAK_LVL_SET = 62, MORAK_LVL_MAIN = 35;   // LVL35-2411 (Дрон 24.11): вне Кагуна не выше 35 ур., золото как за 35 ур.   // LVL42-2311 (Олег 23.11): вне Кагуна не выше 42 ур.            // Дрон 13.11: все Мораки 62 ур. (жизни и удар по уровню; CROWN за убийство — как раньше, по старому уровню 30–40)
function morakLvlMain(i: number): number { const h = Math.imul(i + 3, 0x9e3779b1) >>> 0; return MORAK_LVL_MIN + ((h ^ (h >>> 15)) % (MORAK_LVL_MAIN - MORAK_LVL_MIN + 1)); }   // MLVL-2811 (Дрон 28.11): вне Кагуна случайный 30–35 ур.
function morakLvl(i: number): number { const h = Math.imul(i + 1, 0x9e3779b1) >>> 0; return MORAK_LVL_MIN + ((h ^ (h >>> 15)) % (MORAK_LVL - MORAK_LVL_MIN + 1)); }
const MORAK_REGEN = 60;               // ХП/с вне боя
const MORAK_REACH = 4.4;
const MORAK_SWING = 1.5;
// Олег 15.10: супер-удар. Вместо рёва Морак взмывает на два своих роста и летит на лорда (до 30 м — лучнику не отсидеться),
// хлещет правой лапой справа, затем левой сверху: не увернулся (отбежал, прыгнул, уклонение) — минус треть жизни.
// Олег 15.10: в прыжке Морак вчетверо быстрее (полёт 0.85 / 4 с).
const SUPER_MIN = 8, SUPER_MAX = 30;  // м до лорда
const SUPER_H = 8.4;                  // высота прыжка: два роста Морака (~4.2)
const SUP_PREP = 0.3, SUP_FLY = 0.85 / 4, SUP_R = 0.25, SUP_L = 0.45, SUP_END = 0.45;   // с: присел → полёт → правой → левой → отход
const SUP_HIT = SUP_PREP + SUP_FLY + SUP_R + SUP_L * 0.56;
const SUP_CD = 7;                     // с между супер-ударами (+ до 5 случайно)
// Олег 22.10: Мораки от 30 ур. плюются кислотой на 7–22 м: замах головой, зелёный сгусток летит дугой в то место, где стоял лорд; отошёл или прыгнул — мимо, на земле шипит лужа
const SPIT_LVL = 30, SPIT_MIN = 7, SPIT_MAX = 22, SPIT_PREP = 0.55, SPIT_END = 0.4, SPIT_SPEED = 24, SPIT_R = 1.8, SPIT_K = 0.7, SPIT_CD = 4;
const SPIT_HIT = 1.0;  // Олег 24.10: попадание — только если сгусток упал почти под ноги (было SPIT_R 1.8 м: отошёл на шаг, кислота мимо, а жизнь снята)
const SPIT_HP = 0.3;   // Олег 24.10: попадание кислотой снимает 30% жизни лорда (было atk×0.7 через защиту — слабого лорда убивало с одного плевка)
const WALK = 2.4, RUN = 21, RUN_NIGHT = 23;       // Олег 15.10: вдвое быстрее (было 10.5 / 11.5); герой бежит 8.5, с ускорением 13.6
const WANDER_R = 24;                  // ночью бродит не дальше от дерева
const MORAK_RESPAWN = 10 * 60;        // с
const ACT_R = 330;                    // дальше от лорда Морак не считается
const SHOW_R = [150, 190, 230, 320][Q_LEVEL] ?? 190;
const POOL = [3, 4, 6, 8][Q_LEVEL] ?? 4;
const SEEN_R = 90;                    // лорд подошёл к дереву ближе — оно «обнаружено» и отмечается на карте
const SEEN_KEY = 'surv:kw-morak-seen';
const HIDE_T = 7;                     // с — столько Морак отсиживается на дереве после нападения зверей

export type MobTrick = 'leap' | 'land' | 'swing' | 'swingR' | 'swingL' | 'smash' | 'miss' | 'grab' | 'shake' | 'throw' | 'slam';
export interface MorakTree { kg?: boolean;   /* LVL42-2311: дерево на Кагуне */ dir: pc.Vec3; sc: number; isle?: boolean }
export interface MorakHost {
  app: pc.AppBase;
  R: number;
  heroDir(): pc.Vec3;
  heroPos(): pc.Vec3;
  heroSafe(): boolean;
  /** Дрон 08.11: с до воскрешения монстра у точки d (материки — 15 мин, Кагун — s как было). */
  resp?(d: pc.Vec3, s: number): number;
  heroDef(): number;
  mobK?(): number;   // Дрон 17.10 (2): множитель урона по лорду от оружия в руках
  heroJumping(): boolean;
  heroCrouch(): boolean;
  /** Герой только что атаковал (выстрел/взмах) — это тоже движение. */
  heroActing(): boolean;
  isNight(): boolean;
  /** NIGHT-MOB 08.12 (Дрон): днём здесь монстра нет (Бор, Нива, Кряж). */
  dayOff?(d: pc.Vec3): boolean;
  hurtHero(dmg: number, why: string): void;
  /** Олег 15.10: полный запас жизни лорда — супер-удар Морака снимает его треть. */
  heroMaxHp?(): number;
  /** Олег 15.10: Люмин держит лорда в лапах — ставит его в точку p каждый кадр; null — отпустил. false — схватить нельзя (верхом, на судне, спит). */
  holdHero?(p: pc.Vec3 | null): boolean;
  thorns?(hit: (atk: number) => unknown): void;
  /** Дрон 04.10: лошадь лорда (null — нет/под седлом/ранена) — моб, которого она ударила, переагривается на неё. */
  horsePos(): pc.Vec3 | null;
  hurtHorse(atk: number): void;
  dmg(atk: number, def: number): { dmg: number; crit: boolean };
  floatText(p: pc.Vec3, txt: string, color: string, big: boolean): void;
  /** Олег 13.10: куда пришёлся удар по монстру — там вспышка и брызги (кровь / костяная крошка / нефть). */
  hitAt?(p: pc.Vec3, kind?: 'flesh' | 'bone' | 'oil' | 'glow'): void;
  /** Монстр ошеломлён серией ударов — тяжёлый хруст. */
  dazed?(): void;
  tag(key: string, p: pc.Vec3, html: string): void;
  hpBar(hp: number, max: number, color: string): string;
  toast(msg: string): void;
  /** Дрон 10.10: монстр убит лордом — опыт облику и питомцам. */
  killXp(lvl: number, hp: number, elite?: boolean, rewK?: number): void;   // RARE-SKILL 10.12: rewK — множитель опыта (редкий медведь)
  /** Умение «Тихий шаг»: множитель дальности, с которой монстр замечает лорда. */
  sightMul?(): number;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  tilt?(e: pc.Entity, dir: pc.Vec3, fwd: pc.Vec3, half?: number): pc.Vec3;   // MOB-TILT: «вверх» зверя по склону
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  isOcean(d: pc.Vec3): boolean;
  onPlot?(d: pc.Vec3): boolean;   // Дрон 17.10 (5): точка на участке игрока
  /** Высота земли над шаром (скалы, руины). */
  ground(d: pc.Vec3): number;
  mapMode(): boolean;
  reward(crown: number, src?: string): number;   // MOB-RARE 10.12: src — источник добычи для сервера (по умолчанию env)
  /** Олег 04.10: взмах Морака задевает ночных зверей (волков/оленей) перед ним. */
  hitBeasts(p: pc.Vec3, fwd: pc.Vec3, reach: number, atk: number): void;
  /** Общий монстр (Дрон 10.10 (4)): урон уходит на сервер, награду лучшему по урону выдаст give. false — считаем по-старому. */
  mobHit(key: string, dmg: number, max: number, kill: boolean, give: (n: number) => void): boolean;
  /** Олег 14.10: белая вспышка на модели от удара. */
  flash?(e: pc.Entity | null | undefined, crit?: boolean): void;
  /** Олег 15.10: трюк монстра (прыжок, приземление, замах, хват, тряска, бросок) — звук из паков и эффект в точке p; g — громкость по расстоянию до лорда; glow — Люмин (синие эффекты). */
  trick?(kind: MobTrick, p: pc.Vec3, g: number, fwd: pc.Vec3, glow?: boolean): void;
  /** Олег 14.10: монстра ведёт другой игрок — где он у него (null — веду сам). */
  netGet?(key: string): NetMob | null;
  /** Монстр в бою/бродит у меня — шлю его положение остальным. */
  netPut?(key: string, dir: pc.Vec3, fwd: pc.Vec3, mode: string, speed: number, lift?: number): void;
}
/** Олег 14.10: общий монстр глазами ведущего игрока (с сервера). */
export interface NetMob { d: pc.Vec3; f: pc.Vec3; mo: string; sp: number; lift: number; at: number; age?: number; vel?: pc.Vec3 | null }   // SYNC-2512: age — сколько точка пролежала на сервере, с; vel — скорость по двум последним точкам (для предсказания)
/** SYNC-2512: общий зверь глазами applyMobs. max — полные жизни; resp — через сколько секунд после смерти он встаёт на этом устройстве. */
export interface MobNet { alive(): boolean; hp(): number; max(): number; resp(): number; setHp(n: number): void; kill(ago?: number): void; give(n: number): void }
/** Плавно подвести направление к присланному; далеко (> 25 м) — сразу. */
export function netLerp(cur: pc.Vec3, to: pc.Vec3, k: number, R: number): void {
  if (cur.dot(to) < Math.cos(25 / R)) cur.copy(to); else cur.lerp(cur, to, k).normalize();
}
export function netFwd(cur: pc.Vec3, to: pc.Vec3, dir: pc.Vec3, k: number): void {
  cur.lerp(cur, to, k);
  cur.sub(dir.clone().mulScalar(cur.dot(dir)));
  if (cur.lengthSq() > 1e-8) cur.normalize(); else cur.copy(to);
}
/** Ночной зверь (волк/олень), напавший на Морака. */
export interface BeastFoe { pos(): pc.Vec3; alive(): boolean }
/** Морак как цель зверя: hiding — сидит/лезет на дерево (звери уходят); busy — дерётся с лордом (не убегает, отвечает). */
export interface MorakPrey { pos(): pc.Vec3; alive(): boolean; hiding(): boolean; busy(): boolean; threaten(b: BeastFoe): void; hit(atk: number, b: BeastFoe): void }

type Mode = 'perch' | 'leap' | 'scream' | 'chase' | 'attack' | 'pounce' | 'spit' | 'listen' | 'return' | 'climb' | 'wander' | 'dead';
const MODES: Mode[] = ['perch', 'leap', 'scream', 'chase', 'attack', 'pounce', 'spit', 'listen', 'return', 'climb', 'wander'];
const NET_FIGHT = ['chase', 'attack', 'scream', 'leap', 'pounce', 'spit'], OWN_MS = 8000;   // SYNC-2512 (MOB-OWN): как у волков и медведей
interface Morak {
  dmgMine?: number; dmgBeast?: number;   // Дрон 10.10: кто нанёс больше урона — тому награда и опыт
  lvl: number; max: number; atk: number; crown: number;   // Олег 15.10: свой уровень, жизни, удар, золото
  kg?: boolean;              // POUNCE-2411: Морак Кагуна (удар в прыжке не ослаблен)
  i: number; tree: pc.Vec3; sc: number;
  dir: pc.Vec3; fwd: pc.Vec3; mode: Mode; hp: number;
  t: number;                 // время в текущем режиме
  from: pc.Vec3; to: pc.Vec3;   // прыжок: откуда → куда (направления)
  lift: number;              // высота над землёй (на дереве / в прыжке)
  speed: number;
  swingT: number; hitDone: boolean; recT: number;
  stillT: number; rage: number; calm: number;
  goal: pc.Vec3 | null; waitT: number;
  respawnAt: number; hitAt: number;
  slot: number; near: boolean;
  mineT?: number;            // SYNC-2512 (MOB-OWN): когда по нему последний раз бил мой лорд или питомец
  foe: 'hero' | 'horse' | 'beast';     // кого бьёт (лошадь — если она его ударила; зверь — если укусил в общей драке)
  bf: BeastFoe | null;
  petAt?: number;            // когда его последний раз била лошадь (Дрон 07.11)
  hideT: number;             // с — прячется от зверей на дереве
  evade?: boolean;           // Дрон 14.10: убежал за поводок — возвращается к дереву, урон не получает
  // Олег 12.10 «страшные и непредсказуемые»: то бежит в рост, то на четвереньках зигзагом; замирает и срывается; удары разные
  crawl?: boolean; gaitT?: number; pauseT?: number; burstT?: number; style?: number; weave?: number;
  // Олег 13.10: отдача удара — отшатнулся (flinch), ошеломлён серией ударов (stun, копится в poise); roarCd — пауза между рёвом в рост
  flinch?: number; stun?: number; poise?: number; roarCd?: number;
  superCd?: number;          // Олег 15.10: пауза до следующего супер-удара
  spitCd?: number;           // Олег 22.10: пауза до следующего плевка
  fxN?: number;              // Олег 15.10: сколько трюков текущего режима уже озвучено
  prey: MorakPrey | null;
}
interface Glob { e: pc.Entity; a: pc.Vec3; b: pc.Vec3; t: number; T: number; h: number; atk: number; m: Morak; pud?: boolean; spr?: boolean; mat?: pc.StandardMaterial; rot?: number }
interface Slot { holder: pc.Entity; model: pc.Entity; rig: MorakRig; owner: number }

const _q = new pc.Quat();
function rotAbout(v: pc.Vec3, axis: pc.Vec3, rad: number): pc.Vec3 { _q.setFromAxisAngle(axis, rad * pc.math.RAD_TO_DEG); return _q.transformVector(v, new pc.Vec3()); }

/** Визг Морака: синтез (шум + падающий тон), без файла. Уважает surv:sfx / surv:vol. */
class MorakVoice {
  private ctx: AudioContext | null = null;
  private last = 0;
  private unlock = (): void => { if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined); };
  constructor() { window.addEventListener('pointerdown', this.unlock); }
  play(gain: number): void {
    if (gain <= 0.02 || document.hidden || Date.now() - this.last < 1500) return;
    let on = true, vol = 0.5;
    try {
      on = localStorage.getItem('surv:sfx') !== '0';
      vol = Math.max(0, Math.min(1, parseFloat(localStorage.getItem('surv:vol') ?? '0.5') || 0.5));
    } catch { /* */ }
    if (!on) return;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try { this.ctx = new Ctor(); } catch { return; }
    }
    const ctx = this.ctx;
    if (ctx.state !== 'running') { void ctx.resume().catch(() => undefined); return; }
    this.last = Date.now();
    const now = ctx.currentTime, dur = 1.25;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(Math.min(1, gain) * vol * 0.55, now + 0.06);
    out.gain.setValueAtTime(Math.min(1, gain) * vol * 0.5, now + dur * 0.55);
    out.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    out.connect(ctx.destination);
    // два расстроенных «голоса» с дрожью — сиплый визг
    for (const [f0, f1, type] of [[1450, 520, 'sawtooth'], [1530, 610, 'square']] as const) {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0 * 0.6, now);
      o.frequency.exponentialRampToValueAtTime(f0, now + 0.12);
      o.frequency.exponentialRampToValueAtTime(f1, now + dur);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 31;
      const lg = ctx.createGain(); lg.gain.value = 90;
      lfo.connect(lg); lg.connect(o.frequency);
      const g = ctx.createGain(); g.gain.value = 0.16;
      o.connect(g); g.connect(out);
      o.start(now); o.stop(now + dur); lfo.start(now); lfo.stop(now + dur);
    }
    const n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(2600, now); bp.frequency.exponentialRampToValueAtTime(900, now + dur);
    src.connect(bp); bp.connect(out);
    src.start(now);
  }
  destroy(): void {
    window.removeEventListener('pointerdown', this.unlock);
    if (this.ctx) { void this.ctx.close().catch(() => { /* */ }); this.ctx = null; }
  }
}

export class Moraks {
  private list: Morak[] = [];
  private near: Morak[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private loading = false;
  private scanT = 0;
  private prevHero = new pc.Vec3();
  private heroMoveT = 9;              // с — сколько герой уже не двигается
  private voice: MorakVoice | null = null;
  private leapSnd: WolfHowl | null = null;   // Олег 04.10: сэмпл, когда Морак выпрыгивает на лорда
  private leapSndAt = 0;
  private destroyed = false;
  private seen = new Set<number>();   // индексы обнаруженных деревьев (хранятся на устройстве)
  private globs: Glob[] = [];         // Олег 22.10: летящие плевки и лужи кислоты
  private acidMat: pc.StandardMaterial | null = null;
  private acidTex = new Map<string, pc.Texture | 'loading'>();   // Олег 24.10: сгусток и лужа нарисованы в Gemini (assets/vfx/acid_*.webp)

  constructor(private host: MorakHost, trees: MorakTree[]) {
    trees.forEach((tr, i) => {
      const dir = tr.dir.clone().normalize();
      const lvl0 = morakLvl(i), lvl = tr.kg ? MORAK_LVL_SET : morakLvlMain(i) /* MLVL-2811 */, k = lvl / MORAK_LVL, max = Math.round(MORAK_HP * k * 2 * (lvl >= 60 && !tr.isle ? 3 : 1));   // Дрон 17.10 (3): жизни ×2   // Дрон 15.11: 60+ ур. на материке ещё ×3
      this.list.push({ i, lvl, max, atk: Math.round(MORAK_ATK * k), crown: mobCrown(tr.kg ? lvl0 : lvl) /* MLVL-2811: награда по уровню */, kg: !!tr.kg, tree: dir, sc: tr.sc, dir: dir.clone(), fwd: this.anyTangent(dir), mode: 'perch', hp: max, t: 0,
        from: dir.clone(), to: dir.clone(), lift: PERCH_H * tr.sc, speed: 0, swingT: 0, hitDone: false, recT: 0,
        stillT: 0, rage: 0, calm: 0, goal: null, waitT: (i * 7.3) % 9, respawnAt: 0, hitAt: 0, slot: -1, near: false, foe: 'hero', bf: null, hideT: 0, prey: null });
    });
    this.prevHero.copy(host.heroPos());
    try { this.voice = new MorakVoice(); } catch { this.voice = null; }
    try { this.leapSnd = new WolfHowl('assets/sounds/morak-leap.mp3', 0.06); } catch { this.leapSnd = null; }
    try {
      const a = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]') as unknown;
      if (Array.isArray(a)) for (const i of a) if (Number.isInteger(i) && i >= 0 && i < this.list.length) this.seen.add(i as number);
    } catch { /* */ }
  }

  /** Олег 04.10: деревья Мораков, которые лорд уже обнаружил, — метки на карте мира. */
  seenTrees(): pc.Vec3[] { const out: pc.Vec3[] = []; for (const i of this.seen) out.push(this.list[i]!.tree); return out; }

  // ——— Олег 04.10: ночью звери и Мораки дерутся, если пересеклись ———
  /** Ближайший Морак на земле рядом с точкой — добыча для волка/оленя. */
  prey(p: pc.Vec3, maxD: number): MorakPrey | null {
    let best: Morak | null = null, bd = maxD;
    for (const m of this.near) {
      if (m.mode === 'dead' || m.mode === 'perch' || m.mode === 'climb' || m.mode === 'leap' || !this.shown(m)) continue;
      const d = this.pos(m).distance(p);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return m.prey ??= {
      pos: () => this.pos(m),
      alive: () => m.mode !== 'dead' && m.near && this.shown(m),
      hiding: () => m.mode === 'perch' || m.mode === 'climb',
      busy: () => this.fighting(m) || m.mode === 'listen',
      threaten: () => { if (m.mode === 'wander' || m.mode === 'return') this.hide(m); },
      hit: (atk, b) => {
        if (m.mode === 'dead' || m.evade) return;
        const H = this.host, r = H.dmg(atk, MORAK_DEF);
        m.hp -= r.dmg; m.hitAt = Date.now(); m.dmgBeast = (m.dmgBeast ?? 0) + r.dmg;
        H.floatText(this.pos(m, MORAK_H + 0.6), `${r.dmg}${r.crit ? '!' : ''}`, '#9fd8ff', r.crit);
        if (m.hp <= 0) { this.set(m, 'dead'); m.hp = 0; m.lift = 0; m.respawnAt = Date.now() + (H.resp?.(m.tree, MORAK_RESPAWN) ?? MORAK_RESPAWN) * 1000; return; }   // загрызли звери — без награды
        // напал на лорда вместе со зверями — не убегает: огрызается на укусившего и возвращается к лорду
        if (this.fighting(m) || m.mode === 'listen') {
          if (m.foe === 'hero' && (m.mode === 'chase' || m.mode === 'listen')) { m.foe = 'beast'; m.bf = b; if (m.mode === 'listen') this.set(m, 'chase'); }
        } else this.hide(m);
      },
    };
  }
  /** Звери напали, а лорда рядом нет — Морак бежит к дереву и отсиживается на нём. */
  private hide(m: Morak): void {
    m.hideT = HIDE_T;
    if (m.mode === 'wander') { this.set(m, 'return'); m.goal = null; }
  }

  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.host.R; }
  private varc(a: pc.Vec3, b: pc.Vec3): number { return viewArc((x, y) => this.arc(x, y), a, b); }   // до лорда или воробья
  private anyTangent(d: pc.Vec3): pc.Vec3 { return new pc.Vec3().cross(d, Math.abs(d.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(); }
  private tangentTo(from: pc.Vec3, to: pc.Vec3): pc.Vec3 | null {
    const v = to.clone().sub(from);
    v.sub(from.clone().mulScalar(v.dot(from)));
    return v.lengthSq() < 1e-12 ? null : v.normalize();
  }
  private pos(m: Morak, lift = 0): pc.Vec3 { return m.dir.clone().mulScalar(this.host.R + this.host.ground(m.dir) + m.lift + lift); }
  private shown(m: Morak): boolean { return m.slot >= 0 && this.pool[m.slot]!.holder.enabled; }
  private fighting(m: Morak): boolean { return m.mode === 'chase' || m.mode === 'attack' || m.mode === 'scream' || m.mode === 'leap' || m.mode === 'pounce' || m.mode === 'spit'; }

  /** Шаг по шару к точке; в воду и на отвесную скалу не лезет. true — сдвинулся. */
  private step(m: Morak, goal: pc.Vec3, speed: number, dt: number): boolean {
    const want = this.tangentTo(m.dir, goal);
    if (!want) return false;
    const R = this.host.R, st = speed * dt, g0 = this.host.ground(m.dir);
    for (const defl of [0, 0.6, -0.6, 1.2, -1.2]) {
      const md = defl ? rotAbout(want, m.dir, defl) : want;
      const cand = m.dir.clone().add(md.clone().mulScalar(st / R)).normalize();
      if (this.host.ground(cand) - g0 > 0.4 + st * 1.6 || this.host.isOcean(cand)) continue;
      m.dir = cand;
      const f = md.clone().sub(cand.clone().mulScalar(md.dot(cand)));
      if (f.lengthSq() > 1e-8) m.fwd.lerp(m.fwd, f.normalize(), Math.min(1, dt * 6)).normalize();
      return true;
    }
    return false;
  }
  private face(m: Morak, p: pc.Vec3, dt: number): void {
    const f = this.tangentTo(m.dir, p.clone().normalize());
    if (f) m.fwd.lerp(m.fwd, f, Math.min(1, dt * 7)).normalize();
  }
  private set(m: Morak, mode: Mode): void { m.mode = mode; m.t = 0; m.speed = 0; m.fxN = 0; if (mode !== 'return') m.evade = false; if (mode === 'return' || mode === 'dead' || mode === 'perch') { m.foe = 'hero'; m.bf = null; } }

  // ——— бой: попадания героя ———
  /** Ближайший Морак на земле — для автонаводки героя. */
  aimPoint(from: pc.Vec3, maxSq: number): pc.Vec3 | null {
    let best: pc.Vec3 | null = null, bd = maxSq;
    for (const m of this.near) {
      if (m.mode === 'dead' || m.mode === 'perch' || !this.shown(m)) continue;
      const p = this.pos(m, MORAK_H * 0.5), d = p.clone().sub(from).lengthSq();
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  /** Бой с Мораком идёт (герой бил его последние секунды) — автоатака не прекращается. Просто погоня автоатаку
   *  не включает: иначе герой не сможет замереть, а выстрел — тоже движение. */
  /** Дрон 08.11: кто сейчас бьётся с лордом — для боя без лорда (закрыл игру в бою). */
  fightSnap(): { lvl: number; hp: number; max: number; atk: number; def: number; boss?: number }[] {
    return this.near.filter((m) => m.rage > 0 && (m.mode === 'chase' || m.mode === 'attack') && this.shown(m) && m.hp > 0 && this.arc(m.dir, this.host.heroDir()) < 60).map((m) => ({ lvl: m.lvl, hp: Math.round(m.hp), max: m.max, atk: m.atk, def: MORAK_DEF }));
  }
  engaged(): boolean {
    for (const m of this.near) if (m.rage > 0 && (m.mode === 'chase' || m.mode === 'attack') && this.shown(m) && this.arc(m.dir, this.host.heroDir()) < 60) return true;
    return false;
  }
  meleeHit(hp: pc.Vec3, f: pc.Vec3, atk: number, reach: number): void {
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      const d = this.pos(m).sub(hp);
      const dl = d.length();
      if (dl > reach + 1.2) continue;
      if (dl > 1.6 && d.mulScalar(1 / dl).dot(f) < 0.1) continue;
      this.takeHit(m, atk);
    }
  }
  arrowHit(p: pc.Vec3, atk: number): boolean {
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      const base = this.pos(m), up = m.dir;
      const v = p.clone().sub(base), h = Math.max(0.4, Math.min(MORAK_H, v.dot(up)));
      if (v.sub(up.clone().mulScalar(h)).lengthSq() > 1.5 * 1.5) continue;
      this.takeHit(m, atk);
      return true;
    }
    return false;
  }
  // Олег 14.10: награда делится поровну на всех, кто бил (n — сколько их)
  private give(m: Morak, n = 1): void { const H = this.host; n = Math.max(1, n); H.toast('☠️ ' + t('k.morak_down', { n: String(H.reward(Math.round(m.crown / n))) }) + (n > 1 ? ' · 👥 ' + n : '')); H.killXp(m.lvl, m.max); }
  /** Морак как общий монстр: сервер правит его жизни и называет убитым (Дрон 10.10 (4)). ago — сколько секунд уже лежит. */
  net(i: number): MobNet | null {
    const m = this.list.find((x) => x.i === i);
    return !m ? null : { alive: () => m.mode !== 'dead', hp: () => m.hp, max: () => m.max, resp: () => this.host.resp?.(m.tree, MORAK_RESPAWN) ?? MORAK_RESPAWN, setHp: (n) => { m.hp = n; },
      kill: (ago = 0) => { this.set(m, 'dead'); m.hp = 0; m.lift = 0; m.t = ago; m.respawnAt = Date.now() + ((this.host.resp?.(m.tree, MORAK_RESPAWN) ?? MORAK_RESPAWN) - ago) * 1000; }, give: (n) => this.give(m, n) };
  }
  /** Олег 14.10: Морака ведёт другой игрок — повторяем его движения, свой ИИ молчит (бьёт он того, кого ведёт). */
  private puppet(m: Morak, ns: NetMob, dt: number): void {
    const k = Math.min(1, dt * 8);
    netLerp(m.dir, ns.d, k, this.host.R);
    netFwd(m.fwd, ns.f, m.dir, k);
    m.lift += (ns.lift - m.lift) * k;
    const mo = (MODES.includes(ns.mo as Mode) ? ns.mo : 'chase') as Mode;
    if (m.mode !== mo) { m.mode = mo; m.t = 0; m.swingT = 0; m.hitDone = false; }
    m.t += dt; if (mo === 'attack') m.swingT += dt;
    m.speed = ns.sp; m.stun = 0; m.pauseT = 0;
    m.flinch = Math.max(0, (m.flinch ?? 0) - dt);
  }
  private takeHit(m: Morak, atk: number, quiet = false, horse = false): { dmg: number; kill: boolean } {
    const H = this.host;
    if (m.evade) { H.floatText(this.pos(m, MORAK_H + 0.6), t('k.evade'), '#cfd8e6', false); return { dmg: 0, kill: false }; }   // Дрон 14.10
    const r = H.dmg(atk, MORAK_DEF);
    m.hp -= r.dmg; m.hitAt = Date.now(); m.dmgMine = (m.dmgMine ?? 0) + r.dmg; m.mineT = performance.now();   // SYNC-2512 (MOB-OWN)
    if (m.slot >= 0) H.flash?.(this.pool[m.slot]?.holder, r.crit);
    H.floatText(this.pos(m, MORAK_H + 0.6), `${r.dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    H.hitAt?.(this.pos(m, MORAK_H * 0.55));
    const net = H.mobHit('m' + m.i, r.dmg, m.max, m.hp <= 0, (n) => this.give(m, n));
    if (m.hp <= 0) {
      this.set(m, 'dead'); m.hp = 0; m.lift = 0; m.respawnAt = Date.now() + (H.resp?.(m.tree, MORAK_RESPAWN) ?? MORAK_RESPAWN) * 1000;
      // общий монстр — награду лучшему по урону назовёт сервер; иначе: звери нанесли больше — награды и опыта нет
      if (!net && m.dmgMine >= (m.dmgBeast ?? 0)) this.give(m);
      return { dmg: r.dmg, kill: true };
    }
    // Дрон 07.11: бьёт питомца, а лорд бьёт его, питомец же его не бил 3 с — переключается на лорда
    if (horse) m.petAt = Date.now();
    else if (m.foe === 'horse' && Date.now() - (m.petAt ?? 0) > 3000) m.foe = 'hero';
    // Дрон 04.10: ударила лошадь — переагривается на неё (героя это не выдаёт)
    const hpos = horse ? H.horsePos() : null;
    if (hpos) {
      m.foe = 'horse'; m.rage = 6; m.calm = 0; m.stillT = 0;
      if (m.mode === 'perch') this.leap(m, hpos.normalize());
      else if (m.mode === 'listen' || m.mode === 'return' || m.mode === 'wander' || m.mode === 'climb') { m.lift = 0; this.set(m, 'chase'); }
      return { dmg: r.dmg, kill: false };
    }
    if (quiet) return { dmg: r.dmg, kill: false };       // удар лошади героя не выдаёт — замереть по-прежнему можно
    m.rage = 6; m.calm = 0;                              // ударили — знает, где герой, даже если тот замер
    if (m.mode === 'chase' || m.mode === 'attack' || m.mode === 'scream') this.recoil(m, r.crit);
    if (m.mode === 'perch') this.leap(m);
    else if (m.mode === 'listen' || m.mode === 'return' || m.mode === 'wander' || m.mode === 'climb') { m.lift = 0; this.set(m, 'chase'); }
    return { dmg: r.dmg, kill: false };
  }
  /** Олег 13.10: отдача удара — отшатнулся от лорда; серия ударов ошеломляет: шатается, замах сбит, сам не бьёт. */
  private recoil(m: Morak, crit: boolean): void {
    const H = this.host;
    m.poise = (m.poise ?? 0) + (crit ? 2 : 1);
    const daze = m.poise >= 4;
    const away = this.tangentTo(m.dir, H.heroDir());
    if (away) {
      const f = m.fwd.clone();
      this.step(m, m.dir.clone().sub(away.mulScalar(8 / H.R)).normalize(), daze ? 1.2 : crit ? 0.8 : 0.4, 1);
      m.fwd.copy(f);   // пятится, не отворачиваясь
    }
    m.flinch = 0.24;
    if (daze) {
      m.poise = 0; m.stun = 1.1; m.pauseT = 0;
      if (m.mode === 'attack') this.set(m, 'chase');
      H.floatText(this.pos(m, MORAK_H + 1.3), '💫', '#ffe9a0', false); H.dazed?.();
    }
  }
  /** Дрон 04.10: ближайший Морак, напавший на героя, — цель для лошади-защитницы. */
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean } } | null {
    const hp = this.host.heroPos();
    let best: Morak | null = null, bd = 45;
    for (const m of this.near) {
      if (!this.fighting(m) || !this.shown(m)) continue;
      const d = this.pos(m).distance(hp);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return { pos: () => this.pos(m), alive: () => this.fighting(m) && this.shown(m), hit: (atk, horse) => this.takeHit(m, atk, true, horse) };
  }
  /** Дрон 04.10: Мораки рядом — выбор тапом и цель лошади по команде «Атаковать» (onlyGround — без сидящих на дереве). */
  targets(onlyGround: boolean): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number }[] {
    const out = [];
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m) || (onlyGround && (m.mode === 'perch' || m.mode === 'climb'))) continue;
      out.push({ pos: () => this.pos(m), at: () => this.pos(m), alive: () => m.mode !== 'dead' && this.shown(m), hit: (atk: number, horse?: boolean) => this.takeHit(m, atk, false, horse), h: MORAK_H, r: 1.2 });
    }
    return out;
  }
  /** Герой пал — Мораки расходятся по деревьям. */
  heroLost(): void {
    for (const m of this.near) if (this.fighting(m) || m.mode === 'listen') { if (m.mode === 'leap' || m.mode === 'pounce') { if (m.mode === 'leap') m.dir = m.to.clone(); m.lift = 0; } this.set(m, 'return'); m.calm = CALM_T; m.rage = 0; }
    this.heroMoveT = 9;
    this.prevHero.copy(this.host.heroPos());
  }

  private leap(m: Morak, hd = this.host.heroDir()): void {
    const f = this.tangentTo(m.tree, hd) ?? this.anyTangent(m.tree);
    m.from = m.tree.clone();
    let to = m.tree.clone().add(f.clone().mulScalar(Math.min(11, Math.max(5, this.arc(m.tree, hd) - 4)) / this.host.R)).normalize();
    if (this.host.isOcean(to)) to = m.tree.clone().add(f.clone().mulScalar(2.5 / this.host.R)).normalize();
    m.to = to; m.fwd = f;
    this.set(m, 'leap');
    this.scream(m, true);
  }
  /** Олег 15.10: звук и эффект трюка (тише вдали от лорда). */
  private fx(m: Morak, kind: MobTrick, p = this.pos(m)): void {
    const g = Math.max(0, 1 - this.arc(m.dir, this.host.heroDir()) / 160);
    if (g > 0) this.host.trick?.(kind, p, g, m.fwd);
  }
  private scream(m: Morak, leap = false): void {
    const d = this.arc(m.dir, this.host.heroDir());
    const gain = Math.max(0, 1 - d / 190);
    if (leap && this.leapSnd) { if (Date.now() - this.leapSndAt > 1500) { this.leapSndAt = Date.now(); this.leapSnd.play(gain); } }
    else this.voice?.play(gain);
  }

  /** Олег 15.10: супер-удар — точка приземления у лорда, не дальше SUPER_MAX от места прыжка; в воду и за поводок не прыгает. */
  private pounceTo(m: Morak, hd: pc.Vec3): pc.Vec3 | null {
    const f = this.tangentTo(m.from, hd);
    if (!f) return null;
    const to = m.from.clone().add(f.mulScalar(Math.min(SUPER_MAX, Math.max(0, this.arc(m.from, hd) - 1.6)) / this.host.R)).normalize();
    return this.host.isOcean(to) || this.arc(m.tree, to) > LEASH ? null : to;
  }
  private pounce(m: Morak, hd: pc.Vec3): boolean {
    m.from = m.dir.clone();
    const to = this.pounceTo(m, hd);
    if (!to) return false;
    m.to = to; this.set(m, 'pounce'); m.pauseT = 0; m.superCd = SUP_CD + Math.random() * 5; m.roarCd = Math.max(m.roarCd ?? 0, 4); m.hitDone = false;
    this.scream(m, true);
    return true;
  }

  private loadModel(): void {
    if (this.loading) return;
    this.loading = true;
    void this.host.loadGlb(MORAK_URL).then((res) => { if (res && !this.destroyed) this.res = res; else this.loading = false; });
  }
  private makeSlot(): Slot | null {
    if (!this.res) return null;
    const m = this.res.instantiateRenderEntity({ castShadows: Q_LEVEL >= 2, receiveShadows: false });
    m.setLocalScale(MORAK_SC, MORAK_SC, MORAK_SC);
    // свой же рисунок слабо светится мертвенно-бледным — ночью силуэт читается
    for (const c of m.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
      const mt = (mi.material as pc.StandardMaterial).clone();
      mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(0.75, 0.85, 0.8); mt.emissiveIntensity = 0.28;
      mt.useMetalness = false; mt.specular = new pc.Color(0, 0, 0); mt.gloss = 0;
      mt.update();
      mi.material = mt;
    }
    const holder = new pc.Entity('kw-morak', this.host.app);
    holder.addChild(m);
    this.host.app.root.addChild(holder);
    holder.enabled = false;
    const rig = new MorakRig(m);
    return { holder, model: m, rig, owner: -1 };
  }

  /** Кто рядом с лордом и кому из них достанется модель (ближайшим; активные — в первую очередь). */
  private scan(hd: pc.Vec3): void {
    const near: Morak[] = [];
    for (const m of this.list) {
      const was = m.near;
      m.near = this.varc(m.tree, hd) < ACT_R && !this.host.onPlot?.(m.tree) && !(this.host.dayOff?.(m.tree) && !this.fighting(m));   // NIGHT-MOB 08.12: днём на трёх материках Морака нет (бой доводим)
      //    // Дрон 17.10 (5): дерево на участке — Морака нет
      if (m.near) near.push(m);
      else if (was) {
        // лорд ушёл — Морак снова на дереве
        if (m.mode !== 'dead') { m.mode = 'perch'; m.dir = m.tree.clone(); m.lift = PERCH_H * m.sc; m.hp = m.max; m.dmgMine = 0; m.dmgBeast = 0; m.rage = 0; m.speed = 0; m.foe = 'hero'; m.bf = null; m.hideT = 0; }
        if (m.slot >= 0) { const sl = this.pool[m.slot]!; sl.owner = -1; sl.holder.enabled = false; m.slot = -1; }
      }
    }
    this.near = near;
    if (!near.length) return;
    const cosSeen = Math.cos(SEEN_R / this.host.R);
    let fresh = false;
    for (const m of near) if (!this.seen.has(m.i) && m.tree.dot(hd) > cosSeen) { this.seen.add(m.i); fresh = true; }
    if (fresh) { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...this.seen])); } catch { /* */ } }
    if (!this.res) { this.loadModel(); return; }
    const score = (m: Morak): number => this.varc(m.dir, hd) - (m.mode !== 'perch' && m.mode !== 'dead' ? 400 : 0);
    const want = near.filter((m) => this.varc(m.dir, hd) < SHOW_R && !(m.mode === 'dead' && m.t > 25)).sort((a, b) => score(a) - score(b)).slice(0, POOL);
    for (const m of near) if (m.slot >= 0 && !want.includes(m)) { const sl = this.pool[m.slot]!; sl.owner = -1; sl.holder.enabled = false; m.slot = -1; }
    for (const m of want) {
      if (m.slot >= 0) continue;
      let k = this.pool.findIndex((s) => s.owner < 0);
      if (k < 0 && this.pool.length < POOL) { const s = this.makeSlot(); if (s) { this.pool.push(s); k = this.pool.length - 1; } }
      if (k < 0) continue;
      this.pool[k]!.owner = m.i; m.slot = k;
    }
  }

  update(dt: number): void {
    if (this.destroyed || !this.list.length) return;
    const H = this.host, hd = H.heroDir(), hp = H.heroPos();
    // движение героя: скорость по смещению за кадр (телепорт/возрождение не считаем)
    const mv = hp.distance(this.prevHero);
    this.prevHero.copy(hp);
    const moving = dt > 0 && mv / dt > 1.0 && mv < 12;
    if (moving || H.heroActing()) this.heroMoveT = 0; else this.heroMoveT += dt;
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.5; this.scan(hd); }
    if (this.globs.length) this.flyGlobs(dt, hp);
    if (!this.near.length) return;
    const night = H.isNight(), safe = H.heroSafe(), crouch = H.heroCrouch();
    const map = H.mapMode();
    for (const m of this.near) {
      // Олег 14.10: монстр общий — в бою его ведёт один игрок, остальные видят его там же
      const key = 'm' + m.i;
      let ns = m.mode !== 'dead' ? H.netGet?.(key) ?? null : null;
      if (ns && this.arc(ns.d, m.tree) > LEASH + 80) ns = null;   // Олег 15.10: чужой Морак далеко от этого дерева — не наш, не уводим
      if (ns && !NET_FIGHT.includes(ns.mo) && m.mineT && performance.now() - m.mineT < OWN_MS) ns = null;   // SYNC-2512 (MOB-OWN): я бью — ведущий без боя мой ИИ не перебивает
      if (ns) this.puppet(m, ns, dt);
      else {
        this.think(m, dt, hd, hp, night, safe, crouch);
        if (m.mode !== 'perch' && m.mode !== 'dead') H.netPut?.(key, m.dir, m.fwd, m.mode, m.speed, m.lift);
      }
      if (m.slot >= 0) this.draw(m, this.pool[m.slot]!, dt, map);
    }
  }

  private think(m: Morak, dt: number, hd: pc.Vec3, hp: pc.Vec3, night: boolean, safe: boolean, crouch: boolean): void {
    const H = this.host;
    m.t += dt;
    m.recT = Math.max(0, m.recT - dt); m.rage = Math.max(0, m.rage - dt); m.calm = Math.max(0, m.calm - dt);
    if (m.mode === 'dead') {
      if (Date.now() > m.respawnAt) { m.mode = 'perch'; m.t = 0; m.hp = m.max; m.dmgMine = 0; m.dmgBeast = 0; m.dir = m.tree.clone(); m.lift = PERCH_H * m.sc; }
      return;
    }
    m.flinch = Math.max(0, (m.flinch ?? 0) - dt); m.poise = Math.max(0, (m.poise ?? 0) - dt * 0.3); m.roarCd = Math.max(0, (m.roarCd ?? 0) - dt); m.superCd = Math.max(0, (m.superCd ?? 0) - dt); m.spitCd = Math.max(0, (m.spitCd ?? 0) - dt);
    if ((m.stun ?? 0) > 0) {
      m.stun! -= dt; m.speed = 0;
      // очнулся — встаёт в полный рост, руки в стороны, и ревёт на лорда
      if (m.stun! <= 0 && (m.mode === 'chase' || m.mode === 'attack')) { this.set(m, 'scream'); this.scream(m); m.roarCd = 9; }
      return;
    }
    // Дрон 04.10: переагрился на лошадь — гонится за ней и бьёт её, пока она в строю
    let onHorse = false;
    if (m.foe === 'horse') {
      const p = H.horsePos();
      if (p && this.fighting(m)) { onHorse = true; hd = p.normalize(); hp = hd.clone().mulScalar(H.R + H.ground(hd)); safe = false; }
      else m.foe = 'hero';
    }
    // Олег 04.10: в общей драке за лорда его укусил зверь — один взмах в ответ, потом снова к лорду
    m.hideT = Math.max(0, m.hideT - dt);
    let onBeast = false;
    if (m.foe === 'beast') {
      const b = m.bf, p = b && b.alive() && this.fighting(m) ? b.pos() : null;
      if (p && p.distance(this.pos(m)) < 14) { onBeast = true; hd = p.clone().normalize(); hp = p; safe = false; }
      else { m.foe = 'hero'; m.bf = null; }
    }
    const dHero = this.arc(m.dir, hd), dTree = this.arc(m.tree, hd);
    // чует движение: герой двигается (крадущегося — только вблизи) или только что ударил
    const felt = onHorse || onBeast || (!safe && this.heroMoveT < 0.15 && (!crouch || dHero < SNEAK_R * (H.sightMul?.() ?? 1) || H.heroActing()));
    const idle = m.mode === 'perch' || m.mode === 'wander' || m.mode === 'return' || m.mode === 'climb';
    if (idle && m.hp < m.max && Date.now() - m.hitAt > 5000) m.hp = Math.min(m.max, m.hp + MORAK_REGEN * dt);
    if (idle && felt && m.calm <= 0 && dTree < TRIGGER && this.shown(m)) {
      const hz = !onHorse && !onBeast ? H.horsePos() : null;   // Дрон 01.11: питомец ближе к дереву, чем лорд, — Морак бросается на питомца
      if (hz && this.arc(m.tree, hz.normalize()) < dTree) { m.foe = 'horse'; hd = hz; }
      if (m.mode === 'perch' || m.mode === 'climb') { m.dir = m.tree.clone(); m.lift = PERCH_H * m.sc; this.leap(m, hd); }
      else { this.set(m, 'scream'); this.scream(m); }
      m.stillT = 0;
      return;
    }
    switch (m.mode) {
      case 'perch': {
        // ночью слезает и бродит у дерева
        if (night && m.calm <= 0 && m.hideT <= 0) { m.waitT -= dt; if (m.waitT <= 0) { this.set(m, 'climb'); m.from = m.tree.clone(); m.to = m.tree.clone().add(m.fwd.clone().mulScalar(3 / H.R)).normalize(); m.goal = null; m.waitT = -1; } }
        break;
      }
      case 'leap': {
        // дуга с развилки на землю перед деревом
        const k = Math.min(1, m.t / (0.85 / 4));   // Олег 15.10: прыжок с дерева вчетверо быстрее
        m.dir.lerp(m.from, m.to, k).normalize();
        m.lift = PERCH_H * m.sc * (1 - k) + Math.sin(Math.PI * k) * 2.6;
        if (k >= 1) { m.lift = 0; this.set(m, 'scream'); }
        break;
      }
      case 'scream': {
        this.face(m, hp, dt);
        if (m.t > 1.1) { this.set(m, 'chase'); m.stillT = 0; }
        break;
      }
      case 'chase': {
        if (felt || m.rage > 0) m.stillT = 0; else m.stillT += dt;
        if (safe || this.arc(m.tree, m.dir) > LEASH || dHero > TRIGGER + 60) { const far = this.arc(m.tree, m.dir) > LEASH; this.set(m, 'return'); m.calm = CALM_T; m.evade = far; break; }
        if (m.stillT > LOSE_T) { this.set(m, 'listen'); break; }
        const d = this.pos(m).distance(hp);
        // повадка меняется каждые несколько секунд: в рост / на четвереньках; изредка замирает как вкопанный и срывается рывком
        m.gaitT = (m.gaitT ?? 0) - dt; m.burstT = Math.max(0, (m.burstT ?? 0) - dt);
        if (m.gaitT <= 0) {
          m.gaitT = 2.2 + Math.random() * 4.5; m.crawl = Math.random() < 0.5; m.weave = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random());
          if (d > 9 && d < 45 && m.rage <= 0 && Math.random() < 0.35) m.pauseT = 0.45 + Math.random() * 0.9;
          // Олег 13.10: посреди боя временами встаёт в рост, вскидывает руки и ревёт на лорда — пугает
          else if (!onHorse && !onBeast && d > 5 && d < 30 && (m.roarCd ?? 0) <= 0 && Math.random() < 0.45) {
            // Олег 15.10: издалека вместо рёва — супер-удар прыжком
            if (d >= SUPER_MIN && (m.superCd ?? 0) <= 0 && this.pounce(m, hd)) break;
            m.roarCd = 9 + Math.random() * 8; this.set(m, 'scream'); this.scream(m); break;
          }
        }
        // Олег 15.10: лорд держится в 8–30 м (лучник) — Морак сам срывается в супер-удар
        if (!onHorse && !onBeast && !safe && d >= SUPER_MIN && dHero <= SUPER_MAX && (m.superCd ?? 0) <= 0 && Math.random() < dt * 0.7 && this.pounce(m, hd)) break;
        // Олег 22.10: лорд в 7–22 м — плюёт кислотой
        if (!onHorse && !onBeast && !safe && m.lvl >= SPIT_LVL && d >= SPIT_MIN && d <= SPIT_MAX && (m.spitCd ?? 0) <= 0 && Math.random() < dt * 0.9) { this.set(m, 'spit'); m.spitCd = SPIT_CD + Math.random() * 3; m.hitDone = false; m.pauseT = 0; break; }
        if (d < MORAK_REACH && m.recT <= 0) { this.set(m, 'attack'); m.swingT = 0; m.hitDone = false; m.pauseT = 0; m.style = m.crawl ? 3 : Math.floor(Math.random() * 4); }
        else if ((m.pauseT ?? 0) > 0) { m.pauseT! -= dt; m.speed = 0; this.face(m, hp, dt); if (m.pauseT! <= 0) m.burstT = 1.3; }
        else if (d > MORAK_REACH - 1.4) {
          m.speed = m.recT > 0 ? WALK * 1.6 : (night ? RUN_NIGHT : RUN) * (m.crawl ? 1.1 : 1) * (m.burstT > 0 ? 1.3 : 1);
          // на четвереньках заходит дугой, а не по прямой — не угадать, с какой стороны выскочит
          let goal = hd;
          if (m.crawl && d > 7) { const sd = new pc.Vec3().cross(m.dir, hd); if (sd.lengthSq() > 1e-12) goal = hd.clone().add(sd.normalize().mulScalar(Math.sin(m.t * 1.9 + m.i) * (m.weave ?? 1) * Math.min(d, 16) * 0.55 / H.R)).normalize(); }
          if (!this.step(m, goal, m.speed, dt)) { m.speed = 0; this.face(m, hp, dt); }
        }
        else this.face(m, hp, dt);
        break;
      }
      case 'attack': {
        m.swingT += dt;
        this.face(m, hp, dt);
        const ph = m.swingT / MORAK_SWING;
        if (!m.fxN && ph >= 0.36) { m.fxN = 1; this.fx(m, 'swing', this.pos(m, MORAK_H * 0.6).add(m.fwd.clone().mulScalar(1.4))); }
        if (!m.hitDone && ph >= 0.56) {
          m.hitDone = true;
          if (night) H.hitBeasts(this.pos(m), m.fwd, MORAK_REACH, m.atk);
          const d = hp.clone().sub(this.pos(m)), dl = d.length();
          if (!onBeast && !safe && dl < MORAK_REACH + 1.4 && (dl < 2.2 || d.mulScalar(1 / dl).dot(m.fwd) > 0.2)) {
            const tp = hp.clone().add(hd.clone().mulScalar(2.4));
            if (onHorse) H.hurtHorse(m.atk);
            else if (H.heroJumping() || Math.random() < 0.08) H.floatText(tp, t('k.miss'), '#cfd8e6', false);
            else {
              const r = H.dmg(m.atk * (H.mobK?.() ?? 1), H.heroDef());
              H.floatText(tp, `-${r.dmg}`, '#ff5a4a', true);
              H.hurtHero(r.dmg, t('k.morak_won'));
              H.thorns?.((a) => this.takeHit(m, a));
            }
          }
        }
        if (ph >= 1) { this.set(m, 'chase'); m.recT = 0.6; if (m.foe === 'beast') { m.foe = 'hero'; m.bf = null; } }
        break;
      }
      case 'spit': {
        this.face(m, hp, dt);
        if (!m.hitDone && m.t >= SPIT_PREP) { m.hitDone = true; if (!safe) this.spit(m, hp); }
        if (m.t >= SPIT_PREP + SPIT_END) { this.set(m, 'chase'); m.recT = 0.3; }
        break;
      }
      case 'pounce': {
        // Олег 15.10: присел → взмыл на два роста и летит на лорда (до середины полёта доворачивает) → правой справа → левой сверху
        const ft = m.t - SUP_PREP, k = Math.max(0, Math.min(1, ft / SUP_FLY));
        // Олег 15.10: трюки со звуком и эффектами — взлёт с рёвом, грохот приземления, замах правой, замах левой сверху
        const n = m.fxN ?? 0, chest = (): pc.Vec3 => this.pos(m, MORAK_H * 0.6).add(m.fwd.clone().mulScalar(1.4));
        if (n === 0 && ft >= 0) { m.fxN = 1; this.fx(m, 'leap'); }
        else if (n === 1 && k >= 1) { m.fxN = 2; this.fx(m, 'land', this.pos(m)); }
        else if (n === 2 && m.t >= SUP_PREP + SUP_FLY + SUP_R * 0.4) { m.fxN = 3; this.fx(m, 'swingR', chest()); }
        else if (n === 3 && m.t >= SUP_PREP + SUP_FLY + SUP_R + SUP_L * 0.25) { m.fxN = 4; this.fx(m, 'swingL', chest()); }
        if (ft < 0) { m.lift = 0; this.face(m, hp, dt); break; }
        if (k < 0.55 && !safe) { const to = this.pounceTo(m, hd); if (to) m.to = to; }
        if (k < 1) {
          m.dir.lerp(m.from, m.to, k).normalize();
          m.lift = Math.sin(Math.PI * k) * SUPER_H;
          const f = this.tangentTo(m.dir, m.to); if (f) m.fwd.lerp(m.fwd, f, Math.min(1, dt * 10)).normalize();
          break;
        }
        m.lift = 0;
        this.face(m, hp, dt);
        if (!m.hitDone && m.t >= SUP_HIT) {
          m.hitDone = true;
          if (night) H.hitBeasts(this.pos(m), m.fwd, MORAK_REACH, m.atk * 2);
          const d = hp.clone().sub(this.pos(m)), dl = d.length();
          const tp = hp.clone().add(hd.clone().mulScalar(2.4));
          if (!safe && dl < MORAK_REACH + 1.4 && (dl < 2.2 || d.mulScalar(1 / dl).dot(m.fwd) > 0.1)) {
            if (H.heroJumping()) { H.floatText(tp, t('k.miss'), '#cfd8e6', false); this.fx(m, 'miss', hp); }
            else {
              const mx = H.heroMaxHp?.() ?? 0;
              const pk = m.kg ? 1 : 0.4;   // POUNCE-2411 (Дрон 24.11): вне Кагуна удар в прыжке слабее в 2,5 раза (2/15 жизней вместо 1/3)
              const dmg = mx > 0 ? Math.ceil(mx / 3 * pk * (H.mobK?.() ?? 1)) : H.dmg(m.atk * 3 * pk * (H.mobK?.() ?? 1), H.heroDef()).dmg;
              this.fx(m, 'smash', hp.clone().add(hd.clone().mulScalar(1.25)));
              H.floatText(tp, `-${dmg}`, '#ff3a2a', true);
              H.hurtHero(dmg, t('k.morak_won'));
              H.thorns?.((a) => this.takeHit(m, a));
            }
          } else { H.floatText(tp, t('k.miss'), '#cfd8e6', false); this.fx(m, 'miss', this.pos(m, MORAK_H * 0.6)); }
        }
        if (m.t >= SUP_HIT + SUP_L * 0.44 + SUP_END) { this.set(m, 'chase'); m.recT = 0.8; }
        break;
      }
      case 'listen': {
        // герой замер — Морак его не видит: стоит, вертит головой; дождался — уходит к дереву
        if (felt || m.rage > 0) { this.set(m, 'chase'); m.stillT = 0; break; }
        m.stillT += dt;
        m.fwd = rotAbout(m.fwd, m.dir, Math.sin(m.t * 1.3) * dt * 0.9).normalize();
        if (safe || m.stillT > (night ? STILL_T_NIGHT : STILL_T)) { this.set(m, 'return'); m.calm = CALM_T; }
        break;
      }
      case 'return': {
        if (this.arc(m.dir, m.tree) > 2.6) { m.speed = m.hideT > 0 ? RUN : WALK * 1.5; if (!this.step(m, m.tree, m.speed, dt)) { m.speed = 0; if (m.t > 40) m.dir = m.tree.clone(); } }
        else if (night && m.hideT <= 0) { this.set(m, 'wander'); m.goal = null; m.waitT = 1 + Math.random() * 3; }
        else { this.set(m, 'climb'); m.from = m.dir.clone(); m.to = m.tree.clone(); m.waitT = 1; }
        break;
      }
      case 'climb': {
        // waitT > 0 — лезет на дерево, иначе — слезает
        const up = m.waitT > 0, k = Math.min(1, m.t / 1.0);
        m.dir.lerp(m.from, m.to, k).normalize();
        m.lift = PERCH_H * m.sc * (up ? k : 1 - k);
        if (k >= 1) { if (up) { this.set(m, 'perch'); m.dir = m.tree.clone(); m.waitT = 4 + Math.random() * 10; } else { m.lift = 0; this.set(m, 'wander'); m.waitT = 0.5; } }
        break;
      }
      case 'wander': {
        if (!night) { this.set(m, 'return'); break; }
        if (m.waitT > 0) { m.waitT -= dt; break; }
        if (!m.goal) {
          const a = Math.random() * Math.PI * 2, r = (6 + Math.random() * (WANDER_R - 6)) / H.R;
          const e = this.anyTangent(m.tree), n = new pc.Vec3().cross(m.tree, e);
          m.goal = m.tree.clone().add(e.mulScalar(Math.cos(a) * r)).add(n.mulScalar(Math.sin(a) * r)).normalize();
          m.crawl = Math.random() < 0.4;      // ночью у дерева то бредёт, то ползёт
        }
        m.speed = WALK;
        if (this.arc(m.dir, m.goal) < 1.5 || !this.step(m, m.goal, WALK, dt) || m.t > 30) { m.goal = null; m.waitT = 1.5 + Math.random() * 5; m.speed = 0; m.t = 0; }
        break;
      }
    }
  }

  private draw(m: Morak, sl: Slot, dt: number, map: boolean): void {
    const H = this.host, h = sl.holder;
    const on = !map && !(m.mode === 'dead' && m.t > 25) && this.varc(m.dir, H.heroDir()) < SHOW_R + 20;
    if (h.enabled !== on) h.enabled = on;
    if (!on) return;
    const fall = m.mode === 'dead' ? Math.min(1, m.t / 0.8) : 0;
    const fe = fall * fall * (3 - 2 * fall);
    h.setPosition(this.pos(m, 0.25 * fe));
    H.orient(h, m.dir, 0, m.fwd);
    if (fe > 0) h.rotateLocal(-86 * fe, 0, 0);
    else if ((m.stun ?? 0) > 0) {   // ошеломлён: осел и шатается
      const tt = performance.now() / 1000, k = Math.min(1, m.stun! / 0.25);
      h.rotateLocal((8 + Math.sin(tt * 9) * 5) * k, Math.sin(tt * 12) * 15 * k, Math.sin(tt * 7.3) * 11 * k);
    } else if ((m.flinch ?? 0) > 0) h.rotateLocal(-24 * Math.min(1, m.flinch! / 0.2), 0, 0);              // отшатнулся
    else if (m.mode === 'spit') h.rotateLocal(m.t < SPIT_PREP ? -18 * (m.t / SPIT_PREP) : 22 * Math.max(0, 1 - (m.t - SPIT_PREP) / SPIT_END), 0, 0);   // Олег 22.10: откинулся и плюнул
    else if (m.mode === 'scream') h.rotateLocal(-14 * Math.sin(Math.PI * Math.min(1, m.t / 1.1)), 0, 0);   // ревёт: в рост, откинувшись назад
    const moving = m.mode === 'chase' || m.mode === 'return' || m.mode === 'wander';
    sl.rig.update(dt, moving ? m.speed : 0, {
      perch: m.mode === 'perch' || (m.mode === 'climb' && (m.waitT > 0 ? m.t > 0.55 : m.t < 0.3)),
      spread: m.mode === 'leap' || m.mode === 'scream' || m.mode === 'dead',
      air: m.mode === 'leap' || m.mode === 'dead' || (m.mode === 'pounce' && m.lift > 0.05),
      atk: m.mode === 'attack' ? Math.min(1, m.swingT / MORAK_SWING) : m.mode === 'pounce' ? this.pounceAtk(m.t) : 0,
      sniff: m.mode === 'listen' || (m.mode === 'chase' && (m.pauseT ?? 0) > 0) || (m.stun ?? 0) > 0,
      crawl: !!m.crawl && (m.mode === 'chase' || m.mode === 'wander' || m.mode === 'attack'),
      style: m.mode === 'pounce' ? (m.t < SUP_PREP + SUP_FLY + SUP_R ? 2 : 4) : m.style ?? 0,
    });
    qiGlow(h, 'morak', 0, m.mode !== 'dead');   // QI-LIT 18.12
    if (m.mode !== 'dead' && m.mode !== 'perch') {
      H.tag('morak' + m.slot, this.pos(m, MORAK_H + 0.9),
        qiTagHtml('morak', 0) + `<div style="font:900 14px system-ui,sans-serif;color:#d8e6dc;text-align:center;text-shadow:0 1px 3px #000,0 0 8px #10301c">👁 ${mobName(t('k.morak'), m.lvl, m)}</div>`
        + (m.hp < m.max || this.fighting(m) ? H.hpBar(m.hp, m.max, 'linear-gradient(90deg,#1d3a2a,#8fc7a0)') : ''));
    }
  }

  // ——— Олег 22.10: кислотный плевок ———
  private acid(): pc.StandardMaterial {
    if (this.acidMat) return this.acidMat;
    const mt = new pc.StandardMaterial();
    mt.diffuse = new pc.Color(0.35, 0.9, 0.1); mt.emissive = new pc.Color(0.45, 1, 0.15); mt.emissiveIntensity = 1.4;
    mt.opacity = 0.85; mt.blendType = pc.BLEND_NORMAL; mt.depthWrite = false; mt.useLighting = false;
    mt.update();
    return (this.acidMat = mt);
  }
  /** Олег 24.10: картинка кислоты из Gemini; null — ещё грузится (тогда плевок старым шаром). */
  private acidTx(name: 'acid_glob' | 'acid_splash'): pc.Texture | null {
    const url = `assets/vfx/${name}.webp`, t0 = this.acidTex.get(url);
    if (t0 && t0 !== 'loading') return t0;
    if (!t0) {
      this.acidTex.set(url, 'loading');
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (this.destroyed) return;
        const tx = new pc.Texture(this.host.app.graphicsDevice, { width: img.width, height: img.height, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
          minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
        tx.setSource(img);
        this.acidTex.set(url, tx);
      };
      img.onerror = () => this.acidTex.delete(url);
      img.src = url;
    }
    return null;
  }
  private acidSprMat(tx: pc.Texture): pc.StandardMaterial {
    const mt = new pc.StandardMaterial();
    mt.useLighting = false; mt.diffuse = new pc.Color(0, 0, 0);
    mt.emissive = new pc.Color(1, 1, 1); mt.emissiveMap = tx; mt.emissiveIntensity = 1.15;
    mt.opacityMap = tx; mt.opacityMapChannel = 'a';
    mt.blendType = pc.BLEND_NORMAL; mt.depthWrite = false; mt.cull = pc.CULLFACE_NONE;
    mt.update();
    return mt;
  }
  /** Плоскость сгустка лицом к камере, хвост капель — против полёта на экране. */
  private faceCam(g: Glob, from: pc.Vec3): void {
    const cam = this.host.app.root.findByName('kw-cam') as pc.Entity | null;
    if (!cam?.camera) return;
    const p = g.e.getPosition(), s0 = cam.camera.worldToScreen(from), s1 = cam.camera.worldToScreen(p);
    if ((s1.x - s0.x) ** 2 + (s1.y - s0.y) ** 2 > 0.25) g.rot = Math.atan2(s0.y - s1.y, s1.x - s0.x) * pc.math.RAD_TO_DEG - 45;   // на картинке летит вправо-вверх
    g.e.setRotation(cam.getRotation());
    g.e.rotateLocal(0, 0, g.rot ?? 0);
    g.e.rotateLocal(90, 0, 0);
  }
  private spit(m: Morak, hp: pc.Vec3): void {
    const a = this.pos(m, MORAK_H * 0.85).add(m.fwd.clone().mulScalar(0.9)), b = hp.clone(), dist = a.distance(b);
    const e = new pc.Entity('kw-acid');
    const tx = this.acidTx('acid_glob');
    this.acidTx('acid_splash');
    let mat: pc.StandardMaterial | undefined;
    if (tx) {
      mat = this.acidSprMat(tx);
      e.addComponent('render', { type: 'plane', castShadows: false, receiveShadows: false });
      e.render!.material = mat;
      e.setLocalScale(1.5, 1, 1.5);
    } else {
      e.addComponent('render', { type: 'sphere', castShadows: false, receiveShadows: false });
      e.render!.material = this.acid();
      e.setLocalScale(0.55, 0.55, 0.55);
    }
    e.setPosition(a);
    this.host.app.root.addChild(e);
    this.globs.push({ e, a, b, t: 0, T: Math.max(0.35, dist / SPIT_SPEED), h: 1.2 + dist * 0.12, atk: m.atk * SPIT_K, m, spr: !!tx, mat });
    this.fx(m, 'throw', a);
  }
  private flyGlobs(dt: number, hp: pc.Vec3): void {
    const H = this.host;
    for (let i = this.globs.length - 1; i >= 0; i--) {
      const g = this.globs[i]!;
      g.t += dt;
      if (g.pud) {   // лужа шипит и тает
        const k = 1 - g.t / 1.6;
        if (k <= 0) { this.dropGlob(g); this.globs.splice(i, 1); continue; }
        if (g.spr && g.mat) {   // Олег 24.10: лужа-картинка расплывается и гаснет
          const s = 3.2 * (1 + 0.15 * (1 - k));
          g.e.setLocalScale(s, 1, s);
          g.mat.opacity = Math.min(1, k * 1.6); g.mat.update();
        } else g.e.setLocalScale(2.6 * (0.6 + 0.4 * k), 0.05, 2.6 * (0.6 + 0.4 * k));
        continue;
      }
      const k = Math.min(1, g.t / g.T), up = g.b.clone().normalize();
      const was = g.e.getPosition().clone();
      g.e.setPosition(new pc.Vec3().lerp(g.a, g.b, k).add(up.mulScalar(Math.sin(Math.PI * k) * g.h)));
      if (g.spr) { this.faceCam(g, was); const w = 1.5 * (1 + 0.08 * Math.sin(g.t * 25)); g.e.setLocalScale(w, 1, w * (1 - 0.06 * Math.sin(g.t * 25))); }
      if (k < 1) continue;
      const tp = g.b.clone().add(H.heroDir().clone().mulScalar(2.4));   // Дрон 02.11: без clone плевок растягивал heroDir в 2,4 раза — onIsle() срабатывал где угодно и кидал домой
      if (!H.heroSafe() && hp.distance(g.b) < SPIT_HIT && !H.heroJumping()) {
        const mx = H.heroMaxHp?.() ?? 0;   // Олег 24.10: 30% жизни лорда (щит/оружие в руках — как у супер-удара)
        const dmg = mx > 0 ? Math.ceil(mx * SPIT_HP * (H.mobK?.() ?? 1)) : H.dmg(g.atk * (H.mobK?.() ?? 1), H.heroDef()).dmg;
        H.floatText(tp, `-${dmg} 🧪`, '#9bff4a', true);
        H.hurtHero(dmg, t('k.morak_won'));
      } else if (hp.distance(g.b) < SPIT_R * 3) H.floatText(tp, t('k.miss'), '#cfd8e6', false);
      // сгусток растекается лужей
      g.pud = true; g.t = 0;
      const sp = g.spr ? this.acidTx('acid_splash') : null;
      if (g.spr && sp && g.mat) {
        g.mat.emissiveMap = sp; g.mat.opacityMap = sp; g.mat.update();
        g.e.setPosition(g.b.clone().add(g.b.clone().normalize().mulScalar(0.08)));
        H.orient(g.e, g.b.clone().normalize(), Math.random() * 360);
        g.e.setLocalScale(3.2, 1, 3.2);
        continue;
      }
      if (g.spr) { g.e.render!.type = 'sphere'; g.e.render!.material = this.acid(); g.spr = false; }   // картинка лужи не догрузилась — старая лужа
      g.e.setPosition(g.b.clone().add(g.b.clone().normalize().mulScalar(0.06)));
      H.orient(g.e, g.b.clone().normalize(), 0);
      g.e.setLocalScale(2.6, 0.05, 2.6);
    }
  }

  private dropGlob(g: Glob): void {
    try { g.e.destroy(); } catch { /* */ }
    try { g.mat?.destroy(); } catch { /* */ }
  }

  /** Олег 15.10: фаза лап в супер-ударе: правая отведена в полёте → хлёст справа → левая замах и удар сверху. */
  private pounceAtk(tt: number): number {
    if (tt < SUP_PREP + SUP_FLY) return 0.02 + 0.43 * Math.min(1, tt / (SUP_PREP + SUP_FLY));
    tt -= SUP_PREP + SUP_FLY;
    if (tt < SUP_R) return 0.45 + 0.55 * (tt / SUP_R);
    tt -= SUP_R;
    return tt < SUP_L ? Math.max(0.01, tt / SUP_L) : 0;
  }

  destroy(): void {
    this.destroyed = true;
    for (const s of this.pool) { try { s.holder.destroy(); } catch { /* */ } }
    this.pool = [];
    for (const g of this.globs) this.dropGlob(g);
    for (const tx of this.acidTex.values()) if (tx !== 'loading') { try { tx.destroy(); } catch { /* */ } }
    this.acidTex.clear();
    this.globs = [];
    try { this.voice?.destroy(); } catch { /* */ }
    try { this.leapSnd?.destroy(); } catch { /* */ }
  }
}

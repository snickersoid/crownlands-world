// Сурмаг-2 «Истинный облик», v2 (Олег 16.11, по видео-раскадровке): прежний Сурмаг бежит в логово на дне руин Кагуна →
// в руинах взрыв и огонь → руины РАЗЛЕТАЮТСЯ кусками (модель руин расколота на 59 частей, kagun_frac.glb) → из недр
// поднимается крылатый демон (Meshy по обложке taK28L, свой скелет и движения: подъём, рёв, удары в грудь, удар о землю,
// стойка, топот — surmag3d.glb) → рёв с ударной волной, гроза и молнии → по развалинам и ступеням стекает нефть, из луж
// выползают Нафты (обычного роста) → удар о землю добивает остатки руин → облёт камерой и возврат к лорду.
// Всё здесь — зрелище: урона, наград и общих данных нет. Руины возвращаются, когда демон уходит обратно под землю.
import * as pc from 'playcanvas';
import { Animator } from '../assets/animator';
import { Q_LEVEL } from './quality';

const DEMON_URL = 'assets/models/surmag3d.glb';
const FRAC_URL = 'assets/models/kagun_frac.glb';
const NAFT_URL = 'assets/models/planet_oilfiend.glb';
const SCREAM = 'assets/sounds/surmag2-roar.mp3';   // Олег 16.11: новый крик (низкий рёв + визг + эхо)
const MODEL_H = 4;                        // рост демона в модели, м (ступни на 0)
const RUIN_TOP = 2.25;                    // высота руин в единицах модели руин
const NAFT_SC = 1.7, NAFT_H = 2.9;        // как в oil-fiends.ts
// сценарий, с
// Олег 16.11: подъём медленнее (было 5.7 с, стало 13.7 с), остальное сдвинуто на +8 с
const T_EXPLODE = 3.0, T_RISE0 = 3.3, T_RISE1 = 17.0, T_ROAR = 18.0, T_WAVE = 18.7, T_OIL = 19.0, T_CHEST = 23.6, T_SLAM = 28.4, T_HIT = 29.9,
  T_ORB0 = 31.4, T_ORB1 = 36.4, T_END = 39;
const FLEE_MAX = 12, STAY_S = 300;
const STREAMS = [4, 5, 6, 7][Q_LEVEL] ?? 5;
const PUFFS = [18, 26, 34, 44][Q_LEVEL] ?? 26;
const EMBERS = [24, 36, 48, 64][Q_LEVEL] ?? 36;

export interface RiseHost {
  app: pc.AppBase;
  R: number;
  center(): pc.Vec3;
  ground(d: pc.Vec3): number;
  kagunRoot(): pc.Entity | null;
  heroPos(): pc.Vec3;
  heroDir(): pc.Vec3;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  shake(amp: number, dur: number): void;
  oldPos(): pc.Vec3 | null;
  oldFlee(on: boolean): void;
  oldHide(on: boolean): void;
  oldInLair(): boolean;
  say(msg: string): void;
}

const ss = (a: number, b: number, x: number): number => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const lerpV = (a: pc.Vec3, b: pc.Vec3, k: number): pc.Vec3 => new pc.Vec3().lerp(a, b, k);
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

export function glowMat(r: number, g: number, b: number, k: number): pc.StandardMaterial {
  const m = new pc.StandardMaterial();
  m.useLighting = false; m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(r, g, b); m.emissiveIntensity = k;
  m.blendType = pc.BLEND_ADDITIVE; m.depthWrite = false; m.update();
  return m;
}
/** Поворот: +Y модели → up, +Z модели → fwd. */
export function basis(e: pc.Entity, up: pc.Vec3, fwd: pc.Vec3): void {
  const y = up.clone().normalize(), z = fwd.clone().sub(y.clone().mulScalar(fwd.dot(y))).normalize(), x = new pc.Vec3().cross(y, z).normalize();
  const m = new pc.Mat4(), d = m.data;
  d[0] = x.x; d[1] = x.y; d[2] = x.z; d[4] = y.x; d[5] = y.y; d[6] = y.z; d[8] = z.x; d[9] = z.y; d[10] = z.z;
  e.setRotation(new pc.Quat().setFromMat4(m));
}

/** Звук: рёв (сэмплы игры ниже тоном), гром и взрыв (синтез). */
class RiseSound {
  private ctx: AudioContext | null = null;
  private bufs = new Map<string, AudioBuffer>();
  private vol = 0.6;
  constructor() {
    try { if (localStorage.getItem('surv:sfx') === '0') this.vol = 0; this.vol *= Math.max(0, Math.min(1, parseFloat(localStorage.getItem('surv:vol') ?? '0.6') || 0.6)); } catch { /* */ }
    if (!this.vol) return;
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    try { this.ctx = C ? new C() : null; } catch { this.ctx = null; }
    if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    for (const u of ['assets/sounds/surmag-roar.mp3', 'assets/sounds/dragon-roar.mp3', SCREAM]) {
      const ctx = this.ctx;
      if (ctx) void fetch(u).then((r) => r.arrayBuffer()).then((ab) => ctx.decodeAudioData(ab)).then((b) => { this.bufs.set(u, b); }).catch(() => undefined);
    }
  }
  roar(rate: number, gain: number, which = 0): void {
    const ctx = this.ctx, b = this.bufs.get(which === 2 ? SCREAM : which ? 'assets/sounds/dragon-roar.mp3' : 'assets/sounds/surmag-roar.mp3');
    if (!ctx || !b) return;
    const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = gain * this.vol;
    s.connect(g).connect(ctx.destination); s.start();
  }
  /** Гром (low=false) или взрыв/обвал (low=true: ниже и длиннее). */
  thunder(delay: number, power: number, low = false): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const len = low ? 4.5 : 3.2, n = Math.floor(ctx.sampleRate * len), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let lp = 0;
    const a = low ? 0.025 : 0.06;
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate, env = (t < 0.03 ? t / 0.03 : Math.exp(-(t - 0.03) * (low ? 0.9 : 1.3))) * (0.75 + 0.25 * Math.sin(t * 9 + Math.sin(t * 3) * 2));
      lp += ((Math.random() * 2 - 1) - lp) * a;
      d[i] = (lp * (low ? 5 : 3.2) + (t < 0.2 ? (Math.random() * 2 - 1) * (0.2 - t) * 2.5 : 0)) * env;
    }
    const s = ctx.createBufferSource(); s.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low ? 420 : 900;
    const g = ctx.createGain(); g.gain.value = Math.min(1, power) * this.vol * 0.95;
    s.connect(f).connect(g).connect(ctx.destination); s.start(ctx.currentTime + delay);
  }
  destroy(): void { try { void this.ctx?.close(); } catch { /* */ } this.ctx = null; }
}

/** Движения демона по времени сцены (клипы ставятся на нужный кадр, а не крутятся сами), с плавными переходами. */
export class Clips {
  private ev: { addClip(c: unknown): void; update(dt: number): void } | null = null;
  private clips = new Map<string, { time: number; blendWeight: number; track: { duration: number } }>();
  constructor(model: pc.Entity, tracks: { name?: string; duration?: number }[]) {
    try {
      const P = pc as unknown as { DefaultAnimBinder: new (e: pc.Entity) => unknown; AnimEvaluator: new (b: unknown) => { addClip(c: unknown): void; update(dt: number): void }; AnimClip: new (t: unknown, time: number, speed: number, playing: boolean, loop: boolean) => { name: string; time: number; blendWeight: number; track: { duration: number } } };
      this.ev = new P.AnimEvaluator(new P.DefaultAnimBinder(model));
      for (const t of tracks) {
        const c = new P.AnimClip(t, 0, 1, false, false); c.name = t.name || 'clip'; c.blendWeight = 0;
        this.ev.addClip(c); this.clips.set(c.name, c);
      }
    } catch (e) { console.warn('[surmag2] clips', e); this.ev = null; }
  }
  has(n: string): boolean { return this.clips.has(n); }
  dur(n: string): number { return this.clips.get(n)?.track.duration ?? 1; }
  /** Поставить позу: список [клип, время, вес]; остальные клипы — вес 0. */
  pose(list: [string, number, number][]): void {
    if (!this.ev) return;
    for (const c of this.clips.values()) c.blendWeight = 0;
    let sum = 0;
    for (const [, , w] of list) sum += w;
    for (const [n, t, w] of list) { const c = this.clips.get(n); if (!c) continue; c.time = Math.max(0, Math.min(c.track.duration - 1e-3, t)); c.blendWeight = sum > 0 ? w / sum : 0; }
    try { this.ev.update(0); } catch { /* */ }
  }
}

interface Chunk { e: pc.Entity; p: pc.Vec3; v: pc.Vec3; spin: pc.Vec3; state: 0 | 1 | 2; h: number; rr: number; rot: pc.Quat }
interface Puff { e: pc.Entity; m: pc.StandardMaterial; p: pc.Vec3; v: pc.Vec3; age: number; life: number; r: number; fire: boolean }
interface Ember { e: pc.Entity; p: pc.Vec3; v: pc.Vec3; life: number }
interface Bolt { e: pc.Entity; segs: pc.Entity[]; light: pc.Entity; life: number }
interface Wave { e: pc.Entity; m: pc.StandardMaterial; age: number; r: number; at: pc.Vec3 }
interface Stream { pts: pc.Vec3[]; segs: pc.Entity[]; t0: number; dur: number; pool: pc.Entity; poolR: number; naft: Naft | null }
interface Naft { e: pc.Entity; anim: Animator | null; dir: pc.Vec3; t0: number; sink: number }

export class SurmagRise {
  private t = -1;                    // время сцены, с (-1 — не идёт, -2 — ждём загрузку, -3 — прежний Сурмаг бежит в логово)
  private fleeT = 0;
  private stay = 0;
  private leave = -1;
  private why: 'arrive' | 'fight' = 'arrive';
  private res: pc.ContainerResource | null = null;
  private fracRes: pc.ContainerResource | null = null;
  private naftRes: pc.ContainerResource | null = null;
  private loading: Promise<boolean> | null = null;
  private root: pc.Entity | null = null;           // держатель демона (поворот по U/F)
  private clips: Clips | null = null;
  private mats: pc.StandardMaterial[] = [];
  private bones: { chest: pc.Entity | null; head: pc.Entity | null } = { chest: null, head: null };
  private heart: pc.Entity | null = null; private heartL: pc.Entity | null = null; private eyes: pc.Entity[] = [];
  private fireL: pc.Entity | null = null;
  private U = new pc.Vec3(0, 1, 0); private F = new pc.Vec3(0, 0, 1); private Rt = new pc.Vec3(1, 0, 0);
  private base = new pc.Vec3();
  private W = 50; private RH = 112; private H = 220;   // полуширина и высота руин, рост демона
  private depth = 1;                                  // демон под землёй на depth·H
  private frac: pc.Entity | null = null; private chunks: Chunk[] = [];
  private hidden: pc.RenderComponent[] = [];
  private ruinEnt: pc.Entity | null = null; private ruinScale: pc.Vec3 | null = null;   // целая модель руин: на время сцены сжата в точку
  private waitT = 0;
  private puffs: Puff[] = []; private embers: Ember[] = []; private waves: Wave[] = [];
  private bolts: Bolt[] = []; private boltCd = 0;
  private clouds: { e: pc.Entity; m: pc.StandardMaterial; a: number; r: number; h: number; s: number }[] = [];
  private streams: Stream[] = []; private oil: pc.StandardMaterial | null = null;
  private storm = 0; private flash = 0; private fire = 0;
  private ui: HTMLDivElement | null = null; private flashEl: HTMLDivElement | null = null; private ttl: HTMLDivElement | null = null;
  private snd: RiseSound | null = null;
  private done = new Set<string>();
  private camW = 0; private camE = new pc.Entity('kw-srise-cam');
  lastEnd = 0;

  constructor(private host: RiseHost) {}

  active(): boolean { return this.t !== -1 || this.stay > 0 || this.leave >= 0; }
  fleeing(): boolean { return this.t === -3; }
  playing(): boolean { return this.t >= 0; }
  sky(): { s: number; f: number } { return { s: this.storm, f: Math.max(this.flash, this.fire * 0.35) }; }

  private load(): Promise<boolean> {
    return (this.loading ??= Promise.all([this.host.loadGlb(DEMON_URL), this.host.loadGlb(FRAC_URL), this.host.loadGlb(NAFT_URL)])
      .then(([a, b, c]) => { this.res = a; this.fracRes = b; this.naftRes = c; return !!a; }));
  }

  start(why: 'arrive' | 'fight'): boolean {
    if (this.active()) return false;
    this.why = why; this.snd ??= new RiseSound();
    void this.load();
    if (!this.host.oldInLair()) {
      this.t = -3; this.fleeT = 0; this.host.oldFlee(true);
      this.host.say('😱 Сурмаг испугался и бежит в логово на дне руин!');
      this.snd.roar(0.85, 0.7, 0);
      return true;
    }
    this.begin();
    return true;
  }
  private begin(): void {
    this.t = -2;
    void this.load().then((ok) => {
      if (this.t !== -2) return;
      if (!ok) { this.t = -1; this.host.oldFlee(false); this.lastEnd = Date.now(); return; }
      this.waitT = 0;   // дальше update(): ждём, пока руины догрузятся (они грузятся только при подходе), не дольше 8 с
    });
  }
  skip(): void { if (this.t >= 0 && this.t < T_ORB1) { this.t = T_ORB1; this.fastForward(); } }

  // ——— постройка ———
  private at(f: number, r: number): pc.Vec3 { const R = this.host.R; return this.U.clone().add(this.F.clone().mulScalar(f / R)).add(this.Rt.clone().mulScalar(r / R)).normalize(); }
  private P(f: number, r: number, h: number): pc.Vec3 { return this.at(f, r).mulScalar(this.host.R + h); }
  private gpt(d: pc.Vec3, lift = 0): pc.Vec3 { return d.clone().mulScalar(this.host.R + this.host.ground(d) + lift); }

  private build(): void {
    const H = this.host, app = H.app, c = H.center().clone().normalize();
    this.U = c.clone();
    const hd = H.heroDir();
    let f = hd.clone().sub(c.clone().mulScalar(hd.dot(c)));
    if (f.lengthSq() < 1e-10) f = new pc.Vec3().cross(c, Math.abs(c.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT);
    this.F = f.normalize(); this.Rt = new pc.Vec3().cross(this.U, this.F).normalize();
    // руины: модель внутри держателя (масштаб = полуширина), её мировое положение — основа раскола
    const model = this.ruinModel();
    let baseRuin: pc.Vec3 | null = null;
    if (model) {
      this.W = model.getWorldTransform().getScale().x; this.RH = RUIN_TOP * this.W;
      baseRuin = model.getPosition().clone();
      // раскол: та же поза и тот же материал, что у руин
      const origMat = (model.findComponents('render')[0] as pc.RenderComponent | undefined)?.meshInstances?.[0]?.material ?? null;
      if (this.fracRes) {
        const fr = this.fracRes.instantiateRenderEntity({ castShadows: false, receiveShadows: true });
        fr.setPosition(baseRuin); fr.setRotation(model.getRotation()); fr.setLocalScale(this.W, this.W, this.W);
        app.root.addChild(fr); fr.enabled = false; this.frac = fr;
        for (const r of fr.findComponents('render') as pc.RenderComponent[]) {
          if (origMat) for (const mi of r.meshInstances || []) mi.material = origMat;
        }
      }
    }
    this.base = baseRuin ? baseRuin.clone() : this.U.clone().mulScalar(H.R + H.ground(this.U));
    this.H = Math.max(140, Math.min(260, this.RH * 1.9));
    // демон
    const root = new pc.Entity('kw-surmag2', app);
    app.root.addChild(root); this.root = root;
    basis(root, this.U, this.F);
    const m = this.res!.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
    const k = this.H / MODEL_H, ms = m.getLocalScale();
    m.setLocalScale(ms.x * k, ms.y * k, ms.z * k);
    root.addChild(m);
    for (const r of m.findComponents('render') as pc.RenderComponent[]) for (const mi of r.meshInstances || []) {
      mi.cull = false;
      const mt = (mi.material as pc.StandardMaterial).clone();
      mt.useMetalness = false; mt.specular = new pc.Color(0.22, 0.2, 0.2); mt.gloss = 0.35;
      // трещины светятся: та же текстура, тёплое свечение (усиливается вспышками и рёвом)
      mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(1, 0.55, 0.3); mt.emissiveIntensity = 0.25;
      mt.update(); mi.material = mt; this.mats.push(mt);
    }
    const tracks: { name?: string; duration?: number }[] = [];
    for (const a of (this.res as unknown as { animations?: pc.Asset[] }).animations || []) { const tr = a.resource as { name?: string } | null; if (tr) tracks.push(tr); }
    this.clips = new Clips(m, tracks);
    this.bones.chest = m.findByName('Spine02') as pc.Entity | null;
    this.bones.head = m.findByName('Head') as pc.Entity | null;
    // сердце — пульсирующее ядро, глаза — белые точки
    const hm = glowMat(1, 0.9, 0.7, 3);
    const heart = new pc.Entity('heart', app); heart.addComponent('render', { type: 'sphere', material: hm, castShadows: false, receiveShadows: false });
    app.root.addChild(heart); this.heart = heart;
    const hl = new pc.Entity('heartL', app); hl.addComponent('light', { type: 'omni', color: new pc.Color(1, 0.75, 0.45), range: this.H * 0.7, intensity: 0, castShadows: false });
    app.root.addChild(hl); this.heartL = hl;
    const em = glowMat(1, 0.95, 0.85, 3);   // глаз-точек нет (Олег 16.11: висели перед лицом), глаза светятся из текстуры
    for (let i = 0; i < 0; i++) { const e = new pc.Entity('eye', app); e.addComponent('render', { type: 'sphere', material: em, castShadows: false, receiveShadows: false }); app.root.addChild(e); this.eyes.push(e); }
    // свет: холодный на демона, огонь в руинах
    const kl = new pc.Entity('key', app); kl.addComponent('light', { type: 'omni', color: new pc.Color(0.62, 0.68, 0.95), range: this.H * 2.6, intensity: 1.5, castShadows: false });
    root.addChild(kl); kl.setLocalPosition(0, this.H * 0.8, this.H * 0.9);
    const rl = new pc.Entity('rim', app); rl.addComponent('light', { type: 'omni', color: new pc.Color(0.5, 0.55, 0.85), range: this.H * 2.2, intensity: 1.1, castShadows: false });
    root.addChild(rl); rl.setLocalPosition(0, this.H * 0.9, -this.H * 0.8);
    const fl = new pc.Entity('fire', app); fl.addComponent('light', { type: 'omni', color: new pc.Color(1, 0.55, 0.2), range: this.RH * 2.6, intensity: 0, castShadows: false });
    app.root.addChild(fl); fl.setPosition(this.P(0, 0, this.RH * 0.55)); this.fireL = fl;
    // тучи
    for (let i = 0; i < 0; i++) {   // Олег 16.11: плоские тучи-блины убраны, небо темнит гроза
      const cm = new pc.StandardMaterial();
      cm.useLighting = false; cm.diffuse = new pc.Color(0, 0, 0); cm.emissive = new pc.Color(0.07, 0.07, 0.09); cm.opacity = 0; cm.blendType = pc.BLEND_NORMAL; cm.depthWrite = false; cm.update();
      const e = new pc.Entity('cloud', app); e.addComponent('render', { type: 'sphere', material: cm, castShadows: false, receiveShadows: false });
      app.root.addChild(e);
      this.clouds.push({ e, m: cm, a: i * 0.7 + Math.random() * 0.5, r: this.H * (0.25 + Math.random() * 1.2), h: this.H * (1.7 + Math.random() * 0.5), s: this.H * (0.55 + Math.random() * 0.5) });
    }
    const bm = glowMat(0.82, 0.88, 1, 4);
    for (let i = 0; i < 4; i++) {
      const e = new pc.Entity('bolt', app), segs: pc.Entity[] = [];
      for (let j = 0; j < 9; j++) { const s = new pc.Entity('seg', app); s.addComponent('render', { type: 'box', material: bm, castShadows: false, receiveShadows: false }); e.addChild(s); segs.push(s); }
      const l = new pc.Entity('bl', app); l.addComponent('light', { type: 'omni', color: new pc.Color(0.75, 0.82, 1), range: this.H * 2.5, intensity: 0, castShadows: false }); e.addChild(l);
      app.root.addChild(e); e.enabled = false; this.bolts.push({ e, segs, light: l, life: 0 });
    }
    this.oil = new pc.StandardMaterial();
    this.oil.diffuse = new pc.Color(0.01, 0.01, 0.014); this.oil.specular = new pc.Color(0.8, 0.8, 0.85); this.oil.gloss = 0.9; this.oil.useMetalness = false; this.oil.update();
    this.depth = 1.05; this.place();
    this.clips.pose([['arise', 0, 1]]);
    root.enabled = false;
  }

  /** Демон: поставить на глубину depth (0 — стоит на земле руин), лёгкая качка, пока лезет. */
  private place(sway = 0): void {
    if (!this.root) return;
    const p = this.base.clone().add(this.U.clone().mulScalar(-this.depth * this.H));
    this.root.setPosition(p);
    const f = this.F.clone().add(this.Rt.clone().mulScalar(sway * 0.12)).normalize();
    basis(this.root, this.U.clone().add(this.Rt.clone().mulScalar(sway * 0.06)).normalize(), f);
  }
  private boneP(b: pc.Entity | null, fwd: number, up: number): pc.Vec3 {
    const p = b ? b.getPosition().clone() : this.base.clone().add(this.U.clone().mulScalar(this.H * (0.6 - this.depth)));
    return p.add(this.F.clone().mulScalar(fwd * this.H)).add(this.U.clone().mulScalar(up * this.H));
  }

  /** Модель руин внутри держателя (масштаб = полуширина руин); null — ещё не загрузилась. */
  private ruinModel(): pc.Entity | null {
    const kr = this.host.kagunRoot();
    return kr ? (kr.children.find((x) => (x as pc.Entity).getLocalScale().x > 2 && (x as pc.Entity).findComponents('render').length > 0) as pc.Entity | undefined) ?? null : null;
  }
  // ——— руины: раскол и полёт кусков ———
  private shatter(): void {
    const kr = this.host.kagunRoot();
    if (!this.frac || !kr) return;
    // прячем целые руины (рендер всех вложенных: модель, ступени, факелы) — сами сущности не трогаем
    this.hidden = (kr.findComponents('render') as pc.RenderComponent[]).filter((r) => r.enabled);
    for (const r of this.hidden) r.enabled = false;
    const rm = this.ruinModel();
    if (rm) { this.ruinEnt = rm; this.ruinScale = rm.getLocalScale().clone(); rm.setLocalScale(1e-4, 1e-4, 1e-4); }
    this.frac.enabled = true;
    const app = this.host.app;
    const ents: pc.Entity[] = [];
    this.frac.forEach((n) => { const e = n as pc.Entity; if (e.render) ents.push(e); });
    for (const e of ents) {
      const p = e.getPosition().clone(), rot = e.getRotation().clone(), s = e.getWorldTransform().getScale().clone();
      app.root.addChild(e); e.setPosition(p); e.setRotation(rot); e.setLocalScale(s.x, s.y, s.z);
      const d = p.clone().sub(this.base), h = d.dot(this.U), rr = d.clone().sub(this.U.clone().mulScalar(h)).length();
      this.chunks.push({ e, p, v: new pc.Vec3(), spin: new pc.Vec3(), state: 0, h, rr, rot });
    }
  }
  /** Запустить кусок: наружу от центра и вверх. */
  private launch(c: Chunk, out: number, up: number): void {
    if (c.state !== 0) return;
    const rad = c.p.clone().sub(this.base); rad.sub(this.U.clone().mulScalar(rad.dot(this.U)));
    const dir = rad.lengthSq() > 1e-6 ? rad.normalize() : this.Rt.clone().mulScalar(Math.random() < 0.5 ? 1 : -1);
    dir.add(this.F.clone().mulScalar(rnd(-0.35, 0.35))).add(this.Rt.clone().mulScalar(rnd(-0.35, 0.35))).normalize();
    c.v = dir.mulScalar(out * rnd(0.6, 1.25)).add(this.U.clone().mulScalar(up * rnd(0.55, 1.2)));
    c.spin = new pc.Vec3(rnd(-160, 160), rnd(-160, 160), rnd(-160, 160));
    c.state = 1;
  }
  private tickChunks(dt: number): void {
    const g = this.RH * 0.9;
    for (const c of this.chunks) {
      if (c.state !== 1) continue;
      c.v.add(c.p.clone().normalize().mulScalar(-g * dt));
      c.p.add(c.v.clone().mulScalar(dt));
      const d = c.p.clone().normalize(), floor = this.host.R + this.host.ground(d) + this.W * 0.04;
      if (c.p.length() < floor) {
        c.p = d.mulScalar(floor);
        if (c.v.length() > this.RH * 0.25) { c.v.mulScalar(0.28); c.v.add(d.clone().mulScalar(-c.v.dot(d) * 1.4)); c.spin.mulScalar(0.4); }
        else { c.state = 2; if (Math.random() < 0.35) this.puff(c.p, this.W * 0.18, false, 1.6); }
      }
      c.e.setPosition(c.p); c.e.rotateLocal(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt);
    }
  }

  // ——— огонь, дым, искры, волна, молния ———
  private puff(at: pc.Vec3, r: number, fire: boolean, life: number, vel?: pc.Vec3): void {
    let p = this.puffs.find((x) => x.age >= x.life && x.fire === fire);
    if (!p) {
      if (this.puffs.length >= PUFFS * 2) return;
      const m = fire ? glowMat(1, 0.5, 0.15, 2.2) : new pc.StandardMaterial();
      if (!fire) { m.useLighting = false; m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(0.13, 0.12, 0.12); m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.opacity = 0; m.update(); }
      const e = new pc.Entity('puff', this.host.app); e.addComponent('render', { type: 'sphere', material: m, castShadows: false, receiveShadows: false });
      this.host.app.root.addChild(e);
      p = { e, m, p: new pc.Vec3(), v: new pc.Vec3(), age: 0, life: 1, r, fire };
      this.puffs.push(p);
    }
    p.p = at.clone(); p.v = vel ? vel.clone() : at.clone().normalize().mulScalar(this.W * (fire ? 0.5 : 0.25)); p.age = 0; p.life = life; p.r = r; p.e.enabled = true;
  }
  private explode(at: pc.Vec3, power: number): void {
    for (let i = 0; i < 10 * power; i++) {
      const v = this.U.clone().mulScalar(rnd(0.3, 1.2) * this.RH).add(this.F.clone().mulScalar(rnd(-0.7, 0.7) * this.RH)).add(this.Rt.clone().mulScalar(rnd(-0.7, 0.7) * this.RH));
      this.puff(at.clone().add(v.clone().mulScalar(0.08)), this.W * rnd(0.35, 0.7) * power, true, rnd(0.9, 1.7), v.mulScalar(0.45));
    }
    for (let i = 0; i < 8 * power; i++) this.puff(at.clone().add(new pc.Vec3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).mulScalar(this.W * 0.4)), this.W * rnd(0.6, 1.1), false, rnd(3, 5));
    for (let i = 0; i < EMBERS; i++) {
      const e = this.embers[i] ?? (() => { const x = new pc.Entity('ember', this.host.app); x.addComponent('render', { type: 'box', material: glowMat(1, 0.62, 0.25, 3), castShadows: false, receiveShadows: false }); this.host.app.root.addChild(x); const em = { e: x, p: new pc.Vec3(), v: new pc.Vec3(), life: 0 }; this.embers.push(em); return em; })();
      e.p = at.clone(); e.v = this.U.clone().mulScalar(rnd(0.5, 1.6) * this.RH).add(this.F.clone().mulScalar(rnd(-1, 1) * this.RH)).add(this.Rt.clone().mulScalar(rnd(-1, 1) * this.RH));
      e.life = rnd(1.5, 3); e.e.enabled = true; const s = this.W * 0.03; e.e.setLocalScale(s, s, s * 3);
    }
    this.fire = Math.max(this.fire, power);
  }
  private wave(at: pc.Vec3, r: number): void {
    const m = glowMat(0.85, 0.9, 1, 1.6); m.opacity = 1; m.update();
    const e = new pc.Entity('wave', this.host.app); e.addComponent('render', { type: 'torus', material: m, castShadows: false, receiveShadows: false });
    this.host.app.root.addChild(e); basis(e, this.U, this.F);
    this.waves.push({ e, m, age: 0, r, at: at.clone() });
  }
  private strike(at: pc.Vec3 | null, power = 1): void {
    const b = this.bolts.find((x) => x.life <= 0);
    if (!b) return;
    const tgt = at ?? this.P(rnd(-1.2, 1.2) * this.H, rnd(-1.2, 1.2) * this.H, 0);
    const up = tgt.clone().normalize();
    const top = tgt.clone().add(up.clone().mulScalar(this.H * rnd(1.9, 2.3))).add(this.Rt.clone().mulScalar(rnd(-0.3, 0.3) * this.H));
    const n = b.segs.length, pts: pc.Vec3[] = [];
    for (let i = 0; i <= n; i++) { const p = lerpV(top, tgt, i / n); if (i > 0 && i < n) p.add(this.Rt.clone().mulScalar(rnd(-0.08, 0.08) * this.H)).add(this.F.clone().mulScalar(rnd(-0.08, 0.08) * this.H)); pts.push(p); }
    b.e.setPosition(0, 0, 0); b.e.setRotation(pc.Quat.IDENTITY);
    const w = Math.max(0.35, this.H * 0.006) * power;
    for (let i = 0; i < n; i++) { const a = pts[i]!, c = pts[i + 1]!, s = b.segs[i]!; s.setPosition(lerpV(a, c, 0.5)); s.lookAt(c, up); s.setLocalScale(w, w, a.distance(c) + w); }
    b.light.setPosition(lerpV(top, tgt, 0.85)); b.life = 0.32; b.e.enabled = true;
    this.flash = Math.max(this.flash, 0.7 * power);
    this.snd?.thunder(rnd(0.1, 0.5), power);
  }

  // ——— нефть по развалинам и ступеням, лужи, Нафты ———
  private pourOil(): void {
    if (!this.oil || this.streams.length) return;
    const app = this.host.app;
    for (let i = 0; i < STREAMS; i++) {
      const a = (i / STREAMS - 0.5) * Math.PI * 1.5 + rnd(-0.15, 0.15);   // веером к лорду и в стороны
      const dir2 = this.F.clone().mulScalar(Math.cos(a)).add(this.Rt.clone().mulScalar(Math.sin(a)));
      const pts: pc.Vec3[] = [];
      const r0 = this.W * 0.25, r1 = this.W * rnd(1.5, 2.1), N = 14;
      for (let j = 0; j <= N; j++) {
        const r = r0 + (r1 - r0) * j / N, wob = Math.sin(j * 1.3 + i) * this.W * 0.06;
        const d = this.at(dir2.dot(this.F) * r - dir2.dot(this.Rt) * wob * 0, dir2.dot(this.Rt) * r + dir2.dot(this.F) * wob);
        pts.push(this.gpt(d, this.W * 0.015));
      }
      const segs: pc.Entity[] = [];
      for (let j = 0; j < N; j++) { const s = new pc.Entity('oil-run', app); s.addComponent('render', { type: 'box', material: this.oil, castShadows: false, receiveShadows: false }); app.root.addChild(s); s.enabled = false; segs.push(s); }
      const pool = new pc.Entity('oil-pool', app); pool.addComponent('render', { type: 'cylinder', material: this.oil, castShadows: false, receiveShadows: false });
      app.root.addChild(pool); pool.enabled = false;
      this.streams.push({ pts, segs, t0: this.t + Math.abs(i - (STREAMS - 1) / 2) * 0.3, dur: rnd(2.4, 3.2), pool, poolR: this.W * rnd(0.06, 0.09), naft: null });
    }
  }
  private tickOil(T: number): void {
    for (const s of this.streams) {
      const k = Math.max(0, Math.min(1, (T - s.t0) / s.dur)), N = s.segs.length, w = this.W * 0.07;
      for (let j = 0; j < N; j++) {
        const a = s.pts[j]!, b = s.pts[j + 1]!, part = Math.max(0, Math.min(1, k * N - j));
        const e = s.segs[j]!; e.enabled = part > 0.01;
        if (!e.enabled) continue;
        const end = lerpV(a, b, part), mid = lerpV(a, end, 0.5), up = mid.clone().normalize();
        e.setPosition(mid); e.lookAt(end, up); e.setLocalScale(w * (0.8 + 0.3 * Math.sin(j + T * 3)), w * 0.18, a.distance(end) + w * 0.5);
      }
      const pk = Math.max(0, Math.min(1, (T - s.t0 - s.dur * 0.85) / 1.5));
      s.pool.enabled = pk > 0;
      if (s.pool.enabled) { const end = s.pts[N]!, up = end.clone().normalize(); s.pool.setPosition(end); basis(s.pool, up, this.F); const r = s.poolR * pk; s.pool.setLocalScale(r * 2, this.W * 0.01, r * 2); }
      if (pk > 0.4 && !s.naft) s.naft = this.makeNaft(s.pts[N]!.clone().normalize(), T);
    }
    for (const n of this.nafts()) this.tickNaft(n, T);
  }
  private nafts(): Naft[] { return this.streams.map((s) => s.naft).filter((x): x is Naft => !!x); }
  private makeNaft(dir: pc.Vec3, T: number): Naft | null {
    if (!this.naftRes) return null;
    const app = this.host.app, model = this.naftRes.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
    const ms = model.getLocalScale(); model.setLocalScale(ms.x * NAFT_SC, ms.y * NAFT_SC, ms.z * NAFT_SC);   // как в oil-fiends: ростом ~2.9
    for (const c of model.findComponents('render') as pc.RenderComponent[]) for (const mi of c.meshInstances || []) {
      const mt = (mi.material as pc.StandardMaterial).clone(); mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(1, 0.85, 0.85); mt.emissiveIntensity = 1.4; mt.useMetalness = false; mt.specular = new pc.Color(0.3, 0.28, 0.34); mt.gloss = 0.8; mt.update(); mi.material = mt;
    }
    const holder = new pc.Entity('kw-srise-naft', app); holder.addChild(model); app.root.addChild(holder);
    let anim: Animator | null = null;
    try {
      const tracks: { name?: string }[] = [];
      for (const a of (this.naftRes as unknown as { animations?: pc.Asset[] }).animations || []) { const tr = a.resource as { name?: string } | null; if (tr) tracks.push(tr); }
      if (tracks.length) { anim = new Animator(model, tracks as ConstructorParameters<typeof Animator>[1]); anim.play(tracks[0]!.name && tracks[0]!.name.length ? tracks[0]!.name : 'clip_0'); }
    } catch { anim = null; }
    return { e: holder, anim, dir: dir.clone(), t0: T, sink: -1 };
  }
  private tickNaft(n: Naft, T: number): void {
    const age = T - n.t0, dt = 1 / 60;
    let emerge = Math.min(1, age / 3);
    if (n.sink >= 0) { n.sink += dt; emerge = Math.max(0, 1 - n.sink / 2.5); }
    // выбрался — бредёт к лорду медленно, недалеко
    if (age > 3 && n.sink < 0 && age < 12) {
      const hd = this.host.heroDir(), to = hd.clone().sub(n.dir); to.sub(n.dir.clone().mulScalar(to.dot(n.dir)));
      if (to.length() * this.host.R > 6) n.dir.add(to.normalize().mulScalar(1.1 * dt / this.host.R)).normalize();
    }
    const hd = this.host.heroDir(), fw = hd.clone().sub(n.dir.clone().mulScalar(hd.dot(n.dir)));
    n.e.setPosition(this.gpt(n.dir, -(1 - emerge) * NAFT_H));
    basis(n.e, n.dir, fw.lengthSq() > 1e-12 ? fw : this.F);
    n.anim?.update(age > 3 && age < 12 ? dt : dt * 0.4);
  }

  // ——— кадр ———
  update(dt: number): void {
    if (this.t === -3) {
      this.fleeT += dt; this.host.oldFlee(true);
      if (this.host.oldInLair() || this.fleeT > FLEE_MAX) this.begin();
      return;
    }
    if (this.t === -2) {
      if (!this.res) return;
      this.waitT += dt;
      if (this.ruinModel() || this.waitT > 30) { try { this.build(); this.t = 0; this.overlay(true); } catch (e) { console.warn('[surmag2]', e); this.cleanup(); } }
      return;
    }
    if (!this.root) return;
    if (this.t >= 0) {
      this.t += dt;
      this.script(dt);
      if (this.t >= T_END) { this.t = -1; this.stay = STAY_S; this.overlay(false); this.lastEnd = Date.now(); }
    } else if (this.stay > 0) {
      this.stay -= dt;
      const far = Math.acos(Math.min(1, this.host.heroDir().dot(this.U))) * this.host.R;
      if (far > 900 || this.stay <= 0) { this.stay = 0; this.leave = 0; this.host.say('🌩️ Сурмаг уходит обратно в недра'); }
      this.idle(dt);
    } else if (this.leave >= 0) {
      this.leave += dt; this.depart(dt);
      if (this.leave > 6) this.cleanup();
    }
    this.tickFx(dt);
  }

  private script(dt: number): void {
    const T = this.t, H = this.host, C = this.clips!;
    this.storm = Math.min(1, this.storm + dt / 3);
    H.oldFlee(false);
    // гул и толчки из-под руин, внутри разгорается огонь
    if (T > 0.6 && !this.done.has('r0')) { this.done.add('r0'); this.snd?.roar(0.42, 0.55, 0); H.shake(0.5, 1.4); this.puff(this.P(0, 0, this.RH * 0.9), this.W * 0.6, false, 3); }
    if (T > 1.8 && !this.done.has('r1')) { this.done.add('r1'); H.shake(1, 1.2); this.strike(null, 0.9); }
    if (T < T_EXPLODE) this.fire = 0.25 + 0.25 * Math.sin(T * 9) * ss(0.5, T_EXPLODE, T);
    // ВЗРЫВ: руины рвутся изнутри
    if (T >= T_EXPLODE && !this.done.has('boom')) {
      this.done.add('boom');
      H.oldHide(true); this.shatter();
      this.explode(this.P(0, 0, this.RH * 0.62), 1.4);
      for (const c of this.chunks) if (c.h > this.RH * 0.5 && c.rr < this.W * 0.9) this.launch(c, this.RH * 0.55, this.RH * 1.05);
      this.flashUi(0.75); this.flash = 1.3; H.shake(2.6, 2.2);
      this.snd?.thunder(0, 1, true); this.snd?.roar(0.5, 0.9, 0);
      this.root!.enabled = true;
    }
    // ПОДЪЁМ из недр: рывками, по ходу демон выламывает руины телом
    if (T >= T_RISE0) {
      const k = ss(T_RISE0, T_RISE1, T), steps = 4, f = k * steps, i = Math.floor(f), fr = f - i;
      const stepK = (i + ss(0, 0.85, fr)) / steps;   // тяжёлые медленные толчки с короткой передышкой
      this.depth = 1.05 * (1 - Math.min(1, stepK));
      const top = (1 - this.depth) * this.H;
      for (const c of this.chunks) if (c.state === 0 && c.rr < this.W * 1.05 && c.h < top * 1.05) this.launch(c, this.RH * 0.45, this.RH * 0.8);
      if (fr < 0.08 && !this.done.has('pull' + i) && i < steps) { this.done.add('pull' + i); H.shake(1.6, 0.8); this.puff(this.P(rnd(-0.5, 0.5) * this.W, rnd(-0.5, 0.5) * this.W, 0), this.W * 0.9, false, 4); if (i % 2) this.snd?.roar(0.6, 0.7, 1); }
      const ar = ss(T_RISE0 + 0.5, T_RISE1, T) * C.dur('arise');
      if (T < T_ROAR) C.pose([['arise', ar, 1 - ss(T_RISE1, T_ROAR, T)], ['idle', (T - T_RISE1) % C.dur('idle'), ss(T_RISE1, T_ROAR, T)]]);
    }
    // РЁВ: ударная волна, молнии, ядро вспыхивает
    if (T >= T_ROAR && T < T_CHEST) {
      const rt = 0.25 + (T - T_ROAR);
      C.pose([['roar', rt, ss(T_ROAR, T_ROAR + 0.5, T)], ['idle', 0, 1 - ss(T_ROAR, T_ROAR + 0.5, T)]]);
      if (T >= T_WAVE && !this.done.has('wave')) { this.done.add('wave'); this.wave(this.boneP(this.bones.head, 0.06, 0), this.H * 1.8); this.snd?.roar(1, 1, 2); H.shake(2, 2.5); this.strike(null, 1.2); this.strike(this.P(-this.H * 0.6, this.H * 0.4, 0), 1); this.flash = 1.1; this.flashUi(0.45); if (this.ttl) this.ttl.style.opacity = '1'; }
    }
    if (T >= T_OIL && !this.done.has('oil')) { this.done.add('oil'); this.pourOil(); }
    // УДАРЫ В ГРУДЬ
    if (T >= T_CHEST && T < T_SLAM) {
      C.pose([['chest', T - T_CHEST, ss(T_CHEST, T_CHEST + 0.4, T)], ['roar', T - T_ROAR, 1 - ss(T_CHEST, T_CHEST + 0.4, T)]]);
      if (this.ttl && T > T_CHEST + 1) this.ttl.style.opacity = '0';
      for (const b of [0.9, 1.7, 2.5]) if (T > T_CHEST + b && !this.done.has('cp' + b)) { this.done.add('cp' + b); H.shake(0.8, 0.5); this.flash = Math.max(this.flash, 0.35); }
    }
    // УДАР О ЗЕМЛЮ: добивает остатки руин
    if (T >= T_SLAM && T < T_ORB0) C.pose([['slam', T - T_SLAM, ss(T_SLAM, T_SLAM + 0.4, T)], ['chest', T - T_CHEST, 1 - ss(T_SLAM, T_SLAM + 0.4, T)]]);
    if (T >= T_HIT && !this.done.has('hit')) {
      this.done.add('hit');
      const at = this.P(this.W * 0.6, 0, 0);
      this.wave(at, this.H * 2.2); this.explode(at, 0.8); H.shake(3, 2.4); this.snd?.thunder(0, 1, true); this.flash = 1; this.flashUi(0.35);
      for (const c of this.chunks) if (c.state === 0 && c.rr < this.W * 1.7) this.launch(c, this.RH * 0.7, this.RH * 0.6);
      for (const c of this.chunks) if (c.state === 2 && Math.random() < 0.4) { c.state = 0; this.launch(c, this.RH * 0.3, this.RH * 0.35); }
    }
    if (T >= T_ORB0) C.pose([['idle', (T - T_ORB0) % C.dur('idle'), ss(T_ORB0, T_ORB0 + 0.6, T)], ['slam', C.dur('slam'), 1 - ss(T_ORB0, T_ORB0 + 0.6, T)]]);
    this.place(T < T_RISE1 ? Math.sin(T * 2.3) * (1 - ss(T_RISE0, T_RISE1, T)) : 0);
    this.glow(T, T >= T_EXPLODE ? 1 : 0);
    this.tickOil(T);
    this.boltCd -= dt;
    if (T > T_EXPLODE && this.boltCd <= 0) { this.boltCd = rnd(1.4, 3.2); this.strike(null, 0.9); }
  }
  /** После сцены: стоит, дышит; изредка топает и ревёт, молнии. */
  private idle(dt: number): void {
    const T = T_END + (STAY_S - this.stay), C = this.clips!;
    this.storm = Math.max(0.7, this.storm - dt * 0.1);
    const cyc = T % 24;
    if (cyc < 16) C.pose([['idle', cyc % C.dur('idle'), 1]]);
    else C.pose([['stomp', cyc - 16, Math.min(1, (cyc - 16) * 2)], ['idle', 0, Math.max(0, 1 - (cyc - 16) * 2)]]);
    if (cyc > 18 && !this.done.has('st' + Math.floor(T / 24))) { this.done.add('st' + Math.floor(T / 24)); this.host.shake(0.9, 0.6); this.snd?.roar(0.6, 0.6, 1); }
    this.place(); this.glow(T, 1); this.tickOil(T);
    this.boltCd -= dt;
    if (this.boltCd <= 0) { this.boltCd = rnd(4, 9); this.strike(null, 0.8); }
  }
  private depart(dt: number): void {
    const k = ss(0, 5, this.leave), C = this.clips!;
    this.storm = Math.max(0, this.storm - dt * 0.25);
    if (this.leave < dt * 1.5) { this.flash = 1.2; this.flashUi(0.8); this.snd?.roar(0.6, 0.8, 0); for (let i = 0; i < 8; i++) this.puff(this.P(rnd(-1, 1) * this.W, rnd(-1, 1) * this.W, 0), this.W, false, 4); }
    C.pose([['arise', (1 - k) * C.dur('arise'), 1]]);
    this.depth = 1.05 * k; this.place(Math.sin(this.leave * 3) * k);
    this.glow(this.leave, 1 - k);
    for (const n of this.nafts()) if (n.sink < 0) n.sink = 0;
    this.tickOil(T_END + STAY_S + this.leave);
    for (const s of this.streams) { for (const e of s.segs) e.enabled = this.leave < 3 && e.enabled; const sc = s.pool.getLocalScale(); s.pool.setLocalScale(sc.x * (1 - k * 0.05), sc.y, sc.z * (1 - k * 0.05)); }
  }
  private glow(T: number, on: number): void {
    const beat = (T * 1.15) % 1, pulse = Math.max(Math.exp(-((beat - 0.1) ** 2) / 0.004), 0.65 * Math.exp(-((beat - 0.3) ** 2) / 0.006));
    const roar = this.t >= T_WAVE && this.t < T_WAVE + 3 ? 1 - (this.t - T_WAVE) / 3 : 0;
    for (const m of this.mats) { m.emissiveIntensity = on * (0.22 + 0.12 * pulse + 0.5 * this.flash + 0.6 * roar); m.update(); }
    const hp = this.boneP(this.bones.chest, 0.045, 0.02);
    if (this.heart) { const s = this.H * (0.022 + 0.012 * pulse + 0.02 * roar) * on; this.heart.setPosition(hp); this.heart.setLocalScale(s, s, s * 0.6); this.heart.enabled = on > 0.02 && this.depth < 0.6; }
    if (this.heartL?.light) { this.heartL.setPosition(hp.clone().add(this.F.clone().mulScalar(this.H * 0.05))); this.heartL.light.intensity = on * (0.8 + 3.5 * pulse + 4 * roar); }
    const head = this.boneP(this.bones.head, 0.075, 0.035);
    this.eyes.forEach((e, i) => { e.setPosition(head.clone().add(this.Rt.clone().mulScalar((i ? 1 : -1) * this.H * 0.022))); const s = this.H * 0.009 * on; e.setLocalScale(s * 1.6, s * 0.6, s); e.enabled = on > 0.05 && this.depth < 0.3; });
  }
  private tickFx(dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 3);
    this.fire = Math.max(0, this.fire - dt * 0.25);
    if (this.fireL?.light) this.fireL.light.intensity = this.fire * (3 + Math.random() * 1.5);
    for (const b of this.bolts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const on = b.life > 0 && (b.life > 0.2 || Math.random() < 0.6);
      b.e.enabled = on;
      if (b.light.light) b.light.light.intensity = on ? 7 * Math.min(1, b.life / 0.15) : 0;
    }
    this.tickChunks(dt);
    for (const p of this.puffs) {
      if (p.age >= p.life) continue;
      p.age += dt;
      const k = p.age / p.life;
      p.p.add(p.v.clone().mulScalar(dt)); p.v.mulScalar(1 - dt * (p.fire ? 1.6 : 0.6));
      p.e.setPosition(p.p);
      const r = p.r * (p.fire ? 0.5 + k * 1.3 : 0.5 + k * 1.1);
      p.e.setLocalScale(r, r * (p.fire ? 1 : 0.75), r);
      if (p.fire) { p.m.emissive = new pc.Color(1, 0.55 - 0.35 * k, 0.15 - 0.1 * k); p.m.emissiveIntensity = 2.4 * (1 - k); }
      else p.m.opacity = 0.42 * Math.sin(Math.PI * Math.min(1, k));
      p.m.update();
      if (p.age >= p.life) p.e.enabled = false;
    }
    for (const e of this.embers) {
      if (e.life <= 0) continue;
      e.life -= dt; e.v.add(e.p.clone().normalize().mulScalar(-this.RH * 0.6 * dt)); e.p.add(e.v.clone().mulScalar(dt));
      e.e.setPosition(e.p); e.e.lookAt(e.p.clone().add(e.v), e.p.clone().normalize());
      if (e.life <= 0 || e.p.length() < this.host.R + this.host.ground(e.p.clone().normalize())) { e.life = 0; e.e.enabled = false; }
    }
    for (const w of this.waves) {
      if (w.age < 0) continue;
      w.age += dt;
      const k = Math.min(1, w.age / 1.1), r = w.r * ss(0, 1, k);
      w.e.setPosition(w.at); w.e.setLocalScale(r, r * 0.25, r);
      w.m.opacity = 1 - k; w.m.emissiveIntensity = 2 * (1 - k); w.m.update();
      if (k >= 1) { w.age = -1; w.e.enabled = false; }
    }
    for (const c of this.clouds) {
      c.a += dt * 0.05;
      c.e.setPosition(this.P(Math.cos(c.a) * c.r, Math.sin(c.a) * c.r, c.h)); basis(c.e, this.U, this.F);
      c.e.setLocalScale(c.s * 2.2, c.s * 0.32, c.s * 1.7);
      c.m.opacity = 0.72 * this.storm;
      c.m.emissive = new pc.Color(0.07 + 0.5 * this.flash + 0.25 * this.fire, 0.07 + 0.52 * this.flash + 0.1 * this.fire, 0.09 + 0.6 * this.flash);
      c.m.update(); c.e.enabled = this.storm > 0.02;
    }
  }

  // ——— камера ———
  private pose(T: number): [pc.Vec3, pc.Vec3] {
    const W = this.W, H = this.H, RH = this.RH;
    const hero = this.host.heroPos();
    const head = (): pc.Vec3 => this.boneP(this.bones.head, 0, 0);
    const keys: { t: number; f: () => [pc.Vec3, pc.Vec3] }[] = [
      { t: 0, f: () => [this.P(W * 4.2, W * 1.6, RH * 0.55), this.P(0, 0, RH * 0.45)] },                         // руины целиком, гроза
      { t: T_EXPLODE - 0.8, f: () => [this.P(W * 4.6, W * 0.9, RH * 0.5), this.P(0, 0, RH * 0.55)] },            // взрыв
      { t: T_RISE0 + 1.5, f: () => [this.P(W * 5.6, -W * 1.2, RH * 0.45), lerpV(this.P(0, 0, RH * 0.5), head(), ss(T_RISE0, T_RISE1, T))] },
      { t: T_RISE1 - 0.4, f: () => [this.P(W * 6.2, -W * 0.5, H * 0.3), this.P(0, 0, H * 0.55)] },
      { t: T_ROAR, f: () => [this.P(W * 4.6, W * 0.7, RH * 0.22), lerpV(this.P(0, 0, H * 0.6), head(), 0.6)] },  // снизу, рёв
      { t: T_CHEST + 0.4, f: () => this.naftCam() },   // низко у лужи: Нафт выползает, демон за ним
      { t: T_SLAM, f: () => [this.P(W * 5.4, -W * 1.6, H * 0.2), this.P(W * 0.4, 0, H * 0.35)] },
      { t: T_ORB0, f: () => { const a = (ss(T_ORB0, T_ORB1, T) * 1.6 - 0.25) * Math.PI, r = W * 6; return [this.P(Math.cos(a) * r, Math.sin(a) * r, H * 0.42), this.P(0, 0, H * 0.55)]; } },
      { t: T_ORB1, f: () => { const back = hero.clone().normalize(), fw = this.U.clone().sub(back.clone().mulScalar(this.U.dot(back))).normalize(); return [hero.clone().sub(fw.clone().mulScalar(18)).add(back.clone().mulScalar(10)), this.P(0, 0, H * 0.6)]; } },
    ];
    let i = 0;
    while (i + 1 < keys.length && T >= keys[i + 1]!.t) i++;
    const cur = keys[i]!.f();
    const bl = i > 0 ? ss(keys[i]!.t, keys[i]!.t + 1.6, T) : 1;
    if (bl >= 1) return cur;
    const prev = keys[i - 1]!.f();
    return [lerpV(prev[0], cur[0], bl), lerpV(prev[1], cur[1], bl)];
  }
  /** Кадр у лужи средней струи (к лорду): Нафт в рост человека на переднем плане, демон бьёт себя в грудь позади. */
  private naftCam(): [pc.Vec3, pc.Vec3] {
    const s = this.streams[Math.floor((this.streams.length - 1) / 2)];
    if (!s) return [this.P(this.W * 4.4, this.W * 1.8, this.H * 0.32), this.P(0, 0, this.H * 0.58)];
    const pp = s.pts[s.pts.length - 1]!, up = pp.clone().normalize();
    const out = pp.clone().sub(this.base); out.sub(up.clone().mulScalar(out.dot(up))); out.normalize();
    const side = new pc.Vec3().cross(up, out).normalize();
    const eye = pp.clone().add(out.clone().mulScalar(s.poolR * 1.6 + 16)).add(side.clone().mulScalar(6)).add(up.clone().mulScalar(6.5));
    const look = lerpV(pp.clone().add(up.clone().mulScalar(1.8)), this.boneP(this.bones.chest, 0, 0), 0.18);
    return [eye, look];
  }
  camBlend(cam: pc.Entity | null): void {
    if (!cam || this.t < 0) { this.camW = 0; return; }
    const T = this.t;
    this.camW = ss(0, 1.4, T) * (1 - ss(T_ORB1 + 0.3, T_END - 0.2, T));
    if (this.camW <= 0.001) return;
    const [eye, look] = this.pose(T);
    this.camE.setPosition(eye); this.camE.lookAt(look, eye.clone().normalize());
    const p0 = cam.getPosition().clone(), q0 = cam.getRotation().clone();
    cam.setPosition(lerpV(p0, eye, this.camW));
    cam.setRotation(new pc.Quat().slerp(q0, this.camE.getRotation(), this.camW));
  }

  private fastForward(): void {
    if (!this.done.has('boom')) { this.done.add('boom'); this.host.oldHide(true); this.shatter(); this.root!.enabled = true; }
    for (const c of this.chunks) if (c.state === 0 && c.rr < this.W * 1.7) this.launch(c, this.RH * 0.4, this.RH * 0.4);
    for (const k of ['r0', 'r1', 'wave', 'hit', 'pull0', 'pull1', 'pull2', 'pull3']) this.done.add(k);
    if (!this.done.has('oil')) { this.done.add('oil'); this.pourOil(); }
    for (const s of this.streams) s.t0 = Math.min(s.t0, this.t - s.dur - 3);
    this.host.oldFlee(false); this.depth = 0; this.storm = 1;
  }

  // ——— экран ———
  private overlay(on: boolean): void {
    if (!on) { const u = this.ui; this.ui = null; this.flashEl = null; this.ttl = null; if (u) { u.style.opacity = '0'; setTimeout(() => u.remove(), 400); } return; }
    if (this.ui) return;
    const ov = document.createElement('div');
    ov.id = 'kg-srise';
    ov.style.cssText = 'position:fixed;inset:0;z-index:2147481000;pointer-events:auto;opacity:0;transition:opacity .5s';
    const bar = 'position:absolute;left:0;right:0;height:10vh;background:#000';
    const top = document.createElement('div'); top.style.cssText = bar + ';top:0';
    const bot = document.createElement('div'); bot.style.cssText = bar + ';bottom:0';
    const ttl = document.createElement('div');
    ttl.textContent = this.why === 'fight' ? 'Сурмаг сбрасывает личину' : 'Истинный облик Сурмага';
    ttl.style.cssText = "position:absolute;left:0;right:0;bottom:calc(10vh + 14px);text-align:center;color:#ffe2b8;font:700 21px Georgia,'Times New Roman',serif;letter-spacing:3px;text-shadow:0 0 8px #000,0 0 18px #7a2a0a;opacity:0;transition:opacity 1.2s";
    const fl = document.createElement('div');
    fl.style.cssText = 'position:absolute;inset:0;background:radial-gradient(circle,#fff 0,#ffd9a8 35%,rgba(255,120,40,.55) 100%);opacity:0;pointer-events:none';
    const skip = document.createElement('div');
    skip.textContent = '⏭';
    skip.style.cssText = 'position:absolute;right:14px;bottom:calc(10vh + 12px);padding:6px 14px;border-radius:16px;border:1px solid rgba(255,230,170,.5);background:rgba(0,0,0,.45);color:#ffe9b0;font:800 18px system-ui,sans-serif';
    ov.append(top, bot, ttl, fl, skip);
    const stop = (e: Event): void => { e.stopPropagation(); e.preventDefault(); };
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel']) ov.addEventListener(ev, stop);
    skip.addEventListener('pointerdown', (e) => { stop(e); this.skip(); });
    document.body.appendChild(ov);
    requestAnimationFrame(() => { ov.style.opacity = '1'; });
    this.ui = ov; this.flashEl = fl; this.ttl = ttl;
  }
  private flashUi(k: number): void {
    const f = this.flashEl;
    if (!f) return;
    f.style.transition = 'none'; f.style.opacity = String(k);
    requestAnimationFrame(() => { f.style.transition = 'opacity 1.1s'; f.style.opacity = '0'; });
  }

  private cleanup(): void {
    this.overlay(false);
    this.host.oldFlee(false); this.host.oldHide(false);
    for (const r of this.hidden) { try { r.enabled = true; } catch { /* */ } }   // руины на месте
    if (this.ruinEnt && this.ruinScale) { try { this.ruinEnt.setLocalScale(this.ruinScale); } catch { /* */ } }
    this.ruinEnt = null; this.ruinScale = null;
    this.hidden = [];
    const kill = (e: pc.Entity | null | undefined): void => { try { e?.destroy(); } catch { /* */ } };
    kill(this.root); kill(this.frac); kill(this.heart); kill(this.heartL); kill(this.fireL);
    for (const e of this.eyes) kill(e);
    for (const b of this.bolts) kill(b.e);
    for (const c of this.clouds) kill(c.e);
    for (const c of this.chunks) kill(c.e);
    for (const p of this.puffs) kill(p.e);
    for (const e of this.embers) kill(e.e);
    for (const w of this.waves) kill(w.e);
    for (const s of this.streams) { for (const e of s.segs) kill(e); kill(s.pool); kill(s.naft?.e); }
    this.root = null; this.frac = null; this.clips = null; this.mats = []; this.eyes = []; this.heart = null; this.heartL = null; this.fireL = null;
    this.bones = { chest: null, head: null };
    this.bolts = []; this.clouds = []; this.chunks = []; this.puffs = []; this.embers = []; this.waves = []; this.streams = [];
    this.done.clear();
    this.t = -1; this.stay = 0; this.leave = -1; this.storm = 0; this.flash = 0; this.fire = 0; this.camW = 0; this.depth = 1;
    this.lastEnd = Date.now();
  }
  destroy(): void { this.cleanup(); this.snd?.destroy(); this.snd = null; }
}

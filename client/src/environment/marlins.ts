// Олег 26.10: марлины и рыбалка. Модель — Meshy «Blue Marlin» (ригнутая, SmartRig Bone_000…016; /root/work/marlin на 136:
// mprep.mjs упрощает до ~19 тыс. вершин, текстуры 1024/512, потом glbz/tools/compress.mjs).
// Как плавает марлин (тунцовый тип): корпус почти жёсткий, работает стебель хвоста и серповидный хвост — частые удары
// малой амплитуды, частота растёт со скоростью. У поверхности идёт «на плавнике»: над водой гребень (спинной плавник)
// и верхняя лопасть хвоста, за ними рябь. Уходит на глубину, разгоняется снизу и выпрыгивает: в воздухе трясёт головой,
// изгибается, иногда идёт серией низких прыжков («борзая»), падает с фонтаном брызг.
// Кости (модель: голова и копьё +Z, хвост −Z, середина корпуса y=0.822): Bone_016…Bone_009 — позвоночник к хвосту,
// Bone_007 — голова, Bone_006 — копьё, Bone_003/005 — грудные плавники. Крутим аддитивно от bind-позы (как BeastRig).
// Рыбалка: с судоверфи 1 ур. — у берега кнопка 🎣: закинуть → ждать поклёвку → «Подсекай!» → держать «Тянуть»
// (леска натягивается; покраснела — отпусти) → рыба в сумке (surv:kw-fish). Марлина видно: он подплывает к поплавку,
// на крючке выпрыгивает, на берегу бьётся.
import * as pc from 'playcanvas';
import { Q_LEVEL } from './quality';
import { relief } from './relief';
import { t } from '../i18n';
import { haptic } from '../ui/apple-polish';   // APL-UI 27.11

// ══ Параметры (крутить здесь) ══
export const FISH_ON = true;
const FISHING_ON = true;   // Олег 20.11: рыбалка включена всем   // Олег 11.11: пока только марлины в океане, рыбалку (кнопка 🎣) включим позже — одна строка
const MARLIN_URL = 'assets/models/marlin.glb';
const FISH_KEY = 'surv:kw-fish';
const POOL = [3, 3, 4, 5][Q_LEVEL] ?? 3;              // марлинов вокруг лорда
const SHOW_R = [150, 190, 230, 270][Q_LEVEL] ?? 190;  // видно до (м)
const SPAWN_MIN = 30, SPAWN_MAX = 170, KEEP_R = 300;  // где появляются и докуда живут вокруг лорда
const NEAR_WATER = 260;                               // лорд дальше от воды — марлинов нет
const SEA_FLOOR = 0.1;                                // рельеф под марлином ниже этого (в море он 0, гладь — на +0.6): вода видна, не «суша»
const DEEP = -28;                                   // марлин плавает там, где oceanScore ниже (вода тёмная, не мель)
const MID = 0.822;                                    // середина корпуса по высоте (длина модели 4.85)
const FIN = 0.88;                                     // гребень над серединой (ед. модели)
const G = 9.8;
const CAST_MIN = 6, CAST_MAX = 22;                    // заброс (м)
const BOB_SC = -12;                                   // поплавок — где вода уже видна
const MOVE_CANCEL = 1.6;                              // лорд сошёл с места — удочка сматывается
const D_MAX = 72;                                     // леска кончилась — рыба ушла

const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const _q = new pc.Quat(), _q2 = new pc.Quat();

// ── улов ──
type FishId = 'her' | 'mak' | 'tun' | 'mar';
interface FishKind { id: FishId; ic: string; kg: [number, number]; w: number; pull: number; run: number }
const KINDS: FishKind[] = [
  { id: 'her', ic: '🐟', kg: [0.3, 0.9], w: 45, pull: 0.22, run: 1.2 },
  { id: 'mak', ic: '🐟', kg: [0.8, 2.6], w: 30, pull: 0.32, run: 1.7 },
  { id: 'tun', ic: '🐠', kg: [8, 45], w: 17, pull: 0.62, run: 2.8 },
  { id: 'mar', ic: '🗡️', kg: [70, 320], w: 8, pull: 1, run: 4.3 },
];
export interface FishBag { n: number; kg: number; best: number; c: Record<FishId, number> }
export function fishBag(): FishBag {
  const c = { her: 0, mak: 0, tun: 0, mar: 0 } as Record<FishId, number>;
  try {
    const o = JSON.parse(localStorage.getItem(FISH_KEY) || '{}') || {};
    for (const k of Object.keys(c) as FishId[]) c[k] = Math.max(0, Math.floor(Number(o.c?.[k]) || 0));
    return { n: c.her + c.mak + c.tun + c.mar, kg: Math.max(0, Number(o.kg) || 0), best: Math.max(0, Number(o.best) || 0), c };
  } catch { return { n: 0, kg: 0, best: 0, c }; }
}
function fishAdd(id: FishId, kg: number): void {
  const b = fishBag();
  b.c[id] += 1; b.kg = Math.round((b.kg + kg) * 10) / 10;
  if (id === 'mar') b.best = Math.max(b.best, Math.round(kg));
  try { localStorage.setItem(FISH_KEY, JSON.stringify({ c: b.c, kg: b.kg, best: b.best })); } catch { /* */ }
}
export const fishName = (id: string): string => t('k.fish_' + id);
// FISH-WH 25.11 (Дрон: «сделать возможность перемещения рыбы на склад»): улов на складе — отдельно от сумки (surv:kw-fish-wh).
// Только перекладывание на телефоне, как CRF-WH: сколько штук и сколько кг. Часть стопки — сначала мелкая рыба, кг по среднему весу.
export const FISH_WH_KEY = 'surv:kw-fish-wh';
export function fishWh(): FishBag {
  const c = { her: 0, mak: 0, tun: 0, mar: 0 } as Record<FishId, number>;
  try {
    const o = JSON.parse(localStorage.getItem(FISH_WH_KEY) || '{}') || {};
    for (const k of Object.keys(c) as FishId[]) c[k] = Math.max(0, Math.floor(Number(o.c?.[k]) || 0));
    return { n: c.her + c.mak + c.tun + c.mar, kg: Math.max(0, Number(o.kg) || 0), best: 0, c };
  } catch { return { n: 0, kg: 0, best: 0, c }; }
}
export function fishStore(toWh: boolean, n = 1e9): boolean {
  const bag = fishBag(), wh = fishWh(), s = toWh ? bag : wh, d = toWh ? wh : bag, m = Math.min(Math.floor(n), s.n);
  if (m <= 0) return false;
  const kg = m >= s.n ? s.kg : Math.round(s.kg * m / s.n * 10) / 10;
  let r = m;
  for (const k of ['her', 'mak', 'tun', 'mar'] as FishId[]) { const x = Math.min(r, s.c[k]); s.c[k] -= x; d.c[k] += x; r -= x; }
  s.kg = m >= s.n ? 0 : Math.max(0, Math.round((s.kg - kg) * 10) / 10); d.kg = Math.round((d.kg + kg) * 10) / 10;
  try {
    localStorage.setItem(FISH_KEY, JSON.stringify({ c: bag.c, kg: bag.kg, best: bag.best }));
    localStorage.setItem(FISH_WH_KEY, JSON.stringify({ c: wh.c, kg: wh.kg }));
  } catch { return false; }
  return true;
}


export interface MarlinHost {
  app: pc.AppBase;
  R: number;
  sea: number;                                         // уровень воды над R
  heroDir(): pc.Vec3;
  heroPos(): pc.Vec3;
  heroFwd(): pc.Vec3;
  face(f: pc.Vec3): void;                              // повернуть лорда лицом к воде
  heroModel(): pc.Entity | null;
  wet(d: pc.Vec3): number;                             // oceanScore: < 0 — вода
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  cam(): pc.Entity | null;
  overlay(): HTMLElement | null;
  yardLvl(): number;                                   // 0 — своей готовой судоверфи нет
  busy(): boolean;                                     // верхом, на судне, в доме, на карте…
  mapMode(): boolean;
  say(msg: string): void;
  floatText(p: pc.Vec3, txt: string, color: string, big: boolean): void;
}

// ── скелет марлина ──
interface FB { e: pc.Entity; bind: pc.Quat; p: pc.Quat; pi: pc.Quat }
const SPINE = ['Bone_016', 'Bone_015', 'Bone_014', 'Bone_013', 'Bone_012', 'Bone_011', 'Bone_010', 'Bone_009'];
const AMP = [0.012, 0.018, 0.03, 0.055, 0.085, 0.125, 0.165, 0.23];   // тунцовый тип: перед почти не гнётся
const BEND = [0.05, 0.08, 0.12, 0.15, 0.16, 0.16, 0.14, 0.12];         // поворот/изгиб корпуса по звеньям
class FinRig {
  private sp: FB[] = [];
  private head: FB | null = null;
  private pec: FB[] = [];
  private ph = Math.random() * TAU;
  constructor(root: pc.Entity) {
    const inv = root.getRotation().clone().invert();
    const bone = (n: string): FB | null => {
      const e = root.findByName(n) as pc.Entity | null;
      if (!e || !e.parent) return null;
      const p = new pc.Quat().mul2(inv, (e.parent as pc.Entity).getRotation());
      return { e, bind: e.getLocalRotation().clone(), p, pi: p.clone().invert() };
    };
    for (const n of SPINE) { const b = bone(n); if (b) this.sp.push(b); }
    this.head = bone('Bone_007');
    for (const n of ['Bone_003', 'Bone_005']) { const b = bone(n); if (b) this.pec.push(b); }
  }
  private set(b: FB, ax: number, ay: number, az = 0): void {
    _q.setFromEulerAngles(ax * pc.math.RAD_TO_DEG, ay * pc.math.RAD_TO_DEG, az * pc.math.RAD_TO_DEG);
    _q2.mul2(b.pi, _q).mul(b.p).mul(b.bind);
    b.e.setLocalRotation(_q2);
  }
  /** hz — удары хвоста в секунду, amp — размах (1 — обычный), turn — изгиб в повороте (+ влево), arch — выгиб в прыжке,
   *  shake — тряска головой (рад). */
  update(dt: number, hz: number, amp: number, turn: number, arch: number, shake: number, pecK: number): void {
    this.ph += dt * hz * TAU;
    this.sp.forEach((b, i) => this.set(b, arch * BEND[i]!, amp * AMP[i]! * Math.sin(this.ph - i * 0.72) + turn * BEND[i]!));
    if (this.head) this.set(this.head, -arch * 0.1, -amp * 0.04 * Math.sin(this.ph + 0.6) + shake - turn * 0.1);
    this.pec.forEach((b, i) => this.set(b, 0, 0, (i ? 1 : -1) * pecK * (0.25 + 0.12 * Math.sin(this.ph * 0.5 + i))));
  }
}

// ── брызги и круги на воде: одна сетка на всё (один вызов отрисовки) ──
interface Drop { p: pc.Vec3; v: pc.Vec3; up: pc.Vec3; age: number; life: number; s: number; ring: boolean; s1: number; a: number }
class Spray {
  private max = 260;
  private d: Drop[] = [];
  private e: pc.Entity | null = null;
  private mesh: pc.Mesh | null = null;
  private P: Float32Array; private U: Float32Array; private C: Uint8ClampedArray;
  private idle = 0;
  constructor(private app: pc.AppBase) {
    this.P = new Float32Array(this.max * 12); this.U = new Float32Array(this.max * 8); this.C = new Uint8ClampedArray(this.max * 16);
  }
  private init(): void {
    if (this.e) return;
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
    const g = cv.getContext('2d')!;
    const rg = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.45, 'rgba(235,248,255,.85)'); rg.addColorStop(1, 'rgba(220,240,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    const rr = g.createRadialGradient(96, 32, 18, 96, 32, 31);
    rr.addColorStop(0, 'rgba(255,255,255,0)'); rr.addColorStop(0.55, 'rgba(255,255,255,.9)'); rr.addColorStop(0.8, 'rgba(230,245,255,.5)'); rr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rr; g.fillRect(64, 0, 64, 64);
    const tex = new pc.Texture(this.app.graphicsDevice, { width: 128, height: 64, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
    tex.setSource(cv);
    const I: number[] = [];
    for (let i = 0; i < this.max; i++) { const k = i * 4; I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    const m = new pc.Mesh(this.app.graphicsDevice);
    m.setPositions(this.P); m.setUvs(0, this.U); m.setColors32(this.C); m.setIndices(I);
    m.update(pc.PRIMITIVE_TRIANGLES);
    const mat = new pc.StandardMaterial();
    mat.useLighting = false; mat.diffuse = new pc.Color(0, 0, 0); mat.emissive = new pc.Color(1, 1, 1);
    mat.emissiveMap = tex; mat.emissiveVertexColor = true; mat.emissiveVertexColorChannel = 'rgb';
    mat.opacityMap = tex; mat.opacityMapChannel = 'a'; mat.opacityVertexColor = true; mat.opacityVertexColorChannel = 'a';
    mat.blendType = pc.BLEND_NORMAL; mat.depthWrite = false; mat.cull = pc.CULLFACE_NONE;
    mat.update();
    const mi = new pc.MeshInstance(m, mat); mi.cull = false;
    (mi as unknown as { _rlfBaked?: boolean })._rlfBaked = true;   // брызги — на ровной воде, рельеф не поднимает
    const e = new pc.Entity('kw-spray', this.app);
    e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    this.app.root.addChild(e);
    this.e = e; this.mesh = m;
  }
  /** Фонтан брызг: n капель вверх-в стороны, сила pw (м/с), размер s. */
  burst(p: pc.Vec3, up: pc.Vec3, n: number, pw: number, s: number, dirK = 0, fwd?: pc.Vec3): void {
    this.init();
    const [a, b] = basis(up);
    for (let i = 0; i < n && this.d.length < this.max; i++) {
      const ang = Math.random() * TAU, side = rnd(0.15, 0.6) * pw;
      const v = up.clone().mulScalar(pw * rnd(0.55, 1.1)).add(a.clone().mulScalar(Math.cos(ang) * side)).add(b.clone().mulScalar(Math.sin(ang) * side));
      if (fwd && dirK) v.add(fwd.clone().mulScalar(pw * dirK * rnd(0.3, 1)));
      this.d.push({ p: p.clone().add(up.clone().mulScalar(0.05)), v, up: up.clone(), age: 0, life: rnd(0.7, 1.4), s: s * rnd(0.5, 1.2), ring: false, s1: 0, a: rnd(0.7, 1) });
    }
  }
  /** Круг на воде: от r0 до r1 за life с. */
  ring(p: pc.Vec3, up: pc.Vec3, r0: number, r1: number, life: number, a = 0.8): void {
    this.init();
    if (this.d.length >= this.max) return;
    this.d.push({ p: p.clone().add(up.clone().mulScalar(0.04)), v: new pc.Vec3(), up: up.clone(), age: 0, life, s: r0, ring: true, s1: r1, a });
  }
  update(dt: number, cam: pc.Entity | null, anchor: pc.Vec3, show = true): void {
    if (!this.e || !this.mesh) return;
    if (!show) { this.d = []; this.e.enabled = false; this.idle = 2; return; }   // океан не виден (пещера, карта) — брызг нет
    if (!this.d.length) { if (this.idle++ === 1) this.e.enabled = false; return; }
    this.idle = 0; this.e.enabled = true;
    this.e.setPosition(anchor);
    const cr = cam ? cam.getWorldTransform().getX(new pc.Vec3()).normalize() : new pc.Vec3(1, 0, 0);
    const cu = cam ? cam.getWorldTransform().getY(new pc.Vec3()).normalize() : new pc.Vec3(0, 1, 0);
    const P = this.P, U = this.U, C = this.C;
    P.fill(0);
    let k = 0;
    this.d = this.d.filter((q) => (q.age += dt) < q.life);
    for (const q of this.d) {
      if (k >= this.max) break;
      const f = q.age / q.life;
      let ax: pc.Vec3, ay: pc.Vec3, sz: number, alpha: number, u0: number;
      if (q.ring) {
        [ax, ay] = basis(q.up); sz = q.s + (q.s1 - q.s) * (1 - (1 - f) * (1 - f)); alpha = q.a * (1 - f); u0 = 0.5;
      } else {
        q.v.add(q.up.clone().mulScalar(-G * dt)); q.p.add(q.v.clone().mulScalar(dt));
        ax = cr; ay = cu; sz = q.s * (1 + f * 0.8); alpha = q.a * (1 - f * f); u0 = 0;
      }
      const c = q.p.clone().sub(anchor), o = k * 12;
      for (let j = 0; j < 4; j++) {
        const sx = j === 0 || j === 3 ? -1 : 1, sy = j < 2 ? -1 : 1;
        P[o + j * 3] = c.x + (ax.x * sx + ay.x * sy) * sz; P[o + j * 3 + 1] = c.y + (ax.y * sx + ay.y * sy) * sz; P[o + j * 3 + 2] = c.z + (ax.z * sx + ay.z * sy) * sz;
        U[k * 8 + j * 2] = u0 + (sx > 0 ? 0.5 : 0); U[k * 8 + j * 2 + 1] = sy > 0 ? 1 : 0;
        C[k * 16 + j * 4] = 235; C[k * 16 + j * 4 + 1] = 246; C[k * 16 + j * 4 + 2] = 255; C[k * 16 + j * 4 + 3] = Math.round(255 * clamp(alpha, 0, 1));
      }
      k++;
    }
    for (let i = k; i < this.max; i++) for (let j = 0; j < 4; j++) C[i * 16 + j * 4 + 3] = 0;
    this.mesh.setPositions(P); this.mesh.setUvs(0, U); this.mesh.setColors32(C);
    this.mesh.update(pc.PRIMITIVE_TRIANGLES, false);
  }
  destroy(): void { this.e?.destroy(); this.e = null; this.d = []; }
}
/** Олег 11.11: рельеф поднимает всё, кроме океана; марлин живёт на ровной глади — помечаем его меши «уже поднят» (_rlfBaked). */
/** Включена ли сущность вместе со всеми родителями (океан прячут, выключая корень планеты). */
function isOn(e: pc.Entity): boolean {
  for (let x: pc.GraphNode | null = e; x; x = x.parent) if ((x as pc.Entity).enabled === false) return false;
  return true;
}
function unlift(e: pc.Entity): void {
  const all = [e, ...(e.find(() => true) as pc.Entity[])];
  for (const x of all) for (const mi of x.render?.meshInstances ?? []) (mi as unknown as { _rlfBaked?: boolean })._rlfBaked = true;
}
function basis(up: pc.Vec3): [pc.Vec3, pc.Vec3] {
  const a = new pc.Vec3().cross(up, Math.abs(up.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize();
  return [a, new pc.Vec3().cross(up, a).normalize()];
}

// ── звук: всплески и треск катушки синтезом (без файлов) ──
let actx: AudioContext | null = null, noise: AudioBuffer | null = null;
function sfx(kind: 'splash' | 'plop' | 'reel' | 'snap', g: number): void {
  if (g <= 0.01) return;
  try {
    if (!actx) { const AC = (window as any).AudioContext || (window as any).webkitAudioContext; if (!AC) return; actx = new AC(); }
    const ac = actx!;
    if (ac.state === 'suspended') void ac.resume();
    if (!noise) { noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const ch = noise.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; }
    const now = ac.currentTime, src = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain();
    src.buffer = noise; src.connect(f); f.connect(v); v.connect(ac.destination);
    const dur = kind === 'splash' ? 0.9 : kind === 'plop' ? 0.25 : kind === 'snap' ? 0.12 : 0.03;
    f.type = kind === 'reel' || kind === 'snap' ? 'highpass' : 'lowpass';
    f.frequency.setValueAtTime(kind === 'splash' ? 1800 : kind === 'plop' ? 900 : 2500, now);
    if (kind === 'splash') f.frequency.exponentialRampToValueAtTime(300, now + dur);
    v.gain.setValueAtTime(0.0001, now); v.gain.exponentialRampToValueAtTime(0.5 * g, now + 0.01); v.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.start(now, Math.random() * 0.5, dur + 0.05);
  } catch { /* звук не обязателен */ }
}

// ── марлины ──
type Mode = 'cruise' | 'deep' | 'rise' | 'air' | 'hunt' | 'hooked' | 'land' | 'gone';
interface Marlin {
  i: number; dir: pc.Vec3; fwd: pc.Vec3; h: number; vh: number; spd: number; wantSpd: number; mode: Mode; t: number; dur: number;
  sc: number; tgtH: number; turn: number; turnGoal: number; turnT: number; leaps: number; slot: number; kg: number;
  pitch: number; roll: number; rollV: number; shake: number; wakeT: number; hz: number; amp: number; arch: number; alive: boolean; lieT: number;
  goal: pc.Vec3 | null; onBite: (() => void) | null; hooked: boolean;
}
interface Slot { holder: pc.Entity; pivot: pc.Entity; body: pc.Entity; rig: FinRig; owner: number }

export class Marlins {
  private h: MarlinHost;
  private list: Marlin[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private loading = false;
  private scanT = 0;
  private waterT = 0;
  private nearWater = false;
  private oceanE: pc.Entity | null = null;   // меш океана мира (kw-ocean)
  private destroyed = false;
  readonly spray: Spray;
  readonly fishing: Fishing;

  constructor(h: MarlinHost) {
    this.h = h;
    this.spray = new Spray(h.app);
    this.fishing = new Fishing(h, this);
  }
  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(clamp(a.dot(b), -1, 1)) * this.h.R; }
  private off(c: pc.Vec3, a: number, r: number): pc.Vec3 {
    const [t1, t2] = basis(c);
    return c.clone().add(t1.mulScalar(Math.cos(a) * r / this.h.R)).add(t2.mulScalar(Math.sin(a) * r / this.h.R)).normalize();
  }
  /** Точка на поверхности воды (или выше/ниже на h). */
  surf(d: pc.Vec3, h = 0): pc.Vec3 { return d.clone().mulScalar(this.h.R + this.h.sea + h); }
  cruiseH(m: Marlin): number { return -(FIN * m.sc - 0.38); }   // гребень над водой ~40 см

  /** Олег 11.11 («марлин плывёт по воздуху и по суше»): вода тут и на экране — по карте океана (oceanScore < sc) И рельеф
   *  под точкой ниже ровной глади (океан рельефом не поднимается; где рельеф выше воды — на экране суша). */
  water(d: pc.Vec3, sc = DEEP): boolean { return this.h.wet(d) < sc && (!relief.active || relief.h(d) < SEA_FLOOR); }
  /** Для робота: рельеф под водой вокруг лорда (где по карте глубоко). */
  probe(): Record<string, unknown> {
    const hd = this.h.heroDir(), deep: number[] = [], coast: number[] = [];
    for (let k = 0; k < 800; k++) {
      const d = this.off(hd, Math.random() * TAU, rnd(5, 260)), sc = this.h.wet(d);
      if (sc < DEEP) deep.push(+relief.h(d).toFixed(2)); else if (sc < -5) coast.push(+relief.h(d).toFixed(2));
    }
    const st = (hs: number[]): Record<string, number> => { hs.sort((a, b) => a - b); const q = (f: number): number => hs[Math.floor(f * (hs.length - 1))] ?? NaN; return { n: hs.length, min: q(0), med: q(0.5), p90: q(0.9), max: q(1), up: hs.filter((h) => h >= SEA_FLOOR).length }; };
    return { active: relief.active, deep: st(deep), coast: st(coast) };
  }
  private spawnSpot(c: pc.Vec3, rMin: number, rMax: number): pc.Vec3 | null {
    for (let k = 0; k < 24; k++) {
      const d = this.off(c, Math.random() * TAU, rnd(rMin, rMax));
      if (this.water(d, DEEP - 6) && this.water(this.off(d, 0, 12)) && this.water(this.off(d, Math.PI, 12))) return d;
    }
    return null;
  }
  private roll(m: Marlin, d: pc.Vec3): void {
    const a = Math.random() * TAU, [b1, b2] = basis(d);
    m.dir = d.clone(); m.fwd = b1.mulScalar(Math.cos(a)).add(b2.mulScalar(Math.sin(a))).normalize();
    m.hooked = false;
    m.sc = rnd(0.95, 1.3); m.kg = Math.round(70 + (m.sc - 0.95) / 0.35 * 250);   // 4,6–6,3 м: крупнее жизни, как медведи — видно издали
    m.alive = true; m.goal = null; m.onBite = null; m.leaps = 0; m.roll = 0; m.rollV = 0; m.shake = 0; m.arch = 0;
    m.h = -2.5; m.vh = 0; m.spd = 2; this.set(m, Math.random() < 0.6 ? 'cruise' : 'deep');
  }
  private set(m: Marlin, mode: Mode): void {
    m.mode = mode; m.t = 0;
    if (mode === 'cruise') { m.dur = rnd(7, 16); m.tgtH = this.cruiseH(m); m.wantSpd = rnd(1.8, 3); }
    else if (mode === 'deep') { m.dur = rnd(5, 10); m.tgtH = -rnd(3, 5); m.wantSpd = rnd(3, 4.5); }
    else if (mode === 'rise') { m.dur = 6; m.tgtH = 0; m.wantSpd = rnd(8, 10); }
    else if (mode === 'hunt') { m.dur = 40; m.tgtH = this.cruiseH(m); m.wantSpd = 5; }
  }
  /** Следующее занятие; перед прыжком — иногда серия низких прыжков («борзая»). */
  private next(m: Marlin, mode: Mode): void {
    this.set(m, mode);
    m.leaps = mode === 'rise' && Math.random() < 0.4 ? Math.floor(rnd(1, 4)) : 0;
  }
  /** Прыжок прямо сейчас (из-под воды): вертикальная скорость vy, по курсу spd. */
  leap(m: Marlin, vy = rnd(6.5, 9.5), spd = rnd(5.5, 8)): void {
    // прыгает только туда, где и приземлится в воду (иначе — разворот); совсем некуда — не прыгает
    const land = (f: pc.Vec3): pc.Vec3 => m.dir.clone().add(f.clone().mulScalar(spd * 2 / this.h.R)).normalize();
    if (!this.water(land(m.fwd), DEEP + 10)) {
      const back = m.fwd.clone().mulScalar(-1);
      if (this.water(land(back), DEEP + 10)) m.fwd = back; else if (!m.hooked) { this.set(m, 'deep'); return; } else spd = 0;
    }
    m.mode = 'air'; m.t = 0; m.vh = vy; m.spd = spd; m.h = Math.max(m.h, -0.4 * m.sc);
    m.rollV = Math.random() < 0.35 ? rnd(-1, 1) * 260 : 0;   // иногда крутится вокруг себя
    const up = m.dir;
    this.spray.burst(this.surf(m.dir), up, 26, 4.2, 0.32, 0.5, m.fwd);
    this.spray.ring(this.surf(m.dir), up, 0.6, 3.2, 1.6);
    this.sound(m, 'splash', 0.7);
  }

  private steer(m: Marlin, dt: number): void {
    const H = this.h;
    m.turnT -= dt;
    if (m.turnT <= 0) { m.turnT = rnd(2.5, 6); m.turnGoal = rnd(-0.35, 0.35); }
    let want = m.turnGoal;
    if (m.goal) {   // к цели (поплавок)
      const f = m.goal.clone().sub(m.dir); f.sub(m.dir.clone().mulScalar(f.dot(m.dir)));
      if (f.lengthSq() > 1e-14) { f.normalize(); const side = new pc.Vec3().cross(m.dir, m.fwd).dot(f); want = clamp(Math.atan2(side, f.dot(m.fwd)) * 1.5, -1.2, 1.2); }
    } else {
      // мель впереди — отворачивает туда, где глубже
      const pt = (a: number): pc.Vec3 => m.dir.clone().add(this.rotT(m, a).mulScalar(16 / H.R)).normalize();
      const ahead = (a: number): number => (this.water(pt(a), 0) ? H.wet(pt(a)) : 1e3);   // рельеф выше воды — как берег
      if (ahead(0) > DEEP + 4) want = ahead(0.7) < ahead(-0.7) ? 1.2 : -1.2;
      // далеко от лорда — к нему (живут вокруг)
      if (this.arc(m.dir, H.heroDir()) > KEEP_R * 0.8) {
        const f = H.heroDir().clone().sub(m.dir); f.sub(m.dir.clone().mulScalar(f.dot(m.dir)));
        if (f.lengthSq() > 1e-14) { const side = new pc.Vec3().cross(m.dir, m.fwd).dot(f.normalize()); want = side > 0 ? 0.5 : -0.5; }
      }
    }
    m.turn += (want - m.turn) * Math.min(1, dt * 1.5);
  }
  private rotT(m: Marlin, a: number): pc.Vec3 { return new pc.Quat().setFromAxisAngle(m.dir, a * pc.math.RAD_TO_DEG).transformVector(m.fwd, new pc.Vec3()); }
  private move(m: Marlin, dt: number): void {
    const H = this.h;
    if (Math.abs(m.turn) > 1e-4) m.fwd = this.rotT(m, m.turn * dt);
    const nd = m.dir.clone().add(m.fwd.clone().mulScalar(m.spd * dt / H.R)).normalize();
    if (this.water(nd, DEEP + 10) || (m.mode === 'hooked' && this.water(nd, 0))) m.dir = nd;
    else if (m.mode === 'air') m.spd = 0;   // в прыжке к берегу — падает в воду на месте, на сушу не перелетает
    else m.turn = m.turn >= 0 ? 1.4 : -1.4;   // упёрся в мель — разворот на месте
    m.fwd.sub(m.dir.clone().mulScalar(m.fwd.dot(m.dir))).normalize();
  }

  private think(m: Marlin, dt: number): void {
    m.t += dt;
    const H = this.h;
    const under = m.mode !== 'air' && m.mode !== 'land';
    if (under) {   // плавно к глубине и скорости
      m.spd += (m.wantSpd - m.spd) * Math.min(1, dt * 1.2);
      const vh = clamp((m.tgtH - m.h) * 1.2, -2.5, 2.5);
      m.vh += (vh - m.vh) * Math.min(1, dt * 2.5); m.h += m.vh * dt;
    }
    switch (m.mode) {
      case 'cruise':
        this.steer(m, dt);
        if (m.t > m.dur) { const r = Math.random(); this.next(m, r < 0.3 ? 'deep' : r < 0.85 ? 'rise' : 'cruise'); }   // Олег 11.11: прыгают чаще — чтобы видели, что в воде есть живые
        break;
      case 'deep':
        this.steer(m, dt);
        if (m.t > m.dur) this.next(m, Math.random() < 0.4 ? 'cruise' : 'rise');
        break;
      case 'rise':   // разгон снизу к поверхности
        this.steer(m, dt);
        m.tgtH = m.t < 1.2 ? -3.5 : 1;
        if (m.t > 1.2) m.vh = Math.max(m.vh, 3.5);
        if ((m.h > -0.5 * m.sc && m.t > 1.2) || m.t > m.dur) this.leap(m, m.leaps > 0 ? rnd(4, 5.5) : undefined);
        break;
      case 'air': {
        m.vh -= G * dt; m.h += m.vh * dt;
        m.shake = Math.sin(m.t * 19) * 0.35 * Math.min(1, m.t * 3);
        m.roll += m.rollV * dt;
        if (m.h < -0.2 && m.vh < 0) {   // вход в воду
          const p = this.surf(m.dir);
          this.spray.burst(p, m.dir, 38, 5.5, 0.4, 0.4, m.fwd);
          this.spray.ring(p, m.dir, 0.8, 4.2, 2); this.spray.ring(p, m.dir, 0.3, 2.4, 1.4);
          this.sound(m, 'splash', 1);
          m.shake = 0; m.roll = 0; m.rollV = 0;
          if (m.hooked) { m.mode = 'hooked'; m.t = 0; break; }
          if (m.leaps > 0) { m.leaps--; m.mode = 'rise'; m.t = 1.0; m.tgtH = 1; m.dur = 4; }
          else { this.set(m, 'deep'); m.vh = -2.5; }
        }
        break;
      }
      case 'hunt': {   // к поплавку на плавнике
        const d = m.goal ? this.arc(m.dir, m.goal) : 99;
        this.steer(m, dt);
        m.wantSpd = d < 12 ? 3.2 : 5.5;
        if (d < 1.8 || m.t > m.dur) { const cb = m.onBite; m.onBite = null; m.goal = null; this.set(m, 'cruise'); if (cb && d < 1.8) cb(); }
        break;
      }
      case 'hooked':   // ведёт рыбалка (place), здесь только глубина
        m.tgtH = this.cruiseH(m) - 0.15; m.wantSpd = 0;
        m.wakeT -= dt;
        if (m.wakeT <= 0) { m.wakeT = 0.18; const p = this.surf(m.dir); this.spray.burst(p, m.dir, 3, 2.2, 0.22); this.spray.ring(p, m.dir, 0.4, 1.8, 1, 0.6); }
        break;
      case 'land':   // на берегу бьётся
        m.lieT -= dt;
        if (m.lieT <= 0) { m.mode = 'gone'; m.alive = false; m.t = 0; }
        break;
      case 'gone':
        if (m.t > 25) { const d = this.spawnSpot(H.heroDir(), 80, SPAWN_MAX); if (d) this.roll(m, d); else m.t = 0; }
        break;
    }
    if (m.mode !== 'hooked' && m.mode !== 'land' && m.mode !== 'gone') this.move(m, dt);
    // гребень режет воду — рябь и капли
    if (under && m.mode !== 'hooked' && m.h > -(FIN * m.sc) && m.spd > 0.8) {
      m.wakeT -= dt;
      if (m.wakeT <= 0) {
        m.wakeT = 0.32 / Math.max(0.6, m.spd / 2.5);
        const fp = m.dir.clone().add(m.fwd.clone().mulScalar(0.4 * m.sc / H.R)).normalize();
        this.spray.ring(this.surf(fp), fp, 0.15, 1.3 + m.spd * 0.25, 1.4, 0.55);
        if (m.spd > 2.5) this.spray.burst(this.surf(fp), fp, 1, 1.2, 0.14);
      }
    }
    // вид: частота ударов хвоста от скорости, в воздухе — бешено, на берегу — бьётся
    const air = m.mode === 'air', land = m.mode === 'land';
    m.hz = land ? 2.6 : air ? 4.5 : m.mode === 'hooked' ? 3.6 : 0.7 + m.spd * 0.42;
    m.amp = land ? 2.2 * (Math.sin(m.t * 1.7) > -0.2 ? 1 : 0.15) : air ? 1.5 : m.mode === 'hooked' ? 1.6 : 0.75 + Math.min(0.6, m.spd * 0.06);
    m.arch = air ? clamp(m.vh / 9, -1, 1) * 0.7 : land ? Math.sin(m.t * 2.6) * 0.6 : 0;
    m.pitch = land ? 0 : air ? Math.atan2(m.vh, Math.max(1, m.spd)) : clamp(Math.atan2(m.vh, Math.max(1.5, m.spd)), -0.5, 0.5);
  }
  private sound(m: Marlin, k: 'splash' | 'plop', g: number): void {
    const d = this.arc(m.dir, this.h.heroDir());
    if (d < 120 && !this.h.mapMode()) sfx(k, g * (1 - d / 120) ** 1.5);
  }

  private makeSlot(): Slot | null {
    if (!this.res) return null;
    const body = this.res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
    unlift(body);   // Олег 11.11: рельеф не поднимает марлина — он на ровной глади океана, как вода
    const holder = new pc.Entity('kw-marlin', this.h.app), pivot = new pc.Entity('kw-marlin-p', this.h.app);
    holder.addChild(pivot); pivot.addChild(body);
    body.setLocalPosition(0, -MID, 0);
    this.h.app.root.addChild(holder);
    holder.enabled = false;
    return { holder, pivot, body, rig: new FinRig(body), owner: -1 };
  }
  private draw(m: Marlin, dt: number, hd: pc.Vec3, map: boolean): void {
    const vis = !map && m.alive && this.arc(m.dir, hd) < SHOW_R && (m.mode === 'air' || m.mode === 'land' || m.h > -6) && (m.mode === 'land' || this.water(m.dir, 0));
    if (!vis) { if (m.slot >= 0) { this.pool[m.slot]!.owner = -1; this.pool[m.slot]!.holder.enabled = false; m.slot = -1; } return; }
    if (m.slot < 0) {
      let si = this.pool.findIndex((s) => s.owner < 0);
      if (si < 0 && this.pool.length < POOL + 1) { const s = this.makeSlot(); if (s) { this.pool.push(s); si = this.pool.length - 1; } }
      if (si < 0) return;
      this.pool[si]!.owner = m.i; m.slot = si;
    }
    const sl = this.pool[m.slot]!, H = this.h;
    if (!sl.holder.enabled) sl.holder.enabled = true;
    const land = m.mode === 'land';
    sl.holder.setPosition(land ? m.dir.clone().mulScalar(H.R + Math.max(0, relief.h(m.dir)) + 0.42 * m.sc) : this.surf(m.dir, m.h));   // на берегу — сами по рельефу
    H.orient(sl.holder, m.dir, 0, m.fwd);
    sl.holder.setLocalScale(m.sc, m.sc, m.sc);
    sl.pivot.setLocalEulerAngles(0, 0, 0);
    const bank = land ? 90 : clamp(-m.turn * 22, -30, 30) + m.roll;
    sl.pivot.rotateLocal(-m.pitch * pc.math.RAD_TO_DEG, 0, bank);
    sl.rig.update(dt, m.hz, m.amp, clamp(m.turn * 0.8, -0.6, 0.6), m.arch, m.shake, m.mode === 'air' ? 1 : 0.3);
  }
  /** Точка копья/пасти (за неё держится леска). */
  mouth(m: Marlin): pc.Vec3 { return this.surf(m.dir, m.h + Math.sin(m.pitch) * 1.6 * m.sc).add(m.fwd.clone().mulScalar(Math.cos(m.pitch) * 1.5 * m.sc)); }

  // ── для рыбалки ──
  /** Марлин плывёт к поплавку; когда возьмёт — cb. null — рядом глубокой воды нет. */
  hunt(bob: pc.Vec3, cb: () => void): Marlin | null {
    if (!this.res && !this.loading) this.load();
    let best: Marlin | null = null, bd = 170;
    for (const m of this.list) {
      if (!m.alive || (m.mode !== 'cruise' && m.mode !== 'deep')) continue;
      const d = this.arc(m.dir, bob); if (d < bd) { bd = d; best = m; }
    }
    if (!best) {
      const sp = this.spawnSpot(bob, 30, 60);
      if (!sp) return null;
      best = this.list.find((m) => !m.alive || m.mode === 'gone') ?? null;
      if (!best && this.list.length < POOL + 1) { best = this.blank(); this.list.push(best); }
      if (!best) return null;
      this.roll(best, sp);
    }
    best.goal = bob.clone(); best.onBite = cb; this.set(best, 'hunt');
    if (best.h < this.cruiseH(best) - 1) best.h = this.cruiseH(best) - 1;
    return best;
  }
  hook(m: Marlin): void { m.mode = 'hooked'; m.t = 0; m.hooked = true; m.goal = null; m.onBite = null; }
  release(m: Marlin): void { m.hooked = false; m.goal = null; m.onBite = null; if (m.mode !== 'gone' && m.mode !== 'land') { this.set(m, 'deep'); m.wantSpd = 7; m.turn = rnd(-1, 1); } }
  /** На крючке: поставить у конца лески, курсом прочь от лорда. */
  place(m: Marlin, d: pc.Vec3, away: pc.Vec3): void {
    if (m.mode === 'air') { const nd = d.clone(); m.dir.lerp(m.dir, nd, 0.5).normalize(); }
    else m.dir = d.clone();
    m.fwd.lerp(m.fwd, away, 0.08); m.fwd.sub(m.dir.clone().mulScalar(m.fwd.dot(m.dir))).normalize();
  }
  /** Вытащили на берег. */
  land(m: Marlin, d: pc.Vec3, fwd: pc.Vec3): void {
    m.hooked = false; m.mode = 'land'; m.t = 0; m.lieT = 3.2; m.dir = d.clone(); m.fwd = fwd.clone(); m.roll = 0; m.turn = 0;
    this.spray.burst(this.surf(d), d, 20, 3.5, 0.3); sfx('splash', 0.8);
  }
  private blank(): Marlin {
    return { i: this.list.length, dir: new pc.Vec3(0, 1, 0), fwd: new pc.Vec3(1, 0, 0), h: -3, vh: 0, spd: 2, wantSpd: 2, mode: 'deep', t: 0, dur: 5,
      sc: 0.7, tgtH: -3, turn: 0, turnGoal: 0, turnT: 0, leaps: 0, slot: -1, kg: 100, pitch: 0, roll: 0, rollV: 0, shake: 0, wakeT: 0, hz: 1, amp: 1, arch: 0,
      alive: false, lieT: 0, goal: null, onBite: null, hooked: false } as Marlin;
  }
  private load(): void {
    this.loading = true;
    void this.h.loadGlb(MARLIN_URL).then((r) => { if (r && !this.destroyed) this.res = r; else this.loading = false; });
  }
  private scan(hd: pc.Vec3): void {
    this.waterT -= 1;
    if (this.waterT <= 0) {   // есть ли вода рядом (раз в ~4 с)
      this.waterT = 10;
      this.nearWater = this.h.wet(hd) < 40 || !!this.spawnSpot(hd, 20, NEAR_WATER);
    }
    if (!this.nearWater) return;
    if (!this.res) { if (!this.loading) this.load(); return; }
    while (this.list.length < POOL) this.list.push(this.blank());
    for (const m of this.list) {
      if (m.hooked || m.mode === 'land' || m.mode === 'hunt') continue;
      const far = !m.alive || this.arc(m.dir, hd) > KEEP_R;
      if (far && (m.mode !== 'gone' || m.t > 20)) { const d = this.spawnSpot(hd, SPAWN_MIN, SPAWN_MAX); if (d) this.roll(m, d); }
    }
  }

  update(dt: number): void {
    if (!FISH_ON || this.destroyed) return;
    try {
      // Олег 11.11 («марлин плывёт по воздуху и по суше»): в пещере мир с океаном выключен (caveLook), а марлины висят
      // в корне сцены — видны без воды. Теперь марлины и брызги видны, только пока сам океан отрисован.
      const H = this.h, hd = H.heroDir();
      dt = Math.min(dt, 0.1);
      this.scanT -= dt;
      if (this.scanT <= 0) {
        this.scanT = 0.4;
        if (!this.oceanE || !this.oceanE.parent) this.oceanE = H.app.root.findByName('kw-ocean') as pc.Entity | null;
        this.scan(hd);
      }
      const sea = !!this.oceanE && isOn(this.oceanE), map = H.mapMode() || !sea;
      for (const m of this.list) { if (m.alive || m.mode === 'gone') this.think(m, dt); if (this.res) this.draw(m, dt, hd, map); }
      if (FISHING_ON) this.fishing.update(dt);
      this.spray.update(dt, H.cam(), H.heroPos(), sea && !H.mapMode());
    } catch (e) { console.warn('[marlin]', e); }
  }
  info(): Record<string, unknown> {
    const hd = this.h.heroDir();
    return { res: !!this.res, water: this.nearWater, n: this.list.length, fish: this.fishing.info(),
      m: this.list.map((m) => ({ i: m.i, mode: m.mode, alive: m.alive, d: Math.round(this.arc(m.dir, hd)), h: +m.h.toFixed(2), spd: +m.spd.toFixed(1), slot: m.slot, kg: m.kg })) };
  }
  /** Для робота: ближайший живой марлин. */
  nearest(): Marlin | null {
    const hd = this.h.heroDir(); let b: Marlin | null = null, bd = 1e9;
    for (const m of this.list) if (m.alive && !m.hooked) { const d = this.arc(m.dir, hd); if (d < bd) { bd = d; b = m; } }
    return b;
  }
  destroy(): void {
    this.destroyed = true;
    this.fishing.destroy();
    for (const s of this.pool) s.holder.destroy();
    this.pool = []; this.list = [];
    this.spray.destroy();
  }
}

// ══ Рыбалка ══
type FState = 'off' | 'cast' | 'wait' | 'bite' | 'fight' | 'land';
class Fishing {
  private st: FState = 'off';
  private t = 0;
  private spot: pc.Vec3 | null = null;     // где стоит лорд
  private away = new pc.Vec3();            // к воде
  private bob = new pc.Vec3(0, 1, 0);      // поплавок (направление)
  private castD = 10;
  private biteAt = 0;
  private kind: FishKind = KINDS[0]!;
  private kg = 1;
  private marlin: Marlin | null = null;
  private dist = 10;                       // до рыбы (м)
  private tens = 0;                        // натяжение 0…1
  private hold = false;
  private pullT = 0; private pulling = false; private stamina = 1;
  private leapT = 6;
  private reelT = 0;
  private sway = 0;
  private rod: pc.Entity | null = null;
  private bobE: pc.Entity | null = null;
  private btn: HTMLDivElement | null = null;
  private panel: HTMLDivElement | null = null;
  private checkT = 0;
  private canHere = false;
  private waterDir: pc.Vec3 | null = null;
  private waterD = 0;
  private hintT = 0;
  private tipP = new pc.Vec3();
  private landT = 0;
  private why = '';   // почему удочка смотана в последний раз (для робота)

  constructor(private h: MarlinHost, private M: Marlins) {}

  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(clamp(a.dot(b), -1, 1)) * this.h.R; }
  private at(c: pc.Vec3, f: pc.Vec3, r: number, side = 0, s?: pc.Vec3): pc.Vec3 {
    const v = c.clone().add(f.clone().mulScalar(r / this.h.R));
    if (side && s) v.add(s.clone().mulScalar(side / this.h.R));
    return v.normalize();
  }
  /** Ближайшая вода от лорда: направление и расстояние до места, где поплавок будет виден на воде. */
  private findWater(): void {
    const H = this.h, hd = H.heroDir(), [a, b] = basis(hd), hf = H.heroFwd();
    let best: { f: pc.Vec3; d: number; s: number } | null = null;
    for (let k = 0; k < 24; k++) {
      const ang = k / 24 * TAU, f = a.clone().mulScalar(Math.cos(ang)).add(b.clone().mulScalar(Math.sin(ang))).normalize();
      for (let r = CAST_MIN; r <= CAST_MAX; r += 2) {
        if (H.wet(this.at(hd, f, r)) < BOB_SC) {
          const s = r - 5 * f.dot(hf);   // ближе и по взгляду — лучше
          if (!best || s < best.s) best = { f, d: r, s };
          break;
        }
      }
    }
    this.waterDir = best ? best.f : null; this.waterD = best ? best.d : 0;
  }

  // ── кнопка и окно ──
  private css(): void {
    if (document.getElementById('kg-fish-css')) return;
    const cs = document.createElement('style'); cs.id = 'kg-fish-css';
    cs.textContent = '.kg-fish{position:absolute;right:96px;top:28%;z-index:6;width:62px;height:62px;border-radius:50%;background:rgba(10,30,46,.66);border:1px solid rgba(120,210,255,.8);box-shadow:0 0 10px rgba(80,180,255,.35);display:flex;align-items:center;justify-content:center;font:30px system-ui;touch-action:none;pointer-events:auto;cursor:pointer;user-select:none;-webkit-user-select:none}'
      + '.kg-fish.dim{opacity:.55;filter:grayscale(.6)}.kg-fish.hot{animation:kgfh .45s infinite alternate;border-color:#ffd24a;box-shadow:0 0 18px rgba(255,210,74,.9)}.kg-fish.pull{width:80px;height:80px;margin:-9px -9px 0 0;background:rgba(14,60,30,.75);border-color:#9effa8}.kg-fish.pull.on{background:rgba(40,120,50,.85);transform:scale(.94)}'
      + '@keyframes kgfh{from{transform:scale(1)}to{transform:scale(1.14)}}'
      + '.kg-fish i{position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:3px;white-space:nowrap;font:800 12px system-ui,sans-serif;font-style:normal;color:#d8f2ff;text-shadow:0 1px 3px #000,0 0 4px #000;pointer-events:none}'
      + '.kg-fishp{position:absolute;left:50%;top:60px;transform:translateX(-50%);z-index:6;width:min(46vw,380px);padding:6px 10px 8px;border-radius:10px;background:rgba(6,20,32,.72);border:1px solid rgba(120,210,255,.55);color:#e6f6ff;font:700 12px system-ui,sans-serif;text-align:center;pointer-events:none;text-shadow:0 1px 2px #000}'
      + '.kg-fishp .bar{position:relative;height:12px;margin:5px 0 3px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden}.kg-fishp .bar b{position:absolute;left:0;top:0;bottom:0;border-radius:6px}'
      + '.kg-fishp .bar u{position:absolute;left:75%;top:0;bottom:0;width:2px;background:rgba(255,80,60,.9)}.kg-fishp .hot{color:#ff8a70}';
    document.head.appendChild(cs);
  }
  private ui(): void {
    const ov = this.h.overlay();
    if (!ov) return;
    this.css();
    const show = this.st !== 'off' || this.canHere;
    if (!this.btn) {
      const b = document.createElement('div'); b.className = 'kg-fish';
      b.appendChild(document.createElement('span'));
      b.appendChild(document.createElement('i'));
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* */ } this.down(); });
      const up = (e: PointerEvent): void => { e.stopPropagation(); this.up(e.type === 'pointerup'); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      this.btn = b;
    }
    const b = this.btn;
    if (!show) { if (b.parentElement) b.remove(); this.panelSet(null); return; }
    if (b.parentElement !== ov) ov.appendChild(b);
    const lvl = this.h.yardLvl();
    const [ic, lb] = this.st === 'off' ? ['🎣', lvl ? t('k.fish_cast') : t('k.fish_need_yard')]
      : this.st === 'cast' || this.st === 'wait' ? ['🎣', t('k.fish_reel_in')]
        : this.st === 'bite' ? ['❗', t('k.fish_strike')]
          : this.st === 'fight' ? ['🎣', t('k.fish_pull')] : ['🐟', ''];
    const sp = b.firstChild as HTMLSpanElement, i = b.lastChild as HTMLElement;
    if (sp.textContent !== ic) sp.textContent = ic;
    if (i.textContent !== lb) i.textContent = lb;
    b.classList.toggle('dim', this.st === 'off' && !lvl);
    b.classList.toggle('hot', this.st === 'bite');
    b.classList.toggle('pull', this.st === 'fight');
    b.classList.toggle('on', this.st === 'fight' && this.hold);
    // окно схватки
    if (this.st === 'fight') {
      const hot = this.tens > 0.75, col = hot ? '#ff5a3c' : this.tens > 0.5 ? '#ffd24a' : '#5fe07a';
      this.panelSet(`${this.kind.ic} <b>${this.marlin ? fishName('mar') : t('k.fish_on_hook')}</b> · ${Math.round(this.dist)} ${t('k.fish_m')}`
        + `<div class="bar"><b style="width:${Math.round(this.tens * 100)}%;background:${col}"></b><u></u></div>`
        + `<span class="${hot ? 'hot' : ''}">${hot ? t('k.fish_let_go') : this.pulling ? t('k.fish_jerk') : t('k.fish_hold_hint')}</span>`);
    } else if (this.st === 'wait' || this.st === 'cast') this.panelSet(`🎣 ${t('k.fish_wait')}`);
    else if (this.st === 'bite') this.panelSet(`❗ <b>${t('k.fish_bite')}</b>`);
    else this.panelSet(null);
  }
  private lastPanel = '';
  private panelSet(html: string | null): void {
    const ov = this.h.overlay();
    if (!html) { if (this.panel?.parentElement) this.panel.remove(); this.lastPanel = ''; return; }
    if (!this.panel) { this.panel = document.createElement('div'); this.panel.className = 'kg-fishp'; }
    if (ov && this.panel.parentElement !== ov) ov.appendChild(this.panel);
    if (html !== this.lastPanel) { this.panel.innerHTML = html; this.lastPanel = html; }
  }

  private down(): void {
    if (this.st === 'fight') { this.hold = true; return; }
  }
  private up(tap: boolean): void {
    if (this.st === 'fight') { this.hold = false; return; }
    if (!tap) return;
    if (this.st === 'off') this.cast();
    else if (this.st === 'cast' || this.st === 'wait') this.stop(t('k.fish_reeled'));
    else if (this.st === 'bite') this.strike();
  }

  /** Закинуть удочку. */
  cast(): boolean {
    const H = this.h;
    if (!H.yardLvl()) { H.say('⚓ ' + t('k.fish_need_yard_long')); return false; }
    if (H.busy()) return false;
    this.findWater();
    if (!this.waterDir) { H.say('🎣 ' + t('k.fish_no_water')); return false; }
    const hd = H.heroDir();
    this.spot = hd.clone(); this.away = this.waterDir.clone();
    H.face(this.away.clone());
    this.castD = clamp(this.waterD + rnd(2, 7), CAST_MIN, CAST_MAX + 6);
    // поплавок дальше, если там ещё вода
    let d = this.at(hd, this.away, this.castD);
    if (H.wet(d) > BOB_SC) { this.castD = this.waterD + 1; d = this.at(hd, this.away, this.castD); }
    this.bob = d;
    this.st = 'cast'; this.t = 0;
    this.ensureGear();
    sfx('reel', 0.4);
    return true;
  }
  private pick(): void {
    const lvl = Math.max(1, this.h.yardLvl());
    const w = KINDS.map((k) => (k.id === 'mar' ? k.w + 2 * (lvl - 1) : k.w));
    let r = Math.random() * w.reduce((a, b) => a + b, 0), i = 0;
    while (i < w.length - 1 && (r -= w[i]!) > 0) i++;
    this.kind = KINDS[i]!;
    this.kg = Math.round(rnd(this.kind.kg[0], this.kind.kg[1]) * 10) / 10;
  }
  private startWait(): void {
    this.st = 'wait'; this.t = 0;
    this.pick();
    const lvl = Math.max(1, this.h.yardLvl());
    this.biteAt = rnd(3, 9) / (1 + 0.15 * (lvl - 1));
    this.marlin = null;
    if (this.kind.id === 'mar') {   // марлин виден — плывёт к поплавку
      const m = this.M.hunt(this.bob, () => { if (this.st === 'wait' && this.marlin === m) this.bite(); });
      if (m) { this.marlin = m; this.kg = m.kg; this.biteAt = 1e9; }
      else { this.kind = KINDS[2]!; this.kg = Math.round(rnd(this.kind.kg[0], this.kind.kg[1]) * 10) / 10; }
    }
  }
  private bite(): void {
    this.st = 'bite'; this.t = 0;
    const up = this.bob, p = this.M.surf(up);
    this.M.spray.burst(p, up, this.marlin ? 18 : 5, this.marlin ? 3.5 : 1.6, 0.22);
    this.M.spray.ring(p, up, 0.2, this.marlin ? 2.6 : 1.2, 1.1);
    sfx('plop', 0.8);
    haptic('medium');   // APL-UI 27.11: общая обёртка
  }
  private strike(): void {
    const H = this.h;
    if (this.st !== 'bite') return;
    this.st = 'fight'; this.t = 0; this.hold = false; this.tens = 0.15; this.stamina = 1; this.pulling = true; this.pullT = rnd(1, 2);
    this.dist = this.castD + (this.marlin ? 14 : this.kind.id === 'tun' ? 6 : 0);
    this.leapT = rnd(1.2, 2.5);
    if (this.marlin) { this.M.hook(this.marlin); this.M.leap(this.marlin, rnd(7, 9), 3); }   // подсёк — марлин свечкой из воды
    H.say(`🎣 ${t('k.fish_hooked')}`);
  }
  /** Смотать / сорвалась / оборвал. */
  stop(msg?: string): void {
    this.why = `${this.st}: ${msg ?? ''}`;
    if (this.marlin) { this.M.release(this.marlin); this.marlin = null; }
    this.st = 'off'; this.t = 0; this.hold = false; this.tens = 0;
    this.gear(false);
    if (msg) this.h.say('🎣 ' + msg);
  }
  private caught(): void {
    const H = this.h, k = this.kind;
    fishAdd(k.id, this.kg);
    const p = H.heroPos().clone().add(H.heroDir().clone().mulScalar(2.4));
    H.floatText(p, `🎒 +${k.ic} ${fishName(k.id)} ${this.kg} ${t('k.fish_kg')}`, '#9fe8ff', k.id === 'mar' || k.id === 'tun');
    H.say(`🎣 ${t('k.fish_caught', { f: fishName(k.id), kg: this.kg })}`);
    haptic('success');   // APL-UI 27.11
  }

  // ── удочка, поплавок, леска ──
  private ensureGear(): void {
    const app = this.h.app;
    if (!this.rod) {
      const m = new pc.StandardMaterial(); m.diffuse = new pc.Color(0.32, 0.2, 0.1); m.gloss = 0.4; m.update();
      const e = new pc.Entity('kw-rod', app); e.addComponent('render', { type: 'cylinder', material: m, castShadows: false });
      app.root.addChild(e); this.rod = e;
      const bm = new pc.StandardMaterial(); bm.diffuse = new pc.Color(0.95, 0.2, 0.12); bm.emissive = new pc.Color(0.35, 0.05, 0.02); bm.update();
      const b = new pc.Entity('kw-bob', app); b.addComponent('render', { type: 'sphere', material: bm, castShadows: false });
      b.setLocalScale(0.22, 0.3, 0.22);
      app.root.addChild(b); this.bobE = b;
    }
    this.gear(true);
  }
  private gear(on: boolean): void { if (this.rod) this.rod.enabled = on; if (this.bobE) this.bobE.enabled = on; }
  private handPos(): pc.Vec3 {
    const H = this.h, hm = H.heroModel(), hp = H.heroPos(), up = H.heroDir(), f = H.heroFwd();
    const hb = hm?.findByName('RightHand') as pc.Entity | null;
    if (hb) return hb.getPosition().clone();
    const side = new pc.Vec3().cross(f, up).normalize();
    return hp.clone().add(up.clone().mulScalar(1.1)).add(f.clone().mulScalar(0.35)).add(side.mulScalar(0.25));
  }
  private drawGear(dt: number): void {
    const H = this.h;
    if (!this.rod || !this.bobE) return;
    const up = H.heroDir(), f = this.away, base = this.handPos();
    // поза удилища: замах назад и бросок; в схватке гнётся к рыбе
    let el = 0.95, fw = 0.55;
    if (this.st === 'cast') { const k = this.t / 0.9; if (k < 0.35) { el = 1.45; fw = -0.25; } else { const q = Math.min(1, (k - 0.35) / 0.25); el = 1.45 - 0.9 * q; fw = -0.25 + 1.1 * q; } }
    else if (this.st === 'fight') { el = 0.75 + 0.35 * (1 - this.tens) + (this.hold ? 0.25 : 0); fw = 0.7; this.sway += dt * (this.pulling ? 9 : 3); }
    else if (this.st === 'bite') { el = 0.8 + Math.sin(this.t * 30) * 0.05; }
    const side = new pc.Vec3().cross(f, up).normalize();
    const dir = f.clone().mulScalar(fw).add(up.clone().mulScalar(el)).add(side.mulScalar(this.st === 'fight' ? Math.sin(this.sway) * 0.15 * this.tens : 0)).normalize();
    const L = 2.7, tip = base.clone().add(dir.clone().mulScalar(L));
    this.tipP.copy(tip);
    this.rod.setPosition(base.clone().add(dir.clone().mulScalar(L / 2)));
    const ax = new pc.Vec3().cross(pc.Vec3.UP, dir), dot = clamp(pc.Vec3.UP.dot(dir), -1, 1);
    if (ax.lengthSq() < 1e-8) this.rod.setRotation(pc.Quat.IDENTITY); else this.rod.setRotation(_q.setFromAxisAngle(ax.normalize(), Math.acos(dot) * pc.math.RAD_TO_DEG));
    this.rod.setLocalScale(0.035, L, 0.035);
    // поплавок
    let bp: pc.Vec3;
    if (this.st === 'cast') {
      const k = clamp((this.t - 0.45) / 0.55, 0, 1), end = this.M.surf(this.bob, 0.05);
      bp = tip.clone().lerp(tip, end, k).add(up.clone().mulScalar(Math.sin(k * Math.PI) * 4));
      if (k <= 0) bp = tip.clone();
    } else if (this.st === 'fight' && this.marlin) bp = this.M.mouth(this.marlin);
    else {
      const dip = this.st === 'bite' ? -0.22 - 0.1 * Math.sin(this.t * 25) : Math.sin(this.t * 2.2) * 0.03;
      bp = this.M.surf(this.bob, 0.05 + dip);
    }
    this.bobE.enabled = !(this.st === 'fight' && this.marlin);
    this.bobE.setPosition(bp);
    // леска с провисом
    const sag = this.st === 'fight' ? 0.6 * (1 - this.tens) : this.st === 'cast' ? 0 : 0.9;
    const pts: pc.Vec3[] = [], cols: pc.Color[] = [], col = new pc.Color(0.85, 0.9, 0.95);
    const N = 10;
    let prev = relief.lift(tip, new pc.Vec3());
    for (let i = 1; i <= N; i++) {
      const k = i / N, p = tip.clone().lerp(tip, bp, k).sub(up.clone().mulScalar(Math.sin(k * Math.PI) * sag));
      const lp = relief.lift(p, new pc.Vec3());
      pts.push(prev, lp); cols.push(col, col); prev = lp;
    }
    try { H.app.drawLines(pts, cols, true); } catch { /* */ }
  }

  // ── каждый кадр ──
  update(dt: number): void {
    const H = this.h;
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = 0.5;
      const ok = FISH_ON && !H.busy() && !H.mapMode() && H.wet(H.heroDir()) > BOB_SC;
      if (ok && this.st === 'off') this.findWater();
      this.canHere = ok && !!this.waterDir && this.st === 'off';
      if (this.canHere && H.yardLvl() && this.hintT <= 0) { this.hintT = 1; H.say('🎣 ' + t('k.fish_hint_shore')); }
    }
    if (this.st !== 'off') {
      // сошёл с места, сел на коня, открыл карту — удочка сматывается
      if (!this.spot || this.arc(H.heroDir(), this.spot) > MOVE_CANCEL || H.busy()) { this.stop(this.st === 'fight' ? t('k.fish_gone') : t('k.fish_reeled')); }
      else this.tick(dt);
    }
    if (this.st !== 'off' && !H.mapMode()) this.drawGear(dt); else this.gear(false);
    this.ui();
  }
  private tick(dt: number): void {
    const H = this.h;
    this.t += dt;
    switch (this.st) {
      case 'cast':
        if (this.t > 1) {
          const p = this.M.surf(this.bob); this.M.spray.burst(p, this.bob, 6, 1.5, 0.16); this.M.spray.ring(p, this.bob, 0.15, 1.1, 1.2); sfx('plop', 0.5);
          this.startWait();
        }
        break;
      case 'wait':
        if (Math.random() < dt * 0.4) this.M.spray.ring(this.M.surf(this.bob), this.bob, 0.1, 0.6, 1, 0.4);
        if (this.t > this.biteAt) this.bite();
        if (this.marlin && (!this.marlin.alive || this.marlin.mode !== 'hunt') && this.t > 2) { this.marlin = null; this.kind = KINDS[2]!; this.biteAt = this.t + rnd(2, 5); }
        break;
      case 'bite':
        if (this.t > (this.marlin ? 1.9 : 1.4)) {   // не успел — сорвалась
          if (this.marlin) { this.M.release(this.marlin); this.marlin = null; }
          H.say('🎣 ' + t('k.fish_missed'));
          this.st = 'wait'; this.t = 0; this.pick(); this.biteAt = rnd(3, 7);
          if (this.kind.id === 'mar') this.kind = KINDS[1]!;
        }
        break;
      case 'fight': this.fight(dt); break;
      case 'land':
        this.landT -= dt;
        if (this.landT <= 0) { this.st = 'off'; this.gear(false); }
        break;
    }
  }
  private fight(dt: number): void {
    const k = this.kind, mar = !!this.marlin;
    // рыба то дёргает, то устаёт
    this.pullT -= dt;
    if (this.pullT <= 0) { this.pulling = !this.pulling; this.pullT = this.pulling ? rnd(1.1, 2.4) : rnd(1.5, 3); }
    const P = (this.pulling ? 1 : 0.18) * k.pull * (0.55 + 0.45 * this.stamina);
    this.stamina = Math.max(0, this.stamina - dt * (this.pulling ? 1 / 45 : 1 / 120));
    if (this.hold) {
      this.tens += dt * (this.pulling ? 0.48 * P / Math.max(0.2, k.pull) * (0.15 + 0.85 * k.pull) : -0.18);
      const reel = this.pulling ? (mar ? 0 : 1.2) : (mar ? 3.3 : 4.2);
      this.dist -= reel * dt;
      this.reelT -= dt; if (this.reelT <= 0) { this.reelT = 0.09; sfx('reel', 0.25); }
    } else {
      this.tens -= dt * 1.0;
      this.dist += k.run * (this.pulling ? 0.65 : 0.12) * dt;
    }
    this.tens = clamp(this.tens, 0, 1.05);
    if (this.tens >= 1) { sfx('snap', 0.9); this.stop(t('k.fish_snap')); return; }
    if (this.dist > D_MAX) { this.stop(t('k.fish_gone')); return; }
    // где рыба: прочь от берега, с качанием вбок
    const H = this.h, hd = this.spot!, side = new pc.Vec3().cross(hd, this.away).normalize();
    const lat = Math.sin(this.t * 0.45) * Math.min(this.dist * 0.3, 9);
    let d = this.at(hd, this.away, Math.max(1, this.dist), lat, side);
    if (H.wet(d) > BOB_SC + 4) d = this.at(hd, this.away, Math.max(1, this.dist));
    this.bob = d;
    if (this.marlin) {
      this.M.place(this.marlin, d, this.away);
      this.leapT -= dt;
      if (this.leapT <= 0 && this.marlin.mode === 'hooked' && this.dist > 7) { this.leapT = rnd(4.5, 9); this.M.leap(this.marlin, rnd(5.5, 8.5), 2); this.pulling = true; this.pullT = rnd(1.4, 2.2); }
    } else if (Math.random() < dt * (this.pulling ? 6 : 1.5)) {
      const p = this.M.surf(d); this.M.spray.burst(p, d, this.pulling ? 4 : 2, 1.6 + k.pull * 2, 0.16); this.M.spray.ring(p, d, 0.15, 0.9 + k.pull, 0.9, 0.5);
    }
    if (this.dist <= (mar ? 5 : 2.5)) {   // вытащил
      this.caught();
      if (this.marlin) {
        const sd = this.at(hd, this.away, 3.6, 4, side);   // ложится у кромки воды рядом с лордом, поперёк взгляда
        this.M.land(this.marlin, sd, side.clone().mulScalar(-1)); this.marlin = null;
        this.st = 'land'; this.landT = 3.2; this.hold = false;
      } else {
        const p = this.M.surf(d); this.M.spray.burst(p, d, 8, 2.5, 0.2); sfx('plop', 0.6);
        this.st = 'off'; this.gear(false); this.hold = false;
      }
    }
  }
  info(): Record<string, unknown> {
    return { st: this.st, can: this.canHere, yard: this.h.yardLvl(), kind: this.kind.id, kg: this.kg, dist: +this.dist.toFixed(1), tens: +this.tens.toFixed(2), pulling: this.pulling, hold: this.hold, marlin: this.marlin?.i ?? null, water: this.waterD, why: this.why, bag: fishBag() };
  }
  /** Для робота: нажать/отпустить «Тянуть», подсечь. */
  press(on: boolean): void { if (this.st === 'fight') this.hold = on; else if (on) this.up(true); }
  destroy(): void { this.rod?.destroy(); this.bobE?.destroy(); this.btn?.remove(); this.panel?.remove(); this.rod = null; this.bobE = null; }
}

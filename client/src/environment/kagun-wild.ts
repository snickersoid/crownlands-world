// ══ Глушь Кагуна (Олег 11.11) · Охота 2.0 (Олег 13.11) ══
// • Ворота: в сплошном заборе Могильник↔Лабиринт — проход открывается тому, кто одолел Короля Могильника (ур. 40);
//   в заборе Лабиринт↔материк — тому, кто одолел Царицу мокриц (ур. 40). Паромов нет — только свои суда с частных верфей.
// • Олег 13.11: «толпы из нор и стоишь мочишь — скучно». Теперь это охота:
//   – Трофейные звери (Медведь-шатун, Рогач, Морак-засадник, Матка мокриц) — редкие, у каждого свои угодья (~220 м),
//     бродят по ним сами. За зверем тянется СЛЕД (отпечатки): чем свежее, тем ближе. Лорд ищет следы и идёт по ним.
//     Каждый со своим нравом: шатун бросается и бьёт тяжело с замахом (увернись), в ярости сильнее; Рогач пуглив —
//     подкрадись или бей издали, раненый бодает с разбега и уходит; Засадник сидит неподвижно у коряг и прыгает сзади,
//     потом растворяется в тумане и заходит снова; Матка ходит под землёй — где вспух бугор, оттуда она и вырвется.
//   – Волки-следопыты: стая находит ЗАПАХ лорда (его путь) и идёт по нему цепочкой за вожаком. Вой вдали, потом глаза
//     в тумане кругом. Бьют, когда лорд слаб, стоит, бьётся с другим зверем — кусают с боков и отходят. Пал вожак — стая бежит.
//   – Расщелина: зверь подходит, принюхивается, хрипит, суёт морду в щель — сердце стучит; потом нехотя уходит в туман.
//   – Броня: удар лорда снимает со зверя не больше 1/MIN_HITS его жизней (прокачка ускоряет, но не делает охоту
//     прогулкой); удары зверя — по защите лорда, но не меньше доли его запаса жизней.
//   – Добыча: трофей — много CROWN (×APEX_K), несколько шансов на свиток (killXp ×APEX_DROPS), запись в трофеи.
// • Сухие деревья, бурелом, пни, кости у логовищ; расщелины («шкеры»); мрак: ветер, свист, крики, туман.
// Всё процедурно и одинаково у всех; звери у каждого игрока свои (как мокрицы Лабиринта). Убитые помнятся (surv:kw-hunt).
import * as pc from 'playcanvas';
import { viewArc } from './scout-view';
import { Q_LEVEL } from './quality';
import { t } from '../i18n';
import { mobName } from '../mob-name';   // MOB-NAME
import { mobCrown } from '../mob-reward';
import type { MorakHost } from './moraks';
import { BeastRig } from '../entities/beast-rig';
import { MorakRig } from '../entities/morak-rig';
import { AnkRig } from '../entities/ankheg-rig';
import { AnkSnd, type AnkSound } from '../audio/ank-snd';
import { WolfHowl } from '../audio/wolf-howl';
import { peltRoll, peltDrop, peltGrade } from './bears';   // HIDE-ALL 28.11

// ══ Параметры (крутить здесь) ══
export const KWILD_ON: boolean = true;
const GRAVE = 64, MAZE = 85;
const KEY = 'surv:kw-kgate';                   // { k: одолел Короля Могильника (мс), q: одолел Царицу мокриц (мс) } — в профиле
const HKEY = 'surv:kw-hunt';                   // { d: {id: до какого мс мёртв}, tr: {вид: трофеев}, b: {вид: лучший ур.} } — в профиле
const GATE_HALF = 5;                           // м — полуширина прохода в заборе
const HX = 220;                                // м — угодья: ячейка трофейного зверя / стаи
const APEX_P = 0.5, PACK_P = 0.42;             // вероятность зверя / стаи в угодьях
const TERR = 80;                               // м — сколько зверь отходит от логова, бродя
const VX = 64;                                 // м — ячейка декора и расщелин
const HIDE_P = 0.26;
const DEC_N = [3, 5, 7, 9][Q_LEVEL] ?? 5;      // сухих деревьев/коряг/пней в ячейке декора
const ACT_R = 300;                             // м — угодья ближе считаются
const DEC_R = [110, 140, 170, 200][Q_LEVEL] ?? 140;
const SHOW_R = [80, 100, 120, 140][Q_LEVEL] ?? 100;
const SHORE = 14;
const GATE_CLEAR = 30;
const HIDE_R = 2.1, HIDE_WALL = 2.6, EXPOSE_T = 5;
const LEASH = TERR + 90;                       // м от логова — дальше трофейный зверь не гонится
const TRACK_T = 170, TRACK_DT = 2.2;           // с — сколько пути назад видно отпечатками, шаг отпечатков по времени
const TRACK_SHOW = 48;                         // м — отпечатки видны ближе
const SCENT_STEP = 3, SCENT_MAX = 420, SCENT_AGE = 300;   // запах лорда: точка через 3 м, до 420 точек, живёт 5 мин
const SCENT_R = 34;                            // м — стая «берёт след», пройдя рядом с ним
const TRACK_SPD = 7.2;                         // м/с — стая идёт по следу
const STALK_R: [number, number] = [22, 34];    // м — кружат вокруг лорда
const RESP_APEX = 45 * 60, RESP_PACK = 15 * 60; // с
const APEX_K = 3, WOLF_K = 1.1, ALPHA_K = 2;   // CROWN ×mobCrown (сервер режет потолком src env)
const APEX_DROPS = 3;                          // шансов на свиток за трофей (killXp)
const MIN_HITS = { wolf: 6, alpha: 10, apex: 30 };   // удар лорда снимает не больше max/MIN_HITS (крит — ×1.5)
const FLOOR = { bite: 0.04, swing: 0.05, heavy: 0.2, ank: 0.16 };   // минимум урона по лорду — доля его запаса жизней (heavy/ank — уворачиваться)
const RISE_T = 1.1, DIVE_T = 0.9;
const RUN_HERO = 8.5;

type Sp = 'wolf' | 'deer' | 'morak' | 'bear' | 'ank';
type ApexSp = Exclude<Sp, 'wolf'>;
interface SpDef {
  url: string; lvl: [number, number]; hpK: number; atkK: number; defK: number; sc: [number, number];
  walk: number; chase: number; reach: number; swing: number; h: number; r: number; sense: number; roamW: number; w: number;
}
const SP: Record<Sp, SpDef> = {
  wolf: { url: 'assets/models/planet_wolf_rig.glb', lvl: [40, 50], hpK: 0.25, atkK: 0.85, defK: 0.9, sc: [1.15, 1.35], walk: 2.4, chase: 9.2, reach: 2.4, swing: 0.9, h: 1.6, r: 1.0, sense: 30, roamW: 0.03, w: 0 },
  deer: { url: 'assets/models/planet_deer_rig.glb', lvl: [46, 52], hpK: 1.2, atkK: 1.25, defK: 1.0, sc: [1.6, 1.8], walk: 1.6, chase: 8.0, reach: 3.2, swing: 1.2, h: 3.0, r: 1.5, sense: 44, roamW: 0.024, w: 22 },
  morak: { url: 'assets/models/planet_morak.glb', lvl: [50, 58], hpK: 1.3, atkK: 1.3, defK: 1.0, sc: [1.6, 1.75], walk: 1.6, chase: 8.0, reach: 4.6, swing: 1.3, h: 3.6, r: 1.7, sense: 40, roamW: 0.012, w: 24 },
  bear: { url: 'assets/models/bear.glb', lvl: [54, 60], hpK: 1.6, atkK: 1.35, defK: 1.15, sc: [3.0, 3.4], walk: 1.5, chase: 7.7, reach: 3.9, swing: 1.6, h: 3.3, r: 2.2, sense: 32, roamW: 0.017, w: 30 },
  ank: { url: 'assets/models/ankheg.glb', lvl: [48, 56], hpK: 1.3, atkK: 1.2, defK: 1.1, sc: [3.4, 3.8], walk: 1.8, chase: 6.4, reach: 5.0, swing: 1.5, h: 5.2, r: 3.0, sense: 30, roamW: 0.02, w: 24 },
};
const APEXES: ApexSp[] = ['deer', 'morak', 'bear', 'ank'];
const POOL: Record<Sp, number> = { wolf: [4, 5, 6, 7][Q_LEVEL] ?? 5, deer: 1, morak: 1, bear: 1, ank: 1 };
const POOL_MAX = 8;
const statHp = (l: number): number => 150 * l, statAtk = (l: number): number => 25 + 2.2 * l, statDef = (l: number): number => 25 + 1.6 * l;
const ANK_FOOT = 0.19, ANK_MODEL = 3.0, BURROW = 7.2;
const WIND_URL = 'assets/cit-sfx/amb_wind.mp3';
const SOIL_TEX = 'assets/textures/hedge/soil.webp', STONE_TEX = 'assets/textures/house/stone.webp';
const DEC_URL = { tree: 'assets/models/planet_deadtree.glb', log: 'assets/models/planet_log.glb', stump: 'assets/scenery/stump_oldTall.glb', stump2: 'assets/scenery/stump_old.glb' } as const;
type DecK = keyof typeof DEC_URL;
const DEC_SC: Record<DecK, [number, number]> = { tree: [0.9, 1.6], log: [0.8, 1.2], stump: [1.8, 2.6], stump2: [2.0, 2.8] };

/** Что Глуши нужно от мира сверх общего хоста монстров. */
export interface KwildHost extends MorakHost {
  land(d: pc.Vec3): number;                         // oceanScore
  pid(d: pc.Vec3): number;
  onKagun(d: pc.Vec3): boolean;
  calm(d: pc.Vec3): boolean;                        // рынок / руины Сурмага / причалы — зверей нет
  inst(res: pc.ContainerResource): pc.Entity;
  posts(test: (a: number, b: number) => boolean): { k: number; d: pc.Vec3; t: pc.Vec3 }[];
  gateOff(ks: number[], off: boolean): void;
  seed(pid: number): pc.Vec3;
  region(pid: number): string;
  say(msg: string): void;
  heroHpNow?(): number;                             // Охота 2.0: волки бьют ослабевшего
}

type Mode = 'roam' | 'graze' | 'ambush' | 'under' | 'hunt' | 'leap' | 'heavy' | 'bolt' | 'vanish' | 'burrow' | 'rise' | 'dive'
  | 'back' | 'search' | 'pack' | 'strike' | 'harry' | 'scatter' | 'dead';
interface Terr { key: string; c: pc.Vec3; apex: Beast | null; pack: Pack | null; lair: pc.Entity | null }
interface Pack {
  id: string; terr: Terr; members: Beast[]; mode: 'roam' | 'track' | 'stalk' | 'search' | 'wait' | 'scatter' | 'gone';
  anchor: pc.Vec3; ti: number; t: number; strikeCd: number; stalkT: number; told: number; frenzy: boolean; ph: number; ph2: number; waves: number;
}
interface Beast {
  id: string; apex: boolean; alpha: boolean; terr: Terr; pack: Pack | null; sp: Sp; S: SpDef; lvl: number; max: number; hp: number; atk: number; def: number; sc: number;
  dir: pc.Vec3; fwd: pc.Vec3; mode: Mode; t: number; emerge: number; swingT: number; hitDone: boolean; cd: number; heavyCd: number; slot: number;
  flinch: number; spd: number; ang: number; goal: pc.Vec3 | null; leapT: number; leapF: pc.Vec3 | null; leapHit: boolean; respawnAt: number;
  rat: number; mound: pc.Entity | null; ph: number; ph2: number; enr: boolean; calm: number; seen: boolean; sniff: number; told: number; per: number;
}
interface Cell { key: string; c: pc.Vec3; hide: pc.Vec3 | null; rock: pc.Entity | null; dec: { k: DecK; d: pc.Vec3; yaw: number; s: number; tilt: number }[]; ents: pc.Entity[]; built: boolean }
interface Slot { sp: Sp; holder: pc.Entity; model: pc.Entity; owner: Beast | null; beast?: BeastRig | null; mrig?: MorakRig; arig?: AnkRig }
interface Gate { id: 'g1' | 'g2'; c: pc.Vec3; t: pc.Vec3; ks: number[]; open: boolean; e: pc.Entity | null; seal: pc.Entity | null }
interface Bit { e: pc.Entity; age: number; p: pc.Vec3; v: pc.Vec3; up: pc.Vec3; s: number }
interface Scent { d: pc.Vec3; t: number }

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let q = Math.imul(s ^ (s >>> 15), 1 | s); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
}
const hseed = (i: number, j: number, k: number): number => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791) ^ 0x4a6b3d) >>> 0;
const now = (): number => Date.now() / 1000;

export class KagunWild {
  private h: KwildHost;
  private st: { k?: number; q?: number } = {};
  private hs: { d: Record<string, number>; tr: Record<string, number>; b: Record<string, number> } = { d: {}, tr: {}, b: {} };
  private destroyed = false;
  private terrs = new Map<string, Terr | null>();
  private actT: Terr[] = [];
  private cells = new Map<string, Cell | null>();
  private actC: Cell[] = [];
  private near: Beast[] = [];
  private packs: Pack[] = [];
  private pool: Slot[] = [];
  private res: Partial<Record<Sp | DecK, pc.ContainerResource>> = {};
  private loading: Partial<Record<Sp | DecK, boolean>> = {};
  private gates: Gate[] | null = null;
  private scanT = 0;
  private soil: pc.StandardMaterial | null = null;
  private stone: pc.StandardMaterial | null = null;
  private bone: pc.StandardMaterial | null = null;
  private holeMesh: pc.Mesh | null = null;
  private moundMesh: pc.Mesh | null = null;
  private clodMesh: pc.Mesh | null = null;
  private bits: Bit[] = [];
  private bitI = 0;
  private hideAt: pc.Vec3 | null = null;
  private exposeT = 0;
  private hiddenWas = false;
  private lastHd = new pc.Vec3();
  private vel = new pc.Vec3();
  private stillT = 0;
  private scent: Scent[] = [];
  private wasIn = false;
  private warnT = 0;
  private snd: AnkSnd | null = null;
  private howl: WolfHowl | null = null;
  private gloom: KagunGloom | null = null;
  private prints: { e: pc.Entity; on: boolean }[] = [];
  private printMat: Partial<Record<Sp, pc.StandardMaterial>> = {};
  private trackTold = 0;
  private trackT = 0;
  private trackBest: { b: Beast; age: number } | null = null;
  private heartT = 0;
  private roarT = 20;

  constructor(h: KwildHost) {
    this.h = h;
    try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); if (o && typeof o === 'object') this.st = o; } catch { this.st = {}; }
    try { const o = JSON.parse(localStorage.getItem(HKEY) || '{}'); if (o && typeof o === 'object') this.hs = { d: o.d || {}, tr: o.tr || {}, b: o.b || {} }; } catch { /* */ }
    const tn = Date.now(); for (const [k, v] of Object.entries(this.hs.d)) if (v < tn) delete this.hs.d[k];
    try { this.snd = new AnkSnd(); } catch { this.snd = null; }
    try { this.howl = new WolfHowl(); } catch { this.howl = null; }
    try { this.gloom = new KagunGloom(h); } catch { this.gloom = null; }
  }
  private save(): void { try { localStorage.setItem(KEY, JSON.stringify(this.st)); } catch { /* */ } }
  private saveHunt(): void { try { localStorage.setItem(HKEY, JSON.stringify(this.hs)); } catch { /* */ } }

  // ══ ворота ══
  gateDirs(): pc.Vec3[] { return this.gateList().map((g) => g.c.clone()); }
  private gateList(): Gate[] {
    if (this.gates) return this.gates;
    const H = this.h, out: Gate[] = [];
    const pick = (test: (a: number, b: number) => boolean, score: (d: pc.Vec3) => number, id: Gate['id']): void => {
      const ps = H.posts(test);
      if (!ps.length) { console.warn('[kwild] нет изгородей для', id); return; }
      let best = ps[0]!, bs = -1e9;
      for (const p of ps) { const s = score(p.d); if (s > bs) { bs = s; best = p; } }
      const lim = Math.cos(GATE_HALF / H.R);
      const ks = ps.filter((p) => p.d.dot(best.d) > lim).map((p) => p.k);
      const tt = best.t.clone().sub(best.d.clone().mulScalar(best.t.dot(best.d))).normalize();
      out.push({ id, c: best.d.clone(), t: tt, ks, open: false, e: null, seal: null });
    };
    const both = (a: number, b: number, x: number, y: number): boolean => (a === x && b === y) || (a === y && b === x);
    const mid = H.seed(GRAVE).clone().add(H.seed(MAZE)).normalize();
    pick((a, b) => both(a, b, GRAVE, MAZE), (d) => d.dot(mid), 'g1');
    const pier = new pc.Vec3(-0.797175, 0.601883, 0.047417).normalize();   // бывший причал Лабиринта — ворота на другом конце
    pick((a, b) => { const o = a === MAZE ? b : b === MAZE ? a : -1; return o >= 0 && o !== GRAVE && H.region(o) === 'kagun'; }, (d) => -d.dot(pier), 'g2');
    this.gates = out;
    for (const g of out) this.applyGate(g, g.id === 'g1' ? !!this.st.k : !!this.st.q);
    return out;
  }
  private applyGate(g: Gate, open: boolean): void {
    if (g.open === open && g.e) return;
    g.open = open;
    this.h.gateOff(g.ks, open);
    if (g.seal) g.seal.enabled = !open;
  }
  kingSlain(): void {
    if (this.st.k) return;
    this.st.k = Date.now(); this.save();
    const g = this.gateList().find((x) => x.id === 'g1'); if (g) this.applyGate(g, true);
    this.h.say('⚰️ ' + t('k.kw_gate1_open'));
  }
  queenSlain(): void {
    if (this.st.q) return;
    this.st.q = Date.now(); this.save();
    const g = this.gateList().find((x) => x.id === 'g2'); if (g) this.applyGate(g, true);
    this.h.say('🪲 ' + t('k.kw_gate2_open'));
  }
  private gateFrame(hd: pc.Vec3, map: boolean): void {
    const H = this.h;
    for (const g of this.gateList()) {
      const d = this.arc(hd, g.c), near = !map && d < 160;
      if (near && !g.e) this.buildGate(g);
      if (g.e && g.e.enabled !== near) g.e.enabled = near;
      if (!near) continue;
      if (g.seal && g.seal.enabled) { const tt = performance.now() / 1000; g.seal.setLocalEulerAngles(0, (tt * 30) % 360, 0); const s = 1 + Math.sin(tt * 2.2) * 0.08; g.seal.setLocalScale(s, s, s); }
      if (d < 45) {
        const sh = 'text-align:center;text-shadow:0 1px 3px #000,0 0 8px #000;font:900 13px system-ui,sans-serif';
        const txt = g.open ? (g.id === 'g1' ? '🌿 ' + t('k.kw_gate1') : '☠️ ' + t('k.kw_gate2')) : '🔒 ' + t(g.id === 'g1' ? 'k.kw_gate1_lock' : 'k.kw_gate2_lock');
        H.tag('kw-gate-' + g.id, g.c.clone().mulScalar(H.R + H.ground(g.c) + 6.2), `<div style="${sh};color:${g.open ? '#d6ffc4' : '#e9b8ff'};max-width:240px">${txt}</div>`);
      }
    }
  }
  private buildGate(g: Gate): void {
    const H = this.h; this.mats();
    const e = g.e = new pc.Entity('kw-gate', H.app);
    H.app.root.addChild(e);
    for (const s of [-1, 1]) {
      const d = g.c.clone().add(g.t.clone().mulScalar(s * (GATE_HALF + 0.6) / H.R)).normalize();
      const p = new pc.Entity('kw-gate-pillar', H.app);
      p.addComponent('render', { type: 'box', material: this.stone!, castShadows: false });
      p.setLocalScale(1.3, 4.6, 1.3);
      p.setPosition(d.clone().mulScalar(H.R + H.ground(d) + 2.1));
      H.orient(p, d, 0, g.t);
      e.addChild(p);
      const cap = new pc.Entity('kw-gate-cap', H.app);
      cap.addComponent('render', { type: 'sphere', material: this.stone!, castShadows: false });
      cap.setLocalScale(1.5, 1.0, 1.5);
      cap.setPosition(d.clone().mulScalar(H.R + H.ground(d) + 4.7));
      e.addChild(cap);
    }
    const seal = g.seal = new pc.Entity('kw-gate-seal', H.app);
    const sm = new pc.StandardMaterial();
    sm.diffuse = new pc.Color(0.1, 0.02, 0.15); sm.emissive = new pc.Color(0.75, 0.3, 1); sm.emissiveIntensity = 1.4; sm.opacity = 0.85; sm.blendType = pc.BLEND_NORMAL; sm.useMetalness = false; sm.update();
    seal.addComponent('render', { type: 'torus', material: sm, castShadows: false });
    const holder = new pc.Entity('kw-gate-sealh', H.app);
    holder.setPosition(g.c.clone().mulScalar(H.R + H.ground(g.c) + 2.6));
    H.orient(holder, g.c, 0, g.t);
    holder.addChild(seal);
    seal.setLocalEulerAngles(90, 0, 0);
    e.addChild(holder);
    seal.enabled = !g.open;
  }

  // ══ где что ══
  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.h.R; }
  private varc(a: pc.Vec3, b: pc.Vec3): number { return viewArc((x, y) => this.arc(x, y), a, b); }
  private anyTan(d: pc.Vec3): pc.Vec3 { return new pc.Vec3().cross(d, Math.abs(d.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(); }
  private basis(d: pc.Vec3): [pc.Vec3, pc.Vec3] { const a = this.anyTan(d); return [a, new pc.Vec3().cross(d, a).normalize()]; }
  private tanTo(from: pc.Vec3, to: pc.Vec3): pc.Vec3 | null {
    const v = to.clone().sub(from); v.sub(from.clone().mulScalar(v.dot(from)));
    return v.lengthSq() < 1e-14 ? null : v.normalize();
  }
  private off(d: pc.Vec3, x: number, y: number): pc.Vec3 { const [a, b] = this.basis(d); return d.clone().add(a.mulScalar(x / this.h.R)).add(b.mulScalar(y / this.h.R)).normalize(); }
  /** Точка на расстоянии r от c в сторону направления tan (касательная в c). */
  private along(c: pc.Vec3, tan: pc.Vec3, r: number): pc.Vec3 { return c.clone().add(tan.clone().mulScalar(r / this.h.R)).normalize(); }
  mainland(d: pc.Vec3): boolean {
    if (!KWILD_ON || !this.h.onKagun(d)) return false;
    const p = this.h.pid(d);
    return p !== GRAVE && p !== MAZE;
  }
  private landOk(d: pc.Vec3): boolean { const H = this.h; return this.mainland(d) && !H.isOcean(d) && H.land(d) > 4 && !H.calm(d); }
  private walkable(d: pc.Vec3, r: number): boolean {
    if (!this.mainland(d) || this.h.isOcean(d) || this.h.land(d) < 2) return false;
    for (const c of this.actC) if (c.hide && this.arc(d, c.hide) < HIDE_WALL + r * 0.5) return false;   // в расщелину не пролезть
    return true;
  }
  private wildOk(d: pc.Vec3): boolean {
    const H = this.h;
    if (!this.mainland(d) || H.land(d) < SHORE || H.isOcean(d) || H.calm(d) || (H.onPlot?.(d) ?? false)) return false;
    for (const g of this.gateList()) if (this.arc(d, g.c) < GATE_CLEAR) return false;
    return true;
  }
  private cellsAround(hd: pc.Vec3, size: number, rad: number, fn: (key: string, ix: number, iy: number, iz: number, d: pc.Vec3) => void): void {
    const R = this.h.R, P = hd.clone().mulScalar(R), n = Math.ceil(rad / size) + 1;
    const bx = Math.floor(P.x / size), by = Math.floor(P.y / size), bz = Math.floor(P.z / size), c = new pc.Vec3();
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (let e = -n; e <= n; e++) {
      const ix = bx + a, iy = by + b, iz = bz + e;
      c.set((ix + 0.5) * size, (iy + 0.5) * size, (iz + 0.5) * size);
      const L = c.length();
      if (Math.abs(L - R) > size) continue;
      const sx = c.x / L * R, sy = c.y / L * R, sz = c.z / L * R;
      if (Math.floor(sx / size) !== ix || Math.floor(sy / size) !== iy || Math.floor(sz / size) !== iz) continue;
      const d = new pc.Vec3(sx / R, sy / R, sz / R);
      if (this.arc(d, hd) > rad) continue;
      fn(ix + ',' + iy + ',' + iz, ix, iy, iz, d);
    }
  }

  // ══ угодья: трофейный зверь и стая ══
  private scanTerr(hd: pc.Vec3): void {
    const act: Terr[] = [];
    this.cellsAround(hd, HX, ACT_R, (key, ix, iy, iz, d) => {
      let tr = this.terrs.get(key);
      if (tr === undefined) { tr = this.makeTerr(key, ix, iy, iz, d); this.terrs.set(key, tr); }
      if (tr) act.push(tr);
    });
    for (const tr of this.actT) {   // кто гонится за лордом — не выгружать (стая по следу, зверь в бою)
      if (act.includes(tr)) continue;
      const pk = tr.pack, lead = pk?.members.find((m) => m.mode !== 'dead' && m.mode !== 'scatter');
      if ((pk && lead && pk.mode !== 'roam' && pk.mode !== 'gone' && pk.mode !== 'scatter' && this.arc(lead.dir, hd) < 200) || (tr.apex && this.fighting(tr.apex) && this.arc(tr.apex.dir, hd) < 200)) act.push(tr);
    }
    for (const tr of act) if (tr.apex && tr.apex.mode !== 'dead' && this.arc(tr.apex.dir, hd) < SHOW_R + 80) this.loadRes(tr.apex.sp, SP[tr.apex.sp].url);   // модель заранее
    for (const tr of this.actT) if (!act.includes(tr)) this.unloadTerr(tr);
    this.actT = act;
    if (this.terrs.size > 300) for (const [k, v] of this.terrs) { if (!v || !act.includes(v)) this.terrs.delete(k); if (this.terrs.size < 150) break; }
    this.near = []; this.packs = [];
    for (const tr of act) { if (tr.apex) this.near.push(tr.apex); if (tr.pack) { this.packs.push(tr.pack); for (const m of tr.pack.members) this.near.push(m); } }
  }
  private makeTerr(key: string, ix: number, iy: number, iz: number, d0: pc.Vec3): Terr | null {
    const RS = rng(hseed(ix * 7 + 3, iy * 5 + 1, iz * 3 + 2));
    const rA = RS(), rP = RS(), jx = (RS() - 0.5) * HX * 0.4, jy = (RS() - 0.5) * HX * 0.4, spR = RS();
    let c = this.off(d0, jx, jy);
    if (!this.wildOk(c)) { c = d0.clone(); if (!this.wildOk(c)) return null; }
    const tr: Terr = { key, c, apex: null, pack: null, lair: null };
    if (rA < APEX_P) {
      let tot = 0; for (const s of APEXES) tot += SP[s].w;
      let q = spR * tot, sp: ApexSp = 'bear';
      for (const s of APEXES) { q -= SP[s].w; if (q <= 0) { sp = s; break; } }
      tr.apex = this.makeBeast(tr, null, sp, 'a', RS, true, false);
    }
    if (rP < PACK_P) {
      const pk: Pack = { id: key + ':p', terr: tr, members: [], mode: 'roam', anchor: c.clone(), ti: -1, t: 0, strikeCd: 4, stalkT: 0, told: 0, frenzy: false, ph: RS() * 6.28, ph2: RS() * 6.28, waves: 0 };
      const n = 3 + Math.floor(RS() * 3);
      for (let i = 0; i < n; i++) pk.members.push(this.makeBeast(tr, pk, 'wolf', 'w' + i, RS, false, i === 0));
      if (pk.members.every((m) => m.mode === 'dead')) pk.mode = 'gone';
      tr.pack = pk;
    }
    return tr.apex || tr.pack ? tr : null;
  }
  private makeBeast(tr: Terr, pk: Pack | null, sp: Sp, tag: string, RS: () => number, apex: boolean, alpha: boolean): Beast {
    const S = SP[sp];
    let lvl = S.lvl[0] + Math.floor(RS() * (S.lvl[1] - S.lvl[0] + 1));
    if (alpha) lvl = Math.min(S.lvl[1] + 3, lvl + 3);
    const sc = (S.sc[0] + (S.sc[1] - S.sc[0]) * ((lvl - S.lvl[0]) / Math.max(1, S.lvl[1] - S.lvl[0]))) * (alpha ? 1.18 : 1);
    const max = Math.round(statHp(lvl) * S.hpK * (alpha ? 1.8 : 1)), id = tr.key + ':' + tag;
    const b: Beast = { id, apex, alpha, terr: tr, pack: pk, sp, S, lvl, max, hp: max, atk: Math.round(statAtk(lvl) * S.atkK * (alpha ? 1.15 : 1)), def: Math.round(statDef(lvl) * S.defK), sc,
      dir: tr.c.clone(), fwd: this.anyTan(tr.c), mode: sp === 'ank' ? 'under' : sp === 'deer' ? 'graze' : pk ? 'pack' : 'roam', t: RS() * 5, emerge: sp === 'ank' ? 0 : 1, swingT: 0, hitDone: false,
      cd: 0, heavyCd: 6, slot: -1, flinch: 0, spd: 0, ang: RS() * Math.PI * 2, goal: null, leapT: 0, leapF: null, leapHit: false, respawnAt: 0,
      rat: 0, mound: null, ph: RS() * 6.28, ph2: RS() * 6.28, enr: false, calm: 99, seen: false, sniff: 0, told: 0, per: 0 };
    const da = this.hs.d[id];
    if (da && Date.now() < da) { b.mode = 'dead'; b.t = 99; b.hp = 0; b.respawnAt = da; b.emerge = sp === 'ank' ? 0 : 1; }
    else if (apex) b.dir = this.pathAt(b, now());
    return b;
  }
  private unloadTerr(tr: Terr): void {
    const pk = tr.pack, tn = Date.now();
    if (pk && pk.mode === 'scatter') {   // разбежавшаяся стая — считается сгинувшей до возрождения
      for (const m of pk.members) if (m.mode !== 'dead') { m.mode = 'dead'; m.t = 99; m.hp = 0; if (!m.respawnAt || m.respawnAt < tn) m.respawnAt = tn + RESP_PACK * 1000; this.hs.d[m.id] = m.respawnAt; }
      pk.mode = 'gone'; this.saveHunt();
    }
    const all = [...(tr.apex ? [tr.apex] : []), ...(pk?.members ?? [])];
    for (const b of all) {
      this.free(b); if (b.mound) { b.mound.destroy(); b.mound = null; }
      if (b.mode === 'dead' && pk && pk.mode !== 'gone' && b.pack && tn > b.respawnAt) { delete this.hs.d[b.id]; b.mode = 'pack'; b.t = 0; }   // одиночка вернулся к живой стае
      if (b.mode !== 'dead') { b.hp = b.max; b.enr = false; b.mode = b.sp === 'ank' ? 'under' : b.sp === 'deer' ? 'graze' : b.pack ? 'pack' : 'roam'; b.emerge = b.sp === 'ank' ? 0 : 1; b.goal = null; }
    }
    if (pk && pk.mode !== 'gone') { pk.mode = 'roam'; pk.frenzy = false; }
    if (tr.lair) { tr.lair.destroy(); tr.lair = null; }
  }
  /** Тропа зверя по угодьям — функция времени (одинакова у всех, по ней и следы). */
  private pathAt(b: Beast, ts: number): pc.Vec3 {
    const w = b.S.roamW, c = b.terr.c;
    const a = b.ph + ts * w + 0.8 * Math.sin(ts * w * 2.3 + b.ph2);
    const r = TERR * (0.25 + 0.6 * (0.5 + 0.5 * Math.sin(ts * w * 1.7 + b.ph2 * 2)));
    for (const k of [1, 0.65, 0.35]) { const q = this.off(c, Math.cos(a) * r * k, Math.sin(a) * r * k); if (this.landOk(q)) return q; }
    return c.clone();
  }
  /** Путь стаи по её угодьям (шире, быстрее). */
  private packPath(p: Pack, ts: number): pc.Vec3 {
    const w = SP.wolf.roamW, c = p.terr.c;
    const a = p.ph + ts * w + 0.9 * Math.sin(ts * w * 1.9 + p.ph2);
    const r = TERR * 1.4 * (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(ts * w * 1.3 + p.ph2)));
    for (const k of [1, 0.6, 0.3]) { const q = this.off(c, Math.cos(a) * r * k, Math.sin(a) * r * k); if (this.landOk(q)) return q; }
    return c.clone();
  }

  // ══ декор и расщелины ══
  private scanCells(hd: pc.Vec3): void {
    const act: Cell[] = [];
    this.cellsAround(hd, VX, DEC_R, (key, ix, iy, iz, d) => {
      let c = this.cells.get(key);
      if (c === undefined) { c = this.makeCell(key, ix, iy, iz, d); this.cells.set(key, c); }
      if (c) act.push(c);
    });
    for (const c of this.actC) if (!act.includes(c)) this.unloadCell(c);
    this.actC = act;
    if (this.cells.size > 900) for (const [k, v] of this.cells) { if (!v || !act.includes(v)) this.cells.delete(k); if (this.cells.size < 400) break; }
  }
  private makeCell(key: string, ix: number, iy: number, iz: number, d0: pc.Vec3): Cell | null {
    if (!this.mainland(d0)) return null;
    const RS = rng(hseed(ix, iy, iz));
    const cell: Cell = { key, c: d0, hide: null, rock: null, dec: [], ents: [], built: false };
    const r2 = RS(), hx = (RS() - 0.5) * VX * 0.7, hy = (RS() - 0.5) * VX * 0.7;
    if (r2 < HIDE_P) { const d = this.off(d0, hx, hy); if (this.landOk(d) && this.h.land(d) > 6) cell.hide = d; }
    const n = Math.max(1, Math.round(DEC_N * (0.5 + RS())));
    // бурелом: кучкуются — центр рощицы и разброс вокруг
    const gx = (RS() - 0.5) * VX * 0.6, gy = (RS() - 0.5) * VX * 0.6;
    for (let i = 0; i < n; i++) {
      const cl = RS() < 0.65, x = cl ? gx + (RS() - 0.5) * 22 : (RS() - 0.5) * VX, y = cl ? gy + (RS() - 0.5) * 22 : (RS() - 0.5) * VX;
      const d = this.off(d0, x, y);
      if (!this.landOk(d) || (cell.hide && this.arc(d, cell.hide) < 7)) continue;
      const q = RS(), k: DecK = q < 0.55 ? 'tree' : q < 0.78 ? 'log' : q < 0.9 ? 'stump' : 'stump2';
      const [s0, s1] = DEC_SC[k];
      cell.dec.push({ k, d, yaw: RS() * 360, s: s0 + (s1 - s0) * RS(), tilt: k === 'tree' ? (RS() - 0.5) * 18 : 0 });
    }
    return cell;
  }
  private buildCell(c: Cell): void {
    const H = this.h;
    let ready = true;
    for (const x of c.dec) if (!this.res[x.k]) { ready = false; this.loadRes(x.k, DEC_URL[x.k]); }
    if (!ready) return;
    c.built = true;
    for (const x of c.dec) {
      const r = this.res[x.k]!, e = r.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
      e.setPosition(x.d.clone().mulScalar(H.R + H.ground(x.d) - (x.k === 'log' ? 0.1 : 0.15)));
      H.orient(e, x.d, x.yaw);
      if (x.tilt) e.rotateLocal(x.tilt, 0, 0);
      e.setLocalScale(x.s, x.s, x.s);
      H.app.root.addChild(e); c.ents.push(e);
    }
  }
  private unloadCell(c: Cell): void {
    for (const e of c.ents) { try { e.destroy(); } catch { /* */ } }
    c.ents = []; c.built = false;
    if (c.rock) { c.rock.destroy(); c.rock = null; }
  }
  private loadRes(k: Sp | DecK, url: string): void {
    if (this.res[k] || this.loading[k]) return;
    this.loading[k] = true;
    void this.h.loadGlb(url).then((r) => { if (r && !this.destroyed) this.res[k] = r; else this.loading[k] = false; });
  }

  // ══ материалы и меши ══
  private mats(): void {
    if (this.soil) return;
    const H = this.h;
    const mk = (url: string, rgb: [number, number, number], lit: [number, number, number], vc: boolean): pc.StandardMaterial => {
      const m = new pc.StandardMaterial();
      m.diffuse = new pc.Color(...rgb); m.useMetalness = false; m.gloss = 0.1; m.diffuseVertexColor = vc; m.update();
      H.app.assets.loadFromUrl(url, 'texture', (err, a) => {
        if (err || !a?.resource || this.destroyed) return;
        const tx = a.resource as pc.Texture; tx.addressU = pc.ADDRESS_REPEAT; tx.addressV = pc.ADDRESS_REPEAT;
        m.diffuseMap = tx; m.diffuse = new pc.Color(...lit); m.update();
      });
      return m;
    };
    this.soil = mk(SOIL_TEX, [0.24, 0.19, 0.14], [1.2, 1.1, 1.0], true);
    this.stone = mk(STONE_TEX, [0.4, 0.39, 0.4], [0.75, 0.73, 0.78], false);
    const b = this.bone = new pc.StandardMaterial(); b.diffuse = new pc.Color(0.78, 0.74, 0.64); b.useMetalness = false; b.gloss = 0.25; b.update();
    this.holeMesh = this.makeHole();
    this.moundMesh = this.makeMound();
    this.clodMesh = this.makeClod();
    // Сводка 12.11: меши общие — держим свою ссылку, чтобы уничтожение сущности не убило меш
    this.holeMesh.incRefCount(); this.moundMesh.incRefCount(); this.clodMesh.incRefCount();
  }
  private facing(P: number[], I: number[]): number[] {
    let N = pc.calculateNormals(P, I);
    if (N[1]! < 0) { for (let q = 0; q < I.length; q += 3) { const b = I[q + 1]!; I[q + 1] = I[q + 2]!; I[q + 2] = b; } N = pc.calculateNormals(P, I); }
    return N;
  }
  private makeHole(): pc.Mesh {
    const P: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [];
    const RR = [0, 0.7, 1.15, 1.6, 2.1, 2.7, 3.3], YY = [-0.9, -0.6, 0.0, 0.42, 0.5, 0.2, -0.1], CC = [0.02, 0.05, 0.25, 0.85, 1, 1, 1], SEG = 22;
    for (let r = 0; r < RR.length; r++) for (let s = 0; s < (r ? SEG : 1); s++) {
      const th = s / SEG * Math.PI * 2, wob = r ? 1 + 0.13 * Math.sin(th * 3 + r) + 0.06 * Math.sin(th * 7) : 1;
      const x = Math.sin(th) * RR[r]! * wob, z = Math.cos(th) * RR[r]! * wob * 0.85;
      P.push(x, YY[r]! * (1 + 0.15 * Math.sin(th * 5 + r)), z); U.push(x / 1.7 + 0.5, z / 1.7 + 0.5);
      const c = CC[r]!; C.push(c, c * 0.95, c * 0.9, 1);
    }
    for (let s = 0; s < SEG; s++) I.push(0, 1 + s, 1 + ((s + 1) % SEG));
    for (let r = 1; r < RR.length - 1; r++) for (let s = 0; s < SEG; s++) {
      const a = 1 + (r - 1) * SEG + s, b = 1 + (r - 1) * SEG + ((s + 1) % SEG), c = a + SEG, d = b + SEG;
      I.push(a, c, b, b, c, d);
    }
    const m = new pc.Mesh(this.h.app.graphicsDevice);
    m.setPositions(P); m.setNormals(this.facing(P, I)); m.setUvs(0, U); m.setColors(C); m.setIndices(I); m.update();
    return m;
  }
  private makeMound(): pc.Mesh {
    const P: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [], RINGS = 7, SEG = 20;
    for (let r = 0; r <= RINGS; r++) {
      const rr = r / RINGS;
      for (let s = 0; s < (r ? SEG : 1); s++) {
        const th = s / SEG * Math.PI * 2, x = Math.sin(th) * 1.55 * rr, z = Math.cos(th) * 2.2 * rr;
        let y = 0.95 * Math.pow(Math.max(0, 1 - rr * rr), 1.4) * (1 + 0.16 * Math.sin(x * 5.1 + z * 3.3));
        if (r === RINGS) y = -0.12;
        P.push(x, y, z); U.push(x / 1.6 + 0.5, z / 1.6 + 0.5); C.push(0.8, 0.75, 0.7, 1);
      }
    }
    for (let s = 0; s < SEG; s++) I.push(0, 1 + s, 1 + ((s + 1) % SEG));
    for (let r = 1; r < RINGS; r++) for (let s = 0; s < SEG; s++) { const a = 1 + (r - 1) * SEG + s, b = 1 + (r - 1) * SEG + ((s + 1) % SEG); I.push(a, a + SEG, b, b, a + SEG, b + SEG); }
    const m = new pc.Mesh(this.h.app.graphicsDevice);
    m.setPositions(P); m.setNormals(this.facing(P, I)); m.setUvs(0, U); m.setColors(C); m.setIndices(I); m.update();
    return m;
  }
  private makeClod(): pc.Mesh {
    const P: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [], LAT = 4, LON = 6;
    for (let a = 0; a <= LAT; a++) for (let b = 0; b <= LON; b++) {
      const th = a / LAT * Math.PI, ph = b / LON * Math.PI * 2, r = 0.75 + 0.3 * Math.abs(Math.sin(a * 2.3 + (b % LON) * 1.7));
      P.push(Math.sin(th) * Math.cos(ph) * r, Math.cos(th) * r * 0.7, Math.sin(th) * Math.sin(ph) * r); U.push(b / LON, a / LAT); C.push(0.7, 0.65, 0.6, 1);
    }
    for (let a = 0; a < LAT; a++) for (let b = 0; b < LON; b++) { const p = a * (LON + 1) + b, q = p + LON + 1; I.push(p, q, p + 1, p + 1, q, q + 1); }
    const m = new pc.Mesh(this.h.app.graphicsDevice);
    m.setPositions(P); m.setNormals(pc.calculateNormals(P, I)); m.setUvs(0, U); m.setColors(C); m.setIndices(I); m.update();
    return m;
  }
  private mesh(name: string, mesh: pc.Mesh, mat: pc.Material): pc.Entity {
    const e = new pc.Entity(name, this.h.app);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, mat)], castShadows: false, receiveShadows: true });
    return e;
  }
  private makeRock(d: pc.Vec3, seed: number): pc.Entity {
    const H = this.h, RS = rng(seed), root = new pc.Entity('kw-hide', H.app);
    root.setPosition(d.clone().mulScalar(H.R + H.ground(d) - 0.2));
    H.orient(root, d, RS() * 360);
    H.app.root.addChild(root);
    const slab = (x: number, z: number, sx: number, sy: number, sz: number, rx: number, ry: number, rz: number): void => {
      const e = new pc.Entity('kw-hide-s', H.app);
      e.addComponent('render', { type: 'box', material: this.stone!, castShadows: false });
      e.setLocalPosition(x, sy * 0.42, z); e.setLocalScale(sx, sy, sz); e.setLocalEulerAngles(rx, ry, rz);
      root.addChild(e);
    };
    slab(-1.55, 0, 0.9, 5.2, 5.6, 0, 0, -16);
    slab(1.55, 0, 0.9, 5.0, 5.4, 0, 0, 16);
    slab(0, -2.9, 3.6, 3.2, 0.8, -8, 0, 0);
    for (let k = 0; k < 5; k++) { const a = RS() * Math.PI * 2, r = 3.6 + RS() * 1.6, s = 0.6 + RS() * 0.9; slab(Math.cos(a) * r, Math.sin(a) * r, s, s * 0.8, s, RS() * 40, RS() * 360, RS() * 40); }
    return root;
  }
  /** Логово трофейного зверя: нора (у шатуна и матки) и кости вокруг. */
  private makeLair(tr: Terr): pc.Entity {
    const H = this.h, RS = rng(hseed(tr.key.length, Math.round(tr.c.x * 1e5), Math.round(tr.c.z * 1e5)));
    const root = new pc.Entity('kw-lair', H.app);
    root.setPosition(tr.c.clone().mulScalar(H.R + H.ground(tr.c) + 0.05));
    H.orient(root, tr.c, RS() * 360);
    H.app.root.addChild(root);
    const sp = tr.apex?.sp;
    if ((sp === 'bear' || sp === 'ank') && this.holeMesh && this.soil) {
      const ho = this.mesh('kw-lair-h', this.holeMesh, this.soil); const s = sp === 'bear' ? 1.9 : 1.4; ho.setLocalScale(s, s, s); root.addChild(ho);
    }
    const nb = (sp === 'bear' ? 14 : sp === 'morak' ? 10 : 6) >> (Q_LEVEL < 2 ? 1 : 0);
    for (let i = 0; i < nb; i++) {   // кости: рёбра и мослы
      const e = new pc.Entity('kw-bone', H.app);
      e.addComponent('render', { type: i % 4 === 0 ? 'sphere' : 'capsule', material: this.bone!, castShadows: false });
      const a = RS() * Math.PI * 2, r = 3.2 + RS() * 5, L = 0.6 + RS() * 1.2;
      e.setLocalPosition(Math.cos(a) * r, 0.08, Math.sin(a) * r);
      if (i % 4 === 0) e.setLocalScale(0.45, 0.38, 0.5); else { e.setLocalScale(0.13, L, 0.13); e.setLocalEulerAngles(80 + RS() * 20, RS() * 360, RS() * 30); }
      root.addChild(e);
    }
    if ((sp === 'bear' || sp === 'morak') && Q_LEVEL >= 1) for (let i = 0; i < 5; i++) {   // остов грудной клетки
      const e = new pc.Entity('kw-rib', H.app);
      e.addComponent('render', { type: 'torus', material: this.bone!, castShadows: false });
      e.setLocalPosition(-1.4 + i * 0.6, 0.55, 5.2); e.setLocalScale(1.3 - Math.abs(i - 2) * 0.15, 0.25, 1.3 - Math.abs(i - 2) * 0.15); e.setLocalEulerAngles(0, 0, 90);
      root.addChild(e);
    }
    return root;
  }
  private burst(b: Beast): void {
    const H = this.h;
    if (!this.clodMesh || !this.soil) return;
    const up = b.dir.clone(), base = b.dir.clone().mulScalar(H.R + H.ground(b.dir) + 0.3), [a, c] = this.basis(b.dir);
    for (let k = 0; k < 10; k++) {
      if (this.bits.length < 20) { const e = this.mesh('kw-bit', this.clodMesh, this.soil); H.app.root.addChild(e); this.bits.push({ e, age: 9, p: new pc.Vec3(), v: new pc.Vec3(), up: new pc.Vec3(), s: 1 }); }
      const bt = this.bits[this.bitI++ % this.bits.length]!, ang = Math.random() * Math.PI * 2, sp = 2.5 + Math.random() * 3.5;
      bt.age = 0; bt.p.copy(base); bt.up.copy(up);
      bt.v.copy(a.clone().mulScalar(Math.cos(ang) * sp)).add(c.clone().mulScalar(Math.sin(ang) * sp)).add(up.clone().mulScalar(4 + Math.random() * 4));
      bt.s = 0.18 + Math.random() * 0.28; bt.e.setLocalScale(bt.s, bt.s, bt.s); bt.e.enabled = true;
    }
  }

  // ══ следы ══
  private printTex(sp: Sp): pc.StandardMaterial {
    const ex = this.printMat[sp]; if (ex) return ex;
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(20,14,10,0.95)';
    const pad = (x: number, y: number, rx: number, ry: number): void => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
    if (sp === 'deer') { pad(24, 34, 7, 16); pad(40, 34, 7, 16); }                         // копыто
    else if (sp === 'ank') { g.fillRect(14, 4, 7, 56); g.fillRect(43, 4, 7, 56); pad(32, 32, 5, 5); }   // борозды
    else if (sp === 'morak') { for (const [x, y] of [[14, 14], [32, 8], [50, 14]]) { g.save(); g.translate(x, y); g.rotate((x - 32) / 40); g.fillRect(-3, 0, 6, 26); g.restore(); } pad(32, 48, 12, 10); }   // когти
    else { pad(32, 42, 13, 11); for (const [x, y] of [[16, 22], [27, 14], [38, 14], [49, 22]]) pad(x, y, 6, 7); if (sp === 'bear') for (const [x, y] of [[16, 10], [27, 3], [38, 3], [49, 10]]) g.fillRect(x - 1, y, 3, 6); }   // лапа
    const tx = new pc.Texture(this.h.app.graphicsDevice, { width: 64, height: 64, mipmaps: true }); tx.setSource(c);
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(0, 0, 0); m.diffuseMap = tx; m.opacityMap = tx; m.opacityMapChannel = 'a'; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false;
    m.useLighting = false; m.emissive = new pc.Color(0.02, 0.012, 0.008); m.opacity = 0.95; m.update();
    this.printMat[sp] = m;
    return m;
  }
  /** Отпечатки ближайшего к лорду следа трофейного зверя; подсказка, когда лорд на следе. */
  private trackFrame(hd: pc.Vec3, map: boolean, dt: number): void {
    const H = this.h, ts = now();
    if (this.trackBest && !map) {
      const best = this.trackBest, fr = best.age < 45 ? t('k.kw_tr_hot') : best.age < 100 ? t('k.kw_tr_fresh') : t('k.kw_tr_old');
      H.tag('kw-track', hd.clone().mulScalar(H.R + H.ground(hd) + 3.2),
        `<div style="font:800 12px system-ui,sans-serif;color:#e8d9b8;text-align:center;text-shadow:0 1px 3px #000,0 0 6px #000">🐾 ${t('k.kw_track')}: ${this.name(best.b)} · ${fr}</div>`);
    }
    this.trackT -= dt;
    if (this.trackT > 0 && !map) return;
    this.trackT = 0.4;
    let k = 0, best: { b: Beast; age: number } | null = null;
    if (!map) for (const tr of this.actT) {
      const b = tr.apex;
      if (!b || b.mode === 'dead' || this.arc(tr.c, hd) > TERR + TRACK_SHOW + 40) continue;
      // ревизия 13.11: отпечатки на абсолютной сетке времени — стоят на месте, а не ползут за зверем
      const mul = b.sp === 'morak' ? 1.6 : 1, step = TRACK_DT * mul, iTop = Math.floor((ts - 3) / step), iLow = Math.ceil((ts - TRACK_T * mul) / step);
      for (let i = iTop; i >= iLow && k < 90; i--) {
        const tp = i * step, s = ts - tp, p = this.pathAt(b, tp), d = this.arc(p, hd);
        if (d > TRACK_SHOW) continue;
        const nx = this.pathAt(b, tp + 0.6), f = this.tanTo(p, nx) ?? this.anyTan(p), side = new pc.Vec3().cross(p, f).normalize();
        const q = p.clone().add(side.mulScalar(((i & 1) ? 0.35 : -0.35) * b.sc / this.h.R)).normalize();
        let pr = this.prints[k];
        if (!pr) { const e = new pc.Entity('kw-print', H.app); e.addComponent('render', { type: 'plane', material: this.printTex(b.sp), castShadows: false, receiveShadows: false }); H.app.root.addChild(e); pr = { e, on: true }; this.prints.push(pr); }
        const r = pr.e.render!; if (r.meshInstances[0] && r.meshInstances[0].material !== this.printTex(b.sp)) r.meshInstances[0].material = this.printTex(b.sp);
        pr.e.enabled = true; pr.on = true;
        pr.e.setPosition(q.clone().mulScalar(H.R + H.ground(q) + 0.04));
        H.orient(pr.e, q, 0, f);
        const sz = (b.sp === 'bear' ? 1.25 : b.sp === 'ank' ? 1.7 : b.sp === 'deer' ? 0.8 : 0.95) * (1 - 0.3 * s / (TRACK_T * mul));   // видно с игровой камеры
        pr.e.setLocalScale(sz, 1, sz * (b.sp === 'ank' ? 1.6 : 1.2));
        k++;
        if (d < 5 && (!best || s < best.age)) best = { b, age: s };
      }
    }
    for (let i = k; i < this.prints.length; i++) if (this.prints[i]!.on) { this.prints[i]!.e.enabled = false; this.prints[i]!.on = false; }
    this.trackBest = best;
    if (best && Date.now() - this.trackTold > 90000) { this.trackTold = Date.now(); H.toast('🐾 ' + t('k.kw_track_tip')); }
  }

  // ══ лорд: прячется, запах ══
  hidden(): boolean { return KWILD_ON && !!this.hideAt && this.exposeT <= 0; }
  private hideFrame(hd: pc.Vec3, dt: number): void {
    this.exposeT = Math.max(0, this.exposeT - dt);
    let at: pc.Vec3 | null = null;
    for (const c of this.actC) if (c.hide && this.arc(hd, c.hide) < HIDE_R) { at = c.hide; break; }
    this.hideAt = at;
    const hid = this.hidden();
    if (hid && !this.hiddenWas) this.h.toast('🤫 ' + t('k.kw_hidden'));
    this.hiddenWas = hid;
  }
  private exposed(): void { if (this.hideAt && this.exposeT <= 0) this.h.toast('👁 ' + t('k.kw_exposed')); this.exposeT = EXPOSE_T; }
  private scentFrame(hd: pc.Vec3, inMain: boolean): void {
    if (!inMain) return;
    const l = this.scent[this.scent.length - 1], tn = now();
    if (!l || this.arc(l.d, hd) > SCENT_STEP) { this.scent.push({ d: hd.clone(), t: tn }); if (this.scent.length > SCENT_MAX) this.scent.splice(0, this.scent.length - SCENT_MAX); }
    while (this.scent.length && tn - this.scent[0]!.t > SCENT_AGE) this.scent.shift();
  }
  private weak(): number { const mx = this.h.heroMaxHp?.() ?? 0, hp = this.h.heroHpNow?.() ?? mx; return mx > 0 ? hp / mx : 1; }

  // ══ модели ══
  private free(b: Beast): void { if (b.slot >= 0) { const s = this.pool[b.slot]!; s.owner = null; s.holder.enabled = false; b.slot = -1; } }
  private makeSlot(sp: Sp): Slot | null {
    const r = this.res[sp];
    if (!r) return null;
    const H = this.h, holder = new pc.Entity('kw-wild-' + sp, H.app);
    let model: pc.Entity, sl: Slot;
    if (sp === 'wolf' || sp === 'deer') {
      model = H.inst(r); holder.addChild(model);
      const br = new BeastRig(model, sp); sl = { sp, holder, model, owner: null, beast: br.valid ? br : null };
    } else if (sp === 'bear') {
      model = r.instantiateRenderEntity({ castShadows: false, receiveShadows: false }); holder.addChild(model);
      const br = new BeastRig(model, 'bear'); sl = { sp, holder, model, owner: null, beast: br.valid ? br : null };
    } else if (sp === 'morak') {
      model = r.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
      for (const c of model.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
        const mt = (mi.material as pc.StandardMaterial).clone();
        mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(0.85, 0.55, 0.5); mt.emissiveIntensity = 0.22; mt.useMetalness = false; mt.gloss = 0; mt.update();
        mi.material = mt;
      }
      holder.addChild(model); sl = { sp, holder, model, owner: null, mrig: new MorakRig(model) };
    } else {
      model = r.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
      const ms = model.getLocalScale(); model.setLocalScale(ms.x * ANK_MODEL, ms.y * ANK_MODEL, ms.z * ANK_MODEL);
      holder.addChild(model); sl = { sp, holder, model, owner: null, arig: new AnkRig(model) };
    }
    H.app.root.addChild(holder); holder.enabled = false;
    return sl;
  }
  private assignSlots(hd: pc.Vec3): void {
    const want = new Map<Sp, Beast[]>();
    for (const b of this.near) {
      const d = this.varc(b.dir, hd);
      const show = b.mode === 'dead' ? b.t < 20 && d < SHOW_R : (b.emerge > 0.01 || b.mode === 'burrow') && d < SHOW_R;   // Матке модель заранее — рывок без модели не ранит
      if (!show) { if (b.slot >= 0) this.free(b); continue; }
      let l = want.get(b.sp); if (!l) want.set(b.sp, l = []); l.push(b);
    }
    for (const [sp, l] of want) {
      if (!this.res[sp]) { this.loadRes(sp, SP[sp].url); continue; }
      l.sort((a, b) => this.varc(a.dir, hd) - this.varc(b.dir, hd));
      const keep = l.filter((b, i) => i < POOL[sp] || this.fighting(b)).slice(0, POOL_MAX);
      for (const b of l) if (b.slot >= 0 && !keep.includes(b)) this.free(b);
      for (const b of keep) {
        if (b.slot >= 0) continue;
        let si = this.pool.findIndex((s) => s.sp === sp && !s.owner);
        if (si < 0 && this.pool.filter((s) => s.sp === sp).length < keep.length) { const s = this.makeSlot(sp); if (s) { this.pool.push(s); si = this.pool.length - 1; } }
        if (si >= 0) { this.pool[si]!.owner = b; b.slot = si; }
      }
    }
  }

  // ══ бой ══
  private name(b: Beast): string { return b.alpha ? t('k.kw_alpha') : b.apex ? t('k.kw_ap_' + b.sp) : t('k.kw_' + b.sp); }
  private up(b: Beast): boolean { return b.mode !== 'dead' && b.emerge > 0.45 && b.mode !== 'scatter'; }
  private hgt(b: Beast): number { return b.sp === 'ank' ? 1.53 * b.sc : b.S.h * (b.sc / SP[b.sp].sc[0]); }
  private rad(b: Beast): number { return b.sp === 'ank' ? 0.87 * b.sc : b.S.r * (b.sc / SP[b.sp].sc[0]); }
  private reach(b: Beast): number { return b.sp === 'ank' ? 1.6 * b.sc : b.S.reach * (b.sc / SP[b.sp].sc[0]); }
  private pos(b: Beast, lift = 0): pc.Vec3 {
    const H = this.h, foot = b.sp === 'ank' ? ANK_FOOT * b.sc : 0;
    const air = b.mode === 'leap' ? Math.sin(Math.min(1, b.leapT / 0.55) * Math.PI) * (b.sp === 'morak' ? 2.4 : 0.6) : 0;
    const crouch = b.mode === 'ambush' ? 0.5 : 0;
    return b.dir.clone().mulScalar(H.R + H.ground(b.dir) + lift + air - foot - crouch - (1 - b.emerge) * this.hgt(b) * 1.15);
  }
  /** Удар по лорду: по его защите, но не меньше доли запаса жизней. */
  private hurt(b: Beast, k: number, floor: number): void {
    const H = this.h, mx = H.heroMaxHp?.() ?? 0, j = H.heroJumping() ? 0.5 : 1;   // ревизия 13.11: прыжок — полурона, не бессмертие
    const base = H.dmg(b.atk * k * j * (H.mobK?.() ?? 1) * (b.enr ? 1.35 : 1), H.heroDef()).dmg;
    H.hurtHero(Math.max(base, Math.round(mx * floor * j)), t('k.kw_won'));
  }
  private takeHit(b: Beast, atk: number): { dmg: number; kill: boolean } {
    if (b.mode === 'dead' || b.hp <= 0) return { dmg: 0, kill: false };   // не награждать дважды
    const H = this.h, r = H.dmg(atk, b.def);
    const cap = Math.ceil(b.max / (b.apex ? MIN_HITS.apex : b.alpha ? MIN_HITS.alpha : MIN_HITS.wolf) * (r.crit ? 1.5 : 1));
    const dmg = Math.min(r.dmg, cap);   // Охота 2.0: шкура/броня — прокачка ускоряет, но не убивает с двух ударов
    b.hp -= dmg; b.flinch = 0.25; b.calm = 0;
    if (b.slot >= 0) H.flash?.(this.pool[b.slot]?.holder, r.crit);
    H.floatText(this.pos(b, this.hgt(b) + 0.6), `${dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    H.hitAt?.(this.pos(b, this.hgt(b) * 0.5), 'flesh');
    if (this.hideAt) this.exposed();
    if (b.hp <= 0) { this.kill(b); return { dmg, kill: true }; }
    this.provoked(b);
    return { dmg, kill: false };
  }
  private kill(b: Beast): void {
    const H = this.h;
    b.hp = 0; this.set(b, 'dead');
    b.respawnAt = Date.now() + (b.apex ? RESP_APEX : RESP_PACK) * 1000; this.hs.d[b.id] = b.respawnAt;
    if (b.sp === 'ank') this.sound('shriek', this.arc(b.dir, H.heroDir()), 1, 0.7);
    if (b.sp === 'wolf' || b.sp === 'deer' || b.sp === 'bear') {   // HIDE-ALL 28.11 (Дрон): шкуры с волка, оленя, медведя
      const n = peltRoll(b.sp); peltDrop(b.lvl, n);
      H.toast(`🧶 ${t(['k.bear_pelt', 'k.bear_pelt_thick', 'k.bear_pelt_old'][peltGrade(b.lvl)]!)} +${n}`);
    }
    if (b.apex) {
      H.reward(Math.round(mobCrown(b.lvl, true) * APEX_K));
      for (let i = 0; i < APEX_DROPS; i++) H.killXp(b.lvl, Math.round(b.max / APEX_DROPS));
      this.hs.tr[b.sp] = (this.hs.tr[b.sp] || 0) + 1; this.hs.b[b.sp] = Math.max(this.hs.b[b.sp] || 0, b.lvl);
      H.say('🏆 ' + t('k.kw_trophy') + ': ' + mobName(this.name(b), b.lvl, b) + ' · ' + t('k.kw_trophies') + ' ' + this.hs.tr[b.sp]);
      this.gloom?.fx('roar', 0.6, 0.6);
    } else {
      H.reward(Math.round(mobCrown(b.lvl, b.alpha) * (b.alpha ? ALPHA_K : WOLF_K)));
      H.toast(`☠️ ${mobName(this.name(b), b.lvl, b)}`);
      H.killXp(b.lvl, b.max);
      const pk = b.pack;
      if (pk && b.alpha && pk.members.some((m) => m.mode !== 'dead')) {   // вожак пал — стая бежит
        for (const m of pk.members) if (m.mode !== 'dead') { this.set(m, 'scatter'); m.respawnAt = Date.now() + RESP_PACK * 1000; this.hs.d[m.id] = m.respawnAt; }
        pk.mode = 'scatter'; pk.t = 0;
        H.say('🐺 ' + t('k.kw_pack_flee'));
      }
    }
    this.saveHunt();
  }
  /** Зверя ударили: проснулся / разозлился. */
  private provoked(b: Beast): void {
    if (b.pack) {
      const pk = b.pack;
      if (b.mode !== 'harry' && b.mode !== 'strike') pk.strikeCd = Math.min(pk.strikeCd, 1.5);   // достали волка издали — стая отвечает, но не мгновенно
      if (b.mode === 'pack' || b.mode === 'strike') { this.set(b, 'harry'); }
      if (pk.mode === 'roam' || pk.mode === 'track' || pk.mode === 'wait') { pk.mode = 'stalk'; pk.t = 0; }
      return;
    }
    if (b.sp === 'ank') { if (b.mode === 'under' || b.mode === 'dive') { this.set(b, 'burrow'); b.goal = null; } return; }
    if (b.mode === 'roam' || b.mode === 'graze' || b.mode === 'back' || b.mode === 'search' || b.mode === 'bolt' || b.mode === 'ambush') { this.notice(b, true); }
    if (b.sp === 'bear' && !b.enr && b.hp < b.max * 0.5) {   // шатун в ярости
      b.enr = true; this.h.toast('🐻 ' + this.name(b) + ' ' + t('k.kw_enrage'));
      this.h.trick?.('shake', this.pos(b, 1), 1, b.fwd); this.gloom?.fx('roar', 1, 0.75);
    }
  }
  private set(b: Beast, mode: Mode): void { b.mode = mode; b.t = 0; }
  aimPoint(from: pc.Vec3, maxSq: number): pc.Vec3 | null {
    let best: pc.Vec3 | null = null, bd = maxSq;
    for (const b of this.near) { if (!this.up(b) || b.mode === 'ambush') continue; const p = this.pos(b, this.hgt(b) * 0.5), d = p.clone().sub(from).lengthSq(); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  fightSnap(): { lvl: number; hp: number; max: number; atk: number; def: number; boss?: number }[] {
    const hd = this.h.heroDir();
    return this.near.filter((b) => this.fighting(b) && b.hp > 0 && this.arc(b.dir, hd) < 30).map((b) => ({ lvl: b.lvl, hp: Math.round(b.hp), max: b.max, atk: b.atk, def: b.def, ...(b.apex ? { boss: 1 } : {}) }));
  }
  private fighting(b: Beast): boolean { return b.mode === 'hunt' || b.mode === 'leap' || b.mode === 'heavy' || b.mode === 'rise' || b.mode === 'burrow' || b.mode === 'strike' || b.mode === 'harry' || (b.mode === 'pack' && !!b.pack && b.pack.mode === 'stalk' && this.arc(b.dir, this.h.heroDir()) < 20); }
  engaged(): boolean { const hd = this.h.heroDir(); for (const b of this.near) if (this.fighting(b) && b.mode !== 'pack' && this.arc(b.dir, hd) < 30) return true; return false; }
  arrowHit(p: pc.Vec3, atk: number): boolean {
    for (const b of this.near) {
      if (!this.up(b) || b.slot < 0) continue;
      const v = p.clone().sub(this.pos(b)), hh = Math.max(0.4, Math.min(this.hgt(b), v.dot(b.dir)));
      if (v.sub(b.dir.clone().mulScalar(hh)).lengthSq() > (this.rad(b) + 0.3) ** 2) continue;
      this.takeHit(b, atk); return true;
    }
    return false;
  }
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean } } | null {
    const hp = this.h.heroPos();
    let best: Beast | null = null, bd = 40;
    for (const b of this.near) { if (!this.up(b) || b.mode === 'ambush' || b.slot < 0) continue; const d = this.pos(b).distance(hp); if (d < bd) { bd = d; best = b; } }
    if (!best) return null;
    const b = best;
    return { pos: () => this.pos(b), alive: () => this.up(b), hit: (atk) => this.takeHit(b, atk) };
  }
  targets(): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number }[] {
    const out = [];
    for (const b of this.near) {
      if (!this.up(b) || b.slot < 0 || b.mode === 'ambush') continue;
      out.push({ pos: () => this.pos(b), at: () => this.pos(b), alive: () => this.up(b), hit: (atk: number) => this.takeHit(b, atk), h: this.hgt(b), r: this.rad(b) });
    }
    return out;
  }
  heroLost(): void {
    for (const b of this.near) if (b.mode !== 'dead' && b.mode !== 'scatter') { if (b.pack) this.set(b, 'pack'); else if (this.fighting(b)) this.set(b, b.sp === 'ank' ? 'dive' : 'back'); }
    for (const p of this.packs) if (p.mode !== 'gone' && p.mode !== 'scatter') { p.mode = 'roam'; p.frenzy = false; }
    this.scent = [];
  }

  // ══ движение ══
  private step(b: Beast, goal: pc.Vec3, sp: number, dt: number, top = true): boolean {
    const want = this.tanTo(b.dir, goal);
    if (!want) return false;
    const st = Math.min(sp * dt, Math.max(0.05, this.arc(b.dir, goal))) / this.h.R, r = this.rad(b);
    for (const a of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
      const md = a ? new pc.Quat().setFromAxisAngle(b.dir, a * 57.3).transformVector(want, new pc.Vec3()) : want;
      const c = b.dir.clone().add(md.clone().mulScalar(st)).normalize();
      if (top ? !this.walkable(c, r) : !this.mainland(c) || this.h.isOcean(c)) continue;
      if (top && this.crowd(b, c)) continue;
      b.dir = c;
      const f = md.clone().sub(c.clone().mulScalar(md.dot(c)));
      if (f.lengthSq() > 1e-10) b.fwd.lerp(b.fwd, f.normalize(), Math.min(1, dt * 6)).normalize();
      return true;
    }
    return false;
  }
  private crowd(b: Beast, c: pc.Vec3): boolean {
    for (const o of this.near) {
      if (o === b || o.mode === 'dead' || o.emerge < 0.3) continue;
      const lim = (this.rad(b) + this.rad(o)) * 1.05, nw = this.arc(b.dir, o.dir), then = this.arc(c, o.dir);
      if (then < lim && then < nw) return true;
    }
    return false;
  }
  private face(b: Beast, p: pc.Vec3, dt: number): void { const f = this.tanTo(b.dir, p.clone().normalize()); if (f) b.fwd.lerp(b.fwd, f, Math.min(1, dt * 7)).normalize(); }
  /** Точка вокруг c на расстоянии r под углом a. */
  private ring(c: pc.Vec3, a: number, r: number): pc.Vec3 { const [x, y] = this.basis(c); return c.clone().add(x.mulScalar(Math.cos(a) * r / this.h.R)).add(y.mulScalar(Math.sin(a) * r / this.h.R)).normalize(); }
  private swing(b: Beast, d: number, dt: number, safe: boolean, k = 1, slow = 1): void {
    const rc = this.reach(b), per = b.per = b.S.swing * (b.enr ? 0.75 : 1) * slow;
    if (b.swingT > 0 || d < rc + 1.2) b.swingT += dt;
    if (b.swingT > per) { b.swingT = 0; b.hitDone = false; }
    if (b.sp === 'ank' && b.swingT > per * 0.3 && b.swingT - dt <= per * 0.3) this.sound('snip', d, 1);
    if (b.swingT > per * 0.55 && !b.hitDone) {
      b.hitDone = true;
      if (!safe && b.slot >= 0 && d < rc) this.hurt(b, k, b.apex ? FLOOR.swing : FLOOR.bite);
    }
  }
  /** Трофейный зверь заметил лорда. */
  private notice(b: Beast, hit: boolean): void {
    const H = this.h, d = this.arc(b.dir, H.heroDir());
    if (b.sp === 'ank') {   // ревизия 13.11: Матка — наверху бьётся, под землёй — роет к лорду
      if (b.emerge > 0.45) { this.set(b, 'hunt'); b.swingT = -0.4; b.hitDone = false; } else { this.set(b, 'burrow'); b.goal = null; b.cd = 1.2; }
      return;
    }
    if (b.sp === 'deer') {
      if (hit) { this.set(b, 'hunt'); b.cd = 0.5; this.gloom?.fx('snort', Math.max(0.2, 1 - d / 60), 1); }
      else { this.set(b, 'bolt'); this.gloom?.fx('snort', Math.max(0.2, 1 - d / 60), 1.1); }
      return;
    }
    if (b.sp === 'morak') {
      if (hit || d < 12) { this.set(b, 'hunt'); return; }
      this.set(b, 'ambush'); b.goal = null; return;
    }
    if (b.sp === 'bear') {
      this.set(b, 'hunt'); b.heavyCd = 3;
      if (!b.seen) { b.seen = true; H.toast('🐻 ' + t('k.kw_bear_saw')); }
      H.trick?.('shake', this.pos(b, 1), Math.max(0.3, 1 - d / 50), b.fwd); this.gloom?.fx('roar', Math.max(0.3, 1 - d / 70), 0.8);
    }
  }
  private sense(b: Beast, d: number, sight: number): boolean {
    const H = this.h, run = this.vel.length() * H.R;
    let r = b.S.sense * sight * (H.heroCrouch() ? 0.5 : 1);
    if (b.sp === 'deer') r *= run > 5 ? 1 : run > 1 ? 0.45 : 0.3;   // Рогач: бегущего слышит издали, крадущегося — вблизи
    if (b.sp === 'bear' && H.isNight()) r *= 1.2;
    return d < r;
  }

  // ══ мысли трофейного зверя ══
  private thinkApex(b: Beast, dt: number, hd: pc.Vec3, hp: pc.Vec3, safe: boolean, sight: number): void {
    const H = this.h, S = b.S, ts = now();
    b.t += dt; b.cd = Math.max(0, b.cd - dt); b.heavyCd = Math.max(0, b.heavyCd - dt); b.flinch = Math.max(0, b.flinch - dt); b.rat = Math.max(0, b.rat - dt); b.calm += dt;
    const d = this.arc(b.dir, hd), home = this.arc(b.dir, b.terr.c), p0 = b.dir.clone(), ank = b.sp === 'ank';
    if (b.mode !== 'dead' && !ank) b.emerge = 1;
    if (ank && b.mode !== 'dead') b.emerge = Math.max(0, Math.min(1, b.emerge + (b.mode === 'rise' || b.mode === 'hunt' || b.mode === 'search' ? (b.mode === 'rise' ? dt / RISE_T : dt * 3) : -dt / DIVE_T)));
    if (b.calm > 30 && (b.mode === 'roam' || b.mode === 'graze' || b.mode === 'under' || b.mode === 'back') && b.hp < b.max) b.hp = Math.min(b.max, b.hp + b.max * 0.005 * dt);   // отлёживается долго (ревизия 13.11)
    if (this.hidden() && (b.mode === 'hunt' || b.mode === 'leap' || b.mode === 'heavy') && d < 45 && this.hideAt) { this.set(b, 'search'); b.goal = this.hideAt.clone(); }
    switch (b.mode) {
      case 'roam': case 'graze': {
        const p = this.pathAt(b, ts);
        if (this.arc(b.dir, p) > 4) this.step(b, p, S.walk * 2.2, dt); else { const f = this.tanTo(b.dir, this.pathAt(b, ts + 2)); b.dir = p; if (f) b.fwd.lerp(b.fwd, f, Math.min(1, dt * 3)).normalize(); }
        if (!safe && this.sense(b, d, sight)) this.notice(b, false);
        break;
      }
      case 'ambush': {   // Засадник: замер, ждёт, пока лорд пройдёт рядом
        if (safe && !this.hidden()) { this.set(b, 'back'); break; }
        this.face(b, hp, dt * 0.3);
        if (!safe && d < 12) {   // хрип из-за коряги — и через полсекунды прыжок
          if (!b.goal) { b.goal = hd.clone(); b.rat = 0.45; this.gloom?.fx('rasp', Math.max(0.5, 1 - d / 20), 1.2); }
          else if (b.rat <= 0) { this.leap(b, hd, 1.7); break; }
        } else if (b.goal) b.goal = null;   // лорд отошёл — в следующий раз снова хрип
        if (d > 70 || b.t > 60) this.set(b, 'back');
        break;
      }
      case 'bolt': {   // Рогач уносится прочь
        const away = this.tanTo(hd, b.dir) ?? b.fwd;
        this.step(b, this.along(b.dir, away, 30), 11, dt);
        if (b.t > 6 || d > 90) this.set(b, 'back');
        break;
      }
      case 'under': {   // Матка под землёй по своей тропе
        const p = this.pathAt(b, ts);
        this.step(b, p, S.walk * 2, dt, false);
        if (!safe && this.sense(b, d, sight)) { this.set(b, 'burrow'); b.goal = null; this.sound('rattle', d, 0.8); b.rat = 1.4; b.cd = 1.2; }
        break;
      }
      case 'burrow': {   // кружит под лордом; вспухает бугор — и рвётся вверх там, где лорд стоял
        if (safe) { this.set(b, 'under'); b.goal = null; break; }
        if (d > LEASH || home > LEASH) { this.set(b, 'under'); break; }
        if (!b.goal) {
          if (b.cd <= 0 && d < 9) { b.goal = hd.clone(); b.t = 0; this.sound('rattle', 0, 1.1, 0.8); H.trick?.('shake', hp, 0.5, b.fwd); }
          else this.step(b, this.ring(hd, b.ang + b.t * 0.6, 6), BURROW, dt, false);
        } else {
          this.step(b, b.goal, BURROW * 1.4, dt, false);
          if (b.t > 1.0) {   // вырвалась
            this.set(b, 'rise'); this.burst(b); this.face(b, hp, 1); this.sound('shriek', d, 1.1); b.rat = 1.5;
            H.trick?.('shake', this.pos(b, 0.5), 1, b.fwd);
            if (!safe && b.slot >= 0 && this.arc(hd, b.goal) < 2.6 * b.sc / 3.4 && !H.heroJumping()) this.hurt(b, 1.6, FLOOR.ank);
            b.goal = null;
          }
        }
        break;
      }
      case 'rise':
        this.face(b, hp, dt);
        if (b.emerge >= 1) { this.set(b, 'hunt'); b.swingT = -0.4; b.hitDone = false; }
        break;
      case 'hunt': {
        if (safe && !this.hidden()) { this.set(b, ank ? 'dive' : 'back'); break; }
        if (d > LEASH * 0.7 || home > LEASH) { this.set(b, ank ? 'dive' : 'back'); b.cd = 4; break; }
        const rc = this.reach(b);
        if (ank && b.t > 7) { this.set(b, 'dive'); b.cd = 2.5; break; }   // Матка: на поверхности недолго, снова под землю
        if (b.sp === 'morak' && b.t > 6 + (b.ang % 3)) { this.set(b, 'vanish'); break; }   // Засадник растворяется в тумане
        if (b.sp === 'deer' && b.t > 5) { this.set(b, 'bolt'); b.t = 3; break; }           // Рогач бьёт и уходит
        if (b.sp === 'bear' && b.heavyCd <= 0 && d < rc + 1.5) { this.set(b, 'heavy'); b.hitDone = false; this.gloom?.fx('growl', 0.9, 0.7); break; }
        if ((b.sp === 'deer' || b.sp === 'morak' || b.sp === 'bear') && b.cd <= 0 && d > rc + 2 && d < (b.sp === 'deer' ? 18 : 11)) { this.leap(b, hd, b.sp === 'deer' ? 2.0 : 1.4); break; }
        if (d > rc * 0.7) this.step(b, hd, Math.min(S.chase * (b.enr ? 1.12 : 1), RUN_HERO - 0.6) * (b.flinch > 0 ? 0.4 : 1), dt); else this.face(b, hp, dt);
        if (d < rc + 3) this.face(b, hp, dt);
        this.swing(b, d, dt, safe);
        break;
      }
      case 'heavy': {   // шатун встаёт на дыбы — и обрушивается
        this.face(b, hp, dt * 0.5);
        if (b.t > 0.95 && !b.hitDone) {
          b.hitDone = true; H.trick?.('shake', this.pos(b, 0.5), 1, b.fwd); this.gloom?.fx('roar', 0.7, 0.9);
          if (!safe && b.slot >= 0 && d < this.reach(b) + 1.2 && !H.heroJumping()) this.hurt(b, 2.4, FLOOR.heavy);
        }
        if (b.t > 1.5) { this.set(b, 'hunt'); b.heavyCd = (b.enr ? 5 : 7.5) + Math.random() * 2; b.hitDone = false; b.swingT = 0; }
        break;
      }
      case 'leap': {
        b.leapT += dt;
        const f = b.leapF, dur = b.sp === 'deer' ? 1.0 : 0.55, sp = b.sp === 'deer' ? 15 : b.sp === 'bear' ? 12 : 16;
        if (f) { const g = b.dir.clone().add(f.clone().mulScalar(sp * dt / H.R)).normalize(); if (this.walkable(g, this.rad(b))) { b.dir = g; b.fwd.copy(f); } else b.leapT = dur; }
        if (!b.leapHit && !safe && b.slot >= 0 && d < this.reach(b) + 0.8) { b.leapHit = true; this.hurt(b, b.goal ? 1 : 1.25, b.goal ? FLOOR.swing : FLOOR.heavy * 0.5); }
        if (b.leapT >= dur) { this.set(b, 'hunt'); b.swingT = 0; }
        break;
      }
      case 'vanish': {   // Засадник уходит в туман и заходит с другой стороны
        const away = this.tanTo(hd, b.dir) ?? b.fwd;
        if (b.t < 2.5) this.step(b, this.along(b.dir, away, 30), 12, dt);
        else if (b.t < 8) this.step(b, this.ring(hd, b.ang + Math.PI * 0.8 + b.t * 0.25, 26), 9, dt);
        else { this.set(b, 'ambush'); b.ang += 2.1; b.goal = null; }
        break;
      }
      case 'search': this.searchStep(b, dt, safe); break;
      case 'back': {
        if (!safe && b.cd <= 0 && this.sense(b, d, sight * 0.8)) { this.notice(b, b.sp === 'deer' && b.hp < b.max * 0.6); break; }   // раненый Рогач не бежит — бодает
        const p = this.pathAt(b, ts);
        if (this.arc(b.dir, p) < 3 || (!this.step(b, p, S.walk * 2.4, dt) && b.t > 8)) { this.set(b, b.sp === 'deer' ? 'graze' : ank ? 'under' : 'roam'); b.enr = false; }
        break;
      }
      case 'dive':
        if (b.emerge <= 0) { this.set(b, 'under'); b.cd = 2; }
        break;
      case 'dead':
        if (Date.now() > b.respawnAt) { delete this.hs.d[b.id]; b.hp = b.max; b.enr = false; b.seen = false; b.dir = this.pathAt(b, ts); this.set(b, ank ? 'under' : b.sp === 'deer' ? 'graze' : 'roam'); b.emerge = ank ? 0 : 1; this.saveHunt(); }
        break;
      default: break;
    }
    b.spd = dt > 0 ? this.arc(p0, b.dir) / dt : 0;
  }
  private leap(b: Beast, hd: pc.Vec3, k: number): void {
    this.set(b, 'leap'); b.leapF = this.tanTo(b.dir, hd); b.leapHit = false; b.leapT = 0; b.cd = 4 + Math.random() * 2; b.goal = null;
    if (k < 1.5) b.goal = hd.clone();   // goal != null — обычный бросок (×1), иначе ×1.5
    this.h.trick?.(b.sp === 'morak' ? 'leap' : 'swing', this.pos(b, 1), Math.max(0.2, 1 - this.arc(b.dir, hd) / 40), b.fwd);
    if (b.sp === 'morak') this.gloom?.fx('rasp', 0.8, 1.2);
  }
  /** У расщелины: подходит, нюхает, хрипит, суёт морду в щель; потом нехотя уходит. */
  private searchStep(b: Beast, dt: number, safe: boolean): void {
    const H = this.h, c = b.goal ?? this.hideAt;
    if (!c) { this.set(b, b.pack ? 'pack' : 'back'); return; }
    if (!this.hidden() && !safe) { if (b.pack) { this.set(b, 'strike'); b.hitDone = false; b.swingT = 0; b.goal = null; } else this.notice(b, true); return; }
    const lead = !b.pack || b === b.pack.members.find((m) => m.mode !== 'dead' && m.mode !== 'scatter');
    const dc = this.arc(b.dir, c);
    if (lead) {
      const out = this.tanTo(c, b.dir) ?? this.anyTan(c), gap = this.along(c, out, HIDE_WALL + this.rad(b) * 0.6 + 0.2);
      if (this.arc(b.dir, gap) > 0.6 && b.t < 40) this.step(b, gap, b.S.walk * 1.3, dt, false);
      else this.face(b, c.clone().mulScalar(H.R), dt * 0.8);
      b.sniff -= dt;
      if (dc < 9 && b.sniff <= 0) { b.sniff = 0.9 + Math.random() * 1.4; const r = Math.random(); this.gloom?.fx(r < 0.55 ? 'sniff' : r < 0.85 ? 'rasp' : 'growl', 1, b.sp === 'bear' ? 0.75 : b.sp === 'wolf' ? 1.2 : 1); }
      if (dc < 10 && b.t > 3 && b.told + 30000 < Date.now()) { b.told = Date.now(); H.toast('🫣 ' + t('k.kw_sniff')); }
    } else {
      this.step(b, this.ring(c, b.ang + b.t * 0.22, 9 + (b.id.length % 3) * 1.5), b.S.walk * 1.1, dt);
    }
    if (b.t > 16 + (b.ang % 7)) {   // ушёл, но недалеко
      if (b.pack) { this.set(b, 'pack'); if (b.pack.mode === 'search') { b.pack.mode = 'wait'; b.pack.t = 0; } }
      else { this.set(b, b.sp === 'ank' ? 'dive' : 'back'); b.cd = 6; }
      b.goal = null;
    }
  }

  // ══ стая волков-следопытов ══
  private thinkPack(p: Pack, dt: number, hd: pc.Vec3, safe: boolean, inMain: boolean): void {
    const H = this.h, ts = now();
    p.t += dt; p.strikeCd = Math.max(0, p.strikeCd - dt);
    const alive = p.members.filter((m) => m.mode !== 'dead' && m.mode !== 'scatter');
    if (p.mode === 'gone') {
      if (p.members.every((m) => m.mode === 'dead' && Date.now() > m.respawnAt)) { for (const m of p.members) { delete this.hs.d[m.id]; m.hp = m.max; m.emerge = 1; m.enr = false; m.flinch = 0; m.goal = null; m.dir = this.packPath(p, ts); this.set(m, 'pack'); } p.mode = 'roam'; p.frenzy = false; this.saveHunt(); }
      return;
    }
    if (!alive.length) { if (p.mode !== 'scatter' || p.t > 12) { p.mode = 'gone'; for (const m of p.members) { if (m.mode !== 'dead') { m.mode = 'dead'; m.t = 99; } if (!m.respawnAt || m.respawnAt < Date.now()) m.respawnAt = Date.now() + RESP_PACK * 1000; this.hs.d[m.id] = m.respawnAt; } this.saveHunt(); } return; }
    if (p.mode === 'roam' && this.arc(alive[0]!.dir, hd) > SHOW_R) {   // отставший волк вернулся к стае — не на глазах у лорда
      let back = false;
      for (const m of p.members) if (m.mode === 'dead' && Date.now() > m.respawnAt && this.arc(m.dir, hd) > SHOW_R) { delete this.hs.d[m.id]; m.hp = m.max; m.emerge = 1; m.enr = false; m.flinch = 0; m.goal = null; m.dir = alive[0]!.dir.clone(); this.set(m, 'pack'); back = true; }
      if (back) this.saveHunt();
    }
    const lead = alive[0]!, dl = this.arc(lead.dir, hd);
    const hid = this.hidden();
    switch (p.mode) {
      case 'roam': {
        p.anchor = this.packPath(p, ts);
        if (!inMain || safe) break;
        // запах лорда: прошёл рядом с тропой стаи — берут след
        for (let i = this.scent.length - 1; i >= 0; i--) {
          const s = this.scent[i]!;
          if (ts - s.t < SCENT_AGE * 0.8 && this.arc(s.d, lead.dir) < SCENT_R) { p.mode = 'track'; p.ti = i; p.t = 0; break; }
        }
        if (p.mode === 'roam' && dl < SP.wolf.sense * (H.heroCrouch() ? 0.5 : 1)) { p.mode = 'stalk'; p.t = 0; }
        if (p.mode !== 'roam') {
          if (this.howl) this.howl.play(Math.max(0.25, 1 - dl / 260));
          if (Date.now() - p.told > 180000) { p.told = Date.now(); H.say('🐺 ' + t('k.kw_pack_scent')); }
        }
        break;
      }
      case 'track': {   // по следу лорда, точка за точкой
        if (!inMain) { p.mode = 'roam'; break; }
        if (p.ti >= this.scent.length) p.ti = this.scent.length - 1;
        const s = this.scent[Math.max(0, p.ti)];
        if (!s) { p.mode = 'roam'; break; }
        if (this.arc(lead.dir, s.d) < 3) p.ti = Math.min(this.scent.length - 1, p.ti + 1);
        p.anchor = s.d.clone();
        if (dl < 52 && !safe) { p.mode = 'stalk'; p.t = 0; p.stalkT = 0; if (this.howl) this.howl.play(0.9); }
        if (p.t > 240) p.mode = 'roam';
        break;
      }
      case 'stalk': {
        p.anchor = hd.clone(); p.stalkT += dt;
        if (!inMain || dl > 160) { p.mode = 'roam'; p.frenzy = false; break; }
        if (hid && this.hideAt) { p.mode = 'search'; p.t = 0; for (const m of alive) { this.set(m, 'search'); m.goal = this.hideAt.clone(); } break; }
        if (safe) break;
        if (p.stalkT > 2 && Date.now() - p.told > 60000 && dl < 45) { p.told = Date.now(); H.toast('👁 ' + t('k.kw_pack_near')); }
        const w = this.weak();
        if (w < 0.3) { p.frenzy = true; for (const m of alive) if (m.mode === 'pack') this.set(m, 'hunt'); }   // добить (и после расщелины)
        else if (p.frenzy && w > 0.55) p.frenzy = false;
        if (p.strikeCd <= 0) {
          p.strikeCd = 1;
          const busy = this.near.some((o) => o.apex && this.fighting(o) && this.arc(o.dir, hd) < 25);
          const pr = 0.05 + (w < 0.65 ? 0.3 : 0) + (this.stillT > 5 ? 0.25 : 0) + (busy ? 0.4 : 0) + (p.stalkT > 22 ? 0.15 : 0);
          if (Math.random() < pr) {
            p.waves++;
            const free = alive.filter((m) => m.mode === 'pack' && (!m.alpha || w < 0.4 || alive.length <= 2 || p.waves % 3 === 0));   // вожак тоже бросается — каждая третья волна
            const back = this.vel.lengthSq() > 1e-12 ? this.vel.clone().normalize().mulScalar(-1) : null;
            free.sort((a, b) => (back ? (this.tanTo(hd, b.dir)?.dot(back) ?? 0) - (this.tanTo(hd, a.dir)?.dot(back) ?? 0) : 0));   // сзади — первыми
            const n = Math.min(free.length, w < 0.65 || busy ? 2 : 1);
            for (let i = 0; i < n; i++) { this.set(free[i]!, 'strike'); free[i]!.swingT = 0; free[i]!.hitDone = false; }
            if (n) { p.strikeCd = 3.2 + Math.random() * 3; this.gloom?.fx('growl', Math.max(0.3, 1 - dl / 40), 1.25); }
          }
        }
        break;
      }
      case 'search':
        p.anchor = this.hideAt?.clone() ?? p.anchor;
        if (!hid) { p.mode = 'stalk'; p.strikeCd = 0; for (const m of alive) if (m.mode === 'search') this.set(m, 'pack'); }
        break;
      case 'wait':   // ушли от расщелины, но ждут поодаль
        p.anchor = hd.clone();
        if (!hid && !safe) { p.mode = 'stalk'; p.strikeCd = 0.5; p.stalkT = 15; for (const m of alive) if (m.mode === 'search') { this.set(m, 'pack'); m.goal = null; } }
        else if (p.t > 45) { p.mode = 'roam'; for (const m of alive) if (m.mode === 'search') { this.set(m, 'pack'); m.goal = null; } }
        break;
    }
  }
  private thinkWolf(b: Beast, dt: number, hd: pc.Vec3, hp: pc.Vec3, safe: boolean): void {
    const H = this.h, S = b.S, p = b.pack!, p0 = b.dir.clone();
    b.t += dt; b.cd = Math.max(0, b.cd - dt); b.flinch = Math.max(0, b.flinch - dt);
    const d = this.arc(b.dir, hd), i = p.members.indexOf(b);
    switch (b.mode) {
      case 'pack': {
        if (p.mode === 'roam' || p.mode === 'track') {   // цепочкой за вожаком
          const lead = p.members.find((m) => m.mode !== 'dead' && m.mode !== 'scatter');
          if (b === lead) this.step(b, p.anchor, p.mode === 'track' ? TRACK_SPD : S.walk * 1.6, dt);
          else if (lead) { const back = lead.fwd.clone().mulScalar(-1), side = new pc.Vec3().cross(lead.dir, lead.fwd).normalize(); const g = lead.dir.clone().add(back.mulScalar(3.2 * i / H.R)).add(side.mulScalar(((i % 2) ? 1 : -1) * 0.9 / H.R)).normalize(); this.step(b, g, (p.mode === 'track' ? TRACK_SPD : S.walk * 1.6) * 1.15, dt); }
        } else if (p.mode === 'stalk' || p.mode === 'wait') {   // кружат в тумане
          const r = p.mode === 'wait' ? 44 + i * 3 : STALK_R[0] + ((i * 5.3) % (STALK_R[1] - STALK_R[0]));
          let a = b.ang + p.t * (0.16 + (i % 3) * 0.05) * ((i % 2) ? 1 : -1);
          // лорд бросился на волка — тот отскакивает
          const tw = this.tanTo(hd, b.dir), run = this.vel.length() * H.R, few = p.members.filter((m) => m.mode !== 'dead' && m.mode !== 'scatter').length <= 2;
          if (b.cd > 2.8 && tw) { this.step(b, this.along(b.dir, tw, 12), S.chase, dt); break; }   // отскок длится ~1.2 с
          if (!(b.alpha && few) && b.cd <= 0 && tw && run > 4 && d < 14 && this.vel.clone().normalize().dot(tw) > 0.75) { b.cd = 4; a = b.ang; this.step(b, this.along(b.dir, tw, 12), S.chase, dt); break; }   // лорд бросился — отскок (не чаще раза в 4 с)
          this.step(b, this.ring(hd, a, r), Math.min(d > r + 10 ? S.chase : S.walk * 2.2, RUN_HERO + 0.3), dt);   // бегущий лорд медленно отрывается
          if (d < r + 6) this.face(b, hp, dt * 0.5);
          if (Math.random() < dt * 0.05 && d < 40) this.gloom?.fx('growl', Math.max(0.15, 0.6 - d / 70), 1.3);
        }
        break;
      }
      case 'strike': {   // бросок с фланга: укус — и прочь
        if (safe) { this.set(b, 'pack'); break; }
        const rc = this.reach(b);
        this.step(b, hd, S.chase, dt);
        if (d < rc + 0.4 && !b.hitDone) {
          b.hitDone = true;
          if (b.slot >= 0) this.hurt(b, 1.25, FLOOR.bite);
          H.trick?.('swing', this.pos(b, 1), 0.6, b.fwd);
          this.set(b, 'harry');
        }
        if (b.t > 5) this.set(b, 'harry');
        break;
      }
      case 'harry': {   // отбежать в туман и снова к стае
        const away = this.tanTo(hd, b.dir) ?? b.fwd;
        this.step(b, this.along(b.dir, away, 20), S.chase, dt);
        if (d > 22 || b.t > 3.5) this.set(b, p.frenzy ? 'hunt' : 'pack');
        break;
      }
      case 'hunt': {   // добивают
        if (safe) { this.set(b, 'pack'); break; }
        const rc = this.reach(b);
        if (d > rc * 0.7) this.step(b, this.ring(hd, b.ang, rc * 0.7), S.chase * (b.flinch > 0 ? 0.4 : 1), dt); else this.face(b, hp, dt);
        this.swing(b, d, dt, safe, 1.1, 2);   // добивают, но не мгновенно — есть секунды выпить зелье или прыгнуть в расщелину
        if (!p.frenzy) this.set(b, 'pack');
        break;
      }
      case 'search': this.searchStep(b, dt, safe); break;
      case 'scatter': {
        const away = this.tanTo(hd, b.dir) ?? b.fwd;
        this.step(b, this.along(b.dir, away, 40), S.chase, dt);
        break;
      }
      default: break;
    }
    b.spd = dt > 0 ? this.arc(p0, b.dir) / dt : 0;
  }
  private sound(k: AnkSound, d: number, g = 1, rate = 1): void {
    if (!this.snd || d > 55 || this.h.mapMode()) return;
    this.snd.play(k, g * (1 - d / 55) ** 1.5, rate);
  }

  // ══ кадр ══
  update(dt: number): void {
    if (!KWILD_ON || this.destroyed) return;
    try {
      const H = this.h, hd = H.heroDir(), map = H.mapMode();
      const onK = H.onKagun(hd);
      if (onK || this.gates) this.gateFrame(hd, map);
      const inMain = this.mainland(hd);
      this.gloom?.update(dt, onK && !map, inMain);
      const v = hd.clone().sub(this.lastHd);
      if (v.length() * H.R < 5) this.vel.lerp(this.vel, v.mulScalar(1 / Math.max(dt, 1e-3)), Math.min(1, dt * 4)); else this.vel.set(0, 0, 0);
      this.stillT = this.vel.length() * H.R < 0.6 ? this.stillT + dt : 0;
      this.lastHd.copy(hd);
      if (!onK) {
        if (this.actT.length) { for (const tr of this.actT) this.unloadTerr(tr); this.actT = []; this.near = []; this.packs = []; }
        if (this.actC.length) { for (const c of this.actC) this.unloadCell(c); this.actC = []; }
        for (const b of this.bits) b.e.enabled = false;
        for (const p of this.prints) if (p.on) { p.e.enabled = false; p.on = false; }
        this.wasIn = false; this.scent = [];
        return;
      }
      if (inMain && !this.wasIn && Date.now() - this.warnT > 120000) { this.warnT = Date.now(); H.say('☠️ ' + t('k.kw_enter2')); }
      this.wasIn = inMain;
      this.mats();
      this.scanT -= dt;
      if (this.scanT <= 0) { this.scanT = 0.5; this.scanCells(hd); this.scanTerr(hd); this.assignSlots(hd); }
      this.hideFrame(hd, dt);
      this.scentFrame(hd, inMain);
      const hp = H.heroPos(), safe = H.heroSafe() || this.hidden() || !inMain, sight = H.sightMul?.() ?? 1;
      for (const p of this.packs) this.thinkPack(p, dt, hd, safe, inMain);
      for (const b of this.near) {
        if (b.mode === 'dead') { b.t += dt; if (!b.pack && Date.now() > b.respawnAt) this.thinkApex(b, dt, hd, hp, safe, sight); }
        else if (b.pack) this.thinkWolf(b, dt, hd, hp, safe);
        else this.thinkApex(b, dt, hd, hp, safe, sight);
        this.draw(b, dt, hd, map);
      }
      for (const c of this.actC) this.drawCell(c, hd, map);
      for (const tr of this.actT) this.drawLair(tr, hd, map);
      this.trackFrame(hd, map, dt);
      this.dread(dt, hd, inMain && !map);
      for (const b of this.bits) {
        if (!b.e.enabled) continue;
        b.age += dt;
        if (b.age > 1.5 || map) { b.e.enabled = false; continue; }
        b.v.add(b.up.clone().mulScalar(-14 * dt)); b.p.add(b.v.clone().mulScalar(dt));
        const d = b.p.clone().normalize(), g = H.R + H.ground(d);
        if (b.p.length() < g) { b.p.copy(d.mulScalar(g)); b.v.mulScalar(0.25); }
        b.e.setPosition(b.p);
      }
    } catch (e) { console.warn('[kwild]', e); }
  }
  /** Жуть: сердце, когда зверь у расщелины; далёкий рёв трофейного зверя — подсказка, где искать. */
  private dread(dt: number, hd: pc.Vec3, on: boolean): void {
    if (!on || !this.gloom) return;
    let close = 99;
    for (const b of this.near) if (b.mode === 'search' || (this.hidden() && b.mode !== 'dead' && b.emerge > 0.5)) close = Math.min(close, this.arc(b.dir, hd));
    this.heartT -= dt;
    if (this.hidden() && close < 14 && this.heartT <= 0) { this.heartT = 0.55 + close * 0.04; this.gloom.fx('heart', Math.max(0.35, 1 - close / 16), 1); }
    this.roarT -= dt;
    if (this.roarT <= 0) {
      this.roarT = 35 + Math.random() * 45;
      let best: Beast | null = null, bd = 1e9;
      for (const tr of this.actT) { const b = tr.apex; if (!b || b.mode === 'dead') continue; const d = this.arc(b.dir, hd); if (d > 45 && d < bd) { bd = d; best = b; } }
      if (best && bd < 300) this.gloom.fx(best.sp === 'deer' ? 'snort' : best.sp === 'ank' ? 'rasp' : 'roar', Math.max(0.15, 0.55 - bd / 600), best.sp === 'bear' ? 0.7 : 1);
    }
  }
  private drawCell(c: Cell, hd: pc.Vec3, map: boolean): void {
    const H = this.h, dv = this.varc(c.c, hd), vis = !map && dv < DEC_R;
    if (vis && !c.built) this.buildCell(c);
    for (const e of c.ents) if (e.enabled !== vis) e.enabled = vis;
    if (c.hide) {
      const d = this.varc(c.hide, hd), hv = !map && d < SHOW_R + 40;
      if (hv && !c.rock && this.stone) c.rock = this.makeRock(c.hide, hseed(c.key.length, Math.round(c.hide.x * 1e5), Math.round(c.hide.z * 1e5)));
      if (c.rock && c.rock.enabled !== hv) c.rock.enabled = hv;
      if (hv && d < 35 && !(this.hideAt && this.hideAt === c.hide)) H.tag('kw-hide-' + c.key, c.hide.clone().mulScalar(H.R + H.ground(c.hide) + 5.4),
        `<div style="font:800 12px system-ui,sans-serif;color:#cfd6e0;text-align:center;text-shadow:0 1px 3px #000">🕳 ${t('k.kw_hide')}</div>`);
    }
  }
  private drawLair(tr: Terr, hd: pc.Vec3, map: boolean): void {
    const H = this.h;
    if (!tr.apex || tr.apex.sp === 'deer') return;
    const d = this.varc(tr.c, hd), vis = !map && d < 70;
    if (vis && !tr.lair && this.bone) tr.lair = this.makeLair(tr);
    if (tr.lair && tr.lair.enabled !== vis) tr.lair.enabled = vis;
    if (vis && d < 22) H.tag('kw-lair-' + tr.key, tr.c.clone().mulScalar(H.R + H.ground(tr.c) + 4.2),
      `<div style="font:800 12px system-ui,sans-serif;color:#e0b9a8;text-align:center;text-shadow:0 1px 3px #000">🦴 ${t('k.kw_lair')}: ${this.name(tr.apex)}</div>`);
  }
  private draw(b: Beast, dt: number, hd: pc.Vec3, map: boolean): void {
    const H = this.h, d = this.varc(b.dir, hd);
    if (b.sp === 'ank') {
      const mv = !map && b.mode !== 'dead' && b.emerge < 0.95 && d < SHOW_R && !!this.moundMesh;
      if (mv && !b.mound) { b.mound = this.mesh('kw-mound', this.moundMesh!, this.soil!); H.app.root.addChild(b.mound); }
      if (b.mound) {
        if (b.mound.enabled !== mv) b.mound.enabled = mv;
        if (mv) {
          const k = b.sc / ANK_MODEL * 1.25, mov = Math.min(1, b.spd / BURROW), tt = performance.now() / 1000;
          const swell = b.mode === 'burrow' && b.goal ? 1 + Math.min(1, b.t) * 0.9 : 1;   // вспухает перед рывком
          const br = 1 + Math.sin(tt * (b.mode === 'burrow' ? 11 : 4) + b.ang * 7) * (0.05 + 0.1 * mov);
          b.mound.setPosition(b.dir.clone().mulScalar(H.R + H.ground(b.dir) - 0.06));
          H.orient(b.mound, b.dir, 0, b.fwd);
          b.mound.setLocalScale(k * swell, (0.55 + 0.45 * mov) * br * k * swell, k * swell);
        }
      }
    }
    if (b.slot < 0) return;
    const sl = this.pool[b.slot]!, h = sl.holder;
    const vis = !map && (b.emerge > 0.02 || b.mode === 'dead') && d < SHOW_R && !(b.mode === 'dead' && b.t > 20);
    if (h.enabled !== vis) h.enabled = vis;
    if (!vis) return;
    const fall = b.mode === 'dead' ? Math.min(1, b.t / 0.8) : 0;
    h.setPosition(this.pos(b, -0.3 * fall));
    H.orient(h, H.tilt && b.sp !== 'morak' ? H.tilt(h, b.dir, b.fwd, 1.2 * b.sc) : b.dir, 0, b.fwd);   // MOB-TILT: звери по склону, Морак стоит прямо
    const k = b.sp === 'ank' ? b.sc / ANK_MODEL : b.sc;
    h.setLocalScale(k, k, k);
    const atkPh = b.swingT > 0 ? Math.min(1, b.swingT / (b.per || b.S.swing)) : 0;
    const run = b.mode === 'ambush' ? 0 : b.spd;
    const sniff = b.mode === 'search' ? 0.5 + 0.5 * Math.sin(performance.now() / 90) : b.pack && b.pack.mode === 'track' && b === b.pack.members[0] ? 0.4 + 0.4 * Math.sin(performance.now() / 120) : 0;
    const rear = b.mode === 'heavy' ? Math.min(1, b.t / 0.6) * (b.t < 1.0 ? 1 : Math.max(0, 1 - (b.t - 1.0) * 3)) : 0;
    if (sl.beast) sl.beast.update(dt, sl.sp === 'bear' ? run / Math.max(0.5, b.sc) : run, atkPh, b.mode === 'bolt' || b.mode === 'harry' || b.mode === 'scatter', b.pack && b.pack.mode === 'track' && b.t < 2 && b.alpha ? 1 : 0, sl.sp === 'bear' ? Math.max(rear, b.mode === 'hunt' ? atkPh : 0) : 0, Math.max(sniff, b.mode === 'pack' && b.pack?.mode === 'stalk' ? 0.35 : 0));
    if (sl.mrig) sl.mrig.update(dt, run, { atk: atkPh, crawl: b.mode === 'ambush' || b.mode === 'search', air: b.mode === 'leap', spread: b.mode === 'leap', sniff: b.mode === 'search' || b.mode === 'ambush' });
    if (sl.arig) sl.arig.update(dt, b.mode === 'hunt' || b.mode === 'back' ? b.spd : 0, { atk: atkPh, rattle: Math.min(1, b.rat), roar: b.mode === 'rise' ? 1 : 0, dead: b.mode === 'dead' });
    const e = b.emerge, lean = -45 * (1 - e) * (1 - e) - 12 * Math.min(1, b.flinch / 0.2);
    if (fall > 0) h.rotateLocal(0, 0, (b.sp === 'ank' ? 160 : 85) * fall * fall * (3 - 2 * fall));
    else if (Math.abs(lean) > 0.5) h.rotateLocal(lean, 0, 0);
    if (b.mode === 'rise') { const tt = performance.now() / 1000; h.rotateLocal(Math.sin(tt * 31) * 4, 0, Math.sin(tt * 27) * 4); }
    // ярлык — только в бою или вблизи (в тумане и в засаде — без имени: пусть будет страшно)
    if (b.mode !== 'dead' && b.mode !== 'ambush' && b.emerge > 0.7 && (this.fighting(b) && b.mode !== 'pack' ? d < 55 : d < 14)) {
      H.tag('kwm' + b.slot, this.pos(b, this.hgt(b) + 0.9),
        `<div style="font:900 13px system-ui,sans-serif;color:${b.apex ? '#ffcf8a' : '#ffb3a0'};text-align:center;text-shadow:0 1px 3px #000,0 0 8px #000">${b.apex ? '🏆 ' : ''}${mobName(this.name(b), b.lvl, b)}${b.enr ? ' 🔥' : ''}</div>`
        + (b.hp < b.max || this.fighting(b) ? H.hpBar(b.hp, b.max, b.apex ? 'linear-gradient(90deg,#4a2a06,#e08a1a)' : 'linear-gradient(90deg,#3a0f0f,#c0392b)') : ''));
    }
  }

  info(): Record<string, unknown> {
    const hd = this.h.heroDir();
    const modes: Record<string, number> = {};
    for (const b of this.near) { const k = (b.apex ? 'A:' : '') + b.sp + ':' + b.mode; modes[k] = (modes[k] || 0) + 1; }
    return { on: KWILD_ON, st: this.st, hunt: this.hs, mainland: this.mainland(hd), hidden: this.hidden(), terrs: this.actT.length, cells: this.actC.length,
      decor: this.actC.reduce((s, c) => s + c.ents.length, 0), hides: this.actC.filter((c) => c.hide).length, prints: this.prints.filter((p) => p.on).length,
      beasts: this.near.length, pool: this.pool.length, modes, packs: this.packs.map((p) => ({ mode: p.mode, n: p.members.filter((m) => m.mode !== 'dead').length, d: Math.round(this.arc(p.anchor, hd)), ti: p.ti, strikeCd: Math.round(p.strikeCd * 10) / 10 })),
      scent: this.scent.length, still: Math.round(this.stillT), weak: Math.round(this.weak() * 100) / 100,
      gates: (this.gates ?? []).map((g) => ({ id: g.id, open: g.open, n: g.ks.length, d: Math.round(this.arc(hd, g.c)), c: [g.c.x, g.c.y, g.c.z] })),
      hidesAt: this.actC.filter((c) => c.hide).sort((a, b) => this.arc(a.hide!, hd) - this.arc(b.hide!, hd)).slice(0, 3).map((c) => [c.hide!.x, c.hide!.y, c.hide!.z]),
      apexAt: this.actT.filter((tr) => tr.apex).sort((a, b) => this.arc(a.apex!.dir, hd) - this.arc(b.apex!.dir, hd)).slice(0, 4).map((tr) => ({ sp: tr.apex!.sp, lvl: tr.apex!.lvl, mode: tr.apex!.mode, hp: Math.round(tr.apex!.hp), max: tr.apex!.max, d: Math.round(this.arc(tr.apex!.dir, hd)), c: [tr.apex!.dir.x, tr.apex!.dir.y, tr.apex!.dir.z], lair: [tr.c.x, tr.c.y, tr.c.z] })) };
  }
  /** Для робота: поставить точку следа зверя ts секунд назад. */
  trackPoint(sp: string, ago: number): number[] | null {
    const tr = this.actT.find((x) => x.apex && x.apex.sp === sp); if (!tr) return null;
    const p = this.pathAt(tr.apex!, now() - ago); return [p.x, p.y, p.z];
  }
  destroy(): void {
    this.destroyed = true;
    for (const tr of this.actT) this.unloadTerr(tr);
    for (const c of this.actC) this.unloadCell(c);
    for (const s of this.pool) { try { s.holder.destroy(); } catch { /* */ } }
    for (const b of this.bits) { try { b.e.destroy(); } catch { /* */ } }
    for (const p of this.prints) { try { p.e.destroy(); } catch { /* */ } }
    for (const g of this.gates ?? []) { try { g.e?.destroy(); } catch { /* */ } }
    this.snd?.destroy(); this.snd = null;
    this.gloom?.destroy(); this.gloom = null;
    this.pool = []; this.bits = []; this.actT = []; this.actC = []; this.near = []; this.packs = []; this.prints = [];
  }
}

// ══ Мрак Кагуна: ветер, свист, далёкие крики, звуки зверей (синтез) и ползущие клочья тумана ══
type Fx = 'sniff' | 'growl' | 'rasp' | 'roar' | 'snort' | 'heart';
class KagunGloom {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private master: GainNode | null = null;
  private wind: { bp: BiquadFilterNode; g: GainNode; src: AudioBufferSourceNode } | null = null;
  private recG: GainNode | null = null;
  private rec: AudioBufferSourceNode | null = null;
  private lvl = 0;
  private gustT = 3;
  private whistleT = 8;
  private cryT = 25;
  private wisps: { e: pc.Entity; d: pc.Vec3; v: pc.Vec3; age: number; life: number; s: number }[] = [];
  private fogMat: pc.StandardMaterial | null = null;
  private wispT = 0;
  private armed = false;   // ревизия 13.11: звук Кагуна только на Кагуне (не от касания где угодно в игре)
  private unlock = (): void => { if (!this.armed) return; this.ensure(); if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => undefined); };
  private onVis = (): void => { if (!this.ctx) return; if (document.hidden) void this.ctx.suspend().catch(() => undefined); else if (this.armed) void this.ctx.resume().catch(() => undefined); };
  constructor(private h: KwildHost) {
    window.addEventListener('pointerdown', this.unlock, true);
    window.addEventListener('keydown', this.unlock, true);
    document.addEventListener('visibilitychange', this.onVis);
  }
  private vol(): number {
    try { if (localStorage.getItem('surv:sfx') === '0') return 0; const v = Number(localStorage.getItem('surv:vol')); return Number.isFinite(v) && localStorage.getItem('surv:vol') !== null ? Math.max(0, Math.min(1, v > 1 ? v / 100 : v)) : 1; } catch { return 1; }
  }
  private ensure(): void {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = this.ctx = new AC();
      const n = ctx.sampleRate * 3, buf = this.noise = ctx.createBuffer(1, n, ctx.sampleRate), ch = buf.getChannelData(0);
      let b = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; ch[i] = b * 3.5 + w * 0.08; }
      this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination);
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 0.9;
      const g = ctx.createGain(); g.gain.value = 0.5;
      src.connect(bp); bp.connect(g); g.connect(this.master); src.start();
      this.wind = { bp, g, src };
      const rg = this.recG = ctx.createGain(); rg.gain.value = 0.9; rg.connect(this.master);
      void fetch(WIND_URL).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((ab) => ctx.decodeAudioData(ab)).then((bb) => {
        if (this.ctx !== ctx) return;
        const s = ctx.createBufferSource(); s.buffer = bb; s.loop = true; s.connect(rg); s.start();
        this.rec = s; g.gain.value = 0.25;
      }).catch(() => undefined);
    } catch { this.ctx = null; }
  }
  /** Звук зверя: нюх, рык, хрип, рёв, фырк, сердце (g — громкость 0..1, r — высота). */
  fx(k: Fx, g: number, r = 1): void {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise || this.lvl < 0.05) return;
    const t0 = ctx.currentTime, out = ctx.createGain(); out.gain.value = 0; out.connect(this.master);
    const noise = (f: number, q: number, a: number, dur: number, at: number): void => {
      const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 1 + Math.random() * 0.3;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t0 + at); gg.gain.linearRampToValueAtTime(a, t0 + at + dur * 0.25); gg.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      s.connect(bp); bp.connect(gg); gg.connect(out); s.start(t0 + at); s.stop(t0 + at + dur + 0.05);
    };
    const voice = (f0: number, f1: number, a: number, dur: number, at: number, type: OscillatorType, trem: number): void => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0 * r, t0 + at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * r), t0 + at + dur);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520 * r;
      const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t0 + at); gg.gain.linearRampToValueAtTime(a, t0 + at + Math.min(0.25, dur * 0.3)); gg.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      if (trem > 0) { const l = ctx.createOscillator(); l.frequency.value = trem; const lg = ctx.createGain(); lg.gain.value = a * 0.6; l.connect(lg); lg.connect(gg.gain); l.start(t0 + at); l.stop(t0 + at + dur + 0.05); }
      o.connect(lp); lp.connect(gg); gg.connect(out); o.start(t0 + at); o.stop(t0 + at + dur + 0.05);
    };
    out.gain.setValueAtTime(Math.min(1, g) * 0.9, t0);
    if (k === 'sniff') { for (let i = 0; i < 3; i++) noise(1800 + Math.random() * 900, 3, 0.5, 0.16, i * 0.2); }
    else if (k === 'growl') voice(78, 62, 0.5, 1.4, 0, 'sawtooth', 24);
    else if (k === 'rasp') { noise(700, 1.4, 0.45, 1.1, 0); voice(95, 70, 0.25, 1.0, 0.05, 'sawtooth', 31); }
    else if (k === 'roar') { voice(120, 55, 0.7, 2.2, 0, 'sawtooth', 18); noise(450, 0.9, 0.35, 2.0, 0.05); }
    else if (k === 'snort') { noise(1100, 1.2, 0.6, 0.35, 0); noise(900, 1.2, 0.4, 0.3, 0.32); }
    else if (k === 'heart') { voice(58, 40, 0.9, 0.18, 0, 'sine', 0); voice(55, 38, 0.6, 0.16, 0.2, 'sine', 0); }
  }
  private whistle(g: number): void {
    const ctx = this.ctx; if (!ctx || !this.noise || !this.master) return;
    const t0 = ctx.currentTime, dur = 3 + Math.random() * 3;
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 28;
    const f0 = 700 + Math.random() * 600;
    bp.frequency.setValueAtTime(f0, t0); bp.frequency.linearRampToValueAtTime(f0 * (1.3 + Math.random() * 0.5), t0 + dur * 0.5); bp.frequency.linearRampToValueAtTime(f0 * 0.8, t0 + dur);
    const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t0); gg.gain.linearRampToValueAtTime(g * 1.6, t0 + dur * 0.4); gg.gain.linearRampToValueAtTime(0, t0 + dur);
    s.connect(bp); bp.connect(gg); gg.connect(this.master); s.start(t0); s.stop(t0 + dur + 0.1);
  }
  private cry(g: number): void {
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const t0 = ctx.currentTime, dur = 1.6 + Math.random() * 1.8, f = 160 + Math.random() * 260;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(f * (Math.random() < 0.5 ? 1.7 : 0.55), t0 + dur);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5 + Math.random() * 3; const lg = ctx.createGain(); lg.gain.value = f * 0.04; lfo.connect(lg); lg.connect(o.frequency);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t0); gg.gain.linearRampToValueAtTime(g * 0.12, t0 + 0.3); gg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const dl = ctx.createDelay(1); dl.delayTime.value = 0.33; const fb = ctx.createGain(); fb.gain.value = 0.35;
    o.connect(lp); lp.connect(gg); gg.connect(this.master); gg.connect(dl); dl.connect(fb); fb.connect(dl); fb.connect(this.master);
    o.start(t0); lfo.start(t0); o.stop(t0 + dur + 0.1); lfo.stop(t0 + dur + 0.1);
    setTimeout(() => { try { dl.disconnect(); fb.disconnect(); } catch { /* */ } }, (dur + 3) * 1000);   // петля эха — отцепить
  }
  update(dt: number, onK: boolean, main: boolean): void {
    const want = onK ? (main ? 1 : 0.55) * this.vol() : 0;
    this.lvl += (want - this.lvl) * Math.min(1, dt * 0.6);
    this.armed = onK;
    if (onK && !this.ctx && (navigator as unknown as { userActivation?: { hasBeenActive?: boolean } }).userActivation?.hasBeenActive) this.ensure();   // касание было раньше, вне Кагуна — звук можно включить сразу
    const ctx = this.ctx;
    if (ctx) { if (!onK && this.lvl < 0.01 && ctx.state === 'running') void ctx.suspend().catch(() => undefined); else if (onK && ctx.state === 'suspended' && !document.hidden) void ctx.resume().catch(() => undefined); }
    if (ctx && this.master && this.wind) {
      const tt = ctx.currentTime;
      this.master.gain.setTargetAtTime(this.lvl * 0.55, tt, 0.4);
      if (this.lvl > 0.02) {
        this.gustT -= dt;
        if (this.gustT <= 0) {
          this.gustT = 4 + Math.random() * 7;
          const up = 1.4 + Math.random() * 1.6, dur = 1.5 + Math.random() * 2.5;
          this.wind.bp.frequency.setTargetAtTime(380 * up, tt, dur * 0.3); this.wind.bp.frequency.setTargetAtTime(300 + Math.random() * 150, tt + dur, dur * 0.5);
          const k = this.rec ? 0.4 : 1;
          this.wind.g.gain.setTargetAtTime((0.9 + Math.random() * 0.6) * k, tt, dur * 0.3); this.wind.g.gain.setTargetAtTime((0.35 + Math.random() * 0.2) * k, tt + dur, dur * 0.6);
          if (this.recG) { this.recG.gain.setTargetAtTime(1.3 + Math.random() * 0.5, tt, dur * 0.3); this.recG.gain.setTargetAtTime(0.7 + Math.random() * 0.2, tt + dur, dur * 0.6); }
        }
        this.whistleT -= dt; if (this.whistleT <= 0) { this.whistleT = 9 + Math.random() * 14; this.whistle(this.lvl); }
        if (main) { this.cryT -= dt; if (this.cryT <= 0) { this.cryT = 22 + Math.random() * 40; this.cry(this.lvl); } }
      }
    }
    this.fog(dt, onK);
  }
  private fog(dt: number, on: boolean): void {
    const H = this.h;
    if (!on || H.mapMode()) { for (const w of this.wisps) w.e.enabled = false; return; }
    if (!this.fogMat) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d')!; const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      const tx = new pc.Texture(H.app.graphicsDevice, { width: 64, height: 64, mipmaps: true }); tx.setSource(c);
      const m = this.fogMat = new pc.StandardMaterial();
      m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(0.62, 0.64, 0.68); m.emissiveMap = tx; m.opacityMap = tx; m.opacityMapChannel = 'a';
      m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.cull = pc.CULLFACE_NONE; m.useLighting = false; m.opacity = 0.32; m.update();
    }
    const hd = H.heroDir(), max = [4, 6, 8, 10][Q_LEVEL] ?? 6;
    this.wispT -= dt;
    if (this.wispT <= 0 && this.wisps.filter((w) => w.e.enabled).length < max) {
      this.wispT = 1.2 + Math.random() * 2;
      let w = this.wisps.find((x) => !x.e.enabled);
      if (!w) {
        const e = new pc.Entity('kw-fog', H.app);
        e.addComponent('render', { type: 'plane', material: this.fogMat, castShadows: false, receiveShadows: false });
        H.app.root.addChild(e);
        w = { e, d: new pc.Vec3(), v: new pc.Vec3(), age: 0, life: 1, s: 1 };
        this.wisps.push(w);
      }
      const a = Math.random() * Math.PI * 2, r = 25 + Math.random() * 45, x = Math.cos(a) * r, y = Math.sin(a) * r;
      const t1 = new pc.Vec3().cross(hd, Math.abs(hd.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(), t2 = new pc.Vec3().cross(hd, t1).normalize();
      w.d.copy(hd).add(t1.clone().mulScalar(x / H.R)).add(t2.clone().mulScalar(y / H.R)).normalize();
      const wa = Math.random() * Math.PI * 2; w.v.copy(t1.mulScalar(Math.cos(wa))).add(t2.mulScalar(Math.sin(wa))).mulScalar(2 + Math.random() * 3);
      w.age = 0; w.life = 9 + Math.random() * 8; w.s = 14 + Math.random() * 16; w.e.enabled = true;
    }
    for (const w of this.wisps) {
      if (!w.e.enabled) continue;
      w.age += dt;
      if (w.age > w.life) { w.e.enabled = false; continue; }
      w.d.add(w.v.clone().mulScalar(dt / H.R)).normalize();
      const k = Math.sin(Math.PI * w.age / w.life);
      w.e.setPosition(w.d.clone().mulScalar(H.R + H.ground(w.d) + 1.2 + k * 0.8));
      H.orient(w.e, w.d, w.age * 6);
      const s = w.s * (0.7 + 0.3 * k);
      w.e.setLocalScale(s, 1, s * 0.7);
    }
  }
  destroy(): void {
    window.removeEventListener('pointerdown', this.unlock, true);
    window.removeEventListener('keydown', this.unlock, true);
    document.removeEventListener('visibilitychange', this.onVis);
    try { this.wind?.src.stop(); this.rec?.stop(); void this.ctx?.close(); } catch { /* */ }
    for (const w of this.wisps) { try { w.e.destroy(); } catch { /* */ } }
    this.ctx = null; this.wisps = [];
  }
}

// Ингрид (Олег 14.10): спутница лорда-мужчины. Появляется на его земле (поместье, на острове — у квадрата),
// ходит неспешно, покачивая бёдрами; волосы и юбка живут (пружинные цепочки костей). Кокетничает пузырями и в чате
// (girl-talk.ts — офлайн, 12 языков, без откровенностей). Дом 3-го уровня — переезжает к лорду и спит с ним в кровати.
// Модель Meshy (женщина-варвар, скелет ~80 костей; имена костей приведены к Hips/Spine…/Hair_*/Skirt_* — bonemap на 89).
// Ходьба процедурная: в модели нет клипов. Повороты костей — относительно A-позы в осях модели (X — вбок, Y — вверх, Z — вперёд).
import * as pc from 'playcanvas';
import { t } from '../i18n';   // RUMOR 15.11
import type { GLang, GirlCtx, GirlKind } from './girl-talk';
import { bedSpot, lieOnSide } from './bed-sleep';
import { newLearn, setLearn, learnRig, learnPose, type LearnState, type Chan, type MoveIn } from './host-learn';   // УЧЁБА 23.12
import { newAct, setAct, actPose, holdWeapon, type Held } from './host-acts';   // КОМАНДЫ 15.12

// 14.10: диалоги Ингрид (girl-talk.ts, 12 языков, ~134 КБ) — отдельный чанк: грузится вместе с её моделью,
// а не в main при старте. Логика и тексты girl-talk не менялись. Пока не загрузился — Ингрид ещё не показана.
type Talk = typeof import('./girl-talk');
let TALK: Talk | null = null;
let talkP: Promise<Talk | null> | null = null;
function loadTalk(): Promise<Talk | null> {
  if (!talkP) talkP = import('./girl-talk').then((m) => (TALK = m), (e) => { console.warn('[girl] girl-talk не загрузился', e); talkP = null; return null; });
  return talkP;
}

export const GIRL_URL = 'assets/models/girl_ingrid.glb';
export const GIRL_ID = 'girl';
const GIRL_KEY = 'surv:kw-girl-v1';
const WALK = 1.35;              // м/с — неспешно, «от бедра»
const NEAR = 2.6;               // так близко подходит к лорду
const ROAM_R = 55;              // дальше от центра своей земли не уходит
const SEE_R = 45;               // лорд ближе — идёт к нему
const TALK_R = 6;               // можно заговорить (кнопка чата)
const BUBBLE_MS = 5200;

// Олег 20.10: с Домом 3 уровня спутника можно переименовать (окно «Люди», slave-market.ts): g — Ингрид, e — Эрик.
export const CNAME_KEY = 'surv:kw-cname-v1';
export function compName(k: 'g' | 'e'): string { try { const o = JSON.parse(localStorage.getItem(CNAME_KEY) || '{}') as Record<string, unknown>; return typeof o[k] === 'string' ? String(o[k]) : ''; } catch { return ''; } }
export interface GirlHost {
  app: pc.AppBase; R: number;
  heroDir(): pc.Vec3; heroPos(): pc.Vec3; heroMoving(): boolean;
  heroSleeping(): boolean; hidden(): boolean;
  /** Олег 17.10: ночь над точкой d (по тем же суткам, что у работников). */
  nightAt(d: pc.Vec3): boolean;
  /** Олег 17.10: кровать в доме поместья лорда (точка, вверх, к ногам, вбок); null — интерьер ещё не строился. */
  houseBed(): { pos: pc.Vec3; up: pc.Vec3; foot: pc.Vec3; right: pc.Vec3 } | null;
  isMale(): boolean; isNight(): boolean; lang(): GLang; lordName(): string;
  /** Центр земли лорда (поместье или квадрат на острове) и уровень дома; null — земли нет. */
  land(): { centre: pc.Vec3; houseLvl: number; houseDir: pc.Vec3 | null } | null;
  /** Кровать, где спит лорд: точка, вверх, к ногам, вбок. */
  bedPose(): { pos: pc.Vec3; up: pc.Vec3; foot: pc.Vec3; right: pc.Vec3 } | null;
  /** Дрон 27.10: покои Короля — кровать на 3 этаже донжона своего замка Короля (точная точка, где лежит); null — замка нет. */
  kingBed?(): { pos: pc.Vec3; up: pc.Vec3; foot: pc.Vec3; right: pc.Vec3 } | null;
  /** Другой лорд рядом (ревность). */
  otherLordNear(r: number): boolean;
  ground(d: pc.Vec3): number;
  blocked(d: pc.Vec3): boolean;
  pushOut(d: pc.Vec3): void;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  tag(key: string, p: pc.Vec3, html: string): void;
  sayHtml(t: string): string;
}

interface Bone { e: pc.Entity; bind: pc.Quat; p: pc.Quat; pi: pc.Quat; x: number; y: number; z: number; q?: pc.Quat | null }
interface Chain { bones: pc.Entity[]; pts: pc.Vec3[]; prev: pc.Vec3[]; len: number[]; rest: pc.Vec3[]; stiff: number; kind: 'hair' | 'skirt' }

const _q = new pc.Quat(), _qx = new pc.Quat(), _qy = new pc.Quat(), _qz = new pc.Quat();
const V = (): pc.Vec3 => new pc.Vec3();

/** Повернуть кость a → b (кратчайший поворот). */
function fromTo(a: pc.Vec3, b: pc.Vec3, out: pc.Quat): pc.Quat {
  const an = a.clone().normalize(), bn = b.clone().normalize();
  const d = Math.max(-1, Math.min(1, an.dot(bn)));
  if (d > 0.99999) return out.set(0, 0, 0, 1);
  let ax = V().cross(an, bn);
  if (ax.lengthSq() < 1e-10) ax = Math.abs(an.x) < 0.9 ? V().cross(an, pc.Vec3.RIGHT) : V().cross(an, pc.Vec3.UP);
  return out.setFromAxisAngle(ax.normalize(), Math.acos(d) * pc.math.RAD_TO_DEG);
}

export class Companion {
  private root: pc.Entity | null = null;
  private model: pc.Entity | null = null;
  private loading = false;
  private bones = new Map<string, Bone>();
  private chains: Chain[] = [];
  private armDown = { l: 0, r: 0 };      // на сколько опустить руки из позы модели (град вокруг Z)
  private legIn = { l: 0, r: 0 };        // на сколько свести ноги (град вокруг Z)
  private dir: pc.Vec3 | null = null;     // где стоит (единичный вектор)
  private fwd = new pc.Vec3(0, 0, 1);
  private speed = 0;
  private ph = 0;                          // фаза шага
  private t = 0;
  private goal: pc.Vec3 | null = null;
  private waitT = 0;
  private say = ''; private sayUntil = 0;
  private lineCd = 0; private greetAt = 0; private jealousAt = 0;
  private lordNear = false; private wasSleep = false;
  private st: { moved: boolean; hl: number } = { moved: false, hl: 0 };
  private lying = false;
  private nightT = 0;   // Олег 17.10: сколько идёт к дому спать
  private destroyed = false;
  private pre: LearnState | null = null;   // УЧЁБА: оси рук, снятые с позы модели
  private lrn: LearnState | null = null;   // УЧЁБА 23.12 (только ведущие эфира)
  private act = newAct(); private held: Held = { e: null, loading: false }; private hipH = 0.95;   // КОМАНДЫ 15.12 (только ведущая эфира)

  constructor(private host: GirlHost) {
    void loadTalk();   // объект создаётся уже в мире (после первого кадра) — диалоги догружаются фоном
    try { const o = JSON.parse(localStorage.getItem(GIRL_KEY) || '{}') as { moved?: boolean; hl?: number }; this.st = { moved: !!o.moved, hl: Number(o.hl) || 0 }; } catch { /* */ }
  }
  private save(): void { try { localStorage.setItem(GIRL_KEY, JSON.stringify(this.st)); } catch { /* */ } }

  /** Имя для чата и над головой. */
  name(): string { return compName('g') || (this.host.lang() === 'ru' ? 'Ингрид' : 'Ingrid'); }
  livesWith(): boolean { return this.st.moved; }
  /** Лорд рядом с ней — можно открыть чат. */
  near(): boolean { return !!this.root && this.root.enabled && !!this.dir && this.arc(this.dir, this.host.heroDir()) < TALK_R; }
  /** Сколько метров до лорда (для выбора собеседника). */
  dist(): number { return this.dir && this.root?.enabled ? this.arc(this.dir, this.host.heroDir()) : 1e9; }

  private ctx(): GirlCtx {
    const L = this.host.land();
    return { lang: this.host.lang(), houseLvl: L?.houseLvl ?? 0, livesWith: this.st.moved, lordName: this.host.lordName(), night: this.host.isNight(), seed: Math.floor(Math.random() * 1e9) };
  }
  /** Ответ в чате (офлайн). */
  reply(text: string): string {
    if (this.lying) return this.host.lang() === 'ru' ? '💤 Хр-р… (спит)' : '💤 Zzz… (asleep)';   // Олег 20.10: во сне не говорит
    const c = this.ctx();
    const T = TALK;
    if (!T) { void loadTalk(); this.bubble('…'); return '…'; }   // диалоги ещё грузятся (на деле — не бывает: Ингрид видна после них)
    c.lang = T.girlLang(text, c.lang);
    this.face(this.host.heroDir());
    const r = T.girlReply(text, c);
    this.bubble(r);
    return r;
  }
  private bubble(s: string): void { if (this.lying) return; this.say = s; this.sayUntil = performance.now() + BUBBLE_MS; }
  /** Джарвис 17.10 (квесты): реплика к заданию дуги (просьба или ответ), если спутник на виду. */
  ask(s: string): boolean { if (!this.root?.enabled || !this.dir || !s || this.lying) return false; this.bubble(s); return true; }
  private line(kind: GirlKind): void { if (TALK) this.bubble(TALK.girlLine(kind, this.ctx())); else void loadTalk(); }

  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.host.R; }
  private face(to: pc.Vec3): void {
    if (!this.dir) return;
    const f = to.clone().sub(this.dir); f.sub(this.dir.clone().mulScalar(f.dot(this.dir)));
    if (f.lengthSq() > 1e-12) this.fwd.copy(f.normalize());
  }

  private load(): void {
    if (this.loading) return;
    this.loading = true;
    void Promise.all([this.host.loadGlb(GIRL_URL), loadTalk()]).then(([res]) => {
      if (!res || this.destroyed) return;
      const m = res.instantiateRenderEntity({ castShadows: true, receiveShadows: false });
      const root = new pc.Entity('kw-girl', this.host.app);
      root.addChild(m);
      this.host.app.root.addChild(root);
      root.enabled = false;
      this.root = root; this.model = m;
      this.rig(m); this.pre = newLearn(); learnRig(this.pre, m, this.armDown);
    });
  }

  /** Кости тела (относительно A-позы) и цепочки волос/юбки. */
  private rig(m: pc.Entity): void {
    const inv = m.getRotation().clone().invert();
    const find = (n: string): pc.Entity | null => m.findByName(n) as pc.Entity | null;
    for (const n of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand',
      'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase']) {
      const e = find(n);
      if (!e || !e.parent) continue;
      const p = new pc.Quat().mul2(inv, (e.parent as pc.Entity).getRotation());
      this.bones.set(n, { e, bind: e.getLocalRotation().clone(), p, pi: p.clone().invert(), x: 0, y: 0, z: 0 });
    }
    { const hp = find('Hips'); if (hp) this.hipH = Math.max(0.5, Math.min(1.4, hp.getPosition().y - m.getPosition().y)); }   // КОМАНДЫ 15.12: высота таза — для посадки в седло
    // Поза модели — не A, а свободная стойка: ноги широко, руки низко. Поворот вокруг Z (вперёд) на θ меняет угол
    // отрезка от вертикали φ = atan2(x, −y) ровно на θ — значит θ = нужный угол − текущий.
    const mi = m.getWorldTransform().clone().invert();
    const loc = (e: pc.Entity): pc.Vec3 => mi.transformPoint(e.getPosition(), V());
    const phi = (a: pc.Entity, b: pc.Entity): number => { const v = loc(b).sub(loc(a)); return Math.atan2(v.x, -v.y) * pc.math.RAD_TO_DEG; };
    for (const s of ['l', 'r'] as const) {
      const sg = s === 'l' ? 1 : -1, L = s === 'l' ? 'Left' : 'Right';
      const a = find(L + 'Arm'), f = find(L + 'ForeArm');
      if (a && f) this.armDown[s] = sg * 9 - phi(a, f);                         // руки вдоль тела, чуть в стороны
      const u = find(L + 'UpLeg'), ft = find(L + 'Foot');
      if (u && ft) {                                                             // ступни — почти в одну линию (походка «от бедра»)
        const hx = loc(u).x, len = Math.max(0.3, loc(u).distance(loc(ft)));
        this.legIn[s] = Math.atan2(sg * 0.035 - hx, len) * pc.math.RAD_TO_DEG - phi(u, ft);
      }
    }
    // цепочки: Hair_<цепочка>_<i>, Skirt_<цепочка>_<i>
    const groups = new Map<string, { kind: 'hair' | 'skirt'; list: [number, pc.Entity][] }>();
    const walk = (e: pc.GraphNode): void => {
      const mm = /^(Hair|Skirt)_(.+)_(\d+)$/.exec(e.name);
      if (mm && mm[1] !== 'Hair' && e instanceof pc.Entity) {   // волосы не качаем: тянули кожу лица (просьба Олега 14.10)
        const key = mm[1]! + ':' + mm[2]!;
        const g = groups.get(key) ?? { kind: mm[1] === 'Hair' ? 'hair' as const : 'skirt' as const, list: [] };
        g.list.push([Number(mm[3]), e]); groups.set(key, g);
      }
      for (const c of e.children) walk(c);
    };
    walk(m);
    for (const g of groups.values()) {
      const bones = g.list.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      if (!bones.length) continue;
      // точки: начало каждой кости + конец последней (продлеваем последний отрезок)
      const pts = bones.map((b) => b.getPosition().clone());
      const last = bones[bones.length - 1]!, lc = last.children.find((c) => c instanceof pc.Entity) as pc.Entity | undefined;
      const tail = lc ? lc.getPosition().clone() : pts.length > 1 ? pts[pts.length - 1]!.clone().add(pts[pts.length - 1]!.clone().sub(pts[pts.length - 2]!)) : pts[0]!.clone().add(new pc.Vec3(0, -0.12, 0));
      pts.push(tail);
      const len = pts.slice(1).map((p, i) => Math.max(0.01, p.distance(pts[i]!)));
      const rest = pts.map((p) => mi.transformPoint(p, V()));   // покой в осях модели
      this.chains.push({ bones, pts, prev: pts.map((p) => p.clone()), len, rest, stiff: g.kind === 'hair' ? 0.06 : 0.12, kind: g.kind });
    }
  }

  private rot(n: string, x: number, y = 0, z = 0): void { const b = this.bones.get(n); if (b) { b.x += x; b.y += y; b.z += z; } }
  private applyBones(): void {
    for (const b of this.bones.values()) {
      _qx.setFromAxisAngle(pc.Vec3.RIGHT, b.x);
      if (b.z) { _qz.setFromAxisAngle(pc.Vec3.BACK, b.z); _qx.mul2(_qx, _qz); }
      if (b.y) { _qy.setFromAxisAngle(pc.Vec3.UP, b.y); _qx.mul2(_qy, _qx); }
      if (b.q) _qx.mul(b.q);   // УЧЁБА: разворот вдоль руки, сгиб локтя
      _q.mul2(b.pi, _qx).mul(b.p).mul(b.bind);
      b.e.setLocalRotation(_q);
      b.x = 0; b.y = 0; b.z = 0;
    }
  }

  /** Походка «от бедра»: шаг накрест, бёдра качаются и поворачиваются, плечи — навстречу, руки свободно. */
  private pose(dt: number): void {
    const s = Math.min(1, this.speed / WALK);
    this.ph += dt * (0.4 + this.speed * 2.1);
    const p = this.ph, sn = Math.sin(p), cs = Math.cos(p);
    const tt = this.t;
    if (this.lying) {   // Олег 02.11: на боку — колени чуть согнуты, руки перед собой
      this.rot('Head', 8, 0, 0);
      this.rot('LeftArm', -15, 0, this.armDown.l - 10); this.rot('RightArm', -30, 0, this.armDown.r);   // верхняя рука прижата к боку
      this.rot('LeftForeArm', -20); this.rot('RightForeArm', -50);
      this.rot('LeftUpLeg', -30, 0, this.legIn.l); this.rot('RightUpLeg', -22, 0, this.legIn.r); this.rot('LeftLeg', 45); this.rot('RightLeg', 35);
      return;
    }
    // ноги
    const A = 26 * s;
    for (const [side, ph] of [['Left', 0], ['Right', Math.PI]] as const) {
      const ss = Math.sin(p + ph);
      const thigh = -A * ss;                                   // минус — вперёд
      // Олег 14.10: колени гнутся заметно — пик ~60° в переносе ноги (бедро ещё сзади), ~15° при опоре
      const knee = 6 + s * (6 + 54 * Math.pow(Math.max(0, Math.cos(p + ph + 0.4)), 1.5) + 12 * Math.pow(Math.max(0, Math.cos(p + ph - 2.1)), 2));
      // ступни в линию; стоя — ноги чуть шире, на ходу — накрест
      const inK = 0.75 + 0.25 * s;
      this.rot(side + 'UpLeg', thigh - 4 * s, 0, (side === 'Left' ? this.legIn.l : this.legIn.r) * inK);
      this.rot(side + 'Leg', knee);
      this.rot(side + 'Foot', -(thigh + knee) * 0.55 + 6 * s * Math.max(0, ss));
    }
    // таз: качается и поворачивается в такт; стоя — переносит вес на одну ногу
    const idle = 1 - s, sway = Math.sin(tt * 0.45);
    this.rot('Hips', 2 * s, 9 * s * sn, 8 * s * sn + idle * 6 * sway);
    this.rot('Spine', -1, -5 * s * sn, -5 * s * sn - idle * 3 * sway);
    this.rot('Spine1', -1 - 0.8 * Math.sin(tt * 1.6), -3 * s * sn, -3 * s * sn - idle * 2 * sway);   // дыхание
    this.rot('Spine2', 0, -2 * s * sn, -1.5 * s * sn);
    this.rot('Neck', 0, 3 * s * sn, 2 * s * sn + idle * 2 * sway);
    this.rot('Head', 4 * idle * Math.sin(tt * 0.3) - 2, 3 * s * sn + 8 * idle * Math.sin(tt * 0.21), idle * 5 * sway);   // поглядывает, наклоняет голову
    // стоя: одна нога чуть согнута — поза «бедро вбок»
    if (idle > 0) { const k = sway > 0 ? 'Right' : 'Left'; this.rot(k + 'Leg', 14 * idle * Math.abs(sway)); this.rot(k + 'UpLeg', -6 * idle * Math.abs(sway)); }
    // руки: из A-позы вниз, качаются навстречу ногам, локти мягкие
    this.rot('LeftArm', 6 * s * sn, 0, this.armDown.l);   // левой держит меч у бедра — машет меньше
    this.rot('RightArm', -14 * s * sn, 0, this.armDown.r);
    this.rot('LeftForeArm', -(10 + 8 * s * Math.max(0, -sn)));
    this.rot('RightForeArm', -(10 + 8 * s * Math.max(0, sn)));
    this.rot('LeftShoulder', 0, 0, -2 * s * cs); this.rot('RightShoulder', 0, 0, 2 * s * cs);
    void cs;
    if (this.act.seat || this.act.a || this.act.wpn) actPose(this.act, (n, x, y, z) => this.rot(n, x, y, z), this.armDown, 'bow');   // КОМАНДЫ 15.12
    if (this.lrn && this.model) { if (!this.lrn.axis && this.pre) { this.lrn.axis = this.pre.axis; this.lrn.bend = this.pre.bend; } learnPose(this.lrn, this.bones, dt, s, this.act.seat || !!this.act.a || this.act.wpn); }
  }

  /** Волосы и юбка: пружинные цепочки (Верле): тянутся к своему положению в позе, качаются от шага, не проходят сквозь тело. */
  private cloth(dt: number): void {
    if (!this.model || !this.chains.length) return;
    const wt = this.model.getWorldTransform();
    const up = this.dir ?? pc.Vec3.UP;
    const h = Math.min(dt, 1 / 30), damp = 0.9, grav = up.clone().mulScalar(-9.8 * h * h);
    const hips = this.bones.get('Hips')?.e.getPosition(), head = this.bones.get('Head')?.e.getPosition();
    for (const c of this.chains) {
      // корень цепочки — за костью (её родитель уже повернулся в этом кадре)
      c.pts[0]!.copy(c.bones[0]!.getPosition());
      for (let i = 1; i < c.pts.length; i++) {
        const p = c.pts[i]!, pr = c.prev[i]!;
        const v = p.clone().sub(pr).mulScalar(damp);
        pr.copy(p);
        const want = wt.transformPoint(c.rest[i]!, V());       // где была бы точка «в покое» с текущей позой тела
        p.add(v).add(grav).add(want.sub(p).mulScalar(c.stiff * (1 - i / (c.pts.length + 2))));
      }
      for (let it = 0; it < 2; it++) for (let i = 1; i < c.pts.length; i++) {
        const a = c.pts[i - 1]!, b = c.pts[i]!, d = b.clone().sub(a), l = d.length() || 1e-6;
        b.copy(a).add(d.mulScalar(c.len[i - 1]! / l));
        // не сквозь тело: юбка — от бёдер, волосы — от головы
        const cen = c.kind === 'skirt' ? hips : head, r = c.kind === 'skirt' ? 0.17 : 0.11;
        if (cen) { const q = b.clone().sub(cen), ql = q.length(); if (ql < r && ql > 1e-6) b.copy(cen).add(q.mulScalar(r / ql)); }
      }
      // повернуть кости вдоль точек
      for (let i = 0; i < c.bones.length; i++) {
        const bn = c.bones[i]!, a = bn.getPosition(), nb = i + 1 < c.bones.length ? c.bones[i + 1]!.getPosition() : null;
        const cur = (nb ?? a.clone().add(c.pts[i + 1]!.clone().sub(c.pts[i]!))).clone().sub(a);
        const want = c.pts[i + 1]!.clone().sub(c.pts[i]!);
        if (cur.lengthSq() < 1e-10 || want.lengthSq() < 1e-10) continue;
        fromTo(cur, want, _q);
        bn.setRotation(_q.mul(bn.getRotation()));
      }
    }
  }

  private resetCloth(): void {
    if (!this.model) return;
    const wt = this.model.getWorldTransform();
    for (const c of this.chains) for (let i = 0; i < c.pts.length; i++) { const w = wt.transformPoint(c.rest[i]!, V()); c.pts[i]!.copy(w); c.prev[i]!.copy(w); }
  }

  update(dt: number): void {
    if (this.destroyed) return;
    const H = this.host;
    const L = H.isMale() ? H.land() : null;
    if (!L) { if (this.root) this.root.enabled = false; this.dir = null; return; }
    if (!this.root) { this.load(); return; }
    this.t += dt;
    const hd = H.heroDir();
    const onLand = this.arc(hd, L.centre) < ROAM_R + 40;
    // дом 3-го уровня — переезжает; новые этажи дома — радуется
    if (L.houseLvl !== this.st.hl) {
      const was = this.st.hl; this.st.hl = L.houseLvl;
      if (L.houseLvl > was && was >= 0 && this.dir) {
        if (L.houseLvl >= 3 && !this.st.moved) { this.st.moved = true; this.line('movein'); }
        else if (L.houseLvl === 1) this.line('house1'); else if (L.houseLvl === 2) this.line('house2'); else this.line('house3');
      }
      this.save();
    }
    // Олег 02.11: дом 3 / замок короля уже есть, а переезд не засчитан (уровень сменился до её появления) — всё равно живёт с лордом и спит в его кровати
    if (L.houseLvl >= 3 && !this.st.moved) { this.st.moved = true; this.save(); }
    if (!this.dir) {   // появилась на земле лорда
      const t1 = new pc.Vec3().cross(L.centre, pc.Vec3.UP); if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0);
      this.dir = L.centre.clone().add(t1.normalize().mulScalar(6 / H.R)).normalize();
      this.resetCloth();
    }
    // спит с лордом: лорд лёг в кровать, а она живёт с ним
    const sleep = H.heroSleeping();
    const bed = sleep && this.st.moved ? H.bedPose() : null;
    if (bed) {
      if (!this.wasSleep) this.line('goodnight');
      this.lying = true;
      this.root.enabled = !H.hidden();
      this.root.setPosition(bedSpot(bed, 1));   // Олег 02.11: на боку лицом к лорду, под одеялом
      H.orient(this.root, bed.up, 0, bed.foot);
      lieOnSide(H.app, this.root, this.model!, 1, true);
      this.dir = bed.pos.clone().normalize();
      this.wasSleep = true;
      this.pose(dt); this.applyBones();
      this.bubbleTag();
      return;
    }
    // Олег 17.10: ночью над своей землёй ложится спать сама: живёт с лордом — идёт в дом и ложится в кровать, иначе — на своей земле
    const nightNow = H.nightAt(L.centre);
    const kb = nightNow ? H.kingBed?.() ?? null : null;   // Дрон 27.10: есть покои Короля — спит там, на 3 этаже
    const nightSpot = kb ? kb.pos.clone().normalize() : nightNow && this.st.moved && L.houseDir ? L.houseDir : null;
    if (!nightNow) this.nightT = 0;
    else {
      this.nightT += dt;
      if (!nightSpot || this.arc(this.dir, nightSpot) < 2.5 || this.nightT > 30) {
        if (!this.lying) { if (this.lordNear) this.line('goodnight'); this.lying = true; }
        const hb = nightSpot && !kb ? H.houseBed() : null;
        if (kb) {
          this.root.setPosition(kb.pos.clone().add(kb.up.clone().mulScalar(0.04)));
          H.orient(this.root, kb.up, 0, kb.foot);
          this.dir = kb.pos.clone().normalize();
        } else if (hb) {
          this.root.setPosition(bedSpot(hb, 1));
          H.orient(this.root, hb.up, 0, hb.foot);
          this.dir = hb.pos.clone().normalize();
        } else {
          if (nightSpot) this.dir = nightSpot.clone();
          this.root.setPosition(this.dir.clone().mulScalar(H.R + H.ground(this.dir) + 0.25));
          H.orient(this.root, this.dir, 0, this.fwd);
        }
        if (kb || hb) lieOnSide(H.app, this.root, this.model!, 1, true);   // Олег 02.11: в кровати — на боку под одеялом
        else { lieOnSide(H.app, this.root, this.model!, 1, false); this.model!.setLocalEulerAngles(-90, 0, 0); }
        this.root.enabled = !H.hidden() && this.arc(this.dir, hd) < 160;
        this.wasSleep = true; this.speed = 0;
        this.pose(dt); this.applyBones();
        this.bubbleTag();
        return;
      }
    }
    if (this.lying) { this.lying = false; lieOnSide(H.app, this.root, this.model!, 1, false); this.resetCloth(); }
    if (this.wasSleep && !sleep) { this.wasSleep = false; if (this.st.moved) this.line('morning'); }
    // куда идти: лорд на своей земле и близко — к нему; иначе — бродит по земле
    const dHero = this.arc(this.dir, hd);
    const heroHome = onLand && dHero < SEE_R;
    let target: pc.Vec3 | null = null;
    if (nightSpot) target = nightSpot;   // Олег 17.10: ночь — идёт в дом спать
    else if (heroHome && dHero > NEAR) target = hd;
    else if (!heroHome) {
      this.waitT -= dt;
      if (!this.goal || this.arc(this.dir, this.goal) < 1 || this.waitT < -14) {
        if (this.waitT > 0) target = null;
        else {
          const a = Math.random() * Math.PI * 2, r = (6 + Math.random() * (ROAM_R * 0.5)) / H.R;
          const t1 = new pc.Vec3().cross(L.centre, pc.Vec3.UP); if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0); t1.normalize();
          const t2 = new pc.Vec3().cross(L.centre, t1);
          this.goal = L.centre.clone().add(t1.mulScalar(Math.cos(a) * r)).add(t2.mulScalar(Math.sin(a) * r)).normalize();
          this.waitT = 3 + Math.random() * 7;
        }
      }
      if (this.waitT <= 0) target = this.goal;
    }
    // шаг по шару
    let moving = false;
    if (target && !H.hidden()) {
      const want = target.clone().sub(this.dir); want.sub(this.dir.clone().mulScalar(want.dot(this.dir)));
      if (want.lengthSq() > 1e-14) {
        want.normalize();
        this.fwd.lerp(this.fwd, want, Math.min(1, dt * 4)).normalize();
        const nd = this.dir.clone().add(this.fwd.clone().mulScalar(WALK * dt / H.R)).normalize();
        if (!H.blocked(nd)) { this.dir = nd; moving = true; }
        else { this.goal = null; this.waitT = 1; }
      }
    } else if (heroHome) this.face(hd);
    H.pushOut(this.dir);
    this.speed += ((moving ? WALK : 0) - this.speed) * Math.min(1, dt * 5);
    // реплики сами
    const now = performance.now();
    const near = heroHome && dHero < 9;
    if (near && !this.lordNear && now > this.greetAt) { this.greetAt = now + 90_000; this.line('greet'); this.lineCd = 25; }
    if (!near && this.lordNear && dHero > 20) this.line('bye');
    this.lordNear = near;
    this.lineCd -= dt;
    // Олег 14.10: пока дом не готов — говорит чаще и чаще всего спрашивает, скоро ли дом
    const waitHouse = !this.st.moved && L.houseLvl < 3;
    if (heroHome && this.lineCd <= 0) {
      this.lineCd = waitHouse ? 20 + Math.random() * 15 : 35 + Math.random() * 40;
      const r = Math.random();
      if (waitHouse && r < 0.6) { if (TALK) this.bubble(TALK.girlAskHouse(this.ctx())); }
      else if (Math.random() < 0.2) this.bubble(t(['k.rumor_i', 'k.rumor_i2', 'k.rumor_i3'][Math.floor(Math.random() * 3)]!));   // Олег 17.11: + намёки (купол, Пронзатель)   // Олег 15.11: слух с рынка — Король Могильника, Царица мокриц, трудный квест Кагуна
      else this.line(r < 0.8 ? 'tease' : 'idle');
    }
    if (near && H.otherLordNear(14) && now > this.jealousAt) { this.jealousAt = now + 120_000; this.line('jealous'); }
    // поставить
    const vis = !H.hidden() && this.arc(this.dir, hd) < 160;
    if (this.root.enabled !== vis) { this.root.enabled = vis; if (vis) this.resetCloth(); }
    if (!vis) return;
    this.root.setPosition(this.dir.clone().mulScalar(H.R + H.ground(this.dir)));
    H.orient(this.root, this.dir, 0, this.fwd);
    this.pose(dt); this.applyBones();
    this.cloth(dt);
    this.bubbleTag();
  }

  private bubbleTag(): void {
    if (!this.root || !this.dir) return;
    const sayOn = !this.lying && performance.now() < this.sayUntil;   // Олег 20.10: спит — пузыря нет
    const p = this.root.getPosition().clone().add(this.dir.clone().mulScalar(this.lying ? 1.4 : 2.05));
    this.host.tag('girl', p, `<div style="text-align:center;font:800 12px Philosopher,system-ui,sans-serif;color:#ffd1e0;text-shadow:0 1px 3px #000">💋 ${this.name()}${this.lying ? ' 💤' : ''}</div>` + (sayOn ? this.host.sayHtml(this.say) : ''));
  }
  /** Сказать вслух что-то от события игры (стройка). */
  event(kind: 'build'): void { if (this.root?.enabled && this.lordNear) this.line(kind); }

  /** ЭФИР 14.12: общий ИИ-ведущий мира — место, взгляд и скорость даёт сервер (stream-hosts.ts). */
  /** КОМАНДЫ 15.12: жест (wave | bow | dance), верхом, лук в руке, скелет-цель. */
  puppetAct(a: string, seat: boolean, wpn: boolean, foe: pc.Vec3 | null): void { setAct(this.act, a, seat, wpn, foe); }
  puppet(dt: number, dir: pc.Vec3, fwd: pc.Vec3, speed: number, view: pc.Vec3, key: string, name: string, say: string, seat: { lift: number; back: number } | null = null): void {
    if (this.destroyed) return;
    if (!this.root) { this.load(); return; }
    this.t += dt; this.act.t += dt; const H = this.host, fresh = !this.dir;
    this.dir = dir.clone(); if (!seat) H.pushOut(this.dir);
    const want = this.act.foe ? this.act.foe.clone().sub(this.dir).sub(this.dir.clone().mulScalar(this.act.foe.clone().sub(this.dir).dot(this.dir))) : null;   // с оружием — лицом к скелету
    const f0 = want && want.lengthSq() > 1e-12 ? want.normalize() : fwd;
    this.fwd.lerp(this.fwd, f0, Math.min(1, dt * 6)); if (this.fwd.lengthSq() < 1e-6) this.fwd.copy(f0);
    this.speed += (speed - this.speed) * Math.min(1, dt * 5);
    const vis = !H.hidden() && this.arc(this.dir, view) < 160;
    if (this.root.enabled !== vis) { this.root.enabled = vis; if (vis) this.resetCloth(); }
    if (!vis) return;
    holdWeapon(this.held, this.act.wpn, 'bow', this.model, (u) => H.loadGlb(u), H.app);
    const pos = this.dir.clone().mulScalar(H.R + H.ground(this.dir));
    if (seat) pos.add(this.dir.clone().mulScalar(seat.lift - this.hipH + 0.08)).add(fwd.clone().mulScalar(-seat.back));   // в седле
    if (this.lrn && !seat && this.lrn.dy) pos.add(this.dir.clone().mulScalar(this.lrn.dy));
    this.root.setPosition(pos);
    H.orient(this.root, this.dir, 0, this.fwd);
    if (fresh) this.resetCloth();
    this.pose(dt); this.applyBones(); this.cloth(dt);
    H.tag(key, this.root.getPosition().clone().add(this.dir.clone().mulScalar(2.15)), (say ? `<div data-noi18n="1" style="position:relative;z-index:3;white-space:normal;width:max-content;max-width:250px;margin:0 auto 3px;padding:5px 10px;border-radius:11px;background:rgba(20,13,6,.94);border:1px solid #c9a24a;text-align:center;font:700 13px/1.25 system-ui,sans-serif;color:#ffeec8">${say.replace(/[<>&]/g, '')}</div>` : '') + `<div style="text-align:center;font:800 12px Philosopher,system-ui,sans-serif;color:#ffe2a0;text-shadow:0 1px 3px #000">${name}</div>`);
  }
  /** УЧЁБА 23.12: чему научили люди — привычки тела и выученное движение. */
  puppetLearn(b: Chan | undefined, mv: MoveIn | undefined): void { if (!this.lrn) { if (!b && !mv) return; this.lrn = newLearn(); } setLearn(this.lrn, b, mv); }
  puppetHide(): void { if (this.root) this.root.enabled = false; }

  destroy(): void {
    this.destroyed = true;
    try { this.root?.destroy(); } catch { /* */ }
    this.root = null;
  }
}

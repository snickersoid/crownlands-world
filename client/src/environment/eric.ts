// Эрик (Олег 14.10): спутник лорда-женщины, «мужская Ингрид». Появляется на её земле (поместье, на острове — у квадрата),
// бродит вразвалку, подходит к хозяйке, болтает пузырями и в чате (eric-talk.ts). Работать отказывается: «не создан для
// физического труда, создан для ублажения женщин» — и торопит построить дом 3-го уровня, чтобы уединиться. Дом 3 —
// переезжает и спит с ней в кровати. Время от времени — своё движение: взмах плащом (в скелете у плаща своя цепочка
// костей Bone_030…Bone_026) или боевой клич руками вширь. Модель Meshy 01a13bcf (Олег), ужата: assets/models/eric.glb.
// Ходьба процедурная, как у Ингрид (companion.ts): повороты костей — относительно позы модели в её осях.
import * as pc from 'playcanvas';
import { t } from '../i18n';   // RUMOR 15.11
import { compName, type GirlHost } from './companion';
import type { GirlCtx } from './girl-talk';
import type { EricKind } from './eric-talk';
import { bedSpot, lieOnSide } from './bed-sleep';
import { GAITS, GAIT_N, type Gait } from './eric-gait';   // НОВЫЙ ЭРИК 23.12: записанные ходьба и бег
import { newLearn, setLearn, learnRig, learnPose, type LearnState, type Chan, type MoveIn } from './host-learn';   // УЧЁБА 23.12
import { newAct, setAct, actPose, holdWeapon, type Held } from './host-acts';   // КОМАНДЫ 15.12

type Talk = typeof import('./eric-talk');
let TALK: Talk | null = null;
let talkP: Promise<Talk | null> | null = null;
function loadTalk(): Promise<Talk | null> {
  if (!talkP) talkP = import('./eric-talk').then((m) => (TALK = m), (e) => { console.warn('[eric] eric-talk не загрузился', e); talkP = null; return null; });
  return talkP;
}

export const ERIC_URL = 'assets/models/eric.glb?v=5';   // v4 (Олег 23.12): новый Эрик целиком — по картинке с Ингрид в Кроунвиле (Flow → Meshy), лицо из роликов
export const ERIC_ID = 'eric';
const ERIC_KEY = 'surv:kw-eric-v1';
const SCALE = 1.08;              // чуть выше Ингрид (~1,84 м)
const WALK = 1.25;               // вразвалку
const NEAR = 2.8;
const ROAM_R = 55;
const SEE_R = 45;
const TALK_R = 6;
const BUBBLE_MS = 5200;
const MOVE_S = 2.6;              // длительность своего движения
const CAPE = ['Bone_030', 'Bone_029', 'Bone_028', 'Bone_027', 'Bone_026'];

interface Bone { e: pc.Entity; bind: pc.Quat; p: pc.Quat; pi: pc.Quat; x: number; y: number; z: number; q?: pc.Quat | null; g?: pc.Quat | null }
interface Chain { bones: pc.Entity[]; pts: pc.Vec3[]; prev: pc.Vec3[]; len: number[]; rest: pc.Vec3[] }

const _q = new pc.Quat(), _qx = new pc.Quat(), _qy = new pc.Quat(), _qz = new pc.Quat();
const V = (): pc.Vec3 => new pc.Vec3();
function fromTo(a: pc.Vec3, b: pc.Vec3, out: pc.Quat): pc.Quat {
  const an = a.clone().normalize(), bn = b.clone().normalize();
  const d = Math.max(-1, Math.min(1, an.dot(bn)));
  if (d > 0.99999) return out.set(0, 0, 0, 1);
  let ax = V().cross(an, bn);
  if (ax.lengthSq() < 1e-10) ax = Math.abs(an.x) < 0.9 ? V().cross(an, pc.Vec3.RIGHT) : V().cross(an, pc.Vec3.UP);
  return out.setFromAxisAngle(ax.normalize(), Math.acos(d) * pc.math.RAD_TO_DEG);
}

// Советы людей (УЧЁБА 23.12) подобраны под прежнее тело: там «ладони 85, руки −12» значило «обычные руки». У нового тела обычные — ноль.
const LEARN0: Record<string, number> = { palms: 85, arms_out: -12 };
const ACT_DOWN = { l: -76, r: 76 };
const _ga = new pc.Quat(), _gb = new pc.Quat(), _gc = new pc.Quat();
/** Поворот кости в записанном движении на доле круга u (0…1). */
function gaitAt(g: Gait, n: string, u: number, out: pc.Quat): boolean {
  const a = g.b[n]; if (!a) return false;
  const f = u * GAIT_N, i = Math.floor(f) % GAIT_N, j = (i + 1) % GAIT_N;
  _ga.set(a[i * 4]!, a[i * 4 + 1]!, a[i * 4 + 2]!, a[i * 4 + 3]!); _gb.set(a[j * 4]!, a[j * 4 + 1]!, a[j * 4 + 2]!, a[j * 4 + 3]!);
  out.slerp(_ga, _gb, f - Math.floor(f)); return true;
}
const dyAt = (g: Gait, u: number): number => { const f = u * GAIT_N, i = Math.floor(f) % GAIT_N; return g.hip + g.dy[i]! + (g.dy[(i + 1) % GAIT_N]! - g.dy[i]!) * (f - Math.floor(f)); };

export class Eric {
  private bob = 0; private hip0 = 1;   // качание таза на ходу; высота таза в позе модели
  private root: pc.Entity | null = null;
  private model: pc.Entity | null = null;
  private loading = false;
  private bones = new Map<string, Bone>();
  private cape: Chain | null = null;
  private armDown = { l: 0, r: 0 };
  private legIn = { l: 0, r: 0 };
  private elbow = { l: 0, r: 0 };       // выпрямить локоть (в позе модели руки согнуты)
  private dir: pc.Vec3 | null = null;
  private fwd = new pc.Vec3(0, 0, 1);
  private speed = 0;
  private ph = 0;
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
  private moveCd = 8; private move: { kind: 'cape' | 'cry'; t: number } | null = null; private moveN = 0;
  private lrn: LearnState | null = null;   // УЧЁБА 23.12 (только ведущие эфира)
  private act = newAct(); private held: Held = { e: null, loading: false }; private hipH = 1.0;   // КОМАНДЫ 15.12 (только ведущий эфира)

  constructor(private host: GirlHost) {
    void loadTalk();
    try { const o = JSON.parse(localStorage.getItem(ERIC_KEY) || '{}') as { moved?: boolean; hl?: number }; this.st = { moved: !!o.moved, hl: Number(o.hl) || 0 }; } catch { /* */ }
  }
  private save(): void { try { localStorage.setItem(ERIC_KEY, JSON.stringify(this.st)); } catch { /* */ } }

  name(): string { return compName('e') || (this.host.lang() === 'ru' ? 'Эрик' : 'Eric'); }
  livesWith(): boolean { return this.st.moved; }
  near(): boolean { return !!this.root && this.root.enabled && !!this.dir && this.arc(this.dir, this.host.heroDir()) < TALK_R; }
  dist(): number { return this.dir && this.root?.enabled ? this.arc(this.dir, this.host.heroDir()) : 1e9; }

  private ctx(): GirlCtx {
    const L = this.host.land();
    return { lang: this.host.lang(), houseLvl: L?.houseLvl ?? 0, livesWith: this.st.moved, lordName: this.host.lordName(), night: this.host.isNight(), seed: Math.floor(Math.random() * 1e9) };
  }
  reply(text: string): string {
    if (this.lying) return this.host.lang() === 'ru' ? '💤 Хр-р… (спит)' : '💤 Zzz… (asleep)';   // Олег 20.10: во сне не говорит
    const T = TALK;
    if (!T) { void loadTalk(); this.bubble('…'); return '…'; }
    this.face(this.host.heroDir());
    const r = T.ericReply(text, this.ctx());
    this.bubble(r);
    return r;
  }
  private bubble(s: string): void { if (this.lying) return; this.say = s; this.sayUntil = performance.now() + BUBBLE_MS; }
  /** Джарвис 17.10 (квесты): реплика к заданию дуги (просьба или ответ), если спутник на виду. */
  ask(s: string): boolean { if (!this.root?.enabled || !this.dir || !s || this.lying) return false; this.bubble(s); return true; }
  private line(kind: EricKind): void { if (TALK) this.bubble(TALK.ericLine(kind, this.ctx())); else void loadTalk(); }

  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.host.R; }
  private face(to: pc.Vec3): void {
    if (!this.dir) return;
    const f = to.clone().sub(this.dir); f.sub(this.dir.clone().mulScalar(f.dot(this.dir)));
    if (f.lengthSq() > 1e-12) this.fwd.copy(f.normalize());
  }

  private load(): void {
    if (this.loading) return;
    this.loading = true;
    void Promise.all([this.host.loadGlb(ERIC_URL), loadTalk()]).then(([res]) => {
      if (!res || this.destroyed) return;
      const m = res.instantiateRenderEntity({ castShadows: true, receiveShadows: false });
      m.setLocalScale(SCALE, SCALE, SCALE);
      const root = new pc.Entity('kw-eric', this.host.app);
      root.addChild(m);
      this.host.app.root.addChild(root);
      root.enabled = false;
      this.root = root; this.model = m;
      this.rig(m); this.pre = newLearn(); learnRig(this.pre, m, this.armDown, this.elbow);
    });
  }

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
    { const hp = find('Hips'); if (hp) { this.hipH = Math.max(0.5, Math.min(1.5, hp.getPosition().y - m.getPosition().y)); this.hip0 = this.hipH / SCALE; } }   // КОМАНДЫ 15.12: высота таза — для посадки в седло
    // модель в T-позе: руки опустить почти вдоль тела (чуть шире — плечи), ступни на ширине плеч
    const mi = m.getWorldTransform().clone().invert();
    const loc = (e: pc.Entity): pc.Vec3 => mi.transformPoint(e.getPosition(), V());
    const phi = (a: pc.Entity, b: pc.Entity): number => { const v = loc(b).sub(loc(a)); return Math.atan2(v.x, -v.y) * pc.math.RAD_TO_DEG; };
    for (const s of ['l', 'r'] as const) {
      const sg = s === 'l' ? 1 : -1, L = s === 'l' ? 'Left' : 'Right';
      const a = find(L + 'Arm'), f = find(L + 'ForeArm');
      const hd = find(L + 'Hand');
      if (a && f) this.armDown[s] = sg * 8 - phi(a, f);
      if (a && f && hd) this.elbow[s] = sg * 3 - (phi(f, hd) - phi(a, f));
      const u = find(L + 'UpLeg'), ft = find(L + 'Foot');
      if (u && ft) { const len = Math.max(0.3, loc(u).distance(loc(ft))); this.legIn[s] = Math.atan2(sg * 0.13 - loc(u).x, len) * pc.math.RAD_TO_DEG - phi(u, ft); }
    }
    // плащ: цепочка от плеча вниз
    const bones = CAPE.map(find).filter((e): e is pc.Entity => !!e);
    if (bones.length >= 2) {
      const pts = bones.map((b) => b.getPosition().clone());
      pts.push(pts[pts.length - 1]!.clone().add(pts[pts.length - 1]!.clone().sub(pts[pts.length - 2]!)));
      const len = pts.slice(1).map((p, i) => Math.max(0.01, p.distance(pts[i]!)));
      this.cape = { bones, pts, prev: pts.map((p) => p.clone()), len, rest: pts.map((p) => mi.transformPoint(p, V())) };
    }
  }

  private rot(n: string, x: number, y = 0, z = 0): void { const b = this.bones.get(n); if (b) { b.x += x; b.y += y; b.z += z; } }
  private applyBones(): void {
    for (const b of this.bones.values()) {
      _qx.setFromAxisAngle(pc.Vec3.RIGHT, b.x);
      if (b.z) { _qz.setFromAxisAngle(pc.Vec3.BACK, b.z); _qx.mul2(_qx, _qz); }
      if (b.y) { _qy.setFromAxisAngle(pc.Vec3.UP, b.y); _qx.mul2(_qy, _qx); }
      if (b.g) _qx.mul(b.g);   // записанный шаг
      if (b.q) _qx.mul(b.q);   // УЧЁБА: разворот вдоль руки, сгиб локтя
      _q.mul2(b.pi, _qx).mul(b.p).mul(b.bind);
      b.e.setLocalRotation(_q);
      b.x = 0; b.y = 0; b.z = 0;
    }
  }

  /** Походка вразвалку: плечи ходят, руки широко; стоя — грудь колесом. Своё движение — поверх. */
  private pose(dt: number): void {
    const s = this.act.seat || this.lying ? 0 : Math.min(1, this.speed / 0.9), tt = this.t, idle = 1 - s;
    for (const b of this.bones.values()) b.g = null;
    this.bob = 0;
    if (this.lying) {
      this.rot('Head', 8, 0, 0);   // Олег 02.11: на боку — колени чуть согнуты, руки перед собой
      this.rot('LeftArm', -15, 0, this.armDown.l - 10); this.rot('RightArm', -30, 0, this.armDown.r);   // верхняя рука прижата к боку
      this.rot('LeftForeArm', -20, 0, this.elbow.l); this.rot('RightForeArm', -50, 0, this.elbow.r);
      this.rot('LeftUpLeg', -30, 0, this.legIn.l); this.rot('RightUpLeg', -22, 0, this.legIn.r); this.rot('LeftLeg', 45); this.rot('RightLeg', 35);
      return;
    }
    // стоит: грудь колесом, дышит, осматривается, вес переносит с ноги на ногу
    const sw = Math.sin(tt * 0.45) * idle;
    for (const side of ['Left', 'Right'] as const) {
      const sg = side === 'Left' ? 1 : -1, kn = 3 + 5 * Math.max(0, -sg * sw);
      this.rot(side + 'UpLeg', -kn * 0.5 * idle, sg * 6 * idle, (side === 'Left' ? this.legIn.l : this.legIn.r) * idle - 1.5 * sw);
      this.rot(side + 'Leg', kn * idle); this.rot(side + 'Foot', -kn * 0.5 * idle, 0, 0);
    }
    this.rot('Hips', 0, 0, 1.5 * sw);
    this.rot('Spine', -1 * idle, 0, -1 * sw);
    this.rot('Spine1', (-1.5 - 0.9 * Math.sin(tt * 1.4)) * idle, 0, -0.5 * sw);
    this.rot('Spine2', -1 * idle);
    this.rot('Head', (-1 + 3 * Math.sin(tt * 0.27)) * idle, 10 * idle * Math.sin(tt * 0.19), 0);
    this.rot('LeftArm', 2 * idle, 0, this.armDown.l * idle); this.rot('RightArm', 2 * idle, 0, this.armDown.r * idle);
    this.rot('LeftForeArm', -(14 + 1.5 * Math.sin(tt * 1.4)) * idle, 0, this.elbow.l * idle); this.rot('RightForeArm', -(14 + 1.5 * Math.sin(tt * 1.4 + 0.5)) * idle, 0, this.elbow.r * idle);
    // идёт или бежит: шаг в такт скорости, чтобы ступни не скользили
    if (s > 0.01) {
      const W = GAITS.walk!, R = GAITS.run!, k0 = Math.max(0, Math.min(1, (this.speed / SCALE - 1.7) / 1.5)), k = k0 * k0 * (3 - 2 * k0);
      const f = (g: Gait): number => Math.max(0.35, Math.min(1.45, this.speed / SCALE / g.v)) / g.T;
      this.ph = (this.ph + dt * (f(W) * (1 - k) + f(R) * k)) % 1;
      for (const [n, b] of this.bones) {
        const g = new pc.Quat(); if (!gaitAt(W, n, this.ph, g)) continue;
        if (k > 0 && gaitAt(R, n, this.ph, _gc)) g.slerp(g, _gc, k);
        b.g = s < 1 ? new pc.Quat().slerp(pc.Quat.IDENTITY, g, s) : g;
      }
      this.bob = s * SCALE * (dyAt(W, this.ph) * (1 - k) + dyAt(R, this.ph) * k - this.hip0);
    }
    if (this.move) {
      const u = this.move.t / MOVE_S, k = Math.sin(Math.PI * Math.min(1, u)) ** 0.6;
      if (this.move.kind === 'cape') {
        // правой рукой — широкий взмах плаща вперёд-вбок-назад; левая — кулак на бедре; грудь вперёд, подбородок вверх
        const sw = Math.sin(u * Math.PI * 2 - 0.6);
        this.rot('RightArm', -50 * k * sw, 0, -this.armDown.r * 0.85 * k);
        this.rot('RightForeArm', 20 * k);
        this.rot('LeftArm', -10 * k, 0, -this.armDown.l * 0.35 * k);
        this.rot('LeftForeArm', -70 * k);
        this.rot('Spine1', -6 * k, -14 * k * sw, 0); this.rot('Head', -8 * k, 12 * k * sw, 0);
      } else {
        // боевой клич: руки вширь и вверх (поза «Х»), голова назад
        const shake = Math.sin(this.move.t * 22) * 2 * k;
        this.rot('LeftArm', 0, 0, -ACT_DOWN.l * k + 28 * k + shake);
        this.rot('RightArm', 0, 0, -ACT_DOWN.r * k - 28 * k - shake);
        this.rot('LeftForeArm', 12 * k, 0, -this.elbow.l * k); this.rot('RightForeArm', 12 * k, 0, -this.elbow.r * k);   // локти — как в позе модели
        this.rot('Spine1', -7 * k); this.rot('Spine2', -4 * k); this.rot('Head', -16 * k);   // у этой модели «назад» — минус
        this.rot('LeftUpLeg', 0, 0, 5 * k); this.rot('RightUpLeg', 0, 0, -5 * k);
      }
    }
    if (this.act.seat || this.act.a || this.act.wpn) actPose(this.act, (n, x, y, z) => this.rot(n, x, y, z), ACT_DOWN, 'sword');   // КОМАНДЫ 15.12
    if (this.lrn && this.model) { if (!this.lrn.axis && this.pre) { this.lrn.axis = this.pre.axis; this.lrn.bend = this.pre.bend; } learnPose(this.lrn, this.bones, dt, s, this.act.seat || !!this.act.a || this.act.wpn); }
  }

  /** Плащ: пружинная цепочка (Верле), тянется к своему месту в позе; во взмахе — бросок вбок и вверх. */
  private cloth(dt: number): void {
    const c = this.cape;
    if (!this.model || !c) return;
    const wt = this.model.getWorldTransform();
    const up = this.dir ?? pc.Vec3.UP;
    const h = Math.min(dt, 1 / 30), grav = up.clone().mulScalar(-9.8 * h * h);
    let kick: pc.Vec3 | null = null;
    if (this.move && this.root) {
      const u = this.move.t / MOVE_S;
      const side = new pc.Vec3().cross(this.fwd, up).normalize(), back = this.fwd.clone().mulScalar(-1);   // плащ на правом плече: вправо и назад
      const f = this.move.kind === 'cape' ? Math.max(0, Math.sin(u * Math.PI * 2 - 0.6)) : 0.35 * Math.sin(Math.PI * Math.min(1, u));
      if (f > 0) kick = side.mulScalar(0.9 * f).add(back.mulScalar(0.5 * f)).add(up.clone().mulScalar(0.7 * f)).mulScalar(h * 6);
    }
    const hips = this.bones.get('Hips')?.e.getPosition(), chest = this.bones.get('Spine1')?.e.getPosition();
    c.pts[0]!.copy(c.bones[0]!.getPosition());
    for (let i = 1; i < c.pts.length; i++) {
      const p = c.pts[i]!, pr = c.prev[i]!;
      const v = p.clone().sub(pr).mulScalar(0.9);
      pr.copy(p);
      const want = wt.transformPoint(c.rest[i]!, V()), q = i / (c.pts.length - 1);
      // встречный ветер: на бегу полотно относит назад и чуть вверх, край полощется; верхом — ложится на круп
      const air = this.act.seat ? 0.42 : Math.max(0.13, Math.min(0.62, this.speed * 0.15)), wave = Math.sin(this.t * 9 - i * 1.3) * 0.03 * Math.min(1, this.speed / 3);
      if (air > 0.01) want.add(this.fwd.clone().mulScalar(-(air + wave) * Math.pow(q, 1.3))).add(up.clone().mulScalar(air * air * 0.45 * q));
      p.add(v).add(grav).add(want.sub(p).mulScalar(0.1 * (1 - i / (c.pts.length + 2))));
      if (kick) p.add(kick.clone().mulScalar(i / c.pts.length));
    }
    for (let it = 0; it < 2; it++) for (let i = 1; i < c.pts.length; i++) {
      const a = c.pts[i - 1]!, b = c.pts[i]!, d = b.clone().sub(a), l = d.length() || 1e-6;
      b.copy(a).add(d.mulScalar(c.len[i - 1]! / l));
      for (const [cen, r] of [[hips, 0.2 * SCALE], [chest, 0.19 * SCALE]] as const) {
        if (!cen) continue;
        const q = b.clone().sub(cen), ql = q.length(); if (ql < r && ql > 1e-6) b.copy(cen).add(q.mulScalar(r / ql));
      }
    }
    for (let i = 0; i < c.bones.length; i++) {
      const bn = c.bones[i]!, a = bn.getPosition(), nb = i + 1 < c.bones.length ? c.bones[i + 1]!.getPosition() : null;
      const cur = (nb ?? a.clone().add(c.pts[i + 1]!.clone().sub(c.pts[i]!))).clone().sub(a);
      const want = c.pts[i + 1]!.clone().sub(c.pts[i]!);
      if (cur.lengthSq() < 1e-10 || want.lengthSq() < 1e-10) continue;
      fromTo(cur, want, _q);
      bn.setRotation(_q.mul(bn.getRotation()));
    }
  }
  private resetCloth(): void {
    const c = this.cape;
    if (!this.model || !c) return;
    const wt = this.model.getWorldTransform();
    for (let i = 0; i < c.pts.length; i++) { const w = wt.transformPoint(c.rest[i]!, V()); c.pts[i]!.copy(w); c.prev[i]!.copy(w); }
  }

  update(dt: number): void {
    if (this.destroyed) return;
    const H = this.host;
    const L = H.isMale() ? null : H.land();   // только у лорда-женщины
    if (!L) { if (this.root) this.root.enabled = false; this.dir = null; return; }
    if (!this.root) { this.load(); return; }
    this.t += dt;
    const hd = H.heroDir();
    const onLand = this.arc(hd, L.centre) < ROAM_R + 40;
    if (L.houseLvl !== this.st.hl) {
      const was = this.st.hl; this.st.hl = L.houseLvl;
      if (L.houseLvl > was && was >= 0 && this.dir) {
        if (L.houseLvl >= 3 && !this.st.moved) { this.st.moved = true; this.line('movein'); }
        else if (L.houseLvl === 1) this.line('house1'); else if (L.houseLvl === 2) this.line('house2');
      }
      this.save();
    }
    if (!this.dir) {
      const t1 = new pc.Vec3().cross(L.centre, pc.Vec3.UP); if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0);
      this.dir = L.centre.clone().add(t1.normalize().mulScalar(-6 / H.R)).normalize();   // с другой стороны, чем Ингрид
      this.resetCloth();
    }
    const sleep = H.heroSleeping();
    const bed = sleep && this.st.moved ? H.bedPose() : null;
    if (bed) {
      if (!this.wasSleep) this.line('goodnight');
      this.lying = true; this.move = null;
      this.root.enabled = !H.hidden();
      this.root.setPosition(bedSpot(bed, 1));   // Олег 02.11: на боку лицом к хозяйке, под одеялом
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
    const nightSpot = nightNow && this.st.moved && L.houseDir ? L.houseDir : null;
    if (!nightNow) this.nightT = 0;
    else {
      this.nightT += dt;
      if (!nightSpot || this.arc(this.dir, nightSpot) < 2.5 || this.nightT > 30) {
        if (!this.lying) { if (this.lordNear) this.line('goodnight'); this.lying = true; this.move = null; }
        const hb = nightSpot ? H.houseBed() : null;
        if (hb) {
          this.root.setPosition(bedSpot(hb, 1));
          H.orient(this.root, hb.up, 0, hb.foot);
          this.dir = hb.pos.clone().normalize();
        } else {
          if (nightSpot) this.dir = nightSpot.clone();
          this.root.setPosition(this.dir.clone().mulScalar(H.R + H.ground(this.dir) + 0.25));
          H.orient(this.root, this.dir, 0, this.fwd);
        }
        if (hb) lieOnSide(H.app, this.root, this.model!, 1, true);   // Олег 02.11: в кровати — на боку под одеялом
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
    const dHero = this.arc(this.dir, hd);
    const heroHome = onLand && dHero < SEE_R;
    let target: pc.Vec3 | null = null;
    if (nightSpot) { target = nightSpot; this.move = null; }   // Олег 17.10: ночь — идёт в дом спать
    else if (this.move) target = null;   // во время своего движения стоит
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
    const now = performance.now();
    const near = heroHome && dHero < 9;
    if (near && !this.lordNear && now > this.greetAt) { this.greetAt = now + 90_000; this.line('greet'); this.lineCd = 25; }
    if (!near && this.lordNear && dHero > 20) this.line('bye');
    this.lordNear = near;
    this.lineCd -= dt;
    // пока нет дома 3-го уровня — чаще всего торопит построить его и уединиться
    const waitHouse = !this.st.moved && L.houseLvl < 3;
    if (heroHome && this.lineCd <= 0) {
      this.lineCd = waitHouse ? 20 + Math.random() * 15 : 35 + Math.random() * 40;
      const r = Math.random();
      if (!(waitHouse && r < 0.6) && Math.random() < 0.2) this.bubble(t(['k.rumor_e', 'k.rumor_e2', 'k.rumor_e3'][Math.floor(Math.random() * 3)]!));   // Олег 17.11: + намёки (купол, Пронзатель)   // Олег 15.11: слух с рынка
      else this.line(waitHouse && r < 0.6 ? 'ask' : r < 0.8 ? 'tease' : 'idle');
    }
    if (near && H.otherLordNear(14) && now > this.jealousAt) { this.jealousAt = now + 120_000; this.line('jealous'); }
    // своё движение: время от времени, когда стоит (два взмаха плащом на один клич)
    if (this.move) { this.move.t += dt; if (this.move.t >= MOVE_S) this.move = null; }
    else {
      this.moveCd -= dt;
      if (this.moveCd <= 0 && this.speed < 0.3 && !H.hidden()) {
        this.move = { kind: this.moveN++ % 3 === 2 || !this.cape ? 'cry' : 'cape', t: 0 };
        this.moveCd = 16 + Math.random() * 16;
        if (near && Math.random() < 0.5) { this.line('flex'); this.lineCd = Math.max(this.lineCd, 8); }
      }
    }
    const vis = !H.hidden() && this.arc(this.dir, hd) < 160;
    if (this.root.enabled !== vis) { this.root.enabled = vis; if (vis) this.resetCloth(); }
    if (!vis) return;
    this.pose(dt); this.applyBones();
    this.root.setPosition(this.dir.clone().mulScalar(H.R + H.ground(this.dir) + this.bob));
    H.orient(this.root, this.dir, 0, this.fwd);
    this.cloth(dt);
    this.bubbleTag();
  }

  private bubbleTag(): void {
    if (!this.root || !this.dir) return;
    const sayOn = !this.lying && performance.now() < this.sayUntil;   // Олег 20.10: спит — пузыря нет
    const p = this.root.getPosition().clone().add(this.dir.clone().mulScalar(this.lying ? 1.4 : 2.2));
    this.host.tag('eric', p, `<div style="text-align:center;font:800 12px Philosopher,system-ui,sans-serif;color:#ffd9a0;text-shadow:0 1px 3px #000">💪 ${this.name()}${this.lying ? ' 💤' : ''}</div>` + (sayOn ? this.host.sayHtml(this.say) : ''));
  }
  /** Хозяйка что-то построила — Эрик «морально поддержал» и напомнил, что сам не работает. */
  event(kind: 'build'): void { if (kind === 'build' && this.root?.enabled && this.lordNear) this.line('labor'); }

  /** ЭФИР 14.12: общий ИИ-ведущий мира — место, взгляд и скорость даёт сервер (stream-hosts.ts). */
  /** КОМАНДЫ 15.12: жест (wave | bow | dance), верхом, меч в руке, скелет-цель. */
  puppetAct(a: string, seat: boolean, wpn: boolean, foe: pc.Vec3 | null): void { setAct(this.act, a, seat, wpn, foe); }
  puppet(dt: number, dir: pc.Vec3, fwd: pc.Vec3, speed: number, view: pc.Vec3, key: string, name: string, say: string, seat: { lift: number; back: number } | null = null): void {
    if (this.destroyed) return;
    if (!this.root) { this.load(); return; }
    this.t += dt; this.act.t += dt; const H = this.host; let fresh = !this.dir;
    this.dir = dir.clone(); if (!seat) H.pushOut(this.dir);
    const want = this.act.foe ? this.act.foe.clone().sub(this.dir).sub(this.dir.clone().mulScalar(this.act.foe.clone().sub(this.dir).dot(this.dir))) : null;   // с оружием — лицом к скелету
    const f0 = want && want.lengthSq() > 1e-12 ? want.normalize() : fwd;
    this.fwd.lerp(this.fwd, f0, Math.min(1, dt * 6)); if (this.fwd.lengthSq() < 1e-6) this.fwd.copy(f0);
    this.speed += (speed - this.speed) * Math.min(1, dt * 5);
    const vis = !H.hidden() && this.arc(this.dir, view) < 160;
    if (this.root.enabled !== vis) { this.root.enabled = vis; if (vis) this.resetCloth(); }
    if (!vis) return;
    holdWeapon(this.held, this.act.wpn, 'sword', this.model, (u) => H.loadGlb(u), H.app); this.fist(this.act.wpn && !!this.held.e);
    const pos = this.dir.clone().mulScalar(H.R + H.ground(this.dir));
    if (seat) pos.add(this.dir.clone().mulScalar(seat.lift - this.hipH + 0.08)).add(fwd.clone().mulScalar(-seat.back));   // в седле
    if (this.cape && dt > 1 / 60) {
      const st = pos.clone().sub(this.root.getPosition()), far = st.length() > 3, k = Math.min(1, 1 - 1 / (60 * dt));   // УЧЁБА 23.12: перескочил далеко — плащ встаёт на место
      if (!far) for (const l of [this.cape.pts, this.cape.prev]) for (const q of l) q.add(st.clone().mulScalar(k));
      else fresh = true;
    }
    if (!seat && this.bob) pos.add(this.dir.clone().mulScalar(this.bob));
    if (this.lrn && !seat && this.lrn.dy) pos.add(this.dir.clone().mulScalar(this.lrn.dy));
    this.root.setPosition(pos);
    H.orient(this.root, this.dir, 0, this.fwd);
    if (fresh) this.resetCloth();
    this.pose(dt); this.applyBones(); this.cloth(dt);
    H.tag(key, this.root.getPosition().clone().add(this.dir.clone().mulScalar(2.15)), (say ? `<div data-noi18n="1" style="position:relative;z-index:3;white-space:normal;width:max-content;max-width:250px;margin:0 auto 3px;padding:5px 10px;border-radius:11px;background:rgba(20,13,6,.94);border:1px solid #c9a24a;text-align:center;font:700 13px/1.25 system-ui,sans-serif;color:#ffeec8">${say.replace(/[<>&]/g, '')}</div>` : '') + `<div style="text-align:center;font:800 12px Philosopher,system-ui,sans-serif;color:#ffe2a0;text-shadow:0 1px 3px #000">${name}</div>`);
  }
  /** УЧЁБА 23.12: чему научили люди — привычки тела и выученное движение. */
  puppetLearn(b: Chan | undefined, mv: MoveIn | undefined): void { if (!this.lrn) { if (!b && !mv) return; this.lrn = newLearn(); } const c = b && typeof b === 'object' ? { ...b } : b; if (c) for (const n in LEARN0) if (Number.isFinite(c[n]!)) c[n] = c[n]! - LEARN0[n]!; setLearn(this.lrn, c, mv); }
  private fingers: { e: pc.Entity; bind: pc.Quat; shut: pc.Quat }[] | null = null; private fisted = false;
  private fist(on: boolean): void {
    if (!this.model || (!on && !this.fingers)) return;
    if (!this.fingers) {   // кисть: пальцы вдоль +Y, ладонь к −X — сгиб вокруг Z кисти
      this.fingers = []; const hand = this.model.findByName('RightHand') as pc.Entity | null; if (!hand) return;
      const hi = hand.getRotation().clone().invert();
      for (const [f, a] of [['Index', 62], ['Middle', 66], ['Ring', 68], ['Pinky', 70], ['Thumb', 0]] as const) for (const n of [1, 2, 3]) {
        const e = this.model.findByName('RightHand' + f + n) as pc.Entity | null; if (!e || !e.parent) continue;
        const p = new pc.Quat().mul2(hi, (e.parent as pc.Entity).getRotation()), q = new pc.Quat();
        if (a) q.setFromAxisAngle(pc.Vec3.BACK, n === 2 ? a + 14 : a); else q.setFromAxisAngle(pc.Vec3.UP, n === 1 ? -35 : -20);
        this.fingers.push({ e, bind: e.getLocalRotation().clone(), shut: p.clone().invert().mul(q).mul(p).mul(e.getLocalRotation()) });
      }
    }
    if (on === this.fisted) return; this.fisted = on;
    for (const f of this.fingers) f.e.setLocalRotation(on ? f.shut : f.bind);
  }
  puppetHide(): void { if (this.root) this.root.enabled = false; }

  destroy(): void {
    this.destroyed = true;
    try { this.root?.destroy(); } catch { /* */ }
    this.root = null;
  }
}

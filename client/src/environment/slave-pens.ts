// Олег 20.10: Рынок рабов — загон с частоколом у рынка королевских земель Лабии, Солярии и Понтоласа (по одному у шатра).
// В загоне ходят рабы: Торговец (Meshy 01a1587e, slave_trader.glb), Торговка (Meshy 01a15885, slave_trader_w.glb) и рабочие
// трёх разрядов (модели работников: бедный, средний, богатый). Бродят по кругу, стоят, сидят на земле, иногда лежат,
// ночью спят. Над каждым имя. Список рабов и цены — с сервера (slave-market.ts → mp-server/slaves.mjs), купленный уходит.
// Торговцы, назначенные лордами на рынок, стоят под шатром своего рынка. Частокол — упор (fence), вход — проём к рынку.
import * as pc from 'playcanvas';

export interface SlaveInfo { id: string; k: 'trader' | 'trader_w' | 'worker'; t: number; nm: string; ne: string; p: number }
export interface TraderInfo { m: string; id: string; k: string; nm: string; ne: string; o: string }
/** Олег 20.10: купец Купеческой гильдии (от игры), с сервера guild.mjs: запас, цены продажи / покупки, золото. */
export interface GuildInfo { id: string; m: string; k: 'trader' | 'trader_w'; nm: string; ne: string; st: Record<string, number>; ps: Record<string, number>; pb: Record<string, number>; g: number; hk?: number; hu?: number }
type Anim = { play: (n: string | null, force?: boolean) => void; update: (dt: number, exact?: boolean) => void; resetClipTime: () => void } | null;
export interface SlaveHost {
  app: pc.AppBase; R: number;
  heroDir(): pc.Vec3; hidden(): boolean; nightAt(d: pc.Vec3): boolean; ground(d: pc.Vec3): number;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  tag(key: string, p: pc.Vec3, html: string): void;
  /** Места загонов (центр, и шатёр рынка — туда смотрит вход); null — рынки ещё не построены. */
  pens(): { key: string; c: pc.Vec3; mk: pc.Vec3 }[] | null;
  tents(): { key: string; dir: pc.Vec3 }[] | null;
  model(key: string): { entity: pc.Entity; animator: Anim; animations: string[] } | null;
  ensure(keys: string[]): Promise<void>;
  lang(): string;
  /** Олег 20.10: рынки с купцами гильдии: шатёр (mk) и дверь склада гильдии (door), null — ещё не построены. */
  guilds(): { key: string; mk: pc.Vec3; door: pc.Vec3 }[] | null;
  land(d: pc.Vec3): boolean;
}

export const SLV_PEN_R = 12;          // радиус частокола, м
const PEN_IN = SLV_PEN_R - 2.2;      // куда ходят рабы
const GATE = 9;                      // полуширина проёма, градусы (≈3.8 м)
const LOG_W = 0.34;
const NEAR_LOAD = 420, NEAR_SHOW = 180, NEAR_ANIM = 70, NEAR_TAG = 32;
const WALK = 0.85;
const FOLLOW_JUMP = 45, FOLLOW_MAX = 9;   // Олег 20.10 (2): идущие за лордом — дальше отстали, чем на 45 м, догоняют сразу; бегут до 9 м/с
export const SLV_MODEL: Record<string, string> = { trader: 'slave-trader', trader_w: 'slave-trader-w', w0: 'worker', w1: 'worker-regular', w2: 'worker-wealthy' };
const SCALE: Record<string, number> = { 'slave-trader': 1.07, 'slave-trader-w': 1.02 };
export const slvKey = (s: { k: string; t: number }): string => SLV_MODEL[s.k === 'worker' ? 'w' + s.t : s.k] || 'worker';
export const slvName = (s: { nm: string; ne: string }, lang: string): string => (lang === 'ru' ? s.nm : s.ne || s.nm);
const KIND_ICON = (s: { k: string; t: number }): string => (s.k === 'trader' ? '🧑‍💼' : s.k === 'trader_w' ? '👩‍💼' : ['👷', '🧑‍🔧', '🧔'][s.t] || '👷');

interface Npc {
  s: SlaveInfo; pen: Pen; root: pc.Entity | null; model: pc.Entity | null; anim: Anim; key: string;
  dir: pc.Vec3; fwd: pc.Vec3; goal: pc.Vec3 | null; st: 'walk' | 'stand' | 'sit' | 'lie'; t: number; posed: string; spot: pc.Vec3;
}
interface GNpc { s: GuildInfo; m: string; root: pc.Entity | null; model: pc.Entity | null; anim: Anim; key: string; dir: pc.Vec3; fwd: pc.Vec3; goal: pc.Vec3 | null; st: 'walk' | 'stand' | 'sit'; t: number; posed: string; inside: boolean }
interface Pen { key: string; c: pc.Vec3; holder: pc.Entity; inv: pc.Mat4 | null; t1: pc.Vec3; t2: pc.Vec3; gateA: number; npcs: Map<string, Npc> }
interface Pose { tp: number; legs: { up: string; low: string }[]; hipY: number }
const poses = new Map<string, Pose | 'busy'>();

const V = (): pc.Vec3 => new pc.Vec3();
const _q = new pc.Quat(), _q2 = new pc.Quat();

export class SlavePens {
  private pens: Pen[] | null = null;
  private loadAsked = false;
  private ready = new Set<string>();
  private roster: Record<string, SlaveInfo[]> = {};
  private trs: TraderInfo[] = [];
  private tentNpcs = new Map<string, Npc>();
  private tentSlot = new Map<string, number>();   // Олег 29.10: на каком месте под шатром стоит торговец
  private follow = new Map<string, Npc>();   // Олег 20.10 (2): купленные идут за лордом до его круга
  private destroyed = false;
  private lastHd: pc.Vec3 | null = null;
  private heroV = 0;   // Олег 10.11: скорость лорда (м/с, сглаженная): к стоящему покупателю торговец подходит, за скачущим не бегает

  constructor(private H: SlaveHost) {}

  setData(pens: Record<string, SlaveInfo[]>, trs: TraderInfo[]): void { this.roster = pens || {}; this.trs = trs || []; this.sync(); }

  /** Олег 20.10 (2): купленные, что ещё идут за лордом (пока он не приведёт их на круг своей земли). */
  setFollow(list: SlaveInfo[]): void {
    const ids = new Set(list.map((s) => s.id));
    for (const [id, n] of this.follow) if (!ids.has(id)) { n.root?.destroy(); this.follow.delete(id); }
    for (const s of list) {
      if (this.follow.has(s.id)) continue;
      let dir: pc.Vec3 | null = null;   // идёт с того места, где стоял в загоне
      for (const p of this.pens || []) { const o = p.npcs.get(s.id); if (o) dir = o.dir.clone(); }
      dir ??= this.behind(2.5);
      this.follow.set(s.id, { s, pen: null as unknown as Pen, root: null, model: null, anim: null, key: slvKey(s), dir, fwd: basis(dir)[0], goal: null, st: 'stand', t: 0, posed: '', spot: dir });
    }
  }
  private behind(m: number): pc.Vec3 {
    const hd = this.H.heroDir(), [t1, t2] = basis(hd), a = Math.random() * Math.PI * 2, r = m / this.H.R;
    return hd.clone().add(t1.clone().mulScalar(Math.cos(a) * r)).add(t2.clone().mulScalar(Math.sin(a) * r)).normalize();
  }
  private askLoad(): void {
    if (this.loadAsked) return;
    this.loadAsked = true;
    for (const k of new Set(Object.values(SLV_MODEL))) void this.H.ensure([k]).then(() => { if (this.H.model(k)) { this.poseOf(k); this.ready.add(k); } }).catch(() => undefined);
  }
  /** Идут гуськом за лордом; отстали больше чем на FOLLOW_JUMP (конь, лодка, перенос) — догоняют сразу. */
  private updateFollow(dt: number): void {
    if (!this.follow.size) return;
    const hd = this.H.heroDir(), hidden = this.H.hidden(), lang = this.H.lang();
    let i = 0;
    for (const n of this.follow.values()) {
      const gap = 2.4 + 1.5 * i++;
      if (!n.root) { if (!this.ready.has(n.key)) { this.askLoad(); continue; } this.spawn(n); if (!n.root) continue; }
      n.root.enabled = !hidden;
      if (hidden) continue;
      let d = this.arc(n.dir, hd);
      if (d > FOLLOW_JUMP) { n.dir = this.behind(gap); d = gap; }
      if (d > gap + 0.3) {
        this.faceTo(n, hd);
        const sp = Math.min(FOLLOW_MAX, 1.4 + (d - gap) * 1.5);
        n.dir = n.dir.clone().add(n.fwd.clone().mulScalar(Math.min(d - gap, sp * dt) / this.H.R)).normalize();
        this.pose(n, 'walk');
        n.anim?.update(dt * Math.min(3, Math.max(1, sp / 1.6)));
      } else { this.faceTo(n, hd); this.pose(n, 'stand'); }
      n.root.setPosition(n.dir.clone().mulScalar(this.H.R + this.H.ground(n.dir)));
      this.H.orient(n.root, n.dir, 0, n.fwd);
      this.H.tag('slvf-' + n.s.id, n.root.getPosition().clone().add(n.dir.clone().mulScalar(2.35)),
        `<div style="text-align:center;font:800 12px Philosopher,system-ui,sans-serif;color:#ffe2a8;text-shadow:0 1px 3px #000">${KIND_ICON(n.s)} ${esc(slvName(n.s, lang))}<div style="font-size:10.5px;opacity:.85">🚶 ${lang === 'ru' ? 'идёт за вами' : 'following you'}</div></div>`);
    }
  }

  /** Ближайший к лорду раб в загоне (для кнопки «Говорить»): null — рядом никого. */
  nearest(maxM: number): { pen: string; s: SlaveInfo } | null {
    if (!this.pens) return null;
    const hd = this.H.heroDir();
    let best: { pen: string; s: SlaveInfo } | null = null, bd = maxM;
    for (const p of this.pens) {
      if (this.arc(p.c, hd) > SLV_PEN_R + 4) continue;
      for (const n of p.npcs.values()) { const d = this.arc(n.dir, hd); if (d < bd && n.root?.enabled) { bd = d; best = { pen: p.key, s: n.s }; } }
    }
    return best;
  }
  /** Олег 20.10: раб спит (лежит) — не говорит. */
  asleep(id: string): boolean { for (const p of this.pens || []) { const n = p.npcs.get(id); if (n) return n.st === 'lie'; } return false; }
  /** Лорд у загона (внутри или у частокола) — какой. */
  penHere(): string | null {
    if (!this.pens) return null;
    const hd = this.H.heroDir();
    for (const p of this.pens) if (this.arc(p.c, hd) < SLV_PEN_R + 6) return p.key;
    return null;
  }
  /** Раб повернулся к лорду и стоит, пока с ним говорят. */
  hold(id: string): void {
    for (const p of this.pens || []) { const n = p.npcs.get(id); if (n) { if (n.st !== 'lie') { n.st = 'stand'; n.t = 25; this.pose(n, 'stand'); } this.faceTo(n, this.H.heroDir()); } }
  }

  /** Частокол — упор для лорда и мобов (кроме проёма). */
  fence(d: pc.Vec3, rad: number): boolean {
    if (!this.pens) return false;
    for (const p of this.pens) {
      const a = this.arc(p.c, d);
      if (Math.abs(a - SLV_PEN_R) > rad + 0.6) continue;
      const l = this.local(p, d);
      let ang = Math.atan2(l.z, l.x) * 180 / Math.PI - p.gateA;
      ang = ((ang + 540) % 360) - 180;
      if (Math.abs(ang) > GATE) return true;
    }
    return false;
  }

  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.H.R; }
  private local(pp: Pen, d: pc.Vec3): pc.Vec3 {
    const w = d.clone().mulScalar(this.H.R + this.H.ground(d));
    return (pp.inv ??= pp.holder.getWorldTransform().clone().invert()).transformPoint(w, V());
  }
  private at(p: Pen, x: number, z: number): pc.Vec3 {
    return p.c.clone().add(p.t1.clone().mulScalar(x / this.H.R)).add(p.t2.clone().mulScalar(z / this.H.R)).normalize();
  }

  private build(): void {
    const spots = this.H.pens();
    if (!spots) return;
    this.pens = [];
    for (const sp of spots) {
      const holder = new pc.Entity('kw-slave-pen', this.H.app);
      // локальные оси загона: x — к шатру рынка (там проём)
      const toMk = sp.mk.clone().sub(sp.c); toMk.sub(sp.c.clone().mulScalar(toMk.dot(sp.c))).normalize();
      this.H.orient(holder, sp.c, 0, toMk);
      holder.setPosition(sp.c.clone().mulScalar(this.H.R + this.H.ground(sp.c)));
      this.H.app.root.addChild(holder);
      holder.enabled = false;
      const inv = holder.getWorldTransform().clone().invert();
      const wt = holder.getWorldTransform();
      const ex = wt.getX(V()).normalize(), ez = wt.getZ(V()).normalize();
      const p: Pen = { key: sp.key, c: sp.c.clone(), holder, inv, t1: ex, t2: ez, gateA: 0, npcs: new Map() };
      const gl = inv.transformVector(toMk, V());
      p.gateA = Math.atan2(gl.z, gl.x) * 180 / Math.PI;
      holder.addChild(this.palisade(p));
      this.pens.push(p);
    }
  }

  /** Частокол: заострённые брёвна по кругу (сетка одним куском), низ каждого — на земле. */
  private palisade(p: Pen): pc.Entity {
    const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [];
    const n = Math.floor(2 * Math.PI * SLV_PEN_R / LOG_W);
    let seed = 7;
    const R = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const SIDES = 7;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      let ang = a * 180 / Math.PI - p.gateA; ang = ((ang + 540) % 360) - 180;
      const rr = R(), h = 2.5 + rr * 0.6, rad = LOG_W * 0.5 * (0.9 + R() * 0.2);
      if (Math.abs(ang) < GATE) continue;
      const gate = Math.abs(ang) < GATE + 2.2;   // столбы ворот выше и толще
      const H0 = gate ? 3.6 : h, rd = gate ? rad * 1.35 : rad;
      const x = Math.cos(a) * SLV_PEN_R, z = Math.sin(a) * SLV_PEN_R;
      const d = this.at(p, x, z);
      const wp = d.clone().mulScalar(this.H.R + this.H.ground(d));
      const y0 = p.inv!.transformPoint(wp, V()).y - 0.4;
      const tone = 0.8 + R() * 0.25, cr = 0.42 * tone, cg = 0.3 * tone, cb = 0.18 * tone;
      const base = P.length / 3;
      for (let s = 0; s < SIDES; s++) {
        const q = s / SIDES * Math.PI * 2, cx = Math.cos(q), cz = Math.sin(q);
        P.push(x + cx * rd, y0, z + cz * rd, x + cx * rd, y0 + H0, z + cz * rd);
        N.push(cx, 0, cz, cx, 0.3, cz);
        C.push(cr * 0.8, cg * 0.8, cb * 0.8, 1, cr, cg, cb, 1);
      }
      const tip = P.length / 3;
      P.push(x, y0 + H0 + rd * 2.6, z); N.push(0, 1, 0); C.push(cr * 1.15, cg * 1.15, cb * 1.1, 1);
      for (let s = 0; s < SIDES; s++) {
        const a0 = base + s * 2, a1 = base + ((s + 1) % SIDES) * 2;
        I.push(a0, a0 + 1, a1 + 1, a0, a1 + 1, a1);
        I.push(a0 + 1, tip, a1 + 1);
      }
    }
    // две поперечины (жерди) по кругу на высоте 0.7 и 1.9 м — изнутри
    for (const hy of [0.7, 1.9]) {
      const segs = 64;
      for (let s = 0; s < segs; s++) {
        const a0 = s / segs * Math.PI * 2, a1 = (s + 1) / segs * Math.PI * 2;
        let ang = (a0 + a1) / 2 * 180 / Math.PI - p.gateA; ang = ((ang + 540) % 360) - 180;
        if (Math.abs(ang) < GATE + 1) continue;
        const r = SLV_PEN_R - LOG_W * 0.7;
        const pts = [a0, a1].map((a) => { const x = Math.cos(a) * r, z = Math.sin(a) * r, d = this.at(p, x, z); return [x, p.inv!.transformPoint(d.clone().mulScalar(this.H.R + this.H.ground(d)), V()).y - 0.4 + hy, z] as const; });
        const b = P.length / 3;
        for (const [x, y, z] of pts) { P.push(x, y - 0.07, z, x, y + 0.07, z); N.push(-x / r, 0, -z / r, -x / r, 0, -z / r); C.push(0.3, 0.21, 0.12, 1, 0.34, 0.24, 0.14, 1); }
        I.push(b, b + 1, b + 3, b, b + 3, b + 2);
      }
    }
    const mesh = new pc.Mesh(this.H.app.graphicsDevice);
    mesh.setPositions(P); mesh.setNormals(N); mesh.setColors(C);
    mesh.setIndices(P.length / 3 > 65535 ? new Uint32Array(I) : I);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(1, 1, 1); mat.diffuseVertexColor = true; mat.diffuseVertexColorChannel = 'rgb';
    mat.useMetalness = false; mat.gloss = 0.12; mat.cull = pc.CULLFACE_NONE;
    mat.update();
    const e = new pc.Entity('kw-slave-palisade', this.H.app);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, mat)], castShadows: true, receiveShadows: true });
    return e;
  }

  /** Состав загонов с сервера → NPC: новые появляются, купленные исчезают. */
  private sync(): void {
    if (!this.pens) return;
    for (const p of this.pens) {
      const list = this.roster[p.key] || [];
      const ids = new Set(list.map((s) => s.id));
      for (const [id, n] of p.npcs) if (!ids.has(id)) { n.root?.destroy(); p.npcs.delete(id); }
      list.forEach((s, i) => {
        const old = p.npcs.get(s.id);
        if (old) { old.s = s; return; }
        const a = (i / Math.max(1, list.length)) * Math.PI * 2 + 0.4, r = 3 + (i % 3) * 2.2;
        const dir = this.at(p, Math.cos(a) * r, Math.sin(a) * r);
        const fwd = p.t1.clone().mulScalar(Math.cos(a + 2)).add(p.t2.clone().mulScalar(Math.sin(a + 2))).normalize();
        p.npcs.set(s.id, { s, pen: p, root: null, model: null, anim: null, key: slvKey(s), dir, fwd, goal: null, st: 'stand', t: Math.random() * 4, posed: '', spot: dir.clone() });
      });
    }
    // торговцы под шатрами
    const ids = new Set(this.trs.map((x) => x.id));
    for (const [id, n] of this.tentNpcs) if (!ids.has(id)) { n.root?.destroy(); this.tentNpcs.delete(id); }
  }

  /** Время в клипе ходьбы, где ноги вместе (стойка без отдельного клипа). Считается один раз на модель. */
  private poseOf(key: string): Pose | null {
    const c = poses.get(key);
    if (c && c !== 'busy') return c;
    if (c === 'busy') return null;
    poses.set(key, 'busy');
    const inst = this.H.model(key);
    if (!inst) { poses.delete(key); return null; }
    const m = inst.entity, an = inst.animator;
    const find = (n: string): pc.Entity | null => m.findByName(n) as pc.Entity | null;
    const L = find('LeftUpLeg'), Rr = find('RightUpLeg'), hips = find('Hips');
    const bl = L?.getLocalRotation().clone(), br = Rr?.getLocalRotation().clone();
    let tp = 0;
    if (an && L && Rr && bl && br) {
      an.play('walk', true); an.update(0, true);
      let best = 1e9;
      const ang = (a: pc.Quat, b: pc.Quat): number => Math.acos(Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w)));
      for (let i = 0, t = 0; i < 48; i++, t += 0.04) {
        const sc = ang(L.getLocalRotation(), bl) + ang(Rr.getLocalRotation(), br);
        if (sc < best) { best = sc; tp = t; }
        an.update(0.04, true);
      }
    }
    const hipY = hips ? hips.getPosition().y - m.getPosition().y : 0.95;   // в метрах, с родным масштабом GLB
    m.destroy();
    const ps: Pose = { tp, legs: [{ up: 'LeftUpLeg', low: 'LeftLeg' }, { up: 'RightUpLeg', low: 'RightLeg' }], hipY };
    poses.set(key, ps);
    return ps;
  }

  private spawn(n: Npc): void {
    const inst = this.H.model(n.key);
    if (!inst) return;
    const root = new pc.Entity('kw-slave', this.H.app);
    const sc = SCALE[n.key] || 1;
    // Олег 20.10: у GLB свой масштаб корня (worker_regular — 0.0114): не затираем его, а крутим/масштабируем обёртку
    const body = new pc.Entity('kw-slave-body', this.H.app);
    body.setLocalScale(sc, sc, sc);
    body.addChild(inst.entity);
    root.addChild(body);
    this.H.app.root.addChild(root);
    n.root = root; n.model = body; n.anim = inst.animator; n.posed = '';
  }

  /** Поза: walk — клип играет; stand — клип стоит на кадре «ноги вместе»; sit — сидит на земле, ноги вперёд; lie — лежит на спине. */
  private pose(n: Npc, st: Npc['st']): void {
    if (!n.model || !n.anim) return;
    const ps = this.poseOf(n.key);
    if (!ps) return;
    const was = n.posed;
    if (was === st) return;
    n.posed = st;
    const sc = SCALE[n.key] || 1;
    n.model.setLocalEulerAngles(0, 0, 0);
    n.model.setLocalPosition(0, 0, 0);
    n.anim.play('walk', true);
    if (st === 'walk') { n.anim.update(Math.random() * 0.8, true); return; }
    n.anim.update(ps.tp, true);
    if (st === 'lie') { n.model.setLocalEulerAngles(-90, 0, 0); n.model.setLocalPosition(0, 0.22 * sc, 0); return; }
    if (st === 'sit') {
      const m = n.model;
      const mrot = m.getRotation().clone();
      const bend = (bone: string, deg: number): void => {
        const b = m.findByName(bone) as pc.Entity | null;
        const par = b?.parent as pc.Entity | null;
        if (!b || !par) return;
        // поворот вокруг оси X модели, выраженный в системе родителя кости
        const axW = mrot.transformVector(pc.Vec3.RIGHT, V());
        const axP = par.getRotation().clone().invert().transformVector(axW, V()).normalize();
        _q.setFromAxisAngle(axP, deg);
        _q2.mul2(_q, b.getLocalRotation());
        b.setLocalRotation(_q2);
      };
      for (const l of ps.legs) { bend(l.up, -84); bend(l.low, 8); }
      bend('Spine', -6);
      m.setLocalPosition(0, -(ps.hipY - 0.13) * sc, 0);
    }
  }

  private faceTo(n: Npc, to: pc.Vec3): void {
    const f = to.clone().sub(n.dir); f.sub(n.dir.clone().mulScalar(f.dot(n.dir)));
    if (f.lengthSq() > 1e-14) n.fwd.copy(f.normalize());
  }

  /** Точка в m метрах от from в сторону to (по сфере). */
  private toward(from: pc.Vec3, to: pc.Vec3, m: number): pc.Vec3 {
    const f = to.clone().sub(from); f.sub(from.clone().mulScalar(f.dot(from)));
    if (f.lengthSq() < 1e-14) return from.clone();
    return from.clone().add(f.normalize().mulScalar(m / this.H.R)).normalize();
  }
  /** Шаг к n.goal со скоростью sp м/с; дошёл — встаёт. */
  private step(n: Npc, dt: number, sp: number): void {
    const want = n.goal!.clone().sub(n.dir); want.sub(n.dir.clone().mulScalar(want.dot(n.dir)));
    const left = want.length() * this.H.R;
    if (left < 0.35) { n.goal = null; n.st = 'stand'; n.t = Math.max(n.t, 2 + Math.random() * 4); return; }
    want.normalize();
    n.fwd.lerp(n.fwd, want, Math.min(1, dt * 4)).normalize();
    n.dir = n.dir.clone().add(n.fwd.clone().mulScalar(Math.min(left, sp * dt) / this.H.R)).normalize();
  }

  private pickGoal(n: Npc): pc.Vec3 {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * PEN_IN;
    return this.at(n.pen, Math.cos(a) * r, Math.sin(a) * r);
  }

  private think(n: Npc, night: boolean): void {
    if (night) {   // ночью все спят там, где их застала ночь
      if (n.st !== 'lie') { n.st = 'lie'; n.t = 1e9; n.goal = null; }
      return;
    }
    if (n.st === 'lie' && n.t > 1e8) n.t = Math.random() * 3;   // утро — встают
    if (n.t > 0) return;
    const r = Math.random();
    if (n.st === 'walk') {
      if (r < 0.45) { n.st = 'stand'; n.t = 3 + Math.random() * 7; }
      else if (r < 0.8) { n.st = 'sit'; n.t = 14 + Math.random() * 26; }
      else if (r < 0.9) { n.st = 'lie'; n.t = 18 + Math.random() * 30; }
      else { n.goal = this.pickGoal(n); n.t = 30; }
    } else { n.st = 'walk'; n.goal = this.pickGoal(n); n.t = 30; }
  }

  update(dt: number): void {
    if (this.destroyed) return;
    { const h0 = this.H.heroDir(); if (this.lastHd && dt > 0) this.heroV += (Math.min(30, this.arc(this.lastHd, h0) / dt) - this.heroV) * Math.min(1, dt * 4); this.lastHd = h0.clone(); }
    this.updateFollow(dt);
    this.updateGuild(dt);
    if (!this.pens) { this.build(); if (this.pens) this.sync(); return; }
    const hd = this.H.heroDir(), hidden = this.H.hidden(), lang = this.H.lang();
    let nearAny = false;
    for (const p of this.pens) {
      const dist = this.arc(p.c, hd);
      if (dist < NEAR_LOAD) nearAny = true;
      const show = !hidden && dist < NEAR_SHOW;
      if (p.holder.enabled !== show) p.holder.enabled = show;
      const night = this.H.nightAt(p.c);
      for (const n of p.npcs.values()) {
        if (!show) { if (n.root) n.root.enabled = false; continue; }
        if (!n.root) { if (this.ready.has(n.key)) this.spawn(n); if (!n.root) continue; }
        n.root.enabled = true;
        n.t -= dt;
        if (n.t <= 0 || night || (n.st === 'lie' && n.t > 1e8)) this.think(n, night);
        const ndist = this.arc(n.dir, hd);
        if (n.st === 'walk' && n.goal) {
          const want = n.goal.clone().sub(n.dir); want.sub(n.dir.clone().mulScalar(want.dot(n.dir)));
          if (want.length() * this.H.R < 0.4) { n.goal = null; n.t = 0; }
          else {
            want.normalize();
            n.fwd.lerp(n.fwd, want, Math.min(1, dt * 3)).normalize();
            n.dir = n.dir.clone().add(n.fwd.clone().mulScalar(WALK * dt / this.H.R)).normalize();
            const l = this.local(p, n.dir);
            if (Math.hypot(l.x, l.z) > PEN_IN + 0.5) { n.goal = this.pickGoal(n); }
          }
        } else if (n.st === 'stand' && ndist < 6) this.faceTo(n, hd);
        this.pose(n, n.st);
        n.root.setPosition(n.dir.clone().mulScalar(this.H.R + this.H.ground(n.dir)));
        this.H.orient(n.root, n.dir, 0, n.fwd);
        if (n.st === 'walk' && ndist < NEAR_ANIM) n.anim?.update(dt);
        if (ndist < NEAR_TAG) {
          const up = n.dir.clone().mulScalar(n.st === 'lie' ? 0.9 : n.st === 'sit' ? 1.6 : 2.35);
          const zz = n.st === 'lie' ? ' 💤' : '';
          this.H.tag('slv-' + n.s.id, n.root.getPosition().clone().add(up),
            `<div style="text-align:center;font:800 12px Philosopher,system-ui,sans-serif;color:#ffe2a8;text-shadow:0 1px 3px #000">${KIND_ICON(n.s)} ${esc(slvName(n.s, lang))}${zz}</div>`);
        }
      }
    }
    this.updateTents(hd, hidden, lang, dt);
    if (nearAny && !this.loadAsked) {
      this.loadAsked = true;
      const keys = Array.from(new Set(Object.values(SLV_MODEL)));
      for (const k of keys) void this.H.ensure([k]).then(() => { if (this.H.model(k)) { this.poseOf(k); this.ready.add(k); } }).catch(() => undefined);
    }
  }

  /** Торговцы, назначенные на рынок: стоят под шатром полукругом у центра, над головой имя и чей. */
  private updateTents(hd: pc.Vec3, hidden: boolean, lang: string, dt: number): void {
    const tents = this.H.tents();
    if (!tents || !this.trs.length) return;
    const per = new Map<string, number>();
    // Олег 10.11: к стоящему у шатра лорду подходит ближайший торговец (один), остальные живут своей жизнью
    let buyer: string | null = null, bd = 9;
    if (this.heroV < 1.5) for (const [id, x] of this.tentNpcs) { if (!x.root?.enabled) continue; const d = this.arc(x.spot, hd); if (d < bd) { bd = d; buyer = id; } }
    for (const tr of this.trs) {
      const tent = tents.find((x) => x.key === tr.m);
      if (!tent) continue;
      const i = per.get(tr.m) || 0; per.set(tr.m, i + 1);
      if (i >= 6) continue;
      let n = this.tentNpcs.get(tr.id);
      const dist = this.arc(tent.dir, hd);
      // Олег 29.10: место по текущему номеру в списке, иначе новый торговец встаёт в того, кто пришёл раньше
      const slot = () => {
        const [t1, t2] = basis(tent.dir);
        const a = i * 1.05 + 0.3, r = 2.4 / this.H.R;
        const dir = tent.dir.clone().add(t1.clone().mulScalar(Math.cos(a) * r)).add(t2.clone().mulScalar(Math.sin(a) * r)).normalize();
        return { dir, fwd: dir.clone().sub(tent.dir).normalize() };
      };
      if (!n) {
        if (dist > NEAR_SHOW) continue;
        const s: SlaveInfo = { id: tr.id, k: tr.k === 'trader_w' ? 'trader_w' : 'trader', t: 0, nm: tr.nm, ne: tr.ne, p: 0 };
        const { dir, fwd } = slot();
        n = { s, pen: null as unknown as Pen, root: null, model: null, anim: null, key: slvKey(s), dir, fwd, goal: null, st: 'stand', t: 1e9, posed: '', spot: dir };
        this.tentNpcs.set(tr.id, n);
        this.tentSlot.set(tr.id, i);
      } else if (this.tentSlot.get(tr.id) !== i) {
        const { dir, fwd } = slot();
        n.dir = dir; n.fwd = fwd; n.spot = dir;
        this.tentSlot.set(tr.id, i);
      }
      const show = !hidden && dist < NEAR_SHOW;
      if (!n.root) { if (!show || !this.ready.has(n.key)) { if (show && !this.loadAsked) { this.loadAsked = true; for (const k of new Set(Object.values(SLV_MODEL))) void this.H.ensure([k]).then(() => { if (this.H.model(k)) { this.poseOf(k); this.ready.add(k); } }).catch(() => undefined); } continue; } this.spawn(n); }
      if (!n.root) continue;
      n.root.enabled = show;
      if (!show) continue;
      // Олег 10.11: не кукла — бродит у своего места, оглядывается, присаживается; к покупателю подходит и смотрит на него
      if (n.t > 1e8) n.t = Math.random() * 4;
      n.t -= dt;
      const ndist = this.arc(n.dir, hd);
      if (buyer === tr.id) {
        if (ndist > 2.5) { n.st = 'walk'; n.goal = this.toward(hd, n.dir, 1.8); n.t = 3; }
        else { if (n.st !== 'stand') { n.st = 'stand'; n.goal = null; } n.t = Math.max(n.t, 2); this.faceTo(n, hd); }
      } else if (n.t <= 0) {
        const r = Math.random();
        if (r < 0.45) { n.st = 'walk'; n.goal = this.gOff(n.spot, Math.random() * Math.PI * 2, Math.random() * 2.4); n.t = 20; }
        else if (r < 0.8) { n.st = 'stand'; n.goal = null; n.t = 3 + Math.random() * 7; this.faceTo(n, this.gOff(n.dir, Math.random() * Math.PI * 2, 3)); }
        else { n.st = 'sit'; n.goal = null; n.t = 8 + Math.random() * 12; }
      }
      if (n.st === 'walk' && n.goal) this.step(n, dt, 1.1);
      else if (n.st === 'stand' && ndist < 6) this.faceTo(n, hd);
      this.pose(n, n.st);
      n.root.setPosition(n.dir.clone().mulScalar(this.H.R + this.H.ground(n.dir)));
      this.H.orient(n.root, n.dir, 0, n.fwd);
      if (n.st === 'walk' && ndist < NEAR_ANIM) n.anim?.update(dt);
      if (ndist < NEAR_TAG) this.H.tag('slvt-' + tr.id, n.root.getPosition().clone().add(n.dir.clone().mulScalar(n.st === 'sit' ? 1.6 : 2.35)),
        `<div style="text-align:center;font:800 12px Philosopher,system-ui,sans-serif;color:#ffe2a8;text-shadow:0 1px 3px #000">${KIND_ICON(n.s)} ${esc(slvName(n.s, lang))}<div style="font-size:10.5px;opacity:.85">${esc(tr.o)}</div></div>`);
    }
  }

  // ── Олег 20.10: Купеческая гильдия — по 2 Торговца и 2 Торговки от игры у рынка каждого материка (сервер — mp-server/guild.mjs).
  // Ходят вокруг шатра и у склада гильдии, останавливаются у лордов. Дрон 21.10: гильдия работает круглые сутки, ночью не спят.
  private gInfo: GuildInfo[] = [];
  private gNpcs = new Map<string, GNpc>();
  setGuild(list: GuildInfo[]): void {
    this.gInfo = list || [];
    const ids = new Set(this.gInfo.map((x) => x.id));
    for (const [id, n] of this.gNpcs) if (!ids.has(id)) { n.root?.destroy(); this.gNpcs.delete(id); } else n.s = this.gInfo.find((x) => x.id === id)!;
  }
  /** Ближайший к лорду купец гильдии (не спит на складе): для кнопки «💬 имя». */
  nearestGuild(maxM: number): GuildInfo | null {
    const hd = this.H.heroDir();
    let best: GuildInfo | null = null, bd = maxM;
    for (const n of this.gNpcs.values()) { if (n.inside || !n.root?.enabled) continue; const d = this.arc(n.dir, hd); if (d < bd) { bd = d; best = n.s; } }
    return best;
  }
  guildAsleep(id: string): boolean { const n = this.gNpcs.get(id); return !n || n.inside; }
  holdGuild(id: string): void { const n = this.gNpcs.get(id); if (n && !n.inside) { n.st = 'stand'; n.t = 25; n.goal = null; this.pose(n as unknown as Npc, 'stand'); this.faceTo(n as unknown as Npc, this.H.heroDir()); } }
  private gOff(c: pc.Vec3, a: number, m: number): pc.Vec3 {
    const [t1, t2] = basis(c), r = m / this.H.R;
    return c.clone().add(t1.clone().mulScalar(Math.cos(a) * r)).add(t2.clone().mulScalar(Math.sin(a) * r)).normalize();
  }
  private gGoal(g: { mk: pc.Vec3; door: pc.Vec3 }): pc.Vec3 {
    for (let i = 0; i < 8; i++) {
      const c = Math.random() < 0.25 ? this.gOff(g.door, Math.random() * Math.PI * 2, 1.5 + Math.random() * 3) : this.gOff(g.mk, Math.random() * Math.PI * 2, 10 + Math.random() * 9);
      if (this.H.land(c)) return c;
    }
    return g.door.clone();
  }
  private updateGuild(dt: number): void {
    const gs = this.H.guilds();
    if (!gs || !this.gInfo.length) return;
    const hd = this.H.heroDir(), hidden = this.H.hidden(), lang = this.H.lang();
    // Олег 10.11: к стоящему лорду подходит ближайший купец гильдии
    let buyer: string | null = null, bd = 12;
    if (this.heroV < 1.5) for (const [id, x] of this.gNpcs) { if (x.inside || !x.root?.enabled) continue; const d = this.arc(x.dir, hd); if (d < bd) { bd = d; buyer = id; } }
    for (const s of this.gInfo) {
      const g = gs.find((x) => x.key === s.m);
      if (!g) continue;
      const night = false, show = !hidden && this.arc(g.mk, hd) < NEAR_SHOW;
      let n = this.gNpcs.get(s.id);
      if (!n) {
        if (!show) continue;
        const dir = night ? g.door.clone() : this.gOff(g.mk, Math.random() * Math.PI * 2, 10 + Math.random() * 8);
        n = { s, m: s.m, root: null, model: null, anim: null, key: SLV_MODEL[s.k] || 'slave-trader', dir, fwd: basis(dir)[0], goal: null, st: 'stand', t: Math.random() * 5, posed: '', inside: night };
        this.gNpcs.set(s.id, n);
      }
      if (!n.root) { if (!show) continue; if (!this.ready.has(n.key)) { this.askLoad(); continue; } this.spawn(n as unknown as Npc); if (!n.root) continue; }
      if (night && !n.inside && n.goal !== g.door) { n.goal = g.door; n.st = 'walk'; n.t = 60; }   // вечер — на склад спать
      if (!night && n.inside) { n.inside = false; n.dir = g.door.clone(); n.goal = this.gGoal(g); n.st = 'walk'; n.t = 40; }   // утро — выходят
      const vis = show && !n.inside;
      if (n.root.enabled !== vis) n.root.enabled = vis;
      if (!vis) continue;
      n.t -= dt;
      const ndist = this.arc(n.dir, hd);
      if (buyer === s.id) {
        if (ndist > 2.8) { n.st = 'walk'; n.goal = this.toward(hd, n.dir, 2); n.t = 3; }
        else { if (n.st === 'walk') { n.st = 'stand'; n.goal = null; } n.t = Math.max(n.t, 2); }
      } else if (n.t <= 0 && !night) {
        if (n.st === 'walk') { n.st = 'stand'; n.t = 4 + Math.random() * 12; n.goal = null; }
        else if (n.st === 'stand' && Math.random() < 0.3) { n.st = 'sit'; n.t = 8 + Math.random() * 14; n.goal = null; }   // Олег 10.11: присел отдохнуть
        else { n.st = 'walk'; n.goal = this.gGoal(g); n.t = 40; }
      }
      if (n.st === 'walk' && n.goal) {
        const want = n.goal.clone().sub(n.dir); want.sub(n.dir.clone().mulScalar(want.dot(n.dir)));
        if (want.length() * this.H.R < 0.5) {
          if (n.goal === g.door && night) { n.inside = true; n.root.enabled = false; continue; }
          n.goal = null; n.st = 'stand'; n.t = 3 + Math.random() * 8;
        } else {
          want.normalize();
          n.fwd.lerp(n.fwd, want, Math.min(1, dt * 3)).normalize();
          n.dir = n.dir.clone().add(n.fwd.clone().mulScalar(1.05 * dt / this.H.R)).normalize();
        }
      } else if (n.st === 'stand' && ndist < 7) this.faceTo(n as unknown as Npc, hd);
      this.pose(n as unknown as Npc, n.st);
      n.root.setPosition(n.dir.clone().mulScalar(this.H.R + this.H.ground(n.dir)));
      this.H.orient(n.root, n.dir, 0, n.fwd);
      if (n.st === 'walk' && ndist < NEAR_ANIM) n.anim?.update(dt);
      if (ndist < NEAR_TAG) this.H.tag('gld-' + s.id, n.root.getPosition().clone().add(n.dir.clone().mulScalar(n.st === 'sit' ? 1.6 : 2.35)),
        `<div style="text-align:center;font:800 12px Philosopher,system-ui,sans-serif;color:#ffe2a8;text-shadow:0 1px 3px #000">${KIND_ICON({ k: s.k, t: 0 })} ${esc(slvName(s, lang))}<div style="font-size:10.5px;opacity:.85">🏛 ${lang === 'ru' ? (s.k === 'trader_w' ? 'Торговка гильдии' : 'Торговец гильдии') : 'Guild merchant'}</div></div>`);
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const p of this.pens || []) { try { p.holder.destroy(); } catch { /* */ } for (const n of p.npcs.values()) n.root?.destroy(); }
    for (const n of this.tentNpcs.values()) n.root?.destroy();
    for (const n of this.follow.values()) n.root?.destroy();
    for (const n of this.gNpcs.values()) n.root?.destroy();
    this.gNpcs.clear();
    this.pens = null; this.tentNpcs.clear(); this.follow.clear();
  }
}

function basis(c: pc.Vec3): [pc.Vec3, pc.Vec3] {
  let t1 = new pc.Vec3(0, 1, 0).sub(c.clone().mulScalar(c.y));
  if (t1.lengthSq() < 1e-4) t1 = new pc.Vec3(1, 0, 0).sub(c.clone().mulScalar(c.x));
  t1.normalize();
  return [t1, new pc.Vec3().cross(c, t1).normalize()];
}
const esc = (v: string): string => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

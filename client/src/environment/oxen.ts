// Волы (Олег 21.10): Meshy «Mighty Bull» (Uj2mLQ — модель Олега, ригнутая, 48 костей без клипов) → planet_ox.glb
// (17 тыс. треугольников, текстура 1024 webp). Днём стада пасутся на лугах всех материков, кроме Кагуна; к ночи волы
// уходят ближе к жилью (поместья лордов) и ложатся спать, как КРС: на грудь, ноги поджаты под себя, голова повёрнута
// к боку. Утром встают и идут обратно на луг. Дикие волы одинаковы у всех (раскладка детерминирована).
// Ночью у спящего вола лорд строит загон (дерево, железо, солома), неделю игровых суток кормит и объезжает «родео» —
// вол становится домашним и тянет повозку 3 ур. Свой вол, загон и прогресс — у каждого лорда свои (kingdom-world, surv:kw-ox-v1).
// Шаг, пастьба, сон и брыкание — процедурные, по костям (OxRig ниже).
// Олег 22.10: в каждом стаде ещё коровы (Meshy Dk4PuN «Brown Dairy Cow», ригнутая) → planet_cow.glb. Те же повадки:
// пасутся с волами, к ночи уходят к жилью своего стада и спят рядом с волом. Коров не приручают (загон — только для вола).
import * as pc from 'playcanvas';
import { Q_LEVEL } from './quality';

export const OX_URL = 'assets/models/planet_ox.glb';
const FENCE_URL = 'assets/models/planet_fence.glb';   // 1.9 по X, низ y=0
const HAY_URL = 'assets/models/planet_hay.glb';
export const OX_SC = 1.15;                 // модель 1.7 (с рогами) → в холке ~1.45 м, длина ~2.8 м
export const OX_HALF = 1.22 * OX_SC;       // от центра до крупа
const LIE_DROP = 0.6;                      // лёжа корпус опускается (ед. модели)
export const PEN_R = 3.6;                  // радиус загона, м
const PEN_SEG = 12;
const HERD_N = 3;                          // волов в стаде (стад на материк — OX_HERDS в kingdom-world)
export const COW_URL = 'assets/models/planet_cow.glb';
const COW_N = 2;                           // коров в стаде (номера после всех волов — номера волов не сдвигаются)
const COW_SC = 1.0;                        // модель 1.7 (с ушами) → корова чуть меньше вола
const COW_YAW = 66.5;                      // скелет коровы стоит наискось: поворот модели мордой к +Z
const HERD_R = 22;                         // м — разброс пастьбы вокруг середины стада
const WALK_V = 1.1, HOME_V = 1.7;          // м/с
const ACT_R = 320;                         // дальше от лорда не считаем — стоят по расписанию
const SHOW_R = [140, 170, 200, 220][Q_LEVEL] ?? 170;
const POOL = [3, 4, 6, 6][Q_LEVEL] ?? 4;
const NIGHT_AHEAD = 20 * 60e3;             // за 20 мин до ночи уходят к жилью
const BED_FROM_HOME = [45, 55, 65, 80];    // м от поместья в сторону луга
// Олег 29.10: родео — не ◀ ▶, а метки по экрану: тапнуть каждую за RODEO_WIN с, всего RODEO_N; RODEO_LIVES промаха — сброшен
export const RODEO_N = 20, RODEO_LIVES = 3;
const RODEO_WIN = 1.0;

export interface OxHost {
  app: pc.AppBase; R: number;
  heroDir(): pc.Vec3;
  /** Карта, пещера, дом — волов не рисуем. */
  hidden(): boolean;
  nightAt(d: pc.Vec3, ms?: number): boolean;
  ground(d: pc.Vec3): number;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  tag(key: string, p: pc.Vec3, html: string): void;
  /** Середины стад (детерминированно, без Кагуна). */
  herds(): pc.Vec3[];
  /** Жильё: поместья лордов (направления). */
  homes(): pc.Vec3[];
  free(d: pc.Vec3): boolean;
  /** Дикий вол i стал своим (Олег 11.11 (3): своих до четырёх): он из стада пропадает. */
  mine(i: number): boolean;
  riding(): boolean;
  txt(k: string, v?: Record<string, string>): string;
}

type Mode = 'graze' | 'walk' | 'bed' | 'lie';
interface Ox {
  i: number; home: pc.Vec3; t1: pc.Vec3; t2: pc.Vec3; seed: number; rnd: () => number;
  dir: pc.Vec3; fwd: pc.Vec3; mode: Mode; to: pc.Vec3 | null; t: number; lie: number; graze: number; spd: number;
  bed: pc.Vec3 | null; slot: number; live: boolean; cow: boolean; h: number;
}
interface Slot { holder: pc.Entity; pivot: pc.Entity; model: pc.Entity; rig: OxRig; owner: number; cow: boolean }
type PenView = { root: pc.Entity; segs: pc.Entity[]; hay: pc.Entity | null; key: string; gard: pc.Entity; crops: pc.Entity[]; gk: string };
/** Модель, ходьба и загон одного своего вола. */
interface OwnView { e: { holder: pc.Entity; pivot: pc.Entity; model: pc.Entity; rig: OxRig } | null; S: { lie: number; graze: number; spd: number; to: pc.Vec3 | null; t: number }; pen: PenView | null }
/** Свой вол: режим и место хранит kingdom-world, здесь он ходит и рисуется. */
export interface OwnOx {
  i: number; mode: 'pen' | 'lead' | 'hit' | 'stay'; dir: pc.Vec3; fwd: pc.Vec3;
  pen: pc.Vec3 | null; penF: pc.Vec3 | null; build: number; hay: boolean; tame: boolean; at: pc.Vec3;
  /** Олег 11.11: огород (вне Солярии) — сено на сутки; с 11.11 (2) он у королевских месторождений, gardAt — где. */
  garden?: boolean; gardAt?: pc.Vec3 | null; hayBag?: boolean;
}

const rng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};

export class Oxen {
  private list: Ox[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private loading = false;
  private cres: pc.ContainerResource | null = null;
  private cloading = false;
  private destroyed = false;
  private scanT = 0;
  private T = 0;
  // свои волы (Олег 11.11 (3): до четырёх, у каждого свой загон); own — тот, с кем лорд сейчас (родео, седло)
  own: OwnOx | null = null;
  owns: OwnOx[] = [];
  private ownV = new Map<number, OwnView>();
  // родео
  private rodeo: {
    t: number; n: number; miss: number; gap: number; mark: { el: HTMLElement; ring: HTMLElement; age: number } | null; last: [number, number];
    hop: number; jolt: number; js: number; end: (ok: boolean) => void; el: HTMLElement; txt: HTMLElement; yaw: number;
  } | null = null;

  constructor(private H: OxHost) {
    const herds = H.herds();
    let i = 0;
    for (let h = 0; h < herds.length; h++) {
      const c = herds[h]!.clone().normalize();
      const t1 = new pc.Vec3().cross(c, Math.abs(c.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize();
      const t2 = new pc.Vec3().cross(c, t1).normalize();
      for (let k = 0; k < HERD_N; k++, i++) {
        const seed = Math.imul(i + 11, 0x9e3779b1) >>> 0, rnd = rng(seed);
        const o: Ox = { i, home: c, t1, t2, seed, rnd, dir: c.clone(), fwd: t1.clone(), mode: 'graze', to: null, t: 0, lie: 0, graze: 0, spd: 0, bed: null, slot: -1, live: false, cow: false, h };
        o.dir = this.around(o, 3 + rnd() * HERD_R * 0.7);
        this.list.push(o);
      }
    }
    for (let h = 0; h < herds.length; h++) {   // коровы — после всех волов
      const ox = this.list[h * HERD_N]!;
      for (let k = 0; k < COW_N; k++, i++) {
        const seed = Math.imul(i + 11, 0x9e3779b1) >>> 0, rnd = rng(seed);
        const o: Ox = { i, home: ox.home, t1: ox.t1, t2: ox.t2, seed, rnd, dir: ox.home.clone(), fwd: ox.t1.clone(), mode: 'graze', to: null, t: 0, lie: 0, graze: 0, spd: 0, bed: null, slot: -1, live: false, cow: true, h };
        o.dir = this.around(o, 3 + rnd() * HERD_R * 0.7);
        this.list.push(o);
      }
    }
  }
  /** Сколько волов на планете (для журнала). */
  count(): number { return this.list.filter((o) => !o.cow).length; }
  /** Олег 22.10: середины лугов (значки на карте). */
  herds(): pc.Vec3[] { return this.H.herds(); }

  private R(): number { return this.H.R; }
  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.R(); }
  private off(c: pc.Vec3, t1: pc.Vec3, t2: pc.Vec3, a: number, dist: number): pc.Vec3 {
    const g = dist / this.R();
    return c.clone().mulScalar(Math.cos(g)).add(t1.clone().mulScalar(Math.cos(a) * Math.sin(g))).add(t2.clone().mulScalar(Math.sin(a) * Math.sin(g))).normalize();
  }
  private basis(c: pc.Vec3): [pc.Vec3, pc.Vec3] {
    const t1 = new pc.Vec3().cross(c, Math.abs(c.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize();
    return [t1, new pc.Vec3().cross(c, t1).normalize()];
  }
  private around(o: Ox, dist: number): pc.Vec3 { return this.off(o.home, o.t1, o.t2, o.rnd() * Math.PI * 2, dist); }
  private sleepy(o: Ox, now: number): boolean { return this.H.nightAt(o.home, now) || this.H.nightAt(o.home, now + NIGHT_AHEAD); }
  /** Олег 21.10 (2): по одному волу на хозяйство. Волы по порядку номеров занимают ближайшее свободное поместье в 280 м
   *  от своего луга; кому не хватило — спит на лугу. Зависит только от набора поместий, у всех игроков одинаково. */
  private homeOf(o: Ox): pc.Vec3 | null {
    if (o.cow) {   // корова идёт к жилью своего стада (к поместью одного из его волов)
      for (let k = 0; k < HERD_N; k++) { const x = this.list[o.h * HERD_N + k]; const hm = x ? this.homeOf(x) : null; if (hm) return hm; }
      return null;
    }
    const homes = this.H.homes(), taken = new Set<pc.Vec3>();
    for (const x of this.list) {
      if (x.cow) break;
      let best: pc.Vec3 | null = null, bd = 280;
      for (const h of homes) { if (taken.has(h)) continue; const d = this.arc(h, x.home); if (d < bd) { bd = d; best = h; } }
      if (x === o) return best;
      if (best) taken.add(best);
    }
    return null;
  }
  /** Где вол спит этой ночью: у своего поместья (со стороны луга), иначе на своём лугу. Детерминированно. */
  private bedOf(o: Ox): pc.Vec3 {
    if (o.bed) return o.bed;
    const best = this.homeOf(o);
    const k = o.i % HERD_N, a = (o.seed % 628) / 100 + k * 2.1;
    if (best) {
      const [h1, h2] = this.basis(best);
      const to = o.home.clone().sub(best.clone().mulScalar(o.home.dot(best)));
      // корова ложится рядом с волом, чуть в стороне (~6–12 м)
      const ang = (to.lengthSq() > 1e-10 ? Math.atan2(to.dot(h2), to.dot(h1)) : 0) + (o.cow ? (k % 2 ? -1 : 1) * (0.11 + 0.1 * Math.floor(k / 2)) : 0);
      for (const r of BED_FROM_HOME) {
        const d = this.off(best, h1, h2, ang, r);
        if (this.H.free(d)) { o.bed = d; return d; }
      }
    }
    o.bed = this.off(o.home, o.t1, o.t2, a, 4 + k * 3);
    return o.bed;
  }
  /** Лорд рядом со спящим диким волом: какой (для вопроса «Построить загон?»). */
  sleeperNear(at: pc.Vec3, r: number): { i: number; dir: pc.Vec3; fwd: pc.Vec3 } | null {
    for (const o of this.list) {
      if (!o.live || o.cow || this.H.mine(o.i) || o.mode !== 'lie' || o.lie < 0.9) continue;
      if (this.arc(o.dir, at) < r) return { i: o.i, dir: o.dir.clone(), fwd: o.fwd.clone() };
    }
    return null;
  }
  /** Дикий вол i ещё спит на месте (стройку загона можно продолжать). */
  asleep(i: number): boolean { const o = this.list[i]; return !!o && o.live && o.mode === 'lie'; }

  private move(dir: pc.Vec3, fwd: pc.Vec3, to: pc.Vec3, step: number): { dir: pc.Vec3; fwd: pc.Vec3; left: number } {
    const v = to.clone().sub(dir.clone().mulScalar(to.dot(dir)));
    const left = this.arc(dir, to);
    if (left < 1e-3 || v.lengthSq() < 1e-12) return { dir, fwd, left: 0 };
    v.normalize();
    const st = Math.min(step, left), g = st / this.R();
    const nd = dir.clone().mulScalar(Math.cos(g)).add(v.clone().mulScalar(Math.sin(g))).normalize();
    // поворот плавно
    const nf = fwd.clone().lerp(fwd, v, 0.15);
    nf.sub(nd.clone().mulScalar(nf.dot(nd)));
    return { dir: nd, fwd: nf.lengthSq() > 1e-8 ? nf.normalize() : v, left: left - st };
  }

  private step(o: Ox, dt: number, now: number): void {
    const sleepy = this.sleepy(o, now);
    if (!o.live) {   // вошёл в зону лорда — встаёт по расписанию
      o.live = true;
      if (sleepy) { o.dir = this.bedOf(o).clone(); o.mode = 'lie'; o.lie = 1; }
      else { o.bed = null; o.dir = this.around(o, 3 + o.rnd() * HERD_R * 0.8); o.mode = 'graze'; o.lie = 0; o.t = 2 + o.rnd() * 8; }
      o.fwd = this.basis(o.dir)[o.i % 2]!.clone();
      return;
    }
    o.spd = 0;
    if (sleepy) {
      if (o.mode !== 'lie') {
        o.mode = 'bed'; o.graze = Math.max(0, o.graze - dt * 2);
        const r = this.move(o.dir, o.fwd, this.bedOf(o), HOME_V * dt);
        o.dir = r.dir; o.fwd = r.fwd; o.spd = HOME_V;
        if (r.left < 0.3) { o.mode = 'lie'; o.spd = 0; }
      }
      if (o.mode === 'lie') o.lie = Math.min(1, o.lie + dt / 2.5);
      return;
    }
    if (o.mode === 'lie' || o.lie > 0) {   // утро: встаёт
      o.lie = Math.max(0, o.lie - dt / 2);
      if (o.lie > 0) return;
      o.mode = 'graze'; o.t = 3 + o.rnd() * 5; o.bed = null;
    }
    if (o.mode === 'bed') { o.mode = 'walk'; o.to = this.around(o, o.rnd() * HERD_R); }
    if (o.mode === 'graze') {
      o.graze = Math.min(1, o.graze + dt * 1.2);
      if ((o.t -= dt) <= 0) {
        o.mode = 'walk';
        const far = this.arc(o.dir, o.home) > HERD_R;
        o.to = far ? this.around(o, o.rnd() * HERD_R * 0.6) : (() => { const [a, b] = this.basis(o.dir); return this.off(o.dir, a, b, o.rnd() * Math.PI * 2, 4 + o.rnd() * 9); })();
      }
      return;
    }
    // walk
    o.graze = Math.max(0, o.graze - dt * 2);
    if (o.graze > 0.3 || !o.to) return;
    const r = this.move(o.dir, o.fwd, o.to, WALK_V * dt);
    o.dir = r.dir; o.fwd = r.fwd; o.spd = WALK_V;
    if (r.left < 0.3) { o.mode = 'graze'; o.t = 6 + o.rnd() * 14; o.to = null; }
  }

  private ensureRes(): void {
    if (this.res || this.loading) return;
    this.loading = true;
    void this.H.loadGlb(OX_URL).then((r) => { this.res = r; if (!r) this.loading = false; });
  }
  private ensureCow(): void {
    if (this.cres || this.cloading) return;
    this.cloading = true;
    void this.H.loadGlb(COW_URL).then((r) => { this.cres = r; if (!r) this.cloading = false; });
  }
  private makeOx(name: string, cow = false): { holder: pc.Entity; pivot: pc.Entity; model: pc.Entity; rig: OxRig } | null {
    const res = cow ? this.cres : this.res;
    if (!res) return null;
    const holder = new pc.Entity(name, this.H.app), pivot = new pc.Entity('pivot', this.H.app);
    holder.addChild(pivot);
    const model = res.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
    const sc = cow ? COW_SC : OX_SC;
    model.setLocalScale(sc, sc, sc);
    if (cow) model.setLocalEulerAngles(0, COW_YAW, 0);
    pivot.addChild(model);
    this.H.app.root.addChild(holder);
    holder.enabled = false;
    return { holder, pivot, model, rig: new OxRig(model, cow ? COW_RIG : OX_RIG) };
  }

  update(dt: number): void {
    if (this.destroyed) return;
    dt = Math.min(dt, 0.1);
    this.T += dt;
    const H = this.H, hd = H.heroDir(), now = Date.now(), hidden = H.hidden(), mine = (i: number): boolean => H.mine(i);
    const actCos = Math.cos(ACT_R / this.R());
    for (const o of this.list) {
      if (o.dir.dot(hd) < actCos && o.home.dot(hd) < actCos) { o.live = false; continue; }
      this.step(o, dt, now);
    }
    this.ensureRes(); this.ensureCow();
    if (!this.res) return;
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 0.5;
      const showCos = Math.cos(SHOW_R / this.R());
      for (const cow of [false, true]) {   // у волов и коров свои пулы моделей
        if (cow && !this.cres) continue;
        while (this.pool.filter((s) => s.cow === cow).length < POOL) { const s = this.makeOx(cow ? 'kw-cow' : 'kw-ox', cow); if (!s) break; this.pool.push({ ...s, owner: -1, cow }); }
        const near = hidden ? [] : this.list.filter((o) => o.cow === cow && o.live && !mine(o.i) && o.dir.dot(hd) > showCos).sort((a, b) => b.dir.dot(hd) - a.dir.dot(hd)).slice(0, POOL);
        const keep = new Set(near.map((o) => o.i));
        for (const s of this.pool) if (s.cow === cow && s.owner >= 0 && !keep.has(s.owner)) { const o = this.list[s.owner]; if (o) o.slot = -1; s.owner = -1; s.holder.enabled = false; }
        for (const o of near) {
          if (o.slot >= 0) continue;
          const k = this.pool.findIndex((s) => s.cow === cow && s.owner < 0);
          if (k < 0) break;
          this.pool[k]!.owner = o.i; o.slot = k;
        }
      }
    }
    for (const s of this.pool) {
      if (s.owner < 0) continue;
      const o = this.list[s.owner]!;
      s.holder.enabled = !hidden && !mine(o.i);
      if (!s.holder.enabled) continue;
      this.place(s, o.dir, o.fwd, o.lie, 0, 0, o.cow ? COW_SC : OX_SC);
      s.rig.update(dt, { walk: o.spd > 0 ? 1 : 0, hz: o.spd * 0.85, graze: o.graze, lie: o.lie, sleep: o.mode === 'lie' ? o.lie : 0, buck: 0 });
      if (o.mode === 'lie' && o.lie >= 0.9 && this.arc(o.dir, hd) < 14) H.tag('ox' + o.i, o.dir.clone().mulScalar(this.R() + H.ground(o.dir) + 1.6), `<div style="font:800 12px Philosopher,system-ui,sans-serif;color:#e8f1ff;text-align:center;text-shadow:0 1px 3px #000">${o.cow ? '🐄' : `🐂 ${H.txt('k.ox_sleep')}`} 💤</div>`);
    }
    this.ownFrame(dt, hidden);
  }
  private place(s: { holder: pc.Entity; pivot: pc.Entity }, dir: pc.Vec3, fwd: pc.Vec3, lie: number, pitch = 0, roll = 0, sc = OX_SC, lift = 0): void {
    s.holder.setPosition(dir.clone().mulScalar(this.R() + this.H.ground(dir) + lift));
    this.H.orient(s.holder, dir, 0, fwd);
    s.pivot.setLocalPosition(0, -LIE_DROP * sc * lie, 0);
    s.pivot.setLocalEulerAngles(pitch, 0, roll + 4 * lie);
  }

  // ── свой вол ──
  private ownFrame(dt: number, hidden: boolean): void {
    const seen = new Set<number>();
    let li = 0;
    for (const o of this.owns) {
      if (seen.has(o.i)) continue;
      seen.add(o.i);
      let v = this.ownV.get(o.i);
      if (!v) { v = { e: null, S: { lie: 0, graze: 0, spd: 0, to: null, t: 0 }, pen: null }; this.ownV.set(o.i, v); }
      this.ownOne(o, v, dt, hidden, o.mode === 'lead' ? li++ : 0);
    }
    for (const [i, v] of this.ownV) if (!seen.has(i)) { this.ownDrop(v); this.ownV.delete(i); }
  }
  private ownDrop(v: OwnView): void {
    try { v.e?.holder.destroy(); v.pen?.root.destroy(); v.pen?.gard.destroy(); } catch { /* */ }
    v.e = null; v.pen = null;
  }
  /** Один свой вол; li — номер среди идущих за лордом (идут цепочкой, а не в одной точке). */
  private ownOne(o: OwnOx, v: OwnView, dt: number, hidden: boolean, li: number): void {
    const H = this.H;
    this.penFrame(o, v, hidden);
    if (o.build < 1) { if (v.e) v.e.holder.enabled = false; return; }   // загон ещё строится — в нём спит дикий вол
    if (!v.e) v.e = this.makeOx('kw-ox-own');
    const e = v.e;
    if (!e) return;
    const S = v.S, now = Date.now(), hd = H.heroDir();
    e.holder.enabled = !hidden && this.arc(o.dir, hd) < SHOW_R;
    S.spd = 0;
    let buck = 0, pitch = 0, roll = 0, lift = 0;
    if (this.rodeo && o === this.own && o.pen) {
      // Олег 29.10: брыкается всерьёз — прыжки с подкидыванием, свечка (перед вверх) и удар задом, рывки вбок и разворот
      const r = this.rodeo, k = r.n / RODEO_N;
      o.dir = o.pen.clone();
      r.hop += dt * (1.15 + 0.45 * k);
      const s = r.hop % 1;
      r.yaw += (Math.sin(this.T * 1.3) * 120 + Math.sin(this.T * 4.1) * 60) * dt + r.jolt * r.js * 260 * dt;
      const [a, b] = this.basis(o.dir), ya = r.yaw * Math.PI / 180;
      o.fwd = a.clone().mulScalar(Math.cos(ya)).add(b.clone().mulScalar(Math.sin(ya)));
      S.lie = 0; S.graze = 0;
      buck = 1;
      pitch = s < 0.45 ? -36 * Math.sin(Math.PI * s / 0.45) : 32 * Math.sin(Math.PI * (s - 0.45) / 0.55);
      roll = Math.sin(this.T * 3.3) * 12 + r.jolt * r.js * 24;
      lift = 0.55 * Math.abs(Math.sin(Math.PI * s * 2)) + Math.sin(Math.abs(pitch) * Math.PI / 180) * OX_HALF * 0.75 + r.jolt * 0.35;
    } else if (o.mode === 'lead' || o.mode === 'hit') {
      S.lie = Math.max(0, S.lie - dt / 1.2); S.graze = Math.max(0, S.graze - dt * 2);
      const want = (H.riding() ? 4.6 : 3.4) + li * 3.2, d = this.arc(o.dir, hd);
      if (d > 60) { const [a] = this.basis(hd); o.dir = this.off(hd, a, new pc.Vec3().cross(hd, a), Math.PI, want); }
      else if (d > want && S.lie <= 0) {
        const r = this.move(o.dir, o.fwd, hd, d - want);
        o.dir = r.dir; o.fwd = this.faceTo(r.dir, hd, o.fwd); S.spd = (d - want) / Math.max(dt, 1e-3);
      }
    } else {
      // в загоне или стоит на месте: пасётся вокруг, ночью спит (в загоне — когда приручен или нет)
      const c = o.mode === 'pen' && o.pen ? o.pen : o.at, rr = o.mode === 'pen' ? PEN_R - 2.1 : o.tame ? 7 : 3;   // Олег 29.10: домашний пасётся на земле лорда шире
      if (H.nightAt(c, now)) { S.lie = Math.min(1, S.lie + dt / 2.5); S.graze = Math.max(0, S.graze - dt); }
      else if (S.lie > 0) S.lie = Math.max(0, S.lie - dt / 2);
      else {
        if (!S.to) { S.graze = Math.min(1, S.graze + dt); if ((S.t -= dt) <= 0) { const [a, b] = this.basis(c); S.to = this.off(c, a, b, Math.random() * 6.283, Math.random() * rr); } }
        else {
          S.graze = Math.max(0, S.graze - dt * 2);
          if (S.graze < 0.3) {
            const r = this.move(o.dir, o.fwd, S.to, WALK_V * 0.7 * dt);
            o.dir = r.dir; o.fwd = r.fwd; S.spd = WALK_V * 0.7;
            if (r.left < 0.2) { S.to = null; S.t = 5 + Math.random() * 10; }
          }
        }
      }
    }
    if (!e.holder.enabled) return;
    this.place(e, o.dir, o.fwd, S.lie, pitch, roll, OX_SC, lift);
    e.rig.update(dt, { walk: S.spd > 0.05 ? 1 : 0, hz: Math.min(2.4, S.spd * 0.85), graze: S.graze, lie: S.lie, sleep: S.lie, buck });
  }
  private faceTo(d: pc.Vec3, to: pc.Vec3, fwd: pc.Vec3): pc.Vec3 {
    const v = to.clone().sub(d.clone().mulScalar(to.dot(d)));
    if (v.lengthSq() < 1e-12) return fwd;
    const f = fwd.clone().lerp(fwd, v.normalize(), 0.25);
    f.sub(d.clone().mulScalar(f.dot(d)));
    return f.lengthSq() > 1e-8 ? f.normalize() : v;
  }
  /** Свой вол прямо сейчас лежит (ночью в загоне). */
  ownLying(): boolean { const o = this.own; return !!o && (this.ownV.get(o.i)?.S.lie ?? 0) > 0.5; }
  /** OX-TAP 02.12 (Дрон): тап по своему волу — низ и верх корпуса на экране; null — палец мимо (или вол не нарисован). */
  ownPick(sx: number, sy: number, cam: pc.CameraComponent): OwnOx | null {
    let best: OwnOx | null = null, bd = Infinity;
    for (const o of this.owns) {
      const v = this.ownV.get(o.i), e = v?.e;
      if (!e || !e.holder.enabled || o.build < 1) continue;
      const base = e.holder.getPosition(), up = e.pivot.getWorldTransform().getY(new pc.Vec3()).normalize();   // вверх по корпусу (как в seat)
      const mid = base.clone().add(up.clone().mulScalar(0.7 * OX_SC)), top = base.clone().add(up.clone().mulScalar(1.6 * OX_SC));
      const sm = cam.worldToScreen(mid), st = cam.worldToScreen(top);
      const r = Math.max(34, Math.hypot(sm.x - st.x, sm.y - st.y) * 1.15);
      const d = Math.hypot(sx - sm.x, sy - sm.y);
      if (d < r && d < bd) { bd = d; best = o; }
    }
    return best;
  }

  /** Загон: изгородь кругом (строится по частям — build 0…1) и сено, если вол сегодня накормлен. */
  private penFrame(o: OwnOx, v: OwnView, hidden: boolean): void {
    const c = o.pen;
    const key = c ? c.toArray().map((x) => x.toFixed(5)).join(',') : '';
    if (v.pen && (v.pen.key !== key || o.tame)) { v.pen.root.destroy(); v.pen.gard.destroy(); v.pen = null; }
    if (!c || o.tame) return;   // Олег 29.10: объезжен — загон исчезает, вол пасётся на земле лорда
    if (!v.pen) {
      const root = new pc.Entity('kw-ox-pen', this.H.app);
      this.H.app.root.addChild(root);
      root.setPosition(c.clone().mulScalar(this.R() + this.H.ground(c)));
      this.H.orient(root, c, 0, o.penF ?? undefined);
      // Олег 11.11: огород за изгородью — грядка и рядки сена (зелёные — сено на сегодня есть, низкие — волу уже скормлено)
      const mat = (r: number, g: number, b: number): pc.StandardMaterial => { const m = new pc.StandardMaterial(); m.diffuse = new pc.Color(r, g, b); m.update(); return m; };
      const gard = new pc.Entity('kw-ox-garden', this.H.app), soil = new pc.Entity('soil', this.H.app), crops: pc.Entity[] = [], cm = mat(0.5, 0.66, 0.22);
      soil.addComponent('render', { type: 'box', material: mat(0.34, 0.22, 0.12), castShadows: false });
      soil.setLocalScale(3.0, 0.3, 2.2); gard.addChild(soil);
      for (let k = 0; k < 4; k++) {
        const r = new pc.Entity('crop', this.H.app);
        r.addComponent('render', { type: 'box', material: cm, castShadows: false });
        r.setLocalPosition(0, 0.2, -0.75 + k * 0.5); gard.addChild(r); crops.push(r);
      }
      gard.setLocalScale(1.4, 1, 1.4); this.H.app.root.addChild(gard); gard.enabled = false;   // Олег 11.11 (2): огород у королевских месторождений, не у загона
      const pen: PenView = { root, segs: [], hay: null, key, gard, crops, gk: '' };
      v.pen = pen;
      void this.H.loadGlb(FENCE_URL).then((res) => {
        if (!res || v.pen !== pen) return;
        const ch = 2 * PEN_R * Math.sin(Math.PI / PEN_SEG), sc = ch / 1.9 * 1.04;
        for (let k = 0; k < PEN_SEG; k++) {
          const a = (k + 0.5) / PEN_SEG * Math.PI * 2, rr = PEN_R * Math.cos(Math.PI / PEN_SEG);
          const m = res.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
          m.setLocalScale(sc, 1.1, sc);
          m.setLocalPosition(Math.cos(a) * rr, -0.05, Math.sin(a) * rr);
          m.setLocalEulerAngles(0, -a * 180 / Math.PI + 90, 0);   // длиной по касательной
          root.addChild(m); pen.segs.push(m);
        }
      });
      void this.H.loadGlb(HAY_URL).then((res) => {
        if (!res || v.pen !== pen) return;
        const m = res.instantiateRenderEntity({ castShadows: false, receiveShadows: true });
        m.setLocalScale(0.7, 0.7, 0.7); m.setLocalPosition(PEN_R - 1.3, 0, 0);
        root.addChild(m); pen.hay = m;
      });
    }
    const p = v.pen;
    p.root.enabled = !hidden && this.arc(c, this.H.heroDir()) < SHOW_R + 20;
    const n = o.build >= 1 ? PEN_SEG : Math.floor(o.build * PEN_SEG);
    p.segs.forEach((s, k) => { s.enabled = k < n; });
    if (p.hay) p.hay.enabled = o.hay && o.build >= 1;
    const ga = o.garden && o.build >= 1 ? o.gardAt ?? null : null;
    p.gard.enabled = !!ga && !hidden && this.arc(ga, this.H.heroDir()) < SHOW_R + 20;
    if (ga) {
      const gk = ga.toArray().map((v) => v.toFixed(5)).join(',');
      if (p.gk !== gk) { p.gk = gk; p.gard.setPosition(ga.clone().mulScalar(this.R() + this.H.ground(ga))); this.H.orient(p.gard, ga, 0); }
    }
    if (p.gard.enabled) for (const c of p.crops) c.setLocalScale(2.6, o.hay || o.hayBag ? 0.06 : 0.45, 0.22);
  }

  /** Седло родео: точка на спине вола (мировая), поворот корпуса (с качкой) и куда смотрит вол по земле. */
  seat(): { p: pc.Vec3; rot: pc.Quat; up: pc.Vec3; fwd: pc.Vec3; flat: pc.Vec3 } | null {
    const o = this.own, e = o ? this.ownV.get(o.i)?.e : null;
    if (!e || !o || !this.rodeo) return null;
    const p = e.model.getWorldTransform().transformPoint(new pc.Vec3(0, 1.22, -0.18));
    const w = e.pivot.getWorldTransform();   // Олег 29.10: лорд сидит по корпусу вола (свечка, удар задом, крен), а не стоймя сбоку
    return { p, rot: e.pivot.getRotation().clone(), up: w.getY(new pc.Vec3()).normalize(), fwd: w.getZ(new pc.Vec3()).normalize(), flat: o.fwd.clone() };
  }
  rodeoOn(): boolean { return !!this.rodeo; }
  /** Родео (Олег 29.10): по экрану по одной всплывают метки — тапнуть каждую за RODEO_WIN с; RODEO_N попаданий — объезжен,
   *  RODEO_LIVES промахов — сброшен. Тапы мимо меток игра не получает (лорд не бежит и не бьёт). */
  rodeoStart(end: (ok: boolean) => void): void {
    if (this.rodeo || typeof document === 'undefined') return;
    const el = document.createElement('div');
    // Дрон 12.11: слой меток родео — над экраном мира #kg-ov (z 450); при z 60 метки лежали под ним, тапать было некуда
    el.style.cssText = 'position:fixed;inset:0;z-index:460;pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;background:transparent;transition:background .15s';
    const eat = (ev: Event): void => { ev.preventDefault(); ev.stopPropagation(); };
    el.addEventListener('pointerdown', eat); el.addEventListener('touchstart', eat, { passive: false }); el.addEventListener('contextmenu', eat);
    const txt = document.createElement('div');
    txt.style.cssText = 'position:absolute;left:0;right:0;top:12%;text-align:center;font:800 17px Philosopher,system-ui,sans-serif;color:#ffe9b8;text-shadow:0 1px 3px #000,0 0 8px #000;pointer-events:none';
    el.appendChild(txt);
    document.body.appendChild(el);
    this.rodeo = { t: 0, n: 0, miss: 0, gap: 0.9, mark: null, last: [-999, -999], hop: 0, jolt: 0, js: 1, end, el, txt, yaw: 0 };
  }
  private rodeoMark(): void {
    const r = this.rodeo;
    if (!r) return;
    const W = window.innerWidth || 360, Hh = window.innerHeight || 640, S = Math.round(Math.max(72, Math.min(96, Math.min(W, Hh) * 0.2)));
    let x = 0, y = 0;
    for (let i = 0; i < 12; i++) {
      x = W * 0.08 + Math.random() * Math.max(10, W * 0.84 - S); y = Hh * 0.2 + Math.random() * Math.max(10, Hh * 0.6 - S);
      if (Math.hypot(x - r.last[0], y - r.last[1]) > S * 1.6) break;
    }
    r.last = [x, y];
    const m = document.createElement('div');
    m.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${S}px;height:${S}px;border-radius:50%;pointer-events:auto;touch-action:none;box-shadow:0 0 14px rgba(0,0,0,.7);transform:scale(.4);transition:transform .12s`;
    const ring = document.createElement('div');
    ring.style.cssText = 'position:absolute;inset:0;border-radius:50%';
    const core = document.createElement('div');
    core.textContent = '👆';
    core.style.cssText = `position:absolute;inset:7px;border-radius:50%;background:radial-gradient(circle,#7a4a1c 0,#3a220c 100%);border:2px solid #ffd36a;display:flex;align-items:center;justify-content:center;font-size:${Math.round(S * 0.42)}px`;
    m.appendChild(ring); m.appendChild(core);
    const mk = { el: m, ring, age: 0 };
    m.addEventListener('pointerdown', (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const q = this.rodeo;
      if (!q || q.mark !== mk) return;
      q.n++; q.mark = null; q.gap = 0.12 + Math.random() * 0.3;
      q.jolt = Math.max(q.jolt, 0.45); q.js = Math.random() < 0.5 ? -1 : 1;
      m.style.pointerEvents = 'none'; m.style.transform = 'scale(1.35)'; m.style.opacity = '0'; m.style.transition = 'transform .18s,opacity .18s';
      setTimeout(() => m.remove(), 200);
    });
    r.el.appendChild(m);
    requestAnimationFrame(() => { m.style.transform = 'scale(1)'; });
    r.mark = mk;
  }
  /** Каждый кадр: метки, отсчёт секунды на каждую, конец (объезжен / сброшен). */
  rodeoFrame(dt: number): void {
    const r = this.rodeo;
    if (!r) return;
    dt = Math.min(dt, 0.1);
    r.t += dt;
    r.jolt = Math.max(0, r.jolt - dt * 2.2);
    if (!r.mark) { if ((r.gap -= dt) <= 0) this.rodeoMark(); }
    else {
      const m = r.mark;
      m.age += dt;
      const left = Math.max(0, 1 - m.age / RODEO_WIN);
      m.ring.style.background = `conic-gradient(${left > 0.35 ? '#ffd36a' : '#ff6a3a'} ${left}turn, rgba(0,0,0,.35) 0)`;
      if (m.age >= RODEO_WIN) {
        m.el.remove(); r.mark = null;
        r.miss++; r.jolt = 1; r.js = Math.random() < 0.5 ? -1 : 1; r.gap = 0.5;
        r.el.style.background = 'rgba(160,20,10,.28)'; setTimeout(() => { if (this.rodeo === r) r.el.style.background = 'transparent'; }, 160);
        if (r.miss >= RODEO_LIVES) { this.rodeoStop(false); return; }
      }
    }
    const hearts = '❤️'.repeat(Math.max(0, RODEO_LIVES - r.miss)) + '🖤'.repeat(Math.min(RODEO_LIVES, r.miss));
    r.txt.textContent = `🐂 ${this.H.txt('k.ox_rodeo_hold', { n: String(r.n), t: String(RODEO_N) })}  ${hearts}`;
    if (r.n >= RODEO_N) this.rodeoStop(true);
  }
  rodeoStop(ok: boolean): void {
    const r = this.rodeo;
    if (!r) return;
    this.rodeo = null;
    r.el.remove();
    r.end(ok);
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rodeo) { this.rodeo.el.remove(); this.rodeo = null; }
    for (const s of this.pool) { try { s.holder.destroy(); } catch { /* */ } }
    for (const v of this.ownV.values()) this.ownDrop(v);
    this.ownV.clear();
    this.pool = [];
  }
}

// ── Риг вола: кости Meshy SmartRig. Ноги: перед — 033 лопатка → 032 плечо → 031 предплечье → 030 пясть; зад — 015 бедро →
// 014 голень → 013 скакательный → 012 путо. Шея 027 → 026, голова 025 (024 → 023 — грудь, от неё идут и передние ноги), хвост 007 → 006 → 005.
// Повороты заданы в осях скелета (X — вправо, Y — вверх, Z — к морде) и переводятся в локальные оси кости по bind-позе.
// +X опускает вперёд смотрящее (шею вниз) и уводит низ ноги назад.
const LEGS_F = [['Bone_033', 'Bone_032', 'Bone_031', 'Bone_030'], ['Bone_039', 'Bone_038', 'Bone_037', 'Bone_036']];
const LEGS_H = [['Bone_015', 'Bone_014', 'Bone_013', 'Bone_012'], ['Bone_020', 'Bone_019', 'Bone_018', 'Bone_017']];
const NECK = ['Bone_027', 'Bone_026', 'Bone_025'];   // 024 и 023 — общие с передними ногами, их не трогаем
const TAIL = ['Bone_007', 'Bone_006', 'Bone_005'];
/** Кости и поворот скелета (градусы вокруг Y: куда смотрит морда в осях скелета, 0 — к +Z). */
export interface RigDef { F: string[][]; H: string[][]; NECK: string[]; TAIL: string[]; yaw: number }
const OX_RIG: RigDef = { F: LEGS_F, H: LEGS_H, NECK, TAIL, yaw: 0 };
// Корова Dk4PuN: перед — 045 лопатка → 044 → (043) → 042 запястье → 041 путо; зад — 025 → 024 → 023 → 022.
// Шея 031…027 (027 — голова), хвост 009 → 002. Скелет повёрнут на −66.5° (морда к (−0.92, 0, 0.40)).
const COW_RIG: RigDef = {
  F: [['Bone_045', 'Bone_044', 'Bone_042', 'Bone_041'], ['Bone_038', 'Bone_037', 'Bone_035', 'Bone_034']],
  H: [['Bone_025', 'Bone_024', 'Bone_023', 'Bone_022'], ['Bone_019', 'Bone_018', 'Bone_017', 'Bone_016']],
  NECK: ['Bone_030', 'Bone_028', 'Bone_027'], TAIL: ['Bone_008', 'Bone_007', 'Bone_006'], yaw: -COW_YAW,
};
interface OBone { e: pc.GraphNode; bind: pc.Quat; inv: pc.Quat }
export interface OxPose { walk: number; hz: number; graze: number; lie: number; sleep: number; buck: number }
/** Позы лёжа (подбирались по снимкам): [лопатка, плечо, предплечье, пясть] и [бедро, голень, скакательный, путо], градусы по X. */
export const OX_LIE = { f: [-8, 35, -105, 150], h: [-35, 70, -95, 40], hz: 18 };

export class OxRig {
  private b = new Map<string, OBone>();
  private ok = false;
  private ph = Math.random();
  private s = { walk: 0, graze: 0, lie: 0, sleep: 0, buck: 0 };
  private readonly q = new pc.Quat(); private readonly qr = new pc.Quat(); private readonly v = new pc.Vec3();
  private X = new pc.Vec3(1, 0, 0); private Y = new pc.Vec3(0, 1, 0); private Z = new pc.Vec3(0, 0, 1);

  constructor(root: pc.Entity, private d: RigDef = OX_RIG) {
    try {
      if (d.yaw) { const r = new pc.Quat().setFromEulerAngles(0, d.yaw, 0); r.transformVector(new pc.Vec3(1, 0, 0), this.X); r.transformVector(new pc.Vec3(0, 0, 1), this.Z); }
      const top = root.findByName('Bone_000'), space = top?.parent;
      if (!space) return;
      const sInv = new pc.Quat().copy(space.getRotation()).invert();
      for (const n of [...d.F.flat(), ...d.H.flat(), ...d.NECK, ...d.TAIL]) {
        const e = root.findByName(n);
        if (!e) return;
        const w = new pc.Quat().mul2(sInv, e.getRotation());
        this.b.set(n, { e, bind: e.getLocalRotation().clone(), inv: w.invert() });
      }
      this.ok = true;
    } catch { this.ok = false; }
  }
  private set(name: string, rots: [pc.Vec3, number][]): void {
    const bn = this.b.get(name);
    if (!bn) return;
    this.q.copy(bn.bind);
    for (const [ax, deg] of rots) {
      if (Math.abs(deg) < 1e-3) continue;
      bn.inv.transformVector(ax, this.v).normalize();
      this.qr.setFromAxisAngle(this.v, deg);
      this.q.mul(this.qr);
    }
    bn.e.setLocalRotation(this.q);
  }
  update(dt: number, p: OxPose): void {
    if (!this.ok) return;
    const s = this.s, k = Math.min(1, dt * 4);
    s.walk += (p.walk - s.walk) * k; s.graze += (p.graze - s.graze) * k; s.lie = p.lie; s.sleep += (p.sleep - s.sleep) * Math.min(1, dt * 0.8); s.buck += (p.buck - s.buck) * k;
    this.ph += Math.max(0.3, p.hz) * dt * (s.walk > 0.02 ? 1 : 0);
    const X = this.X, Y = this.Y, Z = this.Z, W = s.walk * (1 - s.lie), L = s.lie, B = s.buck, D = this.d;
    const bk = Math.sin(performance.now() / 1000 * 7);
    // шаг: иноходь-«шаг» — ЛЗ 0, ЛП .25, ПЗ .5, ПП .75
    for (let side = 0; side < 2; side++) {
      const sg = side ? 1 : -1;
      const pf = (this.ph + (side ? 0.75 : 0.25)) * Math.PI * 2, ph = (this.ph + (side ? 0.5 : 0)) * Math.PI * 2;
      const lf = Math.max(0, Math.cos(pf)) * W, lh = Math.max(0, Math.cos(ph)) * W;
      const F = D.F[side]!, Hh = D.H[side]!;
      this.set(F[0]!, [[X, -22 * Math.sin(pf) * W + OX_LIE.f[0]! * L - 25 * B * Math.max(0, -bk)]]);
      this.set(F[1]!, [[X, -12 * lf + OX_LIE.f[1]! * L]]);
      this.set(F[2]!, [[X, -10 * lf + OX_LIE.f[2]! * L]]);
      this.set(F[3]!, [[X, 55 * lf + OX_LIE.f[3]! * L]]);
      this.set(Hh[0]!, [[X, -20 * Math.sin(ph) * W + OX_LIE.h[0]! * L + 35 * B * Math.max(0, bk)], [Z, sg * OX_LIE.hz * L]]);
      this.set(Hh[1]!, [[X, -22 * lh + OX_LIE.h[1]! * L]]);
      this.set(Hh[2]!, [[X, 40 * lh + OX_LIE.h[2]! * L]]);
      this.set(Hh[3]!, [[X, 20 * lh + OX_LIE.h[3]! * L]]);
    }
    // шея: пасётся — к траве; спит — голова повёрнута к боку и опущена; родео — мотает головой
    const G = s.graze * (1 - L), S = s.sleep;
    const nod = Math.sin(this.ph * Math.PI * 2) * 3 * W, toss = Math.sin(performance.now() / 1000 * 5) * 15 * B;
    const gx = [38, 32, 14], sy = [38, 32, 12];
    D.NECK.forEach((n, i) => this.set(n, [[X, gx[i]! * G + nod + 8 * S - (i === 0 ? 10 * B : 0)], [Y, sy[i]! * S + (i === 0 ? toss : 0)]]));
    const sw = Math.sin(performance.now() / 1000 * 1.3 + this.ph) * (8 + 10 * B);
    D.TAIL.forEach((n, i) => this.set(n, [[Z, sw * (1 + i * 0.5)]]));
  }
}

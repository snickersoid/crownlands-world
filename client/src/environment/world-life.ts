// Жизнь мира (Олег 12.10, только стейдж): то, что делает пустую землю обжитой и ночную — страшной.
//  • тропы: факелы цепочкой от каждого владения к месторождению в центре материка, у начала — указатель;
//  • стоянки у троп: телега, ящик, брёвна, сено и костёр. Ночью костёр разгорается, когда лорд подошёл, —
//    пока горит, ночные звери не нападают и кружат за границей света; потом догорает и какое-то время остывает;
//  • глаза в темноте: пара светящихся точек там, где бродит ночной зверь, — видны раньше самого зверя;
//  • кости у сухих деревьев Мораков.
// Дёшево: всё логическое (сотни точек — только направления), моделей в кадре — не больше пула; свет один — у костра.
import * as pc from 'playcanvas';
import { Q_LEVEL } from './quality';
import { LAND_GEO } from './land-geo';
import { DK_TORCH } from './dungeon-kit';
import { relief } from './relief';   // Джарвис 20.10 (рельеф, fix2), М4

const WAGON_URL = 'assets/models/planet_wagon.glb', LOG_URL = 'assets/models/planet_log.glb';
const HAY_URL = 'assets/models/planet_hay.glb', CRATE_URL = 'assets/models/planet_crate.glb';
const STEP = 55;                    // м между факелами тропы
const TORCH_SC = 2.0;               // факел набора 1.36 м → 2.7 м
const CAMP_EVERY = 7;               // каждая седьмая точка тропы — стоянка
const LAMP_POOL = [5, 7, 9, 12][Q_LEVEL] ?? 7, LAMP_R = [130, 170, 210, 260][Q_LEVEL] ?? 170;
const CAMP_R = [140, 170, 210, 260][Q_LEVEL] ?? 170;
const EYE_POOL = [5, 6, 8, 10][Q_LEVEL] ?? 6, EYE_MIN = 16, EYE_MAX = 150;
const BONE_POOL = 3, BONE_R = 90;
export const FIRE_R = 9;            // м — круг света костра: внутри ночные звери лорда не трогают
const FIRE_BURN = 90, FIRE_COOL = 240;   // с горит / с остывает

export interface LifeHost {
  app: pc.AppBase;
  R: number;
  heroDir(): pc.Vec3;
  isNight(): boolean;
  /** Карта, пещера, дом — мир не рисуем. */
  hidden(): boolean;
  /** Ровная суша без площадок, построек, скал и Острова Нубов. */
  free(d: pc.Vec3): boolean;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  tag(key: string, p: pc.Vec3, html: string): void;
  toast(msg: string): void;
  /** Живые ночные звери поблизости (dir — их текущее место). */
  beasts(): { dir: pc.Vec3 }[];
  /** Сухие деревья Мораков. */
  lairs(): pc.Vec3[];
  bloodMoon(): boolean;
  /** Подписи: тропа к месторождению, костёр разгорелся / догорел. */
  txt(k: 'road' | 'fire_on' | 'fire_out'): string;
}

interface Post { dir: pc.Vec3; yaw: number; label: string | null; slot: number }
interface Camp { dir: pc.Vec3; yaw: number; burnUntil: number; coolUntil: number; root: pc.Entity | null; flame: pc.Entity | null; light: pc.Entity | null; ph: number }
interface Eyes { e: pc.Entity; blinkT: number; shut: number }

export class WorldLife {
  private posts: Post[] = [];
  private camps: Camp[] = [];
  private lamps: { e: pc.Entity; owner: number }[] = [];
  private torchRes: pc.ContainerResource | null = null;
  private torchAsked = false;
  private eyes: Eyes[] = [];
  private eyeMat: pc.StandardMaterial | null = null;
  private eyeRed = false;
  private bones: { e: pc.Entity; at: pc.Vec3 | null }[] = [];
  private boneMat: pc.StandardMaterial | null = null;
  private flameMat: pc.StandardMaterial | null = null;
  private emberMat: pc.StandardMaterial | null = null;
  private scanT = 0;
  private T = 0;
  private nearCamp: Camp | null = null;
  private destroyed = false;

  constructor(private host: LifeHost) {
    try { this.buildRoads(); } catch (e) { console.warn('[life] roads', e); }
    console.info('[life] факелов троп', this.posts.length, 'стоянок', this.camps.length);
  }

  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.host.R; }
  private tangent(d: pc.Vec3, to: pc.Vec3): pc.Vec3 {
    const v = to.clone().sub(d.clone().mulScalar(to.dot(d)));
    return v.lengthSq() < 1e-12 ? new pc.Vec3().cross(d, Math.abs(d.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize() : v.normalize();
  }
  private surf(d: pc.Vec3, lift = 0): pc.Vec3 { return d.clone().mulScalar(this.host.R + lift); }

  /** Тропы: дуга большого круга от центра владения к месторождению материка, с лёгким изгибом; точки в воде и на скалах пропускаем. */
  private buildRoads(): void {
    const H = this.host, cosGap = Math.cos(32 / H.R);
    for (const dom of LAND_GEO.domains) {
      const cc = LAND_GEO.centers[dom.region];
      if (!cc || dom.dep || dom.region === 'kagun') continue;
      const a = new pc.Vec3(dom.c[0], dom.c[1], dom.c[2]).normalize(), b = new pc.Vec3(cc[0], cc[1], cc[2]).normalize();
      const th = Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
      const n = Math.floor(th * H.R / STEP);
      if (n < 3 || th < 1e-4) continue;
      const side = new pc.Vec3().cross(a, b).normalize();
      let first = true;
      for (let i = 1; i < n; i++) {
        const f = i / n, s = Math.sin(th);
        const p = a.clone().mulScalar(Math.sin((1 - f) * th) / s).add(b.clone().mulScalar(Math.sin(f * th) / s));
        p.add(side.clone().mulScalar(Math.sin(i * 0.55 + dom.id) * 14 / H.R)).normalize();
        if (!H.free(p)) continue;
        if (this.posts.some((o) => o.dir.dot(p) > cosGap)) continue;
        const yaw = (i * 67 + dom.id * 31) % 360;
        if (i % CAMP_EVERY === 3) {
          const c = p.clone().add(side.clone().mulScalar(((i / CAMP_EVERY) & 1 ? 9 : -9) / H.R)).normalize();
          if (H.free(c)) this.camps.push({ dir: c, yaw, burnUntil: 0, coolUntil: 0, root: null, flame: null, light: null, ph: i * 1.7 });
        }
        this.posts.push({ dir: p, yaw, label: first ? dom.name : null, slot: -1 });
        first = false;
      }
    }
  }

  /** Горит ли костёр, в круге которого стоит лорд (ночные звери не нападают). */
  fireAt(): pc.Vec3 | null {
    const c = this.nearCamp;
    return c && c.burnUntil > Date.now() && this.arc(c.dir, this.host.heroDir()) < FIRE_R ? c.dir : null;
  }

  private mat(emis: pc.Color, k: number, add = false): pc.StandardMaterial {
    const m = new pc.StandardMaterial();
    m.useLighting = false; m.diffuse = new pc.Color(0, 0, 0); m.emissive = emis; m.emissiveIntensity = k;
    if (add) { m.blendType = pc.BLEND_ADDITIVE; m.depthWrite = false; m.opacity = 0.85; }
    m.update();
    return m;
  }
  private prim(type: string, mat: pc.Material, parent: pc.Entity, x: number, y: number, z: number, sx: number, sy: number, sz: number): pc.Entity {
    const e = new pc.Entity('kw-life-p', this.host.app);
    e.addComponent('render', { type, material: mat, castShadows: false, receiveShadows: false });
    e.setLocalPosition(x, y, z); e.setLocalScale(sx, sy, sz);
    parent.addChild(e);
    return e;
  }

  private scan(hd: pc.Vec3): void {
    const H = this.host, R = H.R;
    // факелы троп — ближайшим
    const cosL = Math.cos(LAMP_R / R);
    const near: number[] = [];
    for (let i = 0; i < this.posts.length; i++) if (this.posts[i]!.dir.dot(hd) > cosL && !relief.steepAt(this.posts[i]!.dir, 30)) near.push(i);   // Джарвис 20.10 (рельеф, fix2), М4: на стенах ущелий факел не ставим
    near.sort((x, y) => this.posts[y]!.dir.dot(hd) - this.posts[x]!.dir.dot(hd));
    const want = new Set(near.slice(0, LAMP_POOL));
    for (const l of this.lamps) if (l.owner >= 0 && !want.has(l.owner)) { this.posts[l.owner]!.slot = -1; l.owner = -1; l.e.enabled = false; }
    if (want.size && !this.torchRes) {
      if (!this.torchAsked) { this.torchAsked = true; void H.loadGlb(DK_TORCH).then((r) => { if (r && !this.destroyed) this.torchRes = r; }); }
    } else for (const i of want) {
      const p = this.posts[i]!;
      if (p.slot >= 0) continue;
      let si = this.lamps.findIndex((l) => l.owner < 0);
      if (si < 0 && this.lamps.length < LAMP_POOL && this.torchRes) {
        const e = new pc.Entity('kw-life-torch', H.app);
        const m = this.torchRes.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        m.setLocalScale(TORCH_SC, TORCH_SC, TORCH_SC);
        e.addChild(m);
        H.app.root.addChild(e);
        this.lamps.push({ e, owner: -1 }); si = this.lamps.length - 1;
      }
      if (si < 0) break;
      const l = this.lamps[si]!;
      l.owner = i; p.slot = si;
      l.e.setPosition(this.surf(p.dir, -0.05));
      H.orient(l.e, p.dir, p.yaw);
      l.e.enabled = true;
    }
    // стоянка — одна, ближайшая
    let best: Camp | null = null, bd = Math.cos(CAMP_R / R);
    for (const c of this.camps) { const d = c.dir.dot(hd); if (d > bd) { bd = d; best = c; } }
    if (best !== this.nearCamp) {
      const old = this.nearCamp;
      if (old?.root) { old.root.destroy(); old.root = null; old.flame = null; old.light = null; }
      this.nearCamp = best;
      if (best) this.buildCamp(best);
    }
    // кости у сухих деревьев
    const lairs = H.lairs(), cosB = Math.cos(BONE_R / R);
    const nl = lairs.filter((d) => d.dot(hd) > cosB).sort((x, y) => y.dot(hd) - x.dot(hd)).slice(0, BONE_POOL);
    for (const b of this.bones) if (b.at && !nl.includes(b.at)) { b.at = null; b.e.enabled = false; }
    for (const d of nl) {
      if (this.bones.some((b) => b.at === d)) continue;
      let b = this.bones.find((x) => !x.at);
      if (!b && this.bones.length < BONE_POOL) { b = { e: this.makeBones(), at: null }; this.bones.push(b); }
      if (!b) break;
      b.at = d;
      const seed = Math.abs(d.x * 733 + d.z * 271), t1 = this.tangent(d, new pc.Vec3(Math.cos(seed), 0.3, Math.sin(seed)));
      const at = d.clone().add(t1.mulScalar(4.6 / R)).normalize();
      b.e.setPosition(this.surf(at, 0.04));
      H.orient(b.e, at, (seed * 57) % 360);
      b.e.enabled = true;
    }
  }

  /** Кучка костей: рёбра, длинные кости, череп — из простых фигур одного материала. */
  private makeBones(): pc.Entity {
    const H = this.host;
    if (!this.boneMat) { const m = new pc.StandardMaterial(); m.diffuse = new pc.Color(0.78, 0.74, 0.62); m.gloss = 0.2; m.useMetalness = false; m.specular = new pc.Color(0.05, 0.05, 0.05); m.update(); this.boneMat = m; }
    const root = new pc.Entity('kw-life-bones', H.app), bm = this.boneMat;
    const bone = (x: number, z: number, len: number, yaw: number, tilt = 90): void => {
      const e = this.prim('capsule', bm, root, x, 0.06, z, 0.11, len, 0.11);
      e.setLocalEulerAngles(tilt, yaw, 0);
    };
    bone(0.3, 0.1, 1.1, 20); bone(-0.5, 0.4, 0.9, 110); bone(0.1, -0.6, 1.3, 75); bone(-0.2, 0.9, 0.7, 160);
    for (let i = 0; i < 4; i++) { const e = this.prim('capsule', bm, root, 0.9 + i * 0.22, 0.22, -0.2, 0.07, 0.75, 0.07); e.setLocalEulerAngles(35, 0, 78); }   // рёбра торчат из земли
    this.prim('sphere', bm, root, -0.9, 0.17, -0.3, 0.36, 0.32, 0.42);
    this.prim('box', bm, root, -0.9, 0.07, -0.08, 0.22, 0.1, 0.16);   // челюсть
    root.enabled = false;
    H.app.root.addChild(root);
    return root;
  }

  private buildCamp(c: Camp): void {
    const H = this.host;
    const root = new pc.Entity('kw-life-camp', H.app);
    root.setPosition(this.surf(c.dir));
    H.orient(root, c.dir, c.yaw);
    H.app.root.addChild(root);
    c.root = root;
    const put = (url: string, x: number, z: number, sc: number, yaw: number, y = 0): void => {
      void H.loadGlb(url).then((res) => {
        if (!res || this.destroyed || c.root !== root) return;
        const m = res.instantiateRenderEntity({ castShadows: false, receiveShadows: true });
        m.setLocalScale(sc, sc, sc); m.setLocalPosition(x, y, z); m.setLocalEulerAngles(0, yaw, 0);
        root.addChild(m);
      });
    };
    put(WAGON_URL, 5.2, -3.4, 2.2, 35, -0.06);
    put(LOG_URL, 0, 2.7, 1.5, 90); put(LOG_URL, -2.7, -0.4, 1.5, 10);
    put(HAY_URL, -4.2, 3.2, 0.95, 60); put(CRATE_URL, 3.4, 3.0, 1.2, 20);
    // кострище: кольцо камней, угли, пламя
    if (!this.emberMat) this.emberMat = this.mat(new pc.Color(1, 0.28, 0.06), 1.2);
    if (!this.flameMat) this.flameMat = this.mat(new pc.Color(1, 0.55, 0.14), 2.2, true);
    const stone = new pc.StandardMaterial(); stone.diffuse = new pc.Color(0.2, 0.19, 0.18); stone.gloss = 0.1; stone.useMetalness = false; stone.update();
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; this.prim('sphere', stone, root, Math.cos(a) * 0.85, 0.1, Math.sin(a) * 0.85, 0.42, 0.3, 0.38); }
    this.prim('cylinder', this.emberMat, root, 0, 0.05, 0, 1.2, 0.06, 1.2);
    const flame = new pc.Entity('kw-life-flame', H.app);
    this.prim('cone', this.flameMat, flame, 0, 0.6, 0, 0.75, 1.2, 0.75);
    this.prim('cone', this.flameMat, flame, 0.18, 0.42, 0.1, 0.5, 0.85, 0.5);
    this.prim('cone', this.flameMat, flame, -0.16, 0.38, -0.12, 0.45, 0.75, 0.45);
    root.addChild(flame);
    flame.enabled = false;
    c.flame = flame;
    const light = new pc.Entity('kw-life-fire', H.app);
    light.addComponent('light', { type: 'omni', color: new pc.Color(1, 0.6, 0.26), range: FIRE_R * 2.2, intensity: 0, castShadows: false });
    light.setLocalPosition(0, 1.6, 0);
    root.addChild(light);
    light.enabled = false;
    c.light = light;
  }

  private makeEyes(): Eyes {
    const H = this.host;
    if (!this.eyeMat) this.eyeMat = this.mat(new pc.Color(0.55, 0.85, 1), 3);
    const e = new pc.Entity('kw-life-eyes', H.app);
    this.prim('sphere', this.eyeMat, e, -0.14, 0, 0, 0.11, 0.075, 0.05);
    this.prim('sphere', this.eyeMat, e, 0.14, 0, 0, 0.11, 0.075, 0.05);
    e.enabled = false;
    H.app.root.addChild(e);
    return { e, blinkT: 1 + Math.random() * 4, shut: 0 };
  }

  update(dt: number): void {
    if (this.destroyed) return;
    try {
      const H = this.host, hd = H.heroDir(), hide = H.hidden(), night = H.isNight(), now = Date.now();
      this.T += dt;
      if (hide) {
        for (const l of this.lamps) if (l.e.enabled) l.e.enabled = false;
        for (const y of this.eyes) if (y.e.enabled) y.e.enabled = false;
        for (const b of this.bones) if (b.e.enabled) b.e.enabled = false;
        if (this.nearCamp?.root?.enabled) this.nearCamp.root.enabled = false;
        this.scanT = 0;
        return;
      }
      this.scanT -= dt;
      if (this.scanT <= 0) {
        this.scanT = 0.6;
        for (const l of this.lamps) if (l.owner >= 0 && !l.e.enabled) l.e.enabled = true;
        for (const b of this.bones) if (b.at && !b.e.enabled) b.e.enabled = true;
        this.scan(hd);
      }
      // указатель у начала тропы
      for (const l of this.lamps) {
        if (l.owner < 0) continue;
        const p = this.posts[l.owner]!;
        if (p.label && p.dir.dot(hd) > Math.cos(30 / H.R)) {
          H.tag('life-sign' + l.owner, this.surf(p.dir, 3.6),
            `<div style="font:900 12px system-ui,sans-serif;color:#ffe3b0;text-align:center;text-shadow:0 1px 3px #000,0 0 6px #000">🪧 ${p.label}<br><span style="font-weight:700;font-size:11px;color:#e8d6b8">${H.txt('road')}</span></div>`);
        }
      }
      // костёр стоянки
      const c = this.nearCamp;
      if (c?.root) {
        if (!c.root.enabled) c.root.enabled = true;
        const d = this.arc(c.dir, hd), burning = c.burnUntil > now;
        if (!burning && c.burnUntil > 0) { c.burnUntil = 0; c.coolUntil = now + FIRE_COOL * 1000; if (d < 40) H.toast('🔥 ' + H.txt('fire_out')); }
        if (!burning && night && d < FIRE_R && now > c.coolUntil) { c.burnUntil = now + FIRE_BURN * 1000; H.toast('🔥 ' + H.txt('fire_on')); }
        const on = c.burnUntil > now;
        if (c.flame && c.flame.enabled !== on) c.flame.enabled = on;
        if (c.light && c.light.enabled !== on) c.light.enabled = on;
        if (on) {
          const left = (c.burnUntil - now) / 1000, k = Math.min(1, left / 12);   // под конец оседает
          const fl = 0.8 + 0.2 * Math.sin(this.T * 13 + c.ph) * Math.sin(this.T * 5.1);
          c.flame!.setLocalScale(k * (0.9 + 0.1 * fl), k * (0.75 + 0.35 * fl), k * (0.9 + 0.1 * fl));
          c.flame!.setLocalEulerAngles(0, this.T * 70, 0);
          if (c.light?.light) c.light.light.intensity = 2.4 * k * fl;
        }
      }
      // глаза в темноте
      const list = night ? H.beasts() : [];
      const red = H.bloodMoon();
      if (this.eyeMat && red !== this.eyeRed) { this.eyeRed = red; this.eyeMat.emissive = red ? new pc.Color(1, 0.12, 0.08) : new pc.Color(0.55, 0.85, 1); this.eyeMat.update(); }
      let k = 0;
      for (const b of list) {
        if (k >= EYE_POOL) break;
        const d = this.arc(b.dir, hd);
        if (d < EYE_MIN || d > EYE_MAX) continue;
        const y = this.eyes[k] ?? (this.eyes[k] = this.makeEyes());
        k++;
        y.blinkT -= dt;
        if (y.blinkT <= 0) { y.blinkT = 2 + Math.random() * 5; y.shut = 0.14; }
        y.shut = Math.max(0, y.shut - dt);
        const to = this.tangent(b.dir, hd);
        const p = this.surf(b.dir, 1.15).add(to.clone().mulScalar(1.5));
        y.e.setPosition(p);
        H.orient(y.e, b.dir, 0, to);
        const sc = Math.max(1, d / 26) * (d < EYE_MIN + 8 ? (d - EYE_MIN) / 8 : 1);   // вдали крупнее (иначе не видно), вплотную гаснут — там уже сам зверь
        y.e.setLocalScale(sc, y.shut > 0 ? 0.05 : sc, sc);
        if (!y.e.enabled) y.e.enabled = true;
      }
      for (; k < this.eyes.length; k++) if (this.eyes[k]!.e.enabled) this.eyes[k]!.e.enabled = false;
    } catch (e) { console.warn('[life]', e); }
  }

  destroy(): void {
    this.destroyed = true;
    for (const l of this.lamps) { try { l.e.destroy(); } catch { /* */ } }
    for (const y of this.eyes) { try { y.e.destroy(); } catch { /* */ } }
    for (const b of this.bones) { try { b.e.destroy(); } catch { /* */ } }
    try { this.nearCamp?.root?.destroy(); } catch { /* */ }
    this.lamps = []; this.eyes = []; this.bones = []; this.nearCamp = null;
  }
}

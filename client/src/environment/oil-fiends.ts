// Нафты (Олег 12.10, только стейдж): твари из нефти Кагуна. Нефтяные пятна есть только в Тёмных землях; в каждом
// сидит Нафт. Лорд подошёл — тварь медленно выползает из пятна и бредёт к нему (от неё можно уйти шагом), бьёт
// вплотную; отошёл далеко — возвращается и уходит обратно в нефть. Днём и ночью. Модель Meshy rTzjBu
// (planet_oilfiend.glb, 6 тыс. треугольников, своя анимация ходьбы). Хост — тот же, что у Мораков (MorakHost).
// Дёшево: пятна — плоские диски одного материала, включаются только вблизи; моделей в кадре не больше POOL.
import * as pc from 'playcanvas';
import { viewArc } from './scout-view';   // Олег 22.10: мобы видны и у воробья-разведчика
import { Animator } from '../assets/animator';
import { Q_LEVEL } from './quality';
import { t } from '../i18n';
import { mobName } from '../mob-name';   // MOB-NAME
import { mobCrown } from '../mob-reward';
import { netLerp, netFwd, type MorakHost, type NetMob, type MobNet } from './moraks';

const NAFT_URL = 'assets/models/planet_oilfiend.glb';
const NAFT_SC = 1.7, NAFT_H = 2.9;         // Олег 12.10: ростом как Морак (модель 1.7 → ~2.9)
const NAFT_HP = 2900 * 2,   // Дрон 17.10 (3): жизни ×2
  NAFT_ATK = 84, NAFT_DEF = 90, NAFT_LVL = 50;
const NAFT_RESPAWN = 10 * 60;
const WALK = 3.0;                          // медленный: герой бежит 8.5
const RISE_T = 6, SINK_T = 4;              // с, выползает из пятна / уходит обратно
const TRIGGER = 55, LEASH = 170, LOSE = 130, REACH = 3.2, SWING = 1.6;
const ACT_R = 380;
const SHOW_R = [150, 190, 230, 320][Q_LEVEL] ?? 190;
const SPOT_R = [200, 240, 300, 420][Q_LEVEL] ?? 240;
const POOL = [2, 3, 4, 5][Q_LEVEL] ?? 3;
const NEAR_MAX = [5, 7, 9, 12][Q_LEVEL] ?? 7;   // Олег 21.10 (Кагун-2): пятен много — думают только ближайшие (слабые телефоны)

// Олег 12.10 «живые и страшные»: то еле волочится, то замирает и срывается рывком; издалека ныряет в землю
// и всплывает в нескольких шагах с другой стороны; бьёт по-разному (удар / два взмаха / хватает в броске).
const SURGE = 9.5;                         // рывок — на миг быстрее бегущего героя (8.5)
const RISE_FAST = 1.3, DIVE_T = 1.1;       // с, всплывает после нырка / ныряет
type Mode = 'hidden' | 'rise' | 'chase' | 'attack' | 'return' | 'sink' | 'dead' | 'dive';
const MODES: Mode[] = ['hidden', 'rise', 'chase', 'attack', 'return', 'sink', 'dive'];
const NET_FIGHT = ['chase', 'attack', 'rise', 'dive'], OWN_MS = 8000;   // SYNC-2512 (MOB-OWN)
interface Naft { i: number; home: pc.Vec3; dir: pc.Vec3; fwd: pc.Vec3; mode: Mode; t: number; hp: number; speed: number; slot: number; swingT: number; hitDone: boolean; calm: number; respawnAt: number; emerge: number; horse: boolean; petAt?: number; spot: pc.Entity | null;
  gaitT?: number; freezeT?: number; surgeT?: number; diveCd?: number; quick?: boolean; style?: number; swDur?: number; hit2?: boolean; mineT?: number;
  flinch?: number; stun?: number; poise?: number }   // Олег 13.10: отшатнулся от удара / ошеломлён серией ударов
interface Slot { holder: pc.Entity; anim: Animator | null; owner: number; lunge: number }

const qa = new pc.Quat();

export class OilFiends {
  private list: Naft[] = [];
  private near: Naft[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private loading = false;
  private destroyed = false;
  private scanT = 0;
  private oilMat: pc.StandardMaterial | null = null;

  /** spots — направления нефтяных пятен; r — радиус пятна, м. */
  constructor(private host: MorakHost, spots: { dir: pc.Vec3; r: number }[]) {
    for (const s of spots) {
      const dir = s.dir.clone().normalize();
      this.list.push({ i: this.list.length, home: dir.clone(), dir, fwd: this.anyTangent(dir), mode: 'hidden', t: 0, hp: NAFT_HP, speed: 0, slot: -1, swingT: 0, hitDone: false, calm: 0, respawnAt: 0, emerge: 0, horse: false, spot: this.makeSpot(dir, s.r) });
    }
  }

  /** Пятно нефти: чёрный блестящий диск и две кляксы поменьше по краям. */
  private makeSpot(dir: pc.Vec3, r: number): pc.Entity {
    const H = this.host;
    if (!this.oilMat) {
      const m = new pc.StandardMaterial();
      m.diffuse = new pc.Color(0.012, 0.01, 0.014); m.useMetalness = false;
      m.specular = new pc.Color(0.55, 0.5, 0.62); m.gloss = 0.92;
      m.update();
      this.oilMat = m;
    }
    const root = new pc.Entity('kw-oil', H.app);
    const blob = (x: number, z: number, br: number, y: number): void => {
      const e = new pc.Entity('kw-oil-b', H.app);
      e.addComponent('render', { type: 'cylinder', material: this.oilMat, castShadows: false, receiveShadows: false });
      e.setLocalPosition(x, y, z);
      e.setLocalScale(br * 2, 0.04, br * 2);
      root.addChild(e);
    };
    const a = (dir.x * 91.7 + dir.z * 37.3) % 6.283;
    blob(0, 0, r, 0.07);
    blob(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, r * 0.55, 0.06);
    blob(Math.cos(a + 2.4) * r * 0.75, Math.sin(a + 2.4) * r * 0.75, r * 0.42, 0.05);
    root.setPosition(dir.clone().mulScalar(H.R + H.ground(dir)));
    H.orient(root, dir, 0);
    root.enabled = false;
    H.app.root.addChild(root);
    return root;
  }

  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.host.R; }
  private varc(a: pc.Vec3, b: pc.Vec3): number { return viewArc((x, y) => this.arc(x, y), a, b); }   // до лорда или воробья
  private anyTangent(d: pc.Vec3): pc.Vec3 { return new pc.Vec3().cross(d, Math.abs(d.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(); }
  private tangentTo(from: pc.Vec3, to: pc.Vec3): pc.Vec3 | null {
    const v = to.clone().sub(from);
    v.sub(from.clone().mulScalar(v.dot(from)));
    return v.lengthSq() < 1e-12 ? null : v.normalize();
  }
  private pos(m: Naft, lift = 0): pc.Vec3 { return m.dir.clone().mulScalar(this.host.R + this.host.ground(m.dir) + lift - (1 - m.emerge) * NAFT_H); }
  private shown(m: Naft): boolean { return m.slot >= 0 && this.pool[m.slot]!.holder.enabled && m.mode !== 'hidden'; }
  private fighting(m: Naft): boolean { return m.mode === 'chase' || m.mode === 'attack' || m.mode === 'rise' || m.mode === 'dive'; }
  private set(m: Naft, mode: Mode): void { m.mode = mode; m.t = 0; m.speed = 0; }

  /** Шаг по шару; в воду и на стены/скалы не идёт. */
  private step(m: Naft, goal: pc.Vec3, speed: number, dt: number): boolean {
    const want = this.tangentTo(m.dir, goal);
    if (!want) return false;
    const R = this.host.R, st = speed * dt, g0 = this.host.ground(m.dir);
    for (const defl of [0, 0.6, -0.6, 1.2, -1.2]) {
      const md = defl ? qa.setFromAxisAngle(m.dir, defl * 57.3).transformVector(want, new pc.Vec3()) : want;
      const cand = m.dir.clone().add(md.clone().mulScalar(st / R)).normalize();
      if (this.host.ground(cand) - g0 > 0.4 + st * 1.2 || this.host.isOcean(cand)) continue;
      m.dir = cand;
      const f = md.clone().sub(cand.clone().mulScalar(md.dot(cand)));
      if (f.lengthSq() > 1e-8) m.fwd.lerp(m.fwd, f.normalize(), Math.min(1, dt * 4)).normalize();
      return true;
    }
    return false;
  }
  private face(m: Naft, p: pc.Vec3, dt: number): void {
    const f = this.tangentTo(m.dir, p.clone().normalize());
    if (f) m.fwd.lerp(m.fwd, f, Math.min(1, dt * 5)).normalize();
  }

  aimPoint(from: pc.Vec3, maxSq: number): pc.Vec3 | null {
    let best: pc.Vec3 | null = null, bd = maxSq;
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m) || m.emerge < 0.4) continue;
      const p = this.pos(m, NAFT_H * 0.5), d = p.clone().sub(from).lengthSq();
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  /** Дрон 08.11: кто сейчас бьётся с лордом — для боя без лорда (закрыл игру в бою). */
  fightSnap(): { lvl: number; hp: number; max: number; atk: number; def: number; boss?: number }[] {
    return this.near.filter((m) => this.fighting(m) && this.shown(m) && m.hp > 0 && this.arc(m.dir, this.host.heroDir()) < 40).map((m) => ({ lvl: NAFT_LVL, hp: Math.round(m.hp), max: NAFT_HP, atk: NAFT_ATK, def: NAFT_DEF }));
  }
  engaged(): boolean {
    for (const m of this.near) if (this.fighting(m) && this.shown(m) && this.arc(m.dir, this.host.heroDir()) < 40) return true;
    return false;
  }
  meleeHit(hp: pc.Vec3, f: pc.Vec3, atk: number, reach: number): void {
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      const d = this.pos(m).sub(hp), dl = d.length();
      if (dl > reach + 1.2 || (dl > 1.6 && d.mulScalar(1 / dl).dot(f) < 0.1)) continue;
      this.takeHit(m, atk);
    }
  }
  arrowHit(p: pc.Vec3, atk: number): boolean {
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      const v = p.clone().sub(this.pos(m)), h = Math.max(0.4, Math.min(NAFT_H, v.dot(m.dir)));
      if (v.sub(m.dir.clone().mulScalar(h)).lengthSq() > 1.2 * 1.2) continue;
      this.takeHit(m, atk);
      return true;
    }
    return false;
  }
  private give(n = 1): void {
    const H = this.host; n = Math.max(1, n);
    H.toast(`☠️ Naft +${H.reward(Math.round(mobCrown(NAFT_LVL) / n))} 🪙${n > 1 ? ' · 👥 ' + n : ''}`);
    H.killXp(NAFT_LVL, NAFT_HP);
    try { window.dispatchEvent(new CustomEvent('kw-naft-kill')); } catch { /* */ }   // OILFULL 23.11: лист чертежа у нафта
  }
  /** Нафт как общий монстр (Олег 14.10). ago — сколько секунд уже лежит. */
  net(i: number): MobNet | null {
    const m = this.list[i];
    return !m ? null : { alive: () => m.mode !== 'dead', hp: () => m.hp, max: () => NAFT_HP, resp: () => NAFT_RESPAWN, setHp: (n) => { m.hp = n; },
      kill: (ago = 0) => { this.set(m, 'dead'); m.hp = 0; m.horse = false; m.t = ago; m.respawnAt = Date.now() + (NAFT_RESPAWN - ago) * 1000; }, give: (n) => this.give(n) };
  }
  /** Нафта ведёт другой игрок — повторяем его движения. */
  private puppet(m: Naft, ns: NetMob, dt: number): void {
    const k = Math.min(1, dt * 8);
    netLerp(m.dir, ns.d, k, this.host.R);
    netFwd(m.fwd, ns.f, m.dir, k);
    const mo = (MODES.includes(ns.mo as Mode) ? ns.mo : 'chase') as Mode;
    if (m.mode !== mo) { m.mode = mo; m.t = 0; m.swingT = 0; m.hitDone = false; m.hit2 = false; }
    m.t += dt; if (mo === 'attack') m.swingT += dt;
    m.speed = ns.sp; m.stun = 0; m.freezeT = 0;
    const up = mo !== 'hidden' && mo !== 'sink' && mo !== 'dive';
    m.emerge = Math.max(0, Math.min(1, m.emerge + (up ? dt / RISE_FAST : -dt / (mo === 'dive' ? DIVE_T : SINK_T))));
    m.flinch = Math.max(0, (m.flinch ?? 0) - dt);
  }
  private takeHit(m: Naft, atk: number, horse = false): { dmg: number; kill: boolean } {
    const H = this.host, r = H.dmg(atk, NAFT_DEF);
    m.hp -= r.dmg; m.mineT = performance.now();   // SYNC-2512 (MOB-OWN)
    if (m.slot >= 0) H.flash?.(this.pool[m.slot]?.holder, r.crit);   // Олег 14.10: вспышка от удара
    H.floatText(this.pos(m, NAFT_H + 0.6), `${r.dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    H.hitAt?.(this.pos(m, NAFT_H * 0.55), 'oil');   // Олег 13.10: из Нафта летят чёрные брызги нефти
    // Олег 14.10: Нафт общий — урон идёт на сервер, награду всем бившим поровну выдаст give
    const net = H.mobHit('n' + m.i, r.dmg, NAFT_HP, m.hp <= 0, (n) => this.give(n));
    if (m.hp <= 0) {
      this.set(m, 'dead'); m.hp = 0; m.horse = false; m.respawnAt = Date.now() + NAFT_RESPAWN * 1000;
      if (!net) this.give(1);
      return { dmg: r.dmg, kill: true };
    }
    m.calm = 0;
    if (m.mode === 'chase' || m.mode === 'attack') {
      // Олег 13.10: отдача удара — тяжёлая туша лишь качнулась назад; долгая серия ударов всё же ошеломляет
      m.poise = (m.poise ?? 0) + (r.crit ? 2 : 1);
      const daze = m.poise >= 5, away = this.tangentTo(m.dir, H.heroDir());
      if (away) { const f = m.fwd.clone(); this.step(m, m.dir.clone().sub(away.mulScalar(8 / H.R)).normalize(), daze ? 0.9 : r.crit ? 0.5 : 0.25, 1); m.fwd.copy(f); }
      m.flinch = 0.26;
      if (daze) { m.poise = 0; m.stun = 1.0; m.freezeT = 0; m.surgeT = 0; if (m.mode === 'attack') this.set(m, 'chase'); H.floatText(this.pos(m, NAFT_H + 1.3), '💫', '#ffe9a0', false); H.dazed?.(); }
    }
    if (horse) m.petAt = Date.now(); else if (m.horse && Date.now() - (m.petAt ?? 0) > 3000) m.horse = false;   // Дрон 07.11: бьёт питомца, а лорд бьёт его, питомец же его не бил 3 с — переключается на лорда
    if (horse && H.horsePos()) m.horse = true;   // лошадь ударила — переключается на неё
    if (m.mode === 'hidden' || m.mode === 'sink') this.set(m, 'rise');
    else if (m.mode === 'return') this.set(m, 'chase');
    return { dmg: r.dmg, kill: false };
  }
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean } } | null {
    const hp = this.host.heroPos();
    let best: Naft | null = null, bd = 45;
    for (const m of this.near) {
      if (!this.fighting(m) || !this.shown(m)) continue;
      const d = this.pos(m).distance(hp);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return { pos: () => this.pos(m), alive: () => this.fighting(m) && this.shown(m), hit: (atk, horse) => this.takeHit(m, atk, horse) };
  }
  targets(): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number }[] {
    const out = [];
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      out.push({ pos: () => this.pos(m), at: () => this.pos(m), alive: () => m.mode !== 'dead' && this.shown(m), hit: (atk: number, horse?: boolean) => this.takeHit(m, atk, horse), h: NAFT_H, r: 1.0 });
    }
    return out;
  }
  heroLost(): void {
    for (const m of this.near) if (this.fighting(m)) { this.set(m, 'return'); m.calm = 10; m.horse = false; }
  }

  private makeSlot(): Slot | null {
    if (!this.res) return null;
    const model = this.res.instantiateRenderEntity({ castShadows: Q_LEVEL >= 2, receiveShadows: false });
    // корень модели — Armature со своим масштабом 0.01 (кости в см): умножаем, а не затираем, иначе Нафт ×100
    const ms = model.getLocalScale();
    model.setLocalScale(ms.x * NAFT_SC, ms.y * NAFT_SC, ms.z * NAFT_SC);
    for (const c of model.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
      const mt = (mi.material as pc.StandardMaterial).clone();
      // маслянистый блеск; красные глаза чуть светятся своей же текстурой
      mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(1, 0.85, 0.85); mt.emissiveIntensity = 1.4;
      mt.useMetalness = false; mt.specular = new pc.Color(0.3, 0.28, 0.34); mt.gloss = 0.8;
      mt.update();
      mi.material = mt;
    }
    const holder = new pc.Entity('kw-naft', this.host.app);
    holder.addChild(model);
    this.host.app.root.addChild(holder);
    let anim: Animator | null = null;
    try {
      const tracks: { name?: string }[] = [];
      for (const a of (this.res as unknown as { animations?: pc.Asset[] }).animations || []) { const tr = a.resource as { name?: string } | null; if (tr) tracks.push(tr); }
      if (tracks.length) {
        anim = new Animator(model, tracks as ConstructorParameters<typeof Animator>[1]);
        anim.play(tracks[0]!.name && tracks[0]!.name.length ? tracks[0]!.name : 'clip_0');
      }
    } catch (e) { console.warn('[naft] anim', e); anim = null; }
    holder.enabled = false;
    return { holder, anim, owner: -1, lunge: 0 };
  }
  private free(m: Naft): void {
    if (m.slot < 0) return;
    this.pool[m.slot]!.owner = -1; this.pool[m.slot]!.holder.enabled = false; m.slot = -1;
  }

  private scan(hd: pc.Vec3): void {
    const now = Date.now(), map = this.host.mapMode();
    this.near = [];
    for (const m of this.list) {
      const d = this.varc(m.home, hd);
      if (m.spot) { const on = !map && d < SPOT_R; if (m.spot.enabled !== on) m.spot.enabled = on; }
      if (d < ACT_R && !this.host.onPlot?.(m.home)) this.near.push(m);   // Дрон 17.10 (5): лужа на участке — Нафт не выходит
      else if (m.mode !== 'dead' || now > m.respawnAt) { this.free(m); m.dir = m.home.clone(); m.mode = 'hidden'; m.emerge = 0; m.hp = NAFT_HP; m.horse = false; }
      else this.free(m);
    }
    if (!this.near.length) return;
    if (this.near.length > NEAR_MAX) {   // Олег 21.10 (Кагун-2): дальние сверх лимита — спят (слот отдают, бой бросают)
      this.near.sort((a, b) => this.varc(a.dir, hd) - this.varc(b.dir, hd));
      for (const m of this.near.splice(NEAR_MAX)) { this.free(m); if (m.mode !== 'dead') { m.dir = m.home.clone(); m.mode = 'hidden'; m.emerge = 0; m.hp = NAFT_HP; m.horse = false; } }
    }
    if (!this.res) { if (!this.loading) { this.loading = true; void this.host.loadGlb(NAFT_URL).then((r) => { if (r && !this.destroyed) this.res = r; }); } return; }
    this.near.sort((a, b) => this.varc(a.dir, hd) - this.varc(b.dir, hd));
    for (let i = 0; i < this.near.length; i++) {
      const m = this.near[i]!, li = this.list.indexOf(m);
      if (i >= POOL || this.varc(m.dir, hd) > SHOW_R + 30) { if (m.mode === 'hidden' || m.mode === 'dead') this.free(m); continue; }
      if (m.slot >= 0) continue;
      let si = this.pool.findIndex((s) => s.owner < 0);
      if (si < 0 && this.pool.length < POOL) { const s = this.makeSlot(); if (s) { this.pool.push(s); si = this.pool.length - 1; } }
      if (si >= 0) { this.pool[si]!.owner = li; this.pool[si]!.lunge = 0; m.slot = si; }
    }
  }

  update(dt: number): void {
    if (this.destroyed || !this.list.length) return;
    try {
      const H = this.host, hd = H.heroDir(), hp = H.heroPos();
      this.scanT -= dt;
      if (this.scanT <= 0) { this.scanT = 0.5; this.scan(hd); }
      const safe = H.heroSafe(), map = H.mapMode();
      for (const m of this.near) {
        // Олег 14.10: общий монстр — в бою его ведёт один игрок, остальные видят его там же
        const key = 'n' + m.i;
        let ns = m.mode !== 'dead' ? H.netGet?.(key) ?? null : null;
        if (ns && !NET_FIGHT.includes(ns.mo) && m.mineT && performance.now() - m.mineT < OWN_MS) ns = null;   // SYNC-2512 (MOB-OWN)
        if (ns) this.puppet(m, ns, dt);
        else {
          this.think(m, dt, hd, hp, safe);
          if (m.mode !== 'hidden' && m.mode !== 'dead') H.netPut?.(key, m.dir, m.fwd, m.mode, m.speed);
        }
        if (m.slot >= 0) this.draw(m, this.pool[m.slot]!, dt, map);
      }
    } catch (e) { console.warn('[naft]', e); }
  }

  private think(m: Naft, dt: number, hd: pc.Vec3, hp: pc.Vec3, safe: boolean): void {
    const H = this.host;
    m.t += dt; m.calm = Math.max(0, m.calm - dt);
    // лошадь ударила — идёт на неё, пока она в строю
    if (m.horse) {
      const p = H.horsePos();
      if (p && this.fighting(m)) { hd = p.normalize(); hp = hd.clone().mulScalar(H.R + H.ground(hd)); safe = false; } else m.horse = false;
    }
    const d = this.arc(m.dir, hd);
    m.flinch = Math.max(0, (m.flinch ?? 0) - dt); m.poise = Math.max(0, (m.poise ?? 0) - dt * 0.3);
    if ((m.stun ?? 0) > 0) {
      if (m.mode !== 'chase' && m.mode !== 'attack') m.stun = 0;
      else { m.stun! -= dt; m.speed = 0; return; }
    }
    const up = m.mode !== 'hidden' && m.mode !== 'sink' && m.mode !== 'dead' && m.mode !== 'dive';
    m.emerge = Math.max(0, Math.min(1, m.emerge + (up ? dt / (m.quick ? RISE_FAST : RISE_T) : m.mode === 'dead' ? 0 : -dt / (m.mode === 'dive' ? DIVE_T : SINK_T))));
    switch (m.mode) {
      case 'hidden':
        // сидит в нефти; модель под рукой (слот) и лорд рядом — начинает выползать
        if (m.slot >= 0 && !safe && m.calm <= 0 && !m.horse) {   // Дрон 01.11: питомец ближе лорда — выползает на питомца
          const hz = H.horsePos(), hzd = hz ? hz.normalize() : null;
          if (hzd && this.arc(m.dir, hzd) < Math.min(d, TRIGGER * (H.sightMul?.() ?? 1))) { m.horse = true; hd = hzd; hp = hzd.clone().mulScalar(H.R + H.ground(hzd)); }
        }
        if (m.slot >= 0 && !safe && m.calm <= 0 && this.arc(m.dir, hd) < TRIGGER * (H.sightMul?.() ?? 1)) { this.set(m, 'rise'); this.face(m, hp, 1); }
        break;
      case 'rise':
        this.face(m, hp, dt);
        if (m.emerge >= 1) { m.quick = false; this.set(m, 'chase'); }
        break;
      case 'chase': {
        if (safe || this.arc(m.dir, m.home) > LEASH || d > LOSE) { this.set(m, 'return'); m.calm = 8; m.horse = false; break; }
        if (d < REACH) {
          this.set(m, 'attack'); m.swingT = 0; m.hitDone = false; m.hit2 = false; m.freezeT = 0;
          m.style = Math.floor(Math.random() * 3); m.swDur = SWING * (m.style === 1 ? 1.15 : m.style === 2 ? 0.8 : 1);
          break;
        }
        m.gaitT = (m.gaitT ?? 1.5) - dt; m.surgeT = Math.max(0, (m.surgeT ?? 0) - dt); m.diveCd = Math.max(0, (m.diveCd ?? 0) - dt);
        if (m.gaitT <= 0) {
          m.gaitT = 2.5 + Math.random() * 4;
          const r = Math.random();
          if (!m.horse && d > 16 && d < 70 && m.diveCd <= 0 && r < 0.4) { this.set(m, 'dive'); break; }
          if (d > 6 && r < 0.75) m.freezeT = 0.4 + Math.random() * 0.7;
        }
        if ((m.freezeT ?? 0) > 0) {   // замер как вкопанный — сейчас сорвётся
          m.freezeT! -= dt; m.speed = 0; this.face(m, hp, dt); m.t = 0;
          if (m.freezeT! <= 0) m.surgeT = 0.9 + Math.random() * 0.6;
          break;
        }
        const sp = m.surgeT > 0 ? SURGE : WALK;
        m.speed = sp;
        if (!this.step(m, hd, sp, dt)) { m.speed = 0; this.face(m, hp, dt); if (m.t > 6) { this.set(m, 'return'); m.calm = 8; } } else m.t = 0;
        break;
      }
      case 'dive':
        if (m.emerge <= 0) {
          // всплывает в нескольких шагах от лорда — с другой стороны от того места, где нырнул
          const away = this.tangentTo(hd, m.dir);
          let to: pc.Vec3 | null = null;
          if (away && !safe) for (const a of [180, 130, -130, 90, -90]) {
            const v = qa.setFromAxisAngle(hd, a).transformVector(away, new pc.Vec3());
            const cand = hd.clone().add(v.mulScalar(5.5 / H.R)).normalize();
            if (!H.isOcean(cand) && Math.abs(H.ground(cand) - H.ground(hd)) < 1.5 && this.arc(cand, m.home) < LEASH) { to = cand; break; }
          }
          m.diveCd = 14 + Math.random() * 10;
          if (to) { m.dir = to; m.quick = true; }
          this.set(m, 'rise'); this.face(m, hp, 1);
        }
        break;
      case 'attack': {
        this.face(m, hp, dt);
        m.swingT += dt;
        const sw = m.swDur ?? SWING, st = m.style ?? 0, ph = m.swingT / sw;
        if (st === 2 && ph < 0.4 && d > REACH * 0.6) this.step(m, hd, 8, dt);   // хватает в броске
        const second = st === 1 && m.hitDone && !m.hit2 && ph > 0.8;
        if ((!m.hitDone && ph > (st === 1 ? 0.35 : 0.5)) || second) {
          if (second) m.hit2 = true; else m.hitDone = true;
          const atk = Math.round(NAFT_ATK * (st === 1 ? 0.6 : st === 2 ? 1.3 : 1));
          if (m.horse) { if (d < REACH + 1.5) H.hurtHorse(atk); }
          else if (d < REACH + 1 && !safe && !H.heroJumping()) { H.hurtHero(H.dmg(atk * (H.mobK?.() ?? 1), H.heroDef()).dmg, t('k.naft_won'));   /* Claude 17.10 (подсказки): причина гибели ключом, было 'Naft' */ H.thorns?.((a) => this.takeHit(m, a)); }
        }
        if (m.swingT > sw) this.set(m, 'chase');
        break;
      }
      case 'return':
        m.speed = WALK;
        if (this.arc(m.dir, m.home) < 1.2 || !this.step(m, m.home, WALK, dt)) { if (this.arc(m.dir, m.home) < 6) m.dir = m.home.clone(); this.set(m, 'sink'); }
        m.hp = Math.min(NAFT_HP, m.hp + 60 * dt);
        break;
      case 'sink':
        // уходит в нефть (или в землю, если до пятна не дошёл) и возвращается в своё пятно
        if (m.emerge <= 0) { m.dir = m.home.clone(); m.hp = NAFT_HP; this.set(m, 'hidden'); }
        break;
      case 'dead':
        if (Date.now() > m.respawnAt) { m.dir = m.home.clone(); m.hp = NAFT_HP; m.emerge = 0; m.calm = 5; this.set(m, 'hidden'); }
        break;
    }
  }

  private draw(m: Naft, sl: Slot, dt: number, map: boolean): void {
    const H = this.host, h = sl.holder;
    const vis = !map && m.emerge > 0 && !(m.mode === 'dead' && m.t > 25) && this.varc(m.dir, H.heroDir()) < SHOW_R + 20;
    if (h.enabled !== vis) h.enabled = vis;
    if (!vis) return;
    const fall = m.mode === 'dead' ? Math.min(1, m.t / 0.8) : 0;
    h.setPosition(this.pos(m, 0.2 * fall));
    H.orient(h, m.dir, 0, m.fwd);
    // выползает: сначала согнут вперёд, распрямляется по мере выхода; удар — выпад корпусом
    sl.lunge += ((m.mode === 'attack' ? Math.abs(Math.sin(Math.min(1, m.swingT / (m.swDur ?? SWING)) * Math.PI * (m.style === 1 ? 2 : 1))) : 0) - sl.lunge) * Math.min(1, dt * 12);
    const e = m.emerge, lean = 62 * (1 - e) * (1 - e) + 26 * sl.lunge - 22 * Math.min(1, (m.flinch ?? 0) / 0.2);
    if (fall > 0) h.rotateLocal(-86 * fall * fall * (3 - 2 * fall), 0, 0);
    else if ((m.stun ?? 0) > 0) { const tt = performance.now() / 1000, k = Math.min(1, m.stun! / 0.25); h.rotateLocal((10 + Math.sin(tt * 8) * 5) * k, Math.sin(tt * 11) * 13 * k, Math.sin(tt * 6.7) * 10 * k); }   // ошеломлён: осел и шатается
    else if (Math.abs(lean) > 0.5) h.rotateLocal(lean, 0, 0);
    if (sl.anim && m.mode !== 'dead') {
      // ходьба — по скорости; на выходе из пятна конечности медленно «гребут»
      sl.anim.setSpeed(m.mode === 'attack' ? 0.25 : m.speed > WALK + 1 ? 2.2 : m.speed > 0.1 ? 0.75 : e < 1 ? 0.45 : 0.12);
      sl.anim.update(dt);
    }
    if (m.mode !== 'dead' && m.emerge > 0.7) {
      H.tag('naft' + m.slot, this.pos(m, NAFT_H + 0.7),
        `<div style="font:900 14px system-ui,sans-serif;color:#e8dcff;text-align:center;text-shadow:0 1px 3px #000,0 0 8px #000">🛢 ${mobName('Naft', NAFT_LVL, m)}</div>`
        + (m.hp < NAFT_HP || this.fighting(m) ? H.hpBar(m.hp, NAFT_HP, 'linear-gradient(90deg,#1a1022,#7a4bd0)') : ''));
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const s of this.pool) { try { s.holder.destroy(); } catch { /* */ } }
    for (const m of this.list) { try { m.spot?.destroy(); } catch { /* */ } m.spot = null; }
    this.pool = [];
  }
}

// Горные орлы (Олег 20.10): Meshy «Roc» (emRpR8, ригнутый, 26 костей без клипов) → planet_eagle.glb (26 тыс. треугольников,
// текстура 1024 webp). Живут в горах на всех материках: у каждой большой горы свой орёл (раскладка гор у всех одна).
// Днём парит кругами над вершиной и высматривает добычу; лорда заметил — кружит над ним (выслеживает), потом пикирует:
// пешего бьёт когтями и зависает рядом, всадника — вонзается когтями в коня и терзает его несколько секунд. Не слишком
// агрессивен: после нескольких атак (или раненый) улетает к своей горе. Ночью сидит на вершине.
// Бить: стрелами — всегда (в полёте тоже) и с прибавкой урона; мечом — только когда он внизу (вцепился в коня или завис).
// Ростом вдвое ниже человека (стоя ~0,95 м, размах ~1,8 м). Взмахи — процедурные по костям крыльев (EagleRig ниже).
// Общий монстр: урон и награда — через сервер (ключ 'e' + номер), в бою его ведёт один игрок, остальные повторяют.
import * as pc from 'playcanvas';
import { viewArc } from './scout-view';   // Олег 22.10: мобы видны и у воробья-разведчика
import { Q_LEVEL } from './quality';
import { t } from '../i18n';
import { mobName } from '../mob-name';   // MOB-NAME
import { mobCrown } from '../mob-reward';
import { netLerp, netFwd, type MorakHost, type NetMob, type MobNet } from './moraks';

const EAGLE_URL = 'assets/models/planet_eagle.glb';
const EAGLE_SC = 0.56;                     // модель 1.7 → стоя ~0.95 м (человек ~1.9)
const BODY_Y = 1.0, BODY_Z = 0.1;          // центр тела в координатах модели (поворот наклона — вокруг него)
const FLY_PITCH = 40;                      // в позе модели тело наклонено вперёд на ~50°: +40° кладут его горизонтально
// Уровни 10–34 (у каждой горы свой); жизни ×2, как у прочих монстров (Дрон 17.10 (3)).
const LVL_MIN = 10, LVL_MAX = 34;
const lvlOf = (i: number): number => { const h = Math.imul(i + 7, 0x9e3779b1) >>> 0; return LVL_MIN + ((h ^ (h >>> 13)) % (LVL_MAX - LVL_MIN + 1)); };
const hpOf = (lvl: number): number => Math.round((300 + 40 * lvl) * 2);
const atkOf = (lvl: number): number => Math.round(8 + 1.6 * lvl);
const defOf = (lvl: number): number => 25 + lvl;
const BOW_K = 1.5;                         // стрелой больнее (лучше всего бить из лука)
const MELEE_ALT = 3.2;                     // выше этого над землёй меч не достаёт
const HIT_R = 1.7;                         // радиус попадания стрелы по летящему орлу
const RESPAWN = 5 * 60;                    // с
const SOAR_V = 9, STALK_V = 11, DIVE_V = 24, CLIMB_V = 10, RET_V = 14;
const SOAR_ALT = 14;                       // над вершиной
const STALK_ALT = 15, STALK_R = 13;        // кружит над лордом
const SIGHT = 70;                          // м по земле от орла до лорда — заметил
const LOSE = 130, LEASH = 320;             // потерял / дальше от горы не улетает
const STALK_T = [4, 7];                    // с выслеживает перед пике
const ATTACKS = 3;                         // столько атак за налёт, потом улетает
const LATCH_T = 5, LATCH_EVERY = 1.3;      // в коне: столько секунд, удар когтями каждые
const HOVER_T = 2.2;                       // пешего: зависает рядом после удара
const CALM_T = 40;                         // с после налёта не нападает
const ACT_R = 460;
const SHOW_R = [220, 260, 300, 360][Q_LEVEL] ?? 260;
const POOL = [2, 3, 4, 4][Q_LEVEL] ?? 3;
// Олег 21.10 (ночь): воробей-разведчик в полёте — добыча. Орёл ближе CHASE_R кидается за ним; на полной скорости воробей уходит.
const CHASE_R = 45, CHASE_V = 17, CHASE_T = 12, CATCH_R = 1.3;

type Mode = 'soar' | 'stalk' | 'dive' | 'strike' | 'hover' | 'latch' | 'climb' | 'return' | 'roost' | 'dead' | 'chase';
const MODES: Mode[] = ['soar', 'stalk', 'dive', 'strike', 'hover', 'latch', 'climb', 'return', 'roost'];
const FIGHT: Mode[] = ['stalk', 'dive', 'strike', 'hover', 'latch', 'climb'];
const OWN_MS = 8000;   // SYNC-2512 (MOB-OWN)

/** Вершина горы: направление и высота над шаром. */
export interface EagleNest { dir: pc.Vec3; top: number }
export interface EagleHost extends MorakHost {
  /** Круп коня под седоком (куда орёл вцепляется) и куда конь смотрит; null — лорд пеший. */
  mount(): { p: pc.Vec3; f: pc.Vec3 } | null;
  /** Когти в коня под седоком. */
  clawMount(atk: number): void;
}
interface Eagle {
  i: number; nest: EagleNest; t1: pc.Vec3; t2: pc.Vec3; ph: number; rad: number; lvl: number; max: number;
  dir: pc.Vec3; alt: number; fwd: pc.Vec3; vy: number; mode: Mode; t: number; hp: number; slot: number;
  dur: number; atkN: number; calm: number; respawnAt: number; horse: boolean; petAt?: number; mineT?: number; hitT: number; flinch: number; bank: number;
}
interface Slot { holder: pc.Entity; pivot: pc.Entity; rig: EagleRig; owner: number }

const qa = new pc.Quat();

export class Eagles {
  private list: Eagle[] = [];
  private near: Eagle[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private loading = false;
  private destroyed = false;
  private scanT = 0;
  /** Олег 21.10 (ночь): где летит воробей-разведчик (null — не летает) и что делать, когда орёл его поймал. */
  bait: (() => pc.Vec3 | null) | null = null;
  onCatch: ((p: pc.Vec3) => void) | null = null;
  /** Ближайший к точке живой орёл в пределах r (для предупреждения воробью). */
  nearest(p: pc.Vec3, r: number): number {
    let best = Infinity;
    for (const m of this.near) if (m.mode !== 'dead' && m.mode !== 'roost') best = Math.min(best, this.pos(m).distance(p));
    return best <= r ? best : -1;
  }
  /** Олег 22.10: гнёзда орлов (вершины гор) — значки на карте. */
  nests(): pc.Vec3[] { return this.list.map((m) => m.nest.dir); }

  constructor(private host: EagleHost, nests: EagleNest[]) {
    for (const n of nests) {
      const i = this.list.length, dir = n.dir.clone().normalize();
      const t1 = new pc.Vec3().cross(dir, Math.abs(dir.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize();
      const t2 = new pc.Vec3().cross(dir, t1).normalize();
      const h = Math.imul(i + 3, 0x85ebca6b) >>> 0, lvl = lvlOf(i);
      this.list.push({ i, nest: { dir, top: n.top }, t1, t2, ph: (h % 6283) / 1000, rad: 35 + (h % 40), lvl, max: hpOf(lvl),
        dir: dir.clone(), alt: n.top + SOAR_ALT, fwd: t1.clone(), vy: 0, mode: 'soar', t: 0, hp: hpOf(lvl), slot: -1,
        dur: 0, atkN: 0, calm: 0, respawnAt: 0, horse: false, hitT: 0, flinch: 0, bank: 0 });
    }
  }

  private R(): number { return this.host.R; }
  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.R(); }
  private varc(a: pc.Vec3, b: pc.Vec3): number { return viewArc((x, y) => this.arc(x, y), a, b); }   // до лорда или воробья
  private pos(m: Eagle): pc.Vec3 { return m.dir.clone().mulScalar(this.R() + m.alt); }
  private gnd(m: Eagle): number { return this.host.ground(m.dir); }
  /** Высоко ли над землёй (мечом не достать). */
  private high(m: Eagle): boolean { return m.alt - this.gnd(m) > MELEE_ALT; }
  private shown(m: Eagle): boolean { return m.slot >= 0 && this.pool[m.slot]!.holder.enabled; }
  private fighting(m: Eagle): boolean { return FIGHT.includes(m.mode); }
  private set(m: Eagle, mode: Mode): void { m.mode = mode; m.t = 0; }

  /** Где орёл парит над своей горой в момент T (с): у всех игроков одинаково. */
  private soarAt(m: Eagle, T: number): { p: pc.Vec3; f: pc.Vec3 } {
    const a = T * SOAR_V / m.rad + m.ph, R = this.R();
    const off = (ang: number): pc.Vec3 => {
      const r = m.rad * (1 + 0.18 * Math.sin(ang * 0.37 + m.ph)) / R;
      return m.nest.dir.clone().add(m.t1.clone().mulScalar(Math.cos(ang) * r)).add(m.t2.clone().mulScalar(Math.sin(ang) * r)).normalize();
    };
    const d = off(a), f = off(a + 0.02).sub(d);
    f.sub(d.clone().mulScalar(f.dot(d)));
    const alt = m.nest.top + SOAR_ALT + 4 * Math.sin(T * 0.21 + m.ph * 3);
    return { p: d.mulScalar(R + alt), f: f.lengthSq() > 1e-12 ? f.normalize() : m.t1.clone() };
  }
  private setPos(m: Eagle, p: pc.Vec3): void { const l = p.length(); m.dir.copy(p).mulScalar(1 / l); m.alt = l - this.R(); }
  /** Полёт к точке; возвращает оставшееся расстояние. */
  private fly(m: Eagle, to: pc.Vec3, speed: number, dt: number, minAlt = 2): number {
    const p = this.pos(m), v = to.clone().sub(p), dl = v.length();
    if (dl < 1e-4) return 0;
    const st = Math.min(dl, speed * dt);
    v.mulScalar(1 / dl);
    p.add(v.clone().mulScalar(st));
    this.setPos(m, p);
    const g = this.gnd(m) + minAlt;
    if (m.alt < g) m.alt = g;   // через скалу — поверх
    const up = m.dir, f = v.clone().sub(up.clone().mulScalar(v.dot(up)));
    if (f.lengthSq() > 1e-6) this.turn(m, f.normalize(), dt);
    m.vy += (v.dot(up) - m.vy) * Math.min(1, dt * 4);
    return dl - st;
  }
  private turn(m: Eagle, f: pc.Vec3, dt: number): void {
    const old = m.fwd.clone(), up = m.dir;
    m.fwd.lerp(m.fwd, f, Math.min(1, dt * 3));
    m.fwd.sub(up.clone().mulScalar(m.fwd.dot(up)));
    if (m.fwd.lengthSq() < 1e-8) m.fwd.copy(f); else m.fwd.normalize();
    // крен на вираже: знак поворота вокруг «вверх»
    const yaw = new pc.Vec3().cross(old, m.fwd).dot(up) / Math.max(1e-3, dt);
    m.bank += (Math.max(-35, Math.min(35, -yaw * 40)) - m.bank) * Math.min(1, dt * 3);
  }
  /** Куда целится лорд: грудь пешего или круп коня под ним. */
  private prey(): { p: pc.Vec3; f: pc.Vec3 | null; horse: boolean } {
    const H = this.host, mt = H.mount();
    if (mt) return { p: mt.p, f: mt.f, horse: true };
    return { p: H.heroPos().clone().add(H.heroDir().clone().mulScalar(1.25)), f: null, horse: false };
  }

  aimPoint(from: pc.Vec3, maxSq: number): pc.Vec3 | null {
    let best: pc.Vec3 | null = null, bd = maxSq;
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m) || (m.mode === 'soar' || m.mode === 'roost' || m.mode === 'return')) continue;
      const p = this.pos(m), d = p.clone().sub(from).lengthSq();
      if (d < bd) { bd = d; best = Eagles.lead(p, from); }
    }
    return best;
  }
  /** Поправка на провисание стрелы (лёгкая баллистика 9 м/с², скорость ~46): целимся чуть выше. */
  static lead(p: pc.Vec3, from: pc.Vec3): pc.Vec3 {
    const d = p.distance(from), tt = d / 46;
    return p.clone().add(p.clone().normalize().mulScalar(0.5 * 9 * tt * tt));
  }
  /** Дрон 08.11: кто сейчас бьётся с лордом — для боя без лорда (закрыл игру в бою). */
  fightSnap(): { lvl: number; hp: number; max: number; atk: number; def: number; boss?: number }[] {
    return this.near.filter((m) => this.fighting(m) && this.shown(m) && m.hp > 0 && this.arc(m.dir, this.host.heroDir()) < 60).map((m) => ({ lvl: m.lvl, hp: Math.round(m.hp), max: m.max, atk: atkOf(m.lvl), def: defOf(m.lvl) }));
  }
  engaged(): boolean {
    for (const m of this.near) if (this.fighting(m) && this.shown(m) && this.arc(m.dir, this.host.heroDir()) < 60) return true;
    return false;
  }
  arrowHit(p: pc.Vec3, atk: number): boolean {
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      if (p.distance(this.pos(m)) > HIT_R) continue;
      this.takeHit(m, Math.round(atk * BOW_K));
      return true;
    }
    return false;
  }
  private give(m: Eagle, n = 1): void {
    const H = this.host; n = Math.max(1, n);
    H.toast(`🦅 ${t('k.eagle')} +${H.reward(Math.round(mobCrown(m.lvl) / n))} 🪙${n > 1 ? ' · 👥 ' + n : ''}`);
    H.killXp(m.lvl, m.max);
  }
  net(i: number): MobNet | null {
    const m = this.list[i];
    return !m ? null : { alive: () => m.mode !== 'dead', hp: () => m.hp, max: () => m.max, resp: () => this.host.resp?.(m.nest.dir, RESPAWN) ?? RESPAWN, setHp: (n) => { m.hp = n; },
      kill: (ago = 0) => { this.die(m); m.t = ago; m.respawnAt = Date.now() + ((this.host.resp?.(m.nest.dir, RESPAWN) ?? RESPAWN) - ago) * 1000; }, give: (n) => this.give(m, n) };
  }
  private die(m: Eagle): void { this.set(m, 'dead'); m.hp = 0; m.horse = false; m.respawnAt = Date.now() + (this.host.resp?.(m.nest.dir, RESPAWN) ?? RESPAWN) * 1000; }
  private puppet(m: Eagle, ns: NetMob, dt: number): void {
    const k = Math.min(1, dt * 8);
    netLerp(m.dir, ns.d, k, this.R());
    netFwd(m.fwd, ns.f, m.dir, k);
    m.alt += (ns.lift - m.alt) * k;
    const mo = (MODES.includes(ns.mo as Mode) ? ns.mo : 'stalk') as Mode;
    if (m.mode !== mo) this.set(m, mo);
    m.t += dt;
    m.flinch = Math.max(0, m.flinch - dt);
  }
  private takeHit(m: Eagle, atk: number, horse = false): { dmg: number; kill: boolean } {
    const H = this.host, r = H.dmg(atk, defOf(m.lvl));
    m.hp -= r.dmg; m.mineT = performance.now();   // SYNC-2512 (MOB-OWN)
    if (m.slot >= 0) H.flash?.(this.pool[m.slot]?.holder, r.crit);
    const p = this.pos(m);
    H.floatText(p.clone().add(m.dir.clone().mulScalar(1.1)), `${r.dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    H.hitAt?.(p, 'flesh');
    const net = H.mobHit('e' + m.i, r.dmg, m.max, m.hp <= 0, (n) => this.give(m, n));
    if (m.hp <= 0) {
      this.die(m);
      if (!net) this.give(m, 1);
      return { dmg: r.dmg, kill: true };
    }
    m.flinch = 0.3;
    if (horse) m.petAt = Date.now(); else if (m.horse && Date.now() - (m.petAt ?? 0) > 3000) m.horse = false;   // Дрон 07.11: бьёт питомца, а лорд бьёт его, питомец же его не бил 3 с — переключается на лорда
    if (horse && H.horsePos()) m.horse = true;
    // подстрелили — идёт на обидчика; сильно ранен — улетает
    if (m.hp < m.max * 0.3 && m.mode !== 'latch') { this.set(m, 'return'); m.calm = CALM_T; }
    else if (m.mode === 'soar' || m.mode === 'roost' || m.mode === 'return') { m.calm = 0; m.atkN = 0; this.set(m, 'stalk'); m.dur = 1.5; }
    return { dmg: r.dmg, kill: false };
  }
  /** Удар мечом / копытом / питомцем: высоко — не достать. */
  private meleeHit(m: Eagle, atk: number, horse?: boolean): { dmg: number; kill: boolean } {
    if (this.high(m)) { this.host.floatText(this.pos(m).add(m.dir.clone().mulScalar(1.1)), t('k.eagle_high'), '#cfd8e6', false); return { dmg: 0, kill: false }; }
    return this.takeHit(m, atk, horse);
  }
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; at(): pc.Vec3; air: boolean } | null {
    const hp = this.host.heroPos();
    let best: Eagle | null = null, bd = 60;
    for (const m of this.near) {
      if (!this.fighting(m) || !this.shown(m)) continue;
      const d = this.pos(m).distance(hp);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return { pos: () => this.pos(m), at: () => this.pos(m), air: true, alive: () => m.mode !== 'dead' && this.shown(m), hit: (atk, horse) => this.meleeHit(m, atk, horse) };
  }
  /** onlyGround — только те, кого достаёт меч (низко). */
  targets(onlyGround = false): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number; air: boolean }[] {
    const out = [];
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m) || (onlyGround && this.high(m))) continue;
      out.push({ pos: () => this.pos(m), at: () => this.pos(m).sub(m.dir.clone().mulScalar(0.5)), alive: () => m.mode !== 'dead' && this.shown(m),
        hit: (atk: number, horse?: boolean) => this.meleeHit(m, atk, horse), h: 1.0, r: 1.2, air: true });
    }
    return out;
  }
  heroLost(): void {
    for (const m of this.near) if (this.fighting(m)) { this.set(m, 'return'); m.calm = CALM_T; m.horse = false; }
  }

  private makeSlot(): Slot | null {
    if (!this.res) return null;
    const model = this.res.instantiateRenderEntity({ castShadows: Q_LEVEL >= 2, receiveShadows: false });
    const ms = model.getLocalScale();
    model.setLocalScale(ms.x * EAGLE_SC, ms.y * EAGLE_SC, ms.z * EAGLE_SC);
    model.setLocalPosition(0, -BODY_Y * EAGLE_SC, -BODY_Z * EAGLE_SC);
    const holder = new pc.Entity('kw-eagle', this.host.app), pivot = new pc.Entity('kw-eagle-p', this.host.app);
    holder.addChild(pivot); pivot.addChild(model);
    this.host.app.root.addChild(holder);
    const rig = new EagleRig(model);
    holder.enabled = false;
    return { holder, pivot, rig, owner: -1 };
  }
  private free(m: Eagle): void {
    if (m.slot < 0) return;
    this.pool[m.slot]!.owner = -1; this.pool[m.slot]!.holder.enabled = false; m.slot = -1;
  }
  private scan(hd: pc.Vec3): void {
    const now = Date.now();
    this.near = [];
    for (const m of this.list) {
      if (this.varc(m.nest.dir, hd) < ACT_R && !(this.host.dayOff?.(m.nest.dir) && !this.fighting(m))) { this.near.push(m); continue; }   // NIGHT-MOB 08.12: днём на трёх материках орлов нет (бой доводим)
      this.free(m);
      if (m.mode !== 'dead' || now > m.respawnAt) {
        m.hp = m.max; m.horse = false; m.atkN = 0; m.calm = 0;
        const n = this.host.isNight() ? 'roost' : 'soar';
        if (m.mode !== n) this.set(m, n);
      }
    }
    if (!this.near.length) return;
    if (!this.res) { if (!this.loading) { this.loading = true; void this.host.loadGlb(EAGLE_URL).then((r) => { if (r && !this.destroyed) this.res = r; }); } return; }
    this.near.sort((a, b) => this.varc(a.dir, hd) - this.varc(b.dir, hd));
    for (let i = 0; i < this.near.length; i++) {
      const m = this.near[i]!;
      if (i >= POOL || this.varc(m.dir, hd) > SHOW_R + 30) { if (!this.fighting(m)) this.free(m); continue; }
      if (m.slot >= 0) continue;
      let si = this.pool.findIndex((s) => s.owner < 0);
      if (si < 0 && this.pool.length < POOL) { const s = this.makeSlot(); if (s) { this.pool.push(s); si = this.pool.length - 1; } }
      if (si >= 0) { this.pool[si]!.owner = m.i; m.slot = si; }
    }
  }

  update(dt: number): void {
    if (this.destroyed || !this.list.length) return;
    try {
      const H = this.host, hd = H.heroDir();
      const bp = this.bait?.() ?? null, sc = bp ? bp.clone().normalize() : hd;   // воробей в полёте — орлы живут и видны вокруг него
      this.scanT -= dt;
      if (this.scanT <= 0) { this.scanT = 0.5; this.scan(sc); }
      const safe = H.heroSafe(), map = H.mapMode(), night = H.isNight(), T = Date.now() / 1000;
      for (const m of this.near) {
        const key = 'e' + m.i;
        let ns = m.mode !== 'dead' ? H.netGet?.(key) ?? null : null;
        if (ns && !FIGHT.includes(ns.mo as Mode) && m.mineT && performance.now() - m.mineT < OWN_MS) ns = null;   // SYNC-2512 (MOB-OWN)
        if (ns) this.puppet(m, ns, dt);
        else {
          if (bp && !night && m.slot >= 0 && (m.mode === 'soar' || m.mode === 'return' || m.mode === 'stalk') && this.pos(m).distance(bp) < CHASE_R) this.set(m, 'chase');
          if (m.mode === 'chase') this.chase(m, bp, dt);
          else this.think(m, dt, hd, safe, night, T);
          if (this.fighting(m) || m.mode === 'return') H.netPut?.(key, m.dir, m.fwd, m.mode, 0, m.alt);
        }
        if (m.slot >= 0) this.draw(m, this.pool[m.slot]!, dt, map, sc);
      }
    } catch (e) { console.warn('[eagle]', e); }
  }

  private think(m: Eagle, dt: number, hd: pc.Vec3, safe: boolean, night: boolean, T: number): void {
    const H = this.host;
    m.t += dt; m.calm = Math.max(0, m.calm - dt); m.flinch = Math.max(0, m.flinch - dt);
    if (m.horse && !H.horsePos()) m.horse = false;
    const pr = m.horse ? { p: H.horsePos()!.clone().add(H.horsePos()!.clone().normalize().mulScalar(1.6)), f: null, horse: false } : this.prey();
    const dh = this.arc(m.dir, hd), far = this.arc(m.dir, m.nest.dir) > LEASH;
    if (this.fighting(m) && m.mode !== 'latch' && (safe || dh > LOSE || far)) { this.set(m, 'return'); m.calm = CALM_T; m.horse = false; return; }
    switch (m.mode) {
      case 'soar': {
        const s = this.soarAt(m, T);
        this.setPos(m, s.p); this.turn(m, s.f, dt); m.vy = 0;
        if (night) { this.set(m, 'return'); break; }
        const hz = H.horsePos(), dz = hz ? this.arc(m.dir, hz.normalize()) : Infinity;   // Дрон 01.11: первым заметил питомца (он ближе лорда) — охотится на него
        if (!safe && m.calm <= 0 && m.slot >= 0 && Math.min(dh, dz) < SIGHT * (H.sightMul?.() ?? 1)) { m.atkN = 0; m.horse = dz < dh; this.set(m, 'stalk'); m.dur = STALK_T[0]! + Math.random() * (STALK_T[1]! - STALK_T[0]!); }
        break;
      }
      case 'roost': {
        this.setPos(m, m.nest.dir.clone().mulScalar(this.R() + m.nest.top + BODY_Y * EAGLE_SC)); m.vy = 0;
        if (Math.random() < dt * 0.15) { const f = qa.setFromAxisAngle(m.dir, (Math.random() - 0.5) * 120).transformVector(m.fwd, new pc.Vec3()); m.fwd.copy(f); }
        if (!night) this.set(m, 'return');
        break;
      }
      case 'return': {
        // ночью — на вершину, днём — обратно на свой круг над горой
        const to = night ? m.nest.dir.clone().mulScalar(this.R() + m.nest.top + BODY_Y * EAGLE_SC) : this.soarAt(m, T).p;
        if (this.fly(m, to, RET_V, dt) < 2) { this.set(m, night ? 'roost' : 'soar'); m.hp = m.max; m.atkN = 0; }
        else m.hp = Math.min(m.max, m.hp + 40 * dt);
        break;
      }
      case 'stalk': {
        // кружит над лордом и высматривает
        m.dur -= dt;
        const g = H.ground(hd), c = hd.clone().mulScalar(this.R() + g + STALK_ALT);
        const t1 = new pc.Vec3().cross(hd, Math.abs(hd.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(), t2 = new pc.Vec3().cross(hd, t1);
        const a = T * STALK_V / STALK_R + m.ph;
        const to = c.add(t1.mulScalar(Math.cos(a) * STALK_R)).add(t2.mulScalar(Math.sin(a) * STALK_R));
        this.fly(m, to, this.arc(m.dir, hd) > STALK_R * 2 ? RET_V : STALK_V, dt);
        if (m.dur <= 0 && !safe && !H.heroSafe()) this.set(m, 'dive');
        break;
      }
      case 'dive': {
        const left = this.fly(m, pr.p, DIVE_V, dt, 0.3);
        if (left < 1.4) {
          if (pr.horse && !m.horse) { this.set(m, 'latch'); m.hitT = 0.25; this.host.trick?.('grab', pr.p, 1, m.fwd); }
          else { this.set(m, 'strike'); this.claw(m, pr.horse); }
        } else if (m.t > 6) this.set(m, 'climb');
        break;
      }
      case 'strike':
      case 'hover': {
        // пешего: удар когтями и зависает рядом (тут его достаёт меч), ещё удар — и вверх
        const side = new pc.Vec3().cross(hd, m.fwd).normalize();
        const to = pr.p.clone().add(hd.clone().mulScalar(0.9)).add(side.mulScalar(Math.sin(m.t * 1.7) * 1.2)).sub(m.fwd.clone().mulScalar(1.6));
        this.fly(m, to, 6, dt, 0.3);
        const f = pr.p.clone().sub(this.pos(m)); f.sub(m.dir.clone().mulScalar(f.dot(m.dir)));
        if (f.lengthSq() > 1e-4) this.turn(m, f.normalize(), dt);
        if (m.mode === 'strike' && m.t > 0.4) this.set(m, 'hover');
        if (m.mode === 'hover' && m.t > HOVER_T) { if (Math.random() < 0.6) this.claw(m, false); m.atkN++; this.set(m, 'climb'); }
        break;
      }
      case 'latch': {
        // вцепился в коня под седоком: сидит на крупе, бьёт крыльями и терзает когтями
        const mt = H.mount();
        if (!mt) { m.atkN++; this.set(m, 'climb'); break; }
        this.setPos(m, mt.p.clone().add(mt.p.clone().normalize().mulScalar(BODY_Y * EAGLE_SC * 0.6)));
        this.turn(m, mt.f, dt * 3);
        m.hitT -= dt;
        if (m.hitT <= 0) { m.hitT = LATCH_EVERY; this.claw(m, true); }
        if (m.t > LATCH_T) { m.atkN++; this.set(m, 'climb'); }
        break;
      }
      case 'climb': {
        const up = this.pos(m).add(m.fwd.clone().mulScalar(10)).add(m.dir.clone().mulScalar(STALK_ALT));
        this.fly(m, up, CLIMB_V, dt);
        if (m.alt - H.ground(m.dir) > STALK_ALT - 2 || m.t > 3) {
          if (m.atkN >= ATTACKS) { this.set(m, 'return'); m.calm = CALM_T; m.horse = false; }
          else { this.set(m, 'stalk'); m.dur = 2.5 + Math.random() * 3; }
        }
        break;
      }
      case 'dead': {
        // падает камнем и лежит; потом возрождается над своей горой
        const g = this.gnd(m) + 0.25;
        if (m.alt > g) { m.vy -= 12 * dt; m.alt = Math.max(g, m.alt + m.vy * dt); } else m.vy = 0;
        if (Date.now() > m.respawnAt) { m.hp = m.max; m.calm = 10; m.atkN = 0; const s = this.soarAt(m, T); this.setPos(m, s.p); this.set(m, night ? 'return' : 'soar'); }
        break;
      }
    }
  }
  /** Олег 21.10 (ночь): погоня за воробьём. Догнал — схватил (воробей пропадает), потерял или устал — назад к горе. */
  private chase(m: Eagle, bp: pc.Vec3 | null, dt: number): void {
    m.t += dt;
    if (!bp || m.t > CHASE_T || this.pos(m).distance(bp) > CHASE_R * 1.8) { this.set(m, 'return'); m.calm = CALM_T; return; }
    if (this.fly(m, bp, CHASE_V, dt, 0.5) < CATCH_R) {
      this.host.trick?.('grab', bp, 1, m.fwd);
      this.onCatch?.(bp.clone());
      this.set(m, 'climb'); m.atkN = ATTACKS;
    }
  }
  /** Удар когтями: по коню под седоком или по пешему лорду (прыжок — увернулся). */
  private claw(m: Eagle, horse: boolean): void {
    const H = this.host, atk = atkOf(m.lvl);
    H.trick?.('swing', this.pos(m), 1, m.fwd);
    if (m.horse) { H.hurtHorse(atk); return; }
    if (horse) { H.clawMount(atk); return; }
    if (H.heroSafe() || H.heroJumping()) return;
    if (this.pos(m).distance(H.heroPos()) > 4.5) return;
    H.hurtHero(H.dmg(atk * (H.mobK?.() ?? 1), H.heroDef()).dmg, t('k.eagle_won'));
    H.thorns?.((a) => this.meleeHit(m, a));
  }

  private draw(m: Eagle, sl: Slot, dt: number, map: boolean, at: pc.Vec3): void {
    const H = this.host, h = sl.holder;
    const vis = !map && !(m.mode === 'dead' && m.t > 25) && this.varc(m.dir, at) < SHOW_R + 20;
    if (h.enabled !== vis) h.enabled = vis;
    if (!vis) return;
    h.setPosition(this.pos(m));
    H.orient(h, m.dir, 0, m.fwd);
    const mo = m.mode, upright = mo === 'latch' || mo === 'roost' || mo === 'hover' || mo === 'strike' || (mo === 'dead' && m.alt - this.gnd(m) < 0.5);
    // наклон тела: в полёте горизонтально, в пике — клювом вниз, набирая высоту — вверх; на коне/на вершине/в зависании — почти стоя
    const k = Math.max(-1, Math.min(1, m.vy / 15));
    let pitch = upright ? (mo === 'hover' || mo === 'strike' ? 14 : 4) : FLY_PITCH - k * 35;
    if (mo === 'dead') pitch = upright ? 4 : 70;
    sl.pivot.setLocalEulerAngles(0, 0, 0);
    sl.pivot.rotateLocal(pitch - 18 * Math.min(1, m.flinch / 0.2), 0, upright ? 0 : m.bank);
    if (mo === 'dead' && upright) sl.pivot.rotateLocal(0, 0, 80);   // лежит на боку
    // крылья: парит — почти неподвижно, изредка пара взмахов; в пике — прижаты; в бою — мощно и часто
    const T = performance.now() / 1000, glideBeat = Math.max(0, Math.sin(T * 0.9 + m.ph * 5)) > 0.93;
    let hz = 0, amp = 0, spread = 1, tuck = 0, fold = 0, claw = 0;
    switch (mo) {
      case 'soar': case 'stalk': hz = glideBeat ? 2.4 : 0; amp = glideBeat ? 26 : 0; break;
      case 'return': hz = 2.6; amp = 28; break;
      case 'climb': hz = 3.0; amp = 36; break;
      case 'chase': hz = 3.6; amp = 40; claw = Math.min(1, m.t); break;
      case 'dive': tuck = Math.min(1, m.t * 2); spread = 0.4; claw = Math.max(0, Math.min(1, (m.t - 0.4) * 2)); break;
      case 'strike': case 'hover': hz = 3.4; amp = 42; claw = 1; break;
      case 'latch': hz = 3.8; amp = 45; claw = 1; break;
      case 'roost': fold = 1; spread = 0; break;
      case 'dead': fold = 0.6; spread = 0.3; break;
    }
    sl.rig.update(dt, { axPitch: upright ? 4 : FLY_PITCH, hz, amp, spread, tuck, fold, claw, neck: upright ? (mo === 'roost' ? 10 : 0) : 45 });
    if (mo !== 'dead' && (this.fighting(m) || m.hp < m.max) && this.arc(m.dir, H.heroDir()) < 90) {
      H.tag('eagle' + m.slot, this.pos(m).add(m.dir.clone().mulScalar(1.2)),
        `<div style="font:900 13px system-ui,sans-serif;color:#f3e6c8;text-align:center;text-shadow:0 1px 3px #000,0 0 8px #000">🦅 ${mobName(t('k.eagle'), m.lvl, m)}</div>`
        + H.hpBar(m.hp, m.max, 'linear-gradient(90deg,#4a3418,#c89a4a)'));
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const s of this.pool) { try { s.holder.destroy(); } catch { /* */ } }
    this.pool = [];
  }
}

// ── Риг орла: кости Meshy SmartRig (имена стабильны). Крыло: плечо → локоть → кисть (маховые перья висят вниз). ──
// Повороты заданы в осях скелета (X — вправо, Y — вверх, Z — к клюву) и переводятся в локальные оси кости по bind-позе.
// F — продольная ось тела (вокруг неё машут крылья), U — «вверх» тела; обе зависят от наклона корпуса (axPitch).
const WING_L = ['Bone_021', 'Bone_020', 'Bone_019'];
const WING_R = ['Bone_025', 'Bone_024', 'Bone_023'];
const LEGS = ['Bone_007', 'Bone_011'];
const NECK = 'Bone_017';
const TAIL = 'Bone_014';
interface EBone { e: pc.GraphNode; bind: pc.Quat; inv: pc.Quat }
export interface EaglePose { axPitch: number; hz: number; amp: number; spread: number; tuck: number; fold: number; claw: number; neck: number }

export class EagleRig {
  private b = new Map<string, EBone>();
  private ok = false;
  private ph = Math.random();
  private ampS = 0; private spreadS = 1; private tuckS = 0; private foldS = 0; private clawS = 0; private neckS = 0; private axS = FLY_PITCH;
  private readonly q = new pc.Quat(); private readonly qr = new pc.Quat(); private readonly v = new pc.Vec3();
  private readonly F = new pc.Vec3(); private readonly U = new pc.Vec3();

  constructor(root: pc.Entity) {
    try {
      const top = root.findByName('Bone_000'), space = top?.parent;
      if (!space) return;
      const sInv = new pc.Quat().copy(space.getRotation()).invert();
      for (const n of [...WING_L, ...WING_R, ...LEGS, NECK, TAIL]) {
        const e = root.findByName(n);
        if (!e) return;
        // поворот кости в пространстве скелета (bind) — обратный нужен, чтобы перевести ось скелета в локальные оси кости
        const w = new pc.Quat().mul2(sInv, e.getRotation());
        this.b.set(n, { e, bind: e.getLocalRotation().clone(), inv: w.invert() });
      }
      this.ok = true;
    } catch { this.ok = false; }
  }
  /** Локальный поворот кости: bind · R(ось1, град1) · R(ось2, град2)… (оси — в пространстве скелета). */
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
  /** Взмах: +1 — крылья вверху, −1 — внизу; гребок вниз быстрее (55% цикла), вверх — медленнее. */
  private static stroke(ph: number): number {
    const f = ((ph % 1) + 1) % 1, D = 0.45;
    return f < D ? Math.cos(Math.PI * f / D) : -Math.cos(Math.PI * (f - D) / (1 - D));
  }
  update(dt: number, s: EaglePose): void {
    if (!this.ok) return;
    const k = Math.min(1, dt * 5);
    this.ampS += (s.amp - this.ampS) * Math.min(1, dt * 3);
    this.spreadS += (s.spread - this.spreadS) * k; this.tuckS += (s.tuck - this.tuckS) * k;
    this.foldS += (s.fold - this.foldS) * k; this.clawS += (s.claw - this.clawS) * k;
    this.neckS += (s.neck - this.neckS) * k; this.axS += (s.axPitch - this.axS) * k;
    // без взмахов фаза плавно доходит до «крылья чуть вверх» (парение с поднятыми крыльями)
    if (s.hz > 0) this.ph += s.hz * dt;
    else { const f = this.ph % 1, to = 0.98; this.ph += Math.min(0.5 * dt, Math.abs(to - f) < 0.5 ? (to - f) * k : 0); }
    const th = this.axS * Math.PI / 180;
    this.F.set(0, Math.sin(th), Math.cos(th)); this.U.set(0, Math.cos(th), -Math.sin(th));
    const A = this.ampS, sp = this.spreadS, tu = this.tuckS, fo = this.foldS;
    const a0 = EagleRig.stroke(this.ph) * A + 6 * (1 - fo);            // плечо (+ лёгкое «V» при парении)
    const a1 = EagleRig.stroke(this.ph - 0.07) * A * 0.45;              // локоть — с запаздыванием
    const a2 = EagleRig.stroke(this.ph - 0.14) * A * 0.35;              // кисть — хлёст
    const down = 40 * fo;                                               // сложены (сидит): крыло опущено вдоль тела
    const sweep = 35 * tu;                                              // в пике — заведены назад
    const X = pc.Vec3.RIGHT;
    for (const [names, sg] of [[WING_L, -1], [WING_R, 1]] as [string[], number][]) {
      this.set(names[0]!, [[this.F, sg * (a0 - down)], [this.U, sg * sweep]]);
      this.set(names[1]!, [[this.F, sg * a1]]);
      this.set(names[2]!, [[this.F, sg * (25 * sp + a2)], [this.U, -sg * 85 * sp * (1 - 0.6 * tu)]]);
    }
    // лапы: в полёте поджаты назад, в атаке — когтями вперёд; стоя — как в позе модели
    const air = Math.max(0, Math.min(1, this.axS / FLY_PITCH));
    const leg = 60 * air * (1 - this.clawS) - 45 * this.clawS;
    for (const n of LEGS) this.set(n, [[X, leg]]);
    this.set(NECK, [[X, -this.neckS]]);
    this.set(TAIL, [[this.F, Math.sin(this.ph * 0.5 * Math.PI * 2) * 3 * air]]);
  }
}

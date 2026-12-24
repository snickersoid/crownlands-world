// Олег 21.10: бурый медведь. Большой, живёт в лесах и у гор на всех четырёх материках (логова раскладывает
// kingdom-world.ts: bearDens). Повадки охотника: бродит у логова, принюхивается, замечает лорда — подкрадывается,
// потом бросается рывком, бьёт лапой, каждый третий удар — встаёт на дыбы и ревёт (удар сильнее). Охотится и на
// оленей и волков, медведи дерутся между собой за участок (environment/brawl.ts: все против всех, слабый отступает).
// Уровень у каждого свой (15–40), с COOP-BEAR 24.12 — от места логова, у всех лордов один; от уровня — размер, жизни, сила.
// Убил лорд — со зверя падают шкуры, 3 (иногда 5) (HIDE-ALL 28.11; surv:kw-bear, синхронизируется с профилем; сорт по уровню).
// Модель: Meshy text-to-3d bear_a → упрощена и ригнута своим скелетом (/root/work/bear: gen.mjs, simp.mjs, rig.py).
import * as pc from 'playcanvas';
import { viewArc } from './scout-view';   // Олег 22.10: мобы видны и у воробья-разведчика
import { Q_LEVEL } from './quality';
import { t, currentLang } from '../i18n';
import { mobName } from '../mob-name';   // MOB-NAME
import { mobCrown } from '../mob-reward';
import { RARE_K, RARE_SC, rareTier, rareTagHtml, rareName, rareArmDmg, rareDodge, rareRage, RARE_RAGE_K } from '../mob-rare';   // MOB-RARE 10.12   // RARE-SKILL 10.12   // COOP-BEAR 24.12: редкость от логова
import type { MorakHost, NetMob } from './moraks';
import { BeastRig } from '../entities/beast-rig';
import { WolfHowl } from '../audio/wolf-howl';
import { Brawl, Grudge, type Fighter } from './brawl';
import { questKill } from './quests';   // RANK-Q 17.12
import { qiTagHtml, qiGlow } from '../qi-mark';   // QI-GUIDE 17.12   // QI-LIT 18.12

// ══ Параметры (крутить здесь) ══
export const BEARS_ON: boolean = true;
const BEAR_URL = 'assets/models/bear.glb';
const LVL_MIN = 15, LVL_MAX = 60, LVL_MAX_MAIN = 35;   // LVL35-2411 (Дрон 24.11): вне Кагуна не выше 35 ур.   // LVL42-2311 (Олег 23.11): вне Кагуна медведь не выше 42 ур.   // Олег 22.10: до 60, с 50 ур. падает шкура-трофей (RUG_LVL)
const RUG_LVL = 50;
const GRAB_T = 3.2, GRAB_K = 0.5;              // Олег 22.10: схватил пастью — держит и мотает 3.2 с, снимает 50% жизни; раз за схватку
const SC0 = 2.0, SC1 = 2.7;                   // масштаб модели (длина 1.8 → 3.6…4.9 м) от слабого к сильному
const R_BODY = 0.55;                          // радиус тела на единицу масштаба
const WALK = 1.5, PROWL = 2.4, CHARGE = 9.6, CHASE = 6.9, BACK = 3.2, FLEE = 7.5;   // лорд бегом 8.5 — от рывка не уйти, от погони можно
const CHARGE_T = 4.5;                         // с — рывок, дальше устаёт до погони
const SWING = 1.7, HIT_AT = 0.55;             // удар лапой: полный цикл и момент удара (доля)
const MAUL_EVERY = 3, MAUL_K = 1.7;           // каждый третий — на дыбах, сильнее
const ROAM_R = 38, LEASH = 85, LOSE = 46;     // бродит у логова; дальше от логова не гонится; потерял лорда
const PREY_R = 34;                            // видит оленя/волка/чужого медведя
const RESPAWN = 6 * 60;                       // с
const SHOW_R = [110, 140, 170, 200][Q_LEVEL] ?? 140, ACT_R = 320;   // Олег 22.10: видно издалека
const POOL = [3, 4, 5, 6][Q_LEVEL] ?? 4;
const HEAR_R = 70;
const KEY = 'surv:kw-bear';                   // { n: шкур всего, g: [обычных, густых, матёрых] }
// COOP-BEAR 24.12 (Дрон, вариант А: «нельзя убивать зверей с друзьями, тимейт не видит, с кем я воюю»): медведь общий для всех лордов.
// Ключ 'b'+номер логова от его места; уровень и редкость — от этого номера (у всех одинаковые, до 24.12 бросались у каждого свои);
// урон и смерть — через общий счёт сервера (mobHit / applyMobs, как у волков), добыча — всем, кто бил, поровну (остаток и трофей — добившему);
// в бою медведя ведёт игра того лорда, с кем он дерётся (netPut), у остальных он повторяет его движения (puppet).
const OWN_MS = 8000;                          // как MOB_OWN_MS: после моего удара чужое ведение без боя мой ИИ не перебивает
const NET_MODES = new Set<string>(['prowl', 'charge', 'chase', 'fight', 'flee', 'back', 'grab']);
const NET_FIGHT = new Set<string>(['charge', 'chase', 'grab']);
const denSeed = (d: pc.Vec3): number => {
  let h = Math.imul(Math.round(d.x * 1e4), 73856093) ^ Math.imul(Math.round(d.y * 1e4), 19349663) ^ Math.imul(Math.round(d.z * 1e4), 83492791);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) % 1e9;
};
const seedU = (s: number): number => { let h = Math.imul((s >>> 0) ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

export interface BearDen { dir: pc.Vec3; mount: boolean; kg?: boolean; day?: boolean }   // DAY-BEAR 28.11: day — дневной медведь материков (сам не нападает, ночью его нет)
export interface BearHost extends MorakHost {
  dens(): BearDen[];
  /** Где медведю можно стоять (суша, не дома/заборы/участки/Остров/Могильник). */
  free(d: pc.Vec3): boolean;
  say(msg: string): void;
  /** LAND-TAX 16.12: сколько из n шкур (вид res) остаётся лорду после налога гектара. */
  landCut?(res: string, n: number): number;
}

type Mode = 'roam' | 'idle' | 'prowl' | 'charge' | 'chase' | 'fight' | 'flee' | 'back' | 'dead' | 'grab';
interface Bear {
  i: number; home: pc.Vec3; mount: boolean; lvl: number; sc: number; hpMax: number; atk: number; def: number; sense: number;
  dir: pc.Vec3; fwd: pc.Vec3; mode: Mode; t: number; hp: number; goal: pc.Vec3 | null; slot: number; respawnAt: number;
  swingT: number; hitDone: boolean; swings: number; rear: number; roar: number; spd: number; sndT: number; flinch: number;
  foe: Fighter | null; grudge: Grudge; me: Fighter; byHero: boolean; lootT: number;
  grabbed: boolean; held: boolean; mouth: number;
  loot: { g: number; pn: number; lvl: number; rug: boolean } | null;   // LOOT-BODY 28.11: добыча в теле   // COOP-BEAR: rug — трофей (только добившему)
  key: string; seed: number; hitT: number; mine: boolean; gv: boolean; pup: boolean;   // COOP-BEAR 24.12: общий ключ, мой удар, я добил, добыча выдана, ведёт другой
  day: boolean;   // DAY-BEAR 28.11
  rt: number;     // MOB-RARE 10.12 (Дрон): редкость (0 обычный … 3 легендарный), бросается заново при каждом появлении
  hid?: boolean;  // BEAR-QG 18.12: медведь сейчас спрятан (ночь у дневного, логово на участке/за забором) — стрелка квеста его не берёт
}
interface Slot { holder: pc.Entity; body: pc.Entity; rig: BeastRig; owner: number }

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
/** Сорт шкуры по уровню зверя: 0 — обычная, 1 — густая, 2 — матёрого. */
export const peltGrade = (lvl: number): number => (lvl >= 33 ? 2 : lvl >= 24 ? 1 : 0);
export function peltsGet(): { n: number; g: number[] } {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    const g = Array.isArray(o.g) ? [0, 1, 2].map((k) => Math.max(0, Math.floor(Number(o.g[k]) || 0))) : [0, 0, 0];
    return { n: g[0]! + g[1]! + g[2]!, g };
  } catch { return { n: 0, g: [0, 0, 0] }; }
}
function peltRaw(): Record<string, unknown> { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } }
/** Олег 22.10: шкур-трофеев (с медведей от 50 ур.) — для «Хозяйства». */
export function rugsGet(): number { return Math.max(0, Math.floor(Number(peltRaw().r) || 0)); }
/** Дрон 23.10 (4): бросок из сумки на землю и подбор с земли. kind: 'pelt0'..'pelt2' (шкуры по сортам) или 'rug' (трофей). */
export function peltsTake(kind: string): number {
  const p = peltsGet(), raw = peltRaw();
  let q = 0;
  if (kind === 'rug') { q = rugsGet(); raw.r = 0; }
  else { const g = Number(kind.slice(4)); if (!(g >= 0 && g <= 2)) return 0; q = p.g[g]!; p.g[g] = 0; }
  if (q <= 0) return 0;
  try { localStorage.setItem(KEY, JSON.stringify({ ...raw, n: p.g[0]! + p.g[1]! + p.g[2]!, g: p.g })); } catch { /* */ }
  return q;
}
export function peltsGive(kind: string, q: number): void {
  const p = peltsGet(), raw = peltRaw();
  if (kind === 'rug') raw.r = rugsGet() + q;
  else { const g = Number(kind.slice(4)); if (!(g >= 0 && g <= 2)) return; p.g[g]! += q; }
  try { localStorage.setItem(KEY, JSON.stringify({ ...raw, n: p.g[0]! + p.g[1]! + p.g[2]!, g: p.g })); } catch { /* */ }
}
/** Дрон 23.10 (13): шкуры и трофеи на своём квадрате — [обычные, густые, матёрые, трофеи], поле sq того же ключа. */
export function sqPeltsGet(): number[] { const a = peltRaw().sq; return [0, 1, 2, 3].map((i) => Math.max(0, Math.floor(Number(Array.isArray(a) ? a[i] : 0) || 0))); }
/** Всё из сумки — на квадрат. Возвращает, сколько переложено по тем же местам. */
export function sqPeltsPutAll(): number[] {
  const mv = [peltsTake('pelt0'), peltsTake('pelt1'), peltsTake('pelt2'), peltsTake('rug')];
  if (mv.some((v) => v > 0)) { const s = sqPeltsGet().map((v, i) => v + mv[i]!); try { localStorage.setItem(KEY, JSON.stringify({ ...peltRaw(), sq: s })); } catch { /* */ } }
  return mv;
}
/** Дрон 29.10 (4): из сумки на квадрат все шкуры ('pelt') или все трофеи ('rug'). */
export function sqPeltsPut(kind: 'pelt' | 'rug'): number[] {
  const mv = kind === 'rug' ? [0, 0, 0, peltsTake('rug')] : [peltsTake('pelt0'), peltsTake('pelt1'), peltsTake('pelt2'), 0];
  if (mv.some((v) => v > 0)) { const s = sqPeltsGet().map((v, i) => v + mv[i]!); try { localStorage.setItem(KEY, JSON.stringify({ ...peltRaw(), sq: s })); } catch { /* */ } }
  return mv;
}
/** С квадрата в сумку q штук вида kind ('pelt0'..'pelt2' | 'rug'). Возвращает, сколько взято. */
export function sqPeltsTake(kind: string, q: number, bag = true): number {   // LTHP-SQ2 21.11: bag=false — со склада без сумки (Переработка шкур)
  const i = kind === 'rug' ? 3 : Number(kind.slice(4)), s = sqPeltsGet();
  if (!(i >= 0 && i <= 3)) return 0;
  const n = Math.min(s[i]!, Math.max(0, Math.floor(q)));
  if (n <= 0) return 0;
  s[i]! -= n;
  try { localStorage.setItem(KEY, JSON.stringify({ ...peltRaw(), sq: s })); } catch { /* */ }
  if (bag) peltsGive(kind, n);
  return n;
}/** LTHP-SQ2 21.11: вернуть на склад n шкур вида kind (откат списания по закону ресурсов). */
export function sqPeltsAdd(kind: string, n: number): void {
  const i = kind === 'rug' ? 3 : Number(kind.slice(4)), s = sqPeltsGet(), q = Math.max(0, Math.floor(n));
  if (!(i >= 0 && i <= 3) || q <= 0) return;
  s[i]! += q;
  try { localStorage.setItem(KEY, JSON.stringify({ ...peltRaw(), sq: s })); } catch { /* */ }
}

// BQ 20.11 (Олег): квесты про медведей — сколько медведей убил лорд с этой версии: k — всех, o — матёрых (шкура сорта 2)
const BQ_KEY = 'surv:kw-bq';
export function bearQ(): { k: number; o: number } { try { const o = JSON.parse(localStorage.getItem(BQ_KEY) || '{}') || {}; return { k: Math.max(0, Math.floor(Number(o.k) || 0)), o: Math.max(0, Math.floor(Number(o.o) || 0)) }; } catch { return { k: 0, o: 0 }; } }
function bearQAdd(lvl: number): void { const q = bearQ(); q.k++; if (peltGrade(lvl) === 2) q.o++; try { localStorage.setItem(BQ_KEY, JSON.stringify(q)); } catch { /* */ } }
// HIDE-ALL 28.11 (Дрон): шкура падает с медведя, волка и оленя: олень 1 (иногда 2), волк 2 (иногда 3), медведь 3 (иногда 5); сорт по уровню зверя.
export const PELT_DROP: Record<'deer' | 'wolf' | 'bear', [number, number]> = { deer: [1, 2], wolf: [2, 3], bear: [3, 5] };
export const PELT_LUCK = 0.25;   // шанс выпасть больше
export const peltRoll = (sp: 'deer' | 'wolf' | 'bear'): number => PELT_DROP[sp][Math.random() < PELT_LUCK ? 1 : 0];
/** HIDE-ALL: n шкур сорта по уровню зверя — в сумку (surv:kw-bear). */
export function peltDrop(lvl: number, n: number): void {
  const p = peltsGet(); p.g[peltGrade(lvl)]! += n;
  try { localStorage.setItem(KEY, JSON.stringify({ ...peltRaw(), n: p.g[0]! + p.g[1]! + p.g[2]!, g: p.g })); } catch { /* */ }
}
function peltAdd(lvl: number, n = 1): void {
  const p = peltsGet(); p.g[peltGrade(lvl)]! += n;
  const r = rugsGet() + (lvl >= RUG_LVL ? 1 : 0);
  try { localStorage.setItem(KEY, JSON.stringify({ ...peltRaw(), n: p.g[0]! + p.g[1]! + p.g[2]!, g: p.g, r })); } catch { /* */ }
}

export class Bears {
  private h: BearHost;
  private list: Bear[] = [];
  private byKey = new Map<string, Bear>();   // COOP-BEAR 24.12: общий ключ → медведь
  private near: Bear[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private loading = false;
  private scanT = 0;
  private denT = 0;
  private destroyed = false;
  private roarSnd: WolfHowl | null = null;
  private growlSnd: WolfHowl | null = null;
  private hurtSnd: WolfHowl | null = null;

  constructor(h: BearHost) {
    this.h = h;
    try {
      this.roarSnd = new WolfHowl('assets/sfx/roar_1.mp3', 0.1);
      this.growlSnd = new WolfHowl('assets/sfx/growl_2.mp3', 0.12);
      this.hurtSnd = new WolfHowl('assets/sfx/beast_hurt_1.mp3', 0.12);
    } catch { /* звук не обязателен */ }
  }

  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.h.R; }
  private varc(a: pc.Vec3, b: pc.Vec3): number { return viewArc((x, y) => this.arc(x, y), a, b); }   // до лорда или воробья
  private anyTan(d: pc.Vec3): pc.Vec3 { return new pc.Vec3().cross(d, Math.abs(d.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(); }
  private basis(d: pc.Vec3): [pc.Vec3, pc.Vec3] { const a = this.anyTan(d); return [a, new pc.Vec3().cross(d, a).normalize()]; }
  private tanTo(from: pc.Vec3, to: pc.Vec3): pc.Vec3 | null {
    const v = to.clone().sub(from);
    v.sub(from.clone().mulScalar(v.dot(from)));
    return v.lengthSq() < 1e-14 ? null : v.normalize();
  }
  private rad(m: Bear): number { return R_BODY * m.sc; }
  private reach(m: Bear): number { return 0.95 * m.sc + 0.6; }
  private hgt(m: Bear): number { return 1.14 * m.sc; }
  private pos(m: Bear, lift = 0): pc.Vec3 { return m.dir.clone().mulScalar(this.h.R + this.h.ground(m.dir) + lift); }
  private alive(m: Bear): boolean { return m.mode !== 'dead'; }
  private set(m: Bear, mode: Mode): void {
    if (m.held && mode !== 'grab') { m.held = false; this.h.holdHero?.(null); }   // отпустил лорда
    if (mode === 'back' || mode === 'roam') m.grabbed = false;   // схватка кончилась — бросок снова доступен
    m.mode = mode; m.t = 0;
  }
  private name(m: Bear): string { return t(peltGrade(m.lvl) === 2 ? 'k.bear_old' : 'k.bear_name'); }

  /** Новый зверь у логова: уровень случайный (сильные реже). */
  private roll(m: Bear): void {
    const top = (m as unknown as { kg?: boolean }).kg ? LVL_MAX : LVL_MAX_MAIN;
    const lvl = LVL_MIN + Math.floor((top - LVL_MIN + 1) * Math.pow(seedU(m.seed), 1.6));   // COOP-BEAR 24.12: от логова, у всех один
    const k = Math.min(1, (lvl - LVL_MIN) / 25);
    m.lvl = lvl; m.sc = SC0 + (SC1 - SC0) * k + 0.4 * Math.max(0, (lvl - 40) / 20);
    m.rt = rareTier(m.seed); const rk = RARE_K[m.rt]!; m.sc *= RARE_SC[m.rt]!;   // MOB-RARE 10.12 (Дрон): редкий медведь — жизни и удар ×3/×6/×10, крупнее   // COOP-BEAR 24.12: редкость от логова
    m.mine = false; m.gv = false; m.pup = false;   // COOP-BEAR
    m.hpMax = Math.round(140 * lvl * rk); m.atk = Math.round((28 + 1.6 * lvl) * rk); m.def = Math.round(35 + 1.4 * lvl);
    m.sense = 20 + lvl * 0.3;
    m.hp = m.hpMax; m.dir = m.home.clone(); m.fwd = this.anyTan(m.home); m.goal = null; m.foe = null; m.grudge.clear();
    m.swings = 0; m.rear = 0; m.roar = 0; m.byHero = false; m.lootT = 0; m.grabbed = false; m.mouth = 0; m.loot = null;
    if (m.held) { m.held = false; this.h.holdHero?.(null); }
    this.set(m, 'roam');
  }
  private build(): void {
    const dens = this.h.dens();
    if (!dens.length) return;
    dens.forEach((dn, i) => {
      const seed = denSeed(dn.dir);   // COOP-BEAR 24.12
      const m = { i, home: dn.dir.clone(), mount: dn.mount, kg: !!dn.kg, day: !!dn.day, grudge: new Grudge(), slot: -1, respawnAt: 0, swingT: 0, hitDone: false, spd: 0, sndT: rnd(2, 8), flinch: 0, held: false, seed, key: 'b' + seed, hitT: 0 } as unknown as Bear;
      this.byKey.set(m.key, m);   // COOP-BEAR
      const self = this;
      m.me = {
        kind: 'bear', get lvl() { return m.lvl; }, get r() { return self.rad(m); },
        dir: () => m.dir, alive: () => this.alive(m), hpK: () => m.hp / m.hpMax,
        hurt: (atk: number, from: Fighter) => this.hurtBy(m, atk, from),
      };
      this.roll(m);
      this.list.push(m);
    });
  }

  // ── бой с лордом ──
  // LOOT-BODY 28.11 (Дрон: «само в сумку ничего, всё лежит в трупе»): золото, шкуры и трофей лежат в теле медведя,
  // тело не пропадает, пока его не обыскали (до возрождения). Забирает тот, кто откроет тело: лорд тапом / кнопкой или питомец.
  private give(m: Bear, n = 1): void {
    const H = this.h;
    if (m.gv) return;   // COOP-BEAR 24.12: добыча за эту смерть уже выдана (ответ сервера и запасной таймер)
    m.gv = true;
    H.killXp(m.lvl, m.hpMax, false, RARE_K[m.rt]!);   // RARE-SKILL 10.12 (Дрон): опыт ×во столько же, во сколько больше жизней
    const g0 = mobCrown(m.lvl, peltGrade(m.lvl) === 2) * RARE_K[m.rt]!, p0 = peltRoll('bear') * RARE_K[m.rt]!;   // MOB-RARE 10.12: золото и шкуры ×редкость
    const k = Math.max(1, Math.floor(n)), mine = k === 1 || m.mine;   // COOP-BEAR 24.12: бивших k — каждому доля, остаток и трофей добившему (сумма не растёт)
    m.loot = { g: Math.floor(g0 / k) + (mine ? g0 % k : 0), pn: Math.floor(p0 / k) + (mine ? p0 % k : 0), lvl: m.lvl, rug: mine && m.lvl >= RUG_LVL };
    if (k > 1) H.toast('👥 ' + t('k.loot_split', { n: String(k) }));
    try { window.dispatchEvent(new CustomEvent('kw-bear-kill', { detail: m.lvl })); } catch { /* */ }   // OILFULL 23.11: лист чертежа у медведя 24+
    bearQAdd(m.lvl);   // BQ 20.11
    questKill('bear', m.rt);   // RANK-Q 17.12: медведь — сервер бросит шанс квестового предмета звания
    H.toast(`☠️ ${m.rt ? rareName(m.rt, currentLang() === 'ru') + ' · ' : ''}${this.name(m)} · ⚰️ ${t('k.loot')}`);   // MOB-RARE 10.12
    m.lootT = 1;
  }
  /** LOOT-BODY 28.11: тела медведей с добычей (для тапа, кнопки, питомца и меток). */
  lootSpots(): { i: number; pos: pc.Vec3; g: number; pn: number }[] {
    const out: { i: number; pos: pc.Vec3; g: number; pn: number }[] = [];
    for (const m of this.list) if (m.mode === 'dead' && m.loot) out.push({ i: m.i, pos: this.pos(m), g: m.loot.g, pn: m.loot.pn });
    return out;
  }
  /** LOOT-BODY 28.11: обыскать тело медведя — всё из него в сумку. Текст для всплывашки или ''. */
  lootTake(i: number): string {
    const m = this.list.find((x) => x.i === i);
    if (!m || m.mode !== 'dead' || !m.loot) return '';
    const L = m.loot, H = this.h;
    m.loot = null;
    const g = H.reward(L.g, 'bear');   // MOB-RARE 10.12: свой потолок на сервере (drop.src.bear)
    const pn = H.landCut ? H.landCut('pelt' + peltGrade(L.lvl), L.pn) : L.pn, rug = L.rug ? (H.landCut ? H.landCut('rug', 1) : 1) : 0;   // LAND-TAX 16.12: доля хозяину гектара или королю   // COOP-BEAR: трофей — добившему
    if (rug > 0) peltAdd(L.lvl, pn); else peltDrop(L.lvl, pn);
    const pk = ['k.bear_pelt', 'k.bear_pelt_thick', 'k.bear_pelt_old'][peltGrade(L.lvl)]!;
    const tx = `+${g} 🪙  ·  🧶 ${t(pk)} +${pn}` + (rug > 0 ? `  ·  🏆 ${t('k.bear_trophy')} +1` : '') + (pn < L.pn ? `  ·  🏰 −${L.pn - pn}` : '');   // LAND-TAX 16.12
    H.toast(`🐻 ${tx}`);
    H.floatText(this.pos(m, this.hgt(m) + 1.2), `🧶 ${t(pk)} ×${pn}`, '#e8c08a', true);
    return tx;
  }
  private die(m: Bear, byHero: boolean): void {
    m.hp = 0; this.set(m, 'dead');   // set() отпускает лорда, если держал
    m.byHero = byHero; m.respawnAt = Date.now() + (this.h.resp?.(m.home, RESPAWN) ?? RESPAWN) * 1000; m.foe = null;
    this.sound(this.hurtSnd, m, 1.1);
    if (byHero) this.give(m);
  }
  private takeHit(m: Bear, atk: number): { dmg: number; kill: boolean } {
    const H = this.h, r = H.dmg(atk, m.def);
    if (m.rt && rareDodge(m.rt)) { H.floatText(this.pos(m, this.hgt(m) + 0.5), currentLang() === 'ru' ? '💨 Уворот' : '💨 Dodge', '#cfd8e6', false); return { dmg: 0, kill: false }; }   // RARE-SKILL 10.12
    const rgA = rareRage(m.rt, m.hp / m.hpMax); r.dmg = rareArmDmg(m.rt, r.dmg);   // RARE-SKILL 10.12: Толстая шкура
    m.hp -= r.dmg; m.flinch = rareRage(m.rt, m.hp / m.hpMax) ? 0 : 0.25;   // RARE-SKILL 10.12: в ярости не вздрагивает
    if (!rgA && m.hp > 0 && rareRage(m.rt, m.hp / m.hpMax)) H.floatText(this.pos(m, this.hgt(m) + 1.4), currentLang() === 'ru' ? '🔥 Ярость!' : '🔥 Rage!', '#ff7a3a', true);   // RARE-SKILL 10.12
    if (m.slot >= 0) H.flash?.(this.pool[m.slot]?.holder, r.crit);
    H.floatText(this.pos(m, this.hgt(m) + 0.5), `${r.dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    H.hitAt?.(this.pos(m, this.hgt(m) * 0.6), 'flesh');
    m.hitT = performance.now();   // COOP-BEAR 24.12: мой удар — общий счёт сервера; добычу при общем бое выдаёт ответ сервера (give(n) через net())
    const net = H.mobHit(m.key, r.dmg, m.hpMax, m.hp <= 0, (n) => this.give(m, n));
    if (m.hp <= 0) { if (net) m.mine = true; this.die(m, !net); return { dmg: r.dmg, kill: true }; }
    // лорд ударил — бросает всё и идёт на него
    if (m.mode !== 'charge' && m.mode !== 'chase' && m.mode !== 'grab') { m.foe = null; this.set(m, 'chase'); m.roar = 1; this.sound(this.roarSnd, m, 1); }
    return { dmg: r.dmg, kill: false };
  }
  /** Удар от другой твари (brawl): без наград, слабый после нескольких ударов отступает. */
  private hurtBy(m: Bear, atk: number, from: Fighter): number {
    if (!this.alive(m) || m.pup) return 0;   // COOP-BEAR 24.12: медведя ведёт игра другого лорда — драки со зверями считает она
    const H = this.h, r = H.dmg(atk, m.def);
    m.hp -= r.dmg; m.flinch = 0.25; m.grudge.note(from);
    if (m.slot >= 0 && this.arc(m.dir, H.heroDir()) < 60) H.floatText(this.pos(m, this.hgt(m) + 0.5), `${r.dmg}`, '#ffb070', false);
    if (m.hp <= 0) { this.die(m, false); return r.dmg; }
    if (m.grudge.flee(m.me)) { m.foe = from; this.set(m, 'flee'); this.sound(this.hurtSnd, m, 0.8); }
    else if (m.mode === 'roam' || m.mode === 'idle' || m.mode === 'back') { m.foe = from; this.set(m, 'fight'); m.roar = 1; this.sound(this.roarSnd, m, 0.9); }   // BEAR-TGT 21.12 (Дрон <- Kylagin): в prowl медведь уже выбрал лорда - добыча его не перебивает, иначе дёргается между целями
    return r.dmg;
  }
  aimPoint(from: pc.Vec3, maxSq: number): pc.Vec3 | null {
    let best: pc.Vec3 | null = null, bd = maxSq;
    for (const m of this.near) {
      if (!this.alive(m) || m.slot < 0) continue;
      const p = this.pos(m, this.hgt(m) * 0.55), d = p.clone().sub(from).lengthSq();
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  /** Дрон 08.11: кто сейчас бьётся с лордом — для боя без лорда (закрыл игру в бою). */
  fightSnap(): { lvl: number; hp: number; max: number; atk: number; def: number; boss?: number }[] {
    const hd = this.h.heroDir();
    return this.near.filter((m) => (m.mode === 'charge' || m.mode === 'chase' || m.mode === 'grab') && !m.foe && !m.pup && m.hp > 0 && this.arc(m.dir, hd) < 30).map((m) => ({ lvl: m.lvl, hp: Math.round(m.hp), max: m.hpMax, atk: m.atk, def: m.def }));
  }
  engaged(): boolean {
    const hd = this.h.heroDir();
    for (const m of this.near) if ((m.mode === 'charge' || m.mode === 'chase' || m.mode === 'grab') && !m.foe && !m.pup && this.arc(m.dir, hd) < 30) return true;   // COOP-BEAR: медведь, который дерётся с напарником, — не мой бой
    return false;
  }
  arrowHit(p: pc.Vec3, atk: number): boolean {
    for (const m of this.near) {
      if (!this.alive(m) || m.slot < 0) continue;
      const v = p.clone().sub(this.pos(m)), hh = Math.max(0.3, Math.min(this.hgt(m), v.dot(m.dir)));
      const side = v.sub(m.dir.clone().mulScalar(hh));
      const along = side.dot(m.fwd), across = side.sub(m.fwd.clone().mulScalar(along)).length();
      if (Math.abs(along) > 0.95 * m.sc || across > this.rad(m) + 0.3) continue;   // тело вытянуто вдоль морды
      this.takeHit(m, atk);
      return true;
    }
    return false;
  }
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean } } | null {
    const hp = this.h.heroPos();
    let best: Bear | null = null, bd = 40;
    for (const m of this.near) {
      if (!this.alive(m) || m.slot < 0 || m.foe) continue;
      if (m.mode !== 'charge' && m.mode !== 'chase' && m.mode !== 'grab') continue;
      const d = this.pos(m).distance(hp);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return { pos: () => this.pos(m), alive: () => this.alive(m), hit: (atk) => this.takeHit(m, atk) };
  }
  targets(): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number }[] {
    const out = [];
    for (const m of this.near) {
      if (!this.alive(m) || m.slot < 0) continue;
      out.push({ pos: () => this.pos(m), at: () => this.pos(m), alive: () => this.alive(m), hit: (atk: number) => this.takeHit(m, atk), h: this.hgt(m), r: this.rad(m) * 1.4 });
    }
    return out;
  }
  /** COOP-BEAR 24.12: общий медведь по ключу 'b…' — для applyMobs (жизни с сервера, смерть, добыча на скольких делить). */
  net(key: string): { alive(): boolean; hp(): number; setHp(n: number): void; kill(ago?: number): void; give(n: number): void } | null {
    const m = this.byKey.get(key);
    if (!m) return null;
    return {
      alive: () => this.alive(m), hp: () => m.hp, setHp: (n) => { m.hp = Math.min(m.hpMax, n); },
      kill: (ago = 0) => { if (!this.alive(m)) return; this.die(m, false); m.t = ago; m.respawnAt = Date.now() + Math.max(0, (this.h.resp?.(m.home, RESPAWN) ?? RESPAWN) - ago) * 1000; },
      give: (n) => this.give(m, n),
    };
  }
  /** COOP-BEAR 24.12: кто ведёт медведя. Чужое ведение без боя не перебивает мой ИИ 8 с после моего удара (как MOB-OWN у волков). */
  private netNs(m: Bear): NetMob | null {
    if (!this.alive(m)) return null;
    const ns = this.h.netGet?.(m.key) ?? null;
    if (ns && !NET_FIGHT.has(ns.mo) && performance.now() - m.hitT < OWN_MS) return null;
    return ns;
  }
  /** COOP-BEAR 24.12: медведя ведёт игра другого лорда — повторяем его движения (бьёт он того, с кем дерётся там). */
  private puppet(m: Bear, ns: NetMob, dt: number): void {
    const H = this.h, k = Math.min(1, dt * 8);
    if (m.held) { m.held = false; H.holdHero?.(null); }
    if (m.dir.dot(ns.d) < Math.cos(25 / H.R)) m.dir.copy(ns.d); else m.dir.lerp(m.dir, ns.d, k).normalize();
    m.fwd.lerp(m.fwd, ns.f, k);
    m.fwd.sub(m.dir.clone().mulScalar(m.fwd.dot(m.dir)));
    if (m.fwd.lengthSq() < 1e-8) m.fwd = this.anyTan(m.dir); else m.fwd.normalize();
    const mo = (NET_MODES.has(ns.mo) ? ns.mo : 'chase') as Mode;
    if (m.mode !== mo) { m.mode = mo; m.t = 0; } else m.t += dt;
    m.pup = true; m.foe = null; m.spd = ns.sp; m.swingT = ns.lift; m.hitDone = false;
    m.flinch = Math.max(0, m.flinch - dt); m.roar = Math.max(0, m.roar - dt * 0.8);
    m.rear = mo === 'grab' ? 0.55 : Math.max(0, m.rear - dt * 3);
    m.mouth = mo === 'charge' || mo === 'grab' ? 1 : Math.max(0, m.mouth - dt * 2);
  }
  heroLost(): void { for (const m of this.near) if ((m.mode === 'charge' || m.mode === 'chase' || m.mode === 'prowl' || m.mode === 'grab') && !m.foe) this.set(m, 'back'); }

  // ── модели ──
  private makeSlot(): Slot | null {
    if (!this.res) return null;
    const body = this.res.instantiateRenderEntity({ castShadows: Q_LEVEL >= 2, receiveShadows: false });
    const holder = new pc.Entity('kw-bear', this.h.app);
    holder.addChild(body);
    this.h.app.root.addChild(holder);
    holder.enabled = false;
    return { holder, body, rig: new BeastRig(body, 'bear'), owner: -1 };
  }
  private blk = new Map<Bear, [number, boolean]>();   // BEAR-PLOT 17.12: логово занято участком, забором или постройкой (участки грузятся позже логов) — проверка раз в 5 с
  private homeBlk(m: Bear, now: number): boolean { const c = this.blk.get(m); if (c && now < c[0]) return c[1]; const b = !this.h.free(m.home); this.blk.set(m, [now + 5000, b]); return b; }
  private free(m: Bear): void { if (m.slot >= 0) { this.pool[m.slot]!.owner = -1; this.pool[m.slot]!.holder.enabled = false; m.slot = -1; } }
  private scan(hd: pc.Vec3): void {
    const now = Date.now();
    this.near = [];
    const night = this.h.isNight();
    for (const m of this.list) {
      const gone = (m.day && night && (m.mode === 'roam' || m.mode === 'idle' || m.mode === 'back' || (m.mode === 'dead' && !m.loot))) || ((m.mode === 'roam' || m.mode === 'idle' || m.mode === 'back' || m.mode === 'prowl' || (m.mode === 'dead' && !m.loot)) && this.homeBlk(m, now));   // DAY-BEAR 28.11: ночью дневных нет   // BEAR-PLOT 17.12 (Дрон ← Kostya): логово на участке/за забором — медведя там нет
      m.hid = gone;   // BEAR-QG 18.12
      if (!gone && this.varc(m.home, hd) < ACT_R) { this.near.push(m); Brawl.add(m.me); continue; }
      Brawl.del(m.me);
      if (m.mode !== 'dead' || now > m.respawnAt) { if (m.mode === 'dead' || m.hp < m.hpMax || this.arc(m.dir, m.home) > 3) this.roll(m); }
      this.free(m);
    }
    if (!this.near.length) return;
    if (!this.res) { if (!this.loading) { this.loading = true; void this.h.loadGlb(BEAR_URL).then((r) => { if (r && !this.destroyed) this.res = r; else this.loading = false; }); } return; }
    const want = this.near.filter((m) => (m.mode !== 'dead' || m.t < 40 || !!m.loot) && this.varc(m.dir, hd) < SHOW_R)
      .sort((a, b) => this.varc(a.dir, hd) - this.varc(b.dir, hd)).slice(0, POOL);
    for (const m of this.near) if (m.slot >= 0 && !want.includes(m)) this.free(m);
    for (const m of want) {
      if (m.slot >= 0) continue;
      let si = this.pool.findIndex((s) => s.owner < 0);
      if (si < 0 && this.pool.length < POOL) { const s = this.makeSlot(); if (s) { this.pool.push(s); si = this.pool.length - 1; } }
      if (si >= 0) { this.pool[si]!.owner = m.i; m.slot = si; }
    }
  }

  // ── движение ──
  private ok(m: Bear, d: pc.Vec3): boolean { return this.arc(d, m.home) < LEASH + 20 && this.h.free(d); }
  private crowd(m: Bear, c: pc.Vec3): boolean {
    for (const o of this.near) {
      if (o === m || o.mode === 'dead') continue;
      const lim = (this.rad(m) + this.rad(o)) * 1.3, now = this.arc(m.dir, o.dir), then = this.arc(c, o.dir);
      if (then < lim && then < now) return true;
    }
    return false;
  }
  private step(m: Bear, goal: pc.Vec3, sp: number, dt: number, away = false): boolean {
    let want = this.tanTo(m.dir, goal);
    if (!want) return false;
    if (away) want = want.mulScalar(-1);
    const st = sp * dt / this.h.R;
    for (const a of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
      const md = a ? new pc.Quat().setFromAxisAngle(m.dir, a * 57.3).transformVector(want, new pc.Vec3()) : want;
      const c = m.dir.clone().add(md.clone().mulScalar(st)).normalize();
      if (!this.ok(m, c) || this.crowd(m, c)) continue;
      m.dir = c;
      const f = md.clone().sub(c.clone().mulScalar(md.dot(c)));
      if (f.lengthSq() > 1e-10) m.fwd.lerp(m.fwd, f.normalize(), Math.min(1, dt * 4)).normalize();
      return true;
    }
    return false;
  }
  private face(m: Bear, p: pc.Vec3, dt: number): void { const f = this.tanTo(m.dir, p.clone().normalize()); if (f) m.fwd.lerp(m.fwd, f, Math.min(1, dt * 5)).normalize(); }

  /** Цикл удара лапой по цели (лорд или тварь). Возвращает true в момент удара. */
  private swing(m: Bear, d: number, rc: number, dt: number): { hit: boolean; maul: boolean } {
    if (m.swingT > 0 || d < rc + 1.2) m.swingT += dt;
    const maul = m.swings % MAUL_EVERY === MAUL_EVERY - 1 || (!m.grabbed && !m.foe);   // первый удар по лорду — бросок на дыбах с пастью
    if (maul && m.swingT > 0) m.rear = Math.min(1, m.rear + dt * 3);
    if (m.swingT > SWING) { m.swingT = 0; m.hitDone = false; m.swings++; m.rear = 0; }
    if (m.swingT > SWING * HIT_AT && !m.hitDone) {
      m.hitDone = true;
      if (maul) { m.roar = 1; this.sound(this.roarSnd, m, 1); } else this.sound(this.growlSnd, m, 0.8);
      return { hit: true, maul };
    }
    return { hit: false, maul };
  }

  private think(m: Bear, dt: number, hd: pc.Vec3, hp: pc.Vec3, safe: boolean): void {
    const H = this.h;
    m.t += dt; m.flinch = Math.max(0, m.flinch - dt); m.roar = Math.max(0, m.roar - dt * 0.8); m.mouth = Math.max(0, m.mouth - dt * 2);
    const d = this.arc(m.dir, hd), home = this.arc(m.dir, m.home), p0 = m.dir.clone(), rc = this.reach(m);
    const seeHero = !m.day && !safe && d < m.sense * (H.sightMul?.() ?? 1) && H.free(hd) && this.arc(hd, m.home) < LEASH;
    if (m.mode !== 'dead') this.voice(m, dt, d);
    if (m.mode !== 'fight' && m.mode !== 'flee' && m.mode !== 'grab' && !(m.mode === 'charge' || m.mode === 'chase') && m.swingT === 0) m.rear = Math.max(0, m.rear - dt * 3);
    switch (m.mode) {
      case 'roam':
      case 'idle': {
        if (seeHero) { this.set(m, 'prowl'); this.sound(this.growlSnd, m, 0.6); break; }
        // охотник: олень, волк, чужой медведь рядом — идёт драться (медведи — только у своего логова)
        if (m.t > 1.5 && Math.random() < dt * 0.5) {
          const f = Brawl.near(m.me, m.dir, PREY_R, H.R, (o) => o.kind !== 'bear' || (this.arc(o.dir(), m.home) < ROAM_R && m.lvl >= o.lvl - 6));
          if (f) { m.foe = f; this.set(m, 'fight'); m.roar = 0.6; this.sound(this.growlSnd, m, 0.8); break; }
        }
        if (m.mode === 'idle') { if (m.t > m.sc * 1.5 + 2) this.set(m, 'roam'); break; }   // постоял, принюхался
        if (!m.goal || this.arc(m.dir, m.goal) < 1.5 || m.t > 18) {
          if (m.goal && Math.random() < 0.45) { m.goal = null; this.set(m, 'idle'); break; }
          const [a, b] = this.basis(m.home), r = 5 + Math.random() * ROAM_R, ang = Math.random() * Math.PI * 2;
          const g = m.home.clone().add(a.mulScalar(Math.cos(ang) * r / H.R)).add(b.mulScalar(Math.sin(ang) * r / H.R)).normalize();
          m.goal = this.ok(m, g) ? g : m.home.clone(); m.t = 0;
        }
        if (!this.step(m, m.goal, WALK, dt)) m.goal = null;
        break;
      }
      case 'prowl':   // подкрадывается, не сводя глаз
        if (!seeHero && (safe || d > LOSE)) { this.set(m, 'back'); break; }
        if (d < Math.max(14, rc + 6)) { this.set(m, 'charge'); m.roar = 1; this.sound(this.roarSnd, m, 1); H.trick?.('shake', this.pos(m, 1), 0.6, m.fwd); break; }
        if (!this.step(m, hd, PROWL, dt)) this.face(m, hp, dt);
        break;
      case 'charge':
      case 'chase': {
        if (safe || d > LOSE || this.arc(hd, m.home) > LEASH + 10) { this.set(m, 'back'); break; }
        if (m.mode === 'charge' && m.t > CHARGE_T) this.set(m, 'chase');
        const sp = m.mode === 'charge' ? CHARGE : CHASE;
        if (d > rc * 0.75) { if (!this.step(m, hd, sp * (m.swingT > 0 ? 0.25 : 1), dt)) this.face(m, hp, dt); } else this.face(m, hp, dt);
        if (d < rc + 7) m.mouth = 1;   // Олег 22.10: летит с открытой пастью
        const s = this.swing(m, d, rc, dt);
        if (s.hit && s.maul && !m.grabbed && !safe && d < rc + 0.8 && !H.heroJumping()) {   // вцепился
          m.grabbed = true;
          H.hurtHero(Math.max(1, Math.round((H.heroMaxHp?.() ?? 200) * GRAB_K)), t('k.bear_won'));
          H.trick?.('shake', hp, 1.4, m.fwd); H.floatText(hp.clone().add(m.dir.clone().mulScalar(2.2)), '🩸 −50%', '#ff5040', true);
          if (H.holdHero && H.holdHero(hp)) { m.held = true; this.set(m, 'grab'); m.roar = 1; this.sound(this.roarSnd, m, 1.2); break; }
          break;
        }
        if (s.hit && !safe && d < rc + 0.4 && !H.heroJumping()) {
          H.hurtHero(H.dmg(m.atk * (s.maul ? MAUL_K : 1) * (H.mobK?.() ?? 1) * (rareRage(m.rt, m.hp / m.hpMax) ? RARE_RAGE_K : 1), H.heroDef()).dmg, t('k.bear_won'));   // RARE-SKILL 10.12: Ярость
          if (s.maul) H.trick?.('shake', hp, 1, m.fwd);
        }
        break;
      }
      case 'fight': {   // драка с тварью
        const f = m.foe;
        if (!f || !f.alive() || this.arc(f.dir(), m.home) > LEASH) { m.foe = null; m.grudge.clear(); this.set(m, home > ROAM_R ? 'back' : 'roam'); break; }
        if (seeHero && m.t > 2 && Math.random() < dt * 0.3) { m.foe = null; this.set(m, 'prowl'); break; }   // лорд важнее добычи
        const fd = this.arc(m.dir, f.dir()), frc = this.reach(m) * 0.75 + f.r;
        if (fd > frc * 0.8) { if (!this.step(m, f.dir(), m.t < CHARGE_T ? CHARGE * 0.85 : CHASE, dt)) this.face(m, f.dir(), dt); } else this.face(m, f.dir(), dt);
        const s = this.swing(m, fd, frc, dt);
        if (s.hit && fd < frc + 0.6) f.hurt(m.atk * (s.maul ? MAUL_K : 1) * 2.2, m.me);   // по зверю лапа бьёт сильнее, чем по лорду в доспехе
        if (m.t > 40) { m.foe = null; this.set(m, 'back'); }
        break;
      }
      case 'flee': {   // слабый отступает от обидчика, потом уходит к логову
        const f = m.foe;
        if (!f || !f.alive() || m.t > 8 || this.arc(m.dir, f.dir()) > 40) { m.foe = null; m.grudge.clear(); this.set(m, 'back'); break; }
        if (!this.step(m, f.dir(), FLEE, dt, true)) this.step(m, m.home, FLEE, dt);
        break;
      }
      case 'back':
        if (seeHero && m.t > 3) { this.set(m, 'prowl'); break; }
        if (home < 3 || (!this.step(m, m.home, BACK, dt) && m.t > 6)) { this.set(m, 'roam'); m.hp = Math.min(m.hpMax, m.hp + m.hpMax * 0.5); }
        break;
      case 'grab': {   // Олег 22.10: держит лорда в пасти, мотает мордой, потом отшвыривает
        const up = m.dir, side = new pc.Vec3().cross(m.dir, m.fwd).normalize();
        const k = m.t / GRAB_T, thr = Math.max(0, (k - 0.85) / 0.15);
        m.rear = 0.55 * (1 - thr); m.mouth = 0.45;
        const base = this.pos(m).add(m.fwd.clone().mulScalar(rc * 0.85 + thr * 4)).add(up.clone().mulScalar((0.55 + 0.4 * m.rear) * m.sc + thr * 1.5));
        base.add(side.mulScalar(Math.sin(m.t * 13) * 0.55 * (1 - thr)));
        if (safe || m.t > GRAB_T || !H.holdHero?.(base)) { this.set(m, 'chase'); m.rear = 0; m.swingT = 0; m.swings = 1; break; }
        if (Math.random() < dt * 2) H.trick?.('shake', base, 0.5, m.fwd);
        break;
      }
      case 'dead':
        m.lootT = Math.max(0, m.lootT - dt * 0.2);
        if (Date.now() > m.respawnAt && d > SHOW_R) this.roll(m);
        break;
    }
    if (m.mode !== 'charge' && m.mode !== 'chase' && m.mode !== 'fight') { m.swingT = 0; m.hitDone = false; }
    m.spd = dt > 0 ? this.arc(p0, m.dir) / dt : 0;
  }

  // ── звуки ──
  private sound(s: WolfHowl | null, m: Bear, g = 1): void {
    const d = this.arc(m.dir, this.h.heroDir());
    if (!s || d > HEAR_R || this.h.mapMode()) return;
    s.play(g * (1 - d / HEAR_R) ** 1.4);
  }
  private voice(m: Bear, dt: number, d: number): void {
    if (d > HEAR_R) return;
    m.sndT -= dt;
    if (m.sndT > 0) return;
    const hot = m.mode === 'prowl' || m.mode === 'chase' || m.mode === 'charge' || m.mode === 'fight';
    m.sndT = hot ? rnd(2.2, 4) : rnd(7, 16);
    this.sound(this.growlSnd, m, hot ? 0.7 : 0.35);
  }

  private draw(m: Bear, dt: number, hd: pc.Vec3, map: boolean): void {
    if (m.slot < 0) return;
    const H = this.h, sl = this.pool[m.slot]!, h = sl.holder, d = this.arc(m.dir, hd);
    const vis = !map && this.varc(m.dir, hd) < SHOW_R && !(m.mode === 'dead' && m.t > 40 && !m.loot);   // LOOT-BODY 28.11: тело с добычей лежит
    if (h.enabled !== vis) h.enabled = vis;
    if (!vis) return;
    const fall = m.mode === 'dead' ? Math.min(1, m.t / 0.9) : 0;
    const rear = m.rear * (1 - fall);
    // на дыбах корпус поворачивается вокруг задних лап — поднимаем держатель, чтобы они остались на земле
    h.setPosition(this.pos(m, Math.sin(rear * 0.96) * 0.42 * m.sc - 0.05));
    H.orient(h, H.tilt ? H.tilt(h, m.dir, m.fwd, 1.3 * m.sc) : m.dir, 0, m.fwd);   // MOB-TILT
    h.setLocalScale(m.sc, m.sc, m.sc);
    if (m.mode !== 'dead') {
      const swing = m.swingT > 0 ? Math.max(0, Math.sin(Math.min(1, m.swingT / SWING) * Math.PI)) : 0;
      sl.rig.update(dt, m.spd / m.sc, swing * (1 - rear), false, Math.min(1, m.roar), rear, m.mouth, m.mode === 'grab' ? 1 : 0);
    }
    if (fall > 0) h.rotateLocal(0, 0, 88 * fall * fall * (3 - 2 * fall));   // заваливается на бок
    else if (m.flinch > 0) h.rotateLocal(-6 * m.flinch / 0.25, 0, 0);
    qiGlow(h, 'bear', m.rt, m.mode !== 'dead');   // QI-LIT 18.12
    if (m.mode !== 'dead' && d < 60) {
      const old = peltGrade(m.lvl) === 2;
      H.tag('bear' + m.slot, this.pos(m, this.hgt(m) + 1.0 + rear * 0.6 * m.sc),
        qiTagHtml('bear', m.rt) + rareTagHtml(m.rt, currentLang() === 'ru') + `<div style="font:900 14px system-ui,sans-serif;color:${old ? '#ffb070' : '#ffd9a8'};text-align:center;text-shadow:0 1px 3px #000,0 0 8px #000">🐻 ${mobName(this.name(m), m.lvl, m)}</div>`
        + (m.hp < m.hpMax || m.mode === 'charge' || m.mode === 'chase' ? H.hpBar(m.hp, m.hpMax, 'linear-gradient(90deg,#3a2410,#a0602a)') : ''));
    }
  }

  update(dt: number): void {
    if (!BEARS_ON || this.destroyed) return;
    try {
      const H = this.h, hd = H.heroDir();
      if (!this.list.length) { this.denT -= dt; if (this.denT <= 0) { this.denT = 3; this.build(); } return; }
      this.scanT -= dt;
      if (this.scanT <= 0) { this.scanT = 0.4; this.scan(hd); }
      const hp = H.heroPos(), safe = H.heroSafe(), map = H.mapMode();
      for (const m of this.near) {
        const ns = this.netNs(m);   // COOP-BEAR 24.12: ведёт другой лорд — повторяем; веду я — шлю своё положение, пока медведь в деле
        if (ns) this.puppet(m, ns, dt);
        else {
          if (m.pup) { m.pup = false; if (m.mode === 'grab') this.set(m, 'chase'); }   // ведущий пропал — дальше мой ИИ (схватить меня чужим «grab» нельзя)
          this.think(m, dt, hd, hp, safe);
          if (this.alive(m) && NET_MODES.has(m.mode)) H.netPut?.(m.key, m.dir, m.fwd, m.mode, m.spd, m.swingT);
        }
        this.draw(m, dt, hd, map);
      }
    } catch (e) { console.warn('[bears]', e); }
  }
  info(): Record<string, unknown> {
    const hd = this.h.heroDir();
    return { n: this.list.length, near: this.near.map((m) => ({ i: m.i, lvl: m.lvl, mode: m.mode, hp: m.hp, d: Math.round(this.arc(m.dir, hd)), mount: m.mount, foe: m.foe?.kind ?? null })) };
  }
  /** Для робота и отладки: логова (направления). */
  dens(): pc.Vec3[] { return this.list.map((m) => m.home.clone()); }
  destroy(): void {
    this.destroyed = true;
    for (const m of this.list) Brawl.del(m.me);
    for (const s of this.pool) s.holder.destroy();
    this.pool = []; this.list = []; this.near = [];
  }
}

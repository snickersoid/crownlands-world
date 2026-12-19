// ══ «Огонь в куполе» — ветка главы «Чёрная кровь Кагуна»: детёныш Василиска (Олег 11.11 / 17.11) ══
// • Мешок ловчего — шьёт Портниха из простой шкуры (взгляд детёныша окаменяет, голыми руками не взять).
// • Кража — в зале Василиска (пещера, первый этаж), с мешком и при стоящем куполе над своей землёй: 4 с у малыша на полу.
//   Олег 17.11 (2): Факел не обязателен. С Факелом Порядка удары матери кражу не сбивают, урон втрое меньше, портал пускает в бою;
//   без факела удар сбивает кражу, урон полный, в бою из пещеры не выйти — вынести почти нереально. Вынести живым — детёныш твой; погиб — улетел к матери.
// • Олег 17.11: отдельного вольера нет — детёныша держит КУПОЛ над землёй (тот, что покупают от набегов): под ним он летает,
//   за край вылететь не может. Купол исчез — детёныш СРАЗУ улетает.
// • Корм — нефть Кагуна: полный бурдюк с пятна нафтов = корм на сутки. Не чаще раза в 20 ч, +1 уровень (птенец 1–9).
//   72 ч без корма — улетает.
// Состояние — surv:kw-basq-v1 (синк профиля). Детёныш в мешке (несёшь из пещеры) — только в памяти.
import * as pc from 'playcanvas';
import type { OqHost } from './oil-quest';
import { questMerchAt } from '../merch';
import { peltsTake, peltsGive, peltsGet } from './bears';
import { currentLang } from '../i18n';
import { orHome, orTake } from './oil-rig';   // OILFULL 23.11
import { DragonRig } from '../entities/dragon-rig';   // CUB-LIVE: скелет детёныша (крылья, хвост, лапы, пасть)

export const BASQ_ON = true;
const KEY = 'surv:kw-basq-v1';
const OILQ_KEY = 'surv:kw-oilq-v1';
const BABY_URL = 'assets/models/basil_baby.glb';
const MERCH_R = 25;
const STEAL_S = 4, STEAL_R = 3.2;
const FILL_S = 5, BAG_OIL = 3;
const FEED_CD_H = 20, HUNGER_H = 72, CUB_MAX = 50;   // OILFULL 23.11: до взрослого (было 9)
const H_MS = 3600e3;
// FEED-TIMER (Дрон ← AnykeyAM, 05.12.2026): обратный отсчёт в кнопке кормления — до кормления, а голодному — до того, как улетит
const hms = (ms: number): string => { const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), c = t % 60; return `${h}:${String(m).padStart(2, '0')}:${String(c).padStart(2, '0')}`; };
function feedLeft(b: { at: number; fed: number }): string {
  const now = Date.now(), cd = b.fed + FEED_CD_H * H_MS - now;
  if (b.fed !== b.at && cd > 0) return ' · ⏳ ' + hms(cd);
  return ' · ' + L('улетит через', 'flies off in') + ' ' + hms(b.fed + HUNGER_H * H_MS - now);
}
// FEED-WHAT (Дрон, 15.12.2026): чем кормить на этом уровне и сколько есть — на кнопке, на табличке кормушки и в ответах
function feedNeed(lvl: number, bag: number): string {
  const hm = orHome(), ok = (n: number, k: number): string => (n >= k ? '✅' : '❌');
  const o = hm.oil || 0, ke = hm.kero || 0, mz = hm.mazut || 0;
  if (lvl < 10) return L(`бурдюк нефти ${ok(bag, BAG_OIL)}`, `waterskin of oil ${ok(bag, BAG_OIL)}`);
  if (lvl < 25) return L(`бочка нефти ${o}/1${ok(o, 1)} + бочка керосина ${ke}/1${ok(ke, 1)}`, `oil barrel ${o}/1${ok(o, 1)} + kerosene barrel ${ke}/1${ok(ke, 1)}`);
  if (lvl < CUB_MAX) return L(`2 бочки нефти ${o}/2${ok(o, 2)} + бочка мазута ${mz}/1${ok(mz, 1)}`, `2 oil barrels ${o}/2${ok(o, 2)} + fuel oil barrel ${mz}/1${ok(mz, 1)}`);
  return L(`бочка мазута ${mz}/1${ok(mz, 1)}`, `fuel oil barrel ${mz}/1${ok(mz, 1)}`);
}
const feedFrom = (lvl: number): string => (lvl < 10 ? L('бурдюк наполняют на пятне нафтов на Кагуне', 'fill the waterskin at a naft pool on Kagun') : L('бочки берутся с нефтяного склада вашей земли', 'barrels come from your land\'s oil store'));
// FEEDER (Дрон ← AnykeyAM, 09.12.2026): у детёныша кормушка на земле под куполом. Отсчёт до кормления виден, только когда подошёл к ней,
// кормить можно только у неё. Стоит в стороне от центра купола; только картинка у хозяина, на сохранения не влияет.
const FEEDER_R = 4.5, FEEDER_SEE = 14;   // м: у кормушки — кнопка кормления; ближе FEEDER_SEE — отсчёт на табличке
// FEEDER-FREE (Дрон, 09.12.2026): кормушка не встаёт на постройки — только на свободное место; её можно переставить в редакторе построек (s.fd)
export const FEEDER_HALF = 1.4;   // м: «радиус» корыта для проверки места
const feederLim = (r: number): number => Math.max(2, Math.min(30, r * 0.7));   // м от центра купола, дальше кормушку не ставим
const DOME_WAIT_S = 45;   // после входа в мир купола приезжают с сервера — до этого «купола нет» не считаем

export interface BqHost extends OqHost {
  cave(): { active: boolean; babyNear(m: number): number; stealBaby(i: number): boolean } | null;
  torch(): boolean;
  /** Мой стоящий купол над землёй (не новичка и не после грабежа): центр (направление), радиус, м, когда исчезнет. */
  myDome(): { c: pc.Vec3; r: number; exp: number } | null;
  toast(msg: string): void;
  /** EST-SEE 08.12: детёныши под чужими куполами (o — хозяин, c — центр купола, r — радиус, l — уровень, a — сид). */
  remCubs?(): { o: string; c: pc.Vec3; r: number; l: number; a: number }[];
  /** FEEDER-FREE: место свободно (не постройка, не кружок стройки, не дерево, не камень, не вода). */
  feederFree?(d: pc.Vec3, r: number): boolean;
}
// EST-SEE (Дрон ← Дмитрий, 08.12.2026): «василёк не летает» — чужого детёныша другие лорды не видели совсем (он жил только у хозяина).
// Теперь хозяин шлёт его в позе (es.bb), а у остальных он летает под тем же куполом тем же поведением CUB-LIVE. Только картинка.
interface RemCub { e: pc.Entity | null; m: pc.Entity | null; rig: DragonRig | null; sc: number; scT: number; cb: CubBrain | null; l: number; a: number; c: pc.Vec3; r: number; loading: boolean; dead: boolean }
const cubScale = (lvl: number): number => Math.min(3.2, 0.9 + 0.06 * (lvl - 1));
interface Bs { sack?: number; oil: number; baby?: { at: number; lvl: number; fed: number; dx?: number }; fd?: [number, number, number] }   // FEEDER-FREE: fd — место кормушки из редактора   // DOME-HOLD: dx — срок своего купола, который детёныш уже видел
type Act = { key: string; label: string; run: () => void } | null;

const L = (ru: string, en: string): string => (currentLang() === 'ru' ? ru : en);
const arcM = (a: pc.Vec3, b: pc.Vec3, R: number): number => Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * R;
function lsGet(): Bs {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    const b = o.baby && Number.isFinite(+o.baby.at) ? { at: +o.baby.at, lvl: Math.max(1, Math.min(CUB_MAX, Math.floor(+o.baby.lvl || 1))), fed: +o.baby.fed || +o.baby.at, ...(+o.baby.dx > 0 ? { dx: +o.baby.dx } : {}) } : undefined;   // DOME-HOLD
    const fd = Array.isArray(o.fd) && o.fd.length === 3 && o.fd.every((x: unknown) => Number.isFinite(+(x as number))) ? (o.fd.map(Number) as [number, number, number]) : undefined;   // FEEDER-FREE
    return { sack: o.sack, oil: Math.max(0, Math.min(BAG_OIL, Math.floor(+o.oil || 0))), baby: b, ...(fd ? { fd } : {}) };
  } catch { return { oil: 0 }; }
}
/** OILFULL 23.11: у лорда выкормленный взрослый Василиск (50) — Сурмаг слабее лечится, огромный обходит его землю. */
export function basqAdult(): boolean { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; return !!o.baby && (+o.baby.lvl || 0) >= CUB_MAX; } catch { return false; } }
const hasBag = (): boolean => { try { return !!(JSON.parse(localStorage.getItem(OILQ_KEY) || '{}') || {}).bag; } catch { return false; } };

// CUB-LIVE (Олег 06.12.2026): «Почему малый Василиск статичный? У него же есть скелет — оживи его: крылья, хвост, лапы, пасть,
// пусть он себя ведёт естественно». Детёныш под куполом больше не ездит по кругу статичной моделью: тот же костяной риг DragonRig,
// что у малышей в пещере, + поведение: летает по волнистой линии и планирует, садится, ходит по земле, смотрит на лорда,
// щебечет пастью, голодный выпрашивает корм, после кормления пьёт и радостно взмывает. Только картинка: на игру и сохранения не влияет.
type CubMode = 'fly' | 'land' | 'ground' | 'takeoff' | 'drink' | 'joy';
interface CubBrain {
  mode: CubMode; t: number;                // режим и сколько ему ещё жить, с
  x: number; z: number;                    // место в осях купола (t1, t2), м от его центра
  h: number; hT: number;                   // высота над землёй и её цель, м
  v: number; vh: number;                   // скорость, м/с, и вертикальная (для наклона корпуса)
  a: number; wa: number; turn: number;     // курс, блуждающая цель курса (рад) и фактический поворот (рад/с, + влево)
  side: number;                           // сторона дуги возврата (+1 влево / -1 вправо), 0 — детёныш в пределах
  air: number; flap: number;               // сглаженные «в воздухе» 0..1 и сила взмаха
  glide: number; glideIn: number;          // планирует до (с); до следующего планирования
  waT: number;                             // до смены блуждающего курса, с
  walk: boolean; walkT: number;            // на земле: идёт или стоит, и сколько ещё, с
  chat: number; chatIn: number;            // щебет до (с); до следующего щебета, с
  look: number; gy: number; gp: number;    // взгляд: до смены (с) и куда, град (оба -1 = «на лорда»)
  pitch: number; roll: number;             // сглаженные наклон и крен корпуса, град
  jaw: number;                             // пасть открыта для «пьёт», 0..1
  jawNow: number; gyNow: number; gpNow: number;   // что отдано ригу в этом кадре (для проверок роботом)
  rnd: number;                             // сид стартовой точки (время кражи): все клиенты начинают с одного места
}
function cubRnd(b: CubBrain): number { b.rnd = (b.rnd * 48271) % 2147483647; return b.rnd / 2147483647; }
function newBrain(seed: number, r: number): CubBrain {
  const b: CubBrain = { mode: 'fly', t: 14, x: 0, z: 0, h: 6, hT: 6, v: 5, vh: 0, a: 0, wa: 0, turn: 0, side: 0, air: 1, flap: 1, glide: 0, glideIn: 4, waT: 1, walk: false, walkT: 1, chat: 0, chatIn: 2, look: 1, gy: 0, gp: 0, pitch: 0, roll: 0, jaw: 0, jawNow: 0, gyNow: 0, gpNow: 0, rnd: (Math.floor(seed) % 2147483646) + 1 };
  const an = cubRnd(b) * Math.PI * 2, rd = Math.min(r, 60) * (0.15 + 0.35 * cubRnd(b));
  b.x = Math.cos(an) * rd; b.z = Math.sin(an) * rd; b.a = b.wa = cubRnd(b) * Math.PI * 2;
  return b;
}
const wrapA = (a: number): number => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export class BasilQuest {
  private s: Bs = lsGet();
  private carry = false;
  private btn: HTMLButtonElement | null = null;
  private act: Act = null;
  private busy: { kind: 'steal' | 'fill'; t: number; hp: number; baby?: number; tr?: boolean } | null = null;
  private tick = 0; private reT = 3; private hintT = 0;
  private cubE: pc.Entity | null = null; private cubLvl = 0; private loading = false;
  // CUB-LIVE: риг детёныша, его модель, масштаб и его цель (вырос — плавно увеличивается, модель не пересоздаётся) и «мозг» поведения
  private cubRig: DragonRig | null = null; private cubM: pc.Entity | null = null; private cubSc = 0; private cubScT = 0;
  private cb: CubBrain | null = null;
  private cubDead = false;   // CUB-LIVE: в поведении детёныша ошибка — больше не показываем (игру не роняем)
  private T = 0; private domeSeen = false;
  private rcs = new Map<string, RemCub>(); private rcT = 0;   // EST-SEE 08.12: чужие детёныши
  private destroyed = false;
  private fdE: pc.Entity | null = null;   // FEEDER: кормушка
  private fdC: pc.Vec3 | null = null; private fdT = 0; private fdPv: pc.Vec3 | null = null;   // FEEDER-FREE: найденное свободное место, когда проверить снова; место в редакторе построек
  private fdS: { c: pc.Vec3; pts: pc.Vec3[]; i: number; base: pc.Vec3 } | null = null; private fdOk = false; private fdT0 = 0;   // FEED-LAG: поиск места кормушки порциями

  constructor(private h: BqHost) {
    (window as unknown as { __basq?: unknown }).__basq = { st: () => this.s, set: (p: Partial<Bs>) => { Object.assign(this.s, p); this.save(); }, carry: () => this.carry, act: () => this.act?.key ?? null, run: () => this.act?.run(), busy: () => !!this.busy, dome: () => { const d = this.h.myDome(); return d ? { c: d.c.toArray(), r: d.r, exp: d.exp } : null; },
      // CUB-LIVE: робот проверяет поведение по этим полям; cubMode — принудительный режим (кроме «пьёт»: он только от кормления)
      cub: () => (this.cb ? { mode: this.cb.mode, t: +this.cb.t.toFixed(1), h: +this.cb.h.toFixed(2), v: +this.cb.v.toFixed(2), air: +this.cb.air.toFixed(2), flap: +this.cb.flap.toFixed(2), x: +this.cb.x.toFixed(1), z: +this.cb.z.toFixed(1), roll: +this.cb.roll.toFixed(0), pitch: +this.cb.pitch.toFixed(0), jaw: +this.cb.jawNow.toFixed(2), gy: +this.cb.gyNow.toFixed(0), gp: +this.cb.gpNow.toFixed(0), rig: !!this.cubRig, sc: +this.cubSc.toFixed(2), a: +this.cb.a.toFixed(2), wa: +this.cb.wa.toFixed(2), waT: +this.cb.waT.toFixed(2), trn: +this.cb.turn.toFixed(2) } : null),
      cubMode: (m: CubMode) => { if (this.cb && m !== 'drink') this.cb.mode = m; } };
  }

  private save(): void { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* */ } }
  private merchNear(m: 'goods' | 'tailor', hd: pc.Vec3): boolean {
    try { const a = questMerchAt(m); if (!a || !a.d || a.d.length < 3) return false; const v = new pc.Vec3(a.d[0]!, a.d[1]!, a.d[2]!).normalize(); return arcM(v, hd, this.h.R) < MERCH_R; } catch { return false; }
  }
  private nearSpot(hd: pc.Vec3): boolean { return this.h.spots().some((s) => arcM(s.dir, hd, this.h.R) - s.r < 4); }
  private caveOn(): boolean { const c = this.h.cave(); return !!c && c.active; }
  private dome(): { c: pc.Vec3; r: number; exp: number } | null { try { return this.h.myDome(); } catch { return null; } }
  /** FEEDER: где стоит кормушка — в стороне от центра купола (до 9 м, у малого купола ближе). */
  private feederDir(d: { c: pc.Vec3; r: number }): pc.Vec3 {
    // FEEDER-FREE: место из редактора, если оно ещё свободно; иначе ближайшее свободное к прежнему месту
    // FEED-LAG (Дрон ← Дмитрий, 09.12.2026): поиск места — порциями не дольше 2 мс за кадр, найденное перепроверяется раз в 10 с одной проверкой (раньше раз в 3 с полный перебор вешал игру)
    const R = this.h.R, lim = feederLim(d.r);
    const free = (v: pc.Vec3): boolean => { try { return !this.h.feederFree || this.h.feederFree(v, FEEDER_HALF); } catch { return true; } };
    if (this.fdC && arcM(this.fdC, d.c, R) <= lim + 0.5) {
      if (this.T < this.fdT) return this.fdC;
      this.fdT = this.T + 10;
      if (this.fdOk && free(this.fdC)) return this.fdC;
      if (!this.fdOk && this.fdT0 > this.T) return this.fdC;
    }
    let S = this.fdS;
    if (!S || arcM(S.c, d.c, R) > 0.5) {
      const up = d.c, a = Math.abs(up.y) < 0.9 ? new pc.Vec3(0, 1, 0) : new pc.Vec3(1, 0, 0);
      const t1 = new pc.Vec3().cross(up, a).normalize(), t2 = new pc.Vec3().cross(up, t1).normalize();
      const at = (x: number, z: number): pc.Vec3 => up.clone().add(t1.clone().mulScalar(x / R)).add(t2.clone().mulScalar(z / R)).normalize();
      const sv = this.s.fd ? new pc.Vec3(...this.s.fd).normalize() : null;
      const own = sv && arcM(sv, up, R) <= lim + 0.5 ? sv : null;
      const bx = own ? own.dot(t1) * R : Math.min(9, d.r * 0.4), bz = own ? own.dot(t2) * R : 0;
      const base = own || at(bx, bz), pts: pc.Vec3[] = [base];
      for (let rr = 1.5; rr <= lim * 2; rr += 1.5) {
        const n = Math.max(6, Math.round(2 * Math.PI * rr / 1.5));
        for (let i = 0; i < n; i++) {
          const x = bx + rr * Math.cos(2 * Math.PI * i / n), z = bz + rr * Math.sin(2 * Math.PI * i / n);
          if (Math.hypot(x, z) <= lim) pts.push(at(x, z));
        }
      }
      S = this.fdS = { c: d.c.clone(), pts, i: 0, base };
    }
    const t0 = performance.now();
    do {
      const v = S.pts[S.i++];
      if (v && free(v)) { this.fdS = null; this.fdOk = true; this.fdT = this.T + 10; return (this.fdC = v); }
    } while (S.i < S.pts.length && performance.now() - t0 < 2);
    if (S.i >= S.pts.length) { this.fdS = null; this.fdOk = false; this.fdT = this.T + 10; this.fdT0 = this.T + 60; return (this.fdC = S.base); }   // свободного нет — стоит где была, снова искать через минуту
    return this.fdC && arcM(this.fdC, d.c, R) <= lim + 0.5 ? this.fdC : S.base;   // ищем дальше в следующих кадрах
  }
  /** FEEDER-FREE: для редактора построек — где кормушка сейчас (null — детёныша или купола нет). */
  feederSpot(): pc.Vec3 | null { const d = this.dome(); return this.s.baby && d ? this.feederDir(d).clone() : null; }
  /** FEEDER-FREE: почему кормушку нельзя поставить сюда ('' — можно): только под своим куполом. */
  feederErr(v: pc.Vec3): string {
    const d = this.dome();
    if (!d || !this.s.baby) return '🍼 ' + L('Кормушка стоит только под вашим куполом с детёнышем.', 'The feeder stands only under your dome with a hatchling.');
    const lim = feederLim(d.r);
    return arcM(v, d.c, this.h.R) > lim ? '🍼 ' + L(`Кормушка — только под куполом, не дальше ${Math.floor(lim)} м от его центра.`, `The feeder must be under the dome, within ${Math.floor(lim)} m of its centre.`) : '';
  }
  /** FEEDER-FREE: редактор построек поставил кормушку сюда. */
  feederSet(v: pc.Vec3): string {
    const er = this.feederErr(v); if (er) return er;
    this.s.fd = [v.x, v.y, v.z]; this.save(); this.fdC = null; this.fdT = 0; this.fdS = null; this.fdT0 = 0;
    return '';
  }
  /** FEEDER-FREE: в редакторе построек кормушка идёт за выбранным местом (null — редактор закрыт). */
  feederPv(v: pc.Vec3 | null): void { this.fdPv = v ? v.clone() : null; }
  private atFeeder(d: { c: pc.Vec3; r: number } | null, hd: pc.Vec3, extra = 0): boolean { return !!d && arcM(this.feederDir(d), hd, this.h.R) < FEEDER_R + extra; }
  /** FEEDER: деревянное корыто на ножках с нефтью внутри (из примитивов, без загрузки модели). */
  private ensureFeeder(): pc.Entity {
    if (this.fdE) return this.fdE;
    const mat = (r: number, g: number, b: number): pc.StandardMaterial => { const m = new pc.StandardMaterial(); m.diffuse = new pc.Color(r, g, b); m.update(); return m; };
    const wood = mat(0.42, 0.27, 0.14), dark = mat(0.3, 0.19, 0.1), oil = mat(0.03, 0.03, 0.04);
    const root = new pc.Entity('kw-basq-feeder', this.h.app);
    const part = (m: pc.StandardMaterial, sx: number, sy: number, sz: number, x: number, y: number, z: number): void => {
      const e = new pc.Entity(); e.addComponent('render', { type: 'box', material: m });
      e.setLocalScale(sx, sy, sz); e.setLocalPosition(x, y, z); root.addChild(e);
    };
    part(wood, 2.2, 0.12, 0.9, 0, 0.6, 0);                                          // дно
    part(wood, 2.2, 0.4, 0.1, 0, 0.8, 0.4); part(wood, 2.2, 0.4, 0.1, 0, 0.8, -0.4);  // борта
    part(wood, 0.1, 0.4, 0.9, 1.05, 0.8, 0); part(wood, 0.1, 0.4, 0.9, -1.05, 0.8, 0);
    part(oil, 2.0, 0.04, 0.7, 0, 0.9, 0);                                           // нефть
    for (const x of [-0.9, 0.9]) for (const z of [-0.32, 0.32]) part(dark, 0.14, 0.6, 0.14, x, 0.3, z);   // ножки
    this.h.app.root.addChild(root);
    this.fdE = root;
    return root;
  }
  private dropFeeder(): void { try { this.fdE?.destroy(); } catch { /* */ } this.fdE = null; }

  private ensureCub(): void {
    if (!this.s.baby || this.loading || this.cubDead) return;
    const sc = Math.min(3.2, 0.9 + 0.06 * (this.s.baby.lvl - 1));   // модель 1.7 ед.: птенец ~1.5 м, к 9 ур. ~2.3 м
    if (this.cubE) { if (this.cubLvl !== this.s.baby.lvl) { this.cubLvl = this.s.baby.lvl; this.cubScT = sc; } return; }   // CUB-LIVE: подрос — плавно растёт
    this.loading = true;
    void this.h.loadGlb(BABY_URL).then((res) => {
      this.loading = false;
      if (!res || this.destroyed || !this.s.baby) return;
      const m = this.h.inst(res);
      m.setLocalScale(sc, sc, sc);
      const holder = new pc.Entity('kw-basq-cub', this.h.app);
      holder.addChild(m); this.h.app.root.addChild(holder);
      this.cubE = holder; this.cubLvl = this.s.baby.lvl;
      // CUB-LIVE: скелет той же машины, что у малышей в пещере (крылья, хвост, лапы), плюс пасть, уши и взгляд
      const rig = new DragonRig(m);
      this.cubRig = rig.valid ? rig : null; this.cubM = m; this.cubSc = this.cubScT = sc; this.cb = null;
    });
  }
  private dropCub(): void { try { this.cubE?.destroy(); } catch { /* */ } this.cubE = null; this.cubLvl = 0; this.cubRig = null; this.cubM = null; this.cb = null; }   // CUB-LIVE: риг и «мозг» тоже
  /** CUB-LIVE: покормили — детёныш летит к лорду и пьёт (пасть открыта, смотрит на него), потом радостно взмывает. */
  private cubDrink(): void {
    const c = this.cb; if (!c || !this.cubRig) return;
    c.mode = 'drink'; c.t = 12; c.jaw = 1; c.chat = 0; c.glide = 0; c.look = 0;
  }
  /** CUB-LIVE: один шаг поведения детёныша (каждый кадр, пока он виден); возвращает направление от центра мира — где он теперь. */
  private cubMove(dt: number, d: { c: pc.Vec3; r: number; exp: number }, hd: pc.Vec3, t1: pc.Vec3, t2: pc.Vec3): pc.Vec3 {
    const bb = this.s.baby;
    const c = this.cb ?? (this.cb = newBrain(bb?.at ?? Date.now(), d.r));
    const rig = this.cubRig, R = this.h.R, kM = 1 / R;
    if (this.cubM && this.cubSc !== this.cubScT) {   // подрос — плавно увеличивается
      this.cubSc += (this.cubScT - this.cubSc) * Math.min(1, dt * 1.2);
      if (Math.abs(this.cubScT - this.cubSc) < 0.004) this.cubSc = this.cubScT;
      this.cubM.setLocalScale(this.cubSc, this.cubSc, this.cubSc);
    }
    const big = 0.7 + 0.3 * this.cubSc;             // крупный летает чуть выше и быстрее
    const lim = Math.max(3, Math.min(30, d.r * 0.72, d.r - 10));   // дальше этого от центра купола разворачивается (как раньше кружил в пределах 30 м; у края запас на вираж)
    const lx = hd.dot(t1) * R, lz = hd.dot(t2) * R;  // лорд в осях купола, м
    const lordIn = arcM(d.c, hd, R) < d.r, lordD = Math.hypot(lx - c.x, lz - c.z), dC = Math.hypot(c.x, c.z);
    const hungry = !!bb && Date.now() - bb.fed >= FEED_CD_H * H_MS;
    let vT = c.v, turnMax = 1.3, flapT = 1, airT = 1;
    c.t -= dt;
    if (c.mode === 'fly') {
      vT = (4.2 + 1.2 * Math.sin(this.T * 0.37)) * big;
      c.hT = (4.5 + 3.5 * (0.5 + 0.5 * Math.sin(this.T * 0.23 + 1))) * big;   // волнистая линия: то выше, то ниже, то быстрее
      if ((c.glideIn -= dt) <= 0) { c.glideIn = 4 + Math.random() * 6; c.glide = 1.5 + Math.random() * 1.8; }
      if (c.glide > 0) { c.glide -= dt; flapT = 0.15; }   // планирует: крылья раскрыты, без взмахов
      if (c.t <= 0) { if (Math.random() < 0.75) { c.mode = 'land'; c.t = 10; c.glide = 0; } else c.t = 6 + Math.random() * 8; }
    } else if (c.mode === 'land') {
      c.hT = 0.12; vT = 2.4 * big; flapT = 0.9; turnMax = 0.9;   // трепещет и снижается
      if (lordIn && lordD < 9) c.wa = Math.atan2(c.z - lz, c.x - lx);   // рядом с лордом не садится: отходит и садится в стороне
      if (c.h <= 0.3) { c.mode = 'ground'; c.t = 8 + Math.random() * 8; c.walk = false; c.walkT = 0.6 + Math.random() * 1.2; c.v = 0; }
      else if (c.t <= 0) { c.mode = 'fly'; c.t = 10 + Math.random() * 10; }   // не успел сесть — летит дальше
    } else if (c.mode === 'ground') {
      airT = 0; flapT = 0.2; c.hT = 0.12; turnMax = 2.2;
      if ((c.walkT -= dt) <= 0) {
        c.walk = !c.walk && Math.random() < 0.65;
        c.walkT = c.walk ? 1.2 + Math.random() * 2.2 : 0.8 + Math.random() * 2;
        if (c.walk) c.wa = c.a + (Math.random() - 0.5) * 2.6;
      }
      vT = c.walk ? 1.5 * big : 0;   // то походит, то постоит и посмотрит
      if (lordD < 3.5 * big || c.t <= 0 || dC > d.r - 8) { c.mode = 'takeoff'; c.t = 1.3; }   // отдохнул, поджат к краю купола или лорд наступил — вспорхнул
    } else if (c.mode === 'takeoff') {
      c.hT = 3 * big; vT = 3 * big; flapT = 1.6;
      if (c.t <= 0) { c.mode = 'fly'; c.t = 14 + Math.random() * 12; c.glideIn = 3 + Math.random() * 3; }
    } else if (c.mode === 'drink') {
      c.hT = 1.5 * big; vT = 5 * big; flapT = 0.8; turnMax = 2.4;   // летит к лорду
      if (lordD > 5) c.wa = Math.atan2(lz - c.z, lx - c.x); else { vT = 0.6; c.hT = 0.6 + 1.2 * big; c.t = Math.min(c.t, 2.6); }   // рядом: висит невысоко и пьёт
      if (c.t <= 0) { c.mode = 'joy'; c.t = 3; c.jaw = 0; }
    } else {
      c.hT = 7 * big; vT = 4 * big; flapT = 1.5;   // наелся: радостно взмахивает и взмывает
      if (c.t <= 0) { c.mode = 'fly'; c.t = 16 + Math.random() * 10; }
    }
    // курс: блуждание, а за пределом — плавная дуга обратно (сторона дуги держится, пока он снаружи: иначе вираж «мигал» бы и он улетал прямо);
    // голодный, когда лорд дома, кружит возле него; у самого края купола — назад к центру
    if ((c.waT -= dt) <= 0) { c.waT = 1.5 + Math.random() * 2.5; c.wa = wrapA(c.wa + (Math.random() - 0.5) * 2.6); }
    let want = c.wa;
    const toLord = hungry && lordIn && c.mode === 'fly';
    const ax = toLord ? lx : 0, az = toLord ? lz : 0, limA = toLord ? 9 : lim;
    const dA = Math.hypot(ax - c.x, az - c.z);
    if (c.mode === 'drink') { if (lordD > 5) want = Math.atan2(lz - c.z, lx - c.x); }
    else if (dC > d.r - 8 && dC > lim) { want = Math.atan2(-c.z, -c.x); c.side = 0; }   // прижался к краю купола — прямо к центру
    else if (c.mode === 'ground') { if (dC > lim) want = Math.atan2(-c.z, -c.x); c.side = 0; }   // на земле заходит обратно, а не взлетает
    else if (dA > limA) {
      const bear = Math.atan2(az - c.z, ax - c.x);
      if (!c.side) {   // сторону дуги выбираем один раз — в ту, куда ближе повернуть
        const dp = Math.abs(wrapA(bear + 0.75 - c.a)), dm = Math.abs(wrapA(bear - 0.75 - c.a));
        c.side = dp <= dm ? 1 : -1;
      }
      want = bear + 0.75 * c.side;
    } else c.side = 0;
    const tr = Math.max(-turnMax, Math.min(turnMax, wrapA(want - c.a) * 3.5));
    c.a = wrapA(c.a + tr * dt);
    c.turn += (tr - c.turn) * Math.min(1, dt * 4);
    // скорость и высота — плавно
    c.v += (vT - c.v) * Math.min(1, dt * 1.6);
    const h0 = c.h, hRate = c.mode === 'land' ? 1.6 : c.mode === 'takeoff' ? 2.6 * big : c.mode === 'ground' ? 4 : 1.2;
    c.h += Math.max(-hRate * dt, Math.min(hRate * dt, c.hT - c.h));
    c.vh += ((c.h - h0) / Math.max(dt, 1e-3) - c.vh) * Math.min(1, dt * 3);
    c.x += Math.cos(c.a) * c.v * dt; c.z += Math.sin(c.a) * c.v * dt;
    const dir = d.c.clone().add(t1.clone().mulScalar(c.x * kM)).add(t2.clone().mulScalar(c.z * kM)).normalize();
    const pos = dir.clone().mulScalar(R + this.h.ground(dir) + c.h + (rig ? rig.bodyLift * 0.22 * c.air : 0));
    // корпус: по курсу, нос — по набору высоты, крен в поворот
    const fw = t1.clone().mulScalar(Math.cos(c.a)).add(t2.clone().mulScalar(Math.sin(c.a))).normalize();
    const pitchT = -Math.atan2(c.vh, Math.max(3.5, c.v)) * 180 / Math.PI * (c.mode === 'drink' ? 0.5 : 1), rollT = -c.turn / 1.3 * 30;
    c.pitch += (Math.max(-32, Math.min(32, pitchT)) - c.pitch) * Math.min(1, dt * 3);
    c.roll += (Math.max(-34, Math.min(34, rollT)) - c.roll) * Math.min(1, dt * 3);
    const q = new pc.Quat().setFromMat4(new pc.Mat4().setLookAt(pc.Vec3.ZERO, fw.clone().mulScalar(-1), dir));
    q.mul(new pc.Quat().setFromAxisAngle(new pc.Vec3(0, 0, 1), c.roll)).mul(new pc.Quat().setFromAxisAngle(new pc.Vec3(1, 0, 0), c.pitch));
    if (this.cubE) { this.cubE.setPosition(pos); this.cubE.setRotation(q); }
    if (!rig) return dir;
    // взгляд: рядом лорд — на него, иначе гуляет; пасть — щебет, голодный выпрашивает
    if ((c.look -= dt) <= 0) {
      c.look = 1.2 + Math.random() * 2.6;
      if (c.mode === 'drink' || (lordD < 30 && (hungry || Math.random() < 0.6))) { c.gy = -1; c.gp = -1; }
      else { c.gy = (Math.random() - 0.5) * 110; c.gp = -15 + Math.random() * 35; }
    }
    if ((c.chatIn -= dt) <= 0) { c.chatIn = hungry ? 1.6 + Math.random() * 1.4 : 4 + Math.random() * 5; c.chat = 0.25 + Math.random() * 0.3; }
    let jaw = 0, muz = 0, ear = 0;
    if (c.mode === 'drink') { jaw = c.jaw; muz = 0.1; }
    else if (c.chat > 0) { c.chat -= dt; jaw = (hungry ? 0.85 : 0.5) * (0.6 + 0.4 * Math.sin(this.T * 24)); if (hungry) { muz = 0.6; ear = 0.7; } }
    else if (hungry && lordIn) { jaw = 0.3 + 0.2 * Math.sin(this.T * 6); muz = 0.4; ear = 0.6; }
    if (c.mode === 'takeoff') ear = 0.8;
    if (c.mode === 'joy') muz = 0.7;
    let gy = c.gy, gp = c.gp;
    if (gy === -1 && gp === -1) {   // на лорда: направление на него в осях детёныша (у рига +yaw = вправо)
      const li = q.clone().invert().transformVector(this.h.heroPos().clone().sub(pos), new pc.Vec3());
      gy = -Math.atan2(li.x, li.z) * 180 / Math.PI; gp = Math.atan2(-li.y, Math.hypot(li.x, li.z)) * 180 / Math.PI;
    }
    rig.setGaze(gy, gp);
    rig.setJaw(jaw); rig.setMuzzle(muz); rig.setEars(ear);
    c.jawNow = jaw; c.gyNow = gy; c.gpNow = gp;
    c.air += (airT - c.air) * Math.min(1, dt * 1.5);
    c.flap += (flapT - c.flap) * Math.min(1, dt * 3);
    rig.update(dt, c.v > 0.4, -1, c.flap, c.air, 1 - c.air, 0);
    return dir;
  }
  /** EST-SEE 08.12: свой детёныш под куполом — в позу поместья, чтобы его видели другие лорды. */
  poseCub(): { l: number; a: number; c: number[]; r: number } | null {
    const b = this.s.baby, d = this.dome();
    if (!b || !d || this.carry) return null;
    return { l: b.lvl, a: b.at, c: [d.c.x, d.c.y, d.c.z].map((v) => Math.round(v * 1e5) / 1e5), r: Math.round(d.r) };
  }
  private dropRem(o: string): void { const rc = this.rcs.get(o); if (!rc) return; try { rc.e?.destroy(); } catch { /* */ } this.rcs.delete(o); }
  /** EST-SEE 08.12: чужие детёныши — тот же шаг cubMove на их собственных риге и «мозге» (поля своего на время шага подменяются). */
  private remCubs(dt: number, hd: pc.Vec3): void {
    if ((this.rcT -= dt) <= 0) {
      this.rcT = 1;
      const keep = new Set<string>();
      for (const x of this.h.remCubs?.() ?? []) {
        if (arcM(x.c, hd, this.h.R) > x.r + 150) continue;
        keep.add(x.o);
        let rc = this.rcs.get(x.o);
        if (!rc) { rc = { e: null, m: null, rig: null, sc: 0, scT: 0, cb: null, l: x.l, a: x.a, c: x.c, r: x.r, loading: false, dead: false }; this.rcs.set(x.o, rc); }
        rc.c = x.c; rc.r = x.r; rc.a = x.a;
        if (rc.l !== x.l) { rc.l = x.l; rc.scT = cubScale(x.l); }
        if (!rc.e && !rc.loading && !rc.dead) {
          const r0 = rc, o = x.o; r0.loading = true;
          void this.h.loadGlb(BABY_URL).then((res) => {
            r0.loading = false;
            if (!res || this.destroyed || this.rcs.get(o) !== r0) return;
            const m = this.h.inst(res), sc = cubScale(r0.l);
            m.setLocalScale(sc, sc, sc);
            const ho = new pc.Entity('kw-basq-cub-r', this.h.app);
            ho.addChild(m); this.h.app.root.addChild(ho);
            const rig = new DragonRig(m);
            r0.e = ho; r0.m = m; r0.rig = rig.valid ? rig : null; r0.sc = r0.scT = sc;
          });
        }
      }
      for (const o of [...this.rcs.keys()]) if (!keep.has(o)) this.dropRem(o);
    }
    for (const [o, rc] of this.rcs) {
      if (!rc.e || rc.dead) continue;
      const sv = { e: this.cubE, m: this.cubM, rig: this.cubRig, sc: this.cubSc, scT: this.cubScT, cb: this.cb, b: this.s.baby };
      this.cubE = rc.e; this.cubM = rc.m; this.cubRig = rc.rig; this.cubSc = rc.sc; this.cubScT = rc.scT; this.cb = rc.cb;
      this.s.baby = { at: rc.a || 1, lvl: rc.l, fed: Date.now() };   // чужой всегда «сыт»: к нам не выпрашивает корм
      try {
        const up = rc.c, ax = Math.abs(up.y) < 0.9 ? new pc.Vec3(0, 1, 0) : new pc.Vec3(1, 0, 0);
        const t1 = new pc.Vec3().cross(up, ax).normalize(), t2 = new pc.Vec3().cross(up, t1).normalize();
        const dir = this.cubMove(Math.min(dt, 0.1), { c: rc.c, r: rc.r, exp: 0 }, hd, t1, t2);
        rc.cb = this.cb; rc.sc = this.cubSc;
        if (arcM(dir, hd, this.h.R) < 60) this.h.tag('basq-cub-' + o, rc.e.getPosition().clone().add(dir.clone().mulScalar(2.6 * rc.sc)),
          `<div style="font:800 12px system-ui,sans-serif;color:#ffd6a0;text-shadow:0 1px 3px #000;white-space:nowrap">🐉 ${L('Детёныш Василиска', 'Basilisk hatchling')} · ${L('ур.', 'lv')} ${rc.l}</div>`);
      } catch (e) { console.warn('[basq] чужой детёныш скрыт', e); rc.dead = true; try { rc.e.destroy(); } catch { /* */ } rc.e = null; }
      this.cubE = sv.e; this.cubM = sv.m; this.cubRig = sv.rig; this.cubSc = sv.sc; this.cubScT = sv.scT; this.cb = sv.cb; this.s.baby = sv.b;
    }
  }
  private flyAway(msg: string): void { this.s.baby = undefined; this.save(); this.dropCub(); this.h.say('🐉 ' + msg); }

  private pick(hd: pc.Vec3): Act {
    const s = this.s;
    if (this.caveOn()) {
      const c = this.h.cave()!;
      if (!this.carry && !s.baby) {
        const i = c.babyNear(STEAL_R);
        if (i >= 0) {
          if (!s.sack) return { key: 'need-sack', label: '👜 ' + L('Нужен мешок ловчего', 'Need a hunter\'s sack'), run: () => this.h.toast(L('Взгляд детёныша окаменяет. Мешок ловчего шьёт Портниха из простой шкуры.', 'The hatchling\'s gaze petrifies. The Tailor sews a hunter\'s sack from a plain pelt.')) };
          if (!this.dome()) return { key: 'need-dome', label: '🛡 ' + L('Нужен купол над вашей землёй', 'You need a dome over your land'), run: () => this.h.toast(L('Без купола над землёй детёныш сразу улетит. Купите купол и поставьте его над своей землёй.', 'Without a dome over your land the hatchling flies off at once. Buy a dome and raise it over your land.')) };
          // Олег 17.11 (2): красть может любой с мешком; без Факела Порядка удары сбивают кражу, мать бьёт в полную силу, а в бою портал не пустит
          const tr = this.h.torch();
          return { key: 'steal', label: '🐉 ' + L('Украсть детёныша', 'Steal the hatchling') + (tr ? '' : ' ⚠️'), run: () => { this.busy = { kind: 'steal', t: STEAL_S, hp: this.h.heroHp(), baby: i, tr }; if (!tr) this.h.toast('⚠️ ' + L('Без Факела Порядка: мать бьёт в полную силу, удар сбивает кражу, а в бою портал не выпустит. Вынести детёныша почти невозможно.', 'Without the Torch of Order the mother hits at full strength, a hit interrupts you, and the portal won\'t let you out in a fight. Almost impossible.')); } };
        }
      }
      return null;
    }
    if (!s.sack && this.merchNear('tailor', hd) && (peltsGet().g[0] || 0) > 0) return { key: 'sack', label: '👜 ' + L('Сшить мешок ловчего (1 простая шкура)', 'Sew a hunter\'s sack (1 plain pelt)'), run: () => this.sew() };
    if (s.baby && hasBag() && s.oil < BAG_OIL && this.h.onKagun(hd) && this.nearSpot(hd)) return { key: 'fill', label: '🛢️ ' + L('Набрать нефти в бурдюк', 'Fill the waterskin with oil'), run: () => { this.busy = { kind: 'fill', t: FILL_S, hp: this.h.heroHp() }; } };
    const d = this.dome();
    if (s.baby && d && this.atFeeder(d, hd)) return { key: 'feed', label: '🍼 ' + L('Покормить', 'Feed') + ': ' + feedNeed(s.baby.lvl, s.oil) + feedLeft(s.baby), run: () => this.feed() };   // FEED-TIMER   // FEED-WHAT
    return null;
  }

  private sew(): void {
    const n = peltsTake('pelt0'); if (n <= 0) return;
    if (n > 1) peltsGive('pelt0', n - 1);
    this.s.sack = Date.now(); this.save();
    this.h.say('👜 ' + L('Портниха сшила мешок ловчего. Теперь — в зал Василиска, с Факелом Порядка в руке. И пусть над вашей землёй стоит купол.', 'The Tailor sewed a hunter\'s sack. Now — to the Basilisk hall with the Torch of Order. And keep a dome over your land.'));
    this.h.questEv('bq_sack');
  }
  private feed(): void {
    const b = this.s.baby; if (!b) return;
    if (!this.atFeeder(this.dome(), this.h.heroDir(), 1)) { this.h.say('🍼 ' + L('Покормить детёныша можно только у кормушки под вашим куполом.', 'You can feed the hatchling only at the feeder under your dome.')); return; }   // FEEDER
    const left = b.fed + FEED_CD_H * H_MS - Date.now();
    const first = b.fed === b.at;   // первое кормление после кражи — сразу
    if (!first && left > 0) { this.h.say('🍼 ' + L(`Детёныш ещё сыт. Следующее кормление через ${hms(left)}. Приготовьте: ${feedNeed(b.lvl, this.s.oil)} (${feedFrom(b.lvl)}).`, `Still full. Next feeding in ${hms(left)}. Prepare: ${feedNeed(b.lvl, this.s.oil)} (${feedFrom(b.lvl)}).`)); return; }   // FEED-TIMER   // FEED-WHAT
    // OILFULL 23.11 (BIBLE §17): птенец 1–9 — бурдюк; подросток 10–24 — бочка нефти + керосин; молодой 25–49 — 2 бочки + мазут; взрослый — мазут
    const lv = b.lvl, hm = orHome();
    if (lv < 10) {
      if (this.s.oil < BAG_OIL) { this.h.say('🛢️ ' + L('Нужен полный бурдюк нефти — наберите его на пятне нафтов на Кагуне.', 'You need a full waterskin of oil — fill it at a naft pool on Kagun.')); return; }
      this.s.oil = 0;
    } else if (lv < 25) {
      if (hm.oil < 1 || hm.kero < 1) { this.h.say('🛢️ ' + L('Подростку нужна бочка нефти и бочка керосина с нефтяного склада вашей земли.', 'A juvenile needs a barrel of oil and a barrel of kerosene from your land\'s oil store.')); return; }
      orTake('oil', 1); orTake('kero', 1);
    } else if (lv < CUB_MAX) {
      if (hm.oil < 2 || hm.mazut < 1) { this.h.say('🛢️ ' + L('Молодому нужны 2 бочки нефти и бочка мазута с нефтяного склада.', 'A young one needs 2 barrels of oil and a barrel of fuel oil from the oil store.')); return; }
      orTake('oil', 2); orTake('mazut', 1);
    } else {
      if (hm.mazut < 1) { this.h.say('🛢️ ' + L('Взрослому Василиску нужна бочка мазута в сутки.', 'An adult Basilisk needs a barrel of fuel oil a day.')); return; }
      orTake('mazut', 1);
    }
    b.fed = Date.now();
    const up = b.lvl < CUB_MAX; if (up) b.lvl++;
    this.save();
    this.h.say('🐉 ' + (!up ? L('Взрослый Василиск сыт. Сурмаг чует его — и лечится слабее.', 'The adult Basilisk is fed. Surmag senses it and heals slower.')
      : b.lvl === 10 ? L('Птенец стал подростком! Теперь ему нужна бочка нефти и керосин — со склада вашей земли.', 'The hatchling is now a juvenile! It needs a barrel of oil and kerosene from your land\'s store.')
      : b.lvl === 25 ? L('Подросток стал молодым Василиском! Теперь ему нужны 2 бочки нефти и мазут.', 'The juvenile is now a young Basilisk! It needs 2 barrels of oil and fuel oil.')
      : b.lvl === CUB_MAX ? L('Взрослый Василиск! Сурмаг в руинах лечится слабее, а огромный демон не ломает забор вашей земли.', 'An adult Basilisk! Surmag heals slower, and the giant demon won\'t smash your fence.')
      : L(`Детёныш выпил и подрос: уровень ${b.lvl}. Следующий корм через 20 ч: ${feedNeed(b.lvl, this.s.oil)}.`, `The hatchling drank and grew: level ${b.lvl}. Next feeding in 20 h: ${feedNeed(b.lvl, this.s.oil)}.`)));   // FEED-WHAT
    this.h.questEv('bq_feed');
    this.cubDrink();   // CUB-LIVE: детёныш подлетает к лорду и пьёт
  }

  private finish(): void {
    const b = this.busy!; this.busy = null;
    if (b.kind === 'fill') { this.s.oil = BAG_OIL; this.save(); this.h.say('🛢️ ' + L('Бурдюк полон нефти — хватит детёнышу на сутки.', 'The waterskin is full of oil — a day\'s food for the hatchling.')); return; }
    const c = this.h.cave();
    if (!c || !c.active || !c.stealBaby(b.baby ?? -1)) return;
    this.carry = true;
    this.h.toast('🐉 ' + L('Детёныш в мешке! Мать в ярости — бегите к порталу!', 'The hatchling is in the sack! The mother is furious — run for the portal!'));
  }

  update(dt: number): void {
    if (this.destroyed) return;
    this.T += dt;
    const hd = this.h.heroDir(), hp = this.h.heroHp(), d = this.dome();
    if (this.carry) {
      if (hp <= 0) { this.carry = false; this.h.toast('🐉 ' + L('Детёныш вырвался из мешка и улетел к матери.', 'The hatchling broke free and flew back to its mother.')); }
      else if (!this.caveOn()) {
        this.carry = false;
        if (!d) this.h.say('🐉 ' + L('Над вашей землёй нет купола — детёныш вырвался и улетел.', 'There is no dome over your land — the hatchling broke free and flew away.'));
        else {
          this.s.baby = { at: Date.now(), lvl: 1, fed: Date.now(), dx: d.exp }; this.save();   // DOME-HOLD
          this.h.say('🐉 ' + L('Детёныш Василиска под вашим куполом: летает над землёй, а за край не вылетит. Кормите его нефтью Кагуна раз в сутки. Купол исчезнет — улетит сразу.', 'The Basilisk hatchling is under your dome: it flies over your land but cannot leave. Feed it Kagun oil daily. If the dome goes, it flies off at once.'));
          this.h.questEv('bq_steal'); this.h.questEv('bq_dome');
        }
      }
    }
    const bb = this.s.baby;
    if (d) this.domeSeen = true;
    if (bb && d && bb.dx !== d.exp) { bb.dx = d.exp; this.save(); }   // DOME-HOLD (Дрон ← AnykeyAM 05.12): помним срок купола — пока он не истёк, купол «не пришёл с сервера» детёныша не выпускает
    if (bb && !d && (bb.dx ? Date.now() > bb.dx : this.domeSeen || this.T > DOME_WAIT_S) && !this.caveOn()) this.flyAway(L('Купол над вашей землёй исчез — детёныш Василиска сразу улетел.', 'The dome over your land is gone — the Basilisk hatchling flew away at once.'));
    else if (bb && Date.now() - bb.fed > HUNGER_H * H_MS) this.flyAway(L('Голодный детёныш вырвался из-под купола и улетел навсегда.', 'The starving hatchling escaped the dome and flew away for good.'));
    if (this.busy) {
      // кражу удары не срывают (Факел Порядка держит), только гибель; набор нефти — любой удар
      const bk = this.busy;
      if (bk.kind === 'steal' && bk.tr ? hp <= 0 || !this.caveOn() : hp < bk.hp - 0.5 || (bk.kind === 'steal' && !this.caveOn())) { this.busy = null; this.h.say(L('Сбили! Начните заново.', 'Interrupted! Try again.')); }
      else if ((this.busy.t -= dt) <= 0) this.finish();
    }
    // CUB-LIVE (Олег 06.12.2026): детёныш живой — летает, планирует, садится, ходит по земле, смотрит на лорда и щебечет; за край купола не выходит
    if (this.s.baby && d) {
      this.ensureCub();
      if (this.cubE) {
        const near = arcM(d.c, hd, this.h.R) < d.r + 150;
        if (this.cubE.enabled !== near) this.cubE.enabled = near;
        if (near) {
          const up = d.c, a = Math.abs(up.y) < 0.9 ? new pc.Vec3(0, 1, 0) : new pc.Vec3(1, 0, 0);
          const t1 = new pc.Vec3().cross(up, a).normalize(), t2 = new pc.Vec3().cross(up, t1).normalize();
          // поведение — только картинка: ошибка в нём прячет детёныша, но игру не роняет
          let dir: pc.Vec3 | null = null;
          try { dir = this.cubMove(Math.min(dt, 0.1), d, hd, t1, t2); } catch (e) { console.warn('[basq] детёныш скрыт из-за ошибки', e); this.cubDead = true; this.dropCub(); }
          if (dir && arcM(dir, hd, this.h.R) < 60) {
            const b = this.s.baby, full = (Date.now() - b.fed) / H_MS < FEED_CD_H;
            this.h.tag('basq-cub', this.cubE.getPosition().clone().add(dir.clone().mulScalar(2.6 * this.cubSc)),
              `<div style="font:800 12px system-ui,sans-serif;color:#ffd6a0;text-shadow:0 1px 3px #000;white-space:nowrap">🐉 ${L('Детёныш Василиска', 'Basilisk hatchling')} · ${L('ур.', 'lv')} ${b.lvl} · ${full ? L('сыт', 'fed') : L('голоден', 'hungry')}</div>`);
          }
        }
      }
    } else if (this.cubE) this.dropCub();
    // FEEDER (Дрон ← AnykeyAM, 09.12.2026): кормушка под своим куполом; подошёл — на табличке отсчёт, у самой кормушки — кнопка кормления
    if (this.s.baby && d && arcM(d.c, hd, this.h.R) < d.r + 150) {
      try {
        const fe = this.ensureFeeder(), fd = this.fdPv ?? this.feederDir(d);   // FEEDER-FREE: в редакторе — там, где выбирают место
        if (!fe.enabled) fe.enabled = true;
        const up = d.c, a = Math.abs(up.y) < 0.9 ? new pc.Vec3(0, 1, 0) : new pc.Vec3(1, 0, 0), t1 = new pc.Vec3().cross(up, a).normalize();
        fe.setPosition(fd.clone().mulScalar(this.h.R + this.h.ground(fd)));
        fe.setRotation(new pc.Quat().setFromMat4(new pc.Mat4().setLookAt(pc.Vec3.ZERO, t1.clone().mulScalar(-1), fd)));
        const m = arcM(fd, hd, this.h.R);
        if (m < 60 && !this.fdPv) {
          const b = this.s.baby, hun = Date.now() - b.fed >= FEED_CD_H * H_MS;
          this.h.tag('basq-feeder', fe.getPosition().clone().add(fd.clone().mulScalar(2.2)),
            `<div style="font:800 12px system-ui,sans-serif;color:${m < FEEDER_SEE && hun ? '#ff5b4a' : '#ffd6a0'};text-shadow:0 1px 3px #000;white-space:nowrap">🍼 ${L('Кормушка', 'Feeder')}${m < FEEDER_SEE ? feedLeft(b) : ''}</div>` + (m < FEEDER_SEE ? `<div style="font:700 11px system-ui,sans-serif;color:#ffe9c8;text-shadow:0 1px 3px #000;white-space:nowrap;text-align:center">${L('Корм', 'Food')}: ${feedNeed(b.lvl, this.s.oil)}</div>` : ''));   // FEED-WHAT
        }
      } catch (e) { console.warn('[basq] кормушка', e); this.dropFeeder(); }
    } else if (this.fdE) this.dropFeeder();
    if (!this.caveOn()) this.remCubs(dt, hd); else if (this.rcs.size) for (const o of [...this.rcs.keys()]) this.dropRem(o);   // EST-SEE 08.12
    if ((this.tick -= dt) > 0 && !this.busy) return;
    this.tick = 0.4;
    if ((this.reT -= 0.4) <= 0) {   // сделанное — повторно в журнал (квест взят позже): questEv сам отсеет
      this.reT = 30;
      if (this.s.sack) this.h.questEv('bq_sack');
      if (this.s.baby) { this.h.questEv('bq_steal'); if (d) this.h.questEv('bq_dome'); }
      if (this.s.baby && this.s.baby.lvl > 1) this.h.questEv('bq_feed');
    }
    this.act = this.busy ? null : this.pick(hd);
    if (this.act && this.act.key.startsWith('need-') && (this.hintT -= 0.4) <= 0) { this.hintT = 20; this.act.run(); }
    this.render();
  }

  private render(): void {
    if (!this.btn) {
      const b = document.createElement('button');
      b.id = 'bq-btn';
      b.style.cssText = 'position:fixed;left:50%;bottom:calc(62px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9500;display:none;padding:9px 16px;border-radius:12px;border:1px solid rgba(255,170,90,.6);background:rgba(28,14,8,.88);color:#ffd6a0;font:800 14px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.5)';
      b.addEventListener('click', (e) => { e.stopPropagation(); this.act?.run(); this.tick = 0; });
      document.body.appendChild(b); this.btn = b;
    }
    const b = this.btn;
    // FEED-RED (Дрон ← AnykeyAM, 06.12.2026): отсчёт до кормления кончился, детёныш голоден — надпись кнопки красная; пока идёт отсчёт и после кормления — обычная
    const hun = this.act?.key === 'feed' && this.s.baby && Date.now() - this.s.baby.fed >= FEED_CD_H * H_MS;
    b.style.color = hun ? '#ff5b4a' : '#ffd6a0'; b.style.borderColor = hun ? 'rgba(255,91,74,.75)' : 'rgba(255,170,90,.6)';   // FEED-RED
    if (this.busy) { b.style.display = 'block'; b.disabled = true; b.textContent = (this.busy.kind === 'steal' ? '🐉 ' : '🛢️ ') + L('Работаю…', 'Working…') + ' ' + Math.max(1, Math.ceil(this.busy.t)); return; }
    b.disabled = false;
    if (!this.act) { b.style.display = 'none'; return; }
    b.style.display = 'block'; b.textContent = this.act.label;
  }

  destroy(): void {
    this.destroyed = true;
    this.dropCub(); this.dropFeeder();   // FEEDER
    for (const o of [...this.rcs.keys()]) this.dropRem(o);   // EST-SEE 08.12
    try { this.btn?.remove(); } catch { /* */ }
    this.btn = null;
  }
}

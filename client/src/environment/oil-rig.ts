// ══ «Чёрная кровь Кагуна», акты 4–9 (Олег 11–12.11; собрано целиком 23.11, OILFULL) ══
// c3_04 «Четыре листа» — чертёж качалки: лист у Маркшейдера, в руинах Нафтограда (под руинами Сурмага), у медведя 24+, у нафта.
// c3_05 «Тара» — дубовые бочки на заказ у Хозяйственника (бондарь), 5 штук за заказ, готовы через OR_ORDER_MIN.
// c3_06 «Первая вышка» — ручная качалка на пятне нафтов Кагуна: сырьё + переработка + золото со склада поместья, манжета поршня
//   (Портниха: добротная шкура — манжета на 30 бочек, матёрая — мастера на 60). Стройка 12 ч (сервер). Пятно — одно на вышку.
// c3_07 «Качай!» — мини-игра давления: стрелка в зелёной зоне — бочка; перекачал — фонтан (3 бочки, 30% пожар). Бочка не чаще 5 мин.
// c3_08 «Чёрный путь» — 10 бочек нефти довезти на свою землю (сгрузить на складе) → Грамота нефтяника.
// c3_09 «Перегонный куб» — на своей земле: нефть → мазут / керосин / бензин; из керосина Оружейник делает огненные склянки.
// Жажда Сурмага: каждая работающая вышка −30 к его лечению в секунду (сервер oilrig.mjs), это видно в окне вышки и над Сурмагом.
// Состояние — surv:kw-oilr-v1 (синк профиля). Вышки, жилы и Жажда — сервер /kingdoms/oil.
// OIL-READY (Дрон ← AnykeyAM, 06.12.2026): после качки поршень 5 мин поднимает нефть — на кнопке и табличке вышки обратный отсчёт,
// по готовности звук (audio/oil-ready.ts) и сообщение «Поршень набрал нефть — можно качать!».
import * as pc from 'playcanvas';
import type { OqHost } from './oil-quest';
import { questMerchAt } from '../merch';
import { currentLang } from '../i18n';
import { oilReadyRing } from '../audio/oil-ready';   // OIL-READY

const KEY = 'surv:kw-oilr-v1';
const OILQ_KEY = 'surv:kw-oilq-v1';
const MERCH_R = 25, NPC_R = 6, RUIN_R = 40, SPOT_R = 7;
const SEARCH_S = 6;
const OR_ORDER_MIN = 10, BARRELS_PER = 5;
const REF_MIN = 10;
const ROAD_N = 10;
const NAFT_SHEET = 3;
const PUMP_MS = 300000;   // OIL-READY: перерыв качки по умолчанию (сервер присылает pumpMs)
/** OIL-READY (Дрон ← AnykeyAM, 06.12.2026): остаток в мс → «4:32»; секунды вверх, «0:01» — последняя секунда. */
const mmss = (ms: number): string => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** OIL-HEAL (Дрон ← AnykeyAM, 08.12.2026): сухое пятно заживает через 3 суток без качки (HEAL_MS в mp-server/oilrig.mjs); остаток → «47 ч 12 мин». */
const HEAL_MS = 3 * 24 * 3600e3;
const hhmm = (ms: number): string => { const m = Math.max(1, Math.ceil(ms / 60000)); return `${Math.floor(m / 60)} ${L('ч', 'h')} ${m % 60} ${L('мин', 'min')}`; };
/** Цены (сырьё своего материка, своя переработка, золото 🪙 со склада). Олег решит — поменяем. */
export const OR_COST = {
  rig: { raw: 4000, mat: 1000, crown: 3000 },
  barrels: { raw: 300, crown: 100 },
  cube: { raw: 2000, mat: 500, crown: 2000 },
  fix: { raw: 300, crown: 200 },
  ext: { raw: 100 },        // EXT-OIL 10.12 (Дрон ← AnykeyAM): огнетушитель = 1 пустая бочка + 100 сырья своего материка
  fixExt: { crown: 200 },   // EXT-OIL: тушение огнетушителем — 1 🧯 + 200 🪙 за починку
};
export type OrCost = { raw?: number; mat?: number; crown?: number };

export interface OrHost extends OqHost {
  npcDir(): pc.Vec3 | null;
  ruins(): pc.Vec3 | null;
  ownLand(d: pc.Vec3): boolean;
  costTxt(c: OrCost): string;
  lack?(c: OrCost): string;   // FIRE-INFO 10.12: чего не хватает на цену c ('' — хватает)
  pay(c: OrCost): boolean;
  post(body: Record<string, unknown>): Promise<any>;
  toast(msg: string): void;
  mapMode(): boolean;
  shake?(a: number, d: number): void;
}
interface Ost {
  sh: number[];            // листы чертежа 1..4
  nk: number;              // нафтов убито после проб
  tara: number;            // пустые дубовые бочки при себе
  oil: number;             // бочки нефти при себе
  ord?: { n: number; at: number };
  cuff: number[];          // манжеты в сумке: [поршня, мастера]
  ext: number;             // EXT-OIL 10.12: огнетушители при себе
  road: number;            // бочек довезено на свою землю
  gram?: number; cube?: number;
  home: { oil: number; mazut: number; kero: number; gas: number; tar: number; fire: number; tara: number; cuff0: number; cuff1: number; ext: number };   // EXT-OIL 10.12: ext — огнетушители на складе; OIL-WH 07.12: tara — пустые бочки на складе; CUFF-WH 10.12: cuff0/cuff1 — манжеты поршня/мастера на складе
  ref?: { k: 'mazut' | 'kero' | 'gas'; at: number };
  taraOk?: number; pumpOk?: number; refOk?: number;
}
type Rig = { i: number; me: number; nm: string; done: number; fire: number; cw: number; left: number; last: number; n: number };
type View = { ok: boolean; now: number; rigs: Rig[]; dry: [number, number][]; cap: number; pumpMs: number; buildMs: number; max: number; th: { rg: number; w: number; a: number; base: number; rk: number; bk: number }; err?: string; got?: number; fire?: number; ms?: number };
type Act = { key: string; label: string; run: () => void } | null;

const L = (ru: string, en: string): string => (currentLang() === 'ru' ? ru : en);
const arcM = (a: pc.Vec3, b: pc.Vec3, R: number): number => Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * R;
const num = (v: unknown): number => Math.max(0, Math.floor(Number(v) || 0));
function lsGet(): Ost {
  let o: any = {};
  try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { o = {}; }
  const h = o.home || {};
  return {
    sh: Array.isArray(o.sh) ? o.sh.filter((x: unknown) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 4) : [],
    nk: num(o.nk), tara: num(o.tara), oil: num(o.oil), road: num(o.road),
    ord: o.ord && num(o.ord.n) > 0 ? { n: num(o.ord.n), at: Number(o.ord.at) || 0 } : undefined,
    cuff: [num(o.cuff?.[0]), num(o.cuff?.[1])], ext: num(o.ext),   // EXT-OIL
    gram: o.gram || undefined, cube: o.cube || undefined,
    home: { oil: num(h.oil), mazut: num(h.mazut), kero: num(h.kero), gas: num(h.gas), tar: num(h.tar), fire: num(h.fire), tara: num(h.tara), cuff0: num(h.cuff0), cuff1: num(h.cuff1), ext: num(h.ext) },   // CUFF-WH EXT-OIL
    ref: o.ref && ['mazut', 'kero', 'gas'].includes(o.ref.k) ? { k: o.ref.k, at: Number(o.ref.at) || 0 } : undefined,
    taraOk: o.taraOk, pumpOk: o.pumpOk, refOk: o.refOk,
  };
}
const probesDone = (): boolean => { try { const o = JSON.parse(localStorage.getItem(OILQ_KEY) || '{}') || {}; return Array.isArray(o.probes) && o.probes.length >= 3; } catch { return false; } };

/** Склад нефтепродуктов на своей земле — для корма Василиска (basil-quest). */
export function orHome(): Ost['home'] { return lsGet().home; }
/** CUFF-TAN 10.12: +1 манжета в сумку (g 1 — поршня, 2 — мастера). */
export function orCuffAdd(g: 1 | 2): void {
  const s = lsGet(); s.cuff[g - 1] = (s.cuff[g - 1] || 0) + 1; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* */ }
}
/** TARA-HOLD 11.12: пустые бочки сумка ⇄ трюм судна: d > 0 — в сумку, d < 0 — из сумки (не больше, чем есть). Возвращает, на сколько изменилось (со знаком). */
export function orTaraAdd(d: number): number {
  const s = lsGet(); d = Math.trunc(Number(d) || 0); if (d < 0) d = -Math.min(-d, s.tara); if (!d) return 0;
  s.tara += d; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { return 0; }
  return d;
}
/** OIL-HOLD 11.12 (Дрон ← AnykeyAM): бочки нефти сумка ⇄ трюм судна: d > 0 — в сумку, d < 0 — из сумки (не больше, чем есть). Возвращает, на сколько изменилось (со знаком). */
export function orOilAdd(d: number): number {
  const s = lsGet(); d = Math.trunc(Number(d) || 0); if (d < 0) d = -Math.min(-d, s.oil); if (!d) return 0;
  s.oil += d; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { return 0; }
  return d;
}
export function orTake(k: keyof Ost['home'], n: number): boolean {
  const s = lsGet(); if (s.home[k] < n) return false;
  s.home[k] -= n; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* */ }
  return true;
}
/** OIL-BAG (Дрон ← Дмитрий👑 М, 06.12.2026: «заказанные у Хозяйственника бочки в сумке не видно, приходится считать в уме»): заказ у Хозяйственника — {per} бочек за заказ, готовы через {min} мин; road — сколько бочек нефти довезти до Грамоты. */
export const OR_ORDER = { per: BARRELS_PER, min: OR_ORDER_MIN, road: ROAD_N };
/** WSKIN 10.12.2026 (Дрон ← Дмитрий👑 М: «бурдюк не видно, нет картинки»): бурдюк Портнихи (surv:kw-oilq-v1 .bag) и нефть в нём для детёныша Василиска (surv:kw-basq-v1 .oil, 0..3) — только чтение, для плитки сумки. */
export function orSkin(): { has: boolean; oil: number } {
  let has = false, oil = 0;
  try { has = !!(JSON.parse(localStorage.getItem(OILQ_KEY) || '{}') || {}).bag; } catch { /* */ }
  try { oil = Math.max(0, Math.min(3, Math.floor(+(JSON.parse(localStorage.getItem('surv:kw-basq-v1') || '{}') || {}).oil || 0))); } catch { /* */ }
  return { has, oil };
}
/** OIL-BAG: поклажа нефтяной цепочки для плиток сумки (kingdoms.ts) — только чтение: пустые бочки, бочки нефти, заказ, манжеты, довезено, Грамота. */
export function orBag(): { tara: number; oil: number; cuff: number[]; road: number; gram: boolean; ord?: { n: number; at: number } } {
  const s = lsGet();
  return { tara: s.tara, oil: s.oil, cuff: s.cuff, road: s.road, gram: !!s.gram, ord: s.ord };
}

// ── мини-игра давления ──
const G_LO = 0.55, G_HI = 0.76, RED = 0.9, NEED_S = 12, RED_S = 1.5, GAME_S = 60;

export class OilRig {
  private s: Ost = lsGet();
  private v: View | null = null;
  private spots: { dir: pc.Vec3; r: number }[] = [];
  private ents = new Map<number, { root: pc.Entity; beam: pc.Entity; fire: pc.Entity; light: pc.Entity; st: string }>();
  private mats: Record<string, pc.StandardMaterial> = {};
  private btn: HTMLButtonElement | null = null;
  private win: HTMLDivElement | null = null;
  private game: { el: HTMLDivElement; p: number; good: number; red: number; t: number; i: number; done: boolean } | null = null;
  private act: Act = null;
  private busy: { kind: 'search'; t: number; hp: number } | null = null;
  private tick = 0; private reT = 3; private pollT = 0; private T = 0;
  private posting = false;
  private skew = 0;   // OIL-READY: часы сервера минус свои (из ответа), чтобы отсчёт не разошёлся с сервером
  private arm = new Map<number, boolean>();   // OIL-READY: моя вышка качает — жду конца перерыва, чтобы прозвенеть один раз
  private ringT = 0;   // OIL-READY: последний сигнал, мс — две вышки сразу не звенят вдвойне
  private destroyed = false;
  private homeAt = 0;   // OIL-PILL 09.12 (Дрон ← AnykeyAM): табличка «Нефтяной склад» видна 6 с после появления, потом гаснет
  private onBear = (e: Event): void => { const lvl = Number((e as CustomEvent).detail) || 0; if (lvl >= 24 && this.sheetsOpen() && !this.s.sh.includes(3)) this.sheet(3); };
  private onNaft = (): void => { if (!this.sheetsOpen() || this.s.sh.includes(4)) return; this.s.nk++; this.save(); if (this.s.nk >= NAFT_SHEET) this.sheet(4); };

  constructor(private h: OrHost) {
    window.addEventListener('kw-bear-kill', this.onBear);
    window.addEventListener('kw-naft-kill', this.onNaft);
    (window as unknown as { __orig?: unknown }).__orig = {
      st: () => this.s, set: (p: Partial<Ost>) => { Object.assign(this.s, p); this.save(); }, view: () => this.v, act: () => this.act?.key ?? null,
      run: () => this.act?.run(), poll: () => this.poll(), game: () => (this.game ? { p: this.game.p, good: this.game.good, red: this.game.red } : null),
      gameWin: (f: boolean) => this.gameEnd(true, f), spot: (i: number) => { const sp = this.h.spots()[i]; return sp ? sp.dir.toArray() : null; },
      post: (b: Record<string, unknown>) => this.h.post(b), ents: () => [...this.ents.keys()],
    };
  }

  private save(): void { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* */ } }
  private sheetsOpen(): boolean { return probesDone() && this.s.sh.length < 4; }
  private bp(): boolean { return this.s.sh.length >= 4; }
  private merchNear(m: 'goods' | 'tailor' | 'arms', hd: pc.Vec3): boolean {
    try { const a = questMerchAt(m); if (!a || !a.d || a.d.length < 3) return false; const v = new pc.Vec3(a.d[0]!, a.d[1]!, a.d[2]!).normalize(); return arcM(v, hd, this.h.R) < MERCH_R; } catch { return false; }
  }
  private sheet(n: number): void {
    if (this.s.sh.includes(n)) return;
    this.s.sh.push(n); this.save();
    const nm = [L('лист Маркшейдера', 'the Surveyor\'s sheet'), L('лист из руин Нафтограда', 'the sheet from the ruins of Naftograd'), L('лист из логова медведя', 'the sheet from the bear\'s den'), L('лист из брюха старого нафта', 'the sheet from an old naft\'s belly')][n - 1];
    this.h.say('📜 ' + L(`Найден ${nm}. Листов чертежа: ${this.s.sh.length} из 4.`, `Found ${nm}. Blueprint sheets: ${this.s.sh.length} of 4.`));
    this.h.questEv('or_s' + n);
    if (this.bp()) setTimeout(() => this.h.say('⛏️ ' + L('Маркшейдер: «Чертёж собран. Теперь тара — без бочек нефть не кладётся никуда. Закажи у Хозяйственника дубовые бочки, а манжету поршня сшей в Кожевне на своём участке из кожи».', 'Surveyor: "The blueprint is whole. Now barrels — oil goes nowhere without them. Order oak barrels from the Housewares merchant and sew a piston cuff from leather in your Tannery."')), 2200);
  }
  private myRigs(): Rig[] { return this.v ? this.v.rigs.filter((r) => r.me) : []; }
  private rigAt(i: number): Rig | undefined { return this.v?.rigs.find((r) => r.i === i); }
  private nearSpot(hd: pc.Vec3): number {
    let best = -1, bm = 1e9;
    this.spots.forEach((s, i) => { const m = arcM(s.dir, hd, this.h.R) - s.r; if (m < SPOT_R && m < bm) { bm = m; best = i; } });
    return best;
  }
  private left(i: number): number { const d = this.v?.dry.find((x) => x[0] === i); return d ? d[1] : this.v?.cap ?? 50; }
  /** OIL-READY: сколько поршню осталось качать (мс); 0 — можно качать. Часы сервера = свои + сдвиг из ответа (телефон может спешить или отставать). */
  private cdMs(r: Rig): number { return r.last ? r.last + (this.v?.pumpMs ?? PUMP_MS) - (Date.now() + this.skew) : 0; }
  private healMs(r: Rig): number { return r.last ? r.last + HEAL_MS - (Date.now() + this.skew) : 0; }   // OIL-HEAL: на качке сервер ставит пятну и вышке одно время last
  private healTxt(r: Rig): string { const ms = this.healMs(r); return ms > 0 ? L(`заживёт через ${hhmm(ms)}`, `heals in ${hhmm(ms)}`) : L('заживает…', 'healing…'); }   // OIL-HEAL
  private setSkew(now: number, t0: number): void { if (Number.isFinite(now) && now > 1e12) this.skew = now - (t0 + Date.now()) / 2; }
  /** OIL-READY (Дрон ← AnykeyAM, 06.12.2026): моя вышка качает нефть (перерыв качки) — по концу перерыва один раз звук и сообщение. */
  private readyPing(): void {
    for (const r of this.myRigs()) {
      const cd = this.cdMs(r), ok = !r.fire && this.left(r.i) > 0;
      if (cd > 0) { this.arm.set(r.i, ok); continue; }   // качает: ждём (горящая или сухая вышка не ждёт)
      if (!ok || !this.arm.get(r.i)) continue;
      this.arm.set(r.i, false);
      this.h.toast('🛢 ' + L('Поршень набрал нефть — можно качать!', 'The piston has drawn oil — ready to pump.'));
      const now = Date.now();
      if (now - this.ringT > 2000) { this.ringT = now; try { oilReadyRing(); } catch { /* звук не должен ронять кадр */ } }
    }
    for (const i of this.arm.keys()) if (!this.rigAt(i)) this.arm.delete(i);   // вышки больше нет — про неё не звеним
  }

  async poll(): Promise<void> {
    if (this.posting) return;
    this.posting = true;
    const t0 = Date.now();
    try { const r = await this.h.post({ op: 'view' }); if (r && r.ok) { this.v = r as View; this.setSkew(r.now, t0); } } finally { this.posting = false; }   // OIL-READY: заодно сверяем часы
  }
  private async call(body: Record<string, unknown>): Promise<View | null> {
    if (this.posting) return null;
    this.posting = true;
    const t0 = Date.now();
    try { const r = await this.h.post(body) as View | null; if (r && r.ok) { this.v = r; this.setSkew(r.now, t0); } return r; } finally { this.posting = false; }   // OIL-READY
  }
  /** FIRE-INFO (Дрон ← AnykeyAM, 10.12.2026): чем тушить пожар и хватает ли этого сейчас. */
  private fireTxt(): string {
    const lk = this.h.lack?.(OR_COST.fix) ?? '';
    const s = this.s, xl = this.h.lack?.(OR_COST.fixExt) ?? '';   // EXT-OIL 10.12: огнетушитель при себе — тушит вместо 300 сырья
    if (s.ext > 0) return '🧯 ' + L(`Тушить пожар — у самой вышки: 1 огнетушитель (при себе ${s.ext}) + `, `Putting out a fire — at the rig: 1 extinguisher (carrying ${s.ext}) + `) + this.h.costTxt(OR_COST.fixExt) + ' ' + L('за починку', 'for repair') + '. ' + (xl ? '❌ ' + L('Сейчас не хватает: ', 'Missing now: ') + xl : '✅ ' + L('Сейчас хватает.', 'You have enough now.'));
    const xs = s.home.ext > 0 ? ' ' + L(`Огнетушители (${s.home.ext}) лежат на Нефтяном складе — возьмите с собой, с ними тушить дешевле.`, `Extinguishers (${s.home.ext}) are in the Oil store — take them along, it's cheaper.`) : ' ' + L('Дешевле — огнетушителем: делается на Нефтяном складе из пустой бочки и ', 'Cheaper with an extinguisher: made in the Oil store from an empty barrel and ') + this.h.costTxt(OR_COST.ext) + '.';
    return '🧯 ' + L('Тушить пожар — у самой вышки: ', 'Putting out a fire — at the rig: ') + this.h.costTxt(OR_COST.fix) + ' (' + L('сырьё своего материка и золото со склада', 'your continent\'s raw and gold from store') + '). ' + (lk ? '❌ ' + L('Сейчас не хватает: ', 'Missing now: ') + lk : '✅ ' + L('Сейчас хватает.', 'You have enough now.')) + xs;   // EXT-OIL
  }
  private errTxt(e?: string, ms?: number): string {
    const m = ms ? Math.ceil(ms / 60000) : 0;
    return ({
      taken: L('На этом пятне уже стоит чужая вышка.', 'Someone\'s rig already stands on this pool.'),
      max: L(`Больше ${this.v?.max ?? 2} вышек на лорда не ставят.`, `No more than ${this.v?.max ?? 2} rigs per lord.`),
      building: L(`Вышка ещё строится: ${m} мин.`, `Still building: ${m} min.`),
      fire: L('Вышка горит! Сначала потушить и починить.', 'The rig is on fire! Put it out and repair first.'),
      cuff: L('Манжета поршня стёрлась — смени её.', 'The piston cuff is worn out — replace it.'),
      dry: L('Пятно выкачано досуха. Оно заживёт, если его не трогать трое суток.', 'The pool is pumped dry. It heals if left alone for three days.'),
      cd: L(`Поршень ещё не набрал нефть: ${mmss(ms ?? 0)}.`, `The piston hasn't drawn oil yet: ${mmss(ms ?? 0)}.`),   // OIL-READY: тем же отсчётом, что на кнопке
      auth: L('Нет подписи Telegram — откройте игру из бота.', 'No Telegram signature — open the game from the bot.'),
    } as Record<string, string>)[e || ''] || L('Не вышло. Попробуйте ещё раз.', 'Didn\'t work. Try again.');
  }

  private pick(hd: pc.Vec3): Act {
    const s = this.s;
    // c3_04: листы чертежа
    if (this.sheetsOpen()) {
      const npc = this.h.npcDir();
      if (!s.sh.includes(1) && npc && arcM(npc, hd, this.h.R) < NPC_R) return { key: 'sheet1', label: '📜 ' + L('Спросить про чертёж качалки', 'Ask about the pump blueprint'), run: () => { this.h.say('⛏️ ' + L('Маркшейдер: «Чертёж Гильдии был в четыре листа. Мой — вот. Второй остался в руинах Нафтограда, под камнями Сурмага — ищи, когда его нет в логове: удар собьёт поиск. Третий утащил медведь, матёрый, от 24-го. Четвёртый проглотил старый нафт — бей их на пятнах».', 'Surveyor: "The Guild\'s blueprint was four sheets. Here\'s mine. The second is in the ruins of Naftograd under Surmag\'s stones — search when he\'s away: a hit breaks your search. A bear took the third — a big one, level 24+. An old naft swallowed the fourth — hunt them at the pools."')); this.sheet(1); } };
      const ru = this.h.ruins();
      if (!s.sh.includes(2) && ru && arcM(ru, hd, this.h.R) < RUIN_R) return { key: 'sheet2', label: '🔎 ' + L('Искать лист в руинах Нафтограда', 'Search the ruins of Naftograd'), run: () => { this.busy = { kind: 'search', t: SEARCH_S, hp: this.h.heroHp() }; } };
    }
    // c3_05: бочки у Хозяйственника
    if (this.merchNear('goods', hd) && (this.bp() || s.taraOk)) {
      if (s.ord && Date.now() >= s.ord.at) return { key: 'tara-take', label: '🛢 ' + L(`Забрать бочки (${s.ord.n})`, `Collect barrels (${s.ord.n})`), run: () => this.taraTake() };
      if (!s.ord) return { key: 'tara-order', label: '🛢 ' + L(`Заказать ${BARRELS_PER} бочек: `, `Order ${BARRELS_PER} barrels: `) + this.h.costTxt(OR_COST.barrels), run: () => this.taraOrder() };
    }
    // CUFF-TAN 10.12 (Дрон ← Дмитрий👑 М): манжеты шьются в Кожевне (рецепты or_cuff1/or_cuff2 в kingdom-world.ts), у Портнихи больше нет
    // огненные склянки у Оружейника
    if (s.home.kero > 0 && this.merchNear('arms', hd)) return { key: 'firev', label: '🔥 ' + L('Огненные склянки: 1 керосин → 5', 'Fire flasks: 1 kerosene → 5'), run: () => { if (orTake('kero', 1)) { this.s = lsGet(); this.s.home.fire += 5; this.save(); this.h.say('🔥 ' + L(`Оружейник залил керосин в склянки: огненных склянок ${this.s.home.fire}. Огонь бьёт нафтов вдвое сильнее.`, `The Armorer filled flasks with kerosene: ${this.s.home.fire} fire flasks. Fire hits nafts twice as hard.`)); } } };
    // c3_06/07: пятна Кагуна
    if (this.h.onKagun(hd) && this.bp() && this.v) {
      const i = this.nearSpot(hd);
      if (i >= 0) {
        const r = this.rigAt(i);
        if (!r) {
          if (this.myRigs().length >= this.v.max) {   // RIG-MAX (Дрон ← AnykeyAM, 07.12.2026): кнопка не пропадает молча — объясняем лимит
            const mx = this.v.max, dryR = this.myRigs().filter((m) => this.left(m.i) <= 0), dry = dryR.length, dt = dryR.map((m) => this.healTxt(m)).join(', ');   // OIL-HEAL
            return { key: 'rigmax', label: '🏗 ' + L(`Вышек уже ${mx} из ${mx} — новую не поставить`, `Rigs ${mx} of ${mx} — can't build more`), run: () => this.h.say('🏗 ' + L(`У лорда не больше ${mx} вышек, у тебя уже ${mx}` + (dry ? ` (выкачано досуха: ${dry}). Сухое пятно заживёт само, если его не трогать трое суток (${dt}), — потом качай снова.` : '.'), `A lord may own at most ${mx} rigs, you have ${mx}` + (dry ? ` (${dry} pumped dry). A dry pool heals if left alone for three days (${dt}).` : '.'))) };
          }
          return { key: 'build', label: '🏗 ' + L('Поставить вышку: ', 'Build a rig: ') + this.h.costTxt(OR_COST.rig) + ' + 🔩', run: () => this.build(i) };
        }
        if (r.me) {
          const now = Date.now();
          if (r.done > now) return null;
          if (r.fire) { const ex = s.ext > 0, c = ex ? OR_COST.fixExt : OR_COST.fix; return { key: 'fix', label: '🧯 ' + L('Потушить и починить: ', 'Put out and repair: ') + (ex ? '1 🧯 + ' : '') + this.h.costTxt(c) + (this.h.lack?.(c) ? ' ❌' : ' ✅'), run: () => this.fix(i) }; }   // EXT-OIL
          if (r.cw <= 0) return { key: 'recuff', label: '🔩 ' + L('Сменить манжету поршня', 'Replace the piston cuff'), run: () => this.recuff(i) };
          if (this.left(i) <= 0) return { key: 'dryheal', label: '♻️ ' + L('Пятно сухое, ', 'Pool is dry, ') + this.healTxt(r), run: () => this.h.say('🛢 ' + this.errTxt('dry') + ' ' + this.healTxt(r) + '.') };   // OIL-HEAL: вместо «Качать нефть» — отсчёт до заживления
          const cd = this.cdMs(r);   // OIL-READY: пока поршень качает нефть — на кнопке обратный отсчёт, по нулю снова «Качать нефть»
          if (cd > 0) return { key: 'pumpcd', label: '🛢 ' + L('Поршень качает нефть: ', 'Piston is pumping oil: ') + mmss(cd), run: () => this.gameStart(i) };
          return { key: 'pump', label: '🛢 ' + L('Качать нефть', 'Pump oil'), run: () => this.gameStart(i) };
        }
      }
    }
    // c3_08/09: своя земля
    if (this.h.ownLand(hd) && (s.oil > 0 || s.gram || s.road > 0 || s.tara > 0 || s.home.tara > 0 || s.cuff[0]! + s.cuff[1]! + s.home.cuff0 + s.home.cuff1 + s.ext + s.home.ext > 0)) return { key: 'home', label: '🛢 ' + L('Нефтяной склад', 'Oil store'), run: () => this.homeWin() };
    return null;
  }

  // ── действия ──
  private taraOrder(): void {
    if (this.s.ord) return;
    if (!this.h.pay(OR_COST.barrels)) { this.h.say('🛢 ' + L('Не хватает на бочки: ', 'Not enough for barrels: ') + this.h.costTxt(OR_COST.barrels)); return; }
    this.s.ord = { n: BARRELS_PER, at: Date.now() + OR_ORDER_MIN * 60000 }; this.save();
    this.h.say('🛢 ' + L(`Бондарь Хозяйственника собирает ${BARRELS_PER} дубовых бочек — заберите через ${OR_ORDER_MIN} мин при следующей встрече.`, `The cooper is making ${BARRELS_PER} oak barrels — collect them in ${OR_ORDER_MIN} min next time you meet.`));
  }
  private taraTake(): void {
    const o = this.s.ord; if (!o || Date.now() < o.at) return;
    this.s.tara += o.n; this.s.ord = undefined;
    const first = !this.s.taraOk && this.s.tara >= BARRELS_PER;
    if (first) this.s.taraOk = Date.now();
    this.save();
    this.h.say('🛢 ' + L(`Пустых бочек при себе: ${this.s.tara}.`, `Empty barrels with you: ${this.s.tara}.`));
    if (this.s.taraOk) this.h.questEv('or_tara');
    if (first) setTimeout(() => this.h.say('⛏️ ' + L('Маркшейдер: «Бочки есть. Нужна манжета поршня — её шьют в Кожевне на своём участке из кожи. Потом выбирай свободное пятно на Кагуне и ставь вышку».', 'Surveyor: "You have barrels. Now a piston cuff — sew it from leather in your Tannery. Then pick a free pool on Kagun and build your rig."')), 2000);
  }
  /** CUFF-TAN 10.12: манжета из Кожевни — в сумку (g 1 — поршня, 2 — мастера). */
  cuffAdd(g: 1 | 2): void { orCuffAdd(g); this.s = lsGet(); }
  taraAdd(d: number): number { const r = orTaraAdd(d); this.s = lsGet(); return r; }   // TARA-HOLD 11.12: пустые бочки в трюм и обратно
  oilAdd(d: number): number { const r = orOilAdd(d); this.s = lsGet(); return r; }   // OIL-HOLD 11.12: бочки нефти в трюм и обратно
  private takeCuff(): number {
    if (this.s.cuff[1]! > 0) { this.s.cuff[1]! -= 1; this.save(); return 2; }
    if (this.s.cuff[0]! > 0) { this.s.cuff[0]! -= 1; this.save(); return 1; }
    return 0;
  }
  private async build(i: number): Promise<void> {
    if (this.s.cuff[0]! + this.s.cuff[1]! <= 0) { this.h.say('🔩 ' + (this.s.home.cuff0 + this.s.home.cuff1 > 0 ? L(`Манжеты (${this.s.home.cuff0 + this.s.home.cuff1}) лежат на Нефтяном складе — заберите их на своей земле.`, `Your cuffs (${this.s.home.cuff0 + this.s.home.cuff1}) are in the Oil store — take them on your land.`) : L('Нужна манжета поршня — её шьют в Кожевне: 5 кожи (на 30 бочек) или 5 дублёной кожи (манжета мастера, на 60 бочек).', 'You need a piston cuff — sew it in your Tannery: 5 leather (30 barrels) or 5 tanned leather (master cuff, 60 barrels).'))); return; }   // CUFF-WH
    if (!this.h.pay(OR_COST.rig)) { this.h.say('🏗 ' + L('Не хватает на вышку: ', 'Not enough for a rig: ') + this.h.costTxt(OR_COST.rig)); return; }
    const g = this.takeCuff();
    const r = await this.call({ op: 'build', i, g });
    if (!r || !r.ok) { this.s.cuff[g - 1]! += 1; this.save(); this.h.say('🏗 ' + this.errTxt(r?.err) + ' ' + L('(расход возвращён манжетой; сырьё и золото — на складе не вернуть, напишите в поддержку)', '(cuff returned; contact support for materials)')); return; }
    const hrs = Math.round((r.buildMs || 0) / 360000) / 10;
    this.h.say('🏗 ' + L(`Вышка заложена. Стройка ${hrs} ч. Нафты чуют железо — держите пятно.`, `Rig started. Building takes ${hrs} h. Nafts smell the iron — hold the pool.`));
  }
  private async fix(i: number): Promise<void> {
    this.s = lsGet();
    if (this.s.ext > 0) {   // EXT-OIL 10.12: есть огнетушитель при себе — тушим им, платим только починку; сервер отказал — огнетушитель возвращается
      if (!this.h.pay(OR_COST.fixExt)) { this.h.say('🧯 ' + L('Огнетушитель есть, но не хватает на починку: ', 'You have an extinguisher, but not enough for repair: ') + this.h.costTxt(OR_COST.fixExt)); return; }
      this.s.ext -= 1; this.save();
      const r = await this.call({ op: 'fix', i });
      if (!r || !r.ok) { this.s = lsGet(); this.s.ext += 1; this.save(); this.h.say(this.errTxt(r?.err)); return; }
      this.h.say('🧯 ' + L(`Огнетушитель сбил пламя, мастер Оружейника перебрал качалку. Огнетушителей при себе: ${this.s.ext}.`, `The extinguisher put out the flames and the pump was rebuilt. Extinguishers with you: ${this.s.ext}.`));
      return;
    }
    if (!this.h.pay(OR_COST.fix)) { this.h.say('🧯 ' + L('Не хватает на починку: ', 'Not enough to repair: ') + this.h.costTxt(OR_COST.fix) + (this.h.lack?.(OR_COST.fix) ? '. ' + L('Не хватает ещё: ', 'Still missing: ') + this.h.lack(OR_COST.fix) : '')); return; }   // FIRE-INFO
    const r = await this.call({ op: 'fix', i });
    this.h.say(r && r.ok ? '🧯 ' + L('Пожар потушен, мастер Оружейника перебрал качалку.', 'Fire out — the Armorer\'s smith rebuilt the pump.') : this.errTxt(r?.err));
  }
  private async recuff(i: number): Promise<void> {
    const g = this.takeCuff();
    if (!g) { this.h.say('🔩 ' + (this.s.home.cuff0 + this.s.home.cuff1 > 0 ? L(`Манжеты (${this.s.home.cuff0 + this.s.home.cuff1}) лежат на Нефтяном складе — заберите их на своей земле.`, `Your cuffs (${this.s.home.cuff0 + this.s.home.cuff1}) are in the Oil store — take them on your land.`) : L('Манжет нет — сшейте в Кожевне из кожи или дублёной кожи.', 'No cuffs — sew one in your Tannery from leather or tanned leather.'))); return; }   // CUFF-WH
    const r = await this.call({ op: 'cuff', i, g });
    if (!r || !r.ok) { this.s.cuff[g - 1]! += 1; this.save(); this.h.say(this.errTxt(r?.err)); return; }
    this.h.say('🔩 ' + L(`Манжета сменена: на ${g === 2 ? 60 : 30} бочек.`, `Cuff replaced: ${g === 2 ? 60 : 30} barrels.`));
  }

  // ── мини-игра ──
  private gameStart(i: number): void {
    if (this.game) return;
    if (this.s.tara <= 0) { this.h.say('🛢 ' + (this.s.home.tara > 0 ? L(`Пустые бочки (${this.s.home.tara}) лежат на Нефтяном складе — заберите их на своей земле.`, `Your empty barrels (${this.s.home.tara}) are in the Oil store — take them on your land.`) : L('Нет пустых бочек — закажите у Хозяйственника.', 'No empty barrels — order them from the Housewares merchant.'))); return; }   // OIL-WH 07.12
    const r = this.rigAt(i); if (!r) return;
    const cd = this.cdMs(r);   // OIL-READY: отсчёт тот же, что на кнопке
    if (cd > 0) { this.h.say('🛢 ' + this.errTxt('cd', cd)); return; }
    if (this.left(i) <= 0) { this.h.say('🛢 ' + this.errTxt('dry') + ' ' + this.healTxt(r) + '.'); return; }   // OIL-HEAL
    const el = document.createElement('div');
    el.className = 'or-game';
    el.style.cssText = 'position:fixed;left:50%;bottom:calc(64px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:10070;width:min(360px,86vw);padding:10px 12px;border-radius:14px;border:1px solid rgba(233,210,154,.55);background:rgba(16,12,9,.92);color:#f3e6c4;font:700 13px system-ui,sans-serif;box-shadow:0 6px 22px rgba(0,0,0,.6);user-select:none;touch-action:none';
    el.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:6px"><span>🛢 ${L('Давление', 'Pressure')}</span><span class="or-tm"></span></div>`
      + `<div style="position:relative;height:18px;border-radius:9px;background:#2a2018;overflow:hidden"><div style="position:absolute;left:${G_LO * 100}%;width:${(G_HI - G_LO) * 100}%;top:0;bottom:0;background:#2f8a3a"></div><div style="position:absolute;left:${RED * 100}%;right:0;top:0;bottom:0;background:#a3201c"></div><div class="or-nd" style="position:absolute;top:-2px;bottom:-2px;width:4px;background:#fff;border-radius:2px;box-shadow:0 0 6px #fff"></div></div>`
      + `<div style="margin:8px 0 6px;height:8px;border-radius:4px;background:#2a2018;overflow:hidden"><div class="or-pg" style="height:100%;width:0;background:linear-gradient(90deg,#3a2a12,#e9c46a)"></div></div>`
      + `<div style="display:flex;gap:8px"><button class="or-pump" style="flex:1;padding:12px 0;border-radius:12px;border:1px solid #e9d29a;background:#3a2a12;color:#fff;font:900 16px system-ui,sans-serif">⬆️ ${L('Качать', 'Pump')}</button><button class="or-stop" style="padding:12px 14px;border-radius:12px;border:1px solid #777;background:#222;color:#ddd;font:800 14px system-ui,sans-serif">✖</button></div>`
      + `<div style="margin-top:6px;font:600 11px system-ui,sans-serif;opacity:.8">${L('Держите стрелку в зелёной зоне. В красной — фонтан: 3 бочки, но может вспыхнуть пожар (3 из 10).', 'Keep the needle in the green. Red means a gusher: 3 barrels, but it may catch fire (3 in 10).')}<br>${this.fireTxt()}</div>`;   // FIRE-INFO
    document.body.appendChild(el);
    const g = { el, p: 0.2, good: 0, red: 0, t: 0, i, done: false };
    const push = (e: Event): void => { e.preventDefault(); e.stopPropagation(); if (this.game === g) g.p = Math.min(1, g.p + 0.085); };
    el.querySelector('.or-pump')!.addEventListener('pointerdown', push);
    el.querySelector('.or-stop')!.addEventListener('click', (e) => { e.stopPropagation(); this.gameEnd(false, false); });
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.game = g;
  }
  private gameStep(dt: number): void {
    const g = this.game; if (!g || g.done) return;
    g.t += dt;
    g.p = Math.max(0, g.p - dt * (0.16 + 0.05 * Math.sin(this.T * 2.3)) + dt * 0.04 * Math.sin(this.T * 5.1));
    if (g.p >= G_LO && g.p <= G_HI) g.good += dt;
    if (g.p >= RED) g.red += dt; else g.red = Math.max(0, g.red - dt * 0.5);
    const nd = g.el.querySelector('.or-nd') as HTMLDivElement | null, pg = g.el.querySelector('.or-pg') as HTMLDivElement | null, tm = g.el.querySelector('.or-tm') as HTMLSpanElement | null;
    if (nd) nd.style.left = `calc(${(g.p * 100).toFixed(1)}% - 2px)`;
    if (pg) pg.style.width = `${Math.min(100, (g.good / NEED_S) * 100).toFixed(0)}%`;
    if (tm) tm.textContent = `${Math.max(0, Math.ceil(GAME_S - g.t))} ${L('с', 's')}`;
    if (this.h.heroHp() <= 0) { this.gameEnd(false, false); return; }
    if (g.red >= RED_S) this.gameEnd(true, true);
    else if (g.good >= NEED_S) this.gameEnd(true, false);
    else if (g.t >= GAME_S) { this.h.say('🛢 ' + L('Давление упало — поршень ушёл вхолостую. Попробуйте ещё раз.', 'Pressure dropped — the piston ran dry. Try again.')); this.gameEnd(false, false); }
  }
  private async gameEnd(win: boolean, gush: boolean): Promise<void> {
    const g = this.game; if (!g || g.done) return;
    g.done = true; try { g.el.remove(); } catch { /* */ } this.game = null;
    if (!win) return;
    const r = await this.call({ op: 'pump', i: g.i, f: gush ? 1 : 0 });
    if (!r || !r.ok) { this.h.say('🛢 ' + this.errTxt(r?.err, r?.ms)); return; }
    const got = r.got || 0, fill = Math.min(got, this.s.tara), spill = got - fill;
    this.s.tara -= fill; this.s.oil += fill;
    const first = !this.s.pumpOk && fill > 0;
    if (first) this.s.pumpOk = Date.now();
    this.save();
    if (gush) this.h.shake?.(0.5, 0.8);
    this.h.say((gush ? '⛲ ' + L('Фонтан! ', 'Gusher! ') : '🛢 ') + L(`Бочек нефти при себе: ${this.s.oil} (+${fill}).`, `Oil barrels with you: ${this.s.oil} (+${fill}).`) + (spill > 0 ? ' ' + L(`Тары не хватило — ${spill} ушло в землю.`, `Not enough barrels — ${spill} soaked into the ground.`) : ''));
    if (r.fire) setTimeout(() => this.h.toast('🔥 ' + L('Вышка загорелась! Пока горит, качать нельзя.', 'The rig caught fire! No pumping while it burns.') + ' ' + this.fireTxt()), 900);   // FIRE-INFO
    if (this.s.pumpOk) this.h.questEv('or_pump');
    if (first) setTimeout(() => this.h.say('⛏️ ' + L(`Маркшейдер: «Первая бочка! Пока вышка качает, Сурмаг в руинах лечится слабее. Теперь вези нефть на свою землю — ${ROAD_N} бочек, и Гильдия даст Грамоту нефтяника».`, `Surveyor: "Your first barrel! While the rig pumps, Surmag heals slower. Now haul oil to your own land — ${ROAD_N} barrels, and the Guild grants an Oilman's Charter."`)), 2500);
  }

  // ── своя земля: склад, Грамота, перегонный куб ──
  /** OIL-WH 07.12 (Дрон ← Дмитрий👑 М: «у бочек вес есть, а на склад не убираются»): «Сложить всё» на своей земле уносит бочки нефти и пустые бочки на Нефтяной склад
   *  (нефть — как «Сгрузить нефть», с зачётом Чёрного пути). Перекладка внутри своего хранилища: сколько ушло из сумки, столько пришло на склад. Возврат — сколько бочек унесено. */
  stash(hd: pc.Vec3): number {
    if (!this.h.ownLand(hd)) return 0;
    const n = this.s.oil, e = this.s.tara;
    if (n > 0) this.homeAct('unload');
    if (e > 0) { this.s.tara = 0; this.s.home.tara += e; this.save(); this.h.say('🛢 ' + L(`Пустые бочки (${e}) — на Нефтяном складе. На складе пустых: ${this.s.home.tara}.`, `Empty barrels (${e}) moved to the Oil store. Empty in store: ${this.s.home.tara}.`)); }
    const c = this.s.cuff[0]! + this.s.cuff[1]!;   // CUFF-WH 10.12 (Дрон ← Дмитрий👑 М): «Сложить всё» уносит и манжеты
    if (c > 0) this.homeAct('cput');
    const x = this.s.ext;   // EXT-OIL 10.12: «Сложить всё» уносит и огнетушители
    if (x > 0) this.homeAct('xput');
    this.homeDraw();
    return n + e + c + x;
  }
  /** OIL-WHWIN 09.12 (Дрон ← AnykeyAM): открыл главный склад на своей земле — рядом сам открывается Нефтяной склад, ушёл со склада — закрывается. */
  private whAuto = false; private whWas = false;
  private tn = 0;   // TARA-N 10.12: сколько пустых бочек взять — последнее введённое число
  private hx = '';   // TARA-PM 11.12: последняя отрисовка окна склада — без изменений не перерисовывать
  whSync(on: boolean, hd: pc.Vec3, near: () => DOMRect | null): void {
    const s = this.s;
    if (!on) { this.whWas = false; if (this.whAuto && this.win) this.win.style.display = 'none'; this.whAuto = false; return; }
    if (this.whWas) return;
    this.whWas = true;
    if (!this.h.ownLand(hd) || !(s.oil > 0 || s.gram || s.road > 0 || s.tara > 0 || s.home.tara > 0 || s.cuff[0]! + s.cuff[1]! + s.home.cuff0 + s.home.cuff1 + s.ext + s.home.ext > 0)) return;   // CUFF-WH
    if (this.win && this.win.style.display !== 'none') return;
    this.homeWin(); this.whAuto = true;
    requestAnimationFrame(() => {
      const w = this.win, r = near(); if (!w || !r || !this.whAuto) return;
      const W = document.documentElement.clientWidth || innerWidth, H = document.documentElement.clientHeight || innerHeight, ww = w.offsetWidth || 300, wh = w.offsetHeight || 200;
      const x = W - r.right >= r.left ? Math.min(r.right + 8, W - ww - 4) : Math.max(4, r.left - ww - 8);
      w.style.transform = 'none'; w.style.removeProperty('translate');
      w.style.left = Math.round(x) + 'px'; w.style.top = Math.round(Math.max(4, Math.min(r.top, H - wh - 4))) + 'px';
    });
  }
  /** OIL-FAN 09.12 (Дрон ← Дмитрий👑 М): кнопка «🛢 Нефтяной склад» в веере короны — у кого есть вышка, нефть или бочки; открывается на своей земле, повторное нажатие закрывает. */
  fanOn(): boolean { const s = this.s, h = s.home; return this.myRigs().length > 0 || s.oil > 0 || !!s.gram || s.road > 0 || s.tara > 0 || h.tara > 0 || h.oil > 0 || s.cuff[0]! + s.cuff[1]! + h.cuff0 + h.cuff1 + s.ext + h.ext > 0; }   // CUFF-WH EXT-OIL
  fanOpen(hd: pc.Vec3): string {
    if (this.win && this.win.style.display !== 'none') { this.win.style.display = 'none'; this.whAuto = false; return ''; }
    if (!this.h.ownLand(hd)) return '🛢 ' + L('Нефтяной склад стоит на твоей земле: подойди к своему участку.', 'The oil store is on your land: go to your plot.');
    this.whAuto = false; this.homeWin(); return '';
  }
  private homeWin(): void {
    if (!this.win) {
      const w = document.createElement('div');
      w.className = 'or-win';
      w.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10061;width:min(380px,90vw);max-height:84vh;overflow:auto;padding:12px 14px;border-radius:14px;border:1px solid rgba(233,210,154,.55);background:rgba(16,12,9,.95);color:#f3e6c4;font:600 13px system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.65)';
      w.addEventListener('pointerdown', (e) => e.stopPropagation());
      for (const ev of ['keydown', 'keyup', 'keypress']) w.addEventListener(ev, (e) => e.stopPropagation());   // TARA-N: цифры в поле не уходят в управление игрой
      w.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter' && (e.target as HTMLElement).id === 'or-tn') this.homeAct('ttn'); });   // TARA-N
      w.addEventListener('input', (e) => { const el = e.target as HTMLInputElement; if (el.id === 'or-tn') this.tn = Math.max(0, Math.floor(Number(el.value) || 0)); });   // TARA-PM 11.12: введённое число не сбрасывается перерисовкой
      w.addEventListener('click', (e) => { e.stopPropagation(); const b = (e.target as HTMLElement).closest('[data-or]') as HTMLElement | null; if (b) this.homeAct(b.dataset.or || ''); });
      document.body.appendChild(w); this.win = w;
    }
    if (!this.whAuto) { this.win.style.left = '50%'; this.win.style.top = '50%'; this.win.style.transform = 'translate(-50%,-50%)'; }   // OIL-WHWIN: по кнопке — по центру
    this.win.style.display = 'block';
    this.homeDraw();
    void this.poll().then(() => this.homeDraw());   // OIL-CNT: свежие вышки с сервера
  }
  private homeDraw(): void {
    const w = this.win; if (!w || w.style.display === 'none') return;
    const s = this.s, h = s.home, now = Date.now();
    const bt = (k: string, txt: string, on = true): string => `<button data-or="${k}" ${on ? '' : 'disabled'} style="margin:3px 4px 0 0;padding:7px 10px;border-radius:10px;border:1px solid ${on ? '#e9d29a' : '#555'};background:${on ? '#3a2a12' : '#222'};color:${on ? '#fff' : '#888'};font:800 12px system-ui,sans-serif">${txt}</button>`;
    let x = `<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:15px">🛢 ${L('Нефтяной склад', 'Oil store')}</b>${bt('close', '✖')}</div>`;
    x += `<div style="margin-top:6px">${L('При себе', 'Carrying')}: 🛢 ${s.oil} · ${L('пустых бочек', 'empty barrels')} ${s.tara}</div>`;
    x += `<div>${L('На складе', 'In store')}: 🛢 ${h.oil} · 🟤 ${L('мазут', 'fuel oil')} ${h.mazut} · 🔥 ${L('керосин', 'kerosene')} ${h.kero} · ⛽ ${L('бензин', 'gasoline')} ${h.gas} · ${L('смола', 'tar')} ${h.tar} · ${L('огн. склянки', 'fire flasks')} ${h.fire}</div>`;
    if (s.oil > 0) x += bt('unload', `⬇️ ${L('Сгрузить нефть', 'Unload oil')} (${s.oil})`);
    x += `<div style="margin-top:6px">${L('Пустых бочек на складе', 'Empty barrels in store')}: ${h.tara}</div>`;   // OIL-WH 07.12
    if (s.tara > 0) x += bt('tput', `⬇️ ${L('Сложить пустые бочки', 'Store empty barrels')} (${s.tara})`);
    if (h.tara > 0) {   // TARA-N 10.12 (Дрон ← AnykeyAM): окошко — сколько пустых бочек взять с собой
      const v = Math.max(1, Math.min(h.tara, this.tn || h.tara));
      x += `<div style="margin-top:4px;display:flex;align-items:center;flex-wrap:wrap;gap:4px">${L('Взять', 'Take')} ${bt('tn-', '<span style="font-size:16px;padding:0 6px">−</span>')}<input id="or-tn" type="number" inputmode="numeric" min="1" max="${h.tara}" step="1" value="${v}" style="width:70px;padding:6px 8px;border-radius:8px;border:1px solid #e9d29a;background:#1e160d;color:#fff;font:800 13px system-ui,sans-serif">${bt('tn+', '<span style="font-size:16px;padding:0 6px">+</span>')} ${L('из', 'of')} ${h.tara}${bt('ttn', `⬆️ ${L('Взять', 'Take')}`)}${bt('ttake', `${L('Все', 'All')} (${h.tara})`)}</div>`;
    }
    const cs = s.cuff[0]! + s.cuff[1]!, ch = h.cuff0 + h.cuff1;   // CUFF-WH 10.12 (Дрон ← Дмитрий👑 М): манжеты — сумка ⇄ Нефтяной склад
    if (cs + ch > 0) x += `<div style="margin-top:6px">🔩 ${L('Манжеты на складе', 'Cuffs in store')}: ${ch}${ch ? ` (${L('поршня', 'piston')} ${h.cuff0} · ${L('мастера', 'master')} ${h.cuff1})` : ''} · ${L('при себе', 'carrying')} ${cs}</div>`;
    if (cs > 0) x += bt('cput', `⬇️ ${L('Сложить манжеты', 'Store cuffs')} (${cs})`);
    if (ch > 0) x += bt('ctake', `⬆️ ${L('Взять манжеты', 'Take cuffs')} (${ch})`);
    {   // EXT-OIL 10.12 (Дрон ← AnykeyAM): огнетушители — делаются здесь из пустой бочки и сырья материка, тушат пожар вышки вместо 300 сырья
      const tr = h.tara + s.tara, lk = this.h.lack?.(OR_COST.ext) ?? '';
      x += `<div style="margin-top:6px">🧯 ${L('Огнетушители', 'Extinguishers')}: ${L('при себе', 'carrying')} ${s.ext} · ${L('на складе', 'in store')} ${h.ext}</div>`;
      x += `<div style="opacity:.8;font-size:12px">${L('Огнетушитель: 1 пустая бочка + ', 'Extinguisher: 1 empty barrel + ')}${this.h.costTxt(OR_COST.ext)}. ${L('Тушит пожар вышки вместо 300 сырья (починка 200 🪙 остаётся). Носите с собой на Кагун.', 'Puts out a rig fire instead of 300 raw (200 🪙 repair remains). Carry it to Kagun.')}${!tr ? ' ❌ ' + L('нет пустых бочек', 'no empty barrels') : lk ? ' ❌ ' + L('не хватает: ', 'missing: ') + lk : ''}</div>`;
      x += bt('xmk', `🧯 ${L('Сделать огнетушитель', 'Make an extinguisher')}`, tr > 0 && !lk);
      if (s.ext > 0) x += bt('xput', `⬇️ ${L('Сложить огнетушители', 'Store extinguishers')} (${s.ext})`);
      if (h.ext > 0) x += bt('xtake', `⬆️ ${L('Взять огнетушители', 'Take extinguishers')} (${h.ext})`);
    }
    x += `<div style="margin-top:8px">📜 ${s.gram ? L('Грамота нефтяника есть.', 'Oilman\'s Charter granted.') : L(`Грамота нефтяника: довезено ${Math.min(s.road, ROAD_N)} из ${ROAD_N} бочек.`, `Oilman's Charter: ${Math.min(s.road, ROAD_N)} of ${ROAD_N} barrels delivered.`)}</div>`;
    if (s.gram && !s.cube) x += bt('cube', `⚗️ ${L('Поставить перегонный куб', 'Build a still')}: ${this.h.costTxt(OR_COST.cube)}`);
    if (s.cube) {
      if (s.ref) {
        const left = s.ref.at - now;
        x += `<div style="margin-top:6px">⚗️ ${L('Куб гонит', 'Distilling')}: ${({ mazut: L('мазут', 'fuel oil'), kero: L('керосин', 'kerosene'), gas: L('бензин', 'gasoline') })[s.ref.k]} — ${left > 0 ? Math.ceil(left / 60000) + ' ' + L('мин', 'min') : L('готово', 'ready')}</div>`;
        if (left <= 0) x += bt('reftake', '⬇️ ' + L('Забрать из куба', 'Take from the still'));
      } else {
        x += `<div style="margin-top:6px">⚗️ ${L('Перегнать', 'Distill')} (${REF_MIN} ${L('мин', 'min')}):</div>`;
        x += bt('ref:mazut', `🟤 ${L('мазут', 'fuel oil')} (1 🛢)`, h.oil >= 1) + bt('ref:kero', `🔥 ${L('керосин', 'kerosene')} (1 🛢)`, h.oil >= 1) + bt('ref:gas', `⛽ ${L('бензин', 'gasoline')} (2 🛢)`, h.oil >= 2);
      }
    }
    const my = (this.v?.rigs || []).filter((r) => r.me);   // OIL-CNT 09.12 (Дрон ← Дмитрий👑 М): свои вышки в окне склада
    if (this.v) { const mn = Date.now() + this.skew; x += `<div style="margin-top:8px">🏗 ${L('Твоих вышек', 'Your rigs')}: ${my.length} ${L('из', 'of')} ${this.v.max}${my.length ? ' · ' + L('готово качать', 'ready to pump') + ': ' + my.filter((r) => r.done <= mn && !r.fire && (!r.last || mn - r.last >= this.v!.pumpMs)).length : ''}</div>`; }   // OIL-CNT
    if (my.length) x += `<div style="margin-top:4px;opacity:.9">${this.fireTxt()}</div>`;   // FIRE-INFO
    const th = this.v?.th;
    if (th) x += `<div style="margin-top:10px;padding-top:8px;border-top:1px solid #3a2e22">☠️ ${L('Жажда Сурмага', 'Surmag\'s thirst')}: ${th.rg > 0 ? L(`лечится +${th.rg}/с`, `heals +${th.rg}/s`) : L('жилы сухи — не лечится!', 'veins dry — no healing!')}<br><span style="opacity:.8">${L(`Качали за час вышек у всех лордов: ${th.w} (−${th.rk} каждая) · взрослых Василисков: ${th.a} (−${th.bk})`, `Working rigs: ${th.w} (−${th.rk} each) · adult Basilisks: ${th.a} (−${th.bk})`)}</span></div>`;
    if (x === this.hx || (document.activeElement as HTMLElement | null)?.id === 'or-tn') return;   // TARA-PM 11.12: окно перерисовывалось каждые 0,4 с и сбрасывало число, которое вводит игрок
    this.hx = x;
    w.innerHTML = x;
  }
  private homeAct(k: string): void {
    const s = this.s;
    if (k === 'close') { if (this.win) this.win.style.display = 'none'; this.whAuto = false; return; }   // OIL-WHWIN
    if (k === 'tn-' || k === 'tn+') {   // TARA-PM 11.12 (Дрон ← AnykeyAM): кнопки − и + у окошка «сколько пустых бочек взять»: по одной, от 1 до лежащих на складе
      const el = this.win?.querySelector('#or-tn') as HTMLInputElement | null; if (!el) return;
      const v = Math.max(1, Math.min(Math.max(1, s.home.tara), Math.floor(Number(el.value) || 0) + (k === 'tn+' ? 1 : -1)));
      el.value = String(v); this.tn = v; return;
    }
    if (k === 'unload') {
      const n = s.oil; if (n <= 0) return;
      s.oil = 0; s.home.oil += n; s.tara += 0; s.road += n;
      const gram = !s.gram && s.road >= ROAD_N;
      if (gram) s.gram = Date.now();
      this.save();
      this.h.say('🛢 ' + L(`Сгружено ${n} бочек нефти. На складе: ${s.home.oil}.`, `Unloaded ${n} barrels. In store: ${s.home.oil}.`));
      if (s.gram) this.h.questEv('or_road');
      if (gram) setTimeout(() => this.h.say('📜 ' + L('Гильдия смолокуров выдала Грамоту нефтяника: теперь на своей земле можно поставить перегонный куб.', 'The Tar Guild granted you an Oilman\'s Charter: you may now build a still on your land.')), 1500);
    } else if (k === 'tput' || k === 'ttake') {   // OIL-WH 07.12: пустые бочки — сумка ⇄ Нефтяной склад, все разом
      const put = k === 'tput', n = put ? s.tara : s.home.tara; if (n <= 0) return;
      if (put) { s.tara = 0; s.home.tara += n; } else { s.home.tara = 0; s.tara += n; }
      this.save();
      this.h.say('🛢 ' + (put ? L(`Пустые бочки (${n}) — на складе.`, `Empty barrels (${n}) stored.`) : L(`Пустых бочек при себе: ${s.tara}.`, `Empty barrels with you: ${s.tara}.`)));
    } else if (k === 'ttn') {   // TARA-N 10.12: взять со склада столько пустых бочек, сколько вписано (не больше, чем лежит); сколько ушло со склада, столько пришло в сумку
      const el = this.win?.querySelector('#or-tn') as HTMLInputElement | null, want = Math.floor(Number(el?.value || 0));
      el?.blur();   // TARA-PM 11.12: после «Взять» окно перерисуется с новыми числами
      if (!(want > 0)) { this.h.say('🛢 ' + L('Впишите, сколько пустых бочек взять.', 'Enter how many empty barrels to take.')); return; }
      const n = Math.min(want, s.home.tara); if (n <= 0) return;
      s.home.tara -= n; s.tara += n; this.tn = want;
      this.save();
      this.h.say('🛢 ' + L(`Взято пустых бочек: ${n}. При себе: ${s.tara}, на складе: ${s.home.tara}.`, `Took ${n} empty barrels. With you: ${s.tara}, in store: ${s.home.tara}.`));
    } else if (k === 'cput' || k === 'ctake') {   // CUFF-WH 10.12: манжеты — сумка ⇄ Нефтяной склад, все разом; сколько ушло, столько пришло
      const put = k === 'cput', a = put ? s.cuff[0]! : s.home.cuff0, b = put ? s.cuff[1]! : s.home.cuff1; if (a + b <= 0) return;
      if (put) { s.cuff[0] = 0; s.cuff[1] = 0; s.home.cuff0 += a; s.home.cuff1 += b; } else { s.home.cuff0 = 0; s.home.cuff1 = 0; s.cuff[0] = s.cuff[0]! + a; s.cuff[1] = s.cuff[1]! + b; }
      this.save();
      this.h.say('🔩 ' + (put ? L(`Манжеты (${a + b}) — на Нефтяном складе. На складе: ${s.home.cuff0 + s.home.cuff1}.`, `Cuffs (${a + b}) stored. In store: ${s.home.cuff0 + s.home.cuff1}.`) : L(`Манжет при себе: ${s.cuff[0]! + s.cuff[1]!}.`, `Cuffs with you: ${s.cuff[0]! + s.cuff[1]!}.`)));
    } else if (k === 'xmk') {   // EXT-OIL 10.12: переработка — вход (бочка + сырьё) списан целиком, выход 1 огнетушитель при себе
      const fromHome = s.home.tara > 0;
      if (!fromHome && s.tara <= 0) { this.h.say('🧯 ' + L('Нет пустой бочки — закажите у Хозяйственника.', 'No empty barrel — order from the Housewares merchant.')); return; }
      if (!this.h.pay(OR_COST.ext)) { this.h.say('🧯 ' + L('Не хватает на огнетушитель: ', 'Not enough for an extinguisher: ') + (this.h.lack?.(OR_COST.ext) || this.h.costTxt(OR_COST.ext))); return; }
      if (fromHome) s.home.tara -= 1; else s.tara -= 1;
      s.ext += 1; this.save();
      this.h.say('🧯 ' + L(`Огнетушитель готов: при себе ${s.ext}. При пожаре вышки он тушит вместо 300 сырья.`, `Extinguisher ready: carrying ${s.ext}. It puts out a rig fire instead of 300 raw.`));
    } else if (k === 'xput' || k === 'xtake') {   // EXT-OIL: огнетушители — сумка ⇄ Нефтяной склад, все разом; сколько ушло, столько пришло
      const put = k === 'xput', n = put ? s.ext : s.home.ext; if (n <= 0) return;
      if (put) { s.ext = 0; s.home.ext += n; } else { s.home.ext = 0; s.ext += n; }
      this.save();
      this.h.say('🧯 ' + (put ? L(`Огнетушители (${n}) — на Нефтяном складе.`, `Extinguishers (${n}) stored.`) : L(`Огнетушителей при себе: ${s.ext}.`, `Extinguishers with you: ${s.ext}.`)));
    } else if (k === 'cube') {
      if (!s.gram || s.cube) return;
      if (!this.h.pay(OR_COST.cube)) { this.h.say('⚗️ ' + L('Не хватает на куб: ', 'Not enough for a still: ') + this.h.costTxt(OR_COST.cube)); return; }
      s.cube = Date.now(); this.save();
      this.h.say('⚗️ ' + L('Перегонный куб стоит на вашей земле.', 'The still stands on your land.'));
    } else if (k.startsWith('ref:')) {
      const kk = k.slice(4) as 'mazut' | 'kero' | 'gas', need = kk === 'gas' ? 2 : 1;
      if (!s.cube || s.ref || s.home.oil < need) return;
      s.home.oil -= need; s.ref = { k: kk, at: Date.now() + REF_MIN * 60000 }; this.save();
    } else if (k === 'reftake') {
      const r = s.ref; if (!r || Date.now() < r.at) return;
      s.home[r.k] += 1; if (r.k === 'mazut') s.home.tar += 1;
      if (r.k === 'gas') s.tara += 1;   // вторая бочка освободилась
      s.ref = undefined;
      if (!s.refOk) s.refOk = Date.now();
      this.save();
      this.h.say('⚗️ ' + L('Готово: ', 'Done: ') + ({ mazut: L('бочка мазута (+смола)', 'a barrel of fuel oil (+tar)'), kero: L('бочка керосина', 'a barrel of kerosene'), gas: L('бочка бензина', 'a barrel of gasoline') })[r.k]);
      this.h.questEv('or_ref');
    }
    this.homeDraw();
  }

  // ── вышки в мире ──
  private mat(k: string, d: [number, number, number], em?: [number, number, number]): pc.StandardMaterial {
    let m = this.mats[k];
    if (!m) { m = new pc.StandardMaterial(); m.diffuse = new pc.Color(...d); if (em) { m.emissive = new pc.Color(...em); } m.gloss = 0.3; m.update(); this.mats[k] = m; }
    return m;
  }
  private box(p: pc.Entity, sz: [number, number, number], at: [number, number, number], m: pc.StandardMaterial, rot?: [number, number, number], type: 'box' | 'cylinder' | 'cone' = 'box'): pc.Entity {
    const e = new pc.Entity('or-part', this.h.app);
    e.addComponent('render', { type, material: m, castShadows: false });
    e.setLocalScale(...sz); e.setLocalPosition(...at); if (rot) e.setLocalEulerAngles(...rot);
    p.addChild(e); return e;
  }
  /** Ручная качалка из простых форм: рама, стойка, коромысло с «головой», кривошип, устье. */
  private makeRig(i: number): { root: pc.Entity; beam: pc.Entity; fire: pc.Entity; light: pc.Entity; st: string } {
    const sp = this.spots[i]!, R = this.h.R;
    const d = sp.dir, a = Math.abs(d.y) < 0.9 ? new pc.Vec3(0, 1, 0) : new pc.Vec3(1, 0, 0);
    const t1 = new pc.Vec3().cross(d, a).normalize();
    const pd = d.clone().add(t1.clone().mulScalar((sp.r + 2.2) / R)).normalize();
    const root = new pc.Entity('or-rig-' + i, this.h.app);
    root.setPosition(pd.clone().mulScalar(R + this.h.ground(pd)));
    root.setRotation(new pc.Quat().setFromMat4(new pc.Mat4().setLookAt(pc.Vec3.ZERO, t1.clone().mulScalar(-1), pd)));
    const wood = this.mat('w', [0.35, 0.24, 0.14]), iron = this.mat('i', [0.18, 0.18, 0.2]), dark = this.mat('k', [0.05, 0.05, 0.06]);
    this.box(root, [1.6, 0.3, 5.2], [0, 0.15, 0], wood);
    this.box(root, [0.25, 3.2, 0.25], [-0.55, 1.7, 0.3], wood, [0, 0, -9]);
    this.box(root, [0.25, 3.2, 0.25], [0.55, 1.7, 0.3], wood, [0, 0, 9]);
    const piv = new pc.Entity('or-piv', this.h.app); piv.setLocalPosition(0, 3.25, 0.3); root.addChild(piv);
    this.box(piv, [0.32, 0.4, 5.4], [0, 0, 0.2], wood);
    this.box(piv, [0.5, 1.1, 0.5], [0, -0.3, -2.55], iron);   // «голова»
    this.box(piv, [0.06, 2.6, 0.06], [0, -1.6, -2.75], dark);   // штанга
    this.box(root, [0.6, 0.6, 0.6], [0, 0.6, -2.4], iron, [90, 0, 0], 'cylinder');   // устье
    this.box(root, [1.2, 1.2, 0.35], [0, 1.1, 2.2], iron, [0, 0, 90], 'cylinder');   // кривошип
    this.box(root, [0.9, 0.9, 0.9], [0, 0.75, 2.2], dark);   // противовес
    const fire = new pc.Entity('or-fire', this.h.app); fire.setLocalPosition(0, 1.6, -2.4); root.addChild(fire);
    this.box(fire, [1.4, 2.8, 1.4], [0, 0, 0], this.mat('f', [1, 0.4, 0.05], [1, 0.45, 0.05]), undefined, 'cone');
    const light = new pc.Entity('or-light', this.h.app);
    light.addComponent('light', { type: 'omni', color: new pc.Color(1, 0.5, 0.15), intensity: 3, range: 18, castShadows: false });
    fire.addChild(light); fire.enabled = false;
    this.h.app.root.addChild(root);
    return { root, beam: piv, fire, light, st: '' };
  }
  private drawRigs(hd: pc.Vec3): void {
    const now = Date.now(), seen = new Set<number>();
    for (const r of this.v?.rigs ?? []) {
      const sp = this.spots[r.i]; if (!sp) continue;
      const near = arcM(sp.dir, hd, this.h.R) < 260 && !this.h.mapMode();
      if (!near) continue;
      seen.add(r.i);
      let e = this.ents.get(r.i);
      if (!e) { e = this.makeRig(r.i); this.ents.set(r.i, e); }
      const building = r.done > now, working = !building && !r.fire && r.last && now - r.last < 3600e3;
      const st = (building ? 'b' : r.fire ? 'f' : working ? 'w' : 'i');
      if (e.st !== st) { e.st = st; e.root.setLocalScale(1, building ? 0.55 : 1, 1); e.fire.enabled = !!r.fire; }
      e.beam.setLocalEulerAngles(working || (r.me && this.game) ? Math.sin(this.T * 2.2 + r.i) * 16 : 0, 0, 0);
      if (r.fire) { const k = 0.85 + 0.3 * Math.sin(this.T * 17 + r.i); e.fire.setLocalScale(k, 0.9 + 0.25 * Math.sin(this.T * 11), k); }
      if (arcM(sp.dir, hd, this.h.R) < 70) {
        const who = r.me ? L('твоя', 'yours') : (r.nm || L('чужая', 'someone\'s'));
        const sub = building ? L(`строится ${Math.ceil((r.done - now) / 60000)} мин`, `building ${Math.ceil((r.done - now) / 60000)} min`)
          : r.fire ? L('🔥 горит', '🔥 on fire') : `${L('жила', 'vein')} ${r.left}/${this.v?.cap ?? 50}` + (r.me ? ` · 🔩 ${r.cw}` : '');
        const heal = !building && !r.fire && r.left <= 0 ? `<br><span style="font-weight:800;color:#9fe3a0">♻️ ${this.healTxt(r)}</span>` : '';   // OIL-HEAL: сухое пятно — отсчёт до заживления (ч и мин)
        const cd = r.me && !building && !r.fire ? this.cdMs(r) : 0;   // OIL-READY: моя вышка качает — отсчёт до готовности третьей строкой таблички
        this.h.tag('or-rig-' + r.i, e.root.getPosition().clone().add(sp.dir.clone().mulScalar(5)), `<div style="font:800 12px system-ui,sans-serif;color:#e9d29a;text-shadow:0 1px 3px #000;text-align:center;white-space:nowrap">🛢 ${L('Вышка', 'Rig')} · ${who}<br><span style="font-weight:600">${sub}</span>${cd > 0 ? `<br><span style="font-weight:800;color:#ffd27a">⏳ ${L('поршень качает', 'piston pumping')}: ${mmss(cd)}</span>` : ''}${heal}</div>`);
      }
    }
    for (const [i, e] of this.ents) if (!seen.has(i)) { try { e.root.destroy(); } catch { /* */ } this.ents.delete(i); }
  }

  update(dt: number): void {
    if (this.destroyed) return;
    this.T += dt;
    if (!this.spots.length) this.spots = this.h.spots();
    const hd = this.h.heroDir();
    this.gameStep(dt);
    if (this.busy) {
      if (this.h.heroHp() < this.busy.hp - 0.5) { this.busy = null; this.h.say(L('Сбили! Начните заново.', 'Interrupted! Try again.')); }
      else if ((this.busy.t -= dt) <= 0) { this.busy = null; this.h.say('🔎 ' + L('Под обломками — промасленный свёрток.', 'Under the rubble — an oily bundle.')); this.sheet(2); }
    }
    this.drawRigs(hd);
    this.readyPing();   // OIL-READY
    const hot = this.h.onKagun(hd) || this.h.ownLand(hd) || (this.win && this.win.style.display !== 'none');
    if ((this.pollT -= dt) <= 0 && this.bp()) { this.pollT = hot ? 15 : 120; void this.poll(); }
    if ((this.tick -= dt) > 0 && !this.busy) return;
    this.tick = 0.4;
    if ((this.reT -= 0.4) <= 0) {   // сделанное — повторно в журнал (квест взят позже): questEv сам отсеет
      this.reT = 30;
      for (const n of this.s.sh) this.h.questEv('or_s' + n);
      if (this.s.taraOk) this.h.questEv('or_tara');
      if (this.myRigs().some((r) => r.done <= Date.now())) this.h.questEv('or_rig');
      if (this.s.pumpOk) this.h.questEv('or_pump');
      if (this.s.gram) this.h.questEv('or_road');
      if (this.s.refOk) this.h.questEv('or_ref');
    }
    if (this.win && this.win.style.display !== 'none') { if (!this.h.ownLand(hd)) this.win.style.display = 'none'; else this.homeDraw(); }
    this.act = this.busy || this.game ? null : this.pick(hd);
    this.render();
  }

  private render(): void {
    if (!this.btn) {
      const b = document.createElement('button');
      b.id = 'or-btn';
      b.style.cssText = 'position:fixed;left:50%;bottom:calc(110px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9500;display:none;padding:9px 16px;border-radius:12px;border:1px solid rgba(233,210,154,.6);background:rgba(24,16,8,.9);color:#f3e6c4;font:800 14px system-ui,sans-serif;transition:opacity 1s;box-shadow:0 4px 14px rgba(0,0,0,.5);max-width:86vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      b.addEventListener('click', (e) => { e.stopPropagation(); this.act?.run(); this.tick = 0; });
      document.body.appendChild(b); this.btn = b;
    }
    const b = this.btn;
    if (this.busy) { b.style.display = 'block'; b.disabled = true; b.textContent = '🔎 ' + L('Ищу…', 'Searching…') + ' ' + Math.max(1, Math.ceil(this.busy.t)); return; }
    b.disabled = false;
    if (this.act?.key !== 'home') this.homeAt = 0;   // OIL-PILL
    else if (!this.homeAt) this.homeAt = Date.now();   // OIL-PILL
    if (!this.act || (this.homeAt && Date.now() - this.homeAt > 6000)) { b.style.display = 'none'; return; }   // OIL-PILL
    b.style.display = 'block'; b.innerHTML = this.act.label;
    b.style.opacity = this.homeAt && Date.now() - this.homeAt > 4800 ? '0' : '1';   // OIL-PILL: плавно гаснет
  }

  destroy(): void {
    this.destroyed = true;
    window.removeEventListener('kw-bear-kill', this.onBear);
    window.removeEventListener('kw-naft-kill', this.onNaft);
    for (const e of this.ents.values()) { try { e.root.destroy(); } catch { /* */ } }
    this.ents.clear();
    try { this.btn?.remove(); this.win?.remove(); this.game?.el.remove(); } catch { /* */ }
    this.btn = null; this.win = null; this.game = null; this.arm.clear();   // OIL-READY
  }
}

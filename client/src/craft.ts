// Дрон 18.11: окно Кузницы (оружие и броня из металла) и Мастерской (луки и арбалеты) — пока только разработчикам.
// Открывается само, когда лорд подходит к своей постройке на участке; CRAFT-BAG 18.11: все ресурсы — из сумки, выбор количества.
import type { CraftItem, CraftKind } from './kingdom-world';

export interface CraftWorld { craftInfo(k: CraftKind): CraftItem[]; craftMake(k: CraftKind, id: string, q?: number): string; craftStart(k: CraftKind, id: string, q: number, done: (m: string) => void): string;
  craftScrapList(k: CraftKind): CraftScrap[]; craftScrap(k: CraftKind, u: string): string; craftScrapAll(k: CraftKind): string; craftMetalTxt(): string; craftStats?(rid: string): string[] }   // CRF-DESC 25.11: что даёт вещь и куда   // UO-SMITH 19.11: переплавка/разбор, бонусы сорта металла
/** UO-SMITH 19.11: вещь из сумки, которую можно переплавить (Кузница) или разобрать (Мастерская, Кожевня); back — что вернётся. */
/** SMELT-DUR 17.12 (Дрон ← Lidiya: «в переплавке непонятно, какая кирка сломанная»): прочность на плитке переплавки. */
const scrDur = (d: number): string => d < 0 ? '' : d <= 0 ? '<div class="g" style="background:rgba(224,80,58,.25);color:#ff8a7a">💔 сломана</div>' : `<div class="g" style="background:rgba(0,0,0,.25);color:${d > 50 ? '#8fe08a' : d > 25 ? '#ffd166' : '#ff8a7a'}">прочность ${d}%</div>`;
export interface CraftScrap { u: string; ic: string; name: string; ex: number; mk: string; back: string; d: number }   // SMELT-DUR 17.12: d — прочность %, -1 нет прочности

// CRAFT-EX 18.11 (Дрон): чем выше навык, тем чаще выходит ЭКСКЛЮЗИВ — та же вещь, но на 10…15% сильнее
// (атака у оружия, защита у щита, у блюда — лечение). Каждая сделанная вещь — отдельной плиткой в сумке.
// SKILL4 18.11 (Дрон): четыре навыка — Кузнец (forge), Столяр (wshop), Кожевник (tan), Повар (cook), каждый 1…100%.
// Ресурсы 4 сортов: рецепт I сорта качает навык максимум до 25%, II — до 50%, III — до 75%, IV — до 100%;
// рецепт сорта N открыт с навыка (N−1)×25%. Крафт может сорваться (половина материала пропала, вещи нет).
// Удачный крафт качает навык не всегда (шанс падает с ростом навыка и у потолка сорта) и не больше чем на 0.1%.
// Навык хранится в сотых долях процента (100 = 1%, 10000 = 100%), чтобы не копить ошибку дробей.
export interface CraftInst { u: string; id: string; ex: number; ts: number; r?: string; w?: 1; mk?: string; d?: number }   // ITEM-DUR 20.11: d — своя прочность этой штуки (нет — 100%)   // UO-SMITH 19.11: mk — клеймо мастера (имя)   // CRF-WH 19.11: w — лежит на складе, не в сумке
export interface CraftSt { sk: number; sv: Record<CraftKind, number>; rs: Record<string, number>; it: CraftInst[]; g?: string[]; wr?: Record<string, number>; sf?: Record<string, number>; ww?: { l: number; h: number } }   // CRF-V3 20.11: sf — дробь навыка меньше сотой %, ww — навыки ношения (сотые %)   // wr — CRF-WH: слитки/доски/кожа сортов на складе   // g — WPN-PCT: оружие, впервые полученное крафтом
const CRAFT_LS = 'surv:craft';
const LTH_DEL = /^(lth_(cap|coat|glv|boot)_[1-4]|armor-arch-leather|armor-arch-ranger|armor-barb-fur|fur-trophy)$/;   // LTH-DEL 19.11
// FORGE-DEL 19.11 (Дрон: «из кузницы тоже удали все предметы»): все вещи Кузницы — модели (id) и рецепты (r); Мастерская и Кожевня (staff, hy-staff, hy-cloak…) не задеты
// TAN-DEL 19.11 (Дрон: «эти предметы тоже удали из Кожевни»): + hy-cloak, hy-tome (Державные плащ и фолиант) — из сумки и со склада
const FORGE_DEL = /^(dagger|sword|axe|sword2h|axe2h|steelsword|shield|hy-(scepter|amulet|ring|seal|aura|shield|breastplate|boots|crown|cloak|tome)|armor-knight-plate|plate_(iron|steel|silver))(_t[1-4])?$/;
let forgeGone: string[] = [];
export const craftForgeGone = (): string[] => { const a = forgeGone; forgeGone = []; return a; };   // FORGE-DEL: оружие из крафта, ушедшее из владения
export const CRAFT_EX_PER_SK = 0.25;   // шанс эксклюзива, % = навык × 0.25 (1% навыка → 0.25%, 100% → 25%)
export const CRAFT_TIER_CAP = [2500, 5000, 7500, 10000];   // потолок навыка (сотые %) для ресурса I…IV сорта
export const CRAFT_GAIN_MAX = 10;                          // не больше +0.1% за один удачный крафт
export const CRAFT_SK_NAME: Record<CraftKind, [string, string, string]> = {   // [навык, иконка, мастерская]
  forge: ['Кузнец', '⚒️', 'Кузница'], wshop: ['Столяр', '🪚', 'Мастерская'], tan: ['Кожевник', '🧵', 'Кожевня'], cook: ['Повар', '🍲', 'Кухня'], jewel: ['Ювелир', '💍', 'Ювелирное дело'],   // JEWEL 26.11
};
const SK_KINDS: CraftKind[] = ['forge', 'wshop', 'tan', 'cook', 'jewel'];
let cst: CraftSt | null = null, cRaw: string | null = null;
export function craftSt(): CraftSt {
  let raw: string | null = null; try { raw = localStorage.getItem(CRAFT_LS); } catch { /* */ }
  if (cst && raw === cRaw) return cst;   // профиль мог приехать с сервера — перечитываем при смене строки
  cRaw = raw;
  let v: Partial<CraftSt> = {};
  try { const x = JSON.parse(raw || '{}'); if (x && typeof x === 'object') v = x; } catch { /* */ }
  const sv = {} as Record<CraftKind, number>, rs: Record<string, number> = {};
  for (const k of SK_KINDS) sv[k] = Math.max(100, Math.min(10000, Math.floor(Number(v.sv?.[k]) || 100)));   // прежний общий навык (sk) не переносим: новые 4 навыка с 1%
  if (v.rs && typeof v.rs === 'object') for (const [k, n] of Object.entries(v.rs)) if (Number(n) > 0) rs[k] = Math.floor(Number(n));
  cst = { sk: Math.max(1, Math.min(100, Number(v.sk) || 1)), sv, rs, it: Array.isArray(v.it) ? v.it.filter((x) => x && typeof x.id === 'string') : [] };
  // LTH-DEL 19.11 (Дрон: «удали все кожаные доспехи… из сумки, из игры и из крафта»): кожаный сет и прежние кожаные доспехи — из сумки и со склада, надетое снимается
  const lthN = cst.it.length; cst.it = cst.it.filter((x) => !LTH_DEL.test(x.id) && !LTH_DEL.test(x.r || ''));
  if (cst.it.length !== lthN) { try { localStorage.removeItem('surv:kw-lth-eq'); } catch { /* */ } craftSave(); }
  if (Array.isArray(v.g)) cst.g = v.g.map(String);
  // FORGE-DEL 19.11: выкованное — из сумки и со склада; оружие, впервые полученное крафтом, — из владения и из рук (kingdoms.ts craftTake)
  const fgN = cst.it.length; cst.it = cst.it.filter((x) => !FORGE_DEL.test(x.id) && !FORGE_DEL.test(x.r || ''));
  if (cst.it.length !== fgN || cst.g?.some((id) => FORGE_DEL.test(id))) { forgeGone.push(...(cst.g || []).filter((id) => FORGE_DEL.test(id))); if (cst.g) cst.g = cst.g.filter((id) => !FORGE_DEL.test(id)); craftSave(); }
  // CRF-V3 20.11: дробь навыка (0…1 сотой %) и навыки ношения кожи (l) и тяжёлых доспехов (h)
  if (v.sf && typeof v.sf === 'object') { const sf: Record<string, number> = {}; for (const [k, n] of Object.entries(v.sf)) if (Number(n) > 0 && Number(n) < 1) sf[k] = Number(n); cst.sf = sf; }
  if (v.ww && typeof v.ww === 'object') cst.ww = { l: Math.max(0, Math.min(10000, Number(v.ww.l) || 0)), h: Math.max(0, Math.min(10000, Number(v.ww.h) || 0)) };
  if (v.wr && typeof v.wr === 'object') { const wr: Record<string, number> = {}; for (const [k, n] of Object.entries(v.wr)) if (Number(n) > 0) wr[k] = Math.floor(Number(n)); cst.wr = wr; }   // CRF-WH 19.11
  return cst;
}
/** CRF-WH 19.11 (Дрон: «всё из сумки — на склад»): выкованная вещь (u) или n штук ресурса сорта (id) — между сумкой и складом. Только перекладывание. */
export function craftStore(what: 'crf' | 'crs', id: string, toWh: boolean, n = 1): boolean {
  const s = craftSt();
  if (what === 'crf') { const x = s.it.find((q) => q.u === id); if (!x || !!x.w === toWh) return false; if (toWh) x.w = 1; else delete x.w; craftSave(); return true; }
  const wr = (s.wr ??= {}), src = toWh ? s.rs : wr, dst = toWh ? wr : s.rs, m = Math.min(Math.floor(n), src[id] || 0);
  if (m <= 0) return false;
  src[id] = (src[id] || 0) - m; if (!src[id]) delete src[id];
  dst[id] = (dst[id] || 0) + m;
  craftSave(); return true;
}
function craftSave(): void { try { cRaw = JSON.stringify(cst); localStorage.setItem(CRAFT_LS, cRaw); } catch { /* */ } }
/** Навык в процентах текстом; мелкие прибавки (меньше сотой %) — с 3–4 знаками. */   // SK-TXT 23.11 (Дрон: «навык крафта не растёт»): до 10% — 4 знака, дальше 3, чтобы прибавка за вещь была видна (было 2 знака с 1%)
export const craftSkTxt = (v: number): string => { const p = v / 100, d = p === 0 ? 2 : p >= 10 ? 3 : 4, s = p.toFixed(d).replace(/\.?0+$/, ''); return (s === '0' && v > 0 ? '<0.0001' : s) + '%'; };
/** С какого навыка (сотые %) открыт рецепт сорта t (1…4). */
export const craftTierMin = (t: number): number => (t <= 1 ? 0 : CRAFT_TIER_CAP[t - 2]!);
// CRF-V3 20.11 (Дрон: «делай в игре», расчёт v3 — bot-tasks/craft-armor-calc.md на 46): Кузнец, Кожевник и Столяр по одним правилам, Повар как был.
// Навык растёт за КАЖДЫЙ удачный крафт: материала в вещи / K × окно × ранг материала, K = K0 × e^(0,035 × навык%) единиц материала на 1%.
// Окно вещи: внутри — полная прибавка, выше окна — половина, выше потолка набора — 0. Вещь открыта с начала окна и с порога сорта (25/50/75%).
// Ранг материала: I ×1, II ×1,5, III ×2, IV ×3. Выплавка, выделка и распил навык не качают. Дробь меньше сотой % копится в sf.
export const CRAFT_K0: Partial<Record<CraftKind, number>> = { forge: 8700, tan: 5200, wshop: 8700, jewel: 8700 };   // кожи в рецептах ≈ в 1,7 раза меньше слитков, досок — как слитков (WS-PRICE 24.11: было 87000 при досках ×10)
export const CRAFT_RANK_K = [1, 1.5, 2, 3];
export const CRAFT_SPD25 = [2, 0.4];
// CRF-X10 24.11 (Дрон: «во всех крафтах до 30% навыка прокачка ×10, после 30% плавно снижай»): ×10 до 30%,
// от 30% до 60% множитель плавно (косинусом) спускается к прежнему темпу: Кузнец и Кожевник ×0,4, Столяр и Повар ×1.
export const CRAFT_X10 = { mul: 10, from: 30, to: 60 };
export function craftSpdMul(k: CraftKind, s: number): number {
  const base = k === 'forge' || k === 'tan' ? CRAFT_SPD25[1]! : 1, x = CRAFT_X10;
  if (s < x.from) return x.mul;
  if (s >= x.to) return base;
  const f = (1 + Math.cos(Math.PI * (s - x.from) / (x.to - x.from))) / 2;
  return base + (x.mul - base) * f;
}   // CRF-25 21.11 (Дрон): Кузнец и Кожевник — до 25% навыка прибавка ×2, после 25% ×0,4 («прям долго»)
export interface CraftWin { lo: number; hi: number; cap: number; set: string; slot: string }
const WIN_LIGHT: Record<string, [number, number]> = { glv: [0, 7], boot: [5, 12], shl: [10, 17], cap: [13, 20], coat: [18, 25] };   // кольчуга и кожа, потолок 70%
const WIN_HEAVY: Record<string, [number, number]> = { glv: [50, 56], boot: [54, 60], shl: [58, 64], cap: [62, 68], coat: [66, 72] };   // латы и крепленая кожа, потолок 100%
const WIN_WOOD: Record<string, [number, number]> = { club: [0, 25], bow: [20, 50], staff: [45, 75], crossbow: [70, 100] };
const WIN_FW: Record<string, [number, number]> = { sw1: [0, 25], shr: [15, 40], sw2: [30, 55], shc: [60, 85] };   // FORGE-SW 20.11
const JEWEL_WIN: Record<string, [number, number]> = { jw_ring: [0, 25], jw_amulet: [10, 35], jw_seal: [20, 45], jw_tome: [30, 55], jw_aura: [40, 70] };   // JEWEL 26.11
/** Окно прокачки вещи (в %), набор (вкладка окна) и слот; null — рецепт навык не качает (ресурсы, блюда). */
export function craftWin(k: CraftKind, id: string): CraftWin | null {
  const m = /^lth_(cap|coat|glv|boot|shl)_[1-4]_(knt|stl|chn|lth|rlt)$/.exec(id);
  if (m && (k === 'forge' || k === 'tan')) {
    const hv = m[2] === 'stl' || m[2] === 'knt' || m[2] === 'rlt', w = (hv ? WIN_HEAVY : WIN_LIGHT)[m[1]!]!;
    // LTH-WIN 21.11 (Дрон: «сделай как на металле, чтобы в Кожевне сеты открывались с прокачкой»): кожа по окнам WIN_LIGHT, крепленая — WIN_HEAVY, как кольчуга и латы
    return { lo: w[0], hi: w[1], cap: hv ? 100 : 70, set: m[2] === 'knt' ? 'stl' : m[2]!, slot: m[1]! };
  }
  if (k === 'tan' && /^sling_/.test(id)) return { lo: 0, hi: 10, cap: 70, set: 'sling', slot: 'sling' };
  if (k === 'tan' && /^or_cuff[12]$/.test(id)) return { lo: 0, hi: 25, cap: 70, set: 'cuff', slot: 'cuff' };   // CUFF-TAN 10.12 (Дрон): манжеты вышки — как инструменты Кузницы
  if (k === 'forge' && /^tl_(axe|pick|sick)_[1-4]$/.test(id)) return { lo: 0, hi: 25, cap: 100, set: 'tool', slot: id.split('_')[1]! };   // TOOLS4 27.11 (Дрон): топор, кирка, серп — как одноручный меч
  if (k === 'forge' && id === 'hy-scepter') return { lo: 75, hi: 100, cap: 100, set: 'misc', slot: 'scepter' };
  // FORGE-SW 20.11 (Дрон): мечи и щиты Кузницы — окна прокачки (одноручный 0–25%, круглый щит 15–40%, двуручный 30–55%, Державный щит 60–85%)
  const fw = /^fw_(sw1|sw2|shr|shc)_[1-4]$/.exec(id);
  if (k === 'forge' && fw) { const w = WIN_FW[fw[1]!]!; return { lo: w[0], hi: w[1], cap: 100, set: fw[1]!.startsWith('sw') ? 'wpn' : 'shd', slot: fw[1]! }; }
  const jw = JEWEL_WIN[id];   // JEWEL 26.11: вещи Странника в Ювелирном деле
  if (k === 'jewel' && jw) return { lo: jw[0], hi: jw[1], cap: 100, set: 'jwl', slot: 'jwl' };
  if (k === 'wshop') {
    const f = /^club/.test(id) ? 'club' : /^bow/.test(id) ? 'bow' : /staff/.test(id) ? 'staff' : /^crossbow/.test(id) ? 'crossbow' : '';
    const w = WIN_WOOD[f];
    if (w) return { lo: w[0], hi: w[1], cap: 100, set: f, slot: f };
  }
  return null;
}
/** Навык ремесла с дробью, сотые %. */
export const craftSkV = (k: CraftKind): number => { const s = craftSt(); return s.sv[k] + (s.sf?.[k] || 0); };
const v3 = (k: CraftKind, id?: string): boolean => !!CRAFT_K0[k] && !!id && !!craftWin(k, id);
/** С какого навыка (сотые %) открыта вещь: порог сорта и начало окна. */
// WS-ALL 20.11 (Дрон): в Мастерской любое оружие с 0 навыка, запирает только сорт дерева (дуб 25%, тис 50%, бакаут 75%)
export const craftOpenAt = (k: CraftKind, id: string, t: number): number => Math.max(craftTierMin(t), k !== 'wshop' && k !== 'jewel' && v3(k, id) ? craftWin(k, id)!.lo * 100 : 0);
/** Прибавка навыка (сотые %) за удачный крафт вещи id сорта t, где материала units штук. */
export function craftGainOf(k: CraftKind, id: string, t: number, units: number): number {
  const K0 = CRAFT_K0[k], w = craftWin(k, id), v = craftSkV(k), s = v / 100;
  if (!K0 || !w || units <= 0 || s >= w.cap) return 0;
  const g = units / (K0 * Math.exp(0.035 * s)) * (s < w.hi ? 1 : 0.5) * (CRAFT_RANK_K[t - 1] || 1) * 100 * craftSpdMul(k, s);   // CRF-X10 24.11
  return Math.min(g, w.cap * 100 - v);
}
/** Шанс удачи крафта, 0…1. CRF-V3: от порога вещи 50% (+10%) до 99% через 25% навыка; Повар — по сортам, как раньше. */
export function craftOkChance(k: CraftKind, t: number, id?: string): number {
  const p = craftOkBase(k, t, id);   // CRF-LOW 21.11 (Дрон): «пока скилл не 5% — на 30% ниже, с 5% вернуть 60%»
  return p > 0 && craftSkV(k) < CRAFT_LOW_SK ? Math.max(0.05, p - CRAFT_LOW_CUT) : p;
}
export const CRAFT_LOW_SK = 500, CRAFT_LOW_CUT = 0.3;   // CRF-LOW: до 5% навыка шанс удачи −30 п.п. (60% → 30%)
export const CRAFT_FAIL_GAIN = 0.5;                      // CRF-LOW: неудача тоже качает навык, но в половине случаев
function craftOkBase(k: CraftKind, t: number, id?: string): number {
  if (v3(k, id)) {
    const s = craftSkV(k), lo = craftOpenAt(k, id!, t);
    return s < lo ? 0 : Math.min(0.99, 0.5 + 0.45 * Math.min(1, (s - lo) / 2500) + CRAFT_OK_BONUS);
  }
  const s = craftSt().sv[k], lo = craftTierMin(t), hi = CRAFT_TIER_CAP[t - 1]!;
  if (s < lo) return 0;
  if (s >= hi) return Math.min(0.99, 0.97 + CRAFT_OK_BONUS);
  return Math.min(0.99, 0.5 + 0.45 * (s - lo) / (hi - lo) + CRAFT_OK_BONUS);   // METAL4 18.11 (Дрон): «чем ниже скил, тем чаще не получается» — в начале окна 50% (+10% CRAFT-ANIM)
}
export const CRAFT_OK_BONUS = 0.1;   // CRAFT-ANIM 18.11 (Дрон): «шанс удачи повысить на 10%» — +10 п.п. ко всем рецептам, не выше 99%
/** Шанс ✨ эксклюзива, %. CRF-V3: до 25% навыка нет, на 25% — 1%, +0,12% за каждый 1% навыка, на 100% — 10%.
 *  Повар (METAL4): только на потолке сорта, 0,5% и +0,1% за 1% навыка сверх потолка. */
export function craftExChance(k: CraftKind, t: number, id?: string): number {
  if (CRAFT_K0[k] && (!id || v3(k, id))) { const s = craftSkV(k) / 100; return s < 25 ? 0 : 1 + 0.12 * (s - 25); }
  const s = craftSt().sv[k], hi = CRAFT_TIER_CAP[t - 1]!;
  return s < hi ? 0 : 0.5 + (s - hi) / 1000;
}
/** CRF-V3: сила эксклюзива на навыке s%: потолок 5 + 20 × (s − 25)/75, выпадает от потолка −5 (не ниже 5) до потолка; 25% — только на 100%. */
export const craftExRange = (s: number): [number, number] => { const cap = 5 + 20 * Math.max(0, Math.min(75, s - 25)) / 75; return [Math.max(5, Math.floor(cap - 5)), Math.floor(cap)]; };
/** CRF-V3: доля материала, что вернётся при переплавке/разборе: 20% на 0 навыка → 70% на 100%. */
export const craftScrapPct = (k: CraftKind): number => 0.2 + 0.5 * Math.min(10000, craftSkV(k)) / 10000;
/** Шанс, что удачный крафт сорта t поднимет навык, 0…1 (Повар): падает с ростом навыка и у потолка сорта; на потолке — 0. */
export function craftGainChance(k: CraftKind, t: number): number {
  const s = craftSt().sv[k], lo = craftTierMin(t), hi = CRAFT_TIER_CAP[t - 1]!;
  if (s >= hi || s < lo) return 0;
  return (0.55 - 0.4 * s / 10000) * (0.3 + 0.7 * (hi - s) / (hi - lo));
}
/** Ресурсы II…IV сорта, сделанные в мастерской (сталь, дуб, сыр…). */
export function craftResGet(id: string): number { return craftSt().rs[id] || 0; }
export function craftResGive(id: string, n: number): void { const s = craftSt(); s.rs[id] = (s.rs[id] || 0) + Math.max(0, Math.floor(Number(n)) || 0); craftSave(); }   // LTHP 18.11: кожа из Переработки шкур
/** RESLAW 20.11 (Дрон, закон ресурсов — res-law.ts): не хватает — не списывает НИЧЕГО и возвращает false (раньше молча списывало сколько есть). */
export function craftResTake(id: string, n: number): boolean { n = Math.floor(Number(n)); if (!(n >= 0)) return false; const s = craftSt(), h = s.rs[id] || 0; if (h < n) return false; if (!n) return true; s.rs[id] = h - n; if (!s.rs[id]) delete s.rs[id]; craftSave(); return true; }
/** LTHP-WH 23.11 (Дрон: «переработка кожи кладёт кожу в сумку, а не на склад»): те же ресурсы сорта на складе (wr, CRF-WH 19.11). Take строгий, как craftResTake. */
export function craftWhGet(id: string): number { return craftSt().wr?.[id] || 0; }
export function craftWhGive(id: string, n: number): void { const s = craftSt(), q = Math.max(0, Math.floor(Number(n)) || 0); if (!q) return; const wr = (s.wr ??= {}); wr[id] = (wr[id] || 0) + q; craftSave(); }
export function craftWhTake(id: string, n: number): boolean { n = Math.floor(Number(n)); if (!(n >= 0)) return false; const s = craftSt(), wr = (s.wr ??= {}), h = wr[id] || 0; if (h < n) return false; if (!n) return true; wr[id] = h - n; if (!wr[id]) delete wr[id]; craftSave(); return true; }
/** CRF-FX 20.11: итог последнего броска — для эффекта в мире (вещь в сумку, эксклюзив, поломка). */
let lastRoll: { ok: boolean; ex: number } = { ok: false, ex: 0 };
export const craftLastRoll = (): { ok: boolean; ex: number } => lastRoll;
/**
 * Крафт сорта t в мастерской k: бросок удачи, на удаче — прибавка навыка и шанс эксклюзива.
 * out — что получилось: вещь/блюдо (it, rid — рецепт) в сумку или ресурс (res) в запас; units — материала в вещи (CRF-V3).
 */
export function craftRoll(k: CraftKind, t: number, out: { it?: string; res?: string; rid?: string; mk?: string }, units = 0): { ok: boolean; it?: CraftInst; sv: number; gain: number } {
  const s = craftSt(), id = out.rid || out.it || '', nv = v3(k, id) && !out.res;
  const s0 = craftSkV(k) / 100, exP = out.res ? 0 : craftExChance(k, t, nv ? id : undefined);   // эксклюзив — по навыку ДО прибавки
  lastRoll = { ok: false, ex: 0 };
  const fail = Math.random() >= craftOkChance(k, t, nv ? id : undefined);
  if (fail && Math.random() >= CRAFT_FAIL_GAIN) return { ok: false, sv: craftSkV(k), gain: 0 };   // CRF-LOW: неудача качает навык не каждый раз
  let gain = 0;
  if (nv) gain = craftGainOf(k, id, t, units);
  else if (!CRAFT_K0[k]) {   // Повар — как раньше: не каждый крафт и не больше +0,1%
    const v = s.sv[k], hi = CRAFT_TIER_CAP[t - 1]!;
    if (Math.random() < craftGainChance(k, t)) {
      gain = Math.round(CRAFT_GAIN_MAX * (1 - 0.8 * v / 10000) * (0.5 + 0.5 * Math.random()));
      gain = Math.max(1, Math.min(Math.round(CRAFT_GAIN_MAX * craftSpdMul(k, v / 100)), hi - v, Math.round(gain * craftSpdMul(k, v / 100))));   // CRF-X10 24.11: и Повар ×10 до 30%
    }
  }
  let it: CraftInst | undefined;
  if (!fail && out.it) {
    let ex = 0;
    if (Math.random() * 100 < exP) { if (nv) { const [a, b] = craftExRange(s0); ex = a + Math.floor(Math.random() * (b - a + 1)); } else ex = 10 + Math.floor(Math.random() * 6); }
    it = { u: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), id: out.it, ex, ts: Date.now() };
    if (out.rid && out.rid !== out.it) it.r = out.rid;
    if (ex && out.mk) it.mk = out.mk.slice(0, 24);   // UO-SMITH 19.11: клеймо мастера; CRF-V3: ставится на каждый эксклюзив
    s.it.push(it);
  }
  if (!fail && out.res) s.rs[out.res] = (s.rs[out.res] || 0) + 1;
  const tot = Math.min(10000, s.sv[k] + (s.sf?.[k] || 0) + gain);
  s.sv[k] = Math.floor(tot);
  const fr = tot - s.sv[k];
  if (fr > 1e-9 && s.sv[k] < 10000) (s.sf ??= {})[k] = fr; else if (s.sf) delete s.sf[k];
  craftSave();
  if (fail) return { ok: false, sv: craftSkV(k), gain };
  lastRoll = { ok: true, ex: it?.ex || 0 };
  return { ok: true, it, sv: craftSkV(k), gain };
}
// CRF-V3 20.11 (Дрон): навыки ношения — «Ношение кожи» (l) и «Ношение тяжёлых доспехов» (h), 0…100%, в сотых %.
// SKXP-KILL 10.12 (Дрон: «прокачка от опыта за убийство, а не от того, что тебя бьют»): растут от убийства зверя лордом (killXp), 1 × редкость «удара» за зверя, если на нём 3+ вещи своего класса; было — от ударов монстра по лорду: 0,0054% × e^(−0,035 × навык%) за удар
// (≈ 25 тыс. ударов до 50% кожи, ≈ 38 тыс. до 60% тяжёлых: 3–4 и 5–6 недель при ~1000 ударов в сутки). Сохраняется не чаще раза в 5 с.
export const CRAFT_WEAR_NAME: Record<'l' | 'h', string> = { l: 'Ношение кожи', h: 'Ношение тяжёлых доспехов' };
export const craftWearSk = (c: 'l' | 'h'): number => craftSt().ww?.[c] || 0;
let wwT: ReturnType<typeof setTimeout> | null = null;
export function craftWearHit(c: 'l' | 'h', n = 1): void {   // SKXP-KILL 10.12 (Дрон): n — сколько прежних «ударов» засчитать за одно убийство
  const s = craftSt(), w = (s.ww ??= { l: 0, h: 0 });
  let v = w[c] || 0;
  if (v >= 10000) return;
  for (let i = 0; i < Math.min(30, Math.max(1, Math.floor(n))) && v < 10000; i++) v = Math.min(10000, v + 0.54 * Math.exp(-0.035 * v / 100));
  w[c] = v;
  if (!wwT) wwT = setTimeout(() => { wwT = null; craftSave(); }, 5000);
}
// WPN-PCT 18.11 (Дрон: «сейчас у всех оружие из железа и досок, носить может любой; новое оружие — с 25%, 50%, 75% прокачки»):
// порог ношения только у оружия, которое игрок впервые получил крафтом; то, что уже было (стартовое, паки, реликты), носится как раньше.
export function craftGateAdd(id: string): void { const s = craftSt(); if (!(s.g ??= []).includes(id)) { s.g.push(id); craftSave(); } }
export const craftGated = (id: string): boolean => !!craftSt().g?.includes(id);
/** UO-SMITH 19.11: последняя выкованная такая вещь переплавлена — порог ношения снят вместе с владением. */
export function craftGateDel(id: string): void { const s = craftSt(); if (s.g?.includes(id)) { s.g = s.g.filter((x) => x !== id); craftSave(); } }
// UO-SMITH 19.11 (Дрон, из UO «Mark item»): галочка «ставить клеймо» в окне мастерской, по умолчанию включена.
// CRF-V3 20.11 (Дрон): клеймо ставится на КАЖДЫЙ эксклюзив, галочки больше нет (прежний выбор в surv:craft-mk не читается).
export const craftMarkOn = (): boolean => true;
/** Убрать вещь из сумки (съедено блюдо). */
/** MINE-RET3 28.11 (закон сохранения, п. 3: убыль — только с записью): журнал убываний вещей, последние 40 строк в surv:kw-craft-journal. why: death | sell | toss | scrap | brkscrap | eat | mkt (IMK 30.11) */
const CJ_LS = 'surv:kw-craft-journal';
export function craftDrop(u: string, why = '?'): void {
  const s = craftSt(), x = s.it.find((q) => q.u === u);
  s.it = s.it.filter((q) => q.u !== u); craftSave();
  if (!x) return;
  try { const a = JSON.parse(localStorage.getItem(CJ_LS) || '[]'); a.push({ t: Date.now(), u, id: x.id, r: x.r || '', w: x.w ? 1 : 0, d: x.d ?? 100, why }); localStorage.setItem(CJ_LS, JSON.stringify(a.slice(-40))); } catch { /* */ }
}
/** ITEM-DUR 20.11 (Дрон: «у каждого предмета своя прочность»): записать прочность штуки u (null или 100 — целая). */
export function craftDurSet(u: string, d: number | null | undefined): void { const x = craftSt().it.find((q) => q.u === u); if (!x) return; if (d == null || d >= 100) delete x.d; else x.d = Math.max(0, d); craftSave(); }
/** ITEMS-2011 (Дрон 20.11): выкованная вещь с земли (выпала у другого лорда / выброшена) — в сумку новой штукой. Новый u. */
export function craftPut(x: { id: string; r?: string; ex?: number; mk?: string; ts?: number; d?: number }): string {   // ITEM-DUR 20.11: d — прочность едет с вещью
  const s = craftSt(), u = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  s.it.push({ u, id: String(x.id), ex: Math.max(0, Number(x.ex) || 0), ts: Number(x.ts) || Date.now(), ...(x.r ? { r: String(x.r) } : {}), ...(x.mk ? { mk: String(x.mk).slice(0, 40) } : {}), ...(typeof x.d === 'number' && x.d >= 0 && x.d < 100 ? { d: x.d } : {}) });
  craftSave();
  return u;
}
/** Лучший эксклюзив, % среди выкованных вещей, подходящих под pick (0 — нет). */
export function craftBestEx(pick: (id: string) => boolean): number {
  let b = 0; for (const x of craftSt().it) if (!x.w && x.ex > b && pick(x.id)) b = x.ex;   // CRF-WH: со склада бонус не даёт
  return b;
}

// CRF-UI 20.11 (Дрон: «окна крафта вообще не нравятся — интуитивно понятно, сеты по вкладкам, чтобы не листать час; красивее и интереснее»):
// сверху навык с полосой и метками материалов 25/50/75%, ниже вкладки наборов (Кольчуга, Латы… и Переплавка), в наборе — выбор материала
// и плитки вещей (окно прокачки, сколько качает); нажал плитку — внизу карточка: удача, прибавка, эксклюзив, ресурсы, количество, «Ковать».
let box: HTMLDivElement | null = null, ask = '', qty = 1;   // ask — выбранная вещь (id) или 's:<u>' — вещь на переплавку
const uiTab: Partial<Record<CraftKind, string>> = {}, uiTier: Record<string, number> = {};
let uiHelp = false;
const TABS: Record<CraftKind, [string, string, string][]> = {   // [набор, значок, название]
  forge: [['chn', '⛓️', 'Кольчуга · средняя'], ['stl', '🛡️', 'Латы · тяжёлые'], ['wpn', '⚔️', 'Мечи'], ['shd', '🛡️', 'Щиты'], ['tool', '⛏️', 'Инструменты'], ['misc', '🪄', 'Особое'], ['scrap', '🔥', 'Переплавка']],   // FORGE-SW 20.11: + мечи, щиты
  tan: [['lth', '🧥', 'Кожа · лёгкая'], ['rlt', '🛡️', 'Крепленая · прочнее'], ['sling', '🪢', 'Праща'], ['cuff', '🔩', 'Манжеты'], ['scrap', '✂️', 'Распороть']],   // CUFF-TAN 10.12
  wshop: [['club', '🏏', 'Дубинки'], ['bow', '🏹', 'Луки'], ['staff', '🌿', 'Посохи'], ['crossbow', '🎯', 'Арбалеты'], ['scrap', '🪓', 'Разбор']],
  cook: [['dish', '🍽', 'Блюда']],
  jewel: [['jwl', '💍', 'Странник']],   // JEWEL 26.11
};
const MATS: Partial<Record<CraftKind, [string, string][]>> = {
  forge: [['iron', 'Железо'], ['steel', 'Сталь'], ['bulat', 'Серебро'], ['mithril', 'Золото']],
  tan: [['sheep', 'Кожа'], ['goat', 'Дублёная кожа'], ['cow', 'Прессованная'], ['deer', 'Закалённая']],
  wshop: [['alder', 'Ольха'], ['oak', 'Дуб'], ['yew', 'Тис'], ['ebony', 'Бакаут']],
};
const matImg = (id: string, px: number): string => `<img src="assets/icons/empire/mat-${id}.webp?v=c20261118b" alt="" draggable="false" style="width:${px}px;height:${px}px;border-radius:4px;object-fit:cover;vertical-align:middle">`;
const SLOT_NM: Record<string, string> = { cuff: 'Манжета вышки', jwl: 'Украшение', glv: 'Перчатки', boot: 'Сапоги', shl: 'Наплечники', cap: 'Шлем', coat: 'Тело', sling: 'Праща', club: 'Дубинка', bow: 'Лук', staff: 'Посох', crossbow: 'Арбалет', scepter: 'Скипетр', sw1: 'Одноручный меч', sw2: 'Двуручный меч', shr: 'Круглый щит', shc: 'Державный щит' };
const COAT_NM: Record<string, string> = { chn: 'Кольчуга', stl: 'Кираса', lth: 'Доспех', rlt: 'Доспех' };
// FORGE-TABS 12.12 (Дрон ← AnykeyAM: «что такое кольчуга, латы — одно и то же»): в названии вкладки класс брони, над вещами строка, чем наборы отличаются (числа — ARM_DEF/ARM_HP/ARM_SLOW/ARM_NEED в kingdom-world.ts, полный набор, сорт I…IV)
const SET_INFO: Record<string, string> = {
  chn: '⛓️ <b>Кольчуга — средняя броня.</b> Полный набор: защита 12–36%, жизни +25–75% (выше сорт — больше), шаг и удар медленнее на 12%. Надеть может любой. Навык «Кузнец» на кольчуге растёт до 70%.',
  stl: '🛡️ <b>Латы — тяжёлая броня.</b> Полный набор: защита 16–48%, жизни +35–105%, но шаг и удар медленнее на 20%. Надеть — с 60% навыка «Ношение тяжёлых доспехов». Качают «Кузнеца» до 100%.',
  lth: '🧥 <b>Кожа — лёгкая броня.</b> Полный набор: защита 6–18%, жизни +10–30%, медленнее всего на 3%. Надеть может любой. Навык «Кожевник» на коже растёт до 70%.',
  rlt: '🛡️ <b>Крепленая кожа — прочнее.</b> Полный набор: защита 9–27%, жизни +15–45%, медленнее на 5%. Надеть — с 50% навыка «Ношение кожи». Качает до 100%.',
};
const pct = (v: number): string => `${Math.round(v * 10) / 10}`.replace('.', ',') + '%';
// FORGE-FIT 24.11 (Дрон): на низком экране кнопка «Сделать» уезжала за окно — окно не выше экрана и прокручивается целиком
const CSS = `
#kg-craft .kc{pointer-events:auto;display:flex;flex-direction:column;max-height:min(86vh,calc(100% - 16px));border-radius:18px;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;color:#f3ead2;font:13px system-ui,sans-serif;
  background:linear-gradient(180deg,#2a2218 0%,#1a1611 40%,#15120e 100%);border:1px solid #c9a24a;box-shadow:0 10px 40px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,230,160,.25)}
#kg-craft .kc-hd,#kg-craft .kc-tabs,#kg-craft .kc-dt{flex-shrink:0}
#kg-craft .kc-hd{padding:10px 12px 8px;background:linear-gradient(180deg,rgba(255,209,102,.16),rgba(255,209,102,0));border-bottom:1px solid rgba(201,162,74,.35)}
#kg-craft .kc-tt{display:flex;align-items:center;gap:8px}
#kg-craft .kc-tt b{flex:1;font-size:17px;color:#ffe08a;letter-spacing:.3px;text-shadow:0 1px 0 #000}
#kg-craft .kc-b{padding:6px 10px;border-radius:10px;border:1px solid rgba(255,224,138,.55);background:rgba(255,209,102,.13);color:#ffe08a;font-size:12px;font-weight:800;cursor:pointer;-webkit-tap-highlight-color:transparent}
#kg-craft .kc-b:active{transform:scale(.96)}
#kg-craft .kc-sk{display:flex;justify-content:space-between;align-items:baseline;margin-top:6px;font-size:12px;color:#ffe9b0}
#kg-craft .kc-sk b{font-size:15px;color:#ffd166}
#kg-craft .kc-bar{position:relative;height:10px;border-radius:6px;background:rgba(255,255,255,.08);margin:6px 0 16px;box-shadow:inset 0 1px 2px rgba(0,0,0,.6)}
#kg-craft .kc-bar>i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:linear-gradient(90deg,#8a6a2a,#ffd166);box-shadow:0 0 8px rgba(255,209,102,.6)}
#kg-craft .kc-mk{position:absolute;top:-3px;width:2px;height:16px;background:rgba(255,255,255,.35)}
#kg-craft .kc-mk span{position:absolute;top:15px;left:50%;transform:translateX(-50%);font-size:9px;opacity:.85;white-space:nowrap}
#kg-craft .kc-mk.lk span{opacity:.45;filter:grayscale(1)}
#kg-craft .kc-hint{font-size:11px;line-height:1.4;color:#d9cfb5}
#kg-craft .kc-hint b{color:#9fe08a}
#kg-craft .kc-tabs{display:flex;flex-wrap:wrap;gap:5px;padding:8px 10px 0;overflow:visible}   /* FORGE-W 30.11: вкладки переносятся на второй ряд, а не прячутся за краем */
#kg-craft .kc-tab{flex:1 0 auto;padding:7px 9px 8px;border-radius:12px 12px 0 0;border:1px solid rgba(201,162,74,.35);border-bottom:none;background:rgba(255,255,255,.04);color:#cdbf9c;font-weight:800;font-size:12px;cursor:pointer;white-space:nowrap;position:relative}
#kg-craft .kc-tab.on{background:linear-gradient(180deg,rgba(255,209,102,.28),rgba(255,209,102,.08));color:#ffe08a;border-color:#c9a24a}
#kg-craft .kc-tab .dot{position:absolute;top:3px;right:4px;width:7px;height:7px;border-radius:50%;background:#7ddc5a;box-shadow:0 0 6px #7ddc5a}
#kg-craft .kc-body{flex:1 1 auto;min-height:min(110px,22vh);overflow:auto;padding:10px;border-top:1px solid #c9a24a;background:rgba(0,0,0,.18)}
#kg-craft .kc-mats{display:flex;gap:5px;margin-bottom:8px}
#kg-craft .kc-mat{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;padding:5px 2px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);font-size:10.5px;font-weight:700;color:#d9cfb5;cursor:pointer}
#kg-craft .kc-mat.on{border-color:#ffd166;background:rgba(255,209,102,.16);color:#ffe08a;box-shadow:0 0 8px rgba(255,209,102,.3)}
#kg-craft .kc-mat.lk{opacity:.45}
#kg-craft .kc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:6px}
#kg-craft .kc-it{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 4px 6px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:radial-gradient(circle at 50% 30%,rgba(255,255,255,.08),rgba(255,255,255,.02));cursor:pointer;text-align:center}
#kg-craft .kc-it .im{width:46px;height:46px;display:flex;align-items:center;justify-content:center;font-size:32px}
#kg-craft .kc-it .im,#kg-craft .kc-dt .big{background:radial-gradient(circle at 50% 50%,rgba(255,214,130,.3) 0%,rgba(255,214,130,.08) 45%,rgba(255,214,130,0) 70%)}
#kg-craft .kc-dt .big{background-color:rgba(0,0,0,.3)}
#kg-craft .kc-it .im img,#kg-craft .kc-dt .big img{width:44px!important;height:44px!important;filter:drop-shadow(0 0 3px rgba(255,224,150,.55)) drop-shadow(0 2px 2px rgba(0,0,0,.6))}
#kg-craft .kc-dt .big img{width:52px!important;height:52px!important}
#kg-craft .kc-it .nm{font-size:11px;font-weight:800;color:#f3ead2;line-height:1.15}
#kg-craft .kc-it .w{font-size:9.5px;opacity:.75}
#kg-craft .kc-it .g{font-size:9.5px;font-weight:800;padding:1px 6px;border-radius:8px}
#kg-craft .kc-it.full{border-color:rgba(125,220,90,.7);box-shadow:inset 0 0 12px rgba(125,220,90,.15)}
#kg-craft .kc-it.full .g{background:rgba(125,220,90,.2);color:#a8f08a}
#kg-craft .kc-it.half .g{background:rgba(255,209,102,.15);color:#ffd166}
#kg-craft .kc-it.none .g{background:rgba(255,255,255,.08);color:#aaa}
#kg-craft .kc-it.lock{opacity:.5;filter:grayscale(.7)}
#kg-craft .kc-it.lock .g{background:rgba(0,0,0,.3);color:#ccc}
#kg-craft .kc-it.sel{border-color:#ffd166;background:radial-gradient(circle at 50% 30%,rgba(255,209,102,.3),rgba(255,209,102,.06));box-shadow:0 0 12px rgba(255,209,102,.45)}
#kg-craft .kc-it .n{position:absolute;top:3px;right:5px;font-size:9.5px;font-weight:800;color:#9fe08a}
#kg-craft .kc-it .n.no{color:#ff8a7a}
#kg-craft .kc-dt{border-top:1px solid #c9a24a;padding:10px 12px;background:linear-gradient(180deg,rgba(255,209,102,.12),rgba(0,0,0,.25))}
#kg-craft .kc-dt .row{display:flex;align-items:center;gap:10px}
#kg-craft .kc-dt .big{width:56px;height:56px;flex:0 0 56px;display:flex;align-items:center;justify-content:center;font-size:40px;border-radius:12px;background:rgba(0,0,0,.3);border:1px solid rgba(255,224,138,.35)}
#kg-craft .kc-dt .ttl{font-weight:900;color:#ffe08a;font-size:14px;line-height:1.2}
#kg-craft .kc-chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
#kg-craft .kc-chip{font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:9px;background:rgba(255,255,255,.08)}
#kg-craft .kc-chip.ok{background:rgba(125,220,90,.18);color:#b8f5a0}
#kg-craft .kc-chip.ex{background:rgba(255,179,71,.18);color:#ffc870}
#kg-craft .kc-chip.bad{background:rgba(255,120,100,.18);color:#ffa898}
#kg-craft .kc-req{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11.5px;margin:8px 0 6px}
#kg-craft .kc-q{display:flex;align-items:center;gap:5px}
#kg-craft .kc-q b{min-width:30px;text-align:center;font-size:17px;color:#fff}
#kg-craft .kc-go{width:100%;margin-top:8px;padding:11px;border-radius:12px;border:1px solid #9fe08a;background:linear-gradient(180deg,#4fa04a,#2f6e2c);color:#fff;font-size:15px;font-weight:900;letter-spacing:.3px;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.3)}
#kg-craft .kc-go.red{border-color:#ff9a7a;background:linear-gradient(180deg,#a8462e,#6e2a1a)}
#kg-craft .kc-go:active{transform:scale(.98)}
#kg-craft .kc-empty{font-size:12px;opacity:.7;text-align:center;padding:16px 6px}
#kg-craft .kc-help{font-size:11px;line-height:1.5;color:#d9cfb5;margin-top:6px;padding:8px 10px;border-radius:10px;background:rgba(0,0,0,.25)}
#kg-craft .kc-help b{color:#ffe08a}
@media (max-height:500px){#kg-craft .kc-tip{display:none}}   /* FORGE-W 30.11: на низком экране подсказка «Нажми на вещь…» уступает место плиткам */
`;

export function craftOpen(world: CraftWorld, k: CraftKind, toast: (m: string, ok?: boolean) => void): void {
  if (!box) {
    if (!document.getElementById('kc-css')) { const st = document.createElement('style'); st.id = 'kc-css'; st.textContent = CSS; document.head.appendChild(st); }
    box = document.createElement('div');
    box.id = 'kg-craft';
    // CRAFT-ANIM 18.11 (Дрон): рядом открыта сумка игрока (слева) — фон без затемнения и пропускает нажатия к сумке, окно справа от неё
    box.style.cssText = `position:fixed;inset:0;z-index:10055;display:flex;align-items:center;justify-content:flex-end;padding-right:${CRAFT_SIDE_R};background:none;pointer-events:none`;
    box.addEventListener('pointerdown', (e) => { if (e.target !== box) e.stopPropagation(); });
    document.body.appendChild(box);
  }
  box.style.display = 'flex';
  ask = ''; qty = 1;
  const forge = k === 'forge', tan = k === 'tan', cook = k === 'cook';
  const verb = forge ? 'Ковать' : tan ? 'Шить' : cook ? 'Готовить' : 'Делать';
  const scrVerb = forge ? '🔥 Переплавить' : tan ? '✂️ Распороть' : '🪓 Разобрать';
  let scrollTop = 0;
  const draw = (): void => {
    if (!box || box.style.display === 'none') return;
    const old = box.querySelector('.kc-body'); if (old) scrollTop = old.scrollTop;
    const [skn, ski, bld] = CRAFT_SK_NAME[k], sv = craftSkV(k), s = sv / 100;
    const items = world.craftInfo(k).filter((x) => !x.res || CRAFT_SHOW_RES);
    const setOf = (x: CraftItem): string => (cook ? 'dish' : craftWin(k, x.id)?.set || 'misc');
    const gainOf = (x: CraftItem): number => (cook ? 0 : craftGainOf(k, x.id, x.t, x.u));
    const st = (x: CraftItem): 'lock' | 'full' | 'half' | 'none' => {
      if (x.why.startsWith('🔒')) return 'lock';
      const w = craftWin(k, x.id); if (!w || cook) return 'none';
      return s >= w.cap ? 'none' : s < w.hi ? 'full' : 'half';
    };
    const tabs = TABS[k].filter(([id]) => id === 'scrap' || items.some((x) => setOf(x) === id));
    // вкладка по умолчанию — где вещи качают навык полностью
    if (!uiTab[k] || !tabs.some(([id]) => id === uiTab[k])) uiTab[k] = (tabs.find(([id]) => items.some((x) => setOf(x) === id && st(x) === 'full')) || tabs[0])![0];
    const tab = uiTab[k]!;
    const best = items.filter((x) => st(x) === 'full');
    // ── шапка: навык, полоса с метками материалов, подсказка «что сейчас качать»
    const mats = MATS[k];
    const marks = mats ? [25, 50, 75].map((p, i) => `<div class="kc-mk${s < p ? ' lk' : ''}" style="left:${p}%"><span>${matImg(mats[i + 1]![0], 13)} ${p}%</span></div>`).join('') : '';
    const exP = cook ? 0 : craftExChance(k, 1), [ea, eb] = craftExRange(s);
    const wearC = forge ? 'h' : tan ? 'l' : '';
    const hint = cook ? 'Блюдо ложится в сумку, нажми на него — съешь и вылечишься.'
      : best.length ? `Сейчас быстрее всего качают: <b>${[...new Set(best.map(setOf))].slice(0, 3).map((set) => { const sl = [...new Set(best.filter((x) => setOf(x) === set).map((x) => (SLOT_NM[craftWin(k, x.id)?.slot || ''] || x.name).toLowerCase()))]; const tn = (TABS[k].find(([id]) => id === set)?.[2] || '').split(' · ')[0]!; return ['chn', 'stl', 'lth', 'rlt'].includes(set) ? `${tn}: ${sl.join(', ')}` : tn; }).join('; ')}</b>`
        : 'Навык растёт на любой открытой вещи, вне окна — вдвое медленнее.';
    const help = cook ? '' : `<div class="kc-help">
      <b>Как растёт навык.</b> Каждая удачная вещь даёт прибавку: чем больше материала в вещи и чем выше его сорт (×1 / ×1,5 / ×2 / ×3), тем больше. У каждой вещи своё окно: внутри окна прибавка полная, выше — половина${forge || tan ? ', а выше потолка набора (кольчуга и кожа — 70%) навык не растёт' : ''}.<br>
      <b>Материалы.</b> ${mats ? mats.map(([id, n], i) => `${matImg(id, 13)} ${n} с ${i * 25}%`).join(', ') : ''}.${k === 'wshop' ? ' Любое оружие можно делать с 0 навыка, навык открывает только сорт дерева.' : ''}<br>
      <b>Неудача.</b> Чем ближе навык к порогу вещи, тем чаще срывается — материал пропадает весь.<br>
      <b>✨ Эксклюзив</b> с 25% навыка: шанс от 1% до 10% на 100%, сила от +5% до +25%. На каждом эксклюзиве твоё 🔏 клеймо мастера.<br>
      <b>${scrVerb.slice(3)}.</b> Возвращает от 20% материала (навык 0) до 70% (навык 100%). Сейчас — ${Math.round(craftScrapPct(k) * 100)}%.</div>`;
    const head = `<div class="kc-hd">
      <div class="kc-tt"><span style="font-size:22px">${forge ? '⚒️' : tan ? '🧵' : cook ? '🍲' : k === 'jewel' ? '💍' : '🪚'}</span><b>${bld}</b><button type="button" data-help="1" class="kc-b">${uiHelp ? '▲' : '❔'}</button><button type="button" data-x="1" class="kc-b">✕</button></div>
      <div class="kc-sk"><span>${ski} Навык «${skn}»</span><b>${craftSkTxt(sv)}</b></div>
      <div class="kc-bar"><i style="width:${Math.min(100, s)}%"></i>${marks}</div>
      <div class="kc-hint">${hint}${cook ? '' : ` · ✨ ${exP ? `${pct(exP)}, +${ea}…${eb}%` : 'с 25%'}`}${wearC ? ` · 🛡 ${CRAFT_WEAR_NAME[wearC]}: ${craftSkTxt(craftWearSk(wearC))}` : ''}</div>
      ${uiHelp ? help : ''}</div>`;
    const tabsHtml = tabs.length > 1 ? `<div class="kc-tabs">${tabs.map(([id, ic, nm]) => `<div class="kc-tab${id === tab ? ' on' : ''}" data-tab="${id}">${ic} ${nm}${id !== 'scrap' && items.some((x) => setOf(x) === id && st(x) === 'full') ? '<i class="dot"></i>' : ''}</div>`).join('')}</div>` : '';
    // ── тело вкладки
    let body = '', dt = '';
    if (tab === 'scrap') {
      const scr = world.craftScrapList(k);
      body = `<div class="kc-hint" style="margin-bottom:8px">${forge ? 'Вещь плавится обратно в слитки' : tan ? 'Вещь распарывается обратно на кожу' : 'Вещь разбирается обратно на доски'}. Вернётся <b>${Math.round(craftScrapPct(k) * 100)}%</b> материала: чем выше навык, тем больше (до 70% на 100%). Что не делится нацело — сортом ниже.</div>`
        + (scr.length ? `<div class="kc-grid">${scr.map((x) => `<div class="kc-it${ask === 's:' + x.u ? ' sel' : ''}" data-scr="${x.u}"><div class="im">${x.ic}</div><div class="nm">${x.name}</div>${scrDur(x.d)}${x.ex ? `<div class="g" style="background:rgba(255,179,71,.2);color:#ffc870">✨ +${x.ex}%${x.mk ? ' 🔏' : ''}</div>` : ''}</div>`).join('')}</div>`
          : '<div class="kc-empty">В сумке нет вещей этой мастерской.</div>');
      const x = scr.find((q) => 's:' + q.u === ask);
      const nAll = scr.length, nSk = scr.filter((q) => q.ex || q.mk).length;   // SCRAPALL 20.11 (Дрон): всё сразу; SCRAP-EX 15.12 (Дрон ← Дмитрий): ✨ и 🔏 тоже вместе со всеми
      if (ask === 's:*' && nAll) dt = `<div class="kc-dt"><div class="row"><div style="flex:1;min-width:0"><div class="ttl">${scrVerb} всё</div>
          <div class="kc-hint">Пропадут <b>${nAll}</b> шт.${nSk ? ` Из них эксклюзив ✨ / клеймо 🔏: <b>${nSk}</b> шт. — они тоже переплавятся.` : ''}</div></div><button type="button" data-no="1" class="kc-b">✕</button></div>
          <button type="button" data-sall="1" class="kc-go red">${scrVerb} всё ×${nAll}</button></div>`;
      else if (!x && nAll > 1) dt = `<div class="kc-dt"><button type="button" data-sask="1" class="kc-go red">${scrVerb} всё ×${nAll}</button></div>`;
      if (x) dt = `<div class="kc-dt"><div class="row"><div class="big">${x.ic}</div><div style="flex:1;min-width:0"><div class="ttl">${x.name}${x.ex ? ` ✨+${x.ex}%` : ''}${x.mk ? ' 🔏' : ''}</div>${x.d >= 0 ? `<div class="kc-hint">${x.d <= 0 ? '💔 Сломана' : `Прочность <b>${x.d}%</b>`}</div>` : ''}
          <div class="kc-hint">Вещь пропадёт${x.ex || x.mk ? ' вместе с эксклюзивом и клеймом' : ''}. Вернётся в сумку: <b>${x.back}</b></div></div><button type="button" data-no="1" class="kc-b">✕</button></div>
          <button type="button" data-sok="${x.u}" class="kc-go red">${scrVerb}</button></div>`;
    } else {
      let list = items.filter((x) => setOf(x) === tab);
      if (SET_INFO[tab]) body += `<div class="kc-hint" style="margin-bottom:8px">${SET_INFO[tab]}</div>`;   // FORGE-TABS 12.12
      const tiers = [...new Set(list.map((x) => x.t))].sort();
      if (mats && list.length > 5 && tiers.length > 1) {   // набор в 4 материалах — выбор материала, 5 плиток вместо 20
        const tk = k + ':' + tab, open = tiers.filter((t) => sv >= craftTierMin(t));
        if (!uiTier[tk] || !tiers.includes(uiTier[tk]!)) uiTier[tk] = open.length ? open[open.length - 1]! : tiers[0]!;
        const tSel = uiTier[tk]!;
        body += `<div class="kc-mats">${tiers.map((t) => `<div class="kc-mat${t === tSel ? ' on' : ''}${sv < craftTierMin(t) ? ' lk' : ''}" data-tier="${t}">${matImg(mats[t - 1]![0], 22)}<span>${mats[t - 1]![1]}</span>${sv < craftTierMin(t) ? `<span style="font-size:9.5px">🔒 ${craftTierMin(t) / 100}%</span>` : ''}</div>`).join('')}</div>`;
        list = list.filter((x) => x.t === tSel);
      }
      list.sort((a, b) => (craftWin(k, a.id)?.lo ?? 0) - (craftWin(k, b.id)?.lo ?? 0) || a.t - b.t);
      if (!list.some((x) => x.id === ask)) ask = '';
      body += `<div class="kc-grid">${list.map((x) => {
        const w = craftWin(k, x.id), c = st(x), g = gainOf(x), slot = w ? (w.slot === 'coat' ? COAT_NM[w.set] || SLOT_NM.coat : SLOT_NM[w.slot]) : '';
        const nm = slot && ['chn', 'stl', 'lth', 'rlt'].includes(w!.set) ? slot : x.name;   // в наборе материал выбран сверху — на плитке только вещь
        const tag = c === 'lock' ? x.why : c === 'full' ? `+${craftSkTxt(g)}` : c === 'half' ? `½ +${craftSkTxt(g)}` : cook ? `лечит` : 'не качает';
        return `<div class="kc-it ${c}${ask === x.id ? ' sel' : ''}" data-go="${x.id}"><i class="n${x.max ? '' : ' no'}">${x.max ? '×' + x.max : ''}</i><div class="im">${x.ic}</div><div class="nm">${nm}</div>${w ? `<div class="w">окно ${w.lo}–${w.hi}%</div>` : ''}<div class="g">${tag}</div></div>`;
      }).join('')}</div>`;
      const it = list.find((x) => x.id === ask);
      if (it) {
        const lock = it.why.startsWith('🔒'), w = craftWin(k, it.id), g = gainOf(it), okP = Math.round(craftOkChance(k, it.t, cook ? undefined : it.id) * 100), eP = cook ? craftExChance(k, it.t) : craftExChance(k, it.t, it.id);
        const fit = qty <= it.max;
        const req = it.req.map((r) => { const n = r.n * qty, ok = r.have >= n; return `<span style="color:${ok ? '#cfe8b0' : '#ff8a7a'}">${r.ic} ${r.nm} ${n.toLocaleString('ru-RU')} <small style="opacity:.7">из ${r.have.toLocaleString('ru-RU')}</small></span>`; }).join('');
        const chips = lock ? `<span class="kc-chip bad">${it.why}</span>` : [
          `<span class="kc-chip ok">🎯 удача ${okP}%</span>`,
          w ? `<span class="kc-chip${g ? ' ok' : ''}">📈 ${g ? `+${craftSkTxt(g)}${s >= w.hi ? ' (½, выше окна)' : ''}` : 'навык не растёт'}</span>` : '',
          eP ? `<span class="kc-chip ex">✨ ${pct(eP)}${cook ? '' : ` · +${ea}…${eb}%`}</span>` : '',
          it.note.includes('лечит') ? `<span class="kc-chip">${it.note.split(' · ').find((q) => q.includes('лечит'))}</span>` : '',
        ].join('');
        const sts = world.craftStats?.(it.id) || [];   // CRF-DESC 25.11 (Дрон): что даёт и куда — и у закрытой вещи
        const stHtml = sts.length ? `<div class="kc-chips" style="margin-top:6px">${sts.map((q) => `<span class="kc-chip"${q.startsWith('👉') ? ' style="background:rgba(120,170,255,.18);color:#bcd4ff"' : q.startsWith('🔒') ? ' style="background:rgba(255,120,100,.18);color:#ffa898"' : ''}>${q}</span>`).join('')}</div>` : '';
        dt = `<div class="kc-dt"><div class="row"><div class="big">${it.ic}</div><div style="flex:1;min-width:0"><div class="ttl">${it.name}</div><div class="kc-chips">${chips}</div></div><button type="button" data-no="1" class="kc-b">✕</button></div>
          ${stHtml}${lock ? '' : `<div class="kc-req">${req}</div>
          <div class="kc-q"><span style="font-size:12px;opacity:.85">Сколько:</span><button type="button" data-q="-1" class="kc-b" style="min-width:34px">−</button><b>${qty}</b><button type="button" data-q="1" class="kc-b" style="min-width:34px">+</button><button type="button" data-q="5" class="kc-b">+5</button><button type="button" data-qm="1" class="kc-b">Макс ${it.max}</button></div>
          ${fit ? `<button type="button" data-ok="${it.id}" class="kc-go">${forge ? '⚒️' : tan ? '🧵' : cook ? '🍲' : '🔨'} ${verb} ×${qty}</button>` : `<div class="kc-hint" style="color:#ff8a7a;text-align:center;margin-top:8px">В сумке не хватает: ${it.req.filter((x) => x.have < x.n * qty).map((x) => `${x.nm} ${(x.n * qty - x.have).toLocaleString('ru-RU')}`).join(', ') || 'ресурсов'}${it.max > 0 ? ` — хватит на ${it.max} шт.` : ''}${it.req.some((x) => x.have < x.n * qty && /^(Дуб|Тис|Бакаут)$/.test(x.nm)) ? '<br><small style="opacity:.85">Дуб, тис и бакаут делаются в Мастерской: 10 ольхи → 1 дуб → 10 дуба → 1 тис</small>' : ''}</div>`}`}</div>`;
      } else if (list.length) dt = `<div class="kc-dt kc-hint kc-tip" style="text-align:center">Нажми на вещь, чтобы увидеть ресурсы и начать. <b>Зелёные</b> качают навык полностью.</div>`;
    }
    box.innerHTML = `<div class="kc" style="width:${CRAFT_PW}">${head}${tabsHtml}<div class="kc-body">${body}</div>${dt}</div>`;
    const nb = box.querySelector('.kc-body'); if (nb) nb.scrollTop = scrollTop;
    const on = (sel: string, f: (e: HTMLElement) => void): void => box!.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('pointerup', () => f(b)));
    on('[data-x]', () => craftClose());
    on('[data-help]', () => { uiHelp = !uiHelp; draw(); });
    on('[data-tab]', (b) => { uiTab[k] = b.dataset.tab || ''; ask = ''; qty = 1; scrollTop = 0; draw(); });
    on('[data-tier]', (b) => { uiTier[k + ':' + tab] = Number(b.dataset.tier) || 1; ask = ''; qty = 1; draw(); });
    on('[data-go]', (b) => { const id = b.dataset.go || ''; ask = ask === id ? '' : id; qty = 1; draw(); });
    const cur = (): CraftItem | undefined => items.find((x) => x.id === ask);
    on('[data-q]', (b) => { qty = Math.max(1, Math.min(99, qty + Number(b.dataset.q || 0))); draw(); });
    on('[data-qm]', () => { qty = Math.max(1, Math.min(99, cur()?.max || 1)); draw(); });
    on('[data-no]', () => { ask = ''; draw(); });
    on('[data-scr]', (b) => { const u = 's:' + (b.dataset.scr || ''); ask = ask === u ? '' : u; draw(); });
    on('[data-sask]', () => { ask = 's:*'; draw(); });   // SCRAPALL 20.11
    on('[data-sall]', () => { const m = world.craftScrapAll(k); ask = ''; if (m) toast(m, m.startsWith('✅')); draw(); });
    on('[data-sok]', (b) => { const m = world.craftScrap(k, b.dataset.sok || ''); ask = ''; if (m) toast(m, m.startsWith('✅')); draw(); });
    on('[data-ok]', (b) => {
      const id = b.dataset.ok || '', q = qty; ask = ''; qty = 1;
      // CRAFT-ANIM 18.11 (Дрон): «Сделать» — окно закрывается, герой работает 2 с на каждую вещь (анимация по мастерской), итог — тостом
      const m = id ? world.craftStart(k, id, q, (r) => toast(r, r.startsWith('✅'))) : '';
      if (m) { toast(m, false); draw(); return; }
      craftClose();
    });
  };
  draw();
}
export function craftClose(): void { ask = ''; qty = 1; if (box) box.style.display = 'none'; }
// CRAFT-ANIM 18.11 (Дрон, обвёл на снимке): блок «Ресурсы сортов» (дуб из ольхи, сталь из железа…) в окне не показываем. Вернуть: true.
const CRAFT_SHOW_RES = false;
// CRAFT-ANIM: сумка (#kg-inv, ширина min(214px,32vw)) и окно крафта стоят рядом по центру экрана
export const CRAFT_BAG_W = 'min(304px,40vw)';   // BAG-SZ 27.11: ширина сумки без рамки-рисунка
// FORGE-W 30.11 (Дрон ← Дмитрий👑 М: «в кузнице надо раздвинуть это окошко, не видно пункт переработки материала»): окно крафта шире — до 760px
// (было 440px): все вкладки Кузницы (Кольчуга…Инструменты, Особое, Переплавка) помещаются в ряд; на узком экране вкладки переносятся рядом ниже.
// Вырезы экрана (safe-area) не съедают сумку и окно: окно уже на оба выреза, сумка и окно отстоят от краёв не меньше чем на вырез + 6px.
const CRAFT_PW = `min(760px,calc(100vw - ${CRAFT_BAG_W} - 30px - env(safe-area-inset-left) - env(safe-area-inset-right)))`;
export const CRAFT_SIDE = `max(calc(6px + env(safe-area-inset-left)),calc((100vw - ${CRAFT_BAG_W} - 12px - ${CRAFT_PW}) / 2))`;   // FORGE-W: левый край сумки (было max(6px,…))
const CRAFT_SIDE_R = `max(calc(6px + env(safe-area-inset-right)),calc((100vw - ${CRAFT_BAG_W} - 12px - ${CRAFT_PW}) / 2))`;   // FORGE-W: правый край окна крафта

/** MR-BUY 26.11 (Дрон): скупка у торговцев — вещи сумки и снятие проданной; заполняет окно мира (kingdoms.ts), читает лавка (shop-grades-ui.ts). */
export interface CrfSellIt { u: string; r: string; name: string; ico: string; dur: number; worn: boolean; ex: number }
export const crfSellHook: { list?: () => CrfSellIt[]; take?: (u: string, why?: string) => string } = {};   // IMK 30.11: why — 'sell' скупка | 'mkt' рынок вещей

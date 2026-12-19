// @ts-nocheck GENERATED from mp-server/shop-grades.mjs by sync-grades.sh — НЕ ПРАВИТЬ здесь, правка только в mp-server/shop-grades.mjs
// SG-CORE 09.11.2026 (Джарвис, задача «грейды магазина», /root/work/shop-grades/DESIGN.md):
// ЕДИНЫЙ КАТАЛОГ грейдового оружия — данные и формулы. Источник истины: mp-server/shop-grades.mjs.
// client/src/shop-grades.ts — байт-в-байт копия тела (tools/sync-grades.sh), сверка sha256.
// Чистый ESM: без импортов, без DOM, без fs. Перекрытия (mp-data/shop-grades.json) подаются через sgSetOverrides().
// Цены — в РЕАЛЬНЫХ CROWN (без курса cpg); хранятся и списываются в центах (1 CROWN = 100).

// ENCH 10.11.2026 (Джарвис, Олег: «подуровни 1–10 путают — вместо них заточка»): E → «Без грейда» (одна вещь, без заточки, = прежняя E1);
// D/C/B/A — одна вещь на тип и грейд (+0 = прежняя X1), заточка +1…+10 «Чертежом улучшения оружия X +N» (DESIGN §ENCH).
// Id: 'g:bow:E' (без грейда), 'g:bow:D' (+0), 'g:bow:D+4'. Сила по ступени s: E = 1, X+N = s(X1) + N (D+9 = прежняя D10, A+10 = s 51 — шаг сверх A10).
// Прежние id 'g:bow:C7' — только для переноса: sgLegacy('g:bow:C7') = 'g:bow:C+6', E* → 'g:bow:E'.
export const SG_VER = '2026-11-11.ench4';   // SCROLL 11.11 (Дрон): свитки заточки, +20, шансы 100/70/35
export const GRADES = 'EDCBA';
export const GRADE_COLOR = { E: '#9aa3ad', D: '#5fc06a', C: '#4aa3ff', B: '#b07cff', A: '#f4c24a' };
export const GRADE_FX = { E: 0, D: 1, C: 2, B: 3, A: 4 };   // 0 — без свечения, 1 слабое … 4 сильное + искры
export const SG_DIFF_COLOR = '#ffd84a';   // жёлтый «хуже» в сравнении
export const SG_GOOD_COLOR = '#9fd46a';   // зелёный «лучше» / активный сет
export const S_MAX = 50;
export const RANGE_CAP = 55;              // м, потолок дальности после всех бонусов; автонаводка тоже ≤ 55
export const PVP_K = 0.6;                 // сжатие множителя снаряжения в PvP: G^PVP_K
export const PVP_HIT_MAXHP = 0.4;         // удар в PvP ≤ 40% макс. HP цели
export const PVP_RATE_K = 1.25;           // допуск темпа попаданий
export const PVP_RATE_WIN = 10;           // окно, с
export const SHOT_SLOW = 0.6;             // бег после выстрела ×0.6 …
export const shotSlowT = (fire) => Math.max(0.4, 0.5 * fire);   // … на столько секунд
export const MELEE_RUN = 1.08;            // бег с оружием ближнего боя
export const HOMING_LORD_M = 30;          // самонаведение по лорду только до 30 м
export const MISS_SPREAD_DEG = 8;         // промах: стрела без наводки с разбросом ±8°
export const CRIT_BASE = 10;              // общий крит, п.п.
export const CRIT_MUL = 1.8;
export const WEAR_BASE = 0.05;            // износ за удар при wearK = 1
export const SHIELD_WEAR_BASE = 0.125;
export const BOW2_GAP = 0.08;             // вторая стрела bow2 через 0.08 с
export const KIT_DUR = 50;                // ремкомплект: +50 прочности
export const BUFF_MS = 3600000;           // Колчан/Фокус/Точило: 1 ч
export const MOB_BUFF = 0.10;             // +10% урона по мобам
export const MOB_BUFF_CAP = 0.25;         // с зельем силы по мобам суммарно не выше +25%

// fam: melee | arrow | magic | shield. hands: 2 — двуручное (без щита). sh: можно ли держать щит.
// fire — пауза, с (не растёт с грейдом). r: дальность/радиус E1→A10 (м). acc: точность E1→A10 (%). crit: +п.п. E1→A10.
// s0 — первая ступень (bow2 только B1…A10 = 31…50). arrows — стрел за выстрел. wearMul — множитель износа. priceK — множитель цены.
// model: [E–C, B–A]. classic — старые id, которые считаются E1 этого типа.
export const KINDS = {
  dagger:    { fam: 'melee', hands: 1, sh: true,  fire: 0.45, dpsK: 1.06, r: [3.0, 3.4], acc: [100, 100], crit: [8, 15], model: ['dagger', 'dagger'], classic: ['dagger'] },
  sword1h:   { fam: 'melee', hands: 1, sh: true,  fire: 0.70, dpsK: 1.00, r: [3.6, 4.0], acc: [100, 100], crit: [3, 8],  model: ['sword1h', 'sword'], classic: ['sword', 'sword1h'] },
  axe:       { fam: 'melee', hands: 1, sh: true,  fire: 0.60, dpsK: 1.04, r: [3.6, 4.0], acc: [100, 100], crit: [0, 5],  model: ['axe', 'axe'], classic: ['axe'] },
  sword2h:   { fam: 'melee', hands: 2, sh: false, fire: 0.90, dpsK: 1.10, r: [4.5, 5.0], acc: [100, 100], crit: [2, 6],  model: ['steelsword', 'steelsword'], classic: ['steelsword'] },
  axe2h:     { fam: 'melee', hands: 2, sh: false, fire: 1.10, dpsK: 1.16, r: [4.8, 5.3], acc: [100, 100], crit: [0, 4],  model: ['axe2h', 'axe2h'], classic: ['axe2h'] },
  bow:       { fam: 'arrow', hands: 2, sh: false, fire: 0.55, dpsK: 0.92, r: [32, 46], acc: [80, 95], crit: [2, 6],  model: ['bow-forest', 'bow-forest'], classic: ['bow'] },
  bowforest: { fam: 'arrow', hands: 2, sh: false, fire: 0.70, dpsK: 0.86, r: [38, 52], acc: [86, 98], crit: [4, 8],  model: ['bow-forest-g', 'bow-forest-g'], classic: ['bowforest'] },
  crossbow:  { fam: 'arrow', hands: 2, sh: false, fire: 1.30, dpsK: 0.86, r: [40, 55], acc: [90, 99], crit: [8, 14], model: ['crossbow', 'crossbow'], classic: ['crossbow'] },
  bow2:      { fam: 'arrow', hands: 2, sh: false, fire: 0.65, dpsK: 1.02, r: [40, 48], acc: [84, 94], crit: [2, 5],  model: ['bow-forest', 'bow-forest'], classic: [], s0: 31, arrows: 2, wearMul: 1.5, priceK: 1.25 },
  staff:     { fam: 'magic', hands: 2, sh: false, fire: 0.70, dpsK: 0.88, r: [30, 42], acc: [92, 99], crit: [0, 4],  model: ['staff', 'staff2'], classic: ['staff', 'staff2'] },
  arcane:    { fam: 'magic', hands: 2, sh: false, fire: 1.25, dpsK: 0.86, r: [36, 50], acc: [88, 97], crit: [4, 10], model: ['staff-arcane', 'staff-arcane'], classic: ['staff-arcane'] },
  wand:      { fam: 'magic', hands: 1, sh: true,  fire: 0.45, dpsK: 0.94, r: [22, 32], acc: [85, 95], crit: [2, 6],  model: ['wand', 'wand'], classic: ['wand'] },
  spellbook: { fam: 'magic', hands: 1, sh: true,  fire: 0.90, dpsK: 0.86, r: [28, 40], acc: [90, 98], crit: [6, 12], model: ['spellbook', 'spellbook'], classic: ['spellbook'] },
  shield:    { fam: 'shield', hands: 1, sh: false, fire: 0, dpsK: 0, def: 8 * 1.12, block: [45, 70], model: ['shield', 'shield'], classic: ['shield'] },
};
export const KIND_IDS = Object.keys(KINDS);
export const WEAPON_KINDS = KIND_IDS.filter((k) => KINDS[k].fam !== 'shield');
export const FAMS = { melee: KIND_IDS.filter((k) => KINDS[k].fam === 'melee'), arrow: KIND_IDS.filter((k) => KINDS[k].fam === 'arrow'), magic: KIND_IDS.filter((k) => KINDS[k].fam === 'magic'), shield: ['shield'] };
export const SG_RE = /^g:(dagger|sword1h|axe|sword2h|axe2h|bow|bowforest|crossbow|bow2|staff|arcane|wand|spellbook|shield):(E|[DCBA])(?:\+([1-9][0-9]?))?$/;   // SCROLL 11.11: до +20; ENCH3 11.11: до +99
export const SG_RE_OLD = /^g:(dagger|sword1h|axe|sword2h|axe2h|bow|bowforest|crossbow|bow2|staff|arcane|wand|spellbook|shield):([EDCBA])(10|[1-9])$/;   // ENCH 10.11: прежние подуровни
export const E_MAX = 99;                   // ENCH3 11.11 (Дрон: «нет ограничения на количество заточек»): потолка нет, +99 — только предел формата id (было +20)
export const E_VIEW = 20;                  // ENCH3 11.11: шкалы, просмотр и продажа свитков — до +20; выше точится только Свитком заточки (U)
export const E_SAFE = 3;                   // +1…+3 без риска (шанс 100%). ENCH3 11.11 (Дрон): при неудаче вещь уничтожается вместе со свитком (прокачка оружия в бою — у типа, остаётся)
export const E_CHANCE = Array.from({ length: E_MAX + 1 }, (_, n) => (n < 1 ? 0 : n <= E_SAFE ? 100 : n <= 15 ? 70 : 35));   // SCROLL 11.11 (Дрон): +1…+3 — 100%, +4…+15 — 70%, +16 и выше — 35% (было 80…15%)
export const BP_RE = /^([DCBA])([1-9][0-9]?)$/;   // ключ свитка 'D4' = «Свиток заточки D +4» (SCROLL 11.11: до +20, ENCH3: ключ до +99, продаются до +E_VIEW)
// ENCH4 11.11 (Дрон: «до 3 уровня безопасные +3% к атаке, с 4 уровня +5% за каждый уровень, и ничего больше»):
// заточка даёт ТОЛЬКО атаку: +1…+3 по +3%, +4 и выше по +5% (к атаке грейда +0, без сложного процента). Точность, крит, дальность,
// износ, защита и блок щита — по грейду (+0), заточка их не меняет. Цены, ремонт, зачёт и шансы — как были.
export const enchK = (e) => { void e; return 1; };   // ITEMS-2011 20.11 (Дрон: «убери из игры заточки, убери заточки с уже заточенных вещей»): заточка ничего не даёт. Было: 1 + 0.03·min(e,E_SAFE) + 0.05·max(0,e−E_SAFE)
export const BP_U = 'U';                   // ENCH3 11.11 (Дрон): «Свиток заточки» — на любую вещь D…A и любую ступень; не продаётся (выдаётся)

// ── перекрытия без сборки (mp-data/shop-grades.json; клиенту — me.grades) ──
let OV = { v: 1, priceK: { all: 1 }, price: {}, off: [], sets: true, pvpK: PVP_K };
export function sgSetOverrides(o) {
  const x = o && typeof o === 'object' ? o : {};
  const pk = x.priceK && typeof x.priceK === 'object' ? x.priceK : {};
  const num = (v, d, lo, hi) => { v = Number(v); return Number.isFinite(v) && v >= lo && v <= hi ? v : d; };
  const priceK = { all: num(pk.all, 1, 0.01, 100) };
  for (const k of KIND_IDS) if (pk[k] != null) priceK[k] = num(pk[k], 1, 0.01, 100);
  if (pk.bp != null) priceK.bp = num(pk.bp, 1, 0.01, 100);   // ENCH 10.11: множитель цен чертежей
  const price = {};
  if (x.price && typeof x.price === 'object') for (const id in x.price) { const v = Math.round(Number(x.price[id])); if ((SG_RE.test(id) || /^bp:[DCBA]([1-9][0-9]?)$/.test(id)) && v > 0) price[id] = v; }
  OV = { v: Number(x.v) || 1, priceK, price, off: Array.isArray(x.off) ? x.off.map(String).slice(0, 800) : [], sets: x.sets !== false, pvpK: num(x.pvpK, PVP_K, 0.2, 1) };
  return OV;
}
export const sgOverrides = () => OV;

// ── ступени ──
export const sOf = (L, n) => GRADES.indexOf(L) * 10 + n;              // E1 = 1 … A10 = 50
export const gradeOfS = (s) => GRADES[Math.floor((s - 1) / 10)] + (((s - 1) % 10) + 1);
export const P = (s) => Math.pow(1.025, s - 1);                       // сила, A10 = 3.35× E1
export const wearK = (s) => 1.3 * Math.pow(0.6 / 1.3, (s - 1) / 49);   // E1 1.3 → A10 0.6
const lin = (a, s, s0) => a[0] + (a[1] - a[0]) * (s - s0) / (50 - s0);
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;

/** ENCH 10.11: ступень силы вещи грейда L с заточкой e (E — всегда 1; D+0 = 11 … A+9 = 50, A+10 = 51). */
export const sOfE = (L, e) => (L === 'E' ? 1 : sOf(L, 1) + Math.max(0, Math.min(E_MAX, Number(e) || 0)));
/** Подпись грейда: 'D+4', 'D' (+0), '' — без грейда (E). */
export const gradeTag = (L, e) => (L === 'E' ? (e > 0 ? '+' + e : '') : L + (e > 0 ? '+' + e : ''));   // ANYENCH 11.11 (Дрон): без грейда тоже точится — '+3'
/** Разбор id → { id, base, kind, L, e, n (= e), s, def } или null (неверный id, E с заточкой, bow2 ниже B). Перекрытие off не проверяет. */
export function sgParse(id) {
  const m = SG_RE.exec(String(id || '')); if (!m) return null;
  const kind = m[1], L = m[2], e = m[3] ? Number(m[3]) : 0, def = KINDS[kind];
  // ANYENCH 11.11 (Дрон: «затачивает любое оружие»): вещь без грейда тоже с заточкой (E+N; сила — E × enchK)
  const s = sOfE(L, e);
  if (sOf(L, 10) < (def.s0 || 1) || (L !== 'E' && sOf(L, 1) < (def.s0 || 1))) return null;
  const base = 'g:' + kind + ':' + L;
  return { id: base + (e ? '+' + e : ''), base, kind, L, e, n: e, s, def, tag: gradeTag(L, e) };
}
/** Id вещи: тип, грейд, заточка. */
export const sgId = (kind, L, e = 0) => 'g:' + kind + ':' + L + (e > 0 ? '+' + Math.min(E_MAX, e) : '');   // ANYENCH 11.11: и у E
/** ENCH 10.11: прежний id подуровня → новый ('g:bow:C7' → 'g:bow:C+6', 'g:bow:E5' → 'g:bow:E'); новый id — как есть; иначе null. */
export function sgLegacy(id) {
  const x = String(id || ''); if (sgParse(x)) return sgParse(x).id;
  const m = SG_RE_OLD.exec(x); if (!m) return null;
  const g = sgParse('g:' + m[1] + ':' + m[2] + (m[2] !== 'E' && Number(m[3]) > 1 ? '+' + (Number(m[3]) - 1) : ''));
  return g ? g.id : null;
}
export const isGradeId = (id) => !!sgParse(id);
/** ENCH4 11.11: сила вещи = P(грейд +0) × enchK(заточка). ALLENCH 11.11 (Дрон): у щита заточка поднимает защиту так же (+3%/+5% за ступень). */
export const sgPow = (id) => { const g = sgParse(id); if (!g) return 1; return P(sOfE(g.L, 0)) * enchK(g.e); };
/** Продаётся ли сейчас (перекрытие off: id целиком, тип или буква «bow2», «g:bow:A», «A»). */
export function sgOn(id) {
  const g = sgParse(id); if (!g) return false;
  const off = OV.off; return !(off.includes(g.id) || off.includes(g.base) || off.includes(g.kind) || off.includes(g.L) || off.includes(g.kind + ':' + g.L));
}
/** Грейды типа: ['E','D','C','B','A'] (bow2 — только B, A). */
export const kindGrades = (kind) => GRADES.split('').filter((L) => !!sgParse('g:' + kind + ':' + L));
/** Все вещи каталога (+0) по порядку: тип, затем грейд. */
export function sgAllIds(kinds = KIND_IDS) { const out = []; for (const k of kinds) for (const L of kindGrades(k)) out.push(sgId(k, L, 0)); return out; }
/** Самая сильная вещь типа (A+10) — 100% шкал сравнения. */
export const sgTopId = (kind) => sgId(kind, 'A', E_VIEW);   // ENCH3: 100% шкал — A+20

// ── цены (CROWN реальные; *Cents — в центах) ──
export const priceBase = (s) => Math.round(45 * Math.pow(100000 / 45, (s - 1) / 49));   // 45 × 1.17031^(s−1): E1 45 … B1 5 038 … A10 100 000
/** Цена ВЕЩИ (CROWN) — по грейду, без заточки: E = прежняя E1 (45), D = прежняя D1 … A = прежняя A1; bow2 ×1.25. Заточка цену вещи не меняет. */
export function priceC(id) {
  const g = sgParse(id); if (!g) return 0;
  if (OV.price[g.base] > 0) return OV.price[g.base];
  const k = (OV.priceK[g.kind] != null ? OV.priceK[g.kind] : (g.def.priceK || 1)) * (OV.priceK.all || 1);
  return Math.max(1, Math.round(priceBase(sOf(g.L, 1)) * k));
}
export const priceCents = (id) => priceC(id) * 100;
/** ENCH2 10.11 (Олег, вариант «разница + только чертёж»): цена «Чертежа улучшения X +N» (CROWN) = прежняя XN − X(N−1), для +1 — X1. Общая для всех типов грейда (и bow2). */
export function bpPriceC(L, n) {
  n = Number(n); if (!'DCBA'.includes(L) || !L || !(n >= 1 && n <= E_VIEW)) return 0;   // ENCH3: выше +20 не продаются
  const k = 'bp:' + L + n; if (OV.price[k] > 0) return OV.price[k];
  const raw = n === 1 ? priceBase(sOf(L, 1)) : priceBase(sOf(L, n)) - priceBase(sOf(L, n - 1));
  return Math.max(1, Math.round(raw * (OV.priceK.bp != null ? OV.priceK.bp : 1) * (OV.priceK.all || 1)));
}
export const bpPriceCents = (L, n) => bpPriceC(L, n) * 100;
/** Ключ чертежа 'D4' → { L, n, key } или null. */
export const bpParse = (k) => { if (String(k || '') === BP_U) return { L: BP_U, n: 0, key: BP_U }; const m = BP_RE.exec(String(k || '')); return m ? { L: m[1], n: Number(m[2]), key: m[1] + m[2] } : null; };
export const bpKey = (L, n) => L + n;
export const enchChance = (n) => E_CHANCE[Number(n)] || 0;
/** Сумма чертежей +1…+e грейда L (CROWN). */
export const bpSumC = (L, e) => { let c = 0; for (let n = 1; n <= e; n++) c += bpPriceC(L, n); return c; };
/** ENCH 10.11: стоимость вещи = цена вещи + цены чертежей до её +N (для печати, зачёта и «самой дорогой вещи»). */
export const valueC = (id) => { const g = sgParse(id); return g ? priceC(g.id) + bpSumC(g.L, g.e) : 0; };
export const valueCents = (id) => valueC(id) * 100;
export const repairC = (id) => { const g = sgParse(id); return g ? Math.round(10 * Math.pow(1.055, g.s - 1)) : 0; };   // E 10, D+0 17 … A+9 138, A+10 145
export const repairCents = (id) => repairC(id) * 100;
/**
 * Зачёт при апгрейде (центы): 70% (тот же тип) / 50% (другой) × (min(уплачено за вещь, цена вещи) + чертежи до её +N по каталогу).
 * ENCH 10.11: заточка засчитывается по цене чертежей. 0 — сдавать нельзя (новая не сильнее).
 */
export function tradeCredit(oldId, newId, paidCents) {
  const a = sgParse(oldId), b = sgParse(newId); if (!a || !b || b.s <= a.s) return 0;
  const base = Math.min(Math.max(0, Math.floor(Number(paidCents) || 0)), priceCents(a.id)) + bpSumC(a.L, a.e) * 100;
  return Math.floor(base * (a.kind === b.kind ? 0.7 : 0.5));
}
/**
 * ENCH2 10.11: матожидание CROWN, чтобы заточить вещь грейда L с +from до +to, без цены вещи.
 * При неудаче вещь остаётся на своём уровне (сгорает только чертёж): ступень +N в среднем стоит чертёж / шанс.
 * opt.price(L, n) — другая цена чертежа, opt.chance(n) — другие шансы (доли), opt.fall(e) — куда падает вещь при неудаче (для расчёта вариантов).
 */
export function enchExpectC(L, from = 0, to = E_VIEW, opt = {}) {
  const pr = opt.price || bpPriceC, ch = opt.chance || ((n) => enchChance(n) / 100);
  if (!opt.fall) { let c = 0; for (let e = from; e < to; e++) c += pr(L, e + 1) / Math.max(1e-9, ch(e + 1)); return c; }
  let C = new Array(to + 1).fill(0);   // общий случай — итерации (откат вниз)
  for (let it = 0; it < 50000; it++) { const D = new Array(to + 1).fill(0); let d = 0; for (let e = to - 1; e >= 0; e--) { const p = ch(e + 1); D[e] = pr(L, e + 1) + p * D[e + 1] + (1 - p) * C[opt.fall(e)]; d = Math.max(d, Math.abs(D[e] - C[e])); } C = D; if (d < 1e-7) break; }
  return C[from];
}
/** Доплата (центы) за новую вещь со сдачей старой. */
export const tradePay = (oldId, newId, paidCents) => Math.max(0, priceCents(newId) - tradeCredit(oldId, newId, paidCents));
/** Классика (старый id оружия) → id «без грейда» своего типа или null. */
export function classicGrade(wid) { for (const k of KIND_IDS) if (KINDS[k].classic.includes(String(wid))) return sgId(k, 'E'); return null; }
/**
 * Купленная классика по уплаченной цене (CROWN) → прежний подуровень с ценой ≤ уплаченного (201 → E10, 705 → D8),
 * ENCH 10.11: и он по правилу переноса — XN → X +(N−1) (705 → D8 → D+7, щит 363 → D4 → D+3); прежние E2…E10 — в D (+0), а не «без грейда»:
 * классика не слабеет (201 → E10 → D: сила 11-й ступени вместо 10-й, +2.5%; цена D 217 ≈ 201). Решение Джарвиса, DESIGN §ENCH.
 */
export function gradeForPaid(wid, crown) {
  const e1 = sgParse(classicGrade(wid)); if (!e1) return null;
  let best = 1; for (let s = 1; s <= S_MAX; s++) if (priceBase(s) <= crown) best = s;
  if (best <= 1) return sgId(e1.kind, 'E');
  if (best <= 10) return sgId(e1.kind, 'D', 0);
  return sgLegacy('g:' + e1.kind + ':' + gradeOfS(best));
}

/** SG-FIX 09.11 (DESIGN §12, правка 12): классика из Оружейной → грейд по её цене (GRAM × якорный курс 402,75; 201 → E10, 705 → D8, щит 363 → D4). */
export const CLASSIC_GRAM = { sword: 0.5, sword1h: 0.5, axe: 0.5, bow: 0.5, bowforest: 0.5, staff: 0.5, wand: 1.0, dagger: 1.25, spellbook: 1.4, axe2h: 1.5, steelsword: 1.5, crossbow: 1.75, staff2: 1.75, 'staff-arcane': 1.75, shield: 0.9 };
export const CLASSIC_RATE = 402.75;
export function classicPaidGrade(wid) { const k = String(wid), gm = Object.prototype.hasOwnProperty.call(CLASSIC_GRAM, k) ? CLASSIC_GRAM[k] : 0; return gm > 0 ? gradeForPaid(k, Math.round(gm * CLASSIC_RATE)) : classicGrade(k); }

// ── характеристики ──
const E1_REF = (() => { const d = KINDS.sword1h; return 70 * d.dpsK * d.fire / 0.5 / d.fire * (1 + (CRIT_BASE + d.crit[0]) / 100 * (CRIT_MUL - 1)); })();
/**
 * Характеристики вещи. opt: { atk (атака облика, 70), lvl (уровень вещи 0…100, +1%/ур.), potion (1.25 — зелье силы),
 *   mode: 'br' (Кагун: P зажат в [brMin, brMax] по s, по умолчанию E10…C10; уровень/зелье выключены), set: баф сета (setBuff) }.
 * Возврат: { id, kind, fam, L, n, s, grade:'C7', color, P, fire, dpsK, arrows, hitK (множитель вместо wpnFire()/0.5 в heroAtk),
 *   hit (урон за удар/стрелу при atk), volley, range|reach (м), acc (0…1), crit (0…1), critMul, dps (ед./с с точностью и критом),
 *   dpsRel (к E1 меча = 1), wearK, wear (за удар), hits (ударов до поломки), price, priceCents, repair, model, hands, sh;
 *   щит: def, block (0…1 по стрелам), mblock (по магии = ½ блока), wear, hits }.
 */
export function gradeStats(id, opt = {}) {
  const g = sgParse(id); if (!g) return null;
  const d = g.def, s0 = d.s0 || 1, sl = sOfE(g.L, 0);   // ENCH4 11.11: точность/крит/дальность/блок — по грейду +0, заточка их не меняет
  let Pk = sgPow(g.id);   // ENCH4: заточка — только атака
  const br = opt.mode === 'br';
  if (br) { const lo = P(opt.brMin || 10), hi = P(opt.brMax || 30); Pk = Math.min(hi, Math.max(lo, Pk)); }
  const atk = Number(opt.atk) > 0 ? Number(opt.atk) : 70;
  const lvlK = br ? 1 : 1 + Math.max(0, Math.min(100, Number(opt.lvl) || 0)) / 100;
  const potK = br ? 1 : (Number(opt.potion) > 0 ? Number(opt.potion) : 1);
  const wk = wearK(sOfE(g.L, 0)) * (d.wearMul || 1);   // ENCH4: износ по грейду +0
  const base = { id: g.id, base: g.base, kind: g.kind, fam: d.fam, L: g.L, n: g.e, e: g.e, s: g.s, grade: g.tag, color: GRADE_COLOR[g.L], fx: GRADE_FX[g.L],   // ENCH 10.11: grade — 'D+4' / 'D' / '' (без грейда)
    P: r2(Pk), hands: d.hands, sh: d.sh, model: d.model[g.L === 'B' || g.L === 'A' ? 1 : 0],
    price: priceC(g.id), priceCents: priceCents(g.id), value: valueC(g.id), valueCents: valueCents(g.id), repair: repairC(g.id), on: sgOn(g.id), wearK: r2(wk) };
  if (d.fam === 'shield') {
    const block = lin(d.block, sl, 1) / 100, sw = SHIELD_WEAR_BASE * wk;
    let def = d.def * Pk; if (opt.set && opt.set.def) def *= 1 + opt.set.def;
    return { ...base, def: Math.round(def), block: r2(block), mblock: r2(block / 2), wear: sw, hits: Math.round(100 / sw) };
  }
  const set = (!br && opt.set) || {};
  const arrows = d.arrows || 1;
  const hitK = Pk * d.dpsK * d.fire / 0.5 * lvlK * potK;
  const volley = atk * hitK * (1 + (set.dmg || 0));
  let acc = (d.fam === 'melee' ? 1 : lin(d.acc, sl, s0) / 100) + (set.acc || 0) / 100;
  acc = Math.min(1, acc);
  const crit = (CRIT_BASE + lin(d.crit, sl, s0) + (set.crit || 0)) / 100;
  let rng = lin(d.r, sl, s0);
  if (d.fam !== 'melee') rng = Math.min(RANGE_CAP, rng * (1 + (set.range || 0)));
  const w = WEAR_BASE * wk * (1 - (set.wear || 0));
  const dps = volley / d.fire * acc * (1 + crit * (CRIT_MUL - 1)) * (1 + (set.far || 0));
  return { ...base, fire: d.fire, dpsK: d.dpsK, arrows, hitK: r2(hitK), hit: Math.round(volley / arrows), volley: Math.round(volley),
    ...(d.fam === 'melee' ? { reach: r1(rng) } : { range: r1(rng), aim: r1(Math.min(rng, RANGE_CAP)) }),
    acc: r2(acc), crit: r2(crit), critMul: CRIT_MUL, far: set.far || 0, dps: Math.round(dps), dpsRel: r2(dps / E1_REF * 70 / atk),
    wear: w, hits: Math.round(100 / w) };
}
/** Характеристики для сравнения «как в каталоге» (atk 70, без уровня/зелья/сета). */
export const catalogStats = (id) => gradeStats(id);

// ── PvP и проверки сервера ──
/** Множитель снаряжения G = P·(1+ур%)·зелье·atk/70; в PvP урон × G^(PVP_K−1). */
export function gearG(id, o = {}) { const g = sgParse(id); if (!g) return 1; return sgPow(g.id) * (1 + (Math.max(0, Math.min(100, Number(o.lvl) || 0)) / 100)) * (Number(o.potion) > 0 ? Number(o.potion) : 1) * ((Number(o.atk) > 0 ? Number(o.atk) : 70) / 70); }
export const pvpDmgK = (id, o = {}) => Math.pow(gearG(id, o), (OV.pvpK || PVP_K) - 1);
/** Потолок одного удара в PvP (с критом и допусками): min(70·dpsK·fire/0.5 × G^K ×(1+hy)(1+set)×1.8×1.15×1.1 / стрел, 0.4·maxHP). */
export function pvpHitCap(id, o = {}) {
  const g = sgParse(id); if (!g || g.def.fam === 'shield') return 0;
  const d = g.def, G = gearG(id, o);
  const raw = 70 * d.dpsK * d.fire / 0.5 * Math.pow(G, OV.pvpK || PVP_K) * (1 + (Number(o.hy) || 0)) * (1 + (Number(o.set) || 0)) * CRIT_MUL * 1.15 * 1.1 / (d.arrows || 1);
  const hp = Number(o.maxHp) > 0 ? Number(o.maxHp) * PVP_HIT_MAXHP : Infinity;
  return Math.ceil(Math.min(raw, hp));
}
/** Потолок числа попаданий за окно (по умолчанию 10 с): стрел/паузу × точность × 1.25. */
export function pvpRateCap(id, win = PVP_RATE_WIN) { const st = gradeStats(id); if (!st || !st.fire) return 0; return Math.ceil((st.arrows || 1) / st.fire * st.acc * PVP_RATE_K * win); }
/** Наибольшая допустимая дистанция удара (м): дальнобой min(range,55)+5, ближний reach+3. */
export function pvpMaxDist(id, rangeBonus = 0) { const st = gradeStats(id); if (!st) return 0; return st.fam === 'melee' ? st.reach + 3 : Math.min(RANGE_CAP, st.range * (1 + (Number(rangeBonus) || 0))) + 5; }
/** Потолок урона по мобам за окно win с (без точности, ×1.3). */
export function mobDmgCap(id, win, o = {}) { const st = gradeStats(id, o); if (!st || !st.fire) return 0; return Math.ceil(st.volley / st.fire * (1 + st.crit * (CRIT_MUL - 1)) * win * 1.3); }

// ── сеты (действует один — сильнейший; потолки: урон/с ≤ +10%, защита ≤ +10%, дальность ≤ 55) ──
const KNIGHT_SKINS = (s) => /^skin-knight-/.test(s) || s === 'skin-body-commander' || s === 'skin-body-crownguard';
const FOREST_SKINS = ['skin-arch-forest', 'skin-arch-beregina', 'skin-arch-ranger'];
const FOREST_ARMORS = ['armor-arch-leather', 'armor-arch-ranger'];
// SETENCH 11.11 (Олег: «от грейдов отказались — сеты под заточку»): часть сета засчитывается, если вещь надета и заточена не ниже +N.
// Заточка: грейд-вещь — по своему +N в id; обычное оружие/облик/броня/щит на спине/HydraNFT — sgGoods.ge (eq.ge, ключи 'w:', 'k:', 'a:', 'b:', 'y:').
// Обычные сеты — все части от +3, сила бафа — по самой низкой заточке частей (+3/+5/+7/+10). Сеты Гидры — оружие/щит от +5, вещи Hydra от +3.
export const SET_E = { reg: 3, hyW: 5, hy: 3 };
const SET_STEP = [[10, 3], [7, 2], [5, 1], [3, 0]];   // заточка → ступень бафа
const LVL_BUFF = { rank: [[0.03, 0.02], [0.05, 0.03], [0.07, 0.04], [0.10, 0.05]], forest: [0.01, 0.02, 0.03, 0.04] };
const geOf = (e, k) => Math.max(0, Math.floor(Number((e.ge || {})[k]) || 0));
/** Надетое оружие: { kind, fam, e } — грейд (e.w) или обычное (e.cw, заточка ge['w:id']); null — нет. */
const wpnOf = (e) => {
  const g = sgParse(e.w); if (g) return { kind: g.kind, fam: g.def.fam, e: g.e };
  const c = e.cw ? sgParse(classicGrade(e.cw)) : null; return c ? { kind: c.kind, fam: c.def.fam, e: geOf(e, 'w:' + e.cw) } : null;
};
/** Заточка щита: грейд-щит (e.b) или щит на спине (ge['b:'+armor]); −1 — щита нет. */
const shieldE = (e) => { const g = sgParse(e.b); const a = g && g.kind === 'shield' ? g.e : -1; const c = e.armor && (e.ge || {})['b:' + e.armor] != null ? geOf(e, 'b:' + e.armor) : -1; return Math.max(a, c); };
const wOk = (e, kinds, n) => { const w = wpnOf(e); return !!w && kinds(w) && w.e >= n; };
const hyOk = (ty, n) => ({ k: 'hy:' + ty + ':e' + n, ok: (e, h) => h[ty] > 0 && geOf(e, 'y:' + ty) >= n });
const stepOf = (m) => { for (const [n, i] of SET_STEP) if (m >= n) return i; return -1; };
// need: список частей { k: ключ строки 'sg.part_*', ok(eq, hy) }. buff(eq) → { dmg, far, acc, crit, def, wear, range }.
export const SETS = [
  { id: 'hy_crown', hydra: true, need: [hyOk('crown', SET_E.hy), hyOk('shield', SET_E.hy), hyOk('cloak', SET_E.hy),
      { k: 'w:bow2:e' + SET_E.hyW, ok: (e) => wOk(e, (w) => w.kind === 'bow2', SET_E.hyW) }],
    buff: () => ({ far: 0.06, acc: 3 }) },
  { id: 'hy_scepter', hydra: true, need: [hyOk('scepter', SET_E.hy), hyOk('tome', SET_E.hy), hyOk('amulet', SET_E.hy),
      { k: 'w:magic:e' + SET_E.hyW, ok: (e) => wOk(e, (w) => w.fam === 'magic', SET_E.hyW) }],
    buff: () => ({ dmg: 0.06, crit: 3 }) },
  { id: 'hy_guard', hydra: true, need: [hyOk('crown', SET_E.hy), hyOk('breastplate', SET_E.hy), hyOk('boots', SET_E.hy),
      { k: 'w:melee1h:e' + SET_E.hyW, ok: (e) => wOk(e, (w) => ['sword1h', 'axe', 'dagger'].includes(w.kind), SET_E.hyW) },
      { k: 'b:shield:e' + SET_E.hyW, ok: (e) => shieldE(e) >= SET_E.hyW }],
    buff: () => ({ def: 0.10, wear: 0.15 }) },
  { id: 'rank', need: [
      { k: 'w:melee:e' + SET_E.reg, ok: (e) => wOk(e, (w) => w.fam === 'melee', SET_E.reg) },
      { k: 'b:shield:e' + SET_E.reg, ok: (e) => shieldE(e) >= SET_E.reg },
      { k: 'skin:knight', ok: (e) => KNIGHT_SKINS(String(e.skin || '')) }],   // SKIN-NOENCH 13.11: облик не точится — достаточно надеть
    buff: (e) => { const w = wpnOf(e), v = LVL_BUFF.rank[stepOf(Math.min(w ? w.e : 0, shieldE(e)))]; return v ? { def: v[0], dmg: v[1] } : {}; } },
  { id: 'forest', need: [
      { k: 'w:bows:e' + SET_E.reg, ok: (e) => wOk(e, (w) => ['bow', 'bowforest', 'crossbow'].includes(w.kind), SET_E.reg) },
      { k: 'skin:forest', ok: (e) => FOREST_SKINS.includes(String(e.skin || '')) },   // SKIN-NOENCH 13.11
      { k: 'armor:forest:e' + SET_E.reg, ok: (e) => FOREST_ARMORS.includes(String(e.armor || '')) && geOf(e, 'a:' + e.armor) >= SET_E.reg }],
    buff: (e) => { const w = wpnOf(e); return { range: 0.05, acc: 2, dmg: LVL_BUFF.forest[stepOf(Math.min(w ? w.e : 0, geOf(e, 'a:' + e.armor)))] || 0 }; } },
].filter((s) => !s.hydra);   // HY-OFF 19.11 (Дрон): сеты Гидры убраны из игры
export const SET_IDS = SETS.map((x) => x.id);
/** Привести баф к потолкам для оружия id: итоговый урон/с ≤ +10%, защита ≤ +10%, дальность — ≤ RANGE_CAP (в gradeStats). */
export function capBuff(b, id) {
  const out = { ...b }; if (out.def > 0.10) out.def = 0.10;
  const st0 = gradeStats(id); if (!st0 || st0.fam === 'shield') return out;
  const st1 = gradeStats(id, { set: out }); if (!st1) return out;
  const gain = st1.dps / st0.dps;
  if (gain > 1.10) { const k = 1.10 / gain; out.dmg = ((1 + (out.dmg || 0)) * k) - 1; }
  return out;
}
const buffScore = (b, eq) => { const st0 = gradeStats(eq.w), st1 = gradeStats(eq.w, { set: b }); return (st0 && st1 && st0.dps ? st1.dps / st0.dps - 1 : 0) + (b.def || 0) * 0.5 + (b.wear || 0) * 0.2 + (b.range || 0) * 0.3; };
/**
 * Сеты по надетому. eq: { w: id грейд-оружия, b: id грейд-щита, cw: id обычного оружия в руке, skin, armor, ge: sgGoods.ge } (SETENCH 11.11),
 * hy: { crown: n, shield: n, … } — HydraNFT на кошельке. opt: { mode:'br' | isle: true } — сеты выключены.
 * Возврат: { active: id|null, buff: {…}|null, list: [{ id, have, total, missing: [ключи частей], ok, buff }] }.
 */
export function setOf(eq, hy, opt = {}) {
  const e = eq || {}, h = hy || {};
  const off = !OV.sets || opt.mode === 'br' || opt.isle;
  const list = SETS.map((st) => {
    const missing = st.need.filter((n) => !n.ok(e, h)).map((n) => n.k);
    const ok = !off && missing.length === 0;
    const buff = ok ? capBuff(st.buff(e), e.w) : null;
    return { id: st.id, hydra: !!st.hydra, have: st.need.length - missing.length, total: st.need.length, missing, ok, buff };
  });
  let best = null, bs = -1;
  for (const x of list) if (x.ok) { const sc = buffScore(x.buff, e); if (sc > bs) { bs = sc; best = x; } }
  return { active: best ? best.id : null, buff: best ? best.buff : null, list };
}

// ── новые товары (только стоки; цены — CROWN реальные) ──
// type: kit (расходник, +50 прочности вещи буквы ≤ L), seal (расходник, гибель −5 вместо −25 прочности, 1 раз),
//       buff (1 ч, +10% урона по мобам семьи fam), cos (косметика, slot), engrave (надпись на вещи).
export const NEW_GOODS = {
  'sg:kit-E': { type: 'kit', L: 'E', price: 10 }, 'sg:kit-D': { type: 'kit', L: 'D', price: 17 }, 'sg:kit-C': { type: 'kit', L: 'C', price: 28 },
  'sg:kit-B': { type: 'kit', L: 'B', price: 48 }, 'sg:kit-A': { type: 'kit', L: 'A', price: 83 },
  'sg:seal': { type: 'seal', price: 0 },   // цена = 25% полного ремонта надетого оружия, не меньше 5 (sealPriceC)
  'sg:quiver': { type: 'buff', fam: 'arrow', price: 20 }, 'sg:focus': { type: 'buff', fam: 'magic', price: 20 }, 'sg:hone': { type: 'buff', fam: 'melee', price: 20 },
  'sg:trail-white': { type: 'cos', slot: 'trail', c: '#f2f2f2', price: 150 }, 'sg:trail-green': { type: 'cos', slot: 'trail', c: '#5fc06a', price: 200 },
  'sg:trail-blue': { type: 'cos', slot: 'trail', c: '#4aa3ff', price: 300 }, 'sg:trail-violet': { type: 'cos', slot: 'trail', c: '#b07cff', price: 400 },
  'sg:trail-gold': { type: 'cos', slot: 'trail', c: '#f4c24a', price: 500 }, 'sg:trail-crimson': { type: 'cos', slot: 'trail', c: '#e0413a', price: 600 },
  'sg:frame-E': { type: 'cos', slot: 'frame', c: GRADE_COLOR.E, price: 100 }, 'sg:frame-D': { type: 'cos', slot: 'frame', c: GRADE_COLOR.D, price: 150 },
  'sg:frame-C': { type: 'cos', slot: 'frame', c: GRADE_COLOR.C, price: 250 }, 'sg:frame-B': { type: 'cos', slot: 'frame', c: GRADE_COLOR.B, price: 400 },
  'sg:frame-A': { type: 'cos', slot: 'frame', c: GRADE_COLOR.A, price: 600 }, 'sg:frame-crown': { type: 'cos', slot: 'frame', c: '#ffd84a', price: 1000 },
  'sg:flag-lion': { type: 'cos', slot: 'flag', price: 300 }, 'sg:flag-eagle': { type: 'cos', slot: 'flag', price: 400 }, 'sg:flag-bear': { type: 'cos', slot: 'flag', price: 500 },
  'sg:flag-wolf': { type: 'cos', slot: 'flag', price: 600 }, 'sg:flag-stag': { type: 'cos', slot: 'flag', price: 800 }, 'sg:flag-dragon': { type: 'cos', slot: 'flag', price: 1200 },
  'sg:flag-rose': { type: 'cos', slot: 'flag', price: 1500 }, 'sg:flag-crown': { type: 'cos', slot: 'flag', price: 2000 },
  'sg:engrave': { type: 'engrave', price: 200 },
};
export const NEW_GOOD_IDS = Object.keys(NEW_GOODS);
export const sealPriceC = (wid) => Math.max(5, Math.round(repairC(wid) * 0.25));
/** Цена нового товара в CROWN (seal — от надетого оружия wid). */
export function goodPriceC(gid, wid) { const g = NEW_GOODS[gid]; if (!g) return 0; if (g.type !== 'seal') return g.price; const ids = (Array.isArray(wid) ? wid : [wid]).filter((x) => x && isGradeId(x)); if (!ids.length) return sealPriceC('g:sword1h:E'); let top = ids[0]; for (const x of ids) if (valueC(x) > valueC(top) || (valueC(x) === valueC(top) && sealPriceC(x) > sealPriceC(top))) top = x; return sealPriceC(top); }   // SG-FIX 09.11: печать — по самой дорогой своей вещи (wid — id или список id)   // ENCH 10.11: «дорогая» = цена вещи + чертежи до её +N
/** Подходит ли ремкомплект к вещи: буква вещи не старше буквы комплекта. */
export const kitFits = (gid, wid) => { const k = NEW_GOODS[gid], g = sgParse(wid); return !!k && k.type === 'kit' && !!g && GRADES.indexOf(g.L) <= GRADES.indexOf(k.L); };
/** Гравировка: 1–24 символа, буквы/цифры/пробел/.-_'; иначе ''. */
export const engraveClean = (t) => { const s = String(t || '').replace(/[^\p{L}\p{N} .\-_']/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24); return s; };

// ── строки (ключи i18n, пространство sg.*) ──
/** Ключ названия типа: sg.k_<kind>; полное имя: t('sg.name', { kind: t(kindKey), g: 'C7', tier: t('sg.L_C') }). */
export const kindKey = (kind) => 'sg.k_' + kind;
export const letterKey = (L) => 'sg.L_' + L;
export const setKey = (id) => 'sg.set_' + id;
export const partKey = (k) => 'sg.part_' + String(k).replace(/[^a-z0-9]+/gi, '_');
export const goodKey = (gid) => 'sg.g_' + String(gid).slice(3).replace(/-/g, '_');
/** ENCH 10.11: название чертежа — t('sg.bp_name', { L, n }) = «Чертёж улучшения D +4». */
export const bpNameKey = 'sg.bp_name';

// Олег 20.10: Рынок рабов — загон с частоколом у рынка королевских земель (Лабия, Солярия, Понтолас).
// В загоне 8 рабов: Торговец, Торговка и рабочие трёх разрядов (бедный, средний, богатый). Купленный уходит к лорду,
// на его место через SLV_REFILL_MS приходит новый с другим именем. Цена с самого дешёвого 10 000 🪙, Торговец и Торговка — дороже всех.
// Разработчикам (SLV_FREE) бесплатно. Золото списывает клиент (как на рынке), сервер ведёт загоны и кто кого купил.
// Торговец/Торговка на рынке торгуют сами: бюджет (золото), товар (готовый материал) и цены задаёт лорд в «Люди».
// Раз в SLV_TICK_MS: товар торговца лежит лотом на прилавке по цене продажи (выручка — лорду, как обычный лот, op claim),
// на бюджет скупает чужие лоты не дороже цены покупки (через kgMarket op buy, с той же комиссией). Состояние — /data/slaves.json.
import fs from 'fs';
// CE-MER (Дрон 05.11): в режиме CROWN баланс торговца ведёт crown-econ.mjs (S.mer), здесь только чтение/списание через него
let CE = null; import('./crown-econ.mjs').then((m) => { CE = m; }).catch(() => {});
const ceOn = (o) => { try { return !!(CE && CE.merOn(o)); } catch (_) { return false; } };
const bOf = (o, s) => (ceOn(o) ? CE.merBal(s.id) : (s.b || 0));
function payB(o, s, n) {   // торговец платит n за закупку: в CROWN — с его счёта, иначе по-старому из s.b
  n = Math.max(0, Math.floor(Number(n) || 0));
  if (ceOn(o)) { const got = CE.merPay(s.id, n, 'trade'); if (got !== n) console.error('[slaves] CE-MER недоплата', s.id, n, got); s.spent = (s.spent || 0) + got; return got; }
  s.b = Math.max(0, (s.b || 0) - n); s.spent = (s.spent || 0) + n; return n;
}

const SLV_FREE = new Set([]);   // Дрон 03.11: разработчики тоже платят за рабов (было: владелец, Олег, Дрон)
const SLV_PENS = ['bor', 'niva', 'kryazh'];
const SLV_MKTS = ['bor', 'niva', 'kryazh', 'kagun'];
const SLV_GOODS = ['mat:mine', 'mat:saw', 'mat:mill'];
// WH-CRS 30.11 (Дрон: «почему я не могу тис положить в торговый склад»): склад принимает ВСЕ товары рынка — и ресурсы сортов (MKT_CRS server.mjs).
// SLV_GOODS остаётся для торговцев (у них цены только на 3 товара); WH_GOODS — для склада: put/take/lot, вместимость, лоты со склада, скупленное.
const WH_CRS = ['steel', 'bulat', 'mithril', 'oak', 'yew', 'ebony', 'cheese', 'honey', 'spice', 'sheep', 'goat', 'cow', 'deer'].map((k) => 'crs:' + k);
const WH_GOODS = [...SLV_GOODS, ...WH_CRS];
const SLV_REFILL_MS = 20 * 60 * 1000;
const SLV_TICK_MS = 20000;
const SLV_OWN_MAX = 12;
const SLV_FEE = 0.005;   // как MKT_FEE рынка (server.mjs): 0.5% товара у покупателя и 0.5% золота у продавца
// Дрон 07.11 (TW): торговый склад лорда — один на всех его торговцев (на любых материках). Покупается, когда есть хоть один торговец.
// Всё, что торговцы скупают (и что им продают игроки), ложится на склад; на прилавок торговца товар ставится со склада.
// Открывается только у своего торговца на его рынке. 5 уровней: вместимость по весу и цена улучшения — как у склада-квадрата.
const WH_PRICE = 2000000;   // 20 000 CROWN (в тех же единицах, что цены рабов)
const WH_CAP_KG = [10000, 30000, 100000, 300000, 1000000];   // как SQ_CAP_KG клиента
const WH_UP_MS = [50, 150, 450, 1200].map((m) => m * 60000);   // как SQ_UP_MS клиента
const WH_KG = { 'mat:mine': 0.5, 'mat:saw': 0.3, 'mat:mill': 0.15 };   // кг за 1 шт.: RES_KG / MAT_CARRY_K клиента
// WH-CRS: вес сорта — как в сумке клиента (kingdom-world.ts crsKg: слиток = камень 5, доска = дерево 3, еда 1.5, кожа = шкура 4; / MAT_CARRY_K 10)
for (const [k, kg] of Object.entries({ steel: 0.5, bulat: 0.5, mithril: 0.5, oak: 0.3, yew: 0.3, ebony: 0.3, cheese: 0.15, honey: 0.15, spice: 0.15, sheep: 0.4, goat: 0.4, cow: 0.4, deer: 0.4 })) WH_KG['crs:' + k] = kg;
// состав загона: вид, разряд рабочего, вилка цены
const SLV_ROSTER = [
  { k: 'trader', t: 0, p: [700000, 850000] }, { k: 'trader_w', t: 0, p: [650000, 800000] },   // Дрон 05.11: торговцы x10
  { k: 'worker', t: 0, p: [100000, 130000] }, { k: 'worker', t: 0, p: [100000, 130000] },   // Дрон 05.11: рабочие тоже x10
  { k: 'worker', t: 1, p: [180000, 240000] }, { k: 'worker', t: 1, p: [180000, 240000] },
  { k: 'worker', t: 2, p: [300000, 380000] }, { k: 'worker', t: 2, p: [300000, 380000] },
];
const NAMES_M = [['Ганс', 'Hans'], ['Бруно', 'Bruno'], ['Олаф', 'Olaf'], ['Ульрих', 'Ulrich'], ['Тобиас', 'Tobias'], ['Матиас', 'Mathias'], ['Готфрид', 'Gottfried'], ['Лукас', 'Lukas'],
  ['Йорген', 'Jorgen'], ['Бертольд', 'Berthold'], ['Арне', 'Arne'], ['Сигурд', 'Sigurd'], ['Вальтер', 'Walter'], ['Конрад', 'Konrad'], ['Леопольд', 'Leopold'], ['Освальд', 'Oswald'],
  ['Руперт', 'Rupert'], ['Тибальд', 'Tybalt'], ['Эдгар', 'Edgar'], ['Феликс', 'Felix'], ['Гуннар', 'Gunnar'], ['Хальвард', 'Halvard'], ['Мартин', 'Martin'], ['Никлас', 'Niklas']];
const NAMES_F = [['Марта', 'Martha'], ['Грета', 'Greta'], ['Хильда', 'Hilda'], ['Агата', 'Agatha'], ['Брунхильда', 'Brunhild'], ['Ольга', 'Olga'], ['Фрида', 'Frida'], ['Изольда', 'Isolde'],
  ['Розалинда', 'Rosalind'], ['Эльза', 'Elsa'], ['Лотта', 'Lotte'], ['Сигрид', 'Sigrid']];

// Дрон 05.11: о каждой сделке торговца хозяину пишет бот @NewCrownLandsBot (служба пресейла, /world/notify kind trade); адрес и ключ — те же, что у raid.mjs
const NOTIFY_URL = process.env.LANDS_NOTIFY_URL || '', NOTIFY_KEY = process.env['LANDS_NOTIFY_' + 'SECRET'] || '';
function trNotify(owner, s, side, g, n, crownC, m, who) {
  if (!NOTIFY_URL || !NOTIFY_KEY || !s) return;
  const body = { kind: 'trade', to: String(owner), n: s.nm || '', side, g, cnt: n, crown: crownC, m, who: who || '' };
  fetch(NOTIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-world-secret': NOTIFY_KEY },
    body: JSON.stringify(body), signal: AbortSignal.timeout(8000) })
    .then((r) => r.json()).then((j) => console.log('[slaves] tg trade', side, '→', owner, j && j.r)).catch((e) => console.error('[slaves] tg', e && e.message));
}
const whoOf = (id) => { try { return (H && H.nameOf && H.nameOf(id)) || ''; } catch (_) { return ''; } };
// Дрон 06.11: о каждой своей покупке и продаже на рынке игроку пишет бот (kind mkt): side buy|sell, gold — центы CROWN
export function mkNotify(to, side, g, n, crownC, m, who) {
  if (!NOTIFY_URL || !NOTIFY_KEY || !to || !(n > 0)) return;
  const body = { kind: 'mkt', to: String(to), side, g, cnt: n, crown: crownC, m, who: who || '' };
  fetch(NOTIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-world-secret': NOTIFY_KEY },
    body: JSON.stringify(body), signal: AbortSignal.timeout(8000) })
    .then((r) => r.json()).then((j) => console.log('[market] tg', side, '→', to, j && j.r)).catch((e) => console.error('[market] tg', e && e.message));
}
// у торговца купили с прилавка (зовёт kgMarket op buy в server.mjs)
export function trSold(lot, n, crownC, buyer) {
  const s = (S.own[lot.s] || []).find((x) => x.id === lot.tr);
  trNotify(lot.s, s, 'sell', lot.g, n, crownC, lot.m, whoOf(buyer));
}

// CE-MER: выручка с прилавка торговца — на его баланс в CROWN (true), иначе server.mjs кладёт по-старому в owed['tr:<id>']
export function trRevenue(lot, net) {
  try {
    const owner = String(lot.s), s = (S.own[owner] || []).find((x) => x.id === lot.tr);
    if (s && ceOn(owner) && whOf(owner)) return !!CE.merSale('wh' + owner, owner, net, 'sale_tr');   // CE-TWC: есть торговый склад — выручка в его кассу
    return !!(s && ceOn(owner) && CE.merSale(s.id, owner, net, 'sale'));
  } catch (e) { console.error('[slaves] trRevenue', e && e.message); return false; }
}

// CE-TWC (Дрон 11.11): доход лорда с рынка (свои лоты, продажа торговцу) при торговом складе — в кассу склада (S.mer['wh<лорд>'] в crown-econ).
// true — зачислено в кассу; false — склада нет или CROWN выключен, деньги идут по-старому (owed рынка).
export function whIncome(o, n, why) {
  o = String(o);
  try { return !!(whOf(o) && ceOn(o) && CE.merSale('wh' + o, o, n, why || 'mkt')); } catch (e) { console.error('[slaves] whIncome', e && e.message); return false; }
}
let H = null;   // { file, kgMarket, mkt() , dirty() }
// MKT-LOG 28.11: журнал сделок рынка/торговцев (общий с server.mjs): /data/market-ledger.jsonl. Только запись.
function mlog(r) { try { if (H) fs.appendFileSync(H.file.replace(/\/[^/]+$/, '') + '/market-ledger.jsonl', JSON.stringify({ t: Date.now(), ...r }) + '\n'); } catch (_) {} }
export function trStock(lot) { const s = (S.own[lot.s] || []).find((x) => x.id === lot.tr); return s ? ((s.st || {})[lot.g] || 0) : null; }
let S = { pens: {}, own: {}, refill: [], seq: 1, wh: {} };
let dirty = false;
// TW: склад лорда o (null — не куплен); закончилось улучшение — уровень выше
function whOf(o) {
  const w = (S.wh || (S.wh = {}))[o];
  if (w && w.ue && w.ue <= Date.now()) { w.lv = w.ul; delete w.ue; delete w.ul; dirty = true; }
  if (w) whO.set(w, o);
  return w || null;
}
// Дрон 08.11 (TW3): лоты не освобождают вес — все лоты лорда на рынках (и прилавки его торговцев) занимают вес его торгового склада
const whO = new WeakMap();   // склад -> лорд
const lotKg = (o) => { if (!H || o == null) return 0; let a = 0; for (const l of H.mkt().lots) if (l.s === o && WH_KG[l.g] && l.n > 0) a += l.n * WH_KG[l.g]; return a; };
const whKg = (w) => WH_GOODS.reduce((a, g) => a + ((w.st || {})[g] || 0) * WH_KG[g], 0) + lotKg(whO.get(w));
const whCap = (w) => WH_CAP_KG[Math.max(1, Math.min(WH_CAP_KG.length, w.lv || 1)) - 1];
const whRoom = (w, g) => Math.max(0, Math.floor((whCap(w) - whKg(w)) / WH_KG[g] + 1e-6));
const whPub = (w) => ({ lv: w.lv || 1, st: { ...(w.st || {}) }, my: Object.fromEntries(WH_GOODS.map((g) => [g, myN(w, g)]).filter((x) => x[1] > 0)), kg: Math.round(whKg(w)), lk: Math.round(lotKg(whO.get(w))), cap: whCap(w), ...(w.ue ? { ue: w.ue, ul: w.ul } : {}) });   // OWN-SELL: my — своё
function whAdd(w, g, n) { const st = w.st || (w.st = {}); st[g] = (st[g] || 0) + n; if (!(st[g] > 0)) delete st[g]; dirty = true; }
// OWN-SELL (Дрон 24.11): с торговым складом продаётся (лот рынка, прилавок торговца) только СВОЙ товар, скупать можно любой.
// w.my[g] — сколько из st[g] своё (положено из рук), остальное — скупленное (торговцы, продажи торговцам).
// w.tb[g] — скупленное, ушедшее в руки (со склада или купленное на рынке): положенное потом на склад сначала гасит tb и остаётся скупленным.
const myN = (w, g) => Math.max(0, Math.min(Math.floor((w.my || {})[g] || 0), Math.floor((w.st || {})[g] || 0)));
function myAdd(w, g, n) { const my = w.my || (w.my = {}); my[g] = Math.max(0, Math.min((my[g] || 0) + n, (w.st || {})[g] || 0)); if (!(my[g] > 0)) delete my[g]; dirty = true; }
// скупленное в руках потрачено на стройку/переработку — сервер этого не видит, поэтому метка tb живёт TB_MS с последнего пополнения
const TB_MS = 6 * 3600 * 1000;
const tbN = (w, g) => { if (w.tb && w.tbt && Date.now() - w.tbt > TB_MS) { w.tb = {}; dirty = true; } return Math.floor((w.tb || {})[g] || 0); };
function tbAdd(w, g, n) { tbN(w, g); const tb = w.tb || (w.tb = {}); tb[g] = Math.max(0, Math.min((tb[g] || 0) + n, 1e12)); if (!(tb[g] > 0)) delete tb[g]; if (n > 0) w.tbt = Date.now(); dirty = true; }
/** OWN-SELL: лорд со складом купил товар на рынке в руки — это скупленное (server.mjs, ответ op buy). */
// HOME-SELL (Дрон 24.11): купленное на рынке СВОЕГО материка (родной, noob.cont) — тоже своё, его можно выставлять; скупленное на чужих — нет.
const atHome = (o, m) => { try { const h = H && H.homeOf ? String(H.homeOf(String(o)) || '') : ''; return !!h && h === String(m || ''); } catch (_) { return false; } };
export function whBought(o, g, n, m) { const w = whOf(String(o)); if (w && WH_GOODS.includes(g) && n > 0 && !atHome(o, m)) tbAdd(w, g, Math.floor(n)); }   // HOME-SELL: m — рынок покупки
// Дрон 08.11: лоты лорда с торговым складом выставляются со склада (вес остаётся на складе, TW3), снятые возвращаются туда (kgMarket в server.mjs)
export function whHas(o) { return !!whOf(String(o)); }
// Дрон 09.11: размер одного лота со склада зависит от уровня склада (1 ур. 1000 шт., 2 — 2000, 3 — 3000, 4 — 5000, 5 — 10 000)
const WH_LOT_N = [3000, 6000, 9000, 15000, 30000];   // Дрон 09.11: лимиты лота x3
const WH_LOT_K = [1, 1, 3, 5, 10];   // Дрон 09.11: сколько лотов со склада можно держать (на всех рынках): 3 ур. — 3, 4 ур. — 5, 5 ур. — 10
// Дрон 09.11 (2): размер лота — по уровню склада на участке (sl), а не торгового склада; число лотов — по торговому складу
// Дрон 09.11 (4): эти лимиты — для лорда БЕЗ торгового склада (лоты из рук); у торгового склада свои правила, его не трогаем
// Дрон 10.11 (MV-WIPE): лорд переехал на другой материк — товар торгового склада и торговцев пропадает (касса торговцев остаётся)
export function moveWipe(o) {
  o = String(o);
  const w = whOf(o), out = { wh: w ? { ...(w.st || {}) } : null, tr: [] };
  if (w) { w.st = {}; w.my = {}; w.tb = {}; dirty = true; }
  for (const s of (S.own[o] || [])) if (isTr(s) && (Object.keys(s.st || {}).length || s.lg)) { out.tr.push([s.id, { ...(s.st || {}) }]); s.st = {}; delete s.lg; dirty = true; }
  return out;
}
export function whLotCap(o, sl) { const s = Math.max(1, Math.min(WH_LOT_N.length, Math.floor(Number(sl) || 1))); return { sl: s, cap: WH_LOT_N[s - 1], k: WH_LOT_K[s - 1] }; }   // Дрон 09.11 (3): и число лотов — по складу на участке
export function whTakeLot(o, g, n) {   // снять со склада до n шт. под лот, вернуть сколько снято (OWN-SELL: только своё; -1 — на складе только скупленное)
  const w = whOf(String(o));
  if (!w || !WH_GOODS.includes(g)) return 0;
  const k = Math.min(Math.floor(Number(n) || 0), myN(w, g));
  if (k < 1) return Math.floor((w.st || {})[g] || 0) >= 1 ? -1 : 0;
  whAdd(w, g, -k); myAdd(w, g, -k);
  return k;
}
export function whBackLot(o, g, n) {   // снятый лот — обратно на склад (и сверх вместимости: товар и так лежал у лорда)
  const w = whOf(String(o));
  if (!w || !WH_GOODS.includes(g) || !(n > 0)) return false;
  whAdd(w, g, n); myAdd(w, g, n);   // OWN-SELL: лот со склада был своим
  return true;
}
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// Дрон 07.11: имена торговцев не повторяются — ни в загонах, ни у лордов. Свободных имён нет — с номером («Ганс II»).
const ROMAN = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const trNames = () => new Set([...Object.values(S.pens).flat(), ...Object.values(S.own).flat()].filter(isTr).map((s) => String(s.nm || '').toLowerCase()));   // WK-REN 24.11: без учёта регистра
function trName(f, used) {
  const has = (v) => used.has(v.toLowerCase());   // WK-REN 24.11: имена сравниваются без учёта регистра
  const pool = f ? NAMES_F : NAMES_M, free = pool.filter((x) => !has(x[0]));
  if (free.length) return pick(free);
  for (const r of ROMAN) { const x = pool.find((y) => !has(y[0] + ' ' + r)); if (x) return [x[0] + ' ' + r, x[1] + ' ' + r]; }
  const x = pick(pool), n = S.seq; return [x[0] + ' ' + n, x[1] + ' ' + n];
}
function newSlave(pen, r) {
  const f = r.k === 'trader_w';
  let nm;
  if (r.k === 'trader' || f) nm = trName(f, trNames());
  else {
    const used = new Set(Object.values(S.pens).flat().map((s) => s.nm));
    nm = pick(NAMES_M);
    for (let i = 0; i < 12 && used.has(nm[0]); i++) nm = pick(NAMES_M);
  }
  return { id: 's' + (S.seq++), k: r.k, t: r.t, nm: nm[0], ne: nm[1], p: Math.round(rnd(r.p[0], r.p[1]) / 500) * 500, pen };
}
// уже повторившиеся имена: имя остаётся у того, кого купили раньше (в загоне — переименовать первым)
function trDedup() {
  const all = [...Object.values(S.own).flat(), ...Object.values(S.pens).flat()].filter(isTr).sort((a, b) => (a.at || Infinity) - (b.at || Infinity));
  const used = new Set();
  for (const s of all) {
    if (used.has(String(s.nm || '').toLowerCase())) { const was = s.nm, nm = trName(s.k === 'trader_w', used); s.nm = nm[0]; s.ne = nm[1]; dirty = true; console.log('[slaves] rename', s.id, was, '->', s.nm); }
    used.add(String(s.nm || '').toLowerCase());
  }
}
function fill() {
  const now = Date.now();
  for (const pen of SLV_PENS) {
    const have = S.pens[pen] || (S.pens[pen] = []);
    if (have.length) continue;
    for (const r of SLV_ROSTER) have.push(newSlave(pen, r));
    dirty = true;
  }
  S.refill = S.refill.filter((x) => {
    if (x.at > now) return true;
    const r = SLV_ROSTER.find((y) => y.k === x.k && y.t === x.t) || SLV_ROSTER[2];
    (S.pens[x.pen] || (S.pens[x.pen] = [])).push(newSlave(x.pen, r));
    dirty = true;
    return false;
  });
}
const pub = (s) => ({ id: s.id, k: s.k, t: s.t, nm: s.nm, ne: s.ne, p: s.p });
const isTr = (s) => s.k === 'trader' || s.k === 'trader_w';
function ownPub(s, owner) {
  const o = pub(s);
  o.at = s.at; if (s.ws != null) o.ws = s.ws;
  if (s.fw) o.fw = 1;   // Олег 20.10 (2): ещё идёт за лордом, задания — когда придёт на его круг
  if (isTr(s)) o.tr = { m: s.tm || '', b: bOf(owner, s), st: s.st || {}, ps: s.ps || {}, pb: s.pb || {}, spent: s.spent || 0, cash: cashOf(s) };
  return o;
}
// Дрон 05.11: выручка с прилавка торговца лежит у него (kgMarket копит её в owed['tr:<id>']), лорд забирает на рынке торговца
const cashOf = (s) => { const o = H && H.mkt().owed['tr:' + s.id]; return (o && o.g) || 0; };
// Дрон 05.11: для окна рынка — что торговец скупает (цена, сколько шт. потянет бюджет) и что продаёт (цена, сколько есть)
function traders(me) {
  const out = [];
  for (const [o, list] of Object.entries(S.own)) for (const s of list) if (isTr(s) && s.tm) {
    const bp = {}, sp = {}, wh = whOf(o);
    for (const g of SLV_GOODS) {
      const pb = (s.pb || {})[g] || 0, ps = (s.ps || {})[g] || 0, st = (s.st || {})[g] || 0;
      // Дрон 07.11: скупает столько, сколько потянет бюджет И влезет на склад хозяина (склад полон — не скупает, как в sell_to)
      const nb = pb > 0 ? Math.min(Math.floor(bOf(o, s) / pb), wh ? whRoom(wh, g) : Infinity) : 0;
      if (nb >= 1) bp[g] = [pb, nb];
      if (ps > 0 && st > 0) sp[g] = [ps, st];
    }
    out.push({ m: s.tm, id: s.id, k: s.k, nm: s.nm, ne: s.ne, o: s.on || '', bp, sp, ...(o === me ? { me: 1 } : {}) });
  }
  return out;
}

// ── торговец на рынке ──
// st[g] — весь товар торговца (и тот, что лежит лотом на прилавке). Лот — источник правды о проданном: перед любым
// изменением st[g] берётся из лота (syncIn), после — лот выставляется заново (syncOut).
function lotOf(s, g) { return H.mkt().lots.find((l) => l.tr === s.id && l.g === g); }
function syncIn(s) {
  const st = s.st || (s.st = {});
  // TR-DUP 28.11 (Дрон): лот раскуплен целиком и снят с рынка — у торговца этого товара больше нет (иначе syncOut выставлял его снова)
  for (const g of SLV_GOODS) { const l = lotOf(s, g); if (l) { if ((st[g] || 0) !== l.n) mlog({ type: 'sync_in', trader: s.id, g, lot: l.id, trader_before: st[g] || 0, trader_after: l.n, lot_before: l.n, lot_after: l.n }); st[g] = l.n; } else if (s.tm && (st[g] || 0) > 0 && ((s.ps || {})[g] || 0) > 0) { console.log('[slaves] sold_out', s.id, g, st[g]); mlog({ type: 'sold_out', trader: s.id, g, trader_before: st[g], trader_after: 0 }); st[g] = 0; dirty = true; } }
  if (s.lg) for (const g of Object.keys(s.lg)) s.lg[g] = Math.min(s.lg[g] || 0, st[g] || 0);   // скупленное без склада и уже проданное — не переносить
}
function syncOut(owner, s) {
  const mkt = H.mkt(), st = s.st || {}, ps = s.ps || {};
  for (const g of SLV_GOODS) {
    let l = lotOf(s, g);
    const on = s.tm && (st[g] || 0) > 0 && (ps[g] || 0) > 0;
    if (!on) { if (l) { mlog({ type: 'delist', lot: l.id, m: l.m, g, qty: l.n, seller: owner, trader: s.id, lot_before: l.n, lot_after: 0, trader_before: st[g] || 0, trader_after: st[g] || 0, src: 'trader_off' }); mkt.lots = mkt.lots.filter((x) => x !== l); } continue; }
    if (l && l.m !== s.tm) { mlog({ type: 'delist', lot: l.id, m: l.m, g, qty: l.n, seller: owner, trader: s.id, lot_before: l.n, lot_after: 0, trader_before: st[g] || 0, trader_after: st[g] || 0, src: 'trader_moved' }); mkt.lots = mkt.lots.filter((x) => x !== l); l = null; }
    const nm = (s.nm + ' · ' + (s.on || 'Лорд')).slice(0, 24);
    if (!l) { const nl = { id: 'l' + (mkt.seq++), m: s.tm, s: owner, nm, g, n: st[g], p: ps[g], ts: Date.now(), tr: s.id }; mkt.lots.push(nl); mlog({ type: 'list', lot: nl.id, m: s.tm, g, qty: st[g], price: ps[g], seller: owner, trader: s.id, lot_before: 0, lot_after: st[g], trader_before: st[g], trader_after: st[g], src: 'trader' }); }
    else { if (l.n !== st[g] || l.p !== ps[g]) mlog({ type: 'restock', lot: l.id, m: l.m, g, qty: st[g] - l.n, price: ps[g], price_before: l.p, seller: owner, trader: s.id, lot_before: l.n, lot_after: st[g], trader_before: l.n, trader_after: st[g] }); l.n = st[g]; l.p = ps[g]; l.nm = nm; }
  }
  for (const g of Object.keys(st)) if (!(st[g] > 0)) delete st[g];
  H.dirty();
}
// Дрон 07.11: что торговец скупил без склада (s.lg — сколько шт. из его товара), при складе переезжает туда, сколько влезает;
// остальное лежит у торговца (и на прилавке) и доезжает на следующих тиках, когда на складе освободится место.
function lgAdd(s, g, n) { if (n > 0) { const lg = s.lg || (s.lg = {}); lg[g] = (lg[g] || 0) + n; } }
function whDrain(owner, s, wh) {
  const lg = s.lg, st = s.st || (s.st = {});
  let moved = false;
  for (const g of Object.keys(lg)) {
    lg[g] = Math.min(lg[g] || 0, st[g] || 0);   // проданное с прилавка или забранное лордом уже не переносим
    const k = WH_GOODS.includes(g) ? Math.min(lg[g], whRoom(wh, g)) : 0;
    if (k > 0) { st[g] -= k; lg[g] -= k; whAdd(wh, g, k); if (atHome(owner, s.tm)) myAdd(wh, g, k); moved = true; console.log('[slaves] wh_drain', owner, s.id, g, k, 'left', lg[g]); }
    if (!(lg[g] > 0)) delete lg[g];
  }
  if (!Object.keys(lg).length) delete s.lg;
  dirty = true;
  return moved;
}
function trTick() {
  fill();
  const mkt = H.mkt();
  for (const [owner, list] of Object.entries(S.own)) for (const s of list) {
    if (isTr(s) && !s.fw && s.lg && whOf(owner)) { syncIn(s); if (whDrain(owner, s, whOf(owner))) syncOut(owner, s); }
    if (!isTr(s) || !s.tm || s.fw) continue;
    syncIn(s);
    const pb = s.pb || {}, wh = whOf(owner);   // TW: есть торговый склад — скупленное ложится туда (до вместимости)
    for (const g of SLV_GOODS) {
      const max = pb[g] || 0;
      if (!(max > 0) || !(bOf(owner, s) > 0)) continue;
      const cand = mkt.lots.filter((l) => l.m === s.tm && l.g === g && l.s !== owner && !l.tr && l.p <= max && l.n > 0).sort((a, b) => a.p - b.p);
      for (const l of cand) {
        const n = Math.min(l.n, Math.floor(bOf(owner, s) / l.p), wh ? whRoom(wh, g) : Infinity);
        if (n < 1) break;
        const d = H.kgMarket(owner, { op: 'buy', m: s.tm, lot: l.id, n });
        if (!d || !d.ok) continue;
        const st0 = wh ? ((wh.st || {})[g] || 0) : ((s.st || {})[g] || 0);   // MKT-LOG
        payB(owner, s, Number(d.cost) || 0);
        if (wh) { whAdd(wh, g, Number(d.n) || 0); if (atHome(owner, s.tm)) myAdd(wh, g, Number(d.n) || 0); }   // HOME-SELL: скуплено на своём материке — своё
        else { (s.st || (s.st = {}))[g] = ((s.st || {})[g] || 0) + (Number(d.n) || 0); lgAdd(s, g, Number(d.n) || 0); }
        dirty = true;
        console.log('[slaves] trader', owner, s.id, 'bought', g, d.n, 'for', d.cost);
        mlog({ type: 'trader_buy', lot: l.id, m: s.tm, g, qty: Number(d.n) || 0, cost: Number(d.cost) || 0, buyer: owner, trader: s.id, seller: l.s, trader_before: st0, trader_after: st0 + (Number(d.n) || 0), dest: wh ? 'wh' : 'trader' });
        trNotify(owner, s, 'buy', g, Number(d.n) || 0, Number(d.cost) || 0, s.tm, l.nm);
      }
    }
    syncOut(owner, s);
  }
}

function save() {
  if (!dirty || !H) return;
  try { fs.writeFileSync(H.file + '.tmp', JSON.stringify(S)); fs.renameSync(H.file + '.tmp', H.file); dirty = false; } catch (e) { console.error('[slaves] save', e && e.message); }
}

// BRAIN-0 E6/E7 (07.12.2026, «Всё в мозгу», №6–7): товар «из рук» сервер не видит (сумку считает телефон), поэтому склад и торговец берут его на слово.
// До серверного склада (BRAIN-2): журнал slaves-hands.jsonl (кто, что, сколько, взято/отказано) и суточный потолок HANDS_DAY штук на игрока
// (положить на склад и отдать торговцу вместе; крупнейший склад в игре за всё время — 63 000 шт.). Сверх потолка на склад не берётся
// (остаток возвращается в руки), торговцу не даётся (ноша возвращается в руки). Отказ — handscap.
const HANDS_DAY = 1000000;
function handsRec(id) {
  const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);   // сутки по Москве
  if (!S.hands || typeof S.hands !== 'object') S.hands = {};
  const h = S.hands[id] || (S.hands[id] = { k: day, n: 0 });
  if (h.k !== day) { h.k = day; h.n = 0; }
  return h;
}
function handsLog(id, op, g, n, more) { try { fs.appendFileSync(H.file.replace(/[^/]+$/, '') + 'slaves-hands.jsonl', JSON.stringify({ t: Date.now(), id: String(id), op, g, n, ...(more || {}) }) + '\n'); } catch (_) {} }
export function initSlaves(h) {
  H = h;
  try { S = { ...S, ...JSON.parse(fs.readFileSync(h.file, 'utf8')) }; } catch (_) {}
  if (!S.wh || typeof S.wh !== 'object') S.wh = {};   // TW
  // OWN-SELL (Дрон 24.11): товар, что уже лежит на торговых складах, считается своим (один раз); дальше скупленное идёт без отметки
  // OLD-STOCK (Дрон 24.11: «продавать ресурсы других материков со склада нельзя»): откуда старый товар — неизвестно, своим его не считаем (снять отметку v1, один раз)
  if ((S.myv || 0) < 2) { for (const w of Object.values(S.wh)) if (w) w.my = {}; S.myv = 2; dirty = true; }
  // Дрон 07.11: весь товар, что лежит у торговцев до этой правки, скуплен без склада — отметить его к переезду на склад (один раз)
  if (!S.lgv) { for (const l of Object.values(S.own)) for (const s of l) if (isTr(s) && s.st) for (const [g, n] of Object.entries(s.st)) lgAdd(s, g, n); S.lgv = 1; dirty = true; }
  trDedup();
  // Дрон 05.11: цена торговцев x10 — уже выставленные в загонах по старой цене поднять
  for (const l of Object.values(S.pens || {})) for (const s of l) if (isTr(s) && s.p < 300000) { s.p *= 10; dirty = true; }
    else if (s.k === 'worker' && s.p < 50000) { s.p *= 10; dirty = true; }   // Дрон 05.11: и рабочих x10
  fill();
  setInterval(save, 2000);
  setInterval(() => { try { trTick(); } catch (e) { console.error('[slaves] tick', e && e.stack); } }, SLV_TICK_MS);
}

const int = (v, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 0 && n <= max ? n : -1; };
const clean = (v) => Array.from(String(v || '').replace(/[\u0000-\u001f<>]/g, ' ').trim()).slice(0, 16).join('');

/** Тело { id, op, pen, sid, m, g, n, ps, pb, nm }. */
export function kgSlaves(id, d) {
  id = String(id);
  fill();
  const op = String(d.op || ''), free = SLV_FREE.has(id);
  const mine = S.own[id] || [];
  const view = () => { const w = whOf(id); return { ok: true, free, pens: Object.fromEntries(SLV_PENS.map((p) => [p, (S.pens[p] || []).map(pub)])), own: (S.own[id] || mine).map((x) => ownPub(x, id)), trs: traders(id), wh: w ? { ...whPub(w), ...(ceOn(id) ? { c: CE.merBal('wh' + id) } : {}) } : null, whp: WH_PRICE };   /* CE-TWC: c — касса склада */ };   // TW: wh — торговый склад, whp — его цена
  // TW: торговый склад открыт только у своего торговца на его рынке (d.at — рынок, где стоит лорд)
  const whAt = () => { const m = String(d.at || ''); return !!m && mine.some((x) => isTr(x) && !x.fw && x.tm === m); };
  const okG = (g) => WH_GOODS.includes(g);
  if (op === 'wh_put' || op === 'wh_take' || op === 'wh_lot' || op === 'wh_up') {
    const w = whOf(id), g = String(d.g || ''), n = Math.floor(Number(d.n) || 0);
    const back = op === 'wh_put' && n > 0 ? { back: Math.min(n, 1e6) } : {};   // положить не вышло — клиент вернёт ношу в руки
    if (!w) return { ...view(), ok: false, err: 'nowh', ...back };
    if (op !== 'wh_lot' && !whAt()) return { ...view(), ok: false, err: 'whfar', ...back };   // Дрон 07.11: прилавок со склада ставится из любого места (вкладка «Рынок» веера)
    // ключ повтора rk: запрос повторили после обрыва связи — товар второй раз не двигается, ответ тот же
    const rk = op === 'wh_up' ? '' : String(d.k || '').slice(0, 40);
    if (rk && w.ks && w.ks[rk]) return { ...view(), ...w.ks[rk], dup: 1 };
    const done = (o) => { if (rk) { const ks = w.ks || (w.ks = {}); ks[rk] = o; const a = Object.keys(ks); if (a.length > 30) delete ks[a[0]]; dirty = true; } return { ...view(), ...o }; };
    if (op === 'wh_up') {   // клиент сначала спрашивает (dry), потом платит и подтверждает с ключом повтора k
      const k = String(d.k || '').slice(0, 40);
      if (k && w.uk === k) return { ...view(), dup: 1 };
      if ((w.lv || 1) >= WH_CAP_KG.length) return { ...view(), ok: false, err: 'whmax' };
      if (w.ue) return { ...view(), ok: false, err: 'whbusy' };
      if (d.dry) return { ...view(), up: w.lv || 1 };
      if (!k) return { ...view(), ok: false, err: 'bad' };
      w.ul = (w.lv || 1) + 1; w.ue = Date.now() + WH_UP_MS[(w.lv || 1) - 1]; w.uk = k; dirty = true;
      console.log('[slaves] wh_up', id, w.ul);
      return view();
    }
    if (!okG(g) || !(n >= 1 && n <= 1e9) && !(op === 'wh_lot' && n <= -1 && n >= -1e9)) return { ...view(), ok: false, err: 'bad', ...back };
    if (op === 'wh_put') {   // из рук на склад (клиент уже снял ношу), что не влезло — back
      const k0 = Math.min(n, 1e6, whRoom(w, g)), hh = handsRec(id), k = Math.min(k0, Math.max(0, HANDS_DAY - hh.n));   // BRAIN-0 E6: суточный потолок «из рук» + журнал
      handsLog(id, 'wh_put', g, k0, { took: k, cap: k < k0 ? 1 : 0 });
      if (k < 1) { if (k0 < 1) return { ...view(), ok: false, err: 'whfull', back: Math.min(n, 1e6) }; dirty = true; return { ...view(), ok: false, err: 'handscap', back: Math.min(n, 1e6) }; }
      hh.n += k; dirty = true;
      const kb = Math.min(k, tbN(w, g));   // OWN-SELL: скупленное из рук остаётся скупленным
      whAdd(w, g, k); tbAdd(w, g, -kb); myAdd(w, g, k - kb);
      console.log('[slaves] wh_put', id, g, k, 'bought', kb);
      return done({ g, n: k, back: Math.min(n, 1e6) - k, ...(kb ? { nb: kb } : {}) });
    }
    if (op === 'wh_take') {   // со склада в руки (n — сколько влезет в руки)
      const k = Math.min(n, (w.st || {})[g] || 0);
      const kb = Math.max(0, Math.min(k, Math.floor((w.st || {})[g] || 0) - myN(w, g)));   // OWN-SELL: сначала берётся скупленное
      if (k > 0) { whAdd(w, g, -k); myAdd(w, g, -(k - kb)); tbAdd(w, g, kb); }
      console.log('[slaves] wh_take', id, g, k, 'bought', kb);
      return done({ g, n: k });
    }
    // wh_lot: n > 0 — со склада на прилавок своего торговца здесь (sid), n < 0 — с прилавка обратно на склад
    const s = mine.find((x) => x.id === String(d.sid || ''));
    if (!s || !isTr(s) || s.fw || !s.tm) return { ...view(), ok: false, err: 'whfar' };
    if (!SLV_GOODS.includes(g)) return { ...view(), ok: false, err: 'bad' };   // WH-CRS: на прилавок — только товары торговца (сорта только лежат на складе и идут в лот рынка)
    syncIn(s);
    const st = s.st || (s.st = {});
    const k = n > 0 ? Math.min(n, myN(w, g)) : Math.min(-n, st[g] || 0);   // OWN-SELL: на прилавок — только своё
    if (n > 0 && k < 1 && ((w.st || {})[g] || 0) >= 1) return { ...view(), ok: false, err: 'whmy' };
    if (k > 0 && n > 0) { whAdd(w, g, -k); myAdd(w, g, -k); st[g] = (st[g] || 0) + k; }
    else if (k > 0) { const kb = Math.min(k, Math.floor((s.lg || {})[g] || 0)); if (kb) s.lg[g] -= kb; st[g] -= k; whAdd(w, g, k); myAdd(w, g, atHome(id, s.tm) ? k : k - kb); }   // вернуть можно и сверх вместимости: товар и так лежал у лорда
    dirty = true;
    syncOut(id, s);
    console.log('[slaves] wh_lot', id, s.id, g, n > 0 ? k : -k);
    return done({ g, n: k });
  }
  if (op === 'view') {
    if (d.nm) { const nm = clean(d.nm); for (const s of mine) if (s.on !== nm) { s.on = nm; dirty = true; } }
    return view();
  }
  if (op === 'buy' && String(d.pen || '') === 'wh') {   // TW: купить торговый склад (оплата — как у раба: CE списывает cost, не вышло — undo)
    if (whOf(id)) return { ...view(), ok: false, err: 'whhave' };
    if (!mine.some((x) => isTr(x) && !x.fw)) return { ...view(), ok: false, err: 'notr' };
    S.wh[id] = { lv: 1, st: {}, at: Date.now() };
    dirty = true;
    console.log('[slaves] wh_buy', id, free ? 'free' : WH_PRICE);
    return { ...view(), s: { id: 'wh' }, cost: free ? 0 : WH_PRICE };
  }
  if (op === 'buy') {
    const pen = String(d.pen || ''), list = S.pens[pen];
    const s = list && list.find((x) => x.id === String(d.sid || ''));
    if (!s) return { ...view(), ok: false, err: 'gone' };
    if (mine.length >= SLV_OWN_MAX) return { ...view(), ok: false, err: 'max' };
    S.pens[pen] = list.filter((x) => x !== s);
    S.refill.push({ pen, k: s.k, t: s.t, at: Date.now() + SLV_REFILL_MS });
    const own = { ...s, at: Date.now(), paid: free ? 0 : s.p, on: clean(d.nm) || 'Лорд', fw: 1 };
    delete own.pen;
    (S.own[id] = mine).push(own);
    dirty = true;
    console.log('[slaves] buy', id, pen, s.id, s.k, s.t, s.nm, free ? 'free' : s.p);
    return { ...view(), s: ownPub(own, id), cost: free ? 0 : s.p };
  }
  // Олег 20.10: покупка не оплатилась на клиенте (кошель успел опустеть) — раб возвращается в загон
  if (op === 'undo' && String(d.pen || '') === 'wh') {   // TW: склад не оплатился — убрать (только свежий и пустой)
    const w = whOf(id);
    if (w && Date.now() - (w.at || 0) < 60000 && !Object.keys(w.st || {}).length && !(ceOn(id) && CE.merBal('wh' + id) > 0)) {   // CE-TWC: и касса пуста
      delete S.wh[id]; dirty = true; console.log('[slaves] wh_undo', id); }
    return view();
  }
  if (op === 'undo') {
    const s = mine.find((x) => x.id === String(d.sid || ''));
    if (!s || Date.now() - (s.at || 0) > 60000) return { ...view(), ok: false, err: 'bad' };
    if (ceOn(id) && CE.merBal(s.id) > 0) return { ...view(), ok: false, err: 'holds' };   // CE-MER: на балансе торговца деньги — сначала забрать
    S.own[id] = mine.filter((x) => x !== s);
    const pen = SLV_PENS.includes(String(d.pen || '')) ? String(d.pen) : SLV_PENS[0];
    S.refill = S.refill.filter((x) => !(x.pen === pen && x.k === s.k && x.t === s.t && x.at > Date.now() + SLV_REFILL_MS - 61000));
    (S.pens[pen] || (S.pens[pen] = [])).push({ id: s.id, k: s.k, t: s.t, nm: s.nm, ne: s.ne, p: s.p, pen });
    dirty = true;
    return view();
  }
  // Дрон 04.11: лорд уволил работника на месте n — раб с этого места уходит совсем, места выше сдвигаются вниз
  if (op === 'fire') {
    const n = int(d.n, 15);
    if (n < 0) return { ...view(), ok: false, err: 'bad' };
    const gone = mine.filter((x) => x.k === 'worker' && x.ws === n);
    if (gone.length) { S.own[id] = mine.filter((x) => !gone.includes(x)); console.log('[slaves] fire', id, n, gone.map((x) => x.id).join(',')); }
    for (const x of S.own[id] || []) if (x.k === 'worker' && x.ws != null && x.ws > n) x.ws--;
    dirty = true;
    return { ...view(), own: (S.own[id] || []).map((x) => ownPub(x, id)) };
  }
  // Дрон 05.11: игрок у рынка продаёт ношу чужому торговцу по его цене скупки, из бюджета торговца (клиент уже снял ношу,
  // остаток back вернёт в руки). Как покупка лота торговцем: та же комиссия, деньги — продавцу в выручку рынка (op claim).
  if (op === 'sell_to') {
    const sid = String(d.sid || ''), g = String(d.g || ''), m = String(d.at || '');
    let s = null, owner = '';
    for (const [o, list] of Object.entries(S.own)) { const x = list.find((y) => y.id === sid); if (x) { s = x; owner = o; break; } }
    const want = Math.floor(Number(d.n) || 0);
    if (!s || !isTr(s) || s.fw || !SLV_GOODS.includes(g) || !(want >= 1 && want <= 1e6)) return { ...view(), ok: false, err: 'bad' };
    // BRAIN-0 E7 (07.12.2026): продажа «из рук» чужому торговцу выключена — сервер не видит ношу, бюджет чужого торговца перекачивался за несуществующий товар.
    // Открыть с серверным складом (BRAIN-2). Ноша остаётся у игрока (клиент возвращает её в руки), кнопка в рынке скрыта.
    handsLog(id, 'sell_to', g, want, { sid, off: 1 });
    return { ...view(), ok: false, err: 'sell_off', back: want };
    if (owner === id) return { ...view(), ok: false, err: 'own' };
    if (!s.tm || s.tm !== m) return { ...view(), ok: false, err: 'far' };
    const pb = (s.pb || {})[g] || 0, wh = whOf(owner);   // TW: проданное торговцу ложится на торговый склад его хозяина
    const n = pb > 0 ? Math.min(want, Math.floor(bOf(owner, s) / pb), wh ? whRoom(wh, g) : Infinity) : 0;
    if (n < 1) return { ...view(), ok: false, err: 'nobuy', back: want };
    syncIn(s);
    const cost = n * pb, fn = Math.round(n * SLV_FEE), fg = Math.round(cost * SLV_FEE), mkt = H.mkt();
    payB(owner, s, cost);
    if (wh) { whAdd(wh, g, n - fn); if (atHome(owner, s.tm)) myAdd(wh, g, n - fn); }   // HOME-SELL
    else { (s.st || (s.st = {}))[g] = ((s.st || {})[g] || 0) + n - fn; lgAdd(s, g, n - fn); }
    const toWh = whIncome(id, cost - fg, 'sell_to');   // CE-TWC: у продавца торговый склад — деньги в его кассу
    if (!toWh) { const o = mkt.owed[id] || (mkt.owed[id] = { g: 0, sold: [] });
    o.g += cost - fg; o.sold.push([g, n, cost - fg]); if (o.sold.length > 20) o.sold = o.sold.slice(-20); }
    const fee = mkt.fee || (mkt.fee = { g: 0 }); fee.g += fg; if (fn) fee[g] = (fee[g] || 0) + fn;
    dirty = true;
    syncOut(owner, s);
    console.log('[slaves] sell_to', id, '->', owner, s.id, g, n, 'for', cost, 'fee', fn, fg);
    trNotify(owner, s, 'buy', g, n - fn, cost, m, whoOf(id));
    mkNotify(id, 'sell', g, n, cost - fg, m, s.nm || whoOf(owner));   // Дрон 06.11: и продавцу — о продаже торговцу
    return { ...view(), g, n, back: want - n, cost: cost - fg, ...(toWh ? { wc: 1 } : {}) };
  }
  const s = mine.find((x) => x.id === String(d.sid || ''));
  if (!s) return { ...view(), ok: false, err: 'bad' };
  // Олег 20.10 (2): купленный идёт за лордом; пришёл на круг его земли (решает клиент) — можно давать задания
  if (op === 'arrive') { if (s.fw) { delete s.fw; dirty = true; } return view(); }
  // WK-REN 24.11 (Дрон): переименовать своего раба. Рабочему — любое имя; имена торговцев не повторяются ни у кого (загоны и все лорды).
  if (op === 'ren') {
    const nm = clean(d.nm).replace(/\s+/g, ' ');
    if (Array.from(nm).length < 2) return { ...view(), ok: false, err: 'name' };
    if (isTr(s)) {
      const k = nm.toLowerCase();
      const taken = [...Object.values(S.pens).flat(), ...Object.values(S.own).flat()].some((x) => x !== s && isTr(x) && (String(x.nm || '').toLowerCase() === k || String(x.ne || '').toLowerCase() === k));
      if (taken) return { ...view(), ok: false, err: 'taken' };
    }
    if (s.nm !== nm || s.ne !== nm) { s.nm = nm; s.ne = nm; dirty = true; console.log('[slaves] ren', id, s.id, s.k, nm); }
    return view();
  }
  if (s.fw) return { ...view(), ok: false, err: 'follow' };
  if (op === 'work') {   // рабочий встаёт на место работника лорда (номер места знает клиент)
    if (s.k !== 'worker') return { ...view(), ok: false, err: 'bad' };
    const n = int(d.n, 15);
    if (n < 0) return { ...view(), ok: false, err: 'bad' };
    s.ws = n; dirty = true;
    return view();
  }
  if (!isTr(s)) return { ...view(), ok: false, err: 'bad' };
  syncIn(s);
  let out = {};
  // Дрон 05.11: товар и деньги торговца лежат на его рынке — отдать и забрать можно, только стоя на этом рынке (d.at — рынок лорда).
  // Снятый с рынка торговец ничего не держит: снять или перевести на другой материк — только когда товар и выручка забраны.
  const here = !!s.tm && String(d.at || '') === s.tm;
  const holds = () => Object.values(s.st || {}).some((v) => v > 0) || cashOf(s) > 0;
  if (op === 'tr_m') {   // назначить на рынок ('' — снять с рынка, товар остаётся у торговца)
    const m = String(d.m || '');
    if (m && !SLV_MKTS.includes(m)) return { ...view(), ok: false, err: 'bad' };
    if (s.tm && m !== s.tm && holds()) return { ...view(), ok: false, err: 'holds' };
    s.tm = m;
  } else if (op === 'tr_b') {   // бюджет: n > 0 — дать (клиент уже снял с кошеля), n < 0 — забрать в кошель
    const n = Math.floor(Number(d.n) || 0);
    if (s.tm && !here) return { ...view(), ok: false, err: 'far' };
    if (n > 0) { if (n > 1e9 || !s.tm) return { ...view(), ok: false, err: 'bad' }; s.b = (s.b || 0) + n; }
    else { const g = Math.min(s.b || 0, -n); s.b = (s.b || 0) - g; out = { g }; }
  } else if (op === 'tr_cash') {   // выручка с прилавка — в выручку рынка лорда (её зачисляет обычный op claim рынка)
    if (s.tm && !here) return { ...view(), ok: false, err: 'far' };
    const mkt = H.mkt(), c = mkt.owed['tr:' + s.id];
    if (c && c.g > 0) {
      const o = mkt.owed[id] || (mkt.owed[id] = { g: 0, sold: [] });
      o.g += c.g; o.sold = o.sold.concat(c.sold || []).slice(-20);
      out = { g: c.g };
      console.log('[slaves] tr_cash', id, s.id, c.g);
    }
    delete mkt.owed['tr:' + s.id];
  } else if (op === 'tr_g') {   // товар: n > 0 — отдать торговцу (клиент снял с рук), n < 0 — забрать в руки
    const g = String(d.g || ''), n = Math.floor(Number(d.n) || 0);
    if (!SLV_GOODS.includes(g) || !n || Math.abs(n) > 1e6) return { ...view(), ok: false, err: 'bad' };
    if (s.tm ? !here : n > 0) return { ...view(), ok: false, err: 'far' };
    const st = s.st || (s.st = {}), wh = whOf(id);
    if (n > 0 && wh && tbN(wh, g) > 0) return { ...view(), ok: false, err: 'whmy' };   // OWN-SELL: в руках скупленное — торговцу не отдать
    if (n > 0) { const hh = handsRec(id); if (hh.n + n > HANDS_DAY) { handsLog(id, 'tr_g', g, n, { took: 0, cap: 1 }); return { ...view(), ok: false, err: 'handscap' }; } hh.n += n; handsLog(id, 'tr_g', g, n, { took: n }); st[g] = (st[g] || 0) + n; }   // BRAIN-0 E7: «из рук» торговцу — журнал и суточный потолок
    else { const k = Math.min(st[g] || 0, -n), kb = Math.min(k, Math.floor((s.lg || {})[g] || 0)); st[g] = (st[g] || 0) - k; if (kb) { s.lg[g] -= kb; if (wh && !atHome(id, s.tm)) tbAdd(wh, g, kb); } out = { g, n: k }; }
  } else if (op === 'tr_p') {   // цены за 1 шт.: ps — продаёт, pb — покупает не дороже (0 — не продаёт / не покупает)
    const g = String(d.g || ''), ps = int(d.ps, 1000000), pb = int(d.pb, 1000000);
    if (!SLV_GOODS.includes(g) || ps < 0 || pb < 0) return { ...view(), ok: false, err: 'bad' };
    (s.ps || (s.ps = {}))[g] = ps; (s.pb || (s.pb = {}))[g] = pb;
    console.log('[slaves] tr_p', id, s.id, g, 'pb', pb, 'ps', ps);   // Дрон 05.11 (3): видеть, дошли ли цены
  } else return { ...view(), ok: false, err: 'bad' };
  dirty = true;
  syncOut(id, s);
  return { ...view(), ...out };
}

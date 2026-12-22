// Олег 19.10: рынок под шатром на каждом материке. Шатры, упор в прилавок и вопрос «Выставить на рынок?» у прилавка —
// kingdom-world.ts (buildMarkets / marketHere / marketCarry). Здесь окно рынка: лоты с ценой («Купить»), свои лоты («Снять»),
// выставить ношу из рук по своей цене. Сервер: POST /kingdoms/market (mp-server/server.mjs, kgMarket). Выручка продавцу
// приходит на баланс сама (op claim раз в минуту). Рынок работает днём над шатром (как работники), ночью закрыт.
import { ceP, ceGold, ceToR } from './crown-econ';   // CE-PEG: суммы между игроками — реальные центы
import type { KingdomWorld } from './kingdom-world';
import { t, currentLang } from './i18n';
import { slaveAct, whMktHtml, whBtnOk, whGoods, whMy, whRefresh } from './slave-market';   // Дрон 05.11 (6); (7): управление торговцами перенесено во вкладку «Рынок» веера
import { craftResGet, craftResGive, craftResTake, craftWhGet, craftWhGive, craftWhTake } from './craft';   // MKT-CRS 24.11   // BAG-CRS-CAP 28.11: craftWhGive
import { lawTake, lawTakeAll } from './res-law';   // RESLAW: товар из сумки в лот — по закону ресурсов

interface Ctx { overlay: () => HTMLElement | null; world: () => KingdomWorld | null; toast: (m: string, good?: boolean) => void; api: () => string; user: () => { id: string; name: string } }
interface Lot { id: string; s: number; nm: string; g: string; n: number; p: number; tr?: number; w?: number }
// Дрон 05.11: торговцы лордов на этом рынке — что скупают (цена, сколько потянет бюджет) и что продают (slaves.mjs traders)
interface Tr { m: string; id: string; k: string; nm: string; ne: string; o: string; bp?: Record<string, [number, number]>; sp?: Record<string, [number, number]>; me?: number }
let trs: Tr[] = [];
const L = (ru: string, en: string): string => (currentLang() === 'ru' ? ru : en);
const TR_SELL_ON: boolean = false;   // BRAIN-0 E7 (07.12.2026, «Всё в мозгу»): продажа ноши «из рук» чужому торговцу выключена — сервер не видит ношу, бюджет торговца перекачивался за несуществующий товар. Вернуть с серверным складом (BRAIN-2)
async function slv(body: Record<string, unknown>): Promise<any> {
  const u = C?.user();
  if (!C || !u?.id) return null;
  try {
    const r = await fetch(`${C.api()}/kingdoms/slaves`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: u.id, ...body }) });
    const d = await r.json();
    if (d && Array.isArray(d.trs)) trs = d.trs;
    return d;
  } catch { return null; }
}

let trT = 0;
let C: Ctx | null = null, el: HTMLElement | null = null, btn: HTMLButtonElement | null = null, whBtn: HTMLButtonElement | null = null;   // Дрон 07.11 (TW2)
let mode: '' | 'list' | 'sell' = '', lots: Lot[] = [], mk = '', busy = false, timers: number[] = [];
let lastHtml = '', minH = 0;   // Дрон 09.11: «окно рынка прыгает» — фон не трогает окно без изменений, прокрутка и высота держатся
let lotsOk = false;   // Дрон 06.11: лоты с сервера получены (на слабой связи первый запрос мог не дойти — не писать «товара нет»)
const loadLots = (): Promise<void> => call({ op: 'view', m: mk }).then((d) => { if (d?.ok && Array.isArray(d.lots)) { lots = d.lots; lotsOk = true; } else if (!lotsOk) trT = Date.now() - 12000; });
// Олег 26.10: сортировка лотов — по цене за 1 (повторное нажатие меняет направление) или новые сверху (id лота растёт: 'l' + seq)
let sortBy: 'price' | 'new' = 'price', priceDir = 1;
const lotNo = (l: Lot): number => Number(l.id.slice(1)) || 0;
const sortLots = (a: Lot[]): Lot[] => [...a].sort((x, y) => sortBy === 'new' ? lotNo(y) - lotNo(x) : (x.p - y.p) * priceDir || lotNo(y) - lotNo(x));

// Дрон 08.11: с торговым складом лоты выставляются со склада (сервер снимает товар со склада, вес лота остаётся на складе — TW3),
// Дрон 09.11 (4): без торгового склада лоты из рук, их размер и число — по складу на участке; у торгового склада свои правила (без этих лимитов)
const WH_LOT_N = [3000, 6000, 9000, 15000, 30000];   // Дрон 09.11 (x3): лот со склада по уровню склада (server: slaves.mjs WH_LOT_N)
const sqLv = (): number => Math.max(1, C?.world()?.sqLevel() || 1);   // Дрон 09.11 (2): размер лота — по складу на участке, не по торговому
const NOWH_N = (): number => WH_LOT_N[Math.min(WH_LOT_N.length, sqLv()) - 1]!;
const WH_LOT_K = [1, 1, 3, 5, 10];   // Дрон 09.11: 3 ур. — 3, 4 ур. — 5, 5 ур. — 10; лотов со склада по уровню склада, на всех рынках (server: slaves.mjs WH_LOT_K)
const NOWH_K = (): number => WH_LOT_K[Math.min(WH_LOT_K.length, sqLv()) - 1]!;   // Дрон 09.11 (3): число лотов — по складу на участке
const GOODS = ['mat:mine', 'mat:saw', 'mat:mill'];
const G_NM: Record<string, [string, string]> = { 'mat:mine': ['Металл', 'Metal'], 'mat:saw': ['Доски', 'Planks'], 'mat:mill': ['Готовая еда', 'Food'], wood: ['Брёвна', 'Logs'], ore: ['Руда', 'Ore'], food: ['Еда', 'Food'] };   // MKT-CV
// MKT-CRS (Дрон 24.11: «на рынке будет продаваться всё переработанное, 4 вида каждого ресурса»): сорта I…IV по строкам —
// металл / сталь / серебро / золото, доски / дуб / тис / бакаут, еда / сыр / мёд / пряности, четыре кожи. Сорт I — прежние mat:* (из рук/склада),
// II…IV и кожа — ресурсы сортов из сумки (craftSt().rs, плюс склад участка wr): выставляются из сумки, купленное и снятое — в сумку.
const CRS: Record<string, [string, string, string]> = {
  steel: ['⛓️', 'Сталь', 'Steel'], bulat: ['🥈', 'Серебро', 'Silver'], mithril: ['🥇', 'Золото (слитки)', 'Gold ingots'],
  oak: ['🪵', 'Дуб', 'Oak'], yew: ['🎋', 'Тис', 'Yew'], ebony: ['🌳', 'Бакаут', 'Lignum vitae'],
  cheese: ['🧀', 'Сыр', 'Cheese'], honey: ['🍯', 'Мёд', 'Honey'], spice: ['🌶️', 'Пряности', 'Spices'],
  sheep: ['🟫', 'Кожа', 'Leather'], goat: ['🟧', 'Дублёная кожа', 'Tanned leather'], cow: ['🟥', 'Прессованная кожа', 'Pressed leather'], deer: ['🟪', 'Закалённая кожа', 'Hardened leather'],
};
const ROWS = [['mat:mine', 'crs:steel', 'crs:bulat', 'crs:mithril'], ['mat:saw', 'crs:oak', 'crs:yew', 'crs:ebony'], ['mat:mill', 'crs:cheese', 'crs:honey', 'crs:spice'], ['crs:sheep', 'crs:goat', 'crs:cow', 'crs:deer']];
const ALL_G = ROWS.flat();
const MAT_IMG = new Set(['steel', 'bulat', 'mithril', 'oak', 'yew', 'ebony', 'sheep', 'goat', 'cow', 'deer']);   // есть картинка assets/icons/empire/mat-<id>.webp
const crsId = (g: string): string => (g.startsWith('crs:') && CRS[g.slice(4)] ? g.slice(4) : '');
for (const [k, v] of Object.entries(CRS)) G_NM['crs:' + k] = [v[1], v[2]];
/** Значок товара в окне (картинка сорта, как в сумке); для текста подсказок — w.marketIcon (эмодзи). */
const gIcon = (w: KingdomWorld, g: string): string => { const k = crsId(g); return !k ? w.marketIcon(g) : MAT_IMG.has(k) ? `<img src="assets/icons/empire/mat-${k}.webp?v=c20261118b" alt="" draggable="false" style="width:18px;height:18px;vertical-align:-5px;border-radius:4px;object-fit:cover">` : CRS[k]![0]; };
const crsHave = (k: string): number => craftResGet(k) + craftWhGet(k);
const gName = (g: string): string => { const x = G_NM[g]; return x ? L(x[0], x[1]) : g; };
let gF = '', vTab: 'all' | 'mine' = 'all';   // MKT-CV: фильтр товара и вкладка «Все/Мои»
const wDraft: Record<string, string> = {};
const mktErr = (d: any): string => !d ? t('k.net_down')
  : d.err === 'max' && d.wl ? '📦 ' + L(`Склад на участке ${d.wl} ур.: можно держать не больше ${d.k} ${d.k === 1 ? 'лота' : 'лотов'} на всех рынках. Снимите старый лот или улучшите склад на участке.`, `Plot storage lv ${d.wl}: at most ${d.k} lot(s) across all markets. Remove an old lot or upgrade your plot storage.`)
  : d.err === 'max' ? t('k.mkt_max')
  : d.err === 'whsrc' ? '🏬 ' + L('У вас есть торговый склад: лоты выставляются со склада. Положите товар на склад у своего торговца.', 'You have a trade warehouse: lots are listed from it. Put the goods into the warehouse at your merchant.')
  : d.err === 'cap' && d.wl ? '📦 ' + L(`Склад на участке ${d.wl} ур.: в одном лоте не больше ${fmt(d.cap)} шт. Улучшите склад на участке, чтобы выставлять больше.`, `Plot storage lv ${d.wl}: a lot holds at most ${fmt(d.cap)} pcs. Upgrade your plot storage to list more.`)
  : d.err === 'whmy' ? '🏬 ' + L('Через торговцев выставляется только товар своего материка: свой и купленный на рынках родного материка. Купленное на других материках можно забрать в руки и пустить в дело, но не выставить.', 'Merchants list only goods of your home continent: your own and bought on its markets. Goods bought on other continents can be taken and used, but not listed.')   // OWN-SELL (Дрон 24.11)
  : d.err === 'whnone' ? '🏬 ' + L('На торговом складе нет этого товара.', 'No such goods in the trade warehouse.')
  : d.err === 'nowh' ? '🏬 ' + L('Торговый склад ещё не куплен.', 'No trade warehouse yet.')
  : d.err === 'gone' ? t('k.mkt_gone') : t('k.net_down');
function whListHtml(w: KingdomWorld, wg: Record<string, number>): string {
  const pa = ceGold() ? 'min="1" step="1" inputmode="numeric"' : w.ceOn ? 'min="0.01" step="0.01" inputmode="decimal"' : 'min="1"';   // GOLD-PRICE 23.11
  let out = `<div class="kg-lhint" style="color:#ffe28a"><b>🏬 ${L('Выставить со склада', 'List from warehouse')}</b> · ${L('товар уходит со склада в лот, но его вес по-прежнему занимает склад, пока лот не продан', 'goods move from the warehouse to the lot, but still take warehouse weight until sold')}</div>`;
  const gs = GOODS.filter((g) => (wg[g] || 0) >= 1);
  if (!gs.length) return out + `<div class="kg-lhint" style="opacity:.75">${L('На торговом складе пусто: положите товар на склад у своего торговца, потом выставляйте.', 'The trade warehouse is empty: put goods there at your merchant, then list them.')}</div>`;
  for (const g of gs) {
    const n = Math.floor(wg[g] || 0), nq = whMy(g);   // OWN-SELL: выставить можно только своё
    if (nq < 1) { out += `<div class="kg-lhint" style="opacity:.75">${w.marketIcon(g)} ${fmt(n)} · ${L('скупленное, не выставляется', 'bought, cannot be listed')}</div>`; continue; }
    out += `<div class="kg-lrow" style="align-items:center;gap:4px"><b style="white-space:nowrap">${w.marketIcon(g)} ${fmt(nq)}${n > nq ? ` <small style="opacity:.75">/ ${fmt(n)}</small>` : ''}</b>`
      + `<input class="kg-lin" data-wq="${g}" type="number" min="1" max="${nq}" value="${esc(wDraft['q' + g] ?? String(nq))}" placeholder="${t('k.mkt_qty')}">`
      + `<input class="kg-lin" data-wp="${g}" type="number" ${pa} value="${esc(wDraft['p' + g] ?? '')}" placeholder="${t('k.mkt_price')}${ceGold() ? ', 🪙' : w.ceOn ? ', CROWN' : ''}">`
      + `<button class="kg-msmall" data-a="whlist" data-l="${g}" type="button">🏷️ ${L('Выставить', 'List')}</button></div>`;
  }
  return out;
}

// MKT-CRS: «Выставить из сумки» — ресурсы II…IV сорта и кожа, что есть в сумке (и на складе участка)
function crsListHtml(w: KingdomWorld, hasWh: boolean): string {
  const ks = Object.keys(CRS).filter((k) => crsHave(k) >= 1);
  const bm = bagMat(w, hasWh);   // MKT-BAGMAT
  if (!ks.length && !bm) return '';
  const pa = ceGold() ? 'min="1" step="1" inputmode="numeric"' : w.ceOn ? 'min="0.01" step="0.01" inputmode="decimal"' : 'min="1"';
  let out = `<div class="kg-lhint" style="color:#ffe28a"><b>🎒 ${L('Выставить из сумки', 'List from bag')}</b> · ${L('металл, сталь, дуб, сыр, кожа и другие сорта; купленное приходит в сумку', 'metal, steel, oak, cheese, leather and other grades; purchases go to your bag')}</div>`;
  if (bm) out += crsRow(w, bm.g, bm.n, bm.n, pa);
  for (const k of ks) {
    const g = 'crs:' + k, have = Math.floor(crsHave(k)), mx = hasWh ? have : Math.min(have, NOWH_N());
    out += crsRow(w, g, have, mx, pa);
  }
  return out;
}
// MKT-BAGMAT (Дрон 25.11: «сталь и серебро можно сразу выставлять, а металла нет»): с торговым складом металл, доски и еда
// своего материка из сумки (или телеги рядом) тоже выставляются сразу, как сорта; купленное на чужих материках — нет (OWN-SELL)
function bagMat(w: KingdomWorld, hasWh: boolean): { g: string; n: number } | null {
  if (!hasWh) return null;   // без торгового склада ноша и так выставляется кнопкой выше
  const cr = w.marketCarry(), own = (w as any).mktMatKind?.() as string | null;
  return cr && cr.n >= 1 && own && cr.g === 'mat:' + own ? { g: cr.g, n: Math.floor(cr.n) } : null;
}
function crsRow(w: KingdomWorld, g: string, have: number, mx: number, pa: string): string {
  return `<div class="kg-lrow" style="align-items:center;gap:4px"><b style="white-space:nowrap" title="${esc(gName(g))}">${gIcon(w, g)} ${fmt(have)}</b>`
      + `<input class="kg-lin" data-cq="${g}" type="number" min="1" max="${mx}" value="${esc(wDraft['cq' + g] ?? String(mx))}" placeholder="${t('k.mkt_qty')}">`
      + `<input class="kg-lin" data-cp="${g}" type="number" ${pa} value="${esc(wDraft['cp' + g] ?? '')}" placeholder="${t('k.mkt_price')}${ceGold() ? ', 🪙' : w.ceOn ? ', CROWN' : ''}">`
      + `<button class="kg-msmall" data-a="${crsId(g) ? 'crslist' : 'matlist'}" data-l="${g}" type="button">🏷️ ${L('Выставить', 'List')}</button></div>`;
}

const esc = (v: string): string => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fmt = (n: number): string => Math.floor(n).toLocaleString('ru-RU');

async function call(body: Record<string, unknown>): Promise<any> {
  const u = C?.user();
  if (!C || !u?.id) return null;
  try {
    const r = await fetch(`${C.api()}/kingdoms/market`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: u.id, ...body }) });
    return await r.json();
  } catch { return null; }
}

let mktRsz = false;   // Олег 10.11: поворот/смена размера экрана — высоту окна рынка считаем заново
export function initMarket(c: Ctx): void {
  if (!mktRsz) { mktRsz = true; window.addEventListener('resize', () => {
    // Артур 11.11: «невозможно выставить количество и цену» — на Android клавиатура меняет размер экрана, окно пересобиралось
    // и поле ввода пропадало вместе с клавиатурой. Пока печатают в окне рынка, окно не пересобираем.
    const ae = document.activeElement as HTMLElement | null;
    if (el && ae && el.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    if (el && mode) { minH = 0; lastHtml = ''; render(true); } }); }
  destroyMarket();
  C = c;
  const ov = c.overlay();
  if (!ov) return;
  el = document.createElement('div'); el.id = 'kg-mkt'; el.className = 'kg-lord'; ov.appendChild(el);
  btn = document.createElement('button'); btn.id = 'kg-mkt-btn'; btn.type = 'button';
  btn.style.cssText = 'display:none;padding:10px 16px;border-radius:12px;border:1px solid #e8c15a;background:rgba(40,28,8,.92);color:#ffe28a;font:800 14px system-ui,sans-serif;white-space:nowrap';
  (ov.querySelector('#kg-lact') || ov).appendChild(btn);
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (mode) close(); else open('list'); });
  // Дрон 07.11 (TW2): у своего торговца рядом с «Рынок» сразу предлагается открыть торговый склад (второе нажатие закрывает)
  whBtn = btn.cloneNode() as HTMLButtonElement; whBtn.id = 'kg-mktwh-btn';
  (ov.querySelector('#kg-lact') || ov).appendChild(whBtn);
  whBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const w = C?.world(); if (w?.tradeWhOpen()) w.setTradeWh(null); else void slaveAct('slv_whopen', '', el || document.body); });
  c.world()?.onMarket((lid) => {   // Дрон 07.11: «Добавить в свой лот?» — Да: сразу пополняем лот ношей
    if (!lid) { open('sell'); return; }
    open('list');
    void loadLots().then(() => { if (mode && lots.some((l) => l.id === lid)) void act('add', lid); });
  });
  timers.push(window.setInterval(tick, 500), window.setInterval(() => void claim(), 60000), window.setTimeout(() => void claim(), 8000));
}

export function destroyMarket(): void {
  for (const x of timers) { clearInterval(x); clearTimeout(x); }
  timers = [];
  el?.remove(); btn?.remove(); whBtn?.remove();
  el = btn = whBtn = null; mode = ''; lots = []; mk = '';
}

// Дрон 07.11: подъехал к рынку с товаром — тихо узнаём свои лоты здесь, чтобы спросить «Добавить в свой лот?»
let mineK = '', mineT = 0;
const pushMine = (k: string, a: Lot[]): void => { C?.world()?.setMarketMine(k, a.filter((l) => l.s && !l.tr).map((l) => ({ id: l.id, g: l.g, n: l.n, pt: fmt(ceP(l.p)) }))); };
function tick(): void {
  const w = C?.world();
  if (!w || !btn) return;
  const h = w.marketHere();
  if (!h) mineK = '';
  else if (mode && mk === h.key && lotsOk) pushMine(mk, lots);
  else if (!mode && h.open && w.marketCarry() && (h.key !== mineK || Date.now() - mineT > 20000)) {
    mineK = h.key; mineT = Date.now();
    const k = h.key;
    void call({ op: 'view', m: k }).then((d) => { if (d?.ok && Array.isArray(d.lots)) pushMine(k, d.lots); });
  }
  btn.style.display = h ? '' : 'none';
  if (h) { const tx = `🏪 ${t('k.mkt_btn')}${h.open ? '' : ' 🌙'}`; if (btn.textContent !== tx) btn.textContent = tx; }
  if (whBtn) {   // Дрон 07.11 (TW2)
    const on = !!h && whBtnOk();
    whBtn.style.display = on ? '' : 'none';
    const tx = w.tradeWhOpen() ? `✕ ${L('Склад рынка', 'Market storage')}` : `🏬 ${L('Склад рынка', 'Market storage')}`;
    if (on && whBtn.textContent !== tx) whBtn.textContent = tx;
  }
  if (mode && (!h || h.key !== mk || !h.open)) close();
  else if (mode && Date.now() - trT > 15000) { trT = Date.now(); void Promise.all([slv({ op: 'view' }), loadLots()]).then(() => { if (mode && !busy && !(el && el.contains(document.activeElement))) render(true); }); }
  else if (mode === 'sell' && !w.marketCarry()) { mode = 'list'; render(); }
}

function close(): void { mode = ''; lastHtml = ''; minH = 0; if (el) { el.classList.remove('open'); el.innerHTML = ''; el.style.minHeight = ''; } }

function open(m: 'list' | 'sell'): void {
  const w = C?.world(), h = w?.marketHere();
  if (!w || !h) return;
  if (!h.open) { C!.toast('🌙 ' + t('k.mkt_closed', { n: String(h.mins || 1) })); close(); return; }
  if (mk !== h.key) { lots = []; lotsOk = false; }
  mk = h.key; mode = m === 'sell' && w.marketCarry() ? 'sell' : 'list';
  render();
  trT = Date.now(); void loadLots().then(() => { if (mode) render(true); });
  void slv({ op: 'view' }).then(() => { if (mode) render(true); });
}

function render(bg = false): void {
  const w = C?.world(), h = w?.marketHere();
  if (!el || !w || !h || !mode) { close(); return; }
  const cr = w.marketCarry(), wg = whGoods();
  if (wg && mode === 'sell') mode = 'list';   // Дрон 08.11: со складом из рук не выставляют
  let body = '';
  if (wg) body += whListHtml(w, wg);
  else if (mode === 'sell' && cr) {
    body += `<div class="kg-lhint">${t('k.mkt_sell_hint')}</div>
      <div class="kg-lrow" style="align-items:center"><b style="white-space:nowrap">${cr.icon}</b>
        <input class="kg-lin" data-f="n" type="number" min="1" max="${Math.min(cr.n, NOWH_N())}" value="${esc(wDraft.sn ?? String(Math.min(cr.n, NOWH_N())))}" placeholder="${t('k.mkt_qty')}">
        <input class="kg-lin" data-f="p" type="number" ${ceGold() ? 'min="1" step="1" inputmode="numeric"' : w.ceOn ? 'min="0.01" step="0.01" inputmode="decimal"' : 'min="1"'} value="${esc(wDraft.sp ?? '')}" placeholder="${t('k.mkt_price')}${ceGold() ? ', 🪙' : w.ceOn ? ', CROWN' : ''}"></div>
      <div class="kg-lhint" data-f="sum">${t('k.mkt_sum', { n: '0' })}</div>
      <button class="kg-lallow" data-a="sell" type="button">✅ ${t('k.mkt_put')}</button>`;
  } else if (cr) body += `<button class="kg-lallow" data-a="tosell" type="button">📦 ${t('k.mkt_put_carry', { what: cr.icon + ' ' + cr.n })}</button>`;
  // Дрон 07.11: есть свой лот этого товара — ношу можно добавить в него (по цене лота)
  if (cr && !wg) for (const l of sortLots(lots.filter((x) => x.s && !x.tr && x.g === cr.g && x.n < NOWH_N()))) body += `<button class="kg-lallow" data-a="add" data-l="${l.id}" type="button">➕ ${L('Добавить в свой лот', 'Add to my lot')} ${cr.icon} ${fmt(cr.n)} · ${fmt(ceP(l.p))} 🪙 ${L('за 1', 'each')} (${L('в лоте', 'in lot')} ${fmt(l.n)})</button>`;
  body += crsListHtml(w, !!wg);   // MKT-CRS
  if (!wg) body += `<div class="kg-lhint" style="opacity:.75">${L(`Склад на участке ${sqLv()} ур.: в лоте до ${fmt(NOWH_N())} шт., лотов до ${NOWH_K()} на всех рынках. С торговым складом лоты выставляются со склада по его правилам.`, `Plot storage lv ${sqLv()}: up to ${fmt(NOWH_N())} pcs per lot, up to ${NOWH_K()} lots across all markets. With a trade warehouse lots are listed from it by its own rules.`)}</div>`;
  // MKT-CV (Дрон 24.11): рынок «как в Кронвиле» — фильтр товаров плитками, полоса цифр, вкладки «Все/Мои», лоты карточками в 2 колонки
  const gs = [...new Set([...ALL_G, ...lots.map((l) => l.g)])];   // MKT-CRS: 4 строки по 4 сорта
  if (gF && !gs.includes(gF)) gF = '';
  const fl = lots.filter((l) => !gF || l.g === gF);
  const mine = sortLots(fl.filter((l) => l.s)), other = sortLots(fl.filter((l) => !l.s));
  if (vTab === 'mine' && !mine.length && !lots.some((l) => l.s)) vTab = 'all';
  body += `<div class="mp-pairs"><button class="mp-pair-btn${gF ? '' : ' on'}" data-a="gf" data-l="" type="button"><span class="mp-pi">📊</span><span class="mp-pn">${L('Все', 'All')}</span></button>`
    + gs.map((g) => `<button class="mp-pair-btn${gF === g ? ' on' : ''}" data-a="gf" data-l="${esc(g)}" type="button"><span class="mp-pi">${gIcon(w, g)}</span><span class="mp-pn">${esc(gName(g))}</span></button>`).join('') + '</div>';
  const st = (lb: string, v: string, c = ''): string => `<div class="mp-stat"><span class="mp-sl">${lb}</span><span class="mp-sv${c}">${v}</span></div>`;
  const minP = other.length ? Math.min(...other.map((l) => l.p)) : 0;
  body += `<div class="mp-stats">${st(L('Лотов', 'Lots'), fmt(other.length))}${st(L('Выставлено', 'Listed'), fmt(other.reduce((x, l) => x + l.n, 0)))}${st(L('Мин. цена', 'Floor'), minP ? fmt(ceP(minP)) + ' 🪙' : '—')}${st(L('Комиссия', 'Fee'), '1%', ' g')}</div>`;
  const vt = (k: 'all' | 'mine', tx: string): string => `<button class="mp-view-tab${vTab === k ? ' on' : ''}" data-a="vt_${k}" type="button">${tx}</button>`;
  const sb = (k: 'price' | 'new', tx: string): string => `<button class="mp-sort${sortBy === k ? ' on' : ''}" data-a="sort_${k}" type="button">${tx}</button>`;
  body += `<div class="mp-bar"><div class="mp-vtabs">${vt('all', L('Все', 'All') + (other.length ? ` (${other.length})` : ''))}${vt('mine', L('Мои', 'Mine') + (mine.length ? ` (${mine.length})` : ''))}</div>`
    + `<div class="mp-sorts">${sb('price', `🪙 ${priceDir > 0 ? '▲' : '▼'}`)}${sb('new', '🆕')}</div></div>`;
  // Дрон 18.11: «после первого нажатия цифра сама ставится на максимум» — касание «Купить» закрывает клавиатуру, окно пересобиралось
  // и поле брало value=весь лот. Теперь введённое число держится в черновике (bq), на кнопке сумма за него.
  // MKT-AFF (Дрон 03.12): сколько штук лота по карману — по золоту в сумке; это же число стоит в поле по умолчанию
  const bag = w.marketBag(), aff = (l: Lot): number => (l.p > 0 ? Math.min(l.n, Math.floor(bag / l.p)) : l.n);
  const q0 = (l: Lot): number => { const a = aff(l); return a >= 1 ? a : l.n; };
  const bq = (l: Lot): number => { const v = wDraft['b' + l.id]; const n = v == null ? q0(l) : Math.floor(Number(v) || 0); return Math.max(0, Math.min(l.n, n)); };
  const card = (l: Lot): string => `<div class="mp-card${l.s ? ' own' : ''}">
      <div class="mp-lb">${esc(gName(l.g)).toUpperCase()}</div>
      <div class="mp-box"><span>${gIcon(w, l.g)}</span><b>${fmt(l.n)}</b></div>
      <div class="mp-lb">${L('ЦЕНА', 'PRICE')}</div>
      <div class="mp-box"><span>🪙</span><b class="mp-gold">${fmt(ceP(l.n * l.p))}</b></div>
      <div class="mp-ppu">${fmt(ceP(l.p))} 🪙 ${L('за 1 шт.', 'each')}</div>
      <div class="mp-seller">${l.s ? '👑 ' + L('ваш лот', 'your lot') : esc(l.nm)}</div>
      ${l.s ? `<button class="mp-cancel" data-a="cancel" data-l="${l.id}" type="button">${t('k.mkt_cancel')}</button>`
        : `<button class="mp-aff${aff(l) < 1 ? ' no' : ''}" data-a="aff" data-l="${l.id}" type="button">👛 ${aff(l) < 1 ? L('не хватает и на 1 шт.', 'can’t afford 1 pc') : `${L('по карману', 'can afford')} ${fmt(aff(l))} ${L('шт.', 'pcs')}${aff(l) < l.n ? '' : ` · ${L('весь лот', 'whole lot')}`}`}</button><input class="kg-lin mp-q" data-q="${l.id}" type="number" min="1" max="${l.n}" value="${esc(wDraft['b' + l.id] ?? String(q0(l)))}"><button class="mp-buy" data-a="buy" data-l="${l.id}" data-b="${l.id}" type="button">${t('k.mkt_buy')} · ${fmt(ceP(bq(l) * l.p))} 🪙</button>`}</div>`;
  const vis = vTab === 'mine' ? mine : other;
  body += `<div class="mp-grid">${vis.length ? vis.map(card).join('') : `<div class="mp-empty">${!lotsOk ? '⏳ ' + L('Загружаю лоты…', 'Loading lots…') : vTab === 'mine' ? L('Ваших лотов здесь нет', 'No lots of yours here') : t('k.mkt_empty') + (mine.length ? `<br>${L(`Ваши лоты (${mine.length}) во вкладке «Мои», другие лорды их видят`, `Your lots (${mine.length}) are in «Mine», other lords see them`)}` : '')}</div>`}</div>`;
  // Дрон 05.11: торговцы на этом рынке — скупка (продать ношу торговцу) и продажа (их лоты выше, с именем торговца)
  const here = trs.filter((x) => x.m === mk);
  if (here.length) {
    body += `<div class="kg-lhint" style="margin-top:4px;color:#ffe28a"><b>🧑‍💼 ${L('Торговцы на рынке', 'Merchants here')}</b></div>`;
    for (const x of here) {
      const nm = esc(currentLang() === 'ru' ? x.nm : (x.ne || x.nm)), ic = x.k === 'trader_w' ? '👩‍💼' : '🧑‍💼';
      let rows = '';
      for (const [g, [p, cap]] of Object.entries(x.bp || {})) {
        const can = TR_SELL_ON && !x.me && cr && cr.g === g ? Math.min(cr.n, cap) : 0;   // BRAIN-0 E7: кнопка «Продать» чужому торговцу скрыта
        rows += `<div class="kg-lrow" style="align-items:center;gap:5px;font-size:12.5px"><span style="flex:1">🛒 ${L('скупает', 'buys')} ${w.marketIcon(g)} ${L('по', 'at')} <b>${fmt(ceP(p))} 🪙</b> · ${L('до', 'up to')} ${fmt(cap)} ${L('шт.', 'pcs')}</span>`
          + (can > 0 ? `<button class="kg-msmall" data-a="trsell" data-l="${x.id}|${g}" type="button">${L('Продать', 'Sell')} ${fmt(can)} · ${fmt(ceP(can * p))} 🪙</button>` : '') + '</div>';
      }
      for (const [g, [p, n]] of Object.entries(x.sp || {})) rows += `<div class="kg-lrow" style="font-size:12.5px">🏷️ ${L('продаёт', 'sells')} ${w.marketIcon(g)} ${L('по', 'at')} <b>${fmt(ceP(p))} 🪙</b> · ${L('есть', 'has')} ${fmt(n)} ${L('шт. (лот выше)', 'pcs (lot above)')}</div>`;
      if (!rows) rows = `<div class="kg-lrow" style="font-size:12px;opacity:.7">${L('сейчас не скупает и не продаёт', 'not trading now')}</div>`;
      body += `<div class="kg-mlot"><div style="font-size:13px"><b>${ic} ${nm}</b> <small style="opacity:.75">· ${x.me ? L('ваш торговец: управление во вкладке «Рынок» веера', 'your merchant: controls in the «Market» tab of the fan') : esc(x.o)}</small></div>${rows}</div>`;
    }
    if (TR_SELL_ON && !cr && here.some((x) => !x.me && x.bp && Object.keys(x.bp).length)) body += `<div class="kg-lhint" style="opacity:.75">${L('Привезите сюда товар, который скупает торговец, и продайте ему.', 'Bring goods a merchant buys and sell them here.')}</div>`;   // BRAIN-0 E7
  }
  body += whMktHtml();   // Дрон 07.11 (TW): торговый склад лорда
  const html = `<div class="kg-lhead"><b>🏪 ${t('k.mkt_title', { name: h.name })}</b><button class="kg-msmall" data-a="x" type="button">✕</button></div>
    <div class="kg-lhint">${t('k.mkt_bal', { n: fmt(ceP(w.marketBag())) })}</div>${body}<div class="kg-lhint" style="opacity:.7">${t('k.mkt_fee')}</div>`;
  // Дрон 09.11: «окно рынка опять прыгает» — фоновое обновление (раз в 15 с) пересобирало окно целиком: прокрутка улетала наверх,
  // а окно по центру экрана меняло высоту и ездило. Теперь: нет изменений — окно не трогаем; есть — прокрутка на месте, окно не сжимается.
  if (bg && html === lastHtml && el.classList.contains('open')) return;
  const keep = el.scrollTop;
  lastHtml = html; el.innerHTML = html;
  el.classList.add('open');
  el.style.width = 'min(360px,94vw)';
  // Олег 10.11: «рынок не закрыть, не прокручивается до крестика» — запомненная высота после поворота/на низком экране
  // была выше экрана, верх окна с ✕ уходил за край. Теперь окно не выше 86% экрана (с учётом zoom), шапка с ✕ прилипает сверху.
  const z = (el.offsetHeight && el.getBoundingClientRect().height / el.offsetHeight) || 1, cap = Math.max(160, Math.floor(window.innerHeight * 0.86 / z));
  el.style.maxHeight = cap + 'px';
  if (minH > cap) minH = cap;
  const hh = el.offsetHeight; if (hh > minH) minH = Math.min(hh, cap);
  el.style.minHeight = minH ? minH + 'px' : '';
  el.scrollTop = keep;
  if (!document.getElementById('kg-mkt-css')) {
    const st = document.createElement('style'); st.id = 'kg-mkt-css';
    st.textContent = '#kg-mkt .kg-mgrid{display:grid;grid-template-columns:1fr 1.1fr 1fr 1.3fr;gap:4px;align-items:center;font-size:13px}'
      + '#kg-mkt .kg-mgrid>:not(:first-child){text-align:right;white-space:nowrap}'
      + '#kg-mkt .kg-mghead{font-size:10.5px;color:#cdbb94;text-transform:uppercase;letter-spacing:.3px;padding:0 6px}'
      + '#kg-mkt .kg-mlot{display:flex;flex-direction:column;gap:4px;padding:6px;border-radius:8px;background:rgba(0,0,0,.25);border:1px solid rgba(201,162,74,.25)}'
      + '#kg-mkt .kg-mtot{color:#ffe28a}'
      + '#kg-mkt .mp-pairs{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}#kg-mkt .mp-pairs>.mp-pair-btn:first-child{grid-column:1/-1;flex-direction:row;justify-content:center;gap:6px;padding:5px 2px}#kg-mkt .mp-pair-btn{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 2px;border:1px solid rgba(180,150,110,.25);border-radius:10px;background:rgba(30,20,12,.5);color:#908060;font:600 10px system-ui,sans-serif}'
      + '#kg-mkt .mp-pair-btn.on{background:rgba(60,35,12,.9);border-color:#c9952c;color:#ffe28a;box-shadow:0 0 8px rgba(201,149,44,.25)}#kg-mkt .mp-pi{font-size:17px}#kg-mkt .mp-pn{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      + '#kg-mkt .mp-stats{display:flex;gap:3px}#kg-mkt .mp-stat{flex:1 1 0;min-width:0;background:rgba(30,20,12,.6);border:1px solid rgba(180,150,110,.2);border-radius:8px;padding:5px 3px;display:flex;flex-direction:column;align-items:center;gap:1px}'
      + '#kg-mkt .mp-sl{font-size:8.5px;color:rgba(180,160,130,.7);text-transform:uppercase;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}#kg-mkt .mp-sv{font-size:12px;font-weight:700;color:#f3e6c8;white-space:nowrap}#kg-mkt .mp-sv.g{color:#5ddb6a}'
      + '#kg-mkt .mp-bar{display:flex;gap:6px;align-items:center}#kg-mkt .mp-vtabs{display:flex;flex:1;border:1px solid rgba(180,150,110,.3);border-radius:8px;overflow:hidden}'
      + '#kg-mkt .mp-view-tab{flex:1;padding:7px 6px;background:rgba(30,20,12,.5);color:#a09070;font:600 12px system-ui,sans-serif;border:none}#kg-mkt .mp-view-tab.on{background:rgba(60,35,12,.95);color:#ffe28a}'
      + '#kg-mkt .mp-sorts{display:flex;gap:4px}#kg-mkt .mp-sort{padding:6px 8px;border:1px solid rgba(180,150,110,.3);border-radius:8px;background:rgba(30,20,12,.5);color:#a09070;font:600 12px system-ui,sans-serif}#kg-mkt .mp-sort.on{border-color:#c9952c;color:#ffe28a}'
      + '#kg-mkt .mp-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;background:linear-gradient(180deg,#2a1c0e,#1a1006);border:1px solid rgba(180,150,110,.28);border-radius:14px;padding:8px;box-shadow:inset 0 2px 10px rgba(0,0,0,.55)}'
      + '#kg-mkt .mp-empty{grid-column:1/-1;text-align:center;color:rgba(200,180,140,.6);font-size:13px;padding:18px}'
      + '#kg-mkt .mp-card{min-width:0;background:#140e08;border:1px solid rgba(180,150,110,.3);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:4px;box-shadow:0 2px 8px rgba(0,0,0,.4)}#kg-mkt .mp-card.own{border-color:rgba(201,149,44,.6);box-shadow:0 2px 8px rgba(0,0,0,.4),inset 0 0 8px rgba(201,149,44,.15)}'
      + '#kg-mkt .mp-lb{font-size:10px;font-weight:700;color:rgba(180,160,130,.6);letter-spacing:.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
      + '#kg-mkt .mp-box{display:flex;align-items:center;justify-content:center;gap:6px;background:rgba(255,255,255,.06);border-radius:8px;padding:5px 6px;font-size:15px;color:#f3e6c8;white-space:nowrap}#kg-mkt .mp-gold{color:#ffe28a;font-size:14px}'
      + '#kg-mkt .mp-ppu,#kg-mkt .mp-seller{font-size:10px;color:rgba(180,160,130,.65);text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
      // Дрон 24.11: цена за 1 шт. важнее суммы лота — крупно и ярко
      + '#kg-mkt .mp-ppu{font-size:15px;font-weight:800;color:#ffe28a;text-shadow:0 1px 2px rgba(0,0,0,.6);margin:2px 0}'
      + '#kg-mkt .mp-aff{padding:3px 4px;border:1px solid rgba(93,219,106,.35);border-radius:7px;background:rgba(40,90,40,.25);color:#9cf0a6;font:700 11.5px system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#kg-mkt .mp-aff.no{border-color:rgba(220,90,80,.4);background:rgba(120,30,30,.25);color:#ff9a8a}'
      + '#kg-mkt .mp-q{width:100%;box-sizing:border-box;padding:5px 6px;font-size:12px;text-align:center}'
      + '#kg-mkt .mp-buy,#kg-mkt .mp-cancel{margin-top:2px;padding:7px 4px;border:none;border-radius:8px;background:linear-gradient(135deg,#28a838,#20862c);color:#fff;font:700 12.5px system-ui,sans-serif;text-shadow:0 1px 2px rgba(0,0,0,.3)}#kg-mkt .mp-cancel{background:rgba(180,50,50,.85)}'
      + '#kg-mkt .kg-lhead{position:sticky;top:-12px;z-index:3;background-color:#1c140b;box-shadow:-12px 0 0 #1c140b,12px 0 0 #1c140b}';
    document.head.appendChild(st);
  }
  el.querySelectorAll<HTMLInputElement>('input[data-q]').forEach((i) => i.addEventListener('input', () => {   // покупка части лота: на кнопке сумма за выбранное
    const l = lots.find((x) => x.id === i.dataset.q), b = el?.querySelector(`button[data-b="${i.dataset.q}"]`);
    wDraft['b' + (i.dataset.q || '')] = i.value;
    if (armed && armed.a === 'buy' && armed.l === i.dataset.q) armed = null;   // число поменяли — подтверждение заново, с новой суммой
    if (l && b) b.textContent = `${t('k.mkt_buy')} · ${fmt(ceP(Math.max(0, Math.min(l.n, Math.floor(Number(i.value) || 0))) * l.p))} 🪙`;
  }));
  const sum = el.querySelector('[data-f="sum"]');
  el.querySelectorAll<HTMLInputElement>('input[data-f="n"],input[data-f="p"]').forEach((i) => i.addEventListener('input', () => { wDraft['s' + i.dataset.f] = i.value; }));
  if (sum) el.querySelectorAll<HTMLInputElement>('input[data-f]').forEach((i) => i.addEventListener('input', () => {   // выставление: сколько выйдет за всю партию
    sum.textContent = t('k.mkt_sum', { n: fmt(Math.max(0, num('input[data-f="n"]')) * Math.max(0, price())) });
  }));
  el.querySelectorAll<HTMLInputElement>('input[data-wq],input[data-wp]').forEach((i) => i.addEventListener('input', () => { wDraft[(i.dataset.wq ? 'q' : 'p') + (i.dataset.wq || i.dataset.wp)] = i.value; }));
  el.querySelectorAll<HTMLInputElement>('input[data-cq],input[data-cp]').forEach((i) => i.addEventListener('input', () => { wDraft[(i.dataset.cq ? 'cq' : 'cp') + (i.dataset.cq || i.dataset.cp)] = i.value; }));   // MKT-CRS
  el.querySelectorAll('input').forEach((i) => { for (const ev of ['keydown', 'keyup', 'keypress', 'pointerdown'] as const) i.addEventListener(ev, (e) => e.stopPropagation()); });
  // Дрон 07.11: кнопки по click (а не pointerdown) — прокрутка списка пальцем больше ничего не нажимает; покупка/продажа с подтверждением
  el.querySelectorAll<HTMLElement>('button[data-a]').forEach((b) => b.addEventListener('pointerdown', (e) => e.stopPropagation()));
  // Дрон 10.11: «вкладка рынок не закрывается» — ✕ по click срывался (палец чуть сдвинулся = прокрутка окна); закрываем сразу по касанию
  el.querySelector<HTMLElement>('.kg-lhead button[data-a="x"]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); close(); });
  if (armed && armed.t > Date.now()) { const ab = el.querySelector<HTMLElement>(`button[data-a="${armed.a}"][data-l="${armed.l}"]`); if (ab) armBtn(ab); }
  el.querySelectorAll<HTMLElement>('button[data-a]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    const a = b.dataset.a || '';
    if (a === 'buy' || a === 'trsell') {
      const l = b.dataset.l || '';
      if (!armed || armed.a !== a || armed.l !== l || armed.t < Date.now()) {
        armed = { a, l, t: Date.now() + 5000 }; armBtn(b);
        window.setTimeout(() => { if (armed && armed.t <= Date.now()) { armed = null; if (mode) render(); } }, 5100);
        return;
      }
      armed = null;
    }
    if (a.startsWith('slv_') && el) { const root = el; void slaveAct(a, b.dataset.v || '', root).then(() => { if (mode) render(); }); return; }
    void act(a, b.dataset.l || '');
  }));
}

let armed: { a: string; l: string; t: number } | null = null;   // Дрон 07.11: первое нажатие «Купить» только просит подтвердить
function armBtn(b: HTMLElement): void {
  b.textContent = `✅ ${L('Точно?', 'Sure?')} ${b.textContent || ''}`;
  b.style.background = '#e8c15a'; b.style.color = '#2a1c06'; b.style.borderColor = '#e8c15a';
}

const num = (sel: string): number => Math.floor(Number((el?.querySelector(sel) as HTMLInputElement | null)?.value) || 0);
// Дрон 03.11: в режиме CROWN цену вводят в CROWN (0,06), а сервер хранит центы CROWN (6) — переводим ×100
const price = (): number => priceAt('input[data-f="p"]');
// Дрон 23.11 (GOLD-PRICE): в режиме золота поле цены — в 🪙 (1 🪙 = 1 якорный цент), а не в CROWN: раньше число умножалось на 100 как CROWN,
// и цена лота выходила не той, что видел игрок. Пробелы-разделители («1 000») убираем.
const priceAt = (sel: string): number => { const v = String((el?.querySelector(sel) as HTMLInputElement | null)?.value || '').replace(/\s/g, '').replace(',', '.'); if (ceGold()) { const g = Math.floor(Number(v) || 0); return g > 0 ? Math.max(1, ceToR(g)) : 0; } return C?.world()?.ceOn ? Math.round((Number(v) || 0) * 100) : Math.floor(Number(v) || 0); };

async function act(a: string, lid: string): Promise<void> {
  const w = C?.world();
  if (!w || !C) return;
  if (a === 'x') { close(); return; }
  if (a === 'tosell') { mode = 'sell'; render(); return; }
  if (a === 'sort_price') { if (sortBy === 'price') priceDir = -priceDir; else { sortBy = 'price'; priceDir = 1; } render(); return; }
  if (a === 'sort_new') { sortBy = 'new'; render(); return; }
  if (a === 'gf') { gF = lid; render(); return; }   // MKT-CV
  if (a === 'aff') { const l = lots.find((x) => x.id === lid); if (l && l.p > 0) { const n = Math.min(l.n, Math.floor(w.marketBag() / l.p)); if (n >= 1) { wDraft['b' + lid] = String(n); if (armed && armed.l === lid) armed = null; render(); } else C.toast(t('k.mkt_nocrown', { n: fmt(ceP(l.p)) })); } return; }   // MKT-AFF
  if (a === 'vt_all' || a === 'vt_mine') { vTab = a === 'vt_all' ? 'all' : 'mine'; render(); return; }
  if (busy) return;
  busy = true;
  try {
    if (a === 'sell') {
      const cr = w.marketCarry(), n = num('input[data-f="n"]'), p = price();
      if (!cr) return;
      if (n < 1 || n > cr.n || p < 1) { C.toast(t('k.mkt_bad')); return; }
      if (n > NOWH_N()) { C.toast(mktErr({ err: 'cap', cap: NOWH_N(), wl: sqLv() })); return; }
      const d = await call({ op: 'list', m: mk, g: cr.g, n, p, nm: C.user().name });
      if (!d?.ok) { C.toast(mktErr(d)); return; }
      if (!w.marketTakeCarry(cr.g, n)) {   // ноша успела пропасть — лот снимаем
        const lot = (d.lots as Lot[]).filter((l) => l.s && l.g === cr.g && l.n === n && l.p === p).pop();
        if (lot) await call({ op: 'cancel', m: mk, lot: lot.id });
        return;
      }
      lots = d.lots; mode = 'list'; delete wDraft.sn; delete wDraft.sp;
      C.toast('🏪 ' + t('k.mkt_listed', { what: cr.icon + ' ' + fmt(n), p: fmt(p) }), true);
    } else if (a === 'add') {   // Дрон 07.11: пополнить свой лот ношей. Сначала снимаем ношу с рук, сервер отказал — возвращаем (дюпа нет)
      const l = lots.find((x) => x.id === lid), cr = w.marketCarry();
      if (!l || !cr || cr.g !== l.g) return;
      if (whGoods()) { C.toast(mktErr({ err: 'whsrc' })); return; }   // Дрон 08.11
      const n = Math.min(cr.n, NOWH_N() - l.n), n0 = l.n;
      if (n < 1) { C.toast(mktErr({ err: 'cap', cap: NOWH_N(), wl: sqLv() })); return; }
      if (!w.marketTakeCarry(cr.g, n)) return;
      let d = await call({ op: 'add', m: mk, lot: lid, g: cr.g, n });
      if (!d) { const v = await call({ op: 'view', m: mk }); const lv = (v?.lots as Lot[] | undefined)?.find((x) => x.id === lid); if (lv && lv.n >= n0 + n) d = { ok: true, n, lots: v.lots }; }   // ответ потерялся — смотрим, дошло ли
      if (Array.isArray(d?.lots)) lots = d.lots;
      if (!d?.ok) { w.marketGive(cr.g, n); C.toast(d?.err === 'full' ? L('В лоте уже слишком много товара.', 'The lot is full.') : d?.err === 'cap' || d?.err === 'whsrc' ? mktErr(d) : d?.err ? t('k.mkt_gone') : t('k.net_down')); return; }
      mode = 'list';
      C.toast(`🏪 ➕ ${cr.icon} ${fmt(n)} ${L('в ваш лот', 'to your lot')}`, true);
    } else if (a === 'trsell') {   // Дрон 05.11: продать ношу торговцу; деньги — выручка рынка, сразу зачисляем (op claim)
      const [sid, g] = lid.split('|'), x = trs.find((y) => y.id === sid), q = x?.bp?.[g], cr = w.marketCarry();
      if (!x || !q || !cr || cr.g !== g) return;
      const n = Math.min(cr.n, q[1]);
      if (n < 1 || !w.marketTakeCarry(g, n)) return;
      const d = await slv({ op: 'sell_to', sid, g, n, at: mk });
      if (!d?.ok) { w.marketGive(g, n); C.toast(d?.err === 'nobuy' ? L('Торговец больше не скупает: кончился бюджет или сменилась цена.', 'The merchant no longer buys this.') : d?.err === 'sell_off' ? L('Продажа из рук чужому торговцу закрыта.', 'Selling hand goods to another merchant is closed.') : t('k.net_down')); return; }   // BRAIN-0 E7
      const back = Number(d.back) || 0;
      if (back > 0) w.marketGive(g, back);
      C.toast(`✅ ${w.marketIcon(g)} ${fmt(Number(d.n) || 0)} → ${esc(x.nm)}` + (d.wc ? ' · 💰 ' + L('деньги в кассе торгового склада', 'money in trade warehouse cash') : ''), true);   // CE-TWC
      await claim();
    } else if (a === 'buy') {
      const l = lots.find((x) => x.id === lid);
      if (!l) return;
      const ck = crsId(l.g);   // MKT-CRS: ресурс сорта — в сумку, без ограничения рук
      if (!ck && !w.marketCanTake(l.g)) { C.toast(t('k.mkt_notmat')); return; }
      const room = ck ? Math.min(l.n, w.crsRoom(ck)) : w.marketRoom(l.g);   // Дрон 20.10: забрать только в руки, по вместимости и одного вида   // BAG-CRS-CAP 28.11: сорт — сколько влезает по весу
      if (room < 1) { C.toast(t('k.mkt_hands')); return; }
      const n = Math.min(l.n, num(`input[data-q="${lid}"]`), room);
      if (n < 1) { C.toast(t('k.mkt_bad')); return; }
      if (w.marketBag() < n * l.p) { C.toast(t('k.mkt_nocrown', { n: fmt(ceP(n * l.p)) })); return; }
      const d = await call({ op: 'buy', m: mk, lot: lid, n });
      if (Array.isArray(d?.lots)) lots = d.lots;
      if (!d?.ok) { C.toast(t(d?.err === 'gone' ? 'k.mkt_gone' : 'k.net_down')); return; }
      w.marketPay(Number(d.cost) || 0);
      if (ck) craftResGive(ck, Number(d.n) || 0); else w.marketGive(String(d.g), Number(d.n) || 0);
      delete wDraft['b' + lid];
      C.toast(`✅ +${fmt(d.n)} ${w.marketIcon(d.g)} · −${fmt(ceP(d.cost))} 🪙` + (Number(d.fn) > 0 ? ` · ${t('k.mkt_feed', { n: fmt(Number(d.fn)) })}` : ''), true);
    } else if (a === 'whlist') {   // Дрон 08.11: лот со склада — товар снимает сервер, руки не трогаем
      const g = lid, have = whMy(g), n = Math.min(num(`input[data-wq="${g}"]`), have), p = priceAt(`input[data-wp="${g}"]`);
      if (n < 1 || p < 1) { C.toast(t('k.mkt_bad')); return; }
      const d = await call({ op: 'list', m: mk, g, n, p, nm: C.user().name, w: 1 });
      if (Array.isArray(d?.lots)) lots = d.lots;
      await whRefresh();
      if (!d?.ok) { C.toast(mktErr(d)); return; }
      delete wDraft['q' + g]; delete wDraft['p' + g];
      C.toast('🏪 ' + t('k.mkt_listed', { what: w.marketIcon(g) + ' ' + fmt(Number(d.n) || 0), p: fmt(ceP(p)) }), true);
    } else if (a === 'crslist') {   // MKT-CRS: лот ресурса сорта из сумки. Сначала по закону ресурсов снимаем из сумки (потом со склада участка), сервер отказал — возвращаем в сумку
      const k = crsId(lid), n = Math.min(num(`input[data-cq="${lid}"]`), k ? crsHave(k) : 0), p = priceAt(`input[data-cp="${lid}"]`);
      if (!k || n < 1 || p < 1) { C.toast(t('k.mkt_bad')); return; }
      if (!whGoods() && n > NOWH_N()) { C.toast(mktErr({ err: 'cap', cap: NOWH_N(), wl: sqLv() })); return; }
      const fb = Math.min(n, craftResGet(k)), fw = n - fb;
      // WH-CRS 30.11 (Дрон): с торговым складом лот сорта ставится СО склада, сколько там лежит своего (сервер снимает сам); остальное — из сумки с bag:1
      const whN = whGoods() ? whMy(lid) : 0;
      if (whN >= 1) {
        const nw = Math.min(n, whN), d = await call({ op: 'list', m: mk, g: lid, n: nw, p, nm: C.user().name, w: 1 });
        if (Array.isArray(d?.lots)) lots = d.lots;
        await whRefresh();
        if (!d?.ok) { C.toast(mktErr(d)); return; }
        delete wDraft['cq' + lid]; delete wDraft['cp' + lid];
        C.toast('🏪 ' + t('k.mkt_listed', { what: w.marketIcon(lid) + ' ' + fmt(Number(d.n) || 0), p: fmt(ceP(p)) }), true);
        return;
      }
      if (!lawTakeAll([{ what: 'mkt:' + k, n: fb, have: () => craftResGet(k), take: () => { craftResTake(k, fb); }, back: (q) => craftResGive(k, q) },
        { what: 'mkt-wh:' + k, n: fw, have: () => craftWhGet(k), take: () => { craftWhTake(k, fw); }, back: (q) => craftWhGive(k, q) }])) { C.toast(t('k.mkt_bad')); return; }
      const before = new Set(lots.map((l) => l.id));
      let d = await call({ op: 'list', m: mk, g: lid, n, p, nm: C.user().name, ...(whGoods() ? { bag: 1 } : {}) });   // WH-CRS: при складе — из сумки с bag:1
      if (!d) { const v = await call({ op: 'view', m: mk }); const nl = (v?.lots as Lot[] | undefined)?.find((x) => x.s && x.g === lid && x.n === n && x.p === p && !before.has(x.id)); if (nl) d = { ok: true, n, lots: v.lots }; }   // ответ потерялся — смотрим, встал ли лот
      if (Array.isArray(d?.lots)) lots = d.lots;
      if (!d?.ok) { craftResGive(k, fb); if (fw > 0) craftWhGive(k, fw); C.toast(mktErr(d)); return; }   // BAG-CRS-CAP 28.11 (Дрон ← Дмитрий: «стали кладёт в сумку больше, чем вмещается по весу»): обратно откуда взято (было: всё в сумку)
      delete wDraft['cq' + lid]; delete wDraft['cp' + lid];
      C.toast('🏪 ' + t('k.mkt_listed', { what: w.marketIcon(lid) + ' ' + fmt(n), p: fmt(ceP(p)) }), true);
    } else if (a === 'matlist') {   // MKT-BAGMAT: металл/доски/еда из сумки при торговом складе. Сначала снимаем ношу (закон ресурсов), сервер отказал — возвращаем
      const bm = bagMat(w, !!whGoods());
      if (!bm || bm.g !== lid) return;
      const n = Math.min(num(`input[data-cq="${lid}"]`), bm.n), p = priceAt(`input[data-cp="${lid}"]`);
      if (n < 1 || p < 1) { C.toast(t('k.mkt_bad')); return; }
      if (!lawTake('mkt:' + lid, n, () => w.marketCarry()?.g === lid ? w.marketCarry()!.n : 0, () => { w.marketTakeCarry(lid, n); }, (q) => w.marketGive(lid, q))) { C.toast(t('k.mkt_bad')); return; }
      const before = new Set(lots.map((l) => l.id));
      let d = await call({ op: 'list', m: mk, g: lid, n, p, nm: C.user().name, bag: 1 });
      if (!d) { const v = await call({ op: 'view', m: mk }); const nl = (v?.lots as Lot[] | undefined)?.find((x) => x.s && x.g === lid && x.n === n && x.p === p && !before.has(x.id)); if (nl) d = { ok: true, n, lots: v.lots }; }   // ответ потерялся — смотрим, встал ли лот
      if (Array.isArray(d?.lots)) lots = d.lots;
      if (!d?.ok) { w.marketGive(lid, n); C.toast(mktErr(d)); return; }
      delete wDraft['cq' + lid]; delete wDraft['cp' + lid];
      C.toast('🏪 ' + t('k.mkt_listed', { what: w.marketIcon(lid) + ' ' + fmt(n), p: fmt(ceP(p)) }), true);
    } else if (a === 'cancel') {
      const l = lots.find((x) => x.id === lid), ck = l ? crsId(l.g) : '', room = l ? (ck ? Math.min(l.n, w.crsRoom(ck)) : w.marketRoom(l.g)) : 0;   // Дрон 20.10: снять — только сколько влезет в руки   // MKT-CRS: сорт — в сумку   // BAG-CRS-CAP 28.11: сорт — по весу, остаток в лоте
      if (!l) return;
      if (l.w && whGoods()) {   // Дрон 08.11: лот со склада — целиком обратно на склад
        const d = await call({ op: 'cancel', m: mk, lot: lid, w: 1, n: Math.max(1, room) });
        if (Array.isArray(d?.lots)) lots = d.lots;
        await whRefresh();
        if (!d?.ok) { C.toast(t('k.net_down')); return; }
        if (d.w) { C.toast(`↩️ 🏬 +${fmt(d.n)} ${w.marketIcon(d.g)}`, true); return; }
        w.marketGive(String(d.g), Number(d.n) || 0);   // склада не оказалось — сервер отдал в руки, как раньше
        C.toast(`↩️ +${fmt(d.n)} ${w.marketIcon(d.g)}`, true);
        return;
      }
      if (room < 1) { C.toast(t('k.mkt_hands')); return; }
      const d = await call({ op: 'cancel', m: mk, lot: lid, n: Math.min(l.n, room) });
      if (Array.isArray(d?.lots)) lots = d.lots;
      if (!d?.ok) { C.toast(t('k.net_down')); return; }
      if (ck) craftResGive(ck, Number(d.n) || 0); else w.marketGive(String(d.g), Number(d.n) || 0);
      C.toast(`↩️ +${fmt(d.n)} ${w.marketIcon(d.g)}` + (ck && (Number(d.n) || 0) < l.n ? ` · ${L('остальное в лоте: сумка полна', 'rest stays listed: bag full')}` : ''), true);   // BAG-CRS-CAP 28.11
    }
  } finally { busy = false; if (mode) render(); }
}

async function claim(): Promise<void> {
  const w = C?.world();
  if (!w) return;
  const d = await call({ op: 'claim' });
  if (!d?.ok || !(Number(d.g) > 0)) return;
  w.marketEarn(d.g);
  C!.toast('🏪 ' + t('k.mkt_sold', { n: fmt(Number(d.g)) }), true);
}

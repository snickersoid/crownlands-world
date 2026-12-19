// IMK 30.11.2026 (Дрон: «Сделать всем торговцам на телегах рынок вещей, у них появляется вклад рынок, и игроки могут выставлять туда только
// эксклюзивные вещи. Сделать разделы по оружию, по вещам, по категориям. У всех торговцев один рынок»): вкладка «🏪 Рынок» лавок торговцев
// (shop-grades-ui.ts, merch.ts). Сервер (mp-server/imk.mjs) — судья по лотам и золоту; здесь только витрина и сумка:
//  · выставить: перед запросом профиль отправляется сразу (flushNow) — сервер сверяет штуку с зеркалом профиля, после ok штука убирается из сумки;
//  · купить/снять: после ok вещь ложится в сумку плиткой (imkHook.give — как вещь с земли) и выдача подтверждается (imk_ack);
//  · ответ не дошёл — повтор тем же ключом повтора; оплаченное, не дошедшее до клиента, лежит на сервере в выдаче и приходит
//    следующим imk_view / merch_view (imkDeliver); выданное помним (surv:kw-imk-got) и узнаём по снимку вещи в сумке — дважды не кладём;
//  · свой лот, чья штука ещё лежит в сумке (ответ imk_list тогда не дошёл), убирается из сумки при обновлении витрины.
// IMK-FEE 30.11 (Дрон: «Комиссия 10%»): комиссия рынка приходит с сервера (imk_view fee, %) — удерживается с продавца (продавцу цена − комиссия),
//  покупатель платит цену лота; тексты витрины, «Выставить», подтверждения и истории продаж («📦 Мои лоты»).
import { flushNow } from './profile-sync';
import { currentLang } from './i18n';
import { haptic } from './ui/apple-polish';

type GS = Record<string, unknown>;
export interface ImkIt { id: string; r?: string; ex: number; mk?: string; d?: number; ts?: number }
export interface ImkBagIt { u: string; r: string; id: string; name: string; ico: string; ex: number; mk: string; d: number; ts: number }
export interface ImkLot { id: string; r: string; it: ImkIt; p: number; t: number; c: string; s: string; nm: string; mine?: number; u?: string }
export interface ImkPend { k: string; st: string; lot: string; it: ImkIt; p?: number }
interface ImkView { lots: ImkLot[]; sold: { t: number; it: ImkIt; p: number; lot: string; fee?: number; net?: number }[]; n: number; my: number; max: number; maxp: number; fee: number; bal: number; cat: string; mine: number }
/** Мир (kingdoms.ts): что лежит в сумке (✨ не надетое), снять штуку, положить вещь, имя и картинка вещи. */
export const imkHook: { list?: () => ImkBagIt[]; take?: (u: string) => string; give?: (it: ImkIt) => 'ok' | 'have' | 'fail'; look?: (id: string, r: string) => { name: string; ico: string } | null } = {};
export interface ImkHost {
  /** POST /nl/act с телом { op, …, mer } (лавка торговца). */
  post: (b: GS) => Promise<GS>;
  toast: (s: string) => void;
  render: () => void;
  ask: (txt: string, ok: string, run: () => Promise<void>) => void;
  money: (n: number) => string;
  sync: (cb: () => void) => void;
  /** Текст ошибки витрины (ошибки торговца: merch_far, shop_stop…). */
  err: (r: GS | null) => string;
  stats: (r: string) => string[];
}

let H: ImkHost | null = null, netErr = false, cssOn = false, inputOn = false;
const S = { sub: 'all', sort: 'p', view: null as ImkView | null, busy: false, active: false, timer: 0, at: 0, tryAt: 0, price: {} as Record<string, string>, keys: {} as Record<string, string> };
const GOT_LS = 'surv:kw-imk-got';
const gotGet = (): Set<string> => { try { const a: unknown = JSON.parse(localStorage.getItem(GOT_LS) || '[]'); return new Set(Array.isArray(a) ? a.map(String) : []); } catch { return new Set(); } };
const gotAdd = (k: string): void => { try { localStorage.setItem(GOT_LS, JSON.stringify([...gotGet(), k].slice(-200))); } catch { /* */ } };
const ru = (): boolean => currentLang() === 'ru';
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]!);
const nkey = (p: string): string => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
const CATS = ['all', 'wpn', 'arm', 'tool', 'food', 'jwl'];
const CAT_NM: Record<string, [string, string]> = { all: ['Все', 'All'], wpn: ['⚔️ Оружие', '⚔️ Weapons'], arm: ['🛡️ Броня', '🛡️ Armor'], tool: ['⛏️ Инструменты', '⛏️ Tools'], food: ['🍲 Блюда', '🍲 Dishes'], jwl: ['💍 Странник', '💍 Wanderer'] };
const SEC_ORDER = ['sw', 'bow', 'staff', 'club', 'sling', 'plate', 'chain', 'lth', 'rlt', 'shd', 'axe', 'pick', 'sick', 'dish', 'jwl'];
const SEC_NM: Record<string, [string, string]> = { sw: ['Мечи и скипетры', 'Swords & scepters'], bow: ['Луки и арбалеты', 'Bows & crossbows'], staff: ['Посохи', 'Staves'], club: ['Дубинки', 'Clubs'], sling: ['Пращи', 'Slings'],
  plate: ['Латы', 'Plate'], chain: ['Кольчуга', 'Chainmail'], lth: ['Кожа', 'Leather'], rlt: ['Крепленая кожа', 'Reinforced leather'], shd: ['Щиты', 'Shields'], axe: ['Топоры', 'Axes'], pick: ['Кирки', 'Pickaxes'], sick: ['Серпы', 'Sickles'], dish: ['Блюда', 'Dishes'], jwl: ['Доспех и украшения Странника', 'Wanderer gear & trinkets'] };

function errTxt(r: GS | null): string {
  const e = String(r?.error || ''), R = ru(), n = r?.need != null ? H?.money(Number(r.need)) || '' : '';
  const max = Number(S.view?.max) || 10;
  const M: Record<string, string> = {
    imk_nobag: R ? 'Этой вещи уже нет в сумке — витрина обновлена, попробуй ещё раз' : 'This item is no longer in your bag — refreshed, try again',
    imk_not_ex: R ? 'На рынок выставляют только ✨ эксклюзивы' : 'Only ✨ exclusives can be listed',
    imk_gone: R ? 'Лот уже куплен или снят' : 'This lot is already sold or withdrawn',
    imk_own: R ? 'Это твой собственный лот' : 'This is your own lot',
    imk_max: R ? `Не больше ${max} лотов у одного игрока` : `No more than ${max} lots per player`,
    imk_price: R ? 'Цена — целое число от 1 до 1 000 000 🪙' : 'Price is a whole number from 1 to 1,000,000 🪙',
    imk_isle: R ? 'Продавец на Нуб-острове и упрётся в лимит золота острова — покупка не пройдёт' : 'The seller is on the Novice Island at the gold cap — the purchase cannot go through',
    imk_broken: R ? 'Сломанную вещь выставить нельзя' : 'A broken item cannot be listed',
    imk_rate: R ? 'Слишком быстро — подожди немного' : 'Too fast — wait a moment',
    imk_nogold: R ? `Не хватает золота${n ? ` (нужно ${n})` : ''}` : `Not enough gold${n ? ` (need ${n})` : ''}`,
    imk_dup: R ? 'Эта штука уже была на рынке' : 'This item has already been on the market',
    imk_fail: R ? 'Покупка не прошла, золото не двигалось' : 'The purchase failed, no gold moved',
    imk_off: R ? 'Рынок вещей выключен' : 'The item market is off',
    imk_bad: R ? 'Не понял запрос — попробуй ещё раз' : 'Bad request — try again',
  };
  return M[e] || H?.err(r) || e;
}

/** Запрос к серверу. null — ошибка (сервер ответил ошибкой — текст показан; связи не было — netErr, можно повторить тем же ключом). */
async function post(b: GS, quiet = false): Promise<GS | null> {
  if (!H || S.busy) return null;
  S.busy = true; netErr = false;
  try {
    const r = (await H.post(b)) as GS | null;
    if (!r?.ok) { if (!quiet) { haptic('error'); H.toast('⚠️ ' + errTxt(r)); } return null; }
    if (!quiet) haptic('success');
    return r;
  } catch {
    netErr = true; if (!quiet) H.toast('⚠️ ' + (ru() ? 'Нет связи — попробуй ещё раз' : 'No connection — try again')); return null;
  } finally {
    S.busy = false;
    if (H && !quiet) { H.sync(() => H?.render()); H.render(); }
  }
}
/** До 3 попыток тем же ключом повтора, пока нет связи (сервер отвечает на повтор тем же результатом). k — ключ, которым ушло. */
async function postRetry(tag: string, mk: (k: string) => GS): Promise<{ r: GS | null; k: string }> {
  const k = S.keys[tag] || (S.keys[tag] = nkey(tag.slice(0, 2)));
  let r = await post(mk(k));
  for (let i = 0; i < 2 && !r && netErr; i++) { await sleep(1500); r = await post(mk(k), true); }
  if (r) delete S.keys[tag];
  return { r, k };
}

// ── выдача (купленное / снятое с продажи): в сумку один раз, затем imk_ack ──
async function deliverOne(e: ImkPend, ack: (k: string) => Promise<unknown>, say: boolean): Promise<boolean> {
  if (!imkHook.give || !e.k) return false;
  if (!gotGet().has(e.k)) {
    const g = imkHook.give(e.it);
    if (g === 'fail') return false;   // не положилась — ждёт на сервере, придёт снова
    gotAdd(e.k);
    if (say) { const nm = imkHook.look?.(e.it.id, String(e.it.r || e.it.id))?.name || e.it.id; H?.toast((e.st === 'buy' ? '🛒 ' : '↩️ ') + (ru() ? `${e.st === 'buy' ? 'Куплено' : 'Возвращено с рынка'}: ✨ ${nm} +${e.it.ex}% — в сумке` : `${e.st === 'buy' ? 'Bought' : 'Returned from the market'}: ✨ ${nm} +${e.it.ex}% — in your bag`)); }
  }
  await ack(e.k);
  return true;
}
/** Выдача вне витрины (merch.ts: merch_view принёс imk.pend). */
export async function imkDeliver(pend: ImkPend[], ack: (k: string) => Promise<unknown>): Promise<void> {
  if (!Array.isArray(pend) || !pend.length || !imkHook.give) return;
  for (const e of pend) await deliverOne(e, ack, true);
}

// ── витрина ──
const curCat = (): string => (CATS.includes(S.sub) ? S.sub : '');
const curMine = (): number => (S.sub === 'mine' || S.sub === 'sell' ? 1 : 0);
const ackRaw = (k: string): Promise<unknown> => H?.post({ op: 'imk_ack', k }) ?? Promise.resolve(null);
async function fetchView(force = false): Promise<void> {
  if (!H || S.busy) return;
  const cat = curCat(), mine = curMine(), t = Date.now();
  if (!force && S.view && S.view.cat === cat && S.view.mine === mine && t - S.at < 8000) return;
  if (!force && t - S.tryAt < 3000) return;
  S.tryAt = t;
  const r = await post({ op: 'imk_view', cat, mine }, true);
  if (!r?.ok || !H) return;
  const lots = (Array.isArray(r.lots) ? r.lots : []) as ImkLot[], sold = (Array.isArray(r.sold) ? r.sold : []) as ImkView['sold'], pend = (Array.isArray(r.pend) ? r.pend : []) as ImkPend[];
  const before = JSON.stringify([S.view?.lots, S.view?.sold, S.view?.n, S.view?.my]);
  S.view = { lots, sold, n: Number(r.n) || 0, my: Number(r.my) || 0, max: Number(r.max) || 10, maxp: Number(r.maxp) || 1000000, fee: Number(r.fee) || 0, bal: Number(r.bal) || 0, cat, mine };   // IMK-FEE: комиссия рынка в % — с сервера
  S.at = Date.now();
  // самовосстановление: лот мой, а его штука всё ещё лежит в сумке — ответ imk_list тогда не дошёл, штука принадлежит лоту
  const mineU = new Set(lots.filter((l) => l.mine && l.u).map((l) => String(l.u)));
  if (mineU.size) for (const q of imkHook.list?.() || []) if (mineU.has(q.u)) imkHook.take?.(q.u);
  if (pend.length) await imkDeliver(pend, ackRaw);
  const after = JSON.stringify([lots, sold, S.view.n, S.view.my]);
  if (before !== after || force) { const ae = document.activeElement as HTMLElement | null; if (!(ae && ae.classList && ae.classList.contains('imk-pf'))) H.render(); }
}

const chip = (sub: string, label: string): string => `<button class="sg-b2 sm imk-chip${S.sub === sub ? ' on' : ''}" data-a="imktab:${sub}">${label}</button>`;
function lotCard(l: ImkLot, R: boolean): string {
  const lk = imkHook.look?.(l.it.id, l.r), name = lk?.name || l.r, ico = lk?.ico || '✨', money = H?.money(l.p) || String(l.p);
  const d = typeof l.it.d === 'number' && l.it.d < 100 ? ` · 🔧 ${Math.round(l.it.d)}%` : '';
  const desc = `✨ +${l.it.ex}%${l.it.mk ? ` · 🔏 ${l.it.mk}` : ''}${d} · 🏪 ${l.nm}`;
  const st = (H?.stats(l.r) || []).map((q) => `<span${q.startsWith('👉') ? ' class="w"' : q.startsWith('🔒') ? ' class="l"' : ''}>${esc(q)}</span>`).join('');
  const row = l.mine
    ? `<b class="imk-p">${esc(money)}</b><input class="imk-pf" data-key="l:${esc(l.id)}" inputmode="numeric" maxlength="7" placeholder="🪙" data-a="nop" value="${esc(S.price['l:' + l.id] || '')}"><button class="sg-b2 sm" data-a="imkprice:${esc(l.id)}">${R ? 'Цена' : 'Price'}</button><button class="sg-b2 sm" data-a="imkcancel:${esc(l.id)}">${R ? 'Снять' : 'Withdraw'}</button>`
    : `<button class="sg-b1 sm" data-a="imkbuy:${esc(l.id)}">${R ? 'Купить' : 'Buy'} · ${esc(money)}</button>`;
  return `<div class="sg-gc mr-gc imk-lot"><div class="mr-pv">${ico}</div><div class="mr-gi"><div class="n"><span>${esc(name)}</span></div><div class="d">${esc(desc)}</div>${st ? `<div class="mr-st">${st}</div>` : ''}<div class="row">${row}</div></div></div>`;
}
function bagCard(x: ImkBagIt, can: boolean, R: boolean): string {
  const row = `<input class="imk-pf" data-key="u:${esc(x.u)}" inputmode="numeric" maxlength="7" placeholder="🪙" data-a="nop" value="${esc(S.price['u:' + x.u] || '')}">` +
    (can ? `<button class="sg-b1 sm" data-a="imklist:${esc(x.u)}">${R ? 'Выставить' : 'List'}</button>` : `<span class="sg-paused sm">${R ? 'Лимит лотов' : 'Lot limit'}</span>`);
  return `<div class="sg-gc mr-gc imk-bag"><div class="mr-pv">${x.ico}</div><div class="mr-gi"><div class="n"><span>${esc(x.name)}</span></div><div class="d">✨ +${x.ex}%${x.mk ? ` · 🔏 ${esc(x.mk)}` : ''}${x.d < 100 ? ` · 🔧 ${x.d}%` : ''}</div><div class="row">${row}</div></div></div>`;
}
function marketHtml(R: boolean, v: ImkView): string {
  const lots = v.lots.slice();
  if (S.sort === 'p') lots.sort((a, b) => a.p - b.p || a.t - b.t); else lots.sort((a, b) => b.t - a.t || a.p - b.p);
  if (!lots.length) return `<div class="sg-list"><div class="sg-note">${esc(R ? 'Здесь пока пусто. Выставить свой ✨ эксклюзив можно во вкладке «Выставить».' : 'Nothing here yet. List your own ✨ exclusive in the “List” tab.')}</div><div class="sg-empty">${R ? 'Лотов нет' : 'No lots'}</div></div>`;
  const parts: string[] = [];
  for (const s of SEC_ORDER) {
    const xs = lots.filter((l) => l.s === s); if (!xs.length) continue;
    parts.push(`<div class="sg-sec">${esc((SEC_NM[s] || [s, s])[R ? 0 : 1])}</div><div class="sg-gg">${xs.map((l) => lotCard(l, R)).join('')}</div>`);
  }
  const feeNote = v.fee > 0 ? `<div class="sg-note">${esc(R ? `Комиссия торговцев ${v.fee}% удерживается с продавца — ты платишь цену лота.` : `The merchants’ commission of ${v.fee}% is withheld from the seller — you pay the lot price.`)}</div>` : '';   // IMK-FEE 30.11 (Дрон: «Комиссия 10%»)
  return `<div class="sg-list">${feeNote}${parts.join('')}</div>`;
}
function mineHtml(R: boolean, v: ImkView): string {
  const lots = v.lots.filter((l) => l.mine).sort((a, b) => a.t - b.t);
  const sold = v.sold.map((e) => { const nm = imkHook.look?.(e.it.id, String(e.it.r || e.it.id))?.name || e.it.id; const f = Number(e.fee) || 0, net = Number(e.net) || (e.p - f); const cut = f ? esc(` · ${R ? 'комиссия' : 'commission'} −${H?.money(f) || String(f)} · ${R ? 'в сумку' : 'to bag'} ${H?.money(net) || String(net)}`) : '';   // IMK-FEE: продано — комиссия и сколько пришло в сумку
    return `<div class="imk-sold">✅ ✨ ${esc(nm)} +${e.it.ex}% → ${esc(H?.money(e.p) || String(e.p))}${cut} · ${new Date(e.t).toLocaleString([], { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div>`; }).join('');
  return `<div class="sg-list">` +
    `<div class="sg-note">${esc(R ? `Твои лоты: ${lots.length} из ${v.max}. Смена цены и снятие — бесплатно, вещь возвращается в сумку.` : `Your lots: ${lots.length} of ${v.max}. Price changes and withdrawal are free, the item returns to your bag.`)}</div>` +
    (lots.length ? `<div class="sg-gg">${lots.map((l) => lotCard(l, R)).join('')}</div>` : `<div class="sg-empty">${R ? 'Ты ничего не выставил' : 'You have listed nothing'}</div>`) +
    (sold ? `<div class="sg-sec">${R ? 'Продано' : 'Sold'}</div>${sold}` : '') + `</div>`;
}
function sellHtml(R: boolean, v: ImkView | null): string {
  const L = imkHook.list?.() || [], mine = v ? v.my : 0, max = v?.max || 10, can = mine < max;
  const fee = v?.fee || 0;   // IMK-FEE 30.11 (Дрон: «Комиссия 10%»): комиссия с продавца, покупатель платит цену лота
  const head = `<div class="sg-note">${esc(R ? `На общий рынок торговцев принимаются только ✨ эксклюзивы из сумки (не надетые), до ${max} лотов. ${fee ? `Комиссия торговцев ${fee}%: покупатель платит цену, тебе в сумку идёт ${100 - fee}%.` : 'Комиссии нет: покупатель платит золотом в твою сумку.'}` : `Only ✨ exclusives from your bag (not worn) can be listed on the merchants’ shared market, up to ${max} lots. ${fee ? `Merchants’ commission ${fee}%: the buyer pays the price, ${100 - fee}% goes into your bag.` : 'No commission: the buyer pays gold straight into your bag.'}`)}</div>`;
  if (!L.length) return `<div class="sg-list">${head}<div class="sg-empty">${R ? 'В сумке нет ✨ эксклюзивов' : 'No ✨ exclusives in your bag'}</div></div>`;
  return `<div class="sg-list">${head}<div class="sg-gg">${L.map((x) => bagCard(x, can, R)).join('')}</div></div>`;
}
export function imkMain(): string {
  const R = ru(), v = S.view, cat = curCat(), mineQ = curMine();
  if (!S.busy && (!v || v.cat !== cat || v.mine !== mineQ || Date.now() - S.at > 15000)) void fetchView();
  const mine = v?.my || 0, bag = imkHook.list?.().length || 0;
  const bar = `<div class="imk-bar">${CATS.map((c) => chip(c, (CAT_NM[c] || [c, c])[R ? 0 : 1])).join('')}` +
    chip('mine', `${R ? '📦 Мои лоты' : '📦 My lots'}${v ? ` (${mine})` : ''}`) + chip('sell', `${R ? '✨ Выставить' : '✨ List'}${bag ? ` (${bag})` : ''}`) +
    (cat ? `<button class="sg-b2 sm imk-chip${S.sort === 'p' ? ' on' : ''}" data-a="imksort:p">🪙</button><button class="sg-b2 sm imk-chip${S.sort === 't' ? ' on' : ''}" data-a="imksort:t">🆕</button>` : '') + `</div>`;
  const body = S.sub === 'sell' ? sellHtml(R, v) : S.sub === 'mine' ? (v ? mineHtml(R, v) : `<div class="sg-list"><div class="sg-empty">${R ? '⏳ Загружаю…' : '⏳ Loading…'}</div></div>`) : (v ? marketHtml(R, v) : `<div class="sg-list"><div class="sg-empty">${R ? '⏳ Загружаю рынок…' : '⏳ Loading the market…'}</div></div>`);
  return `<div class="imk-wrap">${bar}${body}</div>`;
}

// ── действия ──
function askList(u: string): void {
  const R = ru(), x = imkHook.list?.().find((q) => q.u === u); if (!x || !H) return;
  const p = Number(S.price['u:' + u]) || 0;
  if (!(p >= 1 && p <= 1e6)) { H.toast('⚠️ ' + errTxt({ error: 'imk_price' })); return; }
  const fee = S.view?.fee || 0, net = p - Math.floor(p * fee / 100);   // IMK-FEE: подсказка о комиссии в подтверждении
  const fz = fee ? (R ? ` При продаже комиссия ${fee}%: тебе в сумку ${H.money(net)}.` : ` On sale the ${fee}% commission leaves you ${H.money(net)}.`) : '';
  H.ask(esc(R ? `Выставить «${x.name}» ✨ +${x.ex}% на рынок торговцев за ${H.money(p)}?${fz}` : `List “${x.name}” ✨ +${x.ex}% on the merchants’ market for ${H.money(p)}?${fz}`), R ? 'Выставить' : 'List', async () => {
    const y = imkHook.list?.().find((q) => q.u === u); if (!y) return;   // пока думал — надел, выбросил, продал
    await flushNow();   // зеркало профиля на сервере — откуда сервер читает сумку
    const run = (): Promise<{ r: GS | null; k: string }> => postRetry('list:' + u, (kk) => ({ op: 'imk_list', u, p, k: kk }));
    let r = (await run()).r;
    if (!r && !netErr) { await sleep(1500); await flushNow(); r = (await run()).r; }   // зеркало не успело — ещё раз
    if (!r) return;
    delete S.price['u:' + u];
    const lot = String(r.lot || '');
    const e = imkHook.take?.(u) ?? 'gone';
    if (e && !(e === 'gone' && r.dup)) {   // не убралась из сумки (надета) или её уже не было, а лот появился — лот сразу снять, штука остаётся у игрока
      const k2 = nkey('cx'); gotAdd(k2);
      await post({ op: 'imk_cancel', lot, k: k2 }, true);
      H?.toast('⚠️ ' + (R ? 'Вещь не ушла на рынок: она надета или её уже нет в сумке' : 'The item did not go to the market: it is worn or no longer in your bag'));
    } else if (r.it) H?.toast('✨ ' + (R ? `Выставлено: ${y.name} за ${H?.money(Number(r.p) || p)}` : `Listed: ${y.name} for ${H?.money(Number(r.p) || p)}`));
    await fetchView(true);
  });
}
function askBuy(lot: string): void {
  const R = ru(), l = S.view?.lots.find((q) => q.id === lot); if (!l || !H) return;
  const nm = imkHook.look?.(l.it.id, l.r)?.name || l.r;
  H.ask(esc(R ? `Купить «${nm}» ✨ +${l.it.ex}%${l.it.mk ? ` 🔏 ${l.it.mk}` : ''} у ${l.nm} за ${H.money(l.p)}?` : `Buy “${nm}” ✨ +${l.it.ex}%${l.it.mk ? ` 🔏 ${l.it.mk}` : ''} from ${l.nm} for ${H.money(l.p)}?`), R ? 'Купить' : 'Buy', async () => {
    const { r, k } = await postRetry('buy:' + lot, (kk) => ({ op: 'imk_buy', lot, k: kk }));
    if (!r || !r.it) return;
    await deliverOne({ k, st: 'buy', lot, it: r.it as ImkIt, p: Number(r.p) || 0 }, ackRaw, true);
    await fetchView(true);
  });
}
function askCancel(lot: string): void {
  const R = ru(), l = S.view?.lots.find((q) => q.id === lot && q.mine); if (!l || !H) return;
  const nm = imkHook.look?.(l.it.id, l.r)?.name || l.r;
  H.ask(esc(R ? `Снять «${nm}» с рынка? Вещь вернётся в сумку.` : `Withdraw “${nm}” from the market? The item returns to your bag.`), R ? 'Снять' : 'Withdraw', async () => {
    const { r, k } = await postRetry('cancel:' + lot, (kk) => ({ op: 'imk_cancel', lot, k: kk }));
    if (!r || !r.it) return;
    delete S.price['l:' + lot];
    await deliverOne({ k, st: 'ret', lot, it: r.it as ImkIt }, ackRaw, true);
    await fetchView(true);
  });
}
async function doPrice(lot: string): Promise<void> {
  const p = Number(S.price['l:' + lot]) || 0;
  if (!(p >= 1 && p <= 1e6)) { H?.toast('⚠️ ' + errTxt({ error: 'imk_price' })); return; }
  const r = await post({ op: 'imk_price', lot, p });
  if (!r) return;
  delete S.price['l:' + lot];
  await fetchView(true);
}
export async function imkAct(k: string, v: string): Promise<void> {
  if (k === 'imktab') { S.sub = v; S.view = null; H?.render(); await fetchView(true); return; }
  if (k === 'imksort') { S.sort = v; H?.render(); return; }
  if (k === 'imkrefresh') { await fetchView(true); return; }
  if (k === 'imklist') { askList(v); return; }
  if (k === 'imkbuy') { askBuy(v); return; }
  if (k === 'imkcancel') { askCancel(v); return; }
  if (k === 'imkprice') { await doPrice(v); return; }
}

export const IMK_CSS = `
.sg-full .sg-tabs{overflow-x:auto;justify-content:flex-start;scrollbar-width:none}
.sg-full .sg-tabs::-webkit-scrollbar{display:none}
.sg-full .sg-tabs::before,.sg-full .sg-tabs::after{content:'';margin:auto}
.sg-full .sg-tabs button{flex:0 0 auto}
.sg-full .sg-top .sg-ttl{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.sg-full .sg-tabs{flex:1 0 auto}
.sg-full .imk-wrap{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0}
.sg-full .imk-bar{display:flex;gap:4px;align-items:center;flex-wrap:wrap;margin:0 2px 4px;flex:none}
.sg-full .imk-chip{flex:0 0 auto}
.sg-full .imk-chip.on{background:linear-gradient(180deg,#f4dc92,#c9912e);color:#2a1d05;border-color:#f4dc92}
.sg-full .imk-lot .imk-p{color:#f4dc92;font-weight:400;font-size:12px;white-space:nowrap}
.sg-full .imk-pf{flex:0 1 88px;width:88px;min-width:64px;padding:4px 6px;border-radius:5px;border:1px solid #c9a24a;background:rgba(0,0,0,.4);color:#fff6dc;font:inherit;font-size:11px;user-select:text;-webkit-user-select:text}
.sg-full .imk-sold{font-size:11px;color:#cdbb94;padding:2px 0}
/* IMK-FIT 30.11: узкий экран (телефон в портрете) — ряд вкладок переносится под заголовок на всю ширину и прокручивается */
@media (max-width:560px){.sg-full .sg-top{flex-wrap:wrap;height:auto;min-height:36px;row-gap:2px}
.sg-full .sg-top .sg-ttl{flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis}
.sg-full .sg-tabs{order:4;flex:1 0 100%}
.sg-full .sg-tabs::before,.sg-full .sg-tabs::after{content:none}}
`;
export function imkCss(): void {   // IMK-FIT: вызывается и при открытии лавки торговца — ряд вкладок прокручивается с первого кадра
  if (!cssOn) { cssOn = true; const el = document.createElement('style'); el.id = 'imk-ui-css'; el.textContent = IMK_CSS; document.head.appendChild(el); }
  if (!inputOn) {   // поле цены живёт в перерисовываемом innerHTML — значение держим здесь
    inputOn = true;
    document.addEventListener('input', (e) => { const el = e.target as HTMLInputElement | null; const key = el?.dataset?.key; if (key && el?.classList?.contains('imk-pf')) S.price[key] = el.value.replace(/\D/g, '').slice(0, 7); }, true);
  }
}
/** Витрина открылась на вкладке рынка: хозяин окна, опрос каждые 15 с, выдача ждущего. */
export function imkEnter(h: ImkHost): void {
  H = h; S.active = true; imkCss();
  if (!S.timer) S.timer = window.setInterval(() => { if (S.active) void fetchView(); }, 15000);
  if (!S.view || S.view.cat !== curCat() || S.view.mine !== curMine() || Date.now() - S.at > 10000) void fetchView(true);
}
export function imkLeave(): void { S.active = false; if (S.timer) { window.clearInterval(S.timer); S.timer = 0; } }
/** Тестам и роботам: текущая витрина. */
export const imkState = (): { sub: string; view: ImkView | null; busy: boolean } => ({ sub: S.sub, view: S.view, busy: S.busy });

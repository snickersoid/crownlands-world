// Олег 20.10: Рынок рабов — окна и сеть. Загон и рабы в мире — environment/slave-pens.ts, сервер — mp-server/slaves.mjs.
// Подошёл к рабу в загоне — кнопка «💬 <имя>» (столбик #kg-lact): окно разговора, цена, «Купить» (золото из кошеля 👛,
// разработчикам бесплатно). Купленные — в «Люди» (веер), раздел «Рабы»: рабочий встаёт на место работника лорда
// (до 6 мест, разряд даёт скорость, как у работников), Торговца/Торговку назначают на рынок, дают бюджет и товар
// (готовый материал из рук), ставят цены продажи и покупки — дальше торгуют сами (сервер, раз в 20 с).
// Там же: с Домом 3 уровня спутника (Ингрид / Эрик) можно переименовать.
import type { KingdomWorld, TradeWhProv } from './kingdom-world';
import { t, currentLang } from './i18n';
import { fmtCr, ceP, ceToR, ceGold } from './crown-econ';   // CE-NL2
import { foodTierTxt } from './food';   // FOOD 20.11
import { craftResGive } from './craft';   // WH-CRS 30.11: сорт с торгового склада — в сумку
const ceOn = (): boolean => { try { return !!(window as unknown as { __kw?: { ceOn?: boolean } }).__kw?.ceOn; } catch { return false; } };
const gp = (n: number): string => ceOn() ? `${fmtCr(n)} CROWN` : `${fmt(n)} 🪙`;   // Дрон 03.11: цены рабов в режиме CROWN сразу в CROWN (без 🪙, иначе перевод ещё раз делит на 100)
const gdc = (n: number): string => { try { return (window as unknown as { __kw?: { ceOn?: boolean } }).__kw?.ceOn ? fmtCr(n) : Math.floor(n).toLocaleString('ru-RU'); } catch { return String(n); } };
import { slvName, type SlaveInfo, type TraderInfo } from './environment/slave-pens';

interface Ctx { overlay: () => HTMLElement | null; world: () => KingdomWorld | null; toast: (m: string, good?: boolean) => void; api: () => string; user: () => { id: string; name: string } }
interface TrState { m: string; b: number; st: Record<string, number>; ps: Record<string, number>; pb: Record<string, number>; spent: number; cash?: number }
interface Own extends SlaveInfo { at: number; ws?: number; tr?: TrState; fw?: number }
interface WhInfo { lv: number; st: Record<string, number>; my?: Record<string, number>; kg: number; cap: number; lk?: number; ue?: number; ul?: number; c?: number }   // CE-TWC: c — касса склада   // Дрон 07.11 (TW): торговый склад
interface View { ok: boolean; err?: string; dup?: number; free: boolean; pens: Record<string, SlaveInfo[]>; own: Own[]; trs: TraderInfo[]; s?: Own; cost?: number; g?: number | string; n?: number; wh?: WhInfo | null; whp?: number; up?: number; back?: number; nb?: number }

const GOODS = ['mat:mine', 'mat:saw', 'mat:mill'];
const GOOD_NM: Record<string, [string, string]> = { mine: ['Металл', 'Metal'], saw: ['Доски', 'Planks'], mill: ['Готовая еда', 'Food'] };   // Дрон 04.11: компактные строки цен торговца
const MKTS = ['bor', 'niva', 'kryazh', 'kagun'];
const RU = (): boolean => currentLang() === 'ru';
const L = (ru: string, en: string): string => (RU() ? ru : en);
const esc = (v: string): string => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fmt = (n: number): string => Math.floor(n).toLocaleString('ru-RU');
const TIER = (): string[] => [L('бедный', 'poor'), L('средний', 'skilled'), L('богатый', 'master')];
const TIER_K = ['', ' · +10% ' + '⚡', ' · +20% ' + '⚡'];
const kindName = (s: { k: string; t: number }): string => (s.k === 'trader' ? L('Торговец', 'Merchant') : s.k === 'trader_w' ? L('Торговка', 'Merchant woman') : L('Рабочий', 'Worker') + ' (' + TIER()[s.t] + ')');
const kindIcon = (s: { k: string; t: number }): string => (s.k === 'trader' ? '🧑‍💼' : s.k === 'trader_w' ? '👩‍💼' : ['🧑‍🌾', '🧑‍🔧', '🧔'][s.t] || '👷');   // FOOD 20.11: три разряда — свои значки (Gemini)
const mktName = (k: string): string => t('k.cont_' + k);
// Дрон 05.11: товар и деньги торговца лежат на его рынке — отдать и забрать только там
const trErr = (d: View | null, s?: Own): string => !d ? t('k.net_down') : d.err === 'far' ? '🏪 ' + L(`Подойдите к рынку ${s?.tr?.m ? mktName(s.tr.m) : ''}: товар и деньги лежат у торговца там.`, `Go to the ${s?.tr?.m ? mktName(s.tr.m) : ''} market: goods and money are kept by the merchant there.`)
  : d.err === 'holds' ? '📦 ' + L('Сначала заберите у торговца товар и выручку на его рынке.', 'First take the goods and income from the merchant at their market.')
  : d.err === 'no_crown' ? '🧰 ' + L('На складе не хватает CROWN: пополнение берёт деньги только со склада. Переложите нужную сумму из сумки на склад.', 'Not enough CROWN in storage: top-up uses storage only. Move the amount from your bag to storage first.')   // CE-MER
  : d.err === 'whmy' ? '🏬 ' + L('Через торговцев выставляется только товар своего материка: свой и купленный на рынках родного материка. Купленное на других материках можно забрать в руки и пустить в дело, но не выставить.', 'Merchants list only goods of your home continent: your own and bought on its markets. Goods bought on other continents can be taken and used, but not listed.')   // OWN-SELL
  : d.err === 'rate' ? '⏳ ' + L('Слишком часто, подождите минуту.', 'Too fast, wait a minute.')
  : d.err === 'isle_cap' ? '🏝 ' + L('На острове лимит CROWN: заберите деньги торговца на материке.', 'Island CROWN limit: take the merchant money on the mainland.')
  : d.err === 'handscap' ? '🏬 ' + L('Суточный потолок товара «из рук» исчерпан: продолжите завтра.', 'Daily limit for hand-carried goods reached: continue tomorrow.')   // BRAIN-0 E6/E7
  : d.err === 'follow' ? '🚶 ' + L('Торговец ещё идёт за вами: подождите, пока он придёт.', 'The merchant is still walking to you.')
  : d.err === 'bad_amount' || d.err === 'bad_key' ? '⚠️ ' + L('Впишите сумму и попробуйте ещё раз.', 'Enter an amount and try again.') : t('k.net_down');

let C: Ctx | null = null, el: HTMLElement | null = null, btn: HTMLButtonElement | null = null;
let V: View | null = null, talk: { pen: string; s: SlaveInfo } | null = null, busy = false, timers: number[] = [];
let lastView = 0, slotsSent = '', arriving = false;
let whOpenWas = false;   // TW
// Дрон 05.11 (2): «поставил на скупку — опять не сохранилось». Поля цен жили во вкладке «Люди», которая обновляется
// каждые 4 с, и набранное терялось (на сервер не доходило ничего). Теперь цены вводятся в отдельном окошке поверх игры:
// его никто не перерисовывает, «Сохранить» ждёт ответа сервера и сверяет записанные цифры.
// Числа — в тех же 🪙, что показывает рынок (ceP), на сервер уходят его единицы (ceToR).
let dlg: HTMLElement | null = null;
// Дрон 05.11 (5): в режиме CROWN рынок пишет цены дробными CROWN (0,3 CROWN за шт.), а поле брало целые 🪙 — «0,3» округлялось в 0 и сохранялся ноль.
// Теперь поле в тех же CROWN, что на рынке, с запятой; на сервер уходят реальные центы.
const U = (): string => (ceOn() && !ceGold() ? 'CROWN' : '🪙');
const pShow = (r: number): string => (ceOn() ? fmtCr(r || 0).replace(/\s/g, '') : String(ceP(r || 0)));
const pIn = (v: number): number => (!(v > 0) ? 0 : ceGold() ? toR(Math.floor(v)) : ceOn() ? Math.max(1, Math.round(v * 100)) : toR(v));   // GOLD-PRICE 23.11: в режиме золота поле в 🪙, не в CROWN
function closePriceDlg(): void { dlg?.remove(); dlg = null; }
export function openPriceDlg(sid: string, g: string): void {
  closePriceDlg();
  const s = V?.own.find((o) => o.id === sid), tr = s?.tr, w = C?.world();
  if (!s || !tr || !w) return;
  const k = g.slice(4), gn = `${w.marketIcon(g)} ${esc(L(GOOD_NM[k]?.[0] || k, GOOD_NM[k]?.[1] || k))}`;
  const inp = 'width:100%;box-sizing:border-box;padding:10px 12px;font:700 18px system-ui,sans-serif;border-radius:10px;border:1px solid #e8c15a;background:#1c1408;color:#ffe9a8';
  dlg = document.createElement('div');
  dlg.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:flex-start;justify-content:center;padding-top:12vh;background:rgba(0,0,0,.55)';
  dlg.innerHTML = `<div style="width:min(340px,92vw);padding:16px;border-radius:16px;border:1px solid #e8c15a;background:rgba(40,28,8,.98);color:#ffe9a8;font:14px system-ui,sans-serif;display:flex;flex-direction:column;gap:10px">
    <b style="font-size:16px">${kindIcon(s)} ${esc(slvName(s, currentLang()))} · ${gn}</b>
    <label>🛒 ${L('Скупает не дороже, за 1 шт.', 'Buys up to, per unit')} ${U()}<input data-p="pb" type="text" inputmode="decimal" autocomplete="off" value="${pShow(tr.pb[g] || 0)}" style="${inp}"></label>
    <label>🏷️ ${L('Продаёт по, за 1 шт.', 'Sells at, per unit')} ${U()}<input data-p="ps" type="text" inputmode="decimal" autocomplete="off" value="${pShow(tr.ps[g] || 0)}" style="${inp}"></label>
    <small style="opacity:.75">${L('Только скупать: впишите цену скупки, а «Продаёт по» оставьте 0. Цены в тех же ' + U() + ', что на рынке, можно с запятой.', 'Buy only: enter the buy price and leave «Sells at» 0. Same ' + U() + ' as on the market.')}</small>
    <div data-err style="color:#ff9b8a;display:none"></div>
    <div style="display:flex;gap:8px"><button type="button" data-a="save" style="flex:1;padding:12px;border-radius:12px;border:1px solid #9be27a;background:#24420f;color:#d9ffc4;font:800 15px system-ui,sans-serif">💾 ${L('Сохранить', 'Save')}</button>
    <button type="button" data-a="x" style="padding:12px 16px;border-radius:12px;border:1px solid #8a7440;background:transparent;color:#ffe9a8;font:700 15px system-ui,sans-serif">${L('Отмена', 'Cancel')}</button></div></div>`;
  // игра не должна видеть касания и клавиши окошка
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'keydown', 'keyup', 'click']) dlg.addEventListener(ev, (e) => e.stopPropagation());
  const box = dlg;
  box.addEventListener('pointerdown', (e) => { if (e.target === box) closePriceDlg(); });
  box.querySelector('[data-a="x"]')!.addEventListener('click', () => closePriceDlg());
  box.querySelector('[data-a="save"]')!.addEventListener('click', () => void savePrice(sid, g, box));
  box.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') void savePrice(sid, g, box); if ((e as KeyboardEvent).key === 'Escape') closePriceDlg(); });
  document.body.appendChild(box);
}
async function savePrice(sid: string, g: string, box: HTMLElement): Promise<void> {
  const num = (p: string): number => { const v = String((box.querySelector(`input[data-p="${p}"]`) as HTMLInputElement | null)?.value || '').replace(/\s/g, '').replace(',', '.'); return Number(v); };
  const err = box.querySelector('[data-err]') as HTMLElement, bt = box.querySelector('[data-a="save"]') as HTMLButtonElement;
  const showErr = (m: string): void => { err.textContent = m; err.style.display = ''; };
  const ib = num('pb'), is = num('ps');
  if (!Number.isFinite(ib) || !Number.isFinite(is) || ib < 0 || is < 0) { showErr(L('Введите число, например 0,5.', 'Enter a number, e.g. 0.5.')); return; }
  const pb = pIn(ib), ps = pIn(is);
  if (pb > 1000000 || ps > 1000000) { showErr(L('Слишком большая цена.', 'Price too high.')); return; }
  bt.disabled = true; bt.textContent = '⏳ ' + L('Сохраняю…', 'Saving…');
  const d = await call({ op: 'tr_p', sid, g, ps, pb });
  const tr = d?.own?.find((o) => o.id === sid)?.tr;
  if (!d?.ok || !tr || (tr.pb[g] || 0) !== pb || (tr.ps[g] || 0) !== ps) {
    bt.disabled = false; bt.textContent = '💾 ' + L('Сохранить', 'Save');
    showErr('⚠️ ' + L('Не сохранилось, сервер не принял цены. Нажмите «Сохранить» ещё раз.', 'Not saved. Tap Save again.'));
    return;
  }
  if (dlg === box) closePriceDlg();
  C?.toast('✅ ' + L('Сохранено', 'Saved') + ': ' + (pb > 0 ? `${L('скупает до', 'buys up to')} ${pShow(pb)} ${U()}` : L('не скупает', 'not buying')) + ', ' + (ps > 0 ? `${L('продаёт по', 'sells at')} ${pShow(ps)} ${U()}` : L('не продаёт', 'not selling')), true);
}

// Дрон 05.11 (4): «верни как было — вписал сумму, нажал, сохранилось». Поля цен снова в строке товара. Набранное держим черновиком,
// чтобы перерисовка окна его не стёрла. Причина нулей: 🪙 → единицы сервера (ceToR) при курсе ниже 1 округляли маленькую цену в 0.
const draft: Record<string, string> = {};
const pInp = 'flex:none;width:70px;padding:6px 7px;font:700 14px system-ui,sans-serif;border-radius:7px';
const onPriceInput = (e: Event): void => { const i = e.target as HTMLInputElement | null; if (i?.id && /^slv-(p[sb]|bn|w[qpn]|lp|tn)-/.test(i.id)) draft[i.id] = i.value; };
const onPriceKey = (e: KeyboardEvent): void => {
  const wq = e.key === 'Enter' && /^slv-w[qp]-/.test((e.target as HTMLInputElement | null)?.id || '');   // Дрон 07.11: Enter в «сколько / по чём» — выставить
  if (wq) { e.preventDefault(); (e.target as HTMLInputElement).closest('.nl-li')?.querySelector<HTMLButtonElement>('button[data-a="slv_whsell"]')?.click(); return; }
  const m = e.key === 'Enter' ? /^slv-p[sb]-(.+)-(mine|saw|mill)$/.exec((e.target as HTMLInputElement | null)?.id || '') : null;
  if (!m) return;
  e.preventDefault();
  (e.target as HTMLInputElement).closest('.nl-li')?.querySelector<HTMLButtonElement>('button[data-a="slv_p"]')?.click();
};
// Дрон 05.11 (8): бюджет торговца — поле суммы, по бокам −1 / +1, «Макс» (весь кошель) и «Внести» вместо +10/+50/+200
const bnId = (sid: string): string => `slv-bn-${sid}`;
const bnShow = (r: number): string => (ceGold() ? String(Math.floor(r)) : ceOn() ? String(Math.floor(r) / 100) : String(Math.floor(r)));   // GOLD-PRICE 23.11   // единицы кошеля → поле (CROWN с дробью или 🪙)
const bnIn = (v: number): number => (!(v > 0) ? 0 : ceGold() ? Math.floor(v) : ceOn() ? Math.round(v * 100) : Math.floor(v));   // GOLD-PRICE 23.11
function bnRow(sid: string, bt: (a: string, v: string, tx: string, ok?: boolean) => string, st: string, cls = ''): string {
  return bt('slv_bpm', `${sid}|-1`, '−1') + `<input${cls ? ` class="${cls}"` : ''} id="${bnId(sid)}" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(draft[bnId(sid)] ?? '')}" style="${st}">` + bt('slv_bpm', `${sid}|1`, '+1')
    + bt('slv_bmax', sid, L('Макс', 'Max')) + bt('slv_b', sid, '💰 ' + (ceOn() ? L('Пополнить торговца', 'Top up merchant') : L('Внести', 'Add')), true);   // CE-MER
}
const toR = (n: number): number => (n > 0 ? Math.max(1, ceToR(n)) : 0);
async function savePriceRow(sid: string, g: string, root: HTMLElement): Promise<void> {
  const k = g.slice(4), ids = [`slv-pb-${sid}-${k}`, `slv-ps-${sid}-${k}`];
  const raw = ids.map((id) => String((root.querySelector('#' + CSS.escape(id)) as HTMLInputElement | null)?.value ?? draft[id] ?? '').replace(/\s/g, '').replace(',', '.'));
  const ib = Number(raw[0] || 0), is = Number(raw[1] || 0);
  if (!Number.isFinite(ib) || !Number.isFinite(is) || ib < 0 || is < 0) { C?.toast(L('Введите число, например 0,5.', 'Enter a number, e.g. 0.5.')); return; }
  const pb = pIn(ib), ps = pIn(is);
  if (pb > 1000000 || ps > 1000000) { C?.toast(L('Слишком большая цена.', 'Price too high.')); return; }
  const d = await call({ op: 'tr_p', sid, g, ps, pb });
  const tr = d?.own?.find((o) => o.id === sid)?.tr;
  if (!d?.ok || !tr || (tr.pb[g] || 0) !== pb || (tr.ps[g] || 0) !== ps) { C?.toast('⚠️ ' + L('Не сохранилось, нажмите 💾 ещё раз.', 'Not saved, tap 💾 again.')); return; }
  for (const id of ids) delete draft[id];
  C?.toast('✅ ' + L('Сохранено', 'Saved') + ': ' + (pb > 0 ? `${L('скупает до', 'buys up to')} ${pShow(pb)} ${U()}` : L('не скупает', 'not buying')) + ', ' + (ps > 0 ? `${L('продаёт по', 'sells at')} ${pShow(ps)} ${U()}` : L('не продаёт', 'not selling')), true);
}

// Дрон 07.11: «выбрать, сколько и по чём выставить» — со склада на прилавок вписанное число штук; цена продажи сохраняется тем же tr_p (цена скупки не меняется)
async function whSellRow(sid: string, g: string, root: HTMLElement): Promise<void> {
  const w = C?.world(), s = V?.own.find((o) => o.id === sid), tr = s?.tr, wh = V?.wh;
  if (!w || !C || !tr || !wh) return;
  const k = g.slice(4), qid = `slv-wq-${sid}-${k}`, pid = `slv-ps-${sid}-${k}`;   // Дрон 13.11: цена выставления — из поля «Продаёт по» (отдельное поле цены убрано)
  const inp = (id: string): HTMLInputElement | null => root.querySelector('#' + CSS.escape(id)) as HTMLInputElement | null;
  const raw = (id: string): string => String(inp(id)?.value ?? draft[id] ?? '').replace(/\s/g, '').replace(',', '.');
  const inWh = whMy(g), q = Math.floor(Number(raw(qid)) || 0), is = Number(raw(pid));   // OWN-SELL: только своё
  if (q < 1) { C.toast('🏷️ ' + L(`Впишите, сколько выставить (своего на складе ${fmt(inWh)}).`, `Enter how many to put (${fmt(inWh)} own in warehouse).`)); return; }
  if (!Number.isFinite(is) || !(is > 0)) { C.toast('🏷️ ' + L(`Впишите цену в поле «Продаёт по» (за 1 шт. в ${U()}).`, `Enter the «Sells at» price per unit in ${U()}.`)); return; }
  const ps = pIn(is), pb = tr.pb[g] || 0, n = Math.min(q, inWh);
  if (ps > 1000000) { C.toast(L('Слишком большая цена.', 'Price too high.')); return; }
  if (n < 1) { C.toast(Math.floor(wh.st[g] || 0) >= 1 ? whErr({ err: 'whmy' } as View) : '🏬 ' + L('На складе нет этого товара.', 'No such goods in the warehouse.')); return; }
  if ((tr.ps[g] || 0) !== ps) {
    const d = await call({ op: 'tr_p', sid, g, ps, pb });
    const t2 = d?.own?.find((o) => o.id === sid)?.tr;
    if (!d?.ok || !t2 || (t2.ps[g] || 0) !== ps) { C.toast('⚠️ ' + L('Цена не сохранилась, товар не выставлен. Нажмите ещё раз.', 'Price not saved, nothing put. Tap again.')); return; }
    const pso = `slv-ps-${sid}-${k}`; delete draft[pso]; const io = inp(pso); if (io) io.value = pShow(ps);
  }
  const d = await whCall({ op: 'wh_lot', sid, g, n });
  if (!d?.ok) { C.toast(whErr(d)); return; }
  delete draft[qid]; const iq = inp(qid); if (iq) iq.value = '';
  C.toast(`🏷️ ${fmt(Number(d.n) || 0)} ${w.marketIcon(g)} ${L('на прилавке по', 'on the counter at')} ${pShow(ps)} ${U()}`, true);
}

// CE-MER: пополнение/возврат с ключом повтора; при обрыве связи тот же запрос уходит ещё раз с тем же ключом: сервер второй раз деньги не двинет (ответит dup)
async function merCall(sid: string, n: number): Promise<View | null> {
  const k = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  let d = await call({ op: 'tr_b', sid, n, k });
  if (!d) { await new Promise((r) => setTimeout(r, 1500)); d = await call({ op: 'tr_b', sid, n, k }); }
  return d;
}

// ───── Дрон 07.11 (TW): торговый склад лорда ─────
// Один на всех торговцев лорда (на любых материках), покупается за 20 000 CROWN, когда есть хоть один торговец (сервер — slaves.mjs, op buy pen 'wh').
// Скупленное торговцами и проданное им игроками ложится на склад; на прилавок торговца товар ставится со склада (wh_lot).
// Открывается у своего торговца на его рынке — тем же окном, что склад на квадрате (world.setTradeWh), товар тянется пальцем в сумку и обратно.
// Улучшение до 5 ур. — цена и вес как у склада-квадрата (world.tradeWhPay), время стройки ведёт сервер.
const WH_LV_MAX = 5;
let whArm = 0;
const whKey = (): string => 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
/** Рынок, где лорд стоит у своего торговца ('' — склад здесь не открыть). */
const whMkt = (): string => { const k = C?.world()?.marketHere()?.key || ''; return k && (V?.own || []).some((s) => !s.fw && s.k !== 'worker' && s.tr?.m === k) ? k : ''; };
const whLeft = (ms: number): string => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} ${L('ч', 'h')} ${m % 60} ${L('мин', 'min')}` : `${m} ${L('мин', 'min')}`; };
const whTitle = (wh: WhInfo): string => `🏬 ${L('Торговый склад', 'Trade warehouse')} · ${wh.lv} ${L('ур.', 'lv')}` + (wh.ue ? ` · 🔨 → ${wh.ul} ${L('ур.', 'lv')}, ${whLeft(wh.ue - Date.now())}` : '');
const whErr = (d: View | null): string => !d ? t('k.net_down')
  : d.err === 'whfar' ? '🏬 ' + L('Торговый склад открывается только у своего торговца на его рынке.', 'The trade warehouse opens only next to your merchant at their market.')
  : d.err === 'whmy' ? '🏬 ' + L('Через торговцев выставляется только товар своего материка: свой и купленный на рынках родного материка. Купленное на других материках можно забрать в руки и пустить в дело, но не выставить.', 'Merchants list only goods of your home continent: your own and bought on its markets. Goods bought on other continents can be taken and used, but not listed.')   // OWN-SELL (Дрон 24.11)
  : d.err === 'whfull' ? '🏬 ' + L('Торговый склад полон (лоты на рынках тоже занимают его вес): улучшите склад или дождитесь, пока место освободится.', 'The trade warehouse is full (market lots take its weight too): upgrade it or wait until space frees up.')
  : d.err === 'nowh' ? '🏬 ' + L('Торговый склад ещё не куплен.', 'No trade warehouse yet.')
  : d.err === 'notr' ? '🧑‍💼 ' + L('Сначала купите торговца: склад покупается к нему.', 'Buy a merchant first.')
  : d.err === 'whhave' ? '🏬 ' + L('Торговый склад уже куплен.', 'You already have a trade warehouse.')
  : d.err === 'whbusy' ? '🔨 ' + L('Склад уже улучшается.', 'The warehouse is already being upgraded.')
  : d.err === 'whmax' ? '🏬 ' + L('Склад уже последнего уровня.', 'The warehouse is at max level.')
  : d.err === 'no_crown' ? '👑 ' + (ceGold() ? L(`Не хватает золота: нужно ${gp(V?.whp || 0)} 🪙 (сумка и склад). Золото добывается в игре.`, `Not enough gold: ${gp(V?.whp || 0)} 🪙 needed.`) : L(`Не хватает CROWN: нужно ${gp(V?.whp || 0)} (сумка и склад).`, `Not enough CROWN: ${gp(V?.whp || 0)} needed.`))
  : trErr(d);
/** Запрос со склада с ключом повтора: обрыв связи — тот же запрос ещё раз (сервер товар второй раз не двинет). */
async function whCall(body: Record<string, unknown>): Promise<View | null> {
  const k = whKey();
  let d = await call({ ...body, k });
  if (!d) { await new Promise((r) => setTimeout(r, 1500)); d = await call({ ...body, k }); }
  return d;
}
async function whPut(g: string, n: number): Promise<void> {
  const w = C?.world();
  const d = await whCall({ op: 'wh_put', g, n });
  if (!d) { C?.toast('📶 ' + L('Связь пропала: что не легло на склад, проверьте в окне склада чуть позже.', 'Connection lost: check the warehouse in a moment.')); return; }
  const back = Math.max(0, Math.floor(Number(d.back) || 0));
  if (back > 0) { if (g.startsWith('crs:')) craftResGive(g.slice(4), back); else w?.marketGive(g, back); }   // WH-CRS: сорт — обратно в сумку
  if (!d.ok) C?.toast(whErr(d));
  else if (back > 0) C?.toast(whErr({ ...d, err: 'whfull' }));
  else C?.toast(`🏬 +${fmt(Number(d.n) || 0)} ${w?.marketIcon(g) || ''}` + (Number(d.nb) > 0 ? ` · ${L('из них скупленное', 'bought')} ${fmt(Number(d.nb))}` : ''), true);   // OWN-SELL
}
async function whTake(g: string, q: number): Promise<void> {
  const w = C?.world();
  if (!w) return;
  const crs = g.startsWith('crs:');   // WH-CRS 30.11: ресурс сорта — в сумку, сколько влезает по весу
  const room = crs ? Math.min(Math.floor(q), w.crsRoom(g.slice(4))) : Math.min(Math.floor(q), w.marketRoom(g));
  if (room < 1) { C?.toast(t(crs ? 'k.cinv_full' : 'k.mkt_hands')); return; }
  const d = await whCall({ op: 'wh_take', g, n: room });
  if (!d?.ok) { C?.toast(whErr(d)); return; }
  const n = Math.floor(Number(d.n) || 0);
  if (n > 0) { if (crs) craftResGive(g.slice(4), n); else w.marketGive(g, n); C?.toast(`🎒 +${fmt(n)} ${w.marketIcon(g)}`, true); }
}
const whProv: TradeWhProv = {
  info: () => { const wh = V?.wh; return wh && whMkt() ? { lv: wh.lv, st: wh.st, kg: wh.kg, cap: wh.cap, tt: whTitle(wh) } : null; },
  take: (g, q) => { void whTake(g, q); return ''; },
  put: (key, q) => {
    const h = C?.world()?.tradeWhHandsTake(key, q);
    if (!h) return '🏬 ' + L('На торговый склад кладётся товар рынка: металл, доски, готовая еда и ресурсы сортов (сталь, дуб, тис, сыр, кожа…).', 'Only market goods go to the trade warehouse: metal, planks, food and grade resources (steel, oak, yew, cheese, leather…).');
    void whPut(h.g, h.n);
    return '';
  },
};
/** Дрон 07.11 (TW2): у своего торговца на рынке и склад куплен — внизу рядом с «Рынок» кнопка «Склад рынка» (market.ts). */
export function whBtnOk(): boolean { return !!V?.wh && !!whMkt(); }
/** Дрон 08.11: товар торгового склада — лоты рынка выставляются с него (market.ts). null — склада нет. */
export function whGoods(): Record<string, number> | null { return V?.wh ? V.wh.st : null; }
/** OWN-SELL (Дрон 24.11): сколько своего товара на складе — только его можно выставить (лот, прилавок). */
export function whMy(g: string): number { return V?.wh ? Math.min(Math.floor(V.wh.my?.[g] || 0), Math.floor(V.wh.st[g] || 0)) : 0; }
export function whLv(): number { return V?.wh ? Math.max(1, Number(V.wh.lv) || 1) : 0; }   // Дрон 09.11: уровень склада — размер лота
/** Перечитать склад после выставления/снятия лота. */
export function whRefresh(): Promise<unknown> { return call({ op: 'view' }); }
/** Блок торгового склада в окне рынка (market.ts): покупка, открыть, улучшить, со склада на прилавок своего торговца здесь. */
export function whMktHtml(): string {
  const w = C?.world();
  if (!w || !V) return '';
  const trs = (V.own || []).filter((s) => !s.fw && s.k !== 'worker');
  if (!trs.length) return '';
  const b = (a: string, v: string, tx: string, st = ''): string => `<button class="kg-msmall" data-a="${a}" data-v="${v}" type="button"${st ? ` style="${st}"` : ''}>${tx}</button>`;
  const gold = 'background:#e8c15a;color:#2a1c06;border-color:#e8c15a';
  let out = `<div class="kg-lhint" style="margin-top:4px;color:#ffe28a"><b>🏬 ${L('Торговый склад', 'Trade warehouse')}</b></div>`;
  const wh = V.wh;
  if (!wh) {
    const arm = whArm > Date.now();
    return out + `<div class="kg-mlot"><div class="kg-lrow" style="font-size:12.5px">${L('Один склад на всех ваших торговцев на любых материках. Всё, что они скупают, ложится на склад, а на прилавок товар ставится со склада. Открывается у своего торговца на рынке. 5 уровней, как склад на квадрате.', 'One warehouse for all your merchants on any continent. Everything they buy goes there; goods for the counter are taken from it. Opens next to your merchant at the market. 5 levels, like your square storage.')}</div>`
      + b('slv_whbuy', '', (arm ? '✅ ' + L('Точно?', 'Sure?') + ' ' : '') + `🏬 ${L('Купить за', 'Buy for')} ${V.free ? L('0 (разработчик)', '0 (dev)') : gp(V.whp || 0)}`, arm ? gold : '') + '</div>';
  }
  const here = whMkt(), goods = Object.entries(wh.st).filter(([, n]) => n >= 1);
  out += `<div class="kg-mlot"><div class="kg-lrow" style="font-size:12.5px"><span style="flex:1">${esc(whTitle(wh))} · ${fmt(wh.kg)} / ${fmt(wh.cap)} ${L('кг', 'kg')}${wh.lk ? ` (${L('лоты', 'lots')} ${fmt(wh.lk)})` : ''}</span></div>`
    + `<div class="kg-lrow" style="font-size:12.5px;flex-wrap:wrap;gap:8px">${goods.length ? goods.map(([g, n]) => `${w.marketIcon(g)} <b>${fmt(n)}</b>` + (n - whMy(g) >= 1 ? ` <small style="opacity:.75">(${L('своё', 'own')} ${fmt(whMy(g))})</small>` : '')).join(' ') : L('пусто', 'empty')}</div>`
    + (ceOn() ? `<div class="kg-lrow" style="font-size:12.5px;align-items:center"><span style="flex:1">💰 ${L('Касса склада', 'Warehouse cash')}: <b>${gp(wh.c || 0)}</b> <small style="opacity:.75">· ${L('сюда идёт вся выручка торговцев и рынка', 'all merchant and market income goes here')}</small></span>${(wh.c || 0) > 0 && here ? b('slv_whcash', '', '🧾 ' + L('Забрать на склад', 'Take to storage'), gold) : ''}</div>` : '');   // CE-TWC
  if (!here) return out + `<div class="kg-lrow" style="font-size:12px;opacity:.75">${L('Открыть склад можно у своего торговца на его рынке', 'Open it next to your merchant at their market')}: ${esc(trs.filter((s) => s.tr?.m).map((s) => mktName(s.tr!.m)).filter((x, i, a) => a.indexOf(x) === i).join(', ') || L('сначала назначьте торговца на рынок', 'assign a merchant to a market first'))}</div></div>`;
  out += `<div class="kg-lrow" style="flex-wrap:wrap;gap:4px">${b('slv_whopen', '', '📦 ' + L('Открыть торговый склад', 'Open trade warehouse'), gold)}`;
  if (wh.lv < WH_LV_MAX && !wh.ue) { const c = w.tradeWhCostTxt(wh.lv); if (c) out += b('slv_whup', '', `⬆️ ${L('Улучшить до', 'Upgrade to')} ${wh.lv + 1} ${L('ур.', 'lv')}: ${c}`); }
  out += '</div>';
  for (const s of trs.filter((x) => x.tr?.m === here)) {   // со склада на прилавок своего торговца здесь и обратно
    const tr = s.tr!, nm = esc(slvName(s, currentLang()));
    for (const g of GOODS) {
      const inWh = whMy(g), onCt = Math.floor(tr.st[g] || 0);   // OWN-SELL: выставить — только своё
      if (Math.floor(wh.st[g] || 0) < 1 && onCt < 1) continue;
      if (inWh < 1 && onCt < 1) continue;
      out += `<div class="kg-lrow" style="align-items:center;gap:4px;font-size:12px;flex-wrap:wrap"><span style="flex:1">${kindIcon(s)} ${nm} · ${w.marketIcon(g)} ${L('на прилавке', 'on counter')} <b>${fmt(onCt)}</b>${(tr.ps[g] || 0) > 0 ? '' : ` <small style="opacity:.75">(${L('нет цены продажи', 'no sell price')})</small>`}</span>`
        + (inWh > 0 ? b('slv_whlot', `${s.id}|${g}|1`, `🏷️ ${L('Выставить со склада', 'Put on counter')} ${fmt(inWh)}`) : '')
        + (onCt > 0 ? b('slv_whlot', `${s.id}|${g}|-1`, `↩️ ${L('На склад', 'To warehouse')} ${fmt(onCt)}`) : '') + '</div>';
    }
  }
  return out + `<div class="kg-lrow" style="font-size:11.5px;opacity:.75">${L('Цену продажи торговца ставьте во вкладке «Рынок» веера. Добавить своё на склад: откройте склад и перетащите товар из сумки. С торговым складом продаётся только свой товар (положенный на склад из рук). Скупленное торговцами можно забрать в руки и пустить в дело, но не выставить.', 'Set the merchant sell price in the «Market» tab of the fan. To add goods, open the warehouse and drag from your bag. With a trade warehouse you sell only your own goods (put in from your hands). Goods bought by merchants can be taken and used, but not listed.')}</div></div>`;
}
async function whAct(a: string, v: string): Promise<void> {
  const w = C?.world();
  if (!w || !C) return;
  if (a === 'slv_whbuy') {
    if (whArm < Date.now()) { whArm = Date.now() + 5000; return; }   // первое нажатие только просит подтвердить
    whArm = 0;
    const price = V?.free ? 0 : V?.whp || 0;
    if (!ceOn() && price > 0 && w.marketBag() < price) { C.toast('👛 ' + L(`Нужно ${gp(price)} в кошеле.`, `You need ${gp(price)} in purse.`)); return; }
    const d = await call({ op: 'buy', pen: 'wh' });
    if (!d?.ok || !d.wh) { C.toast(whErr(d)); return; }
    const cost = Number(d.cost) || 0;
    if (cost > 0 && !w.marketPay(cost)) { await call({ op: 'undo', sid: 'wh', pen: 'wh' }); C.toast(whErr({ ...d, err: 'no_crown' })); return; }
    C.toast(`🏬 ${L('Торговый склад куплен', 'Trade warehouse bought')}` + (cost ? ` · −${gp(cost)}` : '') + ' · ' + L('откройте его у своего торговца на рынке', 'open it next to your merchant at the market'), true);
  } else if (a === 'slv_whcash') {   // CE-TWC: касса торгового склада -> склад 🧰, только у своего торговца на рынке
    const d = await whCall({ op: 'wh_cash' });
    if (!d?.ok) { C.toast(whErr(d)); return; }
    const g = Number(d.g) || 0;
    w.marketEarn(0);
    C.toast(d.dup ? '✅ ' + L('Уже выполнено', 'Already done') : g > 0 ? `🧾 +${gp(g)} 🧰 ${L('на склад', 'to storage')}` : L('В кассе склада пусто.', 'The warehouse cash is empty.'), true);
  } else if (a === 'slv_whopen') {
    if (!whMkt() || !V?.wh) { C.toast(whErr({ err: 'whfar' } as View)); return; }
    w.setTradeWh(whProv);
  } else if (a === 'slv_whup') {
    const lv = V?.wh?.lv || 0;
    const dry = await call({ op: 'wh_up', dry: 1 });
    if (!dry?.ok) { C.toast(whErr(dry)); return; }
    const err = w.tradeWhPay(lv);
    if (err) { C.toast(err + ' · ' + L('не хватает на складе квадрата', 'missing in your square storage')); return; }
    const d = await whCall({ op: 'wh_up' });
    if (!d?.ok) { C.toast(whErr(d)); return; }
    C.toast(`🔨 ${L('Торговый склад улучшается до', 'Trade warehouse upgrading to')} ${lv + 1} ${L('ур.', 'lv')}` + (d.wh?.ue ? `, ${whLeft(d.wh.ue - Date.now())}` : ''), true);
  } else if (a === 'slv_whlot') {
    const [sid, g, dir] = v.split('|');
    const s = V?.own.find((o) => o.id === sid), wh = V?.wh;
    if (!s?.tr || !wh || !g) return;
    const n = dir === '1' ? whMy(g) : -Math.floor(s.tr.st[g] || 0);   // OWN-SELL
    if (!n) { if (dir === '1') C.toast(whErr({ err: 'whmy' } as View)); return; }
    const d = await whCall({ op: 'wh_lot', sid, g, n });
    if (!d?.ok) { C.toast(whErr(d)); return; }
    C.toast(`${dir === '1' ? '🏷️' : '↩️'} ${fmt(Number(d.n) || 0)} ${w.marketIcon(g)} ${dir === '1' ? L('на прилавке', 'on the counter') : L('на складе', 'in the warehouse')}`, true);
  }
}

async function call(body: Record<string, unknown>): Promise<View | null> {
  const u = C?.user();
  if (!C || !u?.id) return null;
  try {
    // Дрон 05.11 (3): зависший запрос держал busy и молча глушил все кнопки торговца — ждём не дольше 12 с
    const r = await fetch(`${C.api()}/kingdoms/slaves`, { signal: AbortSignal.timeout?.(12000), method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: u.id, nm: u.name, at: C.world()?.marketHere()?.key || '', ...body }) });
    const d = await r.json() as View;
    if (d && d.pens) { V = d; lastView = Date.now(); apply(); }
    return d;
  } catch { return null; }
}
function apply(): void {
  const w = C?.world();
  if (!w || !V) return;
  w.slavePens()?.setFollow(V.own.filter((s) => s.fw));   // Олег 20.10 (2): до setData — идут с места в загоне
  w.slavePens()?.setData(V.pens, V.trs);
  const slots = V.own.filter((s) => s.k === 'worker' && s.ws != null).map((s) => ({ n: s.ws!, t: s.t, nm: slvName(s, currentLang()) }));
  const sig = JSON.stringify(slots);
  if (sig !== slotsSent) { slotsSent = sig; w.slaveSlots(slots); }
}

/** Дрон 04.11: работник на месте n уволен — раб с этого места уходит, места выше сдвигаются (на сервере). */
export async function slaveFire(n: number): Promise<void> {
  await call({ op: 'fire', n });
}
export function initSlaveMarket(c: Ctx): void {
  destroySlaveMarket();
  C = c;
  const ov = c.overlay();
  if (!ov) return;
  el = document.createElement('div'); el.id = 'kg-slv'; el.className = 'kg-lord'; ov.appendChild(el);
  btn = document.createElement('button'); btn.id = 'kg-slv-btn'; btn.type = 'button';
  btn.style.cssText = 'display:none;padding:10px 16px;border-radius:12px;border:1px solid #e8c15a;background:rgba(40,28,8,.92);color:#ffe28a;font:800 14px system-ui,sans-serif;white-space:nowrap';
  (ov.querySelector('#kg-lact') || ov).appendChild(btn);
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (talk) close(); else openTalk(); });
  document.addEventListener('input', onPriceInput, true); document.addEventListener('keydown', onPriceKey, true);
  timers.push(window.setInterval(tick, 400), window.setTimeout(() => void call({ op: 'view' }), 6000));
}

export function destroySlaveMarket(): void {
  for (const x of timers) { clearInterval(x); clearTimeout(x); }
  timers = [];
  el?.remove(); btn?.remove();
  closePriceDlg();
  document.removeEventListener('input', onPriceInput, true); document.removeEventListener('keydown', onPriceKey, true);
  try { C?.world()?.setTradeWh(null); } catch { /* */ }   // TW
  el = btn = null; talk = null; V = null; slotsSent = '';
}

let near: { pen: string; s: SlaveInfo } | null = null;
function tick(): void {
  const w = C?.world(), sp = w?.slavePens();
  if (!w || !btn) return;
  if (!arriving && V?.own.some((s) => s.fw) && w.slaveHome()) void arrive();
  // у загона (и у рынка, где стоят торговцы) — состав свежий; иначе раз в 2 минуты
  const here = sp?.penHere() || w.marketHere();
  if (Date.now() - lastView > (here ? 15000 : 120000)) { lastView = Date.now(); void call({ op: 'view' }); }
  near = sp?.nearest(3.6) ?? null;
  btn.style.display = near ? '' : 'none';
  if (near) { const tx = `💬 ${slvName(near.s, currentLang())}`; if (btn.textContent !== tx) btn.textContent = tx; }
  if (w.tradeWhOpen() === false && whOpenWas) { whOpenWas = false; w.setTradeWh(null); }   // TW: отошёл от своего торговца — склад закрылся
  else if (w.tradeWhOpen()) whOpenWas = true;
  if (talk && (!near || near.s.id !== talk.s.id)) { if (!sp?.nearest(6) || sp.nearest(6)!.s.id !== talk.s.id) close(); }
}

// Олег 20.10 (2): лорд привёл купленных на круг своей земли — рабочий встаёт на место работника, торговца можно ставить на рынок
async function arrive(): Promise<void> {
  const w = C?.world();
  if (!w || !C || !V) return;
  arriving = true;
  try {
    for (const s of V.own.filter((o) => o.fw)) {
      const d = await call({ op: 'arrive', sid: s.id });
      if (!d?.ok) return;
      const nm = slvName(s, currentLang());
      let msg = `🏡 ${nm} ${L('пришёл на вашу землю', 'reached your land')}`;
      if (s.k === 'worker') {
        const r = w.slaveWork(s.t, nm);
        if (typeof r === 'number') { await call({ op: 'work', sid: s.id, n: r }); msg += ' · ' + L(`работник №${r + 1}: дайте задание в «Люди»`, `worker #${r + 1}: give a job in «People»`); }
        else msg += ' · ' + r;
      } else msg += ' · ' + L('назначьте на рынок во вкладке «Рынок» веера', 'assign in the «Market» tab of the fan');
      C.toast(msg, true);
    }
  } finally { arriving = false; }
}

function close(): void { talk = null; if (el) { el.classList.remove('open'); el.innerHTML = ''; } }

function line(s: SlaveInfo): string {
  if (s.k === 'worker') return line0(s) + ' 🍲 ' + foodTierTxt(s.t) + '.';   // FOOD 20.11 (Олег): при найме видно, сколько ест
  return line0(s);
}
function line0(s: SlaveInfo): string {
  const nm = esc(slvName(s, currentLang())), p = gp(s.p);
  if (s.k === 'trader') return L(`Я ${nm}, торговец. Поставь меня на рынок: продам твой товар по твоей цене, а на твой бюджет скуплю дешёвое. Прошу ${p}.`, `I am ${nm}, a merchant. Put me at the market: I will sell your goods at your price and buy cheap ones with your budget. My price is ${p}.`);
  if (s.k === 'trader_w') return L(`Я ${nm}, торговка. Торгуюсь до последней монеты: дай мне бюджет и товар, и я сама буду продавать и покупать на рынке. Прошу ${p}.`, `I am ${nm}, a merchant woman. I haggle to the last coin: give me a budget and goods and I will trade at the market myself. My price is ${p}.`);
  if (s.t === 2) return L(`Я ${nm}, мастер своего дела. Хожу на 20% быстрее простых работников и ношу вчетверо больше. Прошу ${p}.`, `I am ${nm}, a master of my craft, 20% faster than common workers and I carry four times as much. My price is ${p}.`);
  if (s.t === 1) return L(`Я ${nm}, работник крепкий, с опытом. Хожу на 10% быстрее бедных и ношу вдвое больше. Прошу ${p}.`, `I am ${nm}, a strong, experienced worker, 10% faster than the poor ones and I carry twice as much. My price is ${p}.`);
  return L(`Я ${nm}, простой работяга. Ношу брёвна, руду и зерно, только кормите. Прошу ${p}.`, `I am ${nm}, a simple laborer. I haul logs, ore and grain, just feed me. My price is ${p}.`);
}

function openTalk(): void {
  const w = C?.world(), sp = w?.slavePens();
  if (!w || !sp || !near) return;
  talk = near;
  sp.hold(talk.s.id);
  render();
}

function render(): void {
  const w = C?.world();
  if (!el || !w || !talk) { close(); return; }
  const s = talk.s, free = !!V?.free;
  el.innerHTML = `<div class="kg-lhead"><b>${kindIcon(s)} ${esc(slvName(s, currentLang()))} · ${esc(kindName(s))}</b><button class="kg-msmall" data-a="x" type="button">✕</button></div>
    <div class="kg-lhint" style="font-size:13.5px;line-height:1.35">${w.slavePens()?.asleep(s.id) ? L('💤 Спит, не отвечает. Поговорить можно, когда проснётся.', '💤 Asleep, no answer. Talk when they wake up.') : `«${line(s)}»`}</div>
    <div class="kg-lhint">${L('Рынок рабов', 'Slave market')} · ${esc(mktName(talk.pen))} · ${ceOn() ? `${L('на счёте', 'balance')} 👑 ${gp(w.marketBag())}` : `${L('в кошеле', 'in purse')} 👛 ${fmt(w.marketBag())}`}</div>
    <button class="kg-lallow" data-a="buy" type="button">${free ? '✅ ' + L('Забрать бесплатно (разработчик)', 'Take for free (developer)') : (ceOn() ? '👑 ' : '🪙 ') + L('Купить за', 'Buy for') + ' ' + (ceOn() ? gp(s.p) : fmt(s.p))}</button>
    <div class="kg-lhint" style="opacity:.75">${L('Купленный пойдёт за вами. Приведите его на свою землю (круг квадрата или Ратуши): ', 'The bought one follows you. Lead them to your land: ')}${s.k === 'worker' ? L('там он встанет на свободное место работника (вкладка «Люди» в веере).', 'there they take a free worker slot («People» in the fan).') : L('потом назначьте его на рынок во вкладке «Рынок» веера.', 'then assign them in the «Market» tab of the fan.')}</div>`;
  el.classList.add('open');
  el.querySelectorAll<HTMLElement>('button[data-a]').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (b.dataset.a === 'x') close(); else void buy();
  }));
}

async function buy(): Promise<void> {
  const w = C?.world();
  if (!w || !C || !talk || busy) return;
  const s = talk.s, pen = talk.pen, free = !!V?.free;
  if (!free && w.marketBag() < s.p) { C.toast(ceOn() ? '👑 ' + L(`Нужно ${gp(s.p)} в сумке, сейчас ${gp(w.marketBag())}. Возьмите со склада.`, `You need ${gp(s.p)} in your bag, you have ${gp(w.marketBag())}. Take it from storage.`) : '👛 ' + L(`Нужно ${gp(s.p)} в кошеле (золото при себе). Возьмите из сундука.`, `You need ${gp(s.p)} in your purse. Take it from your chest.`)); return; }
  busy = true;
  try {
    const d = await call({ op: 'buy', pen, sid: s.id });
    if (!d) { C.toast(t('k.net_down')); return; }
    if (!d.ok || !d.s) { C.toast(d.err === 'max' ? L('Больше 12 рабов держать нельзя.', 'You cannot keep more than 12 slaves.') : L('Этого раба уже купили.', 'This slave is already sold.')); close(); return; }
    const cost = Number(d.cost) || 0;
    if (cost > 0 && !w.marketPay(cost)) { await call({ op: 'undo', sid: d.s.id, pen }); C.toast(ceOn() ? '👑 ' + L('Не хватило CROWN в сумке.', 'Not enough CROWN in bag.') : '👛 ' + L('Не хватило золота в кошеле.', 'Not enough gold in purse.')); return; }
    const nm = slvName(d.s, currentLang());
    // Олег 20.10 (2): купленный идёт за лордом; задания — когда тот приведёт его на круг своей земли (arrive)
    const msg = `⛓️ ${nm} ${L('теперь ваш', 'is yours now')}` + (cost ? ` · −${gp(cost)}` : '') + ' · 🚶 ' + L('идёт за вами: приведите на свою землю, там дадите задание', 'follows you: lead them to your land to give a job');
    C.toast(msg, true);
    close();
  } finally { busy = false; }
}

// Дрон 13.11: стили карточки торговца во вкладке «Рынок» веера
function trCss(): void {
  if (document.getElementById('kg-tr-css')) return;
  const st = document.createElement('style'); st.id = 'kg-tr-css';
  st.textContent = '#nl-root .tr-card{display:flex;flex-direction:column;gap:10px}'
    + '#nl-root .tr-hd{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;font-size:15px}#nl-root .tr-hd small{opacity:.7}'
    + '#nl-root .tr-at{margin-left:auto;font-size:12.5px;font-weight:700;padding:3px 9px;border-radius:12px;background:rgba(126,231,135,.14);border:1px solid rgba(126,231,135,.35)}#nl-root .tr-at.off{background:rgba(255,120,90,.12);border-color:rgba(255,120,90,.4)}'
    + '#nl-root .tr-sec{display:flex;flex-direction:column;gap:6px;padding:9px 10px;border-radius:10px;background:rgba(0,0,0,.22)}'
    + '#nl-root .tr-st{font-size:11.5px;font-weight:800;letter-spacing:.4px;text-transform:uppercase;color:#ffd166;opacity:.9}#nl-root .tr-st small{text-transform:none;letter-spacing:0;font-weight:600;opacity:.7}'
    + '#nl-root .tr-big{font-size:20px;font-weight:800;color:#ffe9a8}#nl-root .tr-sub{font-size:12px;opacity:.75;min-height:15px}'
    + '#nl-root .tr-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}#nl-root .tr-row .nl-btn.sm{align-self:center}'
    + '#nl-root .tr-hint{font-size:11.5px;opacity:.6;line-height:1.35}'
    + '#nl-root .tr-g{gap:7px;padding:8px 9px;border:1px solid rgba(255,255,255,.08)}'
    + '#nl-root .tr-gh{display:flex;align-items:center;gap:6px;flex-wrap:wrap}#nl-root .tr-gh>b{margin-right:4px}'
    + '#nl-root .tr-pill{font-size:11.5px;padding:2px 8px;border-radius:10px;background:rgba(255,255,255,.07)}'
    + '#nl-root .tr-pr{display:grid;grid-template-columns:1fr 1fr auto;gap:6px;align-items:end}'
    + '#nl-root .tr-pr label{display:flex;flex-direction:column;gap:2px;min-width:0}#nl-root .tr-pr input{width:100%;box-sizing:border-box;padding:7px 8px;font:700 15px system-ui,sans-serif;border-radius:8px}'
    + '#nl-root .tr-pr .nl-btn.sm{align-self:end;padding:8px 10px}'
    // MKT-EZ 24.11: поля не растягиваются в высоту (общее правило input flex:1 1 80px в колонке давало квадраты), строка денег, статус товара
    + '#nl-root .tr-card input{flex:none;height:auto;padding:7px 9px;font:700 15px system-ui,sans-serif;border-radius:8px}#nl-root .tr-card .tr-row input{flex:1 1 70px}'
    + '#nl-root .tr-pr{grid-template-columns:1fr 1fr 44px}#nl-root .tr-pr .nl-btn.sm{padding:8px 0;font-size:16px}'
    + '#nl-root .tr-mon{display:flex;align-items:center;gap:8px;justify-content:space-between}'
    + '#nl-root .tr-now{margin-left:auto;font-size:12px;font-weight:700;padding:2px 8px;border-radius:10px;background:rgba(126,231,135,.13);color:#c9f7cf}#nl-root .tr-now.off{background:rgba(255,255,255,.06);color:inherit;opacity:.6}'
    + '#nl-root .tr-g .tr-sub{min-height:0}#nl-root .tr-row small{opacity:.75}';
  document.head.appendChild(st);
}

// ───── раздел «Рабы» во вкладке «Люди» (new-lands.ts) ─────
export function slavesHtml(onlyTr = false): string {   // Дрон 05.11 (7): onlyTr — только нанятые торговцы, для вкладки «Рынок» веера
  const w = C?.world();
  if (!w) return '';
  if (Date.now() - lastView > 20000) { lastView = Date.now(); void call({ op: 'view' }); }
  let out = '';
  const ci = w.companionInfo();
  if (!onlyTr && ci && ci.list.length) {
    out += `<div class="nl-box"><h4>💞 ${L('Спутник', 'Companion')}</h4>` + (ci.lvl >= 3
      ? ci.list.map((c) => `<div class="nl-li"><span>${esc(c.name)}</span><input id="slv-cn-${c.who}" type="text" maxlength="16" value="${esc(c.name)}" style="flex:1;min-width:90px"><button type="button" class="nl-btn sm" data-a="slv_ren" data-v="${c.who}">✏️ ${L('Переименовать', 'Rename')}</button></div>`).join('')
      : `<p class="nl-dim">${L('С Домом 3 уровня спутника можно переименовать.', 'With a level 3 House you can rename your companion.')}</p>`) + '</div>';
  }
  const own = V?.own || [];
  const trN = own.filter((s) => !s.fw && s.k !== 'worker');
  if (onlyTr) {
    out += `<div class="nl-box"><h4>🧑‍💼 ${L('Ваши торговцы', 'Your merchants')}</h4>`;
    trCss();
    if (trN.length) { const wh = V?.wh; out += `<div class="nl-li" data-k="trwh"><div class="tr-gh"><b>${wh ? esc(whTitle(wh)) : '🏬 ' + L('Торгового склада нет', 'No trade warehouse')}</b>${wh ? `<span class="tr-pill">${fmt(wh.kg)} / ${fmt(wh.cap)} ${L('кг', 'kg')}</span>` : ''}</div>${wh ? `<div class="tr-gh">${Object.entries(wh.st).filter(([, n]) => n >= 1).map(([g, n]) => `<span class="tr-pill">${w.marketIcon(g)} <b>${fmt(n)}</b></span>`).join('') || `<small>${L('пусто', 'empty')}</small>`}</div>` : ''}<small>${L('Склад открывается и покупается в окне рынка у своего торговца.', 'Buy and open it in the market window next to your merchant.')}</small></div>`; }   // Дрон 07.11 (TW)
    if (!trN.length) out += `<p class="nl-dim">${L('Нанятых торговцев нет. Торговца можно купить в загоне рынка рабов у рынков Лабии, Солярии и Понтоласа и привести на свою землю.', 'No hired merchants. Buy one in the slave pen by the markets of Labia, Solaria and Pontolas and lead them to your land.')}</p>`;
  } else out += `<div class="nl-box"><h4>⛓️ ${L('Рабы', 'Slaves')}</h4>`;
  if (!onlyTr && !own.length) out += `<p class="nl-dim">${L('Рабов нет. Рынок рабов — загон с частоколом у рынка королевских земель Лабии, Солярии и Понтоласа: подойдите к рабу и поговорите.', 'No slaves. The slave market is a palisade pen by the royal market of Labia, Solaria and Pontolas: walk up to a slave and talk.')}</p>`;
  // Дрон 05.11 (7): нанятыми торговцами управляют во вкладке «Рынок» веера (под котировками), здесь — только подсказка
  if (!onlyTr && trN.length) out += `<div class="nl-li"><span>🧑‍💼 ${L('Торговцев', 'Merchants')}: <b>${trN.length}</b></span><small>${L('Рынок, бюджет, цены, товар и выручка торговцев — во вкладке «Рынок» веера, под котировками.', 'Market, budget, prices, goods and income of merchants are in the «Market» tab of the fan, below the quotes.')}</small></div>`;
  // WK-REN 24.11 (Дрон): торговцы в «Люди» с переименованием; имя торговца не может повторяться ни у кого
  let trBox = '';
  if (!onlyTr && trN.length) {
    trBox += `<div class="nl-box"><h4>🧑‍💼 ${L('Торговцы', 'Merchants')}</h4>`;
    for (const s of trN) {
      const tm = s.tr?.m || '', id = `slv-tn-${s.id}`;
      trBox += `<div class="nl-li" data-k="tn-${s.id}"><span>${kindIcon(s)} <b>${esc(slvName(s, currentLang()))}</b> <small>${esc(kindName(s))} · ${tm ? '🏪 ' + esc(mktName(tm)) : L('не на рынке', 'not at a market')}</small></span>
        <div class="nl-row"><input id="${id}" type="text" maxlength="16" value="${esc(draft[id] ?? slvName(s, currentLang()))}" style="flex:1;min-width:90px"><button type="button" class="nl-btn sm" data-a="slv_tren" data-v="${s.id}">✏️ ${L('Переименовать', 'Rename')}</button></div></div>`;
    }
    trBox += `<p class="nl-dim">${L('Имена торговцев не повторяются: занятое другим торговцем имя взять нельзя. Работникам можно любое имя.', 'Merchant names are unique: a name taken by another merchant cannot be used. Workers can have any name.')}</p></div>`;
  }
  for (const s of own) {
    const nm = esc(slvName(s, currentLang()));
    if (onlyTr ? (s.fw || s.k === 'worker') : (!s.fw && s.k !== 'worker')) continue;
    if (s.fw) {   // Олег 20.10 (2): ещё идёт за лордом
      out += `<div class="nl-li"><span>${kindIcon(s)} <b>${nm}</b> <small>${esc(kindName(s))}</small></span><small>🚶 ${L('идёт за вами: приведите на свою землю (круг квадрата или Ратуши), там дадите задание', 'following you: lead them to your land to give a job')}</small></div>`;
      continue;
    }
    if (s.k === 'worker') {
      out += `<div class="nl-li"><span>${kindIcon(s)} <b>${nm}</b> <small>${esc(kindName(s))}${TIER_K[s.t] || ''} · 🍲 ${esc(foodTierTxt(s.t))}</small></span>` +   // FOOD 20.11
        (s.ws != null ? `<small class="nl-ok">${L(`работник №${s.ws + 1}: задача — выше`, `worker #${s.ws + 1}: job above`)}</small>` : `<button type="button" class="nl-btn sm ok" data-a="slv_work" data-v="${s.id}">👷 ${L('На работу', 'To work')}</button>`) + '</div>';
      continue;
    }
    // Дрон 13.11: «всего напихано, не разобраться» — карточка торговца по шагам: где торгует → деньги → товары (цены и прилавок).
    // У каждого блока data-k: по нему окно держит прокрутку на месте, когда строки выше меняются (new-lands.ts render).
    const tr = s.tr || { m: '', b: 0, st: {}, ps: {}, pb: {}, spent: 0 }, sid = s.id;
    const bt = (a: string, v: string, tx: string, cl = '', dis = false): string => `<button type="button" class="nl-btn sm${cl ? ' ' + cl : ''}" data-a="${a}" data-v="${v}"${dis ? ' disabled' : ''}>${tx}</button>`;
    // MKT-EZ 24.11 (Дрон: «ничего не понятно, много всего»): карточка проще — сверху суть (рынок, деньги), у товара одной строкой что он сейчас делает,
    // поля цен невысокие в одну строку, подсказки короче. Кнопки и id полей прежние: обработчики slaveAct не менялись.
    const sp = (r: number): string => `${pShow(r)} ${U()}`;
    out += `<div class="nl-box hl tr-card" data-k="tr-${sid}">
      <div class="tr-hd"><b>${kindIcon(s)} ${nm}</b><small>${esc(kindName(s))}</small><span class="tr-at${tr.m ? '' : ' off'}">${tr.m ? '🏪 ' + esc(mktName(tr.m)) : '⚠️ ' + L('не торгует', 'idle')}</span></div>
      <div class="tr-sec" data-k="trm-${sid}"><div class="tr-st">🏪 ${L('Рынок', 'Market')} <small>${tr.m ? L('нажмите другой, чтобы перевести', 'tap another to move') : L('выберите, где торговать', 'pick where to trade')}</small></div>
        <div class="nl-chips">${MKTS.map((m) => `<button type="button" class="nl-chip${tr.m === m ? ' on' : ''}" data-a="slv_m" data-v="${sid}|${m}">${esc(mktName(m))}</button>`).join('')}${tr.m ? `<button type="button" class="nl-chip" data-a="slv_m" data-v="${sid}|">✕ ${L('Снять', 'Recall')}</button>` : ''}</div></div>
      <div class="tr-sec" data-k="trb-${sid}"><div class="tr-st">💰 ${ceOn() ? L('Деньги торговца', 'Merchant money') : L('Бюджет на закупку', 'Buying budget')}</div>
        <div class="tr-mon"><div><div class="tr-big">${gp(tr.b)}</div><div class="tr-sub">${ceOn() ? `🧰 ${L('на складе', 'in storage')} ${gp(w.marketSto())}` : ''}${tr.spent ? `${ceOn() ? ' · ' : ''}${L('потрачено', 'spent')} ${gdc(tr.spent)}` : ''}</div></div>${bt('slv_bw', sid, ceOn() ? '🧾 ' + L('Забрать на склад', 'To storage') : '↩️ ' + L('В кошель', 'To purse'), '', !(tr.b > 0))}</div>
        <div class="tr-row"><input id="${bnId(sid)}" type="text" inputmode="decimal" autocomplete="off" placeholder="${L('сумма', 'amount')}" value="${esc(draft[bnId(sid)] ?? '')}" style="flex:1;min-width:70px;max-width:140px">${bt('slv_bmax', sid, L('Всё', 'All'))}${bt('slv_b', sid, '➕ ' + L('Пополнить', 'Top up'), 'ok')}</div>
        ${ceOn() ? '' : (() => { const c = tr.cash || 0; return `<div class="tr-row"><span>🧾 ${L('Выручка у торговца', 'Income held')}: <b>${gp(c)}</b></span>${c > 0 ? bt('slv_cash', sid, '💰 ' + L('Забрать', 'Take'), 'ok') : ''}</div>`; })()}
        <div class="tr-hint">${ceOn() ? L('На эти деньги торговец скупает товар, сюда же приходит выручка. Пополнить и забрать можно откуда угодно.', 'The merchant buys with this money and sales income lands here. Top up and take from anywhere.') : L('Бюджет из кошеля 👛. Отдать и забрать можно только на рынке торговца.', 'Budget from your purse 👛. Only at the merchant’s market.')}</div></div>
      <div class="tr-sec" data-k="trg-${sid}"><div class="tr-st">📦 ${L('Товары', 'Goods')} <small>${L(`цена за 1 шт. в ${U()}, 0 — выключено`, `per unit in ${U()}, 0 = off`)}</small></div>
      ${GOODS.map((g) => {
        const k = g.slice(4), inWh = V?.wh ? Math.floor(V.wh.st[g] || 0) : -1, onCt = Math.floor(tr.st[g] || 0);
        const lot = !!V?.wh && !!tr.m && (inWh > 0 || onCt > 0), ps = tr.ps[g] || 0, pb = tr.pb[g] || 0;
        const now = [ps > 0 ? `🏷️ ${L('продаёт по', 'sells at')} ${sp(ps)}` : '', pb > 0 ? `🛒 ${L('скупает до', 'buys up to')} ${sp(pb)}` : ''].filter(Boolean).join(' · ');
        return `<div class="nl-li tr-g" data-k="trg-${sid}-${k}">
        <div class="tr-gh"><b>${w.marketIcon(g)} ${esc(L(GOOD_NM[k]?.[0] || k, GOOD_NM[k]?.[1] || k))}</b><span class="tr-now${now ? '' : ' off'}">${now || '💤 ' + L('не торгует', 'off')}</span></div>
        <div class="tr-sub">${L('на прилавке', 'on counter')} <b>${fmt(onCt)}</b>${inWh >= 0 ? ` · 🏬 ${L('на складе', 'in warehouse')} <b>${fmt(inWh)}</b>` : ''}</div>
        <div class="tr-pr">
          <label><small>🛒 ${L('Скупать до', 'Buy up to')}</small><input id="slv-pb-${sid}-${k}" type="text" inputmode="decimal" autocomplete="off" value="${esc(draft[`slv-pb-${sid}-${k}`] ?? String(pShow(pb)))}"></label>
          <label><small>🏷️ ${L('Продавать по', 'Sell at')}</small><input id="slv-ps-${sid}-${k}" type="text" inputmode="decimal" autocomplete="off" value="${esc(draft[`slv-ps-${sid}-${k}`] ?? String(pShow(ps)))}"></label>
          ${bt('slv_p', `${sid}|${g}`, '💾', 'ok')}
        </div>
        ${lot && inWh > 0 ? `<div class="tr-row"><small>🏷️ ${L('Со склада на прилавок', 'Warehouse to counter')}</small><input id="slv-wq-${sid}-${k}" type="text" inputmode="numeric" autocomplete="off" placeholder="${L('шт.', 'qty')}" value="${esc(draft[`slv-wq-${sid}-${k}`] ?? '')}" style="flex:1;min-width:56px;max-width:100px">${bt('slv_wqmax', `${sid}|${g}`, L('Все', 'All'))}${bt('slv_whsell', `${sid}|${g}`, L('Выставить', 'Put'), 'ok')}</div>` : ''}
        ${onCt > 0 ? `<div class="tr-row"><small>${L('С прилавка', 'From counter')}</small>${lot ? bt('slv_whlot', `${sid}|${g}|-1`, '↩️ ' + L('На склад', 'To warehouse')) : ''}${bt('slv_take', `${sid}|${g}`, '🎒 ' + L('В сумку', 'To bag'))}</div>` : ''}
        </div>`; }).join('')}
        ${V?.wh && tr.m ? `<div class="tr-hint">${L('Выставляется по цене «Продавать по». После правки цены нажмите 💾.', 'Put at the «Sell at» price. Tap 💾 after changing prices.')}</div>` : `<div class="tr-hint">${L('После правки цены нажмите 💾.', 'Tap 💾 after changing prices.')}</div>`}
        ${(() => { const cr = w.marketCarry(); return cr ? `<button type="button" class="nl-btn ok" data-a="slv_give" data-v="${sid}">📦 ${L('Отдать торговцу из рук', 'Give from hands')}: ${cr.icon} ${fmt(cr.n)}</button>` : ''; })()}
      </div></div>`;
  }
  out += '</div>' + trBox;   // WK-REN 24.11
  return out;
}

// Дрон 09.11: «Мои лоты» во вкладке «Рынок» веера — все выставленные лоты лорда на всех рынках (кроме лотов торговцев).
// Здесь можно только поменять цену за 1 шт. (сервер /kingdoms/market op price), снять лот — только на самом рынке.
interface MyLot { id: string; m: string; g: string; n: number; p: number; w?: number }
let myLots: MyLot[] = [], myOk = false, myT = 0;
async function mktCall(body: Record<string, unknown>): Promise<any> {
  const u = C?.user();
  if (!C || !u?.id) return null;
  try {
    const r = await fetch(`${C.api()}/kingdoms/market`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: u.id, ...body }) });
    const d = await r.json();
    if (d && Array.isArray(d.mine)) { myLots = d.mine; myOk = true; }
    return d;
  } catch { return null; }
}
export function myLotsHtml(): string {
  const w = C?.world();
  if (!w) return '';
  if (Date.now() - myT > 15000) { myT = Date.now(); void mktCall({ op: 'mine' }); }
  let out = `<div class="nl-box" data-k="mylots"><h4>🏷️ ${L('Мои лоты на рынках', 'My market lots')}</h4>`;
  if (!myLots.length) out += `<p class="nl-dim">${myOk ? L('Выставленных лотов нет. Выставить товар можно в шатре рынка на материке.', 'No lots listed. List goods in a market tent on the mainland.') : '⏳ ' + L('Загружаю лоты…', 'Loading lots…')}</p>`;
  for (const l of myLots) {
    const id = `slv-lp-${l.id}`;
    out += `<div class="nl-li" data-k="lot-${l.id}" style="gap:6px;padding:7px 9px"><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><b>${w.marketIcon(l.g)} ${fmt(l.n)} ${L('шт.', 'pcs')}</b><small>· ${esc(mktName(l.m))}${l.w ? ' · 🏬' : ''} · ${L('сейчас', 'now')} <b>${pShow(l.p)} ${U()}</b> ${L('за 1', 'each')}</small></div>
      <div style="display:flex;align-items:center;gap:6px"><small>🏷️ ${L('Новая цена за 1', 'New price each')}, ${U()}</small><input id="${id}" type="text" inputmode="decimal" autocomplete="off" value="${esc(draft[id] ?? pShow(l.p))}" style="${pInp}"><button type="button" class="nl-btn sm ok" style="padding:5px 9px" data-a="slv_lp" data-v="${l.id}">💾 ${L('Сохранить', 'Save')}</button></div></div>`;
  }
  out += `<p class="nl-dim">${L('Новая цена сразу действует на рынке. Снять лот можно только в шатре рынка.', 'The new price applies on the market at once. A lot can be removed only at the market tent.')}</p></div>`;
  return out;
}
async function saveLotPrice(lid: string, root: HTMLElement): Promise<void> {
  const id = `slv-lp-${lid}`;
  const v = Number(String((root.querySelector('#' + CSS.escape(id)) as HTMLInputElement | null)?.value ?? draft[id] ?? '').replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(v) || !(v > 0)) { C?.toast(L('Введите цену больше нуля, например 0,5.', 'Enter a price above zero, e.g. 0.5.')); return; }
  const p = pIn(v);
  if (p > 1000000) { C?.toast(L('Слишком большая цена.', 'Price too high.')); return; }
  const d = await mktCall({ op: 'price', lot: lid, p });
  if (!d) { C?.toast(t('k.net_down')); return; }
  if (!d.ok) { C?.toast(d.err === 'gone' ? '🏷️ ' + L('Этого лота уже нет: продан или снят.', 'This lot is gone: sold or removed.') : '⚠️ ' + L('Не сохранилось, нажмите 💾 ещё раз.', 'Not saved, tap 💾 again.')); return; }
  delete draft[id];
  C?.toast('✅ ' + L('Новая цена лота', 'New lot price') + `: ${pShow(p)} ${U()} ` + L('за 1', 'each'), true);
}

// Дрон 05.11 (6): «перенеси нанятых торговцев в окно рынок» — то же управление, что было в «Люди», в окне рынка (market.ts)
export function tradersMktHtml(): string {
  const w = C?.world();
  if (!w) return '';
  const own = (V?.own || []).filter((s) => !s.fw && s.k !== 'worker');
  if (!own.length) return '';
  const here = w.marketHere()?.key || '', cr = w.marketCarry();
  const b = (a: string, v: string, tx: string, st = ''): string => `<button class="kg-msmall" data-a="${a}" data-v="${v}" type="button"${st ? ` style="${st}"` : ''}>${tx}</button>`;
  const on = 'background:#e8c15a;color:#2a1c06;border-color:#e8c15a';
  let out = `<div class="kg-lhint" style="margin-top:4px;color:#ffe28a"><b>🧑‍💼 ${L('Ваши торговцы', 'Your merchants')}</b></div>`;
  for (const s of own) {
    const tr = s.tr || { m: '', b: 0, st: {}, ps: {}, pb: {}, spent: 0 }, at = !!tr.m && tr.m === here;
    out += `<div class="kg-mlot"><div style="font-size:13px"><b>${kindIcon(s)} ${esc(slvName(s, currentLang()))}</b> <small style="opacity:.75">· ${tr.m ? L('торгует на рынке', 'trades at') + ' ' + esc(mktName(tr.m)) + (at ? ' (' + L('здесь', 'here') + ')' : '') : L('не на рынке: выберите рынок', 'not at a market: pick one')}</small></div>
      <div class="kg-lrow" style="flex-wrap:wrap;gap:4px">${MKTS.map((m) => b('slv_m', `${s.id}|${m}`, esc(mktName(m)), tr.m === m ? on : '')).join('')}${tr.m ? b('slv_m', `${s.id}|`, '✕ ' + L('Снять', 'Recall')) : ''}</div>
      <div class="kg-lrow" style="font-size:12.5px">💰 ${ceOn() ? L('Баланс торговца', 'Merchant balance') : L('Бюджет', 'Budget')}: <b>${gp(tr.b)}</b>${ceOn() ? ` <small style="opacity:.75">· 🧰 ${L('склад', 'storage')} ${gp(w.marketSto())}</small>` : ''}${tr.spent ? ` <small style="opacity:.75">· ${L('потрачено', 'spent')} ${gdc(tr.spent)}</small>` : ''}</div>
      <div class="kg-lrow" style="flex-wrap:wrap;gap:4px">${bnRow(s.id, (a, v, tx) => b(a, v, tx), 'flex:none;width:80px;padding:5px 6px;font-size:13px', 'kg-lin')}${tr.b > 0 ? b('slv_bw', s.id, ceOn() ? '🧾 ' + L('Забрать выручку на склад', 'Collect earnings to storage') : '↩️ ' + L('В кошель', 'To purse')) : ''}</div>
      ${ceOn() ? '' : `<div class="kg-lrow" style="align-items:center;font-size:12.5px"><span style="flex:1">🧾 ${L('Выручка', 'Income')}: <b>${gp(tr.cash || 0)}</b></span>${(tr.cash || 0) > 0 ? b('slv_cash', s.id, '💰 ' + L('Забрать', 'Take')) : ''}</div>`}
      ${GOODS.map((g) => { const k = g.slice(4); return `<div class="nl-li" style="display:flex;flex-direction:column;gap:4px;padding:5px 6px;border-radius:7px;background:rgba(0,0,0,.2)">
        <div class="kg-lrow" style="align-items:center;gap:5px;font-size:12.5px"><b>${w.marketIcon(g)} ${esc(L(GOOD_NM[k]?.[0] || k, GOOD_NM[k]?.[1] || k))}</b><span style="flex:1;opacity:.8">· ${L('у торговца', 'held')} <b>${fmt(tr.st[g] || 0)}</b></span>${(tr.st[g] || 0) > 0 ? b('slv_take', `${s.id}|${g}`, '🎒 ' + L('Забрать', 'Take')) : ''}</div>
        <div class="kg-lrow" style="align-items:center;gap:4px;font-size:11.5px"><span>🛒</span><input class="kg-lin" id="slv-pb-${s.id}-${k}" type="text" inputmode="decimal" autocomplete="off" value="${esc(draft[`slv-pb-${s.id}-${k}`] ?? String(pShow(tr.pb[g] || 0)))}" style="flex:1;min-width:0;padding:5px 6px;font-size:13px"><span>🏷️</span><input class="kg-lin" id="slv-ps-${s.id}-${k}" type="text" inputmode="decimal" autocomplete="off" value="${esc(draft[`slv-ps-${s.id}-${k}`] ?? String(pShow(tr.ps[g] || 0)))}" style="flex:1;min-width:0;padding:5px 6px;font-size:13px">${b('slv_p', `${s.id}|${g}`, '💾')}</div></div>`; }).join('')}
      ${cr ? b('slv_give', s.id, `📦 ${L('Отдать торговцу', 'Give to merchant')}: ${cr.icon} ${fmt(cr.n)}`) : ''}</div>`;
  }
  out += `<div class="kg-lhint" style="opacity:.75">${L(`🛒 скупает не дороже, 🏷️ продаёт по — цена за 1 шт. в ${U()}, 0 — не скупает / не продаёт. ${ceOn() ? 'Баланс торговца пополняется со склада 🧰 из любого места. Забрать деньги и товар — только подойдя к торговцу на его рынок. С торговым складом вся выручка торговцев и рынка сразу идёт в кассу склада.' : 'Бюджет из кошеля 👛. Отдать и забрать товар и деньги можно, только стоя на рынке торговца.'}`, `🛒 buys up to, 🏷️ sells at — per unit in ${U()}, 0: off. ${ceOn() ? 'Merchant balance is topped up from storage 🧰 from anywhere. Money and goods are taken only at the merchant’s market. With a trade warehouse all merchant and market income goes to its cash.' : 'Budget from your purse 👛. Goods and money only at the merchant’s market.'}`)}</div>`;
  return out;
}

export async function slaveAct(a: string, v: string, root: HTMLElement): Promise<void> {
  const w = C?.world();
  const [sid, x] = v.split('|');
  if (a === 'slv_p') { await savePriceRow(sid!, x || '', root); return; }
  if (a === 'slv_lp') { await saveLotPrice(sid!, root); return; }   // Дрон 09.11: цена своего лота из веера
  if (a === 'slv_wqmax') { const id = `slv-wq-${sid}-${(x || '').slice(4)}`, n = String(Math.floor(V?.wh?.st[x || ''] || 0)); draft[id] = n; const i = root.querySelector('#' + CSS.escape(id)) as HTMLInputElement | null; if (i) i.value = n; return; }   // Дрон 07.11
  if (a === 'slv_whsell') { if (!busy) { busy = true; try { await whSellRow(sid!, x || '', root); } finally { busy = false; } } return; }   // Дрон 07.11: сколько и по чём
  if (a.startsWith('slv_wh')) { if (!busy) { busy = true; try { await whAct(a, v); } finally { busy = false; } } return; }   // Дрон 07.11 (TW)   // Дрон 05.11 (4): цены прямо в строке, без отдельного окошка и без очереди за busy
  if (!w || !C || busy) return;
  const val = (id: string): string => (root.querySelector('#' + CSS.escape(id)) as HTMLInputElement | null)?.value ?? '';
  const bnNum = (): number => Number(String(val(bnId(sid!)) || draft[bnId(sid!)] || '').replace(/\s/g, '').replace(',', '.')) || 0;
  const bnSet = (v: string): void => { draft[bnId(sid!)] = v; const i = root.querySelector('#' + CSS.escape(bnId(sid!))) as HTMLInputElement | null; if (i) i.value = v; };
  if (a === 'slv_bpm') { const v = Math.max(0, Math.round((bnNum() + (Number(x) || 0)) * 100) / 100); bnSet(v > 0 ? String(v) : ''); return; }
  if (a === 'slv_bmax') { const g = ceOn() ? w.marketSto() /* CE-MER: пополнение берёт со склада */ : w.marketBag(); bnSet(g > 0 ? bnShow(g) : ''); return; }
  busy = true;
  try {
    if (a === 'slv_tren' || a === 'slv_wren') {   // WK-REN 24.11 (Дрон): имя торговцу (уникальное) или работнику (любое)
      const id = a === 'slv_tren' ? `slv-tn-${sid}` : `slv-wn-${sid}`;
      const nm = String(val(id) || draft[id] || '').replace(/\s+/g, ' ').trim();
      if (Array.from(nm).length < 2) { C.toast(L('Имя слишком короткое: от 2 букв.', 'Name too short: 2+ letters.')); return; }
      const s = a === 'slv_tren' ? V?.own.find((o) => o.id === sid) : V?.own.find((o) => o.k === 'worker' && o.ws === Number(sid));
      if (a === 'slv_wren' && !s) { const err = w.renameWorker(Number(sid), nm); C.toast(err || '✏️ ' + L('Работник переименован', 'Worker renamed'), !err); if (!err) delete draft[id]; return; }
      if (!s) return;
      const d = await call({ op: 'ren', sid: s.id, nm });
      if (!d) { C.toast(t('k.net_down')); return; }
      if (!d.ok) { C.toast(d.err === 'taken' ? '⚠️ ' + L(`Имя «${nm}» уже есть у другого торговца. Имена торговцев не повторяются.`, `The name «${nm}» is taken by another merchant.`) : d.err === 'name' ? L('Имя слишком короткое: от 2 букв.', 'Name too short: 2+ letters.') : '⚠️ ' + L('Не получилось переименовать.', 'Rename failed.')); return; }
      delete draft[id];
      C.toast('✏️ ' + L(`Теперь это ${nm}`, `Now named ${nm}`), true);
    } else if (a === 'slv_ren') {
      const err = w.companionRename(sid as 'girl' | 'eric', val('slv-cn-' + sid));
      C.toast(err || '✏️ ' + L('Готово', 'Done'), !err);
    } else if (a === 'slv_work') {
      const s = V?.own.find((o) => o.id === sid);
      if (!s) return;
      const r = w.slaveWork(s.t, slvName(s, currentLang()));
      if (typeof r !== 'number') { C.toast(r); return; }
      await call({ op: 'work', sid, n: r });
      C.toast('👷 ' + L(`работник №${r + 1}`, `worker #${r + 1}`), true);
    } else if (a === 'slv_m') {
      const d = await call({ op: 'tr_m', sid, m: x || '' });
      if (!d?.ok) C.toast(trErr(d, V?.own.find((o) => o.id === sid)));
    } else if (a === 'slv_b' && ceOn()) {   // CE-MER: пополнить торговца со склада из любого места
      const n = x ? Math.floor(Number(x) || 0) : bnIn(bnNum());
      if (n < 1) { C.toast('💰 ' + L(`Впишите сумму в ${U()}.`, `Enter an amount in ${U()}.`)); return; }
      const d = await merCall(sid!, n);
      if (!d?.ok) { C.toast(trErr(d, V?.own.find((o) => o.id === sid))); return; }
      bnSet(''); w.marketEarn(0);
      C.toast(d.dup ? '✅ ' + L('Уже выполнено', 'Already done') : `💰 −${gp(n)} 🧰 → ${L('баланс торговца', 'merchant balance')}`, true);
    } else if (a === 'slv_bw' && ceOn()) {   // CE-MER: забрать всё с баланса торговца на склад, из любого места
      const d = await merCall(sid!, -1e9);
      if (!d?.ok) { C.toast(trErr(d, V?.own.find((o) => o.id === sid))); return; }
      const g = Number(d.g) || 0;
      w.marketEarn(0);
      C.toast(d.dup ? '✅ ' + L('Уже выполнено', 'Already done') : g > 0 ? `🧾 +${gp(g)} 🧰 ${L('на склад', 'to storage')}` : L('На балансе торговца пусто.', 'The merchant balance is empty.'), true);
    } else if (a === 'slv_b') {
      const n = x ? Math.floor(Number(x) || 0) : bnIn(bnNum());
      if (n < 1) { C.toast('💰 ' + L(`Впишите сумму в ${U()}.`, `Enter an amount in ${U()}.`)); return; }
      const so = V?.own.find((o) => o.id === sid);
      if (so?.tr?.m && w.marketHere()?.key !== so.tr.m) { C.toast(trErr({ err: 'far' } as View, so)); return; }
      if (!w.marketPay(n)) { C.toast(ceOn() ? '👑 ' + L(`Нужно ${gp(n)} в сумке.`, `You need ${gp(n)} in bag.`) : '👛 ' + L(`Нужно ${gp(n)} в кошеле.`, `You need ${gp(n)} in purse.`)); return; }
      const d = await call({ op: 'tr_b', sid, n });
      if (!d?.ok) { w.marketEarn(n); C.toast(trErr(d, so)); return; }
      bnSet('');
      C.toast(`💰 −${gp(n)} → ${L('бюджет торговца', 'merchant budget')}`, true);
    } else if (a === 'slv_bw') {
      const d = await call({ op: 'tr_b', sid, n: -1e9 });
      const g = Number(d?.g) || 0;
      if (!d?.ok) { C.toast(trErr(d, V?.own.find((o) => o.id === sid))); return; }
      if (g > 0) { w.marketEarn(g); C.toast(`↩️ +${gp(g)} 👛`, true); }
    } else if (a === 'slv_cash') {   // Дрон 05.11: выручку торговца — в выручку рынка, её сразу зачисляет op claim
      const so = V?.own.find((o) => o.id === sid);
      const d = await call({ op: 'tr_cash', sid });
      if (!d?.ok) { C.toast(trErr(d, so)); return; }
      if (!(Number(d.g) > 0)) return;
      const r = await fetch(`${C.api()}/kingdoms/market`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: C.user().id, op: 'claim' }) }).then((x) => x.json()).catch(() => null);
      if (r?.ok && Number(r.g) > 0) { w.marketEarn(r.g); C.toast(`💰 +${gp(Number(r.g))} 👛`, true); }
      else C.toast(r?.err === 'isle_cap' ? L('На острове выручка упирается в лимит: заберите на материке.', 'Island cap reached.') : L('Выручка зачислится в течение минуты.', 'Income will arrive within a minute.'));
    } else if (a === 'slv_give') {
      const cr = w.marketCarry(), so = V?.own.find((o) => o.id === sid);
      if (so?.tr?.m && w.marketHere()?.key !== so.tr.m) { C.toast(trErr({ err: 'far' } as View, so)); return; }
      if (!cr || !w.marketTakeCarry(cr.g, cr.n)) return;
      const d = await call({ op: 'tr_g', sid, g: cr.g, n: cr.n });
      if (!d?.ok) { w.marketGive(cr.g, cr.n); C.toast(trErr(d, so)); return; }
      C.toast(`📦 ${cr.icon} ${fmt(cr.n)} → ${L('торговцу', 'merchant')}`, true);
    } else if (a === 'slv_take') {
      const room = w.marketRoom(x || '');
      if (room < 1) { C.toast(t('k.mkt_hands')); return; }
      const d = await call({ op: 'tr_g', sid, g: x, n: -room });
      const n = Number(d?.n) || 0;
      if (!d?.ok) { C.toast(trErr(d, V?.own.find((o) => o.id === sid))); return; }
      if (n > 0) { w.marketGive(String(d.g), n); C.toast(`✋ +${fmt(n)} ${w.marketIcon(String(d.g))}`, true); }
    }
  } finally { busy = false; }
}

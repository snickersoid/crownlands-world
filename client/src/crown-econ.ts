// CE-CROWN (Claude 03.11.2026): режим CROWN «Новых Земель» — клиентская часть.
// Источник истины — сервер (/kingdoms/crown, mp-server/crown-econ.mjs). Суммы — целые «центы CROWN»:
// 1 единица = 0,01 CROWN = 1 старая голда, поэтому старая арифметика золота в игре численно та же,
// а здесь только зеркало баланса (inv.crownBag), очередь трат, запросы добычи, показ «X CROWN» и панель счёта.
// Пока сервер не прислал ce.on в ответе /kingdoms/pos, этот модуль даже не создаётся: игра работает как раньше.
// CE-BAG (03.11.2026): CROWN делится на «в сумке» (inv.crownBag; при гибели выпадает) и «на складе» (inv.crown; в безопасности). Переносы между ними
// клиент лишь просит (op x), решает и считает сервер.

import { openDeposit } from './ce-deposit';   // CE-DEP3
import { haptic } from './ui/apple-polish';   // APL-UI 27.11
// CE-DEPFIX 18.11: effZoom больше не нужен — у кнопки депозита в веере убран перенос (drag).
export interface CeBal { cr?: number; dep: number; conv: number; earn: number; mat: number; tot: number; bag: number; sto: number; hol?: number; bagC?: CePlace; stoC?: CePlace }   // HOLD-GOLD: hol — в трюме судна
interface CePlace { dep: number; conv: number; earn: number; tot: number }
interface CePend { t: 's' | 'x'; n: number; w: string; nb?: number; ns?: number; d?: 'put' | 'take' | 'hput' | 'htake' }   // HOLD-GOLD: hput/htake — сумка <-> трюм
export interface CeHost {
  uid(): string;
  inv(): { crown: number; crownBag?: number } | null;
  saveRaw(): void;
  toast(msg: string): void;
  float(txt: string): void;
  setOn(on: boolean): void;
  ticketSync?(cont: string): void;   // CE-ISLE: сервер записал билет — перенести лорда на материк
  lang?(): string;
}
interface CeWd { can?: boolean; why?: string[]; limit?: number; weekLeft?: number; fee?: number; minHours?: number; hours?: number; island?: boolean; wallet?: string }
interface CeDep { addr?: string; comment?: string; jetton?: string; gramLink?: string; crownLink?: string }
interface CeRef { on?: number; pct?: number; cap?: number; today?: number; tot?: number; n?: number; by?: number; link?: string }   // CE-REF
interface CeView { pk?: CePk; pt?: Record<string, number>; chg?: { k: string; exp: number; got: number }[]; day?: { raw: number; full: number; half: number }; cut?: number; ref?: CeRef; cont?: string; cap?: string; ok?: boolean; on?: number; wdOn?: number; dry?: number; b?: Partial<CeBal>; items?: Record<string, string>; dep?: CeDep; wd?: CeWd; hist?: { t: number; k: string; n: number; w?: string }[]; loss?: { k: number; n: number; t: number }[]; bagLifeMin?: number; v?: number; err?: string; add?: number; done?: string[]; bad?: { k: string; err: string }[]; req?: unknown }

/** Центы CROWN → строка: ≥100 CROWN — целое с пробелами тысяч, иначе до 2 знаков без хвостовых нулей. */
// CE-NL2
// CE-PEG: цены в GRAM. Игра считает в «якорных центах» A (1 A = 0,01 CROWN при курсе-якоре 1 GRAM = 1000 CROWN). Реальные центы R = A x k, k = курс / якорь (приходит от сервера в pk).
// fmtCe(A) — показ якорной суммы в реальных CROWN; fmtCr(R) — показ реальной суммы (сервер: баланс, дроп, история); ceToA/ceToR — перевод.
export interface CePk { k: number; cpg: number; a: number; ver: number; src?: string; raw?: number; at?: number; on?: number; g?: number; sp?: number }
let CE_K = 1, CE_ACT = false, CE_PK: CePk | null = null, CE_PT: Record<string, number> = {};
// GOLD2 20.11.2026 (Олег): после ОБТ игра снова на золоте. Включается сервером (pk.g = 1, «gold»: 1 в crown-econ-config.json).
// 1 🪙 = 1 якорный цент (цены игры не меняются, привязаны к GRAM: 1 GRAM = 100 000 🪙); CROWN/GRAM — только чтобы купить золото:
// 1 CROWN = 100 / k 🪙 (k — курс CROWN к якорю). Счёт сервера по-прежнему в центах CROWN — меняется только показ.
let CE_GOLD = false;
export const ceGold = (): boolean => CE_GOLD;
// GC-SPLIT 24.11 (Дрон, владелец): золото и CROWN раздельно — пополнение с кошелька идёт на счёт CROWN, в золото не обменивается (сервер: pk.sp = 1).
let CE_SPLIT = false;
export const ceSplit = (): boolean => CE_SPLIT && CE_GOLD;
/** Сколько 🪙 даёт 1 CROWN по текущему курсу. */
export const ceGoldPerCrown = (): number => Math.round(100 / (CE_K || 1));
const fmtG = (a: number): string => Math.round(Number(a) || 0).toLocaleString('ru-RU').replace(/[  ]/g, ' ');
/** Подпись валюты рядом с числом: «🪙» в режиме золота, иначе «CROWN». */
export const ceU = (): string => (CE_GOLD ? '🪙' : 'CROWN');
// GOLD2: в режиме золота оставшиеся в текстах игры «N CROWN» показываем как «N 🪙» (числа уже в золоте — их даёт fmtCe/fmtCr),
// слово CROWN — «золото». Не трогаем окна, где речь о настоящем CROWN (пополнение, вывод): у них data-ce-real.
const GOLD_PH: [RegExp, string][] = [
  [/👑 Счёт CROWN/g, '🪙 Золото'], [/Не хватает CROWN/g, 'Не хватает золота'], [/Пополнить CROWN/g, 'Купить золото'], [/CROWN в сумке/g, 'Золото в сумке'],
  [/CROWN на складе/g, 'Золото на складе'], [/за CROWN/g, 'за золото'], [/в CROWN/g, 'в золоте'], [/Not enough CROWN/g, 'Not enough gold'], [/for CROWN/g, 'for gold'],
];
const GOLD_NUM_RX = /(\d[\d\s  ,.]*)\s*CROWN\b/g;
/** Слово «золото» на языке игрока (Олег 20.11: по-русски «золото», иначе Gold). */
const goldWord = (): string => { let l = 'ru'; try { l = (localStorage.getItem('surv:lang') || 'ru').slice(0, 2); } catch { /* */ } return l === 'ru' ? 'золото' : 'Gold'; };
const ceGoldText = (s: string): string => {
  if (s.indexOf('CROWN') < 0 || s.indexOf('\u2060') >= 0) return s;   // GC-SPLIT: с маркером — настоящий CROWN, не переписываем
  for (const [r, x] of GOLD_PH) s = s.replace(r, x);
  return s.replace(GOLD_NUM_RX, (_m, n: string) => `${n.trimEnd()} 🪙`).replace(/👑\s*(?=\d)/g, '🪙 ').replace(/\bCROWN\b/g, goldWord());
};
// чаты игроков не трогаем: человек мог написать «CROWN» сам
const ceRealAt = (p: Element | null): boolean => !!(p && p.closest && p.closest('[data-ce-real],[class*="wc-"],[class*="chat"],[class*="say"]'));
const goldFixTree = (n: Node): void => {
  if (n.nodeType === 3) { const p = n.parentElement; if (p && SKIP_TAG.has(p.tagName)) return; const t = n.nodeValue || ''; if (t.indexOf('CROWN') < 0 || ceRealAt(p)) return; const nt = ceGoldText(t); if (nt !== t) n.nodeValue = nt; return; }
  if (n.nodeType !== 1 || SKIP_TAG.has((n as Element).tagName)) return;
  const el = n as Element;
  if (ceRealAt(el)) return;
  const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); const list: Node[] = []; for (let x = w.nextNode(); x; x = w.nextNode()) list.push(x);
  for (const x of list) goldFixTree(x);
  if (typeof el.querySelectorAll !== 'function') return;
  const fix = (e: Element): void => { if (ceRealAt(e)) return; for (const a of CE_ATTRS) { const v = e.getAttribute(a); if (v && v.indexOf('CROWN') >= 0) { const nv = ceGoldText(v); if (nv !== v) e.setAttribute(a, nv); } } };
  fix(el); el.querySelectorAll('[title],[placeholder],[aria-label]').forEach(fix);
};
const CE_HOOKS: Array<(pt: Record<string, number>) => void> = [];
export const ceK = (): number => CE_K;
export const ceActive = (): boolean => CE_ACT;
export const cePk = (): CePk | null => CE_PK;
export const ceToA = (r: number): number => Math.max(0, Math.floor((Number(r) || 0) / CE_K + 1e-9));
export const ceToR = (a: number): number => Math.max(0, Math.round((Number(a) || 0) * CE_K));
/** Для сумм, которые сервер держит в реальных центах (рынок, аренда, гильдия между игроками): подставить в текст игры, где число потом проходит fmtCe. */
export const ceP = (r: number): number => (CE_ACT ? Math.round((Number(r) || 0) / CE_K) : r);
/** Цена из таблицы якорных цен в GRAM (mp-data/crown-prices-gram.json), иначе значение из кода. */
export const ceOv = (key: string, def: number): number => { const v = CE_ACT ? CE_PT[key] : undefined; return v != null && v > 0 ? v : def; };
export function ceOnPt(cb: (pt: Record<string, number>) => void): void { CE_HOOKS.push(cb); try { cb(CE_PT); } catch { /* */ } }
export function ceReset(): void { try { localStorage.removeItem('surv:ce-cache'); } catch { /* */ } CE_ACT = false; CE_GOLD = false; CE_SPLIT = false; CE_K = 1; CE_PK = null; CE_PT = {}; for (const cb of CE_HOOKS) { try { cb(CE_PT); } catch { /* */ } } }
// nogold 05.11: запоминаем «режим CROWN включён» + курс и таблицу цен в localStorage. При следующем входе (до ответа сервера) сразу включаем
// замену 🪙/Gold/голда -> CROWN (ceCacheBoot() в конце файла), чтобы на секунду не мелькала голда. Сервер всё равно перезапишет значения.
function ceCacheSave(): void { try { if (CE_ACT && CE_PK) localStorage.setItem('surv:ce-cache', JSON.stringify({ pk: CE_PK, pt: CE_PT })); } catch { /* */ } }
/** Принять курс (pk) и таблицу цен (pt) из ответа сервера. true — курс изменился. */
export function ceIngest(d: { pk?: CePk; pt?: Record<string, number> } | null | undefined): boolean {
  if (!d) return false;
  let ch = false;
  if (d.pk && Number(d.pk.k) > 0) { const k = Number(d.pk.k); CE_ACT = true; CE_PK = d.pk; CE_GOLD = !!d.pk.g; CE_SPLIT = !!d.pk.sp; /* GOLD2, GC-SPLIT */ ceCacheSave(); cePendEnd(true); if (Math.abs(k - CE_K) > 1e-12) { CE_K = k; ch = true; } }
  if (d.pt && typeof d.pt === 'object') { CE_PT = d.pt; ceCacheSave(); for (const cb of CE_HOOKS) { try { cb(CE_PT); } catch { /* */ } } }
  return ch;
}
const fmtGramN = (g: number): string => { const a = Math.abs(g), d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : a >= 0.1 ? 3 : 4, m = Math.pow(10, d); return String(Math.round(g * m) / m).replace('.', ','); };
/** «≈ 0,05 GRAM» для якорной суммы A (не зависит от курса: цена зафиксирована в GRAM). */
export const ceGramTxt = (a: number): string => '≈ ' + fmtGramN((Number(a) || 0) / 100 / ((CE_PK && CE_PK.a) || 1000)) + ' GRAM';
export const fmtCe = (c: number): string => (CE_GOLD ? fmtG(c) : fmtCr((Number(c) || 0) * CE_K));   // GOLD2: якорные центы = золото
/** GC-SPLIT: сумма счёта CROWN (реальные центы) в CROWN, до 2 знаков. */
export const crTxt = (c: number): string => ((Number(c) || 0) / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, ' ');
export function fmtCr(c: number): string {
  if (CE_GOLD) return fmtG((Number(c) || 0) / (CE_K || 1));   // GOLD2: реальные центы → золото
  const v = (Number(c) || 0) / 100, a = Math.abs(v);
  if (a >= 1000) return (Math.round(v * 100) / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, ' ');   // CE-SHOP3: 1 546,23
  return String(Math.round(v * 100) / 100).replace('.', ',');
}

function apiBase(): string {
  const host = (typeof location !== 'undefined' && location.host) ? location.host : 'test.crownville.online';
  const proto = (typeof location !== 'undefined' && location.protocol === 'http:') ? 'http://' : 'https://';
  const mpPath = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) || '/mp/';
  return `${proto}${host}${mpPath}`.replace(/\/$/, '');
}

const ERR: Record<string, string> = {
  no_crown: 'Не хватает CROWN. Пополнить: нажмите на счёт сверху, кнопка «Пополнить CROWN»', play_only: 'Это только за добытое в игре CROWN (внесённые нельзя)', wd_off: 'Вывод пока закрыт',
  taken: 'Этот кошелёк уже привязан к другому игроку', bad: 'Неверные данные', limit: 'Не начислено', far: 'Слишком далеко',
  not_on_isle: 'Билет покупают на Острове Нубов', on_isle: 'На острове вывод закрыт', isle_cap: 'Предел острова: купи билет и плыви на материк',
  off: 'Эта покупка сейчас выключена',   // CE-PAID
  rate: 'Слишком часто, подождите немного', combat: 'Нельзя прятать CROWN сразу после удара игрока', no_pose: 'Нет связи с миром, повторите',
  ceiling: 'Не начислено: слишком быстро, подождите минуту', no_kill: 'Не начислено: мир не видел этого боя',   // BRAIN-0 E1/E2
};
const errTxt = (e: unknown): string => (String(e || '') === 'no_crown' && CE_SPLIT && CE_GOLD ? 'Не хватает золота: золото добывается в игре' : ERR[String(e || '')] || String(e || 'ошибка'));   // GC-SPLIT

// Число перед 🪙: «1 500 🪙», «+30 🪙», «−1,000 🪙». Группы — пробел, nbsp, узкий nbsp, запятая или точка по 3 цифры.
const COIN_RX = /([+\-−]?)(\d{1,3}(?:[   ,.]\d{3})+|\d+)(\s*)🪙/g;
const LONE_COIN_RX = /🪙/g;
const GOLD_RX = new RegExp(COIN_RX.source.replace('🪙', '(?:Gold\\b|G(?![\\p{L}\\d]))'), 'gu');   // CE-NL: и «G» (золото Новых Земель)   // CE-SHOP: «1 500 Gold» → «15 CROWN»
const GOLD_WORD_RX = /\bGold\b/g;
const CE_PHRASES: [RegExp, string][] = [   // CE-SHOP: подсказки про сундук и «золото» в режиме CROWN вводят в заблуждение
  [/ за золото 🪙, добытое в мире \(то, что положено в сундук\)/g, ' за CROWN'],
  [/\. Возьми золото из сундука/g, ''], [/ Сначала возьми золото из сундука\./g, ''],
  [/: золото берётся со склада, а затем из кошеля 👛/g, ''],
  [/[Зз]олото при себе/g, 'CROWN в сумке'], [/в кошеле 👛/g, 'в сумке 🎒'], [/в кошельке/g, 'в сумке'], [/[Вв]озьми(?:те)? золото из сундука/g, 'Возьми CROWN со склада'],   // CE-NOGOLD
];
const CE_WORD_RX = /(?<![\p{L}])(?:[Зз]олот(?:о|а|у|ом|е)|[Гг]олд(?:а|ы|у|ой|е)?)(?![\p{L}])/gu;
const CE_HAS_WORD = /[Зз]олот|[Гг]олд|\d\s*gold/;   // CE-NOGOLD: и «10 gold»
// CE-NOGOLD: число рядом со словом «золото/голда/gold» — это якорные центы A (как у 🪙), показываем реальную сумму в CROWN
const CE_NUMW_RX = /([+\-−]?)(\d{1,3}(?:[   ,.]\d{3})+|\d+)(\s*)(?:[Зз]олот(?:о|а|у|ом|е)|[Гг]олд(?:а|ы|у|ой|е)?|[Gg]old)(?![\p{L}\d%-])/gu;
const ceNumWord = (s: string): string => s.replace(CE_NUMW_RX, (_m: string, sg: string, num: string) => `${sg}${fmtCe(Number(num.replace(/[^0-9]/g, '')))} CROWN`);
const ceWordsAt = (s: string, p: Element | null): string => {   // слова «голда/золото» → CROWN (кроме чатов игроков)
  if (!CE_HAS_WORD.test(s)) return s;
  if (!(p && p.closest && p.closest('[class*="wc-"],[class*="chat"],[class*="say"]'))) s = ceNumWord(s);   // CE-NOGOLD
  if (p && p.closest && p.closest('[class*="wc-"],[class*="chat"],[class*="say"]')) return s;
  for (const [r, x] of CE_PHRASES) s = s.replace(r, x);
  return s.replace(CE_WORD_RX, 'CROWN');
};
const ceConvText = (s: string): string => {   // CE-SHOP: то же, без экземпляра (лобби: мир не загружен)
  if (s.indexOf('🪙') < 0 && s.indexOf('Gold') < 0) return s;   // CE-NOGOLD: слова/числа со словом ловит ceWordsAt
  const f = (_m: string, sg: string, num: string): string => `${sg}${fmtCe(Number(num.replace(/[^0-9]/g, '')))} CROWN`;
  return s.replace(COIN_RX, f).replace(LONE_COIN_RX, '👑').replace(GOLD_RX, f).replace(GOLD_WORD_RX, 'CROWN');
};
const CE_ATTRS = ['title', 'placeholder', 'aria-label'];   // CE-NOGOLD: подсказки при наведении тоже без золота
const ceAttrs = (n: Element): void => {
  if (typeof n.querySelectorAll !== 'function') return;
  const fix = (el: Element): void => { for (const a of CE_ATTRS) { const v = el.getAttribute(a); if (v && (v.indexOf('🪙') >= 0 || v.indexOf('Gold') >= 0 || CE_HAS_WORD.test(v))) { const nv = ceWordsAt(ceConvText(v), null); if (nv !== v) el.setAttribute(a, nv); } } };
  fix(n); n.querySelectorAll('[title],[placeholder],[aria-label]').forEach(fix);
};
const ceFixTree = (n: Node): void => {
  if (CE_GOLD) { goldFixTree(n); return; }   // GOLD2: 🪙 и «золото» остаются, «N CROWN» → «N 🪙»
  if (n.nodeType === 3) { const p = n.parentElement; if (p && SKIP_TAG.has(p.tagName)) return; const t = n.nodeValue || ''; const nt = ceWordsAt(ceConvText(t), p); if (nt !== t) n.nodeValue = nt; return; }
  if (n.nodeType !== 1 || SKIP_TAG.has((n as Element).tagName)) return;
  const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); const list: Node[] = []; for (let x = w.nextNode(); x; x = w.nextNode()) list.push(x);
  for (const x of list) ceFixTree(x);
  ceCoins(n as Element);   // CE-SHOP2
  ceAttrs(n as Element);   // CE-NOGOLD
};

/** CE-SHOP2: значок монеты/кошеля нарисован отдельным span.emi (emoji-icons.ts), число рядом в соседнем узле — переводим «центы» в CROWN. */
const CE_NUM = '(\\d{1,3}(?:[\\s\\u00a0\\u202f,.]\\d{3})+|\\d+)';
const CE_PREV_RX = new RegExp('([+\\-\\u2212]?)' + CE_NUM + '(\\s*)$');
const CE_NEXT_RX = new RegExp('^(\\s*[\\u00d7x]?\\s*)' + CE_NUM + '(?![\\d%]|[\\s\\u00a0\\u202f,.]\\d)');
const CE_ONLY_RX = new RegExp('^(\\s*[+\\-\\u2212]?[\\u00d7x]?\\s*)' + CE_NUM + '\\s*$');
const ceN = (s: string): number => Number(s.replace(/[^0-9]/g, ''));
function ceCoinSpan(sp: Element): void {
  const el = sp as HTMLElement;
  if (el.dataset.ce) return;
  el.dataset.ce = '1';
  const coin = el.classList.contains('emi-coin'), done = (): void => { if (coin) sp.remove(); else { el.className = 'emi emi-crown'; if (el.firstChild) (el.firstChild as Text).data = '\u{1F451}'; } };
  const num = (m: string): string => fmtCe(ceN(m)) + ' CROWN';
  const pv = sp.previousSibling;
  if (coin && pv && pv.nodeType === 3) { const t = pv as Text, m = CE_PREV_RX.exec(t.data); if (m) { t.data = t.data.slice(0, m.index) + m[1] + num(m[2]!) + m[3]; sp.remove(); return; } }
  let nx: Node | null = sp.nextSibling;
  if (nx && nx.nodeType === 3 && !(nx as Text).data.trim()) nx = nx.nextSibling;
  if (nx && nx.nodeType === 3) { const t = nx as Text, m = CE_NEXT_RX.exec(t.data); if (m) { t.data = m[1] + num(m[2]!) + t.data.slice(m[0].length); done(); return; } }
  if (nx && nx.nodeType === 1 && (nx as Element).children.length === 0) { const m = CE_ONLY_RX.exec(nx.textContent || ''); if (m) { nx.textContent = m[1] + num(m[2]!); done(); return; } }
  if (coin) {
    let pe: Node | null = sp.previousSibling;
    if (pe && pe.nodeType === 3 && !(pe as Text).data.trim()) pe = pe.previousSibling;
    if (pe && pe.nodeType === 1 && (pe as Element).children.length === 0) { const m = CE_ONLY_RX.exec(pe.textContent || ''); if (m) { pe.textContent = m[1] + num(m[2]!); sp.remove(); return; } }
    done();
  }
}
const ceCoins = (n: Element): void => {
  if (typeof n.querySelectorAll !== 'function') return;
  if (n.classList && (n.classList.contains('emi-coin') || n.classList.contains('emi-purse'))) ceCoinSpan(n);
  n.querySelectorAll('.emi-coin,.emi-purse').forEach(ceCoinSpan);
};
let ceLobbyObs: MutationObserver | null = null;
/** CE-SHOP: режим CROWN включён, а мир не загружен (Оружейная в лобби): «Gold»/🪙 на экране → CROWN. */
export function ceInstallTextObs(): void {
  if (ceLobbyObs || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  ceLobbyObs = new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') ceFixTree(m.target); else if (m.type === 'attributes') ceAttrs(m.target as Element); else m.addedNodes.forEach((x) => ceFixTree(x)); } });
  ceLobbyObs.observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['title'] });   // CE-NOGOLD
  ceFixTree(document.body);
}
const SKIP_TAG = new Set(['INPUT', 'TEXTAREA', 'SCRIPT', 'STYLE']);

export class CrownEcon {
  on = false;
  b: CeBal = { dep: 0, conv: 0, earn: 0, mat: 0, tot: 0, bag: 0, sto: 0 };
  items: Record<string, string> = {};
  private v = -1;
  private base: { g: number; p: number } | null = null;   // что зеркало положило на склад (g) и в сумку (p): от них считаем траты и переносы
  private pend = new Map<string, CePend>();
  private inflight = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private viewBusy = false;
  private last: CeView = {};
  private obs: MutationObserver | null = null;
  private pill: HTMLElement | null = null;
  private pillTxt: HTMLElement | null = null;   // CE-TOPUP
  private fanB: HTMLButtonElement | null = null;   // CE-PILLFAN: кнопка «＋» в веере короны
  private inFan = ((): boolean => { try { return typeof localStorage !== 'undefined' && localStorage.getItem('ce:pill-fan') === '1'; } catch { return false; } })();
  private panel: HTMLElement | null = null;
  private refTot: number | undefined;   // CE-REF
  private refToastAt = 0;
  private dropQ: { b: Record<string, unknown>; t: number; k: number }[] = [];   // CE-DROPQ (Иван 06.11): добыча, отклонённая «нет позы», ждёт свежую позу
  constructor(private h: CeHost) {}

  private async post(op: string, body: Record<string, unknown> = {}): Promise<CeView | null> {
    try {
      const r = await fetch(`${apiBase()}/kingdoms/crown`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: this.h.uid(), op, ...body, ...(CE_ACT ? { pk: CE_K } : {}) }) });   // CE-PEG: суммы в запросе — якорные, pk — курс клиента
      if (!r.ok && r.status !== 200) return null;
      return (await r.json()) as CeView;
    } catch { return null; }
  }
  private pendSum(): number { let s = 0; for (const x of this.pend.values()) if (x.t === 's') s += ceToR(x.n); return s; }   // CE-PEG: в реальных центах
  /** Что сейчас в сумке и на складе в РЕАЛЬНЫХ центах с учётом ещё не подтверждённых серверу трат и переносов (для показа). */
  private eff(): { bag: number; sto: number; hol: number } {
    let bag = this.b.bag, sto = this.b.sto, hol = this.b.hol || 0;
    for (const x of this.pend.values()) {
      if (x.t === 'x') { const n = ceToR(x.n); if (x.d === 'put') { bag -= n; sto += n; } else if (x.d === 'take') { sto -= n; bag += n; } else if (x.d === 'hput') { bag -= n; hol += n; } else if (x.d === 'htake') { hol -= n; bag += n; } }   // HOLD-GOLD: и трюм
      else { bag -= ceToR(x.nb || 0); sto -= ceToR(x.ns || 0); }
    }
    return { bag: Math.max(0, bag), sto: Math.max(0, sto), hol: Math.max(0, hol) };
  }
  /** CE-PEG: то же в якорных центах A (зеркало игры: inv.crownBag/inv.crown, цены игры в A). */
  private effA(): { bag: number; sto: number; hol: number } {
    let bag = ceToA(this.b.bag), sto = ceToA(this.b.sto), hol = ceToA(this.b.hol || 0);
    for (const x of this.pend.values()) {
      if (x.t === 'x') { if (x.d === 'put') { bag -= x.n; sto += x.n; } else if (x.d === 'take') { sto -= x.n; bag += x.n; } else if (x.d === 'hput') { bag -= x.n; hol += x.n; } else if (x.d === 'htake') { hol -= x.n; bag += x.n; } }   // HOLD-GOLD
      else { bag -= x.nb || 0; sto -= x.ns || 0; }
    }
    return { bag: Math.max(0, bag), sto: Math.max(0, sto), hol: Math.max(0, hol) };
  }
  /** CE-PEG: сумка в реальных центах — рынок/аренда/гильдия между игроками считают в них. */
  realBag(): number { return this.eff().bag; }
  /** CE-MER: склад в реальных центах (откуда берётся пополнение торговца). */
  realSto(): number { return this.eff().sto; }
  /** HOLD-GOLD 02.12 (Дрон ← AnykeyAM: «нет возможности сложить золото в трюм»): трюм судна в якорных центах (с учётом ещё не подтверждённых переносов). */
  holA(): number { return this.effA().hol; }
  /** HOLD-GOLD: золото из сумки в трюм ('hput') или из трюма в сумку ('htake') — серверной проводкой, как склад: очередь, ключ повтора, повтор при обрыве;
   *  сумма в сумке/трюме меняется сразу (зеркало с учётом очереди), отказ сервера — тост из flush() и откат зеркала. Возвращает поставленное в очередь число (0 — нечего). */
  holdMove(dir: 'hput' | 'htake', a: number): number {
    if (!this.on) return 0;
    const e = this.effA(), q = Math.min(Math.max(0, Math.floor(a)), dir === 'hput' ? e.bag : e.hol);
    if (q < 1) return 0;
    this.pend.set('h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), { t: 'x', n: q, w: 'xfer', d: dir });
    this.mirror(); this.renderPill(); this.kick();
    return q;
  }

  /** Поле ce из ответа /kingdoms/pos (уже проверено, что on). Версия сменилась — перечитать счёт. */
  private isleMsgAt = 0;
  private isleCap = 5000;
  /** CE-ISLE: «Ты накопил N CROWN — купи билет и плыви на материк» (RU/EN). Не чаще раза в gap мс. */
  isleFull(cap: number, gap = 180000): void {
    const now = Date.now();
    if (now - this.isleMsgAt < gap) return;
    this.isleMsgAt = now;
    const n = fmtCr(cap), ru = (this.h.lang ? this.h.lang() : 'ru') === 'ru';
    this.h.toast(ru ? `🎫 Ты накопил ${n} CROWN: это предел острова. Купи билет и плыви на материк!` : `🎫 You have collected ${n} CROWN, the island limit. Buy a ticket and sail to the mainland!`);
  }
  /** CE-ISLE: билет одной серверной операцией (списание + запись), перенос на материк делает игра по ответу. */
  async ticket(cont: string): Promise<{ ok: boolean; msg?: string }> {
    const d = await this.post('ticket', { cont });
    if (!d) return { ok: false, msg: errTxt('no_pose') };
    if (d.ok) { this.apply(d); return { ok: true }; }
    return { ok: false, msg: errTxt(d.err) };
  }
  /** CE-TOSS 11.11 (Дрон): бросить a (якорные центы) из сумки на землю кучкой — решает сервер. '' — легло, иначе текст отказа. */
  async toss(a: number): Promise<string> {
    const k = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    for (let i = 0; i < 3; i++) {
      const d = await this.post('toss', { k, n: Math.max(1, Math.floor(a)) });
      if (!d) { await new Promise((r) => setTimeout(r, 1500)); continue; }
      if (d.b) this.apply(d);
      return d.ok ? '' : '⛔ ' + errTxt(d.err || 'bad');
    }
    return '⛔ ' + errTxt('no_pose');
  }
  fromPose(c: { on?: number; v?: number; pv?: number; tot?: number; il?: { cap: number; used: number; full: number }; tk?: string }): void {
    if (this.dropQ.length) { const q = this.dropQ.splice(0); for (const x of q) this.dropSend(x.b, x.t, x.k); }   // CE-DROPQ: поза дошла — повторяем отклонённую добычу (сервер проверяет её заново)
    if (c.il) this.isleCap = Number(c.il.cap) || this.isleCap;
    if (c.il && c.il.full) this.isleFull(this.isleCap);
    if (c.tk && this.h.ticketSync) this.h.ticketSync(String(c.tk));
    const v = Number(c.v);
    if (!this.on || (Number.isFinite(v) && v !== this.v) || (c.pv != null && Number(c.pv) !== this.pv)) void this.refresh();   // CE-PEG: курс сменился — перечитать счёт и таблицу цен
  }
  async refresh(): Promise<void> {
    if (this.viewBusy) return;
    this.viewBusy = true;
    try { const d = await this.post('view'); if (d) this.apply(d, true); }
    finally { this.viewBusy = false; }
  }
  private pv = -1;   // CE-PEG: версия курса, по которой построено зеркало
  private apply(d: CeView, full = false): void {
    if (full && d.ok && !d.on) { this.off(); return; }
    if (d.pk) { ceIngest(d); this.pv = Number(d.pk.ver) || 0; } else if (d.pt) ceIngest(d);   // CE-PEG
    if (d.chg && d.chg.length) {   // CE-PEG: сервер пересчитал цену по новому курсу — показываем, сколько списано на самом деле
      const exp = d.chg.reduce((u, x) => u + (Number(x.exp) || 0), 0), got = d.chg.reduce((u, x) => u + (Number(x.got) || 0), 0);
      this.h.toast(`👑 Курс обновился: цена пересчитана, списано ${fmtCr(got)} CROWN (по прежнему курсу было бы ${fmtCr(exp)})`);
    }
    if (d.b) {
      const n = (v: unknown): number => Math.floor(Number(v) || 0), tt = n(d.b.tot), hasBag = d.b.bag !== undefined;
      this.b = { cr: n((d.b as { cr?: number }).cr), dep: n(d.b.dep),   /* GC-SPLIT */ conv: n(d.b.conv), earn: n(d.b.earn), mat: n(d.b.mat), tot: tt, bag: hasBag ? n(d.b.bag) : tt, sto: hasBag ? n(d.b.sto) : 0, hol: n(d.b.hol), ...(d.b.bagC ? { bagC: d.b.bagC } : {}), ...(d.b.stoC ? { stoC: d.b.stoC } : {}) };   // HOLD-GOLD: hol — трюм
    }
    if (full && Array.isArray(d.loss)) this.notifyLoss(d.loss, Number(d.bagLifeMin) || 60);
    if (full) { this.last = d; if (d.items) this.items = d.items; }
    if (full && d.ref) {   // CE-REF: тост, когда друг потратил и пришли реферальные
      const rt = Number(d.ref.tot) || 0;
      if (this.refTot !== undefined && rt > this.refTot && Date.now() - this.refToastAt > 15000) {
        this.refToastAt = Date.now();
        const ru = !this.h.lang || /^(ru|uk|be|kk)/i.test(String(this.h.lang() || 'ru'));
        this.h.toast(ru ? `🤝 Реферальные: +${fmtCr(rt - this.refTot)} CROWN от трат друга` : `🤝 Referral: +${fmtCr(rt - this.refTot)} CROWN from a friend's spending`);
      }
      this.refTot = rt;
    }
    if (Number.isFinite(Number(d.v))) this.v = Number(d.v);
    if (!d.b) return;
    if (!this.on) { this.on = true; this.h.setOn(true); this.installObs(); this.mountPill(); }
    this.mirror();
    this.renderPill(); if (this.panel) this.renderPanel();
  }
  /** Зеркало: кошель (inv.crownBag) = «в сумке», сундук (inv.crown) = «на складе» (по серверу, с учётом ещё не подтверждённых операций). */
  private mirror(): void {
    const inv = this.h.inv(); if (!inv) return;
    const e = this.effA();   // CE-PEG
    this.base = { g: e.sto, p: e.bag };
    if (Math.floor(inv.crown || 0) !== e.sto || Math.floor(inv.crownBag || 0) !== e.bag) { inv.crown = e.sto; inv.crownBag = e.bag; this.h.saveRaw(); }
  }
  /** Вызывается из saveInv: что изменилось в сумке (purse) и на складе (gold) против зеркала. Перенос (сумма та же) — операция x; уменьшение суммы — трата; прибавка без сервера — откат. */
  reconcile(inv: { crown: number; crownBag?: number }, why: string): void {
    if (!this.on || this.base === null) return;
    const g = Math.floor(inv.crown || 0), p = Math.floor(inv.crownBag || 0), bs = this.base;
    const dG = g - bs.g, dP = p - bs.p, T = dG + dP;
    if (dG === 0 && dP === 0) return;
    if (T > 0 || g < 0 || p < 0) { inv.crown = bs.g; inv.crownBag = bs.p; return; }   // прибавка без сервера — откат
    const key = (): string => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    let xf = 0, dir: 'put' | 'take' = 'put', nb = 0, ns = 0;
    if (dP > 0 && dG < 0) { xf = dP; dir = 'take'; ns = -T; }          // со склада в сумку (и, возможно, трата со склада)
    else if (dP < 0 && dG > 0) { xf = dG; dir = 'put'; nb = -T; }      // из сумки на склад (и, возможно, трата из сумки)
    else { nb = Math.max(0, -dP); ns = Math.max(0, -dG); }              // обычная трата
    if (xf > 0) this.pend.set(key(), { t: 'x', n: xf, w: 'xfer', d: dir });
    if (nb + ns > 0) this.pend.set(key(), { t: 's', n: nb + ns, w: why || 'other', nb, ns });
    this.base = { g, p };
    this.kick();
  }
  /** CE-PAID: платная услуга — списание CROWN с подтверждением сервера ДО применения. a — якорная цена (A), k — ключ повтора (при повторе тот же).
   *  '' — оплачено (или уже было оплачено этим ключом), 'NET' — нет связи (повторить позже тем же ключом), иначе текст отказа. */
  async payNow(why: string, a: number, k: string): Promise<string> {
    for (let i = 0; i < 3; i++) {
      const d = await this.post('spend', { ops: [{ k, n: Math.max(1, Math.floor(a)), w: why, t: 's', nb: 1, ns: 0 }] });
      if (!d) { await new Promise((r) => setTimeout(r, 1500)); continue; }
      const ok = (d.done || []).map(String).includes(k), b = (d.bad || []).find((x) => String(x.k) === k);
      if (d.b) this.apply(d);
      if (ok) return '';
      return '⛔ ' + errTxt(b ? b.err : d.err || 'bad');
    }
    return 'NET';
  }
  /** Можно ли платить за товар why суммой cost: «только за игру» — без внесённого (dep). '' — можно. */
  canPay(why: string, cost: number): string {
    if (this.items[why] !== 'play') return '';
    const free = this.b.conv + this.b.earn - this.pendSum();
    cost = ceToR(cost);   // CE-PEG: цена игры в A -> реальные центы
    return cost > free ? '⛔ ' + ERR.play_only + ` (доступно ${fmtCr(Math.max(0, free))} CROWN)` : '';
  }
  private kick(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, 300);
  }
  private async flush(): Promise<void> {
    const ops = [...this.pend].filter(([k]) => !this.inflight.has(k)).map(([k, x]) => ({ k, n: x.n, w: x.w, t: x.t, ...(x.t === 'x' ? { d: x.d } : { nb: x.nb || 0, ns: x.ns || 0 }) }));
    if (!ops.length) return;
    for (const o of ops) this.inflight.add(o.k);
    const d = await this.post('spend', { ops });
    for (const o of ops) this.inflight.delete(o.k);
    if (!d || !d.ok && !d.done && !d.bad) { setTimeout(() => this.kick(), 3000); return; }   // обрыв — повтор с теми же k
    for (const k of d.done || []) this.pend.delete(String(k));
    for (const x of d.bad || []) { this.pend.delete(String(x.k)); this.h.toast('👑 ' + errTxt(x.err)); }
    this.apply(d);
    if (this.pend.size) this.kick();
  }
  /** Сообщение о потере: сервер вернул свежие потери сумки (последние 15 мин), каждую показываем один раз. */
  private notifyLoss(loss: { k: number; n: number; t: number }[], lifeMin: number): void {
    let seen: string[] = [];
    try { const a = JSON.parse(localStorage.getItem('surv:ce-loss') || '[]'); seen = Array.isArray(a) ? a.map(String) : []; } catch { /* */ }
    let ch = false;
    for (const x of loss) {
      const k = String(x.k);
      if (!(Number(x.n) > 0) || seen.includes(k) || Date.now() - Number(x.t) > 15 * 60000) continue;
      seen.push(k); ch = true;
      this.h.toast(`☠️ Вы пали и потеряли ${fmtCr(Number(x.n))} CROWN из сумки. Они выпали там, где вы пали: любой игрок рядом может их подобрать в течение ${lifeMin} мин, потом они пропадут. CROWN на складе цел.`);
      this.h.float(`☠️ −${fmtCr(Number(x.n))} CROWN`);
    }
    if (ch) { try { localStorage.setItem('surv:ce-loss', JSON.stringify(seen.slice(-20))); } catch { /* */ } }
    try {   // один раз объясняем, как теперь устроены сумка и склад
      if (!localStorage.getItem('surv:ce-bag-info') && this.on) { localStorage.setItem('surv:ce-bag-info', '1'); this.h.toast('👑 Теперь CROWN делится: 🎒 в сумке (при гибели выпадает) и 🧰 на складе (в безопасности). Складывайте накопленное на склад дома или квадрата.'); }
    } catch { /* */ }
  }
  /** Добыча: сервер сам решает, сколько начислить (с лимитами). */
  drop(src: string, kind: string, key: string, g: number, n: number, pos: number[] | null): void {
    this.dropSend({ src, kind, key, g: Math.max(0, Math.floor(g)), n: Math.max(1, Math.floor(n || 1)), pos }, Date.now(), 0);
  }
  /** CE-DROPQ: отказ no_pose ничего не начислил — на медленной сети ждём следующую позу и шлём ту же заявку снова (до 6 раз, 5 мин). */
  private dropSend(b: Record<string, unknown>, t0: number, k: number): void {
    void this.post('drop', b).then((d) => {
      if (!d) return;
      // BRAIN-0 E2 (07.12.2026): сервер даёт добычу с зверя только по записи боя, а удары уходят со следующей позой — отказ no_kill молча ждёт её и повторяется
      if (d.ok === false && (d.err === 'no_pose' || d.err === 'no_kill') && k < 6 && Date.now() - t0 < 300000) { if (this.dropQ.length < 60) this.dropQ.push({ b, t: t0, k: k + 1 }); return; }
      const add = Math.floor(Number(d.add) || 0);
      // CE-UX: над героем одно число — реально зачисленное; если срезано дневной ступенью, короткая пометка
      // GOLD-NOLIM-2311 (Дрон 23.11): лимитов добычи нет — никаких подписей о лимите
      { const ewp = (d as unknown as { ewp?: string }).ewp; if (d.ok && ewp) try { window.dispatchEvent(new CustomEvent('kw:ewpn', { detail: String(ewp) })); } catch { /* */ } }   // ELITE-WOLF 09.12: оружие с элитного вожака
      { const lt = (d as unknown as { lt?: { n: number; pct: number; w: string; nm: string } }).lt; if (d.ok && lt && lt.n > 0) setTimeout(() => this.h.float(`${lt.w === 'lord' ? '🏰' : '👑'} −${fmtCr(lt.n)} 🪙 налог ${lt.pct}% ${lt.w === 'lord' ? 'лорду ' + lt.nm : 'королю'}`), 900); }   // LAND-TAX 16.12: доля хозяину гектара или королю
      if (d.ok && add > 0) this.h.float(`👑 +${fmtCr(add)} CROWN`);
      else if (d.ok && d.cap === 'day') { /* GOLD-NOLIM-2311: без подписи о лимите */ }
      else if (d.ok === false && d.err) this.h.toast('👑 ' + errTxt(d.err));
      if (d.day) this.last = { ...this.last, day: d.day };
      if (d.ok && d.cap === 'isle') this.isleFull(this.isleCap, 60000);   // CE-ISLE
      this.apply(d);
    });
  }
  off(): void {
    if (!this.on) return;
    this.on = false; this.base = null; this.pend.clear(); this.dropQ = []; ceReset();   // CE-PEG
    this.h.setOn(false);
    this.obs?.disconnect(); this.obs = null;
    this.pill?.remove(); this.pill = null; this.panel?.remove(); this.panel = null; this.fanB?.remove(); this.fanB = null;   // CE-PILLFAN
    if (typeof document !== 'undefined') { document.querySelectorAll('[data-r="crown"]').forEach((e) => { const p = e.parentElement as HTMLElement | null; if (p) p.style.display = ''; }); document.querySelectorAll('#kg-res').forEach((e) => { (e as HTMLElement).style.display = ''; }); }   // CE-BAG: при выходе из режима CROWN HUD возвращается как был
  }

  // ── показ «на экране только CROWN» ──
  private convCrown(s: string): string {   // CE-SHOP: «1 500 Gold» → «15 CROWN», голое «Gold» → «CROWN»
    if (s.indexOf('Gold') < 0) return s;
    return s.replace(GOLD_RX, (_m: string, sg: string, num: string) => `${sg}${fmtCe(Number(num.replace(/[^0-9]/g, '')))} CROWN`).replace(GOLD_WORD_RX, 'CROWN');
  }
  private conv(s: string): string {
    s = this.convCrown(s);   // CE-SHOP
    if (s.indexOf('🪙') < 0) return s;
    return s.replace(COIN_RX, (_m, sg: string, num: string) => {
      const n = Number(num.replace(/[   ,.]/g, ''));
      return `${sg}${fmtCe(n)} CROWN`;
    }).replace(LONE_COIN_RX, '👑');
  }
  private fixNode(n: Node): void {
    if (CE_GOLD) { goldFixTree(n); return; }   // GOLD2
    if (n.nodeType === 3) {
      const p = n.parentElement; if (p && SKIP_TAG.has(p.tagName)) return;
      const t = n.nodeValue || ''; if (t.indexOf('🪙') < 0 && t.indexOf('Gold') < 0 && !CE_HAS_WORD.test(t)) return;   // CE-SHOP
      const nt = ceWordsAt(this.conv(t), p); if (nt !== t) n.nodeValue = nt;
      return;
    }
    if (n.nodeType !== 1 || SKIP_TAG.has((n as Element).tagName)) return;
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    const list: Node[] = []; for (let x = w.nextNode(); x; x = w.nextNode()) list.push(x);
    for (const x of list) this.fixNode(x);
    ceCoins(n as Element);   // CE-SHOP2
    ceAttrs(n as Element);   // CE-NOGOLD
  }
  /** Верхняя полоса HUD: кошель (data-r=purse) — «в сумке», сундук (data-r=gold) — «на складе»; обе суммы в CROWN. */
  private fixHud(): void {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('#kg-res').forEach((e) => { const h = e as HTMLElement; if (h.style.display !== 'none') h.style.display = 'none'; });   // Дрон 03.11: баланс сверху по центру убран, он теперь слева (ce-pill)
    this.syncFan();   // CE-PILLFAN
    const e = this.eff(), vp = fmtCr(e.bag) + ' ' + ceU(), vg = '🧰 ' + fmtCr(e.sto) + ' ' + ceU();   // GOLD2
    document.querySelectorAll('[data-r="purse"]').forEach((el) => { if (el.textContent !== vp) el.textContent = vp; const p = el.parentElement; if (p && p.title !== 'В сумке: при гибели выпадает') p.title = 'В сумке: при гибели выпадает'; });
    document.querySelectorAll('[data-r="crown"]').forEach((el) => {
      if (el.textContent !== vg) el.textContent = vg;
      const p = el.parentElement as HTMLElement | null; if (!p) return;
      if (p.style.display !== '') p.style.display = '';
      if (p.title !== 'На складе: в безопасности') p.title = 'На складе: в безопасности';
      p.childNodes.forEach((nd) => { if (nd === el) return; if (nd.nodeType === 3) { if ((nd as Text).data.trim()) (nd as Text).data = ''; } else if (nd.nodeType === 1 && (nd as HTMLElement).style.display !== 'none') (nd as HTMLElement).style.display = 'none'; });   // значок монеты рядом не нужен: в подписи 🧰
    });
  }
  private installObs(): void {
    if (this.obs || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    this.obs = new MutationObserver((ms) => {
      for (const m of ms) {
        if (m.type === 'characterData') this.fixNode(m.target);
        else m.addedNodes.forEach((x) => this.fixNode(x));
      }
      this.fixHud();
    });
    this.obs.observe(document.body, { childList: true, characterData: true, subtree: true });
    this.fixNode(document.body);
  }

  // ── плашка и панель счёта ──
  private mountPill(): void {
    if (this.pill || typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.className = 'ce-pill';
    el.style.cssText = 'position:fixed;right:calc(env(safe-area-inset-right,0px) + 96px);top:calc(var(--kg-sat,0px) + 26px);z-index:455;padding:2px 4px 2px 7px;white-space:nowrap;border-radius:12px;background:rgba(20,16,8,.82);border:1px solid #c9a24a;color:#ffd34d;font:700 11px system-ui,sans-serif;cursor:pointer;user-select:none;box-shadow:0 2px 6px rgba(0,0,0,.5)';   // Дрон 03.11: прежняя плашка слева перенесена сверху в центр, старый центральный баланс (#kg-res) убран; Дрон 08.11: из центра — вправо к компасу (закрывала склад)
    // Дрон 09.11: плашку можно перетащить куда удобно (нажал и потянул), место запоминается; короткое нажатие — счёт, как раньше
    const PK = 'ce:pill-pos';
    let pos: { fx: number; fy: number } | null = null;
    try { const q = JSON.parse(localStorage.getItem(PK) || 'null'); if (q && isFinite(q.fx) && isFinite(q.fy)) pos = q; } catch { /* */ }
    const place = (): void => {
      if (!pos) return;
      const W = innerWidth, H = innerHeight, bw = el.offsetWidth || 160, bh = el.offsetHeight || 26;
      let l = Math.max(0, Math.min(W - bw, pos.fx * W)), t = Math.max(0, Math.min(H - bh, pos.fy * H));
      const fit = (window as unknown as { __kwPinFit?: (el: Element, l: number, t: number, w: number, h: number, snap: boolean) => [number, number] }).__kwPinFit;   // PIN-SNAP 24.11 (Дрон): впритык к краям, к соседним значкам вплотную
      if (fit) { [l, t] = fit(el, l, t, bw, bh, el.classList.contains('ce-drag')); pos = { fx: l / W, fy: t / H }; }
      el.style.left = l + 'px'; el.style.top = t + 'px'; el.style.right = 'auto';
    };
    let from: { x: number; y: number; bx: number; by: number } | null = null, dragging = false, dragEnd = 0, pos0 = pos, onPlus = false;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); const r = el.getBoundingClientRect(); from = { x: e.clientX, y: e.clientY, bx: r.left, by: r.top }; dragging = false; pos0 = pos; onPlus = !!(e.target as HTMLElement)?.classList?.contains('ce-pill-plus'); try { el.setPointerCapture(e.pointerId); } catch { /* */ } });   // CE-DEPFIX 16.11
    el.addEventListener('pointermove', (e) => {
      if (!from) return;
      if (onPlus) return;   // CE-DEPFIX 16.11: тап по «+» не считаем перетаскиванием (дрожание пальца)
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (!dragging && Math.hypot(dx, dy) < 24) return;   // CE-TOPUP: было 10
      dragging = true; e.stopPropagation();
      pos = { fx: (from.bx + dx) / innerWidth, fy: (from.by + dy) / innerHeight }; el.classList.add('ce-drag'); place(); el.classList.remove('ce-drag');
      document.querySelector('#kg-nl-btn')?.classList.toggle('kg-fb-home', this.onCrown(e.clientX, e.clientY));   // CE-PILLFAN
    });
    let lastAct = 0;
    const act = (e: Event): void => {   // CE-TOPUP: одно действие на касание (pointerup или click, что придёт первым)
      if (Date.now() - lastAct < 500) return; lastAct = Date.now();
      if (onPlus) { this.openTopup(); return; }   // CE-DEPFIX 16.11: нажали «+» — сразу окно пополнения
      const pe = el.querySelector('.ce-pill-plus') as HTMLElement | null, r = pe?.getBoundingClientRect(), x = (e as MouseEvent).clientX, y = (e as MouseEvent).clientY;
      if (r && x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 8 && y <= r.bottom + 8) { this.openTopup(); return; }   // при pointer capture e.target всегда плашка, смотрим координаты
      this.togglePanel();
    };
    const up = (e: PointerEvent): void => {
      e.stopPropagation(); const was = from; from = null;
      if (dragging) {
        dragging = false; dragEnd = Date.now(); document.querySelector('#kg-nl-btn')?.classList.remove('kg-fb-home');
        if (e.type === 'pointerup' && this.onCrown(e.clientX, e.clientY)) { pos = pos0; place(); this.setPillFan(true); return; }   // CE-PILLFAN: бросили на корону — в веер
        try { localStorage.setItem(PK, JSON.stringify(pos)); } catch { /* */ } return;
      }
      if (was && e.type === 'pointerup') act(e);
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('click', (e) => { e.stopPropagation(); if (Date.now() - dragEnd < 400) return; act(e); });
    el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true }); el.addEventListener('touchend', (e) => e.stopPropagation(), { passive: true });
    // CE-TOPUP 12.11: у игрока на Android плашка не открывала пополнение (дрожание пальца >10 px считалось перетаскиванием, а нажатие ждало click).
    // Теперь: текст плашки отдельно, рядом кнопка «＋» (пополнить сразу), нажатие срабатывает на pointerup, порог перетаскивания 24 px.
    const pt = document.createElement('span'); pt.className = 'ce-pill-t'; el.appendChild(pt);
    if (!document.getElementById('ce-pill-css')) { const st = document.createElement('style'); st.id = 'ce-pill-css'; st.textContent = '.ce-pill .emi{width:1.15em!important;height:1.15em!important;line-height:1.15em;vertical-align:-0.22em}'; document.head.appendChild(st); }   // PILL-SMALL
    // CE-DEPFIX 18.11 (Олег): «＋» — самостоятельная НЕперетаскиваемая кнопка. Свои click И pointerup ВСЕГДА открывают
    // пополнение; stopPropagation полностью отвязывает её от drag/tap-машины плашки, её дебаунса (500 мс) и подавления click после drag.
    const pb = document.createElement('button'); pb.type = 'button'; pb.className = 'ce-pill-plus'; pb.title = 'Пополнить CROWN'; pb.setAttribute('aria-label', 'Пополнить CROWN'); pb.textContent = '＋';
    pb.style.cssText = 'display:inline-block;margin-left:5px;min-width:20px;height:20px;line-height:20px;padding:0;text-align:center;border:none;border-radius:10px;background:#c9a24a;color:#241a05;font:900 14px/20px system-ui,sans-serif;vertical-align:middle;cursor:pointer;touch-action:manipulation';
    let pbLast = 0;
    const pbOpen = (e: Event): void => { e.preventDefault(); e.stopPropagation(); if (Date.now() - pbLast < 500) return; pbLast = Date.now(); this.openTopup(); };   // одно открытие на касание (pointerup ИЛИ click — что придёт первым)
    pb.addEventListener('pointerdown', (e) => e.stopPropagation());   // не отдаём нажатие машине перетаскивания плашки
    pb.addEventListener('pointerup', pbOpen);
    pb.addEventListener('click', pbOpen);
    el.appendChild(pb);
    this.pillTxt = pt;
    document.body.appendChild(el);
    this.pill = el;
    place(); addEventListener('resize', () => setTimeout(place, 50));
    addEventListener('kw:layout', () => {   // ROT-SWAP 07.12: место плашки своего положения телефона
      if (!el.isConnected) return;
      let q: { fx: number; fy: number } | null = null;
      try { q = JSON.parse(localStorage.getItem(PK) || 'null'); } catch { /* */ }
      if (q && isFinite(q.fx) && isFinite(q.fy)) { pos = q; place(); return; }
      pos = null; el.style.left = ''; el.style.right = 'calc(env(safe-area-inset-right,0px) + 96px)'; el.style.top = 'calc(var(--kg-sat,0px) + 26px)';
    });
    // PILL-HIDE 25.11 (Дрон: «баланс всегда поверх всех экранов, запарился двигать»): открытое окно мира перекрывает плашку — плашка прячется; закрыл окно — она на прежнем месте
    const WIN_SEL = '.kg-hwin.open,#kg-ov .kg-noob.open,#kg-ov .kg-lord.open,#kg-ov .kg-gearmenu.open';
    const iv = setInterval(() => {
      if (this.pill !== el) { clearInterval(iv); return; }
      let hide = false;
      if (!from) {
        const p = el.getBoundingClientRect();
        if (p.width) for (const w of Array.from(document.querySelectorAll(WIN_SEL))) { const b = w.getBoundingClientRect(); if (b.width && b.height && b.left < p.right && b.right > p.left && b.top < p.bottom && b.bottom > p.top) { hide = true; break; } }
      }
      const v = hide ? 'hidden' : ''; if (el.style.visibility !== v) el.style.visibility = v;
    }, 250);
  }
  // CE-PILLFAN 15.11 (Олег): плашку CROWN можно перетащить на корону — в веере появляется круглая кнопка «＋» (пополнить кошелёк),
  // под ней сколько CROWN в сумке и на складе. Долгое нажатие на кнопку и перенос из веера — плашка снова на экране, где отпустили.
  private onCrown(x: number, y: number): boolean {
    const c = typeof document !== 'undefined' ? document.querySelector('#kg-nl-btn')?.getBoundingClientRect() : null;
    return !!c && c.width > 0 && Math.hypot(x - (c.left + c.width / 2), y - (c.top + c.height / 2)) < 48;
  }
  private setPillFan(v: boolean): void {
    this.inFan = v; try { if (v) localStorage.setItem('ce:pill-fan', '1'); else localStorage.removeItem('ce:pill-fan'); } catch { /* */ }
    if (!v) { this.fanB?.remove(); this.fanB = null; }
    this.syncFan();
    haptic('light');   // APL-UI 27.11: общая обёртка
  }
  private syncFan(): void {
    if (typeof document === 'undefined' || !this.pill) return;
    const fan = this.inFan ? document.getElementById('nl-fan') : null;   // нет веера (короны) — плашка остаётся на экране
    const disp = fan ? 'none' : ''; if (this.pill.style.display !== disp) this.pill.style.display = disp;
    if (!fan) return;
    if (!this.fanB || this.fanB.parentElement !== fan) { this.fanB?.remove(); this.fanB = this.mkFanB(); fan.appendChild(this.fanB); }
    const e = this.eff(), t = `🎒 ${fmtCr(e.bag)}\n🧰 ${fmtCr(e.sto)}`, n = this.fanB.querySelector('.ce-fanb-lbl') as HTMLElement | null;   // CE-DEPFIX 18.11: ярлык по классу (рядом появилась кнопка «↩»)
    if (n && n.textContent !== t) n.textContent = t;
  }
  private mkFanB(): HTMLButtonElement {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ce-fanb'; b.title = 'Пополнить CROWN';
    b.style.cssText = 'position:absolute;width:56px;height:56px;margin:-28px 0 0 -28px;padding:0;border-radius:50%;border:2px solid #ffd166;background:radial-gradient(circle at 50% 38%,#f1d27a,#a87d22);color:#241a05;display:flex;align-items:center;justify-content:center;cursor:pointer;touch-action:none;box-shadow:0 2px 8px rgba(0,0,0,.55);animation:nl-fan-in .26s cubic-bezier(.2,.9,.3,1.25) both;animation-delay:calc(var(--i,0)*22ms)';
    b.innerHTML = '<span style="font:900 30px/1 system-ui,sans-serif;pointer-events:none">＋</span><span class="ce-fanb-lbl" style="position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:3px;font:800 10.5px/1.2 system-ui,sans-serif;white-space:pre;text-align:center;color:#ffd34d;text-shadow:0 1px 3px #000,0 0 6px #000;pointer-events:none"></span>';
    // CE-DEPFIX 18.11 (Олег): ЛЮБОЙ тап по кнопке (короткий или долгий) всегда открывает окно пополнения — никакого «удержание→перенос».
    // Перенос убран; плашку из веера возвращает отдельная маленькая кнопка «↩» (явный жест на отдельном хендле) — игрок не застревает.
    let bLast = 0;
    const bOpen = (e: Event): void => {
      e.preventDefault(); e.stopPropagation();
      if (Date.now() - bLast < 500) return; bLast = Date.now();   // одно открытие на касание (pointerup ИЛИ click)
      const fan = b.parentElement as HTMLElement | null; fan?.classList.remove('open', 'kg-fan-drag'); fan?.parentElement?.classList.remove('kg-fan-on');
      this.openTopup();
    };
    b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); });
    b.addEventListener('pointerup', bOpen);
    b.addEventListener('click', bOpen);
    const ret = document.createElement('span'); ret.className = 'ce-fanb-ret'; ret.title = 'Вернуть плашку на экран'; ret.textContent = '↩';
    ret.style.cssText = 'position:absolute;top:-6px;right:-6px;width:22px;height:22px;line-height:22px;text-align:center;border-radius:11px;background:#2a2412;color:#ffd34d;border:1px solid #c9a24a;font:800 12px/22px system-ui,sans-serif;cursor:pointer;z-index:2';
    const retDo = (e: Event): void => { e.preventDefault(); e.stopPropagation(); this.setPillFan(false); };   // вернуть плашку на экран (выход из веера)
    ret.addEventListener('pointerdown', (e) => e.stopPropagation());
    ret.addEventListener('pointerup', retDo);
    ret.addEventListener('click', retDo);
    b.appendChild(ret);
    return b;
  }
  private renderPill(): void {
    this.fixHud(); const e = this.eff(); if (!this.pillTxt) return;
    // PILL-SMALL 02.12 (Дрон: «окно баланса слишком большое»): шрифт и значки мельче, крупные суммы коротко (2,4М / 240К), без лишней 🪙 и слова CROWN; точные суммы — в панели по нажатию
    const sh = (t: string): string => { const n = Number(t.replace(/\s/g, '').replace(',', '.')); if (!isFinite(n) || n < 100000) return t; return n >= 1e6 ? (Math.floor(n / 1e5) / 10).toLocaleString('ru-RU') + 'М' : Math.floor(n / 1000) + 'К'; };
    const t = `🎒 ${sh(fmtCr(e.bag))} 🧰 ${sh(fmtCr(e.sto))}` + (ceSplit() ? ` \u2060👑 ${sh(crTxt(this.b.cr || 0))}` : '');
    if (this.pillTxt.textContent !== t) this.pillTxt.textContent = t;
  }   // PILL-SMALL; было: `🎒 ${fmtCr(e.bag)} · 🧰 ${fmtCr(e.sto)} ${ceU()}` + (ceSplit() ? ` · \u2060👑 ${crTxt(this.b.cr || 0)} CROWN` : '')
  /** CE-TOPUP: окно пополнения напрямую (кнопка «＋» на плашке и «Пополнить» в шапке панели). */
  private openTopup(): void {
    openDeposit({ post: (op, b) => this.post(op, b || {}), onView: (d) => this.apply(d as CeView, true), toast: (m) => this.h.toast(m), dep: () => ((this.last.dep || {}) as any) });
    void this.refresh();
  }
  private togglePanel(): void {
    if (this.panel) { this.panel.remove(); this.panel = null; return; }
    const el = document.createElement('div');
    el.className = 'ce-panel';
    el.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 60px);transform:translateX(-50%);z-index:456;width:min(420px,94vw);max-height:min(76vh,calc(100vh - 80px));overflow:auto;padding:12px 14px;border-radius:12px;background:rgba(18,20,30,.96);border:1px solid #c9a24a;color:#e8e2cf;font:13px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.6)';
    el.addEventListener('click', (e) => e.stopPropagation());
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(el);
    this.panel = el;
    this.renderPanel();
    void this.refresh();
  }
  /** CE-UX: строка «добыто сегодня X из 100 полностью, дальше половина». */
  private dayRow(_row: (a: string, v: string) => string): string {
    return '';   // GOLD-NOLIM-2311 (Дрон 23.11): строку «Добыто сегодня полностью / дальше половина» убрали совсем
  }
  /** CE-PEG: «≈ X GRAM» мелко рядом с реальной суммой R (по текущему курсу). */
  private gramSmall(r: number): string { const pk = CE_PK; if (!pk || !(pk.cpg > 0)) return ''; return ` <small style="opacity:.7;font-weight:400;font-size:11px">${ceGramTxt(r / CE_K)}</small>`; }
  /** CE-PEG: строка «Курс: 1 GRAM = N CROWN (средний за 24 ч)». */
  private rateRow(): string {
    const pk = CE_PK; if (!pk || !(pk.cpg > 0)) return '';
    const n = (Math.round(pk.cpg * 100) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, ' ');
    const when = pk.at ? new Date(Number(pk.at)).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '';
    if (CE_GOLD) return `<div data-ce-real="1" style="color:#b9b3a0;font-size:12px;margin-top:6px">Курс: <b style="color:#ffd34d">1 CROWN = ${fmtG(ceGoldPerCrown())} 🪙</b> · 1 GRAM = ${n} CROWN (${pk.src === 'ручной курс' ? 'ручной курс' : 'средний за 24 ч'}${when ? ', обновлён ' + when : ''}). Цены в игре — в золоте. Золото покупают за CROWN (1 к 100) или за GRAM по курсу пула.</div>`;   // GOLD2 20.11: курс ровно 1 CROWN = 100 🪙 (привязка к GRAM выключена)
    return `<div style="color:#b9b3a0;font-size:12px;margin-top:6px">Курс: 1 GRAM = ${n} CROWN (${pk.src === 'ручной курс' ? 'ручной курс' : 'средний за 24 ч'}${when ? ', обновлён ' + when : ''}). Цены в магазине и в игре зафиксированы в GRAM и пересчитываются в CROWN по этому курсу, обновление раз в час, не более чем на 10%.</div>`;
  }
  private renderPanel(): void {
    const el = this.panel; if (!el) return;
    const d = this.last, b = this.b, wd = d.wd || {}, rf = d.ref;   // CE-REF   // CE-DEP3: dep больше не нужен
    const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
    const row = (a: string, v: string): string => `<div style="display:flex;justify-content:space-between;gap:8px;padding:2px 0"><span>${a}</span><b style="color:#ffd34d">${v}</b></div>`;
    const btn = 'display:inline-block;margin:4px 6px 0 0;padding:5px 10px;border-radius:8px;border:1px solid #c9a24a;background:#2a2412;color:#ffd34d;text-decoration:none;font-weight:700;cursor:pointer';
    const hist = (d.hist || []).slice(0, 15).map((x) => `<div style="display:flex;justify-content:space-between;color:#b9b3a0;font-size:12px"><span>${new Date(Number(x.t) || 0).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${esc(x.w || x.k)}</span><span>${x.k === 'cr' ? '\u2060' + (Number(x.n) > 0 ? '+' : '') + crTxt(Number(x.n) || 0) + ' CROWN' : (Number(x.n) > 0 ? '+' : '') + fmtCr(Number(x.n) || 0)}</span></div>`).join('');   // GC-SPLIT: движения счёта CROWN — в CROWN
    const why = (wd.why || []).map((s) => `<li>${esc(s)}</li>`).join('');
    el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:15px;color:#ffd34d">${CE_GOLD ? '🪙 Золото' : '👑 Счёт CROWN'}</b><span data-ce="dep0" style="${btn};margin:0 0 0 auto">＋ ${CE_SPLIT && CE_GOLD ? '\u2060CROWN' : CE_GOLD ? 'Купить' : 'Пополнить'}</span><span data-ce="x" style="cursor:pointer;font-size:22px;padding:0 6px 0 12px">✕</span></div>
      <div style="margin-top:8px">${row('🎒 В сумке (выпадет при гибели)', fmtCr(this.eff().bag) + ' CROWN')}${row('🧰 На складе (в безопасности)', fmtCr(this.eff().sto) + ' CROWN')}<!-- HOLD-GOLD 02.12: трюм -->${Number(this.b.hol) > 0 ? row('⚓ В трюме судна (в безопасности)', fmtCr(this.eff().hol) + ' CROWN') : ''}${row('Всего', fmtCr(b.tot - this.pendSum()) + ' CROWN' + this.gramSmall(b.tot - this.pendSum()))}</div>
      ${this.rateRow()}
      <div style="color:#b9b3a0;font-size:12px;margin-top:4px">Добыча, награды и выручка падают в сумку. Если лорд гибнет, вся сумка выпадает на землю: любой рядом может её подобрать (час). Склад и трюм судна при гибели не теряются. Переносите ${CE_GOLD ? 'золото' : 'CROWN'} на склад в своём доме или на складе квадрата (кнопка «Сложить всё»), в плавании — в трюм (окно трюма рядом с сумкой), а чтобы платить из сумки, берите оттуда.</div>
      ${this.dayRow(row)}
      <div style="margin-top:8px">${row('Внесено (пополнено)', CE_GOLD ? fmtCe(b.dep) + ' 🪙' : fmtCr(b.dep) + ' CROWN')}${row('В игре (не выводится)', CE_GOLD ? fmtCe(b.conv) + ' 🪙' : fmtCr(b.conv) + ' CROWN')}${row('Добыто игрой', CE_GOLD ? fmtCe(b.earn) + ' 🪙' : fmtCr(b.earn) + ' CROWN')}${row('из них созрело к выводу', fmtCr(b.mat) + ' CROWN')}</div>
      ${rf && rf.on ? `<div style="margin-top:8px;border-top:1px solid #3a3424;padding-top:8px">${row('🤝 Реферальные (сегодня / всего)', '+' + fmtCr(Number(rf.today) || 0) + ' / +' + fmtCr(Number(rf.tot) || 0) + ' CROWN')}<div style="color:#b9b3a0;font-size:12px">Вы получаете ${Math.round((Number(rf.pct) || 0) * 100)}% с каждой траты друга, пришедшего по вашей ссылке (его сжигание не уменьшается). Награда падает на склад: в «добытое» (созревает 14 дней), если друг тратил внесённое или добытое, и в «в игре» (не выводится), если тратил заработанное в игре. Лимит ${fmtCr(Number(rf.cap) || 0)} CROWN в сутки. Друзей, принёсших награду: ${Number(rf.n) || 0}.</div><span data-ce="refcp" style="${btn};margin:6px 0 0 0">Скопировать ссылку для друзей</span></div>` : ''}
      ${CE_SPLIT && CE_GOLD ? `<div data-ce-real="1" style="margin-top:10px;border-top:1px solid #3a3424;padding-top:8px"><b>👑 Счёт CROWN (токен)</b>
        ${row('CROWN на счёте', crTxt(b.cr || 0) + ' CROWN')}
        <div style="color:#b9b3a0;font-size:12px">CROWN — токен, он отдельно от золота. Пополнение с кошелька (комментарий NZ и ваш id) приходит сюда и в золото не обменивается. Золото добывается в игре.</div>
        <span data-ce="dep" style="${btn};margin:6px 0 0 0">Пополнить CROWN</span>
      </div>` : CE_GOLD ? `<div data-ce-real="1" style="margin-top:10px;border-top:1px solid #3a3424;padding-top:8px"><b>Купить золото</b>
        <div style="color:#b9b3a0;font-size:12px">Переведите CROWN или GRAM на казну: через кошелёк одной кнопкой или вручную по адресу. Через 1-3 минуты на склад придёт золото: 1 CROWN = ${fmtG(ceGoldPerCrown())} 🪙.</div>
        <span data-ce="dep" style="${btn};margin:6px 0 0 0">Купить золото за CROWN</span>
      </div>` : `<div style="margin-top:10px;border-top:1px solid #3a3424;padding-top:8px"><b>Пополнить</b>
        <div style="color:#b9b3a0;font-size:12px">Переведите CROWN или GRAM на казну: через кошелёк одной кнопкой или вручную по адресу. Счёт пополнится сам через 1-3 минуты.</div>
        <span data-ce="dep" style="${btn};margin:6px 0 0 0">Пополнить CROWN</span>
      </div>`}
      <div data-ce-real="1" style="margin-top:10px;border-top:1px solid #3a3424;padding-top:8px"><b>${CE_GOLD ? 'Обмен золота на CROWN' : 'Вывод'}</b>
        ${CE_GOLD ? '<div style="color:#b9b3a0;font-size:12px">Золото обратно в CROWN — только через выкуп игрой: каждые сутки на выкуп идёт 30% вчерашней выручки магазина, но не дороже 1 CROWN за 250 🪙. Игра никогда не отдаёт больше, чем получила.</div>' : ''}
        ${d.wdOn ? '' : `<div style="color:#ffb35a;font-size:12px">${CE_GOLD ? 'Выкуп откроется после ОБТ.' : 'Вывод откроется позже, после проверки.'}</div>`}
        <div style="font-size:12px;color:#b9b3a0">Лимит ${fmtCr((wd.limit || 0) * 100)} CROWN в неделю (осталось ${fmtCr((wd.weekLeft || 0) * 100)}), комиссия ${Math.round((Number(wd.fee) || 0) * 100)}%, нужно ${Number(wd.minHours) || 0} ч в игре (у вас ${Math.floor(Number(wd.hours) || 0)} ч), остров ${wd.island ? 'пройден' : 'не пройден'}.</div>
        ${why ? `<ul style="margin:4px 0 0 16px;padding:0;font-size:12px;color:#ffb35a">${why}</ul>` : ''}
        <div style="margin-top:6px;font-size:12px">Кошелёк: ${wd.wallet ? `<code style="word-break:break-all">${esc(wd.wallet)}</code>` : 'не привязан'}</div>
        <div style="display:flex;gap:6px;margin-top:4px"><input data-ce="addr" placeholder="Адрес кошелька TON" style="flex:1;min-width:0;padding:5px;border-radius:6px;border:1px solid #555;background:#111;color:#eee"><span data-ce="bind" style="${btn};margin:0">Привязать</span></div>
        <div style="display:flex;gap:6px;margin-top:6px"><input data-ce="amt" type="number" min="0" step="1" placeholder="Сколько CROWN" style="flex:1;min-width:0;padding:5px;border-radius:6px;border:1px solid #555;background:#111;color:#eee" ${d.wdOn && wd.can ? '' : 'disabled'}><span data-ce="wd" style="${btn};margin:0;${d.wdOn && wd.can ? '' : 'opacity:.4;pointer-events:none'}">Вывести</span></div>
      </div>
      ${hist ? `<div style="margin-top:10px;border-top:1px solid #3a3424;padding-top:8px"><b>История</b>${hist}</div>` : ''}`;
    el.querySelector('[data-ce="refcp"]')?.addEventListener('click', () => {   // CE-REF
      const link = String(rf?.link || '');
      if (!link) return;
      const done = (): void => this.h.toast('🤝 Ссылка скопирована: ' + link);
      try { void navigator.clipboard.writeText(link).then(done, () => this.h.toast('🤝 Ваша ссылка: ' + link)); } catch (_) { this.h.toast('🤝 Ваша ссылка: ' + link); }
    });
    el.querySelector('[data-ce="x"]')?.addEventListener('click', () => this.togglePanel());
    el.querySelector('[data-ce="dep0"]')?.addEventListener('click', () => this.openTopup());   // CE-TOPUP
    el.querySelector('[data-ce="dep"]')?.addEventListener('click', () => openDeposit({ post: (op, b) => this.post(op, b || {}), onView: (d) => this.apply(d as CeView, true), toast: (m) => this.h.toast(m), dep: () => ((this.last.dep || {}) as any) }));   // CE-DEP3
    el.querySelector('[data-ce="bind"]')?.addEventListener('click', () => {
      const a = (el.querySelector('[data-ce="addr"]') as HTMLInputElement | null)?.value.trim() || '';
      if (!a) return;
      void this.post('wallet', { addr: a }).then((r) => { this.h.toast(r && r.ok ? '👑 Кошелёк привязан' : '👑 ' + errTxt(r?.err)); void this.refresh(); });
    });
    el.querySelector('[data-ce="wd"]')?.addEventListener('click', () => {
      const v = Math.floor(Number((el.querySelector('[data-ce="amt"]') as HTMLInputElement | null)?.value || 0) * 100);
      if (!(v > 0)) return;
      void this.post('withdraw', { n: v }).then((r) => { this.h.toast(r && r.ok ? '👑 Заявка на вывод принята' : '👑 ' + errTxt(r?.err)); void this.refresh(); });
    });
  }
}

// nogold 05.11: ранний старт режима CROWN из запомненного состояния (см. ceCacheSave). Если запомнить нечего (первый вход) — ничего не делаем.
// nogold 05.11: первый вход без запомненного курса: до ответа сервера вместо суммы в голде показываем «…». Исходный текст запоминаем и после ответа
// сервера возвращаем и переводим в CROWN обычным наблюдателем. Не дождались за 8 с (режим CROWN выключен) — возвращаем как было.
const PEND_ORIG = new Map<Text, string>();
let cePendObs: MutationObserver | null = null;
const cePendTree = (n: Node): void => {
  if (n.nodeType === 3) {
    const t = n as Text, p = t.parentElement, v = t.nodeValue || '';
    if (!p || SKIP_TAG.has(p.tagName) || (v.indexOf('🪙') < 0 && v.indexOf('Gold') < 0)) return;
    const nv = v.replace(COIN_RX, '…').replace(GOLD_RX, '…');
    if (nv !== v) { PEND_ORIG.set(t, v); t.nodeValue = nv; }
    return;
  }
  if (n.nodeType !== 1 || SKIP_TAG.has((n as Element).tagName)) return;
  const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); const list: Node[] = []; for (let x = w.nextNode(); x; x = w.nextNode()) list.push(x);
  for (const x of list) cePendTree(x);
  const el = n as Element;
  if (typeof el.querySelectorAll !== 'function') return;
  const spans: Element[] = Array.from(el.querySelectorAll('.emi-coin,.emi-purse'));
  if (el.classList && (el.classList.contains('emi-coin') || el.classList.contains('emi-purse'))) spans.push(el);
  for (const sp of spans) cePendSpan(sp as HTMLElement);   // значок монеты нарисован отдельным span.emi (emoji-icons.ts), число рядом
};
const PEND_EL = new Map<Element, string>(), PEND_SP = new Set<HTMLElement>();
function cePendSpan(sp: HTMLElement): void {
  if (sp.dataset.ce || PEND_SP.has(sp)) return;
  const hide = (): void => { PEND_SP.add(sp); sp.style.display = 'none'; };
  const pv = sp.previousSibling;
  if (pv && pv.nodeType === 3) { const t = pv as Text, m = CE_PREV_RX.exec(t.data); if (m) { PEND_ORIG.set(t, t.data); t.data = t.data.slice(0, m.index) + m[1] + '…' + m[3]; hide(); return; } }
  let nx: Node | null = sp.nextSibling;
  if (nx && nx.nodeType === 3 && !(nx as Text).data.trim()) nx = nx.nextSibling;
  if (nx && nx.nodeType === 3) { const t = nx as Text, m = CE_NEXT_RX.exec(t.data); if (m) { PEND_ORIG.set(t, t.data); t.data = m[1] + '…' + t.data.slice(m[0].length); hide(); return; } }
  if (nx && nx.nodeType === 1 && (nx as Element).children.length === 0) { const m = CE_ONLY_RX.exec(nx.textContent || ''); if (m) { PEND_EL.set(nx as Element, nx.textContent || ''); nx.textContent = m[1] + '…'; hide(); return; } }
  let pe: Node | null = sp.previousSibling;
  if (pe && pe.nodeType === 3 && !(pe as Text).data.trim()) pe = pe.previousSibling;
  if (pe && pe.nodeType === 1 && (pe as Element).children.length === 0) { const m = CE_ONLY_RX.exec(pe.textContent || ''); if (m) { PEND_EL.set(pe as Element, pe.textContent || ''); pe.textContent = m[1] + '…'; hide(); } }
}
function cePendEnd(on: boolean): void {
  if (!cePendObs) return;
  cePendObs.disconnect(); cePendObs = null;
  for (const [t, orig] of PEND_ORIG) { if (t.isConnected && t.nodeValue !== orig && (t.nodeValue || '').indexOf('…') >= 0) t.nodeValue = orig; }
  PEND_ORIG.clear();
  for (const [e, orig] of PEND_EL) { if (e.isConnected && (e.textContent || '').indexOf('…') >= 0) e.textContent = orig; }
  PEND_EL.clear();
  for (const sp of PEND_SP) sp.style.display = '';
  PEND_SP.clear();
  if (on) ceInstallTextObs();
}
function cePendStart(): void {
  if (cePendObs || typeof MutationObserver === 'undefined' || !document.body) return;
  cePendObs = new MutationObserver((ms) => { if (!cePendObs) return; cePendObs.disconnect(); try { for (const m of ms) { if (m.type === 'characterData') cePendTree(m.target); else m.addedNodes.forEach((x) => cePendTree(x)); } } finally { cePendObs?.observe(document.body, { childList: true, characterData: true, subtree: true }); } });
  cePendObs.observe(document.body, { childList: true, characterData: true, subtree: true });
  cePendTree(document.body);
  setTimeout(() => cePendEnd(false), 8000);
}
export function ceCacheBoot(): void {
  try {
    const c = JSON.parse(localStorage.getItem('surv:ce-cache') || 'null') as { pk?: CePk; pt?: Record<string, number> } | null;
    if (!c || !c.pk || !(Number(c.pk.k) > 0)) { if (document.body) cePendStart(); else document.addEventListener('DOMContentLoaded', cePendStart, { once: true }); return; }
    ceIngest({ pk: c.pk, pt: c.pt });
    const go = (): void => { ceInstallTextObs(); };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
  } catch (e) { console.error('[ce-boot]', e); }
}
ceCacheBoot();

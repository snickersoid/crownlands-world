// MERCH 10.11 (Джарвис): странствующие торговцы вместо Оружейной — клиент. Сервер (судья): mp-server/sg-merch.mjs.
// Только у игроков в режиме торговцев (сервер: me.merch.on — тестеры SG_SHOP_TESTERS); остальным модуль ничего не показывает.
// Торговец в мире — модель Торговца/Торговки рынка рабов верхом на коне с телегой 3 ур. в упряжке (kingdom-world.ts merchPut:
// тот же путь отрисовки, что у других лордов — седок, конь, телега с мешками). Над ним — значок товара, имя и ремесло.
// Где он сейчас, считается здесь по тем же формулам, что на сервере (заезд мимо игрока или круг с грамотой).
// Подошёл (≤ 30 м) — торговец останавливается (merch_stop); совсем рядом — его лавка (витрина shop-grades-ui.ts, только его вкладки).
// Сделок с торговцем на ≥ 1000 🪙 (покупки у него + продажа ему через «💰 Скупка», складываются) — грамота: его метка на Карте мира (зажать метку — шпилька едет за ним). MR-MAP 30.11 (Дрон)
import * as pc from 'playcanvas';
import { t } from './i18n';
import { setSgCache, setGoodsCache } from './weapons';
import { imkDeliver, type ImkPend } from './imk';   // IMK 30.11: выдача рынка вещей
import { openGradeShop, closeGradeShop, gradeShopOpen, sgSetsMerchHtml, sgThumbLate, type SgHost } from './shop-grades-ui';   // VGEAR 11.11: sgThumbLate — превью, дорисованное после запасной картинки
/** MERCH2 10.11: каталог сетов для подрежима «🛡 Сеты» окна Героя. */
export const merchSetsHtml = (): string => sgSetsMerchHtml();
import { renderModelThumb } from './armory-thumbs';
import type { ModelStore, ModelKey } from './assets/models';
import type { KingdomWorld } from './kingdom-world';

interface Ctx { overlay: () => HTMLElement | null; world: () => KingdomWorld | null; toast: (m: string, good?: boolean) => void; api: () => string }
type Mo = { d0: number; ts: number; sp: number; da?: number; ta?: number };   // da/ta — подъезд к лорду перед остановкой (Дрон 11.11)
type Vis = Mo & { t0: number; s: number[]; f: number[]; L: number };
type Ch = Mo & { t: number; c: number[]; r: number; th0: number };
export type MerchView = { on: boolean; now?: number; ids?: string[]; need?: number; near?: number; sum?: Record<string, number>; ch?: Record<string, Ch>; v?: Record<string, Vis>; looks?: string[]; px?: Record<string, number>; fast?: number; bal?: number; ign?: number;
  w?: Record<string, Mo>; rv?: string; intro?: Record<string, number>; ng?: number; imk?: { pend?: ImkPend[] } };   // IMK 30.11: выдача рынка вещей   // MERCH3 11.11: w — странствие (общее для всех), intro — знакомства
export type MerchId = 'arms' | 'tailor' | 'goods' | 'rare';
/** Кто что возит (DESIGN §MERCH.2). tabs — вкладки его лавки в витрине. */
export const MERCH: Record<MerchId, { model: string; ic: string; sn: string; tabs: string[] }> = {
  // TOOLS4 27.11 (Дрон: «всем продавцам с повозкой — в продажу самые простые инструменты добычи по себестоимости +30%»): вкладка 'tool' у всех четверых
  arms: { model: 'slave-trader', ic: '⚔️', sn: 'stallion', tabs: ['acrf', 'imk', 'tool', 'mbuy'] },   // ARM-CRF 26.11 (Дрон): только крафтовое оружие I сорта, расходников нет (было ['arms', 'kits'])   // MERCH3 11.11 (Олег): свитков заточки в лавке нет — выпадают из монстров
  tailor: { model: 'slave-trader-w', ic: '👘', sn: 'royal', tabs: ['crf', 'imk', 'tool', 'mbuy'] },   // TLR-CRF 26.11 (Дрон): только кольчуга из железа и кожа (было ['looks', 'cos'])   // MERCH2 10.11: «Сеты» — в окне Героя
  goods: { model: 'slave-trader', ic: '🧺', sn: 'donkey', tabs: ['hz', 'imk', 'tool', 'mbuy'] },   // MR-BUY 26.11 (Дрон): у всех торговцев — вкладка «Скупка»
  rare: { model: 'slave-trader-w', ic: '🐎', sn: 'king', tabs: ['rare', 'imk', 'tool', 'mbuy'] },
};
const IDS = Object.keys(MERCH) as MerchId[];
// TAILOR-HIDE 18.11 (Дрон: «убери пока портниху, оставь только для Дрона»): портниху видит только Дрон
const TAILOR_ONLY = new Set(['446223925']);
const myUid = (): string => { try { return String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || ''); } catch { return ''; } };
// ITEMS-2011 20.11 (Дрон: «пока что убрать торговцев оружием, броней и хоз товаров»): оружейник, портниха и хозяйственник не видны никому; купчиха редкостей осталась
// MR-LIVE 26.11 (Дрон: «все торговцы готовы, убирай их от Дрона и запускай в мир»): все четверо снова у всех, портниха — не только Дрону
const MERCH_OFF = new Set<string>([]);
const merchHidden = (m: string): boolean => MERCH_OFF.has(m);
void TAILOR_ONLY;
// MR-LIVE 26.11: стоянка снята (PARK_UID пустой). Было — MR-PARK 26.11 (Дрон: «всех торговцев на повозках к Дрону на участок, пусть стоят, буду подходить к каждому»): только у Дрона все 4 стоят в ряд у его двора (шаг 12 м)
const PARK_UID = '', PARK_F = [-0.05554, -0.99555, -0.07608];
const PARK: Record<string, number[]> = { arms: [-0.593035, 0.094196, -0.799647], tailor: [-0.589012, 0.094199, -0.802616], goods: [-0.584973, 0.094199, -0.805564], rare: [-0.58092, 0.094196, -0.808492] };
const KEY = 'sg:merch';   // не surv:* — не уходит в профиль
const R = 2400;
// подошёл на 28 м — торговец останавливается (заезд проходит в 9 м от игрока) и открывает лавку один раз за встречу; кнопка — до 32 м;
// сервер продаёт до 45 м (запас на задержку позы); дальше 45 м — лавка закрывается («уехал»)
// Дрон 11.11: было 18/20/34 — лорд сдвинулся с места, где был при заезде, или едет верхом, торговец проезжал в 20–30 м и лавка не открывалась
// Дрон 11.11 (ещё раз): с 60 м торговец сворачивает и едет прямо к лорду (сервер sg-merch.mjs approach), встаёт в ~5 м
// Дрон 18.11: кнопка «🛒 торговец» висела за 32 м (у своей переработки, торговец у шатра вдали) — теперь только вплотную, до 12 м
const VIEW_M = 380, NEAR_BTN = 12, AUTO_OPEN = 28, STOP_M = 60, LEAVE_M = 45;
/** MERCH3: подсказка знакомства — один раз на торговца (на этом устройстве). */
function helloSaid(m: string): boolean { try { const k = 'sg:mr-hi', o = JSON.parse(localStorage.getItem(k) || '{}') || {}; if (o[m]) return true; o[m] = 1; localStorage.setItem(k, JSON.stringify(o)); } catch { /* */ } return false; }

// ── состояние с сервера (кэш — для game.ts/new-lands.ts: «в режиме торговцев?») ──
export const merchState = (): MerchView => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && typeof v === 'object') return v; } catch { /* */ } return { on: false }; };
export const merchOn = (): boolean => merchState().on === true;
/** MERCH-ALL 11.11: грейдов нет (сервер SG_GRADES=off) — бой без грейдов, Оружейник продаёт обычное оружие. */
export const merchNoGrade = (): boolean => merchState().ng === 1;
let skew = 0;
function ingest(mv: unknown): void {
  const v = mv as MerchView | null; if (!v || typeof v !== 'object') return;
  const was = merchState().on;
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* */ }
  if (was !== v.on) { try { window.dispatchEvent(new Event('merch:on')); } catch { /* */ } }
  if (v.now) skew = v.now - Date.now();
  let lost: string[] = []; try { const l = JSON.parse(localStorage.getItem('surv:kw-lost') || '[]'); if (Array.isArray(l)) lost = l.map(String); } catch { /* */ }   // VG-DROP 20.11 (Дрон: «вещи Странника ломаются и выпадают; при смерти вещь выпадает и пропадает у того, кто её купил»): выпавшее/выброшенное не возвращать
  if (v.on && Array.isArray(v.looks)) for (const id of v.looks) if (!lost.includes(id)) ownAdd(id);   // купленное у торговцев — в профиль (облики, броня, питомцы)
  if (Array.isArray(v.imk?.pend) && v.imk.pend.length) void imkDeliver(v.imk.pend, (k) => act({ op: 'imk_ack', k }));   // IMK 30.11: купленное/снятое на рынке вещей, не дошедшее тогда — в сумку
}
const tS = (): number => Date.now() + skew;
export const merchName = (m: string): string => t('sg.mr_' + m + '_nm');
export const merchRole = (m: string): string => t('sg.mr_' + m + '_r');
function ownAdd(id: string): void {
  try { const a = JSON.parse(localStorage.getItem('surv:owned') || '[]'); if (Array.isArray(a) && !a.includes(id)) { a.push(id); localStorage.setItem('surv:owned', JSON.stringify(a)); } } catch { /* */ }
}

// ── геометрия (как mp-server/sg-merch.mjs) ──
const nrm = (v: number[]): number[] => { const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1; return [v[0]! / l, v[1]! / l, v[2]! / l]; };
const add = (a: number[], b: number[], k = 1): number[] => [a[0]! + b[0]! * k, a[1]! + b[1]! * k, a[2]! + b[2]! * k];
const scl = (a: number[], k: number): number[] => [a[0]! * k, a[1]! * k, a[2]! * k];
const dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const crs = (a: number[], b: number[]): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
function basis(c: number[]): [number[], number[]] { let e = crs(c, [0, 1, 0]); if (Math.hypot(e[0]!, e[1]!, e[2]!) < 1e-4) e = crs(c, [1, 0, 0]); e = nrm(e); return [e, crs(c, e)]; }
const motion = (m: Mo, t: number): number => (t >= m.ts ? m.d0 + (t - m.ts) / 1000 * m.sp
  : m.ta != null && m.da != null ? Math.min(m.d0, m.da + Math.max(0, t - m.ta) / 1000 * Math.abs(m.sp)) : m.d0);
const rolling = (m: Mo, t: number): boolean => t >= m.ts || (m.ta != null && motion(m, t) < m.d0 - 0.05);   // едет (в т. ч. подъезжает к лорду)
function pathAt(v: Vis, t: number): { d: number[]; f: number[] } { const dist = Math.min(v.L, motion(v, t)), a = dist / R; return { d: nrm(add(scl(v.s, Math.cos(a)), v.f, Math.sin(a))), f: nrm(add(scl(v.s, -Math.sin(a)), v.f, Math.cos(a))) }; }
export function loopAt(ch: Ch, t: number): { d: number[]; f: number[] } {   // MERCH3: прежний круг с грамотой больше не используется (оставлен для сверки)
  const th = ch.th0 + motion(ch, t) / ch.r, [e, n] = basis(ch.c), rho = ch.r / R;
  const dt = add(scl(e, Math.cos(th)), n, Math.sin(th)), sg = ch.sp < 0 ? -1 : 1;
  return { d: nrm(add(scl(ch.c, Math.cos(rho)), dt, Math.sin(rho))), f: scl(nrm(add(scl(e, -Math.sin(th)), n, Math.cos(th))), sg) };
}
function planPath(P: number[], h: number, L = 420): { s: number[]; f: number[] } {
  const [e, n] = basis(P), ang = h * Math.PI / 4;
  const T = nrm(add(scl(e, Math.cos(ang)), n, Math.sin(ang))), N = nrm(crs(P, T));
  const o = 9 / R, C = nrm(add(scl(P, Math.cos(o)), N, Math.sin(o))), TC = nrm(crs(N, C)), b = (L / 2) / R;
  return { s: nrm(add(scl(C, Math.cos(b)), TC, -Math.sin(b))), f: nrm(add(scl(C, Math.sin(b)), TC, Math.cos(b))) };
}
const arcM = (a: number[], b: number[]): number => Math.acos(Math.max(-1, Math.min(1, dot(nrm(a), nrm(b))))) * R;
// ═══ MERCH3 11.11: странствия — копия mp-server/sg-merch.mjs (MR_LOOPS, MR_ORDER, mrBuild, routeAt; версия MR_RV совпадает с сервером) ═══
const MR_RV = '0d1d4618';
const MR_LOOPS: Record<string, number[][]> = {"kryazh":[[0.744887,0.638788,-0.192597],[0.214791,0.858165,-0.466281],[0.452548,0.810732,-0.371369],[-0.142297,0.989676,0.0171],[0.252057,0.964855,-0.074309],[0.249494,0.966377,-0.062199],[0.47158,0.874063,-0.11673],[0.384387,0.86317,0.327389],[0.561709,0.817399,0.127832],[0.799145,0.593092,0.09803],[0.796328,0.534519,0.28311],[0.941135,0.327185,-0.084937],[0.995864,0.090197,-0.0109],[0.965526,0.045457,-0.256307],[0.89295,-0.376479,-0.246786],[0.860341,0.309844,-0.404735],[0.854965,0.057598,-0.515479],[0.659398,0.593193,-0.461861],[0.568399,0.533899,-0.625999],[0.744887,0.638788,-0.192597]],"niva":[[0.655986,0.133997,0.742784],[0.511161,0.055346,0.857701],[0.256011,0.046802,0.96554],[0.0021,0.610395,0.792094],[0.113169,0.361647,0.925421],[-0.387898,0.698897,0.600897],[-0.144538,0.452012,0.880224],[-0.387582,0.274687,0.879959],[-0.135802,0.146794,0.979801],[0.00384,-0.171497,0.985177],[-0.166497,-0.235195,0.957581],[0.222584,-0.452931,0.863313],[0.178905,-0.673917,0.716818],[0.352518,-0.285078,0.891326],[0.404083,-0.422183,0.811467],[0.551212,-0.529662,0.644689],[0.627506,-0.728807,0.274003],[0.616828,-0.238807,0.749996],[0.789874,-0.328789,0.517683],[0.655986,0.133997,0.742784]],"bor":[[-0.643817,0.349032,-0.680937],[-0.752051,0.483468,-0.447971],[-0.624689,0.550938,-0.553381],[-0.649167,0.740362,-0.174491],[-0.354635,0.526885,-0.772416],[-0.293109,0.757822,-0.582917],[-0.377609,0.181904,-0.907922],[-0.116368,0.217206,-0.969165],[0.069398,0.28749,-0.955266],[0.090801,-0.356404,-0.929909],[0.320398,-0.676695,-0.662895],[0.036676,-0.423452,-0.905176],[-0.370805,-0.473207,-0.799111],[-0.392511,-0.25427,-0.883902],[-0.76541,0.0382,-0.642408],[-0.629434,0.063406,-0.774463],[-0.643817,0.349032,-0.680937]],"kagun":[[-0.702482,-0.582594,0.408781],[-0.818677,-0.445463,0.362395],[-0.898364,-0.388661,0.204656],[-0.894863,-0.445463,0.027966],[-0.810226,-0.582594,-0.064173],[-0.694031,-0.719726,-0.017786],[-0.614344,-0.776527,0.139953],[-0.617845,-0.719726,0.316643],[-0.702482,-0.582594,0.408781]]};
const MR_ORDER: Record<string, string[]> = { arms: ['kryazh', 'niva', 'bor', 'kagun'], tailor: ['niva', 'bor', 'kagun', 'kryazh'], goods: ['bor', 'kagun', 'kryazh', 'niva'], rare: ['kagun', 'kryazh', 'niva', 'bor'] };
const SEA_K = 0.25;
type Mr = { pts: number[][]; hide: number[]; cum: number[]; total: number };
function mrBuild(m: string): Mr {
  const pts: number[][] = [], hide: number[] = [];
  for (const reg of MR_ORDER[m] || []) {
    const L0 = (MR_LOOPS[reg] || []).map(nrm); if (L0.length < 3) continue;
    const L = L0.slice(0, -1);
    let st = 0;
    if (pts.length) { const q = pts[pts.length - 1]!; let bd = 9; L.forEach((x, i) => { const dd = 1 - dot(x, q); if (dd < bd) { bd = dd; st = i; } }); hide[hide.length - 1] = 1; }
    for (let i = 0; i <= L.length; i++) { pts.push(L[(st + i) % L.length]!); hide.push(0); }
  }
  if (pts.length) hide[hide.length - 1] = 1;
  const cum = [0];
  for (let i = 0; i < pts.length; i++) { const a = pts[i]!, b = pts[(i + 1) % pts.length]!; const l = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * R; cum.push(cum[i]! + l * (hide[i] ? SEA_K : 1)); }
  return { pts, hide, cum, total: cum[cum.length - 1]! };
}
const MRC: Record<string, Mr> = {};
const mrOf = (m: string): Mr => MRC[m] || (MRC[m] = mrBuild(m));
function routeAt(m: string, dist: number): { d: number[]; f: number[]; hide: boolean } | null {
  const r = mrOf(m); if (!r.total) return null;
  let x = dist % r.total; if (x < 0) x += r.total;
  let lo = 0, hi = r.pts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (r.cum[mid]! <= x) lo = mid; else hi = mid - 1; }
  const a = r.pts[lo]!, b = r.pts[(lo + 1) % r.pts.length]!, seg = r.cum[lo + 1]! - r.cum[lo]!, k = seg > 0 ? (x - r.cum[lo]!) / seg : 0;
  const om = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  if (om < 1e-9) return { d: a, f: basis(a)[0], hide: !!r.hide[lo] };
  const sn = Math.sin(om), d = nrm(add(scl(a, Math.sin((1 - k) * om) / sn), b, Math.sin(k * om) / sn));
  return { d, f: nrm(add(b, d, -dot(b, d))), hide: !!r.hide[lo] };
}
type At = { d: number[]; f: number[]; moving: boolean; sp: number; loop: boolean; intro?: boolean };
/** Где торговец m сейчас (null — у этого игрока его рядом нет). */
export function merchAt(m: string, t = tS(), v0?: MerchView): At | null {
  const mv = v0 || merchState();
  if (PARK[m] && myUid() === PARK_UID) return { d: PARK[m]!, f: PARK_F, moving: false, sp: 0, loop: false };   // MR-PARK 26.11
  if (!mv.on || merchHidden(m)) return null;   // TAILOR-HIDE 18.11
  const v = mv.v?.[m];
  if (v && motion(v, t) < v.L) { const p = pathAt(v, t); return { ...p, moving: rolling(v, t), sp: Math.abs(v.sp), loop: false, intro: true }; }   // знакомство
  const g = mv.w?.[m]; if (!g || mv.rv !== MR_RV) return null;   // MERCH3: странствие (одно место для всех); другая версия маршрутов — не рисуем
  const r = routeAt(m, motion(g, t)); if (!r || r.hide) return null;   // на переправе не виден
  return { d: r.d, f: r.f, moving: t >= g.ts, sp: Math.abs(g.sp), loop: true };
}

/** SAND-2511 (Дрон 25.11: «куда белый песок пропал?»): квестовые заказы торговцев, убранных ITEMS-2011 (склянки из песка, бурдюк, бочки, манжеты, огненные склянки), принимает Купчиха редкостей. */
export function questMerchAt(m: string): At | null { return merchAt(merchHidden(m) ? 'rare' : m); }

// ── сеть ──
let C: Ctx | null = null;
const initData = (): string => String((window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || '');
async function post(path: string, body: Record<string, unknown> = {}): Promise<any> {   // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!C) return null;
  const r = await fetch(`${C.api()}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tg-init': initData() }, body: JSON.stringify({ initData: initData(), ...body }) });
  const j = await r.json().catch(() => null);
  if (j?.me?.goods) setGoodsCache(j.me.goods);
  if (j?.me && 'merch' in j.me) ingest(j.me.merch);
  if (j?.me?.arms) setSgCache(j.me);
  return j;
}
const act = (body: Record<string, unknown>): Promise<any> => post('/nl/act', body);   // eslint-disable-line @typescript-eslint/no-explicit-any
/** CORPSE-SCR 11.11 (Дрон): свитки подняли с тела — из ждущих на сервере в сумку (ключ повтора тот же при повторе). */
async function bpPick(n: number): Promise<void> {
  const k = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  for (let i = 0; i < 3; i++) {
    try { const r = await act({ op: 'bp_pick', n, k }); if (r) { if (r.ok && r.n) window.dispatchEvent(new CustomEvent('sg:sync')); return; } } catch { /* нет связи */ }
    await new Promise((res) => setTimeout(res, 2000));
  }
}

// ── мир ──
let btn: HTMLButtonElement | null = null, timers: number[] = [], nearM: MerchId | null = null, shopM: MerchId | null = null;
const opened: Record<string, boolean> = {}, stopAt: Record<string, number> = {}, seen: Record<string, number[]> = {};
let lastPoll = 0, polling = false;
function tagHtml(m: MerchId): string {
  const sum = merchState().sum?.[m] || 0, ch = !!merchState().ch?.[m];
  return `<div style="text-align:center;font:800 12px Philosopher,system-ui,sans-serif;color:#ffe2a8;text-shadow:0 1px 3px #000">` +
    `<div style="font-size:22px;line-height:1;filter:drop-shadow(0 0 6px rgba(255,200,90,.8))">${MERCH[m].ic}</div>${esc(merchName(m))}${ch ? ' 📜' : ''}` +
    `<div style="font-size:10.5px;opacity:.88">🛒 ${esc(merchRole(m))}${sum && !ch ? ` · ${Math.floor(sum)}/${Math.floor(merchState().need || 1000)}` : ''}</div></div>`;
}
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]!);
/** Маска 8 направлений заезда, где путь по суше (бит h). */
function headings(w: KingdomWorld, P: number[]): number {
  let m = 0;
  for (let h = 0; h < 8; h++) {
    const pp = planPath(P, h); let ok = true;
    for (let i = 0; i <= 14 && ok; i++) { const a = (i * 30) / R; const d = nrm(add(scl(pp.s, Math.cos(a)), pp.f, Math.sin(a))); if (!w.merchLand(d)) ok = false; }
    if (ok) m |= 1 << h;
  }
  return m;
}
async function poll(force = false): Promise<void> {
  const w = C?.world(); if (!w || polling) return;
  const mv = merchState(), every = mv.fast ? 4000 : 15000;
  if (!force && Date.now() - lastPoll < every) return;
  if (mv.on === false && !force && Date.now() - lastPoll < 60000) return;   // не в режиме — раз в минуту (вдруг включат)
  lastPoll = Date.now(); polling = true;
  try {
    const h = w.merchHero();
    let mk = -1; try { mk = Math.floor(Number((JSON.parse(localStorage.getItem('surv:kw-mob-kills') || '{}') || {}).n)); } catch { /* */ }   // MERCH-ALL: счётчик убитых монстров
    let dz: Record<string, unknown> = {}; try { const o = JSON.parse(localStorage.getItem('surv:kw-sg-drop') || '{}'); if (o && typeof o === 'object') dz = o; if (!dz.dv) { dz.dv = Math.random().toString(36).slice(2, 10); localStorage.setItem('surv:kw-sg-drop', JSON.stringify(dz)); } } catch { /* */ }   // DROP2 11.11: убийства по зонам
    void mk; void dz;   // ITEMS-2011 20.11 (Дрон: «убери из игры заточки»): убийства для выпадения свитков заточки серверу больше не шлём
    const r = await act({ op: 'merch_view', busy: h.busy || !h.ok ? 1 : 0, hd: h.ok ? headings(w, h.d) : 0, cp: 1 });   // CORPSE-SCR 11.11: cp — свиток кладём в тело
    if (r?.drop && (false as boolean)) {   // ITEMS-2011: свитков нет. Было: свиток заточки выпал из монстра — CORPSE-SCR 11.11: в тело, поднять (лорд или лошадь); тела нет — сразу в сумку
      const inBody = w.sgScrollToBody(Number(r.drop) || 0);
      if (!inBody) void bpPick(Number(r.drop) || 0);
      C?.toast('📜 ' + t(inBody ? 'sg.mr_drop_body' : 'sg.mr_drop', { n: String(r.drop) }), true);
    }
  } catch { /* нет связи */ } finally { polling = false; }
}
function tick(): void {
  const w = C?.world();
  if (!w || !btn) return;
  if (w.sgKillAt > lastPoll && Date.now() - lastPoll > 10500) void poll(true); else void poll();   // CORPSE-SCR 11.11: после убийства — о свитке сразу (сервер принимает раз в 10 с)
  const mv = merchState();
  if (!mv.on) { for (const m of IDS) w.merchDrop('merch:' + m); btn.style.display = 'none'; return; }
  const t0 = tS(), h = w.merchHero();
  let best: MerchId | null = null, bd = 1e9;
  for (const m of IDS) {
    const at = merchAt(m, t0, mv);
    if (!at || !h.ok) { w.merchDrop('merch:' + m); delete seen[m]; continue; }
    const dist = arcM(h.d, at.d);
    // шпилька на карте «едет» за торговцем с грамотой
    if (at.loop || mv.ch?.[m]) { const pin = w.merchPinDir(), pr = seen[m]; if (pin && pr && arcM(pin, pr) < 25) w.merchPin(at.d); }
    seen[m] = at.d;
    if (dist > VIEW_M || h.busy) { w.merchDrop('merch:' + m); if (dist > STOP_M + 10) { opened[m] = false; stopAt[m] = 0; } continue; }   // MERCH3: и остановка — заново при следующей встрече
    w.merchPut('merch:' + m, MERCH[m].model, tagHtml(m), at.d, at.f, at.moving ? at.sp : 0, MERCH[m].sn);
    if (dist < bd) { bd = dist; best = m; }
    // подошёл — торговец ждёт (один раз за встречу: постоял пару минут и поехал дальше, покупки продлевают стоянку)
    // Дрон 11.11: mv.ign — торговец этого лорда не замечает (не встаёт и не открывает лавку сам, только кнопкой 🛒)
    if (mv.ign) continue;
    if (dist <= STOP_M && at.moving && (!stopAt[m] || Date.now() - stopAt[m] > 150000)) { stopAt[m] = Date.now(); const mm = m; void act({ op: 'merch_stop', m: mm }).then((r) => { if (r && r.ok === false && stopAt[mm]) stopAt[mm] = Date.now() - 145000; }).catch(() => null); }   // MSTOP-RETRY 18.11: отказ (поза ещё не дошла после фона/входа, merch_pose/merch_far) — повтор через 5 с, а не через 2.5 мин   // MERCH3: снова поехал, а лорд рядом — попросить ещё постоять (сервер: ≤ 10 мин за встречу)
    // MERCH3 11.11 (Олег: «пусть не выскакивает меню торговца сразу… лорд видит его и начинает общение»): лавку сам не открывает —
    // при знакомстве один раз подсказка; поговорить — подойти и нажать «🛒 имя»
    if (at.intro && dist <= AUTO_OPEN && !opened[m]) { opened[m] = true; if (!helloSaid(m)) C?.toast('🛒 ' + t('sg.mr_hello', { name: merchName(m) }), true); }
    if (dist > STOP_M + 10) { opened[m] = false; stopAt[m] = 0; }
  }
  nearM = best && bd <= NEAR_BTN ? best : null;
  btn.style.display = nearM ? '' : 'none';
  if (nearM) { const tx = `🛒 ${MERCH[nearM].ic} ${merchName(nearM)}`; if (btn.textContent !== tx) btn.textContent = tx; }
  if (shopM && gradeShopOpen()) {   // уехал, пока открыта лавка (или игрок ушёл)
    const at = merchAt(shopM, t0, mv);
    if (!at || arcM(h.d, at.d) > LEAVE_M) { closeGradeShop(); C?.toast('🛒 ' + t('sg.mr_left', { name: merchName(shopM) }), false); shopM = null; }
    else if (Date.now() - hbAt > 45000) { hbAt = Date.now(); void act({ op: 'merch_stop', m: shopM }).catch(() => null); }   // пока лавка открыта — торговец ждёт (сервер: не дольше 10 мин за встречу)
  } else if (!gradeShopOpen()) shopM = null;
}

/** Снимок 3D не получился (модель не догрузилась, слабый телефон) — картинка «Ампир» того же рода, чтобы карточка не была пустой. */
function thumbFb(key: string): string {
  const k = key.startsWith('pet-') ? 'horse' : /shield/.test(key) ? 'shield' : /bow|crossbow/.test(key) ? 'bow' : /staff|wand|arcane|spellbook/.test(key) ? 'staff' : /axe/.test(key) ? 'axe' : /dagger/.test(key) ? 'dagger' : /sword/.test(key) ? 'sword' : 'skin';
  return `assets/icons/empire/${k}.webp?v=c20261021`;
}
/** Хозяин витрины в мире (снимки 3D-моделей — рендером Оружейной в приложении мира). */
function host(extra: Partial<SgHost> = {}): SgHost {
  return {
    post: (b) => act(b), me: () => post('/nl/me'), crown: () => true,
    balance: () => Number(merchState().bal) || 0,
    sync: (cb) => { void post('/nl/me').then(() => cb()).catch(() => cb()); },
    toast: (s) => C?.toast(s, !/^⚠/.test(s)),
    addOwned: (id) => ownAdd(id),
    ce: async (op, ex) => {
      const uid = String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || '');
      try { const r = await fetch(`${C!.api()}/kingdoms/crown`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tg-init': initData() }, body: JSON.stringify({ id: uid, op, ...(ex || {}) }) }); return await r.json(); } catch { return null; }
    },
    copy: (s) => { try { void navigator.clipboard?.writeText(s); } catch { /* */ } },
    onResp: (r) => { if (r?.charter) charterShow(String(r.charter)); },
    cartRes: (id) => { const w = C?.world() as unknown as { merchCartRes?: (id: string) => ReturnType<NonNullable<SgHost['cartRes']>> } | null; return w?.merchCartRes ? w.merchCartRes(id) : null; },
    crfStats: (rid) => { const w = C?.world() as unknown as { craftStats?: (rid: string) => string[] } | null; try { return w?.craftStats ? w.craftStats(rid) : []; } catch { return []; } },   // MR-STATS 26.11   // HZ-GAME 26.11
    // превью товара — снимок 3D-модели тем же рендером, что в Оружейной (armory-thumbs.ts), в приложении мира
    thumb: (key) => new Promise<string | null>((res) => {
      const w = C?.world() as unknown as { app?: pc.Application; models?: ModelStore } | null;
      if (!w?.app || !w.models) { res(null); return; }
      const ms = w.models; let left = 50;   // модели по запросу (кони, облики паков) грузятся не сразу — ждём до ~30 с, дальше картинка «Ампир»
      void ms.ensure([key as ModelKey]).catch(() => { /* нет такой модели */ });
      const go = (): void => {
        if (ms.has(key as ModelKey)) {   // очередь снимков могла встать — не дольше 12 с, дальше картинка
          let late = false; const to = window.setTimeout(() => { late = true; res(thumbFb(key)); }, 12000);
          renderModelThumb(w.app!, ms, key as ModelKey).then((u) => { clearTimeout(to); res(u || thumbFb(key)); if (late && u) sgThumbLate(key, u); })   // VGEAR 11.11: медленный телефон — сначала картинка, потом 3D-снимок.catch(() => { clearTimeout(to); res(thumbFb(key)); });
          return;
        }
        if (left-- > 0) window.setTimeout(go, 600); else res(thumbFb(key));
      };
      go();
    }),
    ...extra,
  };
}
let hbAt = 0;
export function openShop(m: MerchId): void {
  shopM = m; hbAt = Date.now();
  void act({ op: 'merch_stop', m }).catch(() => null);   // NETCATCH 14.11: без связи — молча, не unhandled rejection
  const sum = Math.floor(merchState().sum?.[m] || 0), need = Math.floor(merchState().need || 1000), ch = !!merchState().ch?.[m];   // MR-MAP 30.11: золото 1:1
  const tabs = MERCH[m].tabs;   // ARM-CRF 26.11: было — без грейдов у оружейника ['wpn', 'kits'] (MERCH-ALL)
  openGradeShop(host(), { tab: tabs[0]!, tabs, mer: m, title: `${MERCH[m].ic} ${merchName(m)} · ${ch ? '📜' : `📜 ${sum}/${need}`}` });
}
/** Окно «Моё» из окна Героя: свои вещи (надеть, заточить), расходники и знаки, сеты. */
export function openMine(): void { openGradeShop(host(), { tab: 'mine', tabs: ['mine', 'mygoods'], title: '🎒 ' + t('sg.mr_mine'), mine: true }); }
/** Хозяин окна заточки из окна Героя: «купить чертёж» — только рядом с оружейником. */
export function merchEnHost(): { noBuy?: () => string | null; mer?: string } {
  if (!merchOn()) return {};
  return { noBuy: () => t('sg.mr_bp_drop') };   // MERCH3 11.11: свитки заточки у торговцев не продаются — выпадают из монстров
}

// ── грамота ──
function charterShow(m: string): void {
  const el = document.createElement('div'); el.className = 'mr-chart';
  el.innerHTML = `<div class="mr-scroll"><div class="mr-seal">📜</div><b>${esc(t('sg.mr_ch_title'))}</b><div>${esc(t('sg.mr_ch_text', { name: merchName(m), role: merchRole(m) }))}</div><div class="mr-ch2">🗺️ ${esc(t('sg.mr_ch_map'))}</div></div>`;
  document.body.appendChild(el);
  const off = (): void => { el.classList.add('out'); window.setTimeout(() => el.remove(), 400); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); off(); });
  window.setTimeout(off, 5200);
  try { (window as unknown as { Telegram?: { WebApp?: { HapticFeedback?: { notificationOccurred?: (s: string) => void } } } }).Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.('success'); } catch { /* */ }
  void post('/nl/me').catch(() => null);
}
/** Окно Героя: кнопки «🎒 Моё» и «📜 Грамоты» в строке рейтинга (kingdoms.ts renderHeroFull). */
export function merchHeroHook(win: HTMLElement | null, tap: (el: Element | null, fn: () => void) => void, onSets?: () => void): void {
  if (!win || !merchOn()) return;
  const row = win.querySelector('.hf-kd'); if (!row || row.querySelector('.mr-hb')) return;
  const mv = merchState(), chs = IDS.filter((m) => mv.ch?.[m]);
  const b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'mr-hb mr-mine'; b1.textContent = '🎒 ' + t('sg.mr_mine');
  const b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'mr-hb mr-chs'; b2.textContent = '📜 ' + t('sg.mr_chs', { n: String(chs.length) });
  void b1;   // Олег 11.11 (лошадь): «🎒 Моё» из окна Героя убрана
  row.appendChild(b2);
  void onSets;   // MERCH3 11.11: одно окно сетов — Дрона (hf-sets2 в окне Героя, SETSCROLL 11.11); кнопку «🛡 Сеты» (MERCH2) не показываем
  tap(b2, () => {
    const list = IDS.filter((m) => !merchHidden(m)).map((m) => { const s = Math.floor(mv.sum?.[m] || 0), need = Math.floor(mv.need || 1000); return `<div class="mr-chr${mv.ch?.[m] ? ' on' : ''}"><i>${MERCH[m].ic}</i><span><b>${esc(merchName(m))}</b> · ${esc(merchRole(m))}</span><em>${mv.ch?.[m] ? '📜 ' + esc(t('sg.mr_ch_on')) : `${s} / ${need} 🪙`}</em></div>`; }).join('');
    const el = document.createElement('div'); el.className = 'mr-chart mr-list';
    el.innerHTML = `<div class="mr-scroll"><b>📜 ${esc(t('sg.mr_chs_t'))}</b>${list}<div class="mr-ch2">${esc(t('sg.mr_chs_note'))}</div></div>`;
    document.body.appendChild(el);
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); el.remove(); });
  });
}

// ── карта мира: торговцы с грамотой ──
function marks(): { kind: 'merch'; dir: pc.Vec3; label: string; ic: string }[] {
  const mv = merchState(); if (!mv.on) return [];
  const out: { kind: 'merch'; dir: pc.Vec3; label: string; ic: string }[] = [];
  for (const m of IDS) {
    if (!mv.ch?.[m]) continue;   // без грамоты — не видно
    const at = merchAt(m, tS(), mv); if (!at) continue;
    out.push({ kind: 'merch', dir: new pc.Vec3(at.d[0], at.d[1], at.d[2]), label: `${MERCH[m].ic} ${merchName(m)} · ${merchRole(m)}`, ic: MERCH[m].ic });
  }
  return out;
}

const CSS = `
#kg-ov .kg-item.kg-rr1{box-shadow:inset 0 0 0 2px #9aa0a6}#kg-ov .kg-item.kg-rr1>b{color:#c9ced3!important}
#kg-ov .kg-item.kg-rr2{box-shadow:inset 0 0 0 2px #3fbf5a,0 0 6px rgba(63,191,90,.55)}#kg-ov .kg-item.kg-rr2>b{color:#5fe07a!important}
#kg-ov .kg-item.kg-rr3{box-shadow:inset 0 0 0 2px #a35bff,0 0 7px rgba(163,91,255,.6)}#kg-ov .kg-item.kg-rr3>b{color:#c08cff!important}
#kg-ov .kg-item.kg-rr4{box-shadow:inset 0 0 0 2px #f5e12a,0 0 9px rgba(245,225,42,.7)}#kg-ov .kg-item.kg-rr4>b{color:#fff36a!important}
#kg-ov .kg-item.kg-rr5{box-shadow:inset 0 0 0 2px #e9eef6,0 0 9px rgba(220,230,245,.75)}#kg-ov .kg-item.kg-rr5>b{color:#ffffff!important}/* VGEAR 11.11 (Олег): +9… — жёлтый (было золото), Странник на пределе — серебро */
.mr-chart{position:fixed;inset:0;z-index:10090;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);animation:mrIn .25s ease-out}
.mr-chart.out{opacity:0;transition:opacity .35s}
.mr-scroll{max-width:min(420px,86vw);max-height:calc(100% - 24px - max(var(--sg-tt,0px),var(--kg-cst,0px)));margin-top:max(var(--sg-tt,0px),var(--kg-cst,0px));overflow:auto;padding:14px 18px;border-radius:10px;text-align:center;color:#3b2508;font:600 13px/1.35 Philosopher,Georgia,serif;
  background:linear-gradient(180deg,#f3e2b5,#e2c88a 60%,#d2b06c);box-shadow:0 0 0 2px #8a6a2a,0 10px 30px rgba(0,0,0,.6);transform-origin:50% 0;animation:mrUnroll .9s cubic-bezier(.2,1.2,.4,1) both}
.mr-scroll b{display:block;font-size:16px;margin:2px 0 6px;color:#5a2f05}
.mr-seal{font-size:40px;line-height:1;animation:mrSeal 1.2s ease-out both}
.mr-ch2{margin-top:8px;font-size:12px;color:#6b4a14}
.mr-chr{display:flex;align-items:center;gap:8px;text-align:left;padding:5px 2px;border-top:1px solid rgba(90,47,5,.25);font-size:12.5px}
.mr-chr i{font-style:normal;font-size:20px}.mr-chr span{flex:1}.mr-chr em{font-style:normal;font-weight:800;color:#7a4a0a;white-space:nowrap}
.mr-chr.on em{color:#2f6b12}
@keyframes mrIn{from{opacity:0}to{opacity:1}}
@keyframes mrUnroll{0%{transform:scaleY(.05);opacity:.3}60%{transform:scaleY(1.06);opacity:1}100%{transform:scaleY(1)}}
@keyframes mrSeal{0%{transform:scale(.3) rotate(-30deg);opacity:0}60%{transform:scale(1.25) rotate(8deg);opacity:1}100%{transform:scale(1) rotate(0)}}
`;
export function initMerch(c: Ctx): void {
  destroyMerch();
  C = c;
  const ov = c.overlay(); if (!ov) return;
  if (!document.getElementById('mr-css')) { const st = document.createElement('style'); st.id = 'mr-css'; st.textContent = CSS; document.head.appendChild(st); }
  btn = document.createElement('button'); btn.id = 'kg-merch-btn'; btn.type = 'button';
  btn.style.cssText = 'display:none;padding:10px 16px;border-radius:12px;border:1px solid #e8c15a;background:rgba(40,28,8,.92);color:#ffe28a;font:800 14px system-ui,sans-serif;white-space:nowrap';
  (ov.querySelector('#kg-lact') || ov).appendChild(btn);
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (nearM) openShop(nearM); });
  timers.push(window.setInterval(tick, 100), window.setTimeout(() => void poll(true), 2500));
  const w0 = (): void => { const w = c.world(); if (w) { w.merchMarks = marks; w.sgPickFn = (n: number) => void bpPick(n); } else timers.push(window.setTimeout(w0, 1000)); };
  w0();
  // веер короны: «Купить землю» (new-lands.ts шлёт merch:fan); «Рефералы» — в окне Героя (Олег 10.11, делается отдельно на бете)
  window.addEventListener('merch:fan', onFan);
  (window as unknown as { __merch?: unknown }).__merch = { rv: MR_RV, route: (m: string) => mrOf(m), at: (m: string) => merchAt(m), state: merchState, open: (m: MerchId) => openShop(m), mine: openMine, poll: () => poll(true), near: () => nearM, charter: charterShow };   // для робота песочницы
}
function onFan(e: Event): void {
  const k = String((e as CustomEvent).detail || '');
  if (k === 'sgland') openGradeShop(host(), { tab: 'land', tabs: ['land'], title: '🏰 ' + t('sg.mr_fan_land') });}
export function destroyMerch(): void {
  for (const x of timers) { clearInterval(x); clearTimeout(x); }
  timers = [];
  window.removeEventListener('merch:fan', onFan);
  const w = C?.world(); if (w) { for (const m of IDS) w.merchDrop('merch:' + m); w.merchMarks = null; }
  btn?.remove(); btn = null; nearM = null;
}

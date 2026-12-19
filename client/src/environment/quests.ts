/**
 * Джарвис 17.10 (квесты): клиент квестов «Новых Земель».
 * Сервер — mp-server/quests.mjs и clans.mjs (/root/work/quests/SERVER.md), проект — ENGINE.md §8-11, CLANS.md §8.
 * Здесь: журнал заданий (окно «Ампир»: Сюжет · Путь лорда · Охота · Дозор · Клан), трекер текущей цели одной строкой
 * под балансами, уведомления каналом ui/notify.ts (только «Новое задание › Журнал» и «Выполнено › Забрать», ключ q:<id>,
 * не чаще раза в 60 с — тики прогресса только в трекере), награды по подписанному ответу /q/claim (зачисление один раз
 * на nonce, затем /q/ack), события T0 (/q/report: билет с Острова, работа рабочему, разговор со спутником — только когда
 * их ждёт задание, не чаще раза в сутки), письма рыцарей с меткой ⁣q:<id>:offer|done → текст на языке игрока,
 * «!» / «?» над рыцарем-стражем, реплики Ингрид и Эрика к заданиям дуги, метки целей на карте мира.
 * Окно клана — quests-clan.ts. Тексты — i18n-data/q.json (пространство q в I18N_NS плагина tools/vite-i18n-langs.mjs);
 * нет строки — запасной русский текст из каталога сервера. Игру не меняет: мир виден через узкий QuestWorld.
 * Раунд 1 (TEST-1.md, REVIEW-1.md; заметки CLIENT.md «Исправления раунда 1»): «✉️ Написать рыцарю» в карточке задания и в письме
 * (цели talk выполнимы издалека, QuestHost.lord), короткая карточка письма, трекер после высадки ведёт по дуге rp_01–rp_03,
 * пропущенные — ⏭, метка письма-задания — только от рыцарей, метки карты считаются раз в 5 с, билет с Острова сообщается всегда.
 */
import { t, currentLang } from '../i18n';
import { notify } from '../ui/notify';
import { LAND_GEO } from './land-geo';
import { fmtCr } from '../crown-econ';   // Олег 17.11: награда квеста — реальные CROWN
import { clanTab, clanAct, clanInput, clanReset, clanLoad, clanRally, type ClanCtx } from './quests-clan';
import { openResHelp, resHelpKeyOf } from '../res-help';   // OIL-HELP
import { RANK_Q, rankSet } from '../rank';   // RANK-Q 17.12
import { qiNeedSet } from '../qi-mark';   // QI-GUIDE 17.12

// ───────── типы ответа сервера ─────────
export interface QObj { t: string; [k: string]: unknown }
export interface QDef {
  id: string; chain?: string; act?: number; n?: number; kind: string; giver?: string; repeat?: string; minSec?: number; off?: boolean; trust?: string;
  req?: { after?: string[]; stage?: string; has?: string[]; house?: number; clan?: boolean; claimZone?: string; crownMin?: number };
  obj: QObj[];
  rew?: { crownA?: number; raw?: number; petXp?: number; crown?: number; title?: string | null; crownIf?: { pay?: string; n?: number }; crownRebate?: { share?: number; max?: number }; seasonPts?: number };
  title?: string; text?: string; done?: string | Record<string, string>;
}
interface QCat { v: string; quests: QDef[]; titles?: { id: string; ru?: string }[] }
interface QAct { id: string; p: number[]; need: number[]; t0: number; per?: string }
interface QReady { id: string; t1?: number; per?: string; wait?: number; zone?: string; at?: number; rdy?: number }   // раунд 2 (TEST-2 С1): at — когда можно забрать (часы сервера), rdy — то же по часам клиента
export interface QGrant { crownA?: number; ceCrown?: number; raw?: Record<string, number>; petXp?: number; title?: string | null }
interface QClaim { q?: string; per?: string; grant?: QGrant; nonce?: string; sig?: string; crown?: { want: number; paid: number; queued: number; cut: number; why?: string } }
export interface QWeekObj { q: string; at: number; prog: number; need: number; done: boolean; mine: number; minEach: number }
export interface QClanBrief { id: string; name: string; tag: string; role: string; n: number; treasury: number; ripe: number; week: { k: string; raids: number; obj: QWeekObj[] } }
interface QState {
  ok: boolean; v: number; cv: string; same?: number; error?: string;
  active: QAct[]; ready: QReady[]; fin: string[]; skp?: string[]; pin: string | null; offers: string[]; daily: string[]; weekly: string[]; titles: string[];
  world: { season: number; wins: number };
  caps: { day: { crownA: number; max: number }; week: { crownA: number; max: number }; crown: { today: number; life: number; max: number; queued: number } };
  owe: number; pending: QClaim[]; clan: QClanBrief | null; cl?: number; now?: number; dk?: number[];   // раунд 2: cl 0 — кланы выключены (QUEST_CLANS=0), now — время сервера; заход 2: dk — руины Кагуна [x, y, z, cos радиуса пинга]
}

/** Мир (kingdom-world.ts) — только то, что нужно квестам. */
export interface QuestWorld {
  questHas(): string[];
  questPos(): number[] | null;   // заход 2 (VERIFY-FINAL-1 С2): точка лорда на шаре — в подписанный /q/state
  questGrant(g: QGrant): void;
  questCrown(): number;
  questSpendCrown(n: number): boolean;
  questHome(): string;
  questComp(): 'ingrid' | 'eric' | null;
  questCompNear(): boolean;
  questCompSay(s: string): boolean;
  isMapMode(): boolean;
  questEv: ((ev: string) => void) | null;
  questDone?: ((id: string) => boolean) | null;   // BQ 20.11: пройден ли квест (открывает постройки)
  qMark: ((id: string) => string) | null;
  qMarks: (() => { d: number[]; label: string }[]) | null;
  questGuideSet?(d: number[] | null, label?: string): void;   // QGUIDE
  questGuideDist?(): number;   // QGUIDE
  questSpot?(what: string): number[] | null;   // QGUIDE
  questWhere?(): string[];   // QGUIDE
}
/** Оверлей мира (kingdoms.ts). */
export interface QuestHost {
  api(): string;
  root: HTMLElement;
  world(): QuestWorld | null;
  closeOthers(): void;
  closeLord(): void;
  btn(): HTMLElement | null;
  crown(): number | null;
  /** Окно разговора с лордом или рыцарем (kingdoms.ts openLordPanel) — писать рыцарю издалека (раунд 1: TEST-1 B1, M3). */
  lord?(id: string, name: string): void;
  /** Лорд ещё на Острове Нубов (шаг острова не free): награды «забрать на материке» не ведут трекер (раунд 1). */
  isle?(): boolean;
}

// ───────── состояние модуля ─────────
let H: QuestHost | null = null;
let S: QState | null = null;
let CAT: QCat | null = null;
const BY = new Map<string, QDef>();
const IDX = new Map<string, number>();
let on = false, timer = 0, refBusy = false, refAgain = false, refAt = 0, verWant = 0, failN = 0;
let jEl: HTMLElement | null = null, tEl: HTMLElement | null = null;
let jOpen = false, tab: Tab = 'story', focusId = '', openId = '', flashMsg = '', flashUntil = 0, lastJ = '', lastT = '', jDirty = false;
let lastAsk = 0, clanPrimed = false;
let clanOnly = false;   // Олег 18.10: кланы — отдельное окно (кнопка «Кланы»), в журнале заданий вкладки «Клан» нет
const sayDone = new Set<string>();
const claimBusy = new Set<string>();
const usedNonce = new Set<string>();
type Tab = 'story' | 'path' | 'hunt' | 'watch' | 'clan';
const TABS: Tab[] = ['story', 'path', 'hunt', 'watch', 'clan'];

const CAT_KEY = 'surv:q-cat', NONCE_KEY = 'surv:q-nonces', SEEN_KEY = 'surv:q-seen', OUT_KEY = 'surv:q-out', EVD_KEY = 'surv:q-evday2';   // Q-OUTLOST 09.12: новый ключ — потерянные сегодня события уйдут повторно
const KN: Record<string, string> = { '9999000001': 'isle', '9999000002': 'bor', '9999000003': 'niva', '9999000004': 'kryazh' };   // как AG:14-21
const KID: Record<string, string> = Object.fromEntries(Object.entries(KN).map(([k, z]) => [z, k]));
const MARK_RE = /^⁣q:([a-z0-9_]{2,24}):(offer|done)$/;
// обучающая дуга после высадки: квадрат → переработка → Дом 1; пока она не пройдена, трекер ведёт по ней раньше сюжета (TEST-1 M1)
const ARC = ['rp_01', 'rp_02', 'rp_03'];
// направления причалов — копия client/src/environment/ferry.ts:48-53 (PIERS.d), только для меток карты
const PIER_D: Record<string, number[]> = {
  bor: [-0.831392, -0.072287, -0.550965], niva: [0.436379, 0.329286, 0.837344], kryazh: [0.694852, 0.559634, 0.451654],
  kagun: [-0.47057, -0.477231, 0.742169], tomb: [-0.742374, 0.60029, 0.297545],
};
const KIND_ORD: Record<string, number> = { story: 0, tutorial: 1, hunt: 2, clan: 3, weekly: 4, daily: 5 };
const RAW_ICON: Record<string, string> = { wood: '🪵', food: '🌾', ore: '⛏️' };
const RAW_OF: Record<string, string> = { bor: 'wood', niva: 'food', kryazh: 'ore' };

// ───────── мелочи ─────────
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const fmtN = (n: number): string => Math.round(n).toLocaleString('ru-RU');
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const lsGet = <T>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const lsSet = (k: string, v: unknown): void => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим — живём в памяти */ } };
const initData = (): string => { try { return String((window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || ''); } catch { return ''; } };
export const opKey = (p: string): string => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const mskDay = (ms = Date.now()): number => Math.floor((ms + 3 * 3600000) / 86400000);
/** «1 ч 5 мин», «5 мин», «40 с». */
export function fmtDur(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s >= 3600) { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h} ${t('q.ui.u_h')}` + (m ? ` ${m} ${t('q.ui.u_m')}` : ''); }
  if (s >= 60) return `${Math.ceil(s / 60)} ${t('q.ui.u_m')}`;
  return `${s} ${t('q.ui.u_s')}`;
}
const mmss = (sec: number): string => { const s = Math.max(0, Math.floor(sec)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
/** t() с запасным текстом: нет ключа — fb. */
export function tq(key: string, fb: string, p?: Record<string, string | number>): string {
  const s = t(key, p);
  if (s !== key) return s;
  return p ? fb.replace(/\{(\w+)\}/g, (_m, n: string) => (p[n] != null ? String(p[n]) : `{${n}}`)) : fb;
}

// ───────── сеть: один поток запросов, лимиты сервера 4/с (/q) и 2/с (/clan) ─────────
let chain: Promise<unknown> = Promise.resolve();
let lastReqAt = 0;
export function qPost<T>(path: string, body: Record<string, unknown> = {}): Promise<T | null> {
  const gap = path.startsWith('/clan/') ? 560 : 280;
  const run = async (): Promise<T | null> => {
    if (!H) return null;
    const id = initData(); if (!id) return null;
    const w = lastReqAt + gap - Date.now(); if (w > 0) await sleep(w);
    lastReqAt = Date.now();
    try {
      const r = await fetch(H.api() + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData: id, ...body }) });
      if (r.status === 429) return { ok: false, error: 'rate' } as unknown as T;
      return (await r.json()) as T;
    } catch { return null; }
  };
  const p = chain.then(run, run);
  chain = p.catch(() => null);
  return p;
}

// ───────── каталог ─────────
function setCat(c: QCat): void {
  CAT = c; BY.clear(); IDX.clear();
  c.quests.forEach((q, i) => { if (q && q.id && !q.off) { BY.set(q.id, q); IDX.set(q.id, i); } });
}
async function ensureCatalog(cv: string): Promise<void> {
  if (CAT && CAT.v === cv) return;
  if (!CAT) { const c = lsGet<QCat | null>(CAT_KEY, null); if (c && c.v === cv && Array.isArray(c.quests)) setCat(c); }
  if ((CAT && CAT.v === cv) || !H) return;
  try {
    const r = await fetch(H.api() + '/q/catalog?v=' + encodeURIComponent(cv));
    const c = (await r.json()) as QCat;
    if (c && Array.isArray(c.quests)) { setCat(c); lsSet(CAT_KEY, c); }
  } catch { /* старый каталог лучше, чем ничего */ }
}

// ───────── тексты квеста ─────────
type QF = 't' | 'd' | 'offer' | 'done' | 'done_i' | 'done_e' | 'ask_i' | 'ask_e';
function needOf(o: QObj): number {
  if (o.t === 'zone') return Math.max(1, Number(o.sec) || 1);
  if (o.t === 'quests') return Math.max(1, Array.isArray(o.ids) ? o.ids.length : 1);
  if (o.t === 'clan') return o.op === 'give' ? Math.max(1, Number(o.n) || 1) : 1;
  return Math.max(1, Number(o.n) || 1);
}
/** Текст квеста на языке игрока; нет перевода — русский из каталога. */
export function qtx(id: string, f: QF): string {
  const q = BY.get(id);
  const need = q && q.obj[0] ? needOf(q.obj[0]) : 1;
  const p = { need, n: need };
  let fb = '';
  if (q) {
    if (f === 't') fb = q.title || id;
    else if (f === 'd' || f === 'offer') fb = q.text || '';
    else if (f.startsWith('done')) { const d = q.done; fb = typeof d === 'string' ? d : d ? (d[f === 'done_e' ? 'eric' : 'ingrid'] || Object.values(d)[0] || '') : ''; }
  }
  return tq(`q.${id}.${f}`, fb || (f === 't' ? id : ''), p);
}
const title = (id: string): string => qtx(id, 't');
function kindName(k: unknown): string {
  const L = (Array.isArray(k) ? k : [k]).map(String);
  const s = new Set(L);
  if (L.length && L.every((x) => ['wolf', 'deer', 'alpha'].includes(x)) && s.size > 1) return t('q.k.beast');
  if (L.length === 1 && L[0] === 'tomb*') return t('q.k.tomb');
  if (L.length && L.every((x) => /^tomb\d+a$/.test(x))) return t('q.k.archer');
  if (L.length && L.every((x) => /^tomb\d+a?$/.test(x))) {
    const lv = [...new Set(L.map((x) => Number(x.replace(/\D/g, ''))))].sort((a, b) => a - b);
    return t('q.k.tomb_lvl', { n: lv.length > 1 ? lv[0] + '–' + lv[lv.length - 1] : String(lv[0]) });
  }
  return L.map((x) => tq('q.k.' + x.replace(/\*$/, ''), x)).join(', ');
}
function zoneName(z: string): string {
  if (z.startsWith('pier')) return t('q.z.pier');
  return tq('q.z.' + z, z);
}
function objLabel(o: QObj): string {
  const night = o.night ? ' · ' + t('q.o.night') : '', blood = o.blood ? ' · ' + t('q.o.blood') : '';
  switch (o.t) {
    case 'talk': return '💬 ' + (o.npc === 'companion' ? t('q.o.talk_comp', { name: compName() }) : o.npc === 'knight:isle' ? t('q.o.talk_isle') : t('q.o.talk_home'));
    case 'client': return '✋ ' + tq('q.o.ev_' + String(o.ev), String(o.ev));
    case 'zone': return '📍 ' + zoneName(String(o.z || '')) + (o.notZ === 'plot' ? ' · ' + t('q.o.not_plot') : '') + night + blood;
    case 'qi': return String(o.ic || '🎖') + ' ' + String(o.nm || '') + (o.src ? ' · ' + String(o.src) : '');   // RANK-Q 17.12: квестовый предмет звания
    case 'kill': return '⚔️ ' + kindName(o.k) + (o.distinct ? ' · ' + t('q.o.distinct') : '') + (o.zone ? ' · ' + zoneName(String(o.zone)) : '') + night + blood;
    case 'estate': return '🏠 ' + (o.sq ? t('q.o.sq') : o.prod ? t('q.o.prod') : t('q.o.house', { n: Number(o.house) || 1 }));
    case 'tithe': return '⚜ ' + t('q.o.tithe');
    case 'ferry': return '⛵ ' + (o.pay === 'crown' ? t('q.o.ferry_crown') : o.to === 'tomb' ? t('q.o.ferry_tomb') : t('q.o.ferry_any'));
    case 'quests': return '📜 ' + t('q.o.quests');
    case 'clan': return '🛡 ' + (o.op === 'give' ? t('q.o.clan_give') : t('q.o.clan_member'));
    default: return '🛡 ' + tq('q.o.' + o.t, o.t);
  }
}
function compName(): string {
  const c = H?.world()?.questComp();
  return c === 'eric' ? t('q.g.eric') : c === 'ingrid' ? t('q.g.ingrid') : t('q.g.comp');
}
function giverText(q: QDef): string {
  const g = q.giver || '';
  if (g === 'knight:isle') return t('q.g.isle');
  if (g === 'knight:home') return t('q.g.home');
  if (g === 'king') return t('q.g.king');
  if (g === 'companion') return compName();
  if (g === 'clan') return t('q.g.clan');
  return '';
}
function rawIcon(): string { return RAW_ICON[RAW_OF[H?.world()?.questHome() || ''] || ''] || '📦'; }
// Олег 17.11: «+1500 🪙» читали как 1500 CROWN. crownA — центы CROWN (сервер платит 1:1, makeClaim в mp-server/quests.mjs),
// квест, засчитанный самой игрой (T0), сервер урезает до capT0CrownPerQuest = 500 центов. Показываем реальную сумму.
const qCrownTxt = (c: number): string => `+${fmtCr(c)} CROWN`;
function rewCrownA(q: QDef): number {
  const n = Number(q.rew?.crownA) || 0, tr = String(q.trust || '');
  return /T0/.test(tr) && !/T[12]/.test(tr) ? Math.min(n, 500) : n;
}
function rewText(q: QDef): string {
  const r = q.rew || {}, a: string[] = [];
  if (r.crownA) a.push(qCrownTxt(rewCrownA(q)));
  if (r.raw) a.push(`+${fmtN(r.raw)} ${rawIcon()}`);
  if (r.petXp) a.push(`+${fmtN(r.petXp)} 🐾`);
  if (r.title) a.push(`🏅 «${titleName(r.title)}»`);
  if (r.crownIf && r.crownIf.n) a.push(t('q.ui.crown_if', { n: r.crownIf.n }));
  if (r.crownRebate) a.push(t('q.ui.crown_rebate', { n: Math.round((r.crownRebate.share || 0.1) * 100), max: r.crownRebate.max || 20 }));
  if (r.seasonPts) a.push(t('q.ui.season_pts', { n: r.seasonPts }));
  return a.join(' · ') || '—';
}
export function titleName(id: string): string {
  const fb = CAT?.titles?.find((x) => x.id === id)?.ru || id;
  return tq('q.title.' + id, fb);
}
function grantText(c: QClaim): string {
  const g = c.grant || {}, a: string[] = [];
  if (g.crownA || g.ceCrown) a.push(qCrownTxt((g.crownA || 0) + (g.ceCrown || 0)));
  for (const k in g.raw || {}) { const n = Number(g.raw![k]) || 0; if (n > 0) a.push(`+${fmtN(n)} ${RAW_ICON[k] || '📦'}`); }
  if (g.petXp) a.push(`+${fmtN(g.petXp)} 🐾`);
  if (g.title) a.push(`🏅 «${titleName(g.title)}»`);
  if (c.crown && c.crown.want > 0) {
    if (c.crown.paid > 0) a.push(t('q.ui.crown_paid', { n: c.crown.paid }));
    if (c.crown.queued > 0) a.push(t('q.ui.crown_queued', { n: c.crown.queued }));
  }
  return a.join(' · ');
}

// ───────── статусы ─────────
type St = 'act' | 'ready' | 'fin' | 'skip' | 'lock';
const actOf = (id: string): QAct | undefined => S?.active.find((a) => a.id === id);
const readyOf = (id: string): QReady | undefined => S?.ready.find((r) => r.id === id);
function stOf(id: string): St {
  if (!S) return 'lock';
  if (readyOf(id)) return 'ready';
  if (actOf(id)) return 'act';
  if (S.skp && S.skp.includes(id)) return 'skip';   // раунд 1: пропущенное (остров позади) — не «выполнено» (TEST-1 m1)
  if (S.fin.includes(id)) return 'fin';
  return 'lock';
}
function ord(id: string): number { const q = BY.get(id); return (KIND_ORD[q?.kind || ''] ?? 9) * 1000 + (IDX.get(id) ?? 999); }
const byOrd = (a: string, b: string): number => ord(a) - ord(b);
/** Порядок трекера и карточек «Новое задание»: дуга rp_01–rp_03 — раньше сюжета (TEST-1 M1). */
const prio = (id: string): number => ord(id) - (ARC.includes(id) ? 100000 : 0);
const byPrio = (a: string, b: string): number => prio(a) - prio(b);
function tabOf(id: string): Tab {
  const q = BY.get(id);
  if (!q) return 'story';
  if (q.chain === 'camp') return 'story';
  if (q.chain === 'path') return 'path';
  if (q.chain === 'hunt' || q.chain === 'rank') return 'hunt';   // RANK-TAB 17.12: квесты званий — во вкладке «Охота»
  if (q.chain === 'clan' || q.kind === 'clan') return 'clan';
  if (q.kind === 'story') return 'story';   // Дрон 26.11: сюжетные вне «camp» (медведи b_01/b_02) — в «Сюжет», иначе 🎁 мигал, а карточки не было
  return 'watch';
}
/** Дрон 26.11: сюжетные квесты других цепочек (медведи) — в «Сюжет», только начатые/готовые/пройденные. */
function storyExtra(): string {
  return [...BY.values()].filter((q) => q.kind === 'story' && q.chain !== 'camp' && stOf(q.id) !== 'lock').map((q) => q.id).sort(byOrd).map((id) => card(id, id === openId)).join('');
}
/** Цель трекера: закреплённая → готовая к сдаче → первая активная (дуга после высадки → сюжет → путь → охота → клан → недельные → дозор). */
function trackPick(): { id: string; st: St } | null {
  if (!S) return null;
  if (S.pin) { const st = stOf(S.pin); if (st === 'act' || st === 'ready') return { id: S.pin, st }; }
  const isle = !!H?.isle?.();   // на Острове награда «забрать на материке» (c1_01, c1_02) не заслоняет следующее задание острова
  const ready = S.ready.filter((x) => !x.wait && BY.has(x.id));
  const r = ready.filter((x) => !(isle && x.zone)).map((x) => x.id).sort(byOrd)[0];
  if (r) return { id: r, st: 'ready' };
  const a = S.active.filter((x) => BY.has(x.id)).map((x) => x.id).sort(byPrio)[0];
  if (a) return { id: a, st: 'act' };
  const r2 = ready.map((x) => x.id).sort(byOrd)[0];
  return r2 ? { id: r2, st: 'ready' } : null;
}
/** Прогресс квеста одной строкой: первая незакрытая цель. */
function progText(id: string): string {
  const q = BY.get(id), a = actOf(id);
  if (!q || !a) return '';
  for (let i = 0; i < q.obj.length; i++) {
    const o = q.obj[i]!, need = a.need[i] ?? needOf(o), p = Math.min(a.p[i] || 0, need);
    if (p >= need) continue;
    if (need <= 1) return '';
    return o.t === 'zone' ? `${mmss(p)}/${mmss(need)}` : `${fmtN(p)}/${fmtN(need)}`;
  }
  return '';
}

// ───────── состояние с сервера ─────────
async function refresh(force = false): Promise<void> {
  if (!H) return;
  if (refBusy) { refAgain = true; return; }
  refBusy = true;
  try {
    const w = H.world();
    const d = await qPost<QState>('/q/state', { lang: currentLang(), ...(force || !S ? {} : { v: S.v }), has: w ? w.questHas() : [], pos: w ? w.questPos() : null });
    refAt = Date.now();
    if (!H) return;   // мир закрыли, пока шёл запрос
    if (!d) { failN++; return; }
    if (!d.ok) { if (d.error === 'off' || d.error === 'closed' || d.error === 'auth') { on = false; renderAll(); } return; }
    failN = 0;
    if (d.same) return;
    await ensureCatalog(d.cv);
    const prev = S;
    stampWait(d);
    S = d; on = true;
    if (!BY.has(RANK_Q[0]!)) rankSet(-1); else { let r = 0; for (const q of RANK_Q) { if ((d.fin.includes(q) && !(d.skp || []).includes(q)) || d.ready.some((x) => x.id === q)) r++; else break; } rankSet(r); }   // RANK-Q 17.12: звание = пройденные rk_1…rk_4 подряд
    if (prev) qiNotify(prev, d);   // RANK-Q 17.12
    if (Array.isArray(d.pending) && d.pending.length) await applyClaims(d.pending, 'pending');
    diffNotify(prev, d);
    marksUpdate();
    if (d.clan && !clanPrimed) { clanPrimed = true; clanLoad(clanCtx); }   // благо «Сбор у причала» — метка на карте и без открытой вкладки
    renderAll();
    void flushOut();
  } finally {
    refBusy = false;
    if (refAgain) { refAgain = false; void refresh(); }
  }
}
/** Раунд 2 (TEST-2 С1): minSec истекает без событий сервера и версия журнала не меняется (/q/state отвечает same) — остаток «⏳»,
 *  кнопку «Забрать» и трекер считаем сами от времени готовности с сервера (at и now ответа; старый сервер — wait). */
function stampWait(d: QState): void {
  const now = Date.now();
  for (const r of d.ready || []) if (r.wait && r.wait > 0) r.rdy = now + (d.now && r.at ? Math.max(0, r.at - d.now) : r.wait * 1000) + 500;
}
let waitSyncAt = 0;
/** Раз в секунду (таймер модуля): убывающий остаток; истёк — «Забрать» сразу, сверка с сервером — не чаще раза в 30 с. */
function waitTick(now: number): void {
  if (!S) return;
  let zero = false;
  for (const r of S.ready) {
    if (!r.rdy) continue;
    const w = Math.ceil((r.rdy - now) / 1000);
    if (w > 0) r.wait = w; else { delete r.wait; delete r.rdy; zero = true; }
  }
  if (zero && now - refAt > 30000 && now - waitSyncAt > 30000) { waitSyncAt = now; void refresh(true); }
}
/** Заход 2 (VERIFY-FINAL-1 С2): поза не подписана — бой с Сурмагом сервер засчитывает тем, кого видит у руин Кагуна и в подписанном
 *  /q/state с точкой лорда (pos). У руин (dk из ответа сервера: центр и cos радиуса) — /q/state раз в 15 с; ответ обычно «same». */
let nearAt = 0;
function nearTick(now: number): void {
  const dk = S && S.dk, w = H && H.world();
  if (!dk || dk.length < 4 || !w || now - nearAt < 15000 || now - refAt < 15000) return;
  const p = w.questPos(); if (!p) return;
  const l = Math.hypot(p[0], p[1], p[2]); if (!(l > 0)) return;
  if ((p[0] * dk[0] + p[1] * dk[1] + p[2] * dk[2]) / l < dk[3]) return;
  nearAt = now; void refresh();
}
/** Поза сообщила новую версию журнала — запрос не чаще раза в 2 с. */
export function questsOnVer(v: number): void {
  if (!H || !(v > 0) || (S && v === S.v)) return;
  verWant = v;
}

// ───────── награды: один раз на nonce ─────────
function nonceDone(n: string): boolean {
  if (usedNonce.has(n)) return true;
  const a = lsGet<string[]>(NONCE_KEY, []);
  return Array.isArray(a) && a.includes(n);
}
function nonceMark(n: string): void {
  usedNonce.add(n);
  const a = lsGet<string[]>(NONCE_KEY, []);
  const b = Array.isArray(a) ? a : [];
  if (!b.includes(n)) { b.push(n); while (b.length > 300) b.shift(); lsSet(NONCE_KEY, b); }
}
async function applyClaims(list: QClaim[], _how: 'claim' | 'pending'): Promise<string> {
  const w = H?.world(); if (!w) return '';
  const got: string[] = [], acks: string[] = [];
  for (const c of list) {
    if (!c || !c.nonce) continue;
    if (!nonceDone(c.nonce)) {
      try { w.questGrant(c.grant || {}); } catch (e) { console.warn('[quests] grant', e); continue; }
      nonceMark(c.nonce);
      const s = grantText(c); if (s) got.push(s);
    }
    acks.push(c.nonce);
  }
  if (acks.length) void qPost('/q/ack', { nonces: acks });
  if (got.length && _how === 'pending') notify('🎁 ' + t('q.ui.got') + ': ' + got.join(' · '), { kind: 'good', key: 'q:got', gap: 4000 });
  return got.join(' · ');
}
async function claim(id: string, from: 'j' | 'n' | 't' | 'l'): Promise<void> {
  if (claimBusy.has(id)) return;
  claimBusy.add(id); renderAll();
  try {
    const d = await qPost<QClaim & { ok?: boolean; error?: string; wait?: number; cap?: string; zone?: string }>('/q/claim', { qid: id, op: opKey('q') });
    let msg = '', good = false;
    if (!d) msg = '⚠️ ' + t('q.ui.net');
    else if (d.ok && d.nonce) { const s = await applyClaims([d], 'claim'); msg = '🎁 ' + t('q.ui.got') + ': ' + (s || '—'); good = true; }
    else if (d.wait) { msg = '⏳ ' + t('q.ui.wait', { t: fmtDur(d.wait) }); const r = readyOf(id); if (r) { r.wait = d.wait; r.rdy = Date.now() + d.wait * 1000 + 500; } }   // раунд 2 (С1): остаток с сервера — в таймер
    else if (d.cap) msg = '⚖️ ' + t('q.ui.cap');
    else if (d.error === 'zone') msg = '📍 ' + t('q.ui.claim_zone', { z: zoneName(String(d.zone || '')) });
    else msg = '⚠️ ' + tq('q.e.' + String(d.error || 'any'), t('q.e.any'));
    if (from === 'j' && jOpen) { flashMsg = msg; flashUntil = Date.now() + 5000; }
    else notify(msg, { kind: good ? 'good' : 'warn', key: 'qc:' + id, gap: 1500 });
    void refresh(true);
  } finally { claimBusy.delete(id); renderAll(); }
}
async function pin(id: string | null): Promise<void> {
  if (!S) return;
  S.pin = id; marksUpdate(); renderAll();
  await qPost('/q/accept', { qid: id ?? '' });
}

// ───────── события T0 (/q/report) ─────────
let outBusy = false;
function wanted(ev: string): boolean {
  if (ev === 'isle_ticket') return true;   // раунд 1: билет — признак высадки для сервера (стадия «материк»), шлём всегда, раз в сутки
  if (!S) return false;
  for (const a of S.active) {
    const q = BY.get(a.id); if (!q) continue;
    if (q.obj.some((o, i) => (a.p[i] || 0) < (a.need[i] || 1) && ((o.t === 'client' && o.ev === ev) || (ev === 'comp_talk' && o.t === 'talk' && o.npc === 'companion')))) return true;
  }
  return false;
}
/** Мир сообщает событие (kingdom-world.ts → questEv). Шлём только нужное заданию и не чаще раза в сутки (лимит T0 — 20 в сутки). */
function questEv(ev: string): void {
  if (!/^[a-z][a-z0-9_]{2,23}$/.test(ev)) return;
  if (!wanted(ev)) return;
  const day = mskDay(), seen = lsGet<Record<string, number>>(EVD_KEY, {});
  if (seen[ev] === day) return;
  seen[ev] = day; lsSet(EVD_KEY, seen);
  const out = lsGet<string[]>(OUT_KEY, []);
  out.push(ev); lsSet(OUT_KEY, out.slice(-10));
  void flushOut();
}
async function flushOut(): Promise<void> {
  if (outBusy || !H) return;
  const out = lsGet<string[]>(OUT_KEY, []);
  if (!Array.isArray(out) || !out.length) return;
  outBusy = true; let again = false;   // Q-OUTLOST
  try {
    const w = H.world();
    const d = await qPost<{ ok?: boolean }>('/q/report', { ev: out.slice(0, 10), has: w ? w.questHas() : [] });
    if (d && d.ok) {   // Q-OUTLOST 09.12 (Дрон ← Sherkhan_FG): убрать только отправленное — событие, пришедшее во время запроса, раньше затиралось
      const rest = lsGet<string[]>(OUT_KEY, []).slice();
      for (const ev of out.slice(0, 10)) { const i = rest.indexOf(ev); if (i >= 0) rest.splice(i, 1); }
      lsSet(OUT_KEY, rest); again = rest.length > 0; void refresh();
    }
  } finally { outBusy = false; }
  if (again) void flushOut();   // Q-OUTLOST: досылаем пришедшее во время запроса
}

// ───────── уведомления: «Новое задание › Журнал» и «Выполнено › Забрать» ─────────
function diffNotify(prev: QState | null, d: QState): void {
  const seen = lsGet<Record<string, number>>(SEEN_KEY, {});
  const first = !prev && !seen._i;
  const news: string[] = [], dones: string[] = [];
  for (const r of d.ready) {
    const k = 'r:' + r.id + ':' + (r.per || '');
    if (seen[k]) continue;
    seen[k] = 1; dones.push(r.id);
    const q = BY.get(r.id);
    if (q && q.giver === 'companion') sayDone.add(r.id);
  }
  for (const a of d.active) {
    const k = 'a:' + a.id + ':' + (a.per || '');
    if (seen[k]) continue;
    seen[k] = 1;
    const q = BY.get(a.id);
    // раунд 1: мета-задания («пройди цепочку», rp_09, h_07) карточкой не объявляем — новичку на острове первой придёт c1_01
    if (q && q.repeat === 'once' && d.offers.includes(a.id) && !q.obj.every((o) => o.t === 'quests')) news.push(a.id);
  }
  // чистка: держим только то, что ещё в журнале
  const live = new Set([...d.ready.map((r) => 'r:' + r.id + ':' + (r.per || '')), ...d.active.map((a) => 'a:' + a.id + ':' + (a.per || ''))]);
  for (const k of Object.keys(seen)) if (k !== '_i' && !live.has(k)) delete seen[k];
  seen._i = 1; lsSet(SEEN_KEY, seen);
  // первый вход — без потока карточек: одна, самая важная
  const pickD = dones.sort(byOrd), pickN = news.sort(byPrio);
  if (first) { if (pickD[0]) noteDone(pickD[0]); else if (pickN[0]) noteNew(pickN[0]); return; }
  for (const id of pickD.slice(0, 2)) noteDone(id);
  for (const id of pickN.slice(0, 2)) noteNew(id);
}
/** RANK-Q 17.12: выпал квестовый предмет звания — карточка «🦷 Волчий клык 7/15». */
function qiNotify(prev: QState, d: QState): void {
  for (const a of d.active) {
    const q = BY.get(a.id), b = prev.active.find((x) => x.id === a.id && (x.per || '') === (a.per || ''));
    if (!q || !b) continue;
    q.obj.forEach((o, i) => {
      if (o.t !== 'qi') return;
      const n = a.p[i] || 0, was = b.p[i] || 0;
      if (n > was) notify(`${String(o.ic || '🎖')} ${currentLang() === 'ru' ? 'Выпал предмет' : 'Quest item'}: ${String(o.nm || '')} ${fmtN(n)}/${fmtN(a.need[i] || 1)}`, { kind: 'info', ms: 4000, key: 'qi:' + a.id + ':' + i });
    });
  }
}
function noteNew(id: string): void {
  if (jOpen) return;   // раунд 2 (TEST-2 м4): журнал открыт — он и так показывает новое, а карточка закрыла бы вкладки
  // раунд 1: задание «поговорить с рыцарем» — сразу «✉️ Написать рыцарю» (письмо рыцаря с тем же ключом q:<id> в эти 60 с не покажется)
  const act = talkKnight(id) ? { label: WRITE_ICON, run: () => talkTo(id) } : { label: '🧭', run: () => guideSet(id) };   // QGUIDE: «Новое задание › 🧭» — сразу сопровождение
  notify('📜 ' + t('q.ui.new') + ': ' + title(id), { kind: 'info', act, key: 'q:' + id, gap: 60000 });
}
function noteDone(id: string): void {
  const r = readyOf(id);
  const direct = r && !r.wait && !r.zone;
  notify('✅ ' + t('q.ui.done') + ': ' + title(id), { kind: 'good', act: { label: direct ? t('q.ui.claim') : t('q.ui.journal'), run: () => (direct ? void claim(id, 'n') : questsToggle(true, id)) }, key: 'q:done:' + id, gap: 60000 });   // раунд 2 (TEST-2 м1): свой ключ — «Новое задание» и письмо не глушат «Выполнено»
}

// ───────── письма рыцарей ─────────
/** Письмо рыцаря с меткой задания: подменяет текст на язык игрока и возвращает показ карточки (или null — обычное письмо).
 *  Раунд 1: метку понимаем только от рыцарей — игрок письмо-задание не подделает (REVIEW-1 m6); карточка короткая — длинный текст
 *  в узкой карточке рвался столбцом и закрывал журнал (TEST-1 M4), полный текст — в окне рыцаря (chatLog) и в журнале;
 *  в письме-поручении с целью «поговорить» кнопка «✉️ Написать рыцарю» открывает окно разговора с этим рыцарем (TEST-1 B1, M3). */
export function questLetter(m: { from: string; name: string; text: string }): (() => void) | null {
  const x = MARK_RE.exec(String(m.text || ''));
  if (!x || !KN[m.from]) return null;
  const id = x[1]!, kind = x[2] as 'offer' | 'done';
  const body = kind === 'offer' ? qtx(id, 'offer') : qtx(id, 'done');
  m.text = (kind === 'offer' ? '📜 ' : '✅ ') + '«' + title(id) + '». ' + body;
  m.name = t('q.kn.' + KN[m.from]);
  const nm = m.name, from = m.from;
  // стопка карточек на телефоне ~230 px (ui/notify.ts:44, файл Дрона): текст — только название, кнопка «написать» — значком
  const short = `💬 ${kind === 'offer' ? '' : '✅ '}«${title(id)}»`;
  const talk = kind === 'offer' && !!H?.lord && !!BY.get(id)?.obj.some((o) => o.t === 'talk' && String(o.npc || '').startsWith('knight:'));
  const act = talk ? { label: WRITE_ICON, run: () => { questsToggle(false); H?.lord?.(from, nm); } } : { label: t('q.ui.journal'), run: () => questsToggle(true, id) };
  return () => notify(short, { kind: kind === 'done' ? 'good' : 'info', act, key: (kind === 'done' ? 'q:done:' : 'q:') + id, gap: 60000 });
}
/** Кнопка «написать рыцарю» в карточке уведомления — значок (notify добавит « ›»): длинная надпись сжимала текст карточки в столбец. */
const WRITE_ICON = '✉️';
/** Рыцарь, которому писать по невыполненной цели talk задания: свой материк — как questHome мира (участок → материк билета). */
function talkKnight(id: string): { id: string; name: string } | null {
  const q = BY.get(id), a = actOf(id);
  if (!q || !a || !H?.lord) return null;
  for (let i = 0; i < q.obj.length; i++) {
    const o = q.obj[i]!;
    if (o.t !== 'talk' || (a.p[i] || 0) >= (a.need[i] || 1)) continue;
    const z = o.npc === 'knight:isle' ? 'isle' : o.npc === 'knight:home' ? (H.world()?.questHome() || '') : '';
    const kid = KID[z];
    if (kid) return { id: kid, name: t('q.kn.' + z) };
  }
  return null;
}
/** «✉️ Написать рыцарю» из журнала: окно разговора с рыцарем, где бы он ни ходил (сервер засчитывает письмо — onTalk). */
function talkTo(id: string): void {
  const k = talkKnight(id);
  if (!k || !H?.lord) return;
  questsToggle(false);
  H.lord(k.id, k.name);
}

// ───────── «!» и «?» над рыцарями, метки на карте ─────────
const MARK: Record<string, string> = {};
let MK: { d: number[]; label: string }[] = [];   // метки карты: считаются раз в 5 с и при обновлении, а не на каждом кадре (REVIEW-1 m7)
function giverZone(q: QDef): string {
  if (q.repeat && q.repeat !== 'once') return '';
  if (q.giver === 'knight:isle') return 'isle';
  if (q.giver === 'knight:home') return H?.world()?.questHome() || '';
  return '';
}
function marksUpdate(): void {
  for (const z of ['isle', 'bor', 'niva', 'kryazh']) MARK[z] = '';
  MK = calcMarks();
  if (!S) return;
  for (const r of S.ready) { const q = BY.get(r.id), z = q ? giverZone(q) : ''; if (z) MARK[z] = '?'; }
  for (const a of S.active) {
    const q = BY.get(a.id); if (!q) continue;
    const z = giverZone(q); if (!z || MARK[z] === '?') continue;
    const talk = q.obj.some((o, i) => o.t === 'talk' && String(o.npc || '').startsWith('knight:') && (a.p[i] || 0) < (a.need[i] || 1));
    if (talk || S.offers.includes(a.id)) MARK[z] = '!';
  }
}
function qMark(id: string): string {
  const z = KN[id], m = z ? MARK[z] : '';
  return m ? `<div style="text-align:center;font:900 22px Georgia,'Times New Roman',serif;line-height:1;color:${m === '?' ? '#9be29b' : '#ffd84a'};text-shadow:0 0 6px #000,0 1px 2px #000">${m}</div>` : '';
}
function qMarks(): { d: number[]; label: string }[] { return MK; }
function calcMarks(): { d: number[]; label: string }[] {
  const out: { d: number[]; label: string }[] = [];
  const rl = clanRally();   // благо клана «Сбор у причала» — метка у всех участников на 2 ч
  if (rl && PIER_D[rl.pier]) out.push({ d: PIER_D[rl.pier]!, label: '🛡 ' + t('q.cl.p_rally') });
  const p = trackPick(); if (!p) return out;
  const q = BY.get(p.id), a = actOf(p.id); if (!q) return out;
  const home = H?.world()?.questHome() || '';
  const add = (d: number[] | undefined): void => { if (d && !out.some((x) => x.d === d)) out.push({ d, label: '📜 ' + title(p.id) }); };
  q.obj.forEach((o, i) => {
    if (a && (a.p[i] || 0) >= (a.need[i] || 1)) return;
    const z = String(o.z || o.zone || '');
    if (z === 'royal') add(LAND_GEO.centers[home]);
    else if (z === 'pier:home') add(PIER_D[home]);
    else if (z === 'tomb' || (o.t === 'ferry' && o.to === 'tomb')) add(PIER_D.tomb);
  });
  return out;
}

// ───────── Ингрид и Эрик: просьба и ответ к заданию ─────────
function compTick(now: number): void {
  const w = H?.world(); if (!w || !S) return;
  const who = w.questComp(); if (!who || !w.questCompNear()) return;
  const sfx = who === 'eric' ? 'e' : 'i';
  for (const id of [...sayDone]) {
    const q = BY.get(id);
    const line = q && q.done && typeof q.done === 'object' ? qtx(id, ('done_' + sfx) as QF) : qtx(id, 'done');
    if (!line || w.questCompSay(line)) { sayDone.delete(id); lastAsk = now; return; }
  }
  if (now - lastAsk < 120000) return;
  const id = S.active.map((a) => a.id).filter((x) => BY.get(x)?.giver === 'companion').sort(byOrd)[0];
  if (!id) return;
  const line = qtx(id, ('ask_' + sfx) as QF);
  if (line && w.questCompSay(line)) lastAsk = now;
}

// ───────── QGUIDE (Дрон 01.12.2026): сопровождение по квесту — нажал «🧭 Веди меня», и игра ведёт: золотая стрелка у ног лорда к цели,
// окошко с подсказкой, что сейчас сделать (по первой незакрытой цели квеста). Квест выполнен — «Забрать»; забрал — ведёт к следующему в цепочке.
const GUIDE_KEY = 'surv:q-guide';
// королевские месторождения материков — копия mp-server/quests-data/geo.json (deposits), только для стрелки
const DEPO_D: Record<string, number[]> = {
  bor: [-0.37760910426525707, 0.18190438576761192, -0.9079218902606645], kryazh: [0.7448865139517463, 0.63878843484008, -0.19259651307169595], niva: [0.25601068994954296, 0.046801954256400824, 0.9655403169776708],
};
const GEO_R = 2400;
let gId = '', gEl: HTMLElement | null = null, lastG = '';
/** Подсказки к целям: ключ — вид цели (talk:knight:home, ev:oq_talk, zone:tomb, kill:alpha …). */
const GHINT: Record<string, string> = {
  'talk:knight:isle': "Нажми ✉️ «Написать» и отправь Рыцарю-стражу Острова любое слово — подходить не нужно.",
  'talk:knight:home': "Нажми ✉️ «Написать» и отправь Рыцарю-стражу своего материка любое слово — можно издалека.",
  'talk:companion': "Спутник (Ингрид или Эрик) живёт у твоего квадрата. Подойди ближе 6 м, нажми разговор и напиши что угодно. Ночью спутник спит.",
  'ev:isle_ticket': "Пройди на Острове все задания мастеров, затем нажми «🎫 Купить билет» (5000 🪙) и выбери материк. Дальше — через портал.",
  'ev:worker_job': "Открой «Люди» → Работники и нажми «👷 Разблокировать» или возьми раба на Рынке рабов. Засчитается сразу при найме.",
  'ev:oq_talk': "Маркшейдер стоит на Кагуне, в ~14 м за воротами Лабиринта в сторону руин Сурмага. Подойди ближе 6 м и нажми «🗣 Поговорить».",
  'ev:oq_vials': "Нужно 3 склянки или бурдюк. Проще: у Портнихи Златы «👜 Сшить бурдюк» из 1 простой шкуры. Или белый песок Солярии → Хозяйственник Фрол делает склянки.",
  'ev:oq_p1': "Подойди к пятну нефти на Кагуне (лоза задрожит в 45 м), встань у края и нажми «🧪 Взять пробу» — 5 с. Нужны 3 разных пятна.",
  'ev:oq_p2': "Нужна проба со второго, другого пятна нефти. Встань у края и нажми «🧪 Взять пробу». Ударят — склянка разобьётся, сначала отбейся.",
  'ev:oq_p3': "Нужна проба с третьего, другого пятна нефти. Встань у края и нажми «🧪 Взять пробу».",
  'ev:or_s1': "Вернись к Маркшейдеру и нажми «📜 Спросить про чертёж качалки».",
  'ev:or_s2': "Подойди ближе 40 м к руинам Сурмага и нажми «🔎 Искать лист» (6 с, удар сбивает). Ищи, пока Сурмага нет рядом.",
  'ev:or_s3': "Убей медведя 24 ур. или выше (густая или матёрая шкура).",
  'ev:or_s4': "Убей 3 нафтов у пятен нефти Кагуна.",
  'ev:or_tara': "Подойди к Хозяйственнику Фролу ближе 25 м и нажми «🛢 Заказать 5 бочек». Забери их через 10 мин.",
  'ev:or_rig': "Сшей манжету поршня в Кожевне своего участка (5 кожи), встань у свободного пятна нефти (до 7 м) и нажми «🏗 Поставить вышку». Вышка строится 12 ч.",
  'ev:or_pump': "У своей готовой вышки нажми «🛢 Качать нефть» и держи стрелку в зелёной зоне 12 с. Нужны пустые бочки.",
  'ev:or_road': "Привези нефть на свою землю: «🛢 Нефтяной склад» → «⬇️ Сгрузить нефть». Нужно 10 бочек.",
  'ev:or_ref': "В Нефтяном складе нажми «⚗️ Поставить перегонный куб», перегони топливо (10 мин) и нажми «⬇️ Забрать из куба».",
  'ev:bq_sack': "У Портнихи Златы нажми «👜 Сшить мешок ловчего» — нужна 1 простая шкура.",
  'ev:bq_steal': "Убей Люмина у шахты — откроется спуск в пещеру. В зале Василиска подойди к детёнышу ближе 3 м и нажми «🐉 Украсть», вынеси его живым.",
  'ev:bq_dome': "Засчитается при краже, если над твоей землёй стоит купол. Купол продаёт Хозяйственник Фрол.",
  'ev:bq_feed': "Набери нефти бурдюком на пятне («🛢️ Набрать нефти»), затем подойди к кормушке под своим куполом и нажми «🍼 Покормить детёныша».",   // FEEDER
  'ev:yard_bp': "Чертёж выпадает со скелетов 20 ур. в Могильнике. Верфь, оплаченная в кружке, тоже засчитывается.",
  'ev:yard_set': "С чертежом встань у кромки воды на своём участке — появится «Поставить здесь судоверфь?», ответь «Да».",
  'ev:bear_kill5': "Убей 5 медведей: они живут у логов в лесу и у больших скал. Добычу забери из тела.",
  'ev:bear_sq10': "Положи на склад квадрата 10 шкур любого сорта: «Сложить всё» или перетащи из сумки.",
  'ev:bear_old': "Убей Матёрого медведя (33 ур. и выше) и положи на склад квадрата матёрую шкуру.",
  'ev:lthp_30': "Построй Скорняжную в кружке у квадрата и переработай в ней 30 шкур.",
  'ev:lthp_lv2': "Улучши Скорняжную до 2 ур. в кружке улучшения рядом с ней.",
  'zone:royal': "Встань в кольцо королевского месторождения (около 45 м от центра) и пробудь там 60 с.",
  'zone:main': "Пробудь 5 мин на материке вне своего участка.",
  'blood': "Только в ночь кровавой луны (каждая третья ночь).",
  'night': "Засчитывается только ночью.",
  'zone:pier': "Пробудь 10 с у причала своего материка (в радиусе 30 м).",
  'zone:tomb': "Плыви на своём или арендованном судне к берегу Могильника. Пробудь там 10 с.",
  'zone:plot': "Пробудь на своём участке (около 50 м от квадрата).",
  'kill:alpha': "Вожак (35 ур.) ходит со стаей волков на Лабии, Солярии и Понтоласе: ударишь одного — бросится вся стая. Ночью вожаком бывает светящийся волк.",
  'kill:wolf': "Ночью на тропы выходят светящиеся волки и олени.",
  'kill:deer': "Ночью на тропы выходят светящиеся волки и олени.",
  'kill:beast': "Волки и олени: днём стаи на материках, ночью — светящиеся звери на тропах.",
  'kill:tomb': "Скелеты Могильника: у воды 15 ур., дальше 20, у склепов 25–30. Лучники бьют туда, где ты стоял, — двигайся.",
  'kill:tguard': "Костяной Страж (32 ур.) стоит в каждом из трёх склепов Могильника, возрождается через 15 мин.",
  'kill:tking': "Король Могильника (40 ур.) стоит в Кургане — самой глубокой точке Могильника. Возрождается через 15 мин.",
  'kill:morak': "Мораки сидят на сухих деревьях, гуще у Тёмных земель и Кагуна. Прыгают, когда подходишь к дереву.",
  'kill:lumin': "Люмины живут у шахт у скал: днём под землёй, ночью выходят и бродят рядом с шахтой.",
  'nomob': "Рядом таких нет — стрелка появится, когда подойдёшь ближе.",
  'estate:sq': "Поставь квадрат из сумки на свободной земле Лабии, Солярии или Понтоласа.",
  'estate:prod': "Построй у квадрата переработку в кружке стройки: Лесопилка в Лабии, Мельница в Солярии, Плавильня в Понтоласе.",
  'estate:house': "Построй Дом {n} в кружке у квадрата. Засчитается примерно через четверть времени стройки.",
  'tithe': "Добывай ударами на королевском месторождении своего материка — 10% само уходит королю как десятина.",
  'ferry': "Иди к причалу своего материка.",
};
const ghint = (k: string): string => GHINT[k] || '';
function arcTo(d: number[] | null | undefined): number {
  const p = H?.world()?.questPos(); if (!p || !d) return -1;
  const l = Math.hypot(p[0], p[1], p[2]), m = Math.hypot(d[0]!, d[1]!, d[2]!); if (!(l > 0) || !(m > 0)) return -1;
  return Math.acos(Math.max(-1, Math.min(1, (p[0]! * d[0]! + p[1]! * d[1]! + p[2]! * d[2]!) / l / m))) * GEO_R;
}
/** Первая незакрытая цель квеста. */
function guideObj(id: string): { o: QObj; i: number } | null {
  const q = BY.get(id), a = actOf(id); if (!q) return null;
  for (let i = 0; i < q.obj.length; i++) { const o = q.obj[i]!; if (!a || (a.p[i] || 0) < (a.need[i] ?? needOf(o))) return { o, i }; }
  return null;
}
/** Куда вести и что подсказать по цели. */
function guideFor(o: QObj): { d: number[] | null; lbl: string; hint: string } {
  const w = H?.world(), home = w?.questHome() || '', spot = (s: string): number[] | null => w?.questSpot?.(s) ?? null;
  const where = w?.questWhere?.() || [];
  const kinds = (Array.isArray(o.k) ? o.k : [o.k]).map(String);
  const ru = currentLang() === 'ru';
  const lbl = (s: string, e: string): string => (ru ? s : e);
  switch (o.t) {
    case 'qi': {   // RANK-Q 17.12: предмет звания — стрелка к ближнему зверю этого вида, подсказка из каталога
      const ks = kinds.filter((k) => k !== 'cmorak');
      const m = qiSpot(o);   // QI-GUIDE 17.12: и элитный вожак, и с нужной редкостью
      return { d: m, lbl: String(o.nm || ''), hint: String(o.hint || '') + (m || !ks.length ? '' : ' ' + ghint('nomob')) };
    }
    case 'talk': {
      if (o.npc === 'companion') return { d: where.includes('plot') ? null : spot('plot'), lbl: lbl('Спутник', 'Companion'), hint: ghint('talk:companion') };
      const z = o.npc === 'knight:isle' ? 'isle' : home, kid = KID[z] || '';
      return { d: kid ? spot('knight:' + kid) : null, lbl: lbl('Рыцарь', 'Knight'), hint: ghint(o.npc === 'knight:isle' ? 'talk:knight:isle' : 'talk:knight:home') };
    }
    case 'zone': {
      const z = String(o.z || '');
      const night = o.night && !where.includes('night') ? ' ' + ghint('night') : '';
      if (z === 'royal') return { d: DEPO_D[home] || LAND_GEO.centers[home] || null, lbl: lbl('Месторождение', 'Deposit'), hint: ghint('zone:royal') };
      if (z === 'pier:home') return { d: PIER_D[home] || null, lbl: lbl('Причал', 'Pier'), hint: ghint('zone:pier') };
      if (z === 'tomb') return { d: PIER_D.tomb!, lbl: lbl('Могильник', 'Tomb'), hint: ghint('zone:tomb') };
      if (z === 'plot') return { d: where.includes('plot') ? null : spot('plot'), lbl: lbl('Свой квадрат', 'My plot'), hint: ghint('zone:plot') + night };
      return { d: null, lbl: '', hint: ghint('zone:' + z) + (o.blood ? ' ' + ghint('blood') : '') + night };
    }
    case 'kill': {
      const tomb = o.zone === 'tomb' || kinds.some((k) => k.startsWith('tomb') || k === 'tguard' || k === 'tking');
      const night = o.night && !where.includes('night') ? ' ' + ghint('night') : '';
      const key = 'kill:' + (kinds.includes('tking') ? 'tking' : kinds.includes('tguard') ? 'tguard' : tomb ? 'tomb' : kinds.length === 1 ? kinds[0] : 'beast');
      if (tomb && arcTo(PIER_D.tomb) > 350) return { d: PIER_D.tomb!, lbl: lbl('Могильник', 'Tomb'), hint: ghint(key) };
      const m = spot('mob:' + kinds.map((k) => k.replace(/\*$/, '')).join(','));
      return { d: m, lbl: kindName(o.k), hint: ghint(key) + (m ? '' : ' ' + ghint('nomob')) + night };
    }
    case 'estate': {
      const k = o.sq ? 'estate:sq' : o.prod ? 'estate:prod' : 'estate:house';
      return { d: where.includes('plot') ? null : spot('plot'), lbl: lbl('Свой квадрат', 'My plot'), hint: ghint(k).replace('{n}', String(Number(o.house) || 1)) };
    }
    case 'tithe': return { d: where.includes('plot') ? null : spot('plot'), lbl: lbl('Свой квадрат', 'My plot'), hint: ghint('tithe') };
    case 'ferry': return { d: PIER_D[home] || null, lbl: lbl('Причал', 'Pier'), hint: ghint('ferry') };
    case 'client': {
      const ev = String(o.ev || '');
      const h = ghint('ev:' + ev);
      const at = GSPOT[ev];
      return { d: at ? (at === 'plot' ? (where.includes('plot') ? null : spot('plot')) : at.startsWith('pier:') ? PIER_D[at.slice(5) === 'home' ? home : at.slice(5)] || null : spot(at)) : null, lbl: lbl('Цель', 'Goal'), hint: h };
    }
    case 'quests': {
      const ids = (Array.isArray(o.ids) ? o.ids : []).map(String).filter((x) => stOf(x) !== 'fin' && stOf(x) !== 'skip');
      return { d: null, lbl: '', hint: (ru ? 'Осталось пройти: ' : 'Still to finish: ') + ids.map((x) => '«' + title(x) + '»').join(', ') };
    }
    default: return { d: null, lbl: '', hint: '' };
  }
}
/** Куда ведут шаги нефтяной/медвежьей цепочек: plot — свой квадрат, pier:<материк> — причал, knight:/mob: — как questSpot. */
const GSPOT: Record<string, string> = {
  'oq_talk': "oilnpc",
  'or_s1': "oilnpc",
  'oq_p1': "oil",
  'oq_p2': "oil",
  'oq_p3': "oil",
  'or_s2': "ruins",
  'or_s3': "mob:bear",
  'or_s4': "oil",
  'or_rig': "oil",
  'or_road': "plot",
  'or_ref': "plot",
  'bq_feed': "oil",
  'bq_steal': "mob:lumin",
  'bear_kill5': "mob:bear",
  'bear_old': "mob:bear",
  'bear_sq10': "plot",
  'lthp_30': "plot",
  'lthp_lv2': "plot",
  'worker_job': "plot",
  'yard_bp': "pier:tomb",
  'yard_set': "plot",
};
// ───────── QI-GUIDE (Дрон 17.12.2026): полное сопровождение по квестовым предметам — стрелка к ближнему нужному зверю (с нужной редкостью),
// нужные звери подсвечены золотой меткой (qi-mark.ts), «осталось выбить» видно всегда, пока такой квест взят (✕ гасит только стрелку).
const QI_HIDE_KEY = 'surv:q-qi-hide';   // QI-HIDE 17.12 (Дрон ← Иван): квест, у которого лорд скрыл и строку-счётчик ✕ — вернуть 🧭 в журнале
const QI_OFF_KEY = 'surv:q-qi-off';   // квест, у которого лорд выключил стрелку ✕ — остаётся строка-счётчик с 🧭
type QiLeft = { o: QObj; i: number; left: number };
function qiLeft(id: string): QiLeft[] {
  const q = BY.get(id), a = actOf(id); if (!q || !a) return [];
  const out: QiLeft[] = [];
  q.obj.forEach((o, i) => { if (o.t !== 'qi') return; const need = a.need[i] ?? needOf(o), left = need - Math.min(a.p[i] || 0, need); if (left > 0) out.push({ o, i, left }); });
  return out;
}
/** Взятый квест, где ещё надо выбивать предметы (звания rk_* и любые с целью qi). */
function qiQuest(): string { if (!S) return ''; return S.active.map((a) => a.id).filter((x) => stOf(x) === 'act' && qiLeft(x).length > 0).sort(byPrio)[0] || ''; }
function qiText(id: string): string { return qiLeft(id).map((l) => String(l.o.ic || '🎖') + ' ' + String(l.o.nm || '') + ' ' + fmtN(l.left)).join(' · '); }
/** QI-COL 18.12 (Дрон: «сделать в столбик»): что выбить — каждая цель своей строкой. */
function qiCol(id: string): string { return qiLeft(id).map((l) => `<div class="kqg-r">${esc(String(l.o.ic || '🎖') + ' ' + String(l.o.nm || '') + ' ' + fmtN(l.left))}</div>`).join(''); }
let qiNeed: { k: string[]; r: number; ic: string }[] = [];
function qiNeedUpd(): void { qiNeed = []; if (!S || !on) return; for (const a of S.active) for (const l of qiLeft(a.id)) qiNeed.push({ k: (Array.isArray(l.o.k) ? l.o.k : [l.o.k]).map(String), r: Number(l.o.rmin) || 0, ic: String(l.o.ic || '🎖') }); }
function qiWant(k: string, rt: number): string { let r = ''; for (const n of qiNeed) if (rt >= n.r && n.k.includes(k) && !r.includes(n.ic)) r += n.ic; return r; }
function qiSpot(o: QObj): number[] | null {
  const ks = (Array.isArray(o.k) ? o.k : [o.k]).map(String).filter((k) => k !== 'cmorak');
  return ks.length ? H?.world()?.questSpot?.('mob:' + ks.join(',') + (Number(o.rmin) ? '@' + Number(o.rmin) : '')) ?? null : null;
}
/** Включить/выключить сопровождение (id '' — выключить). */
function guideSet(id: string, say = true): void {
  gId = id; lsSet(GUIDE_KEY, id);
  if (!id) H?.world()?.questGuideSet?.(null);
  if (id && say) { questsToggle(false); notify('🧭 ' + (currentLang() === 'ru' ? 'Веду по заданию: ' : 'Guiding: ') + title(id), { kind: 'info', key: 'q:guide', gap: 1500 }); }
  lastG = ''; lastJ = ''; renderG(); if (jOpen) renderJ();
}
/** Пройденный квест — ведём к следующему начатому в той же цепочке, иначе выключаем. */
function guideNext(): void {
  if (!gId || !S) return;
  const st = stOf(gId);
  if (st === 'act' || st === 'ready') return;
  const ch = BY.get(gId)?.chain;
  const nx = S.active.map((a) => a.id).filter((x) => BY.get(x)?.chain === ch).sort(byPrio)[0];
  guideSet(nx || '', false);
  if (nx) notify('🧭 ' + (currentLang() === 'ru' ? 'Следующее задание: ' : 'Next quest: ') + title(nx), { kind: 'info', key: 'q:guide', gap: 1500 });
}
function renderG(): void {
  if (!gEl) return;
  const w = H?.world();
  if (!gId && on && S) {   // QI-GUIDE 17.12: взят квест на предметы — ведём сами; стрелку выключили ✕ — остаётся счётчик
    const qa = qiQuest();
    if (qa && lsGet<string>(QI_OFF_KEY, '') !== qa) { gId = qa; lsSet(GUIDE_KEY, qa); }
    else if (qa && !jOpen && !(w && w.isMapMode()) && lsGet<string>(QI_HIDE_KEY, '') !== qa) {   // QI-HIDE 17.12
      w?.questGuideSet?.(null);
      const html = `<div class="kqg-l">${qiCol(qa)}</div><div class="kqg-b"><button type="button" data-g="qion">🧭</button><button type="button" data-g="j">📜</button><button type="button" data-g="qix">✕</button></div>`;   // QI-HIDE 17.12
      if (html !== lastG) { lastG = html; gEl.innerHTML = html; gEl.classList.add('on'); gEl.classList.add('kqg-c'); }   // QI-LIT 18.12: маленькое окно
      return;
    }
  }
  if (!gId || !on || !S || !BY.has(gId) || jOpen || (w && w.isMapMode())) {
    if (lastG || gEl.classList.contains('on')) { lastG = ''; gEl.innerHTML = ''; gEl.classList.remove('on'); }   // QG-X 01.12 (Дрон): ✕ не закрывал — guideSet обнулял lastG до renderG
    if (!gId || !on || !S || !BY.has(gId)) w?.questGuideSet?.(null);
    return;
  }
  const ru = currentLang() === 'ru', st = stOf(gId);
  let hint = '', step = '', btns = '', qc = false;   // QI-LIT 18.12: qc — квест на предметы, окно маленькое
  if (st === 'ready') {
    const r = readyOf(gId);
    w?.questGuideSet?.(null);
    if (r?.wait) hint = '⏳ ' + t('q.ui.wait', { t: fmtDur(r.wait) });
    else if (r?.zone) hint = '📍 ' + t('q.ui.claim_zone', { z: zoneName(r.zone) });
    else { hint = ru ? 'Задание выполнено! Забери награду.' : 'Quest complete! Claim the reward.'; btns += `<button type="button" class="on" data-g="claim">🎁 ${esc(t('q.ui.claim'))}</button>`; }
  } else {
    let go = guideObj(gId);
    const ql = qiLeft(gId);   // QI-GUIDE 17.12: стрелка — к ближнему зверю любой ещё не добитой цели
    qc = ql.length > 0;
    if (ql.length) { let bd = 1e9; go = { o: ql[0]!.o, i: ql[0]!.i }; for (const l of ql) { const d = qiSpot(l.o), m = d ? arcTo(d) : -1; if (d && m >= 0 && m < bd) { bd = m; go = { o: l.o, i: l.i }; } } }
    if (go) {
      const g = guideFor(go.o);
      w?.questGuideSet?.(g.d, g.lbl);
      const q = BY.get(gId)!, a = actOf(gId), need = a?.need[go.i] ?? needOf(go.o), p = Math.min(a?.p[go.i] || 0, need);
      step = ql.length ? (ru ? 'Осталось выбить: ' : 'Still to get: ') + qiText(gId) : objLabel(go.o) + (need > 1 ? ' · ' + (go.o.t === 'zone' ? `${mmss(p)}/${mmss(need)}` : `${fmtN(p)}/${fmtN(need)}`) : '') + (q.obj.length > 1 ? ` (${go.i + 1}/${q.obj.length})` : '');
      const dm = g.d ? Math.round(w?.questGuideDist?.() ?? -1) : -1;
      hint = g.hint || (ru ? 'Смотри описание задания в журнале.' : 'See the quest text in the journal.');
      if (ql.length) hint += ru ? ' Нужные звери отмечены золотой меткой ⬇.' : ' Needed beasts carry a golden ⬇ mark.';   // QI-GUIDE 17.12
      if (g.d && dm >= 0) hint = (dm > 6 ? (ru ? `Иди за золотой стрелкой: ${dm >= 1000 ? (dm / 1000).toFixed(1).replace('.', ',') + ' км' : dm + ' м'}. ` : `Follow the golden arrow: ${dm} m. `) : (ru ? 'Ты на месте. ' : 'You are here. ')) + hint;
    } else w?.questGuideSet?.(null);
    if (talkKnight(gId)) btns += `<button type="button" class="on" data-g="talk">✉️ ${esc(t('q.ui.write'))}</button>`;
    const hk = resHelpKeyOf(qtx(gId, 'd'));
    if (hk) btns += `<button type="button" data-g="help:${hk}">❓</button>`;
  }
  btns += `<button type="button" data-g="j">📜</button><button type="button" data-g="x">✕</button>`;
  const qx = qiQuest(), qxs = qx && qx !== gId ? '🎖 ' + title(qx) + (ru ? ': осталось выбить ' : ': still to get ') + qiText(qx) : '';   // QI-GUIDE 17.12: ведём по другому квесту — счётчик предметов всё равно виден
  const html = qc ? `<div class="kqg-l">${qiCol(gId)}${qxs ? qiCol(qx) : ''}</div><div class="kqg-b">${btns}</div>` : `<div class="kqg-h">🧭 <b>${esc(title(gId))}</b></div>${step ? `<div class="kqg-s">${esc(step)}</div>` : ''}${qxs ? `<div class="kqg-s">${esc(qxs)}</div>` : ''}<div class="kqg-t">${esc(hint)}</div><div class="kqg-b">${btns}</div>`;
  if (html !== lastG) { lastG = html; gEl.innerHTML = html; gEl.classList.add('on'); if (gEl.classList.contains('kqg-c') !== qc) gEl.classList.toggle('kqg-c', qc); }   // QI-LIT 18.12
}
function onGuideDown(e: PointerEvent): void {
  const b = (e.target as HTMLElement).closest('[data-g]') as HTMLElement | null;
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const a = b.dataset.g || '';
  if (a === 'x') { if (qiLeft(gId).length) lsSet(QI_OFF_KEY, gId); guideSet(''); }   // QI-GUIDE 17.12: ✕ гасит стрелку, счётчик остаётся
  else if (a === 'qion') { lsSet(QI_OFF_KEY, ''); lsSet(QI_HIDE_KEY, ''); guideSet(qiQuest()); }
  else if (a === 'qix') { lsSet(QI_HIDE_KEY, qiQuest()); lastG = ''; renderG(); }   // QI-HIDE 17.12: ✕ на счётчике прячет и его
  else if (a === 'j') questsToggle(true, gId);
  else if (a === 'claim') void claim(gId, 'j');
  else if (a === 'talk') talkTo(gId);
  else if (a.startsWith('help:')) openResHelp(a.slice(5));
}

// ───────── журнал ─────────
function badge(tb: Tab): number {
  if (!S) return 0;
  let n = S.ready.filter((r) => BY.has(r.id) && tabOf(r.id) === tb && !r.wait).length;
  if (tb === 'watch') n = S.ready.filter((r) => (S!.daily.includes(r.id) || S!.weekly.includes(r.id)) && !r.wait).length;
  return n;
}
function objRows(q: QDef, st: St): string {
  const a = actOf(q.id);
  return q.obj.map((o, i) => {
    const need = a?.need[i] ?? needOf(o);
    const p = st === 'ready' || st === 'fin' ? need : Math.min(a?.p[i] || 0, need);
    const lbl = esc(objLabel(o));
    // подпись — одним элементом: значки-эмодзи заменяются картинками «Ампир», и в колонке flex они встали бы каждый своей строкой
    if (need <= 1 && o.t !== 'zone') return `<div class="kq-o"><span>${p >= need ? '✅' : '▸'} ${lbl}</span></div>`;
    const pct = Math.min(100, (p / Math.max(1, need)) * 100).toFixed(1);
    const val = o.t === 'zone' ? `${mmss(p)} / ${mmss(need)}` : `${fmtN(p)} / ${fmtN(need)}`;
    return `<div class="kq-o"><span>${lbl}</span><div class="kg-bar xp"><i style="width:${pct}%"></i><span>${val}</span></div></div>`;
  }).join('');
}
function card(id: string, open = false): string {
  const q = BY.get(id); if (!q) return '';
  const st = stOf(id), pinned = S?.pin === id, foc = focusId === id ? ' focus' : '';
  const ico = st === 'ready' ? '🎁' : st === 'act' ? '▶️' : st === 'fin' ? '✅' : st === 'skip' ? '⏭' : '🔒';
  const head = `<div class="kq-h"><span>${ico}</span><b>${esc(title(id))}</b>${pinned ? '<span title="📌">📌</span>' : ''}</div>`;
  if ((st === 'fin' || st === 'skip' || st === 'lock') && !open) return `<div class="kq-row ${st}${foc}" data-a="see:${id}">${head}</div>`;
  const r = readyOf(id);
  let btn = '';
  if (st === 'ready') {
    if (r?.wait) btn = `<div class="kq-note">⏳ ${esc(t('q.ui.wait', { t: fmtDur(r.wait) }))}</div>`;
    else btn = (r?.zone ? `<div class="kq-note">📍 ${esc(t('q.ui.claim_zone', { z: zoneName(r.zone) }))}</div>` : '')
      + `<div class="kg-hcmd"><button type="button" class="on" data-a="claim:${id}" ${claimBusy.has(id) ? 'disabled' : ''}>🎁 ${esc(t('q.ui.claim'))}</button></div>`;
  } else if (st === 'act') {
    const tk = talkKnight(id);   // раунд 1: цель «поговорить с рыцарем» — написать ему отсюда, где бы он ни ходил (TEST-1 B1, M3)
    btn = `<div class="kg-hcmd"><button type="button" class="${gId === id ? '' : 'on'}" data-a="guide:${id}">🧭 ${gId === id ? (currentLang() === 'ru' ? 'Веду ✓' : 'Guiding ✓') : (currentLang() === 'ru' ? 'Веди меня' : 'Guide me')}</button>${tk ? `<button type="button" class="on" data-a="talk:${id}">✉️ ${esc(t('q.ui.write'))}</button>` : ''}<button type="button" data-a="${pinned ? 'unpin' : 'pin:' + id}">${pinned ? '📌 ' + esc(t('q.ui.tracking')) : '📌 ' + esc(t('q.ui.track'))}</button></div>`;
  }
  const hk = st === 'fin' || st === 'skip' ? '' : resHelpKeyOf(qtx(id, 'd'));   // OIL-HELP: «Где найти и как выглядит» — памятка res-help
  if (hk) btn += `<div class="kg-hcmd"><button type="button" data-a="help:${hk}">❓ ${currentLang() === 'ru' ? 'Где найти и как выглядит' : 'Where to find it'}</button></div>`;
  const gv = giverText(q);
  return `<div class="kq-c${foc}" data-q="${id}">${head}`
    + (gv ? `<div class="kq-g">${esc(t('q.ui.from'))}: ${esc(gv)}</div>` : '')
    + `<div class="kq-d">${esc(qtx(id, 'd'))}</div>`
    + (st === 'lock' ? '' : objRows(q, st))
    + `<div class="kq-rw">🎁 ${esc(rewText(q))}</div>${btn}</div>`;
}
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
function chainList(chainId: string): string {
  const ids = [...BY.values()].filter((q) => q.chain === chainId).map((q) => q.id).sort((a, b) => (IDX.get(a) ?? 0) - (IDX.get(b) ?? 0));
  let html = '', act = -1;
  for (const id of ids) {
    const q = BY.get(id)!;
    if (chainId === 'camp' && (q.act || 0) !== act) { act = q.act || 0; html += `<div class="kq-sec">${esc(t('q.ui.act', { n: ROMAN[act] || String(act) }))} · ${esc(t('q.act.' + act))}</div>`; }
    html += card(id, id === openId);
  }
  if (chainId === 'camp') html += `<div class="kq-sec">${esc(t('q.ui.act', { n: 'III' }))} · ${esc(t('q.act.3'))}</div><div class="kq-row lock"><div class="kq-h"><span>🔒</span><b>${esc(t('q.ui.soon'))}</b></div></div>`;
  return html || `<div class="kq-note">${esc(t('q.ui.empty'))}</div>`;
}
function watchList(): string {
  if (!S) return '';
  const now = Date.now(), msk = now + 3 * 3600000, day = 86400000;
  const dayLeft = (Math.floor(msk / day) + 1) * day - msk;
  const dow = new Date(msk).getUTCDay(), toMon = ((8 - dow) % 7 || 7) - 1;
  const weekLeft = dayLeft + toMon * day;
  let html = `<div class="kq-sec">🌙 ${esc(t('q.ui.daily'))} · ${esc(t('q.ui.reset', { t: fmtDur(dayLeft / 1000) }))}</div>`;
  html += S.daily.length ? S.daily.map((id) => card(id, true)).join('') : `<div class="kq-note">${esc(t('q.ui.daily_none'))}</div>`;
  html += `<div class="kq-sec">⚜ ${esc(t('q.ui.weekly'))} · ${esc(t('q.ui.reset', { t: fmtDur(weekLeft / 1000) }))}</div>`;
  html += S.weekly.length ? S.weekly.map((id) => card(id, true)).join('') : `<div class="kq-note">${esc(t('q.ui.weekly_none'))}</div>`;
  const c = S.caps;
  html += `<div class="kq-note">⚖️ ${esc(t('q.ui.caps', { d: fmtCr(c.day.crownA), dm: fmtCr(c.day.max), w: fmtCr(c.week.crownA), wm: fmtCr(c.week.max) }).replace(/🪙/g, 'CROWN'))}</div>`;
  if (S.owe > 0) html += `<div class="kq-note">💰 ${esc(t('q.ui.owe', { n: fmtN(S.owe) }))}</div>`;
  if (c.crown.life > 0 || c.crown.queued > 0) html += `<div class="kq-note">👑 ${esc(t('q.ui.crown_life', { n: c.crown.life, max: c.crown.max, q: c.crown.queued }))}</div>`;
  return html;
}
const clanCtx: ClanCtx = {
  post: (p, b) => qPost(p, b),
  refreshQuests: () => { void refresh(true); },
  rerender: () => { lastJ = ''; renderJ(); },
  crownA: () => H?.world()?.questCrown() ?? 0,
  spendCrown: (n) => !!H?.world()?.questSpendCrown(n),
  crown: () => H?.crown() ?? null,
  title: (id) => title(id),
  card: (id) => card(id, true),
  brief: () => S?.clan ?? null,
  quests: () => [...BY.values()].filter((q) => q.kind === 'clan'),
  stOf: (id) => stOf(id),
  flash: (m) => { flashMsg = m; flashUntil = Date.now() + 5000; },
  op: () => opKey('c'),
};
function renderJ(): void {
  if (!jEl) return;
  if (!jOpen) { if (jEl.classList.contains('open')) jEl.classList.remove('open'); H?.btn()?.classList.remove('on'); return; }
  const ae = document.activeElement;
  if (ae && ae.tagName === 'INPUT' && jEl.contains(ae)) { jDirty = true; return; }   // не сбиваем ввод
  jDirty = false;
  if (S && S.cl === 0 && tab === 'clan' && !clanOnly) tab = 'story';   // раунд 2: QUEST_CLANS=0 — вкладки «Клан» нет
  if (clanOnly) tab = 'clan'; else if (tab === 'clan') tab = 'story';
  const tabs = clanOnly ? '' : TABS.filter((tb) => tb !== 'clan').map((tb) => { const n = badge(tb); return `<button type="button" class="${tb === tab ? 'on' : ''}" data-a="tab:${tb}">${esc(t('q.tab.' + tb))}${n ? `<i>${n}</i>` : ''}</button>`; }).join('');
  let body = '';
  if (!on || !S || !CAT) body = `<div class="kq-note">${esc(failN > 2 ? t('q.ui.off') : t('q.ui.loading'))}</div>`;
  else if (tab === 'story') body = chainList('camp') + storyExtra() + `<div class="kq-note">🗡 ${esc(t('q.ui.world', { n: S.world.season, w: S.world.wins }))}</div>`;
  else if (tab === 'path') body = chainList('path');
  else if (tab === 'hunt') body = (RANK_Q.some((id) => BY.has(id)) ? chainList('rank') : '') + chainList('hunt');   // RANK-TAB 17.12
  else if (tab === 'watch') body = watchList();
  else if (S.cl === 0) body = `<div class="kq-note">${esc(t('q.ui.off'))}</div>`;
  else body = clanTab(clanCtx);
  const ttl = S && S.titles.length ? `<div class="kq-ttl">🏅 ${S.titles.map((x) => esc(titleName(x))).join(' · ')}</div>` : '';
  const fl = flashMsg && Date.now() < flashUntil ? `<div class="kq-flash">${esc(flashMsg)}</div>` : '';
  const html = `<div class="kg-foe-h"><b>${clanOnly ? '🛡 ' + esc(currentLang() === 'ru' ? 'Кланы' : t('q.tab.clan')) : '📜 ' + esc(t('q.ui.journal_h'))}</b><button class="kg-x" type="button" data-a="x">✕</button></div>${ttl}${tabs ? `<div class="kq-tabs">${tabs}</div>` : ''}${fl}<div class="kq-body">${body}</div>`;
  if (html !== lastJ) {
    const sb = jEl.querySelector('.kq-body') as HTMLElement | null, top = sb ? sb.scrollTop : 0;
    lastJ = html; jEl.innerHTML = html;
    const nb = jEl.querySelector('.kq-body') as HTMLElement | null;
    if (nb) {
      nb.scrollTop = top;
      if (focusId) { const f = nb.querySelector(`[data-q="${focusId}"],[data-a="see:${focusId}"]`) as HTMLElement | null; if (f) { nb.scrollTop = Math.max(0, f.offsetTop - nb.offsetTop - 6); focusId = ''; } }
    }
  }
  if (!jEl.classList.contains('open')) jEl.classList.add('open');
  H?.btn()?.classList.add('on');
}
function renderT(): void {
  if (!tEl) return;
  const w = H?.world();
  const foe = H?.root.querySelector('#kg-foe.open, .kg-foe.open');
  const p = on && !jOpen && !foe && !(w && w.isMapMode()) ? trackPick() : null;
  let html = '';
  if (p) {
    if (p.st === 'ready') html = `<span>🎁 <b>${esc(title(p.id))}</b> · ${esc(t('q.ui.claim'))} ›</span>`;
    else { const pr = progText(p.id); html = `<span>📜 <b>${esc(title(p.id))}</b>${pr ? ' · ' + esc(pr) : ''}</span>`; }
  }
  if (html !== lastT) { lastT = html; tEl.innerHTML = html; tEl.dataset.q = p ? p.id : ''; tEl.classList.toggle('on', !!html); tEl.classList.toggle('ready', p?.st === 'ready'); }
}
function renderAll(): void { renderJ(); renderT(); }

/** Открыть/закрыть журнал; focus — показать этот квест. */
export function questsToggle(open?: boolean, focus?: string, clan?: boolean): void {
  if (!H || !jEl) return;
  const want = open ?? !jOpen;
  if (want && !jOpen) { H.closeOthers(); H.closeLord(); }
  jOpen = want;
  if (want) {
    clanOnly = !!clan;
    if (focus && BY.has(focus)) { tab = tabOf(focus); focusId = focus; openId = focus; clanOnly = tab === 'clan'; }
    else if (clanOnly) tab = 'clan';
    else if (!focus) { if (tab === 'clan') tab = 'story'; const r = TABS.find((tb) => tb !== 'clan' && badge(tb) > 0); if (r) tab = r; }
    if (tab === 'clan') clanLoad(clanCtx);
    if (!S || Date.now() - refAt > 15000) void refresh(true);
  }
  lastJ = ''; renderAll();
}
export function questsClose(): void { if (jOpen) { jOpen = false; renderAll(); } }
/** RANK-Q 17.12: убийство зверя, которого сервер сам не видит (медведь, Морак пещеры) — серверу на бросок квестового предмета.
 *  Шлём, только если такой предмет сейчас нужен; rt — редкость зверя (0…3). */
export function questKill(k: string, rt = 0): void {
  if (!S || !on) return;
  const want = S.active.some((a) => { const q = BY.get(a.id); return !!q && q.obj.some((o, i) => o.t === 'qi' && (a.p[i] || 0) < (a.need[i] || 1) && (Array.isArray(o.k) ? o.k : [o.k]).includes(k) && rt >= (Number(o.rmin) || 0)); });
  if (!want) return;
  void qPost<{ ok: boolean }>('/q/kill', { k, rt }).then(() => { void refresh(true); });
}
export function questsOn(): boolean { return on; }
/** BQ 20.11: квест выполнен (ждёт награду) или награда уже забрана. */
export function questPassed(id: string): boolean { return !!S && (S.fin.includes(id) || S.ready.some((r) => r.id === id)); }
/** Плашка острова уступает журналу: после высадки (шаг free) или без острова — 📜 открывает «Задания». */
export function questJournalMode(step: string | null): boolean { return on && (step === null || step === 'free'); }
/** Олег 16.11 (сводка беты): сколько наград можно забрать прямо сейчас — для 🎁 на свитке «Квесты». */
export function questsReadyN(): number { if (!S || !on) return 0; const isle = !!H?.isle?.(); return S.ready.filter((x) => !x.wait && BY.has(x.id) && !(isle && x.zone)).length; }

function onJournalDown(e: PointerEvent): void {
  e.stopPropagation();
  const tg = e.target as HTMLElement;
  if (tg.tagName === 'INPUT') return;
  const b = tg.closest('[data-a]') as HTMLElement | null;
  if (!b || (b as HTMLButtonElement).disabled) return;
  // внутри прокручиваемого списка жмём по отпусканию пальца без сдвига: иначе свайп не прокручивает, а нажимает
  if (b.closest('.kq-body')) { jTap = { b, x: e.clientX, y: e.clientY, id: e.pointerId }; return; }
  e.preventDefault();
  journalAct(b);
}
let jTap: { b: HTMLElement; x: number; y: number; id: number } | null = null;
function onJournalUp(e: PointerEvent): void {
  e.stopPropagation();
  const tp = jTap; jTap = null;
  if (!tp || tp.id !== e.pointerId || Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 10) return;
  // журнал перерисовывается раз в секунду: кнопку ищем заново по её действию
  const b = tp.b.isConnected ? tp.b : jEl?.querySelector(`[data-a="${CSS.escape(tp.b.dataset.a || '')}"]`) as HTMLElement | null;
  if (b && !(b as HTMLButtonElement).disabled) journalAct(b);
}
function journalAct(b: HTMLElement): void {
  const a = b.dataset.a || '';
  if (a === 'x') { questsToggle(false); return; }
  if (a.startsWith('tab:')) { tab = a.slice(4) as Tab; openId = ''; if (tab === 'clan') clanLoad(clanCtx); lastJ = ''; renderJ(); const sb = jEl?.querySelector('.kq-body') as HTMLElement | null; if (sb) sb.scrollTop = 0; return; }
  if (a.startsWith('claim:')) { void claim(a.slice(6), 'j'); return; }
  if (a.startsWith('guide:')) { const id = a.slice(6); if (gId === id && qiLeft(id).length) lsSet(QI_OFF_KEY, id); else if (gId !== id) lsSet(QI_OFF_KEY, ''); guideSet(gId === id ? '' : id); return; }   // QGUIDE
  if (a.startsWith('talk:')) { talkTo(a.slice(5)); return; }   // раунд 1: «✉️ Написать рыцарю»
  if (a.startsWith('help:')) { openResHelp(a.slice(5)); return; }   // OIL-HELP
  if (a.startsWith('pin:')) { void pin(a.slice(4)); return; }
  if (a === 'unpin') { void pin(null); return; }
  if (a.startsWith('see:')) { const id = a.slice(4); openId = openId === id ? '' : id; lastJ = ''; renderJ(); return; }
  if (a.startsWith('cl:')) { clanAct(clanCtx, a, jEl!); return; }
}

// ───────── окно чата рыцаря / спутника: поручения ─────────
function lordQuests(id: string): string[] {
  if (!S) return [];
  const z = KN[id], comp = id === 'girl' || id === 'eric';
  if (!z && !comp) return [];
  const ids = [...S.ready.map((r) => r.id), ...S.active.map((a) => a.id)];
  return [...new Set(ids)].filter((x) => { const q = BY.get(x); if (!q) return false; return comp ? q.giver === 'companion' : giverZone(q) === z; }).sort(byOrd).slice(0, 4);
}
/** Блок «Поручения» в окне разговора (kingdoms.ts renderLordPanel). */
export function questLordBlock(id: string): string {
  const ids = lordQuests(id);
  if (!ids.length) return '';
  const rows = ids.map((x) => {
    const st = stOf(x), r = readyOf(x), pr = progText(x);
    const btn = st === 'ready' && !r?.wait ? `<button type="button" class="kg-lallow on" data-a="q:claim:${x}">🎁 ${esc(t('q.ui.claim'))}</button>` : '';
    return `<div class="kq-lrow"><span>${st === 'ready' ? '✅' : '▶️'} ${esc(title(x))}${pr ? ' · ' + esc(pr) : ''}</span>${btn}</div>`;
  }).join('');
  return `<div class="kq-lord"><b>📜 ${esc(t('q.ui.errands'))}</b>${rows}<button type="button" class="kg-lallow" data-a="q:j:${ids[0]}">📜 ${esc(t('q.ui.journal'))} ›</button></div>`;
}
export function questLordAct(a: string): void {
  const [, op, id] = a.split(':');
  if (op === 'claim' && id) void claim(id, 'l');
  else if (op === 'j') questsToggle(true, id);
}

// ───────── стиль ─────────
function injectCss(): void {
  if (document.getElementById('kq-css')) return;
  const st = document.createElement('style');
  st.id = 'kq-css';
  st.textContent = `
#kg-ov #kg-qj{width:min(380px,calc(100vw - 20px));max-width:calc(100vw - 20px);box-sizing:border-box;max-height:86%;padding:10px 10px 8px;gap:6px;overflow:hidden;z-index:7;font-size:12px;align-items:stretch;text-align:left}
/* на ПК окна мира крупнее (zoom 1.25, kingdoms.ts @media (hover:hover) and (pointer:fine)) — делим ширину, чтобы в узком окне Telegram Desktop журнал не вылезал за край */
@media (hover:hover) and (pointer:fine){#kg-ov #kg-qj{width:min(380px,calc((100vw - 20px) / 1.25));max-width:calc((100vw - 20px) / 1.25)}}
#kg-ov #kg-qj>*{min-width:0;max-width:100%}
#kg-ov #kg-qj .kg-foe-h{display:flex;align-items:center;gap:6px;flex:none}
#kg-ov #kg-qj .kg-foe-h b{flex:1;min-width:0;font-size:16px}
#kg-ov #kg-qj .kg-foe-h .kg-x{width:34px;height:34px;font-size:14px;border-radius:7px;padding:0;flex:none}
#kg-ov #kg-qj .kq-tabs{display:flex;flex-wrap:wrap;gap:4px;flex:none}
#kg-ov #kg-qj .kq-tabs button{flex:1 1 auto;min-width:0;position:relative;padding:5px 4px;min-height:34px;font-size:11.5px;font-weight:700;line-height:1.1;border:1px solid rgba(201,162,74,.5);border-radius:6px;background:linear-gradient(180deg,rgba(201,162,74,.16),rgba(201,162,74,.05));color:#f3ead6;cursor:pointer;white-space:nowrap}
#kg-ov #kg-qj .kq-tabs button.on{background:linear-gradient(180deg,#f4dc92,#c9912e);border-color:#f4dc92;color:#2a1d05}
#kg-ov #kg-qj .kq-tabs button i{position:absolute;top:-5px;right:-3px;min-width:16px;height:16px;border-radius:8px;background:#5fbf62;color:#08200a;font:900 10px/16px system-ui,sans-serif;font-style:normal;text-align:center;padding:0 3px;box-shadow:0 0 0 1px #12300f}
#kg-ov #kg-qj .kq-body{display:flex;flex-direction:column;gap:6px;overflow-y:auto;min-height:60px;max-height:calc(86vh - 130px);max-height:calc(86dvh - 130px);-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:1px}
#kg-ov #kg-qj .kq-sec{font:700 11px Georgia,'Times New Roman',serif;letter-spacing:.05em;text-transform:uppercase;color:#f1d58a;margin-top:4px}
#kg-ov #kg-qj .kq-c{display:flex;flex-direction:column;align-items:stretch;gap:5px;padding:8px 9px;line-height:1.35;flex:none;font-size:12px;border-radius:6px;background:rgba(0,0,0,.26);box-shadow:inset 0 0 0 1px rgba(201,162,74,.22)}
#kg-ov #kg-qj .kq-c>*,#kg-ov #kg-qj .kq-body>*{min-width:0}
#kg-ov #kg-qj .kq-d{font-size:12px;overflow-wrap:anywhere}
#kg-ov #kg-qj .kq-o .kg-bar{display:block;align-self:stretch;width:100%;box-sizing:border-box;padding:0;gap:0;border:0}
#kg-ov #kg-qj .kq-o .kg-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:inherit}
#kg-ov #kg-qj .kq-c.focus,#kg-ov #kg-qj .kq-row.focus{box-shadow:inset 0 0 0 1px #f4dc92,0 0 10px rgba(244,220,146,.35)}
#kg-ov #kg-qj .kq-h{display:flex;align-items:center;gap:6px}
#kg-ov #kg-qj .kq-h b{flex:1;min-width:0;font-family:Georgia,'Times New Roman',serif;color:#f1d58a;font-size:13px}
#kg-ov #kg-qj .kq-d{color:#e8dcc0}
#kg-ov #kg-qj .kq-g,#kg-ov #kg-qj .kq-note{font-size:11px;color:#cdbb94;line-height:1.35}
#kg-ov #kg-qj .kq-o{display:flex;flex-direction:column;gap:3px;color:#efe4c8;font-size:11.5px}
#kg-ov #kg-qj .kq-o .kg-bar{height:15px}
#kg-ov #kg-qj .kq-o .kg-bar span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:800 10.5px system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px #000}
#kg-ov #kg-qj .kq-rw{padding:4px 6px;border-radius:6px;background:rgba(255,211,107,.12);border:1px solid rgba(255,211,107,.3);color:#ffe9b0;font-size:11.5px}
#kg-ov #kg-qj .kq-row{display:flex;flex-direction:column;gap:3px;padding:6px 8px;border-radius:6px;background:rgba(0,0,0,.2);color:#cdbb94;cursor:pointer;flex:none}
#kg-ov #kg-qj .kq-row b{font-family:Georgia,'Times New Roman',serif;font-weight:700;color:#cdbb94;font-size:12.5px}
#kg-ov #kg-qj .kq-row.fin b{color:#a9d6a0}
#kg-ov #kg-qj .kq-row.skip{opacity:.7}
#kg-ov #kg-qj .kq-row.lock{opacity:.62}
#kg-ov #kg-qj .kq-ttl{font-size:11px;color:#f1d58a}
#kg-ov #kg-qj .kq-flash{padding:6px 8px;border-radius:6px;background:rgba(111,210,122,.16);border:1px solid rgba(148,201,124,.6);color:#d9f7d0;font-size:12px;flex:none}
#kg-ov #kg-qj .kg-hcmd{flex-wrap:wrap}
#kg-ov #kg-qj .kg-hcmd button{min-height:36px;padding:7px 8px;font-size:12px}
#kg-ov #kg-qj .kq-f{display:flex;gap:6px;align-items:center}
#kg-ov #kg-qj input{flex:1;min-width:0;min-height:36px;box-sizing:border-box;padding:6px 8px;border-radius:6px;border:1px solid rgba(201,162,74,.45);background:rgba(0,0,0,.35);color:#f3ead6;font:600 13px system-ui,sans-serif}
#kg-ov #kg-qj .kq-f button,#kg-ov #kg-qj .kq-sm{flex:none;min-height:34px;padding:5px 9px;border-radius:6px;border:1px solid rgba(201,162,74,.5);background:linear-gradient(180deg,rgba(201,162,74,.16),rgba(201,162,74,.05));color:#f3ead6;font:800 12px system-ui,sans-serif;cursor:pointer}
#kg-ov #kg-qj .kq-f button.on,#kg-ov #kg-qj .kq-sm.on{background:linear-gradient(180deg,#f4dc92,#c9912e);border-color:#f4dc92;color:#2a1d05}
#kg-ov #kg-qj .kq-sm.warn{border-color:#d9895f;color:#ffc8b0}
#kg-ov #kg-qj .kq-li{display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:6px;background:rgba(0,0,0,.2);font-size:12px;color:#efe4c8;flex:none}
#kg-ov #kg-qj .kq-li>span{flex:1;min-width:0;overflow-wrap:anywhere}
#kg-ov #kg-qj .kq-log{font-size:11px;color:#cdbb94;line-height:1.35}
#kg-ov .kq-t{position:absolute;left:50%;top:calc(var(--kg-sat,0px) + 58px);transform:translateX(-50%);z-index:3;display:none;align-items:center;max-width:min(74vw,440px);padding:4px 11px;border-radius:8px;background:linear-gradient(180deg,rgba(40,29,16,.92),rgba(19,14,8,.94));border:1px solid #c9a24a;box-shadow:0 0 0 2px rgba(16,11,6,.85),0 2px 8px rgba(0,0,0,.5);color:#f3ead6;font:700 12px system-ui,sans-serif;white-space:nowrap;pointer-events:auto;cursor:pointer;touch-action:manipulation}
#kg-ov .kq-t.on{display:none}  /* Олег 19.10: плашка задания на экране убрана — журнал открывается из веера (свиток «Квесты») */
#kg-ov .kq-t.ready{border-color:#94c97c}
#kg-ov .kq-t span{overflow:hidden;text-overflow:ellipsis}
#kg-ov .kq-t b{color:#f1d58a;font-family:Georgia,'Times New Roman',serif}
@media (max-height:440px){#kg-ov .kq-t{top:calc(var(--kg-sat,0px) + 54px);font-size:11px;padding:3px 9px}}
#kg-ov .kq-lord{display:flex;flex-direction:column;gap:4px;padding:6px 7px;border-radius:6px;background:rgba(201,162,74,.1);border:1px solid rgba(201,162,74,.35);font-size:11.5px;color:#efe4c8}
#kg-ov .kq-lord b{font-family:Georgia,'Times New Roman',serif;color:#f1d58a}
#kg-ov .kq-lrow{display:flex;align-items:center;gap:6px}
#kg-ov .kq-lrow span{flex:1;min-width:0}
#kg-ov .kq-lord button{min-height:32px}
/* QGUIDE (Дрон 01.12.2026): окошко сопровождения по квесту — на месте прежней плашки трекера, двигается за заголовок (win-drag.ts) */
#kg-ov #kg-qg{position:absolute;left:50%;top:calc(var(--kg-sat,0px) + 58px);transform:translateX(-50%);z-index:4;display:none;flex-direction:column;gap:4px;width:min(320px,calc(100vw - 24px));min-height:60px;box-sizing:border-box;padding:7px 9px;border-radius:8px;background:linear-gradient(180deg,rgba(40,29,16,.94),rgba(19,14,8,.95));border:1px solid #c9a24a;box-shadow:0 0 0 2px rgba(16,11,6,.85),0 2px 8px rgba(0,0,0,.5);color:#f3ead6;font:600 12px system-ui,sans-serif;text-align:left;pointer-events:auto;touch-action:none}
#kg-ov #kg-qg.on{display:flex}
#kg-ov #kg-qg .kqg-h{font-size:12.5px;line-height:1.2;padding-right:4px}
#kg-ov #kg-qg .kqg-h b{font-family:Georgia,'Times New Roman',serif;color:#f1d58a}
#kg-ov #kg-qg .kqg-s{font-size:11.5px;color:#efe4c8}
#kg-ov #kg-qg .kqg-t{font-size:11.5px;color:#e8dcc0;line-height:1.35;overflow-wrap:anywhere}
#kg-ov #kg-qg .kqg-b{display:flex;gap:4px;justify-content:flex-end;flex-wrap:wrap}
#kg-ov #kg-qg .kqg-b button{min-height:32px;min-width:36px;padding:4px 8px;border-radius:6px;border:1px solid rgba(201,162,74,.5);background:linear-gradient(180deg,rgba(201,162,74,.16),rgba(201,162,74,.05));color:#f3ead6;font:800 12px system-ui,sans-serif;cursor:pointer}
#kg-ov #kg-qg .kqg-b button.on{background:linear-gradient(180deg,#f4dc92,#c9912e);border-color:#f4dc92;color:#2a1d05}
@media (max-height:440px){#kg-ov #kg-qg{top:calc(var(--kg-sat,0px) + 52px);left:calc(var(--kg-sal,0px) + 58px);transform:none;width:min(270px,calc(50vw - 70px));padding:5px 8px}}   /* QGUIDE: в горизонте — слева, не закрывает героя и подпись стрелки */
#kg-ov #kg-qg.kqg-c{width:auto;min-width:150px;max-width:min(300px,calc(100vw - 24px));padding:5px 8px;gap:3px}
#kg-ov #kg-qg.kqg-c .kqg-s{font:800 12.5px system-ui,sans-serif;color:#f3ead6;line-height:1.3}
#kg-ov #kg-qg.kqg-c .kqg-b button{min-height:28px;min-width:32px;padding:2px 6px}
#kg-ov #kg-qg.kqg-c{flex-direction:row;align-items:center;min-height:0;min-width:0;gap:8px}
#kg-ov #kg-qg.kqg-c .kqg-l{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0}
#kg-ov #kg-qg.kqg-c .kqg-r{font:800 12.5px system-ui,sans-serif;color:#f3ead6;line-height:1.3;white-space:nowrap}
#kg-ov #kg-qg.kqg-c .kqg-b{flex:0 0 auto;flex-wrap:nowrap;align-self:center}
`;
  document.head.appendChild(st);
}

// ───────── запуск ─────────
/** Мир открыт: окно журнала, трекер, связь с миром. Повторный вызов — перезапуск. */
export function initQuests(host: QuestHost): void {
  questsDestroy();
  H = host;
  injectCss();
  jEl = document.createElement('div');
  jEl.id = 'kg-qj'; jEl.className = 'kg-hwin kg-qj';
  jEl.addEventListener('pointerdown', onJournalDown);
  jEl.addEventListener('pointerup', onJournalUp);
  jEl.addEventListener('pointercancel', () => { jTap = null; });
  jEl.addEventListener('input', (e) => { const el = e.target as HTMLInputElement; if (el && el.dataset.in) clanInput(el.dataset.in, el.value); });
  jEl.addEventListener('focusout', () => { if (jDirty) setTimeout(() => renderJ(), 0); });
  jEl.addEventListener('keydown', (e) => { e.stopPropagation(); const el = e.target as HTMLInputElement; if (e.key === 'Enter' && el.dataset.go) { e.preventDefault(); clanAct(clanCtx, el.dataset.go, jEl!); } });
  host.root.appendChild(jEl);
  tEl = document.createElement('div');
  tEl.id = 'kg-qt'; tEl.className = 'kq-t';
  tEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const id = tEl?.dataset.q || ''; questsToggle(true, id || undefined); });
  host.root.appendChild(tEl);
  gEl = document.createElement('div');   // QGUIDE
  gEl.id = 'kg-qg'; gEl.className = 'kq-gd';
  gEl.addEventListener('pointerdown', (e) => { e.stopPropagation(); onGuideDown(e); });
  host.root.appendChild(gEl);
  gId = lsGet<string>(GUIDE_KEY, '');
  qiNeedSet(qiWant);   // QI-GUIDE 17.12
  const w = host.world();
  if (w) { w.questEv = questEv; w.qMark = qMark; w.qMarks = qMarks; w.questDone = questPassed; }   // BQ 20.11
  const cat = lsGet<QCat | null>(CAT_KEY, null);
  if (cat && Array.isArray(cat.quests)) setCat(cat);
  void refresh(true);
  let n = 0;
  timer = window.setInterval(() => {
    if (!H || !H.root.isConnected) { questsDestroy(); return; }
    n++;
    const now = Date.now();
    if (verWant && (!S || verWant !== S.v) && now - refAt > 2000) { verWant = 0; void refresh(); }
    else if (now - refAt > (failN ? 30000 : 60000)) void refresh();
    if (n % 5 === 0) { marksUpdate(); compTick(now); void flushOut(); }
    waitTick(now);   // раунд 2 (TEST-2 С1)
    nearTick(now);   // заход 2 (VERIFY-FINAL-1 С2): у руин Кагуна — подписанная точка раз в 15 с
    if (jOpen) renderJ();
    renderT();
    qiNeedUpd(); guideNext(); renderG();   // QGUIDE   // QI-GUIDE 17.12
  }, 1000);
}
export function questsDestroy(): void {
  if (timer) { clearInterval(timer); timer = 0; }
  const w = H?.world();
  if (w) { w.questEv = null; w.qMark = null; w.qMarks = null; w.questDone = null; w.questGuideSet?.(null); }
  jEl?.remove(); tEl?.remove(); jEl = null; tEl = null;
  gEl?.remove(); gEl = null; lastG = '';   // QGUIDE
  qiNeedSet(null); qiNeed = [];   // QI-GUIDE 17.12
  H = null; jOpen = false; lastJ = ''; lastT = ''; verWant = 0; clanPrimed = false; S = null; on = false;
  clanReset();
}

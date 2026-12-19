/**
 * Джарвис 17.10 (квесты): вкладка «Клан» журнала заданий (CLANS.md §8, сервер mp-server/clans.mjs, API POST /clan/<op>).
 * Без клана: вступить по знаку клана (коду из 2–4 букв) или из списка, создать (Дом 1; 5 000 🪙 — списывает клиент после
 * ответа сервера, или 50 CROWN — списывает сервер), таблица сезона. В клане: задание недели (общая полоса и свой вклад,
 * выбор — глава и заместители), казна (только тестовые CROWN, вывода нет: тратится на блага, половина сгорает),
 * блага, участники и заявки, летопись, выход. Журнал клана сервер пишет по-русски — здесь строки узнаются по образцу
 * и показываются на языке игрока. Опасные действия (выйти, исключить, передать главенство, купить благо) — вторым нажатием.
 * Раунд 1: ключ операции живёт до ответа сервера (REVIEW-1 m8), казна — из ответа, обновление окна после лимита повторяется
 * (TEST-1 m2); «Знамя клана» сервер больше не продаёт (нет в prices.perks — строки нет).
 */
import { t } from '../i18n';
import type { QDef, QClanBrief, QWeekObj } from './quests';

export interface ClanCtx {
  post<T>(path: string, body: Record<string, unknown>): Promise<T | null>;
  refreshQuests(): void;
  rerender(): void;
  crownA(): number;
  spendCrown(n: number): boolean;
  crown(): number | null;
  title(id: string): string;
  card(id: string): string;
  brief(): QClanBrief | null;
  quests(): QDef[];
  stOf(id: string): string;
  flash(msg: string): void;
  op(): string;
}
interface Member { id: string; name: string; role: string; given: number; joined: number; ripe: number }
interface Perks { banner?: number; second?: string; rally?: { pier: string; until: number }; motto?: string; hall?: number }
interface ClanFull {
  id: string; name: string; tag: string; open: boolean; lead: string; deps: string[]; role: string; n: number; max: number; treasury: number;
  perks: Perks; yearBanner: number; members: Member[]; apps?: { id: string; name: string; at: number }[];
  week: { k: string; raids: number; obj: QWeekObj[] }; season: { k: string | number; pts: number; place: number }; log: { t: number; text: string }[];
}
interface ClanState { ok: boolean; error?: string; clan: ClanFull | null; app?: string | null; rejoin?: number; create?: number; prices?: { create?: { crownA: number; crown: number }; perks?: Record<string, number> } }
interface ClanRow { id: string; name: string; tag: string; open: boolean; n: number; max: number; pts: number }
interface TopState { ok: boolean; season: string | number; top: { place: number; id: string; name: string; tag: string; pts: number; week: number; banner: number }[]; me: { id: string; place: number; pts: number } | null; chron: { t: number; text: string; cid?: string }[] }
type Res = { ok?: boolean; dup?: number; error?: string; wait?: number; need?: number; left?: number; max?: number; have?: number; applied?: number; crownA?: number; crown?: number; cid?: string; dissolved?: number; treasury?: number };

let CS: ClanState | null = null, csAt = 0, busy = false, again = false, mode = '', LIST: ClanRow[] | null = null, TOP: TopState | null = null;
let armKey = '', armUntil = 0;
let errAt = 0;   // раунд 2 (REVIEW-2 m8): когда /clan/state не ответил — повтор не раньше чем через 20 с
let crBase: number | null = null, crSpent = 0;   // раунд 2 (TEST-2 м2): CROWN, списанные взносом/созданием, пока панель «Новых Земель» не обновилась
// раунд 1: ключ операции держим до ответа сервера — повтор после обрыва связи не спишет второй раз (REVIEW-1 m8)
const OPS: Record<string, string> = {};
const opFor = (c: ClanCtx, k: string): string => OPS[k] || (OPS[k] = c.op());
const opDone = (k: string, r: Res | null): void => { if (r) delete OPS[k]; };
const IN: Record<string, string> = { code: '', find: '', name: '', tag: '', give: '20', motto: '', open: '1' };
const PIERS = ['bor', 'niva', 'kryazh', 'kagun', 'tomb'];
const PERK_ORDER = ['banner', 'second', 'rally', 'chronicle', 'hall'];

const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const fmtN = (n: number): string => Math.round(n).toLocaleString('ru-RU');
function tq(key: string, fb: string, p?: Record<string, string | number>): string { const s = t(key, p); return s !== key ? s : fb; }
function dur(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s >= 3600) { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h} ${t('q.ui.u_h')}` + (m ? ` ${m} ${t('q.ui.u_m')}` : ''); }
  if (s >= 60) return `${Math.ceil(s / 60)} ${t('q.ui.u_m')}`;
  return `${s} ${t('q.ui.u_s')}`;
}
const isBoss = (c: ClanFull): boolean => c.role === 'lead' || c.role === 'dep';
const tgId = (): string => { try { return String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || ''); } catch { return ''; } };
const roleName = (r: string): string => t(r === 'lead' ? 'q.cl.r_lead' : r === 'dep' ? 'q.cl.r_dep' : 'q.cl.r_member');
const roleIcon = (r: string): string => (r === 'lead' ? '👑' : r === 'dep' ? '⭐' : '•');
const errMsg = (r: Res | null): string => {
  if (!r) return '⚠️ ' + t('q.ui.net');
  const code = String(r.error || 'any');
  let s = '⚠️ ' + tq('q.cl.e_' + code, tq('q.e.' + code, t('q.e.any')));
  if (r.wait) s += ' (' + dur(r.wait) + ')';
  if (code === 'give_limit' && r.left != null) s += ' (' + t('q.cl.left', { n: r.left }) + ')';
  return s;
};
function arm(key: string, c: ClanCtx): boolean {
  if (armKey === key && Date.now() < armUntil) { armKey = ''; return true; }
  armKey = key; armUntil = Date.now() + 3500;
  c.flash('❔ ' + t('q.cl.sure'));
  c.rerender();
  return false;
}

/** Состояние клана с сервера (не чаще раза в 15 с, кроме force). */
export function clanLoad(c: ClanCtx, force = false): void {
  if (busy) { if (force) again = true; return; }   // раунд 1: просьба обновить во время запроса не теряется (TEST-1 m2)
  if (!force && CS && Date.now() - csAt < 15000) return;
  if (!force && !CS && errAt && Date.now() - errAt < 20000) return;
  busy = true;
  void c.post<ClanState>('/clan/state', {}).then((d) => {
    busy = false;
    if (d && d.ok) { CS = d; csAt = Date.now(); errAt = 0; }
    else if (d && d.error === 'rate') again = true;   // лимит /clan — 2 запроса в секунду: повторить, а не показывать старое
    else errAt = Date.now();
    c.rerender();
    if (again) { again = false; setTimeout(() => clanLoad(c, true), 700); }
  });
}
export function clanReset(): void { CS = null; csAt = 0; busy = false; again = false; errAt = 0; crBase = null; crSpent = 0; mode = ''; LIST = null; TOP = null; armKey = ''; for (const k of Object.keys(OPS)) delete OPS[k]; }
export function clanInput(k: string, v: string): void { if (k in IN) IN[k] = v; }
/** CROWN игрока для окна клана: число панели «Новых Земель» минус списанное здесь, пока панель его не перечитала (TEST-2 м2). */
function crownShown(c: ClanCtx): number | null {
  const cr = c.crown();
  if (cr == null) return null;
  if (crBase !== cr) { crBase = cr; crSpent = 0; }
  return Math.max(0, cr - crSpent);
}
/** Сбор клана у причала (благо «Сбор у причала»): причал и до какого времени — для метки на карте. */
export function clanRally(): { pier: string; until: number } | null {
  const r = CS?.clan?.perks?.rally;
  return r && r.until > Date.now() ? r : null;
}

// ───────── летопись: строки сервера (по-русски) → язык игрока ─────────
const LOGP: [RegExp, string][] = [
  [/^Клан основан\. Основатель — (.+)\.$/, 'q.cl.l_create'],
  [/^(.+) вступил в клан\.$/, 'q.cl.l_join'],
  [/^Глава ушёл, главой стал (.+)\.$/, 'q.cl.l_lead_left'],
  [/^Глава не заходил 14 суток — главой стал (.+)\.$/, 'q.cl.l_lead_idle'],
  [/^(.+) покинул клан\.$/, 'q.cl.l_leave'],
  [/^Заявка: (.+)\.$/, 'q.cl.l_app'],
  [/^(.+) исключён\.$/, 'q.cl.l_kick'],
  [/^(.+): (глава|заместитель|участник)\.$/, 'q.cl.l_role'],
  [/^(.+) внёс в казну (\d+) CROWN\.$/, 'q.cl.l_give'],
  [/^Благо «(\w+)» за (\d+) CROWN \(половина сгорела\)\.$/, 'q.cl.l_spend'],
  [/^Задание недели: «(.+)»\.$/, 'q.cl.l_pick'],
  [/^Задание недели «(.+)» выполнено\. Награда — (\d+) участникам\.$/, 'q.cl.l_done'],
  [/^Рейд на Сурмага: победа, бились (\d+)\.$/, 'q.cl.l_raid'],
  [/^«Знамя года» за сезон (\d+): место (\d+)\.$/, 'q.cl.l_year'],
  [/^«(.+)» \[(.+)\] одолели Сурмага \((\d+) в бою\)\.$/, 'q.cl.c_raid'],
  [/^Сезон (\d+): «(.+)» \[(.+)\] — (\d+) место\.$/, 'q.cl.c_year'],
];
const RU_ROLE: Record<string, string> = { 'глава': 'lead', 'заместитель': 'dep', 'участник': 'member' };
function qByTitle(c: ClanCtx, ru: string): string { const q = c.quests().find((x) => x.title === ru); return q ? c.title(q.id) : ru; }
function logLine(c: ClanCtx, text: string): string {
  const m0 = /^(\S+)\s(.+)$/u.exec(text);
  const emo = m0 && !/[\p{L}\p{N}«]/u.test(m0[1]!) ? m0[1]! + ' ' : '';
  const body = emo ? m0![2]! : text;
  for (const [re, key] of LOGP) {
    const m = re.exec(body); if (!m) continue;
    const a = m[1] ?? '', b = m[2] ?? '', d = m[3] ?? '', e = m[4] ?? '';
    let p: Record<string, string | number> = { a, b, n: d, p: e };
    if (key === 'q.cl.l_role') p = { a, b: roleName(RU_ROLE[b] || 'member') };
    else if (key === 'q.cl.l_spend') p = { a: tq('q.cl.p_' + a, a), b };
    else if (key === 'q.cl.l_pick' || key === 'q.cl.l_done') p = { a: qByTitle(c, a), b };
    else if (key === 'q.cl.c_year') p = { n: a, a: b, b: d, p: e };
    const s = t(key, p);
    return emo + (s !== key ? s : body);
  }
  return text;
}

// ───────── вид ─────────
function weekRows(c: ClanCtx, cl: ClanFull | QClanBrief): string {
  const objs = cl.week?.obj || [];
  if (!objs.length) return `<div class="kq-note">${esc(t('q.cl.week_none'))}</div>`;
  return objs.map((o) => {
    const pct = Math.min(100, (o.prog / Math.max(1, o.need)) * 100).toFixed(1);
    const val = `${fmtN(Math.min(o.prog, o.need))} / ${fmtN(o.need)}`;
    const mine = o.done ? '✅ ' + t('q.ui.done') : t('q.cl.mine', { n: fmtN(o.mine), m: fmtN(o.minEach) }) + (o.mine >= o.minEach ? ' ✅' : '');
    return `<div class="kq-c"><div class="kq-h"><span>${o.done ? '✅' : '🛡'}</span><b>${esc(c.title(o.q))}</b></div>`
      + `<div class="kq-d">${esc(tq('q.' + o.q + '.d', ''))}</div>`
      + `<div class="kq-o"><div class="kg-bar xp"><i style="width:${pct}%"></i><span>${val}</span></div></div>`
      + `<div class="kq-g">${esc(mine)}</div></div>`;
  }).join('');
}
function noClan(s: ClanState): string {
  const pr = s.prices?.create || { crownA: 5000, crown: 50 };
  let h = `<div class="kq-note">🛡 ${esc(t('q.cl.intro'))}</div>`;
  if (s.app) h += `<div class="kq-note">✉️ ${esc(t('q.cl.app_sent'))}</div>`;
  if (s.rejoin) h += `<div class="kq-note">⏳ ${esc(t('q.cl.rejoin', { t: dur(s.rejoin) }))}</div>`;
  h += `<div class="kq-sec">${esc(t('q.cl.join_h'))}</div>`
    + `<div class="kq-f"><input data-in="code" data-go="cl:code" maxlength="4" autocomplete="off" placeholder="${esc(t('q.cl.code_ph'))}" value="${esc(IN.code)}"><button type="button" class="on" data-a="cl:code">${esc(t('q.cl.join'))}</button></div>`
    + `<div class="kq-f"><input data-in="find" data-go="cl:find" maxlength="20" autocomplete="off" placeholder="${esc(t('q.cl.find_ph'))}" value="${esc(IN.find)}"><button type="button" data-a="cl:find">🔍 ${esc(t('q.cl.find'))}</button></div>`;
  if (LIST) {
    h += LIST.length ? LIST.map((r) => `<div class="kq-li"><span><b>[${esc(r.tag)}]</b> ${esc(r.name)} · 👥 ${r.n}/${r.max} · ⭐ ${r.pts} · ${esc(t(r.open ? 'q.cl.open' : 'q.cl.closed'))}</span>`
      + `<button type="button" class="kq-sm on" data-a="cl:join:${esc(r.id)}">${esc(t(r.open ? 'q.cl.join' : 'q.cl.apply'))}</button></div>`).join('')
      : `<div class="kq-note">${esc(t('q.cl.none_found'))}</div>`;
  }
  h += `<div class="kq-sec">${esc(t('q.cl.create_h'))}</div>`;
  if (mode !== 'create') h += `<div class="kg-hcmd"><button type="button" data-a="cl:mode:create">➕ ${esc(t('q.cl.create'))}</button></div>`;
  else {
    h += `<div class="kq-note">${esc(t('q.cl.create_need', { g: fmtN(pr.crownA), c: pr.crown }))}</div>`
      + (s.create ? `<div class="kq-note">⏳ ${esc(t('q.cl.create_wait', { t: dur(s.create) }))}</div>` : '')
      + `<div class="kq-f"><input data-in="name" maxlength="20" autocomplete="off" placeholder="${esc(t('q.cl.name_ph'))}" value="${esc(IN.name)}"></div>`
      + `<div class="kq-f"><input data-in="tag" maxlength="4" autocomplete="off" placeholder="${esc(t('q.cl.tag_ph'))}" value="${esc(IN.tag)}"></div>`
      + `<div class="kq-f"><button type="button" class="kq-sm${IN.open === '1' ? ' on' : ''}" data-a="cl:open:1">🔓 ${esc(t('q.cl.open'))}</button><button type="button" class="kq-sm${IN.open !== '1' ? ' on' : ''}" data-a="cl:open:0">🔒 ${esc(t('q.cl.closed'))}</button></div>`
      + `<div class="kq-f"><button type="button" class="kq-sm on" data-a="cl:create:crownA">${fmtN(pr.crownA)} 🪙</button><button type="button" class="kq-sm on" data-a="cl:create:crown">${pr.crown} CROWN</button><button type="button" class="kq-sm" data-a="cl:mode:">✕</button></div>`;
  }
  h += `<div class="kg-hcmd"><button type="button" data-a="cl:mode:top">🏆 ${esc(t('q.cl.top'))}</button></div>`;
  return h;
}
function perkRows(cl: ClanFull, prices: Record<string, number>): string {
  const pk = cl.perks || {};
  const now = Date.now();
  let h = '';
  const act: string[] = [];
  if (pk.banner && pk.banner > now) act.push('🏳 ' + t('q.cl.p_banner') + ' — ' + t('q.cl.until', { t: new Date(pk.banner).toLocaleDateString() }));
  if (pk.second && pk.second === cl.week?.k) act.push('📋 ' + t('q.cl.p_second'));
  if (pk.rally && pk.rally.until > now) act.push('⚓ ' + t('q.cl.p_rally') + ': ' + tq('q.pier.' + pk.rally.pier, pk.rally.pier) + ' · ' + dur((pk.rally.until - now) / 1000));
  if (pk.motto) act.push('📜 «' + pk.motto + '»');
  if (pk.hall) act.push('🏛 ' + t('q.cl.p_hall'));
  if (act.length) h += act.map((x) => `<div class="kq-note">${esc(x)}</div>`).join('');
  if (!isBoss(cl)) return h + `<div class="kq-note">${esc(t('q.cl.perks_boss'))}</div>`;
  for (const p of PERK_ORDER) {
    const price = prices[p]; if (!price) continue;
    if (p === 'hall' && pk.hall) continue;
    h += `<div class="kq-li"><span>${esc(t('q.cl.p_' + p))} — ${esc(t('q.cl.pd_' + p))}</span><button type="button" class="kq-sm${cl.treasury >= price ? ' on' : ''}" data-a="cl:spend:${p}">${price} 👑</button></div>`;
    if (p === 'rally' && mode === 'rally') h += `<div class="kq-f" style="flex-wrap:wrap">${PIERS.map((x) => `<button type="button" class="kq-sm" data-a="cl:rally:${x}">⚓ ${esc(tq('q.pier.' + x, x))}</button>`).join('')}</div>`;
    if (p === 'chronicle' && mode === 'motto') h += `<div class="kq-f"><input data-in="motto" data-go="cl:motto" maxlength="60" autocomplete="off" placeholder="${esc(t('q.cl.motto_ph'))}" value="${esc(IN.motto)}"><button type="button" class="on" data-a="cl:motto">✓</button></div>`;
  }
  return h;
}
function clanHome(c: ClanCtx, s: ClanState): string {
  const cl = s.clan!;
  const boss = isBoss(cl);
  let h = `<div class="kq-c"><div class="kq-h"><span>🛡</span><b>[${esc(cl.tag)}] ${esc(cl.name)}</b>${cl.yearBanner ? '<span>🏆</span>' : ''}</div>`
    + `<div class="kq-g">${esc(roleName(cl.role))} · 👥 ${cl.n}/${cl.max} · ${esc(t(cl.open ? 'q.cl.open' : 'q.cl.closed'))} · ⭐ ${cl.season?.pts ?? 0} · ${esc(t('q.cl.place', { n: cl.season?.place ?? '—' }))}</div></div>`;
  h += `<div class="kq-sec">📋 ${esc(t('q.cl.week_h'))}</div>` + weekRows(c, cl);
  const myId = tgId();
  const brief = c.brief();
  if (brief && !brief.ripe) h += `<div class="kq-note">⏳ ${esc(t('q.cl.ripe'))}</div>`;
  if (boss) {
    if (mode === 'pick') {
      const qs = c.quests().filter((q) => q.repeat === 'weekly');
      const second = cl.perks?.second === cl.week?.k;
      h += qs.map((q) => `<div class="kq-li"><span>${esc(c.title(q.id))}</span><button type="button" class="kq-sm on" data-a="cl:pick:${q.id}:1">${esc(t('q.cl.pick'))}</button>${second ? `<button type="button" class="kq-sm" data-a="cl:pick:${q.id}:2">+2</button>` : ''}</div>`).join('')
        + `<div class="kg-hcmd"><button type="button" data-a="cl:mode:">‹ ${esc(t('q.cl.back'))}</button></div>`;
    } else h += `<div class="kg-hcmd"><button type="button" data-a="cl:mode:pick">📋 ${esc(t('q.cl.pick_h'))}</button></div>`;
  }
  h += `<div class="kq-sec">👑 ${esc(t('q.cl.treasury', { n: fmtN(cl.treasury) }))}</div>`
    + `<div class="kq-note">${esc(t('q.cl.treasury_note'))}</div>`
    + `<div class="kq-f"><input data-in="give" data-go="cl:give" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="${esc(t('q.cl.give_ph'))}" value="${esc(IN.give)}"><button type="button" class="on" data-a="cl:give">${esc(t('q.cl.give'))}</button></div>`;
  const cr = crownShown(c);
  if (cr != null) h += `<div class="kq-note">${esc(t('q.cl.my_crown', { n: fmtN(cr) }))}</div>`;
  h += `<div class="kq-sec">✨ ${esc(t('q.cl.perks_h'))}</div>` + perkRows(cl, s.prices?.perks || {});
  h += `<div class="kq-sec">👥 ${esc(t('q.cl.members_h'))} · ${cl.n}/${cl.max}</div>`;
  const rank = (r: string): number => (r === 'lead' ? 0 : r === 'dep' ? 1 : 2);
  h += cl.members.slice().sort((a, b) => rank(a.role) - rank(b.role) || b.given - a.given).map((m) => {
    let acts = '';
    if (boss && m.id !== myId && m.id !== cl.lead) {
      if (cl.role === 'lead') acts += m.role === 'dep' ? `<button type="button" class="kq-sm" data-a="cl:role:${esc(m.id)}:member">•</button>` : `<button type="button" class="kq-sm" data-a="cl:role:${esc(m.id)}:dep">⭐</button>`;
      if (cl.role === 'lead') acts += `<button type="button" class="kq-sm" data-a="cl:role:${esc(m.id)}:lead">👑</button>`;
      if (cl.role === 'lead' || m.role === 'member') acts += `<button type="button" class="kq-sm warn" data-a="cl:kick:${esc(m.id)}">✕</button>`;
    }
    return `<div class="kq-li"><span>${roleIcon(m.role)} ${esc(m.name || m.id)} · ${fmtN(m.given)} 👑${m.ripe ? '' : ' · ⏳'}</span>${acts}</div>`;
  }).join('');
  if (boss && cl.apps && cl.apps.length) {
    h += `<div class="kq-sec">✉️ ${esc(t('q.cl.apps_h'))}</div>` + cl.apps.map((a) => `<div class="kq-li"><span>${esc(a.name || a.id)}</span><button type="button" class="kq-sm on" data-a="cl:acc:${esc(a.id)}">✓</button><button type="button" class="kq-sm warn" data-a="cl:dec:${esc(a.id)}">✕</button></div>`).join('');
  }
  if (cl.log && cl.log.length) h += `<div class="kq-sec">📖 ${esc(t('q.cl.log_h'))}</div>` + cl.log.slice(0, 10).map((l) => `<div class="kq-log">${esc(logLine(c, l.text))}</div>`).join('');
  h += `<div class="kg-hcmd"><button type="button" data-a="cl:mode:top">🏆 ${esc(t('q.cl.top'))}</button><button type="button" data-a="cl:leave">🚪 ${esc(t('q.cl.leave'))}</button></div>`;
  return h;
}
function topView(c: ClanCtx): string {
  if (!TOP) return `<div class="kq-note">${esc(t('q.ui.loading'))}</div>`;
  let h = `<div class="kq-sec">🏆 ${esc(t('q.cl.top_h', { n: TOP.season }))}</div>`;
  h += TOP.top.length ? TOP.top.map((r) => `<div class="kq-li"><span>${r.place}. <b>[${esc(r.tag)}]</b> ${esc(r.name)}${r.banner ? ' 🏆' : ''}</span><b>⭐ ${r.pts}</b></div>`).join('') : `<div class="kq-note">${esc(t('q.cl.top_none'))}</div>`;
  if (TOP.me) h += `<div class="kq-note">${esc(t('q.cl.my_place', { n: TOP.me.place, p: TOP.me.pts }))}</div>`;
  if (TOP.chron && TOP.chron.length) h += `<div class="kq-sec">📖 ${esc(t('q.cl.chron_h'))}</div>` + TOP.chron.slice(0, 12).map((l) => `<div class="kq-log">${esc(logLine(c, l.text))}</div>`).join('');
  h += `<div class="kg-hcmd"><button type="button" data-a="cl:mode:">‹ ${esc(t('q.cl.back'))}</button></div>`;
  return h;
}
/** HTML вкладки «Клан». */
export function clanTab(c: ClanCtx): string {
  const once = c.quests().filter((q) => q.repeat === 'once' && (c.stOf(q.id) === 'act' || c.stOf(q.id) === 'ready')).map((q) => c.card(q.id)).join('');
  if (mode === 'top') return topView(c);
  if (!CS) { clanLoad(c); return once + `<div class="kq-note">${esc(t('q.ui.loading'))}</div>`; }
  return once + (CS.clan ? clanHome(c, CS) : noClan(CS));
}

// ───────── действия ─────────
async function after(c: ClanCtx, r: Res | null, okMsg: string): Promise<boolean> {
  if (r && r.ok) {
    if (CS?.clan && typeof r.treasury === 'number') CS.clan.treasury = r.treasury;   // раунд 1: казна из ответа сразу, не ждём /clan/state (TEST-1 m2)
    if (okMsg) c.flash(okMsg); clanLoad(c, true); c.refreshQuests(); return true;
  }
  c.flash(errMsg(r)); c.rerender(); return false;
}
export function clanAct(c: ClanCtx, a: string, _root: HTMLElement): void {
  const [, op, x, y] = a.split(':');
  const run = async (): Promise<void> => {
    switch (op) {
      case 'mode': mode = mode === (x || '') ? '' : (x || ''); if (mode === 'top') { TOP = null; const r = await c.post<TopState>('/clan/top', {}); TOP = r && r.ok ? r : { ok: false, season: '—', top: [], me: null, chron: [] }; } c.rerender(); return;
      case 'back': mode = ''; c.rerender(); return;
      case 'open': IN.open = x === '1' ? '1' : '0'; c.rerender(); return;
      case 'find': { const r = await c.post<{ ok: boolean; clans: ClanRow[] }>('/clan/list', { q: IN.find.trim() }); LIST = r && r.ok ? r.clans || [] : []; if (!r) c.flash(errMsg(null)); c.rerender(); return; }
      case 'code': {
        const tag = IN.code.trim().toUpperCase();
        if (!/^[\p{L}\p{N}]{2,4}$/u.test(tag)) { c.flash('⚠️ ' + t('q.cl.e_bad_tag')); c.rerender(); return; }
        const r = await c.post<{ ok: boolean; clans: ClanRow[] }>('/clan/list', { q: tag });
        const hit = r && r.ok ? (r.clans || []).find((k) => k.tag.toUpperCase() === tag) : null;
        if (!hit) { c.flash('⚠️ ' + t(r ? 'q.cl.e_no_clan' : 'q.ui.net')); c.rerender(); return; }
        const j = await c.post<Res>('/clan/join', { cid: hit.id });
        await after(c, j, j && j.applied ? '✉️ ' + t('q.cl.app_sent') : '🛡 ' + t('q.cl.joined', { a: '[' + hit.tag + '] ' + hit.name }));
        return;
      }
      case 'join': {
        const row = LIST?.find((k) => k.id === x);
        const j = await c.post<Res>('/clan/join', { cid: x });
        if (await after(c, j, j && j.applied ? '✉️ ' + t('q.cl.app_sent') : '🛡 ' + t('q.cl.joined', { a: row ? '[' + row.tag + '] ' + row.name : '' }))) LIST = null;
        return;
      }
      case 'create': {
        const pay = x === 'crown' ? 'crown' : 'crownA', price = CS?.prices?.create?.[pay] ?? (pay === 'crownA' ? 5000 : 50);
        const name = IN.name.trim(), tag = IN.tag.trim().toUpperCase();
        if (Array.from(name).length < 3) { c.flash('⚠️ ' + t('q.cl.e_bad_name')); c.rerender(); return; }
        if (!/^[\p{L}\p{N}]{2,4}$/u.test(tag)) { c.flash('⚠️ ' + t('q.cl.e_bad_tag')); c.rerender(); return; }
        if (pay === 'crownA' && c.crownA() < price) { c.flash('⚠️ ' + t('q.cl.e_no_crown', { n: fmtN(price) })); c.rerender(); return; }
        if (pay === 'crown') { const cr = crownShown(c); if (cr != null && cr < price) { c.flash('⚠️ ' + t('q.cl.e_no_crown')); c.rerender(); return; } }
        const ok = 'create:' + pay + ':' + tag;
        const r = await c.post<Res>('/clan/create', { name, tag, open: IN.open === '1', pay, op: opFor(c, ok) }); opDone(ok, r);
        if (r && r.ok && r.crownA && !r.dup) c.spendCrown(r.crownA);   // за золото списывает клиент после ответа (CLANS §1)
        if (r && r.ok && !r.dup && pay === 'crown') { crownShown(c); crSpent += price; }   // раунд 2 (TEST-2 м2)
        if (await after(c, r, '🛡 ' + t('q.cl.created', { a: '[' + tag + '] ' + name }))) { mode = ''; IN.name = ''; IN.tag = ''; }
        return;
      }
      case 'give': {
        const n = Math.floor(Number(IN.give));
        if (!(n >= 1 && n <= 100)) { c.flash('⚠️ ' + t('q.cl.e_bad_amount')); c.rerender(); return; }
        const ok = 'give:' + n;
        const r = await c.post<Res>('/clan/give', { n, op: opFor(c, ok) }); opDone(ok, r);
        if (r && r.ok && !r.dup) { crownShown(c); crSpent += n; IN.give = ''; }   // раунд 2 (TEST-2 м2): число CROWN и поле — сразу
        await after(c, r, '👑 ' + t('q.cl.given', { n }));
        return;
      }
      case 'spend': {
        if (x === 'rally') { mode = mode === 'rally' ? '' : 'rally'; c.rerender(); return; }
        if (x === 'chronicle') { mode = mode === 'motto' ? '' : 'motto'; c.rerender(); return; }
        if (!arm('spend:' + x, c)) return;
        const ok = 'spend:' + x;
        const r = await c.post<Res>('/clan/spend', { perk: x, op: opFor(c, ok) }); opDone(ok, r);
        await after(c, r, '✨ ' + t('q.cl.bought', { a: t('q.cl.p_' + x) }));
        return;
      }
      case 'rally': { if (!arm('rally:' + x, c)) return; const ok = 'rally:' + x; const r = await c.post<Res>('/clan/spend', { perk: 'rally', pier: x, op: opFor(c, ok) }); opDone(ok, r); if (await after(c, r, '⚓ ' + t('q.cl.bought', { a: t('q.cl.p_rally') }))) mode = ''; return; }
      case 'motto': {
        const text = IN.motto.trim(); if (!text) return;
        if (!arm('motto', c)) return;
        const ok = 'motto:' + text;
        const r = await c.post<Res>('/clan/spend', { perk: 'chronicle', text, op: opFor(c, ok) }); opDone(ok, r);
        if (await after(c, r, '📜 ' + t('q.cl.bought', { a: t('q.cl.p_chronicle') }))) { mode = ''; IN.motto = ''; }
        return;
      }
      case 'pick': { const r = await c.post<Res>('/clan/pick', { obj: x, slot: y === '2' ? 2 : 1 }); if (await after(c, r, '📋 ' + t('q.cl.picked', { a: c.title(x || '') }))) mode = ''; return; }
      case 'role': {
        if (y === 'lead' && !arm('lead:' + x, c)) return;
        const r = await c.post<Res>('/clan/role', { id: x, role: y });
        await after(c, r, '🎖 ' + t('q.cl.role_ok'));
        return;
      }
      case 'kick': { if (!arm('kick:' + x, c)) return; const r = await c.post<Res>('/clan/kick', { id: x }); await after(c, r, '🚫 ' + t('q.cl.kicked')); return; }
      case 'acc': { const r = await c.post<Res>('/clan/accept', { id: x }); await after(c, r, '✓ ' + t('q.cl.accepted')); return; }
      case 'dec': { const r = await c.post<Res>('/clan/accept', { id: x, no: 1 }); await after(c, r, ''); return; }
      case 'leave': { if (!arm('leave', c)) return; const r = await c.post<Res>('/clan/leave', {}); await after(c, r, '🚪 ' + t(r && r.dissolved ? 'q.cl.dissolved' : 'q.cl.left_ok')); return; }
      default: return;
    }
  };
  void run();
}

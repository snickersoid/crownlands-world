// REF-TAB 09.11.2026 (Джарвис): вкладка «Рефералы» в Оружейной (shop-grades-ui.ts) — Олег: «убери список рефералов из низа магазина,
// сделай отдельную вкладку: кто сколько принёс игроку». Ссылка для приглашения, итог сверху, список приглашённых (имя, с какого дня в игре,
// активен ли) и сколько каждый принёс: сервер mp-server/crown-econ.mjs op 'refs' (учёт rf.ik по другу: выводимые / игровые / сверх
// дневного лимита; прошлое — из журнала crown-ledger.jsonl), плюс награды за паки пресейла — /lands/api/refs бота 46 (на кошелёк).
// Видна всем, и пока магазин закрыт (это не покупка). Нажатия — делегат tapDeleg витрины (data-a="rf…"), прокрутка списка не жмёт.
import { t } from './i18n';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GS = Record<string, any>;
export type RefHost = {
  /** POST /kingdoms/crown { op } (game.ts ceCall). */
  ce: (op: string) => Promise<GS | null>;
  toast: (s: string) => void;
  render: () => void;
  copy: (s: string) => void;
};
const R = { d: null as GS | null, pk: null as GS | null, err: '', at: 0, busy: false };
let H: RefHost | null = null;
const DAY = 86400000;

const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]!);
/** Центы CROWN → «1 234.5». */
const fmtC = (cents: number): string => {
  const s = ((Number(cents) || 0) / 100).toFixed(2), [a, b] = s.split('.');
  return a!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (b && b !== '00' ? '.' + b.replace(/0+$/, '') : '');
};
const dt = (ms: number): string => {
  if (!ms) return '—';
  const d = new Date(ms), p = (n: number): string => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`;
};
type TgW = { Telegram?: { WebApp?: { initData?: string; initDataUnsafe?: { user?: { id?: number } }; openTelegramLink?: (u: string) => void } } };
const tgw = (): NonNullable<TgW['Telegram']>['WebApp'] => (window as unknown as TgW).Telegram?.WebApp;
const link = (): string => {
  if (R.d?.link) return String(R.d.link);
  const id = tgw()?.initDataUnsafe?.user?.id;
  return id ? 'https://t.me/NewCrownLandsBot?start=ref_' + id : 'https://t.me/NewCrownLandsBot';
};

/** Награды за паки пресейла (бот 46, тот же домен): { ok, pct, list: [{ name, at, packs[], reward }] }. Нет связи — null. */
async function packs(): Promise<GS | null> {
  const initData = String(tgw()?.initData || '');
  if (!initData) return null;
  try {
    const r = await fetch('/lands/api/refs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData }) });
    if (!r.ok) return null;
    const d = await r.json();
    return d?.ok && Array.isArray(d.list) ? d : null;
  } catch { return null; }
}
async function load(): Promise<void> {
  if (!H || R.busy) return;
  R.busy = true;
  try {
    const [a, b] = await Promise.all([H.ce('refs').catch(() => null), packs()]);
    if (a?.ok) { R.d = a; R.err = ''; } else if (!R.d) R.err = t('sg.rf_err');
    if (b || !R.pk) R.pk = b;
    R.at = Date.now();
  } finally { R.busy = false; H?.render(); }
}
export function refsEnter(h: RefHost): void {
  H = h;
  if (!R.d || Date.now() - R.at > 20000) void load();
}

const pkTotal = (): number => (R.pk ? (R.pk.list as GS[]).reduce((s, x) => s + (Number(x.reward) || 0), 0) : 0);
function row(x: GS): string {
  const now = Date.now();
  const [cls, st] = x.s && now - x.s < 3 * DAY ? ['on', t('sg.rf_on')] : x.s ? ['', t('sg.rf_seen', { d: dt(x.s) })] : ['off', t('sg.rf_never')];
  const parts = [x.e ? '💎 ' + fmtC(x.e) : '', x.c ? '🎮 ' + fmtC(x.c) : '', x.o ? '⛔ ' + fmtC(x.o) : '', x.i ? '🏝 ' + fmtC(x.i) : ''].filter(Boolean).join(' · ');
  return `<div class="rf-row"><div class="rf-nm"><b>${esc(x.n || t('sg.rf_anon', { h: x.h }))}</b><span>${esc(x.j ? t('sg.rf_came', { d: dt(x.j) }) : t('sg.rf_nojoin'))}</span></div>` +
    `<div class="rf-st ${cls}">${cls === 'on' ? '● ' : ''}${esc(st)}</div>` +
    `<div class="rf-am"><b>${x.t ? '+' + fmtC(x.t) : '0'}</b><span>${parts || '&nbsp;'}</span></div></div>`;
}
function detHtml(): string {
  const d = R.d || {}, sum = d.sum || { e: 0, c: 0, o: 0 }, L = link();
  let h = `<div class="sg-sec">${esc(t('sg.rf_link'))}</div><div class="rf-link">${esc(L)}</div>` +
    `<div class="sg-btns"><button class="sg-b1 sm" data-a="rfcp">📋 ${esc(t('sg.rf_copy'))}</button><button class="sg-b2 sm" data-a="rfsh">📤 ${esc(t('sg.rf_share'))}</button></div>`;
  const pk = R.pk ? `<b>+${fmtC(Math.round(pkTotal() * 100))}</b>` : `<b class="rf-na">${esc(t('sg.rf_k_pna'))}</b>`;
  h += `<div class="sg-sec">${esc(t('sg.rf_kinds'))}</div>` +
    `<div class="rf-k"><span>💎 ${esc(t('sg.rf_k_e'))}</span><b>+${fmtC(sum.e)}</b></div>` +
    `<div class="rf-k"><span>🎮 ${esc(t('sg.rf_k_c'))}</span><b>+${fmtC(sum.c)}</b></div>` +
    (sum.o ? `<div class="rf-k"><span>⛔ ${esc(t('sg.rf_k_o'))}</span><b>${fmtC(sum.o)}</b></div>` : '') +
    (sum.i ? `<div class="rf-k"><span>🏝 ${esc(t('sg.rf_k_i'))}</span><b>${fmtC(sum.i)}</b></div>` : '') +
    `<div class="rf-k"><span>🎁 ${esc(t('sg.rf_k_p'))}</span>${pk}</div>`;
  if (d.ok) {
    if (!d.on) h += `<div class="sg-note">⏸ ${esc(t('sg.rf_off'))}</div>`;
    h += `<div class="sg-note">${esc(t('sg.rf_rule', { pct: Math.round((Number(d.pct) || 0) * 100), cap: fmtC(d.cap), today: fmtC(d.today) }))}</div>`;
    if (d.since) h += `<div class="sg-note">${esc(t('sg.rf_since', { d: dt(d.since) }))}</div>`;
  }
  const bought = R.pk ? (R.pk.list as GS[]).filter((x) => Array.isArray(x.packs) && x.packs.length) : [];
  if (R.pk) {
    h += `<div class="sg-sec">${esc(t('sg.rf_packs'))}</div>`;
    h += bought.length
      ? bought.slice(0, 40).map((x) => `<div class="rf-k"><span>${esc(x.name || '—')} · ${dt(Number(x.at) || 0)} · 🎁×${x.packs.length}</span><b>+${fmtC(Math.round((Number(x.reward) || 0) * 100))}</b></div>`).join('')
      : `<div class="sg-note">${esc(t('sg.rf_packs_none'))}</div>`;
  }
  return h;
}
export function refsHtml(): string {
  injectCss();
  if (!R.d && !R.err) return `<div class="sg-empty">${esc(t('sg.rf_loading'))}</div>`;
  if (!R.d) return `<div class="sg-empty" data-a="rfrl">${esc(R.err)}</div>`;
  const d = R.d, sum = d.sum || { e: 0, c: 0 }, list: GS[] = d.list || [];
  const total = (Number(sum.e) || 0) + (Number(sum.c) || 0) + Math.round(pkTotal() * 100);
  const top = `<div class="rf-top"><span class="rf-lbl">${esc(t('sg.rf_total'))}:</span><span class="rf-big">${fmtC(total)} CROWN</span>` +
    `<span class="rf-cnt">${esc(t('sg.rf_cnt', { n: d.all || 0, a: d.act || 0, p: d.payers || 0 }))}</span></div>`;
  const body = list.length
    ? `<div class="rf-hd"><span>${esc(t('sg.rf_h_who'))}</span><span>${esc(t('sg.rf_h_st'))}</span><span>${esc(t('sg.rf_h_sum'))}</span></div>` +
      `<div class="sg-list rf-list">${list.map(row).join('')}${(d.all || 0) > list.length ? `<div class="sg-note">${esc(t('sg.rf_more', { n: d.all - list.length }))}</div>` : ''}` +
      `<div class="sg-note">${esc(t('sg.rf_legend') + (sum.i ? ' · 🏝 ' + t('sg.rf_k_i') : ''))}</div></div>`
    : `<div class="rf-none">👥 ${esc(t('sg.rf_none'))}</div>`;
  return `<div class="sg-mid">${top}${body}</div><div class="sg-det">${detHtml()}</div>`;
}

export async function refsAct(k: string, _v: string): Promise<void> {
  const L = link();
  if (k === 'rfcp') { H?.copy(L); H?.toast('✓ ' + t('sg.rf_copied')); return; }
  if (k === 'rfsh') {
    const url = 'https://t.me/share/url?url=' + encodeURIComponent(L) + '&text=' + encodeURIComponent(t('sg.rf_share_txt'));
    const tg = tgw();
    try { if (tg?.openTelegramLink) tg.openTelegramLink(url); else window.open(url, '_blank'); } catch { /* */ }
    return;
  }
  if (k === 'rfrl') { R.err = ''; H?.render(); await load(); }
}

const REF_CSS = `
.rf-top{flex:none;display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 10px;padding:4px 8px;border:1px solid rgba(201,162,74,.5);border-radius:7px;background:rgba(0,0,0,.28)}
.rf-lbl{font-size:11px;color:#cdbb94}
.rf-big{font:19px 'Forum',Georgia,serif;color:#f4dc92}
.rf-cnt{font-size:10.5px;color:#9c8b6a;margin-left:auto}
.rf-hd,.rf-row{display:grid;grid-template-columns:minmax(0,1fr) 92px 172px;gap:6px;align-items:center}
.rf-hd{flex:none;font-size:9.5px;color:#9c8b6a;padding:2px 7px 0}
.rf-hd span:last-child{text-align:right}
.rf-list{display:flex;flex-direction:column;gap:3px;min-height:0}
.rf-row{flex:none;padding:4px 7px;border:1px solid rgba(201,162,74,.28);border-radius:6px;background:rgba(0,0,0,.22)}
.rf-nm{min-width:0;display:flex;flex-direction:column}
.rf-nm b{color:#fff6dc;font-size:12px;font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rf-nm span,.rf-am span{font-size:9.5px;color:#9c8b6a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rf-st{font-size:10px;color:#cdbb94}.rf-st.on{color:#9fd46a}.rf-st.off{color:#7d6f55}
.rf-am{min-width:0;text-align:right;display:flex;flex-direction:column}
.rf-am b{color:#f4dc92;font-weight:400;font-size:12.5px}
.rf-link{font-size:11px;color:#fff6dc;padding:4px 6px;border:1px dashed #c9a24a;border-radius:6px;user-select:text;-webkit-user-select:text;word-break:break-all}
.rf-k{display:flex;justify-content:space-between;gap:6px;font-size:10.5px;padding:2px 0;border-bottom:1px dotted rgba(201,162,74,.25)}
.rf-k span{min-width:0}.rf-k b{color:#f4dc92;font-weight:400;white-space:nowrap}.rf-k b.rf-na{color:#7d6f55}
.rf-none{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;padding:14px 18px;color:#e0bd62;font:14px 'Forum',Georgia,serif}
`;
function injectCss(): void {
  if (document.getElementById('rf-ui-css')) return;
  const st = document.createElement('style'); st.id = 'rf-ui-css'; st.textContent = REF_CSS; document.head.appendChild(st);
}
// Для роботов песочницы
(window as unknown as { __refsTab?: unknown }).__refsTab = { state: () => R, load: () => load() };

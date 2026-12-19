// LAND-SHOP 09.11.2026 (Джарвис): вкладка «Земля» в Оружейной (shop-grades-ui.ts) — владения Новых Земель за CROWN игрового счёта,
// TON (TonConnect, счёт на сервере пресейла 46) и голду Crownville 1.0 по ценам пресейла. Цены, статус и проверки — только сервер
// (mp-server/sg-land.mjs → API 46); клиент показывает и просит подтверждение с суммой. Стиль и нажатия — как у витрины грейдов
// (делегат tapDeleg в shop-grades-ui.ts: срабатывание на отпускании без сдвига, прокрутка не жмёт кнопки).
import { t } from './i18n';
import { loadTc } from './ce-deposit';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GS = Record<string, any>;
export type LandHost = {
  post: (body: Record<string, unknown>) => Promise<GS>;
  toast: (s: string) => void;
  render: () => void;
  ask: (txt: string, ok: string, run: () => Promise<void>) => void;
  /** Счёт CROWN в реальных центах (как цены 46). */
  balance: () => number;
  crown: () => boolean;
  sync?: (cb: () => void) => void;
};
const L = { d: null as GS | null, sel: -1, flt: 'all', busy: false, err: '', poll: null as ReturnType<typeof setInterval> | null, at: 0, msg: '' };
let H: LandHost | null = null;

const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]!);
const fmtN = (v: number, d = 0): string => {
  const s = (Number(v) || 0).toFixed(d), [a, b] = s.split('.');
  return a!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (b && !/^0+$/.test(b) ? '.' + b.replace(/0+$/, '') : '');
};
const crownTxt = (n: number): string => `${fmtN(n)} CROWN`;
const tonTxt = (n: number): string => `${fmtN(n, 2)} TON`;
const goldTxt = (n: number): string => `${fmtN(n / 1e6)} M`;
const REG_C: Record<string, string> = { kryazh: '#c98d4a', niva: '#d8c25a', bor: '#6fae5a' };
const dom = (id: number): GS | null => (L.d?.domains || []).find((x: GS) => x.id === id) || null;
const nonce = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function errTxt(r: GS | null): string {
  const e = String(r?.error || 'error');
  const a = { need: r?.need != null ? crownTxt(Number(r.need) / 100) : '', have: r?.have != null ? goldTxt(Number(r.have)) : '', crown: r?.crown != null ? fmtN(Number(r.crown)) : '' };
  for (const k of ['sg.land_err_' + e, 'sg.err_' + e]) { const s = t(k, a); if (s !== k) return s; }
  return t('sg.land_err_other', { e });
}

async function load(force = false): Promise<void> {
  if (!H || (L.busy && !force)) return;
  try {
    const r = await H.post({ op: 'land_list' });
    if (r?.ok && r.land) {
      const had = L.d?.ord as GS | null | undefined;
      L.d = r.land; L.err = ''; L.at = Date.now(); if (L.sel < 0 || !dom(L.sel)) L.sel = pickSel();
      if (had && !r.land.ord) {   // счёт TON закрыт (вебхук 46 мог прийти раньше опроса)
        L.msg = '';
        const got = had.kind === 'castle' ? !!r.land.myCastle : Number(r.land.my) === Number(had.domain);
        if (got) H?.toast('🏰 ' + t('sg.land_ord_paid'));
      }
      if (!r.land.ord && !r.land.pend) L.msg = '';
    }
    else L.err = errTxt(r);
  } catch { L.err = t('sg.ui_net'); }
  H?.render(); armPoll();
}
function pickSel(): number {
  const ds: GS[] = L.d?.domains || [];
  const my = ds.find((x) => x.mine && x.st === 'sold'); if (my) return my.id;
  const o = L.d?.ord; if (o && dom(Number(o.domain))) return Number(o.domain);
  return (ds.find((x) => x.st === 'free') || ds[0] || { id: -1 }).id;
}
/** Опрос, пока висит счёт TON или подтверждение CROWN: раз в 10 с land_check, затем список. */
function armPoll(): void {
  const need = !!(L.d && (L.d.ord || L.d.pend));
  if (need && !L.poll) L.poll = setInterval(() => { void check(false); }, 10000);
  if (!need && L.poll) { clearInterval(L.poll); L.poll = null; }
}
async function check(manual: boolean): Promise<void> {
  if (!H) return;
  try {
    const r = await H.post({ op: 'land_check' });
    const st = r?.order?.status;
    if (r?.ok && st === 'paid') L.msg = '';   // весть «оплата получена» — в load() по закрытию счёта
    else if (r?.ok && st === 'expired') { H.toast('⌛ ' + t('sg.land_ord_exp')); L.msg = ''; }
    else if (!r?.ok && manual) H.toast('⚠️ ' + errTxt(r));
    else if (manual) H.toast('⏳ ' + t('sg.land_ord_wait'));
  } catch { if (manual) H.toast('⚠️ ' + t('sg.ui_net')); }
  await load(true);
}

export function landEnter(h: LandHost): void {
  H = h;
  if (!L.d || Date.now() - L.at > 10000) void load(); else armPoll();
}
export function landLeave(): void { if (L.poll) { clearInterval(L.poll); L.poll = null; } }

// ── вёрстка ──
function card(x: GS): string {
  const st = x.mine && x.st === 'sold' ? `<em class="sg-eqd">✓ ${esc(t('sg.land_st_mine'))}</em>`
    : x.st === 'free' ? `<em class="sg-pr">${esc(crownTxt(x.crown))}</em>`
    : x.st === 'held' ? `<em class="sg-own">${esc(t(x.mine ? 'sg.land_st_myheld' : 'sg.land_st_held'))}</em>`
    : `<em class="sg-own">${esc(t('sg.land_st_sold', { who: x.owner || '—' }))}</em>`;
  return `<div class="sg-card ld-c${x.id === L.sel ? ' sel' : ''}${x.st === 'free' || x.mine ? '' : ' off'}" data-a="ldsel:${x.id}" style="--gc:${REG_C[x.region] || '#9aa3ad'}">` +
    `<div class="sg-ci"><div class="sg-cn"><b>${x.castle ? '🏰' : '⛳'}</b>${esc(x.name)}</div>` +
    `<div class="sg-ck">${esc(t('sg.land_r_' + x.region))} · ${esc(t('sg.land_yards', { n: x.n }))}${x.coast ? ' · 🌊' : ''}${x.tier === 1 ? ' · ⛏' : ''}</div>${st}</div></div>`;
}
function priceRows(p: GS): string {
  const row = (ic: string, k: string, v: string): string => `<div class="ld-pr"><span>${ic} ${esc(t(k))}</span><b>${esc(v)}</b></div>`;
  return row('👑', 'sg.land_cur_crown', p.crown > 0 ? '≈ ' + crownTxt(p.crown) : '—') + row('💎', 'sg.land_cur_ton', tonTxt(p.ton)) + row('🪙', 'sg.land_cur_gold1', goldTxt(p.gold));
}
function payBtns(kind: 'land' | 'castle', p: GS): string {
  const d = L.d!; const a = kind === 'land' ? 'ldbuy' : 'ldcas';
  return `<button class="sg-b1" data-a="${a}:crown"${p.crown > 0 ? '' : ' disabled'}>👑 ${esc(t('sg.land_pay_crown'))} · ${esc(crownTxt(p.crown))}</button>` +
    `<button class="sg-b2" data-a="${d.tonOk ? a + ':ton' : 'nop'}"${d.tonOk ? '' : ' disabled'}>💎 ${esc(t('sg.land_pay_ton'))} · ${esc(tonTxt(p.ton))}</button>` +
    `<button class="sg-b2" data-a="${d.goldOk ? a + ':gold1' : 'nop'}"${d.goldOk ? '' : ' disabled'}>🪙 ${esc(t('sg.land_pay_gold1'))} · ${esc(goldTxt(p.gold))}</button>`;
}
function ordHtml(): string {
  const o = L.d?.ord; if (!o) return '';
  const x = dom(Number(o.domain)), what = o.kind === 'castle' ? t('sg.land_what_castle', { name: x?.name || '' }) : t('sg.land_what_land', { name: x?.name || '' });
  const man = o.wallet ? `<div class="sg-note ld-sel">${esc(t('sg.land_ord_manual', { addr: o.wallet, amount: fmtN(o.amount, 2), comment: o.comment || '' }))}</div>` : '';
  return `<div class="ld-ord"><div class="ld-ot">💎 ${esc(t('sg.land_ord', { amount: fmtN(o.amount, 2), what }))}</div>${L.msg ? `<div class="sg-note">${esc(L.msg)}</div>` : ''}${man}` +
    `<div class="sg-btns"><button class="sg-b2 sm" data-a="ldpay">${esc(t('sg.land_ord_pay'))}</button><button class="sg-b2 sm" data-a="ldchk">${esc(t('sg.land_ord_check'))}</button><button class="sg-b2 sm" data-a="ldfgt">✕ ${esc(t('sg.land_ord_forget'))}</button></div></div>`;
}
function detHtml(): string {
  const d = L.d!, x = dom(L.sel); if (!x) return `<div class="sg-note">${esc(t('sg.land_pick'))}</div>`;
  const myId = Number(d.my), haveOther = myId >= 0 && myId !== x.id;
  const sub = `${esc(t('sg.land_r_' + x.region))} · ${esc(t('sg.land_tier_' + x.tier))}`;
  const facts = `<div class="ld-facts"><span>🏘 ${esc(t('sg.land_yards', { n: x.n }))}</span><span>${x.coast ? '🌊 ' + esc(t('sg.land_sea')) : '⛰ ' + esc(t('sg.land_nosea'))}</span>` +
    `<span>${x.tier === 1 ? '⛏ ' + esc(t('sg.land_dep')) : '🪨 ' + esc(t('sg.land_nodep'))}</span></div>`;
  let st = '', b = '';
  if (x.mine && x.st === 'sold') {
    st = `<div class="ld-st ok">✓ ${esc(t('sg.land_st_mine'))}</div>`;
    if (d.myCastle || x.castle) b = `<div class="ld-st ok">🏰 ${esc(t('sg.land_castle_have'))}</div>`;
    else if (d.castlePending) b = `<div class="sg-paused">⏳ ${esc(t('sg.land_castle_pending'))}</div>`;
    else if (!d.open) b = `<div class="sg-paused">${esc(t(d.stop ? 'sg.err_shop_stop' : 'sg.land_off'))}</div>`;
    else if (d.castle) b = `<div class="sg-sec">${esc(t('sg.land_castle_buy'))}</div>${priceRows(d.castle)}<div class="sg-btns">${payBtns('castle', d.castle)}</div>`;
  } else if (x.st === 'sold') st = `<div class="ld-st">${esc(t('sg.land_st_sold', { who: x.owner || '—' }))}</div>`;
  else if (x.st === 'held' && !x.mine) st = `<div class="ld-st">${esc(t('sg.land_st_held'))}</div>`;
  else {
    st = `<div class="ld-st free">${esc(t(x.st === 'held' ? 'sg.land_st_myheld' : 'sg.land_st_free'))}</div>`;
    if (!d.open) b = `<div class="sg-paused">${esc(t(d.stop ? 'sg.err_shop_stop' : 'sg.land_off'))}</div>`;
    else if (haveOther) b = `<div class="sg-paused">${esc(t('sg.land_have_other', { name: dom(myId)?.name || '' }))}</div>`;
    else if (d.pend) b = `<div class="sg-paused">⏳ ${esc(t('sg.land_err_land_wait'))}</div>`;
    else b = `<div class="sg-btns">${payBtns('land', x)}</div><div class="sg-note">${esc(t('sg.land_one'))}</div>`;
  }
  const rate = d.rate ? `<div class="sg-note">${esc(t('sg.land_rate', { rate: fmtN(d.rate, 1) }))}</div>` : '';
  return `<div class="sg-dh"><div style="min-width:0"><div class="sg-dn">${x.castle ? '🏰 ' : ''}${esc(x.name)}</div><div class="sg-dsub">${sub}</div></div></div>` +
    facts + st + (x.mine && x.st === 'sold' ? '' : `<div class="ld-prs">${priceRows(x)}</div>`) + b + ordHtml() + rate;
}
export function landHtml(): string {
  injectCss();
  if (!L.d) return `<div class="sg-empty">${esc(L.err || t('sg.land_loading'))}</div>`;
  if (!L.d.on) return `<div class="sg-empty">${esc(t('sg.land_off'))}</div>`;
  const ds: GS[] = (L.d.domains || []).filter((x: GS) => L.flt === 'all' ? true : L.flt === 'free' ? x.st === 'free' : x.region === L.flt);
  const nFree = (L.d.domains || []).filter((x: GS) => x.st === 'free').length;
  const flt = ['all', 'free', 'kryazh', 'niva', 'bor'].map((k) => `<button data-a="ldflt:${k}" class="${L.flt === k ? 'on' : ''}">${esc(k === 'all' ? t('sg.land_all') : k === 'free' ? t('sg.land_free') + ' · ' + nFree : t('sg.land_r_' + k))}</button>`).join('');
  // класс ld-say: замена слов «голда/золото» → CROWN (crown-econ.ts, CE_WORD_RX) пропускает [class*="say"] — здесь «голда Crownville 1.0» — настоящая голда 1.0
  return `<div class="sg-mid ld-say"><div class="sg-flt ld-flt">${flt}</div>${L.err ? `<div class="sg-note">⚠️ ${esc(L.err)}</div>` : ''}` +
    `<div class="sg-grid ld-grid">${ds.map(card).join('') || `<div class="sg-note">—</div>`}</div></div><div class="sg-det ld-say">${detHtml()}</div>`;
}

// ── действия ──
async function post(body: Record<string, unknown>): Promise<GS | null> {
  if (!H || L.busy) return null;
  L.busy = true; H.render();
  try {
    const r = await H.post(body);
    if (!r?.ok) {
      if (r?.error === 'land_wait') { H.toast('⏳ ' + errTxt(r)); return null; }
      H.toast('⚠️ ' + errTxt(r)); return null;
    }
    return r;
  } catch { H.toast('⚠️ ' + t('sg.ui_net')); return null; } finally {
    L.busy = false;
    if (H?.sync && H.crown()) H.sync(() => H?.render());
    await load(true);
  }
}
/** TonConnect: подключить кошелёк (если ещё нет) и вернуть адрес; null — не вышло. */
async function walletAddr(tc: GS): Promise<string | null> {
  const a = (): string | null => (tc?.wallet?.account?.address ? String(tc.wallet.account.address) : null);
  if (a()) return a();
  H?.toast('💎 ' + t('sg.land_wallet'));
  try { await tc.openModal(); } catch { return null; }
  for (let i = 0; i < 240 && !a(); i++) await new Promise((r) => setTimeout(r, 500));   // до 2 мин на выбор кошелька
  return a();
}
async function payTon(kind: 'land' | 'castle', domId: number): Promise<void> {
  let tc: GS | null = null, wallet: string | null = null;
  try { const t0: GS = await loadTc(); tc = t0; wallet = await walletAddr(t0); } catch { tc = null; }
  const r = await post({ op: kind === 'land' ? 'land_buy' : 'land_castle', cur: 'ton', ...(kind === 'land' ? { domain: domId } : {}), ...(wallet ? { wallet } : {}) });
  if (!r) return;
  if (!tc || !wallet || !r.tx) { L.msg = t('sg.land_wallet_fail'); H?.render(); return; }
  await sendTx(tc as GS, r.tx);
}
async function sendTx(tc: GS, tx: GS): Promise<void> {
  try {
    L.msg = t('sg.land_ord_confirm'); H?.render();
    await tc.sendTransaction(tx);
    L.msg = t('sg.land_ord_sent'); H?.toast('💎 ' + L.msg);
  } catch (e) {
    const m = String((e as GS)?.message || e);
    L.msg = /reject|declin|cancel|user/i.test(m) ? t('sg.land_cancelled') : t('sg.land_wallet_fail');
    H?.toast('⚠️ ' + L.msg);
  }
  H?.render(); armPoll();
}
function ask(kind: 'land' | 'castle', cur: string): void {
  if (!H || !L.d) return;
  const x = kind === 'land' ? dom(L.sel) : dom(Number(L.d.my)); if (!x) return;
  const p: GS = kind === 'land' ? x : L.d.castle; if (!p) return;
  const what = kind === 'castle' ? t('sg.land_what_castle', { name: x.name }) : t('sg.land_what_land', { name: x.name });
  if (cur === 'crown') {
    const need = Math.round(Number(p.crown) * 100);
    if (H.crown() && H.balance() < need) { H.toast('⚠️ ' + t('sg.land_err_no_crown', { need: crownTxt(p.crown) })); return; }
    H.ask(esc(t('sg.land_conf_crown', { what, price: fmtN(p.crown) })), t('sg.ui_buy'), async () => {
      const r = await post({ op: kind === 'land' ? 'land_buy' : 'land_castle', cur: 'crown', crown: p.crown, nonce: nonce(), ...(kind === 'land' ? { domain: x.id } : {}) });
      if (r) H?.toast('🏰 ' + t('sg.land_done', { what }));
    });
  } else if (cur === 'gold1') {
    H.ask(`<span class="ld-say">${esc(t('sg.land_conf_gold', { what, price: goldTxt(p.gold) }))}</span>`, t('sg.ui_buy'), async () => {
      const r = await post({ op: kind === 'land' ? 'land_buy' : 'land_castle', cur: 'gold1', ...(kind === 'land' ? { domain: x.id } : {}) });
      if (r) H?.toast('🏰 ' + t('sg.land_done', { what }));
    });
  } else if (cur === 'ton') {
    H.ask(esc(t('sg.land_conf_ton', { what, price: fmtN(p.ton, 2) })), t('sg.ui_buy'), () => payTon(kind, x.id));
  }
}
/** Действия вкладки (data-a="ld…"). */
export async function landAct(k: string, v: string): Promise<void> {
  if (!H) return;
  switch (k) {
    case 'ldsel': L.sel = Number(v); H.render(); return;
    case 'ldflt': L.flt = v; H.render(); return;
    case 'ldbuy': ask('land', v); return;
    case 'ldcas': ask('castle', v); return;
    case 'ldchk': await check(true); return;
    case 'ldfgt': L.msg = ''; await post({ op: 'land_forget' }); return;
    case 'ldpay': {   // повторить оплату висящего счёта: новый tx для того же счёта
      const o = L.d?.ord; if (!o) return;
      if (o.kind === 'castle') await payTon('castle', -1); else await payTon('land', Number(o.domain));
      return;
    }
    default:
  }
}

const LAND_CSS = `
.ld-flt{gap:4px;flex-wrap:wrap}
.ld-flt button{padding:3px 10px;border-radius:6px;border:1px solid rgba(201,162,74,.4);background:rgba(0,0,0,.3);color:#e0bd62;font-size:11px;white-space:nowrap}
.ld-flt button.on{background:rgba(244,220,146,.16);border-color:#f4dc92;color:#f4dc92}
.ld-grid{grid-template-columns:repeat(auto-fill,minmax(168px,1fr))}
.ld-c{min-height:54px;padding-right:8px}
.ld-c .sg-cn b{font-size:13px}
.ld-facts{display:flex;flex-wrap:wrap;gap:3px 8px;font-size:10.5px;color:#fff6dc;margin:2px 0 4px}
.ld-st{font-size:11.5px;color:#e0bd62;margin:3px 0}.ld-st.ok{color:#9fd46a}.ld-st.free{color:#f4dc92}
.ld-prs{margin:3px 0}
.ld-pr{display:flex;justify-content:space-between;gap:6px;font-size:10.5px;padding:2px 0;border-bottom:1px dotted rgba(201,162,74,.25)}
.ld-pr b{color:#f4dc92;font-weight:400;white-space:nowrap}
.ld-ord{margin-top:6px;padding:5px 6px;border:1px dashed #ffd84a;border-radius:7px}
.ld-ot{color:#ffd84a;font-size:11px}
.ld-sel{user-select:text;-webkit-user-select:text;word-break:break-all}
.sg-full button[disabled]{opacity:.45}
`;
function injectCss(): void {
  if (document.getElementById('ld-ui-css')) return;
  const st = document.createElement('style'); st.id = 'ld-ui-css'; st.textContent = LAND_CSS; document.head.appendChild(st);
}
// Для роботов песочницы
(window as unknown as { __landShop?: unknown }).__landShop = { state: () => L, load: () => load(true) };

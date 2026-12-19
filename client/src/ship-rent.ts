// Дрон 20.10: аренда судов. Хозяин у причала своей верфи жмёт «📜 Сдать в аренду» и ставит цену за час; другой лорд у сданного
// судна жмёт «⛵ Арендовать» и выбирает 1, 2 или 3 часа, платит из кошеля. Плата приходит хозяину в кошель сама (op claim раз в минуту).
// Сервер: POST /kingdoms/ships (mp-server/server.mjs, kgShips). Суда в 3D, кнопки и метки на карте — kingdom-world.ts (shipLots, updateShips).
import { ceP } from './crown-econ';   // CE-PEG: суммы между игроками — реальные центы
import type { KingdomWorld, ShipLot } from './kingdom-world';
import { t } from './i18n';

interface Ctx { overlay: () => HTMLElement | null; world: () => KingdomWorld | null; toast: (m: string, good?: boolean) => void; api: () => string; user: () => { id: string; name: string } }

let C: Ctx | null = null, el: HTMLElement | null = null, mode: '' | 'lease' | 'rent' = '', who = '', busy = false, unl = false, timers: number[] = [];

const esc = (v: string): string => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fmt = (n: number): string => Math.floor(n).toLocaleString('ru-RU');
const hm = (ms: number): string => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

async function call(body: Record<string, unknown>): Promise<any> {
  const u = C?.user();
  if (!C || !u?.id) return null;
  try {
    const r = await fetch(`${C.api()}/kingdoms/ships`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: u.id, ...body }) });
    return await r.json();
  } catch { return null; }
}
function take(d: any): void { if (Array.isArray(d?.lots)) C?.world()?.shipsSet(d.lots as ShipLot[]); }

export function initShipRent(c: Ctx): void {
  destroyShipRent();
  C = c;
  const ov = c.overlay();
  if (!ov) return;
  el = document.createElement('div'); el.id = 'kg-ship'; el.className = 'kg-lord'; ov.appendChild(el);
  c.world()?.onShipUnlist(() => void unlist(true));
  c.world()?.onShipPark((o, d, f) => { const r = (a: number[]): string => a.map((x) => Math.round(x * 1e5) / 1e5).join(','); void call({ op: 'park', o, d: r(d), f: r(f) }).catch(() => {}); });   // Дрон 24.10 (3)
  const view = (): void => { void call({ op: 'view' }).then((d) => { if (d?.ok) { take(d); if (mode) render(); } }); };
  timers.push(window.setInterval(view, 15000), window.setTimeout(view, 3000), window.setInterval(tick, 500),
    window.setInterval(() => void claim(), 60000), window.setTimeout(() => void claim(), 9000));
}

export function destroyShipRent(): void {
  for (const x of timers) { clearInterval(x); clearTimeout(x); }
  timers = [];
  el?.remove();
  el = null; mode = ''; who = '';
}

function tick(): void {
  const w = C?.world();
  if (!w || !mode) return;
  if (mode === 'lease' && !w.shipLeaseInfo() && !w.shipMyLot()) close();
  else if (mode === 'rent' && !w.shipLot(who)) close();
}

function close(): void { mode = ''; who = ''; if (el) { el.classList.remove('open'); el.innerHTML = ''; } }

export function openShipLease(): void {
  if (!C?.world()) return;
  mode = 'lease'; who = '';
  render();
  void call({ op: 'view' }).then((d) => { if (d?.ok) { take(d); if (mode) render(); } });
}
export function openShipRent(o: string): void {
  if (!C?.world() || !o) return;
  mode = 'rent'; who = o;
  render();
}

function render(): void {
  const w = C?.world();
  if (!el || !w || !mode) { close(); return; }
  let body = '', title = '';
  if (mode === 'lease') {
    const my = w.shipMyLot(), info = w.shipLeaseInfo();
    title = `📜 ${t('k.ship_lease_title')}`;
    if (my && my.r === 1 && my.u > Date.now()) body = `<div class="kg-lhint">${t('k.ship_out', { what: w.shipName(my.t), name: esc(my.rn || ''), time: hm(my.u) })}</div>`;
    else if (my && !my.r) body = `<div class="kg-lhint">${t('k.ship_listed', { what: w.shipName(my.t), p: fmt(ceP(my.p)) })}</div>
      <button class="kg-lallow" data-a="unlist" type="button">↩️ ${t('k.ship_unlist')}</button>`;
    else if (info && w.holdHas()) body = `<div class="kg-lhint">${t('k.ship_hold_busy')}</div>`;   // Дрон 11.11: трюм не пуст — не сдать
    else if (info) body = `<div class="kg-lhint">${t('k.ship_lease_hint', { what: w.shipName(info.t) })}</div>
      <div class="kg-lrow" style="align-items:center"><input class="kg-lin" data-f="p" type="number" min="1" placeholder="${t('k.ship_price_ph')}"></div>
      <button class="kg-lallow" data-a="list" type="button">✅ ${t('k.ship_lease_go')}</button>`;
    else body = `<div class="kg-lhint">${t('k.ship_lease_none')}</div>`;
  } else {
    const l = w.shipLot(who);
    if (!l) { close(); return; }
    title = `⛵ ${t('k.ship_rent_title', { what: w.shipName(l.t) })}`;
    body = `<div class="kg-lhint">${t('k.ship_rent_hint', { name: esc(l.nm), p: fmt(ceP(l.p)) })}</div><div class="kg-lhint">${t('k.mkt_bal', { n: fmt(ceP(w.marketBag())) })}</div>`;
    if (l.r) body += `<div class="kg-lhint">${t('k.ship_busy')}</div>`;
    else body += [1, 2, 3].map((h) => `<button class="kg-lallow" data-a="rent" data-h="${h}" type="button">⏳ ${t('k.ship_rent_h', { h: String(h), p: fmt(ceP(l.p * h)) })}</button>`).join('');
  }
  el.innerHTML = `<div class="kg-lhead"><b>${title}</b><button class="kg-msmall" data-a="x" type="button">✕</button></div>${body}`;
  el.classList.add('open');
  el.querySelectorAll('input').forEach((i) => { for (const ev of ['keydown', 'keyup', 'keypress', 'pointerdown'] as const) i.addEventListener(ev, (e) => e.stopPropagation()); });
  el.querySelectorAll<HTMLElement>('button[data-a]').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    void act(b.dataset.a || '', Number(b.dataset.h) || 0);
  }));
}

async function unlist(auto: boolean): Promise<void> {
  if (unl) return;
  unl = true;
  try {
    const d = await call({ op: 'unlist' });
    take(d);
    if (d?.ok && auto) C?.toast('📜 ' + t('k.ship_unlisted_auto'));
  } finally { unl = false; }
}

async function act(a: string, h: number): Promise<void> {
  const w = C?.world();
  if (!w || !C) return;
  if (a === 'x') { close(); return; }
  if (busy) return;
  busy = true;
  try {
    if (a === 'list') {
      const info = w.shipLeaseInfo(), p = Math.floor(Number((el?.querySelector('input[data-f="p"]') as HTMLInputElement | null)?.value) || 0);
      if (!info) return;
      if (w.holdHas()) { C.toast(t('k.ship_hold_busy')); render(); return; }   // Дрон 11.11
      if (p < 1 || p > 1000000) { C.toast(t('k.mkt_bad')); return; }
      const d = await call({ op: 'list', t: info.t, d: info.d, f: info.f, p, nm: C.user().name });
      take(d);
      if (!d?.ok) { C.toast(t(d?.err === 'busy' ? 'k.ship_busy' : 'k.net_down')); return; }
      w.shipLeaseDone();
      C.toast('📜 ' + t('k.ship_listed_ok', { what: w.shipName(info.t), p: fmt(p) }), true);
    } else if (a === 'unlist') {
      const d = await call({ op: 'unlist' });
      take(d);
      if (!d?.ok) { C.toast(t(d?.err === 'busy' ? 'k.ship_busy_mine' : 'k.net_down')); return; }
      C.toast('↩️ ' + t('k.ship_unlisted'), true);
    } else if (a === 'rent') {
      const l = w.shipLot(who);
      if (!l || l.r || h < 1 || h > 3) return;
      if (w.marketBag() < l.p * h) { C.toast(t('k.mkt_nocrown', { n: fmt(ceP(l.p * h)) })); return; }
      const d = await call({ op: 'rent', o: l.o, h, nm: C.user().name });
      if (!d?.ok) { take(d); C.toast(t(d?.err === 'busy' ? 'k.ship_busy' : d?.err === 'have' ? 'k.ship_have' : d?.err === 'gone' ? 'k.ship_gone' : 'k.net_down')); return; }
      w.marketPay(Number(d.cost) || 0);
      w.shipRented(d.lots as ShipLot[]);
      C.toast(`⛵ ${t('k.ship_rented', { what: w.shipName(l.t), time: hm(Number(d.u) || 0) })} · −${fmt(ceP(Number(d.cost) || 0))} 🪙`, true);
      close();
    }
  } finally { busy = false; if (mode) render(); }
}

async function claim(): Promise<void> {
  const w = C?.world();
  if (!w) return;
  const d = await call({ op: 'claim' });
  if (!d?.ok || !(Number(d.g) > 0)) return;
  w.marketEarn(d.g);
  C!.toast('⛵ ' + t('k.ship_paid', { n: fmt(Number(d.g)) }), true);
}

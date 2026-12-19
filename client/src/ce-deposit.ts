// CE-DEP3 (Claude 03.11.2026): окно «Пополнить CROWN» в «Новых Землях».
// Один путь: адрес казны K2 + комментарий «NZ <id>» (кнопки «копировать») и отправка через кошелёк (TonConnect):
// перевод жетона CROWN с forward-комментарием и отдельно GRAM с комментарием. Зачисление делает сервер (watchDeposits),
// окно после отправки опрашивает сервер (op depcheck) и показывает результат. Старые ссылки ton://transfer убраны:
// кошелёк Telegram отвечал на них «деньги временно недоступны».
import { commentPayload, jettonTransferPayload, toNano, parseAddr } from './ce-ton';
import { ceGold, ceGoldPerCrown, fmtCr, ceSplit } from './crown-econ';   // GC-SPLIT   // GOLD2 20.11: в режиме золота окно — «Купить золото»

export interface DepMine { k: string; t: number; kind: string; amt: number; c: number; st: string; cr?: number }   // GC-SPLIT: cr — зачислено на счёт CROWN
export interface DepInfo { addr?: string; comment?: string; jetton?: string; rate?: number; rateSrc?: string; minGram?: number; mine?: DepMine[] }
export interface DepHost {
  post(op: string, body?: Record<string, unknown>): Promise<any>;
  onView(d: any): void;
  toast(m: string): void;
  dep(): DepInfo;
}

const TC_URL = 'https://unpkg.com/@tonconnect/ui@2.0.9/dist/tonconnect-ui.min.js';
const RETURN_URL = 'https://t.me/NewCrownLandsBot';
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const fmt = (v: number, d = 2): string => String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ',');

function crc16(u: Uint8Array): number { let c = 0; for (const b of u) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; } return c; }
/** «0:hex» → дружественный адрес (EQ…, bounceable): так кошельки принимают получателя без разночтений. */
export function friendly(a: string, bounce = true): string {
  const p = parseAddr(a), u = new Uint8Array(36);
  u[0] = bounce ? 0x11 : 0x51; u[1] = p.wc & 0xff; u.set(p.hash, 2);
  const c = crc16(u.slice(0, 34)); u[34] = c >> 8; u[35] = c & 255;
  let s = ''; for (const b of u) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_');
}

let tcP: Promise<any> | null = null;
export function loadTc(): Promise<any> {   // LAND-SHOP 09.11: общий TonConnect и для оплаты владения (shop-land-ui.ts)
  const w = window as any;
  if (w.__CE_TC_TEST) return Promise.resolve(w.__CE_TC_TEST);   // тестовая заглушка кошелька (песочница)
  if (tcP) return tcP;
  tcP = new Promise((res, rej) => {
    const mk = (): void => {
      try {
        const base = (import.meta as any).env?.BASE_URL || '/';
        res(new w.TON_CONNECT_UI.TonConnectUI({ manifestUrl: new URL(base + 'tonconnect-nz.json', location.href).href, actionsConfiguration: { twaReturnUrl: RETURN_URL } }));
      } catch (e) { rej(e); }
    };
    if (w.TON_CONNECT_UI) return mk();
    const s = document.createElement('script'); s.src = TC_URL; s.async = true;
    s.onload = mk; s.onerror = () => rej(new Error('tc_load'));
    document.head.appendChild(s);
  }).catch((e) => { tcP = null; throw e; });
  return tcP;
}

let modal: HTMLElement | null = null;
let host: DepHost | null = null;
let tc: any = null;
let status = '';
let statusOk = false;
let watch: { snap: Set<string>; timer: ReturnType<typeof setTimeout> | null; tries: number } | null = null;
let jwBal: number | null = null;
let busy = false;

export function openDeposit(h: DepHost): void {
  host = h;
  { try { h.toast("Пополнение временно закрыто / Deposits temporarily closed"); } catch (_) {} return; }   // REFUND-PAUSE 27.11.2026: донаты закрыты на время возврата
  if (modal) { if (typeof document !== 'undefined' && document.body.contains(modal)) { close(); return; } modal = null; }   // CE-DEPFIX 16.11: осиротевшее окно не блокирует открытие
  const el = document.createElement('div');
  el.className = 'ce-dep';
  el.dataset.ceReal = '1';   // GOLD2: тут речь о настоящем CROWN — показ золота его не трогает
  el.style.cssText = 'position:fixed;inset:0;z-index:470;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);padding:8px;box-sizing:border-box';
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.body.appendChild(el);
  modal = el;
  render();
  void loadTc().then((t) => {
    tc = t;
    try { t.onStatusChange?.(() => { jwBal = null; void refreshBal(); render(); }); } catch { /* */ }
    void refreshBal(); render();
  }).catch(() => { status = 'Не удалось загрузить подключение кошелька. Можно перевести вручную по адресу ниже.'; statusOk = false; render(); });
  void h.post('depcheck').then((d) => { if (d) h.onView(d); render(); });
}
function close(): void { modal?.remove(); modal = null; }

function acc(): any { return tc && tc.wallet && tc.wallet.account ? tc.wallet.account : null; }
async function refreshBal(): Promise<void> {
  const a = acc(); if (!a || !host) return;
  const r = await host.post('jw', { owner: a.address });
  jwBal = r && r.ok ? Number(r.bal) || 0 : null;
  render();
}
async function copy(txt: string, btn: HTMLElement): Promise<void> {
  let ok = false;
  try { await navigator.clipboard.writeText(txt); ok = true; } catch { /* */ }
  if (!ok) { try { const t = document.createElement('textarea'); t.value = txt; t.style.cssText = 'position:fixed;left:-999px'; document.body.appendChild(t); t.select(); ok = document.execCommand('copy'); t.remove(); } catch { /* */ } }
  const o = btn.textContent; btn.textContent = ok ? 'Скопировано' : 'Выделите вручную'; setTimeout(() => { btn.textContent = o; }, 1500);
}
const shortA = (a: string): string => { try { const f = friendly(a, false); return f.slice(0, 5) + '…' + f.slice(-5); } catch { return String(a).slice(0, 8) + '…'; } };
const stTxt = (s: string): string => ({ credited: 'зачислено', hold_treasury: 'ждёт проверки', no_rate: 'ждёт курса', queued: 'в очереди' } as Record<string, string>)[s] || s;

function render(): void {
  const el = modal; if (!el || !host) return;
  const keep: Record<string, string> = {};
  el.querySelectorAll('input[data-i]').forEach((i) => { keep[(i as HTMLInputElement).dataset.i || ''] = (i as HTMLInputElement).value; });
  const d = host.dep(), a = acc();
  const btn = 'display:inline-block;padding:6px 10px;border-radius:8px;border:1px solid #c9a24a;background:#2a2412;color:#ffd34d;font:700 13px system-ui,sans-serif;cursor:pointer;white-space:nowrap';
  const inp = 'flex:1;min-width:0;padding:6px;border-radius:6px;border:1px solid #555;background:#111;color:#eee;font:14px system-ui,sans-serif';
  const mine = (d.mine || []).slice(0, 5).map((x) => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;color:#b9b3a0"><span>${new Date(x.t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${fmt(x.amt, 4)} ${x.kind === 'gram' ? 'GRAM' : 'CROWN'}</span><span>${x.st === 'credited' ? (ceGold() && !x.cr ? '+' + fmtCr(x.c) + ' 🪙' : '+' + fmt(x.c / 100) + ' CROWN') : esc(stTxt(x.st))}</span></div>`).join('');
  const rate = Number(d.rate) || 0;
  const wallet = !a
    ? `<div style="margin-top:6px"><span data-a="conn" style="${btn}">Подключить кошелёк</span></div>`
    : `<div style="font-size:12px;color:#b9b3a0;margin-top:4px">Кошелёк: <code>${esc(shortA(a.address))}</code> <span data-a="disc" style="cursor:pointer;color:#ffd34d;text-decoration:underline">отключить</span>${jwBal !== null ? `<br>CROWN на кошельке: <b style="color:#ffd34d">${fmt(jwBal, 2)}</b>` : ''}</div>
       <div style="display:flex;gap:6px;margin-top:8px"><input data-i="crown" inputmode="decimal" placeholder="Сколько CROWN" style="${inp}"><span data-a="sendc" style="${btn}">Отправить CROWN</span></div>
       <div style="display:flex;gap:6px;margin-top:8px"><input data-i="gram" inputmode="decimal" placeholder="Сколько GRAM (от ${fmt(Number(d.minGram) || 0.5, 2)})" style="${inp}"><span data-a="sendg" style="${btn}">Отправить GRAM</span></div>
       <div data-i2="prev" style="font-size:12px;color:#b9b3a0;margin-top:3px"></div>`;
  const stLine = status ? `<div data-i2="st" style="margin-top:8px;padding:6px 8px;border-radius:8px;background:${statusOk ? '#1d2e16' : '#2e2216'};border:1px solid ${statusOk ? '#5c9a43' : '#c9a24a'};font-size:13px">${esc(status)}</div>` : '';
  el.innerHTML = `<div style="width:min(440px,96vw);max-height:92vh;overflow:auto;padding:12px 14px;border-radius:12px;background:rgba(18,20,30,.98);border:1px solid #c9a24a;color:#e8e2cf;font:13px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.6)">
    <div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:16px;color:#ffd34d">${ceSplit() ? '👑 Пополнить CROWN' : ceGold() ? '🪙 Купить золото' : '👑 Пополнить CROWN'}</b><span data-a="x" style="cursor:pointer;font-size:20px;padding:0 4px">✕</span></div>
    <div style="color:#b9b3a0;font-size:12px;margin-top:4px">Зачисление автоматическое, обычно через 1-3 минуты после подтверждения в сети. ${ceSplit() ? 'CROWN идёт 1 к 1 на ваш счёт CROWN, отдельно от золота (в золото не обменивается)' : ceGold() ? `За 1 CROWN — <b style="color:#ffd34d">${ceGoldPerCrown()} 🪙</b> золота` : 'CROWN идёт 1 к 1'}${rate ? `, GRAM по курсу 1 GRAM = <b>${fmt(rate, 2)}</b> CROWN (${esc(d.rateSrc || '')})` : ''}${ceSplit() ? '.' : '. Всё зачисляется на склад.'}</div>
    <div style="margin-top:10px;border-top:1px solid #3a3424;padding-top:8px"><b>1. Через кошелёк</b>${wallet}</div>
    ${stLine}
    <div style="margin-top:10px;border-top:1px solid #3a3424;padding-top:8px"><b>2. Вручную из любого кошелька</b>
      <div style="font-size:12px;color:#b9b3a0;margin-top:2px">Адрес (TON):</div>
      <div style="display:flex;gap:6px;align-items:center"><code style="flex:1;word-break:break-all;font-size:12px">${esc(d.addr || '')}</code><span data-a="cpa" style="${btn}">Копировать</span></div>
      <div style="font-size:12px;color:#b9b3a0;margin-top:6px">Комментарий (обязательно, по нему мы находим ваш счёт):</div>
      <div style="display:flex;gap:6px;align-items:center"><code style="flex:1;font-size:14px;color:#ffd34d">${esc(d.comment || '')}</code><span data-a="cpc" style="${btn}">Копировать</span></div>
      <div style="font-size:12px;color:#b9b3a0;margin-top:6px">Отправляйте жетон CROWN или GRAM. Без комментария перевод не зачислится автоматически.</div>
    </div>
    ${mine ? `<div style="margin-top:10px;border-top:1px solid #3a3424;padding-top:8px"><b>Ваши пополнения</b>${mine}</div>` : ''}
  </div>`;
  const q = (s: string): HTMLElement | null => el.querySelector(s);
  for (const k in keep) { const i = q(`input[data-i="${k}"]`) as HTMLInputElement | null; if (i) i.value = keep[k]; }
  q('[data-a="x"]')?.addEventListener('click', close);
  q('[data-a="cpa"]')?.addEventListener('click', (e) => void copy(d.addr || '', e.currentTarget as HTMLElement));
  q('[data-a="cpc"]')?.addEventListener('click', (e) => void copy(d.comment || '', e.currentTarget as HTMLElement));
  q('[data-a="conn"]')?.addEventListener('click', () => { if (tc) { try { void tc.openModal(); } catch { /* */ } } else { status = 'Подключение кошелька ещё загружается, повторите через секунду.'; statusOk = false; render(); } });
  q('[data-a="disc"]')?.addEventListener('click', () => { void Promise.resolve(tc?.disconnect?.()).then(() => { jwBal = null; render(); }); });
  q('[data-a="sendc"]')?.addEventListener('click', () => void send('crown'));
  q('[data-a="sendg"]')?.addEventListener('click', () => void send('gram'));
  const gi = q('input[data-i="gram"]') as HTMLInputElement | null, pv = q('[data-i2="prev"]');
  const upd = (): void => { if (!gi || !pv) return; const n = toNano(gi.value); pv.textContent = n && rate ? `≈ ${fmt(Number(n) / 1e9 * rate, 2)} CROWN на склад` : ''; };
  gi?.addEventListener('input', upd); upd();
}

async function send(kind: 'crown' | 'gram'): Promise<void> {
  if (busy || !host || !modal) return;
  const d = host.dep(), a = acc();
  const say = (m: string, ok = false): void => { status = m; statusOk = ok; render(); };
  if (!a || !d.addr || !d.comment) return say('Сначала подключите кошелёк.');
  const inp = modal.querySelector(kind === 'crown' ? 'input[data-i="crown"]' : 'input[data-i="gram"]') as HTMLInputElement | null;
  const nano = toNano(inp?.value || '');
  if (!nano || nano <= 0n) return say('Введите сумму числом, например 100 или 2,5.');
  if (kind === 'gram' && Number(nano) / 1e9 < (Number(d.minGram) || 0.5)) return say(`Минимум для GRAM: ${fmt(Number(d.minGram) || 0.5, 2)}. Меньшее не зачисляется.`);
  if (kind === 'crown' && jwBal !== null && Number(nano) / 1e9 > jwBal + 1e-9) return say(`На кошельке только ${fmt(jwBal, 2)} CROWN.`);
  busy = true;
  try {
    let msg: { address: string; amount: string; payload: string };
    if (kind === 'crown') {
      const r = await host.post('jw', { owner: a.address });
      if (!r || !r.ok || !r.jw) { busy = false; return say(r && r.err === 'no_jetton' ? 'На этом кошельке нет CROWN.' : 'Не удалось получить ваш кошелёк CROWN, попробуйте ещё раз или переведите вручную.'); }
      msg = { address: friendly(r.jw, true), amount: '60000000', payload: jettonTransferPayload({ amount: nano, dest: d.addr, response: a.address, comment: d.comment }) };
    } else {
      msg = { address: d.addr, amount: nano.toString(), payload: commentPayload(d.comment) };
    }
    const snap = new Set((d.mine || []).map((x) => x.k));
    say('Подтвердите перевод в кошельке.', true);
    await tc.sendTransaction({ validUntil: Math.floor(Date.now() / 1000) + 600, messages: [msg] });
    startWatch(snap);
  } catch (e) {
    const m = String((e as any)?.message || e);
    say(/reject|declin|cancel|user/i.test(m) ? 'Отправка отменена в кошельке. Деньги не списаны.' : 'Кошелёк не принял запрос: ' + m.slice(0, 120));
  } finally { busy = false; }
}

function startWatch(snap: Set<string>): void {
  if (watch?.timer) clearTimeout(watch.timer);
  watch = { snap, timer: null, tries: 0 };
  status = 'Отправлено. Зачисление через 1-3 минуты: счёт обновится сам, ничего нажимать не нужно.'; statusOk = true; render();
  tick();
}
function tick(): void {
  const w = watch; if (!w || !host) return;
  w.timer = setTimeout(async () => {
    w.tries++;
    const d = await host!.post('depcheck');
    if (d) host!.onView(d);
    const fresh = ((d && d.dep && d.dep.mine) || []).filter((x: DepMine) => !w.snap.has(x.k));
    const ok = fresh.find((x: DepMine) => x.st === 'credited');
    if (ok) { status = `Зачислено: +${fmt(ok.c / 100)} CROWN ${ok.cr ? 'на счёт CROWN' : 'на склад'}.`; statusOk = true; host!.toast(`${ok.cr ? '\u2060' : ''}👑 Пополнение зачислено: +${fmt(ok.c / 100)} CROWN`); /* GC-SPLIT */ render(); watch = null; return; }
    if (fresh.length) { status = 'Перевод получен, зачисление ждёт проверки (' + stTxt(fresh[0].st) + '). Мы увидим это и зачислим.'; statusOk = false; render(); watch = null; return; }
    if (w.tries > 120) { status = 'Пока не видим перевод. Если прошло больше 10 минут, напишите в чат @chathificrownville, укажите время и сумму.'; statusOk = false; render(); watch = null; return; }
    tick();
  }, w.tries < 3 ? 5000 : 6000);
}

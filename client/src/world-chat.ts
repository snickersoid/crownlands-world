// Claude 31.10 (идея Олега и Дрона): общий чат мира. Слева выезжает панель, переписка с теми, кто сейчас в игре, без выхода в Telegram.
// Сервер: mp-server/wchat.mjs (POST /kingdoms/wchat, подпись Telegram initData). Транспорт: опрос (у мира нет WebSocket).
// На телефоне панель свёрнута в полоску с последним сообщением; панель открыта только сверху и не закрывает правую часть экрана.
// Текст сообщений игроков не переводится (data-noi18n), подписи интерфейса переводит dom-i18n по русской строке.
// WC-TR Олег 14.11: чужие сообщения автоматически переводятся на язык игры (op tr на сервере), 🌐 у текста — показать оригинал.
import { currentLang } from './i18n';
import { effZoom } from './ui/ui-zoom';   // UIZ-PIN 26.11
interface Ctx { overlay: () => HTMLElement | null; api: () => string; user: () => { id: string; name: string } }
interface Msg { n: number; id: string; nm: string; to?: string; tn?: string; pk?: string; nft?: boolean; a?: number; ts: number; tx: string }
interface Resp { voice?: number; url?: string; room?: string; token?: string; canSpeak?: boolean; ok: boolean; error?: string; head?: number; online?: number; adm?: boolean; dels?: number[]; msgs?: Msg[]; reset?: number; wait?: number; masked?: boolean; banned?: { until: number; why: string }; list?: unknown[]; tr?: Record<string, { t: string; s: string }> }

const SEEN_KEY = 'wc:seen', STRIP_KEY = 'wc:nostrip', OPEN_KEY = 'wc:open', POS_KEY = 'wc:pos';
const PACK_ICON: Record<string, string> = { wanderer: '🧭', rider: '🐎', founder: '🏰', king: '👑' };
const PACK_COL: Record<string, string> = { wanderer: '#9fd3ff', rider: '#ffd27a', founder: '#ffb98a', king: '#ffe05a' };
const lsGet = (k: string): string => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k: string, v: string): void => { try { localStorage.setItem(k, v); } catch { /* */ } };
const esc = (v: string): string => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

let C: Ctx | null = null, root: HTMLElement | null = null, timer = 0;
let msgs: Msg[] = [], head = 0, seen = 0, open = false, adm = false, banned: Resp['banned'] | undefined, online = 0, busy = false, nextSend = 0, destroyed = false;
let selId = 0;   // сообщение, у которого открыто меню админа
let dm: { id: string; nm: string } | null = null;   // WC-DM Олег 08.11: тап по имени — пишем лично этому игроку
const trd = new Map<number, { t: string; s: string } | null>(), showOrig = new Set<number>();   // WC-TR: перевод по номеру сообщения (null — нет или не нужен)
let trBusy = false;

const wa = (): { initData?: string } | undefined => (window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp;

async function call(body: Record<string, unknown>): Promise<Resp | null> {
  if (!C) return null;
  try {
    const r = await fetch(`${C.api()}/kingdoms/wchat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData: wa()?.initData || '', name: C.user().name, since: head, ...body }) });
    const d = await r.json() as Resp;
    if (d && d.ok !== undefined) absorb(d);
    return d;
  } catch { return null; }
}

let vmounted = false;
function mountVoice(): void {
  if (vmounted || !root) return; vmounted = true; const host = root.querySelector('.wc-bar') as HTMLElement;
  void import('./world-voice').then((m) => m.mountPtt(host, { token: async () => { const d = await call({ op: 'vtoken' }); return d && d.ok && d.token && d.url ? { url: d.url, room: d.room || 'world', token: d.token, canSpeak: d.canSpeak !== false } : null; } })).catch(() => { /* */ });
}
function absorb(d: Resp): void {
  if (d.voice) mountVoice();
  if (typeof d.online === 'number') online = d.online;
  adm = !!d.adm; banned = d.banned;
  if (d.reset) { msgs = []; head = 0; }
  if (d.dels?.length) msgs = msgs.filter((m) => !d.dels!.includes(m.n));
  for (const m of d.msgs || []) if (!msgs.some((x) => x.n === m.n)) msgs.push(m);
  msgs.sort((a, b) => a.n - b.n); if (msgs.length > 200) msgs = msgs.slice(-200);
  if (typeof d.head === 'number') head = d.head;
  render();
  void translate();
}

// WC-TR: просим у сервера перевод сообщений, которых ещё нет (не свои), пачками по 20 с конца
async function translate(): Promise<void> {
  if (trBusy || !C) return;
  const lang = currentLang();
  const need = msgs.filter((m) => m.tx && m.id !== mine() && !trd.has(m.n)).slice(-20).map((m) => m.n);
  if (!need.length) return;
  trBusy = true;
  for (const n of need) trd.set(n, null);
  const d = await call({ op: 'tr', lang, ns: need });
  trBusy = false;
  let got = false;
  for (const [k, v] of Object.entries(d?.tr || {})) {
    const m = msgs.find((x) => x.n === Number(k));
    if (!m || !v || !v.t || v.s === lang || v.t.trim().toLowerCase() === m.tx.trim().toLowerCase()) continue;
    trd.set(Number(k), v); got = true;
  }
  if (got) render();
}
const txOf = (m: Msg): string => { const v = trd.get(m.n); return v && !showOrig.has(m.n) ? v.t : m.tx; };

const mine = (): string => C?.user().id || '';
const unread = (): number => msgs.filter((m) => m.n > seen && m.id !== mine()).length;

function lineHtml(m: Msg): string {
  const col = (m.pk && PACK_COL[m.pk]) || '#e6d9b8';
  const ic = `${m.a ? '🛡' : ''}${m.pk ? PACK_ICON[m.pk] || '' : ''}${m.nft ? '💎' : ''}`;
  const me = m.id === mine();
  const tm = new Date(m.ts); const hh = String(tm.getHours()).padStart(2, '0') + ':' + String(tm.getMinutes()).padStart(2, '0');
  const pm = m.to ? (me ? `<span class="wc-pmk">✉ → </span><b class="wc-to" data-id="${esc(m.to)}" data-nm="${esc(m.tn || '')}">${esc(m.tn || 'Лорд')}</b>` : '<span class="wc-pmk"> ✉ лично</span>') : '';
  let h = `<div class="wc-m${me ? ' me' : ''}${m.to ? ' pm' : ''}" data-n="${m.n}" data-noi18n><span class="wc-ic">${ic}</span><b style="color:${col}" data-id="${m.id}" data-nm="${esc(m.nm)}">${esc(m.nm)}</b>${pm}<i>${hh}</i><div class="wc-t" dir="auto">${trd.get(m.n) ? `<span class="wc-tr" title="Оригинал / перевод">🌐</span>` : ''}${esc(txOf(m))}</div>`;
  if (adm && selId === m.n && !me && m.id) h += `<div class="wc-adm"><u data-op="ban10">Бан 10 мин</u><u data-op="ban60">Бан 1 ч</u><u data-op="ban1440">Бан 24 ч</u><u data-op="ban0">Навсегда</u><u data-op="del">Удалить</u><em>${esc(m.id)}</em></div>`;
  else if (adm && selId === m.n && me) h += `<div class="wc-adm"><u data-op="del">Удалить</u></div>`;
  return h + '</div>';
}

function render(): void {
  if (!root) return;
  const list = root.querySelector('.wc-list') as HTMLElement;
  const strip = root.querySelector('.wc-strip') as HTMLElement;
  const un = unread();
  const badge = root.querySelector('.wc-badge') as HTMLElement;
  badge.textContent = un > 99 ? '99+' : String(un); badge.style.display = un && !open ? 'flex' : 'none';
  const last = [...msgs].reverse().find((m) => m.tx);
  const st = root.querySelector('.wc-last') as HTMLElement;
  st.textContent = last ? `${last.to ? '✉ ' : ''}${last.nm}: ${txOf(last)}` : '';
  strip.classList.toggle('nostrip', lsGet(STRIP_KEY) === '1' || !last);
  root.classList.toggle('open', open);
  (root.querySelector('.wc-on') as HTMLElement).textContent = String(online || 1);
  const bn = root.querySelector('.wc-ban') as HTMLElement;
  bn.style.display = banned ? 'block' : 'none';
  if (banned) bn.textContent = banned.until ? 'Вы временно отключены от чата' : 'Вы отключены от чата';
  (root.querySelector('.wc-in') as HTMLInputElement).disabled = !!banned;
  const dmEl = root.querySelector('.wc-dm') as HTMLElement;
  dmEl.style.display = dm ? 'flex' : 'none';
  (dmEl.querySelector('b') as HTMLElement).textContent = dm ? dm.nm : '';
  (root.querySelector('.wc-in') as HTMLInputElement).placeholder = dm ? 'Лично: ' + dm.nm : 'Сообщение';
  if (!open) return;
  const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  const keep = list.scrollTop;
  list.innerHTML = msgs.length ? msgs.map(lineHtml).join('') : '<div class="wc-empty">Пока тихо. Напишите первым.</div>';
  if (atEnd) list.scrollTop = list.scrollHeight; else list.scrollTop = keep;
  seen = Math.max(seen, head, ...msgs.map((m) => m.n)); lsSet(SEEN_KEY, String(seen));
  badge.style.display = 'none';
}

function schedule(): void {
  window.clearTimeout(timer);
  if (destroyed) return;
  const ms = document.hidden ? 20000 : open ? 2500 : 7000;
  timer = window.setTimeout(async () => { if (!busy) { busy = true; await call({ op: 'poll' }); busy = false; } schedule(); }, ms);
}

function setOpen(v: boolean): void {
  open = v; lsSet(OPEN_KEY, v ? '1' : '');
  render(); applyPos(); schedule();
  if (v) { void call({ op: 'poll' }); const l = root?.querySelector('.wc-list') as HTMLElement | null; if (l) l.scrollTop = l.scrollHeight; }
}

// Дрон 31.10: чат можно перетащить долгим нажатием на кнопку 💬 или на шапку открытой панели. Место хранится в wc:pos.
let pos = { x: 0, y: 0 }, shown = { x: 0, y: 0 }, noClickUntil = 0;
const cstTop = (par: HTMLElement | null): number => {   // PIN-SAFE 15.11 (Дрон): низ кнопок Telegram (--kg-cst) в px родителя — кнопку под них не ставим, там её не нажать
  if (!par) return 0;
  const p = document.createElement('i');
  p.style.cssText = 'position:absolute;left:0;top:var(--kg-cst,var(--kg-sat,0px));width:0;height:0;visibility:hidden;pointer-events:none';
  par.appendChild(p); const v = p.offsetTop || 0; p.remove();
  return Math.max(0, v);
};
function applyPos(): void {
  if (!root) return;
  const el = root.querySelector(open ? '.wc-pn' : '.wc-tab') as HTMLElement | null;
  // UIZ-PIN 26.11 (Олег, Sherkhan_FG): чат в слое с CSS zoom — всё в px экрана, translate делим на zoom (было: при «Размере интерфейса» 💬 уезжала от пальца и залипала)
  const cz = effZoom(root) || 1, w = (el?.offsetWidth || 60) * cz, h = ((open ? 50 : 0) + (el?.offsetHeight || 44)) * cz, top = root.offsetTop * cz;
  const ct = Math.min(window.innerHeight / 3, cstTop(root.offsetParent as HTMLElement | null));   // PIN-SAFE 15.11: не под кнопки Telegram
  const ox = (root.offsetParent as HTMLElement | null)?.getBoundingClientRect().left || 0;   // PIN-EDGE 08.12 (Дрон): до края экрана, а не слоя
  let x = Math.max(-ox, Math.min(pos.x, window.innerWidth - ox - w)), y = Math.max(ct - top, Math.min(pos.y, window.innerHeight - top - h));
  const fit = (window as unknown as { __kwPinFit?: (el: Element, l: number, t: number, w: number, h: number, snap: boolean) => [number, number] }).__kwPinFit;   // PIN-SNAP 24.11 (Дрон): кнопка 💬 впритык к краям, к соседним значкам вплотную
  if (fit && el && !open) { const r = el.getBoundingClientRect(), bl = r.left - shown.x, bt = r.top - shown.y, [l, t] = fit(el, bl + x, bt + y, r.width, r.height, !!root.classList.contains('drag')); x = l - bl; y = t - bt; }
  shown = { x, y };
  root.style.transform = x || y ? `translate(${Math.round(x / cz)}px,${Math.round(y / cz)}px)` : '';
  root.classList.toggle('moved', x > 2);
}
function initDrag(handle: HTMLElement): void {
  let t = 0, id = -1, sx = 0, sy = 0, px = 0, py = 0, drag = false;
  const stop = (): void => { window.clearTimeout(t); t = 0; };
  handle.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('.wc-hd button')) return;
    id = e.pointerId; sx = e.clientX; sy = e.clientY; px = shown.x; py = shown.y; drag = false; stop();
    t = window.setTimeout(() => {
      t = 0; drag = true; root?.classList.add('drag');
      try { handle.setPointerCapture(id); } catch { /* */ }
      try { (window as unknown as { Telegram?: { WebApp?: { HapticFeedback?: { impactOccurred: (s: string) => void } } } }).Telegram?.WebApp?.HapticFeedback?.impactOccurred('medium'); } catch { /* */ }
    }, 450);
  });
  handle.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    if (!drag) { if (t && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) stop(); return; }
    e.stopPropagation(); e.preventDefault();
    pos = { x: px + e.clientX - sx, y: py + e.clientY - sy }; applyPos();
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId !== id) return;
    stop(); id = -1;
    if (!drag) return;
    root?.classList.remove('drag');
    pos = { ...shown }; lsSet(POS_KEY, JSON.stringify(pos));
    noClickUntil = Date.now() + 400; drag = false;
  };
  // клик сразу после перетаскивания не должен открывать или закрывать чат
  handle.addEventListener('click', (c) => { if (Date.now() < noClickUntil) { c.stopPropagation(); c.preventDefault(); } }, { capture: true });
  handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
  handle.addEventListener('contextmenu', (e) => e.preventDefault());
}

// Олег 31.10: 💬 вытащили из веера короны — ставим чат так, чтобы кнопка встала в точку (x, y) экрана
function moveTo(x: number, y: number): void {
  if (!root) return;
  const r = root.getBoundingClientRect();
  pos = { x: x - (r.left - shown.x) - 22, y: y - (r.top - shown.y) - 22 }; applyPos();
  pos = { ...shown }; lsSet(POS_KEY, JSON.stringify(pos));
}

const ERR: Record<string, string> = { rate: 'Не чаще одного сообщения в 3 секунды', link: 'Ссылки в чате запрещены', to: 'Этому игроку нельзя написать лично', banned: 'Вы отключены от чата', empty: '', auth: 'Нужен вход через Telegram', forbidden: 'Чат пока недоступен' };

async function send(): Promise<void> {
  const inp = root!.querySelector('.wc-in') as HTMLInputElement;
  const text = inp.value.trim();
  const hint = root!.querySelector('.wc-hint') as HTMLElement;
  if (!text || banned) return;
  if (Date.now() < nextSend) { hint.textContent = ERR.rate; return; }
  nextSend = Date.now() + 3000;
  const btn = root!.querySelector('.wc-send') as HTMLButtonElement; btn.disabled = true; window.setTimeout(() => { btn.disabled = false; }, 3000);
  const d = await call({ op: 'send', text, ...(dm ? { to: dm.id, tn: dm.nm } : {}) });
  if (d && d.ok) { inp.value = ''; hint.textContent = d.masked ? 'Некоторые слова скрыты' : ''; seen = Math.max(seen, head); const l = root!.querySelector('.wc-list') as HTMLElement; l.scrollTop = l.scrollHeight; }
  else { hint.textContent = (d && ERR[d.error || '']) || (d ? '' : 'Нет связи'); if (d?.error === 'rate' && d.wait) nextSend = Date.now() + d.wait; }
  window.setTimeout(() => { if (hint.textContent) hint.textContent = ''; }, 4000);
}

const CSS = `
#wc{position:absolute;left:0;top:var(--wc-top,calc(var(--kg-sat,0px) + 116px));z-index:6;font:600 13px/1.3 system-ui,-apple-system,sans-serif;color:#f3e6c6;pointer-events:none}
#wc *{box-sizing:border-box}
#wc .wc-bar{position:absolute;left:0;top:0;display:flex;gap:4px;align-items:center;pointer-events:none}
#wc .wc-tab{pointer-events:auto;position:relative;height:44px;min-width:44px;max-width:min(58vw,260px);display:flex;align-items:center;gap:6px;padding:0 10px 0 8px;border:0;border-radius:0 14px 14px 0;background:linear-gradient(160deg,rgba(60,40,22,.9),rgba(28,18,10,.9));color:#f6e7c4;box-shadow:0 2px 10px rgba(0,0,0,.45),inset 0 0 0 1.5px rgba(232,196,74,.5);font:inherit;touch-action:manipulation}
#wc .wc-tab i{font-style:normal;font-size:20px;line-height:1;position:relative}
#wc .wc-badge{position:absolute;right:-9px;top:-8px;min-width:18px;height:18px;padding:0 4px;border-radius:9px;background:#d8342a;color:#fff;font:800 11px/18px system-ui;display:none;align-items:center;justify-content:center}
#wc .wc-strip{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:12px;opacity:.9;max-width:calc(min(58vw,260px) - 60px)}
#wc .wc-strip.nostrip{display:none}
#wc .wc-last{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#wc.open .wc-tab{display:none}
#wc .wc-tab,#wc .wc-hd{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
#wc.drag .wc-tab,#wc.drag .wc-pn{box-shadow:0 6px 22px rgba(0,0,0,.6),inset 0 0 0 2px #ffe05a}
#wc.drag .wc-pn{transition:none}
#wc.moved .wc-tab,#wc.moved .wc-pn,#wc.moved .wc-ptt{border-radius:14px}
#wc.kb{transform:none!important}
#wc .wc-pn{visibility:hidden;transition:transform .22s ease,visibility 0s .22s}
#wc.open .wc-pn{visibility:visible;transition:transform .22s ease}
#wc.open{z-index:20}
#wc.kb{top:calc(var(--kg-sat,0px) + 4px)}
#wc.kb .wc-bar{display:none}
#wc.kb .wc-pn{top:0}
#wc .wc-pn{pointer-events:auto;position:absolute;left:0;top:50px;width:min(86vw,340px);height:min(40vh,320px);display:flex;flex-direction:column;border-radius:0 14px 14px 0;background:rgba(18,12,6,.93);box-shadow:0 4px 18px rgba(0,0,0,.55),inset 0 0 0 1.5px rgba(232,196,74,.45);transform:translateX(-105%);backdrop-filter:blur(4px)}
#wc.open .wc-pn{transform:none}
#wc .wc-hd{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid rgba(232,196,74,.25);font-weight:800}
#wc .wc-hd span{flex:1}
#wc .wc-hd small{font-weight:600;opacity:.75}
#wc .wc-hd button{border:0;background:rgba(255,255,255,.08);color:#f3e6c6;border-radius:8px;width:30px;height:30px;font-size:15px}
#wc .wc-list{flex:1;overflow-y:auto;padding:6px 10px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
#wc .wc-m{padding:3px 0}
#wc .wc-m b{font-weight:800;cursor:pointer}
#wc .wc-m i{font-style:normal;opacity:.45;font-size:10px;margin-left:6px}
#wc .wc-ic{margin-right:3px;font-size:11px}
#wc .wc-t{word-break:break-word;font-weight:600;color:#f1e8d2}
#wc .wc-m.me .wc-t{color:#bff0c8}
#wc .wc-tr{cursor:pointer;font-size:11px;opacity:.6;margin-inline-end:4px}
#wc .wc-empty{opacity:.6;padding:12px 0;text-align:center}
#wc .wc-adm{display:flex;flex-wrap:wrap;gap:4px;margin-top:3px}
#wc .wc-adm u{text-decoration:none;padding:3px 7px;border-radius:7px;background:rgba(216,52,42,.5);font-size:11px}
#wc .wc-adm em{font-style:normal;opacity:.5;font-size:10px;align-self:center}
#wc .wc-ban{display:none;padding:4px 10px;font-size:12px;color:#ffb0a8}
#wc .wc-m.pm{background:rgba(160,110,255,.14);border-radius:8px;padding:3px 6px;margin:2px -6px}
#wc .wc-m.pm .wc-t{color:#e2d2ff}
#wc .wc-pmk{font-size:11px;color:#c9a8ff;font-weight:700}
#wc .wc-dm{display:none;align-items:center;gap:6px;margin:0 8px;padding:4px 8px;border-radius:8px;background:rgba(160,110,255,.22);font-size:12px;color:#e2d2ff}
#wc .wc-dm span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#wc .wc-dm button{border:0;background:rgba(255,255,255,.12);color:#f3e6c6;border-radius:6px;width:24px;height:22px;font-size:12px}
#wc .wc-hint{min-height:14px;padding:0 10px;font-size:11px;color:#ffd27a}
#wc .wc-row{display:flex;gap:6px;padding:6px 8px 8px}
#wc .wc-in{flex:1;min-width:0;padding:8px 10px;border-radius:10px;border:1.5px solid #c99a3e;background:#fbf3df;color:#2a1b0c;font:600 16px system-ui,sans-serif}
#wc .wc-send{border:0;border-radius:10px;padding:0 12px;background:#c99a3e;color:#2a1b0c;font:800 14px system-ui}
#wc .wc-send:disabled{opacity:.5}
#wc .wc-ptt{pointer-events:auto;position:relative;flex:none;width:44px;height:44px;border:0;border-radius:0 22px 22px 0;background:linear-gradient(160deg,rgba(60,40,22,.9),rgba(28,18,10,.9));color:#f6e7c4;font-size:20px;box-shadow:0 2px 10px rgba(0,0,0,.45),inset 0 0 0 1.5px rgba(232,196,74,.5);touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
/* Дрон 12.11: рация 🎙 прячется вместе с чатом: свёрнут — видна только 💬, открыл чат — рация рядом; пока рация включена (зелёная), кнопка остаётся */
#wc:not(.open) .wc-ptt:not(.live):not(.on){display:none}
#wc .wc-ptt.live{box-shadow:0 2px 10px rgba(0,0,0,.45),inset 0 0 0 2px rgba(80,220,120,.8)}
#wc .wc-ptt.on{background:linear-gradient(160deg,#2e9c52,#145a2a);animation:wcp 1.1s infinite}
@keyframes wcp{0%{box-shadow:0 0 0 0 rgba(80,220,120,.7)}100%{box-shadow:0 0 0 14px rgba(80,220,120,0)}}
#wc .wc-who{position:absolute;left:0;top:48px;max-width:min(60vw,240px);padding:3px 8px;border-radius:9px;background:rgba(18,12,6,.8);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
#wc .wc-who:empty{display:none}
#wc.open .wc-who{top:calc(min(40vh,320px) + 56px)}
#wc.kb .wc-who{display:none}
@media (min-width:700px){#wc .wc-pn{width:340px;height:min(56vh,440px)}#wc .wc-tab{max-width:300px}#wc .wc-strip{max-width:240px}}
@media (max-height:560px) and (orientation:landscape){#wc .wc-pn{height:calc(100vh - 150px);max-height:240px}}
`;

export function initWChat(c: Ctx): void {
  destroyWChat();
  C = c; destroyed = false;
  const ov = c.overlay(); if (!ov || !c.user().id) return;
  seen = Number(lsGet(SEEN_KEY)) || 0; msgs = []; head = 0;
  const st = document.createElement('style'); st.id = 'wc-css'; st.textContent = CSS; document.head.appendChild(st);
  root = document.createElement('div'); root.id = 'wc';
  root.innerHTML = `<div class="wc-bar"><button type="button" class="wc-tab" aria-label="Чат"><i>💬<span class="wc-badge"></span></i><span class="wc-strip nostrip" data-noi18n><span class="wc-last"></span></span></button></div>
<div class="wc-pn"><div class="wc-hd"><span>Чат мира</span><small>онлайн: <b class="wc-on">1</b></small><button type="button" class="wc-tgl" title="Последнее сообщение">▭</button><button type="button" class="wc-x" aria-label="Закрыть">✕</button></div>
<div class="wc-list" data-noi18n></div><div class="wc-ban"></div><div class="wc-hint"></div>
<div class="wc-dm"><span>✉ Лично для <b data-noi18n></b></span><button type="button" class="wc-dmx" aria-label="Писать всем">✕</button></div>
<div class="wc-row"><input class="wc-in" maxlength="200" placeholder="Сообщение" autocomplete="off" enterkeyhint="send"><button type="button" class="wc-send">Отправить</button></div></div>`;
  ov.appendChild(root);
  // касания по панели не должны двигать героя (управление идёт из любой точки экрана)
  for (const ev of ['pointerdown', 'touchstart', 'mousedown', 'wheel']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  try { const p = JSON.parse(lsGet(POS_KEY) || 'null'); if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) pos = { x: p.x, y: p.y }; } catch { /* */ }
  initDrag(root.querySelector('.wc-tab') as HTMLElement); initDrag(root.querySelector('.wc-hd') as HTMLElement);
  window.addEventListener('resize', applyPos); requestAnimationFrame(applyPos);
  window.addEventListener('kw:layout', () => {   // ROT-SWAP 07.12: место чата своего положения телефона
    pos = { x: 0, y: 0 };
    try { const p = JSON.parse(lsGet(POS_KEY) || 'null'); if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) pos = { x: p.x, y: p.y }; } catch { /* */ }
    applyPos();
  });
  root.querySelector('.wc-tab')!.addEventListener('click', () => setOpen(true));
  root.querySelector('.wc-x')!.addEventListener('click', () => setOpen(false));
  root.querySelector('.wc-tgl')!.addEventListener('click', () => { lsSet(STRIP_KEY, lsGet(STRIP_KEY) === '1' ? '' : '1'); render(); });
  root.querySelector('.wc-send')!.addEventListener('click', () => void send());
  root.querySelector('.wc-dmx')!.addEventListener('click', () => { dm = null; render(); });
  const inp = root.querySelector('.wc-in') as HTMLInputElement;
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); void send(); } });
  inp.addEventListener('keyup', (e) => e.stopPropagation());
  inp.addEventListener('focus', () => root?.classList.add('kb'));
  inp.addEventListener('blur', () => window.setTimeout(() => root?.classList.remove('kb'), 150));
  root.querySelector('.wc-list')!.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const op = t.closest('u')?.getAttribute('data-op');
    const row = t.closest('.wc-m') as HTMLElement | null;
    if (t.closest('.wc-tr') && row) { const n = Number(row.dataset.n); if (showOrig.has(n)) showOrig.delete(n); else showOrig.add(n); render(); return; }
    if (op && row) {
      const n = Number(row.dataset.n); const m = msgs.find((x) => x.n === n); if (!m) return;
      if (op === 'del') await call({ op: 'del', n });
      else await call({ op: 'ban', target: m.id, min: Number(op.slice(3)), why: 'чат' });
      selId = 0; await call({ op: 'poll' }); return;
    }
    const nb = t.closest('b') as HTMLElement | null;
    const pid = nb?.dataset.id || '';
    if (nb && pid && pid !== mine()) { dm = { id: pid, nm: nb.dataset.nm || nb.textContent || 'Лорд' }; render(); (root?.querySelector('.wc-in') as HTMLInputElement | null)?.focus(); }
    if (adm && row && nb && !nb.classList.contains('wc-to')) { selId = selId === Number(row.dataset.n) ? 0 : Number(row.dataset.n); render(); }
  });
  document.addEventListener('visibilitychange', schedule);
  (window as unknown as { __kwChat?: unknown }).__kwChat = { open: () => setOpen(true), close: () => setOpen(false), state: () => ({ head, n: msgs.length, open, adm, online }), unread: () => (open ? 0 : unread()), moveTo };
  void call({ op: 'poll' }).then(() => { if (lsGet(OPEN_KEY) === '1' && window.innerWidth >= 700) setOpen(true); });
  render(); schedule();
}

export function destroyWChat(): void {
  destroyed = true; window.clearTimeout(timer);
  if (vmounted) void import('./world-voice').then((m) => m.unmountPtt()).catch(() => { /* */ });
  vmounted = false;
  document.getElementById('wc')?.remove(); document.getElementById('wc-css')?.remove();
  document.removeEventListener('visibilitychange', schedule); window.removeEventListener('resize', applyPos);
  root = null; C = null; open = false; dm = null; trd.clear(); showOrig.clear(); trBusy = false;
}

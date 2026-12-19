// Олег 20.10: Купеческая гильдия — окно разговора с купцом от игры и сеть. Купцы в мире — environment/slave-pens.ts
// (updateGuild), склад гильдии у рынка — kingdom-world.ts (buildGuilds), сервер — mp-server/guild.mjs (POST /kingdoms/guild).
// Подошёл к купцу — кнопка «💬 имя» (столбик #kg-lact): его цены, «Продать» ношу из рук по его цене покупки,
// «Купить» из его запаса по цене продажи (в руки, золото из кошеля 👛), «Поторговаться» (раз в 10 мин, удача — 10% в пользу лорда).
// Его товар лежит и на прилавке рынка лотами «🏛 имя», а чужие дешёвые лоты он скупает сам.
import { ceP } from './crown-econ';   // CE-PEG: суммы между игроками — реальные центы
import type { KingdomWorld } from './kingdom-world';
import { t, currentLang } from './i18n';
import { slvName, type GuildInfo } from './environment/slave-pens';

interface Ctx { overlay: () => HTMLElement | null; world: () => KingdomWorld | null; toast: (m: string, good?: boolean) => void; api: () => string; user: () => { id: string; name: string } }
interface View { ok: boolean; err?: string; ms: GuildInfo[]; g?: string; n?: number; cost?: number; win?: number; u?: number }

const GOODS = ['mat:mine', 'mat:saw', 'mat:mill'];
const L = (ru: string, en: string): string => (currentLang() === 'ru' ? ru : en);
const esc = (v: string): string => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fmt = (n: number): string => Math.floor(n).toLocaleString('ru-RU');

let C: Ctx | null = null, el: HTMLElement | null = null, btn: HTMLButtonElement | null = null;
let V: View | null = null, talk: string = '', busy = false, timers: number[] = [], lastView = 0, near: GuildInfo | null = null;

async function call(body: Record<string, unknown>): Promise<View | null> {
  const u = C?.user();
  if (!C || !u?.id) return null;
  try {
    const r = await fetch(`${C.api()}/kingdoms/guild`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: u.id, ...body }) });
    const d = await r.json() as View;
    if (d && Array.isArray(d.ms)) { V = d; lastView = Date.now(); C.world()?.slavePens()?.setGuild(d.ms); }
    return d;
  } catch { return null; }
}

export function initGuild(c: Ctx): void {
  destroyGuild();
  C = c;
  const ov = c.overlay();
  if (!ov) return;
  el = document.createElement('div'); el.id = 'kg-gld'; el.className = 'kg-lord'; ov.appendChild(el);
  btn = document.createElement('button'); btn.id = 'kg-gld-btn'; btn.type = 'button';
  btn.style.cssText = 'display:none;padding:10px 16px;border-radius:12px;border:1px solid #e8c15a;background:rgba(40,28,8,.92);color:#ffe28a;font:800 14px system-ui,sans-serif;white-space:nowrap';
  (ov.querySelector('#kg-lact') || ov).appendChild(btn);
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (talk) close(); else openTalk(); });
  timers.push(window.setInterval(tick, 400), window.setTimeout(() => void call({ op: 'view' }), 7000));
}

export function destroyGuild(): void {
  for (const x of timers) { clearInterval(x); clearTimeout(x); }
  timers = [];
  el?.remove(); btn?.remove();
  el = btn = null; talk = ''; V = null; near = null;
}

function tick(): void {
  const w = C?.world(), sp = w?.slavePens();
  if (!w || !btn) return;
  const nearMk = !!sp?.nearestGuild(60) || !!w.marketHere();
  if (Date.now() - lastView > (nearMk ? 15000 : 120000)) { lastView = Date.now(); void call({ op: 'view' }); }
  near = sp?.nearestGuild(3.8) ?? null;
  btn.style.display = near ? '' : 'none';
  if (near) { const tx = `💬 ${slvName(near, currentLang())}`; if (btn.textContent !== tx) btn.textContent = tx; }
  if (talk && (!sp || sp.guildAsleep(talk) || sp.nearestGuild(7)?.id !== talk)) close();
}

function close(): void { talk = ''; if (el) { el.classList.remove('open'); el.innerHTML = ''; } }
function openTalk(): void {
  const sp = C?.world()?.slavePens();
  if (!sp || !near) return;
  talk = near.id;
  sp.holdGuild(talk);
  render();
  void call({ op: 'view' }).then(() => { if (talk) render(); });
}
const cur = (): GuildInfo | null => V?.ms.find((x) => x.id === talk) || null;

function render(): void {
  const w = C?.world(), s = cur();
  if (!el || !w || !s) { close(); return; }
  const nm = esc(slvName(s, currentLang())), f = s.k === 'trader_w';
  const hello = f ? L(`Я ${nm}, торговка Купеческой гильдии. Дёшево беру, честно продаю. Ну, почти честно.`, `I am ${nm}, a Merchant Guild trader. I buy cheap and sell fair. Well, almost fair.`)
    : L(`Я ${nm}, торговец Купеческой гильдии. Металл, доски, еда: куплю и продам, только не торгуйся слишком долго.`, `I am ${nm}, a Merchant Guild trader. Metal, planks, food: I buy and sell, just do not haggle too long.`);
  const cr = w.marketCarry();
  const rows = GOODS.map((g) => `<div class="kg-mgrid"><span>${w.marketIcon(g)}</span><b>${fmt(s.st[g] || 0)}</b><span>${fmt(ceP(s.ps[g]))} 🪙</span><span>${s.pb[g] > 0 ? fmt(ceP(s.pb[g])) + ' 🪙' : '—'}</span></div>
      <div class="kg-lrow" style="align-items:center;gap:5px;font-size:12px;margin-bottom:4px"><input class="kg-lin" data-q="${g}" type="number" min="1" value="${Math.max(1, Math.min(s.st[g] || 0, w.marketRoom(g) || 100))}" style="flex:0 0 64px;padding:5px 6px;font-size:12px">
      <button class="kg-msmall" data-a="buy" data-g="${g}" type="button"${(s.st[g] || 0) > 0 ? '' : ' disabled'}>${L('Купить', 'Buy')}</button></div>`).join('');
  const sell = cr && cr.g in s.pb && s.pb[cr.g] > 0
    ? `<button class="kg-lallow" data-a="sell" type="button">📦 ${L('Продать', 'Sell')} ${cr.icon} ${fmt(cr.n)} ${L('по', 'at')} ${fmt(ceP(s.pb[cr.g]))} = ${fmt(ceP(cr.n * s.pb[cr.g]))} 🪙</button>`
    : `<div class="kg-lhint" style="opacity:.75">${L('Принесите в инвентаре или в телеге металл, доски или еду: куплю по своей цене.', 'Bring metal, planks or food in your inventory or a cart: I buy at my price.')}</div>`;
  const hk = s.hu && s.hu > Date.now() ? (s.hk ? `🤝 ${L('Сторговались: цены в вашу пользу 10%, ещё', 'Deal: prices 10% in your favour for')} ${Math.ceil((s.hu - Date.now()) / 60000)} ${L('мин', 'min')}` : `😤 ${L('Купец не уступит, поторговаться снова через', 'No discount; try again in')} ${Math.ceil((s.hu - Date.now()) / 60000)} ${L('мин', 'min')}`) : '';
  el.innerHTML = `<div class="kg-lhead"><b>${f ? '👩‍💼' : '🧑‍💼'} ${nm} · 🏛 ${L('гильдия', 'guild')}</b><button class="kg-msmall" data-a="x" type="button">✕</button></div>
    <div class="kg-lhint" style="font-size:13.5px;line-height:1.35">«${hello}»</div>
    <div class="kg-lhint">${L('в кошеле', 'in purse')} 👛 ${fmt(ceP(w.marketBag()))} · ${L('у купца', 'merchant has')} ${fmt(ceP(s.g))} 🪙</div>
    <div class="kg-mgrid kg-mghead"><span>${t('k.mkt_c_good')}</span><span>${L('Есть', 'Stock')}</span><span>${L('Продаёт', 'Sells')}</span><span>${L('Купит', 'Buys')}</span></div>
    ${rows}${sell}
    ${hk ? `<div class="kg-lhint">${hk}</div>` : `<button class="kg-msmall" data-a="haggle" type="button" style="align-self:flex-start">💬 ${L('Поторговаться', 'Haggle')}</button>`}`;
  el.classList.add('open');
  el.style.width = 'min(360px,94vw)';
  if (!document.getElementById('kg-gld-css')) {
    const st = document.createElement('style'); st.id = 'kg-gld-css';
    st.textContent = '#kg-gld .kg-mgrid{display:grid;grid-template-columns:.7fr 1.2fr 1fr 1fr;gap:4px;align-items:center;font-size:13px}'
      + '#kg-gld .kg-mgrid>:not(:first-child){text-align:right;white-space:nowrap}'
      + '#kg-gld .kg-mghead{font-size:10.5px;color:#cdbb94;text-transform:uppercase;letter-spacing:.3px}';
    document.head.appendChild(st);
  }
  el.querySelectorAll('input').forEach((i) => { for (const ev of ['keydown', 'keyup', 'keypress', 'pointerdown'] as const) i.addEventListener(ev, (e) => e.stopPropagation()); });
  el.querySelectorAll<HTMLElement>('button[data-a]').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    void act(b.dataset.a || '', b.dataset.g || '');
  }));
}

async function act(a: string, g: string): Promise<void> {
  const w = C?.world(), s = cur();
  if (!w || !C || !s) return;
  if (a === 'x') { close(); return; }
  if (busy) return;
  busy = true;
  try {
    if (a === 'haggle') {
      const d = await call({ op: 'haggle', sid: s.id });
      if (!d) { C.toast(t('k.net_down')); return; }
      if (!d.ok) { C.toast(d.err === 'night' ? '🌙 ' + L('Рынок закрыт, купец спит.', 'The market is closed.') : L('Купец ещё сердится, позже.', 'Not now, later.')); return; }
      C.toast(d.win ? '🤝 ' + L('Сторговались! 10% в вашу пользу на 10 минут.', 'Deal! 10% in your favour for 10 minutes.') : '😤 ' + L('Купец не уступил ни монеты.', 'The merchant did not give an inch.'), !!d.win);
    } else if (a === 'sell') {
      const cr = w.marketCarry();
      if (!cr || !w.marketTakeCarry(cr.g, cr.n)) return;
      const d = await call({ op: 'sell', sid: s.id, g: cr.g, n: cr.n });
      const n = d?.ok ? Number(d.n) || 0 : 0;
      if (n < cr.n) w.marketGive(cr.g, cr.n - n);   // что купец не взял — обратно в руки
      if (!d?.ok) { C.toast(d?.err === 'crown' ? L('У купца кончилось золото.', 'The merchant is out of gold.') : d?.err === 'night' ? '🌙 ' + L('Рынок закрыт, купец спит.', 'The market is closed.') : d?.err === 'full' ? L('Этого купцу больше не надо.', 'The merchant does not need more of this.') : t('k.net_down')); return; }
      w.marketEarn(Number(d.cost) || 0);
      C.toast(`🏛 −${fmt(n)} ${cr.icon} · +${fmt(ceP(Number(d.cost) || 0))} 🪙 👛`, true);
    } else if (a === 'buy') {
      const room = w.marketRoom(g);
      if (room < 1) { C.toast(t('k.mkt_hands')); return; }
      const q = Math.floor(Number((el?.querySelector(`input[data-q="${g}"]`) as HTMLInputElement | null)?.value) || 0);
      const n = Math.min(q, room, s.st[g] || 0);
      if (n < 1) { C.toast(t('k.mkt_bad')); return; }
      if (w.marketBag() < n * s.ps[g]) { C.toast(t('k.mkt_nocrown', { n: fmt(ceP(n * s.ps[g])) })); return; }
      const d = await call({ op: 'buy', sid: s.id, g, n });
      if (!d?.ok) { C.toast(d?.err === 'night' ? '🌙 ' + L('Рынок закрыт, купец спит.', 'The market is closed.') : t('k.net_down')); return; }
      if (!w.marketPay(Number(d.cost) || 0)) { await call({ op: 'undo', sid: s.id }); C.toast('👛 ' + L('Не хватило золота в кошеле.', 'Not enough gold in purse.')); return; }
      w.marketGive(g, Number(d.n) || 0);
      C.toast(`✅ +${fmt(Number(d.n) || 0)} ${w.marketIcon(g)} · −${fmt(ceP(Number(d.cost) || 0))} 🪙`, true);
    }
  } finally { busy = false; if (talk) render(); }
}

// ── Олег 20.10: доска котировок в разделе «Рынок» веера (new-lands.ts tab_market): цены, товар и коэффициенты каждого рынка,
// графики мелом на чёрной доске (фон из Gemini — assets/icons/empire/chalkboard.webp, рисунок — canvas). Сервер: op board в guild.mjs.
interface BoardMk { m: string; ph: string; reg: number; tod: number; crowd: number; k: number; home: string; g: Record<string, { f: number; buy: number; sell: number; gn: number; pn: number; pl: number; lo?: number; ln?: number }>; h: number[][]; hl?: number[][] }
let QB: BoardMk[] | null = null, qbAt = 0, qbSel = '', qbBusy = false, qbJs = '';
const MK_NM: Record<string, [string, string]> = { bor: ['Лабия', 'Labia'], niva: ['Солярия', 'Solaria'], kryazh: ['Понтолас', 'Pontolas'], kagun: ['Кагун', 'Kagun'] };
const G_NM: Record<string, [string, string, string]> = { 'mat:mine': ['🔩', 'Металл', 'Metal'], 'mat:saw': ['🪚', 'Доски', 'Planks'], 'mat:mill': ['🥖', 'Еда', 'Food'],   // MKT-CRS 24.11: сорта на рынке
  'crs:steel': ['⛓️', 'Сталь', 'Steel'], 'crs:bulat': ['🥈', 'Серебро', 'Silver'], 'crs:mithril': ['🥇', 'Золото (слитки)', 'Gold ingots'], 'crs:oak': ['🪵', 'Дуб', 'Oak'], 'crs:yew': ['🎋', 'Тис', 'Yew'], 'crs:ebony': ['🌳', 'Бакаут', 'Lignum vitae'],
  'crs:cheese': ['🧀', 'Сыр', 'Cheese'], 'crs:honey': ['🍯', 'Мёд', 'Honey'], 'crs:spice': ['🌶️', 'Пряности', 'Spices'], 'crs:sheep': ['🟫', 'Кожа', 'Leather'], 'crs:goat': ['🟧', 'Дублёная кожа', 'Tanned leather'], 'crs:cow': ['🟥', 'Прессованная кожа', 'Pressed leather'], 'crs:deer': ['🟪', 'Закалённая кожа', 'Hardened leather'] };
const PH_NM: Record<string, [string, string, string]> = { morning: ['🌅', 'утро', 'morning'], day: ['☀️', 'день', 'day'], evening: ['🌇', 'вечер', 'evening'], night: ['🌙', 'ночь', 'night'] };
const DASH: number[][] = [[], [8, 5], [2, 5]];
const CHALK_FONT = '"Segoe Print","Bradley Hand","Chalkboard SE","Comic Sans MS","Marker Felt",cursive';
const mkNm = (m: string): string => { const n = MK_NM[m] || [m, m]; return L(n[0], n[1]); };
const gNm = (g: string): string => { const n = G_NM[g] || ['📦', g, g]; return n[0] + ' ' + L(n[1], n[2]); };

async function loadBoard(): Promise<void> {
  const u = C?.user();
  if (!C || !u?.id || qbBusy) return;
  qbBusy = true; qbAt = Date.now();
  try {
    const r = await fetch(`${C.api()}/kingdoms/guild`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: u.id, op: 'board' }) });
    const d = await r.json() as { ok: boolean; mk: BoardMk[] };
    if (d?.ok && Array.isArray(d.mk)) {
      // Дрон 09.11: «во вкладке Рынок прыгает» — доска каждые 30 с менялась целиком, и всё ниже (лоты, торговцы) съезжало.
      // Теперь без изменений не трогаем, а при изменении высоты доски держим прокрутку на том же месте.
      const js = JSON.stringify(d.mk), same = js === qbJs;
      QB = d.mk; qbJs = js;
      const root = document.getElementById('kg-qb');
      if (root && !same) {
        const sc = root.closest('.nl-body') as HTMLElement | null, r0 = root.getBoundingClientRect(), h0 = r0.height;
        const above = !!sc && r0.top < sc.getBoundingClientRect().top;
        root.outerHTML = boardHtml(); boardDraw();
        const nr = document.getElementById('kg-qb');
        if (sc && nr && above) { const dh = nr.getBoundingClientRect().height - h0; if (Math.abs(dh) >= 1) sc.scrollTop += dh; }
      }
    }
  } catch { /* нет связи — доска подождёт */ } finally { qbBusy = false; }
}

export function boardAct(a: string, v: string): void { if (a === 'qbm' && MK_NM[v]) qbSel = v; }

export function boardHtml(): string {
  if (!C) return '';
  if (Date.now() - qbAt > 30000) void loadBoard();
  if (!document.getElementById('kg-qb-css')) {
    const st = document.createElement('style'); st.id = 'kg-qb-css';
    st.textContent = `.kg-qb{margin:0;padding:3px 6px 4px;border:8px solid transparent;border-image:url(assets/icons/empire/chalkboard.webp) 24 fill / 8px stretch;color:#f3f1e8;font-family:${CHALK_FONT};text-shadow:0 0 1px rgba(255,255,255,.35)}`
      + '.kg-qb-w{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1.1fr) minmax(0,1fr);gap:4px 8px;align-items:start}'
      + '@media (max-width:520px){.kg-qb-w{grid-template-columns:1fr 1fr}.kg-qb-w>.c1{grid-column:1/-1}}'
      + '.kg-qb-t{font-size:13px;font-weight:700;text-align:center;margin:0 0 3px;letter-spacing:.3px}'
      + '.kg-qb-cs{display:flex;flex-wrap:wrap;gap:3px;justify-content:center;margin-bottom:3px}'
      + `.kg-qb-c{border:1px dashed rgba(255,255,255,.5);background:transparent;color:#f3f1e8;border-radius:8px;padding:2px 6px;font:600 11px ${CHALK_FONT};cursor:pointer}`
      + '.kg-qb-c.on{background:rgba(255,255,255,.13);border-style:solid}'
      + '.kg-qb-k{font-size:10.5px;line-height:1.3;text-align:center;opacity:.92;margin-bottom:3px}'
      + '.kg-qb-cv{display:block;width:100%;height:138px;margin:0}'
      + '.kg-qb-g{display:grid;grid-template-columns:1.25fr .8fr .8fr 1fr;gap:1px 5px;font-size:11px;align-items:baseline;border-top:1px dashed rgba(255,255,255,.35);padding-top:3px}'
      + '.kg-qb-g>*{text-align:right;white-space:nowrap}.kg-qb-g>.n{text-align:left}.kg-qb-g .h{font-size:9.5px;opacity:.7}.kg-qb-g .s{grid-column:1/-1;text-align:left;font-size:9.5px;opacity:.75;margin:-1px 0 2px}'
      + '.kg-qb-n{font-size:9.5px;opacity:.72;line-height:1.3;margin-top:3px}';
    document.head.appendChild(st);
  }
  if (!QB) return `<div id="kg-qb" class="kg-qb"><div class="kg-qb-t">📈 ${L('Котировки рынков', 'Market quotes')}</div><div class="kg-qb-k">${L('Мел крошится… котировки загружаются', 'Chalk is crumbling… loading quotes')}</div></div>`;
  if (!qbSel || !QB.some((x) => x.m === qbSel)) qbSel = C.world()?.marketHere()?.key || QB[0]!.m;
  const b = QB.find((x) => x.m === qbSel)!, ph = PH_NM[b.ph] || PH_NM.day!;
  const chips = QB.map((x) => `<button type="button" class="kg-qb-c${x.m === b.m ? ' on' : ''}" data-a="qbm" data-v="${x.m}">${(PH_NM[x.ph] || PH_NM.day!)[0]} ${esc(mkNm(x.m))}</button>`).join('');
  const rows = GOODS.map((g) => {   // LOW-Q (Дрон 26.11): реальная минимальная цена на прилавках выбранного материка
    const q = b.g[g]; if (!q) return '';
    return `<span class="n">${gNm(g)}${b.home === g ? ' ★' : ''}</span><b>${q.lo ? fmt(ceP(q.lo)) + ' 🪙' : '—'}</b><span>${fmt(q.pn)}</span><span>${fmt(q.ln || 0)}</span>`;
  }).join('');
  return `<div id="kg-qb" class="kg-qb">
    <div class="kg-qb-w"><div class="c1">
    <div class="kg-qb-t">📈 ${L('Котировки рынков', 'Market quotes')}</div>
    <div class="kg-qb-cs">${chips}</div>
    <div class="kg-qb-k">${L('Рынок', 'Market')} ${esc(mkNm(b.m))}: ${ph[0]} ${L(ph[1], ph[2])}<br><b>${L('самая низкая цена на прилавках сейчас', 'lowest price on the stalls now')}</b></div>
    <div class="kg-qb-g"><span class="h n">${L('Товар', 'Goods')}</span><span class="h">${L('Цена от', 'From')}</span><span class="h">${L('В продаже', 'On sale')}</span><span class="h">${L('Лотов', 'Lots')}</span>${rows}</div></div>
    <canvas class="kg-qb-cv" data-qb="line"></canvas>
    <canvas class="kg-qb-cv" data-qb="bars"></canvas></div>
    <div class="kg-qb-n">${L('Цена — самый дешёвый лот этого товара на прилавках выбранного материка прямо сейчас, по ней и купишь в шатре рынка. Нет лотов — прочерк. Купить и продать — в шатрах рынков на материках.', 'Price is the cheapest lot of these goods on the stalls of the selected mainland right now; that is what you pay in the market tent. No lots: a dash. Buy and sell in the market tents on the mainlands.')}</div>
  </div>`;
}

// мелок: штрих в три прохода с дрожанием и крошками; случайность от зерна — доска не мерцает при перерисовке
function rng(a: number): () => number {
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function chalk(x: CanvasRenderingContext2D, pts: [number, number][], r: () => number, w = 2, dash: number[] = [], a = 0.85): void {
  if (pts.length < 2) return;
  x.lineCap = 'round'; x.lineJoin = 'round'; x.setLineDash(dash);
  for (let pass = 0; pass < 3; pass++) {
    const j = pass ? 1.4 : 0.5;
    x.strokeStyle = `rgba(246,245,236,${pass ? a * 0.35 : a})`; x.lineWidth = pass ? w * 0.55 : w;
    x.beginPath();
    pts.forEach(([px, py], i) => { const X = px + (r() - 0.5) * j, Y = py + (r() - 0.5) * j; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); });
    x.stroke();
  }
  x.setLineDash([]);
  x.fillStyle = 'rgba(255,255,255,.28)';
  for (let i = 0; i < pts.length * 2; i++) { const p = pts[Math.floor(r() * pts.length)]!; x.fillRect(p[0] + (r() - 0.5) * 6, p[1] + (r() - 0.5) * 6, 1.2, 1.2); }
}
function chalkTxt(x: CanvasRenderingContext2D, s: string, px: number, py: number, size: number, align: CanvasTextAlign = 'left', a = 0.9): void {
  x.font = `600 ${size}px ${CHALK_FONT}`; x.textAlign = align; x.fillStyle = `rgba(248,247,240,${a})`; x.fillText(s, px, py);
}
const hhmm = (min: number): string => new Date(min * 60000).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

function drawLine(x: CanvasRenderingContext2D, W: number, H: number, b: BoardMk): void {
  const r = rng(b.m.length * 7919 + (b.h.length ? b.h[b.h.length - 1]![0]! : 1));
  const now = Math.round(Date.now() / 60000);
  const lowOf = (g: string): number => ceP(b.g[g]?.lo || 0);   // LOW-Q: реальная минимальная цена, 0 — товара нет
  const pts = [...(b.hl || []).filter((p) => p[0]! < now - 1).map((p) => [p[0]!, ...p.slice(1).map((v) => ceP(v || 0))]), [now, ...GOODS.map(lowOf)]];
  const L0 = 28, R0 = W - 46, T0 = 22, B0 = H - 16;
  chalkTxt(x, L('Цена за сутки, 🪙/шт.', 'Price over a day, 🪙/pc'), W / 2, 12, 11, 'center');
  const vals = pts.flatMap((p) => p.slice(1)).filter((v) => v > 0);
  if (!vals.length) vals.push(1);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (!(hi > lo)) { lo = Math.max(0, lo - 2); hi += 2; }
  const pad = (hi - lo) * 0.12; lo = Math.max(0, lo - pad); hi += pad;
  const t0 = pts[0]![0]!, t1 = Math.max(t0 + 1, now);
  const X = (t: number): number => L0 + (t - t0) / (t1 - t0) * (R0 - L0), Y = (v: number): number => B0 - (v - lo) / (hi - lo) * (B0 - T0);
  chalk(x, [[L0, T0 - 4], [L0, B0], [R0 + 4, B0]], r, 1.6);
  for (let i = 0; i <= 3; i++) {
    const v = lo + (hi - lo) * i / 3, y = Y(v);
    if (i) chalk(x, [[L0, y], [R0, y]], r, 0.8, [2, 7], 0.4);
    chalkTxt(x, v < 10 ? v.toFixed(1) : String(Math.round(v)), L0 - 3, y + 4, 9.5, 'right', 0.75);
  }
  chalkTxt(x, pts.length > 1 ? hhmm(t0) : '', L0, H - 3, 9.5, 'left', 0.75);
  chalkTxt(x, L('сейчас', 'now'), R0, H - 3, 9.5, 'right', 0.75);
  if (pts.length < 2) chalkTxt(x, L('история копится: точка раз в 5 минут', 'history grows: a point every 5 minutes'), (L0 + R0) / 2, (T0 + B0) / 2, 9.5, 'center', 0.7);
  const ends: { y: number; s: string }[] = [];
  GOODS.forEach((g, i) => {
    const line = pts.filter((p) => (p[i + 1] || 0) > 0).map((p) => [X(p[0]!), Y(p[i + 1]!)] as [number, number]);
    if (!line.length) return;
    chalk(x, line, r, 2.2, DASH[i]);
    const e = line[line.length - 1]!;
    x.fillStyle = 'rgba(250,250,244,.9)'; x.beginPath(); x.arc(e[0], e[1], 2.6, 0, Math.PI * 2); x.fill();
    ends.push({ y: e[1], s: `${(G_NM[g] || ['📦'])[0]} ${lowOf(g) ? fmt(lowOf(g)) : '—'}` });
  });
  ends.sort((a, c) => a.y - c.y).forEach((e, i, a) => { if (i && e.y - a[i - 1]!.y < 12) e.y = a[i - 1]!.y + 12; chalkTxt(x, e.s, R0 + 4, e.y + 4, 10); });
}

function drawBars(x: CanvasRenderingContext2D, W: number, H: number, all: BoardMk[], sel: string): void {
  const r = rng(all.length * 104729 + Math.round(Date.now() / 300000));
  chalkTxt(x, L('Цена на рынках сейчас', 'Price on markets now'), W / 2, 12, 11, 'center');
  const T0 = 28, B0 = H - 26, gw = (W - 16) / GOODS.length, bw = Math.min(14, (gw - 8) / all.length - 3);
  const hi = Math.max(1, ...all.flatMap((m) => GOODS.map((g) => ceP(m.g[g]?.lo || 0)))) * 1.05;   // LOW-Q: реальная минимальная цена
  chalk(x, [[6, B0], [W - 6, B0]], r, 1.4);
  GOODS.forEach((g, gi) => {
    const cx = 8 + gw * gi + gw / 2, x0 = cx - (all.length * (bw + 3) - 3) / 2;
    all.forEach((m, mi) => {
      const v = ceP(m.g[g]?.lo || 0), bx = x0 + mi * (bw + 3), by = B0 - v / hi * (B0 - T0), on = m.m === sel;
      chalk(x, [[bx, B0], [bx, by], [bx + bw, by], [bx + bw, B0]], r, on ? 1.9 : 1.2, [], on ? 0.95 : 0.65);
      x.save(); x.beginPath(); x.rect(bx, by, bw, B0 - by); x.clip();   // штриховка мелом
      for (let s = by - bw; s < B0; s += on ? 4 : 7) chalk(x, [[bx, s + bw], [bx + bw, s]], r, 0.8, [], on ? 0.55 : 0.3);
      x.restore();
      chalkTxt(x, v ? String(Math.round(v)) : '—', bx + bw / 2, by - 3, 8.5, 'center', on ? 0.95 : 0.6);
      chalkTxt(x, mkNm(m.m).slice(0, 1), bx + bw / 2, B0 + 10, 8.5, 'center', on ? 0.95 : 0.6);
    });
    chalkTxt(x, gNm(g), cx, H - 3, 10, 'center');
  });
}

export function boardDraw(): void {
  const all = QB, b = all?.find((x) => x.m === qbSel);
  if (!all || !b) return;
  document.querySelectorAll<HTMLCanvasElement>('#kg-qb canvas[data-qb]').forEach((cv) => {
    const W = cv.clientWidth || 300, H = cv.clientHeight || 170, dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const x = cv.getContext('2d');
    if (!x) return;
    x.scale(dpr, dpr);
    if (cv.dataset.qb === 'line') drawLine(x, W, H, b); else drawBars(x, W, H, all, b.m);
  });
}

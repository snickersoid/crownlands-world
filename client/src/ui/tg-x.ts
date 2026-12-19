// Олег 02.11: в полном экране Telegram сверху висят его кнопки «Закрыть» и «⌄ ⋮», а над ними строка состояния —
// наши крестики и «свернуть» под ними не нажать. Любую такую кнопку переносим в середину верха её окна, в ряд
// кнопок Telegram (если посередине заголовок — рядом с ним). Соседние кнопки шапки из того же угла (🎨 у коня,
// 🔊 ×1 ⏸ в цитадели) — рядом с крестиком. Работает сразу для всех окон, в том числе для новых: правка в каждом окне не нужна.
// Только в полном экране Telegram: в обычном режиме его шапка над игрой и ничего не закрывает.
// Место считается один раз и записывается CSS-правилом: окно перерисовало шапку — новый крестик сразу на новом месте, не мелькает в углу.

const GLYPH = /^(✕|×|✖️?|⨯|╳|✗)$/;
const LABEL = /закрыть|свернуть|выйти|close|minimi/i;
const CLICK = 'button,[data-act],[data-a],[data-x],[role="button"],a';
const EXIT = 'button[id$="-exit"],button[id$="-close"],button[id$="-close-x"]';
const PROPS = ['position', 'left', 'top', 'right', 'bottom', 'margin', 'transform', 'transition', 'z-index'] as const;
const RZ = 150;   // правый угол под «⌄ ⋮», px
const LZ = 124;   // левый угол под «Закрыть», px
const XP = "//text()[contains(.,'✕') or contains(.,'×') or contains(.,'✖') or contains(.,'⨯') or contains(.,'╳') or contains(.,'✗')]";

interface Top { sat: number; row: number; on: boolean }
interface Fixed { r0: DOMRect; sx: number; sy: number; w: number; h: number; was: Record<string, [string, string]> }
interface TgInsets { isFullscreen?: boolean; safeAreaInset?: { top?: number }; contentSafeAreaInset?: { top?: number } }
const rules = new Map<string, { key: string; css: string }>();   // селектор кнопки → её место
const hid = new Map<HTMLElement, [string, string]>();   // спрятанные на время открытия окна → прежняя inline-видимость
const seenAt = new WeakMap<HTMLElement, { t0: number; last: number }>();   // окно → когда появилось на экране
let taken: DOMRect[] = [];   // места, занятые за текущую проверку (ещё не записаны в стили)
let sheet: HTMLStyleElement | null = null;
let probeS: HTMLElement | null = null;
let probeC: HTMLElement | null = null;

const tgApp = (): TgInsets | undefined => (window as unknown as { Telegram?: { WebApp?: TgInsets } }).Telegram?.WebApp;

function probe(v: string): HTMLElement {
  const p = document.createElement('div');
  p.style.cssText = `position:fixed;left:0;top:${v};width:0;height:0;visibility:hidden;pointer-events:none`;
  document.body.appendChild(p);
  return p;
}

/** Строка состояния (sat) и низ ряда кнопок Telegram (row): прямо из Telegram, запасной путь — --kg-sat/--kg-cst (index.html). on — ряд есть (полный экран). */
function top(): Top {
  if (!probeS?.isConnected) probeS = probe('var(--kg-sat,0px)');
  if (!probeC?.isConnected) probeC = probe('var(--kg-cst,var(--kg-sat,0px))');
  let sat = probeS.getBoundingClientRect().top || 0;
  const cst = probeC.getBoundingClientRect().top || 0;
  const tg = tgApp();
  if (tg?.isFullscreen) {
    sat = Math.max(sat, tg.safeAreaInset?.top || 0);
    const c = tg.contentSafeAreaInset?.top || 0;
    return { sat, row: c > 8 ? sat + c : Math.max(cst, sat + 44), on: true };
  }
  return { sat, row: cst, on: cst > sat + 8 };
}

function inZone(r: DOMRect, T: Top, W: number): boolean {
  if (r.width < 4 || r.height < 4 || r.bottom <= 0) return false;
  if (r.top + r.height / 2 < T.sat) return true;   // под строкой состояния
  return r.top < T.row - 6 && (r.right > W - RZ || r.left < LZ);
}

function ownText(el: Element): string {
  let s = '';
  for (const n of Array.from(el.childNodes)) if (n.nodeType === 3) s += n.nodeValue;
  return s.trim();
}

function candidates(): HTMLElement[] {
  const out = new Set<HTMLElement>();
  const r = document.evaluate(XP, document.body, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
  for (let i = 0; i < r.snapshotLength; i++) {
    const p = r.snapshotItem(i)?.parentElement;
    if (!p || !GLYPH.test(ownText(p))) continue;
    const c = p.closest(CLICK) as HTMLElement | null;
    const el = c && (c === p || c.textContent!.trim().length <= 3) ? c : p;
    if (el === p && !p.matches(CLICK) && getComputedStyle(p).cursor !== 'pointer') continue;
    out.add(el);
  }
  document.querySelectorAll<HTMLElement>('button[aria-label],button[title]').forEach((b) => {
    if (ownText(b).length <= 3 && LABEL.test((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || ''))) out.add(b);
  });
  document.querySelectorAll<HTMLElement>(EXIT).forEach((b) => out.add(b));   // выход по id: «⬆ Наверх» в Недрах (#uw-exit) и т. п.
  return [...out].filter((el) => !el.closest('.kg-gm-item,#tgfake'));
}

const fullScreen = (r: DOMRect): boolean => r.width >= window.innerWidth - 2 && r.height >= window.innerHeight - 2;

/** Окно, которому принадлежит кнопка: ближайший предок, похожий на окно. Маленькое окошко со своей подложкой внутри
 *  полноэкранного слоя (#kg-ov) — само окно, а не весь слой: иначе крестик уедет в середину экрана, далеко от окошка. */
function panelOf(el: HTMLElement): HTMLElement {
  let boxed: HTMLElement | null = null;
  for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    if (cs.position === 'static') continue;
    if (r.width >= 200 && r.height >= 120) return boxed && fullScreen(r) ? boxed : e;
    if (!boxed && r.width >= 120 && r.height >= 40 && (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none' || cs.borderTopWidth !== '0px')) boxed = e;
  }
  return boxed || document.body;
}
// окно сдвинулось, разъехалось, ещё разворачивается (свиток клада), в шапке сменилась надпись (шаг новичка длиннее),
// показалась или выросла часть верхней полосы окна (в цитадели «Волна —» после заставки становится «Волна 1 · глава 1 · босс на 10-й»)
// — место крестика считаем заново. Слои на весь экран (подписи над войсками) не считаем: они двигаются всё время.
const keyOf = (el: HTMLElement, W: number): string => {
  const p = panelOf(el);
  const r = p.getBoundingClientRect();
  const band = p.children.length > 60 ? '' : Array.from(p.children, (c) => {
    const q = c.getBoundingClientRect();
    if (q.top >= r.top + 140 || q.bottom <= 0 || fullScreen(q)) return '';
    const cs = getComputedStyle(c);
    // длина текста ступеньками по 8 знаков: здоровье замка «100 / 100» → «95 / 100» не дёргает кнопки, новая строка — дёргает
    return cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity <= 0.05 ? '0' : String(Math.ceil((c.textContent?.length ?? 0) / 8));
  }).join('.');
  const head = el.parentElement && el.parentElement !== p ? Math.ceil((el.parentElement.textContent?.length ?? 0) / 8) : '';   // шапка — не всё окно (в Недрах кнопка лежит прямо в слое)
  return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)},${W},${head},${band}`;
};

/** Крестик самого окна, а не кнопка строки списка (✕ «исключить» в клане): в шапке окна, целиком виден внутри
 *  прокручиваемых предков (не уехал за край списка) и на экране его ничто не накрывает. */
function isHeaderButton(b: HTMLElement, r: DOMRect, panel: HTMLElement): boolean {
  if (r.top - panel.getBoundingClientRect().top > 90) return false;
  for (let e = b.parentElement; e && e !== panel && e !== document.body; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
    const q = e.getBoundingClientRect();
    if (r.top < q.top - 1 || r.bottom > q.bottom + 1 || r.left < q.left - 1 || r.right > q.right + 1) return false;
  }
  if (hid.has(b)) return true;   // спрятали сами на время открытия окна
  const x0 = Math.max(0, r.left), x1 = Math.min(window.innerWidth, r.right), y0 = Math.max(0, r.top), y1 = Math.min(window.innerHeight, r.bottom);
  if (x1 - x0 < 2 || y1 - y0 < 2) return false;
  const e = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
  return !!e && (e === b || b.contains(e));
}

/** Селектор именно этой кнопки: от ближайшего предка с id — теги, постоянные классы и номера детей. Перестроили окно иначе — правило просто не сработает. */
function selOf(b: HTMLElement): string {
  const seg = (e: Element): string => {
    const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter((c) => c && !/^(on|open|sel|active|off|lock|ask|out|show|hide|hidden)$/.test(c)).map((c) => '.' + CSS.escape(c)).join('') : '';
    return `${e.tagName.toLowerCase()}${cls}:nth-child(${Array.prototype.indexOf.call(e.parentElement!.children, e) + 1})`;
  };
  const parts = [seg(b)];
  let e = b.parentElement;
  for (; e && e !== document.body && !e.id; e = e.parentElement) parts.unshift(seg(e));
  const head = e && e.id ? `#${CSS.escape(e.id)}#${CSS.escape(e.id)}` : 'body';   // id дважды — правило сильнее стилей окна
  return head + ' > ' + parts.join(' > ');
}

const REPLACED = /^(IMG|SVG|INPUT|SELECT|TEXTAREA|BUTTON|IFRAME|VIDEO|EMBED|OBJECT|CANVAS)$/i;

/** Что в верхней полосе окна нельзя закрывать: строки текста, картинки, кнопки, плеер (iframe). Без проверки «что под точкой» —
 *  она не видит надписей без нажатий (полоса «Волна · глава · рекорд» в цитадели). Полноэкранный холст мира — фон, не помеха. */
function obstacles(panel: HTMLElement, skip: HTMLElement[], yMax: number): DOMRect[] {
  const out: DOMRect[] = [];
  const W = window.innerWidth, H = window.innerHeight;
  const add = (q: DOMRect): void => { if (q.width > 1 && q.height > 1 && q.top < yMax && q.bottom > 0) out.push(q); };
  // видно ли с учётом предков: погасший баннер цитадели прозрачен целиком, а его текст сам по себе «непрозрачный»
  const vis = (e: Element): boolean => {
    const cv = (e as Element & { checkVisibility?: (o: object) => boolean }).checkVisibility;
    if (cv) return cv.call(e, { opacityProperty: true, visibilityProperty: true });
    for (let a: Element | null = e; a && a !== panel.parentElement; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.visibility === 'hidden' || +cs.opacity <= 0.05) return false; }
    return true;
  };
  const tw = document.createTreeWalker(panel, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n: Node): number => {
    if (n.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
    const e = n as Element;
    if (skip.includes(e as HTMLElement)) return NodeFilter.FILTER_REJECT;
    const q = e.getBoundingClientRect();
    if (e !== panel && fullScreen(q)) return NodeFilter.FILTER_REJECT;   // слои на весь экран: подписи над войсками, заставки, ввод — не помеха
    if (REPLACED.test(e.tagName)) {
      if (q.top < yMax && vis(e) && !(q.width * q.height >= W * H / 2)) add(q);
      return NodeFilter.FILTER_REJECT;
    }
    return q.height > 0 && q.top >= yMax ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;   // всё ниже полосы не смотрим
  } });
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (!n.nodeValue?.trim() || !n.parentElement || !vis(n.parentElement)) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const q of Array.from(rg.getClientRects())) add(q);
  }
  return out;
}

function setImp(el: HTMLElement, p: string, v: string): void { el.style.setProperty(p, v, 'important'); }

/** Вынуть кнопку из потока (fixed) и узнать, как её координаты ложатся на экран (предок с transform/zoom меняет начало и масштаб). */
function fix(b: HTMLElement): Fixed {
  const was: Record<string, [string, string]> = {};
  for (const p of PROPS) was[p] = [b.style.getPropertyValue(p), b.style.getPropertyPriority(p)];
  setImp(b, 'position', 'fixed'); setImp(b, 'left', '0px'); setImp(b, 'top', '0px'); setImp(b, 'right', 'auto'); setImp(b, 'bottom', 'auto');
  setImp(b, 'margin', '0'); setImp(b, 'transform', 'none'); setImp(b, 'transition', 'none');
  const r0 = b.getBoundingClientRect();
  setImp(b, 'left', '100px'); setImp(b, 'top', '100px');
  const r1 = b.getBoundingClientRect();
  setImp(b, 'left', '-9999px');   // пока ищем место — убрать из-под точек проверки
  return { r0, sx: (r1.left - r0.left) / 100 || 1, sy: (r1.top - r0.top) / 100 || 1, w: r0.width, h: r0.height, was };
}

function unfix(b: HTMLElement, f: Fixed): void {
  for (const p of PROPS) { const [v, pr] = f.was[p]!; if (v) b.style.setProperty(p, v, pr); else b.style.removeProperty(p); }
}

function paint(): void {
  if (!sheet?.isConnected) { sheet = document.createElement('style'); sheet.id = 'tgx-css'; document.head.appendChild(sheet); }
  sheet.textContent = [...rules.values()].map((r) => r.css).join('\n');
}

/** Слой кнопки в окне: ниже полноэкранных слоёв этого окна (загрузка и затемнение цитадели, терминал в Недрах), но выше
 *  остального содержимого (иначе прокрученный список магазина наползёт на крестик). Таких слоёв нет — 99. */
function zFor(panel: HTMLElement, b: HTMLElement): string {
  let z = Infinity, after = false, autoOver = false;
  for (const c of Array.from(panel.children)) {
    if (c.contains(b)) { after = true; continue; }
    if (!(c instanceof HTMLElement)) continue;
    const cs = getComputedStyle(c);
    if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
    const inset0 = cs.top === '0px' && cs.left === '0px' && cs.right === '0px' && cs.bottom === '0px';
    if (!fullScreen(c.getBoundingClientRect()) && !inset0) continue;
    const zi = parseInt(cs.zIndex, 10);
    if (Number.isFinite(zi)) z = Math.min(z, zi);
    else if (after) autoOver = true;   // слой без z-index позже кнопки (терминал Недр) — накрывает её по порядку, так и оставим
  }
  if (autoOver) return 'auto';
  return Number.isFinite(z) ? String(Math.max(1, z - 1)) : '99';
}

function rule(b: HTMLElement, f: Fixed, x: number, y: number, z: string): void {
  const L = ((x - f.r0.left) / f.sx).toFixed(1), T = ((y - f.r0.top) / f.sy).toFixed(1);
  const sel = selOf(b);
  // рамку окна запомним при следующей проверке — уже без крестика в шапке (окно могло стать ниже)
  rules.set(sel, { key: '', css: `${sel}{position:fixed!important;left:${L}px!important;top:${T}px!important;right:auto!important;bottom:auto!important;margin:0!important;transform:none!important;transition:none!important;z-index:${z}!important}` });
  taken.push(new DOMRect(x, y, f.w, f.h));
  b.setAttribute('data-tgx', '1');
}

const ruled = (el: Element): boolean => { for (const s of rules.keys()) { try { if (el.matches(s)) return true; } catch { rules.delete(s); } } return false; };
const pick = (sel: string, root: ParentNode = document): HTMLElement | null => { try { return root.querySelector<HTMLElement>(sel); } catch { rules.delete(sel); return null; } };

/** Окно на экране: когда появилось (t0) и когда видели последний раз. Не видели дольше 2,5 с — открыли заново. */
function touch(panel: HTMLElement, now: number): { t0: number; last: number } {
  let s = seenAt.get(panel);
  if (!s || now - s.last > 2500) { s = { t0: now, last: now }; seenAt.set(panel, s); } else s.last = now;
  return s;
}

// окно только что открылось и ещё разворачивается (свиток клада, всплывающая карточка) — заголовок обрезан, место посчитаем после;
// перерисовку уже открытого окна не ждём; бесконечные анимации внутри окна не ждём, и дольше 1,5 с тоже не ждём
function opening(panel: HTMLElement, seen: { t0: number }, now: number): boolean {
  if (now - seen.t0 > 1500) return false;
  const anims = [...panel.getAnimations({ subtree: true }), ...(panel.parentElement?.getAnimations() || [])];
  return anims.some((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity);
}

/** Кнопки той же шапки справа вверху (🎨 у коня, ⏸ ×1 🔊 в цитадели) — едут вместе с крестиком. */
function sibsOf(b: HTMLElement, pr: DOMRect, T: Top): HTMLElement[] {
  return Array.from(b.parentElement?.children || []).filter((s): s is HTMLElement => s !== b && s instanceof HTMLElement && s.matches(CLICK) && !ruled(s)
    && (() => { const q = s.getBoundingClientRect(); return q.width >= 4 && q.width <= 70 && q.height <= 70 && q.left > (pr.left + pr.right) / 2 && (q.top < T.row - 6 || q.top + q.height / 2 < T.sat); })());
}

function hide(b: HTMLElement): void {
  if (hid.has(b)) return;
  hid.set(b, [b.style.getPropertyValue('visibility'), b.style.getPropertyPriority('visibility')]);
  b.style.setProperty('visibility', 'hidden', 'important');
}

function place(b: HTMLElement, panel: HTMLElement, T: Top, W: number): void {
  const r = b.getBoundingClientRect();
  const pr = panel.getBoundingClientRect();
  if (Math.min(pr.right, W) - LZ < r.width || W - RZ - Math.max(pr.left, 0) < r.width) return;   // окно утащили за край — середины у него нет
  const sibs = sibsOf(b, pr, T);
  const z = zFor(panel, b);
  const f = fix(b);
  const fs = sibs.map((s) => ({ s, f: fix(s) }));
  const { w, h } = f;
  const bw = w + fs.reduce((a, q) => a + q.f.w + 6, 0);   // крестик и его соседи — одним блоком, по центру блок целиком
  const y = Math.max(r.top, T.sat + Math.max(2, (T.row - T.sat - h) / 2));
  const inRow = y < T.row;
  const lo = inRow ? LZ : 4, hi = W - (inRow ? RZ : 4) - bw;
  const cx = Math.min(Math.max((pr.left + pr.right) / 2, 0), W);
  const yLow = Math.max(y, T.row + 4);
  const obs = obstacles(panel, [b, ...sibs], yLow + h + 12);
  // сколько блок (крестик и соседи) на месте (q, yv) закрывает надписей и картинок, px²
  const cover = (q: number, yv: number): number => {
    let a = 0;
    const one = (x0: number, y0: number, w0: number, h0: number): void => {
      for (const o of [...taken, ...obs]) {
        const ix = Math.min(x0 + w0, o.right) - Math.max(x0, o.left), iy = Math.min(y0 + h0, o.bottom) - Math.max(y0, o.top);
        if (ix > 1 && iy > 1) a += ix * iy;
      }
    };
    one(q, yv, w, h);
    let nx = q + w + 6;
    for (const s of fs) { one(nx, yv + (h - s.f.h) / 2, s.f.w, s.f.h); nx += s.f.w + 6; }
    return a;
  };
  // посередине; если там надпись (заголовок окна) — справа или слева от неё, или под рядом кнопок Telegram;
  // совсем свободного места нет — где закрываем меньше всего
  const x0 = Math.min(Math.max(cx - bw / 2, lo), hi);
  const tries: [number, number][] = [[x0, y]];
  for (const o of obs) {
    if (!(x0 < o.right && x0 + bw > o.left && y < o.bottom && y + h > o.top)) continue;
    tries.push([o.right + 8, y], [o.left - bw - 8, y]);
  }
  tries.push([x0, yLow]);
  let x = x0, yy = y, best = Infinity;
  for (const [q, yv] of tries) {
    if (q < lo || q > hi) continue;
    const a = cover(q, yv);
    if (a < best) { best = a; x = q; yy = yv; }
    if (a === 0) break;
  }
  rule(b, f, x, yy, z);
  let nx = x + w + 6;
  for (const q of fs) { rule(q.s, q.f, nx, yy + (h - q.f.h) / 2, z); nx += q.f.w + 6; }
  unfix(b, f);
  for (const q of fs) unfix(q.s, q.f);
}

function unhideAll(keep: Set<HTMLElement>): void {
  for (const [b, [v, pr]] of [...hid]) {
    if (keep.has(b) && b.isConnected) continue;
    if (v) b.style.setProperty('visibility', v, pr); else b.style.removeProperty('visibility');
    hid.delete(b);
  }
}

function scan(): void {
  const W = window.innerWidth;
  const T = top();
  if (!T.on) {   // не полный экран Telegram — всё как было задумано в окнах
    if (rules.size) { rules.clear(); paint(); }
    unhideAll(new Set<HTMLElement>());
    return;
  }
  let dirty = false;
  if (rules.size > 200) { rules.clear(); dirty = true; }   // окна перестраивались много раз — старые правила не копим
  // правила, у которых окно сдвинулось или разъехалось, — убрать; кнопки ниже встанут заново
  const now = performance.now();
  for (const [sel, r] of [...rules]) {
    const el = pick(sel);
    if (!el || el.getBoundingClientRect().width < 2) continue;   // окно закрыто — правило ждёт
    touch(panelOf(el), now);
    const k = keyOf(el, W);
    if (!r.key) r.key = k;
    else if (k !== r.key) { rules.delete(sel); dirty = true; }
  }
  if (dirty) paint();
  const n = rules.size;
  taken = [];
  const waiting = new Set<HTMLElement>();
  for (const b of candidates()) {
    const r = b.getBoundingClientRect();
    if (!inZone(r, T, W) || ruled(b)) continue;
    const panel = panelOf(b);
    const seen = touch(panel, now);   // окно открыто, даже если кнопку сейчас накрыл его же терминал или заставка
    if (!isHeaderButton(b, r, panel)) continue;
    if (opening(panel, seen, now)) {   // пока окно открывается, крестик и его соседей в углу не показываем — появятся уже на своём месте
      for (const e of [b, ...sibsOf(b, panel.getBoundingClientRect(), T)]) { waiting.add(e); hide(e); }
      continue;
    }
    place(b, panel, T, W);
  }
  unhideAll(waiting);
  if (dirty || rules.size !== n) {
    paint();
    // рамку окна запоминаем сразу, уже с крестиком на новом месте (иначе окно, которое тащат, запомнится со сдвигом в кадр)
    for (const [sel, r] of rules) if (!r.key) { const el = pick(sel); if (el && el.getBoundingClientRect().width >= 2) r.key = keyOf(el, W); }
  }
  if (waiting.size) soon(false);
  // окно с перенесённым крестиком тащат пальцем — крестик едет за ним; прочие перетаскивания не трогаем
  const drag = rules.size && !dragEl ? document.querySelector<HTMLElement>('.kg-drag') : null;
  if (drag && [...rules.keys()].some((s) => pick(s, drag))) { dragEl = drag; dragKey = ''; requestAnimationFrame(dragWatch); }
}

// пока окно тащат: каждый кадр смотрим только его рамку, проверку запускаем, когда оно сдвинулось (палец просто лежит — ничего не делаем)
let dragEl: HTMLElement | null = null;
let dragKey = '';
function dragWatch(): void {
  if (!dragEl || !dragEl.isConnected || !dragEl.classList.contains('kg-drag')) { dragEl = null; return; }
  const r = dragEl.getBoundingClientRect();
  const k = `${Math.round(r.left)},${Math.round(r.top)}`;
  if (k !== dragKey) { dragKey = k; run(); }
  requestAnimationFrame(dragWatch);
}

const stat = { n: 0, ms: 0 };
(window as unknown as { __tgxStat?: typeof stat }).__tgxStat = stat;
(window as unknown as { __tgxRules?: () => string[] }).__tgxRules = () => [...rules.keys()];
// для проверки роботом: что правка считает помехами в верхней полосе окна этой кнопки и само окно
(window as unknown as { __tgxObs?: (sel: string) => unknown }).__tgxObs = (sel: string) => {
  const b = document.querySelector<HTMLElement>(sel); if (!b) return null;
  const p = panelOf(b), T = top();
  return { panel: p.id || p.className, key: keyOf(b, window.innerWidth), obs: obstacles(p, [b], T.row + 60).map((q) => [q.left, q.right, q.top, q.bottom].map(Math.round).join(',')) };
};
let last = 0;
let timer = 0;
function run(): void {
  const t0 = performance.now();
  last = t0;
  try { scan(); } catch { /* не мешаем игре */ }
  stat.n++; stat.ms += performance.now() - t0;
}
// проверка — в кадре перед отрисовкой: раскладку браузер всё равно считает
let raf = 0;
function frame(): void { if (!raf) raf = requestAnimationFrame(() => { raf = 0; run(); }); }
function soon(now: boolean): void {
  if (raf) return;
  const dt = performance.now() - last;
  if (now && dt > 100) { if (timer) { clearTimeout(timer); timer = 0; } frame(); return; }
  if (timer) return;
  timer = window.setTimeout(() => { timer = 0; frame(); }, Math.max(60, (now ? 100 : 250) - dt));
}

export function initTgX(): void {
  if ((window as unknown as { __tgx?: boolean }).__tgx) return;
  (window as unknown as { __tgx?: boolean }).__tgx = true;
  const start = (): void => {
    // новое окно (элементы или класс) — в ближайшем кадре; смену текста в HUD, цифры урона, ники и уведомления не ловим
    const noise = (n: Node): boolean => { const e = n.nodeType === 1 ? n as Element : n.parentElement; return !e || !!e.closest('.kw-fl,.kw-tag,#nt-stack,.emi'); };
    new MutationObserver((recs) => {
      if (recs.some((r) => !noise(r.target) && (r.type === 'attributes' || Array.from(r.addedNodes).some((n) => n.nodeType === 1)))) soon(true);
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    window.setInterval(() => soon(false), 800);   // окна, которые показывают через style
    // поворот, размер, режим Telegram: места пересчитать в ближайшем кадре, не сбрасывая (иначе крестики мелькнут в углу)
    let wh = '';
    const re = (): void => {
      const k = `${window.innerWidth}x${window.innerHeight}`;
      for (const r of rules.values()) r.key = '!';
      if (k === wh) { soon(true); return; }   // размер не менялся (ползунок масштаба шлёт resize) — обычная проверка
      wh = k;
      if (timer) { clearTimeout(timer); timer = 0; }
      frame();
    };
    window.addEventListener('resize', re);
    window.addEventListener('orientationchange', re);
    const tg = (window as unknown as { Telegram?: { WebApp?: { onEvent?: (e: string, f: () => void) => void } } }).Telegram?.WebApp;
    try { tg?.onEvent?.('fullscreenChanged', re); tg?.onEvent?.('safeAreaChanged', re); tg?.onEvent?.('contentSafeAreaChanged', re); } catch { /* */ }
    soon(true);
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
}

initTgX();

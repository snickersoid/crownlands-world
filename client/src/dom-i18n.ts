/**
 * Claude 21.10.2026 (владелец: «иностранцу должно быть понятно без русского»): перевод того, что ещё написано
 * в коде по-русски, — по русской строке-исходнику, как tx() в nl-i18n.ts.
 *
 * Таблица: i18n-data/dom.json (key-major { "<ru>": { en, es, … } }, собирается сканером исходников
 * /root/work/i18n-world/scan.mjs + перевод translate.mjs) и nl.json. В чанк языка попадает только его столбец
 * (tools/vite-i18n-dom.mjs). Для русского ничего не грузится и ничего не делается.
 *
 * Где переводится: текст и подписи (title/placeholder/aria-label/alt) в DOM — сразу при появлении
 * (MutationObserver), текст на холстах (fillText/strokeText/measureText), alert/confirm/prompt и всплывашки Telegram.
 * Строки с вставками (`Ночь: ${x}`) хранятся шаблонами с {0}, {1}; вставка тоже переводится, если она русская.
 * Не трогаются: переписка игроков (.kg-lm), имена в заголовке переписки, поля ввода, лента лошади (.hv-b),
 * всё внутри [data-noi18n].
 *
 * Переключатель языка: строка «🌐» в меню ⚙️ (#kg-gearmenu) — вставляется сама, когда меню появляется.
 * Выбор: setLang() + перезагрузка (весь интерфейс и чанки строк собираются при входе), мир открывается сам.
 */
import { currentLang, setLang, i18nTable, i18nReady, LANGS, type Lang } from './i18n';

type Table = Record<string, string>;
const LOAD: Record<Lang, () => Promise<{ default: Table }>> = {
  en: () => import('virtual:i18n-dom/en'),
  ru: () => import('virtual:i18n-dom/ru'),
  es: () => import('virtual:i18n-dom/es'),
  pt: () => import('virtual:i18n-dom/pt'),
  zh: () => import('virtual:i18n-dom/zh'),
  ja: () => import('virtual:i18n-dom/ja'),
  ko: () => import('virtual:i18n-dom/ko'),
  hi: () => import('virtual:i18n-dom/hi'),
  id: () => import('virtual:i18n-dom/id'),
  vi: () => import('virtual:i18n-dom/vi'),
  ar: () => import('virtual:i18n-dom/ar'),
  tr: () => import('virtual:i18n-dom/tr'),
  de: () => import('virtual:i18n-dom/de'),   // владелец 21.10: немецкий — 13-й язык
};

const CYR = /[А-Яа-яЁё]/;
const WORD = /[А-Яа-яЁё]+/g;
const PH = /\{\w+\}/g;
const HAS_PH = /\{\w+\}/;
const norm = (s: string): string => s.replace(/[ \t \r]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const firstWord = (s: string): string => { const m = s.replace(PH, ' ').match(WORD); return m ? m[0] : ''; };

interface Pat { re: RegExp; names: string[]; tr: string; w: number }
const exact = new Map<string, string>();
const pats = new Map<string, Pat[]>();     // первое русское слово шаблона → шаблоны
const frags = new Map<string, string[]>(); // первое русское слово строки → строки без вставок (длинные первыми)
const cache = new Map<string, string>();
let on = false;

// «🔵 Купола» → «Купола»: эмодзи интерфейса заменяются значками (emoji-icons.ts), в тексте остаётся одно слово
const EDGE_L = /^[^\p{L}\p{N}{«"(]+/u, EDGE_R = /[^\p{L}\p{N}}»")!?.…]+$/u;
function variants(tab: Table): [string, string][] {
  const out: [string, string][] = [];
  for (const ru0 in tab) {
    const tr = tab[ru0];
    if (!tr || !CYR.test(ru0)) continue;
    const ru = norm(ru0);
    out.push([ru, tr]);
    const rs = ru.replace(EDGE_L, '').replace(EDGE_R, '');
    if (rs !== ru && CYR.test(rs)) out.push([rs, tr.trim().replace(EDGE_L, '').replace(EDGE_R, '')]);
  }
  return out;
}

function build(tab: Table): void {
  for (const [ru, tr] of variants(tab)) {
    if (!tr) continue;
    if (ru.replace(PH, '').replace(/[^А-Яа-яЁё]/g, '').length < 2) continue;   // «ь», «{0} ч» — слишком общее
    const w = firstWord(ru);
    if (!w) continue;
    if (!HAS_PH.test(ru)) {
      if (!exact.has(ru)) exact.set(ru, tr);
      if (ru.length >= 3) { const a = frags.get(w) || []; a.push(ru); frags.set(w, a); }
      continue;
    }
    const names: string[] = [];
    const parts = ru.split(PH);
    const all = ru.match(PH) || [];
    let src = '';
    for (let i = 0; i < parts.length; i++) {
      src += esc(parts[i]!);
      if (i < all.length) { names.push(all[i]!.slice(1, -1)); src += '([\\s\\S]+?)'; }
    }
    const p: Pat = { re: new RegExp('^' + src + '$'), names, tr, w: ru.replace(PH, '').length };
    const a = pats.get(w) || []; a.push(p); pats.set(w, a);
  }
  for (const a of frags.values()) a.sort((x, y) => y.length - x.length);
  for (const a of pats.values()) a.sort((x, y) => y.w - x.w);
}

function words(s: string): string[] { return [...new Set(s.match(WORD) || [])]; }

function byPattern(core: string, depth: number): string | null {
  for (const w of words(core)) {
    const a = pats.get(w);
    if (!a) continue;
    for (const p of a) {
      const m = p.re.exec(core);
      if (!m) continue;
      let out = p.tr;
      p.names.forEach((n, i) => {
        const v = m[i + 1] ?? '';
        out = out.split('{' + n + '}').join(depth < 2 && CYR.test(v) ? tr1(v, depth + 1) : v);
      });
      return out;
    }
  }
  return null;
}

function byFragments(core: string): string {
  const cand: string[] = [];
  for (const w of words(core)) for (const k of frags.get(w) || []) if (core.includes(k)) cand.push(k);
  if (!cand.length) return core;
  cand.sort((x, y) => y.length - x.length);
  let s = core;
  for (const k of cand) {
    let from = 0;
    for (;;) {
      const i = s.indexOf(k, from);
      if (i < 0) break;
      const b = s[i - 1], e = s[i + k.length];
      if ((b && /[А-Яа-яЁё]/.test(b)) || (e && /[А-Яа-яЁё]/.test(e))) { from = i + 1; continue; }
      const v = exact.get(k)!;
      s = s.slice(0, i) + v + s.slice(i + k.length);
      from = i + v.length;
    }
  }
  return s;
}

// «3 ч», «45 мин», «10 с» — единицы времени после числа
const UNITS: Record<string, [string, string, string, string]> = {   // ч, мин, с, д
  zh: ['小时', '分', '秒', '天'], ja: ['時間', '分', '秒', '日'], ko: ['시간', '분', '초', '일'], hi: ['घं', 'मि', 'से', 'दि'],
  de: ['Std.', 'Min.', 'Sek.', 'Tg.'], ar: ['س', 'د', 'ث', 'ي'], vi: ['giờ', 'phút', 'giây', 'ngày'], id: ['j', 'mnt', 'dtk', 'h'], tr: ['sa', 'dk', 'sn', 'g'],
};
const UNIT_RX = /^([\d\s.,:]+)\s*(ч|час(?:а|ов)?|мин|с|сек|д|дн(?:я|ей)?)\.?$/;
const BIG_RX = /^([+−-]?[\d\s.,]+)\s*(тыс|млн|млрд|трлн|км|м)\.?(\s*[A-Za-z🪙]*)$/;
const BIG: Record<string, string> = { 'тыс': 'K', 'млн': 'M', 'млрд': 'B', 'трлн': 'T', 'км': 'km', 'м': 'm' };
const BIG_DE: Record<string, string> = { 'тыс': 'Tsd.', 'млн': 'Mio.', 'млрд': 'Mrd.', 'трлн': 'Bio.' };
function unitTr(core: string): string | null {
  const b = BIG_RX.exec(core);
  if (b) return b[1]!.trim() + ' ' + ((currentLang() === 'de' ? BIG_DE[b[2]!] : '') || BIG[b[2]!]) + (b[3] || '');
  const m = UNIT_RX.exec(core);
  if (!m) return null;
  const u = UNITS[currentLang()] || ['h', 'min', 's', 'd'];
  const i = /^ч|^час/.test(m[2]!) ? 0 : m[2] === 'мин' ? 1 : /^с/.test(m[2]!) ? 2 : 3;
  return m[1]!.trim() + ' ' + u[i];
}

function tr1(core: string, depth: number): string {
  const ex = exact.get(core);
  if (ex != null) return ex;
  const un = unitTr(core);
  if (un != null) return un;
  // «🏰 Крепость» / «Крепость:» — знак впереди или в конце
  const m = /^([^А-Яа-яЁё{]*?)([А-Яа-яЁё][\s\S]*?)([^А-Яа-яЁё]*)$/.exec(core);
  if (m && (m[1] || m[3])) { const ex2 = exact.get(norm(m[2]!)); if (ex2 != null) return m[1] + ex2 + m[3]; }
  const bp = byPattern(core, depth);
  if (bp != null) return bp;
  // «Земля короля · цена 800 млн G · поселенцев: 1» — склейка из нескольких строк: переводим части
  if (depth < 3) for (const sep of [' · ', '\n', ' — ', ': ', ', ']) {
    if (!core.includes(sep)) continue;
    const parts = core.split(sep);
    const out = parts.map((x) => (CYR.test(x) ? tr1(x.trim(), depth + 1) : x));
    if (out.some((x, i) => x !== parts[i])) return out.join(sep);
  }
  return byFragments(core);
}

/** Перевод произвольной строки интерфейса (для русского — как есть). */
export function trDom(s: string): string {
  if (!on || !s || !CYR.test(s)) return s;
  const c = cache.get(s);
  if (c != null) return c;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
  const core = norm(m[2]!);
  let r = s;
  if (core.split('\n').length > 1 && !exact.has(core) && !byPattern(core, 0)) {
    r = m[1] + core.split('\n').map((l) => (CYR.test(l) ? tr1(l.trim(), 0) : l)).join('\n') + m[3];
  } else {
    const t = tr1(core, 0);
    if (t !== core) r = m[1] + t + m[3];
  }
  if (cache.size > 20000) cache.clear();
  cache.set(s, r);
  if (r !== s && CYR.test(r)) miss(r);
  else if (r === s) miss(core);
  return r;
}

// Что осталось по-русски (для проверки): window.__i18nMiss
const MISS = new Set<string>();
function miss(s: string): void { if (MISS.size < 3000) MISS.add(s); }

const SKIP = '.kg-lm, .hv-b, input, textarea, script, style, [data-noi18n], [contenteditable="true"]';
const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];

function doText(n: Text): void {
  const v = n.data;
  if (!v || !CYR.test(v)) return;
  const p = n.parentElement;
  if (!p || p.closest(SKIP)) return;
  // заголовок переписки: имена NPC (рыцари) переводим, ники игроков — нет (только точное совпадение с таблицей)
  if (p.closest('.kg-lhead')) { if (!on) return; const m = /^([^\p{L}]*)([\s\S]*?)(\s*)$/u.exec(v)!; const ex = exact.get(norm(m[2]!)); if (ex != null) n.data = m[1] + ex + m[3]; return; }
  const r = trDom(v);
  if (r !== v) n.data = r;
}
function doAttrs(el: Element): void {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v && CYR.test(v) && !el.closest('[data-noi18n]')) { const r = trDom(v); if (r !== v) el.setAttribute(a, r); }
  }
  if (el instanceof HTMLInputElement && (el.type === 'button' || el.type === 'submit') && CYR.test(el.value)) el.value = trDom(el.value);
}
function doTree(root: Node): void {
  if (root.nodeType === 3) { doText(root as Text); return; }
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
  const el = root as Element;
  if (root.nodeType === 1) { if (el.closest('[data-noi18n]')) return; doAttrs(el); }
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) doText(n as Text);
  if ('querySelectorAll' in root) (root as ParentNode).querySelectorAll('[title],[placeholder],[aria-label],[alt],input[type=button],input[type=submit]').forEach(doAttrs);
  if (root.nodeType === 1 && el.id === 'kg-gearmenu') mountPicker(el as HTMLElement);
  else if ('querySelector' in root) { const g = (root as ParentNode).querySelector('#kg-gearmenu'); if (g) mountPicker(g as HTMLElement); }
}

function observe(): void {
  const mo = new MutationObserver((list) => {
    for (const r of list) {
      if (r.type === 'characterData') doText(r.target as Text);
      else if (r.type === 'attributes') doAttrs(r.target as Element);
      else r.addedNodes.forEach(doTree);
    }
  });
  mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  doTree(document.documentElement);
}

function patchCanvas(): void {
  const wrap = (proto: Record<string, unknown> | undefined): void => {
    if (!proto) return;
    for (const fn of ['fillText', 'strokeText', 'measureText']) {
      const orig = proto[fn] as ((this: unknown, ...a: unknown[]) => unknown) | undefined;
      if (typeof orig !== 'function') continue;
      proto[fn] = function (this: unknown, text: unknown, ...rest: unknown[]) {
        return orig.call(this, typeof text === 'string' ? trDom(text) : text, ...rest);
      };
    }
  };
  try { wrap(CanvasRenderingContext2D.prototype as unknown as Record<string, unknown>); } catch { /* */ }
  try { if (typeof OffscreenCanvasRenderingContext2D !== 'undefined') wrap(OffscreenCanvasRenderingContext2D.prototype as unknown as Record<string, unknown>); } catch { /* */ }
}

function patchPopups(): void {
  const w = window as unknown as Record<string, unknown>;
  for (const fn of ['alert', 'confirm', 'prompt']) {
    const orig = w[fn] as ((...a: unknown[]) => unknown) | undefined;
    if (typeof orig !== 'function') continue;
    w[fn] = (msg?: unknown, ...rest: unknown[]) => orig.call(window, typeof msg === 'string' ? trDom(msg) : msg, ...rest);
  }
  try {
    const tg = (window as unknown as { Telegram?: { WebApp?: Record<string, unknown> } }).Telegram?.WebApp;
    if (!tg) return;
    for (const fn of ['showAlert', 'showConfirm']) {
      const orig = tg[fn] as ((...a: unknown[]) => unknown) | undefined;
      if (typeof orig === 'function') tg[fn] = (msg: unknown, ...rest: unknown[]) => orig.call(tg, typeof msg === 'string' ? trDom(msg) : msg, ...rest);
    }
    const sp = tg.showPopup as ((p: Record<string, unknown>, ...a: unknown[]) => unknown) | undefined;
    if (typeof sp === 'function') {
      tg.showPopup = (p: Record<string, unknown>, ...rest: unknown[]) => {
        try {
          const q = { ...p };
          if (typeof q.title === 'string') q.title = trDom(q.title);
          if (typeof q.message === 'string') q.message = trDom(q.message);
          if (Array.isArray(q.buttons)) q.buttons = q.buttons.map((b: Record<string, unknown>) => (b && typeof b.text === 'string' ? { ...b, text: trDom(b.text) } : b));
          return sp.call(tg, q, ...rest);
        } catch { return sp.call(tg, p, ...rest); }
      };
    }
  } catch { /* */ }
}

// ── Переключатель языка (⚙️) ─────────────────────────────────────────────────────────────────────
const NAMES: Record<Lang, string> = {
  en: 'English', ru: 'Русский', es: 'Español', pt: 'Português', zh: '中文', ja: '日本語',
  ko: '한국어', hi: 'हिन्दी', id: 'Indonesia', vi: 'Tiếng Việt', ar: 'العربية', tr: 'Türkçe', de: 'Deutsch',
};
/** Порядок в списке выбора. */
const PICK: Lang[] = ['en', 'de', 'ru', 'es', 'pt', 'tr', 'id', 'vi', 'hi', 'zh', 'ja', 'ko', 'ar'];
const FLAG_FILE: Record<Lang, string> = { en: 'gb', ru: 'ru', es: 'es', pt: 'br', zh: 'cn', ja: 'jp', ko: 'kr', hi: 'in', id: 'id', vi: 'vn', ar: 'sa', tr: 'tr', de: 'de' };
const BASE = String(((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) || '/');
const flag = (l: Lang): string => `<img class="lgp-f" src="${BASE}assets/flags/${FLAG_FILE[l]}.png" alt="" draggable="false">`;
// 22.10: флаги списка грузим только при его открытии, а не при входе в мир.
const flagLazy = (l: Lang): string => `<img class="lgp-f" data-src="${BASE}assets/flags/${FLAG_FILE[l]}.png" alt="" draggable="false">`;

function css(): void {
  if (document.getElementById('lgp-css')) return;
  const s = document.createElement('style');
  s.id = 'lgp-css';
  s.textContent = `
.lgp-row{display:flex;align-items:center;gap:8px;justify-content:space-between}
.lgp-cur{display:inline-flex;align-items:center;gap:6px}
.lgp-f{width:20px;height:15px;object-fit:cover;border-radius:2px;flex:0 0 auto;box-shadow:0 0 0 1px rgba(0,0,0,.35)}
.lgp-grid{display:none;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:6px 0 2px}
.lgp-grid.open{display:grid}
@media (min-width:560px){.lgp-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
.lgp-grid button{display:flex;align-items:center;gap:7px;min-width:0;padding:7px 8px;border-radius:9px;border:1px solid rgba(255,214,120,.25);background:rgba(20,16,10,.55);color:#f3e6c4;font:600 13px/1.15 system-ui,sans-serif;cursor:pointer;text-align:start}
.lgp-grid button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lgp-grid button.on{border-color:#ffd46b;background:rgba(120,84,20,.6)}
`;
  document.head.appendChild(s);
}

function mountPicker(menu: HTMLElement): void {
  if (menu.querySelector('.lgp-wrap')) return;
  css();
  const cur = currentLang();
  const wrap = document.createElement('div');
  wrap.className = 'lgp-wrap';
  wrap.setAttribute('data-noi18n', '');
  wrap.innerHTML = `<button class="kg-gm-item lgp-row" type="button" data-lgp="toggle"><span>🌐 Language</span><span class="lgp-cur">${flag(cur)}<span>${NAMES[cur]}</span> ▾</span></button>`
    + `<div class="lgp-grid">${PICK.filter((l) => (LANGS as string[]).includes(l)).map((l) => `<button type="button" data-lgp="${l}" class="${l === cur ? 'on' : ''}" lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}">${flagLazy(l)}<span>${NAMES[l]}</span></button>`).join('')}</div>`;
  const before = menu.querySelector('[data-g="min"]');
  if (before) menu.insertBefore(wrap, before); else menu.appendChild(wrap);
  const grid = wrap.querySelector('.lgp-grid') as HTMLElement;
  wrap.addEventListener('pointerdown', (e) => {
    const b = (e.target as HTMLElement).closest('[data-lgp]') as HTMLElement | null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const v = b.dataset.lgp || '';
    if (v === 'toggle') { grid.classList.toggle('open'); if (grid.classList.contains('open')) { grid.querySelectorAll('img[data-src]').forEach((im) => { const i = im as HTMLImageElement; i.src = i.dataset.src || ''; i.removeAttribute('data-src'); }); try { grid.scrollIntoView({ block: 'nearest' }); } catch { /* */ } } return; }
    if (!(LANGS as string[]).includes(v)) return;
    if (v === currentLang()) { grid.classList.remove('open'); return; }
    setLang(v as Lang);
    try { location.reload(); } catch { /* */ }
  });
  wrap.addEventListener('click', (e) => e.stopPropagation());
}

/** Готово к показу интерфейса: таблица языка загружена, перевод DOM включён (для ru — сразу). */
export const domI18nReady: Promise<void> = (async () => {
  const lang = currentLang();
  try {
    if (lang !== 'ru') {
      await i18nReady;   // таблица nl грузится там
      let tab: Table = {};
      try { tab = (await LOAD[lang]()).default; } catch { try { tab = (await LOAD.en()).default; } catch { /* */ } }
      build(Object.assign({}, i18nTable('nl'), tab));
      on = true;
      patchCanvas();
      patchPopups();
    }
  } catch (e) { console.warn('[dom-i18n]', e); }
  const start = (): void => { try { observe(); } catch (e) { console.warn('[dom-i18n] observe', e); } };
  if (on) start();
  else {
    // русский: только переключатель в ⚙️
    const mo = new MutationObserver(() => { const g = document.getElementById('kg-gearmenu'); if (g) mountPicker(g); });
    try { mo.observe(document.documentElement, { subtree: true, childList: true }); } catch { /* */ }
  }
  (window as unknown as { __i18nMiss?: Set<string> }).__i18nMiss = MISS;
})();

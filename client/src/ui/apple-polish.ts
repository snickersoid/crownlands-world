// APL-UI 27.11.2026 (Дрон, «красота интерфейса в стиле iOS»): общий слой для iPhone и iPad в Telegram.
// Всё под классом html.apl (только устройства Apple), стекло — под html.apl-glass (не на слабой графике).
//  1) Стекло: полупрозрачный фон + backdrop-filter (с -webkit-) только у окон и неподвижных плашек HUD.
//     Компас, полосы здоровья и всё, что меняется каждый кадр, без размытия: оно дорогое.
//  2) Safe area: на iPhone игра живёт в рамке ROT-CSS (iframe), а там env(safe-area-inset-*) = 0.
//     Вырезы считаем по родительскому окну и Telegram (safeAreaInset), с учётом поворота рамки, и сдвигаем
//     весь HUD мира (#kg-ov) внутрь безопасной зоны; холст мира остаётся во весь экран.
//  3) haptic() — одна обёртка над Telegram.WebApp.HapticFeedback, не чаще раза в 70 мс.
//  4) Пружинное появление и мягкое закрытие окон (сумка, настройки, торговцы), prefers-reduced-motion — без анимации.
// Выключить на устройстве: localStorage surv:apl=0 (весь слой), surv:apl-glass=0 (только стекло), surv:haptic=0 (вибрация).
// AND-UI 27.11 (Дрон «так же под Андроид»): тот же слой на Android (html.apl.and): safe area с вырезом и нижней панелью
//  (env + Telegram safeAreaInset), пружина окон, без подсветки касаний и «резинки». Стекло — только на сильных ступенях
//  (and-high / and-flag / tab-high). На слабых и средних (and-low / and-mid / tab-mid) — html.and-lite: backdrop-filter
//  снят у всего интерфейса (размытие поверх живого холста считается каждый кадр — дорого на Mali/Adreno).
//  Выключить на Android: surv:and=0 (весь слой), surv:and-lite=0 (оставить размытие), surv:apl-glass=0.
import { Q_LEVEL, WEAK, isLite } from '../environment/quality';
import { aplTier, IS_ANDROID_DEV } from '../environment/gfx-prefs';

export type HapticKind = 'light' | 'medium' | 'heavy' | 'success' | 'error' | 'warning' | 'select';
interface TgHaptic { impactOccurred?: (s: string) => void; notificationOccurred?: (s: string) => void; selectionChanged?: () => void }
interface TgIns { top?: number; bottom?: number; left?: number; right?: number }
interface TgWA { platform?: string; isFullscreen?: boolean; safeAreaInset?: TgIns; contentSafeAreaInset?: TgIns; HapticFeedback?: TgHaptic; onEvent?: (e: string, f: () => void) => void }
type Win = Window & { Telegram?: { WebApp?: TgWA }; __kwRot?: { on: boolean }; __apl?: unknown };
interface Ins { t: number; r: number; b: number; l: number }

const ls = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const wa = (w: Window = window): TgWA | undefined => (w as Win).Telegram?.WebApp;

let hImp = 0, hNote = 0;
/** Вибрация Telegram. Удары, подбор, покупка, окна. Не чаще ~70 мс (отдельно для толчков и уведомлений). */
export function haptic(k: HapticKind = 'light'): void {
  try {
    const now = performance.now();
    const note = k === 'success' || k === 'error' || k === 'warning';
    if (note) { if (now - hNote < 70) return; hNote = now; } else { if (now - hImp < 70 || now - hNote < 70) return; hImp = now; }
    if (ls('surv:haptic') === '0') return;
    const H = wa()?.HapticFeedback; if (!H) return;
    if (k === 'select') H.selectionChanged?.();
    else if (note) H.notificationOccurred?.(k);
    else H.impactOccurred?.(k);
  } catch { /* */ }
}

/** iPhone, iPad (в том числе iPadOS «как Mac»), Telegram на iOS/macOS. */
export function isApple(): boolean {
  try {
    const f = ls('surv:apl'); if (f === '0') return false; if (f === '1') return true;
    if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) return true;
    if (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1) return true;
    const p = String(wa()?.platform || '');
    return p === 'ios' || p === 'macos';
  } catch { return false; }
}

/** Android (Chrome/WebView), AND-UI. */
export function isAndroid(): boolean {
  try { const f = ls('surv:and'); if (f === '0') return false; return IS_ANDROID_DEV || String(wa()?.platform || '') === 'android'; } catch { return false; }
}
const AND_STRONG = ['and-high', 'and-flag', 'tab-high'];
function glassOk(): boolean {
  return false;   // PERF-BACK 27.11: стекло (backdrop-filter поверх мира) выключено — тормозит на телефонах
  if (ls('surv:apl-glass') === '0') return false;
  if (!isApple() && !AND_STRONG.includes(String(aplTier() || ''))) return false;   // AND-UI: стекло на Android — только сильные ступени
  if (WEAK || (Q_LEVEL === 0 && isLite())) return false;   // слабая ступень графики — без размытия
  try { if (matchMedia('(prefers-reduced-transparency: reduce)').matches) return false; } catch { /* */ }
  try { return CSS.supports('(-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))'); } catch { return false; }
}

// ── safe area ────────────────────────────────────────────────────────────────────
const probes = new WeakMap<Document, HTMLElement>();
function envIns(doc: Document): Ins {
  try {
    let p = probes.get(doc);
    if (!p || !p.isConnected) {
      p = doc.createElement('div');
      p.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;box-sizing:content-box;' +
        'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
      doc.body.appendChild(p); probes.set(doc, p);
    }
    const s = getComputedStyle(p);
    return { t: parseFloat(s.paddingTop) || 0, r: parseFloat(s.paddingRight) || 0, b: parseFloat(s.paddingBottom) || 0, l: parseFloat(s.paddingLeft) || 0 };
  } catch { return { t: 0, r: 0, b: 0, l: 0 }; }
}
let satProbe: HTMLElement | null = null;
function kgSat(): number {   // --kg-sat из index.html (строка состояния Telegram) — верх HUD уже опущен на неё
  try {
    if (!satProbe?.isConnected) {
      satProbe = document.createElement('div');
      satProbe.style.cssText = 'position:fixed;left:0;top:var(--kg-sat,0px);width:0;height:0;visibility:hidden;pointer-events:none';
      document.body.appendChild(satProbe);
    }
    return satProbe.getBoundingClientRect().top || 0;
  } catch { return 0; }
}
const mx = (a: Ins, b: Ins): Ins => ({ t: Math.max(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b), l: Math.max(a.l, b.l) });
function tgPhys(w: TgWA | undefined): Ins {
  const s = w?.safeAreaInset || {};
  return { t: w?.isFullscreen ? Number(s.top) || 0 : 0, r: Number(s.right) || 0, b: Number(s.bottom) || 0, l: Number(s.left) || 0 };
}
/** Вырезы экрана в координатах игры. В рамке ROT-CSS — по родительскому окну и с поворотом на 90° (верх игры — правый край телефона). */
function gameIns(): Ins {
  let P: Win | null = null;
  try { if (window.parent !== window && (window.parent as Win).__kwRot) P = window.parent as Win; } catch { /* */ }
  if (!P) return mx(envIns(document), tgPhys(wa()));
  const ph = mx(envIns(P.document), tgPhys(wa(P)));
  return P.__kwRot?.on ? { t: ph.r, r: ph.b, b: ph.l, l: ph.t } : ph;
}

let lastKey = '';
function applyIns(): void {
  const root = document.documentElement;
  const g = gameIns(), loc = envIns(document), sat = kgSat();
  const R = Math.round;
  // Что HUD мира уже учитывает сам: низ — env(bottom), верх — --kg-sat; лево и право — ничего.
  const x = { t: Math.max(0, R(g.t - Math.max(loc.t, sat))), r: R(g.r), b: Math.max(0, R(g.b - loc.b)), l: R(g.l) };
  // AND-FULL 27.11 (Дрон, игрок Артур: «игра не на весь экран»): на Android окно мира не сжимаем — без рамки ROT-CSS
  // Telegram отдаёт вырезы с запасом, мир съезжал вправо-вниз и сбоку просвечивало лобби. HUD сам учитывает --kg-sat и env().
  if (root.classList.contains('and')) { x.t = 0; x.r = 0; x.b = 0; x.l = 0; }
  const key = [g.t, g.r, g.b, g.l, x.t, x.b].map(R).join(',');
  if (key === lastKey) return; lastKey = key;
  const set = (k: string, v: number): void => root.style.setProperty(k, v + 'px');
  set('--apl-sat', R(g.t)); set('--apl-sar', R(g.r)); set('--apl-sab', R(g.b)); set('--apl-sal', R(g.l));
  set('--apl-xt', x.t); set('--apl-xr', x.r); set('--apl-xb', x.b); set('--apl-xl', x.l);
  root.classList.toggle('apl-ins', x.t + x.r + x.b + x.l > 0);
  (window as Win).__apl = { g, x, loc, sat };
}

// ── окна: пружинное появление, мягкое закрытие, вибрация ─────────────────────────────
const WIN_SEL = '#kg-ov .kg-hwin,#kg-ov .kg-noob,#kg-ov .kg-lord,#kg-ov .kg-gearmenu,.sg-full,.sgc-ov';
const watched = new WeakSet<HTMLElement>();
const opened = new WeakMap<HTMLElement, string>();   // окно открыто → его display
let tapAt = 0;
const reduced = (): boolean => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const byClass = (el: HTMLElement): boolean => !el.classList.contains('sg-full') && !el.classList.contains('sgc-ov');
function wants(el: HTMLElement): boolean {   // открыто ли окно по замыслу кода игры (без нашего класса закрытия)
  if (byClass(el)) return el.classList.contains('open');
  const d = el.style.display; return !!d && d !== 'none';
}
function onWin(el: HTMLElement): void {
  const on = wants(el), was = opened.has(el);
  if (on === was) return;
  if (on) {
    if (el.classList.contains('apl-cl')) el.classList.remove('apl-cl');
    opened.set(el, getComputedStyle(el).display || 'flex');
    if (performance.now() - tapAt < 700) haptic('light');   // окно открыл игрок, а не сервер
    return;
  }
  const d = opened.get(el) || 'flex'; opened.delete(el);
  if (reduced() || !el.isConnected) return;
  el.style.setProperty('--apl-d', d);
  el.classList.add('apl-cl');
  window.setTimeout(() => { if (!opened.has(el)) el.classList.remove('apl-cl'); }, 170);
}
function scanWins(): void {
  document.querySelectorAll<HTMLElement>(WIN_SEL).forEach((el) => {
    if (watched.has(el)) return;
    watched.add(el);
    if (wants(el)) opened.set(el, getComputedStyle(el).display || 'flex');
    new MutationObserver(() => onWin(el)).observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
  });
}

const SPRING = 'cubic-bezier(.34,1.45,.64,1)';
const GOLD_GLASS = 'linear-gradient(180deg,rgba(44,31,17,.66),rgba(19,14,8,.80))';
const ORN = (s: number, o: number): string => ['tl', 'tr', 'bl', 'br'].map((c) => `url(assets/icons/empire/orn-${c}.webp?v=c20261018) ${c[1] === 'l' ? 'left' : 'right'} ${o}px ${c[0] === 't' ? 'top' : 'bottom'} ${o}px/${s}px no-repeat`).join(',');
const BLUR = (r: number, s = 1.5): string => `-webkit-backdrop-filter:blur(${r}px) saturate(${s});backdrop-filter:blur(${r}px) saturate(${s})`;
const WINS = '#kg-ov .kg-hwin,#kg-ov .kg-noob,#kg-ov .kg-lord,#kg-ov .kg-gearmenu';

const CSS_TEXT = `
html.apl{-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%;text-size-adjust:100%}
html.apl,html.apl body{overscroll-behavior:none}
html.apl *{-webkit-tap-highlight-color:transparent}
html.apl #kg-ov,html.apl #kg-ov *,html.apl .sg-full,html.apl .sg-full *,html.apl .sgc-ov,html.apl .sgc-ov *{-webkit-touch-callout:none}
html.apl #kg-ov,html.apl .sg-full,html.apl .sgc-ov{-webkit-user-select:none;user-select:none}
html.apl input,html.apl textarea,html.apl [contenteditable="true"]{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default}
html.apl #kg-ov .kg-res b,html.apl #kg-ov .kg-hp span,html.apl #kg-ov .kg-clock{font-variant-numeric:tabular-nums}

/* safe area: HUD мира внутри безопасной зоны, холст — во весь экран (PlayCanvas FILL_WINDOW сам ставит ему размер окна) */
html.apl.apl-ins #kg-ov{left:var(--apl-xl,0px);right:var(--apl-xr,0px);top:var(--apl-xt,0px);bottom:var(--apl-xb,0px);overflow:visible}
html.apl.apl-ins #kg-ov #kg3d-canvas{left:calc(-1 * var(--apl-xl,0px));top:calc(-1 * var(--apl-xt,0px));right:auto;bottom:auto}
html.apl.apl-ins #kg-ov #kg-load{margin:calc(-1 * var(--apl-xt,0px)) calc(-1 * var(--apl-xr,0px)) calc(-1 * var(--apl-xb,0px)) calc(-1 * var(--apl-xl,0px))}
html.apl .sg-full{padding-left:max(8px,var(--apl-sal,0px));padding-right:max(8px,var(--apl-sar,0px));padding-bottom:max(3px,var(--apl-sab,0px))}
html.apl .sgc-ov{padding-left:var(--apl-sal,0px);padding-right:var(--apl-sar,0px);padding-bottom:max(2px,var(--apl-sab,0px))}

/* пружина: появление окон */
@keyframes aplIn{from{opacity:0;scale:.9}to{opacity:1;scale:1}}
@keyframes aplUp{from{opacity:0;translate:0 26px}to{opacity:1;translate:0 0}}
@keyframes aplOut{from{opacity:1;scale:1}to{opacity:0;scale:.94}}
@keyframes aplDown{from{opacity:1;translate:0 0}to{opacity:0;translate:0 18px}}
@keyframes aplFade{from{opacity:0}to{opacity:1}}
html.apl ${WINS.split(',').map((s) => s + '.open').join(',')}{animation:aplIn .36s ${SPRING} both;transform-origin:50% 50%}
html.apl .sg-full{animation:aplUp .34s ${SPRING} both}
html.apl .sgc-ov{animation:aplFade .18s ease-out both}
html.apl .sgc-ov .sgc-box{animation:aplIn .34s ${SPRING} both}
html.apl .apl-cl{display:var(--apl-d,flex)!important;pointer-events:none!important;animation:aplOut .16s cubic-bezier(.4,0,1,1) both!important}
html.apl .sg-full.apl-cl{animation-name:aplDown!important}
@media (prefers-reduced-motion:reduce){
  html.apl ${WINS.split(',').map((s) => s + '.open').join(',')},html.apl .sg-full,html.apl .sgc-ov,html.apl .sgc-ov .sgc-box{animation:none}
  html.apl .apl-cl{display:none!important}
}

/* стекло: окна и неподвижные плашки (не на слабой графике) */
html.apl.apl-glass ${WINS.split(',').map((x) => x + ':not(.kg-hfull)').join(',html.apl.apl-glass ')}{
  background:${ORN(26, 2)},${GOLD_GLASS};${BLUR(18, 1.6)}}
html.apl.apl-glass #kg-ov #kg-inv{background:linear-gradient(180deg,rgba(74,50,28,.72),rgba(42,28,16,.80))!important}
html.apl.apl-glass .sgc-ov .sgc-box{background:${GOLD_GLASS};${BLUR(18, 1.6)}}
html.apl.apl-glass .sgc-ov{background:rgba(0,0,0,.45)}
html.apl.apl-glass #kg-ov .kg-res{background:rgba(28,20,11,.72)}
html.apl.apl-glass #kg-ov .kg-clock{background:rgba(28,20,11,.66)}
/* AND-UI: слабый и средний Android — без размытия под интерфейсом (фон плашек и окон остаётся полупрозрачным) */
html.and-lite *,html.and-lite *::before,html.and-lite *::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
`;

let inited = false;
/** Подключить один раз при старте игры (main.ts). iPhone/iPad и Android (AND-UI); на ПК ничего не делает, кроме haptic(). */
export function initApplePolish(): void {
  if (inited || typeof document === 'undefined') return;
  inited = true;
  const and = !isApple() && isAndroid();   // AND-UI 27.11
  if (!isApple() && !and) return;
  const root = document.documentElement;
  root.classList.add('apl');
  if (and) {
    root.classList.add('and');
    if (ls('surv:and-lite') !== '0' && (WEAK || !AND_STRONG.includes(String(aplTier() || '')))) root.classList.add('and-lite');
  }
  if (glassOk()) root.classList.add('apl-glass');
  const st = document.createElement('style'); st.id = 'apl-css'; st.textContent = CSS_TEXT;
  document.head.appendChild(st);
  document.addEventListener('pointerdown', () => { tapAt = performance.now(); }, { capture: true, passive: true });
  const go = (): void => { if (document.body) applyIns(); };
  const relay = (): void => { go(); window.setTimeout(go, 300); window.setTimeout(go, 900); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
  window.addEventListener('resize', relay);
  window.addEventListener('orientationchange', relay);
  try { screen.orientation?.addEventListener('change', relay); } catch { /* */ }
  const w = wa();
  try { for (const e of ['fullscreenChanged', 'safeAreaChanged', 'contentSafeAreaChanged', 'viewportChanged']) w?.onEvent?.(e, relay); } catch { /* */ }
  // Окна создаются по ходу игры (торговцы — при первом открытии): ищем новые раз в 1,5 с, дальше — только наблюдатель на самом окне.
  window.setInterval(() => { scanWins(); go(); }, 1500);
}

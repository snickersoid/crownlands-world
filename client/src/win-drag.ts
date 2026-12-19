// Дрон 11.11.2026: «окно лошади и вообще все окна можно передвигать».
// Общий перетаскиватель: тянуть окно за верхнюю полосу (заголовок), кнопки и поля не мешают.
// Сдвиг через CSS-свойство translate — складывается с transform самих окон (центровка, выезд), их код не трогаем.
// Двойной тап по заголовку — вернуть окно на место.
import { effZoom } from './ui/ui-zoom';
const GRAB = 52;          // высота зоны захвата от верха окна, px
const MOVE = 8;           // порог, после которого это уже перетаскивание, а не тап
const SKIP = '#wc,#hv-btn,#hv-say,#hv-txt,[data-nodrag]';   // у чата и лошади своё перетаскивание
const ACTIVE = 'button,a,input,textarea,select,option,label,summary,canvas,video,iframe,[contenteditable],[role="button"],[role="slider"],[onclick]';

let cand: { el: HTMLElement; id: number; sx: number; sy: number; ox: number; oy: number; bl: number; bt: number; w: number; z: number } | null = null;
// UIZ-MINUS2 25.11 (Дрон): у окна с CSS zoom («Размер интерфейса») translate тоже умножается на zoom — считаем в px экрана, в стиль делим на zoom
// UIZ-PIN 26.11: на iPhone/Mac (WebKit) currentCSSZoom нет — было 1, окно шло не вровень с пальцем; effZoom считает по стилям
const zoomOf = (el: HTMLElement): number => effZoom(el) || 1;
let dragging = false; let noClickUntil = 0;
let lastTap: { el: HTMLElement; t: number } | null = null;

const vw = (): number => document.documentElement.clientWidth || innerWidth;
const vh = (): number => document.documentElement.clientHeight || innerHeight;
const off = (el: HTMLElement): [number, number] => {
  const m = /^(-?[\d.]+)px(?:\s+(-?[\d.]+)px)?/.exec(el.style.getPropertyValue('translate') || '');
  return m ? [Number(m[1]) || 0, Number(m[2]) || 0] : [0, 0];
};
const setOff = (el: HTMLElement, x: number, y: number): void => {
  if (Math.abs(x) < 1 && Math.abs(y) < 1) el.style.removeProperty('translate');
  else el.style.setProperty('translate', Math.round(x) + 'px ' + Math.round(y) + 'px');
};
const opaque = (cs: CSSStyleDeclaration): boolean => {
  if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
  const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor || ''); if (!m) return false;
  const p = m[1].split(',').map((s) => Number(s.trim()));
  return p.length < 4 || p[3] > 0.3;
};
const fullScreen = (r: DOMRect): boolean => r.width >= vw() * 0.97 && r.height >= vh() * 0.93;
const scrollable = (el: HTMLElement, cs: CSSStyleDeclaration): boolean => /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2;

/** Окно, за которое тянут: позиционированная (fixed/absolute) или лежащая на полноэкранной подложке панель с фоном. */
function findWin(t: HTMLElement): HTMLElement | null {
  let innerScroll = false;
  for (let el: HTMLElement | null = t; el && el !== document.body; el = el.parentElement) {
    const cs = getComputedStyle(el);
    const par = el.parentElement;
    const onBackdrop = !!par && par !== document.body && getComputedStyle(par).position === 'fixed' && fullScreen(par.getBoundingClientRect());
    if (cs.position === 'fixed' || cs.position === 'absolute' || onBackdrop) {
      const r = el.getBoundingClientRect();
      if (r.width >= 120 && r.height >= 60 && !fullScreen(r) && opaque(cs)) {
        if (innerScroll) return null;                                  // тянут внутри прокручиваемого списка — это прокрутка
        if (scrollable(el, cs) && el.scrollTop > 2) return null;       // само окно прокручено: сверху уже не заголовок
        return el;
      }
    }
    if (scrollable(el, cs)) innerScroll = true;
  }
  return null;
}

function onDown(e: PointerEvent): void {
  cand = null; dragging = false;
  if (e.button > 0 || !e.isPrimary) return;
  const t = e.target as HTMLElement | null;
  if (!t || !(t instanceof HTMLElement) || t.closest(SKIP) || t.closest(ACTIVE)) return;
  if (getComputedStyle(t).cursor === 'pointer') return;               // кликабельный div (вкладка, карточка)
  const el = findWin(t); if (!el) return;
  const r = el.getBoundingClientRect();
  if (e.clientY - r.top > Math.min(GRAB, r.height * 0.35)) return;   // тянем только за верх окна
  const z = zoomOf(el), [ox0, oy0] = off(el), ox = ox0 * z, oy = oy0 * z;
  cand = { el, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox, oy, bl: r.left - ox, bt: r.top - oy, w: r.width, z };
}

function onMove(e: PointerEvent): void {
  if (!cand || e.pointerId !== cand.id) return;
  const dx = e.clientX - cand.sx, dy = e.clientY - cand.sy;
  if (!dragging) {
    if (Math.hypot(dx, dy) < MOVE) return;
    dragging = true; document.documentElement.classList.add('wd-drag');
  }
  e.preventDefault(); e.stopPropagation();                           // камера и джойстик под окном не крутятся
  const W = vw(), H = vh(), c = cand;
  const x = Math.max(-c.bl - c.w + 60, Math.min(W - 60 - c.bl, c.ox + dx));   // по бокам видно хотя бы 60px
  const y = Math.max(-c.bt, Math.min(H - 44 - c.bt, c.oy + dy));              // заголовок не уходит за край
  setOff(c.el, x / c.z, y / c.z);
}

function onUp(e: PointerEvent): void {
  if (!cand || e.pointerId !== cand.id) return;
  const el = cand.el;
  if (dragging) { e.preventDefault(); e.stopPropagation(); noClickUntil = Date.now() + 350; lastTap = null; }
  else if (e.type === 'pointerup') {
    const now = Date.now();
    if (lastTap && lastTap.el === el && now - lastTap.t < 320) { setOff(el, 0, 0); lastTap = null; }
    else lastTap = { el, t: now };
  }
  cand = null; dragging = false; document.documentElement.classList.remove('wd-drag');
}

let mounted = false;
export function mountWinDrag(): void {
  if (mounted) return; mounted = true;
  const st = document.createElement('style');
  st.textContent = 'html.wd-drag,html.wd-drag *{-webkit-user-select:none!important;user-select:none!important}';
  document.head.appendChild(st);
  addEventListener('pointerdown', onDown, true);
  addEventListener('pointermove', onMove, true);
  addEventListener('pointerup', onUp, true);
  addEventListener('pointercancel', onUp, true);
  // на телефоне не даём странице прокрутиться, пока палец на заголовке окна
  addEventListener('touchmove', (e) => { if (cand) e.preventDefault(); }, { capture: true, passive: false });
  addEventListener('click', (e) => { if (Date.now() < noClickUntil) { e.preventDefault(); e.stopPropagation(); } }, true);
}

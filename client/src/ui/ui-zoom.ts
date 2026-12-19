// Дрон 19.10: «Размер интерфейса» в ⚙️ — кнопки, полосы, значки и окна мира крупнее на 0…100%.
// Делается CSS zoom у слоёв #kg-ov (кроме 3D-холста, надписей над миром и экрана загрузки), стиль в kingdoms.ts (.kg-uiz).
// Места, где кнопку ставят по координатам экрана (px), делят их на effZoom(el). Вернуть: ползунок = 0.
const UIZ_KEY = 'surv:kw-uiz-v1';
export const UIZ_MIN = -40;   // Дрон 25.11 (UIZ-MINUS): ползунок ниже нуля — интерфейс мельче

export function uiZoomPct(): number {
  // Дрон 25.11 (UIZ-MINUS): можно и мельче — до −40% (×0.6)
  try { const v = Math.round(Number(localStorage.getItem(UIZ_KEY) || 0)); return Number.isFinite(v) ? Math.max(UIZ_MIN, Math.min(100, v)) : 0; } catch { return 0; }
}

// Дрон 20.10: под каждый экран свой потолок — ползунок 100% = самое крупное, что влезает: телефон ×1.25…1.4, планшет и компьютер ×2.
function uizMax(): number {
  const w = window.innerWidth || 390, h = window.innerHeight || 700;
  return Math.max(1.25, Math.min(2, w / 280, h / 400));
}
function uizFactor(): number { const p = uiZoomPct(); return p < 0 ? 1 + p / 100 : 1 + (p / 100) * (uizMax() - 1); }

let uizResizeOn = false;
export function applyUiZoom(): void {
  const ov = document.getElementById('kg-ov');
  if (!ov) return;
  const p = uiZoomPct();
  ov.classList.toggle('kg-uiz', p !== 0);
  ov.style.setProperty('--kg-uiz', uizFactor().toFixed(3));
  startFit(ov);
  if (!uizResizeOn) {
    uizResizeOn = true;
    // поворот экрана: потолок другой — меняем zoom и ещё раз зовём resize, чтобы кнопки встали уже по новому
    window.addEventListener('resize', () => {
      const o = document.getElementById('kg-ov'), v = uizFactor().toFixed(3);
      if (o && uiZoomPct() !== 0 && o.style.getPropertyValue('--kg-uiz') !== v) { o.style.setProperty('--kg-uiz', v); window.setTimeout(() => window.dispatchEvent(new Event('resize')), 0); }
      fitSoon(0);
    });
  }
  try { window.dispatchEvent(new Event('resize')); } catch { /* */ }   // вынесенные кнопки, веер и плашки пересчитывают места
  fitSoon(0);
}

export function setUiZoomPct(p: number): void {
  try { localStorage.setItem(UIZ_KEY, String(Math.max(UIZ_MIN, Math.min(100, Math.round(p))))); } catch { /* */ }
  applyUiZoom();
}

// Дрон 20.10: окна, которые в крупном интерфейсе не влезают в экран, ужимаются по экрану и листаются внутри.
const FIT_SEL = '.kg-hwin,.kg-noob,.kg-lord,.kg-gearmenu,.kg-cbox,.kg-palette,.kg-panel,.kg-foe,.kg-land,.kg-set,.kg-herowin,#kg-inv,#kg-cq,#nl-root .nl-card';
const FIT_M = 6;   // отступ от края экрана, px экрана
let fitOv: HTMLElement | null = null, fitMo: MutationObserver | null = null, fitT = 0, fitLast = 0;

function startFit(ov: HTMLElement): void {
  if (fitOv === ov) return;
  fitMo?.disconnect();
  fitOv = ov;
  fitMo = new MutationObserver(() => { fitSoon(250); window.setTimeout(() => fitSoon(0), 520); });   // второй раз — когда окно доиграло появление
  fitMo.observe(ov, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
}
function fitSoon(gap: number): void {
  if (fitT) return;
  const wait = Math.max(0, fitLast + gap - Date.now());
  fitT = window.setTimeout(() => { fitT = 0; requestAnimationFrame(fitAll); }, wait);
}
function fitAll(): void {
  fitLast = Date.now();
  const ov = fitOv;
  if (!ov || !ov.isConnected) return;
  const W = window.innerWidth, H = window.innerHeight;
  const els = new Set<HTMLElement>(ov.querySelectorAll<HTMLElement>(FIT_SEL));
  ov.querySelectorAll<HTMLElement>('.kg-foe-h').forEach((h) => { if (h.parentElement && h.parentElement !== ov) els.add(h.parentElement); });   // прочие окна с заголовком и ✕
  els.forEach((el) => {
    const had = el.dataset.uizfit === '1';
    const z = effZoom(el);
    if (!had && z < 1.01) return;
    const st = el.scrollTop;
    if (had) { el.style.removeProperty('max-height'); el.style.removeProperty('max-width'); el.style.removeProperty('overflow-y'); delete el.dataset.uizfit; }
    if (z < 1.01) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') return;
    const span = (a: number, b: number, size: number): number => {   // сколько места есть, px экрана; 0 — влезает
      if (a >= FIT_M && b <= size - FIT_M) return 0;
      if (a >= FIT_M) return size - FIT_M - a;   // прижато сверху/слева — растёт вниз/вправо
      if (b <= size - FIT_M) return b - FIT_M;   // прижато снизу/справа
      return size - 2 * FIT_M;                   // по центру
    };
    const ah = span(r.top, r.bottom, H), aw = span(r.left, r.right, W);
    if (ah > 0 && ah < r.height - 1) { el.style.setProperty('max-height', `${Math.max(120, ah) / z}px`, 'important'); el.style.setProperty('overflow-y', 'auto', 'important'); el.dataset.uizfit = '1'; }
    if (aw > 0 && aw < r.width - 1) { el.style.setProperty('max-width', `${Math.max(160, aw) / z}px`, 'important'); el.dataset.uizfit = '1'; }
    if (st) el.scrollTop = st;
  });
  fitMo?.takeRecords();   // свои правки стиля не считаем за новые окна
}

/** Во сколько раз элемент крупнее на экране (свой zoom × zoom предков): px из координат экрана делить на это. */
export function effZoom(el: Element | null | undefined): number {
  if (!el) return 1;
  const c = (el as unknown as { currentCSSZoom?: number }).currentCSSZoom;
  if (typeof c === 'number' && c > 0 && (c !== 1 || el.getClientRects().length)) return c;   // Дрон 20.10: у скрытого (веер до раскрытия) Chrome даёт 1 — считаем по стилям
  let z = 1;
  for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) {
    const v = parseFloat((getComputedStyle(n) as unknown as { zoom?: string }).zoom || '1');
    if (v > 0) z *= v;
  }
  return z;
}

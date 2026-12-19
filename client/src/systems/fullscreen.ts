// Полноэкранный режим: прячет шапку Telegram и системные панели, чтобы сверху/сбоку
// не было лишнего. Работает через Telegram WebApp API (Bot API 8.0+);
// фолбэк — браузерный Fullscreen API. Предпочтение сохраняется и применяется при загрузке.

interface TgFS {
  isFullscreen?: boolean;
  requestFullscreen?: () => void;
  exitFullscreen?: () => void;
}

function tg(): TgFS | undefined {
  return (window as unknown as { Telegram?: { WebApp?: TgFS } }).Telegram?.WebApp;
}

const KEY = 'surv:fullscreen';

export function fullscreenSupported(): boolean {
  const t = tg();
  if (t && typeof t.requestFullscreen === 'function') return true;
  return typeof document.documentElement.requestFullscreen === 'function';
}

export function isFullscreen(): boolean {
  const t = tg();
  if (t && typeof t.isFullscreen === 'boolean') return t.isFullscreen;
  return !!document.fullscreenElement;
}

export function prefEnabled(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function enterFullscreen(): void { if (!isFullscreen()) enter(); }

function enter(): void {
  const t = tg();
  if (t && typeof t.requestFullscreen === 'function') { try { t.requestFullscreen(); return; } catch { /* */ } }
  // slim 14.10: без жеста браузер отклоняет промис («Permissions check failed») — не пускаем это в unhandledrejection/телеметрию.
  try { void document.documentElement.requestFullscreen?.()?.catch(() => { /* */ }); } catch { /* */ }
}

function exit(): void {
  const t = tg();
  if (t && typeof t.exitFullscreen === 'function') { try { t.exitFullscreen(); return; } catch { /* */ } }
  try { if (document.fullscreenElement) document.exitFullscreen?.(); } catch { /* */ }
}

export function setFullscreen(on: boolean): void {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* */ }
  if (on) enter(); else exit();
}

// Переключить режим; возвращает новое состояние (вкл/выкл).
export function toggleFullscreen(): boolean {
  const next = !isFullscreen();
  setFullscreen(next);
  return next;
}

// Применить сохранённое предпочтение при загрузке (напр. из main.ts после tg.ready()).
export function applyFullscreenPref(): void {
  if (prefEnabled()) enter();
}

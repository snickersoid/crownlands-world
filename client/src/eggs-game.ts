// EGGS-NZ (Олег 24.11.2026): мини-игра «Яйца Василиска» из Basilisk — и в «Новых Землях».
// Игра та же (basilisk.test.crownville.online/eggs/, на 46), открывается поверх мира во весь экран.
// Вход: игре передаётся initData мира (postMessage 'eggs-auth'), сервер Basilisk проверяет его подписью Telegram
// и кладёт пойманные яйца на баланс игрока в Basilisk (зелёные и золотые; золотые решает сервер, ~1 из 60, до 10 в сутки).
// Пока игра открыта — мир не перезагружается на новую сборку (флаг «Позже» soft-update).

const EGGS_URL = 'https://basilisk.test.crownville.online/eggs/?from=nz';
const EGGS_ORIGIN = 'https://basilisk.test.crownville.online';

type TgW = {
  initData?: string; isFullscreen?: boolean;
  safeAreaInset?: Record<string, number>; contentSafeAreaInset?: Record<string, number>;
  HapticFeedback?: { impactOccurred?: (s: string) => void; notificationOccurred?: (s: string) => void };
};
const tg = (): TgW | undefined => (window as unknown as { Telegram?: { WebApp?: TgW } }).Telegram?.WebApp;
const W = (): { __ceUpdLater?: number } => window as unknown as { __ceUpdLater?: number };

let box: HTMLDivElement | null = null;
let frame: HTMLIFrameElement | null = null;
let updWas = 0;

function sendAuth(): void {
  const w = tg();
  try {
    frame?.contentWindow?.postMessage({ type: 'eggs-auth', initData: String(w?.initData || ''), safe: w?.safeAreaInset || {}, content: w?.contentSafeAreaInset || {} }, EGGS_ORIGIN);
  } catch { /* */ }
}

function onMsg(e: MessageEvent): void {
  if (e.origin !== EGGS_ORIGIN || !frame || e.source !== frame.contentWindow) return;
  const d = e.data as { type?: string; kind?: string } | null;
  if (!d) return;
  if (d.type === 'eggs-ready') sendAuth();
  else if (d.type === 'eggs-haptic') {
    const h = tg()?.HapticFeedback;
    try { if (d.kind === 'error' || d.kind === 'success' || d.kind === 'warning') h?.notificationOccurred?.(d.kind); else h?.impactOccurred?.(d.kind === 'heavy' ? 'heavy' : 'light'); } catch { /* */ }
  }
}

export function eggsGameClose(): void {
  if (!box) return;
  try { frame?.contentWindow?.postMessage({ type: 'eggs-close' }, EGGS_ORIGIN); } catch { /* */ }
  box.remove(); box = null; frame = null;
  window.removeEventListener('message', onMsg);
  const w = W(); w.__ceUpdLater = updWas;
}

export function eggsGameOpen(): void {
  if (box) return;
  const b = document.createElement('div');
  b.id = 'eggs-nz';
  b.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#0d0a06;display:flex;align-items:stretch;justify-content:stretch;touch-action:none';
  const f = document.createElement('iframe');
  f.src = EGGS_URL;
  f.title = 'Яйца Василиска';
  f.setAttribute('allow', 'autoplay; fullscreen; vibrate');
  f.style.cssText = 'flex:1 1 auto;width:100%;height:100%;border:0;display:block;background:#0d0a06';
  const x = document.createElement('button');
  x.id = 'eggs-nz-close'; x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Закрыть');
  // посередине верха: углы заняты кнопками Telegram «Закрыть» и «⌄ ⋮»
  x.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);top:calc(var(--tg-safe-area-inset-top,0px) + 6px);z-index:2;width:38px;height:38px;border-radius:50%;border:1px solid rgba(232,196,74,.8);background:rgba(20,14,6,.72);color:#ffe6a0;font:800 18px/1 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0';
  x.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); eggsGameClose(); });
  b.appendChild(f); b.appendChild(x);
  document.body.appendChild(b);
  box = b; frame = f;
  window.addEventListener('message', onMsg);
  f.addEventListener('load', () => sendAuth());
  const w = W(); updWas = w.__ceUpdLater || 0; w.__ceUpdLater = Date.now() + 6 * 3600 * 1000;
}

export const eggsGameIsOpen = (): boolean => !!box;

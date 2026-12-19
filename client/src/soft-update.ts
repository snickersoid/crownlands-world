// CE-UX (Claude 03.11): мягкое обновление. Раньше новая версия подхватывалась только перезаходом, а при выкладке игроки
// видели «зависание». Теперь клиент раз в 5 минут (и при возврате в игру) читает version.json; если сборка новее —
// показывает плашку «Доступна новая версия» с кнопкой. Страницу сам НИКОГДА не перезагружает.
// UPD-LATER 18.11 (jeybo1: «вылезло обновление посреди босса, нажал позже, через минуту всё равно перезагрузилось, минус конь»):
//  • плашка не показывается, пока идёт бой (лорд или конь), запрет выхода после боя или плавание — ждёт и всплывает после;
//    если бой начался при открытой плашке — она прячется и вернётся после боя;
//  • «Позже» — правда позже: 15 минут ни плашки, ни тихой перезагрузки мира (watchBuild в horse-voice.ts читает __ceUpdLater);
//  • «Обновить» — как раньше перезагрузка на новую сборку (из мира — сразу обратно в мир, как тихая перезагрузка).
import { currentLang } from './i18n';
declare const __BUILD_STAMP__: string;
const EVERY = 5 * 60 * 1000;
const LATER_MS = 15 * 60 * 1000;
let pending = false;   // на сервере сборка новее нашей
let el: HTMLDivElement | null = null;
let timer = 0;
let waitT = 0;
type W = Window & { __kw?: any; __ceUpdLater?: number };   // eslint-disable-line @typescript-eslint/no-explicit-any
const win = (): W => window as unknown as W;
function ru(): boolean { try { return /^(ru|uk|be|kk)/i.test(String(currentLang() || 'ru')); } catch { return true; } }
function deferred(): boolean { return (win().__ceUpdLater || 0) > Date.now(); }
/** Игрок занят: бой (лорд/конь/твари), минута после начала боя, плавание. Мира нет (лобби) — не занят. */
function busy(): boolean {
  const k = win().__kw;
  if (!k) return false;
  try { return !!(k.updateBusy?.() || (k.exitLockSec?.() || 0) > 0 || k.isSailing?.() || k.horseInBattle?.()); } catch { return false; }
}
function hide(): void { if (el) { el.remove(); el = null; } }
function bar(): void {
  if (el || typeof document === 'undefined' || !document.body) return;
  const b = document.createElement('div');
  b.id = 'ce-update-bar';
  b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 96px);z-index:100000;width:max-content;max-width:min(92vw,420px);box-sizing:border-box;display:flex;gap:8px;align-items:center;padding:8px 12px;border-radius:12px;background:rgba(20,16,8,.92);border:1px solid #c9a24a;color:#ffd34d;font:700 13px system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.6)';
  const t = document.createElement('span'); t.style.cssText = 'flex:1 1 auto;min-width:0;line-height:1.25'; t.textContent = ru() ? '🔄 Доступна новая версия игры' : '🔄 A new version is available';
  const ok = document.createElement('button'); ok.textContent = ru() ? 'Обновить' : 'Update';
  ok.style.cssText = 'border:0;border-radius:8px;padding:5px 10px;background:#e8c44a;color:#20160a;font:800 13px system-ui,sans-serif;cursor:pointer;flex:none;white-space:nowrap';
  ok.addEventListener('click', (e) => {
    e.stopPropagation();
    try { if (win().__kw) { sessionStorage.setItem('surv:hv-reenter', '1'); sessionStorage.setItem('surv:hv-upd-at', String(Date.now())); } } catch { /* */ }
    try { location.reload(); } catch { /* */ }
  });
  const no = document.createElement('button'); no.textContent = ru() ? 'Позже' : 'Later';
  no.style.cssText = 'border:1px solid #6d5a2a;border-radius:8px;padding:5px 10px;background:transparent;color:#cdbb94;font:700 13px system-ui,sans-serif;cursor:pointer;flex:none;white-space:nowrap';
  no.addEventListener('click', (e) => { e.stopPropagation(); win().__ceUpdLater = Date.now() + LATER_MS; hide(); });
  for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend'] as const) b.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  b.append(t, ok, no);
  el = b;
  document.body.appendChild(b);
}
/** Новая сборка найдена: плашка только когда игрок свободен и не нажимал «Позже» (раз в 2 с). */
function tick(): void {
  if (!pending) return;
  if (busy() || deferred()) { hide(); return; }
  bar();
}
async function check(): Promise<void> {
  if (pending) return;
  try {
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
    const r = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const j = (await r.json()) as { v?: string };
    if (j && j.v && j.v !== __BUILD_STAMP__) {
      pending = true;
      if (!waitT) waitT = window.setInterval(tick, 2000);
      tick();
    }
  } catch { /* сеть недоступна — проверим позже */ }
}
export function initSoftUpdate(): void {
  if (typeof document === 'undefined' || timer || typeof __BUILD_STAMP__ === 'undefined') return;
  timer = window.setInterval(() => { void check(); }, EVERY);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') window.setTimeout(() => { void check(); }, 3000); });
}

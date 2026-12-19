// Дрон 27.11 (ROT-ASK): «при входе в игру, если телефон не повёрнут, не запускай игру — проси повернуть, сам картинку не поворачивай».
// Вернули экран «Поверните телефон» (как Дрон 11.10): пока телефон вертикально, поверх лежит этот экран и в мир не пускаем;
// он же всплывает, если повернуть телефон обратно уже внутри мира. Экран сами не поворачиваем (ни lock, ни рамки ROT-CSS).
// На компьютере (окно Telegram Desktop вытянуто вверх и не поворачивается) экран не показываем.
// (Было 24.11: экран убран, игра сама просилась в горизонталь — копия rotate-gate.ts.bak-ap-20261127-0943-tpui.)
import { t } from '../i18n';
import { enterFullscreen, isFullscreen, fullscreenSupported } from './fullscreen';

let el: HTMLDivElement | null = null;
let pending: (() => void) | null = null;
let bound = false;

function isPhone(): boolean {
  const p = String((window as unknown as { Telegram?: { WebApp?: { platform?: string } } }).Telegram?.WebApp?.platform || '');
  if (p === 'ios' || p === 'android') return true;
  if (p && p !== 'unknown') return false;
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
}

function portrait(): boolean { return window.innerHeight > window.innerWidth; }

// Мир открыт и на экране (не свёрнут в лобби).
function worldShown(): boolean {
  const ov = document.getElementById('kg-ov');
  return !!ov && ov.style.display !== 'none';
}

function build(): HTMLDivElement {
  const d = document.createElement('div');
  d.id = 'rot-gate';
  d.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;box-sizing:border-box;background:#0a1228;color:#e8eefc;text-align:center;font-family:inherit';
  d.innerHTML = `
    <style>@keyframes rot-gate-turn{0%,25%{transform:rotate(0deg)}60%,100%{transform:rotate(-90deg)}}</style>
    <div style="width:54px;height:92px;border:4px solid #ffd166;border-radius:12px;box-sizing:border-box;animation:rot-gate-turn 1.8s ease-in-out infinite"></div>
    <div style="font-size:20px;font-weight:800;margin-top:10px">${t('k.rot_title')}</div>
    <div style="font-size:14px;opacity:.8;max-width:300px;line-height:1.35">${t('k.rot_hint')}</div>
    <button id="rot-gate-fs" type="button" style="margin-top:8px;padding:12px 24px;border-radius:12px;border:0;background:#ffd166;color:#0a1228;font-size:15px;font-weight:800">⛶ На весь экран</button>
    <div id="rot-gate-fsnote" style="font-size:12px;opacity:.65;max-width:300px;line-height:1.35">В Telegram экран поворачивается только в полноэкранном режиме. На Android при выключенном автоповороте нажми значок 🔄 в углу экрана.</div>
    <button id="rot-gate-back" type="button" style="margin-top:8px;padding:10px 22px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#e8eefc;font-size:15px;font-weight:700">${t('k.rot_back')}</button>`;
  d.querySelector('#rot-gate-back')!.addEventListener('click', () => { pending = null; check(); });
  d.querySelector('#rot-gate-fs')!.addEventListener('click', () => { enterFullscreen(); setTimeout(check, 400); });
  document.body.appendChild(d);
  return d;
}

function check(): void {
  if (pending && !portrait()) { const go = pending; pending = null; go(); }
  const show = portrait() && (!!pending || worldShown());
  if (!show && !el) return;
  if (!el) el = build();
  el.style.display = show ? 'flex' : 'none';
  // «Назад» — только до входа: внутри мира выход один, повернуть телефон.
  (el.querySelector('#rot-gate-back') as HTMLElement).style.display = pending ? '' : 'none';
  // кнопка полного экрана — только если он поддерживается и ещё не включён
  const fsShow = fullscreenSupported() && !isFullscreen() ? '' : 'none';
  (el.querySelector('#rot-gate-fs') as HTMLElement).style.display = fsShow;
  (el.querySelector('#rot-gate-fsnote') as HTMLElement).style.display = fsShow;
}

/** Вызвать `go`, когда телефон в горизонтальном положении; до тех пор — экран «Поверните телефон». */
// PORT-ALL 02.12 (Дрон: «делать всем» — игра работает и вертикально): экран «Поверните телефон» выключен. Вернуть — ROT_GATE = true.
const ROT_GATE = true;   // LAND-ONLY 05.12 (Дрон: «Отключи вертикальную игру, оставь только горизонтально») — экран «Поверните телефон» снова включён
export function requireLandscape(go: () => void): void {
  if (!ROT_GATE || !isPhone()) { go(); return; }
  if (!bound) {
    bound = true;
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', () => setTimeout(check, 250));
    setInterval(check, 700);   // мир открыли/свернули, а resize на части WebView не приходит
  }
  pending = go;
  check();
}

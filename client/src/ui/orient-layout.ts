// PORT-LAY 02.12 (Дрон: «делать всем. Только сделай так, чтобы телефон запоминал 2 настройки: расположил иконки в горизонтальном
// режиме — сохранялись, и в вертикальном сохранялись, и менялись при повороте телефона»).
// На телефоне места кнопок, окон, HUD, вынесенные значки и размер интерфейса хранятся отдельно для двух положений:
// горизонталь — прежние ключи (раскладки игроков остаются), вертикаль — те же ключи с приставкой 'olp:'. Подменяется только имя
// ключа в getItem/setItem/removeItem, код мест кнопок не менялся. Повернул телефон и раскладки двух положений различаются —
// ROT-SWAP 07.12 (Олег: «при повороте перезаход, игра тормозит»): мир больше НЕ перезагружается — ключи переключаются на новое
// положение и шлётся событие 'kw:layout': каждый модуль места кнопок перечитывает свои места и переставляет кнопки на лету.
// Новый модуль с местом кнопки, который держит место в переменной, — слушать 'kw:layout' (см. onLayoutSwap в kingdoms.ts).
// Модуль подключается первым в main.ts, до чтения любых ключей. Новый ключ места кнопки — дописать сюда и в UI_RESET_KEYS (kingdoms.ts).
import { applyUiZoom } from './ui-zoom';

export const OL_KEYS = ['surv:kw-btnpos-v1', 'surv:kw-hudpos-v2', 'surv:kw-winpos-v1', 'surv:kw-crownpos-v1', 'surv:kw-firepos-v2', 'surv:kw-fanpins-v1',
  'surv:kw-petpins-v1', 'surv:kw-fxbtn-v1', 'surv:kw-ipos-v1', 'surv:kw-rpos-v1', 'surv:kw-cinv-pos-v1', 'surv:kw-sinv-pos-v1', 'surv:kw-hinv-pos-v1',
  'surv:kw-gpile-pos', 'surv:kw-uiz-v1', 'horse:pos', 'wc:pos', 'ce:pill-pos'];
export const OL_PFX = 'olp:';
const SET = new Set(OL_KEYS);
type W = Window & { __kw?: any; Telegram?: { WebApp?: { platform?: string } } };   // eslint-disable-line @typescript-eslint/no-explicit-any

function isPhone(): boolean {
  const p = String((window as W).Telegram?.WebApp?.platform || '');
  if (p === 'ios' || p === 'android') return true;
  if (p && p !== 'unknown') return false;   // Telegram Desktop: окно не поворачивается, одна раскладка
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
}
const portrait = (): boolean => window.innerHeight > window.innerWidth;

try {
  if (typeof window !== 'undefined' && isPhone()) {
    const proto = Storage.prototype, g0 = proto.getItem, s0 = proto.setItem, r0 = proto.removeItem;
    let keyP = portrait();   // какое положение сейчас читают и пишут ключи мест
    const map = (st: Storage, k: string): string => (keyP && st === localStorage && SET.has(String(k)) ? OL_PFX + k : k);
    proto.getItem = function (this: Storage, k: string): string | null { return g0.call(this, map(this, k)); };
    proto.setItem = function (this: Storage, k: string, v: string): void { s0.call(this, map(this, k), v); };
    proto.removeItem = function (this: Storage, k: string): void { r0.call(this, map(this, k)); };
    const differs = (): boolean => { try { return OL_KEYS.some((k) => g0.call(localStorage, k) !== g0.call(localStorage, OL_PFX + k)); } catch { return false; } };
    let tm = 0;
    const tick = (): void => {
      tm = 0;
      const np = portrait();
      if (np === keyP) return;   // повернул туда и обратно — ничего не делаем
      const was = differs(); keyP = np;
      if (!was) return;   // раскладки одинаковые (или обе по умолчанию) — просто пишем в новое положение
      try { window.dispatchEvent(new Event('kw:layout')); } catch { /* */ }   // ROT-SWAP: модули перечитывают места
      try { applyUiZoom(); } catch { /* */ }   // размер интерфейса своего положения + resize для всех мест
    };
    const onTurn = (): void => { if (tm) clearTimeout(tm); tm = window.setTimeout(tick, 150); };
    window.addEventListener('resize', onTurn);
    window.addEventListener('orientationchange', onTurn);
  }
} catch { /* без подмены — одна раскладка, как раньше */ }
export {};

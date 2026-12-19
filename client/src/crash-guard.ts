// BLK-SAFE 08.12.2026 (Дрон ← Александрин 410917964, iPhone iOS 18.3: «два раза перезагружается и на третий в чёрный экран»).
// С DAYB-9K (9000 дневных зверей) игра на его iPhone падала через 5–10 с после входа в мир: Telegram сам перезапускал её,
// второй раз — чёрный экран. Сторож: каждые 2 с первых 90 с пишем в localStorage, сколько живёт вход и дошёл ли он до мира;
// уход по-хорошему (свернул, закрыл, перезагрузка самой игрой) ставит отметку c=1. Следующий запуск на iPhone/iPad видит:
// прошлый вход дошёл до мира и оборвался без отметки в первые 90 с — это падение. Тогда на этом устройстве 24 ч бережный
// режим: дневные звери материков (DAYB и дневные медведи) не расставляются и не рисуются. Второе падение в бережном режиме —
// ещё и хранилище моделей AC-IDB выключается (ac.off.v1). Модуль импортируется в main.ts первым (до asset-cache).
// Телеметрия: поле cg в отчёте «load» (mp-data/client-events.jsonl). Снять на устройстве: удалить localStorage kw.safe.v1.
const RUN = 'kw.run.v1', SAFE = 'kw.safe.v1', SAFE_MS = 24 * 3600_000, CRASH_UP = 90_000;
type Run = { t: number; up: number; w: number; c: number };
type Safe = { t: number; n: number };
const get = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) || 'null') as T | null; } catch { return null; } };
const put = (k: string, v: unknown): void => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
const APL = ((): boolean => { try { return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1); } catch { return false; } })();
const prev = get<Run>(RUN);
const crashed = APL && !!prev && !prev.c && prev.w === 1 && prev.up < CRASH_UP && Date.now() - prev.t < 3600_000;
let safe = get<Safe>(SAFE);
if (safe && !(Date.now() - safe.t < SAFE_MS)) { safe = null; try { localStorage.removeItem(SAFE); } catch { /* */ } }
if (crashed) {
  safe = { t: Date.now(), n: (safe?.n || 0) + 1 };
  put(SAFE, safe);
  if (safe.n >= 2) { try { localStorage.setItem('ac.off.v1', '1'); } catch { /* */ } }
}

const t0 = Date.now();
let w = 0, c = 0;
const beat = (): void => {
  if (!w && (window as unknown as { __kw?: { hero?: unknown } }).__kw?.hero) w = 1;
  put(RUN, { t: t0, up: Date.now() - t0, w, c } satisfies Run);
};
beat();
const iv = window.setInterval(() => { beat(); if (Date.now() - t0 > CRASH_UP + 5000) clearInterval(iv); }, 2000);
const leave = (): void => { c = 1; beat(); };
window.addEventListener('pagehide', leave);
window.addEventListener('beforeunload', leave);
document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else { c = 0; beat(); } });

/** Бережный режим на этом устройстве: без дневных зверей материков. */
export function safeBeasts(): boolean { return APL && !!safe; }
/** Для отчёта «load»: apl — iPhone/iPad, crash — прошлый вход упал, up — сколько он прожил, safe — падений за сутки. */
export function cgStat(): { apl: number; crash: number; up: number; safe: number } {
  return { apl: APL ? 1 : 0, crash: crashed ? 1 : 0, up: prev ? Math.round(prev.up / 1000) : -1, safe: safe ? safe.n : 0 };
}

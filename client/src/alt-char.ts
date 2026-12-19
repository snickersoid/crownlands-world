// Дрон 13.11: второй персонаж (только Дрон, для теста). Свой ник, свой прогресс с нуля (Остров Нубов), свой счёт на сервере.
// Сервер (mp-server/server.mjs profileAuth) видит хвост «&kwalt=<ник>» у подписанного initData Дрона и отдаёт id ALT_ID;
// HydraNFT и NFT-меч берутся от основного аккаунта (kgHydraOf / kgRelicOf). У всех остальных хвост даёт отказ.
// Переключение — в лобби (game.ts, блок #alt-chars), прогресс устройства меняется местами в profile-sync.ts switchCharacter.
const OWNER = '446223925';
export const ALT_ID = '4462239250001';
export const ALT_ON_KEY = 'kwalt:on';
export const ALT_NICK_KEY = 'kwalt:nick';

type TgUser = { id?: number; first_name?: string; last_name?: string; username?: string; photo_url?: string };
type WA = { initData?: string; initDataUnsafe?: { user?: TgUser } };
const W = window as unknown as { Telegram?: { WebApp?: WA }; __kwRealId?: string; __kwRealInit?: string; __kwAltId?: string };
const wa = (): WA | undefined => W.Telegram?.WebApp;

let realId = '';
try { realId = String(wa()?.initDataUnsafe?.user?.id || ''); W.__kwRealId = realId; W.__kwRealInit = String(wa()?.initData || ''); } catch { /* */ }

export const altAllowed = (): boolean => realId === OWNER;
export const altActive = (): boolean => W.__kwAltId === ALT_ID;
export const altNick = (): string => { try { return String(localStorage.getItem(ALT_NICK_KEY) || ''); } catch { return ''; } };
export const mainName = (): string => { try { const u = W.__kwRealInit ? JSON.parse(new URLSearchParams(W.__kwRealInit).get('user') || '{}') : {}; return String([u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.username || 'Лорд'); } catch { return 'Лорд'; } };
export const cleanNick = (s: string): string => String(s || '').replace(/[<>&"'`\\\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);

(function applyAlt(): void {
  try {
    if (!altAllowed() || localStorage.getItem(ALT_ON_KEY) !== '1') return;
    const nick = cleanNick(altNick());
    const w = wa(), u = w?.initDataUnsafe?.user;
    if (!w || !u || !w.initData || nick.length < 2) return;
    const alt = String(w.initData) + '&kwalt=' + encodeURIComponent(nick);
    // Дрон 13.11: в telegram-web-app.js initData — только геттер (не пишется и не переопределяется),
    // поэтому Telegram.WebApp заменяем прокси: initData отдаёт строку с хвостом, остальное — настоящий WebApp.
    const fns = new Map<PropertyKey, unknown>();
    const px = new Proxy(w, { get(t, k) {
      if (k === 'initData') return alt;
      const v = Reflect.get(t, k, t);
      if (typeof v !== 'function') return v;
      if (!fns.has(k)) fns.set(k, (v as (...a: unknown[]) => unknown).bind(t));
      return fns.get(k);
    } });
    const tg = W.Telegram!;
    try { tg.WebApp = px; } catch { /* */ }
    if (wa()?.initData !== alt) { try { tg.WebApp = w; } catch { /* */ } return; }
    try { u.id = Number(ALT_ID); u.first_name = nick; u.last_name = ''; delete u.username; delete u.photo_url; } catch { /* */ }
    if (String(u.id) !== ALT_ID) { try { tg.WebApp = w; } catch { /* */ } return; }   // не вышло подменить — остаёмся основным
    W.__kwAltId = ALT_ID;
  } catch { /* */ }
})();

/**
 * Crownville Survivors — shared i18n runtime for the in-game UI.
 *
 * The language is chosen once per session (persisted in `surv:lang` by the coming-soon
 * language picker, which does a full `location.reload()` on change — so reading the lang
 * at render time is enough; no reactive re-render is required).
 *
 * Strings live in key-major source files `i18n-data/*.json` (one entry per key, all 12
 * languages) — edit those. Since 14.10.2026 the build (tools/vite-i18n-langs.mjs) turns them
 * into one chunk per language and only the player's language is downloaded: `i18nReady`
 * (awaited in boot.ts before the game starts). Unknown keys / missing languages fall back to
 * English, then to the key itself. Interpolate with `{name}` placeholders: `t('foo', { name: x })`.
 */

export type Lang = 'en' | 'ru' | 'es' | 'pt' | 'zh' | 'ja' | 'ko' | 'hi' | 'id' | 'vi' | 'ar' | 'tr' | 'de';   // Claude 21.10: язык: немецкий — 13-й язык
export const LANGS: Lang[] = ['en', 'ru', 'es', 'pt', 'zh', 'ja', 'ko', 'hi', 'id', 'vi', 'ar', 'tr', 'de'];

type TG = { initDataUnsafe?: { user?: { language_code?: string } } };
function tgLang(): string {
  try {
    return String((window as unknown as { Telegram?: { WebApp?: TG } }).Telegram?.WebApp?.initDataUnsafe?.user?.language_code || '');
  } catch { return ''; }
}

let _lang: Lang | null = null;
/** Current UI language, resolved once (persisted pick → Telegram → browser → en). */
export function currentLang(): Lang {
  if (_lang) return _lang;
  let saved = '';
  try { saved = localStorage.getItem('surv:lang') || ''; } catch { /* ignore */ }
  const raw = (saved || tgLang() || (typeof navigator !== 'undefined' ? navigator.language : '') || 'en').slice(0, 2).toLowerCase();
  _lang = (LANGS as string[]).includes(raw) ? (raw as Lang) : 'en';
  return _lang;
}

/** Persist a language choice and apply document direction (RTL for Arabic). */
export function setLang(l: Lang): void {
  _lang = l;
  try { localStorage.setItem('surv:lang', l); } catch { /* ignore */ }
  try { applyDir(); } catch { /* ignore */ }
}

/** Set <html dir> for RTL languages so mirrored UI reads correctly. */
export function applyDir(): void {
  try {
    const rtl = currentLang() === 'ar';
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('dir', rtl ? 'rtl' : 'ltr');
      document.documentElement.setAttribute('lang', currentLang());
    }
  } catch { /* ignore */ }
}

type Params = Record<string, string | number>;
type Table = Record<string, string>;
/** Таблицы одного языка, собранные плагином из key-major исходников (английский уже подставлен там, где нет перевода). */
interface LangBundle { t: Table; nl: Table; rh: Table }

// Один чанк на язык (namespaces g, w, k, h, wc, m, br, up, wl, ch, lb + nl.json + res-help.json).
// Пути статические, чтобы сборщик сделал по чанку на язык; грузится только нужный.
const LOAD: Record<Lang, () => Promise<{ default: LangBundle }>> = {
  en: () => import('virtual:i18n-lang/en'),
  ru: () => import('virtual:i18n-lang/ru'),
  es: () => import('virtual:i18n-lang/es'),
  pt: () => import('virtual:i18n-lang/pt'),
  zh: () => import('virtual:i18n-lang/zh'),
  ja: () => import('virtual:i18n-lang/ja'),
  ko: () => import('virtual:i18n-lang/ko'),
  hi: () => import('virtual:i18n-lang/hi'),
  id: () => import('virtual:i18n-lang/id'),
  vi: () => import('virtual:i18n-lang/vi'),
  ar: () => import('virtual:i18n-lang/ar'),
  tr: () => import('virtual:i18n-lang/tr'),
  de: () => import('virtual:i18n-lang/de'),
};

/** Строки текущего языка: key → текст (нет перевода — английский). */
let STRINGS: Table = {};
const TABLES: { nl: Table; rh: Table } = { nl: {}, rh: {} };

/** Translate `key` into the current language, interpolating `{name}` placeholders. */
export function t(key: string, params?: Params): string {
  let s: string = STRINGS[key] ?? key;
  if (params) {
    s = s.replace(/\{(\w+)\}/g, (_m, k: string) => (params[k] != null ? String(params[k]) : `{${k}}`));
  }
  if (horseOn() && key !== 'k.hs_default') s = horseName(s);
  return s;
}

// Олег 14.10: ишак — это ишак, а конь — жеребец. Питомец в облике коня (stallion / royal / king) зовётся «Жеребец» во всех надписях.
let petHorse = false;
export function setPetHorse(on: boolean): void { petHorse = on; }
// Дрон 16.10: облик берётся из слота питомца (surv:kw-gear) и вне мира — в лобби и оружейной, сразу после смены облика.
let gearRaw: string | null | undefined;
function horseOn(): boolean {
  let raw: string | null = null;
  try { raw = localStorage.getItem('surv:kw-gear'); } catch { /* */ }
  if (raw !== gearRaw) {
    gearRaw = raw;
    try { const g = JSON.parse(raw || 'null'); petHorse = g?.skin === 'stallion' || g?.skin === 'royal' || g?.skin === 'king' || g?.skin === 'spirit'; } catch { petHorse = false; }
  }
  return petHorse;
}
const RU_HORSE: Record<string, string> = { '': 'жеребец', 'а': 'жеребца', 'у': 'жеребцу', 'ом': 'жеребцом', 'е': 'жеребце', 'и': 'жеребцы', 'ов': 'жеребцов', 'ам': 'жеребцам', 'ами': 'жеребцами', 'ах': 'жеребцах' };
function horseName(s: string): string {
  if (!/[Ии]ша[кч]|[Dd]onkey/.test(s)) return s;
  return s
    .replace(/([Ии])шачок/g, (_m, c: string) => (c === 'И' ? 'Жеребёнок' : 'жеребёнок'))
    .replace(/([Ии])шак(ами|ам|ах|ом|ов|а|у|е|и)?(?![а-яё])/g, (_m, c: string, e?: string) => { const w = RU_HORSE[e ?? '']!; return c === 'И' ? 'Ж' + w.slice(1) : w; })
    .replace(/Donkey/g, 'Stallion').replace(/donkey/g, 'stallion');
}

/** Register a key-major fragment `{ key: { en, ru, ... } }` (all languages) — keeps working for extra namespaces. */
export function register(fragment: Record<string, Record<string, string>>): void {
  const l = currentLang();
  for (const k in fragment) {
    const e = fragment[k];
    const v = e?.[l] ?? e?.en;
    if (v != null) STRINGS[k] = v; else delete STRINGS[k];
  }
}

/** Таблица перевода по русской строке для текущего языка: nl — «Новые Земли» (nl-i18n.ts), rh — памятка ресурсов (res-help.ts). */
export function i18nTable(name: 'nl' | 'rh'): Readonly<Table> { return TABLES[name]; }

async function loadLang(l: Lang): Promise<boolean> {
  try {
    const b = (await LOAD[l]()).default;
    STRINGS = Object.assign({}, b.t, STRINGS);   // register(), вызванный раньше, не затираем
    TABLES.nl = b.nl; TABLES.rh = b.rh;
    return true;
  } catch (e) {
    console.warn('[i18n] не загрузились строки языка ' + l, e);
    return false;
  }
}

/** Строки языка игрока загружены (или не загрузились — тогда английский/ключи). boot.ts ждёт его перед запуском игры. */
export const i18nReady: Promise<void> = loadLang(currentLang()).then(async (ok) => {
  if (!ok && currentLang() !== 'en') await loadLang('en');   // сеть мигнула — хотя бы английский, а не ключи
});
applyDir();

/**
 * Переводит статическую разметку: элементы с data-i18n получают текст, а data-i18n-<attr> — подпись.
 * Вызывается при старте и после смены языка (разметка в index.html написана по-русски как исходник).
 */
export function applyDom(root?: ParentNode): void {
  try {
    const scope: ParentNode = root || document;
    scope.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n'); if (k) el.textContent = t(k);
    });
    const attrs = ['title', 'placeholder', 'alt', 'aria-label', 'value', 'data-label'];
    for (const a of attrs) {
      scope.querySelectorAll<HTMLElement>('[data-i18n-' + a + ']').forEach((el) => {
        const k = el.getAttribute('data-i18n-' + a); if (k) el.setAttribute(a, t(k));
      });
    }
  } catch { /* разметка ещё не готова */ }
}

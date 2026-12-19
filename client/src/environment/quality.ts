// ══ Качество графики Открытого мира (Олег 30.09: «три варианта качества игры») ══
// Низкое — по умолчанию на телефонах (игра должна идти на большинстве устройств), Высокое — на ПК.
// Выбор игрока хранится в localStorage и применяется при входе в мир. Если игрок сам не выбирал,
// а FPS долго низкий, мир сам понижает качество на следующий вход (см. KingdomWorld.autoQuality).

import { syncLegacy, ultraAllowed, aplActive } from './gfx-prefs';   // Claude 31.10 perf: режим «Графика» → прежние ключи, до расчёта Q
syncLegacy();

export type QualityLevel = 0 | 1 | 2 | 3;

export interface QualityCfg {
  name: string;
  grassPerChunk: number;   // травинок на участок травы
  grassFar: number;        // радиус травы вокруг героя, ед.
  shadows: boolean;        // тени от солнца
  shadowRes: number;
  shadowDist: number;
  dpr: number;             // потолок плотности пикселей (на ПК при «Высоком» — 2)
  clouds: number;
  flocks: number;
  butterflies: number;
  deer: number;
  rabbits: number;
}

export const QUALITY: Record<QualityLevel, QualityCfg> = {
  0: { name: 'Слабая', grassPerChunk: 700, grassFar: 32, shadows: false, shadowRes: 512, shadowDist: 40, dpr: 1, clouds: 12, flocks: 2, butterflies: 5, deer: 2, rabbits: 3 },
  1: { name: 'Средняя', grassPerChunk: 1100, grassFar: 40, shadows: true, shadowRes: 1024, shadowDist: 60, dpr: 1.25, clouds: 20, flocks: 3, butterflies: 9, deer: 4, rabbits: 5 },
  2: { name: 'Максимальная', grassPerChunk: 1800, grassFar: 50, shadows: true, shadowRes: 2048, shadowDist: 120, dpr: 1.5, clouds: 30, flocks: 4, butterflies: 14, deer: 5, rabbits: 7 },
  // Дрон 30.09 «графика ×10 для iPad Pro 11» (стейдж): Retina 2×, MSAA, мягкие тени 4096, полные текстуры, больше жизни.
  3: { name: 'Ультра', grassPerChunk: 1800, grassFar: 50, shadows: true, shadowRes: 4096, shadowDist: 200, dpr: 2, clouds: 45, flocks: 6, butterflies: 22, deer: 8, rabbits: 10 },
};

const IS_STAGE_Q = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/lands-mp/';
/** Большой iPad (Pro 11/12.9/13, M-чип): iPadOS притворяется Mac'ом, короткая сторона экрана ≥ 820. */
export function isBigIPad(): boolean {
  try {
    const ipad = /iPad/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
    return ipad && Math.min(screen.width, screen.height) >= 820;
  } catch { return false; }
}
/** «Ультра» доступна только на стейдже (тест). */
export const ULTRA_OK = IS_STAGE_Q && ultraAllowed();   // Claude 31.10 perf: Ультра только на ПК (iPad Pro грелся и терял контекст)

const KEY = 'kw_quality';
const KEY_MANUAL = 'kw_quality_manual';
const KEY_LITE = 'kw_quality_lite';

export function isTouchDevice(): boolean {
  try {
    // Дрон 17.10: ноутбук с сенсорным экраном (основной указатель — мышь) считаем ПК, иначе ему ставится «Слабая» и размытый холст.
    const apple = /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent);   // iPad с трекпадом остаётся «телефоном» (память)
    if (!apple && window.matchMedia && window.matchMedia('(pointer: fine)').matches && window.matchMedia('(hover: hover)').matches) return false;
    return (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  } catch { return false; }
}

export function getQuality(): QualityLevel {
  try {
    const v = localStorage.getItem(KEY);
    if (v === '0' || v === '1' || v === '2') return Number(v) as QualityLevel;
    if (v === '3') return ULTRA_OK ? 3 : 2;
  } catch { /* приватный режим — берём по устройству */ }
  // Claude 31.10 perf: iPad Pro больше не получает Ультру сам (перегрев) — режим «Авто» ставит экономию
  return isTouchDevice() ? 0 : 2;
}

/** Игрок выбрал сам (manual) или мир понизил автоматически. */
export function setQuality(q: QualityLevel, manual: boolean): void {
  try {
    localStorage.setItem(KEY, String(q));
    if (!manual) localStorage.setItem('kw_auto_lvl', String(q));   // Claude 31.10 perf: автоматическое понижение мира запоминаем для режима «Авто»
    if (manual) {
      localStorage.setItem(KEY_MANUAL, '1');
      // Олег 14.10: выбор игрока действует и на Оружейную; «Слабая» вручную — облегчённый режим (KEY_LITE).
      localStorage.setItem('survivors:quality', q === 0 ? 'low' : q === 1 ? 'medium' : 'high');
      if (q === 0) localStorage.setItem(KEY_LITE, '1'); else localStorage.removeItem(KEY_LITE);
    }
  } catch { /* */ }
}

/** Олег 14.10: игрок сам выбрал «Слабую» (на старте или в настройках) — мир рисует ближе и вдвое меньше декора, как на слабых телефонах. */
export function isLite(): boolean {
  try { return localStorage.getItem(KEY_LITE) === '1'; } catch { return false; }
}

export function isQualityManual(): boolean {
  try { return localStorage.getItem(KEY_MANUAL) === '1'; } catch { return false; }
}

/** Настройки, действующие в этом входе в мир (читаются один раз при загрузке модуля). */
// APL-Q 27.11: на iPhone/iPad в «Авто» тени, трава и потолок плотности — по ступени устройства (gfx-prefs APPLE_CFG).
// AND-Q 27.11: так же на Android (ANDROID_CFG) — aplActive() отдаёт ступень и для Android.
export const Q: QualityCfg = (() => {
  const b = QUALITY[getQuality()], a = aplActive();
  return a ? { ...b, shadows: a.shadows, shadowRes: a.shadowRes, shadowDist: a.shadowDist, grassPerChunk: a.grassPerChunk, grassFar: a.grassFar, dpr: a.dpr } : b;
})();
export const Q_LEVEL: QualityLevel = getQuality();

/** Слабый телефон (Дрон 07.10 «оптимизация под слабые телефоны»): «Слабая» графика + мало памяти или ядер.
 *  Таким устройствам мир рисует ближе (меньше объектов в кадре) — см. VIEW_DIST / GRASS_VIEW. */
export const WEAK: boolean = (() => {
  try {
    if (Q_LEVEL === 0 && isLite()) return true;
    if (Q_LEVEL !== 0 || !isTouchDevice()) return false;
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    return (mem !== undefined && mem <= 4) || (navigator.hardwareConcurrency || 8) <= 4;
  } catch { return false; }
})();

/** Мало памяти (Дрон 07.10 «iPhone 13 mini опять перезагружается», стейдж): iPhone — WebView падает по памяти,
 *  а не по FPS. Таким устройствам (и WEAK) мир ставит вдвое меньше камней/повозок/брёвен/деревьев. */
export const LOW_MEM: boolean = (() => {
  try {
    if ((Q_LEVEL === 0 && isLite()) || (IS_STAGE_Q && /iPhone|iPod/i.test(navigator.userAgent))) return true;
    // AND-Q 27.11: Android с 2–3 ГБ (Chrome отдаёт deviceMemory ≤ 2) — WebView Telegram выгружается по памяти: декора и текстур меньше
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    return /Android/i.test(navigator.userAgent) && mem !== undefined && mem <= 2;
  } catch { return false; }
})();

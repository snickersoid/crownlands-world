// Claude 31.10.2026 («iPad перегрелся, телефоны греются, игра тормозит»): настройки «Графика и батарея» и регулятор нагрузки.
// Два слоя в одном файле, без зависимостей от остального кода (его читает quality.ts до расчёта Q):
//  1) Настройки игрока (localStorage `kw_gfx2`): режим Авто / Экономия / Средне / Высоко (+Ультра на ПК), потолок кадров 30/60,
//     тени, дальность, частицы, анимации толпы. Режим переводится в прежние ключи (kw_quality …) функцией syncLegacy().
//  2) Регулятор нагрузки Gov: потолок кадров на каждый кадр (30 на телефоне и планшете, 60 — по выбору), падение до 15/10 к/с в простое
//     и под закрывающим весь экран окном, прежняя частота — на первое касание; низкий заряд и перегрев процессора (если браузер сообщает) — ещё ниже.
// Всё хранится на устройстве; сервер и баланс не затрагиваются.

export type Preset = 'auto' | 'eco' | 'mid' | 'high' | 'ultra';
export interface Prefs {
  v: 1;
  p: Preset;
  fps?: 30 | 60;
  sh?: boolean;                      // тени: не задано = как решает режим
  view?: 'near' | 'norm' | 'far';
  fx?: boolean;                      // частицы и эффекты
  crowd?: 'full' | 'lite';           // анимации толпы
  tip?: number;                      // подсказка при первом входе показана
  gpu?: boolean;                     // APL-GPU 27.11: рендер WebGPU (тест, только тестеры) — environment/webgpu-opt.ts
}

const KEY = 'kw_gfx2';
const UA = (): string => { try { return navigator.userAgent; } catch { return ''; } };

export const IS_APPLE_DEV: boolean = (() => {
  try { return /iPhone|iPad|iPod/i.test(UA()) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1); } catch { return false; }
})();

/** Сенсорное устройство без мыши (как isTouchDevice в quality.ts: сенсорный ноутбук с мышью — это ПК). */
export const IS_TOUCH_DEV: boolean = (() => {
  try {
    const apple = /iPhone|iPad|iPod|Macintosh/i.test(UA());
    if (!apple && window.matchMedia && window.matchMedia('(pointer: fine)').matches && window.matchMedia('(hover: hover)').matches) return false;
    return (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  } catch { return false; }
})();

/** Слабое устройство: мало памяти или ядер (deviceMemory есть не везде — Safari его не отдаёт, там срабатывает Apple). */
export function isWeakDevice(): boolean {
  try {
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    return (mem !== undefined && mem <= 4) || (navigator.hardwareConcurrency || 8) <= 4;
  } catch { return false; }
}

/** Флагманский телефон: 8+ ГБ памяти (Chrome выше 8 не отдаёт) и 8+ ядер. */
function isFlagship(): boolean {
  try {
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    return mem !== undefined && mem >= 8 && (navigator.hardwareConcurrency || 0) >= 8;
  } catch { return false; }
}

// ── APL-Q (Дрон 27.11.2026 «супер оптимизация под Apple, под ВСЕ гаджеты Apple»): ступени Apple по классу устройства ──
// Вместо одной «Экономии» для всех iPhone/iPad режим «Авто» берёт ступень по модели (экран × плотность, тач, UA, WebGL).
// Перегрев/долгая просадка/сброс контекста — ступень вниз (запоминается, через 3 дня ступень возвращается по одной).
// Ручной выбор режима игрока всегда главнее (ступень действует только в «Авто»). Мак с мышью — ПК, сюда не попадает.
export type AppleTier = 'iph-old' | 'iph-mid' | 'iph-pro' | 'ipad-base' | 'ipad' | 'ipad-pro';
// AND-Q 27.11: та же схема ступеней для Android (телефоны и планшеты), см. ANDROID_CFG ниже.
export type AndroidTier = 'and-low' | 'and-mid' | 'and-high' | 'and-flag' | 'tab-mid' | 'tab-high';
export type DevTier = AppleTier | AndroidTier;
export interface AppleCfg {
  tier: DevTier; level: 0 | 1 | 2; dpr: number; dprMin: number; fps: 30 | 60;
  shadows: boolean; shadowRes: number; shadowDist: number; grassPerChunk: number; grassFar: number; viewK: number;
  msaa?: boolean;                    // AND-Q: MSAA холста (на Apple его нет никогда; на Android — по ступени)
}
// Ультры нет ни у кого (31.10: iPad Pro грелся и терял контекст). MSAA на Apple нет — его заменяет плотность пикселей.
export const APPLE_CFG: Record<AppleTier, AppleCfg> = {
  'iph-old':   { tier: 'iph-old',   level: 0, dpr: 1,    dprMin: 0.6,  fps: 30, shadows: false, shadowRes: 512,  shadowDist: 40, grassPerChunk: 700,  grassFar: 32, viewK: 1 },
  'ipad-base': { tier: 'ipad-base', level: 0, dpr: 1.25, dprMin: 0.75, fps: 30, shadows: false, shadowRes: 512,  shadowDist: 40, grassPerChunk: 700,  grassFar: 32, viewK: 1 },
  'iph-mid':   { tier: 'iph-mid',   level: 1, dpr: 1.5,  dprMin: 1,    fps: 30, shadows: true,  shadowRes: 1024, shadowDist: 45, grassPerChunk: 900,  grassFar: 36, viewK: 0.75 },
  'ipad':      { tier: 'ipad',      level: 1, dpr: 1.5,  dprMin: 1,    fps: 30, shadows: true,  shadowRes: 1024, shadowDist: 50, grassPerChunk: 1000, grassFar: 38, viewK: 0.8 },
  'iph-pro':   { tier: 'iph-pro',   level: 1, dpr: 1.75, dprMin: 1.2,  fps: 60, shadows: true,  shadowRes: 1024, shadowDist: 60, grassPerChunk: 1100, grassFar: 40, viewK: 0.9 },
  'ipad-pro':  { tier: 'ipad-pro',  level: 2, dpr: 2,    dprMin: 1.25, fps: 60, shadows: true,  shadowRes: 2048, shadowDist: 90, grassPerChunk: 1500, grassFar: 46, viewK: 0.85 },
};
const APL_DOWN: Record<AppleTier, AppleTier | null> = { 'iph-pro': 'iph-mid', 'iph-mid': 'iph-old', 'iph-old': null, 'ipad-pro': 'ipad', 'ipad': 'ipad-base', 'ipad-base': 'iph-old' };

export interface AplGl { v2: boolean; maxTex: number; astc: boolean; hf: boolean; etc?: boolean; r?: string }   // AND-Q: + ETC2 и строка видеочипа
export interface AplEnv { ua: string; platform: string; touch: number; sw: number; sh: number; dpr: number; gl?: AplGl | null }
// Логические размеры экрана (короткая × длинная сторона, CSS px). Масштаб «Увеличенный» в iOS даёт меньший экран — ступень ниже (безопасно).
const IPH_OLD = ['320x568', '375x667', '414x736', '375x812', '414x896'];   // SE1/5s, 6–8/SE2/SE3, Plus, X/XS/11 Pro/12 mini/13 mini, XR/11/XS Max/11 Pro Max (A9–A15, 2–4 ГБ)
const IPH_MID = ['390x844', '428x926'];                                      // 12/13/14 (+Pro/Pro Max 12–13, 14 Plus, 16e) — A14–A15
const IPH_PRO = ['393x852', '430x932', '402x874', '440x956', '420x912'];   // 14 Pro/15/16 (+Plus/Pro Max), 16 Pro/17, 16–17 Pro Max, Air — A16+
const IPAD_PRO = ['834x1194', '834x1210', '1024x1366', '1032x1376'];         // Pro 11 (все), Pro 12.9/13, Air 13 (M) — A12X+/M
const IPAD_BASE = ['768x1024', '810x1080', '834x1112'];                      // iPad 5–9, mini 4–5, Air 3, Pro 10.5 (A9–A13, 2–4 ГБ)

/** Чистая функция классификации (для тестов): null — не iPhone/iPad (Мак с мышью, Android, ПК). */
export function classifyApple(e: AplEnv): AppleTier | null {
  const iphone = /iPhone|iPod/i.test(e.ua);
  const ipad = !iphone && (/iPad/i.test(e.ua) || (e.platform === 'MacIntel' && e.touch > 1));
  if (!iphone && !ipad) return null;
  const s = Math.round(Math.min(e.sw, e.sh)), l = Math.round(Math.max(e.sw, e.sh)), key = s + 'x' + l;
  let t: AppleTier;
  if (iphone) {
    if (IPH_PRO.includes(key)) t = 'iph-pro';
    else if (IPH_MID.includes(key)) t = 'iph-mid';
    else if (IPH_OLD.includes(key)) t = 'iph-old';
    else t = e.dpr >= 3 && s >= 393 ? 'iph-pro' : e.dpr >= 3 && s >= 390 ? 'iph-mid' : 'iph-old';   // новая модель — по размеру
  } else {
    if (IPAD_PRO.includes(key)) t = 'ipad-pro';
    else if (IPAD_BASE.includes(key) || (s < 820 && s !== 744)) t = 'ipad-base';
    else t = 'ipad';                                                     // mini 6/7 (744), iPad 10/Air 4–5/Air 11 (820), прочие
  }
  const g = e.gl;
  if (g) {   // видеочип: без WebGL2 или малые текстуры — самая лёгкая; без half-float или ASTC — ступень ниже
    if (!g.v2 || g.maxTex < 8192) t = iphone ? 'iph-old' : 'ipad-base';
    else if (!g.hf || !g.astc) t = APL_DOWN[t] ?? t;
  }
  return t;
}

/** Короткая проба WebGL (одна на устройство, результат в localStorage; контекст сразу отпускается). */
function aplGlProbe(K = 'kw_apl_gl'): AplGl | null {   // AND-Q: Android кладёт пробу в свой ключ kw_and_gl (со строкой видеочипа)
  try { const c = JSON.parse(localStorage.getItem(K) || 'null') as { ua: string; g: AplGl } | null; if (c && c.ua === UA() && (K === 'kw_apl_gl' || c.g.r !== undefined)) return c.g; } catch { /* */ }
  try {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1;
    const gl2 = cv.getContext('webgl2') as WebGL2RenderingContext | null;
    const gl = gl2 || (cv.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return null;
    const ex = gl.getSupportedExtensions() || [];
    let r = '';
    try { const di = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null; r = String(di ? gl.getParameter(di.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || ''); } catch { /* */ }
    const g: AplGl = {
      v2: !!gl2, maxTex: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0,
      astc: ex.includes('WEBGL_compressed_texture_astc'),
      hf: ex.includes('EXT_color_buffer_half_float') || ex.includes('EXT_color_buffer_float'),
      etc: ex.includes('WEBGL_compressed_texture_etc'), r: r.slice(0, 120),
    };
    try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* */ }
    try { localStorage.setItem(K, JSON.stringify({ ua: UA(), g })); } catch { /* */ }
    return g;
  } catch { return null; }
}

// ── AND-Q (Дрон 27.11.2026 «глубокая оптимизация под Андроид, как под Apple»): ступени Android ──
// Видеочип из WEBGL_debug_renderer_info (Adreno / Mali / Immortalis / Xclipse / PowerVR / Maleoon), deviceMemory, ядра, экран.
// Плотность: у Android dpr 2.6–3.5, родной рендерить нельзя — потолок 1–1.75 по ступени (дальше её ведёт живое разрешение).
// Планшет — короткая сторона экрана ≥ 600 CSS px (и разложенные «книжки»). Неизвестный чип — по памяти и ядрам, не выше and-mid.
export const IS_ANDROID_DEV: boolean = (() => { try { return /Android/i.test(UA()) && !IS_APPLE_DEV; } catch { return false; } })();
export const ANDROID_CFG: Record<AndroidTier, AppleCfg> = {
  'and-low':  { tier: 'and-low',  level: 0, dpr: 1,    dprMin: 0.7,  fps: 30, shadows: false, shadowRes: 512,  shadowDist: 40, grassPerChunk: 600,  grassFar: 30, viewK: 1,    msaa: false },
  'and-mid':  { tier: 'and-mid',  level: 1, dpr: 1.25, dprMin: 0.85, fps: 30, shadows: true,  shadowRes: 1024, shadowDist: 45, grassPerChunk: 850,  grassFar: 34, viewK: 0.7,  msaa: false },
  'tab-mid':  { tier: 'tab-mid',  level: 1, dpr: 1.25, dprMin: 0.85, fps: 30, shadows: true,  shadowRes: 1024, shadowDist: 50, grassPerChunk: 950,  grassFar: 36, viewK: 0.75, msaa: false },
  'and-high': { tier: 'and-high', level: 1, dpr: 1.5,  dprMin: 1,    fps: 30, shadows: true,  shadowRes: 1024, shadowDist: 55, grassPerChunk: 1000, grassFar: 38, viewK: 0.85, msaa: true },
  'and-flag': { tier: 'and-flag', level: 1, dpr: 1.75, dprMin: 1.15, fps: 60, shadows: true,  shadowRes: 1024, shadowDist: 60, grassPerChunk: 1100, grassFar: 40, viewK: 0.9,  msaa: true },
  'tab-high': { tier: 'tab-high', level: 2, dpr: 1.5,  dprMin: 1.1,  fps: 60, shadows: true,  shadowRes: 2048, shadowDist: 80, grassPerChunk: 1400, grassFar: 44, viewK: 0.8,  msaa: true },
};
const AND_DOWN: Record<AndroidTier, AndroidTier | null> = { 'and-flag': 'and-high', 'and-high': 'and-mid', 'and-mid': 'and-low', 'and-low': null, 'tab-high': 'tab-mid', 'tab-mid': 'and-low' };
const TIER_DOWN: Record<DevTier, DevTier | null> = { ...APL_DOWN, ...AND_DOWN };
const DEV_CFG: Record<DevTier, AppleCfg> = { ...APPLE_CFG, ...ANDROID_CFG };

/** Класс видеочипа Android по строке рендерера: 0 слабый, 1 средний, 2 сильный, 3 флагман, -1 не узнали. Чистая функция. */
export function andGpuScore(r: string): number {
  const s = String(r || '');
  if (/SwiftShader|llvmpipe|Software/i.test(s)) return 0;
  let m = /Adreno[^\d]*(\d{3})/i.exec(s);
  if (m) {
    const n = +m[1]!;
    if (n < 600) return n >= 540 ? 1 : 0;                              // 5xx: 540 (SD835) — средний, 505–530 — слабые
    if (n < 700) return n >= 640 || n === 642 ? 2 : n >= 618 ? 1 : 0;   // 610/612/613/616 слабые; 618–630 средние; 640/642L/643/644/650/660 сильные
    if (n < 800) return n >= 730 && n !== 732 ? 3 : n >= 720 ? 2 : 1;  // 730/735/740/750 — 8 Gen 1–3; 720/722/725/732 — 7 Gen 3, 7+ Gen 2/3; 710 — 7s Gen 2
    return n >= 820 ? 3 : 2;                                           // 825/829/830/840 — 8s Gen 4, 8 Elite
  }
  if (/Immortalis/i.test(s)) return 3;                                 // Dimensity 9200–9400
  m = /Mali-([GT])(\d+)(?:\s*MC\s*(\d+)|\s*MP\s*(\d+))?/i.exec(s);
  if (m) {
    if (m[1]!.toUpperCase() === 'T') return 0;
    const n = +m[2]!, mc = +(m[3] || m[4] || 0);
    if (n < 100) return n <= 57 ? 0 : n >= 78 ? 2 : 1;                  // G31–G57 слабые; G68/G72/G76/G77 средние; G78 сильный
    if (n < 700) return n >= 610 ? (mc >= 5 ? 2 : 1) : 1;               // G610/G615/G620/G625: MC6 (Dimensity 8000–8300) сильные, MC2–4 средние
    return 2;                                                          // G710/G715/G720/G925 (Tensor G2–G4, Dimensity 9000/8400)
  }
  if (/Mali-4\d\d|Mali-T/i.test(s)) return 0;
  m = /Xclipse\s*(\d{3})/i.exec(s);
  if (m) { const n = +m[1]!; return n >= 940 ? 3 : n >= 900 ? 2 : 1; } // 940/950 — Exynos 2400/2500, 920 — 2200, 530/540 — 1380/1480
  if (/Maleoon/i.test(s)) return 2;                                    // Kirin 9000S/9010/9020
  if (/PowerVR/i.test(s)) return /DXT|D-Series|DXS/i.test(s) ? 2 : 0;  // Tensor G5 — DXT; GE8xxx/BXM — бюджет
  if (/Tegra|NVIDIA/i.test(s)) return 1;
  return -1;
}
export interface AndEnv { ua: string; sw: number; sh: number; dpr: number; mem?: number; cores?: number; gl?: AplGl | null }
/** Чистая функция классификации Android (для тестов): null — не Android. */
export function classifyAndroid(e: AndEnv): AndroidTier | null {
  if (!/Android/i.test(e.ua)) return null;
  const s = Math.round(Math.min(e.sw, e.sh)), tab = s >= 600;
  const mem = e.mem, cores = e.cores || 0, g = e.gl;
  let sc = andGpuScore(g?.r || '');
  if (sc < 0) sc = cores >= 8 && (mem === undefined || mem >= 8) ? 1 : 0;   // чип не узнали — не выше средней (8+ ГБ и 8 ядер), иначе лёгкая
  if (mem !== undefined) { if (mem <= 2) sc = 0; else if (mem < 8 && sc > 2) sc = 2; }   // Chrome: 2 = 2–3 ГБ, 4 = 4–7 ГБ, 8 = 8+ ГБ
  if (cores && cores <= 4) sc = Math.min(sc, 0);
  if (g) {   // без WebGL2 или малые текстуры — самая лёгкая; без half-float — ступень ниже
    if (!g.v2 || g.maxTex < 4096) sc = 0;
    else if (!g.hf) sc = Math.max(0, sc - 1);
  }
  if (tab) return sc >= 2 ? 'tab-high' : sc === 1 ? 'tab-mid' : 'and-low';
  return sc >= 3 ? 'and-flag' : sc === 2 ? 'and-high' : sc === 1 ? 'and-mid' : 'and-low';
}
/** Проба WebGL для Android (кэш kw_and_gl): нужна и ktx2-glb.ts — есть ли ASTC/ETC2. null — не Android или нет WebGL. */
let andGlC: AplGl | null | undefined;
export function andGl(): AplGl | null {
  if (andGlC === undefined) { try { andGlC = IS_ANDROID_DEV ? aplGlProbe('kw_and_gl') : null; } catch { andGlC = null; } }
  return andGlC;
}

const APL_DROP_KEY = 'kw_apl_drop', AND_DROP_KEY = 'kw_and_drop', APL_DROP_DAYS = 3;
const dropKey = (): string => (IS_ANDROID_DEV ? AND_DROP_KEY : APL_DROP_KEY);
let aplBase: DevTier | null | undefined;
function aplBaseTier(): DevTier | null {
  if (aplBase !== undefined) return aplBase;
  aplBase = null;
  try {
    if (!IS_TOUCH_DEV) return null;
    if (IS_ANDROID_DEV) {   // AND-Q
      const f = (localStorage.getItem('kw_and_force') || localStorage.getItem('kw_apl_force')) as AndroidTier | null;
      if (f && f in ANDROID_CFG) { aplBase = f; return f; }
      const nav = navigator as unknown as { deviceMemory?: number };
      aplBase = classifyAndroid({ ua: UA(), sw: screen.width, sh: screen.height, dpr: window.devicePixelRatio || 1, mem: nav.deviceMemory, cores: navigator.hardwareConcurrency || 0, gl: andGl() });
      // Однократно: прежнее авто-понижение уровня (kw_auto_lvl, до ступеней) переводим в шаг ступени вниз, иначе ступень не включится.
      if (aplBase && !localStorage.getItem('kw_and_mig')) {
        localStorage.setItem('kw_and_mig', '1');
        if (localStorage.getItem('kw_auto_lvl') !== null) {
          localStorage.removeItem('kw_auto_lvl');
          if (AND_DOWN[aplBase as AndroidTier]) localStorage.setItem(AND_DROP_KEY, JSON.stringify({ b: aplBase, n: 1, t: Date.now(), why: 'mig' }));
        }
      }
      return aplBase;
    }
    if (!IS_APPLE_DEV) return null;
    const f = localStorage.getItem('kw_apl_force') as AppleTier | null;   // ручная проверка ступени на устройстве
    if (f && f in APPLE_CFG) { aplBase = f; return f; }
    aplBase = classifyApple({ ua: UA(), platform: navigator.platform || '', touch: navigator.maxTouchPoints || 0, sw: screen.width, sh: screen.height, dpr: window.devicePixelRatio || 1, gl: aplGlProbe() });
  } catch { aplBase = null; }
  return aplBase;
}
function aplDropRead(base: DevTier): number {
  try {
    const K = dropKey();
    const d = JSON.parse(localStorage.getItem(K) || 'null') as { b: DevTier; n: number; t: number } | null;
    if (!d || d.b !== base || !(d.n > 0)) return 0;
    const days = (Date.now() - d.t) / 864e5;
    if (days > APL_DROP_DAYS) { d.n--; d.t = Date.now(); localStorage.setItem(K, JSON.stringify(d)); }   // остыл — ступень назад по одной
    return d.n;
  } catch { return 0; }
}
let aplTierC: DevTier | null | undefined;
/** Действующая ступень устройства (iPhone/iPad или Android, с учётом понижений), null — ПК/Мак. */
export function aplTier(): DevTier | null {
  if (aplTierC !== undefined) return aplTierC;
  const b = aplBaseTier();
  let t = b;
  if (b) for (let n = aplDropRead(b); n > 0 && t && TIER_DOWN[t]; n--) t = TIER_DOWN[t];
  aplTierC = t;
  return t;
}
export function aplCfg(): AppleCfg | null { const t = aplTier(); return t ? DEV_CFG[t] : null; }
/** Ступень действует в этом входе: Apple, режим «Авто» и уровень не понижен прежним авто-понижением. */
// PERF-BACK 27.11 (Дрон «после оптимизации всё рывками» на iPhone и Android): ступени APL-Q/AND-Q выключены, «Авто» как до 27.11.
const PERF_BACK = true;
export function aplActive(): AppleCfg | null {
  if (PERF_BACK) return null;
  const a = aplCfg();
  if (!a) return null;
  try { const s = loadPrefs(); if (s.p !== 'auto' || presetLevel('auto') !== a.level) return null; } catch { return null; }
  return a;
}
/** Ступень вниз на следующий вход (перегрев, долгая просадка, сброс контекста). Ручной режим не трогает. Возвращает новую ступень. */
export function aplDemote(why: string): AppleCfg | null {
  const b = aplBaseTier(), cur = aplTier();
  if (!b || !cur || !TIER_DOWN[cur] || loadPrefs().p !== 'auto') return null;
  try {
    const n = aplDropRead(b) + 1;
    localStorage.setItem(dropKey(), JSON.stringify({ b, n, t: Date.now(), why }));
  } catch { /* */ }
  return DEV_CFG[TIER_DOWN[cur]!];
}
try { (window as unknown as { __kwApl?: unknown }).__kwApl = { base: () => aplBaseTier(), tier: () => aplTier(), cfg: () => aplActive(), gl: () => (IS_ANDROID_DEV ? andGl() : null) }; } catch { /* */ }

/** Уровень, который выбирает «Авто»: iPhone/iPad — по ступени APL-Q, Android — по ступени AND-Q (без ступени — флагман средне, прочие экономия); ПК — высоко.
 *  Мир сам понижает ступень, если кадры проседают (autoQuality), и возвращает разрешение, когда становится легче. */
export function autoLevel(): 0 | 1 | 2 {
  if (IS_APPLE_DEV) return PERF_BACK ? 0 : aplCfg()?.level ?? 0;
  if (!PERF_BACK && IS_ANDROID_DEV && IS_TOUCH_DEV) { const a = aplCfg(); if (a) return a.level; }   // AND-Q
  if (IS_TOUCH_DEV) return isFlagship() ? 1 : 0;
  return 2;
}

const LEVEL_OF: Record<Preset, number> = { auto: -1, eco: 0, mid: 1, high: 2, ultra: 3 };

function readRaw(): Prefs | null {
  try {
    const s = localStorage.getItem(KEY);
    if (!s) return null;
    const j = JSON.parse(s) as Prefs;
    if (j && j.v === 1 && (j.p in LEVEL_OF)) return j;
  } catch { /* повреждено — как будто нет */ }
  return null;
}

let cached: Prefs | null = null;
export function loadPrefs(): Prefs {
  if (cached) return cached;
  let p = readRaw();
  if (!p) {
    // первый запуск после обновления: телефоны и планшеты — Авто (прежний выбор «Максимальная/Ультра» и был причиной перегрева);
    // на ПК прежний ручной выбор сохраняем.
    p = { v: 1, p: 'auto' };
    try {
      if (!IS_TOUCH_DEV && localStorage.getItem('kw_quality_manual') === '1') {
        const q = localStorage.getItem('kw_quality');
        p.p = q === '0' ? 'eco' : q === '1' ? 'mid' : q === '2' ? 'high' : q === '3' ? 'ultra' : 'auto';
      }
    } catch { /* */ }
    savePrefs(p);
    firstRun = true;
  }
  cached = p;
  return p;
}
let firstRun = false;
/** Игрок впервые видит новые настройки на этом устройстве (для одной подсказки). */
export function isFirstRun(): boolean { loadPrefs(); return firstRun; }

export function savePrefs(p: Prefs): void {
  cached = p;
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* приватный режим */ }
}
export function patchPrefs(d: Partial<Prefs>): Prefs {
  const p = { ...loadPrefs(), ...d } as Prefs;
  for (const k of Object.keys(d) as (keyof Prefs)[]) if (d[k] === undefined) delete p[k];
  savePrefs(p);
  fire();
  return p;
}

/** Ультра доступна только на ПК (на планшетах и телефонах это перегрев и «чёрный экран» после сброса контекста). */
export function ultraAllowed(): boolean { return !IS_TOUCH_DEV; }

/** Уровень графики (0–3) по выбранному режиму. */
export function presetLevel(p: Preset): number {
  if (p === 'auto') {
    let lvl: number = autoLevel();
    try {
      const st = localStorage.getItem('kw_auto_lvl');   // прежнее автоматическое понижение (мир его запоминает)
      if (st !== null && Number(st) >= 0 && Number(st) < lvl) lvl = Number(st);
    } catch { /* */ }
    return lvl;
  }
  if (p === 'ultra') return ultraAllowed() ? 3 : 2;
  return LEVEL_OF[p];
}

/** Переводит режим в прежние ключи, которые читают quality.ts и Оружейная. Вызывается до расчёта Q. */
export function syncLegacy(): void {
  try {
    const s = loadPrefs();
    const lvl = presetLevel(s.p);
    localStorage.setItem('kw_quality', String(lvl));
    if (s.p === 'auto') localStorage.removeItem('kw_quality_manual'); else localStorage.setItem('kw_quality_manual', '1');
    if (lvl === 0) localStorage.setItem('kw_quality_lite', '1'); else localStorage.removeItem('kw_quality_lite');
    localStorage.setItem('survivors:quality', lvl === 0 ? 'low' : lvl === 1 ? 'medium' : 'high');
    if (lvl < 3) localStorage.removeItem('kw_ultra_lite');
  } catch { /* */ }
}

/** Игрок выбрал режим кнопкой: прежнее автоматическое понижение забываем. */
export function setPreset(p: Preset): void {
  try { localStorage.removeItem('kw_auto_lvl'); localStorage.removeItem(APL_DROP_KEY); localStorage.removeItem(AND_DROP_KEY); aplTierC = undefined; } catch { /* */ }   // APL-Q / AND-Q: и понижение ступени
  patchPrefs({ p });
  syncLegacy();
}

export interface Eff {
  level: number;
  fps: 30 | 60;
  shadows: boolean | null;   // null — как решает уровень
  viewK: number;
  fx: boolean;
  crowdLite: boolean;
}
const VIEW_K = { near: 0.65, norm: 1, far: 1.4 };
export function eff(): Eff {
  const s = loadPrefs(), a = aplActive();   // APL-Q: в «Авто» на iPhone/iPad темп и дальность — по ступени (выбор игрока главнее)
  return {
    level: presetLevel(s.p),
    fps: s.fps ?? (a ? a.fps : IS_TOUCH_DEV || IS_APPLE_DEV ? 30 : 60),
    shadows: s.sh === undefined ? null : s.sh,
    viewK: VIEW_K[s.view ?? 'norm'] * (s.view === undefined && a ? a.viewK : 1),
    fx: s.fx ?? true,
    crowdLite: s.crowd ? s.crowd === 'lite' : IS_TOUCH_DEV || IS_APPLE_DEV,
  };
}

/** Флаги для горячих мест кода (читаются каждый кадр): частицы, упрощение далёкой толпы и центр отсчёта (позиция лорда). */
export const flags: { fx: boolean; crowdLite: boolean; hx?: number; hy?: number; hz?: number } = { fx: true, crowdLite: false };

type Cb = () => void;
const subs = new Set<Cb>();
export function onPrefsChange(cb: Cb): () => void { subs.add(cb); return () => { subs.delete(cb); }; }
function fire(): void { for (const f of subs) { try { f(); } catch { /* */ } } }

// ── Регулятор нагрузки ─────────────────────────────────────────────────────────────────────────────────────
const COVER_IDS = ['#kg-set', '#kg-inv', '#kg-hero', '#kg-horsewin', '#kg-hskins', '#kg-lord', '#kg-noob', '#kg-hwin', '#kg-site'];
const IDLE_S = 45;        // без касаний и не в бою → 15 к/с
const DEEP_IDLE_S = 300;  // и 5 минут → 10 к/с

class Gov {
  private e: Eff = eff();
  private lastInput = performance.now();
  private busyFn: () => boolean = () => false;
  private coverT = 0;
  private covered = false;
  private pressure = 0;      // 0 норма, 1 serious, 2 critical (Compute Pressure API, если есть)
  private lowBatt = false;
  private lastCapMs = 33.3;
  private baseMs = 33.3;
  private started = false;
  /** Подписчики на смену эффективных настроек (тени, дальность). */
  onChange: ((e: Eff) => void) | null = null;

  start(busy: () => boolean): void {
    this.busyFn = busy;
    if (this.started) return;
    this.started = true;
    const inp = (): void => { this.lastInput = performance.now(); };
    for (const ev of ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'touchmove', 'wheel']) window.addEventListener(ev, inp, { capture: true, passive: true });
    onPrefsChange(() => { this.e = eff(); this.pace = 0; this.paceFails = 0; this.onChange?.(this.e); });
    try {
      const PO = (window as unknown as { PressureObserver?: new (cb: (r: { state: string }[]) => void) => { observe: (s: string, o?: object) => Promise<void> } }).PressureObserver;
      if (PO) {
        const po = new PO((recs) => { const st = recs[recs.length - 1]?.state; this.pressure = st === 'critical' ? 2 : st === 'serious' ? 1 : 0; });
        po.observe('cpu', { sampleInterval: 2000 }).catch(() => { /* нет разрешения — без него */ });
      }
    } catch { /* */ }
    try {
      const nb = (navigator as unknown as { getBattery?: () => Promise<{ level: number; charging: boolean; addEventListener: (e: string, f: () => void) => void }> }).getBattery;
      nb?.call(navigator).then((b) => { const f = (): void => { this.lowBatt = !b.charging && b.level <= 0.2; }; f(); b.addEventListener('levelchange', f); b.addEventListener('chargingchange', f); }).catch(() => { /* */ });
    } catch { /* */ }
    // AND-Q 27.11: Telegram 8+ сворачивает мини-приложение в плашку (Android: «свернуть», переход в чат), а страница остаётся
    // видимой (document.hidden = false) — мир рисовал дальше и грел телефон. Свернули — как скрытая вкладка (1 к/с).
    try {
      const w = (window as unknown as { Telegram?: { WebApp?: { isActive?: boolean; onEvent?: (e: string, f: () => void) => void } } }).Telegram?.WebApp;
      if (w?.onEvent) {
        w.onEvent('deactivated', () => { this.tgOff = true; });
        w.onEvent('activated', () => { this.tgOff = false; this.lastInput = performance.now(); });
      }
    } catch { /* */ }
  }
  private tgOff = false;
  private off(): boolean { return document.hidden || this.tgOff; }

  get eff(): Eff { return this.e; }
  /** Целевая частота игрока, к/с (без простоя). */
  get fps(): number { return this.pace || this.e.fps; }

  // APL-Q «ровный темп»: где ступень Apple разрешает 60 и игрок не выбрал частоту сам — держим 60, пока тянет; не тянет — ровные 30
  // (без качелей 60↔40). Проба 60 снова — после минуты ровных 30 вне боя, не больше двух неудач за вход. Выше 60 не бывает (ProMotion не гоним).
  private pace: 0 | 30 | 60 = 0;
  private paceLow = 0;
  private paceOk = 0;
  private paceFails = 0;
  /** Замер окна ~4 с (из autoQuality). dprAtMin — плотность уже на нижней границе; busy — бой. */
  paceFeed(fps: number, dprAtMin: boolean, busy: boolean): void {
    const a = aplActive();
    if (!a || a.fps !== 60 || loadPrefs().fps !== undefined) { this.pace = 0; return; }
    const cur = this.pace || 60;
    if (cur === 60) {
      this.paceLow = fps < 40 ? this.paceLow + 2 : fps < 52 && dprAtMin ? this.paceLow + 1 : 0;
      if (this.paceLow >= 2) { this.pace = 30; this.paceFails++; this.paceLow = 0; this.paceOk = 0; }
    } else {
      this.paceOk = fps >= 29 && !busy ? this.paceOk + 1 : 0;
      if (this.paceOk >= 45 && this.paceFails < 2) { this.pace = 60; this.paceOk = 0; }
    }
  }

  /** Нужная длительность кадра, мс. Вызывается на каждый кадр цикла (дёшево). */
  capMs(): number {
    if (this.off()) { this.lastCapMs = 1000; return 1000; }
    let fps: number = this.pace || this.e.fps;
    if (this.lowBatt && fps > 30) fps = 30;                    // заряд ≤20% и не на зарядке: 60 не даём
    if (this.pressure === 1) fps = Math.min(fps, 24);          // процессор «серьёзно» нагружен
    else if (this.pressure === 2) fps = Math.min(fps, 15);
    this.baseMs = 1000 / fps;
    let ms = this.baseMs;
    const now = performance.now();
    const idle = (now - this.lastInput) / 1000;
    if (idle > IDLE_S && !this.busyFn()) ms = Math.max(ms, idle > DEEP_IDLE_S ? 100 : 66.6);
    if (this.covered) ms = Math.max(ms, 100);
    this.lastCapMs = ms;
    return ms;
  }
  /** Сейчас частота намеренно снижена (простой, окно на весь экран, перегрев) — авто-качество не должно считать это просадкой. */
  throttled(): boolean { return this.lastCapMs > this.baseMs + 1 || this.pressure > 0 || this.off(); }
  /** Реальный потолок кадров прямо сейчас — для порогов авто-качества. */
  capFps(): number { return 1000 / this.lastCapMs; }
  /** Раз в ~0.5 с на кадре: окна на весь экран. */
  frame(now: number): void {
    if (now - this.coverT < 500) return;
    this.coverT = now;
    try {   // джойстик не шлёт событий страницы: любое отклонение стика или нажатая кнопка — это ввод
      const pads = navigator.getGamepads?.();
      if (pads) for (const p of pads) if (p && (p.axes.some((a) => Math.abs(a) > 0.25) || p.buttons.some((b) => b.pressed))) { this.lastInput = now; break; }
    } catch { /* */ }
    let c = false;
    try {
      const w = innerWidth * innerHeight;
      for (const id of COVER_IDS) {
        const el = document.querySelector(id) as HTMLElement | null;
        if (!el || !el.classList.contains('open')) continue;
        const r = el.getBoundingClientRect();
        if (r.width * r.height >= 0.6 * w) { c = true; break; }
      }
    } catch { /* */ }
    this.covered = c;
  }
}
export const gov = new Gov();

// APL-TEX (Дрон 27.11, «оптимизация под все Apple», вариант 1 — сжатые текстуры).
// У каждой модели с текстурами рядом лежит копия <имя>.k2.glb: те же геометрия, анимации и материалы, но текстуры
// в KTX2 / Basis Universal (цвет, свечение, AO, металл — ETC1S; карты нормалей — UASTC). Транскодер PlayCanvas
// (assets/basis/basis.wasm.*) переводит их под видеочип: на Apple — ETC2 / ASTC 4x4, на ПК — BC, на Android — ETC2/ASTC.
// В видеопамяти текстура остаётся сжатой: 4–8 раз меньше RGBA8, поэтому «диета» (installTextureDiet) их не трогает
// и они идут в полном размере. Подмена адреса — в хуке загрузчика container-ассетов (meshopt-glb.ts), имена и
// пути в коде не меняются; модели без копии (нет в K2_LIST) грузятся как раньше.
//
// Где включено: Apple (iPhone, iPad, Mac) и Android с ASTC/ETC2 (AND-TEX) — по умолчанию. Остальные — только по метке localStorage kw_ktx2=1
// (или ?ktx2=1 в адресе). Выключить на устройстве: kw_ktx2=0 / ?ktx2=0. Выключить всем: K2_FORCE_OFF = true.
// Страховка: перед первой KTX2-моделью проверяем, что wasm транскодера скачивается и валиден; если нет, или
// KTX2-модель упала с ошибкой, или не ответила за K2_WATCHDOG_MS — эта модель тут же грузится обычным GLB,
// а после 2 сбоев KTX2 выключается до перезагрузки.
// WebGPU (тест, environment/webgpu-opt.ts): движок умеет KTX2 и там (ETC2/ASTC/BC — features устройства), но набор
// форматов транскодер запоминает ОДИН раз на страницу по первому устройству, а лобби (WebGL) и мир (WebGPU) — разные
// устройства. Поэтому при включённом «WebGPU (тест)» подмена KTX2 выключена: на этой сессии всё как раньше.
// Список моделей K2_LIST при docker-сборке сверяет tools/ktx2/k2-guard.mjs: модель, чей .glb изменился после
// конвертации (или нет .k2.glb), из списка выкидывается и грузится обычным GLB — старая копия не покажется.
import * as pc from 'playcanvas';
import { K2_LIST } from './ktx2-list';
import { loadPrefs, andGl, IS_ANDROID_DEV } from '../environment/gfx-prefs';

const K2_FORCE_OFF = true;   // PERF-BACK 27.11: сжатые текстуры выключены всем (рывки при загрузке на iPhone/Android)
const K2_WATCHDOG_MS = 40000;
const base = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) || '/';
const GLUE = base + 'assets/basis/basis.wasm.js';
const WASM = base + 'assets/basis/basis.wasm.wasm';
const K2_SET = new Set<string>(K2_LIST);

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
const IS_APPLE_DEV = /iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(ua)
  || ((typeof navigator !== 'undefined' ? (navigator as unknown as { platform?: string }).platform : '') === 'MacIntel');

function pref(): string | null {
  try {
    const q = new URLSearchParams(location.search).get('ktx2');
    if (q === '0' || q === '1') { localStorage.setItem('kw_ktx2', q); return q; }
    return localStorage.getItem('kw_ktx2');
  } catch { return null; }
}

let fails = 0;
function gpuPref(): boolean { try { return !!(loadPrefs() as { gpu?: boolean }).gpu; } catch { return false; } }
// AND-TEX 27.11 (Дрон «оптимизация под Андроид»): на Android — по умолчанию, если видеочип принимает ASTC или ETC2
// (транскодер Basis перегонит в них; без них вышел бы несжатый RGBA — смысла нет). kw_ktx2=0 выключает, откат при сбое тот же.
function andTexOk(): boolean {
  try { if (!IS_ANDROID_DEV) return false; const g = andGl(); return !!g && (g.astc || !!g.etc); } catch { return false; }
}
let enabled = !K2_FORCE_OFF && typeof WebAssembly === 'object' && !gpuPref() && (pref() === '1' || ((IS_APPLE_DEV || andTexOk()) && pref() !== '0'));
const LOW_MEM_DEV = ((): boolean => { try { const m = (navigator as unknown as { deviceMemory?: number }).deviceMemory; return m !== undefined && m <= 2; } catch { return false; } })();
let readyP: Promise<boolean> | null = null;

/** Один раз: wasm транскодера доступен и валиден → настраиваем basis (воркер поднимается при первой текстуре). */
function ready(): Promise<boolean> {
  return (readyP ??= fetch(WASM, { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('basis wasm ' + r.status))))
    .then((b) => {
      if (!WebAssembly.validate(new Uint8Array(b))) throw new Error('basis wasm invalid');
      pc.basisInitialize({ glueUrl: GLUE, wasmUrl: WASM, numWorkers: /iPhone|iPod/i.test(ua) || LOW_MEM_DEV ? 1 : 2, lazyInit: true });
      return true;
    })
    .catch((e: unknown) => { console.warn('[ktx2] off:', e); enabled = false; return false; }));
}

/** Адрес KTX2-копии модели или null (нет копии / выключено). */
export function k2UrlOf(u: string): string | null {
  if (!enabled || /^(blob|data):/i.test(u)) return null;
  const m = /(?:^|\/)assets\/((?:[\w-]+\/)*[\w.-]+?)\.glb(\?|$)/i.exec(u);
  if (!m || m[1]!.endsWith('.k2') || !K2_SET.has(m[1]!)) return null;
  return u.replace(m[1] + '.glb', m[1] + '.k2.glb');
}

type Cb = (err: unknown, res?: unknown) => void;
/** Загрузить KTX2-копию; при любом сбое — тот же ассет обычным GLB (load(original, cb)). Колбэк зовётся ровно один раз. */
export function k2Load(k2: string, load: (url: string, cb: Cb) => void, original: string, cb: Cb): void {
  let done = false;
  const fallback = (why: unknown): void => {
    if (done) return; done = true;
    if (++fails >= 2) enabled = false;
    console.warn('[ktx2] fallback', original, why);
    load(original, cb);
  };
  void ready().then((ok) => {
    if (done) return;
    if (!ok) { done = true; load(original, cb); return; }
    const wd = setTimeout(() => fallback('timeout'), K2_WATCHDOG_MS);
    load(k2, (err, res) => {
      clearTimeout(wd);
      if (done) return;   // уже ушли на обычный GLB по таймеру
      if (err) { fallback(err); return; }
      done = true; cb(null, res);
    });
  });
}

/** Для отладки: window.__k2 — включено ли, сколько сбоев. */
try { (window as unknown as { __k2?: () => object }).__k2 = () => ({ enabled, fails, models: K2_SET.size }); } catch { /* */ }

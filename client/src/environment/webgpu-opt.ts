// APL-GPU 27.11.2026 (Дрон: оптимизация под Apple, вариант 4 «WebGPU в Safari»): ОПЦИОНАЛЬНЫЙ рендер мира через WebGPU.
// По умолчанию у всех WebGL, как раньше. WebGPU включается только когда всё сразу:
//  - игрок из списка тестеров (GPU_TESTERS) и в настройках «Графика» включён переключатель «WebGPU (тест)» (Prefs.gpu);
//  - в браузере есть navigator.gpu и requestAdapter() вернул адаптер.
// Свои шейдеры мира написаны на GLSL (небо, атмосфера, облака, трава, рельеф, земля): на WebGPU их переводит в WGSL
// пара glslang + twgsl (public/gpu/*.js|wasm, ~2,7 МБ, качаются только при включённом WebGPU).
// Страховка: не создалось устройство, устройство потеряно, ошибки шейдеров/WebGPU, мало кадров, прошлый вход оборвался
// до проверки — флаг выключается сам (следующий вход на WebGL), счётчик неудач растёт (kw_gpu_fail), причина в kw_gpu_last.
import * as pc from 'playcanvas';
import { loadPrefs, patchPrefs } from './gfx-prefs';

export const GPU_TESTERS: ReadonlySet<string> = new Set(['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925']);   // Алексей, Олег, Дрон
const FAIL_KEY = 'kw_gpu_fail', LAST_KEY = 'kw_gpu_last', ARM_KEY = 'kw_gpu_arm', OK_KEY = 'kw_gpu_ok';
const PREP_MS = 15000;       // устройство и переводчики шейдеров должны подняться за это время
const PROBE_S = 25;          // столько секунд с первого кадра идёт проверка
const NOFRAME_S = 90;        // ни одного кадра за это время — неудача
const MIN_FPS = 8;           // средняя частота за проверку ниже — неудача

const ls = {
  get: (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string): void => { try { localStorage.setItem(k, v); } catch { /* */ } },
  del: (k: string): void => { try { localStorage.removeItem(k); } catch { /* */ } },
};
function uid(): string {
  try { return String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || ''); } catch { return ''; }
}
type Gpu = { requestAdapter(o?: object): Promise<unknown | null> };
const gpuNav = (): Gpu | null => { try { return ((navigator as unknown as { gpu?: Gpu }).gpu) || null; } catch { return null; } };

/** Показывать переключатель: тестер и браузер знает WebGPU. */
export function gpuOptVisible(): boolean { return GPU_TESTERS.has(uid()) && !!gpuNav(); }
export function gpuFails(): number { return Number(ls.get(FAIL_KEY)) || 0; }
export function gpuLastFail(): string { return ls.get(LAST_KEY) || ''; }
/** Игрок сам включил/выключил переключатель. */
export function gpuSetOn(on: boolean): void {
  ls.del(ARM_KEY);
  patchPrefs({ gpu: on ? true : undefined });
}

const st: { on: boolean; reason: string; fps: number; errs: number; shaderErrs: number; ok: boolean } = { on: false, reason: '', fps: 0, errs: 0, shaderErrs: 0, ok: false };
try { (window as unknown as { __kwGpu?: typeof st }).__kwGpu = st; } catch { /* */ }

let failedNow = false;
/** Неудача: флаг выключается (следующий вход — WebGL), счётчик +1. */
export function gpuFail(reason: string): void {
  st.reason = reason;
  if (failedNow) return;
  failedNow = true;
  ls.set(FAIL_KEY, String(gpuFails() + 1));
  ls.set(LAST_KEY, `${new Date().toISOString().slice(0, 16)} ${reason}`.slice(0, 200));
  ls.del(ARM_KEY);
  try { if (loadPrefs().gpu) patchPrefs({ gpu: undefined }); } catch { /* */ }
  console.warn('[gpu] WebGPU выключен:', reason);
}

let pre: { canvas: HTMLCanvasElement; device: pc.GraphicsDevice } | null = null;
let busy = false;

async function createDev(): Promise<{ canvas: HTMLCanvasElement; device: pc.GraphicsDevice }> {
  const g = gpuNav();
  if (!g) throw new Error('нет navigator.gpu');
  const ad = await g.requestAdapter({ powerPreference: 'high-performance' });
  if (!ad) throw new Error('requestAdapter() не дал адаптер');
  const base = String((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/');
  const url = (f: string): string => new URL(`${base}gpu/${f}`, location.href).toString();
  const canvas = document.createElement('canvas');
  const opts = {
    deviceTypes: [pc.DEVICETYPE_WEBGPU], antialias: false, alpha: false, powerPreference: 'high-performance' as const,
    glslangUrl: url('glslang.js'), twgslUrl: url('twgsl.js'),
  };
  const device = await pc.createGraphicsDevice(canvas, opts as Parameters<typeof pc.createGraphicsDevice>[1]) as pc.GraphicsDevice;
  if (!device || !device.isWebGPU) { try { device?.destroy(); } catch { /* */ } throw new Error('движок не создал WebGPU'); }
  const d = device as unknown as { glslang?: unknown; twgsl?: unknown };
  if (!d.glslang || !d.twgsl) { try { device.destroy(); } catch { /* */ } throw new Error('нет переводчиков GLSL→WGSL'); }
  return { canvas, device };
}

/**
 * Вызывается в начале входа в мир. true — WebGPU-устройство ещё готовится, вход надо прервать: cb() позовётся,
 * когда устройство готово или не вышло (тогда вход пойдёт на WebGL). false — входить сразу.
 */
export function gpuPrepare(cb: () => void): boolean {
  if (pre) return false;
  if (busy) return true;
  try {
    if (!loadPrefs().gpu) return false;
    if (!gpuOptVisible()) return false;
    if (ls.get(ARM_KEY)) { gpuFail('прошлый вход на WebGPU оборвался до конца проверки'); return false; }
  } catch { return false; }
  busy = true;
  let done = false;
  const finish = (): void => { if (done) return; done = true; busy = false; try { cb(); } catch (e) { console.error(e); } };
  const tmr = window.setTimeout(() => { gpuFail('устройство не создалось за ' + PREP_MS / 1000 + ' с'); finish(); }, PREP_MS);
  createDev().then((r) => {
    window.clearTimeout(tmr);
    if (done) { try { r.device.destroy(); } catch { /* */ } return; }
    pre = r;
    finish();
  }).catch((e) => {
    window.clearTimeout(tmr);
    gpuFail('создание: ' + String((e as Error)?.message || e));
    finish();
  });
  return true;
}

/** Подменяет холст мира на холст с готовым WebGPU-устройством (те же id, класс и стиль). */
export function gpuSwapCanvas(cv: HTMLCanvasElement): HTMLCanvasElement {
  if (!pre || pre.canvas === cv) return cv;
  const n = pre.canvas;
  try {
    for (const a of Array.from(cv.attributes)) n.setAttribute(a.name, a.value);
    cv.replaceWith(n);
    return n;
  } catch (e) {
    gpuFail('подмена холста: ' + String((e as Error)?.message || e));
    try { pre.device.destroy(); } catch { /* */ }
    pre = null;
    return cv;
  }
}

/** Готовое устройство для этого холста (один раз). null — обычный путь WebGL. */
export function gpuTakeDevice(cv: HTMLCanvasElement): pc.GraphicsDevice | null {
  if (!pre || pre.canvas !== cv) return null;
  const d = pre.device;
  pre = null;
  return d;
}

function failBar(reason: string): void {
  try {
    if (document.getElementById('gpu-fail-bar')) return;
    const bar = document.createElement('button');
    bar.id = 'gpu-fail-bar';
    bar.textContent = `WebGPU (тест) выключен: ${reason.slice(0, 80)}. Нажми, чтобы перезапустить на WebGL`;
    bar.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 64px);transform:translateX(-50%);z-index:100000;max-width:92vw;padding:10px 16px;border:0;border-radius:12px;background:#e8c44a;color:#20160a;font:800 13px system-ui,-apple-system,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.5)';
    bar.addEventListener('pointerdown', (e) => { e.stopPropagation(); try { location.reload(); } catch { /* */ } });
    document.body.appendChild(bar);
  } catch { /* */ }
}

/**
 * Рельеф (relief.ts) и фикс весов костей (skin-weights-fix.ts) правят ОБЩИЕ GLSL-куски устройства (transformVS, fogPS, endPS,
 * skinVS). На WebGPU материалы без своих GLSL-кусков движок собирает из WGSL — общие GLSL-правки бы пропали (дома, деревья и
 * герои не поднимались бы на горы). Поэтому на WebGPU все материалы собираются из GLSL и переводятся glslang+twgsl.
 * Действует только при WebGPU-устройстве: на WebGL движок это свойство не читает.
 */
function forceGlsl(): void {
  try {
    const P = (pc as unknown as { ShaderChunks?: { prototype: object } }).ShaderChunks?.prototype;
    if (P) Object.defineProperty(P, 'useWGSL', { configurable: true, get: () => false });
  } catch (e) { console.warn('[gpu] forceGlsl', e); }
}

/** Слежка за миром на WebGPU: потеря устройства, ошибки, первые секунды кадров. */
export function gpuWatch(app: pc.AppBase): void {
  const dev = app.graphicsDevice;
  if (!dev?.isWebGPU) return;
  st.on = true;
  ls.set(ARM_KEY, String(Date.now()));
  forceGlsl();
  const bad = (r: string): void => { gpuFail(r); failBar(r); };
  dev.on('devicelost', () => bad('устройство WebGPU потеряно'));   // на WebGPU движок 2.18 это событие не шлёт — ниже wgpu.lost
  try {
    const w = (dev as unknown as { wgpu?: { lost?: Promise<{ reason?: string; message?: string }>; addEventListener?: (t: string, f: (e: { error?: { message?: string } }) => void) => void } }).wgpu;
    w?.lost?.then((i) => { if (i?.reason !== 'destroyed') bad('устройство WebGPU потеряно ' + String(i?.message || '').slice(0, 60)); }).catch(() => { /* */ });
    w?.addEventListener?.('uncapturederror', (e) => { st.errs++; console.warn('[gpu] ошибка WebGPU:', e?.error?.message); if (st.errs >= 3) bad('ошибки WebGPU: ' + String(e?.error?.message || '').slice(0, 60)); });
  } catch { /* */ }
  // ошибки шейдеров движок пишет в console.error — слушаем только на время проверки
  const origErr = console.error;
  const SH = /shader|wgsl|glsl|transpil|pipeline|webgpu/i;
  console.error = (...a: unknown[]): void => {
    try {
      const s = a.map((x) => (typeof x === 'string' ? x : (x as Error)?.message || '')).join(' ');
      if (SH.test(s)) { st.shaderErrs++; bad('шейдер: ' + s.slice(0, 60)); }
    } catch { /* */ }
    origErr.apply(console, a as []);
  };
  const t0 = performance.now();
  let first = 0, frames = 0, hid = 0, hidAt = 0, ended = false;
  const end = (): void => { if (ended) return; ended = true; console.error = origErr; app.off('frameend', onFrame); window.clearInterval(nf); };
  const onVis = (): void => { if (document.hidden) hidAt = performance.now(); else if (hidAt) { hid += performance.now() - hidAt; hidAt = 0; } };
  document.addEventListener('visibilitychange', onVis);
  // обычный выход до конца проверки — не неудача
  window.addEventListener('pagehide', () => { if (!failedNow && !st.ok) ls.del(ARM_KEY); });
  let f0 = 0;
  const onFrame = (): void => {
    const now = performance.now();
    if (!f0) f0 = now;
    if (failedNow) { end(); return; }
    // кадры считаем с готовности мира (во время загрузки движок переводит шейдеры, кадры рваные), но не позже 2 мин
    if (!first) { if (Number((window as unknown as { __kwReadyAt?: number }).__kwReadyAt) > 0 || now - f0 > 120000) { first = now; hid = 0; } return; }
    frames++;
    const sec = (now - first - hid - (hidAt ? now - hidAt : 0)) / 1000;
    if (sec < PROBE_S) return;
    st.fps = Math.round((frames / sec) * 10) / 10;
    end();
    if (st.fps < MIN_FPS) { bad(`мало кадров (${st.fps} к/с)`); return; }
    st.ok = true;
    ls.del(ARM_KEY);
    ls.set(OK_KEY, `${new Date().toISOString().slice(0, 16)} ${st.fps} к/с`);
    console.info('[gpu] WebGPU проверка пройдена,', st.fps, 'к/с');
  };
  app.on('frameend', onFrame);
  dev.once('destroy', () => { end(); if (!failedNow && !st.ok) ls.del(ARM_KEY); });   // мир закрыли до конца проверки
  const nf = window.setInterval(() => { if (!f0 && performance.now() - t0 > NOFRAME_S * 1000 && !document.hidden) { end(); bad('нет кадров'); } }, 5000);
}

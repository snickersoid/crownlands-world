// Короткие ролики-заставки (Олег 14.10): вход в замок, спуск в пещеру. Сняты Veo 3.1 по кадрам Gemini (gen.py на 136,
// /root/work/gen). Ролик ~0.5–0.7 МБ грузится только в момент события; тап — пропустить. Один и тот же ролик —
// не чаще раза в 15 минут, чтобы не надоедал.
export type CutKey = 'castle' | 'cave' | 'portal_in' | 'portal_out';
const SRC: Record<CutKey, string> = { castle: 'assets/video/castle_enter.mp4', cave: 'assets/video/cave_enter.mp4', portal_in: 'assets/video/portal_in.mp4', portal_out: 'assets/video/portal_out.mp4' };
const GAP_MS = 15 * 60_000;
const SEEN_KEY = 'surv:cut-seen-v1';
let busy = false;

function seen(): Record<string, number> { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') as Record<string, number>; } catch { return {}; } }

/** Показать ролик (если давно не показывали). onEnd — когда закончился или пропущен. */
export function playCutscene(key: CutKey, onEnd?: () => void): boolean {
  const s = seen();
  if (busy || Date.now() - (s[key] || 0) < GAP_MS) return false;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify({ ...s, [key]: Date.now() })); } catch { /* */ }
  busy = true;
  const ov = document.createElement('div');
  ov.id = 'kg-cut';
  ov.style.cssText = 'position:fixed;inset:0;z-index:2147482000;background:#000;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .35s';
  const v = document.createElement('video');
  v.src = SRC[key]; v.poster = SRC[key].replace('.mp4', '.jpg');
  v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
  v.preload = 'auto';
  v.style.cssText = 'max-width:100%;max-height:100%;width:100%;height:100%;object-fit:cover';
  const skip = document.createElement('div');
  skip.textContent = '⏭';
  skip.style.cssText = 'position:absolute;right:14px;bottom:calc(18px + env(safe-area-inset-bottom));padding:6px 14px;border-radius:16px;border:1px solid rgba(255,230,170,.5);background:rgba(0,0,0,.45);color:#ffe9b0;font:800 18px system-ui,sans-serif';
  ov.append(v, skip);
  document.body.appendChild(ov);
  requestAnimationFrame(() => { ov.style.opacity = '1'; });
  let done = false;
  const end = (): void => {
    if (done) return; done = true;
    ov.style.opacity = '0';
    setTimeout(() => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* */ } ov.remove(); busy = false; onEnd?.(); }, 380);
  };
  const stop = (e: Event): void => { e.stopPropagation(); e.preventDefault(); };
  ov.addEventListener('pointerdown', (e) => { stop(e); end(); });
  for (const ev of ['click', 'pointerup', 'touchstart', 'touchend', 'wheel']) ov.addEventListener(ev, stop);
  v.addEventListener('ended', end);
  v.addEventListener('error', end);
  setTimeout(end, 9000);   // страховка: не держать игрока
  // со звуком, если браузер позволит; иначе — без звука
  let vol = 0.6;
  try { if (localStorage.getItem('surv:sfx') === '0') vol = 0; vol *= Math.max(0, Math.min(1, parseFloat(localStorage.getItem('surv:vol') ?? '0.6') || 0.6)); } catch { /* */ }
  v.volume = vol; v.muted = vol === 0;
  v.play().catch(() => { v.muted = true; v.play().catch(end); });
  return true;
}

/** Идёт ролик: пока он на экране, порталы не срабатывают повторно, мобы пещеры ждут. */
export function cutBusy(): boolean { return busy; }

/** Олег 14.10: вход в портал и выход из него — два ролика подряд в одном окне. onSwap — перенос лорда, пока экран закрыт
 *  (между роликами или при пропуске). false — ролик не показан (недавно был), тогда переносит сам вызывающий. */
export function playPortal(onSwap: () => void): boolean {
  const s = seen();
  if (busy || Date.now() - (s.portal || 0) < GAP_MS) return false;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify({ ...s, portal: Date.now() })); } catch { /* */ }
  busy = true;
  const ov = document.createElement('div');
  ov.id = 'kg-cut';
  ov.style.cssText = 'position:fixed;inset:0;z-index:2147482000;background:#000;opacity:0;transition:opacity .3s';
  let vol = 0.6;
  try { if (localStorage.getItem('surv:sfx') === '0') vol = 0; vol *= Math.max(0, Math.min(1, parseFloat(localStorage.getItem('surv:vol') ?? '0.6') || 0.6)); } catch { /* */ }
  const mk = (key: CutKey): HTMLVideoElement => {
    const v = document.createElement('video');
    v.src = SRC[key]; v.poster = SRC[key].replace('.mp4', '.jpg');
    v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    v.preload = 'auto';
    v.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover';
    v.volume = vol; v.muted = vol === 0;
    return v;
  };
  const vin = mk('portal_in'), vout = mk('portal_out');
  vout.style.visibility = 'hidden';
  const flash = document.createElement('div');   // вспышка на стыке роликов
  flash.style.cssText = 'position:absolute;inset:0;background:radial-gradient(circle,#fff 0,#cfe0ff 45%,#6f8cff 100%);opacity:0;transition:opacity .25s;pointer-events:none';
  const skip = document.createElement('div');
  skip.textContent = '⏭';
  skip.style.cssText = 'position:absolute;right:14px;bottom:calc(18px + env(safe-area-inset-bottom));padding:6px 14px;border-radius:16px;border:1px solid rgba(255,230,170,.5);background:rgba(0,0,0,.45);color:#ffe9b0;font:800 18px system-ui,sans-serif';
  ov.append(vout, vin, flash, skip);
  document.body.appendChild(ov);
  requestAnimationFrame(() => { ov.style.opacity = '1'; });
  const play = (v: HTMLVideoElement, fail: () => void): void => { v.play().catch(() => { v.muted = true; v.play().catch(fail); }); };
  let swapped = false, stage = 0, done = false;
  const swap = (): void => { if (swapped) return; swapped = true; try { onSwap(); } catch (e) { console.warn('portal swap', e); } };
  const kill = (v: HTMLVideoElement): void => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* */ } };
  const end = (): void => {
    if (done) return; done = true;
    swap();
    ov.style.opacity = '0';
    setTimeout(() => { kill(vin); kill(vout); ov.remove(); busy = false; }, 330);
  };
  const next = (): void => {   // вход кончился: вспышка, перенос, выход
    if (stage) return; stage = 1;
    flash.style.opacity = '1';
    setTimeout(() => {
      swap();
      kill(vin); vin.style.display = 'none'; vout.style.visibility = 'visible';
      play(vout, end);
      flash.style.opacity = '0';
    }, 260);
  };
  const stop = (e: Event): void => { e.stopPropagation(); e.preventDefault(); };
  ov.addEventListener('pointerdown', (e) => { stop(e); end(); });
  for (const ev of ['click', 'pointerup', 'touchstart', 'touchend', 'wheel']) ov.addEventListener(ev, stop);
  vin.addEventListener('ended', next);
  vin.addEventListener('error', next);
  vout.addEventListener('ended', end);
  vout.addEventListener('error', end);
  setTimeout(end, 15000);   // страховка: не держать игрока
  play(vin, next);
  return true;
}

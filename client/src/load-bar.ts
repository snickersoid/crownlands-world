// Олег 14.10: полоса загрузки под мельницей — игрок видит, сколько осталось.
// Считает ассеты PlayCanvas (добавлены / загружены); полоса только растёт, до 100% доходит на done().
// Повторный вызов для того же экрана не рисует вторую полосу, а подключает к ней счёт ассетов
// (boot.ts ставит полосу сразу после выбора графики, main.ts подключает к ней игру).
import type * as pc from 'playcanvas';
import { t } from './i18n';

const CSS = `.ld-bar{width:min(260px,72vw);margin:2px auto 0;text-align:center;font-family:Philosopher,Georgia,serif}
.ld-bar .ld-tr{position:relative;height:14px;border-radius:8px;padding:2px;background:linear-gradient(#24180c,#120c06);border:1px solid #c9a24a;box-shadow:inset 0 0 0 1px rgba(16,11,6,.9),0 0 0 1px rgba(201,162,74,.25),0 4px 14px rgba(0,0,0,.55);box-sizing:border-box}
.ld-bar .ld-f{height:100%;width:0;border-radius:6px;background:linear-gradient(180deg,#fff2b8 0%,#f0cf6a 35%,#c9a24a 70%,#8f6a26 100%);box-shadow:0 0 8px rgba(240,207,106,.55);transition:width .25s linear}
.ld-bar .ld-p{margin-top:7px;font-size:15px;letter-spacing:.06em;color:#f4dc92;text-shadow:0 1px 6px rgba(0,0,0,.7)}`;

export interface LoadBar { done(): void; stop(): void }
type Reg = { on?: (e: string, f: () => void) => void; off?: (e: string, f: () => void) => void };
const bars = new WeakMap<Element, { track(app: pc.Application | null | undefined): void; bar: LoadBar }>();

export function attachLoadBar(app: pc.Application | null | undefined, host: Element | null | undefined): LoadBar {
  const noop = { done() { /* */ }, stop() { /* */ } };
  if (!host) return noop;
  const had = bars.get(host);
  if (had) { had.track(app); return had.bar; }
  try {
    if (!document.getElementById('ld-bar-css')) { const s = document.createElement('style'); s.id = 'ld-bar-css'; s.textContent = CSS; document.head.appendChild(s); }
    const box = document.createElement('div');
    box.className = 'ld-bar';
    box.innerHTML = '<div class="ld-tr"><div class="ld-f"></div></div><div class="ld-p">0%</div>';
    const mill = host.querySelector('.pl-mill,.kg-mill');
    if (mill) mill.after(box); else host.appendChild(box);
    const fill = box.querySelector('.ld-f') as HTMLElement, pct = box.querySelector('.ld-p') as HTMLElement;
    let total = 0, loaded = 0, shown = 0, timer = 0;
    const t0 = performance.now();
    const regs: Reg[] = [];
    const onAdd = (): void => { total++; };
    let lastLoad = performance.now(), netEl: HTMLElement | null = null;
    const onLoad = (): void => { loaded++; lastLoad = performance.now(); if (netEl) netEl.style.display = 'none'; };
    const track = (a: pc.Application | null | undefined): void => {
      const reg = a?.assets as unknown as Reg | undefined;
      if (!reg?.on || regs.includes(reg)) return;
      regs.push(reg); reg.on('add', onAdd); reg.on('load', onLoad); reg.on('error', onLoad);
    };
    const paint = (v: number): void => { shown = v; fill.style.width = `${v}%`; pct.textContent = `${Math.floor(v)}%`; };
    const tick = (): void => {
      // Доля загруженных (с запасом на ещё не добавленные) + медленный рост по времени, чтобы полоса не замирала.
      const byAssets = total ? (loaded / (total + 4)) * 92 : 0;
      const byTime = 60 * (1 - Math.exp(-(performance.now() - t0) / 25000));
      const target = Math.min(95, Math.max(byAssets, byTime));
      if (target > shown) paint(shown + Math.max(0.3, (target - shown) * 0.25));
      // Сводка 03.11 (сеть встала на 12–26 с, игрок закрыл игру): ассеты ждут, а ни один не пришёл 7 с — пишем, что это связь и игра догрузится
      if (total > loaded && performance.now() - lastLoad > 7000 && !netEl?.isConnected) {
        try { netEl = document.createElement('div'); netEl.className = 'ld-net'; netEl.style.cssText = 'max-width:min(300px,80vw);margin:8px auto 0;font-size:13px;line-height:1.35;opacity:.85'; netEl.textContent = t('k.loading_net'); box.appendChild(netEl); } catch { /* */ }
      } else if (netEl && netEl.style.display === 'none' && total > loaded && performance.now() - lastLoad > 7000) netEl.style.display = '';
    };
    const stop = (): void => { if (timer) { clearInterval(timer); timer = 0; } for (const r of regs) { r.off?.('add', onAdd); r.off?.('load', onLoad); r.off?.('error', onLoad); } regs.length = 0; };
    const bar = { done() { stop(); paint(100); }, stop };
    track(app);
    timer = window.setInterval(tick, 120);
    bars.set(host, { track, bar });
    return bar;
  } catch { return noop; }
}

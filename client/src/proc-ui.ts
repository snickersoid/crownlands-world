// PROCWIN 20.11 (Дрон: «убери квадратики складов с переработки, сделай окно для переработки — открывается, когда лорд подходит;
// чтобы можно было остановить и выбирать, что перерабатывать, новые ресурсы — от уровня переработки»).
// Окно открывается само у входа переработки поместья и закрывается, когда лорд отошёл. Данные и действия — в мире (procInfo/procAct).
import type { ProcInfo } from './kingdom-world';

export interface ProcWorld { procInfo(): ProcInfo | null; procAct(a: string, v?: number): string; procScreen(): { x: number; y: number } | null }

let box: HTMLDivElement | null = null, timer = 0, closedByUser = false, drag: { id: number; dx: number; dy: number } | null = null;

const CSS = `
#kg-proc{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10050;width:min(300px,86vw);max-height:86vh;overflow:auto;
  padding:10px 12px 12px;border-radius:16px;border:1px solid #c9a24a;background:linear-gradient(180deg,rgba(46,34,16,.96),rgba(26,19,9,.96));
  color:#f3e3bd;font:600 13px/1.35 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.55)}
#kg-proc .kp-hd{display:flex;align-items:center;gap:8px;font-size:16px;cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}
#kg-proc .kp-hd b{flex:1;color:#ffe08a}
#kg-proc .kp-x{min-width:32px;padding:4px 8px;border-radius:9px;border:1px solid #8a6d2e;background:rgba(0,0,0,.3);color:#ffe2a8;font:800 14px system-ui,sans-serif}
#kg-proc .kp-st{margin:6px 0 8px;padding:6px 9px;border-radius:10px;background:rgba(0,0,0,.28);font-size:13px}
#kg-proc .kp-row{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;margin:3px 0}
#kg-proc .kp-row span{opacity:.8}
#kg-proc .kp-h{margin:10px 0 5px;font-size:12px;color:#e8c15a;text-transform:uppercase;letter-spacing:.4px}
#kg-proc .kp-rc{display:flex;flex-direction:column;gap:2px;width:100%;text-align:left;margin:4px 0;padding:7px 9px;border-radius:11px;
  border:1px solid #6e5a2c;background:rgba(0,0,0,.25);color:#f3e3bd;font:700 13px system-ui,sans-serif}
#kg-proc .kp-rc small{font-weight:600;font-size:11px;opacity:.75}
#kg-proc .kp-rc.on{border-color:#9fe08a;background:rgba(60,110,40,.35)}
#kg-proc .kp-rc.lk{opacity:.5}
#kg-proc .kp-bt{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
#kg-proc .kp-b{flex:1 1 45%;padding:9px 6px;border-radius:11px;border:1px solid #c9a24a;background:linear-gradient(180deg,#6b5222,#45330f);color:#ffe8b0;font:800 13px system-ui,sans-serif}
#kg-proc .kp-b.go{border-color:#9fe08a;background:linear-gradient(180deg,#4fa04a,#2f6e2c);color:#fff}
#kg-proc .kp-b.red{border-color:#ff9a7a;background:linear-gradient(180deg,#a8462e,#6e2a1a);color:#fff}
#kg-proc .kp-b:disabled{opacity:.45}
#kg-proc .kp-n{font-size:11px;opacity:.7;margin-top:8px}
`;

export function procOpen(world: ProcWorld, toast: (m: string, ok?: boolean) => void): void {
  closedByUser = false;
  if (!box) {
    if (!document.getElementById('kp-css')) { const st = document.createElement('style'); st.id = 'kp-css'; st.textContent = CSS; document.head.appendChild(st); }
    box = document.createElement('div');
    box.id = 'kg-proc';
    box.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      // PROCDRAG 20.11 (Дрон: «открывалось по центру и можно было передвигать, но само не прыгало»): тянется за шапку
      const t = e.target as HTMLElement;
      if (!box || !t.closest('.kp-hd') || t.closest('[data-a]')) return;
      const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      box.style.transform = 'none'; box.style.left = `${r.left}px`; box.style.top = `${r.top}px`;
      drag = { id: e.pointerId, dx, dy };
      try { box.setPointerCapture(e.pointerId); } catch { /* */ }
    });
    box.addEventListener('pointermove', (e) => {
      if (!box || !drag || e.pointerId !== drag.id) return;
      e.stopPropagation();
      const w = box.offsetWidth;
      box.style.left = `${Math.round(Math.max(6 - w + 60, Math.min(window.innerWidth - 60, e.clientX - drag.dx)))}px`;
      box.style.top = `${Math.round(Math.max(0, Math.min(window.innerHeight - 40, e.clientY - drag.dy)))}px`;
    });
    const dragEnd = (e: PointerEvent): void => { if (drag && e.pointerId === drag.id) drag = null; };
    box.addEventListener('pointercancel', dragEnd);
    box.addEventListener('pointerup', (e) => {
      if (drag && e.pointerId === drag.id) { drag = null; return; }
      const b = (e.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
      if (!b || (b as HTMLButtonElement).disabled) return;
      const a = b.dataset.a || '';
      if (a === 'x') { closedByUser = true; procClose(); return; }
      let m = world.procAct(a, Number(b.dataset.v) || 0);
      if (a === 'stop') { const r = world.procAct('back'); if (r) m = `${m} · ${r.replace(/^✅ /, '')}`; }   // SMELT-ONOFF 30.11 (Дрон ← Дмитрий: «Вернуть сырьё нафига? Достаточно ВКЛ и ВЫКЛ»): выключение само возвращает сырьё изнутри на склад
      if (m) toast(m, m.startsWith('✅'));
      draw(world);
    });
    document.body.appendChild(box);
  }
  box.style.display = 'block';
  box.style.left = '50%'; box.style.top = '50%'; box.style.right = ''; box.style.transform = 'translate(-50%,-50%)';   // PROCDRAG 20.11: открывается по центру
  draw(world);
  if (!timer) timer = window.setInterval(() => { if (box && box.style.display !== 'none') draw(world); }, 1000);
}

export function procClose(): void {
  if (box) box.style.display = 'none';
  if (timer) { clearInterval(timer); timer = 0; }
}
/** Мир сообщил «лорд у входа» ещё раз (что-то занёс) — перерисовать, но не открывать, если лорд закрыл окно сам. */
export function procRefresh(world: ProcWorld, toast: (m: string, ok?: boolean) => void): void {
  if (box && box.style.display !== 'none') draw(world);
  else if (!closedByUser) procOpen(world, toast);
}

// PROCDRAG 20.11 (Дрон: «оно постоянно прыгает туда-сюда при движении»): окно больше не ездит за постройкой — по центру, двигает лорд сам.

function draw(world: ProcWorld): void {
  if (!box) return;
  const i = world.procInfo();
  if (!i) { procClose(); return; }
  // PROC-NOROWS 04.12 (Дрон: «убрать эти показания, они не нужны игроку»): строки сырьё/готово/внутри/скорость убраны из окна переработки
  // PROC-ROWS 01.12 (Дрон ← AnykeyAM: «одинаковые строчки при переработке металла в сталь… как руды в металл; проверить все переработки»): у всех строк и переработок одни и те же 4 строки — сырьё и готовое на складе, внутри в работе, скорость (сырья в час)
  // PROCAUTO 20.11 (Дрон): рук нет — берёт со склада квадрата и кладёт туда сама; перерабатывается только выбранное, остальное стоит
  const rcs = i.recipes.map((r) => `<button type="button" class="kp-rc${r.i === i.sel ? ' on' : ''}${r.lock ? ' lk' : ''}" data-a="sel" data-v="${r.i}"${r.lock ? ' disabled' : ''}>
      <span>${r.i === i.sel && i.run ? '▶ ' : ''}${r.html}</span><small>${r.lock || r.sub}${r.lock ? '' : r.i === i.sel ? (i.run ? ' · перерабатывает' : ' · остановлена') : i.run ? ' · стоит' : ' · нажми — выбрать'}</small></button>`).join('');   // PROCSTOP2 23.11: остановленная от выбора строки не запускается; SMSEL-LOCK 30.11: при работе строки не переключают
  box.innerHTML = `<div class="kp-hd"><span>${i.icon}</span><b>${i.name} · ${i.lv} ур.</b><button type="button" class="kp-x" data-a="x">✕</button></div>
    <div class="kp-st">${i.status}</div>
    <div class="kp-bt">
      <button type="button" class="kp-b ${i.run ? 'red' : 'go'}" data-a="${i.run ? 'stop' : 'run'}">${i.run ? '⏸ Выключить' : '▶ Включить'}</button>
    </div>
    <div class="kp-h">Что перерабатывать (только одно)</div>${i.run ? '<div class="kp-n" style="margin:0 0 4px">🔒 Идёт переработка. Сменить: «⏸ Выключить» → выбери строку → «▶ Включить»</div>' : ''}${rcs}
    <div class="kp-n">${i.note ? i.note : i.sort ? `Сама берёт сырьё со склада по ${i.R} шт. и кладёт готовое на склад.` : `Сама берёт сырьё со склада квадрата и кладёт готовое на склад.`}</div>`;
}

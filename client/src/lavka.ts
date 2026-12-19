// CE-LAVKA 08.11.2026 (Олег #6385, «да» владельца Алексея #6392): Лавка расходников за CROWN.
// Цена каждого товара — ключ в mp-data/crown-prices-gram.json (GRAM x текущий курс), списывает сервер (PAID_W в crown-econ.mjs),
// игра применяет только после подтверждения сервера (тот же путь, что у CE-PAID: запись «к оплате» + ключ повтора).
import { fmtCe, ceGramTxt, ceGold } from './crown-econ';

export interface LavkaItem { w: string; ic: string; name: string; d: string; a: number; why: string; left: number; free?: boolean }   // free — TP-FREE 23.11: раз в сутки бесплатно
export interface LavkaWorld { lavkaInfo(): LavkaItem[]; lavkaBuy(w: string): Promise<string> }

let box: HTMLDivElement | null = null, ask = '', busy = false;
const mmss = (ms: number): string => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// TP-MENU 27.11 (Дрон: «убери лавку, вместо неё кнопка телепорт: 1 раз в сутки бесплатно, дальше 10к голды»): only='tp_home' — окно только с телепортом.
export function lavkaOpen(world: LavkaWorld, toast: (m: string, ok?: boolean) => void, only = ''): void {
  if (!box) {
    box = document.createElement('div');
    box.id = 'kg-lavka';
    box.style.cssText = 'position:fixed;inset:0;z-index:10055;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.55)';
    box.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.target === box) lavkaClose(); });
    document.body.appendChild(box);
  }
  box.style.display = 'flex';
  const draw = (): void => {
    if (!box || box.style.display === 'none') return;
    const items = world.lavkaInfo().filter((x) => !only || x.w === only);
    const card = (it: LavkaItem): string => {
      const on = it.left > 0 ? `<div style="color:#8fe39a;font-size:11px;margin-top:3px">✅ Действует ещё ${mmss(it.left)}</div>` : '';
      const btn = busy ? `<button type="button" disabled style="${B}">⏳</button>`
        : ask === it.w ? `<button type="button" data-ok="${it.w}" style="${B};background:#3d8a3d">✅ ${only ? 'Телепорт' : it.free ? 'Прочитать' : 'Купить'}</button><button type="button" data-no="1" style="${B};margin-top:4px">✕</button>`
        : it.why ? `<div style="font-size:10px;opacity:.75;max-width:92px;text-align:center">${it.why}</div>`
        : it.free ? `<button type="button" data-buy="${it.w}" style="${B};background:rgba(80,170,90,0.25);color:#8fe39a;border-color:#8fe39a">🎁 Бесплатно<br><small style="opacity:.7;font-size:9px">1 раз в сутки</small></button>`
        : `<button type="button" data-buy="${it.w}" style="${B}">${fmtCe(it.a)} ${ceGold() ? '🪙' : 'CROWN'}<br><small style="opacity:.7;font-size:9px">${ceGramTxt(it.a)}</small></button>`;
      return `<div style="display:flex;gap:10px;align-items:center;padding:9px 10px;margin:6px 0;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,224,138,0.25)">
        <div style="font-size:28px;width:36px;text-align:center">${it.ic}</div>
        <div style="flex:1;min-width:0"><div style="font-weight:800;color:#ffe08a">${it.name}</div><div style="font-size:11px;opacity:.85;line-height:1.3">${it.d}</div>${on}</div>
        <div style="display:flex;flex-direction:column;align-items:stretch">${btn}</div></div>`;
    };
    box.innerHTML = `<div style="width:min(420px,94vw);max-height:84vh;overflow:auto;padding:12px 12px 8px;border-radius:16px;background:#1d1a14;border:1px solid #c9a24a;color:#f3ead2;font:13px system-ui,sans-serif">
      <div style="display:flex;align-items:center;justify-content:space-between"><b style="font-size:16px">${only ? '🌀 Телепорт' : '🧪 Лавка'}</b><button type="button" data-x="1" style="${B}">✕</button></div>
      ${only ? '' : '<div style="font-size:11px;opacity:.75;margin:4px 0 2px">Расходники за CROWN. Цена в GRAM, CROWN по текущему курсу. Оплата сразу после подтверждения.</div>'}
      ${items.length ? items.map(card).join('') : `<p style="opacity:.8">${only ? 'Телепорт пока недоступен.' : 'Лавка пока закрыта.'}</p>`}</div>`;
    box.querySelector('[data-x]')?.addEventListener('pointerup', () => lavkaClose());
    box.querySelectorAll<HTMLElement>('[data-buy]').forEach((b) => b.addEventListener('pointerup', () => { ask = b.dataset.buy || ''; draw(); }));
    box.querySelectorAll<HTMLElement>('[data-no]').forEach((b) => b.addEventListener('pointerup', () => { ask = ''; draw(); }));
    box.querySelectorAll<HTMLElement>('[data-ok]').forEach((b) => b.addEventListener('pointerup', () => {
      const w = b.dataset.ok || ''; if (busy || !w) return;
      busy = true; ask = ''; draw();
      void world.lavkaBuy(w).then((m) => { busy = false; if (m) toast(m, /^(✅|🧪|🍖|🌀|🛠)/.test(m)); if (only && /^🌀/.test(m)) { lavkaClose(); return; } draw(); }, () => { busy = false; draw(); });
    }));
  };
  draw();
  const tick = window.setInterval(() => { if (!box || box.style.display === 'none') { window.clearInterval(tick); return; } if (!busy && !ask) draw(); }, 5000);
}
export function lavkaClose(): void { ask = ''; if (box) box.style.display = 'none'; }
const B = 'padding:6px 9px;border-radius:9px;border:1px solid rgba(255,224,138,0.6);background:rgba(255,209,102,0.14);color:#ffe08a;font-size:11px;font-weight:800;cursor:pointer;-webkit-tap-highlight-color:transparent';

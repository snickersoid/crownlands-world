// Дрон 13.11: блок «Персонажи» в лобби (только Дрон, тест): основной и второй персонаж, создание второго с ником.
// Сама подмена id — alt-char.ts, обмен прогрессом устройства — profile-sync.ts switchCharacter.
import { ALT_ID, ALT_NICK_KEY, ALT_ON_KEY, altActive, altAllowed, altNick, cleanNick, mainName } from './alt-char';
import { switchCharacter } from './profile-sync';

export function mountAltChars(host: HTMLElement): void {
  if (!altAllowed() || document.getElementById('alt-chars')) return;
  const box = document.createElement('div');
  box.id = 'alt-chars';
  box.style.cssText = 'margin:14px auto 0;max-width:420px;width:92%;padding:10px 12px;border-radius:12px;background:rgba(10,18,40,.82);border:1px solid rgba(201,162,74,.55);color:#f5e6c4;font:600 14px system-ui,-apple-system,sans-serif;text-align:center;pointer-events:auto;position:relative;z-index:5';
  const btnCss = 'display:block;width:100%;margin:6px 0 0;padding:9px 10px;border-radius:9px;border:1px solid rgba(201,162,74,.6);background:rgba(255,255,255,.08);color:#f5e6c4;font:700 15px system-ui,-apple-system,sans-serif;cursor:pointer';
  const onCss = 'background:linear-gradient(180deg,#e8c44a,#b8902a);color:#20160a;border-color:#e8c44a';
  let busy = false;
  const status = document.createElement('div');
  status.style.cssText = 'min-height:18px;margin-top:6px;font-size:12px;opacity:.85';
  const go = async (toAlt: boolean): Promise<void> => {
    if (busy || toAlt === altActive()) return;
    busy = true; status.textContent = 'Сохраняю прогресс и меняю персонажа…';
    const to = toAlt ? ALT_ID : String((window as unknown as { __kwRealId?: string }).__kwRealId || '');
    const r = await switchCharacter(to, () => { localStorage.setItem(ALT_ON_KEY, toAlt ? '1' : '0'); });
    if (r === 'ok') return;
    busy = false;
    status.textContent = r === 'push' ? 'Нет связи с сервером: прогресс не сохранён, персонаж не сменён. Попробуй ещё раз.' : 'Не получилось сменить персонажа.';
  };
  const mkBtn = (label: string, on: boolean, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label + (on ? '  ✓ сейчас' : '');
    b.style.cssText = btnCss + (on ? ';' + onCss : '');
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
    return b;
  };
  const render = (): void => {
    box.textContent = '';
    const h = document.createElement('div');
    h.textContent = '👥 Персонажи (тест)';
    h.style.cssText = 'font-size:15px;color:#ffd15c';
    box.appendChild(h);
    const act = altActive(), nick = altNick();
    box.appendChild(mkBtn('👑 ' + mainName(), !act, () => { void go(false); }));
    if (nick) box.appendChild(mkBtn('🧭 ' + nick, act, () => { void go(true); }));
    else {
      const inp = document.createElement('input');
      inp.type = 'text'; inp.maxLength = 20; inp.placeholder = 'Ник второго персонажа';
      inp.style.cssText = 'display:block;width:100%;box-sizing:border-box;margin:8px 0 0;padding:9px 10px;border-radius:9px;border:1px solid rgba(201,162,74,.6);background:rgba(0,0,0,.35);color:#fff;font:600 15px system-ui,-apple-system,sans-serif';
      ['pointerdown', 'touchstart', 'keydown'].forEach((ev) => inp.addEventListener(ev, (e) => e.stopPropagation()));
      box.appendChild(inp);
      box.appendChild(mkBtn('➕ Создать второго персонажа', false, () => {
        const n = cleanNick(inp.value);
        if (n.length < 2) { status.textContent = 'Ник: от 2 до 20 знаков.'; return; }
        localStorage.setItem(ALT_NICK_KEY, n);
        void go(true);
      }));
    }
    box.appendChild(status);
  };
  render();
  host.appendChild(box);
}

// Claude 21.10 (Алексей): «говорить с лошадью» — голосовые команды админов (Алексей, Олег, Дрон) прямо из открытого мира.
// 🐴 → говоришь → голос, снимок экрана и где стоит герой уходят задачей в автопилот «Новых Земель» (сервер бота, /lands/horse/).
// Ответы автопилота приходят репликами лошади. Обновления без закрытия мини-аппа:
//  • живой JS-патч из ленты выполняется сразу (window.__kw — мир);
//  • новая сборка беты: мир сам перезагружается внутри мини-аппа (не в бою), молча, у всех (Дрон 29.10).
import { effZoom } from './ui/ui-zoom';   // UIZ-PIN 26.11
const ADMINS = new Set(['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925']);
const API = '/lands/horse/';
const SINCE_KEY = 'horse:since';

type TgWA = { initData?: string; initDataUnsafe?: { user?: { id?: number } }; HapticFeedback?: { impactOccurred?: (s: string) => void } };
const wa = (): TgWA | undefined => (window as unknown as { Telegram?: { WebApp?: TgWA } }).Telegram?.WebApp;
const uid = (): string => String((window as any).__kwRealId || wa()?.initDataUnsafe?.user?.id || '');   // Дрон 13.11: и со второго персонажа лошадь — от Дрона
const kw = (): any => (window as any).__kw;   // eslint-disable-line @typescript-eslint/no-explicit-any

export const horseAllowed = (): boolean => ADMINS.has(uid());

async function post(path: string, body: Record<string, unknown>): Promise<any> {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData: (window as any).__kwRealInit || wa()?.initData || '', ...body }) });
  return r.json();
}

/** Снимок экрана: WebGL-буфер читаем сразу после кадра (preserveDrawingBuffer выключен), ужимаем до 720 px. */
function snapshot(): Promise<string> {
  return new Promise((resolve) => {
    const w = kw(); const app = w?.app; const cv = (app?.graphicsDevice?.canvas || document.querySelector('canvas')) as HTMLCanvasElement | null;
    if (!cv) { resolve(''); return; }
    let done = false;
    const grab = (): void => {
      if (done) return; done = true;
      try {
        const k = Math.min(1, 720 / Math.max(1, cv.width)); const c = document.createElement('canvas');
        c.width = Math.round(cv.width * k); c.height = Math.round(cv.height * k);
        const g = c.getContext('2d'); if (!g) { resolve(''); return; }
        g.drawImage(cv, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.72));
      } catch { resolve(''); }
    };
    try { if (app?.once) { app.once('frameend', grab); setTimeout(grab, 600); } else grab(); } catch { grab(); }
  });
}

/** Где герой и что вокруг — всё, что дешёво достать из мира, без падений. */
function context(): Record<string, unknown> {
  const w = kw(); const o: Record<string, unknown> = {};
  const n = (v: number): number => Math.round(v * 10) / 10;
  try { const p = w.getPose(); o.pose = Object.fromEntries(Object.entries(p).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, n(v as number)])); } catch { /* */ }
  try { const d = w.heroDir; o.heroDir = [d.x, d.y, d.z].map((v: number) => +v.toFixed(4)); } catch { /* */ }
  for (const k of ['riding', 'flying', 'citOn', 'uidStr', 'heroModelKey', 'camYaw']) { try { const v = w[k]; if (v !== undefined && typeof v !== 'object' && typeof v !== 'function') o[k] = v; } catch { /* */ } }
  try { o.screen = `${innerWidth}x${innerHeight}@${devicePixelRatio}`; } catch { /* */ }
  try { o.ua = navigator.userAgent.slice(0, 160); } catch { /* */ }
  try { o.build = curBuild(); } catch { /* */ }
  try { o.openDialogs = [...document.querySelectorAll('#kg-ov [class*="modal"],#kg-ov [class*="sheet"],#kg-ov [class*="panel"]')].filter((e) => (e as HTMLElement).offsetParent).map((e) => e.className.toString().slice(0, 40)).slice(0, 6); } catch { /* */ }
  return o;
}

const scriptOf = (html: string): string => (html.match(/\/assets\/index-[\w-]+\.js/) || [''])[0];
const curBuild = (): string => { const s = document.querySelector('script[type="module"][src*="/assets/index-"]') as HTMLScriptElement | null; return s ? scriptOf(s.src) : ''; };

let mounted: HTMLElement | null = null;
let moveTo: ((cx: number, cy: number) => void) | null = null;
/** Олег 22.10: кнопку «Скажи» вытащили из веера короны — ставим её центром в точку экрана (место запоминается). */
export function horseMoveTo(cx: number, cy: number): void { moveTo?.(cx, cy); }

export function mountHorse(host: HTMLElement): void {
  if (!horseAllowed() || (mounted && mounted.isConnected)) return;
  const st = document.createElement('style');
  st.textContent = `
#hv-btn{position:absolute;right:8px;top:calc(var(--kg-sat,0px) + 47%);z-index:4;width:62px;height:58px;border:0;border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;
 background:linear-gradient(160deg,rgba(60,40,22,.88),rgba(28,18,10,.88));color:#f6e7c4;font:800 10px system-ui,-apple-system,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.45),inset 0 0 0 1.5px rgba(232,196,74,.55);touch-action:none;-webkit-user-select:none;user-select:none}
#hv-btn i{font-style:normal;font-size:24px;line-height:1}
#hv-btn.rec{background:linear-gradient(160deg,#a8261c,#5a120c);box-shadow:0 0 0 0 rgba(255,80,60,.7);animation:hvp 1.1s infinite}
#hv-btn.busy{opacity:.7}
@keyframes hvp{0%{box-shadow:0 0 0 0 rgba(255,80,60,.7)}100%{box-shadow:0 0 0 16px rgba(255,80,60,0)}}
#hv-say{position:absolute;right:78px;top:calc(var(--kg-sat,0px) + 12px);height:calc(47% + 58px - 12px);z-index:4;max-width:min(70vw,380px);display:flex;flex-direction:column;justify-content:flex-end;gap:6px;align-items:flex-end;overflow:hidden;pointer-events:none}
.hv-b{pointer-events:auto;touch-action:none;-webkit-user-select:none;user-select:none;padding:9px 12px;border-radius:14px 14px 4px 14px;background:rgba(250,240,214,.96);color:#2a1b0c;font:600 13px/1.35 system-ui,-apple-system,sans-serif;box-shadow:0 3px 12px rgba(0,0,0,.35);white-space:pre-wrap;word-break:break-word;max-height:18vh;overflow:hidden;flex-shrink:0;font-size:12.5px;transition:opacity .5s,transform .5s}
.hv-b b{color:#7a4a12}
.hv-b.me{background:rgba(40,30,18,.92);color:#f3e6c6;border-radius:14px 14px 14px 4px}
.hv-b.out{opacity:0;transform:translateY(-6px)}
#hv-txt{position:absolute;right:78px;top:calc(var(--kg-sat,0px) + 47%);z-index:5;display:none;gap:6px}
#hv-txt input{width:min(60vw,300px);padding:9px 10px;border-radius:10px;border:1.5px solid #c99a3e;background:#fbf3df;color:#2a1b0c;font:600 14px system-ui,sans-serif}
#hv-txt button{border:0;border-radius:10px;padding:0 12px;background:#c99a3e;color:#20160a;font:800 14px system-ui,sans-serif}`;
  const btn = document.createElement('button'); btn.id = 'hv-btn'; btn.type = 'button'; btn.innerHTML = '<i>🐴</i><b>Скажи</b>';
  const say = document.createElement('div'); say.id = 'hv-say';
  const txt = document.createElement('div'); txt.id = 'hv-txt'; txt.innerHTML = '<input placeholder="Напиши лошади…" maxlength="1500"><button type="button">➤</button>';
  host.appendChild(st); host.appendChild(btn); host.appendChild(say); host.appendChild(txt);
  mounted = btn;
  // окно реплик лошади можно отодвинуть от кнопки (Дрон 11.11), сдвиг запоминается
  const SAY_KEY = 'horse:sayoff'; let sayOff = { x: 0, y: 0 };
  try { const v = JSON.parse(localStorage.getItem(SAY_KEY) || 'null'); if (v && isFinite(v.x) && isFinite(v.y)) sayOff = v; } catch { /* */ }
  const sayPlace = (): void => { const sz = effZoom(say) || 1; if (sayOff.x || sayOff.y) say.style.setProperty('translate', Math.round(sayOff.x / sz) + 'px ' + Math.round(sayOff.y / sz) + 'px');   // UIZ-PIN 26.11: сдвиг в px экрана, в стиль — делим на zoom
    else say.style.removeProperty('translate'); };
  sayPlace();

  const bubble = (html: string, me = false, ms = 14000): void => {
    const b = document.createElement('div'); b.className = 'hv-b' + (me ? ' me' : ''); b.innerHTML = html;
    say.appendChild(b); while (say.children.length > 3) say.firstElementChild?.remove();
    b.addEventListener('pointerdown', (e) => {   // тап — убрать реплику; потянуть — передвинуть окно лошади (Дрон 11.11)
      e.stopPropagation(); e.preventDefault();
      const sx = e.clientX, sy = e.clientY, ox = sayOff.x, oy = sayOff.y, r0 = say.getBoundingClientRect(); let mv = false;
      try { b.setPointerCapture(e.pointerId); } catch { /* */ }
      const move = (ev: PointerEvent): void => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!mv && Math.hypot(dx, dy) < 8) return; mv = true; ev.stopPropagation();
        const W = host.clientWidth || innerWidth, H = host.clientHeight || innerHeight, bl = r0.left - ox, bb = r0.bottom - oy;
        sayOff = { x: Math.max(60 - r0.right + ox, Math.min(W - 60 - bl, ox + dx)), y: Math.max(80 - bb, Math.min(H - bb, oy + dy)) }; sayPlace();
      };
      const up = (): void => {
        b.removeEventListener('pointermove', move); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up);
        if (mv) { try { localStorage.setItem(SAY_KEY, JSON.stringify(sayOff)); } catch { /* */ } } else b.remove();
      };
      b.addEventListener('pointermove', move); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    });
    setTimeout(() => { b.classList.add('out'); setTimeout(() => b.remove(), 600); }, ms + Math.min(20000, html.length * 40));
  };
  const esc = (s: string): string => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string));
  const horseSays = (s: string, ms?: number): void => bubble('<b>🐴</b> ' + esc(s), false, ms);

  // ---- отправка ----
  let pendingUntil = 0;
  const send = async (audio: Blob | null, text: string): Promise<void> => {
    btn.classList.add('busy');
    try {
      const shot = await snapshot();
      let a64 = '';
      if (audio) a64 = await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = () => res(''); fr.readAsDataURL(audio); });
      const r = await post('voice', { audio: a64, mime: audio?.type || '', text, shot, ctx: context() });
      if (r && r.ok) { bubble(esc(r.heard || text), true, 8000); horseSays(r.say ? r.say.replace(/^Услышала: «.*?»\. /s, '') : 'Берусь!'); pendingUntil = Date.now() + 40 * 60000; poll(); }
      else horseSays(r?.say || (r?.error === 'auth' ? 'Не узнала тебя — перезайди в мир из бота.' : 'Не получилось отправить, попробуй ещё раз.'));
    } catch { horseSays('Нет связи с конюшней. Попробуй ещё раз.'); }
    btn.classList.remove('busy');
  };

  // ---- запись: тап — начать, тап — отправить; долгое нажатие — писать текстом ----
  let rec: MediaRecorder | null = null; let chunks: BlobPart[] = []; let stream: MediaStream | null = null; let recTimer = 0; let pressT = 0; let longT = 0;
  const stopRec = (sendIt: boolean): void => {
    if (!rec) return; const r = rec; rec = null; clearTimeout(recTimer);
    btn.classList.remove('rec'); btn.innerHTML = '<i>🐴</i><b>Скажи</b>';
    r.onstop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; const b = new Blob(chunks, { type: r.mimeType || 'audio/webm' }); chunks = []; if (sendIt && b.size > 1500) void send(b, ''); else if (sendIt) horseSays('Слишком коротко — нажми и говори, потом нажми ещё раз.'); };
    try { r.stop(); } catch { /* */ }
  };
  const startRec = async (): Promise<void> => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => (window as any).MediaRecorder?.isTypeSupported?.(m)) || '';   // eslint-disable-line @typescript-eslint/no-explicit-any
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined); chunks = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.start(500);
      btn.classList.add('rec'); btn.innerHTML = '<i>🎙</i><b>Готово</b>';
      try { wa()?.HapticFeedback?.impactOccurred?.('medium'); } catch { /* */ }
      recTimer = window.setTimeout(() => stopRec(true), 90000);
    } catch {
      stream?.getTracks().forEach((t) => t.stop()); stream = null; rec = null;
      horseSays('Микрофон недоступен — напиши мне текстом.'); openText();
    }
  };
  const openText = (): void => { txt.style.display = 'flex'; const i = txt.querySelector('input') as HTMLInputElement; setTimeout(() => i.focus(), 50); };
  const sendText = (): void => { const i = txt.querySelector('input') as HTMLInputElement; const v = i.value.trim(); txt.style.display = 'none'; i.value = ''; if (v) void send(null, v); };
  txt.querySelector('button')!.addEventListener('click', (e) => { e.stopPropagation(); sendText(); });
  (txt.querySelector('input') as HTMLInputElement).addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') sendText(); if (e.key === 'Escape') txt.style.display = 'none'; });
  txt.addEventListener('pointerdown', (e) => e.stopPropagation());
  const cstTop = (par: HTMLElement | null): number => {   // PIN-SAFE 15.11 (Дрон): низ кнопок Telegram (--kg-cst) в px родителя — кнопку под них не ставим, там её не нажать
    if (!par) return 0;
    const p = document.createElement('i');
    p.style.cssText = 'position:absolute;left:0;top:var(--kg-cst,var(--kg-sat,0px));width:0;height:0;visibility:hidden;pointer-events:none';
    par.appendChild(p); const v = p.offsetTop || 0; p.remove();
    return Math.max(0, v);
  };
  // ---- перетаскивание: тянуть кнопку куда удобно, место запоминается ----
  const POS_KEY = 'horse:pos';
  let pos: { fx: number; fy: number } | null = null;
  try { const p = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); if (p && isFinite(p.fx) && isFinite(p.fy)) pos = p; } catch { /* */ }
  let hvSnap = false;   // PIN-SNAP 24.11: идёт перенос пальцем
  const place = (): void => {
    if (!pos) return;
    // UIZ-PIN 26.11 (Олег, Sherkhan_FG: при «Размере интерфейса» не 0 значок прыгал и залипал): кнопка в слое с CSS zoom — считаем в px экрана, в стиль делим на zoom
    const hz = effZoom(btn) || 1, W = host.clientWidth || innerWidth, H = host.clientHeight || innerHeight, bw = (btn.offsetWidth || 58) * hz, bh = (btn.offsetHeight || 58) * hz;
    const ct = Math.min(H / 3, cstTop(host));   // PIN-SAFE 15.11: не под кнопки Telegram
    const h0 = host.getBoundingClientRect();   // PIN-EDGE 08.12 (Дрон): до края экрана, а не слоя (на iPhone слой внутри выреза)
    let x = Math.max(-h0.left, Math.min(innerWidth - h0.left - bw, pos.fx * W)), y = Math.max(ct, Math.min(innerHeight - h0.top - bh, pos.fy * H));
    const fit = (window as unknown as { __kwPinFit?: (el: Element, l: number, t: number, w: number, h: number, snap: boolean) => [number, number] }).__kwPinFit;   // PIN-SNAP 24.11 (Дрон): впритык к краям, к соседним значкам вплотную
    if (fit) { const hr = host.getBoundingClientRect(), [l, t] = fit(btn, hr.left + x, hr.top + y, bw, bh, hvSnap); x = l - hr.left; y = t - hr.top; pos = { fx: x / W, fy: y / H }; }
    btn.style.left = x / hz + 'px'; btn.style.top = y / hz + 'px'; btn.style.right = 'auto';
    const onRight = x + bw / 2 > W / 2;
    for (const el of [say, txt]) {
      const ez = effZoom(el) || 1;
      if (onRight) { el.style.right = (W - x + 8) / ez + 'px'; el.style.left = 'auto'; } else { el.style.left = (x + bw + 8) / ez + 'px'; el.style.right = 'auto'; }
    }
    say.style.alignItems = onRight ? 'flex-end' : 'flex-start';
    const sz = effZoom(say) || 1;
    say.style.top = '12px'; say.style.height = Math.max(80, y + bh - 12) / sz + 'px';
    txt.style.top = y / (effZoom(txt) || 1) + 'px';
  };
  place(); addEventListener('resize', () => setTimeout(place, 50));
  addEventListener('kw:layout', () => {   // ROT-SWAP 07.12: место своего положения телефона
    if (!btn.isConnected) return;
    let p: { fx: number; fy: number } | null = null;
    try { p = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch { /* */ }
    if (p && isFinite(p.fx) && isFinite(p.fy)) { pos = p; place(); return; }
    pos = null; btn.style.left = btn.style.top = btn.style.right = '';
    for (const el of [say, txt]) el.style.left = el.style.right = el.style.top = '';
    say.style.alignItems = ''; say.style.height = '';
  });
  setTimeout(place, 1500); setTimeout(place, 4000);   // PIN-SAFE 15.11: --kg-cst приходит от Telegram не сразу
  moveTo = (cx, cy) => {
    const hr = host.getBoundingClientRect(), W = host.clientWidth || innerWidth, H = host.clientHeight || innerHeight;
    pos = { fx: (cx - hr.left - 29) / W, fy: (cy - hr.top - 29) / H }; place();
    try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch { /* */ }
  };
  let dragFrom: { x: number; y: number; bx: number; by: number } | null = null; let dragging = false;
  btn.addEventListener('pointermove', (e) => {
    if (!dragFrom) return;
    const dx = e.clientX - dragFrom.x, dy = e.clientY - dragFrom.y;
    if (!dragging && Math.hypot(dx, dy) < 12) return;
    if (!dragging) { dragging = true; clearTimeout(longT); longT = 0; }
    const W = host.clientWidth || innerWidth, H = host.clientHeight || innerHeight;
    pos = { fx: (dragFrom.bx + dx) / W, fy: (dragFrom.by + dy) / H }; hvSnap = true; place(); hvSnap = false;
  });
  btn.addEventListener('pointercancel', () => { dragFrom = null; dragging = false; });

  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation(); pressT = Date.now();
    const hr = host.getBoundingClientRect(), br = btn.getBoundingClientRect();
    dragFrom = { x: e.clientX, y: e.clientY, bx: br.left - hr.left, by: br.top - hr.top }; dragging = false;
    try { btn.setPointerCapture(e.pointerId); } catch { /* */ }
    longT = window.setTimeout(() => { longT = 0; if (!rec && !dragging) openText(); }, 650);
  });
  btn.addEventListener('pointerup', (e) => {
    e.preventDefault(); e.stopPropagation();
    dragFrom = null;
    if (dragging) { dragging = false; try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch { /* */ } return; }
    if (!longT) return; clearTimeout(longT); longT = 0;
    if (btn.classList.contains('busy')) return;
    if (rec) stopRec(true); else if (Date.now() - pressT < 650) void startRec();
  });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- лента ответов и живые патчи ----
  let since = 0; try { since = Number(localStorage.getItem(SINCE_KEY) || 0); } catch { /* */ }
  let first = !since; let polling = false; let pollT = 0;
  const poll = async (): Promise<void> => {
    if (!btn.isConnected) return;
    clearTimeout(pollT);
    if (!polling) {
      polling = true;
      try {
        const r = await post('feed', { since });
        if (r && r.ok) {
          if (first) { first = false; since = r.last || 0; }   // старое не проигрываем
          else for (const it of r.items || []) {
            since = Math.max(since, it.id);
            if (it.js) {
              try { new Function('kw', 'horseSays', it.js)(kw(), horseSays); horseSays('Поправила вживую' + (it.name ? ' (' + String(it.name).replace(/\.js$/, '') + ')' : '') + ' — уже работает.'); }
              catch (e) { horseSays('Живая правка не встала: ' + String((e as Error).message).slice(0, 120)); }
            } else if (it.text) {
              const tx = String(it.text).replace(/[*_`#]+/g, '').trim();
              if (/^🔍 Проверяет/.test(tx) || /^⏳/.test(tx)) continue;                       // служебный шум автопилота
              if (/^🤖 Взял в работу/.test(tx)) { horseSays('Взялась за дело, скоро вернусь.'); continue; }
              const line = (tx.split(String.fromCharCode(10)).map((x) => x.trim()).find((x) => x.length > 2) || tx).replace(/^[✅❌⚠️🔍🤖\s]+/u, '');
              horseSays(line.length > 180 ? line.slice(0, 170).replace(/\s+\S*$/, '') + '… (подробно — в боте)' : line, 12000);   // Олег 21.10: «портянка на пол экрана» — в игре только суть
            }
          }
          try { localStorage.setItem(SINCE_KEY, String(since)); } catch { /* */ }
        }
      } catch { /* сеть */ }
      polling = false;
    }
    pollT = window.setTimeout(poll, Date.now() < pendingUntil ? 4000 : 20000);
  };
  void poll();

  horseBusy = () => !!rec || txt.style.display === 'flex';   // запись голоса / ввод текста — не перезагружать
}

// ---- новая сборка беты → перезапуск мира внутри мини-аппа ----
// Дрон 01.11: «перезагрузка только мне» — проверка жила в кнопке лошади (она только у админов); теперь у всех игроков мира.
let horseBusy: () => boolean = () => false;
// UPD-10S → UPD-30S (Дрон 24.11): перед перезагрузкой на новую сборку — таймер 30 с «Игра будет перезагружена».
// Если за эти 30 с начался бой, плавание, запись голоса или «Позже» — отменяем, перезагрузка будет позже.
function updCountdown(): Promise<boolean> {
  return new Promise((done) => {
    const ru = (() => { try { return !/^en/i.test(String(localStorage.getItem('surv:lang') || navigator.language || 'ru')); } catch { return true; } })();
    const b = document.createElement('div');
    b.id = 'hv-upd-timer';
    b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 96px);z-index:100001;width:max-content;max-width:min(92vw,420px);box-sizing:border-box;padding:10px 16px;border-radius:12px;background:rgba(20,16,8,.94);border:1px solid #c9a24a;color:#ffd34d;font:800 15px system-ui,sans-serif;text-align:center;box-shadow:0 2px 10px rgba(0,0,0,.6);pointer-events:none';
    document.getElementById('ce-update-bar')?.remove();
    document.body.appendChild(b);
    let n = 30;   // UPD-30S (Дрон 24.11): 30 с вместо 10
    const draw = (): void => { b.textContent = ru ? `🔄 Обновление! Игра будет перезагружена через ${n} с` : `🔄 Update! The game will reload in ${n} s`; };
    draw();
    const t = window.setInterval(() => {
      const k = kw();
      let stop = false;
      try { stop = horseBusy() || !!k?.updateBusy?.() || !!k?.isSailing?.() || (k?.exitLockSec?.() || 0) > 0 || ((window as unknown as { __ceUpdLater?: number }).__ceUpdLater || 0) > Date.now(); } catch { /* */ }
      if (stop) { clearInterval(t); b.remove(); done(false); return; }
      n--;
      if (n <= 0) { clearInterval(t); b.textContent = ru ? '🔄 Перезагружаю…' : '🔄 Reloading…'; done(true); return; }
      draw();
    }, 1000);
  });
}
let watching = false;
declare const __BUILD_STAMP__: string;   // FAST-ENTRY 08.12: штамп сборки (vite define), он же в version.json
export function watchBuild(): void {
  if (watching) return;
  const base = curBuild(); if (!base) return;
  watching = true;
  const checkBuild = async (): Promise<void> => {
    if (checking) return;
    checking = true;
    try {
      // FAST-ENTRY 08.12: сверка по version.json (21 байт) вместо всей страницы (28 КБ каждые 15 с ≈ 7 МБ/час на игрока)
      const vj = await (await fetch(`${(import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/'}version.json?t=${Date.now()}`, { cache: 'no-store' })).json() as { v?: string };
      const nb = vj && vj.v ? String(vj.v) : '';
      if (nb && typeof __BUILD_STAMP__ !== 'undefined' && nb !== __BUILD_STAMP__) {
        const lock = (() => { try { return kw()?.exitLockSec?.() || 0; } catch { return 0; } })();
        // Дрон 29.10: на тесте перезагружаем всех молча, без баннера; ждём только конца боя, записи голоса и ввода текста
        const sail = (() => { try { return !!kw()?.isSailing?.(); } catch { return false; } })();   // Дрон 05.11: в плавании не перезагружать — лорд терял судно и груз на борту
        const fight = (() => { try { return !!kw()?.updateBusy?.(); } catch { return false; } })();   // HV-FIGHT 18.11: в бою не перезагружать — лорд оставался биться без игрока и погибал
        const later = (() => { try { return ((window as unknown as { __ceUpdLater?: number }).__ceUpdLater || 0) > Date.now(); } catch { return false; } })();   // UPD-LATER 18.11: игрок нажал «Позже» на плашке — 15 мин не перезагружаем
        // UPD-FAST 05.12 (Дрон «открываю игру — всё прыгает, перезагружается после входа»): только открыл игру или вернулся
        // в свёрнутую — новая сборка ставится сразу, без 30 с таймера посреди начатой игры
        const lastUpd = (() => { try { return Number(sessionStorage.getItem('surv:hv-upd-at')) || 0; } catch { return 0; } })();
        const fresh = (performance.now() < 25000 || Date.now() - backAt < 10000) && Date.now() - lastUpd > 60000;   // не по кругу
        if (fresh && !horseBusy() && lock <= 0 && !sail && !fight) { try { sessionStorage.setItem('surv:hv-reenter', '1'); sessionStorage.setItem('surv:hv-upd-at', String(Date.now())); location.reload(); } catch { /* */ } return; }
        if (!horseBusy() && lock <= 0 && !sail && !fight && !later) { if (await updCountdown()) { try { sessionStorage.setItem('surv:hv-reenter', '1'); sessionStorage.setItem('surv:hv-upd-at', String(Date.now())); location.reload(); } catch { /* */ } return; } }   // Дрон 01.11: после перезагрузки — сразу в мир (game.ts)
      }
    } catch { /* */ }
    checking = false;
    tmr = window.setTimeout(checkBuild, 15000);
  };
  // UPD-FAST 05.12: первая сверка через 3 с после входа и сразу при возврате в свёрнутую игру
  let tmr = window.setTimeout(checkBuild, 3000);
  let backAt = 0;
  let checking = false;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    backAt = Date.now(); clearTimeout(tmr); tmr = window.setTimeout(checkBuild, 500);
  });
}

// Олег 02.11: Сундук кладоискателя — окно в «Люди» под «Рабы», разовое письмо «за что дан», свиток с картой кладов.
// Сервер — mp-server/treasure.mjs (/kingdoms/treasure): кому сундук, раскладка мест, лопата, выдача находки.
// В мире метки и раскопки — treasure* в kingdom-world.ts, лопата в зале Василиска — cave.ts (wantShovel).
// Карта свитка — та же запечённая схема рельефа, что у Карты мира (relief-map-lite), перекрашенная под пергамент.
import type { KingdomWorld } from './kingdom-world';
import { t, currentLang } from './i18n';
import { RELIEF_MAP_LITE } from './environment/relief-map-lite-meta';
import { RELIEF_MAP } from './environment/relief-map-meta';

interface Ctx { overlay: () => HTMLElement | null; world: () => KingdomWorld | null; toast: (m: string, good?: boolean) => void; api: () => string; user: () => { id: string; name: string } }
interface Spot { i: number; d: number[]; k: number; got: boolean }
interface View { ok: boolean; has?: boolean; why?: string[]; x2?: boolean; seen?: boolean; sh?: boolean; s?: Spot[]; n?: number; c?: Record<string, number[]>; add?: number; crownA?: number; err?: string }

const CHEST_IMG = 'assets/icons/trs-chest.webp';
const RU = (): boolean => currentLang() === 'ru';
const L = (ru: string, en: string): string => (RU() ? ru : en);

let C: Ctx | null = null, V: View | null = null, timer = 0, introShown = false, movedNote = false;

const shKey = (): string => { const id = C?.user()?.id; return id ? 'kw-trs-shovel:' + id : ''; };
async function call(body: Record<string, unknown>): Promise<View | null> {
  const u = C?.user();
  if (!C || !u?.id) return null;
  try {
    const r = await fetch(`${C.api()}/kingdoms/treasure`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: u.id, ...body }) });
    const d = await r.json() as View;
    if (d && d.ok && d.has !== undefined) { V = d; apply(); }
    return d;
  } catch { return null; }
}
function apply(): void {
  const w = C?.world();
  if (!w || !V) return;
  w.treasureSet(V.has ? (V.s || []).filter((s) => !s.got) : [], !!V.sh, !!V.has, dig, !!V.seen);   // Олег 02.11 (3): после первого показа свитка — места на Карте мира
  if (V.has && !V.sh && shKey() && localStorage.getItem(shKey())) setTimeout(() => void call({ op: 'shovel' }), 3000);   // Дрон 03.11: лопата взята, а сервер её не записал — дослать
  if (V.has && !V.seen && !introShown) intro();
}
async function dig(i: number, pos: number[]): Promise<void> {
  const w = C?.world();
  if (!w || !C) return;
  const d = await call({ op: 'dig', i, pos });
  if (d?.ok && d.add) { w.treasureGot(i, d.add, d.crownA || 0); return; }
  const err = d?.err || '';
  if (err === 'shovel') C.toast('🪏 ' + L('Здесь клад зарыт глубоко — нужна лопата. Она спрятана в подземелье, в зале Василиска.', 'The treasure is buried deep here: you need a shovel. It is hidden in the dungeon, in the Basilisk hall.'));
  else if (err === 'far') C.toast('🧭 ' + L('Подойдите ближе к метке клада.', 'Come closer to the treasure mark.'));
  else if (err !== 'busy') C.toast(t('k.net_down'));
}

export function initTreasure(c: Ctx): void {
  C = c;
  if (timer) clearInterval(timer);
  const ready = (): boolean => !!C?.world() && !!(window as unknown as { __kwReadyAt?: number }).__kwReadyAt;
  const first = (): void => { if (ready()) void call({ op: 'view' }); else setTimeout(first, 5000); };
  setTimeout(first, 6000);
  timer = window.setInterval(() => { if (ready()) void call({ op: 'view' }); }, 90000);
}
/** Лорд взял лопату в зале Василиска. */
export function treasureShovel(): void {
  if (!C) return;
  C.toast('🪏 ' + L('Лопата ваша! Теперь можно копать клад там, где на карте крестик.', 'The shovel is yours! Now you can dig where the map has a cross.'), true);
  try { if (shKey()) localStorage.setItem(shKey(), '1'); } catch { /* */ }   // Дрон 03.11: помним подобранную лопату, пока сервер её не подтвердит
  void call({ op: 'shovel' });
}

// ───── окно в «Люди», под «Рабы» ─────
export function treasureHtml(): string {
  if (!V?.has) return '';
  const all = V.s || [], got = all.filter((s) => s.got).length;
  return `<div class="nl-box"><h4>🎁 ${L('Сундук кладоискателя', 'Treasure hunter chest')}</h4>
    <div class="nl-li" style="align-items:center;gap:10px"><img src="${CHEST_IMG}" alt="" style="width:64px;height:64px;object-fit:contain;flex:none">
    <span>${L('Внутри — карта кладов нашего мира.', 'Inside: a treasure map of our world.')}<br><small>${L('Найдено', 'Found')}: <b>${got}</b> · 🪏 ${V.sh ? L('лопата есть', 'shovel: yes') : L('лопаты нет', 'no shovel')}</small></span></div>
    <button type="button" class="nl-btn ok" data-a="slv_trs" data-v="map">📜 ${L('Развернуть карту', 'Unroll the map')}</button></div>`;
}

// ───── разовое письмо: за что дан сундук ─────
function whyText(): string {
  const w = V?.why || [];
  const parts: string[] = [];
  if (w.includes('zbt')) parts.push(L('за участие в закрытом бета-тесте Новых Земель', 'for taking part in the New Lands closed beta'));
  if (w.includes('phoenix')) parts.push(L('за то, что дошли до Ордена Феникса в Crownville 1.0', 'for reaching the Order of the Phoenix in Crownville 1.0'));
  if (w.includes('miner')) parts.push(L('за эксклюзивный ключ, найденный в Crown Miner', 'for the exclusive key found in Crown Miner'));
  return parts.join(L(' и ', ' and '));
}
function intro(): void {
  const ov = C?.overlay();
  if (!ov || document.getElementById('trs-intro')) return;
  introShown = true;
  css();
  const el = document.createElement('div');
  el.id = 'trs-intro';
  el.innerHTML = `<div class="trs-card">
    <img src="${CHEST_IMG}" alt="" class="trs-chest">
    <h3>${L('Сундук кладоискателя', 'Treasure hunter chest')}</h3>
    <p>${L('Вам вручён Сундук кладоискателя', 'You receive the Treasure hunter chest')} ${whyText()}.</p>
    <p>${L('Внутри — карта нашего мира. На ней отмечены места, где лежит клад, больше всего — на Кагуне. Где-то монеты лежат прямо на земле, а где-то без лопаты не обойтись: лопата спрятана в подземелье, в зале Василиска.', 'Inside is a map of our world with the places where treasure lies, most of them on Kagun. Somewhere the coins lie right on the ground, elsewhere you need a shovel: it is hidden in the dungeon, in the Basilisk hall.')}</p>
    <p>${L('Посмотрите карту, и все места клада перейдут на обычную Карту мира: зажмите метку — поставите шпильку и бегите к ней.', 'Look at the map, and all treasure spots move to the regular World map: hold a mark to pin it and run there.')}</p>
    ${V?.x2 ? `<p class="trs-x2">⭐ ${L('Вы отличились дважды, поэтому мест с кладом на вашей карте вдвое больше.', 'You earned it twice, so your map has twice as many treasure spots.')}</p>` : ''}
    <p class="trs-dim">${L('Сундук лежит в разделе «Люди», под «Рабами».', 'The chest is kept in the People section, under Slaves.')}</p>
    <button type="button" class="trs-go">📜 ${L('Развернуть карту', 'Unroll the map')}</button>
  </div>`;
  ov.appendChild(el);
  const done = (open: boolean): void => { el.remove(); void call({ op: 'seen' }); if (open) treasureOpen(); };
  el.querySelector('.trs-go')?.addEventListener('click', () => done(true));
  el.addEventListener('click', (e) => { if (e.target === el) done(false); });
}

// ───── свиток с картой ─────
const vdot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const vcross = (a: number[], b: number[]): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const vnorm = (a: number[]): number[] => { const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1; return [a[0]! / l, a[1]! / l, a[2]! / l]; };
// оси карты — как у Карты мира (holo-map.ts: aN — север схемы рельефа, aX/aY — поперёк)
const AN = vnorm(RELIEF_MAP.aN);
const AX = vnorm(vcross(AN, Math.abs(AN[0]!) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
const AY = vnorm(vcross(AN, AX));
/** Направление → доли карты (u — долгота 0..1, v — широта 0..1 сверху вниз). */
function uv(d: number[]): [number, number] {
  const n = vnorm(d);
  const lat = Math.asin(Math.max(-1, Math.min(1, vdot(n, AN)))), lon = Math.atan2(vdot(n, AY), vdot(n, AX));
  return [(lon + Math.PI) / (Math.PI * 2), (Math.PI / 2 - lat) / Math.PI];
}

let paper: { cv: HTMLCanvasElement; W: number; H: number } | null = null;
async function paperMap(): Promise<{ cv: HTMLCanvasElement; W: number; H: number } | null> {
  if (paper) return paper;
  try {
    const r = await fetch(RELIEF_MAP_LITE.url);
    if (!r.ok) return null;
    const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as ImageBitmapOptions);
    const W = 1024, H = 512;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const cx = cv.getContext('2d', { willReadFrequently: true })!;
    cx.drawImage(bmp, 0, 0, W, H); bmp.close?.();
    const img = cx.getImageData(0, 0, W, H), p = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, r0 = p[i]!, g0 = p[i + 1]!, b0 = p[i + 2]!, sea = p[i + 3]! < 253;
      const lum = (0.3 * r0 + 0.59 * g0 + 0.11 * b0) / 255;
      const grain = (((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) + 1) % 1 * 10 - 5;
      let r: number, g: number, b: number;
      if (sea) {   // вода — выцветшая сине-серая заливка, глубже — темнее
        const k = 0.55 + 0.45 * lum;
        r = 150 * k + 40; g = 160 * k + 38; b = 150 * k + 30;
      } else {     // суша — пергамент с тенью рельефа; кручи — бурые штрихи
        const k = 0.66 + 0.5 * lum, red = Math.max(0, (r0 - g0) / 255);
        r = 226 * k - 40 * red; g = 196 * k - 70 * red; b = 140 * k - 60 * red;
      }
      p[i] = Math.max(0, Math.min(255, r + grain)); p[i + 1] = Math.max(0, Math.min(255, g + grain)); p[i + 2] = Math.max(0, Math.min(255, b + grain)); p[i + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    paper = { cv, W, H };
    return paper;
  } catch { return null; }
}

export async function treasureOpen(): Promise<void> {
  const ov = C?.overlay(), w = C?.world();
  if (!ov || !V?.has || document.getElementById('trs-scroll')) return;
  css();
  const el = document.createElement('div');
  el.id = 'trs-scroll';
  const all = V.s || [], got = all.filter((s) => s.got).length;
  el.innerHTML = `<div class="trs-wrap">
    <div class="trs-rod top"><i></i><b></b><i></i></div>
    <div class="trs-paper">
      <h3>🗺️ ${L('Карта кладоискателя', 'Treasure hunter map')}</h3>
      <div class="trs-mapbox"><canvas></canvas><div class="trs-load">${L('Свиток разворачивается…', 'Unrolling…')}</div></div>
      <div class="trs-leg"><span><i class="c"></i>${L('монеты на земле', 'coins on the ground')}</span><span><i class="x">✕</i>${L('копать лопатой', 'dig with a shovel')}</span><span><i class="me"></i>${L('вы здесь', 'you are here')}</span></div>
      <div class="trs-st">${L('Найдено', 'Found')}: <b>${got}</b> · 🪏 ${V.sh ? L('лопата при вас', 'you have the shovel') : L('лопата — в подземелье, в зале Василиска', 'the shovel is in the dungeon, in the Basilisk hall')}</div>
      <div class="trs-st">📍 ${L('Все места клада — на Карте мира: зажмите метку, чтобы поставить шпильку.', 'All treasure spots are on the World map: hold a mark to pin it.')}</div>
    </div>
    <div class="trs-rod bot"><i></i><b></b><i></i></div>
    <button type="button" class="trs-x">✕</button>
  </div>`;
  ov.appendChild(el);
  { const pp = el.querySelector('.trs-paper') as HTMLElement; (el.querySelector('.trs-wrap') as HTMLElement).style.setProperty('--trs-h', Math.round(pp.offsetHeight / 2) + 'px'); }
  const close = (): void => {
    el.classList.add('out'); setTimeout(() => el.remove(), 380);
    if (!movedNote) { movedNote = true; C?.toast('📍 ' + L('Места клада перенесены на Карту мира. Зажмите метку — поставите шпильку.', 'Treasure spots are now on the World map. Hold a mark to pin it.'), true); }   // Олег 02.11 (3)
  };
  el.querySelector('.trs-x')?.addEventListener('click', close);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  const box = el.querySelector('.trs-mapbox') as HTMLElement, cv = el.querySelector('canvas') as HTMLCanvasElement;
  const pm = await paperMap();
  if (!pm || !el.isConnected) { const l = el.querySelector('.trs-load'); if (l) l.textContent = L('Карта не загрузилась, откройте позже.', 'The map did not load, try later.'); return; }
  el.querySelector('.trs-load')?.remove();
  // по долготе карта сдвинута так, чтобы Кагун был посередине
  const kc = V.c?.kagun, u0 = kc ? uv(kc)[0] : 0.5, W = pm.W, H = pm.H;
  const shift = (u: number): number => ((((u - u0 + 0.5) % 1) + 1) % 1) * W;
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const sx = Math.round(shift(0));
  g.drawImage(pm.cv, sx, 0); g.drawImage(pm.cv, sx - W, 0);
  // края пергамента темнее
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.62);
  vg.addColorStop(0, 'rgba(80,50,20,0)'); vg.addColorStop(1, 'rgba(80,50,20,.45)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
  // названия земель
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const k of ['bor', 'niva', 'kryazh', 'kagun']) {
    const c = V.c?.[k];
    if (!c) continue;
    const [u, v] = uv(c), x = shift(u), y = v * H;
    g.font = `italic 700 ${k === 'kagun' ? 26 : 20}px Georgia,'Times New Roman',serif`;
    g.lineWidth = 4; g.strokeStyle = 'rgba(245,228,190,.85)'; g.fillStyle = '#4a2c12';
    const nm = t('k.cont_' + k).toUpperCase();
    g.strokeText(nm, x, y); g.fillText(nm, x, y);
  }
  // роза ветров
  { const x = W - 58, y = 62, r = 34; g.save(); g.translate(x, y); g.strokeStyle = '#4a2c12'; g.fillStyle = '#7a4a1e'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, 0, r * 0.62, 0, Math.PI * 2); g.stroke();
    for (let q = 0; q < 4; q++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, -r); g.lineTo(5, 0); g.lineTo(-5, 0); g.closePath(); g.fill(); }
    g.rotate(0); g.font = "700 14px Georgia,serif"; g.fillStyle = '#4a2c12'; g.fillText(L('С', 'N'), 0, -r - 10); g.restore(); }
  // места клада
  for (const s of all) {
    const [u, v] = uv(s.d), x = shift(u), y = v * H;
    g.save(); g.translate(x, y);
    if (s.got) {
      g.globalAlpha = 0.55; g.strokeStyle = '#3d5a1e'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-6, 0); g.lineTo(-1, 5); g.lineTo(8, -6); g.stroke();
    } else if (s.k) {
      g.strokeStyle = 'rgba(245,228,190,.9)'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-8, -8); g.lineTo(8, 8); g.moveTo(8, -8); g.lineTo(-8, 8); g.stroke();
      g.strokeStyle = '#a3170f'; g.lineWidth = 3.6;
      g.beginPath(); g.moveTo(-8, -8); g.lineTo(8, 8); g.moveTo(8, -8); g.lineTo(-8, 8); g.stroke();
    } else {
      g.fillStyle = '#e8b23a'; g.strokeStyle = '#5a3a0c'; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, 7.5, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.arc(0, 0, 3.6, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  }
  // лорд
  const hd = w?.treasureHeroDir();
  let mx = W / 2;
  if (hd) {
    const [u, v] = uv(hd), x = shift(u), y = v * H;
    mx = x;
    g.fillStyle = '#c81e1e'; g.strokeStyle = '#fff3d6'; g.lineWidth = 2.5;
    g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); g.stroke();
    g.font = '700 13px system-ui,sans-serif'; g.lineWidth = 3; g.strokeStyle = 'rgba(245,228,190,.9)'; g.fillStyle = '#7a1010';
    g.strokeText(L('Вы', 'You'), x, y - 16); g.fillText(L('Вы', 'You'), x, y - 16);
  }
  // открываемся на Кагуне (середина), если лорд не на виду
  requestAnimationFrame(() => {
    const k = cv.clientWidth / W, vis = box.clientWidth;
    const want = Math.abs(mx - W / 2) * k < vis * 0.4 ? mx : W / 2;
    box.scrollLeft = Math.max(0, want * k - vis / 2);
  });
}

let cssDone = false;
function css(): void {
  if (cssDone) return;
  cssDone = true;
  const st = document.createElement('style');
  st.textContent = `
    #trs-intro,#trs-scroll{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(10,6,2,.72);animation:trs-fade .3s ease both}
    #trs-scroll.out{animation:trs-fade .35s ease reverse both}
    @keyframes trs-fade{from{opacity:0}to{opacity:1}}
    .trs-card{position:relative;width:min(92vw,420px);max-height:86vh;overflow:auto;padding:18px 18px 16px;border-radius:16px;border:2px solid #caa85a;
      background:linear-gradient(180deg,#3a2a14,#22180b);color:#f6ead0;font:14px/1.4 system-ui,sans-serif;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.7);animation:trs-pop .45s cubic-bezier(.2,.9,.3,1.2) both}
    @keyframes trs-pop{from{opacity:0;transform:scale(.8) translateY(20px)}to{opacity:1;transform:none}}
    .trs-chest{width:150px;height:150px;object-fit:contain;filter:drop-shadow(0 0 18px rgba(255,190,70,.55));animation:trs-glow 2.4s ease-in-out infinite}
    @keyframes trs-glow{50%{filter:drop-shadow(0 0 30px rgba(255,200,80,.85));transform:translateY(-3px)}}
    .trs-card h3{margin:4px 0 8px;font:700 22px/1.2 Georgia,'Times New Roman',serif;color:#ffd98a}
    .trs-card p{margin:6px 0}
    .trs-card .trs-x2{color:#ffe28a;font-weight:700}
    .trs-card .trs-dim{opacity:.7;font-size:12px}
    .trs-go{margin-top:10px;width:100%;padding:11px;border-radius:12px;border:1px solid #ffd166;background:linear-gradient(180deg,#e0a93c,#b67c1c);color:#2a1a05;font:800 15px system-ui,sans-serif}
    .trs-wrap{position:relative;width:min(96vw,760px);padding:22px 0}
    .trs-paper{position:relative;margin:0 10px;padding:12px 12px 10px;border-radius:4px;color:#3b230c;
      background:radial-gradient(ellipse at 50% 40%,#f3e2b8 0%,#e7cf98 60%,#cfae6e 100%);box-shadow:inset 0 0 40px rgba(110,70,20,.55),0 6px 30px rgba(0,0,0,.6);
      animation:trs-unroll 1.25s cubic-bezier(.45,.05,.25,1) both;transform-origin:50% 50%}
    @keyframes trs-unroll{0%{clip-path:inset(50% 0 50% 0)}15%{clip-path:inset(46% 0 46% 0)}100%{clip-path:inset(0 0 0 0)}}
    .trs-paper h3{margin:2px 0 8px;text-align:center;font:italic 700 20px/1.2 Georgia,'Times New Roman',serif;color:#4a2c12}
    .trs-mapbox{position:relative;overflow-x:auto;overflow-y:hidden;border:2px solid #8a6534;border-radius:3px;box-shadow:inset 0 0 0 1px #f4e3bb;-webkit-overflow-scrolling:touch;touch-action:pan-x}
    .trs-mapbox canvas{display:block;height:min(52vh,420px);width:auto;aspect-ratio:2/1}
    .trs-load{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:italic 15px Georgia,serif;color:#4a2c12}
    .trs-leg{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 14px;margin-top:8px;font:700 12px/1.2 system-ui,sans-serif}
    .trs-leg span{display:flex;align-items:center;gap:5px}
    .trs-leg i{display:inline-block;width:12px;height:12px;border-radius:50%;font-style:normal}
    .trs-leg i.c{background:#e8b23a;border:2px solid #5a3a0c}
    .trs-leg i.x{width:auto;height:auto;color:#a3170f;font:900 15px/1 system-ui}
    .trs-leg i.me{background:#c81e1e;border:2px solid #fff3d6}
    .trs-st{margin-top:6px;text-align:center;font:12px/1.3 system-ui,sans-serif}
    .trs-rod{position:absolute;left:0;right:0;height:22px;display:flex;align-items:center;z-index:2;animation:trs-rod-t 1.25s cubic-bezier(.45,.05,.25,1) both}
    .trs-rod.top{top:0}.trs-rod.bot{bottom:0;animation-name:trs-rod-b}
    .trs-rod b{flex:1;height:16px;border-radius:8px;background:linear-gradient(180deg,#a8743a,#6b421a 55%,#3e2409);box-shadow:0 3px 8px rgba(0,0,0,.6)}
    .trs-rod i{width:16px;height:24px;border-radius:7px;background:radial-gradient(circle at 40% 35%,#ffe7a0,#c8962e 55%,#6e4a10);box-shadow:0 2px 6px rgba(0,0,0,.6)}
    @keyframes trs-rod-t{0%{transform:translateY(calc(var(--trs-h,40vh)))}15%{transform:translateY(calc(var(--trs-h,40vh) * .9))}100%{transform:none}}
    @keyframes trs-rod-b{0%{transform:translateY(calc(var(--trs-h,40vh) * -1))}15%{transform:translateY(calc(var(--trs-h,40vh) * -.9))}100%{transform:none}}
    .trs-x{position:absolute;right:18px;bottom:30px;width:40px;height:40px;border-radius:50%;border:1px solid #caa85a;background:rgba(44,31,15,.95);color:#f6ead0;font:700 16px system-ui;z-index:3}`;
  document.head.appendChild(st);
}

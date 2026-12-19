// UIZ-OLD 08.12.2026 (Дрон ← Sherkhan_FG, Android, Telegram на Chrome 124): при «Размере интерфейса» ниже 0 значок при каждом
// перетаскивании уезжал вправо-вниз до угла, склад открывался внизу и не поднимался. Причина: старый движок (Chrome < 128, старый Safari)
// отдаёт getBoundingClientRect у элемента с CSS zoom уже делённым на zoom, а весь код игры (makeDraggable, win-drag, склад, effZoom)
// считает его в px экрана, как новый движок, и делит на zoom второй раз. Здесь старый движок приводится к новому: rect × zoom элемента.
// На новом движке (проверка ниже) ничего не меняется. Откат: убрать импорт UIZ-OLD в main.ts и этот файл.
let legacy = false;
try {
  const d = document.createElement('div');
  d.style.cssText = 'position:absolute;left:-9999px;top:0;width:100px;height:10px;zoom:0.5;visibility:hidden;pointer-events:none';
  (document.body || document.documentElement).appendChild(d);
  legacy = Math.abs(d.getBoundingClientRect().width - 100) < 1;   // новый движок даёт 50 (px экрана), старый — 100
  d.remove();
} catch { /* */ }

export const uizLegacyRect = legacy;

if (legacy) {
  const P = Element.prototype;
  const origRect = P.getBoundingClientRect, origRects = P.getClientRects;
  let gen = 0;
  const memo = new WeakMap<Element, [number, number]>();
  const zOf = (el: Element | null): number => {   // zoom элемента вместе с предками; запоминается на кадр
    if (!el || el === document.documentElement || !el.isConnected) return 1;
    const m = memo.get(el);
    if (m && m[0] === gen) return m[1];
    const v = parseFloat((getComputedStyle(el) as unknown as { zoom?: string }).zoom || '1');
    const z = (v > 0 ? v : 1) * zOf(el.parentElement);
    memo.set(el, [gen, z]);
    return z;
  };
  const tick = (): void => { gen++; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  addEventListener('resize', () => { gen++; }, true);   // ползунок размера шлёт resize — места пересчитываются уже по новому zoom
  const scale = (r: DOMRect, z: number): DOMRect => new DOMRect(r.x * z, r.y * z, r.width * z, r.height * z);
  P.getBoundingClientRect = function (this: Element): DOMRect {
    const r = origRect.call(this);
    const z = zOf(this);
    return Math.abs(z - 1) < 1e-3 ? r : scale(r, z);
  };
  P.getClientRects = function (this: Element): DOMRectList {
    const rs = origRects.call(this);
    const z = zOf(this);
    if (Math.abs(z - 1) < 1e-3 || !rs.length) return rs;
    const a = Array.from(rs, (r) => scale(r, z)) as unknown as DOMRectList & DOMRect[];
    (a as unknown as { item: (i: number) => DOMRect | null }).item = (i: number) => a[i] || null;
    return a;
  };
}

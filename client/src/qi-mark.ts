// QI-GUIDE (Дрон 17.12.2026): какой зверь сейчас нужен для квестового предмета. Кому что нужно — задаёт quests.ts (qiNeedSet).
// QI-LIT (Дрон 18.12.2026): табличек «квест» над зверями нет — нужный зверь сам светится золотом (параметр на экземпляре меша, материалы не трогаем).
// QI-REAL (Дрон 18.12.2026: «подсвеченные животные по реалистичнее, а не как тень»): шкура зверя остаётся видна — лёгкий тёплый отлив поверх
// его же текстуры (карту свечения не снимаем) и мягкое золотое сияние на земле под ним.
import * as pc from 'playcanvas';
type Want = (k: string, rt: number) => string;
let want: Want | null = null;
export function qiNeedSet(f: Want | null): void { want = f; }
/** Табличка над зверем — убрана (QI-LIT 18.12), вызовы оставлены. */
export function qiTagHtml(_k: string, _rt: number): string { return ''; }
type Lit = { mi: [pc.MeshInstance, Float32Array, number[], boolean][]; t: number; disc: pc.Entity | null; ds: number };
const LIT = new Map<pc.Entity, Lit>();
const DISC_NAME = 'qi-glow-disc';
const DISC_M: Record<string, number> = { bear: 3.4, alpha: 2.8, ealpha: 3.2, deer: 2.4, wolf: 2.2, morak: 2.6, cmorak: 2.6, lumin: 2.2 };
let discMat: pc.StandardMaterial | null = null;
function getDiscMat(): pc.StandardMaterial | null {
  if (discMat) return discMat;
  const app = pc.AppBase.getApplication();
  if (!app) return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const cx = cv.getContext('2d'); if (!cx) return null;
  const g = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,214,120,1)'); g.addColorStop(0.35, 'rgba(255,190,80,.55)'); g.addColorStop(0.7, 'rgba(255,170,60,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  cx.fillStyle = '#000'; cx.fillRect(0, 0, 128, 128); cx.fillStyle = g; cx.fillRect(0, 0, 128, 128);
  const tex = new pc.Texture(app.graphicsDevice, { width: 128, height: 128, mipmaps: true });
  tex.setSource(cv);
  const m = new pc.StandardMaterial();
  m.diffuse = new pc.Color(0, 0, 0); m.specular = new pc.Color(0, 0, 0); m.useLighting = false;
  m.emissive = new pc.Color(1, 0.8, 0.4); m.emissiveMap = tex; m.emissiveIntensity = 0.75;
  m.opacityMap = tex; m.opacityMapChannel = 'r'; m.useFog = false; m.useSkybox = false;   // без тумана и неба углы квадрата чёрные — сияние круглое
  m.blendType = pc.BLEND_ADDITIVEALPHA; m.depthWrite = false; m.cull = pc.CULLFACE_NONE;
  m.update();
  discMat = m;
  return m;
}
function mkDisc(ent: pc.Entity, size: number): pc.Entity | null {
  const mat = getDiscMat();
  if (!mat) return null;
  const d = new pc.Entity(DISC_NAME);
  d.addComponent('render', { type: 'plane', castShadows: false, receiveShadows: false });
  if (d.render) d.render.material = mat;
  const s = ent.getLocalScale(), k = s.x > 1e-3 ? 1 / s.x : 1;
  d.setLocalPosition(0, 0.06 * k, 0); d.setLocalScale(size * k, size * k, size * k);
  ent.addChild(d);
  return d;
}
const unlit = (g: Lit): void => {
  for (const [m] of g.mi) { try { m.deleteParameter('material_emissive'); } catch { /* */ } }
  if (g.disc) { try { g.disc.destroy(); } catch { /* */ } g.disc = null; }
};
/** Подсветка зверя вида k (wolf, deer, alpha, ealpha, bear, morak, lumin, cmorak) редкости rt; звать каждый кадр — не нужен или мёртв, свет снимается. */
export function qiGlow(ent: pc.Entity | null | undefined, k: string, rt: number, alive = true): void {
  if (!ent) return;
  const on = alive && !!k && !!want && !!want(k, rt);
  let g = LIT.get(ent);
  if (!on) { if (g) { unlit(g); LIT.delete(ent); } return; }
  const now = performance.now();
  if (!g || now - g.t > 2000) {   // модель в слоте могла смениться — список мешей раз в 2 с заново
    const disc = g?.disc ?? null;
    if (g) for (const [m] of g.mi) { try { m.deleteParameter('material_emissive'); } catch { /* */ } }
    const mi: Lit['mi'] = [];
    for (const r of ent.findComponents('render') as pc.RenderComponent[]) {
      if (r.entity.name === DISC_NAME) continue;
      for (const m of r.meshInstances || []) {
        const sm = m.material as pc.StandardMaterial | null, e = sm?.emissive;
        mi.push([m, new Float32Array(3), e ? [e.r, e.g, e.b] : [0, 0, 0], !!sm?.emissiveMap]);
      }
    }
    g = { mi, t: now, disc: disc && disc.parent === ent ? disc : null, ds: DISC_M[k] ?? 2.4 }; LIT.set(ent, g);
    if (!g.disc) g.disc = mkDisc(ent, g.ds);
  }
  const s = 0.7 + 0.3 * Math.sin(now / 320);
  for (const [m, c, b, map] of g.mi) {
    // с картой свечения цвет умножается на текстуру зверя — золотистый отлив самой шкуры; без карты — лёгкая добавка, текстура видна
    const a = map ? 0.32 : 0.15;
    c[0] = b[0]! + a * s; c[1] = b[1]! + a * 0.72 * s; c[2] = b[2]! + a * 0.22 * s;
    m.setParameter('material_emissive', c);
  }
  if (g.disc) { const sc = ent.getLocalScale(), q = (sc.x > 1e-3 ? 1 / sc.x : 1) * g.ds * (0.92 + 0.08 * s); g.disc.setLocalScale(q, q, q); }
}

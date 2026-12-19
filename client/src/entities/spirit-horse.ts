import * as pc from 'playcanvas';

/**
 * Дрон 23.10: «сделай духу лошадь в таком же стиле» — призрачный конь к облику «Дух в мантии» (models.ts, spiritFx).
 * Сетка и риг — конь короля; в horse_spirit.glb добавлена прозрачность COLOR_0.a: к копытам тает, как подол духа
 * (/tmp/w/build-spirit-horse.mjs на 46). Здесь — холодное дышащее свечение, голубые глаза и дымка вокруг.
 * v2 (Дрон 23.10, «убери броню»): основа — жеребец без брони (horse.glb, риг 'stallion'), был конь короля в латах.
 */
/** Эффекты уровня призрачного коня (глаза, пламя копыт и гривы, свет) — голубые вместо красных (Дрон 23.10). */
export const SPIRIT_FX_COL: [number, number, number] = [0.35, 0.78, 1];
export const SPIRIT_EYE_STOPS: [number, string][] = [[0, 'rgb(235,250,255)'], [0.1, 'rgb(130,215,255)'], [0.28, 'rgb(25,110,230)'], [0.6, 'rgb(0,22,70)'], [1, 'rgb(0,0,0)']];
const mats = new WeakMap<pc.Material, pc.StandardMaterial>();   // по исходному материалу GLB: после выгрузки моделей — новая копия
const live = new Set<pc.StandardMaterial>();
let ticking = false, t = 0;
let smoke: pc.Texture | null = null;
// Глаза — точки жеребца (kingdom-world.ts, HORSE_SKINS.stallion): кость головы и смещения в её локали.
const EYE_BONE = 'Bone_026';
const EYES: [number, number, number][] = [[0.0968, 0.0734, -0.0478], [-0.1032, 0.0734, -0.0478]];
const EYE_SC: [number, number, number] = [0.012, 0.034, 0.036];

export function spiritHorseFx(app: pc.AppBase, model: pc.Entity, mist = true): void {
  model.findComponents('render').forEach((c) => {
    for (const mi of (c as pc.RenderComponent).meshInstances ?? []) {
      const m0 = mi.material;
      if (!(m0 instanceof pc.StandardMaterial) || live.has(m0)) continue;
      let m = mats.get(m0);
      if (!m) {
        m = m0.clone() as pc.StandardMaterial;
        m.diffuse = new pc.Color(0.55, 0.62, 0.75);
        m.emissiveMap = m.diffuseMap; m.emissive = new pc.Color(0.42, 0.68, 1); m.emissiveIntensity = 1.1;
        m.opacityVertexColor = true; m.opacityVertexColorChannel = 'a'; m.diffuseVertexColor = false;
        m.opacity = 1; m.blendType = pc.BLEND_NORMAL; m.depthWrite = true;
        m.useMetalness = false; m.specular = new pc.Color(0, 0, 0); m.gloss = 0;
        m.update();
        mats.set(m0, m); live.add(m);
      }
      mi.material = m;
    }
  });
  if (!ticking) {
    ticking = true;
    app.on('update', (dt: number) => {
      t += dt;
      const k = 1.1 + 0.25 * Math.sin(t * 1.9) + 0.08 * Math.sin(t * 7.3);
      for (const m of live) { m.emissiveIntensity = k; m.update(); }
    });
  }
  const head = model.findByName(EYE_BONE) as pc.Entity | null;
  if (head) {
    const eyeMat = new pc.StandardMaterial();
    eyeMat.diffuse = new pc.Color(0, 0, 0); eyeMat.emissive = new pc.Color(0.55, 0.95, 1); eyeMat.emissiveIntensity = 3;
    eyeMat.useLighting = false; eyeMat.update();
    for (const [x, y, z] of EYES) {
      const e = new pc.Entity('spirit-horse-eye');
      e.addComponent('render', { type: 'sphere', castShadows: false, receiveShadows: false, material: eyeMat });
      head.addChild(e);
      e.setLocalPosition(x, y, z);
      e.setLocalScale(EYE_SC[0], EYE_SC[1], EYE_SC[2]);
      for (const mi of e.render?.meshInstances ?? []) (mi as unknown as { _rlfAt?: pc.GraphNode })._rlfAt = model;   // рельеф: глаза на высоте коня, не земли под головой
    }
  }
  if (!mist) return;
  if (!smoke) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.45, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    smoke = new pc.Texture(app.graphicsDevice, { width: 64, height: 64, format: pc.PIXELFORMAT_RGBA8 });
    smoke.setSource(cv);
  }
  // дымка в метрах: узел компенсирует масштаб модели; стелется у ног и вдоль корпуса
  const sc = model.getWorldTransform().getScale().x || 1;
  const wisp = new pc.Entity('spirit-horse-wisp');
  model.addChild(wisp);
  wisp.setLocalScale(1 / sc, 1 / sc, 1 / sc);
  wisp.setLocalPosition(0, 0.3, 0);
  wisp.addComponent('particlesystem', {
    // Дрон 23.10 («лошадь размыло»): дымка в мире тянулась шлейфом за скачущим конём и мутила его — теперь едет с конём, реже и прозрачнее
    numParticles: 16, lifetime: 1.2, rate: 0.08, rate2: 0.14, loop: true, autoPlay: true,
    emitterShape: pc.EMITTERSHAPE_BOX, emitterExtents: new pc.Vec3(0.5 * sc, 0.5 * sc, 1.6 * sc), localSpace: true,
    colorMap: smoke, blendType: pc.BLEND_ADDITIVE, depthWrite: false, lighting: false,
    startAngle: 0, startAngle2: 360,
    velocityGraph: new pc.CurveSet([[0, 0], [0, 0.35], [0, 0]]), velocityGraph2: new pc.CurveSet([[0, 0], [0, 0.6], [0, 0]]),
    scaleGraph: new pc.Curve([0, 0.3, 1, 0.8]),
    alphaGraph: new pc.Curve([0, 0, 0.3, 0.15, 1, 0]),
    colorGraph: new pc.CurveSet([[0, 0.35], [0, 0.6], [0, 0.85]]),
  });
}

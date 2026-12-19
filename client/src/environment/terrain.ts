import * as pc from 'playcanvas';
import { makeNormalTexture } from '../assets/proc-textures';
import { TextureStore, type PbrSet } from '../assets/texture-store';

const GRASS = { r: 0.36, g: 0.6, b: 0.32 };
const GRASS_DARK = { r: 0.28, g: 0.5, b: 0.26 };
const DIRT = { r: 0.46, g: 0.31, b: 0.16 };
const SAND = { r: 0.93, g: 0.83, b: 0.5 };
const TALLGRASS = { r: 0.14, g: 0.32, b: 0.13 };
const SWAMP = { r: 0.20, g: 0.29, b: 0.17 };  // болото — мутно-зелёный с бурым

const TILE_SIZE = 100;
const SUBDIVISIONS = 96;

/**
 * Value noise через хэш-функцию (без зависимостей).
 * Возвращает [0..1]. fbm() — 3-4 октавы дают «природный» паттерн.
 */
function hash2(x: number, y: number): number {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return ((h >>> 0) / 4294967295);
}
function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}
function valueNoise(x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const r00 = hash2(x0, y0);
  const r10 = hash2(x0 + 1, y0);
  const r01 = hash2(x0, y0 + 1);
  const r11 = hash2(x0 + 1, y0 + 1);
  const sx = smoothstep(fx);
  const sy = smoothstep(fy);
  return (r00 * (1 - sx) + r10 * sx) * (1 - sy) + (r01 * (1 - sx) + r11 * sx) * sy;
}
function fbm(x: number, y: number, octaves = 4): number {
  let v = 0, amp = 1, freq = 1, max = 0;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise(x * freq, y * freq);
    max += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return v / max;
}

function smoothstepRange(a: number, b: number, t: number): number {
  if (t <= a) return 0;
  if (t >= b) return 1;
  const x = (t - a) / (b - a);
  return x * x * (3 - 2 * x);
}

function lerpChan(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

interface VertexColor {
  r: number; g: number; b: number; a: number;
}

interface NoiseSample {
  /** 0..1, насколько эта точка — сухой песчаный участок */
  sand: number;
  /** 0..1, грунт/тропинка */
  dirt: number;
  /** 0..1, высокая трава */
  tall: number;
}

function sampleNoise(x: number, z: number): NoiseSample {
  const nSand = fbm(x * 0.045 + 11.3, z * 0.045 + 7.1, 4);
  const nDirt = fbm(x * 0.065 + 211.7, z * 0.065 + 313.2, 4);
  const nTall = fbm(x * 0.085 + 421.1, z * 0.085 + 519.6, 4);
  return {
    sand: smoothstepRange(0.5, 0.66, nSand),
    dirt: smoothstepRange(0.5, 0.68, nDirt),
    tall: smoothstepRange(0.56, 0.7, nTall),
  };
}

const HEIGHT_AMP = 10;
const WATER_LEVEL = -3.2;
const WATER_FLOOR = -4.4;

/**
 * Высота ландшафта — выраженный объёмный рельеф: холмы и впадины, заметные прямо
 * в кадре (частота средних холмов подобрана под обзор камеры ~30 ед). Центр —
 * небольшой ровный пятачок под спавн, дальше настоящие возвышенности/низины.
 */
// Озёра прямо в игровой зоне — вода видна в бою, не только на краях карты.
const LAKES = [
  { x: 34, z: -22, r: 14 },
  { x: -40, z: 20, r: 16 },
  { x: 14, z: 46, r: 12 },
  { x: -28, z: -48, r: 13 },
];
function lakeDepress(x: number, z: number): number {
  let deepest = 0;
  for (const L of LAKES) {
    const t = 1 - Math.hypot(x - L.x, z - L.z) / L.r;
    if (t > 0) { const dep = -7 * smoothstep(t); if (dep < deepest) deepest = dep; }
  }
  return deepest;
}
export function terrainHeight(x: number, z: number): number {
  const big = fbm(x * 0.014 + 100.5, z * 0.014 + 200.5, 3);  // крупные массивы
  const mid = fbm(x * 0.05 + 41.2, z * 0.05 + 88.7, 3);      // холмы «в кадре»
  const fine = fbm(x * 0.13 + 7.7, z * 0.13 + 3.3, 2);       // мелкие неровности
  const n = big * 0.5 + mid * 0.4 + fine * 0.1;
  let h = (n - 0.5) * 2 * HEIGHT_AMP;
  const r = Math.hypot(x, z);
  const flat = smoothstepRange(1, 5, r);
  h = h * flat;
  h += lakeDepress(x, z);  // озёра
  if (h < WATER_FLOOR) h = WATER_FLOOR;  // мелкое дно водоёмов — игрока не топит
  return h;
}

function colorAt(x: number, z: number): VertexColor {
  const grassMix = fbm(x * 0.18 + 53, z * 0.18 + 91, 3);
  const baseR = lerpChan(GRASS_DARK.r, GRASS.r, grassMix);
  const baseG = lerpChan(GRASS_DARK.g, GRASS.g, grassMix);
  const baseB = lerpChan(GRASS_DARK.b, GRASS.b, grassMix);

  let r = baseR, g = baseG, b = baseB;
  const n = sampleNoise(x, z);

  if (n.tall > 0) {
    r = lerpChan(r, TALLGRASS.r, n.tall);
    g = lerpChan(g, TALLGRASS.g, n.tall);
    b = lerpChan(b, TALLGRASS.b, n.tall);
  }
  if (n.dirt > 0) {
    r = lerpChan(r, DIRT.r, n.dirt);
    g = lerpChan(g, DIRT.g, n.dirt);
    b = lerpChan(b, DIRT.b, n.dirt);
  }
  if (n.sand > 0) {
    r = lerpChan(r, SAND.r, n.sand);
    g = lerpChan(g, SAND.g, n.sand);
    b = lerpChan(b, SAND.b, n.sand);
  }

  const hh = terrainHeight(x, z);
  // Болото: низкие пологие участки у воды — мутно-зелёный (по высоте + лёгкий шум).
  const lowland = smoothstepRange(WATER_LEVEL + 3.6, WATER_LEVEL + 0.6, hh);
  const nSwamp = fbm(x * 0.05 + 903.1, z * 0.05 + 701.7, 3);
  const swamp = lowland * (0.45 + 0.55 * smoothstepRange(0.44, 0.62, nSwamp));
  if (swamp > 0) { r = lerpChan(r, SWAMP.r, swamp * 0.8); g = lerpChan(g, SWAMP.g, swamp * 0.8); b = lerpChan(b, SWAMP.b, swamp * 0.8); }
  // Пляж-песок у кромки воды + подводное дно (голубее/темнее).
  const shore = smoothstepRange(WATER_LEVEL + 2.0, WATER_LEVEL + 0.3, hh);
  if (shore > 0) { r = lerpChan(r, SAND.r, shore * 0.85); g = lerpChan(g, SAND.g, shore * 0.85); b = lerpChan(b, SAND.b, shore * 0.85); }
  if (hh <= WATER_LEVEL) { const wet = smoothstepRange(WATER_LEVEL, WATER_FLOOR, hh); r = lerpChan(r, 0.12, wet); g = lerpChan(g, 0.3, wet); b = lerpChan(b, 0.42, wet); }
  // Псевдо-AO по высоте: вершины холмов чуть светлее, ложбины темнее.
  const shade = 1 + Math.max(-0.22, Math.min(0.2, hh * 0.075));
  r *= shade; g *= shade; b *= shade;

  return { r, g, b, a: 1 };
}

/**
 * Vertex-colored ground mesh с плавными переходами (Warcraft III «splat blending» эмулируется через interpolated colors).
 * Заменяет старый Terrain (плоские круги-патчи, которые рябили при наложении).
 */
export class Terrain {
  private app: pc.Application;
  private stalkMaterial!: pc.StandardMaterial;
  private grassContainer: pc.Entity | null = null;
  private waterMat: pc.StandardMaterial | null = null;
  private grassPbr: PbrSet | null;
  private low: boolean;
  /** размер тайла земли (сторона квадрата). Режим 1 использует крупную арену. */
  private tileSize: number;

  constructor(app: pc.Application, grassPbr: PbrSet | null = null, low = false, tileSize = TILE_SIZE) {
    this.app = app;
    this.grassPbr = grassPbr;
    this.low = low;
    this.tileSize = tileSize;
    this.buildGround();
    this.scatterTallGrass();
    this.addWater();
  }

  /** Лёгкий «ветер»: слегка качаем всю траву синусом (дёшево, читается как порыв). */
  update(now: number): void {
    if (this.waterMat) {
      const s = (now * 0.015) % 1;
      this.waterMat.normalMapOffset = new pc.Vec2(s, s * 0.55);
      this.waterMat.emissive = new pc.Color(0.04, 0.13 + 0.03 * Math.sin(now * 1.3), 0.2 + 0.035 * Math.sin(now * 1.0));
      this.waterMat.update();
    }
    if (!this.grassContainer) return;
    this.grassContainer.setLocalEulerAngles(
      Math.sin(now * 1.3) * 0.6,
      0,
      Math.cos(now * 0.9) * 0.5,
    );
  }

  /** Высота ландшафта — чтобы персонаж/враги/декор «садились» на рельеф. */
  heightAt(x: number, z: number): number {
    return terrainHeight(x, z);
  }

  /** Возвращает множитель скорости персонажа в точке (по тому же шуму, что и цвета). */
  speedMultiplierAt(x: number, z: number): number {
    if (terrainHeight(x, z) <= WATER_LEVEL + 0.3) return 0.55; // вода замедляет
    const n = sampleNoise(x, z);
    if (n.tall > 0.05) return lerpChan(1.0, 0.72, n.tall);
    if (n.sand > 0.1) return lerpChan(1.0, 0.85, n.sand);
    return 1.0;
  }

  private buildGround(): void {
    const verts = SUBDIVISIONS + 1;
    const positions = new Float32Array(verts * verts * 3);
    const uvs = new Float32Array(verts * verts * 2);
    const colors = new Float32Array(verts * verts * 4);
    const indices: number[] = [];

    const half = this.tileSize / 2;
    const step = this.tileSize / SUBDIVISIONS;

    for (let j = 0; j < verts; j++) {
      for (let i = 0; i < verts; i++) {
        const idx = j * verts + i;
        const x = -half + i * step;
        const z = -half + j * step;
        positions[idx * 3 + 0] = x;
        positions[idx * 3 + 1] = terrainHeight(x, z);
        positions[idx * 3 + 2] = z;
        uvs[idx * 2 + 0] = i / SUBDIVISIONS;
        uvs[idx * 2 + 1] = j / SUBDIVISIONS;

        const c = colorAt(x, z);
        colors[idx * 4 + 0] = c.r;
        colors[idx * 4 + 1] = c.g;
        colors[idx * 4 + 2] = c.b;
        colors[idx * 4 + 3] = c.a;
      }
    }

    for (let j = 0; j < SUBDIVISIONS; j++) {
      for (let i = 0; i < SUBDIVISIONS; i++) {
        const a = j * verts + i;
        const b = a + 1;
        const c = a + verts;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    // Нормали пересчитываем по смещённым вершинам — иначе рельеф освещается плоско.
    const normals = pc.calculateNormals(positions as unknown as number[], indices);

    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setNormals(normals);
    mesh.setUvs(0, uvs);
    mesh.setColors(colors);
    mesh.setIndices(indices);
    mesh.update();

    const material = new pc.StandardMaterial();
    material.diffuse = new pc.Color(1, 1, 1);
    material.diffuseVertexColor = true;   // биом-раскраска (трава/грунт/песок) поверх текстуры

    if (this.grassPbr && this.grassPbr.color) {
      // Настоящая CC0-трава (color+normal+AO) — плотный тайлинг = мелкая детальная трава.
      TextureStore.apply(material, this.grassPbr, 120, { gloss: 0.04, bumpiness: 0.9 });
    } else {
      // Фоллбэк: процедурная текстура + нормаль.
      const groundTex = this.makeGroundTexture();
      if (groundTex) {
        material.diffuseMap = groundTex;
        material.diffuseMapTiling = new pc.Vec2(34, 34);
      }
      const groundNormal = makeNormalTexture(this.app, { cells: 11, octaves: 4, strength: 1.6 });
      if (groundNormal) {
        material.normalMap = groundNormal;
        material.normalMapTiling = new pc.Vec2(34, 34);
        material.bumpiness = 0.7;
      }
      material.gloss = 0.12;
      material.useMetalness = false;
    }
    material.update();

    const meshInstance = new pc.MeshInstance(mesh, material);
    meshInstance.receiveShadow = true;
    // Рельеф отбрасывает тень сам на себя — склоны затеняются, холмы «читаются»
    // как объём. На слабых устройствах выключено ради FPS.
    meshInstance.castShadow = !this.low;

    const entity = new pc.Entity('ground');
    entity.addComponent('render', {
      meshInstances: [meshInstance],
      castShadows: !this.low,
      receiveShadows: true,
    });
    this.app.root.addChild(entity);
  }

  /**
   * Процедурная травяная текстура (canvas) — множество мелких штрихов-травинок
   * поверх зелёной базы + редкие тёмные/светлые пятна. Тайлится по земле, что
   * даёт «настоящую» поверхность вместо ровной заливки. Без внешних ассетов.
   */
  private makeGroundTexture(): pc.Texture | null {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#4f7a3a';
    ctx.fillRect(0, 0, size, size);

    // мягкие пятна (тон-вариация почвы/травы)
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * size, y = Math.random() * size;
      const rad = 8 + Math.random() * 26;
      const dark = Math.random() < 0.5;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, dark ? 'rgba(40,64,30,0.30)' : 'rgba(120,150,80,0.28)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // штрихи-травинки
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * size, y = Math.random() * size;
      const len = 2 + Math.random() * 4;
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 0.7;
      const shade = 90 + Math.floor(Math.random() * 90);
      const rr = Math.floor(shade * 0.55), gg = shade + 20, bb = Math.floor(shade * 0.45);
      ctx.strokeStyle = `rgba(${rr},${gg},${bb},0.5)`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    const tex = new pc.Texture(this.app.graphicsDevice, {
      addressU: pc.ADDRESS_REPEAT,
      addressV: pc.ADDRESS_REPEAT,
      mipmaps: true,
      anisotropy: 4,
    });
    tex.setSource(canvas);
    return tex;
  }

  /** Плоскость воды на уровне WATER_LEVEL — видна только в низинах (водоёмы/озёра). */
  private addWater(): void {
    const e = new pc.Entity('water');
    e.addComponent('render', { type: 'plane', castShadows: false });
    e.setLocalScale(this.tileSize, 1, this.tileSize);
    e.setPosition(0, WATER_LEVEL + 0.15, 0);
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(0.08, 0.28, 0.42);
    m.emissive = new pc.Color(0.04, 0.14, 0.22);
    m.opacity = 0.87;
    m.blendType = pc.BLEND_NORMAL;
    m.useMetalness = true;
    m.metalness = 0.6;
    m.gloss = 0.94;
    m.depthWrite = false;
    const ripple = makeNormalTexture(this.app, { cells: 8, octaves: 3, strength: 0.9 });
    if (ripple) { m.normalMap = ripple; m.normalMapTiling = new pc.Vec2(this.tileSize / 13, this.tileSize / 13); m.bumpiness = 0.6; }
    m.update();
    this.waterMat = m;
    const r = e.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = m;
    this.app.root.addChild(e);
  }

  private scatterTallGrass(): void {
    this.stalkMaterial = new pc.StandardMaterial();
    this.stalkMaterial.diffuse = new pc.Color(0.34, 0.58, 0.27);
    this.stalkMaterial.gloss = 0.15;
    this.stalkMaterial.update();

    const container = new pc.Entity('tallgrass-stalks');
    this.app.root.addChild(container);
    this.grassContainer = container;

    // На крупной арене (режим 1) сеем гуще, чтобы трава не «разъезжалась» в пустоту.
    const bigMap = this.tileSize > 140;
    const attempts = this.low ? (bigMap ? 3200 : 1800) : (bigMap ? 9000 : 5200);
    const maxPlaced = this.low ? (bigMap ? 620 : 380) : (bigMap ? 2000 : 1100);
    const spread = this.tileSize * 0.82;
    let placed = 0;
    for (let i = 0; i < attempts; i++) {
      const x = (Math.random() - 0.5) * spread;
      const z = (Math.random() - 0.5) * spread;
      const r = Math.hypot(x, z);
      if (r < 3) continue;

      const n = sampleNoise(x, z);
      // Пучки повсюду (не только в «высокой траве»), гуще там, где tall выше.
      const density = 0.22 + n.tall * 0.75;
      if (Math.random() > density) continue;

      const stalk = new pc.Entity('stalk');
      stalk.addComponent('render', { type: 'cylinder', castShadows: false });
      const h = 0.35 + Math.random() * 0.5;
      stalk.setLocalScale(0.04, h, 0.04);
      stalk.setPosition(x, terrainHeight(x, z) + h / 2 + 0.01, z);
      stalk.setLocalEulerAngles(
        (Math.random() - 0.5) * 18,
        Math.random() * 360,
        (Math.random() - 0.5) * 18,
      );
      const render = stalk.render;
      if (render?.meshInstances) {
        for (const mi of render.meshInstances) mi.material = this.stalkMaterial;
      }
      container.addChild(stalk);
      placed++;
      if (placed >= maxPlaced) break;
    }
  }
}

import * as pc from 'playcanvas';

function hash2(x: number, y: number): number {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}
function smooth(t: number): number { return t * t * (3 - 2 * t); }
function vnoise(x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const a = hash2(x0, y0), b = hash2(x0 + 1, y0), c = hash2(x0, y0 + 1), d = hash2(x0 + 1, y0 + 1);
  const sx = smooth(fx), sy = smooth(fy);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}
function fbm(x: number, y: number, oct: number): number {
  let v = 0, amp = 1, f = 1, max = 0;
  for (let i = 0; i < oct; i++) { v += amp * vnoise(x * f, y * f); max += amp; amp *= 0.5; f *= 2; }
  return v / max;
}

/**
 * Процедурная нормал-карта из шумового хайтфилда (Sobel). Даёт объёмную «фактуру»
 * поверхности (камень/кора/земля) без новых мешей и без внешних ассетов. Бесшовная.
 */
/**
 * Мягкий круг с прозрачными краями (для декалей/колец на земле) — чтобы плоскости
 * не выглядели квадратами. ring=true даёт кольцо (прозрачный центр).
 */
export function makeSoftCircleTexture(app: pc.Application, ring = false): pc.Texture | null {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  if (ring) {
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.62, 'rgba(255,255,255,0)');
    g.addColorStop(0.82, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
  } else {
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new pc.Texture(app.graphicsDevice, { addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE, mipmaps: true });
  tex.setSource(canvas);
  return tex;
}

export function makeNormalTexture(app: pc.Application, opts: {
  size?: number; cells?: number; octaves?: number; strength?: number;
} = {}): pc.Texture | null {
  const size = opts.size ?? 256;
  const cells = opts.cells ?? 9;
  const oct = opts.octaves ?? 4;
  const strength = opts.strength ?? 2.2;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const h = new Float32Array(size * size);
  const k = cells / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // тайлимо: используем модульные координаты для бесшовности
      h[y * size + x] = fbm(x * k, y * k, oct);
    }
  }
  const at = (x: number, y: number): number => h[((y + size) % size) * size + ((x + size) % size)]!;

  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      let nx = dx, ny = dy, nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const i = (y * size + x) * 4;
      img.data[i + 0] = (nx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new pc.Texture(app.graphicsDevice, {
    addressU: pc.ADDRESS_REPEAT,
    addressV: pc.ADDRESS_REPEAT,
    mipmaps: true,
    anisotropy: 4,
  });
  tex.setSource(canvas);
  return tex;
}

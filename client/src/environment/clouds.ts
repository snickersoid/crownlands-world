import * as pc from 'playcanvas';





// ——— процедурный шум (value noise + fbm) для генерации текстур ———
function hash3(x: number, y: number, z: number): number {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h & 0xffff) / 0xffff;
}
function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number): number => a + (b - a) * t;
  return l(
    l(l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), ux), l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), ux), uy),
    l(l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), ux), l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), ux), uy),
    uz);
}
function fbm3(x: number, y: number, z: number, oct: number): number {
  let a = 0.5, s = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z); x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; z = z * 2.03 + 9.2; a *= 0.5; }
  return s;
}





/**
 * Облачная карта всей планеты (равнопромежуточная 512×256, покрытие в R) — «запекается» по кускам
 * в свободное время, чтобы не подвесить загрузку. Тот же рисунок, что был в шейдере (fbm с искажением).
 */
export function bakeCloudMap(device: pc.GraphicsDevice, onReady: (tex: pc.Texture) => void): () => void {
  const W = 1024, H = 512;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  let row = 0, cancelled = false;
  const step = (): void => {
    if (cancelled) return;
    const end = Math.min(H, row + 8);
    for (; row < end; row++) {
      const th = (row + 0.5) / H * Math.PI;
      const sy = Math.cos(th), sr = Math.sin(th);
      for (let x = 0; x < W; x++) {
        const ph = (x + 0.5) / W * Math.PI * 2;
        const px = Math.cos(ph) * sr * 4, py = sy * 4, pz = Math.sin(ph) * sr * 4;
        const w = fbm3(px * 1.7, py * 1.7, pz * 1.7, 4) * 1.3;
        const q = fbm3(px + w, py + w, pz + w, 5);
        const c = Math.max(0, Math.min(1, (q - 0.3) / 0.6));   // сырое покрытие: порог и рваный край — в шейдере
        const i = (row * W + x) * 4, b = Math.round(c * 255);
        img.data[i] = b; img.data[i + 1] = b; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
    }
    if (row < H) { setTimeout(step, 0); return; }
    ctx.putImageData(img, 0, 0);
    // без мип-уровней: иначе на шве долготы (u 0↔1) видна тонкая линия
    const tex = new pc.Texture(device, { width: W, height: H, format: pc.PIXELFORMAT_RGBA8, mipmaps: false, name: 'kwCloudMap' });
    tex.minFilter = pc.FILTER_LINEAR; tex.magFilter = pc.FILTER_LINEAR;
    tex.addressU = pc.ADDRESS_REPEAT; tex.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
    tex.setSource(cv);
    onReady(tex);
  };
  setTimeout(step, 300);
  return () => { cancelled = true; };
}

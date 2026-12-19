import * as pc from 'playcanvas';
import { Q_LEVEL } from './quality';

// ══ Поверхность планеты-шара (стейдж; НЕ путать с environment/terrain.ts — земля основной игры) (Олег 30.09: «траву убери совсем, сделай красивую разношёрстную текстуру
// всей планеты: где-то земля, где-то камни выходят, скалы») ══
// Дёшево для телефона:
//  • карта местности (луг / голая земля / каменистые пустоши / песок у воды) считается ОДИН раз
//    при входе и хранится в цветах вершин шара (r — камень, g — земля, b — песок) — в кадре бесплатно;
//  • в пиксельном шейдере — 3 выборки уже имеющихся текстур (трава, земля, камень), смешанные по
//    этой карте; край пятен «рвётся» фактурой камня, чтобы границы не были гладкими кругами.
// Трава берётся из diffuseMap материала — поэтому сезонная подмена (осень/зима) продолжает работать.

export const TERRAIN_DIFFUSE_PS = `
uniform vec3 material_diffuse;
uniform sampler2D uTexDirt;
uniform sampler2D uTexRock;
uniform sampler2D uTexVar;
uniform vec4 uKagunA;   // Олег 21.10 (мрачный Кагун): xyz — плоскость пролива со знаком, w — 1 вкл.
uniform vec4 uKagunB;   // xyz — вторая плоскость, w — иней (зима)
uniform vec4 uKagunI;   // xyz — центр Острова Нубов, w — cos радиуса (2 — нет)
void getAlbedo() {
  #ifdef STD_DIFFUSE_TEXTURE
    vec2 uv = {STD_DIFFUSE_TEXTURE_UV};
    // Олег 07.10 «поверхность кусками, как копипаст»: приём Иниго Килеса «texture repetition» —
    // текстура берётся дважды со случайными сдвигами, которые меняются пятнами по карте шума,
    // и плавно смешивается: сетки повтора больше не видно. Вдали выборка размывается (fd).
    float fd0 = smoothstep(40.0, 160.0, length(vPositionW - view_position));
    vec4 va = texture2D(uTexVar, uv * 0.17);
    vec4 vb = texture2D(uTexVar, uv * 0.0091 + vec2(0.37, 0.61));
    vec2 gx = dFdx(uv) * (1.0 + fd0 * 5.0);
    vec2 gy = dFdy(uv) * (1.0 + fd0 * 5.0);
    float kl = va.r * 8.0;
    float kf = fract(kl);
    float ka = floor(kl + 0.5);
    float kb = floor(kl);
    kf = min(kf, 1.0 - kf) * 2.0;
    vec3 ga = {STD_DIFFUSE_TEXTURE_DECODE}(textureGrad({STD_DIFFUSE_TEXTURE_NAME}, uv + sin(vec2(3.0, 7.0) * ka), gx, gy)).rgb;
    vec3 gb = {STD_DIFFUSE_TEXTURE_DECODE}(textureGrad({STD_DIFFUSE_TEXTURE_NAME}, uv + sin(vec2(3.0, 7.0) * kb), gx, gy)).rgb;
    vec3 g = mix(ga, gb, smoothstep(0.2, 0.8, kf - 0.1 * dot(ga - gb, vec3(1.0))));
    vec3 d = {STD_DIFFUSE_TEXTURE_DECODE}(texture2D(uTexDirt, uv * 0.61)).rgb;
    vec3 r = {STD_DIFFUSE_TEXTURE_DECODE}(texture2D(uTexRock, uv * 0.43)).rgb;
  #else
    vec3 g = vec3(1.0); vec3 d = vec3(0.45, 0.36, 0.26); vec3 r = vec3(0.5);
    vec4 va = vec4(0.5); vec4 vb = vec4(0.5);
  #endif
  #ifdef STD_DIFFUSE_VERTEX
    vec4 m = vVertexColor;
  #else
    vec4 m = vec4(0.0);
  #endif
  // край пятен рвём бесшовным шумом (раньше — яркостью текстуры камня: её швы давали прямые края «кусков»)
  float n = 0.4 + (va.b - 0.5) * 0.55 + (va.r - 0.5) * 0.25;
  float wr = smoothstep(0.38, 0.62, m.r + (n - 0.4) * 0.6);
  // в низинах (vb.r мало) чаще проступает голая земля
  float wd = smoothstep(0.38, 0.62, m.g + (n - 0.4) * 0.45 + (0.45 - vb.r) * 0.35) * (1.0 - wr);
  float ws = smoothstep(0.3, 0.7, m.b) * (1.0 - wr) * (1.0 - wd);
  // текстура «ground» — лесная подстилка со мхом: берём из неё рисунок, а цвет даём грунта/песка
  float lum = dot(d, vec3(0.3, 0.59, 0.11));
  // вдали рисунок текстуры заменяем её средним цветом — не видно «сетки» повтора
  float fd = smoothstep(40.0, 160.0, length(vPositionW - view_position));
  lum = mix(lum, 0.36, fd);
  r = mix(r, vec3(0.3, 0.28, 0.26), fd);
  vec3 dirt = mix(vec3(lum), d, 0.3 * (1.0 - fd)) * vec3(0.9, 0.68, 0.48);
  vec3 sand = vec3(lum) * vec3(1.5, 1.34, 1.02);
  // луг не одного тона: где-то сочнее, где-то суше и желтее (крупные пятна по шуму)
  vec3 col = g * material_diffuse.rgb * mix(vec3(0.8, 0.86, 0.72), vec3(1.14, 1.08, 0.94), vb.b);
  col = mix(col, dirt, wd);
  col = mix(col, r * vec3(0.95, 0.93, 0.92), wr);
  col = mix(col, sand, ws);
  // крупные пятна светлее/темнее (в альфе вершин) — разбивают повтор узора текстур издалека
  // «выпуклости и вогнутости»: запечённая светотень рельефа — мелкие кочки вблизи и большие холмы/низины
  {   // Олег 21.10 (мрачный Кагун): материк Кагун — серая пепельная земля и тёмный камень, без травы во все сезоны
    highp vec3 kP = vPositionW;   // Олег 21.10 (айфон): маска в highp, без NaN/0 на fp16
    highp vec3 kUp = kP * inversesqrt(max(dot(kP, kP), 1.0));
    float kgM = uKagunA.w * smoothstep(-0.004, 0.004, min(dot(kUp, uKagunA.xyz), dot(kUp, uKagunB.xyz))) * (1.0 - step(uKagunI.w, dot(kUp, uKagunI.xyz)));
    if (kgM > 0.0) {
      vec3 kL = vec3(0.3, 0.59, 0.11);
      float kr = dot(r, kL), kd = dot(d, kL);
      vec3 ash = mix(vec3(kr) * vec3(0.64, 0.64, 0.68), vec3(kd) * vec3(0.5, 0.49, 0.5), smoothstep(0.3, 0.7, vb.r + (va.b - 0.5) * 0.6));
      // Олег 21.10 (Кагун-2): редкая сухая жёлто-бурая трава клочьями по серой земле, во все сезоны
      float kgY = smoothstep(0.36, 0.56, va.b + (vb.r - 0.5) * 0.7 + (va.g - 0.5) * 0.3);
      ash = mix(ash, vec3(0.22 + kr * 0.9) * mix(vec3(1.15, 0.86, 0.28), vec3(0.88, 0.6, 0.22), vb.g), kgY * 0.95);
      ash = mix(ash, vec3(0.1, 0.095, 0.1), smoothstep(0.55, 0.85, va.r + (vb.g - 0.5) * 0.4) * 0.55);
      ash = mix(ash, vec3(0.7, 0.72, 0.77) * (0.85 + 0.15 * va.g), uKagunB.w * smoothstep(0.35, 0.75, vb.g + (va.b - 0.5) * 0.5));
      ash = clamp(ash, vec3(0.045), vec3(1.0));   // Олег 21.10 (айфон): пол яркости пепла
      col = mix(col, ash, clamp(kgM, 0.0, 1.0));
    }
  }
  float relief = (va.g - 0.5) * 0.4 * (1.0 - fd) + (vb.g - 0.5) * 0.75;
  dAlbedo = col * mix(0.8, 1.14, m.a) * (1.0 + relief);
}
`;

// ——— шум для карты местности ———
function hash3(x: number, y: number, z: number): number {
  let h = (x * 374761393 + y * 668265263 + z * 1440662683) | 0;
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
function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ——— карта вариаций (бесшовная, 256px, считается один раз): R — шум, G — светотень рельефа
// (склоны к свету светлее, от света темнее), B — второй независимый шум ———
let varTex: pc.Texture | null = null;
let varDev: pc.GraphicsDevice | null = null;
export function makeVarTexture(device: pc.GraphicsDevice): pc.Texture {
  if (varTex && varDev === device) return varTex;
  const S = 256, P = 8;
  const pn = (x: number, y: number, per: number, seed: number): number => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const w = (v: number): number => ((v % per) + per) % per;
    const a = hash3(w(ix), w(iy), seed), b = hash3(w(ix + 1), w(iy), seed);
    const c = hash3(w(ix), w(iy + 1), seed), d = hash3(w(ix + 1), w(iy + 1), seed);
    return a + (b - a) * ux + (c - a + (a - b + d - c) * ux) * uy;
  };
  const pf = (u: number, v: number, seed: number): number => {
    let a = 0.5, s = 0, per = P;
    for (let o = 0; o < 4; o++) { s += a * pn(u * per, v * per, per, seed + o * 13); per *= 2; a *= 0.5; }
    return s / 0.9375;
  };
  const h = new Float32Array(S * S), h2 = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { h[y * S + x] = pf(x / S, y / S, 5); h2[y * S + x] = pf(x / S, y / S, 71); }
  const px = new Uint8Array(S * S * 4);
  const at = (x: number, y: number): number => h[((y + S) % S) * S + ((x + S) % S)]!;
  const st = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    const sh = 0.5 + ((at(x - 2, y) - at(x + 2, y)) * 0.8 + (at(x, y - 2) - at(x, y + 2)) * 0.6) * 4.5;
    px[i] = st((h[y * S + x]! - 0.5) * 1.7 + 0.5); px[i + 1] = st(sh); px[i + 2] = st((h2[y * S + x]! - 0.5) * 1.7 + 0.5); px[i + 3] = 255;
  }
  const tex = new pc.Texture(device, { width: S, height: S, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, name: 'kwTerrainVar', levels: [px] });
  tex.addressU = pc.ADDRESS_REPEAT; tex.addressV = pc.ADDRESS_REPEAT;
  tex.minFilter = pc.FILTER_LINEAR_MIPMAP_LINEAR; tex.magFilter = pc.FILTER_LINEAR;
  varTex = tex; varDev = device;
  return tex;
}

/** Направление → [камень, земля, песок] (0..1). Детерминировано — у всех игроков одинаково. */
export function terrainMask(dx: number, dy: number, dz: number, oceanScore: number, plateNear: number): [number, number, number] {
  let rock = smoothstep(0.56, 0.7, fbm3(dx * 7 + 3.1, dy * 7, dz * 7, 4));
  let dirt = smoothstep(0.52, 0.66, fbm3(dx * 11 + 40, dy * 11, dz * 11, 4));
  // песок — узкая полоса у воды (oceanScore в единицах мира: < 0 вода)
  const sand = oceanScore < 0 ? 1 : 1 - smoothstep(4, 22, oceanScore);
  // на площадках для стройки — ровный луг без камней
  rock *= 1 - plateNear; dirt *= 1 - plateNear * 0.7;
  return [rock, dirt, sand];
}

/** Леса (0..1) — для карты мира и будущей расстановки деревьев. Детерминировано. */
export function terrainForest(dx: number, dy: number, dz: number): number {
  return smoothstep(0.5, 0.66, fbm3(dx * 14 + 90, dy * 14, dz * 14, 4));
}

/** Цвета вершин сферы по карте местности (позиции — единичная сфера радиуса 0.5). */
export function terrainColors(positions: ArrayLike<number>, ocean: (d: pc.Vec3) => number, plates: pc.Vec3[], plateR: number, planetR: number, dark?: (d: pc.Vec3) => number): number[] {
  const cols: number[] = new Array((positions.length / 3) * 4);
  const d = new pc.Vec3();
  const cosIn = Math.cos((plateR * 0.9) / planetR), cosOut = Math.cos((plateR * 1.4) / planetR);
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 4) {
    d.set(positions[i]!, positions[i + 1]!, positions[i + 2]!).normalize();
    let near = 0;
    for (const p of plates) {
      const c = p.dot(d);
      if (c > cosOut) near = Math.max(near, smoothstep(cosOut, cosIn, c));
    }
    const m = terrainMask(d.x, d.y, d.z, ocean(d), near);
    // Mesh.fromGeometry грузит цвета как байты (setColors32) — значения 0..255, а не 0..1
    let v = fbm3(d.x * 23 + 7, d.y * 23, d.z * 23, 3);   // яркость пятнами
    // Тёмные земли (Олег 03.10): серая мёртвая земля — сплошной камень без травы и песка, темнее обычного
    const dk = dark ? dark(d) : 0;
    if (dk > 0) { m[0] = Math.max(m[0], dk); m[1] *= 1 - dk; m[2] *= 1 - dk; v = v * (1 - dk) + (0.25 + (v - 0.25) * 0.22) * dk; }
    cols[j] = Math.round(m[0] * 255); cols[j + 1] = Math.round(m[1] * 255); cols[j + 2] = Math.round(m[2] * 255);
    cols[j + 3] = Math.round(Math.max(0, Math.min(1, (v - 0.25) * 2)) * 255);
  }
  return cols;
}

/** Подключить смешивание к стандартному материалу планеты и подгрузить текстуры земли и камня. */
export function applyTerrainMaterial(app: pc.AppBase, mat: pc.StandardMaterial): void {
  mat.diffuseVertexColor = true;
  mat.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('diffusePS', TERRAIN_DIFFUSE_PS);
  mat.shaderChunksVersion = '2.18';
  // пока текстуры грузятся — нейтральная заглушка 1×1 (иначе сэмплер пустой)
  const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1;
  const ctx = cv.getContext('2d');
  if (ctx) { ctx.fillStyle = '#7a6a55'; ctx.fillRect(0, 0, 1, 1); }
  const ph = new pc.Texture(app.graphicsDevice, { width: 1, height: 1, format: pc.PIXELFORMAT_RGBA8, mipmaps: false, name: 'kwTerrainPh' });
  ph.setSource(cv);
  mat.setParameter('uTexDirt', ph);
  mat.setParameter('uTexRock', ph);
  mat.setParameter('uTexVar', makeVarTexture(app.graphicsDevice));
  mat.update();
  const load = (url: string, param: string): void => {
    app.assets.loadFromUrl(url, 'texture', (err, asset) => {
      if (err || !asset?.resource) return;
      const tex = asset.resource as pc.Texture;
      tex.addressU = pc.ADDRESS_REPEAT; tex.addressV = pc.ADDRESS_REPEAT; tex.anisotropy = Q_LEVEL === 3 ? 16 : 4;
      mat.setParameter(param, tex);
    });
  };
  load('assets/textures/ground/color.jpg', 'uTexDirt');
  load('assets/textures/rock/color.jpg', 'uTexRock');
}

import * as pc from 'playcanvas';

// ══ Джарвис 19.10 (рельеф v1, высокие горы): поверхность планеты при включённом рельефе ══
// Олег 19.10 вечером: «новая поверхность должна быть заметно красивее, убери видимую квадратную сетку пятен».
// Причина сетки: процедурная текстура травы сезона (kingdom-world.ts makeGrassTexture) — вертикальный градиент
// на плитку 256 px и пятна без переноса через край: при плитке 1700×850 на шаре каждая плитка (~9 ед.) видна квадратом.
// Здесь: (1) бесшовная текстура сезона (ровная база, пятна и травинки переносятся через край, свой ЛКГ — одинаково
// у всех), те же цвета сезонов; (2) кусок diffusePS для шара и ближнего лоскута — прежнее смешивание (трава / земля /
// камень / песок по цветам вершин) плюс по пикселю: камень на крутом (уклон по нормали), каменистая осыпь высоко,
// альпийский луг, снег на вершинах выше снеговой линии сезона; земля и камень — повёрнутые выборки разного масштаба
// (повтор не складывается в сетку). Без лишних проходов: +1 выборка камня к прежним 6, остальное — арифметика.
// Сезоны: трава по-прежнему из diffuseMap материала (applySeason / grass.jpg), снеговая линия — по сезону.

export const RLF_DIFFUSE_PS = `
uniform vec3 material_diffuse;
uniform sampler2D uTexDirt;
uniform sampler2D uTexRock;
uniform sampler2D uTexVar;
uniform vec4 uKagunA;   // Олег 21.10 (мрачный Кагун): xyz — плоскость пролива со знаком, w — 1 вкл.
uniform vec4 uKagunB;   // xyz — вторая плоскость, w — иней (зима)
uniform vec4 uKagunI;   // xyz — центр Острова Нубов, w — cos радиуса (2 — нет)
uniform vec4 uRlfSurf;   // x: снеговая линия (ед. над R), y: полуширина перехода, z: R, w: 1 — рельеф есть
void getAlbedo() {
  #ifdef STD_DIFFUSE_TEXTURE
    vec2 uv = {STD_DIFFUSE_TEXTURE_UV};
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
    // земля — повёрнута на 37° и сдвинута пятнами; камень — две выборки (0.43 и повёрнутая 0.17): сетки не совпадают
    vec2 ur = mat2(0.8, -0.6, 0.6, 0.8) * uv;
    vec3 d = {STD_DIFFUSE_TEXTURE_DECODE}(texture2D(uTexDirt, ur * 0.61 + sin(vec2(5.0, 3.0) * ka) * 0.5)).rgb;
    vec3 r1 = {STD_DIFFUSE_TEXTURE_DECODE}(texture2D(uTexRock, uv * 0.43)).rgb;
    vec3 r2 = {STD_DIFFUSE_TEXTURE_DECODE}(texture2D(uTexRock, mat2(0.53, -0.85, 0.85, 0.53) * uv * 0.17 + vec2(0.31, 0.77))).rgb;
    vec3 r = mix(r1, r2, 0.45 + 0.3 * (va.b - 0.5));
  #else
    vec3 g = vec3(1.0); vec3 d = vec3(0.45, 0.36, 0.26); vec3 r = vec3(0.5);
    vec4 va = vec4(0.5); vec4 vb = vec4(0.5);
  #endif
  #ifdef STD_DIFFUSE_VERTEX
    vec4 m = vVertexColor;
  #else
    vec4 m = vec4(0.0);
  #endif
  // высота и уклон точки (шар с центром в нуле) — по пикселю, без «треугольников» сетки шара
  vec3 upW = normalize(vPositionW);
  float alt = length(vPositionW) - uRlfSurf.z;
  #ifdef VARYING_VNORMALW
    float cosS = dot(normalize(vNormalW), upW);
  #else
    float cosS = 1.0;
  #endif
  float n = 0.4 + (va.b - 0.5) * 0.55 + (va.r - 0.5) * 0.25;
  float steepR = (1.0 - smoothstep(0.80, 0.90, cosS + (n - 0.4) * 0.12)) * uRlfSurf.w;      // круче ~30° — камень
  float highR = smoothstep(170.0, 290.0, alt + (vb.r - 0.5) * 90.0) * 0.8 * uRlfSurf.w;     // высоко — каменистая осыпь
  float wr = smoothstep(0.38, 0.62, max(m.r, max(steepR, highR)) + (n - 0.4) * 0.6);
  float wd = smoothstep(0.38, 0.62, m.g + (n - 0.4) * 0.45 + (0.45 - vb.r) * 0.35) * (1.0 - wr);
  float ws = smoothstep(0.3, 0.7, m.b) * (1.0 - wr) * (1.0 - wd);
  float lum = dot(d, vec3(0.3, 0.59, 0.11));
  float fd = smoothstep(40.0, 160.0, length(vPositionW - view_position));
  lum = mix(lum, 0.36, fd);
  r = mix(r, vec3(0.3, 0.28, 0.26), fd * 0.7);
  vec3 dirt = mix(vec3(lum), d, 0.3 * (1.0 - fd)) * vec3(0.9, 0.68, 0.48);
  vec3 sand = vec3(lum) * vec3(1.5, 1.34, 1.02);
  vec3 col = g * material_diffuse.rgb * mix(vec3(0.8, 0.86, 0.72), vec3(1.14, 1.08, 0.94), vb.b);
  // альпийский луг: выше 80 ед. трава суше и светлее
  col *= mix(vec3(1.0), vec3(1.1, 1.02, 0.8), smoothstep(80.0, 200.0, alt) * uRlfSurf.w);
  col = mix(col, dirt, wd);
  // камень: на склонах гор — с холодной сединой выше, у подножия — теплее
  vec3 rc = r * mix(vec3(0.86, 0.83, 0.8), vec3(0.74, 0.77, 0.84), smoothstep(120.0, 320.0, alt));
  col = mix(col, rc, wr);
  col = mix(col, sand, ws);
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
  // снег на вершинах: выше снеговой линии сезона; на отвесном держится хуже
  float sn = smoothstep(uRlfSurf.x - uRlfSurf.y, uRlfSurf.x + uRlfSurf.y, alt + (va.r - 0.5) * 70.0 + (vb.g - 0.5) * 60.0);
  sn *= smoothstep(0.3, 0.6, cosS + (va.b - 0.5) * 0.25) * uRlfSurf.w;
  col = mix(col, vec3(0.92, 0.95, 1.0) * (0.84 + 0.16 * va.g), sn);
  float relief = (va.g - 0.5) * 0.4 * (1.0 - fd) + (vb.g - 0.5) * 0.75;
  dAlbedo = col * mix(0.8, 1.14, m.a) * (1.0 + relief * (1.0 - 0.6 * sn));
}
`;

// снеговая линия (ед. над R) по сезону: 0 лето, 1 осень, 2 зима, 3 весна
export const SNOW_LINE = [400, 340, 170, 370];

// ── бесшовная трава сезона (вместо градиента kingdom-world.ts makeGrassTexture): те же цвета, ровная база, перенос через край ──
const texCache = new Map<number, pc.Texture>();
let texDev: pc.GraphicsDevice | null = null;
export function makeSeasonTex(device: pc.GraphicsDevice, season: number): pc.Texture | null {
  if (texDev !== device) { texCache.clear(); texDev = device; }   // мир открыт заново — новое устройство
  const hit = texCache.get(season);
  if (hit) return hit;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const P = season === 1
    ? { base: '#a98830', spotD: 'rgba(90,60,15,0.40)', spotL: 'rgba(215,185,90,0.42)', sr: 0.85, sg: 0.70, sb: 0.30, lum: 120 }   // осень
    : season === 2
      ? { base: '#e0e7f0', spotD: 'rgba(150,165,190,0.35)', spotL: 'rgba(255,255,255,0.55)', sr: 0.90, sg: 0.94, sb: 1.0, lum: 190 }   // зима
      : { base: '#4e9036', spotD: 'rgba(30,58,22,0.40)', spotL: 'rgba(150,190,95,0.42)', sr: 0.50, sg: 1.0, sb: 0.40, lum: 110 };   // лето/весна
  let s = 20261019 + season * 7919;
  const rnd = (): number => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  ctx.fillStyle = P.base;
  ctx.fillRect(0, 0, size, size);
  // рисуем фигуру ещё раз со сдвигом на плитку, если она задевает край — плитка бесшовная
  const wrap = (x: number, y: number, r: number, draw: (x: number, y: number) => void): void => {
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
      draw(x + ox, y + oy);
    }
  };
  for (let i = 0; i < 150; i++) {
    const x = rnd() * size, y = rnd() * size, rad = 10 + rnd() * 30, dark = rnd() < 0.5;
    wrap(x, y, rad, (px, py) => {
      const gr = ctx.createRadialGradient(px, py, 0, px, py, rad);
      gr.addColorStop(0, dark ? P.spotD : P.spotL);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
    });
  }
  const strokes = season === 2 ? 1600 : 4200;
  ctx.lineWidth = 0.9;
  for (let i = 0; i < strokes; i++) {
    const x = rnd() * size, y = rnd() * size, len = 3 + rnd() * 6, ang = -Math.PI / 2 + (rnd() - 0.5) * 0.7;
    const shade = P.lum + Math.floor(rnd() * 110);
    const rr = Math.floor(shade * P.sr), gg = Math.floor(Math.min(255, shade * P.sg + 20)), bb = Math.floor(shade * P.sb);
    ctx.strokeStyle = `rgba(${rr},${gg},${bb},0.85)`;
    const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
    wrap(x, y, len, (px, py) => { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + dx, py + dy); ctx.stroke(); });
  }
  const tex = new pc.Texture(device, { name: 'rlfSeason' + season, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, mipmaps: true, anisotropy: 4 });
  tex.setSource(canvas);
  tex.upload();
  texCache.set(season, tex);
  return tex;
}

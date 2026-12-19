import * as pc from 'playcanvas';
import { relief } from './relief';   // Джарвис 18.10 (рельеф)
import { Q } from './quality';
import { bakeCloudMap } from './clouds';
import { makeVarTexture } from './planet-terrain';

/**
 * «Живой мир» стейдж-планеты Открытого мира (задача Олега 29.09):
 *  - колышущаяся трава (чанки травинок по сетке широта/долгота вокруг лорда, ветер в шейдере);
 *  - облака (дрейфуют по ветру над лордом, окрашиваются днём/закатом/ночью);
 *  - звёзды (мерцают, вращаются вместе с небом) и луна с фазами (освещена со стороны солнца);
 *  - птицы (стаи кружат днём), бабочки (днём), светлячки (ночью), зайцы и олени на земле;
 *  - звуки: сверчки ночью, пение птиц утром (Web Audio, процедурно, уважает surv:sfx / surv:vol).
 * Всё локально (не синкается), строится только на планете (IS_STAGE). Планета неподвижна в origin.
 */

export interface LivingEnv {
  heroDir: pc.Vec3;       // единичная нормаль под лордом
  heroPos: pc.Vec3;       // мировая позиция лорда
  sunDir: pc.Vec3;        // единичное направление на солнце
  skyAngle: number;       // угол орбиты солнца (рад) — на него же поворачиваем звёздное небо
  dayF: number;           // 0 ночь … 1 день (в точке лорда)
  twilight: number;       // 0..1 рассвет/закат
  season: number;         // 0 лето, 1 осень, 2 зима, 3 весна
  hideLocal: boolean;     // карта/вид из космоса — локальную живность не рисуем
  space?: number;         // 0 у земли … 1 вид из космоса/карта (звёзды и облачный слой планеты)
  map?: boolean;          // карта мира — облачный слой прозрачнее, чтобы читались границы гектаров
  globe?: number;         // 0..1 — шар-карта при отдалении (Дрон 08.10): облака почти убраны, видна разметка
  camAlt?: number;        // высота камеры над поверхностью, ед. (облачный слой с земли)
  camPos?: pc.Vec3;       // положение камеры: звёздная сфера едет за ней (иначе при отдалении её режет farClip)
  indoor?: boolean;       // лорд в доме/ратуше/пещере — облачный слой не рисуем
}

// Олег 07.10: облака-«надувные шарики» убраны; облачный слой планеты опущен в 4 раза (было 190).
const BALL_CLOUDS = false;
const CLOUD_ALT = 48;

// Ось орбиты солнца: u=(1,0,0), v=(0,0.5,0.866) → n=u×v.
const SKY_AXIS = new pc.Vec3(0, -0.866, 0.5);
const SKY_U = new pc.Vec3(1, 0, 0);
const SKY_V = new pc.Vec3(0, 0.5, 0.866);
const STAR_DIST = 13000;
const MOON_DIST = 8000;
const MOON_R = 430;
const MOON_PERIOD_MS = 8 * 24 * 3600 * 1000;   // лунный цикл = 8 игровых суток (Дрон 01.11: сутки 24 ч = 8 реальных дней)

const GRASS_CELL = 16;        // шаг сетки чанков травы (ед.)
const GRASS_FAR = Q.grassFar;         // радиус видимой травы вокруг лорда
const GRASS_PER_CHUNK = Q.grassPerChunk;   // Олег 30.09: зависит от качества графики
const ANIMALS_ON = false; // Олег 03.10: «квадратных» оленей/кроликов убрали совсем — мир заселяем Meshy-моделями
const FLYERS_ON = false;  // Олег 04.10: летающих птиц и бабочек убрали совсем
const GRASS_ON = false;   // Олег 30.09: колышущуюся траву убрали совсем (сажала FPS) — вместо неё текстура поверхности (terrain.ts)

// ——— шейдеры ———
const GRASS_VS = `
attribute vec3 vertex_position;
attribute vec4 vertex_color;
attribute vec2 vertex_texCoord0;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform float uTime;
uniform vec3 uHero;
uniform float uFar;
uniform vec3 uTint;
uniform vec3 uLight;
uniform float uFlowers;
varying vec3 vCol;
void main(void) {
  vec3 p = vertex_position;
  float h = vertex_color.a;
  vec4 wb = matrix_model * vec4(p.x, 0.0, p.z, 1.0);
  float d = distance(wb.xyz, uHero);
  float fade = 1.0 - smoothstep(uFar * 0.72, uFar, d);
  p.y *= fade;
  float ph = dot(wb.xyz, vec3(0.13, 0.07, 0.11));
  float gust = sin(uTime * 0.55 + ph * 0.21) * 0.5 + 0.5;
  float w = sin(uTime * 1.9 + ph) * (0.35 + 0.45 * gust)
          + sin(uTime * 3.7 + ph * 2.3 + vertex_texCoord0.x * 6.2831) * 0.14;
  float bend = h * h * fade;
  p.x += w * 0.26 * bend;
  p.z += (w * 0.5 + 0.35 * gust) * 0.22 * bend;
  p.y -= abs(w) * 0.05 * bend;
  // лорд приминает траву вокруг себя
  vec4 wp = matrix_model * vec4(p, 1.0);
  vec3 away = wp.xyz - uHero;
  float ad = length(away);
  float push = (1.0 - smoothstep(0.4, 1.6, ad)) * h;
  wp.xyz += normalize(away + vec3(0.0001)) * push * 0.45;
  gl_Position = matrix_viewProjection * wp;
  vec3 c = vertex_texCoord0.y > 0.5 && uFlowers > 0.5 ? vertex_color.rgb : vertex_color.rgb * uTint;
  vCol = c * mix(0.5, 1.08, h) * uLight;
}`;
const COLOR_FS = `
varying vec3 vCol;
void main(void) { gl_FragColor = vec4(vCol, 1.0); }`;

// Олег 29.09 «красивые облака»: мягкие края (френель), серебристая кайма против солнца,
// подсвеченные макушки и тёмное плоское дно.
const CLOUD_VS = `
attribute vec3 vertex_position;
attribute vec3 vertex_normal;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec3 vN;
varying vec3 vW;
varying float vH;
void main(void) {
  vec4 wp = matrix_model * vec4(vertex_position, 1.0);
  vN = normalize(mat3(matrix_model) * vertex_normal);
  vW = wp.xyz;
  vH = vertex_position.y;
  gl_Position = matrix_viewProjection * wp;
}`;
const CLOUD_FS = `
varying vec3 vN;
varying vec3 vW;
varying float vH;
uniform vec3 view_position;
uniform vec3 uSun;
uniform vec3 uLit;
uniform vec3 uShade;
uniform float uAlpha;
void main(void) {
  vec3 n = normalize(vN);
  vec3 v = normalize(view_position - vW);
  float ndv = abs(dot(n, v));
  float l = dot(n, uSun) * 0.5 + 0.5;
  float up = clamp(vH * 1.6 + 0.35, 0.0, 1.0);
  vec3 c = mix(uShade, uLit, l * (0.55 + 0.45 * up));
  // серебристая кайма: солнце за облаком → светятся края
  float rim = pow(1.0 - ndv, 3.0) * clamp(dot(-v, uSun) * 0.5 + 0.6, 0.0, 1.0);
  c += uLit * rim * 0.55;
  float a = uAlpha * smoothstep(0.0, 0.42, ndv);
  gl_FragColor = vec4(c, a);
}`;
// Облачный слой всей планеты (виден при отдалении и на карте): fbm-шум на сфере.
// Олег 07.10: слой опущен к земле (CLOUD_ALT) и виден с поверхности. Покрытие запекается в текстуру
// один раз (bakeCloudMap), в кадре — 3 выборки текстур на пиксель вместо шума на каждый пиксель.
const SHELL_VS = `
attribute vec3 vertex_position;
attribute vec2 vertex_texCoord0;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec2 vUv;
varying vec3 vWN;
varying vec3 vW;
void main(void) {
  vUv = vertex_texCoord0;
  vWN = normalize(mat3(matrix_model) * vertex_position);
  vec4 wp = matrix_model * vec4(vertex_position, 1.0);
  vW = wp.xyz;
  gl_Position = matrix_viewProjection * wp;
}`;
const SHELL_FS = `
varying vec2 vUv;
varying vec3 vWN;
varying vec3 vW;
uniform sampler2D uMap;
uniform sampler2D uDet;
uniform vec3 view_position;
uniform vec3 uSun;
uniform float uAlpha;
uniform float uTime;
uniform float uNear;
void main(void) {
  float q = texture2D(uMap, vUv).r;
  // мелкая «рваная» кромка и клубы — тайловый шум в двух масштабах, медленно плывёт
  float d1 = texture2D(uDet, vUv * vec2(56.0, 28.0) + vec2(uTime * 0.0012, 0.0)).r;
  float d2 = texture2D(uDet, vUv * vec2(230.0, 115.0) - vec2(0.0, uTime * 0.002)).b;
  float c = smoothstep(0.3, 0.72, q + (d1 - 0.5) * 0.55 + (d2 - 0.5) * 0.22 * uNear);
  float l = clamp(dot(normalize(vWN), uSun) * 1.4 + 0.25, 0.0, 1.0);
  // у линии дня и ночи облака розово-оранжевые (закат/рассвет)
  vec3 lit = mix(vec3(0.78, 0.82, 0.9), vec3(1.0), c) * mix(vec3(1.0, 0.6, 0.42), vec3(1.0), smoothstep(0.12, 0.6, l));
  // снизу плотная середина облака темнее — читается объём
  lit *= 1.0 - 0.3 * uNear * c * c * (0.6 + 0.4 * d1);
  vec3 col = mix(vec3(0.08, 0.1, 0.16), lit, l);
  float dist = length(vW - view_position);
  // с земли: к горизонту слой тает в дымке, вплотную к камере — прозрачен
  float fade = mix(1.0, (1.0 - smoothstep(240.0, 470.0, dist)) * smoothstep(12.0, 70.0, dist), uNear);
  gl_FragColor = vec4(col, c * uAlpha * (0.35 + 0.65 * l) * fade);
}`;
// Млечный путь: мягкая туманность-пояс поверх звёзд (ночью и из космоса).
const NEB_VS = `
attribute vec3 vertex_position;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec3 vP;
void main(void) {
  vP = normalize(vertex_position);
  gl_Position = matrix_viewProjection * matrix_model * vec4(vertex_position, 1.0);
}`;
const NEB_FS = `
varying vec3 vP;
uniform float uNight;
uniform vec3 uBand;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.1 + 3.1; a *= 0.5; } return s; }
void main(void) {
  float b = dot(vP, uBand);
  float band = exp(-b * b * 22.0);
  float n = fbm(vP * 6.0);
  float dust = smoothstep(0.35, 0.75, fbm(vP * 14.0 + 7.0));
  vec3 col = mix(vec3(0.25, 0.18, 0.45), vec3(0.55, 0.45, 0.75), n) * band * (0.55 + 0.9 * n) * (1.0 - dust * 0.6);
  col += vec3(0.12, 0.2, 0.35) * smoothstep(0.62, 0.9, fbm(vP * 3.0 + 11.0)) * 0.6;
  gl_FragColor = vec4(col * 0.42 * uNight, 1.0);
}`;

const STAR_VS = `
attribute vec3 vertex_position;
attribute vec4 vertex_color;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform float uTime;
uniform float uNight;
uniform float uPx;
varying vec4 vCol;
void main(void) {
  gl_Position = matrix_viewProjection * matrix_model * vec4(vertex_position, 1.0);
  float ph = fract(vertex_position.x * 0.0137 + vertex_position.z * 0.0071) * 40.0;
  float tw = 0.6 + 0.4 * sin(uTime * (1.1 + vertex_color.a * 3.0) + ph);
  gl_PointSize = (1.6 + vertex_color.a * vertex_color.a * 7.5) * uPx;
  vCol = vec4(vertex_color.rgb * tw * uNight, vertex_color.a);
}`;
const STAR_FS = `
varying vec4 vCol;
void main(void) {
  vec2 c = gl_PointCoord - vec2(0.5);
  float r = length(c);
  float core = 1.0 - smoothstep(0.0, 0.14, r);
  float halo = exp(-r * r * 26.0) * 0.55;
  // лучи-искры у ярких звёзд
  float sp = (exp(-abs(c.x) * 60.0) + exp(-abs(c.y) * 60.0)) * (1.0 - smoothstep(0.1, 0.5, r)) * smoothstep(0.55, 0.9, vCol.a);
  float a = core + halo + sp * 0.8;
  gl_FragColor = vec4(vCol.rgb * a, 1.0);
}`;

const MOON_VS = `
attribute vec3 vertex_position;
attribute vec3 vertex_normal;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec3 vN;
varying vec3 vP;
void main(void) {
  vN = normalize(mat3(matrix_model) * vertex_normal);
  vP = vertex_position;
  gl_Position = matrix_viewProjection * matrix_model * vec4(vertex_position, 1.0);
}`;
const MOON_FS = `
varying vec3 vN;
varying vec3 vP;
uniform vec3 uSun;
uniform float uDay;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y);
  float b = mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y);
  return mix(a, b, f.z);
}
void main(void) {
  vec3 q = normalize(vP);
  float m = noise(q * 3.0) * 0.6 + noise(q * 9.0) * 0.3 + noise(q * 22.0) * 0.1;
  float maria = smoothstep(0.42, 0.62, m);
  vec3 alb = mix(vec3(0.93, 0.92, 0.86), vec3(0.55, 0.56, 0.58), maria);
  float lit = smoothstep(-0.06, 0.16, dot(normalize(vN), uSun));
  vec3 c = alb * (lit * mix(1.3, 0.8, uDay) + 0.035);
  gl_FragColor = vec4(c, 1.0);
}`;

// Крылатые (птицы/бабочки): крыло машет по вертикали, вес = удаление от оси тела (uv.x), фаза — uv.y.
const WING_VS = `
attribute vec3 vertex_position;
attribute vec4 vertex_color;
attribute vec2 vertex_texCoord0;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform float uTime;
uniform float uRate;
uniform vec3 uLight;
varying vec3 vCol;
void main(void) {
  vec3 p = vertex_position;
  float s = sin(uTime * uRate + vertex_texCoord0.y * 6.2831);
  p.y += vertex_texCoord0.x * s;
  p.x *= 1.0 - abs(s) * 0.25 * step(0.001, vertex_texCoord0.x);
  gl_Position = matrix_viewProjection * matrix_model * vec4(p, 1.0);
  vCol = vertex_color.rgb * uLight;
}`;

const FLY_VS = `
attribute vec3 vertex_position;
attribute vec4 vertex_color;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform float uTime;
uniform float uAlpha;
varying vec4 vCol;
void main(void) {
  vec3 p = vertex_position;
  float ph = vertex_color.a * 100.0;
  p += vec3(sin(uTime * 0.7 + ph) * 2.2, sin(uTime * 0.9 + ph * 1.7) * 0.7, cos(uTime * 0.6 + ph * 0.8) * 2.2);
  gl_Position = matrix_viewProjection * matrix_model * vec4(p, 1.0);
  float blink = max(0.0, sin(uTime * (1.5 + vertex_color.a) + ph));
  gl_PointSize = 3.0 + 3.0 * blink;
  vCol = vec4(vec3(0.75, 1.0, 0.35) * blink * uAlpha, 1.0);
}`;

type Animal = {
  kind: 'deer' | 'rabbit';
  root: pc.Entity; body: pc.Entity; neck: pc.Entity | null; legs: pc.Entity[];
  dir: pc.Vec3; fwd: pc.Vec3; speed: number; target: number; t: number; state: 'graze' | 'walk' | 'flee'; timer: number;
};
type Flock = { e: pc.Entity; anchor: pc.Vec3; t1: pc.Vec3; t2: pc.Vec3; rad: number; alt: number; ang: number; w: number };
type Butterfly = { e: pc.Entity; pos: pc.Vec3; vel: pc.Vec3; h: number; ph: number };
type Cloud = { e: pc.Entity; pos: pc.Vec3; s: number };

export class LivingWorld {
  private t = 0;
  private root: pc.Entity;
  private rnd: () => number;
  private grassMeshes: pc.Mesh[] = [];
  private grassMat: pc.ShaderMaterial;
  private grassChunks = new Map<string, pc.Entity>();
  private grassFree: pc.Entity[] = [];
  private grassT = 0;
  private cloudMat: pc.ShaderMaterial;
  private clouds: Cloud[] = [];
  private wind = new pc.Vec3();
  private stars: pc.Entity;
  private starMat: pc.ShaderMaterial;
  private nebMat: pc.ShaderMaterial;
  private nebula: pc.Entity;
  private shell: pc.Entity;
  private shellMat: pc.ShaderMaterial;
  private shellReady = false;
  private shellSort: () => number;
  private stopBake: () => void;
  private moon: pc.Entity;
  private moonMat: pc.ShaderMaterial;
  private moonDir = new pc.Vec3(0, 1, 0);
  private moonFull = 0;
  private birdMat: pc.ShaderMaterial;
  private flyMat: pc.ShaderMaterial;
  private bflyMat: pc.ShaderMaterial;
  private flocks: Flock[] = [];
  private bflies: Butterfly[] = [];
  private fireflies: pc.Entity;
  private ffAnchor = new pc.Vec3();
  private ffAlpha = 0;
  private animals: Animal[] = [];
  private animalMats = new Map<string, pc.StandardMaterial>();
  private sound: NatureSound;
  private lastSun = 0;

  constructor(private app: pc.AppBase, private R: number, private isWater: (d: pc.Vec3) => boolean) {
    let s = 290929;
    this.rnd = (): number => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    this.root = new pc.Entity('kw-living');
    app.root.addChild(this.root);

    // ——— трава ———
    this.grassMat = this.shaderMat('kwGrass', GRASS_VS, COLOR_FS, true);
    this.grassMat.cull = pc.CULLFACE_NONE;
    if (GRASS_ON) for (let v = 0; v < 3; v++) this.grassMeshes.push(this.buildGrassMesh());

    // ——— облака ———
    this.cloudMat = this.shaderMat('kwCloud', relief.vsCloud(CLOUD_VS), relief.fsCloud(CLOUD_FS, CLOUD_VS), false, true);   // Джарвис 18.10 (рельеф)
    this.cloudMat.blendType = pc.BLEND_NORMAL; this.cloudMat.depthWrite = false;
    const cloudMesh = [this.buildCloudMesh(), this.buildCloudMesh(), this.buildCloudMesh()];
    cloudMesh.push(this.buildCloudMesh(), this.buildCloudMesh());
    for (let i = 0; i < (BALL_CLOUDS ? Q.clouds : 0); i++) {
      const e = this.meshEntity('kw-cloud', cloudMesh[i % cloudMesh.length]!, this.cloudMat);
      this.root.addChild(e);
      this.clouds.push({ e, pos: new pc.Vec3(), s: 16 + this.rnd() * 30 });
    }
    // облачный слой всей планеты (из космоса/на карте)
    this.shellMat = new pc.ShaderMaterial({ uniqueName: 'kwCloudShell2', vertexGLSL: relief.vsCloud(SHELL_VS),   /* Джарвис 18.10 (рельеф) */ fragmentGLSL: relief.fsCloud(SHELL_FS, SHELL_VS), attributes: { vertex_position: pc.SEMANTIC_POSITION, vertex_texCoord0: pc.SEMANTIC_TEXCOORD0 } });
    this.shellMat.blendType = pc.BLEND_NORMAL; this.shellMat.depthWrite = false; this.shellMat.cull = pc.CULLFACE_NONE;
    this.shellMat.setParameter('uDet', makeVarTexture(app.graphicsDevice));
    this.shellMat.setParameter('uNear', 0);
    this.shellMat.update();
    const sg = new pc.SphereGeometry({ radius: R + CLOUD_ALT, latitudeBands: 96, longitudeBands: 96 });
    this.shell = this.meshEntity('kw-cloud-shell', pc.Mesh.fromGeometry(app.graphicsDevice, sg), this.shellMat);
    this.shell.enabled = false;
    this.root.addChild(this.shell);
    // с земли слой — фон сразу за небом: рисуем раньше воды, эффектов и прочего прозрачного
    this.shellSort = (): number => 1e11;
    this.stopBake = bakeCloudMap(app.graphicsDevice, (tex) => { this.shellMat.setParameter('uMap', tex); this.shellReady = true; });
    this.wind.set(0.8, 0, 0.6);

    // ——— звёзды ———
    this.starMat = this.shaderMat('kwStars', STAR_VS, STAR_FS, true);
    this.starMat.blendType = pc.BLEND_ADDITIVE; this.starMat.depthWrite = false;
    this.stars = this.meshEntity('kw-stars', this.buildStarMesh(), this.starMat);
    this.root.addChild(this.stars);
    if (app.graphicsDevice.isWebGPU && this.stars.render) this.stars.render.enabled = false;   // APL-GPU 27.11: точки gl_PointSize в WebGPU нет — звёзды только на WebGL (туманность остаётся)
    this.nebMat = new pc.ShaderMaterial({ uniqueName: 'kwNebula', vertexGLSL: NEB_VS, fragmentGLSL: NEB_FS, attributes: { vertex_position: pc.SEMANTIC_POSITION } });
    this.nebMat.blendType = pc.BLEND_ADDITIVE; this.nebMat.depthWrite = false; this.nebMat.cull = pc.CULLFACE_NONE;
    this.nebMat.update();
    const ng = new pc.SphereGeometry({ radius: STAR_DIST * 1.02, latitudeBands: 48, longitudeBands: 64 });
    this.nebula = this.meshEntity('kw-nebula', pc.Mesh.fromGeometry(app.graphicsDevice, ng), this.nebMat);
    this.stars.addChild(this.nebula);
    // пояс туманности совпадает с поясом звёзд Млечного пути
    const band = new pc.Quat().setFromEulerAngles(62, 20, 0).transformVector(new pc.Vec3(0, 1, 0), new pc.Vec3());
    this.nebMat.setParameter('uBand', [band.x, band.y, band.z]);

    // ——— луна ———
    this.moonMat = this.shaderMat('kwMoon', MOON_VS, MOON_FS, false, true);
    const mg = new pc.SphereGeometry({ radius: MOON_R, latitudeBands: 32, longitudeBands: 32 });
    this.moon = this.meshEntity('kw-moon', pc.Mesh.fromGeometry(app.graphicsDevice, mg), this.moonMat);
    this.root.addChild(this.moon);

    // ——— птицы ———
    this.birdMat = this.shaderMat('kwWing', relief.vs(WING_VS), COLOR_FS, true);   // Джарвис 18.10 (рельеф)
    this.birdMat.cull = pc.CULLFACE_NONE;
    for (let i = 0; FLYERS_ON && i < Q.flocks; i++) {
      const e = this.meshEntity('kw-flock', this.buildFlockMesh(5 + Math.floor(this.rnd() * 5)), this.birdMat);
      this.root.addChild(e);
      this.flocks.push({ e, anchor: new pc.Vec3(), t1: new pc.Vec3(), t2: new pc.Vec3(), rad: 0, alt: 0, ang: 0, w: 0 });
    }
    // ——— бабочки ———
    this.bflyMat = this.shaderMat('kwWing', relief.vs(WING_VS), COLOR_FS, true);   // Джарвис 18.10 (рельеф)
    this.bflyMat.cull = pc.CULLFACE_NONE;
    const bcols: [number, number, number][] = [[1, 0.85, 0.2], [0.95, 0.45, 0.1], [0.4, 0.65, 1], [1, 1, 1], [0.95, 0.4, 0.8]];
    for (let i = 0; FLYERS_ON && i < Q.butterflies; i++) {
      const e = this.meshEntity('kw-bfly', this.buildButterflyMesh(bcols[i % bcols.length]!), this.bflyMat);
      this.root.addChild(e);
      this.bflies.push({ e, pos: new pc.Vec3(), vel: new pc.Vec3(), h: 1, ph: this.rnd() * 10 });
    }
    // ——— светлячки ———
    this.flyMat = this.shaderMat('kwFly', relief.vs(FLY_VS), STAR_FS, true);   // Джарвис 18.10 (рельеф)
    this.flyMat.blendType = pc.BLEND_ADDITIVE; this.flyMat.depthWrite = false;
    this.fireflies = this.meshEntity('kw-fireflies', this.buildFireflyMesh(), this.flyMat);
    this.root.addChild(this.fireflies);
    if (app.graphicsDevice.isWebGPU && this.fireflies.render) this.fireflies.render.enabled = false;   // APL-GPU 27.11: то же — светлячки только на WebGL

    // ——— звери ———
    if (ANIMALS_ON) {
      for (let i = 0; i < Q.deer; i++) this.animals.push(this.buildDeer(i % 2 === 0));
      for (let i = 0; i < Q.rabbits; i++) this.animals.push(this.buildRabbit());
    }

    this.sound = new NatureSound();
  }

  /** Добавка ночного света от луны (0..~0.14) — для ambient. */
  moonLight(heroDir: pc.Vec3): number {
    const up = Math.max(0, Math.min(1, heroDir.dot(this.moonDir) * 3));
    return 0.22 * up * this.moonFull;
  }
  /** Направление на луну (единичный вектор от центра планеты). */
  moonDirection(): pc.Vec3 { return this.moonDir; }

  update(dt: number, env: LivingEnv): void {
    this.t += dt;
    const T = this.t;
    const night = Math.max(0, Math.min(1, 1 - env.dayF * 1.7 - env.twilight * 0.6));
    const lightCol = this.lightColor(env, night);

    // Небо: звёзды и луна.
    const skyQ = new pc.Quat().setFromAxisAngle(SKY_AXIS, env.skyAngle * pc.math.RAD_TO_DEG);
    this.stars.setRotation(skyQ);
    // Дрон 08.10 «чернота при полном отдалении»: сфера звёзд с центром в планете уходила за farClip,
    // дальняя половина неба пропадала чёрной дырой. Звёзды «на бесконечности» — центр сферы в камере.
    if (env.camPos) this.stars.setPosition(env.camPos);
    const space = Math.max(0, Math.min(1, env.space || 0));
    const starV = Math.max(night, space);
    this.starMat.setParameter('uTime', T);
    this.starMat.setParameter('uNight', starV);
    this.starMat.setParameter('uPx', Math.min(2, window.devicePixelRatio || 1));
    this.nebMat.setParameter('uNight', starV);
    this.stars.enabled = starV > 0.01;
    // облачный слой планеты — при отдалении; на карте прозрачнее (видны границы гектаров)
    // Олег 07.10: слой виден и с земли. Когда камера поднимается к слою/сквозь него (отдаление),
    // он редеет, чтобы не закрывать лорда; дальше — прежний вид из космоса.
    const spA = (env.map ? 0.45 : 0.9) * Math.max(0, Math.min(1, (space - 0.05) / 0.4));
    const alt = env.camAlt ?? 0;
    const near = env.indoor || env.map ? 0 : 1 - Math.max(0, Math.min(1, (alt - CLOUD_ALT * 0.5) / (CLOUD_ALT * 0.6)));
    const shA = env.indoor ? 0 : Math.max(spA, near * 0.92, env.map ? 0 : 0.3) * (1 - 0.82 * (env.globe || 0));
    this.shell.enabled = this.shellReady && shA > 0.01;
    if (this.shell.enabled) {
      const mi = this.shell.render?.meshInstances[0];
      if (mi) mi.calculateSortDistance = near > 0.5 ? this.shellSort : null;
      this.shell.setLocalEulerAngles(0, T * 0.05, 0);   // облака медленно плывут вокруг планеты
      this.shellMat.setParameter('uNear', near);
      this.shellMat.setParameter('uAlpha', shA);
      this.shellMat.setParameter('uTime', T);
      this.shellMat.setParameter('uSun', [env.sunDir.x, env.sunDir.y, env.sunDir.z]);
    }
    // Олег 02.10: луна ночью всегда на небе и светит — угол луна–солнце качается около
    // полнолуния (π ± 63°): фазы меняются от половины до полной, новолуния (тёмной ночи) нет.
    const elong = Math.PI + 1.1 * Math.sin(((Date.now() % MOON_PERIOD_MS) / MOON_PERIOD_MS) * Math.PI * 2);
    const ma = env.skyAngle - elong;
    const incl = 0.09 * Math.sin(elong * 0.5);
    this.moonDir.set(
      SKY_U.x * Math.cos(ma) + SKY_V.x * Math.sin(ma) + SKY_AXIS.x * incl,
      SKY_U.y * Math.cos(ma) + SKY_V.y * Math.sin(ma) + SKY_AXIS.y * incl,
      SKY_U.z * Math.cos(ma) + SKY_V.z * Math.sin(ma) + SKY_AXIS.z * incl,
    ).normalize();
    this.moonFull = (1 - Math.cos(elong)) / 2;
    this.moon.setPosition(this.moonDir.x * MOON_DIST, this.moonDir.y * MOON_DIST, this.moonDir.z * MOON_DIST);
    this.moonMat.setParameter('uSun', [env.sunDir.x, env.sunDir.y, env.sunDir.z]);
    this.moonMat.setParameter('uDay', env.dayF);

    const local = !env.hideLocal;
    if (GRASS_ON) this.updateGrass(dt, env, lightCol, local);
    this.updateClouds(dt, env, night, local);
    if (FLYERS_ON) {
      this.updateFlocks(dt, env, lightCol, local && env.dayF > 0.18);
      this.updateButterflies(dt, env, lightCol, local && env.dayF > 0.35 && env.season !== 2);
    }
    this.updateFireflies(dt, env, local && night > 0.5 && env.season !== 2);
    this.updateAnimals(dt, env, local);

    // Звуки: утро = солнце низко и поднимается; ночь = сверчки (не зимой).
    const sdot = env.heroDir.dot(env.sunDir);
    const rising = sdot > this.lastSun;
    this.lastSun = sdot;
    const morning = rising && sdot > -0.06 && sdot < 0.5 ? 1 - Math.max(0, sdot - 0.3) / 0.2 : 0;
    this.sound.update(dt, {
      crickets: local && env.season !== 2 ? night : 0,
      birds: local ? Math.max(morning, env.dayF > 0.5 && env.season !== 2 ? 0.18 : 0) : 0,
    });
  }

  destroy(): void {
    this.stopBake();
    this.sound.destroy();
    try { this.root.destroy(); } catch { /* */ }
    for (const m of this.animalMats.values()) m.destroy();
  }

  // ═════════ внутреннее ═════════

  private shaderMat(name: string, vs: string, fs: string, color: boolean, normal = false): pc.ShaderMaterial {
    const attributes: Record<string, string> = { vertex_position: pc.SEMANTIC_POSITION };
    if (color) { attributes.vertex_color = pc.SEMANTIC_COLOR; attributes.vertex_texCoord0 = pc.SEMANTIC_TEXCOORD0; }
    if (normal) attributes.vertex_normal = pc.SEMANTIC_NORMAL;
    const m = new pc.ShaderMaterial({ uniqueName: name, vertexGLSL: vs, fragmentGLSL: fs, attributes });
    m.update();
    return m;
  }

  private meshEntity(name: string, mesh: pc.Mesh, mat: pc.Material): pc.Entity {
    const e = new pc.Entity(name);
    e.addComponent('render', { castShadows: false, receiveShadows: false });
    const mi = new pc.MeshInstance(mesh, mat);
    mi.cull = false;
    if (e.render) e.render.meshInstances = [mi];
    return e;
  }

  private lightColor(env: LivingEnv, night: number): [number, number, number] {
    const d = env.dayF, tw = env.twilight;
    const moon = this.moonLight(env.heroDir);
    return [
      Math.min(1.1, 0.16 + d * 0.9 + tw * 0.3 + moon * 0.6 * night),
      Math.min(1.1, 0.19 + d * 0.88 + tw * 0.08 + moon * 0.7 * night),
      Math.min(1.1, 0.3 + d * 0.72 - tw * 0.05 + moon * 1.0 * night),
    ];
  }

  /** Ориентировать энтити: +Y по нормали dir, +Z по касательной fwd. */
  private orient(e: pc.Entity, dir: pc.Vec3, fwd: pc.Vec3): void {
    const up = dir;
    let f = fwd.clone().sub(up.clone().mulScalar(fwd.dot(up)));
    if (f.lengthSq() < 1e-6) f = this.tangent(up);
    f.normalize();
    const r = new pc.Vec3().cross(up, f).normalize();
    const m = new pc.Mat4(); const d = m.data;
    d[0] = r.x; d[1] = r.y; d[2] = r.z;
    d[4] = up.x; d[5] = up.y; d[6] = up.z;
    d[8] = f.x; d[9] = f.y; d[10] = f.z;
    e.setRotation(new pc.Quat().setFromMat4(m));
  }

  private tangent(up: pc.Vec3): pc.Vec3 {
    const a = Math.abs(up.y) < 0.9 ? new pc.Vec3(0, 1, 0) : new pc.Vec3(1, 0, 0);
    return new pc.Vec3().cross(a, up).normalize();
  }

  /** Случайная точка-направление на поверхности в кольце [r0,r1] ед. от dir. */
  private around(dir: pc.Vec3, r0: number, r1: number): pc.Vec3 {
    const t1 = this.tangent(dir), t2 = new pc.Vec3().cross(dir, t1);
    const a = this.rnd() * Math.PI * 2, r = r0 + this.rnd() * (r1 - r0);
    return dir.clone().mulScalar(this.R).add(t1.mulScalar(Math.cos(a) * r)).add(t2.mulScalar(Math.sin(a) * r)).normalize();
  }

  // ——— трава ———
  private buildGrassMesh(): pc.Mesh {
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const rad = GRASS_CELL * 0.78;
    const flowers: [number, number, number][] = [[1, 0.95, 0.3], [1, 1, 1], [0.85, 0.35, 0.9], [1, 0.45, 0.35], [0.5, 0.65, 1]];
    for (let i = 0; i < GRASS_PER_CHUNK; i++) {
      const a = this.rnd() * Math.PI * 2, r = Math.sqrt(this.rnd()) * rad;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const yaw = this.rnd() * Math.PI;
      const w = 0.035 + this.rnd() * 0.035, h = 0.3 + this.rnd() * 0.42;
      const cx = Math.cos(yaw) * w, cz = Math.sin(yaw) * w;
      const lean = (this.rnd() - 0.5) * 0.25;
      const flower = this.rnd() < 0.035;
      const g = 0.8 + this.rnd() * 0.4;
      const c: [number, number, number] = flower ? flowers[Math.floor(this.rnd() * flowers.length)]! : [g * (0.9 + this.rnd() * 0.15), g, g * (0.85 + this.rnd() * 0.2)];
      const ph = this.rnd();
      const b = pos.length / 3;
      pos.push(x - cx, 0, z - cz, x + cx, 0, z + cz, x + lean, flower ? h * 0.8 : h, z + lean * 0.5);
      col.push(c[0], c[1], c[2], 0, c[0], c[1], c[2], 0, c[0], c[1], c[2], 1);
      const f = flower ? 1 : 0;
      uv.push(ph, f, ph, f, ph, f);
      idx.push(b, b + 1, b + 2);
    }
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(pos); mesh.setColors(col); mesh.setUvs(0, uv); mesh.setIndices(idx);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    return mesh;
  }

  private updateGrass(dt: number, env: LivingEnv, light: [number, number, number], local: boolean): void {
    const TINT = [[0.36, 0.64, 0.24], [0.78, 0.62, 0.26], [0.86, 0.9, 0.96], [0.42, 0.72, 0.3]];
    const tint = TINT[env.season] ?? TINT[0]!;
    this.grassMat.setParameter('uTime', this.t);
    this.grassMat.setParameter('uHero', [env.heroPos.x, env.heroPos.y, env.heroPos.z]);
    this.grassMat.setParameter('uFar', GRASS_FAR);
    this.grassMat.setParameter('uTint', tint);
    this.grassMat.setParameter('uLight', light);
    this.grassMat.setParameter('uFlowers', env.season === 0 || env.season === 3 ? 1 : 0);
    this.grassT -= dt;
    if (!local) {
      for (const e of this.grassChunks.values()) e.enabled = false;
      this.grassT = 0;
      return;
    }
    if (this.grassT > 0) return;
    this.grassT = 0.3;
    const R = this.R, D = GRASS_CELL / R;
    const hd = env.heroDir;
    const lat = Math.asin(Math.max(-1, Math.min(1, hd.y))), lon = Math.atan2(hd.z, hd.x);
    const i0 = Math.round(lat / D), k = Math.ceil(GRASS_FAR / GRASS_CELL) + 1;
    const want = new Map<string, pc.Vec3>();
    const maxD = GRASS_FAR + GRASS_CELL * 0.8;
    for (let i = i0 - k; i <= i0 + k; i++) {
      const la = i * D;
      if (Math.abs(la) > Math.PI / 2) continue;
      const n = Math.max(1, Math.floor((Math.PI * 2 * Math.cos(la)) / D));
      const step = (Math.PI * 2) / n;
      const j0 = Math.round(lon / step);
      for (let j = j0 - k; j <= j0 + k; j++) {
        const jj = ((j % n) + n) % n;
        const key = i + ':' + jj;
        if (want.has(key)) continue;
        const lo = jj * step;
        const d = new pc.Vec3(Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo));
        if (d.clone().mulScalar(R).distance(env.heroPos) > maxD) continue;
        if (this.isWater(d)) continue;
        want.set(key, d);
      }
    }
    for (const [key, e] of this.grassChunks) {
      if (!want.has(key)) { e.enabled = false; this.grassFree.push(e); this.grassChunks.delete(key); }
      else e.enabled = true;
    }
    for (const [key, d] of want) {
      if (this.grassChunks.has(key)) continue;
      let h = 0; for (let c = 0; c < key.length; c++) h = (h * 31 + key.charCodeAt(c)) | 0;
      const vi = Math.abs(h) % this.grassMeshes.length;
      let e = this.grassFree.pop();
      if (!e) { e = this.meshEntity('kw-grass', this.grassMeshes[vi]!, this.grassMat); this.root.addChild(e); }
      else if (e.render) e.render.meshInstances[0]!.mesh = this.grassMeshes[vi]!;
      e.enabled = true;
      e.setPosition(d.x * R, d.y * R, d.z * R);
      this.orient(e, d, this.tangent(d));
      e.rotateLocal(0, (Math.abs(h >> 3) % 360), 0);
      this.grassChunks.set(key, e);
    }
  }

  // ——— облака ———
  private buildCloudMesh(): pc.Mesh {
    const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
    const puffs = 11 + Math.floor(this.rnd() * 6);
    const g = new pc.SphereGeometry({ radius: 1, latitudeBands: 12, longitudeBands: 16 });
    for (let p = 0; p < puffs; p++) {
      // крупные клубы в центре и сверху, мелкие — по краям; дно облака плоское
      const ox = (this.rnd() - 0.5) * 3.4, oz = (this.rnd() - 0.5) * 1.6;
      const edge = Math.min(1, Math.abs(ox) / 1.7);
      const r = (0.5 + this.rnd() * 0.5) * (1.1 - edge * 0.55);
      const oy = this.rnd() * 0.45 * (1 - edge) + r * 0.25;
      const b = pos.length / 3;
      const P = g.positions!, N = g.normals!, I = g.indices!;
      for (let v = 0; v < P.length; v += 3) {
        const y = Math.max(-0.12, oy + P[v + 1]! * r * 0.72);
        pos.push(ox + P[v]! * r, y, oz + P[v + 2]! * r);
        const flat = y <= -0.12 + 1e-4;
        nrm.push(flat ? 0 : N[v]!, flat ? -1 : N[v + 1]!, flat ? 0 : N[v + 2]!);
      }
      for (const ii of I) idx.push(b + ii);
    }
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(pos); mesh.setNormals(nrm); mesh.setIndices(idx);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    return mesh;
  }

  private updateClouds(dt: number, env: LivingEnv, night: number, local: boolean): void {
    const d = env.dayF, tw = env.twilight;
    const mix = (a: number[], b: number[], k: number): number[] => a.map((v, i) => v + (b[i]! - v) * k);
    let lit = mix([0.16, 0.18, 0.26], [1, 1, 1], d), shade = mix([0.06, 0.07, 0.12], [0.7, 0.76, 0.86], d);
    lit = mix(lit, [1, 0.62, 0.45], tw * 0.8); shade = mix(shade, [0.45, 0.33, 0.45], tw * 0.7);
    const ml = this.moonLight(env.heroDir) * night;
    lit = lit.map((v, i) => v + ml * [0.8, 0.9, 1.2][i]!);
    this.cloudMat.setParameter('uSun', [env.sunDir.x, env.sunDir.y, env.sunDir.z]);
    this.cloudMat.setParameter('uLit', lit);
    this.cloudMat.setParameter('uShade', shade);
    this.cloudMat.setParameter('uAlpha', 0.94);
    const hd = env.heroDir;
    // ветер медленно меняет направление
    const wt = this.t * 0.01;
    const t1 = this.tangent(hd), t2 = new pc.Vec3().cross(hd, t1);
    const wv = t1.mulScalar(Math.cos(wt) * 3.2).add(t2.mulScalar(Math.sin(wt) * 3.2));
    for (const c of this.clouds) {
      c.e.enabled = local;
      if (!local) continue;
      const alt = this.R + 95 + (c.s % 7) * 9;
      let dist = c.pos.lengthSq() < 1 ? 1e9 : c.pos.clone().normalize().mulScalar(this.R).distance(env.heroPos);
      if (dist > 720) {
        // респавн: вокруг лорда (при первом запуске — где угодно), иначе с наветренной стороны
        const first = c.pos.lengthSq() < 1;
        const nd = first ? this.around(hd, 0, 650) : this.around(hd, 450, 650);
        if (!first) {
          const back = nd.clone().mulScalar(this.R).sub(env.heroPos);
          if (back.dot(wv) > 0) nd.copy(env.heroPos.clone().sub(back).normalize());
        }
        c.pos.copy(nd).mulScalar(alt);
        dist = 0;
      }
      c.pos.add(wv.clone().mulScalar(dt));
      c.pos.normalize().mulScalar(alt);
      c.e.setPosition(c.pos);
      this.orient(c.e, c.pos.clone().normalize(), wv);
      c.e.setLocalScale(c.s, c.s, c.s);
    }
  }

  // ——— звёзды ———
  private buildStarMesh(): pc.Mesh {
    const pos: number[] = [], col: number[] = [];
    const N = 6500;
    for (let i = 0; i < N; i++) {
      let v: pc.Vec3;
      if (i < N * 0.35) {
        // Млечный путь — пояс вокруг большого круга
        const a = this.rnd() * Math.PI * 2, off = (this.rnd() + this.rnd() + this.rnd() - 1.5) * 0.22;
        v = new pc.Vec3(Math.cos(a), off, Math.sin(a)).normalize();
        v = new pc.Quat().setFromEulerAngles(62, 20, 0).transformVector(v, new pc.Vec3());
      } else {
        const z = this.rnd() * 2 - 1, a = this.rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z);
        v = new pc.Vec3(r * Math.cos(a), z, r * Math.sin(a));
      }
      pos.push(v.x * STAR_DIST, v.y * STAR_DIST, v.z * STAR_DIST);
      const br = Math.pow(this.rnd(), 4);
      // спектральные классы: голубые, белые, жёлтые, оранжевые, красноватые
      const t = this.rnd();
      const c = t < 0.18 ? [0.7, 0.8, 1] : t < 0.62 ? [0.95, 0.96, 1] : t < 0.82 ? [1, 0.93, 0.75] : t < 0.94 ? [1, 0.78, 0.55] : [1, 0.6, 0.5];
      const k = 0.5 + br * 0.5;
      col.push(k * c[0]!, k * c[1]!, k * c[2]!, br);
    }
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(pos); mesh.setColors(col);
    mesh.update(pc.PRIMITIVE_POINTS);
    return mesh;
  }

  // ——— птицы ———
  private buildFlockMesh(n: number): pc.Mesh {
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const dark = 0.12 + this.rnd() * 0.15;
    for (let b = 0; b < n; b++) {
      // клин: вожак впереди, остальные уступом
      const row = Math.ceil(b / 2), side = b % 2 ? 1 : -1;
      const ox = b ? side * row * 1.6 : 0, oz = -row * 1.5, oy = (this.rnd() - 0.5) * 0.6;
      const ph = this.rnd();
      const base = pos.length / 3;
      // тело (ромб), левое крыло, правое крыло
      pos.push(ox, oy, oz + 0.45, ox - 0.1, oy, oz - 0.3, ox + 0.1, oy, oz - 0.3);
      pos.push(ox - 0.08, oy, oz + 0.15, ox - 0.08, oy, oz - 0.2, ox - 0.95, oy, oz - 0.15);
      pos.push(ox + 0.08, oy, oz + 0.15, ox + 0.08, oy, oz - 0.2, ox + 0.95, oy, oz - 0.15);
      for (let v = 0; v < 9; v++) col.push(dark, dark * 0.95, dark * 0.9, 1);
      uv.push(0, ph, 0, ph, 0, ph, 0, ph, 0, ph, 0.55, ph, 0, ph, 0, ph, 0.55, ph);
      idx.push(base, base + 1, base + 2, base + 3, base + 4, base + 5, base + 6, base + 7, base + 8);
    }
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(pos); mesh.setColors(col); mesh.setUvs(0, uv); mesh.setIndices(idx);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    return mesh;
  }

  private updateFlocks(dt: number, env: LivingEnv, light: [number, number, number], on: boolean): void {
    this.birdMat.setParameter('uTime', this.t);
    this.birdMat.setParameter('uRate', 9);
    this.birdMat.setParameter('uLight', light);
    for (const f of this.flocks) {
      f.e.enabled = on;
      if (!on) continue;
      if (f.rad === 0 || f.anchor.clone().mulScalar(this.R).distance(env.heroPos) > 320) {
        f.anchor = this.around(env.heroDir, 30, 180);
        f.t1 = this.tangent(f.anchor); f.t2 = new pc.Vec3().cross(f.anchor, f.t1);
        f.rad = 35 + this.rnd() * 70; f.alt = 22 + this.rnd() * 40; f.ang = this.rnd() * 6.28;
        f.w = (this.rnd() < 0.5 ? -1 : 1) * (5 + this.rnd() * 3) / f.rad;
      }
      f.ang += f.w * dt;
      const c = Math.cos(f.ang), s = Math.sin(f.ang);
      const alt = f.alt + Math.sin(this.t * 0.3 + f.rad) * 4;
      const p = f.anchor.clone().mulScalar(this.R + alt)
        .add(f.t1.clone().mulScalar(c * f.rad)).add(f.t2.clone().mulScalar(s * f.rad));
      const fwd = f.t1.clone().mulScalar(-s * Math.sign(f.w)).add(f.t2.clone().mulScalar(c * Math.sign(f.w)));
      f.e.setPosition(p);
      this.orient(f.e, p.clone().normalize(), fwd);
      f.e.setLocalScale(1.4, 1.4, 1.4);
    }
  }

  // ——— бабочки ———
  private buildButterflyMesh(c: [number, number, number]): pc.Mesh {
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    // два крыла (верх/низ каждое) — по 2 треугольника на сторону
    const wing = (sx: number): void => {
      const b = pos.length / 3;
      pos.push(0, 0, 0.05, sx * 0.34, 0, 0.26, sx * 0.3, 0, -0.02, 0, 0, -0.04, sx * 0.24, 0, -0.24);
      for (let v = 0; v < 5; v++) { const k = v === 0 || v === 3 ? 0.35 : 1; col.push(c[0] * k, c[1] * k, c[2] * k, 1); }
      uv.push(0, 0, 0.3, 0, 0.26, 0, 0, 0, 0.2, 0);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b + 3, b + 2, b + 4);
    };
    wing(1); wing(-1);
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(pos); mesh.setColors(col); mesh.setUvs(0, uv); mesh.setIndices(idx);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    return mesh;
  }

  private updateButterflies(dt: number, env: LivingEnv, light: [number, number, number], on: boolean): void {
    this.bflyMat.setParameter('uTime', this.t);
    this.bflyMat.setParameter('uRate', 22);
    this.bflyMat.setParameter('uLight', light);
    for (const b of this.bflies) {
      b.e.enabled = on;
      if (!on) continue;
      if (b.pos.lengthSq() < 1 || b.pos.distance(env.heroPos) > 34) {
        const d = this.around(env.heroDir, 4, 26);
        if (this.isWater(d)) { b.e.enabled = false; continue; }
        b.pos.copy(d).mulScalar(this.R); b.vel = this.tangent(d).mulScalar(1.2); b.h = 0.6 + this.rnd() * 1.6;
      }
      const up = b.pos.clone().normalize();
      b.ph += dt;
      // порхание: рыскание по синусам + случайные рывки
      const turn = Math.sin(b.ph * 1.3) * 1.6 + (this.rnd() - 0.5) * 3;
      b.vel = new pc.Quat().setFromAxisAngle(up, turn * dt * 57.3).transformVector(b.vel, new pc.Vec3());
      b.vel.sub(up.clone().mulScalar(b.vel.dot(up)));
      if (b.vel.lengthSq() < 1e-4) b.vel = this.tangent(up);
      b.vel.normalize().mulScalar(1.3);
      b.pos.add(b.vel.clone().mulScalar(dt)).normalize().mulScalar(this.R);
      const hy = b.h + Math.sin(b.ph * 2.3) * 0.35 + Math.abs(Math.sin(b.ph * 11)) * 0.12;
      b.e.setPosition(b.pos.clone().add(up.clone().mulScalar(hy)));
      this.orient(b.e, up, b.vel);
    }
  }

  // ——— светлячки ———
  private buildFireflyMesh(): pc.Mesh {
    const pos: number[] = [], col: number[] = [];
    for (let i = 0; i < 70; i++) {
      const a = this.rnd() * Math.PI * 2, r = 2 + Math.sqrt(this.rnd()) * 22;
      pos.push(Math.cos(a) * r, 0.4 + this.rnd() * 1.8, Math.sin(a) * r);
      col.push(1, 1, 1, this.rnd());
    }
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(pos); mesh.setColors(col);
    mesh.update(pc.PRIMITIVE_POINTS);
    return mesh;
  }

  private updateFireflies(dt: number, env: LivingEnv, on: boolean): void {
    this.flyMat.setParameter('uTime', this.t);
    const far = this.ffAnchor.distance(env.heroPos) > 20;
    const target = on && !far ? 1 : 0;
    this.ffAlpha += (target - this.ffAlpha) * Math.min(1, dt * 2.5);
    if ((far || this.ffAnchor.lengthSq() < 1) && this.ffAlpha < 0.05 && on) {
      this.ffAnchor.copy(env.heroPos);
      this.fireflies.setPosition(env.heroDir.clone().mulScalar(this.R));
      this.orient(this.fireflies, env.heroDir, this.tangent(env.heroDir));
    }
    this.flyMat.setParameter('uAlpha', this.ffAlpha);
    this.fireflies.enabled = this.ffAlpha > 0.01;
  }

  // ——— звери ———
  private mat(key: string, r: number, g: number, b: number): pc.StandardMaterial {
    let m = this.animalMats.get(key);
    if (!m) {
      m = new pc.StandardMaterial();
      m.diffuse = new pc.Color(r, g, b); m.useMetalness = false; m.gloss = 0.1;
      m.update();
      this.animalMats.set(key, m);
    }
    return m;
  }

  private part(parent: pc.Entity, type: string, mat: pc.StandardMaterial, pos: number[], scl: number[], rot?: number[]): pc.Entity {
    const e = new pc.Entity();
    e.addComponent('render', { type, castShadows: false, receiveShadows: false });
    if (e.render) e.render.material = mat;
    e.setLocalPosition(pos[0]!, pos[1]!, pos[2]!);
    e.setLocalScale(scl[0]!, scl[1]!, scl[2]!);
    if (rot) e.setLocalEulerAngles(rot[0]!, rot[1]!, rot[2]!);
    parent.addChild(e);
    return e;
  }

  private pivot(parent: pc.Entity, pos: number[]): pc.Entity {
    const e = new pc.Entity();
    e.setLocalPosition(pos[0]!, pos[1]!, pos[2]!);
    parent.addChild(e);
    return e;
  }

  private buildDeer(stag: boolean): Animal {
    const fur = this.mat('deer', 0.55, 0.36, 0.2), belly = this.mat('deerB', 0.85, 0.75, 0.6);
    const dark = this.mat('deerD', 0.2, 0.14, 0.1), horn = this.mat('horn', 0.75, 0.68, 0.55);
    const root = new pc.Entity('kw-deer');
    const body = this.pivot(root, [0, 0, 0]);
    this.part(body, 'box', fur, [0, 1.05, 0], [0.5, 0.5, 1.25]);
    this.part(body, 'box', belly, [0, 0.86, 0], [0.42, 0.14, 1.0]);
    this.part(body, 'box', belly, [0, 1.12, -0.66], [0.14, 0.2, 0.08]);   // хвостик
    const legs: pc.Entity[] = [];
    for (const [x, z] of [[-0.17, 0.48], [0.17, 0.48], [-0.17, -0.48], [0.17, -0.48]] as [number, number][]) {
      const p = this.pivot(body, [x, 0.92, z]);
      this.part(p, 'box', fur, [0, -0.25, 0], [0.1, 0.5, 0.12]);
      this.part(p, 'box', dark, [0, -0.72, 0], [0.07, 0.44, 0.08]);
      legs.push(p);
    }
    const neck = this.pivot(body, [0, 1.2, 0.55]);
    this.part(neck, 'box', fur, [0, 0.28, 0.1], [0.2, 0.62, 0.22], [-25, 0, 0]);
    const head = this.pivot(neck, [0, 0.6, 0.2]);
    this.part(head, 'box', fur, [0, 0, 0.12], [0.22, 0.22, 0.4]);
    this.part(head, 'box', dark, [0, -0.03, 0.34], [0.12, 0.12, 0.08]);
    this.part(head, 'box', fur, [-0.14, 0.14, -0.02], [0.14, 0.06, 0.05], [0, 0, 30]);
    this.part(head, 'box', fur, [0.14, 0.14, -0.02], [0.14, 0.06, 0.05], [0, 0, -30]);
    if (stag) {
      for (const sx of [-1, 1]) {
        this.part(head, 'box', horn, [sx * 0.09, 0.32, -0.02], [0.04, 0.42, 0.04], [0, 0, -sx * 18]);
        this.part(head, 'box', horn, [sx * 0.18, 0.44, 0.06], [0.03, 0.22, 0.03], [30, 0, -sx * 45]);
      }
    }
    this.root.addChild(root);
    root.enabled = false;
    return { kind: 'deer', root, body, neck, legs, dir: new pc.Vec3(), fwd: new pc.Vec3(1, 0, 0), speed: 0, target: 0, t: this.rnd() * 5, state: 'graze', timer: 0 };
  }

  private buildRabbit(): Animal {
    const tone = this.rnd();
    const fur = tone < 0.3 ? this.mat('rabW', 0.9, 0.88, 0.84) : this.mat('rab', 0.55, 0.46, 0.36);
    const white = this.mat('rabT', 0.95, 0.95, 0.95), pink = this.mat('rabP', 0.9, 0.6, 0.6);
    const root = new pc.Entity('kw-rabbit');
    const body = this.pivot(root, [0, 0, 0]);
    this.part(body, 'sphere', fur, [0, 0.22, 0], [0.3, 0.28, 0.42]);
    this.part(body, 'sphere', white, [0, 0.28, -0.22], [0.1, 0.1, 0.1]);
    const neck = this.pivot(body, [0, 0.3, 0.16]);
    this.part(neck, 'sphere', fur, [0, 0.08, 0.08], [0.2, 0.2, 0.22]);
    this.part(neck, 'box', fur, [-0.05, 0.28, 0.04], [0.05, 0.24, 0.03], [-10, 0, 8]);
    this.part(neck, 'box', fur, [0.05, 0.28, 0.04], [0.05, 0.24, 0.03], [-10, 0, -8]);
    this.part(neck, 'sphere', pink, [0, 0.07, 0.19], [0.04, 0.04, 0.04]);
    const legs: pc.Entity[] = [];
    for (const [x, z] of [[-0.08, 0.12], [0.08, 0.12], [-0.1, -0.1], [0.1, -0.1]] as [number, number][]) {
      const p = this.pivot(body, [x, 0.12, z]);
      this.part(p, 'box', fur, [0, -0.06, 0.02], [0.06, 0.12, 0.12]);
      legs.push(p);
    }
    this.root.addChild(root);
    root.enabled = false;
    return { kind: 'rabbit', root, body, neck, legs, dir: new pc.Vec3(), fwd: new pc.Vec3(1, 0, 0), speed: 0, target: 0, t: this.rnd() * 5, state: 'graze', timer: 0 };
  }

  private updateAnimals(dt: number, env: LivingEnv, on: boolean): void {
    for (const a of this.animals) {
      if (!on) { a.root.enabled = false; continue; }
      let dist = a.dir.lengthSq() < 0.5 ? 1e9 : a.dir.clone().mulScalar(this.R).distance(env.heroPos);
      if (dist > 120) {
        const first = a.dir.lengthSq() < 0.5;
        const d = this.around(env.heroDir, first ? 18 : 70, first ? 80 : 100);
        if (this.isWater(d)) { a.root.enabled = false; continue; }
        a.dir.copy(d); a.fwd = this.tangent(d); a.state = 'graze'; a.timer = 2 + this.rnd() * 5;
        dist = a.dir.clone().mulScalar(this.R).distance(env.heroPos);
      }
      a.root.enabled = true;
      const deer = a.kind === 'deer';
      const fleeR = deer ? 9 : 5;
      a.timer -= dt;
      if (dist < fleeR && a.state !== 'flee') {
        a.state = 'flee'; a.timer = 2.5 + this.rnd() * 2;
        const away = a.dir.clone().mulScalar(this.R).sub(env.heroPos);
        a.fwd.copy(away.sub(a.dir.clone().mulScalar(away.dot(a.dir))));
        if (a.fwd.lengthSq() < 1e-6) a.fwd = this.tangent(a.dir);
        a.fwd.normalize();
      } else if (a.timer <= 0) {
        if (a.state === 'graze') {
          a.state = 'walk'; a.timer = 2 + this.rnd() * 4;
          a.fwd = new pc.Quat().setFromAxisAngle(a.dir, (this.rnd() - 0.5) * 160).transformVector(a.fwd, new pc.Vec3());
        } else { a.state = 'graze'; a.timer = 3 + this.rnd() * 7; }
      }
      a.target = a.state === 'flee' ? (deer ? 9 : 7) : a.state === 'walk' ? (deer ? 1.3 : 1.6) : 0;
      a.speed += (a.target - a.speed) * Math.min(1, dt * 4);
      if (a.speed > 0.02) {
        const np = a.dir.clone().mulScalar(this.R).add(a.fwd.clone().mulScalar(a.speed * dt)).normalize();
        if (this.isWater(np)) { a.fwd.mulScalar(-1); }
        else a.dir.copy(np);
        a.fwd.sub(a.dir.clone().mulScalar(a.fwd.dot(a.dir)));
        if (a.fwd.lengthSq() < 1e-8) a.fwd = this.tangent(a.dir); else a.fwd.normalize();
      }
      if (dist > 90) continue;   // далеко — позу не считаем
      a.t += dt * (deer ? 1.2 + a.speed * 0.9 : 1 + a.speed * 1.6);
      const TAU = Math.PI * 2;
      let lift = 0;
      if (deer) {
        const g = Math.min(1, a.speed / 1.3);
        a.legs.forEach((l, i) => {
          const ph = (i === 0 || i === 3 ? 0 : 0.5);
          l.setLocalEulerAngles(Math.sin((a.t + ph) * TAU) * (18 + Math.min(1, a.speed / 9) * 22) * g, 0, 0);
        });
        if (a.speed > 5) lift = Math.abs(Math.sin(a.t * TAU)) * 0.25;
        const graze = a.state === 'graze' ? 1 : 0;
        const cur = a.neck!.getLocalEulerAngles().x;
        const want = graze * (70 + Math.sin(this.t * 5) * 3) + (1 - graze) * Math.sin(this.t * 0.7) * 4;
        a.neck!.setLocalEulerAngles(cur + (want - cur) * Math.min(1, dt * 2.5), 0, 0);
      } else {
        const hop = a.speed > 0.1 ? Math.abs(Math.sin(a.t * TAU * 0.9)) : 0;
        lift = hop * (a.state === 'flee' ? 0.45 : 0.2);
        a.legs.forEach((l, i) => l.setLocalEulerAngles((i < 2 ? -1 : 1) * hop * 35, 0, 0));
        a.neck!.setLocalEulerAngles(a.state === 'graze' ? 25 + Math.sin(this.t * 9) * 4 : 0, 0, 0);
      }
      a.body.setLocalPosition(0, lift, 0);
      a.root.setPosition(a.dir.clone().mulScalar(this.R));
      this.orient(a.root, a.dir, a.fwd);
    }
  }
}

/** Процедурные звуки природы: сверчки (ночь), пение птиц (утро). Свой AudioContext. */
class NatureSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private nextCricket = 0;
  private nextBird = 0;
  private prefT = 0;
  private vol = 0.5;
  private on = true;
  private crickets = [4300, 4650, 4900, 4450].map((f) => ({ f, pan: Math.random() * 2 - 1 }));
  private unlock = (): void => { this.ensure(); if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined); };
  private onVis = (): void => {
    if (!this.ctx) return;
    if (document.hidden) void this.ctx.suspend().catch(() => undefined); else void this.ctx.resume().catch(() => undefined);
  };

  constructor() {
    this.readPrefs();
    window.addEventListener('pointerdown', this.unlock);
    document.addEventListener('visibilitychange', this.onVis);
  }

  private readPrefs(): void {
    try {
      this.on = localStorage.getItem('surv:sfx') !== '0';
      this.vol = Math.max(0, Math.min(1, parseFloat(localStorage.getItem('surv:vol') ?? '0.5') || 0.5));
    } catch { /* */ }
    if (this.out) this.out.gain.value = this.on ? this.vol * 0.6 : 0;
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.on ? this.vol * 0.6 : 0;
      this.out.connect(this.ctx.destination);
    } catch { this.ctx = null; }
    return this.ctx;
  }

  update(dt: number, lv: { crickets: number; birds: number }): void {
    this.prefT -= dt;
    if (this.prefT <= 0) { this.prefT = 2; this.readPrefs(); }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.on || document.hidden) return;
    const now = ctx.currentTime;
    if (lv.crickets > 0.2 && now >= this.nextCricket) {
      const c = this.crickets[Math.floor(Math.random() * this.crickets.length)]!;
      this.chirp(now + 0.02, c.f, c.pan, 0.05 * lv.crickets);
      this.nextCricket = now + 0.25 + Math.random() * 0.55 / lv.crickets;
    }
    if (lv.birds > 0.05 && now >= this.nextBird) {
      this.song(now + 0.02, 0.07 * Math.min(1, lv.birds + 0.2));
      this.nextBird = now + (1.2 + Math.random() * 3.5) / Math.max(0.15, lv.birds);
    }
  }

  private voice(pan: number): { g: GainNode; o: OscillatorNode } | null {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    g.gain.value = 0;
    o.connect(g);
    let node: AudioNode = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); node = p; }
    node.connect(this.out!);
    return { g, o };
  }

  /** Сверчок: 3-4 коротких импульса на ~4.5 кГц. */
  private chirp(t0: number, f: number, pan: number, amp: number): void {
    const v = this.voice(pan);
    if (!v) return;
    v.o.type = 'sine';
    v.o.frequency.value = f;
    const n = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.045;
      v.g.gain.setValueAtTime(0, t);
      v.g.gain.linearRampToValueAtTime(amp, t + 0.006);
      v.g.gain.linearRampToValueAtTime(0, t + 0.028);
    }
    v.o.start(t0); v.o.stop(t0 + n * 0.045 + 0.05);
  }

  /** Птичья трель: серия свистов с частотными свипами. */
  private song(t0: number, amp: number): void {
    const v = this.voice(Math.random() * 1.6 - 0.8);
    if (!v) return;
    v.o.type = 'sine';
    const base = 2200 + Math.random() * 1800;
    const notes = 3 + Math.floor(Math.random() * 7);
    const style = Math.random();
    let t = t0;
    for (let i = 0; i < notes; i++) {
      const d = style < 0.4 ? 0.06 + Math.random() * 0.05 : 0.1 + Math.random() * 0.12;
      const f0 = base * (0.85 + Math.random() * 0.4), f1 = f0 * (style < 0.5 ? 1.35 : 0.72);
      v.o.frequency.setValueAtTime(f0, t);
      v.o.frequency.exponentialRampToValueAtTime(f1, t + d);
      v.g.gain.setValueAtTime(0, t);
      v.g.gain.linearRampToValueAtTime(amp, t + d * 0.2);
      v.g.gain.linearRampToValueAtTime(0, t + d);
      t += d + 0.03 + Math.random() * 0.06;
    }
    v.o.start(t0); v.o.stop(t + 0.05);
  }

  destroy(): void {
    window.removeEventListener('pointerdown', this.unlock);
    document.removeEventListener('visibilitychange', this.onVis);
    try { void this.ctx?.close().catch(() => undefined); } catch { /* */ }
    this.ctx = null;
  }
}

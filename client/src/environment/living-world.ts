import * as pc from 'playcanvas';
import { relief } from './relief';   // Джарвис 18.10 (рельеф)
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

const CLOUD_ALT = 48;

// Ось орбиты солнца: u=(1,0,0), v=(0,0.5,0.866) → n=u×v.
const SKY_AXIS = new pc.Vec3(0, -0.866, 0.5);
const SKY_U = new pc.Vec3(1, 0, 0);
const SKY_V = new pc.Vec3(0, 0.5, 0.866);
const STAR_DIST = 13000;
const MOON_DIST = 8000;
const MOON_R = 430;
const MOON_PERIOD_MS = 8 * 24 * 3600 * 1000;   // лунный цикл = 8 игровых суток (Дрон 01.11: сутки 24 ч = 8 реальных дней)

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


export class LivingWorld {
  private t = 0;
  private root: pc.Entity;
  private rnd: () => number;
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
  private flyMat: pc.ShaderMaterial;
  private fireflies: pc.Entity;
  private ffAnchor = new pc.Vec3();
  private ffAlpha = 0;
  private sound: NatureSound;
  private lastSun = 0;

  constructor(private app: pc.AppBase, private R: number) {
    let s = 290929;
    this.rnd = (): number => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    this.root = new pc.Entity('kw-living');
    app.root.addChild(this.root);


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

    // ——— светлячки ———
    this.flyMat = this.shaderMat('kwFly', relief.vs(FLY_VS), STAR_FS, true);   // Джарвис 18.10 (рельеф)
    this.flyMat.blendType = pc.BLEND_ADDITIVE; this.flyMat.depthWrite = false;
    this.fireflies = this.meshEntity('kw-fireflies', this.buildFireflyMesh(), this.flyMat);
    this.root.addChild(this.fireflies);
    if (app.graphicsDevice.isWebGPU && this.fireflies.render) this.fireflies.render.enabled = false;   // APL-GPU 27.11: то же — светлячки только на WebGL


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
    this.updateFireflies(dt, env, local && night > 0.5 && env.season !== 2);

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

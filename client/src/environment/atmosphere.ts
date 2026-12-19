import * as pc from 'playcanvas';
import { RELIEF_ON, RELIEF_SKY_PAD } from './relief';   // Джарвис 18.10 (рельеф); 19.10 — высокие горы

// ══ Атмосфера планеты (Олег 30.09: «мир живее и настоящее, красивые закаты и рассветы») ══
// Вместо сплошного цвета фона — оболочка атмосферы вокруг шара с физическим рассеянием света
// (Рэлей + Ми + озон, как у Земли). Синее дневное небо, оранжево-красные закаты/рассветы, тень
// Земли ночью и голубое сияние по краю планеты из космоса получаются сами, без картинок.
// Та же формула на CPU даёт цвет дымки у горизонта (туман) и цвет солнечного света у героя.
// Масштаб: шар R=2400 ед., атмосфера «толще», чем у Земли в пропорции (иначе горизонт
// у героя был бы бесцветным), коэффициенты — земная оптическая толща.

const H_R = 32;                    // шкала высоты молекул (Рэлей), ед.
const H_M = 6;                     // шкала высоты дымки/пыли (Ми), ед.
const ATMO_TOP = 120;              // толщина оболочки над поверхностью, ед.
const BETA_R: [number, number, number] = [0.00145, 0.00338, 0.00828];   // земная толща
const BETA_M = 0.003;
// Озон (полоса Шаппюи) только поглощает, в основном зелёный: без него сумерки уходят в оливковый,
// с ним — синие/розовые, как на Земле. Профиль берём как у Рэлея (упрощение).
const BETA_O: [number, number, number] = [0.000813, 0.00235, 0.000106];
const MIE_G = 0.76;
const SUN_I = 32;
const EXPOSURE = 1.0;
const STEPS = 8;
const EXP_CAP = 30;                // потолок показателя экспоненты (без переполнения float)

// Производительность (Олег 30.09 «плохо тянет»): весь тяжёлый расчёт рассеяния — в ВЕРШИННОМ
// шейдере (≈4.7 тыс. вершин оболочки, полная точность highp), а не на каждый пиксель экрана
// (миллионы, а на слабых GPU ещё и mediump → переполнение → чёрное небо). Пиксельный шейдер
// только берёт готовые интегралы и считает фазовые функции (ореол солнца остаётся резким).
const VS = `
attribute vec3 vertex_position;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform vec3 view_position;
${RELIEF_ON ? 'uniform vec3 uCamPos;\n' : ''}uniform vec3 uSun;
uniform float uR;
uniform float uRa;
uniform vec3 uBetaR;
uniform float uBetaM;
uniform float uDisk;
varying vec3 vW;
varying vec3 vRay;
varying vec3 vMie;
vec2 raySphere(vec3 o, vec3 d, float r) {
  float b = dot(o, d); float c = dot(o, o) - r * r; float h = b * b - c;
  if (h < 0.0) return vec2(1e9, -1e9);
  h = sqrt(h); return vec2(-b - h, -b + h);
}
// Приближение функции Чепмена (Schüler, GPU Pro 3): столб вещества от высоты h до космоса.
float chapman(float X, float h, float cz) {
  float c = sqrt(X + h);
  if (cz >= 0.0) return c / (c * cz + 1.0) * exp(-h);
  float x0 = sqrt(1.0 - cz * cz) * (X + h);
  float c0 = sqrt(x0);
  return 2.0 * c0 * exp(min(X - x0, ${EXP_CAP}.0)) - c / (1.0 - c * cz) * exp(-h);
}
void main(void) {
  vec4 wp = matrix_model * vec4(vertex_position, 1.0);
  vW = wp.xyz;
  gl_Position = matrix_viewProjection * wp;
  vRay = vec3(0.0); vMie = vec3(0.0);
  vec3 ro = ${RELIEF_ON ? 'uCamPos;   // Джарвис 18.10 (рельеф): рассеяние от логической камеры' : 'view_position;'}
  vec3 rd = normalize(wp.xyz - ro);
  vec2 ta = raySphere(ro, rd, uRa);
  float t0 = max(ta.x, 0.0);
  float t1 = ta.y;
  vec2 tp = raySphere(ro, rd, uR - 0.5);
  if (tp.x > 0.0) t1 = min(t1, tp.x);
  if (t1 <= t0) return;
  float ds = (t1 - t0) / ${STEPS}.0;
  vec3 sumR = vec3(0.0); vec3 sumM = vec3(0.0);
  float odR = 0.0; float odM = 0.0;
  for (int i = 0; i < ${STEPS}; i++) {
    vec3 p = ro + rd * (t0 + ds * (float(i) + 0.5));
    float r = length(p);
    float h = max(r - uR, 0.0);
    float dR = exp(-h / ${H_R}.0) * ds;
    float dM = exp(-h / ${H_M}.0) * ds;
    odR += dR; odM += dM;
    float cz = dot(p / r, uSun);
    float lR = ${H_R}.0 * chapman(uR / ${H_R}.0, h / ${H_R}.0, cz);
    float lM = ${H_M}.0 * chapman(uR / ${H_M}.0, h / ${H_M}.0, cz);
    vec3 tau = (uBetaR + vec3(${BETA_O.map((v) => v.toFixed(7)).join(', ')})) * (odR + lR) + uBetaM * 1.1 * (odM + lM);
    vec3 att = exp(-min(tau, vec3(${EXP_CAP}.0)));
    sumR += dR * att; sumM += dM * att;
  }
  // Из космоса дымка поверх диска планеты — лёгкая (иначе земля «засвечена»); край-сияние полное.
  float k = tp.x > 0.0 ? uDisk : 1.0;
  vRay = ${SUN_I}.0 * k * sumR * uBetaR;
  vMie = ${SUN_I}.0 * k * sumM * uBetaM;
}`;

const FS = `
varying vec3 vW;
varying vec3 vRay;
varying vec3 vMie;
uniform vec3 view_position;
uniform vec3 uSun;
uniform float uAlpha;
uniform float uGloom;   // Олег 21.10 (мрачный Кагун): 0..1 — серое тусклое небо
void main(void) {
  float mu = dot(normalize(vW - view_position), uSun);
  float pR = 0.0596831 * (1.0 + mu * mu);
  float g = ${MIE_G.toFixed(4)};
  float pM = 0.1193662 * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(max(1.0 + g * g - 2.0 * g * mu, 0.001), 1.5));
  vec3 col = vRay * pR + vMie * pM;
  col = 1.0 - exp(-col * ${EXPOSURE.toFixed(4)});
  col = pow(max(col, vec3(0.0)), vec3(0.4545));
  float gl = dot(col, vec3(0.3, 0.59, 0.11));
  col = mix(col, vec3(gl * 0.6 + 0.03) * vec3(0.95, 0.96, 1.0), uGloom * 0.88);
  gl_FragColor = vec4(col * uAlpha, 1.0);
}`;

type V3 = [number, number, number];

function chapman(X: number, h: number, cz: number): number {
  const c = Math.sqrt(X + h);
  if (cz >= 0) return c / (c * cz + 1) * Math.exp(-h);
  const x0 = Math.sqrt(1 - cz * cz) * (X + h);
  const c0 = Math.sqrt(x0);
  return 2 * c0 * Math.exp(Math.min(X - x0, EXP_CAP)) - c / (1 - c * cz) * Math.exp(-h);
}

export class Atmosphere {
  readonly entity: pc.Entity;
  private mat: pc.ShaderMaterial;
  private R: number;
  private Ra: number;
  private inside = true;
  private readonly camV = new Float32Array(3);   // Джарвис 20.10 (рельеф, fix2), m4: без нового массива в кадре

  constructor(app: pc.AppBase, planetR: number) {
    this.R = planetR;
    this.Ra = planetR + ATMO_TOP;
    this.mat = new pc.ShaderMaterial({
      uniqueName: 'kwAtmosphereV', vertexGLSL: VS, fragmentGLSL: FS,
      attributes: { vertex_position: pc.SEMANTIC_POSITION },
    });
    this.mat.blendType = pc.BLEND_ADDITIVE;
    this.mat.depthWrite = false;
    this.mat.cull = pc.CULLFACE_FRONT;
    this.mat.setParameter('uR', this.R);
    this.mat.setParameter('uRa', this.Ra);
    this.mat.setParameter('uBetaR', BETA_R);
    this.mat.setParameter('uBetaM', BETA_M);
    this.mat.setParameter('uAlpha', 1);
    this.mat.setParameter('uSun', [1, 0, 0]);
    this.mat.setParameter('uDisk', 1);
    this.mat.setParameter('uGloom', 0);
    this.mat.update();
    // Плотность сетки = качество градиента неба (расчёт идёт по вершинам).
    const geom = new pc.SphereGeometry({ radius: 1, latitudeBands: 48, longitudeBands: 96 });
    const mesh = pc.Mesh.fromGeometry(app.graphicsDevice, geom);
    this.entity = new pc.Entity('kw-atmosphere', app);
    this.entity.addComponent('render', { castShadows: false, receiveShadows: false });
    const mi = new pc.MeshInstance(mesh, this.mat);
    mi.cull = false;
    // Небо — самый дальний фон: среди прозрачных рисуем ПЕРВЫМ. Иначе движок (сортировка по
    // центру оболочки ≈ центр планеты) иногда рисует его поверх облаков и те пересвечиваются в белый.
    mi.calculateSortDistance = () => 1e12;
    if (this.entity.render) this.entity.render.meshInstances = [mi];
    const sR = this.Ra + (RELIEF_ON ? RELIEF_SKY_PAD : 0);   // Джарвис 18.10 (рельеф): на вершинах камера выше R+120 — оболочка шире (расчёт неба — по uRa)
    this.entity.setLocalScale(sR, sR, sR);
  }

  private gloom = 0;
  /** Олег 21.10 (мрачный Кагун): серость неба над Кагуном (0 — обычное небо). */
  setGloom(g: number): void {
    const v = g < 0.003 ? 0 : g;
    if (Math.abs(v - this.gloom) < 0.004 && (v > 0 || this.gloom === 0)) return;
    this.gloom = v; this.mat.setParameter('uGloom', v);
  }

  update(camPos: pc.Vec3, sunDir: pc.Vec3, camReal?: pc.Vec3): void {
    this.mat.setParameter('uSun', [sunDir.x, sunDir.y, sunDir.z]);
    if (RELIEF_ON) { const v = this.camV; v[0] = camPos.x; v[1] = camPos.y; v[2] = camPos.z; this.mat.setParameter('uCamPos', v); }   // Джарвис 18.10 (рельеф): логическая камера (до подъёма); 20.10 (fix2): только при рельефе
    // Изнутри оболочки рисуем её дальнюю (внутреннюю) сторону — это небо; снаружи — ближнюю,
    // тогда сияние ложится и по краю, и поверх диска планеты (голубая дымка из космоса).
    const inside = RELIEF_ON ? (camReal ?? camPos).length() < this.Ra + RELIEF_SKY_PAD : camPos.length() < this.Ra;   // Джарвис 18.10 (рельеф): оболочка шире на 140 — поднятая камера внутри
    if (inside !== this.inside) {
      this.inside = inside;
      this.mat.cull = inside ? pc.CULLFACE_FRONT : pc.CULLFACE_BACK;
      this.mat.setParameter('uDisk', inside ? 1 : 0.2);
      this.mat.update();
    }
  }

  /** Цвет неба по лучу (sRGB 0..1) — та же формула, что в шейдере. */
  skyColor(ro: pc.Vec3, rd: pc.Vec3, sun: pc.Vec3): V3 {
    const R = this.R, Ra = this.Ra;
    const b = ro.dot(rd), c = ro.lengthSq() - Ra * Ra, hh = b * b - c;
    if (hh < 0) return [0, 0, 0];
    const sq = Math.sqrt(hh);
    const t0 = Math.max(-b - sq, 0);
    let t1 = -b + sq;
    const cp = ro.lengthSq() - (R - 0.5) * (R - 0.5), hp = b * b - cp;
    if (hp >= 0) { const tp = -b - Math.sqrt(hp); if (tp > 0) t1 = Math.min(t1, tp); }
    if (t1 <= t0) return [0, 0, 0];
    const ds = (t1 - t0) / STEPS;
    const sumR: V3 = [0, 0, 0], sumM: V3 = [0, 0, 0];
    let odR = 0, odM = 0;
    const p = new pc.Vec3();
    for (let i = 0; i < STEPS; i++) {
      p.copy(rd).mulScalar(t0 + ds * (i + 0.5)).add(ro);
      const r = p.length();
      const h = Math.max(r - R, 0);
      const dR = Math.exp(-h / H_R) * ds, dM = Math.exp(-h / H_M) * ds;
      odR += dR; odM += dM;
      const cz = (p.x * sun.x + p.y * sun.y + p.z * sun.z) / r;
      const lR = H_R * chapman(R / H_R, h / H_R, cz), lM = H_M * chapman(R / H_M, h / H_M, cz);
      for (let k = 0; k < 3; k++) {
        const tau = (BETA_R[k] + BETA_O[k]) * (odR + lR) + BETA_M * 1.1 * (odM + lM);
        const att = Math.exp(-Math.min(tau, EXP_CAP));
        sumR[k] += dR * att; sumM[k] += dM * att;
      }
    }
    const mu = rd.dot(sun), g = MIE_G;
    const pR = 0.0596831 * (1 + mu * mu);
    const pM = 0.1193662 * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(Math.max(1 + g * g - 2 * g * mu, 0.001), 1.5));
    const out: V3 = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const v = SUN_I * (sumR[k] * BETA_R[k] * pR + sumM[k] * BETA_M * pM);
      out[k] = Math.pow(1 - Math.exp(-v * EXPOSURE), 0.4545);
    }
    return out;
  }

  /** Цвет солнечного луча в точке pos (1 = белый полдень, закат — оранжевый, ночь — ~0). */
  sunTransmittance(pos: pc.Vec3, sun: pc.Vec3): V3 {
    const r = pos.length();
    const h = Math.max(r - this.R, 0);
    const cz = (pos.x * sun.x + pos.y * sun.y + pos.z * sun.z) / r;
    const lR = H_R * chapman(this.R / H_R, h / H_R, cz), lM = H_M * chapman(this.R / H_M, h / H_M, cz);
    return [0, 1, 2].map((k) => Math.exp(-Math.min((BETA_R[k]! + BETA_O[k]!) * lR + BETA_M * 1.1 * lM, EXP_CAP))) as V3;
  }

  /** Цвет дымки у горизонта для героя (среднее «к солнцу» и «от солнца»). */
  horizonColor(eye: pc.Vec3, up: pc.Vec3, sun: pc.Vec3): V3 {
    let t = sun.clone().sub(up.clone().mulScalar(sun.dot(up)));
    if (t.lengthSq() < 1e-6) t = new pc.Vec3().cross(Math.abs(up.y) < 0.9 ? new pc.Vec3(0, 1, 0) : new pc.Vec3(1, 0, 0), up);
    t.normalize();
    const dir = t.clone().add(up.clone().mulScalar(0.06)).normalize();
    const a = this.skyColor(eye, dir, sun);
    const back = t.clone().mulScalar(-1).add(up.clone().mulScalar(0.06)).normalize();
    const b = this.skyColor(eye, back, sun);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  }

  destroy(): void {
    try { this.entity.destroy(); } catch { /* */ }
    this.mat.destroy();
  }
}

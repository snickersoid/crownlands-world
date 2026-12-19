import * as pc from 'playcanvas';
import { relief } from './relief';   // Джарвис 18.10 (рельеф)

// ══ Облака (Олег 30.09, этап 2 «мир живее и настоящее») ══
// Было: облака из однотонных шаров-«пузырей» (мультяшно) и облачный слой планеты, который
// каждый кадр считал шум на каждый пиксель (дорого на телефоне при отдалении).
// Стало:
//  • CloudLayer — объёмные кучевые облака из мягких «пуховых» спрайтов, всегда повёрнутых к камере
//    (классический приём мобильных игр). Текстура клубов генерируется при запуске (без загрузки).
//    Свет берётся из атмосферы: днём белые с серыми донцами, на закате розово-оранжевые,
//    ночью — едва видны в лунном свете; против солнца — серебристая кайма по краям.
//  • bakeCloudMap — облачный слой для вида из космоса «запекается» в текстуру один раз
//    (по кускам, не блокируя игру), дальше в кадре — одна выборка текстуры на пиксель.

export interface CloudEnv {
  heroDir: pc.Vec3;
  heroPos: pc.Vec3;
  sunDir: pc.Vec3;
  sunCol: number[];      // цвет/сила солнечного луча у героя (0..1, ночью ~0)
  skyCol: number[];      // цвет неба в зените (sRGB 0..1) — рассеянный свет на облака
  moon: number;          // добавка лунного света ночью (0..~0.15)
}

const N_CLOUDS = 22;
const CLOUD_FAR = 720;     // радиус облачного «купола» вокруг героя, ед.

const PUFF_VS = `
attribute vec3 vertex_position;
attribute vec2 vertex_texCoord0;
attribute vec4 vertex_texCoord1;
uniform mat4 matrix_model;
uniform mat4 matrix_view;
uniform mat4 matrix_viewProjection;
uniform vec3 view_position;
uniform vec3 uSun;
varying vec2 vUv;
varying float vLight;
varying float vH;
varying float vFade;
varying vec3 vDir;
void main(void) {
  vec4 c = matrix_model * vec4(vertex_position, 1.0);
  vec3 right = vec3(matrix_view[0][0], matrix_view[1][0], matrix_view[2][0]);
  vec3 up = vec3(matrix_view[0][1], matrix_view[1][1], matrix_view[2][1]);
  float size = vertex_texCoord1.x * length(matrix_model[0].xyz);
  float ro = vertex_texCoord1.z;
  vec2 cr = vertex_texCoord0;
  vec2 rc = vec2(cr.x * cos(ro) - cr.y * sin(ro), cr.x * sin(ro) + cr.y * cos(ro));
  vec3 wp = c.xyz + (right * rc.x + up * rc.y) * size;
  gl_Position = matrix_viewProjection * vec4(wp, 1.0);
  float v = vertex_texCoord1.y;
  vec2 base = vec2(mod(v, 2.0), floor(v / 2.0)) * 0.5;
  vUv = base + (cr * 0.5 + 0.5) * 0.5;
  // «нормаль» клуба: от центра облака наружу и немного вверх — освещённая макушка, тёмное дно
  vec3 nW = normalize(mat3(matrix_model) * (vertex_position + vec3(0.0, 0.45, 0.0)));
  vLight = clamp(dot(nW, uSun) * 0.6 + 0.5, 0.0, 1.0);
  vH = vertex_texCoord1.w;
  vDir = normalize(wp - view_position);
  float dist = length(wp - view_position);
  vFade = smoothstep(6.0, 40.0, dist) * (1.0 - smoothstep(${(CLOUD_FAR * 0.72).toFixed(1)}, ${CLOUD_FAR.toFixed(1)}, dist));
}`;

const PUFF_FS = `
varying vec2 vUv;
varying float vLight;
varying float vH;
varying float vFade;
varying vec3 vDir;
uniform sampler2D uTex;
uniform vec3 uSun;
uniform vec3 uSunCol;
uniform vec3 uSky;
uniform float uAlpha;
void main(void) {
  float d = texture2D(uTex, vUv).r;
  float a = d * uAlpha * vFade;
  if (a < 0.01) discard;
  // макушка на солнце светлая, донце в собственной тени — объём кучевого облака
  float lit = mix(0.42, 1.0, vLight) * mix(0.58, 1.0, vH);
  vec3 col = uSky * (0.4 + 0.22 * vH) + uSunCol * lit * 0.92;
  col *= 0.86 + 0.14 * d;   // внутренняя фактура клуба
  // серебристая кайма: солнце за облаком — светятся тонкие края
  float fwd = pow(max(dot(vDir, uSun), 0.0), 10.0);
  col += uSunCol * fwd * (1.0 - a) * 0.9;
  gl_FragColor = vec4(min(col, vec3(1.0)), a);
}`;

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

/** Атлас 2×2 «пуховых» клубов 256px (плотность в R). */
function makePuffTexture(device: pc.GraphicsDevice): pc.Texture {
  const S = 256, W = S * 2;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = W;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, W);
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * S, oy = Math.floor(v / 2) * S, seed = v * 31.7;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = (x + 0.5) / S * 2 - 1, w = (y + 0.5) / S * 2 - 1;
        const r = Math.sqrt(u * u + w * w);
        const n = fbm3(u * 2.6 + seed, w * 2.6, seed * 0.37, 5);
        // мягкий круглый клуб с «рваным» краем: шум размывает границу
        const edge = 1 - smoothstep(0.5, 0.92, r + (n - 0.5) * 0.5);
        const d = Math.max(0, Math.min(1, edge * (0.3 + n * 0.95)));
        const i = ((oy + y) * W + ox + x) * 4;
        const b = Math.round(d * 255);
        img.data[i] = b; img.data[i + 1] = b; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new pc.Texture(device, { width: W, height: W, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, name: 'kwPuffs' });
  tex.addressU = pc.ADDRESS_CLAMP_TO_EDGE; tex.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
  tex.setSource(cv);
  return tex;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

type Cloud = { e: pc.Entity; pos: pc.Vec3; s: number };

export class CloudLayer {
  readonly root: pc.Entity;
  private mat: pc.ShaderMaterial;
  private clouds: Cloud[] = [];
  private t = 0;

  constructor(app: pc.AppBase, private R: number, private rnd: () => number) {
    this.root = new pc.Entity('kw-clouds');
    this.mat = new pc.ShaderMaterial({
      uniqueName: 'kwPuffClouds', vertexGLSL: relief.vsCloud(PUFF_VS),   /* Джарвис 18.10 (рельеф) */ fragmentGLSL: relief.fsCloud(PUFF_FS, PUFF_VS),
      attributes: {
        vertex_position: pc.SEMANTIC_POSITION,
        vertex_texCoord0: pc.SEMANTIC_TEXCOORD0,
        vertex_texCoord1: pc.SEMANTIC_TEXCOORD1,
      },
    });
    this.mat.blendType = pc.BLEND_NORMAL;
    this.mat.depthWrite = false;
    this.mat.cull = pc.CULLFACE_NONE;
    this.mat.setParameter('uTex', makePuffTexture(app.graphicsDevice));
    this.mat.setParameter('uAlpha', 0.9);
    this.mat.update();
    const meshes = [0, 1, 2, 3, 4].map(() => this.buildCloudMesh(app.graphicsDevice));
    for (let i = 0; i < N_CLOUDS; i++) {
      const e = new pc.Entity('kw-cloud');
      e.addComponent('render', { castShadows: false, receiveShadows: false });
      const mi = new pc.MeshInstance(meshes[i % meshes.length]!, this.mat);
      mi.cull = false;
      if (e.render) e.render.meshInstances = [mi];
      this.root.addChild(e);
      this.clouds.push({ e, pos: new pc.Vec3(), s: 14 + this.rnd() * 22 });
    }
  }

  /** Одно кучевое облако: 16–24 клуба, плоское дно, купол сверху. */
  private buildCloudMesh(device: pc.GraphicsDevice): pc.Mesh {
    const n = 26 + Math.floor(this.rnd() * 10);
    const puffs: { x: number; y: number; z: number; s: number }[] = [];
    for (let i = 0; i < n; i++) {
      const x = (this.rnd() - 0.5) * 3.6, z = (this.rnd() - 0.5) * 1.8;
      const e = Math.min(1, Math.hypot(x / 1.8, z / 0.9));
      const dome = Math.sqrt(Math.max(0, 1 - e * e));
      const y = dome * (0.35 + this.rnd() * 0.75);
      puffs.push({ x, y, z, s: (0.55 + this.rnd() * 0.45) * (0.65 + dome * 0.55) });
    }
    puffs.sort((a, b) => a.y - b.y);   // снизу вверх: верхние клубы рисуются поверх
    const pos: number[] = [], uv0: number[] = [], uv1: number[] = [], idx: number[] = [];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const p of puffs) {
      const b = pos.length / 3;
      const variant = Math.floor(this.rnd() * 4), rot = this.rnd() * Math.PI * 2;
      const h = Math.max(0, Math.min(1, p.y / 1.1));
      for (const c of corners) {
        pos.push(p.x, p.y, p.z);
        uv0.push(c[0]!, c[1]!);
        uv1.push(p.s, variant, rot, h);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const mesh = new pc.Mesh(device);
    mesh.setPositions(pos);
    mesh.setVertexStream(pc.SEMANTIC_TEXCOORD0, uv0, 2);
    mesh.setVertexStream(pc.SEMANTIC_TEXCOORD1, uv1, 4);
    mesh.setIndices(idx);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    return mesh;
  }

  update(dt: number, env: CloudEnv, local: boolean): void {
    this.t += dt;
    this.root.enabled = local;
    if (!local) return;
    const sun = env.sunDir;
    const moon = env.moon;
    this.mat.setParameter('uSun', [sun.x, sun.y, sun.z]);
    // Облака висят выше героя: закатный луч у них ярче и насыщеннее, чем у земли. Берём ОТТЕНОК луча
    // (нормируем по максимуму) и яркость с запасом — днём белое, на закате насыщенно-оранжевое.
    const sc = env.sunCol, sm = Math.max(sc[0]!, sc[1]!, sc[2]!, 1e-4), k = Math.min(1, sm * 2);
    this.mat.setParameter('uSunCol', [
      Math.min(1, sc[0]! / sm * k + moon * 0.55), Math.min(1, sc[1]! / sm * k + moon * 0.6), Math.min(1, sc[2]! / sm * k + moon * 0.8),
    ]);
    this.mat.setParameter('uSky', [env.skyCol[0]! + moon * 0.2, env.skyCol[1]! + moon * 0.22, env.skyCol[2]! + moon * 0.3]);
    const hd = env.heroDir;
    // ветер медленно меняет направление
    const wt = this.t * 0.01;
    const t1 = this.tangent(hd), t2 = new pc.Vec3().cross(hd, t1);
    const wv = t1.mulScalar(Math.cos(wt) * 3.2).add(t2.mulScalar(Math.sin(wt) * 3.2));
    for (const c of this.clouds) {
      const alt = this.R + 88 + (c.s % 7) * 8;
      let dist = c.pos.lengthSq() < 1 ? 1e9 : c.pos.clone().normalize().mulScalar(this.R).distance(env.heroPos);
      if (dist > CLOUD_FAR) {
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

  destroy(): void {
    try { this.root.destroy(); } catch { /* */ }
    this.mat.destroy();
  }

  private orient(e: pc.Entity, up: pc.Vec3, fwd: pc.Vec3): void {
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

  private around(dir: pc.Vec3, r0: number, r1: number): pc.Vec3 {
    const t1 = this.tangent(dir), t2 = new pc.Vec3().cross(dir, t1);
    const a = this.rnd() * Math.PI * 2, r = r0 + this.rnd() * (r1 - r0);
    return dir.clone().mulScalar(this.R).add(t1.mulScalar(Math.cos(a) * r)).add(t2.mulScalar(Math.sin(a) * r)).normalize();
  }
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

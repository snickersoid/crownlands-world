import * as pc from 'playcanvas';
import { relief } from './relief';   // Джарвис 18.10 (рельеф)
import { LAND_SEEDS_EQ } from './land-seeds';
import { Q_LEVEL } from './quality';
import { LAND_GEO } from './land-geo';
// Олег 07.10: гектары собраны во владения — граница между владениями жирная, внутри владения тонкая
const sameDom = (a: number, b: number): boolean => { const d = LAND_GEO.dom; return (d[a] ?? -1) >= 0 && d[a] === d[b]; };
/**
 * Земельные гектары планеты (задача Олега 29.09, стейдж).
 *  - шар поделён на LAND_N участков разной формы (сферический Вороной с весами + искажение
 *    границ шумом) — детерминированно по seed, у всех игроков одинаково;
 *  - у каждого участка свои ресурсы (руда/лес/пушнина/золото/вода) и богатство 1..5;
 *    цена от 1 млрд голды, у воды (побережье океана) — дороже (верфи/корабли в будущем);
 *  - границы: светящиеся ленты по шару (видны на карте/из космоса) + изгороди вдоль границ
 *    в мире вокруг лорда (одна меш-сборка, пересобирается при перемещении).
 * Владельцы участков приходят с сервера (/kingdoms/pos → land), покупка — /kingdoms/land.
 */
export type LandRes = 'ore' | 'forest' | 'fur' | 'rich' | 'water';
export interface Parcel {
  id: number;
  res: LandRes;            // основной ресурс
  res2: LandRes | null;    // дополнительный
  rich: number;            // богатство 1..5
  coast: boolean;          // выход к океану
  ocean: boolean;          // участок почти целиком в океане — не продаётся
  price: number;           // цена в голде
}
export interface LandOwner { o: string; n: string; t?: number }   // t — налог владельца с чужих ратуш на участке, %

export const LAND_N = 320;           // число гектаров на шаре
export const LAND_BASE_PRICE = 1e9;  // базовая цена — 1 млрд голды
const GRID = 128;                    // ячеек на ребро грани куба (сетка для границ)
const LINE_LIFT = 26;                // ленты границ над поверхностью (видны только издалека)
const LINE_W = 7;                    // полуширина ленты границы (ед.)
// Олег 04.10: вместо колышков — изгороди Meshy 8hHAeG «Weathered Fence» ВДОЛЬ границы; в углах, где сходятся
// гектары, — по изгороди на каждое направление. Одна меш-сборка, один вызов отрисовки.
export const FENCE_URL = 'assets/models/planet_fence.glb';   // 548 трис, длина по X 1.9, низ y=0
const FENCE_SC = 2.0;                // масштаб: ~3.8 м в длину, ~2 м в высоту
const FENCE_HALF = 0.95 * FENCE_SC;  // полудлина изгороди
const POST_STEP = 12;                // шаг изгородей вдоль границы
const FENCE_THICK = 0.3;             // Дрон 16.10: полутолщина изгороди для упора
// Дрон 16.10: «Могильник» — гектар Кагуна у Волчьей пади; от соседних гектаров отделён сплошным непроходимым забором (вдоль воды забора нет)
export const GRAVE_PID = 64;
export const MAZE_PID = 85;   // Олег 21.10 (2): Лабиринт — соседний с Могильником гектар, обнесён таким же сплошным забором (попасть — паромом)
const graveFence = (pair: number): boolean => { const a = Math.floor(pair / LAND_N), b = pair % LAND_N; return a === GRAVE_PID || b === GRAVE_PID || a === MAZE_PID || b === MAZE_PID; };
const POST_NEAR = [200, 280, 420, 420][Q_LEVEL]!;   // радиус вокруг лорда (на «Низком» меньше)
const POST_REBUILD = 40;             // пересобираем изгороди, когда лорд ушёл дальше этого
const BUCKET = 120;

const RES_W: [LandRes, number][] = [['forest', 30], ['ore', 24], ['fur', 18], ['water', 18], ['rich', 10]];
const RES_K: Record<LandRes, number> = { rich: 1.8, ore: 1.35, fur: 1.2, forest: 1.1, water: 1.0 };

const LINE_VS = `
attribute vec3 vertex_position;
attribute vec3 vertex_normal;
attribute vec4 vertex_color;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform float uW;
varying vec4 vCol;
void main(void) {
  vCol = vertex_color;
  // лента расходится от оси на полуширину (в нормали) — ширину меняем на лету (шар-карта: шире)
  gl_Position = matrix_viewProjection * matrix_model * vec4(vertex_position + vertex_normal * uW, 1.0);
}`;
const LINE_FS = `
varying vec4 vCol;
uniform float uAlpha;
uniform float uCase;
void main(void) { gl_FragColor = vec4(mix(vCol.rgb, vec3(0.1, 0.06, 0.03), uCase), vCol.a * uAlpha); }`;

export class LandParcels {
  parcels: Parcel[] = [];
  owners: Record<string, LandOwner> = {};
  private me = '';
  private ownersSig = '';
  private cornerDbg = '';
  private seeds = new Float32Array(LAND_N * 4);   // x,y,z,вес
  private segA: number[] = [];                     // пары участков по обе стороны сегмента
  private segB: number[] = [];
  private lineMesh: pc.Mesh | null = null;
  private lineMat: pc.ShaderMaterial;
  private caseMat: pc.ShaderMaterial;              // тёмная подложка под лентами (шар-карта, Дрон 08.10)
  private caseMi: pc.MeshInstance | null = null;
  private lines: pc.Entity;
  private posts: Float32Array = new Float32Array(0);   // изгороди: единичное направление места + касательная вдоль границы (6 чисел)
  private postPid: Int32Array = new Int32Array(0);     // участок-пара (a*LAND_N+b) для оттенка по владельцу
  private fence: { p: Float32Array; n: Float32Array; uv: Float32Array; i: Uint32Array } | null = null;   // геометрия одной изгороди
  private buckets = new Map<string, number[]>();
  private postEnt: pc.Entity;
  private postMat: pc.StandardMaterial;
  private postMesh: pc.Mesh | null = null;
  private postCenter = new pc.Vec3(9, 9, 9);
  private postDirty = true;
  private rlfGen = -3;   // Джарвис 20.10 (рельеф, fix1): пересобрать изгороди, когда сменились высоты рельефа

  constructor(private app: pc.AppBase, private R: number, private oceanScore: (d: pc.Vec3) => number, private contOf?: (x: number, y: number, z: number) => number) {
    this.genSeeds();
    if (!this.loadBaked()) this.equalize();
    const lm = (): pc.ShaderMaterial => {
      const m = new pc.ShaderMaterial({
        uniqueName: 'kwLandLine2', vertexGLSL: relief.vs(LINE_VS),   /* Джарвис 18.10 (рельеф) */ fragmentGLSL: LINE_FS,
        attributes: { vertex_position: pc.SEMANTIC_POSITION, vertex_normal: pc.SEMANTIC_NORMAL, vertex_color: pc.SEMANTIC_COLOR },
      });
      m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.cull = pc.CULLFACE_NONE;
      m.setParameter('uW', 1); m.setParameter('uCase', 0); m.setParameter('uAlpha', 0);
      m.update();
      return m;
    };
    this.lineMat = lm();
    this.caseMat = lm(); this.caseMat.setParameter('uCase', 1);
    this.lines = new pc.Entity('kw-land-lines');
    this.lines.addComponent('render', { castShadows: false, receiveShadows: false });
    this.postMat = new pc.StandardMaterial();
    this.postMat.diffuseVertexColor = true; this.postMat.diffuse = new pc.Color(1, 1, 1);
    this.postMat.gloss = 0.2; this.postMat.useMetalness = false;
    this.postMat.update();
    this.postEnt = new pc.Entity('kw-land-posts');
    this.postEnt.addComponent('render', { castShadows: false, receiveShadows: false });
    this.build();
    app.assets.loadFromUrl(FENCE_URL, 'container', (err, asset) => {
      if (err || !asset) { console.warn('[land] fence', err); return; }
      try {
        const res = asset.resource as { renders: pc.Asset[]; materials: pc.Asset[] };
        const m = (res.renders[0]!.resource as { meshes: pc.Mesh[] }).meshes[0]!;
        const p: number[] = [], n: number[] = [], uv: number[] = [], i: number[] = [];
        m.getPositions(p); m.getNormals(n); m.getUvs(0, uv); m.getIndices(i);
        this.fence = { p: new Float32Array(p), n: new Float32Array(n), uv: new Float32Array(uv), i: new Uint32Array(i) };
        const src = res.materials[0]!.resource as pc.StandardMaterial;
        this.postMat.diffuseMap = src.diffuseMap; this.postMat.update();
        this.postDirty = true;
      } catch (e) { console.warn('[land] fence', e); }
    });
    app.root.addChild(this.lines);
    app.root.addChild(this.postEnt);
  }

  destroy(): void {
    try { this.lines.destroy(); this.postEnt.destroy(); } catch { /* */ }
    this.lineMesh?.destroy(); this.postMesh?.destroy();
  }

  setMe(id: string): void { if (id !== this.me) { this.me = id; this.recolor(); } }

  setOwners(o: Record<string, LandOwner>): void {
    const sig = JSON.stringify(o || {});
    if (sig === this.ownersSig) return;   // не пересобирать ленты и изгороди на каждый опрос сервера
    this.ownersSig = sig;
    this.owners = o || {};
    this.recolor();
  }

  /** Номер гектара под точкой dir (единичный вектор); -1 — вода (ничья, Олег 30.09). */
  parcelAt(d: pc.Vec3): number { return this.oceanScore(d) < 0 ? -1 : this.lookup(d.x, d.y, d.z); }
  /** Центр гектара (семя Вороного) — для подписи номера на карте. */
  seedDir(i: number): pc.Vec3 { return new pc.Vec3(this.seeds[i * 4]!, this.seeds[i * 4 + 1]!, this.seeds[i * 4 + 2]!); }
  /** 0 — ничья, 1 — моя, 2 — чужая. */
  ownKind(i: number): 0 | 1 | 2 { const o = this.owners[String(i)]; return !o ? 0 : o.o === this.me ? 1 : 2; }

  /** Ленты границ: видимость и прозрачность (карта/космос). */
  showLines(alpha: number, globe = 0): void {
    this.lines.enabled = alpha > 0.01;
    this.lineMat.setParameter('uAlpha', alpha);
    // Дрон 08.10 «разметку более видимой»: на шаре-карте ленты шире и с тёмной подложкой — читаются на любом фоне
    this.lineMat.setParameter('uW', 1 + globe * 0.7);
    if (this.caseMi) {
      this.caseMi.visible = globe > 0.02;
      this.caseMat.setParameter('uAlpha', alpha * globe * 0.85);
      this.caseMat.setParameter('uW', 1 + globe * 0.7 + globe * (1.1 + 5 / LINE_W));
    }
  }

  /** Изгороди вокруг лорда (hide — в карте/космосе/в зданиях не нужны). */
  updatePosts(heroDir: pc.Vec3, hide: boolean): void {
    this.postEnt.enabled = !hide;
    if (hide) return;
    if (relief.bakeGen !== this.rlfGen) { this.rlfGen = relief.bakeGen; this.postDirty = true; }   // Джарвис 20.10 (рельеф, fix1)
    if (!this.postDirty && this.postCenter.distance(heroDir) * this.R < POST_REBUILD) return;
    this.postDirty = false;
    this.postCenter.copy(heroDir);
    this.rebuildPosts(heroDir);
  }

  // ═════════ генерация ═════════

  private genSeeds(): void {
    let s = 20260929;
    const rnd = (): number => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const ga = Math.PI * (3 - Math.sqrt(5));
    const jit = Math.sqrt(4 * Math.PI / LAND_N) * 0.55;
    for (let i = 0; i < LAND_N; i++) {
      const y = 1 - ((i + 0.5) / LAND_N) * 2, r = Math.sqrt(Math.max(0, 1 - y * y)), th = i * ga;
      const v = new pc.Vec3(Math.cos(th) * r + (rnd() - 0.5) * jit, y + (rnd() - 0.5) * jit, Math.sin(th) * r + (rnd() - 0.5) * jit).normalize();
      this.seeds[i * 4] = v.x; this.seeds[i * 4 + 1] = v.y; this.seeds[i * 4 + 2] = v.z;
      this.seeds[i * 4 + 3] = (rnd() - 0.5) * 0.045;   // вес — одни гектары крупнее, другие мельче
    }
    for (let i = 0; i < LAND_N; i++) {
      let t = rnd() * 100, res: LandRes = 'forest';
      for (const [k, w] of RES_W) { if (t < w) { res = k; break; } t -= w; }
      let res2: LandRes | null = null;
      if (rnd() < 0.45) { const o = RES_W[Math.floor(rnd() * RES_W.length)]![0]; if (o !== res) res2 = o; }
      const rich = 1 + Math.floor(rnd() * 5);
      this.parcels.push({ id: i, res, res2, rich, coast: false, ocean: false, price: LAND_BASE_PRICE });
    }
  }

  // Ближайший семенной центр (с весом) к слегка искажённой шумом точке → извилистые границы.
  private lookup(x: number, y: number, z: number): number {
    const q = this.warp(x, y, z);
    const b = this.nearest(q[0], q[1], q[2]);
    // Дрон 08.10: земля не выходит за свой материк — кусок гектара, перелезший через пролив, отходит ближайшему
    // гектару того материка, на котором лежит. Остров Нубов и вода (contOf < 0) не трогаются.
    const c = this.contOf ? this.contOf(x, y, z) : -1;
    if (c < 0) return b;
    const want = this.contRegion()[c], rb = LAND_GEO.region[b];
    if (!want || rb === want) return b;
    const S = this.seeds, reg = LAND_GEO.region;
    let best = -1, bv = -1e9;
    for (let i = 0, j = 0; i < LAND_N; i++, j += 4) {
      if (reg[i] !== want) continue;
      const v = q[0] * S[j]! + q[1] * S[j + 1]! + q[2] * S[j + 2]! + S[j + 3]!;
      if (v > bv) { bv = v; best = i; }
    }
    return best >= 0 ? best : b;
  }
  private contReg: string[] | null = null;
  /** Какой край лежит в каждой из четырёх четвертей шара (их режут два пролива). */
  private contRegion(): string[] {
    if (this.contReg) return this.contReg;
    const out = ['', '', '', ''];
    for (const r in LAND_GEO.centers) { const c = LAND_GEO.centers[r]!, k = this.contOf!(c[0]!, c[1]!, c[2]!); if (k >= 0) out[k] = r; }
    return (this.contReg = out);
  }
  private warp(x: number, y: number, z: number): [number, number, number] {
    const nx = Math.sin(5.1 * y + 2.3 * z + 0.4) + 0.5 * Math.sin(11.7 * z - 9.1 * x + 1.9) + 0.25 * Math.sin(23.1 * y + 17.3 * x);
    const ny = Math.sin(4.7 * z + 3.1 * x + 1.2) + 0.5 * Math.sin(12.3 * x + 8.3 * y + 0.7) + 0.25 * Math.sin(21.7 * z - 19.1 * y);
    const nz = Math.sin(5.9 * x - 2.7 * y + 2.8) + 0.5 * Math.sin(10.9 * y - 7.7 * z + 2.4) + 0.25 * Math.sin(24.3 * x + 15.9 * z);
    const A = 0.026;
    return [x + nx * A, y + ny * A, z + nz * A];
  }
  private nearest(qx: number, qy: number, qz: number): number {
    const S = this.seeds;
    let best = 0, bv = -1e9;
    for (let i = 0, j = 0; i < LAND_N; i++, j += 4) {
      const v = qx * S[j]! + qy * S[j + 1]! + qz * S[j + 2]! + S[j + 3]!;
      if (v > bv) { bv = v; best = i; }
    }
    return best;
  }

  /** Олег 30.09: «почему гектары разной площади» + «вода не должна принадлежать никому».
   *  Гектары только на суше: семена в океане выключаются (участок = ocean, не продаётся),
   *  остальные пару раз сдвигаем в центр масс своей суши (Ллойд) и подбираем веса так,
   *  чтобы площадь СУШИ у всех была одинаковой (вода в площадь не входит). Номера прежние.
   *  Дрон 08.10: гектар не выходит за свой материк, поэтому площади равняются ВНУТРИ материка — точка суши
   *  достаётся только гектарам своего края, норма площади у каждого материка своя (суша края / число гектаров).
   *  keep — перепечка поверх готовых семян: места и набор включённых прежние, подбираются только веса. */
  equalize(GB = 32, ITER = 90, keep = false): void {
    const S = this.seeds;
    const qs: number[] = [], ws: number[] = [], ds: number[] = [], gp: number[] = [];
    const want = this.contOf ? this.contRegion() : null;
    // группа семени: номер материка; -1 — вне материков (Остров Нубов): его вес не трогаем
    const sg = new Int8Array(LAND_N);
    if (want) for (let i = 0; i < LAND_N; i++) { const r = LAND_GEO.region[i]; sg[i] = r ? want.indexOf(r) : -1; }
    const tmp = new pc.Vec3();
    const faces: [number[], number[], number[]][] = [
      [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    for (const [n, u, w] of faces) {
      for (let j = 0; j < GB; j++) for (let i = 0; i < GB; i++) {
        const a = Math.tan(((i + 0.5) / GB * 2 - 1) * Math.PI / 4), b = Math.tan(((j + 0.5) / GB * 2 - 1) * Math.PI / 4);
        let x = n[0]! + u[0]! * a + w[0]! * b, y = n[1]! + u[1]! * a + w[1]! * b, z = n[2]! + u[2]! * a + w[2]! * b;
        const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
        tmp.set(x, y, z);
        if (this.oceanScore(tmp) < 0) continue;                       // вода — ничья, в площадь не идёт
        const q = this.warp(x, y, z);
        qs.push(q[0], q[1], q[2]); ds.push(x, y, z);
        const c = want ? this.contOf!(x, y, z) : 0;
        gp.push(c >= 0 && want && !want[c] ? -1 : c);
        ws.push((1 + a * a) * (1 + b * b) / Math.pow(1 + a * a + b * b, 1.5));   // телесный угол ячейки
      }
    }
    const M = ws.length;
    if (!M) return;
    const on = new Uint8Array(LAND_N);
    const own = new Int32Array(M), area = new Float64Array(LAND_N), cx = new Float64Array(LAND_N * 3);
    const assign = (): void => {
      area.fill(0); cx.fill(0);
      for (let m = 0; m < M; m++) {
        const x = qs[m * 3]!, y = qs[m * 3 + 1]!, z = qs[m * 3 + 2]!, g = gp[m]!;
        let p = -1, pv = -1e9;
        for (let i = 0, j = 0; i < LAND_N; i++, j += 4) {
          if (g >= 0 && sg[i] !== g) continue;
          const v = x * S[j]! + y * S[j + 1]! + z * S[j + 2]! + S[j + 3]!;
          if (v > pv) { pv = v; p = i; }
        }
        if (p < 0) p = this.nearest(x, y, z);
        own[m] = p; area[p] += ws[m]!;
        cx[p * 3] += ds[m * 3]! * ws[m]!; cx[p * 3 + 1] += ds[m * 3 + 1]! * ws[m]!; cx[p * 3 + 2] += ds[m * 3 + 2]! * ws[m]!;
      }
    };
    // Участок живёт, если у него набирается хотя бы ~30% средней площади суши (иначе он в океане).
    if (keep) for (let i = 0; i < LAND_N; i++) on[i] = S[i * 4 + 3]! > -1e5 ? 1 : 0;
    else {
    for (let i = 0; i < LAND_N; i++) S[i * 4 + 3] = 0;
    assign();
    {
      let sum = 0; for (let i = 0; i < LAND_N; i++) sum += area[i]!;
      const mean = sum / LAND_N;
      for (let i = 0; i < LAND_N; i++) { on[i] = area[i]! >= mean * 0.3 ? 1 : 0; if (!on[i]) S[i * 4 + 3] = -1e6; }   // выключенные не выигрывают
    }
    // Ллойд: семя → центр масс своей суши (формы ровнее, семена уходят от берега вглубь)
    for (let it = 0; it < 3; it++) {
      assign();
      for (let i = 0; i < LAND_N; i++) {
        if (!on[i] || area[i]! <= 0) continue;
        const l = Math.hypot(cx[i * 3]!, cx[i * 3 + 1]!, cx[i * 3 + 2]!) || 1;
        S[i * 4] = cx[i * 3]! / l; S[i * 4 + 1] = cx[i * 3 + 1]! / l; S[i * 4 + 2] = cx[i * 3 + 2]! / l;
      }
    }
    }
    // Кандидаты для каждой точки: K ближайших включённых семян (веса дальше меняются мало).
    const K = 8, cand = new Int32Array(M * K);
    const bd = new Float64Array(K);
    for (let m = 0; m < M; m++) {
      bd.fill(-1e9);
      const x = qs[m * 3]!, y = qs[m * 3 + 1]!, z = qs[m * 3 + 2]!, g = gp[m]!;
      for (let k = 0; k < K; k++) cand[m * K + k] = -1;
      for (let i = 0; i < LAND_N; i++) {
        if (!on[i] || (g >= 0 && sg[i] !== g)) continue;
        const v = x * S[i * 4]! + y * S[i * 4 + 1]! + z * S[i * 4 + 2]!;
        if (v <= bd[K - 1]!) continue;
        let k = K - 1;
        while (k > 0 && bd[k - 1]! < v) { bd[k] = bd[k - 1]!; cand[m * K + k] = cand[m * K + k - 1]!; k--; }
        bd[k] = v; cand[m * K + k] = i;
      }
    }
    let nOn = 0, tot = 0;
    const gA = new Float64Array(4), gN = new Float64Array(4);
    for (let i = 0; i < LAND_N; i++) { nOn += on[i]!; if (on[i] && sg[i]! >= 0) gN[sg[i]!]++; }
    for (let m = 0; m < M; m++) { tot += ws[m]!; if (gp[m]! >= 0) gA[gp[m]!] += ws[m]!; }
    const target = tot / Math.max(1, nOn);
    const tg = [0, 1, 2, 3].map((g) => gA[g]! / Math.max(1, gN[g]!));   // норма площади гектара на каждом материке
    // Веса: крупным уменьшаем, мелким увеличиваем, пока площади суши не сравняются.
    for (let it = 0; it < ITER; it++) {
      area.fill(0);
      for (let m = 0; m < M; m++) {
        const x = qs[m * 3]!, y = qs[m * 3 + 1]!, z = qs[m * 3 + 2]!;
        let best = -1, bv = -1e9;
        for (let k = 0; k < K; k++) {
          const i = cand[m * K + k]!;
          if (i < 0) continue;
          const v = x * S[i * 4]! + y * S[i * 4 + 1]! + z * S[i * 4 + 2]! + S[i * 4 + 3]!;
          if (v > bv) { bv = v; best = i; }
        }
        if (best >= 0) area[best] += ws[m]!;
      }
      for (let i = 0; i < LAND_N; i++) {
        if (!on[i] || sg[i]! < 0) continue;
        const t = tg[sg[i]!]! || target, f = (t - area[i]!) / t;
        S[i * 4 + 3] = Math.max(-0.08, Math.min(0.08, S[i * 4 + 3]! + (0.008 - 0.006 * it / ITER) * Math.max(-1, Math.min(1, f))));
      }
    }
    for (let i = 0; i < LAND_N; i++) if (!on[i]) this.parcels[i]!.ocean = true;
    this.landArea = area; this.landNorm = tg; this.landGroup = sg;
    this.landTarget = target;
  }
  /** Запечённые офлайн семена+веса — без расчёта на телефоне. Веса перепечены 08.10 внутри материков:
   *  equalize(128, 400, true) на живом мире стейджа (/tmp/eqcont/bake.mjs). Пересчитать при смене океана. */
  private loadBaked(): boolean {
    try {
      const bin = atob(LAND_SEEDS_EQ);
      if (bin.length !== LAND_N * 16) return false;
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      this.seeds.set(new Float32Array(u8.buffer));
      for (let i = 0; i < LAND_N; i++) if (this.seeds[i * 4 + 3]! < -1e5) this.parcels[i]!.ocean = true;
      return true;
    } catch { return false; }
  }
  landArea: Float64Array | null = null;   // для отладки: площадь суши участков (телесный угол)
  landTarget = 0;
  landNorm: number[] = [];                // норма площади по материкам
  landGroup: Int8Array | null = null;     // материк каждого гектара (-1 — вне материков)

  private build(): void {
    const V = GRID + 1;
    const land = new Int32Array(LAND_N), tot = new Int32Array(LAND_N), minSc = new Float32Array(LAND_N).fill(1e9);
    const segPos: number[] = [];
    const postPts: number[] = [], postPair: number[] = [];
    const tmp = new pc.Vec3();
    // Изгороди вдоль отрезка границы a→b (единичные векторы). corner — отрезок идёт из угла, где сходятся
    // гектары: первая изгородь вплотную к углу, чтобы в нём стояло по изгороди на каждое направление.
    const run = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, pair: number, corner: boolean): void => {
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const L = Math.hypot(dx, dy, dz) * this.R;
      if (L < 0.5) return;
      const put = (f: number): void => {
        let x = ax + dx * f, y = ay + dy * f, z = az + dz * f;
        const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
        postPts.push(x, y, z, dx, dy, dz); postPair.push(pair);
      };
      if (corner && !this.cornerDbg) this.cornerDbg = [ax, ay, az].map((v) => v.toFixed(5)).join(',');
      const step = graveFence(pair) ? FENCE_HALF * 1.9 : POST_STEP;   // у Могильника изгороди встык
      if (corner) { for (let d = FENCE_HALF + 0.35; d === FENCE_HALF + 0.35 || d + FENCE_HALF <= L; d += step) put(Math.min(1, d / L)); }
      else { const n = Math.max(1, Math.round(L / step)); for (let q = 0; q < n; q++) put((q + 0.5) / n); }
    };
    // 6 граней куба, tan-искажение для равномерности ячеек.
    const faces: [number[], number[], number[]][] = [
      [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    const dir = new Float32Array(V * V * 3), id = new Int32Array(V * V);
    const sc = new Float32Array(V * V);
    for (const [n, u, w] of faces) {
      for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
        const a = Math.tan((i / GRID * 2 - 1) * Math.PI / 4), b = Math.tan((j / GRID * 2 - 1) * Math.PI / 4);
        let x = n[0]! + u[0]! * a + w[0]! * b, y = n[1]! + u[1]! * a + w[1]! * b, z = n[2]! + u[2]! * a + w[2]! * b;
        const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
        const k = j * V + i;
        dir[k * 3] = x; dir[k * 3 + 1] = y; dir[k * 3 + 2] = z;
        const p = this.lookup(x, y, z); id[k] = p;
        tmp.set(x, y, z); const s = this.oceanScore(tmp); sc[k] = s;
        if (i < GRID && j < GRID) { tot[p]++; if (s > 0) land[p]++; }
        if (s < minSc[p]!) minSc[p] = s;
      }
      const mid = (k1: number, k2: number, out: number[]): void => {
        let x = dir[k1 * 3]! + dir[k2 * 3]!, y = dir[k1 * 3 + 1]! + dir[k2 * 3 + 1]!, z = dir[k1 * 3 + 2]! + dir[k2 * 3 + 2]!;
        const l = Math.hypot(x, y, z); out.push(x / l, y / l, z / l);
      };
      for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
        const c = [j * V + i, j * V + i + 1, (j + 1) * V + i + 1, (j + 1) * V + i];
        const m: number[] = []; let pa = -1, pb = -1;
        const ok: boolean[] = [], prs: number[] = [];
        for (let e = 0; e < 4; e++) {
          const k1 = c[e]!, k2 = c[(e + 1) % 4]!;
          if (id[k1] === id[k2]) continue;
          if (sc[k1]! < 0 || sc[k2]! < 0) continue;   // граница только по суше: вода ничья
          mid(k1, k2, m);
          if (pa < 0) { pa = id[k1]!; pb = id[k2]!; }
          ok.push(sc[k1]! > 3 && sc[k2]! > 3);   // у самой воды изгородей нет
          prs.push(Math.min(id[k1]!, id[k2]!) * LAND_N + Math.max(id[k1]!, id[k2]!));
        }
        const cnt = m.length / 3;
        if (cnt < 2) continue;
        if (cnt === 2) {
          segPos.push(...m); this.segA.push(pa); this.segB.push(pb);
          if (ok[0] && ok[1]) run(m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!, prs[0]!, false);
          continue;
        }
        let x = 0, y = 0, z = 0;
        for (const k of c) { x += dir[k * 3]!; y += dir[k * 3 + 1]!; z += dir[k * 3 + 2]!; }
        const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
        for (let q = 0; q < cnt; q++) {
          segPos.push(x, y, z, m[q * 3]!, m[q * 3 + 1]!, m[q * 3 + 2]!); this.segA.push(pa); this.segB.push(pb);
          if (ok[q]) run(x, y, z, m[q * 3]!, m[q * 3 + 1]!, m[q * 3 + 2]!, prs[q]!, true);
        }
      }
    }
    // Свойства участков: океан/побережье/цена.
    const avg = (GRID * GRID * 6) / LAND_N;
    for (const p of this.parcels) {
      const t = Math.max(1, tot[p.id]!), lf = land[p.id]! / t;
      p.ocean = p.ocean || lf <= 0;   // выключен в equalize() (семя в воде) — не продаётся
      p.coast = !p.ocean && minSc[p.id]! < 0;
      const areaK = 1;                 // площадь суши у всех одинаковая (equalize)
      void avg;
      let k = RES_K[p.res] * (0.8 + p.rich * 0.1) * areaK * (p.res2 ? 1.12 : 1) * (p.coast ? 1.6 : 1);
      k = Math.max(1, k);
      p.price = Math.round((LAND_BASE_PRICE * k) / 1e7) * 1e7;
      if (p.ocean) p.res = 'water';
    }
    // Меш лент границ: каждый сегмент — плоская лента по касательной к шару.
    const nSeg = this.segA.length;
    const P = new Float32Array(nSeg * 12), Nn = new Float32Array(nSeg * 12), I = new Uint32Array(nSeg * 6);
    const Rl = this.R + LINE_LIFT;
    for (let s = 0; s < nSeg; s++) {
      const ax = segPos[s * 6]!, ay = segPos[s * 6 + 1]!, az = segPos[s * 6 + 2]!;
      const bx = segPos[s * 6 + 3]!, by = segPos[s * 6 + 4]!, bz = segPos[s * 6 + 5]!;
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const mx = ax + bx, my = ay + by, mz = az + bz;
      let sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx;
      const sl = Math.hypot(sx, sy, sz) || 1, lw = LINE_W * (sameDom(this.segA[s]!, this.segB[s]!) ? 0.6 : 1.9); sx = sx / sl * lw; sy = sy / sl * lw; sz = sz / sl * lw;
      // чуть удлиняем ленту, чтобы стыки не рвались
      const ex = dx * 0.08, ey = dy * 0.08, ez = dz * 0.08;
      const A = [(ax - ex) * Rl, (ay - ey) * Rl, (az - ez) * Rl], B = [(bx + ex) * Rl, (by + ey) * Rl, (bz + ez) * Rl];
      P.set([A[0]!, A[1]!, A[2]!, A[0]!, A[1]!, A[2]!, B[0]!, B[1]!, B[2]!, B[0]!, B[1]!, B[2]!], s * 12);
      Nn.set([-sx, -sy, -sz, sx, sy, sz, sx, sy, sz, -sx, -sy, -sz], s * 12);
      const b = s * 4;
      I.set([b, b + 1, b + 2, b, b + 2, b + 3], s * 6);
    }
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(P); mesh.setNormals(Nn); mesh.setColors(new Float32Array(nSeg * 16)); mesh.setIndices(I);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    this.lineMesh = mesh;
    const mi = new pc.MeshInstance(mesh, this.lineMat); mi.cull = false;
    // подложка рисуется раньше цветной ленты (центр обеих — центр планеты, сортировка сама их не разведёт)
    const cs = new pc.MeshInstance(mesh, this.caseMat); cs.cull = false; cs.visible = false;
    const sd = (_m: pc.MeshInstance, cp: pc.Vec3, cf: pc.Vec3): number => -cp.dot(cf);
    mi.calculateSortDistance = sd;
    cs.calculateSortDistance = (m, cp, cf) => sd(m, cp, cf) + 4;
    this.caseMi = cs;
    if (this.lines.render) this.lines.render.meshInstances = [cs, mi];
    this.lines.enabled = false;
    // Изгороди + корзины для быстрого поиска рядом с лордом.
    this.posts = new Float32Array(postPts); this.postPid = new Int32Array(postPair);
    console.log('[land] fences', postPair.length, 'corner', this.cornerDbg);
    for (let k = 0; k < postPair.length; k++) {
      const key = this.bucketKey(postPts[k * 6]!, postPts[k * 6 + 1]!, postPts[k * 6 + 2]!);
      const l = this.buckets.get(key); if (l) l.push(k); else this.buckets.set(key, [k]);
    }
    this.recolor();
  }

  private bucketKey(x: number, y: number, z: number): string {
    return Math.floor(x * this.R / BUCKET) + ',' + Math.floor(y * this.R / BUCKET) + ',' + Math.floor(z * this.R / BUCKET);
  }

  // Цвет границы/оттенок изгороди по владельцам соседних участков.
  private pairColor(a: number, b: number): [number, number, number, number] {
    const oa = this.owners[String(a)], ob = this.owners[String(b)];
    if ((oa && oa.o === this.me) || (ob && ob.o === this.me)) return [1, 0.82, 0.25, 1];   // моя земля — золото
    if (oa || ob) return [1, 0.32, 0.26, 1];                                             // чужая — красный
    return sameDom(a, b) ? [0.95, 0.96, 0.9, 0] : [1, 0.93, 0.7, 0.95];   // внутри владения бледная, между владениями яркая;                                                       // ничья — белый
  }

  private recolor(): void {
    if (this.lineMesh) {
      const n = this.segA.length, C = new Float32Array(n * 16);
      for (let s = 0; s < n; s++) {
        const c = this.pairColor(this.segA[s]!, this.segB[s]!);
        for (let v = 0; v < 4; v++) C.set(c, s * 16 + v * 4);
      }
      this.lineMesh.setColors(C);
      this.lineMesh.update(pc.PRIMITIVE_TRIANGLES);
    }
    this.postDirty = true;
  }

  /** Дрон 16.10: заборы физические — тело радиуса rad в точке d (единичный вектор) упирается в видимую изгородь? */
  private nearPosts: number[] = [];
  // VB-CAP 25.11: потолок вершин меша изгородей (слабым устройствам меньше: RangeError в _updateVertexBuffer)
  private postCap = ((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8) <= 4 ? 250000 : 600000;
  // KWILD 11.11: проходы в сплошном заборе Кагуна (environment/kagun-wild.ts) — эти изгороди не рисуются и не держат
  private gateOffSet = new Set<number>();
  pairPosts(test: (a: number, b: number) => boolean): { k: number; d: pc.Vec3; t: pc.Vec3 }[] {
    const out: { k: number; d: pc.Vec3; t: pc.Vec3 }[] = [], P = this.posts;
    for (let k = 0; k < this.postPid.length; k++) { const pr = this.postPid[k]!; if (!test(Math.floor(pr / LAND_N), pr % LAND_N)) continue;
      out.push({ k, d: new pc.Vec3(P[k * 6]!, P[k * 6 + 1]!, P[k * 6 + 2]!), t: new pc.Vec3(P[k * 6 + 3]!, P[k * 6 + 4]!, P[k * 6 + 5]!) }); }
    return out;
  }
  setGateOff(ks: number[], off: boolean): void { for (const k of ks) { if (off) this.gateOffSet.add(k); else this.gateOffSet.delete(k); } this.postDirty = true; }
  fenceAt(d: pc.Vec3, rad: number): boolean {
    const R = this.R, P = this.posts, lim = Math.cos((FENCE_HALF + rad + 1) / R);
    for (const k of this.nearPosts) {
      const ux = P[k * 6]!, uy = P[k * 6 + 1]!, uz = P[k * 6 + 2]!;
      if (d.x * ux + d.y * uy + d.z * uz < lim) continue;
      let tx = P[k * 6 + 3]!, ty = P[k * 6 + 4]!, tz = P[k * 6 + 5]!;
      const td = tx * ux + ty * uy + tz * uz; tx -= ux * td; ty -= uy * td; tz -= uz * td;
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const sx = ty * uz - tz * uy, sy = tz * ux - tx * uz, sz = tx * uy - ty * ux;
      const dx = (d.x - ux) * R, dy = (d.y - uy) * R, dz = (d.z - uz) * R;
      if (Math.abs(dx * tx + dy * ty + dz * tz) < FENCE_HALF + rad && Math.abs(dx * sx + dy * sy + dz * sz) < FENCE_THICK + rad) return true;
    }
    return false;
  }

  private rebuildPosts(hd: pc.Vec3): void {
    const R = this.R, F = this.fence;
    if (!F) return;   // модель ещё грузится — соберём, когда придёт (postDirty)
    const kx = Math.floor(hd.x * R / BUCKET), ky = Math.floor(hd.y * R / BUCKET), kz = Math.floor(hd.z * R / BUCKET);
    const near: number[] = [];
    const cosN = Math.cos(POST_NEAR / R);
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let c = -4; c <= 4; c++) {
      const l = this.buckets.get((kx + a) + ',' + (ky + b) + ',' + (kz + c));
      if (!l) continue;
      for (const k of l) {
        const d = this.posts[k * 6]! * hd.x + this.posts[k * 6 + 1]! * hd.y + this.posts[k * 6 + 2]! * hd.z;
        // Олег 07.10: гектары убраны — изгороди стоят только на границах владений
        if (d > cosN && !this.gateOffSet.has(k) && !sameDom(Math.floor(this.postPid[k]! / LAND_N), this.postPid[k]! % LAND_N)) near.push(k);
      }
    }
    this.nearPosts = near;   // Дрон 16.10: видимые изгороди — они же упор (fenceAt)
    if (!near.length) { const old = this.postMesh; this.postMesh = null; if (this.postEnt.render) this.postEnt.render.meshInstances = []; old?.destroy(); return; }
    // VB-CAP 25.11: в один меш — не больше postCap вершин (ближние изгороди первыми); упор fenceAt по-прежнему по всем near
    const fv = F.p.length / 3, fi = F.i.length;
    let draw = near;
    if (near.length * fv > this.postCap) {
      const dd = (k: number): number => this.posts[k * 6]! * hd.x + this.posts[k * 6 + 1]! * hd.y + this.posts[k * 6 + 2]! * hd.z;
      draw = near.slice().sort((p, q) => dd(q) - dd(p)).slice(0, Math.max(1, Math.floor(this.postCap / fv)));
    }
    try { this.buildPostMesh(draw, F, fv, fi); }
    catch (e) {   // VB-CAP 25.11: нет памяти под буфер — мир не роняем, оставляем прежние изгороди и уменьшаем потолок
      console.warn('[land] posts', e);
      this.postCap = Math.max(20000, Math.floor(this.postCap / 2));
    }
  }

  private buildPostMesh(near: number[], F: { p: Float32Array; n: Float32Array; uv: Float32Array; i: Uint32Array }, fv: number, fi: number): void {
    const R = this.R, nF = near.length;
    const P = new Float32Array(nF * fv * 3), N = new Float32Array(nF * fv * 3), U = new Float32Array(nF * fv * 2);
    const C = new Uint8Array(nF * fv * 4), I = new Uint32Array(nF * fi);
    for (let q = 0; q < nF; q++) {
      const k = near[q]!;
      const ux = this.posts[k * 6]!, uy = this.posts[k * 6 + 1]!, uz = this.posts[k * 6 + 2]!;
      // касательная вдоль границы (ось X модели), выровненная по поверхности; поперёк — ось Z модели
      let tx = this.posts[k * 6 + 3]!, ty = this.posts[k * 6 + 4]!, tz = this.posts[k * 6 + 5]!;
      const td = tx * ux + ty * uy + tz * uz; tx -= ux * td; ty -= uy * td; tz -= uz * td;
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const sx = ty * uz - tz * uy, sy = tz * ux - tx * uz, sz = tx * uy - ty * ux;
      const rh = relief.bakeH(ux, uy, uz), bx = ux * (R - 0.12 + rh), by = uy * (R - 0.12 + rh), bz = uz * (R - 0.12 + rh);   // Джарвис 20.10 (рельеф, fix1): изгородь на рельефе
      const pr = this.postPid[k]!, col = this.pairColor(Math.floor(pr / LAND_N), pr % LAND_N);
      // оттенок по владельцу: ничья — родной цвет дерева, моя — золотистая, чужая — красноватая
      const own = col[1] < 0.5 ? 2 : col[2] < 0.5 ? 1 : 0;
      const cr = 255, cg = own === 1 ? 205 : own === 2 ? 120 : 255, cb = own === 1 ? 95 : own === 2 ? 105 : 255;
      const v0 = q * fv;
      for (let v = 0; v < fv; v++) {
        const px = F.p[v * 3]! * FENCE_SC, py = F.p[v * 3 + 1]! * FENCE_SC, pz = F.p[v * 3 + 2]! * FENCE_SC;
        const o = (v0 + v) * 3;
        P[o] = bx + tx * px + ux * py + sx * pz; P[o + 1] = by + ty * px + uy * py + sy * pz; P[o + 2] = bz + tz * px + uz * py + sz * pz;
        const nx = F.n[v * 3]!, ny = F.n[v * 3 + 1]!, nz = F.n[v * 3 + 2]!;
        N[o] = tx * nx + ux * ny + sx * nz; N[o + 1] = ty * nx + uy * ny + sy * nz; N[o + 2] = tz * nx + uz * ny + sz * nz;
        const o2 = (v0 + v) * 2; U[o2] = F.uv[v * 2]!; U[o2 + 1] = F.uv[v * 2 + 1]!;
        const o4 = (v0 + v) * 4; C[o4] = cr; C[o4 + 1] = cg; C[o4 + 2] = cb; C[o4 + 3] = 255;
      }
      const i0 = q * fi;
      for (let j = 0; j < fi; j++) I[i0 + j] = F.i[j]! + v0;
    }
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    try {
      mesh.setPositions(P); mesh.setNormals(N); mesh.setUvs(0, U); mesh.setColors32(C); mesh.setIndices(I);
      mesh.update(pc.PRIMITIVE_TRIANGLES);
    } catch (e) { try { mesh.destroy(); } catch { /* пусто */ } throw e; }
    const old = this.postMesh;
    this.postMesh = mesh;
    const mi = new pc.MeshInstance(mesh, this.postMat);
    relief.baked(mi);   // Джарвис 20.10 (рельеф, fix1): уже поднята — шейдер не поднимает
    if (this.postEnt.render) this.postEnt.render.meshInstances = [mi];
    old?.destroy();
  }
}

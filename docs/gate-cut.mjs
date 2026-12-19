// Дрон 29.10 (12): ворота забора участка — вырезаны из моделей склада storage_N.glb (те же ворота, тот же размер).
// Выход gate_N.glb: метры, центр проёма в нуле, низ y=0, лицо наружу +Z.
import { NodeIO } from '/root/work/castle2/node_modules/@gltf-transform/core/dist/index.js';
import { ALL_EXTENSIONS } from '/root/work/castle2/node_modules/@gltf-transform/extensions/dist/index.js';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const M = '/root/projects/crownlands-world/client/public/assets/models';
const FIT = [[0, 2, 1, 4.35], [-0.15, 1.15, 1.6, 4.3], [0.42, 1.4, 2.2, 4.25], [0.36, 1.0, 2.3, 4.05], [-0.33, 1.55, 2.5, 3.95]];
const YS = [1.3, 1.2, 1.25, 1.6, 1.35], YAW = [0, 0, 0, 90, 0];
const MX = +(process.env.MX || 0.55), DZ = +(process.env.DZ || 0.7), OUT = process.env.OUT || M;
const k = 4.2 * 2 * 1.04;
for (let lv = 1; lv <= 5; lv++) {
  const doc = await io.read(`${M}/storage_${lv}.glb`);
  const p = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), I = p.getIndices();
  const [cx, w, , z0] = FIT[lv - 1], a = YAW[lv - 1] * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const n = P.getCount(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), v = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    P.getElement(i, v); let x = v[0] * k, y = v[1] * k * YS[lv - 1], z = v[2] * k;
    pos.set([x * ca + z * sa - cx, y, -x * sa + z * ca - z0], i * 3);
    N.getElement(i, v); x = v[0]; y = v[1] / YS[lv - 1]; z = v[2]; const l = Math.hypot(x, y, z) || 1;
    nor.set([(x * ca + z * sa) / l, y / l, (-x * sa + z * ca) / l], i * 3);
  }
  const hw = w / 2 + MX, keep = [], map = new Int32Array(n).fill(-1), src = [];
  for (let t = 0; t < I.getCount(); t += 3) {
    const ids = [I.getScalar(t), I.getScalar(t + 1), I.getScalar(t + 2)];
    if (ids.some((j) => Math.abs(pos[j * 3]) > hw || pos[j * 3 + 2] < -DZ)) continue;   // треугольник целиком в вырезе
    if (ids.every((j) => pos[j * 3 + 1] < 0.1)) continue;                            // без пола и подошвы
    if (lv <= 1 && ids.every((j) => pos[j * 3 + 1] < 0.6)) {   // 1 ур.: земля под колышками (пологие грани) — прочь
      const [a, b, c] = ids.map((j) => pos.subarray(j * 3, j * 3 + 3)), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      if (Math.abs(ny) > 0.6 * Math.hypot(nx, ny, nz)) continue;
    }
    if (lv <= 1) {   // и длинные лоскуты земли — у колышка грани узкие
      const xs = ids.map((j) => pos[j * 3]), zs = ids.map((j) => pos[j * 3 + 2]);
      if (Math.max(...xs) - Math.min(...xs) > 0.5 || Math.max(...zs) - Math.min(...zs) > 0.5) continue;
    }
    for (const j of ids) { if (map[j] < 0) { map[j] = src.length; src.push(j); } keep.push(map[j]); }
  }
  const m = src.length, np = new Float32Array(m * 3), nn = new Float32Array(m * 3), nu = new Float32Array(m * 2), uv = [0, 0];
  src.forEach((j, i) => { np.set(pos.subarray(j * 3, j * 3 + 3), i * 3); nn.set(nor.subarray(j * 3, j * 3 + 3), i * 3); U.getElement(j, uv); nu.set(uv, i * 2); });
  let y0 = 1e9; for (let i = 0; i < m; i++) y0 = Math.min(y0, np[i * 3 + 1]);
  for (let i = 0; i < m; i++) np[i * 3 + 1] -= y0 + 0.03;   // низ ворот — на землю (в складе они стоят на его подошве), чуть в землю
  P.setArray(np); N.setArray(nn); U.setArray(nu);
  I.setArray(m > 65535 ? new Uint32Array(keep) : new Uint16Array(keep));
  const mn = [1e9, 1e9, 1e9], mxv = [-1e9, -1e9, -1e9];
  for (let i = 0; i < m; i++) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], np[i * 3 + c]); mxv[c] = Math.max(mxv[c], np[i * 3 + c]); }
  await io.write(`${OUT}/gate_${lv}.glb`, doc);
  console.log(lv, 'verts', m, 'tris', keep.length / 3, 'min', mn.map((x) => x.toFixed(2)).join(' '), 'max', mxv.map((x) => x.toFixed(2)).join(' '));
}

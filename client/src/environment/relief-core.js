// Джарвис 19.10 (рельеф v1): общее чистое ядро рельефа для клиента и сервера.
// Копии байт в байт: client/src/environment/relief-core.js (типы — relief-core.d.ts) и mp-server/relief-core.mjs
// (mp-server/relief-core.test.mjs сверяет их суммы). Без зависимостей и без Math.sin/cos/acos/pow/exp —
// только + − × / sqrt, round и сравнения: результат одинаков бит в бит в V8 (Android) и JavaScriptCore (iOS).
// Данные: куб из 6 граней по M×M узлов (M = N + 1), высота узла — Int16 в долях 1/Q единицы мира.

export const RLF_MAGIC = 0x31464c52;            // 'RLF1'
export const RLF_HEAD = 64;                      // байт заголовка
export const K1 = 1.2732395447351628, K3 = 0.2732395447351628;   // s = a·(K1 − K3·a²) ≈ (4/π)·atan(a)
export const pf = (a) => a * (K1 - K3 * a * a);
/** Обратное к pf (Ньютон, только + − × /). */
export function pinv(s) { let a = s; for (let i = 0; i < 40; i++) { const f = a * (K1 - K3 * a * a) - s, df = K1 - 3 * K3 * a * a; a -= f / df; } return a; }
// Грани: [центр, ось u, ось v] — +X, −X, +Y, −Y, +Z, −Z
export const FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
// cos/sin углов i/32·2π (лучи формы квадрата, как sqShape в kingdom-world.ts) — числами, без тригонометрии
export const COS32 = [1, 0.9807852804032304, 0.9238795325112867, 0.8314696123025452, 0.7071067811865476, 0.5555702330196023, 0.38268343236508984, 0.19509032201612833, 0, -0.1950903220161282, -0.3826834323650897, -0.555570233019602, -0.7071067811865475, -0.8314696123025453, -0.9238795325112867, -0.9807852804032304, -1, -0.9807852804032304, -0.9238795325112868, -0.8314696123025455, -0.7071067811865477, -0.5555702330196022, -0.38268343236509034, -0.19509032201612866, 0, 0.1950903220161283, 0.38268343236509, 0.5555702330196018, 0.7071067811865474, 0.8314696123025452, 0.9238795325112865, 0.9807852804032303];
export const SIN32 = [0, 0.19509032201612825, 0.3826834323650898, 0.5555702330196022, 0.7071067811865475, 0.8314696123025452, 0.9238795325112867, 0.9807852804032304, 1, 0.9807852804032304, 0.9238795325112867, 0.8314696123025455, 0.7071067811865476, 0.5555702330196022, 0.3826834323650899, 0.1950903220161286, 0, -0.19509032201612836, -0.38268343236508967, -0.555570233019602, -0.7071067811865475, -0.8314696123025452, -0.9238795325112865, -0.9807852804032303, -1, -0.9807852804032304, -0.9238795325112866, -0.8314696123025455, -0.7071067811865477, -0.5555702330196022, -0.3826834323650904, -0.19509032201612872];

/** Заголовок файла relief-vN.bin (64 байта, little-endian). */
export function parseHeader(u8) {
  if (!u8 || u8.length < RLF_HEAD) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== RLF_MAGIC) return null;
  let sha = '';
  for (let i = 0; i < 32; i++) sha += (u8[24 + i] < 16 ? '0' : '') + u8[24 + i].toString(16);
  return { ver: dv.getUint16(4, true), n: dv.getUint16(6, true), q: dv.getUint16(8, true), flags: dv.getUint16(10, true), count: dv.getUint32(12, true), fnv: dv.getUint32(16, true), clen: dv.getUint32(20, true), sha };
}
/** Остатки предсказания (после inflate: младшие байты, затем старшие) → высоты Int16 (6·M·M). */
export function decodeResiduals(raw, n) {
  const M = n + 1, L = 6 * M * M;
  if (raw.length !== 2 * L) return null;
  const out = new Int16Array(L);
  for (let f = 0; f < 6; f++) for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const k = (f * M + j) * M + i;
    const r = ((raw[k] | (raw[L + k] << 8)) << 16) >> 16;
    const a = i ? out[k - 1] : 0, b = j ? out[k - M] : 0, c = i && j ? out[k - M - 1] : 0;
    out[k] = r + (i && j ? a + b - c : i ? a : j ? b : 0);
  }
  return out;
}
/** Высоты → остатки предсказания (для запекания; обратное к decodeResiduals). */
export function encodeResiduals(hs, n) {
  const M = n + 1, L = 6 * M * M, out = new Uint8Array(2 * L);
  for (let f = 0; f < 6; f++) for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const k = (f * M + j) * M + i;
    const a = i ? hs[k - 1] : 0, b = j ? hs[k - M] : 0, c = i && j ? hs[k - M - 1] : 0;
    const v = (hs[k] - (i && j ? a + b - c : i ? a : j ? b : 0)) & 0xffff;
    out[k] = v & 255; out[L + k] = v >> 8;
  }
  return out;
}
/** FNV-1a 32 по байтам Int16 (little-endian) — быстрая сверка данных без crypto. */
export function fnv1a(hs) {
  let h = 0x811c9dc5;
  for (let i = 0; i < hs.length; i++) {
    const v = hs[i] & 0xffff;
    h ^= v & 255; h = Math.imul(h, 16777619);
    h ^= v >> 8; h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/** Направление (любой длины) → грань и непрерывные координаты узлов gx, gy ∈ [0, n]. out = [f, gx, gy]. */
export function faceCoords(x, y, z, n, out) {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, az = z < 0 ? -z : z;
  let f, a, b;
  if (ax >= ay && ax >= az) { if (x > 0) { f = 0; a = -z / ax; b = y / ax; } else { f = 1; a = z / ax; b = y / ax; } }
  else if (ay >= az) { if (y > 0) { f = 2; a = x / ay; b = -z / ay; } else { f = 3; a = x / ay; b = z / ay; } }
  else if (z > 0) { f = 4; a = x / az; b = y / az; } else { f = 5; a = -x / az; b = y / az; }
  out[0] = f; out[1] = (pf(a) + 1) * 0.5 * n; out[2] = (pf(b) + 1) * 0.5 * n;
  return out;
}
const FC = [0, 0, 0];
/** Высота (ед. мира) по массиву узлов: треугольник ячейки с диагональю (i,j)–(i+1,j+1), как у ближнего лоскута. */
export function sampleH(hs, n, q, x, y, z) {
  faceCoords(x, y, z, n, FC);
  const M = n + 1, f = FC[0];
  let i = Math.floor(FC[1]), j = Math.floor(FC[2]);
  if (i < 0) i = 0; else if (i > n - 1) i = n - 1;
  if (j < 0) j = 0; else if (j > n - 1) j = n - 1;
  let fx = FC[1] - i, fy = FC[2] - j;
  if (fx < 0) fx = 0; else if (fx > 1) fx = 1;
  if (fy < 0) fy = 0; else if (fy > 1) fy = 1;
  const k = (f * M + j) * M + i;
  const h00 = hs[k], h11 = hs[k + M + 1];
  const h = fx >= fy ? h00 + (hs[k + 1] - h00) * fx + (h11 - hs[k + 1]) * fy : h00 + (hs[k + M] - h00) * fy + (h11 - hs[k + M]) * fx;
  return h / q;
}
/** Единичное направление узла (i, j) грани f; PA — таблица pinv(−1 + 2i/n). out = [x, y, z]. */
export function nodeDir(f, i, j, PA, out) {
  const F = FACES[f], c = F[0], u = F[1], v = F[2], a = PA[i], b = PA[j];
  const x = c[0] + a * u[0] + b * v[0], y = c[1] + a * u[1] + b * v[1], z = c[2] + a * u[2] + b * v[2];
  const l = Math.sqrt(x * x + y * y + z * z);
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return out;
}
export function pinvTable(n) { const PA = new Float64Array(n + 1); for (let i = 0; i <= n; i++) PA[i] = pinv(-1 + (2 * i) / n); return PA; }
/** Касательный базис в точке c (как tangentBasis в kingdom-world.ts): [t1x, t1y, t1z, t2x, t2y, t2z]. */
export function basis(cx, cy, cz) {
  let x = -cx * cy, y = 1 - cy * cy, z = -cz * cy;
  if (x * x + y * y + z * z < 1e-4) { x = 1 - cx * cx; y = -cy * cx; z = -cz * cx; }
  let l = Math.sqrt(x * x + y * y + z * z); x /= l; y /= l; z /= l;
  let ux = cy * z - cz * y, uy = cz * x - cx * z, uz = cx * y - cy * x;
  l = Math.sqrt(ux * ux + uy * uy + uz * uz); ux /= l; uy /= l; uz /= l;
  return [x, y, z, ux, uy, uz];
}
/** Точка на расстоянии r (ед.) от c по лучу k из 32 (хордой: c + t·r/R, нормировано). out = [x, y, z]. */
export function rayPoint(c, B, k, r, R, out) {
  const co = COS32[k & 31], si = SIN32[k & 31], e = r / R;
  const x = c[0] + (B[0] * co + B[3] * si) * e, y = c[1] + (B[1] * co + B[4] * si) * e, z = c[2] + (B[2] * co + B[5] * si) * e;
  const l = Math.sqrt(x * x + y * y + z * z);
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return out;
}
/** Перепад высот под квадратом (ед.): центр, 16 точек границы формы f (лучи 0, 2, …, 30) и 8 точек полурадиуса. */
export function spread(hs, n, q, R, c, f) {
  const B = basis(c[0], c[1], c[2]), P = [0, 0, 0];
  let lo = sampleH(hs, n, q, c[0], c[1], c[2]), hi = lo;
  for (let k = 0; k < 32; k += 2) {
    const r = f && f.length === 32 ? f[k] : 50;
    rayPoint(c, B, k, r, R, P); let h = sampleH(hs, n, q, P[0], P[1], P[2]);
    if (h < lo) lo = h; if (h > hi) hi = h;
    if ((k & 3) === 0) { rayPoint(c, B, k, r * 0.5, R, P); h = sampleH(hs, n, q, P[0], P[1], P[2]); if (h < lo) lo = h; if (h > hi) hi = h; }
  }
  return hi - lo;
}
/** Сглаживание 0..1 (smoothstep без степеней). */
export const sstep = (a, b, x) => { const t = (x - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };
/** Координаты узлов точки (x,y,z) на заданной грани f (даже если точка за её краем — зажато к ребру). false — точка не в полушарии грани. */
export function faceProj(f, x, y, z, n, out) {
  const F = FACES[f], c = F[0], u = F[1], v = F[2];
  const cd = c[0] * x + c[1] * y + c[2] * z; if (cd <= 0.05) return false;
  let a = (u[0] * x + u[1] * y + u[2] * z) / cd, b = (v[0] * x + v[1] * y + v[2] * z) / cd;
  if (a < -1) a = -1; else if (a > 1) a = 1;
  if (b < -1) b = -1; else if (b > 1) b = 1;
  out[0] = (pf(a) + 1) * 0.5 * n; out[1] = (pf(b) + 1) * 0.5 * n;
  return true;
}
/** Узлы всех граней в круге (c, reach ед.): коробки [f, i0, j0, i1, j1] по проекциям центра и 16 точек окружности. */
export function circleBoxes(c, reach, n, R) {
  const B = basis(c[0], c[1], c[2]), pts = [[c[0], c[1], c[2]]], D = [0, 0, 0], FCc = [0, 0, 0], P2 = [0, 0];
  for (let k = 0; k < 32; k += 2) { rayPoint(c, B, k, reach * 1.05 + 2, R, D); pts.push([D[0], D[1], D[2]]); }
  const faces = new Set();
  for (const p of pts) faces.add(faceCoords(p[0], p[1], p[2], n, FCc)[0]);
  const out = [];
  for (const f of faces) {
    let a0 = 1e9, b0 = 1e9, a1 = -1e9, b1 = -1e9;
    for (const p of pts) { if (!faceProj(f, p[0], p[1], p[2], n, P2)) continue; if (P2[0] < a0) a0 = P2[0]; if (P2[1] < b0) b0 = P2[1]; if (P2[0] > a1) a1 = P2[0]; if (P2[1] > b1) b1 = P2[1]; }
    if (a0 > a1) continue;
    let i0 = Math.floor(a0) - 1, j0 = Math.floor(b0) - 1, i1 = Math.ceil(a1) + 1, j1 = Math.ceil(b1) + 1;
    if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0; if (i1 > n) i1 = n; if (j1 > n) j1 = n;
    out.push([f, i0, j0, i1, j1]);
  }
  return out;
}
/**
 * Радиус гибкой формы квадрата f (32 луча, базис basis(c), как sqShapeR в kingdom-world.ts) в сторону точки d —
 * без тригонометрии: ближайший луч по проекции, доля сектора — по синусу угла (отличие от линейной по углу < 0,3 %).
 */
export function shapeR(f, B, c, d) {
  const px = d[0] - c[0], py = d[1] - c[1], pz = d[2] - c[2];
  const u = px * B[0] + py * B[1] + pz * B[2], v = px * B[3] + py * B[4] + pz * B[5], l = Math.sqrt(u * u + v * v);
  if (!(l > 0)) return f[0];
  let k = 0, best = -Infinity;
  for (let i = 0; i < 32; i++) { const p = u * COS32[i] + v * SIN32[i]; if (p > best) { best = p; k = i; } }
  const s = (COS32[k] * v - SIN32[k] * u) / l, S1 = SIN32[1];
  if (s >= 0) { let t = s / S1; if (t > 1) t = 1; return f[k] * (1 - t) + f[(k + 1) & 31] * t; }
  let t = 1 + s / S1; if (t < 0) t = 0;
  return f[(k + 31) & 31] * (1 - t) + f[k] * t;
}
/**
 * Террасы: ровные площадки на высоте hT под квадратами и постройками. T — [{ c: [x,y,z], f?: 32 радиуса формы, r0, add, core?, w, hT }],
 * порядок — по ключу. Ровная часть — форма квадрата (или круг r0 — габарит постройки) + add, у узлов — ещё pad (запас в полторы
 * ячейки, чтобы треугольники над формой были ровными). Спорный узел ровной части (Джарвис 20.10, fix1): сначала той террасе,
 * в чьём ядре (форма/габарит + core) он лежит, затем — к чьему краю ближе; дальше — переход шириной w (smoothstep):
 * h = h·(1 − K) + hT·K, K — наибольший вес, hT — среднее перекрывающихся переходов с весами k⁴. Расстояния — хордой (sqrt),
 * без тригонометрии — одинаково на всех устройствах. base, out — Int16Array одинаковой длины.
 */
/** Джарвис 19.10: высота (×q, целое) на сетке half-float атласа R16F — выше 2048 шаг 2, выше 4096 — 4, выше 8192 — 8. */
export function snapHalf(v) { const a = v < 0 ? -v : v; const st = a < 2048 ? 1 : a < 4096 ? 2 : a < 8192 ? 4 : 8; return st === 1 ? v : Math.round(v / st) * st; }
/** Джарвис 20.10 (fix1): полный охват террасы (ед.): наибольший радиус формы + add + pad + переход. */
export function terraceReach(t, pad) {
  let rMax = t.r0; if (t.f && t.f.length === 32) for (const v of t.f) if (v > rMax) rMax = v;
  return rMax + t.add + pad + t.w;
}
/**
 * Джарвис 20.10 (рельеф, fix1, П1): вклад одной террасы в узлы (touched: узел → запись). mark — только отмеченные узлы (или null).
 * Ровная часть: спорный узел достаётся сначала террасе, в чьём «ядре» он лежит (форма/габарит + core, по умолчанию 2 ед.),
 * затем — той, к чьему краю он ближе. Переход: вес k = 1 − smoothstep; высота перехода — среднее hT террас с весами k⁴
 * (непрерывно там, где переходы соседних террас перекрываются — без ступеньки на стыке).
 * Запись: [приоритет ровной части (9 — не ровная), край, hT, наибольший k, Σk⁴, Σk⁴·hT].
 */
export function terraceTouch(t, n, R, PA, pad, touched, mark) {
  const M = n + 1, D = [0, 0, 0];
  const fr = t.f && t.f.length === 32 ? t.f : null, B = fr ? basis(t.c[0], t.c[1], t.c[2]) : null;
  const reach = terraceReach(t, pad), cx = t.c[0], cy = t.c[1], cz = t.c[2], core = t.core != null ? t.core : 2;
  for (const [f, i0, j0, i1, j1] of circleBoxes(t.c, reach, n, R)) {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const idx = (f * M + j) * M + i;
      if (mark && !mark[idx]) continue;
      nodeDir(f, i, j, PA, D);
      const dx = D[0] - cx, dy = D[1] - cy, dz = D[2] - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) * R;
      if (d >= reach) continue;
      const rS = fr ? shapeR(fr, B, t.c, D) : t.r0, rfa = rS + t.add + pad;
      if (d >= rfa + t.w) continue;
      let r = touched.get(idx);
      if (!r) { r = [9, Infinity, 0, 0, 0, 0]; touched.set(idx, r); }
      if (d <= rfa) { const p = d <= rS + core ? 0 : 1, e = d - rS; if (p < r[0] || (p === r[0] && e < r[1])) { r[0] = p; r[1] = e; r[2] = t.hT; } }
      else { const k = 1 - sstep(0, 1, (d - rfa) / t.w), k2 = k * k, k4 = k2 * k2; if (k > r[3]) r[3] = k; r[4] += k4; r[5] += k4 * t.hT; }
    }
  }
}
/** Запись узлов: list — узлы, которые сначала вернуть к base (или null); затем узлы touched. Возвращает число узлов ≠ base. */
export function terraceCommit(base, out, q, touched, list) {
  if (list) for (const idx of list) out[idx] = base[idx];
  let changed = 0;
  for (const [idx, r] of touched) {
    const h0 = base[idx];
    let v;
    if (r[0] < 9) v = Math.round(r[2] * q);
    else if (r[4] > 0) v = Math.round(h0 * (1 - r[3]) + Math.round((r[5] / r[4]) * q) * r[3]);
    else v = h0;
    const vs = snapHalf(v);   // Джарвис 19.10: как в атласе R16F
    out[idx] = vs;
    if (vs !== h0) changed++;
  }
  return changed;
}
/** Отметить узлы в кругах circles ([x, y, z, радиус ед.]) в mark (Uint8Array на все узлы); list — их номера. */
export function terraceMark(n, R, PA, circles, mark, list) {
  const M = n + 1, D = [0, 0, 0];
  for (const c of circles) {
    for (const [f, i0, j0, i1, j1] of circleBoxes(c, c[3], n, R)) {
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const idx = (f * M + j) * M + i; if (mark[idx]) continue;
        nodeDir(f, i, j, PA, D);
        const dx = D[0] - c[0], dy = D[1] - c[1], dz = D[2] - c[2];
        if (Math.sqrt(dx * dx + dy * dy + dz * dz) * R > c[3]) continue;
        mark[idx] = 1; list.push(idx);
      }
    }
  }
  return list;
}
/** Задевает ли терраса t хоть один круг (по хорде, как узлы). */
export function terraceHits(t, pad, R, circles) {
  const rt = terraceReach(t, pad);
  for (const c of circles) { const dx = t.c[0] - c[0], dy = t.c[1] - c[1], dz = t.c[2] - c[2]; if (Math.sqrt(dx * dx + dy * dy + dz * dz) * R < rt + c[3]) return true; }
  return false;
}
/**
 * Все террасы на всех узлах: out = base + террасы (порядок T — по ключу). Возвращает число изменённых узлов.
 * Значение узла зависит только от base и от покрывающих его террас (в порядке T) — поэтому пересчёт части узлов
 * (applyTerracesDirty) даёт бит в бит то же, что полный пересчёт.
 */
export function applyTerraces(base, out, n, q, R, T, PA, pad) {
  out.set(base);
  const touched = new Map();
  for (const t of T) terraceTouch(t, n, R, PA, pad, touched, null);
  return terraceCommit(base, out, q, touched, null);
}
/** Джарвис 20.10 (fix1, С2): пересчёт только узлов в кругах circles (старые и новые охваты изменённых террас); mark — рабочий Uint8Array. */
export function applyTerracesDirty(base, out, n, q, R, T, PA, pad, circles, mark) {
  const list = terraceMark(n, R, PA, circles, mark, []);
  const touched = new Map();
  for (const t of T) if (terraceHits(t, pad, R, circles)) terraceTouch(t, n, R, PA, pad, touched, mark);
  terraceCommit(base, out, q, touched, list);
  for (const idx of list) mark[idx] = 0;
  return list.length;
}

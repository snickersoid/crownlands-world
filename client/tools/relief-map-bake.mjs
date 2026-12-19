#!/usr/bin/env node
// Джарвис 20.10 (карта рельефа): подложка карты мира по образцу схем Олега (вид сверху, тень рельефа, цвет по высоте,
// вода с глубиной, красным круче 34° — не пройти, оранжевым 19–34° — медленно) + точки подписей вершин/перевалов.
//   node client/tools/relief-map-bake.mjs  → /tmp/relief-map.rgba (RGBA, равнопромежуточная В ОСЯХ КАРТЫ: север = -SUN_AXIS)
//   python3 → public/assets/relief/relief-map-v1-<sha10>.webp; src/environment/relief-map-meta.ts (url, размер, ось, подписи)
// Высоты — те же, что в игре (assets/relief/relief-v1-*.bin), суша/вода — тот же oceanScore, что в relief-bake.mjs (срез текста).
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as RC from '../src/environment/relief-core.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CL = path.resolve(HERE, '..');
const ENV = CL + '/src/environment';
const W = +(process.env.RM_W || 4096), H = W / 2;
const PLANET_R = 2400, R = PLANET_R;
// высоты из того же файла, что грузит игра
const metaSrc = fs.readFileSync(ENV + '/relief-meta.ts', 'utf8');
const META = JSON.parse(metaSrc.slice(metaSrc.indexOf('= {') + 2, metaSrc.lastIndexOf('}') + 1));
const u8 = new Uint8Array(fs.readFileSync(CL + '/public/' + META.url));
const hd = RC.parseHeader(u8);
const raw = new Uint8Array(zlib.inflateRawSync(u8.subarray(RC.RLF_HEAD, RC.RLF_HEAD + hd.clen)));
const hs = RC.decodeResiduals(raw, hd.n);
if (!hs || RC.fnv1a(hs) !== META.fnv) throw new Error('relief fnv');
const Hd = (d) => RC.sampleH(hs, hd.n, hd.q, d[0], d[1], d[2]);
// oceanScore и прочее — срез relief-bake.mjs (одна правда о береге)
const bake = fs.readFileSync(HERE + '/relief-bake.mjs', 'utf8');
const cut = (a, b) => { const i = bake.indexOf(a), j = bake.indexOf(b, i); if (i < 0 || j < 0) throw new Error('cut ' + a); return bake.slice(i, j); };
const geoSrc = fs.readFileSync(ENV + '/land-geo.ts', 'utf8');
const GEO = JSON.parse(geoSrc.slice(geoSrc.indexOf('= {') + 2, geoSrc.lastIndexOf('};') + 1));
const lib = new Function('PLANET_R', 'R', 'OCEAN_BELT', 'ISLE_R', 'ISLE_MOAT', 'PLATE_R', 'PLANET_PLATES', 'GEO',
  cut('// ── векторы ──', 'function contOf(') + cut('const ANCH = {', 'const DEP') + cut('function tangentAt', '\n') + '\n' +
  'const massifs = [' + cut('massifs: [', '\n  ],').slice('massifs: ['.length) + '];\n' +
  'return { oceanScore, ANCH, massifs, tangentAt, norm, add, mul, dot };')(PLANET_R, R, 240, 150, 100, 30, 10, GEO);
const { oceanScore, ANCH, massifs, tangentAt, norm, add, mul, dot } = lib;
// оси карты (как HoloMap: aN = -SUN_AXIS, aX = aN×RIGHT, aY = aN×aX)
const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const aN = norm([0, 0.866, -0.5]), aX = norm(cr(aN, Math.abs(aN[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), aY = norm(cr(aN, aX));
const dirAt = (lon, lat) => { const cl = Math.cos(lat), sl = Math.sin(lat), c = Math.cos(lon), s = Math.sin(lon); return [aX[0] * c * cl + aY[0] * s * cl + aN[0] * sl, aX[1] * c * cl + aY[1] * s * cl + aN[1] * sl, aX[2] * c * cl + aY[2] * s * cl + aN[2] * sl]; };
const t0 = Date.now();
const Hg = new Float32Array(W * H), Sg = new Float32Array(W * H);
for (let y = 0; y < H; y++) {
  const lat = Math.PI / 2 - (y + 0.5) / H * Math.PI;
  for (let x = 0; x < W; x++) {
    const d = dirAt((x + 0.5) / W * Math.PI * 2 - Math.PI, lat);
    const s = oceanScore(d), k = y * W + x;
    Sg[k] = s; Hg[k] = s < 0 ? 0 : Hd(d);
  }
}
// цвет по высоте: зелёные низины → жёлто-охристые возвышенности → бурые горы → светлые вершины
const STOPS = [[0, [104, 156, 82]], [18, [132, 170, 92]], [45, [184, 186, 108]], [90, [210, 178, 104]], [160, [196, 146, 88]], [260, [164, 118, 84]], [380, [150, 136, 126]], [520, [236, 234, 230]]];
const hyp = (h) => { if (h <= STOPS[0][0]) return STOPS[0][1]; for (let i = 1; i < STOPS.length; i++) if (h <= STOPS[i][0]) { const [h0, c0] = STOPS[i - 1], [h1, c1] = STOPS[i]; const t = (h - h0) / (h1 - h0); return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t]; } return STOPS[STOPS.length - 1][1]; };
const sst = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const out = Buffer.alloc(W * H * 4);
const dy = Math.PI * R / H, EZ = 3.6, L = [-0.5, 0.5, 0.7071];   // свет с северо-запада, 45°
const T34 = Math.tan(34 * Math.PI / 180), T19 = Math.tan(19 * Math.PI / 180);
for (let y = 0; y < H; y++) {
  const lat = Math.PI / 2 - (y + 0.5) / H * Math.PI, dx = 2 * Math.PI * R * Math.max(0.03, Math.cos(lat)) / W;
  const yu = Math.max(0, y - 1), yd = Math.min(H - 1, y + 1);
  for (let x = 0; x < W; x++) {
    const k = y * W + x, o = k * 4, s = Sg[k];
    let c;
    if (s < 0) {
      const t = sst(0, 380, -s);
      c = [118 + (26 - 118) * t, 184 + (70 - 184) * t, 204 + (120 - 204) * t];
      out[o + 3] = 250;   // вода: альфа 250 (суша 255) — маска берега для карты
    } else {
      const xl = (x + W - 1) % W, xr = (x + 1) % W;
      const gx = (Hg[y * W + xr] - Hg[y * W + xl]) / (2 * dx), gy = (Hg[yu * W + x] - Hg[yd * W + x]) / ((yd - yu) * dy);
      const nx = -gx * EZ, ny = -gy * EZ, nl = Math.sqrt(nx * nx + ny * ny + 1);
      const sh = Math.max(0, (nx * L[0] + ny * L[1] + L[2]) / nl) / 0.7071;
      c = hyp(Hg[k]);
      const g = Math.sqrt(gx * gx + gy * gy);
      if (g > T34) c = [c[0] + (226 - c[0]) * 0.72, c[1] + (44 - c[1]) * 0.72, c[2] + (34 - c[2]) * 0.72];
      else if (g > T19) c = [c[0] + (244 - c[0]) * 0.5, c[1] + (146 - c[1]) * 0.5, c[2] + (44 - c[2]) * 0.5];
      const f = Math.min(1.25, 0.34 + 0.68 * sh);
      c = [c[0] * f, c[1] * f, c[2] * f];
      if (s < 6) c = [c[0] * 0.8 + 50, c[1] * 0.8 + 44, c[2] * 0.8 + 30];   // кромка песка у воды
      out[o + 3] = 255;
    }
    out[o] = Math.max(0, Math.min(255, c[0])); out[o + 1] = Math.max(0, Math.min(255, c[1])); out[o + 2] = Math.max(0, Math.min(255, c[2]));
  }
}
fs.writeFileSync('/tmp/relief-map.rgba', out);
// подписи: вершины (локальный максимум рядом с задуманной точкой), перевалы, ущелья, высокие горы
const hiAt = (c, rad) => { let best = c, bh = Hd(c); const e1 = norm(cr(c, Math.abs(c[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), e2 = cr(c, e1); for (let a = -rad; a <= rad; a += 8) for (let b = -rad; b <= rad; b += 8) { if (a * a + b * b > rad * rad) continue; const d = norm(add(c, add(mul(e1, a / R), mul(e2, b / R)))); const h = Hd(d); if (h > bh) { bh = h; best = d; } } return [best, bh]; };
const labels = [];
const r4 = (v) => v.map((q) => +q.toFixed(5));
for (const dm of GEO.domains) {
  const a = ANCH[dm.name]; if (!a) continue;
  const c = norm(dm.c);
  if (a.kind === 'peak') { const [d, h] = hiAt(c, Math.min(160, a.r * 0.5)); labels.push({ name: dm.name, kind: 'peak', d: r4(d), h: Math.round(h), dom: dm.id }); }
  else labels.push({ name: dm.name, kind: a.kind === 'saddle' ? 'pass' : 'gorge', d: r4(c), h: Math.round(Hd(c)), dom: dm.id });
}
for (const m of massifs) {
  const o = m.org === 'center' ? norm(GEO.centers[m.reg]) : norm(GEO.domains.find((g) => g.dep && g.region === m.reg).c);
  const t = tangentAt(o, m.az * Math.PI / 180), ang = m.rho / R;
  const [d, h] = hiAt(norm(add(mul(o, Math.cos(ang)), mul(t, Math.sin(ang)))), 260);
  labels.push({ name: m.name, kind: 'peak', d: r4(d), h: Math.round(h), dom: -1 });
}
fs.writeFileSync('/tmp/relief-map.json', JSON.stringify({ W, H, aN: r4(aN), labels }));
console.log('bake', W + 'x' + H, (Date.now() - t0) + ' ms', 'labels', labels.length, labels.map((l) => l.name + ':' + l.h).join(', '));

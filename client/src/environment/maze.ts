// Олег 21.10 (2): Лабиринт из живой изгороди и мокрицы.
// • Северный мыс Могильника (гектар 64) — просто Могильник: стены с Печатью и каменного Лабиринта нет, остались только
//   мокрицы — ползают под землёй (над ними вспученная земля), чуют лорда, подкапываются и вылезают; не успел отбежать —
//   клешни снимают 25% жизни. Вылезшую можно бить, потом она снова уходит под землю.
// • Лабиринт — весь соседний гектар 85 (MAZE_PID, land-parcels.ts) по его контуру: гектар обнесён сплошным забором, как
//   Могильник, попасть — паромом (причал «Лабиринт», ferry.ts). Стены — стриженые кусты выше лорда, кривые и скруглённые:
//   ходы ветвятся из центра наружу, как корни. В центре — большой круг: там стоит Царица мокриц у постамента с Боевым
//   посохом, у каждого выхода из круга стоит мокрица-страж. В дальних коридорах мокрицы ходят под землёй и вылезают.
//   Внутри Лабиринта камера не дальше 5 м от лорда (kingdom-world.ts, mzCam). Раскладка одинаковая у всех (свой seed).
// Геометрия — в плоскостях у точек O (мыс) и S (семя гектара 85): оси E — восток, N — север, ед. = м шара.
import * as pc from 'playcanvas';
import { viewArc } from './scout-view';   // Олег 22.10: мобы видны и у воробья-разведчика
import { Q_LEVEL } from './quality';
import { t } from '../i18n';
import { mobName } from '../mob-name';   // MOB-NAME
import { mobCrown } from '../mob-reward';
import type { MorakHost } from './moraks';
import { AnkRig } from '../entities/ankheg-rig';
import { AnkSnd, type AnkSound } from '../audio/ank-snd';

// ══ Параметры (крутить здесь) ══
export const MAZE_ON: boolean = true;
const R_PLANET = 2400;
const V = (a: number[]): pc.Vec3 => new pc.Vec3(a[0], a[1], a[2]).normalize();
interface Plane { O: pc.Vec3; E: pc.Vec3; N: pc.Vec3 }
const plane = (O: pc.Vec3): Plane => { const E = new pc.Vec3().cross(pc.Vec3.UP, O).normalize(); return { O, E, N: new pc.Vec3().cross(O, E) }; };
// мыс Могильника — Земли мокриц
const CAPE = plane(V([-0.708716463158987, 0.6755902076156602, 0.20322117562214173]));
const CAPE_COS = Math.cos(520 / R_PLANET);    // мокрицы мыса — не дальше 520 ед. от O
const CAPE_Y = -140;                          // южнее этой линии (бывшая стена) мокрицы не ходят — там Могильник
// Лабиринт (гектар 85)
const MAZE_PID = 85;
const MZ = plane(V([-0.8552, 0.4925, 0.16147]));   // семя гектара 85
const MZ_COS = Math.cos(520 / R_PLANET);      // хозяйство Лабиринта считается, когда лорд ближе 520 ед. от семени
const G = 44, CELL = 16, GX0 = -G * CELL / 2;  // сетка клеток (±352 м — с запасом на весь гектар), клетка 16 м
const JIT = 0.27;                             // узлы сетки сдвинуты на ±27% клетки — коридоры кривые, шириной ~9–13 м
const MW = 2.3, MH = 4.0;                     // толщина и высота кустов
const LAND_MIN = 9;                           // клетка Лабиринта — суша гектара глубже этого (у воды и у забора — нет)
const GLADE_R = 30, EXITS = 5;                // большой круг в центре и сколько из него выходов
const MINE_CLEAR = 26;                        // поляна без кустов вокруг шахты Люминов
const PIER_D = V([-0.797175, 0.601883, 0.047417]), PIER_F = V([0.383015, 0.564872, -0.730903]);   // причал «Лабиринт» (ferry.ts)
const PIER_LAND = PIER_D.clone().sub(PIER_F.clone().sub(PIER_D.clone().mulScalar(PIER_F.dot(PIER_D))).normalize().mulScalar(30 / R_PLANET)).normalize();
const PIER_FREE = 44;                         // у высадки с парома кустов нет
const TILE = 96, TILE_SHOW = 230;             // кусты строятся кусками TILE×TILE, видны ближе TILE_SHOW
const SEG_STEP = 2;                           // шаг сечений куста вдоль стены, м
export const MAZE_STAFF = 'staff2';           // Боевой посох (модель Посоха Мага)
const STAFF_URL = 'assets/models/staff_mage.glb', STAFF_R = 2.4;
const HEDGE_TEX = 'assets/textures/hedge/hedge.webp', HEDGE_TEX2 = 'assets/textures/hedge/hedge2.webp';
const SOIL_TEX = 'assets/textures/hedge/soil.webp', CLOD_TEX = 'assets/textures/hedge/clods.webp';
const STONE_TEX = 'assets/textures/house/stone.webp';
const KEY = 'surv:kw-maze';                   // { s: взял посох, w: перо высоты воробья } — синхронизируется с профилем
const FEATHER_P = 0.5, FEATHER_QUEEN = 0.5;   // Олег 26.10: шанс (с первых мокриц у входа — 50%, Олег 26.10 (2)) Пера высоты с мокрицы Лабиринта (с Царицы — выше), на мысу не падает
// Мокрицы
const ANK_URL = 'assets/models/ankheg.glb';
const ANK_SC = 3.0, ANK_FOOT = 0.19, ANK_H1 = 4.6 / 3.0;   // модель 1.7 м → ×3 ≈ 5 м; лапы срезаны на 0.19; высота на единицу масштаба
const CAPE_N = 30, CAPE_GAP = 17, MZ_N = 18;  // мокриц на мысу и подземных в Лабиринте
interface Kind { sc: number; lvl: number; hp: number; atk: number; def: number; sense: number; leash: number; respawn: number }
type KindId = 'ank' | 'guard' | 'queen';
const KINDS: Record<KindId, Kind> = {
  ank: { sc: 3.0, lvl: 32, hp: 5000, atk: 70, def: 70, sense: 24, leash: 70, respawn: 15 * 60 },
  guard: { sc: 3.0, lvl: 34, hp: 6500, atk: 80, def: 75, sense: 15, leash: 16, respawn: 15 * 60 },   // стоит у выхода из круга
  queen: { sc: 4.4, lvl: 40, hp: 22000, atk: 115, def: 90, sense: 26, leash: GLADE_R - 5, respawn: 15 * 60 },   // Дрон 08.11: все монстры материков — 15 мин (было 30)   // стоит в круге на виду
};
const ANK_PCT = 0.25;                          // вылезла рядом — минус четверть полного запаса жизни
const LOSE = 40;
const ROAM = 1.6, BURROW = 6.6, WALK = 3.2;   // под землёй: бродит / подкапывается; страж возвращается на пост
const RISE_T = 0.95;
const SURF_T = 8, SWING = 1.5, DIVE_T = 0.8, CD_T = 3;
const CHASE = 6.2, HEAR_R = 55;               // наверху бегает за лордом (лорд бегом 8.5 — оторваться можно)
const SEP_UNDER = 6;                          // Олег 21.10 (2): мокрицы не сливаются — под землёй бугры не ближе 6 м,
const SEP_K = 1.15;                           //   наверху — не ближе суммы радиусов ×1.15
const SHOW_R = [90, 110, 130, 160][Q_LEVEL] ?? 110, ACT_R = 260;
const POOL = [4, 5, 6, 8][Q_LEVEL] ?? 5;
const TRAIL_N = 48, TRAIL_STEP = 1.6, TRAIL_LIFE = 6;
const BURST_N = 14;                           // комья земли, что разлетаются, когда мокрица вылезает

const pxy = (P: Plane, d: pc.Vec3): [number, number] => [d.dot(P.E) * R_PLANET, d.dot(P.N) * R_PLANET];
const pat = (P: Plane, x: number, y: number): pc.Vec3 => P.O.clone().add(P.E.clone().mulScalar(x / R_PLANET)).add(P.N.clone().mulScalar(y / R_PLANET)).normalize();
const nearCape = (d: pc.Vec3): boolean => d.dot(CAPE.O) > CAPE_COS;
const nearMz = (d: pc.Vec3): boolean => d.dot(MZ.O) > MZ_COS;
/** Локальные координаты точки на мысу (м от O по E и N). */
export function mazeXY(d: pc.Vec3): [number, number] { return pxy(CAPE, d); }
/** Земли мокриц на мысу Могильника (севернее бывшей стены): pad — запас. Суша/Могильник проверяет вызывающий. */
export function mazeRegion(d: pc.Vec3, pad = 0): boolean { return MAZE_ON && nearCape(d) && pxy(CAPE, d)[1] > CAPE_Y - pad; }

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let q = Math.imul(s ^ (s >>> 15), 1 | s); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
}
const hash01 = (i: number, j: number, k: number): number => { const r = rng((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)); r(); return r(); };
/** Плавный «шум» от точки плоскости — кусты пушатся одинаково на стыках кусков. */
const bush = (x: number, y: number, z: number): number =>
  Math.sin(x * 1.7 + z * 2.3) * Math.cos(y * 1.9 - z * 1.3) * 0.55 + Math.sin(x * 4.1 - y * 3.7 + z * 3.3) * 0.3 + Math.sin(x * 9.3 + y * 8.1 - z * 7.7) * 0.15;

// ── раскладка Лабиринта (считается один раз, когда лорд впервые рядом) ──
interface Layout {
  mask: Uint8Array;                 // клетка — часть Лабиринта (дошли поиском от круга)
  glade: Uint8Array;                // клетка — большой круг
  clear: Uint8Array;                // клетка — поляна у шахты Люминов (без кустов)
  gc: [number, number];             // центр круга
  door: [number, number]; doorCell: number;   // вход с берега (к причалу)
  exits: { x: number; y: number; ox: number; oy: number }[];   // выходы из круга: точка и направление наружу
  cellC: Float32Array;              // центры клеток
  chains: { p: number[]; cap0: boolean; cap1: boolean }[];     // кусты — сглаженные ломаные (x, y, x, y…)
  segs: Float32Array; bins: Map<number, number[]>;               // отрезки кустов и сетка поиска (8 м)
  open: Set<number>;                // открытые стенки между клетками (ключ ребра)
}
let LAYOUT: Layout | null = null;
const cid = (i: number, j: number): number => j * G + i;
const BIN = 8;
const bkey = (bx: number, by: number): number => (by + 1000) * 4096 + (bx + 1000);
function inHedgeL(L: Layout, x: number, y: number, r: number): boolean {
  const bx = Math.floor(x / BIN), by = Math.floor(y / BIN), w = MW / 2 + 0.2 + r, S = L.segs;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const list = L.bins.get(bkey(bx + a, by + b));
    if (!list) continue;
    for (const k of list) {
      const x0 = S[k * 4]!, y0 = S[k * 4 + 1]!, dx = S[k * 4 + 2]! - x0, dy = S[k * 4 + 3]! - y0;
      const ll = dx * dx + dy * dy, q = ll > 1e-9 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / ll)) : 0;
      const ex = x - x0 - dx * q, ey = y - y0 - dy * q;
      if (ex * ex + ey * ey < w * w) return true;
    }
  }
  return false;
}
const cellOf = (x: number, y: number): [number, number] => [Math.floor((x - GX0) / CELL), Math.floor((y - GX0) / CELL)];
/** Точка внутри Лабиринта (клетка Лабиринта). */
function inMaze(L: Layout, x: number, y: number): boolean {
  const [i, j] = cellOf(x, y);
  return i >= 0 && j >= 0 && i < G && j < G && L.mask[cid(i, j)] === 1;
}
/** Занято Лабиринтом (декор и стоянки сюда не ставятся). Пока раскладки нет — ничего не занято. */
export function mazeBusy(d: pc.Vec3, pad = 0): boolean {
  const L = LAYOUT;
  if (!MAZE_ON || !L || !nearMz(d)) return false;
  const [x, y] = pxy(MZ, d);
  if (inMaze(L, x, y)) return true;
  return pad > 0 && (inMaze(L, x + pad, y) || inMaze(L, x - pad, y) || inMaze(L, x, y + pad) || inMaze(L, x, y - pad));
}

function makeLayout(land: (d: pc.Vec3) => number, pid: (d: pc.Vec3) => number, mines: pc.Vec3[], extra: pc.Vec3[] = []): Layout {
  // узлы сетки со сдвигом (корни кривые); клетка — суша гектара 85 по всем углам и центру
  const corner = new Float32Array((G + 1) * (G + 1) * 2);
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
    const k = (j * (G + 1) + i) * 2;
    corner[k] = GX0 + i * CELL + (hash01(i, j, 1) - 0.5) * 2 * JIT * CELL;
    corner[k + 1] = GX0 + j * CELL + (hash01(i, j, 2) - 0.5) * 2 * JIT * CELL;
  }
  const C = (i: number, j: number): [number, number] => { const k = (j * (G + 1) + i) * 2; return [corner[k]!, corner[k + 1]!]; };
  const okPt = (x: number, y: number): boolean => { const d = pat(MZ, x, y); return pid(d) === MAZE_PID && land(d) > LAND_MIN && d.dot(PIER_LAND) < Math.cos(PIER_FREE / R_PLANET); };
  const okCorner = new Uint8Array((G + 1) * (G + 1));
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) okCorner[j * (G + 1) + i] = okPt(...C(i, j)) ? 1 : 0;
  const cellC = new Float32Array(G * G * 2);
  const cand = new Uint8Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const a = C(i, j), b = C(i + 1, j), c = C(i + 1, j + 1), d = C(i, j + 1);
    const cx = (a[0] + b[0] + c[0] + d[0]) / 4, cy = (a[1] + b[1] + c[1] + d[1]) / 4;
    cellC[cid(i, j) * 2] = cx; cellC[cid(i, j) * 2 + 1] = cy;
    const oc = (ii: number, jj: number): boolean => okCorner[jj * (G + 1) + ii] === 1;
    cand[cid(i, j)] = oc(i, j) && oc(i + 1, j) && oc(i + 1, j + 1) && oc(i, j + 1) && okPt(cx, cy) ? 1 : 0;
  }
  // шахты Люминов в гектаре: вокруг — поляна без кустов (шахту не трогаем, по ней живут Люмины)
  const mxy = mines.filter((d) => nearMz(d) && pid(d) === MAZE_PID).map((d) => pxy(MZ, d));
  const clear = new Uint8Array(G * G);
  for (let c = 0; c < G * G; c++) if (cand[c] && mxy.some(([x, y]) => Math.hypot(cellC[c * 2]! - x, cellC[c * 2 + 1]! - y) < MINE_CLEAR)) clear[c] = 1;
  const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  const inG = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < G && j < G;
  // центр круга — клетка дальше всех от края гектара (поиск в ширину от «не-клеток»)
  const far = new Int16Array(G * G).fill(-1), q: number[] = [];
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) if (!cand[cid(i, j)]) { far[cid(i, j)] = 0; q.push(cid(i, j)); }
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!, i = c % G, j = (c / G) | 0;
    for (const [a, b] of N4) { const ii = i + a, jj = j + b; if (inG(ii, jj) && far[cid(ii, jj)]! < 0) { far[cid(ii, jj)] = far[c]! + 1; q.push(cid(ii, jj)); } }
  }
  let best = -1;
  const mineFar = (c: number): boolean => mxy.every(([x, y]) => Math.hypot(cellC[c * 2]! - x, cellC[c * 2 + 1]! - y) > GLADE_R + MINE_CLEAR + 6);
  for (let c = 0; c < G * G; c++) if (cand[c] && mineFar(c) && (best < 0 || far[c]! > far[best]! || (far[c] === far[best] && Math.hypot(cellC[c * 2]!, cellC[c * 2 + 1]!) < Math.hypot(cellC[best * 2]!, cellC[best * 2 + 1]!)))) best = c;
  const gc: [number, number] = [cellC[best * 2]!, cellC[best * 2 + 1]!];
  const glade = new Uint8Array(G * G);
  for (let c = 0; c < G * G; c++) if (cand[c] && !clear[c] && Math.hypot(cellC[c * 2]! - gc[0], cellC[c * 2 + 1]! - gc[1]) < GLADE_R - 2) glade[c] = 1;
  // углы на краю круга — на окружность (круг ровный)
  const ringR = GLADE_R + 1;
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
    let gIn = 0, gOut = 0;
    for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]] as const) { const ii = i + a, jj = j + b; if (!inG(ii, jj)) continue; if (glade[cid(ii, jj)]) gIn++; else gOut++; }
    if (gIn && gOut) { const k = (j * (G + 1) + i) * 2, dx = corner[k]! - gc[0], dy = corner[k + 1]! - gc[1], l = Math.hypot(dx, dy) || 1; corner[k] = gc[0] + dx / l * ringR; corner[k + 1] = gc[1] + dy / l * ringR; }
  }
  // рёбра: ключ — клетка и сторона (0 — справа i+1, 1 — сверху j+1)
  const ek = (i: number, j: number, a: number, b: number): number => a > 0 ? cid(i, j) * 2 : a < 0 ? cid(i - 1, j) * 2 : b > 0 ? cid(i, j) * 2 + 1 : cid(i, j - 1) * 2 + 1;
  const open = new Set<number>();
  const seen = new Uint8Array(G * G);
  for (let c = 0; c < G * G; c++) if (glade[c]) seen[c] = 1;
  // выходы из круга: EXITS направлений через равные углы — ребро круга, ближайшее к направлению
  const R = rng(0x6ed6e85);
  const th0 = R() * Math.PI * 2, exits: Layout['exits'] = [], stack: number[] = [];
  for (let e = 0; e < EXITS; e++) {
    const th = th0 + e * Math.PI * 2 / EXITS;
    let pick: [number, number, number, number] | null = null, pd = 1e9;
    for (let c = 0; c < G * G; c++) {
      if (!glade[c]) continue;
      const i = c % G, j = (c / G) | 0;
      for (const [a, b] of N4) {
        const ii = i + a, jj = j + b;
        if (!inG(ii, jj) || !cand[cid(ii, jj)] || glade[cid(ii, jj)] || seen[cid(ii, jj)]) continue;
        const mx = (cellC[c * 2]! + cellC[cid(ii, jj) * 2]!) / 2 - gc[0], my = (cellC[c * 2 + 1]! + cellC[cid(ii, jj) * 2 + 1]!) / 2 - gc[1];
        const da = Math.abs(Math.atan2(Math.sin(Math.atan2(my, mx) - th), Math.cos(Math.atan2(my, mx) - th)));
        if (da < pd) { pd = da; pick = [i, j, a, b]; }
      }
    }
    if (!pick) continue;
    const [i, j, a, b] = pick, o = cid(i + a, j + b);
    open.add(ek(i, j, a, b)); seen[o] = 1; stack.push(o);
    // страж — посреди проёма, в 7 м наружу от круга
    const [p1, p2] = a > 0 ? [C(i + 1, j), C(i + 1, j + 1)] : a < 0 ? [C(i, j), C(i, j + 1)] : b > 0 ? [C(i, j + 1), C(i + 1, j + 1)] : [C(i, j), C(i + 1, j)];
    const mx = (p1[0] + p2[0]) / 2, my = (p1[1] + p2[1]) / 2, ox = mx - gc[0], oy = my - gc[1], ol = Math.hypot(ox, oy) || 1;
    exits.push({ x: mx + ox / ol * 7, y: my + oy / ol * 7, ox: ox / ol, oy: oy / ol });
  }
  // корни: «растущее дерево» от выходов — чаще продолжаем свежую ветку, иногда ветвимся со старой
  while (stack.length) {
    const si = R() < 0.72 ? stack.length - 1 : Math.floor(R() * stack.length);
    const c = stack[si]!, i = c % G, j = (c / G) | 0;
    const nb = N4.filter(([a, b]) => inG(i + a, j + b) && cand[cid(i + a, j + b)] && !seen[cid(i + a, j + b)]);
    if (!nb.length) { stack.splice(si, 1); continue; }
    const [a, b] = nb[Math.floor(R() * nb.length)]!;
    open.add(ek(i, j, a, b)); seen[cid(i + a, j + b)] = 1; stack.push(cid(i + a, j + b));
  }
  const mask = new Uint8Array(G * G);
  for (let c = 0; c < G * G; c++) mask[c] = seen[c] && cand[c] ? 1 : 0;
  // вход: клетка Лабиринта у края, ближайшая к высадке с парома
  const [px, py] = pxy(MZ, PIER_LAND);
  let door: [number, number] = [px, py], doorCell = -1, dd = 1e9;
  for (let c = 0; c < G * G; c++) {
    if (!mask[c] || glade[c]) continue;
    const i = c % G, j = (c / G) | 0;
    for (const [a, b] of N4) {
      const ii = i + a, jj = j + b;
      if (inG(ii, jj) && mask[cid(ii, jj)]) continue;
      const kk = ek(i, j, a, b);
      // середина ребра
      const [x1, y1] = a > 0 ? C(i + 1, j) : a < 0 ? C(i, j) : b > 0 ? C(i, j + 1) : C(i, j);
      const [x2, y2] = a > 0 ? C(i + 1, j + 1) : a < 0 ? C(i, j + 1) : b > 0 ? C(i + 1, j + 1) : C(i + 1, j);
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, d2 = Math.hypot(mx - px, my - py);
      if (d2 < dd) { dd = d2; door = [mx, my]; doorCell = kk; }
    }
  }
  if (doorCell >= 0) open.add(doorCell);
  // KWILD 11.11: ещё двери — к проходам в заборе гектара (Могильник, материк): ребро края Лабиринта, ближайшее к проходу
  const extraDoors: [number, number][] = [];
  for (const ed of extra) {
    if (!nearMz(ed)) continue;
    const [qx, qy] = pxy(MZ, ed); let bp: [number, number] | null = null, bk = -1, bd2 = 1e9;
    for (let c = 0; c < G * G; c++) {
      if (!mask[c] || glade[c]) continue;
      const i = c % G, j = (c / G) | 0;
      for (const [a, b] of N4) {
        const ii = i + a, jj = j + b;
        if (inG(ii, jj) && mask[cid(ii, jj)]) continue;
        const [x1, y1] = a > 0 ? C(i + 1, j) : a < 0 ? C(i, j) : b > 0 ? C(i, j + 1) : C(i, j);
        const [x2, y2] = a > 0 ? C(i + 1, j + 1) : a < 0 ? C(i, j + 1) : b > 0 ? C(i + 1, j + 1) : C(i + 1, j);
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, d2 = Math.hypot(mx - qx, my - qy);
        if (d2 < bd2) { bd2 = d2; bp = [mx, my]; bk = ek(i, j, a, b); }
      }
    }
    if (bp) { extraDoors.push(bp); if (bk >= 0) open.add(bk); }
  }
  // стенки: между клетками Лабиринта (закрытые) и по краю Лабиринта; внутри круга — нет
  const wallE: [number, number, number, number][] = [];   // узлы (i, j) — (i2, j2)
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
    // вертикальная стенка x = узлы (i, j)–(i, j+1): между клетками (i-1, j) и (i, j)
    if (j < G) {
      const L1 = i > 0 && mask[cid(i - 1, j)], R1 = i < G && mask[cid(i, j)];
      if ((L1 || R1) && !(L1 && R1 && ((glade[cid(i - 1, j)] && glade[cid(i, j)]) || (clear[cid(i - 1, j)] && clear[cid(i, j)]))) && !(i > 0 && open.has(cid(i - 1, j) * 2))) wallE.push([i, j, i, j + 1]);
    }
    if (i < G) {
      const D1 = j > 0 && mask[cid(i, j - 1)], U1 = j < G && mask[cid(i, j)];
      if ((D1 || U1) && !(D1 && U1 && ((glade[cid(i, j - 1)] && glade[cid(i, j)]) || (clear[cid(i, j - 1)] && clear[cid(i, j)]))) && !(j > 0 && open.has(cid(i, j - 1) * 2 + 1))) wallE.push([i, j, i + 1, j]);
    }
  }
  // открытые рёбра на краю (вход): ключ — клетка внутри; у левой/нижней стороны ключ другой — проверим отдельно
  const isDoor = (e: [number, number, number, number]): boolean => {
    if (doorCell < 0) return false;
    const c = doorCell >> 1, side = doorCell & 1, i = c % G, j = (c / G) | 0;
    return side === 0 ? (e[0] === i + 1 && e[1] === j && e[2] === i + 1 && e[3] === j + 1) : (e[0] === i && e[1] === j + 1 && e[2] === i + 1 && e[3] === j + 1);
  };
  // вход мог прийтись на левую/нижнюю сторону клетки — тогда ключ ребра принадлежит соседу вне Лабиринта: ищем по узлам
  const doorEdge = ((): [number, number, number, number] | null => {
    let bestE: [number, number, number, number] | null = null, bd = 1e9;
    for (const e of wallE) {
      const [x1, y1] = C(e[0], e[1]), [x2, y2] = C(e[2], e[3]);
      const d2 = Math.hypot((x1 + x2) / 2 - door[0], (y1 + y2) / 2 - door[1]);
      if (d2 < bd) { bd = d2; bestE = e; }
    }
    return bd < 1 ? bestE : null;
  })();
  const nearDoor = (e: [number, number, number, number]): boolean => { const [x1, y1] = C(e[0], e[1]), [x2, y2] = C(e[2], e[3]); return extraDoors.some(([x, y]) => Math.hypot((x1 + x2) / 2 - x, (y1 + y2) / 2 - y) < 1); };   // KWILD 11.11
  const walls = wallE.filter((e) => !isDoor(e) && e !== doorEdge && !nearDoor(e));
  // цепочки: узлы степени ≠ 2 — концы; идём по стенкам
  const nk = (i: number, j: number): number => j * (G + 1) + i;
  const adj = new Map<number, number[]>();
  walls.forEach((e, k) => { for (const n of [nk(e[0], e[1]), nk(e[2], e[3])]) { let a = adj.get(n); if (!a) adj.set(n, a = []); a.push(k); } });
  const used = new Uint8Array(walls.length), chains: Layout['chains'] = [];
  const other = (k: number, n: number): number => { const e = walls[k]!, a = nk(e[0], e[1]); return a === n ? nk(e[2], e[3]) : a; };
  const xyN = (n: number): [number, number] => [corner[n * 2]!, corner[n * 2 + 1]!];
  const walk = (start: number, k0: number): number[] => {
    const pts = [start]; let n = start, k = k0;
    for (;;) { used[k] = 1; n = other(k, n); pts.push(n); const a = adj.get(n)!; if (a.length !== 2 || n === start) break; const nx = a[0] === k ? a[1]! : a[0]!; if (used[nx]) break; k = nx; }
    return pts;
  };
  for (const [n, a] of adj) if (a.length !== 2) for (const k of a) if (!used[k]) { const pts = walk(n, k); chains.push(smooth(pts.map(xyN), false, (adj.get(pts[0]!)?.length ?? 0) === 1, (adj.get(pts[pts.length - 1]!)?.length ?? 0) === 1)); }
  for (let k = 0; k < walls.length; k++) if (!used[k]) { const e = walls[k]!, n = nk(e[0], e[1]); const pts = walk(n, k); chains.push(smooth(pts.map(xyN), pts[0] === pts[pts.length - 1], false, false)); }
  // отрезки для упора
  const segs: number[] = [], bins = new Map<number, number[]>();
  for (const ch of chains) for (let q2 = 0; q2 + 3 < ch.p.length; q2 += 2) {
    const x0 = ch.p[q2]!, y0 = ch.p[q2 + 1]!, x1 = ch.p[q2 + 2]!, y1 = ch.p[q2 + 3]!, k = segs.length / 4;
    segs.push(x0, y0, x1, y1);
    const w = MW;
    for (let bx = Math.floor((Math.min(x0, x1) - w) / BIN); bx <= Math.floor((Math.max(x0, x1) + w) / BIN); bx++) for (let by = Math.floor((Math.min(y0, y1) - w) / BIN); by <= Math.floor((Math.max(y0, y1) + w) / BIN); by++) {
      let l = bins.get(bkey(bx, by)); if (!l) bins.set(bkey(bx, by), l = []); l.push(k);
    }
  }
  return { mask, glade, clear, gc, door, doorCell, exits, cellC, chains, segs: new Float32Array(segs), bins, open };
}
/** Сглаживание ломаной (Чайкин ×2) и пересчёт с шагом SEG_STEP: стены скруглённые. Концы открытой цепочки — на месте. */
function smooth(pts: [number, number][], closed: boolean, cap0: boolean, cap1: boolean): { p: number[]; cap0: boolean; cap1: boolean } {
  let s = pts;
  if (closed && s.length > 1) s = s.slice(0, -1);
  for (let it = 0; it < 2; it++) {
    const o: [number, number][] = [];
    const n = s.length;
    if (closed) {
      for (let q = 0; q < n; q++) { const a = s[q]!, b = s[(q + 1) % n]!; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    } else {
      o.push(s[0]!);
      for (let q = 0; q < n - 1; q++) { const a = s[q]!, b = s[q + 1]!; if (q > 0) o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]); if (q < n - 2) o.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
      o.push(s[n - 1]!);
    }
    s = o;
  }
  if (closed) s.push(s[0]!);
  // равный шаг
  const out: number[] = [s[0]![0], s[0]![1]];
  let carry = 0;
  for (let q = 1; q < s.length; q++) {
    const a = s[q - 1]!, b = s[q]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = SEG_STEP - carry;
    while (d <= L) { out.push(a[0] + (b[0] - a[0]) * d / L, a[1] + (b[1] - a[1]) * d / L); d += SEG_STEP; }
    carry = L - (d - SEG_STEP);
  }
  const lx = s[s.length - 1]!;
  if (Math.hypot(out[out.length - 2]! - lx[0], out[out.length - 1]! - lx[1]) > 0.3) out.push(lx[0], lx[1]);
  return { p: out, cap0, cap1 };
}

/** Нормали по сетке; вершина idx должна смотреть в сторону want — иначе все грани разворачиваются (I меняется на месте). */
function facing(P: number[], I: number[], idx: number, want: [number, number, number]): number[] {
  let N = pc.calculateNormals(P, I);
  if (N[idx * 3]! * want[0] + N[idx * 3 + 1]! * want[1] + N[idx * 3 + 2]! * want[2] < 0) {
    for (let q = 0; q < I.length; q += 3) { const b = I[q + 1]!; I[q + 1] = I[q + 2]!; I[q + 2] = b; }
    N = pc.calculateNormals(P, I);
  }
  return N;
}

/** Что Лабиринту нужно от мира сверх общего хоста монстров. */
export interface MazeHost extends MorakHost {
  land(d: pc.Vec3): number;           // oceanScore: > 0 — суша
  inTomb(d: pc.Vec3): boolean;
  pid(d: pc.Vec3): number;            // гектар точки
  clearDecor(d: pc.Vec3, r: number): void;
  clearWhere?(fn: (d: pc.Vec3) => boolean): void;   // убрать декор (деревья, камни) везде, где fn (шахты Люминов остаются)
  mines?(): pc.Vec3[];                // шахты Люминов
  decorN?(): number;
  owned(id: string): boolean;
  take(id: string): void;             // во владение и в руки (как оружие с пола пещеры)
  say(msg: string): void;
  exitsTo?(): pc.Vec3[];              // KWILD 11.11: проходы в заборе гектара — к ним двери в кустах
  queenSlain?(): void;                // KWILD 11.11: Царица пала — открыть выход на материк
}

type Mode = 'roam' | 'hunt' | 'rise' | 'surf' | 'dive' | 'back' | 'dead' | 'post';
type Zone = 'cape' | 'maze' | 'guard' | 'queen';
interface Ank { i: number; z: Zone; k: Kind; home: pc.Vec3; look: pc.Vec3 | null; dir: pc.Vec3; fwd: pc.Vec3; mode: Mode; t: number; hp: number; emerge: number; cd: number; swingT: number; hitDone: boolean;
  goal: pc.Vec3 | null; slot: number; respawnAt: number; mound: pc.Entity | null; trailS: number; flinch: number; spd: number; sndT: number; rat: number }
interface Slot { holder: pc.Entity; owner: number; lunge: number; rig: AnkRig }
interface Clod { e: pc.Entity; age: number; s: number }
interface Bit { e: pc.Entity; age: number; p: pc.Vec3; v: pc.Vec3; up: pc.Vec3; spin: pc.Vec3; s: number }
interface Tile { cx: number; cy: number; strips: number[][]; caps: [number, number, number, number][]; e: pc.Entity | null }

export class Maze {
  private h: MazeHost;
  private st: { k?: number; s?: number; w?: number } = {};
  private capeBuilt = false;
  private mzBuilt = false;
  private destroyed = false;
  private L: Layout | null = null;
  private root: pc.Entity | null = null;
  private tiles: Tile[] = [];
  private hedgeMat: [pc.StandardMaterial, pc.StandardMaterial] | null = null;
  private staff: pc.Entity | null = null;
  private light: pc.Entity | null = null;
  private list: Ank[] = [];
  private near: Ank[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private loading = false;
  private scanT = 0;
  private tileT = 0;
  private decorSeen = -1;
  private soil: pc.StandardMaterial | null = null;
  private clodMat: pc.StandardMaterial | null = null;
  private moundMesh: pc.Mesh | null = null;
  private clodMesh: pc.Mesh | null = null;
  private trail: Clod[] = [];
  private trailI = 0;
  private bits: Bit[] = [];
  private bitI = 0;
  private tookAt = 0;
  private queenWarn = 0;
  private snd: AnkSnd | null = null;

  constructor(h: MazeHost) {
    this.h = h;
    try { this.snd = new AnkSnd(); } catch { this.snd = null; }
    try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); if (o && typeof o === 'object') this.st = o; } catch { this.st = {}; }
  }
  private save(): void { try { localStorage.setItem(KEY, JSON.stringify(this.st)); } catch { /* */ } }
  /** Олег 21.10 (2): Печати больше нет — победа над Королём Могильника Лабиринт не открывает (вызов оставлен для kingdom-world). */
  kingSlain(): void { /* */ }
  private lay(): Layout {
    if (!this.L) {
      const t0 = performance.now();
      this.L = LAYOUT = makeLayout((d) => this.h.land(d), (d) => this.h.pid(d), this.h.mines?.() ?? [], this.h.exitsTo?.() ?? []);   // KWILD 11.11
      console.info('[maze] раскладка', Math.round(performance.now() - t0), 'мс, кустов', this.L.chains.length, 'отрезков', this.L.segs.length / 4);
    }
    return this.L;
  }

  // ── кусты: упор ──
  /** Точка в кусте Лабиринта с запасом r. */
  wallAt(d: pc.Vec3, r: number, hero = false): boolean {
    void hero;
    if (!MAZE_ON || !nearMz(d)) return false;
    const [x, y] = pxy(MZ, d);
    return inHedgeL(this.lay(), x, y, r);
  }
  /** Олег 26.10: Перо высоты (апгрейд воробья) уже выпало. */
  sparrowUp(): boolean { return !!this.st.w; }
  /** Лорд внутри Лабиринта (для камеры: не дальше 5 м). */
  inside(d: pc.Vec3): boolean {
    if (!MAZE_ON || !nearMz(d) || !this.L) return false;
    const [x, y] = pxy(MZ, d);
    return inMaze(this.L, x, y);
  }
  /** Ход лорда cur → cand: дракон над Лабиринт не залетает — только пешком. */
  blocked(cand: pc.Vec3, cur: pc.Vec3, flying = false): boolean {
    if (!MAZE_ON || !flying || !nearMz(cand)) return false;
    const L = this.lay(), [x1, y1] = pxy(MZ, cand), [x0, y0] = pxy(MZ, cur);
    return inMaze(L, x1, y1) && !inMaze(L, x0, y0);
  }

  // ── постройка ──
  private mats(): void {
    if (this.soil) return;
    const H = this.h;
    const mk = (url: string, rgb: [number, number, number], lit: [number, number, number] = [1, 1, 1]): pc.StandardMaterial => {
      const m = new pc.StandardMaterial();
      m.diffuse = new pc.Color(...rgb); m.useMetalness = false; m.gloss = 0.1; m.update();
      H.app.assets.loadFromUrl(url, 'texture', (err, a) => {
        if (err || !a?.resource || this.destroyed) return;
        const tx = a.resource as pc.Texture;
        tx.addressU = pc.ADDRESS_REPEAT; tx.addressV = pc.ADDRESS_REPEAT;
        m.diffuseMap = tx; m.diffuse = new pc.Color(...lit); m.update();
      });
      return m;
    };
    this.soil = mk(SOIL_TEX, [0.3, 0.23, 0.16], [1.55, 1.4, 1.25]);   // днём земля бугра без подсветки выходила почти чёрной
    this.clodMat = mk(CLOD_TEX, [0.28, 0.21, 0.15]);
    this.moundMesh = this.makeMound();
    this.clodMesh = this.makeClod();
    this.moundMesh.incRefCount(); this.clodMesh.incRefCount();   // Сводка 12.11: общие меши, не уничтожать вместе с последним холмиком
  }
  private buildCape(): void {
    this.capeBuilt = true;
    this.mats();
    const RS = rng(0x5eed4a7e), homes: pc.Vec3[] = [];
    for (let g = 0; g < 4000 && homes.length < CAPE_N; g++) {
      const d = pat(CAPE, -380 + RS() * 520, CAPE_Y + 10 + RS() * 200);
      if (!this.okCape(d, 6) || homes.some((o) => this.arc(o, d) < CAPE_GAP)) continue;
      homes.push(d);
    }
    for (const d of homes) this.add('cape', d);
    console.info('[maze] мокриц на мысу', homes.length);
  }
  private add(z: Zone, d: pc.Vec3, look: pc.Vec3 | null = null): void {
    const k = KINDS[z === 'queen' ? 'queen' : z === 'guard' ? 'guard' : 'ank'];
    const stand = z === 'guard' || z === 'queen';
    this.list.push({ i: this.list.length, z, k, home: d.clone(), look, dir: d.clone(), fwd: look ? this.tanTo(d, look) ?? this.anyTan(d) : this.anyTan(d), mode: stand ? 'post' : 'roam', t: 0, hp: k.hp, emerge: stand ? 1 : 0, cd: 0, swingT: 0, hitDone: false, goal: null, slot: -1, respawnAt: 0, mound: null, trailS: 0, flinch: 0, spd: 0, sndT: 2 + Math.random() * 4, rat: 0 });
  }
  private clearMaze(): void {
    const H = this.h, L = this.lay();
    const inside = (d: pc.Vec3): boolean => { if (!nearMz(d)) return false; const [x, y] = pxy(MZ, d); return inMaze(L, x, y); };
    if (H.clearWhere) H.clearWhere(inside);
    else for (let c = 0; c < G * G; c++) if (L.mask[c]) H.clearDecor(pat(MZ, L.cellC[c * 2]!, L.cellC[c * 2 + 1]!), CELL * 0.75);
    this.decorSeen = H.decorN?.() ?? 0;
  }
  private buildMaze(): void {
    const H = this.h;
    this.mzBuilt = true;
    this.mats();
    const L = this.lay();
    const root = this.root = new pc.Entity('kw-maze', H.app);
    H.app.root.addChild(root);
    this.clearMaze();
    // куски кустов: ленты сечений по клеткам TILE×TILE (строятся, когда лорд рядом)
    const tiles = new Map<number, Tile>();
    const tileOf = (x: number, y: number): Tile => {
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), key = (ty + 100) * 1000 + tx + 100;
      let tl = tiles.get(key);
      if (!tl) tiles.set(key, tl = { cx: (tx + 0.5) * TILE, cy: (ty + 0.5) * TILE, strips: [], caps: [], e: null });
      return tl;
    };
    for (const ch of L.chains) {
      const p = ch.p, n = p.length / 2;
      if (n < 2) continue;
      let cur: Tile | null = null, strip: number[] = [];
      for (let q = 0; q < n; q++) {
        const x = p[q * 2]!, y = p[q * 2 + 1]!, tl = tileOf(x, y);
        if (tl !== cur) { if (cur && strip.length) { strip.push(x, y); cur.strips.push(strip); } cur = tl; strip = q > 0 ? [p[q * 2 - 2]!, p[q * 2 - 1]!] : []; }
        strip.push(x, y);
      }
      if (cur && strip.length >= 4) cur.strips.push(strip);
      if (ch.cap0) tileOf(p[0]!, p[1]!).caps.push([p[0]!, p[1]!, p[0]! - p[2]!, p[1]! - p[3]!]);
      if (ch.cap1) tileOf(p[n * 2 - 2]!, p[n * 2 - 1]!).caps.push([p[n * 2 - 2]!, p[n * 2 - 1]!, p[n * 2 - 2]! - p[n * 2 - 4]!, p[n * 2 - 1]! - p[n * 2 - 3]!]);
    }
    this.tiles = [...tiles.values()];
    const hedge = (url: string): pc.StandardMaterial => {
      const m = new pc.StandardMaterial();
      m.diffuse = new pc.Color(0.2, 0.34, 0.14); m.diffuseVertexColor = true; m.useMetalness = false; m.gloss = 0.18; m.update();
      H.app.assets.loadFromUrl(url, 'texture', (err, a) => {
        if (err || !a?.resource || this.destroyed) return;
        const tx = a.resource as pc.Texture;
        tx.addressU = pc.ADDRESS_REPEAT; tx.addressV = pc.ADDRESS_REPEAT;
        m.diffuseMap = tx; m.diffuse = new pc.Color(1.45, 1.5, 1.35); m.update();   // листва на шаре в тени темнеет — светлее
      });
      return m;
    };
    this.hedgeMat = [hedge(HEDGE_TEX), hedge(HEDGE_TEX2)];
    // вход: две каменные тумбы по сторонам проёма
    const stone = new pc.StandardMaterial();
    stone.diffuse = new pc.Color(0.62, 0.6, 0.58); stone.useMetalness = false; stone.gloss = 0.12; stone.update();
    H.app.assets.loadFromUrl(STONE_TEX, 'texture', (err, a) => {
      if (err || !a?.resource || this.destroyed) return;
      const tx = a.resource as pc.Texture;
      tx.addressU = pc.ADDRESS_REPEAT; tx.addressV = pc.ADDRESS_REPEAT;
      stone.diffuseMap = tx; stone.diffuse = new pc.Color(1, 1, 1); stone.update();
    });
    // постамент с посохом в центре круга
    const cd = pat(MZ, L.gc[0], L.gc[1]);
    this.block(stone, cd, 1.6, 1.2, 1.6, 'cylinder');
    const st = this.staff = new pc.Entity('kw-maze-staff', H.app);
    root.addChild(st);
    void H.loadGlb(STAFF_URL).then((r) => {
      if (!r || this.destroyed || !st.parent) return;
      const m = r.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
      m.setLocalScale(1.25, 1.25, 1.25);
      st.addChild(m);
    });
    const le = this.light = new pc.Entity('kw-maze-light', H.app);
    le.addComponent('light', { type: 'omni', color: new pc.Color(0.4, 0.55, 1), range: 16, intensity: 1.6, castShadows: false });
    le.setPosition(cd.clone().mulScalar(H.R + H.ground(cd) + 3.2));
    root.addChild(le);
    // Царица — в круге на виду, рядом с постаментом; стражи — у выходов из круга, лицом наружу
    this.add('queen', pat(MZ, L.gc[0] + 9, L.gc[1]), cd);
    for (const e of L.exits) this.add('guard', pat(MZ, e.x, e.y), pat(MZ, e.x + e.ox * 20, e.y + e.oy * 20));
    // подземные — в дальних коридорах, подальше друг от друга, от круга и от входа
    const RS = rng(0x1abe7a), cells: number[] = [];
    for (let c = 0; c < G * G; c++) if (L.mask[c] && !L.glade[c]) cells.push(c);
    const homes: [number, number][] = [];
    for (let g = 0; g < 4000 && homes.length < MZ_N && cells.length; g++) {
      const c = cells[Math.floor(RS() * cells.length)]!, x = L.cellC[c * 2]!, y = L.cellC[c * 2 + 1]!;
      if (Math.hypot(x - L.gc[0], y - L.gc[1]) < GLADE_R + 3 * CELL || Math.hypot(x - L.door[0], y - L.door[1]) < 3 * CELL) continue;
      if (homes.some(([a, b]) => Math.hypot(a - x, b - y) < 3.2 * CELL)) continue;
      homes.push([x, y]);
    }
    for (const [x, y] of homes) this.add('maze', pat(MZ, x, y));
    console.info('[maze] Лабиринт: кусков', this.tiles.length, 'мокриц', homes.length, '+ стражей', L.exits.length, '+ Царица');
  }
  private block(mat: pc.StandardMaterial, d: pc.Vec3, sx: number, sy: number, sz: number, type = 'box'): void {
    const H = this.h, e = new pc.Entity('kw-maze-block', H.app);
    e.addComponent('render', { type, material: mat, castShadows: Q_LEVEL >= 2, receiveShadows: true });
    e.setLocalScale(sx, sy, sz);
    e.setPosition(d.clone().mulScalar(H.R + H.ground(d) + sy / 2 - 0.15));
    H.orient(e, d, 0, MZ.N);
    this.root!.addChild(e);
  }
  /** Кусты ближе TILE_SHOW видны; не построенный ближний кусок — строим (не больше одного за кадр). */
  private tilesFrame(hd: pc.Vec3, map: boolean): void {
    const [hx, hy] = pxy(MZ, hd);
    let built = false;
    for (const tl of this.tiles) {
      const on = !map && Math.hypot(tl.cx - hx, tl.cy - hy) < TILE_SHOW;
      if (on && !tl.e && !built) { built = true; tl.e = this.tileEntity(tl); }
      if (tl.e && tl.e.enabled !== on) tl.e.enabled = on;
    }
  }
  /** Кусок живой изгороди: сечение — пушистый куст (бока пузатые, верх подстрижен с округлыми плечами), вершины сдвинуты «шумом»
   *  от места (на стыках совпадают), низ чуть темнее. Две листвы вперемешку — по цепочкам. */
  private tileEntity(tl: Tile): pc.Entity {
    const H = this.h, e = new pc.Entity('kw-maze-hedge', H.app);
    const PROF: [number, number, number][] = [
      [-1.0, -0.06, 0.2], [-1.12, 0.32, 1], [-1.06, 0.7, 1], [-0.86, 0.93, 0.7], [-0.4, 1.02, 0.5],
      [0.4, 1.02, 0.5], [0.86, 0.93, 0.7], [1.06, 0.7, 1], [1.12, 0.32, 1], [1.0, -0.06, 0.2],
    ];
    const K = PROF.length, hw = MW / 2;
    const vcum: number[] = [0];
    for (let q = 1; q < K; q++) vcum.push(vcum[q - 1]! + Math.hypot((PROF[q]![0] - PROF[q - 1]![0]) * hw, (PROF[q]![1] - PROF[q - 1]![1]) * MH));
    const parts = [{ P: [] as number[], C: [] as number[], U: [] as number[], I: [] as number[] }, { P: [] as number[], C: [] as number[], U: [] as number[], I: [] as number[] }];
    const vert = (o: typeof parts[0], x: number, y: number, z: number, u: number, v: number, shade: number): void => {
      const d = pat(MZ, x, y), p = d.mulScalar(H.R + H.ground(d) + z);
      o.P.push(p.x, p.y, p.z); o.U.push(u, v); o.C.push(shade, shade, shade, 1);
    };
    tl.strips.forEach((sp, si) => {
      const o = parts[hash01(Math.round(sp[0]!), Math.round(sp[1]!), 7) < 0.7 ? 0 : 1]!;
      const n = sp.length / 2, base = o.P.length / 3;
      let along = 0;
      for (let s = 0; s < n; s++) {
        const x = sp[s * 2]!, y = sp[s * 2 + 1]!;
        const a = Math.max(0, s - 1), b = Math.min(n - 1, s + 1);
        let tx = sp[b * 2]! - sp[a * 2]!, ty = sp[b * 2 + 1]! - sp[a * 2 + 1]!;
        const tlen = Math.hypot(tx, ty) || 1; tx /= tlen; ty /= tlen;
        const sx = -ty, sy = tx;
        if (s) along += Math.hypot(x - sp[s * 2 - 2]!, y - sp[s * 2 - 1]!);
        for (let q = 0; q < K; q++) {
          const [of, hz, bulge] = PROF[q]!;
          const z = hz * MH;
          const nz = bush(x + sx * of * hw, y + sy * of * hw, z);
          const off = of * hw + Math.sign(of) * bulge * 0.2 * nz;
          const zz = z + (hz > 0.85 ? 0.14 * nz : 0);
          const shade = 0.72 + 0.28 * Math.min(1, Math.max(0, hz + 0.05)) ** 0.7 + 0.05 * nz;
          vert(o, x + sx * off, y + sy * off, zz, along / 2.2, vcum[q]! / 2.2, Math.min(1.08, shade));
        }
      }
      for (let s = 0; s < n - 1; s++) for (let q = 0; q < K - 1; q++) {
        const a = base + s * K + q, b = a + 1, c = a + K, d = c + 1;
        o.I.push(a, c, b, b, c, d);
      }
      void si;
    });
    // круглые торцы у свободных концов кустов
    for (const [x, y, dx, dy] of tl.caps) {
      const o = parts[0]!, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, sx = -uy, sy = ux, base = o.P.length / 3;
      const RING = 7;
      vert(o, x + ux * hw * 0.3, y + uy * hw * 0.3, MH * 0.98, 0.5, 0.5, 1.0);   // середина верха торца
      for (let q = 0; q <= RING; q++) {
        const a = -Math.PI / 2 + Math.PI * q / RING, cx = Math.cos(a), cy = Math.sin(a);   // полукруг вперёд по (ux, uy)
        for (const [hz, rr] of [[-0.06, 1.0], [0.5, 1.08], [0.95, 0.75]] as const) {
          const px = x + (ux * cx + sx * cy) * hw * rr, py = y + (uy * cx + sy * cy) * hw * rr;
          vert(o, px, py, hz * MH, q / 2, hz * 2, 0.72 + 0.28 * Math.max(0, hz));
        }
      }
      for (let q = 0; q < RING; q++) for (let r = 0; r < 2; r++) {
        const a = base + 1 + q * 3 + r, b = a + 1, c = a + 3, d = c + 1;
        o.I.push(a, c, b, b, c, d);   // обход как у боков (вдоль × вверх = наружу)
      }
      for (let q = 0; q < RING; q++) o.I.push(base, base + 1 + q * 3 + 2, base + 1 + (q + 1) * 3 + 2);
    }
    parts.forEach((o, k) => {
      if (!o.I.length) return;
      // верх первого сечения смотрит от центра шара — иначе грани разворачиваем
      const top = 4, up = new pc.Vec3(o.P[top * 3]!, o.P[top * 3 + 1]!, o.P[top * 3 + 2]!).normalize();
      const N = facing(o.P, o.I, top, [up.x, up.y, up.z]);
      const m = new pc.Mesh(H.app.graphicsDevice);
      m.setPositions(o.P); m.setNormals(N); m.setUvs(0, o.U); m.setColors(o.C); m.setIndices(o.I);
      m.update();
      const ch = new pc.Entity('kw-maze-hedge-' + k, H.app);
      ch.addComponent('render', { meshInstances: [new pc.MeshInstance(m, this.hedgeMat![k]!)], castShadows: Q_LEVEL >= 2, receiveShadows: true });
      e.addChild(ch);
    });
    this.root!.addChild(e);
    return e;
  }

  // ── вспученная земля: бугор над мокрицей — неровный горб из рыхлой земли с трещинами, нос выше, края уходят в землю ──
  private makeMound(): pc.Mesh {
    const P: number[] = [], U: number[] = [], I: number[] = [];
    const RINGS = 9, SEG = 28, A = 1.55, B = 2.2, H0 = 0.95;
    const CR = [0.35, 1.6, 2.7, 4.1, 5.3];   // углы трещин
    for (let r = 0; r <= RINGS; r++) {
      const rr = r / RINGS;
      for (let s = 0; s < (r ? SEG : 1); s++) {
        const th = (s / SEG) * Math.PI * 2;
        const wob = 1 + 0.12 * Math.sin(th * 3 + 0.7) + 0.07 * Math.sin(th * 7 + 2.1);
        const x = Math.sin(th) * A * rr * wob, z = Math.cos(th) * B * rr * wob;
        let y = H0 * Math.pow(Math.max(0, 1 - rr * rr), 1.4) * (1 + 0.28 * (z / B));   // нос (вперёд по z) выше — земля горбится перед мокрицей
        y *= 1 + 0.16 * Math.sin(x * 5.1 + z * 3.3) + 0.1 * Math.sin(x * 11 - z * 9);   // комковатость
        if (rr > 0.18 && rr < 0.95) for (const c of CR) { const da = Math.atan2(Math.sin(th - c), Math.cos(th - c)); y *= 1 - 0.45 * Math.exp(-(da * da) / 0.0025) * Math.sin(rr * Math.PI); }   // трещины
        if (r === RINGS) y = -0.12;   // край в земле
        P.push(x, y, z); U.push(x / 1.6 + 0.5, z / 1.6 + 0.5);
      }
    }
    for (let s = 0; s < SEG; s++) I.push(0, 1 + s, 1 + ((s + 1) % SEG));
    for (let r = 1; r < RINGS; r++) for (let s = 0; s < SEG; s++) {
      const a = 1 + (r - 1) * SEG + s, b = 1 + (r - 1) * SEG + ((s + 1) % SEG), c = a + SEG, d = b + SEG;
      I.push(a, c, b, b, c, d);
    }
    const m = new pc.Mesh(this.h.app.graphicsDevice);
    m.setPositions(P); m.setNormals(facing(P, I, 0, [0, 1, 0])); m.setUvs(0, U); m.setIndices(I);
    m.update();
    return m;
  }
  /** Ком земли: неровный многогранник. */
  private makeClod(): pc.Mesh {
    const P: number[] = [], U: number[] = [], I: number[] = [], LAT = 4, LON = 7;
    for (let a = 0; a <= LAT; a++) for (let b = 0; b <= LON; b++) {
      const th = (a / LAT) * Math.PI, ph = (b / LON) * Math.PI * 2;
      const r = a === 0 || a === LAT ? 0.8 : 0.75 + 0.35 * Math.abs(Math.sin(a * 2.3 + (b % LON) * 1.7));
      P.push(Math.sin(th) * Math.cos(ph) * r, Math.cos(th) * r * 0.7, Math.sin(th) * Math.sin(ph) * r); U.push(b / LON, a / LAT);
    }
    for (let a = 0; a < LAT; a++) for (let b = 0; b < LON; b++) {
      const p = a * (LON + 1) + b, q = p + LON + 1;
      I.push(p, q, p + 1, p + 1, q, q + 1);
    }
    const m = new pc.Mesh(this.h.app.graphicsDevice);
    m.setPositions(P); m.setNormals(facing(P, I, 0, [0, 1, 0])); m.setUvs(0, U); m.setIndices(I);
    m.update();
    return m;
  }
  private mesh(name: string, mesh: pc.Mesh, mat: pc.Material): pc.Entity {
    const e = new pc.Entity(name, this.h.app);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, mat)], castShadows: false, receiveShadows: true });
    return e;
  }

  // ── мокрицы ──
  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.h.R; }
  private varc(a: pc.Vec3, b: pc.Vec3): number { return viewArc((x, y) => this.arc(x, y), a, b); }   // до лорда или воробья
  private anyTan(d: pc.Vec3): pc.Vec3 { return new pc.Vec3().cross(d, Math.abs(d.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(); }
  private tanTo(from: pc.Vec3, to: pc.Vec3): pc.Vec3 | null {
    const v = to.clone().sub(from);
    v.sub(from.clone().mulScalar(v.dot(from)));
    return v.lengthSq() < 1e-14 ? null : v.normalize();
  }
  /** Мыс: Земли мокриц на суше Могильника. */
  private okCape(d: pc.Vec3, pad = 0): boolean {
    if (!mazeRegion(d) || pxy(CAPE, d)[1] < CAPE_Y + 4 + pad) return false;
    return this.h.land(d) >= 4 + pad && this.h.inTomb(d);
  }
  /** Где мокрице можно быть. Под землёй в Лабиринте — где угодно внутри (и под кустами), наверху — только в коридорах. */
  private ok(m: Ank, d: pc.Vec3, top: boolean): boolean {
    if (m.z === 'cape') return this.okCape(d);
    const L = this.L;
    if (!L || !nearMz(d)) return false;
    const [x, y] = pxy(MZ, d);
    if (m.z === 'queen') return Math.hypot(x - L.gc[0], y - L.gc[1]) < GLADE_R - 3;   // Царица — в круге
    if (!inMaze(L, x, y)) return false;
    if (m.z === 'guard' && Math.hypot(x - L.gc[0], y - L.gc[1]) < GLADE_R - 4) return false;   // страж в круг не заходит
    return !top || !inHedgeL(L, x, y, this.rad(m) * 0.55);
  }
  /** Олег 21.10 (2): мокрицы не сливаются — место занято другой (наверху — по радиусам, под землёй — бугры не ближе SEP_UNDER). */
  private crowd(m: Ank, c: pc.Vec3, top: boolean): boolean {
    for (const o of this.near) {
      if (o === m || o.mode === 'dead') continue;
      const oTop = o.emerge > 0.3;
      if (top !== oTop) continue;   // одна под землёй, другая наверху — не мешают
      const lim = top ? (this.rad(m) + this.rad(o)) * SEP_K : SEP_UNDER;
      const now = this.arc(m.dir, o.dir), then = this.arc(c, o.dir);
      if (then < lim && then < now) return true;   // ближе, чем можно, и ещё сближается
    }
    return false;
  }
  /** Вылезти здесь нельзя: рядом уже стоит другая (вылезли бы друг в друге). */
  private busyTop(m: Ank): boolean {
    for (const o of this.near) if (o !== m && o.mode !== 'dead' && o.emerge > 0.3 && this.arc(m.dir, o.dir) < (this.rad(m) + this.rad(o)) * SEP_K) return true;
    return false;
  }
  /** Расталкиваться: если уже слиплись (например, обе вылезли рядом) — понемногу расходятся. */
  private spread(m: Ank, dt: number): void {
    const top = m.emerge > 0.3;
    for (const o of this.near) {
      if (o === m || o.mode === 'dead' || (o.emerge > 0.3) !== top) continue;
      const lim = top ? (this.rad(m) + this.rad(o)) * SEP_K : SEP_UNDER, d = this.arc(m.dir, o.dir);
      if (d >= lim) continue;
      const away = d > 0.01 ? this.tanTo(o.dir, m.dir) : this.anyTan(m.dir);
      if (!away) continue;
      const c = m.dir.clone().add(away.mulScalar(Math.min(lim - d, 3 * dt) / this.h.R)).normalize();
      if (this.ok(m, c, top)) m.dir = c;
    }
  }
  private heroIn(hd: pc.Vec3): boolean {
    if (this.okCape(hd, -3)) return true;
    return this.inside(hd);
  }
  private sc(m: Ank): number { return m.k.sc; }
  private hgt(m: Ank): number { return ANK_H1 * m.k.sc; }
  private pos(m: Ank, lift = 0): pc.Vec3 { return m.dir.clone().mulScalar(this.h.R + this.h.ground(m.dir) + lift - ANK_FOOT * this.sc(m) - (1 - m.emerge) * this.hgt(m) * 1.1); }
  private up(m: Ank): boolean { return m.mode !== 'dead' && m.emerge > 0.45 && m.slot >= 0; }
  private set(m: Ank, mode: Mode): void { m.mode = mode; m.t = 0; }
  private step(m: Ank, goal: pc.Vec3, sp: number, dt: number, top = false): boolean {
    const want = this.tanTo(m.dir, goal);
    if (!want) return false;
    const st = sp * dt / this.h.R;
    for (const a of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) {
      const md = a ? new pc.Quat().setFromAxisAngle(m.dir, a * 57.3).transformVector(want, new pc.Vec3()) : want;
      const c = m.dir.clone().add(md.clone().mulScalar(st)).normalize();
      if (!this.ok(m, c, top) || this.crowd(m, c, top)) continue;
      m.dir = c;
      const f = md.clone().sub(c.clone().mulScalar(md.dot(c)));
      if (f.lengthSq() > 1e-10) m.fwd.lerp(m.fwd, f.normalize(), Math.min(1, dt * 5)).normalize();
      return true;
    }
    return false;
  }
  private face(m: Ank, p: pc.Vec3, dt: number): void { const f = this.tanTo(m.dir, p.clone().normalize()); if (f) m.fwd.lerp(m.fwd, f, Math.min(1, dt * 6)).normalize(); }
  /** Под кустом (в Лабиринте) — бугра не видно, вылезти нельзя. */
  private underHedge(m: Ank, r: number): boolean {
    if (m.z === 'cape' || !this.L) return false;
    const [x, y] = pxy(MZ, m.dir);
    return inHedgeL(this.L, x, y, r);
  }
  private name(m: Ank): string { return t(m.z === 'queen' ? 'k.ank_queen' : 'k.ank_name'); }

  private give(m: Ank): void {
    const H = this.h;
    H.toast(`☠️ ${this.name(m)} +${H.reward(mobCrown(m.k.lvl, true) * (m.z === 'queen' ? 4 : 1))} 🪙`);
    H.killXp(m.k.lvl, m.k.hp);
  }
  private takeHit(m: Ank, atk: number): { dmg: number; kill: boolean } {
    const H = this.h, r = H.dmg(atk, m.k.def);
    m.hp -= r.dmg;
    if (m.slot >= 0) H.flash?.(this.pool[m.slot]?.holder, r.crit);
    H.floatText(this.pos(m, this.hgt(m) + 0.6), `${r.dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    H.hitAt?.(this.pos(m, this.hgt(m) * 0.5), 'flesh');
    m.flinch = 0.25;
    if (m.hp <= 0) {
      m.hp = 0; this.set(m, 'dead'); this.sound(m, 'shriek', this.arc(m.dir, H.heroDir()), 1, m.z === 'queen' ? 0.5 : 0.7);
      m.respawnAt = Date.now() + m.k.respawn * 1000; this.give(m);
      if (m.z === 'queen' && !this.st.s) H.say('🔮 ' + t('k.maze_queen_dead'));
      if (m.z === 'queen') H.queenSlain?.();   // KWILD 11.11: выход из Лабиринта на материк
      if (m.z !== 'cape' && !this.st.w && Math.random() < (m.z === 'queen' ? FEATHER_QUEEN : FEATHER_P)) { this.st.w = 1; this.save(); H.say('🪶 ' + t('k.sparrow_up_drop')); }   // Олег 26.10: Перо высоты
      return { dmg: r.dmg, kill: true };
    }
    if (m.mode === 'post' || m.mode === 'back') this.set(m, 'surf');   // стража ударили — бросается на обидчика
    if (m.mode === 'surf' && m.z !== 'guard' && m.z !== 'queen') m.t = Math.min(m.t, SURF_T - 1.5);   // бьют — огрызается ещё немного, потом уходит
    return { dmg: r.dmg, kill: false };
  }
  aimPoint(from: pc.Vec3, maxSq: number): pc.Vec3 | null {
    let best: pc.Vec3 | null = null, bd = maxSq;
    for (const m of this.near) {
      if (!this.up(m)) continue;
      const p = this.pos(m, this.hgt(m) * 0.5), d = p.clone().sub(from).lengthSq();
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  /** Дрон 08.11: кто сейчас бьётся с лордом — для боя без лорда (закрыл игру в бою). */
  fightSnap(): { lvl: number; hp: number; max: number; atk: number; def: number; boss?: number }[] {
    const hd = this.h.heroDir();
    return this.near.filter((m) => (m.mode === 'hunt' || m.mode === 'rise' || m.mode === 'surf') && m.hp > 0 && this.arc(m.dir, hd) < 30).map((m) => ({ lvl: m.k.lvl, hp: Math.round(m.hp), max: m.k.hp, atk: m.k.atk, def: m.k.def }));
  }
  engaged(): boolean {
    const hd = this.h.heroDir();
    for (const m of this.near) if ((m.mode === 'hunt' || m.mode === 'rise' || m.mode === 'surf') && this.arc(m.dir, hd) < 30) return true;
    return false;
  }
  arrowHit(p: pc.Vec3, atk: number): boolean {
    for (const m of this.near) {
      if (!this.up(m)) continue;
      const v = p.clone().sub(this.pos(m)), hh = Math.max(0.4, Math.min(this.hgt(m), v.dot(m.dir)));
      if (v.sub(m.dir.clone().mulScalar(hh)).lengthSq() > (this.rad(m) + 0.3) ** 2) continue;
      this.takeHit(m, atk);
      return true;
    }
    return false;
  }
  private rad(m: Ank): number { return 0.87 * m.k.sc; }
  private reach(m: Ank): number { return 1.6 * m.k.sc; }
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean } } | null {
    const hp = this.h.heroPos();
    let best: Ank | null = null, bd = 40;
    for (const m of this.near) {
      if (!this.up(m)) continue;
      const d = this.pos(m).distance(hp);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return { pos: () => this.pos(m), alive: () => this.up(m), hit: (atk) => this.takeHit(m, atk) };
  }
  targets(): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number }[] {
    const out = [];
    for (const m of this.near) {
      if (!this.up(m)) continue;
      out.push({ pos: () => this.pos(m), at: () => this.pos(m), alive: () => this.up(m), hit: (atk: number) => this.takeHit(m, atk), h: this.hgt(m), r: this.rad(m) });
    }
    return out;
  }
  heroLost(): void { for (const m of this.near) if (m.mode === 'hunt' || m.mode === 'rise') this.set(m, 'back'); else if ((m.z === 'guard' || m.z === 'queen') && m.mode === 'surf') this.set(m, 'back'); }

  private makeSlot(): Slot | null {
    if (!this.res) return null;
    const model = this.res.instantiateRenderEntity({ castShadows: Q_LEVEL >= 2, receiveShadows: false });
    const ms = model.getLocalScale();
    model.setLocalScale(ms.x * ANK_SC, ms.y * ANK_SC, ms.z * ANK_SC);
    const holder = new pc.Entity('kw-ankheg', this.h.app);
    holder.addChild(model);
    this.h.app.root.addChild(holder);
    holder.enabled = false;
    return { holder, owner: -1, lunge: 0, rig: new AnkRig(model) };
  }
  private mound(m: Ank): pc.Entity {
    const H = this.h, e = new pc.Entity('kw-ank-mound', H.app);
    e.addChild(this.mesh('kw-ank-m', this.moundMesh!, this.soil!));
    // несколько комьев, вывороченных на горбу (вращаются вместе с бугром)
    const RS = rng(0x51a7 + m.i * 977);
    for (let k = 0; k < 6; k++) {
      const c = this.mesh('kw-ank-c', this.clodMesh!, this.clodMat!), a = RS() * Math.PI * 2, r = 0.5 + RS() * 0.9;
      const s = 0.14 + RS() * 0.18;
      c.setLocalPosition(Math.sin(a) * r * 1.1, 0.55 * (1 - r / 1.6) + 0.05, Math.cos(a) * r * 1.4 + 0.3);
      c.setLocalScale(s, s, s);
      c.setLocalEulerAngles(RS() * 360, RS() * 360, RS() * 360);
      e.addChild(c);
    }
    e.enabled = false;
    H.app.root.addChild(e);
    return e;
  }
  /** След: рыхлая полоса земли — плоский бугор, медленно оседает. */
  private clod(d: pc.Vec3, fwd: pc.Vec3, k: number): void {
    const H = this.h;
    if (this.trail.length < TRAIL_N) {
      const e = this.mesh('kw-ank-trail', this.moundMesh!, this.soil!);
      H.app.root.addChild(e);
      this.trail.push({ e, age: TRAIL_LIFE, s: 1 });
    }
    const c = this.trail[this.trailI++ % this.trail.length]!;
    c.age = 0; c.s = (0.75 + Math.random() * 0.3) * k; c.e.enabled = true;
    c.e.setPosition(d.clone().mulScalar(H.R + H.ground(d) - 0.04));
    H.orient(c.e, d, (Math.random() - 0.5) * 20, fwd);
  }
  /** Вылезает — комья земли разлетаются в стороны. */
  private burst(m: Ank): void {
    const H = this.h;
    if (!this.clodMesh || !this.clodMat) return;
    const up = m.dir.clone(), base = m.dir.clone().mulScalar(H.R + H.ground(m.dir) + 0.3), [a, b] = this.basis(m.dir);
    for (let k = 0; k < 9; k++) {
      if (this.bits.length < BURST_N) {
        const e = this.mesh('kw-ank-bit', this.clodMesh, this.clodMat);
        H.app.root.addChild(e);
        this.bits.push({ e, age: 9, p: new pc.Vec3(), v: new pc.Vec3(), up: new pc.Vec3(), spin: new pc.Vec3(), s: 1 });
      }
      const bt = this.bits[this.bitI++ % this.bits.length]!, ang = Math.random() * Math.PI * 2, sp = (2.5 + Math.random() * 3.5) * this.sc(m) / ANK_SC;
      bt.age = 0; bt.p.copy(base); bt.up.copy(up);
      bt.v.copy(a.clone().mulScalar(Math.cos(ang) * sp)).add(b.clone().mulScalar(Math.sin(ang) * sp)).add(up.clone().mulScalar(4 + Math.random() * 4));
      bt.spin.set(Math.random() * 400 - 200, Math.random() * 400 - 200, Math.random() * 400 - 200);
      bt.s = (0.18 + Math.random() * 0.22) * this.sc(m) / ANK_SC;
      bt.e.setLocalScale(bt.s, bt.s, bt.s);
      bt.e.enabled = true;
    }
  }
  private free(m: Ank): void { if (m.slot >= 0) { this.pool[m.slot]!.owner = -1; this.pool[m.slot]!.holder.enabled = false; m.slot = -1; } }

  private scan(hd: pc.Vec3): void {
    const now = Date.now();
    this.near = [];
    for (const m of this.list) {
      const d = this.varc(m.home, hd);
      if (d < ACT_R) { this.near.push(m); continue; }
      if (m.mode !== 'dead' || now > m.respawnAt) this.reset(m);
      this.free(m);
      if (m.mound) m.mound.enabled = false;
    }
    if (!this.near.length) return;
    if (!this.res) { if (!this.loading) { this.loading = true; void this.h.loadGlb(ANK_URL).then((r) => { if (r && !this.destroyed) this.res = r; }); } return; }
    // модели — тем, кто наверху или вылезает (ближние первыми); стражи и Царица стоят наверху всегда
    const want = this.near.filter((m) => {
      const d = this.varc(m.dir, hd);
      if (m.mode === 'dead') return m.t < 20 && d < SHOW_R;
      if (m.z === 'guard' || m.z === 'queen') return d < SHOW_R;
      return m.mode === 'rise' || m.mode === 'surf' || m.mode === 'dive' || (m.mode === 'hunt' && d < 12);
    }).sort((a, b) => this.varc(a.dir, hd) - this.varc(b.dir, hd)).slice(0, POOL);
    for (const m of this.near) if (m.slot >= 0 && !want.includes(m)) this.free(m);
    for (const m of want) {
      if (m.slot >= 0) continue;
      let si = this.pool.findIndex((s) => s.owner < 0);
      if (si < 0 && this.pool.length < POOL) { const s = this.makeSlot(); if (s) { this.pool.push(s); si = this.pool.length - 1; } }
      if (si >= 0) { this.pool[si]!.owner = m.i; this.pool[si]!.lunge = 0; m.slot = si; }
    }
  }
  private reset(m: Ank): void {
    const stand = m.z === 'guard' || m.z === 'queen';
    m.dir = m.home.clone(); m.mode = stand ? 'post' : 'roam'; m.t = 0; m.emerge = stand ? 1 : 0; m.hp = m.k.hp;
    if (m.look) m.fwd = this.tanTo(m.dir, m.look) ?? m.fwd;
  }

  update(dt: number): void {
    if (!MAZE_ON || this.destroyed) return;
    try {
      const H = this.h, hd = H.heroDir(), atCape = nearCape(hd), atMz = nearMz(hd);
      if (!atCape && !atMz) {   // далеко — ничего не строим и не считаем
        if (this.root && this.root.enabled) this.root.enabled = false;
        if (this.near.length) { for (const m of this.list) { this.free(m); if (m.mound) m.mound.enabled = false; } this.near = []; }
        for (const c of this.trail) c.e.enabled = false;
        for (const b of this.bits) b.e.enabled = false;
        return;
      }
      if (atCape && !this.capeBuilt) this.buildCape();
      if (atMz && !this.mzBuilt) this.buildMaze();
      const map = H.mapMode();
      if (this.root) this.root.enabled = atMz && !map;
      if (atMz && this.mzBuilt) {
        this.staffFrame(hd, map);
        this.tilesFrame(hd, map);
        this.tileT -= dt;
        if (this.tileT <= 0) { this.tileT = 1; const n = H.decorN?.(); if (n !== undefined && n !== this.decorSeen) this.clearMaze(); }   // декор, поставленный позже, — снова убрать
      }
      this.scanT -= dt;
      if (this.scanT <= 0) { this.scanT = 0.4; this.scan(hd); }
      const hp = H.heroPos(), safe = H.heroSafe() || !this.heroIn(hd);
      for (const m of this.near) {
        if (m.z === 'guard' || m.z === 'queen') this.thinkStand(m, dt, hd, hp, safe); else this.think(m, dt, hd, hp, safe);
        if (m.mode !== 'dead' && m.mode !== 'rise') this.spread(m, dt);
        this.draw(m, dt, hd, map);
      }
      for (const c of this.trail) {
        if (!c.e.enabled) continue;
        c.age += dt;
        if (c.age >= TRAIL_LIFE || map) { c.e.enabled = false; continue; }
        const k = c.age / TRAIL_LIFE;   // рыхлая полоса оседает: всё ниже, к концу уходит в землю
        c.e.setLocalScale(1.15 * c.s, 0.32 * c.s * (1 - k * 0.7), 1.0 * c.s);
      }
      for (const b of this.bits) {
        if (!b.e.enabled) continue;
        b.age += dt;
        if (b.age > 1.6 || map) { b.e.enabled = false; continue; }
        b.v.add(b.up.clone().mulScalar(-14 * dt));
        b.p.add(b.v.clone().mulScalar(dt));
        const d = b.p.clone().normalize(), g = H.R + H.ground(d);
        if (b.p.length() < g) { b.p.copy(d.mulScalar(g)); b.v.mulScalar(0.25); }
        b.e.setPosition(b.p);
        b.e.rotateLocal(b.spin.x * dt, b.spin.y * dt, b.spin.z * dt);
        if (b.age > 1.2) { const k = (1.6 - b.age) / 0.4; b.e.setLocalScale(b.s * k, b.s * k, b.s * k); }
      }
      this.tags(hd);
    } catch (e) { console.warn('[maze]', e); }
  }
  private queen(): Ank | null { return this.list.find((m) => m.z === 'queen') ?? null; }
  private staffFrame(hd: pc.Vec3, map: boolean): void {
    const H = this.h, st = this.staff, L = this.L;
    if (!st || !L) return;
    const cd = pat(MZ, L.gc[0], L.gc[1]), have = !!this.st.s || H.owned(MAZE_STAFF);
    st.enabled = !map && !this.st.s;
    if (this.light) this.light.enabled = !map && this.arc(hd, cd) < 70;
    if (st.enabled) {
      const tt = performance.now() / 1000;
      st.setPosition(cd.clone().mulScalar(H.R + H.ground(cd) + 2.65 + Math.sin(tt * 1.6) * 0.15));
      H.orient(st, cd, (tt * 40) % 360);
    }
    if (this.arc(hd, cd) < STAFF_R && !this.st.s && Date.now() - this.tookAt > 3000) {
      const q = this.queen();
      if (q && q.mode !== 'dead') {   // посох стережёт Царица
        if (Date.now() - this.queenWarn > 6000) { this.queenWarn = Date.now(); H.say('🪲 ' + t('k.maze_queen_guard')); }
        return;
      }
      this.tookAt = Date.now();
      this.st.s = Date.now(); this.save();
      H.take(MAZE_STAFF);
      if (have) H.say('🔮 ' + t('k.maze_staff_again'));   // KG-STAFF 27.11: о находке (дубовый посох, эксклюзив) пишет kingdoms.ts
    }
  }
  private tags(hd: pc.Vec3): void {
    const L = this.L;
    if (!this.mzBuilt || !L || !nearMz(hd)) return;
    const H = this.h, sh = 'text-align:center;text-shadow:0 1px 3px #000,0 0 6px #000';
    const dd = pat(MZ, L.door[0], L.door[1]), cd = pat(MZ, L.gc[0], L.gc[1]);
    if (this.arc(hd, dd) < 90) H.tag('maze-door', dd.clone().mulScalar(H.R + H.ground(dd) + MH + 2),
      `<div style="${sh};font:900 14px system-ui,sans-serif;color:#bfe9ff">${t('k.maze_name')}</div>`);
    if (!this.st.s && this.arc(hd, cd) < 34) H.tag('maze-staff', cd.clone().mulScalar(H.R + H.ground(cd) + 5.2),
      `<div style="${sh};font:900 13px system-ui,sans-serif;color:#ffe28a">🔮 ${t('k.maze_staff_tag')}</div>`);
  }

  /** Страж у выхода из круга и Царица: стоят наверху на месте; лорд близко — бросаются, отогнали — возвращаются на пост. */
  private thinkStand(m: Ank, dt: number, hd: pc.Vec3, hp: pc.Vec3, safe: boolean): void {
    const H = this.h, K = m.k;
    m.t += dt; m.flinch = Math.max(0, m.flinch - dt); m.rat = Math.max(0, m.rat - dt);
    const d = this.arc(m.dir, hd), home = this.arc(m.dir, m.home), p0 = m.dir.clone(), heroHome = this.arc(hd, m.home);
    this.voice(m, dt, d);
    if (m.mode !== 'dead') m.emerge = 1;
    const rc = this.reach(m);
    switch (m.mode) {
      case 'post':
        if (m.look) { const f = this.tanTo(m.dir, m.look); if (f) m.fwd.lerp(m.fwd, f, Math.min(1, dt * 2)).normalize(); }
        if (m.z === 'queen' && d < 40) this.face(m, hp, dt * 0.5);   // Царица следит за лордом
        if (!safe && d < K.sense * (H.sightMul?.() ?? 1) && heroHome < K.leash + rc + 4) { this.set(m, 'surf'); m.swingT = -0.4; m.hitDone = false; this.sound(m, 'shriek', d, 1, m.z === 'queen' ? 0.6 : 1); m.rat = 1.4; }
        break;
      case 'surf':
        if (safe || heroHome > K.leash + rc + 10 || d > LOSE) { this.set(m, 'back'); break; }
        if (d > rc * 0.7 && home < K.leash) this.step(m, hd, CHASE, dt, true); else this.face(m, hp, dt);
        if (home >= K.leash) this.face(m, hp, dt);
        if (m.swingT > 0 || d < rc + 1.5) m.swingT += dt;
        if (m.swingT > SWING) { m.swingT = 0; m.hitDone = false; }
        if (m.swingT > SWING * 0.3 && m.swingT - dt <= SWING * 0.3) this.sound(m, 'snip', d, 1);
        if (m.swingT > SWING * 0.55 && !m.hitDone) {
          m.hitDone = true;
          if (!safe && d < rc && !H.heroJumping()) H.hurtHero(H.dmg(K.atk * (H.mobK?.() ?? 1), H.heroDef()).dmg, t('k.ank_won'));
        }
        break;
      case 'back':
        if (!safe && d < K.sense * 0.7 && heroHome < K.leash + rc) { this.set(m, 'surf'); break; }
        if (home < 1.5 || (!this.step(m, m.home, WALK, dt, true) && m.t > 4)) { this.set(m, 'post'); m.hp = Math.min(K.hp, m.hp + K.hp * 0.5); if (home > 6) m.dir = m.home.clone(); }
        break;
      case 'dead':
        if (Date.now() > m.respawnAt) this.reset(m);
        break;
      default:
        this.set(m, 'post');
    }
    m.spd = dt > 0 ? this.arc(p0, m.dir) / dt : 0;
  }
  private think(m: Ank, dt: number, hd: pc.Vec3, hp: pc.Vec3, safe: boolean): void {
    const H = this.h, K = m.k;
    m.t += dt; m.cd = Math.max(0, m.cd - dt); m.flinch = Math.max(0, m.flinch - dt); m.rat = Math.max(0, m.rat - dt);
    const d = this.arc(m.dir, hd), home = this.arc(m.dir, m.home), p0 = m.dir.clone();
    this.voice(m, dt, d);
    m.emerge = Math.max(0, Math.min(1, m.emerge + (m.mode === 'rise' ? dt / RISE_T : m.mode === 'surf' ? dt * 3 : m.mode === 'dead' ? 0 : -dt / DIVE_T)));
    const k = this.sc(m) / ANK_SC;
    const trail = (sp: number): void => { m.trailS += sp * dt; if (m.trailS > TRAIL_STEP * k) { m.trailS = 0; if (this.soil && d < SHOW_R && !this.underHedge(m, 0.3)) this.clod(m.dir, m.fwd, k); } };
    const popR = 0.95 * this.sc(m), strikeR = 1.55 * this.sc(m);
    switch (m.mode) {
      case 'roam':
        if (!safe && m.cd <= 0 && d < K.sense * (H.sightMul?.() ?? 1) && this.ok(m, hd, false)) { this.set(m, 'hunt'); this.sound(m, 'rattle', d, 0.7); m.rat = 1.4; break; }
        if (!m.goal || this.arc(m.dir, m.goal) < 1.5 || m.t > 12) {
          const [a, b] = this.basis(m.home), r = 4 + Math.random() * 14, ang = Math.random() * Math.PI * 2;
          const g = m.home.clone().add(a.mulScalar(Math.cos(ang) * r / H.R)).add(b.mulScalar(Math.sin(ang) * r / H.R)).normalize();
          m.goal = this.ok(m, g, false) ? g : m.home.clone(); m.t = 0;
        }
        if (this.step(m, m.goal, ROAM, dt)) trail(ROAM);
        break;
      case 'hunt':
        if (safe || d > LOSE || home > K.leash) { this.set(m, 'back'); m.cd = CD_T; break; }
        if (d < popR && !this.underHedge(m, 1.2) && !this.busyTop(m)) { this.set(m, 'rise'); this.face(m, hp, 1); H.trick?.('shake', this.pos(m, this.hgt(m) * 0.3), 1, m.fwd); this.sound(m, 'shriek', d, 1.1); m.rat = 1.5; this.burst(m); break; }
        if (this.step(m, hd, BURROW, dt)) { trail(BURROW); m.t = 0; } else if (m.t > 3) { this.set(m, 'back'); m.cd = CD_T; }
        break;
      case 'rise':
        this.face(m, hp, dt);
        if (m.emerge >= 1) {
          // вылезла: лорд ещё рядом — клешни снимают четверть полного запаса жизни
          if (!safe && d < strikeR) {
            const dmg = Math.max(1, Math.round((H.heroMaxHp?.() ?? 100) * ANK_PCT));
            H.hurtHero(dmg, t('k.ank_won'));
            H.floatText(hp.clone().add(hd.clone().mulScalar(2.6)), `-${dmg}`, '#ff6a5a', true);
          }
          this.set(m, 'surf'); m.swingT = -0.6; m.hitDone = false;
        }
        break;
      case 'surf': {
        // бежит на лапах за лордом (в Лабиринте — по коридорам); дотянулся — режет серпами
        const rc = this.reach(m);
        if (!safe && d > rc * 0.7 && d < LOSE && this.step(m, hd, CHASE, dt, true)) { /* бежит */ } else this.face(m, hp, dt);
        if (m.swingT > 0 || d < rc + 1.5) m.swingT += dt;
        if (m.swingT > SWING) { m.swingT = 0; m.hitDone = false; }
        if (m.swingT > SWING * 0.3 && m.swingT - dt <= SWING * 0.3) this.sound(m, 'snip', d, 1);
        if (m.swingT > SWING * 0.55 && !m.hitDone) {
          m.hitDone = true;
          if (!safe && d < rc && !H.heroJumping()) H.hurtHero(H.dmg(K.atk * (H.mobK?.() ?? 1), H.heroDef()).dmg, t('k.ank_won'));
        }
        if (m.t > SURF_T || safe || d > LOSE) { this.set(m, 'dive'); m.cd = CD_T; this.sound(m, 'rattle', d, 0.8); m.rat = 1; }
        break;
      }
      case 'dive':
        if (m.emerge <= 0) { this.set(m, safe || d > K.sense ? 'back' : 'hunt'); m.cd = CD_T; }
        break;
      case 'back':
        if (!safe && m.cd <= 0 && d < K.sense * 0.7) { this.set(m, 'hunt'); break; }
        if (home < 2 || !this.step(m, m.home, BURROW * 0.6, dt)) { this.set(m, 'roam'); m.hp = Math.min(K.hp, m.hp + K.hp * 0.5); }
        else trail(BURROW * 0.6);
        break;
      case 'dead':
        if (Date.now() > m.respawnAt) this.reset(m);
        break;
      default:
        this.set(m, 'roam');
    }
    m.spd = dt > 0 ? this.arc(p0, m.dir) / dt : 0;
  }
  // ── звуки: щёлкает, трещит и стрекочет; громче вблизи ──
  private sound(m: Ank, k: AnkSound, d: number, g = 1, rate = 1): void {
    if (!this.snd || d > HEAR_R || this.h.mapMode()) return;
    const under = m.emerge < 0.3 && m.mode !== 'dead' ? 0.55 : 1;   // из-под земли глуше
    this.snd.play(k, g * under * (1 - d / HEAR_R) ** 1.5, rate * (under < 1 ? 0.8 : 1) * (m.z === 'queen' ? 0.75 : 1));
  }
  private voice(m: Ank, dt: number, d: number): void {
    if (m.mode === 'dead' || d > HEAR_R) return;
    m.sndT -= dt;
    if (m.sndT > 0) return;
    const up = m.mode === 'surf' || m.mode === 'rise', hunt = m.mode === 'hunt', post = m.mode === 'post' || m.mode === 'back';
    m.sndT = up ? 0.6 + Math.random() * 1.1 : hunt ? 1.2 + Math.random() * 1.8 : post ? 3 + Math.random() * 5 : 4 + Math.random() * 7;
    const r = Math.random();
    if (up) { const k: AnkSound = r < 0.4 ? 'click' : r < 0.7 ? 'rattle' : 'chirp'; this.sound(m, k, d); if (k === 'rattle') m.rat = 1.2; }
    else if (hunt) this.sound(m, r < 0.6 ? 'click' : 'rattle', d, 0.8);
    else if (post) { this.sound(m, r < 0.5 ? 'click' : 'chirp', d, 0.5); if (r > 0.7) m.rat = 0.8; }
    else this.sound(m, r < 0.5 ? 'chirp' : 'click', d, 0.45);
  }
  private basis(d: pc.Vec3): [pc.Vec3, pc.Vec3] { const a = this.anyTan(d); return [a, new pc.Vec3().cross(d, a).normalize()]; }

  private draw(m: Ank, dt: number, hd: pc.Vec3, map: boolean): void {
    const H = this.h, d = this.varc(m.dir, hd), k = this.sc(m) / ANK_SC;
    // бугор: под землёй и пока вылезает/уходит; под кустом не виден
    const mv = !map && m.mode !== 'dead' && m.emerge < 0.95 && d < SHOW_R && !!this.moundMesh && !this.underHedge(m, 0.2);
    if (mv && !m.mound) m.mound = this.mound(m);
    if (m.mound) {
      if (m.mound.enabled !== mv) m.mound.enabled = mv;
      if (mv) {
        const tt = performance.now() / 1000, rise = m.mode === 'rise' ? m.emerge : 0;
        const mov = Math.min(1, m.spd / BURROW);   // ползёт — горб вздымается и «дышит», стоит — оседает
        const breathe = 1 + Math.sin(tt * (m.mode === 'hunt' ? 11 : 4) + m.i) * (0.05 + 0.1 * mov);
        const sx = (1 + rise * 0.6) * k * 1.25, sy = (0.55 + 0.45 * mov + rise * 0.8) * breathe * k * 1.25, sz = (1 + 0.15 * mov + rise * 0.3) * k * 1.25;
        m.mound.setPosition(m.dir.clone().mulScalar(H.R + H.ground(m.dir) - 0.06));
        H.orient(m.mound, m.dir, 0, m.fwd);
        if (m.mode === 'rise') m.mound.rotateLocal(Math.sin(tt * 37) * 3, 0, Math.sin(tt * 29) * 3);   // земля трясётся
        m.mound.setLocalScale(sx, sy, sz);
      }
    }
    if (m.slot < 0) return;
    const sl = this.pool[m.slot]!, h = sl.holder;
    const vis = !map && m.emerge > 0.02 && d < SHOW_R && !(m.mode === 'dead' && m.t > 20);
    if (h.enabled !== vis) h.enabled = vis;
    if (!vis) return;
    const fall = m.mode === 'dead' ? Math.min(1, m.t / 0.8) : 0;
    h.setPosition(this.pos(m, -0.3 * fall));
    H.orient(h, H.tilt ? H.tilt(h, m.dir, m.fwd, k) : m.dir, 0, m.fwd);   // MOB-TILT
    h.setLocalScale(k, k, k);
    const atk = m.mode === 'surf' && m.swingT > 0;
    sl.lunge += ((atk ? Math.max(0, Math.sin(Math.min(1, m.swingT / (SWING * 0.7)) * Math.PI)) : 0) - sl.lunge) * Math.min(1, dt * 10);
    sl.rig.update(dt, m.mode === 'surf' || m.mode === 'back' ? m.spd : 0, { atk: atk ? m.swingT / SWING : 0, rattle: Math.min(1, m.rat), roar: m.mode === 'rise' ? 1 : 0, dead: m.mode === 'dead' });
    const e = m.emerge, lean = -48 * (1 - e) * (1 - e) + 10 * sl.lunge - 14 * Math.min(1, m.flinch / 0.2);
    if (fall > 0) h.rotateLocal(0, 0, 160 * fall * fall * (3 - 2 * fall));   // на спину, лапами вверх
    else if (Math.abs(lean) > 0.5) h.rotateLocal(lean, 0, 0);
    if (m.mode === 'rise') { const tt = performance.now() / 1000; h.rotateLocal(Math.sin(tt * 31) * 4, 0, Math.sin(tt * 27) * 4); }   // продирается сквозь землю
    if (m.mode !== 'dead' && m.emerge > 0.7 && d < 60) {
      H.tag('ank' + m.slot, this.pos(m, this.hgt(m) + 0.9),
        `<div style="font:900 14px system-ui,sans-serif;color:${m.z === 'queen' ? '#ffb070' : '#ffd9a8'};text-align:center;text-shadow:0 1px 3px #000,0 0 8px #000">🪲 ${mobName(this.name(m), m.k.lvl, m)}</div>`
        + (m.hp < m.k.hp || m.mode === 'surf' ? H.hpBar(m.hp, m.k.hp, 'linear-gradient(90deg,#3a2410,#c07a2a)') : ''));
    }
  }

  /** Для карты мира: где Лабиринт (центр круга). */
  center(): pc.Vec3 { const L = this.L; return L ? pat(MZ, L.gc[0], L.gc[1]) : MZ.O.clone(); }
  info(): Record<string, unknown> {
    const hd = this.h.heroDir(), [x, y] = pxy(MZ, hd), q = this.queen(), L = this.L;
    return { on: MAZE_ON, cape: this.capeBuilt, maze: this.mzBuilt, staff: !!this.st.s, x: Math.round(x), y: Math.round(y), inside: this.inside(hd), inHedge: L ? inHedgeL(L, x, y, 0) : null, n: this.list.length,
      tiles: this.tiles.length, tilesBuilt: this.tiles.filter((tl) => tl.e).length, cells: L ? L.mask.reduce((a, b) => a + b, 0) : 0, gc: L?.gc, door: L?.door, exits: L?.exits.length,
      queen: q ? { mode: q.mode, hp: Math.round(q.hp) } : null,
      modes: this.list.reduce((o, m) => { const k2 = m.z + ':' + m.mode; o[k2] = (o[k2] || 0) + 1; return o; }, {} as Record<string, number>) };
  }
  /** Для робота: точка плоскости Лабиринта. */
  at(x: number, y: number): pc.Vec3 { return pat(MZ, x, y); }
  /** Для робота: путь от входа до круга по клеткам (поиск в ширину по открытым стенкам). */
  path(): [number, number][] {
    const L = this.lay();
    const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
    const ek = (i: number, j: number, a: number, b: number): number => a > 0 ? cid(i, j) * 2 : a < 0 ? cid(i - 1, j) * 2 : b > 0 ? cid(i, j) * 2 + 1 : cid(i, j - 1) * 2 + 1;
    const [si, sj] = cellOf(L.door[0], L.door[1]);
    let start = -1, bd = 1e9;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const i = si + a, j = sj + b; if (i < 0 || j < 0 || i >= G || j >= G || !L.mask[cid(i, j)]) continue; const d = Math.hypot(L.cellC[cid(i, j) * 2]! - L.door[0], L.cellC[cid(i, j) * 2 + 1]! - L.door[1]); if (d < bd) { bd = d; start = cid(i, j); } }
    if (start < 0) return [];
    const prev = new Map<number, number>([[start, -1]]), q = [start];
    for (let h = 0; h < q.length; h++) {
      const c = q[h]!, i = c % G, j = (c / G) | 0;
      if (L.glade[c]) { const out: [number, number][] = []; let k = c; while (k >= 0) { out.unshift([L.cellC[k * 2]!, L.cellC[k * 2 + 1]!]); k = prev.get(k)!; } return out; }
      for (const [a, b] of N4) {
        const ii = i + a, jj = j + b, n = cid(ii, jj);
        if (ii < 0 || jj < 0 || ii >= G || jj >= G || !L.mask[n] || prev.has(n)) continue;
        if (!(L.open.has(ek(i, j, a, b)) || (L.glade[c] && L.glade[n]) || (L.clear[c] && L.clear[n]))) continue;
        prev.set(n, c); q.push(n);
      }
    }
    return [];
  }
  destroy(): void {
    this.destroyed = true;
    try { this.root?.destroy(); } catch { /* */ }
    for (const s of this.pool) { try { s.holder.destroy(); } catch { /* */ } }
    this.snd?.destroy(); this.snd = null;
    for (const m of this.list) { try { m.mound?.destroy(); } catch { /* */ } m.mound = null; }
    for (const c of this.trail) { try { c.e.destroy(); } catch { /* */ } }
    for (const b of this.bits) { try { b.e.destroy(); } catch { /* */ } }
    this.pool = []; this.trail = []; this.bits = []; this.root = null; this.tiles = [];
  }
}

// Дрон 01.11: звери открытого мира для двойника — порт spawnWalkers/walkerWp/walkerPathAt (client/src/kingdom-world.ts:4783-4900).
// Состав и маршруты ходоков детерминированы (WALKER_SEED) и одинаковы у всех клиентов: двойник идёт туда, где зверь сейчас
// по расписанию у игроков, и бьёт того же зверя (ключ 'w'+seed, как mobKey клиента). Время — Date.now() сервера (srvDt клиента).
import fs from 'fs';
import { oceanScore, parcelAt, GRAVE_PID, POINTS, R } from './quests-geo.mjs';

const GEO = JSON.parse(fs.readFileSync(new URL('./quests-data/geo.json', import.meta.url), 'utf8'));
const SEEDS = (() => { const b = Buffer.from(GEO.seeds, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); })();
const WALKER_N = 180, WALKER_SEED = 0x5eed2809, PLATES = 10, ALPHA_EVERY = 36, WOLF_FAST = 3, MOB_DRY = 2;
const ISLE_R = Number(GEO.ISLE_R) || 150, ISLE_MOAT = Number(GEO.ISLE_MOAT) || 100, GRAVE_COS = Math.cos(0.17);

const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function rng(seed) {   // mulberry32 — KingdomWorld.rng
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function basis(c) {
  let t1 = [0 - c[0] * c[1], 1 - c[1] * c[1], 0 - c[2] * c[1]];
  if (t1[0] * t1[0] + t1[1] * t1[1] + t1[2] * t1[2] < 1e-4) t1 = [1 - c[0] * c[0], 0 - c[1] * c[0], 0 - c[2] * c[0]];
  t1 = nrm(t1);
  return [t1, nrm(crs(c, t1))];
}
function off(c, t1, t2, a, dist) {
  const g = dist / R, ca = Math.cos(a), sa = Math.sin(a), cg = Math.cos(g), sg = Math.sin(g);
  return nrm([0, 1, 2].map((i) => c[i] * cg + (t1[i] * ca + t2[i] * sa) * sg));
}
const graveC = [SEEDS[GRAVE_PID * 4], SEEDS[GRAVE_PID * 4 + 1], SEEDS[GRAVE_PID * 4 + 2]];
const inTomb = (d) => dot(d, graveC) > GRAVE_COS && parcelAt(d) === GRAVE_PID;
const wet = (d) => oceanScore(d) < MOB_DRY;

let W = null;
/** Все ходоки: { key, home, t1, t2, seed, D, rad, runner, deer, alpha }. */
export function walkers() {
  if (W) return W;
  W = [];
  const plates = [], ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < PLATES; i++) { const y = 1 - ((i + 0.5) / PLATES) * 2, r = Math.sqrt(Math.max(0, 1 - y * y)), th = i * ga; plates.push(nrm([Math.cos(th) * r, y, Math.sin(th) * r])); }
  const isle = POINTS.isle, Rn = rng(WALKER_SEED);
  for (let i = 0; i < WALKER_N; i++) {
    let home;
    if (i % 5 < 2) { const pl = plates[i % PLATES], [a1, a2] = basis(pl); const a = Rn() * Math.PI * 2; home = off(pl, a1, a2, a, 60 + Rn() * 200); }
    else { const z = Rn() * 2 - 1, ph = Rn() * Math.PI * 2, r = Math.sqrt(1 - z * z); home = [r * Math.cos(ph), z, r * Math.sin(ph)]; }
    if (isle && Math.acos(Math.max(-1, Math.min(1, dot(home, isle)))) * R < ISLE_R + ISLE_MOAT + 250) home = home.map((v) => -v);
    const [h1, h2] = basis(home);
    if (inTomb(home) || [0, 1, 2, 3, 4, 5, 6, 7].some((q) => inTomb(off(home, h1, h2, q * Math.PI / 4, 85)))) home = home.map((v) => -v);
    const [t1, t2] = basis(home);
    const runner = Rn() < 0.3, seed = (Rn() * 4294967296) >>> 0, deer = i % 2 === 1;
    W.push({ key: 'w' + seed, home, t1, t2, seed, runner, deer, alpha: !deer && i % ALPHA_EVERY === ALPHA_EVERY / 2, D: runner ? 12 : 22, rad: runner ? 75 : 45 });
  }
  return W;
}
function wp(w, k) {
  const r = rng(w.seed ^ Math.imul(k | 0, 0x9E3779B1));
  const a = r() * Math.PI * 2, d = w.rad * Math.sqrt(r()), run = r() < (w.runner ? 0.75 : 0.18);
  let p = off(w.home, w.t1, w.t2, a, d);
  for (const k2 of [0.6, 0.3, 0]) { if (!wet(p)) break; p = off(w.home, w.t1, w.t2, a, d * k2); }
  return { p, run };
}
/** Где зверь по расписанию в момент T (сек): единичный вектор [x,y,z]. */
export function walkerAt(w, T) {
  const x = T / w.D, k = Math.floor(x), f = x - k, A = wp(w, k), B = wp(w, k + 1);
  const dist = Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1], A.p[2] - B.p[2]) * R;
  const v = A.run ? 6.2 * (w.deer || w.skel ? 1 : WOLF_FAST) : 1.9;
  const mf = Math.max(0.25, Math.min(1, dist / (v * w.D))), u = Math.min(1, f / mf), e = u * u * (3 - 2 * u);
  return nrm([0, 1, 2].map((i) => A.p[i] + (B.p[i] - A.p[i]) * e));
}
/** Логово на суше (не в воде) — по нему двойник и ищет зверя. */
export const walkerDry = (w) => !wet(w.home);

// Скелеты кладбищ Острова Нубов — порт spawnSkels (KW:12098-12118): сид 0x5ce1e7, дома вокруг кладбищ (их центры присылает клиент).
const SKEL_N = 30, BOSS_N = 3, GRAVE_VIS = 20;
let SK = null, skFor = '';
export function skeletons(graves) {
  const key = JSON.stringify(graves || []);
  if (SK && skFor === key) return SK;
  SK = []; skFor = key;
  if (!graves || !graves.length) return SK;
  const Rn = rng(0x5ce1e7);
  const add = (home, t1, t2, rad, boss) => { const seed = (Rn() * 4294967296) >>> 0; SK.push({ key: 'w' + seed, home, t1, t2, seed, runner: false, skel: true, boss, D: 16, rad }); };
  for (const g0 of graves) {
    const g = nrm(g0), [t1, t2] = basis(g);
    for (let i = 0; i < SKEL_N; i++) { const a = Rn() * Math.PI * 2; add(off(g, t1, t2, a, 4 + Rn() * (GRAVE_VIS * 0.4)), t1, t2, GRAVE_VIS * 0.35, false); }
    for (let i = 0; i < BOSS_N; i++) add(i ? off(g, t1, t2, i * 2.4, 7) : g, t1, t2, 4, true);
  }
  return SK;
}

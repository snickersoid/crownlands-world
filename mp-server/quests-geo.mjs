// mp-server/quests-geo.mjs — Джарвис 17.10 (квесты): география и время для квестов на сервере.
// Гектар под точкой — порт LandParcels.parcelAt/lookup (client/src/environment/land-parcels.ts:151, :204-245: warp + взвешенный
// Вороной по запечённым семенам land-seeds.ts + поправка «кусок гектара за проливом» по четвертям шара contOf KW:13428).
// Океан — порт oceanScore (KW:7392-7412) по параметрам, снятым с настоящего клиента (ferry/geo/geo1.out.json, паром 16.10).
// Зоны: остров (isleC, ISLE_R+50), материки (NL_GEO.region), Могильник (гектар 64), королевское месторождение (центр
// dep-владения, DEP_R KW:41 + запас), причалы (ferry.ts PIERS, 30 ед.), свой участок (kgEstR SRV:739).
// Ночь — порт workersNightAt (KW:12937-12942), кровавая луна — bloodMoon (KW:2785-2790), сутки мира GAME_DAY_SEC (KW:757).
// Периоды квестов — по Москве (UTC+3): сутки с 00:00, неделя с понедельника (ключ ISO 2026-W42), сезон — 28 суток от 28.09.2026 12:00.
// Данные — quests-data/geo.json (собирает /root/work/quests/srv/mkgeo.py), края материков — NL_GEO из new-lands.mjs (как AG:80).
import fs from 'fs';

const GEO = JSON.parse(fs.readFileSync(new URL('./quests-data/geo.json', import.meta.url), 'utf8'));
let NLG = null;
try { NLG = JSON.parse(fs.readFileSync(new URL('./new-lands.mjs', import.meta.url), 'utf8').match(/const NL_GEO = (\{.*?\});\n/s)[1]); }
catch (e) { console.error('[quests] NL_GEO не прочитан — края материков по четвертям шара:', e && e.message); }

export const R = Number(GEO.R) || 2400;
export const GRAVE_PID = Number(GEO.GRAVE_PID) || 64;
const N = 320;
const SEEDS = (() => { const b = Buffer.from(GEO.seeds, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); })();
if (SEEDS.length !== N * 4) throw new Error('quests-geo: семена гектаров не той длины ' + SEEDS.length);

export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cl = (x) => Math.max(-1, Math.min(1, x));
/** Расстояние по поверхности шара между направлениями (ед. мира). */
export const arc = (a, b) => Math.acos(cl(dot(a, b))) * R;

// ── океан и четверти шара (клиент: oceanScore KW:7392, contOf KW:13428) ──
const OC = GEO.ocean || { n: [], seas: [], belt: 240 };
const SN = (OC.n || []).map(norm);
const SEAS = (OC.seas || []).map((m) => [norm(m.c), Number(m.r) || 0]);
const BELT = Number(OC.belt) || 240;
const ISLE_C = norm(GEO.isleC || [0, 1, 0]);
const ISLE_R0 = Number(GEO.ISLE_R) || 150, MOAT = Number(GEO.ISLE_MOAT) || 100;
const CONT_REG = Array.isArray(GEO.contReg) ? GEO.contReg : [];
/** Глубина: < 0 — вода (как oceanScore клиента). */
export function oceanScore(d) {
  const x = d[0], y = d[1], z = d[2];
  const wob = 110 * Math.sin(4.1 * x + 2.3 * y + 0.7) * Math.cos(3.7 * z - 2.9 * x + 1.3) + 55 * Math.sin(9.3 * y + 6.1 * z + 2.1) + 22 * Math.sin(23 * x - 17 * z + 19 * y);
  let sc = Infinity;
  for (const n of SN) sc = Math.min(sc, Math.abs(Math.asin(cl(dot(d, n)))) * R - BELT);
  for (const [c, r] of SEAS) sc = Math.min(sc, Math.acos(cl(dot(d, c))) * R - r);
  let v = sc + wob;
  const dist = Math.acos(cl(dot(d, ISLE_C))) * R;
  if (dist < ISLE_R0 + MOAT) {
    v = Math.min(v, dist - ISLE_R0 - MOAT);
    const iw = 12 * Math.sin(7.3 * x + 5.1 * z + 1.7) + 7 * Math.sin(17 * y - 13 * x);
    v = Math.max(v, ISLE_R0 - dist + iw);
  }
  return v;
}
/** Четверть шара (материк), -1 — Остров Нубов с его проливом. */
export function contOf(d) {
  if (SN.length < 2) return -1;
  if (Math.acos(cl(dot(d, ISLE_C))) * R < ISLE_R0 + MOAT) return -1;
  return (dot(d, SN[0]) > 0 ? 1 : 0) + (dot(d, SN[1]) > 0 ? 2 : 0);
}

function warp(x, y, z) {   // land-parcels.ts warp — тот же «шум» границ
  const nx = Math.sin(5.1 * y + 2.3 * z + 0.4) + 0.5 * Math.sin(11.7 * z - 9.1 * x + 1.9) + 0.25 * Math.sin(23.1 * y + 17.3 * x);
  const ny = Math.sin(4.7 * z + 3.1 * x + 1.2) + 0.5 * Math.sin(12.3 * x + 8.3 * y + 0.7) + 0.25 * Math.sin(21.7 * z - 19.1 * y);
  const nz = Math.sin(5.9 * x - 2.7 * y + 2.8) + 0.5 * Math.sin(10.9 * y - 7.7 * z + 2.4) + 0.25 * Math.sin(24.3 * x + 15.9 * z);
  const A = 0.026;
  return [x + nx * A, y + ny * A, z + nz * A];
}
export const regionOfPid = (pid) => (NLG && Number.isInteger(pid) && pid >= 0 && NLG.region[pid]) || '';
function lookup(d) {
  const q = warp(d[0], d[1], d[2]);
  let b = 0, bv = -1e9;
  for (let i = 0, j = 0; i < N; i++, j += 4) { const v = q[0] * SEEDS[j] + q[1] * SEEDS[j + 1] + q[2] * SEEDS[j + 2] + SEEDS[j + 3]; if (v > bv) { bv = v; b = i; } }
  const c = contOf(d);
  if (c < 0 || !NLG) return b;
  const want = CONT_REG[c];
  if (!want || NLG.region[b] === want) return b;
  let best = -1; bv = -1e9;
  for (let i = 0, j = 0; i < N; i++, j += 4) {
    if (NLG.region[i] !== want) continue;
    const v = q[0] * SEEDS[j] + q[1] * SEEDS[j + 1] + q[2] * SEEDS[j + 2] + SEEDS[j + 3];
    if (v > bv) { bv = v; best = i; }
  }
  return best >= 0 ? best : b;
}
/** Номер гектара под направлением d (единичный вектор); -1 — вода (как parcelAt клиента). */
export function parcelAt(d) { return oceanScore(d) < 0 ? -1 : lookup(d); }

export const MAIN = ['bor', 'niva', 'kryazh'];
const CENTERS = {};
for (const k of ['bor', 'niva', 'kryazh', 'kagun']) if (NLG && NLG.centers && NLG.centers[k]) CENTERS[k] = norm(NLG.centers[k]);
const DEP = {};   // королевское месторождение — центр dep-владения материка (updateDeposits KW:15652-15660, снято с клиента)
for (const k in (GEO.deposits || {})) DEP[k] = norm(GEO.deposits[k]);
if (NLG && Array.isArray(NLG.domains)) for (const dm of NLG.domains) if (dm.dep && MAIN.includes(dm.region) && !DEP[dm.region]) DEP[dm.region] = norm(dm.c);
export const PIERS = Object.fromEntries(Object.entries(GEO.piers || {}).map(([k, v]) => [k, norm(v)]));
export const ISLE_RAD = ISLE_R0 + 50;                          // KW onIsle: ISLE_R + 40, плюс полоса берега
export const ROYAL_R = (Number(GEO.DEP_R) || 34) + 12;         // кольцо месторождения DEP_R (KW:41) + запас
export const PIER_R = 30;
// раунд 2 (TEST-2 С2): центр руин Кагуна, где живёт Сурмаг (findDarkCenter клиента KW:13889; снят с клиента — geo.json dark)
export const DARK = Array.isArray(GEO.dark) && GEO.dark.length === 3 ? norm(GEO.dark.map(Number)) : null;

function nearestCenter(d) {
  let best = '', bd = Infinity;
  for (const k in CENTERS) { const a = arc(d, CENTERS[k]); if (a < bd) { bd = a; best = k; } }
  return best;
}
/** Радиус своего участка (как kgEstR SRV:739; гибкий квадрат — по наибольшему радиусу). */
function plotR(es) {
  if (es.s) return Array.isArray(es.f) && es.f.length ? Math.max(50, ...es.f.map((v) => Number(v) || 0)) : 50;
  return 60 + 20 * Math.max(1, Math.min(6, Math.floor(Number(es.lv) || 1)));
}
/** Зоны точки d: { pid, reg, isle, main, tomb, royal, pier, plot }. es — поместье игрока (SRV kgEstClean) или null. */
export function zonesAt(d, es) {
  const z = { pid: -1, reg: '', isle: false, main: false, tomb: false, royal: false, pier: '', plot: false };
  if (arc(d, ISLE_C) < ISLE_RAD) { z.isle = true; z.reg = 'isle'; }
  else {
    z.pid = parcelAt(d);
    let r = regionOfPid(z.pid);
    if (!r || r === 'isle') { const c = contOf(d); r = (c >= 0 && CONT_REG[c]) || nearestCenter(d); }   // вода и пролив — край своей четверти
    z.reg = r;
    z.tomb = z.pid === GRAVE_PID;
    z.main = MAIN.includes(r);
    if (z.main && DEP[r]) z.royal = arc(d, DEP[r]) <= ROYAL_R;
  }
  for (const k in PIERS) if (arc(d, PIERS[k]) <= PIER_R) { z.pier = k; break; }
  if (es && Array.isArray(es.h) && es.h.length === 3) z.plot = arc(d, norm(es.h)) <= plotR(es);
  return z;
}
/** Центры для проверок и робота. */
export const POINTS = { isle: ISLE_C, dep: DEP, piers: PIERS, centers: CENTERS, dark: DARK };

// ── ночь и кровавая луна (Дрон 01.11: сутки 24 ч, в каждой точке время МСК — mskSunAng в kingdom-world.ts) ──
const DAY_MS = (Number(GEO.GAME_DAY_SEC) || 86400) * 1000;
const MSK_OFF = 3 * 3600 * 1000;
// Дрон 04.11 (вечер): ночь 22:00–08:00 МСК, солнце неравномерно (mskToSunH в kingdom-world.ts)
const MSK_DAY0 = 8, MSK_NIGHT0 = 22, SUN_DAWN = 6.11, SUN_DUSK = 17.9;
export function mskToSunH(m) {
  if (m >= MSK_DAY0 && m < MSK_NIGHT0) return SUN_DAWN + (m - MSK_DAY0) * (SUN_DUSK - SUN_DAWN) / (MSK_NIGHT0 - MSK_DAY0);
  return (SUN_DUSK + ((m - MSK_NIGHT0 + 24) % 24) * (24 - SUN_DUSK + SUN_DAWN) / (24 - MSK_NIGHT0 + MSK_DAY0)) % 24;
}
export const mskSunAng = (d, ms) => Math.atan2(0.5 * d[1] + 0.866 * d[2], d[0]) + (mskToSunH(((((ms + MSK_OFF) % DAY_MS) + DAY_MS) % DAY_MS) / DAY_MS * 24) / 24 - 0.5) * Math.PI * 2;
const WOLF_NIGHT = Number(GEO.WOLF_NIGHT) || 0.18;
export function nightAt(d, ms) {
  const a = mskSunAng(d, ms);
  const s = d[0] * Math.cos(a) + (0.5 * d[1] + 0.866 * d[2]) * Math.sin(a);
  return Math.max(0, Math.min(1, s * 2.2 + 0.12)) < WOLF_NIGHT;
}
export function bloodAt(d, ms) {
  if (!nightAt(d, ms)) return false;
  return ((Math.floor((ms + MSK_OFF) / DAY_MS - 0.5) % 3) + 3) % 3 === 0;   // сутки от полудня МСК
}
export const HOUSE_MIN = (GEO.EST_HOUSE_MIN || [3, 10, 30, 60, 120]).map((m) => m * 60000);   // EST_HOUSE_MS KW:2178

// ── периоды по Москве ──
const MSK = 3 * 3600000, DAYMS = 86400000;
export const dayKey = (t) => new Date(t + MSK).toISOString().slice(0, 10);
/** Начало недели (понедельник 00:00 МСК), мс. */
export function weekStart(t) {
  const d = new Date(t + MSK), wd = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - wd) - MSK;
}
/** Неделя ISO по московской дате: '2026-W42'. */
export function weekKey(t) {
  const d = new Date(t + MSK), wd = (d.getUTCDay() + 6) % 7;
  const th = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - wd + 3);   // четверг этой недели
  const y = new Date(th).getUTCFullYear();
  const j4 = new Date(Date.UTC(y, 0, 4)), th1 = Date.UTC(y, 0, 4 - ((j4.getUTCDay() + 6) % 7) + 3);
  return y + '-W' + String(1 + Math.round((th - th1) / (7 * DAYMS))).padStart(2, '0');
}
const SEASON0 = Date.UTC(2026, 8, 28, 9, 0, 0), SEASON_MS = 28 * DAYMS;   // 28.09.2026 12:00 МСК, год мира — 28 суток
export const seasonNo = (t) => Math.max(1, Math.floor((t - SEASON0) / SEASON_MS) + 1);
export const seasonKey = (t) => 'S' + seasonNo(t);

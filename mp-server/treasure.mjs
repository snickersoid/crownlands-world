// Олег 02.11: Сундук кладоискателя. Кому выдан — mp-data/treasure-grants.json ({ "<tg id>": ["zbt" | "phoenix" | "miner", …] },
// сервер перечитывает файл сам). Один сундук на игрока; за две и больше причин мест клада на карте вдвое больше.
// У каждого свои места (раскладка при первом открытии): большая часть на Кагуне, остальные по материкам людей.
// Часть мест — монеты на поверхности, часть надо копать лопатой; лопата лежит в зале Василиска (пещера, 1-й этаж).
// Находка — виртуальный CROWN мира (nlTreasureCrown в new-lands.mjs), не выводится. Состояние — mp-data/treasure.json.
// Клиент: client/src/treasure.ts, метки и раскопки в мире — «treasure» в kingdom-world.ts, лопата — cave.ts.
import fs from 'fs';
import zlib from 'zlib';
import * as G from './quests-geo.mjs';
import * as RC from './relief-core.mjs';

const SPOTS = 20;          // мест на сундук (за две причины — вдвое)
const FIND = 50;           // CROWN за находку
const FIND_CROWN_A = 0;   // Олег 02.11 (4): золота за находку нет, только CROWN (было 3к, до того 50к)
const KAGUN_K = 0.6;       // доля мест на Кагуне
const DIG_K = 0.55;        // доля мест под лопату
const NEAR = 14;           // ед. мира — лорд должен стоять у места
const GAP = 110;           // ед. мира — места не кучкуются
const BLOCK = new Set(['6522693092']);
const WHY = new Set(['zbt', 'phoenix', 'miner']);

let H = null;   // { dataDir, nl() }
let S = { p: {} };
let grants = {}, grantsM = 0, grantsT = 0, dirty = false;
let hs = null, hd = null;
const last = new Map();

function file(n) { return H.dataDir + '/' + n; }
function loadGrants() {
  const now = Date.now();
  if (now - grantsT < 5000) return;
  grantsT = now;
  try {
    const st = fs.statSync(file('treasure-grants.json'));
    if (st.mtimeMs === grantsM) return;
    const g = JSON.parse(fs.readFileSync(file('treasure-grants.json'), 'utf8'));
    const out = {};
    for (const id in g) {
      if (!/^\d{3,16}$/.test(id) || BLOCK.has(id) || !Array.isArray(g[id])) continue;
      const w = [...new Set(g[id].filter((x) => WHY.has(x)))];
      if (w.length) out[id] = w;
    }
    grants = out; grantsM = st.mtimeMs;
  } catch (e) { if (e && e.code !== 'ENOENT') console.error('[treasure] grants:', e.message); }
}
function save() {
  if (!dirty) return;
  dirty = false;
  try { fs.writeFileSync(file('treasure.json.tmp'), JSON.stringify(S)); fs.renameSync(file('treasure.json.tmp'), file('treasure.json')); }
  catch (e) { console.error('[treasure] save:', e.message); }
}
function steep(d) {
  if (!hs) return false;
  const f = new Array(32).fill(10);
  return RC.spread(hs, hd.n, hd.q, G.R, d, f) > 3.5;
}
function randDir() {
  for (;;) {
    const x = Math.random() * 2 - 1, y = Math.random() * 2 - 1, z = Math.random() * 2 - 1, l = Math.hypot(x, y, z);
    if (l > 0.05 && l <= 1) return [x / l, y / l, z / l];
  }
}
function spotOk(d, kagun, taken) {
  if (G.oceanScore(d) < 30) return false;
  const z = G.zonesAt(d, null);
  if (z.isle || z.tomb || z.pier || z.royal) return false;
  if (kagun ? z.reg !== 'kagun' : !G.MAIN.includes(z.reg)) return false;
  for (const o of taken) if (G.arc(d, o) < GAP) return false;
  return !steep(d);
}
function layout(n) {
  const nk = Math.round(n * KAGUN_K), taken = [], out = [];
  for (let i = 0; i < n; i++) {
    const kagun = i < nk;
    let d = null;
    for (let k = 0; k < 40000 && !d; k++) { const c = randDir(); if (spotOk(c, kagun, taken)) d = c; }
    if (!d) for (let k = 0; k < 40000 && !d; k++) { const c = randDir(); if (spotOk(c, kagun, [])) d = c; }
    if (!d) continue;
    taken.push(d);
    out.push({ d: d.map((v) => Math.round(v * 1e6) / 1e6), k: 0, got: 0 });
  }
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  const nd = Math.round(out.length * DIG_K);
  out.forEach((s, i) => { s.k = i < nd ? 1 : 0; });
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
function rec(id) {
  loadGrants();
  const why = grants[id];
  if (!why) return null;
  let r = S.p[id];
  const x2 = why.length >= 2;
  if (!r) { r = S.p[id] = { at: Date.now(), seen: 0, sh: 0, x2, s: layout(SPOTS * (x2 ? 2 : 1)) }; dirty = true; }
  else if (x2 && !r.x2) { r.x2 = true; r.s.push(...layout(SPOTS)); dirty = true; }   // вторая причина пришла позже — доложить мест
  return { r, why };
}
function view(id, x) {
  if (!x) return { ok: true, has: false };
  const { r, why } = x;
  return { ok: true, has: true, why, x2: !!r.x2, seen: !!r.seen, sh: !!r.sh,
    s: r.s.map((s, i) => ({ i, d: s.d, k: s.k, got: !!s.got })), n: r.s.filter((s) => s.got).length, c: G.POINTS.centers };
}

export function initTreasure(h) {
  H = h;
  try { S = JSON.parse(fs.readFileSync(file('treasure.json'), 'utf8')); if (!S || typeof S.p !== 'object') S = { p: {} }; }
  catch (e) { if (e && e.code !== 'ENOENT') console.error('[treasure] state:', e.message); S = { p: {} }; }
  try {
    const u8 = new Uint8Array(fs.readFileSync(new URL('./relief/relief-v1.bin', import.meta.url)));
    const h0 = RC.parseHeader(u8);
    if (h0) { const a = RC.decodeResiduals(new Uint8Array(zlib.inflateRawSync(u8.subarray(RC.RLF_HEAD, RC.RLF_HEAD + h0.clen))), h0.n); if (a) { hs = a; hd = h0; } }
  } catch (e) { console.warn('[treasure] рельеф не прочитан, крутизну не проверяю:', String(e).slice(0, 120)); }
  setInterval(save, 5000).unref?.();
  loadGrants();
  console.log('[treasure] сундуков:', Object.keys(grants).length, 'раскладок:', Object.keys(S.p).length);
}

/** Тело { id, op: view|seen|shovel|dig, i, pos:[x,y,z] }. */
export function kgTreasure(id, d) {
  id = String(id || '');
  const x = rec(id);
  const op = String(d.op || 'view');
  if (op === 'view' || !x) return view(id, x);
  const r = x.r;
  if (op === 'seen') { if (!r.seen) { r.seen = 1; dirty = true; } return view(id, x); }
  if (op === 'shovel') { if (!r.sh) { r.sh = 1; dirty = true; } return view(id, x); }
  if (op === 'dig') {
    const now = Date.now();
    if (now - (last.get(id) || 0) < 1500) return { ok: false, err: 'busy' };
    last.set(id, now);
    const i = Number(d.i), s = Number.isInteger(i) ? r.s[i] : null;
    if (!s) return { ok: false, err: 'bad' };
    if (s.got) return { ok: false, err: 'got' };
    const p = Array.isArray(d.pos) && d.pos.length === 3 && d.pos.every((v) => typeof v === 'number' && Number.isFinite(v)) ? G.norm(d.pos) : null;
    if (!p || G.arc(p, s.d) > NEAR) return { ok: false, err: 'far' };
    { const ce = H.ce && H.ce(); if (ce && ce.on && ce.on(id)) {   // BRAIN-0 B-2 (07.12.2026, «Всё в мозгу», №33): копаем там, где сервер видит лорда (последняя поза не старше 30 с и не дальше 2×NEAR от клада), а не где говорит запрос
      const lp = ce.lastPose(id);
      if (!lp || now - lp.t > 30000 || G.arc(G.norm([lp.x, lp.y, lp.z]), s.d) > NEAR * 2) return { ok: false, err: 'far' };
    } }
    if (s.k && !r.sh) return { ok: false, err: 'shovel' };
    const nl = H.nl && H.nl();
    if (!nl || !nl.nlTreasureCrown) return { ok: false, err: 'off' };
    const c = nl.nlTreasureCrown(id, FIND, 'trs:' + id + ':' + i, FIND_CROWN_A);
    if (!c || !c.ok) return { ok: false, err: (c && c.error) || 'off' };
    s.got = now; dirty = true; save();
    return { ...view(id, x), add: FIND, crownA: FIND_CROWN_A, crown: c.crown };
  }
  return { ok: false, err: 'op' };
}

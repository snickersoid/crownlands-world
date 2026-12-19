// OILFULL 23.11 (Олег): «Чёрная кровь Кагуна» целиком — вышки на пятнах нафтов, качка, жилы, Жажда Сурмага.
// • Пятна Кагуна — те же 46, что рисует клиент (oilSpots), номер 0..63. На пятне — одна вышка, у лорда — не больше OIL_MAX_RIGS.
// • Сырьё (дерево, железо, манжета) клиент списывает у себя сам (поместья клиентские), сервер ведёт вышки, жилы и казну.
// • Стройка OIL_BUILD_H часов. Качка: одна бочка не чаще PUMP_S; фонтан — 3 бочки, но 30% — пожар (качать нельзя до починки).
// • Запас пятна 50 бочек; брошенное 3 суток пятно «заживает» — снова полное. Оброк 25% в казну Кагуна (счётчик).
// • Жажда Сурмага (Олег 23.11: «лечится, пока не выкачают»): маленький Сурмаг лечится BASE в секунду,
//   каждая РАБОТАЮЩАЯ вышка (качала в последний час) −RIG_K, каждый взрослый Василиск (лорд в игре за сутки) −BAS_K, не ниже 0.
import fs from 'node:fs';
import path from 'node:path';

const FAST = process.env.OIL_FAST === '1';
const envN = (k, d) => { const v = Number(process.env[k]); return FAST && Number.isFinite(v) && v >= 0 ? v : d; };
const SPOTS = 64;
const MAX_RIGS = envN('OIL_MAX_RIGS', 2);
const BUILD_MS = envN('OIL_BUILD_S', 12 * 3600) * 1000;
const PUMP_MS = envN('OIL_PUMP_S', 300) * 1000;
const SPOT_CAP = 50;
const HEAL_MS = 3 * 24 * 3600e3;            // брошенное пятно заживает
const WORK_MS = envN('OIL_WORK_S', 3600) * 1000;   // вышка «работает», если качала в этот срок
const ADULT_MS = 24 * 3600e3;
export const THIRST_BASE = 330, RIG_K = 30, BAS_K = 10;
const FIRE_P = 0.3, TITHE = 0.25;

let S = null, file = '', jfile = '', dirty = false, nameOf = (id) => '';
const adults = new Map();   // id → когда видели взрослого Василиска
function fresh() { return { v: 1, rigs: {}, spots: {}, tre: 0, pumped: 0 }; }
function load() { try { S = { ...fresh(), ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { S = fresh(); } }
function save() { if (!dirty) return; dirty = false; try { fs.writeFileSync(file + '.tmp', JSON.stringify(S)); fs.renameSync(file + '.tmp', file); } catch (e) { console.error('[oil] save', e && e.message); } }
function jlog(o) { try { fs.appendFileSync(jfile, JSON.stringify({ t: Date.now(), ...o }) + '\n'); } catch { /* */ } }

function spot(i, now) {
  let s = S.spots[i];
  if (!s) s = S.spots[i] = { left: SPOT_CAP, last: 0 };
  if (s.left < SPOT_CAP && s.last && now - s.last > HEAL_MS) { s.left = SPOT_CAP; s.last = 0; dirty = true; }   // заросло
  return s;
}
const mine = (id) => Object.entries(S.rigs).filter(([, r]) => r.o === String(id));
function working(now) { return Object.values(S.rigs).filter((r) => r.done <= now && !r.fire && r.last && now - r.last < WORK_MS).length; }
function adultsNow(now) { let n = 0; for (const [id, t] of adults) { if (now - t < ADULT_MS) n++; else adults.delete(id); } return n; }

/** Лечение маленького Сурмага, ХП в секунду. */
export function oilRegen(now = Date.now()) {
  if (!S) return THIRST_BASE;
  return Math.max(0, THIRST_BASE - RIG_K * working(now) - BAS_K * adultsNow(now));
}
export function oilThirst(now = Date.now()) { return { rg: Math.round(oilRegen(now)), w: S ? working(now) : 0, a: adultsNow(now), base: THIRST_BASE, rk: RIG_K, bk: BAS_K }; }
/** Из позы лорда: у него взрослый Василиск (питомец 50+ или выкормленный детёныш 50). */
export function oilNoteAdult(id) { adults.set(String(id), Date.now()); }

function view(id, now) {
  const rigs = Object.entries(S.rigs).map(([i, r]) => {
    const sp = spot(+i, now);
    return { i: +i, me: r.o === String(id) ? 1 : 0, nm: r.o === String(id) ? '' : (nameOf(r.o) || ''), done: r.done, fire: r.fire ? 1 : 0, cw: r.cw, left: sp.left, last: r.last || 0, n: r.n || 0 };
  });
  const dry = Object.entries(S.spots).filter(([, s]) => s.left < SPOT_CAP).map(([i, s]) => [+i, s.left]);
  return { ok: true, now, rigs, dry, cap: SPOT_CAP, pumpMs: PUMP_MS, buildMs: BUILD_MS, max: MAX_RIGS, th: oilThirst(now), tre: Math.floor(S.tre) };
}

export function oilHttp(id, d) {
  if (!S) return { ok: false, err: 'off' };
  const now = Date.now(), op = String(d.op || 'view'), i = Math.floor(Number(d.i));
  if (op === 'view') return view(id, now);
  if (!(i >= 0 && i < SPOTS)) return { ok: false, err: 'spot' };
  const r = S.rigs[i], sp = spot(i, now);
  if (op === 'build') {
    if (r) return { ok: false, err: 'taken' };
    if (mine(id).length >= MAX_RIGS) return { ok: false, err: 'max' };
    const g = Number(d.g) === 2 ? 60 : 30;   // манжета поршня (добротная шкура) — 30 бочек, мастера (матёрая) — 60
    S.rigs[i] = { o: String(id), at: now, done: now + BUILD_MS, cw: g, fire: 0, last: 0, n: 0 };
    dirty = true; jlog({ ev: 'build', id: String(id), i });
    return { ...view(id, now), built: i };
  }
  if (!r || r.o !== String(id)) return { ok: false, err: 'notmine' };
  if (op === 'pump') {
    if (r.done > now) return { ok: false, err: 'building', ms: r.done - now };
    if (r.fire) return { ok: false, err: 'fire' };
    if (r.cw <= 0) return { ok: false, err: 'cuff' };
    if (sp.left <= 0) return { ok: false, err: 'dry' };
    if (r.last && now - r.last < PUMP_MS) return { ok: false, err: 'cd', ms: PUMP_MS - (now - r.last) };
    const f = Number(d.f) === 1;
    const n = Math.max(1, Math.min(f ? 3 : 1, sp.left, r.cw));
    sp.left -= n; sp.last = now; r.last = now; r.cw -= n; r.n = (r.n || 0) + n;
    const fire = f && Math.random() < FIRE_P;
    if (fire) r.fire = 1;
    S.tre += n * TITHE; S.pumped += n; dirty = true;
    jlog({ ev: 'pump', id: String(id), i, n, f: f ? 1 : 0, fire: fire ? 1 : 0, left: sp.left });
    return { ...view(id, now), got: n, fire: fire ? 1 : 0 };
  }
  if (op === 'fix') { if (!r.fire) return { ok: false, err: 'nofire' }; r.fire = 0; dirty = true; jlog({ ev: 'fix', id: String(id), i }); return view(id, now); }
  if (op === 'cuff') { r.cw = Number(d.g) === 2 ? 60 : 30; dirty = true; return view(id, now); }
  if (op === 'drop') { delete S.rigs[i]; dirty = true; jlog({ ev: 'drop', id: String(id), i }); return view(id, now); }
  if (op === 'done' && FAST) { r.done = now; r.last = r.last ? now - PUMP_MS : 0; dirty = true; return view(id, now); }   // песочница: стройка готова, перерыв качки снят
  return { ok: false, err: 'op' };
}

export function initOilRig(h) {
  file = path.join(h.dataDir, 'oilrig.json'); jfile = path.join(h.dataDir, 'oilrig.jsonl');
  if (h.nameOf) nameOf = h.nameOf;
  load();
  setInterval(save, 5000).unref?.();
  console.log('[oil] вышек:', Object.keys(S.rigs).length, 'выкачано бочек:', S.pumped, FAST ? '(FAST)' : '');
}

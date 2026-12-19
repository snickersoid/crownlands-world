// hero-brain.mjs — BRAIN-1a «Путь мозга» (план «Всё в мозгу», шаг 2; слово Дрона 07.12.2026 «Делай»).
// Сервер больше не верит телепорту: поза, которая «перелетела» дальше, чем позволяет самая быстрая езда мира, не принимается сразу.
// Мир держит лорда там, где видел его в последний раз (проверки дистанции, чужие глаза и экономика видят прежнее место), а добыча
// по кучкам и узлам в это время не принимается («jump»). Через паузу место принимается. Легальные прыжки — разрешения PERMIT ниже.
// Журнал: mp-data/hero-abuse.jsonl. Настройка: mp-data/hero-brain-config.json (перечитывается; "on": false — выключить). env HB_OFF=1.
import fs from 'fs';
import path from 'path';

const R = 2400;
export const HB_DEF = {
  on: true,
  vMax: 50,             // м/с — потолок скорости мира (дракон 34 м/с, с зельем скорости 44)
  base: 40,             // м — запас на каждый шаг позы
  dtCapMs: 20000,       // мс — дальше этой паузы допустимая дистанция не растёт (разрыв связи при полёте 20 с = 1040 м)
  absentMs: 120000,     // мс — пауза длиннее: лорд «зашёл заново», первая поза принимается где угодно
  graceMs: 45000,       // мс — после входа прыжки разрешены (перенос на свою землю, спавн)
  holdMs: 8000,         // мс — первое удержание; повторы за strikeMs: ×2, ×4, потолок maxHoldMs
  maxHoldMs: 60000,
  strikeMs: 300000,
  anchorMs: 20000,      // мс — своя площадка / зал поместья должны быть записаны раньше этого
  anchorR: 150,         // м — прыжок к ним разрешён (свиток «Домой», портал пещеры)
  caveR: 250,           // м — смена этажа пещеры и выход ко входу
  permitMs: 180000,     // мс — срок явного разрешения серверной операции (билет, переезд)
  dthHpMs: 10000, dthHitMs: 20000, dthHpK: 0.5,   // гибель считается боем: удар по лорду за dthHitMs или HP ≤ dthHpK в позе не старше dthHpMs
};

let D = null;
const S = new Map();   // id -> состояние лорда (в памяти мира)
let CF = { ...HB_DEF }, cfAt = 0, cfMt = -1, sweepAt = 0;

/** Задать зависимости: { dataDir, dev(id), hit(id, ms) — били ли лорда за последние ms }. */
export function hbInit(d) { D = { dir: (d && d.dataDir) || '/data', dev: (d && d.dev) || null, hit: (d && d.hit) || null, on: process.env.HB_OFF !== '1' }; }

function cfg() {
  const t = Date.now();
  if (t - cfAt < 10000) return CF;
  cfAt = t;
  try {
    const f = path.join(D.dir, 'hero-brain-config.json'), mt = fs.statSync(f).mtimeMs;
    if (mt !== cfMt) { cfMt = mt; const j = JSON.parse(fs.readFileSync(f, 'utf8')), n = { ...HB_DEF }; for (const k in HB_DEF) if (j[k] != null && typeof j[k] === typeof HB_DEF[k]) n[k] = j[k]; CF = n; }
  } catch (_) { /* файла или битый — работаем на заранее заданных числах */ }
  return CF;
}
const log = (id, k, o) => { try { fs.appendFileSync(path.join(D.dir, 'hero-abuse.jsonl'), JSON.stringify({ ts: Date.now(), id: String(id), k, ...o }) + '\n'); } catch (_) { /* журнал не должен мешать позе */ } };
const arc = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * R;
const unit = (a) => { if (!Array.isArray(a) || a.length !== 3) return null; const x = Number(a[0]), y = Number(a[1]), z = Number(a[2]); if (![x, y, z].every(Number.isFinite)) return null; const l = Math.hypot(x, y, z); return l > 1e-9 ? [x / l, y / l, z / l] : null; };

/** Якорь (своя площадка np, зал поместья): запоминается с возрастом — новое или сдвинутое место 20 с не считается. */
function anchorUpd(s, key, raw, t) {
  const u = unit(raw);
  if (!u) return;
  const a = s.anc[key];
  if (!a || a.u[0] * u[0] + a.u[1] * u[1] + a.u[2] * u[2] < Math.cos(30 / R)) s.anc[key] = { u, t };
}
function anchorWhy(s, u, c) {
  const t = Date.now();
  for (const k of ['np', 'hall']) { const a = s.anc[k]; if (a && t - a.t >= c.anchorMs && arc(a.u, u) <= c.anchorR) return k; }
  return '';
}
/** Пещера одна на всех (центр — далеко от входа): вход принимается, этажи — у первой пещерной позы, выход — ко входу. */
function caveWhy(s, cf, u, c) {
  if (cf > 0 && s.cf === 0) return 'in';
  if (cf > 0 && s.cf > 0 && cf !== s.cf) return s.cave && arc(s.cave, u) <= c.caveR ? 'floor' : '';
  if (cf === 0 && s.cf > 0) return s.cave0 && arc(s.cave0, u) <= c.caveR ? 'out' : '';
  return '';
}
/** Строка гибели с новым временем и следом боя (по записям сервера) — разрешение на прыжок возрождения. */
function dthOk(s, id, rows, t, c) {
  if (!Array.isArray(rows)) return false;
  for (const r of rows) {
    const k = Math.floor(Number(r && r.k) || 0);
    if (!(k > 0) || k > t + 60000 || t - k > 120000 || s.dth.includes(k)) continue;
    s.dth.push(k); if (s.dth.length > 40) s.dth.splice(0, 20);
    return (D.hit ? !!D.hit(id, c.dthHitMs) : false) || (s.hpLowT && t - s.hpLowT <= c.dthHpMs) || false;
  }
  return false;
}

function gate2(id, d, fl, me) {   // BRAIN-1b: сама логика; gate ниже после неё ведёт ленту мест лорда
  const c = cfg(), t = Date.now();
  const x = Number(d.x), y = Number(d.y), z = Number(d.z);
  if (![x, y, z].every(Number.isFinite)) return null;
  const len = Math.hypot(x, y, z);
  if (!(len > 1)) return null;
  const u = [x / len, y / len, z / len], cf = Math.max(0, Math.min(999, Math.floor(Number(d.cf) || 0)));
  let s = S.get(id);
  if (!s) { s = { t: 0, u: null, cf: 0, hold: 0, hOn: false, hT: 0, strike: 0, sT: 0, permit: null, anc: {}, cave: null, cave0: null, grace: 0, dth: [], hpK: NaN, hpLowT: 0 }; S.set(id, s); }
  anchorUpd(s, 'np', me && me.np, t);
  anchorUpd(s, 'hall', me && me.es && me.es.h, t);
  // сила лорда в ЭТОЙ позе — станет «прошлой» для следующей; низкое HP прошлой позы — след боя
  const hp = Number(d.hp), mhp = Number(d.mhp);
  const hpK = mhp > 0 && hp >= 0 ? hp / mhp : NaN;
  if (!c.on || !D.on || (D.dev && D.dev(id))) { s.hOn = false; s.hold = 0; if (cf > 0 && s.cf === 0) s.cave = u; else if (cf === 0) { s.cave = null; s.cave0 = null; } s.u = u; s.t = t; s.cf = cf; s.hpK = hpK; if (hpK <= c.dthHpK) s.hpLowT = t; return null; }
  if (t - sweepAt > 60000) { sweepAt = t; for (const [k, v] of S) if (t - v.t > 3600000 && !v.hOn) S.delete(k); }

  let why = null;
  if (s.permit && t < s.permit.t) why = 'op:' + s.permit.w;
  else if (fl && fl.tpRent) why = 'tp-rent';
  else if (dthOk(s, id, d.dth, t, c)) why = 'death';
  else if (s.grace > t) why = 'grace';
  const has = !!s.u, dt = has ? t - s.t : Infinity, dist = has ? arc(s.u, u) : 0;
  let out = null;
  if (s.hOn) {   // уже держим: не меньше срока удержания, дальше — пока до новой позы «доехать» нельзя, но не дольше потолка
    const ms = t - s.hT, reach = dist <= c.vMax * Math.min(ms, c.dtCapMs) / 1000 + c.base;
    if (!why && (t < s.hold || (!reach && ms < c.maxHoldMs))) { keep(s, d, len, cf); s.hpK = hpK; return 'hold'; }
    s.hOn = false; s.hold = 0; log(id, 'rel', { ms, dist: Math.round(dist), why: why || (reach ? 'reach' : 'time') }); out = 'rel';
  } else if (!has || dt >= c.absentMs) {
    if (has) { log(id, 'pass', { why: 'absent', dist: Math.round(dist), dt: Math.round(dt) }); out = 'absent'; }
    s.grace = t + c.graceMs;
  } else if (dist > c.vMax * Math.min(dt, c.dtCapMs) / 1000 + c.base) {
    if (!why) { const w = caveWhy(s, cf, u, c); if (w) why = 'cave:' + w; else { const a = anchorWhy(s, u, c); if (a) why = 'anchor:' + a; } }
    if (why) { log(id, 'pass', { why, dist: Math.round(dist), dt: Math.round(dt) }); out = 'pass'; }
    else {
      if (t - s.sT > c.strikeMs) s.strike = 0;
      s.strike++; s.sT = t;
      const ms = Math.min(c.maxHoldMs, c.holdMs * Math.pow(2, s.strike - 1));
      s.hold = t + ms; s.hT = t; s.hOn = true;
      log(id, 'hold', { dist: Math.round(dist), dt: Math.round(dt), ms, strike: s.strike, cf0: s.cf, cf1: cf, hpK: Number.isFinite(hpK) ? Math.round(hpK * 100) / 100 : null, ...(s.anc.np ? { npd: Math.round(arc(s.anc.np.u, u)) } : {}), ...(s.anc.hall ? { hd: Math.round(arc(s.anc.hall.u, u)) } : {}) });
      keep(s, d, len, cf); s.hpK = hpK; return 'hold';
    }
  }
  // место принято
  if (cf > 0 && s.cf === 0) { s.cave = u; s.cave0 = s.u; }
  else if (cf === 0) { s.cave = null; s.cave0 = null; }
  s.u = u; s.t = t; s.cf = cf; s.hpK = hpK; if (hpK <= c.dthHpK) s.hpLowT = t;
  return out;
}
/** BRAIN-1b C-7: лента мест, где мир видел лорда (точка раз в секунду, при смене этажа или сдвиге > 5 м; хранится ~40 с) — по ней сверяется место кучи при гибели. */
function histUpd(s, u, cf, t) {
  const h = s.hist || (s.hist = []); const l = h[h.length - 1];
  if (!l || t - l.t >= 1000 || l.cf !== cf || arc(l.u, u) > 5) { h.push({ u, cf, t }); if (h.length > 160) h.shift(); }
}
function gate(id, d, fl, me) {
  const r = gate2(id, d, fl, me), s = S.get(id);
  if (s && s.u) { try { histUpd(s, s.u, s.cf, Date.now()); } catch (_) { /* лента не должна мешать позе */ } }
  return r;
}
/** Пока держим: поза остаётся в прежнем месте (и на прежном этаже пещеры) — всё, что дальше, работает с ним. */
function keep(s, d, len, cf) { d.x = s.u[0] * len; d.y = s.u[1] * len; d.z = s.u[2] * len; d.cf = s.cf; }

/** Ворота позы (POST /kingdoms/pos, до kgPose): меняет d.x/y/z/cf при удержании; возвращает 'hold' | 'rel' | 'pass' | 'absent' | null. Никогда не бросает. */
export function hbGate(id, d, fl, me) {
  if (!D || !d || typeof d !== 'object' || d.y == null) return null;
  try { return gate(String(id), d, fl, me); } catch (e) { console.error('[hero-brain] gate', e && e.message); return null; }
}
/** Лорда держат на прежнем месте: добыча и другие действия «на месте» не принимаются. */
export function hbHeld(id) { const s = S.get(String(id)); return !!(s && s.hOn); }
/** Явное разрешение прыжка от серверной операции (билет с острова, переезд на материк). */
export function hbPermit(id, w, ms) {
  const c = cfg(); let s = S.get(String(id));
  if (!s) { s = { t: 0, u: null, cf: 0, hold: 0, hOn: false, hT: 0, strike: 0, sT: 0, permit: null, anc: {}, cave: null, cave0: null, grace: 0, dth: [], hpK: NaN, hpLowT: 0 }; S.set(String(id), s); }
  s.permit = { w: String(w || 'op').slice(0, 16), t: Date.now() + (ms || c.permitMs) }; s.hOn = false; s.hold = 0;
}
/** Включён ли путь мозга (настройка и env): пока он работает, своя пауза экономики после скачка выключена — держит мозг. */
export function hbOn() { const c = cfg(); return !!(D && c.on && D.on); }
/** Состояние лорда (для отчётов). */
export function hbState(id) { const s = S.get(String(id)); return s ? { held: s.hOn, strike: s.strike, t: s.t } : null; }
/** BRAIN-1b C-7: ближайшее из мест, где мир видел лорда за последние ms (м); Infinity — не видел. Никогда не бросает. */
export function hbNear(id, dir, ms) {
  try {
    const s = S.get(String(id)), u = s && s.hist ? unit(dir) : null;
    if (!u) return Infinity;
    const t = Date.now(); let best = Infinity;
    for (const h of s.hist) { if (t - h.t > (ms || 30000)) continue; const a = arc(h.u, u); if (a < best) best = a; }
    return best;
  } catch (_) { return Infinity; }
}
/** DTH-POS 07.12: последнее принятое миром место лорда (единичный вектор) или null. */
export function hbLast(id) { const s = S.get(String(id)); return s && s.u ? s.u.slice() : null; }
/** BRAIN-1b C-7: был ли лорд за последние ms в пещере (там клиент сам называет место кучи — у входа). */
export function hbCaveRecent(id, ms) {
  try { const s = S.get(String(id)); if (!s || !s.hist) return false; const t = Date.now(); return s.hist.some((h) => h.cf > 0 && t - h.t <= (ms || 30000)); } catch (_) { return false; }
}

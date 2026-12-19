// Дрон 29.10: склад-квадрат с дверью. У каждого квадрата на материке дверь (1 ур. — верёвка), прочность растёт с уровнем склада.
// Любой лорд, кроме хозяина, может её ломать (удары оружием у двери, клиент шлёт dh: [{ o, n }] с /kingdoms/pos).
// Сломал — внутри квадрата ложится мешок (груз на земле с ключом b, kgPileAdd): 10% каждого ресурса склада и 5% золота сундука.
// У хозяина это же списывается: долг rd уходит его клиенту с /kingdoms/pos (сразу или при входе), клиент подтверждает ra.
// После взлома дверь 5 мин открыта, потом встаёт целой и час укреплена (не ломается). Без ударов 3 мин — прочность снова полная.
// Под куполом новичка дверь не ломается. Всё в /data/raids.json.
// Дрон 29.10 (3): сломанная дверь = ограбление. Мешок лежит 10 мин (не забрали — сгорает и для грабителя, и для хозяина),
// Дрон 29.10 (4): купол на 6 ч встаёт по границе участка через 10 мин после взлома (когда сгорел мешок); всех, кроме хозяина, выкидывает за границу. Дверь всё это время не ломается.
import fs from 'fs';
import { pxR, pxA, raidLoot } from './crown-econ.mjs';   // CE-RAID 14.11: CROWN со склада при взломе   // nogold 05.11: сумма золота в уведомлении -> центы CROWN (gc), показ «CROWN» делает бот

const DOOR_HP = [5000, 30000, 100000, 250000, 600000];   // прочность двери по уровню склада 1…5 (Дрон 29.10 (15): ×10, было 500…60000)
const DOOR_DEF_K = 5;                                // Дрон 29.10 (15): защита двери ×5 — урон по ней впятеро меньше атаки
const DOOR_REGEN_MS = 3 * 60 * 1000;                 // без ударов столько — прочность снова полная
const DOOR_OPEN_MS = 10 * 60 * 1000;                 // взломанная дверь открыта (Дрон 29.10 (3): столько же лежит мешок)
const RAID_DOME_MS = 6 * 60 * 60 * 1000;             // купол после грабежа по границе участка; до его конца дверь не ломается
const SHIELD_HP_K = 3;   // Дрон 09.11: у каждого владельца щита-реликта дверь склада и ворота забора держат втрое больше HP (надевать не нужно); бросок 1/30 и отражение щита отменены
const RAID_RES = 0.15, RAID_CROWN = 0.05;   // Дрон 09.11: переработанного 15% (было 10%), CROWN 5%
const HIT_MAX = 1500, HIT_GAP_MS = 150, NEAR_M = 12;   // NEAR_M — от центра квадрата до бьющего (дверь на краю + досягаемость удара с запасом)
const MATS = ['mine', 'saw', 'mill'];
const MAT_CARRY = { mine: 'stone', saw: 'wood', mill: 'food' };   // готовый материал на земле: груз этого вида с m: 1

// Дрон 30.10: о нападении хозяину пишет бот @NewCrownLandsBot в личку — событие уходит службе пресейла (сервер 46), повторы она отсекает сама
const LANDS_NOTIFY_URL = process.env.LANDS_NOTIFY_URL || '', LANDS_NOTIFY_SECRET = process.env.LANDS_NOTIFY_SECRET || '';
function tgNotify(kind, to, by, n, loot) {
  if (!LANDS_NOTIFY_URL || !LANDS_NOTIFY_SECRET) return;
  fetch(LANDS_NOTIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-world-secret': LANDS_NOTIFY_SECRET },
    body: JSON.stringify({ kind, to: String(to), by: String(by), n: String(n || ''), ...(loot ? { loot: loot.crown > 0 ? { ...loot, cc: (() => { try { return pxR(loot.crown); } catch (_) { return Math.floor(loot.crown); } })() } : loot } : {}) }), signal: AbortSignal.timeout(8000) })
    .then((r) => r.json()).then((j) => { if (j && j.r !== 'dup') console.log('[raid] tg', kind, '→', to, j && j.r); }).catch((e) => console.error('[raid] tg', e && e.message));
}

let api = null, file = '', S = { d: {}, owed: {}, g: {}, gl: {} }, dirty = false;
const hitBag = new Map();   // Дрон 29.10 (15): запас ударов лорда (1 за HIT_GAP_MS, до HIT_BURST) — пачка ударов из одного /kingdoms/pos засчитывается вся
const HIT_BURST = 16;
function hitOk(id, now) {
  const b = hitBag.get(id) || { n: HIT_BURST, t: now };
  b.n = Math.min(HIT_BURST, b.n + (now - b.t) / HIT_GAP_MS); b.t = now; hitBag.set(id, b);
  if (b.n < 1) return false;
  b.n -= 1; return true;
}

export function initRaid(o) {
  api = o;
  file = o.dataDir + '/raids.json';
  try { S = { ...S, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (_) {}
  try { for (const o in (S.rp && S.rp.t) || {}) { const e = S.rp.t[o]; if (e) { e.ha = 0; e.hs = 0; e.robbed = false; e.third = ''; e.sw = []; e.ns = []; e.win = {}; } } S.rp && (S.rp.pair = {}); dirty = true; } catch (_) {}   // Дрон 09.11: щит больше не защищает броском — старые счётчики и «купола от мечников» сброшены
  setInterval(() => {
    if (!dirty) return;
    try { fs.writeFileSync(file + '.tmp', JSON.stringify(S)); fs.renameSync(file + '.tmp', file); dirty = false; } catch (e) { console.error('[raid] save', e && e.message); }
  }, 3000);
}

// ══ hydra3 30.10: реликты К1.0 у дверей складов (правила battle.js 1.0, Олег 30.10) ══
// Реликт работает, только если надет. Владение — только kgRelicOf (mp-data/zbt-relics.json), надетое — поза лорда, а если он не в сети — его профиль.
// Меч: ломает дверь под куполом новичка и под куполом грабежа, 1 раз в сутки МСК на цель (лог атакующего S.rp.a).
// Щит цели: мечники — разные за сутки, 1-й и 2-й отражены, 3-й ломает, после этого цель мечом в эти сутки не грабится (24 ч — купол только от мечников).
// Без меча: новый нападающий — один бросок 1/30; мимо — удар отражён, он теряет 5% склада, их получает хозяин щита (долги S.owed), 1 раз на нападение; повтор той же пары — через RP_PAIR_MS.
// Пробой без меча: купол 3 ч от всех, список нападавших обнуляется. Счётчики игрокам не отдаются. Обычные двери и купола без реликтов — как раньше.
const RELIC_PVP_ALL = true;   // ОБТ: true. false — только если оба участника из RP_TESTERS
// Олег 02.11: щит-реликт больше не носится на герое — висит на двери склада хозяина и работает всегда (у владельца обоих реликтов — вместе с мечом)
const RP_TESTERS = new Set(['<ADMIN_TG_ID>', '446223925', '9000000001', '9000000002', '9000000011', '9000000012', '9000000013']);
const RP_SWORDS = 3, RP_ROLL = 30, RP_LOSS = 0.05, RP_PAIR_MS = 60 * 60 * 1000;
const RP_HIDE_ALL_MS = 3 * 60 * 60 * 1000, RP_HIDE_SWORD_MS = 24 * 60 * 60 * 1000;
const rpOn = (a, b) => RELIC_PVP_ALL || (RP_TESTERS.has(String(a)) && RP_TESTERS.has(String(b)));
const mskDay = (t) => new Date(t + 3 * 3600 * 1000).toISOString().slice(0, 10);
const rpRoot = () => (S.rp || (S.rp = { t: {}, a: {}, pair: {} }));
function rpTarget(o, now) {
  const R = rpRoot(), day = mskDay(now);
  let e = R.t[o];
  if (!e) { e = R.t[o] = { day, sw: [], robbed: false, third: '', ns: [], win: {}, ha: 0, hs: 0 }; dirty = true; }
  if (e.day !== day) { e.day = day; e.sw = []; e.robbed = false; e.third = ''; dirty = true; }
  return e;
}
/** Бросок 1/30. Файл rp-roll-test в каталоге данных (0 или 1) подменяет его только в песочнице: на бете файла нет. */
function rpRoll() {
  try { const v = fs.readFileSync(api.dataDir + '/rp-roll-test', 'utf8').trim(); if (v === '0' || v === '1') return v === '1'; } catch (_) {}
  return Math.random() < 1 / RP_ROLL;
}
/** Нападающий — по живой позе. Хозяин склада — по профилю: он часто не в сети, а его двойник ходит с позой без щита (twin.mjs). */
function wornOf(id, w, live) {
  const p = w.players[id], g = p && p.g;
  if (live) return { sword: !!g && (g.w === 'sword2h' || !!g.ns), shield: !!g && g.b === 'shield-paladin' };
  const keys = profKeys(id), hero = (keys['surv:mainHero'] && keys['surv:mainHero'].v) || '', eq = keyJson(keys, 'surv:equip:' + hero);
  return { sword: eq.weapon === 'sword2h' || !!(keys['surv:kw-nftsw'] && keys['surv:kw-nftsw'].v === '1'), shield: eq.armor === 'armor-paladin-shield' };   // NFT-SW 19.11: меч в окне NFT
}
function relicActive(id, w, live) {
  const own = (api.kgRelicOf && api.kgRelicOf(id)) || [];
  return { sw: own.includes('sword') && wornOf(id, w, live).sword, sh: false };   // Дрон 09.11: щит больше не пробивается броском и не отражает: вместо этого ×3 HP двери и ворот (hpK), сам щит надевается и даёт броню
}
/** Олег 02.11: на двери склада лорда o висит щит-реликт (клиенты рисуют его на воротах). */
export function raidDoorShield(o) {
  return !!api && !!api.kgRelicOf && api.kgRelicOf(String(o)).includes('shield');
}
const usedToday = (id, o, now) => { const a = rpRoot().a[id]; return !!a && a.day === mskDay(now) && a.list.includes(o); };
/** 5% склада нападающего — владельцу щита. Две записи долга, клиенты применяют их один раз (ra, raidGot). */
function reflectLoss(id, name, o, oname, now) {
  const st = stockOf(id), x = {};
  for (const k of ['wood', 'ore', 'food', 'crown', ...MATS]) { const q = Math.floor(st[k] * RP_LOSS); if (q > 0) x[k] = q; }
  if (!Object.keys(x).length) return x;
  const base = 's' + now.toString(36) + Math.random().toString(36).slice(2, 6);
  (S.owed[id] || (S.owed[id] = [])).push({ id: base + 'a', rf: 1, by: o, n: String(oname || 'Лорд').slice(0, 24), at: now, ...x });
  (S.owed[o] || (S.owed[o] = [])).push({ id: base + 'b', plus: 1, by: id, n: String(name || 'Лорд').slice(0, 24), at: now, ...x });
  dirty = true;
  console.log('[raid] щит отразил', id, '→', o, JSON.stringify(x));
  return x;
}
/** Решение по удару. null — обычная логика; { err } — отказ; { pierce } — обход купола; { shield, sword } — идёт ломать щитоносца. */
function relicGate(id, name, o, p, s0, w, now) {
  if (!rpOn(id, o)) return null;
  const A = relicActive(id, w, true), T = relicActive(o, w, false);
  if (!A.sw && !T.sh) return null;
  const dome = !!(p.dome && p.dome.nb && Number(p.dome.exp) > now) || !!(s0 && s0.sh > now && !(s0.br > now));
  if (T.sh && !A.sw && dome) return null;   // Олег 02.11: без меча щит под куполом не участвует — купол пробивает только меч
  if (T.sh) {
    const e = rpTarget(o, now);
    if (e.ha > now || (A.sw && e.hs > now)) return { err: 'rp_dome' };
    if (s0 && s0.br > now) return null;
    if (A.sw) {
      if (e.robbed) return { err: 'rp_robbed' };
      if (e.third !== id) {
        if (e.sw.includes(id)) return { err: 'rp_dup' };
        e.sw.push(id); dirty = true;
        if (e.sw.length < RP_SWORDS) { tgNotify('door', o, id, name); return { err: 'rp_held' }; }
        e.third = id; dirty = true;
      }
      return { pierce: dome, shield: 1, sword: 1 };
    }
    if (!e.win[id]) {
      const R = rpRoot(), pk = id + '>' + o;
      if (R.pair[pk] > now) return { err: 'rp_cd' };
      const fresh = !e.ns.includes(id);
      if (fresh) { e.ns.push(id); dirty = true; }
      if (!(fresh && rpRoll())) {
        R.pair[pk] = now + RP_PAIR_MS; dirty = true;
        tgNotify('door', o, id, name);
        return { err: 'rp_refl', lost: reflectLoss(id, name, o, p.name, now) };
      }
      e.win[id] = 1; dirty = true;
    }
    return { pierce: dome, shield: 1, sword: 0 };
  }
  if (A.sw && dome) {
    if (usedToday(id, o, now)) return { err: 'rp_used' };
    return { pierce: true, log: 1 };
  }
  return null;
}
/** Мечнику-реликту можно под купол цели: ещё не пробивал её сегодня, либо он взломал дверь и мешок ещё лежит. */
export function raidAllow(id, o) {
  if (!api || id == null || String(id) === String(o) || !rpOn(id, o)) return false;
  try {
    const w = api.kgLoad(), now = Date.now(), s = S.d[String(o)];
    if (s && s.by === String(id) && s.br > now) return true;
    if (!relicActive(String(id), w, true).sw) return false;
    const e = rpRoot().t[String(o)];
    if (e && (e.hs > now || e.ha > now)) return false;
    return !usedToday(String(id), String(o), now);
  } catch (_) { return false; }
}
/** Купола «только от мечников»: 24 ч после пробоя щита мечом; видит их только лорд с надетым мечом-реликтом. */
export function raidSwordDomes(id) {
  if (!api || id == null) return [];
  const R = rpRoot(), now = Date.now(), out = [];
  let sw = null;
  for (const o in R.t) {
    const e = R.t[o];
    if (!(e.hs > now) || String(o) === String(id) || !rpOn(id, o)) continue;
    if (sw === null) sw = relicActive(String(id), api.kgLoad(), true).sw;
    if (sw) out.push({ o, exp: e.hs });
  }
  return out;
}

// Дрон 05.11: с надетым NFT-мечом удар по двери/воротам до +10% за уровень (100 ур. — ×11), потолок выше
const hitCap = (id, w) => (relicActive(String(id), w, true).sw ? HIT_MAX * 11 : HIT_MAX);
const lvOf = (p) => Math.max(1, Math.min(5, Math.floor(Number(p && p.sl) || 1)));
const num = (v) => Math.max(0, Math.floor(Number(v) || 0));
/** Дрон 09.11: множитель HP двери склада и ворот забора лорда o: ×3, если у него щит-реликт (владение, не ношение). */
const hpK = (o) => (raidDoorShield(String(o)) ? SHIELD_HP_K : 1);
function door(o, p, now) {
  const mx = DOOR_HP[lvOf(p) - 1] * hpK(o);
  let s = S.d[o];
  if (s && s.sh && s.sh <= now && !(s.br > now)) { delete S.d[o]; dirty = true; s = null; }
  if (s && !s.sh && s.t + DOOR_REGEN_MS < now) { delete S.d[o]; dirty = true; s = null; }
  return { s, mx };
}
/** Как выглядит дверь для всех: hp/mx, st — 0 цела, 1 взломана (открыта), 2 укреплена; u — до когда (мс от сейчас). */
export function raidDoorView(o, p, vid) {
  if (!api) return null;
  const now = Date.now(), { s, mx } = door(String(o), p, now);
  if (!s) return { hp: mx, mx, st: 0 };
  if (s.br > now) return { hp: 0, mx, st: 1, u: s.br - now };
  if (vid != null && s.sh > now) {   // NFT-DOME 05.12 (Дрон): мечнику-реликту дверь под куполом грабежа видна целой и ломаемой, с его прогрессом (s.pp), а не «полной» каждым тиком
    if (s.pp && s.pp.by === String(vid) && s.pp.t + DOOR_REGEN_MS > now) return { hp: Math.max(1, Math.min(mx, s.pp.hp)), mx, st: 0 };
    if (raidAllow(String(vid), String(o))) return { hp: mx, mx, st: 0 };
  }
  if (s.sh > now) return { hp: mx, mx, st: 2, u: s.sh - now };
  return { hp: Math.max(0, Math.min(mx, s.hp)), mx, st: 0 };
}

function profKeys(id) {
  try { const o = JSON.parse(fs.readFileSync(api.profileDir + '/' + id + '.json', 'utf8')); return (o && o.keys) || {}; } catch (_) { return {}; }
}
const keyJson = (keys, k) => { try { return JSON.parse((keys[k] && keys[k].v) || 'null') || {}; } catch (_) { return {}; } };

// Дрон 09.11: переработанное, внесённое в кружки ещё не начатых построек (est.bs[id].pd, без end), тоже грабится — добирается, если на складе не хватает.
// В долге хозяина такая часть лежит в bt: [{ s: кружок, p: ключ pd, k: вид, n }], клиент убирает её из внесённого, а не со склада. Золото кружков (уже потраченный CROWN) не берётся.
const BS_MAT = { m_mine: 'mine', m_saw: 'saw', m_mill: 'mill' };
const btSum = (x, k) => (Array.isArray(x.bt) ? x.bt.reduce((s, t) => s + (t && t.k === k ? num(t.n) : 0), 0) : 0);
// Дрон 11.11: при грабеже из трюма судна (один общий трюм лорда, surv:kw-hold-v1) уходит 15% переработанного (m:<вид>).
// В долге хозяина эта часть лежит в hd: { mine|saw|mill: n }, клиент списывает её из трюма, а не со склада.
const hdSum = (x, k) => (x.hd && typeof x.hd === 'object' ? num(x.hd[k]) : 0);
function holdOf(keys) {
  const o = keyJson(keys, 'surv:kw-hold-v1'), h = {};
  for (const src of o._v === 2 ? [o.old, ...Object.values(o.s || {})] : [o]) if (src && typeof src === 'object') for (const k of Object.keys(src)) h[k] = (h[k] || 0) + num(src[k]);
  return h;
}
function bldOf(id, est, mk) {
  const out = [], bs = est.bs && typeof est.bs === 'object' ? est.bs : {};
  for (const s of Object.keys(bs)) {
    const b = bs[s];
    if (!b || typeof b !== 'object' || Number(b.end) > 0 || !b.pd || typeof b.pd !== 'object') continue;
    for (const p of Object.keys(b.pd)) {
      const k = p === 'mat' ? mk : BS_MAT[p];
      if (!k) continue;
      let n = num(b.pd[p]);
      for (const x of S.owed[id] || []) if (Array.isArray(x.bt)) for (const t of x.bt) if (t && t.s === s && t.p === p) n -= num(t.n);
      if (n > 0) out.push({ s, p, k, n });
    }
  }
  return out;
}

/** Сколько сейчас лежит на складе лорда (по его профилю) за вычетом ещё не списанных взломов. withBld — ещё и bl: переработанное в кружках строек. */
function stockOf(id, withBld = false) {
  const keys = profKeys(id), inv = keyJson(keys, 'surv:kw-inv'), est = keyJson(keys, 'surv:kw-estate-v1'), xm = keyJson(keys, 'surv:kw-xmat-v1');
  const st = { wood: num(inv.wood), ore: num(inv.ore), food: num(inv.food), crown: num(inv.crown ?? inv.gold), mine: 0, saw: 0, mill: 0 };
  const mk = MATS.includes(est.mk) ? est.mk : est.prod && MATS.includes(est.prod.k) ? est.prod.k : '';
  for (const k of MATS) st[k] = num(xm[k]);
  if (mk) st[mk] = num(est.mat);
  const hold = holdOf(keys);
  st.hd = {};
  for (const k of MATS) st.hd[k] = num(hold['m:' + MAT_CARRY[k]]);
  for (const x of S.owed[id] || []) {
    for (const k of Object.keys(st)) if (k !== 'hd') st[k] = x.plus ? st[k] + num(x[k]) : Math.max(0, st[k] - Math.max(0, num(x[k]) - btSum(x, k) - hdSum(x, k)));   // hd — не со склада, а из трюма
    if (!x.plus) for (const k of MATS) st.hd[k] = Math.max(0, st.hd[k] - hdSum(x, k));
  }   // plus (hydra3 30.10): ещё не зачисленное от щита; bt — не со склада
  if (withBld) st.bl = bldOf(id, est, mk);
  return st;
}

/** Удары по дверям от лорда id (d.dh) — ответ dhr: [{ o, hp, mx, st, u?, br?, loot?, err? }]. */
export function raidHits(id, name, d) {
  if (String(id) === '446223925') name = 'Лорд';   // HIDE-KILL 04.12 (Дрон): имя в набеге не светится
  if (!api || !Array.isArray(d.dh) || !d.dh.length) return null;
  id = String(id);
  const w = api.kgLoad(), now = Date.now(), out = [];
  const len = Math.hypot(Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0);
  for (const h of d.dh.slice(0, 8)) {
    const o = String((h && h.o) || ''), p = w.players[o];
    if (!o || o === id || !p || !Array.isArray(p.np) || !(p.es && p.es.s)) continue;
    if (api.areFr && api.areFr(id, o)) { out.push({ o, ...raidDoorView(o, p, id), err: 'friend' }); continue; }   // FR-RAID 07.12 (Дрон ← AnykeyAM): склад друга не ломается   // только склад на материке (квадрат поместья), не остров; Дрон 29.10 (5): уровень склада не прислан — считаем 1 (раньше удар молча отбрасывался и дверь «чинилась»)
    const r = { o };
    // рядом ли бьющий с квадратом
    const dot = len > 1 ? (Number(d.x) * p.np[0] + Number(d.y) * p.np[1] + Number(d.z) * p.np[2]) / len : -1;
    if (Math.acos(Math.max(-1, Math.min(1, dot))) * api.planetR > NEAR_M) { out.push({ ...r, ...raidDoorView(o, p, id), err: 'far' }); continue; }
    const { s: s0, mx } = door(o, p, now);
    const rp = num(h.n) ? relicGate(id, name, o, p, s0, w, now) : null;   // hydra3 30.10
    if (rp && rp.err) { out.push({ ...r, ...raidDoorView(o, p, id), err: rp.err, ...(rp.lost ? { lost: rp.lost } : {}) }); continue; }
    const pierce = !!(rp && rp.pierce);
    if (p.dome && p.dome.nb && Number(p.dome.exp) > now && !pierce) { out.push({ ...r, ...raidDoorView(o, p, id), err: 'dome' }); continue; }
    if (s0 && (s0.br > now || (s0.sh > now && !pierce))) { out.push({ ...r, ...raidDoorView(o, p, id) }); continue; }
    // Дрон 29.10 (15): раньше все удары пачки, кроме первого, отбрасывались (один now на пачку < HIT_GAP_MS) — дверь «лечилась» до серверной прочности
    if (!num(h.n)) continue;
    if (!hitOk(id, now)) { out.push({ ...r, ...raidDoorView(o, p, id) }); continue; }
    const n = Math.max(1, Math.round(Math.min(hitCap(id, w), num(h.n)) / DOOR_DEF_K));
    if (!s0) tgNotify('door', o, id, name);
    let s = s0 || (S.d[o] = { hp: mx, t: now });
    // hydra3 30.10: под куполом грабежа дверь S.d хранит сам купол (sh): мечник ломает свою «вторую прочность», купол для остальных стоит
    if (pierce && s.sh > now) { if (!s.pp || s.pp.by !== id || s.pp.t + DOOR_REGEN_MS < now) s.pp = { by: id, hp: mx, t: now }; s = s.pp; }
    s.hp = Math.min(mx, s.hp) - n; s.t = now; dirty = true;
    if (s.hp > 0) { out.push({ ...r, hp: s.hp, mx, st: 0 }); continue; }
    // взлом: мешок внутри квадрата и долг хозяину
    s = S.d[o]; delete s.pp;
    s.hp = 0; s.br = now + DOOR_OPEN_MS; s.sh = now + RAID_DOME_MS; s.by = id;
    if (rp) {   // hydra3 30.10
      if (rp.shield) {
        const e = rpTarget(o, now);
        if (rp.sword) { s.sh = s.br; e.robbed = true; e.third = ''; e.hs = now + RP_HIDE_SWORD_MS; }
        else { s.sh = now + RP_HIDE_ALL_MS; e.ns = []; e.win = {}; e.ha = s.sh; }
      }
      if (rp.log) { const R = rpRoot(), day = mskDay(now); if (!R.a[id] || R.a[id].day !== day) R.a[id] = { day, list: [] }; R.a[id].list.push(o); }
    }
    const st = stockOf(o, true), loot = {}, bt = [], hd = {};
    for (const k of MATS) {   // Дрон 29.10 (17): из взломанного склада выпадает только переработанное и золото, сырьё остаётся у хозяина
      const inB = st.bl.filter((t) => t.k === k), q = Math.floor((st[k] + inB.reduce((a, t) => a + t.n, 0)) * RAID_RES);   // Дрон 09.11: доля и с кружков не начатых построек
      const hq = Math.floor(st.hd[k] * RAID_RES);   // Дрон 11.11: и 15% переработанного из трюма
      if (q + hq <= 0) continue;
      loot[k] = q + hq;
      if (hq > 0) hd[k] = hq;
      let rest = q - Math.min(q, st[k]);   // на складе не хватает — добираем из кружков
      for (const t of inB) { if (rest <= 0) break; const n = Math.min(rest, t.n); bt.push({ s: t.s, p: t.p, k, n }); rest -= n; }
    }
    const b = 'raid-' + o + '-' + now.toString(36), nm = p.name || 'Лорд';
    // CE-RAID 14.11 (Дрон): CROWN — 5% настоящего склада экономики CROWN кучкой в этот же мешок (crown-econ raidLoot, сумма сохраняется); старый счётчик — только без экономики
    let cg = -1; try { cg = raidLoot(o, id, { b, d: p.np, name: nm, frac: RAID_CROWN, bag: RAID_CROWN, life: DOOR_OPEN_MS }); }   /* CE-RAIDBAG 18.11 (Дрон): и 5% сумки хозяина */ catch (e) { console.error('[raid] ce', e && e.message); cg = 0; }
    if (cg > 0) loot.crown = Math.max(1, pxA(cg));
    else if (cg < 0) { const g = Math.floor(st.crown * RAID_CROWN); if (g > 0) loot.crown = g; }
    let k = now, parts = 0;
    const put = (res, q, m) => { if (q > 0 && api.kgPileAdd(o, nm, { k: k++, d: p.np, r: res, q, b, ...(m ? { m: 1 } : {}) })) parts++; };
    for (const mk of MATS) put(MAT_CARRY[mk], loot[mk] || 0, true);
    if (!(cg > 0)) put('crown', loot.crown || 0); else parts++;   // CE-RAID: кучку CROWN уже положила экономика
    if (Object.keys(loot).length) {
      const q = S.owed[o] || (S.owed[o] = []);
      q.push({ id: 'r' + now.toString(36) + Math.random().toString(36).slice(2, 6), by: id, n: String(name || 'Лорд').slice(0, 24), at: now, ...loot, ...(bt.length ? { bt } : {}), ...(Object.keys(hd).length ? { hd } : {}) });
      while (q.length > 30) q.shift();
    }
    dirty = true;
    tgNotify('raid', o, id, name, loot);
    console.log('[raid] break', id, '→', o, 'lv', lvOf(p), JSON.stringify(loot), 'parts', parts, bt.length ? 'bt ' + JSON.stringify(bt) : '', Object.keys(hd).length ? 'hd ' + JSON.stringify(hd) : '');
    out.push({ ...r, ...raidDoorView(o, p, id), br: 1, loot, b });
  }
  return out.length ? out : null;
}

// Дрон 29.10 (16): ворота забора участка открываются только хозяину; остальным, чтобы войти, их надо сломать (удары gh: [{ o, n }]).
// Сломанные ворота 5 мин открыты для всех, без ударов 3 мин прочность снова полная. Грабежа нет — только проход. Всё в S.g.
const GATE_HP = [2500, 15000, 50000, 125000, 300000];   // прочность ворот по уровню забора 1…5 (вдвое слабее двери склада)
const GATE_OPEN_MS = 60 * 60 * 1000;   // Дрон 09.11: сломанные ворота забора 1 ч не восстанавливаются (было 5 мин)
const GATE_NEAR_M = 70;                                 // от центра участка до бьющего (забор по границе участка ~50 м)
const gateNear = (es) => Math.max(GATE_NEAR_M, ...((Array.isArray(es && es.f) ? es.f : []).map((v) => (Number(v) || 0) + 15)));   // GATE-FAR 03.12 (Дрон ← Артур): участок до 80 м, ворота на краю — 70 м не хватало, удар отбрасывался (err far), ХП «восстанавливалось»
const fLvOf = (p) => Math.max(0, Math.min(5, Math.floor(Number(p && p.es && p.es.s && p.es.fl) || 0)));
function gate(o, p, now) {
  const lv = fLvOf(p);
  if (!lv) return null;
  if (!S.g) S.g = {};
  let s = S.g[o];
  if (s && s.br && s.br <= now) { delete S.g[o]; dirty = true; s = null; }
  if (s && !s.br && s.t + DOOR_REGEN_MS < now) { delete S.g[o]; dirty = true; s = null; }
  return { s, mx: GATE_HP[lv - 1] * hpK(o) };
}
/** Ворота забора для всех: hp/mx, st — 0 целы, 1 сломаны (открыты); u — до когда (мс от сейчас). Нет забора — null. */
export function raidGateView(o, p) {
  if (!api) return null;
  const now = Date.now(), g = gate(String(o), p, now);
  if (!g) return null;
  const { s, mx } = g;
  if (!s) return { hp: mx, mx, st: 0 };
  if (s.br > now) return { hp: 0, mx, st: 1, u: s.br - now };
  return { hp: Math.max(0, Math.min(mx, s.hp)), mx, st: 0 };
}
// Дрон 30.10: хозяину — уведомление, что ломают его ворота. Одно нападение = одна запись S.gl[o] { k, by, n, at, br }:
// новая запись (и новое сообщение у хозяина) не чаще раза в GATE_WARN_MS, пока бьют — только обновляется. Хозяин получает gl с /kingdoms/pos сутки.
const GATE_WARN_MS = 10 * 60 * 1000, GATE_LOG_MS = 24 * 60 * 60 * 1000;
function gateLog(o, id, d, w, now, br) {
  if (!S.gl) S.gl = {};
  let e = S.gl[o];
  const fresh = !e || e.at + GATE_WARN_MS < now;
  if (fresh) e = S.gl[o] = { k: now.toString(36), br: 0 };
  const lp = w.players[id];
  e.by = id; e.n = String(id) === '446223925' ? 'Лорд' : String(d.name || (lp && lp.name) || 'Лорд').slice(0, 24); e.at = now;   // HIDE-KILL 04.12
  if (fresh) tgNotify('gate', o, id, e.n);
  if (br && !e.br) tgNotify('gate_br', o, id, e.n);
  if (br) e.br = 1;
}
/** Удары по воротам чужих заборов от лорда id (d.gh) — ответ ghr: [{ o, hp, mx, st, u?, br?, err? }]. */
export function raidGateHits(id, d) {
  if (!api || !Array.isArray(d.gh) || !d.gh.length) return null;
  id = String(id);
  const w = api.kgLoad(), now = Date.now(), out = [];
  const len = Math.hypot(Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0);
  for (const h of d.gh.slice(0, 8)) {
    const o = String((h && h.o) || ''), p = w.players[o];
    if (!o || o === id || !p || !p.es || !Array.isArray(p.es.h)) continue;
    if (api.areFr && api.areFr(id, o)) { out.push({ o, ...raidGateView(o, p), err: 'friend' }); continue; }   // FR-RAID 07.12: ворота друга не ломаются
    const g = gate(o, p, now), c = p.es.h, cl = Math.hypot(Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0);
    if (!g || cl < 1e-6) continue;
    const r = { o };
    const dot = len > 1 ? (Number(d.x) * c[0] + Number(d.y) * c[1] + Number(d.z) * c[2]) / len / cl : -1;
    if (Math.acos(Math.max(-1, Math.min(1, dot))) * api.planetR > gateNear(p.es)) { out.push({ ...r, ...raidGateView(o, p), err: 'far' }); continue; }
    if (p.dome && p.dome.nb && Number(p.dome.exp) > now && !raidAllow(id, o)) { out.push({ ...r, ...raidGateView(o, p), err: 'dome' }); continue; }   // Дрон 05.11: NFT-меч ломает ворота и под куполом (как дверь склада)
    const { s: s0, mx } = g;
    if (s0 && s0.br > now) { out.push({ ...r, ...raidGateView(o, p) }); continue; }
    if (!num(h.n)) continue;
    if (!hitOk(id, now)) { out.push({ ...r, ...raidGateView(o, p) }); continue; }
    const n = Math.max(1, Math.round(Math.min(hitCap(id, w), num(h.n)) / DOOR_DEF_K));
    const s = s0 || (S.g[o] = { hp: mx, t: now });
    s.hp = Math.min(mx, s.hp) - n; s.t = now; dirty = true;
    gateLog(o, id, d, w, now, s.hp <= 0);
    if (s.hp > 0) { out.push({ ...r, hp: s.hp, mx, st: 0 }); continue; }
    s.hp = 0; s.br = now + GATE_OPEN_MS; s.by = id;
    console.log('[raid] gate break', id, '→', o, 'fl', fLvOf(p));
    out.push({ ...r, ...raidGateView(o, p), br: 1 });
  }
  return out.length ? out : null;
}

/** Дрон 29.10 (3): купола после грабежа — { o, exp, by, bu }: by (грабитель) пускается до bu (пока лежит мешок). */
export function raidDomes() {
  if (!api) return [];
  const now = Date.now(), out = [];
  for (const o in S.d) { const s = S.d[o]; if (s && s.by && s.br && s.br <= now && s.sh > now) out.push({ o, exp: s.sh, by: s.by, bu: s.br }); }   // Дрон 29.10 (4): купол встаёт, когда кончились 10 мин мешка
  return out;
}

/** Мои долги после взломов (rd) и моя дверь (dm); ra — подтверждённые клиентом списания. */
export function raidView(id, d, p) {
  if (!api) return {};
  id = String(id);
  if (Array.isArray(d.ra) && d.ra.length && S.owed[id]) {
    const done = new Set(d.ra.slice(0, 40).map(String)), rest = S.owed[id].filter((x) => !done.has(x.id));
    if (rest.length !== S.owed[id].length) { if (rest.length) S.owed[id] = rest; else delete S.owed[id]; dirty = true; }
  }
  const out = {};
  if (S.owed[id] && S.owed[id].length) out.rd = S.owed[id].slice(0, 10);
  if (p && Array.isArray(p.np)) { const v = raidDoorView(id, p); if (v) out.dm = v; }   // Дрон 09.11: хозяин видит ХП своей двери всегда, не только побитой
  if (p) { const g = raidGateView(id, p); if (g) out.gm = g; }   // Дрон 09.11: и ХП своих ворот забора
  const gl = S.gl && S.gl[id], now = Date.now();
  if (gl && gl.at + GATE_LOG_MS < now) { delete S.gl[id]; dirty = true; }
  else if (gl) { const v = raidGateView(id, p); out.gl = { k: gl.k, n: gl.n, br: gl.br, ago: now - gl.at, ...(v ? { hp: v.hp, mx: v.mx, st: v.st } : {}) }; }
  return out;
}

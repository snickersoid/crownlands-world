// S2FULL 23.11.2026 (Олег 17–20.11, BIBLE §18 «ТАЙНА»): истинный облик Сурмага — бой целиком.
// Цикл: маленького Сурмага прогнали (kgSurmag → 0) → из руин Кагуна встаёт огромный → облетает материки (Лабия, Солярия,
// Понтолас), на каждом: забор участка −1 ур. всем (не ниже 1), порча добычи тем, кто не вложился в Пронзатель своего
// материка. Защита: Городской купол над землёй и взрослый Василиск (50 ур.) — и от забора, и от порчи; вклад — от порчи.
// Пронзатель — на каждом материке свой, лорды материка строят вместе за золото (списывает сервер), стреляет копьями.
// Над материком с готовым Пронзателем Сурмаг раскрывает грудь — только в эти секунды копьё попадает (одно попадание
// за раскрытие). HITS попаданий — гибель: порча снимается со всех, вкладчики материка-победителя получают право на Кагун
// до следующего пробуждения, при ПЕРВОЙ победе готовится список раздачи пула (не отправляется — решает Олег).
// Всё время и все проверки — здесь; клиент только показывает.
import fs from 'fs';
import path from 'path';

const CONTS = ['bor', 'niva', 'kryazh'];                     // Лабия, Солярия, Понтолас (Кагун — свободная земля, Пронзателя нет)
const FAST = process.env.S2_FAST === '1';                    // песочница: всё быстрее
const envN = (k, d) => (FAST && Number(process.env[k]) > 0 ? Number(process.env[k]) : d);   // переопределения — только в песочнице (S2_FAST)
const RISE_S = FAST ? 12 : 45;                               // сцена у руин (surmag-rise), потом взлёт
const FLY_S = FAST ? 6 : 40;                                 // перелёт между материками
const HOVER_S = envN('S2_HOVER', FAST ? 60 : 300);           // кружит над материком
const CH_PER = FAST ? 20 : 75, CH_AT = FAST ? 6 : 30, CH_LEN = FAST ? 8 : 12;   // раскрытие груди: раз в CH_PER с, с CH_AT, CH_LEN с
const HITS = envN('S2_HITS', 5);                             // попаданий в сердце до гибели (§18: «несколько»; budget-2.0: ~5)
const PER_LORD = envN('S2_PER_LORD', 100_000), MIN_LORDS = 20;   // Пронзатель: 100 000 золота за каждого лорда материка, минимум как за 20
const SPEAR = envN('S2_SPEAR', 50_000);                      // копьё — 50 000 золота (золотых яиц в 2.0 пока нет)
const GIVE_MIN = envN('S2_GIVE_MIN', 1_000);                 // меньший вклад не принимаем (защита от порчи «за 1 золото»)
const CURSE_K = [1, 2, 2.5, 3, 4];                           // время добычи по числу приходов (потолок ×4)
const FIELD_STEP = 0.2, FIELD_MIN = 0.2;                     // поле добычи −20% за приход, не меньше 20%
const BASIL_LVL = 50;

let H = null, S = null, dirty = false, file = '';
const basil = new Map();                                     // id → время последней позы со взрослым Василиском (эфемерно)
const lastFire = new Map();

function fresh() { return { v: 1, wakes: 0, kills: 0, ph: 'idle', at: 0, route: [], hp: HITS, hitOpen: {}, hitLog: [], pz: {}, curse: {}, fk: {}, fkl: {}, kr: null, firstKill: null }; }
function pz(c) { return (S.pz[c] ??= { need: 0, got: 0, done: 0, by: {}, spears: 0, fired: 0 }); }
function save() { if (!dirty) return; dirty = false; try { fs.writeFileSync(file + '.tmp', JSON.stringify(S)); fs.renameSync(file + '.tmp', file); } catch (e) { console.error('[s2] save', e && e.message); } }
function jlog(o) { try { fs.appendFileSync(path.join(H.dataDir, 'surmag2.jsonl'), JSON.stringify({ t: Date.now(), ...o }) + '\n'); } catch (_) {} console.log('[s2]', JSON.stringify(o).slice(0, 300)); }

/** Материк лорда — по гектару его квадрата (es.pd); нет квадрата — null. */
function contOf(p) {
  if (!p || !p.es || !p.es.s || p.es.pd == null) return null;
  const nl = H.nl && H.nl();
  const c = nl && nl.nlParcelCont ? nl.nlParcelCont(p.es.pd) : null;
  return CONTS.includes(c) ? c : null;
}
function lordsOf(c) { const w = H.kgLoad(), out = []; for (const pid in w.players) if (contOf(w.players[pid]) === c) out.push(pid); return out; }
function domeSafe(p, now) { return !!(p && p.dome && p.dome.defId === 'dome_city' && Number(p.dome.exp) > now); }
function basilSafe(id, now) { const t = basil.get(String(id)); return !!t && now - t < 3 * 86400_000; }   // Василиск видели за последние 3 суток
function gaveTo(c, id) { const z = S.pz[c]; return !!(z && Number(z.by[String(id)]) > 0); }

/** Маршрут облёта от момента t0: подъём у руин, затем материки по кругу в случайном порядке. */
function plan(t0) {
  const order = CONTS.slice().sort(() => Math.random() - 0.5), route = [];
  let t = t0 + RISE_S * 1000;
  for (const c of order) { t += FLY_S * 1000; route.push({ c, a: t, b: t + HOVER_S * 1000, done: 0 }); t += HOVER_S * 1000; }
  return route;
}
function cur(now) {
  if (S.ph !== 'flight') return null;
  for (const r of S.route) if (now >= r.a && now < r.b) return r;
  return null;
}
/** Раскрыта ли грудь над участком маршрута r в момент now; номер раскрытия (для «одно попадание за раскрытие»). */
function chest(r, now) {
  if (!r) return null;
  const s = (now - r.a) / 1000, i = Math.floor(s / CH_PER), k = s - i * CH_PER;
  return k >= CH_AT && k < CH_AT + CH_LEN ? { i, left: Math.round((CH_AT + CH_LEN - k) * 1000), key: r.c + ':' + r.a + ':' + i } : { i, next: Math.round(((k < CH_AT ? CH_AT - k : CH_PER - k + CH_AT)) * 1000) };
}

/** Маленького Сурмага прогнали — встаёт огромный (каждый раз). */
export function s2Wake(who, why) {
  if (!S) return;
  const now = Date.now();
  if (S.ph === 'flight') { jlog({ ev: 'wake_skip', why: 'flying' }); return; }
  S.wakes++; S.ph = 'flight'; S.at = now; S.route = plan(now); S.kr = null;   // право на Кагун — до следующего пробуждения
  if (!(S.hp > 0)) S.hp = HITS;
  for (const c of CONTS) { const z = pz(c); if (!z.done) { const n = lordsOf(c).length; z.need = PER_LORD * Math.max(MIN_LORDS, n); z.lords = n; } }
  dirty = true; save();
  jlog({ ev: 'wake', n: S.wakes, why: why || 'surmag', who: (who || []).slice(0, 40), route: S.route.map((r) => r.c), need: Object.fromEntries(CONTS.map((c) => [c, S.pz[c].need])) });
}

/** Прилёт на материк: забор и порча. */
function arrive(r, now) {
  r.done = 1; dirty = true;
  const w = H.kgLoad(); let fence = 0, cursed = 0, safe = 0, prot = 0, est = false;
  for (const pid in w.players) {
    const p = w.players[pid];
    if (contOf(p) !== r.c) continue;
    if (domeSafe(p, now) || basilSafe(pid, now)) { safe++; continue; }
    const fl = Math.floor(Number(p.es.fl) || 0);
    if (fl >= 2) { p.es.fl = fl - 1; S.fk[pid] = (S.fk[pid] || 0) + 1; S.fkl[pid] = fl - 1; fence++; est = true; }
    if (gaveTo(r.c, pid)) { prot++; continue; }
    S.curse[pid] = Math.min(20, (S.curse[pid] || 0) + 1); cursed++;
  }
  if (est) { w.estV = (Number(w.estV) || 0) + 1; H.kgSave(); }
  jlog({ ev: 'arrive', c: r.c, fence, cursed, safe, prot });
}

function tick() {
  if (!S) return;
  const now = Date.now();
  if (S.ph === 'flight') {
    for (const r of S.route) if (!r.done && now >= r.a) arrive(r, now);
    const last = S.route[S.route.length - 1];
    if (!last || now >= last.b) { S.ph = 'idle'; dirty = true; jlog({ ev: 'gone', hp: S.hp }); }
  }
  save();
}

function kill(c, by, now) {
  S.kills++; S.ph = 'idle'; S.hp = HITS; S.curse = {};                     // порча снимается со всех материков
  const ids = Object.keys(S.pz[c].by);
  S.kr = { c, ids, at: now };                                              // право на Кагун — вкладчикам победителя до следующего пробуждения
  for (const k of CONTS) { const z = pz(k); z.spears = 0; }
  dirty = true;
  if (!S.firstKill) {
    S.firstKill = { at: now, c, by };
    // Пул «Убей истинное лицо Сурмага»: список и доли — для Олега. Ничего не отправляется.
    const all = {}; for (const k of CONTS) for (const [id, g] of Object.entries(S.pz[k].by)) all[id] = (all[id] || 0) + g;
    const w = H.kgLoad(), sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    const rows = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([id, g]) => ({ id, name: (w.players[id] && w.players[id].name) || '', gold: g, share: +(g / Math.max(1, sum(o))).toFixed(6) }));
    try { fs.writeFileSync(path.join(H.dataDir, 'surmag2-pool-plan.json'), JSON.stringify({ at: new Date(now).toISOString(), winner: c, by, note: 'Раздача пула не отправлена: решает Олег. winners — вкладчики Пронзателя материка-победителя, all — все вкладчики.', winners: rows(S.pz[c].by), all: rows(all) }, null, 1)); } catch (e) { console.error('[s2] pool', e && e.message); }
  }
  jlog({ ev: 'kill', c, by, kills: S.kills, kr: ids.length });
}

/** Ответ для /kingdoms/pos: что видит лорд. d.s2b — у лорда взрослый Василиск. */
export function s2Pose(id, d) {
  if (!S) return null;
  id = String(id); const now = Date.now();
  if (d && d.s2b) basil.set(id, now);
  if (!S.wakes) return null;                                               // тайна: до первого пробуждения клиент ничего не знает
  const w = H.kgLoad(), p = w.players[id], c = contOf(p);
  const r = cur(now), ch = chest(r, now);
  const n = c && !gaveTo(c, id) ? Math.min(CURSE_K.length - 1, S.curse[id] || 0) : 0, nf = c && !gaveTo(c, id) ? (S.curse[id] || 0) : 0;
  const out = { v: 1, now, ph: S.ph, at: S.at, rise: RISE_S * 1000, route: S.route.map((x) => [x.c, x.a, x.b]), hp: S.hp, max: HITS, wk: S.wakes, kl: S.kills, my: c };
  if (r) out.ov = r.c;
  if (ch) { if (ch.left) { out.ch = ch.left; out.ci = ch.i; } else out.cn = ch.next; }
  if (n > 0) out.ck = CURSE_K[n];
  if (nf > 0) out.cf = Math.max(FIELD_MIN, +(1 - FIELD_STEP * nf).toFixed(2));
  if (S.fk[id]) { out.fk = S.fk[id]; out.fkl = S.fkl[id]; }
  if (S.kr && S.kr.ids.includes(id)) out.kr = 1;
  return out;
}

function view(id) {
  const w = H.kgLoad(), p = w.players[id], c = contOf(p), now = Date.now();
  const pzv = {};
  for (const k of CONTS) {
    const z = pz(k), top = Object.entries(z.by).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([i, g]) => [(w.players[i] && w.players[i].name) || 'Лорд', g]);
    pzv[k] = { need: z.need, got: z.got, done: z.done, sp: z.spears, n: Object.keys(z.by).length, my: Number(z.by[id]) || 0, top, lords: z.lords || 0 };
  }
  const H2 = H.ce && H.ce(), bal = H2 && H2.nlCents ? H2.nlCents(id) : 0;
  return { ok: true, ...s2Pose(id, null), pz: pzv, bal, spear: SPEAR, perLord: PER_LORD, minGive: GIVE_MIN, safe: domeSafe(p, now) || basilSafe(id, now) };
}

function pay(id, n, why) {
  const ce = H.ce && H.ce();
  if (!ce || !ce.nlCents || !ce.nlSpendC) return { ok: false, err: 'off' };
  if (ce.nlCents(id) < n) return { ok: false, err: 'gold' };
  const r = ce.nlSpendC(id, n, why);
  return r && r.ok === false ? { ok: false, err: r.error || 'gold' } : { ok: true };
}

/** POST /kingdoms/s2 { id, initData, op: view|give|spear|fire|wake|reset, n } */
export function s2Http(id, d) {
  if (!S) return { ok: false, err: 'off' };
  id = String(id); const op = String(d.op || 'view'), now = Date.now();
  if (op === 'view') return view(id);
  if (op === 'wake' || op === 'reset' || op === 'fast') {                   // только разработчикам (проверка подписи — в server.mjs)
    if (!H.isAdmin(id)) return { ok: false, err: 'admin' };
    if (op !== 'wake' && !FAST) return { ok: false, err: 'sandbox' };      // сброс и перемотка — только песочница: на бете сброс стёр бы оплаченные вклады
    if (op === 'wake') s2Wake([id], 'admin');
    if (op === 'reset') { S = fresh(); dirty = true; save(); jlog({ ev: 'reset', by: id }); }
    if (op === 'fast' && S.ph === 'flight') {                               // проверка: текущий материк заканчивается, следующий начинается сейчас
      const c0 = cur(now), r = c0 ? S.route[S.route.indexOf(c0) + 1] : S.route.find((x) => now < x.a);
      if (c0) c0.b = now;
      if (r) { const sh = r.a - now; for (const x of S.route) if (x.a >= r.a) { x.a -= sh; x.b -= sh; } }
      dirty = true; save();
    }
    return view(id);
  }
  if (!S.wakes) return { ok: false, err: 'secret' };
  const w = H.kgLoad(), c = contOf(w.players[id]);
  if (!c) return { ok: false, err: 'no_land' };
  const z = pz(c);
  if (op === 'give') {
    if (z.done) return { ok: false, err: 'built' };
    const n = Math.min(Math.floor(Number(d.n) || 0), z.need - z.got);
    if (!(n >= Math.min(GIVE_MIN, z.need - z.got)) || !(n > 0)) return { ok: false, err: 'min' };
    const r = pay(id, n, 's2_pz'); if (!r.ok) return r;
    z.got += n; z.by[id] = (z.by[id] || 0) + n; dirty = true;
    if (z.got >= z.need) { z.done = now; jlog({ ev: 'built', c, need: z.need, n: Object.keys(z.by).length }); }
    jlog({ ev: 'give', id, c, n, got: z.got });
    save(); return { ...view(id), did: 'give', n };
  }
  if (op === 'spear') {
    if (!z.done) return { ok: false, err: 'not_built' };
    if (z.spears >= 20) return { ok: false, err: 'spears_full' };
    const r = pay(id, SPEAR, 's2_spear'); if (!r.ok) return r;
    z.spears++; z.by[id] = (z.by[id] || 0) + SPEAR; dirty = true;
    jlog({ ev: 'spear', id, c, sp: z.spears });
    save(); return { ...view(id), did: 'spear' };
  }
  if (op === 'fire') {
    if (!z.done) return { ok: false, err: 'not_built' };
    if (!(z.spears > 0)) return { ok: false, err: 'no_spear' };
    if (now - (lastFire.get(c) || 0) < 1500) return { ok: false, err: 'busy' };
    const r = cur(now);
    if (!r || r.c !== c) return { ok: false, err: 'not_here' };
    lastFire.set(c, now);
    z.spears--; z.fired = (z.fired || 0) + 1; dirty = true;
    const ch = chest(r, now);
    if (!ch || !ch.left) { jlog({ ev: 'miss', id, c, why: 'closed' }); save(); return { ...view(id), did: 'fire', hit: 0, why: 'closed' }; }
    if (S.hitOpen[ch.key]) { jlog({ ev: 'miss', id, c, why: 'same_open' }); save(); return { ...view(id), did: 'fire', hit: 0, why: 'same_open' }; }
    S.hitOpen[ch.key] = id; S.hp--; S.hitLog.push({ at: now, c, id }); S.hitLog = S.hitLog.slice(-50);
    jlog({ ev: 'hit', id, c, hp: S.hp });
    const dead = S.hp <= 0;
    if (dead) kill(c, id, now);
    save(); return { ...view(id), did: 'fire', hit: 1, dead: dead ? 1 : 0 };
  }
  return { ok: false, err: 'op' };
}

/** Право на Кагун (безопасная добыча нефти): лорд среди вкладчиков материка-победителя. */
/** OILFULL 23.11: огромный Сурмаг сейчас в небе (маленького в руинах нет). */
export function s2Flying() { return !!(S && S.ph === 'flight'); }
export function s2KagunRight(id) { return !!(S && S.kr && S.kr.ids.includes(String(id))); }

export function initSurmag2(h) {
  H = h; file = path.join(h.dataDir, 'surmag2.json');
  try { S = JSON.parse(fs.readFileSync(file, 'utf8')); if (!S || S.v !== 1) S = fresh(); }
  catch (e) { if (e && e.code !== 'ENOENT') console.error('[s2] state:', e.message); S = fresh(); }
  setInterval(tick, 2000).unref?.();
  console.log('[s2] пробуждений:', S.wakes, 'побед:', S.kills, 'фаза:', S.ph, FAST ? '(FAST)' : '');
}

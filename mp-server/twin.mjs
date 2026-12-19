// Двойник лорда (Олег 19.10.2026): пока лорд не в сети, его двойник живёт в мире сам — ходит у своего поместья,
// собирает еду, бьётся с чудовищами, отвечает на письма, здоровается с прохожими и торгует едой на рынке своего
// материка. Когда лорд заходит, ему в почту приходит короткая сводка. Без ИИ и интернета, только сервер мира.
// Кому включено — TWIN_IDS (по умолчанию Олег), выключатель TWIN_ENABLED=0. Состояние — /data/twin.json,
// сводки — /data/twin-journal.jsonl. Добыча кладётся в профиль лорда (surv:kw-inv: еда, кошель, баланс) раз в минуту,
// пока лорд не в сети, — его клиент забирает её при входе (по ключу побеждает более поздняя запись).
import fs from 'fs';
import { wikiReply, wikiLang } from './agents-wiki.mjs';
import { nlTwinSubs, TWIN_PLANS, nlLog } from './new-lands.mjs';   // Олег 21.10: подписки на двойника из магазина
import { POINTS, oceanScore } from './quests-geo.mjs';     // Дрон 01.11: сырьё — в царском месторождении материка, как у игрока
import { walkers, walkerAt, walkerDry, skeletons } from './twin-walkers.mjs';   // Дрон 01.11: охота — на настоящего зверя по его расписанию

const env = (k, d) => { const s = process.env[k]; const n = Number(s); return s != null && s !== '' && Number.isFinite(n) ? n : d; };
const IDS = String(process.env.TWIN_IDS ?? '<ADMIN_TG_ID>').split(',').map((s) => s.trim()).filter((s) => /^\d{3,20}$/.test(s));
const AWAY_MS = env('TWIN_AWAY_MIN', 10) * 60_000;      // столько без признаков настоящего клиента — лорд «не в сети», двойник выходит
const FOOD_PER_H = env('TWIN_FOOD_PER_H', 60);          // 🌾 в час работы на поле (так работает сам лорд; двойник по подписке — долей work тарифа)
const FOOD_CAP = env('TWIN_FOOD_CAP', 480);             // потолок еды за одно отсутствие
const CROWN_CAP = env('TWIN_CROWN_CAP', 800);             // потолок добычи с чудовищ за одно отсутствие (в кошель)
const FOOD_KEEP = env('TWIN_FOOD_KEEP', 200);           // столько еды двойник не продаёт
const FOOD_PRICE = env('TWIN_FOOD_PRICE', 2);           // обычная цена 🌾: продаёт по ней (или по самой низкой на прилавке), покупает вдвое дешевле
const BUY_SHARE = env('TWIN_BUY_SHARE', 0.2);           // на покупки — не больше этой доли баланса за отсутствие
const MAX_AWAY_H = env('TWIN_MAX_H', 24);               // дольше — двойник отдыхает дома и ничего не копит
const FROM_ID = '9999000090', FROM_NAME = '🪞 Двойник'; // от кого приходит сводка
const K = env('TWIN_TEST_K', 1);                        // только для проверки: во сколько раз быстрее идёт распорядок
const mins = (a, b) => rnd(a, b) * 60_000 / K;
const R = 2400, SPEED = 3.5, STEP = 1000;
const MOBS = [   // уровни — как у клиента (WOLF_LVL 20, DEER_LVL 10), золото — mobGold: 3 × уровень, старший вдвое
  { ru: 'волк', lvl: 20 }, { ru: 'олень', lvl: 10 }, { ru: 'вожак стаи', lvl: 26, elite: 1 },
  { ru: 'скелет', lvl: 5 }, { ru: 'большой скелет', lvl: 10, elite: 1 },   // Дрон 01.11: кладбища Острова Нубов (SKEL_LVL, BOSS_LVL)
];
// Дрон 08.11: бой двойника идёт по-настоящему, по секундам, как у лорда в игре: жизни, атака и защита зверя — как в клиенте
// (wHp0 / wAtk / wDef), сила двойника — атака, темп ударов и защита его лорда с последней позы (look.a / pa / fi / df).
// Урон по зверю общий для всех (kgMobHits), зверь кусает в ответ. Ударил игрок — двойник бьётся с ним (kgHits), ослаб — отступает.
const BEAST = { wolf: { hp: 1300, atk: 48, def: 100 }, alpha: { hp: 5200, atk: 77, def: 100 }, deer: { hp: 920, atk: 20, def: 100 }, skel: { hp: 1120, atk: 12, def: 20 }, bskel: { hp: 5900, atk: 27, def: 40 } };
// BEAR-TW 25.11 (Дрон: «двойнику вменить нападать, кроме волков и оленей, на медведей — хоть шкуры будет приносить»):
// на охоте двойник ходит и к логовам медведей своего материка (раскладку присылает клиент — bd в /kingdoms/pos, twinBears).
// Медведь — как в клиенте (bears.ts): ур. 15–35 (в Кагуне до 60), жизни 140 × ур., атака 28 + 1.6 × ур., защита 35 + 1.4 × ур.
// Победил — шкура по сорту (peltGrade клиента), с 50 ур. ещё трофей; несёт домой и кладёт в сумку лорда (surv:kw-bear, как peltAdd).
// Пал по дороге — ноша шкур пропадает. Логово после победы пустует 6 мин (RESPAWN клиента).
const TWIN_HUNT = env('TWIN_HUNT', 1) > 0;   // AFK-OUT 02.12 выключала; TWIN-HUNT 03.12 (Дрон): охота двойника вернулась, выключить — TWIN_HUNT=0
const BEAR_CH = 0.4, BEAR_RESP = 6 * 60_000, BEAR_FAR = 900;
const bearLvl = (kg) => 15 + Math.floor(((kg ? 60 : 35) - 15 + 1) * Math.pow(Math.random(), 1.6));
const peltGrade = (lvl) => (lvl >= 33 ? 2 : lvl >= 24 ? 1 : 0);
const PELT_DROP = { deer: [1, 2], wolf: [2, 3], bear: [3, 5] }, peltRoll = (sp) => PELT_DROP[sp][Math.random() < 0.25 ? 1 : 0];   // HIDE-ALL 28.11 = bears.ts
const BITE_S = 1.3, MOB_K = 0.8, FIGHT_MAX = 120_000, DUEL_LOSE = 20_000, REACH = 3, PVP_DEF = 30;   // PVP_DEF — HERO_DEF клиента
const dmgRoll = (atk, def) => Math.max(1, Math.round(atk * 100 / (100 + Math.max(0, def)) * (0.85 + Math.random() * 0.3) * (Math.random() < 0.1 ? 1.8 : 1)));   // combatDmg клиента
const lordPow = (t) => { const L = t.look || {}, n = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d); return { a: n(L.a, 70), pa: n(L.pa, 70), fi: Math.max(0.2, n(L.fi, 0.5)), df: n(L.df, 30) }; };
// Олег 21.10: двойник по подписке носит сырьё по очереди (еда, дерево, руда) — скорость = доля work тарифа (неделя ¼ человека).
// Бой не всегда победа: шанс = сила / (сила + уровень зверя), сила — уровень лошади + здоровье героя / 15, × качество тарифа.
const RAW = [{ k: 'food', ic: '🌾', say: '🌾 Собираю урожай' }, { k: 'wood', ic: '🪵', say: '🪵 Рублю лес' }, { k: 'ore', ic: '⛏', say: '⛏ Добываю руду' }];
const ZONE_RAW = { niva: 0, bor: 1, kryazh: 2 };   // Дрон 29.10: двойник добывает только сырьё своего материка (Солярия — еда, Лабия — дерево, Понтолас — руда)
const FIGHT_Q = { own: 1.5, week: 1, month: 1.25, year: 1.5 };
const subs = () => { try { return nlTwinSubs() || {}; } catch (_) { return {}; } };
const ids = () => [...new Set([...IDS, ...Object.keys(subs())])];
const tierOf = (id) => IDS.includes(String(id)) ? 'own' : (subs()[String(id)] || null);
const workK = (tier) => tier === 'own' || !TWIN_PLANS[tier] ? 1 : TWIN_PLANS[tier].work;
const ZONE_RU = { bor: 'Лабии', niva: 'Солярии', kryazh: 'Понтоласа', kagun: 'Кагуна' };

let api = null, file = '', S = { v: 1, p: {} }, dirty = false;
const centers = {};
const real = new Map();      // id → когда был признак настоящего клиента (поза или синхронизация профиля)
const v3 = (a) => ({ x: a[0], y: a[1], z: a[2] });
const arr = (p) => [p.x, p.y, p.z];
const norm = (p) => { const l = Math.hypot(p.x, p.y, p.z) || 1; return { x: p.x / l, y: p.y / l, z: p.z / l }; };
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const tang = (d, to) => norm(sub(to, add({ x: 0, y: 0, z: 0 }, d, dot(d, to))));
const rnd = (a, b) => a + Math.random() * (b - a);
const around = (c, m) => norm(add(c, tang(c, norm({ x: Math.random() - 0.5, y: Math.random() - 0.5, z: Math.random() - 0.5 })), (m * Math.random()) / R));
const step = (a, b, t) => { const w = ang(a, b); return w < 1e-9 ? a : norm(add(a, sub(b, a), Math.min(1, t / w))); };
const fmtDur = (ms) => { const m = Math.max(1, Math.round(ms / 60000)), h = Math.floor(m / 60); return h ? `${h} ч ${m % 60} мин` : `${m} мин`; };

function load() { try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); if (o && o.p) S = o; } catch (_) {} }
function save() { if (!dirty) return; try { fs.writeFileSync(file + '.tmp', JSON.stringify(S)); fs.renameSync(file + '.tmp', file); dirty = false; } catch (e) { console.error('[twin] save', e && e.message); } }

export function initTwin(a) {
  if (process.env.TWIN_ENABLED === '0') { console.log('[twin] выключен'); return; }
  api = a; file = a.dataDir + '/twin.json'; load();
  try {   // центры материков — те же, что у экономики (NL_GEO в new-lands.mjs), как у рыцарей
    const g = JSON.parse(fs.readFileSync(new URL('./new-lands.mjs', import.meta.url), 'utf8').match(/const NL_GEO = (\{.*?\});\n/s)[1]);
    for (const k of ['bor', 'niva', 'kryazh', 'kagun']) if (g.centers[k]) centers[k] = norm(v3(g.centers[k]));
  } catch (e) { console.error('[twin] география', e && e.message); }
  setInterval(() => { try { tick(); } catch (e) { console.error('[twin] tick', e && e.stack); } }, STEP);
  setInterval(save, 5000);
  console.log('[twin] двойники для', ids().join(','), '+ подписчики магазина');
}

/** Дрон 01.11: зоны Острова Нубов от клиента (nz в /kingdoms/pos: [вид, x, y, z]) — куда двойник на острове ходит за сырьём и на скелетов. */
export function twinIsle(list) {
  if (!api || !Array.isArray(list) || (S.isleAt && Date.now() - S.isleAt < 600_000)) return;
  const z = { wood: [], stone: [], food: [], grave: [] }, ic = POINTS.isle && v3(POINTS.isle);
  for (const r of list.slice(0, 16)) {
    if (!Array.isArray(r) || !z[r[0]] || !ic) continue;
    const d = norm({ x: Number(r[1]), y: Number(r[2]), z: Number(r[3]) });
    if (Number.isFinite(d.x) && ang(d, ic) * R < 230) z[r[0]].push(arr(d));
  }
  if (!z.wood.length || !z.stone.length || !z.food.length || !z.grave.length) return;
  S.isle = z; S.isleAt = Date.now(); dirty = true;
}

/** BEAR-TW 25.11: логова медведей от клиента (bd: [[x, y, z], …]) — раскладка из декора одинакова у всех, берём раз в 6 ч. */
export function twinBears(list) {
  if (!api || !Array.isArray(list) || (S.bears && S.bearsAt && Date.now() - S.bearsAt < 6 * 3600_000)) return;
  const out = [];
  for (const r of list.slice(0, 80)) {
    if (!Array.isArray(r)) continue;
    const d = norm({ x: Number(r[0]), y: Number(r[1]), z: Number(r[2]) });
    if (Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.z)) out.push(arr(d));
  }
  if (out.length < 4) return;
  S.bears = out; S.bearsAt = Date.now(); S.bearAt = {}; dirty = true;
  console.log('[twin] логова медведей:', out.length);
}
/** BEAR-TW 25.11: шкуры, принесённые двойником, — в сумку лорда (ключ surv:kw-bear, как peltAdd клиента). pp: [обычных, густых, матёрых, трофеев]. */
function peltPut(id, pp) {
  try {
    const f = profPath(id), prof = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!prof || !prof.keys) return false;
    const cur = prof.keys['surv:kw-bear']; let o = {}; try { o = JSON.parse((cur && cur.v) || '{}') || {}; } catch (_) { o = {}; }
    const g = [0, 1, 2].map((k) => Math.max(0, Math.floor(Number(Array.isArray(o.g) ? o.g[k] : 0) || 0)) + (pp[k] || 0));
    const now = Date.now();
    prof.keys['surv:kw-bear'] = { v: JSON.stringify({ ...o, n: g[0] + g[1] + g[2], g, r: Math.max(0, Math.floor(Number(o.r) || 0)) + (pp[3] || 0) }), t: Math.max(now, ((cur && cur.t) || 0) + 1) };
    prof.upd = now;
    fs.writeFileSync(f + '.tmp', JSON.stringify(prof)); fs.renameSync(f + '.tmp', f);
    return true;
  } catch (e) { console.error('[twin] шкуры', id, e && e.message); return false; }
}

/** Сейчас за лорда в мире ходит двойник (лорд не в сети) — для рыцарей и сводки это не живой игрок (25.10). */
export function twinOn(id) { const t = S.p[String(id)]; return !!(t && t.on); }

/** Признак настоящего клиента лорда: поза из /kingdoms/pos или синхронизация профиля (вызывать до kgPose). */
export function twinReal(id) {
  id = String(id); if (!api || (!ids().includes(id) && !(S.p[id] && S.p[id].on))) return;
  const now = Date.now(); real.set(id, now);
  const t = S.p[id] || (S.p[id] = { on: false });
  if (now - (t.lastReal || 0) > 30_000) dirty = true;    // на диск — не чаще раза в полминуты
  t.lastReal = now;
  if (t.on) { t.on = false; t.back = now; dirty = true; setTimeout(() => { try { report(id); } catch (e) { console.error('[twin] report', e && e.stack); } }, 8000); }   // мир у лорда ещё грузится — сводку чуть позже
}

function realSeen(id, p) { return Math.max(real.get(id) || 0, (S.p[id] && S.p[id].lastReal) || 0) || (p && p.seen) || 0; }

const profPath = (id) => api.profileDir + '/' + id + '.json';
const invParse = (e) => { try { const o = JSON.parse((e && e.v) || '{}') || {}; if (o.gold !== undefined) { if (o.crown === undefined) o.crown = o.gold; delete o.gold; } if (o.purse !== undefined) { if (o.crownBag === undefined) o.crownBag = o.purse; delete o.purse; } return o; } catch (_) { return {}; } };   // CE-NOGOLD2: старые профили хранили gold/purse
function invGet(id) { try { return invParse(JSON.parse(fs.readFileSync(profPath(id), 'utf8')).keys['surv:kw-inv']); } catch (_) { return {}; } }
/** Изменить кошель/еду/баланс лорда в профиле так же, как это сделал бы его клиент. */
function invEdit(id, fn) {
  try {
    const f = profPath(id), prof = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!prof || !prof.keys) return false;
    const cur = prof.keys['surv:kw-inv'], inv = invParse(cur);
    for (const k of ['crown', 'food', 'wood', 'stone', 'ore', 'fur', 'crownBag']) inv[k] = Math.max(0, Math.floor(Number(inv[k]) || 0));
    fn(inv);
    const now = Date.now();
    prof.keys['surv:kw-inv'] = { v: JSON.stringify(inv), t: Math.max(now, ((cur && cur.t) || 0) + 1) };
    prof.upd = now;
    fs.writeFileSync(f + '.tmp', JSON.stringify(prof)); fs.renameSync(f + '.tmp', f);
    return true;
  } catch (e) { console.error('[twin] профиль', id, e && e.message); return false; }
}

/** Дрон 01.11 (2): несколько ключей профиля разом (как клиент): fn(...объекты) меняет их; false — не писать. */
function profEdit(id, keys, fn) {
  try {
    const f = profPath(id), prof = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!prof || !prof.keys) return false;
    const objs = keys.map((k) => { try { return JSON.parse((prof.keys[k] && prof.keys[k].v) || 'null'); } catch (_) { return null; } });
    if (fn(...objs) === false) return false;
    const now = Date.now();
    keys.forEach((k, i) => { if (objs[i] != null) prof.keys[k] = { v: JSON.stringify(objs[i]), t: Math.max(now, ((prof.keys[k] && prof.keys[k].t) || 0) + 1) }; });
    prof.upd = now;
    fs.writeFileSync(f + '.tmp', JSON.stringify(prof)); fs.renameSync(f + '.tmp', f);
    return true;
  } catch (e) { console.error('[twin] профиль', id, e && e.message); return false; }
}
// Дрон 01.11 (2): работа двойника — выбирает лорд в «Люди → 🪞 Двойник» (ключ профиля surv:kw-twin-mode):
// gather — добывать сырьё, hunt — охотиться, haul — носить сырьё из запаса в переработку поместья.
// Квест острова не пройден — двойник не уходит с Острова Нубов: только добывает сырьё острова и носит на свой квадрат.
const MODES = ['gather', 'hunt'];   // TW-NOHAUL 25.11 (Дрон): «склад ⇄ переработка» убрано, у кого было haul — добывает (gather)
const ISLE_NEED = 10000;   // NOOB_SCROLL_NEED клиента: столько каждого сырья на квадрате — свиток
const ISLE_IN = 150;       // ISLE_R клиента
const EST_CAP = [30, 60, 100, 150, 220, 300], PROD_RES = { mine: 'ore', saw: 'wood', mill: 'food' };   // Дрон 06.11: квадрат сырья вдвое больше (x2 ниже, как EST_RAW_K в клиенте)
function profState(id) {
  try {
    const k = JSON.parse(fs.readFileSync(profPath(id), 'utf8')).keys || {};
    const j = (x) => { try { return JSON.parse((k[x] && k[x].v) || 'null'); } catch (_) { return null; } };
    const n = j('surv:kw-noob-v1'), e = j('surv:kw-estate-v1'), m = String((k['surv:kw-twin-mode'] && k['surv:kw-twin-mode'].v) || ''), kg = Number(j('surv:kw-twin-kg'));
    return { nb: !!n && !(n.scroll && n.weapon && n.ticket), plot: n && Array.isArray(n.plot) ? n.plot : null, store: (n && n.store) || {},
      mode: MODES.includes(m) ? m : 'gather', kg: Number.isFinite(kg) && kg > 0 ? kg : 0, prod: e && e.prod && Array.isArray(e.prod.d) && PROD_RES[e.prod.k] ? { d: e.prod.d, res: PROD_RES[e.prod.k] } : null };
  } catch (_) { return null; }
}
/** Раз в минуту — квест острова, работа и переработка из профиля; квест не пройден, а двойник не на острове — домой на квадрат. */
function sync(id, t, p, now, force) {
  if (!force && now - (t.pst || 0) < 60_000) return;
  t.pst = now; const st = profState(id); if (!st) return;
  t.mode = st.mode; t.store = st.store; t.prod = st.prod ? arr(norm(v3(st.prod.d))) : null; t.pres = st.prod ? st.prod.res : null; t.kg = st.kg;
  const ic = POINTS.isle && norm(v3(POINTS.isle));
  if (!st.nb || !ic) { if (t.nb) { t.nb = 0; zoneSet(t, p); } return; }
  const pl = st.plot ? norm(v3(st.plot)) : p && Array.isArray(p.np) ? norm(v3(p.np)) : null;
  const home = pl && ang(pl, ic) * R < ISLE_IN ? pl : ang(v3(t.home), ic) * R < ISLE_IN - 10 ? v3(t.home) : ic;
  t.nb = 1; t.home = arr(home); t.zc = t.home; t.zr = 0; t.zone = zoneOf(home);
  if (['hunt', 'fight', 'hgo'].includes(t.act)) { t.act = 'home'; t.goal = t.home; t.until = now + 20_000; t.mob = null; }   // на острове — только добыча
  if (ang(v3(t.d), ic) * R > ISLE_IN || (t.goal && ang(v3(t.goal), ic) * R > ISLE_IN)) {
    t.d = t.home; t.goal = t.home; t.act = 'home'; t.until = now + 20_000; t.mob = null; t.carry = null;
    console.log('[twin]', id, 'квест острова не пройден — двойник вернулся на Остров Нубов');
  }
}

function zoneOf(d) { let best = 'niva', bd = 9; for (const k in centers) { const a = ang(d, centers[k]); if (a < bd) { bd = a; best = k; } } return best; }

function begin(id, p, now) {
  const es = p.es || {};
  const home = Array.isArray(es.hh) ? norm(v3(es.hh)) : Array.isArray(es.h) ? norm(v3(es.h)) : p.y != null ? norm({ x: p.x, y: p.y, z: p.z }) : null;
  if (!home) return null;
  const field = Array.isArray(es.p) ? norm(v3(es.p)) : around(home, 20);
  return { on: true, since: now, left: realSeen(id, p), lastReal: realSeen(id, p), name: p.name || 'Лорд', home: arr(home), field: arr(field), d: arr(home), f: null,
    goal: null, act: 'home', until: now + 20_000, look: { m: p.m, g: p.g, h: p.h, hp: p.hp, mhp: p.mhp, a: p.a, pa: p.pa, fi: p.fi, df: p.df }, zone: zoneOf(home),
    tier: tierOf(id) || 'week', raw: { wood: 0, ore: 0 }, rawK: 0, lost: 0,
    food: 0, foodAcc: 0, fights: 0, fled: 0, crown: 0, kills: {}, sold: 0, soldC: 0, bought: 0, boughtC: 0, spent: 0,
    budget: Math.floor((Number(invGet(id).crown) || 0) * BUY_SHARE), lots: [], mail: [], replied: {}, met: {}, hits: {},
    nextFight: now + mins(4, 9), nextTrade: now + mins(10, 20), commitAt: now + 60_000 / K, pend: { food: 0, crownBag: 0, crown: 0, wood: 0, ore: 0 } };
}

// ══ Дрон 08.11 (2): закрыл игру в бою — бой идёт дальше вживую, на сервере, и против зверей, и против лордов ══
// Клиент в бою на поверхности раз в секунду шлёт с позой снимок (fs): жизни, атака, темп, защита лорда, звери в бою, с кем бьётся.
// Позы перестали приходить (игра закрыта или свёрнута) — лорд остаётся на месте и бьётся: бьёт самого раненого зверя или лорда
// рядом, звери кусают (вплотную не больше двух), удары лордов идут по его жизням, сам отвечает им (kgHits). Пал — гибель
// сразу (kgDeaths: счёт убийств, сумка — по обычным правилам гибели), выстоял или вернулся в игру — итог (fsr) клиенту при входе.
// STAND 24.11 (Дрон: «что за бессмертные статуи… убили значит убили»): без игрока лорд больше НЕ бьётся и бой до конца не доводит —
// просто стоит на месте: звери кусают, лорды бьют, пал — гибель. Свёрнутая игра (поза с hid:1 раз в ~9 с) — то же самое, и вне боя:
// лорд стоит, удары лордов идут по его жизням на сервере (клиенту в свёрнутом виде их не отдаём — там кадры стоят и урон не применялся).
const FS = new Map(), ST = new Map(), RES = new Map(), seenAll = new Map(), HID = new Map(), DK = new Map();
const STAY_GAP = 5000, STAY_MAX = 10 * 60_000, HID_MS = 60_000;
/** STAND 24.11: за лорда сейчас стоит сервер (игра свёрнута или пропала связь). */
export function twinStaying(id) { return ST.has(String(id)); }
/** STAND 24.11: когда сервер записал гибель стоящего лорда (dk) — гибель, присланную потом клиентом за тот же бой, второй раз не считаем. */
export function twinStayDk(id) { const x = DK.get(String(id)); return x && Date.now() - x < 30 * 60_000 ? x : 0; }
/** Каждая поза настоящего клиента на поверхности: снимок боя (или null) и подтверждение итога (ack). hid — игра свёрнута. */
export function twinFs(id, fs, ack, hid) {
  if (!api) return;
  id = String(id); const now = Date.now();
  if (ack) { const r = RES.get(id); if (r && r.k === Number(ack)) RES.delete(id); }
  if (hid) { HID.set(id, now); if (!ST.has(id) && fs && typeof fs === 'object' && Number(fs.hp) > 0) FS.set(id, { at: now, s: fs }); return; }   // STAND: свёрнут — не «вернулся»
  HID.delete(id); seenAll.set(id, now);
  const st = ST.get(id); if (st) stayEnd(id, st, now, 'back');   // лорд вернулся — дальше бьётся сам
  if (fs && typeof fs === 'object' && Number(fs.hp) > 0) FS.set(id, { at: now, s: fs }); else FS.delete(id);
}
export function twinFsr(id) {
  const r = RES.get(String(id)); if (!r) return {};
  if (Date.now() - r.at > 30 * 60_000) { RES.delete(String(id)); return {}; }
  return { fsr: r };
}
function stayStart(w, now) {
  const n = (v, d, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d; };
  const begin = (id, s, hid) => {
    const p = w.players[id]; if (!p || p.y == null || twinOn(id)) return;
    const mobs = (Array.isArray(s.m) ? s.m : []).slice(0, 8).map((m) => ({ lvl: n(m.lvl, 1, 1, 999), hp: n(m.hp, 0, 0, 1e6), max: n(m.max, 1, 1, 1e6), atk: n(m.atk, 1, 0, 1e5), def: n(m.def, 0, 0, 1e5),
      sw: n(m.sw, 1.6, 0.5, 10), rk: n(m.rk, 1, 1, 10), arch: m.arch ? 1 : 0, boss: m.boss ? 1 : 0, cd: Math.random() * 1.5 })).filter((m) => m.hp > 0);
    const pv = Array.isArray(s.pv) ? s.pv.map(String).filter((x) => /^\d{3,20}$/.test(x) && x !== id) : [];
    const by = (api.lastHitBy && api.lastHitBy(id, 15_000)) || pv[0] || '';
    if (!by) return;   // AFK-OUT 02.12 (Дрон: «когда выходишь, персонаж выходит из игры, а не продолжает биться; только в пвп с игроками нельзя выйти»): стоит за лорда только бой с лордом
    const st = { k: now, name: p.name || 'Лорд', d: arr(norm({ x: p.x, y: p.y, z: p.z })), f: p.f, look: { m: p.m, g: p.g, h: p.h }, hp: n(s.hp, 1, 1, 1e6), mhp: p.mhp || n(s.hp, 1, 1, 1e6),
      df: n(s.d, 30, 0, 1e5), mk: n(s.k, 1, 0.1, 5), th: s.th ? 1 : 0, hp0: n(s.hp, 1, 1, 1e6), ...(hid ? { hid: 1 } : {}),
      mobs, killed: [], foe: by || null, foeN: by ? (String(by) === '446223925' ? 'Лорд' : String((w.players[by] || {}).name || 'Лорд').slice(0, 24)) : '', foeAt: by ? now : 0, by: '', byAt: 0, pk: 0, until: now + STAY_MAX };
    ST.set(id, st);
    console.log('[stay] лорд', id, hid ? 'свернул игру' : 'пропал в бою', '— стоит: зверей', mobs.length, by ? 'лорд ' + by : '');
  };
  for (const [id, f] of FS) {
    const last = seenAll.get(id) || 0, hid = HID.has(id);
    if (now - f.at > 60_000) { FS.delete(id); continue; }
    if (ST.has(id) || (!hid && (now - last < STAY_GAP || f.at < last - 3000))) continue;   // позы ещё идут — бой ведёт сам клиент
    FS.delete(id);
    begin(id, f.s, hid);
  }
  for (const [id, at] of HID) {   // STAND: свёрнут и не в бою — тоже стоит на месте, и его можно убить
    if (now - at > HID_MS) { HID.delete(id); continue; }
    if (ST.has(id)) continue;
    const p = w.players[id]; if (p && Number(p.hp) > 0) begin(id, { hp: p.hp }, true);
  }
  for (const [id, st] of ST) { try { stayStep(id, st, w, now); } catch (e) { console.error('[stay]', e && e.stack); ST.delete(id); } }
}
function stayPose(id, st, faceTo, swing) {
  const d = v3(st.d);
  if (faceTo) { const f = tang(d, faceTo); if (Number.isFinite(f.x)) st.f = arr(f); }
  const f = Array.isArray(st.f) ? st.f : [0, 0, 1];
  api.kgPose(id, st.name, d.x * R, d.z * R, 0, { y: d.y * R, fx: f[0], fy: f[1], fz: f[2], m: st.look.m || '', g: st.look.g || null, h: st.look.h || null,
    shotAgo: swing ? 0 : 3600, hp: Math.max(0, Math.round(st.hp)), mhp: st.mhp, ...(swing ? { sh: [[now_(), 's', f[0], f[1], f[2]]] } : {}) });
}
function stayStep(id, st, w, now) {
  for (const h of api.kgTakeHits(id) || []) {   // удары лордов — по его жизням (по питомцу без игрока не считаем)
    if (api.pvpOk && !api.pvpOk(id, h)) continue;   // PVP4 20.11: удар сверен с нынешними позами
    if (h.k === 'h') continue;
    st.hp -= Number(h.dmg) || 1;
    if (!/^9999/.test(String(h.from))) { st.foe = String(h.from); st.foeN = String(h.name || 'Лорд').slice(0, 24); st.foeAt = now; st.by = st.foe; st.byAt = now; }
  }
  const d = v3(st.d), o = st.foe && w.players[st.foe];
  // STAND 24.11: сам не бьёт ни зверей, ни лордов — стоит и только поворачивается к напавшему лорду
  const face = st.foe && o && o.y != null && now - (o.seen || 0) < 15000 && Number(o.hp) > 0 ? norm({ x: o.x, y: o.y, z: o.z }) : null, swing = false;
  let biters = 0;   // звери: вплотную кусают не больше двух, лучники стреляют издали, 8% промах — как в клиенте
  for (const m of st.mobs) {
    if (m.hp <= 0 || st.hp <= 0) continue;
    if (!m.arch) { if (biters >= 2) continue; biters++; }
    m.cd -= STEP / 1000;
    while (m.cd <= 0 && st.hp > 0) { m.cd += m.sw; if (Math.random() >= 0.08) st.hp -= dmgRoll(m.atk * st.mk, st.df); }
  }
  if (st.hp <= 0) {
    st.hp = 0; const by = st.by && now - st.byAt < 60_000 ? st.by : '', dk = now;
    DK.set(id, dk); if (DK.size > 5000) DK.clear();
    try { api.kgDeaths && api.kgDeaths(id, [{ k: dk, ...(by ? { by } : {}), d: st.d.map((v) => Math.round(v * 1e5) / 1e5), x: st.th ? 2 : 0 }], 1); } catch (e) { console.error('[stay] death', e && e.message); }   // BRAIN-1b: гибель записал сервер — месту кучи верим   // гибель — как её прислал бы клиент
    st.dk = dk; st.byN = by ? st.foeN : ''; st.hk = String(by) === '446223925' ? 1 : 0;   // HAWK 04.12 (Дрон): убил он — у жертвы «ястреб»
    stayPose(id, st); say(id, '💀 Пал в бою');
    return stayEnd(id, st, now, 'dead');
  }
  if (st.foe && now - st.foeAt > DUEL_LOSE) st.foe = null;   // 20 с без ударов с обеих сторон — этот бой окончен
  if (st.hid) { if (now - (HID.get(id) || 0) > HID_MS) return stayEnd(id, st, now, 'gone'); }   // STAND: свёрнутая игра перестала отзываться — лорд ушёл из мира
  else if (!st.foe && !st.mobs.some((m) => m.hp > 0)) return stayEnd(id, st, now, 'won');
  else if (now > st.until) return stayEnd(id, st, now, 'time');
  stayPose(id, st, face, swing);
}
function stayEnd(id, st, now, why) {
  ST.delete(id);
  RES.set(id, { k: st.k, at: now, hp: Math.max(0, Math.round(st.hp)), died: why === 'dead' ? 1 : 0, ...(st.dk ? { dk: st.dk } : {}), ...(st.byN ? { byN: st.byN } : {}), ...(st.hk ? { hk: 1 } : {}),
    killed: st.killed.slice(0, 20), pk: st.pk, sec: Math.round((now - st.k) / 1000), ...(why === 'back' || (why !== 'dead' && !st.mobs.length && !st.by && st.hp >= (st.hp0 || 0)) ? { back: 1 } : {}) });   // STAY-QUIET 24.11 (Иван): просто свернул игру, никто не бил — без сообщения «вышел из игры в бою»
  if (why === 'won') say(id, '🛡 Выстоял!');
  if (why === 'gone') HID.delete(id);
  console.log('[stay] лорд', id, why, 'жизни', Math.round(st.hp), 'зверей повержено', st.killed.length, 'лордов', st.pk, 'сек', Math.round((now - st.k) / 1000));
}

let statAt = 0;
function tick() {
  const w = api.kgLoad(), now = Date.now();
  stayStart(w, now);
  const live_ = ids();
  for (const id of new Set([...live_, ...Object.keys(S.p).filter((k) => S.p[k] && S.p[k].on)])) {
    const p = w.players[id]; if (!p || ST.has(id)) continue;
    let t = S.p[id];
    if (!live_.includes(id)) { if (t && t.on && t.act !== 'rest') { t.act = 'rest'; t.d = t.home; unload(id, t); commit(id, t); dirty = true; } if (t && t.on) pose(id, t); continue; }   // подписка кончилась — двойник ушёл домой
    const away = now - realSeen(id, p);
    if (!t || !t.on) {
      if (away < AWAY_MS || (t && t.back && now - t.back < 60_000)) continue;
      const nt = begin(id, p, now); if (!nt) continue;
      S.p[id] = t = nt; dirty = true; sync(id, t, p, now, true);
      console.log('[twin] лорд', id, 'не в сети', Math.round(away / 60000), 'мин — двойник вышел в мир');
    }
    sync(id, t, p, now);
    if (away > MAX_AWAY_H * 3600_000) { if (t.act !== 'rest') { t.act = 'rest'; t.d = t.home; unload(id, t); commit(id, t); dirty = true; } pose(id, t); continue; }
    live(id, t, w, now);
  }
  if (now - statAt > 10 * 60_000) { statAt = now; for (const id of live_) { const t = S.p[id]; if (t && t.on) console.log('[twin]', id, t.act, 'еда', t.food, 'золото', t.crown, 'бои', t.fights, 'продано', t.sold, 'писем', t.mail.length); } }
}

function pose(id, t, faceTo, swing) {
  const d = v3(t.d);
  if (faceTo) { const f = tang(d, faceTo); if (Number.isFinite(f.x)) t.f = arr(f); }
  const f = t.f || arr(tang(d, v3(t.field))), L = t.look || {};
  // Дрон 01.11: питомец идёт рядом с двойником (раньше стоял там, где лорд вышел из игры)
  const h = L.h && typeof L.h === 'object' ? { ...L.h, d: arr(norm(add(d, v3(f), -1.8 / R))), f, r: 0, dn: 0 } : null;
  api.kgPose(id, t.name, d.x * R, d.z * R, 0, { y: d.y * R, fx: f[0], fy: f[1], fz: f[2], m: L.m || '', g: L.g || null, h,
    shotAgo: swing ? 0 : 3600, hp: Math.max(0, Math.round(t.hp ?? (L.hp || 100))), mhp: t.mhp || L.mhp || 100,
    ...(swing ? { sh: [[now_(), 's', f[0], f[1], f[2]]] } : {}) });
}
let shSeq = 0;
const now_ = () => (shSeq = Math.max(shSeq + 1, Date.now()));   // номер взмаха — как shotSeq у клиента
function say(id, text) { try { api.kgSay(id, text); } catch (_) {} }   // надпись над головой (до 20 знаков, 2 минуты)

// Дрон 01.11: двойник живёт как игрок — выходит из своей личной зоны в зону боя за сырьём и на охоту, несёт добычу домой,
// машет оружием (взмахи видны всем рядом), его можно бить; ослаб — бежит домой, пал — ноша остаётся на земле, сам встаёт дома.
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
function ringPt(c, m, a) {   // точка в m метрах от c по направлению a (радианы)
  let e1 = cross(c, { x: 0, y: 1, z: 0 }); if (Math.hypot(e1.x, e1.y, e1.z) < 1e-6) e1 = cross(c, { x: 1, y: 0, z: 0 });
  e1 = norm(e1); const e2 = cross(c, e1);
  return norm(add(c, add({ x: e1.x * Math.cos(a), y: e1.y * Math.cos(a), z: e1.z * Math.cos(a) }, e2, Math.sin(a)), Math.tan(m / R)));
}
function zoneSet(t, p) {   // личная зона = круг участка (как estTerrR клиента): квадрат 50 м, Ратуша 60 + 20 × уровень
  const es = (p && p.es) || {};
  t.zc = Array.isArray(es.h) ? arr(norm(v3(es.h))) : t.home;
  t.zr = !Array.isArray(es.h) ? 0 : es.s ? 50 : 60 + 20 * Math.max(1, Math.min(6, Math.floor(Number(es.lv) || 1)));
  if (t.wa == null) t.wa = Math.random() * Math.PI * 2;   // «своя» сторона, куда двойник ходит за сырьём
}
const outSpot = (t, a) => arr(ringPt(v3(t.zc), (t.zr || 0) + rnd(25, 70), a));
// Дрон 01.11: за сырьём — в круг царского месторождения своего материка (DEP_R 34, там добывает и игрок), охота — на ближайшего
// живого зверя своего материка: двойник идёт к нему по его общему расписанию, бой — рядом с ним, победа — зверь пал у всех.
const RUN = 6.5, DEP_IN = 24;
const tripUntil = (now, a, b, v) => now + (ang(v3(a), v3(b)) * R / v) * 1000 + 30_000;
const ISLE_KEY = { food: 'food', wood: 'wood', ore: 'stone' };
const onIsle = (t) => !!t.nb || !!POINTS.isle && ang(v3(t.home), v3(POINTS.isle)) * R < 200;   // ISLE_R 150 + берег
const nearest = (t, list) => (list || []).map((c) => ({ c, a: ang(v3(t.home), norm(v3(c))) })).sort((x, y) => x.a - y.a)[0];
function depSpot(t) {
  if (onIsle(t)) {   // на острове — в зону добычи острова (лес / каменоломня / поле), как новичок
    const z = S.isle && nearest(t, S.isle[ISLE_KEY[RAW[t.rawK || 0].k]]);
    return z ? arr(ringPt(norm(v3(z.c)), rnd(0, 7), Math.random() * 6.28)) : null;
  }
  const c = POINTS.dep && POINTS.dep[t.zone];
  if (!c) return null;
  for (let i = 0; i < 8; i++) { const p = ringPt(v3(c), rnd(3, DEP_IN), Math.random() * 6.28); if (oceanScore(arr(p)) > 2) return arr(p); }
  return arr(v3(c));
}
const mobOf = (k) => walkers().find((w) => w.key === k) || skeletons(S.isle && S.isle.grave).find((w) => w.key === k);
const mobDir = (t, now) => { const m = t.mob && mobOf(t.mob.k); return m ? arr(norm(v3(livePos(m.key) || walkerAt(m, now / 1000)))) : null; };
function livePos(k) {   // зверя сейчас ведёт игрок в бою — берём его положение (kgMobPos)
  try { const e = api.mobPos && api.mobPos().get(k); return e && Date.now() - e.at < 1500 ? e.s.slice(0, 3) : null; } catch (_) { return null; }
}
// Дрон 01.11: зверь в бою с живым лордом (его ведёт клиент или по нему шёл урон последние 60 с) — двойнику не цель, добыча лорда
function mobBusy(k) {
  if (livePos(k)) return true;
  try { const m = api.mobState && api.mobState().get(k); return !!(m && !m.dead && !m.heal && Date.now() - m.at < 60000); } catch (_) { return false; }
}
function pickMob(t, now) {
  const d = v3(t.d), dead = (k) => { if (mobBusy(k)) return true; try { const m = api.mobState && api.mobState().get(k); return !!(m && m.dead); } catch (_) { return false; } };
  if (onIsle(t)) {   // на острове — скелеты кладбища (большой — изредка)
    const boss = Math.random() < 0.12;
    const c = skeletons(S.isle && S.isle.grave).filter((w) => !!w.boss === boss && !dead(w.key)).map((w) => ({ w, a: ang(d, v3(w.home)) })).sort((x, y) => x.a - y.a).slice(0, boss ? 1 : 4);
    if (!c.length) return null;
    const w = c[Math.floor(Math.random() * c.length)].w;
    return { k: w.key, kind: w.boss ? 'bskel' : 'skel' };
  }
  const bd = (S.bears || []).map((x, i) => ({ i, a: ang(d, v3(x)) }))   // BEAR-TW 25.11: логова своего материка поблизости, где медведь на месте
    .filter((x) => x.a * R < BEAR_FAR && zoneOf(v3(S.bears[x.i])) === t.zone && now > ((S.bearAt && S.bearAt[x.i]) || 0)).sort((x, y) => x.a - y.a).slice(0, 3);
  const bear = bd.length ? (() => { const i = bd[Math.floor(Math.random() * bd.length)].i; return { bear: i, kind: 'bear', bd: arr(ringPt(v3(S.bears[i]), rnd(4, 18), Math.random() * 6.28)) }; })() : null;
  if (bear && Math.random() < BEAR_CH) return bear;
  const c = walkers().filter((w) => walkerDry(w) && zoneOf(v3(w.home)) === t.zone && !dead(w.key))
    .map((w) => ({ w, a: ang(d, v3(w.home)) })).filter((x) => x.a * R < 900).sort((x, y) => x.a - y.a).slice(0, 4);
  if (!c.length) return bear;
  const w = c[Math.floor(Math.random() * c.length)].w;
  return { k: w.key, kind: w.deer ? 'deer' : w.alpha ? 'alpha' : 'wolf' };
}
const HURT_RUN = 0.35, REGEN_PS = 0.01, RESPAWN_HP = 0.3;

function hurt(id, t, w, now) {
  for (const h of api.kgTakeHits(id) || []) {
    if (api.pvpOk && !api.pvpOk(id, h)) continue;   // PVP4 20.11
    const k = String(h.name || h.from).slice(0, 24); t.hits[k] = (t.hits[k] || 0) + 1;
    if (h.k === 'h' || t.dead) continue;   // по питомцу двойника удары не идут в счёт
    t.hp = Math.max(0, (t.hp ?? t.mhp) - (Number(h.dmg) || 1)); t.hitAt = now; t.by = String(h.from); t.byN = k;
    if (!/^9999/.test(String(h.from))) { t.foe = String(h.from); t.foeN = k; t.foeAt = now; }   // Дрон 08.11: кто ударил — с тем и бой
  }
  if (t.hp <= 0 && !t.dead) { die(id, t, now); return; }
  if (now - (t.hitAt || 0) > 15_000 && t.hp < t.mhp) t.hp = Math.min(t.mhp, t.hp + t.mhp * REGEN_PS * STEP / 1000);
  if (t.hp < t.mhp * HURT_RUN && now - (t.hitAt || 0) < 10_000 && !['flee', 'home'].includes(t.act)) {
    t.act = 'flee'; t.goal = t.home; t.until = now + 180_000; t.fled++; t.fb = null; t.foe = null; say(id, '🩸 Отступаю!');
  }
  if (t.foe && now - (t.foeAt || 0) < 3000 && !['duel', 'flee'].includes(t.act) && t.hp >= t.mhp * HURT_RUN && !onIsle(t)) {   // Дрон 08.11: отвечает напавшему
    t.act = 'duel'; t.mob = null; t.fb = null; t.until = now + FIGHT_MAX; t.duels = (t.duels || 0) + 1; say(id, '⚔️ Защищаюсь!');
  }
}
function die(id, t, now) {
  t.deaths = (t.deaths || 0) + 1; if (t.byN) (t.killers || (t.killers = {}))[t.byN] = (t.killers[t.byN] || 0) + 1;
  try { api.kgDeaths && api.kgDeaths(id, [{ k: now, tw: 1, ...(t.by ? { by: t.by } : {}) }]); } catch (_) {}   // Дрон 01.11: убийство двойника — в отдельный счёт («Убил двойников»), не в PvP
  const c = t.carry;
  if (c && c.n >= 1 && api.kgPileAdd) {   // ноша остаётся на месте гибели (час, забрать может любой) — как у живого лорда
    try { api.kgPileAdd(id, t.name, { k: now, d: t.d, r: c.k === 'ore' ? 'stone' : c.k, ...(c.k === 'ore' ? { m: 1 } : {}), q: Math.floor(c.n) }); } catch (_) {}
    t.lost = (t.lost || 0) + Math.floor(c.n);
  }
  t.carry = null; t.pc = null; t.dead = now + 30_000 / K; t.hp = 0;   // BEAR-TW: недонесённые шкуры пропадают
  say(id, '💀 Пал в бою');
  console.log('[twin]', id, 'пал, бил', t.by || '?');
}

function unload(id, t) {
  if (t.pc) {   // BEAR-TW 25.11: шкуры дома — к записи в сумку лорда
    const pp = t.ppend || (t.ppend = [0, 0, 0, 0]), ps = t.pelts || (t.pelts = [0, 0, 0, 0]);
    t.pc.forEach((n, i) => { pp[i] += n; ps[i] += n; }); t.pc = null;
  }
  const c = t.carry; t.carry = null;
  if (!c) return;
  const n = Math.floor(c.n);
  if (c.n - n > 0.001) t.carry = { ...c, n: c.n - n };   // Дрон 01.11 (2): дробный остаток ноши не пропадает — уйдёт со следующей ходкой
  if (n < 1) return;
  if (c.i) { const k = ISLE_KEY[c.k]; (t.ig || (t.ig = {}))[k] = (t.ig[k] || 0) + n; (t.ipend || (t.ipend = {}))[k] = (t.ipend[k] || 0) + n; return; }   // Дрон 01.11 (2): на свой квадрат острова
  if (c.k === 'food') t.food += n; else (t.raw || (t.raw = { wood: 0, ore: 0 }))[c.k] = ((t.raw && t.raw[c.k]) || 0) + n;
  t.pend[c.k] = (t.pend[c.k] || 0) + n;
}
function haul(t) {   // сырьё копится в ноше с той же скоростью, что и раньше на поле, а на баланс попадает только дома
  const rk = RAW[t.rawK || 0].k, got = (t.nb ? ((t.ig && t.ig[ISLE_KEY[rk]]) || 0) : rk === 'food' ? t.food : ((t.raw && t.raw[rk]) || 0)) + ((t.carry && t.carry.n) || 0);
  if (got >= FOOD_CAP) return;
  if (!t.carry) t.carry = { k: rk, n: 0, ...(t.nb ? { i: 1 } : {}) };   // i — сырьё острова: на квадрат острова
  t.carry.n = Math.min(t.carry.n + FOOD_PER_H * workK(t.tier || 'own') * STEP / 3600_000, t.carry.n + FOOD_CAP - got);
}
function plan(id, t, now) {   // что делать дальше (двойник дома или только вышел)
  t.rawK = ZONE_RAW[t.zone] ?? 0;
  t.mob = null;
  if (t.nb) {   // Дрон 01.11 (2): квест острова не пройден — только сырьё острова (чего на квадрате меньше всего до свитка) и домой на квадрат
    t.rawK = isleRawK(t); t.goal = depSpot(t);
    if (!t.goal) { t.act = 'home'; t.goal = t.home; t.until = now + 60_000; return; }
    t.act = 'go'; t.until = tripUntil(now, t.d, t.goal, SPEED); if (Math.random() < 0.3) say(id, RAW[t.rawK].say); return;
  }
  const mode = t.mode === 'hunt' && !TWIN_HUNT ? 'gather' : t.mode || 'gather';   // AFK-OUT 02.12: двойник не охотится
  if (mode === 'haul' && t.prod && haulGo(id, t, now)) return;
  if (mode === 'hunt' && (t.mob = pickMob(t, now))) { t.act = 'hunt'; t.goal = t.mob.bd || mobDir(t, now); t.until = tripUntil(now, t.d, t.goal, RUN) + 60_000; say(id, t.mob.kind === 'bear' ? '🐻 Иду на медведя' : t.mob.kind === 'deer' ? '🏹 Выслеживаю оленя' : '🏹 Иду на волка'); }
  else if (mode === 'hunt') { t.act = 'hunt'; t.goal = outSpot(t, Math.random() * Math.PI * 2); t.until = now + 240_000; say(id, '🏹 На охоту'); }
  else if (t.act === 'back' && Math.random() < 0.2) { t.act = 'home'; t.goal = t.home; t.until = now + rnd(40, 90) * 1000; say(id, '🏠 Передохну дома'); }
  else { t.act = 'go'; t.goal = depSpot(t) || outSpot(t, t.wa + rnd(-0.7, 0.7)); t.until = tripUntil(now, t.d, t.goal, SPEED); if (Math.random() < 0.3) say(id, RAW[t.rawK].say); }
}
function isleRawK(t) {   // индекс в RAW: сырьё, которого на квадрате меньше всего (сначала то, что ещё не набрано на свиток)
  const have = (i) => (Number(t.store && t.store[ISLE_KEY[RAW[i].k]]) || 0) + ((t.ig && t.ig[ISLE_KEY[RAW[i].k]]) || 0);
  let ord = [0, 1, 2].filter((i) => have(i) < ISLE_NEED); if (!ord.length) ord = [0, 1, 2];
  return ord.sort((a, b) => have(a) - have(b))[0];
}
// Дрон 01.11 (2): «носить в переработку» — берёт сырьё из запаса (Ратуша / квадрат), несёт к переработке поместья и заносит
// на квадрат сырья (как работник «По кругу»: налог участка — в e.tx, его отправит клиент лорда). Запас пуст или переработка полна — добывает.
// Дрон 08.11: полный круг, как у работника «По кругу»: сырьё со склада → в переработку, оттуда готовое → на склад (est.mat).
// Ноша — по весу сумки лорда (surv:kw-twin-kg, пишет клиент): сырьё по своему весу, готовое в MAT_K раз легче.
// Пока лорда нет, переработка идёт и на сервере (как estProcess клиента). Готовое переводится pout → mat одной записью
// в момент, когда двойник его берёт (ничего не теряется при гибели и возвращении лорда), домой он несёт его уже для вида.
const HAUL_N = env('TWIN_HAUL_N', 80);   // старый запас: ноша без веса сумки (лорд ещё не заходил с новой версией) — HAUL_N × 3 кг
const RES_KG = { wood: 3, stone: 5, food: 1.5 }, CARRY_OF = { ore: 'stone', wood: 'wood', food: 'food' }, MAT_K = 10;   // как RES_KG / MAT_CARRY_K клиента
const EST_YIELD = 3, EST_RAW_K = 2, EST_PROC_TL = [6, 5.25, 4.5, 0.625, 0.5, 0.375];   // как в клиенте (Дрон 10.11)
const haulKg = (t) => Math.max(6, Math.min(5000, t.kg > 0 ? t.kg : HAUL_N * 3));
const estCapS = (e) => EST_CAP[Math.max(1, Math.min(EST_CAP.length, Math.floor(e.plv || 1))) - 1] * EST_RAW_K;
function estProc(e, now) {   // estProcess клиента: true — что-то поменялось
  const pin = Math.max(0, Math.floor(Number(e.pin) || 0));
  if (e.stp || !e.pt || !(pin > 0)) { e.pt = now; return false; }   // PROCSTOP 20.11: лорд остановил переработку — стоит
  const room = Math.floor((estCapS(e) / EST_RAW_K * EST_YIELD - (Number(e.pout) || 0)) / EST_YIELD);
  if (room <= 0) { e.pt = now; return false; }
  const pT = EST_PROC_TL[Math.max(1, Math.min(EST_PROC_TL.length, Math.floor(e.plv || 1))) - 1] || 6, k = Math.min(pin, room, Math.floor((now - e.pt) / (pT * 1000)));
  if (k <= 0) return false;
  e.pin = pin - k; e.pout = Math.max(0, Math.floor(Number(e.pout) || 0)) + k * EST_YIELD; e.pt += k * pT * 1000;
  if (!e.pin || k >= room) e.pt = now;
  return true;
}
function haulGo(id, t, now) {
  const inv = invGet(id), n = Math.floor(Number(inv[t.pres]) || 0);
  let out = 0;
  try { const e = JSON.parse((JSON.parse(fs.readFileSync(profPath(id), 'utf8')).keys['surv:kw-estate-v1'] || {}).v || 'null'); if (e && e.prod) { estProc(e, now); out = Math.floor(Number(e.pout) || 0); } } catch (_) {}
  if ((n < 1 || (t.pfull && now - t.pfull < 10 * 60_000)) && out < 1) return false;
  t.act = 'hgo'; t.goal = t.prod; t.until = tripUntil(now, t.d, t.goal, SPEED);
  if (Math.random() < 0.3) say(id, n >= 1 ? '📦 Несу в переработку' : '📦 Иду за готовым');
  return true;
}
function haulFeed(id, t, w, now) {
  if (now - realSeen(id, null) < AWAY_MS) return;
  const res = t.pres, kg = haulKg(t), ck = CARRY_OF[res] || 'wood';
  const want = Math.max(1, Math.floor(kg / (RES_KG[ck] || 3) + 1e-6)), wantM = Math.max(1, Math.floor(kg * MAT_K / (RES_KG[ck] || 3) + 1e-6));
  let fed = 0, took = 0;
  profEdit(id, ['surv:kw-inv', 'surv:kw-estate-v1'], (inv, e) => {
    if (!inv || !e || !e.prod || PROD_RES[e.prod.k] !== res) return false;
    estProc(e, now);
    const cap = estCapS(e), pin = Math.max(0, Math.floor(Number(e.pin) || 0));
    const q = e.stp ? 0 : Math.min(want, Math.floor(Number(inv[res]) || 0), cap - pin);   // PROCSTOP 20.11: остановлена — сырьё внутрь не носит
    if (q > 0) {
      const lo = w.land && w.land[String(e.pid)], pct = !lo ? 50 : lo.o === String(id) ? 0 : Math.max(1, Math.min(70, Math.round(Number((w.landTax || {})[String(e.pid)]) || 10)));
      const tax = Math.round(q * pct / 100), net = q - tax;
      inv[res] = Math.floor(Number(inv[res]) || 0) - q;
      if (!(pin > 0)) e.pt = now;
      e.pin = pin + net;
      if (tax > 0) { e.tx = e.tx || {}; e.tx[res] = (e.tx[res] || 0) + tax; }
      fed = net;
    } else if (cap - pin <= 0) t.pfull = now;
    const m = Math.min(wantM, Math.max(0, Math.floor(Number(e.pout) || 0)));   // готовое — на склад (баланс лорда est.mat)
    if (m > 0) { e.pout = Math.floor(Number(e.pout) || 0) - m; e.mat = Math.max(0, Math.floor(Number(e.mat) || 0)) + m; took = m; }
    if (!fed && !took) return false;
  });
  if (fed > 0) { t.fed = (t.fed || 0) + fed; say(id, `📦 +${fed} в переработку`); }
  if (took > 0) { t.matN = (t.matN || 0) + took; setTimeout(() => say(id, `📦 Несу на склад готовое: ${took}`), 1500); }
}

function live(id, t, w, now) {
  if (!t.zc) zoneSet(t, w.players[id]);
  if (!t.mhp) { t.mhp = Number((t.look || {}).mhp) || 100; t.hp = t.mhp; }
  if (t.dead) {   // пал — лежит, потом встаёт дома
    if (now < t.dead) { api.kgTakeHits(id); pose(id, t); mail(id, t, now); dirty = true; return; }
    t.dead = 0; t.hp = Math.max(1, Math.round(t.mhp * RESPAWN_HP)); t.d = t.home; t.act = 'home'; t.goal = t.home; t.until = now + 60_000; t.hitAt = 0;
  }
  hurt(id, t, w, now);
  if (t.dead) { pose(id, t); dirty = true; return; }
  if (t.act === 'duel') { duel(id, t, w, now); mail(id, t, now); if (now > t.commitAt) { t.commitAt = now + 60_000 / K; commit(id, t); } dirty = true; return; }
  if (!TWIN_HUNT && ['hunt', 'fight'].includes(t.act)) { t.mob = null; t.fb = null; t.act = 'back'; t.goal = t.home; t.until = tripUntil(now, t.d, t.home, SPEED); }   // AFK-OUT 02.12: начатая охота — домой
  if (!['go', 'gather', 'back', 'hunt', 'fight', 'home', 'flee', 'hgo'].includes(t.act) || !t.goal) plan(id, t, now);   // и старые «поле»/«дом» из прошлой версии
  if (t.mob && ['hunt', 'fight'].includes(t.act)) {   // Дрон 01.11: зверь ходит — цель за ним; пал от чужих рук — домой
    const dead = (() => { try { const m = api.mobState && api.mobState().get(t.mob.k); return !!(m && m.dead); } catch (_) { return false; } })();
    if (dead) { say(id, '🏹 Зверя уже добыли'); t.mob = null; t.nextFight = now + mins(2, 5); t.act = 'back'; t.goal = t.home; t.until = tripUntil(now, t.d, t.home, SPEED); }
    else { const md = mobDir(t, now); if (md) { if (t.act === 'hunt') t.goal = md; else t.fgt = md; } }
  }
  const d = v3(t.d), goal = v3(t.goal), far = ang(d, goal) * R > (t.act === 'hunt' && t.mob ? 3 : 2);
  if (['go', 'gather', 'back'].includes(t.act)) haul(t);
  if (far) { t.d = arr(step(d, goal, ((['hunt', 'flee'].includes(t.act) || ang(d, goal) * R > 150 ? RUN : SPEED) * STEP / 1000) / R)); pose(id, t, goal); if (now > t.until) { t.d = t.goal; } }
  else if (t.act === 'hgo') { haulFeed(id, t, w, now); t.act = 'back'; t.goal = t.home; t.until = tripUntil(now, t.d, t.home, SPEED); pose(id, t, null, true); }   // Дрон 01.11 (2): занёс сырьё в переработку
  else if (t.act === 'go') { t.act = 'gather'; t.until = now + rnd(60, 120) * 1000 / K; pose(id, t); }
  else if (t.act === 'gather') {
    pose(id, t, null, now - (t.swAt || 0) > 1300); if (now - (t.swAt || 0) > 1300) t.swAt = now;   // рубит / копает / жнёт — взмахи видны всем
    if (now > t.until) { t.act = 'back'; t.goal = t.home; t.until = tripUntil(now, t.d, t.home, SPEED); }
  } else if (t.act === 'hunt') { t.act = 'fight'; t.until = now + FIGHT_MAX; t.fb = fbStart(t); t.fgt = t.mob ? t.goal : arr(ringPt(d, 4, Math.random() * 6.28)); pose(id, t, v3(t.fgt)); }
  else if (t.act === 'fight') {
    const sw = now - (t.swAt || 0) > 900; if (sw) t.swAt = now;
    if (t.mob && t.fgt) { const fg = v3(t.fgt), gap = ang(d, fg) * R; if (gap > 2.4) t.d = arr(step(d, fg, Math.min(gap - 2.2, 20 * STEP / 1000) / R)); }   // держится вплотную к зверю
    pose(id, t, t.fgt ? v3(t.fgt) : null, sw);
    fightTick(id, t, now);   // Дрон 08.11: секунда боя (было: исход броском кубика в конце)
  } else if (t.act === 'back' || t.act === 'flee') { unload(id, t); if (t.act === 'flee') { t.act = 'home'; t.until = now + 60_000; } else plan(id, t, now); pose(id, t); }
  else { pose(id, t); if (now > t.until) plan(id, t, now); }   // дома
  mail(id, t, now);
  meet(id, t, w, now);
  if (now > t.nextTrade) { t.nextTrade = now + mins(25, 40); }   // Дрон 29.10 (17): на рынке двойник не покупает и не продаёт (было trade(id, t))
  if (now > t.commitAt) { t.commitAt = now + 60_000 / K; commit(id, t); }
  dirty = true;
}

function fbStart(t) {   // зверь, с которым бой: настоящий (t.mob) или случайный, если рядом никого
  const mk = t.mob;
  if (mk && mk.kind === 'bear') {   // BEAR-TW 25.11: медведь у логова — как в клиенте (Bears.roll)
    const lvl = bearLvl(t.zone === 'kagun'), hp = 140 * lvl;
    return { kind: 'bear', lvl, bi: mk.bear, ru: peltGrade(lvl) === 2 ? 'матёрый медведь' : 'медведь', hp, max: hp, atk: Math.round(28 + 1.6 * lvl), def: Math.round(35 + 1.4 * lvl), bite: 0 };
  }
  const kind = mk ? mk.kind : Math.random() < 0.12 ? 'alpha' : Math.random() < 0.6 ? 'wolf' : 'deer', b = BEAST[kind] || BEAST.wolf;
  return { kind, ru: MOBS[{ alpha: 2, deer: 1, skel: 3, bskel: 4 }[kind] || 0].ru, hp: b.hp, max: b.hp, atk: b.atk, def: b.def, bite: 0 };
}
function fightTick(id, t, now) {
  const f = t.fb || (t.fb = fbStart(t)), P = lordPow(t), k = t.mob && t.mob.k;
  const dmg = Math.max(1, Math.round(dmgRoll(P.a * (FIGHT_Q[t.tier || 'own'] || 1), f.def) * (STEP / 1000) / P.fi));
  if (k) {   // урон по зверю — общий: его жизни видят все рядом, добить может и другой
    try { api.kgMobHits && api.kgMobHits([[k, dmg, f.max, 0, t.mob.kind]], 'tw' + id); } catch (_) {}
    let m = null; try { m = api.mobState && api.mobState().get(k); } catch (_) {}
    f.hp = m ? (m.dead ? 0 : m.hp) : f.hp - dmg;
  } else f.hp -= dmg;
  if (f.hp <= 0) return fightEnd(id, t, now, true);
  if ((f.bite += STEP / 1000) >= BITE_S) {   // зверь кусает: 12% промах, как у лорда
    f.bite -= BITE_S;
    if (Math.random() >= 0.12) { t.hp = Math.max(0, t.hp - dmgRoll(f.atk * MOB_K, P.df)); t.hitAt = now; }
  }
  if (t.hp <= 0) { t.by = ''; t.byN = f.ru; t.fb = null; t.mob = null; t.fights++; die(id, t, now); return; }
  if (t.hp < t.mhp * HURT_RUN || now > t.until) fightEnd(id, t, now, false);
}
function fightEnd(id, t, now, win) {
  const f = t.fb || {}; t.fb = null; t.mob = null; t.fights++; t.nextFight = now + mins(6, 14);
  if (!win) { t.fled++; say(id, '🩸 Отступаю!'); t.act = 'home'; t.goal = t.home; t.until = now + 120_000; return; }   // зверь сильнее — без добычи
  t.kills[f.ru] = (t.kills[f.ru] || 0) + 1;
  if (f.kind === 'bear') {   // BEAR-TW 25.11: шкура (и трофей с 50 ур.) — в ношу, домой
    const pc = t.pc || (t.pc = [0, 0, 0, 0]), n = peltRoll('bear'); pc[peltGrade(f.lvl)] += n; if (f.lvl >= 50) pc[3]++;   // HIDE-ALL 28.11: 3 (иногда 5)
    if (f.bi != null) (S.bearAt || (S.bearAt = {}))[f.bi] = now + BEAR_RESP;
    say(id, `⚔️ ${f.ru} повержен · шкура +${n}`);
  } else if (f.kind === 'wolf' || f.kind === 'alpha' || f.kind === 'deer') {   // HIDE-ALL 28.11 (Дрон): волк 2 (иногда 3), олень 1 (иногда 2), обычные
    const pc = t.pc || (t.pc = [0, 0, 0, 0]), n = peltRoll(f.kind === 'deer' ? 'deer' : 'wolf'); pc[0] += n;
    say(id, `⚔️ ${f.ru} повержен · шкура +${n}`);
  } else say(id, `⚔️ ${f.ru} повержен`);
  t.act = 'back'; t.goal = t.home; t.until = tripUntil(now, t.d, t.home, SPEED);
}
// Дрон 08.11: бой с лордом, который ударил двойника: подходит вплотную и бьёт с силой своего лорда (урон по защите лорда, как в PvP клиента).
// Противник ушёл, пропал из мира или 20 с не бьёт и далеко — бой окончен; ослаб — отступает (hurt).
function duel(id, t, w, now) {
  const o = t.foe && w.players[t.foe];
  const end = (msg) => { if (msg) say(id, msg); t.foe = null; t.act = 'back'; t.goal = t.home; t.until = tripUntil(now, t.d, t.home, SPEED); pose(id, t); };
  if (!o || o.y == null || now - (o.seen || 0) > 15000 || now > t.until) return end('🛡 Бой окончен');
  if (Number(o.hp) <= 0) { t.pk = (t.pk || 0) + 1; return end(`🏆 ${String(t.foeN || o.name || 'Лорд').slice(0, 12)} повержен`); }
  const d = v3(t.d), od = norm({ x: o.x, y: o.y, z: o.z }), gap = ang(d, od) * R;
  if (gap > 60 || (now - (t.foeAt || 0) > DUEL_LOSE && gap > REACH * 2)) return end('🛡 Отбился');
  if (gap > REACH - 0.5) t.d = arr(step(d, od, Math.min(gap - (REACH - 1), RUN * STEP / 1000) / R));
  const hit = ang(v3(t.d), od) * R <= REACH;
  pose(id, t, od, hit);
  if (!hit) return;
  const P = lordPow(t), dmg = Math.min(2000, Math.max(1, Math.round(dmgRoll(P.pa, PVP_DEF) * (STEP / 1000) / P.fi)));
  try { api.kgHits && api.kgHits(id, t.name, [{ to: t.foe, k: 'l', dmg }]); } catch (_) {}
}

function mail(id, t, now) {
  for (const m of api.peekInbox(id) || []) {   // письма остаются в почте — лорд прочтёт их сам, двойник только отвечает
    const key = m.from + ':' + m.ts;
    if (t.replied[key] || /^9999/.test(m.from)) continue;   // письма рыцарей и сводки — без ответа
    t.replied[key] = now;
    t.mail.push({ n: String(m.name || 'Лорд').slice(0, 24) }); if (t.mail.length > 30) t.mail.shift();
    if (now - (t.replied['@' + m.from] || 0) < 10 * 60_000) continue;   // одному лорду — не чаще раза в 10 минут
    t.replied['@' + m.from] = now;
    const ru = wikiLang(m.text) === 'ru', r = wikiReply(m.text, now);
    const off = ru ? `🪞 Это двойник лорда ${t.name}: сам он сейчас не в сети. Письмо передам!` : `🪞 This is ${t.name}'s double: the lord is offline now. I'll pass your message on!`;
    setTimeout(() => api.kgChat(id, t.name, m.from, off.slice(0, 200)), 2500);
    if (r.id) setTimeout(() => api.kgChat(id, t.name, m.from, `${ru ? 'А пока подскажу:' : 'Meanwhile:'} ${r.text}`.slice(0, 200)), 4000);   // вопрос об игре — ответ по «вики» рыцарей
  }
  for (const k in t.replied) if (now - t.replied[k] > 48 * 3600_000) delete t.replied[k];
}

function meet(id, t, w, now) {
  const d = v3(t.d);
  for (const oid of api.onlineIds()) {
    if (oid === id || /^9999/.test(oid) || now - (t.met['m' + oid] || 0) < 30 * 60_000) continue;
    const o = w.players[oid]; if (!o || o.y == null || now - (o.seen || 0) > 15000) continue;
    const od = norm({ x: o.x, y: o.y, z: o.z });
    if (ang(d, od) * R > 25) continue;
    const nm = String(o.name || 'Лорд').slice(0, 24);
    t.met['m' + oid] = now; t.met['n' + oid] = nm;
    say(id, `👋 Привет, ${nm}!`);
    pose(id, t, od);
  }
}

function trade(id, t) {
  const m = t.zone, view = api.kgMarket(id, { op: 'view', m });
  if (!view || !view.ok) return;
  updLots(t, view.lots);
  const others = view.lots.filter((l) => !l.s && l.g === 'food').sort((a, b) => a.p - b.p);
  const have = (Number(invGet(id).food) || 0) + t.pend.food;
  // еды меньше запаса — докупить, если продают вдвое дешевле обычного (с баланса, в пределах доли баланса на это отсутствие)
  const cheap = others.find((l) => l.p * 2 <= FOOD_PRICE);
  if (cheap && have < FOOD_KEEP) {
    const bal = (Number(invGet(id).crown) || 0) + t.pend.crown;
    const n = Math.min(cheap.n, FOOD_KEEP - have, Math.floor(Math.min(t.budget - t.spent, bal) / cheap.p));
    const r = n > 0 ? api.kgMarket(id, { op: 'buy', m, lot: cheap.id, n }) : null;
    if (r && r.ok) { t.bought += r.n; t.boughtC += r.cost; t.spent += r.cost; t.pend.crown -= r.cost; t.pend.food += r.n; commit(id, t); }
    return;
  }
  // излишек своего урожая сверх запаса — на прилавок одним лотом, по обычной цене или по самой низкой на рынке
  const n = Math.min(100, have - FOOD_KEEP, t.food - (t.listed || 0));
  if (!t.lots.length && n >= 20) {
    const p = Math.max(1, Math.min(FOOD_PRICE, others.length ? others[0].p : FOOD_PRICE));
    const r = api.kgMarket(id, { op: 'list', m, g: 'food', n, p, nm: t.name });
    const lot = r && r.ok ? r.lots.filter((l) => l.s && l.g === 'food' && l.n === n && l.p === p).pop() : null;
    if (lot) { t.lots.push({ id: lot.id, n, p, left: n }); t.listed = (t.listed || 0) + n; t.pend.food -= n; commit(id, t); }   // товар уходит на прилавок из запасов, как у клиента
  }
}
function updLots(t, lots) {
  for (const x of t.lots) {
    const l = (lots || []).find((y) => y.id === x.id), left = l ? l.n : 0;
    if (left < x.left) { t.sold += x.left - left; t.soldC += (x.left - left) * x.p; x.left = left; }
  }
  t.lots = t.lots.filter((x) => x.left > 0);
}

/** Переложить накопленное в профиль — только пока лорд не в сети. */
function commit(id, t) {
  const ip = t.ipend;   // Дрон 01.11 (2): сырьё острова — на квадрат острова (store квеста), пока лорд не в сети
  if (ip && (ip.wood || ip.stone || ip.food) && Date.now() - realSeen(id, null) >= AWAY_MS
    && profEdit(id, ['surv:kw-noob-v1'], (n) => { if (!n || !n.store) return false; for (const k of ['wood', 'stone', 'food']) n.store[k] = Math.max(0, Math.floor(Number(n.store[k]) || 0) + (ip[k] || 0)); })) { t.ipend = {}; dirty = true; }
  const pp = t.ppend;   // BEAR-TW 25.11
  if (pp && pp.some((n) => n > 0) && Date.now() - realSeen(id, null) >= AWAY_MS && peltPut(id, pp)) { t.ppend = [0, 0, 0, 0]; dirty = true; }
  const pd = t.pend;
  if (!pd.food && !pd.crownBag && !pd.crown && !pd.wood && !pd.ore) return;
  if (Date.now() - realSeen(id, null) < AWAY_MS) return;
  if (invEdit(id, (inv) => { inv.food = Math.max(0, inv.food + pd.food); inv.crownBag = Math.max(0, inv.crownBag + pd.crownBag); inv.crown = Math.max(0, inv.crown + pd.crown);
    inv.wood = Math.max(0, inv.wood + (pd.wood || 0)); inv.ore = Math.max(0, inv.ore + (pd.ore || 0)); })) {
    t.pend = { food: 0, crownBag: 0, crown: 0, wood: 0, ore: 0 }; dirty = true;
  }
}

function report(id) {
  const t = S.p[id]; if (!t || t.reported === t.since) return;
  t.reported = t.since; dirty = true;
  // не успевшее лечь в профиль (последняя минута) не начислено — и в сводку не идёт
  if (t.pend.food > 0) t.food = Math.max(0, t.food - t.pend.food);
  if (t.pend.crownBag > 0) t.crown = Math.max(0, t.crown - t.pend.crownBag);
  for (const k of ['wood', 'ore']) if (t.pend[k] > 0 && t.raw) t.raw[k] = Math.max(0, (t.raw[k] || 0) - t.pend[k]);
  t.pend = { food: 0, crownBag: 0, crown: 0, wood: 0, ore: 0 };
  if (t.pelts && t.ppend) t.pelts = t.pelts.map((n, i) => Math.max(0, n - (t.ppend[i] || 0)));   // BEAR-TW: не легло в сумку — не в сводку
  t.ppend = null;
  if (t.ig && t.ipend) for (const k in t.ipend) t.ig[k] = Math.max(0, (t.ig[k] || 0) - (t.ipend[k] || 0));
  t.ipend = {};
  const mv = api.kgMarket(id, { op: 'view', m: t.zone }); if (mv && mv.ok) updLots(t, mv.lots);
  const dur = (t.back || Date.now()) - (t.left || t.since);
  const lines = [`🪞 Пока вас не было (${fmtDur(dur)}), ваш двойник:`];
  if (t.food) lines.push(`🌾 собрал еды: +${t.food}`);
  if (t.raw && (t.raw.wood || t.raw.ore)) lines.push(`принёс сырья:${t.raw.wood ? ` 🪵 +${t.raw.wood}` : ''}${t.raw.ore ? ` ⛏ +${t.raw.ore}` : ''}`);
  if (t.ig && (t.ig.wood || t.ig.stone || t.ig.food)) lines.push(`🏝 принёс на квадрат острова:${t.ig.wood ? ` 🪵 +${t.ig.wood}` : ''}${t.ig.stone ? ` 🪨 +${t.ig.stone}` : ''}${t.ig.food ? ` 🌾 +${t.ig.food}` : ''}`);
  if (t.pelts && t.pelts.some((n) => n > 0)) { const [a, b, c, r] = t.pelts; lines.push(`🐻 принёс шкур в сумку: +${a + b + c}${b ? ` (густых ${b})` : ''}${c ? ` (матёрых ${c})` : ''}${r ? `, трофеев 🏆 +${r}` : ''}`); }   // BEAR-TW 25.11
  if (t.fed) lines.push(`📦 занёс в переработку: +${t.fed}`);
  if (t.matN) lines.push(`📦 принёс на склад готового: +${t.matN}`);
  if (t.fights) {
    const k = Object.entries(t.kills).map(([n, c]) => `${n} ×${c}`).join(', ');
    const raz = t.fights % 10 >= 2 && t.fights % 10 <= 4 && (t.fights % 100 < 12 || t.fights % 100 > 14) ? 'раза' : 'раз';
    lines.push(`⚔️ бился ${t.fights} ${raz}${k ? ' (' + k + ')' : ''}${t.fled ? `, отступил ${t.fled} (звери оказались сильнее)` : ''}${t.crown ? `; +${t.crown} 🪙 в кошель` : ''}`);
  }
  const tr = [];
  if (t.sold) tr.push(`продал ${t.sold} 🌾 за ${t.soldC} 🪙 (выручка придёт на баланс)`);
  if (t.bought) tr.push(`купил ${t.bought} 🌾 за ${t.boughtC} 🪙`);
  const left = t.lots.reduce((s, x) => s + x.left, 0);
  if (left) tr.push(`на прилавке ещё ${left} 🌾`);
  if (tr.length) lines.push(`🏪 рынок ${ZONE_RU[t.zone] || ''}: ${tr.join('; ')}`);
  if (t.mail.length) { const by = {}; for (const x of t.mail) by[x.n] = (by[x.n] || 0) + 1; lines.push(`💬 писали: ${Object.entries(by).map(([n, c]) => c > 1 ? `${n} ×${c}` : n).join(', ')} — ответил за вас, письма в почте`); }
  const met = Object.keys(t.met).filter((k) => k[0] === 'n').map((k) => t.met[k]);
  if (met.length) lines.push(`👋 встретил: ${met.slice(0, 8).join(', ')}`);
  const hits = Object.keys(t.hits);
  if (t.duels) lines.push(`🛡 отвечал напавшим лордам ${t.duels} раз${t.pk ? `, повергнуто ${t.pk}` : ''}`);   // Дрон 08.11
  if (hits.length) lines.push(`🗡 нападали: ${hits.slice(0, 5).join(', ')}${t.deaths ? '' : ' — отбился'}`);
  if (t.deaths) lines.push(`💀 пал в бою ${t.deaths} раз${t.killers ? ' (' + Object.keys(t.killers).slice(0, 3).join(', ') + ')' : ''}${t.lost ? `, ноша ${t.lost} осталась на земле` : ''}`);
  if (lines.length === 1) { if (dur < 30 * 60_000) return; lines.push('стерёг поместье — всё спокойно'); }
  { // Дрон 06.11: что принёс двойник — строкой в «📖 Журнал» лорда
    const got = [];
    if (t.food) got.push(`🌾 +${t.food}`);
    if (t.raw && t.raw.wood) got.push(`🪵 +${t.raw.wood}`);
    if (t.raw && t.raw.ore) got.push(`⛏ +${t.raw.ore}`);
    if (t.crown) got.push(`🪙 +${t.crown} в кошель`);
    if (t.ig && (t.ig.wood || t.ig.stone || t.ig.food)) got.push(`🏝 на квадрат острова:${t.ig.wood ? ` 🪵 +${t.ig.wood}` : ''}${t.ig.stone ? ` 🪨 +${t.ig.stone}` : ''}${t.ig.food ? ` 🌾 +${t.ig.food}` : ''}`);
    if (t.fed) got.push(`📦 в переработку +${t.fed}`);
    if (t.matN) got.push(`📦 готового на склад +${t.matN}`);
    if (t.sold) got.push(`продал ${t.sold} 🌾 за ${t.soldC} 🪙`);
    if (t.bought) got.push(`купил ${t.bought} 🌾 за ${t.boughtC} 🪙`);
    try { nlLog(id, `🪞 Двойник за ${fmtDur(dur)} без вас: ${got.length ? got.join(', ') : 'ничего не принёс'}${t.fights ? `; боёв ${t.fights}` : ''}${t.deaths ? `, пал ${t.deaths}` : ''}`); } catch (_) {}
  }
  const out = []; let cur = '';   // письма чата — одной строкой (переводы строк чат меняет на пробелы), до 200 знаков
  for (const l of lines) { if (cur && (cur + ' • ' + l).length > 195) { out.push(cur); cur = l; } else cur = cur ? cur + (cur === lines[0] ? ' ' : ' • ') + l : l; }
  if (cur) out.push(cur);
  out.forEach((x, i) => setTimeout(() => api.kgChat(FROM_ID, FROM_NAME, id, x.slice(0, 200)), i * 800));
  console.log('[twin] сводка', id, JSON.stringify(lines));
  try { fs.appendFileSync(api.dataDir + '/twin-journal.jsonl', JSON.stringify({ ts: Date.now(), id, left: t.left, back: t.back, lines }) + '\n'); } catch (_) {}
}

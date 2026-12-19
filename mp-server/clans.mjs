// mp-server/clans.mjs — Джарвис 17.10 (квесты): кланы v1 «Новых Земель» (проект /root/work/quests/CLANS.md).
// Создать (нужен Дом 1; 5 000 золота — списывает сервер, BRAIN-0 07.12.2026, или 50 виртуальных CROWN — списывает сервер),
// вступить (открытый — сразу, закрытый — заявка), выйти, глава и до 2 заместителей, исключение.
// Казна — только виртуальный CROWN: вносит любой участник (до 100 в сутки, ключ операции), ВЫВОДИТЬ НЕЛЬЗЯ НИКОМУ;
// тратят глава и заместители только на блага клана: половина сгорает (NL treasury.burnedCrown), половина — в пул «капли» квестов.
// Задания недели (cl_03…cl_07 каталога): общий счётчик от событий сервера; считаются только участники ≥ 48 ч (ENGINE §7.7);
// награду (через quests.mjs, с потолками повторяемых) получает участник ≥ 48 ч с вкладом не меньше порога.
// Сезон — год мира (28 суток): очки за задания и рейды на Сурмага (≤ 3 в неделю), без CROWN-призов (REDTEAM §5 п. 12).
// Состояние <data>/clans.json (временный файл, fsync, переименование; копия раз в час; нечитаемый — модуль выключен),
// журнал <data>/clans-journal.jsonl (только дозапись). Подключается из quests.mjs (initClans), API — POST /clan/<op>.
// Раунд 1 (REVIEW-1 M1, M7, m2): ключ NL взноса — клан + игрок + операция, «dup» от NL без своей записи не зачисляется,
// создание за CROWN повтором ключа — отказ dup_op; create/give/spend сразу пишутся на диск; «Знамя клана» снято с продажи.
import fs from 'fs';
import * as G from './quests-geo.mjs';

const MAX_MEMBERS = 20, HALL_PLUS = 10, MAX_DEPS = 2, MAX_APPS = 50;
const CREATE_CROWN_A = 5000, CREATE_CROWN = 50, CREATE_CD = 7 * 86400000;
const H = 3600000;
const REJOIN_MS = 24 * H, KICK_BAN_MS = 72 * H, LEAD_IDLE_MS = 14 * 24 * H, ELIGIBLE_MS = 48 * H;
const GIVE_DAY = 100;
// раунд 1: «Знамя клана» (banner, 50) снято с продажи, пока у него нет своего эффекта — знака клана у имён (REVIEW-1 M7, REDTEAM E4)
export const PERKS = { second: 80, rally: 20, chronicle: 30, hall: 200 };
const RAID_PTS = 10, RAIDS_WEEK = 3, RAID_MIN = 5;
const LINK = /(:\/\/|www\.|t\.me(?![a-zа-яё0-9])|\.(?:ru|com|net|org|io|me|online|xyz|app|gg|cc|top|site|link|ly|рф)(?![a-zа-яё0-9]))/i;   // как KG_SAY_LINK SRV:848
// мат — с начала слова (чтобы не ловить «хлеба», «гребля»), служебные имена — где угодно
const BAD = /(?:^|[^\p{L}])(?:х[уy][йеёяи]|п[иi]зд|[её]б[аa]н|[её]бат|бля|сук[аи]|fuck|shit|nigg|cunt|nazi)|admin|админ|модер|moder|support|crownville|кроунвил|telegram|телеграм/iu;
const OP_RE = /^[\w-]{6,64}$/;
// раунд 2 (REVIEW-2 B1): id цели из тела запроса — только такого вида, как выдаёт подпись (profileAuth SRV:1380), клан — как выдаёт
// create, задание — как в каталоге, благо — только своё поле PERKS; все словари (кланы, игроки, участники, заявки, вклады, баны,
// блага) — без прототипа и только через Object.hasOwn: «__proto__», «constructor», «toString» — просто чужие ключи, ни одно поле
// не пишется по произвольному ключу (раньше «__proto__» писал в Object.prototype всего процесса, «constructor» портил казну).
const ID_RE = /^\d{3,20}$/, CID_RE = /^c[0-9a-z]{1,10}$/, QID_RE = /^[a-z][a-z0-9_]{1,23}$/;
const has = (o, k) => !!o && typeof o === 'object' && Object.hasOwn(o, k);
const get = (o, k) => (has(o, k) ? o[k] : undefined);
const str = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
function dict(o) { const d = Object.create(null); if (o && typeof o === 'object') for (const k of Object.keys(o)) d[k] = o[k]; return d; }
function normClan(c) {
  c.members = dict(c.members); c.apps = dict(c.apps); c.perks = dict(c.perks);
  if (!Array.isArray(c.deps)) c.deps = [];
  if (!Array.isArray(c.ops)) c.ops = [];
  if (c.week && typeof c.week === 'object') { c.week.prog = dict(c.week.prog); c.week.contrib = dict(c.week.contrib); for (const q of Object.keys(c.week.contrib)) c.week.contrib[q] = dict(c.week.contrib[q]); }
  return c;
}

let api = null, C = null, FILE = '', JFILE = '', dirty = false, lastCopy = -1;
const presence = new Map();   // id → { pier, at } — кто у причала (для «Удержать причал»)
const now = () => (api && api.now ? api.now() : Date.now());
const err = (error, more) => ({ ok: false, error, ...(more || {}) });
const isDev = (id) => !!(api && api.isAdmin && api.isAdmin(id));

export function initClans(a) {
  api = a || {};
  C = null; dirty = false; presence.clear();   // неудачный запуск оставляет кланы выключенными и ничего не пишет
  FILE = api.dataDir + '/clans.json'; JFILE = api.dataDir + '/clans-journal.jsonl';
  if (fs.existsSync(FILE)) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { throw new Error('clans.json испорчен — кланы выключены: ' + e.message); }
    if (!raw || typeof raw !== 'object' || !raw.clans || !raw.players) throw new Error('clans.json испорчен (нет clans/players)');
    C = raw;
  } else C = { v: 1, seq: 1, clans: {}, players: {}, world: { seasons: {}, chron: [] }, season: G.seasonKey(now()) };
  if (!C.world) C.world = { seasons: {}, chron: [] };
  if (!C.world.seasons) C.world.seasons = {};
  if (!Array.isArray(C.world.chron)) C.world.chron = [];
  if (!C.season) C.season = G.seasonKey(now());
  // раунд 2 (B1): словари без прототипа — и для файла, записанного до исправления
  C.clans = dict(C.clans); C.players = dict(C.players); C.world.seasons = dict(C.world.seasons);
  for (const cid of Object.keys(C.clans)) { const c = C.clans[cid]; if (c && typeof c === 'object') normClan(c); else delete C.clans[cid]; }
  for (const id of Object.keys(C.players)) { const p = C.players[id]; if (!p || typeof p !== 'object') { delete C.players[id]; continue; } if (p.ban) p.ban = dict(p.ban); }
  if (api.timers !== false) {
    setInterval(() => { try { holdTick(now()); } catch (e) { console.error('[clans] hold', e && e.message); } }, 1000).unref();
    setInterval(() => { try { housekeeping(now()); } catch (e) { console.error('[clans] tick', e && e.message); } }, 60000).unref();
    setInterval(flush, 5000).unref();
  }
  console.log(`[clans] кланов: ${Object.keys(C.clans).length}`);
}

export function flush() {
  if (!dirty || !C) return;
  try {
    const tmp = FILE + '.tmp', data = JSON.stringify(C);
    const fd = fs.openSync(tmp, 'w'); try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, FILE); dirty = false;
    const h = new Date(now() + 3 * H).getUTCHours();
    if (h !== lastCopy) { lastCopy = h; try { fs.copyFileSync(FILE, FILE + '.h' + String(h).padStart(2, '0')); } catch (_) {} }
  } catch (e) { console.error('[clans] запись', e && e.message); }
}
function jlog(rec) {
  try { fs.appendFileSync(JFILE, JSON.stringify({ t: now(), ...rec }) + '\n'); } catch (_) {}
  if (api && api.timers !== false) console.log('[clans]', rec.ev, rec.cid || '', rec.id || '', rec.q || rec.perk || '', rec.n || '');
}
function clog(c, text) { (c.log || (c.log = [])).unshift({ t: now(), text }); if (c.log.length > 40) c.log.length = 40; }

const pl = (id) => get(C.players, id) || (C.players[id] = { cid: '' });
export function clanOf(id) { const p = C && get(C.players, String(id)); return p && p.cid && has(C.clans, p.cid) ? p.cid : ''; }
const size = (c) => Object.keys(c.members).length;
const capOf = (c) => MAX_MEMBERS + (c.perks && c.perks.hall ? HALL_PLUS : 0);
const roleOf = (c, id) => (c.lead === id ? 'lead' : c.deps.includes(id) ? 'dep' : has(c.members, id) ? 'member' : '');
const boss = (c, id) => c.lead === id || c.deps.includes(id);
const nameOf = (id) => (api.nameOf ? api.nameOf(id) : '') || 'Лорд';
function clean(s, max) { return Array.from(String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim(); }
/** Сток CROWN клана: половина сгорает, половина — в пул «капли» квестов (CLANS §2). */
function sink(n, why) {
  if (!(n > 0)) return;
  const half = n / 2;
  try { if (api.crownBurn) api.crownBurn(half); } catch (_) {}
  try { if (api.poolAdd) api.poolAdd(half, 'clan:' + why); } catch (_) {}
}

// ── задания недели ──
function cquest(qid) { const list = api.clanQuests ? api.clanQuests() : []; return list.find((q) => q.id === qid) || null; }
function firstQuest() { const list = api.clanQuests ? api.clanQuests() : []; return list.length ? list[0].id : ''; }
function week(c, t) {
  const wk = G.weekKey(t);
  if (!c.week || c.week.k !== wk) {
    const q0 = firstQuest();
    c.week = { k: wk, obj: q0 ? [{ q: q0, at: Math.max(G.weekStart(t), c.created || 0) }] : [], prog: dict(), contrib: dict(), done: [], raids: 0 };
    dirty = true;
  }
  return c.week;
}
const needOf = (ob) => Math.max(1, Number(ob.n) || Number(ob.sec) || 1);
const kindOk = (list, kind) => (Array.isArray(list) ? list : [list]).some((k) => k === kind || (typeof k === 'string' && k.endsWith('*') && kind.startsWith(k.slice(0, -1))));
const ripe = (c, id, t) => !!(has(c.members, id) && t - c.members[id].joined >= ELIGIBLE_MS);   // в клане ≥ 48 ч
function seasonPts(c, n, t) {
  const k = G.seasonKey(t);
  if (!c.season || c.season.k !== k) c.season = { k, pts: 0 };
  c.season.pts += n; c.wpts = c.wpts && c.wpts.k === G.weekKey(t) ? { k: c.wpts.k, n: c.wpts.n + n } : { k: G.weekKey(t), n };
}
/** Прибавить к заданию недели: n — общему счётчику, each — вклад каждому из ids. */
function add(c, qid, n, ids, each, t) {
  const w = week(c, t);
  if (!w.obj.some((o) => o.q === qid) || w.done.includes(qid)) return;
  const def = cquest(qid); if (!def) return;
  const ob = def.obj[0], need = needOf(ob);
  w.prog[qid] = Math.min(need, (get(w.prog, qid) || 0) + n);
  const cb = get(w.contrib, qid) || (w.contrib[qid] = dict());
  for (const id of ids) cb[id] = (get(cb, id) || 0) + each;
  dirty = true;
  if (w.prog[qid] >= need) complete(c, qid, def, t);
}
function complete(c, qid, def, t) {
  const w = week(c, t); if (w.done.includes(qid)) return;
  w.done.push(qid);
  const ob = def.obj[0], minEach = Math.max(1, Number(ob.minEach) || 1), cb = get(w.contrib, qid) || dict();
  const raidLike = ob.t === 'clan_raid' || ob.t === 'clan_boss';
  const ids = Object.keys(c.members).filter((id) => ripe(c, id, t) && (get(cb, id) || 0) >= minEach && !(raidLike && isDev(id)));
  const pts = ob.t === 'clan_raid' ? 0 : Number(def.rew && def.rew.seasonPts) || 0;   // рейды дают очки отдельно (≤ 3 в неделю)
  if (pts) seasonPts(c, pts, t);
  clog(c, `✅ Задание недели «${def.title || qid}» выполнено. Награда — ${ids.length} участникам.`);
  jlog({ ev: 'done', cid: c.id, q: qid, w: w.k, ids, pts });
  if (api.clanDone) try { api.clanDone(ids, qid, w.k, t); } catch (e) { console.error('[clans] clanDone', e && e.message); }
  dirty = true;
}

// ── события мира (из quests.mjs) ──
function byClanOf(ids, t) {
  const byClan = new Map();
  for (const id0 of ids) { const id = String(id0), cid = clanOf(id); if (!cid) continue; const c = C.clans[cid]; if (!ripe(c, id, t)) continue; (byClan.get(cid) || byClan.set(cid, []).get(cid)).push(id); }
  return byClan;
}
/** Смерть монстра (не Сурмага): ids — допущенные бившие (без рыцарей), kind — вид. Сурмаг сюда не ходит — только onRaid. */
export function onKill(ids, kind, key, t) {
  if (!C || kind === 'surmag') return;   // раунд 2 (TEST-2 С2): победа над Сурмагом — только по записи боя (onRaid)
  for (const [cid, mem] of byClanOf(ids, t)) {
    const c = C.clans[cid], w = week(c, t);
    const real = mem.filter((id) => !isDev(id));   // рейд и Король — только разные допущенные аккаунты, не разработчики (CLANS §7.3)
    for (const o of w.obj.slice()) {
      const def = cquest(o.q); if (!def) continue; const ob = def.obj[0];
      if (ob.t === 'clan_kill' && kindOk(ob.k, kind)) add(c, o.q, 1, mem, 1, t);
      else if (ob.t === 'clan_boss' && kindOk(ob.k, kind) && real.length >= (Number(ob.min) || 1)) add(c, o.q, 1, real, 1, t);
    }
  }
}
/** Смерть Сурмага (раунд 2, TEST-2 С2): fighters — бившие по серверной записи боя (quests.mjs smFighters: серия поз у руин
 *  Кагуна, правдоподобный урон в потолке по облику и времени). Рейд клану — от RAID_MIN разных допущенных участников ≥ 48 ч. */
export function onRaid(fighters, t) {
  if (!C) return;
  for (const [cid, mem] of byClanOf(fighters, t)) {
    const c = C.clans[cid], w = week(c, t);
    const real = mem.filter((id) => !isDev(id));
    if (real.length < RAID_MIN) { jlog({ ev: 'raid_few', cid, ids: real }); continue; }
    for (const o of w.obj.slice()) {
      const def = cquest(o.q); if (!def) continue; const ob = def.obj[0];
      if (ob.t === 'clan_boss' && kindOk(ob.k, 'surmag') && real.length >= (Number(ob.min) || 1)) add(c, o.q, 1, real, 1, t);
      else if (ob.t === 'clan_raid' && (ob.boss || 'surmag') === 'surmag' && real.length >= Math.max(RAID_MIN, Number(ob.min) || 0)) add(c, o.q, 1, real, 1, t);
    }
    if ((w.raids || 0) < RAIDS_WEEK) { w.raids = (w.raids || 0) + 1; seasonPts(c, RAID_PTS, t); }
    clog(c, `⚔️ Рейд на Сурмага: победа, бились ${real.length}.`);
    chron(t, `«${c.name}» [${c.tag}] одолели Сурмага (${real.length} в бою).`, c.id);
    jlog({ ev: 'raid', cid, ids: real });
    if (api.worldWin) try { api.worldWin(cid, c.name); } catch (_) {}
    dirty = true;
  }
}
/** Рейс ладьёй с прибытием. */
export function onFerryArrive(id, t) {
  const cid = clanOf(id); if (!cid) return;
  const c = C.clans[cid]; if (!ripe(c, id, t)) return;
  for (const o of week(c, t).obj.slice()) { const def = cquest(o.q); if (def && def.obj[0].t === 'clan_ferry') add(c, o.q, 1, [id], 1, t); }
}
/** Поза игрока (не чаще раза в секунду): у какого причала он стоит. */
export function onPose(id, pier, t) {
  if (!C) return;
  if (pier) presence.set(id, { pier, at: t }); else presence.delete(id);
  const p = get(C.players, String(id));
  if (p && p.cid && (!p.seen || t - p.seen > 60000)) { p.seen = t; dirty = true; }
}
/** Раз в секунду: у одного причала ≥ min участников (≥ 48 ч) — клану секунда, каждому из них — секунда вклада. */
export function holdTick(t) {
  if (!C) return;
  const groups = new Map();
  for (const [id, pr] of presence) {
    if (t - pr.at > 2500) { presence.delete(id); continue; }
    const cid = clanOf(id); if (!cid || !ripe(C.clans[cid], id, t)) continue;
    const k = cid + '|' + pr.pier; (groups.get(k) || groups.set(k, []).get(k)).push(id);
  }
  const done = new Set();
  for (const [k, ids] of groups) {
    const [cid, pier] = k.split('|'); if (done.has(cid)) continue;
    const c = C.clans[cid]; if (!c) continue;
    for (const o of week(c, t).obj.slice()) {
      const def = cquest(o.q); if (!def) continue; const ob = def.obj[0];
      if (ob.t !== 'clan_hold' || ids.length < (Number(ob.min) || 3)) continue;
      const z = String(ob.z || 'pier:any');
      if (z !== 'pier:any' && z !== 'pier:' + pier) continue;
      add(c, o.q, 1, ids, 1, t); done.add(cid);
    }
  }
}
function chron(t, text, cid) { C.world.chron.unshift({ t, text, cid }); if (C.world.chron.length > 100) C.world.chron.length = 100; dirty = true; }

// ── раз в минуту: сезон, неактивный глава ──
export function housekeeping(t) {
  if (!C) return;
  const sk = G.seasonKey(t);
  if (C.season !== sk) {
    const prev = C.season;
    const top = Object.values(C.clans).filter((c) => c.season && c.season.k === prev && c.season.pts > 0).sort((a, b) => b.season.pts - a.season.pts).slice(0, 3);
    C.world.seasons[prev] = top.map((c, i) => ({ place: i + 1, cid: c.id, name: c.name, tag: c.tag, pts: c.season.pts }));
    for (const c of top) { c.yearBanner = sk; clog(c, `🏆 «Знамя года» за сезон ${prev}: место ${top.indexOf(c) + 1}.`); chron(t, `Сезон ${prev}: «${c.name}» [${c.tag}] — ${top.indexOf(c) + 1} место.`, c.id); }
    for (const c of Object.values(C.clans)) c.season = { k: sk, pts: 0 };
    C.season = sk; dirty = true;
    jlog({ ev: 'season', prev, top: C.world.seasons[prev] });
  }
  for (const c of Object.values(C.clans)) leadCheck(c, t);
}
function leadCheck(c, t) {
  const lp = get(C.players, c.lead), lm = get(c.members, c.lead), seen = (lp && lp.seen) || (lm && lm.joined) || 0;
  if (t - seen < LEAD_IDLE_MS || !c.deps.length) return;
  const gv = (x) => (get(c.members, x) || {}).given || 0;
  const next = c.deps.filter((x) => has(c.members, x)).sort((a, b) => gv(b) - gv(a))[0]; if (!next) return;
  const old = c.lead;
  c.lead = next; c.deps = c.deps.filter((x) => x !== next).concat(old && has(c.members, old) ? [old] : []).slice(0, MAX_DEPS);
  c.members[next].role = 'lead'; if (has(c.members, old)) c.members[old].role = c.deps.includes(old) ? 'dep' : 'member';
  clog(c, `👑 Глава не заходил 14 суток — главой стал ${nameOf(next)}.`); jlog({ ev: 'role', cid: c.id, id: next, role: 'lead', why: 'idle' }); dirty = true;
}

// ── операции API ──
export function clanApi(id, op, d, name) {
  if (!C) return err('off');
  const t = now(); d = d || {};
  switch (op) {
    case 'state': return { ok: true, ...stateView(id, t) };
    case 'list': return { ok: true, clans: list(String(d.q || ''), t) };
    case 'top': return { ok: true, ...topView(id, t) };
    case 'create': return create(id, d, t);
    // раунд 2 (B1): цель — по белому списку вида, до любых словарей
    case 'join': { const cid = str(d.cid); return CID_RE.test(cid) ? join(id, cid, t) : err('no_clan'); }
    case 'leave': return leave(id, t);
    case 'accept': { const tg = str(d.id); return ID_RE.test(tg) ? accept(id, tg, !!d.no, t) : err('no_app'); }
    case 'kick': { const tg = str(d.id); return ID_RE.test(tg) ? kick(id, tg, t) : err('not_member'); }
    case 'role': { const tg = str(d.id); return ID_RE.test(tg) ? role(id, tg, str(d.role), t) : err('not_member'); }
    case 'give': return give(id, d.n, str(d.op), t);
    case 'spend': { const perk = str(d.perk); return has(PERKS, perk) ? spend(id, perk, d, str(d.op), t) : err('bad_perk'); }
    case 'pick': { const q = str(d.obj); return QID_RE.test(q) ? pick(id, q, Number(d.slot) === 2 ? 1 : 0, t) : err('bad_obj'); }
    default: return err('bad_op');
  }
}
function waitLeft(at, ms, t) { return at && t - at < ms ? Math.ceil((at + ms - t) / 1000) : 0; }
function create(id, d, t) {
  const me = pl(id);
  if (me.cid && has(C.clans, me.cid)) return me.createOp && me.createOp === String(d.op || '') && C.clans[me.cid].lead === id ? { ok: true, dup: 1, cid: me.cid } : err('in_clan');
  let w = waitLeft(me.leftAt, REJOIN_MS, t); if (w) return err('rejoin_wait', { wait: w });
  w = waitLeft(me.createdAt, CREATE_CD, t); if (w) return err('create_wait', { wait: w });
  if (!(api.houseOf && api.houseOf(id) >= 1)) return err('need_house');
  const nm = clean(d.name, 20);
  if (Array.from(nm).length < 3 || LINK.test(nm) || BAD.test(nm)) return err('bad_name');
  const tag = clean(d.tag, 8).toUpperCase();
  if (!/^[\p{L}\p{N}]{2,4}$/u.test(tag) || BAD.test(tag)) return err('bad_tag');
  const all = Object.values(C.clans);
  if (all.some((c) => c.tag.toUpperCase() === tag)) return err('tag_taken');
  if (all.some((c) => c.name.toLowerCase() === nm.toLowerCase())) return err('name_taken');
  const op = String(d.op || ''); if (!OP_RE.test(op)) return err('bad_op');
  const pay = d.pay === 'crown' ? 'crown' : 'crownA';
  if (pay === 'crown') {
    const r = api.crownTake ? api.crownTake(id, CREATE_CROWN, 'clan_create:' + id + ':' + op) : err('nl_off');
    if (!r || !r.ok) return err((r && r.error) || 'no_crown', { need: CREATE_CROWN });
    // раунд 1: NL уже проводил этот ключ (клан по нему создан и распущен) — второй клан без списания не создаём (REVIEW-1 M1)
    if (r.dup) { jlog({ ev: 'deny', id, why: 'create_dup', op }); return err('dup_op'); }
    sink(CREATE_CROWN, 'create');
  } else {   // BRAIN-0 B-1 (07.12.2026, «Всё в мозгу», №32): основание клана «за золото» платит настоящие 5 000 🪙 списанием сервера — раньше этот способ ничего не списывал
    if (!api.goldTake) return err('nl_off');
    const r = api.goldTake(id, CREATE_CROWN_A, 'clan_create:' + id + ':' + op);
    if (!r || !r.ok) return err((r && r.error) || 'no_crownA', { need: CREATE_CROWN_A });
    if (r.dup) { jlog({ ev: 'deny', id, why: 'create_dup', op }); return err('dup_op'); }
  }
  const cid = 'c' + (C.seq++).toString(36);
  const c = C.clans[cid] = normClan({ id: cid, name: nm, tag, open: !(d.open === false || d.open === 0), lead: id, deps: [], members: { [id]: { joined: t, given: 0, role: 'lead' } },
    apps: {}, treasury: 0, perks: {}, created: t, ops: [], log: [], season: { k: G.seasonKey(t), pts: 0 } });
  week(c, t);
  me.cid = cid; me.createdAt = t; me.createOp = op; dirty = true;
  clog(c, `🏳 Клан основан. Основатель — ${nameOf(id)}.`);
  jlog({ ev: 'create', cid, id, name: nm, tag, pay });
  flush();   // раунд 1: списание CROWN и клан — на диск сразу (REVIEW-1 m2)
  if (api.questEvent) api.questEvent(id, { t: 'clan', op: 'member' });
  // BRAIN-0 B-1: за золото сумма в ответе не возвращается (поле paid) — клиент по полю crownA списал бы 5 000 🪙 второй раз (quests-clan.ts: «списывает клиент после ответа»)
  return { ok: true, cid, ...(pay === 'crownA' ? { paid: CREATE_CROWN_A } : { crown: CREATE_CROWN }) };
}
function addMember(c, id, t) {
  c.members[id] = { joined: t, given: 0, role: 'member' };
  delete c.apps[id];
  const me = pl(id); me.cid = c.id; delete me.app; dirty = true;
  clog(c, `➕ ${nameOf(id)} вступил в клан.`); jlog({ ev: 'join', cid: c.id, id });
  if (api.questEvent) api.questEvent(id, { t: 'clan', op: 'member' });
}
function canJoin(me, c, t) {
  if (me.cid && has(C.clans, me.cid)) return err('in_clan');
  const w = waitLeft(me.leftAt, REJOIN_MS, t); if (w) return err('rejoin_wait', { wait: w });
  const ban = Number(get(me.ban, c.id)) || 0;
  if (ban > t) return err('banned', { wait: Math.ceil((ban - t) / 1000) });
  if (size(c) >= capOf(c)) return err('full');
  return null;
}
function join(id, cid, t) {
  const c = get(C.clans, cid); if (!c) return err('no_clan');
  const me = pl(id), bad = canJoin(me, c, t); if (bad) return bad;
  if (!c.open) {
    if (Object.keys(c.apps).length >= MAX_APPS && !has(c.apps, id)) return err('apps_full');
    c.apps[id] = t; me.app = cid; dirty = true; clog(c, `✉️ Заявка: ${nameOf(id)}.`); jlog({ ev: 'apply', cid, id });
    return { ok: true, applied: 1, cid };
  }
  addMember(c, id, t);
  return { ok: true, cid };
}
function dissolve(c, t) {
  const rest = c.treasury || 0;
  sink(rest, 'dissolve');   // остаток казны: половина сгорает, половина — в пул (CLANS §1)
  for (const id of Object.keys(c.apps)) { const p = get(C.players, id); if (p && p.app === c.id) delete p.app; }
  delete C.clans[c.id]; dirty = true;
  jlog({ ev: 'dissolve', cid: c.id, treasury: rest });
  return { ok: true, dissolved: 1, burned: rest / 2 };
}
function successor(c) {
  const pool = (c.deps.length ? c.deps : Object.keys(c.members)).slice();
  pool.sort((a, b) => (c.members[b].given || 0) - (c.members[a].given || 0) || c.members[a].joined - c.members[b].joined);
  return pool[0];
}
function leave(id, t) {
  const me = pl(id), c = get(C.clans, me.cid); if (!c) return err('no_clan');
  delete c.members[id]; c.deps = c.deps.filter((x) => x !== id);
  me.cid = ''; me.leftAt = t; dirty = true;
  jlog({ ev: 'leave', cid: c.id, id });
  if (c.lead === id) {
    if (!size(c)) return dissolve(c, t);
    const next = successor(c); c.lead = next; c.deps = c.deps.filter((x) => x !== next); c.members[next].role = 'lead';
    clog(c, `👑 Глава ушёл, главой стал ${nameOf(next)}.`);
  } else clog(c, `➖ ${nameOf(id)} покинул клан.`);
  return { ok: true };
}
function accept(id, target, no, t) {
  const c = get(C.clans, clanOf(id)); if (!c) return err('no_clan');
  if (!boss(c, id)) return err('not_boss');
  if (!has(c.apps, target)) return err('no_app');
  if (no) { delete c.apps[target]; const tp = get(C.players, target); if (tp && tp.app === c.id) delete tp.app; dirty = true; return { ok: true, declined: 1 }; }
  const bad = canJoin(pl(target), c, t); if (bad) { if (bad.error === 'in_clan') { delete c.apps[target]; dirty = true; } return bad; }
  addMember(c, target, t);
  return { ok: true };
}
function kick(id, target, t) {
  const c = get(C.clans, clanOf(id)); if (!c) return err('no_clan');
  if (!boss(c, id) || target === id) return err('not_boss');
  if (!has(c.members, target)) return err('not_member');
  if (c.lead !== id && boss(c, target)) return err('not_boss');   // заместитель не исключает главу и заместителей
  delete c.members[target]; c.deps = c.deps.filter((x) => x !== target);
  const tp = pl(target), ban = dict(tp.ban); ban[c.id] = t + KICK_BAN_MS; tp.cid = ''; tp.leftAt = t; tp.ban = ban; dirty = true;
  clog(c, `🚫 ${nameOf(target)} исключён.`); jlog({ ev: 'kick', cid: c.id, id: target, by: id });
  return { ok: true };
}
function role(id, target, r, t) {
  const c = get(C.clans, clanOf(id)); if (!c) return err('no_clan');
  if (c.lead !== id) return err('not_lead');
  if (!has(c.members, target) || target === id) return err('not_member');
  if (r === 'dep') { if (c.deps.includes(target)) return { ok: true, dup: 1 }; if (c.deps.length >= MAX_DEPS) return err('deps_full'); c.deps.push(target); c.members[target].role = 'dep'; }
  else if (r === 'member') { c.deps = c.deps.filter((x) => x !== target); c.members[target].role = 'member'; }
  else if (r === 'lead') { c.deps = c.deps.filter((x) => x !== target); c.lead = target; c.members[target].role = 'lead'; if (c.deps.length < MAX_DEPS) { c.deps.push(id); c.members[id].role = 'dep'; } else c.members[id].role = 'member'; }
  else return err('bad_role');
  dirty = true; clog(c, `🎖 ${nameOf(target)}: ${r === 'lead' ? 'глава' : r === 'dep' ? 'заместитель' : 'участник'}.`); jlog({ ev: 'role', cid: c.id, id: target, role: r, by: id });
  return { ok: true };
}
function give(id, nRaw, op, t) {
  const c = get(C.clans, clanOf(id)); if (!c) return err('no_clan');
  const n = Number(nRaw);
  if (!Number.isSafeInteger(n) || n <= 0) return err('bad_amount');
  if (!OP_RE.test(op)) return err('bad_op');
  const me = pl(id), dk = G.dayKey(t), mine = me.gops || (me.gops = []);
  if (c.ops.includes('g:' + op) || mine.includes(op)) return { ok: true, dup: 1, treasury: c.treasury };
  if (!me.gd || me.gd.k !== dk) me.gd = { k: dk, n: 0 };
  if (me.gd.n + n > GIVE_DAY) return err('give_limit', { left: GIVE_DAY - me.gd.n, max: GIVE_DAY });
  // раунд 1: ключ NL — клан + игрок + операция; NL ответил «уже проведено», а казна этого ключа не знает (повтор старого ключа
  // в другом клане или после прокрутки списков) — не зачисляем: в казну идёт только настоящее списание (REVIEW-1 M1, REDTEAM §5 п. 13)
  const r = api.crownTake ? api.crownTake(id, n, 'clan_give:' + c.id + ':' + id + ':' + op) : err('nl_off');
  if (!r || !r.ok) return err((r && r.error) || 'no_crown', { need: n });
  if (r.dup) { jlog({ ev: 'deny', cid: c.id, id, why: 'give_dup', op }); return { ok: true, dup: 1, treasury: c.treasury }; }
  c.treasury += n; c.members[id].given = (c.members[id].given || 0) + n; me.gd.n += n;
  c.ops.push('g:' + op); if (c.ops.length > 200) c.ops.splice(0, c.ops.length - 200);
  mine.push(op); if (mine.length > 100) mine.splice(0, mine.length - 100);   // ключи взносов — и у игрока (переходят с ним из клана в клан)
  dirty = true; clog(c, `💰 ${nameOf(id)} внёс в казну ${n} CROWN.`); jlog({ ev: 'give', cid: c.id, id, n, op });
  flush();   // раунд 1: сразу на диск (REVIEW-1 m2)
  if (api.questEvent) api.questEvent(id, { t: 'clan', op: 'give', n });
  return { ok: true, treasury: c.treasury, given: c.members[id].given };
}
function spend(id, perk, d, op, t) {
  const c = get(C.clans, clanOf(id)); if (!c) return err('no_clan');
  if (!boss(c, id)) return err('not_boss');
  const price = Number(get(PERKS, perk)) || 0; if (!price) return err('bad_perk');
  if (!OP_RE.test(op)) return err('bad_op');
  if (c.ops.includes('s:' + op)) return { ok: true, dup: 1, treasury: c.treasury };
  if (c.treasury < price) return err('no_treasury', { need: price, have: c.treasury });
  const pk = c.perks || (c.perks = dict()); const wk = G.weekKey(t);
  let text = '';
  if (perk === 'second') { if (pk.second === wk) return err('already'); }
  else if (perk === 'hall') { if (pk.hall) return err('already'); }
  else if (perk === 'rally') { if (!Object.hasOwn(G.PIERS, String(d.pier || ''))) return err('bad_pier'); }
  else if (perk === 'chronicle') { text = clean(d.text, 60); if (!text || LINK.test(text) || BAD.test(text)) return err('bad_text'); }
  c.treasury -= price; sink(price, perk);
  if (perk === 'banner') pk.banner = Math.max(t, pk.banner || 0) + 28 * 24 * H;
  else if (perk === 'second') pk.second = wk;
  else if (perk === 'rally') pk.rally = { pier: String(d.pier), until: t + 2 * H };
  else if (perk === 'chronicle') { pk.motto = text; chron(t, `«${c.name}» [${c.tag}]: ${text}`, c.id); }
  else if (perk === 'hall') pk.hall = 1;
  c.ops.push('s:' + op); if (c.ops.length > 200) c.ops.splice(0, c.ops.length - 200);
  dirty = true; clog(c, `🛒 Благо «${perk}» за ${price} CROWN (половина сгорела).`); jlog({ ev: 'spend', cid: c.id, id, perk, n: price, op });
  flush();   // раунд 1: сразу на диск (REVIEW-1 m2)
  return { ok: true, treasury: c.treasury, perks: pk };
}
function pick(id, qid, slot, t) {
  const c = get(C.clans, clanOf(id)); if (!c) return err('no_clan');
  if (!boss(c, id)) return err('not_boss');
  const def = cquest(qid); if (!def) return err('bad_obj');
  const w = week(c, t);
  if (w.obj.some((o) => o.q === qid)) return err('already');
  if (slot === 1) {
    if (c.perks.second !== w.k) return err('no_second');
    if (w.obj[1]) return err('already');
  } else {
    if (t >= G.weekStart(t) + 24 * H && t - (c.created || 0) >= 24 * H) return err('late');   // выбор — до вторника 00:00 МСК (новому клану — сутки), потом действует выбранное
    if (w.obj[0] && w.done.includes(w.obj[0].q)) return err('done');
    if (w.obj[0]) { delete w.prog[w.obj[0].q]; delete w.contrib[w.obj[0].q]; }
  }
  w.obj[slot] = { q: qid, at: t }; w.prog[qid] = 0; w.contrib[qid] = dict();
  dirty = true; clog(c, `📋 Задание недели: «${def.title || qid}».`); jlog({ ev: 'pick', cid: c.id, id, q: qid, slot });
  return { ok: true, week: weekView(c, id, t) };
}

// ── виды ──
function weekView(c, id, t) {
  const w = week(c, t);
  return { k: w.k, raids: w.raids || 0, obj: w.obj.filter(Boolean).map((o) => {
    const def = cquest(o.q), ob = def ? def.obj[0] : {};
    return { q: o.q, at: o.at, prog: get(w.prog, o.q) || 0, need: needOf(ob), done: w.done.includes(o.q), mine: get(get(w.contrib, o.q), id) || 0, minEach: Math.max(1, Number(ob.minEach) || 1) };
  }) };
}
function placeOf(c, t) {
  const sk = G.seasonKey(t), pts = (x) => (x.season && x.season.k === sk ? x.season.pts : 0);
  return 1 + Object.values(C.clans).filter((x) => pts(x) > pts(c)).length;
}
function stateView(id, t) {
  const me = pl(id), c = get(C.clans, clanOf(id));
  if (!c) return { clan: null, app: me.app || null, rejoin: waitLeft(me.leftAt, REJOIN_MS, t), create: waitLeft(me.createdAt, CREATE_CD, t), prices: { create: { crownA: CREATE_CROWN_A, crown: CREATE_CROWN }, perks: PERKS } };
  leadCheck(c, t);
  const my = roleOf(c, id), sk = G.seasonKey(t);
  return { clan: {
    id: c.id, name: c.name, tag: c.tag, open: c.open, lead: c.lead, deps: c.deps, role: my, n: size(c), max: capOf(c), treasury: c.treasury,
    perks: c.perks, yearBanner: c.yearBanner === sk ? 1 : 0,
    members: Object.entries(c.members).map(([mid, m]) => ({ id: mid, name: nameOf(mid), role: roleOf(c, mid), given: m.given || 0, joined: m.joined, ripe: t - m.joined >= ELIGIBLE_MS ? 1 : 0 })),
    ...(boss(c, id) ? { apps: Object.entries(c.apps).map(([aid, at]) => ({ id: aid, name: nameOf(aid), at })) } : {}),
    week: weekView(c, id, t), season: { k: sk, pts: c.season && c.season.k === sk ? c.season.pts : 0, place: placeOf(c, t) }, log: (c.log || []).slice(0, 20),
  }, prices: { perks: PERKS } };
}
function list(q, t) {
  const s = q.trim().toLowerCase(), sk = G.seasonKey(t);
  return Object.values(C.clans).filter((c) => !s || c.name.toLowerCase().includes(s) || c.tag.toLowerCase().includes(s))
    .sort((a, b) => ((b.season && b.season.k === sk ? b.season.pts : 0) - (a.season && a.season.k === sk ? a.season.pts : 0)) || size(b) - size(a)).slice(0, 20)
    .map((c) => ({ id: c.id, name: c.name, tag: c.tag, open: c.open, n: size(c), max: capOf(c), pts: c.season && c.season.k === sk ? c.season.pts : 0 }));
}
function topView(id, t) {
  const sk = G.seasonKey(t), pts = (c) => (c.season && c.season.k === sk ? c.season.pts : 0), wk = G.weekKey(t);
  const all = Object.values(C.clans).sort((a, b) => pts(b) - pts(a));
  const mine = clanOf(id);
  return { season: sk, top: all.slice(0, 20).map((c, i) => ({ place: i + 1, id: c.id, name: c.name, tag: c.tag, pts: pts(c), week: c.wpts && c.wpts.k === wk ? c.wpts.n : 0, banner: c.yearBanner === sk ? 1 : 0 })),
    me: mine ? { id: mine, place: 1 + all.findIndex((c) => c.id === mine), pts: pts(C.clans[mine]) } : null, prev: C.world.seasons, chron: C.world.chron.slice(0, 20) };
}
/** Коротко для /q/state. */
export function brief(id) {
  const cid = clanOf(id); if (!cid) return null;
  const c = C.clans[cid], t = now();
  return { id: cid, name: c.name, tag: c.tag, role: roleOf(c, id), n: size(c), treasury: c.treasury, ripe: ripe(c, id, t) ? 1 : 0, week: weekView(c, id, t) };
}
export function _state() { return C; }

// mp-server/quests.mjs — Джарвис 17.10 (квесты): серверный квестовый движок «Новых Земель».
// Проект и правила: /root/work/quests/ENGINE.md (каталог, события, проверки, прогресс, повторяемые, защита, награды, API);
// кланы — clans.mjs (CLANS.md); география и время — quests-geo.mjs. Заметки исполнителя — /root/work/quests/SERVER.md.
// Каталог quests-data/quests-v1.json (перечитывается сам; подменить без пересборки — <data>/quests-catalog.json),
// состояние <data>/quests.json (временный файл, fsync, переименование раз в 5 с; копия раз в час; нечитаемый — модуль
// выключен, мир работает), журнал <data>/quests-journal.jsonl (только дозапись), ключ подписи наград <data>/quests-key.txt.
// Доверие: T0 — со слов клиента (/q/report), T1 — сервер видит сам в неподписанных /kingdoms/* (поза, удары, поместье,
// десятина, письмо рыцарю) и проверяет правдоподобие, T2 — подписанные операции (/nl/act паром за CROWN, /clan/*).
// Награды: золото, сырьё своего материка, опыт питомца — клиент зачисляет по подписанному ответу /q/claim один раз на nonce
// (/q/ack); виртуальный CROWN — только за T2, сервер начисляет сам (nlQuestCrown) из пула «капли» с лимитами REDTEAM §5 п. 13.
// Выключатели: QUESTS_ENABLED=0 (модуль не грузится — server.mjs), QUEST_CROWN=1 (CROWN за T2-квесты; по умолчанию 0 — выключен
// до решения Алексея, ROADMAP M2: тогда CROWN-наград нет совсем, их нет и в каталоге, квесты только с CROWN-наградой не выдаются),
// QUEST_PETXP=1 (опыт питомца в наградах; по умолчанию 0 — питомцы продаются паками, REVIEW-1 M6),
// QUEST_CROWN_GRANT (грант Алексея в пул, по умолчанию 0), QUEST_REWARD_K (множитель золота и сырья), QUEST_HOUSE_K
// (доля времени стройки дома, раньше которой уровень не засчитывается; 0,25), QUEST_LETTERS=0 (рыцари не пишут письма-метки),
// off:true у квеста в каталоге.
// Раунд 2 (REVIEW-2 B1, TEST-2 С1/С2): QUEST_CLANS=0 — кланы выключены, квесты работают (клановые не выдаются, /clan/* — clans_off,
// в /q/state cl: 0 — клиент прячет вкладку); Сурмаг — только по серверной записи боя (smPose, smFighters); игроки — словарь без
// прототипа (P через Object.hasOwn); в ready — at (время готовности на сервере) и now: клиент сам снимает «⏳» по таймеру.
// Исправления раунда 1 (TEST-1.md, REVIEW-1.md; заметки — SERVER.md «Исправления раунда 1»): стадии остров/материк/Могильник —
// только по серии честных поз (stageTick), Сурмаг — только onSurmag из kgSurmag и только бившим с Кагуна, ключи и виды монстров —
// белый список, дом — по одному уровню при скачке, билет с опозданием, CROWN и опыт питомца выключены по умолчанию.
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import * as G from './quests-geo.mjs';
import * as CL from './clans.mjs';
import { rareTier } from './crown-econ.mjs';   // RANK-Q 17.12: редкость общего зверя от сида (та же, что у добычи)

const KNIGHTS = { isle: '9999000001', bor: '9999000002', niva: '9999000003', kryazh: '9999000004' };   // AG:14-21
const KNIGHT_NAME = { isle: 'Рыцарь-страж Острова', bor: 'Рыцарь-страж Лабии', niva: 'Рыцарь-страж Солярии', kryazh: 'Рыцарь-страж Понтоласа' };
const KNIGHT_ZONE = Object.fromEntries(Object.entries(KNIGHTS).map(([z, k]) => [k, z]));
const isAgentId = (id) => /^99990000\d\d$/.test(String(id));
const MARK = '⁣q:';            // невидимая метка в письме рыцаря: клиент подменяет «q:<id>:offer|done» текстом q.<id>.* на языке игрока
const MOB_RESP = { w: 200000, m: 600000, l: 600000, n: 600000 };   // как KG_MOB_RESP SRV:971
const SPEED_MAX = 45;               // ед./с вне окна парома (REVIEW X10)
const KILLS_PER_MIN = 8, TITHE_MAX = 2000, T0_PER_DAY = 20;
const POSE_MS = 900, GAP_MAX = 2.5; // поза — не чаще раза в 0,9 с; секунды зоны копятся при разрыве поз ≤ 2,5 с
const CROWN_DAY = 20, CROWN_LIFE = 50, CROWN_WORLD_DAY = 300, POOL_SHARE = 0.25, POOL_DAYS = 7;
const ARRIVE_MS = 5 * 60000, TITHE_ZONE_MS = 10 * 60000, LETTER_GAP = 20000, REFRESH_MS = 10000;
const DONE = new Set(['done', 'claimed']);
const PASSED = new Set(['done', 'claimed', 'skip']);
const HAS = ['companion', 'workers', 'boat', 'horse'];
// раунд 1: ключи общих монстров клиента — w<seed> (KW:10024, целое без знака), m/l/n<номер> (Мораки, Люмины, Нафты); прочее,
// в том числе 'surmag', в квесты не идёт (TEST-1 B2). Виды — как wKind (KW:4093); не из списка — 'other' (REVIEW-1 M4).
const KEY_RE = /^[wmln]\d{1,10}$/;
const KIND_RE = /^(wolf|alpha|ealpha|deer|skel|bskel|tguard|tking|tomb[1-4]\da?)$/;   // RANK-Q 17.12: + ealpha (элитный вожак)
// RANK-Q 17.12 (Дрон): квестовые предметы званий (цель t:'qi'). Шанс 1/ch бросает сервер каждому из бивших (питомец бьёт за хозяина),
// после QI_PITY промахов подряд предмет выпадает точно. Медведя и Морака пещеры сервер не видит — их присылает клиент (/q/kill, T0, с паузой).
const QI_PITY = 12, QI_GAP = { bear: 15000, cmorak: 6000 };
// стадии: зона засчитывается после STAGE_N честных поз подряд и STAGE_MS в ней; материк — ещё и билет с Острова (или ветеран
// с квадратом до квестов), иначе MAIN_MS на материке (TEST-1 M2, REVIEW-1 M3). Поздний билет принимается LATE_MS (REVIEW-1 m4).
const STAGE_N = 3, STAGE_MS = 10000, MAIN_MS = 120000, LATE_MS = 10 * 60000, KAGUN_MS = 120000;
const crownOn = () => env('QUEST_CROWN', '0') !== '0';
const petOn = () => env('QUEST_PETXP', '0') !== '0';
const clansWant = () => env('QUEST_CLANS', '1') !== '0';   // раунд 2: отдельный выключатель кланов (квесты работают без них)
// раунд 2 (TEST-2 С2): запись боя с Сурмагом. Урон sm в позе не подписан (M0), поэтому победу миру, квестам и кланам даёт только то,
// что сервер видел сам: серия поз у руин Кагуна (SM_R — как клиент шлёт урон, dark-lands.ts:383: ACTIVE_R + 200), правдоподобный
// урон каждого — ведро по времени между его позами у руин и потолку облика и гидр из позы (smCap), и зеркало жизней Сурмага по
// этому урону (как kgSurmag SRV:945: 24 000, +330/с) должно упасть ниже SM_KILL запаса; бившему — ≥ SM_SEC у руин и ≥ SM_DMG урона.
// Бой и добыча беты (kgSurmag) не меняются.
const SM_MAX = 20000, SM_REGEN = 0, SM_HIT = 400, SM_RESPAWN = 30 * 60000;   // KG_SM_MAX, KG_SM_REGEN, KG_SM_HIT_MAX, KG_SM_RESPAWN SRV:943   // Олег 20.11: 20 000 без пополнения
const SM_R = 850, SM_GAP = 2.5, SM_BUCKET = 3, SM_SEC = 30, SM_DMG = 240, SM_KILL = 0.25, SM_IDLE = 20 * 60000;
const SKIN_ATK = { 'commander-anim': 85, 'crown-guard-anim': 90, 'forest-warden-anim': 60, 'beregina-anim': 64, 'regent-anim': 70, 'witch-anim': 76, 'warrior-anim': 85, 'rider-anim': 85, 'king-anim': 85 };   // SKIN_STATS KW:846-856
// потолок в секунду: атака облика (без облика 70 — HERO_ATK KW:844) × гидры (heroAtk KW:4457) × оружие 100 ур. +100 % (KW:947-949)
// × умения до +50 % (sharp, berserk, rage, cavalry, onslaught — KW:953-981) × скорость +12 % ÷ 0,5 с (FIRE_INTERVAL KW:784)
// × защита Сурмага 300 с пробоем 25 % (dark-lands.ts:27, combatDmg KW:1038) × крит, двойной, вторая стрела 1,35 × питомец 1,5
const SM_K = 2 * 1.5 * 1.12 / 0.5 * (100 / (100 + 300 * 0.75)) * 1.35 * 1.5;
const SM = { hp: SM_MAX, at: 0, fid: 1, hurt: false, dead: 0 };   // зеркало жизней Сурмага по правдоподобному урону (только в памяти)
// Заход 2 (VERIFY-FINAL-1 С2, TEST-2 С3): поза /kingdoms/pos не подписана (M0) — её за другого подделает любой, кто знает id. Подписанный
// запрос (/q/*, /clan/* с initData) подделать нельзя. «В сети» — подписанный запрос не раньше SIG_MS (клиент шлёт /q/state раз в 60 с);
// «у руин по подписи» — точка лорда pos в подписанном /q/state ≤ SIG_NEAR от центра руин (у руин клиент шлёт её раз в 15 с, quests.ts nearTick).
const SIG_MS = 3 * 60000, SIG_NEAR = SM_R + 150, SIG_PING = SM_R + 100, SIG_HOLD = 20000;
const sig = new Map();   // эфемерно: id → { t, pt, near } — последний подписанный запрос, последний с точкой, последний с точкой у руин
const DKV = G.DARK ? [...G.DARK.map((x) => Math.round(x * 1e6) / 1e6), Math.round(Math.cos(SIG_PING / G.R) * 1e6) / 1e6] : null;   // клиенту: центр руин и cos радиуса пинга
function pdict(o) { const d = Object.create(null); if (o && typeof o === 'object') for (const k of Object.keys(o)) d[k] = o[k]; return d; }

let api = null, S = null, FILE = '', JFILE = '', KEY = '', dirty = false, soft = false, lastWrite = 0, lastCopy = -1, clansOn = false, badKeys = 0;
let CAT = { ver: '', list: [], byId: new Map(), rules: {}, titles: [], chains: [], pub: '{}', pubObj: {} }, catFile = '', catMt = -1;
const mem = new Map();              // эфемерно: id → { at, d, z, night, blood, kills, keyAt, vSent, ltAt, refAt, royalAt, sk, dn }
const MOBMAX = new Map();           // вид → { n, min, max } жизней (таблица, ENGINE §4): только в памяти и только виды из KIND_RE (REVIEW-1 M4)
const rateQ = new Map(), rateC = new Map();
const now = () => (api && api.now ? api.now() : Date.now());
function env(k, d) { const e = api && api.env; const v = e && e[k] !== undefined ? e[k] : process.env[k]; return v === undefined || v === '' ? d : String(v); }
const NL = () => { const n = api && api.nl; return (typeof n === 'function' ? n() : n) || null; };
const rule = (k, d) => { const v = CAT.rules ? CAT.rules[k] : undefined; return v === undefined || v === null ? d : v; };

// ═══════════════════════ ЗАПУСК, КАТАЛОГ, ХРАНЕНИЕ ═══════════════════════
export function initQuests(a) {
  api = a || {};
  S = null; dirty = false; soft = false; clansOn = false; mem.clear(); MOBMAX.clear();   // неудачный запуск оставляет модуль выключенным и ничего не пишет
  const dir = api.dataDir || '/data';
  FILE = dir + '/quests.json'; JFILE = dir + '/quests-journal.jsonl';
  const kf = dir + '/quests-key.txt';
  try { KEY = fs.readFileSync(kf, 'utf8').trim(); } catch (_) {}
  if (!KEY) { KEY = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(kf, KEY, { mode: 0o600 }); }
  loadCatalog(true);
  if (fs.existsSync(FILE)) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { throw new Error('файл испорчен: ' + FILE + ' (' + e.message + ') — квесты выключены, мир работает'); }
    if (!raw || typeof raw !== 'object' || !raw.players || typeof raw.players !== 'object') throw new Error('файл испорчен (нет players): ' + FILE);
    S = raw;
  } else S = { v: 1, created: now(), players: {} };
  S.players = pdict(S.players);   // раунд 2 (REVIEW-2 B1): игроки — словарь без прототипа, поиск только через Object.hasOwn (P)
  if (!S.world) S.world = { wins: 0, firstWin: null };
  if (S.world.mobMax) delete S.world.mobMax;   // раунд 1: таблица жизней — только в памяти (выдуманные виды раздували файл, REVIEW-1 M4)
  if (!S.pool || typeof S.pool !== 'object') S.pool = {};
  if (!S.pool.d) S.pool.d = {};
  baselineEstates();
  if (api.timers !== false) { const tmr = setTimeout(resyncEstates, 20000); if (tmr.unref) tmr.unref(); }   // Дрон 05.11 (замок=дом): пересчёт «дома» у уже стоящих поместий
  if (!clansWant()) console.log('[quests] кланы выключены (QUEST_CLANS=0): клановые задания не выдаются, /clan/* — clans_off');
  else try {
    CL.initClans({ dataDir: dir, now, timers: api.timers, isAdmin: api.isAdmin, nameOf, houseOf: (id) => houseLv(P(String(id))),
      crownTake, crownBurn, poolAdd, questEvent: clanEvent, clanDone, worldWin,
      // BRAIN-0 B-1 (07.12.2026): основание клана за золото — настоящее списание 5 000 🪙 с баланса лорда (ключ повтора clan_create:<id>:<op>)
      goldTake: (id, n, op) => { try { const ce = api.ce && api.ce(); if (!ce || !ce.on(String(id))) return { ok: false, error: 'nl_off' }; const r = ce.nlSpendR(String(id), n, 'clan', op); return r.ok ? r : { ok: false, error: r.err || 'no_crown', need: r.need }; } catch (_) { return { ok: false, error: 'nl_err' }; } },
      clanQuests: () => CAT.list.filter((q) => q.kind === 'clan' && q.repeat === 'weekly' && !q.off && /^clan_/.test(String(q.obj[0].t))) });
    clansOn = true;
  } catch (e) { clansOn = false; console.error('[quests] кланы не запущены:', e && e.message); }
  if (api.timers !== false) {
    setInterval(flush, 5000).unref();
    setInterval(() => { try { tick(); } catch (e) { console.error('[quests] tick', e && e.stack); } }, 60000).unref();
    setInterval(() => loadCatalog(false), 10000).unref();
    process.on('SIGTERM', () => { try { flush(); CL.flush(); } catch (_) {} });
  }
  dirty = true;
  console.log(`[quests] движок: ${CAT.list.length} квестов (версия ${CAT.ver}), игроков ${Object.keys(S.players).length}, кланы ${clansOn ? 'да' : 'нет'}, CROWN ${crownOn() ? 'включён' : 'выключен'}, опыт питомца ${petOn() ? 'включён' : 'выключен'}`);
  return true;
}

function loadCatalog(first) {
  const ext = env('QUESTS_CATALOG', '') || ((api.dataDir || '/data') + '/quests-catalog.json');
  const file = fs.existsSync(ext) ? ext : fileURLToPath(new URL('./quests-data/quests-v1.json', import.meta.url));
  let mt = -1; try { mt = fs.statSync(file).mtimeMs; } catch (_) {}
  if (!first && file === catFile && mt === catMt) return;
  catFile = file; catMt = mt;
  try {
    const text = fs.readFileSync(file, 'utf8'), c = JSON.parse(text);
    const list = Array.isArray(c) ? c : c && c.quests;
    if (!Array.isArray(list) || !list.length) throw new Error('нет квестов');
    const byId = new Map();
    for (const q of list) {
      if (!q || typeof q.id !== 'string' || !/^[a-z0-9_]{2,24}$/.test(q.id) || !Array.isArray(q.obj) || !q.obj.length) throw new Error('квест без id/obj: ' + JSON.stringify(q && q.id));
      if (byId.has(q.id)) throw new Error('повтор id ' + q.id);
      if (!q.repeat) q.repeat = 'once';
      byId.set(q.id, q);
    }
    for (const q of list) for (const a of (q.req && q.req.after) || []) if (!byId.has(a)) throw new Error(q.id + ': нет квеста ' + a);
    const ver = crypto.createHash('sha1').update(text).digest('hex').slice(0, 10);
    const rules = (c && c.rules) || {};
    const cOn = crownOn(), pOn = petOn();
    const pubObj = { v: ver + (cOn ? 'c' : '') + (pOn ? 'p' : ''), rules: { dailyPick: rules.dailyPick, weeklyPick: rules.weeklyPick, capRepeatCrownDay: rules.capRepeatCrownDay ?? rules.capRepeatGoldDay, capRepeatCrownWeek: rules.capRepeatCrownWeek ?? rules.capRepeatGoldWeek, rawOwn: rules.rawOwn, season: rules.season, crown: cOn ? 1 : 0, petXp: pOn ? 1 : 0 },
      chains: (c && c.chains) || [], titles: (c && c.titles) || [],
      // раунд 1: выключенные CROWN и опыт питомца в каталоге не показываются, квесты только с CROWN-наградой — тоже (REVIEW-1 M5, M6)
      quests: list.filter((q) => !q.off && (cOn || !crownOnly(q))).map((q) => {
        const o = {}; for (const k in q) if (k !== 'how' && k !== 'note' && k !== 'check') o[k] = q[k];
        if (o.rew) { const r = { ...o.rew }; if (r.gold !== undefined) { if (r.crownA === undefined) r.crownA = r.gold; delete r.gold; }   /* CE-NOGOLD2 */ if (!cOn) { delete r.crown; delete r.crownIf; delete r.crownRebate; } if (!pOn) delete r.petXp; o.rew = r; }
        return o;
      }) };
    CAT = { ver: pubObj.v, list, byId, rules, titles: pubObj.titles, chains: pubObj.chains, pubObj, pub: JSON.stringify(pubObj) };
    console.log(`[quests] каталог ${file}: ${list.length} квестов, версия ${ver}`);
  } catch (e) {
    if (first) throw new Error('каталог квестов не прочитан: ' + e.message);
    console.error('[quests] каталог не перечитан, действует прежний:', e.message);
  }
}

export function flush() {
  if (!S) return;
  // раунд 1: секунды зон (soft) не заставляют писать файл каждые 5 с — не чаще раза в минуту (REVIEW-1 m3)
  if (!dirty && !(soft && Date.now() - lastWrite >= 60000)) return;
  try {
    const tmp = FILE + '.tmp', data = JSON.stringify(S);
    const fd = fs.openSync(tmp, 'w'); try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, FILE); dirty = false; soft = false; lastWrite = Date.now();
    const h = new Date(now() + 3 * 3600000).getUTCHours();
    if (h !== lastCopy) { lastCopy = h; try { fs.copyFileSync(FILE, FILE + '.h' + String(h).padStart(2, '0')); } catch (_) {} }
  } catch (e) { console.error('[quests] запись', e && e.message); }
}
/** Записать сразу (тесты, остановка). */
export function flushNow() { dirty = true; flush(); CL.flush(); }
const LOUD = new Set(['done', 'claim', 'crown', 'cap', 'crown_err', 'surmag', 'surmag_deny', 'skip']);   // строки [quests] в логе контейнера (ENGINE §12)
function jlog(rec) {
  try { fs.appendFileSync(JFILE, JSON.stringify({ t: now(), ...rec }) + '\n'); } catch (_) {}
  if (LOUD.has(rec.ev) && api && api.timers !== false) console.log('[quests]', rec.ev, rec.id || '', rec.q || '', rec.ev === 'claim' ? `${rec.crownA}g ${rec.raw}r ${rec.petXp}xp${rec.crown ? ' crown ' + JSON.stringify(rec.crown) : ''}` : rec.ev === 'crown' ? rec.n : rec.ev === 'cap' ? rec.owe || '' : '');
}

// ═══════════════════════ ИГРОК ═══════════════════════
function P(id) {
  id = String(id);
  let p = Object.hasOwn(S.players, id) ? S.players[id] : null;   // раунд 2 (REVIEW-2 B1): «__proto__» и прочие — просто ключи словаря
  if (!p || typeof p !== 'object') { p = S.players[id] = { st: {}, flags: {}, titles: [], cap: {}, cls: [], v: 1, c: now() }; dirty = true; }
  if (!p.st) p.st = {}; if (!p.flags) p.flags = {}; if (!p.titles) p.titles = []; if (!p.cls) p.cls = [];
  return p;
}
function M(id) {
  let m = mem.get(id);
  if (!m) { m = { at: 0, d: null, z: null, night: false, blood: false, kills: [], keyAt: new Map(), vSent: -1, ltAt: 0, refAt: 0, royalAt: 0 }; mem.set(id, m); }
  return m;
}
function bump(p) { p.v = (p.v || 0) + 1; dirty = true; }
function kgP(id) { try { const w = api.kgLoad && api.kgLoad(); return (w && w.players && w.players[String(id)]) || null; } catch (_) { return null; } }
function nameOf(id) { const p = kgP(id); return (p && p.name) || ''; }
function kgEs(id) { const p = kgP(id); return (p && p.es) || null; }
function homeReg(id) { const es = kgEs(id); if (es && es.s && es.pd != null) { const r = G.regionOfPid(es.pd); if (G.MAIN.includes(r)) return r; } return ''; }
function est(p) { return p.est || (p.est = { sq: 0, prod: 0, hlOk: 0, hlSeen: 0, hlAt: 0 }); }
const houseLv = (p) => (p.est ? p.est.hlOk || 0 : 0);
/** Уровень дома для заданий: дом или замок короля (Дрон 04.11: выбравший замок вместо сруба не застревает). */
// Дрон 05.11 (замок=дом): замок короля и дом — одно и то же. Есть замок (kh) — это «дом» не ниже 1 ур. (корпус бесплатный), дальше по улучшениям замка (kl, как Дом 1…5); если есть и дом, берётся больший уровень.
const esHl = (es) => (es && es.s ? Math.max(0, Math.min(5, Math.max(Math.floor(Number(es.hl) || 0), es.kh ? Math.max(1, Math.floor(Number(es.kl) || 0)) : 0))) : 0);
/** Дрон 05.11 (замок=дом): onEstate зовётся только при смене поместья, а замок 0 ур. раньше «домом» не считался — пересчитываем всех один раз после старта. */
function resyncEstates() {
  try {
    const w = api.kgLoad && api.kgLoad(), ps = (w && w.players) || {}; let n = 0;
    for (const id in ps) { if (isAgentId(id)) continue; const es = ps[id] && ps[id].es; if (!es) continue; const before = (P(id).est || {}).hlOk || 0; onEstate(id, es); if (((P(id).est || {}).hlOk || 0) !== before) n++; }
    if (n) console.log('[quests] дом/замок пересчитан у поместий:', n);
  } catch (e) { console.error('[quests] resyncEstates', e && e.message); }
}
/** Поместья, стоявшие до квестов, признаём как есть (ветераны беты), новые — только по шагам. */
function baselineEstates() {
  let n = 0;
  try {
    const w = api.kgLoad && api.kgLoad(), ps = (w && w.players) || {};
    for (const id in ps) {
      if (isAgentId(id)) continue;
      const es = ps[id] && ps[id].es; if (!es) continue;
      const p = P(id); if (p.est) continue;
      const sq = !!(es.s && es.pd != null && G.MAIN.includes(G.regionOfPid(es.pd)));
      const hl = esHl(es);
      // seen — квадрат стоял при выкладке; свёрнутый (дом «в сумке», KW:2196) признаем при первом развороте (REVIEW-1 M2)
      p.est = { sq: sq ? 1 : 0, prod: sq && es.pk ? 1 : 0, hlOk: hl, hlSeen: hl, hlAt: now(), base: 1, seen: sq ? 1 : 0 }; n++;
    }
  } catch (e) { console.error('[quests] поместья', e && e.message); }
  if (n) console.log('[quests] поместий до квестов признано:', n);
}

// ═══════════════════════ ЦЕЛИ, ДОСТУПНОСТЬ, ПЕРИОДЫ ═══════════════════════
function needOf(o) {
  switch (o.t) {
    case 'zone': return Math.max(1, Number(o.sec) || 1);
    case 'quests': return Math.max(1, (o.ids || []).length);
    case 'clan': return o.op === 'give' ? Math.max(1, Number(o.n) || 1) : 1;
    default: return Math.max(1, Number(o.n) || 1);
  }
}
const needs = (q) => q.obj.map(needOf);
const kindOk = (list, kind) => (Array.isArray(list) ? list : [list]).some((k) => k === kind || (typeof k === 'string' && k.endsWith('*') && kind.startsWith(k.slice(0, -1))));
const isleOnly = (q) => (q.req && q.req.stage === 'isle') || q.obj.some((o) => (o.t === 'talk' && o.npc === 'knight:isle') || (o.t === 'client' && /^isle_/.test(String(o.ev || ''))));
function zoneIs(zname, z, p, id) {
  if (!z) return false;
  const s = String(zname || '');
  switch (s) {
    case 'isle': return z.isle;
    case 'main': return z.main && !z.isle;
    case 'tomb': return z.tomb;
    case 'kagun': return z.reg === 'kagun' && !z.tomb;
    case 'bor': case 'niva': case 'kryazh': return z.reg === s;
    case 'royal': return z.royal;
    case 'plot': return z.plot;
    case 'home': { const h = homeReg(id); return !!h && z.reg === h; }
    case 'any': return true;
    default: break;
  }
  if (s.startsWith('pier:')) {
    const w = s.slice(5);
    if (!z.pier) return false;
    if (w === 'any') return true;
    if (w === 'home') { const h = homeReg(id); return h ? z.pier === h : z.pier !== 'tomb'; }
    return z.pier === w;
  }
  return false;
}
function estOk(p, o) {
  const e = est(p);
  if (o.sq) return !!e.sq;
  if (o.prod) return !!e.prod;
  if (o.house) return (e.hlOk || 0) >= Number(o.house);
  return false;
}
function crownOf(id) { try { const nl = NL(); return nl && nl.nlCrownOf ? Number(nl.nlCrownOf(id)) || 0 : 0; } catch (_) { return 0; } }
/** Награда — только CROWN (wk_04): при выключенном CROWN такой квест не выдаётся (REVIEW-1 M5). */
function crownOnly(q) { const r = q.rew || {}; return !(Number(r.crownA) > 0) && !(Number(r.raw) > 0) && !r.title && !!(Number(r.crown) > 0 || r.crownIf || r.crownRebate); }
function reqOk(id, p, q) {
  if (q.off) return false;
  if (!crownOn() && crownOnly(q)) return false;
  const r = q.req || {};
  if (Array.isArray(r.ids) && !r.ids.includes(String(id))) return false;   // OILQ 12.11: квест только этим игрокам
  for (const a of r.after || []) { const s = p.st[a]; if (!s || !PASSED.has(s.s)) return false; }
  if (r.stage === 'isle' && (p.flags.main || !p.flags.isle)) return false;   // раунд 1: задания острова — только тому, кого видели на острове (ветерану на материке не пишет рыцарь Острова)
  if (r.stage === 'main' && !p.flags.main) return false;
  if (r.stage === 'tomb' && !p.flags.tomb) return false;
  if (r.house && houseLv(p) < Number(r.house)) return false;
  for (const h of r.has || []) if (!(p.flags.has && p.flags.has[h])) return false;
  if (!clansOn && (q.kind === 'clan' || r.clan || q.obj.some((o) => /^clan/.test(String(o.t))))) return false;   // раунд 2: QUEST_CLANS=0
  if (r.clan && !CL.clanOf(id)) return false;
  if (r.crownMin && crownOf(id) < Number(r.crownMin)) return false;
  return true;
}
function activate(id, p, q, per, t) {
  const s = p.st[q.id] = { s: 'act', p: q.obj.map(() => 0), t0: t };
  if (per) s.per = per;
  jlog({ ev: 'act', id, q: q.id, per: per || undefined });
  bump(p);
  evalState(id, p, q, s, t);
  if (s.s === 'act') letter(id, p, q, 'offer');
  return s;
}
/** Цели-состояния (поместье, мета, членство в клане) — пересчёт; прогресс только растёт. */
function evalState(id, p, q, s, t) {
  let ch = false;
  q.obj.forEach((o, i) => {
    let v = null;
    if (o.t === 'estate') v = estOk(p, o) ? 1 : 0;
    else if (o.t === 'quests') v = (o.ids || []).filter((x) => p.st[x] && DONE.has(p.st[x].s)).length;
    else if (o.t === 'clan' && o.op === 'member') v = clansOn && CL.clanOf(id) ? 1 : 0;
    if (v !== null && v > s.p[i]) { s.p[i] = v; ch = true; }
  });
  if (ch) bump(p);
  checkDone(id, p, q, s, t);
}
function checkDone(id, p, q, s, t) {
  if (s.s !== 'act') return false;
  const nd = needs(q);
  if (!s.p.every((v, i) => v >= nd[i])) return false;
  s.s = 'done'; s.t1 = t; bump(p);
  jlog({ ev: 'done', id, q: q.id, per: s.per || undefined, sec: Math.round((t - s.t0) / 1000) });
  if (s.t1 !== s.t0) letter(id, p, q, 'done');   // раунд 1: выполнено сразу при выдаче (ветеран с поместьем) — без письма (REVIEW-1 m5)
  return true;
}
/** Сдвинуть прогресс активных заданий: match(o,q,s,i) — подходит ли цель, amt — сколько прибавить; quiet — версия раз в 10 единиц. */
function progress(id, p, t, match, amt, after, quiet) {
  let any = false;
  for (const qid of Object.keys(p.st)) {
    const s = p.st[qid]; if (!s || s.s !== 'act') continue;
    const q = CAT.byId.get(qid); if (!q) continue;
    let ch = false, loud = false;
    q.obj.forEach((o, i) => {
      if (!match(o, q, s, i)) return;
      const need = needOf(o); if (s.p[i] >= need) return;
      const a = amt(o, q, s, i); if (!(a > 0)) return;
      const was = s.p[i]; s.p[i] = Math.min(need, was + a); ch = true;
      if (!quiet || Math.floor(was / 10) !== Math.floor(s.p[i] / 10) || s.p[i] >= need) loud = true;
      if (after) after(o, q, s, i);
    });
    if (ch) { any = true; if (loud) bump(p); else soft = true; checkDone(id, p, q, s, t); }
  }
  return any;
}
/** Доступность, «остров позади», ежедневные и еженедельные. */
function refresh(id, p, t) {
  rollPeriods(id, p, t);
  for (const q of CAT.list) {
    if (q.repeat !== 'once' || q.off) continue;
    const s = p.st[q.id];
    if (p.flags.main && isleOnly(q) && (!s || s.s === 'act')) {   // остров позади: его задания закрываются без награды (ветераны, ушедшие без отчёта)
      p.st[q.id] = { s: 'skip', p: q.obj.map(() => 0), t0: s ? s.t0 : t, t1: t, ...(s ? { w: 1 } : {}) }; jlog({ ev: 'skip', id, q: q.id }); bump(p); continue;   // w — было выдано (для позднего билета)
    }
    if (!s) { if (reqOk(id, p, q)) activate(id, p, q, '', t); }
    else if (s.s === 'act') evalState(id, p, q, s, t);
  }
}
function rollPeriods(id, p, t) {
  const dk = G.dayKey(t), wk = G.weekKey(t);
  for (const qid of Object.keys(p.st)) {
    const s = p.st[qid]; if (!s.per || s.per === dk || s.per === wk) continue;
    const q = CAT.byId.get(qid);
    if (s.s === 'done' && q && t < (s.t0 || 0) + (Number(q.minSec) || 0) * 1000) jlog({ ev: 'burn', id, q: qid, per: s.per, why: 'minSec' });   // раунд 2 (TEST-2 м3): авто-выдача не обходит minSec
    else if (s.s === 'done' && q) makeClaim(id, p, q, s, t, 'auto');   // выполнено, но не забрано — награда не сгорает, уходит в pending
    else if (s.s === 'act') jlog({ ev: 'burn', id, q: qid, per: s.per });
    delete p.st[qid]; dirty = true;
  }
  if (!p.day || p.day.k !== dk) { p.day = { k: dk, ids: [], prev: p.day ? p.day.ids : [] }; dirty = true; }
  if (!p.week || p.week.k !== wk) { p.week = { k: wk, ids: [], prev: p.week ? p.week.ids : [] }; dirty = true; }
  topUp(id, p, 'daily', p.day, Number(rule('dailyPick', 3)), dk, t);
  topUp(id, p, 'weekly', p.week, Number(rule('weeklyPick', 2)), wk, t);
}
/** Шаблоны периода: детерминированно hash(id, шаблон, период) среди доступных, без повтора вчерашних, если есть из чего. */
function topUp(id, p, kind, box, n, per, t) {
  if (box.ids.length >= n) return;
  const cand = CAT.list.filter((q) => q.kind === kind && q.repeat === kind && !box.ids.includes(q.id) && reqOk(id, p, q));
  if (!cand.length) return;
  const h = (q) => crypto.createHash('sha1').update(id + '|' + q.id + '|' + per).digest().readUInt32BE(0);
  cand.sort((a, b) => h(a) - h(b));
  const prev = box.prev || [];
  for (const q of cand.filter((x) => !prev.includes(x.id)).concat(cand.filter((x) => prev.includes(x.id)))) {
    if (box.ids.length >= n) break;
    box.ids.push(q.id); dirty = true;
    if (!p.st[q.id]) activate(id, p, q, per, t);
  }
}

// ═══════════════════════ СОБЫТИЯ СЕРВЕРА ═══════════════════════
/** Поза /kingdoms/pos (SRV:1458): зоны, ночь, секунды зон, прибытие рейса, причал клана. Возвращает версию, если она сдвинулась. */
export function onPose(id, d) {
  try {
    if (!S) return 0;
    id = String(id); if (isAgentId(id) || !d || d.y == null) return 0;
    const p = P(id), m = M(id), t = now();
    smPose(id, m, d, t);   // раунд 2 (TEST-2 С2): запись боя с Сурмагом — каждая поза (в бою клиент шлёт их раз в 0,25 с)
    if (t - m.at >= POSE_MS) poseTick(id, p, m, d, t);
    if (p.v !== m.vSent) { m.vSent = p.v; return p.v; }
    return 0;
  } catch (e) { console.error('[quests] onPose', e && e.stack); return 0; }
}
function poseTick(id, p, m, d, t) {
  const dir = G.norm([Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0]);
  const dt = m.at ? (t - m.at) / 1000 : 0;
  let ferry = false; try { const nl = NL(); ferry = !!(nl && nl.nlFerryOn && nl.nlFerryOn(id)); } catch (_) {}
  let fast = !!m.d && dt > 0 && !ferry && G.arc(dir, m.d) / Math.max(dt, 0.5) > SPEED_MAX;
  // раунд 2 (REVIEW-2 m3): поза сразу после сетевой паузы несёт пройденное за паузу — тогда скорость по позе до паузы
  if (fast && m.d2 && m.pdt >= 2 && G.arc(dir, m.d2) / Math.max(0.5, (t - m.at2) / 1000) <= SPEED_MAX) fast = false;
  m.d2 = m.d; m.at2 = m.at; m.pdt = dt;
  const z = G.zonesAt(dir, kgEs(id));
  m.at = t; m.d = dir; m.z = z; m.night = G.nightAt(dir, t); m.blood = m.night && G.bloodAt(dir, t);
  if (z.royal) m.royalAt = t;
  if (fast) { m.fast = (m.fast || 0) + 1; if (m.fast % 50 === 1) jlog({ ev: 'deny', id, why: 'speed' }); }
  const stage = stageTick(id, p, m, z, fast, t);
  if (stage) bump(p);
  if (stage || t - m.refAt > REFRESH_MS) { m.refAt = t; refresh(id, p, t); }
  houseCredit(id, p, t);
  const sec = !fast && dt > 0 && dt <= GAP_MAX ? dt : 0;
  if (sec > 0) progress(id, p, t, (o) => o.t === 'zone' && zoneIs(o.z, z, p, id) && (!o.notZ || !zoneIs(o.notZ, z, p, id)) && (!o.night || m.night) && (!o.blood || m.blood), () => sec, null, true);
  if (p.trip) {
    if (t - p.trip.at > ARRIVE_MS) { jlog({ ev: 'trip_lost', id, to: p.trip.to }); delete p.trip; dirty = true; }
    else if (!fast && arrived(p.trip.to, z)) arrive(id, p, p.trip, t);
  }
  if (clansOn && live(id, t)) CL.onPose(id, z.pier, t);   // заход 2: сбор у причала (clan_hold) и «был в игре» клана — только в сети по подписи
  flushLetter(id, p, m, t);
}
/** Стадии остров/материк/Могильник — необратимые флаги (раунд 1: TEST-1 M2, REVIEW-1 M3). Материк (закрывает задания острова)
 *  и Могильник — только по серии честных поз: поза не подписана (M0), одна поддельная или резкая поза (телепорт, сбой) флаг
 *  не ставит, чужие позы вперемешку с настоящими рвут серию. Материк: билет с Острова (T0 по подписи) или ветеран с квадратом
 *  до квестов — 10 с и 3 позы, иначе 2 мин на материке. Остров — первой честной позой. Заход 2 (TEST-2 С3): серия материка и Могильника
 *  идёт, только пока игрок в сети по подписи (live) — чужие позы, пока его клиента нет в игре, его не «высаживают». */
function stageTick(id, p, m, z, fast, t) {
  const sk = m.sk || (m.sk = {}), lv = live(id, t);
  for (const k of ['isle', 'main', 'tomb']) {
    if (!z[k] || fast || (!lv && k !== 'isle')) { delete sk[k]; continue; }
    const r = sk[k] || (sk[k] = { at: t, n: 0 }); r.n++;
  }
  const held = (k, ms, n = STAGE_N) => !!sk[k] && sk[k].n >= n && t - sk[k].at >= ms;
  let ch = false;
  // остров — первой честной позой: флаг только открывает c1_01 новичку (сразу «!» над рыцарем и карточка), ничего не закрывает
  if (!p.flags.isle && held('isle', 0, 1)) { p.flags.isle = t; ch = true; }
  if (!p.flags.tomb && held('tomb', STAGE_MS)) { p.flags.tomb = t; ch = true; }
  if (!p.flags.main && (held('main', MAIN_MS) || (held('main', STAGE_MS) && (p.flags.ticket || (p.est && p.est.base && p.est.sq))))) {
    p.flags.main = t; p.flags.mainReg = z.reg; ch = true;
    jlog({ ev: 'main', id, reg: z.reg, sec: Math.round((t - sk.main.at) / 1000), ticket: p.flags.ticket ? 1 : undefined });
  }
  return ch;
}
/** Поместье (SRV kgEstSet, после записи): квадрат на материке, переработка, дом — по одному уровню и не быстрее стройки. */
export function onEstate(id, es) {
  try {
    if (!S) return; id = String(id); if (isAgentId(id)) return;
    const p = P(id), e = est(p), t = now();
    const sq = !!(es && es.s && es.pd != null && G.MAIN.includes(G.regionOfPid(es.pd)));
    const hl = esHl(es);
    let ch = false;
    if (sq && !e.sq) { e.sq = 1; ch = true; jlog({ ev: 'square', id, pd: es.pd }); }
    if (sq && !e.hlAt) e.hlAt = t;
    if (sq && es.pk && !e.prod) { e.prod = 1; ch = true; }
    if (sq && e.base === 1 && !e.seen) {   // раунд 1: ветеран, у которого при выкладке квадрат был свёрнут, — дом из сумки признаём как есть (REVIEW-1 M2)
      e.seen = 1; dirty = true;
      if (hl > (e.hlOk || 0)) { jlog({ ev: 'house', id, hl, from: e.hlOk || 0, base: 1 }); e.hlOk = hl; e.hlAt = t; ch = true; }
    }
    if (hl !== e.hlSeen) {
      if (hl > (e.hlOk || 0) + 1) jlog({ ev: 'house_jump', id, from: e.hlOk || 0, to: hl });   // засчитается по одному уровню (houseCredit)
      e.hlSeen = hl; dirty = true;
    }
    if (houseCredit(id, p, t)) ch = true;
    if (ch) { bump(p); refresh(id, p, t); }
  } catch (err) { console.error('[quests] onEstate', err && err.message); }
}
const houseMs = (hl) => (G.HOUSE_MIN[hl - 1] || 0) * Math.max(0, Math.min(1, Number(env('QUEST_HOUSE_K', '0.25')) || 0));
/** Следующий уровень дома: виден не ниже его и прошла доля времени стройки. Скачок на 2+ — по одному уровню с теми же паузами (REVIEW-1 M2). */
function houseCredit(id, p, t) {
  const e = p.est; if (!e || !e.sq) return false;
  const next = (e.hlOk || 0) + 1;
  if (next > 5 || (e.hlSeen || 0) < next || t - (e.hlAt || t) < houseMs(next)) return false;
  e.hlOk = next; e.hlAt = t; dirty = true; jlog({ ev: 'house', id, hl: next });
  bump(p); refresh(id, p, t);
  return true;
}
/** Десятина Королю (SRV kgTaxPay, ветка tx.k): засчитывается, если лорд был у месторождения в последние 10 минут. */
export function onTithe(id, k) {
  try {
    if (!S || !k || typeof k !== 'object') return; id = String(id);
    let n = 0; for (const r of ['wood', 'ore', 'food']) n += Math.min(1e6, Math.max(0, Math.floor(Number(k[r]) || 0)));
    n = Math.min(n, TITHE_MAX); if (!(n > 0)) return;
    const p = P(id), m = M(id), t = now();
    if (!(m.royalAt && t - m.royalAt <= TITHE_ZONE_MS)) { m.titheOff = (m.titheOff || 0) + 1; if (m.titheOff % 20 === 1) jlog({ ev: 'deny', id, why: 'tithe_zone', n }); return; }
    progress(id, p, t, (o) => o.t === 'tithe', () => n);
  } catch (e) { console.error('[quests] onTithe', e && e.message); }
}
function mobKind(key, kind) {
  const c = key[0];
  if (c === 'm') return 'morak'; if (c === 'l') return 'lumin'; if (c === 'n') return 'nafta';
  const k = String(kind || '').toLowerCase();
  return KIND_RE.test(k) ? k : 'other';   // раунд 1: белый список видов (REVIEW-1 M4)
}
/** Смерть общего монстра (SRV kgMobHits, m.who): засчитывается каждому из бивших. Ключ — только формата клиента (KEY_RE):
 *  'surmag' и прочие выдуманные ключи не засчитываются (TEST-1 B2) — Сурмаг приходит только через onSurmag. */
export function onKill(who, key, kind, max, f) {
  try {
    if (!S || !Array.isArray(who) || !who.length) return;
    key = String(key || '');
    if (!KEY_RE.test(key)) { badKeys++; if (badKeys % 50 === 1) jlog({ ev: 'deny', why: 'mob_key', key: key.slice(0, 16), n: badKeys }); return; }
    const t = now(), kd = mobKind(key, kind);
    const ids = [...new Set(who.slice(0, 50).map(String))].filter((x) => !isAgentId(x) && (!api.isAllowed || api.isAllowed(x)));
    if (!ids.length) return;
    if (kd !== 'other') {   // таблица жизней (сверка max — ENGINE §4): в памяти, ключей не больше белого списка
      const mx = Math.round(Number(max) || 0), r = MOBMAX.get(kd) || { n: 0, min: mx, max: mx };
      r.n++; r.min = Math.min(r.min, mx); r.max = Math.max(r.max, mx); MOBMAX.set(kd, r);
    }
    const ok = ids.filter((id) => creditKill(id, key, kd, t));   // прошедшие проверки (тело, частота) — и для кланов
    const tombKind = /^(tomb|tguard|tking)/.test(kd);
    if (clansOn) CL.onKill(ok.filter((id) => live(id, t) && (!tombKind || (M(id).z && M(id).z.tomb))), kd, key, t);   // заход 2: клану — только бившие в сети по подписи
  } catch (e) { console.error('[quests] onKill', e && e.stack); }
}
/** Потолок правдоподобного урона по Сурмагу в секунду по позе: облик (m) и гидры (g.hy) — то, что видит сервер (раунд 2, TEST-2 С2).
 *  Уровни оружия и облика хранит клиент — берём наибольшие (SM_K); до подписи поз (M0) облик и гидры тоже со слов клиента. */
export function smCap(d) {
  const g = d && d.g && typeof d.g === 'object' ? d.g : {}, mk = String((d && d.m) || '');
  const atk = Object.hasOwn(SKIN_ATK, mk) ? SKIN_ATK[mk] : 70, hy = Math.max(0, Math.min(100, Math.floor(Number(g.hy) || 0)));
  return atk * (1 + hy / 100) * SM_K;
}
function smHeal(t) {
  if (SM.dead && t >= SM.dead) { SM.dead = 0; SM.hp = SM_MAX; SM.at = t; }
  if (SM.at && t > SM.at) SM.hp = Math.min(SM_MAX, SM.hp + SM_REGEN * (t - SM.at) / 1000);
  SM.at = t;
  if (SM.hurt && SM.hp >= SM_MAX) { SM.hurt = false; SM.fid++; }   // отлечился полностью — новый бой (как kgSm.dmg.clear SRV:952)
}
/** Каждая поза на шаре: у руин ли игрок (серия поз с разрывом ≤ SM_GAP), ведро урона по времени и потолку, зеркало жизней. */
function smPose(id, m, d, t) {
  if (!G.DARK) return;
  const dir = G.norm([Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0]);
  let r = m.sf;
  if (G.arc(dir, G.DARK) > SM_R) { if (r && !sigHere(id, t)) r.at = 0; return; }   // не у руин: серия прервана, урон этой позы не засчитывается; заход 2 (VERIFY-FINAL-1 M0): у бойца, который по подписи у руин (≤ 20 с), чужая поза вдали серию не рвёт
  if (!r || r.fid !== SM.fid || t - (r.last || 0) > SM_IDLE) r = m.sf = { fid: SM.fid, sec: 0, dmg: 0, raw: 0, bud: 0, at: 0, last: 0 };
  const dt = r.at ? (t - r.at) / 1000 : 0, cap = smCap(d);
  if (dt > 0 && dt <= SM_GAP) r.sec += dt;
  if (dt > 0) r.bud = Math.min(cap * SM_BUCKET, r.bud + cap * Math.min(dt, SM_GAP));
  r.at = t; r.last = t;
  smHeal(t);
  const v = Math.max(0, Math.min(SM_HIT, Number(d.sm) || 0));   // как kgSurmag: не больше 400 за позу
  if (!(v > 0) || SM.dead) return;
  const c = Math.min(v, r.bud);
  r.bud -= c; r.dmg += c; r.raw += v;
  if (c > 0) { SM.hp -= c; SM.hurt = true; }
}
/** Бившие по записи боя: ≥ SM_SEC у руин, ≥ SM_DMG правдоподобного урона, последняя поза у руин — не дальше KAGUN_MS до смерти. */
function smFighters(ids, t) {
  return ids.filter((x) => { const m = mem.get(x), r = m && m.sf; return !!(r && r.fid === SM.fid && r.sec >= SM_SEC && r.dmg >= SM_DMG && t - r.last <= KAGUN_MS); });
}
/** Смерть Сурмага (SRV kgSurmag: его жизни считает сервер, kgSm.who — бившие). Раунд 2 (TEST-2 С2): засчитывается — счётчику мира,
 *  квестам и кланам — только по записи боя: зеркало жизней по правдоподобному урону упало ниже SM_KILL запаса, бившие — smFighters.
 *  Неподписанный sm из поз сам по себе победы не даёт; бой и добыча беты не меняются. Заход 2 (VERIFY-FINAL-1 С2): боец — ещё и по подписи
 *  (smSigned): подписанный запрос ≤ 3 мин и подписанная точка у руин ≤ 2 мин до смерти; позы за чужие id без их клиента у руин — не бой. */
export function onSurmag(who) {
  try {
    if (!S || !Array.isArray(who) || !who.length) return;
    const t = now();
    smHeal(t);
    const all = [...new Set(who.slice(0, 200).map(String))].filter((x) => !isAgentId(x) && (!api.isAllowed || api.isAllowed(x)));
    const real = !SM.dead && SM.hp <= SM_MAX * SM_KILL, rec = real ? smFighters(all, t) : [], ids = rec.filter((x) => smSigned(x, t));
    const hp = Math.round(SM.hp), sum = (k) => Math.round(all.reduce((s, x) => { const m = mem.get(x), r = m && m.sf; return s + (r && r.fid === SM.fid ? r[k] : 0); }, 0));
    const dmg = sum('dmg'), raw = sum('raw');   // заход 2 (VERIFY-FINAL-1 м-3): raw — заявленный урон из поз; у честного боя raw ≫ dmg — потолок SM_K отстал от оружия беты
    for (const x of all) { const m = mem.get(x); if (m) delete m.sf; }
    SM.hp = SM_MAX; SM.hurt = false; SM.fid++; SM.dead = t + SM_RESPAWN; SM.at = t;   // Сурмаг мёртв 30 мин и у сервера (KG_SM_RESPAWN)
    if (!ids.length) { jlog({ ev: 'surmag_deny', why: !real ? 'hp' : rec.length ? 'unsigned' : 'no_fighters', hp, dmg, raw, n: all.length, ...(rec.length ? { rec: rec.length } : {}) }); return; }
    S.world.wins = (S.world.wins || 0) + 1; dirty = true;
    jlog({ ev: 'surmag', ids, n: S.world.wins, hp, dmg, raw, far: all.length - rec.length || undefined, nosig: rec.length - ids.length || undefined });
    for (const id of ids) creditKill(id, 'surmag', 'surmag', t);
    if (clansOn) CL.onRaid(ids, t);
  } catch (e) { console.error('[quests] onSurmag', e && e.stack); }
}
/** Отказ в засчёте убийства: в журнал — 1 из 50 на игрока (раунд 1: REVIEW-1 M4 — журнал не растёт от потока поддельных смертей). */
function denyKill(m, id, why, key) { m.dn = (m.dn || 0) + 1; if (m.dn % 50 === 1) jlog({ ev: 'deny', id, why, key, n: m.dn }); }
function creditKill(id, key, kind, t) {
  const p = P(id), m = M(id);
  if (kind !== 'surmag') {
    const last = m.keyAt.get(key) || 0;
    if (last && t - last < (MOB_RESP[key[0]] || 60000)) { denyKill(m, id, 'same_key', key); return false; }   // одно тело — раз в период возрождения
    m.kills = m.kills.filter((x) => t - x < 60000);
    if (m.kills.length >= KILLS_PER_MIN) { denyKill(m, id, 'kill_rate', key); return false; }
    m.kills.push(t); m.keyAt.set(key, t);
  }
  progress(id, p, t, (o, q, s, i) => {
    if (o.t !== 'kill' || !kindOk(o.k, kind)) return false;
    if (o.night && !m.night) return false;
    if (o.blood && !m.blood) return false;
    if (o.zone && !zoneIs(o.zone, m.z, p, id)) return false;
    if (o.distinct || o.withinSec) {   // разные тела за окно (h_05: три разных Стража за 7 суток)
      const x = s.x || (s.x = {}), win = Number(o.withinSec) || 0;
      const L = (x['k' + i] || []).filter((e) => !win || t - e[1] <= win * 1000);
      if (o.distinct && L.some((e) => e[0] === key)) { x['k' + i] = L; return false; }
      L.push([key, t]); x['k' + i] = L.slice(-50);
      const cnt = o.distinct ? new Set(L.map((e) => e[0])).size : L.length;
      s.p[i] = Math.max(0, Math.min(needOf(o), cnt) - 1);   // progress() прибавит 1
    }
    return true;
  }, () => 1);
  const tier = key[0] === 'w' && /^(wolf|deer|alpha|ealpha)$/.test(kind) ? rareTier(Number(key.slice(1))) : 0;   // RANK-Q 17.12
  qiCredit(id, p, m, kind, tier, t);
  return true;
}
/** RANK-Q 17.12: бросок квестового предмета звания за убийство (kind, редкость tier 0…3). */
function qiCredit(id, p, m, kind, tier, t) {
  progress(id, p, t, (o) => o.t === 'qi' && kindOk(o.k, kind) && tier >= (Number(o.rmin) || 0), (o, q, s, i) => {
    const x = s.x || (s.x = {}), mk = 'm' + i, miss = Number(x[mk]) || 0, ch = Math.max(1, Number(o.ch) || 1);
    dirty = true;
    if (miss >= QI_PITY || Math.random() * ch < 1) { x[mk] = 0; jlog({ ev: 'qi', id, q: q.id, it: o.it, kind, tier, n: (s.p[i] || 0) + 1, pity: miss >= QI_PITY ? 1 : undefined }); return 1; }
    x[mk] = miss + 1; return 0;
  });
}
/** RANK-Q 17.12: /q/kill — убийство, которого сервер сам не видит (медведь с редкостью rt, Морак 3-го этажа пещеры). Со слов клиента (T0):
 *  не чаще QI_GAP на вид и общего KILLS_PER_MIN; засчитывается только в цели qi. */
function qKill(id, d, t) {
  const k = String(d.k || ''); if (!Object.hasOwn(QI_GAP, k)) return { ok: false, error: 'bad_kind' };
  const p = P(id), m = M(id), last = (m.qk || (m.qk = {}))[k] || 0;
  if (t - last < QI_GAP[k]) { denyKill(m, id, 'qk_gap', k); return { ok: true, n: 0 }; }
  m.kills = m.kills.filter((x) => t - x < 60000);
  if (m.kills.length >= KILLS_PER_MIN) { denyKill(m, id, 'kill_rate', k); return { ok: true, n: 0 }; }
  m.kills.push(t); m.qk[k] = t;
  refresh(id, p, t);
  qiCredit(id, p, m, k, Math.max(0, Math.min(3, Math.floor(Number(d.rt) || 0))), t);
  return { ok: true, n: 1 };
}
/** Письмо рыцарю (SRV kgChat → agentChat): talk knight:isle / knight:home (рыцарь своего материка, того, где стоишь, или материка
 *  высадки). Писать можно издалека — из окна разговора, карточки письма или журнала («✉️ Написать рыцарю», раунд 1: TEST-1 B1, M3). */
export function onTalk(from, to) {
  try {
    if (!S) return; from = String(from); to = String(to);
    const kz = KNIGHT_ZONE[to]; if (!kz || isAgentId(from)) return;
    const p = P(from), m = M(from), t = now();
    refresh(from, p, t);
    const here = m.z ? m.z.reg : '', home = homeReg(from), land = p.flags.mainReg || '';
    progress(from, p, t, (o) => o.t === 'talk' && ((o.npc === 'knight:isle' && kz === 'isle') || (o.npc === 'knight:home' && kz !== 'isle' && (kz === home || kz === here || kz === land))), () => 1);
  } catch (e) { console.error('[quests] onTalk', e && e.message); }
}
/** События «Новых Земель» (ctx.qev в nlInit): ferry, ferry_go — рейс ладьи; crown_spend — трата CROWN (пул «капли»). */
export function onEvent(id, ev) {
  try {
    if (!S || !ev || typeof ev !== 'object') return;
    id = String(id); const t = now();
    const p = P(id);
    if (ev.t === 'crown_spend') {   // NL chargeCrown: 25% — в пул «капли»; цель crown_spend (T2 — списал сервер)
      const n = Math.floor(Number(ev.n)); if (!(n > 0)) return;
      poolAdd(n * POOL_SHARE, 'spend');
      progress(id, p, t, (o) => o.t === 'crown_spend' && (!o.on || o.on === ev.on), () => n);
      return;
    }
    if (ev.t === 'ferry') {
      const trip = { k: String(ev.key || '').slice(0, 64), f: String(ev.from || ''), to: String(ev.to || ''), pay: ev.pay === 'crown' ? 'crown' : 'crownA', c: Math.max(0, Math.floor(Number(ev.crown) || 0)), at: t };
      p.trip = trip; dirty = true;
      if (trip.pay === 'crown' && trip.c > 0) { const wk = G.weekKey(t); if (!p.fc || p.fc.k !== wk) p.fc = { k: wk, n: 0 }; p.fc.n += trip.c; }
      jlog({ ev: 'ferry', id, from: trip.f, to: trip.to, pay: trip.pay, crown: trip.c, key: trip.k });
      progress(id, p, t, (o) => o.t === 'ferry' && o.arrive === false && (o.to === 'any' || !o.to || o.to === trip.to) && (!o.pay || o.pay === 'any' || o.pay === trip.pay), () => 1);
    } else if (ev.t === 'ferry_go') {
      if (p.trip && p.trip.k === String(ev.key || '')) { p.trip.at = t; p.trip.go = 1; dirty = true; }
    }
  } catch (e) { console.error('[quests] onEvent', e && e.message); }
}
const arrived = (to, z) => (to === 'tomb' ? z.tomb : (z.reg === to && !z.tomb && !z.isle));
function arrive(id, p, trip, t) {
  delete p.trip; dirty = true;
  jlog({ ev: 'arrive', id, to: trip.to, pay: trip.pay, key: trip.k });
  progress(id, p, t, (o, q, s) => o.t === 'ferry' && o.arrive !== false && (o.to === 'any' || !o.to || o.to === trip.to) && (!o.pay || o.pay === 'any' || o.pay === trip.pay) && !(s.x && s.x.keys && s.x.keys.includes(trip.k)),
    () => 1, (o, q, s) => { const x = s.x || (s.x = {}); (x.keys || (x.keys = [])).push(trip.k); if (x.keys.length > 20) x.keys.shift(); if (trip.pay === 'crown' && trip.c > 0) x.pay = 'crown'; else if (!x.pay) x.pay = trip.pay === 'crown' ? 'free' : trip.pay; });   // раунд 2 (REVIEW-2 m7): рейс за CROWN без списания — не «crown»
  if (clansOn) CL.onFerryArrive(id, t);
}
// события кланов (clans.mjs)
function clanEvent(id, ev) {
  id = String(id); const p = P(id), t = now();
  if (!ev || ev.t !== 'clan') return;
  if (ev.op === 'member') refresh(id, p, t);
  else if (ev.op === 'give') {
    const n = Math.max(0, Math.floor(Number(ev.n) || 0));
    progress(id, p, t, (o) => (o.t === 'clan' && o.op === 'give') || (o.t === 'crown_spend' && (!o.on || o.on === 'clan')), () => n);
  }
}
function clanDone(ids, qid, per, t) {
  const q = CAT.byId.get(qid); if (!q) return;
  for (const id0 of ids) {
    const id = String(id0), p = P(id), s = p.st[qid];
    if (s && s.per === per) continue;
    if (s && s.s === 'done') makeClaim(id, p, q, s, t, 'auto');   // раунд 1: прошлая неделя не забрана — в pending, а не затирается (REVIEW-1 m9)
    p.st[qid] = { s: 'done', p: needs(q), t0: t - (Number(q.minSec) || 0) * 1000, t1: t, per };
    jlog({ ev: 'done', id, q: qid, per, clan: 1 }); bump(p);
  }
  flush();   // раунд 1: недельное клана — сразу на диск, раньше clans.json (REVIEW-1 m2)
}
function worldWin(cid, name) { if (!S.world.firstWin) { S.world.firstWin = { cid, name, at: now() }; dirty = true; } }

// ═══════════════════════ НАГРАДЫ ═══════════════════════
function sign(id, qid, per, nonce, grant) { return crypto.createHmac('sha256', KEY).update([id, qid, per || '', nonce, JSON.stringify(grant)].join('|')).digest('hex'); }
function capBox(p, t) {
  const dk = G.dayKey(t), wk = G.weekKey(t), c = p.cap || (p.cap = {});
  if (!c.d || c.d.k !== dk) c.d = { k: dk, crownA: 0, crown: 0 };
  if (!c.w || c.w.k !== wk) c.w = { k: wk, crownA: 0 };
  for (const b of [c.d, c.w]) if (b.gold !== undefined) { b.crownA = (b.crownA || 0) + b.gold; delete b.gold; }   // CE-NOGOLD2
  if (!c.life) c.life = { crown: 0 };
  return c;
}
const capDay = () => Number(rule('capRepeatCrownDay', rule('capRepeatGoldDay', 1500))), capWeek = () => Number(rule('capRepeatCrownWeek', rule('capRepeatGoldWeek', 8000)));
function capRoom(p, t) { const c = capBox(p, t); return Math.max(0, Math.min(capDay() - c.d.crownA, capWeek() - c.w.crownA)); }
function rewardK() { const k = Number(rule('rewardK', 1)) * Number(env('QUEST_REWARD_K', '1')); return Number.isFinite(k) && k >= 0 && k <= 10 ? k : 1; }
function rawKind(id) {
  const own = rule('rawOwn', { bor: 'wood', niva: 'food', kryazh: 'ore' }), z = M(id).z;
  const reg = homeReg(id) || (z && G.MAIN.includes(z.reg) ? z.reg : '');
  return own[reg] || 'wood';
}
const legacyGrant = (g) => { if (!g || (g.gold === undefined && g.ceGold === undefined)) return g; const o = { ...g }; if (o.gold !== undefined) { o.crownA = o.crownA ?? o.gold; delete o.gold; } if (o.ceGold !== undefined) { o.ceCrown = o.ceCrown ?? o.ceGold; delete o.ceGold; } return o; };   // CE-NOGOLD2: невыданные награды со старыми ключами
const grantView = (c) => ({ q: c.q, per: c.per, grant: legacyGrant(c.g), nonce: c.n, sig: c.sig, ...(c.cr && c.cr.want ? { crown: c.cr } : {}) });
function makeClaim(id, p, q, s, t, op) {
  const r = q.rew || {}, K = rewardK();
  let crownA = Math.max(0, Math.round((Number(r.crownA) || 0) * K));
  const raw = Math.max(0, Math.round((Number(r.raw) || 0) * K)), petXp = petOn() ? Math.max(0, Math.floor(Number(r.petXp) || 0)) : 0;   // раунд 1: опыт питомца — только при QUEST_PETXP=1 (REVIEW-1 M6)
  const trust = String(q.trust || '');
  if (/T0/.test(trust) && !/T[12]/.test(trust)) crownA = Math.min(crownA, Number(rule('capT0CrownPerQuest', rule('capT0GoldPerQuest', 500))));
  if (q.repeat !== 'once' && crownA > 0) {   // потолок повторяемых (с клановыми): остаток не сгорает — «долг», выдаётся в следующие сутки
    const room = capRoom(p, t), c = capBox(p, t);
    if (crownA > room) { p.owe = (p.owe || 0) + (crownA - room); jlog({ ev: 'cap', id, q: q.id, owe: crownA - room }); crownA = room; }
    c.d.crownA += crownA; c.w.crownA += crownA;
  }
  const grant = { crownA, raw: raw ? { [rawKind(id)]: raw } : {}, petXp, title: r.title || null };
  { const ce = api && api.ce && api.ce(); if (ce && grant.crownA > 0 && ce.questCrown(id, grant.crownA, q.id + '|' + (s.per || '1') + '|' + t, q.trust)) { grant.ceCrown = grant.crownA; grant.crownA = 0; } }   // CE-CROWN: золото квеста — в CROWN на сервере
  if (grant.title && !p.titles.includes(grant.title)) p.titles.push(grant.title);
  const cr = payCrown(id, p, crownWant(id, p, q, s), 'q|' + id + '|' + q.id + '|' + (s.per || '1'), q.id, t);
  const nonce = crypto.randomBytes(9).toString('base64url');
  const c = { n: nonce, q: q.id, per: s.per || '', g: grant, sig: sign(id, q.id, s.per, nonce, grant), at: t, ack: 0, cr, op: String(op || '').slice(0, 64) };
  pushCl(p, c);
  s.s = 'claimed'; s.n = nonce; s.t2 = t;
  bump(p);
  jlog({ ev: 'claim', id, q: q.id, per: s.per || undefined, n: nonce, crownA, raw, petXp, title: grant.title || undefined, crown: cr.want ? cr : undefined, op: c.op || undefined });
  return c;
}
/** Долг по потолку повторяемых — частью, сколько влезает в сегодняшний и недельный потолок. */
function payOwe(id, p, t) {
  if (!(p.owe > 0)) return null;
  const room = capRoom(p, t); if (room <= 0) return null;
  const crownA = Math.min(p.owe, room), c0 = capBox(p, t);
  p.owe -= crownA; c0.d.crownA += crownA; c0.w.crownA += crownA;
  const grant = { crownA, raw: {}, petXp: 0, title: null }, per = G.dayKey(t), nonce = crypto.randomBytes(9).toString('base64url');
  { const ce = api && api.ce && api.ce(); if (ce && grant.crownA > 0 && ce.questCrown(id, grant.crownA, '_owe|' + per + '|' + t, 'T1')) { grant.ceCrown = grant.crownA; grant.crownA = 0; } }   // CE-CROWN
  const c = { n: nonce, q: '_owe', per, g: grant, sig: sign(id, '_owe', per, nonce, grant), at: t, ack: 0 };
  pushCl(p, c);
  bump(p); jlog({ ev: 'owe', id, crownA, left: p.owe, n: nonce });
  return c;
}
/** Не больше 60 записей наград: сначала уходят подтверждённые клиентом (раунд 1: REVIEW-1 m9 — невыданное не теряется). */
function pushCl(p, c) {
  p.cls.push(c);
  while (p.cls.length > 60) { const i = p.cls.findIndex((x) => x.ack); p.cls.splice(i >= 0 ? i : 0, 1); }
}

// ── виртуальный CROWN: только T2, из пула «капли», лимиты (REDTEAM §5 п. 13, ENGINE §8) ──
function crownWant(id, p, q, s) {
  if (!crownOn()) return 0;                                           // раунд 1: выключено по умолчанию — ни выплаты, ни очереди (REVIEW-1 M5)
  if (q.kind === 'daily' || q.repeat === 'daily') return 0;          // ежедневные — никогда
  if (!/T2/.test(String(q.trust || ''))) return 0;                    // только за серверно проверяемое
  const r = q.rew || {}; let n = 0;
  if (Number(r.crown) > 0) n += Number(r.crown);
  if (r.crownIf && s.x && s.x.pay === r.crownIf.pay) n += Number(r.crownIf.n) || 0;
  if (r.crownRebate) { const spent = p.fc && p.fc.k === s.per ? p.fc.n : 0; n += Math.min(Number(r.crownRebate.max) || 0, Math.floor((Number(r.crownRebate.share) || 0) * spent)); }
  return Math.max(0, Math.floor(n));
}
function poolDay(dk) { return S.pool.d[dk] || (S.pool.d[dk] = { a: 0, p: 0, w: 0 }); }
function poolWin(t) { let a = 0, pd = 0; for (let i = 0; i < POOL_DAYS; i++) { const d = S.pool.d[G.dayKey(t - i * 86400000)]; if (d) { a += d.a; pd += d.p; } } return Math.max(0, a - pd); }
function grantLeft() { const g = Math.max(0, Math.floor(Number(env('QUEST_CROWN_GRANT', '0')) || 0)); return Math.max(0, g - (S.pool.grantUsed || 0)); }
function poolAvail(t) { return Math.floor(poolWin(t) + grantLeft()); }
function poolTake(n, t) { const d = poolDay(G.dayKey(t)), drip = Math.min(n, poolWin(t)); d.p += drip; d.w += n; S.pool.grantUsed = (S.pool.grantUsed || 0) + (n - drip); dirty = true; }
/** Пополнить пул «капли» (25% трат CROWN игроков, половина трат казны кланов). */
export function poolAdd(n, why) { n = Number(n); if (!S || !(n > 0)) return; poolDay(G.dayKey(now())).a += n; dirty = true; jlog({ ev: 'pool', n, why: String(why || '') }); }
function payCrown(id, p, want, op, qid, t) {
  const out = { want, paid: 0, queued: 0, cut: 0 };
  if (!(want > 0)) return out;
  if (api.isAdmin && api.isAdmin(id)) { out.cut = want; out.why = 'dev'; return out; }   // разработчики CROWN из квестов не получают
  const c = capBox(p, t), n = Math.min(want, Math.max(0, CROWN_LIFE - c.life.crown));
  out.cut = want - n; if (out.cut) out.why = 'life';
  if (n <= 0) return out;
  c.life.crown += n;   // резерв под очередь: больше 50 за всё время не будет
  (p.cq || (p.cq = [])).push({ op, n, q: qid, at: t, k: 0 });
  out.paid = drainCrown(id, p, t);
  out.queued = (p.cq || []).reduce((s, x) => s + x.n, 0);
  return out;
}
function drainCrown(id, p, t) {
  let paid = 0;
  if (!p.cq || !p.cq.length || !crownOn()) return paid;
  const nl = NL(); if (!nl || !nl.nlQuestCrown) return paid;
  while (p.cq.length) {
    const it = p.cq[0], c = capBox(p, t), dk = G.dayKey(t);
    const room = Math.min(CROWN_DAY - c.d.crown, CROWN_WORLD_DAY - poolDay(dk).w, poolAvail(t));
    if (room <= 0) break;
    const n = Math.min(it.n, room), op = it.op + '#' + it.k;
    let r; try { r = nl.nlQuestCrown(id, n, op); } catch (e) { r = { ok: false, error: e && e.message }; }
    if (!r || !r.ok) { jlog({ ev: 'crown_err', id, op, err: r && r.error }); break; }
    poolTake(n, t); c.d.crown += n; it.k++; it.n -= n; paid += n;
    jlog({ ev: 'crown', id, q: it.q, n, op, dup: r.dup ? 1 : undefined });
    if (it.n <= 0) p.cq.shift();
    bump(p);
  }
  return paid;
}
function crownTake(id, n, op) { const nl = NL(); try { return nl && nl.nlCrownTake ? nl.nlCrownTake(String(id), n, op) : { ok: false, error: 'nl_off' }; } catch (e) { return { ok: false, error: 'nl_err' }; } }
function crownBurn(n) { const nl = NL(); try { if (nl && nl.nlCrownBurn) nl.nlCrownBurn(n); } catch (_) {} }

// ── письма рыцарей-квестодателей (kgChat, как AG:180) ──
function letter(id, p, q, kind) {
  if (!['story', 'tutorial', 'hunt', 'clan'].includes(q.kind) || q.repeat !== 'once') return;
  if (!String(q.giver || '').startsWith('knight:')) return;
  const s = p.st[q.id]; if (!s) return;
  const bit = kind === 'offer' ? 1 : 2; if ((s.lt || 0) & bit) return;
  s.lt = (s.lt || 0) | bit;
  (p.lq || (p.lq = [])).push([q.id, kind]); if (p.lq.length > 20) p.lq.shift();
  dirty = true;
}
function flushLetter(id, p, m, t) {
  if (!p.lq || !p.lq.length || !api.kgChat || t - m.ltAt < LETTER_GAP) return;
  if (env('QUEST_LETTERS', '1') === '0') { p.lq.length = 0; dirty = true; return; }   // клиент без подмены метки показал бы «q:c1_01:offer» — тогда выключить
  while (p.lq.length) {
    const [qid, kind] = p.lq.shift(); dirty = true;
    const q = CAT.byId.get(qid), s = p.st[qid];
    if (!q || !s || (kind === 'offer' && s.s !== 'act')) continue;   // уже выполнено — будет письмо «выполнено»
    const zone = q.giver === 'knight:isle' ? 'isle' : (homeReg(id) || (G.MAIN.includes(p.flags.mainReg) ? p.flags.mainReg : '') || (m.z && G.MAIN.includes(m.z.reg) ? m.z.reg : ''));   // как questHome клиента: участок → материк высадки → где стоит
    const aid = KNIGHTS[zone]; if (!aid) continue;
    m.ltAt = t;
    try { api.kgChat(aid, KNIGHT_NAME[zone], id, MARK + qid + ':' + kind); } catch (_) {}
    return;
  }
}

// ═══════════════════════ API /q/* ═══════════════════════
function pendingOf(p) { return (p.cls || []).filter((c) => !c.ack).map(grantView); }
function stateView(id, d, t) {
  const p = P(id);
  if (d.lang) p.lang = String(d.lang).slice(0, 5);
  if (d.has) setHas(p, d.has);
  refresh(id, p, t);
  payOwe(id, p, t);
  if (p.cq && p.cq.length) drainCrown(id, p, t);
  if (d.v != null && Number(d.v) === p.v) return { ok: true, v: p.v, same: 1 };
  const active = [], ready = [], fin = [], skp = [];
  for (const q of CAT.list) {
    const s = p.st[q.id]; if (!s) continue;
    if (s.s === 'act') active.push({ id: q.id, p: s.p.map((x) => Math.floor(x)), need: needs(q), t0: s.t0, ...(s.per ? { per: s.per } : {}) });
    else if (s.s === 'done') { const at = (s.t0 || 0) + (Number(q.minSec) || 0) * 1000, w = Math.ceil((at - t) / 1000); ready.push({ id: q.id, t1: s.t1, ...(s.per ? { per: s.per } : {}), ...(w > 0 ? { wait: w, at } : {}), ...(q.req && q.req.claimZone ? { zone: q.req.claimZone } : {}) }); }
    else { fin.push(q.id); if (s.s === 'skip') skp.push(q.id); }   // раунд 1: пропущенные отдельно — клиент рисует ⏭, а не ✅ (TEST-1 m1)
  }
  const c = capBox(p, t);
  return { ok: true, v: p.v, cv: CAT.ver, active, ready, fin, skp, pin: p.pin || null, offers: active.filter((a) => t - a.t0 < 600000).map((a) => a.id),   // новые за 10 мин — для «Новое задание»
    daily: p.day ? p.day.ids : [], weekly: p.week ? p.week.ids : [],
    titles: p.titles, world: { season: G.seasonNo(t), wins: S.world.wins || 0 },
    caps: { day: { crownA: c.d.crownA, max: capDay() }, week: { crownA: c.w.crownA, max: capWeek() }, crown: { today: c.d.crown, life: c.life.crown, max: CROWN_LIFE, queued: (p.cq || []).reduce((s, x) => s + x.n, 0) } },
    owe: p.owe || 0, pending: pendingOf(p), clan: clansOn ? CL.brief(id) : null, cl: clansOn ? 1 : 0, now: t, ...(DKV ? { dk: DKV } : {}) };   // раунд 2: cl — кланы включены, now — время сервера (С1); заход 2: dk — руины Кагуна (центр, cos радиуса) для пинга у руин
}
function claim(id, d, t) {
  const p = P(id); refresh(id, p, t);
  const qid = String(d.qid || d.q || '');
  const q = CAT.byId.get(qid), s = p.st[qid];
  if (!q || !s) return { ok: false, error: 'not_active' };
  if (s.s === 'claimed') { const c = p.cls.find((x) => x.n === s.n); return c ? { ok: true, dup: 1, ...grantView(c) } : { ok: false, error: 'claimed' }; }
  if (s.s !== 'done') return { ok: false, error: 'not_done', p: s.p.map((x) => Math.floor(x)), need: needs(q) };
  if (q.req && q.req.claimZone && !zoneIs(q.req.claimZone, M(id).z, p, id)) return { ok: false, error: 'zone', zone: q.req.claimZone };
  const left = Math.ceil(((s.t0 || 0) + (Number(q.minSec) || 0) * 1000 - t) / 1000);
  if (left > 0) { jlog({ ev: 'wait', id, q: qid, left }); return { ok: false, wait: left }; }   // «рано, проверю позже»: квест ждёт, без отказа
  if (q.repeat !== 'once' && (Number(q.rew && q.rew.crownA) || 0) > 0 && capRoom(p, t) <= 0) { const c = capBox(p, t); jlog({ ev: 'cap', id, q: qid }); return { ok: false, cap: c.d.crownA >= capDay() ? 'day' : 'week' }; }
  const c = makeClaim(id, p, q, s, t, d.op);
  return { ok: true, ...grantView(c) };
}
function ack(id, d) {
  const p = P(id), ns = Array.isArray(d.nonces) ? d.nonces.slice(0, 60).map(String) : [];
  let n = 0; for (const c of p.cls) if (!c.ack && ns.includes(c.n)) { c.ack = 1; n++; }
  if (n) dirty = true;
  return { ok: true, n };
}
function setHas(p, has) {
  const list = Array.isArray(has) ? has : has && typeof has === 'object' ? Object.keys(has).filter((k) => has[k]) : [];
  const box = p.flags.has || (p.flags.has = {}); let ch = false;
  for (const h of list) if (HAS.includes(h) && !box[h]) { box[h] = 1; ch = true; }
  if (ch) bump(p);
}
/** T0 — со слов клиента: события острова, разговор со спутником (раз в сутки), работа рабочему, этаж пещеры. ≤ 20 в сутки. */
function report(id, d, t) {
  const p = P(id); setHas(p, d.has); refresh(id, p, t);
  const dk = G.dayKey(t); if (!p.t0d || p.t0d.k !== dk) p.t0d = { k: dk, n: 0 };
  let n = 0;
  for (const raw of (Array.isArray(d.ev) ? d.ev.slice(0, 10) : [])) {
    const ev = String(raw || ''); if (!/^[a-z][a-z0-9_]{2,23}$/.test(ev)) continue;
    if (p.t0d.n >= T0_PER_DAY) { jlog({ ev: 'deny', id, why: 't0_day' }); break; }
    p.t0d.n++; n++;
    if (ev === 'isle_ticket') { if (!p.flags.ticket) p.flags.ticket = t; lateTicket(id, p, t); }   // раунд 1: билет — признак высадки (stageTick) и поздний отчёт (REVIEW-1 m4)
    if (ev === 'comp_talk') { if (p.flags.compDay === dk) continue; p.flags.compDay = dk; progress(id, p, t, (o) => o.t === 'talk' && o.npc === 'companion', () => 1); }
    else progress(id, p, t, (o) => o.t === 'client' && o.ev === ev, () => 1);
    jlog({ ev: 't0', id, e: ev });
  }
  dirty = true;
  return { ok: true, n, left: Math.max(0, T0_PER_DAY - p.t0d.n) };
}
/** Отчёт о билете пришёл позже высадки (сеть, очередь клиента): задания острова, выданные и закрытые skip не больше 10 мин назад,
 *  снова ждут билет — следом progress() засчитает его (раунд 1: REVIEW-1 m4). */
function lateTicket(id, p, t) {
  for (const q of CAT.list) {
    const s = p.st[q.id];
    if (!s || s.s !== 'skip' || !s.w || t - (s.t1 || 0) > LATE_MS) continue;
    if (!q.obj.some((o) => o.t === 'client' && o.ev === 'isle_ticket')) continue;
    p.st[q.id] = { s: 'act', p: q.obj.map(() => 0), t0: s.t0 }; jlog({ ev: 'unskip', id, q: q.id }); bump(p);
  }
}
function accept(id, d, t) {
  const p = P(id); refresh(id, p, t);
  const qid = d.qid == null || d.qid === '' ? null : String(d.qid);
  if (qid && !(CAT.byId.has(qid) && Object.hasOwn(p.st, qid) && p.st[qid] && p.st[qid].s === 'act')) return { ok: false, error: 'not_active' };   // раунд 2 (B1): только задания каталога
  p.pin = qid; bump(p);
  return { ok: true, pin: qid };
}
function stats(t) {
  const per = {};
  for (const id in S.players) for (const qid in S.players[id].st) {
    const s = S.players[id].st[qid], r = per[qid] || (per[qid] = { act: 0, done: 0, claimed: 0, skip: 0, sec: [] });
    r[s.s] = (r[s.s] || 0) + 1; if (s.t1 && s.s !== 'skip') r.sec.push(Math.round((s.t1 - s.t0) / 1000));
  }
  for (const k in per) { const a = per[k].sec.sort((x, y) => x - y); per[k].med = a.length ? a[a.length >> 1] : null; delete per[k].sec; }
  return { ok: true, ver: CAT.ver, players: Object.keys(S.players).length, quests: per, world: S.world, mobMax: Object.fromEntries(MOBMAX), petXp: petOn(),
    pool: { avail: poolAvail(t), drip: poolWin(t), grantLeft: grantLeft(), today: S.pool.d[G.dayKey(t)] || null, crownOn: crownOn() } };
}
function limited(map, id, max, t) { const r = map.get(id) || { t, n: 0 }; if (t - r.t > 1000 || t < r.t) { r.t = t; r.n = 0; } r.n++; map.set(id, r); return r.n > max; }
function tgName(initData) { try { const _q = new URLSearchParams(String(initData || '')), _an = _q.get('kwalt'); if (_an) return _an.slice(0, 24); const u = JSON.parse(_q.get('user') || '{}');   /* Дрон 13.11: ник второго персонажа */ return String(([u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.username || '')).slice(0, 24); } catch (_) { return ''; } }

/** Заход 2: подписанный запрос (handle, подпись проверена) — игрок в сети; точка pos из тела — у руин Кагуна или нет. */
function sigNote(id, d, t) {
  const r = sig.get(id) || { t: 0, pt: 0, near: 0 };
  r.t = t;
  const ps = Array.isArray(d.pos) && d.pos.length === 3 && d.pos.every((v) => typeof v === 'number') ? d.pos.slice() : null;   // Н1: только три числа — объект в pos ронял процесс
  if (ps && ps.every(Number.isFinite) && Math.hypot(ps[0], ps[1], ps[2]) > 1) {
    r.pt = t;
    if (G.DARK && G.arc(G.norm(ps), G.DARK) <= SIG_NEAR) r.near = t;
  }
  sig.set(id, r);
}
/** В сети по подписи: подписанный запрос не раньше SIG_MS. */
function live(id, t) { const r = sig.get(String(id)); return !!r && t - r.t <= SIG_MS; }
/** Боец Сурмага по подписи: в сети и подписанная точка у руин не раньше KAGUN_MS до смерти. */
function smSigned(id, t) { const r = sig.get(String(id)); return !!r && t - r.t <= SIG_MS && r.near > 0 && t - r.near <= KAGUN_MS; }
/** Сейчас у руин по подписи: последняя подписанная точка — у руин и не старше SIG_HOLD. */
function sigHere(id, t) { const r = sig.get(String(id)); return !!r && r.near > 0 && r.near >= r.pt && t - r.near <= SIG_HOLD; }

/** Разбор запроса после чтения тела: [код, ответ]. */
export function handle(path, d) {
  if (!S) return [503, { ok: false, error: 'off' }];
  d = d && typeof d === 'object' ? d : {};
  path = String(path || '').split('?')[0].replace(/^\/quests\//, '/q/');
  if (path === '/q/catalog') return [200, CAT.pubObj];
  const id = api.auth ? String(api.auth(d.initData) || '') : '';
  if (!id) return [403, { ok: false, error: 'auth' }];
  if (api.isAllowed && !api.isAllowed(id)) return [403, { ok: false, error: 'closed' }];
  const t = now(), isClan = path.startsWith('/clan/');
  try { sigNote(id, d, t); } catch (_) { /* Н1: кривое тело не роняет сервер */ }   // заход 2 (VERIFY-FINAL-1 С2): подпись прошла — в сети; pos — у руин ли (до лимита: ответ 429 тоже с подписью)
  if (limited(isClan ? rateC : rateQ, id, isClan ? 2 : 4, t)) return [429, { ok: false, error: 'rate' }];
  try {
    if (isClan) {
      if (!clansOn) return [503, { ok: false, error: 'clans_off' }];
      const op = path.slice(6), r = CL.clanApi(id, op, d, nameOf(id) || tgName(d.initData));
      // журнал «Клан» обновится по признаку q в позе; на диск сразу — только операции с CROWN (create/give/spend), остальное — общей
      // записью раз в 5 с; пустые (повтор ключа, роль без изменений) — без версии и без записи (раунд 2: REVIEW-2 m2)
      if (r && r.ok && !r.dup && !['state', 'list', 'top'].includes(op)) { bump(P(id)); if (['create', 'give', 'spend'].includes(op) || r.dissolved) { flush(); CL.flush(); } }   // заход 2 (VERIFY-FINAL-1 м-1): роспуск двигает CROWN (сток казны) — тоже сразу
      return [r && r.error === 'bad_op' ? 404 : 200, r];
    }
    switch (path) {
      case '/q/state': return [200, stateView(id, d, t)];
      case '/q/claim': return [200, claim(id, d, t)];
      case '/q/ack': return [200, ack(id, d)];
      case '/q/report': return [200, report(id, d, t)];
      case '/q/kill': return [200, qKill(id, d, t)];   // RANK-Q 17.12
      case '/q/accept': return [200, accept(id, d, t)];
      case '/q/stats': return api.isAdmin && api.isAdmin(id) ? [200, stats(t)] : [403, { ok: false, error: 'dev_only' }];
      default: return [404, { ok: false, error: 'not_found' }];
    }
  } catch (e) { console.error('[quests] http', e && e.stack); return [500, { ok: false, error: 'server' }]; }
}
/** Подключение в роутер server.mjs: /q/*, /quests/*, /clan/* (POST JSON с initData; GET /q/catalog — без подписи). */
export function qHttp(req, res) {
  const json = (code, o, cache) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': cache || 'no-store' }); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
  const path = String(req.url || '').split('?')[0].replace(/^\/quests\//, '/q/');
  if (req.method === 'GET' && path === '/q/catalog') { if (!S) return json(503, { ok: false, error: 'off' }); return json(200, CAT.pub, 'public, max-age=300'); }
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method' });
  let body = '', dead = false;
  req.on('data', (c) => { body += c; if (body.length > 20000) { dead = true; try { req.destroy(); } catch (_) {} } });
  req.on('end', () => {
    if (dead) return;
    let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
    const [code, o] = handle(path, d);
    json(code, o);
  });
}

// ═══════════════════════ РАЗ В МИНУТУ ═══════════════════════
export function tick() {
  if (!S) return;
  const t = now();
  for (const id in S.players) {
    const p = S.players[id];
    if (p.cq && p.cq.length) drainCrown(id, p, t);
    if (p.cls && p.cls.length > 20) { const keep = p.cls.filter((c, i) => !c.ack || t - c.at < 3 * 86400000 || i >= p.cls.length - 20); if (keep.length !== p.cls.length) { p.cls = keep; dirty = true; } }   // забранное и подтверждённое — 3 суток
  }
  const keep = new Set(); for (let i = 0; i < 14; i++) keep.add(G.dayKey(t - i * 86400000));
  for (const k of Object.keys(S.pool.d)) if (!keep.has(k)) { delete S.pool.d[k]; dirty = true; }
  for (const [id, m] of mem) {
    if (t - m.at > 30 * 60000 && !(S.players[id] && S.players[id].lq && S.players[id].lq.length)) { mem.delete(id); continue; }
    for (const [k, at] of m.keyAt) if (t - at > 15 * 60000) m.keyAt.delete(k);
  }
  for (const [id, r] of sig) if (t - r.t > 10 * 60000) sig.delete(id);
  rateQ.clear(); rateC.clear();
  try { if (fs.statSync(JFILE).size > 50e6) fs.renameSync(JFILE, JFILE + '.old'); } catch (_) {}
  if (clansOn) CL.housekeeping(t);
}
/** Для тестов. */
export function _state() { return S; }
export function _signed(id, pos) { sigNote(String(id), { pos }, now()); }
export function _cat() { return CAT; }
export const _geo = G;

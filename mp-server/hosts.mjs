// ЭФИР 14.12.2026 (Олег): Ингрид и Эрик — ИИ-ведущие, живут в мире для всех сразу. Место, ход и реплики считает сервер,
// рисует телефон каждого игрока (client/src/environment/stream-hosts.ts) — видеокарта на сервере не нужна.
// Они не лорды: нет в списке игроков, их нельзя бить, в онлайн не входят. Ответы игрокам готовит внешний воркер (136: vidik-efir-chat);
// воркер упал — ходят и болтают по заготовкам дальше.
// Выключатель: файл <data>/hosts/MODE: off | test (видят только id из HOSTS_TESTERS) | on. Нет файла — off. Перезапуск не нужен.
import fs from 'fs';
import crypto from 'crypto';
import { _test as chatTest } from './wchat.mjs';
import { learnInit, teach, mindOf, bodyOf, way, moveOf, moveLen, anyMove } from './hosts-learn.mjs';   // УЧЁБА 23.12

export const HOST_IDS = ['9999000011', '9999000012'];
const WHO = { ingrid: '9999000011', erik: '9999000012' };
const NAMES = { [WHO.ingrid]: 'Ингрид · ИИ', [WHO.erik]: 'Эрик · ИИ' };
const R = 2400, TICK = 250, SEE = 900, ROAM = 45, HOME_S = -32, PEN = [80.2, 43.1];
const TESTERS = new Set(String(process.env.HOSTS_TESTERS || '<ADMIN_TG_ID>,<ADMIN_TG_ID>,446223925').split(',').map((s) => s.trim()).filter(Boolean));
const DAY_MAX = Math.max(0, Number(process.env.HOSTS_DAY_MAX || 400));   // ответов ИИ в сутки — предохранитель расхода

let api = null, DIR = '', KEY = '', bank = null, bankM = 0, modeC = { at: 0, v: 'off' };
let I = null, E = null, center = null;
let solid = [];                                     // { d, r } — куда не заходят: месторождение, шатёр рынка, загон
let plan = { k: 'walk', to: null, until: 0 };      // что делают сейчас
let follow = null;                                  // { id, until } — идут за игроком
let talk = null;                                    // { id, until } — стоят и говорят с игроком
let says = [];                                      // { id, who, tx, f, at, d, nm?, q? }
let nextBanter = 0, queue = [];
const banterN = {}, greeted = new Map(), rate = new Map(), reported = new Map(), flight = new Map(), feed = [];
let hbAt = 0, day = { d: '', n: 0 }, lastWho = 'erik';
// КОМАНДЫ 15.12 (Олег: «все предложенные»): жесты, верхом, оружие, сходить к месту
const gest = { ingrid: { k: '', until: 0 }, erik: { k: '', until: 0 } };   // wave | bow | dance — пока идёт, стоят на месте
let watchC = null; const viewers = new Map();                             // ЭФИР-ВИДИК 15.12: кэш ответа зрителям и кто смотрит (метка вкладки → когда был)
let ownMoveAt = 0;                                                       // УЧЁБА: когда в последний раз повторяли выученное сами
let mountUntil = 0, fightUntil = 0;                                      // верхом (Ингрид — конь, Эрик — ослик); оружие в руках

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const arc = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * R;
const tan = (a, b) => { const k = dot(a, b); return norm([b[0] - a[0] * k, b[1] - a[1] * k, b[2] - a[2] * k]); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const move = (d, f, m, s = 0) => { const r = cross(f, d); return norm([0, 1, 2].map((i) => d[i] * R + f[i] * m + r[i] * s)); };
const rnd5 = (a) => a.map((x) => Math.round(x * 1e6) / 1e6);
const json = (res, c, o) => { res.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
const clip = (s, n) => Array.from(String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, n).join('');

function mode() {
  const now = Date.now();
  if (now - modeC.at > 2000) {
    let v = 'off'; try { v = fs.readFileSync(DIR + '/MODE', 'utf8').trim(); } catch (_) {}
    modeC = { at: now, v: v === 'on' || v === 'test' ? v : 'off' };
  }
  return modeC.v;
}
export const isHost = (id) => HOST_IDS.includes(String(id));
export function hostsFor(id) { const m = mode(); return m === 'on' || (m === 'test' && TESTERS.has(String(id))); }

function loadBank() {
  try { const m = fs.statSync(DIR + '/bank.json').mtimeMs; if (m !== bankM) { bank = JSON.parse(fs.readFileSync(DIR + '/bank.json', 'utf8')); bankM = m; for (const k in banterN) delete banterN[k]; } } catch (_) {}
  return bank;
}

export function initHosts(a) {
  api = a; DIR = a.dataDir + '/hosts'; fs.mkdirSync(DIR + '/a', { recursive: true });
  try { KEY = fs.readFileSync(DIR + '/key', 'utf8').trim(); } catch (_) {}
  if (!KEY) { KEY = crypto.randomBytes(24).toString('hex'); fs.writeFileSync(DIR + '/key', KEY, { mode: 0o600 }); }
  // Олег 15.12: живут на материке Лабия, на поляне у рынка королевских земель (шатёр — 46 м к северу от месторождения, загон — ещё дальше сбоку)
  const dep = norm(JSON.parse(fs.readFileSync(new URL('./quests-data/geo.json', import.meta.url), 'utf8')).deposits.bor), n = tan(dep, [0, 1, 0]);
  center = move(dep, n, 78, HOME_S); solid = [{ d: dep, r: 38 }, { d: move(dep, n, 46), r: 12 }, { d: move(dep, n, PEN[0], PEN[1]), r: 15 }];
  const f = tan(center, [0, 1, 0]);
  const mk = (who, m, s) => ({ who, d: move(center, f, m, s), f, v: 0 });
  I = mk('ingrid', 0, -0.9); E = mk('erik', 0, 0.9);
  nextBanter = Date.now() + 8000;
  learnInit(DIR);
  if (a.noTimers) return;
  setInterval(() => { try { tick(); } catch (e) { console.error('[hosts]', e && e.stack); } }, TICK);
  setInterval(clean, 600_000);
  console.log('[hosts] Ингрид и Эрик:', mode());
}
function clean() {
  const now = Date.now();
  for (const [k, t] of greeted) if (t < now) greeted.delete(k);
  for (const [k, l] of rate) if (!l.length || now - l[l.length - 1] > 3600_000) rate.delete(k);
  try { for (const n of fs.readdirSync(DIR + '/a')) if (/^r[0-9a-f]+\.mp3$/.test(n) && now - fs.statSync(DIR + '/a/' + n).mtimeMs > 3600_000) fs.unlinkSync(DIR + '/a/' + n); } catch (_) {}
}

/** Игроки, которым ведущие видны, и где они стоят. */
function players() {
  const w = api.kgLoad(), now = Date.now(), out = [];
  for (const id of api.onlineIds()) {
    if (String(id).startsWith('99990000') || !hostsFor(id)) continue;
    const p = w.players[id]; if (!p || p.y == null || (p.cf || 0) > 0 || now - (p.seen || 0) > 8000) continue;
    if (api.isTwin && api.isTwin(id)) continue;
    out.push({ id: String(id), d: norm([p.x || 0, p.y || 0, p.z || 0]) });
  }
  return out;
}

const speaking = (now) => says.some((s) => s.at + s.d * 1000 > now);
function put(l) {
  const last = says.length ? says[says.length - 1] : null;
  l.at = Math.max(l.at, last ? last.at + last.d * 1000 + 350 : 0);
  says.push(l); feed.push({ id: l.id, who: l.who, text: l.tx, at: l.at, ...(l.q ? { name: l.nm, q: l.q } : {}) });
  while (feed.length > 12) feed.shift();
}
function banter(tag, now) {
  const b = loadBank(); if (!b || !b.any) return;
  const t = b[tag] && b[tag].length && (tag === 'hello' || Math.random() < 0.65) ? tag : 'any', list = b[t];
  if (!banterN[t] || !banterN[t].length) {
    banterN[t] = list.map((_, i) => i);
    for (let i = list.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [banterN[t][i], banterN[t][j]] = [banterN[t][j], banterN[t][i]]; }
  }
  const dlg = list[banterN[t].pop()]; if (!dlg) return;
  for (const l of dlg) put({ id: crypto.randomBytes(5).toString('hex'), who: l.who, tx: l.text, f: l.f, d: l.d, at: now + 1500 });
}
const anyPoint = (r0) => { const a = Math.random() * 7, r = Math.sqrt(Math.random()) * r0, f = tan(center, [0, 1, 0]); return move(center, f, Math.cos(a) * r, Math.sin(a) * r); };

function tick() {
  const now = Date.now(), dt = TICK / 1000;
  if (mode() === 'off') { says = []; queue = []; talk = follow = null; mountUntil = fightUntil = 0; gest.ingrid.until = gest.erik.until = 0; return; }
  says = says.filter((s) => s.at + s.d * 1000 > now - 4000);
  const ps = players();
  if (talk && (now > talk.until || !ps.some((p) => p.id === talk.id && arc(p.d, I.d) < 35))) talk = null;
  if (follow && (now > follow.until || !ps.some((p) => p.id === follow.id && arc(p.d, I.d) < 220))) follow = null;
  // игрок увёл их далеко от дома и пропал — возвращаются (за морем пешком не дойти, появляются дома)
  if (!follow && !talk && arc(I.d, center) > 170 && !ps.some((p) => arc(p.d, I.d) < 160)) { const c = anyPoint(20), f = tan(c, center); I.d = move(c, f, 0, -0.9); E.d = move(c, f, 0, 0.9); plan = { k: 'stand', to: null, until: 0 }; }
  let goalI = null, goalE = null, v = 1.35, look = null;
  const fp = follow && ps.find((p) => p.id === follow.id), tp = talk && ps.find((p) => p.id === talk.id);
  if (fp) {
    const far = arc(I.d, fp.d); v = far > 25 ? 6.5 : far > 9 ? 4.2 : 1.8; look = fp.d;
    if (far > 3.5) goalI = fp.d;
    if (arc(E.d, fp.d) > 4.5) goalE = fp.d;
  } else if (tp) look = tp.d;
  else {
    const close = ps.filter((p) => arc(p.d, I.d) < 9).sort((a, b) => arc(a.d, I.d) - arc(b.d, I.d))[0];
    if (close && !greeted.has(close.id)) {
      greeted.set(close.id, now + 20 * 60_000); talk = { id: close.id, until: now + 14_000 }; look = close.d;
      if (!speaking(now)) { banter('hello', now - 1000); nextBanter = now + 25_000; }
    } else {
      if (now > plan.until) {
        const k = plan.k === 'stand' ? (Math.random() < 0.2 + way('run') / 125 ? 'race' : 'walk') : 'stand';
        plan = { k, to: null, until: now + (k === 'stand' ? 14_000 + crypto.randomInt(12_000) : k === 'race' ? 22_000 : 45_000) };
        if (k !== 'stand') {   // идут к людям, если кто-то есть у рынка, иначе гуляют
          const c = ps.filter((p) => arc(p.d, center) < 110 && !greeted.has(p.id)).sort((a, b) => arc(a.d, I.d) - arc(b.d, I.d))[0];
          plan.to = c && Math.random() < 0.7 ? move(c.d, tan(c.d, I.d), 5) : anyPoint(ROAM * (1 + way('roam') / 100));
        } else if (now > ownMoveAt && now > nextBanter - 6000) {   // УЧЁБА: стоят — иногда сами повторяют выученное
          const w = Math.random() < 0.5 ? 'ingrid' : 'erik', n = anyMove(w); ownMoveAt = now + 70_000 + crypto.randomInt(60_000); if (n) showMove(w, n, now);
        }
      }
      if (plan.to) {
        v = plan.k === 'race' ? 4.4 : 1.35; goalI = plan.to; goalE = move(plan.to, tan(plan.to, E.d), 1.2 + way('gap'), 1.9);
        if (arc(I.d, plan.to) < 1.5) plan.until = Math.min(plan.until, now);
      }
    }
  }
  v *= 1 + way('speed') / 100;                                 // УЧЁБА
  if (now < mountUntil) v *= 1.7;                              // верхом — быстрее
  if (now < fightUntil && !fp) { goalI = goalE = null; look = null; }   // с оружием — стоят друг против друга (спарринг; скелет рядом — бьют его, это рисует телефон)
  if (now < gest.ingrid.until) goalI = null;                   // жест — на месте
  if (now < gest.erik.until) goalE = null;
  step(I, goalI, v, look || E.d, dt); step(E, goalE, v * 1.03, look || I.d, dt);
  const gap = arc(I.d, E.d);   // не стоят друг в друге
  const gapMin = 1.3 + way('gap');
  if (gap < gapMin) { const f = gap > 0.05 ? tan(E.d, I.d) : cross(I.f, I.d); E.d = move(E.d, norm(f), -Math.min(gapMin - gap, gap < 1.3 ? 9 : 0.4)); }
  if (now > nextBanter && !speaking(now) && !tp && !queue.length && !flight.size) {
    banter(fp ? 'walk' : plan.k === 'race' ? 'race' : plan.k === 'stand' ? 'talk' : 'walk', now);
    nextBanter = now + (22_000 + crypto.randomInt(14_000)) / (1 + way('talk') / 100);
  }
  for (const [q, m] of flight) if (now - m.taken > 60_000) flight.delete(q);
  queue = queue.filter((m) => now - m.ts < 90_000);
}
function step(a, goal, v, look, dt) {
  let sp = 0;
  if (goal) {
    const m = arc(a.d, goal);
    if (m > 0.4) { const f = tan(a.d, goal); a.d = move(a.d, f, Math.min(m, v * dt)); const t2 = arc(a.d, goal) > 0.05 ? tan(a.d, goal) : f; a.f = t2; sp = v; }
    for (const o of solid) { const k = arc(a.d, o.d); if (k < o.r && k > 0.01) a.d = move(a.d, tan(a.d, o.d), k - o.r); }
  }
  if (!sp && look && arc(a.d, look) > 0.2) a.f = tan(a.d, look);
  a.v = sp;
}

/** Часть ответа /kingdoms/pos: ведущие рядом (или тому, кто за ними смотрит) — полностью, остальным — только где они. */
export function hostsPose(id, d) {
  if (!I || !hostsFor(id)) return null;
  const now = Date.now(), near = isHost(d.wt) || arc(norm([Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0]), I.d) < SEE;
  if (!near) return { t: now, p: rnd5(I.d) };
  return { t: now, p: rnd5(I.d),
    l: [I, E].map((a) => ({ id: WHO[a.who], n: NAMES[WHO[a.who]], d: rnd5(a.d), f: rnd5(a.f), v: +a.v.toFixed(2),
      ...(now < gest[a.who].until ? (gest[a.who].mv ? { mv: gest[a.who].mv } : { a: gest[a.who].k }) : {}), ...(Object.keys(bodyOf(a.who)).length ? { b: bodyOf(a.who) } : {}), ...(now < mountUntil ? { m: a.who === 'ingrid' ? 'h' : 'd' } : {}), ...(now < fightUntil ? { w: 1 } : {}) })),
    s: says.filter((s) => s.at < now + 9000).map((s) => ({ id: s.id, w: s.who, tx: s.tx, f: s.f, at: s.at, d: s.d })) };
}
/** Зрителю эфира — лорды вокруг ведущих: точка ведущих вместо его места. */
export function hostsView(id, wt) { return isHost(wt) && I && hostsFor(id) ? [I.d[0] * R, I.d[1] * R, I.d[2] * R] : null; }

const CMD = [   // первое совпадение решает; \b с кириллицей в JS не работает — границы слова через (^|[^а-яё])
  [/слез(ь|ай|ьте|айте)|спеш(ь|ив)|с (осла|ослика|коня|лошади|ишака)/i, 'dismount'],
  [/(на|оседлай\w*) (осл|кон|лошад|ишак)|верхом|оседлай|по ?кататься|(^|\s)ride/i, 'ride'],
  [/(убер|спряч)\w* (оружие|меч|лук)|хватит драться|отбой/i, 'sheathe'],
  [/скелет|дер(ись|итесь|ись)|подерит|сраз(ись|итесь)|в бой|к бою|атаку|достань\w* (оружие|меч|лук)|(^|[^а-яё])(меч|лук)([^а-яё]|$)|fight/i, 'fight'],
  [/танц|спляш|пляс|dance/i, 'dance'],
  [/помаш|помах|махни|wave/i, 'wave'],
  [/поклон|(^|\s)bow/i, 'bow'],
  [/шат[её]р|шатр|к рынку|на рынок/i, 'tent'],
  [/загон/i, 'pen'],
  [/месторожд|(к|до) (руд|шахт|камн)/i, 'dep'],
  [/за мной|пойд[её]м|пош[её]?ли со|идите? со мной|follow me|come with/i, 'follow'],
  [/(^|\s)(стой|стойте|подожди|хватит ходить|не ходи|останься|stop|wait)/i, 'stop'],
  [/подойди|подойдите|идите? сюда|иди ко мне|come here/i, 'come'],
  [/наперегонки|давай(те)? бегать|побежали|\brace\b/i, 'race'],
];
/** Игрок пишет ведущему. true — сообщение наше. */
export function hostsChat(from, name, to, text) {
  to = String(to); if (!isHost(to)) return false;
  from = String(from); if (!api || !I || !hostsFor(from)) return true;
  text = clip(text, 160); if (!text || /^(🔓|🔒)/u.test(text)) return true;
  const now = Date.now(), who = to === WHO.ingrid ? 'ingrid' : 'erik', back = (t) => api.kgChat(to, NAMES[to], from, t);
  if (chatTest.dirty(text) || chatTest.LINK.test(text)) { back('Давай без ругани и ссылок, хорошо? 🙂'); return true; }
  if (text === '/жалоба') {   // кнопка «Пожаловаться» в окне ведущего: последние реплики — в reports.jsonl
    if ((reported.get(from) || 0) > now - 60_000) return true; reported.set(from, now);
    try { fs.appendFileSync(DIR + '/reports.jsonl', JSON.stringify({ t: new Date(now).toISOString(), from, who, feed: feed.slice(-8) }) + '\n'); } catch (_) {}
    back('Спасибо, жалоба записана: команда посмотрит последние фразы.'); return true;
  }
  const h = (rate.get(from) || []).filter((t) => now - t < 3600_000);
  if (h.length && now - h[h.length - 1] < 5000) { back('Не так быстро, я ещё думаю над прошлым!'); return true; }
  if (h.length >= 40) { back('Мы с тобой заболтались. Давай продолжим через часок!'); return true; }
  h.push(now); rate.set(from, h);
  const p = players().find((x) => x.id === from), near = !!p && arc(p.d, I.d) < 60;
  let act = ''; for (const [rx, a] of CMD) if (rx.test(text)) { act = near ? a : 'far'; break; }
  if (act === 'follow' || act === 'come') { follow = { id: from, until: now + (act === 'follow' ? 180_000 : 15_000) }; talk = null; }
  else if (act === 'race') { talk = follow = null; plan = { k: 'race', to: anyPoint(ROAM), until: now + 25_000 }; }
  else doAct(act, who, now);
  if (['ride', 'dismount', 'fight', 'sheathe', 'dance', 'wave', 'bow'].includes(act) && near && !follow) talk = { id: from, until: now + 30_000 };
  else if (['ride', 'dismount', 'fight', 'sheathe', 'dance', 'wave', 'bow', 'tent', 'pen', 'dep'].includes(act)) { /* уже сделали */ }
  else { if (act === 'stop') follow = null; if (near && !follow) talk = { id: from, until: now + (act === 'stop' ? 60_000 : 45_000) }; }
  if (!ask({ who, from, name, text, act, src: 'game' })) back(act === 'follow' ? 'Идём за тобой!' : who === 'ingrid' ? 'Прости, задумалась. Спроси чуть позже!' : 'Прости, задумался. Спроси чуть позже!');
  return true;
}
/** КОМАНДЫ 15.12: то, что ведущие делают по просьбе — и игрока рядом, и зрителя Видика. */
const VIDIK_ACTS = new Set(['ride', 'dismount', 'fight', 'sheathe', 'dance', 'wave', 'bow', 'tent', 'pen', 'dep', 'race', 'stop']);
function doAct(act, who, now) {
  if (act === 'race') { talk = follow = null; plan = { k: 'race', to: anyPoint(ROAM), until: now + 25_000 }; }
  else if (act === 'stop') { follow = null; plan = { k: 'stand', to: null, until: now + 30_000 }; }
  else if (act === 'ride') mountUntil = now + 240_000;
  else if (act === 'dismount') mountUntil = 0;
  else if (act === 'fight') { fightUntil = now + 45_000; follow = null; }
  else if (act === 'sheathe') fightUntil = 0;
  else if (act === 'dance') { gest.ingrid = { k: 'dance', until: now + 12_000 }; gest.erik = { k: 'dance', until: now + 12_000 }; follow = null; }
  else if (act === 'wave' || act === 'bow') gest[who] = { k: act, until: now + (act === 'wave' ? 4_000 : 3_500) };
  else if (act === 'tent' || act === 'pen' || act === 'dep') {   // сходить к месту: шатёр рынка, загон, месторождение — встают у края
    const o = solid[act === 'dep' ? 0 : act === 'tent' ? 1 : 2]; talk = follow = null;
    plan = { k: 'goto', to: move(o.d, tan(o.d, I.d), o.r + 4), until: now + 60_000 };
  }
}
/** УЧЁБА 23.12: показать выученное движение. */
function showMove(who, name, now) {
  const mv = moveOf(who, name); if (!mv || now < mountUntil || now < fightUntil) return false;
  gest[who] = { k: name, until: now + moveLen(mv) * 1000 + 600, mv: { id: name.replace(/\s/g, '_') + '-' + (now % 1e7).toString(36), k: mv.k } }; return true;
}
const doing = (who) => { const now = Date.now(), a = who === 'ingrid' ? I : E; return now < fightUntil ? 'с оружием в руках' : now < mountUntil ? 'верхом' : a.v > 3 ? 'бежишь' : a.v > 0 ? 'идёшь' : 'стоишь'; };
function ask(m) {
  const now = Date.now(), d = new Date().toISOString().slice(0, 10);
  if (day.d !== d) day = { d, n: 0 };
  if (now - hbAt > 40_000 || day.n >= DAY_MAX || queue.length >= 6) return false;
  day.n++; const nm = clip(m.name, 20);
  queue.push({ ...m, qid: crypto.randomBytes(8).toString('hex'), ts: now, name: nm && !chatTest.dirty(nm) && !chatTest.LINK.test(nm) ? nm : 'Лорд' });
  return true;
}

function body(req, max) {
  return new Promise((ok, no) => {
    let b = '', dead = false;
    req.on('data', (c) => { if (dead) return; b += c; if (b.length > max) { dead = true; no(new Error('big')); try { req.destroy(); } catch (_) {} } });
    req.on('end', () => { try { const d = JSON.parse(b || '{}'); d && typeof d === 'object' ? ok(d) : no(new Error('bad')); } catch (e) { no(e); } });
    req.on('error', no);
  });
}
// ЭФИР-ВИДИК 15.12: ключ сервера Видика (файл <data>/hosts/vidik.key) — только для /ask (вопрос зрителя); нет файла — Видик не пишет
let vkeyC = { at: 0, v: '' };
const vkeyOk = (req) => {
  const now = Date.now(); if (now - vkeyC.at > 10_000) { let v = ''; try { v = fs.readFileSync(DIR + '/vidik.key', 'utf8').trim(); } catch (_) {} vkeyC = { at: now, v }; }
  const k = Buffer.from(String(req.headers['x-hosts-key'] || '')), w = Buffer.from(vkeyC.v); return w.length >= 24 && k.length === w.length && crypto.timingSafeEqual(k, w);
};
const keyOk = (req) => { const k = Buffer.from(String(req.headers['x-hosts-key'] || '')), w = Buffer.from(KEY); return w.length > 0 && k.length === w.length && crypto.timingSafeEqual(k, w); };
const bad = (res) => () => { try { if (!res.headersSent) json(res, 400, { ok: false }); } catch (_) {} };

/** HTTP ведущих: голос (всем), очередь вопросов и ответы (воркер), живая лента для Видика. */
export function hostsHttp(req, res) {
  let u; try { u = new URL(req.url, 'http://x'); } catch (_) { return false; }
  if (!u.pathname.startsWith('/kingdoms/hosts/')) return false;
  const m = /^\/kingdoms\/hosts\/a\/([a-z0-9]{6,24})\.mp3$/.exec(u.pathname);
  if (m && req.method === 'GET') {
    if (mode() === 'off') { json(res, 404, {}); return true; }
    fs.readFile(DIR + '/a/' + m[1] + '.mp3', (e, b) => { if (e) return json(res, 404, {}); res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': b.length, 'cache-control': 'public, max-age=604800' }); res.end(b); });
    return true;
  }
  if (u.pathname === '/kingdoms/hosts/watch' && req.method === 'GET') {   // ЭФИР-ВИДИК 15.12: зритель Видика — без входа, только чтение, один ответ на всех раз в 0,5 с
    const now = Date.now(), c = String(u.searchParams.get('c') || '').replace(/[^a-z0-9]/g, '').slice(0, 16);
    if (c && viewers.size < 20000) viewers.set(c, now);
    if (!watchC || now - watchC.at > 500) {
      for (const [k, t] of viewers) if (now - t > 15_000) viewers.delete(k);
      let o = { ok: true, on: false, sched: 'Ингрид и Эрик выходят в 9:00, 13:00 и 20:00 МСК.' };
      if (mode() === 'on' && I) {
        let others = []; try { others = api.others ? api.others([I.d[0] * R, I.d[1] * R, I.d[2] * R]) : []; } catch (_) {}
        o = { ok: true, on: true, ho: hostsPose(WHO.ingrid, { wt: WHO.ingrid }), others, feed: feed.slice(-8), n: viewers.size };
      }
      watchC = { at: now, o };
    }
    json(res, 200, watchC.o); return true;
  }
  if (!keyOk(req) && !(u.pathname === '/kingdoms/hosts/ask' && vkeyOk(req))) { json(res, 403, { ok: false }); return true; }   // ЭФИР-ВИДИК 15.12: у Видика свой ключ — только вопросы
  const now = Date.now();
  if (u.pathname === '/kingdoms/hosts/pull') {
    hbAt = now; const out = queue.splice(0, 2); for (const q of out) { q.taken = now; flight.set(q.qid, q); }
    json(res, 200, { ok: true, mode: mode(), items: out.map((q) => ({ qid: q.qid, ts: q.ts, who: q.who, name: q.name, text: q.text, act: q.act, src: q.src, doing: doing(q.who), mind: mindOf(q.who), talk: feed.filter((f) => f.at < now).slice(-6).map((f) => ({ who: f.who, text: f.text, ...(f.q ? { name: f.name, q: f.q } : {}) })) })) });
    return true;
  }
  if (u.pathname === '/kingdoms/hosts/reply' && req.method === 'POST') {
    body(req, 900_000).then((d) => {
      const q = flight.get(String(d.qid || '')); if (!q) return json(res, 404, { ok: false });
      const tx = clip(d.text, 260), mp3 = Buffer.from(String(d.mp3 || ''), 'base64'), dur = Math.max(0.5, Math.min(30, Number(d.d) || 3));
      if (!tx) return json(res, 400, { ok: false });
      flight.delete(q.qid);
      const f = mp3.length > 800 ? 'r' + q.qid + '.mp3' : '', t = Date.now(); if (f) fs.writeFileSync(DIR + '/a/' + f, mp3);   // голос не успел — ответ надписью
      says = says.filter((s) => s.at <= t);   // вопрос важнее заготовленного разговора
      put({ id: q.qid, who: q.who, tx, f, d: dur, at: t + 900, nm: q.name, q: q.text });
      // УЧЁБА: ИИ решил, чему научился, — меняемся ровно к началу ответа; просьбу словами понял ИИ, а не список CMD
      const L = d.learn && typeof d.learn === 'object' ? teach(q.who, q.name, d.learn, q.src) : { did: [], move: '' };
      if (L.move) showMove(q.who, L.move, t);
      if (!q.act && typeof d.do === 'string' && VIDIK_ACTS.has(d.do)) doAct(d.do, q.who, t);
      nextBanter = Math.max(nextBanter, t + 20_000); if (talk && talk.id === q.from) talk.until = Math.max(talk.until, t + dur * 1000 + 20_000);
      if (q.src === 'game') api.kgChat(WHO[q.who], NAMES[WHO[q.who]], q.from, tx.slice(0, 200));
      json(res, 200, { ok: true, did: L.did });
    }).catch(bad(res));
    return true;
  }
  if (u.pathname === '/kingdoms/hosts/ask' && req.method === 'POST') {   // вопрос со страницы Видика (пересылает наш сервер по ключу)
    body(req, 4000).then((d) => {
      const tx = clip(d.text, 160); if (tx.length < 2 || chatTest.dirty(tx) || chatTest.LINK.test(tx)) return json(res, 200, { ok: false, error: 'bad' });
      if (mode() === 'off') return json(res, 200, { ok: false, error: 'off' });
      const l = tx.toLowerCase(), who = l.includes('ингрид') ? 'ingrid' : l.includes('эрик') ? 'erik' : lastWho === 'erik' ? 'ingrid' : 'erik'; lastWho = who;
      let act = ''; for (const [rx, a] of CMD) if (rx.test(tx)) { act = VIDIK_ACTS.has(a) ? a : ''; break; }   // КОМАНДЫ 15.12: зритель Видика тоже может попросить
      if (act) doAct(act, who, Date.now());
      const ok = ask({ who, from: '', name: clip(d.name, 20) || 'Зритель', text: tx, act, src: 'vidik' }); json(res, 200, { ok, ...(ok ? {} : { error: 'busy' }) });
    }).catch(bad(res));
    return true;
  }
  if (u.pathname === '/kingdoms/hosts/live') {   // состояние и лента — для страницы Видика и сторожа
    json(res, 200, { ok: true, now, mode: mode(), chat: now - hbAt < 40_000, near: mode() === 'off' ? 0 : players().filter((p) => arc(p.d, I.d) < 60).length,
      doing: follow ? 'follow' : talk ? 'talk' : plan.k, says: says.map((s) => ({ id: s.id, who: s.who, text: s.tx, f: s.f, at: s.at, d: s.d, name: s.nm, q: s.q })), feed, day: day.n });
    return true;
  }
  if (u.pathname === '/kingdoms/hosts/learn' && req.method === 'POST') {   // УЧЁБА: выводы после эфира (воркер)
    body(req, 4000).then((d) => { const w = d.who === 'ingrid' ? 'ingrid' : 'erik'; json(res, 200, { ok: true, did: teach(w, 'разговоры эфира', { lesson: d.lesson, forget: d.forget }, 'reflect').did }); }).catch(bad(res));
    return true;
  }
  if (u.pathname === '/kingdoms/hosts/mind') { json(res, 200, { ok: true, ingrid: mindOf('ingrid'), erik: mindOf('erik') }); return true; }
  json(res, 404, { ok: false }); return true;
}
export const _test = { tick, arc, norm, move, tan, state: () => ({ I, E, plan, follow, talk, says, queue, flight, center }) };

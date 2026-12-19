// Рыцари-агенты Новых Земель (Олег 14.10.2026). Безопасные персонажи-рыцари, по одному на часть света: ходят туда, где играют
// люди, смотрят и отвечают в чате лордов на вопросы об игре — сами, по «вики» (agents-wiki.mjs), без ИИ и интернета.
// Задания игроков не выполняют, статистику не выдают. Для часовой аналитики копят наблюдения (без личных данных игроков).
import fs from 'fs';
import crypto from 'crypto';
import { wikiReply, wikiLang, wikiPhrase } from './agents-wiki.mjs';
import { twinOn } from './twin.mjs';   // 25.10: двойники лордов не считаются онлайн-игроками (сводка «стоят на месте», приветствия рыцарей)   // Олег 14.10: отвечает на языке вопроса (12 языков игры)

const R = 2400;                       // радиус шара в единицах мира (как PLANET_R клиента)
const SPEED = 4;                      // м/с — шаг, не бег
const NEAR = 14;                      // на таком расстоянии рыцарь останавливается возле игрока и смотрит
const TALK_MS = 90_000;               // после сообщения игрока стоит рядом и ждёт продолжения
const ISLE_RAD = 260 / R;             // кто ближе к центру острова — на острове
const MODEL = 'agent-anim';           // Олег 14.10: рыцарь-агент — Meshy «Dark Knight», вдвое выше игроков (dark_knight_agent.glb)
const ZONES = [
  { key: 'isle', name: 'Рыцарь-страж Острова' },
  { key: 'bor', name: 'Рыцарь-страж Лабии' },
  { key: 'niva', name: 'Рыцарь-страж Солярии' },
  { key: 'kryazh', name: 'Рыцарь-страж Понтоласа' },
];
export const AGENT_IDS = ZONES.map((_, i) => String(9999000001 + i));
// Олег 19.10 (сводка): дерево растёт только в Лабии (bor), паром между материками не ходит — на других материках его покупают на Рынке
const WOOD_Q = /дерев|древесин|бр[её]вн|(^|[^а-яё])лес|\bwood|\blogs?\b|\blumber|\btimber/i;
const WOOD_FAR = {
  niva: { ru: 'В Солярии леса нет, путник: тут поля и еда. Дерево рубят в Лабии, а отсюда покупают на рынке: шатёр у королевского месторождения, днём. Сырьё чужого материка самому не собрать.',
    en: 'No forest in Solaria, traveler: only fields and food. Wood is cut in Labia; from here buy it at the market tent by the royal deposit, open by day. You cannot gather resources of another mainland yourself.' },
  kryazh: { ru: 'В Понтоласе леса нет, путник: тут руда и камень. Дерево рубят в Лабии, а отсюда покупают на рынке: шатёр у королевского месторождения, днём. Сырьё чужого материка самому не собрать.',
    en: 'No forest in Pontolas, traveler: only ore and stone. Wood is cut in Labia; from here buy it at the market tent by the royal deposit, open by day. You cannot gather resources of another mainland yourself.' },
};
const isAgent = (id) => AGENT_IDS.includes(String(id));

let api = null, KEY = '', agents = [], centers = {}, waypoints = {}, dataDir = '';
const queue = [];                     // сообщения игроков к рыцарям, ждут ответа воркера
const inflight = new Map();           // qid → сообщение, отданное воркеру
const lastMsg = new Map();            // игрок → [время сообщений] (ограничение частоты)
const lastTopic = new Map();          // игрок → { id статьи, ts } — для «Дальше» (Олег 14.10)
const seen = new Map();               // игрок → { d, movedAt } — для наблюдений «стоит на месте»
let chats = [];                       // { ts, zone, q } — вопросы к рыцарям за последние сутки (для аналитики, без id игрока)

const v = (a) => ({ x: a[0], y: a[1], z: a[2] });
const norm = (p) => { const l = Math.hypot(p.x, p.y, p.z) || 1; return { x: p.x / l, y: p.y / l, z: p.z / l }; };
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
/** Шаг по большому кругу от a к b на угол t (радианы). */
function stepToward(a, b, t) {
  const w = ang(a, b); if (w < 1e-9) return { d: a, f: null };
  const k = Math.min(1, t / w);
  const tang = norm(sub(b, add({ x: 0, y: 0, z: 0 }, a, dot(a, b))));
  return { d: norm(add(a, sub(b, a), k)), f: tang };
}
function rnd(n) { return crypto.randomInt(n); }
function jitter(c, m) { const t = norm({ x: Math.random() - 0.5, y: Math.random() - 0.5, z: Math.random() - 0.5 }); const tt = norm(sub(t, add({ x: 0, y: 0, z: 0 }, c, dot(c, t)))); return norm(add(c, tt, (m * Math.random()) / R)); }

function islandCenter() {
  // Джарвис 17.10 (квесты, раунд 1): центр острова — из геометрии клиента (quests-data/geo.json isleC); среднее np всех игроков
  // уезжало на материк (старые далёкие np: 850–1250 ед. от острова), и рыцарь Острова бродил по Понтоласу (TEST-1 B1)
  try { const g = JSON.parse(fs.readFileSync(new URL('./quests-data/geo.json', import.meta.url), 'utf8')); if (Array.isArray(g.isleC) && g.isleC.length === 3) return norm(v(g.isleC)); } catch (_) {}
  // центр Острова Нубов — среднее квадратов-складов новичков (они хранятся у игроков как np)
  const w = api.kgLoad(); let s = { x: 0, y: 0, z: 0 }, n = 0;
  for (const p of Object.values(w.players || {})) if (Array.isArray(p.np) && p.np.length === 3) { s = add(s, v(p.np)); n++; }
  return n ? norm(s) : null;
}
function zoneOf(d) {
  if (centers.isle && ang(d, centers.isle) < ISLE_RAD) return 'isle';
  let best = 'bor', bd = 9;
  for (const k of ['bor', 'niva', 'kryazh']) { const a = ang(d, centers[k]); if (a < bd) { bd = a; best = k; } }
  if (centers.kagun && ang(d, centers.kagun) < bd) return 'kagun';
  return best;
}
/** Онлайн-игроки (без рыцарей): id, направление, зона. */
function onlinePlayers() {
  const w = api.kgLoad(), now = Date.now(), out = [];
  for (const id of api.onlineIds()) {
    if (isAgent(id) || twinOn(id)) continue;
    const p = w.players[id]; if (!p || p.y == null || now - (p.seen || 0) > 15000) continue;
    const d = norm({ x: p.x || 0, y: p.y || 0, z: p.z || 0 });
    out.push({ id, d, zone: zoneOf(d) });
    const s = seen.get(id);
    if (!s || ang(s.d, d) * R > 3) seen.set(id, { d, movedAt: now }); else s.at = now;
  }
  return out;
}

export function initAgents(a) {
  api = a; dataDir = a.dataDir;
  const kf = dataDir + '/agents-key.txt';
  try { KEY = fs.readFileSync(kf, 'utf8').trim(); } catch (_) {}
  if (!KEY) { KEY = crypto.randomBytes(24).toString('hex'); try { fs.writeFileSync(kf, KEY, { mode: 0o600 }); } catch (_) {} }
  // география материков — та же, что у экономики (NL_GEO в new-lands.mjs): центры материков и центры владений
  const g = a.geo || JSON.parse(fs.readFileSync(new URL('./new-lands.mjs', import.meta.url), 'utf8').match(/const NL_GEO = (\{.*?\});\n/s)[1]);
  for (const k of ['bor', 'niva', 'kryazh', 'kagun']) if (g.centers[k]) centers[k] = norm(v(g.centers[k]));
  centers.isle = islandCenter();
  for (const k of ['bor', 'niva', 'kryazh']) waypoints[k] = g.domains.filter((d) => d.region === k).map((d) => norm(v(d.c)));
  agents = ZONES.map((z, i) => {
    const c = z.key === 'isle' ? centers.isle : centers[z.key];
    const d = c ? jitter(c, 30) : norm({ x: 1, y: 0, z: 0 });
    return { id: AGENT_IDS[i], name: z.name, zone: z.key, d, f: { x: 0, y: 1, z: 0 }, target: null, targetId: null, until: 0, talkWith: null, talkUntil: 0, mode: 'walk', reached: false, since: 0, wanderUntil: 0, leave: new Map() };
  });
  // Олег 14.10: вопросы к рыцарям пишутся в файл (без id игрока), чтобы перезапуск сервера не стирал их до часовой сводки
  try { const cut = Date.now() - 24 * 3600_000; chats = fs.readFileSync(dataDir + '/agent-chats.jsonl', 'utf8').trim().split('\n').map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter((x) => x && x.ts > cut); } catch (_) {}
  setInterval(tick, 500);
  setInterval(() => { const c = islandCenter(); if (c) centers.isle = c; }, 10 * 60_000);
  setInterval(() => { const cut = Date.now() - 24 * 3600_000; chats = chats.filter((x) => x.ts > cut); }, 10 * 60_000);
  console.log('[agents] рыцарей:', agents.length, '| центр острова', centers.isle ? 'найден' : 'НЕ найден');
}

function pose(a, faceTo) {
  if (faceTo) { const t = norm(sub(faceTo, add({ x: 0, y: 0, z: 0 }, a.d, dot(a.d, faceTo)))); if (Number.isFinite(t.x)) a.f = t; }
  const p = { x: a.d.x * R, y: a.d.y * R, z: a.d.z * R };
  api.kgPose(a.id, a.name, p.x, p.z, 0, { y: p.y, fx: a.f.x, fy: a.f.y, fz: a.f.z, m: MODEL, shotAgo: 3600, hp: 1000, mhp: 1000, np: null });
}

function tick() {
  if (!api) return;
  const now = Date.now(), ps = onlinePlayers(), dt = 0.5;
  for (const a of agents) {
    api.kgTakeInbox(a.id); api.kgTakeHits(a.id);          // рыцарь неуязвим: попадания и прямые сообщения мимо очереди не копятся
    if (a.zone === 'isle' && !centers.isle) continue;
    const mine = ps.filter((p) => p.zone === a.zone);
    // разговор: стоит на месте и смотрит на собеседника; ушёл дальше 30 м — разговор окончен, за ним не идёт (Олег 14.10)
    if (a.talkWith && now < a.talkUntil) {
      const p = ps.find((x) => x.id === a.talkWith);
      if (p && ang(a.d, p.d) * R < 30) { pose(a, p.d); a.mode = 'talk'; continue; }
    }
    a.talkWith = null;
    // кто-то стоит вплотную — остановиться и повернуться к нему (вдруг хочет заговорить)
    const close = mine.find((p) => ang(a.d, p.d) * R < 6);
    if (close) { pose(a, close.d); a.mode = 'greet'; continue; }
    // Олег 14.10: игрока не преследует. Подошёл посмотреть, а игрок отбежал (дальше 30 м) или не дал подойти за минуту —
    // рыцарь оставляет его в покое на 10 минут и идёт по своим делам.
    if (a.targetId) {
      const tp = mine.find((p) => p.id === a.targetId);
      const d0 = tp ? ang(a.d, tp.d) * R : 1e9;
      if (tp && d0 <= NEAR + 2) a.reached = true;
      if (tp && !a.reached) a.best = Math.min(a.best ?? 1e9, d0);
      const runs = tp && !a.reached && d0 > (a.best ?? 1e9) + 12;   // пока шёл к игроку, тот убежал — не догоняет
      if (!tp || runs || (a.reached && d0 > 30) || (!a.reached && now - a.since > 60_000)) {
        a.leave.set(a.targetId, now + 10 * 60_000);
        a.targetId = null; a.until = 0; a.wanderUntil = now + 90_000;   // полторы минуты — только по своему маршруту
      }
    }
    // цель: игрок своей части света, к которому ещё не подходил (раз в 1–2 минуты), иначе точка маршрута
    if (now > a.until) {
      if (a.targetId && a.reached) a.leave.set(a.targetId, now + 10 * 60_000);   // посмотрел — к этому игроку не возвращается 10 минут
      a.targetId = null; a.target = null; a.reached = false; a.since = now; a.best = undefined;
      for (const [id, t] of a.leave) if (t < now) a.leave.delete(id);
      // подходит только к тем, кто занят делом на месте (не двигался 10+ секунд), а не к бегущим
      const still = (p) => { const s = seen.get(p.id); return !!s && now - s.movedAt > 10_000; };
      const free = now < (a.wanderUntil || 0) ? [] : mine.filter((p) => !a.leave.has(p.id) && still(p));
      if (free.length) { const p = free[rnd(free.length)]; a.targetId = p.id; }
      else if (a.zone === 'isle') a.target = jitter(centers.isle, 90);
      else { const wp = waypoints[a.zone]; a.target = wp && wp.length ? jitter(wp[rnd(wp.length)], 20) : jitter(centers[a.zone], 60); }
      a.until = now + 60_000 + rnd(60_000);
    }
    const tp2 = a.targetId ? mine.find((p) => p.id === a.targetId) : null;
    // подошёл к игроку — дальше за ним не шагает, только смотрит с места
    const tgt = a.targetId ? (tp2 ? (a.reached ? a.d : tp2.d) : null) : a.target;
    if (a.targetId && a.reached && tp2) { pose(a, tp2.d); a.mode = 'watch'; continue; }
    if (!tgt) { pose(a); continue; }
    const dist = ang(a.d, tgt) * R;
    if (dist > (a.targetId ? NEAR : 2)) { const s = stepToward(a.d, tgt, (SPEED * dt) / R); a.d = s.d; if (s.f) a.f = s.f; a.mode = a.targetId ? 'follow' : 'walk'; pose(a); }
    else { pose(a, tgt); a.mode = a.targetId ? 'watch' : 'idle'; if (!a.targetId) a.until = Math.min(a.until, now + 8000); }
  }
}

function saveChat(c) {
  chats.push(c);
  try { const f = dataDir + '/agent-chats.jsonl'; if (fs.existsSync(f) && fs.statSync(f).size > 5e6) fs.renameSync(f, f + '.old'); fs.appendFileSync(f, JSON.stringify(c) + '\n'); } catch (_) {}
}

/** Сообщение игрока лорду: если адресат — рыцарь, оно уходит в очередь на ответ. Возвращает true, если перехвачено. */
export function agentChat(from, name, to, text) {
  if (!isAgent(to) || !api) return false;
  from = String(from); text = String(text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
  if (!text || isAgent(from)) return true;
  const a = agents.find((x) => x.id === String(to));
  if (a) { a.talkWith = from; a.talkUntil = Date.now() + TALK_MS; }
  const now = Date.now(), hist = (lastMsg.get(from) || []).filter((t) => now - t < 3600_000);
  const lang = wikiLang(text);
  // Олег 18.10 (сводка): кнопка «Пускаю под купол» со старых клиентов — не вопрос, отвечаем без воркера
  if (/^(🔓|🔒)/u.test(text)) { api.kgChat(to, a ? a.name : 'Рыцарь', from, lang === 'ru' ? 'Благодарю, лорд, но страже купол ни к чему: я берегу эти земли снаружи.' : 'Thank you, lord, but a guard needs no dome: I watch these lands from outside.'); return true; }
  if (hist.length && now - hist[hist.length - 1] < 4000) { api.kgChat(to, a ? a.name : 'Рыцарь', from, wikiPhrase('slow', lang)); return true; }
  if (hist.length >= 40) { api.kgChat(to, a ? a.name : 'Рыцарь', from, wikiPhrase('long', lang)); return true; }
  hist.push(now); lastMsg.set(from, hist);
  // Олег 14.10: рыцарь отвечает сам по «вики» (agents-wiki.mjs), без ИИ и без интернета; пауза — будто обдумывает
  // Олег 14.10: рыцарь помнит тему 10 минут — «Дальше» продолжает объяснение (переработка → хлеб → склад)
  const prev = lastTopic.get(from);
  const r = wikiReply(text, now + hist.length, prev && now - prev.ts < 600_000 ? prev.id : '');
  // Олег 19.10 (сводка): в Солярии и Понтоласе спрашивают «где взять дерево», а общий ответ звал в «круг леса», которого там нет
  if (a && WOOD_FAR[a.zone] && (r.id === 'resources' || r.id === 'earn') && WOOD_Q.test(text)) r.text = WOOD_FAR[a.zone][lang === 'ru' ? 'ru' : 'en'];
  // Олег 08.11 (сводка): на острове новичок пишет «аа»/«?» — вместо «не понял» ведём по шагам острова
  if (a && a.zone === 'isle' && !r.id && text.replace(/[^\p{L}\p{N}]/gu, '').length <= 3) { const i = wikiReply(lang === 'ru' ? 'что делать' : 'what to do', now + hist.length); r.text = i.text; r.id = i.id; }
  if (r.id) lastTopic.set(from, { id: r.id, ts: now }); else lastTopic.delete(from);
  const reply = r.text;
  saveChat({ ts: now, zone: a ? a.zone : '', q: text.slice(0, 160), a: reply.slice(0, 200) });
  setTimeout(() => api.kgChat(String(to), a ? a.name : 'Рыцарь', from, reply.slice(0, 200)), 1200 + Math.min(2500, reply.length * 15));
  return true;
}

function body(req) { return new Promise((res) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 20000) { try { req.destroy(); } catch (_) {} } }); req.on('end', () => { try { res(JSON.parse(b || '{}')); } catch (_) { res({}); } }); }); }
const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
const errRate = new Map();
const petRate = new Map();

/** HTTP рыцарей и отчётов клиента. Возвращает true, если запрос обработан. */
export function agentHttp(req, res) {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/kingdoms/err' && req.method === 'POST') {   // ошибки и время загрузки у игроков — для сторожа и аналитики
    body(req).then((d) => {
      const id = String(d.id || '').slice(0, 20), now = Date.now();
      if (d.kind === 'pet') {   // Дрон 03.11: журнал питомцев (смерти, уровни, обнуления) — mp-data/pet-journal.jsonl, без ротации и без общего лимита
        const pr = (petRate.get(id) || []).filter((t) => now - t < 60_000);
        if (pr.length < 60 && d.x && typeof d.x === 'object' && JSON.stringify(d.x).length <= 2000) {
          pr.push(now); petRate.set(id, pr);
          try { fs.appendFileSync(dataDir + '/pet-journal.jsonl', JSON.stringify({ ts: now, id, ...d.x }) + '\n'); } catch (_) {}
        }
        json(res, 200, { ok: true }); return;
      }
      const r = (errRate.get(id) || []).filter((t) => now - t < 60_000);
      if (r.length < 20) {
        r.push(now); errRate.set(id, r);
        const rec = { ts: now, id, kind: String(d.kind || 'err').slice(0, 12), msg: String(d.msg || '').slice(0, 300), src: String(d.src || '').slice(0, 120), ms: Number(d.ms) || undefined, ua: String(d.ua || '').slice(0, 120) };
        try { if (d.x && typeof d.x === 'object' && JSON.stringify(d.x).length <= 3000) rec.x = d.x; } catch (_) {}   // стек, шаги, этапы загрузки
        try { const f = dataDir + '/client-events.jsonl'; const st = fs.existsSync(f) ? fs.statSync(f).size : 0; if (st > 8e6) fs.renameSync(f, f + '.old'); fs.appendFileSync(f, JSON.stringify(rec) + '\n'); } catch (_) {}
      }
      json(res, 200, { ok: true });
    }).catch((e) => { try { console.error('[agents] err', e && e.stack); if (!res.headersSent) json(res, 500, { ok: false }); } catch (_) {} });   // Джарвис 18.10 (дыры): битое поле тела не роняет процесс
    return true;
  }
  if (!u.pathname.startsWith('/kingdoms/agents/')) return false;
  const key = u.searchParams.get('key') || '';
  const okKey = KEY && key.length === KEY.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(KEY));
  if (!okKey) { json(res, 403, { ok: false }); return true; }
  if (u.pathname === '/kingdoms/agents/pull') {
    const now = Date.now();
    for (const [q, m] of inflight) if (now - m.taken > 120_000) { inflight.delete(q); queue.unshift(m); }   // воркер не ответил — вернуть в очередь
    const out = queue.splice(0, 4); for (const m of out) { m.taken = now; inflight.set(m.qid, m); }
    json(res, 200, { ok: true, msgs: out.map((m) => ({ qid: m.qid, agent: m.agent, agentName: m.agentName, zone: m.zone, from: m.from, name: m.name, text: m.text })) });
    return true;
  }
  if (u.pathname === '/kingdoms/agents/reply' && req.method === 'POST') {
    body(req).then((d) => {
      const m = inflight.get(String(d.qid || '')); if (!m) return json(res, 404, { ok: false });
      inflight.delete(m.qid);
      let t = String(d.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 600);
      if (!t) t = 'Задумался я, путник. Спроси ещё раз.';
      const parts = []; while (t.length && parts.length < 3) { let cut = t.length <= 195 ? t.length : t.lastIndexOf(' ', 195); if (cut < 60) cut = 195; parts.push(t.slice(0, cut).trim()); t = t.slice(cut).trim(); }
      parts.forEach((p, i) => setTimeout(() => api.kgChat(m.agent, m.agentName, m.from, p), i * 700));
      json(res, 200, { ok: true });
    }).catch((e) => { try { console.error('[agents] reply', e && e.stack); if (!res.headersSent) json(res, 500, { ok: false }); } catch (_) {} });   // Джарвис 18.10 (дыры): битое поле тела не роняет процесс
    return true;
  }
  if (u.pathname === '/kingdoms/agents/stats') {   // для сторожа и часовой аналитики (только для своих — по ключу)
    const ps = onlinePlayers(), now = Date.now(), zones = {};
    for (const p of ps) zones[p.zone] = (zones[p.zone] || 0) + 1;
    const idle10 = ps.filter((p) => { const s = seen.get(p.id); return s && now - s.movedAt > 10 * 60_000; }).length;
    const since = Number(u.searchParams.get('since')) || now - 3600_000;
    json(res, 200, { ok: true, online: ps.length, zones, idle10, queue: queue.length, inflight: inflight.size,
      agents: agents.map((a) => ({ name: a.name, zone: a.zone, mode: a.mode })), chats: chats.filter((x) => x.ts >= since).map((x) => ({ zone: x.zone, q: x.q, a: x.a })) });
    return true;
  }
  json(res, 404, { ok: false });
  return true;
}

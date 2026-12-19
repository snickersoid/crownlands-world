// Олег 20.10: Купеческая гильдия — торговцы от игры на рынке каждого материка (Лабия, Солярия, Понтолас, Кагун).
// На каждом рынке 2 Торговца и 2 Торговки, у каждого на старте по 50 000 каждого готового изделия (🔩 металл, 🪚 доски, 🥖 еда)
// и 100 000 🪙. Раз в GLD_TICK_MS: товар купца лежит лотами на прилавке по его цене продажи (выручка — ему же в золото),
// на своё золото он скупает чужие лоты не дороже своей цены покупки. Цены от запаса: товара мало — дорожает, много — дешевеет;
// своё изделие материка дешевле, привозное дороже. Покупает дёшево, продаёт дороже (у каждого своя наценка).
// Дрон 21.10: гильдия работает круглые сутки (рынок лордов, P2P — только днём, client/src/market.ts). С купцом можно поговорить:
// продать ему ношу из рук, купить из его запаса, поторговаться (раз в 10 мин: удача — 10% в пользу лорда на 10 мин).
// Состояние — /data/guild.json. Клиент: client/src/guild.ts.
import fs from 'fs';
import { mskSunAng } from './quests-geo.mjs';   // Дрон 04.11: сутки как у клиента (ночь 22:00–08:00 МСК)

const GLD_OFF = true;   // Дрон 29.10: гильдия убрана — купцов нет, лоты сняты, торговли нет; остались только котировки (op board)

const GLD_MKTS = ['bor', 'niva', 'kryazh', 'kagun'];
const GLD_GOODS = ['mat:mine', 'mat:saw', 'mat:mill'];
const GLD_HOME = { bor: 'mat:saw', niva: 'mat:mill', kryazh: 'mat:mine' };   // что делают на этом материке (дешевле)
const GLD_START_N = 50000, GLD_START_G = 100000;
const GLD_BASE = 10;              // справедливая цена 1 шт. при стартовом запасе
const GLD_TICK_MS = 20000;
const GLD_BUY_TICK = 3000;        // сколько штук одного вида купец скупает за раз, не больше
const GLD_MAX_N = 150000;         // больше этого одного вида не держит
const GLD_HAGGLE_MS = 10 * 60 * 1000, GLD_HAGGLE_K = 0.1, GLD_HAGGLE_P = 0.45;
// Олег 20.10 (котировки): цена купцов учитывает регион, время суток над рынком и посещаемость рынка лордами
const GLD_REGION = { bor: 1.0, niva: 0.95, kryazh: 1.05, kagun: 1.2 };   // Кагун далеко за морем — там всё дороже
const GLD_TOD = { morning: 0.92, day: 1.0, evening: 1.1, night: 1.05 };   // утром свежий завоз — дешевле, вечером спрос — дороже
const GLD_CROWD_K = 0.03, GLD_CROWD_MAX = 10, GLD_CROWD_MS = 30 * 60 * 1000;   // +3% за каждого лорда на рынке за 30 мин, до +30%
const GLD_HIST_MS = 5 * 60 * 1000, GLD_HIST_N = 288;   // точка котировки раз в 5 мин, сутки (доска в разделе «Рынок», client/src/guild.ts)
// наценка на продажу и скидка при покупке — у каждого своя
const GLD_ROSTER = [
  { k: 'trader', ms: 0.3, mb: 0.3 }, { k: 'trader', ms: 0.4, mb: 0.25 },
  { k: 'trader_w', ms: 0.35, mb: 0.35 }, { k: 'trader_w', ms: 0.25, mb: 0.2 },
];
const GLD_NAMES = {
  bor: [['Ансельм', 'Anselm'], ['Видар', 'Vidar'], ['Гертруда', 'Gertrude'], ['Ингеборг', 'Ingeborg']],
  niva: [['Фридрих', 'Friedrich'], ['Эберхард', 'Eberhard'], ['Матильда', 'Matilda'], ['Аделина', 'Adeline']],
  kryazh: [['Рагнар', 'Ragnar'], ['Хенрик', 'Henrik'], ['Кримхильда', 'Kriemhild'], ['Ульрика', 'Ulrika']],
  kagun: [['Зигмунд', 'Sigmund'], ['Альбрехт', 'Albrecht'], ['Беатриса', 'Beatrice'], ['Ортруда', 'Ortrud']],
};

let H = null;   // { file, kgMarket, mkt(), dirty(), geo }
let S = { ms: {}, deal: {}, hist: {}, ht: 0 };
let dirty = false;
const DIRS = {};
const LAST = new Map();   // последняя покупка лорда у купца — для undo
const VISIT = {};         // рынок → Map(лорд → когда был): посещаемость

// время суток над рынком: ночь — тот же расчёт, что у клиента (workersNightAt в kingdom-world.ts);
// днём солнце высоко, низкое восходящее — утро, низкое заходящее — вечер
function phase(m, ms = Date.now()) {
  const d = DIRS[m], g = H && H.geo;
  if (!d || !g) return 'day';
  const a = d[0], b = 0.5 * d[1] + 0.866 * d[2], ang = mskSunAng(d, ms), sdot = a * Math.cos(ang) + b * Math.sin(ang);   // Дрон 04.11: как у клиента, ночь 22:00–08:00 МСК
  if (Math.max(0, Math.min(1, sdot * 2.2 + 0.12)) < g.WOLF_NIGHT) return 'night';
  if (sdot / (Math.hypot(a, b) || 1) > 0.55) return 'day';
  return -a * Math.sin(ang) + b * Math.cos(ang) > 0 ? 'morning' : 'evening';
}
const night = (m, ms) => phase(m, ms) === 'night';
// сколько разных лордов заходили на рынок за GLD_CROWD_MS (окно рынка, разговор с купцом)
export function guildVisit(id, m) { if (GLD_MKTS.includes(m) && !String(id).startsWith('guild:')) (VISIT[m] ??= new Map()).set(String(id), Date.now()); }
function crowd(m) {
  const v = VISIT[m]; if (!v) return 0;
  const old = Date.now() - GLD_CROWD_MS;
  for (const [k, t] of v) if (t < old) v.delete(k);
  return v.size;
}
const mood = (m) => (GLD_REGION[m] || 1) * (GLD_TOD[phase(m)] || 1) * (1 + GLD_CROWD_K * Math.min(GLD_CROWD_MAX, crowd(m)));

function fill() {
  for (const m of GLD_MKTS) GLD_ROSTER.forEach((r, i) => {
    const id = 'guild:' + m + ':' + (i + 1);
    if (S.ms[id]) return;
    const nm = GLD_NAMES[m][i];
    S.ms[id] = { id, m, k: r.k, nm: nm[0], ne: nm[1], ms: r.ms, mb: r.mb, g: GLD_START_G, st: Object.fromEntries(GLD_GOODS.map((g) => [g, GLD_START_N])), bought: 0, sold: 0 };
    dirty = true;
  });
}
const list = (m) => Object.values(S.ms).filter((x) => !m || x.m === m);

// справедливая цена на рынке m: от общего запаса купцов этого рынка
function fair(m, g) {
  const tot = list(m).reduce((a, x) => a + (x.st[g] || 0), 0);
  const ref = GLD_START_N * GLD_ROSTER.length;
  let f = GLD_BASE * Math.min(3, Math.max(0.5, Math.sqrt(ref / Math.max(1, tot))));
  if (GLD_HOME[m] === g) f *= 0.8; else if (GLD_HOME[m]) f *= 1.15;
  return f * mood(m);
}
function prices(s) {
  const ps = {}, pb = {};
  for (const g of GLD_GOODS) {
    const f = fair(s.m, g);
    pb[g] = Math.max(1, Math.floor(f * (1 - s.mb)));
    ps[g] = Math.max(pb[g] + 2, Math.round(f * (1 + s.ms)));
    if ((s.st[g] || 0) >= GLD_MAX_N) pb[g] = 0;   // склад полон — этот вид не берёт
  }
  return { ps, pb };
}
const nmOf = (s) => '🏛 ' + s.nm;

// лот — источник правды о проданном: перед изменением запаса берём остаток из лотов, после — выставляем заново
function lotOf(s, g) { return H.mkt().lots.find((l) => l.s === s.id && l.g === g); }
function syncIn(s) { for (const g of GLD_GOODS) { const l = lotOf(s, g); if (l) s.st[g] = l.n; } }
function syncOut(s) {
  const mkt = H.mkt(), { ps } = prices(s);
  for (const g of GLD_GOODS) {
    const l = lotOf(s, g), n = s.st[g] || 0;
    if (!(n > 0)) { if (l) mkt.lots = mkt.lots.filter((x) => x !== l); s.st[g] = 0; continue; }
    if (!l) mkt.lots.push({ id: 'l' + (mkt.seq++), m: s.m, s: s.id, nm: nmOf(s), g, n, p: ps[g], ts: Date.now(), gm: 1 });
    else { l.n = n; l.p = ps[g]; l.nm = nmOf(s); }
  }
  H.dirty();
}
// выручка с прилавка (kgMarket копит её в owed продавца) — в золото купца
function claim(s) {
  const d = H.kgMarket(s.id, { op: 'claim' });
  const g = Number(d && d.g) || 0;
  if (g > 0) { s.g += g; s.sold += g; dirty = true; }
}

function tick() {
  fill();
  const mkt = H.mkt();
  if (Date.now() - (S.ht || 0) >= GLD_HIST_MS) {   // точка котировки: справедливая цена каждого изделия на каждом рынке
    S.ht = Date.now(); S.hist ||= {};
    for (const m of GLD_MKTS) {
      const h = (S.hist[m] ||= []);
      h.push([Math.round(S.ht / 60000), ...GLD_GOODS.map((g) => Math.round(fair(m, g) * 10) / 10)]);
      if (h.length > GLD_HIST_N) h.splice(0, h.length - GLD_HIST_N);
      const hl = ((S.hl ||= {})[m] ||= []);   // LOW-Q 26.11: история реальной минимальной цены на прилавках
      hl.push([Math.round(S.ht / 60000), ...GLD_GOODS.map((g) => lowP(m, g))]);
      if (hl.length > GLD_HIST_N) hl.splice(0, hl.length - GLD_HIST_N);
    }
    dirty = true;
  }
  if (GLD_OFF) return;
  for (const s of list()) {
    claim(s);
    syncIn(s);
    {   // Дрон 21.10: скупают и ночью
      const { pb } = prices(s);
      for (const g of GLD_GOODS) {
        let left = GLD_BUY_TICK;
        const cand = mkt.lots.filter((l) => l.m === s.m && l.g === g && !l.gm && pb[g] > 0 && l.p <= pb[g] && l.n > 0).sort((a, b) => a.p - b.p);
        for (const l of cand) {
          const n = Math.min(l.n, left, GLD_MAX_N - (s.st[g] || 0), Math.floor(s.g / l.p));
          if (n < 1) break;
          const d = H.kgMarket(s.id, { op: 'buy', m: s.m, lot: l.id, n });
          if (!d || !d.ok) continue;
          s.g = Math.max(0, s.g - (Number(d.cost) || 0));
          s.st[g] = (s.st[g] || 0) + (Number(d.n) || 0);
          s.bought += Number(d.cost) || 0;
          left -= n;
          dirty = true;
          console.log('[guild]', s.id, 'bought', g, d.n, 'for', d.cost, 'from', l.s);
        }
      }
    }
    syncOut(s);
  }
}

function save() {
  if (!dirty || !H) return;
  try { fs.writeFileSync(H.file + '.tmp', JSON.stringify(S)); fs.renameSync(H.file + '.tmp', H.file); dirty = false; } catch (e) { console.error('[guild] save', e && e.message); }
}

export function initGuild(h) {
  H = h;
  try { S = { ...S, ...JSON.parse(fs.readFileSync(h.file, 'utf8')) }; } catch (_) {}
  const g = h.geo || {};
  for (const m of ['bor', 'niva', 'kryazh']) if (g.deposits && g.deposits[m]) DIRS[m] = g.deposits[m];
  if (h.kagun) DIRS.kagun = h.kagun;
  fill();
  if (GLD_OFF) { const m = h.mkt(), n = m.lots.length; m.lots = m.lots.filter((l) => !String(l.s).startsWith('guild:')); if (m.lots.length !== n) { h.dirty(); console.log('[guild] off: сняты лоты купцов', n - m.lots.length); } }
  else for (const s of list()) { syncIn(s); syncOut(s); }
  setInterval(save, 2000);
  setInterval(() => { try { tick(); } catch (e) { console.error('[guild] tick', e && e.stack); } }, GLD_TICK_MS);
}

const dealKey = (id, s) => id + '|' + s.id;
function deal(id, s) { const d = S.deal[dealKey(id, s)]; return d && d.u > Date.now() ? d : null; }
function pubOf(id, s) {
  const { ps, pb } = prices(s), d = deal(id, s), k = d && d.k ? d.k : 0;
  const o = { id: s.id, m: s.m, k: s.k, nm: s.nm, ne: s.ne, st: { ...s.st }, ps: {}, pb: {}, g: Math.floor(s.g) };
  for (const g of GLD_GOODS) { o.ps[g] = Math.max(1, Math.round(ps[g] * (1 - k))); o.pb[g] = pb[g] > 0 ? Math.max(1, Math.round(pb[g] * (1 + k))) : 0; }
  if (d) { o.hk = k; o.hu = d.u; }
  return o;
}
const int = (v, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 1 && n <= max ? n : 0; };

/** Тело { id, op: view|sell|buy|haggle, sid, g, n }. Золото и ношу лорда меняет его клиент (как на рынке). */
export function kgGuild(id, d) {
  id = String(id);
  fill();
  const op = String(d.op || '');
  if (GLD_OFF && op !== 'board') return { ok: false, err: 'off', ms: [] };
  const view = () => ({ ok: true, ms: list().map((s) => pubOf(id, s)) });
  if (op === 'view') return view();
  if (op === 'board') return { ok: true, goods: GLD_GOODS, mk: GLD_MKTS.map(board) };
  const s = S.ms[String(d.sid || '')];
  if (!s) return { ...view(), ok: false, err: 'bad' };
  guildVisit(id, s.m);
  syncIn(s);
  const me = pubOf(id, s);
  let out = {};
  if (op === 'haggle') {
    const k = dealKey(id, s), cur = S.deal[k];
    if (cur && cur.u > Date.now()) return { ...view(), ok: false, err: 'wait', u: cur.u };
    const win = Math.random() < GLD_HAGGLE_P;
    S.deal[k] = { k: win ? GLD_HAGGLE_K : 0, u: Date.now() + GLD_HAGGLE_MS };
    for (const [x, v] of Object.entries(S.deal)) if (v.u < Date.now()) delete S.deal[x];
    out = { win: win ? 1 : 0 };
    console.log('[guild] haggle', id, s.id, win ? 'win' : 'lose');
  } else if (op === 'sell') {   // лорд продаёт купцу (клиент уже снял ношу; сколько не взято — вернёт в руки)
    const g = String(d.g || ''), n0 = int(d.n, 1e6);
    if (!GLD_GOODS.includes(g) || !n0) return { ...view(), ok: false, err: 'bad' };
    const p = me.pb[g];
    if (!(p > 0)) return { ...view(), ok: false, err: 'full' };
    const n = Math.min(n0, Math.floor(s.g / p), GLD_MAX_N - (s.st[g] || 0));
    if (n < 1) return { ...view(), ok: false, err: 'crown' };
    const cost = n * p;
    s.g -= cost; s.st[g] = (s.st[g] || 0) + n; s.bought += cost;
    out = { g, n, cost };
    console.log('[guild] sell', id, '->', s.id, g, n, cost);
  } else if (op === 'buy') {   // лорд покупает у купца (клиент спишет золото из кошеля и положит товар в руки)
    const g = String(d.g || ''), n0 = int(d.n, 1e6);
    if (!GLD_GOODS.includes(g) || !n0) return { ...view(), ok: false, err: 'bad' };
    const n = Math.min(n0, s.st[g] || 0);
    if (n < 1) return { ...view(), ok: false, err: 'none' };
    const cost = n * me.ps[g];
    s.st[g] -= n; s.g += cost; s.sold += cost;
    out = { g, n, cost };
    LAST.set(id, { sid: s.id, g, n, c: cost, at: Date.now() });
    console.log('[guild] buy', id, '<-', s.id, g, n, cost);
  } else if (op === 'undo') {   // покупка не оплатилась на клиенте — товар и золото назад
    const L = LAST.get(id);
    if (!L || L.sid !== s.id || Date.now() - L.at > 60000 || L.c > s.g) return { ...view(), ok: false, err: 'bad' };
    LAST.delete(id);
    s.st[L.g] = (s.st[L.g] || 0) + L.n; s.g -= L.c; s.sold -= L.c;
  } else return { ...view(), ok: false, err: 'bad' };
  dirty = true;
  syncOut(s);
  return { ...view(), ...out };
}

// LOW-Q (Дрон 26.11): реальная цена рынка m — самый дешёвый живой лот товара g на прилавках (0 — товара нет)
function lowP(m, g) {
  let lo = 0;
  for (const l of H.mkt().lots) if (l.m === m && l.g === g && l.n > 0 && l.p > 0 && (!lo || l.p < lo)) lo = l.p;
  return lo;
}
// Олег 20.10: доска котировок рынка m: цены, товар у купцов и на прилавке игроков, из чего сложилась цена, история за сутки
function board(m) {
  const ms = list(m), pr = ms.map(prices), lots = H.mkt().lots.filter((l) => l.m === m && !l.gm && l.n > 0);
  const g = {};
  for (const k of GLD_GOODS) {
    const own = lots.filter((l) => l.g === k);
    const pb = pr.map((x) => x.pb[k]).filter((v) => v > 0);
    g[k] = { f: Math.round(fair(m, k) * 10) / 10, buy: pb.length ? Math.max(...pb) : 0, sell: Math.min(...pr.map((x) => x.ps[k])),
      gn: ms.reduce((a, x) => a + (x.st[k] || 0), 0), pn: own.reduce((a, l) => a + l.n, 0), pl: own.length ? Math.min(...own.map((l) => l.p)) : 0, lo: lowP(m, k), ln: lots.filter((l) => l.g === k).length };
  }
  const ph = phase(m);
  return { m, ph, reg: GLD_REGION[m] || 1, tod: GLD_TOD[ph] || 1, crowd: crowd(m), k: Math.round(mood(m) * 100) / 100, home: GLD_HOME[m] || '', g, h: (S.hist && S.hist[m]) || [], hl: (S.hl && S.hl[m]) || [] };
}

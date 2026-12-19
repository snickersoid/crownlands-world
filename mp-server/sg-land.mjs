// LAND-SHOP 09.11.2026 (Джарвис): покупка владения (и замка) в Оружейной — за CROWN игрового счёта, TON и голду Crownville 1.0
// по ценам пресейла. Единый реестр владельцев — lands.db бота пресейла на 46 (API: /root/work/shop-grades/API-land.md).
// Игра — витрина и касса, продажу фиксирует только 46; владение в мире выдаёт applyOwners (new-lands.mjs, как перенос пресейла).
//   crown: reserve на 46 → nlSpendLand (реальные центы CROWN, 50% сгорает, рефералка — spendP/refPay, как с паков) → commit;
//          отказ commit с refund:true → nlRefundLand; сеть упала — p.landPend, фон повторяет commit (тот же hold, повтор безопасен).
//   ton:   order на 46 (счёт, tx для TonConnect) → игрок платит на PAY_WALLET → 46 сверяет блокчейн → вебхук /nl/land-hook.
//   gold1: buy-gold / castle-gold на 46 (мост голды 1.0 там; секрет моста на 136 не нужен).
// Env: LAND_GAME_SECRET (без него земля в магазине выключена), LAND_API_URL (база …/internal/land), LAND_SHOP=0 — выключить.
// Открытие — вместе с магазином грейдов (SHOP_STOP / SG_SHOP_OPEN, sgShopStopped).
import crypto from 'crypto';

let D = null;   // { S, DOMAINS, ce, plog, save, applyOwners, stopped }
const SEC = () => String(process.env.LAND_GAME_SECRET || '');
const API = () => String(process.env.LAND_API_URL || 'https://test.crownville.online/lands/internal/land').replace(/\/+$/, '');
export const landShopOn = () => !!SEC() && process.env.LAND_SHOP !== '0';
const err = (e, x) => ({ ok: false, error: e, ...(x || {}) });
const TG = /^[0-9]{3,20}$/;
const fmt = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const tonTxt = (n) => String(Math.round((Number(n) || 0) * 100) / 100).replace('.', ',');

async function call(path, body, ms = 12000) {
  const opt = { method: body ? 'POST' : 'GET', headers: { 'x-land-secret': SEC(), 'content-type': 'application/json' }, signal: AbortSignal.timeout(ms) };
  if (body) opt.body = JSON.stringify(body);
  let r;
  try { r = await fetch(API() + '/' + path, opt); } catch (e) { console.warn('[land] ' + path.split('?')[0] + ': сеть', e && e.message); return err('network'); }
  let j = null; try { j = await r.json(); } catch (_) { j = null; }
  if (r.status === 403) { console.warn('[land] 46 ответил 403', j && j.error); return err('land_off'); }
  if (!j || typeof j !== 'object') return err('network');
  if (r.status >= 500) return err('network');
  return j;
}

// ── список с 46: кэш по игроку 12 с, перед покупкой — всегда свежий ──
const CACHE = new Map();
async function listOf(tgid, force) {
  const c = CACHE.get(tgid), t = Date.now();
  if (!force && c && t - c.at < 12000) return c.j;
  const j = await call('list?tgid=' + encodeURIComponent(tgid));
  if (j && j.ok) { CACHE.set(tgid, { at: t, j }); if (CACHE.size > 500) CACHE.delete(CACHE.keys().next().value); }
  return j;
}
const myDomain = (id) => { const S = D.S(); for (const k in S.domains) if (S.domains[k] && S.domains[k].o === String(id)) return Number(k); return -1; };
const nameOf = (tg) => { const S = D.S(), x = S.players[String(tg)]; return x && x.name ? String(x.name).slice(0, 24) : ''; };

function view(p, j) {
  const S = D.S(), me = String(p.id), my = myDomain(me);
  const domains = (j.domains || []).map((x) => {
    const dm = D.DOMAINS[x.id]; if (!dm || dm.dep) return null;
    const loc = S.domains[x.id] || null;
    let st = x.status === 'sold' ? 'sold' : x.status === 'held' ? 'held' : 'free';
    let own = x.owner ? String(x.owner) : '';
    if (loc && loc.o) { st = 'sold'; own = own || String(loc.o); }   // занято в мире (в т.ч. старой покупкой тестера) — не продаём
    const mine = own === me || (st === 'held' && !!x.mine);
    return { id: x.id, name: (loc && loc.nm) || x.title || x.name || dm.name, region: dm.region, n: dm.n, coast: !!dm.coast, tier: dm.tier,
      gold: Number(x.gold) || 0, ton: Number(x.ton) || 0, crown: Number(x.crown) || 0, st, mine,
      owner: st === 'sold' && !mine ? (nameOf(own) || 'Lord') : '', castle: !!x.castle };
  }).filter(Boolean);
  const m = j.me || {};
  return {
    on: true, open: !!j.open && !D.stopped(p.id), stop: D.stopped(p.id),   /* SG-THREE 09.11: по игроку */ sale: !!j.open, goldOk: !!j.goldOk, tonOk: !!j.tonOk, rate: Number(j.rate) || 0,
    castle: j.castle || null, holdMin: j.holdMin || 5, domains,
    my: my >= 0 ? my : (m.status === 'sold' ? Number(m.domain) || -1 : -1),
    myCastle: !!m.castle, castlePending: !!m.castlePending,
    ord: p.landOrd || null, pend: p.landPend ? { kind: p.landPend.kind, domain: p.landPend.domain } : null,
  };
}

// ── выдача владения в мире (вебхук 46 и свежий список после покупки) ──
async function syncOwners(tgid) {
  const j = await listOf(tgid || '0', true);
  if (!j || !j.ok) return false;
  const rows = (j.domains || []).filter((x) => x.status === 'sold' && TG.test(String(x.owner || ''))).map((x) => ({ domain: x.id, tgid: String(x.owner), castle_at: x.castle ? 1 : null, via: x.via || '', title: x.title || '' }));
  apply(rows, 'список 46');
  return true;
}
function apply(rows, src) {
  try { D.applyOwners(rows, src); } catch (e) { console.error('[land] applyOwners', e && e.message); }
  const S = D.S();
  for (const r of rows) {   // весть покупателю, ждавшему оплату TON
    const p = S.players[String(r.tgid)], o = p && p.landOrd;
    if (!o) continue;
    const done = o.kind === 'castle' ? !!r.castle_at && Number(r.domain) === myDomain(p.id) : Number(r.domain) === Number(o.domain) && S.domains[r.domain] && S.domains[r.domain].o === String(p.id);
    if (done) { D.plog(p, o.kind === 'castle' ? '🏰 Замок на вашем владении оплачен (TON) — он уже стоит в мире.' : `🏰 Владение «${D.DOMAINS[r.domain] ? D.DOMAINS[r.domain].name : r.domain}» ваше — оплата TON получена.`); delete p.landOrd; }
  }
  D.save();
}

const busy = new Set();
async function locked(p, fn) {
  const k = String(p.id); if (busy.has(k)) return err('land_busy');
  busy.add(k);
  try { return await fn(); } finally { busy.delete(k); }
}
function gate(p) {
  if (!landShopOn()) return err('land_off');
  if (D.stopped(p.id)) return err('shop_stop');   // SG-THREE 09.11: тестерам SG_SHOP_TESTERS открыто
  if (!TG.test(String(p.id))) return err('bad_tgid');
  if (p.landPend) return err('land_wait');
  return null;
}
// SKEPTIC 09.11: курс пула — спот (резервы DeDust); крупной покупкой CROWN его можно на минуты сдвинуть вниз и купить владение дешевле.
// Если курс брони 46 ниже сглаженного курса игры (CE-PEG, к средней за 24 ч) больше чем на LAND_RATE_DEV (по умолчанию 20%) — продажу за CROWN не делаем.
const RDEV = () => { const v = Number(process.env.LAND_RATE_DEV); return Number.isFinite(v) && v >= 0 ? v : 0.2; };
function rateMoved(ce, r) {
  const dv = RDEV(); if (!(dv > 0) || !(Number(r) > 0) || !ce || !ce.pegView) return 0;
  let pv = null; try { pv = ce.pegView(); } catch (_) { pv = null; }
  const cpg = pv && pv.on ? Number(pv.cpg) || 0 : 0;
  return cpg > 0 && Number(r) < cpg * (1 - dv) ? cpg : 0;
}
const nonceOf = (d) => String((d && d.nonce) || crypto.randomBytes(5).toString('hex')).replace(/[^a-zA-Z0-9]/g, '').slice(0, 20) || crypto.randomBytes(5).toString('hex');

// CROWN: бронь уже получена — списать с игрового счёта и подтвердить на 46
async function payHold(p, h, kind, shown) {
  const ce = D.ce();
  if (shown > 0 && h.crown > shown * 1.02 + 1) { await call('release', { tgid: String(p.id), hold: h.id }); return err('price_changed', { crown: h.crown }); }
  const pg = rateMoved(ce, h.rate);
  if (pg) { await call('release', { tgid: String(p.id), hold: h.id }); console.warn('[land] курс пула', h.rate, 'ниже курса игры', pg, '— CROWN-покупка отклонена', p.id); return err('no_rate', { moved: true }); }
  const cents = Math.round(Number(h.crown) * 100);
  if (!(cents > 0)) { await call('release', { tgid: String(p.id), hold: h.id }); return err('no_rate'); }
  const sp = ce.nlSpendLand(p.id, cents, 'land:' + h.id);
  if (!sp || !sp.ok) { await call('release', { tgid: String(p.id), hold: h.id }); return err('no_crown', { need: cents }); }
  if (!sp.dup) p.landPend = { hold: h.id, kind, domain: h.domain, cents, br: sp.br || null, burn: sp.burn || 0, at: Date.now(), exp: h.expires_at || 0, n: 0 };
  else if (!p.landPend) p.landPend = { hold: h.id, kind, domain: h.domain, cents, br: null, burn: 0, at: Date.now(), exp: h.expires_at || 0, n: 0 };
  D.save(); try { if (D.flush) D.flush(); } catch (e) { console.error('[land] flush', e && e.message); }
  return finish(p);
}
async function finish(p) {
  const pd = p.landPend; if (!pd) return { ok: true };
  const c = await call('commit', { tgid: String(p.id), hold: pd.hold, spent: pd.cents / 100 });
  const dn = D.DOMAINS[pd.domain] ? D.DOMAINS[pd.domain].name : String(pd.domain);
  if (c.ok) {
    delete p.landPend;
    D.plog(p, pd.kind === 'castle' ? `🏰 Замок на владении «${dn}» куплен за ${fmt(pd.cents / 100)} CROWN.` : `🏰 Владение «${dn}» куплено за ${fmt(pd.cents / 100)} CROWN с игрового счёта.`);
    await syncOwners(String(p.id));
    console.log('[land] CROWN', p.id, pd.kind, pd.domain, pd.cents / 100, 'бронь', pd.hold, 'ok');
    return { ok: true, kind: pd.kind, domain: pd.domain, cur: 'crown', paid: pd.cents };
  }
  if (c.refund || c.error === 'hold_bad') {
    const ce = D.ce();
    try { ce.nlRefundLand(p.id, pd.cents, 'land:' + pd.hold, pd.br, pd.burn); } catch (e) { console.error('[land] возврат', p.id, pd.hold, e && e.message); return err('land_wait'); }
    delete p.landPend; D.save();
    D.plog(p, `↩️ Покупка ${pd.kind === 'castle' ? 'замка' : `владения «${dn}»`} не подтверждена (${c.error}) — ${fmt(pd.cents / 100)} CROWN возвращены на счёт.`);
    console.warn('[land] возврат CROWN', p.id, pd.hold, c.error);
    return err(c.error || 'hold_bad', { refunded: true });
  }
  pd.n = (pd.n || 0) + 1; pd.last = Date.now(); D.save();
  console.warn('[land] commit не прошёл, повтор позже', p.id, pd.hold, c.error);
  return err('land_wait');
}

function checkLocal(p, dom) {
  const dm = D.DOMAINS[dom]; if (!dm || dm.dep) return err('land_bad');
  const my = myDomain(p.id);
  if (my >= 0) return err('land_have');
  const S = D.S(); if (S.domains[dom] && S.domains[dom].o !== String(p.id)) return err('land_taken');
  return null;
}

async function buy(p, d, kind) {
  const g0 = gate(p); if (g0) return g0;
  const cur = String(d.cur || ''); if (!['crown', 'ton', 'gold1'].includes(cur)) return err('bad_cur');
  const tgid = String(p.id), name = String(p.name || '').slice(0, 24);
  let dom = -1;
  if (kind === 'land') { dom = Math.floor(Number(d.domain)); const b = checkLocal(p, dom); if (b) return b; }
  else { dom = myDomain(p.id); if (dom < 0) return err('castle_no'); }
  const j = await listOf(tgid, true);   // перепроверка по 46 при покупке
  if (!j || !j.ok) return err(j && j.error ? j.error : 'network');
  if (!j.open) return err('land_closed');
  let x = null;
  if (kind === 'land') {
    x = (j.domains || []).find((z) => Number(z.id) === dom); if (!x) return err('land_bad');
    if (x.status === 'sold' || (x.status === 'held' && !x.mine)) return err('land_taken');
    if (j.me && Number(j.me.domain) > 0 && j.me.status === 'sold') return err('land_have');
  } else {
    if (!j.me || Number(j.me.domain) !== dom || j.me.status !== 'sold') return err('castle_no');
    if (j.me.castle) return err('castle_have');
  }
  const price = kind === 'land' ? x : j.castle || {};
  if (cur === 'crown') {
    const ce = D.ce();
    if (!ce || !ce.on(p.id) || !ce.nlSpendLand) return err('no_crown_econ');
    if (!(Number(price.crown) > 0)) return err('no_rate');
    const shown = Number(d.crown) || 0;
    if (shown > 0 && Number(price.crown) > shown * 1.02 + 1) return err('price_changed', { crown: price.crown });
    const op = 'lg:' + tgid + ':' + kind + ':' + dom + ':' + nonceOf(d);
    const rv = await call('reserve', { tgid, kind, domain: dom, op, name });
    if (!rv.ok) return err(rv.error || 'network');
    return payHold(p, rv.hold, kind, shown);
  }
  if (cur === 'ton') {
    if (!j.tonOk) return err('ton_off');
    const wallet = String(d.wallet || '').slice(0, 80);
    const o = await call('order', { tgid, kind, domain: dom, wallet, connect: !!wallet, name, cur: 'TON' });
    if (!o.ok) return err(o.error || 'network');
    p.landOrd = { id: o.order.id, kind, domain: dom, amount: o.order.amount, exp: o.order.expires_at, comment: o.order.comment, code: o.order.code, wallet: o.wallet || '' };
    D.save();
    console.log('[land] счёт TON', tgid, kind, dom, o.order.amount, 'счёт', o.order.id);
    return { ok: true, cur: 'ton', order: p.landOrd, tx: o.tx || null };
  }
  // gold1 — списание голды Crownville 1.0 мостом на 46
  if (!j.goldOk) return err('gold_off');
  const r = await call(kind === 'castle' ? 'castle-gold' : 'buy-gold', kind === 'castle' ? { tgid, name } : { tgid, domain: dom, name }, 45000);
  if (!r.ok) return err(r.error || 'network', r.have != null ? { have: r.have } : {});
  const dn = D.DOMAINS[dom] ? D.DOMAINS[dom].name : String(dom);
  D.plog(p, kind === 'castle' ? `🏰 Замок на владении «${dn}» куплен за ${fmt(price.gold)} голды Crownville 1.0.` : `🏰 Владение «${dn}» куплено за ${fmt(price.gold)} голды Crownville 1.0.`);
  await syncOwners(tgid);
  console.log('[land] голда 1.0', tgid, kind, dom, 'ok');
  return { ok: true, cur: 'gold1', kind, domain: dom };
}

export function landInit(dep) {
  D = dep;
  console.log('[land] земля в магазине: ' + (landShopOn() ? 'включена, 46 = ' + API().replace(/^(https?:\/\/[^/]+).*$/, '$1') : 'выключена (нет LAND_GAME_SECRET или LAND_SHOP=0)'));
  // фон: повтор commit зависших CROWN-покупок и проверка счетов TON
  setInterval(() => {
    if (!landShopOn()) return;
    const S = D.S(); if (!S || !S.players) return;
    for (const id in S.players) {
      const p = S.players[id];
      if (p.landPend && !busy.has(id) && Date.now() - (p.landPend.last || 0) > 25000) void locked(p, () => finish(p)).catch((e) => console.error('[land] фон', e && e.message));
      if (p.landOrd && Number(p.landOrd.exp) && Date.now() > Number(p.landOrd.exp) + 3 * 3600e3) { delete p.landOrd; }   // старый счёт: 46 засчитает позднюю оплату сам, вебхук выдаст
    }
  }, 30000).unref?.();
}

export function landOps() {
  return {
    /** Витрина: владения с ценами в CROWN / TON / голде 1.0, статус, мои владение/замок, висящий счёт TON. */
    async land_list(p) {
      if (!landShopOn()) return { ok: true, land: { on: false } };
      const j = await listOf(String(p.id), false);
      if (!j || !j.ok) return err(j && j.error ? j.error : 'network');
      return { ok: true, land: view(p, j) };
    },
    /** { domain, cur: 'crown'|'ton'|'gold1', crown?: цена, которую видел игрок, nonce?, wallet? } */
    land_buy(p, d) { return locked(p, () => buy(p, d || {}, 'land')); },
    /** Замок на своём владении: { cur, crown?, nonce?, wallet? } */
    land_castle(p, d) { return locked(p, () => buy(p, d || {}, 'castle')); },
    /** Проверить счёт TON / довести зависшую CROWN-покупку. */
    async land_check(p) {
      if (!landShopOn()) return err('land_off');
      if (p.landPend) { const r = await locked(p, () => finish(p)); if (!r.ok) return r; }
      const o = p.landOrd;
      if (o) {
        const s = await call('order-status', { tgid: String(p.id), id: o.id });
        if (s.ok && s.order && s.order.status === 'paid') await syncOwners(String(p.id));
        else if (s.ok && s.order && s.order.status === 'expired' && myDomain(p.id) < 0) { delete p.landOrd; D.save(); return { ok: true, order: { ...o, status: 'expired' } }; }
        return { ok: true, order: p.landOrd ? { ...o, status: s.ok && s.order ? s.order.status : 'pending' } : { ...o, status: 'paid' } };
      }
      return { ok: true, order: null };
    },
    /** Забыть счёт TON на экране (на 46 он истечёт сам; поздняя оплата всё равно засчитается вебхуком). */
    land_forget(p) { delete p.landOrd; return { ok: true }; },
  };
}

/** Вебхук 46 → игра: { event:'owners', seq, owners:[{domain,tgid,castle_at,…}] } с X-Land-Secret. Возвращает { code, body }. */
export function landHook(headers, d) {
  const s = SEC(), got = String((headers && headers['x-land-secret']) || '');
  if (!s) return { code: 403, body: { ok: false, error: 'off' } };
  const a = Buffer.from(crypto.createHash('sha256').update(got).digest()), b = Buffer.from(crypto.createHash('sha256').update(s).digest());
  if (!crypto.timingSafeEqual(a, b)) return { code: 403, body: { ok: false, error: 'forbidden' } };
  if (!d || d.event !== 'owners' || !Array.isArray(d.owners)) return { code: 400, body: { ok: false, error: 'bad_body' } };
  const rows = d.owners.filter((r) => r && TG.test(String(r.tgid || '')) && Number.isFinite(Number(r.domain))).slice(0, 200);
  apply(rows, 'вебхук 46 #' + (Number(d.seq) || 0));
  CACHE.clear();
  return { code: 200, body: { ok: true, n: rows.length } };
}

// SG-CORE 09.11.2026 (Джарвис): серверные операции грейдового магазина «Новых Земель».
// Подключается из new-lands.mjs: Object.assign(OPS, sgOps(dep)); в meView — ...sgView(p).
// Каталог и формулы — ./shop-grades.mjs (источник истины), перекрытия — <dataDir>/shop-grades.json (перечитывается сам).
// Валюта: режим CROWN (ce.on) — реальные центы CROWN без курса (ce.nlSpendR); иначе Gold мира p.gold (1 gold = 1 цент).
// SHOP_STOP: закрыто, пока SHOP_STOP в new-lands.mjs = true. Для тестов песочницы: env SG_SHOP_OPEN=1 (на бете не ставить).
import fs from 'fs';
import crypto from 'crypto';   // ENCH 10.11: бросок заточки
import * as SG from './shop-grades.mjs';
import { vgKeyId, vgMax, vgOwns } from './vgear.mjs';   // VGEAR 11.11: «Доспех Странника» — предел заточки

let D = null;   // зависимости из new-lands.mjs
let ovMt = -1, ovAt = 0, cbOn = true;   // PVP-LAT 25.11: cbOn — "combat" из shop-grades.json (как в sg-combat.mjs)
function ovRefresh() {
  const t = Date.now(); if (t - ovAt < 5000) return; ovAt = t;
  const f = D && D.dataDir ? D.dataDir + '/shop-grades.json' : null; if (!f) return;
  let mt = 0; try { mt = fs.statSync(f).mtimeMs; } catch (_) {}
  if (mt === ovMt) return; ovMt = mt;
  if (!mt) { SG.sgSetOverrides({}); cbOn = true; return; }
  try { const o = JSON.parse(fs.readFileSync(f, 'utf8')); cbOn = !(o && o.combat === false); SG.sgSetOverrides(o); console.log('[sg] перекрытия shop-grades.json: ' + JSON.stringify(SG.sgOverrides()).slice(0, 200) + ' combat=' + cbOn); }   // PVP-LAT 25.11: флаг боя — клиенту (grades.cb), магазин не открывает
  catch (e) { console.error('[sg] shop-grades.json:', e && e.message); }
}
const stopped = () => !!(D && D.shopStop()) && process.env.SG_SHOP_OPEN !== '1';
// SG-THREE 09.11: магазин сначала «для нас троих» — env SG_SHOP_TESTERS (tg id через запятую, по умолчанию пусто).
// Тестерам открыто всё (грейды, товары, сеты, земля, Хозтовары, купола, двойник), остальным — как при SHOP_STOP.
let tstRaw = null, tstSet = new Set();
const testers = () => { const r = String(process.env.SG_SHOP_TESTERS || ''); if (r !== tstRaw) { tstRaw = r; tstSet = new Set(r.split(/[\s,;]+/).filter((x) => /^\d{3,15}$/.test(x))); } return tstSet; };
const stoppedFor = (id) => stopped() && !(id != null && testers().has(String(id)));
const arms = (p) => { if (!p.sgEnch) sgMigrate(p); return p.arms && typeof p.arms === 'object' ? p.arms : (p.arms = {}); };   // ENCH 10.11: перенос подуровней — при первом обращении
const armsEq = (p) => (p.armsEq && typeof p.armsEq === 'object' ? p.armsEq : (p.armsEq = { w: null, b: null }));
// MERCH-ALL 11.11: неудачная заточка — один переключатель. SG_ENCH_FAIL=keep: вещь остаётся на своей заточке, сгорает только свиток (решение Олега 10.11);
// не задан / reset: заточка сбрасывается до +0 (ENCHRESET Дрона 11.11).
const ENCH_KEEP = () => String(process.env.SG_ENCH_FAIL || '').trim().toLowerCase() === 'keep';
const sgg = (p) => { const g = p.sgGoods && typeof p.sgGoods === 'object' ? p.sgGoods : (p.sgGoods = {}); g.n = g.n || {}; g.buf = g.buf || {}; g.own = g.own || {}; g.eq = g.eq || {}; g.bp = g.bp && typeof g.bp === 'object' ? g.bp : {}; g.bpWh = g.bpWh && typeof g.bpWh === 'object' ? g.bpWh : {}; g.gw = Array.isArray(g.gw) ? g.gw : []; g.hyWh = g.hyWh && typeof g.hyWh === 'object' ? g.hyWh : {}; g.ge = g.ge && typeof g.ge === 'object' ? g.ge : {}; return g; };   // ALLENCH 11.11: ge — заточка обычных вещей { 'w:sword1': 5 }   // HY-WH 11.11: hyWh — HydraNFT на складе { тип: шт }   // GEAR-WH 11.11: gw — обычные вещи на складе ('w:id')   // SCROLL 11.11: bpWh — свитки на складе

// ═══ ENCH 10.11 (Джарвис): перенос купленного и журнал заточек ═══
// Перенос (DESIGN §ENCH): прежний 'g:bow:C7' → 'g:bow:C+6', 'g:bow:E*' → 'g:bow:E'. Одна вещь на тип и грейд: если сошлись две
// (E1 и E5 → «без грейда», C1 и C5 → C), остаётся с большей заточкой (гравировка — с любой, у которой была), остальные — в p.sgEnch.drop.
// Балансы, CROWN и чертежи не трогаются, ничего не возвращается. Идемпотентно: p.sgEnch = { v: 1, t, moved, drop }.
export function sgMigrate(p) {
  if (!p || typeof p !== 'object') return 0;
  if (p.sgEnch && p.sgEnch.v === 1) return 0;
  const a = p.arms && typeof p.arms === 'object' ? p.arms : (p.arms = {});
  if (!Object.keys(a).length) return 0;   // нечего переносить — без метки (купит уже по-новому)
  const e = p.armsEq && typeof p.armsEq === 'object' ? p.armsEq : null;
  const out = {}, map = {}, drop = [];
  let moved = 0;
  for (const k of Object.keys(a)) {
    const nk = SG.sgLegacy(k);
    if (!nk) { out[k] = a[k]; continue; }   // не грейд — не трогаем
    if (nk !== k) moved++;
    const g = SG.sgParse(nk), rec = { ...a[k] };
    if (nk !== k) rec.was = k;
    map[k] = g.base;
    const prev = Object.keys(out).find((x) => { const q = SG.sgParse(x); return q && q.base === g.base; });
    if (prev) {
      const pg = SG.sgParse(prev);
      if (g.e > pg.e) { if (!rec.eng && out[prev].eng) rec.eng = out[prev].eng; drop.push(out[prev].was || prev); delete out[prev]; out[nk] = rec; }
      else { if (!out[prev].eng && rec.eng) out[prev].eng = rec.eng; drop.push(k); }
    } else out[nk] = rec;
  }
  for (const k in map) map[k] = Object.keys(out).find((x) => { const q = SG.sgParse(x); return q && q.base === map[k]; }) || null;   // база → оставшаяся вещь
  p.arms = out;
  if (e) for (const s of ['w', 'b']) if (e[s] && Object.prototype.hasOwnProperty.call(map, e[s])) e[s] = map[e[s]];
  p.sgEnch = { v: 1, t: Date.now(), moved, ...(drop.length ? { drop } : {}) };
  if (moved || drop.length) console.log(`[sg] ENCH перенос ${p.id}: ${JSON.stringify(Object.keys(map).map((k) => k + '→' + map[k]))}${drop.length ? ' убрано (дубль): ' + drop.join(',') : ''}`);
  return moved + drop.length;
}
// ═══ ITEMS-2011 20.11.2026 (Дрон: «убери из игры заточки; убери все заточки с уже заточенных вещей»): сброс у всех при каждом старте (идемпотентно) ═══
// Заточка обычных вещей sgGoods.ge — пусто; свитки в сумке, на складе и ждущие в телах (bp, bpWh, merch.bpP) — убраны; грейд 'g:bow:C+6' → 'g:bow:C' (надетое — тоже).
// CROWN, вещи и грейды не трогаются, ничего не возвращается. Что снято — в mp-data/items-2011-reset.jsonl (для сверки и отката).
export function sgItemsReset(p) {
  if (!p || typeof p !== 'object') return 0;
  const rec = {}; let n = 0;
  const g = p.sgGoods && typeof p.sgGoods === 'object' ? p.sgGoods : null;
  if (g) for (const f of ['ge', 'bp', 'bpWh']) if (g[f] && typeof g[f] === 'object' && Object.keys(g[f]).length) { rec[f] = g[f]; n += Object.keys(g[f]).length; g[f] = {}; }
  const m = p.merch && typeof p.merch === 'object' ? p.merch : null;
  if (m && Array.isArray(m.bpP) && m.bpP.length) { rec.bpP = m.bpP; n += m.bpP.length; m.bpP = []; }
  const a = p.arms && typeof p.arms === 'object' ? p.arms : null;
  if (a) for (const k of Object.keys(a)) {
    const q = SG.sgParse(k); if (!q || !(q.e > 0)) continue;
    const nk = SG.sgId(q.kind, q.L, 0);
    if (a[nk]) continue;   // такая же +0 уже есть — не сливаем, оставляем как есть (заточка всё равно не действует)
    a[nk] = a[k]; delete a[k]; (rec.arms = rec.arms || []).push(k + '>' + nk); n++;
    const e = p.armsEq && typeof p.armsEq === 'object' ? p.armsEq : null;
    if (e) for (const s2 of ['w', 'b']) if (e[s2] === k) e[s2] = nk;
  }
  if (n) try { if (D && D.dataDir) fs.appendFileSync(D.dataDir + '/items-2011-reset.jsonl', JSON.stringify({ t: Date.now(), id: String(p.id), ...rec }) + '\n'); } catch (_) {}
  return n;
}
/** Перенос у всех игроков (после загрузки состояния). */
export function sgMigrateAll() {
  let n = 0, pl = 0; try { const S = D && D.S ? D.S() : null; if (!S || !S.players) return -1; for (const id in S.players) { const r = sgMigrate(S.players[id]); if (r) { n += r; pl++; } } } catch (e) { console.error('[sg] ENCH перенос', e && e.message); }
  console.log(`[sg] ENCH перенос подуровней: игроков ${pl}, вещей ${n}`);
  try { const S = D && D.S ? D.S() : null; let r = 0, rp = 0; if (S && S.players) for (const id in S.players) { const x = sgItemsReset(S.players[id]); if (x) { r += x; rp++; } } console.log(`[sg] ITEMS-2011 сброс заточек и свитков: игроков ${rp}, записей ${r}`); } catch (e) { console.error('[sg] ITEMS-2011', e && e.message); }
  return n;
}
function enchJournal(rec) { try { if (D && D.dataDir) fs.appendFile(D.dataDir + '/sg-enchant.jsonl', JSON.stringify(rec) + '\n', () => {}); } catch (_) {} }
/** Бросок заточки: true с вероятностью pct% (crypto, 0…9999). */
const enchRoll = () => crypto.randomInt(0, 10000);
const fmtC = (c) => (Math.round(c) / 100).toLocaleString('ru-RU').replace(/ /g, ' ');
// Лог: русский текст + ключ/параметры для перевода на клиенте (t(k, a)).
function slog(p, k, a, ru) { D.plog(p, ru); try { if (p.log && p.log[0]) { p.log[0].k = k; p.log[0].a = a; } } catch (_) {} }

/** Списать cents (центы CROWN реальные) или столько же Gold мира. Возвращает { ok, cur:'crown'|'crownA', c } или { ok:false, error, need }. */
function pay(p, cents, why) {
  cents = Math.round(cents);
  if (!(cents >= 0) || !Number.isSafeInteger(cents)) return { ok: false, error: 'bad_amount' };
  if (cents === 0) return { ok: true, cur: 'none', c: 0 };
  const ce = D.ce();
  if (ce && ce.on(p.id)) {
    const op = 'sg:' + why + ':' + p.id + ':' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    let r;
    if (ce.nlSpendR) r = ce.nlSpendR(p.id, cents, 'nl', op);
    else r = ce.nlSpend(p.id, cents / 100 / (ce.pegK ? ce.pegK() : 1), 'nl', op);   // запасной путь: через курс, ±1 цент
    return r && r.ok ? { ok: true, cur: 'crown', c: cents } : { ok: false, error: 'no_crown', need: cents };
  }
  if (!(p.crownA >= cents)) return { ok: false, error: 'no_crownA', need: cents };   // CE-NOGOLD2: счёт мира = crownA (центы CROWN в якорных единицах)
  p.crownA -= cents; D.S().treasury.crownA += cents;
  return { ok: true, cur: 'crownA', c: cents };
}
const money = (r) => (r.cur === 'crownA' ? `${fmtC(r.c * 100)} G` : `${fmtC(r.c)} CROWN`);
/** SG-FIX 09.11: облик/броня засчитываются в сеты, только если они есть в профиле игрока (surv:owned, server.mjs ownedOf). */
function lookOk(p, v) {
  if (!v) return null; const s = String(v).slice(0, 48);
  let o = null; try { o = D && D.ownedOf ? D.ownedOf(p.id) : null; } catch (_) { o = null; }
  return o && typeof o.has === 'function' && o.has(s) ? s : null;
}
const hyOf = (p) => { try { const h = D.hydraOf ? D.hydraOf(p.id) : null; return (h && h.items) || {}; } catch (_) { return {}; } };
// HY-WH 11.11 (Дрон): HydraNFT — физические вещи: на склад и обратно можно, выкинуть и передать нельзя. Склад не больше, чем есть всего.
const hyWhOf = (p) => { const w = sgg(p).hyWh, h = hyOf(p), o = {}; for (const k in w) { const n = Math.min(Math.floor(Number(w[k]) || 0), Math.floor(Number(h[k]) || 0)); if (n > 0) o[k] = n; } return o; };
const hyBag = (p) => { const h = hyOf(p), w = hyWhOf(p), o = {}; for (const k in h) { const n = Math.floor(Number(h[k]) || 0) - (w[k] || 0); if (n > 0) o[k] = n; } return o; };

export function sgInit(dep) { D = dep; ovRefresh(); setInterval(ovRefresh, 5000).unref?.(); setTimeout(sgMigrateAll, 0); }   // ENCH 10.11: перенос после load() (nlInit грузит состояние сразу после sgInit)

/** Состояние игрока для клиента (в meView). */
export function sgView(p) {
  ovRefresh();
  const a = arms(p), e = armsEq(p), g = sgg(p), t = Date.now();
  const buf = {}; for (const k in g.buf) if (g.buf[k] > t) buf[k] = g.buf[k];
  const set = SG.setOf({ w: e.w, b: e.b, skin: lookOk(p, e.skin), armor: lookOk(p, e.armor), ge: g.ge || {} }, hyBag(p));   // SETENCH 11.11: сеты по заточке   // HY-WH 11.11: со склада сет не собирается   // SG-FIX 09.11: старые записи тоже перепроверяются
  return {
    arms: a, armsEq: { w: e.w || null, b: e.b || null, skin: e.skin || null, armor: e.armor || null },
    sgGoods: { n: g.n, buf, own: Object.keys(g.own), eq: g.eq, bp: g.bp, bpWh: g.bpWh, gw: g.gw, hyWh: hyWhOf(p), ge: g.ge },   // ALLENCH 11.11   // HY-WH 11.11   // GEAR-WH 11.11   // SCROLL 11.11: bpWh — свитки на складе   // ENCH 10.11: bp — чертежи { 'D4': n }
    sgSet: { active: set.active, buff: set.buff, list: set.list.map((x) => ({ id: x.id, have: x.have, total: x.total, missing: x.missing, ok: x.ok })) },
    grades: { ...SG.sgOverrides(), ver: SG.SG_VER, stop: stoppedFor(p.id), cb: cbOn ? 1 : 0 },   // PVP-LAT 25.11: cb — бой по грейдам (клиент kingdom-world sgS)   // SG-THREE 09.11: по игроку
  };
}

export function sgOps() {
  return {
    /** Покупка грейда { item: 'g:bow:C7', trade?: 'g:bow:C3' } — цена только из каталога. */
    grade_buy(p, d) {
      if (stoppedFor(p.id)) return { ok: false, error: 'shop_stop' };   // SG-THREE 09.11: тестерам открыто
      ovRefresh();
      const g = SG.sgParse(d.item); if (!g || g.e || d.item !== g.id) return { ok: false, error: 'bad_item' };   // ENCH 10.11: продаётся только +0 (заточка — чертежами)
      if (!SG.sgOn(g.id)) return { ok: false, error: 'off' };
      const a = arms(p); if (Object.keys(a).some((x) => { const q = SG.sgParse(x); return q && q.base === g.base; })) return { ok: false, error: 'already' };   // одна вещь на тип и грейд
      const full = SG.priceCents(g.id); let credit = 0, old = null;
      if (d.trade != null && d.trade !== '') {
        old = SG.sgParse(d.trade);
        if (!old || !a[old.id]) return { ok: false, error: 'bad_trade' };
        if (old.s >= g.s) return { ok: false, error: 'trade_lower' };
        credit = SG.tradeCredit(old.id, g.id, a[old.id].c);
      }
      const due = Math.max(0, full - credit);
      const r = pay(p, due, 'grade_' + g.id.slice(2)); if (!r.ok) return r;
      const t = Date.now(), rec = { t, c: full, src: old ? 'trade' : 'buy' };
      if (old) { const o = a[old.id]; if (o.eng) rec.eng = o.eng; rec.from = old.id; delete a[old.id]; const e = armsEq(p); if (e.w === old.id) { e.w = g.kind === 'shield' ? null : g.id; if (e.w && !g.def.sh) e.b = null; }   /* SG-FIX 09.11: обмен на двуручное снимает щит */ if (e.b === old.id) e.b = g.kind === 'shield' ? g.id : null; }
      a[g.id] = rec;
      if (old) slog(p, 'sg.log_trade', { item: g.id, from: old.id, price: due, cur: r.cur }, `⚔️ ${g.tag || 'без грейда'} (${g.kind}) — обмен ${old.tag || 'без грейда'} с доплатой ${money(r)}.`);
      else slog(p, 'sg.log_buy', { item: g.id, price: due, cur: r.cur }, `⚔️ ${g.tag || 'без грейда'} (${g.kind}) — куплено в Оружейной за ${money(r)}.`);
      return { ok: true, item: g.id, from: old ? old.id : null, paid: due, credit, cur: r.cur };
    },
    /** Надеть { slot: 'w'|'b', id|null, skin?, armor? } — только своё; двуручное снимает щит. skin/armor — облик и броня (для сетов). */
    grade_equip(p, d) {
      const a = arms(p), e = armsEq(p), slot = String(d.slot || '');
      if (d.skin !== undefined) e.skin = lookOk(p, d.skin);     // SG-FIX 09.11: облик/броня для сетов — только купленные (профиль surv:owned)
      if (d.armor !== undefined) e.armor = lookOk(p, d.armor);
      if (slot !== 'w' && slot !== 'b') { if (d.skin !== undefined || d.armor !== undefined) return { ok: true }; return { ok: false, error: 'bad_slot' }; }
      if (d.id == null || d.id === '') { e[slot] = null; return { ok: true, armsEq: e }; }
      const g = SG.sgParse(d.id); if (!g || !a[g.id]) return { ok: false, error: 'not_owned' };
      if (a[g.id].wh) return { ok: false, error: 'in_wh' };   // SCROLL 11.11: со склада сначала в сумку
      if (slot === 'b') {
        if (g.kind !== 'shield') return { ok: false, error: 'bad_slot' };
        const w = SG.sgParse(e.w); if (w && !w.def.sh) return { ok: false, error: 'two_hand' };
        e.b = g.id;
      } else {
        if (g.kind === 'shield') return { ok: false, error: 'bad_slot' };
        e.w = g.id; if (!g.def.sh) e.b = null;
      }
      return { ok: true, armsEq: e };
    },
    /** Полный ремонт грейда { id } — 10×1.055^(s−1) CROWN. Прочность восстанавливает клиент по ответу ok. */
    grade_repair(p, d) {
      if ((true)) return { ok: false, error: 'repair_off' };   // ITEMS-2011 20.11 (Дрон): «убери ремонт, вещи больше не ремонтируются»
      if (stoppedFor(p.id)) return { ok: false, error: 'shop_stop' };   // SG-THREE 09.11: тестерам открыто
      const g = SG.sgParse(d.id); if (!g || !arms(p)[g.id]) return { ok: false, error: 'not_owned' };
      const c = SG.repairCents(g.id), r = pay(p, c, 'repair_' + g.id.slice(2)); if (!r.ok) return r;
      slog(p, 'sg.log_repair', { item: g.id, price: c, cur: r.cur }, `🔧 ${g.tag || 'без грейда'} (${g.kind}) — ремонт за ${money(r)}.`);
      return { ok: true, item: g.id, paid: c, cur: r.cur };
    },
    /** ENCH 10.11: купить чертежи { bp: 'D4', n?: 1…10 } — «Свиток заточки D +4», цена = прежняя D4. */
    bp_buy(p, d) {
      if ((true)) return { ok: false, error: 'ench_off' };   // ITEMS-2011 20.11 (Дрон): «убери из игры заточки»
      if (stoppedFor(p.id)) return { ok: false, error: 'shop_stop' };
      ovRefresh();
      const b = SG.bpParse(d.bp); if (!b) return { ok: false, error: 'bad_bp' };
      if (SG.sgOverrides().off.includes('bp') || SG.sgOverrides().off.includes('bp:' + b.L)) return { ok: false, error: 'off' };
      const n = Math.max(1, Math.min(10, Math.floor(Number(d.n) || 1))), g = sgg(p);
      if ((g.bp[b.key] || 0) + n > 99) return { ok: false, error: 'max' };
      const c = SG.bpPriceCents(b.L, b.n) * n; if (!(c > 0)) return { ok: false, error: 'off' };   // ENCH3: Свиток заточки (U) и свитки выше +20 не продаются
      const r = pay(p, c, 'bp_' + b.key); if (!r.ok) return r;
      g.bp[b.key] = (g.bp[b.key] || 0) + n;
      enchJournal({ t: Date.now(), id: String(p.id), op: 'bp_buy', bp: b.key, n, paid: c, cur: r.cur });
      slog(p, 'sg.log_bp', { bp: b.key, n, price: c, cur: r.cur }, `📜 Свиток заточки ${b.L} +${b.n}${n > 1 ? ' ×' + n : ''} — куплено за ${money(r)}.`);
      return { ok: true, bp: b.key, have: g.bp[b.key], paid: c, cur: r.cur };
    },
    /**
     * ENCH 10.11: заточка { id: 'g:bow:D+3', bp?: 'D4' (проверка, что игрок точит тем, чем думает), buy?: true — купить нужный чертёж и сразу точить }.
     * Нужен чертёж того же грейда на ступень +(e+1) или Свиток заточки U (ENCH3: на любую вещь и ступень; сначала тратится свой свиток ступени).
     * Бросок — здесь (crypto). Удача → +(e+1); неудача (только с +4) — ENCHRESET 11.11 (Дрон): вещь остаётся, заточка сбрасывается до +0, сгорает свиток.
     * Прокачка оружия (уровень/опыт/умения в бою) хранится у типа оружия на клиенте (WPN_PASS_KEY) и при поломке не теряется.
     */
    grade_enchant(p, d) {
      if ((true)) return { ok: false, error: 'ench_off' };   // ITEMS-2011 20.11 (Дрон): «убери из игры заточки»
      if (stoppedFor(p.id)) return { ok: false, error: 'shop_stop' };
      ovRefresh();
      const a = arms(p), g = SG.sgParse(d.id); if (!g || !a[g.id] || d.id !== g.id) return { ok: false, error: 'not_owned' };
      // ANYENCH 11.11 (Дрон: «нет никаких грейдов у заточки, затачивает любое оружие»): и вещь без грейда, любым свитком
      if (a[g.id].wh) return { ok: false, error: 'in_wh' };   // SCROLL 11.11: точится только вещь из сумки
      if (g.e >= SG.E_MAX) return { ok: false, error: 'ench_max' };
      const N = g.e + 1, gg = sgg(p), own = SG.bpKey(g.L, N);
      if (d.bp != null && d.bp !== '' && !SG.bpParse(d.bp) && !/^[E][1-9][0-9]?$/.test(String(d.bp))) return { ok: false, error: 'bad_bp', bp: own };
      // ANYENCH 11.11: любой свиток подходит к любой вещи и ступени — сначала свой ступени, потом универсальный, потом самый дешёвый из остальных
      const anyK = Object.keys(gg.bp).filter((k) => gg.bp[k] > 0 && SG.bpParse(k)).sort((x, y) => { const a = SG.bpParse(x), b = SG.bpParse(y); return SG.bpPriceC(a.L, a.n) - SG.bpPriceC(b.L, b.n); })[0];
      const key = gg.bp[own] > 0 ? own : gg.bp[SG.BP_U] > 0 ? SG.BP_U : anyK || own;
      let paid = 0, cur = 'none';
      if (!(gg.bp[key] > 0)) {
        if (!d.buy) return { ok: false, error: 'no_bp', bp: key };
        if (SG.sgOverrides().off.includes('bp') || SG.sgOverrides().off.includes('bp:' + g.L)) return { ok: false, error: 'off' };
        const c = SG.bpPriceCents(g.L, N); if (!(c > 0)) return { ok: false, error: 'no_bp', bp: key };   // ENCH3: выше +20 не продаётся
        const r = pay(p, c, 'bp_' + key); if (!r.ok) return r;
        gg.bp[key] = (gg.bp[key] || 0) + 1; paid = c; cur = r.cur;
        slog(p, 'sg.log_bp', { bp: key, n: 1, price: c, cur: r.cur }, `📜 Свиток заточки ${g.L} +${N} — куплено за ${money(r)}.`);
      }
      gg.bp[key]--; if (!gg.bp[key]) delete gg.bp[key];
      const pct = SG.enchChance(N), roll = enchRoll(), win = roll < pct * 100;
      const nid = win ? SG.sgId(g.kind, g.L, N) : SG.sgId(g.kind, g.L, ENCH_KEEP() ? g.e : 0), rec = a[g.id], e = armsEq(p);   // MERCH-ALL: SG_ENCH_FAIL=keep — при неудаче заточка остаётся   // ENCHRESET 11.11 (Дрон): неудача — вещь остаётся, заточка сбрасывается до +0
      rec.en = (Number(rec.en) || 0) + 1;   // попыток заточки этой вещи
      delete a[g.id];
      a[nid] = rec; if (e.w === g.id) e.w = nid; if (e.b === g.id) e.b = nid;   // ENCHRESET: и при неудаче вещь остаётся надетой (+0)
      const t = Date.now();
      enchJournal({ t, id: String(p.id), op: 'enchant', item: g.id, to: nid, broke: false, reset: !win, bp: key, chance: pct, roll, ok: win, bought: paid > 0, paid, cur, en: rec.en });
      slog(p, win ? 'sg.log_ench_ok' : 'sg.log_ench_broke', { item: win ? nid : g.id, from: g.id, bp: key }, win
        ? `✨ Заточка ${g.tag} → ${SG.sgParse(nid).tag} (${g.kind}) удалась, шанс ${pct}%.`
        : `💥 Заточка ${g.tag} → ${g.L}+${N} (${g.kind}) не удалась (шанс ${pct}%): заточка сброшена до +0, вещь осталась.`);
      return { ok: true, win, broke: false, reset: !win, item: nid, from: g.id, e: win ? N : 0, bp: key, chance: pct, bought: paid > 0, paid, cur, left: gg.bp[key] || 0, u: gg.bp[SG.BP_U] || 0 };
    },
    /**
     * ALLENCH 11.11 (Дрон: «все оружия и все вещи, скины и щиты можно заточить»): заточка обычной вещи { id: 'w:sword1'|'a:…'|'b:…'|'k:…'|'h:valor'|'y:ring' }.
     * Только своим свитком (любой ступени, сначала самый дешёвый, потом универсальный U); шансы и неудача — как у grade_enchant (сброс до +0, свиток сгорает).
     * Уровень — в sgGoods.ge; эффект: оружие — атака, остальное — защита (enchK, kingdom-world.ts geAtkK/geDefK). CROWN не трогается.
     */
    gear_enchant(p, d) {
      if ((true)) return { ok: false, error: 'ench_off' };   // ITEMS-2011 20.11 (Дрон): «убери из игры заточки»
      if (stoppedFor(p.id)) return { ok: false, error: 'shop_stop' };
      ovRefresh();
      const m = /^(?:([wabkhv]):([A-Za-z0-9_.-]{1,48})|y:([a-z]{2,12})(?::\d{1,2})?)$/.exec(String(d.id || ''));   // VGEAR 11.11: v: — вещи Странника
      if (!m) return { ok: false, error: 'bad_item' };
      if (m[1] === 'k') return { ok: false, error: 'skin_no_ench' };   // SKIN-NOENCH 13.11 (Дрон: «скины больше не затачиваются»)
      const key = m[3] ? 'y:' + m[3] : m[1] + ':' + m[2], gg = sgg(p);
      if (m[3] && !(Math.floor(Number(hyBag(p)[m[3]]) || 0) > 0)) return { ok: false, error: hyOf(p)[m[3]] > 0 ? 'in_wh' : 'not_owned' };
      if (!m[3] && gg.gw.includes(key)) return { ok: false, error: 'in_wh' };   // точится только вещь из сумки
      const e0 = Math.max(0, Math.floor(Number(gg.ge[key]) || 0)); if (e0 >= SG.E_MAX) return { ok: false, error: 'ench_max' };
      const vgI = vgKeyId(key);   // VGEAR 11.11: вещь Странника — только купленная и не выше предела (свиток не тратится)
      if (m[1] === 'v' && !vgI) return { ok: false, error: 'bad_item' };
      if (vgI && !vgOwns(p, vgI, D && D.ownedOf)) return { ok: false, error: 'not_owned' };
      if (vgI && e0 >= vgMax()) return { ok: false, error: 'ench_max', max: vgMax() };
      const N = e0 + 1;
      const anyK = Object.keys(gg.bp).filter((k) => gg.bp[k] > 0 && k !== SG.BP_U && SG.bpParse(k)).sort((x, y) => { const a = SG.bpParse(x), b = SG.bpParse(y); return SG.bpPriceC(a.L, a.n) - SG.bpPriceC(b.L, b.n); })[0];
      const bp = anyK || (gg.bp[SG.BP_U] > 0 ? SG.BP_U : null);
      if (!bp) return { ok: false, error: 'no_bp' };
      gg.bp[bp]--; if (!gg.bp[bp]) delete gg.bp[bp];
      const pct = SG.enchChance(N), roll = enchRoll(), win = roll < pct * 100;
      if (win) gg.ge[key] = N; else if (!ENCH_KEEP()) delete gg.ge[key];   // MERCH-ALL: SG_ENCH_FAIL=keep — сгорает только свиток
      enchJournal({ t: Date.now(), id: String(p.id), op: 'gear_enchant', item: key, from: e0, to: win ? N : 0, reset: !win, bp, chance: pct, roll, ok: win });
      slog(p, win ? 'sg.log_gench_ok' : 'sg.log_gench_fail', { item: key, e: win ? N : 0, n: N, bp }, win
        ? `✨ Заточка ${key} → +${N} удалась, шанс ${pct}%.`
        : `💥 Заточка ${key} → +${N} не удалась (шанс ${pct}%): заточка сброшена до +0, вещь осталась.`);
      return { ok: true, win, reset: !win && !ENCH_KEEP(), item: key, e: win ? N : ENCH_KEEP() ? e0 : 0, from: e0, bp, chance: pct, left: Object.keys(gg.bp).reduce((s, k) => s + (gg.bp[k] || 0), 0) };
    },
    /**
     * SCROLL 11.11 (Дрон): переложить вещь или свитки между сумкой и складом. { what: 'arm', id, to: 'wh'|'bag' } или { what: 'bp', bp: 'D4', n, to }.
     * Только перекладывание (сумма свитков та же, CROWN не трогается). Надетая вещь при уходе на склад снимается.
     */
    sg_store(p, d) {
      const to = d.to === 'wh' ? 'wh' : d.to === 'bag' ? 'bag' : ''; if (!to) return { ok: false, error: 'bad_to' };
      if (d.what === 'arm') {
        const a = arms(p), g = SG.sgParse(d.id); if (!g || !a[g.id] || d.id !== g.id) return { ok: false, error: 'not_owned' };
        const rec = a[g.id];
        if (to === 'wh') { if (rec.wh) return { ok: true, item: g.id, to }; rec.wh = 1; const e = armsEq(p); if (e.w === g.id) e.w = null; if (e.b === g.id) e.b = null; }
        else { if (!rec.wh) return { ok: true, item: g.id, to }; delete rec.wh; }
        return { ok: true, item: g.id, to };
      }
      if (d.what === 'bp') {
        const b = SG.bpParse(d.bp); if (!b) return { ok: false, error: 'bad_bp' };
        const gg = sgg(p), from = to === 'wh' ? gg.bp : gg.bpWh, dst = to === 'wh' ? gg.bpWh : gg.bp;
        const have = Math.floor(Number(from[b.key]) || 0), n = Math.min(have, Math.max(1, Math.floor(Number(d.n) || have || 1)));
        if (!(have > 0)) return { ok: false, error: 'none' };
        from[b.key] = have - n; if (!from[b.key]) delete from[b.key];
        dst[b.key] = (Math.floor(Number(dst[b.key]) || 0)) + n;
        return { ok: true, bp: b.key, n, to };
      }
      return { ok: false, error: 'bad_item' };
    },
    /**
     * GEAR-WH 11.11 (Дрон): обычная вещь (оружие, броня, облик из surv:owned) — между сумкой и складом. { id: 'w:sword1', to: 'wh'|'bag' }.
     * Только запись «лежит на складе»: вещь без цены, CROWN не трогается; сумку (surv:owned) правит клиент после ok.
     */
    gear_store(p, d) {
      const to = d.to === 'wh' ? 'wh' : d.to === 'bag' ? 'bag' : ''; if (!to) return { ok: false, error: 'bad_to' };
      const id = String(d.id || '');
      const hm = /^y:([a-z]{2,12})(?::\d{1,2})?$/.exec(id);   // HY-WH 11.11: HydraNFT { id: 'y:ring', n }
      if (hm) {
        const ty = hm[1], gg = sgg(p), all = Math.floor(Number(hyOf(p)[ty]) || 0), inWh = hyWhOf(p)[ty] || 0;
        if (!(all > 0)) return { ok: false, error: 'not_owned' };
        const n = Math.max(1, Math.min(10, Math.floor(Number(d.n) || 1)));
        if (to === 'wh') { if (all - inWh < n) return { ok: false, error: 'none' }; gg.hyWh[ty] = inWh + n; }
        else { if (inWh < n) return { ok: false, error: 'not_in_wh' }; if (inWh - n > 0) gg.hyWh[ty] = inWh - n; else delete gg.hyWh[ty]; }
        return { ok: true, id: 'y:' + ty, n, to };
      }
      if (!/^[wabk]:[A-Za-z0-9_.-]{1,48}$/.test(id)) return { ok: false, error: 'bad_item' };
      const gg = sgg(p), i = gg.gw.indexOf(id);
      if (to === 'wh') { if (i < 0) { if (gg.gw.length >= 300) return { ok: false, error: 'gw_full' }; gg.gw.push(id); } return { ok: true, id, to }; }
      if (i < 0) return { ok: false, error: 'not_in_wh' };
      gg.gw.splice(i, 1);
      return { ok: true, id, to };
    },
    /** Новый товар { item: 'sg:…', id?: грейд для гравировки, text?: надпись }. */
    sg_buy(p, d) {
      if (stoppedFor(p.id)) return { ok: false, error: 'shop_stop' };   // SG-THREE 09.11: тестерам открыто
      const gid = String(d.item || ''), it = SG.NEW_GOODS[gid]; if (!it) return { ok: false, error: 'bad_item' };
      const g = sgg(p), a = arms(p), e = armsEq(p), t = Date.now();
      let text = '', wid = null;
      if (it.type === 'cos' && g.own[gid]) return { ok: false, error: 'already' };
      if (it.type === 'kit' || it.type === 'seal') { if ((g.n[gid] || 0) >= 99) return { ok: false, error: 'max' }; }
      if (it.type === 'engrave') { wid = SG.sgParse(d.id); if (!wid || !a[wid.id]) return { ok: false, error: 'not_owned' }; text = SG.engraveClean(d.text); if (!text) return { ok: false, error: 'bad_text' }; }
      const c = SG.goodPriceC(gid, it.type === 'seal' ? Object.keys(a) : e.w) * 100, r = pay(p, c, gid.slice(3)); if (!r.ok) return r;   // SG-FIX 09.11: печать — по самой дорогой своей вещи
      if (it.type === 'kit' || it.type === 'seal') g.n[gid] = (g.n[gid] || 0) + 1;
      if (it.type === 'seal') g.sv = (Number(g.sv) || 0) + c;   // SG-FIX 09.11: «вес» купленных печатей в центах
      else if (it.type === 'buff') g.buf[gid] = Math.max(g.buf[gid] || 0, t) + SG.BUFF_MS;
      else if (it.type === 'cos') g.own[gid] = t;
      else if (it.type === 'engrave') a[wid.id].eng = text;
      slog(p, 'sg.log_good', { item: gid, price: c, cur: r.cur }, `🛒 ${gid} — куплено за ${money(r)}.`);
      return { ok: true, item: gid, paid: c, cur: r.cur, ...(it.type === 'buff' ? { until: g.buf[gid] } : {}), ...(text ? { text } : {}) };
    },
    /** Применить расходник { item: 'sg:kit-C'|'sg:seal', id?: грейд } — счётчик −1; эффект (прочность) делает клиент. */
    sg_use(p, d) {
      const gid = String(d.item || ''), it = SG.NEW_GOODS[gid], g = sgg(p);
      if (!it || (it.type !== 'kit' && it.type !== 'seal')) return { ok: false, error: 'bad_item' };
      if (it.type === 'kit') return { ok: false, error: 'repair_off' };   // ITEMS-2011 20.11: ремкомплектов нет
      if (!(g.n[gid] > 0)) return { ok: false, error: 'none' };
      if (it.type === 'kit') { const w = SG.sgParse(d.id); if (!w || !arms(p)[w.id]) return { ok: false, error: 'not_owned' }; if (!SG.kitFits(gid, w.id)) return { ok: false, error: 'kit_low' }; }
      if (it.type === 'seal') {   // SG-FIX 09.11: печать к вещи — её цена не ниже цены печати этой вещи
        const w = SG.sgParse(d.id); if (!w || !arms(p)[w.id]) return { ok: false, error: 'not_owned' };
        const need = SG.sealPriceC(w.id) * 100, sv = g.sv != null ? Number(g.sv) || 0 : g.n[gid] * 500;
        if (sv < need) return { ok: false, error: 'seal_low', need };
        g.sv = sv - need;
      }
      g.n[gid]--; if (!g.n[gid]) delete g.n[gid];
      return { ok: true, item: gid, left: g.n[gid] || 0, ...(it.type === 'kit' ? { dur: SG.KIT_DUR } : {}) };
    },
    /** Надеть косметику { slot: 'trail'|'frame'|'flag', item|null }. */
    sg_equip(p, d) {
      const slot = String(d.slot || ''); if (!['trail', 'frame', 'flag'].includes(slot)) return { ok: false, error: 'bad_slot' };
      const g = sgg(p);
      if (!d.item) { delete g.eq[slot]; return { ok: true }; }
      const gid = String(d.item), it = SG.NEW_GOODS[gid];
      if (!it || it.type !== 'cos' || it.slot !== slot || !g.own[gid]) return { ok: false, error: 'not_owned' };
      g.eq[slot] = gid; return { ok: true };
    },
  };
}

/** Для server.mjs/twin.mjs: надетый грейд игрока (id или null) — сервер берёт характеристики отсюда, не с клиента. */
export function sgEquipped(p) { const e = p && p.armsEq; return { w: e && SG.sgParse(e.w) && p.arms && p.arms[e.w] && !p.arms[e.w].wh ? e.w : null, b: e && SG.sgParse(e.b) && p.arms && p.arms[e.b] && !p.arms[e.b].wh ? e.b : null }; }   // SCROLL 11.11: со склада не в бою
/** Владеет ли игрок грейдом id. */
/** SG-COMBAT 09.11: надетое по id игрока (для потолков боя в server.mjs → sg-combat.mjs). */
export const sgEquippedById = (id) => sgEquipped(D && D.S && D.S() && D.S().players ? D.S().players[String(id)] : null);
export const sgOwns = (p, id) => !!(p && p.arms && SG.sgParse(id) && p.arms[id]);
/** SG-FIX 09.11: магазин грейдов закрыт (SHOP_STOP без SG_SHOP_OPEN) или модуль не запущен — бой по-старому. */
export const sgShopStopped = (id) => !D || stoppedFor(id);   // SG-THREE 09.11: id — по игроку (тестеры SG_SHOP_TESTERS), без id — для всех
/** SG-THREE 09.11: тестер ли id (SG_SHOP_TESTERS). */
export const sgShopTester = (id) => testers().has(String(id));
/** SG-THREE 09.11: цена грейда в центах (для проверки deploy3.sh). */
export const sgPriceC = (id) => { const g = SG.sgParse(SG.sgLegacy(id)); return g ? SG.priceCents(g.id) : null; };   // ENCH 10.11: и прежние id ('g:bow:E1' → без грейда)
/** SG-FIX 09.11: владеет ли игрок id грейдом gid (для вырезания g:* из профиля в server.mjs). */
export const sgOwnsById = (id, gid) => { try { const S = D && D.S ? D.S() : null; return sgOwns(S && S.players ? S.players[String(id)] : null, gid); } catch (_) { return false; } };

#!/usr/bin/env node
// Чекер ЗАКОНА СОХРАНЕНИЯ экономики Новых Земель (28.11.2026). ТОЛЬКО ЧТЕНИЕ: игровые файлы не меняет.
// Запуск: node tools/conservation-check.mjs [--since 24h|7d|2026-11-20|<epoch ms>] [--json] [--line]
//         [--data /root/projects/crownlands-world/mp-data] [--baseline путь] [--save-baseline] [--tol 5000]
// Код выхода: 0 — всё сходится, 1 — предупреждения, 2 — нарушение закона сохранения.
// Что проверяет:
//  G1  каждая продажа торговца/склада (mer_sale sale|sale_tr|mkt) имеет списание у покупателя (transfer market) на ту же сумму минус комиссия;
//  G2  невязка баланса золота (состояние минус модель по журналу) не выросла против базовой линии (>tol);
//  G3  выдачи gold_grant: файл gold-grant.jsonl = журнал = S.t.grant, у каждой есть причина и автор;
//  G4  аудит состояния (целые неотрицательные суммы), как audit() в crown-econ.mjs; сумка + склад + трюм (p.h, HOLD-GOLD 02.12);
//  R1  «лот выкуплен → остаток 0»: у торговца в слое s.st[g]>0 при ps>0, а лота нет (предпосылка бага Ганса), лот с n<=0,
//      два лота одного торговца на один товар, лот торговца больше его запаса (лот > st) — товар создан;
//  R2  цепочки одинаковых покупок (один покупатель, один торговец, та же сумма, разрыв <= 30 мин) — подозрение на копии лота;
//  R3  товар (ресурсы) по журналу проверить НЕЛЬЗЯ — журнала товаров нет (см. отчёт аудита), чекер сообщает об этом.
//  G6  рынок вещей (IMK-FEE 30.11): каждая сделка imk_xfer (buyer −цена / seller +цена−комиссия, общий tx) сходится: цена == продавцу + комиссия (imk_fee, тот же tx);
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const DATA = opt('data', '/root/projects/crownlands-world/mp-data');
const BASE = opt('baseline', '/root/work/conservation-audit/baseline.json');
const TOL = Number(opt('tol', 5000));
const JSON_OUT = !!opt('json', false), LINE = !!opt('line', false);
const sinceArg = opt('since', null);
function parseSince(v) {
  if (!v) return 0;
  const m = String(v).match(/^(\d+)([hd])$/);
  if (m) return Date.now() - Number(m[1]) * (m[2] === 'h' ? 3600e3 : 86400e3);
  if (/^\d{10,}$/.test(String(v))) return Number(v);
  const t = Date.parse(v); return Number.isFinite(t) ? t : 0;
}
const SINCE = parseSince(sinceArg);
const rd = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const rdl = (f) => { try { return fs.readFileSync(path.join(DATA, f), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };
// состояние читаем ДО журнала (гонка: журнал может быть новее, допуск tol)
const S = rd('crown-econ.json'), M = rd('market.json'), SL = rd('slaves.json');
const L = rdl('crown-ledger.jsonl');
const out = { at: new Date().toISOString(), since: SINCE ? new Date(SINCE).toISOString() : 'all', ledger: L.length, checks: [], viol: [], warn: [], info: [] };
const V = (code, msg, x) => out.viol.push({ code, msg, ...(x || {}) });
const W = (code, msg, x) => out.warn.push({ code, msg, ...(x || {}) });
const fm = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const ts = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 19);

const lt = (a) => a.dep + a.conv + a.earn.reduce((s, x) => s + x[1], 0);
// G4 аудит состояния
let bad = 0;
const chk = (id, a) => { for (const c of ['dep', 'conv']) if (!Number.isSafeInteger(a[c]) || a[c] < 0) { bad++; V('G4', `отрицательный/нецелый ${id}.${c}=${a[c]}`); } for (const x of a.earn) if (!Number.isSafeInteger(x[1]) || x[1] <= 0) { bad++; V('G4', `earn ${id} ${JSON.stringify(x)}`); } };
let liab = 0;
for (const [id, p] of Object.entries(S.p)) { chk(id + ':b', p.b); chk(id + ':s', p.s); liab += lt(p.b) + lt(p.s); if (p.h) { chk(id + ':h', p.h); liab += lt(p.h); } }   // HOLD-GOLD 02.12: трюм судна (p.h) — третье место золота, в сумме состояния
for (const [id, a] of Object.entries(S.mer || {})) { chk(id, a); liab += lt(a); }
for (const g of Object.values(S.gr || {})) { if (!(g.q >= 0)) V('G4', 'ground ' + g.id); liab += g.q; }
const owed = Object.values(M.owed || {}).reduce((s, o) => s + (o.g || 0), 0);

// G1 пары покупка-продажа
const buys = L.filter((d) => d.k === 'transfer' && d.w === 'market').sort((a, b) => a.t - b.t);
const sales = L.filter((d) => d.k === 'mer_sale' && ['sale', 'sale_tr', 'mkt'].includes(d.w));
let lo = 0;
const bOf = (s) => { while (lo < buys.length && buys[lo].t < s.t - 100) lo++; for (let i = lo; i < buys.length && buys[i].t <= s.t + 100; i++) if (buys[i].n - (buys[i].burn || 0) === s.n) return buys[i]; return null; };
const ev = []; let g1 = 0, g1n = 0;
for (const s of sales.sort((a, b) => a.t - b.t)) {
  const b = bOf(s);
  if (!b) { if (s.t >= SINCE) { g1++; g1n += s.n; V('G1', `продажа без списания у покупателя: ${ts(s.t)} ${s.sid} владелец ${s.o} net ${s.n}`, { t: s.t, sid: s.sid, o: s.o, n: s.n }); } continue; }
  ev.push({ t: s.t, o: s.o, sid: s.sid.startsWith('wh') ? 'wh' : s.sid, buyer: b.id, gross: b.n, net: s.n });
}
out.checks.push({ id: 'G1', ok: g1 === 0, text: `продаж без списания у покупателя: ${g1} (${fm(g1n)} 🪙-центов)`, sales: sales.filter((s) => s.t >= SINCE).length });

// G2 баланс золота
const c = { in: 0, out: 0 };
for (const d of L) {
  const n = d.n || 0;
  if (d.k === 'credit' && d.acct !== 'cr') c.in += n;
  else if (['conv', 'gold_grant', 'ref', 'mer_sale', 'gold_return'].includes(d.k)) c.in += n;   // gold_return — парный возврат к gold_take (PAIR-RET 28.11)
  else if (d.k === 'spend' || d.k === 'mer_pay' || d.k === 'expire' || d.k === 'gold_take' || d.k === 'imk_fee') c.out += n;   // imk_fee — комиссия рынка вещей 10% (явный сток, IMK-FEE 30.11)
  else if (d.k === 'transfer' && d.w === 'market') c.out += n;   // slave_budget — внутренний перевод игрок -> счёт торговца (остаётся в обязательствах)
}
const state = liab + owed, model = c.in - c.out, resid = state - model;
let base = null; try { base = JSON.parse(fs.readFileSync(BASE, 'utf8')); } catch {}
const dres = base ? resid - base.resid : 0;
if (opt('save-baseline', false)) { fs.mkdirSync(path.dirname(BASE), { recursive: true }); fs.writeFileSync(BASE, JSON.stringify({ at: out.at, resid, state, model, ledger: L.length, lastT: L.length ? L[L.length - 1].t : 0 })); out.info.push('базовая линия сохранена: ' + BASE); }
if (base && dres > TOL) V('G2', `невязка баланса золота выросла на ${fm(dres)} против базовой (${base.at}): золото появилось без записи источника`, { resid, baseResid: base.resid });
else if (base && dres < -TOL) W('G2', `невязка уменьшилась на ${fm(-dres)} (записей в журнале стало больше, чем состояния — проверить)`, { resid });
else if (!base) W('G2', 'нет базовой линии: запустите с --save-baseline (после разбора текущей невязки)');
out.checks.push({ id: 'G2', ok: !base || Math.abs(dres) <= TOL, text: `баланс золота: состояние ${fm(state)} - модель ${fm(model)} = невязка ${fm(resid)}${base ? ` (базовая ${fm(base.resid)}, сдвиг ${fm(dres)})` : ' (базы нет)'}`, state, model, resid, dres });

// G3 выдачи
const ggf = rdl('gold-grant.jsonl'), ggl = L.filter((d) => d.k === 'gold_grant');
const sf = ggf.reduce((s, x) => s + (x.a || 0), 0), sl = ggl.reduce((s, x) => s + (x.n || 0), 0), st = (S.t && S.t.grant) || 0;
let g3 = sf === sl && sl === st;
if (!g3) V('G3', `выдачи золота не сходятся: файл ${fm(sf)}, журнал ${fm(sl)}, S.t.grant ${fm(st)}`);
for (const x of ggl) if (!x.w || !x.by) { g3 = false; V('G3', `gold_grant без причины/автора: ${ts(x.t)} ${x.id} ${x.n}`); }
out.checks.push({ id: 'G3', ok: g3, text: `выдачи gold_grant: ${ggl.length} шт, ${fm(sl)}; файл=журнал=S.t.grant: ${sf === sl && sl === st}`, count: ggl.length });
// G5 снятия золота (gold_take) — по закону должны быть парными (возврат другой стороне) и с причиной/ключом
const takes = L.filter((d) => d.k === 'gold_take'), gives = L.filter((d) => d.k === 'gold_give' || d.k === 'gold_return');
for (const x of takes) {
  if (!x.key || !x.w || !x.by) V('G5', `gold_take без ключа/причины/автора: ${ts(x.t)} ${x.sid || x.o} ${x.n}`);
  const pair = gives.find((g) => g.key === x.key || g.pair === x.key);
  if (!pair) W('G5', `gold_take ${fm(x.n)} (${x.key}, ${ts(x.t)}) снято у ${x.sid || x.o}, парного возврата (gold_give/gold_return с тем же key) НЕТ: золото вышло из обращения`, { n: x.n, key: x.key });
}
out.checks.push({ id: 'G5', ok: takes.every((x) => gives.find((g) => g.key === x.key || g.pair === x.key)), text: `снятий золота gold_take: ${takes.length}, из них с парным возвратом ${takes.filter((x) => gives.find((g) => g.key === x.key || g.pair === x.key)).length}` });
// G6 рынок вещей (IMK-FEE 30.11): пара imk_xfer (buyer −цена / seller +цена−комиссия, общий tx) и imk_fee (комиссия, тот же tx): цена == продавцу + комиссия
const ikTx = {};
for (const x of L) if (x.k === 'imk_xfer' || x.k === 'imk_fee') (ikTx[x.tx] ||= []).push(x);
let g6 = 0, ikSum = 0, ikFee = 0;
for (const [tx, a] of Object.entries(ikTx)) {
  const bb = a.find((x) => x.k === 'imk_xfer' && x.side === 'buyer'), ss = a.find((x) => x.k === 'imk_xfer' && x.side === 'seller'), ff = a.find((x) => x.k === 'imk_fee');
  const price = bb ? -Number(bb.d) : 0, net = ss ? Number(ss.d) : 0, fee = ff ? Number(ff.n) : 0;
  ikSum += price; ikFee += fee;
  if (!bb || !ss || !(price > 0) || !(net > 0) || price !== net + fee || (fee > 0 && !ff) || (ff && ff.op !== bb.op)) { g6++; V('G6', `сделка рынка вещей не сходится: tx ${tx} цена ${price} / продавцу ${net} / комиссия ${fee}`); }
}
out.checks.push({ id: 'G6', ok: g6 === 0, text: `рынок вещей: сделок ${Object.keys(ikTx).length}, продано на ${fm(ikSum)} 🪙-центов, комиссия сгорела ${fm(ikFee)} (явный сток); несходящихся: ${g6}` });
// G3-AUTH: явные решения владельца по эмиссии (mp-data/grant-authority.json) — одобренные выдачи не считаются нарушением закона, но остаются в отчёте
let auth = { approvals: [] }; try { auth = JSON.parse(fs.readFileSync(path.join(DATA, 'grant-authority.json'), 'utf8')); } catch {}
const apr = new Map((auth.approvals || []).map((a) => [a.key, a]));
const approved = ggl.filter((x) => apr.has(x.key));
if (approved.length) out.info.push(`G3: одобренных владельцем эмиссий ${approved.length} шт, ${fm(approved.reduce((s, x) => s + x.n, 0))} 🪙 (grant-authority.json): ${approved.map((x) => x.key).join(', ')}`);
const bigGrants = ggl.filter((x) => x.t >= SINCE && x.n >= 500000 && !apr.has(x.key));
for (const x of bigGrants) W('G3', `крупная эмиссия золота ${fm(x.n)} игроку ${x.id} (${ts(x.t)}): нужен источник в казне/решение владельца`, { n: x.n });

// R1 лоты
const lots = M.lots || [], trs = {};
for (const [o, l] of Object.entries(SL.own || {})) for (const s of l) if (s.k === 'trader' || s.k === 'trader_w') trs[s.id] = { o, s };
let r1 = 0;
const seen = {};
for (const l of lots) {
  if (!(l.n > 0)) { r1++; V('R1', `лот ${l.id} с нулевым остатком ${l.n}`); }
  if (l.tr) {
    const k = l.tr + '|' + l.g; if (seen[k]) { r1++; V('R1', `два лота торговца ${l.tr} на ${l.g}: ${seen[k]} и ${l.id}`); } seen[k] = l.id;
    const T = trs[l.tr]; if (!T) { r1++; W('R1', `лот ${l.id}: торговца ${l.tr} нет`); continue; }
    const have = (T.s.st || {})[l.g] || 0;
    if (l.n > have) { r1++; V('R1', `лот ${l.id} (${l.tr}, ${l.g}) = ${l.n}, а запас торговца ${have}: товар создан`, { lot: l.id, n: l.n, have }); }
  }
}
for (const [id, T] of Object.entries(trs)) {
  const s = T.s;
  if (!s.tm) continue;
  for (const g of Object.keys(s.st || {})) {
    if ((s.st[g] || 0) > 0 && ((s.ps || {})[g] || 0) > 0 && !lots.find((l) => l.tr === id && l.g === g)) { r1++; W('R1', `торговец ${id} (${s.nm}): запас ${g}=${s.st[g]} при цене продажи, а лота нет — предпосылка копии лота (после TR-DUP 28.11 ожидается пересборка на ближайшем тике)`, { trader: id, g, st: s.st[g] }); }
  }
}
// одинаковые лоты игрока (подозрение на двойное выставление)
const sig = {}; for (const l of lots) { if (l.tr) continue; const k = [l.m, l.s, l.g, l.n, l.p].join('|'); (sig[k] ||= []).push(l.id); }
for (const [k, ids] of Object.entries(sig)) if (ids.length > 1) W('R1', `одинаковые лоты игрока: ${ids.join(', ')} (${k})`);
out.checks.push({ id: 'R1', ok: r1 === 0 || out.viol.filter((v) => v.code === 'R1').length === 0, text: `лоты рынка: нарушений «лот выкуплен → остаток 0 / лот ≤ запаса»: ${out.viol.filter((v) => v.code === 'R1').length}, предупреждений ${out.warn.filter((v) => v.code === 'R1').length}`, lots: lots.length });

// R2 цепочки повторов
const chains = {}; for (const e of ev) if (e.t >= SINCE) (chains[[e.o, e.sid, e.buyer, e.gross].join('|')] ||= []).push(e);
let r2 = 0, r2gold = 0;
for (const [k, v] of Object.entries(chains)) {
  let cur = [v[0]]; const flush = () => { if (cur.length > 1) { r2++; r2gold += (cur.length - 1) * cur[0].net; if (cur[0].net >= 30000) W('R2', `${cur.length} одинаковых покупок по ${fm(cur[0].gross)} (${k.split('|')[1]}, покупатель ${cur[0].buyer}) с ${ts(cur[0].t)}`, { k: cur.length }); } };
  for (const e of v.slice(1)) { if (e.t - cur[cur.length - 1].t <= 1800e3) cur.push(e); else { flush(); cur = [e]; } }
  flush();
}
out.checks.push({ id: 'R2', ok: true, text: `цепочек одинаковых покупок (подозрение): ${r2}, верхняя оценка ${fm(r2gold)} 🪙 (предупреждения только для сумм >= 30 000)`, chains: r2, upper: r2gold });
out.info.push('R3: товары/ресурсы по журналу проверить нельзя — нет журнала товаров и лотов (см. /root/work/conservation-audit/report.md п.6).');

const code = out.viol.length ? 2 : out.warn.length ? 1 : 0;
out.status = ['OK', 'WARN', 'VIOLATION'][code];
out.summary = `conservation ${out.status} ${out.at.slice(0, 16)}Z: viol=${out.viol.length} warn=${out.warn.length} resid=${fm(resid)} (сдвиг ${fm(dres)}) G1=${g1} R2=${r2}`;
if (JSON_OUT) console.log(JSON.stringify(out, null, 1));
else if (LINE) console.log(out.summary);
else {
  console.log(`Закон сохранения: ${out.status}  (журнал ${L.length} записей, с ${out.since})`);
  for (const ch of out.checks) console.log(` ${ch.ok ? '[ok]  ' : '[НАРУШЕНО]'} ${ch.id}: ${ch.text}`);
  for (const v of out.viol.slice(0, 30)) console.log(' !! ' + v.code + ' ' + v.msg);
  for (const v of out.warn.slice(0, 30)) console.log(' ?  ' + v.code + ' ' + v.msg);
  for (const i of out.info) console.log(' i  ' + i);
  console.log(out.summary);
}
process.exit(code);

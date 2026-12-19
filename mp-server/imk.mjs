// IMK 30.11.2026 (Дрон: «Сделать всем торговцам на телегах рынок вещей, у них появляется вклад рынок, и игроки могут выставлять туда только
// эксклюзивные вещи. Сделать разделы по оружию, по вещам, по категориям. У всех торговцев один рынок»): ОДИН общий рынок ✨ эксклюзивов
// (client/src/craft.ts CRAFT-EX: скрафченная вещь с ex > 0 и клеймом мастера 🔏) у всех четверых торговцев на повозках (sg-merch.mjs).
// Сервер — судья по лотам и золоту (закон сохранения, CLAUDE.md):
//  · выставить (imk_list): вещь должна лежать в сумке продавца — сервер сверяет её с зеркалом профиля (mp-data/profiles/<id>.json, surv:craft),
//    клиент убирает её из сумки после ok (ключ повтора k; одна штука u выставляется один раз — uSeen);
//  · купить (imk_buy): золото из сумки покупателя в сумку продавца ОДНИМ шагом (crown-econ.mjs imkXfer: классы пропорционально, сверка суммы,
//    откат из снимка; IMK-FEE 30.11 (Дрон: «Комиссия 10%») — комиссия удерживается с продавца и сгорает: k=imk_fee, продавцу цена − комиссия), вещь — плиткой в сумку покупателя (клиент craftPut после ok); оплаченное, не дошедшее до клиента, лежит
//    в выдаче (done) до подтверждения imk_ack — повтор запроса тем же ключом ничего не двигает второй раз;
//  · снять (imk_cancel): лот закрывается, вещь — обратно продавцу той же выдачей; imk_price — сменить цену своего лота;
//  · imk_view — лоты по категориям + свои + выдача; imk_pending/imk_ack — выдача (и в merch_view: imk.pend).
// Файл mp-data/item-market.json { lots, done, seq, uSeen }, журнал mp-data/item-market-ledger.jsonl (каждый шаг: lot, кто, вещь, цена, ключ).
// Категории (c) и разделы (s) сервер считает по рецепту (RCP — копия CRAFT_RCP клиента без ресурсов): wpn (sw/bow/staff/club/sling),
// arm (plate/chain/lth/rlt/shd), tool (axe/pick/sick), food (dish), jwl (jwl). Выключить: IMK=off в окружении мира (операции отвечают imk_off).
import fs from 'fs';
import path from 'path';
import * as CE from './crown-econ.mjs';

let D = null, FILE = '', LOG = '';
export const IMK_MAX_LOTS = 10, IMK_MAX_PRICE = 1000000, IMK_MAX_LOTS_ALL = 3000;
const DAY = 86400000, DONE_KEEP = 30 * DAY, USEEN_MAX = 50000;
let M = { lots: [], done: {}, seq: 1, uSeen: {} };
let dirty = false, saving = false;
const rates = new Map();   // id:операция → моменты за последнюю минуту (потолок операций в минуту, в памяти)

// ── каталог: рецепт → модель плитки, категория, раздел, имя (ru/en) ──
export const RCP = {};
const add = (r, m, c, s, ru, en) => { RCP[r] = { m, c, s, ru, en }; };
const MF = ['Железн', 'Стальн', 'Серебрян', 'Золот'], MFE = ['Iron', 'Steel', 'Silver', 'Gold'];
const END = { m: 'ый', f: 'ая', p: 'ые' };
// [имя рода, english, род] по слоту и сету — имена как в CRAFT_RCP клиента (craftName)
const SLOT = {
  cap: { plate: ['рыцарский шлем', 'knight helmet', 'm'], chn: ['кольчужный шлем', 'mail helmet', 'm'], lth: ['шлем', 'helmet', 'm'] },
  coat: { plate: ['кираса', 'cuirass', 'f'], chn: ['кольчуга', 'hauberk', 'f'], lth: ['доспех', 'armor', 'm'] },
  shl: { plate: ['наплечники', 'pauldrons', 'p'], chn: ['кольчужные наплечники', 'mail pauldrons', 'p'], lth: ['наплечники', 'pauldrons', 'p'] },
  glv: { plate: ['латные перчатки', 'gauntlets', 'p'], chn: ['кольчужные перчатки', 'mail gloves', 'p'], lth: ['перчатки', 'gloves', 'p'] },
  boot: { plate: ['латные сапоги', 'sabatons', 'p'], chn: ['кольчужные сапоги', 'mail boots', 'p'], lth: ['сапоги', 'boots', 'p'] },
};
const GEN = ['', ' из дублёной кожи', ' из прессованной кожи', ' из закалённой кожи'], GEN_EN = ['', ' (tanned leather)', ' (pressed leather)', ' (hardened leather)'];
for (const t of [1, 2, 3, 4]) {
  const i = t - 1;
  for (const [slot, sn] of Object.entries(SLOT)) {
    const g = sn.lth[2];
    const id = `lth_${slot}_${t}_${slot === 'cap' ? 'knt' : 'stl'}`;
    add(id, id, 'arm', 'plate', `${MF[i]}${END[sn.plate[2]]} ${sn.plate[0]}`, `${MFE[i]} ${sn.plate[1]}`);
    add(`lth_${slot}_${t}_chn`, `lth_${slot}_${t}_chn`, 'arm', 'chain', `${MF[i]}${END[sn.chn[2]]} ${sn.chn[0]}`, `${MFE[i]} ${sn.chn[1]}`);
    add(`lth_${slot}_${t}_lth`, `lth_${slot}_${t}_lth`, 'arm', 'lth', `Кожан${END[g]} ${sn.lth[0]}${GEN[i]}`, `Leather ${sn.lth[1]}${GEN_EN[i]}`);
    add(`lth_${slot}_${t}_rlt`, `lth_${slot}_${t}_rlt`, 'arm', 'rlt', `Креплен${END[g]} кожан${END[g]} ${sn.lth[0]}${GEN[i]}`, `Reinforced leather ${sn.lth[1]}${GEN_EN[i]}`);
  }
  add(`fw_sw1_${t}`, 'sword1h', 'wpn', 'sw', `${MF[i]}ый одноручный меч`, `${MFE[i]} one-handed sword`);
  add(`fw_sw2_${t}`, 'csword2h', 'wpn', 'sw', `${MF[i]}ый двуручный меч`, `${MFE[i]} two-handed sword`);
  add(`fw_shr_${t}`, 'shield-round', 'arm', 'shd', `${MF[i]}ый круглый щит`, `${MFE[i]} round shield`);
  add(`fw_shc_${t}`, 'shield-crown', 'arm', 'shd', `${MF[i]}ый Державный щит`, `${MFE[i]} Sovereign shield`);
  add(`tl_axe_${t}`, 'tool-axe', 'tool', 'axe', `${MF[i]}ый топор дровосека`, `${MFE[i]} woodcutter axe`);
  add(`tl_pick_${t}`, 'tool-pickaxe', 'tool', 'pick', `${MF[i]}ая кирка`, `${MFE[i]} pickaxe`);
  add(`tl_sick_${t}`, 'tool-sickle', 'tool', 'sick', `${MF[i]}ый серп`, `${MFE[i]} sickle`);
}
const WOOD = [['Ольхов', 'Alder'], ['Дубов', 'Oak'], ['Тисов', 'Yew'], ['Бакаутов', 'Lignum vitae']];
const W4 = (ids, models, c, s, ru, en, f) => ids.forEach((r, i) => add(r, models[i], c, s, `${WOOD[i][0]}${f} ${ru}`, `${WOOD[i][1]} ${en}`));
W4(['bow', 'bowforest', 'bow_yew', 'bow_bakaut'], ['bow', 'bowforest', 'bowforest', 'bowforest'], 'wpn', 'bow', 'лук', 'bow', 'ый');
W4(['staff_t1', 'staff', 'staff_t3', 'staff2'], ['staff', 'staff', 'staff', 'staff2'], 'wpn', 'staff', 'посох', 'staff', 'ый');
W4(['crossbow_t1', 'crossbow_t2', 'crossbow', 'crossbow_t4'], ['crossbow', 'crossbow', 'crossbow', 'crossbow'], 'wpn', 'bow', 'арбалет', 'crossbow', 'ый');
W4(['club', 'club_oak', 'club_yew', 'club_bakaut'], ['club', 'club', 'club', 'club'], 'wpn', 'club', 'дубинка', 'club', 'ая');
for (const [k, nm, en] of [['sheep', 'Праща из кожи', 'Leather sling'], ['goat', 'Праща из дублёной кожи', 'Tanned leather sling'], ['cow', 'Праща из прессованной кожи', 'Pressed leather sling'], ['deer', 'Праща из закалённой кожи', 'Hardened leather sling']]) add('sling_' + k, 'sling', 'wpn', 'sling', nm, en);
for (const [r, nm, en] of [['dish_stew', 'Похлёбка', 'Stew'], ['dish_pie', 'Пирог с сыром', 'Cheese pie'], ['dish_roast', 'Медовое жаркое', 'Honey roast'], ['dish_feast', 'Королевский пир', 'Royal feast']]) add(r, r, 'food', 'dish', nm, en);
add('hy-scepter', 'hy-scepter', 'wpn', 'sw', 'Державный скипетр', 'Sovereign scepter'); add('hy-staff', 'hy-staff', 'wpn', 'staff', 'Державный посох', 'Sovereign staff');
add('hy-shield', 'hy-shield', 'arm', 'shd', 'Державный щит', 'Sovereign shield');
for (const [r, m, nm, en] of [['jw_ring', 'vg-ring', 'Перстень Странника', 'Wanderer ring'], ['jw_amulet', 'vg-amulet', 'Амулет Странника', 'Wanderer amulet'], ['jw_seal', 'vg-seal', 'Печать Странника', 'Wanderer seal'], ['jw_tome', 'vg-tome', 'Фолиант Странника', 'Wanderer tome'], ['jw_aura', 'vg-aura', 'Аура Странника', 'Wanderer aura'],
  ['hy-amulet', 'hy-amulet', 'Державный амулет', 'Sovereign amulet'], ['hy-ring', 'hy-ring', 'Державный перстень', 'Sovereign ring'], ['hy-seal', 'hy-seal', 'Державная печать', 'Sovereign seal'], ['hy-aura', 'hy-aura', 'Державная аура', 'Sovereign aura']]) add(r, m, 'jwl', 'jwl', nm, en);
export const imkInfo = (r) => Object.prototype.hasOwnProperty.call(RCP, r) ? RCP[r] : null;

// ── файл ──
function load() {
  try {
    const o = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (o && typeof o === 'object') M = { lots: Array.isArray(o.lots) ? o.lots : [], done: o.done && typeof o.done === 'object' && !Array.isArray(o.done) ? o.done : {}, seq: Number(o.seq) || 1, uSeen: o.uSeen && typeof o.uSeen === 'object' && !Array.isArray(o.uSeen) ? o.uSeen : {} };
  } catch (_) {}
  const t = Date.now();
  for (const k of Object.keys(M.done)) { const e = M.done[k]; if (!e || typeof e !== 'object' || (e.ack && t - (e.t || 0) > DONE_KEEP) || t - (e.t || 0) > 10 * DONE_KEEP) delete M.done[k]; }
  M.lots = M.lots.filter((l) => l && l.it && typeof l.it === 'object' && typeof l.u === 'string' && typeof l.s2 === 'string' && RCP[l.r || l.it.id] && l.it.id === RCP[l.r || l.it.id].m);
  for (const l of M.lots) { const n = Number(String(l.id).slice(1)); if (!(M.seq > n)) M.seq = n + 1; }
}
function flush() {
  try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(M)); fs.renameSync(FILE + '.tmp', FILE); } catch (e) { console.error('[imk] save', e && e.message); }
}
// IMK-SYNC: операции с золотом/лотами пишутся на диск сразу (как crown-econ save), без окна в 300 мс между проводкой и снятием лота
function save(now) {
  dirty = true;
  if (now) { saving = false; dirty = false; flush(); return; }
  if (saving) return; saving = true;
  setTimeout(() => { saving = false; if (!dirty) return; dirty = false; flush(); }, 300);
}
const log = (rec) => { try { fs.appendFileSync(LOG, JSON.stringify({ t: Date.now(), ...rec }) + '\n'); } catch (_) {} };
const key = (v) => /^[A-Za-z0-9_.:-]{6,48}$/.test(String(v || '')) ? String(v) : '';
const int = (v, lo, hi) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : 0; };
const clean = (v) => Array.from(String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim()).slice(0, 24).join('');
const nmCut = (v) => clean(v) || 'Лорд';
function rate(id, kind, max) {
  const k = id + ':' + kind, t = Date.now(), a = (rates.get(k) || []).filter((x) => t - x < 60000);
  if (a.length >= max) return false; a.push(t); rates.set(k, a); if (rates.size > 5000) rates.clear();
  return true;
}
const on = () => !!D && String(process.env.IMK || '').trim().toLowerCase() !== 'off';
const off = () => ({ ok: false, error: 'imk_off' });

// ── зеркало профиля: вещи сумки игрока (то, что клиент успел синхронизировать) ──
function bagOf(id) {
  try {
    const f = path.join(D.profileDir || ((D.dataDir || '/data') + '/profiles'), String(id).replace(/[^0-9]/g, '') + '.json');
    const o = JSON.parse(fs.readFileSync(f, 'utf8')), e = o && o.keys && o.keys['surv:craft'];
    const c = e && typeof e.v === 'string' ? JSON.parse(e.v) : null;
    return c && Array.isArray(c.it) ? c.it : [];
  } catch (_) { return []; }
}
/** Снимок вещи лота (без u — покупатель получит новую штуку). */
const itOf = (x) => ({ id: String(x.id), ...(x.r && x.r !== x.id ? { r: String(x.r) } : {}), ex: int(x.ex, 1, 1000), ...(x.mk ? { mk: clean(x.mk) } : {}), ...(typeof x.d === 'number' && x.d >= 0 && x.d < 100 ? { d: Math.round(x.d * 1000) / 1000 } : {}), ...(Number(x.ts) > 0 ? { ts: Math.floor(Number(x.ts)) } : {}) });
const balOf = (id) => { try { const ce = D.ce(); if (ce && ce.on(id)) return Number(ce.bal(id).bag) || 0; } catch (_) {} return 0; };
const lotView = (l, id) => ({ id: l.id, r: l.r, it: l.it, p: l.p, t: l.t, c: l.c, s: l.s, nm: l.nm, ...(l.s2 === id ? { mine: 1, u: l.u } : {}) });
const myLots = (id) => M.lots.filter((l) => l.s2 === id).map((l) => lotView(l, id));
const pendOf = (id) => Object.values(M.done).filter((e) => e && e.to === id && !e.ack).map((e) => ({ k: e.k, st: e.st, lot: e.lot, it: e.it, p: e.p }));

/** Витрина { cat?, mine? }: лоты (все или категория / свои), свои последние продажи, выдача. Без проверки расстояния — только смотреть. */
export function imkView(p, d) {
  if (!on()) return off();
  const id = String(p.id), cat = String((d && d.cat) || ''), mine = !!(d && d.mine);
  const lots = M.lots.filter((l) => (!cat || l.c === cat) && (!mine || l.s2 === id)).sort((a, b) => a.p - b.p || a.t - b.t).map((l) => lotView(l, id));
  const sold = Object.values(M.done).filter((e) => e && e.st === 'buy' && e.s === id).sort((a, b) => b.t - a.t).slice(0, 20).map((e) => ({ t: e.t, it: e.it, p: e.p, lot: e.lot, net: e.net ?? e.p, fee: e.fee || 0 }));   // IMK-FEE: продавцу — цена минус комиссия
  return { ok: true, lots, sold, pend: pendOf(id), n: M.lots.length, my: M.lots.filter((l) => l.s2 === id).length, max: IMK_MAX_LOTS, maxp: IMK_MAX_PRICE, fee: CE.IMK_FEE_PCT, bal: balOf(id), ...(cat ? { cat } : {}), ...(mine ? { mine: 1 } : {}) };
}

/** Выставить ✨ вещь из сумки { mer, u, p, k }: рецепт/модель/эксклюзив/клеймо/прочность сервер берёт из зеркала профиля, клиенту не верит. */
export function imkList(p, d, near) {
  if (!on()) return off();
  const id = String(p.id), u = String((d && d.u) || '').replace(/[^\w-]/g, '').slice(0, 40), k = key(d && d.k);
  if (!u || !k) return { ok: false, error: 'imk_bad' };
  const dn = M.done[k];
  if (dn) { if (dn.to !== id || dn.st !== 'list') return { ok: false, error: 'imk_bad' }; const l0 = M.lots.find((l) => l.id === dn.lot); return { ok: true, dup: 1, lot: dn.lot, it: (l0 || dn).it, p: dn.p, ...(l0 ? {} : { gone: 1 }) }; }
  const dup = M.lots.find((l) => l.u === u && l.s2 === id);
  if (dup) return { ok: true, dup: 1, lot: dup.id, it: dup.it, p: dup.p };
  if (M.uSeen[u]) return { ok: false, error: 'imk_dup' };
  const pr = int(d && d.p, 1, IMK_MAX_PRICE); if (!pr) return { ok: false, error: 'imk_price' };
  if (!rate(id, 'list', 30)) return { ok: false, error: 'imk_rate' };
  if (M.lots.filter((l) => l.s2 === id).length >= IMK_MAX_LOTS) return { ok: false, error: 'imk_max', max: IMK_MAX_LOTS };
  if (M.lots.length >= IMK_MAX_LOTS_ALL) return { ok: false, error: 'imk_max' };
  const x = bagOf(id).find((q) => q && q.u === u && !q.w); if (!x) return { ok: false, error: 'imk_nobag' };
  const r = String(x.r || x.id), info = imkInfo(r);
  if (!info || String(x.id) !== info.m) return { ok: false, error: 'imk_not_ex' };
  const ex = int(x.ex, 1, 1000); if (!ex) return { ok: false, error: 'imk_not_ex' };
  if (typeof x.d === 'number' && x.d <= 0) return { ok: false, error: 'imk_broken' };
  const g = near(p, d); if (!g.ok) return g;
  const it = itOf(x), lot = { id: 'i' + (M.seq++), s2: id, nm: nmCut(p.name), u, r, it, p: pr, t: Date.now(), c: info.c, s: info.s };
  M.lots.push(lot);
  M.done[k] = { k, st: 'list', lot: lot.id, s: id, to: id, it, p: pr, t: lot.t, ack: 1 };
  M.uSeen[u] = lot.id;
  const ks = Object.keys(M.uSeen); if (ks.length > USEEN_MAX) for (const q of ks.slice(0, ks.length - USEEN_MAX)) delete M.uSeen[q];
  save(true); log({ k: 'list', key: k, lot: lot.id, id, nm: lot.nm, u, r, it, p: pr });
  console.log(`[imk] list ${id} ${lot.id} ${r} +${ex}% ${pr}🪙`);
  return { ok: true, lot: lot.id, p: pr, it, lots: myLots(id) };
}

/** Купить лот { mer, lot, k }: золото покупатель → продавец одним шагом (crown-econ imkXfer), вещь — в выдачу покупателю (до imk_ack). */
export function imkBuy(p, d, near) {
  if (!on()) return off();
  const id = String(p.id), k = key(d && d.k);
  if (!k) return { ok: false, error: 'imk_bad' };
  const dn = M.done[k];
  if (dn) { if (dn.to !== id || dn.st !== 'buy') return { ok: false, error: 'imk_bad' }; return { ok: true, dup: 1, lot: dn.lot, it: dn.it, p: dn.p }; }
  if (!rate(id, 'buy', 20)) return { ok: false, error: 'imk_rate' };
  const lot = M.lots.find((l) => l.id === String((d && d.lot) || '')); if (!lot) return { ok: false, error: 'imk_gone' };
  if (lot.s2 === id) return { ok: false, error: 'imk_own' };
  const g = near(p, d); if (!g.ok) return g;
  const ce = D.ce(); if (!ce || !ce.on(id)) return { ok: false, error: 'shop_stop' };
  const x = CE.imkXfer(id, lot.s2, lot.p, k);
  if (!x.ok) return { ok: false, error: x.err === 'no_crown' ? 'imk_nogold' : x.err === 'isle_cap' ? 'imk_isle' : x.err === 'rate' ? 'imk_rate' : 'imk_fail', ...(x.need ? { need: x.need } : {}) };
  const fee = x.fee || 0, net = x.net ?? lot.p;   // IMK-FEE 30.11 (Дрон: «Комиссия 10%»): продавец получает цену минус комиссия, комиссия сгорает (сток)
  const i = M.lots.indexOf(lot); if (i >= 0) M.lots.splice(i, 1);
  M.done[k] = { k, st: 'buy', lot: lot.id, s: lot.s2, to: id, it: lot.it, p: lot.p, fee, net, t: Date.now() };
  save(true); log({ k: 'buy', key: k, lot: lot.id, id, seller: lot.s2, r: lot.r, it: lot.it, p: lot.p, fee, net });
  console.log(`[imk] buy ${id} ← ${lot.s2} ${lot.id} ${lot.r} ${lot.p}🪙 комиссия ${fee} продавцу ${net}`);
  const nm = (RCP[lot.r] && RCP[lot.r].ru) || lot.r, nme = (RCP[lot.r] && RCP[lot.r].en) || lot.r;
  try { D.plog(p, `🏪 Куплено на рынке торговцев: ✨ ${nm} +${lot.it.ex}% за ${lot.p} 🪙.`); } catch (_) {}
  try { const sp = D.S && D.S().players[lot.s2]; if (sp) D.plog(sp, `🏪 Твой ✨ эксклюзив продан на рынке торговцев за ${lot.p} 🪙${fee ? `: комиссия ${fee} 🪙, в сумку ${net} 🪙` : ''}.`); } catch (_) {}
  try { notify(lot.s2, 'sell', nm, nme, lot.it.ex, lot.p, fee, net); notify(id, 'buy', nm, nme, lot.it.ex, lot.p, 0, lot.p); } catch (_) {}
  return { ok: true, lot: lot.id, it: lot.it, p: lot.p, bal: balOf(id), fee, net };
}

/** Снять свой лот { mer, lot, k }: вещь — в выдачу продавцу (новая штука в сумке после imk_ack-цикла). */
export function imkCancel(p, d, near) {
  if (!on()) return off();
  const id = String(p.id), k = key(d && d.k);
  if (!k) return { ok: false, error: 'imk_bad' };
  const dn = M.done[k];
  if (dn) { if (dn.to !== id || dn.st !== 'ret') return { ok: false, error: 'imk_bad' }; return { ok: true, dup: 1, lot: dn.lot, it: dn.it }; }
  if (!rate(id, 'cancel', 30)) return { ok: false, error: 'imk_rate' };
  const lot = M.lots.find((l) => l.id === String((d && d.lot) || '')); if (!lot) return { ok: false, error: 'imk_gone' };
  if (lot.s2 !== id) return { ok: false, error: 'imk_own' };
  const g = near(p, d); if (!g.ok) return g;
  const i = M.lots.indexOf(lot); if (i >= 0) M.lots.splice(i, 1);
  M.done[k] = { k, st: 'ret', lot: lot.id, s: id, to: id, it: lot.it, t: Date.now() };
  save(true); log({ k: 'cancel', key: k, lot: lot.id, id, r: lot.r, it: lot.it, p: lot.p });
  console.log(`[imk] cancel ${id} ${lot.id}`);
  return { ok: true, lot: lot.id, it: lot.it, lots: myLots(id) };
}

/** Сменить цену своего лота { mer, lot, p }. */
export function imkPrice(p, d, near) {
  if (!on()) return off();
  const id = String(p.id), pr = int(d && d.p, 1, IMK_MAX_PRICE);
  if (!pr) return { ok: false, error: 'imk_price' };
  if (!rate(id, 'price', 60)) return { ok: false, error: 'imk_rate' };
  const lot = M.lots.find((l) => l.id === String((d && d.lot) || '')); if (!lot) return { ok: false, error: 'imk_gone' };
  if (lot.s2 !== id) return { ok: false, error: 'imk_own' };
  const g = near(p, d); if (!g.ok) return g;
  log({ k: 'price', lot: lot.id, id, was: lot.p, p: pr });
  lot.p = pr; save(true);
  return { ok: true, lot: lot.id, p: pr, lots: myLots(id) };
}

/** Что ждёт игрока в выдаче (купленное/снятое, не дошедшее до его клиента). */
export function imkPending(p) {
  if (!on()) return off();
  return { ok: true, pend: pendOf(String(p.id)) };
}
/** Клиент положил вещь в сумку — отметить выдачу. */
export function imkAck(p, d) {
  if (!on()) return off();
  const id = String(p.id), k = key(d && d.k), e = k && M.done[k];
  if (!e || e.to !== id) return { ok: true };
  if (!e.ack) { e.ack = 1; save(); log({ k: 'ack', key: k, lot: e.lot, id, st: e.st }); }
  return { ok: true };
}
/** Для merch_view: выдача игрока (нет ждущего — undefined, чтобы не раздувать ответ). */
export function imkPendFor(id) { if (!on()) return undefined; const a = pendOf(String(id)); return a.length ? a : undefined; }
/** Аудит (только чтение): число лотов, ждущих выдач, счётчик. */
export function imkAudit() { return { lots: M.lots.length, pend: Object.values(M.done).filter((e) => e && !e.ack).length, seq: M.seq }; }

// бот @NewCrownLandsBot о покупке/продаже (служба пресейла, /world/notify kind imk; адрес и ключ — те же, что у slaves.mjs mkNotify)
const NOTIFY_URL = process.env.LANDS_NOTIFY_URL || '', NOTIFY_KEY = process.env['LANDS_NOTIFY_' + 'SECRET'] || '';
function notify(to, side, nm, nme, ex, gold, fee, net) {
  if (!NOTIFY_URL || !NOTIFY_KEY || !to) return;
  const body = { kind: 'imk', to: String(to), side, nm, nme, ex, gd: gold, ...(fee ? { fee, net } : {}) };   // IMK-FEE: продавцу — выручка за вычетом комиссии
  fetch(NOTIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-world-secret': NOTIFY_KEY }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) })
    .then((r) => r.json()).then((j) => console.log('[imk] tg', side, '→', to, j && j.r)).catch((e) => console.error('[imk] tg', e && e.message));
}

export function imkInit(dep) {
  D = dep; const dir = D.dataDir || '/data'; FILE = dir + '/item-market.json'; LOG = dir + '/item-market-ledger.jsonl';
  load(); save();
  console.log('[imk] рынок вещей торговцев: лотов', M.lots.length, '| каталог', Object.keys(RCP).length);
}

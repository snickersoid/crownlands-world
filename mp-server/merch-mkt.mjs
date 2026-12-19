// MR-MKT 26.11.2026 (Дрон: «цены торговцев регулируются рынком: растёт рынок — растут, падает — падают»):
// раз в 10 мин цены крафтовых вещей Гордея (arms:*) и Златы (shop:lth_*) в crown-prices-gram.json пересчитываются
// по правилу «рынок +30%»: ресурс I сорта в рецепте × средняя цена по объёму лотов рынка (mp-data/market.json, p = 🪙 за шт.) × 1,3.
// Выбросы (лот дешевле трети или дороже тройной медианы) в среднее не идут. Ресурса на рынке нет — цена вещи не меняется.
// Цифры рецептов — те же, что в client/src/kingdom-world.ts (m / n1 рецепта). Журнал изменений — mp-data/merch-mkt.jsonl.
// Откат: MERCH_MKT=off в окружении мира (цены остаются последними посчитанными) или вернуть sg-merch.mjs из .bak.
import fs from 'fs';

const K = 1.3, EVERY = 10 * 60000;
const RES = { mine: 'mat:mine', saw: 'mat:saw', sheep: 'crs:sheep' };
const RES_RU = { mine: 'металла', saw: 'досок', sheep: 'кожи' };
export const MKT_RECIPES = {
  'arms:fw_sw1_1': ['Железный одноручный меч', 'mine', 25], 'arms:fw_sw2_1': ['Железный двуручный меч', 'mine', 50],
  'arms:club': ['Ольховая дубинка', 'saw', 15], 'arms:bow': ['Ольховый лук', 'saw', 20], 'arms:staff_t1': ['Ольховый посох', 'saw', 25],
  'arms:crossbow_t1': ['Ольховый арбалет', 'saw', 30], 'arms:sling_sheep': ['Праща из кожи', 'sheep', 10],
  'shop:lth_cap_1_chn': ['Кольчужный шлем (железо)', 'mine', 15], 'shop:lth_coat_1_chn': ['Кольчуга (железо)', 'mine', 30],
  'shop:lth_shl_1_chn': ['Кольчужные наплечники (железо)', 'mine', 20], 'shop:lth_glv_1_chn': ['Кольчужные перчатки (железо)', 'mine', 15],
  'shop:lth_boot_1_chn': ['Кольчужные сапоги (железо)', 'mine', 20],
  'shop:lth_cap_1_lth': ['Кожаный шлем', 'sheep', 10], 'shop:lth_coat_1_lth': ['Кожаный доспех', 'sheep', 20],
  'shop:lth_shl_1_lth': ['Кожаные наплечники', 'sheep', 10], 'shop:lth_glv_1_lth': ['Кожаные перчатки', 'sheep', 8],
  'shop:lth_boot_1_lth': ['Кожаные сапоги', 'sheep', 12],
  // TOOLS4 27.11 (Дрон: инструменты добычи у всех торговцев на повозках, себестоимость +30%): металл + доски (4-й элемент — второй ресурс)
  'tool:tl_axe_1': ['Железный топор дровосека', 'mine', 80, { saw: 60 }], 'tool:tl_pick_1': ['Железная кирка', 'mine', 100, { saw: 50 }],   // TOOL10 27.11 (Дрон): рецепты инструментов ×10
  'tool:tl_sick_1': ['Железный серп', 'mine', 60, { saw: 30 }],
};

/** Средняя цена по объёму лотов товара g (без выбросов); null — лотов нет. */
export function vwapOf(lots, g) {
  const L = (Array.isArray(lots) ? lots : []).filter((l) => l && l.g === g && Number(l.n) > 0 && Number(l.p) > 0);
  if (!L.length) return null;
  const s = L.map((l) => [Number(l.p), Number(l.n)]).sort((a, b) => a[0] - b[0]);
  const tot = s.reduce((a, x) => a + x[1], 0); let acc = 0, med = s[0][0];
  for (const x of s) { acc += x[1]; if (acc >= tot / 2) { med = x[0]; break; } }
  const k = s.filter((x) => x[0] >= med / 3 && x[0] <= med * 3), n = k.reduce((a, x) => a + x[1], 0);
  return n > 0 ? k.reduce((a, x) => a + x[0] * x[1], 0) / n : null;
}

/** Пересчитать цены в таблице j по лотам; вернуть список изменений [{ key, was, now, res, vw }]. */
export function repriceTable(j, lots) {
  const vw = {}; for (const r in RES) vw[r] = vwapOf(lots, RES[r]);
  const ch = [];
  for (const key in MKT_RECIPES) {
    const it = j.items && j.items[key]; if (!it) continue;
    const [nm, r, q, ex] = MKT_RECIPES[key], v = vw[r]; if (!(v > 0)) continue;
    let cost = q * v, exTxt = '';   // TOOLS4 27.11: второй ресурс рецепта (доски у инструментов)
    if (ex) { let bad = false; for (const r2 in ex) { const v2 = vw[r2]; if (!(v2 > 0)) { bad = true; break; } cost += ex[r2] * v2; exTxt += ` + ${ex[r2]} ${RES_RU[r2]} × ${(Math.round(v2 * 100) / 100).toString().replace('.', ',')} 🪙`; } if (bad) continue; }
    const gold = Math.max(1, Math.round(cost * K)), gram = Math.round(gold) / 100000, was = Math.round(Number(it.gram) * 100000);
    if (was === gold) continue;
    it.gram = gram;
    it.note = `${key.startsWith('arms:') ? 'Оружейник Гордей' : key.startsWith('tool:') ? 'Все торговцы на повозках' : 'Портниха Злата'} (MR-MKT, Дрон 26.11: цена ходит за рынком, +30%): ${nm} — ${ex ? '(' : ''}${q} ${RES_RU[r]} × ${(Math.round(v * 100) / 100).toString().replace('.', ',')} 🪙${exTxt}${ex ? ')' : ''} × 1,3 = ${gold} 🪙`;
    ch.push({ key, was, now: gold, res: RES[r], vw: Math.round(v * 100) / 100 });
  }
  return ch;
}

export function merchMktTick(dir) {
  if (String(process.env.MERCH_MKT || '').trim().toLowerCase() === 'off') return [];
  const pf = dir + '/crown-prices-gram.json', mf = dir + '/market.json';
  let j, m;
  try { j = JSON.parse(fs.readFileSync(pf, 'utf8')); m = JSON.parse(fs.readFileSync(mf, 'utf8')); } catch (e) { console.error('[mr-mkt] чтение', e && e.message); return []; }
  const ch = repriceTable(j, m && m.lots);
  if (!ch.length) return ch;
  const tmp = pf + '.mr-mkt.tmp';
  fs.writeFileSync(tmp, JSON.stringify(j, null, 2) + '\n'); fs.renameSync(tmp, pf);
  try { fs.appendFileSync(dir + '/merch-mkt.jsonl', JSON.stringify({ t: Date.now(), ch }) + '\n'); } catch (_) {}
  console.log('[mr-mkt] цены торговцев:', ch.map((c) => `${c.key} ${c.was}→${c.now}`).join(', '));
  return ch;
}

let timer = null;
export function merchMktStart(dir) {
  return;   // MR-MKT-OFF 01.12.2026 (Дрон: «убери обновление, где торговцы берут цену себестоимости с рынка»): цены больше не ходят за рынком, ставятся вручную в crown-prices-gram.json
  if (timer) return;
  const run = () => { try { merchMktTick(dir); } catch (e) { console.error('[mr-mkt]', e && e.message); } };
  setTimeout(run, 20000); timer = setInterval(run, EVERY);
}

// MR-BUY 26.11.2026 (Дрон: «добавь торговцам скупку всех скрафченных предметов: всё, что в сумке, у чего 100% прочности, за 30% их себестоимости»):
// себестоимость = ресурсы рецепта × цена ресурса. Металл и доски — средняя цена рынка по объёму (vwapOf), кожа — 100 🪙 (на рынке её нет, как у Златы);
// сорта выше — через переработку (10 железа → 1 сталь, 10 ольхи → 1 дуб, 2 кожи → 1 дублёная…), но не дороже рынка этого сорта, если он там есть
// (иначе «купил дешёвую сталь на рынке → сковал → сдал торговцу» печатало бы золото). Рецепты — копия client/src/kingdom-world.ts CRAFT_RCP (снято скриптом 26.11).
export const BUY_RCP = {"lth_cap_1_knt":{"mine":20},"lth_cap_2_knt":{"steel":20},"lth_cap_3_knt":{"bulat":4},"lth_cap_4_knt":{"mithril":5},"lth_coat_1_stl":{"mine":40},"lth_coat_2_stl":{"steel":40},"lth_coat_3_stl":{"bulat":8},"lth_coat_4_stl":{"mithril":10},"lth_shl_1_stl":{"mine":25},"lth_shl_2_stl":{"steel":20},"lth_shl_3_stl":{"bulat":4},"lth_shl_4_stl":{"mithril":5},"lth_glv_1_stl":{"mine":20},"lth_glv_2_stl":{"steel":20},"lth_glv_3_stl":{"bulat":4},"lth_glv_4_stl":{"mithril":5},"lth_boot_1_stl":{"mine":30},"lth_boot_2_stl":{"steel":40},"lth_boot_3_stl":{"bulat":8},"lth_boot_4_stl":{"mithril":10},"lth_cap_1_chn":{"mine":15},"lth_cap_2_chn":{"steel":20},"lth_cap_3_chn":{"bulat":4},"lth_cap_4_chn":{"mithril":5},"lth_coat_1_chn":{"mine":30},"lth_coat_2_chn":{"steel":40},"lth_coat_3_chn":{"bulat":8},"lth_coat_4_chn":{"mithril":10},"lth_shl_1_chn":{"mine":20},"lth_shl_2_chn":{"steel":20},"lth_shl_3_chn":{"bulat":4},"lth_shl_4_chn":{"mithril":5},"lth_glv_1_chn":{"mine":15},"lth_glv_2_chn":{"steel":20},"lth_glv_3_chn":{"bulat":4},"lth_glv_4_chn":{"mithril":5},"lth_boot_1_chn":{"mine":20},"lth_boot_2_chn":{"steel":20},"lth_boot_3_chn":{"bulat":4},"lth_boot_4_chn":{"mithril":5},"fw_sw1_1":{"mine":25},"fw_sw1_2":{"steel":20},"fw_sw1_3":{"bulat":4},"fw_sw1_4":{"mithril":5},"fw_sw2_1":{"mine":50},"fw_sw2_2":{"steel":40},"fw_sw2_3":{"bulat":8},"fw_sw2_4":{"mithril":10},"fw_shr_1":{"mine":30},"fw_shr_2":{"steel":40},"fw_shr_3":{"bulat":8},"fw_shr_4":{"mithril":10},"fw_shc_1":{"mine":60},"fw_shc_2":{"steel":60},"fw_shc_3":{"bulat":12},"fw_shc_4":{"mithril":15},"bow":{"saw":20},"bowforest":{"oak":20},"bow_yew":{"yew":4},"bow_bakaut":{"ebony":5},"staff_t1":{"saw":25},"staff":{"oak":20},"staff_t3":{"yew":4},"staff2":{"ebony":5},"crossbow_t1":{"saw":30},"crossbow_t2":{"oak":20},"crossbow":{"yew":4},"crossbow_t4":{"ebony":5},"club":{"saw":15},"club_oak":{"oak":20},"club_yew":{"yew":4},"club_bakaut":{"ebony":5},"sling_sheep":{"sheep":10},"sling_goat":{"goat":10},"sling_cow":{"cow":10},"sling_deer":{"deer":10},"lth_cap_1_lth":{"sheep":10},"lth_cap_2_lth":{"goat":10},"lth_cap_3_lth":{"cow":10},"lth_cap_4_lth":{"deer":10},"lth_coat_1_lth":{"sheep":20},"lth_coat_2_lth":{"goat":20},"lth_coat_3_lth":{"cow":20},"lth_coat_4_lth":{"deer":20},"lth_shl_1_lth":{"sheep":10},"lth_shl_2_lth":{"goat":10},"lth_shl_3_lth":{"cow":10},"lth_shl_4_lth":{"deer":10},"lth_glv_1_lth":{"sheep":8},"lth_glv_2_lth":{"goat":8},"lth_glv_3_lth":{"cow":8},"lth_glv_4_lth":{"deer":8},"lth_boot_1_lth":{"sheep":12},"lth_boot_2_lth":{"goat":12},"lth_boot_3_lth":{"cow":12},"lth_boot_4_lth":{"deer":12},"lth_cap_1_rlt":{"sheep":15},"lth_cap_2_rlt":{"goat":15},"lth_cap_3_rlt":{"cow":15},"lth_cap_4_rlt":{"deer":15},"lth_coat_1_rlt":{"sheep":30},"lth_coat_2_rlt":{"goat":30},"lth_coat_3_rlt":{"cow":30},"lth_coat_4_rlt":{"deer":30},"lth_shl_1_rlt":{"sheep":15},"lth_shl_2_rlt":{"goat":15},"lth_shl_3_rlt":{"cow":15},"lth_shl_4_rlt":{"deer":15},"lth_glv_1_rlt":{"sheep":12},"lth_glv_2_rlt":{"goat":12},"lth_glv_3_rlt":{"cow":12},"lth_glv_4_rlt":{"deer":12},"lth_boot_1_rlt":{"sheep":18},"lth_boot_2_rlt":{"goat":18},"lth_boot_3_rlt":{"cow":18},"lth_boot_4_rlt":{"deer":18},"hy-scepter":{"mithril":10},"hy-staff":{"ebony":10},"tl_axe_1":{"mine":80,"saw":60},"tl_axe_2":{"steel":200,"oak":200},"tl_axe_3":{"bulat":40,"yew":40},"tl_axe_4":{"mithril":50,"ebony":50},"tl_pick_1":{"mine":100,"saw":50},"tl_pick_2":{"steel":200,"oak":200},"tl_pick_3":{"bulat":40,"yew":40},"tl_pick_4":{"mithril":50,"ebony":50},"tl_sick_1":{"mine":60,"saw":30},"tl_sick_2":{"steel":200,"oak":200},"tl_sick_3":{"bulat":40,"yew":40},"tl_sick_4":{"mithril":50,"ebony":50}};
export const BUY_K = 0.3;
export const BUY_MAX = 1000;   // MR-CAP1K 27.11 (Дрон: «любая вещь не дороже 1к голды»): потолок цены скупки за штуку, 🪙
const BUY_BASE = { mine: 9, saw: 5, sheep: 9 };   // LTH-FIX 01.12.2026 (Дрон: «цену из кожи подгони под другие цены крафта, так же и скупку»): постоянные цены I сорта, как у продажи (металл 9, доски 5, кожа 9), без рынка
const BUY_UP = { steel: ['mine', 10], bulat: ['steel', 10], mithril: ['bulat', 10], oak: ['saw', 10], yew: ['oak', 10], ebony: ['yew', 10], goat: ['sheep', 2], cow: ['goat', 2], deer: ['cow', 2] };
export function buyUnits(lots) {
  const u = {};
  for (const k of ['mine', 'saw', 'sheep']) u[k] = BUY_BASE[k];   // LTH-FIX 01.12: основа скупки больше не берётся с рынка
  for (const k in BUY_UP) { const [b, n] = BUY_UP[k], d = u[b] * n, v = vwapOf(lots, 'crs:' + k); u[k] = v > 0 ? Math.min(v, d) : d; }
  return u;
}
/** Цена скупки (🪙) по рецепту: floor(себестоимость × 0,3), не меньше 1 и не больше BUY_MAX. */
export function buyPrices(lots) {
  const u = buyUnits(lots), o = {};
  for (const r in BUY_RCP) { let c = 0; for (const k in BUY_RCP[r]) c += BUY_RCP[r][k] * (u[k] || 0); o[r] = Math.min(BUY_MAX, Math.max(1, Math.floor(c * BUY_K))); }
  return o;
}
let bpC = null, bpAt = 0;
export function buyPricesCached(dir) {
  if (bpC && Date.now() - bpAt < 60000) return bpC;
  let lots = []; try { lots = JSON.parse(fs.readFileSync(dir + '/market.json', 'utf8')).lots || []; } catch (_) {}
  bpC = buyPrices(lots); bpAt = Date.now(); return bpC;
}

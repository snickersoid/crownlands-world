// MERCH 10.11.2026 (Джарвис): странствующие торговцы вместо Оружейной — сначала только для тестеров магазина (SG_SHOP_TESTERS).
// Подключается из new-lands.mjs: merchInit(dep) + merchWrap(OPS) после sgOps/landOps; в meView — merch: merchView(p).
// Режим (env SG_MERCH): не задан — торговцы у тестеров (sgShopTester), 'all' — у всех, кому открыт магазин, 'off' — ни у кого.
// Остальные игроки — без изменений (Оружейная, SHOP_STOP).
//
// Торговцы (DESIGN.md §MERCH): arms — оружейник (грейды, чертежи, ремонт, обмен с зачётом, ремкомплекты, печать, гравировка, баффы),
//   tailor — портниха (облики, броня, сеты, следы/рамки/флаги), goods — хозяйственник (знамя, воробей, купола, двойник),
//   rare — купчиха редкостей (облики и питомцы из паков).
// Встречи: сервер раз в CYCLE назначает каждому торговцу «заезд» к игроку — путь по большому кругу мимо игрока (в 9 м),
//   по свободному от воды направлению (клиент присылает маску hd). Игрок подошёл / открыл лавку — торговец стоит STOP_MS
//   (каждая покупка продлевает, всего не дольше STOP_MAX). Покупка — только рядом: поза игрока (server.mjs kgPose, свежая) в NEAR_M
//   от места торговца, которое сервер считает сам (те же формулы на клиенте: client/src/merch.ts).
// Грамота: сумма покупок у торговца ≥ CHARTER_C (реальные центы CROWN) — торговец выдаёт грамоту и дальше ездит по кругу
//   (радиус LOOP_R) рядом с тем местом, где её выдал; клиент показывает его метку на карте мира.
//   MR-MAP 30.11 (Дрон: «показывать на карте их местоположение тем, кто выполнил продажу/закупку от N золотых»): в сумму грамоты входит и скупка —
//     продажа торговцу через «💰 Скупка» (merch_sell), плюс прошлые продажи из журнала merch-buy.jsonl задним числом (один раз, флаг mp);
//     порог — 1000 🪙 на торговца (CHARTER_C; было 100000 «центов» при показе /100 — игра писала «/1000»), показ 1:1; грамота = его метка на Карте мира (client/src/merch.ts marks).
import fs from 'fs';
import crypto from 'crypto';

let D = null;
const R = 2400;                          // PLANET_R (client kingdom-world.ts, server KG_PLANET_R)
export const MERCH_IDS = ['arms', 'tailor', 'goods', 'rare'];
export const CHARTER_C = 1000;               // 1000 🪙 — грамота: покупки у торговца + скупка им (MR-MAP 30.11; было 100000 «центов» = 1000 CROWN при показе /100 — с золотом 1:1 число и показ «/1000» совпадают)
const FAST = () => process.env.MERCH_FAST === '1';   // ТОЛЬКО песочница: встречи чаще (робот)
const TK = () => (FAST() ? 0.1 : 1);
const CYCLE = () => 10 * 60000 * TK();   // каждого торговца можно встретить раз в ~10 минут игры
const FIRST = { arms: 45000, tailor: 180000, goods: 330000, rare: 480000 };   // первая встреча после входа (вразбивку)
const FIRST_FAST = { arms: 8000, tailor: 20000, goods: 32000, rare: 44000 };
const PATH_L = 420, PATH_SP = 2.8, PASS_OFF = 9;   // м, м/с, м — проезд ~2.5 мин, ближе всего — в 9 м от игрока
const STOP_MS = () => 120000, STOP_MAX = 10 * 60000;   // стоит 2 мин (и в песочнице: робот успевает посмотреть и купить)
const NEAR_M = 45;                       // покупка — не дальше 45 м (с запасом на задержку позы; Дрон 11.11: было 30, клиент открывает лавку с 28 м)
const STOP_NEAR_M = 80;                  // «заметил лорда» — торговец сворачивает к нему и останавливается (было 40, 50; клиент шлёт с 60 м)
const LOOP_R = 350, LOOP_SP = 1.2;       // круг торговца с грамотой: ~2.2 км, ~30 мин
const POSE_FRESH = 25000;
let GEOI = null; import('./quests-geo.mjs').then((m) => { GEOI = m; }).catch(() => {});   // ISLEDROP 13.11: остров по позе
// Дрон 11.11 «никакой торговец с телегой Дрона не замечает, пусть отъе…»: этим игрокам торговец не сворачивает к ним и сам не встаёт;
//   телега просто проезжает мимо, лавку можно открыть только своей кнопкой 🛒 (клиент: mv.ign).
const MERCH_IGNORE = new Set(['446223925']);
const ignored = (id) => MERCH_IGNORE.has(String(id));

// ═══ MERCH3 11.11 (Олег: «торговцы появлялись только один раз… после этого не появляются сами, а рандомно ходят по материкам») ═══
// Знакомство: каждый торговец один раз подъезжает к лорду (прежний заезд, лавку сам не открывает). Дальше — странствия: у каждого торговца
// один общий для всех игроков маршрут по суше материков (кольца MR_LOOPS сняты роботом с карты воды самой игры — merchLand, проверка каждые 8 м;
// между материками — переправа, торговец не виден). Где он сейчас — функция времени сервера и общей остановки S().merchW[m] { d0, ts, sp }
// (подошёл игрок — торговец стоит для всех). Клиент считает то же по тем же формулам (client/src/merch.ts, MR_LOOPS — та же копия, версия MR_RV).
// ═══ MERCH-ALL 11.11 (Олег: «убирай грейды… выкатывай всем») ═══
export const gradesOff = () => String(process.env.SG_GRADES || '').trim().toLowerCase() === 'off';   // грейды не продаются, в бою не считаются
const WPN_IDS = new Set(['sword', 'sword1h', 'axe', 'bow', 'bowforest', 'staff', 'staff2', 'staff-arcane', 'shield', 'axe2h', 'steelsword', 'crossbow', 'dagger', 'wand', 'spellbook']);
// ═══ DROP2 11.11 (Олег: «шанс по месту»): свитки заточки из монстров по зонам — DESIGN §DROP2 ═══
// Клиент (kingdom-world.ts killXp → localStorage surv:kw-sg-drop) копит убийства по зонам: c1/c2/c3 — этажи пещеры (скелеты/волки/мораки),
// b — Страж выхода (главный босс 3-го этажа), m — материк, k — Кагун; dv — метка устройства. Шлёт счётчики в опросе торговцев (merch_view, раз в 15 с) полем dz.
// Сервер — судья: зона засчитывается, только если сервер сам видел лорда в ней (поза server.mjs kgPose: cf — этаж пещеры; на поверхности —
// материк по ближайшему центру NL_GEO) за последние ZONE_GRACE; отчёт не чаще раза в 10 с и ≤ 15 убийств; потолки убийств по зонам (DZ_*);
// Страж — ровно 1 свиток за убийство и не чаще его возрождения (обновление пещеры 3 ч, client/src/environment/cave.ts CAVE_REFRESH).
// Старый клиент (только mk) — убийства в зону, где сервер видит лорда сейчас (без Стража). SG_DROP=off — выключить. Журнал mp-data/sg-drop.jsonl (поле zone).
const DROP_ON = () => !['off', '0'].includes(String(process.env.SG_DROP || '').trim().toLowerCase());
const tnow = () => (D && D.nowFn ? D.nowFn() : Date.now());   // тесты подменяют часы
export const DZ_P = { c1: 0.10, c2: 0.10, c3: 0.10, m: 0.05, k: 0.45, g: 0.20, i: 0.03 };   // ISLEDROP 13.11 (Дрон): нуб-остров (i) — 3%   // шанс за убийство; Страж (b) — 100%; Кагун 25→20% (Дрон 11.11); KDROP 13.11 (Дрон): Кагун 45%, Могильник (g) — прежние 20%
const DZ_ZONES = ['c1', 'c2', 'c3', 'b', 'm', 'k', 'g', 'i'];
const DZ_GAP = 10000, DZ_MAXK = 15;                 // отчёт не чаще раза в 10 с, ≤ 15 убийств за отчёт (опрос — раз в 15 с)
const ZONE_GRACE = 5 * 60000;                       // зона засчитывается, если лорд был в ней не позже 5 мин назад
const H1 = 3600000, CAVE_WIN = 3 * H1;              // окно пещеры = её обновление (3 ч)
const BP_PEND_MS = 3 * H1;                          // CORPSE-SCR 11.11: свиток лежит в теле монстра (ждёт bp_pick) не дольше 3 ч, потом сгорает
export const DZ_CAP = {
  surfH: 240, surfD: 1200,                          // материк + Кагун: убийств в час (1 за 15 с без передышки) / в сутки по Москве (2 × лучшее среднее беты ~570)
  caveW: { c1: 64, c2: 26, c3: 18 },                // этажи пещеры за 3 ч: 2 × монстров этажа (32/13/9) — стык двух обновлений
  caveD: { c1: 256, c2: 104, c3: 72 },              // в сутки: 8 обновлений × монстров этажа
  bossCd: 3 * H1,                                   // Страж: 1 свиток не чаще раза в 3 ч (его возрождение)
  scrH: 108, scrD: 540,                             // запасной потолок свитков (без Стража) в час / в сутки = потолок убийств × 45% (KDROP 13.11, было 60/300 при 25%)
};
// центры материков (new-lands.mjs NL_GEO.centers; проверено: 29/29 владений и все точки маршрутов торговцев — свой материк)
const CONT_C = { kryazh: [0.7472, 0.6386, -0.1843], niva: [0.2573, -0.0658, 0.9641], bor: [-0.3841, 0.0966, -0.9182], kagun: [-0.7796, -0.6005, 0.1776] };
export function contOfDir(v) {
  let best = '', bd = -9; const l = Math.hypot(v[0], v[1], v[2]) || 1;
  for (const k in CONT_C) { const c = CONT_C[k], d = (v[0] * c[0] + v[1] * c[1] + v[2] * c[2]) / l / Math.hypot(c[0], c[1], c[2]); if (d > bd) { bd = d; best = k; } }
  return best;
}
/** Зона лорда по свежей позе сервера: c1..c3 — этаж пещеры, k — Кагун, m — другой материк, null — позы нет. */
export function zoneOf(id) {
  try {
    const q = D.posOf ? D.posOf(id) : null; if (!q || !(tnow() - q.seen < POSE_FRESH)) return null;
    const cf = Math.floor(Number(q.cf) || 0); if (cf >= 1 && cf <= 3) return 'c' + cf;
    const v = [Number(q.x) || 0, Number(q.y) || 0, Number(q.z) || 0]; if (Math.hypot(...v) < 100) return null;
    try { const c = GEOI && GEOI.POINTS.isle, l = Math.hypot(...v), lc = c ? Math.hypot(c[0], c[1], c[2]) : 0;   // ISLEDROP 13.11: нуб-остров — зона i
      if (c && lc && Math.acos(Math.max(-1, Math.min(1, (v[0] * c[0] + v[1] * c[1] + v[2] * c[2]) / l / lc))) * l < GEOI.ISLE_RAD) return 'i'; } catch (_) {}
    return contOfDir(v) === 'kagun' ? 'k' : 'm';
  } catch (_) { return null; }
}
const mskDay = (t) => new Date(t + 3 * H1).toISOString().slice(0, 10);
export function dropRoll(p, d) {
  if ((true)) return 0;   // ITEMS-2011 20.11 (Дрон: «убери из игры заточки»): свитки заточки из монстров больше не выпадают
  if (!DROP_ON() || !p) return 0;
  const s = st(p), t = tnow();
  const z = s.dz && typeof s.dz === 'object' ? s.dz : (s.dz = {});
  z.seen = z.seen && typeof z.seen === 'object' ? z.seen : {}; z.log = Array.isArray(z.log) ? z.log : []; z.sh = Array.isArray(z.sh) ? z.sh : [];
  const zn = zoneOf(p.id); if (zn) z.seen[zn] = t;
  // отчёт: dz (новый клиент) или mk (старый — всё в зону, где лорд сейчас)
  let rep = null, dv = '';
  if (d && d.dz && typeof d.dz === 'object') {
    rep = {}; for (const k of DZ_ZONES) { const v = Math.floor(Number(d.dz[k]) || 0); rep[k] = v >= 0 && v < 1e9 ? v : 0; }
    dv = String(d.dz.dv || '').slice(0, 16);
  } else {
    const mk = Math.floor(Number(d && d.mk)); if (!(mk >= 0)) return 0;
    rep = { L: mk }; dv = 'legacy';
  }
  const keys = Object.keys(rep);
  if (!z.last || typeof z.last !== 'object' || z.dv !== dv || keys.some((k) => !(z.last[k] >= 0) || rep[k] < z.last[k])) {   // первый отчёт / другое устройство / сброс — только запомнить
    z.last = rep; z.dv = dv; z.at = t; return 0;
  }
  if (t - (z.at || 0) < DZ_GAP) return 0;                                         // не чаще раза в 10 с (убийства копятся)
  const dl = {}; for (const k of keys) dl[k] = rep[k] - z.last[k];
  z.last = rep; z.at = t;
  if (dl.L > 0) { const lz = zn || 'm'; dl[lz] = dl.L; } delete dl.L;              // старый клиент: в зону позы (Стража не бывает)
  const rej = {}, cap = {}, ok = {};
  // ≤ 15 убийств за отчёт: сначала Страж и пещера, потом поверхность
  let room = DZ_MAXK;
  for (const k of ['b', 'c3', 'c2', 'c1', 'k', 'g', 'm', 'i']) {
    const n = Math.max(0, dl[k] || 0); if (!n) continue;
    const lim = k === 'b' ? 1 : room, a = Math.min(n, lim); if (n > a) cap[k] = n - a;
    room -= a; if (a) ok[k] = a;
  }
  // зона: сервер видел лорда там (Страж — на 3-м этаже)
  for (const k in ok) { const zz = k === 'b' ? 'c3' : k === 'g' ? 'k' : k;   // KDROP 13.11: Могильник сервер видит как Кагун
    if (!(t - (z.seen[zz] || 0) <= ZONE_GRACE)) { rej[k] = ok[k]; delete ok[k]; } }
  // потолки убийств
  const day = mskDay(t); if (z.day !== day) { z.day = day; z.dd = {}; z.sd = 0; }
  z.dd = z.dd && typeof z.dd === 'object' ? z.dd : {};
  z.log = z.log.filter((e) => Array.isArray(e) && t - e[0] < CAVE_WIN);
  const inWin = (k, w) => z.log.reduce((a, e) => a + (e[1] === k && t - e[0] < w ? e[2] : 0), 0);
  const take = (k, left) => { const a = Math.max(0, Math.min(ok[k], left)); if (ok[k] > a) cap[k] = (cap[k] || 0) + ok[k] - a; if (a) ok[k] = a; else delete ok[k]; };
  for (const k of ['c1', 'c2', 'c3']) if (ok[k]) take(k, Math.min(DZ_CAP.caveW[k] - inWin(k, CAVE_WIN), DZ_CAP.caveD[k] - (z.dd[k] || 0)));
  { const surfH = inWin('m', H1) + inWin('k', H1) + inWin('g', H1) + inWin('i', H1), surfD = (z.dd.m || 0) + (z.dd.k || 0) + (z.dd.g || 0) + (z.dd.i || 0); let left = Math.min(DZ_CAP.surfH - surfH, DZ_CAP.surfD - surfD);
    for (const k of ['k', 'g', 'm', 'i']) if (ok[k]) { take(k, left); left -= ok[k] || 0; } }
  if (ok.b && !(t - (z.bAt || 0) >= DZ_CAP.bossCd)) { cap.b = (cap.b || 0) + ok.b; delete ok.b; }   // Страж ещё не возродился
  // броски
  z.sh = z.sh.filter((x) => t - x < H1);
  const got = {}; let n = 0;
  for (const k of ['c1', 'c2', 'c3', 'k', 'g', 'm', 'i']) {
    const a = ok[k] || 0; let i = 0;
    for (; i < a; i++) {
      if (z.sh.length >= DZ_CAP.scrH || (z.sd || 0) >= DZ_CAP.scrD) break;
      if (crypto.randomInt(0, 10000) < DZ_P[k] * 10000) { got[k] = (got[k] || 0) + 1; n++; z.sh.push(t); z.sd = (z.sd || 0) + 1; }
    }
    if (i < a) { cap[k + '_scr'] = a - i; }
  }
  if (ok.b) { got.b = 1; n++; z.bAt = t; z.sd = (z.sd || 0) + 1; }
  for (const k in ok) { z.log.push([t, k, ok[k]]); z.dd[k] = (z.dd[k] || 0) + ok[k]; }
  if (n && d && d.cp) {   // CORPSE-SCR 11.11 (Дрон: «заточки падают в труп скелета, их надо поднимать»): новый клиент кладёт свиток в тело, в сумку — bp_pick, когда подняли (лорд или лошадь)
    s.bpP = (Array.isArray(s.bpP) ? s.bpP : []).filter((x) => Array.isArray(x) && t - x[0] < BP_PEND_MS && x[1] > 0); s.bpP.push([t, n]);
  } else if (n) {
    const g = p.sgGoods && typeof p.sgGoods === 'object' ? p.sgGoods : (p.sgGoods = {});
    g.bp = g.bp && typeof g.bp === 'object' ? g.bp : {}; g.bp.U = (Math.floor(Number(g.bp.U)) || 0) + n;
  }
  if (n || Object.keys(rej).length || Object.keys(cap).length) {
    const zone = Object.keys(got).join(',') || Object.keys(ok).join(',') || Object.keys(rej).concat(Object.keys(cap)).join(',');
    try { fs.appendFileSync((D.dataDir || '/data') + '/sg-drop.jsonl', JSON.stringify({ t, id: String(p.id), bp: 'U', n, zone, pose: zn, got, kills: ok, ...(Object.keys(rej).length ? { rej } : {}), ...(Object.keys(cap).length ? { cap } : {}), day: z.sd || 0, hour: z.sh.length, dv }) + '\n'); } catch (_) {}
  }
  if (!n) return 0;
  try { D.plog(p, got.b ? `📜 Страж выхода оставил свиток заточки${n > 1 ? ' (всего ×' + n + ')' : ''}.` : `📜 Свиток заточки выпал из монстра${n > 1 ? ' ×' + n : ''}.`); } catch (_) {}
  return n;
}
export const MR_RV = '0d1d4618';
const MR_LOOPS = {"kryazh":[[0.744887,0.638788,-0.192597],[0.214791,0.858165,-0.466281],[0.452548,0.810732,-0.371369],[-0.142297,0.989676,0.0171],[0.252057,0.964855,-0.074309],[0.249494,0.966377,-0.062199],[0.47158,0.874063,-0.11673],[0.384387,0.86317,0.327389],[0.561709,0.817399,0.127832],[0.799145,0.593092,0.09803],[0.796328,0.534519,0.28311],[0.941135,0.327185,-0.084937],[0.995864,0.090197,-0.0109],[0.965526,0.045457,-0.256307],[0.89295,-0.376479,-0.246786],[0.860341,0.309844,-0.404735],[0.854965,0.057598,-0.515479],[0.659398,0.593193,-0.461861],[0.568399,0.533899,-0.625999],[0.744887,0.638788,-0.192597]],"niva":[[0.655986,0.133997,0.742784],[0.511161,0.055346,0.857701],[0.256011,0.046802,0.96554],[0.0021,0.610395,0.792094],[0.113169,0.361647,0.925421],[-0.387898,0.698897,0.600897],[-0.144538,0.452012,0.880224],[-0.387582,0.274687,0.879959],[-0.135802,0.146794,0.979801],[0.00384,-0.171497,0.985177],[-0.166497,-0.235195,0.957581],[0.222584,-0.452931,0.863313],[0.178905,-0.673917,0.716818],[0.352518,-0.285078,0.891326],[0.404083,-0.422183,0.811467],[0.551212,-0.529662,0.644689],[0.627506,-0.728807,0.274003],[0.616828,-0.238807,0.749996],[0.789874,-0.328789,0.517683],[0.655986,0.133997,0.742784]],"bor":[[-0.643817,0.349032,-0.680937],[-0.752051,0.483468,-0.447971],[-0.624689,0.550938,-0.553381],[-0.649167,0.740362,-0.174491],[-0.354635,0.526885,-0.772416],[-0.293109,0.757822,-0.582917],[-0.377609,0.181904,-0.907922],[-0.116368,0.217206,-0.969165],[0.069398,0.28749,-0.955266],[0.090801,-0.356404,-0.929909],[0.320398,-0.676695,-0.662895],[0.036676,-0.423452,-0.905176],[-0.370805,-0.473207,-0.799111],[-0.392511,-0.25427,-0.883902],[-0.76541,0.0382,-0.642408],[-0.629434,0.063406,-0.774463],[-0.643817,0.349032,-0.680937]],"kagun":[[-0.702482,-0.582594,0.408781],[-0.818677,-0.445463,0.362395],[-0.898364,-0.388661,0.204656],[-0.894863,-0.445463,0.027966],[-0.810226,-0.582594,-0.064173],[-0.694031,-0.719726,-0.017786],[-0.614344,-0.776527,0.139953],[-0.617845,-0.719726,0.316643],[-0.702482,-0.582594,0.408781]]};
const MR_ORDER = { arms: ['kryazh', 'niva', 'bor', 'kagun'], tailor: ['niva', 'bor', 'kagun', 'kryazh'], goods: ['bor', 'kagun', 'kryazh', 'niva'], rare: ['kagun', 'kryazh', 'niva', 'bor'] };
const WANDER_SP = 2.5, SEA_K = 0.25;   // м/с по суше; переправа считается за четверть длины (не виден)
const INTRO_GAP = 60000;               // между знакомствами разных торговцев — не меньше минуты
/** Маршрут торговца: точки колец его материков подряд (каждое кольцо — от точки, ближайшей к прошлому материку), h — «отсюда переправа». */
export function mrBuild(m) {
  const nr = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const pts = [], hide = [];
  for (const reg of MR_ORDER[m] || []) {
    const L0 = (MR_LOOPS[reg] || []).map(nr); if (L0.length < 3) continue;
    const L = L0.slice(0, -1);   // кольцо замкнуто: последняя = первая
    let st = 0;
    if (pts.length) { const q = pts[pts.length - 1]; let bd = 9; L.forEach((x, i) => { const dd = 1 - (x[0] * q[0] + x[1] * q[1] + x[2] * q[2]); if (dd < bd) { bd = dd; st = i; } }); hide[hide.length - 1] = 1; }
    for (let i = 0; i <= L.length; i++) { pts.push(L[(st + i) % L.length]); hide.push(0); }
  }
  if (pts.length) hide[hide.length - 1] = 1;   // с последнего материка — переправа к первому
  const cum = [0];
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; const l = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * R; cum.push(cum[i] + l * (hide[i] ? SEA_K : 1)); }
  return { pts, hide, cum, total: cum[cum.length - 1] };
}
const MR = {}; const mrOf = (m) => MR[m] || (MR[m] = mrBuild(m));
/** Где на маршруте торговец, пройдя dist м: { d, f, hide }. */
export function routeAt(m, dist) {
  const r = mrOf(m); if (!r.total) return null;
  let x = dist % r.total; if (x < 0) x += r.total;
  let lo = 0, hi = r.pts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (r.cum[mid] <= x) lo = mid; else hi = mid - 1; }
  const a = r.pts[lo], b = r.pts[(lo + 1) % r.pts.length], seg = r.cum[lo + 1] - r.cum[lo], k = seg > 0 ? (x - r.cum[lo]) / seg : 0;
  const om = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  if (om < 1e-9) return { d: a, f: basis(a)[0], hide: !!r.hide[lo] };
  const sn = Math.sin(om), d = nrm(add(scl(a, Math.sin((1 - k) * om) / sn), b, Math.sin(k * om) / sn));
  const f = nrm(add(b, d, -dot(b, d)));
  return { d, f, hide: !!r.hide[lo] };
}
/** Общее для всех игроков состояние странствия (сохраняется с миром): пройдено d0 к ts, дальше sp м/с; st0 — начало стоянки (как у заезда). */
function wOf(m) {
  const S = D && D.S ? D.S() : null; if (!S) return null;
  const W = S.merchW && typeof S.merchW === 'object' ? S.merchW : (S.merchW = {});
  if (!W[m] || !(Number(W[m].sp) > 0)) { const i = MERCH_IDS.indexOf(m); W[m] = { d0: Math.round((mrOf(m).total || 0) * (i * 0.13)), ts: now(), sp: WANDER_SP }; }
  return W[m];
}

// ── геометрия на шаре (единичные векторы; повторена в client/src/merch.ts) ──
const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const r5 = (v) => v.map((x) => Math.round(x * 1e6) / 1e6);
export function basis(c) { let e = crs(c, [0, 1, 0]); if (Math.hypot(...e) < 1e-4) e = crs(c, [1, 0, 0]); e = nrm(e); return [e, crs(c, e)]; }
/** Пройдено метров к моменту t: до ts стоит на d0, дальше едет со скоростью sp.
 *  Дрон 11.11 «не подъезжают»: остановка с подъездом — с ta едет от da до d0 (ближайшая к лорду точка пути), там стоит до ts. */
export const motion = (m, t) => (t >= m.ts ? m.d0 + (t - m.ts) / 1000 * m.sp
  : m.ta != null && m.da != null ? Math.min(m.d0, m.da + Math.max(0, t - m.ta) / 1000 * Math.abs(m.sp)) : m.d0);
/** Заезд: точка и «вперёд» по большому кругу из s в сторону f. */
export function pathAt(v, t) { const dist = Math.min(v.L, motion(v, t)), a = dist / R; return { d: nrm(add(scl(v.s, Math.cos(a)), v.f, Math.sin(a))), f: nrm(add(scl(v.s, -Math.sin(a)), v.f, Math.cos(a))), end: dist >= v.L }; }
/** Круг торговца с грамотой: центр c, радиус r (м), угол th0 + пройдено / r. */
export function loopAt(ch, t) {
  const th = ch.th0 + motion(ch, t) / ch.r, [e, n] = basis(ch.c), rho = ch.r / R;
  const dt = add(scl(e, Math.cos(th)), n, Math.sin(th)), sg = ch.sp < 0 ? -1 : 1;
  return { d: nrm(add(scl(ch.c, Math.cos(rho)), dt, Math.sin(rho))), f: scl(nrm(add(scl(e, -Math.sin(th)), n, Math.cos(th))), sg), end: false };
}
const arcM = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(nrm(a), nrm(b))))) * R;
/** Путь заезда мимо точки P: направление h (0…7, по 45° от basis(P).e), сбоку PASS_OFF м. Повторён в клиенте (маска hd). */
export function planPath(P, h, L = PATH_L) {
  const [e, n] = basis(P), ang = h * Math.PI / 4;
  const T = nrm(add(scl(e, Math.cos(ang)), n, Math.sin(ang))), N = nrm(crs(P, T));
  const o = PASS_OFF / R, C = nrm(add(scl(P, Math.cos(o)), N, Math.sin(o)));
  const TC = nrm(crs(N, C));   // «вперёд» в точке C (тот же большой круг, что и T в P)
  const b = (L / 2) / R;
  return { s: nrm(add(scl(C, Math.cos(b)), TC, -Math.sin(b))), f: nrm(add(scl(C, Math.sin(b)), TC, Math.cos(b))) };
}

// ── кто в режиме торговцев ──
// ITEMS-2011 20.11 (Дрон: «пока что убрать торговцев оружием, броней и хоз товаров»): оружейник, портниха, хозяйственник — не ездят и не продают; купчиха редкостей осталась
export const MERCH_OFF = new Set([]);   // MR-LIVE 26.11 (Дрон: «все торговцы готовы, убирай их от Дрона и запускай в мир»): оружейник, портниха, хозяйственник снова у всех (было ['arms', 'tailor', 'goods'])
// TLR-CRF 26.11 (Дрон: «у портнихи Златы убрать облики, броню, следы, рамки, флаги; на продажу — сет кольчуги из металла и сет кожи»):
// портниха открыта только Дрону (как TAILOR_ONLY в клиенте merch.ts), продаёт только эти 10 вещей; цена — shop:<id> в crown-prices-gram.json
const TAILOR_ON = new Set(['446223925']);
const offFor = (m, id) => MERCH_OFF.has(m) && !((m === 'tailor' || m === 'goods' || m === 'arms') && TAILOR_ON.has(String(id)));   // HZ-GAME 26.11: хозяйственник Фрол — тоже только Дрону   // ARM-CRF 26.11: и оружейник Гордей
// ARM-CRF 26.11 (Дрон: «у оружейника Гордея убери всё, что он продаёт, добавь всё оружие, что крафтим в первом металле, коже, дереве; цена — ресурсы с рынка +30%; расходники убери»):
// рецепт I сорта → модель оружия (как плитка крафта { id: модель, r: рецепт }); в look_buy item = 'a:<рецепт>', цена — arms:<рецепт> в crown-prices-gram.json
export const ARMS_CRF = { fw_sw1_1: 'sword1h', fw_sw2_1: 'csword2h', club: 'club', bow: 'bow', staff_t1: 'staff', crossbow_t1: 'crossbow', sling_sheep: 'sling' };
const armsCrf = (id) => (/^a:/.test(id) && Object.prototype.hasOwnProperty.call(ARMS_CRF, id.slice(2)) ? id.slice(2) : null);
// TOOLS4 27.11 (Дрон: «всем продавцам с повозкой — в продажу инструменты добычи, самые первые, по себестоимости +30%»): I сорт, у любого из четверых;
// look_buy item = 't:<рецепт>', mer — тот торговец, у кого купил (рядом), цена — tool:<рецепт> в crown-prices-gram.json (MR-MKT: металл + доски с рынка × 1,3)
export const TOOLS_CRF = { tl_axe_1: 'tool-axe', tl_pick_1: 'tool-pickaxe', tl_sick_1: 'tool-sickle' };
const toolsCrf = (id) => (/^t:/.test(id) && Object.prototype.hasOwnProperty.call(TOOLS_CRF, id.slice(2)) ? id.slice(2) : null);
// HZ-GAME 26.11 (Дрон: «у Фрола повозка и телега — цены как в игре: золото плюс ресурсы»): золото — ключи мира world:cart1/2/3 (как кружок телеги в мире),
// ресурсы (сырьё материка / доски, еда, металл — как улучшение телеги в мире) списывает клиент со склада участка через закон ресурсов (shop-grades-ui mxAsk)
const HZ_CART_KEY = { wagon: 'world:cart1', cart2: 'world:cart2', cart3: 'world:cart3' };
export const TAILOR_CRF = /^lth_(cap|coat|shl|glv|boot)_1_(chn|lth)$/;
// MR-LIVE 26.11: стоянка снята (PARK_UID пустой), торговцы ездят по миру. Было — MR-PARK 26.11: у Дрона торговцы стоят в ряд у его двора (клиент merch.ts PARK) — сервер считает их там же, иначе «далеко»
const PARK_UID = '', PARK_F = [-0.05554, -0.99555, -0.07608];
const PARK = { arms: [-0.593035, 0.094196, -0.799647], tailor: [-0.589012, 0.094199, -0.802616], goods: [-0.584973, 0.094199, -0.805564], rare: [-0.58092, 0.094196, -0.808492] };
export function merchOn(id) {
  if (!D || id == null) return false;
  const m = String(process.env.SG_MERCH || '').trim().toLowerCase();
  if (m === 'off' || m === '0') return false;
  if (D.stoppedFor(id)) return false;   // магазин этому игроку закрыт — торговцев нет
  if (m === 'all') return true;
  return D.tester(id);
}

/** Ключи таблицы GRAM (crown-prices-gram.json, перечитывается раз в 30 с): облики/броня shop:*, вещи паков pack:*. */
let tkAt = 0, tk = [];
function tblKeys() {
  const t = now(); if (t - tkAt < 30000) return tk; tkAt = t;
  try { const j = JSON.parse(fs.readFileSync((D.dataDir || '/data') + '/crown-prices-gram.json', 'utf8')); tk = Object.keys((j && j.items) || {}).filter((k) => /^(shop|pack):/.test(k)); } catch (_) { /* прежний список */ }
  return tk;
}
// ── что у кого (сервер — судья: операция → торговец) ──
import { VG_IDS, VG_ARMS, vgOn, vgView } from './vgear.mjs';
import { merchMktStart, buyPricesCached } from './merch-mkt.mjs';   // MR-BUY 26.11: + цены скупки
import { imkInit, imkView, imkList, imkBuy, imkCancel, imkPrice, imkPending, imkAck, imkPendFor } from './imk.mjs';   // IMK 30.11: рынок ✨ эксклюзивов (один на всех торговцев)
   // MR-MKT 26.11: цены Гордея и Златы ходят за рынком   // VGEAR 11.11: «Доспех Странника»
const LOOK_TAILOR = (id) => TAILOR_CRF.test(id);   // TLR-CRF 26.11: было /^(skin|armor)-/ — облики и броня
const lookKey = (id, mer = '') => {   // TOOLS4 27.11: mer — у кого покупают (инструменты есть у всех)
  const pk = 'pack:' + id, sk = 'shop:' + id, ce = D.ce();
  if (!ce || !ce.pegA) return null;
  const ar = armsCrf(id); if (ar) return ce.pegA('arms:' + ar) != null ? { key: 'arms:' + ar, mer: 'arms' } : null;   // ARM-CRF 26.11
  const tl = toolsCrf(id); if (tl) return ce.pegA('tool:' + tl) != null ? { key: 'tool:' + tl, mer: MERCH_IDS.includes(mer) ? mer : 'arms' } : null;   // TOOLS4 27.11: у любого торговца
  if (ce.pegA(pk) != null) return { key: pk, mer: 'rare' };
  if (VG_IDS.has(id)) return null;   // ARM-CRF 26.11: у Гордея вещей Странника больше нет (было: скипетр/посох/щит — Оружейник)   // TLR-CRF 26.11: у портнихи Странника больше нет
  // ARM-CRF 26.11: обычного оружия (WPN_IDS, shop:<оружие>) у Гордея больше нет — только крафтовое I сорта
  if (LOOK_TAILOR(id) && ce.pegA(sk) != null) return { key: sk, mer: 'tailor' };
  return null;
};
const SG_ARMS = /^sg:(kit-|seal|engrave|quiver|focus|hone)/, SG_COS = /^sg:(trail|frame|flag)-/;
export const OP_MER = {
  grade_buy: () => 'arms', grade_repair: () => 'arms', bp_buy: () => 'arms',
  grade_enchant: (d) => (d && d.buy ? 'arms' : null),   // своим чертежом — где угодно (окно Героя); «купить и заточить» — у оружейника
  sg_buy: (d) => { const g = String((d && d.item) || ''); return SG_COS.test(g) ? 'tailor' : SG_ARMS.test(g) ? 'arms' : 'arms'; },
  goods_buy: () => 'goods', dome_buy: () => 'goods', twin_buy: () => 'goods',
  look_buy: (d) => { const k = lookKey(String((d && d.item) || ''), String((d && d.mer) || '')); return k ? k.mer : 'tailor'; },
};

// BRAIN-0 E8 (07.12.2026, «Всё в мозгу», №4): скупка торговца берёт только штуку, которая есть в зеркале профиля игрока на сервере (surv:craft.it:
// тот же u, не надета, тот же рецепт, прочность 100). Сумку по-прежнему считает телефон и он же шлёт зеркало — временная мера до серверного склада (BRAIN-2).
// Честный клиент перед продажей отправляет профиль сразу (flushNow); отказ — sell_nobag и строка в merch-buy-abuse.jsonl.
function bagItem(id, u) {
  try {
    const f = (D.profileDir || ((D.dataDir || '/data') + '/profiles')) + '/' + String(id).replace(/[^0-9]/g, '') + '.json';
    const o = JSON.parse(fs.readFileSync(f, 'utf8')), e = o && o.keys && o.keys['surv:craft'];
    let c = null; try { c = e && typeof e.v === 'string' ? JSON.parse(e.v) : e && e.v; } catch (_) { c = null; }
    const it = c && Array.isArray(c.it) ? c.it : [];
    return it.find((q) => q && q.u === u) || null;
  } catch (_) { return null; }
}
// ── состояние игрока ──
function st(p) {
  const m = p.merch && typeof p.merch === 'object' ? p.merch : (p.merch = {});
  m.sum = m.sum || {}; m.ch = m.ch || {}; m.v = m.v || {}; m.nx = m.nx || {}; m.looks = m.looks || {};
  if (MRMAP_ON && m.mp !== 2) mrmapBack(p, m);   // MR-MAP 30.11
  // MERCH3 11.11: знакомства { m: время }. Перенос: кто уже встречал торговцев по старому расписанию (есть nx) — с ними уже знаком (кроме едущего сейчас)
  if (!m.intro || typeof m.intro !== 'object') { m.intro = {}; for (const k of MERCH_IDS) if (m.nx[k] && !m.v[k]) m.intro[k] = 1; }
  return m;
}
const now = () => Date.now();
function poseDir(id) {
  try { const q = D.posOf ? D.posOf(id) : null; if (!q || !(now() - q.seen < POSE_FRESH)) return null; const v = [Number(q.x) || 0, Number(q.y) || 0, Number(q.z) || 0]; return Math.hypot(...v) > 100 ? nrm(v) : null; } catch (_) { return null; }
}
/** Где торговец m сейчас для игрока (заезд или круг с грамотой), null — его нет рядом с этим игроком. */
export function merchAt(p, m, t = now()) {
  if (p && String(p.id) === PARK_UID && PARK[m]) return { d: PARK[m], f: PARK_F, end: false, via: 'p', mo: null };   // MR-PARK 26.11
  const s = st(p), v = s.v[m];
  if (v && motion(v, t) < v.L) return { ...pathAt(v, t), via: 'v', mo: v };   // знакомство (один раз)
  const g = wOf(m); if (!g) return null;   // MERCH3: странствие — одно место для всех игроков
  const r = routeAt(m, motion(g, t)); if (!r || r.hide) return null;   // на переправе не виден
  return { d: r.d, f: r.f, end: false, via: 'w', mo: g };
}
/** Круг с центром рядом с точкой M так, чтобы торговец продолжил ехать оттуда, где стоит (d0/ts — та же остановка). */
function recenter(ch, M, F, t, keepTs) {
  const N = nrm(crs(M, F)), rho = LOOP_R / R;
  const c = nrm(add(scl(M, Math.cos(rho)), N, Math.sin(rho)));
  const [e, n] = basis(c), dt = nrm(add(M, c, -dot(M, c)));
  ch.c = r5(c); ch.r = LOOP_R; ch.sp = LOOP_SP; ch.th0 = Math.atan2(dot(dt, n), dot(dt, e));
  // поворот круга: едем «вперёд» как F (иначе — в обратную сторону)
  const fw = nrm(add(scl(e, -Math.sin(ch.th0)), n, Math.cos(ch.th0)));
  if (dot(fw, F) < 0) { ch.sp = -LOOP_SP; }
  ch.d0 = 0; ch.ts = Math.max(t, keepTs || 0);
}
function stopOn(mo, t, cap = true) {
  if (!mo) return;
  if (!cap) { if (t >= mo.ts) { mo.d0 = motion(mo, t); delete mo.da; delete mo.ta; } mo.ts = Math.max(mo.ts, t + STOP_MS()); return; }   // MERCH-ALL: странствующий — стоит, пока с ним торгуют (каждые 2 мин продлевается)
  // остановка за встречу — не дольше STOP_MAX от первой (дальше уезжает, даже если игрок стоит рядом); st0 сбрасывается на новом заезде/круге
  if (!mo.st0 || t - mo.st0 > STOP_MAX + 5 * 60000) mo.st0 = t;   // MERCH3: странствующий — общий, через 5 мин в пути его снова можно остановить
  if (t - mo.st0 > STOP_MAX) return;
  if (t >= mo.ts) { mo.d0 = motion(mo, t); delete mo.da; delete mo.ta; }
  mo.ts = Math.min(mo.st0 + STOP_MAX, Math.max(mo.ts, t + STOP_MS()));
}
/** Дрон 11.11 (дважды «не подъезжают»): торговец, заметив лорда, сворачивает с пути и едет прямо к нему —
 *  новый большой круг от того места, где он сейчас, в точку в ~5 м сбоку от лорда; там стоит, потом едет дальше по этому кругу ещё 160 м.
 *  (Было: доезжал только до ближайшей к лорду точки старого пути — если лорд отошёл от места заезда, вставал в 20–28 м.) */
const STAND_SIDE = 5, STAND_BACK = 2, AFTER_M = 160;
function approach(mo, P, t) {
  if (!mo || !P || !mo.L || !mo.s || !mo.f || t < mo.ts) return;   // только заезд и только если ещё едет
  const S0 = pathAt(mo, t).d;
  if (arcM(S0, P) < STAND_SIDE + 3) return;   // уже рядом
  const u = nrm(add(S0, P, -dot(S0, P))), N = nrm(crs(P, u));   // u — от лорда к торговцу, N — вбок
  const C = nrm(add(add(P, N, STAND_SIDE / R), u, STAND_BACK / R));
  const f = nrm(add(C, S0, -dot(C, S0))), tg = arcM(S0, C);
  if (!(tg > 1)) return;
  mo.s = r5(S0); mo.f = r5(f); mo.L = Math.ceil(tg + AFTER_M);
  mo.da = 0; mo.ta = t; mo.d0 = tg; mo.ts = t + Math.ceil(tg / Math.abs(mo.sp) * 1000);
}
function near(p, m, lim = NEAR_M) {
  const P = poseDir(p.id); if (!P) return { ok: false, error: 'merch_pose' };
  const at = merchAt(p, m); if (!at) return { ok: false, error: 'merch_gone' };
  const dist = arcM(P, at.d);
  return dist <= lim ? { ok: true, at, dist } : { ok: false, error: 'merch_far', dist: Math.round(dist) };
}
function balR(p) { try { const ce = D.ce(); if (ce && ce.on(p.id)) return Number(ce.bal(p.id).tot) || 0; } catch (_) {} return Number(p.crownA) || 0; }

// ═══ MR-MAP 30.11 (Дрон: «показывать на карте их местоположение тем, кто выполнил продажу/закупку от N золотых»): метка торговца на Карте мира —
// за грамоту; прогресс грамоты один на торговца (в 🪙), в него идут и покупки у него (merchWrap), и скупка им (merch_sell). Порог CHARTER_C (1000 🪙) ═══
/** Добавить сумму в прогресс грамоты торговца m; при пересечении порога — выдать грамоту (метка на Карте мира). Возвращает { sum, charter }. */
function charterAdd(p, m, add) {
  const s = st(p), was = s.sum[m] || 0; s.sum[m] = was + Math.max(0, add);
  let charter = false;
  if (was < CHARTER_C && s.sum[m] >= CHARTER_C && !s.ch[m]) {
    s.ch[m] = { t: now() }; charter = true;   // MERCH3: грамота — его метка на карте (ходит своим маршрутом, один для всех)
    D.plog(p, `📜 Грамота торговца: сделок с ним на ${Math.floor(s.sum[m])} 🪙 (покупки и скупка) — его метка теперь видна на Карте мира.`);
    console.log(`[merch] ${p.id} грамота ${m} (${s.sum[m]})`);
  }
  return { sum: s.sum[m], charter };
}
/** MR-MAP 30.11: пересчёт по новым правилам (порог 1000 🪙 + прошлые продажи из журнала merch-buy.jsonl на момент старта мира, без повторов оплаты) —
 *  id → { торговец: 🪙 }. MRMAP_ON — журнал прочитан (пусть и пустой): пересчёт положен каждому игроку один раз, флаг merch.mp. */
let MRMAP_SALES = null, MRMAP_ON = false;
function mrmapLoad() {
  MRMAP_ON = true; MRMAP_SALES = null;
  const txt = fs.readFileSync((D.dataDir || '/data') + '/merch-buy.jsonl', 'utf8'), map = new Map();
  for (const ln of txt.split('\n')) {
    let j; try { j = JSON.parse(ln); } catch (_) { continue; }
    if (!j || j.dup || !(Number(j.gc) > 0) || !MERCH_IDS.includes(j.m)) continue;
    const k = String(j.id), q = map.get(k) || {}; q[j.m] = (q[j.m] || 0) + Number(j.gc); map.set(k, q);
  }
  MRMAP_SALES = map.size ? map : null;
}
/** MR-MAP 30.11: задним числом, один раз на игрока (флаг mp = 2): прошлые продажи → в прогресс грамоты; у кого уже набрано (порог стал 1000 🪙) — грамота сразу.
 *  mp = 1 — первая выкладка (30.11 13:56 МСК) уже прибавила журнал, но прежние суммы не проверила: им журнал повторно не добавляем. */
function mrmapBack(p, m) {
  const had = m.mp === 1; m.mp = 2;
  try {
    const q = !had && MRMAP_SALES ? MRMAP_SALES.get(String(p.id)) : null;
    for (const k of MERCH_IDS) {
      const add = (q && q[k]) || 0, was = m.sum[k] || 0; m.sum[k] = was + add;
      if (was + add >= CHARTER_C && !m.ch[k]) {
        m.ch[k] = { t: now() };
        console.log(`[merch] ${p.id} грамота ${k} (${m.sum[k]}) по прошлым сделкам`);
        if (D && D.plog) D.plog(p, `📜 Грамота торговца: сделок с ним на ${Math.floor(m.sum[k])} 🪙 — его метка теперь видна на Карте мира.`);
      }
    }
  } catch (_) { /* журнал — только для прогресса, игре не мешает */ }
}

// MR10 15.11 (Олег: «торговцы редко появляются… каждые 10 мин, пока не купят на 1000 CROWN, потом пусть ищут по карте»):
// заезд к лорду повторяется раз в CYCLE, пока у него нет грамоты этого торговца (s.ch[m]); с грамотой — только странствие и метка на карте.
const due2 = (s, m) => !s.ch[m] && (!s.intro[m] || !!s.nx[m]);
/** Планировщик заездов: busy — игрок в пещере/доме/на воде; hd — маска 8 направлений без воды (бит h). */
function plan(p, d) {
  const s = st(p), t = now();
  for (const m of MERCH_IDS) {
    const v = s.v[m];
    if (v && motion(v, t) >= v.L) {   // MERCH3: знакомство закончилось — дальше странствует
      delete s.v[m]; s.intro[m] = t;
      if (!s.ch[m]) s.nx[m] = Math.max(t + INTRO_GAP * TK(), (Number(v.t0) || t) + CYCLE());   // MR10 15.11 (Олег): без грамоты снова подъедет через 10 мин от прошлого заезда
      for (const k of MERCH_IDS) if (due2(s, k) && s.nx[k] < t + INTRO_GAP * TK()) s.nx[k] = t + INTRO_GAP * TK();
    }
    if (!s.intro[m] && !s.nx[m]) s.nx[m] = t + (FAST() ? FIRST_FAST : FIRST)[m];
  }
  const busy = !!(d && d.busy), hd = Math.max(0, Math.min(255, Math.floor(Number(d && d.hd) || 0)));
  if (MERCH_IDS.some((m) => s.v[m])) return;   // за раз — одно знакомство
  const due = MERCH_IDS.filter((m) => due2(s, m) && s.nx[m] <= t).sort((a, b) => (Number(s.intro[a]) || 0) - (Number(s.intro[b]) || 0) || s.nx[a] - s.nx[b])[0];   // MRQ 15.11 (Олег: «появляются 2 из 3»): первым — кто дольше не заезжал; было по nx, а сдвиг всех на t+INTRO_GAP уравнивал nx и последний в MERCH_IDS (rare) почти не доходил
  if (!due) return;
  const P = poseDir(p.id);
  if (busy || !P || !hd) { s.nx[due] = t + 30000 * (FAST() ? 0.3 : 1); return; }
  const hs = [0, 1, 2, 3, 4, 5, 6, 7].filter((h) => hd & (1 << h)), h = hs[Math.floor(Math.random() * hs.length)];
  const pp = planPath(P, h);
  s.v[due] = { t0: t, s: r5(pp.s), f: r5(pp.f), sp: PATH_SP, L: PATH_L, d0: 0, ts: t };
  s.nx[due] = t + CYCLE();   // следующий заезд — не раньше чем через цикл (конец заезда/грамота назначат точнее)
  console.log(`[merch] ${p.id} знакомство ${due} h${h}`);
}

export function merchView(p) {
  if (!merchOn(p.id)) return { on: false };
  const s = st(p), t = now(), ce = D.ce();
  const px = {};
  try {
    const R_ = (a) => (ce && ce.on(p.id) && ce.pxR ? ce.pxR(a) : a);
    for (const k of tblKeys()) { const id = k.replace(/^(shop|pack):/, ''); if (k.startsWith('pack:') || (k.startsWith('shop:') && (LOOK_TAILOR(id) || WPN_IDS.has(id) || (VG_IDS.has(id) && vgOn(p.id))))) { const a = ce.pegA(k); if (a != null && px[id] == null) px[id] = R_(a); } }
    const hz = D.hz ? D.hz() : {};
    const pa = (key, def) => { const a = ce && ce.pegA ? ce.pegA(key) : undefined; return a != null ? a : def; };
    for (const k of ['wagon', 'cart2', 'cart3', 'banner', 'sparrow']) if (hz.goods && hz.goods[k]) px['goods:' + k] = R_(pa(HZ_CART_KEY[k] || 'goods:' + k, hz.goods[k].crownA));   // HZ-GAME 26.11
    for (const k in (hz.domes || {})) px['goods:' + k] = R_(pa('dome:' + k, hz.domes[k].crownA));
    for (const k in (hz.twin || {})) px['twin:' + k] = R_(pa('twin:' + k, hz.twin[k].crownA));
    for (const k in ARMS_CRF) { const a = pa('arms:' + k); if (a != null) px['a:' + k] = R_(a); }   // ARM-CRF 26.11
    for (const k in TOOLS_CRF) { const a = pa('tool:' + k); if (a != null) px['t:' + k] = R_(a); }   // TOOLS4 27.11
    { const bp = buyPricesCached(D.dataDir || '/data'); for (const r in bp) px['s:' + r] = R_(bp[r]); }   // MR-BUY 26.11: скупка — цена по рецепту
  } catch (e) { console.error('[merch] px', e && e.message); }
  const ch = {}; for (const m in s.ch) ch[m] = { t: s.ch[m].t };   // MERCH3: грамота — только метка на карте (где торговец — по его маршруту)
  const w = {}; for (const m of MERCH_IDS) { if (offFor(m, p.id)) continue; const g = wOf(m); if (g) w[m] = { d0: g.d0, ts: g.ts, sp: g.sp }; }   // ITEMS-2011
  const v = {}; for (const m in s.v) { if (offFor(m, p.id)) continue; const x = s.v[m]; v[m] = { t0: x.t0, s: x.s, f: x.f, sp: x.sp, L: x.L, d0: x.d0, ts: x.ts, ...(x.ta != null ? { da: x.da, ta: x.ta } : {}) }; }
  return { on: true, now: t, ids: MERCH_IDS, need: CHARTER_C, near: NEAR_M, sum: { ...s.sum }, ch, v, looks: Object.keys(s.looks), px, fast: FAST() ? 1 : 0, bal: balR(p), ...(ignored(p.id) ? { ign: 1 } : {}), w, rv: MR_RV, intro: { ...s.intro }, ...(gradesOff() ? { ng: 1 } : {}), vg: vgView(p.id), ...(imkPendFor(p.id) ? { imk: { pend: imkPendFor(p.id) } } : {}) };   // VGEAR 11.11   // IMK 30.11: выдача рынка вещей (купленное/снятое, не дошедшее до клиента)
}

/** IMK 30.11: рынок вещей — из лавки любого торговца; торговец должен быть рядом (как для покупки). После удачной операции — стоит дальше. */
function imkOp(p, d, fn) {
  if (!merchOn(p.id)) return { ok: false, error: 'shop_stop' };
  const m = String((d && d.mer) || ''); if (!MERCH_IDS.includes(m) || offFor(m, p.id)) return { ok: false, error: 'merch_off' };
  let nr = null;
  const r = fn(p, d, () => (nr = near(p, m)));
  if (r && r.ok && nr && nr.ok) stopOn(nr.at.mo, now(), nr.at.via !== 'w');
  return r;
}
export function merchOps() {
  return {
    /** Опрос: заезды и грамоты. { busy?, hd? } */
    merch_view(p, d) {
      if (!merchOn(p.id)) return { ok: true, merch: { on: false } };
      plan(p, d);
      const drop = dropRoll(p, d);   // MERCH-ALL: свиток из монстров
      return { ok: true, ...(drop ? { drop } : {}) };
    },
    /** CORPSE-SCR 11.11 (Дрон): свитки подняли с тела монстра (лорд или лошадь) { n, k } — из ждущих (bpP) в сумку; больше, чем выпало, не дать. k — ключ повтора. */
    bp_pick(p, d) {
      const s = st(p), t = tnow(), k = String(d.k || '').replace(/[^\w-]/g, '').slice(0, 24);
      s.bpK = Array.isArray(s.bpK) ? s.bpK : [];
      if (k && s.bpK.includes(k)) return { ok: true, dup: 1, n: 0 };
      s.bpP = (Array.isArray(s.bpP) ? s.bpP : []).filter((x) => Array.isArray(x) && t - x[0] < BP_PEND_MS && x[1] > 0);
      let want = Math.max(0, Math.min(50, Math.floor(Number(d.n) || 0))), got = 0;
      while (want > 0 && s.bpP.length) { const x = s.bpP[0], a = Math.min(want, x[1]); x[1] -= a; want -= a; got += a; if (x[1] <= 0) s.bpP.shift(); }
      if (k) { s.bpK.push(k); if (s.bpK.length > 40) s.bpK.shift(); }
      if (got) {
        const g = p.sgGoods && typeof p.sgGoods === 'object' ? p.sgGoods : (p.sgGoods = {});
        g.bp = g.bp && typeof g.bp === 'object' ? g.bp : {}; g.bp.U = (Math.floor(Number(g.bp.U)) || 0) + got;
        try { fs.appendFileSync((D.dataDir || '/data') + '/sg-drop.jsonl', JSON.stringify({ t, id: String(p.id), pick: got, want: Math.floor(Number(d.n) || 0) }) + '\n'); } catch (_) {}
      }
      return { ok: true, n: got };
    },
    /** Игрок подошёл или открыл лавку { m } — торговец останавливается (проверка расстояния). */
    merch_stop(p, d) {
      if (!merchOn(p.id)) return { ok: false, error: 'merch_off' };
      const m = String(d.m || ''); if (!MERCH_IDS.includes(m)) return { ok: false, error: 'bad_merch' };
      if (offFor(m, p.id)) return { ok: false, error: 'merch_off' };   // ITEMS-2011
      const nr = near(p, m, STOP_NEAR_M); if (!nr.ok) return nr;
      const t = now(); if (nr.at.via === 'v' && !ignored(p.id)) approach(nr.at.mo, poseDir(p.id), t);
      if (nr.at.via === 'w' && ignored(p.id)) return { ok: true, m };   // Дрон 11.11: этого лорда торговец не замечает
      stopOn(nr.at.mo, t, nr.at.via !== 'w');
      return { ok: true, m };
    },
    /** MR-BUY 26.11 (Дрон: «торговцы скупают всё скрафченное из сумки при 100% прочности за 30% себестоимости»): { mer, u, r, dur } —
     *  u — штука из сумки (craftSt().it[].u), r — её рецепт. Любой торговец рядом. Платит золотом в сумку (nlCredit, ключ повтора 'mbuy:<u>' —
     *  одна штука оплачивается один раз), потолок в сутки по Москве на игрока — MERCH_BUY_DAY (🪙, по умолчанию 30 000). Журнал mp-data/merch-buy.jsonl.
     *  Вещь из сумки убирает клиент после ответа ok (вещи живут в профиле клиента). */
    merch_sell(p, d) {
      if (!merchOn(p.id)) return { ok: false, error: 'shop_stop' };
      const m = String(d.mer || ''); if (!MERCH_IDS.includes(m) || offFor(m, p.id)) return { ok: false, error: 'merch_off' };
      const u = String(d.u || '').replace(/[^\w-]/g, '').slice(0, 40), r = String(d.r || '').slice(0, 40);
      const bp = buyPricesCached(D.dataDir || '/data'), a = u && Object.prototype.hasOwnProperty.call(bp, r) ? bp[r] : 0;
      if (!(a > 0)) return { ok: false, error: 'bad_item' };
      if (!(Number(d.dur) >= 100)) return { ok: false, error: 'sell_dur' };
      { const q = bagItem(p.id, u);   // BRAIN-0 E8: штука должна лежать в зеркале профиля (в сумке, не надета, тот же рецепт, целая)
        if (!q || q.w || String(q.r || q.id) !== r || (typeof q.d === 'number' && q.d < 100)) {
          try { fs.appendFileSync((D.dataDir || '/data') + '/merch-buy-abuse.jsonl', JSON.stringify({ t: tnow(), id: String(p.id), m, u, r, dur: d.dur, why: !q ? 'nobag' : q.w ? 'worn' : String(q.r || q.id) !== r ? 'recipe' : 'dur' }) + '\n'); } catch (_) {}
          return { ok: false, error: 'sell_nobag' };
        } }
      const s = st(p); s.sold = Array.isArray(s.sold) ? s.sold : [];
      if (s.sold.includes(u)) return { ok: true, dup: 1, u, gold: 0 };
      const nr = near(p, m); if (!nr.ok) return nr;
      const ce = D.ce(); if (!ce || !ce.on(p.id) || !ce.nlCredit) return { ok: false, error: 'shop_stop' };
      const day = mskDay(tnow()); if (!s.sd || s.sd.day !== day) s.sd = { day, c: 0 };
      const cap = Math.max(0, Math.floor(Number(process.env.MERCH_BUY_DAY || 30000)) || 0);
      if (cap && s.sd.c + a > cap) return { ok: false, error: 'sell_cap', need: Math.max(0, cap - s.sd.c) };
      const gc = ce.pxR ? ce.pxR(a) : a;
      const cr = ce.nlCredit(p.id, 0, 'mbuy:' + u, 'merch_buy', gc); if (!cr || cr.ok === false) return { ok: false, error: 'sell_fail' };
      const c = cr.dup ? { sum: s.sum[m] || 0, charter: false } : charterAdd(p, m, gc);   // MR-MAP 30.11 (Дрон): продажа торговцу идёт в прогресс грамоты (его метка на Карте мира); повтор оплаты тем же ключом золотом не был — не считается
      s.sold.push(u); if (s.sold.length > 2000) s.sold.splice(0, s.sold.length - 2000);   // BRAIN-0 E8: помним больше проданных штук (лучшая скупка — 563 за сутки)
      s.sd.c += a;
      try { fs.appendFileSync((D.dataDir || '/data') + '/merch-buy.jsonl', JSON.stringify({ t: tnow(), id: String(p.id), m, u, r, a, gc, dup: cr.dup ? 1 : 0, day: s.sd.c }) + '\n'); } catch (_) {}
      stopOn(nr.at.mo, now(), nr.at.via !== 'w');
      D.plog(p, `💰 ${r} — продано торговцу за ${gc} 🪙.`);
      return { ok: true, u, r, gold: gc, merSum: c.sum, ...(c.charter ? { charter: m } : {}) };
    },
    /** Облик/броня (портниха) или вещь из пака (купчиха) { item, mer } — цена из таблицы GRAM сервера (shop:/pack:). */
    look_buy(p, d) {
      if (!merchOn(p.id)) return { ok: false, error: 'shop_stop' };
      const id = String(d.item || '').slice(0, 48), k = lookKey(id, String(d.mer || '')); if (!k) return { ok: false, error: 'bad_item' };
      if (offFor(k.mer, p.id)) return { ok: false, error: 'merch_off' };   // ITEMS-2011
      if (TAILOR_CRF.test(id) || armsCrf(id) || toolsCrf(id)) {   // TOOLS4 27.11: + инструменты   // TLR-CRF 26.11: кольчуга/кожа — можно брать много раз; вещь кладёт клиент плиткой в сумку (craftPut), ключ повтора — против двойного списания   // ARM-CRF 26.11: и оружие Гордея
        const s = st(p), ck = String(d.ck || '').slice(0, 40); s.ck = Array.isArray(s.ck) ? s.ck : [];
        if (ck && s.ck.includes(ck)) return { ok: true, dup: 1, item: id, crf: 1 };
        const ce = D.ce(), a = ce.pegA(k.key);
        if (ce && ce.on(p.id)) { const r = ce.nlSpendC(p.id, a, armsCrf(id) ? 'merch_arms' : toolsCrf(id) ? 'merch_tool' : 'merch_crf'); if (!r || r.ok === false) return { ok: false, error: 'no_crown', need: ce.pxR ? ce.pxR(a) : a }; }
        else return { ok: false, error: 'shop_stop' };
        if (ck) { s.ck.push(ck); if (s.ck.length > 40) s.ck.shift(); }
        D.plog(p, toolsCrf(id) ? `⛏️ ${id.slice(2)} — куплено у торговца.` : armsCrf(id) ? `⚔️ ${id.slice(2)} — куплено у оружейника.` : `🧵 ${id} — куплено у портнихи.`);
        return { ok: true, item: id, crf: 1 };
      }
      if (VG_IDS.has(id) && !vgOn(p.id)) return { ok: false, error: 'bad_item' };   // VGEAR 11.11: пока только тестерам (SG_VGEAR)
      const s = st(p); let own = null; try { own = D.ownedOf ? D.ownedOf(p.id) : null; } catch (_) { own = null; }
      if (s.looks[id] || (own && own.has && own.has(id)) || (p.sgGoods && Array.isArray(p.sgGoods.gw) && p.sgGoods.gw.some((x) => String(x).slice(2) === id))) return { ok: false, error: 'already' };   // GEAR-WH 11.11: и лежащее на складе
      const ce = D.ce(), a = ce.pegA(k.key);
      if (ce && ce.on(p.id)) { const r = ce.nlSpendC(p.id, a, 'merch_look'); if (!r || r.ok === false) return { ok: false, error: 'no_crown', need: ce.pxR ? ce.pxR(a) : a }; }
      else { if (!(p.crownA >= a)) return { ok: false, error: 'no_crownA', need: a }; p.crownA -= a; D.S().treasury.crownA += a; }
      s.looks[id] = now();
      D.plog(p, `🧵 ${id} — куплено у торговца.`);
      return { ok: true, item: id };
    },
    // IMK 30.11 (Дрон: «у всех торговцев один рынок вещей, выставлять можно только эксклюзивное»): рынок ✨ эксклюзивов — imk.mjs.
    // Лавка любого торговца (он должен быть рядом); imk_view/imk_pending/imk_ack — чтение и подтверждение выдачи, без расстояния
    imk_view: (p, d) => imkView(p, d),
    imk_pending: (p, d) => imkPending(p, d),
    imk_ack: (p, d) => imkAck(p, d),
    imk_list: (p, d) => imkOp(p, d, imkList),
    imk_buy: (p, d) => imkOp(p, d, imkBuy),
    imk_cancel: (p, d) => imkOp(p, d, imkCancel),
    imk_price: (p, d) => imkOp(p, d, imkPrice),
  };
}

/** Хозтовары у хозяйственника: повозка, телеги 2 и 3 ур. (снова в продаже — Олег 10.11), знамя, воробей. Цена — таблица GRAM (goods:*),
 *  как у Хозтоваров Оружейной; у телег 2/3 в new-lands.mjs GOODS стояла «неподъёмная» цена-заглушка — здесь по таблице (15 и 50 GRAM = улучшение в мире). */
function goodsBuyM(p, d) {
  const k = String((d && d.item) || ''), hz = D.hz ? D.hz() : {}, g = hz.goods && hz.goods[k];
  if (!g) return { ok: false, error: 'bad_item' };
  if (p.goods && p.goods[k]) return { ok: false, error: 'already' };
  const ce = D.ce(), a0 = ce && ce.pegA ? ce.pegA(HZ_CART_KEY[k] || 'goods:' + k) : undefined, a = a0 != null ? a0 : g.crownA;   // HZ-GAME 26.11
  if (ce && ce.on(p.id)) { const r = ce.nlSpendC(p.id, a, 'merch_goods'); if (!r || r.ok === false) return { ok: false, error: 'no_crown', need: ce.pxR ? ce.pxR(a) : a }; }
  else { if (!(p.crownA >= a)) return { ok: false, error: 'no_crownA', need: a }; p.crownA -= a; D.S().treasury.crownA += a; }
  (p.goods || (p.goods = {}))[k] = now();
  D.plog(p, `🛒 ${g.name} — куплено у хозяйственника.`);
  return { ok: true, item: k };
}
/** Обернуть операции покупки: у игрока в режиме торговцев — только у нужного торговца и рядом с ним; сумма покупок → грамота. */
export function merchWrap(OPS) {
  for (const name of Object.keys(OP_MER)) {
    const orig = OPS[name]; if (typeof orig !== 'function') continue;
    OPS[name] = function (p, d) {
      // MERCH3 11.11 (Олег: «в магазинах — только грейдовое оружие, заточки выпадают из монстров»): свитков у торговцев нет
      if (p && merchOn(p.id) && (name === 'bp_buy' || (name === 'grade_enchant' && d && d.buy))) return { ok: false, error: 'bp_drop' };
      if (p && merchOn(p.id) && gradesOff() && (name === 'grade_buy' || name === 'grade_repair')) return { ok: false, error: 'no_grades' };   // MERCH-ALL: грейдов нет
      const need = OP_MER[name](d || {});
      if (need && offFor(need, p && p.id) && p && merchOn(p.id)) return { ok: false, error: 'merch_off' };   // ITEMS-2011 20.11: этих торговцев нет
      if (name === 'sg_buy' && need === 'tailor' && p && merchOn(p.id)) return { ok: false, error: 'bad_item' };   // TLR-CRF 26.11: следов, рамок, флагов у портнихи нет
      if (need === 'arms' && name !== 'look_buy' && p && merchOn(p.id)) return { ok: false, error: 'bad_item' };   // ARM-CRF 26.11: расходников, грейдов и знаков у Гордея нет
      if (!need || !p || !merchOn(p.id)) return orig.call(this, p, d);
      if (String((d && d.mer) || '') !== need) return { ok: false, error: 'merch_wrong', need };
      const nr = near(p, need); if (!nr.ok) return nr;
      const b0 = balR(p);
      const fin = (r) => {
        if (!r || !r.ok) return r;
        const at = merchAt(p, need); if (at) stopOn(at.mo, now(), at.via !== 'w');
        const c = charterAdd(p, need, b0 - balR(p));   // MR-MAP 30.11: прогресс грамоты общий с скупкой (charterAdd)
        return { ...r, mer: need, merSum: c.sum, ...(c.charter ? { charter: need } : {}) };
      };
      const r0 = name === 'goods_buy' ? goodsBuyM(p, d) : orig.call(this, p, d);
      return r0 && typeof r0.then === 'function' ? r0.then(fin) : fin(r0);
    };
  }
}

export function merchInit(dep) { D = dep; try { mrmapLoad(); } catch (_) { MRMAP_SALES = null; MRMAP_ON = true; } try { merchMktStart(D.dataDir || '/data'); } catch (e) { console.error('[mr-mkt] старт', e && e.message); } try { imkInit({ dataDir: D.dataDir, profileDir: D.profileDir, ce: D.ce, plog: D.plog, S: D.S }); } catch (e) { console.error('[imk] init', e && e.message); } }   // MR-MKT 26.11   // IMK 30.11: рынок вещей
/** Для shop-probe/тестов: торговец рядом (без побочных эффектов). */
export const merchNear = (p, m) => near(p, m);

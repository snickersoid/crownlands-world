// SG-COMBAT 09.11.2026 (Джарвис): серверные потолки боя по надетому грейду (каталог ./shop-grades.mjs, DESIGN §2.4, §11).
// Полного серверного боя нет: урон считает клиент, сервер режет сверху по грейду, надетому у него в записи (p.armsEq, sg-shop.mjs).
// Без грейда (классика, реликты, ТОП, Hydra) — всё как раньше (зажим 1…2000), кроме общего потолка удара 40% макс. HP жертвы.
// Ручки без сборки в <dataDir>/shop-grades.json: "combat": false — выключить всё это; "pvpHitMaxHp": 0…1 (0 — без потолка 40%).
import fs from 'fs';
import * as SG from './shop-grades.mjs';
import { sgEquippedById, sgShopStopped } from './sg-shop.mjs';

let D = null;                       // { dataDir, hydraN(id) }
let ON = true, HIT_HP = SG.PVP_HIT_MAXHP, flAt = 0, flMt = -1, CLA_ON = true;
const ATK_MAX = 160;                // самый сильный облик с уровнями (atk), с запасом
const SKILL_K = 2;                  // умения оружия (sharp, berserk, rage, onslaught, antirider …), с запасом
const DOUBLE_K = 2;                 // «Двойной удар» — ×2 к одному удару
const LAG_M = 12;                   // запас дистанции на задержку поз (оба бегут ~9 м/с, позы раз в 0.25–0.5 с)
const RATE_SLACK = 1.35;            // SG-FIX 09.11: «Быстрая рука» +10%, rapid, промахи вблизи всё равно попадают
const PET_DPS = 400;                // урон питомца/лошади/яда по мобам в тех же записях mb, ед./с

function flags() {
  const t = Date.now(); if (t - flAt < 5000) return; flAt = t;
  const f = D && D.dataDir ? D.dataDir + '/shop-grades.json' : null; if (!f) return;
  let mt = 0; try { mt = fs.statSync(f).mtimeMs; } catch (_) {}
  if (mt === flMt) return; flMt = mt;
  let o = {}; try { o = mt ? JSON.parse(fs.readFileSync(f, 'utf8')) || {} : {}; } catch (_) { o = {}; }
  ON = o.combat !== false; CLA_ON = o.combatClassic !== false;   // BRAIN-1b: "combatClassic": false — выключить ведро темпа и зажим силы без грейда
  const h = Number(o.pvpHitMaxHp); HIT_HP = Number.isFinite(h) && h >= 0 && h <= 1 ? h : SG.PVP_HIT_MAXHP;
}
export function sgcInit(dep) { D = dep || null; flags(); }
// PVP-LAT 25.11 (Дрон: «включай»): бой по грейдам — только флаг combat в shop-grades.json, от закрытого магазина больше не зависит (магазин/Оружейная по-прежнему закрыты SHOP_STOP / SHOP_W_STOP)
// PvP-дальность без грейда (классика, реликты, Hydra) по семье оружия f: s — ближний бой, a — стрелы (по лордам летят ≤ 35 м), m — магия
const PVP_FAM_M = { s: 9, a: 35 + 5, m: SG.RANGE_CAP + 5 };
export const sgcOn = (id) => { void id; void sgShopStopped; flags(); return ON; };   // было: ON && !sgShopStopped(id)   // SG-THREE 09.11: по игроку — у не-тестеров (магазин им закрыт) бой прежний   // SG-FIX 09.11: при SHOP_STOP бой прежний (и потолок 40% HP тоже)
/** Надетое оружие-грейд игрока по записи сервера (null — нет или выключено). */
export function sgcWeapon(id) { if (!sgcOn(id)) return null; try { return sgEquippedById(id).w || null; } catch (_) { return null; } }
const hyK = (id) => { try { return Math.min(1, ((D && D.hydraN ? D.hydraN(id) : 0) + 1) / 100); } catch (_) { return 0.01; } };   // +1% за NFT, +1 шлем Crown

/** Потолок атаки за удар (стрелу) по мобам/двойнику: полная сила грейда при лучших облике, уровне вещи, зелье, Hydra, сете и умениях. */
function mobHitCeil(w, id) {
  const st = SG.gradeStats(w, { atk: ATK_MAX, lvl: 100, potion: 1.25 }); if (!st || !st.fire) return 0;
  return st.hit * (1 + hyK(id)) * 1.10 * SKILL_K * 1.3;
}
/** Потолок одного удара по лорду (с критом, двойным ударом и разбросом). */
function pvpHitCeil(w, id) {
  return SG.pvpHitCap(w, { lvl: 100, potion: 1.25, atk: ATK_MAX, hy: hyK(id), set: 0.10 }) * DOUBLE_K * SKILL_K;
}

// ── PvP: удары лорда from по to (kgHits) ──
const RATE = new Map();   // 'from|to' -> [время попадания оружием]
let rateGc = 0;
/**
 * Урон удара x ({k, dmg, f}) после проверок: число ≥ 1 — засчитать, 0 — отбросить.
 * players — kgLoad().players (позиции x,y,z, макс. HP mhp, пещера cf).
 */
export function sgcHit(from, to, x, players) {
  let dmg = Math.max(1, Math.min(2000, Math.round(Number(x && x.dmg) || 1)));
  if (!sgcOn(from)) return dmg;   // SG-THREE 09.11: по бьющему
  const V = players && players[String(to)], A = players && players[String(from)];
  if (HIT_HP > 0 && x.k !== 'h' && V && V.mhp > 1) dmg = Math.min(dmg, Math.max(1, Math.ceil(V.mhp * HIT_HP)));
  const fm = x.k !== 'h' && PVP_FAM_M[x.f] ? PVP_FAM_M[x.f] : 0;   // PVP-LAT 25.11: сервер меряет дистанцию и без грейда
  if (fm && A && V && A.y != null && V.y != null && Math.hypot((V.x || 0) - (A.x || 0), (V.y || 0) - (A.y || 0), (V.z || 0) - (A.z || 0)) > fm + LAG_M) return 0;
  const w = sgcWeapon(from);
  if (!w) return dmg;   // без грейда — по-старому
  dmg = Math.min(dmg, Math.max(1, Math.ceil(pvpHitCeil(w, from))));   // SG-FIX 09.11: потолок удара и без поля f (питомец/яд слабее оружия)
  if (!x.f) return dmg;
  if (x.k !== 'h' && A && V && A.y != null && V.y != null) {   // SG-FIX 09.11: удар по питомцу (k='h') по позе хозяина не меряем
    if ((A.cf || 0) !== (V.cf || 0)) return 0;   // SG-FIX 09.11: из другой пещеры удар не засчитывается
    const dist = Math.hypot((V.x || 0) - (A.x || 0), (V.y || 0) - (A.y || 0), (V.z || 0) - (A.z || 0));
    if (dist > (x.f === 'a' ? Math.min(SG.pvpMaxDist(w, 0.15), PVP_FAM_M.a) : SG.pvpMaxDist(w, 0.15)) + LAG_M) return 0;   // PVP-LAT 25.11: стрелы по лордам ≤ 35 м
  }
  const now = Date.now(), key = String(from) + '|' + String(to), win = SG.PVP_RATE_WIN * 1000;
  const arr = (RATE.get(key) || []).filter((t) => now - t < win);
  if (arr.length >= Math.ceil(SG.pvpRateCap(w) * RATE_SLACK)) { RATE.set(key, arr); return 0; }
  arr.push(now); RATE.set(key, arr);
  if (now - rateGc > 60000) { rateGc = now; for (const [k, a] of RATE) if (!a.length || now - a[a.length - 1] > win) RATE.delete(k); }
  return dmg;
}

// ── мобы: урон записей mb (kgMobHits) — ведро на игрока ──
const MOB = new Map();   // id -> { t, b, w }
/** Сколько из n засчитать игроку id (без грейда — n). */
export function sgcMobN(id, n) {
  if (!(n > 0)) return n;
  if (String(id).startsWith('tw')) return n;   // BRAIN-1b: двойник лорда ('tw…') бьёт с силой из зажатой позы — не режем
  const w = sgcWeapon(id);
  if (!w || !(SG.gradeStats(w) || {}).fire) return CLA_ON ? claMobN(id, n) : n;   // BRAIN-1b S-1: без грейда — общее ведро темпа урона по зверям
  const st = SG.gradeStats(w);
  const rate = mobHitCeil(w, id) * (st.arrows || 1) / st.fire * SG.CRIT_MUL + PET_DPS, burst = rate * 3;
  const now = Date.now(); let m = MOB.get(String(id));
  if (!m || m.w !== w) { m = { t: now, b: burst, w }; MOB.set(String(id), m); }
  m.b = Math.min(burst, m.b + rate * (now - m.t) / 1000); m.t = now;
  const ok = Math.max(0, Math.min(n, m.b)); m.b -= ok;
  if (MOB.size > 5000) MOB.clear();
  return ok;
}

// BRAIN-1b S-1: без грейда — ведро темпа урона по зверям на игрока: честная классика — залп до ~8 000 за удар (крит + двойной),
// темп до ~3 000/с (+ питомец 400/с). Программа, пишущая урон числом, упирается в ведро.
const CLA_RATE = 6000, CLA_BURST = 15000;
function claMobN(id, n) {
  const now = Date.now(), key = 'c' + String(id); let m = MOB.get(key);
  if (!m) { m = { t: now, b: CLA_BURST }; MOB.set(key, m); }
  m.b = Math.min(CLA_BURST, m.b + CLA_RATE * (now - m.t) / 1000); m.t = now;
  const ok = Math.floor(Math.max(0, Math.min(n, m.b))); m.b -= ok;
  if (MOB.size > 5000) MOB.clear();
  return ok;
}

// ── сила лорда для двойника (pw в позе, fs — бой на сервере): a/pa — за залп, fi — пауза ──
// BRAIN-1b S-4: без грейда — лёгкий зажим силы (честная классика: залп до ~4 500, защита до ~300).
const CLA_A = 8000, CLA_DF = 1000;
function lightPow(o) {
  if (!CLA_ON || !o || typeof o !== 'object') return o;
  if (Number(o.a) > CLA_A) o.a = CLA_A;
  if (Number(o.pa) > CLA_A) o.pa = CLA_A;
  if (Number(o.df) > CLA_DF) o.df = CLA_DF;
  return o;
}
function clampPow(id, o) {
  if (!o || typeof o !== 'object') return o;
  const w = sgcWeapon(id); if (!w) return lightPow(o);
  const st = SG.gradeStats(w); if (!st || !st.fire) return lightPow(o);
  const ar = st.arrows || 1, aC = Math.ceil(mobHitCeil(w, id) * ar), pC = Math.ceil(SG.pvpHitCap(w, { lvl: 100, potion: 1.25, atk: ATK_MAX, hy: hyK(id), set: 0.10 }) / SG.CRIT_MUL / 1.15 / 1.1 * SKILL_K * ar);
  if (Number(o.a) > aC) o.a = aC;
  if (Number(o.pa) > pC) o.pa = pC;
  if (o.fi != null && Number(o.fi) < st.fire * 0.85) o.fi = Math.round(st.fire * 0.85 * 100) / 100;
  return o;
}
/** p — запись позы (p.a, p.pa, p.fi после разбора pw). */
export function sgcPw(id, p) { try { clampPow(id, p); } catch (_) {} }
/** fs — снимок боя с клиента (twinFs). Возвращает тот же объект, зажатый по грейду. */
export function sgcFs(id, fs0) { try { return clampPow(id, fs0); } catch (_) { return fs0; } }

/** Поле позы sg (id грейда в руке — свечение у других): только надетый у сервера. */
export function sgcPose(id, g) {
  const s = g && typeof g.sg === 'string' ? g.sg.slice(0, 24) : '';
  if (!s || !sgcOn(id)) return {};
  return sgcWeapon(id) === s ? { sg: s } : {};
}

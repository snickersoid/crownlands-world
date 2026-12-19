// ISLE-FOLD 11.11.2026 (Олег): квадрат игрока на Острове Нубов сворачивается, если игрок не заходил дольше порога (3 дня).
// Свёрнутый квадрат убирается с общей карты (kingdoms.json players[id].np/nr/sl/ny), место свободно для других;
// сами данные игрока не трогаются: склад, уровень, вещи, место героя лежат в профиле (surv:kw-noob-v1 и др.) как были.
// Запись о свёрнутом квадрате — players[id].isleFold = { at, np, nr, sl, ny, last }.
// Возврат: игрок снова в мире (/kingdoms/pos с np) — если его место свободно, квадрат встаёт туда же со всем, что было.
// Место занято — при загрузке профиля (/profile/sync, до старта игры) квадрат переносится в свободное место
// (место другого свёрнутого квадрата — заведомо допустимое), в профиле меняется только plot. Свободного нет — plot = null,
// игрок ставит квадрат заново, склад и всё остальное при нём.
// Материк не трогается (билет, квадрат поместья). Настройка: /data/isle-fold.json, журнал: /data/isle-fold.jsonl.
import fs from 'fs';

const DEF = { on: true, days: 3, everyMin: 10, firstDelayMin: 5, dry: false };
const R = 2400, HALF = 4, BUSY = HALF * 3;   // как PLANET_R, NOOB_PLOT_HALF и проверка «место занято» в клиенте (kingdom-world.ts)
let A = null, timer = 0;

function cfg() {
  let c = {};
  try { c = JSON.parse(fs.readFileSync(A.dataDir + '/isle-fold.json', 'utf8')) || {}; } catch (_) {}
  return { ...DEF, ...c };
}
function jl(o) { try { fs.appendFileSync(A.dataDir + '/isle-fold.jsonl', JSON.stringify({ t: Date.now(), ...o }) + '\n'); } catch (_) {} }
function arc(a, b) {
  const la = Math.hypot(a[0], a[1], a[2]), lb = Math.hypot(b[0], b[1], b[2]);
  if (!(la > 0) || !(lb > 0)) return Infinity;
  return Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)))) * R;
}
const v3 = (a) => Array.isArray(a) && a.length === 3 && a.every((x) => Number.isFinite(Number(x)));
function readJson(f) { try { return JSON.parse(fs.readFileSync(A.dataDir + '/' + f, 'utf8')); } catch (_) { return null; } }
function profPath(id) { return A.profileDir + '/' + id + '.json'; }
function profRead(id) { try { const o = JSON.parse(fs.readFileSync(profPath(id), 'utf8')); return o && o.keys ? o : null; } catch (_) { return null; } }
function noobOf(prof) { try { const e = prof && prof.keys['surv:kw-noob-v1']; return e && typeof e.v === 'string' ? JSON.parse(e.v) : null; } catch (_) { return null; } }

/** Последний вход самого игрока. players[id].seen сюда не годится: двойник (twin.mjs) ходит за лорда через kgPose и обновляет seen.
 *  Берём: ifr — отметка этого модуля на настоящей позе (/kingdoms/pos) и загрузке профиля; seenTs «Новых Земель» (/nl/ping клиента);
 *  lastReal двойника (twin.json). seen — только если двойника у игрока не было никогда. */
function lastReal(id, p, nl, tw) {
  const t = tw[id];
  return Math.max(Number(p.ifr) || 0, Number(nl[id] && nl[id].seenTs) || 0, Number(t && t.lastReal) || 0, t ? 0 : Number(p.seen) || 0);
}
export function isleFoldSeen(id) { if (!A) return; const p = A.kgLoad().players[String(id)]; if (p) p.ifr = Date.now(); }

/** Место свободно: ни чужого квадрата на карте ближе BUSY, ни занятого переносом свёрнутого. */
function free(w, dir, self) {
  for (const pid in w.players) {
    if (pid === self) continue;
    const o = w.players[pid];
    if (o && v3(o.np) && arc(o.np, dir) < BUSY) return false;
    if (o && o.isleFold && v3(o.isleFold.mv) && arc(o.isleFold.mv, dir) < BUSY) return false;
  }
  return true;
}

export function initIsleFold(a) {
  A = a;
  const c = cfg();
  clearTimeout(timer);
  const tick = () => { try { isleFoldRun(); } catch (e) { console.error('[isle-fold] run', e && e.stack); } timer = setTimeout(tick, Math.max(1, Number(cfg().everyMin) || 10) * 60000); };
  timer = setTimeout(tick, Math.max(0, Number(c.firstDelayMin) || 0) * 60000);
  console.log('[isle-fold] вкл', JSON.stringify(c));
}

/** Один проход: сворачивает квадраты острова, хозяева которых не заходили дольше порога. */
export function isleFoldRun(opt = {}) {
  const c = { ...cfg(), ...opt };
  if (!c.on && !opt.force) return { off: 1 };
  const now = Date.now(), lim = Number(c.days) * 86400000;
  const w = A.kgLoad();
  const nl = (readJson('new-lands.json') || {}).players || {};
  const qp = (readJson('quests.json') || {}).players || {};
  const tw = (readJson('twin.json') || {}).p || {};
  const out = { plots: 0, isle: 0, folded: [], dry: !!c.dry };
  for (const id in w.players) {
    const p = w.players[id];
    if (!p || !v3(p.np) || p.isleFold) continue;
    out.plots++;
    if (p.es && p.es.s) continue;                                   // квадрат поместья на материке
    const n = noobOf(profRead(id));
    if (!n || n.ticket || !v3(n.plot) || arc(n.plot, p.np) > 0.5) continue;   // не остров: билет или квадрат не островной
    if (qp[id] && qp[id].flags && qp[id].flags.ticket) continue;
    out.isle++;
    const last = lastReal(id, p, nl, tw);
    if (!(last > 0) || now - last <= lim) continue;
    const rec = { at: now, np: p.np, last, ...(p.nr ? { nr: p.nr } : {}), ...(p.sl ? { sl: p.sl } : {}), ...(p.ny ? { ny: p.ny } : {}) };
    out.folded.push({ id, age: +((now - last) / 86400000).toFixed(2) });
    if (c.dry) { jl({ ev: 'would_fold', id, ...rec }); continue; }
    p.isleFold = rec; delete p.np; delete p.nr; delete p.sl; delete p.ny;
    jl({ ev: 'fold', id, ...rec });
  }
  if (out.folded.length && !c.dry) A.kgSave();
  if (out.folded.length) { jl({ ev: 'run', plots: out.plots, isle: out.isle, n: out.folded.length, dry: c.dry ? 1 : 0 }); console.log('[isle-fold] свёрнуто', out.folded.length, c.dry ? '(dry)' : ''); }
  return out;
}

/** /kingdoms/pos (до kgPose): вернувшийся игрок. Место свободно — квадрат встаёт; занято — не публикуем, перенос при загрузке профиля. */
export function isleFoldPose(id, d) {
  if (!A || !d || d.y == null) return;
  const w = A.kgLoad(), p = w.players[String(id)];
  if (p) p.ifr = Date.now();   // настоящий клиент (двойник сюда не ходит)
  const f = p && p.isleFold;
  if (!f) return;
  if (d.np === null) { delete p.isleFold; A.kgSave(); jl({ ev: 'drop', id, f }); return; }   // у игрока больше нет квадрата (билет, сам убрал)
  if (!v3(d.np)) return;
  const np = d.np.map(Number);
  if (free(w, np, String(id))) {
    if (f.sl && d.sl == null) p.sl = f.sl;
    if (f.ny && d.ny == null) p.ny = f.ny;
    if (f.nr && !v3(d.nr)) p.nr = f.nr;
    delete p.isleFold; A.kgSave();
    jl({ ev: 'unfold', id, same: arc(np, f.np) < 0.5 ? 1 : 0, np, f });
    return;
  }
  delete d.np; delete d.nr; delete d.sl; delete d.ny;   // место занято: старый квадрат не встаёт поверх чужого
  if (!f.busyAt) { f.busyAt = Date.now(); A.kgSave(); jl({ ev: 'busy', id, np }); }
}

/** /profile/sync (до слияния): место свёрнутого квадрата занято — переносим plot в профиле в свободное. true — профиль изменён. */
export function isleFoldProfile(id, prof) {
  if (!A || !prof || !prof.keys) return false;
  id = String(id);
  const w = A.kgLoad(), p = w.players[id];
  if (p) p.ifr = Date.now();   // игрок открыл игру
  const f = p && p.isleFold;
  if (!f || f.mv !== undefined) return false;
  const e = prof.keys['surv:kw-noob-v1'];
  let n = null; try { n = e && typeof e.v === 'string' ? JSON.parse(e.v) : null; } catch (_) {}
  if (!n || n.ticket || !v3(n.plot)) return false;
  if (free(w, n.plot, id)) return false;                             // своё место свободно — встанет само при первой позе
  let best = null, bd = Infinity;
  for (const pid in w.players) {
    const o = w.players[pid], of = o && o.isleFold;
    if (pid === id || !of || !v3(of.np) || of.mv !== undefined) continue;
    if (!free(w, of.np, id)) continue;
    const dd = arc(of.np, n.plot); if (dd < bd) { bd = dd; best = of.np; }
  }
  const was = n.plot, now = Date.now();
  n.plot = best ? best.slice() : null;
  prof.keys['surv:kw-noob-v1'] = { v: JSON.stringify(n), t: now };
  prof.upd = now;
  try { const fp = profPath(id); fs.writeFileSync(fp + '.tmp', JSON.stringify(prof)); fs.renameSync(fp + '.tmp', fp); } catch (err) { console.error('[isle-fold] profile', err && err.message); return false; }
  f.mv = best ? best.slice() : null; A.kgSave();
  jl({ ev: 'move', id, from: was, to: n.plot });
  return true;
}

/** Снять все свёртки (откат): квадраты возвращаются на карту туда, где были. Для rollback.sh — по файлу при остановленном сервере. */
export function unfoldAllInWorld(w) {
  let n = 0;
  for (const id in w.players) {
    const p = w.players[id], f = p && p.isleFold; if (!f) continue;
    const to = f.mv !== undefined ? f.mv : f.np;   // перенесённому — туда, куда уже записан его профиль
    if (!v3(p.np) && v3(to)) { p.np = to; if (f.nr) p.nr = f.nr; if (f.sl) p.sl = f.sl; if (f.ny) p.ny = f.ny; }
    delete p.isleFold; n++;
  }
  return n;
}

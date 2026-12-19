import fs from 'fs';

// mp-server/goods-journal.mjs — BRAIN-2a «Зеркало сумки и журнал товара» (07.12.2026, шаг 3 плана «Всё в мозгу», слово Дрона).
// Мозг записывает каждое изменение сумки игрока, пришедшее в /profile/sync: что, сколько, было/стало.
// Режим ТЕНИ: ничего не блокирует и не меняет. Журнал — для разбора жалоб («вещь пропала»), рынка, скупки
// и будущего отчёта импорта (план BRAIN-2: серверный склад ресурсов и вещей). Золото здесь не пишется —
// оно давно на сервере (crown-econ.mjs, crown-ledger.jsonl).
// Выключатель: <данные>/goods-journal-config.json {"on": false} (перечитывается раз в 10 с). Откат — удалить модуль,
// строку импорта и крючок в server.mjs (маркер BRAIN-2a), убрать из COPY Dockerfile, собрать только мир.

const SPEC = {
  'surv:kw-inv': { skip: new Set(['crown', 'crownBag', 'so']) },   // сырьё сумки (wood, stone, food, ore, fur); золото — на сервере
  'surv:kw-xmat-v1': {},                                            // готовый материал чужих материков: mine, saw, mill
  'surv:craft': { craft: true, leaves: /^(rs|wr)\.[\w:.-]+$/ },     // ресурсы сортов (rs — сумка, wr — склад) и вещи (it) по их u; навыки (sk/sv/sf/ww) не пишем
  'surv:kw-estate-v1': { leaves: /^(mat|pin|pout|food\.(grain|bread)|hpd\.[\w:.-]+|bs\.[\w:.-]+\.pd\.[\w:.-]+)$/ },   // поместье: только запасы
  'surv:kw-hold-v1': {},                                            // трюм: wood | stone | food | m:<вид>
  'surv:kw-wagon-v1': { leaves: /^n$/ },                            // телега: сколько груза
};
const MAX_D = 40, MAX_LINE = 4000, MAX_LEAVES = 5000;

let FILE = null, CFG_FILE = null, cfgT = 0, on = true, writes = 0, ROTATE = 100 * 1024 * 1024;

function isOn() {
  const t = Date.now();
  if (t - cfgT < 10000) return on;
  cfgT = t;
  try { const o = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); on = !o || o.on !== false; } catch (_) { on = true; }
  return on;
}

export function gjInit(o) { FILE = o.file; CFG_FILE = o.cfgFile; ROTATE = Number(o.rotateBytes) > 0 ? Number(o.rotateBytes) : ROTATE; on = true; cfgT = 0; writes = 0; }

function flatFull(key, raw) {
  const spec = SPEC[key], out = Object.create(null), ids = Object.create(null);
  if (!spec) return null;
  let o; try { o = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (_) { return { f: out, ids }; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { f: out, ids };
  let n = 0;
  (function walk(x, p) {
    for (const k of Object.keys(x)) {
      if (n >= MAX_LEAVES) return;
      const q = p ? p + '.' + k : k, v = x[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, q);
      else if (typeof v === 'number' && Number.isFinite(v)) {
        if (spec.skip && spec.skip.has(q)) continue;
        if (spec.leaves && !spec.leaves.test(q)) continue;
        out[q] = v; n++;
      }
    }
  })(o, '');
  if (spec.craft && Array.isArray(o.it)) {
    for (const it of o.it.slice(0, 2000)) {
      if (!it || typeof it !== 'object') continue;
      const u = String(it.u || '').slice(0, 24); if (!u) continue;
      out['it.' + u] = (out['it.' + u] || 0) + 1;
      if (!ids[u]) ids[u] = String(it.id || '').slice(0, 24);
    }
  }
  return { f: out, ids };
}
/** Плоская карта «путь → число» по отслеживаемым листьям ключа (для инструментов и тестов). */
export function gjFlat(key, raw) { const r = flatFull(key, raw); return r ? r.f : null; }
export function gjKeys() { return Object.keys(SPEC); }

/** Значения отслеживаемых ключей ДО слияния (сырые строки, как лежали на сервере). */
export function gjSnap(prof, set) {
  const s = Object.create(null);
  if (!set || typeof set !== 'object' || Array.isArray(set)) return s;
  for (const k of Object.keys(set)) if (SPEC[k]) { const e = prof.keys[k]; s[k] = e ? e.v : null; }
  return s;
}

/** После успешного сохранения профиля: записать, что изменилось в отслеживаемых ключах (только принятые значения). */
export function gjDiff(id, prof, set, snap) {
  try {
    if (!FILE || !isOn() || !snap) return;
    for (const k of Object.keys(snap)) {
      const cur = prof.keys[k]; if (!cur) continue;
      const nv = cur.v; if (nv === snap[k]) continue;   // не принято или не изменилось
      const a = flatFull(k, snap[k]), b = flatFull(k, nv), d = [], ids = {};
      let more = 0;
      for (const q of new Set([...Object.keys(a.f), ...Object.keys(b.f)])) {
        const x = a.f[q] || 0, y = b.f[q] || 0; if (x === y) continue;
        if (d.length < MAX_D) { d.push([q.slice(0, 60), y - x, x, y]); if (q.startsWith('it.')) { const u = q.slice(3), m = y > x ? b.ids[u] : a.ids[u]; if (m) ids[u] = m; } }
        else more++;
      }
      if (!d.length) continue;
      let line = JSON.stringify({ ts: Date.now(), id: String(id), k, d, ...Object.keys(ids).length ? { ids } : {}, ...more ? { more } : {}, ...(snap[k] === null ? { init: 1 } : {}) });
      if (line.length > MAX_LINE) line = JSON.stringify({ ts: Date.now(), id: String(id), k, d: d.slice(0, 12), cut: 1, ...more ? { more } : {} });
      fs.appendFileSync(FILE, line + '\n');
      if (++writes % 200 === 0) { try { if (fs.statSync(FILE).size > ROTATE) fs.renameSync(FILE, FILE + '.1'); } catch (_) { /* не критично */ } }
    }
  } catch (_) { /* журнал не должен мешать синхронизации профиля */ }
}

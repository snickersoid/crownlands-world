import fs from 'fs';
import zlib from 'zlib';

// mp-server/prof-hist.mjs — PROF-HIST «Память профиля» (Дрон, 11.12.2026: «чтобы ты всегда знал, какой был закреп,
// какой был уровень, и хранил всю текущую информацию по всем элементам»).
// 1) Журнал изменений: каждое сохранение профиля (/profile/sync) пишет, какие поля каких ключей поменялись: было → стало
//    (уровни и опыт оружия и облика, закрепы, умения, вещи по u, прочность, питомцы, конь, поместье, сумка — всё, кроме позы и энергии).
//    Файл <данные>/prof-hist/ГГГГ-ММ-ДД.jsonl (день по МСК), строка {ts,id,k,d:[{p:[путь],b:было,a:стало}]}; вчерашний файл жмётся в .gz.
// 2) Снимок всех профилей раз в сутки: <данные>/prof-hist/snap-ГГГГ-ММ-ДД.json.gz. Снимок + журнал = состояние на любой момент.
// Хранится 90 дней. Режим ТЕНИ: ничего не блокирует и не меняет. Читать: node tools/prof-hist.mjs <id> … (см. там).
// Выключатель: <данные>/prof-hist-config.json {"on": false} (перечитывается раз в 10 с). Откат — удалить модуль, строку импорта
// и два крючка в server.mjs (маркер PROF-HIST), убрать из COPY Dockerfile, собрать только мир.

const SKIP = new Set(['kw_planet_pos_stage_v1', 'kw_energy_stage_v1', 'surv:kw-noob-hint']);   // поза и энергия меняются каждую секунду
const LEAF_ARR = 600;            // короткий массив (закрепы p:[…], g) — одно поле целиком: «[a,b,c] → [a,b]»
const MAX_D = 3000, MAX_FULL = 250000, KEEP_DAYS = 90;
let DIR = null, PDIR = null, CFG_FILE = null, cfgT = 0, on = true, curDay = '', fd = null, snapTimer = null;

function isOn() {
  const t = Date.now();
  if (t - cfgT < 10000) return on;
  cfgT = t;
  try { const o = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); on = !o || o.on !== false; } catch (_) { on = true; }
  return on;
}
const day = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

/** Массив вещей с полем u (surv:craft.it и т.п.) сравнивается по u, а не по номеру: вещь из середины не сдвигает остальные. */
const uArr = (a) => a.length > 0 && a.every((x) => x && typeof x === 'object' && !Array.isArray(x) && typeof x.u === 'string' && x.u);
function flat(x, p, out, els) {
  if (x && typeof x === 'object') {
    if (Array.isArray(x)) {
      const s = JSON.stringify(x);
      if (s.length <= LEAF_ARR && !uArr(x)) { out.set(JSON.stringify(p), x); return; }
      if (uArr(x)) { for (const e of x) { const q = p.concat('@u=' + e.u); if (els) els.set(JSON.stringify(q), e); flat(e, q, out, els); } if (!x.length) out.set(JSON.stringify(p), []); return; }
      x.forEach((e, i) => flat(e, p.concat(i), out, els));
      if (!x.length) out.set(JSON.stringify(p), []);
      return;
    }
    const ks = Object.keys(x);
    if (!ks.length) { out.set(JSON.stringify(p), {}); return; }
    for (const k of ks) flat(x[k], p.concat(k), out, els);
    return;
  }
  out.set(JSON.stringify(p), x);
}
const parse = (v) => { if (v == null) return { ok: true, o: undefined }; try { return { ok: true, o: JSON.parse(v) }; } catch (_) { return { ok: false }; } };
const same = (a, b) => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

/** Разница двух значений ключа профиля (строки JSON): [{p,b?,a?}] или null — тогда пишется целиком. */
export function phDiff0(bv, av) {
  const B = parse(bv), A = parse(av);
  if (!B.ok || !A.ok) return null;
  const fb = new Map(), fa = new Map(), eb = new Map(), ea = new Map();
  if (B.o !== undefined) flat(B.o, [], fb, eb);
  if (A.o !== undefined) flat(A.o, [], fa, ea);
  const d = [];
  // вещь (элемент с u) ушла или появилась — одной записью целиком, а не по полям
  const whole = [];
  for (const [k, e] of eb) if (!ea.has(k)) { whole.push(k.slice(0, -1)); d.push({ p: JSON.parse(k), b: e }); }
  for (const [k, e] of ea) if (!eb.has(k)) { whole.push(k.slice(0, -1)); d.push({ p: JSON.parse(k), a: e }); }
  const inWhole = (k) => whole.length > 0 && whole.some((w) => k.startsWith(w + ','));
  for (const [k, b] of fb) {
    if (inWhole(k)) continue;
    const has = fa.has(k), a = fa.get(k);
    if (has && same(a, b)) continue;
    const e = { p: JSON.parse(k), b }; if (has) e.a = a; d.push(e);
    if (d.length > MAX_D) return null;
  }
  for (const [k, a] of fa) if (!fb.has(k) && !inWhole(k)) { d.push({ p: JSON.parse(k), a }); if (d.length > MAX_D) return null; }
  return d;
}

function out(line) {
  const t = Date.now(), dd = day(t);
  if (dd !== curDay) {
    const prev = curDay; curDay = dd;
    try { if (fd !== null) fs.closeSync(fd); } catch (_) {}
    fd = null;
    if (prev) setTimeout(() => gzOld(), 5000);
  }
  if (fd === null) fd = fs.openSync(DIR + '/' + dd + '.jsonl', 'a');
  fs.writeSync(fd, line + '\n');
}

/** Снимок значений ключей, которые пришли в set, — до слияния (строки неизменяемы, копия дешёвая). */
export function phSnap(prof, set) {
  try {
    if (!DIR || !isOn() || !set || typeof set !== 'object' || Array.isArray(set)) return null;
    const s = new Map();
    for (const k of Object.keys(set)) if (!SKIP.has(k)) { const e = prof.keys[k]; s.set(k, e ? e.v : undefined); }
    return s;
  } catch (_) { return null; }
}
/** После успешного сохранения: что поменялось — в журнал. Ошибки здесь синхронизацию не трогают. */
export function phDiff(id, prof, snap) {
  if (!snap) return;
  try {
    const ts = Date.now();
    for (const [k, bv] of snap) {
      const e = prof.keys[k], av = e ? e.v : undefined;
      if (av === bv) continue;
      const d = phDiff0(bv, av);
      if (d && !d.length) continue;
      if (d) out(JSON.stringify({ ts, id: String(id), k, d }));
      else out(JSON.stringify({ ts, id: String(id), k, full: av == null ? null : String(av).slice(0, MAX_FULL) }));
    }
  } catch (e) { console.error('[prof-hist]', e && e.message); }
}

function gzOld() {
  try {
    const now = Date.now();
    for (const f of fs.readdirSync(DIR)) {
      const m = f.match(/^(?:snap-)?(\d{4}-\d{2}-\d{2})\.json(l?)(\.gz)?$/);
      if (!m) continue;
      const age = (now - new Date(m[1] + 'T12:00:00').getTime()) / 864e5;
      if (age > KEEP_DAYS + 1) { try { fs.unlinkSync(DIR + '/' + f); } catch (_) {} continue; }
      if (m[2] === 'l' && !m[3] && m[1] !== curDay) {   // вчерашний журнал → .gz (поток, мир не ждёт)
        const src = DIR + '/' + f, dst = src + '.gz';
        const r = fs.createReadStream(src), w = fs.createWriteStream(dst + '.tmp');
        r.pipe(zlib.createGzip()).pipe(w).on('finish', () => { try { fs.renameSync(dst + '.tmp', dst); fs.unlinkSync(src); } catch (_) {} });
      }
    }
  } catch (e) { console.error('[prof-hist] gz', e && e.message); }
}

/** Снимок всех профилей раз в сутки (если сегодняшнего ещё нет). */
function snapAll() {
  try {
    if (!isOn()) return;
    const f = DIR + '/snap-' + day(Date.now()) + '.json.gz';
    if (fs.existsSync(f)) return;
    const all = {};
    for (const n of fs.readdirSync(PDIR)) {
      const m = n.match(/^(\d+)\.json$/); if (!m) continue;
      try { all[m[1]] = JSON.parse(fs.readFileSync(PDIR + '/' + n, 'utf8')); } catch (_) {}
    }
    zlib.gzip(JSON.stringify({ ts: Date.now(), profiles: all }), (err, buf) => {
      if (err) return console.error('[prof-hist] snap', err.message);
      try { fs.writeFileSync(f + '.tmp', buf); fs.renameSync(f + '.tmp', f); console.log('[prof-hist] снимок', Object.keys(all).length, 'профилей', buf.length, 'байт'); } catch (e) { console.error('[prof-hist] snap', e && e.message); }
    });
  } catch (e) { console.error('[prof-hist] snap', e && e.message); }
}

export function phInit(o) {
  DIR = o.dir; PDIR = o.profileDir; CFG_FILE = o.cfgFile; on = true; cfgT = 0;
  fs.mkdirSync(DIR, { recursive: true });
  curDay = day(Date.now());
  if (snapTimer) clearInterval(snapTimer);
  setTimeout(() => { snapAll(); gzOld(); }, 30000);
  snapTimer = setInterval(() => { snapAll(); gzOld(); }, 10 * 60000);
  if (snapTimer.unref) snapTimer.unref();
}

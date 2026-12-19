#!/usr/bin/env node
// tools/prof-hist.mjs — PROF-HIST «Память профиля» (Дрон, 11.12.2026): чтение журнала изменений профиля игрока.
// Только чтение. Данные: mp-data/prof-hist/ (журнал по дням + суточные снимки всех профилей), пишет mp-server/prof-hist.mjs.
//
//   node tools/prof-hist.mjs <id> [--key=surv:kw-wpn-pass] [--path=staff] [--from="2026-12-10 23:00"] [--to=…] [--json]
//        — все изменения игрока: время МСК, ключ, поле, было → стало (--path — фильтр по пути поля, регулярка)
//   node tools/prof-hist.mjs <id> --at="2026-12-11 00:10" [--key=…] [--path=…]
//        — состояние ключей на этот момент: ближайший снимок до него + все изменения после снимка
//
// Полезные ключи: surv:kw-wpn-pass (уровни/опыт/закрепы оружия по классам), surv:kw-skin-lvl (облики и «@hero»),
// surv:craft (вещи it по u, прочность, сорта rs/wr, навыки), surv:kw-gear (надетое), surv:kw-horse*, surv:kw-pet-*.
import fs from 'fs';
import zlib from 'zlib';

const DIR = process.env.PH_DIR || '/root/projects/crownlands-world/mp-data/prof-hist';
const argv = process.argv.slice(2);
const id = argv.find((a) => /^\d+$/.test(a));
const opt = (n) => { const a = argv.find((x) => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : null; };
if (!id) { console.log('нужно: node tools/prof-hist.mjs <id> [--key=] [--path=] [--from=] [--to=] [--at=] [--json]'); process.exit(1); }
const tm = (s) => { if (!s) return null; const t = /^\d+$/.test(s) ? Number(s) : new Date(s.replace(' ', 'T') + (/[+Z]/.test(s.slice(10)) ? '' : '+03:00')).getTime(); if (!(t > 0)) { console.log('не понял время', s); process.exit(1); } return t; };
const KEY = opt('key'), PATH = opt('path') ? new RegExp(opt('path'), 'i') : null, AT = tm(opt('at'));
const FROM = tm(opt('from')), TO = AT || tm(opt('to')), JS = argv.includes('--json');
const msk = (t) => new Date(t + 3 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);
const show = (v) => v === undefined ? '—' : (typeof v === 'string' ? v : JSON.stringify(v));

function readDay(f) {
  const p = DIR + '/' + f;
  const txt = f.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(p)).toString('utf8') : fs.readFileSync(p, 'utf8');
  const out = [];
  for (const l of txt.split('\n')) { if (!l || !l.includes('"' + id + '"')) continue; try { const o = JSON.parse(l); if (o.id === id && (!KEY || o.k === KEY)) out.push(o); } catch (_) {} }
  return out;
}
const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).sort() : [];
const days = files.filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl(\.gz)?$/.test(f));
const inDay = (f, a, b) => { const d = f.slice(0, 10); const t0 = new Date(d + 'T00:00:00+03:00').getTime(); return (a == null || t0 + 864e5 + 3600e3 > a) && (b == null || t0 - 3600e3 < b); };

// применение строки журнала к значению ключа (для --at)
function put(root, p, has, a) {
  if (!p.length) return has ? a : undefined;
  let o = root;
  for (let i = 0; i < p.length; i++) {
    const s = p[i], last = i === p.length - 1;
    const um = typeof s === 'string' && s.startsWith('@u=') ? s.slice(3) : null;
    if (um !== null) {
      if (!Array.isArray(o)) return root;
      let j = o.findIndex((x) => x && x.u === um);
      if (last) { if (!has) { if (j >= 0) o.splice(j, 1); } else if (j >= 0) o[j] = a; else o.push(a); return root; }
      if (j < 0) { if (!has) return root; o.push({ u: um }); j = o.length - 1; }
      o = o[j]; continue;
    }
    if (last) { if (has) o[s] = a; else if (Array.isArray(o)) o[s] = undefined; else delete o[s]; return root; }
    if (o[s] == null || typeof o[s] !== 'object') { if (!has) return root; o[s] = (typeof p[i + 1] === 'number') ? [] : {}; }
    o = o[s];
  }
  return root;
}
const trim = (x) => { if (Array.isArray(x)) { while (x.length && x[x.length - 1] === undefined) x.pop(); x.forEach(trim); } else if (x && typeof x === 'object') Object.values(x).forEach(trim); return x; };
function pick(o, re) {   // только поля, путь которых подходит под --path
  const r = {};
  (function walk(x, p) {
    if (x && typeof x === 'object' && !Array.isArray(x)) { for (const k of Object.keys(x)) { const q = p.concat(k); if (re.test(q.join('.'))) r[q.join('.')] = x[k]; else walk(x[k], q); } }
    else if (Array.isArray(x)) x.forEach((e, i) => { const q = p.concat(e && e.u ? '@u=' + e.u : i); if (re.test(q.join('.')) || (e && e.id && re.test(String(e.id)))) r[q.join('.')] = e; else walk(e, q); });
  })(o, []);
  return r;
}

if (AT) {
  const snaps = files.filter((f) => /^snap-\d{4}-\d{2}-\d{2}\.json\.gz$/.test(f));
  let base = null;
  for (const f of snaps.reverse()) {
    const o = JSON.parse(zlib.gunzipSync(fs.readFileSync(DIR + '/' + f)).toString('utf8'));
    if (o.ts <= AT) { base = o; break; }
  }
  if (!base) { console.log('нет снимка раньше', msk(AT), '(снимки ведутся с 11.12.2026)'); process.exit(0); }
  const prof = (base.profiles[id] && base.profiles[id].keys) || {};
  const val = {};
  for (const [k, e] of Object.entries(prof)) if (!KEY || k === KEY) { try { val[k] = JSON.parse(e.v); } catch (_) { val[k] = e.v; } }
  let n = 0;
  for (const f of days.filter((f) => inDay(f, base.ts, AT))) for (const o of readDay(f)) {
    if (o.ts <= base.ts || o.ts > AT) continue;
    n++;
    if ('full' in o) { try { val[o.k] = o.full == null ? undefined : JSON.parse(o.full); } catch (_) { val[o.k] = o.full; } continue; }
    for (const e of o.d) val[o.k] = put(val[o.k] === undefined ? (typeof e.p[0] === 'number' ? [] : {}) : val[o.k], e.p, 'a' in e, e.a);
  }
  console.log('Состояние на', msk(AT), 'МСК: снимок', msk(base.ts), '+ изменений', n);
  for (const k of Object.keys(val).sort()) {
    const v = trim(val[k]);
    if (v === undefined) continue;
    if (PATH) { const r = pick(v, PATH); if (Object.keys(r).length) console.log(k, JSON.stringify(r, null, JS ? 0 : 1)); }
    else console.log(k, JSON.stringify(v));
  }
  process.exit(0);
}

let n = 0;
for (const f of days.filter((f) => inDay(f, FROM, TO))) for (const o of readDay(f)) {
  if ((FROM && o.ts < FROM) || (TO && o.ts > TO)) continue;
  if (JS) { console.log(JSON.stringify(o)); n++; continue; }
  if ('full' in o) { if (!PATH || PATH.test(o.k)) { console.log(msk(o.ts), o.k, '= (целиком)', String(o.full).slice(0, 300)); n++; } continue; }
  for (const e of o.d) {
    const ps = e.p.join('.');
    if (PATH && !PATH.test(ps)) continue;
    console.log(msk(o.ts), o.k, ps || '(значение)', show(e.b), '→', show(e.a)); n++;
  }
}
console.log('строк:', n);

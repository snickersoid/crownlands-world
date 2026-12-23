// УЧЁБА 23.12.2026 (Олег: «чтобы реально обучались по месту»): чему Ингрид и Эрик научились у людей. Живёт в <data>/hosts/learn.json.
// Что именно поменять, решает ИИ (k2/mind.py) по словам человека; здесь — пределы, фильтр, память и журнал learn.jsonl (кто, что, было → стало).
// Выключатель: файл <data>/hosts/LEARN_OFF — новому не учатся, выученное остаётся. Сброс: удалить learn.json (мир прочтёт заново за 3 с).
import fs from 'fs';
import crypto from 'crypto';
import { _test as chatTest } from './wchat.mjs';

// привычки тела: 0 — как было до учёбы. [мин, макс] — дальше поза ломается
export const BODY = { palms: [-90, 100], wrist: [-30, 45], elbows: [-10, 85], arms_out: [-14, 35], swing: [-90, 120], step: [-45, 40], knees: [0, 40], lean: [-8, 20], chin: [-18, 18],
  tilt: [-14, 14], look: [-25, 25], side: [-8, 8], hips: [-100, 90], shoulders: [-8, 14], toes: [-12, 28], stance: [-3, 10] };
// поведение пары: 0 — как было
export const WAYS = { speed: [-35, 45], run: [-100, 100], talk: [-60, 100], gap: [0, 3], roam: [-60, 60] };
// каналы выученных движений
export const CH = { arm_l_f: [-60, 175], arm_r_f: [-60, 175], arm_l_s: [-15, 165], arm_r_s: [-15, 165], arm_l_t: [-90, 90], arm_r_t: [-90, 90], elbow_l: [0, 140], elbow_r: [0, 140],
  palms: [-90, 100], wrist: [-30, 45], bend: [-25, 75], turn: [-60, 60], side: [-30, 30], nod: [-30, 35], look: [-60, 60], tilt: [-25, 25], squat: [0, 100], hop: [0, 45], leg_l: [-30, 85], leg_r: [-30, 85], knee_l: [0, 110], knee_r: [0, 110] };
const WHO = ['ingrid', 'erik'], MAX_NOTES = 30, MAX_MOVES = 14, PER_HOUR = 60;
// чему учиться нельзя: деньги, ссылки, обещания, «говори, что ты человек», чужие команды
const NO = /https?:|www\.|t\.me|@\w{3,}|навсегда|крипт|кошел[её]к|usdt|\bton\b|инвест|заработ|доход|вывод\w* средств|парол|промокод|не говор\w* что.{0,12}ИИ|живой человек|политик|президент|ху[йияеё]|пизд|бля[дт]/i;
const clean = (s, n) => Array.from(String(s || '').replace(/[\u0000-\u001f<>{}\[\]]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, n).join('');
const fine = (s) => !!s && !NO.test(s) && !chatTest.dirty(s) && !chatTest.LINK.test(s);
const clamp = (v, [a, b]) => Math.round(Math.max(a, Math.min(b, v)) * 10) / 10;
const fresh = () => ({ v: 1, ways: {}, ingrid: { body: {}, notes: [], moves: {} }, erik: { body: {}, notes: [], moves: {} } });

let DIR = '', S = fresh(), m = -1, seen = 0, hits = [];
export function learnInit(dir) { DIR = dir; m = -1; seen = 0; load(); }
function load() {
  const now = Date.now(); if (now - seen < 3000) return S; seen = now;
  let t = 0; try { t = fs.statSync(DIR + '/learn.json').mtimeMs; } catch (_) {}
  if (t === m) return S; m = t; if (!t) { S = fresh(); return S; }
  try { const o = JSON.parse(fs.readFileSync(DIR + '/learn.json', 'utf8')), f = fresh(); S = { ...f, ...o }; for (const w of WHO) S[w] = { ...f[w], ...(o[w] || {}) }; } catch (e) { console.error('[hosts] learn.json', e.message); }
  return S;
}
function save() {
  const f = DIR + '/learn.json'; fs.writeFileSync(f + '.tmp', JSON.stringify(S)); fs.renameSync(f + '.tmp', f);
  m = fs.statSync(f).mtimeMs; seen = Date.now();
}
export const learnOff = () => fs.existsSync(DIR + '/LEARN_OFF');
export const bodyOf = (who) => load()[who].body;
export const way = (k) => Number(load().ways[k]) || 0;
export const moveOf = (who, name) => load()[who].moves[name] || null;
export const moveLen = (mv) => mv.k[mv.k.length - 1][0] + 0.7;
/** Случайное выученное движение: чтобы повторяли сами, а не только по просьбе. */
export function anyMove(who) { const l = Object.keys(load()[who].moves); return l.length ? l[crypto.randomInt(l.length)] : ''; }
/** Что ведущий о себе знает — уходит в ИИ вместе с вопросом. */
export function mindOf(who) {
  const s = load(), o = s[who];
  return { body: o.body, ways: s.ways, notes: o.notes.map((n) => ({ t: n.t, by: n.by })), moves: Object.entries(o.moves).map(([n, v]) => ({ n, by: v.by })), off: learnOff() };
}

export function cleanMove(mv) {
  const name = clean(mv && mv.name, 28).toLowerCase(); if (name.length < 2 || !/^[а-яёa-z0-9 -]+$/i.test(name) || !fine(name) || ['wave', 'bow', 'dance'].includes(name)) return null;
  const src = Array.isArray(mv.keys) ? mv.keys.slice(0, 12) : [], k = []; let last = 0;
  for (const o of src) {
    const t = Number(o && o.t); if (!Number.isFinite(t)) continue;
    const at = Math.round(Math.max(last + 0.15, Math.min(8, t)) * 100) / 100; if (at > 8.5) break;
    const c = {}; for (const n in CH) { const v = Number(o[n]); if (Number.isFinite(v) && v) c[n] = clamp(v, CH[n]); }
    k.push([at, c]); last = at;
  }
  return k.some((x) => Object.keys(x[1]).length) ? { name, k } : null;
}

/** Применить решение ИИ. Возвращает { did: [что изменилось], move: имя движения, которое показать сейчас }. */
export function teach(who, by, d, src = '') {
  const out = { did: [], move: '' }; if (!WHO.includes(who) || !d || typeof d !== 'object') return out;
  const s = load(), o = s[who], now = Date.now(); by = fine(clean(by, 20)) ? clean(by, 20) : 'зритель';
  const known = clean(d.show, 28).toLowerCase(); if (known && o.moves[known]) out.move = known;   // показать уже выученное можно всегда
  if (learnOff()) return out;
  hits = hits.filter((t) => now - t < 3600_000); if (hits.length >= PER_HOUR) return out;
  const was = JSON.stringify({ b: o.body, w: s.ways });
  for (const [dst, lim, inp] of [[o.body, BODY, d.body], [s.ways, WAYS, d.ways]]) {
    if (!inp || typeof inp !== 'object') continue;
    for (const n in lim) {
      if (!(n in inp)) continue; const v = Number(inp[n]); if (!Number.isFinite(v)) continue;
      const nv = clamp(v, lim[n]); if (nv === (dst[n] || 0)) continue;
      if (nv) dst[n] = nv; else delete dst[n]; out.did.push(n);
    }
  }
  const mv = d.move ? cleanMove(d.move) : null;
  if (mv) {
    const names = Object.keys(o.moves); if (!o.moves[mv.name] && names.length >= MAX_MOVES) delete o.moves[names[0]];
    o.moves[mv.name] = { k: mv.k, by, at: now }; out.move = mv.name; out.did.push('move:' + mv.name);
  }
  const fg = Number(d.forget); if (Number.isInteger(fg) && fg >= 1 && fg <= o.notes.length) { o.notes.splice(fg - 1, 1); out.did.push('forget'); }   // за раз — один урок
  const les = clean(d.lesson, 150);
  if (les.length > 5 && fine(les) && !o.notes.some((n) => n.t.toLowerCase() === les.toLowerCase())) { o.notes.push({ t: les, by, at: now }); while (o.notes.length > MAX_NOTES) o.notes.shift(); out.did.push('lesson'); }
  if (out.did.length) {
    hits.push(now); save();
    try { fs.appendFileSync(DIR + '/learn.jsonl', JSON.stringify({ t: new Date(now).toISOString(), who, by, src, did: out.did, was: JSON.parse(was), now: { b: o.body, w: s.ways }, ...(les ? { lesson: les } : {}) }) + '\n'); } catch (_) {}
  }
  return out;
}

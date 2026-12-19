#!/usr/bin/env node
// BRAIN-0 E3 (07.12.2026, «Всё в мозгу», №3): замороженная таблица золота первого включения.
// Сервер больше не верит профилю телефона при первом включении экономики (новый аккаунт мог «принести» золото из ниоткуда).
// Эта таблица — то, что старый код зачислил бы игроку из его профиля на момент выкладки. Её собирают ОДИН раз до выкладки,
// пока жив старый код; позднейшие профили не читаются. Формула — в точности прежняя activate() (crown-econ.mjs до 07.12.2026):
//   purse  = floor(surv:kw-inv.crownBag ?? purse)
//   a      = floor(surv:kw-inv.crown ?? gold) + purse      (всего «в игре»: сундук + сумка)
//   g      = floor(surv:kw-wagon-v1.g)                     (телега)
// В таблицу попадают только те, у кого уже есть профиль на сервере и ещё НЕТ отметки первого включения (cv) в crown-econ.json.
// Запуск на 136 (хост, папка мира): node tools/ce-conv-legacy.mjs [--data mp-data] [--check]
//   --check — только показать, ничего не писать. Выход: 0 — таблица готова/записана, 1 — ошибка, 2 — профиль повреждён (смотреть список).
// Откат правки E3 — удалить блок BRAIN-0 E3 в crown-econ.mjs (вернуть чтение профиля); сам файл таблицы после этого не нужен.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const di = args.indexOf('--data');
const DATA = path.resolve(di > 0 && args[di + 1] ? args[di + 1] : 'mp-data');
const STATE = path.join(DATA, 'crown-econ.json'), PDIR = path.join(DATA, 'profiles'), OUT = path.join(DATA, 'crown-conv-legacy.json');

let state;
try { state = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch (e) { console.error('НЕ МОГУ прочитать ' + STATE + ': ' + (e && e.message)); process.exit(1); }
const P = (state && state.p && typeof state.p === 'object') ? state.p : {};
const hasCv = (id) => !!(P[id] && P[id].cv);

let files = [];
try { files = fs.readdirSync(PDIR).filter((f) => /^\d+\.json$/.test(f)).sort(); } catch (e) { console.error('НЕ МОГУ прочитать ' + PDIR + ': ' + (e && e.message)); process.exit(1); }

const table = {}, broken = [];
let activated = 0, zero = 0;
for (const f of files) {
  const id = f.slice(0, -5);
  if (hasCv(id)) { activated++; continue; }
  let prof;
  try { prof = JSON.parse(fs.readFileSync(path.join(PDIR, f), 'utf8')); } catch (e) { broken.push(id + ' (профиль не читается)'); continue; }
  const keys = (prof && prof.keys && typeof prof.keys === 'object') ? prof.keys : {};
  const val = (k) => { try { const o = JSON.parse((keys[k] && keys[k].v) || 'null'); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; } };   // как в старом activate()
  const inv = val('surv:kw-inv'), wg = val('surv:kw-wagon-v1');
  const purse = Math.max(0, Math.floor(Number(inv.crownBag ?? inv.purse) || 0));
  const a = Math.max(purse, Math.max(0, Math.floor(Number(inv.crown ?? inv.gold) || 0)) + purse);
  const g = Math.max(0, Math.floor(Number(wg.g) || 0));
  if (!(a + g > 0)) { zero++; continue; }
  table[id] = { a, p: Math.min(purse, a), g };
}

const ids = Object.keys(table);
const sum = ids.reduce((s, id) => s + table[id].a + table[id].g, 0);
console.log('[ce-conv-legacy] каталог данных: ' + DATA);
console.log('[ce-conv-legacy] профилей: ' + files.length + ', с отметкой первого включения (cv): ' + activated + ', без отметки: ' + (files.length - activated) + ' (из них с нулевым золотом: ' + zero + ', повреждённых: ' + broken.length + ')');
console.log('[ce-conv-legacy] в таблице записей: ' + ids.length + ', золота всего ' + sum + ' 🪙');
for (const id of ids) console.log('  ' + id + ': всего ' + table[id].a + ' 🪙 (в сумке ' + table[id].p + '), телега ' + table[id].g + ' 🪙');
for (const b of broken) console.log('  ПОВРЕЖДЁН: ' + b);

if (CHECK) { console.log('[ce-conv-legacy] --check: ничего не записано'); process.exit(broken.length ? 2 : 0); }
if (fs.existsSync(OUT)) {
  const bak = OUT + '.bak-' + new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  fs.copyFileSync(OUT, bak); console.log('[ce-conv-legacy] прежняя таблица сохранена: ' + path.basename(bak));
}
const tmp = OUT + '.tmp';
fs.writeFileSync(tmp, JSON.stringify(table, null, 1) + '\n'); fs.renameSync(tmp, OUT);
console.log('[ce-conv-legacy] записано: ' + OUT);
process.exit(broken.length ? 2 : 0);

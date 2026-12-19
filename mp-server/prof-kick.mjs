#!/usr/bin/env node
// PROF-KICK 24.11 (Дрон): правка профиля игрока, пока он в игре, — без ожидания выхода.
// Запуск на хосте 136 из /root/projects/crownlands-world:
//   node mp-server/prof-kick.mjs <id> <ключ[,ключ]> [патч.mjs]
// патч.mjs: export default (value, id) => новое значение (value — разобранный JSON ключа или строка, null если ключа нет).
// Без патча: только «перечитать» уже исправленные вручную ключи (отметка времени поднимается до сейчас).
// Порядок: сначала флаг mp-data/prof-pull-<id>.json (сервер перестаёт принимать эти ключи с устройства), потом копия
// профиля .bak-pk-<время>, правка и отметка времени. Игра в сети получит флаг в ответе позы (1-2 с), перечитает ключи
// и сама перезагрузится в мир; не в сети — возьмёт при входе. Флаг снимается подтверждением игры (или через 7 дней).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DATA = process.env.KG_DATA || path.resolve(path.dirname(new URL(import.meta.url).pathname), '../mp-data');
const [id, keyArg, patchFile] = process.argv.slice(2);
if (!/^\d{3,20}$/.test(String(id || '')) || !keyArg) { console.error('usage: node mp-server/prof-kick.mjs <id> <key[,key]> [patch.mjs]'); process.exit(2); }
const keys = keyArg.split(',').map((s) => s.trim()).filter(Boolean);
const pf = path.join(DATA, 'profiles', id + '.json');
if (!fs.existsSync(pf)) { console.error('нет профиля', pf); process.exit(1); }
const patch = patchFile ? (await import(pathToFileURL(path.resolve(patchFile)).href)).default : null;
if (patchFile && typeof patch !== 'function') { console.error('патч должен экспортировать функцию по умолчанию'); process.exit(2); }

const ts = Date.now();
const flag = path.join(DATA, 'prof-pull-' + id + '.json');
fs.writeFileSync(flag + '.tmp', JSON.stringify({ ts, keys }));
fs.renameSync(flag + '.tmp', flag);
await new Promise((r) => setTimeout(r, 300));   // запрос сохранения, начатый до флага, успевает закончиться

const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
fs.copyFileSync(pf, pf + '.bak-pk-' + stamp);
const prof = JSON.parse(fs.readFileSync(pf, 'utf8'));
prof.keys = prof.keys || {};
const now = Date.now();
for (const k of keys) {
  const cur = prof.keys[k];
  let v = cur ? cur.v : null;
  if (patch) {
    let val = v; try { val = v == null ? null : JSON.parse(v); } catch (_) { /* строка как есть */ }
    const out = await patch(val, id);
    v = out == null ? null : typeof out === 'string' ? out : JSON.stringify(out);
  }
  prof.keys[k] = { v, t: now };
  console.log(k, cur ? (cur.v === v ? 'без изменений' : 'изменён') : 'добавлен', (v || '').length + ' зн.');
}
prof.upd = now;
fs.writeFileSync(pf + '.tmp', JSON.stringify(prof));
fs.renameSync(pf + '.tmp', pf);
console.log('готово: флаг', path.basename(flag), 'ts', ts, '| копия', path.basename(pf) + '.bak-pk-' + stamp);
console.log('проверка: флаг исчезнет, когда игра перечитает профиль; в логе мира «[profile] prof-kick done ' + id + '»');

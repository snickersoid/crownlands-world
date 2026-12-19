#!/usr/bin/env node
// GC-SPLIT 24.11.2026 (решение владельца): выдача/возврат ЗОЛОТА 🪙 игроку «Новых Земель» — игровая валюта, не финансы.
// Кладёт на СКЛАД игрока, класс «в игре» (не выводится). CROWN (токен) этим скриптом НЕ начисляется никогда.
//   node tools/gold-grant.mjs <tgid> <сколько 🪙> <ключ-повтора> "<причина>" [--by=<кто попросил>] [--check]
//   --check — только показать баланс и проверить ключ, ничего не начислять.
// Ключ повтора (6-64 знака A-Za-z0-9_.:-) сервер хранит навсегда: повтор с тем же ключом ничего не начислит.
// Перед начислением копия состояния экономики (crown-econ.json) уходит в S3 (s3:srv136-cold/db-snapshots/crownlands-world/gold-grant/) со сверкой md5.
// Потолок одной выдачи — split.grantMax_c в mp-data/crown-econ-config.json (1 000 000 🪙). Журнал: mp-data/gold-grant.jsonl и crown-ledger.jsonl (k: gold_grant).
// Ключ админки читается из mp.env внутри скрипта и нигде не печатается.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const W = process.env.GG_W || '/root/projects/crownlands-world';   // GG_W/GG_URL — только для проверки в песочнице
const URL_ = process.env.GG_URL || 'http://127.0.0.1:3073/lands-mp/kingdoms/crown-admin';
const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? '1']; }));
const [uid, nS, gkey, why] = args.filter((a) => !a.startsWith('--'));
const n = Math.floor(Number(nS));
if (!/^\d{3,20}$/.test(uid || '') || !(n > 0) || !/^[A-Za-z0-9_.:-]{6,64}$/.test(gkey || '') || !why) {
  console.log('Использование: node tools/gold-grant.mjs <tgid> <сколько 🪙> <ключ-повтора> "<причина>" [--by=<кто>] [--check]');
  process.exit(2);
}
const env = fs.readFileSync(W + '/mp.env', 'utf8');
const key = ((env.match(/^CE_ADMIN_KEY=(.*)$/m) || [])[1] || '').trim().replace(/^["']|["']$/g, '');
if (key.length < 16) { console.log('Нет ключа админки в mp.env — скрипт не может работать.'); process.exit(3); }
const post = async (body) => {
  const r = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, op: 'gold_grant', uid, n, gkey, why: String(why).slice(0, 120), by: String(flags.by || '').slice(0, 40), ...body }), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  return { code: r.status, j };
};
const fmt = (v) => Math.round(Number(v) || 0).toLocaleString('ru-RU').replace(/\s/g, ' ');
const show = (b) => (b ? `всего ${fmt(b.tot)} 🪙 (сумка ${fmt(b.bag)}, склад ${fmt(b.sto)}), CROWN на счёте ${((Number(b.cr) || 0) / 100).toFixed(2)}` : '—');

const chk = await post({ check: true });
if (chk.code === 400 && chk.j.error === 'op') { console.log('Сервер мира ещё без GC-SPLIT (операции gold_grant нет) — ничего не сделано.'); process.exit(4); }
if (chk.code !== 200 || !chk.j.ok) { console.log('Отказ сервера:', chk.code, JSON.stringify(chk.j)); process.exit(5); }
if (chk.j.dup) { console.log(`Уже выполнено раньше с ключом ${gkey}: ${JSON.stringify(chk.j.rec)}. Повтор не начисляет. Сейчас: ${show(chk.j.now)}`); process.exit(0); }
console.log(`Игрок ${uid}: ${show(chk.j.now)}. К выдаче: ${fmt(chk.j.n)} 🪙 на склад (ключ ${gkey}, причина: ${why}).`);
if (flags.check) { console.log('--check: ничего не начислено.'); process.exit(0); }

// копия «до» в S3
const ts = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
const tmp = `/root/tmp-snapshots/gold-grant-${ts}-${gkey.replace(/[^A-Za-z0-9_-]/g, '_')}.json.zst`;
fs.mkdirSync('/root/tmp-snapshots', { recursive: true });
execFileSync('zstd', ['-q', '-f', W + '/mp-data/crown-econ.json', '-o', tmp]);
const md5 = crypto.createHash('md5').update(fs.readFileSync(tmp)).digest('hex');
const dest = 's3:srv136-cold/db-snapshots/crownlands-world/gold-grant/';
execFileSync('rclone', ['copy', tmp, dest]);
const r5 = execFileSync('rclone', ['md5sum', dest + tmp.split('/').pop()], { encoding: 'utf8' }).split(/\s+/)[0];
if (r5 !== md5) { console.log('Копия в S3 не сошлась по md5 — начисление НЕ делаю.'); process.exit(6); }
fs.unlinkSync(tmp);
const s3 = dest + tmp.split('/').pop();

const g = await post({});
const rec = { t: Date.now(), uid, a: n, gkey, why, by: flags.by || '', s3, code: g.code, res: g.j };
fs.appendFileSync(W + '/mp-data/gold-grant.jsonl', JSON.stringify(rec) + '\n');
if (g.code !== 200 || !g.j.ok) { console.log('Отказ сервера:', g.code, JSON.stringify(g.j)); process.exit(7); }
if (g.j.dup) { console.log('Повтор: уже выполнено с этим ключом, ничего не начислено.'); process.exit(0); }
const okAll = g.j.delta === g.j.n && g.j.crSame && g.j.auditBad === 0 && g.j.goldTotalDelta === g.j.n;
console.log(`Было: ${show(g.j.before)}`);
console.log(`Стало: ${show(g.j.after)}`);
console.log(`Сверка: прибавилось ${fmt(g.j.delta)} 🪙 (ожидали ${fmt(g.j.n)}), CROWN не тронут: ${g.j.crSame ? 'да' : 'НЕТ'}, ошибок сверки экономики: ${g.j.auditBad} → ${okAll ? 'OK' : 'ПРОВЕРИТЬ'}`);
console.log(`Копия до: ${s3} (md5 ${md5})`);
process.exit(okAll ? 0 : 8);

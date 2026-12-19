// migrate-cs-gold-to-crownville.mjs — РАЗОВАЯ миграция балансов CS в Crownville.
//
// Решение Олега (2026-08-23): голда из CS (coins.json) ДОБАВЛЯЕТСЯ к голде игрока
// в Crownville («13млн погоды не сделают»). Не обнуляем — вливаем.
// Факт: 448 игроков, суммарно 14 524 123 голды (оценка Олега «13млн» ≈ реальные 14.5М).
//
// Механизм: для каждого игрока делаем gold-adjust(+его_баланс) через bot-API Crownville.
// Идемпотентность по ref = "cs_migrate_v1:<id>" — повторный запуск НЕ задваивает.
//
// БЕЗ РЕАЛЬНОГО TON: используется только BOT_TOKEN основной игры (CROWNVILLE_BOT_SECRET),
// голда — игровой ресурс, не кошелёк.
//
// ЗАПУСК:
//   1) dry-run (по умолчанию, ничего не пишет, только считает и печатает):
//        CROWNVILLE_GOLD_SYNC=1 CROWNVILLE_API=http://crownville-prod:3001/api/game \
//        CROWNVILLE_BOT_SECRET=<BOT_TOKEN Crownville> node migrate-cs-gold-to-crownville.mjs
//   2) реальное применение — добавить флаг --apply.
//
// ТРЕБУЕТ: на стороне Crownville задеплоен эндпоинт POST /gold-adjust (Патч 1 из docs/GOLD-SYNC.md).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { goldSyncEnabled, adjustGold, getGold } from './crown-gold.mjs';

const APPLY = process.argv.includes('--apply');
const __dir = dirname(fileURLToPath(import.meta.url));
const COINS = join(__dir, '..', 'mp-data', 'coins.json');

const REASON = 'cs_gold_migration_v1';
const REF_PREFIX = 'cs_migrate_v1:';

async function main() {
  if (!goldSyncEnabled()) {
    console.error('[migrate] goldSyncEnabled=false — задай CROWNVILLE_GOLD_SYNC=1, CROWNVILLE_API, CROWNVILLE_BOT_SECRET.');
    process.exit(1);
  }
  const coins = JSON.parse(readFileSync(COINS, 'utf8'));
  const ids = Object.keys(coins);
  let total = 0;
  for (const id of ids) total += Math.floor(Number(coins[id]) || 0);
  console.log(`[migrate] игроков: ${ids.length}, суммарно к начислению: ${total} голды. Режим: ${APPLY ? 'APPLY' : 'DRY-RUN'}`);

  if (!APPLY) {
    console.log('[migrate] DRY-RUN: ничего не записано. Для применения добавь флаг --apply.');
    return;
  }

  let ok = 0, dedup = 0, fail = 0, credited = 0;
  for (const id of ids) {
    const amt = Math.floor(Number(coins[id]) || 0);
    if (amt <= 0) continue;
    const before = await getGold(id);
    const r = await adjustGold(id, amt, REASON, REF_PREFIX + id);
    if (r.ok) {
      // если баланс не изменился на amt — вероятно сработал dedup (уже мигрировали ранее)
      if (before != null && r.gold != null && r.gold - before < amt) dedup++;
      else credited += amt;
      ok++;
      console.log(`[migrate] ${id}: +${amt} -> gold=${r.gold}`);
    } else {
      fail++;
      console.error(`[migrate] ${id}: FAIL (${r.error})`);
    }
  }
  console.log(`[migrate] готово. ok=${ok} fail=${fail} (dedup≈${dedup}), реально начислено≈${credited}`);
}

main().catch((e) => { console.error('[migrate] fatal', e); process.exit(1); });

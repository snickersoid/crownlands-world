// fold-cs-gold.mjs — РАЗОВОЕ вливание до-аннульных CS-балансов в голду Crownville.
// Идемпотентно по ref='cs_migrate_v1:<id>'. Не в Crownville -> в /data/cs-notfound.json.
//   dry:   node fold-cs-gold.mjs
//   apply: node fold-cs-gold.mjs --apply
import { readFileSync, writeFileSync } from 'node:fs';
import { goldSyncEnabled, getPlayer, adjustGold } from './crown-gold.mjs';

const APPLY = process.argv.includes('--apply');
const BAK = process.env.BAK_FILE || '/data/coins.json.bak-annul-1787483699';
const DELAY = Number(process.env.DELAY_MS || 600);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  if (!goldSyncEnabled()) { console.error('[fold] sync выключен'); process.exit(1); }
  const coins = JSON.parse(readFileSync(BAK, 'utf8'));
  const ids = Object.keys(coins).filter((id) => Math.floor(Number(coins[id]) || 0) > 0);
  let total = 0; for (const id of ids) total += Math.floor(Number(coins[id]) || 0);
  console.log('[fold] игроков с балансом: ' + ids.length + ', сумма: ' + total + '. Режим: ' + (APPLY ? 'APPLY' : 'DRY-RUN'));
  let inCV = 0, notInCV = 0, failed = 0;
  const nf = {};
  for (const id of ids) {
    const amt = Math.floor(Number(coins[id]) || 0);
    if (!APPLY) {
      const p = await getPlayer(id);
      if (p && p.exists) inCV++;
      else if (p && !p.exists) { notInCV++; nf[id] = amt; }
      else failed++;
    } else {
      const r = await adjustGold(id, amt, 'cs_gold_migration_v1', 'cs_migrate_v1:' + id);
      if (r.ok) inCV++;
      else if (r.error === 'player_not_found') { notInCV++; nf[id] = amt; }
      else { failed++; console.error('[fold] FAIL ' + id + ' ' + r.error); }
    }
    const done = inCV + notInCV + failed;
    if (done % 50 === 0) console.log('[fold] ...' + done + '/' + ids.length + ' (в CV=' + inCV + ')');
    await sleep(DELAY);
  }
  try { writeFileSync('/data/cs-notfound.json', JSON.stringify(nf)); console.log('[fold] not-found -> /data/cs-notfound.json (' + Object.keys(nf).length + ')'); }
  catch (e) { console.error('[fold] write nf', e.message); }
  console.log('[fold] в Crownville=' + inCV + ' не_в_Crownville=' + notInCV + ' ошибок=' + failed);
}
main().catch((e) => { console.error('[fold] fatal', e); process.exit(1); });

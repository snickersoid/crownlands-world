import { readFileSync } from 'node:fs';
import { getPlayer, adjustGold } from './crown-gold.mjs';
const bak = JSON.parse(readFileSync('/data/coins.json.bak-annul-1787483699', 'utf8'));
const straglers = ['7440774580', '6522693092', '7789411693', '7840086569', '5488324639', '6210628285', '7344834357', '6601330514', '6258650015'];
for (const id of straglers) {
  const amt = Math.floor(Number(bak[id]) || 0);
  if (amt <= 0) { console.log(id + ': нет в bak/0'); continue; }
  const r = await adjustGold(id, amt, 'cs_gold_migration_v1', 'cs_migrate_v1:' + id);
  console.log(id + ' fold(' + amt + ') -> ' + JSON.stringify(r));
  await new Promise(r => setTimeout(r, 700));
}
const oleg = await getPlayer('<ADMIN_TG_ID>');
console.log('OLEG <ADMIN_TG_ID> mainGold=' + JSON.stringify(oleg) + ' (bak CS было ' + (bak['<ADMIN_TG_ID>']||0) + ', ожидаем ~27,040,067)');

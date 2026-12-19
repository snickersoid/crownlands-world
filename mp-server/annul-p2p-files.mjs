// ФАЗА 2 (запускать при ОСТАНОВЛЕННОМ контейнере): правка файлов данных.
// 1) p2p-orders.json: filled -> 'reversed' (сохраняем settle для аудита) + reversedTs;
//    pending -> 'cancelled'. Ни одна pending-заявка не имеет reserved-эскроу (проверено),
//    поэтому голду/TON тут не двигаем — движение уже сделано фазой 1 (голда) и обнулением TON.
// 2) ton-balances.json: обнулить полностью ({bal:{},dep:{}}) — весь внутр. TON был заработан
//    на этих же ошибочных сделках. Бэкапы обоих файлов.
import fs from 'node:fs';
const DIR = process.env.DATA_DIR || '/root/projects/crownville/survivors/mp-data';
const stamp = process.env.STAMP || String(Math.floor(Date.now() / 1000));
const ordersPath = DIR + '/p2p-orders.json';
const tonPath = DIR + '/ton-balances.json';

// backups
fs.copyFileSync(ordersPath, ordersPath + '.bak.annul.' + stamp);
fs.copyFileSync(tonPath, tonPath + '.bak.annul.' + stamp);

const raw = JSON.parse(fs.readFileSync(ordersPath, 'utf8'));
const arr = Array.isArray(raw) ? raw : (raw.orders || []);
let f = 0, p = 0, guard = 0;
for (const o of arr) {
  if (o.reserved) { guard++; } // не ожидается — но подстрахуемся, не теряем такие молча
  if (o.status === 'filled') { o.status = 'reversed'; o.reversedTs = Number(stamp) * 1000; o.annul = 'p2p_ton_annul_v1'; f++; }
  else if (o.status === 'pending') { o.status = 'cancelled'; o.cancelledTs = Number(stamp) * 1000; o.annul = 'p2p_ton_annul_v1'; p++; }
}
fs.writeFileSync(ordersPath, JSON.stringify(arr, null, 2));
fs.writeFileSync(tonPath, JSON.stringify({ bal: {}, dep: {} }));
console.log('[annul] orders: filled->reversed=' + f + ' pending->cancelled=' + p + ' reserved_guard=' + guard);
console.log('[annul] ton-balances обнулён. backups @ ' + stamp);

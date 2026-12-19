// Откат P2P-сделок, совершённых на ошибочном внутреннем TON (задача Олега 2026-08-27).
// ФАЗА 1: возврат ГОЛДЫ через мост Crownville (adjustGold). Идемпотентно по transferId.
// Правило отката на каждую filled-сделку: голда amount вернулась buyer<-seller.
//   - покупателю (buyer) ВСЕГДА -amount (изымаем полученную голду);
//   - продавцу (seller) +amount, КРОМЕ MM-sell (там голда эмитировалась из воздуха,
//     у продавца не списывалась при создании — возвращать нечего).
// Клоубэк клампится к текущему балансу игрока (в минус не уводим): потраченную
// фейк-голду вернуть нельзя, изымаем остаток. Кредиты начисляем полностью.
// dry-run по умолчанию; --apply для боя. НЕ трогает p2p-orders.json / ton-balances.json
// (их правит фаза 2 при ОСТАНОВЛЕННОМ контейнере).
import fs from 'node:fs';
import { adjustGold, getPlayer, goldSyncEnabled } from './crown-gold.mjs';

const APPLY = process.argv.includes('--apply');
const ORDERS = process.env.P2P_FILE || '/data/p2p-orders.json';
const raw = JSON.parse(fs.readFileSync(ORDERS, 'utf8'));
const arr = Array.isArray(raw) ? raw : (raw.orders || []);
const filled = arr.filter((x) => x.status === 'filled');

// Свести чистую корректировку голды по игрокам.
const delta = {};
const add = (id, v) => { id = String(id); delta[id] = (delta[id] || 0) + v; };
for (const d of filled) {
  const s = d.settle || {};
  const buyer = String(s.buyer ?? (d.side === 'buy' ? d.id : d.filledBy));
  const seller = String(s.seller ?? (d.side === 'buy' ? d.filledBy : d.id));
  const amt = Math.floor(Number(s.amount ?? d.amount) || 0);
  if (!(amt > 0)) continue;
  add(buyer, -amt);
  const mmSell = d.side === 'sell' && d.mm;
  if (!mmSell) add(seller, +amt);
}

console.log('[reverse] sync=' + goldSyncEnabled() + ' apply=' + APPLY + ' filled=' + filled.length);
console.log('[reverse] чистая корректировка голды по игрокам:');
const entries = Object.entries(delta).filter(([, v]) => Math.abs(v) >= 1).sort((a, b) => a[1] - b[1]);
for (const [id, v] of entries) console.log('   ' + id.padEnd(14) + (v > 0 ? '+' : '') + v);

const log = [];
for (const [id, v] of entries) {
  const p = await getPlayer(id);
  const bal = p && p.exists ? p.mainGold : 0;
  let applyDelta = v;
  if (v < 0) applyDelta = -Math.min(-v, bal); // клоубэк не ниже 0
  const clamped = applyDelta !== v;
  const rec = { id, nominal: v, bal, applyDelta, clamped };
  if (APPLY && applyDelta !== 0) {
    const r = await adjustGold(id, applyDelta, 'survivors_p2p_ton_annul', 'cs_p2p_ton_annul_v1:' + id);
    rec.result = r;
    console.log('   APPLY ' + id.padEnd(14) + (applyDelta > 0 ? '+' : '') + applyDelta + (clamped ? ' (clamped, было ' + v + ', bal ' + bal + ')' : '') + ' -> ' + JSON.stringify(r));
  } else {
    console.log('   PLAN  ' + id.padEnd(14) + (applyDelta > 0 ? '+' : '') + applyDelta + (clamped ? ' (clamped, номинал ' + v + ', bal ' + bal + ')' : '') + ' bal=' + bal);
  }
  log.push(rec);
}
if (APPLY) fs.writeFileSync('/data/p2p-annul-audit.' + (process.env.STAMP || 'run') + '.json', JSON.stringify(log, null, 2));
console.log('[reverse] done. ' + (APPLY ? 'APPLIED' : 'DRY-RUN (add --apply)'));

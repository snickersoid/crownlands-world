import { WebSocket } from 'ws';
const ws = new WebSocket('ws://127.0.0.1:3080/');
let gotStart = false, enemyBroadcasts = 0, maxEnemies = 0, sample = null;
ws.on('open', () => {
  ws.send(JSON.stringify({ t: 'createroom', id: '<ADMIN_TG_ID>', name: 'probe', hero: 'knight', mobs: true, maxPlayers: 2, entry: 0, winners: 1 }));
});
ws.on('message', (d) => {
  let m; try { m = JSON.parse(d); } catch { return; }
  if (m.t === 'roomcreated') ws.send(JSON.stringify({ t: 'join', id: '<ADMIN_TG_ID>', name: 'probe', hero: 'knight', room: m.code }));
  if (m.t === 'joined') { setTimeout(() => ws.send(JSON.stringify({ t: 'forcestart' })), 300); }
  if (m.t === 'start') {
    gotStart = true;
    console.log('START received. srvEnemies =', m.srvEnemies, '| mobs =', m.mobs);
    // отправим позицию, чтобы враги спавнились вокруг (0,0)
    ws.send(JSON.stringify({ t: 'state', x: 0, z: 0, yaw: 0, hp: 300, maxHp: 300, anim: '', alive: true }));
  }
  if (m.t === 'enemies') {
    enemyBroadcasts++;
    const n = Array.isArray(m.e) ? m.e.length : 0;
    if (n > maxEnemies) { maxEnemies = n; sample = m.e && m.e[0]; }
    if (enemyBroadcasts <= 2 || enemyBroadcasts % 30 === 0) console.log('enemies broadcast #' + enemyBroadcasts + ' -> ' + n + ' enemies');
  }
});
ws.on('error', (e) => console.log('WS error', e.message));
setTimeout(() => {
  console.log('=== ИТОГ: start=' + gotStart + ' | enemyBroadcasts=' + enemyBroadcasts + ' | maxEnemies=' + maxEnemies);
  console.log('пример врага [eid,x,z,type,alive,elite,born,tint,size]:', JSON.stringify(sample));
  process.exit(0);
}, 8000);

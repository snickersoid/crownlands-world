import { WebSocket } from 'ws';
const ws = new WebSocket('ws://127.0.0.1:3080/');
let self = 0, gotStart = false, edeadBy = 0, maxKills = 0, lastHp = null, lastMax = null, aliveSeen = true;
ws.on('open', () => ws.send(JSON.stringify({ t: 'createroom', id: '<ADMIN_TG_ID>', name: 'probe', hero: 'knight', mobs: true, maxPlayers: 2, entry: 0, winners: 1 })));
ws.on('message', (d) => {
  let m; try { m = JSON.parse(d); } catch { return; }
  if (m.t === 'roomcreated') ws.send(JSON.stringify({ t: 'join', id: '<ADMIN_TG_ID>', name: 'probe', hero: 'knight', room: m.code }));
  if (m.t === 'joined') { self = m.self; setTimeout(() => ws.send(JSON.stringify({ t: 'forcestart' })), 300); }
  if (m.t === 'start') {
    gotStart = true;
    console.log('START srvEnemies=' + m.srvEnemies);
    // серверная боевая стата: сильный урон, широкий конус, большой радиус
    ws.send(JSON.stringify({ t: 'cstats', damage: 50, interval: 0.5, range: 9, coneHalf: 3.14, crit: 0.2, maxHp: 300 }));
    setInterval(() => ws.send(JSON.stringify({ t: 'state', x: 0, z: 0, yaw: 0, anim: '' })), 100);
  }
  if (m.t === 'edead' && m.by) edeadBy++;
  if (m.t === 'states') {
    const me = (m.players || []).find((p) => p.pid === self);
    if (me) { if ((me.kills || 0) > maxKills) maxKills = me.kills; lastHp = me.hp; lastMax = me.maxHp; aliveSeen = me.alive; }
  }
});
ws.on('error', (e) => console.log('WS error', e.message));
setTimeout(() => {
  console.log('=== ИТОГ Phase-2 ===');
  console.log('start=' + gotStart + ' | edead c by=' + edeadBy + ' | serverKills(self)=' + maxKills);
  console.log('serverHP=' + lastHp + '/' + lastMax + ' (300 = cstats.maxHp применён) | alive=' + aliveSeen);
  process.exit(0);
}, 12000);
